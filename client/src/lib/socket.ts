type Listener = (...args: unknown[]) => void;

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomRoomCode(): string {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return out;
}

/** Live input that is worthless once it is late: never queued while the connection is down. */
const VOLATILE_EVENTS = new Set(['game:input', 'game:pose', 'player:lobby_reaction']);
/** Pure eye-candy streams: dropped whenever the connection is even slightly backed up, so they can never delay a swing. */
const DROPPABLE_EVENTS = new Set(['game:pose']);
const DROPPABLE_BACKLOG_BYTES = 1024;
/** How often to check the connection is still alive. */
const HEARTBEAT_MS = 4_000;
/** No message at all for this long means the connection is dead even if the browser has not noticed. */
const SILENCE_LIMIT_MS = 10_000;
/** An acknowledged request that gets no answer for this long fails instead of hanging forever. */
const ACK_TIMEOUT_MS = 10_000;
const RECONNECT_DELAYS_MS = [300, 700, 1500, 3000];
const MAX_QUEUED_FRAMES = 40;

/**
 * Lightweight, zero-bloat WebSocket client with Socket.IO-style .on/.off/.emit(event, payload, ack).
 * Routes deterministically to `/ws?room=CODE` so BOTH Cloudflare Durable Objects AND local Node work identically!
 *
 * It keeps itself connected: a heartbeat spots "zombie" connections (phone changed Wi-Fi, screen was
 * locked), reconnects back off quickly, and it reconnects at once when the page becomes visible again
 * or the network comes back.
 */
export class PlaycastSocket {
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<Listener>>();
  private pendingAcks = new Map<number, { cb: (resp: unknown) => void; timer: ReturnType<typeof setTimeout> }>();
  private ackSeq = 0;
  private activeRoom = '';
  private activeRole: 'host' | 'player' = 'host';
  private queue: Array<{ e: string; p?: unknown; id?: number }> = [];
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private intentionalClose = false;
  private lastMessageAt = 0;
  private pingSentAt = 0;
  private rttSamples = 0;
  /** Smoothed round trip to the server in ms (0 until measured). The TV uses it to keep live motion in step. */
  public rttMs = 0;
  private reconnectAttempt = 0;
  private wakeHooksInstalled = false;

  public connected = false;
  /** Goes up by one each time a connection opens; lets callers tell a reconnect from the first connect. */
  public connectionCount = 0;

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
    this.reconnectAttempt = 0;
    this.installWakeHooks();
    this.openSocket();
  }

  /** Reconnect straight away when the page is shown again or the network returns. */
  private installWakeHooks(): void {
    if (this.wakeHooksInstalled || typeof window === 'undefined') return;
    this.wakeHooksInstalled = true;
    const wake = () => {
      if (this.intentionalClose || !this.activeRoom) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const ws = this.ws;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        this.reconnectAttempt = 0;
        this.openSocket();
      } else if (ws.readyState === WebSocket.OPEN) {
        // Probably fine, but prove it quickly: a phone that slept often holds a dead connection.
        if (Date.now() - this.lastMessageAt > 2_500) {
          // Give the heartbeat a short grace period, then reconnect unless something arrived.
          const graceMark = Date.now() - (SILENCE_LIMIT_MS - 3_000);
          this.lastMessageAt = graceMark;
          setTimeout(() => {
            if (this.ws === ws && this.lastMessageAt === graceMark) this.dropAndReconnect();
          }, 2_000);
        }
        this.sendPing();
      }
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('pageshow', wake);
  }

  private sendRaw(frame: unknown): void {
    try {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(frame));
    } catch {
      // the close handler deals with a broken connection
    }
  }

  /** The connection is dead but the browser has not said so: tear it down and reconnect now. */
  private dropAndReconnect(): void {
    const wasConnected = this.connected;
    this.connected = false;
    this.stopPing();
    this.failSentAcks();
    if (wasConnected) this.fire('disconnect');
    this.reconnectAttempt = 0;
    this.openSocket();
  }

  /** Requests that were sent on a connection that has now gone will never be answered. */
  private failSentAcks(): void {
    const stillQueued = new Set(this.queue.map((f) => f.id).filter((id): id is number => typeof id === 'number'));
    for (const [id, entry] of [...this.pendingAcks]) {
      if (stillQueued.has(id)) continue;
      this.pendingAcks.delete(id);
      clearTimeout(entry.timer);
      entry.cb({ ok: false, error: 'Connection lost. Please try again.' });
    }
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
      this.connectionCount += 1;
      this.reconnectAttempt = 0;
      this.lastMessageAt = Date.now();
      this.startPing();
      // Measure this connection's delay straight away (see sendPing).
      this.rttSamples = 0;
      setTimeout(() => {
        if (this.ws === ws) this.sendPing();
      }, 250);
      // Flush queued frames
      const pending = this.queue.splice(0, this.queue.length);
      for (const frame of pending) {
        ws.send(JSON.stringify(frame));
      }
      this.fire('connect');
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this.lastMessageAt = Date.now();
      try {
        const msg = JSON.parse(String(ev.data)) as { e?: string; p?: unknown; ack?: number };
        if (typeof msg.ack === 'number') {
          const entry = this.pendingAcks.get(msg.ack);
          if (entry) {
            this.pendingAcks.delete(msg.ack);
            clearTimeout(entry.timer);
            entry.cb(msg.p);
          }
          return;
        }
        if (typeof msg.e === 'string') {
          if (msg.e === 'pong') {
            if (this.pingSentAt > 0) {
              const rtt = performance.now() - this.pingSentAt;
              this.pingSentAt = 0;
              if (rtt >= 0 && rtt < 2000) {
                const first = this.rttMs === 0;
                this.rttMs = first ? rtt : this.rttMs * 0.6 + rtt * 0.4;
                // Tell the server straight away rather than at the next heartbeat: it allows for this
                // delay when it judges a timed swing.
                if (first || this.rttSamples < 3) {
                  this.rttSamples += 1;
                  setTimeout(() => this.sendPing(), 350);
                }
              }
            }
            return;
          }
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
      this.failSentAcks();
      if (wasConnected) this.fire('disconnect');
      if (!this.intentionalClose && this.activeRoom) {
        const delay = RECONNECT_DELAYS_MS[Math.min(this.reconnectAttempt, RECONNECT_DELAYS_MS.length - 1)];
        this.reconnectAttempt += 1;
        this.reconnectTimer = setTimeout(() => this.openSocket(), delay);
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
    const open = Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
    // Stale stick / tilt / swing input must never be replayed in a burst after a reconnect.
    if (!open && VOLATILE_EVENTS.has(event)) return;
    if (open && DROPPABLE_EVENTS.has(event) && this.ws!.bufferedAmount > DROPPABLE_BACKLOG_BYTES) return;

    if (ack) {
      this.ackSeq += 1;
      const id = this.ackSeq;
      frame.id = id;
      const askedAt = Date.now();
      const timer = setTimeout(() => {
        if (!this.pendingAcks.delete(id)) return;
        const stillQueued = this.queue.some((f) => f.id === id);
        this.queue = this.queue.filter((f) => f.id !== id);
        // Only blame the connection when the room really has been silent since we asked. If it has
        // been talking to us the request arrived, and this is simply a message it does not answer.
        if (!stillQueued && this.lastMessageAt > askedAt + 500) return;
        ack({ ok: false, error: 'No answer from the room. Check your connection and try again.' });
      }, ACK_TIMEOUT_MS);
      this.pendingAcks.set(id, { cb: ack, timer });
    }

    if (open) {
      this.sendRaw(frame);
    } else {
      this.queue.push(frame);
      if (this.queue.length > MAX_QUEUED_FRAMES) {
        // Keep requests that are waiting for an answer; drop the oldest fire-and-forget frames.
        const drop = this.queue.findIndex((f) => typeof f.id !== 'number');
        this.queue.splice(drop >= 0 ? drop : 0, 1);
      }
    }
  }

  /** Heartbeat. Carries the last measured round trip so the server knows how late this screen runs. */
  private sendPing(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.pingSentAt = performance.now();
    this.sendRaw(this.rttMs > 0 ? { e: 'ping', p: { rtt: Math.round(this.rttMs) } } : { e: 'ping' });
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      // A hidden page has its timers frozen, so silence while hidden proves nothing.
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      if (!hidden && Date.now() - this.lastMessageAt > SILENCE_LIMIT_MS) {
        this.dropAndReconnect();
        return;
      }
      this.sendPing();
    }, HEARTBEAT_MS);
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
    this.failSentAcks();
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
