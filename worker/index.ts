import { DurableObject } from 'cloudflare:workers';
import QRCode from 'qrcode';
import { GAMES } from '../shared/games.js';
import { handleClientEvent } from '../server/engine/ProtocolHandler.js';
import { RoomManager } from '../server/engine/RoomManager.js';

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<PlaycastRoomDO>;
}

interface WsClientEntry {
  id: string;
  ws: WebSocket;
}

export class PlaycastRoomDO extends DurableObject<Env> {
  private roomManager: RoomManager | null = null;
  private clients = new Map<string, WsClientEntry>();
  private clientSeq = 0;

  private ensureManager(originUrl: string): RoomManager {
    if (!this.roomManager) {
      this.roomManager = new RoomManager(originUrl, {
        onRoomState: (_code, snapshot) => this.broadcast('room:state', snapshot),
        onGameState: (_code, snapshot) => this.broadcast('game:state', snapshot),
        onLobbyReaction: (_code, reaction) => this.broadcast('lobby:reaction', reaction),
        sendTo: (socketIds, event, payload) => {
          const serialized = JSON.stringify({ e: event, p: payload });
          for (const id of socketIds) {
            const entry = this.clients.get(id);
            if (!entry) continue;
            try {
              if (entry.ws.readyState === WebSocket.OPEN) entry.ws.send(serialized);
            } catch {
              // ignore broken socket
            }
          }
        },
      });
    } else if (originUrl) {
      this.roomManager.setJoinBaseUrl(originUrl);
    }
    return this.roomManager;
  }

  private send(ws: WebSocket, data: unknown): void {
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
      }
    } catch {
      // ignore closed socket
    }
  }

  private broadcast(event: string, payload: unknown): void {
    const serialized = JSON.stringify({ e: event, p: payload });
    for (const entry of this.clients.values()) {
      try {
        if (entry.ws.readyState === WebSocket.OPEN) {
          entry.ws.send(serialized);
        }
      } catch {
        // ignore broken socket
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const upgradeHeader = request.headers.get('Upgrade');
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const url = new URL(request.url);
    const originUrl = `${url.protocol === 'http:' ? 'http:' : 'https:'}//${url.host}`;
    const rm = this.ensureManager(originUrl);

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    this.clientSeq += 1;
    const socketId = `cf_${this.clientSeq}_${Date.now().toString(36)}`;
    this.clients.set(socketId, { id: socketId, ws: server });

    server.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as { e?: string; p?: unknown; id?: number };
        if (typeof msg.e !== 'string') return;

        handleClientEvent(rm, socketId, msg.e, msg.p, {
          sendToClient: (evName, payload) => this.send(server, { e: evName, p: payload }),
          ack: (response) => {
            if (typeof msg.id === 'number') {
              this.send(server, { ack: msg.id, p: response });
            }
          },
        });
      } catch {
        // ignore malformed frames
      }
    });

    const cleanup = () => {
      if (!this.clients.has(socketId)) return;
      this.clients.delete(socketId);
      rm.handleDisconnect(socketId);
      // If everyone disconnected, schedule cleanup alarm
      if (this.clients.size === 0) {
        this.ctx.storage.setAlarm(Date.now() + 15 * 60_000).catch(() => {});
      }
    };

    server.addEventListener('close', cleanup);
    server.addEventListener('error', cleanup);

    return new Response(null, { status: 101, webSocket: client });
  }

  async alarm(): Promise<void> {
    if (this.clients.size === 0 && this.roomManager) {
      this.roomManager.shutdown();
      this.roomManager = null;
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // 1. WebSocket upgrade routed deterministically per 4-letter Room Code
    if (url.pathname === '/ws') {
      const code = (url.searchParams.get('room') || '').trim().toUpperCase();
      if (!code || code.length < 4 || code.length > 8) {
        return new Response('Missing or invalid room code', { status: 400 });
      }
      const stub = env.ROOMS.getByName(`room-${code}`);
      return stub.fetch(request);
    }

    // 2. REST API Endpoints
    if (url.pathname === '/api/health') {
      return Response.json({
        status: 'ok',
        app: 'PLAYCAST',
        version: '1.1.0',
        runtime: 'cloudflare-workers-durable-objects',
        gamesCount: GAMES.length,
        origin: url.origin,
      });
    }

    if (url.pathname === '/api/games') {
      return Response.json({ games: GAMES });
    }

    if (url.pathname === '/api/network') {
      return Response.json({
        port: url.protocol === 'https:' ? 443 : 80,
        lanIp: url.hostname,
        joinBaseUrl: url.origin,
        isHttps: url.protocol === 'https:',
      });
    }

    if (url.pathname === '/api/qr') {
      const rawUrl = (url.searchParams.get('url') || url.origin).slice(0, 300);
      try {
        const svg = await QRCode.toString(rawUrl, {
          type: 'svg',
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark: '#0F172A', light: '#FFFFFF' },
        });
        const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        return Response.json(
          { url: rawUrl, dataUrl },
          { headers: { 'Cache-Control': 'public, max-age=3600' } }
        );
      } catch {
        return Response.json({ error: 'Unable to generate QR code' }, { status: 400 });
      }
    }

    // 3. Static SPA Assets served directly from Cloudflare edge
    return env.ASSETS.fetch(request);
  },
};
