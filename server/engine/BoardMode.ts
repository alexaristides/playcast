import { BOARD_STAR_COST, BOARD_TILES, STAR_SPOT_INDICES } from '../../shared/board.js';
import { GAME_IDS } from '../../shared/games.js';
import type {
  BoardPlayerState,
  BoardStateSnapshot,
  GameId,
  GameResultsPayload,
  ModeFinalAward,
  ModeResultsPayload,
  PlayerProfile,
} from '../../shared/types.js';
import { pickRandom, randInt } from './BaseGame.js';

export class BoardMode {
  public turn = 1;
  public readonly maxTurns: number;
  public subPhase: BoardStateSnapshot['subPhase'] = 'rolling';
  public starTileIndex: number;
  public readonly starCost = BOARD_STAR_COST;

  private players: PlayerProfile[];
  private states: Record<string, BoardPlayerState> = {};
  private rollOrder: string[] = [];
  private rollCursor = 0;
  private eventSeq = 0;
  private lastEvent: BoardStateSnapshot['lastEvent'] = null;
  private pendingStarBuyerId: string | null = null;
  private pendingStepsAfterStar = 0;
  private upcomingMinigameId: GameId | null = null;
  private playedMinigames: Set<GameId> = new Set();
  private autoTimer = 0;

  constructor(players: PlayerProfile[], maxTurns = 5) {
    this.players = players.map((p) => ({ ...p }));
    this.maxTurns = Math.max(2, Math.min(12, maxTurns));
    this.starTileIndex = STAR_SPOT_INDICES[0] ?? 6;
    this.rollOrder = this.players.map((p) => p.id);

    for (const p of this.players) {
      this.states[p.id] = {
        playerId: p.id,
        tileIndex: 0,
        coins: 10, // everyone starts with 10 holiday coins
        stars: 0,
        lastRoll: null,
        hasRolledThisTurn: false,
        totalMoved: 0,
        minigameWins: 0,
        presentsOpened: 0,
      };
    }
  }

  public syncPlayers(players: PlayerProfile[]): void {
    this.players = players.map((p) => ({ ...p }));
    for (const p of this.players) {
      if (!this.states[p.id]) {
        this.states[p.id] = {
          playerId: p.id,
          tileIndex: 0,
          coins: 10,
          stars: 0,
          lastRoll: null,
          hasRolledThisTurn: false,
          totalMoved: 0,
          minigameWins: 0,
          presentsOpened: 0,
        };
      }
    }
  }

  public getActiveRollerId(): string | null {
    if (this.subPhase !== 'rolling') return null;
    return this.rollOrder[this.rollCursor] ?? null;
  }

  public tick(dt: number): { launchMinigame?: GameId; finished?: boolean } {
    if (this.subPhase === 'finished') return {};

    this.autoTimer += dt;

    if (this.subPhase === 'rolling') {
      const rollerId = this.getActiveRollerId();
      if (!rollerId) return {};
      const player = this.players.find((p) => p.id === rollerId);
      const isAuto = !player || player.isBot || !player.connected;
      if ((isAuto && this.autoTimer >= 1.1) || this.autoTimer >= 18) {
        this.rollDice(rollerId);
      }
      return {};
    }

    if (this.subPhase === 'star_offer') {
      const buyer = this.players.find((p) => p.id === this.pendingStarBuyerId);
      const isAuto = !buyer || buyer.isBot || !buyer.connected;
      if ((isAuto && this.autoTimer >= 1.2) || this.autoTimer >= 10) {
        this.respondStarOffer(this.pendingStarBuyerId ?? '', true);
      }
      return {};
    }

    if (this.subPhase === 'resolving') {
      if (this.autoTimer >= 2.1) {
        this.advanceAfterRoll();
      }
      return {};
    }

    if (this.subPhase === 'pre_minigame') {
      if (this.autoTimer >= 2.8 && this.upcomingMinigameId) {
        const gid = this.upcomingMinigameId;
        this.autoTimer = 0;
        return { launchMinigame: gid };
      }
    }

    return {};
  }

  public rollDice(playerId: string): boolean {
    if (this.subPhase !== 'rolling') return false;
    const active = this.getActiveRollerId();
    if (active !== playerId) return false;

    const st = this.states[playerId];
    if (!st) return false;

    const roll = randInt(1, 6);
    st.lastRoll = roll;
    st.hasRolledThisTurn = true;
    this.autoTimer = 0;

    // Walk step by step checking star pass
    let stepsLeft = roll;
    while (stepsLeft > 0) {
      st.tileIndex = (st.tileIndex + 1) % BOARD_TILES.length;
      st.totalMoved += 1;
      stepsLeft -= 1;

      // Passing start gives +5 holiday bonus coins
      if (st.tileIndex === 0) {
        st.coins += 5;
      }

      if (st.tileIndex === this.starTileIndex && st.coins >= this.starCost) {
        this.pendingStarBuyerId = playerId;
        this.pendingStepsAfterStar = stepsLeft;
        this.subPhase = 'star_offer';
        this.pushEvent(
          playerId,
          'Christmas Star Spotted!',
          `${this.playerName(playerId)} reached the Star Tree! Buy a Star for ${this.starCost} coins?`,
          'star'
        );
        return true;
      }
    }

    this.resolveLandingTile(playerId, roll);
    return true;
  }

  public respondStarOffer(playerId: string, buy: boolean): boolean {
    if (this.subPhase !== 'star_offer' || this.pendingStarBuyerId !== playerId) return false;
    const st = this.states[playerId];
    if (!st) return false;

    this.autoTimer = 0;
    if (buy && st.coins >= this.starCost) {
      st.coins -= this.starCost;
      st.stars += 1;
      // Move star to another star spot
      const otherSpots = STAR_SPOT_INDICES.filter((idx) => idx !== this.starTileIndex);
      this.starTileIndex = otherSpots.length > 0 ? pickRandom(otherSpots) : this.starTileIndex;
      this.pushEvent(
        playerId,
        'GOLDEN STAR CLAIMED! ⭐',
        `${this.playerName(playerId)} bought a Christmas Star! A new Star appeared on the board.`,
        'star'
      );
    } else {
      this.pushEvent(
        playerId,
        'Saved Coins',
        `${this.playerName(playerId)} passed on the Star for now.`,
        'neutral'
      );
    }

    // Finish any remaining steps
    while (this.pendingStepsAfterStar > 0) {
      st.tileIndex = (st.tileIndex + 1) % BOARD_TILES.length;
      st.totalMoved += 1;
      this.pendingStepsAfterStar -= 1;
      if (st.tileIndex === 0) st.coins += 5;
    }

    this.pendingStarBuyerId = null;
    this.resolveLandingTile(playerId, st.lastRoll ?? 1, buy);
    return true;
  }

  private resolveLandingTile(playerId: string, roll: number, keepStarBanner = false): void {
    const st = this.states[playerId];
    const tile = BOARD_TILES[st.tileIndex];
    const name = this.playerName(playerId);
    this.subPhase = 'resolving';
    this.autoTimer = 0;

    if (!tile) return;

    switch (tile.type) {
      case 'start':
        st.coins += 6;
        if (!keepStarBanner) this.pushEvent(playerId, `${name} rolled ${roll} → Santa Village!`, '+6 Holiday Bonus Coins!', 'good');
        break;
      case 'coins':
        st.coins += 4;
        if (!keepStarBanner) this.pushEvent(playerId, `${name} rolled ${roll} → Coin Tile`, '+4 Coins collected!', 'good');
        break;
      case 'bonus':
        st.coins += 7;
        if (!keepStarBanner) this.pushEvent(playerId, `${name} rolled ${roll} → ${tile.label}!`, 'Warm cocoa jackpot: +7 Coins!', 'good');
        break;
      case 'shortcut': {
        st.tileIndex = (st.tileIndex + 3) % BOARD_TILES.length;
        st.totalMoved += 3;
        st.coins += 2;
        if (!keepStarBanner) this.pushEvent(playerId, `${name} rolled ${roll} → ${tile.label}!`, 'Zoomed ahead +3 spaces & +2 Coins!', 'good');
        break;
      }
      case 'blizzard': {
        st.tileIndex = (st.tileIndex - 2 + BOARD_TILES.length) % BOARD_TILES.length;
        if (!keepStarBanner) this.pushEvent(playerId, `${name} rolled ${roll} → ${tile.label}!`, 'Brrr! Blown back 2 snowy spaces!', 'chaos');
        break;
      }
      case 'present': {
        st.presentsOpened += 1;
        const outcome = randInt(0, 3);
        if (outcome === 0) {
          st.coins += 9;
          if (!keepStarBanner) this.pushEvent(playerId, `${name} opened a Mystery Gift 🎁`, 'Lucky unwrap: +9 Coins!', 'good');
        } else if (outcome === 1) {
          for (const pid of Object.keys(this.states)) {
            this.states[pid].coins += 3;
          }
          if (!keepStarBanner) this.pushEvent(playerId, `${name} opened a Party Gift 🎁`, 'Christmas cheer! EVERYONE gets +3 Coins!', 'good');
        } else if (outcome === 2) {
          st.tileIndex = (st.tileIndex + 4) % BOARD_TILES.length;
          st.totalMoved += 4;
          if (!keepStarBanner) this.pushEvent(playerId, `${name} unwrapped Turbo Skis 🎁`, 'Glided +4 spaces forward!', 'good');
        } else {
          st.coins = Math.max(0, st.coins - 3);
          if (!keepStarBanner) this.pushEvent(playerId, `${name} got a Prank Snowball 🎁`, 'Poof! Dropped 3 Coins!', 'chaos');
        }
        break;
      }
      case 'steal': {
        const rivals = this.players
          .filter((p) => p.id !== playerId && (this.states[p.id]?.coins ?? 0) > 0)
          .sort((a, b) => (this.states[b.id]?.coins ?? 0) - (this.states[a.id]?.coins ?? 0));
        if (rivals.length > 0) {
          const target = rivals[0];
          const stolen = Math.min(4, this.states[target.id].coins);
          this.states[target.id].coins -= stolen;
          st.coins += stolen;
          if (!keepStarBanner) {
            this.pushEvent(
              playerId,
              `${name} hit Grinch Swap!`,
              `Swiped ${stolen} Coins from ${target.name}!`,
              'chaos'
            );
          }
        } else {
          st.coins += 3;
          if (!keepStarBanner) this.pushEvent(playerId, `${name} found spare change!`, '+3 Coins!', 'good');
        }
        break;
      }
      case 'star_spot': {
        if (!keepStarBanner) {
          if (st.tileIndex === this.starTileIndex) {
            this.pushEvent(
              playerId,
              `${name} visited the Star Tree`,
              `Need ${this.starCost} Coins to buy a Star (have ${st.coins}).`,
              'neutral'
            );
          } else {
            st.coins += 3;
            this.pushEvent(playerId, `${name} rested at ${tile.label}`, '+3 Coins!', 'good');
          }
        }
        break;
      }
    }
  }

  private advanceAfterRoll(): void {
    this.autoTimer = 0;
    this.rollCursor += 1;

    if (this.rollCursor < this.rollOrder.length) {
      this.subPhase = 'rolling';
      return;
    }

    // Everyone rolled this turn — select a minigame!
    let pool = GAME_IDS.filter((id) => !this.playedMinigames.has(id));
    if (pool.length === 0) {
      this.playedMinigames.clear();
      pool = [...GAME_IDS];
    }
    const chosen = pickRandom(pool);
    this.playedMinigames.add(chosen);
    this.upcomingMinigameId = chosen;
    this.subPhase = 'pre_minigame';
    this.pushEvent(
      this.rollOrder[0] ?? '',
      `Turn ${this.turn} Minigame Time!`,
      'Get your phones ready — win Coins for the Star Tree!',
      'star'
    );
  }

  public applyMinigameResults(results: GameResultsPayload): { finished: boolean } {
    for (const entry of results.entries) {
      const st = this.states[entry.playerId];
      if (!st) continue;
      st.coins += entry.coinsAwarded;
      if (entry.rank === 1) {
        st.minigameWins += 1;
      }
    }

    this.upcomingMinigameId = null;

    if (this.turn >= this.maxTurns) {
      this.subPhase = 'finished';
      return { finished: true };
    }

    this.turn += 1;
    this.rollCursor = 0;
    this.autoTimer = 0;
    for (const st of Object.values(this.states)) {
      st.hasRolledThisTurn = false;
      st.lastRoll = null;
    }
    this.subPhase = 'rolling';
    this.pushEvent(
      this.rollOrder[0] ?? '',
      `Turn ${this.turn} of ${this.maxTurns}`,
      `Roll the dice! ${this.turn === this.maxTurns ? 'FINAL TURN!' : ''}`,
      'neutral'
    );
    return { finished: false };
  }

  public buildFinalResults(): ModeResultsPayload {
    // Award 3 Christmas Bonus Stars!
    const awards: ModeFinalAward[] = [];
    const list = this.players.map((p) => ({ p, st: this.states[p.id] })).filter((x) => Boolean(x.st));

    if (list.length > 0) {
      const maestro = [...list].sort((a, b) => b.st.minigameWins - a.st.minigameWins)[0];
      maestro.st.stars += 1;
      awards.push({
        title: 'Minigame Maestro Star',
        description: `Won ${maestro.st.minigameWins} minigame(s) (+1 Bonus Star)`,
        playerId: maestro.p.id,
        icon: '🏆',
      });

      const explorer = [...list].sort((a, b) => b.st.totalMoved - a.st.totalMoved)[0];
      explorer.st.stars += 1;
      awards.push({
        title: 'North Pole Explorer Star',
        description: `Traveled ${explorer.st.totalMoved} snowy spaces (+1 Bonus Star)`,
        playerId: explorer.p.id,
        icon: '🧭',
      });

      const richOrLucky = [...list].sort((a, b) => b.st.presentsOpened - a.st.presentsOpened || b.st.coins - a.st.coins)[0];
      richOrLucky.st.stars += 1;
      awards.push({
        title: "Santa's Lucky Elf Star",
        description: `Opened ${richOrLucky.st.presentsOpened} presents & collected ${richOrLucky.st.coins} coins (+1 Bonus Star)`,
        playerId: richOrLucky.p.id,
        icon: '🎁',
      });
    }

    const sorted = [...list].sort((a, b) => {
      if (b.st.stars !== a.st.stars) return b.st.stars - a.st.stars;
      return b.st.coins - a.st.coins;
    });

    let rank = 1;
    const standings = sorted.map((item, i) => {
      if (
        i > 0 &&
        (item.st.stars < sorted[i - 1].st.stars ||
          (item.st.stars === sorted[i - 1].st.stars && item.st.coins < sorted[i - 1].st.coins))
      ) {
        rank = i + 1;
      }
      return {
        playerId: item.p.id,
        name: item.p.name,
        color: item.p.color,
        avatarId: item.p.avatarId,
        hatId: item.p.hatId,
        rank,
        primaryScore: item.st.stars,
        primaryLabel: 'Stars',
        secondaryScore: item.st.coins,
        secondaryLabel: 'Coins',
      };
    });

    return {
      mode: 'board',
      title: 'North Pole Star Trail Champion!',
      standings,
      awards,
    };
  }

  public getSnapshot(): BoardStateSnapshot {
    return {
      turn: this.turn,
      maxTurns: this.maxTurns,
      subPhase: this.subPhase,
      activeRollerId: this.getActiveRollerId(),
      starTileIndex: this.starTileIndex,
      starCost: this.starCost,
      players: JSON.parse(JSON.stringify(this.states)),
      lastEvent: this.lastEvent ? { ...this.lastEvent } : null,
      pendingStarBuyerId: this.pendingStarBuyerId,
      upcomingMinigameId: this.upcomingMinigameId,
    };
  }

  private pushEvent(
    playerId: string,
    title: string,
    detail: string,
    kind: 'good' | 'chaos' | 'star' | 'neutral'
  ): void {
    this.eventSeq += 1;
    this.lastEvent = { id: this.eventSeq, playerId, title, detail, kind };
  }

  private playerName(playerId: string): string {
    return this.players.find((p) => p.id === playerId)?.name ?? 'Player';
  }
}
