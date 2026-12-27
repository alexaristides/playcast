import { AVATAR_OPTIONS, BOT_NAMES, HAT_OPTIONS, PLAYER_COLORS } from '../../shared/avatars.js';

function randomHex(byteCount: number): string {
  const arr = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}
import { GAME_MAP } from '../../shared/games.js';
import type {
  GameId,
  GameResultsPayload,
  GameSnapshot,
  LobbyReactionEvent,
  ModeResultsPayload,
  PartyModeType,
  PartyTheme,
  PlayerInputPacket,
  PlayerProfile,
  RoomPhase,
  RoomSnapshot,
} from '../../shared/types.js';
import { BaseGame, pickRandom } from './BaseGame.js';
import { BoardMode } from './BoardMode.js';
import { CupMode } from './CupMode.js';
import { createGame } from './GameRegistry.js';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 8;

interface PlayerInternal extends PlayerProfile {
  socketId: string | null;
  token: string;
}

export interface RoomCallbacks {
  onRoomState: (code: string, snapshot: RoomSnapshot) => void;
  onGameState: (code: string, snapshot: GameSnapshot) => void;
  onLobbyReaction: (code: string, reaction: LobbyReactionEvent) => void;
}

class PartyRoom {
  public readonly code: string;
  public hostSocketIds = new Set<string>();
  public theme: PartyTheme = 'christmas';
  public phase: RoomPhase = 'lobby';
  public mode: PartyModeType = 'quickplay';
  public muted = false;
  public players: PlayerInternal[] = [];
  public activeGame: BaseGame | null = null;
  public board: BoardMode | null = null;
  public cup: CupMode | null = null;
  public lastGameResults: GameResultsPayload | null = null;
  public modeResults: ModeResultsPayload | null = null;
  public lastActivityAt = Date.now();

  private joinBaseUrl: string;
  private callbacks: RoomCallbacks;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickAt = Date.now();
  private introDurationOverride?: number;
  private gameDurationOverride?: number;
  private practiceCoachId: string | null = null;
  private lastPracticeGameId: GameId | null = null;

  constructor(
    code: string,
    joinBaseUrl: string,
    callbacks: RoomCallbacks,
    testOpts?: { introDuration?: number; gameDuration?: number }
  ) {
    this.code = code;
    this.joinBaseUrl = joinBaseUrl;
    this.callbacks = callbacks;
    this.introDurationOverride = testOpts?.introDuration;
    this.gameDurationOverride = testOpts?.gameDuration;
  }

  public setJoinBaseUrl(url: string): void {
    this.joinBaseUrl = url;
  }

  public touch(): void {
    this.lastActivityAt = Date.now();
  }

  public getPublicPlayers(): PlayerProfile[] {
    return this.players.map(({ socketId: _s, token: _t, ...pub }) => pub);
  }

  public getSnapshot(): RoomSnapshot {
    return {
      code: this.code,
      theme: this.theme,
      phase: this.phase,
      mode: this.mode,
      players: this.getPublicPlayers(),
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      activeGameId: this.activeGame?.id ?? null,
      muted: this.muted,
      board: this.board?.getSnapshot() ?? null,
      cup: this.cup?.getSnapshot() ?? null,
      lastGameResults: this.lastGameResults,
      modeResults: this.modeResults,
      joinUrl: `${this.joinBaseUrl}/play/${this.code}`,
    };
  }

  public emitRoomState(): void {
    this.callbacks.onRoomState(this.code, this.getSnapshot());
  }

  public joinPlayer(params: {
    socketId: string;
    name?: string;
    avatarId?: string;
    hatId?: string;
    colorId?: string;
    token?: string;
  }): { ok: true; player: PlayerProfile; token: string; reconnected: boolean } | { ok: false; error: string } {
    this.touch();

    // Check reconnect token first
    if (params.token) {
      const existing = this.players.find((p) => p.token === params.token && !p.isBot);
      if (existing) {
        existing.socketId = params.socketId;
        existing.connected = true;
        if (params.name) existing.name = sanitizeName(params.name, existing.name);
        if (params.avatarId && AVATAR_OPTIONS.some((a) => a.id === params.avatarId)) {
          existing.avatarId = params.avatarId;
        }
        if (params.hatId && HAT_OPTIONS.some((h) => h.id === params.hatId)) {
          existing.hatId = params.hatId;
        }
        this.activeGame?.updatePlayerConnection(existing.id, true);
        this.ensureVip();
        this.emitRoomState();
        const { socketId: _s, token, ...pub } = existing;
        return { ok: true, player: pub, token, reconnected: true };
      }
    }

    if (this.players.length >= MAX_PLAYERS) {
      return { ok: false, error: `Room ${this.code} is full (${MAX_PLAYERS}/${MAX_PLAYERS} players)!` };
    }

    const usedColors = new Set(this.players.map((p) => p.color));
    const requestedColor = PLAYER_COLORS.find((c) => c.id === params.colorId && !usedColors.has(c.hex));
    const chosenColor = requestedColor ?? PLAYER_COLORS.find((c) => !usedColors.has(c.hex)) ?? PLAYER_COLORS[this.players.length % PLAYER_COLORS.length];

    const avatar =
      AVATAR_OPTIONS.find((a) => a.id === params.avatarId) ??
      AVATAR_OPTIONS[this.players.length % AVATAR_OPTIONS.length];
    const hat =
      HAT_OPTIONS.find((h) => h.id === params.hatId) ??
      HAT_OPTIONS[this.players.length % HAT_OPTIONS.length];

    const id = `p_${randomHex(4)}`;
    const token = randomHex(12);
    const fallbackName = `Player ${this.players.length + 1}`;
    const cleanName = sanitizeName(params.name, fallbackName);

    const player: PlayerInternal = {
      id,
      socketId: params.socketId,
      token,
      name: cleanName,
      avatarId: avatar.id,
      hatId: hat.id,
      color: chosenColor.hex,
      colorLight: chosenColor.light,
      colorDark: chosenColor.dark,
      connected: true,
      isVip: false,
      isBot: false,
      ready: true,
      sessionScore: 0,
      wins: 0,
      joinedAt: Date.now(),
    };

    this.players.push(player);
    this.ensureVip();
    this.board?.syncPlayers(this.getPublicPlayers());
    this.cup?.syncPlayers(this.getPublicPlayers());
    this.emitRoomState();

    const { socketId: _s, token: t, ...pub } = player;
    return { ok: true, player: pub, token: t, reconnected: false };
  }

  public updateProfile(
    playerId: string,
    patch: { name?: string; avatarId?: string; hatId?: string; colorId?: string; ready?: boolean }
  ): boolean {
    const p = this.players.find((pl) => pl.id === playerId);
    if (!p) return false;
    this.touch();
    if (patch.name !== undefined) p.name = sanitizeName(patch.name, p.name);
    if (patch.avatarId && AVATAR_OPTIONS.some((a) => a.id === patch.avatarId)) p.avatarId = patch.avatarId;
    if (patch.hatId && HAT_OPTIONS.some((h) => h.id === patch.hatId)) p.hatId = patch.hatId;
    if (patch.colorId) {
      const col = PLAYER_COLORS.find((c) => c.id === patch.colorId);
      const taken = this.players.some((other) => other.id !== playerId && other.color === col?.hex);
      if (col && !taken) {
        p.color = col.hex;
        p.colorLight = col.light;
        p.colorDark = col.dark;
      }
    }
    if (typeof patch.ready === 'boolean') p.ready = patch.ready;
    this.emitRoomState();
    return true;
  }

  public addBot(): { ok: boolean; error?: string } {
    if (this.players.length >= MAX_PLAYERS) {
      return { ok: false, error: 'Room already has 8 players' };
    }
    this.touch();
    const usedNames = new Set(this.players.map((p) => p.name.toLowerCase()));
    const botName = BOT_NAMES.find((n) => !usedNames.has(n.toLowerCase())) ?? `Bot ${this.players.length + 1}`;
    const usedColors = new Set(this.players.map((p) => p.color));
    const color = PLAYER_COLORS.find((c) => !usedColors.has(c.hex)) ?? PLAYER_COLORS[this.players.length % PLAYER_COLORS.length];
    const avatar = AVATAR_OPTIONS[this.players.length % AVATAR_OPTIONS.length];
    const hat = HAT_OPTIONS[this.players.length % HAT_OPTIONS.length];

    this.players.push({
      id: `bot_${randomHex(3)}`,
      socketId: null,
      token: '',
      name: `${botName} 🤖`,
      avatarId: avatar.id,
      hatId: hat.id,
      color: color.hex,
      colorLight: color.light,
      colorDark: color.dark,
      connected: true,
      isVip: false,
      isBot: true,
      ready: true,
      sessionScore: 0,
      wins: 0,
      joinedAt: Date.now(),
    });
    this.board?.syncPlayers(this.getPublicPlayers());
    this.cup?.syncPlayers(this.getPublicPlayers());
    this.emitRoomState();
    return { ok: true };
  }

  public removeBot(botId?: string): boolean {
    const idx = botId
      ? this.players.findIndex((p) => p.id === botId && p.isBot)
      : [...this.players].reverse().findIndex((p) => p.isBot);
    if (idx < 0) return false;
    const realIdx = botId ? idx : this.players.length - 1 - idx;
    this.players.splice(realIdx, 1);
    this.emitRoomState();
    return true;
  }

  public kickPlayer(playerId: string): boolean {
    const idx = this.players.findIndex((p) => p.id === playerId);
    if (idx < 0) return false;
    this.players.splice(idx, 1);
    this.ensureVip();
    this.emitRoomState();
    return true;
  }

  public disconnectSocket(socketId: string): void {
    this.hostSocketIds.delete(socketId);
    const p = this.players.find((pl) => pl.socketId === socketId);
    if (!p) return;
    p.connected = false;
    p.socketId = null;
    this.activeGame?.updatePlayerConnection(p.id, false);
    this.ensureVip();
    this.emitRoomState();
  }

  public getPlayerBySocket(socketId: string): PlayerInternal | undefined {
    return this.players.find((p) => p.socketId === socketId);
  }

  private ensureVip(): void {
    const humans = this.players.filter((p) => !p.isBot);
    const connectedVip = humans.find((p) => p.isVip && p.connected);
    if (connectedVip) return;
    for (const p of this.players) p.isVip = false;
    const next = humans.find((p) => p.connected) ?? humans[0];
    if (next) next.isVip = true;
  }

  public setTheme(theme: PartyTheme): void {
    if (theme !== 'christmas' && theme !== 'wii' && theme !== 'neon') return;
    this.theme = theme;
    this.touch();
    this.emitRoomState();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.touch();
    this.emitRoomState();
  }

  public triggerLobbyReaction(playerId: string, kind: LobbyReactionEvent['kind']): void {
    const p = this.players.find((pl) => pl.id === playerId);
    if (!p) return;
    const validKinds: LobbyReactionEvent['kind'][] = ['snowball', 'confetti', 'cheer', 'bell', 'star'];
    const safeKind = validKinds.includes(kind) ? kind : 'confetti';
    this.callbacks.onLobbyReaction(this.code, {
      id: randomHex(4),
      playerId: p.id,
      playerName: p.name,
      color: p.color,
      kind: safeKind,
      x: 12 + Math.random() * 76,
      y: 16 + Math.random() * 64,
      timestamp: Date.now(),
    });
  }

  public canStart(): { ok: true } | { ok: false; error: string } {
    if (this.players.length < MIN_PLAYERS) {
      return {
        ok: false,
        error: `Need ${MIN_PLAYERS}+ players for Party Matches — or open Practice Mode to play solo!`,
      };
    }
    return { ok: true };
  }

  private cleanupPracticeCoach(): void {
    if (!this.practiceCoachId) return;
    const idx = this.players.findIndex((p) => p.id === this.practiceCoachId);
    if (idx >= 0) this.players.splice(idx, 1);
    this.practiceCoachId = null;
  }

  private ensurePracticeCoachIfSolo(): void {
    if (this.players.length >= 2) return;
    const usedColors = new Set(this.players.map((p) => p.color));
    const color =
      PLAYER_COLORS.find((c) => !usedColors.has(c.hex)) ?? PLAYER_COLORS[1 % PLAYER_COLORS.length];
    const id = `coach_${randomHex(3)}`;
    this.practiceCoachId = id;
    this.players.push({
      id,
      socketId: null,
      token: '',
      name: 'Practice Coach',
      avatarId: 'robot',
      hatId: 'halo',
      color: color.hex,
      colorLight: color.light,
      colorDark: color.dark,
      connected: true,
      isVip: false,
      isBot: true,
      ready: true,
      sessionScore: 0,
      wins: 0,
      joinedAt: Date.now(),
    });
  }

  public startQuickGame(gameId: GameId): { ok: boolean; error?: string } {
    this.cleanupPracticeCoach();
    const check = this.canStart();
    if (!check.ok) return check;
    if (!GAME_MAP[gameId]) return { ok: false, error: `Unknown game: ${gameId}` };

    this.touch();
    this.mode = 'quickplay';
    this.board = null;
    this.cup = null;
    this.modeResults = null;
    this.launchGame(gameId);
    return { ok: true };
  }

  public startPracticeGame(gameId: GameId): { ok: boolean; error?: string } {
    if (!GAME_MAP[gameId]) return { ok: false, error: `Unknown game: ${gameId}` };
    // Remove any previous temporary coach before checking real roster count
    this.cleanupPracticeCoach();
    if (this.players.length < 1) {
      return {
        ok: false,
        error: 'Scan the QR code with at least 1 phone (or tap "+ Bot") to start Practice Mode!',
      };
    }

    this.touch();
    this.mode = 'practice';
    this.lastPracticeGameId = gameId;
    this.board = null;
    this.cup = null;
    this.modeResults = null;
    this.ensurePracticeCoachIfSolo();
    this.launchGame(gameId, {
      introDuration: this.introDurationOverride ?? 1.2,
      durationOverride: this.gameDurationOverride ?? 180,
    });
    return { ok: true };
  }

  public restartPractice(): { ok: boolean; error?: string } {
    const gid = this.activeGame?.id ?? this.lastPracticeGameId ?? this.lastGameResults?.gameId;
    if (!gid) return { ok: false, error: 'No active practice game' };
    return this.startPracticeGame(gid);
  }

  public startBoardMode(maxTurns = 5): { ok: boolean; error?: string } {
    this.cleanupPracticeCoach();
    const check = this.canStart();
    if (!check.ok) return check;

    this.touch();
    this.mode = 'board';
    this.cup = null;
    this.activeGame = null;
    this.lastGameResults = null;
    this.modeResults = null;
    this.board = new BoardMode(this.getPublicPlayers(), maxTurns);
    this.phase = 'board';
    this.startLoop();
    this.emitRoomState();
    return { ok: true };
  }

  public startCupMode(cupId: string): { ok: boolean; error?: string } {
    this.cleanupPracticeCoach();
    const check = this.canStart();
    if (!check.ok) return check;

    this.touch();
    this.mode = 'cup';
    this.board = null;
    this.activeGame = null;
    this.lastGameResults = null;
    this.modeResults = null;
    this.cup = new CupMode(this.getPublicPlayers(), { cupId, isShuffle: false });
    this.phase = 'cup_intro';
    this.stopLoop();
    this.emitRoomState();
    return { ok: true };
  }

  public startShuffleMode(): { ok: boolean; error?: string } {
    this.cleanupPracticeCoach();
    const check = this.canStart();
    if (!check.ok) return check;

    this.touch();
    this.mode = 'shuffle';
    this.board = null;
    this.activeGame = null;
    this.lastGameResults = null;
    this.modeResults = null;
    this.cup = new CupMode(this.getPublicPlayers(), { isShuffle: true });
    this.launchGame(this.cup.getCurrentGameId());
    return { ok: true };
  }

  public startNextCupGame(): { ok: boolean; error?: string } {
    if (!this.cup) return { ok: false, error: 'No active cup' };
    this.touch();
    this.launchGame(this.cup.getCurrentGameId());
    return { ok: true };
  }

  public handleBoardRoll(playerId: string): boolean {
    if (this.phase !== 'board' || !this.board) return false;
    this.touch();
    const ok = this.board.rollDice(playerId);
    if (ok) this.emitRoomState();
    return ok;
  }

  public handleBoardStarDecision(playerId: string, buy: boolean): boolean {
    if (this.phase !== 'board' || !this.board) return false;
    this.touch();
    const ok = this.board.respondStarOffer(playerId, buy);
    if (ok) this.emitRoomState();
    return ok;
  }

  public handleGameInput(playerId: string, packet: PlayerInputPacket): void {
    if (!this.activeGame || this.phase !== 'playing') return;
    this.touch();
    this.activeGame.handleInput(playerId, packet);
  }

  public skipIntro(): void {
    if (this.activeGame && this.phase === 'game_intro') {
      this.activeGame.skipIntro();
      this.phase = 'playing';
      this.emitRoomState();
      this.callbacks.onGameState(this.code, this.activeGame.getSnapshot());
    }
  }

  public continueAfterResults(): void {
    this.touch();
    if (this.phase === 'cup_intro' && this.cup) {
      this.launchGame(this.cup.getCurrentGameId());
      return;
    }

    if (this.phase !== 'game_results') {
      this.returnToLobby();
      return;
    }

    if (this.mode === 'board' && this.board) {
      if (this.board.subPhase === 'finished') {
        this.modeResults = this.board.buildFinalResults();
        this.phase = 'mode_results';
        this.stopLoop();
        this.emitRoomState();
      } else {
        this.phase = 'board';
        this.startLoop();
        this.emitRoomState();
      }
      return;
    }

    if ((this.mode === 'cup' || this.mode === 'shuffle') && this.cup) {
      if (!this.cup.isShuffle && this.cup.currentIndex >= this.cup.gameIds.length) {
        this.modeResults = this.cup.buildFinalResults();
        this.phase = 'mode_results';
        this.stopLoop();
        this.emitRoomState();
      } else {
        this.launchGame(this.cup.getCurrentGameId());
      }
      return;
    }

    this.returnToLobby();
  }

  public replayLastGame(): void {
    if (!this.lastGameResults) return;
    if (this.mode === 'practice') {
      this.startPracticeGame(this.lastGameResults.gameId);
      return;
    }
    this.startQuickGame(this.lastGameResults.gameId);
  }

  public endShuffleToPodium(): void {
    if (!this.cup) return;
    this.activeGame = null;
    this.stopLoop();
    this.modeResults = this.cup.buildFinalResults();
    this.phase = 'mode_results';
    this.emitRoomState();
  }

  public returnToLobby(): void {
    this.touch();
    this.stopLoop();
    this.cleanupPracticeCoach();
    this.activeGame = null;
    this.board = null;
    this.cup = null;
    this.lastGameResults = null;
    this.modeResults = null;
    this.phase = 'lobby';
    this.emitRoomState();
  }

  private launchGame(
    gameId: GameId,
    overrides?: { introDuration?: number; durationOverride?: number }
  ): void {
    this.activeGame = createGame(gameId, this.getPublicPlayers(), {
      introDuration: overrides?.introDuration ?? this.introDurationOverride,
      durationOverride: overrides?.durationOverride ?? this.gameDurationOverride,
    });
    this.activeGame.init();
    this.lastGameResults = null;
    this.phase = this.activeGame.phase === 'intro' ? 'game_intro' : 'playing';
    this.startLoop();
    this.emitRoomState();
    this.callbacks.onGameState(this.code, this.activeGame.getSnapshot());
  }

  private startLoop(): void {
    this.stopLoop();
    this.lastTickAt = Date.now();
    this.tickTimer = setInterval(() => this.tick(), 50);
  }

  private stopLoop(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private tick(): void {
    const now = Date.now();
    const dt = Math.min(0.12, Math.max(0.01, (now - this.lastTickAt) / 1000));
    this.lastTickAt = now;

    if (this.phase === 'board' && this.board) {
      const prevSub = this.board.subPhase;
      const prevRoller = this.board.getActiveRollerId();
      const prevEventId = this.board.getSnapshot().lastEvent?.id;
      const outcome = this.board.tick(dt);

      if (outcome.launchMinigame) {
        this.launchGame(outcome.launchMinigame);
        return;
      }

      const snap = this.board.getSnapshot();
      if (snap.subPhase !== prevSub || snap.activeRollerId !== prevRoller || snap.lastEvent?.id !== prevEventId) {
        this.emitRoomState();
      }
      return;
    }

    if (this.activeGame && (this.phase === 'game_intro' || this.phase === 'playing')) {
      const prevPhase = this.activeGame.phase;
      this.activeGame.step(dt);
      const snapshot = this.activeGame.getSnapshot();

      if (prevPhase === 'intro' && snapshot.phase === 'playing') {
        this.phase = 'playing';
        this.emitRoomState();
      }

      this.callbacks.onGameState(this.code, snapshot);

      if (snapshot.phase === 'finished') {
        this.handleGameFinished();
      }
    }
  }

  private handleGameFinished(): void {
    if (!this.activeGame) return;
    const results = this.activeGame.getResults();
    this.lastGameResults = results;
    this.stopLoop();

    // Update persistent session scores & win counts (skip in Practice Mode!)
    if (this.mode !== 'practice') {
      for (const entry of results.entries) {
        const p = this.players.find((pl) => pl.id === entry.playerId);
        if (p) {
          p.sessionScore += entry.pointsAwarded;
          if (entry.rank === 1) p.wins += 1;
        }
      }
    }

    if (this.mode === 'board' && this.board) {
      this.board.applyMinigameResults(results);
    } else if ((this.mode === 'cup' || this.mode === 'shuffle') && this.cup) {
      this.cup.applyGameResults(results);
    }

    this.activeGame = null;
    this.phase = 'game_results';
    this.emitRoomState();
  }

  public destroy(): void {
    this.stopLoop();
    this.activeGame = null;
  }
}

function sanitizeName(raw: string | undefined, fallback: string): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[<>&"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return cleaned.length > 0 ? cleaned : fallback;
}

export class RoomManager {
  private rooms = new Map<string, PartyRoom>();
  private socketToRoom = new Map<string, string>();
  private joinBaseUrl: string;
  private callbacks: RoomCallbacks;
  private cleanupTimer: ReturnType<typeof setInterval>;
  private testOpts?: { introDuration?: number; gameDuration?: number };

  constructor(
    joinBaseUrl: string,
    callbacks: RoomCallbacks,
    testOpts?: { introDuration?: number; gameDuration?: number }
  ) {
    this.joinBaseUrl = joinBaseUrl;
    this.callbacks = callbacks;
    this.testOpts = testOpts;
    this.cleanupTimer = setInterval(() => this.pruneIdleRooms(), 60_000);
  }

  public setJoinBaseUrl(url: string): void {
    this.joinBaseUrl = url;
    for (const room of this.rooms.values()) {
      room.setJoinBaseUrl(url);
    }
  }

  public createRoom(hostSocketId: string, preferredCode?: string): PartyRoom {
    const code = preferredCode && !this.rooms.has(preferredCode) ? preferredCode : this.generateCode();
    const room = new PartyRoom(code, this.joinBaseUrl, this.callbacks, this.testOpts);
    room.hostSocketIds.add(hostSocketId);
    this.rooms.set(code, room);
    this.socketToRoom.set(hostSocketId, code);
    return room;
  }

  public attachHost(code: string, hostSocketId: string): PartyRoom | null {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return null;
    room.hostSocketIds.add(hostSocketId);
    room.touch();
    this.socketToRoom.set(hostSocketId, room.code);
    return room;
  }

  public getRoom(code: string): PartyRoom | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  public getRoomBySocket(socketId: string): PartyRoom | undefined {
    const code = this.socketToRoom.get(socketId);
    if (!code) return undefined;
    return this.rooms.get(code);
  }

  public registerPlayerSocket(socketId: string, code: string): void {
    this.socketToRoom.set(socketId, code.toUpperCase());
  }

  public handleDisconnect(socketId: string): void {
    const code = this.socketToRoom.get(socketId);
    this.socketToRoom.delete(socketId);
    if (!code) return;
    const room = this.rooms.get(code);
    room?.disconnectSocket(socketId);
  }

  public getStats(): { activeRooms: number; totalPlayers: number } {
    let totalPlayers = 0;
    for (const r of this.rooms.values()) totalPlayers += r.players.length;
    return { activeRooms: this.rooms.size, totalPlayers };
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += pickRandom([...ROOM_ALPHABET]);
      }
      if (!this.rooms.has(code)) return code;
    }
    return randomHex(2).toUpperCase();
  }

  private pruneIdleRooms(): void {
    const cutoff = Date.now() - 4 * 60 * 60 * 1000; // 4 hours idle
    for (const [code, room] of this.rooms.entries()) {
      if (room.lastActivityAt < cutoff && room.hostSocketIds.size === 0) {
        room.destroy();
        this.rooms.delete(code);
      }
    }
  }

  public shutdown(): void {
    clearInterval(this.cleanupTimer);
    for (const room of this.rooms.values()) {
      room.destroy();
    }
    this.rooms.clear();
    this.socketToRoom.clear();
  }
}
