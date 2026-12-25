/**
 * Drawing a player's phone as the thing they are "holding" in a game (bat, racket, club, rod...),
 * from its live pose (see ../livePose). Players without a live pose (touch controls, bots) get a
 * canned pose from the game's own animation state instead, through the same drawing code.
 */
import { getLivePose, type LivePoseView, type Vec3 } from '../livePose';

export type { Vec3 };

export interface HeldPose {
  axis: Vec3;
  face: Vec3;
  /** Degrees per second the top end is turning. */
  speed: number;
  /** True when this is the player's real hand, not a canned animation. */
  live: boolean;
}

function norm(v: Vec3): Vec3 {
  const m = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / m, v[1] / m, v[2] / m];
}

function mix(a: Vec3, b: Vec3, k: number): Vec3 {
  return norm([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]);
}

/**
 * The pose to draw for a player: their live phone when it is streaming, otherwise the canned one.
 * As a phone goes quiet the picture eases back to the canned pose instead of freezing or snapping.
 */
export function heldPose(playerId: string, canned: { axis: Vec3; face?: Vec3; speed?: number }, nowMs: number = performance.now()): HeldPose {
  const live: LivePoseView | null = getLivePose(playerId, nowMs);
  const cannedAxis = norm(canned.axis);
  const cannedFace = norm(canned.face ?? [0, 0, -1]);
  if (!live) return { axis: cannedAxis, face: cannedFace, speed: canned.speed ?? 0, live: false };
  if (live.fresh >= 1) return { axis: live.axis, face: live.face, speed: live.speed, live: true };
  return {
    axis: mix(cannedAxis, live.axis, live.fresh),
    face: mix(cannedFace, live.face, live.fresh),
    speed: live.speed * live.fresh,
    live: live.fresh > 0.5,
  };
}

/** Unit vector from a compass-style description: `yaw` right of "toward the TV", `lift` above level (radians). */
export function axisFromAngles(yaw: number, lift: number): Vec3 {
  const c = Math.cos(lift);
  return [Math.sin(yaw) * c, Math.sin(lift), Math.cos(yaw) * c];
}

export interface ScreenDir {
  /** Screen offset for one unit of length (y grows downward). */
  x: number;
  y: number;
  /** How long the unit vector looks on screen (0 = pointing straight at or away from the camera). */
  len: number;
  /** Size multiplier for the far end: bigger when it comes toward the viewer, smaller toward the TV. */
  farScale: number;
}

/**
 * The view from just behind and above the player, the way console sports games show it: the
 * player's right is screen-right, up is up, and "toward the TV" goes into the picture, which reads as
 * a little up-screen and a little smaller.
 */
export function projectFromBehind(v: Vec3, forwardLift = 0.38): ScreenDir {
  const x = v[0];
  const y = -(v[1] + forwardLift * v[2]);
  return { x, y, len: Math.hypot(x, y), farScale: 1 - 0.26 * v[2] };
}

/* ------------------------------------- swing trails -------------------------------------------- */

interface TrailPoint {
  x: number;
  y: number;
  t: number;
}
const trails = new Map<string, TrailPoint[]>();
const TRAIL_MS = 190;

/** Remember where the tip was and, while it is moving fast, draw the streak it leaves. */
export function drawSwingTrail(
  ctx: CanvasRenderingContext2D,
  key: string,
  tipX: number,
  tipY: number,
  speedDegPerSec: number,
  color: string,
  width: number,
  nowMs: number = performance.now()
): void {
  let pts = trails.get(key);
  if (!pts) {
    pts = [];
    trails.set(key, pts);
    if (trails.size > 64) trails.delete(trails.keys().next().value as string);
  }
  const last = pts[pts.length - 1];
  // A jump (new game, resized screen) must not draw a streak across the picture.
  if (last && (nowMs - last.t > 120 || Math.hypot(tipX - last.x, tipY - last.y) > width * 40)) pts.length = 0;
  pts.push({ x: tipX, y: tipY, t: nowMs });
  while (pts.length > 0 && nowMs - pts[0].t > TRAIL_MS) pts.shift();
  if (pts.length < 3 || speedDegPerSec < 260) return;

  const strength = Math.min(1, (speedDegPerSec - 260) / 500);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < pts.length; i++) {
    const age = (nowMs - pts[i].t) / TRAIL_MS;
    ctx.globalAlpha = Math.max(0, (1 - age) * 0.55 * strength);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, width * (1 - age * 0.7));
    ctx.beginPath();
    ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
    ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------- baseball bat -------------------------------------------- */

export interface HeldDrawResult {
  tipX: number;
  tipY: number;
}

/**
 * A wooden bat held at (handX, handY), pointing along `pose.axis`.
 * `length` is the bat's full on-screen length when seen side-on.
 */
export function drawBat(
  ctx: CanvasRenderingContext2D,
  handX: number,
  handY: number,
  pose: HeldPose,
  length: number,
  playerColor: string,
  opts: { glow?: boolean; trailKey?: string } = {}
): HeldDrawResult {
  const d = projectFromBehind(pose.axis);
  const tipX = handX + d.x * length;
  const tipY = handY + d.y * length;
  const handleW = length * 0.075;
  const barrelW = length * 0.17 * d.farScale;

  if (opts.trailKey) drawSwingTrail(ctx, opts.trailKey, tipX, tipY, pose.speed, '#FEF3C7', barrelW * 1.15);

  ctx.save();
  if (opts.glow) {
    ctx.shadowColor = '#FDE047';
    ctx.shadowBlur = length * 0.22;
  } else {
    ctx.shadowColor = 'rgba(2,6,23,0.55)';
    ctx.shadowBlur = length * 0.07;
    ctx.shadowOffsetY = length * 0.03;
  }

  if (d.len < 0.14) {
    // Pointing almost straight at / away from the camera: we see the end of the barrel.
    ctx.fillStyle = '#F59E0B';
    ctx.strokeStyle = '#451A03';
    ctx.lineWidth = Math.max(1.5, length * 0.022);
    ctx.beginPath();
    ctx.arc(tipX, tipY, barrelW * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return { tipX, tipY };
  }

  const ux = d.x / d.len;
  const uy = d.y / d.len;
  const nx = -uy;
  const ny = ux;
  const at = (f: number, side: number, w: number): [number, number] => [
    handX + d.x * length * f + nx * side * w * 0.5,
    handY + d.y * length * f + ny * side * w * 0.5,
  ];

  const wood = ctx.createLinearGradient(handX, handY, tipX, tipY);
  wood.addColorStop(0, '#B45309');
  wood.addColorStop(0.45, '#F59E0B');
  wood.addColorStop(1, '#FDE68A');
  ctx.fillStyle = wood;
  ctx.strokeStyle = '#451A03';
  ctx.lineWidth = Math.max(1.5, length * 0.022);
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(...at(-0.03, 1, handleW));
  ctx.lineTo(...at(0.42, 1, handleW));
  ctx.lineTo(...at(0.7, 1, barrelW));
  ctx.lineTo(...at(0.95, 1, barrelW));
  const capA = Math.atan2(uy, ux);
  ctx.arc(handX + d.x * length * 0.95, handY + d.y * length * 0.95, barrelW * 0.5, capA + Math.PI / 2, capA - Math.PI / 2, true);
  ctx.lineTo(...at(0.7, -1, barrelW));
  ctx.lineTo(...at(0.42, -1, handleW));
  ctx.lineTo(...at(-0.03, -1, handleW));
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.stroke();

  // Grip tape in the player's colour, and the knob.
  ctx.strokeStyle = playerColor;
  ctx.lineCap = 'butt';
  ctx.lineWidth = handleW * 1.15;
  ctx.beginPath();
  ctx.moveTo(handX + d.x * length * 0.04, handY + d.y * length * 0.04);
  ctx.lineTo(handX + d.x * length * 0.26, handY + d.y * length * 0.26);
  ctx.stroke();
  ctx.fillStyle = '#78350F';
  ctx.strokeStyle = '#451A03';
  ctx.lineWidth = Math.max(1, length * 0.016);
  ctx.beginPath();
  ctx.arc(handX - d.x * length * 0.03, handY - d.y * length * 0.03, handleW * 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  return { tipX, tipY };
}

/* ------------------------------------- tennis racket ------------------------------------------- */

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** The same pose seen from the other end of the court (a player drawn facing the camera). */
export function mirroredForFarSide(pose: HeldPose): HeldPose {
  return {
    ...pose,
    axis: [-pose.axis[0], pose.axis[1], -pose.axis[2]],
    face: [-pose.face[0], pose.face[1], -pose.face[2]],
  };
}

/**
 * A racket held at (handX, handY). The head is drawn as the true outline of a tilted hoop, so
 * turning the wrist shows the strings opening and closing just as the phone's screen does.
 */
export function drawRacket(
  ctx: CanvasRenderingContext2D,
  handX: number,
  handY: number,
  pose: HeldPose,
  length: number,
  playerColor: string,
  opts: { glow?: boolean; trailKey?: string } = {}
): HeldDrawResult {
  const d = projectFromBehind(pose.axis);
  // Across the strings, at right angles to the shaft.
  const side = cross(pose.axis, pose.face);
  const sm = Math.hypot(side[0], side[1], side[2]) || 1;
  const s = projectFromBehind([side[0] / sm, side[1] / sm, side[2] / sm]);

  const headCx = handX + d.x * length * 0.7;
  const headCy = handY + d.y * length * 0.7;
  const ax = d.x * length * 0.3;
  const ay = d.y * length * 0.3;
  const bx = s.x * length * 0.22 * d.farScale;
  const by = s.y * length * 0.22 * d.farScale;
  const tipX = headCx + ax;
  const tipY = headCy + ay;

  if (opts.trailKey) drawSwingTrail(ctx, opts.trailKey, tipX, tipY, pose.speed, '#FFFFFF', length * 0.2);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (opts.glow) {
    ctx.shadowColor = '#FDE047';
    ctx.shadowBlur = length * 0.25;
  } else {
    ctx.shadowColor = 'rgba(2,6,23,0.5)';
    ctx.shadowBlur = length * 0.06;
    ctx.shadowOffsetY = length * 0.03;
  }

  // Handle and throat.
  const throatX = headCx - ax;
  const throatY = headCy - ay;
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = length * 0.105;
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(throatX, throatY);
  ctx.stroke();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = length * 0.06;
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(throatX, throatY);
  ctx.stroke();
  ctx.strokeStyle = playerColor;
  ctx.lineWidth = length * 0.075;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(handX + d.x * length * 0.2, handY + d.y * length * 0.2);
  ctx.stroke();
  ctx.lineCap = 'round';

  const hoop = () => {
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const x = headCx + ax * Math.cos(a) + bx * Math.sin(a);
      const y = headCy + ay * Math.cos(a) + by * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  // Strings.
  hoop();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  ctx.save();
  hoop();
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = Math.max(0.75, length * 0.011);
  for (let k = -3; k <= 3; k++) {
    const f = k / 4;
    ctx.beginPath();
    ctx.moveTo(headCx + ax * f - bx, headCy + ay * f - by);
    ctx.lineTo(headCx + ax * f + bx, headCy + ay * f + by);
    ctx.moveTo(headCx + bx * f - ax, headCy + by * f - ay);
    ctx.lineTo(headCx + bx * f + ax, headCy + by * f + ay);
    ctx.stroke();
  }
  ctx.restore();

  // Frame.
  hoop();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = length * 0.085;
  ctx.stroke();
  hoop();
  ctx.strokeStyle = playerColor;
  ctx.lineWidth = length * 0.05;
  ctx.stroke();
  ctx.restore();
  return { tipX, tipY };
}

/* ------------------------------------- golf club ----------------------------------------------- */

/** A golf club gripped at (handX, handY); the shaft runs along the pose and the head sits at its end. */
export function drawClub(
  ctx: CanvasRenderingContext2D,
  handX: number,
  handY: number,
  pose: HeldPose,
  length: number,
  playerColor: string,
  opts: { trailKey?: string } = {}
): HeldDrawResult {
  const d = projectFromBehind(pose.axis);
  const tipX = handX + d.x * length;
  const tipY = handY + d.y * length;
  const side = cross(pose.axis, pose.face);
  const sm = Math.hypot(side[0], side[1], side[2]) || 1;
  const s = projectFromBehind([side[0] / sm, side[1] / sm, side[2] / sm]);
  const headLen = length * 0.2 * d.farScale;
  const headThick = length * 0.11 * d.farScale;

  if (opts.trailKey) drawSwingTrail(ctx, opts.trailKey, tipX, tipY, pose.speed, '#E0F2FE', headThick * 1.6);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(2,6,23,0.5)';
  ctx.shadowBlur = length * 0.06;
  ctx.shadowOffsetY = length * 0.025;

  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(4, length * 0.075);
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = Math.max(2, length * 0.04);
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();
  // Grip in the player's colour.
  ctx.strokeStyle = playerColor;
  ctx.lineWidth = Math.max(3, length * 0.065);
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(handX + d.x * length * 0.24, handY + d.y * length * 0.24);
  ctx.stroke();

  // Club head: a short blade sticking out sideways from the end of the shaft.
  const ux = d.len > 0.05 ? d.x / d.len : 0;
  const uy = d.len > 0.05 ? d.y / d.len : 1;
  ctx.fillStyle = '#F1F5F9';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(1.5, length * 0.022);
  ctx.beginPath();
  ctx.moveTo(tipX + ux * headThick * 0.35, tipY + uy * headThick * 0.35);
  ctx.lineTo(tipX + s.x * headLen + ux * headThick * 0.35, tipY + s.y * headLen + uy * headThick * 0.35);
  ctx.lineTo(tipX + s.x * headLen - ux * headThick * 0.65, tipY + s.y * headLen - uy * headThick * 0.65);
  ctx.lineTo(tipX - ux * headThick * 0.65, tipY - uy * headThick * 0.65);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  return { tipX, tipY };
}

/* ------------------------------------- 60 fps glide for 30 Hz values --------------------------- */

interface GlideState {
  cur: number;
  prev: number;
  curAt: number;
  stepMs: number;
  shown: number;
  shownAt: number;
}
const glides = new Map<string, GlideState>();

/**
 * A value that arrives with the game state (30 times a second), drawn smoothly at the screen's own
 * frame rate without adding lag: between updates it keeps moving at its current speed, and it settles
 * within a couple of frames when the value stops. Use it for things the player steers continuously
 * (an aiming reticle, a craft's lean) and for anything they time a swing against (a pitch, a ball).
 * `key` must be unique per value per player. A change bigger than `snapOver` is a reset (new pitch,
 * new round) and is shown at once rather than as a streak across the screen.
 */
export function glide(key: string, value: number, nowMs: number = performance.now(), snapOver = Infinity): number {
  let s = glides.get(key);
  if (!s || nowMs - s.shownAt > 400 || !Number.isFinite(s.shown) || Math.abs(value - s.cur) > snapOver) {
    if (!s && glides.size > 256) glides.delete(glides.keys().next().value as string);
    s = { cur: value, prev: value, curAt: nowMs, stepMs: 33, shown: value, shownAt: nowMs };
    glides.set(key, s);
    return value;
  }
  if (value !== s.cur) {
    s.prev = s.cur;
    s.stepMs = Math.max(16, Math.min(100, nowMs - s.curAt));
    s.cur = value;
    s.curAt = nowMs;
  }
  const sinceUpdate = nowMs - s.curAt;
  // Two missed updates in a row means it has stopped: no more carrying forward.
  const perMs = sinceUpdate < 70 ? (s.cur - s.prev) / s.stepMs : 0;
  const target = s.cur + perMs * Math.min(sinceUpdate, 34);
  const dt = nowMs - s.shownAt;
  if (dt > 0) {
    s.shown += (target - s.shown) * (1 - Math.exp(-dt / 16));
    s.shownAt = nowMs;
  }
  return s.shown;
}
