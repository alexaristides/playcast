export type MotionSensitivity = 'gentle' | 'standard' | 'pro';
export type MotionPlatform = 'ios' | 'android' | 'desktop';

export type SwingGestureKind =
  | 'bowling'
  | 'tennis_forehand'
  | 'tennis_backhand'
  | 'tennis_lob'
  | 'bat_swing'
  | 'golf_swing'
  | 'rod_yank'
  | 'reflex_flick'
  | 'tug_pull'
  | 'dice_shake';

export interface MotionSample {
  timestampMs: number;
  /** Hardware delta interval in ms if provided */
  intervalMs?: number;
  /** Linear acceleration (gravity removed) in m/s^2 if provided by hardware */
  ax?: number | null;
  ay?: number | null;
  az?: number | null;
  /** Raw acceleration including gravity in m/s^2 (always present on mobile) */
  agx?: number | null;
  agy?: number | null;
  agz?: number | null;
  /** Gyroscope angular velocity in deg/s */
  rotAlpha?: number | null; // yaw / Z twist
  rotBeta?: number | null;  // pitch / X forward-back whip
  rotGamma?: number | null; // roll / Y wrist twist
}

export interface OrientationSample {
  alpha: number | null; // 0..360 compass yaw
  beta: number | null;  // -180..180 pitch
  gamma: number | null; // -90..90 roll
  screenAngle?: number; // 0, 90, -90, 180
}

export interface SwingResult {
  kind: SwingGestureKind;
  /** Normalized 0.35..1.0 power */
  power: number;
  /** Normalized -1..+1 horizontal aim / release angle (-1 left, +1 right) */
  direction: number;
  /** Normalized -1..+1 wrist-twist hook / topspin-backspin */
  spin: number;
  /** True if gesture was an upward lob / high-arc motion */
  isLob: boolean;
  /** Forehand / backhand / lob classification for Tennis */
  stroke: 'forehand' | 'backhand' | 'lob';
  /** Peak linear m/s^2 recorded during swing */
  peakAccel: number;
  /** Peak gyro deg/s recorded during swing */
  peakGyro: number;
}

export interface CalibratedTilt {
  /** Smoothed steering / horizontal aim (-1..1) with deadzone + precision curve */
  steerX: number;
  /** Smoothed pitch / vertical aim (-1..1) with deadzone + precision curve */
  aimY: number;
  /** Raw calibrated roll degrees relative to zero */
  rawRollDeg: number;
  /** Raw calibrated pitch degrees relative to zero */
  rawPitchDeg: number;
  /** Quaternion-integrated relative yaw degrees (-90..+90) for true racket aim */
  yawDeg: number;
}

export type SwingProfile = 'bowling' | 'tennis' | 'golf' | 'bat' | 'fishing' | 'reflex' | 'tug' | 'dice' | 'generic';

interface ProfileTuning {
  accelThreshold: number;
  gyroThreshold: number;
  captureWindowMs: number;
  cooldownMs: number;
  powerMaxAccel: number;
  powerMaxGyro: number;
}

const PROFILE_TUNING: Record<SwingProfile, ProfileTuning> = {
  // Bowling & Golf: crisp deliberate forward swings when holding grip; also supports Wii B-Trigger release!
  bowling: { accelThreshold: 8.5, gyroThreshold: 175, captureWindowMs: 110, cooldownMs: 560, powerMaxAccel: 26, powerMaxGyro: 480 },
  tennis: { accelThreshold: 6.4, gyroThreshold: 135, captureWindowMs: 58, cooldownMs: 300, powerMaxAccel: 24, powerMaxGyro: 480 },
  golf: { accelThreshold: 6.8, gyroThreshold: 135, captureWindowMs: 115, cooldownMs: 560, powerMaxAccel: 24, powerMaxGyro: 430 },
  bat: { accelThreshold: 7.4, gyroThreshold: 155, captureWindowMs: 38, cooldownMs: 340, powerMaxAccel: 25, powerMaxGyro: 480 },
  fishing: { accelThreshold: 6.8, gyroThreshold: 135, captureWindowMs: 65, cooldownMs: 300, powerMaxAccel: 22, powerMaxGyro: 400 },
  reflex: { accelThreshold: 6.2, gyroThreshold: 130, captureWindowMs: 22, cooldownMs: 400, powerMaxAccel: 20, powerMaxGyro: 380 },
  tug: { accelThreshold: 6.8, gyroThreshold: 125, captureWindowMs: 60, cooldownMs: 210, powerMaxAccel: 22, powerMaxGyro: 380 },
  dice: { accelThreshold: 7.8, gyroThreshold: 145, captureWindowMs: 85, cooldownMs: 520, powerMaxAccel: 24, powerMaxGyro: 420 },
  generic: { accelThreshold: 7.2, gyroThreshold: 145, captureWindowMs: 80, cooldownMs: 360, powerMaxAccel: 25, powerMaxGyro: 440 },
};

const SENSITIVITY_MULT: Record<MotionSensitivity, number> = {
  gentle: 0.76,
  standard: 1.0,
  pro: 1.24,
};

interface BufferedFrame {
  t: number;
  lx: number;
  ly: number;
  lz: number;
  linMag: number;
  rAlpha: number;
  rBeta: number;
  rGamma: number;
  gyroMag: number;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(min, Math.min(max, v));
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Shortest signed angle delta between compass degrees (-180..+180) */
function wrapAngleDeg(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a < -180) a += 360;
  return a;
}

/**
 * Nintendo Wii MotionPlus-Grade 6-DOF Madgwick AHRS Quaternion Sensor Fusion Engine:
 * - Cross-platform iOS WebKit (Safari/Chrome on iOS) & Android Blink sign normalization
 * - Gimbal-lock-free 6-DOF Madgwick Quaternion orientation integrator (fuses gyro + gravity)
 * - 350ms 60Hz sliding ring buffer for authentic Wii B-Trigger Hold-Swing-Release (Bowling & Golf)
 * - Accurate Tennis Forehand/Backhand/Lob + Directional Placement + Topspin/Backspin wrist detection
 */
export class MotionFusionEngine {
  private sensitivity: MotionSensitivity = 'standard';
  private platform: MotionPlatform = 'desktop';

  // 6-DOF Madgwick AHRS unit quaternion (device frame -> earth frame)
  private q0 = 1;
  private q1 = 0;
  private q2 = 0;
  private q3 = 0;
  private lastSampleMs = 0;

  // Gravity low-pass estimator (m/s^2)
  private gravInit = false;
  private gx = 0;
  private gy = 0;
  private gz = 9.81;

  // 350ms high-frequency ring buffer for B-trigger hold-and-release swings!
  private ringBuffer: BufferedFrame[] = [];
  private holdStartMs: number | null = null;

  // Swing peak-capture state
  private capturing = false;
  private captureStartMs = 0;
  private lastFireMs = -10000;
  private peakAccel = 0;
  private peakGyro = 0;
  private sumLinX = 0;
  private sumLinY = 0;
  private sumLinZ = 0;
  private sumRotAlpha = 0;
  private sumRotBeta = 0;
  private sumRotGamma = 0;
  private captureSamples = 0;

  // Calibrated orientation state (with compass yaw + quaternion yaw fusion)
  private hasCalibration = false;
  private zeroRoll = 0;
  private zeroPitch = 45;
  private zeroYaw = 0;
  private lastRawRoll = 0;
  private lastRawPitch = 45;
  private lastRawYaw = 0;
  private integratedYawDeg = 0;
  private smoothSteerX = 0;
  private smoothAimY = 0;

  // Live telemetry intensity (0..1)
  public liveIntensity = 0;

  constructor(platform: MotionPlatform = 'desktop') {
    this.platform = platform;
  }

  public setPlatform(p: MotionPlatform): void {
    this.platform = p;
  }

  public setSensitivity(s: MotionSensitivity): void {
    this.sensitivity = s;
  }

  public getSensitivity(): MotionSensitivity {
    return this.sensitivity;
  }

  /** Capture current comfortable resting posture as neutral zero */
  public recenter(): void {
    this.zeroRoll = this.lastRawRoll;
    this.zeroPitch = this.lastRawPitch;
    this.zeroYaw = this.lastRawYaw;
    this.integratedYawDeg = 0;
    this.hasCalibration = true;
    this.smoothSteerX = 0;
    this.smoothAimY = 0;
  }

  public reset(): void {
    this.q0 = 1;
    this.q1 = 0;
    this.q2 = 0;
    this.q3 = 0;
    this.lastSampleMs = 0;
    this.gravInit = false;
    this.ringBuffer = [];
    this.holdStartMs = null;
    this.capturing = false;
    this.peakAccel = 0;
    this.peakGyro = 0;
    this.captureSamples = 0;
    this.liveIntensity = 0;
    this.hasCalibration = false;
    this.integratedYawDeg = 0;
    this.smoothSteerX = 0;
    this.smoothAimY = 0;
  }

  /** Mark start of Wii B-Trigger grip hold (Bowling ball / Golf club) */
  public beginHold(nowMs: number = performance.now()): void {
    this.holdStartMs = nowMs;
    this.ringBuffer = [];
    this.capturing = false;
    this.peakAccel = 0;
    this.peakGyro = 0;
    this.captureSamples = 0;
  }

  /** Cancel hold without firing */
  public cancelHold(): void {
    this.holdStartMs = null;
    this.capturing = false;
  }

  /**
   * Authentic Wii B-Trigger Release!
   * Analyzes the last 280ms of the high-frequency motion ring buffer to extract peak forward swing
   * speed, horizontal release angle, and wrist-twist hook spin right as the player lifts their thumb!
   * Returns null if the player wasn't swinging (so letting go while standing still NEVER accidentally throws!).
   */
  public releaseHold(profile: SwingProfile, nowMs: number = performance.now()): SwingResult | null {
    const startMs = this.holdStartMs;
    this.holdStartMs = null;
    this.capturing = false;
    if (startMs === null) return null;

    const tuning = PROFILE_TUNING[profile] ?? PROFILE_TUNING.bowling;
    const sMult = SENSITIVITY_MULT[this.sensitivity];
    if (nowMs - this.lastFireMs < tuning.cooldownMs) return null;

    // Inspect the last 280ms of motion prior to finger lift
    const recent = this.ringBuffer.filter((f) => nowMs - f.t <= 280 && f.t >= startMs);
    if (recent.length === 0) return null;

    let maxAcc = 0;
    let maxGyro = 0;
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    let sumA = 0;
    let sumB = 0;
    let sumG = 0;

    for (const f of recent) {
      if (f.linMag > maxAcc) maxAcc = f.linMag;
      if (f.gyroMag > maxGyro) maxGyro = f.gyroMag;
      sumX += f.lx;
      sumY += f.ly;
      sumZ += f.lz;
      sumA += f.rAlpha;
      sumB += f.rBeta;
      sumG += f.rGamma;
    }

    // Require genuine deliberate swing motion during release (gentle threshold so smooth swings feel effortless,
    // while resting/canceling returns null so the ball NEVER "just goes"!)
    const minReleaseAccel = 3.6 * sMult;
    const minReleaseGyro = 72 * sMult;
    if (maxAcc < minReleaseAccel && maxGyro < minReleaseGyro) {
      return null;
    }

    const n = recent.length;
    return this.buildSwingResult(
      nowMs,
      profile,
      tuning,
      maxAcc,
      maxGyro,
      sumX / n,
      sumY / n,
      sumZ / n,
      sumA / n,
      sumB / n,
      sumG / n
    );
  }

  /**
   * 6-DOF Madgwick AHRS quaternion update step (Sebastian Madgwick, 2010).
   * Fuses gyro angular rate (rad/s) with accelerometer gravity direction for drift-free 3D attitude.
   */
  private updateMadgwick(gx: number, gy: number, gz: number, ax: number, ay: number, az: number, dt: number): void {
    let q0 = this.q0;
    let q1 = this.q1;
    let q2 = this.q2;
    let q3 = this.q3;

    // Rate of change of quaternion from gyroscope
    let qDot1 = 0.5 * (-q1 * gx - q2 * gy - q3 * gz);
    let qDot2 = 0.5 * (q0 * gx + q2 * gz - q3 * gy);
    let qDot3 = 0.5 * (q0 * gy - q1 * gz + q3 * gx);
    let qDot4 = 0.5 * (q0 * gz + q1 * gy - q2 * gx);

    const aMag = Math.hypot(ax, ay, az);
    if (aMag > 0.5) {
      const invA = 1 / aMag;
      const nax = ax * invA;
      const nay = ay * invA;
      const naz = az * invA;

      const _2q0 = 2 * q0;
      const _2q1 = 2 * q1;
      const _2q2 = 2 * q2;
      const _2q3 = 2 * q3;
      const _4q0 = 4 * q0;
      const _4q1 = 4 * q1;
      const _4q2 = 4 * q2;
      const _8q1 = 8 * q1;
      const _8q2 = 8 * q2;
      const q0q0 = q0 * q0;
      const q1q1 = q1 * q1;
      const q2q2 = q2 * q2;
      const q3q3 = q3 * q3;

      // Gradient descent corrective step
      let s0 = _4q0 * q2q2 + _2q2 * nax + _4q0 * q1q1 - _2q1 * nay;
      let s1 = _4q1 * q3q3 - _2q3 * nax + 4 * q0q0 * q1 - _2q0 * nay - _4q1 + _8q1 * q1q1 + _8q1 * q2q2 + _4q1 * naz;
      let s2 = 4 * q0q0 * q2 + _2q0 * nax + _4q2 * q3q3 - _2q3 * nay - _4q2 + _8q2 * q1q1 + _8q2 * q2q2 + _4q2 * naz;
      let s3 = 4 * q1q1 * q3 - _2q1 * nax + 4 * q2q2 * q3 - _2q2 * nay;

      const sNorm = Math.hypot(s0, s1, s2, s3);
      if (sNorm > 1e-6) {
        const invS = 1 / sNorm;
        s0 *= invS;
        s1 *= invS;
        s2 *= invS;
        s3 *= invS;
        const beta = 0.08; // Responsive yet drift-resistant Wii gain
        qDot1 -= beta * s0;
        qDot2 -= beta * s1;
        qDot3 -= beta * s2;
        qDot4 -= beta * s3;
      }
    }

    q0 += qDot1 * dt;
    q1 += qDot2 * dt;
    q2 += qDot3 * dt;
    q3 += qDot4 * dt;

    const qNorm = Math.hypot(q0, q1, q2, q3);
    if (qNorm > 1e-6) {
      const invQ = 1 / qNorm;
      this.q0 = q0 * invQ;
      this.q1 = q1 * invQ;
      this.q2 = q2 * invQ;
      this.q3 = q3 * invQ;
    }
  }

  /** Extract Euler roll/pitch/yaw (degrees) from current Madgwick quaternion */
  public getQuaternionEuler(): { rollDeg: number; pitchDeg: number; yawDeg: number } {
    const { q0, q1, q2, q3 } = this;
    const sinrCosp = 2 * (q0 * q1 + q2 * q3);
    const cosrCosp = 1 - 2 * (q1 * q1 + q2 * q2);
    const pitchDeg = Math.atan2(sinrCosp, cosrCosp) * RAD2DEG;

    const sinp = clamp(2 * (q0 * q2 - q3 * q1), -1, 1);
    const rollDeg = Math.asin(sinp) * RAD2DEG;

    const sinyCosp = 2 * (q0 * q3 + q1 * q2);
    const cosyCosp = 1 - 2 * (q2 * q2 + q3 * q3);
    const yawDeg = Math.atan2(sinyCosp, cosyCosp) * RAD2DEG;

    return { rollDeg, pitchDeg, yawDeg };
  }

  /**
   * Process one DeviceOrientation sample -> smooth, deadzoned, precision-curved tilt for steering,
   * bowling aim, tennis racket angle, and archery gyro scope.
   */
  public processOrientation(sample: OrientationSample): CalibratedTilt {
    const rawBeta = isNum(sample.beta) ? sample.beta : this.lastRawPitch;
    const rawGamma = isNum(sample.gamma) ? sample.gamma : this.lastRawRoll;
    const rawAlpha = isNum(sample.alpha) ? sample.alpha : this.lastRawYaw;
    const screenAngle = sample.screenAngle ?? 0;

    let roll = rawGamma;
    let pitch = rawBeta;
    if (screenAngle === 90) {
      roll = rawBeta;
      pitch = -rawGamma;
    } else if (screenAngle === -90 || screenAngle === 270) {
      roll = -rawBeta;
      pitch = rawGamma;
    }

    this.lastRawRoll = roll;
    this.lastRawPitch = pitch;
    this.lastRawYaw = rawAlpha;

    if (!this.hasCalibration) {
      this.zeroRoll = roll;
      this.zeroPitch = pitch;
      this.zeroYaw = rawAlpha;
      this.hasCalibration = true;
    }

    const relRoll = clamp(roll - this.zeroRoll, -55, 55);
    const relPitch = clamp(pitch - this.zeroPitch, -45, 45);
    const relCompassYaw = clamp(-wrapAngleDeg(rawAlpha - this.zeroYaw), -75, 75);

    // Blend integrated gyro yaw (ultra-fast, no magnetic drift) with soft compass yaw centering
    const yawDeg = Number(clamp(this.integratedYawDeg * 0.72 + relCompassYaw * 0.28, -75, 75).toFixed(1));

    const applyPrecisionCurve = (deg: number, deadzone: number, maxRange: number): number => {
      const abs = Math.abs(deg);
      if (abs <= deadzone) return 0;
      const norm = clamp((abs - deadzone) / (maxRange - deadzone), 0, 1);
      const curved = 0.55 * norm + 0.45 * norm * norm * norm;
      return Math.sign(deg) * curved;
    };

    const sensBoost = this.sensitivity === 'gentle' ? 1.15 : this.sensitivity === 'pro' ? 0.9 : 1.0;
    const targetSteerX = clamp(applyPrecisionCurve(relRoll, 4.2, 33 / sensBoost), -1, 1);
    const targetAimY = clamp(applyPrecisionCurve(relPitch, 3.8, 28 / sensBoost), -1, 1);

    const ema = 0.36;
    this.smoothSteerX = this.smoothSteerX + (targetSteerX - this.smoothSteerX) * ema;
    this.smoothAimY = this.smoothAimY + (targetAimY - this.smoothAimY) * ema;

    return {
      steerX: Number(this.smoothSteerX.toFixed(3)),
      aimY: Number(this.smoothAimY.toFixed(3)),
      rawRollDeg: Number(relRoll.toFixed(1)),
      rawPitchDeg: Number(relPitch.toFixed(1)),
      yawDeg,
    };
  }

  /**
   * Process one 60Hz DeviceMotion sample -> updates Madgwick quaternion, maintains 350ms ring buffer,
   * isolates gravity-free linear acceleration, and fires peak-captured SwingResult on real gestures.
   */
  public processMotion(sample: MotionSample, profile: SwingProfile): SwingResult | null {
    const tuning = PROFILE_TUNING[profile] ?? PROFILE_TUNING.generic;
    const sMult = SENSITIVITY_MULT[this.sensitivity];
    const now = sample.timestampMs;

    const dtSec =
      this.lastSampleMs > 0
        ? clamp((now - this.lastSampleMs) / 1000, 0.004, 0.06)
        : clamp((sample.intervalMs ?? 16.6) / 1000, 0.008, 0.05);
    this.lastSampleMs = now;

    // Platform normalization: iOS WebKit reports accelerationIncludingGravity with opposite sign on some builds
    const iosAccelSign = this.platform === 'ios' ? -1 : 1;

    // 1. Extract gravity-free linear acceleration
    let lx = 0;
    let ly = 0;
    let lz = 0;

    if (isNum(sample.ax) && isNum(sample.ay) && isNum(sample.az)) {
      lx = sample.ax;
      ly = sample.ay;
      lz = sample.az;
    } else if (isNum(sample.agx) && isNum(sample.agy) && isNum(sample.agz)) {
      const agx = sample.agx * iosAccelSign;
      const agy = sample.agy * iosAccelSign;
      const agz = sample.agz * iosAccelSign;
      if (!this.gravInit) {
        this.gx = agx;
        this.gy = agy;
        this.gz = agz;
        this.gravInit = true;
      } else {
        const alpha = 0.86;
        this.gx = alpha * this.gx + (1 - alpha) * agx;
        this.gy = alpha * this.gy + (1 - alpha) * agy;
        this.gz = alpha * this.gz + (1 - alpha) * agz;
      }
      lx = agx - this.gx;
      ly = agy - this.gy;
      lz = agz - this.gz;
    }

    const rAlpha = isNum(sample.rotAlpha) ? sample.rotAlpha : 0;
    const rBeta = isNum(sample.rotBeta) ? sample.rotBeta : 0;
    const rGamma = isNum(sample.rotGamma) ? sample.rotGamma : 0;

    // 2. Step 6-DOF Madgwick Quaternion filter + soft-decaying integrated yaw for Tennis aiming!
    const gravX = isNum(sample.agx) ? sample.agx * iosAccelSign : this.gx;
    const gravY = isNum(sample.agy) ? sample.agy * iosAccelSign : this.gy;
    const gravZ = isNum(sample.agz) ? sample.agz * iosAccelSign : this.gz;
    this.updateMadgwick(rBeta * DEG2RAD, rGamma * DEG2RAD, rAlpha * DEG2RAD, gravX, gravY, gravZ, dtSec);
    // Integrate yaw smoothly with gentle return-to-center decay so it never drifts off screen
    this.integratedYawDeg = clamp(this.integratedYawDeg * Math.pow(0.55, dtSec) - rAlpha * dtSec, -75, 75);

    const linMag = Math.hypot(lx, ly, lz);
    const gyroMag = Math.hypot(rAlpha, rBeta, rGamma);

    // 3. Push into 350ms ring buffer for Wii B-trigger hold-and-release accuracy
    this.ringBuffer.push({ t: now, lx, ly, lz, linMag, rAlpha, rBeta, rGamma, gyroMag });
    while (this.ringBuffer.length > 0 && now - this.ringBuffer[0].t > 380) {
      this.ringBuffer.shift();
    }

    // Update live telemetry bar (smooth decay)
    const instantIntensity = clamp(Math.max(linMag / tuning.powerMaxAccel, gyroMag / tuning.powerMaxGyro), 0, 1);
    this.liveIntensity = Math.max(instantIntensity, this.liveIntensity * 0.85);

    // Post-swing cooldown blocks follow-through double-fires
    if (now - this.lastFireMs < tuning.cooldownMs) {
      return null;
    }

    // Authentic Wii B-Trigger Hold Mode (Bowling & Golf):
    // While the player holds the ball/club, NEVER fire on backswing or gentle wind-up!
    // The ball launches cleanly the instant they lift their thumb (releaseHold) using the 280ms ring buffer
    // — OR if they complete an unmistakable fast forward-only whip after >=240ms of holding.
    if (this.holdStartMs !== null) {
      const heldFor = now - this.holdStartMs;
      const isStrongForwardWhip = heldFor >= 240 && ly > 14.5 && rBeta > 260;
      if (!isStrongForwardWhip) {
        return null;
      }
    }

    const accelThresh = tuning.accelThreshold * sMult;
    const gyroThresh = tuning.gyroThreshold * sMult;
    const exceeded = linMag >= accelThresh || gyroMag >= gyroThresh;

    if (!this.capturing) {
      if (!exceeded) return null;
      this.capturing = true;
      this.captureStartMs = now;
      this.peakAccel = linMag;
      this.peakGyro = gyroMag;
      this.sumLinX = lx;
      this.sumLinY = ly;
      this.sumLinZ = lz;
      this.sumRotAlpha = rAlpha;
      this.sumRotBeta = rBeta;
      this.sumRotGamma = rGamma;
      this.captureSamples = 1;

      if (tuning.captureWindowMs <= 25) {
        return this.finalizeCapture(now, profile, tuning);
      }
      return null;
    }

    this.peakAccel = Math.max(this.peakAccel, linMag);
    this.peakGyro = Math.max(this.peakGyro, gyroMag);
    this.sumLinX += lx;
    this.sumLinY += ly;
    this.sumLinZ += lz;
    this.sumRotAlpha += rAlpha;
    this.sumRotBeta += rBeta;
    this.sumRotGamma += rGamma;
    this.captureSamples += 1;

    const elapsed = now - this.captureStartMs;
    const droppedPastApex =
      elapsed >= tuning.captureWindowMs * 0.55 && linMag < this.peakAccel * 0.52 && gyroMag < this.peakGyro * 0.55;

    if (elapsed >= tuning.captureWindowMs || droppedPastApex) {
      return this.finalizeCapture(now, profile, tuning);
    }

    return null;
  }

  private finalizeCapture(now: number, profile: SwingProfile, tuning: ProfileTuning): SwingResult {
    const n = Math.max(1, this.captureSamples);
    const res = this.buildSwingResult(
      now,
      profile,
      tuning,
      this.peakAccel,
      this.peakGyro,
      this.sumLinX / n,
      this.sumLinY / n,
      this.sumLinZ / n,
      this.sumRotAlpha / n,
      this.sumRotBeta / n,
      this.sumRotGamma / n
    );
    this.capturing = false;
    this.peakAccel = 0;
    this.peakGyro = 0;
    this.captureSamples = 0;
    return res;
  }

  private buildSwingResult(
    now: number,
    profile: SwingProfile,
    tuning: ProfileTuning,
    peakAccel: number,
    peakGyro: number,
    avgLx: number,
    avgLy: number,
    _avgLz: number,
    avgRotA: number,
    avgRotB: number,
    avgRotG: number
  ): SwingResult {
    // Fused normalized power (0.38..1.00)
    const accelNorm = clamp(
      (peakAccel - tuning.accelThreshold * 0.45) / (tuning.powerMaxAccel - tuning.accelThreshold * 0.45),
      0,
      1
    );
    const gyroNorm = clamp(
      (peakGyro - tuning.gyroThreshold * 0.45) / (tuning.powerMaxGyro - tuning.gyroThreshold * 0.45),
      0,
      1
    );
    const fused = Math.max(accelNorm, gyroNorm, (accelNorm + gyroNorm) * 0.62);
    const power = Number(clamp(0.38 + fused * 0.62, 0.38, 1.0).toFixed(3));

    // Directional horizontal vector (-1 left .. +1 right)
    // Fuse gyro yaw rate (rotAlpha) + lateral linear accel (avgLx) + integrated quaternion yaw!
    const dirFromAccel = clamp(avgLx / 11, -1, 1);
    const dirFromGyro = clamp(-avgRotA / 215, -1, 1);
    const dirFromYaw = clamp(this.integratedYawDeg / 45, -1, 1);

    let rawDir =
      Math.abs(avgRotA) > 35
        ? dirFromGyro * 0.62 + dirFromAccel * 0.28 + dirFromYaw * 0.1
        : dirFromAccel * 0.72 + dirFromYaw * 0.28;

    // Slight roll-tilt influence when user deliberately aims racket/ball left or right
    if (Math.abs(rawDir) < 0.2 && Math.abs(this.smoothSteerX) > 0.22) {
      rawDir = this.smoothSteerX * 0.82;
    }
    const direction = Number(clamp(rawDir, -1, 1).toFixed(3));

    // Wrist twist spin (-1 left hook/backspin slice .. +1 right hook/topspin)
    const spinFromTwist = clamp(avgRotG / 200, -1, 1);
    const spinFromTilt = clamp(this.smoothSteerX * 0.7, -1, 1);
    const spin = Number(
      clamp(Math.abs(avgRotG) > 50 ? spinFromTwist : spinFromTwist * 0.55 + spinFromTilt * 0.45, -1, 1).toFixed(3)
    );

    // Upward lob detection (clear upward lift / pitch with smaller horizontal whip)
    const isLob =
      profile === 'tennis' &&
      (avgLy > 7.2 || avgRotB > 165) &&
      Math.abs(avgLx) < Math.abs(avgLy) * 0.65 &&
      Math.abs(avgRotA) < 165;

    const stroke: 'forehand' | 'backhand' | 'lob' = isLob
      ? 'lob'
      : direction >= 0
      ? 'forehand'
      : 'backhand';

    let kind: SwingGestureKind = 'bowling';
    switch (profile) {
      case 'bowling':
        kind = 'bowling';
        break;
      case 'tennis':
        kind = isLob ? 'tennis_lob' : stroke === 'forehand' ? 'tennis_forehand' : 'tennis_backhand';
        break;
      case 'golf':
        kind = 'golf_swing';
        break;
      case 'bat':
        kind = 'bat_swing';
        break;
      case 'fishing':
        kind = 'rod_yank';
        break;
      case 'reflex':
        kind = 'reflex_flick';
        break;
      case 'tug':
        kind = 'tug_pull';
        break;
      case 'dice':
        kind = 'dice_shake';
        break;
      default:
        kind = 'bowling';
    }

    this.lastFireMs = now;
    return {
      kind,
      power,
      direction,
      spin,
      isLob,
      stroke,
      peakAccel: Number(peakAccel.toFixed(1)),
      peakGyro: Number(peakGyro.toFixed(0)),
    };
  }
}
