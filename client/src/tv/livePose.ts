/**
 * Live phone poses for the TV.
 *
 * Each phone streams how it is being held (see `encodePose` in the controller). The server passes the
 * packets straight to the TV, outside the game tick, and the renderers ask this store every frame
 * where each player's phone is "now" so a bat, racket, club or rod on screen copies the hand.
 *
 * Two things make it feel immediate rather than merely correct:
 * - prediction: the pose is carried forward along its current turn rate to cover the time the packet
 *   spent travelling, so the picture does not trail behind the hand;
 * - a very short smoothing step at the screen's own frame rate, so uneven network timing never shows
 *   up as judder.
 */

export type Vec3 = [number, number, number];

export interface LivePoseView {
  /** Where the top end of the phone points: [right, up, toward the TV], unit length. */
  axis: Vec3;
  /** Where the phone's screen faces, same frame. */
  face: Vec3;
  /** How fast the top end is turning, degrees per second (smoothed). */
  speed: number;
  /** 1 while packets are arriving, fading to 0 when the phone goes quiet. */
  fresh: number;
}

interface Track {
  axis: Vec3;
  face: Vec3;
  axisVel: Vec3;
  faceVel: Vec3;
  senderMs: number;
  recvAt: number;
  shownAxis: Vec3;
  shownFace: Vec3;
  shownAt: number;
  speed: number;
}

const POSE_SCALE = 1000;
const SENDER_CLOCK_WRAP_MS = 60000;
/** No packet for this long: the pose starts fading out. */
const STALE_AFTER_MS = 500;
/** ...and is forgotten here. */
const GONE_AFTER_MS = 900;
/** Carry the pose forward by the packet's age (up to this much) plus a little for the phone's own delay. */
const MAX_AGE_LEAD_MS = 60;
/** The phone's own sensor-to-send delay. */
const PHONE_DELAY_MS = 18;
/** The network part of the lead is never taken beyond this, however slow the connection. */
const MAX_NETWORK_LEAD_MS = 90;
let networkLeadMs = 4;

/**
 * Tell the store how long a packet takes from phone to TV. The TV cannot measure that directly, but
 * its own round trip to the server is a fair stand-in: phone-to-server plus server-to-TV is one of each
 * leg, like a round trip.
 */
export function setPoseNetworkDelay(roundTripMs: number): void {
  if (!Number.isFinite(roundTripMs) || roundTripMs < 0) return;
  networkLeadMs = Math.min(MAX_NETWORK_LEAD_MS, roundTripMs);
}
/** Never predict further than this many radians ahead: a sudden stop must not overshoot wildly. */
const MAX_LEAD_TURN = 0.5;
/** Time constant of the on-screen smoothing. */
const SMOOTH_MS = 14;

const tracks = new Map<string, Track>();

function norm(v: Vec3): Vec3 | null {
  const m = Math.hypot(v[0], v[1], v[2]);
  if (!(m > 1e-6)) return null;
  return [v[0] / m, v[1] / m, v[2] / m];
}

function carried(v: Vec3, vel: Vec3, leadSec: number): Vec3 {
  let lx = vel[0] * leadSec;
  let ly = vel[1] * leadSec;
  let lz = vel[2] * leadSec;
  const turn = Math.hypot(lx, ly, lz);
  if (turn > MAX_LEAD_TURN) {
    const k = MAX_LEAD_TURN / turn;
    lx *= k;
    ly *= k;
    lz *= k;
  }
  return norm([v[0] + lx, v[1] + ly, v[2] + lz]) ?? v;
}

function toward(from: Vec3, to: Vec3, k: number): Vec3 {
  return norm([from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k]) ?? to;
}

/** Feed one `game:pose` packet ([axis xyz, face xyz, sender clock ms]) for a player. */
export function ingestPose(playerId: string, packet: unknown, nowMs: number = performance.now()): void {
  if (!Array.isArray(packet) || packet.length !== 7) return;
  for (const v of packet) if (typeof v !== 'number' || !Number.isFinite(v)) return;
  const p = packet as number[];
  const axis = norm([p[0] / POSE_SCALE, p[1] / POSE_SCALE, p[2] / POSE_SCALE]);
  const face = norm([p[3] / POSE_SCALE, p[4] / POSE_SCALE, p[5] / POSE_SCALE]);
  if (!axis || !face) return;

  const prev = tracks.get(playerId);
  if (!prev || nowMs - prev.recvAt > GONE_AFTER_MS) {
    tracks.set(playerId, {
      axis,
      face,
      axisVel: [0, 0, 0],
      faceVel: [0, 0, 0],
      senderMs: p[6],
      recvAt: nowMs,
      shownAxis: axis,
      shownFace: face,
      shownAt: nowMs,
      speed: 0,
    });
    return;
  }

  // The phone's own clock gives the true spacing between two poses, however unevenly they arrive.
  const dtMs = (p[6] - prev.senderMs + SENDER_CLOCK_WRAP_MS) % SENDER_CLOCK_WRAP_MS;
  if (dtMs === 0 || dtMs > SENDER_CLOCK_WRAP_MS / 2) return; // duplicate, or older than what we have

  if (dtMs <= 200) {
    const dt = Math.max(dtMs, 4) / 1000;
    const blend = 0.65;
    prev.axisVel = [
      prev.axisVel[0] + ((axis[0] - prev.axis[0]) / dt - prev.axisVel[0]) * blend,
      prev.axisVel[1] + ((axis[1] - prev.axis[1]) / dt - prev.axisVel[1]) * blend,
      prev.axisVel[2] + ((axis[2] - prev.axis[2]) / dt - prev.axisVel[2]) * blend,
    ];
    prev.faceVel = [
      prev.faceVel[0] + ((face[0] - prev.face[0]) / dt - prev.faceVel[0]) * blend,
      prev.faceVel[1] + ((face[1] - prev.face[1]) / dt - prev.faceVel[1]) * blend,
      prev.faceVel[2] + ((face[2] - prev.face[2]) / dt - prev.faceVel[2]) * blend,
    ];
  } else {
    // The phone was still (heartbeat spacing) or packets were lost: no turn rate to carry forward.
    prev.axisVel = [0, 0, 0];
    prev.faceVel = [0, 0, 0];
  }
  prev.axis = axis;
  prev.face = face;
  prev.senderMs = p[6];
  prev.recvAt = nowMs;
}

/**
 * Where a player's phone is right now, for drawing. Call it once per frame per player.
 * Null when that phone is not streaming (touch controls, a bot, or it went quiet).
 */
export function getLivePose(playerId: string, nowMs: number = performance.now()): LivePoseView | null {
  const t = tracks.get(playerId);
  if (!t) return null;
  const age = nowMs - t.recvAt;
  if (age > GONE_AFTER_MS) {
    tracks.delete(playerId);
    return null;
  }

  // A still phone sends only a heartbeat, so "old" does not mean "moved": only predict off fresh data.
  const leadSec = age <= 120 ? (Math.min(age, MAX_AGE_LEAD_MS) + PHONE_DELAY_MS + networkLeadMs) / 1000 : 0;
  const targetAxis = carried(t.axis, t.axisVel, leadSec);
  const targetFace = carried(t.face, t.faceVel, leadSec);

  const dt = nowMs - t.shownAt;
  if (dt > 0) {
    const k = dt > 250 ? 1 : 1 - Math.exp(-dt / SMOOTH_MS);
    const nextAxis = toward(t.shownAxis, targetAxis, k);
    const cosTurn = Math.max(-1, Math.min(1, nextAxis[0] * t.shownAxis[0] + nextAxis[1] * t.shownAxis[1] + nextAxis[2] * t.shownAxis[2]));
    const instant = dt > 250 ? 0 : (Math.acos(cosTurn) * 180) / Math.PI / (dt / 1000);
    t.speed += (instant - t.speed) * Math.min(1, dt / 60);
    t.shownAxis = nextAxis;
    t.shownFace = toward(t.shownFace, targetFace, k);
    t.shownAt = nowMs;
  }

  return {
    axis: t.shownAxis,
    face: t.shownFace,
    speed: t.speed,
    fresh: age <= STALE_AFTER_MS ? 1 : Math.max(0, 1 - (age - STALE_AFTER_MS) / (GONE_AFTER_MS - STALE_AFTER_MS)),
  };
}

export function clearLivePoses(): void {
  tracks.clear();
}
