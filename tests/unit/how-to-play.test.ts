import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AVATAR_OPTIONS, HAT_OPTIONS, PLAYER_COLORS } from '../../shared/avatars.js';
import { GAME_IDS, GAME_MAP } from '../../shared/games.js';
import { GAME_INSTRUCTIONS } from '../../shared/instructions.js';
import type { GameSnapshot, PlayerProfile } from '../../shared/types.js';
import { DEFAULT_INTRO_SECONDS } from '../../server/engine/BaseGame.js';
import { createGame } from '../../server/engine/GameRegistry.js';
import { handleClientEvent } from '../../server/engine/ProtocolHandler.js';
import { RoomManager } from '../../server/engine/RoomManager.js';

/**
 * Every game shows a how-to-play screen first: the rules on the TV and the exact controls on each
 * phone. It counts down by itself, and ends early once every connected player has tapped Ready.
 */

function makePlayers(count: number, bots = 0): PlayerProfile[] {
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
      isBot: i >= count - bots,
      ready: true,
      sessionScore: 0,
      wins: 0,
      joinedAt: 1000 + i,
    };
  });
}

const STEP = 1 / 30;

/** Steps the game for `seconds` and returns how long it actually stayed on the intro screen. */
function introSeconds(game: ReturnType<typeof createGame>, seconds: number): number {
  let t = 0;
  while (t < seconds && game.phase === 'intro') {
    game.step(STEP);
    t += STEP;
  }
  return t;
}

describe('how-to-play text', () => {
  it('covers every game in the catalogue', () => {
    for (const id of GAME_IDS) {
      const info = GAME_INSTRUCTIONS[id];
      expect(info, `instructions for ${id}`).toBeTruthy();
      expect(info.goal.length, `${id} goal`).toBeGreaterThan(15);
      expect(info.touch.length, `${id} touch steps`).toBeGreaterThanOrEqual(2);
      expect(GAME_MAP[id].howToPlay.length, `${id} TV tips`).toBeGreaterThanOrEqual(2);
    }
    expect(Object.keys(GAME_INSTRUCTIONS).sort()).toEqual([...GAME_IDS].sort());
  });

  it('explains motion controls for exactly the games that have them', () => {
    for (const id of GAME_IDS) {
      const info = GAME_INSTRUCTIONS[id];
      if (GAME_MAP[id].supportsMotion) {
        expect(info.motion?.length ?? 0, `${id} motion steps`).toBeGreaterThanOrEqual(2);
        expect(info.hold, `${id} how to hold the phone`).toBeTruthy();
      } else {
        expect(info.motion, `${id} has no motion controls`).toBeUndefined();
        expect(info.hold, `${id} has no motion controls`).toBeUndefined();
      }
    }
  });

  it('keeps every step short enough to read at a glance, and never promises a vibration', () => {
    for (const id of GAME_IDS) {
      const info = GAME_INSTRUCTIONS[id];
      const lines = [info.goal, info.hold ?? '', ...(info.motion ?? []), ...info.touch];
      expect((info.motion ?? []).length, `${id} motion step count`).toBeLessThanOrEqual(3);
      expect(info.touch.length, `${id} touch step count`).toBeLessThanOrEqual(3);
      for (const line of lines) {
        expect(line.length, `${id}: "${line}"`).toBeLessThanOrEqual(105);
        expect(line.toLowerCase(), `${id}: "${line}"`).not.toMatch(/buzz|vibrat/);
      }
    }
  });
});

describe('how-to-play countdown and Ready', () => {
  it('gives players time to read: the default intro is long, and games do not start during it', () => {
    expect(DEFAULT_INTRO_SECONDS).toBeGreaterThanOrEqual(8);
    const game = createGame('bowling', makePlayers(2));
    game.init();
    expect(game.getSnapshot().introTotal).toBe(DEFAULT_INTRO_SECONDS);
    expect(introSeconds(game, DEFAULT_INTRO_SECONDS - 1)).toBeGreaterThan(DEFAULT_INTRO_SECONDS - 1.1);
    expect(game.phase).toBe('intro');
    introSeconds(game, 1.5);
    expect(game.phase).toBe('playing');
  });

  it('starts early once every player has tapped Ready, but not before', () => {
    const game = createGame('tennis', makePlayers(3));
    game.init();
    introSeconds(game, 1);

    expect(game.markReady('p_1')).toBe(true);
    expect(game.markReady('p_1')).toBe(false); // second tap changes nothing
    expect(game.markReady('p_2')).toBe(true);
    introSeconds(game, 2);
    expect(game.phase).toBe('intro'); // still waiting for p_3
    expect(game.getSnapshot().readyPlayers).toEqual(['p_1', 'p_2']);

    game.markReady('p_3');
    const lead = introSeconds(game, 5);
    expect(game.phase).toBe('playing');
    expect(lead).toBeGreaterThan(0.8); // a short beat, never an instant start
    expect(lead).toBeLessThan(1.6);
    expect(game.getSnapshot().readyPlayers).toBeUndefined();
  });

  it('never waits for bots or for a phone that has dropped off', () => {
    const game = createGame('bumper', makePlayers(4, 2)); // p_1, p_2 human; p_3, p_4 bots
    game.init();
    game.updatePlayerConnection('p_2', false);
    game.markReady('p_1');
    introSeconds(game, 2);
    expect(game.phase).toBe('playing');
  });

  it('a phone that reconnects during the intro is waited for again', () => {
    const game = createGame('golf', makePlayers(2));
    game.init();
    game.updatePlayerConnection('p_2', false);
    game.updatePlayerConnection('p_2', true);
    game.markReady('p_1');
    introSeconds(game, 3);
    expect(game.phase).toBe('intro');
  });

  it('with only bots (or nobody tapping) the countdown simply runs out', () => {
    const bots = createGame('trivia', makePlayers(3, 3));
    bots.init();
    const waited = introSeconds(bots, DEFAULT_INTRO_SECONDS + 2);
    expect(bots.phase).toBe('playing');
    expect(waited).toBeGreaterThan(DEFAULT_INTRO_SECONDS - 0.2);
  });

  it('ignores Ready from strangers and once the game is running', () => {
    const game = createGame('rhythm', makePlayers(2));
    game.init();
    expect(game.markReady('not-in-this-game')).toBe(false);
    game.skipIntro();
    expect(game.markReady('p_1')).toBe(false);
  });
});

describe('player:ready over the wire', () => {
  let rm: RoomManager;
  let lastGame: GameSnapshot | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    lastGame = null;
    rm = new RoomManager('http://test.local', {
      onRoomState() {},
      onGameState(_code, snap) {
        lastGame = snap;
      },
      onLobbyReaction() {},
    });
  });

  afterEach(() => {
    rm.shutdown();
    vi.useRealTimers();
  });

  const send = (socketId: string, event: string, payload: unknown = {}) =>
    handleClientEvent(rm, socketId, event, payload, { sendToClient() {}, ack() {} });

  it('two phones tapping Ready start the game long before the countdown ends', () => {
    const room = rm.createRoom('tv');
    for (const socketId of ['phone-a', 'phone-b']) {
      const joined = room.joinPlayer({ socketId, name: socketId });
      expect(joined.ok).toBe(true);
      rm.registerPlayerSocket(socketId, room.code);
    }
    expect(room.startQuickGame('bowling').ok).toBe(true);
    expect(room.getSnapshot().phase).toBe('game_intro');

    // Ready in the lobby-less middle of an intro: first phone alone does not start the game.
    vi.advanceTimersByTime(1000);
    send('phone-a', 'player:ready');
    vi.advanceTimersByTime(2000);
    expect(room.getSnapshot().phase).toBe('game_intro');
    expect(lastGame?.readyPlayers?.length).toBe(1);

    send('phone-b', 'player:ready');
    vi.advanceTimersByTime(2000);
    expect(room.getSnapshot().phase).toBe('playing');
    // 1 s + 2 s + ~1.2 s lead: well short of the full countdown.
    expect(lastGame?.phase).toBe('playing');
  });

  it('Ready outside a how-to-play screen is harmless', () => {
    const room = rm.createRoom('tv');
    room.joinPlayer({ socketId: 'phone-a', name: 'A' });
    rm.registerPlayerSocket('phone-a', room.code);
    send('phone-a', 'player:ready'); // in the lobby
    send('nobody', 'player:ready'); // unknown socket
    expect(room.getSnapshot().phase).toBe('lobby');
  });
});
