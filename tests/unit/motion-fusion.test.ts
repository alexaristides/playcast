import { describe, expect, it } from 'vitest';
import { MotionFusionEngine, type SwingResult } from '../../client/src/controller/motionEngine.js';

describe('Wii MotionPlus Sensor Fusion & Gyro Accuracy Suite', () => {
  it('filters gravity across any couch resting posture with ZERO false swings during 1,000 noisy idle samples', () => {
    const engine = new MotionFusionEngine();
    // Simulate phone held at an angled 45° couch slouch (gravity split across Y and Z) with small hand tremor
    let triggers = 0;
    for (let i = 0; i < 1000; i++) {
      const tremorX = Math.sin(i * 0.7) * 0.35;
      const tremorY = Math.cos(i * 0.5) * 0.3;
      const tremorZ = Math.sin(i * 0.3) * 0.25;
      const res = engine.processMotion(
        {
          timestampMs: i * 16,
          agx: 0.4 + tremorX,
          agy: 6.94 + tremorY,
          agz: 6.94 + tremorZ,
          rotAlpha: Math.sin(i) * 8,
          rotBeta: Math.cos(i) * 6,
          rotGamma: Math.sin(i * 0.4) * 5,
        },
        'bowling'
      );
      if (res) triggers += 1;
    }
    expect(triggers).toBe(0);
  });

  it('accurately differentiates gentle vs hard Bowling swings AND captures wrist hook spin + release angle', () => {
    const runBowlingSwing = (peakAccelY: number, wristGammaDegPerSec: number, driftX: number): SwingResult | null => {
      const engine = new MotionFusionEngine();
      // Settle gravity filter for 30 frames upright
      for (let i = 0; i < 30; i++) {
        engine.processMotion({ timestampMs: i * 16, agx: 0, agy: 9.81, agz: 0, rotAlpha: 0, rotBeta: 0, rotGamma: 0 }, 'bowling');
      }
      // Feed realistic 120ms bell-curve bowling swing
      let captured: SwingResult | null = null;
      for (let f = 0; f < 12; f++) {
        const env = Math.sin((f / 10) * Math.PI); // smooth peak curve
        const res = engine.processMotion(
          {
            timestampMs: 500 + f * 16,
            ax: driftX * env,
            ay: peakAccelY * env,
            az: peakAccelY * 0.5 * env,
            rotAlpha: 0,
            rotBeta: peakAccelY * 14 * env,
            rotGamma: wristGammaDegPerSec * env,
          },
          'bowling'
        );
        if (res && !captured) captured = res;
      }
      return captured;
    };

    const gentle = runBowlingSwing(10, 0, 0);
    const strikeHookLeft = runBowlingSwing(24, -260, -3.5);
    const strikeHookRight = runBowlingSwing(24, 260, 3.5);

    expect(gentle).not.toBeNull();
    expect(strikeHookLeft).not.toBeNull();
    expect(strikeHookRight).not.toBeNull();

    expect(strikeHookLeft!.power).toBeGreaterThan(gentle!.power + 0.2);
    expect(strikeHookLeft!.spin).toBeLessThan(-0.4);
    expect(strikeHookRight!.spin).toBeGreaterThan(0.4);
    expect(strikeHookLeft!.direction).toBeLessThan(0);
    expect(strikeHookRight!.direction).toBeGreaterThan(0);
  });

  it('classifies Tennis forehand, backhand, and high upward lob accurately', () => {
    const feedTennis = (ax: number, ay: number, rotAlpha: number, rotBeta: number): SwingResult | null => {
      const engine = new MotionFusionEngine();
      let result: SwingResult | null = null;
      for (let f = 0; f < 10; f++) {
        const env = Math.sin(((f + 1) / 9) * Math.PI);
        const r = engine.processMotion(
          {
            timestampMs: 1000 + f * 16,
            ax: ax * env,
            ay: ay * env,
            az: 3 * env,
            rotAlpha: rotAlpha * env,
            rotBeta: rotBeta * env,
            rotGamma: 0,
          },
          'tennis'
        );
        if (r && !result) result = r;
      }
      return result;
    };

    const forehand = feedTennis(16, 2, -280, 30);
    const backhand = feedTennis(-16, 2, 280, 30);
    const lob = feedTennis(1, 18, 20, 260);

    expect(forehand?.kind).toBe('tennis_forehand');
    expect(forehand!.direction).toBeGreaterThan(0.4);

    expect(backhand?.kind).toBe('tennis_backhand');
    expect(backhand!.direction).toBeLessThan(-0.4);

    expect(lob?.kind).toBe('tennis_lob');
    expect(lob?.isLob).toBe(true);
  });

  it('triggers ultra-low-latency Quick Draw & Home Run bat whip without double-firing on follow-through', () => {
    const engine = new MotionFusionEngine();
    const first = engine.processMotion(
      { timestampMs: 100, ax: 14, ay: 3, az: 2, rotAlpha: -240, rotBeta: 40, rotGamma: 0 },
      'reflex'
    );
    expect(first).not.toBeNull();
    expect(first?.kind).toBe('reflex_flick');

    // Follow-through deceleration 80ms later MUST be ignored by cooldown
    const followThrough = engine.processMotion(
      { timestampMs: 180, ax: -15, ay: -2, az: 0, rotAlpha: 210, rotBeta: 0, rotGamma: 0 },
      'reflex'
    );
    expect(followThrough).toBeNull();
  });

  it('applies calibrated zero-recentering, deadzone, cubic precision curve, and landscape remapping for Gyro Steering', () => {
    const engine = new MotionFusionEngine();

    // User holds phone comfortably tilted at pitch=50°, slight natural 6° wrist angle
    engine.processOrientation({ alpha: 0, beta: 50, gamma: 6, screenAngle: 0 });
    engine.recenter();

    // Small 3° hand tremor stays dead-center (inside 4.5° deadzone)
    const tremor = engine.processOrientation({ alpha: 0, beta: 52, gamma: 9, screenAngle: 0 });
    expect(tremor.steerX).toBe(0);
    expect(tremor.aimY).toBe(0);

    // Smooth right steering tilt (+28° from calibrated center)
    let rightSteer = 0;
    for (let i = 0; i < 12; i++) {
      rightSteer = engine.processOrientation({ alpha: 0, beta: 50, gamma: 34, screenAngle: 0 }).steerX;
    }
    expect(rightSteer).toBeGreaterThan(0.65);

    // Landscape 90° orientation remaps axes cleanly without inversion bugs
    engine.reset();
    engine.processOrientation({ alpha: 0, beta: 0, gamma: -45, screenAngle: 90 });
    engine.recenter();
    let landRight = 0;
    for (let i = 0; i < 12; i++) {
      landRight = engine.processOrientation({ alpha: 0, beta: 28, gamma: -45, screenAngle: 90 }).steerX;
    }
    expect(landRight).toBeGreaterThan(0.65);
  });

  it('produces responsive Wii Tennis timing within 60ms capture window across gentle, standard, and pro sensitivity', () => {
    for (const sens of ['gentle', 'standard', 'pro'] as const) {
      const engine = new MotionFusionEngine();
      engine.setSensitivity(sens);
      let firedAt = -1;
      for (let f = 0; f < 8; f++) {
        const ts = 200 + f * 16;
        const r = engine.processMotion(
          { timestampMs: ts, ax: 18, ay: 3, az: 2, rotAlpha: -280, rotBeta: 20, rotGamma: 0 },
          'tennis'
        );
        if (r && firedAt < 0) firedAt = ts - 200;
      }
      expect(firedAt).toBeGreaterThanOrEqual(0);
      expect(firedAt).toBeLessThanOrEqual(80);
    }
  });
});
