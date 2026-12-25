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

/** Seconds before the board acts for a player who cannot / does not act themselves. */
const BOT_ROLL_DELAY = 1.1;
const BOT_STAR_DELAY = 1.2;
/** A dropped phone gets this long (from the moment it dropped) to come back before it is auto-played. */
const DISCONNECTED_GRACE = 2.5;
const HUMAN_ROLL_TIMEOUT = 18;
const HUMAN_STAR_TIMEOUT = 10;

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
  /** False when the star offer came from a tile effect (shortcut / blizzard / gift): that landing is already resolved. */
  private pendingStarResolvesLanding = true;
  /** At most one Star offer per roll (declining it and then being blown back onto the tile must not re-ask). */
  private starOfferedThisRoll = false;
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
      // A player who joins (or rejoins under a new id) mid-board gets turns too: they roll last.
      // If everyone already rolled this turn they simply start rolling next turn.
      if (!this.rollOrder.includes(p.id)) {
        this.rollOrder.push(p.id);
      }
    }
    this.pruneDepartedRollers();
  }

  /**
   * Keeps the board's private roster in step with the room when a phone drops or comes back.
   * A dropped phone is then auto-rolled quickly; a phone that returns during its own turn
   * gets its full turn time again instead of being auto-rolled a second later.
   */
  public setPlayerConnected(playerId: string, connected: boolean): void {
    const p = this.players.find((pl) => pl.id === playerId);
    if (!p || p.connected === connected) return;
    p.connected = connected;
    const isTheirTurn =
      (this.subPhase === 'rolling' && this.getActiveRollerId() === playerId) ||
      (this.subPhase === 'star_offer' && this.pendingStarBuyerId === playerId);
    // Dropped on their own turn: the short grace period starts now (a page refresh can still make
    // it back). Returned on their own turn: they get their full turn time again.
    if (isTheirTurn) this.autoTimer = 0;
  }

  /** Drops players who left the room from the roll order (never the one whose roll is mid-resolution). */
  private pruneDepartedRollers(): void {
    const present = new Set(this.players.map((p) => p.id));
    const midResolution = this.subPhase === 'resolving' || this.subPhase === 'star_offer';
    for (let i = this.rollOrder.length - 1; i >= 0; i--) {
      if (present.has(this.rollOrder[i])) continue;
      if (midResolution && i === this.rollCursor) continue;
      this.rollOrder.splice(i, 1);
      if (i < this.rollCursor) {
        this.rollCursor -= 1;
      } else if (i === this.rollCursor && this.subPhase === 'rolling') {
        // The player whose turn it was left: the next roller starts with a fresh turn clock.
        this.autoTimer = 0;
      }
    }
    if (this.subPhase === 'rolling' && this.rollCursor >= this.rollOrder.length) {
      this.beginMinigameSelection();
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
      const delay = !player || player.isBot ? BOT_ROLL_DELAY : !player.connected ? DISCONNECTED_GRACE : HUMAN_ROLL_TIMEOUT;
      if (this.autoTimer >= delay) {
        this.rollDice(rollerId);
      }
      return {};
    }

    if (this.subPhase === 'star_offer') {
      const buyer = this.players.find((p) => p.id === this.pendingStarBuyerId);
      const delay = !buyer || buyer.isBot ? BOT_STAR_DELAY : !buyer.connected ? DISCONNECTED_GRACE : HUMAN_STAR_TIMEOUT;
      if (this.autoTimer >= delay) {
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
    this.starOfferedThisRoll = false;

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
        this.offerStar(playerId, stepsLeft, true);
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
    if (!this.pendingStarResolvesLanding) {
      // The offer came from a shortcut / blizzard / gift landing whose own effect already resolved.
      this.pendingStarResolvesLanding = true;
      this.subPhase = 'resolving';
      this.autoTimer = 0;
      return true;
    }
    // If the roll ended exactly on the Star tile and the player declined, keep the "Saved Coins"
    // banner instead of replacing it with "Need N coins to buy a Star".
    const declinedOnStarTile = !buy && st.tileIndex === this.starTileIndex;
    this.resolveLandingTile(playerId, st.lastRoll ?? 1, buy, declinedOnStarTile);
    return true;
  }

  private offerStar(playerId: string, stepsLeft: number, resolvesLanding: boolean): void {
    this.pendingStarBuyerId = playerId;
    this.pendingStepsAfterStar = stepsLeft;
    this.pendingStarResolvesLanding = resolvesLanding;
    this.starOfferedThisRoll = true;
    this.subPhase = 'star_offer';
    this.autoTimer = 0;
    this.pushEvent(
      playerId,
      'Christmas Star Spotted!',
      `${this.playerName(playerId)} reached the Star Tree! Buy a Star for ${this.starCost} coins?`,
      'star'
    );
  }

  private resolveLandingTile(playerId: string, roll: number, keepStarBanner = false, declinedStarHere = false): void {
    const st = this.states[playerId];
    const tile = BOARD_TILES[st.tileIndex];
    const name = this.playerName(playerId);
    this.subPhase = 'resolving';
    this.autoTimer = 0;

    if (!tile) return;
    const landedTileIndex = st.tileIndex;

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
            // (After declining the offer the "Saved Coins" banner stays; "Need N coins" would be wrong.)
            if (!declinedStarHere) {
              this.pushEvent(
                playerId,
                `${name} visited the Star Tree`,
                `Need ${this.starCost} Coins to buy a Star (have ${st.coins}).`,
                'neutral'
              );
            }
          } else {
            st.coins += 3;
            this.pushEvent(playerId, `${name} rested at ${tile.label}`, '+3 Coins!', 'good');
          }
        }
        break;
      }
    }

    // A shortcut / blizzard / gift that drops you ON the Star tile offers the Star exactly like
    // landing there with the dice does (it used to be silently skipped).
    if (
      !this.starOfferedThisRoll &&
      st.tileIndex !== landedTileIndex &&
      st.tileIndex === this.starTileIndex &&
      st.coins >= this.starCost
    ) {
      this.offerStar(playerId, 0, false);
    }
  }

  private advanceAfterRoll(): void {
    this.autoTimer = 0;
    this.rollCursor += 1;

    if (this.rollCursor < this.rollOrder.length) {
      this.subPhase = 'rolling';
      return;
    }

    this.beginMinigameSelection();
  }

  private beginMinigameSelection(): void {
    this.autoTimer = 0;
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
    // New turn: forget anyone who left the room while their last roll was still resolving.
    const present = new Set(this.players.map((p) => p.id));
    this.rollOrder = this.rollOrder.filter((id) => present.has(id));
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
      // Ties are broken by a fair random draw (they used to always go to the earliest joiner).
      const pickBest = (cmp: (a: (typeof list)[number], b: (typeof list)[number]) => number) => {
        const sortedList = [...list].sort(cmp);
        const tied = sortedList.filter((x) => cmp(sortedList[0], x) === 0);
        return pickRandom(tied);
      };

      const maestro = pickBest((a, b) => b.st.minigameWins - a.st.minigameWins);
      maestro.st.stars += 1;
      awards.push({
        title: 'Minigame Maestro Star',
        description: `Won ${maestro.st.minigameWins} minigame(s) (+1 Bonus Star)`,
        playerId: maestro.p.id,
        icon: '🏆',
      });

      const explorer = pickBest((a, b) => b.st.totalMoved - a.st.totalMoved);
      explorer.st.stars += 1;
      awards.push({
        title: 'North Pole Explorer Star',
        description: `Traveled ${explorer.st.totalMoved} snowy spaces (+1 Bonus Star)`,
        playerId: explorer.p.id,
        icon: '🧭',
      });

      const richOrLucky = pickBest((a, b) => b.st.presentsOpened - a.st.presentsOpened || b.st.coins - a.st.coins);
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
