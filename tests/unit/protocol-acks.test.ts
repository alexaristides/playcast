import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleClientEvent } from '../../server/engine/ProtocolHandler.js';
import { RoomManager } from '../../server/engine/RoomManager.js';

/**
 * The TV and the VIP phone wait for an answer to every button they send (and show "No answer from
 * the room" if none comes). So every control message must be answered exactly once, including the
 * ones that have nothing to report.
 */
describe('control messages are always answered', () => {
  let rm: RoomManager;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    rm = new RoomManager('http://test.local', { onRoomState() {}, onGameState() {}, onLobbyReaction() {} }, {
      introDuration: 0.05,
      gameDuration: 0.4,
    });
  });

  afterEach(() => {
    rm.shutdown();
    vi.useRealTimers();
  });

  const send = (socketId: string, event: string, payload: unknown = {}) => {
    const acks: unknown[] = [];
    handleClientEvent(rm, socketId, event, payload, { sendToClient() {}, ack: (r) => acks.push(r) });
    return acks as Array<{ ok?: boolean; error?: string }>;
  };

  it('answers every host button once, in every phase it can be pressed', () => {
    const room = rm.createRoom('tv');
    const quiet = [
      ['control:set_theme', { theme: 'neon' }],
      ['control:set_muted', { muted: true }],
      ['control:remove_bot', {}],
      ['control:kick_player', { playerId: 'nobody' }],
      ['control:skip_intro', {}],
      ['control:continue', {}],
      ['control:replay', {}],
      ['control:end_shuffle', {}],
      ['control:return_lobby', {}],
    ] as const;

    // In the lobby, where most of these do nothing at all.
    for (const [event, payload] of quiet) {
      const acks = send('tv', event, payload);
      expect(acks, `${event} in the lobby`).toHaveLength(1);
      expect(acks[0].ok, `${event} in the lobby`).toBe(true);
    }

    // The ones that report a result still answer exactly once.
    expect(send('tv', 'control:add_bot')).toHaveLength(1);
    expect(send('tv', 'control:add_bot')).toHaveLength(1);
    const tooEarly = send('tv', 'control:start_cup', { cupId: 'no-such-cup' });
    expect(tooEarly).toHaveLength(1);
    const started = send('tv', 'control:start_game', { gameId: 'trivia' });
    expect(started).toHaveLength(1);
    expect(started[0].ok).toBe(true);

    // During a game and on the results screen.
    expect(send('tv', 'control:skip_intro')).toHaveLength(1);
    expect(room.getSnapshot().phase).toBe('playing');
    vi.advanceTimersByTime(1500);
    expect(room.getSnapshot().phase).toBe('game_results');
    expect(send('tv', 'control:replay')).toHaveLength(1);
    expect(send('tv', 'control:return_lobby')).toHaveLength(1);
    expect(room.getSnapshot().phase).toBe('lobby');
  });

  it('answers a stranger too, and lets them change nothing', () => {
    const room = rm.createRoom('tv');
    send('tv', 'control:add_bot');
    send('tv', 'control:add_bot');
    for (const event of ['control:return_lobby', 'control:skip_intro', 'control:set_theme', 'control:continue']) {
      expect(send('stranger', event, { theme: 'neon' }), event).toHaveLength(1);
    }
    const start = send('stranger', 'control:start_game', { gameId: 'trivia' });
    expect(start).toHaveLength(1);
    expect(start[0].ok).toBe(false);
    expect(room.getSnapshot().phase).toBe('lobby');
    expect(room.getSnapshot().theme).not.toBe('neon');
  });

  it('player messages that expect no answer stay silent', () => {
    const room = rm.createRoom('tv');
    room.joinPlayer({ socketId: 'phone', name: 'A' });
    rm.registerPlayerSocket('phone', room.code);
    for (const event of ['player:ready', 'game:input', 'board:roll', 'player:lobby_reaction']) {
      expect(send('phone', event, { type: 'action' }), event).toHaveLength(0);
    }
  });
});
