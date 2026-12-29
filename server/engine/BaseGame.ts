import { RANK_COINS, RANK_POINTS } from '../../shared/cups.js';
import { GAME_MAP } from '../../shared/games.js';
import type {
  CoopSaveData,
  GameDefinition,
  GameId,
  GameImpactEvent,
  GameResultEntry,
  GameResultsPayload,
  GameSnapshot,
  GameSoundCue,
  PlayerInputPacket,
  PlayerProfile,
} from '../../shared/types.js';

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function safeNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function randInt(min: number, max: number): number {
  return Math.floor(randRange(min, max + 1));
}

export function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * How long the how-to-play screen stays up before a game. Long enough to read the rules on the TV
 * and the controls on the phone; it ends early once every connected player has tapped Ready, and
 * the host can always skip it.
 */
export const DEFAULT_INTRO_SECONDS = 12;
/** Once everyone is ready, a short beat before GO so the last person to tap is not caught out. */
const READY_LEAD_SECONDS = 1.2;
/** No delay allowance is ever longer than this, whatever a client reports, seconds. */
export const MAX_INPUT_LAG_SEC = 0.35;

export interface GameCreateOptions {
  introDuration?: number;
  durationOverride?: number;
  startStage?: number;
  difficulty?: 'normal' | 'hardcore';
  savedState?: CoopSaveData;
}

export abstract class BaseGame {
  public readonly id: GameId;
  public readonly definition: GameDefinition;
  protected readonly players: PlayerProfile[];
  protected readonly playerMap: Map<string, PlayerProfile>;
  protected readonly options: GameCreateOptions;

  public phase: 'intro' | 'playing' | 'finished' = 'intro';
  public paused = false;
  public pausedBy: string | null = null;
  public elapsed = 0;
  public duration: number;
  public introRemaining: number;
  private readonly introTotal: number;
  private readonly readyIds = new Set<string>();
  private lagProvider: ((playerId: string) => number) | null = null;
  public scores: Record<string, number> = {};
  protected playerStatus: Record<string, string> = {};
  protected hudMessage = '';
  protected soundCue: GameSoundCue | null = null;
  private soundSeq = 0;
  protected impactEvent: GameImpactEvent | null = null;
  private impactSeq = 0;
  private botTimers: Record<string, number> = {};

  constructor(id: GameId, players: PlayerProfile[], options?: GameCreateOptions) {
    this.id = id;
    this.definition = GAME_MAP[id];
    this.options = options ?? {};
    this.players = players.map((p) => ({ ...p }));
    this.playerMap = new Map(this.players.map((p) => [p.id, p]));
    this.duration = options?.durationOverride ?? this.definition.durationSec;
    this.introRemaining = options?.introDuration ?? DEFAULT_INTRO_SECONDS;
    this.introTotal = this.introRemaining;

    for (const p of this.players) {
      this.scores[p.id] = 0;
      this.playerStatus[p.id] = 'Ready';
      this.botTimers[p.id] = randRange(0.15, 0.5);
    }
  }

  public init(): void {
    this.onInit();
  }

  public skipIntro(): void {
    if (this.phase === 'intro') {
      this.introRemaining = 0;
      this.startPlaying();
    }
  }

  /** A player tapped "Ready" on the how-to-play screen. Returns true if that changed anything. */
  public markReady(playerId: string): boolean {
    if (this.phase !== 'intro' || !this.playerMap.has(playerId) || this.readyIds.has(playerId)) return false;
    this.readyIds.add(playerId);
    this.emitSound('pop');
    return true;
  }

  /** True once every connected human in this game is ready (bots and dropped phones never hold it up). */
  private everyoneReady(): boolean {
    let humans = 0;
    for (const p of this.players) {
      if (p.isBot || p.connected === false) continue;
      humans += 1;
      if (!this.readyIds.has(p.id)) return false;
    }
    return humans > 0;
  }

  protected startPlaying(): void {
    if (this.phase !== 'intro') return;
    this.phase = 'playing';
    this.emitSound('go');
    this.onStart();
  }

  public forceFinish(): void {
    if (this.phase === 'finished') return;
    this.phase = 'finished';
    this.onFinish();
    this.emitSound('win');
  }

  public setPaused(paused: boolean, pausedBy?: string | null): void {
    if (this.phase !== 'playing') {
      this.paused = false;
      this.pausedBy = null;
      return;
    }
    this.paused = paused;
    this.pausedBy = paused ? (pausedBy ?? 'Host') : null;
  }

  public exportSaveData(): CoopSaveData | null {
    return null;
  }

  public step(rawDt: number): void {
    if (this.phase === 'finished') return;
    if (this.paused && this.phase === 'playing') return;
    const dt = clamp(rawDt, 0.001, 0.15);

    if (this.phase === 'intro') {
      if (this.introRemaining > READY_LEAD_SECONDS && this.everyoneReady()) {
        this.introRemaining = READY_LEAD_SECONDS;
      }
      this.introRemaining -= dt;
      if (this.introRemaining <= 0) {
        this.introRemaining = 0;
        this.startPlaying();
      }
      return;
    }

    this.elapsed += dt;

    // Run bots
    for (const p of this.players) {
      if (p.isBot) {
        this.botTimers[p.id] = (this.botTimers[p.id] ?? 0.25) - dt;
        this.onBotStep(p.id, dt, this.botTimers[p.id] <= 0);
        if (this.botTimers[p.id] <= 0) {
          this.botTimers[p.id] = randRange(0.18, 0.48);
        }
      }
    }

    this.onTick(dt);

    if (this.elapsed >= this.duration && this.phase === 'playing') {
      this.forceFinish();
    }
  }

  /**
   * How long ago, in seconds, this player saw the moment they are reacting to. A swing is judged when
   * it arrives here, but the player timed it against a picture that had to travel to the TV and be
   * drawn, and the swing then had to travel back: without allowing for that, a swing that looked
   * perfect on the sofa always counts as late. Games whose scoring depends on timing judge against
   * the game as it stood this long ago. Zero for bots, which read the game directly, and zero when no
   * room has supplied a measurement (unit tests of the rules).
   */
  protected lagFor(playerId: string): number {
    const p = this.playerMap.get(playerId);
    if (!p || p.isBot || !this.lagProvider) return 0;
    const v = this.lagProvider(playerId);
    return Number.isFinite(v) ? Math.max(0, Math.min(MAX_INPUT_LAG_SEC, v)) : 0;
  }

  /** The largest delay among connected human players matching `filter` (all of them by default). */
  protected maxLag(filter?: (playerId: string) => boolean): number {
    let worst = 0;
    for (const p of this.players) {
      if (p.isBot || p.connected === false) continue;
      if (filter && !filter(p.id)) continue;
      worst = Math.max(worst, this.lagFor(p.id));
    }
    return worst;
  }

  public setLagProvider(provider: ((playerId: string) => number) | null): void {
    this.lagProvider = provider;
  }

  public handleInput(playerId: string, packet: PlayerInputPacket): void {
    if (this.phase !== 'playing' || this.paused) return;
    if (!this.playerMap.has(playerId)) return;
    if (!packet || typeof packet.type !== 'string') return;
    this.onInput(playerId, packet);
  }

  public updatePlayerConnection(playerId: string, connected: boolean): void {
    const p = this.playerMap.get(playerId);
    if (p) p.connected = connected;
  }

  protected addScore(playerId: string, delta: number): void {
    if (!this.playerMap.has(playerId) || !Number.isFinite(delta)) return;
    this.scores[playerId] = Math.max(0, Math.round((this.scores[playerId] ?? 0) + delta));
  }

  protected setScore(playerId: string, value: number): void {
    if (!this.playerMap.has(playerId) || !Number.isFinite(value)) return;
    this.scores[playerId] = Math.max(0, Math.round(value));
  }

  protected emitSound(sfx: GameSoundCue['sfx'], pitch?: number): void {
    this.soundSeq += 1;
    this.soundCue = { id: this.soundSeq, sfx, pitch };
  }

  protected emitImpact(ev: Omit<GameImpactEvent, 'id'>): void {
    this.impactSeq += 1;
    this.impactEvent = {
      id: this.impactSeq,
      playerId: ev.playerId,
      power: Number(clamp(ev.power, 0.1, 1.0).toFixed(2)),
      x: Number(clamp(ev.x, 0.05, 0.95).toFixed(3)),
      y: Number(clamp(ev.y, 0.05, 0.95).toFixed(3)),
      kind: ev.kind,
      freezeMs: Math.round(clamp(ev.freezeMs, 0, 160)),
      shakePx: Math.round(clamp(ev.shakePx, 2, 42)),
      label: ev.label,
    };
  }

  public getSnapshot(): GameSnapshot {
    return {
      gameId: this.id,
      elapsed: Number(this.elapsed.toFixed(2)),
      duration: this.duration,
      remaining: Math.max(0, Number((this.duration - this.elapsed).toFixed(2))),
      phase: this.phase,
      paused: this.paused,
      pausedBy: this.pausedBy,
      introRemaining: Math.max(0, Number(this.introRemaining.toFixed(2))),
      introTotal: this.introTotal,
      readyPlayers: this.phase === 'intro' ? [...this.readyIds] : undefined,
      hudMessage: this.hudMessage,
      scores: { ...this.scores },
      playerStatus: { ...this.playerStatus },
      state: this.serializeState(),
      soundCue: this.soundCue,
      impact: this.impactEvent,
    };
  }

  public getResults(): GameResultsPayload {
    const sorted = [...this.players].sort((a, b) => {
      const diff = (this.scores[b.id] ?? 0) - (this.scores[a.id] ?? 0);
      if (diff !== 0) return diff;
      return a.joinedAt - b.joinedAt;
    });

    const entries: GameResultEntry[] = [];
    let currentRank = 1;

    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      const score = this.scores[p.id] ?? 0;
      if (i > 0 && score < (this.scores[sorted[i - 1].id] ?? 0)) {
        currentRank = i + 1;
      }
      const rankIdx = clamp(currentRank - 1, 0, RANK_POINTS.length - 1);
      entries.push({
        playerId: p.id,
        name: p.name,
        color: p.color,
        avatarId: p.avatarId,
        hatId: p.hatId,
        score,
        rank: currentRank,
        pointsAwarded: RANK_POINTS[rankIdx] ?? 1,
        coinsAwarded: RANK_COINS[rankIdx] ?? 2,
        statText: this.getPlayerStatText(p.id),
        awardTag: currentRank === 1 ? 'Champion' : currentRank === 2 ? 'Runner-Up' : undefined,
      });
    }

    const winner = entries[0];
    const tiedWinners = entries.filter((e) => e.rank === 1);
    const headline =
      tiedWinners.length > 1
        ? `Photo Finish Tie: ${tiedWinners.map((w) => w.name).join(' & ')}!`
        : `${winner?.name ?? 'Someone'} wins ${this.definition.title}!`;

    return {
      gameId: this.id,
      gameTitle: this.definition.title,
      entries,
      headline,
      mvpPlayerId: winner?.playerId,
    };
  }

  protected getPlayerStatText(playerId: string): string {
    return `${this.scores[playerId] ?? 0} pts`;
  }

  protected abstract onInit(): void;
  protected onStart(): void {}
  protected abstract onTick(dt: number): void;
  protected abstract onInput(playerId: string, packet: PlayerInputPacket): void;
  protected abstract onBotStep(botId: string, dt: number, pulse: boolean): void;
  protected onFinish(): void {}
  protected abstract serializeState(): Record<string, unknown>;
}
