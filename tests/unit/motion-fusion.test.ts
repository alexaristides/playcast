import { describe, expect, it } from 'vitest';
import {
  MotionFusionEngine,
  motionSampleFromEvent,
  motionSampleHasData,
  type CalibratedTilt,
  type DeviceMotionLike,
  type SwingProfile,
  type SwingResult,
} from '../../client/src/controller/motionEngine.js';
import { createGame } from '../../server/engine/GameRegistry.js';
import type { PlayerProfile } from '../../shared/types.js';

/* ------------------------------------------------------------------------------------------------
 * A small physically-correct phone simulator.
 *
 * World axes: X = the player's right, Y = forward (towards the TV), Z = up.
 * A pose is a rotation matrix R taking phone axes (X = right edge, Y = top edge, Z = out of the screen)
 * to world axes. From a pose, a world turn rate and a world acceleration it produces exactly what a
 * browser reports: W3C orientation angles and a devicemotion event, in either the Android (W3C) or the
 * iOS (inverted acceleration) sign convention.
 * ---------------------------------------------------------------------------------------------- */

type V3 = [number, number, number];
type M3 = [V3, V3, V3];
type Platform = 'android' | 'ios';

const D2R = Math.PI / 180;
const G = 9.81;

const rotX = (deg: number): M3 => {
  const c = Math.cos(deg * D2R);
  const s = Math.sin(deg * D2R);
  return [[1, 0, 0], [0, c, -s], [0, s, c]];
};
const rotY = (deg: number): M3 => {
  const c = Math.cos(deg * D2R);
  const s = Math.sin(deg * D2R);
  return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
};
const rotZ = (deg: number): M3 => {
  const c = Math.cos(deg * D2R);
  const s = Math.sin(deg * D2R);
  return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
};
const mul = (a: M3, b: M3): M3 =>
  [0, 1, 2].map((i) => [0, 1, 2].map((j) => a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j])) as M3;
/** World vector -> phone axes (R transposed times v). */
const toPhone = (R: M3, v: V3): V3 => [0, 1, 2].map((j) => R[0][j] * v[0] + R[1][j] * v[1] + R[2][j] * v[2]) as V3;

// Poses. Each is described as the player sees it.
const FLAT = rotX(0); // lying on the palm, top end towards the TV
const tiltedBack = (deg: number): M3 => rotX(deg); // top end raised by `deg`
const UPRIGHT = rotX(90); // top end up, screen facing the player
const LANDSCAPE = rotZ(90); // lying flat, top end to the player's left
/** Turn the phone about its own screen axis like a steering wheel, clockwise as the player sees it. */
const wheelTurn = (pose: M3, deg: number): M3 => mul(pose, rotZ(-deg));
/** Roll the phone about its own long axis, right side down. */
const rollRight = (pose: M3, deg: number): M3 => mul(pose, rotY(deg));
/** Turn the whole phone to the right about the true vertical. */
const turnRight = (pose: M3, deg: number): M3 => mul(rotZ(-deg), pose);
// Under-arm bowling grips: phone hanging from the hand, top end down.
const HANG_SCREEN_FORWARD = rotX(-90);
const HANG_SCREEN_LEFT: M3 = [[0, 0, -1], [1, 0, 0], [0, -1, 0]];

function orientationOf(R: M3, screenAngle = 0, timestampMs?: number) {
  const up = toPhone(R, [0, 0, 1]);
  const sgn = up[2] < 0 ? -1 : 1;
  const cosBeta = sgn * Math.hypot(up[0], up[2]);
  return {
    alpha: 0,
    beta: Math.atan2(up[1], cosBeta) / D2R,
    gamma: Math.atan2(-up[0] * sgn, Math.abs(up[2])) / D2R,
    screenAngle,
    timestampMs,
  };
}

function motionEventOf(R: M3, platform: Platform, turnRateWorld: V3 = [0, 0, 0], accelWorld: V3 = [0, 0, 0]): DeviceMotionLike {
  const sign = platform === 'ios' ? -1 : 1;
  const a = toPhone(R, accelWorld);
  const ag = toPhone(R, [accelWorld[0], accelWorld[1], accelWorld[2] + G]);
  const w = toPhone(R, turnRateWorld);
  return {
    acceleration: { x: sign * a[0], y: sign * a[1], z: sign * a[2] },
    accelerationIncludingGravity: { x: sign * ag[0], y: sign * ag[1], z: sign * ag[2] },
    // Browsers report the rates about the phone's X / Y / Z axes as alpha / beta / gamma.
    rotationRate: { alpha: w[0], beta: w[1], gamma: w[2] },
    interval: 16,
  };
}

/** A phone being driven through time. */
class SimPhone {
  public readonly engine: MotionFusionEngine;
  public t = 0;
  public lastTilt: CalibratedTilt | null = null;
  public swings: SwingResult[] = [];

  constructor(public platform: Platform, public pose: M3, public screenAngle = 0) {
    this.engine = new MotionFusionEngine(platform);
  }

  /** One 16 ms sensor frame. */
  frame(profile: SwingProfile, turnRateWorld: V3 = [0, 0, 0], accelWorld: V3 = [0, 0, 0], extraPhoneRate: V3 = [0, 0, 0]): SwingResult | null {
    this.t += 16;
    this.lastTilt = this.engine.processOrientation(orientationOf(this.pose, this.screenAngle, this.t));
    const ev = motionEventOf(this.pose, this.platform, turnRateWorld, accelWorld);
    ev.rotationRate = {
      alpha: (ev.rotationRate!.alpha ?? 0) + extraPhoneRate[0],
      beta: (ev.rotationRate!.beta ?? 0) + extraPhoneRate[1],
      gamma: (ev.rotationRate!.gamma ?? 0) + extraPhoneRate[2],
    };
    const res = this.engine.processMotion(motionSampleFromEvent(ev, this.t), profile);
    if (res) this.swings.push(res);
    return res;
  }

  /** Hold still (with a little hand tremor) so the engine learns the pose. */
  settle(profile: SwingProfile, frames = 40): void {
    for (let i = 0; i < frames; i++) {
      this.frame(profile, [Math.sin(i) * 3, Math.cos(i) * 3, Math.sin(i * 0.4) * 2], [Math.sin(i * 0.7) * 0.2, 0, Math.cos(i * 0.5) * 0.2]);
    }
  }

  /** Hold a new pose until the smoothed tilt has caught up. */
  holdPose(pose: M3, profile: SwingProfile = 'generic', frames = 30): CalibratedTilt {
    this.pose = pose;
    for (let i = 0; i < frames; i++) this.frame(profile);
    return this.lastTilt!;
  }
}

const BOTH: Platform[] = ['android', 'ios'];

describe('Motion engine: sensor conventions', () => {
  it('reads rotationRate alpha / beta / gamma as the rates about the phone X / Y / Z axes', () => {
    const sample = motionSampleFromEvent(
      { rotationRate: { alpha: 11, beta: 22, gamma: 33 }, acceleration: { x: 1, y: 2, z: 3 }, interval: 16 },
      500
    );
    expect([sample.rotX, sample.rotY, sample.rotZ]).toEqual([11, 22, 33]);
    expect([sample.ax, sample.ay, sample.az]).toEqual([1, 2, 3]);
    expect(sample.timestampMs).toBe(500);
  });

  it('treats the empty motion events desktop browsers fire as "no sensor"', () => {
    const empty = motionSampleFromEvent(
      {
        acceleration: { x: null, y: null, z: null },
        accelerationIncludingGravity: { x: null, y: null, z: null },
        rotationRate: { alpha: null, beta: null, gamma: null },
      },
      1
    );
    expect(motionSampleHasData(empty)).toBe(false);
    expect(motionSampleHasData(motionSampleFromEvent({ rotationRate: { alpha: 0, beta: 0, gamma: 0 } }, 1))).toBe(true);
  });

  it('works out the iPhone / Android acceleration sign by itself, even when told the wrong platform', () => {
    for (const platform of BOTH) {
      // Deliberately construct the engine with the opposite platform guess.
      const phone = new SimPhone(platform, tiltedBack(40));
      phone.engine.setPlatform(platform === 'ios' ? 'android' : 'ios');
      phone.engine.reset();
      phone.settle('generic', 30);
      expect(phone.engine.getAccelSign()).toBe(platform === 'ios' ? -1 : 1);
      const up = phone.engine.getUpVector();
      const trueUp = toPhone(phone.pose, [0, 0, 1]);
      for (let i = 0; i < 3; i++) expect(up[i]).toBeCloseTo(trueUp[i], 1);
    }
  });

  it('never fires a swing during 1,000 frames of hand tremor in a sofa slouch, on either platform', () => {
    for (const platform of BOTH) {
      for (const profile of ['bowling', 'tennis', 'reflex', 'dice'] as SwingProfile[]) {
        const phone = new SimPhone(platform, rollRight(tiltedBack(45), 8));
        for (let i = 0; i < 1000; i++) {
          phone.frame(
            profile,
            [Math.sin(i) * 9, Math.cos(i) * 7, Math.sin(i * 0.4) * 6],
            [Math.sin(i * 0.7) * 0.4, Math.cos(i * 0.5) * 0.35, Math.sin(i * 0.3) * 0.3]
          );
        }
        expect(phone.swings.length, `${platform} ${profile}`).toBe(0);
      }
    }
  });
});

describe('Motion engine: tilt steering and aiming in any grip', () => {
  it('centres on the pose held when zeroed, ignores tremor, and steers right when the right side dips', () => {
    const phone = new SimPhone('android', rollRight(tiltedBack(50), 6));
    phone.settle('generic', 10);
    phone.engine.recenter();

    const tremor = phone.holdPose(rollRight(tiltedBack(52), 9));
    expect(tremor.steerX).toBe(0);
    expect(tremor.aimY).toBe(0);

    const right = phone.holdPose(rollRight(tiltedBack(50), 36));
    expect(right.steerX).toBeGreaterThan(0.65);
    const left = phone.holdPose(rollRight(tiltedBack(50), -24));
    expect(left.steerX).toBeLessThan(-0.65);
  });

  it('steers like a wheel when the phone is held upright, where plain tilt angles break down', () => {
    const phone = new SimPhone('ios', UPRIGHT);
    phone.settle('generic', 10);
    phone.engine.recenter();
    expect(phone.holdPose(wheelTurn(UPRIGHT, 30)).steerX).toBeGreaterThan(0.65);
    expect(phone.holdPose(wheelTurn(UPRIGHT, -30)).steerX).toBeLessThan(-0.65);
    // Leaning the upright phone a little further back must not steer at all.
    expect(Math.abs(phone.holdPose(tiltedBack(100)).steerX)).toBeLessThan(0.05);
  });

  it('steers correctly in landscape, with the screen rotated or with rotation lock on', () => {
    // Screen rotated (angle 90), phone lying fairly flat like a tray.
    const rotated = new SimPhone('android', mul(rotX(20), LANDSCAPE), 90);
    rotated.settle('generic', 10);
    rotated.engine.recenter();
    // Right hand lower = steer right.
    expect(rotated.holdPose(mul(rotY(28), mul(rotX(20), LANDSCAPE))).steerX).toBeGreaterThan(0.65);
    expect(rotated.holdPose(mul(rotY(-28), mul(rotX(20), LANDSCAPE))).steerX).toBeLessThan(-0.65);

    // Rotation lock: the screen still says portrait (angle 0) but the phone is held up as a wheel.
    const wheelPose = mul(rotX(60), LANDSCAPE);
    const locked = new SimPhone('ios', wheelPose, 0);
    locked.settle('generic', 10);
    locked.engine.recenter();
    expect(locked.holdPose(mul(wheelPose, rotZ(-30))).steerX).toBeGreaterThan(0.6);
    expect(locked.holdPose(mul(wheelPose, rotZ(30))).steerX).toBeLessThan(-0.6);
  });

  it('aims up when the top end is raised, smoothly through upright with no jump', () => {
    const phone = new SimPhone('android', tiltedBack(45));
    phone.settle('generic', 10);
    phone.engine.recenter();
    expect(phone.holdPose(tiltedBack(72)).aimY).toBeGreaterThan(0.65);
    expect(phone.holdPose(tiltedBack(20)).aimY).toBeLessThan(-0.65);

    // Zero near upright, then tip past vertical: the reading keeps increasing instead of folding back.
    const upright = new SimPhone('ios', tiltedBack(80));
    upright.settle('generic', 10);
    upright.engine.recenter();
    const a = upright.holdPose(tiltedBack(92)).rawPitchDeg;
    const b = upright.holdPose(tiltedBack(104)).rawPitchDeg;
    expect(a).toBeGreaterThan(8);
    expect(b).toBeGreaterThan(a + 8);
  });

  it('zeroes on the first real reading when a game starts before any sensor data has arrived', () => {
    // Regression: zeroing with no data used to lock in "flat, 45 degrees back" as centre.
    const phone = new SimPhone('android', rollRight(tiltedBack(20), 12));
    phone.engine.recenter({ soft: true });
    const first = phone.holdPose(rollRight(tiltedBack(20), 12));
    expect(first.steerX).toBe(0);
    expect(first.aimY).toBe(0);
    expect(Math.abs(first.rawRollDeg)).toBeLessThan(1);
    expect(Math.abs(first.rawPitchDeg)).toBeLessThan(1);
  });

  it('does not accept a wildly rolled phone as centre for an automatic zero, but does for a manual one', () => {
    const auto = new SimPhone('android', rollRight(tiltedBack(30), 50));
    auto.settle('generic', 10);
    auto.engine.recenter({ soft: true });
    expect(auto.holdPose(rollRight(tiltedBack(30), 50)).steerX).toBeGreaterThan(0.4);

    const manual = new SimPhone('android', rollRight(tiltedBack(30), 50));
    manual.settle('generic', 10);
    manual.engine.recenter();
    expect(manual.holdPose(rollRight(tiltedBack(30), 50)).steerX).toBe(0);
  });

  it('still gives tilt on phones that send motion data but no orientation events', () => {
    const engine = new MotionFusionEngine('android');
    const pose = rollRight(tiltedBack(40), 0);
    let t = 0;
    const feed = (R: M3, frames: number): CalibratedTilt => {
      let tilt = engine.processGravityTilt(0, t);
      for (let i = 0; i < frames; i++) {
        t += 16;
        engine.processMotion(motionSampleFromEvent(motionEventOf(R, 'android'), t), 'generic');
        tilt = engine.processGravityTilt(0, t);
      }
      return tilt;
    };
    feed(pose, 10);
    engine.recenter();
    expect(feed(rollRight(tiltedBack(40), 30), 30).steerX).toBeGreaterThan(0.65);
  });
});

describe('Motion engine: swings', () => {
  const sideSwing = (platform: Platform, pose: M3, turnRightDegPerSec: number): SwingResult | null => {
    const phone = new SimPhone(platform, pose);
    phone.settle('tennis');
    let heading = 0;
    for (let f = 0; f < 12; f++) {
      const env = Math.sin(((f + 1) / 12) * Math.PI);
      const rate = turnRightDegPerSec * env;
      heading += rate * 0.016;
      phone.pose = turnRight(pose, heading);
      // Turning right about the vertical is a negative rate about world Z; the hand is also
      // accelerating along the swing.
      phone.frame('tennis', [0, 0, -rate], [Math.sign(turnRightDegPerSec) * 14 * env, 6 * env, 0]);
    }
    return phone.swings[0] ?? null;
  };

  it('reads a tennis swing to the right as a forehand and to the left as a backhand, flat or upright, on both platforms', () => {
    for (const platform of BOTH) {
      for (const [name, pose] of [['flat', tiltedBack(20)], ['upright', UPRIGHT], ['edge-on', rollRight(UPRIGHT, 80)]] as Array<[string, M3]>) {
        const fore = sideSwing(platform, pose, 420);
        const back = sideSwing(platform, pose, -420);
        expect(fore?.kind, `${platform} ${name}`).toBe('tennis_forehand');
        expect(fore!.direction, `${platform} ${name}`).toBeGreaterThan(0.4);
        expect(back?.kind, `${platform} ${name}`).toBe('tennis_backhand');
        expect(back!.direction, `${platform} ${name}`).toBeLessThan(-0.4);
      }
    }
  });

  it('reads an upward flick as a lob on both platforms', () => {
    for (const platform of BOTH) {
      const phone = new SimPhone(platform, tiltedBack(30));
      phone.settle('tennis');
      for (let f = 0; f < 12; f++) {
        const env = Math.sin(((f + 1) / 12) * Math.PI);
        // Lifting the hand straight up while the top end rises.
        phone.frame('tennis', [220 * env, 0, 0], [0, 1 * env, 19 * env]);
      }
      expect(phone.swings[0]?.kind, platform).toBe('tennis_lob');
      expect(phone.swings[0]?.isLob, platform).toBe(true);
    }
  });

  it('responds to a tennis swing within 80 ms at every sensitivity', () => {
    for (const sens of ['gentle', 'standard', 'pro'] as const) {
      const phone = new SimPhone('ios', tiltedBack(30));
      phone.engine.setSensitivity(sens);
      phone.settle('tennis');
      const start = phone.t;
      let firedAfter = -1;
      for (let f = 0; f < 8 && firedAfter < 0; f++) {
        if (phone.frame('tennis', [0, 0, -300], [17, 4, 0])) firedAfter = phone.t - start;
      }
      expect(firedAfter, sens).toBeGreaterThan(0);
      expect(firedAfter, sens).toBeLessThanOrEqual(80);
    }
  });

  it('fires a Quick Draw flick instantly and ignores the follow-through', () => {
    const phone = new SimPhone('android', tiltedBack(10));
    phone.settle('reflex');
    const first = phone.frame('reflex', [300, 0, 0], [0, 3, 15]);
    expect(first?.kind).toBe('reflex_flick');
    // Deceleration over the next 80 ms must not fire a second draw.
    for (let f = 0; f < 5; f++) expect(phone.frame('reflex', [-260, 0, 0], [0, -3, -16])).toBeNull();
  });

  /**
   * An under-arm bowling swing: the arm swings forward about the player's right-hand axis while the
   * thumb holds the ball, then lets go.
   */
  const bowl = (
    platform: Platform,
    grip: M3,
    opts: { peakRate: number; veerRight?: number; twist?: number; frames?: number }
  ): { released: SwingResult | null; phone: SimPhone } => {
    const phone = new SimPhone(platform, grip);
    phone.settle('bowling');
    phone.engine.beginHold(phone.t);
    let angle = -35; // arm starts behind the body
    const frames = opts.frames ?? 14;
    for (let f = 0; f < frames; f++) {
      const env = Math.sin(((f + 1) / (frames + 1)) * Math.PI);
      const rate = opts.peakRate * env;
      angle += rate * 0.016;
      phone.pose = mul(rotX(angle), grip);
      const armM = 0.65;
      const w = rate * D2R;
      // Centripetal acceleration points up the arm; the hand may also veer sideways.
      const up: V3 = [0, Math.sin(angle * D2R), Math.cos(angle * D2R)];
      const accel: V3 = [(opts.veerRight ?? 0) * env, up[1] * w * w * armM, up[2] * w * w * armM];
      phone.frame('bowling', [rate, 0, 0], accel, [0, (opts.twist ?? 0) * env, 0]);
    }
    return { released: phone.engine.releaseHold('bowling', phone.t + 4), phone };
  };

  it('never throws when the grip is released without a swing', () => {
    for (const platform of BOTH) {
      const phone = new SimPhone(platform, HANG_SCREEN_FORWARD);
      phone.settle('bowling');
      phone.engine.beginHold(phone.t);
      phone.settle('bowling', 12);
      expect(phone.engine.releaseHold('bowling', phone.t + 4)).toBeNull();
      expect(phone.swings.length).toBe(0);
    }
  });

  it('never throws on the backswing while the grip is held, only on release', () => {
    const { phone, released } = bowl('ios', HANG_SCREEN_FORWARD, { peakRate: 240 });
    expect(phone.swings.filter((s) => s !== released).length).toBe(0);
    expect(released?.kind).toBe('bowling');
  });

  it('gives a harder swing more power, and a straight swing a straight line, in either hand grip on both platforms', () => {
    for (const platform of BOTH) {
      for (const [name, grip] of [['screen forward', HANG_SCREEN_FORWARD], ['screen sideways', HANG_SCREEN_LEFT]] as Array<[string, M3]>) {
        const gentle = bowl(platform, grip, { peakRate: 170 }).released;
        const hard = bowl(platform, grip, { peakRate: 420 }).released;
        expect(gentle, `${platform} ${name}`).not.toBeNull();
        expect(hard, `${platform} ${name}`).not.toBeNull();
        expect(hard!.power, `${platform} ${name}`).toBeGreaterThan(gentle!.power + 0.2);
        expect(Math.abs(hard!.direction), `${platform} ${name}`).toBeLessThan(0.08);
        expect(Math.abs(hard!.spin), `${platform} ${name}`).toBeLessThan(0.15);
      }
    }
  });

  it('sends the ball the way the hand veers, in either hand grip on both platforms', () => {
    for (const platform of BOTH) {
      for (const [name, grip] of [['screen forward', HANG_SCREEN_FORWARD], ['screen sideways', HANG_SCREEN_LEFT]] as Array<[string, M3]>) {
        const right = bowl(platform, grip, { peakRate: 330, veerRight: 8 }).released;
        const left = bowl(platform, grip, { peakRate: 330, veerRight: -8 }).released;
        expect(right!.direction, `${platform} ${name}`).toBeGreaterThan(0.15);
        expect(left!.direction, `${platform} ${name}`).toBeLessThan(-0.15);
      }
    }
  });

  it('turns a wrist twist at release into hook spin of the matching side', () => {
    for (const platform of BOTH) {
      const hookRight = bowl(platform, HANG_SCREEN_FORWARD, { peakRate: 330, twist: 300 }).released;
      const hookLeft = bowl(platform, HANG_SCREEN_FORWARD, { peakRate: 330, twist: -300 }).released;
      expect(hookRight!.spin, platform).toBeGreaterThan(0.4);
      expect(hookLeft!.spin, platform).toBeLessThan(-0.4);
    }
  });

  it('lets a full-speed whip through for players who forget to let go, and that ends the hold', () => {
    const phone = new SimPhone('android', HANG_SCREEN_FORWARD);
    phone.settle('bowling');
    phone.engine.beginHold(phone.t);
    let angle = -35;
    for (let f = 0; f < 40 && phone.swings.length === 0; f++) {
      const env = Math.min(1, f / 20);
      const rate = 520 * env;
      angle += rate * 0.016;
      phone.pose = mul(rotX(angle), HANG_SCREEN_FORWARD);
      const w = rate * D2R;
      phone.frame('bowling', [rate, 0, 0], [0, Math.sin(angle * D2R) * w * w * 0.65, Math.cos(angle * D2R) * w * w * 0.65]);
    }
    expect(phone.swings.length).toBe(1);
    // The hold is over: lifting the thumb afterwards must not throw a second ball.
    expect(phone.engine.releaseHold('bowling', phone.t + 700)).toBeNull();
  });

  it('detects a dice shake and a tug pull', () => {
    for (const profile of ['dice', 'tug', 'fishing', 'bat'] as SwingProfile[]) {
      const phone = new SimPhone('ios', tiltedBack(30));
      phone.settle(profile);
      for (let f = 0; f < 10; f++) {
        const env = Math.sin(((f + 1) / 10) * Math.PI);
        phone.frame(profile, [120 * env, 0, 0], [0, -13 * env, 9 * env]);
      }
      expect(phone.swings.length, profile).toBe(1);
    }
  });
});

describe('Motion engine: one real swing is one swing', () => {
  /** A burst of motion lasting `frames` frames (16 ms each), in the given direction. */
  const burst = (phone: SimPhone, profile: SwingProfile, sign: number, frames = 10): void => {
    for (let f = 0; f < frames; f++) {
      const env = Math.sin(((f + 1) / frames) * Math.PI);
      phone.frame(profile, [sign * 150 * env, 0, 0], [0, sign * -14 * env, sign * 10 * env]);
    }
  };
  const rest = (phone: SimPhone, profile: SwingProfile, ms: number): void => {
    for (let t = 0; t < ms; t += 16) phone.frame(profile, [0, 0, 0], [0, 0, 0]);
  };

  it('does not count the stop at the end of a tug yank or a tennis swing as a second one', () => {
    // The servers punish extra swings (tug: off-beat slip, tennis: flailing), so the jolt of the arm
    // stopping 150-300 ms after the swing must stay silent.
    for (const profile of ['tug', 'tennis', 'bat'] as SwingProfile[]) {
      for (const gapMs of [60, 140, 220]) {
        const phone = new SimPhone('ios', tiltedBack(30));
        phone.settle(profile);
        burst(phone, profile, 1);
        rest(phone, profile, gapMs);
        burst(phone, profile, -1); // arm stops / comes back
        expect(phone.swings.length, `${profile}, stop after ${gapMs} ms`).toBe(1);
      }
    }
  });

  it('is ready again for the next beat or the next ball', () => {
    // Tug pulses come every 0.87 s; a second deliberate yank on the next pulse must register.
    for (const [profile, nextMs] of [['tug', 700], ['tennis', 900], ['bat', 900]] as Array<[SwingProfile, number]>) {
      const phone = new SimPhone('android', tiltedBack(30));
      phone.settle(profile);
      burst(phone, profile, 1);
      rest(phone, profile, nextMs);
      burst(phone, profile, 1);
      expect(phone.swings.length, profile).toBe(2);
    }
  });
});

describe('Motion engine: live pose for the TV', () => {
  // Room frame used by the TV: [right, up, toward the TV]. The simulator's world is [east, north, up]
  // with the TV to the north, so a phone axis (a column of the pose matrix) maps as [x, z, y].
  const truth = (R: M3): { axis: V3; face: V3 } => ({
    axis: [R[0][1], R[2][1], R[1][1]],
    face: [R[0][2], R[2][2], R[1][2]],
  });
  const angle = (a: readonly number[], b: readonly number[]): number =>
    (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;

  /** Turn the phone to the right about the vertical with a smooth rate profile, like a real swing. */
  const sweepRight = (phone: SimPhone, base: M3, peakDegPerSec: number, frames: number, onFrame?: () => void): number => {
    let heading = 0;
    for (let f = 0; f < frames; f++) {
      const rate = peakDegPerSec * Math.sin(((f + 1) / frames) * Math.PI);
      heading += rate * 0.016;
      phone.pose = turnRight(base, heading);
      phone.frame('bat', [0, 0, -rate]);
      onFrame?.();
    }
    return heading;
  };

  it('has no pose before the first sensor reading', () => {
    expect(new MotionFusionEngine('ios').getPose()).toBeNull();
  });

  it('reports where the top of the phone points and where the screen faces, in any grip, on both platforms', () => {
    for (const platform of BOTH) {
      for (const pose of [FLAT, tiltedBack(30), tiltedBack(60), tiltedBack(90), rollRight(tiltedBack(45), 30)]) {
        const phone = new SimPhone(platform, pose);
        phone.settle('bat');
        const live = phone.engine.getPose()!;
        expect(angle(live.axis, truth(pose).axis), `${platform} axis`).toBeLessThan(3);
        expect(angle(live.face, truth(pose).face), `${platform} face`).toBeLessThan(3);
      }
    }
  });

  it('stays locked to the hand through a full-speed swing, frame by frame', () => {
    for (const platform of BOTH) {
      const base = tiltedBack(35);
      const phone = new SimPhone(platform, base);
      phone.settle('bat');
      let worst = 0;
      const turned = sweepRight(phone, base, 1100, 22, () => {
        worst = Math.max(worst, angle(phone.engine.getPose()!.axis, truth(phone.pose).axis));
      });
      expect(turned).toBeGreaterThan(200); // more than half a turn, like a real bat swing
      expect(worst, platform).toBeLessThan(4);
    }
  });

  it('follows the bat being raised and lowered while waiting for the pitch', () => {
    const phone = new SimPhone('ios', tiltedBack(20));
    phone.settle('bat');
    for (const lift of [40, 75, 90, 60, 10]) {
      phone.holdPose(tiltedBack(lift), 'bat', 6);
      expect(angle(phone.engine.getPose()!.axis, truth(tiltedBack(lift)).axis), `lift ${lift}`).toBeLessThan(3);
    }
  });

  it('does not wander while the phone is held still for a minute', () => {
    const phone = new SimPhone('android', tiltedBack(50));
    phone.settle('bat', 3750); // 60 s of hand tremor
    expect(angle(phone.engine.getPose()!.axis, truth(tiltedBack(50)).axis)).toBeLessThan(3);
  });

  it('keeps its heading at the automatic zero, and takes a new one on a manual Zero or a Ready tap', () => {
    const phone = new SimPhone('ios', FLAT);
    phone.settle('bat');
    sweepRight(phone, FLAT, 300, 30); // now pointing well to the right of the TV
    const right = phone.engine.getPose()!.axis;
    expect(right[0]).toBeGreaterThan(0.9);

    phone.engine.recenter({ soft: true });
    phone.frame('bat');
    expect(angle(phone.engine.getPose()!.axis, right)).toBeLessThan(2);

    phone.engine.recenter();
    phone.frame('bat');
    expect(angle(phone.engine.getPose()!.axis, [0, 0, 1])).toBeLessThan(2);

    sweepRight(phone, phone.pose, 300, 30);
    expect(phone.engine.getPose()!.axis[0]).toBeGreaterThan(0.9);
    phone.engine.zeroHeading();
    phone.frame('bat');
    expect(angle(phone.engine.getPose()!.axis, [0, 0, 1])).toBeLessThan(2);
  });
});

describe('Motion engine: bowls and casts teach the phone where the TV is', () => {
  // The simulator's world is [east, north, up] with the TV to the north. A player facing the TV
  // swings their arm in the north / up plane, which is a rotation about the east axis.
  const yawOf = (axis: readonly number[]): number => (Math.atan2(axis[0], axis[2]) * 180) / Math.PI;
  /** How far to the right of the real TV the engine believes the TV to be, in degrees. */
  const beliefError = (phone: SimPhone): number => {
    const R = phone.pose;
    const trueAxis: V3 = [R[0][1], R[2][1], R[1][1]];
    let d = yawOf(trueAxis) - yawOf(phone.engine.getPose()!.axis);
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    return d;
  };

  /** A phone on an arm. `armAngle` 0 = as gripped, positive = swung forward and up toward the TV. */
  class Arm {
    public angle = 0;
    constructor(public phone: SimPhone, public grip: M3, public profile: SwingProfile) {}
    /** Swing to `toAngle` with a smooth speed profile peaking at `peakRate` deg/s. */
    swing(toAngle: number, peakRate: number, onFrame?: () => void): void {
      const span = toAngle - this.angle;
      const frames = Math.max(3, Math.round(Math.abs(span) / (peakRate * 0.016 * (2 / Math.PI))));
      let envSum = 0;
      for (let f = 0; f < frames; f++) envSum += Math.sin(((f + 0.5) / frames) * Math.PI);
      for (let f = 0; f < frames; f++) {
        const step = (span * Math.sin(((f + 0.5) / frames) * Math.PI)) / envSum;
        this.angle += step;
        this.phone.pose = mul(rotX(this.angle), this.grip);
        this.phone.frame(this.profile, [step / 0.016, 0, 0]);
        onFrame?.();
      }
    }
    rest(frames = 25, onFrame?: () => void): void {
      for (let f = 0; f < frames; f++) {
        this.phone.frame(this.profile);
        onFrame?.();
      }
    }
    /** One bowl: back-swing, forward swing, let go near the front, follow through, lower the arm. */
    bowl(): SwingResult | null {
      this.phone.engine.beginHold(this.phone.t);
      this.swing(-40, 150);
      this.swing(35, 520);
      const res = this.phone.engine.releaseHold('bowling', this.phone.t + 4);
      this.swing(55, 200);
      this.rest();
      this.swing(0, 110);
      this.rest(10);
      return res;
    }
    /** One cast: rod up and back over the shoulder, then flicked forward. */
    cast(): void {
      this.swing(60, 140);
      this.swing(-25, 620);
      this.rest();
      this.swing(0, 110);
      this.rest(10);
    }
  }

  /** A player who really faces the TV, but whose phone was zeroed while turned `offBy` degrees right. */
  const start = (platform: Platform, offBy: number, profile: SwingProfile, tilt = 15): Arm => {
    const grip = turnRight(tiltedBack(tilt), offBy);
    const phone = new SimPhone(platform, grip);
    phone.settle(profile);
    return new Arm(phone, grip, profile);
  };

  it('starts out wrong by however far the player was turned when the phone was zeroed', () => {
    const arm = start('ios', 60, 'bowling');
    expect(beliefError(arm.phone)).toBeGreaterThan(57);
    expect(beliefError(arm.phone)).toBeLessThan(63);
  });

  it('pulls a badly wrong start most of the way in on the first bowl and settles within three, on both platforms', () => {
    for (const platform of BOTH) {
      for (const offBy of [60, -75, 100]) {
        const arm = start(platform, offBy, 'bowling');
        expect(arm.bowl(), `${platform} ${offBy}`).not.toBeNull();
        expect(Math.abs(beliefError(arm.phone)), `${platform} ${offBy} after 1`).toBeLessThan(Math.abs(offBy) - 30);
        arm.bowl();
        arm.bowl();
        // One bowl corrects at most 45 degrees, so the worst start here needs the third to get close.
        expect(Math.abs(beliefError(arm.phone)), `${platform} ${offBy} after 3`).toBeLessThan(offBy === 100 ? 14 : 12);
        arm.bowl();
        expect(Math.abs(beliefError(arm.phone)), `${platform} ${offBy} after 4`).toBeLessThan(11);
      }
    }
  });

  it('leaves a good start alone, bowl after bowl', () => {
    const arm = start('android', 5, 'bowling');
    const before = beliefError(arm.phone);
    for (let i = 0; i < 6; i++) arm.bowl();
    expect(Math.abs(beliefError(arm.phone) - before)).toBeLessThan(1.5);
  });

  it('works the same in a hanging bowling grip, where the top end points at the floor', () => {
    // Screen toward the player's leg: zeroed like this the phone believes the TV is a quarter turn away.
    const phone = new SimPhone('ios', HANG_SCREEN_LEFT);
    phone.settle('bowling');
    const arm = new Arm(phone, HANG_SCREEN_LEFT, 'bowling');
    const pointing = (): number => {
      // Bring the arm forward and level so the top end (hanging below the hand) has a direction to read.
      arm.swing(50, 110);
      arm.rest(5);
      const e = Math.abs(beliefError(phone));
      arm.swing(0, 110);
      arm.rest(5);
      return e;
    };
    expect(pointing()).toBeGreaterThan(60);
    for (let i = 0; i < 4; i++) arm.bowl();
    expect(pointing()).toBeLessThan(15);
  });

  it('eases the correction in, so the picture on the TV never jumps', () => {
    const arm = start('ios', 70, 'bowling');
    let last = beliefError(arm.phone);
    let biggestStep = 0;
    const watch = (): void => {
      const now = beliefError(arm.phone);
      biggestStep = Math.max(biggestStep, Math.abs(now - last));
      last = now;
    };
    arm.phone.engine.beginHold(arm.phone.t);
    arm.swing(-40, 150, watch);
    arm.swing(35, 520, watch);
    arm.phone.engine.releaseHold('bowling', arm.phone.t + 4);
    arm.swing(55, 200, watch);
    arm.rest(40, watch);
    expect(70 - Math.abs(last)).toBeGreaterThan(30); // it did correct
    expect(biggestStep).toBeLessThan(8); // degrees per 16 ms frame
  });

  it('is not fooled by letting go on the back-swing', () => {
    const arm = start('android', 20, 'bowling');
    const before = beliefError(arm.phone);
    arm.phone.engine.beginHold(arm.phone.t);
    arm.swing(-60, 420);
    arm.phone.engine.releaseHold('bowling', arm.phone.t + 4);
    arm.rest();
    arm.swing(0, 110);
    arm.rest();
    expect(Math.abs(beliefError(arm.phone) - before)).toBeLessThan(1.5);
  });

  it('learns from a fishing cast too, which turns the other way', () => {
    for (const platform of BOTH) {
      const arm = start(platform, -55, 'fishing', 40);
      arm.cast();
      expect(arm.phone.swings.length, platform).toBeGreaterThan(0);
      expect(Math.abs(beliefError(arm.phone)), `${platform} after 1`).toBeLessThan(30);
      arm.cast();
      arm.cast();
      expect(Math.abs(beliefError(arm.phone)), platform).toBeLessThan(14);
    }
  });

  it('is not fooled by yanking the rod up to hook or reel a fish, however often', () => {
    const arm = start('ios', 40, 'fishing', 30);
    const before = beliefError(arm.phone);
    for (let i = 0; i < 6; i++) {
      arm.swing(50, 420); // sharp yank up and back
      arm.rest(8);
      arm.swing(0, 90); // rod eased back down
      arm.rest(8);
    }
    expect(arm.phone.swings.length).toBeGreaterThan(2);
    // Easing the rod back down is itself a gentle move toward the TV, so it may only ever help.
    expect(Math.abs(beliefError(arm.phone))).toBeLessThanOrEqual(Math.abs(before) + 1.5);
  });

  it('never moves the heading for golf, tennis or bat swings, which cannot say where the TV is', () => {
    // Golf: an arm swing like a bowl, but golfers stand side-on to the screen.
    const golfer = start('ios', 50, 'golf');
    const golfBefore = beliefError(golfer.phone);
    for (let i = 0; i < 3; i++) {
      golfer.phone.engine.beginHold(golfer.phone.t);
      golfer.swing(-40, 150);
      golfer.swing(35, 520);
      expect(golfer.phone.engine.releaseHold('golf', golfer.phone.t + 4)).not.toBeNull();
      golfer.rest();
      golfer.swing(0, 110);
      golfer.rest(10);
    }
    expect(Math.abs(beliefError(golfer.phone) - golfBefore)).toBeLessThan(1.5);

    // Racket and bat: the same arm movement must change nothing either.
    for (const profile of ['tennis', 'bat'] as SwingProfile[]) {
      const player = start('android', 50, profile);
      const before = beliefError(player.phone);
      for (let i = 0; i < 3; i++) {
        player.swing(-40, 150);
        player.swing(35, 700);
        player.rest();
        player.swing(0, 110);
        player.rest(10);
      }
      expect(player.phone.swings.length, profile).toBeGreaterThan(0);
      expect(Math.abs(beliefError(player.phone) - before), profile).toBeLessThan(1.5);
    }
  });

  it('starts afresh on a Zero or Ready tap, dropping any correction still being eased in', () => {
    const arm = start('ios', 80, 'bowling');
    arm.phone.engine.beginHold(arm.phone.t);
    arm.swing(-40, 150);
    arm.swing(35, 520);
    arm.phone.engine.releaseHold('bowling', arm.phone.t + 4);
    arm.rest(5); // the swing has been read, the correction has barely begun
    arm.phone.engine.zeroHeading();
    arm.rest(2);
    const fresh = beliefError(arm.phone);
    arm.rest(40);
    expect(Math.abs(beliefError(arm.phone) - fresh)).toBeLessThan(0.5);
  });
});

describe('Server tennis placement', () => {
  it('places 1v1 Wii Tennis shots accurately into Left vs Right corners and sprints defenders across the court', () => {
    const players: PlayerProfile[] = [0, 1].map((i) => ({
      id: `tp_${i}`,
      name: `P${i + 1}`,
      avatarId: 'joy',
      hatId: 'santa',
      color: i === 0 ? '#E63946' : '#2563EB',
      colorLight: '#fff',
      colorDark: '#000',
      connected: true,
      isVip: i === 0,
      isBot: false,
      ready: true,
      sessionScore: 0,
      wins: 0,
      joinedAt: 100 + i,
    }));

    const tennis = createGame('tennis', players, { introDuration: 0, durationOverride: 30 });
    tennis.init();
    tennis.skipIntro();

    // Advance until serve ball enters sweet spot
    for (let i = 0; i < 45; i++) {
      const snap = tennis.getSnapshot();
      const b = snap.state.ball as { inWindow: boolean; progress: number; targetPlayerId: string };
      if (b.inWindow && b.progress >= 0.82) {
        // Swing sharp LEFT cross-court!
        tennis.handleInput(b.targetPlayerId, {
          type: 'swing',
          dir: -0.95,
          power: 0.92,
          spin: 0.5,
          stroke: 'backhand',
        });
        break;
      }
      tennis.step(0.05);
    }

    const afterLeft = tennis.getSnapshot().state.ball as { targetX: number; shotType: string; speedMph: number };
    expect(afterLeft.targetX).toBeLessThan(0.32);
    expect(afterLeft.speedMph).toBeGreaterThanOrEqual(85);

    // Advance until opponent receives and swings sharp RIGHT!
    for (let i = 0; i < 45; i++) {
      const snap = tennis.getSnapshot();
      const b = snap.state.ball as { inWindow: boolean; progress: number; targetPlayerId: string };
      if (b.inWindow && b.progress >= 0.82) {
        tennis.handleInput(b.targetPlayerId, {
          type: 'swing',
          dir: 0.95,
          power: 0.88,
          spin: -0.6,
          stroke: 'forehand',
        });
        break;
      }
      tennis.step(0.05);
    }

    const afterRight = tennis.getSnapshot().state.ball as { targetX: number; shotType: string };
    expect(afterRight.targetX).toBeGreaterThan(0.68);
  });
});
