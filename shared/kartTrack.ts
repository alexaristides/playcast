/**
 * Aurora Grand Prix: the circuit, defined ONCE.
 *
 * Both the game engine (server/engine/games/KartGame.ts) and the TV renderer
 * (client/src/tv/renderers/kartRenderer.ts) import this file, so the ribbon the TV draws is
 * exactly the ribbon the server lets you fall off.
 *
 * Everything is in "track units" inside a KART_WORLD_W x KART_WORLD_H world (16:9, x to the
 * right, y DOWN like the screen). The centre line is a closed Catmull-Rom loop through
 * CONTROL_POINTS, resampled to evenly spaced samples; a position on the track is
 * (s = distance along the centre line, lateral = distance to the driver's right of it).
 *
 * Pure maths only: this also runs inside a Cloudflare Durable Object.
 */

export const KART_WORLD_W = 1600;
export const KART_WORLD_H = 900;
/** Laps in a race. */
export const KART_LAPS = 3;

/** Half the ribbon's width on a normal stretch / in the narrow stretch (track units). */
export const KART_HALF_WIDTH = 58;
export const KART_NARROW_HALF_WIDTH = 39;

/** Target spacing of centre-line samples (track units). */
const SAMPLE_SPACING = 8;

export interface KartTrackSample {
  /** Centre-line position. */
  x: number;
  y: number;
  /** Unit tangent: the direction of travel. */
  tx: number;
  ty: number;
  /** Half-width of the ribbon here. */
  hw: number;
  /** Signed curvature (1 / radius). Positive bends to the driver's right. */
  k: number;
}

export interface KartTrackPoint {
  x: number;
  y: number;
  tx: number;
  ty: number;
  hw: number;
}

export interface KartBoostPad {
  /** Centre of the pad: distance along the lap and offset to the driver's right. */
  s: number;
  lat: number;
  /** Half-size along / across the track. */
  halfLen: number;
  halfWid: number;
}

export interface KartShardSpot {
  s: number;
  lat: number;
  /** World position (derived from s / lat). */
  x: number;
  y: number;
}

export interface KartPost {
  x: number;
  y: number;
  /** Distance along the lap, for anything that wants to animate posts in order. */
  s: number;
}

/**
 * The circuit, driven counter-clockwise on screen: right along the bottom start straight, up
 * the long sweeping east bend, back west along the top, DOWN and UP the tight hairpin that dips
 * into the infield, through the narrow stretch on the upper left, then the long sweeping west
 * bend back down to the start straight.
 */
const CONTROL_POINTS: ReadonlyArray<readonly [number, number]> = [
  [470, 792],
  [720, 796],
  [980, 792],
  [1200, 780],
  [1378, 716],
  [1474, 600],
  [1486, 484],
  [1448, 388],
  [1382, 314],
  [1332, 236],
  [1258, 170],
  [1160, 134],
  [1060, 136],
  [972, 178],
  [928, 280],
  [926, 400],
  [892, 482],
  [810, 516],
  [728, 482],
  [694, 400],
  [690, 280],
  [644, 174],
  [548, 128],
  [430, 126],
  [310, 148],
  [200, 226],
  [128, 352],
  [112, 500],
  [150, 640],
  [262, 742],
];

/** The start / finish line crosses the centre line at the point nearest to this world point. */
const START_LINE_AT: readonly [number, number] = [660, 796];

/** The narrow stretch runs between the centre-line points nearest to these two world points. */
const NARROW_FROM: readonly [number, number] = [560, 128];
const NARROW_TO: readonly [number, number] = [300, 152];
/** Length over which the ribbon tapers in and out of the narrow stretch. */
const NARROW_TAPER = 104;

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function wrapIndex(i: number, n: number): number {
  return ((i % n) + n) % n;
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function buildSamples(): { samples: KartTrackSample[]; length: number; step: number } {
  const n = CONTROL_POINTS.length;
  // 1. Dense polyline through the control points.
  const dense: Array<{ x: number; y: number }> = [];
  const SUB = 48;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[wrapIndex(i - 1, n)];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[wrapIndex(i + 1, n)];
    const p3 = CONTROL_POINTS[wrapIndex(i + 2, n)];
    for (let j = 0; j < SUB; j++) {
      const t = j / SUB;
      dense.push({ x: catmullRom(p0[0], p1[0], p2[0], p3[0], t), y: catmullRom(p0[1], p1[1], p2[1], p3[1], t) });
    }
  }

  // 2. Cumulative length around the closed loop.
  const cum: number[] = [0];
  for (let i = 0; i < dense.length; i++) {
    const a = dense[i];
    const b = dense[(i + 1) % dense.length];
    cum.push(cum[i] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = cum[dense.length];

  // 3. Resample at an even spacing (so "sample index" and "distance" are interchangeable).
  const count = Math.round(length / SAMPLE_SPACING);
  const step = length / count;
  const pts: Array<{ x: number; y: number }> = [];
  let seg = 0;
  for (let i = 0; i < count; i++) {
    const target = i * step;
    while (seg < dense.length - 1 && cum[seg + 1] < target) seg++;
    const a = dense[seg];
    const b = dense[(seg + 1) % dense.length];
    const span = cum[seg + 1] - cum[seg] || 1;
    const t = (target - cum[seg]) / span;
    pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }

  // 3b. Sample 0 is the start / finish line.
  let startIdx = 0;
  let startBest = Infinity;
  for (let i = 0; i < count; i++) {
    const d = (pts[i].x - START_LINE_AT[0]) ** 2 + (pts[i].y - START_LINE_AT[1]) ** 2;
    if (d < startBest) {
      startBest = d;
      startIdx = i;
    }
  }
  pts.push(...pts.splice(0, startIdx));

  // 4. Tangents and curvature from neighbours.
  const samples: KartTrackSample[] = pts.map((p, i) => {
    const prev = pts[wrapIndex(i - 1, count)];
    const next = pts[wrapIndex(i + 1, count)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x, y: p.y, tx: dx / len, ty: dy / len, hw: KART_HALF_WIDTH, k: 0 };
  });
  for (let i = 0; i < count; i++) {
    const a = samples[wrapIndex(i - 2, count)];
    const b = samples[wrapIndex(i + 2, count)];
    // Angle turned between the two tangents (cross / dot), over the distance between them.
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    samples[i].k = Math.atan2(cross, dot) / (4 * step);
  }

  // 5. The narrow stretch.
  const nearest = (wx: number, wy: number): number => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < count; i++) {
      const d = (samples[i].x - wx) ** 2 + (samples[i].y - wy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };
  const from = nearest(NARROW_FROM[0], NARROW_FROM[1]);
  const to = nearest(NARROW_TO[0], NARROW_TO[1]);
  const taperSamples = Math.max(1, Math.round(NARROW_TAPER / step));
  for (let i = from - taperSamples; i <= to + taperSamples; i++) {
    const tIn = (i - (from - taperSamples)) / taperSamples;
    const tOut = (to + taperSamples - i) / taperSamples;
    const squeeze = smoothstep(Math.min(tIn, tOut));
    samples[wrapIndex(i, count)].hw = KART_HALF_WIDTH + (KART_NARROW_HALF_WIDTH - KART_HALF_WIDTH) * squeeze;
  }

  return { samples, length, step };
}

const BUILT = buildSamples();

/** Evenly spaced centre-line samples. Sample i sits at distance i * KART_TRACK_STEP along the lap. */
export const KART_TRACK_SAMPLES: ReadonlyArray<KartTrackSample> = BUILT.samples;
/** Length of one lap along the centre line (track units). */
export const KART_TRACK_LENGTH = BUILT.length;
/** Distance between two neighbouring samples. */
export const KART_TRACK_STEP = BUILT.step;

/** Wraps a distance along the track into 0..KART_TRACK_LENGTH. */
export function wrapTrackS(s: number): number {
  const m = s % KART_TRACK_LENGTH;
  return m < 0 ? m + KART_TRACK_LENGTH : m;
}

/** Shortest signed distance along the track from `from` to `to` (-half a lap .. +half a lap). */
export function trackDelta(from: number, to: number): number {
  let d = (to - from) % KART_TRACK_LENGTH;
  if (d > KART_TRACK_LENGTH / 2) d -= KART_TRACK_LENGTH;
  if (d < -KART_TRACK_LENGTH / 2) d += KART_TRACK_LENGTH;
  return d;
}

/** Index of the sample at (or just before) distance `s`. */
export function trackIndexAt(s: number): number {
  return Math.floor(wrapTrackS(s) / KART_TRACK_STEP) % KART_TRACK_SAMPLES.length;
}

/**
 * World position / direction / half-width at distance `s` along the lap, `lateral` units to the
 * driver's right of the centre line. Interpolates between samples.
 */
export function trackPointAt(s: number, lateral = 0): KartTrackPoint {
  const n = KART_TRACK_SAMPLES.length;
  const f = wrapTrackS(s) / KART_TRACK_STEP;
  const i = Math.floor(f) % n;
  const t = f - Math.floor(f);
  const a = KART_TRACK_SAMPLES[i];
  const b = KART_TRACK_SAMPLES[(i + 1) % n];
  let tx = a.tx + (b.tx - a.tx) * t;
  let ty = a.ty + (b.ty - a.ty) * t;
  const len = Math.hypot(tx, ty) || 1;
  tx /= len;
  ty /= len;
  // The driver's right-hand normal (screen y points down): (-ty, tx).
  return {
    x: a.x + (b.x - a.x) * t - ty * lateral,
    y: a.y + (b.y - a.y) * t + tx * lateral,
    tx,
    ty,
    hw: a.hw + (b.hw - a.hw) * t,
  };
}

/** Distance along the lap of the centre-line point nearest to a world position (whole track search). */
export function nearestTrackS(wx: number, wy: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < KART_TRACK_SAMPLES.length; i++) {
    const p = KART_TRACK_SAMPLES[i];
    const d = (p.x - wx) ** 2 + (p.y - wy) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best * KART_TRACK_STEP;
}

/** The start / finish line is at s = 0. The grid lines up behind it in two staggered columns. */
export function kartGridSlot(index: number): { s: number; lat: number } {
  const row = Math.floor(index / 2);
  const right = index % 2 === 1;
  return { s: -(34 + row * 38 + (right ? 16 : 0)), lat: right ? 24 : -24 };
}

/** Boost pads: drive over one for a short burst of speed. Placed by the world point they sit near. */
const PAD_ANCHORS: ReadonlyArray<{ at: readonly [number, number]; lat: number }> = [
  { at: [1000, 792], lat: 20 },
  { at: [1482, 540], lat: -16 },
  { at: [118, 420], lat: 14 },
];

export const KART_BOOST_PADS: ReadonlyArray<KartBoostPad> = PAD_ANCHORS.map((p) => ({
  s: nearestTrackS(p.at[0], p.at[1]),
  lat: p.lat,
  halfLen: 30,
  halfWid: 24,
}));

/** Star shards: little groups to collect for turbo. `lat` is to the driver's right. */
const SHARD_ANCHORS: ReadonlyArray<{ at: readonly [number, number]; lat: number }> = [
  // Start straight: a zig-zag.
  { at: [700, 796], lat: -26 },
  { at: [770, 796], lat: 0 },
  { at: [840, 794], lat: 26 },
  // East sweep: the outside line.
  { at: [1378, 716], lat: 26 },
  { at: [1446, 646], lat: 30 },
  // Through the east esses.
  { at: [1448, 388], lat: -20 },
  { at: [1356, 274], lat: 22 },
  { at: [1258, 170], lat: -22 },
  // Into and out of the hairpin: the risky inside line.
  { at: [927, 360], lat: 24 },
  { at: [810, 516], lat: 30 },
  { at: [692, 360], lat: 24 },
  // The narrow stretch: dead centre.
  { at: [490, 126], lat: 0 },
  { at: [390, 130], lat: 0 },
  // West sweep.
  { at: [128, 352], lat: -24 },
  { at: [124, 580], lat: 20 },
  { at: [262, 742], lat: -10 },
  { at: [360, 778], lat: 22 },
];

export const KART_SHARDS: ReadonlyArray<KartShardSpot> = SHARD_ANCHORS.map((a) => {
  const s = nearestTrackS(a.at[0], a.at[1]);
  const p = trackPointAt(s, a.lat);
  return { s, lat: a.lat, x: p.x, y: p.y };
});

/**
 * Candy-cane posts on the OUTSIDE of every real corner, just beyond the edge of the ribbon.
 * Decoration only (you can drive past them), but they live here so every screen shows the same ones.
 */
function buildPosts(): KartPost[] {
  const posts: KartPost[] = [];
  const n = KART_TRACK_SAMPLES.length;
  const everySamples = Math.round(74 / KART_TRACK_STEP);
  for (let i = 0; i < n; i += everySamples) {
    const p = KART_TRACK_SAMPLES[i];
    if (Math.abs(p.k) < 1 / 330) continue;
    // k > 0 bends to the driver's right, so the outside is on the left (negative lateral).
    const side = p.k > 0 ? -1 : 1;
    const lat = side * (p.hw + 13);
    posts.push({ x: p.x - p.ty * lat, y: p.y + p.tx * lat, s: i * KART_TRACK_STEP });
  }
  return posts;
}

export const KART_POSTS: ReadonlyArray<KartPost> = buildPosts();

/**
 * Bounding box of everything drawn for the circuit (ribbon edges plus the posts just outside
 * them). The TV fits this box to the screen; it always lies inside the world.
 */
function buildBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const grow = (x: number, y: number) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  };
  for (const p of KART_TRACK_SAMPLES) {
    grow(p.x - p.ty * p.hw, p.y + p.tx * p.hw);
    grow(p.x + p.ty * p.hw, p.y - p.tx * p.hw);
  }
  for (const post of KART_POSTS) grow(post.x, post.y);
  const margin = 10;
  return { minX: minX - margin, maxX: maxX + margin, minY: minY - margin, maxY: maxY + margin };
}

export const KART_TRACK_BOUNDS = buildBounds();
