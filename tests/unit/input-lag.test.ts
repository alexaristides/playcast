import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameId, PlayerProfile } from '../../shared/types.js';
import { createGame } from '../../server/engine/GameRegistry.js';
import { handleClientEvent } from '../../server/engine/ProtocolHandler.js';
import { RoomManager } from '../../server/engine/RoomManager.js';

/**
 * A swing is judged when it reaches the server, but the player timed it against a picture that had
 * to travel to their TV and be drawn there, and the swing then had to travel back. On a real living
 * room TV that loop is around a fifth of a second. These tests play each timing game the way a
 * player on such a TV does: they act on what they SAW (the game as it stood `delay` seconds ago),
 * and the server hears about it now.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyGame = any;

const DT = 1 / 30;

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

/** Start a game. `delay` is the allowance the room would supply; null plays it with none (the old way). */
function start(id: GameId, players: number, delay: number | null, botsFrom = Infinity): AnyGame {
  const g: AnyGame = createGame(id, makePlayers(players, botsFrom), { introDuration: 0 });
  if (delay !== null) g.setLagProvider(() => delay);
  g.init();
  g.step(0.001);
  expect(g.phase).toBe('playing');
  return g;
}

/**
 * Step the game until the value the player is watching, as it was `delay` seconds ago, satisfies
 * `seen`. Returns false if `giveUp` became true first (the moment passed before they could react).
 */
function actWhenSeen(g: AnyGame, delay: number, watch: () => number, seen: (v: number) => boolean, giveUp: () => boolean): boolean {
  const history: number[] = [];
  const back = Math.round(delay / DT);
  for (let i = 0; i < 600; i++) {
    history.push(watch());
    const then = history[history.length - 1 - back];
    if (then !== undefined && seen(then)) return true;
    if (giveUp()) return false;
    g.step(DT);
  }
  throw new Error('never reached');
}

const DELAY = 0.2;

describe('Delay allowance: tennis', () => {
  /** A fast rally ball coming to player p0. */
  const fastBall = (g: AnyGame): void => {
    g.ball.servePause = 0;
    g.ball.progress = 0;
    g.ball.flightDuration = 0.74;
    g.ball.targetPlayerId = 'p0';
    g.ball.lastHitterId = 'p1';
    g.courtPlayers.p0.swingLock = 0;
    g.courtPlayers.p0.x = g.ball.targetX;
  };
  const swing = (g: AnyGame): void => g.handleInput('p0', { type: 'swing', dir: 0, power: 0.9, stroke: 'forehand' });

  it('without it, a swing timed perfectly on a slow TV loses the point on a fast ball', () => {
    const g = start('tennis', 2, null);
    fastBall(g);
    const before = g.teamScores[g.courtPlayers.p1.side];
    const inTime = actWhenSeen(g, DELAY, () => g.ball.progress, (p) => p >= 0.86, () => g.ball.lastHitterId !== 'p1' || g.ball.progress < 0.01);
    if (inTime) swing(g);
    // Either the ball was already past them, or the swing came too late to be a clean hit.
    const returned = g.ball.lastHitterId === 'p0';
    expect(returned && g.courtPlayers.p0.lastCallout.includes('SMASH')).toBe(false);
    expect(g.teamScores[g.courtPlayers.p1.side] > before || !returned || !g.ball.isSmash).toBe(true);
  });

  it('with it, the same swing is a clean sweet-spot hit', () => {
    const g = start('tennis', 2, DELAY);
    fastBall(g);
    expect(actWhenSeen(g, DELAY, () => g.ball.progress, (p) => p >= 0.86, () => g.ball.lastHitterId !== 'p1')).toBe(true);
    swing(g);
    expect(g.ball.lastHitterId).toBe('p0');
    expect(g.ball.isSmash).toBe(true); // perfect timing + a firm swing
  });

  it('a swing made just as the ball goes past on the TV still returns it', () => {
    const g = start('tennis', 2, DELAY);
    fastBall(g);
    expect(actWhenSeen(g, DELAY, () => g.ball.progress, (p) => p >= 1.08, () => g.ball.lastHitterId !== 'p1')).toBe(true);
    expect(g.ball.progress).toBeGreaterThan(1.12); // by now the ball is past them here
    swing(g);
    expect(g.ball.lastHitterId).toBe('p0');
  });

  it('the point is still lost if they never swing, only a moment later', () => {
    const g = start('tennis', 2, DELAY);
    fastBall(g);
    const before = g.teamScores[g.courtPlayers.p1.side];
    let t = 0;
    while (g.teamScores[g.courtPlayers.p1.side] === before && t < 3) {
      g.step(DT);
      t += DT;
    }
    expect(g.teamScores[g.courtPlayers.p1.side]).toBe(before + 1);
    expect(t).toBeLessThan(0.74 * 1.12 + DELAY + 0.1);
    expect(t).toBeGreaterThan(0.74 * 1.12);
  });

  it('a swing far too early is still too early', () => {
    const g = start('tennis', 2, DELAY);
    fastBall(g);
    g.step(DT * 3);
    swing(g);
    expect(g.ball.lastHitterId).toBe('p1');
    expect(g.courtPlayers.p0.lastCallout).toBe('TOO EARLY!');
  });

  it('bots, which read the game directly, get no allowance', () => {
    const g = start('tennis', 2, DELAY, 1);
    expect(g.lagFor('p0')).toBeCloseTo(DELAY, 5);
    expect(g.lagFor('p1')).toBe(0);
  });
});

describe('Delay allowance: baseball', () => {
  const pitch = (g: AnyGame, idx: number): void => {
    g.pitchActive = true;
    g.pitchDelay = 0;
    g.pitchIdx = idx;
    g.pitchZ = 1.0;
    for (const b of Object.values(g.batters) as AnyGame[]) b.swungThisPitch = false;
  };
  const swing = (g: AnyGame): void => g.handleInput('p0', { type: 'swing', power: 0.9 });

  it('without it, a swing timed perfectly on a slow TV is only a double', () => {
    const g = start('homerun', 2, null);
    pitch(g, 0); // fastball
    actWhenSeen(g, DELAY, () => g.pitchZ, (z) => z <= 0.15, () => !g.pitchActive);
    swing(g);
    expect(g.batters.p0.homeRuns).toBe(0);
  });

  it('with it, the same swing is a home run', () => {
    const g = start('homerun', 2, DELAY);
    pitch(g, 0);
    expect(actWhenSeen(g, DELAY, () => g.pitchZ, (z) => z <= 0.15, () => !g.pitchActive)).toBe(true);
    swing(g);
    expect(g.batters.p0.homeRuns).toBe(1);
    expect(g.scores.p0).toBeGreaterThanOrEqual(85);
  });

  it('a slightly late swing at the fastest pitch still counts instead of arriving after the pitch is over', () => {
    const late = (delay: number | null): number => {
      const g = start('homerun', 2, delay);
      pitch(g, 6); // Heater!
      const inTime = actWhenSeen(g, DELAY, () => g.pitchZ, (z) => z <= 0.0, () => !g.pitchActive);
      if (inTime) swing(g);
      return g.scores.p0;
    };
    expect(late(null)).toBe(0);
    expect(late(DELAY)).toBe(40); // a double
  });

  it('an early waggle is still ignored and a wild early swing is still a miss', () => {
    const g = start('homerun', 2, DELAY);
    pitch(g, 0);
    g.step(DT * 3);
    swing(g);
    expect(g.batters.p0.swungThisPitch).toBe(false); // wind-up, not a swing
    actWhenSeen(g, DELAY, () => g.pitchZ, (z) => z <= 0.5, () => !g.pitchActive);
    swing(g);
    expect(g.batters.p0.swungThisPitch).toBe(true);
    expect(g.batters.p0.lastCallout).toBe('EARLY SWING!');
  });
});

describe('Delay allowance: rhythm', () => {
  const oneNote = (g: AnyGame): AnyGame => {
    g.notes.length = 0;
    g.spawnTimer = 99;
    g.elapsed = g.duration * 0.9; // late in the song, notes at their fastest
    const note = { id: 9001, lane: 1, y: 0.3, isGolden: false, hitBy: new Set<string>() };
    g.notes.push(note);
    return note;
  };
  const tap = (g: AnyGame): void => g.handleInput('p0', { type: 'lane', lane: 1 });

  it('without it, a tap timed perfectly on a slow TV is never a PERFECT', () => {
    const g = start('rhythm', 2, null);
    const note = oneNote(g);
    actWhenSeen(g, DELAY, () => note.y, (y) => y >= g.hitLineY, () => !g.notes.includes(note));
    tap(g);
    expect(g.dancers.p0.perfects).toBe(0);
  });

  it('with it, the same tap is a PERFECT', () => {
    const g = start('rhythm', 2, DELAY);
    const note = oneNote(g);
    expect(actWhenSeen(g, DELAY, () => note.y, (y) => y >= g.hitLineY, () => !g.notes.includes(note))).toBe(true);
    tap(g);
    expect(g.dancers.p0.perfects).toBe(1);
  });

  it('a late but fair tap still lands instead of finding the note already gone', () => {
    const result = (delay: number | null): string => {
      const g = start('rhythm', 2, delay);
      const note = oneNote(g);
      const inTime = actWhenSeen(g, DELAY, () => note.y, (y) => y >= g.hitLineY + 0.14, () => !g.notes.includes(note));
      if (inTime) tap(g);
      return String(g.dancers.p0.lastJudge);
    };
    expect(result(null)).not.toMatch(/GOOD|PERFECT/);
    expect(result(DELAY)).toMatch(/GOOD/);
  });
});

describe('Delay allowance: tug of war', () => {
  const SLOW = 0.3; // a slow TV and a slow connection together

  /** Pull when the ring, as seen on the TV, is in the middle of the golden window. */
  const pullOnTheBeat = (delay: number | null): AnyGame => {
    const g = start('tugofwar', 2, delay);
    g.intermission = 0;
    actWhenSeen(g, SLOW, () => g.pulsePhase, (p) => p >= 0.94 && p <= 0.98, () => false);
    g.handleInput('p0', { type: 'pull' });
    return g;
  };

  it('without it, a pull right on the beat as seen on a slow TV counts as a slip', () => {
    expect(pullOnTheBeat(null).pullers.p0.slips).toBe(1);
  });

  it('with it, the same pull is a golden pull', () => {
    const g = pullOnTheBeat(SLOW);
    expect(g.pullers.p0.slips).toBe(0);
    expect(g.pullers.p0.pullAnim).toBeGreaterThan(0);
    expect(g.teamPullPower[g.pullers.p0.team]).toBeGreaterThanOrEqual(2);
  });
});

describe('Delay allowance: how the room measures it', () => {
  let rm: RoomManager;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    rm = new RoomManager('http://test.local', { onRoomState() {}, onGameState() {}, onLobbyReaction() {} }, { introDuration: 0.05, gameDuration: 5 });
  });

  afterEach(() => {
    rm.shutdown();
    vi.useRealTimers();
  });

  const send = (socketId: string, event: string, payload: unknown = {}): string[] => {
    const replies: string[] = [];
    handleClientEvent(rm, socketId, event, payload, { sendToClient: (e) => replies.push(e), ack() {} });
    return replies;
  };

  const setUp = () => {
    const room = rm.createRoom('tv');
    send('phone', 'player:join', { code: room.code, name: 'Ana' });
    send('tv', 'control:add_bot');
    return { room, me: room.getPlayerBySocket('phone')! };
  };

  it('assumes a typical connection until the clients report theirs', () => {
    const { room, me } = setUp();
    expect(room.inputLagSec(me.id)).toBeCloseTo(0.16, 3); // 0.1 s screen + two 30 ms legs
  });

  it('uses the round trips the phone and the TV report with their heartbeats, and still answers the heartbeat', () => {
    const { room, me } = setUp();
    expect(send('phone', 'ping', { rtt: 90 })).toEqual(['pong']);
    expect(room.inputLagSec(me.id)).toBeCloseTo(0.1 + (90 + 60) / 2000, 3);
    expect(send('tv', 'ping', { rtt: 30 })).toEqual(['pong']);
    expect(room.inputLagSec(me.id)).toBeCloseTo(0.1 + (90 + 30) / 2000, 3);
    expect(send('phone', 'ping')).toEqual(['pong']); // a plain heartbeat changes nothing
    expect(room.inputLagSec(me.id)).toBeCloseTo(0.16, 3);
  });

  it('ignores nonsense and caps absurd reports', () => {
    const { room, me } = setUp();
    for (const bad of [-5, NaN, Infinity, '80', null, {}]) send('phone', 'ping', { rtt: bad });
    expect(room.inputLagSec(me.id)).toBeCloseTo(0.16, 3);
    send('phone', 'ping', { rtt: 999999 });
    send('tv', 'ping', { rtt: 999999 });
    expect(room.inputLagSec(me.id)).toBeCloseTo(0.1 + 0.4, 3);
  });

  it('gives every game it starts the allowance, capped, and none for bots', () => {
    const { room, me } = setUp();
    send('phone', 'ping', { rtt: 100 });
    send('tv', 'ping', { rtt: 60 });
    send('tv', 'control:start_game', { gameId: 'tennis' });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const game = (room as any).activeGame;
    expect(game.lagFor(me.id)).toBeCloseTo(0.18, 3);
    const bot = room.players.find((p) => p.isBot)!;
    expect(game.lagFor(bot.id)).toBe(0);
    send('phone', 'ping', { rtt: 999999 });
    send('tv', 'ping', { rtt: 999999 });
    expect(game.lagFor(me.id)).toBe(0.35);
  });

  it('forgets a TV that disconnects', () => {
    const { room, me } = setUp();
    send('tv', 'ping', { rtt: 300 });
    expect(room.inputLagSec(me.id)).toBeCloseTo(0.1 + (60 + 300) / 2000, 3);
    rm.handleDisconnect('tv');
    expect(room.inputLagSec(me.id)).toBeCloseTo(0.16, 3);
  });
});

describe('Baseball: the header names the pitch the field is showing', () => {
  it('never keeps naming the last pitch while the next one is on its way', () => {
    const game = createGame('homerun', makePlayers(2, Infinity), { introDuration: 0.1, durationOverride: 90 });
    game.init();
    let checkedBetweenPitches = 0;
    for (let i = 0; i < 1400 && game.phase !== 'finished'; i++) {
      game.step(1 / 30);
      const snap = game.getSnapshot();
      if (snap.phase !== 'playing') continue;
      const state = snap.state as { pitchNumber: number; totalPitches: number; pitchActive: boolean; pitchName: string };
      const header = String(snap.hudMessage ?? '');
      if (!state.pitchActive && /^Pitch \d+\//.test(header)) {
        expect(header).toContain(`Pitch ${state.pitchNumber}/${state.totalPitches}`);
        expect(header).toContain(state.pitchName);
        checkedBetweenPitches++;
      }
      if (state.pitchActive) expect(header).toContain(`Pitch ${state.pitchNumber}/${state.totalPitches}`);
    }
    expect(checkedBetweenPitches).toBeGreaterThan(20);
  });
});
