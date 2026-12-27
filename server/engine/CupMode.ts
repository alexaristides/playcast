import { CUPS } from '../../shared/cups.js';
import { GAME_IDS } from '../../shared/games.js';
import type {
  CupStateSnapshot,
  GameId,
  GameResultsPayload,
  ModeFinalAward,
  ModeResultsPayload,
  PlayerProfile,
} from '../../shared/types.js';

export class CupMode {
  public readonly cupId: string;
  public readonly title: string;
  public readonly isShuffle: boolean;
  public gameIds: GameId[];
  public currentIndex = 0;
  public playedGames: GameId[] = [];
  private points: Record<string, number> = {};
  private wins: Record<string, number> = {};
  private players: PlayerProfile[];

  constructor(players: PlayerProfile[], options: { cupId?: string; isShuffle?: boolean }) {
    this.players = players.map((p) => ({ ...p }));
    this.isShuffle = Boolean(options.isShuffle);

    if (this.isShuffle) {
      this.cupId = 'shuffle';
      this.title = 'Party Shuffle Roulette';
      this.gameIds = this.shuffledGames();
    } else {
      const found = CUPS.find((c) => c.id === options.cupId) ?? CUPS[0];
      this.cupId = found.id;
      this.title = found.title;
      this.gameIds = [...found.games];
    }

    for (const p of this.players) {
      this.points[p.id] = 0;
      this.wins[p.id] = 0;
    }
  }

  public syncPlayers(players: PlayerProfile[]): void {
    this.players = players.map((p) => ({ ...p }));
    for (const p of this.players) {
      if (this.points[p.id] === undefined) this.points[p.id] = 0;
      if (this.wins[p.id] === undefined) this.wins[p.id] = 0;
    }
  }

  public getCurrentGameId(): GameId {
    if (this.isShuffle && this.currentIndex >= this.gameIds.length) {
      const next = this.shuffledGames();
      // Never open a fresh shuffle with the game that just closed the previous one (no back-to-back repeat).
      const last = this.gameIds[this.gameIds.length - 1];
      if (next.length > 1 && next[0] === last) {
        const swapWith = 1 + Math.floor(Math.random() * (next.length - 1));
        [next[0], next[swapWith]] = [next[swapWith], next[0]];
      }
      this.gameIds = [...this.gameIds, ...next];
    }
    return this.gameIds[this.currentIndex] ?? GAME_IDS[0];
  }

  public applyGameResults(results: GameResultsPayload): { finished: boolean } {
    const isFinale = !this.isShuffle && this.currentIndex === this.gameIds.length - 1;
    const multiplier = isFinale ? 1.5 : 1;

    for (const entry of results.entries) {
      this.points[entry.playerId] = Math.round((this.points[entry.playerId] ?? 0) + entry.pointsAwarded * multiplier);
      if (entry.rank === 1) {
        this.wins[entry.playerId] = (this.wins[entry.playerId] ?? 0) + 1;
      }
    }

    this.playedGames.push(results.gameId);
    this.currentIndex += 1;

    if (!this.isShuffle && this.currentIndex >= this.gameIds.length) {
      return { finished: true };
    }
    return { finished: false };
  }

  public getSnapshot(): CupStateSnapshot {
    const standings = this.players
      .map((p) => ({
        playerId: p.id,
        points: this.points[p.id] ?? 0,
        wins: this.wins[p.id] ?? 0,
      }))
      .sort((a, b) => b.points - a.points || b.wins - a.wins);

    return {
      cupId: this.cupId,
      title: this.title,
      gameIds: [...this.gameIds],
      currentIndex: this.currentIndex,
      standings,
      playedGames: [...this.playedGames],
      isShuffle: this.isShuffle,
    };
  }

  public buildFinalResults(): ModeResultsPayload {
    const sorted = [...this.players].sort((a, b) => {
      const diff = (this.points[b.id] ?? 0) - (this.points[a.id] ?? 0);
      if (diff !== 0) return diff;
      return (this.wins[b.id] ?? 0) - (this.wins[a.id] ?? 0);
    });

    let rank = 1;
    const standings = sorted.map((p, i) => {
      if (i > 0 && (this.points[p.id] ?? 0) < (this.points[sorted[i - 1].id] ?? 0)) {
        rank = i + 1;
      }
      return {
        playerId: p.id,
        name: p.name,
        color: p.color,
        avatarId: p.avatarId,
        hatId: p.hatId,
        rank,
        primaryScore: this.points[p.id] ?? 0,
        primaryLabel: 'Cup Pts',
        secondaryScore: this.wins[p.id] ?? 0,
        secondaryLabel: 'Wins',
      };
    });

    const awards: ModeFinalAward[] = [];
    if (sorted[0]) {
      awards.push({
        title: 'Grand Prix Champion',
        description: `Dominated ${this.title} with ${this.points[sorted[0].id] ?? 0} points`,
        playerId: sorted[0].id,
        icon: '🏆',
      });
    }
    const mostWins = [...sorted].sort((a, b) => (this.wins[b.id] ?? 0) - (this.wins[a.id] ?? 0))[0];
    if (mostWins && (this.wins[mostWins.id] ?? 0) > 0) {
      awards.push({
        title: 'Clutch Winner',
        description: `Took 1st place in ${this.wins[mostWins.id]} event(s)`,
        playerId: mostWins.id,
        icon: '⚡',
      });
    }

    return {
      mode: this.isShuffle ? 'shuffle' : 'cup',
      title: `${this.title} Standings`,
      standings,
      awards,
    };
  }

  private shuffledGames(): GameId[] {
    const arr = [...GAME_IDS];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
}
