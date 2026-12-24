import compression from 'compression';
import cors from 'cors';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server as SocketIOServer } from 'socket.io';
import type { GameId, LobbyReactionEvent, PartyTheme, PlayerInputPacket } from '../shared/types.js';
import { GAMES } from '../shared/games.js';
import { RoomManager } from './engine/RoomManager.js';
import { generateQrDataUrl, generateQrTerminal, getNetworkInfo } from './network.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface PlaycastServerOptions {
  port?: number;
  quiet?: boolean;
  introDuration?: number;
  gameDuration?: number;
}

export function createPlaycastServer(options: PlaycastServerOptions = {}) {
  const port = options.port ?? Number(process.env.PORT || 3000);
  const netInfo = getNetworkInfo(port);

  const app = express();
  app.use(cors());
  app.use(compression());
  app.use(express.json());

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: { origin: '*' },
    pingInterval: 10000,
    pingTimeout: 20000,
  });

  const roomManager = new RoomManager(
    netInfo.joinBaseUrl,
    {
      onRoomState: (code, snapshot) => {
        io.to(code).emit('room:state', snapshot);
      },
      onGameState: (code, snapshot) => {
        io.to(code).emit('game:state', snapshot);
      },
      onLobbyReaction: (code, reaction) => {
        io.to(code).emit('lobby:reaction', reaction);
      },
    },
    options.introDuration !== undefined || options.gameDuration !== undefined
      ? { introDuration: options.introDuration, gameDuration: options.gameDuration }
      : undefined
  );

  // API Endpoints
  app.get('/api/health', (_req, res) => {
    const stats = roomManager.getStats();
    res.json({
      status: 'ok',
      app: 'PLAYCAST',
      version: '1.0.0',
      gamesCount: GAMES.length,
      ...stats,
      network: netInfo,
    });
  });

  app.get('/api/network', (req, res) => {
    const hostHeader = req.headers.host;
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
    const isLocalHostHeader = hostHeader?.startsWith('localhost') || hostHeader?.startsWith('127.0.0.1');
    const resolvedJoinBase =
      process.env.PUBLIC_URL?.trim().replace(/\/+$/, '') ||
      (!isLocalHostHeader && hostHeader ? `${proto}://${hostHeader}` : netInfo.joinBaseUrl);
    res.json({
      ...netInfo,
      joinBaseUrl: resolvedJoinBase,
    });
  });

  app.get('/api/qr', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : netInfo.joinBaseUrl;
    try {
      const dataUrl = await generateQrDataUrl(rawUrl.slice(0, 300));
      res.json({ url: rawUrl, dataUrl });
    } catch {
      res.status(400).json({ error: 'Unable to generate QR code' });
    }
  });

  app.get('/api/games', (_req, res) => {
    res.json({ games: GAMES });
  });

  // Serve built production frontend if available
  const candidateClientDirs = [
    path.resolve(__dirname, '../../../dist/client'),
    path.resolve(__dirname, '../../client'),
    path.resolve(process.cwd(), 'dist/client'),
  ];
  const clientDistDir = candidateClientDirs.find((dir) => fs.existsSync(path.join(dir, 'index.html')));

  if (clientDistDir) {
    app.use(express.static(clientDistDir, { maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io')) return next();
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  // Socket.IO Real-Time Protocol
  io.on('connection', (socket) => {
    // TV Host creates or re-attaches to a room
    socket.on(
      'host:create_room',
      (payload: { preferredCode?: string; originUrl?: string } | undefined, ack?: (resp: unknown) => void) => {
        if (payload?.originUrl && !payload.originUrl.includes('localhost') && !payload.originUrl.includes('127.0.0.1')) {
          roomManager.setJoinBaseUrl(payload.originUrl.replace(/\/+$/, ''));
        }
        let room = payload?.preferredCode ? roomManager.attachHost(payload.preferredCode, socket.id) : null;
        if (!room) {
          room = roomManager.createRoom(socket.id, payload?.preferredCode);
        }
        socket.join(room.code);
        const snap = room.getSnapshot();
        ack?.({ ok: true, room: snap });
        socket.emit('room:state', snap);
      }
    );

    // Phone player joins a room
    socket.on(
      'player:join',
      (
        payload: {
          code: string;
          name?: string;
          avatarId?: string;
          hatId?: string;
          colorId?: string;
          token?: string;
        },
        ack?: (resp: unknown) => void
      ) => {
        const code = String(payload?.code || '').trim().toUpperCase();
        const room = roomManager.getRoom(code);
        if (!room) {
          ack?.({ ok: false, error: `Room "${code}" not found. Check the 4-letter TV code!` });
          return;
        }
        const result = room.joinPlayer({
          socketId: socket.id,
          name: payload?.name,
          avatarId: payload?.avatarId,
          hatId: payload?.hatId,
          colorId: payload?.colorId,
          token: payload?.token,
        });
        if (!result.ok) {
          ack?.(result);
          return;
        }
        roomManager.registerPlayerSocket(socket.id, room.code);
        socket.join(room.code);
        ack?.({
          ok: true,
          player: result.player,
          token: result.token,
          reconnected: result.reconnected,
          room: room.getSnapshot(),
        });
        if (room.activeGame) {
          socket.emit('game:state', room.activeGame.getSnapshot());
        }
      }
    );

    // Player updates avatar/hat/name/color
    socket.on(
      'player:update_profile',
      (patch: { name?: string; avatarId?: string; hatId?: string; colorId?: string; ready?: boolean }) => {
        const room = roomManager.getRoomBySocket(socket.id);
        const player = room?.getPlayerBySocket(socket.id);
        if (!room || !player) return;
        room.updateProfile(player.id, patch);
      }
    );

    // Lobby toy reactions (snowball, confetti, cheer, bell, star)
    socket.on('player:lobby_reaction', (payload: { kind: LobbyReactionEvent['kind'] }) => {
      const room = roomManager.getRoomBySocket(socket.id);
      const player = room?.getPlayerBySocket(socket.id);
      if (!room || !player) return;
      room.triggerLobbyReaction(player.id, payload?.kind ?? 'confetti');
    });

    // Gameplay input packet from phone controller
    socket.on('game:input', (packet: PlayerInputPacket) => {
      const room = roomManager.getRoomBySocket(socket.id);
      const player = room?.getPlayerBySocket(socket.id);
      if (!room || !player) return;
      room.handleGameInput(player.id, packet);
    });

    // Board actions from phone
    socket.on('board:roll', () => {
      const room = roomManager.getRoomBySocket(socket.id);
      const player = room?.getPlayerBySocket(socket.id);
      if (!room || !player) return;
      room.handleBoardRoll(player.id);
    });

    socket.on('board:star_decision', (payload: { buy: boolean }) => {
      const room = roomManager.getRoomBySocket(socket.id);
      const player = room?.getPlayerBySocket(socket.id);
      if (!room || !player) return;
      room.handleBoardStarDecision(player.id, Boolean(payload?.buy));
    });

    // Helper: authorize either TV host OR VIP player
    const isAuthorizedController = () => {
      const room = roomManager.getRoomBySocket(socket.id);
      if (!room) return null;
      if (room.hostSocketIds.has(socket.id)) return room;
      const p = room.getPlayerBySocket(socket.id);
      if (p?.isVip) return room;
      return null;
    };

    socket.on('control:set_theme', (payload: { theme: PartyTheme }) => {
      const room = isAuthorizedController();
      if (!room) return;
      room.setTheme(payload?.theme);
    });

    socket.on('control:set_muted', (payload: { muted: boolean }) => {
      const room = isAuthorizedController();
      if (!room) return;
      room.setMuted(Boolean(payload?.muted));
    });

    socket.on('control:add_bot', (_payload, ack?: (resp: unknown) => void) => {
      const room = isAuthorizedController();
      if (!room) {
        ack?.({ ok: false, error: 'Unauthorized' });
        return;
      }
      ack?.(room.addBot());
    });

    socket.on('control:remove_bot', (payload?: { botId?: string }) => {
      const room = isAuthorizedController();
      if (!room) return;
      room.removeBot(payload?.botId);
    });

    socket.on('control:kick_player', (payload: { playerId: string }) => {
      const room = isAuthorizedController();
      if (!room || !payload?.playerId) return;
      room.kickPlayer(payload.playerId);
    });

    socket.on('control:start_game', (payload: { gameId: GameId }, ack?: (resp: unknown) => void) => {
      const room = isAuthorizedController();
      if (!room) {
        ack?.({ ok: false, error: 'Only TV or VIP can start games' });
        return;
      }
      ack?.(room.startQuickGame(payload?.gameId));
    });

    socket.on('control:start_board', (payload: { maxTurns?: number }, ack?: (resp: unknown) => void) => {
      const room = isAuthorizedController();
      if (!room) {
        ack?.({ ok: false, error: 'Only TV or VIP can start games' });
        return;
      }
      ack?.(room.startBoardMode(payload?.maxTurns ?? 5));
    });

    socket.on('control:start_cup', (payload: { cupId: string }, ack?: (resp: unknown) => void) => {
      const room = isAuthorizedController();
      if (!room) {
        ack?.({ ok: false, error: 'Only TV or VIP can start games' });
        return;
      }
      ack?.(room.startCupMode(payload?.cupId));
    });

    socket.on('control:start_shuffle', (_payload, ack?: (resp: unknown) => void) => {
      const room = isAuthorizedController();
      if (!room) {
        ack?.({ ok: false, error: 'Only TV or VIP can start games' });
        return;
      }
      ack?.(room.startShuffleMode());
    });

    socket.on('control:skip_intro', () => {
      const room = isAuthorizedController();
      room?.skipIntro();
    });

    socket.on('control:continue', () => {
      const room = isAuthorizedController();
      room?.continueAfterResults();
    });

    socket.on('control:replay', () => {
      const room = isAuthorizedController();
      room?.replayLastGame();
    });

    socket.on('control:end_shuffle', () => {
      const room = isAuthorizedController();
      room?.endShuffleToPodium();
    });

    socket.on('control:return_lobby', () => {
      const room = isAuthorizedController();
      room?.returnToLobby();
    });

    socket.on('disconnect', () => {
      roomManager.handleDisconnect(socket.id);
    });
  });

  const start = async () => {
    await new Promise<void>((resolve) => {
      httpServer.listen(port, '0.0.0.0', () => resolve());
    });
    const addr = httpServer.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    const liveNet = getNetworkInfo(actualPort);
    roomManager.setJoinBaseUrl(liveNet.joinBaseUrl);

    if (!options.quiet) {
      const qr = await generateQrTerminal(`${liveNet.joinBaseUrl}/play`);
      console.log('\n╔════════════════════════════════════════════════════════════╗');
      console.log('║           🎄 PLAYCAST LIVING ROOM PARTY CONSOLE 🎄         ║');
      console.log('╠════════════════════════════════════════════════════════════╣');
      console.log(`║  TV Screen:      http://localhost:${String(actualPort).padEnd(24)} ║`);
      console.log(`║  Phone Join URL: ${(liveNet.joinBaseUrl + '/play').padEnd(40)} ║`);
      console.log(`║  20 Games Ready  |  2–8 Players  |  Phones as Controllers  ║`);
      console.log('╚════════════════════════════════════════════════════════════╝');
      console.log(qr);
    }

    return { port: actualPort, network: liveNet };
  };

  const stop = async () => {
    roomManager.shutdown();
    await new Promise<void>((resolve) => io.close(() => resolve()));
    if (httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  };

  return { app, httpServer, io, roomManager, start, stop };
}

// Start directly when executed as main entry point
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() === path.resolve(__filename).toLowerCase();

if (isMain) {
  const server = createPlaycastServer();
  server.start().catch((err) => {
    console.error('Failed to start PLAYCAST server:', err);
    process.exit(1);
  });
}
