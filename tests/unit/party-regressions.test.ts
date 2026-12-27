import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AVATAR_OPTIONS, HAT_OPTIONS, PLAYER_COLORS } from '../../shared/avatars.js';
import { BOARD_STAR_COST, BOARD_TILES, STAR_SPOT_INDICES } from '../../shared/board.js';
import { GAME_IDS, GAME_MAP } from '../../shared/games.js';
import type { GameId, PlayerInputPacket, PlayerProfile } from '../../shared/types.js';
import { BoardMode } from '../../server/engine/BoardMode.js';
import { CupMode } from '../../server/engine/CupMode.js';
import { createGame } from '../../server/engine/GameRegistry.js';
import { RoomManager } from '../../server/engine/RoomManager.js';
import { ARENA_ASPECT, arenaDir, arenaDist, arenaStepX, arenaStepY } from '../../server/engine/games/arenaGeometry.js';
import {
  ARENA_ASPECT as RENDER_ARENA_ASPECT,
  fitArena,
  renderCoinRush,
  renderFloorLava,
  renderHotPotato,
} from '../../client/src/tv/renderers/partyRenderers';
import { renderSnowball } from '../../client/src/tv/renderers/holidayRenderers';
import { createStickSender, STICK_SEND_INTERVAL_MS } from '../../client/src/controller/controls/VirtualJoystick';

/**
 * Regression tests for the party-game / Board / Cup audit. Every `describe` block names the defect
 * it pins down. Most of these tests fail against the code before the fixes; the rest are guard rails
 * (behaviour that must NOT change: clear leaders still win, quick play still returns to the lobby,
 * bots still play, ...).
 */

function makePlayers(count: number, opts: { bots?: boolean } = {}): PlayerProfile[] {
  return Array.from({ length: count }, (_, i) => {
    const col = PLAYER_COLORS[i % PLAYER_COLORS.length];
    return {
      id: `p_${i + 1}`,
      name: `Player ${i + 1}`,
      avatarId: AVATAR_OPTIONS[i % AVATAR_OPTIONS.length].id,
      hatId: HAT_OPTIONS[i % HAT_OPTIONS.length].id,
      color: col.hex,
      colorLight: col.light,
      colorDark: col.dark,
      connected: true,
      isVip: i === 0,
      isBot: Boolean(opts.bots),
      ready: true,
      sessionScore: 0,
      wins: 0,
      joinedAt: 1000 + i,
    };
  });
}

type AnyState = Record<string, any>;

/** Starts a game (real catalogue duration unless overridden) and steps it through the intro. */
function startGame(gameId: GameId, players: PlayerProfile[], durationOverride?: number) {
  const game = createGame(gameId, players, { introDuration: 0.1, durationOverride });
  game.init();
  let guard = 0;
  while (game.phase === 'intro' && guard++ < 100) game.step(1 / 30);
  expect(game.phase).toBe('playing');
  return game;
}

// ---------------------------------------------------------------------------------------------
// Room helpers (fake clock: the room's 33 ms loop and Date.now() are both driven by vitest)
// ---------------------------------------------------------------------------------------------

const TICK_MS = 33;

function makeRoom(opts: { introDuration?: number; gameDuration?: number } = { introDuration: 0.05, gameDuration: 0.6 }) {
  const rm = new RoomManager('http://test.local', { onRoomState() {}, onGameState() {}, onLobbyReaction() {} }, opts);
  const room = rm.createRoom('tv-socket');
  return { rm, room };
}

function runFor(ms: number): void {
  for (let t = 0; t < ms; t += TICK_MS) vi.advanceTimersByTime(TICK_MS);
}

function runUntil(pred: () => boolean, maxMs = 180_000): void {
  let t = 0;
  while (!pred() && t < maxMs) {
    vi.advanceTimersByTime(TICK_MS);
    t += TICK_MS;
  }
  expect(pred()).toBe(true);
}

describe('party regressions (room level)', () => {
  let managers: RoomManager[] = [];
  const room = (opts?: { introDuration?: number; gameDuration?: number }) => {
    const made = makeRoom(opts);
    managers.push(made.rm);
    return made.room;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });

  afterEach(() => {
    for (const rm of managers) rm.shutdown();
    managers = [];
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // ---- #1 -----------------------------------------------------------------------------------
  describe('#1 a duplicate control:continue never wipes a cup or a board', () => {
    it('double Continue on the cup intro starts event 1 and keeps the cup', () => {
      const r = room();
      r.addBot();
      r.addBot();
      expect(r.startCupMode('party_mayhem').ok).toBe(true);
      expect(r.phase).toBe('cup_intro');

      r.continueAfterResults();
      r.continueAfterResults(); // TV + VIP phone, or a double tap

      expect(r.cup).not.toBeNull();
      expect(r.mode).toBe('cup');
      expect(['game_intro', 'playing']).toContain(r.phase);
      expect(r.cup!.currentIndex).toBe(0);
    });

    it('double Continue on cup game results advances exactly one event', () => {
      const r = room();
      r.addBot();
      r.addBot();
      r.startCupMode('party_mayhem');
      r.continueAfterResults();
      runUntil(() => r.phase === 'game_results');
      expect(r.cup!.currentIndex).toBe(1);

      r.continueAfterResults();
      r.continueAfterResults();

      expect(r.cup).not.toBeNull();
      expect(['game_intro', 'playing']).toContain(r.phase);
      expect(r.cup!.currentIndex).toBe(1);
      expect(r.activeGame?.id).toBe(r.cup!.gameIds[1]);
    });

    it('double Continue after a board minigame returns to the board and keeps it', () => {
      const r = room();
      r.addBot();
      r.addBot();
      r.startBoardMode(3);
      runUntil(() => r.phase === 'game_results');

      r.continueAfterResults();
      r.continueAfterResults();

      expect(r.board).not.toBeNull();
      expect(r.mode).toBe('board');
      expect(r.phase).toBe('board');
      expect(r.board!.turn).toBe(2);
    });

    it('a stray Continue during a running game / on the board is ignored', () => {
      const r = room({ introDuration: 0.05, gameDuration: 5 });
      r.addBot();
      r.addBot();
      r.startBoardMode(2);
      r.continueAfterResults(); // phase 'board'
      expect(r.phase).toBe('board');
      expect(r.board).not.toBeNull();

      runUntil(() => r.phase === 'playing');
      r.continueAfterResults();
      expect(r.phase).toBe('playing');
      expect(r.board).not.toBeNull();
      expect(r.activeGame).not.toBeNull();
    });

    it('the final podium survives the duplicate tap that revealed it, then Continue goes to the lobby', () => {
      const r = room();
      r.addBot();
      r.addBot();
      r.startCupMode('party_mayhem');
      r.continueAfterResults();
      for (let i = 0; i < 5; i++) {
        runUntil(() => r.phase === 'game_results');
        if (i < 4) r.continueAfterResults();
      }
      r.continueAfterResults(); // reveals the podium
      r.continueAfterResults(); // duplicate of the same tap
      expect(r.phase).toBe('mode_results');
      expect(r.modeResults).not.toBeNull();

      vi.advanceTimersByTime(1500);
      r.continueAfterResults(); // a deliberate "Back to Party Lobby"
      expect(r.phase).toBe('lobby');
      expect(r.cup).toBeNull();
    });

    it('a stray Play Again cannot replace a cup with a quick game, but still replays quick play', () => {
      const r = room();
      r.addBot();
      r.addBot();
      r.startCupMode('party_mayhem');
      r.continueAfterResults();
      runUntil(() => r.phase === 'game_results');
      r.replayLastGame();
      expect(r.mode).toBe('cup');
      expect(r.cup).not.toBeNull();
      expect(r.phase).toBe('game_results');
      r.returnToLobby();

      r.startQuickGame('coinrush');
      runUntil(() => r.phase === 'game_results');
      r.replayLastGame();
      r.replayLastGame(); // double tap
      expect(r.mode).toBe('quickplay');
      expect(r.activeGame?.id).toBe('coinrush');
      expect(['game_intro', 'playing']).toContain(r.phase);
    });

    it('quick play results still return to the lobby, and the explicit lobby control always works', () => {
      const r = room();
      r.addBot();
      r.addBot();
      r.startQuickGame('coinrush');
      runUntil(() => r.phase === 'game_results');
      r.continueAfterResults();
      expect(r.phase).toBe('lobby');

      r.startCupMode('party_mayhem');
      r.continueAfterResults();
      runUntil(() => r.phase === 'playing');
      r.returnToLobby();
      expect(r.phase).toBe('lobby');
      expect(r.cup).toBeNull();
    });
  });

  // ---- #4 / #5 (room wiring) ------------------------------------------------------------------
  describe('#4 #5 board roster stays in sync with the room', () => {
    it('a player who joins mid-board gets a turn in the same round', () => {
      const r = room();
      const a = r.joinPlayer({ socketId: 's-a', name: 'Ann' });
      const b = r.joinPlayer({ socketId: 's-b', name: 'Bob' });
      if (!a.ok || !b.ok) throw new Error('join failed');
      r.startBoardMode(3);

      const late = r.joinPlayer({ socketId: 's-c', name: 'Cat' });
      if (!late.ok) throw new Error('join failed');

      expect(r.handleBoardRoll(a.player.id)).toBe(true);
      const seen = new Set<string>();
      runUntil(() => {
        const snap = r.board!.getSnapshot();
        if (snap.activeRollerId) seen.add(snap.activeRollerId);
        if (snap.subPhase === 'star_offer' && snap.pendingStarBuyerId) r.handleBoardStarDecision(snap.pendingStarBuyerId, true);
        if (snap.activeRollerId === b.player.id) r.handleBoardRoll(b.player.id);
        return snap.activeRollerId === late.player.id;
      });

      expect(r.handleBoardRoll(late.player.id)).toBe(true);
      const st = r.board!.getSnapshot().players[late.player.id];
      expect(st.lastRoll).not.toBeNull();
      expect(st.totalMoved).toBeGreaterThan(0);
      expect(r.board!.turn).toBe(1);
    });

    it('a phone that drops on its turn is auto-rolled within seconds, not after 18 s', () => {
      const r = room();
      const a = r.joinPlayer({ socketId: 's-a', name: 'Ann' });
      const b = r.joinPlayer({ socketId: 's-b', name: 'Bob' });
      if (!a.ok || !b.ok) throw new Error('join failed');
      r.startBoardMode(3);
      expect(r.board!.getActiveRollerId()).toBe(a.player.id);

      runFor(1000);
      r.disconnectSocket('s-a');
      runFor(1500);
      // Still inside the short grace period.
      expect(r.board!.getSnapshot().players[a.player.id].lastRoll).toBeNull();
      runFor(2000);
      expect(r.board!.getSnapshot().players[a.player.id].lastRoll).not.toBeNull();
    });

    it('a phone that was offline when the board started is trusted again once it reconnects', () => {
      const r = room();
      const a = r.joinPlayer({ socketId: 's-a', name: 'Ann' });
      const b = r.joinPlayer({ socketId: 's-b', name: 'Bob' });
      if (!a.ok || !b.ok) throw new Error('join failed');

      r.disconnectSocket('s-a'); // Ann's phone sleeps in the lobby...
      r.startBoardMode(3); // ...the board starts and copies "Ann is offline"...
      const back = r.joinPlayer({ socketId: 's-a2', token: a.token }); // ...and she is back in time.
      expect(back.ok && back.reconnected).toBe(true);

      // Before the fix the board kept its stale "offline" copy and rolled for her after ~1 s.
      runFor(8000);
      expect(r.board!.getActiveRollerId()).toBe(a.player.id);
      expect(r.board!.getSnapshot().players[a.player.id].lastRoll).toBeNull();
      expect(r.handleBoardRoll(a.player.id)).toBe(true);
    });

    it('a phone that reconnects with its token gets its full turn time back', () => {
      const r = room();
      const a = r.joinPlayer({ socketId: 's-a', name: 'Ann' });
      const b = r.joinPlayer({ socketId: 's-b', name: 'Bob' });
      if (!a.ok || !b.ok) throw new Error('join failed');
      r.startBoardMode(3);

      r.disconnectSocket('s-a');
      runFor(1000);
      const back = r.joinPlayer({ socketId: 's-a2', token: a.token });
      expect(back.ok && back.reconnected).toBe(true);

      // Before the fix the board still believed Ann was gone and rolled for her after ~1 s.
      runFor(8000);
      expect(r.board!.getActiveRollerId()).toBe(a.player.id);
      expect(r.board!.getSnapshot().players[a.player.id].lastRoll).toBeNull();
      expect(r.handleBoardRoll(a.player.id)).toBe(true);
    });

    it('removing a bot mid-board takes it out of the roll order without stalling the turn', () => {
      const r = room();
      const a = r.joinPlayer({ socketId: 's-a', name: 'Ann' });
      if (!a.ok) throw new Error('join failed');
      r.addBot();
      r.addBot();
      r.startBoardMode(3);
      const botIds = r.players.filter((p) => p.isBot).map((p) => p.id);

      expect(r.removeBot(botIds[0])).toBe(true);
      expect(r.handleBoardRoll(a.player.id)).toBe(true);

      const rollers = new Set<string>();
      runUntil(() => {
        const snap = r.board!.getSnapshot();
        if (snap.activeRollerId) rollers.add(snap.activeRollerId);
        return r.phase !== 'board';
      });
      expect(rollers.has(botIds[0])).toBe(false);
      expect(rollers.has(botIds[1])).toBe(true);
    });
  });

  // ---- #7 -----------------------------------------------------------------------------------
  describe('#7 bot names', () => {
    it('every bot gets a different name', () => {
      const r = room();
      for (let i = 0; i < 8; i++) expect(r.addBot().ok).toBe(true);
      const names = r.players.map((p) => p.name);
      expect(new Set(names).size).toBe(8);
      for (const n of names) expect(n.endsWith('🤖')).toBe(true);
    });

    it('a bot never takes the name of a human in the room', () => {
      const r = room();
      r.joinPlayer({ socketId: 's-a', name: 'Elfie' });
      r.addBot();
      r.addBot();
      const botNames = r.players.filter((p) => p.isBot).map((p) => p.name);
      expect(botNames).toHaveLength(2);
      expect(botNames.some((n) => n.toLowerCase().startsWith('elfie'))).toBe(false);
      expect(new Set(botNames).size).toBe(2);
    });
  });

  // ---- loop rate ----------------------------------------------------------------------------
  describe('game loop runs at ~30 Hz on real elapsed time', () => {
    it('ticks every 33 ms and a 1 s game still lasts 1 s', () => {
      const states: number[] = [];
      const rm = new RoomManager(
        'http://test.local',
        { onRoomState() {}, onGameState: () => states.push(Date.now()), onLobbyReaction() {} },
        { introDuration: 0.05, gameDuration: 1 }
      );
      managers.push(rm);
      const r = rm.createRoom('tv-socket');
      r.addBot();
      r.addBot();
      r.startQuickGame('coinrush');
      const startedAt = Date.now();
      runUntil(() => r.phase === 'game_results', 10_000);
      const tookMs = Date.now() - startedAt;

      // intro 0.05 s + game 1 s, give or take a couple of ticks
      expect(tookMs).toBeGreaterThanOrEqual(1000);
      expect(tookMs).toBeLessThanOrEqual(1050 + TICK_MS * 4);

      const gaps = states.slice(2).map((t, i) => t - states[i + 1]);
      expect(Math.max(...gaps)).toBe(33);
      expect(Math.min(...gaps)).toBe(33);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// #2 Trivia
// ---------------------------------------------------------------------------------------------

describe('#2 Trivia always scores all six questions, including the 2x final', () => {
  /** p_1 always answers correctly straight away, p_2 never answers (AFK phone). */
  function playWithAfkPlayer(dt: number) {
    const players = makePlayers(2);
    const game = startGame('trivia', players);
    const internals = game as unknown as { questions: Array<{ answer: number }>; elapsed: number; duration: number };

    let reveals = 0;
    let lastPhase = 'question';
    let finalRevealSeen = false;
    let guard = 0;
    while (game.phase === 'playing' && guard++ < 20_000) {
      const state = game.getSnapshot().state as AnyState;
      if (state.quizPhase === 'question') {
        const me = (state.players as AnyState[]).find((p) => p.playerId === 'p_1');
        if (me && !me.answered) {
          game.handleInput('p_1', { type: 'answer', choice: internals.questions[state.questionNumber - 1].answer });
        }
      }
      if (state.quizPhase === 'reveal' && lastPhase !== 'reveal') {
        reveals += 1;
        if (state.isDouble) finalRevealSeen = true;
      }
      lastPhase = state.quizPhase;
      game.step(dt);
    }
    return { game, internals, reveals, finalRevealSeen, results: game.getResults() };
  }

  for (const [label, dt] of [
    ['30 Hz', 1 / 30],
    ['20 Hz', 0.05],
    ['laggy 8 Hz', 0.12],
  ] as const) {
    it(`reveals and scores all 6 questions with an AFK player at ${label}`, () => {
      const { game, internals, reveals, finalRevealSeen, results } = playWithAfkPlayer(dt);
      expect(game.phase).toBe('finished');
      expect(reveals).toBe(6);
      expect(finalRevealSeen).toBe(true);
      // The game ended by itself after the last reveal, not by the clock cutting it off.
      expect(internals.elapsed).toBeLessThan(internals.duration);

      const winner = results.entries.find((e) => e.playerId === 'p_1')!;
      expect(winner.statText).toContain('6/6');
      expect(winner.rank).toBe(1);
      // 5 normal questions (>= 80 each) + the double final (>= 160)
      expect(winner.score).toBeGreaterThanOrEqual(5 * 80 + 160);
      expect(results.entries.find((e) => e.playerId === 'p_2')!.score).toBe(0);
    });
  }

  it('still scores answers already locked in if the clock expires mid-question', () => {
    const players = makePlayers(2);
    const game = startGame('trivia', players, 3); // 3 s game: the first question is still open
    const internals = game as unknown as { questions: Array<{ answer: number }> };
    game.handleInput('p_1', { type: 'answer', choice: internals.questions[0].answer });
    let guard = 0;
    while (game.phase === 'playing' && guard++ < 1000) game.step(1 / 30);
    expect(game.phase).toBe('finished');
    expect(game.getResults().entries.find((e) => e.playerId === 'p_1')!.score).toBeGreaterThan(0);
  });

  it('a disconnected phone does not hold every question open', () => {
    const players = makePlayers(2);
    const game = startGame('trivia', players);
    game.updatePlayerConnection('p_2', false);
    game.handleInput('p_1', { type: 'answer', choice: 0 });
    game.step(1 / 30);
    expect((game.getSnapshot().state as AnyState).quizPhase).toBe('reveal');
  });
});

// ---------------------------------------------------------------------------------------------
// #3 Memory
// ---------------------------------------------------------------------------------------------

describe('#3 Memory reaches and fully plays all five rounds', () => {
  it('with nobody clearing a round, round 5 still gets its whole repeat timer', () => {
    const players = makePlayers(2); // two humans who never tap
    const game = startGame('memory', players);
    const internals = game as unknown as { elapsed: number; duration: number };

    const repeatSeconds: Record<number, number> = {};
    let maxRound = 0;
    let guard = 0;
    const dt = 1 / 30;
    while (game.phase === 'playing' && guard++ < 20_000) {
      const state = game.getSnapshot().state as AnyState;
      maxRound = Math.max(maxRound, state.round);
      if (state.memPhase === 'repeat') repeatSeconds[state.round] = (repeatSeconds[state.round] ?? 0) + dt;
      game.step(dt);
    }

    expect(game.phase).toBe('finished');
    expect(maxRound).toBe(5);
    // Round r shows 2 + r bells and gives 4.5 s + 1 s per bell to repeat them.
    for (let r = 1; r <= 5; r++) {
      const full = 4.5 + (2 + r) * 1.0;
      expect(repeatSeconds[r]).toBeGreaterThan(full - 0.15);
      expect(repeatSeconds[r]).toBeLessThan(full + 0.15);
    }
    // Finished because round 5 completed, with time to spare on the game clock.
    expect(internals.elapsed).toBeLessThan(internals.duration);
  });

  it('a player who repeats every melody clears all 5 rounds (30 Hz and laggy ticks)', () => {
    for (const dt of [1 / 30, 0.12]) {
      const players = makePlayers(2); // p_1 plays, p_2 is AFK so every repeat timer runs out
      const game = startGame('memory', players);
      const internals = game as unknown as { sequence: number[] };
      let guard = 0;
      let step = 0;
      while (game.phase === 'playing' && guard++ < 20_000) {
        const state = game.getSnapshot().state as AnyState;
        if (state.memPhase === 'repeat' && step % 3 === 0) {
          const me = (state.players as AnyState[]).find((p) => p.playerId === 'p_1');
          if (me && !me.completedRound) game.handleInput('p_1', { type: 'pad', pad: internals.sequence[me.progress] });
        }
        game.step(dt);
        step += 1;
      }
      const mine = game.getResults().entries.find((e) => e.playerId === 'p_1')!;
      expect(mine.statText).toContain('5/5');
    }
  });

  it('the worst-case round budget fits inside the catalogue duration', () => {
    let worstCase = 0;
    for (let bells = 3; bells <= 7; bells++) worstCase += 0.6 + bells * 0.7 + (4.5 + bells) + 1.3;
    expect(worstCase).toBeLessThan(GAME_MAP.memory.durationSec - 2);
  });
});

// ---------------------------------------------------------------------------------------------
// Board mode (direct)
// ---------------------------------------------------------------------------------------------

type BoardInternals = {
  states: Record<string, { tileIndex: number; coins: number; stars: number; totalMoved: number; minigameWins: number; presentsOpened: number }>;
  starTileIndex: number;
  rollOrder: string[];
};

/** Drives a board until the predicate holds, answering star offers and rolling for humans. */
function driveBoard(board: BoardMode, until: () => boolean, maxSeconds = 120): void {
  let t = 0;
  while (!until() && t < maxSeconds) {
    board.tick(0.1);
    t += 0.1;
  }
  expect(until()).toBe(true);
}

describe('#4 BoardMode: late joiners get turns', () => {
  it('appends a new player to the roll order and lets them roll this turn', () => {
    const players = makePlayers(3);
    const board = new BoardMode(players.slice(0, 2), 3);
    expect(board.rollDice('p_1')).toBe(true);

    board.syncPlayers(players); // p_3 joins while p_1's roll is resolving
    expect((board as unknown as BoardInternals).rollOrder).toEqual(['p_1', 'p_2', 'p_3']);

    const seen: string[] = [];
    driveBoard(board, () => {
      const snap = board.getSnapshot();
      if (snap.subPhase === 'star_offer') board.respondStarOffer(snap.pendingStarBuyerId!, false);
      const active = board.getActiveRollerId();
      if (active && active !== seen[seen.length - 1]) seen.push(active);
      if (active) board.rollDice(active);
      return snap.subPhase === 'pre_minigame';
    });
    expect(seen).toEqual(['p_2', 'p_3']);
    expect(board.getSnapshot().players.p_3.totalMoved).toBeGreaterThan(0);
  });

  it('a player who joins after everyone rolled starts rolling next turn', () => {
    const players = makePlayers(3);
    const board = new BoardMode(players.slice(0, 2), 3);
    driveBoard(board, () => {
      const snap = board.getSnapshot();
      if (snap.subPhase === 'star_offer') board.respondStarOffer(snap.pendingStarBuyerId!, false);
      const active = board.getActiveRollerId();
      if (active) board.rollDice(active);
      return snap.subPhase === 'pre_minigame';
    });
    board.syncPlayers(players);
    expect(board.getSnapshot().subPhase).toBe('pre_minigame');

    board.applyMinigameResults({ gameId: 'coinrush', gameTitle: 'x', headline: 'x', entries: [] });
    expect(board.turn).toBe(2);
    const order: string[] = [];
    driveBoard(board, () => {
      const snap = board.getSnapshot();
      if (snap.subPhase === 'star_offer') board.respondStarOffer(snap.pendingStarBuyerId!, false);
      const active = board.getActiveRollerId();
      if (active) {
        order.push(active);
        board.rollDice(active);
      }
      return snap.subPhase === 'pre_minigame';
    });
    expect(order).toEqual(['p_1', 'p_2', 'p_3']);
  });

  it('a player who leaves on their own turn hands a fresh turn clock to the next roller', () => {
    const players = makePlayers(3);
    const board = new BoardMode(players, 3);
    for (let i = 0; i < 150; i++) board.tick(0.1); // p_1 has used 15 of their 18 s
    expect(board.getActiveRollerId()).toBe('p_1');

    board.syncPlayers(players.slice(1)); // p_1 is kicked
    expect(board.getActiveRollerId()).toBe('p_2');
    for (let i = 0; i < 100; i++) board.tick(0.1); // 10 s later p_2 must still be on the clock
    expect(board.getActiveRollerId()).toBe('p_2');
    expect(board.getSnapshot().players.p_2.lastRoll).toBeNull();
  });
});

describe('#5 BoardMode: connected flag follows the phone', () => {
  it('auto-rolls a dropped phone after a short grace period', () => {
    const board = new BoardMode(makePlayers(2), 3);
    for (let i = 0; i < 50; i++) board.tick(0.1); // 5 s into p_1's turn
    board.setPlayerConnected('p_1', false);
    for (let i = 0; i < 20; i++) board.tick(0.1); // 2 s: still in the grace period
    expect(board.getSnapshot().players.p_1.lastRoll).toBeNull();
    for (let i = 0; i < 10; i++) board.tick(0.1); // 3 s after the drop
    expect(board.getSnapshot().players.p_1.lastRoll).not.toBeNull();
  });

  it('never auto-rolls a connected human before the 18 s turn timeout', () => {
    const board = new BoardMode(makePlayers(2), 3);
    for (let i = 0; i < 170; i++) board.tick(0.1);
    expect(board.getSnapshot().players.p_1.lastRoll).toBeNull();
    for (let i = 0; i < 15; i++) board.tick(0.1);
    expect(board.getSnapshot().players.p_1.lastRoll).not.toBeNull();
  });

  it('restarts the turn clock when the phone comes back on its own turn', () => {
    const board = new BoardMode(makePlayers(2), 3);
    for (let i = 0; i < 100; i++) board.tick(0.1); // 10 s used
    board.setPlayerConnected('p_1', false);
    for (let i = 0; i < 10; i++) board.tick(0.1);
    board.setPlayerConnected('p_1', true);
    for (let i = 0; i < 150; i++) board.tick(0.1); // 15 s after coming back: still their turn
    expect(board.getActiveRollerId()).toBe('p_1');
    expect(board.rollDice('p_1')).toBe(true);
  });

  it('a dropped phone does not sit on a Star offer for 10 s', () => {
    const board = new BoardMode(makePlayers(2), 3);
    const internals = board as unknown as BoardInternals;
    internals.states.p_1.tileIndex = internals.starTileIndex - 1;
    internals.states.p_1.coins = BOARD_STAR_COST + 5;
    vi.spyOn(Math, 'random').mockReturnValueOnce(0); // roll a 1 -> exactly the Star tile
    expect(board.rollDice('p_1')).toBe(true);
    vi.restoreAllMocks();
    expect(board.getSnapshot().subPhase).toBe('star_offer');

    board.setPlayerConnected('p_1', false);
    for (let i = 0; i < 30; i++) board.tick(0.1);
    expect(board.getSnapshot().subPhase).not.toBe('star_offer');
    expect(board.getSnapshot().players.p_1.stars).toBe(1);
  });
});

describe('#9 BoardMode: bonus-star ties are broken fairly', () => {
  it('tied players each win the bonus stars sometimes (not always the earliest joiner)', () => {
    const winners: Record<string, Set<string>> = {};
    for (let i = 0; i < 300; i++) {
      // A fresh board: everybody is tied at zero in every bonus category.
      const results = new BoardMode(makePlayers(3), 3).buildFinalResults();
      expect(results.awards).toHaveLength(3);
      for (const aw of results.awards) (winners[aw.title] ??= new Set()).add(aw.playerId);
    }
    for (const title of Object.keys(winners)) {
      expect([...winners[title]].sort()).toEqual(['p_1', 'p_2', 'p_3']);
    }
  });

  it('a clear leader still always wins the award', () => {
    for (let i = 0; i < 50; i++) {
      const board = new BoardMode(makePlayers(3), 3);
      const internals = board as unknown as BoardInternals;
      internals.states.p_3.minigameWins = 2;
      internals.states.p_2.totalMoved = 9;
      internals.states.p_2.presentsOpened = 1;
      const awards = board.buildFinalResults().awards;
      expect(awards[0].playerId).toBe('p_3');
      expect(awards[1].playerId).toBe('p_2');
      expect(awards[2].playerId).toBe('p_2');
    }
  });
});

describe('#10 BoardMode: reaching the Star tile through a tile effect offers the Star', () => {
  afterEach(() => vi.restoreAllMocks());

  const N = BOARD_TILES.length;
  const giftTile = BOARD_TILES.find((t) => t.type === 'present' && STAR_SPOT_INDICES.includes((t.index + 4) % N));
  const blizzardTile = BOARD_TILES.find((t) => t.type === 'blizzard' && STAR_SPOT_INDICES.includes((t.index - 2 + N) % N));

  it('the board layout has a gift and a blizzard that lead onto a Star spot', () => {
    expect(giftTile).toBeDefined();
    expect(blizzardTile).toBeDefined();
  });

  function setup(startTile: number, starTile: number, coins: number) {
    const board = new BoardMode(makePlayers(2), 3);
    const internals = board as unknown as BoardInternals;
    internals.starTileIndex = starTile;
    internals.states.p_1.tileIndex = startTile;
    internals.states.p_1.coins = coins;
    return { board, internals };
  }

  it('Turbo Skis gift onto the Star tile: offer, buy, and the turn carries on', () => {
    const dest = (giftTile!.index + 4) % N;
    const { board } = setup(giftTile!.index - 1, dest, 30);
    // roll = 1 (lands on the gift), gift outcome = 2 (Turbo Skis: +4 spaces)
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.5);
    expect(board.rollDice('p_1')).toBe(true);
    vi.restoreAllMocks();

    let snap = board.getSnapshot();
    expect(snap.players.p_1.tileIndex).toBe(dest);
    expect(snap.subPhase).toBe('star_offer');
    expect(snap.pendingStarBuyerId).toBe('p_1');

    expect(board.respondStarOffer('p_1', true)).toBe(true);
    snap = board.getSnapshot();
    expect(snap.players.p_1.stars).toBe(1);
    expect(snap.players.p_1.coins).toBe(30 - BOARD_STAR_COST);
    expect(snap.players.p_1.tileIndex).toBe(dest); // no extra movement
    expect(snap.starTileIndex).not.toBe(dest); // the Star moved on
    expect(snap.subPhase).toBe('resolving');

    driveBoard(board, () => board.getActiveRollerId() === 'p_2', 10);
  });

  it('Blizzard back onto the Star tile: offer, decline keeps the coins', () => {
    const dest = (blizzardTile!.index - 2 + N) % N;
    const { board } = setup(blizzardTile!.index - 1, dest, 20);
    vi.spyOn(Math, 'random').mockReturnValueOnce(0); // roll = 1 -> the blizzard
    expect(board.rollDice('p_1')).toBe(true);
    vi.restoreAllMocks();

    expect(board.getSnapshot().subPhase).toBe('star_offer');
    expect(board.respondStarOffer('p_1', false)).toBe(true);
    const snap = board.getSnapshot();
    expect(snap.players.p_1.stars).toBe(0);
    expect(snap.players.p_1.coins).toBe(20);
    expect(snap.starTileIndex).toBe(dest);
    driveBoard(board, () => board.getActiveRollerId() === 'p_2', 10);
  });

  it('a bot / idle player is auto-answered so the board never stalls on the new offer', () => {
    const dest = (giftTile!.index + 4) % N;
    const board = new BoardMode(makePlayers(2, { bots: true }), 3);
    const internals = board as unknown as BoardInternals;
    internals.starTileIndex = dest;
    internals.states.p_1.tileIndex = giftTile!.index - 1;
    internals.states.p_1.coins = 30;
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.5);
    expect(board.rollDice('p_1')).toBe(true);
    vi.restoreAllMocks();
    expect(board.getSnapshot().subPhase).toBe('star_offer');
    driveBoard(board, () => board.getActiveRollerId() === 'p_2' || board.getSnapshot().players.p_2.lastRoll !== null, 10);
    expect(board.getSnapshot().players.p_1.stars).toBe(1);
  });

  it('no offer without enough coins, and never two offers in one roll', () => {
    const dest = (giftTile!.index + 4) % N;
    const poor = setup(giftTile!.index - 1, dest, 3);
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.5);
    poor.board.rollDice('p_1');
    vi.restoreAllMocks();
    expect(poor.board.getSnapshot().subPhase).toBe('resolving');

    // Walk across the Star tile (offer #1, declined), end on the blizzard, get blown back onto it.
    const star = (blizzardTile!.index - 2 + N) % N;
    const rich = setup(star - 1, star, 40);
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.4); // roll = 3: star -> +1 -> blizzard
    rich.board.rollDice('p_1');
    vi.restoreAllMocks();
    expect(rich.board.getSnapshot().subPhase).toBe('star_offer');
    rich.board.respondStarOffer('p_1', false);
    const snap = rich.board.getSnapshot();
    expect(snap.players.p_1.tileIndex).toBe(star);
    expect(snap.subPhase).toBe('resolving');
    expect(snap.players.p_1.stars).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------
// #14 Shuffle
// ---------------------------------------------------------------------------------------------

describe('#14 Shuffle never repeats a game back-to-back across the 20-game boundary', () => {
  afterEach(() => vi.restoreAllMocks());

  it('swaps the first game of a new batch when it equals the last game played', () => {
    const cup = new CupMode(makePlayers(2), { isShuffle: true });
    const played: GameId[] = [];
    for (let i = 0; i < GAME_IDS.length; i++) {
      const id = cup.getCurrentGameId();
      played.push(id);
      cup.applyGameResults({ gameId: id, gameTitle: 'x', headline: 'x', entries: [] });
    }
    const last = played[played.length - 1];

    // Force the worst case: the next Fisher-Yates shuffle is the identity except that it puts
    // `last` first. (j = i keeps every element; the final swap i = lastIndex -> j = 0.)
    const lastIdx = GAME_IDS.indexOf(last);
    const real = Math.random;
    let call = 0;
    vi.spyOn(Math, 'random').mockImplementation(() => {
      call += 1;
      if (call > GAME_IDS.length - 1) return real();
      const i = GAME_IDS.length - call; // i runs 19..1
      const j = i === lastIdx ? 0 : i;
      return (j + 0.5) / (i + 1);
    });
    const next = cup.getCurrentGameId();
    vi.restoreAllMocks();

    expect(next).not.toBe(last);
    expect(cup.gameIds.length).toBe(GAME_IDS.length * 2);
    expect(new Set(cup.gameIds.slice(GAME_IDS.length)).size).toBe(GAME_IDS.length);
  });

  it('60 games of shuffle: no back-to-back repeats, every batch (one of each game) is complete', () => {
    for (let run = 0; run < 40; run++) {
      const cup = new CupMode(makePlayers(2), { isShuffle: true });
      const played: GameId[] = [];
      for (let i = 0; i < 60; i++) {
        const id = cup.getCurrentGameId();
        played.push(id);
        expect(cup.applyGameResults({ gameId: id, gameTitle: 'x', headline: 'x', entries: [] }).finished).toBe(false);
      }
      for (let i = 1; i < played.length; i++) expect(played[i]).not.toBe(played[i - 1]);
      const n = GAME_IDS.length;
      for (let b = 0; (b + 1) * n <= played.length; b++) expect(new Set(played.slice(b * n, b * n + n)).size).toBe(n);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// #6 held joystick
// ---------------------------------------------------------------------------------------------

describe('#6 the avatar only ever moves while the thumb is really on the stick', () => {
  it('Floor is Lava: a stick released while splashed stays released after the respawn', () => {
    let tested = 0;
    for (let attempt = 0; attempt < 5 && tested === 0; attempt++) {
      const game = startGame('floorlava', makePlayers(2));
      const me = () => ((game.getSnapshot().state as AnyState).players as AnyState[]).find((p) => p.playerId === 'p_1')!;
      let guard = 0;

      // Run to a tile that is NOT the safe colour and keep pushing until the floor drops.
      while (game.phase === 'playing' && !me().fallen && guard++ < 3000) {
        const state = game.getSnapshot().state as AnyState;
        const grid = state.grid as string[];
        const unsafe = grid.findIndex((c) => c !== state.safeColor.id);
        const tx = 0.14 + ((unsafe % 4) + 0.5) * 0.18;
        const ty = 0.16 + (Math.floor(unsafe / 4) + 0.5) * 0.18;
        const dir = arenaDir(tx - me().x, ty - me().y);
        // Always a full, non-zero push (as a thumb held on the stick would be).
        game.handleInput('p_1', { type: 'move', x: dir.dist > 0 ? dir.x : 1, y: dir.dist > 0 ? dir.y : 0 });
        game.step(1 / 30);
      }
      if (!me().fallen) continue;

      // Thumb comes off the stick while the avatar is in the water.
      game.handleInput('p_1', { type: 'move', x: 0, y: 0 });
      while (game.phase === 'playing' && me().fallen && guard++ < 6000) game.step(1 / 30);
      if (game.phase !== 'playing') continue;

      const at = { x: me().x, y: me().y };
      for (let i = 0; i < 45 && game.phase === 'playing' && !me().fallen; i++) {
        game.step(1 / 30);
        expect(me().x).toBe(at.x);
        expect(me().y).toBe(at.y);
      }
      tested += 1;
    }
    expect(tested).toBe(1);
  });

  it('Floor is Lava: a dropped phone stops running', () => {
    const game = startGame('floorlava', makePlayers(2));
    const me = () => ((game.getSnapshot().state as AnyState).players as AnyState[]).find((p) => p.playerId === 'p_1')!;
    game.handleInput('p_1', { type: 'move', x: -1, y: 0 });
    for (let i = 0; i < 5; i++) game.step(1 / 30);
    game.updatePlayerConnection('p_1', false);
    game.step(1 / 30);
    const x = me().x;
    for (let i = 0; i < 10; i++) game.step(1 / 30);
    expect(me().x).toBe(x);
  });

  it('Bumper: a stick held through the round break works from the first tick of the next round', () => {
    const game = startGame('bumper', makePlayers(2));
    const state = () => game.getSnapshot().state as AnyState;
    const me = () => (state().skaters as AnyState[]).find((s) => s.playerId === 'p_1')!;

    // Hold RIGHT and never touch the stick again: p_1 skates off the rink, round 1 ends.
    game.handleInput('p_1', { type: 'move', x: 1, y: 0 });
    let guard = 0;
    while (game.phase === 'playing' && state().round === 1 && guard++ < 3000) game.step(1 / 30);
    expect(state().round).toBe(2);

    const spawnX = me().x;
    for (let i = 0; i < 20; i++) game.step(1 / 30);
    expect(me().x).toBeGreaterThan(spawnX + 0.02);
  });

  it('Bumper: a stick released while knocked out stays released in the next round', () => {
    const game = startGame('bumper', makePlayers(2));
    const state = () => game.getSnapshot().state as AnyState;
    const me = () => (state().skaters as AnyState[]).find((s) => s.playerId === 'p_1')!;

    game.handleInput('p_1', { type: 'move', x: 1, y: 0 });
    let guard = 0;
    while (game.phase === 'playing' && me().alive && guard++ < 3000) game.step(1 / 30);
    expect(me().alive).toBe(false);
    game.handleInput('p_1', { type: 'move', x: 0, y: 0 }); // released while out
    while (game.phase === 'playing' && state().round === 1 && guard++ < 3000) game.step(1 / 30);
    expect(state().round).toBe(2);

    const spawn = { x: me().x, y: me().y };
    for (let i = 0; i < 20; i++) game.step(1 / 30);
    expect(me().x).toBeCloseTo(spawn.x, 6);
    expect(me().y).toBeCloseTo(spawn.y, 6);
  });
});

// ---------------------------------------------------------------------------------------------
// #8 arena geometry
// ---------------------------------------------------------------------------------------------

describe('#8 arena games move and collide in true on-screen proportions', () => {
  it('the server and the TV renderer agree on the play-field aspect', () => {
    expect(RENDER_ARENA_ASPECT).toBe(ARENA_ASPECT);
  });

  it('fitArena letterboxes any canvas to that aspect and centres it', () => {
    for (const [w, h, pad] of [
      [1920, 960, 34],
      [1280, 720, 38],
      [1024, 900, 0],
      [2560, 900, 20],
    ]) {
      const a = fitArena(w, h, pad);
      expect(a.w / a.h).toBeCloseTo(ARENA_ASPECT, 9);
      expect(a.x).toBeGreaterThanOrEqual(pad - 1e-9);
      expect(a.y).toBeGreaterThanOrEqual(pad - 1e-9);
      expect(a.x + a.w).toBeLessThanOrEqual(w - pad + 1e-9);
      expect(a.y + a.h).toBeLessThanOrEqual(h - pad + 1e-9);
      expect(a.x + a.w / 2).toBeCloseTo(w / 2, 9);
      expect(a.y + a.h / 2).toBeCloseTo(h / 2, 9);
      expect(a.unit).toBeCloseTo(Math.sqrt(a.w * a.h), 9);
    }
  });

  it('arena helpers are isotropic in screen pixels', () => {
    const a = fitArena(1920, 1080, 0);
    const px = (dx: number, dy: number) => Math.hypot(dx * a.w, dy * a.h);
    // distance in arena units * unit == distance in pixels, in every direction
    for (const [dx, dy] of [
      [0.1, 0],
      [0, 0.1],
      [0.07, -0.05],
      [-0.2, 0.3],
    ]) {
      expect(arenaDist(dx, dy) * a.unit).toBeCloseTo(px(dx, dy), 6);
    }
    // the same speed covers the same number of pixels horizontally and vertically
    expect(px(arenaStepX(0.3, 1), 0)).toBeCloseTo(px(0, arenaStepY(0.3, 1)), 6);
    // steering along arenaDir() heads straight for the target in unit-square space
    const dir = arenaDir(0.3, -0.2);
    const stepX = arenaStepX(dir.x, 1);
    const stepY = arenaStepY(dir.y, 1);
    expect(stepX / stepY).toBeCloseTo(0.3 / -0.2, 9);
    expect(Math.hypot(dir.x, dir.y)).toBeCloseTo(1, 9);
  });

  const screen = fitArena(1920, 1080, 0);

  /** On-screen pixel displacement of p_1 after holding a stick direction for `seconds`. */
  function travel(gameId: GameId, listKey: string, stick: { x: number; y: number }, seconds: number) {
    const game = startGame(gameId, makePlayers(2));
    const internals = game as unknown as Record<string, Record<string, { x: number; y: number }>>;
    const privateKey = { runners: 'runners', fighters: 'fighters', players: 'floePlayers' }[listKey]!;
    // Start from the middle of the field so no wall, fort or rival gets in the way.
    internals[privateKey].p_1.x = 0.5;
    internals[privateKey].p_1.y = 0.5;
    internals[privateKey].p_2.x = 0.2;
    internals[privateKey].p_2.y = 0.2;
    if (gameId === 'hotpotato') {
      // The bomb holder runs faster: always measure the same (bomb-free) runner.
      const runners = internals.runners as unknown as Record<string, AnyState>;
      runners.p_1.hasBomb = false;
      runners.p_2.hasBomb = true;
    }
    if (gameId === 'coinrush') {
      // No ice traps in the way (they freeze the runner) and none spawning during the measurement.
      const coin = game as unknown as { items: unknown[]; spawnTimer: number };
      coin.items = [];
      coin.spawnTimer = 999;
    }
    const me = () => ((game.getSnapshot().state as AnyState)[listKey] as AnyState[]).find((p) => p.playerId === 'p_1')!;
    const from = { x: internals[privateKey].p_1.x, y: internals[privateKey].p_1.y };
    game.handleInput('p_1', { type: 'move', x: stick.x, y: stick.y });
    for (let i = 0; i < Math.round(seconds * 30); i++) game.step(1 / 30);
    const to = { x: internals[privateKey].p_1.x, y: internals[privateKey].p_1.y };
    expect(me().playerId).toBe('p_1');
    return { dx: (to.x - from.x) * screen.w, dy: (to.y - from.y) * screen.h };
  }

  for (const [gameId, listKey] of [
    ['coinrush', 'runners'],
    ['hotpotato', 'runners'],
    ['snowball', 'fighters'],
    ['floorlava', 'players'],
  ] as const) {
    it(`${gameId}: same on-screen speed in every direction, and 45 degrees is 45 degrees`, () => {
      const right = travel(gameId, listKey, { x: 1, y: 0 }, 0.3);
      const down = travel(gameId, listKey, { x: 0, y: 1 }, 0.3);
      const diag = travel(gameId, listKey, { x: Math.SQRT1_2, y: Math.SQRT1_2 }, 0.3);

      const speedRight = Math.hypot(right.dx, right.dy);
      const speedDown = Math.hypot(down.dx, down.dy);
      const speedDiag = Math.hypot(diag.dx, diag.dy);
      expect(speedRight).toBeGreaterThan(20);
      expect(right.dy).toBeCloseTo(0, 6);
      expect(down.dx).toBeCloseTo(0, 6);
      // Before the fix "down" covered roughly half the pixels of "right" on a 16:9 field.
      expect(speedDown / speedRight).toBeGreaterThan(0.98);
      expect(speedDown / speedRight).toBeLessThan(1.02);
      expect(speedDiag / speedRight).toBeGreaterThan(0.98);
      expect(speedDiag / speedRight).toBeLessThan(1.02);
      expect(diag.dy / diag.dx).toBeGreaterThan(0.98);
      expect(diag.dy / diag.dx).toBeLessThan(1.02);
    });
  }

  it('Hot Potato: the bomb passes at the same on-screen distance from the side and from above', () => {
    function tagPixels(axis: 'x' | 'y'): number {
      const game = startGame('hotpotato', makePlayers(2));
      const internals = game as unknown as { runners: Record<string, AnyState> };
      const holder = Object.values(internals.runners).find((r) => r.hasBomb)!;
      const other = Object.values(internals.runners).find((r) => !r.hasBomb)!;
      holder.x = 0.5;
      holder.y = 0.5;
      holder.tagImmunity = 0;
      other.tagImmunity = 0;
      other.x = axis === 'x' ? 0.8 : 0.5;
      other.y = axis === 'y' ? 0.85 : 0.5;
      holder.ix = axis === 'x' ? 1 : 0;
      holder.iy = axis === 'y' ? 1 : 0;
      let guard = 0;
      let last = 0;
      while (holder.hasBomb && guard++ < 600) {
        last = Math.hypot((other.x - holder.x) * screen.w, (other.y - holder.y) * screen.h);
        game.step(1 / 120);
      }
      expect(holder.hasBomb).toBe(false);
      return last;
    }
    const side = tagPixels('x');
    const above = tagPixels('y');
    expect(above / side).toBeGreaterThan(0.9);
    expect(above / side).toBeLessThan(1.1);
    // ...and that distance is two token radii: the bomb passes when the drawn tokens touch.
    const state = startGame('hotpotato', makePlayers(2)).getSnapshot().state as AnyState;
    expect(side).toBeLessThanOrEqual(2 * state.playerRadius * screen.unit + 1);
    expect(side).toBeGreaterThan(2 * state.playerRadius * screen.unit * 0.8);
  });

  it('Snowball: a ball thrown at 45 degrees flies at 45 degrees on screen and hits a circular target', () => {
    const game = startGame('snowball', makePlayers(2));
    const internals = game as unknown as { fighters: Record<string, AnyState>; balls: AnyState[]; powerupTimer: number };
    internals.powerupTimer = 999;
    const me = internals.fighters.p_1;
    const rival = internals.fighters.p_2;
    me.x = 0.5;
    me.y = 0.5;
    rival.x = 0.1;
    rival.y = 0.1;

    game.handleInput('p_1', { type: 'move', x: Math.SQRT1_2, y: Math.SQRT1_2 });
    game.handleInput('p_1', { type: 'move', x: 0, y: 0 }); // stop, keep the aim
    game.handleInput('p_1', { type: 'action' });
    expect(internals.balls).toHaveLength(1);
    const from = { x: internals.balls[0].x, y: internals.balls[0].y };
    for (let i = 0; i < 6; i++) game.step(1 / 30);
    const ball = internals.balls[0];
    const dx = (ball.x - from.x) * screen.w;
    const dy = (ball.y - from.y) * screen.h;
    expect(dy / dx).toBeGreaterThan(0.98);
    expect(dy / dx).toBeLessThan(1.02);

    // Hit test: a ball just inside the drawn radii hits, just outside misses, from the side and from above.
    const state = game.getSnapshot().state as AnyState;
    const reach = (state.playerRadius + state.ballRadius) * screen.unit; // px
    function hits(offsetPxX: number, offsetPxY: number): boolean {
      const g = startGame('snowball', makePlayers(2));
      const gi = g as unknown as { fighters: Record<string, AnyState>; balls: AnyState[]; powerupTimer: number };
      gi.powerupTimer = 999;
      gi.fighters.p_1.x = 0.5;
      gi.fighters.p_1.y = 0.5;
      gi.fighters.p_2.x = 0.5;
      gi.fighters.p_2.y = 0.12;
      gi.balls.push({ id: 1, ownerId: 'p_2', color: '#fff', x: 0.5 + offsetPxX / screen.w, y: 0.5 + offsetPxY / screen.h, vx: 0, vy: 0, ttl: 1 });
      g.step(1 / 1000);
      return gi.balls.length === 0;
    }
    expect(hits(reach * 0.95, 0)).toBe(true);
    expect(hits(0, reach * 0.95)).toBe(true);
    expect(hits(reach * 0.68, reach * 0.68)).toBe(true);
    expect(hits(reach * 1.05, 0)).toBe(false);
    expect(hits(0, reach * 1.05)).toBe(false);
    expect(hits(reach * 0.75, reach * 0.75)).toBe(false);
  });

  /**
   * A recording stand-in for CanvasRenderingContext2D: every method is a no-op, but circles drawn
   * while no transform is active are remembered with their absolute centre and radius.
   */
  function recordingContext() {
    const circles: Array<{ x: number; y: number; r: number }> = [];
    let depth = 0; // save() nesting
    const transformedAt: number[] = []; // save() depths at which a transform was applied
    const gradient = { addColorStop() {} };
    const target: Record<string, unknown> = {
      save: () => {
        depth += 1;
      },
      restore: () => {
        while (transformedAt.length && transformedAt[transformedAt.length - 1] >= depth) transformedAt.pop();
        depth = Math.max(0, depth - 1);
      },
      translate: () => transformedAt.push(depth),
      scale: () => transformedAt.push(depth),
      rotate: () => transformedAt.push(depth),
      arc: (x: number, y: number, r: number) => {
        if (transformedAt.length === 0) circles.push({ x, y, r });
      },
      measureText: (text: string) => ({ width: String(text).length * 7 }),
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
      createPattern: () => null,
    };
    const ctx = new Proxy(target, {
      get: (t, prop: string) => (prop in t ? t[prop] : () => undefined),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    return { ctx, circles };
  }

  const hasCircle = (circles: Array<{ x: number; y: number; r: number }>, x: number, y: number, r: number) =>
    circles.some((c) => Math.abs(c.x - x) < 0.01 && Math.abs(c.y - y) < 0.01 && Math.abs(c.r - r) < 0.01);

  for (const [canvasW, canvasH] of [
    [1920, 960], // TV canvas, wider than 16:9
    [1100, 900], // small / tall browser window
  ]) {
    it(`the TV draws tokens, snowballs and forts at the server's hit size on a ${canvasW}x${canvasH} canvas`, () => {
      const cases = [
        { gameId: 'coinrush', render: renderCoinRush, listKey: 'runners', pad: 34 },
        { gameId: 'hotpotato', render: renderHotPotato, listKey: 'runners', pad: 38 },
        { gameId: 'floorlava', render: renderFloorLava, listKey: 'players', pad: 0 },
        { gameId: 'snowball', render: renderSnowball, listKey: 'fighters', pad: 38 },
      ] as const;

      for (const c of cases) {
        const game = startGame(c.gameId, makePlayers(4));
        if (c.gameId === 'snowball') {
          game.handleInput('p_1', { type: 'move', x: 0, y: -1 });
          game.handleInput('p_1', { type: 'action' });
        }
        for (let i = 0; i < 3; i++) game.step(1 / 30);
        const state = game.getSnapshot().state as AnyState;
        const { ctx, circles } = recordingContext();
        expect(() => c.render(ctx, canvasW, canvasH, state, {}, 1.23, {})).not.toThrow();

        const arena = fitArena(canvasW, canvasH, c.pad);
        expect(state.playerRadius).toBeGreaterThan(0.02);
        for (const p of state[c.listKey] as AnyState[]) {
          const dead = c.gameId === 'hotpotato' && !p.alive;
          const r = state.playerRadius * arena.unit * (dead ? 0.75 : 1);
          expect(hasCircle(circles, arena.x + p.x * arena.w, arena.y + p.y * arena.h, r)).toBe(true);
        }
        if (c.gameId === 'snowball') {
          for (const fort of state.forts as AnyState[]) {
            expect(hasCircle(circles, arena.x + fort.x * arena.w, arena.y + fort.y * arena.h, fort.r * arena.unit)).toBe(true);
          }
          expect((state.balls as AnyState[]).length).toBeGreaterThan(0);
          for (const b of state.balls as AnyState[]) {
            expect(hasCircle(circles, arena.x + b.x * arena.w, arena.y + b.y * arena.h, state.ballRadius * arena.unit)).toBe(true);
          }
        }
      }
    });
  }

  it('arena games still play to the end with bots only and with 8 players', () => {
    for (const gameId of ['coinrush', 'hotpotato', 'snowball', 'floorlava'] as const) {
      for (const count of [2, 8]) {
        const game = createGame(gameId, makePlayers(count, { bots: true }), { introDuration: 0.1, durationOverride: 20 });
        game.init();
        let guard = 0;
        while (game.phase !== 'finished' && guard++ < 2000) game.step(1 / 30);
        expect(game.phase).toBe('finished');
        const json = JSON.stringify(game.getSnapshot());
        expect(json).not.toContain('NaN');
        expect(json).not.toContain('null,"y"');
        const results = game.getResults();
        expect(results.entries).toHaveLength(count);
        // (Two lone bots can legitimately miss each other for 20 s; a full room always scores.)
        if (count === 8) expect(results.entries.reduce((s, e) => s + e.score, 0)).toBeGreaterThan(0);
      }
    }
  });

  it('Coin Rush / Snowball bots actually reach what they chase (bots still work)', () => {
    let coinTotal = 0;
    let hitTotal = 0;
    for (let run = 0; run < 6; run++) {
      const coin = createGame('coinrush', makePlayers(4, { bots: true }), { introDuration: 0.1, durationOverride: 25 });
      coin.init();
      let guard = 0;
      while (coin.phase !== 'finished' && guard++ < 2000) coin.step(1 / 30);
      coinTotal += coin.getResults().entries.reduce((s, e) => s + e.score, 0);

      const snow = createGame('snowball', makePlayers(4, { bots: true }), { introDuration: 0.1, durationOverride: 25 });
      snow.init();
      guard = 0;
      while (snow.phase !== 'finished' && guard++ < 2000) snow.step(1 / 30);
      hitTotal += snow.getResults().entries.reduce((s, e) => s + e.score, 0);
    }
    expect(coinTotal / 6).toBeGreaterThan(150);
    expect(hitTotal / 6).toBeGreaterThan(100);
  });
});

// ---------------------------------------------------------------------------------------------
// #12 joystick sender
// ---------------------------------------------------------------------------------------------

describe('#12 VirtualJoystick sender: throttled, but the last thumb position always arrives', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  function make() {
    const sent: Array<{ x: number; y: number; at: number }> = [];
    const t0 = Date.now();
    const sender = createStickSender((x, y) => sent.push({ x, y, at: Date.now() - t0 }));
    return { sender, sent };
  }

  it('sends at about 30 ms', () => {
    expect(STICK_SEND_INTERVAL_MS).toBeGreaterThanOrEqual(25);
    expect(STICK_SEND_INTERVAL_MS).toBeLessThanOrEqual(35);
  });

  it('a quick flick that ends inside the throttle window still delivers its final position', () => {
    const { sender, sent } = make();
    sender.push(0.1, 0, true); // touch down
    vi.advanceTimersByTime(5);
    sender.push(0.5, 0.2);
    vi.advanceTimersByTime(5);
    sender.push(-1, 0); // the thumb stops here and holds still
    expect(sent).toEqual([{ x: 0.1, y: 0, at: 0 }]);

    vi.advanceTimersByTime(STICK_SEND_INTERVAL_MS);
    expect(sent[sent.length - 1]).toMatchObject({ x: -1, y: 0 });
    expect(sent).toHaveLength(2);
    expect(sent[1].at).toBe(STICK_SEND_INTERVAL_MS);
    sender.dispose();
  });

  it('never sends faster than the interval while the thumb keeps moving', () => {
    const { sender, sent } = make();
    sender.push(0, 0, true);
    for (let i = 1; i <= 300; i++) {
      vi.advanceTimersByTime(1);
      sender.push(Math.cos(i / 20), Math.sin(i / 20));
    }
    vi.advanceTimersByTime(STICK_SEND_INTERVAL_MS);
    for (let i = 1; i < sent.length; i++) {
      expect(sent[i].at - sent[i - 1].at).toBeGreaterThanOrEqual(STICK_SEND_INTERVAL_MS);
    }
    // ~300 ms of movement at one packet per 30 ms
    expect(sent.length).toBeGreaterThanOrEqual(10);
    expect(sent.length).toBeLessThanOrEqual(13);
    expect(sent[sent.length - 1]).toMatchObject({ x: Math.cos(15), y: Math.sin(15) });
    sender.dispose();
  });

  it('release sends (0, 0) immediately and nothing stale afterwards', () => {
    const { sender, sent } = make();
    sender.push(1, 0, true);
    vi.advanceTimersByTime(4);
    sender.push(0.7, 0.7); // queued behind the throttle
    vi.advanceTimersByTime(4);
    sender.release();

    expect(sent[sent.length - 1]).toEqual({ x: 0, y: 0, at: 8 });
    vi.advanceTimersByTime(2000);
    expect(sent).toHaveLength(2);
    expect(sent[sent.length - 1]).toMatchObject({ x: 0, y: 0 });
  });

  it('re-sends a stick that is held perfectly still (so a hold survives countdowns and reconnects)', () => {
    const { sender, sent } = make();
    sender.push(0.6, -0.8, true);
    vi.advanceTimersByTime(1000);
    expect(sent.length).toBeGreaterThanOrEqual(4);
    expect(sent.length).toBeLessThanOrEqual(7);
    for (const s of sent) expect(s).toMatchObject({ x: 0.6, y: -0.8 });
    sender.release();
    const n = sent.length;
    vi.advanceTimersByTime(2000);
    expect(sent).toHaveLength(n);
  });

  it('dispose while held stops the avatar and all timers', () => {
    const { sender, sent } = make();
    sender.push(1, 0, true);
    sender.dispose();
    expect(sent[sent.length - 1]).toMatchObject({ x: 0, y: 0 });
    const n = sent.length;
    vi.advanceTimersByTime(5000);
    expect(sent).toHaveLength(n);
  });
});

// ---------------------------------------------------------------------------------------------
// Tick-rate independence of the party-game bots
// ---------------------------------------------------------------------------------------------

describe('bots play the same at 20 Hz and 30 Hz', () => {
  function average(gameId: GameId, dt: number, runs: number): number {
    let total = 0;
    for (let i = 0; i < runs; i++) {
      const game = createGame(gameId, makePlayers(4, { bots: true }), { introDuration: 0.1, durationOverride: 20 });
      game.init();
      let guard = 0;
      while (game.phase !== 'finished' && guard++ < 5000) game.step(dt);
      total += game.getResults().entries.reduce((s, e) => s + e.score, 0) / 4;
    }
    return total / runs;
  }

  for (const gameId of ['rhythm', 'giftstack'] as const) {
    it(`${gameId} bot scores do not depend on the tick rate`, () => {
      const at20 = average(gameId, 1 / 20, 25);
      const at30 = average(gameId, 1 / 30, 25);
      expect(at20).toBeGreaterThan(0);
      expect(at30 / at20).toBeGreaterThan(0.8);
      expect(at30 / at20).toBeLessThan(1.25);
    });
  }
});

// Keep the input-packet type import honest (documents the wire format the tests rely on).
const _movePacket: PlayerInputPacket = { type: 'move', x: 0, y: 0 };
void _movePacket;
