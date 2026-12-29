import type { GameId, LobbyReactionEvent, PartyTheme, PlayerInputPacket } from '../../shared/types.js';
import type { RoomManager } from './RoomManager.js';

export interface ClientTransportCallbacks {
  sendToClient: (event: string, payload: unknown) => void;
  ack: (response: unknown) => void;
}

/**
 * Runtime-agnostic message dispatcher shared identically between:
 * - Local Node.js WebSocket server (`server/index.ts`)
 * - Cloudflare Durable Objects (`worker/index.ts`)
 */
export function handleClientEvent(
  roomManager: RoomManager,
  socketId: string,
  event: string,
  rawPayload: unknown,
  cb: ClientTransportCallbacks
): void {
  const payload = (rawPayload && typeof rawPayload === 'object' ? rawPayload : {}) as Record<string, unknown>;

  if (event === 'ping') {
    cb.sendToClient('pong', {});
    // The client reports the round trip it measured on its last heartbeat.
    if (payload.rtt !== undefined) roomManager.getRoomBySocket(socketId)?.noteLatency(socketId, payload.rtt);
    return;
  }

  if (event === 'host:create_room') {
    const preferredCode = typeof payload.preferredCode === 'string' ? payload.preferredCode.toUpperCase() : undefined;
    const originUrl = typeof payload.originUrl === 'string' ? payload.originUrl : undefined;
    if (originUrl && !originUrl.includes('localhost') && !originUrl.includes('127.0.0.1')) {
      roomManager.setJoinBaseUrl(originUrl.replace(/\/+$/, ''));
    }
    let room = preferredCode ? roomManager.attachHost(preferredCode, socketId) : null;
    if (!room) {
      room = roomManager.createRoom(socketId, preferredCode);
    }
    const snap = room.getSnapshot();
    cb.ack({ ok: true, room: snap });
    cb.sendToClient('room:state', snap);
    return;
  }

  if (event === 'player:join') {
    const code = String(payload.code || '').trim().toUpperCase();
    const room = roomManager.getRoom(code);
    if (!room) {
      cb.ack({ ok: false, error: `Room "${code}" not found. Check the 4-letter TV code!` });
      return;
    }
    const result = room.joinPlayer({
      socketId,
      name: typeof payload.name === 'string' ? payload.name : undefined,
      avatarId: typeof payload.avatarId === 'string' ? payload.avatarId : undefined,
      hatId: typeof payload.hatId === 'string' ? payload.hatId : undefined,
      colorId: typeof payload.colorId === 'string' ? payload.colorId : undefined,
      token: typeof payload.token === 'string' ? payload.token : undefined,
    });
    if (!result.ok) {
      cb.ack(result);
      return;
    }
    roomManager.registerPlayerSocket(socketId, room.code);
    cb.ack({
      ok: true,
      player: result.player,
      token: result.token,
      reconnected: result.reconnected,
      room: room.getSnapshot(),
    });
    if (room.activeGame) {
      cb.sendToClient('game:state', room.activeGame.getSnapshot());
    }
    return;
  }

  const requirePlayer = () => {
    const room = roomManager.getRoomBySocket(socketId);
    const player = room?.getPlayerBySocket(socketId);
    if (!room || !player) {
      // If a phone reconnected after a network blip or DO restart without re-claiming its seat,
      // tell it immediately instead of silently black-holing taps & swings!
      cb.sendToClient('session:rejoin_needed', {});
      return null;
    }
    return { room, player };
  };

  if (event === 'player:update_profile') {
    const ctx = requirePlayer();
    if (!ctx) return;
    ctx.room.updateProfile(ctx.player.id, payload as {
      name?: string;
      avatarId?: string;
      hatId?: string;
      colorId?: string;
      ready?: boolean;
    });
    return;
  }

  if (event === 'player:lobby_reaction') {
    const ctx = requirePlayer();
    if (!ctx) return;
    ctx.room.triggerLobbyReaction(ctx.player.id, (payload.kind as LobbyReactionEvent['kind']) ?? 'confetti');
    return;
  }

  if (event === 'player:ready') {
    const ctx = requirePlayer();
    if (!ctx) return;
    ctx.room.handlePlayerReady(ctx.player.id);
    return;
  }

  if (event === 'player:select_class') {
    const ctx = requirePlayer();
    if (!ctx) return;
    if (typeof payload.classId === 'string') {
      ctx.room.handleSelectClass(ctx.player.id, payload.classId);
    }
    return;
  }

  if (event === 'game:pose') {
    const room = roomManager.getRoomBySocket(socketId);
    const player = room?.getPlayerBySocket(socketId);
    if (!room || !player) return;
    room.handlePlayerPose(player.id, payload.p);
    return;
  }

  if (event === 'game:input') {
    const ctx = requirePlayer();
    if (!ctx) return;
    ctx.room.handleGameInput(ctx.player.id, payload as PlayerInputPacket);
    return;
  }

  if (event === 'board:roll') {
    const ctx = requirePlayer();
    if (!ctx) return;
    ctx.room.handleBoardRoll(ctx.player.id);
    return;
  }

  if (event === 'board:star_decision') {
    const ctx = requirePlayer();
    if (!ctx) return;
    ctx.room.handleBoardStarDecision(ctx.player.id, Boolean(payload.buy));
    return;
  }

  // Every control message gets an answer, so the screen that sent it knows it arrived.
  let answered = false;
  const ack = (response: unknown) => {
    answered = true;
    cb.ack(response);
  };

  // Authorized TV host or VIP player commands
  const getAuthorizedRoom = () => {
    const room = roomManager.getRoomBySocket(socketId);
    if (!room) return null;
    if (room.hostSocketIds.has(socketId)) return room;
    const p = room.getPlayerBySocket(socketId);
    if (p?.isVip) return room;
    return null;
  };

  switch (event) {
    case 'control:set_theme': {
      const room = getAuthorizedRoom();
      room?.setTheme(payload.theme as PartyTheme);
      break;
    }
    case 'control:set_muted': {
      const room = getAuthorizedRoom();
      room?.setMuted(Boolean(payload.muted));
      break;
    }
    case 'control:add_bot': {
      const room = getAuthorizedRoom();
      if (!room) {
        ack({ ok: false, error: 'Unauthorized' });
        return;
      }
      ack(room.addBot());
      break;
    }
    case 'control:remove_bot': {
      const room = getAuthorizedRoom();
      room?.removeBot(typeof payload.botId === 'string' ? payload.botId : undefined);
      break;
    }
    case 'control:kick_player': {
      const room = getAuthorizedRoom();
      if (room && typeof payload.playerId === 'string') room.kickPlayer(payload.playerId);
      break;
    }
    case 'control:add_local_player': {
      const room = getAuthorizedRoom();
      if (!room) {
        ack({ ok: false, error: 'Unauthorized' });
        return;
      }
      const label = typeof payload.name === 'string' ? payload.name : undefined;
      ack(room.addLocalPlayer(label));
      break;
    }
    case 'control:local_input': {
      const room = roomManager.getRoomBySocket(socketId);
      if (room && room.hostSocketIds.has(socketId) && typeof payload.playerId === 'string' && payload.packet && typeof payload.packet === 'object') {
        room.handleGameInput(payload.playerId, payload.packet as PlayerInputPacket);
      }
      return;
    }
    case 'control:local_ready': {
      const room = roomManager.getRoomBySocket(socketId);
      if (room && room.hostSocketIds.has(socketId) && typeof payload.playerId === 'string') {
        room.handlePlayerReady(payload.playerId);
      }
      return;
    }
    case 'control:local_select_class': {
      const room = roomManager.getRoomBySocket(socketId);
      if (room && room.hostSocketIds.has(socketId) && typeof payload.playerId === 'string' && typeof payload.classId === 'string') {
        room.handleSelectClass(payload.playerId, payload.classId);
      }
      return;
    }
    case 'control:start_game': {
      const room = getAuthorizedRoom();
      if (!room) {
        ack({ ok: false, error: 'Only TV or VIP can start games' });
        return;
      }
      ack(room.startQuickGame(payload.gameId as GameId));
      break;
    }
    case 'control:start_practice': {
      const room = getAuthorizedRoom();
      if (!room) {
        ack({ ok: false, error: 'Only host screen or VIP can start Practice Mode' });
        return;
      }
      ack(room.startPracticeGame(payload.gameId as GameId));
      break;
    }
    case 'control:start_coop': {
      const room = getAuthorizedRoom();
      if (!room) {
        ack({ ok: false, error: 'Only TV or VIP can start Co-Op games' });
        return;
      }
      const startStage = typeof payload.startStage === 'number' ? payload.startStage : undefined;
      const difficulty = payload.difficulty === 'hardcore' ? 'hardcore' : 'normal';
      const savedState =
        payload.savedState && typeof payload.savedState === 'object'
          ? (payload.savedState as import('../../shared/types.js').CoopSaveData)
          : undefined;
      ack(room.startCoopGame(payload.gameId as GameId, { startStage, difficulty, savedState }));
      break;
    }
    case 'control:save_coop': {
      const room = roomManager.getRoomBySocket(socketId);
      if (!room) {
        ack({ ok: false, error: 'No active room' });
        return;
      }
      const isHost = room.hostSocketIds.has(socketId);
      const player = room.getPlayerBySocket(socketId);
      if (!isHost && !player) {
        ack({ ok: false, error: 'Unauthorized' });
        return;
      }
      ack(room.exportCoopSave());
      break;
    }
    case 'control:coop_action': {
      const room = getAuthorizedRoom();
      if (!room) {
        ack({ ok: false, error: 'Only TV or VIP can trigger Co-Op actions' });
        return;
      }
      const action = typeof payload.action === 'string' ? payload.action : '';
      ack({ ok: room.handleCoopAction(action) });
      break;
    }
    case 'control:toggle_pause': {
      const room = roomManager.getRoomBySocket(socketId);
      if (!room) {
        ack({ ok: false, error: 'No active room' });
        return;
      }
      const isHost = room.hostSocketIds.has(socketId);
      const player = room.getPlayerBySocket(socketId);
      if (!isHost && !player) {
        ack({ ok: false, error: 'Unauthorized' });
        return;
      }
      const actor = isHost ? 'TV Host' : player?.name ?? 'Player';
      ack({ ok: room.togglePause(actor), paused: room.paused });
      break;
    }
    case 'control:set_paused': {
      const room = roomManager.getRoomBySocket(socketId);
      if (!room) {
        ack({ ok: false, error: 'No active room' });
        return;
      }
      const isHost = room.hostSocketIds.has(socketId);
      const player = room.getPlayerBySocket(socketId);
      if (!isHost && !player) {
        ack({ ok: false, error: 'Unauthorized' });
        return;
      }
      const actor = isHost ? 'TV Host' : player?.name ?? 'Player';
      ack({ ok: room.setPaused(Boolean(payload.paused), actor), paused: room.paused });
      break;
    }
    case 'control:restart_game': {
      const room = getAuthorizedRoom();
      if (!room) {
        ack({ ok: false, error: 'Only host screen or VIP can restart' });
        return;
      }
      ack(room.restartActiveGame());
      break;
    }
    case 'control:restart_practice': {
      const room = getAuthorizedRoom();
      if (!room) {
        ack({ ok: false, error: 'Only host screen or VIP can restart Practice Mode' });
        return;
      }
      ack(room.restartPractice());
      break;
    }
    case 'control:start_board': {
      const room = getAuthorizedRoom();
      if (!room) {
        ack({ ok: false, error: 'Only TV or VIP can start games' });
        return;
      }
      ack(room.startBoardMode(typeof payload.maxTurns === 'number' ? payload.maxTurns : 5));
      break;
    }
    case 'control:start_cup': {
      const room = getAuthorizedRoom();
      if (!room) {
        ack({ ok: false, error: 'Only TV or VIP can start games' });
        return;
      }
      ack(room.startCupMode(String(payload.cupId || '')));
      break;
    }
    case 'control:start_shuffle': {
      const room = getAuthorizedRoom();
      if (!room) {
        ack({ ok: false, error: 'Only TV or VIP can start games' });
        return;
      }
      ack(room.startShuffleMode());
      break;
    }
    case 'control:skip_intro': {
      getAuthorizedRoom()?.skipIntro();
      break;
    }
    case 'control:continue': {
      getAuthorizedRoom()?.continueAfterResults();
      break;
    }
    case 'control:replay': {
      getAuthorizedRoom()?.replayLastGame();
      break;
    }
    case 'control:end_shuffle': {
      getAuthorizedRoom()?.endShuffleToPodium();
      break;
    }
    case 'control:return_lobby': {
      getAuthorizedRoom()?.returnToLobby();
      break;
    }
  }

  if (!answered && event.startsWith('control:')) cb.ack({ ok: true });
}
