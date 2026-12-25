import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as createClient, type Socket } from 'socket.io-client';
import { GAME_IDS } from '../../shared/games.js';
import type { GameSnapshot, LobbyReactionEvent, PlayerProfile, RoomSnapshot } from '../../shared/types.js';
import { createPlaycastServer } from '../../server/index.js';

function waitForEvent<T>(socket: Socket, event: string, predicate?: (data: T) => boolean, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timeout waiting for event "${event}"`));
    }, timeoutMs);

    const handler = (data: T) => {
      if (!predicate || predicate(data)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(data);
      }
    };
    socket.on(event, handler);
  });
}

function emitAck<T = Record<string, unknown>>(socket: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (resp: T) => resolve(resp));
  });
}

describe('Live Full-Stack Socket.IO Stress Test — TV + 8 Phone Controllers', () => {
  let server: ReturnType<typeof createPlaycastServer>;
  let baseUrl = '';
  let tvSocket: Socket;
  const phoneSockets: Socket[] = [];
  const phoneTokens: string[] = [];
  let roomCode = '';

  beforeAll(async () => {
    server = createPlaycastServer({
      port: 0,
      quiet: true,
      introDuration: 0.05,
      gameDuration: 0.85,
    });
    const started = await server.start();
    baseUrl = `http://127.0.0.1:${started.port}`;

    // Connect TV Host
    tvSocket = createClient(baseUrl, { transports: ['websocket'] });
    await waitForEvent(tvSocket, 'connect');

    const created = await emitAck<{ ok: boolean; room: RoomSnapshot }>(tvSocket, 'host:create_room', {});
    expect(created.ok).toBe(true);
    roomCode = created.room.code;

    // Connect 8 concurrent phone controllers!
    for (let i = 0; i < 8; i++) {
      const sock = createClient(baseUrl, { transports: ['websocket'] });
      await waitForEvent(sock, 'connect');
      const joined = await emitAck<{ ok: boolean; player: PlayerProfile; token: string }>(sock, 'player:join', {
        code: roomCode,
        name: `Phone${i + 1}`,
        avatarId: 'joy',
        hatId: 'santa',
      });
      expect(joined.ok).toBe(true);
      phoneSockets.push(sock);
      phoneTokens.push(joined.token);
    }
  });

  afterAll(async () => {
    tvSocket?.disconnect();
    for (const s of phoneSockets) s.disconnect();
    await server?.stop();
  });

  it('serves health, network, QR code data URL, and all 21 games via REST API', async () => {
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    expect(health.status).toBe('ok');
    expect(health.gamesCount).toBe(21);
    expect(health.totalPlayers).toBe(8);

    const qr = await fetch(`${baseUrl}/api/qr?url=${encodeURIComponent(`${baseUrl}/play/${roomCode}`)}`).then((r) =>
      r.json()
    );
    expect(qr.dataUrl).toMatch(/^data:image\/png;base64,/);

    const gamesResp = await fetch(`${baseUrl}/api/games`).then((r) => r.json());
    expect(gamesResp.games.length).toBe(21);
  });

  it('rejects a 9th phone gracefully and delivers lobby reactions to TV', async () => {
    const ninth = createClient(baseUrl, { transports: ['websocket'] });
    await waitForEvent(ninth, 'connect');
    const resp = await emitAck<{ ok: boolean; error?: string }>(ninth, 'player:join', {
      code: roomCode,
      name: 'NinthPhone',
    });
    expect(resp.ok).toBe(false);
    expect(resp.error).toContain('full');
    ninth.disconnect();

    const reactionPromise = waitForEvent<LobbyReactionEvent>(tvSocket, 'lobby:reaction');
    phoneSockets[0].emit('player:lobby_reaction', { kind: 'snowball' });
    const ev = await reactionPromise;
    expect(ev.kind).toBe('snowball');
    expect(ev.playerName).toBe('Phone1');
  });

  it('plays ALL 21 GAMES live over WebSockets with 8 concurrent phone controllers', async () => {
    for (const gameId of GAME_IDS) {
      const playingPromise = waitForEvent<GameSnapshot>(
        tvSocket,
        'game:state',
        (s) => s.gameId === gameId && s.phase === 'playing'
      );
      const resultsPromise = waitForEvent<RoomSnapshot>(
        tvSocket,
        'room:state',
        (r) => r.phase === 'game_results' && r.lastGameResults?.gameId === gameId
      );

      // VIP Phone 1 launches the game directly from couch remote!
      const startAck = await emitAck<{ ok: boolean }>(phoneSockets[0], 'control:start_game', { gameId });
      expect(startAck.ok).toBe(true);

      await playingPromise;

      // All 8 phones send live controller inputs simultaneously!
      for (let i = 0; i < 8; i++) {
        phoneSockets[i].emit('game:input', { type: 'move', x: 0.4, y: -0.3 });
        phoneSockets[i].emit('game:input', { type: 'action', power: 0.85, lane: i % 3, choice: i % 4, pad: i % 4 });
        phoneSockets[i].emit('game:input', { type: 'throw', power: 0.9, angle: 0, spin: 0.1 });
        phoneSockets[i].emit('game:input', { type: 'swing', dir: 0 });
        phoneSockets[i].emit('game:input', { type: 'drop' });
        phoneSockets[i].emit('game:input', { type: 'pull' });
        phoneSockets[i].emit('game:input', { type: 'draw' });
      }

      const finalRoom = await resultsPromise;
      expect(finalRoom.lastGameResults?.entries.length).toBe(8);
    }

    // Return to lobby via VIP phone
    const lobbyPromise = waitForEvent<RoomSnapshot>(tvSocket, 'room:state', (r) => r.phase === 'lobby');
    phoneSockets[0].emit('control:return_lobby');
    await lobbyPromise;
  });

  it('handles live mid-session phone disconnect & seamless token reconnect + Christmas Board launch', async () => {
    // Launch Christmas Board Mode
    const boardStarted = waitForEvent<RoomSnapshot>(tvSocket, 'room:state', (r) => r.phase === 'board');
    const ack = await emitAck<{ ok: boolean }>(phoneSockets[0], 'control:start_board', { maxTurns: 3 });
    expect(ack.ok).toBe(true);
    const boardSnap = await boardStarted;
    expect(boardSnap.board?.turn).toBe(1);

    // Phone 2 drops Wi-Fi and reconnects with saved token!
    const dropNotice = waitForEvent<RoomSnapshot>(
      tvSocket,
      'room:state',
      (r) => r.players.some((p) => p.name === 'Phone2' && !p.connected)
    );
    phoneSockets[1].disconnect();
    await dropNotice;

    const reconSocket = createClient(baseUrl, { transports: ['websocket'] });
    await waitForEvent(reconSocket, 'connect');
    const rejoined = await emitAck<{ ok: boolean; reconnected: boolean; room: RoomSnapshot }>(
      reconSocket,
      'player:join',
      { code: roomCode, token: phoneTokens[1] }
    );
    expect(rejoined.ok).toBe(true);
    expect(rejoined.reconnected).toBe(true);
    expect(rejoined.room.players.length).toBe(8);
    phoneSockets[1] = reconSocket;

    // Player 1 rolls dice on board
    const rolled = waitForEvent<RoomSnapshot>(
      tvSocket,
      'room:state',
      (r) => r.phase === 'board' && r.board?.lastEvent !== null
    );
    phoneSockets[0].emit('board:roll');
    const afterRoll = await rolled;
    expect(afterRoll.board?.lastEvent).toBeTruthy();

    // Cleanly return to lobby
    phoneSockets[0].emit('control:return_lobby');
  });
});
