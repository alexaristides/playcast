import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLivePoses, getLivePose, ingestPose, setPoseNetworkDelay } from '../../client/src/tv/livePose.js';
import { handleClientEvent } from '../../server/engine/ProtocolHandler.js';
import { RoomManager } from '../../server/engine/RoomManager.js';

const DEG = Math.PI / 180;
/** A pose packet for a phone whose top end points `yawDeg` right of the TV and `liftDeg` above level. */
const packet = (yawDeg: number, liftDeg: number, senderMs: number): number[] => {
  const c = Math.cos(liftDeg * DEG);
  const axis = [Math.sin(yawDeg * DEG) * c, Math.sin(liftDeg * DEG), Math.cos(yawDeg * DEG) * c];
  return [...axis.map((v) => Math.round(v * 1000)), 0, 0, -1000, senderMs % 60000];
};
const yawOf = (axis: readonly number[]): number => Math.atan2(axis[0], axis[2]) / DEG;

describe('TV live pose store', () => {
  beforeEach(() => {
    clearLivePoses();
    setPoseNetworkDelay(4);
  });

  it('returns nothing for a player who is not streaming', () => {
    expect(getLivePose('nobody', 1000)).toBeNull();
  });

  it('shows the pose it was sent', () => {
    ingestPose('p1', packet(30, 20, 100), 1000);
    const view = getLivePose('p1', 1001)!;
    expect(yawOf(view.axis)).toBeCloseTo(30, 0);
    expect(view.axis[1]).toBeCloseTo(Math.sin(20 * DEG), 2);
    expect(view.fresh).toBe(1);
  });

  it('runs ahead of the last packet while the hand is turning, so the picture does not trail', () => {
    // 300 degrees a second, a packet every 33 ms, the screen drawing every 16 ms.
    let now = 1000;
    let sender = 500;
    let yaw = 0;
    let shown = 0;
    for (let i = 0; i < 12; i++) {
      ingestPose('p1', packet(yaw, 10, sender), now);
      shown = yawOf(getLivePose('p1', now + 8)!.axis);
      shown = yawOf(getLivePose('p1', now + 24)!.axis);
      yaw += 300 * 0.033;
      sender += 33;
      now += 33;
    }
    const lastSent = yaw - 300 * 0.033;
    // 24 ms after the last packet the hand is really about 7 degrees further on.
    expect(shown).toBeGreaterThan(lastSent + 3);
    expect(shown).toBeLessThan(lastSent + 20);
  });

  it('looks further ahead on a slower connection, up to a limit', () => {
    const shownYawAfterSteadyTurn = (roundTripMs: number): number => {
      clearLivePoses();
      setPoseNetworkDelay(roundTripMs);
      let now = 1000;
      let sender = 0;
      let yaw = 0;
      for (let i = 0; i < 12; i++) {
        ingestPose('p1', packet(yaw, 0, sender), now);
        getLivePose('p1', now + 8);
        getLivePose('p1', now + 24);
        yaw += 200 * 0.033;
        sender += 33;
        now += 33;
      }
      return yawOf(getLivePose('p1', now - 33 + 30)!.axis);
    };
    const fast = shownYawAfterSteadyTurn(5);
    const slow = shownYawAfterSteadyTurn(60);
    const awful = shownYawAfterSteadyTurn(5000);
    // 55 ms more delay at 200 degrees a second is 11 degrees more hand travel to cover.
    expect(slow - fast).toBeGreaterThan(6);
    expect(slow - fast).toBeLessThan(14);
    expect(awful - fast).toBeLessThan(22);
  });

  it('never predicts wildly past a sudden stop', () => {
    let now = 1000;
    let sender = 0;
    for (let i = 0; i < 6; i++) {
      ingestPose('p1', packet(i * 40, 0, sender), now); // 2,400 degrees a second
      getLivePose('p1', now + 5);
      sender += 16;
      now += 16;
    }
    const lastYaw = 5 * 40;
    const view = getLivePose('p1', now + 40)!;
    const ahead = ((yawOf(view.axis) - lastYaw + 540) % 360) - 180;
    expect(Math.abs(ahead)).toBeLessThan(35);
  });

  it('holds still on a resting phone (heartbeat packets carry no turn rate)', () => {
    ingestPose('p1', packet(10, 60, 0), 1000);
    getLivePose('p1', 1010);
    ingestPose('p1', packet(11, 60, 250), 1250);
    for (let t = 1260; t < 1400; t += 16) getLivePose('p1', t);
    expect(yawOf(getLivePose('p1', 1400)!.axis)).toBeCloseTo(11, 0);
  });

  it('ignores packets that arrive out of order, and survives the sender clock wrapping round', () => {
    ingestPose('p1', packet(50, 0, 59990), 1000);
    ingestPose('p1', packet(10, 0, 59900), 1005); // older than what we have
    expect(yawOf(getLivePose('p1', 1300)!.axis)).toBeCloseTo(50, 0);
    ingestPose('p1', packet(60, 0, 20), 1330); // 30 ms later on the phone, after the wrap
    for (let t = 1340; t < 1700; t += 16) getLivePose('p1', t);
    expect(yawOf(getLivePose('p1', 1700)!.axis)).toBeCloseTo(60, 0);
  });

  it('ignores garbage', () => {
    ingestPose('p1', [1, 2, 3], 1000);
    ingestPose('p1', 'hello', 1000);
    ingestPose('p1', [0, 0, 0, 0, 0, 0, 5], 1000);
    ingestPose('p1', [Number.NaN, 0, 1000, 0, 0, -1000, 5], 1000);
    expect(getLivePose('p1', 1001)).toBeNull();
  });

  it('fades out and then forgets a phone that goes quiet', () => {
    ingestPose('p1', packet(0, 45, 0), 1000);
    expect(getLivePose('p1', 1400)!.fresh).toBe(1);
    const fading = getLivePose('p1', 1700)!.fresh;
    expect(fading).toBeGreaterThan(0);
    expect(fading).toBeLessThan(1);
    expect(getLivePose('p1', 2000)).toBeNull();
  });
});

describe('Server relay of live phone poses', () => {
  let rm: RoomManager;
  let sent: Array<{ to: string[]; event: string; payload: { id: string; p: number[] } }>;
  let broadcasts: number;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    sent = [];
    broadcasts = 0;
    rm = new RoomManager(
      'http://test.local',
      {
        onRoomState() {},
        onGameState() {
          broadcasts += 1;
        },
        onLobbyReaction() {},
        sendTo: (ids, event, payload) => sent.push({ to: [...ids], event, payload: payload as { id: string; p: number[] } }),
      },
      { introDuration: 0.05, gameDuration: 5 }
    );
  });

  afterEach(() => {
    rm.shutdown();
    vi.useRealTimers();
  });

  const send = (socketId: string, event: string, payload: unknown = {}) =>
    handleClientEvent(rm, socketId, event, payload, { sendToClient() {}, ack() {} });

  const setUp = () => {
    const room = rm.createRoom('tv');
    send('phone', 'player:join', { code: room.code, name: 'Ana' });
    send('tv', 'control:add_bot');
    const me = room.getPlayerBySocket('phone')!;
    return { room, me };
  };

  it('passes a pose straight to the TV, and only to the TV, without waiting for the game tick', () => {
    const { me } = setUp();
    send('tv', 'control:start_game', { gameId: 'homerun' });
    const before = broadcasts;
    send('phone', 'game:pose', { p: [0, 1000, 0, 0, 0, -1000, 123] });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual(['tv']);
    expect(sent[0].event).toBe('game:pose');
    expect(sent[0].payload).toEqual({ id: me.id, p: [0, 1000, 0, 0, 0, -1000, 123] });
    expect(broadcasts).toBe(before); // no full game state was pushed for it
  });

  it('relays nothing in the lobby or on the results screen', () => {
    setUp();
    send('phone', 'game:pose', { p: [0, 1000, 0, 0, 0, -1000, 1] });
    expect(sent).toHaveLength(0);
  });

  it('drops malformed packets, clamps wild values, and ignores poses from the TV or a stranger', () => {
    setUp();
    send('tv', 'control:start_game', { gameId: 'homerun' });
    for (const bad of [undefined, 'x', [1, 2, 3], [0, 0, 0, 0, 0, 0, 'a'], [0, 0, 0, 0, 0, 0, Number.NaN], { 0: 1 }]) {
      send('phone', 'game:pose', { p: bad });
    }
    send('tv', 'game:pose', { p: [0, 1000, 0, 0, 0, -1000, 1] });
    send('stranger', 'game:pose', { p: [0, 1000, 0, 0, 0, -1000, 1] });
    expect(sent).toHaveLength(0);

    send('phone', 'game:pose', { p: [99999, -99999, 0.4, 0, 0, -1000, 999999] });
    expect(sent).toHaveLength(1);
    expect(sent[0].payload.p).toEqual([1000, -1000, 0, 0, 0, -1000, 60000]);
  });

  it('limits how fast one phone can flood the TV, without holding back another player', () => {
    const { room } = setUp();
    send('phone2', 'player:join', { code: room.code, name: 'Ben' });
    send('tv', 'control:start_game', { gameId: 'homerun' });
    for (let i = 0; i < 20; i++) send('phone', 'game:pose', { p: [0, 1000, 0, 0, 0, -1000, i] });
    send('phone2', 'game:pose', { p: [0, 1000, 0, 0, 0, -1000, 1] });
    expect(sent).toHaveLength(2);
    vi.advanceTimersByTime(16);
    send('phone', 'game:pose', { p: [0, 1000, 0, 0, 0, -1000, 50] });
    expect(sent).toHaveLength(3);
  });

  it('simply does nothing on a server without the direct route', () => {
    const plain = new RoomManager('http://test.local', { onRoomState() {}, onGameState() {}, onLobbyReaction() {} }, { introDuration: 0.05, gameDuration: 5 });
    const room = plain.createRoom('tv');
    handleClientEvent(plain, 'phone', 'player:join', { code: room.code, name: 'Ana' }, { sendToClient() {}, ack() {} });
    handleClientEvent(plain, 'tv', 'control:add_bot', {}, { sendToClient() {}, ack() {} });
    handleClientEvent(plain, 'tv', 'control:start_game', { gameId: 'homerun' }, { sendToClient() {}, ack() {} });
    expect(() =>
      handleClientEvent(plain, 'phone', 'game:pose', { p: [0, 1000, 0, 0, 0, -1000, 1] }, { sendToClient() {}, ack() {} })
    ).not.toThrow();
    plain.shutdown();
  });
});

describe('60 fps glide for values that arrive 30 times a second', () => {
  it('moves smoothly between updates and does not trail behind a steady mover', async () => {
    const { glide } = await import('../../client/src/tv/renderers/poseDraw.js');
    let value = 0;
    let shown = 0;
    let biggestStep = 0;
    let last = 0;
    for (let t = 1000; t < 1600; t += 8) {
      if ((t - 1000) % 32 === 0) value += 3.2; // +100 per second, in 30 Hz steps
      shown = glide('steady', value, t);
      if (t > 1200) biggestStep = Math.max(biggestStep, Math.abs(shown - last));
      last = shown;
    }
    // Frames are 8 ms apart: a smooth mover covers about 0.8 per frame, never the raw 3.2 jump.
    expect(biggestStep).toBeLessThan(1.6);
    // And it is level with the truth, not a tick behind it.
    expect(Math.abs(shown - (value + 0))).toBeLessThan(3.2);
  });

  it('settles exactly on a value that stops, and shows a reset at once', async () => {
    const { glide } = await import('../../client/src/tv/renderers/poseDraw.js');
    let shown = 0;
    for (let t = 2000; t < 2200; t += 16) shown = glide('stopper', Math.min(10, (t - 2000) / 10), t);
    for (let t = 2200; t < 2500; t += 16) shown = glide('stopper', 10, t);
    expect(shown).toBeCloseTo(10, 3);
    expect(glide('stopper', -50, 2516, 5)).toBe(-50);
  });
});
