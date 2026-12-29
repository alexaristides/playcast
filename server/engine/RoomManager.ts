import { AVATAR_OPTIONS, BOT_NAMES, HAT_OPTIONS, PLAYER_COLORS } from '../../shared/avatars.js';

function randomHex(byteCount: number): string {
  const arr = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}
import { GAME_MAP } from '../../shared/games.js';
import type {
  CoopSaveData,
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
/** Server simulation + broadcast interval (~30 Hz). Every tick uses real elapsed dt. */
const TICK_INTERVAL_MS = 33;
/** A Continue arriving this soon after the final podium appeared is a duplicate tap, not a decision. */
const MODE_RESULTS_CONTINUE_GUARD_MS = 800;

interface PlayerInternal extends PlayerProfile {
  socketId: string | null;
  token: string;
}

export interface RoomCallbacks {
  onRoomState: (code: string, snapshot: RoomSnapshot) => void;
  onGameState: (code: string, snapshot: GameSnapshot) => void;
  onLobbyReaction: (code: string, reaction: LobbyReactionEvent) => void;
  /**
   * Send one message straight to particular connections (the TV screens), outside the game tick.
   * Optional: without it the live "phone mirror" on the TV is simply off.
   */
  sendTo?: (socketIds: Iterable<string>, event: string, payload: unknown) => void;
}

/** A player's live phone pose is relayed at most this often (the phone sends 30 to 60 a second). */
const POSE_MIN_INTERVAL_MS = 10;
/**
 * Delay inside the screen itself, on top of the network: about half a game step waiting to be sent,
 * a frame for the browser to draw it, and a typical television's own picture processing.
 */
const SCREEN_DELAY_SEC = 0.1;
/** Assumed round trip for a client that has not reported one yet, ms. */
const DEFAULT_RTT_MS = 60;
const MAX_REPORTED_RTT_MS = 400;

class PartyRoom {
  public readonly code: string;
  public hostSocketIds = new Set<string>();
  private hostRttMs = new Map<string, number>();
  private playerRttMs = new Map<string, number>();
  public theme: PartyTheme = 'christmas';
  public phase: RoomPhase = 'lobby';
  public mode: PartyModeType = 'quickplay';
  public muted = false;
  public paused = false;
  public pausedBy: string | null = null;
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
  private lastCoopOptions: { startStage?: number; difficulty?: 'normal' | 'hardcore' } | null = null;
  private lastAutoSaveKey = '';
  /** When the final podium appeared: a duplicate Continue right after it must not skip the podium. */
  private modeResultsShownAt = 0;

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
      paused: this.paused,
      pausedBy: this.pausedBy,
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
        // Board keeps its own roster: tell it this phone is back (and give it a full turn timer).
        this.board?.setPlayerConnected(existing.id, true);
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
    // Bots are stored as "<Name> 🤖", so compare against the decorated name too (every bot used to be "Elfie").
    const usedNames = new Set(this.players.map((p) => p.name.toLowerCase()));
    const botName =
      BOT_NAMES.find((n) => !usedNames.has(n.toLowerCase()) && !usedNames.has(`${n} 🤖`.toLowerCase())) ??
      `Bot ${this.players.length + 1}`;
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

  public addLocalPlayer(label?: string): { ok: true; player: PlayerProfile } | { ok: false; error: string } {
    if (this.players.length >= MAX_PLAYERS) {
      return { ok: false, error: `Room already has ${MAX_PLAYERS} players` };
    }
    this.touch();
    const usedColors = new Set(this.players.map((p) => p.color));
    const color = PLAYER_COLORS.find((c) => !usedColors.has(c.hex)) ?? PLAYER_COLORS[this.players.length % PLAYER_COLORS.length];
    const avatar = AVATAR_OPTIONS[this.players.length % AVATAR_OPTIONS.length];
    const hat = HAT_OPTIONS[this.players.length % HAT_OPTIONS.length];
    const id = `pad_${randomHex(4)}`;
    const cleanName = sanitizeName(label, `Controller P${this.players.length + 1}`);

    const player: PlayerInternal = {
      id,
      socketId: null,
      token: '',
      name: cleanName,
      avatarId: avatar.id,
      hatId: hat.id,
      color: color.hex,
      colorLight: color.light,
      colorDark: color.dark,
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
    const { socketId: _s, token: _t, ...pub } = player;
    return { ok: true, player: pub };
  }

  public removeBot(botId?: string): boolean {
    const idx = botId
      ? this.players.findIndex((p) => p.id === botId && p.isBot)
      : [...this.players].reverse().findIndex((p) => p.isBot);
    if (idx < 0) return false;
    const realIdx = botId ? idx : this.players.length - 1 - idx;
    this.players.splice(realIdx, 1);
    this.board?.syncPlayers(this.getPublicPlayers());
    this.cup?.syncPlayers(this.getPublicPlayers());
    this.emitRoomState();
    return true;
  }

  public kickPlayer(playerId: string): boolean {
    const idx = this.players.findIndex((p) => p.id === playerId);
    if (idx < 0) return false;
    this.players.splice(idx, 1);
    this.ensureVip();
    this.board?.syncPlayers(this.getPublicPlayers());
    this.cup?.syncPlayers(this.getPublicPlayers());
    this.emitRoomState();
    return true;
  }

  public disconnectSocket(socketId: string): void {
    this.hostSocketIds.delete(socketId);
    this.hostRttMs.delete(socketId);
    const p = this.players.find((pl) => pl.socketId === socketId);
    if (!p) return;
    p.connected = false;
    p.socketId = null;
    this.activeGame?.updatePlayerConnection(p.id, false);
    // Board keeps its own roster: a dropped phone must be auto-rolled quickly, not waited on.
    this.board?.setPlayerConnected(p.id, false);
    this.ensureVip();
    this.emitRoomState();
  }

  public getPlayerBySocket(socketId: string): PlayerInternal | undefined {
    return this.players.find((p) => p.socketId === socketId);
  }

  private ensureVip(): void {
    const humans = this.players.filter((p) => !p.isBot);
    const connectedPhoneVip = humans.find((p) => p.isVip && p.connected && p.socketId !== null);
    if (connectedPhoneVip) return;
    const anyPhone = humans.find((p) => p.connected && p.socketId !== null);
    if (anyPhone) {
      for (const p of this.players) p.isVip = false;
      anyPhone.isVip = true;
      return;
    }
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
      introDuration: this.introDurationOverride ?? 4.5,
      durationOverride: this.gameDurationOverride ?? 180,
    });
    return { ok: true };
  }

  public restartPractice(): { ok: boolean; error?: string } {
    const gid = this.activeGame?.id ?? this.lastPracticeGameId ?? this.lastGameResults?.gameId;
    if (!gid) return { ok: false, error: 'No active practice game' };
    return this.startPracticeGame(gid);
  }

  public startCoopGame(
    gameId: GameId,
    options?: { startStage?: number; difficulty?: 'normal' | 'hardcore'; savedState?: CoopSaveData }
  ): { ok: boolean; error?: string } {
    const def = GAME_MAP[gameId];
    if (!def || !def.isCoop) return { ok: false, error: `Unknown co-op game: ${gameId}` };
    this.cleanupPracticeCoach();

    if (this.players.length < def.minPlayers) {
      return {
        ok: false,
        error: `Scan the QR code with at least ${def.minPlayers} phone (or tap "+ AI Ally") to launch ${def.title}!`,
      };
    }
    if (this.players.length > def.maxPlayers) {
      return {
        ok: false,
        error: `${def.title} supports 1–${def.maxPlayers} players. Remove extra players or bots to ${def.maxPlayers} or fewer!`,
      };
    }

    this.touch();
    this.mode = 'coop';
    this.lastCoopOptions = {
      startStage: options?.startStage ?? options?.savedState?.stage,
      difficulty: options?.difficulty ?? options?.savedState?.difficulty,
    };
    this.lastAutoSaveKey = '';
    this.board = null;
    this.cup = null;
    this.modeResults = null;
    this.launchGame(gameId, {
      introDuration: options?.savedState ? 0 : undefined,
      startStage: options?.startStage,
      difficulty: options?.difficulty ?? options?.savedState?.difficulty,
      savedState: options?.savedState,
    });
    if (options?.savedState && this.activeGame) {
      this.activeGame.skipIntro();
      this.phase = 'playing';
      this.emitRoomState();
      this.callbacks.onGameState(this.code, this.activeGame.getSnapshot());
    }
    return { ok: true };
  }

  public exportCoopSave(): { ok: true; save: CoopSaveData } | { ok: false; error: string } {
    if (this.mode !== 'coop' || !this.activeGame || this.phase !== 'playing') {
      return { ok: false, error: 'Can only save during an active Co-Op run' };
    }
    const save = this.activeGame.exportSaveData();
    if (!save) {
      return { ok: false, error: 'Run has already ended — cannot save' };
    }
    this.touch();
    if (this.callbacks.sendTo && this.hostSocketIds.size > 0) {
      this.callbacks.sendTo(this.hostSocketIds, 'coop:save_data', { save, manual: true });
    }
    return { ok: true, save };
  }

  public restartActiveGame(): { ok: boolean; error?: string } {
    if (!this.activeGame) return { ok: false, error: 'No active game to restart' };
    const gid = this.activeGame.id;
    if (this.mode === 'coop') {
      return this.startCoopGame(gid, this.lastCoopOptions ?? undefined);
    }
    if (this.mode === 'practice') {
      return this.startPracticeGame(gid);
    }
    if (this.mode === 'quickplay') {
      return this.startQuickGame(gid);
    }
    // In board/cup/shuffle, restarting the current minigame cleanly relaunches it
    this.launchGame(gid);
    return { ok: true };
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
    if (!this.activeGame || this.phase !== 'playing' || this.paused) return;
    this.touch();
    this.activeGame.handleInput(playerId, packet);
  }

  public setPaused(paused: boolean, actorName?: string): boolean {
    if (!this.activeGame || this.phase !== 'playing') {
      if (this.paused) {
        this.paused = false;
        this.pausedBy = null;
        this.emitRoomState();
      }
      return false;
    }
    this.touch();
    this.paused = paused;
    this.pausedBy = paused ? (actorName || 'TV Host') : null;
    this.activeGame.setPaused(this.paused, this.pausedBy);
    if (!this.paused) {
      // Reset tick baseline so resuming never causes a large dt jump
      this.lastTickAt = Date.now();
    }
    this.emitRoomState();
    this.callbacks.onGameState(this.code, this.activeGame.getSnapshot());
    return true;
  }

  public togglePause(actorName?: string): boolean {
    return this.setPaused(!this.paused, actorName);
  }

  public handleSelectClass(playerId: string, classId: string): boolean {
    if (!this.activeGame || this.phase !== 'game_intro') return false;
    const game = this.activeGame as unknown as { selectClass?: (pid: string, cid: string) => boolean };
    if (typeof game.selectClass !== 'function') return false;
    this.touch();
    const ok = game.selectClass(playerId, classId);
    if (ok) {
      this.callbacks.onGameState(this.code, this.activeGame.getSnapshot());
    }
    return ok;
  }

  public handleCoopAction(action: string): boolean {
    if (!this.activeGame || this.phase !== 'playing' || this.paused) return false;
    const game = this.activeGame as unknown as { handleCoopAction?: (act: string) => boolean };
    if (typeof game.handleCoopAction !== 'function') return false;
    this.touch();
    const ok = game.handleCoopAction(action);
    if (ok) {
      const snap = this.activeGame.getSnapshot();
      this.callbacks.onGameState(this.code, snap);
      if (snap.phase === 'finished') {
        this.handleGameFinished();
      }
    }
    return ok;
  }

  /** A phone tapped "Ready" on the how-to-play screen; the game starts early once everyone has. */
  private lastPoseAt = new Map<string, number>();

  /**
   * Live pose of a player's phone ([axis xyz, screen xyz, sender clock]), passed straight on to the TV
   * so the bat / racket / club there copies the hand. It skips the game tick on purpose: every
   * millisecond of delay is visible. The game itself never reads it.
   */
  public handlePlayerPose(playerId: string, raw: unknown): void {
    if (!this.activeGame || (this.phase !== 'game_intro' && this.phase !== 'playing')) return;
    if (!this.callbacks.sendTo || this.hostSocketIds.size === 0) return;
    if (!Array.isArray(raw) || raw.length !== 7) return;
    const p: number[] = [];
    for (let i = 0; i < 7; i++) {
      const v = raw[i];
      if (typeof v !== 'number' || !Number.isFinite(v)) return;
      const limit = i < 6 ? 1000 : 60000;
      p.push(Math.max(i < 6 ? -limit : 0, Math.min(limit, Math.round(v))));
    }
    const now = Date.now();
    if (now - (this.lastPoseAt.get(playerId) ?? 0) < POSE_MIN_INTERVAL_MS) return;
    this.lastPoseAt.set(playerId, now);
    this.callbacks.sendTo(this.hostSocketIds, 'game:pose', { id: playerId, p });
  }

  /** A client's own measurement of its round trip to this server, sent with its heartbeat. */
  public noteLatency(socketId: string, raw: unknown): void {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return;
    const rtt = Math.min(MAX_REPORTED_RTT_MS, raw);
    if (this.hostSocketIds.has(socketId)) {
      this.hostRttMs.set(socketId, rtt);
      return;
    }
    const player = this.getPlayerBySocket(socketId);
    if (player) this.playerRttMs.set(player.id, rtt);
  }

  /**
   * Seconds between the game changing here and this player's reaction to it arriving back: the trip
   * to the TV, the TV drawing it, and the trip back from the phone. Timing games judge a swing
   * against the game as it stood this long ago (see BaseGame.lagFor).
   */
  public inputLagSec(playerId: string): number {
    const phone = this.playerRttMs.get(playerId) ?? DEFAULT_RTT_MS;
    let screen = DEFAULT_RTT_MS;
    if (this.hostRttMs.size > 0) {
      // With several screens open nobody can know which one this player is watching: take the middle.
      const all = [...this.hostRttMs.values()].sort((a, b) => a - b);
      screen = all[Math.floor(all.length / 2)];
    }
    // Half of each round trip is one leg: server to TV, and phone to server.
    return SCREEN_DELAY_SEC + (phone + screen) / 2000;
  }

  public handlePlayerReady(playerId: string): void {
    if (!this.activeGame || this.phase !== 'game_intro') return;
    this.touch();
    this.activeGame.markReady(playerId);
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

    // The final podium's Continue button goes back to the lobby — but not if this is just the
    // second half of the double tap that revealed the podium a moment ago.
    if (this.phase === 'mode_results') {
      if (Date.now() - this.modeResultsShownAt < MODE_RESULTS_CONTINUE_GUARD_MS) return;
      this.returnToLobby();
      return;
    }

    // Continue only means something on a results screen. A duplicate / late Continue (double tap,
    // or TV + VIP phone both pressing it) arrives after the phase already advanced: ignore it so it
    // can never wipe a cup or board in progress. Leaving early has its own explicit control
    // (`control:return_lobby`).
    if (this.phase !== 'game_results') return;

    if (this.mode === 'board' && this.board) {
      if (this.board.subPhase === 'finished') {
        this.modeResults = this.board.buildFinalResults();
        this.modeResultsShownAt = Date.now();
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
        this.modeResultsShownAt = Date.now();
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
    // "Play Again" / "Practice Again" only exists on quick-play, practice, or co-op results. Anywhere else
    // (a stray / late packet during a cup or board) must never silently replace the running mode.
    if (this.phase !== 'game_results' || !this.lastGameResults) return;
    if (this.mode === 'practice') {
      this.startPracticeGame(this.lastGameResults.gameId);
      return;
    }
    if (this.mode === 'coop') {
      this.startCoopGame(this.lastGameResults.gameId, this.lastCoopOptions ?? undefined);
      return;
    }
    if (this.mode !== 'quickplay') return;
    this.startQuickGame(this.lastGameResults.gameId);
  }

  public endShuffleToPodium(): void {
    if (!this.cup) return;
    this.activeGame = null;
    this.paused = false;
    this.pausedBy = null;
    this.stopLoop();
    this.modeResults = this.cup.buildFinalResults();
    this.modeResultsShownAt = Date.now();
    this.phase = 'mode_results';
    this.emitRoomState();
  }

  public returnToLobby(): void {
    this.touch();
    this.stopLoop();
    this.cleanupPracticeCoach();
    this.activeGame = null;
    this.paused = false;
    this.pausedBy = null;
    this.board = null;
    this.cup = null;
    this.lastGameResults = null;
    this.modeResults = null;
    this.phase = 'lobby';
    this.emitRoomState();
  }

  private launchGame(
    gameId: GameId,
    overrides?: {
      introDuration?: number;
      durationOverride?: number;
      startStage?: number;
      difficulty?: 'normal' | 'hardcore';
      savedState?: CoopSaveData;
    }
  ): void {
    this.paused = false;
    this.pausedBy = null;
    this.activeGame = createGame(gameId, this.getPublicPlayers(), {
      introDuration: overrides?.introDuration ?? this.introDurationOverride,
      durationOverride: overrides?.durationOverride ?? this.gameDurationOverride,
      startStage: overrides?.startStage,
      difficulty: overrides?.difficulty,
      savedState: overrides?.savedState,
    });
    this.activeGame.setLagProvider((playerId) => this.inputLagSec(playerId));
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
    this.tickTimer = setInterval(() => this.tick(), TICK_INTERVAL_MS);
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
      if (this.paused && this.phase === 'playing') {
        return;
      }
      const prevPhase = this.activeGame.phase;
      this.activeGame.step(dt);
      const snapshot = this.activeGame.getSnapshot();

      if (prevPhase === 'intro' && snapshot.phase === 'playing') {
        this.phase = 'playing';
        this.emitRoomState();
      }

      this.callbacks.onGameState(this.code, snapshot);

      // Auto-save Co-Op runs on zone transitions, Armory/Mutation drafts, and Loop completions!
      if (this.mode === 'coop' && snapshot.phase === 'playing' && this.callbacks.sendTo && this.hostSocketIds.size > 0) {
        const pm = String(snapshot.state.phaseMode ?? '');
        const lp = Number(snapshot.state.loop ?? 1);
        const stg = Number(snapshot.state.stage ?? 1);
        const enc = Number(snapshot.state.encounterIndex ?? stg);
        if (pm === 'upgrade' || pm === 'loop_choice' || pm === 'combat') {
          const autoKey = `${snapshot.gameId}:${lp}:${stg}:${enc}:${pm}`;
          if (autoKey !== this.lastAutoSaveKey) {
            this.lastAutoSaveKey = autoKey;
            const save = this.activeGame.exportSaveData();
            if (save) {
              this.callbacks.sendTo(this.hostSocketIds, 'coop:save_data', { save, manual: false });
            }
          }
        }
      }

      if (snapshot.phase === 'finished') {
        this.handleGameFinished();
      }
    }
  }

  private handleGameFinished(): void {
    if (!this.activeGame) return;
    const results = this.activeGame.getResults();
    this.lastGameResults = results;
    this.paused = false;
    this.pausedBy = null;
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
