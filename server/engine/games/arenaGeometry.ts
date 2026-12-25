/**
 * Shared on-screen geometry for the top-down arena games (Coin Rush, Hot Potato, Snowball,
 * Floor is Lava).
 *
 * These games keep every position in a unit square (x and y both 0..1), but the TV draws that
 * square as a WIDE field. If you measure speed and distance in raw unit-square numbers, pushing the
 * stick up/down moves the avatar at about half the on-screen speed of left/right, and every
 * "circular" hit, tag or pickup radius is really a flat ellipse.
 *
 * So the simulation works in ARENA UNITS instead: an isotropic on-screen measure where
 * 1 arena unit = sqrt(fieldWidthPx * fieldHeightPx). The field is ARENA_ASPECT wide (the TV
 * renderers letterbox the play field to exactly this aspect, see `fitArena` in
 * client/src/tv/renderers/partyRenderers.ts), which makes:
 *
 *   on-screen distance  = hypot(dx * S, dy / S)          (S = sqrt(ARENA_ASPECT))
 *   unit-square step    = (vx / S * dt, vy * S * dt)     for a velocity given in arena units / s
 *   drawn radius in px  = r * sqrt(fieldWidthPx * fieldHeightPx)
 *
 * A stick pushed at 45 degrees therefore travels at 45 degrees on the TV, at the same speed as any
 * other direction, and a radius of r arena units is a true circle of the size the TV draws.
 */
export const ARENA_ASPECT = 16 / 9;

const S = Math.sqrt(ARENA_ASPECT);

/** On-screen distance (arena units) of an offset given in unit-square coordinates. */
export function arenaDist(dx: number, dy: number): number {
  return Math.hypot(dx * S, dy / S);
}

/**
 * On-screen direction of a unit-square offset as a normalised stick vector, plus its on-screen
 * length. Feeding `x`/`y` back in as a stick input moves straight along the offset on the TV.
 */
export function arenaDir(dx: number, dy: number): { x: number; y: number; dist: number } {
  const sx = dx * S;
  const sy = dy / S;
  const dist = Math.hypot(sx, sy);
  if (dist < 1e-6) return { x: 0, y: 0, dist: 0 };
  return { x: sx / dist, y: sy / dist, dist };
}

/** Unit-square X displacement for an on-screen X velocity (arena units / s) over dt seconds. */
export function arenaStepX(velocity: number, dt: number): number {
  return (velocity / S) * dt;
}

/** Unit-square Y displacement for an on-screen Y velocity (arena units / s) over dt seconds. */
export function arenaStepY(velocity: number, dt: number): number {
  return velocity * S * dt;
}
