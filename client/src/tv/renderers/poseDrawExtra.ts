/**
 * More of the live phone mirror (see ./poseDraw): the fishing rod, the quick-draw snowball launcher,
 * the tug-of-war lean and the banking sleighs, plus the small per-player animation memory those
 * renderers share so canned poses and 30 Hz server values glide at the screen's own frame rate.
 */
import { drawSwingTrail, type HeldDrawResult, type ScreenDir, type Vec3 } from './poseDraw';

const OUTLINE = '#0F172A';
const WOOD_OUTLINE = '#451A03';

/* ----------------------------- per-player animation memory ------------------------------------- */

const CHANNELS = 12;
/** A gap this long between frames (new game, hidden tab) restarts the easing instead of sliding. */
const SLOT_GAP_MS = 400;
const NEVER = -1e12;

export interface MirrorSlot {
  /** Eased values, one per channel (see easeToward). */
  v: Float64Array;
  set: Uint8Array;
  /** Milliseconds since the previous frame used this slot (0 on the first frame or after a gap). */
  dt: number;
  at: number;
  state: string;
  prevState: string;
  stateAt: number;
}

const slotsByGame = new Map<string, Map<string, MirrorSlot>>();

/** One player's animation memory for one game. Call it once per player per frame. */
export function mirrorSlot(game: string, playerId: string, nowMs: number = performance.now()): MirrorSlot {
  let byPlayer = slotsByGame.get(game);
  if (!byPlayer) {
    byPlayer = new Map();
    slotsByGame.set(game, byPlayer);
  }
  let s = byPlayer.get(playerId);
  if (!s) {
    s = {
      v: new Float64Array(CHANNELS),
      set: new Uint8Array(CHANNELS),
      dt: 0,
      at: nowMs,
      state: '',
      prevState: '',
      stateAt: NEVER,
    };
    byPlayer.set(playerId, s);
    if (byPlayer.size > 32) byPlayer.delete(byPlayer.keys().next().value as string);
    return s;
  }
  const dt = nowMs - s.at;
  if (dt < 0 || dt > SLOT_GAP_MS) {
    s.set.fill(0);
    s.dt = 0;
    s.state = '';
    s.prevState = '';
    s.stateAt = NEVER;
  } else {
    s.dt = dt;
  }
  s.at = nowMs;
  return s;
}

/**
 * Eases channel `ch` toward `target` with time constant `tauMs` (`tauDownMs` when falling) and
 * returns the eased value. Independent of the frame rate; the first call snaps to the target.
 */
export function easeToward(s: MirrorSlot, ch: number, target: number, tauMs: number, tauDownMs: number = tauMs): number {
  if (!s.set[ch]) {
    s.set[ch] = 1;
    s.v[ch] = target;
    return target;
  }
  const cur = s.v[ch];
  const tau = target >= cur ? tauMs : tauDownMs;
  const next = cur + (target - cur) * (1 - Math.exp(-s.dt / tau));
  s.v[ch] = next;
  return next;
}

/** Eases a direction (channels `ch`..`ch + 2`) toward `target`, writing the result into `target`. */
export function easeAxisToward(s: MirrorSlot, ch: number, target: Vec3, tauMs: number): Vec3 {
  target[0] = easeToward(s, ch, target[0], tauMs);
  target[1] = easeToward(s, ch + 1, target[1], tauMs);
  target[2] = easeToward(s, ch + 2, target[2], tauMs);
  return target;
}

/** Remembers a per-player state label and returns the milliseconds since it last changed. */
export function sinceStateChange(s: MirrorSlot, value: string, nowMs: number): number {
  if (value !== s.state) {
    s.stateAt = s.state === '' ? NEVER : nowMs;
    s.prevState = s.state;
    s.state = value;
  }
  return nowMs - s.stateAt;
}

/**
 * A pose in a character's own frame ([its right, up, the way it faces]) turned into the camera's
 * frame for `projectFromBehind`. `sinYaw` / `cosYaw` describe which way the character faces on screen:
 * (0, 1) = away from the camera, (1, 0) = toward screen-right, (-1, 0) = toward screen-left.
 */
export function turnPose(v: Vec3, sinYaw: number, cosYaw: number): Vec3 {
  return [v[0] * cosYaw + v[2] * sinYaw, v[1], -v[0] * sinYaw + v[2] * cosYaw];
}

/* ------------------------------------------ hands ---------------------------------------------- */

/** A mitten in the player's colour: the hand that holds the rod, the launcher or the rope. */
export function drawMitten(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(1.5, r * 0.3);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.32, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/* --------------------------------------- fishing rod ------------------------------------------- */

const rodPt = { x: 0, y: 0, nx: 0, ny: 0 };

/** Point and unit normal at `t` along the (bent) rod: a quadratic from the hand through `c` to the tip. */
function rodAt(t: number, hx: number, hy: number, cx: number, cy: number, tx: number, ty: number): void {
  const a = (1 - t) * (1 - t);
  const b = 2 * (1 - t) * t;
  const c = t * t;
  rodPt.x = a * hx + b * cx + c * tx;
  rodPt.y = a * hy + b * cy + c * ty;
  const dx = 2 * (1 - t) * (cx - hx) + 2 * t * (tx - cx);
  const dy = 2 * (1 - t) * (cy - hy) + 2 * t * (ty - cy);
  const dl = Math.hypot(dx, dy) || 1;
  rodPt.nx = -dy / dl;
  rodPt.ny = dx / dl;
}

/**
 * A bamboo fishing rod held at (handX, handY) and pointing along `dir` (a projected pose axis).
 * `pullX` / `pullY` bend the tip by that many pixels (a fish on the line). `side` is the side of the
 * rod the reel sits on. Returns where the (bent) tip is, for the line.
 */
export function drawFishingRod(
  ctx: CanvasRenderingContext2D,
  handX: number,
  handY: number,
  dir: ScreenDir,
  length: number,
  playerColor: string,
  side: 1 | -1,
  opts: { pullX?: number; pullY?: number; glow?: boolean } = {}
): HeldDrawResult {
  const dx = dir.x * length;
  const dy = dir.y * length;
  const tipX = handX + dx + (opts.pullX ?? 0);
  const tipY = handY + dy + (opts.pullY ?? 0);
  const gripW = Math.max(4, length * 0.066);
  const lw = Math.max(1.2, length * 0.014);
  const beadR = Math.max(2.2, length * 0.024) * dir.farScale;

  ctx.save();
  ctx.lineJoin = 'round';
  if (opts.glow) {
    ctx.shadowColor = '#FDE047';
    ctx.shadowBlur = length * 0.16;
  } else {
    ctx.shadowColor = 'rgba(2,6,23,0.45)';
    ctx.shadowBlur = length * 0.05;
    ctx.shadowOffsetY = length * 0.02;
  }

  if (dir.len < 0.12) {
    // Pointing almost straight at / away from the camera: we see the butt of the handle.
    ctx.fillStyle = '#D9A066';
    ctx.strokeStyle = WOOD_OUTLINE;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(handX, handY, gripW * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    const cx = handX + dx * 0.6;
    const cy = handY + dy * 0.6;

    // The blank: a thin tapering strip that follows the bend.
    const steps = 10;
    const from = 0.14;
    ctx.beginPath();
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i <= steps; i++) {
        const t = from + (1 - from) * ((pass === 0 ? i : steps - i) / steps);
        rodAt(t, handX, handY, cx, cy, tipX, tipY);
        const half = (pass === 0 ? 0.5 : -0.5) * Math.max(1.7, length * (0.05 - 0.034 * t)) * (1 + (dir.farScale - 1) * t);
        const px = rodPt.x + rodPt.nx * half;
        const py = rodPt.y + rodPt.ny * half;
        if (pass === 0 && i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.closePath();
    const cane = ctx.createLinearGradient(handX, handY, tipX, tipY);
    cane.addColorStop(0, '#B45309');
    cane.addColorStop(0.5, '#EAB308');
    cane.addColorStop(1, '#FEF08A');
    ctx.fillStyle = cane;
    ctx.strokeStyle = WOOD_OUTLINE;
    ctx.lineWidth = lw;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.stroke();

    // Bamboo joints.
    ctx.lineWidth = Math.max(1, lw * 0.8);
    ctx.beginPath();
    for (let j = 0; j < 3; j++) {
      const t = 0.38 + j * 0.2;
      rodAt(t, handX, handY, cx, cy, tipX, tipY);
      const half = 0.5 * Math.max(1.7, length * (0.05 - 0.034 * t));
      ctx.moveTo(rodPt.x + rodPt.nx * half, rodPt.y + rodPt.ny * half);
      ctx.lineTo(rodPt.x - rodPt.nx * half, rodPt.y - rodPt.ny * half);
    }
    ctx.stroke();

    // Cork handle.
    rodAt(0.2, handX, handY, cx, cy, tipX, tipY);
    const gx = rodPt.x;
    const gy = rodPt.y;
    ctx.lineCap = 'round';
    ctx.strokeStyle = WOOD_OUTLINE;
    ctx.lineWidth = gripW + lw * 2;
    ctx.beginPath();
    ctx.moveTo(handX - dx * 0.1, handY - dy * 0.1);
    ctx.lineTo(gx, gy);
    ctx.stroke();
    ctx.strokeStyle = '#D9A066';
    ctx.lineWidth = gripW;
    ctx.stroke();

    // Reel in the player's colour, on the outside of the handle.
    const reelR = Math.max(3, length * 0.052);
    const off = (gripW * 0.5 + reelR * 0.7) * side;
    const rx = gx + rodPt.nx * off;
    const ry = gy + rodPt.ny * off;
    ctx.fillStyle = playerColor;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(rx, ry, reelR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.arc(rx, ry, reelR * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tip ring in the player's colour: where the line leaves the rod.
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = playerColor;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.arc(tipX, tipY, beadR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  return { tipX, tipY };
}

/** Fishing line between two points. `sag` is how far (pixels) the middle hangs below a straight line. */
export function drawFishingLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, sag: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + sag * 2, x1, y1);
  // A dark under-stroke keeps the white line visible over the snow as well as the water.
  ctx.strokeStyle = 'rgba(15,23,42,0.42)';
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------------ snowball launcher ---------------------------------------- */

/** Starts a path in a local frame (x along the launcher, y toward its top); `ctx.restore()` ends it. */
function beginLocal(ctx: CanvasRenderingContext2D, ox: number, oy: number, ax: number, ay: number, bx: number, by: number): void {
  ctx.save();
  ctx.transform(ax, ay, bx, by, ox, oy);
  ctx.beginPath();
}

/**
 * A chunky toy snowball launcher held at (handX, handY), its barrel along `dir` (a projected pose
 * axis). `flip` says which way its top faces as it swings: 1 for a character facing screen-right or
 * away from the camera, -1 for one facing screen-left. Returns the muzzle position.
 */
export function drawSnowballLauncher(
  ctx: CanvasRenderingContext2D,
  handX: number,
  handY: number,
  dir: ScreenDir,
  length: number,
  playerColor: string,
  flip: 1 | -1,
  opts: { loaded?: boolean; trailKey?: string; speed?: number } = {}
): HeldDrawResult {
  const L = length;
  const loaded = opts.loaded !== false;
  const lw = Math.max(1.5, L * 0.04);
  const thick = 0.5 * (1 + dir.farScale);

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = lw;

  if (dir.len < 0.2) {
    // Looking along the barrel (it points at the camera or straight away from it).
    const cx = handX + dir.x * L;
    const cy = handY + dir.y * L - 0.3 * L;
    const r = 0.26 * L * thick;
    if (opts.trailKey) drawSwingTrail(ctx, opts.trailKey, cx, cy, opts.speed ?? 0, '#FFFFFF', L * 0.2);
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(handX - 0.09 * L, handY - 0.22 * L, 0.18 * L, 0.36 * L, 0.06 * L);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(224,242,254,0.92)';
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.75, r * 0.7, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = playerColor;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (dir.farScale >= 1) {
      // Toward the camera: the orange toy muzzle, and the snowball waiting in it.
      ctx.fillStyle = '#FB923C';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.74, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = loaded ? '#FFFFFF' : '#1E293B';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.44, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    drawMitten(ctx, handX, handY, 0.13 * L, playerColor);
    ctx.restore();
    return { tipX: cx, tipY: cy };
  }

  // Side-on. Never thinner than 45% length, so it stays a launcher and not a sliver.
  const f = Math.max(0.45, dir.len);
  const ux = dir.x / dir.len;
  const uy = dir.y / dir.len;
  const ax = ux * f;
  const ay = uy * f;
  const bx = flip * uy * thick;
  const by = -flip * ux * thick;
  const tipX = handX + ax * L + bx * 0.32 * L;
  const tipY = handY + ay * L + by * 0.32 * L;
  if (opts.trailKey) drawSwingTrail(ctx, opts.trailKey, tipX, tipY, opts.speed ?? 0, '#FFFFFF', L * 0.2);

  ctx.shadowColor = 'rgba(2,6,23,0.5)';
  ctx.shadowBlur = L * 0.1;
  ctx.shadowOffsetY = L * 0.04;

  // Grip.
  ctx.fillStyle = '#334155';
  beginLocal(ctx, handX, handY, ax, ay, bx, by);
  ctx.roundRect(-0.09 * L, -0.14 * L, 0.18 * L, 0.36 * L, 0.06 * L);
  ctx.restore();
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.stroke();

  // Barrel.
  ctx.fillStyle = '#E0F2FE';
  beginLocal(ctx, handX, handY, ax, ay, bx, by);
  ctx.roundRect(0.42 * L, 0.2 * L, 0.46 * L, 0.24 * L, 0.05 * L);
  ctx.restore();
  ctx.fill();
  ctx.stroke();

  // Flared orange toy muzzle.
  ctx.fillStyle = '#FB923C';
  beginLocal(ctx, handX, handY, ax, ay, bx, by);
  ctx.moveTo(0.8 * L, 0.17 * L);
  ctx.lineTo(1.0 * L, 0.08 * L);
  ctx.lineTo(1.0 * L, 0.56 * L);
  ctx.lineTo(0.8 * L, 0.47 * L);
  ctx.closePath();
  ctx.restore();
  ctx.fill();
  ctx.stroke();

  // Snowball hopper on top.
  ctx.fillStyle = 'rgba(224,242,254,0.92)';
  beginLocal(ctx, handX, handY, ax, ay, bx, by);
  ctx.arc(0.12 * L, 0.5 * L, 0.2 * L, 0, Math.PI);
  ctx.closePath();
  ctx.restore();
  ctx.fill();
  ctx.stroke();

  // Body in the player's colour, with a stripe.
  ctx.fillStyle = playerColor;
  beginLocal(ctx, handX, handY, ax, ay, bx, by);
  ctx.roundRect(-0.22 * L, 0.12 * L, 0.72 * L, 0.4 * L, 0.12 * L);
  ctx.restore();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  beginLocal(ctx, handX, handY, ax, ay, bx, by);
  ctx.roundRect(-0.1 * L, 0.36 * L, 0.46 * L, 0.07 * L, 0.035 * L);
  ctx.restore();
  ctx.fill();

  // Snowballs: two in the hopper, one in the muzzle when loaded.
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#64748B';
  ctx.lineWidth = Math.max(1, lw * 0.6);
  beginLocal(ctx, handX, handY, ax, ay, bx, by);
  ctx.arc(0.05 * L, 0.6 * L, 0.055 * L, 0, Math.PI * 2);
  ctx.moveTo(0.245 * L, 0.585 * L);
  ctx.arc(0.19 * L, 0.585 * L, 0.055 * L, 0, Math.PI * 2);
  if (loaded) {
    ctx.moveTo(1.11 * L, 0.32 * L);
    ctx.arc(1.0 * L, 0.32 * L, 0.11 * L, 0, Math.PI * 2);
  }
  ctx.restore();
  ctx.fill();
  ctx.stroke();

  drawMitten(ctx, handX, handY, 0.13 * L, playerColor);
  ctx.restore();
  return { tipX, tipY };
}

/**
 * The snowball a launcher just fired: a puff at the muzzle and the ball flying off along (ux, uy).
 * `shrink` makes it get smaller as it goes (a shot away from the camera).
 */
export function drawSnowShot(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  ux: number,
  uy: number,
  ageMs: number,
  radius: number,
  reach: number,
  shrink = 0
): void {
  const LIFE = 460;
  if (ageMs < 0 || ageMs > LIFE) return;
  const u = ageMs / LIFE;
  ctx.save();
  if (ageMs < 200) {
    ctx.globalAlpha = 0.8 * (1 - ageMs / 200);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(2, radius * 0.5);
    ctx.beginPath();
    ctx.arc(x0, y0, radius * (1.2 + ageMs / 45), 0, Math.PI * 2);
    ctx.stroke();
  }
  const fade = u > 0.75 ? (1 - u) / 0.25 : 1;
  for (let i = 3; i >= 0; i--) {
    const back = Math.max(0, u - i * 0.035);
    const r = radius * (1 - shrink * back) * (1 - i * 0.17);
    ctx.globalAlpha = fade * (i === 0 ? 1 : 0.32 - i * 0.07);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x0 + ux * reach * back, y0 + uy * reach * back, Math.max(1, r), 0, Math.PI * 2);
    ctx.fill();
    if (i === 0) {
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = Math.max(1, radius * 0.18);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* ---------------------------------------- tug of war ------------------------------------------- */

/**
 * How hard a rope puller is heaving, from the phone's pose: about 0 with the phone pointing at the
 * TV (arms out, relaxed), rising to 1 as its top end swings up and back toward the player; a little
 * below 0 when it tips down and forward.
 */
export function pullLean(axis: Vec3): number {
  return Math.max(-0.25, Math.min(1.15, (axis[1] - axis[2] + 0.75) / 1.75));
}

/** One arm from a shoulder to a hand. `sag` (pixels) bends the elbow; 0 is a straight, taut arm. */
export function drawArm(
  ctx: CanvasRenderingContext2D,
  shoulderX: number,
  shoulderY: number,
  handX: number,
  handY: number,
  sag: number,
  color: string,
  width: number
): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.quadraticCurveTo((shoulderX + handX) / 2, (shoulderY + handY) / 2 + sag * 2, handX, handY);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = width + 3;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------------------ sleighs -------------------------------------------- */

/**
 * Snow thrown up by a top-down sleigh carving a turn, drawn in the sleigh's own (already rotated and
 * scaled) frame: the tracks behind the runners curve away from the turn and the outer runner sprays.
 * `bank` is the eased steer, -1..1.
 */
export function drawSleighCarve(ctx: CanvasRenderingContext2D, bank: number, time: number): void {
  const amt = Math.abs(bank);
  if (amt < 0.06) return;
  const out = bank > 0 ? -1 : 1; // the outside of the turn, in sleigh space
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#38BDF8';
  ctx.globalAlpha = 0.18 + 0.3 * amt;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let rx = -20; rx <= 20; rx += 40) {
    ctx.moveTo(rx, 24);
    ctx.quadraticCurveTo(rx + out * 3 * amt, 42, rx + out * 20 * amt, 62);
  }
  ctx.stroke();
  if (amt > 0.25) {
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = 'rgba(56,189,248,0.55)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      const u = (time * 2.6 + i * 0.2) % 1;
      ctx.globalAlpha = (1 - u) * Math.min(1, (amt - 0.25) * 2.2);
      ctx.beginPath();
      ctx.arc(out * (22 + u * 20 + (i % 2) * 5), 6 + i * 5 + u * 12, 4.2 - u * 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * A little flying sleigh seen from the side, nose to the right, drawn around a rider whose token sits
 * at the origin (token radius about 21): the hull hangs below so the rider's name plate lands on its
 * side panel. Draw it before the token, inside whatever bank rotation the caller has set.
 */
export function drawFlyingSleigh(ctx: CanvasRenderingContext2D, playerColor: string, time: number, seed: number): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Stardust trailing behind.
  for (let i = 0; i < 5; i++) {
    const u = (time * 1.4 + i * 0.2 + seed * 0.37) % 1;
    ctx.globalAlpha = (1 - u) * 0.85;
    ctx.fillStyle = i % 2 === 0 ? '#FEF08A' : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-58 - u * 46, 36 + Math.sin(u * 6 + i * 2.1 + seed) * 8, 3.2 - u * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Golden runner with a curled front, and its struts.
  ctx.beginPath();
  ctx.moveTo(-46, 59);
  ctx.lineTo(34, 59);
  ctx.quadraticCurveTo(56, 59, 56, 42);
  ctx.moveTo(-28, 59);
  ctx.lineTo(-28, 48);
  ctx.moveTo(22, 59);
  ctx.lineTo(22, 48);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 3.6;
  ctx.stroke();

  // Sack of presents behind the rider.
  ctx.fillStyle = '#92400E';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(-36, 6, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FDE047';
  ctx.fillRect(-44, -12, 11, 9);
  ctx.strokeRect(-44, -12, 11, 9);

  // Hull: high back rest, curled nose.
  ctx.shadowColor = 'rgba(2,6,23,0.5)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = playerColor;
  ctx.beginPath();
  ctx.moveTo(-52, -2);
  ctx.quadraticCurveTo(-58, 46, -34, 50);
  ctx.lineTo(28, 50);
  ctx.quadraticCurveTo(52, 50, 58, 14);
  ctx.quadraticCurveTo(48, 22, 36, 20);
  ctx.lineTo(-30, 20);
  ctx.quadraticCurveTo(-40, 18, -43, -2);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.stroke();
  // Trim.
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-38, 24.5);
  ctx.lineTo(38, 24.5);
  ctx.stroke();
  ctx.restore();
}
