import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameId, PlayerProfile } from '../../shared/types.js';
import { createGame } from '../../server/engine/GameRegistry.js';
import { sleighSpriteGeometry } from '../../client/src/tv/renderers/holidayRenderers.js';
import {
  golfAimOffset,
  golfBallInsideEllipse,
  golfScreenEllipse,
} from '../../client/src/tv/renderers/sportsRenderers.js';

/**
 * Regression tests for the motion-game audit. Every test drives the real game class the way the
 * server loop does (handleInput + step) and reaches into private state only to set a scene up.
 * Both the old 20 Hz tick and the new ~30 Hz tick are exercised where timing matters.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyGame = any;

const TICKS = [0.05, 0.033];

function makePlayers(count: number, botsFrom = Infinity): PlayerProfile[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i}`,
    name: `${String.fromCharCode(65 + i)}player`,
    avatarId: 'joy',
    hatId: 'santa',
    color: '#E63946',
    colorLight: '#FCA5A5',
    colorDark: '#7F1D1D',
    connected: true,
    isVip: i === 0,
    isBot: i >= botsFrom,
    ready: true,
    sessionScore: 0,
    wins: 0,
    joinedAt: 1000 + i,
  }));
}

function start(id: GameId, players: number, botsFrom = Infinity): AnyGame {
  const g: AnyGame = createGame(id, makePlayers(players, botsFrom), { introDuration: 0 });
  g.init();
  g.step(0.001); // intro -> playing
  expect(g.phase).toBe('playing');
  return g;
}

/** Steps the game until `until()` is true. Returns the simulated seconds it took (fails after `maxSec`). */
function stepUntil(g: AnyGame, dt: number, until: () => boolean, maxSec = 30, each?: () => void): number {
  let t = 0;
  while (!until()) {
    if (t > maxSec) throw new Error(`condition not reached within ${maxSec}s`);
    each?.();
    g.step(dt);
    t += dt;
  }
  return t;
}

function stepFor(g: AnyGame, dt: number, seconds: number, each?: (t: number) => void): void {
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    each?.(t);
    g.step(dt);
  }
}

/** Deterministic Math.random for the simulations that involve chance. */
function seedRandom(seed: number): () => number {
  let s = seed >>> 0;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  vi.spyOn(Math, 'random').mockImplementation(next);
  return next;
}

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------------------------
// 1 / 10 / 11 — Bowling
// ---------------------------------------------------------------------------------------------
describe('bowling', () => {
  /**
   * Rolls one ball that goes straight into the gutter (so the lane's own physics knock nothing down)
   * and knocks `knock` standing pins over by hand while it travels. The real scoring code then runs.
   */
  function rollKnocking(g: AnyGame, pid: string, knock: number, dt: number): { gained: number; banner: string } {
    const lane = g.lanes[pid];
    stepUntil(g, dt, () => lane.resetTimer <= 0 && !lane.ball.active, 5);
    const before = g.scores[pid];
    g.handleInput(pid, { type: 'aim', x: 0.68 });
    g.handleInput(pid, { type: 'throw', power: 1, angle: 0.55, spin: 0 });
    expect(lane.ball.active).toBe(true);
    let left = knock;
    for (const pin of lane.pins) {
      if (left > 0 && pin.standing) {
        pin.standing = false;
        left -= 1;
      }
    }
    expect(left).toBe(0);
    stepUntil(g, dt, () => !lane.ball.active, 5);
    return { gained: g.scores[pid] - before, banner: lane.banner };
  }

  it.each(TICKS)('scores the second ball from the pins it actually knocked down (dt=%s)', (dt) => {
    // 3 then 7 = spare
    let g = start('bowling', 2);
    expect(rollKnocking(g, 'p0', 3, dt)).toEqual({ gained: 3, banner: '+3 PINS' });
    let second = rollKnocking(g, 'p0', 7, dt);
    expect(second.banner).toContain('SPARE');
    expect(second.gained).toBe(7 + 5);
    expect(g.lanes.p0.spares).toBe(1);

    // 7 then 3 = spare
    g = start('bowling', 2);
    expect(rollKnocking(g, 'p0', 7, dt).gained).toBe(7);
    second = rollKnocking(g, 'p0', 3, dt);
    expect(second.banner).toContain('SPARE');
    expect(second.gained).toBe(3 + 5);

    // 7 then 2 = +2, no spare
    g = start('bowling', 2);
    expect(rollKnocking(g, 'p0', 7, dt).gained).toBe(7);
    second = rollKnocking(g, 'p0', 2, dt);
    expect(second).toEqual({ gained: 2, banner: '+2 PINS' });
    expect(g.lanes.p0.spares).toBe(0);

    // 0 then 10 is a spare, not a strike; turn rotates to p1, then p0 comes back for Frame 2 and rolls a strike!
    g = start('bowling', 2);
    expect(rollKnocking(g, 'p0', 0, dt)).toEqual({ gained: 0, banner: 'GUTTER!' });
    second = rollKnocking(g, 'p0', 10, dt);
    expect(second.banner).toContain('SPARE');
    expect(second.gained).toBe(10 + 5);
    expect(g.lanes.p0.strikes).toBe(0);
    // p1 takes Frame 1 (a strike advances turn straight back to p0 for Frame 2!)
    stepUntil(g, dt, () => g.getSnapshot().state.activeBowlerId === 'p1', 5);
    expect(rollKnocking(g, 'p1', 10, dt).banner).toContain('STRIKE');
    stepUntil(g, dt, () => g.getSnapshot().state.activeBowlerId === 'p0', 5);
    const strike = rollKnocking(g, 'p0', 10, dt);
    expect(strike.banner).toContain('STRIKE');
    expect(strike.gained).toBe(20);
    expect(g.lanes.p0.frame).toBe(2);
  });

  it('keeps score and pins consistent over real throws', () => {
    const g = start('bowling', 2);
    const lane = g.lanes.p0;
    // Ball 1: off-centre, leaves some pins.
    g.handleInput('p0', { type: 'aim', x: 0.42 });
    g.handleInput('p0', { type: 'throw', power: 0.8, angle: 0, spin: 0 });
    stepUntil(g, 0.033, () => !lane.ball.active, 5);
    const downAfterBall1 = 10 - lane.pins.filter((p: AnyGame) => p.standing).length;
    expect(downAfterBall1).toBeGreaterThan(0);
    expect(downAfterBall1).toBeLessThan(10);
    expect(g.scores.p0).toBe(downAfterBall1);
    stepUntil(g, 0.033, () => lane.resetTimer <= 0, 5);
    expect(lane.ballInFrame).toBe(2);

    // Ball 2: at the middle of what is left.
    const xs: number[] = lane.pins.map((p: AnyGame) => p.x);
    g.handleInput('p0', { type: 'aim', x: xs.reduce((a, b) => a + b, 0) / xs.length });
    g.handleInput('p0', { type: 'throw', power: 0.8, angle: 0, spin: 0 });
    stepUntil(g, 0.033, () => !lane.ball.active, 5);
    const downTotal = 10 - lane.pins.filter((p: AnyGame) => p.standing).length;
    const second = downTotal - downAfterBall1;
    expect(g.scores.p0).toBe(downAfterBall1 + second + (downTotal === 10 ? 5 : 0));
    expect(lane.spares).toBe(downTotal === 10 ? 1 : 0);
  });

  it.each(TICKS)('buffers a throw made during the pin-reset pause and releases it when ready (dt=%s)', (dt) => {
    const g = start('bowling', 2);
    const lane = g.lanes.p0;
    g.handleInput('p0', { type: 'aim', x: 0.42 });
    g.handleInput('p0', { type: 'throw', power: 0.8, angle: 0, spin: 0 });
    stepUntil(g, dt, () => !lane.ball.active, 5);
    expect(lane.resetTimer).toBeGreaterThan(0);

    // The phone throws again while the pins are still being reset.
    g.handleInput('p0', { type: 'aim', x: -0.2 });
    g.handleInput('p0', { type: 'throw', power: 0.9, angle: 0.1, spin: 0.3 });
    expect(lane.ball.active).toBe(false);
    expect(lane.pendingThrow).not.toBeNull();

    const waited = stepUntil(g, dt, () => lane.ball.active, 3);
    expect(waited).toBeLessThanOrEqual(0.95 + dt + 1e-6);
    expect(lane.pendingThrow).toBeNull();
    expect(lane.ballInFrame).toBe(2);
    expect(lane.ball.x).toBeCloseTo(-0.2, 1); // released from the aim the player set while waiting
    expect(lane.ball.spin).toBeCloseTo(0.3, 5);
    expect(g.getSnapshot().state.lanes[0].ball.active).toBe(true);

    // ...and that queued ball is scored like any other.
    const before = g.scores.p0;
    stepUntil(g, dt, () => !lane.ball.active, 5);
    expect(g.scores.p0).toBeGreaterThanOrEqual(before);
    expect(lane.banner).not.toBe('');
  });

  function rollOneFrameForActive(g: AnyGame, dt: number): void {
    const activeId = g.getSnapshot().state.activeBowlerId as string;
    const lane = g.lanes[activeId];
    const startFrame = lane.frame;
    stepUntil(
      g,
      dt,
      () => g.phase === 'finished' || g.getSnapshot().state.activeBowlerId !== activeId || lane.done || lane.frame !== startFrame,
      20,
      () => {
        if (!lane.ball.active && lane.resetTimer <= 0) g.handleInput(activeId, { type: 'throw', power: 1, angle: 0, spin: 0 });
      }
    );
  }

  it('plays 1 player at a time: ignores throws from waiting bowlers and rotates cleanly after each frame', () => {
    const dt = 0.033;
    const g = start('bowling', 3);
    expect(g.getSnapshot().state.activeBowlerId).toBe('p0');
    // p1 tries to throw while p0 is bowling -> ignored!
    g.handleInput('p1', { type: 'throw', power: 1, angle: 0, spin: 0 });
    expect(g.lanes.p1.ball.active).toBe(false);

    // p0 bowls a strike -> turn hands cleanly to p1, then p2, then back to p0 for Frame 2!
    rollKnocking(g, 'p0', 10, dt);
    stepUntil(g, dt, () => g.getSnapshot().state.activeBowlerId === 'p1', 5);
    rollKnocking(g, 'p1', 10, dt);
    stepUntil(g, dt, () => g.getSnapshot().state.activeBowlerId === 'p2', 5);
    rollKnocking(g, 'p2', 10, dt);
    stepUntil(g, dt, () => g.getSnapshot().state.activeBowlerId === 'p0', 5);
    expect(g.lanes.p0.frame).toBe(2);
  });

  it('skips a disconnected active bowler after the grace period so the alley never stalls', () => {
    const dt = 0.033;
    const g = start('bowling', 2);
    g.updatePlayerConnection('p1', false);
    // p0 completes Frame 1 -> turn passes to disconnected p1
    rollKnocking(g, 'p0', 10, dt);
    stepUntil(g, dt, () => g.getSnapshot().state.activeBowlerId === 'p1', 5);
    // Disconnected p1 is skipped after ~4 s grace and control returns to p0 for Frame 2!
    const waited = stepUntil(g, dt, () => g.getSnapshot().state.activeBowlerId === 'p0', 10);
    expect(waited).toBeGreaterThan(3.5);
    expect(waited).toBeLessThan(4.5);
    expect(g.lanes.p0.frame).toBe(2);
  });

  it('still waits for a connected bowler, and for one who reconnects in time', () => {
    const dt = 0.033;
    const g = start('bowling', 2);
    // p0 finishes Frame 1 -> p1 is active
    rollKnocking(g, 'p0', 10, dt);
    stepUntil(g, dt, () => g.getSnapshot().state.activeBowlerId === 'p1', 5);
    stepFor(g, dt, 6);
    expect(g.getSnapshot().state.activeBowlerId).toBe('p1'); // p1 is connected and simply slow

    g.updatePlayerConnection('p1', false);
    stepFor(g, dt, 2.5);
    g.updatePlayerConnection('p1', true); // back within the grace period
    stepFor(g, dt, 6);
    expect(g.getSnapshot().state.activeBowlerId).toBe('p1');

    // Both players complete all frames cleanly to finish the game
    while (g.phase === 'playing') rollOneFrameForActive(g, dt);
    expect(g.phase).toBe('finished');
  });

  it('does not skip or end when every phone blinks out and nobody is waiting on it', () => {
    const g = start('bowling', 2);
    g.updatePlayerConnection('p0', false);
    g.updatePlayerConnection('p1', false);
    stepFor(g, 0.033, 8);
    expect(g.phase).toBe('playing');
  });
});

// ---------------------------------------------------------------------------------------------
// 2 — Fishing
// ---------------------------------------------------------------------------------------------
describe('fishing', () => {
  it.each(TICKS)('rod movement while waiting never pushes the bite back (dt=%s)', (dt) => {
    seedRandom(7);
    const g = start('fishing', 2);
    const a = g.anglers.p0;
    g.handleInput('p0', { type: 'cast' });
    expect(a.state).toBe('waiting');
    const initialTimer = a.timer;
    expect(initialTimer).toBeLessThanOrEqual(3.6);

    // Jiggle the rod every 0.2 s, exactly what motion controls do. The bite must arrive on schedule.
    let lastTimer = a.timer;
    let sinceInput = 0;
    const waited = stepUntil(
      g,
      dt,
      () => a.state !== 'waiting',
      6,
      () => {
        sinceInput += dt;
        if (sinceInput >= 0.2) {
          sinceInput = 0;
          g.handleInput('p0', { type: 'action' });
          expect(a.timer).toBeLessThanOrEqual(lastTimer + 1e-9);
        }
        lastTimer = a.timer;
      }
    );
    expect(a.state).toBe('bite');
    expect(waited).toBeLessThanOrEqual(initialTimer + dt + 1e-6);
  });

  it('a player who keeps moving the rod every 0.6 s still catches fish', () => {
    seedRandom(11);
    const dt = 0.033;
    const g = start('fishing', 2);
    let next = 0;
    let everLeftWaiting = false;
    stepFor(g, dt, 50, (t) => {
      if (t >= next) {
        next += 0.6;
        g.handleInput('p0', { type: 'action' });
      }
      if (g.anglers.p0.state === 'reeling' || g.anglers.p0.state === 'caught') everLeftWaiting = true;
    });
    expect(everLeftWaiting).toBe(true);
    expect(g.anglers.p0.catches).toBeGreaterThan(0);
    expect(g.scores.p0).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------------------------
// 3 — Sleigh
// ---------------------------------------------------------------------------------------------
describe('sleigh', () => {
  const VIEW_SPAN = 140;

  it.each(TICKS)('keeps every racer and everything they can hit inside the TV view (dt=%s)', (dt) => {
    seedRandom(3);
    const g = start('sleigh', 3);
    let lastCam = -1;
    let sawCatchUp = false;
    let sawFinishLine = false;
    let leaderFinishedAt = -1;
    let t = 0;

    expect(g.getSnapshot().state.finishRelY).toBeNull();

    while (g.phase !== 'finished') {
      expect(t).toBeLessThan(49);
      g.handleInput('p0', { type: 'turbo' }); // p0 races flat out
      g.racers.p2.slowTimer = 1; // p2 keeps crashing: the slowest a sleigh can possibly be
      g.step(dt);
      t += dt;

      const state = g.getSnapshot().state;
      const racers = Object.values(g.racers) as AnyGame[];
      const lead = Math.max(...racers.map((r) => r.dist));
      const camDist = Math.max(0, lead - 35);
      expect(state.camDist).toBeGreaterThanOrEqual(lastCam); // the camera never rewinds or freezes behind the pack
      lastCam = state.camDist;
      if (typeof state.finishRelY === 'number') sawFinishLine = true;
      if (leaderFinishedAt < 0 && racers.some((r) => r.finishedRank !== null)) leaderFinishedAt = t;

      const visibleIds = new Set((state.objects as AnyGame[]).map((o) => o.id));
      const cameraRolling = lead >= 35; // before that everyone is still on the start line at the bottom edge
      for (const r of racers) {
        if (r.finishedRank !== null) continue;
        // True (unclamped) screen position: 0 = top edge, 1 = bottom edge.
        const relY = 1 - (r.dist - camDist) / VIEW_SPAN;
        expect(relY).toBeGreaterThanOrEqual(0);
        expect(relY).toBeLessThanOrEqual(cameraRolling ? 0.92 : 1);
        expect(lead - r.dist).toBeLessThanOrEqual(23 + 1e-6);
        if (r.catchUp) sawCatchUp = true;
        // Anything within collision range of this racer must be one of the objects the TV was sent.
        for (const o of g.objects as AnyGame[]) {
          if (Math.abs(o.dist - r.dist) < 8) {
            expect(visibleIds.has(o.id)).toBe(true);
            const sent = (state.objects as AnyGame[]).find((s) => s.id === o.id);
            expect(sent.relY).toBeGreaterThan(0);
            expect(sent.relY).toBeLessThan(1.02);
          }
        }
      }
      // The drawn position is the true position (no clamping hiding an off-screen racer).
      if (cameraRolling) {
        for (const sr of state.racers as AnyGame[]) {
          const r = g.racers[sr.playerId];
          expect(sr.relY).toBeCloseTo(1 - (r.dist - camDist) / VIEW_SPAN, 2);
        }
      }
    }

    expect(sawCatchUp).toBe(true);
    expect(sawFinishLine).toBe(true);
    expect(g.racers.p2.catchUp).toBe(false);
    // Everyone crosses the line shortly after the leader; nobody is left racing an invisible track.
    expect(leaderFinishedAt).toBeGreaterThan(0);
    expect(t - leaderFinishedAt).toBeLessThan(3);
    const ranks = (Object.values(g.racers) as AnyGame[]).map((r) => r.finishedRank).sort();
    expect(ranks).toEqual([1, 2, 3]);
    // Being towed is not a free win: the sleigh that kept crashing is still last.
    expect(g.racers.p0.finishedRank).toBe(1);
    expect(g.racers.p2.finishedRank).toBe(3);
  });

  it('publishes its hitboxes and the TV sizes its sprites from them', () => {
    const g = start('sleigh', 2);
    const state = g.getSnapshot().state;
    expect(state.gateHalfWidth).toBeCloseTo(0.115, 5);
    expect(state.obstacleHalfWidth).toBeCloseTo(0.068, 5);
    expect(state.hitHalfLengthRelY).toBeCloseTo(8 / VIEW_SPAN, 3);

    for (const w of [700, 1024, 1280, 1920, 2560]) {
      const geo = sleighSpriteGeometry(w, state.gateHalfWidth, state.obstacleHalfWidth);
      // Gate posts stand exactly where the server stops counting the gate as cleared.
      expect(geo.gateHalfPx).toBeCloseTo(state.gateHalfWidth * w, 6);
      // A sleigh and a tree/snowman are drawn touching exactly when the server calls it a crash.
      expect(geo.sleighHalfPx + geo.pineHalfPx).toBeCloseTo(state.obstacleHalfWidth * w, 6);
      expect(geo.sleighHalfPx + geo.snowmanHalfPx).toBeCloseTo(state.obstacleHalfWidth * w, 6);
      expect(geo.scale).toBeGreaterThan(0.69);
    }
    // Old snapshots without the new fields fall back to the same numbers.
    expect(sleighSpriteGeometry(1280).gateHalfPx).toBeCloseTo(0.115 * 1280, 6);
  });
});

// ---------------------------------------------------------------------------------------------
// 4 — Chimney
// ---------------------------------------------------------------------------------------------
describe('chimney', () => {
  function dropInto(g: AnyGame, ownerId: string, chimneyId: number): void {
    const c = g.chimneys.find((x: AnyGame) => x.id === chimneyId);
    g.seq += 1;
    g.gifts.push({ id: g.seq, ownerId, color: '#fff', x: c.x, y: 0.759, vy: 0.58 });
    g.step(0.033);
  }

  it('pays a chimney exactly once, for players and bots alike', () => {
    const g = start('chimney', 3, 2); // p2 is a bot
    g.spawnTimer = 999;
    g.chimneys = [{ id: 501, x: 0.5, kind: 'normal', delivered: false }];

    dropInto(g, 'p0', 501);
    expect(g.scores.p0).toBe(100);
    expect(g.chimneys[0].delivered).toBe(true);
    for (let i = 0; i < 6; i++) dropInto(g, 'p0', 501);
    dropInto(g, 'p1', 501);
    dropInto(g, 'p2', 501);
    expect(g.scores.p0).toBe(100);
    expect(g.scores.p1).toBe(0);
    expect(g.scores.p2).toBe(0);
    expect(g.pilots.p0.deliveries).toBe(1);
    expect(g.getSnapshot().playerStatus.p0).toContain('Already delivered');

    // The bot stops aiming at a chimney that already has its present.
    g.chimneys = [{ id: 502, x: 0.6, kind: 'normal', delivered: true }];
    g.gifts = [];
    let botDrops = 0;
    stepFor(g, 0.033, 2.5, () => {
      g.chimneys[0].x = 0.6; // hold it in view
      botDrops += g.gifts.filter((x: AnyGame) => x.ownerId === 'p2').length;
    });
    expect(botDrops).toBe(0);
  });

  it('gold really is 3x a normal delivery', () => {
    const g = start('chimney', 2);
    g.spawnTimer = 999;
    g.chimneys = [
      { id: 601, x: 0.3, kind: 'normal', delivered: false },
      { id: 602, x: 0.7, kind: 'golden', delivered: false },
    ];
    dropInto(g, 'p0', 601);
    dropInto(g, 'p1', 602);
    expect(g.scores.p0).toBeGreaterThan(0);
    expect(g.scores.p1).toBe(g.scores.p0 * 3);
    expect(g.getSnapshot().playerStatus.p1).toContain(`+${g.scores.p1}`);
    // A golden chimney pays once too.
    dropInto(g, 'p1', 602);
    expect(g.scores.p1).toBe(g.scores.p0 * 3);
    expect(g.pilots.p1.goldenHits).toBe(1);
  });

  it('a real drop from the sleigh still delivers', () => {
    const g = start('chimney', 2);
    g.spawnTimer = 999;
    g.chimneys = [{ id: 701, x: 0.9, kind: 'normal', delivered: false }];
    // Fly ahead of the scrolling roof and drop when the lead is right.
    let dropped = false;
    stepFor(g, 0.033, 4, () => {
      const c = g.chimneys[0];
      if (!dropped && c && c.x - g.pilots.p0.x < 0.17) {
        g.handleInput('p0', { type: 'drop' });
        dropped = true;
      }
    });
    expect(dropped).toBe(true);
    expect(g.scores.p0).toBe(100);
  });
});

// ---------------------------------------------------------------------------------------------
// 5 — Golf (fixed on the TV side: the renderer draws the server's own scoring shapes)
// ---------------------------------------------------------------------------------------------
describe('golf', () => {
  const SCREENS: Array<[number, number]> = [
    [1280, 720],
    [1920, 1080],
    [1024, 768],
    [2560, 1080],
    [900, 800],
  ];

  /** Tees off and forces the ball to land on an exact spot, then lets the real settle/scoring code run. */
  function landAt(g: AnyGame, pid: string, x: number, y: number): AnyGame {
    const golfer = g.golfers[pid];
    g.handleInput(pid, { type: 'shoot', angle: 0, power: 0.6 });
    golfer.endX = x;
    golfer.endY = y;
    stepUntil(g, 0.033, () => golfer.settled, 5);
    return golfer;
  }

  it('the island the TV draws is exactly the land the server scores', () => {
    for (let holeIdx = 0; holeIdx < 3; holeIdx++) {
      for (let k = 0; k < 16; k++) {
        const theta = (k / 16) * Math.PI * 2;
        for (const radiusFactor of [0.5, 0.93, 1.07, 1.6]) {
          const g = start('golf', 2);
          g.setupHole(holeIdx);
          const state = g.getSnapshot().state;
          const hole = state.hole as AnyGame;
          expect(state.islandR).toBeCloseTo(hole.greenR * 1.42, 3);

          const x = hole.pinX + Math.cos(theta) * state.islandR * radiusFactor;
          const y = hole.pinY + Math.sin(theta) * state.islandR * radiusFactor;
          if (x < 0.08 || x > 0.92 || y < 0.06 || y > 0.92) continue; // off the playable area
          const golfer = landAt(g, 'p0', x, y);
          const serverSaysLand = !golfer.inWater;
          expect(serverSaysLand).toBe(radiusFactor < 1);
          expect(g.scores.p0 > 0).toBe(serverSaysLand);

          for (const [w, h] of SCREENS) {
            const island = golfScreenEllipse(hole.pinX, hole.pinY, state.islandR, w, h);
            expect(golfBallInsideEllipse(golfer.ballX, golfer.ballY, island, w, h)).toBe(serverSaysLand);
          }
        }
      }
    }
  });

  it('the bunker the TV draws is exactly the sand the server penalises', () => {
    for (let k = 0; k < 12; k++) {
      const theta = (k / 12) * Math.PI * 2;
      for (const radiusFactor of [0.85, 1.15]) {
        const g = start('golf', 2);
        const hole = g.getSnapshot().state.hole as AnyGame;
        const x = hole.bunkerX + Math.cos(theta) * hole.bunkerR * radiusFactor;
        const y = hole.bunkerY + Math.sin(theta) * hole.bunkerR * radiusFactor;
        const golfer = landAt(g, 'p0', x, y);
        const serverSaysSand = String(golfer.callout).startsWith('SAND');
        expect(serverSaysSand).toBe(radiusFactor < 1);
        for (const [w, h] of SCREENS) {
          const bunker = golfScreenEllipse(hole.bunkerX, hole.bunkerY, hole.bunkerR, w, h);
          expect(golfBallInsideEllipse(golfer.ballX, golfer.ballY, bunker, w, h)).toBe(serverSaysSand);
        }
      }
    }
  });

  it('the aim arrow points along the line the ball really flies', () => {
    for (const angle of [-0.6, -0.38, -0.15, 0, 0.22, 0.38, 0.6]) {
      const g = start('golf', 1); // a single golfer tees off from the middle, so no clamping
      const power = 0.4;
      const hole = g.getSnapshot().state.hole as AnyGame;
      g.handleInput('p0', { type: 'shoot', angle, power });
      const golfer = g.golfers.p0;
      // Wind is the hazard the player reads from the HUD; the arrow shows the swing's own line.
      const flownX = golfer.endX - golfer.startX - hole.windX * power;
      const flownY = golfer.endY - golfer.startY;
      for (const [w, h] of SCREENS) {
        const arrow = golfAimOffset(angle, 120, w, h);
        const flightPx = { dx: flownX * w, dy: flownY * h };
        const cross = arrow.dx * flightPx.dy - arrow.dy * flightPx.dx;
        const dot = arrow.dx * flightPx.dx + arrow.dy * flightPx.dy;
        const cosine = dot / (Math.hypot(arrow.dx, arrow.dy) * Math.hypot(flightPx.dx, flightPx.dy));
        expect(Math.abs(cross)).toBeLessThan(1e-3 * Math.hypot(arrow.dx, arrow.dy) * Math.hypot(flightPx.dx, flightPx.dy));
        expect(cosine).toBeGreaterThan(0.999999);
        // A dead-straight arrow keeps the requested length.
        if (angle === 0) expect(Math.hypot(arrow.dx, arrow.dy)).toBeCloseTo(120, 6);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// 6 / 12 — Archery
// ---------------------------------------------------------------------------------------------
describe('archery', () => {
  function shootAtTarget(g: AnyGame, pid: string): void {
    g.handleInput(pid, { type: 'shoot', x: g.targetX, y: g.targetY, tension: 1 });
  }

  it.each(TICKS)('shows the last arrow landing before the round flips (dt=%s)', (dt) => {
    const g = start('archery', 2);
    g.windX = 0;
    g.windY = 0;
    stepFor(g, dt, 3); // past the opening seconds in which a round may not end
    shootAtTarget(g, 'p0');
    shootAtTarget(g, 'p0');
    shootAtTarget(g, 'p1');
    stepFor(g, dt, 0.5);
    shootAtTarget(g, 'p1'); // the last arrow of the round
    const lastId = g.arrowSeq;

    // Watch what the TV is sent from now on.
    let landedFrames = 0;
    let landedSeconds = 0;
    let sawRoundOver = false;
    let sawPoints = false;
    stepUntil(
      g,
      dt,
      () => g.round === 2,
      5,
      () => {
        const state = g.getSnapshot().state;
        const last = (state.arrows as AnyGame[]).find((a) => a.id === lastId);
        if (last?.landed) {
          landedFrames += 1;
          landedSeconds += dt;
          expect(state.round).toBe(1);
          if (state.roundOver) sawRoundOver = true;
          if (last.points > 0) sawPoints = true;
        }
      }
    );
    expect(landedFrames).toBeGreaterThanOrEqual(Math.floor(1.0 / dt));
    expect(landedSeconds).toBeGreaterThanOrEqual(1.0);
    expect(landedSeconds).toBeLessThan(1.4);
    expect(sawRoundOver).toBe(true);
    expect(sawPoints).toBe(true);
    // New round: fresh quiver, old arrows cleared, shooting works again.
    const next = g.getSnapshot().state;
    expect(next.roundOver).toBe(false);
    expect(next.arrows).toHaveLength(0);
    expect(g.archers.p0.arrowsLeft).toBe(2);
  });

  it('holds the final round on screen before the game finishes, and ignores shots during the pause', () => {
    const dt = 0.033;
    const g = start('archery', 2);
    g.setupRound(3);
    g.windX = 0;
    g.windY = 0;
    stepFor(g, dt, 3);
    shootAtTarget(g, 'p0');
    shootAtTarget(g, 'p0');
    shootAtTarget(g, 'p1');
    stepFor(g, dt, 0.5);
    expect(g.roundEndPause).toBe(0); // p1 still holds an arrow, so the round is not over yet
    // p1 keeps one arrow; the round then ends on its timer instead.
    g.roundTimer = 0.2;
    stepUntil(g, dt, () => g.roundEndPause > 0, 2);
    expect(g.phase).toBe('playing');

    const arrowsBefore = g.arrows.length;
    shootAtTarget(g, 'p1'); // too late: the round is over
    expect(g.arrows.length).toBe(arrowsBefore);
    expect(g.archers.p1.arrowsLeft).toBe(1);

    let pausedSeconds = 0;
    stepUntil(
      g,
      dt,
      () => g.phase === 'finished',
      5,
      () => {
        pausedSeconds += dt;
        const state = g.getSnapshot().state;
        expect(state.roundOver).toBe(true);
        expect((state.arrows as AnyGame[]).every((a) => a.landed)).toBe(true);
      }
    );
    expect(pausedSeconds).toBeGreaterThanOrEqual(1.0);
    expect(pausedSeconds).toBeLessThan(1.4);
  });

  it('an arrow that hits the target stays stuck to it while the target moves', () => {
    const dt = 0.033;
    const g = start('archery', 2);
    g.setupRound(3); // fastest-moving target
    g.windX = 0;
    g.windY = 0;
    stepFor(g, dt, 0.5);
    shootAtTarget(g, 'p0');
    g.handleInput('p1', { type: 'shoot', x: 0.95, y: -0.85, tension: 1 }); // a clean miss into the corner
    stepUntil(g, dt, () => g.arrows.every((a: AnyGame) => a.landed), 2);

    const read = () => {
      const state = g.getSnapshot().state;
      const arrows = state.arrows as AnyGame[];
      return { target: state.target as AnyGame, hit: arrows[0], miss: arrows[1] };
    };
    const first = read();
    expect(first.hit.stuck).toBe(true);
    expect(first.hit.points).toBeGreaterThan(0);
    expect(first.miss.stuck).toBe(false);
    const offset = { x: first.hit.x - first.target.x, y: first.hit.y - first.target.y };
    const missAt = { x: first.miss.x, y: first.miss.y };

    let targetTravel = 0;
    let lastTarget = first.target;
    stepFor(g, dt, 1.5, () => {
      const now = read();
      targetTravel += Math.hypot(now.target.x - lastTarget.x, now.target.y - lastTarget.y);
      lastTarget = now.target;
      expect(now.hit.x - now.target.x).toBeCloseTo(offset.x, 2);
      expect(now.hit.y - now.target.y).toBeCloseTo(offset.y, 2);
      // An arrow that missed is in the backdrop and stays where it landed.
      expect(now.miss.x).toBeCloseTo(missAt.x, 5);
      expect(now.miss.y).toBeCloseTo(missAt.y, 5);
    });
    expect(targetTravel).toBeGreaterThan(0.3); // the target really did move under it
  });
});

// ---------------------------------------------------------------------------------------------
// 7 — Home Run
// ---------------------------------------------------------------------------------------------
describe('home run', () => {
  const dt = 0.01;

  function waitForPitchAt(g: AnyGame, z: number): void {
    stepUntil(g, dt, () => g.pitchActive && g.pitchZ <= z, 10);
  }

  it('a twitch while the ball has barely left the mound does not forfeit the pitch', () => {
    seedRandom(5);
    const g = start('homerun', 2);
    waitForPitchAt(g, 0.98);
    g.handleInput('p0', { type: 'swing' });
    waitForPitchAt(g, 0.8);
    g.handleInput('p0', { type: 'swing' });
    expect(g.batters.p0.swungThisPitch).toBe(false);
    expect(g.getSnapshot().playerStatus.p0).toContain('Wait for it');
    expect(g.scores.p0).toBe(0);

    // The real swing, at the plate, still counts.
    waitForPitchAt(g, 0.16);
    g.handleInput('p0', { type: 'swing' });
    expect(g.batters.p0.swungThisPitch).toBe(true);
    expect(g.batters.p0.homeRuns).toBe(1);
    expect(g.scores.p0).toBeGreaterThanOrEqual(85);
  });

  it('a committed early swing near the plate is still a miss', () => {
    seedRandom(5);
    const g = start('homerun', 2);
    waitForPitchAt(g, 0.45);
    g.handleInput('p0', { type: 'swing' });
    expect(g.batters.p0.swungThisPitch).toBe(true);
    expect(g.batters.p0.lastCallout).toBe('EARLY SWING!');

    waitForPitchAt(g, 0.16);
    g.handleInput('p0', { type: 'swing' }); // no second chance on the same pitch
    expect(g.scores.p0).toBe(0);
    expect(g.batters.p0.homeRuns).toBe(0);

    // Next pitch: a fresh swing is available again.
    stepUntil(g, dt, () => !g.pitchActive, 5);
    waitForPitchAt(g, 0.16);
    g.handleInput('p0', { type: 'swing' });
    expect(g.scores.p0).toBeGreaterThanOrEqual(85);
  });

  it('plays 1 batter at a time: ignores swings from waiting batters and hands off cleanly to the next batter', () => {
    seedRandom(9);
    const g = start('homerun', 2);
    expect(g.getSnapshot().state.activeBatterId).toBe('p0');
    expect(g.getSnapshot().state.onDeckId).toBe('p1');

    waitForPitchAt(g, 0.15);
    // Waiting batter p1 swings -> completely ignored while p0 is at bat!
    g.handleInput('p1', { type: 'swing', power: 1 });
    expect(g.scores.p1).toBe(0);
    expect(g.batters.p1.swungThisPitch).toBe(false);

    // Let p0 complete all 5 pitches -> active batter rotates cleanly to p1!
    stepUntil(g, 0.033, () => g.getSnapshot().state.activeBatterId === 'p1', 25);
    expect(g.getSnapshot().state.activeBatterId).toBe('p1');
    waitForPitchAt(g, 0.15);
    g.handleInput('p1', { type: 'swing', power: 0.98 });
    expect(g.scores.p1).toBeGreaterThanOrEqual(85);
    expect(g.batters.p1.homeRuns).toBe(1);
  });

  it('scales home run distance by swing power and supports left/right handedness', () => {
    seedRandom(12);
    const g = start('homerun', 2);
    g.handleInput('p0', { type: 'stance', hand: 'left' });
    expect(g.batters.p0.hand).toBe('left');
    waitForPitchAt(g, 0.15);
    g.handleInput('p0', { type: 'swing', power: 0.42 });
    const softDist = g.batters.p0.lastDistFt as number;

    stepUntil(g, dt, () => !g.pitchActive, 5);
    waitForPitchAt(g, 0.15);
    g.handleInput('p0', { type: 'swing', power: 1.0 });
    const monsterDist = g.batters.p0.lastDistFt as number;
    expect(monsterDist).toBeGreaterThan(softDist + 30);
  });

  it('scales impact shakePx, freezeMs & outcomes from BOTH swing speed and timing (check-swing < line drive < HR < moonshot)', () => {
    seedRandom(31);
    const g = start('homerun', 2);

    // 1. Slow check-swing right at sweet spot -> gentle shake & hit (NOT a moonshot!)
    waitForPitchAt(g, 0.15);
    g.handleInput('p0', { type: 'swing', power: 0.4 });
    const checkImp = g.getSnapshot().impact!;
    expect(checkImp).not.toBeNull();
    expect(checkImp.kind).toBe('bat_hit');
    expect(g.batters.p0.homeRuns).toBe(0);

    // 2. Full-speed whip right at sweet spot -> massive Moonshot hit-stop & camera vibration!
    stepUntil(g, dt, () => !g.pitchActive, 5);
    waitForPitchAt(g, 0.15);
    g.handleInput('p0', { type: 'swing', power: 1.0 });
    const moonImp = g.getSnapshot().impact!;
    expect(moonImp.kind).toBe('moonshot');
    expect(moonImp.shakePx).toBeGreaterThan(checkImp.shakePx * 2);
    expect(moonImp.freezeMs).toBeGreaterThan(checkImp.freezeMs * 2);
    expect(moonImp.power).toBeGreaterThanOrEqual(0.95);

    // 3. Grazing edge timing -> foul ball with light tremor (never steals EARLY SWING at err >= 0.30)
    stepUntil(g, dt, () => !g.pitchActive, 5);
    waitForPitchAt(g, 0.39);
    g.handleInput('p0', { type: 'swing', power: 0.85 });
    const foulImp = g.getSnapshot().impact!;
    expect(foulImp.kind).toBe('foul');
    expect(foulImp.shakePx).toBeLessThan(moonImp.shakePx * 0.5);
  });
});

// ---------------------------------------------------------------------------------------------
// 8 — Tug of War and Tennis: rhythm / timing must beat blind shaking
// ---------------------------------------------------------------------------------------------
describe('tug of war', () => {
  it.each(TICKS)('on-beat pulls are unchanged and off-beat pulls cost rope and time (dt=%s)', (dt) => {
    const g = start('tugofwar', 2);
    const me = g.pullers.p0;
    const mySide = me.team === 0 ? -1 : 1;

    // Golden pulse: +14 and a full surge, exactly as before.
    stepUntil(g, dt, () => g.getSnapshot().state.goldenWindow === true, 3);
    let rope = g.ropePos;
    g.handleInput('p0', { type: 'pull' });
    expect(g.scores.p0).toBe(14);
    expect((g.ropePos - rope) * mySide).toBeCloseTo(0.18, 6);
    expect(me.surgeHits).toBe(1);

    // Middle of the off-beat: a slip. No points, a little rope handed back, then a stumble.
    stepUntil(g, dt, () => g.pulsePhase > 0.4 && g.pulsePhase < 0.5, 3);
    rope = g.ropePos;
    g.handleInput('p0', { type: 'pull' });
    expect(g.scores.p0).toBe(14);
    expect((g.ropePos - rope) * mySide).toBeCloseTo(-0.03, 6);
    expect(me.slips).toBe(1);
    expect(g.getSnapshot().state.pullers[0].slipping).toBe(true);

    // While stumbling, even a perfectly timed pull does nothing...
    stepFor(g, dt, 0.4);
    expect(g.getSnapshot().state.goldenWindow).toBe(true);
    rope = g.ropePos;
    g.handleInput('p0', { type: 'pull' });
    expect(g.ropePos).toBe(rope);
    expect(g.scores.p0).toBe(14);

    // ...and once the stumble is over the very next beat is available again.
    stepUntil(g, dt, () => me.stumble <= 0, 1);
    stepUntil(g, dt, () => g.getSnapshot().state.goldenWindow === true, 2);
    g.handleInput('p0', { type: 'pull' });
    expect(g.scores.p0).toBe(28);

    // Just outside the gold ring (latency grace) is an ordinary pull, never a slip.
    stepUntil(g, dt, () => g.pulsePhase > 0.7 && g.pulsePhase < 0.76, 3);
    rope = g.ropePos;
    g.handleInput('p0', { type: 'pull' });
    expect(g.scores.p0).toBe(32);
    expect((g.ropePos - rope) * mySide).toBeCloseTo(0.06, 6);
    expect(me.slips).toBe(1);
  });

  it.each(TICKS)('one pull per golden pulse beats blind shaking at any speed (dt=%s)', (dt) => {
    for (const interval of [0.1, 0.15, 0.21, 0.25, 0.3, 0.36, 0.45, 0.6]) {
      for (const reactionDelay of [0, 0.1]) {
        const g = start('tugofwar', 2);
        const heatWins = { shaker: 0, rhythm: 0 };
        let t = 0;
        let nextShake = 0.07;
        let wasGolden = false;
        let lastHud = '';
        const queued: number[] = [];
        while (g.phase !== 'finished') {
          expect(t).toBeLessThan(50);
          const snap = g.getSnapshot();
          if (t >= nextShake) {
            g.handleInput('p0', { type: 'pull' }); // p0 shakes blindly
            nextShake += interval;
          }
          if (snap.state.goldenWindow && !wasGolden) queued.push(t + reactionDelay); // p1 answers each pulse once
          wasGolden = snap.state.goldenWindow;
          while (queued.length > 0 && queued[0] <= t) {
            queued.shift();
            g.handleInput('p1', { type: 'pull' });
          }
          if (snap.hudMessage !== lastHud) {
            lastHud = snap.hudMessage;
            const winner = /LEFT SQUAD WINS/.test(lastHud) ? 0 : /RIGHT SQUAD WINS/.test(lastHud) ? 1 : -1;
            if (winner !== -1) {
              if (g.pullers.p0.team === winner) heatWins.shaker += 1;
              else heatWins.rhythm += 1;
            }
          }
          g.step(dt);
          t += dt;
        }
        const label = `shake every ${interval}s, reaction ${reactionDelay}s`;
        expect(heatWins.rhythm, label).toBeGreaterThanOrEqual(2);
        expect(heatWins.rhythm, label).toBeGreaterThan(heatWins.shaker);
        expect(g.scores.p1, label).toBeGreaterThan(g.scores.p0 * 1.5);
        expect(g.pullers.p1.slips, label).toBe(0);
      }
    }
  });
});

describe('tennis', () => {
  it.each(TICKS)('a whiff locks the racket long enough that a second flail cannot save it (dt=%s)', (dt) => {
    seedRandom(2);
    const g = start('tennis', 2);
    stepUntil(g, dt, () => g.ball.servePause <= 0, 2);
    const receiver = g.ball.targetPlayerId as string;
    const cp = g.courtPlayers[receiver];

    // Far too early: a whiff.
    stepUntil(g, dt, () => g.ball.progress >= 0.3, 3);
    g.handleInput(receiver, { type: 'swing', dir: 0, power: 0.8 });
    expect(cp.lastCallout).toBe('TOO EARLY!');
    expect(cp.swingLock).toBeCloseTo(0.5, 5);
    expect(g.getSnapshot().state.players.find((p: AnyGame) => p.playerId === receiver).swingLock).toBeCloseTo(0.5, 2);

    // 0.3 s later the ball is inside the (generous) hit window, but the racket is still recovering.
    stepFor(g, dt, 0.3);
    expect(g.ball.progress).toBeGreaterThan(0.44);
    expect(g.ball.progress).toBeLessThan(1.1);
    g.handleInput(receiver, { type: 'swing', dir: 0, power: 0.8 });
    expect(cp.returns).toBe(0);
    expect(g.ball.targetPlayerId).toBe(receiver);

    // Once recovered, an honest second attempt still connects inside the same window.
    stepUntil(g, dt, () => cp.swingLock <= 0, 1);
    expect(g.ball.progress).toBeLessThan(1.1);
    g.handleInput(receiver, { type: 'swing', dir: 0, power: 0.8 });
    expect(cp.returns).toBe(1);
    expect(g.ball.targetPlayerId).not.toBe(receiver);
    expect(cp.swingLock).toBeCloseTo(0.2, 5); // a clean hit only needs the short recovery
  });

  it('non-stop shaking keeps the racket tied up', () => {
    const dt = 0.033;
    seedRandom(4);
    const g = start('tennis', 2);
    stepUntil(g, dt, () => g.ball.servePause <= 0, 2);
    const receiver = g.ball.targetPlayerId as string;
    const cp = g.courtPlayers[receiver];
    // Shaking every 0.1 s from before the ball is reachable: it sails past.
    let since = 0.1;
    stepUntil(
      g,
      dt,
      () => g.ball.rally === 1 && g.ball.servePause > 0 && g.teamScores[0] + g.teamScores[1] > 0,
      6,
      () => {
        since += dt;
        if (since >= 0.1) {
          since = 0;
          g.handleInput(receiver, { type: 'swing', dir: 0, power: 0.9 });
        }
        expect(cp.swingLock).toBeLessThanOrEqual(0.9 + 1e-9);
      }
    );
    expect(cp.returns).toBe(0);
    expect(g.teamScores[cp.side === 0 ? 1 : 0]).toBe(1);
    expect(g.getSnapshot().playerStatus[receiver]).toMatch(/Too wild|Team|INCOMING/);
  });

  /** One game of a blind shaker (p0) against a player who swings once per ball, near the sweet spot. */
  function playShakerVsTimer(interval: number, seed: number, dt: number, bothShake = false) {
    const rnd = seedRandom(seed);
    const g = start('tennis', 2);
    let t = 0;
    let nextShake = 0.05 + rnd() * interval;
    let nextShake2 = rnd() * interval;
    let swungAtRally = -1;
    let aim = 0.86;
    let maxRally = 0;
    while (g.phase !== 'finished' && t < 80) {
      const b = g.ball;
      if (t >= nextShake) {
        g.handleInput('p0', { type: 'swing', dir: (rnd() - 0.5) * 1.6, power: 0.6 + rnd() * 0.4 });
        nextShake += interval * (0.7 + rnd() * 0.6);
      }
      if (bothShake) {
        if (t >= nextShake2) {
          g.handleInput('p1', { type: 'swing', dir: (rnd() - 0.5) * 1.6, power: 0.6 + rnd() * 0.4 });
          nextShake2 += interval * (0.7 + rnd() * 0.6);
        }
      } else if (b.servePause <= 0 && b.targetPlayerId === 'p1' && b.progress >= aim && swungAtRally !== b.rally) {
        swungAtRally = b.rally;
        aim = 0.78 + rnd() * 0.16;
        g.handleInput('p1', { type: 'swing', dir: (rnd() - 0.5) * 1.2, power: 0.7 + rnd() * 0.3 });
      }
      maxRally = Math.max(maxRally, b.rally);
      g.step(dt);
      t += dt;
    }
    vi.restoreAllMocks();
    const shakerSide = g.courtPlayers.p0.side as 0 | 1;
    return {
      shakerGames: g.teamScores[shakerSide] as number,
      otherGames: g.teamScores[1 - shakerSide] as number,
      shakerPts: g.scores.p0 as number,
      otherPts: g.scores.p1 as number,
      maxRally,
    };
  }

  it.each(TICKS)('timing beats blind shaking at every shake speed (dt=%s)', (dt) => {
    for (const interval of [0.12, 0.18, 0.25, 0.3, 0.4, 0.5]) {
      let shakerPts = 0;
      let timerPts = 0;
      let shakerGames = 0;
      let timerGames = 0;
      for (const seed of [1, 2, 3, 4]) {
        const r = playShakerVsTimer(interval, seed, dt);
        shakerPts += r.shakerPts;
        timerPts += r.otherPts;
        shakerGames += r.shakerGames;
        timerGames += r.otherGames;
        expect(r.otherPts, `interval ${interval}, seed ${seed}`).toBeGreaterThan(r.shakerPts);
      }
      expect(timerPts, `interval ${interval}`).toBeGreaterThan(shakerPts * 1.3);
      expect(timerGames, `interval ${interval}`).toBeGreaterThan(shakerGames);
    }
  });

  it('two blind shakers no longer rally forever', () => {
    for (const interval of [0.2, 0.3, 0.4]) {
      const r = playShakerVsTimer(interval, 5, 0.033, true);
      expect(r.shakerGames + r.otherGames, `interval ${interval}`).toBeGreaterThan(3);
      expect(r.maxRally, `interval ${interval}`).toBeLessThan(60);
    }
  });

  it('supports Wii Sports serve toss -> rocket power serve and clean 2v2 court rotation for 6 players', () => {
    const dt = 0.033;
    const g = start('tennis', 6);
    const snap0 = g.getSnapshot().state;
    const onCourt = (snap0.players as AnyGame[]).filter((p) => p.onCourt);
    const bench = (snap0.players as AnyGame[]).filter((p) => !p.onCourt);
    expect(onCourt).toHaveLength(4); // clean 2v2 Wii Sports Doubles
    expect(bench).toHaveLength(2);

    const serverId = snap0.ball.serverId as string;
    expect(snap0.ball.servePhase).toBe('toss_wait');
    // Flick up to toss!
    g.handleInput(serverId, { type: 'swing', dir: 0, power: 0.7 });
    expect(g.getSnapshot().state.ball.servePhase).toBe('tossed');

    // Wait for golden peak of toss and smash a Rocket Power Serve!
    stepUntil(g, dt, () => g.getSnapshot().state.ball.tossProgress >= 0.48, 2);
    g.handleInput(serverId, { type: 'swing', dir: 0.4, power: 0.95 });
    const served = g.getSnapshot().state.ball;
    expect(served.servePhase).toBe('rally');
    expect(served.shotType).toBe('power_serve');
    expect(served.speedMph).toBeGreaterThanOrEqual(110);
    const serveImpact = g.getSnapshot().impact!;
    expect(serveImpact.kind).toBe('tennis_smash');
    expect(serveImpact.shakePx).toBeGreaterThanOrEqual(20);
    expect(serveImpact.freezeMs).toBeGreaterThanOrEqual(70);
  });
});
