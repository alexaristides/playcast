type Listener = (...args: unknown[]) => void;

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomRoomCode(): string {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return out;
}

/**
 * Lightweight, zero-bloat WebSocket client with Socket.IO-style .on/.off/.emit(event, payload, ack).
 * Routes deterministically to `/ws?room=CODE` so BOTH Cloudflare Durable Objects AND local Node work identically!
 */
export class PlaycastSocket {
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<Listener>>();
  private pendingAcks = new Map<number, (resp: unknown) => void>();
  private ackSeq = 0;
  private activeRoom = '';
  private activeRole: 'host' | 'player' = 'host';
  private queue: Array<{ e: string; p?: unknown; id?: number }> = [];
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private intentionalClose = false;

  public connected = false;

  public on(event: string, fn: Listener): this {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn);
    return this;
  }

  public off(event: string, fn?: Listener): this {
    if (!fn) {
      this.listeners.delete(event);
    } else {
      this.listeners.get(event)?.delete(fn);
    }
    return this;
  }

  private fire(event: string, ...args: unknown[]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(...args);
      } catch {
        // isolate listener errors
      }
    }
  }

  public connectToRoom(code: string, role: 'host' | 'player'): void {
    const clean = code.trim().toUpperCase();
    if (!clean) return;

    if (this.ws && this.activeRoom === clean && this.activeRole === role && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.activeRoom = clean;
    this.activeRole = role;
    this.intentionalClose = false;
    this.openSocket();
  }

  private openSocket(): void {
    if (!this.activeRoom) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws?room=${encodeURIComponent(this.activeRoom)}&role=${this.activeRole}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.connected = true;
      this.startPing();
      // Flush queued frames
      const pending = this.queue.splice(0, this.queue.length);
      for (const frame of pending) {
        ws.send(JSON.stringify(frame));
      }
      this.fire('connect');
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(String(ev.data)) as { e?: string; p?: unknown; ack?: number };
        if (typeof msg.ack === 'number') {
          const cb = this.pendingAcks.get(msg.ack);
          if (cb) {
            this.pendingAcks.delete(msg.ack);
            cb(msg.p);
          }
          return;
        }
        if (typeof msg.e === 'string') {
          if (msg.e === 'pong') return;
          this.fire(msg.e, msg.p);
        }
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      const wasConnected = this.connected;
      this.connected = false;
      this.stopPing();
      if (wasConnected) this.fire('disconnect');
      if (!this.intentionalClose && this.activeRoom) {
        this.reconnectTimer = setTimeout(() => this.openSocket(), 1000);
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect cleanly
    };
  }

  public emit<T = unknown>(event: string, payload?: unknown, ack?: (resp: T) => void): void {
    const wrappedAck = ack ? (r: unknown) => ack(r as T) : undefined;
    // Route connection automatically when creating or joining a room!
    if (event === 'host:create_room') {
      const p = (payload as { preferredCode?: string } | undefined) ?? {};
      const code = (p.preferredCode || this.activeRoom || randomRoomCode()).toUpperCase();
      const nextPayload = { ...p, preferredCode: code };
      this.connectToRoom(code, 'host');
      this.sendFrame(event, nextPayload, wrappedAck);
      return;
    }

    if (event === 'player:join') {
      const p = (payload as { code?: string } | undefined) ?? {};
      const code = String(p.code || '').trim().toUpperCase();
      if (!code || code.length < 4) {
        wrappedAck?.({ ok: false, error: 'Enter a valid 4-letter TV room code!' });
        return;
      }
      if (this.activeRoom !== code || !this.connected) {
        this.connectToRoom(code, 'player');
      }
      this.sendFrame(event, { ...p, code }, wrappedAck);
      return;
    }

    this.sendFrame(event, payload, wrappedAck);
  }

  private sendFrame(event: string, payload?: unknown, ack?: (resp: unknown) => void): void {
    const frame: { e: string; p?: unknown; id?: number } = { e: event, p: payload };
    if (ack) {
      this.ackSeq += 1;
      frame.id = this.ackSeq;
      this.pendingAcks.set(this.ackSeq, ack);
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(frame));
    } else {
      this.queue.push(frame);
    }
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ e: 'ping' }));
      }
    }, 20_000);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public close(): void {
    this.intentionalClose = true;
    this.stopPing();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.ws?.close();
    this.ws = null;
    this.connected = false;
  }
}

let sharedSocket: PlaycastSocket | null = null;

export function getSocket(): PlaycastSocket {
  if (!sharedSocket) {
    sharedSocket = new PlaycastSocket();
  }
  return sharedSocket;
}
