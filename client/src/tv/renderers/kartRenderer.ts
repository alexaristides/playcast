import { AVATAR_OPTIONS } from '@shared/avatars';
import {
  KART_BOOST_PADS,
  KART_LAPS,
  KART_POSTS,
  KART_SHARDS,
  KART_TRACK_BOUNDS,
  KART_TRACK_SAMPLES,
  trackPointAt,
} from '@shared/kartTrack';
import { drawRoundedRect, type PlayerMetaMap } from './renderUtils';

/**
 * Aurora Grand Prix on the TV.
 *
 * The WHOLE circuit is always on screen (everyone races on one shared view), drawn as a slightly
 * tilted slab of northern lights floating over snowy peaks. The circuit comes from
 * shared/kartTrack.ts, the same file the server simulates, so a kart drawn on the ribbon is on
 * the ribbon and a kart drawn past its edge is falling.
 *
 * On a tall, narrow screen (a phone standing in as the TV) the circuit is turned a quarter turn
 * so it still fills the screen. It is a pure rotation, never a mirror image, so "left" stays the
 * kart's own left.
 */

const TAU = Math.PI * 2;
const FONT = '"Fredoka", "Nunito", system-ui, sans-serif';

export interface KartView {
  /** Screen px per track unit, across the screen. */
  scale: number;
  /** Extra squash down the screen: the pseudo-3D tilt (1 = straight down from above). */
  tilt: number;
  /** True when the circuit is turned a quarter turn to fit a tall screen. */
  rotated: boolean;
  /** Screen position of the top-left corner of the circuit's box. */
  ox: number;
  oy: number;
}

const MIN_TILT = 0.7;
const MAX_TILT = 0.9;

/** How the circuit is fitted to a canvas of w x h px: as large as it can be, fully visible. */
export function kartView(w: number, h: number): KartView {
  const b = KART_TRACK_BOUNDS;
  const worldW = b.maxX - b.minX;
  const worldH = b.maxY - b.minY;
  const pad = Math.max(6, Math.min(w, h) * 0.018);
  // Room above the circuit for the name tags of karts on its top edge.
  const headroom = Math.min(26, h * 0.05);
  const availW = Math.max(1, w - pad * 2);
  const availH = Math.max(1, h - pad * 2 - headroom);

  const fit = (rotated: boolean) => {
    const across = rotated ? worldH : worldW;
    const down = rotated ? worldW : worldH;
    let scale = availW / across;
    const tilt = Math.max(MIN_TILT, Math.min(MAX_TILT, availH / (down * scale)));
    if (down * scale * tilt > availH) scale = availH / (down * tilt);
    return { scale, tilt, across, down };
  };
  const flat = fit(false);
  const turned = fit(true);
  // Only turn the circuit when that is clearly bigger (a tall phone), never on a TV-shaped screen.
  const rotated = turned.scale > flat.scale * 1.1;
  const f = rotated ? turned : flat;
  return {
    scale: f.scale,
    tilt: f.tilt,
    rotated,
    ox: (w - f.across * f.scale) / 2,
    oy: pad + headroom + (availH - f.down * f.scale * f.tilt) / 2,
  };
}

/** Track units → canvas px. */
export function kartProject(view: KartView, wx: number, wy: number): { x: number; y: number } {
  const b = KART_TRACK_BOUNDS;
  const u = view.rotated ? b.maxY - wy : wx - b.minX;
  const v = view.rotated ? wx - b.minX : wy - b.minY;
  return { x: view.ox + u * view.scale, y: view.oy + v * view.scale * view.tilt };
}

/** A heading in the world, as the angle to draw it at on the (untilted) ground plane. */
function screenHeading(view: KartView, heading: number): number {
  return view.rotated ? heading + Math.PI / 2 : heading;
}

// ---------------------------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------------------------

/** Northern-lights palette the ribbon cycles through along its length. */
const AURORA_STOPS: ReadonlyArray<readonly [number, number, number]> = [
  [52, 245, 160], // green
  [34, 211, 238], // teal
  [139, 92, 246], // violet
  [244, 114, 182], // pink
];
const AURORA_LUT: string[] = (() => {
  const out: string[] = [];
  const steps = 96;
  for (let i = 0; i < steps; i++) {
    const f = (i / steps) * AURORA_STOPS.length;
    const a = AURORA_STOPS[Math.floor(f) % AURORA_STOPS.length];
    const b = AURORA_STOPS[(Math.floor(f) + 1) % AURORA_STOPS.length];
    const t = f - Math.floor(f);
    const e = t * t * (3 - 2 * t);
    out.push(
      `rgb(${Math.round(a[0] + (b[0] - a[0]) * e)},${Math.round(a[1] + (b[1] - a[1]) * e)},${Math.round(
        a[2] + (b[2] - a[2]) * e
      )})`
    );
  }
  return out;
})();

function auroraColor(u: number): string {
  const f = u - Math.floor(u);
  return AURORA_LUT[Math.floor(f * AURORA_LUT.length) % AURORA_LUT.length];
}

/** Repeatable pseudo-random numbers for the stars and peaks (no flicker between frames). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const STARS: ReadonlyArray<{ x: number; y: number; r: number; phase: number }> = (() => {
  const rnd = seeded(20261225);
  return Array.from({ length: 110 }, () => ({ x: rnd(), y: rnd() * 0.86, r: 0.5 + rnd() * 1.3, phase: rnd() * TAU }));
})();

const PEAKS: ReadonlyArray<{ x: number; h: number; w: number; far: boolean }> = (() => {
  const rnd = seeded(7711);
  const out: Array<{ x: number; h: number; w: number; far: boolean }> = [];
  for (let i = 0; i < 8; i++) out.push({ x: (i + rnd() * 0.7) / 7.4, h: 0.27 + rnd() * 0.11, w: 0.26 + rnd() * 0.1, far: true });
  for (let i = 0; i < 7; i++) out.push({ x: (i + rnd() * 0.8) / 6.4 - 0.03, h: 0.13 + rnd() * 0.08, w: 0.2 + rnd() * 0.1, far: false });
  return out;
})();

// ---------------------------------------------------------------------------------------------
// Cached screen geometry of the ribbon (rebuilt only when the canvas changes size)
// ---------------------------------------------------------------------------------------------

/** The ribbon is drawn in this many flowing bands across its width. */
const LANES = 3;

interface RibbonGeometry {
  w: number;
  h: number;
  view: KartView;
  /** For every sample: LANES + 1 points across the ribbon, as [x, y] pairs. */
  pts: Float32Array;
  ring: Path2D;
  edgeLeft: Path2D;
  edgeRight: Path2D;
  centre: Path2D;
}

let ribbonCache: RibbonGeometry | null = null;

function ribbonGeometry(w: number, h: number): RibbonGeometry {
  if (ribbonCache && ribbonCache.w === w && ribbonCache.h === h) return ribbonCache;
  const view = kartView(w, h);
  const n = KART_TRACK_SAMPLES.length;
  const stride = (LANES + 1) * 2;
  const pts = new Float32Array(n * stride);
  for (let i = 0; i < n; i++) {
    const p = KART_TRACK_SAMPLES[i];
    for (let l = 0; l <= LANES; l++) {
      const lat = (-1 + (2 * l) / LANES) * p.hw;
      const s = kartProject(view, p.x - p.ty * lat, p.y + p.tx * lat);
      pts[i * stride + l * 2] = s.x;
      pts[i * stride + l * 2 + 1] = s.y;
    }
  }
  const edge = (lane: number): Path2D => {
    const path = new Path2D();
    for (let i = 0; i < n; i++) {
      const x = pts[i * stride + lane * 2];
      const y = pts[i * stride + lane * 2 + 1];
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
    path.closePath();
    return path;
  };
  const edgeLeft = edge(0);
  const edgeRight = edge(LANES);
  const ring = new Path2D();
  ring.addPath(edgeLeft);
  ring.addPath(edgeRight);
  const centre = new Path2D();
  for (let i = 0; i < n; i++) {
    const s = kartProject(view, KART_TRACK_SAMPLES[i].x, KART_TRACK_SAMPLES[i].y);
    if (i === 0) centre.moveTo(s.x, s.y);
    else centre.lineTo(s.x, s.y);
  }
  centre.closePath();
  ribbonCache = { w, h, view, pts, ring, edgeLeft, edgeRight, centre };
  return ribbonCache;
}

// ---------------------------------------------------------------------------------------------
// Smooth 60 fps motion between 30 Hz snapshots
// ---------------------------------------------------------------------------------------------

interface DrawnKart {
  x: number;
  y: number;
  a: number;
  st: number;
  seenAt: number;
}

const drawnKarts = new Map<string, DrawnKart>();
let lastState: Record<string, unknown> | null = null;
let lastStateAt = 0;
let lastFrameAt = 0;

function angleLerp(from: number, to: number, t: number): number {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return from + d * t;
}

interface RacerState {
  playerId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  a: number;
  st: number;
  v: number;
  lap: number;
  pos: number;
  turbo: boolean;
  pad: boolean;
  finishedRank: number | null;
  fall?: number;
  rx?: number;
  ry?: number;
  ra?: number;
}

/** First `max` characters of a name, never cutting an emoji in half. */
function shortName(name: string, max: number): string {
  const chars = Array.from(name.trim());
  return chars.length <= max ? chars.join('') : chars.slice(0, max).join('').trim();
}

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  const mod10 = n % 10;
  return `${n}${mod10 === 1 ? 'st' : mod10 === 2 ? 'nd' : mod10 === 3 ? 'rd' : 'th'}`;
}

// ---------------------------------------------------------------------------------------------
// Scene pieces
// ---------------------------------------------------------------------------------------------

function drawSky(ctx: CanvasRenderingContext2D, w: number, h: number, time: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#040A1F');
  sky.addColorStop(0.55, '#0A1840');
  sky.addColorStop(1, '#132A55');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Far-off aurora glow, kept faint so it never competes with the track.
  for (let i = 0; i < 3; i++) {
    const cx = w * (0.2 + i * 0.3) + Math.sin(time * 0.12 + i * 2.1) * w * 0.05;
    const glow = ctx.createRadialGradient(cx, h * 0.1, 0, cx, h * 0.1, w * 0.34);
    glow.addColorStop(0, i === 1 ? 'rgba(139,92,246,0.16)' : 'rgba(45,212,191,0.14)');
    glow.addColorStop(1, 'rgba(45,212,191,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h * 0.7);
  }

  ctx.fillStyle = '#FFFFFF';
  for (const s of STARS) {
    ctx.globalAlpha = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(time * 1.6 + s.phase));
    ctx.fillRect(s.x * w, s.y * h, s.r, s.r);
  }
  ctx.globalAlpha = 1;

  // Moon.
  const mx = w * 0.925;
  const my = h * 0.105;
  const mr = Math.max(9, Math.min(w, h) * 0.033);
  const halo = ctx.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 3.2);
  halo.addColorStop(0, 'rgba(226,232,255,0.3)');
  halo.addColorStop(1, 'rgba(226,232,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(mx - mr * 3.4, my - mr * 3.4, mr * 6.8, mr * 6.8);
  ctx.fillStyle = '#EEF2FF';
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(148,163,184,0.35)';
  ctx.beginPath();
  ctx.arc(mx - mr * 0.3, my - mr * 0.2, mr * 0.22, 0, TAU);
  ctx.arc(mx + mr * 0.32, my + mr * 0.3, mr * 0.16, 0, TAU);
  ctx.fill();

  // Snowy peaks far below, two ranges deep, then a bank of mist.
  for (const far of [true, false]) {
    for (const p of PEAKS) {
      if (p.far !== far) continue;
      const px = p.x * w;
      const base = h;
      const top = h - p.h * h;
      const half = (p.w * w) / 2;
      ctx.fillStyle = far ? '#101E48' : '#182C5E';
      ctx.beginPath();
      ctx.moveTo(px - half, base);
      ctx.lineTo(px, top);
      ctx.lineTo(px + half, base);
      ctx.closePath();
      ctx.fill();
      // Snow cap with a ragged lower edge.
      const capH = (base - top) * 0.3;
      const capHalf = half * 0.3;
      ctx.fillStyle = far ? 'rgba(203,213,245,0.42)' : 'rgba(226,232,255,0.7)';
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px - capHalf, top + capH);
      ctx.lineTo(px - capHalf * 0.45, top + capH * 0.78);
      ctx.lineTo(px, top + capH * 1.08);
      ctx.lineTo(px + capHalf * 0.5, top + capH * 0.8);
      ctx.lineTo(px + capHalf, top + capH);
      ctx.closePath();
      ctx.fill();
    }
  }
  const mist = ctx.createLinearGradient(0, h * 0.7, 0, h);
  mist.addColorStop(0, 'rgba(148,180,255,0)');
  mist.addColorStop(1, 'rgba(148,180,255,0.24)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, h * 0.7, w, h * 0.3);
}

function drawRibbon(ctx: CanvasRenderingContext2D, geo: RibbonGeometry, w: number, time: number): void {
  const { view, pts } = geo;
  const n = KART_TRACK_SAMPLES.length;
  const stride = (LANES + 1) * 2;
  const slab = Math.max(3, 9 * view.scale);

  // A screen-wide northern-lights gradient that drifts sideways, for the rails and curtains.
  const span = Math.max(240, w * 0.8);
  const shift = ((time * 34) % span) - span;
  const lights = ctx.createLinearGradient(shift, 0, shift + span * 3, 0);
  for (let c = 0; c < 3; c++) {
    for (let k = 0; k < AURORA_STOPS.length; k++) {
      const s = AURORA_STOPS[k];
      lights.addColorStop((c + k / AURORA_STOPS.length) / 3, `rgb(${s[0]},${s[1]},${s[2]})`);
    }
  }
  lights.addColorStop(1, `rgb(${AURORA_STOPS[0][0]},${AURORA_STOPS[0][1]},${AURORA_STOPS[0][2]})`);

  // Curtains of light hanging below both edges (the ribbon itself hides the far side of them).
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = lights;
  const curtainSteps = 7;
  for (let j = curtainSteps; j >= 1; j--) {
    ctx.save();
    ctx.translate(0, slab + j * Math.max(2.2, 5.2 * view.scale));
    ctx.globalAlpha = 0.2 * (1 - j / (curtainSteps + 1));
    ctx.lineWidth = Math.max(2, 4.5 * view.scale);
    ctx.stroke(geo.edgeLeft);
    ctx.stroke(geo.edgeRight);
    ctx.restore();
  }
  ctx.restore();

  // The slab's underside, then its dark top surface (dark so every kart colour stands out).
  ctx.save();
  ctx.translate(0, slab);
  ctx.fillStyle = '#231A5C';
  ctx.fill(geo.ring, 'evenodd');
  ctx.restore();
  ctx.fillStyle = '#0B1437';
  ctx.fill(geo.ring, 'evenodd');

  // Bands of colour flowing along the ribbon, each lane a little out of step with its neighbour.
  const STEP = 2;
  const flow = time * 0.07;
  for (let l = 0; l < LANES; l++) {
    const lanePhase = l * 0.11;
    for (let i = 0; i < n; i += STEP) {
      const j = (i + STEP) % n;
      const a = i * stride + l * 2;
      const b = j * stride + l * 2;
      ctx.globalAlpha = 0.5 + 0.2 * Math.sin(i * 0.21 - time * 3.1 + l * 1.9);
      ctx.fillStyle = auroraColor((i / n) * 3 - flow + lanePhase);
      ctx.beginPath();
      ctx.moveTo(pts[a], pts[a + 1]);
      ctx.lineTo(pts[a + 2], pts[a + 3]);
      ctx.lineTo(pts[b + 2], pts[b + 3]);
      ctx.lineTo(pts[b], pts[b + 1]);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Bright rails of light along both edges: the edge of the ribbon is the edge of the world.
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = lights;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = Math.max(4, 9 * view.scale);
  ctx.stroke(geo.edgeLeft);
  ctx.stroke(geo.edgeRight);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#ECFEFF';
  ctx.lineWidth = Math.max(1.4, 2.6 * view.scale);
  ctx.stroke(geo.edgeLeft);
  ctx.stroke(geo.edgeRight);

  // Dashed centre line.
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = Math.max(1, 1.8 * view.scale);
  ctx.setLineDash([10 * view.scale, 14 * view.scale]);
  ctx.stroke(geo.centre);
  ctx.setLineDash([]);
  ctx.restore();
}

/** A quad on the track surface, given in (distance along, offset to the right) corners. */
function trackQuad(
  ctx: CanvasRenderingContext2D,
  view: KartView,
  s0: number,
  s1: number,
  lat0: number,
  lat1: number
): void {
  const a = trackPointAt(s0, lat0);
  const b = trackPointAt(s0, lat1);
  const c = trackPointAt(s1, lat1);
  const d = trackPointAt(s1, lat0);
  const pa = kartProject(view, a.x, a.y);
  const pb = kartProject(view, b.x, b.y);
  const pc = kartProject(view, c.x, c.y);
  const pd = kartProject(view, d.x, d.y);
  ctx.beginPath();
  ctx.moveTo(pa.x, pa.y);
  ctx.lineTo(pb.x, pb.y);
  ctx.lineTo(pc.x, pc.y);
  ctx.lineTo(pd.x, pd.y);
  ctx.closePath();
}

function drawTrackMarkings(ctx: CanvasRenderingContext2D, view: KartView, time: number): void {
  // Chequered start / finish line.
  const hw = trackPointAt(0).hw;
  const rows = 2;
  const cols = 8;
  const depth = 9;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lat0 = -hw + (c / cols) * hw * 2;
      const lat1 = -hw + ((c + 1) / cols) * hw * 2;
      trackQuad(ctx, view, -depth + r * depth, r * depth, lat0, lat1);
      ctx.fillStyle = (r + c) % 2 === 0 ? '#FFFFFF' : '#0F172A';
      ctx.fill();
    }
  }

  // Boost pads: three chevrons chasing each other forward.
  for (const pad of KART_BOOST_PADS) {
    trackQuad(ctx, view, pad.s - pad.halfLen, pad.s + pad.halfLen, pad.lat - pad.halfWid, pad.lat + pad.halfWid);
    ctx.fillStyle = 'rgba(250,204,21,0.26)';
    ctx.fill();
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = Math.max(1.2, 2 * view.scale);
    ctx.stroke();
    for (let c = 0; c < 3; c++) {
      const pulse = (time * 2.4 + c / 3) % 1;
      const s = pad.s - pad.halfLen * 0.75 + pulse * pad.halfLen * 1.3;
      const tip = trackPointAt(s + 13, pad.lat);
      const l = trackPointAt(s, pad.lat - pad.halfWid * 0.72);
      const r = trackPointAt(s, pad.lat + pad.halfWid * 0.72);
      const pt = kartProject(view, tip.x, tip.y);
      const pl = kartProject(view, l.x, l.y);
      const pr = kartProject(view, r.x, r.y);
      ctx.globalAlpha = Math.sin(pulse * Math.PI);
      ctx.strokeStyle = '#FFFBEB';
      ctx.lineWidth = Math.max(1.6, 3.4 * view.scale);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pl.x, pl.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.lineTo(pr.x, pr.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

function drawStarShard(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, spin: number): void {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
  glow.addColorStop(0, 'rgba(254,240,138,0.6)');
  glow.addColorStop(1, 'rgba(254,240,138,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
  ctx.fillStyle = '#FEF9C3';
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = Math.max(0.8, r * 0.16);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = spin + (i / 8) * TAU;
    const rad = i % 2 === 0 ? r : r * 0.4;
    const px = x + Math.cos(ang) * rad;
    const py = y + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawCandyPost(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, time: number, index: number): void {
  const height = 30 * k;
  const width = Math.max(2.5, 5.5 * k);
  // Shadow where it stands.
  ctx.fillStyle = 'rgba(2,6,23,0.4)';
  ctx.beginPath();
  ctx.ellipse(x, y, width * 1.3, width * 0.6, 0, 0, TAU);
  ctx.fill();
  // White pole with red candy stripes.
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - width / 2, y - height, width, height);
  ctx.clip();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x - width / 2, y - height, width, height);
  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = Math.max(1.4, 3 * k);
  const gap = Math.max(4, 7.5 * k);
  for (let sy = y - height - width; sy < y + width; sy += gap) {
    ctx.beginPath();
    ctx.moveTo(x - width, sy + width);
    ctx.lineTo(x + width, sy - width);
    ctx.stroke();
  }
  ctx.restore();
  // A little lantern on top, twinkling in turn.
  const lit = 0.55 + 0.45 * Math.sin(time * 3 + index * 0.9);
  const lr = Math.max(2.4, 4.6 * k);
  ctx.fillStyle = `rgba(253,224,71,${0.25 * lit})`;
  ctx.beginPath();
  ctx.arc(x, y - height - lr * 0.4, lr * 2.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = index % 2 === 0 ? '#FDE047' : '#86EFAC';
  ctx.beginPath();
  ctx.arc(x, y - height - lr * 0.4, lr, 0, TAU);
  ctx.fill();
}

/** The kart seen from above, nose along +x, in units of its own half-length. */
function drawKartBody(ctx: CanvasRenderingContext2D, color: string, steer: number, outline: string): void {
  // Wheels: the front pair turns with the steering.
  ctx.fillStyle = '#0B1020';
  for (const side of [-1, 1]) {
    ctx.fillRect(-0.92, side * 0.74 - 0.17, 0.5, 0.34);
    ctx.save();
    ctx.translate(0.6, side * 0.7);
    ctx.rotate(steer * 0.6);
    ctx.fillRect(-0.24, -0.15, 0.48, 0.3);
    ctx.restore();
  }
  // Body.
  ctx.beginPath();
  ctx.moveTo(-0.86, -0.5);
  ctx.lineTo(0.3, -0.5);
  ctx.quadraticCurveTo(1.02, -0.42, 1.02, 0);
  ctx.quadraticCurveTo(1.02, 0.42, 0.3, 0.5);
  ctx.lineTo(-0.86, 0.5);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 0.13;
  ctx.stroke();
  // Nose stripe and rear wing.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(0.34, -0.09, 0.56, 0.18);
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(-1.04, -0.62, 0.22, 1.24);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(-1.04, -0.62, 0.08, 1.24);
}

function drawBalloon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  // String down to the kart is drawn by the caller; this is the balloon itself.
  ctx.fillStyle = color;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.86, r, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Candy stripe and shine.
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.28, r * 0.98, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(x - r * 0.42, y - r * 0.45, r * 0.16, r * 0.26, -0.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + r);
  ctx.lineTo(x - r * 0.2, y + r * 1.22);
  ctx.lineTo(x + r * 0.2, y + r * 1.22);
  ctx.closePath();
  ctx.fill();
}

interface KartSprite {
  racer: RacerState;
  /** Ground position on screen. */
  x: number;
  y: number;
  /** Heading on the ground plane, as drawn. */
  angle: number;
  steer: number;
  /** Half-length in px. */
  size: number;
  /** How far above the ground it is drawn (px) and how big / visible it is while falling. */
  lift: number;
  grow: number;
  alpha: number;
  balloon: number;
  /** Where its name tag goes. */
  tagX: number;
  tagY: number;
}

function drawKart(
  ctx: CanvasRenderingContext2D,
  view: KartView,
  k: KartSprite,
  time: number,
  meta: PlayerMetaMap
): void {
  const r = k.racer;
  const size = k.size * k.grow;
  const bodyLift = size * 0.22;
  const cx = k.x;
  const cy = k.y - k.lift;
  const cos = Math.cos(k.angle);
  const sin = Math.sin(k.angle);
  // Kart-local (forward, right) → screen offset, on the tilted ground plane.
  const toScreen = (fwd: number, right: number) => ({
    x: (cos * fwd - sin * right) * size,
    y: (sin * fwd + cos * right) * size * view.tilt,
  });

  ctx.save();
  ctx.globalAlpha = k.alpha;

  // Shadow on the ribbon (only when the kart is actually over it).
  if (k.lift < size * 0.6 && r.fall === undefined) {
    ctx.save();
    ctx.translate(k.x, k.y + size * 0.1);
    ctx.scale(1, view.tilt);
    ctx.rotate(k.angle);
    ctx.fillStyle = 'rgba(2,6,23,0.5)';
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 1.12, size * 0.72, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Turbo flame / boost-pad sparks out of the back.
  if ((r.turbo || r.pad) && r.fall === undefined) {
    const len = (r.turbo ? 1.9 : 1.2) + Math.sin(time * 46 + r.pos) * 0.35;
    const base = toScreen(-1.0, 0);
    const tip = toScreen(-1.0 - len, 0);
    const l = toScreen(-0.95, -0.42);
    const rr = toScreen(-0.95, 0.42);
    const flame = ctx.createLinearGradient(cx + base.x, cy + base.y, cx + tip.x, cy + tip.y);
    flame.addColorStop(0, '#FFFFFF');
    flame.addColorStop(0.35, r.turbo ? '#67E8F9' : '#FDE047');
    flame.addColorStop(1, r.turbo ? 'rgba(139,92,246,0)' : 'rgba(249,115,22,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(cx + l.x, cy + l.y - bodyLift);
    ctx.lineTo(cx + tip.x, cy + tip.y - bodyLift);
    ctx.lineTo(cx + rr.x, cy + rr.y - bodyLift);
    ctx.closePath();
    ctx.fill();
  }

  // The kart itself, raised a touch off the ribbon. It leans into the turn with the steering.
  const lean = toScreen(0, k.steer * 0.12);
  ctx.save();
  ctx.translate(cx + lean.x, cy - bodyLift + lean.y);
  ctx.scale(1, view.tilt);
  ctx.rotate(k.angle);
  ctx.scale(size, size);
  drawKartBody(ctx, r.color, k.steer, r.turbo ? '#FEF08A' : '#FFFFFF');
  ctx.restore();

  // Driver: upright, leaning with the steering as well.
  const avatar = AVATAR_OPTIONS.find((a) => a.id === meta[r.playerId]?.avatarId) ?? AVATAR_OPTIONS[0];
  const seat = toScreen(-0.18, k.steer * 0.3);
  const hx = cx + seat.x;
  const hy = cy + seat.y - bodyLift - size * 0.5;
  const hr = size * 0.47;
  ctx.fillStyle = avatar.baseSkin;
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(1, hr * 0.2);
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Helmet stripe in the player's colour, facing the way the kart points.
  const face = toScreen(0.3, 0);
  const faceLen = Math.hypot(face.x, face.y) || 1;
  ctx.fillStyle = r.color;
  ctx.beginPath();
  ctx.arc(hx - (face.x / faceLen) * hr * 0.25, hy - (face.y / faceLen) * hr * 0.25 - hr * 0.2, hr * 0.62, Math.PI, TAU);
  ctx.fill();
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(hx + (face.x / faceLen) * hr * 0.45, hy + (face.y / faceLen) * hr * 0.3 + hr * 0.1, Math.max(0.8, hr * 0.2), 0, TAU);
  ctx.fill();

  // Rescue balloon.
  if (k.balloon > 0) {
    const br = size * 0.95 * k.balloon;
    const bx = cx + Math.sin(time * 3.2 + r.pos) * size * 0.12;
    const by = hy - hr - br * 1.6;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(0.8, size * 0.06);
    ctx.beginPath();
    ctx.moveTo(bx, by + br * 1.2);
    ctx.lineTo(cx, cy - bodyLift - size * 0.2);
    ctx.stroke();
    drawBalloon(ctx, bx, by, br, '#EF4444');
  }
  ctx.restore();
}

interface TagBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Size of a kart's name tag, and the font it is drawn in. */
function nameTagSize(ctx: CanvasRenderingContext2D, view: KartView, name: string, compact: boolean) {
  const fontPx = Math.max(8.5, Math.min(13, 15 * view.scale));
  const label = shortName(name, compact ? 5 : 8);
  ctx.font = `700 ${fontPx}px ${FONT}`;
  const tagH = fontPx * 1.5;
  return { fontPx, label, tagH, tagW: tagH + ctx.measureText(label).width + fontPx * 0.75 };
}

/**
 * Draws a kart's name tag above it. When karts bunch up, a tag that would cover one already drawn
 * is stacked above it instead, so every name in the pack stays readable.
 */
function drawNameTag(
  ctx: CanvasRenderingContext2D,
  view: KartView,
  k: KartSprite,
  compact: boolean,
  placed: TagBox[]
): void {
  const r = k.racer;
  const { fontPx, label, tagH, tagW } = nameTagSize(ctx, view, r.name, compact);
  const x = k.tagX - tagW / 2;
  let y = k.tagY - tagH;
  for (let tries = 0; tries < 6; tries++) {
    const hit = placed.some((b) => x < b.x + b.w + 2 && x + tagW + 2 > b.x && y < b.y + b.h + 1 && y + tagH + 1 > b.y);
    if (!hit) break;
    y -= tagH + 2;
  }
  y = Math.max(2, y);
  placed.push({ x, y, w: tagW, h: tagH });

  ctx.globalAlpha = k.alpha < 1 ? 0.78 : 1;
  drawRoundedRect(ctx, x, y, tagW, tagH, tagH / 2);
  ctx.fillStyle = 'rgba(6,12,30,0.86)';
  ctx.fill();
  ctx.strokeStyle = r.color;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Race position in a little disc: gold for the leader.
  ctx.fillStyle = r.pos === 1 ? '#FACC15' : '#E2E8F0';
  ctx.beginPath();
  ctx.arc(x + tagH / 2, y + tagH / 2, tagH * 0.38, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${fontPx * 0.86}px ${FONT}`;
  ctx.fillText(String(r.pos), x + tagH / 2, y + tagH / 2 + 0.5);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${fontPx}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(label, x + tagH + fontPx * 0.1, y + tagH / 2 + 0.5);
  ctx.globalAlpha = 1;
}

/** Screen box of a world rectangle (the two infields the HUD panels sit in). */
function projectBox(view: KartView, x0: number, y0: number, x1: number, y1: number): { x: number; y: number; w: number; h: number } {
  const a = kartProject(view, x0, y0);
  const b = kartProject(view, x1, y1);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

/** Empty sky inside the circuit, in track units: west of the hairpin and east of it. */
const WEST_INFIELD = { x0: 228, y0: 236, x1: 612, y1: 690 };
const EAST_INFIELD = { x0: 1016, y0: 270, x1: 1352, y1: 690 };

function drawStandings(ctx: CanvasRenderingContext2D, view: KartView, racers: RacerState[]): void {
  const box = projectBox(view, WEST_INFIELD.x0, WEST_INFIELD.y0, WEST_INFIELD.x1, WEST_INFIELD.y1);
  const order = [...racers].sort((a, b) => a.pos - b.pos);
  const rows = order.length;
  const rowH = Math.max(9, Math.min(26, (box.h - 6) / (rows + 1.5)));
  const panelW = Math.max(70, Math.min(box.w - 4, rowH * 9.2));
  const panelH = rowH * (rows + 1.5);
  const px = box.x + (box.w - panelW) / 2;
  const py = box.y + (box.h - panelH) / 2;
  const font = Math.max(7.5, rowH * 0.58);

  drawRoundedRect(ctx, px, py, panelW, panelH, Math.min(16, rowH * 0.7));
  ctx.fillStyle = 'rgba(5,10,28,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(94,234,212,0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const leaderLap = order.length > 0 ? Math.max(...order.map((r) => r.lap)) : 1;
  const everyoneHome = order.length > 0 && order.every((r) => r.finishedRank !== null);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = `800 ${font * 1.15}px ${FONT}`;
  ctx.fillStyle = leaderLap >= KART_LAPS ? '#FDE047' : '#5EEAD4';
  ctx.fillText(
    everyoneHome ? 'RACE OVER' : leaderLap >= KART_LAPS ? 'FINAL LAP' : `LAP ${leaderLap} / ${KART_LAPS}`,
    px + panelW / 2,
    py + rowH * 0.8
  );

  order.forEach((r, i) => {
    const cy = py + rowH * (1.5 + i) + rowH * 0.45;
    const left = px + rowH * 0.45;
    ctx.textAlign = 'left';
    ctx.font = `800 ${font}px ${FONT}`;
    ctx.fillStyle = i === 0 ? '#FACC15' : 'rgba(226,232,240,0.9)';
    ctx.fillText(ordinal(r.pos), left, cy);
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.arc(left + font * 2.55, cy, font * 0.42, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${font}px ${FONT}`;
    ctx.fillText(shortName(r.name, 9), left + font * 3.3, cy);
    ctx.textAlign = 'right';
    ctx.font = `700 ${font * 0.9}px ${FONT}`;
    if (r.finishedRank !== null) {
      ctx.fillStyle = '#FDE047';
      ctx.fillText('FINISH', px + panelW - rowH * 0.45, cy);
    } else if (r.fall !== undefined) {
      ctx.fillStyle = '#FCA5A5';
      ctx.fillText('FELL', px + panelW - rowH * 0.45, cy);
    } else {
      ctx.fillStyle = 'rgba(148,163,184,0.95)';
      ctx.fillText(`L${r.lap}`, px + panelW - rowH * 0.45, cy);
    }
  });
}

function drawLegend(ctx: CanvasRenderingContext2D, view: KartView, time: number): void {
  const box = projectBox(view, EAST_INFIELD.x0, EAST_INFIELD.y0, EAST_INFIELD.x1, EAST_INFIELD.y1);
  const lineH = Math.min(24, box.h / 4.2);
  const font = lineH * 0.56;
  const lines = ['Star shards charge TURBO', 'Boost pads = speed burst', 'No walls: stay on the ribbon'];
  ctx.font = `700 ${font}px ${FONT}`;
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const panelW = textW + lineH * 1.9;
  if (font < 9 || panelW > box.w) return; // No room on a small screen: the karts matter more.
  const panelH = lineH * (lines.length + 0.7);
  const px = box.x + (box.w - panelW) / 2;
  const py = box.y + (box.h - panelH) / 2;
  drawRoundedRect(ctx, px, py, panelW, panelH, 12);
  ctx.fillStyle = 'rgba(5,10,28,0.6)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(196,181,253,0.4)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => {
    const cy = py + lineH * (0.85 + i);
    const ix = px + lineH * 0.75;
    if (i === 0) {
      drawStarShard(ctx, ix, cy, lineH * 0.3, time * 1.5);
    } else if (i === 1) {
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = Math.max(1.5, lineH * 0.12);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(ix - lineH * 0.22, cy - lineH * 0.22);
      ctx.lineTo(ix + lineH * 0.12, cy);
      ctx.lineTo(ix - lineH * 0.22, cy + lineH * 0.22);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.ellipse(ix, cy - lineH * 0.06, lineH * 0.2, lineH * 0.25, 0, 0, TAU);
      ctx.fill();
    }
    ctx.font = `700 ${font}px ${FONT}`;
    ctx.fillStyle = 'rgba(241,245,249,0.92)';
    ctx.fillText(line, px + lineH * 1.4, cy);
  });
}

// ---------------------------------------------------------------------------------------------
// The renderer
// ---------------------------------------------------------------------------------------------

export function renderKart(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  const geo = ribbonGeometry(w, h);
  const view = geo.view;

  if (state !== lastState) {
    lastState = state;
    lastStateAt = time;
  }
  const frameDt = Math.max(0, Math.min(0.05, time - lastFrameAt));
  lastFrameAt = time;
  // Snapshots arrive ~30 times a second; between them each kart keeps rolling the way it was going.
  const ahead = Math.max(0, Math.min(0.07, time - lastStateAt));
  const ease = 1 - Math.exp(-frameDt * 30);

  drawSky(ctx, w, h, time);
  drawRibbon(ctx, geo, w, time);
  drawTrackMarkings(ctx, view, time);

  const racers = (state.racers as RacerState[] | undefined) ?? [];
  const kartRadius = Number(state.kartRadius ?? 21);
  // Never smaller than a readable blob, even on a phone standing in for the TV.
  const kartSize = Math.max(10, kartRadius * view.scale);
  const compact = view.scale < 0.5;

  // Star shards, bobbing just above the ribbon.
  const shardFlags = String(state.shards ?? '');
  const shardR = Math.max(4, Number(state.shardRadius ?? 27) * 0.42 * view.scale);
  KART_SHARDS.forEach((shard, i) => {
    if (shardFlags[i] === '0') return;
    const p = kartProject(view, shard.x, shard.y);
    drawStarShard(ctx, p.x, p.y - shardR * 0.7 - Math.sin(time * 3 + i) * shardR * 0.25, shardR, time * 1.4 + i);
  });

  drawStandings(ctx, view, racers);
  drawLegend(ctx, view, time);

  // Karts and posts share one depth order: whatever is lower on the screen is in front.
  const sprites: KartSprite[] = [];
  const seen = new Set<string>();
  for (const r of racers) {
    seen.add(r.playerId);
    const falling = typeof r.fall === 'number';
    const speed = falling ? 0 : Number(r.v) || 0;
    const tx = Number(r.x) + Math.cos(Number(r.a)) * speed * ahead;
    const ty = Number(r.y) + Math.sin(Number(r.a)) * speed * ahead;
    let d = drawnKarts.get(r.playerId);
    if (!d || time - d.seenAt > 0.5 || Math.hypot(tx - d.x, ty - d.y) > 70) {
      d = { x: tx, y: ty, a: Number(r.a), st: Number(r.st) || 0, seenAt: time };
      drawnKarts.set(r.playerId, d);
    } else {
      d.x += (tx - d.x) * ease;
      d.y += (ty - d.y) * ease;
      d.a = angleLerp(d.a, Number(r.a), ease);
      d.st += ((Number(r.st) || 0) - d.st) * ease;
      d.seenAt = time;
    }

    let wx = d.x;
    let wy = d.y;
    let angle = d.a;
    let lift = 0;
    let grow = 1;
    let alpha = r.finishedRank !== null ? 0.6 : 1;
    let balloon = 0;
    if (falling) {
      // First it tumbles off and drops away; then the balloon carries it back to the centre line.
      const f = Number(r.fall);
      const DROP = 0.4;
      if (f < DROP) {
        const t = f / DROP;
        lift = -t * t * 70 * view.scale;
        grow = 1 - 0.45 * t;
        alpha = 1 - 0.35 * t;
        angle = d.a + t * 5;
      } else {
        const t = (f - DROP) / (1 - DROP);
        const e = t * t * (3 - 2 * t);
        wx = d.x + (Number(r.rx) - d.x) * e;
        wy = d.y + (Number(r.ry) - d.y) * e;
        lift = (1 - e) * -70 * view.scale + Math.sin(e * Math.PI) * 46 * view.scale;
        grow = 0.55 + 0.45 * e;
        alpha = 0.65 + 0.35 * e;
        angle = angleLerp(d.a + 5, Number(r.ra ?? r.a), e);
        balloon = Math.min(1, t * 4);
      }
    }
    const p = kartProject(view, wx, wy);
    sprites.push({
      racer: r,
      x: p.x,
      y: p.y,
      angle: screenHeading(view, angle),
      steer: falling ? 0 : d.st,
      size: kartSize,
      lift,
      grow,
      alpha,
      balloon,
      tagX: p.x,
      tagY: p.y - lift - kartSize * grow * (balloon > 0 ? 3.6 : 1.75),
    });
  }
  for (const id of drawnKarts.keys()) if (!seen.has(id)) drawnKarts.delete(id);

  const postK = Math.max(0.42, view.scale);
  type Item = { y: number; draw: () => void };
  const items: Item[] = [];
  KART_POSTS.forEach((post, i) => {
    const p = kartProject(view, post.x, post.y);
    items.push({ y: p.y, draw: () => drawCandyPost(ctx, p.x, p.y, postK, time, i) });
  });
  // Two taller posts stand either side of the start line.
  for (const side of [-1, 1]) {
    const edge = trackPointAt(0, side * (trackPointAt(0).hw + 12));
    const p = kartProject(view, edge.x, edge.y);
    items.push({ y: p.y, draw: () => drawCandyPost(ctx, p.x, p.y, postK * 1.35, time, side + 40) });
  }
  for (const k of sprites) items.push({ y: k.y, draw: () => drawKart(ctx, view, k, time, meta) });
  items.sort((a, b) => a.y - b.y);
  for (const item of items) item.draw();

  // Name tags last, so a tag is never hidden behind a kart or a post.
  const placedTags: TagBox[] = [];
  for (const k of [...sprites].sort((a, b) => a.racer.pos - b.racer.pos)) drawNameTag(ctx, view, k, compact, placedTags);
}
