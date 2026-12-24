export type MotionSensitivity = 'gentle' | 'standard' | 'pro';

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
  /** Linear acceleration (gravity removed) if provided by hardware */
  ax?: number | null;
  ay?: number | null;
  az?: number | null;
  /** Raw acceleration including gravity (always present on mobile) */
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
  /** Normalized -1..+1 horizontal aim / release angle */
  direction: number;
  /** Normalized -1..+1 wrist-twist hook spin */
  spin: number;
  /** True if gesture was an upward lob / high-arc motion */
  isLob: boolean;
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
  bowling: { accelThreshold: 7.2, gyroThreshold: 140, captureWindowMs: 100, cooldownMs: 520, powerMaxAccel: 25, powerMaxGyro: 450 },
  tennis: { accelThreshold: 7.4, gyroThreshold: 155, captureWindowMs: 55, cooldownMs: 320, powerMaxAccel: 26, powerMaxGyro: 500 },
  golf: { accelThreshold: 6.2, gyroThreshold: 118, captureWindowMs: 110, cooldownMs: 550, powerMaxAccel: 24, powerMaxGyro: 420 },
  bat: { accelThreshold: 7.8, gyroThreshold: 160, captureWindowMs: 36, cooldownMs: 340, powerMaxAccel: 25, powerMaxGyro: 480 },
  fishing: { accelThreshold: 6.8, gyroThreshold: 135, captureWindowMs: 65, cooldownMs: 300, powerMaxAccel: 22, powerMaxGyro: 400 },
  reflex: { accelThreshold: 6.4, gyroThreshold: 135, captureWindowMs: 22, cooldownMs: 400, powerMaxAccel: 20, powerMaxGyro: 380 },
  tug: { accelThreshold: 6.8, gyroThreshold: 125, captureWindowMs: 60, cooldownMs: 210, powerMaxAccel: 22, powerMaxGyro: 380 },
  dice: { accelThreshold: 7.8, gyroThreshold: 145, captureWindowMs: 85, cooldownMs: 520, powerMaxAccel: 24, powerMaxGyro: 420 },
  generic: { accelThreshold: 7.2, gyroThreshold: 145, captureWindowMs: 80, cooldownMs: 360, powerMaxAccel: 25, powerMaxGyro: 440 },
};

const SENSITIVITY_MULT: Record<MotionSensitivity, number> = {
  gentle: 0.78,   // Easier to trigger for kids / relaxed couch swings
  standard: 1.0,  // Balanced Wii MotionPlus tuning
  pro: 1.24,      // Requires crisper athletic swings, zero accidental hits
};

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(min, Math.min(max, v));
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Wii MotionPlus-style Sensor Fusion Engine:
 * - High-pass gravity isolation (handles both hardware linear accel & gravity-included fallback)
 * - Gyroscope + Accelerometer fusion with peak-capture window for true swing velocity, direction, and wrist spin
 * - Screen-orientation-aware calibrated tilt steering & archery gyro aim with deadzone, cubic curve, and EMA smoothing
 */
export class MotionFusionEngine {
  private sensitivity: MotionSensitivity = 'standard';

  // Gravity estimator state (m/s^2)
  private gravInit = false;
  private gx = 0;
  private gy = 0;
  private gz = 9.81;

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

  // Calibrated orientation state
  private hasCalibration = false;
  private zeroRoll = 0;
  private zeroPitch = 45;
  private lastRawRoll = 0;
  private lastRawPitch = 45;
  private smoothSteerX = 0;
  private smoothAimY = 0;

  // Live telemetry intensity (0..1)
  public liveIntensity = 0;

  public setSensitivity(s: MotionSensitivity): void {
    this.sensitivity = s;
  }

  public getSensitivity(): MotionSensitivity {
    return this.sensitivity;
  }

  /** Capture current comfortable resting couch posture as neutral zero */
  public recenter(): void {
    this.zeroRoll = this.lastRawRoll;
    this.zeroPitch = this.lastRawPitch;
    this.hasCalibration = true;
    this.smoothSteerX = 0;
    this.smoothAimY = 0;
  }

  public reset(): void {
    this.gravInit = false;
    this.capturing = false;
    this.peakAccel = 0;
    this.peakGyro = 0;
    this.captureSamples = 0;
    this.liveIntensity = 0;
    this.hasCalibration = false;
    this.smoothSteerX = 0;
    this.smoothAimY = 0;
  }

  /**
   * Process one DeviceOrientation sample -> smooth, deadzoned, precision-curved tilt for steering & archery aim.
   */
  public processOrientation(sample: OrientationSample): CalibratedTilt {
    const rawBeta = isNum(sample.beta) ? sample.beta : this.lastRawPitch;
    const rawGamma = isNum(sample.gamma) ? sample.gamma : this.lastRawRoll;
    const screenAngle = sample.screenAngle ?? 0;

    // Remap roll & pitch cleanly when phone is rotated landscape (90° or -90° / 270°)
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

    if (!this.hasCalibration) {
      this.zeroRoll = roll;
      this.zeroPitch = pitch;
      this.hasCalibration = true;
    }

    const relRoll = clamp(roll - this.zeroRoll, -55, 55);
    const relPitch = clamp(pitch - this.zeroPitch, -45, 45);

    // Precision deadzone (4.5°) removes hand tremor while keeping center rock-solid
    const applyPrecisionCurve = (deg: number, deadzone: number, maxRange: number): number => {
      const abs = Math.abs(deg);
      if (abs <= deadzone) return 0;
      const norm = clamp((abs - deadzone) / (maxRange - deadzone), 0, 1);
      // Blended linear + cubic precision curve: surgical control near center, crisp max turn at edge
      const curved = 0.55 * norm + 0.45 * norm * norm * norm;
      return Math.sign(deg) * curved;
    };

    const sensBoost = this.sensitivity === 'gentle' ? 1.15 : this.sensitivity === 'pro' ? 0.9 : 1.0;
    const targetSteerX = clamp(applyPrecisionCurve(relRoll, 4.5, 34 / sensBoost), -1, 1);
    const targetAimY = clamp(applyPrecisionCurve(relPitch, 4.0, 28 / sensBoost), -1, 1);

    // Low-latency Exponential Moving Average (EMA) smoothing (eliminates micro-jitter without lag)
    const ema = 0.34;
    this.smoothSteerX = this.smoothSteerX + (targetSteerX - this.smoothSteerX) * ema;
    this.smoothAimY = this.smoothAimY + (targetAimY - this.smoothAimY) * ema;

    return {
      steerX: Number(this.smoothSteerX.toFixed(3)),
      aimY: Number(this.smoothAimY.toFixed(3)),
      rawRollDeg: Number(relRoll.toFixed(1)),
      rawPitchDeg: Number(relPitch.toFixed(1)),
    };
  }

  /**
   * Process one DeviceMotion sample -> isolates linear acceleration, fuses gyro angular velocity,
   * and fires an accurate peak-captured SwingResult when a real gesture completes.
   */
  public processMotion(sample: MotionSample, profile: SwingProfile): SwingResult | null {
    const tuning = PROFILE_TUNING[profile] ?? PROFILE_TUNING.generic;
    const sMult = SENSITIVITY_MULT[this.sensitivity];
    const now = sample.timestampMs;

    // 1. Extract gravity-free linear acceleration (prefer hardware sensor; fall back to high-pass filter)
    let lx = 0;
    let ly = 0;
    let lz = 0;

    if (isNum(sample.ax) && isNum(sample.ay) && isNum(sample.az)) {
      lx = sample.ax;
      ly = sample.ay;
      lz = sample.az;
    } else if (isNum(sample.agx) && isNum(sample.agy) && isNum(sample.agz)) {
      if (!this.gravInit) {
        this.gx = sample.agx;
        this.gy = sample.agy;
        this.gz = sample.agz;
        this.gravInit = true;
      } else {
        // Low-pass filter isolates gravity vector smoothly across any resting angle
        const alpha = 0.86;
        this.gx = alpha * this.gx + (1 - alpha) * sample.agx;
        this.gy = alpha * this.gy + (1 - alpha) * sample.agy;
        this.gz = alpha * this.gz + (1 - alpha) * sample.agz;
      }
      lx = sample.agx - this.gx;
      ly = sample.agy - this.gy;
      lz = sample.agz - this.gz;
    }

    const rAlpha = isNum(sample.rotAlpha) ? sample.rotAlpha : 0;
    const rBeta = isNum(sample.rotBeta) ? sample.rotBeta : 0;
    const rGamma = isNum(sample.rotGamma) ? sample.rotGamma : 0;

    const linMag = Math.hypot(lx, ly, lz);
    const gyroMag = Math.hypot(rAlpha, rBeta, rGamma);

    // Update live telemetry bar (smooth decay)
    const instantIntensity = clamp(Math.max(linMag / tuning.powerMaxAccel, gyroMag / tuning.powerMaxGyro), 0, 1);
    this.liveIntensity = Math.max(instantIntensity, this.liveIntensity * 0.85);

    // Respect post-swing cooldown so follow-through deceleration doesn't double-fire!
    if (now - this.lastFireMs < tuning.cooldownMs) {
      return null;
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

      // Ultra-fast trigger for zero-latency reflex / bat when window is tiny
      if (tuning.captureWindowMs <= 25) {
        return this.finalizeCapture(now, profile, tuning);
      }
      return null;
    }

    // Accumulate samples during peak capture window
    this.peakAccel = Math.max(this.peakAccel, linMag);
    this.peakGyro = Math.max(this.peakGyro, gyroMag);
    this.sumLinX += lx;
    this.sumLinY += ly;
    this.sumLinZ += lz;
    this.sumRotAlpha += rAlpha;
    this.sumRotBeta += rBeta;
    this.sumRotGamma += rGamma;
    this.captureSamples += 1;

    // Finalize once peak capture window completes OR intensity drops cleanly past apex
    const elapsed = now - this.captureStartMs;
    const droppedPastApex = elapsed >= tuning.captureWindowMs * 0.55 && linMag < this.peakAccel * 0.52 && gyroMag < this.peakGyro * 0.55;

    if (elapsed >= tuning.captureWindowMs || droppedPastApex) {
      return this.finalizeCapture(now, profile, tuning);
    }

    return null;
  }

  private finalizeCapture(now: number, profile: SwingProfile, tuning: ProfileTuning): SwingResult {
    const n = Math.max(1, this.captureSamples);
    const avgLx = this.sumLinX / n;
    const avgLy = this.sumLinY / n;
    const avgRotA = this.sumRotAlpha / n;
    const avgRotB = this.sumRotBeta / n;
    const avgRotG = this.sumRotGamma / n;

    // Fused normalized power (0.38..1.00) combining peak linear accel and peak angular velocity
    const accelNorm = clamp((this.peakAccel - tuning.accelThreshold * 0.55) / (tuning.powerMaxAccel - tuning.accelThreshold * 0.55), 0, 1);
    const gyroNorm = clamp((this.peakGyro - tuning.gyroThreshold * 0.55) / (tuning.powerMaxGyro - tuning.gyroThreshold * 0.55), 0, 1);
    const fused = Math.max(accelNorm, gyroNorm, (accelNorm + gyroNorm) * 0.62);
    const power = Number(clamp(0.38 + fused * 0.62, 0.38, 1.0).toFixed(3));

    // Directional horizontal vector (-1 left .. +1 right)
    const dirFromAccel = clamp(avgLx / 12, -1, 1);
    const dirFromGyro = clamp(-avgRotA / 240, -1, 1);
    const direction = Number(
      clamp(Math.abs(avgRotA) > 40 ? dirFromGyro * 0.65 + dirFromAccel * 0.35 : dirFromAccel, -1, 1).toFixed(3)
    );

    // Wrist twist spin (-1 left hook .. +1 right hook) from gyro gamma (roll rotation rate) + resting roll tilt
    const spinFromTwist = clamp(avgRotG / 220, -1, 1);
    const spinFromTilt = clamp(this.smoothSteerX * 0.65, -1, 1);
    const spin = Number(
      clamp(Math.abs(avgRotG) > 55 ? spinFromTwist : spinFromTwist * 0.5 + spinFromTilt * 0.5, -1, 1).toFixed(3)
    );

    // Upward lob detection (strong upward Y/pitch lift with minimal horizontal slice)
    const isLob =
      profile === 'tennis' &&
      (avgLy > 7.5 || avgRotB > 170) &&
      Math.abs(avgLx) < Math.abs(avgLy) * 0.65 &&
      Math.abs(avgRotA) < 160;

    let kind: SwingGestureKind = 'bowling';
    switch (profile) {
      case 'bowling':
        kind = 'bowling';
        break;
      case 'tennis':
        kind = isLob ? 'tennis_lob' : direction >= 0 ? 'tennis_forehand' : 'tennis_backhand';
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

    const result: SwingResult = {
      kind,
      power,
      direction,
      spin,
      isLob,
      peakAccel: Number(this.peakAccel.toFixed(1)),
      peakGyro: Number(this.peakGyro.toFixed(0)),
    };

    // Reset capture and engage cooldown
    this.capturing = false;
    this.lastFireMs = now;
    this.peakAccel = 0;
    this.peakGyro = 0;
    this.captureSamples = 0;

    return result;
  }
}
