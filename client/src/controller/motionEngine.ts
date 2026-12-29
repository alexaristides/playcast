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

/**
 * One motion reading in the phone's own axes (X = right edge, Y = top edge, Z = out of the screen),
 * exactly as the browser reported it. Build it with `motionSampleFromEvent` so the browser's field
 * names are translated in one place.
 */
export interface MotionSample {
  timestampMs: number;
  /** Hardware delta interval in ms if provided */
  intervalMs?: number;
  /** Acceleration with gravity removed, m/s^2 (null on phones without a gyroscope) */
  ax?: number | null;
  ay?: number | null;
  az?: number | null;
  /** Acceleration including gravity, m/s^2 */
  agx?: number | null;
  agy?: number | null;
  agz?: number | null;
  /** Angular velocity about the device X / Y / Z axes, deg/s */
  rotX?: number | null;
  rotY?: number | null;
  rotZ?: number | null;
}

/** The parts of a browser DeviceMotionEvent this engine reads. */
export interface DeviceMotionLike {
  acceleration?: { x: number | null; y: number | null; z: number | null } | null;
  accelerationIncludingGravity?: { x: number | null; y: number | null; z: number | null } | null;
  rotationRate?: { alpha: number | null; beta: number | null; gamma: number | null } | null;
  interval?: number;
}

/**
 * Translate a browser DeviceMotionEvent into a MotionSample.
 *
 * `rotationRate.alpha / beta / gamma` are the rates about the device X / Y / Z axes. That is NOT the
 * same lettering as the deviceorientation angles (where alpha is about Z): Chrome, Firefox and Safari
 * all shipped rotationRate this way and the W3C spec was changed to match them.
 */
export function motionSampleFromEvent(ev: DeviceMotionLike, timestampMs: number): MotionSample {
  const acc = ev.acceleration;
  const ag = ev.accelerationIncludingGravity;
  const rot = ev.rotationRate;
  return {
    timestampMs,
    intervalMs: typeof ev.interval === 'number' && ev.interval > 0 ? ev.interval : undefined,
    ax: acc?.x,
    ay: acc?.y,
    az: acc?.z,
    agx: ag?.x,
    agy: ag?.y,
    agz: ag?.z,
    rotX: rot?.alpha,
    rotY: rot?.beta,
    rotZ: rot?.gamma,
  };
}

/** True when the sample carries at least one real sensor number (desktop browsers fire all-null events). */
export function motionSampleHasData(s: MotionSample): boolean {
  return (
    isNum(s.ax) || isNum(s.ay) || isNum(s.az) ||
    isNum(s.agx) || isNum(s.agy) || isNum(s.agz) ||
    isNum(s.rotX) || isNum(s.rotY) || isNum(s.rotZ)
  );
}

export interface OrientationSample {
  alpha: number | null; // 0..360 heading (unused: it is unstable when the phone is upright)
  beta: number | null;  // -180..180 front-back tilt
  gamma: number | null; // -90..90 left-right tilt
  screenAngle?: number; // 0, 90, -90/270, 180
  timestampMs?: number;
}

export interface SwingResult {
  kind: SwingGestureKind;
  /** Normalized 0.38..1.0 power */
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
  /** Roll in degrees relative to the zero pose (right side lower = positive) */
  rawRollDeg: number;
  /** Pitch in degrees relative to the zero pose (top edge higher = positive) */
  rawPitchDeg: number;
  /** Recent turn about the vertical axis in degrees (right = positive); eases back to 0 */
  yawDeg: number;
}

/**
 * How the phone is being held right now, in the player's own room: enough for the TV to draw the phone
 * as a bat, racket, club or rod that copies the hand. Both are unit vectors as [right, up, toward the TV].
 */
export interface LivePose {
  /** Where the top end of the phone points. */
  axis: [number, number, number];
  /** Where the screen faces. */
  face: [number, number, number];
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
  // cooldownMs: one physical swing must give exactly one swing. The stop and follow-through of a
  // real swing produce a second burst 200-400 ms later; the servers treat extra swings as flailing
  // (tennis) or an off-beat slip (tug), so those games wait a little longer before listening again.
  bowling: { accelThreshold: 8.5, gyroThreshold: 175, captureWindowMs: 110, cooldownMs: 560, powerMaxAccel: 26, powerMaxGyro: 480 },
  // Tennis: crisp living-room wrist & forearm swings while still well above aiming turns & hand tremor
  tennis: { accelThreshold: 5.4, gyroThreshold: 125, captureWindowMs: 52, cooldownMs: 450, powerMaxAccel: 22, powerMaxGyro: 440 },
  golf: { accelThreshold: 6.8, gyroThreshold: 135, captureWindowMs: 115, cooldownMs: 560, powerMaxAccel: 24, powerMaxGyro: 430 },
  bat: { accelThreshold: 5.8, gyroThreshold: 130, captureWindowMs: 36, cooldownMs: 450, powerMaxAccel: 24, powerMaxGyro: 450 },
  fishing: { accelThreshold: 6.2, gyroThreshold: 125, captureWindowMs: 65, cooldownMs: 300, powerMaxAccel: 22, powerMaxGyro: 400 },
  reflex: { accelThreshold: 4.5, gyroThreshold: 95, captureWindowMs: 22, cooldownMs: 400, powerMaxAccel: 18, powerMaxGyro: 350 },
  tug: { accelThreshold: 6.8, gyroThreshold: 125, captureWindowMs: 60, cooldownMs: 420, powerMaxAccel: 22, powerMaxGyro: 380 },
  dice: { accelThreshold: 7.8, gyroThreshold: 145, captureWindowMs: 85, cooldownMs: 520, powerMaxAccel: 24, powerMaxGyro: 420 },
  generic: { accelThreshold: 7.2, gyroThreshold: 145, captureWindowMs: 80, cooldownMs: 360, powerMaxAccel: 25, powerMaxGyro: 440 },
};

const SENSITIVITY_MULT: Record<MotionSensitivity, number> = {
  gentle: 0.76,
  standard: 1.0,
  pro: 1.24,
};

/** How the phone is being held, as a quarter turn of the screen: 0 = portrait, 90 = turned left, -90 = turned right. */
type HoldAngle = 0 | 90 | -90 | 180;

type Vec3 = readonly [number, number, number];

/** One processed motion frame in "player" terms, independent of how the phone is held. */
interface SwingFrame {
  t: number;
  linMag: number;
  gyroMag: number;
  /** Sideways acceleration across the phone as held, +right, m/s^2 (side-arm swings) */
  lat: number;
  /** Acceleration out of the plane of an arm swing, +right, m/s^2 (under-arm swings, any grip) */
  swingLat: number;
  /** How fast the phone's pointing direction is changing, deg/s (always positive) */
  sweep: number;
  /** Vertical acceleration, +up, m/s^2 */
  vert: number;
  /** Turn rate about the vertical axis, +right (clockwise from above), deg/s */
  yaw: number;
  /** Rate at which the phone's top end is rising, deg/s */
  lift: number;
  /** Wrist twist about the phone's long axis, +clockwise, deg/s */
  twist: number;
  /**
   * Which way an upright arm swing (a bowl, a cast) is heading across the room at this instant,
   * measured against where the TV is believed to be: [to the right of it, toward it]. Signed for an
   * under-arm swing; an over-arm cast turns the other way, so it reads negated.
   */
  arcR: number;
  arcF: number;
}

/**
 * How a game's swings teach the phone where the TV is. Players bowl and cast at the screen, so when
 * such a swing clearly went somewhere other than where the TV is believed to be, the belief is what
 * is wrong (the player tapped Ready facing sideways, the phone was hanging by their side when the
 * game began, or the gyroscope has drifted), and it is turned most of the way toward the swing.
 *
 * Only swings in an upright arc are used. The plane of that arc points at the TV whether the whole
 * arm swings or just the wrist, however the phone is gripped, and at every moment of the swing, so
 * it is a clean reading.
 *
 * A bowl is read when the ball is let go, which is the end of the forward swing. A fishing rod goes
 * both ways (lifted to wind up or to yank a fish, brought down to cast), so only the part where the
 * top end is coming down, the cast, is read.
 *
 * Racket and bat swings are left out on purpose. They turn about the vertical, and an arm swing and
 * a wrist flick give readings a quarter turn apart for the same shot, so they cannot say where the
 * TV is. Golf is left out because golfers stand side-on. Those games rely on the Ready tap, the
 * fresh zero each game, and the Zero button.
 */
interface HeadingAlignRule {
  kind: 'underarm' | 'overarm';
  /** Disagreement smaller than this is left alone, degrees */
  deadbandDeg: number;
  /** Share of the disagreement beyond the dead band that one swing corrects */
  gain: number;
  /** Most that one swing may correct, degrees */
  capDeg: number;
}

const HEADING_ALIGN: Partial<Record<SwingProfile, HeadingAlignRule>> = {
  bowling: { kind: 'underarm', deadbandDeg: 8, gain: 0.7, capDeg: 45 },
  fishing: { kind: 'overarm', deadbandDeg: 8, gain: 0.7, capDeg: 45 },
};
/** A swing that seems to go straight away from the TV is a wind-up or a back-swing, not evidence. */
const ALIGN_MAX_OFF_DEG = 150;
/**
 * A swing is reported the instant it is recognised, which can be before its fastest part. So it is
 * read a moment later, once the whole of it is in the buffer.
 */
const ALIGN_DELAY_MS: Record<HeadingAlignRule['kind'], number> = { underarm: 60, overarm: 150 };
/** The swing must be at least this fast at its peak, deg/s */
const ALIGN_MIN_SWEEP = 140;
/** A correction is eased in over about this long so the picture never jumps, seconds */
const ALIGN_EASE_SEC = 0.09;

const LONG_AXIS: Vec3 = [0, 1, 0];
const SIDE_AXIS: Vec3 = [1, 0, 0];

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const STANDARD_GRAVITY = 9.81;
/** Biggest starting tilt the automatic zero will accept as "straight ahead" (a manual Zero accepts anything). */
const AUTO_ZERO_MAX_ROLL_DEG = 25;
/** Time constant of the tilt smoothing filter (same as the old 0.36-per-frame filter at 60 Hz). */
const TILT_SMOOTHING_MS = 37;
/** How quickly the engine follows a change in how upright the phone is being held. */
const UPRIGHTNESS_SMOOTHING_MS = 600;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(min, Math.min(max, v));
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Wrap an angle difference into -180..+180 */
function wrapAngleDeg(deg: number): number {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(v: Vec3): Vec3 | null {
  const m = Math.hypot(v[0], v[1], v[2]);
  if (!(m > 1e-6)) return null;
  return [v[0] / m, v[1] / m, v[2] / m];
}

/** The part of `v` that lies level with the ground (at right angles to `up`), as a unit vector. */
function levelPart(v: Vec3, up: Vec3, minLen = 1e-6): Vec3 | null {
  const k = dot(v, up);
  const flat: Vec3 = [v[0] - k * up[0], v[1] - k * up[1], v[2] - k * up[2]];
  const m = Math.hypot(flat[0], flat[1], flat[2]);
  if (!(m > minLen)) return null;
  return [flat[0] / m, flat[1] / m, flat[2] / m];
}

/** Rotate `v` by `angleRad` about the unit axis `k` (Rodrigues' formula). */
function rotateAbout(v: Vec3, k: Vec3, angleRad: number): Vec3 {
  const c = Math.cos(angleRad);
  const sn = Math.sin(angleRad);
  const kxv = cross(k, v);
  const kv = dot(k, v) * (1 - c);
  return [v[0] * c + kxv[0] * sn + k[0] * kv, v[1] * c + kxv[1] * sn + k[1] * kv, v[2] * c + kxv[2] * sn + k[2] * kv];
}

/**
 * Which way is "toward the TV" for a player looking at their phone, in the phone's own frame.
 * Lying in the hand like a remote (at any roll), the top end points at the TV. Stood up in front of
 * the face, or hanging down like a golf grip, the top end says nothing about direction, and the back
 * of the phone points at the TV instead. In between the two agree, so the hand-over is seamless.
 */
function forwardFromGrip(up: Vec3): Vec3 {
  const upright = up[1] >= 0 ? smoothstep(0.75, 0.95, up[1]) : smoothstep(0.55, 0.85, -up[1]);
  return (
    levelPart([0, 1 - upright, -upright], up, 0.1) ??
    levelPart([0, 1, 0], up, 0.2) ??
    levelPart([0, 0, -1], up, 0.2) ??
    levelPart([1, 0, 0], up) ?? [0, 1, 0]
  );
}

const DEG_TO_RAD = Math.PI / 180;

function normalizeScreenAngle(angle: number | undefined): HoldAngle {
  const a = wrapAngleDeg(angle ?? 0);
  if (a > 45 && a <= 135) return 90;
  if (a < -45 && a >= -135) return -90;
  if (a > 135 || a < -135) return 180;
  return 0;
}

/** Device-frame unit vectors for the player's "forward" (top of the picture) and "right", per hold. */
function holdAxes(hold: HoldAngle): { fwd: Vec3; right: Vec3 } {
  switch (hold) {
    case 90:
      return { fwd: [1, 0, 0], right: [0, -1, 0] };
    case -90:
      return { fwd: [-1, 0, 0], right: [0, 1, 0] };
    case 180:
      return { fwd: [0, -1, 0], right: [-1, 0, 0] };
    default:
      return { fwd: [0, 1, 0], right: [1, 0, 0] };
  }
}

/**
 * Motion engine for phone-as-Wii-remote controls.
 *
 * Everything is worked out relative to gravity, not to the phone's own axes, so it behaves the same
 * whether the phone is held flat like a remote, upright like a racket or steering wheel, sideways, or
 * overhead on a sofa:
 * - Tilt (steering / aiming) comes from where "up" points in the phone's frame, with no Euler-angle
 *   flips near vertical.
 * - Swing direction comes from the turn rate about the true vertical axis.
 * - iOS and Android report acceleration with opposite signs; the sign is measured against the
 *   orientation sensor at runtime instead of being guessed from the browser name.
 * - A short ring buffer supports the Wii "hold B, swing, let go" release for Bowling and Golf.
 */
export class MotionFusionEngine {
  private sensitivity: MotionSensitivity = 'standard';
  private platform: MotionPlatform = 'desktop';

  // +1 when the browser reports acceleration the W3C way (Android), -1 when inverted (iOS).
  private accelSign: 1 | -1 = 1;
  private signEvidence = 0;

  // Where "up" points in the phone's frame (unit vector).
  private up: Vec3 = [0, 0, 1];
  private orientUp: Vec3 | null = null;
  private lastOrientMs = -1;
  // The "up" reading last used for tilt (orientation sensor, or gravity when that sensor is missing).
  private tiltUp: Vec3 | null = null;

  // Gravity estimate (m/s^2, pointing up) used when the browser gives no gravity-free reading.
  private gravInit = false;
  private gx = 0;
  private gy = 0;
  private gz = STANDARD_GRAVITY;

  private lastSampleMs = 0;

  // Recent frames for B-trigger hold-and-release swings.
  private ringBuffer: SwingFrame[] = [];
  private holdStartMs: number | null = null;

  // Swing peak-capture state
  private capturing = false;
  private captureStartMs = 0;
  private lastFireMs = -10000;
  private peakAccel = 0;
  private peakGyro = 0;
  private sumLat = 0;
  private sumSwingLat = 0;
  private sumVert = 0;
  private sumYaw = 0;
  private sumLift = 0;
  private sumTwist = 0;
  private captureSamples = 0;

  // Tilt calibration
  private hasOrientation = false;
  private pendingZero = true;
  private pendingZeroSoft = true;
  private hold: HoldAngle = 0;
  private lastScreenAngle: HoldAngle = 0;
  private zeroRoll = 0;
  private zeroPitch = 45;
  private lastRoll = 0;
  private lastPitch = 45;
  private lastTiltMs = -1;
  // 0 = phone lying flat, 1 = stood upright (see tiltFromUp).
  private uprightness = 0.5;
  private integratedYawDeg = 0;
  private smoothSteerX = 0;
  private smoothAimY = 0;

  // "Toward the TV": a direction fixed in the room, tracked in the phone's own frame by turning it
  // against the gyroscope and keeping it level with gravity. Null until the next reading sets it.
  private headingRef: Vec3 | null = null;
  private poseReady = false;
  // Correction to the heading still to be eased in, radians, + = the TV is further to the right.
  private pendingAlignRad = 0;
  // A swing waiting to be read for where it went (see HEADING_ALIGN).
  private alignProfile: SwingProfile | null = null;
  private alignDueMs = 0;

  // Live telemetry intensity (0..1)
  public liveIntensity = 0;

  constructor(platform: MotionPlatform = 'desktop') {
    this.setPlatform(platform);
  }

  public setPlatform(p: MotionPlatform): void {
    this.platform = p;
    // Starting guess only; replaced as soon as the sensors agree on the real sign.
    if (this.signEvidence === 0) this.accelSign = p === 'ios' ? -1 : 1;
  }

  public setSensitivity(s: MotionSensitivity): void {
    this.sensitivity = s;
  }

  public getSensitivity(): MotionSensitivity {
    return this.sensitivity;
  }

  /** Which way is up in the phone's frame right now (unit vector), for diagnostics and tests. */
  public getUpVector(): [number, number, number] {
    return [this.up[0], this.up[1], this.up[2]];
  }

  /** +1 if acceleration arrives the standard (Android) way round, -1 if inverted (iOS). */
  public getAccelSign(): 1 | -1 {
    return this.accelSign;
  }

  /**
   * Take the current pose as "straight ahead".
   * `soft` is for automatic zeroing at the start of a game: it will not accept a wildly tilted phone
   * as centre. If no reading has arrived yet, the first one that does becomes the zero.
   */
  public recenter(options?: { soft?: boolean }): void {
    const soft = Boolean(options?.soft);
    // A manual Zero also makes "the way I am facing now" the direction of the TV. The automatic one
    // leaves it alone: by then the player may already be standing side-on in a batting stance.
    if (!soft) {
      this.headingRef = null;
      this.pendingAlignRad = 0;
      this.alignProfile = null;
    }
    this.integratedYawDeg = 0;
    this.smoothSteerX = 0;
    this.smoothAimY = 0;
    if (this.hasOrientation && this.tiltUp) {
      this.applyZero(this.tiltUp, soft);
    } else {
      this.pendingZero = true;
      this.pendingZeroSoft = soft;
    }
  }

  public reset(): void {
    this.signEvidence = 0;
    this.accelSign = this.platform === 'ios' ? -1 : 1;
    this.up = [0, 0, 1];
    this.orientUp = null;
    this.lastOrientMs = -1;
    this.tiltUp = null;
    this.gravInit = false;
    this.lastSampleMs = 0;
    this.ringBuffer = [];
    this.holdStartMs = null;
    this.capturing = false;
    this.peakAccel = 0;
    this.peakGyro = 0;
    this.captureSamples = 0;
    this.liveIntensity = 0;
    this.hasOrientation = false;
    this.pendingZero = true;
    this.pendingZeroSoft = true;
    this.hold = 0;
    this.uprightness = 0.5;
    this.lastTiltMs = -1;
    this.integratedYawDeg = 0;
    this.smoothSteerX = 0;
    this.smoothAimY = 0;
    this.headingRef = null;
    this.poseReady = false;
    this.pendingAlignRad = 0;
    this.alignProfile = null;
    this.pointerZeroPitchDeg = null;
    this.smoothPointerX = 0;
    this.smoothPointerY = 0;
  }

  private pointerZeroPitchDeg: number | null = null;
  private smoothPointerX = 0;
  private smoothPointerY = 0;

  /**
   * Take the way the player is facing now as the direction of the TV, for the live picture of the
   * phone on the big screen. Call it at moments the player is looking at the phone (a button tap).
   */
  public zeroHeading(): void {
    this.headingRef = this.poseReady ? forwardFromGrip(this.up) : null;
    this.pendingAlignRad = 0;
    this.alignProfile = null;
    this.pointerZeroPitchDeg = null;
    this.smoothPointerX = 0;
    this.smoothPointerY = 0;
  }

  /**
   * Light-gun pointer aim (-0.98..+0.98 horizontally, -0.94..+0.94 vertically) from the phone's 3D
   * pointing direction in the room. Pointing left/right pans crosshair left/right; pointing up/down
   * moves crosshair up/down naturally without requiring wrist-roll steering.
   */
  public getPointerAim(): { x: number; y: number } | null {
    const pose = this.getPose();
    if (!pose) return null;
    const [rx, uy, fz] = pose.axis;
    const yawDeg = Math.atan2(rx, Math.max(0.22, fz)) * RAD2DEG;
    const pitchDeg = Math.asin(clamp(uy, -0.98, 0.98)) * RAD2DEG;
    if (this.pointerZeroPitchDeg === null) {
      this.pointerZeroPitchDeg = pitchDeg;
    }
    const relPitchDeg = pitchDeg - this.pointerZeroPitchDeg;
    const spanYaw = this.sensitivity === 'gentle' ? 32 : this.sensitivity === 'pro' ? 19 : 25;
    const spanPitch = this.sensitivity === 'gentle' ? 24 : this.sensitivity === 'pro' ? 15 : 19;

    const targetX = clamp(yawDeg / spanYaw, -0.98, 0.98);
    // Point phone UP (positive relPitchDeg) -> crosshair moves UP (negative Y on screen)
    const targetY = clamp(-relPitchDeg / spanPitch, -0.94, 0.94);

    // Light smoothing removes micro hand jitter while staying crisp and snappy
    this.smoothPointerX += (targetX - this.smoothPointerX) * 0.45;
    this.smoothPointerY += (targetY - this.smoothPointerY) * 0.45;
    return {
      x: Number(this.smoothPointerX.toFixed(3)),
      y: Number(this.smoothPointerY.toFixed(3)),
    };
  }

  /**
   * The phone's live pose in the player's room, or null before any sensor reading.
   * Tilt is exact (gravity); the heading drifts only as slowly as the gyroscope does.
   */
  public getPose(): LivePose | null {
    if (!this.poseReady || !this.headingRef) return null;
    const u = this.up;
    const f = this.headingRef;
    const r = cross(f, u); // the player's right
    return { axis: [r[1], u[1], f[1]], face: [r[2], u[2], f[2]] };
  }

  private trackHeading(up: Vec3, omegaDegPerSec: Vec3, dtSec: number): void {
    let h = this.headingRef;
    if (!h) {
      this.headingRef = forwardFromGrip(up);
      return;
    }
    // A direction fixed in the room turns the opposite way in the phone's frame.
    const rate = Math.hypot(omegaDegPerSec[0], omegaDegPerSec[1], omegaDegPerSec[2]);
    if (rate > 0.5) {
      const axis: Vec3 = [omegaDegPerSec[0] / rate, omegaDegPerSec[1] / rate, omegaDegPerSec[2] / rate];
      h = rotateAbout(h, axis, -rate * DEG_TO_RAD * dtSec);
    }
    // A correction learned from the last swing (see HEADING_ALIGN) is eased in, never jumped.
    if (this.pendingAlignRad !== 0) {
      const step = this.pendingAlignRad * (1 - Math.exp(-dtSec / ALIGN_EASE_SEC));
      this.pendingAlignRad = Math.abs(this.pendingAlignRad - step) < 1e-4 ? 0 : this.pendingAlignRad - step;
      // Turning the reference toward the player's right is a clockwise turn seen from above.
      h = rotateAbout(h, up, -step);
    }
    // Gravity is known exactly, so only the heading can drift: keep the reference level.
    this.headingRef = levelPart(h, up) ?? forwardFromGrip(up);
  }

  /**
   * After a swing: if it clearly travelled somewhere other than where the TV is believed to be, turn
   * that belief part of the way toward the swing. Only the picture on the TV depends on it; how the
   * swing is judged (power, direction, spin) never does.
   */
  private alignHeadingToSwing(profile: SwingProfile): void {
    const rule = HEADING_ALIGN[profile];
    if (!rule || !this.headingRef) return;
    let r = 0;
    let f = 0;
    let total = 0;
    let peakSweep = 0;
    for (const fr of this.ringBuffer) {
      // A rod is lifted (to wind up a cast, or to yank a fish) as often as it is cast. Only the cast
      // goes toward the TV, and in a rod grip that is when the top end of the phone is coming down.
      if (rule.kind === 'overarm' && fr.lift >= 0) continue;
      // How fast the phone is turning in an upright arc at this instant, deg/s. Weighting by its
      // square makes the fast, deliberate part of the swing count the most.
      const rate = Math.hypot(fr.arcR, fr.arcF);
      const w = rate * rate;
      r += fr.arcR * w;
      f += fr.arcF * w;
      total += rate * w;
      if (rate > peakSweep) peakSweep = rate;
    }
    if (rule.kind === 'overarm') {
      r = -r;
      f = -f;
    }
    const level = Math.hypot(r, f);
    // Too gentle to read, or not one clean upright arc: a sideways sweep, or a back-swing and a
    // forward swing of similar strength cancelling out.
    if (peakSweep < ALIGN_MIN_SWEEP || !(total > 0) || level < total * 0.6) return;
    const offBy = Math.atan2(r, f); // + = the swing went to the right of where the TV is believed to be
    if (Math.abs(offBy) > ALIGN_MAX_OFF_DEG * DEG_TO_RAD) return;
    const beyond = Math.abs(offBy) - rule.deadbandDeg * DEG_TO_RAD;
    if (beyond <= 0) return;
    const correction = Math.sign(offBy) * Math.min(rule.capDeg * DEG_TO_RAD, beyond * rule.gain);
    // Never let corrections stack up beyond one swing's worth before they have been applied.
    this.pendingAlignRad = clamp(this.pendingAlignRad + correction, -rule.capDeg * DEG_TO_RAD, rule.capDeg * DEG_TO_RAD);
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
   * Wii B-Trigger release: looks at the last 280ms of motion before the thumb lifted and returns the
   * swing (power, release angle, hook spin), or null if the player was not swinging, so letting go
   * while standing still never throws.
   */
  public releaseHold(profile: SwingProfile, nowMs: number = performance.now()): SwingResult | null {
    const startMs = this.holdStartMs;
    this.holdStartMs = null;
    this.capturing = false;
    if (startMs === null) return null;

    const tuning = PROFILE_TUNING[profile] ?? PROFILE_TUNING.bowling;
    const sMult = SENSITIVITY_MULT[this.sensitivity];
    if (nowMs - this.lastFireMs < tuning.cooldownMs) return null;

    const recent = this.ringBuffer.filter((f) => nowMs - f.t <= 280 && f.t >= startMs);
    if (recent.length === 0) return null;

    let maxAcc = 0;
    let maxGyro = 0;
    const sum = { lat: 0, swingLat: 0, vert: 0, yaw: 0, lift: 0, twist: 0 };
    for (const f of recent) {
      if (f.linMag > maxAcc) maxAcc = f.linMag;
      if (f.gyroMag > maxGyro) maxGyro = f.gyroMag;
      sum.lat += f.lat;
      sum.swingLat += f.swingLat;
      sum.vert += f.vert;
      sum.yaw += f.yaw;
      sum.lift += f.lift;
      sum.twist += f.twist;
    }

    // Gentle threshold so smooth swings feel effortless, while resting or changing your mind returns null.
    const minReleaseAccel = 3.6 * sMult;
    const minReleaseGyro = 72 * sMult;
    if (maxAcc < minReleaseAccel && maxGyro < minReleaseGyro) {
      return null;
    }

    const n = recent.length;
    return this.buildSwingResult(nowMs, profile, tuning, maxAcc, maxGyro, {
      lat: sum.lat / n,
      swingLat: sum.swingLat / n,
      vert: sum.vert / n,
      yaw: sum.yaw / n,
      lift: sum.lift / n,
      twist: sum.twist / n,
    });
  }

  /**
   * Decide how the phone is being held for tilt steering. The screen's own rotation is the default;
   * gravity overrules it when the phone is clearly raised on its side or upright, which also covers
   * rotation lock (where the screen never turns). An automatic zero needs stronger evidence than a
   * manual one, because the phone may just be dangling while the countdown runs.
   */
  private decideHold(up: Vec3, screenAngle: HoldAngle, soft: boolean): HoldAngle {
    const ax = Math.abs(up[0]);
    const ay = Math.abs(up[1]);
    const need = soft ? 0.7 : 0.45;
    if (ax > need && ax > ay + 0.2) return up[0] > 0 ? 90 : -90;
    // Top end up: portrait. (Top end down is how a bowling ball is carried, not an upside-down screen.)
    if (ay > need && ay > ax + 0.2 && up[1] > 0) return 0;
    return screenAngle;
  }

  /**
   * Roll (right side lower = +) and pitch (top end raised = +) in degrees for the current hold.
   *
   * People steer in two ways. With the phone lying back they roll the wrist about the phone's long
   * axis; with the phone stood up they turn it like a steering wheel about the screen. Each has its
   * own exact formula, and each formula misreads the other gesture, so the two are blended by how
   * upright the phone is being held (`uprightness`, which is only learned while the phone is level
   * so that steering itself cannot shift the blend).
   */
  private tiltFromUp(up: Vec3, hold: HoldAngle, previousPitch: number, dtMs: number | null): { roll: number; pitch: number } {
    const { fwd, right } = holdAxes(hold);
    const lat = dot(up, right);
    const along = dot(up, fwd);
    const body = Math.hypot(along, up[2]);

    if (Math.abs(lat) < 0.25 && body > 1e-3) {
      const now = Math.abs(along) / body;
      const k = dtMs === null ? 1 : 1 - Math.exp(-dtMs / UPRIGHTNESS_SMOOTHING_MS);
      this.uprightness += (now - this.uprightness) * k;
    }
    const wheel = smoothstep(0.82, 0.97, this.uprightness);
    const wristRoll = Math.atan2(-lat, Math.max(Math.abs(up[2]), 0.12)) * RAD2DEG;
    const wheelTurn = Math.atan2(-lat, Math.max(Math.abs(along), 0.12)) * RAD2DEG;
    const roll = wristRoll * (1 - wheel) + wheelTurn * wheel;

    // 0 = flat, 90 = upright, and it keeps counting smoothly when tipped past upright. With the phone
    // rolled right onto its side the reading is meaningless, so the last good value is kept.
    const pitch = body > 0.35 ? Math.atan2(along, up[2]) * RAD2DEG : previousPitch;
    return { roll, pitch };
  }

  private applyZero(up: Vec3, soft: boolean): void {
    this.hold = this.decideHold(up, this.lastScreenAngle, soft);
    const { roll, pitch } = this.tiltFromUp(up, this.hold, this.lastPitch, null);
    this.zeroRoll = soft ? clamp(roll, -AUTO_ZERO_MAX_ROLL_DEG, AUTO_ZERO_MAX_ROLL_DEG) : roll;
    this.zeroPitch = pitch;
    this.lastRoll = roll;
    this.lastPitch = pitch;
    this.pendingZero = false;
  }

  /**
   * Process one DeviceOrientation sample -> smooth, deadzoned, precision-curved tilt for steering,
   * bowling aim, tennis racket angle, and archery scope.
   */
  public processOrientation(sample: OrientationSample): CalibratedTilt {
    let up: Vec3 | null = null;
    if (isNum(sample.beta) && isNum(sample.gamma)) {
      const b = sample.beta * DEG2RAD;
      const g = sample.gamma * DEG2RAD;
      // "Up" in the phone's frame, from the W3C intrinsic Z-X'-Y'' angles.
      up = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
      this.orientUp = up;
      if (isNum(sample.timestampMs)) this.lastOrientMs = sample.timestampMs;
    }
    return this.computeTilt(up, sample.screenAngle, sample.timestampMs);
  }

  /**
   * Same result as processOrientation, but taken from the accelerometer's gravity reading. For the
   * few phones whose browser sends motion data but no orientation events.
   */
  public processGravityTilt(screenAngle?: number, timestampMs?: number): CalibratedTilt {
    return this.computeTilt(this.gravInit ? this.up : null, screenAngle, timestampMs);
  }

  private computeTilt(up: Vec3 | null, screenAngle: number | undefined, timestampMs: number | undefined): CalibratedTilt {
    if (up) {
      this.tiltUp = up;
      this.lastScreenAngle = normalizeScreenAngle(screenAngle);
      if (this.pendingZero) {
        this.applyZero(up, this.pendingZeroSoft);
      } else {
        const dtMs =
          isNum(timestampMs) && this.lastTiltMs >= 0 ? clamp(timestampMs - this.lastTiltMs, 1, 120) : 16;
        const { roll, pitch } = this.tiltFromUp(up, this.hold, this.lastPitch, dtMs);
        this.lastRoll = roll;
        this.lastPitch = pitch;
      }
      this.hasOrientation = true;
    }

    const relRoll = clamp(wrapAngleDeg(this.lastRoll - this.zeroRoll), -55, 55);
    const relPitch = clamp(wrapAngleDeg(this.lastPitch - this.zeroPitch), -45, 45);

    const applyPrecisionCurve = (deg: number, deadzone: number, maxRange: number): number => {
      const abs = Math.abs(deg);
      if (abs <= deadzone) return 0;
      const norm = clamp((abs - deadzone) / (maxRange - deadzone), 0, 1);
      const curved = 0.55 * norm + 0.45 * norm * norm * norm;
      return Math.sign(deg) * curved;
    };

    const sensBoost = this.sensitivity === 'gentle' ? 1.15 : this.sensitivity === 'pro' ? 0.9 : 1.0;
    const targetSteerX = this.hasOrientation ? clamp(applyPrecisionCurve(relRoll, 4.2, 33 / sensBoost), -1, 1) : 0;
    const targetAimY = this.hasOrientation ? clamp(applyPrecisionCurve(relPitch, 3.8, 28 / sensBoost), -1, 1) : 0;

    // Frame-rate independent smoothing (sensors run at 60 Hz on most phones but not all).
    let ema = 0.36;
    if (isNum(timestampMs)) {
      if (this.lastTiltMs >= 0) {
        const dtMs = clamp(timestampMs - this.lastTiltMs, 1, 120);
        ema = 1 - Math.exp(-dtMs / TILT_SMOOTHING_MS);
      }
      this.lastTiltMs = timestampMs;
    }
    this.smoothSteerX = this.smoothSteerX + (targetSteerX - this.smoothSteerX) * ema;
    this.smoothAimY = this.smoothAimY + (targetAimY - this.smoothAimY) * ema;

    return {
      steerX: Number(this.smoothSteerX.toFixed(3)),
      aimY: Number(this.smoothAimY.toFixed(3)),
      rawRollDeg: Number(relRoll.toFixed(1)),
      rawPitchDeg: Number(relPitch.toFixed(1)),
      yawDeg: Number(this.integratedYawDeg.toFixed(1)),
    };
  }

  /**
   * Process one DeviceMotion sample -> tracks gravity, keeps the release ring buffer, and returns a
   * SwingResult when a real gesture completes.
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

    const hasAcc = isNum(sample.ax) && isNum(sample.ay) && isNum(sample.az);
    const hasAg = isNum(sample.agx) && isNum(sample.agy) && isNum(sample.agz);

    // 1. Work out which sign convention this browser uses by comparing gravity with the orientation
    //    sensor (which is the same on every platform). Only near-still samples count.
    if (hasAg && this.orientUp && (this.lastOrientMs < 0 || Math.abs(now - this.lastOrientMs) < 500)) {
      const agRaw: Vec3 = [sample.agx as number, sample.agy as number, sample.agz as number];
      const mag = Math.hypot(agRaw[0], agRaw[1], agRaw[2]);
      if (mag > 6.5 && mag < 13.5) {
        this.signEvidence = clamp(this.signEvidence + dot(agRaw, this.orientUp) / mag, -60, 60);
        if (this.signEvidence > 8) this.accelSign = 1;
        else if (this.signEvidence < -8) this.accelSign = -1;
      }
    }
    const s = this.accelSign;

    // 2. Gravity (pointing up) and gravity-free acceleration, both in the standard sign convention.
    let lx = 0;
    let ly = 0;
    let lz = 0;
    if (hasAcc && hasAg) {
      // The phone's own fused gravity: exact even in the middle of a swing.
      this.gx = s * ((sample.agx as number) - (sample.ax as number));
      this.gy = s * ((sample.agy as number) - (sample.ay as number));
      this.gz = s * ((sample.agz as number) - (sample.az as number));
      this.gravInit = true;
      lx = s * (sample.ax as number);
      ly = s * (sample.ay as number);
      lz = s * (sample.az as number);
    } else if (hasAg) {
      // No gyroscope: estimate gravity with a low-pass filter.
      const agx = s * (sample.agx as number);
      const agy = s * (sample.agy as number);
      const agz = s * (sample.agz as number);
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
    } else if (hasAcc) {
      lx = s * (sample.ax as number);
      ly = s * (sample.ay as number);
      lz = s * (sample.az as number);
    }

    const gMag = Math.hypot(this.gx, this.gy, this.gz);
    if (this.gravInit && gMag > 3) {
      this.up = [this.gx / gMag, this.gy / gMag, this.gz / gMag];
    } else if (this.orientUp) {
      this.up = this.orientUp;
    }
    const up = this.up;

    const omega: Vec3 = [
      isNum(sample.rotX) ? sample.rotX : 0,
      isNum(sample.rotY) ? sample.rotY : 0,
      isNum(sample.rotZ) ? sample.rotZ : 0,
    ];
    const lin: Vec3 = [lx, ly, lz];
    if ((this.gravInit && gMag > 3) || this.orientUp) {
      this.poseReady = true;
      this.trackHeading(up, omega, dtSec);
    }
    // Swings are measured along the phone's own long axis: a remote, racket, bat or club grip always
    // runs along it, whichever way the screen happens to be turned.
    const fwd = LONG_AXIS;
    const right = SIDE_AXIS;

    // 3. Express the motion in player terms that do not depend on how the phone is held.
    const yaw = -dot(omega, up); // turning right about the true vertical
    const twist = dot(omega, fwd); // wrist twist about the long axis
    const lift = dot(omega, cross(fwd, up)); // pointing direction rising
    const vert = dot(lin, up);
    const lat = dot(lin, right);

    // Rotation with the wrist twist taken out = the arm swinging the phone around.
    const sw: Vec3 = [omega[0] - twist * fwd[0], omega[1] - twist * fwd[1], omega[2] - twist * fwd[2]];
    const sweep = Math.hypot(sw[0], sw[1], sw[2]);
    // For an under-arm swing the horizontal part of that rotation points to the player's right
    // whichever way the screen faces, so acceleration along it is the hand veering off line.
    const swUp = dot(sw, up);
    const axis: Vec3 = [sw[0] - swUp * up[0], sw[1] - swUp * up[1], sw[2] - swUp * up[2]];
    const axisMag = Math.hypot(axis[0], axis[1], axis[2]);
    const swingLat = axisMag > 45 ? dot(lin, axis) / axisMag : 0;

    // Recent turn, easing back to centre so it can never drift off screen.
    this.integratedYawDeg = clamp(this.integratedYawDeg * Math.pow(0.55, dtSec) + yaw * dtSec, -75, 75);

    const linMag = Math.hypot(lx, ly, lz);
    const gyroMag = Math.hypot(omega[0], omega[1], omega[2]);

    // Which way this instant of the swing is carrying the hand across the room, against the current
    // belief of where the TV is (used after the swing to keep that belief honest).
    let arcR = 0;
    let arcF = 0;
    const heading = this.headingRef;
    if (heading && this.poseReady) {
      // An arm swinging forward in an upright arc turns about the player's right: up x rotation =
      // forward. The whole rotation is used, not the twist-free part: when the phone lies across the
      // swing, the swing itself is a turn about the phone's long axis. Turning about the vertical
      // (a racket-style sweep) drops out of the cross product by itself.
      const arc = cross(up, omega);
      arcR = dot(arc, cross(heading, up));
      arcF = dot(arc, heading);
    }

    // 4. Ring buffer for Wii B-trigger hold-and-release accuracy
    this.ringBuffer.push({ t: now, linMag, gyroMag, lat, swingLat, sweep, vert, yaw, lift, twist, arcR, arcF });
    while (this.ringBuffer.length > 0 && now - this.ringBuffer[0].t > 380) {
      this.ringBuffer.shift();
    }
    if (this.alignProfile && now >= this.alignDueMs) {
      const swung = this.alignProfile;
      this.alignProfile = null;
      this.alignHeadingToSwing(swung);
    }

    // Live telemetry bar (smooth decay)
    const instantIntensity = clamp(Math.max(linMag / tuning.powerMaxAccel, gyroMag / tuning.powerMaxGyro), 0, 1);
    this.liveIntensity = Math.max(instantIntensity, this.liveIntensity * 0.85);

    // Post-swing cooldown blocks follow-through double-fires
    if (now - this.lastFireMs < tuning.cooldownMs) {
      return null;
    }

    // Wii B-Trigger hold mode (Bowling & Golf): never fire on the backswing or wind-up. The ball
    // launches when the thumb lifts (releaseHold), or on an unmistakable fast whip of the arm after
    // at least 300ms of holding, for players who forget to let go.
    if (this.holdStartMs !== null) {
      const heldFor = now - this.holdStartMs;
      const isStrongForwardWhip = heldFor >= 300 && sweep > 280 && linMag > 14.5;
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
      this.sumLat = lat;
      this.sumSwingLat = swingLat;
      this.sumVert = vert;
      this.sumYaw = yaw;
      this.sumLift = lift;
      this.sumTwist = twist;
      this.captureSamples = 1;

      if (tuning.captureWindowMs <= 25) {
        return this.finalizeCapture(now, profile, tuning);
      }
      return null;
    }

    this.peakAccel = Math.max(this.peakAccel, linMag);
    this.peakGyro = Math.max(this.peakGyro, gyroMag);
    this.sumLat += lat;
    this.sumSwingLat += swingLat;
    this.sumVert += vert;
    this.sumYaw += yaw;
    this.sumLift += lift;
    this.sumTwist += twist;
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
    const res = this.buildSwingResult(now, profile, tuning, this.peakAccel, this.peakGyro, {
      lat: this.sumLat / n,
      swingLat: this.sumSwingLat / n,
      vert: this.sumVert / n,
      yaw: this.sumYaw / n,
      lift: this.sumLift / n,
      twist: this.sumTwist / n,
    });
    this.capturing = false;
    this.peakAccel = 0;
    this.peakGyro = 0;
    this.captureSamples = 0;
    // A swing that fires while the grip is still held ends the hold.
    this.holdStartMs = null;
    return res;
  }

  private buildSwingResult(
    now: number,
    profile: SwingProfile,
    tuning: ProfileTuning,
    peakAccel: number,
    peakGyro: number,
    avg: { lat: number; swingLat: number; vert: number; yaw: number; lift: number; twist: number }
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

    // Under-arm pendulum swings (Bowling, Golf): the phone hangs down and can be gripped any way
    // round, so a turn and a wrist twist look alike and the tilt reading means nothing. The line
    // comes only from the hand veering out of the swing, and the hook only from the twist, as in
    // Wii Bowling.
    const pendulum = profile === 'bowling' || profile === 'golf';

    let rawDir: number;
    let spinValue: number;
    const spinFromTwist = clamp(avg.twist / 200, -1, 1);

    if (pendulum) {
      rawDir = clamp(avg.swingLat / 12, -1, 1) * 0.55;
      spinValue = spinFromTwist;
    } else {
      // Side-arm swings (Tennis, Bat...): which way the phone turned about the true vertical. That
      // reads the same for any grip. A straight push with no turn falls back on the sideways shove.
      const dirFromAccel = clamp(avg.lat / 11, -1, 1);
      const dirFromGyro = clamp(avg.yaw / 215, -1, 1);
      const dirFromYaw = clamp(this.integratedYawDeg / 45, -1, 1);
      rawDir =
        Math.abs(avg.yaw) > 35
          ? dirFromGyro * 0.8 + dirFromYaw * 0.2
          : dirFromAccel * 0.6 + dirFromYaw * 0.4;
      // A straight swing with the phone deliberately tilted aims that way.
      if (Math.abs(rawDir) < 0.2 && Math.abs(this.smoothSteerX) > 0.22) {
        rawDir = this.smoothSteerX * 0.82;
      }
      const spinFromTilt = clamp(this.smoothSteerX * 0.7, -1, 1);
      spinValue = Math.abs(avg.twist) > 50 ? spinFromTwist : spinFromTwist * 0.55 + spinFromTilt * 0.45;
    }
    const direction = Number(clamp(rawDir, -1, 1).toFixed(3));
    const spin = Number(clamp(spinValue, -1, 1).toFixed(3));

    // Upward lob: the phone was flicked or lifted up rather than swung across.
    const upFlick = avg.vert > 7.2 || avg.lift > 165;
    const sidewaysSwing = Math.abs(avg.lat) > 7 && Math.abs(avg.lat) > Math.abs(avg.vert);
    const isLob = profile === 'tennis' && upFlick && !sidewaysSwing && Math.abs(avg.yaw) < 165;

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
    const alignRule = HEADING_ALIGN[profile];
    if (alignRule) {
      this.alignProfile = profile;
      this.alignDueMs = now + ALIGN_DELAY_MS[alignRule.kind];
    }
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
