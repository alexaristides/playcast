import { describe, expect, it } from 'vitest';
import type { GameId, PlayerProfile } from '../../shared/types.js';
import { createGame } from '../../server/engine/GameRegistry.js';

/**
 * The TV banks each sleigh with its player's steering, so the tilt-to-steer games have to send the
 * current steer value in every snapshot. These tests drive the real game classes the way the server
 * loop does (handleInput + step) and read what the TV would receive.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyGame = any;

const TICKS = [0.05, 0.033];

function makePlayers(count: number): PlayerProfile[] {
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
    isBot: false,
    ready: true,
    sessionScore: 0,
    wins: 0,
    joinedAt: 1000 + i,
  }));
}

function startGame(id: GameId, players = 2): AnyGame {
  const g: AnyGame = createGame(id, makePlayers(players), { introDuration: 0 });
  g.init();
  g.step(0.001);
  return g;
}

/** The per-player rows the TV draws: `racers` for the sleigh race, `pilots` for the chimney drop. */
const ROWS: Record<'sleigh' | 'chimney', string> = { sleigh: 'racers', chimney: 'pilots' };

function steerOf(g: AnyGame, game: 'sleigh' | 'chimney', playerId: string): unknown {
  const rows = g.getSnapshot().state[ROWS[game]] as Array<Record<string, unknown>>;
  return rows.find((row) => row.playerId === playerId)?.steer;
}

describe.each(['sleigh', 'chimney'] as const)('%s snapshot carries the live steer value', (game) => {
  it('starts at a plain 0 for every player', () => {
    const g = startGame(game, 3);
    for (const id of ['p0', 'p1', 'p2']) {
      const steer = steerOf(g, game, id);
      expect(steer).toBe(0);
      expect(Object.is(steer, -0)).toBe(false);
    }
  });

  it.each(TICKS)('follows the steer input from the phone (dt=%s)', (dt) => {
    const g = startGame(game);
    g.handleInput('p0', { type: 'steer', x: 0.6 });
    g.step(dt);
    expect(steerOf(g, game, 'p0')).toBe(0.6);
    expect(steerOf(g, game, 'p1')).toBe(0);

    g.handleInput('p0', { type: 'steer', x: -1 });
    g.step(dt);
    expect(steerOf(g, game, 'p0')).toBe(-1);

    g.handleInput('p0', { type: 'steer', x: 0 });
    g.step(dt);
    expect(steerOf(g, game, 'p0')).toBe(0);
  });

  it('follows the touch buttons, which send move packets', () => {
    const g = startGame(game);
    g.handleInput('p1', { type: 'move', x: -1 });
    g.step(0.033);
    expect(steerOf(g, game, 'p1')).toBe(-1);
    g.handleInput('p1', { type: 'move', x: 1 });
    g.step(0.033);
    expect(steerOf(g, game, 'p1')).toBe(1);
    g.handleInput('p1', { type: 'move', x: 0 });
    g.step(0.033);
    expect(steerOf(g, game, 'p1')).toBe(0);
  });

  it('is rounded to 2 decimals and never leaves -1..1', () => {
    const g = startGame(game);
    g.handleInput('p0', { type: 'steer', x: 0.123456 });
    g.step(0.033);
    expect(steerOf(g, game, 'p0')).toBe(0.12);

    g.handleInput('p0', { type: 'steer', x: -0.004 });
    g.step(0.033);
    const tiny = steerOf(g, game, 'p0');
    expect(tiny).toBe(0);
    expect(Object.is(tiny, -0)).toBe(false);

    g.handleInput('p0', { type: 'steer', x: 7 });
    g.step(0.033);
    expect(steerOf(g, game, 'p0')).toBe(1);
    g.handleInput('p0', { type: 'steer', x: -7 });
    g.step(0.033);
    expect(steerOf(g, game, 'p0')).toBe(-1);
  });

  it('only reports the steering: reading snapshots never moves a player', () => {
    const run = (): number => {
      const g = startGame(game);
      g.handleInput('p0', { type: 'steer', x: 1 });
      for (let i = 0; i < 20; i++) g.step(0.033);
      const rows = g.getSnapshot().state[ROWS[game]] as Array<Record<string, unknown>>;
      return Number(rows.find((row) => row.playerId === 'p0')?.x);
    };
    const first = run();
    // Reading snapshots in between must not move anyone.
    const g = startGame(game);
    g.handleInput('p0', { type: 'steer', x: 1 });
    for (let i = 0; i < 20; i++) {
      g.step(0.033);
      g.getSnapshot();
    }
    const rows = g.getSnapshot().state[ROWS[game]] as Array<Record<string, unknown>>;
    expect(Number(rows.find((row) => row.playerId === 'p0')?.x)).toBe(first);
    expect(first).toBeGreaterThan(0.5);
  });
});

describe('sleigh snapshot steer after the finish line', () => {
  it('reports 0 for a racer who has finished, so the parked sleigh sits level', () => {
    const g = startGame('sleigh');
    g.handleInput('p0', { type: 'steer', x: 1 });
    g.step(0.033);
    expect(steerOf(g, 'sleigh', 'p0')).toBe(1);

    // Put p0 a hair before the line and let the game carry it over.
    g.racers.p0.dist = 899.9;
    g.step(0.05);
    const row = (g.getSnapshot().state.racers as Array<Record<string, unknown>>).find((r) => r.playerId === 'p0');
    expect(row?.finishedRank).toBe(1);
    expect(row?.steer).toBe(0);
    // The racer still out on the track keeps reporting its own steering.
    g.handleInput('p1', { type: 'steer', x: -0.4 });
    g.step(0.033);
    expect(steerOf(g, 'sleigh', 'p1')).toBe(-0.4);
    expect(steerOf(g, 'sleigh', 'p0')).toBe(0);
  });
});
