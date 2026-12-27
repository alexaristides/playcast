import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlayerProfile } from '../../shared/types.js';
import {
  KART_BOOST_PADS,
  KART_HALF_WIDTH,
  KART_LAPS,
  KART_NARROW_HALF_WIDTH,
  KART_POSTS,
  KART_SHARDS,
  KART_TRACK_BOUNDS,
  KART_TRACK_LENGTH,
  KART_TRACK_SAMPLES,
  KART_TRACK_STEP,
  KART_WORLD_H,
  KART_WORLD_W,
  kartGridSlot,
  nearestTrackS,
  trackDelta,
  trackPointAt,
} from '../../shared/kartTrack.js';
import { GAME_MAP } from '../../shared/games.js';
import { ARENA_ASPECT } from '../../server/engine/games/arenaGeometry.js';
import { createGame } from '../../server/engine/GameRegistry.js';
import { kartProject, kartView } from '../../client/src/tv/renderers/kartRenderer.js';

/**
 * Aurora Grand Prix. Every race here drives the real game class the way the server loop does
 * (handleInput + step) and reaches into private state only to set a scene up. "Humans" steer from
 * the public snapshot alone, exactly what a player watching the TV has to go on.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyGame = any;

const TICK = 1 / 30;
const TICKS = [0.05, 0.033];
const RACE_LENGTH = KART_TRACK_LENGTH * KART_LAPS;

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

function start(players: number, botsFrom = Infinity, duration?: number): AnyGame {
  const g: AnyGame = createGame('kart', makePlayers(players, botsFrom), { introDuration: 0, durationOverride: duration });
  g.init();
  g.step(0.001); // intro -> playing
  expect(g.phase).toBe('playing');
  return g;
}

/** Deterministic Math.random for anything involving bots. */
function seedRandom(seed: number): void {
  let s = seed >>> 0;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

interface SeenKart {
  playerId: string;
  x: number;
  y: number;
  a: number;
  st: number;
  v: number;
  lap: number;
  pos: number;
  pct: number;
  turboEnergy: number;
  turbo: boolean;
  pad: boolean;
  finishedRank: number | null;
  fall?: number;
  rx?: number;
  ry?: number;
}

function seen(g: AnyGame, id: string): SeenKart {
  return (g.getSnapshot().state.racers as SeenKart[]).find((r) => r.playerId === id)!;
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * A simple centre-line follower: look at your kart on the TV, aim at a point a little further
 * round the ribbon. `direction` -1 drives the wrong way round.
 */
function followSteer(me: { x: number; y: number; a: number }, direction = 1): number {
  const aim = trackPointAt(nearestTrackS(me.x, me.y) + 90 * direction);
  return Math.max(-1, Math.min(1, wrapAngle(Math.atan2(aim.y - me.y, aim.x - me.x) - me.a) * 3));
}

function driveFollower(g: AnyGame, id: string, opts: { turbo?: boolean } = {}): void {
  const me = seen(g, id);
  if (me.finishedRank !== null || me.fall !== undefined) return;
  g.handleInput(id, { type: 'steer', x: followSteer(me) });
  if (opts.turbo) g.handleInput(id, { type: 'turbo' });
}

/** Puts a kart on the track at distance `s` along the lap, `lateral` to the right, facing `headingOffset` off forward. */
function place(g: AnyGame, id: string, s: number, lateral = 0, headingOffset = 0, dist = s): void {
  const r = g.racers[id];
  const at = trackPointAt(s, lateral);
  r.x = at.x;
  r.y = at.y;
  r.heading = Math.atan2(at.ty, at.tx) + headingOffset;
  r.s = ((s % KART_TRACK_LENGTH) + KART_TRACK_LENGTH) % KART_TRACK_LENGTH;
  r.idx = Math.floor(r.s / KART_TRACK_STEP) % KART_TRACK_SAMPLES.length;
  r.dist = dist;
  r.fallTimer = 0;
  r.steer = 0;
  r.steerNow = 0;
  r.steerReturn = 0;
}

function runRace(g: AnyGame, dt: number, each?: (t: number) => void, maxSec = 100): number {
  let t = 0;
  while (g.phase !== 'finished') {
    if (t > maxSec) throw new Error(`race still running after ${maxSec}s`);
    each?.(t);
    g.step(dt);
    t += dt;
  }
  return t;
}

/** Everything a finished race must satisfy, whoever was driving. */
function expectFullRanking(g: AnyGame, count: number): void {
  const snap = g.getSnapshot();
  const json = JSON.stringify(snap);
  expect(json).not.toContain('NaN');
  expect(json).not.toContain('Infinity');

  const racers = snap.state.racers as SeenKart[];
  expect(racers.length).toBe(count);
  expect(racers.map((r) => r.pos).sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i + 1));

  const results = g.getResults();
  expect(results.entries.length).toBe(count);
  // No ties: every kart has its own place and its own score, and nobody is left on zero.
  expect(results.entries.map((e: AnyGame) => e.rank)).toEqual(Array.from({ length: count }, (_, i) => i + 1));
  const scores = results.entries.map((e: AnyGame) => e.score) as number[];
  for (let i = 0; i < scores.length; i++) {
    expect(Number.isInteger(scores[i])).toBe(true);
    expect(scores[i]).toBeGreaterThan(0);
    if (i > 0) expect(scores[i]).toBeLessThan(scores[i - 1]);
  }
  // The results table is the race order shown on the TV.
  for (const entry of results.entries) {
    expect(racers.find((r) => r.playerId === entry.playerId)!.pos).toBe(entry.rank);
    expect(entry.statText.length).toBeGreaterThan(2);
  }
  // Anyone who finished out-scores anyone who did not.
  const finishers = racers.filter((r) => r.finishedRank !== null);
  const others = racers.filter((r) => r.finishedRank === null);
  for (const f of finishers) {
    expect(snap.scores[f.playerId]).toBeGreaterThanOrEqual(100);
    for (const o of others) expect(snap.scores[f.playerId]).toBeGreaterThan(snap.scores[o.playerId]);
  }
}

// ---------------------------------------------------------------------------------------------
// The circuit
// ---------------------------------------------------------------------------------------------
describe('kart: the circuit', () => {
  const n = KART_TRACK_SAMPLES.length;

  it('is one closed, evenly sampled loop', () => {
    expect(n).toBeGreaterThan(300);
    expect(KART_TRACK_LENGTH).toBeCloseTo(n * KART_TRACK_STEP, 6);
    let turned = 0;
    for (let i = 0; i < n; i++) {
      const a = KART_TRACK_SAMPLES[i];
      const b = KART_TRACK_SAMPLES[(i + 1) % n]; // includes the last sample back to the first: it is closed
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(KART_TRACK_STEP * 0.9);
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(KART_TRACK_STEP * 1.1);
      expect(Math.hypot(a.tx, a.ty)).toBeCloseTo(1, 6);
      const bend = Math.atan2(a.tx * b.ty - a.ty * b.tx, a.tx * b.tx + a.ty * b.ty);
      expect(Math.abs(bend)).toBeLessThan(0.15); // no kinks
      turned += bend;
    }
    // Exactly one full turn: a simple loop, not a figure of eight.
    expect(Math.abs(turned)).toBeCloseTo(Math.PI * 2, 3);
    // Distance helpers agree with the samples.
    expect(trackPointAt(0).x).toBeCloseTo(KART_TRACK_SAMPLES[0].x, 6);
    expect(trackPointAt(KART_TRACK_LENGTH).x).toBeCloseTo(KART_TRACK_SAMPLES[0].x, 6);
    expect(trackPointAt(-KART_TRACK_STEP).y).toBeCloseTo(KART_TRACK_SAMPLES[n - 1].y, 6);
    expect(trackDelta(KART_TRACK_LENGTH - 10, 15)).toBeCloseTo(25, 6);
    expect(trackDelta(15, KART_TRACK_LENGTH - 10)).toBeCloseTo(-25, 6);
  });

  it('fits the 16:9 arena, ribbon edges, posts and all', () => {
    expect(KART_WORLD_W / KART_WORLD_H).toBeCloseTo(ARENA_ASPECT, 6);
    for (const p of KART_TRACK_SAMPLES) {
      for (const side of [-1, 1]) {
        const x = p.x - p.ty * p.hw * side;
        const y = p.y + p.tx * p.hw * side;
        expect(x).toBeGreaterThan(20);
        expect(x).toBeLessThan(KART_WORLD_W - 20);
        expect(y).toBeGreaterThan(20);
        expect(y).toBeLessThan(KART_WORLD_H - 20);
      }
    }
    expect(KART_TRACK_BOUNDS.minX).toBeGreaterThanOrEqual(0);
    expect(KART_TRACK_BOUNDS.minY).toBeGreaterThanOrEqual(0);
    expect(KART_TRACK_BOUNDS.maxX).toBeLessThanOrEqual(KART_WORLD_W);
    expect(KART_TRACK_BOUNDS.maxY).toBeLessThanOrEqual(KART_WORLD_H);
    expect(KART_POSTS.length).toBeGreaterThan(10);
    for (const post of KART_POSTS) {
      expect(post.x).toBeGreaterThanOrEqual(KART_TRACK_BOUNDS.minX);
      expect(post.x).toBeLessThanOrEqual(KART_TRACK_BOUNDS.maxX);
      expect(post.y).toBeGreaterThanOrEqual(KART_TRACK_BOUNDS.minY);
      expect(post.y).toBeLessThanOrEqual(KART_TRACK_BOUNDS.maxY);
    }
  });

  it('has sweeping bends, one tight hairpin and one narrow stretch, and never touches itself', () => {
    const radius = (i: number) => 1 / Math.max(1e-9, Math.abs(KART_TRACK_SAMPLES[i].k));
    // The tightest corner is a real hairpin, yet wide enough that the inside edge does not fold over.
    let tightest = 0;
    for (let i = 0; i < n; i++) if (radius(i) < radius(tightest)) tightest = i;
    expect(radius(tightest)).toBeLessThan(100);
    expect(radius(tightest)).toBeGreaterThan(KART_HALF_WIDTH + 20);
    // It is ONE hairpin: every sample tighter than 100 belongs to the same short stretch of track.
    const tight = KART_TRACK_SAMPLES.map((_, i) => i).filter((i) => radius(i) < 100);
    for (const i of tight) expect(Math.abs(trackDelta(tightest * KART_TRACK_STEP, i * KART_TRACK_STEP))).toBeLessThan(260);
    // Plenty of long, gentle bends as well.
    const sweeping = KART_TRACK_SAMPLES.filter((_, i) => radius(i) > 200 && radius(i) < 600).length;
    expect(sweeping * KART_TRACK_STEP).toBeGreaterThan(1200);

    // One narrow stretch, tapering in and out.
    const widths = KART_TRACK_SAMPLES.map((p) => p.hw);
    expect(Math.max(...widths)).toBeCloseTo(KART_HALF_WIDTH, 6);
    expect(Math.min(...widths)).toBeCloseTo(KART_NARROW_HALF_WIDTH, 6);
    const narrow = widths.map((hw, i) => (hw < KART_HALF_WIDTH - 0.01 ? i : -1)).filter((i) => i >= 0);
    expect(narrow.length * KART_TRACK_STEP).toBeGreaterThan(250);
    expect(narrow.length * KART_TRACK_STEP).toBeLessThan(700);
    expect(narrow[narrow.length - 1] - narrow[0]).toBe(narrow.length - 1); // contiguous
    for (let i = 0; i < n; i++) expect(Math.abs(widths[(i + 1) % n] - widths[i])).toBeLessThan(2.5);

    // Parts of the circuit that are far apart along the lap are far apart on screen too: there is
    // always clear sky between them (so there is nothing to "cut across" onto).
    let minGap = Infinity;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (Math.min(j - i, n - (j - i)) * KART_TRACK_STEP < 330) continue;
        const a = KART_TRACK_SAMPLES[i];
        const b = KART_TRACK_SAMPLES[j];
        minGap = Math.min(minGap, Math.hypot(a.x - b.x, a.y - b.y) - a.hw - b.hw);
      }
    }
    expect(minGap).toBeGreaterThan(60);
  });

  it('puts the grid, the boost pads and the star shards on the ribbon', () => {
    for (let i = 0; i < 8; i++) {
      const slot = kartGridSlot(i);
      expect(slot.s).toBeLessThan(0); // behind the line
      expect(slot.s).toBeGreaterThan(-220);
      expect(Math.abs(slot.lat)).toBeLessThan(trackPointAt(slot.s).hw - 20);
    }
    // No two karts start on top of each other.
    for (let i = 0; i < 8; i++) {
      for (let j = i + 1; j < 8; j++) {
        const a = trackPointAt(kartGridSlot(i).s, kartGridSlot(i).lat);
        const b = trackPointAt(kartGridSlot(j).s, kartGridSlot(j).lat);
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(30);
      }
    }
    expect(KART_BOOST_PADS.length).toBeGreaterThanOrEqual(2);
    for (const pad of KART_BOOST_PADS) {
      for (const ds of [-pad.halfLen, 0, pad.halfLen]) {
        expect(Math.abs(pad.lat) + pad.halfWid).toBeLessThan(trackPointAt(pad.s + ds).hw);
      }
    }
    expect(KART_SHARDS.length).toBeGreaterThanOrEqual(10);
    for (const shard of KART_SHARDS) {
      expect(Math.abs(shard.lat)).toBeLessThan(trackPointAt(shard.s).hw - 6);
      const at = trackPointAt(shard.s, shard.lat);
      expect(Math.hypot(at.x - shard.x, at.y - shard.y)).toBeLessThan(1e-6);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Whole races
// ---------------------------------------------------------------------------------------------
describe('kart: whole races', () => {
  it('is a 2–8 player motion game with a 3-lap clock', () => {
    const def = GAME_MAP.kart;
    expect(def.title).toBe('Aurora Grand Prix');
    expect(def.category).toBe('holiday');
    expect(def.minPlayers).toBe(2);
    expect(def.maxPlayers).toBe(8);
    expect(def.controllerLayout).toBe('steer');
    expect(def.supportsMotion).toBe(true);
    expect(def.durationSec).toBeGreaterThanOrEqual(85);
    expect(def.durationSec).toBeLessThanOrEqual(110);
  });

  it.each([1, 2, 3, 4, 5])('bots only: all 8 finish 3 laps comfortably inside the clock (seed %i)', (seed) => {
    seedRandom(seed);
    const g = start(8, 0);
    const t = runRace(g, TICK);
    expect(t).toBeLessThan(GAME_MAP.kart.durationSec - 12);
    const racers = Object.values(g.racers) as AnyGame[];
    expect(racers.map((r) => r.finishedRank).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (const r of racers) expect(r.dist).toBeCloseTo(RACE_LENGTH, 6);
    expectFullRanking(g, 8);
    // 1st 500, 2nd 420, 3rd 360, then steps down; everyone who finishes gets at least 100.
    const byRank = [...racers].sort((a, b) => a.finishedRank - b.finishedRank).map((r) => g.scores[r.playerId]);
    expect(byRank.slice(0, 3)).toEqual([500, 420, 360]);
    expect(Math.min(...byRank)).toBeGreaterThanOrEqual(100);
  });

  it.each([
    [2, 1],
    [2, 2],
    [4, 2],
    [8, 2],
    [8, 8],
  ])('%i players (%i of them human) race to a full ranking', (count, humans) => {
    seedRandom(count * 10 + humans);
    const g = start(count, humans);
    const t = runRace(g, TICK, () => {
      // Humans of mixed ability: the first drives well and boosts, the rest just follow the road.
      for (let i = 0; i < humans; i++) driveFollower(g, `p${i}`, { turbo: i === 0 });
    });
    expect(t).toBeLessThan(GAME_MAP.kart.durationSec + 0.2);
    // Every human made it home (that is what ended the race), in a sensible time.
    for (let i = 0; i < humans; i++) {
      expect(g.racers[`p${i}`].finishedRank).not.toBeNull();
      expect(g.racers[`p${i}`].finishTime).toBeGreaterThan(35);
      expect(g.racers[`p${i}`].finishTime).toBeLessThan(80);
    }
    expectFullRanking(g, count);
  });

  it.each([1, 2, 3, 4, 5])('a careful human who uses turbo beats every bot (seed %i)', (seed) => {
    seedRandom(seed);
    const g = start(8, 1);
    runRace(g, TICK, () => driveFollower(g, 'p0', { turbo: true }));
    expect(g.racers.p0.finishedRank).toBe(1);
    expect(g.racers.p0.falls).toBe(0);
    expect(g.scores.p0).toBe(500);
  });

  it.each(TICKS)('a centre-line follower completes exactly 3 laps and is marked finished (dt=%s)', (dt) => {
    const g = start(2); // p1 never touches the phone, so the race runs on after p0 is home
    const lapsSeen: number[] = [];
    let finishedAt = -1;
    let t = 0;
    while (g.phase !== 'finished' && t < 100) {
      driveFollower(g, 'p0');
      g.step(dt);
      t += dt;
      const me = seen(g, 'p0');
      if (lapsSeen[lapsSeen.length - 1] !== me.lap) lapsSeen.push(me.lap);
      expect(me.lap).toBeGreaterThanOrEqual(1);
      expect(me.lap).toBeLessThanOrEqual(KART_LAPS);
      expect(me.pct).toBeLessThanOrEqual(100);
      if (finishedAt < 0 && me.finishedRank !== null) finishedAt = t;
      if (finishedAt >= 0) {
        // Once home it stays home: parked on the ribbon, still 1st, no fourth lap.
        expect(me.finishedRank).toBe(1);
        expect(me.fall).toBeUndefined();
        expect(g.racers.p0.dist).toBeCloseTo(RACE_LENGTH, 6);
        const at = nearestTrackS(me.x, me.y);
        const centre = trackPointAt(at);
        expect(Math.hypot(centre.x - me.x, centre.y - me.y)).toBeLessThan(centre.hw);
      }
    }
    expect(lapsSeen).toEqual([1, 2, 3]);
    expect(g.racers.p0.lapsDone).toBe(KART_LAPS);
    expect(g.racers.p0.falls).toBe(0);
    // About 20 s a lap at cruising speed.
    expect(finishedAt).toBeGreaterThan(50);
    expect(finishedAt).toBeLessThan(72);
    expect(g.scores.p0).toBe(500);
    // The kart nobody steered is still ranked, behind the finisher, with a score of its own.
    expect(g.phase).toBe('finished');
    expect(g.racers.p1.finishedRank).toBeNull();
    expectFullRanking(g, 2);
  });

  it('20 Hz and 30 Hz servers run the same race', () => {
    const times = TICKS.map((dt) => {
      const g = start(2);
      let t = 0;
      while (g.racers.p0.finishedRank === null && t < 100) {
        driveFollower(g, 'p0');
        g.step(dt);
        t += dt;
      }
      return t;
    });
    expect(Math.abs(times[0] - times[1])).toBeLessThan(1.5);
  });

  it.each([
    [2, 3],
    [4, 3],
    [8, 3],
    [8, 4],
  ])('with %i players and a %i second clock the game still ends with a full ranking', (count, seconds) => {
    seedRandom(count + seconds);
    const g = start(count, 2, seconds);
    const t = runRace(g, TICK, () => driveFollower(g, 'p0'));
    expect(t).toBeGreaterThan(seconds - 0.1);
    expect(t).toBeLessThan(seconds + 0.2);
    for (const r of Object.values(g.racers) as AnyGame[]) expect(r.finishedRank).toBeNull();
    expectFullRanking(g, count);
  });

  it('a game cut off before it even starts still ranks everyone', () => {
    const g: AnyGame = createGame('kart', makePlayers(5, 2), { introDuration: 0, durationOverride: 0.5 });
    g.init();
    g.forceFinish();
    expect(g.phase).toBe('finished');
    expectFullRanking(g, 5);
  });
});

// ---------------------------------------------------------------------------------------------
// Laps and progress
// ---------------------------------------------------------------------------------------------
describe('kart: laps cannot be faked', () => {
  it('driving backwards over the start line never counts a lap', () => {
    const g = start(2);
    // Just past the line, turned right round.
    place(g, 'p0', 60, 0, Math.PI);
    let minDist = Infinity;
    for (let t = 0; t < 4; t += TICK) {
      g.handleInput('p0', { type: 'steer', x: followSteer(seen(g, 'p0'), -1) });
      g.step(TICK);
      minDist = Math.min(minDist, g.racers.p0.dist);
      expect(g.racers.p0.lapsDone).toBe(0);
      expect(seen(g, 'p0').lap).toBe(1);
    }
    // It really did cross the line the wrong way, a long way.
    expect(g.racers.p0.falls).toBe(0);
    expect(minDist).toBeLessThan(-300);
    expect(seen(g, 'p0').pct).toBe(0);

    // Turn it round where it stands and drive forwards over the line again: still lap 1.
    place(g, 'p0', g.racers.p0.s, 0, 0, g.racers.p0.dist);
    for (let t = 0; t < 4; t += TICK) {
      driveFollower(g, 'p0');
      g.step(TICK);
      expect(g.racers.p0.lapsDone).toBe(0);
      expect(seen(g, 'p0').lap).toBe(1);
    }
    expect(g.racers.p0.dist).toBeGreaterThan(100); // over the line forwards...
    expect(g.racers.p0.dist).toBeLessThan(KART_TRACK_LENGTH); // ...having only made up the lost ground
    expect(g.racers.p0.finishedRank).toBeNull();
  });

  it('a whole lap the wrong way round is worth nothing, and has to be driven back', () => {
    const g = start(2, Infinity, 200);
    place(g, 'p0', KART_TRACK_LENGTH - 40, 0, Math.PI, -40);
    for (let t = 0; t < 30 && g.racers.p0.dist > -KART_TRACK_LENGTH - 100; t += TICK) {
      g.handleInput('p0', { type: 'steer', x: followSteer(seen(g, 'p0'), -1) });
      g.step(TICK);
      expect(g.racers.p0.lapsDone).toBe(0);
    }
    expect(g.racers.p0.dist).toBeLessThan(-KART_TRACK_LENGTH);
    expect(seen(g, 'p0').lap).toBe(1);
    expect(g.scores.p0).toBe(0);
    expect(seen(g, 'p0').pos).toBe(2); // behind the kart that has not even left the grid area
  });

  it('sitting on the line, or shuffling back and forth across it, never counts a lap', () => {
    const g = start(2);
    for (let i = 0; i < 400; i++) {
      // Pinned to the line: nudged a few units either side of it every tick, going nowhere.
      const r = g.racers.p0;
      const at = trackPointAt(i % 2 === 0 ? 6 : -6);
      r.x = at.x;
      r.y = at.y;
      r.heading = Math.atan2(at.ty, at.tx);
      r.speed = 0;
      g.step(TICK);
      expect(r.lapsDone).toBe(0);
      expect(Math.abs(r.dist)).toBeLessThan(40);
      expect(seen(g, 'p0').lap).toBe(1);
      expect(r.finishedRank).toBeNull();
    }
  });

  it('cutting across the sky to another part of the circuit is a fall, not a shortcut', () => {
    const g = start(2);
    // Driving along the start straight...
    place(g, 'p0', 200);
    g.racers.p0.speed = 200;
    g.step(TICK);
    const before = g.racers.p0.dist;
    // ...and suddenly sitting on the far side of the circuit, 60% of a lap further on.
    const far = trackPointAt(KART_TRACK_LENGTH * 0.6);
    g.racers.p0.x = far.x;
    g.racers.p0.y = far.y;
    g.step(TICK);
    expect(g.racers.p0.fallTimer).toBeGreaterThan(0);
    for (let t = 0; t < 1.6; t += TICK) g.step(TICK);
    expect(g.racers.p0.fallTimer).toBe(0);
    expect(g.racers.p0.dist).toBeLessThan(before + 30);
    expect(g.racers.p0.lapsDone).toBe(0);

    // Same across the hairpin: from the way in, straight over the gap towards the way out.
    const down = nearestTrackS(927, 360);
    place(g, 'p0', down, 0, Math.PI / 2); // facing its own right: at the other leg
    g.racers.p0.speed = 200;
    const distBefore = g.racers.p0.dist;
    for (let t = 0; t < 1 && g.racers.p0.fallTimer <= 0; t += TICK) g.step(TICK);
    expect(g.racers.p0.fallTimer).toBeGreaterThan(0); // it fell into the gap...
    for (let t = 0; t < 2 && g.racers.p0.fallTimer > 0; t += TICK) g.step(TICK);
    expect(g.racers.p0.fallTimer).toBe(0);
    // ...and was put back on the leg it left, a little behind where it started: nothing gained.
    expect(g.racers.p0.dist).toBeLessThan(distBefore);
    expect(g.racers.p0.dist).toBeGreaterThan(distBefore - 120);
    expect(g.racers.p0.x).toBeGreaterThan(880);
  });

  it('race positions follow laps + distance, and are always 1..N', () => {
    seedRandom(9);
    const g = start(6, 1);
    for (let t = 0; t < 30; t += TICK) {
      driveFollower(g, 'p0');
      g.step(TICK);
      const racers = Object.values(g.racers) as AnyGame[];
      const order = [...racers].sort((a, b) => a.position - b.position);
      expect(order.map((r) => r.position)).toEqual([1, 2, 3, 4, 5, 6]);
      for (let i = 1; i < order.length; i++) expect(order[i].dist).toBeLessThanOrEqual(order[i - 1].dist);
    }
    // A kart a lap up is ahead of one that is merely further round the current lap.
    place(g, 'p0', 100, 0, 0, KART_TRACK_LENGTH + 100);
    place(g, 'p1', 3000, 0, 0, 3000);
    g.step(TICK);
    expect(g.racers.p0.position).toBeLessThan(g.racers.p1.position);
    expect(seen(g, 'p0').lap).toBe(2);
    expect(seen(g, 'p1').lap).toBe(1);
  });
});

// ---------------------------------------------------------------------------------------------
// Driving
// ---------------------------------------------------------------------------------------------
describe('kart: driving', () => {
  it('karts accelerate by themselves from the grid', () => {
    const g = start(2);
    expect(g.racers.p0.speed).toBeLessThan(5);
    const from = g.racers.p0.dist;
    for (let t = 0; t < 1.5; t += TICK) g.step(TICK);
    expect(g.racers.p0.speed).toBeGreaterThan(180);
    expect(g.racers.p0.dist).toBeGreaterThan(from + 150);
  });

  it.each([0, 1300, 2600, 3300])('steering turns the kart to ITS OWN left and right (at %i along the lap)', (s) => {
    for (const steer of [-1, 1]) {
      const g = start(2);
      place(g, 'p0', s);
      g.racers.p0.speed = 150;
      const r = g.racers.p0;
      const heading0 = r.heading;
      const x0 = r.x;
      const y0 = r.y;
      for (let t = 0; t < 0.3; t += TICK) {
        g.handleInput('p0', { type: 'steer', x: steer });
        g.step(TICK);
      }
      const turned = wrapAngle(r.heading - heading0);
      // Screen y points down, so the driver's right is a clockwise (positive) turn.
      expect(Math.sign(turned)).toBe(steer);
      expect(Math.abs(turned)).toBeGreaterThan(0.3);
      // And the kart has moved to that side of where it was heading: right = (-sin, cos).
      const sideways = (r.x - x0) * -Math.sin(heading0) + (r.y - y0) * Math.cos(heading0);
      expect(Math.sign(sideways)).toBe(steer);
      expect(r.fallTimer).toBe(0);
    }
  });

  it('the kart on the TV follows the phone live: steer shows up in the state within a few frames', () => {
    const g = start(2);
    place(g, 'p0', 100);
    expect(seen(g, 'p0').st).toBe(0);
    g.handleInput('p0', { type: 'steer', x: -1 });
    g.step(TICK);
    expect(seen(g, 'p0').st).toBeLessThan(-0.3); // already visible on the very next snapshot
    for (let i = 0; i < 4; i++) g.step(TICK);
    expect(seen(g, 'p0').st).toBeLessThan(-0.85);
    // Half tilt is half lock, and letting go straightens up just as fast.
    g.handleInput('p0', { type: 'steer', x: 0.5 });
    for (let i = 0; i < 12; i++) g.step(TICK);
    expect(seen(g, 'p0').st).toBeCloseTo(0.5, 1);
    g.handleInput('p0', { type: 'move', x: 0 });
    for (let i = 0; i < 6; i++) g.step(TICK);
    expect(Math.abs(seen(g, 'p0').st)).toBeLessThan(0.1);
    // Junk from a broken phone is ignored rather than steering the kart into the sky.
    g.handleInput('p0', { type: 'steer', x: Number.NaN });
    g.handleInput('p0', { type: 'steer', x: 99 });
    expect(g.racers.p0.steer).toBe(1);
    g.handleInput('p0', { type: 'steer' });
    expect(g.racers.p0.steer).toBe(0);
  });

  it('hard steering scrubs a little speed', () => {
    const g = start(2);
    place(g, 'p0', 20);
    g.racers.p0.speed = 200;
    for (let t = 0; t < 1; t += TICK) g.step(TICK);
    const straight = g.racers.p0.speed;
    expect(straight).toBeGreaterThan(195);
    // Full lock (re-centred every tick so it never leaves the ribbon).
    for (let t = 0; t < 1; t += TICK) {
      place(g, 'p0', 20);
      g.racers.p0.steer = 1;
      g.racers.p0.steerNow = 1;
      g.step(TICK);
    }
    expect(g.racers.p0.speed).toBeLessThan(straight * 0.9);
    expect(g.racers.p0.speed).toBeGreaterThan(straight * 0.7);
  });

  it('what you see is what you fall off: inside the drawn edge is safe, outside it falls', () => {
    for (const s of [150, 1200, 2100, 2750, 3400]) {
      for (const side of [-1, 1]) {
        const hw = trackPointAt(s).hw;
        const safe = start(2);
        place(safe, 'p0', s, side * (hw - 3));
        safe.step(0.001);
        expect(safe.racers.p0.fallTimer).toBe(0);

        const over = start(2);
        place(over, 'p0', s, side * (hw + 3));
        over.step(0.001);
        expect(over.racers.p0.fallTimer).toBeGreaterThan(0);
      }
    }
  });

  it('leaving the ribbon is a fall of about 1.3 s, then the kart is set back on the centre line', () => {
    const g = start(2);
    place(g, 'p0', 300, 0, -Math.PI / 2); // on the start straight, pointing straight off the left edge
    g.racers.p0.speed = 200;
    const distBefore = g.racers.p0.dist;

    let t = 0;
    while (g.racers.p0.fallTimer <= 0 && t < 2) {
      g.step(TICK);
      t += TICK;
    }
    expect(t).toBeLessThan(0.6);
    expect(g.racers.p0.falls).toBe(1);
    const falling = seen(g, 'p0');
    expect(falling.fall).toBeGreaterThanOrEqual(0);
    expect(falling.fall).toBeLessThan(0.2);
    // The TV is told where the balloon is taking the kart: a point on the centre line.
    const target = trackPointAt(nearestTrackS(falling.rx!, falling.ry!));
    expect(Math.hypot(target.x - falling.rx!, target.y - falling.ry!)).toBeLessThan(1);

    // No steering or turbo while it is in the air.
    g.racers.p0.turboEnergy = 100;
    g.handleInput('p0', { type: 'turbo' });
    expect(g.racers.p0.turboTimer).toBe(0);
    expect(g.racers.p0.turboEnergy).toBe(100);

    let out = 0;
    let lastFall = -1;
    while (g.racers.p0.fallTimer > 0 && out < 3) {
      const f = seen(g, 'p0').fall!;
      expect(f).toBeGreaterThanOrEqual(lastFall); // the fall animation only ever runs forwards
      lastFall = f;
      g.step(TICK);
      out += TICK;
    }
    expect(out).toBeGreaterThan(1.2);
    expect(out).toBeLessThan(1.5);

    // Back on the ribbon: on the centre line, slow, facing forward, having lost a little ground.
    const r = g.racers.p0;
    const back = seen(g, 'p0');
    expect(back.fall).toBeUndefined();
    const centre = trackPointAt(r.s);
    expect(Math.hypot(centre.x - r.x, centre.y - r.y)).toBeLessThan(6);
    expect(Math.abs(wrapAngle(r.heading - Math.atan2(centre.ty, centre.tx)))).toBeLessThan(0.05);
    expect(r.speed).toBeLessThan(110);
    expect(r.dist).toBeLessThan(distBefore + 40);
    expect(r.dist).toBeGreaterThan(distBefore - 80);
  });

  it('never respawns a kart straight into another fall, anywhere on the circuit', () => {
    const g = start(2, Infinity, 5000);
    for (let s = 20; s < KART_TRACK_LENGTH; s += 97) {
      for (const side of [-1, 1]) {
        for (const held of [0, side, -side]) {
          // Off the edge at s, with the player holding `held` on the stick the whole time.
          place(g, 'p0', s, side * (trackPointAt(s).hw + 4), side * 0.5);
          g.racers.p0.speed = 200;
          g.racers.p0.steer = held;
          g.step(TICK);
          expect(g.racers.p0.fallTimer).toBeGreaterThan(0);
          for (let t = 0; t < 2 && g.racers.p0.fallTimer > 0; t += TICK) g.step(TICK);
          expect(g.racers.p0.fallTimer).toBe(0);
          const falls = g.racers.p0.falls;
          for (let t = 0; t < 0.6; t += TICK) g.step(TICK);
          expect(g.racers.p0.falls).toBe(falls);
        }
      }
    }
  });

  it('turbo needs a charged meter, drains it, and makes the kart faster', () => {
    const g = start(2);
    const r = g.racers.p0;
    const keepOnStraight = () => {
      if (r.s > 250) place(g, 'p0', 50, 0, 0, r.dist); // stay on the start straight, short of its boost pad
    };
    const cost = g.getSnapshot().state.turboCost as number;
    expect(cost).toBeGreaterThan(20);

    // Not enough charge: nothing happens.
    place(g, 'p0', 50);
    r.speed = 200;
    r.turboEnergy = cost - 5;
    g.handleInput('p0', { type: 'turbo' });
    g.step(TICK);
    expect(seen(g, 'p0').turbo).toBe(false);
    expect(r.turboEnergy).toBeGreaterThanOrEqual(cost - 5);
    expect(r.speed).toBeLessThan(215);

    // Charged: it fires, the meter drops by the cost, the kart surges.
    r.turboEnergy = 100;
    g.handleInput('p0', { type: 'turbo' });
    expect(r.turboEnergy).toBeCloseTo(100 - cost, 6);
    g.step(TICK);
    expect(seen(g, 'p0').turbo).toBe(true);
    expect(seen(g, 'p0').turboEnergy).toBeLessThan(100 - cost + 2);
    // Mashing the button while it burns does not waste the rest of the meter.
    g.handleInput('p0', { type: 'turbo' });
    g.handleInput('p0', { type: 'action' });
    expect(r.turboEnergy).toBeGreaterThan(100 - cost - 0.01);
    for (let t = 0; t < 0.8; t += TICK) {
      keepOnStraight();
      g.step(TICK);
    }
    expect(r.speed).toBeGreaterThan(270);

    // It burns out, and the kart settles back to cruising speed.
    for (let t = 0; t < 2.5; t += TICK) {
      keepOnStraight();
      g.step(TICK);
    }
    expect(seen(g, 'p0').turbo).toBe(false);
    expect(r.speed).toBeLessThan(215);

    // Spend what is left, then the tank is empty again.
    r.turboEnergy = cost;
    g.handleInput('p0', { type: 'turbo' });
    expect(r.turboTimer).toBeGreaterThan(0);
    expect(r.turboEnergy).toBeLessThan(1);
    r.turboTimer = 0;
    g.handleInput('p0', { type: 'turbo' });
    expect(r.turboTimer).toBe(0);
  });

  it('star shards fill the turbo meter and come back a moment later', () => {
    const g = start(2);
    const shard = KART_SHARDS[0];
    const cost = g.getSnapshot().state.turboCost as number;
    expect((g.getSnapshot().state.shards as string).length).toBe(KART_SHARDS.length);
    expect(g.getSnapshot().state.shards).toBe('1'.repeat(KART_SHARDS.length));

    place(g, 'p0', shard.s - 60, shard.lat);
    g.racers.p0.speed = 200;
    g.racers.p0.turboEnergy = 0;
    for (let t = 0; t < 0.6; t += TICK) g.step(TICK);
    expect(g.racers.p0.shards).toBe(1);
    expect(g.racers.p0.turboEnergy).toBeGreaterThan(10);
    expect(g.racers.p0.turboEnergy).toBeLessThan(cost); // one shard alone is not a whole turbo
    expect((g.getSnapshot().state.shards as string)[0]).toBe('0');

    // Gone for the next kart through...
    place(g, 'p1', shard.s - 30, shard.lat);
    g.racers.p1.speed = 200;
    g.racers.p1.turboEnergy = 0;
    for (let t = 0; t < 0.4; t += TICK) g.step(TICK);
    expect(g.racers.p1.shards).toBe(0);
    // ...and back a few seconds later.
    for (let t = 0; t < 3; t += TICK) {
      place(g, 'p0', 2000, 0, 0, g.racers.p0.dist);
      place(g, 'p1', 2000, 0, 0, g.racers.p1.dist);
      g.step(TICK);
    }
    expect((g.getSnapshot().state.shards as string)[0]).toBe('1');
  });

  it('a boost pad gives a short burst of speed, once per pass', () => {
    const g = start(2);
    const pad = KART_BOOST_PADS[0];
    place(g, 'p0', pad.s - 80, pad.lat);
    g.racers.p0.speed = 200;
    let top = 0;
    let boostedFor = 0;
    for (let t = 0; t < 2.2; t += TICK) {
      g.handleInput('p0', { type: 'steer', x: followSteer(seen(g, 'p0')) });
      g.step(TICK);
      top = Math.max(top, g.racers.p0.speed);
      if (seen(g, 'p0').pad) boostedFor += TICK;
    }
    expect(top).toBeGreaterThan(250);
    expect(boostedFor).toBeGreaterThan(0.5);
    expect(boostedFor).toBeLessThan(1.2);
    expect(g.racers.p0.speed).toBeLessThan(230); // and it wears off

    // Missing the pad (other side of the road) gives nothing.
    const h = start(2);
    place(h, 'p0', pad.s - 80, pad.lat > 0 ? -40 : 40);
    h.racers.p0.speed = 200;
    for (let t = 0; t < 0.8; t += TICK) h.step(TICK);
    expect(h.racers.p0.speed).toBeLessThan(215);
  });
});

// ---------------------------------------------------------------------------------------------
// Finishing
// ---------------------------------------------------------------------------------------------
describe('kart: finishing', () => {
  it('places and points go in the order karts cross the line, even inside one tick', () => {
    const g = start(4, Infinity, 200);
    const line = RACE_LENGTH;
    // p2 leads p0 by a nose; both cross during the same tick. p1 follows a second later.
    place(g, 'p0', KART_TRACK_LENGTH - 3, -20, 0, line - 3);
    place(g, 'p2', KART_TRACK_LENGTH - 1, 20, 0, line - 1);
    place(g, 'p1', KART_TRACK_LENGTH - 200, 0, 0, line - 200);
    for (const id of ['p0', 'p1', 'p2']) g.racers[id].speed = 200;
    g.step(0.05);
    expect(g.racers.p2.finishedRank).toBe(1);
    expect(g.racers.p0.finishedRank).toBe(2);
    expect(g.scores.p2).toBe(500);
    expect(g.scores.p0).toBe(420);
    for (let t = 0; t < 1.5 && g.racers.p1.finishedRank === null; t += TICK) g.step(TICK);
    expect(g.racers.p1.finishedRank).toBe(3);
    expect(g.scores.p1).toBe(360);
    // p3 is still out there, so the race goes on.
    expect(g.phase).toBe('playing');
    expect(seen(g, 'p3').pos).toBe(4);
    // A finished kart ignores the phone and cannot fall.
    g.handleInput('p2', { type: 'steer', x: 1 });
    g.handleInput('p2', { type: 'turbo' });
    for (let t = 0; t < 3; t += TICK) g.step(TICK);
    expect(g.racers.p2.fallTimer).toBe(0);
    expect(g.racers.p2.speed).toBe(0);
    expect(seen(g, 'p2').turbo).toBe(false);
  });

  it('ends shortly after the last connected human is home, without waiting for bots or dropped phones', () => {
    seedRandom(4);
    const g = start(5, 2, 200); // p0, p1 human; p2..p4 bots
    for (let t = 0; t < 3; t += TICK) g.step(TICK);
    g.updatePlayerConnection('p1', false); // p1's phone has gone
    place(g, 'p0', KART_TRACK_LENGTH - 30, 0, 0, RACE_LENGTH - 30);
    g.racers.p0.speed = 200;
    let t = 0;
    while (g.phase !== 'finished' && t < 10) {
      g.step(TICK);
      t += TICK;
    }
    expect(g.phase).toBe('finished');
    expect(t).toBeGreaterThan(1); // a beat to enjoy the finish...
    expect(t).toBeLessThan(2); // ...but no waiting around
    expect(g.racers.p0.finishedRank).toBe(1);
    expectFullRanking(g, 5);
    // Unfinished karts get a small credit for how far they got, in race order.
    const rest = (Object.values(g.racers) as AnyGame[]).filter((r) => r.finishedRank === null);
    expect(rest.length).toBe(4);
    for (const r of rest) {
      expect(g.scores[r.playerId]).toBeGreaterThan(0);
      expect(g.scores[r.playerId]).toBeLessThan(180);
    }
  });

  it('with the humans still racing, bots that finish do not end it', () => {
    seedRandom(6);
    const g = start(3, 1, 200);
    for (const id of ['p1', 'p2']) {
      place(g, id, KART_TRACK_LENGTH - 60, id === 'p1' ? -20 : 20, 0, RACE_LENGTH - 60);
      g.racers[id].speed = 200;
    }
    for (let t = 0; t < 4; t += TICK) g.step(TICK);
    expect(g.racers.p1.finishedRank).not.toBeNull();
    expect(g.racers.p2.finishedRank).not.toBeNull();
    expect(g.phase).toBe('playing');
  });
});

// ---------------------------------------------------------------------------------------------
// What goes over the wire, and what the TV draws
// ---------------------------------------------------------------------------------------------
describe('kart: snapshot and screen', () => {
  it('the snapshot is plain JSON and small enough to broadcast 30 times a second', () => {
    seedRandom(2);
    const players = makePlayers(8, 3).map((p, i) => ({
      ...p,
      id: `player_${i}_a1b2c3d4e5f6`, // realistic ids and the longest names the lobby allows
      name: `Longest Name ${String(i).padStart(3, '0')}`,
    }));
    const g: AnyGame = createGame('kart', players, { introDuration: 0 });
    g.init();
    g.step(0.001);
    let biggest = 0;
    let sawFall = false;
    for (let t = 0; t < 40; t += TICK) {
      g.step(TICK); // the three humans never steer, so there are always karts falling
      const snap = g.getSnapshot();
      const state = snap.state;
      const json = JSON.stringify(state);
      biggest = Math.max(biggest, json.length);
      if ((state.racers as SeenKart[]).some((r) => r.fall !== undefined)) sawFall = true;
      if (Math.round(t / TICK) % 30 === 0) {
        expect(JSON.parse(json)).toEqual(state); // survives the wire unchanged: no undefined, NaN, Map, class...
        expect(json).not.toContain('null,null');
        expect(JSON.stringify(snap).length).toBeLessThan(8000);
      }
    }
    expect(sawFall).toBe(true);
    expect(biggest).toBeLessThan(6000);
    // The circuit itself is NOT in the state: both ends import it from shared/kartTrack.
    const state = g.getSnapshot().state;
    expect(Object.keys(state).sort()).toEqual(
      ['fallSeconds', 'kartRadius', 'laps', 'racers', 'shardRadius', 'shards', 'trackLength', 'turboCost'].sort()
    );
    expect(state.laps).toBe(KART_LAPS);
    expect(state.trackLength).toBe(Math.round(KART_TRACK_LENGTH));
  });

  it('gives the phone what its steering pad shows: place, lap and turbo meter', () => {
    const g = start(3);
    g.step(TICK);
    const me = seen(g, 'p1');
    expect(me.pos).toBe(2);
    expect(me.lap).toBe(1);
    expect(me.pct).toBe(0);
    expect(me.turboEnergy).toBeGreaterThanOrEqual(g.getSnapshot().state.turboCost as number); // one turbo to start with
    expect(g.getSnapshot().playerStatus!.p1).toMatch(/2nd · Lap 1\/3/);
  });

  it.each([
    [1246, 610, false], // the canvas of a 1280x720 TV page
    [1920, 1000, false],
    [800, 450, false],
    [356, 554, true], // a 390x664 phone standing in as the TV: turned a quarter turn to fit
    [320, 480, true],
  ])('the whole circuit is on screen at %ix%i', (w, h, rotated) => {
    const view = kartView(w, h);
    expect(view.rotated).toBe(rotated);
    expect(view.tilt).toBeGreaterThanOrEqual(0.7);
    expect(view.tilt).toBeLessThanOrEqual(0.9);
    for (const p of KART_TRACK_SAMPLES) {
      for (const side of [-1, 1]) {
        const at = kartProject(view, p.x - p.ty * p.hw * side, p.y + p.tx * p.hw * side);
        expect(at.x).toBeGreaterThan(2);
        expect(at.x).toBeLessThan(w - 2);
        expect(at.y).toBeGreaterThan(2);
        expect(at.y).toBeLessThan(h - 2);
      }
    }
    for (const post of KART_POSTS) {
      const at = kartProject(view, post.x, post.y);
      expect(at.x).toBeGreaterThan(0);
      expect(at.x).toBeLessThan(w);
      expect(at.y).toBeGreaterThan(0);
      expect(at.y).toBeLessThan(h);
    }
    // The ribbon is wide enough on screen to see a kart on it.
    expect(KART_HALF_WIDTH * 2 * view.scale).toBeGreaterThan(w > 600 ? 50 : 30);

    // Turned or not, the picture is never a mirror image: a kart's left is still its left.
    const o = kartProject(view, 800, 450);
    const east = kartProject(view, 900, 450);
    const south = kartProject(view, 800, 550);
    const cross = (east.x - o.x) * (south.y - o.y) - (east.y - o.y) * (south.x - o.x);
    expect(cross).toBeGreaterThan(0);
  });
});
