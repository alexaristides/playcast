import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  MotionFusionEngine,
  motionSampleFromEvent,
  motionSampleHasData,
  type CalibratedTilt,
  type LivePose,
  type DeviceMotionLike,
  type MotionPlatform,
  type MotionSensitivity,
  type SwingProfile,
  type SwingResult,
} from './motionEngine';

export type MotionStatus = 'unsupported' | 'needs_https' | 'prompt' | 'enabled' | 'denied';

const SENS_KEY = 'playcast_motion_sensitivity';
/** How often tilt is sent to the game while it is changing (the server runs at about 30 Hz). */
const TILT_SEND_MS = 30;
/** While the phone is held still, tilt is repeated only this often. */
const TILT_KEEPALIVE_MS = 100;
/** On-screen tilt readouts do not need to redraw faster than this. */
const TILT_UI_MS = 50;
const INTENSITY_UI_MS = 55;
/** If motion data is flowing but no orientation event has arrived for this long, tilt comes from gravity. */
const ORIENTATION_FALLBACK_MS = 400;

const ZERO_TILT: CalibratedTilt = { steerX: 0, aimY: 0, rawRollDeg: 0, rawPitchDeg: 0, yawDeg: 0 };

export function detectMobilePlatform(): MotionPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

type PermissionApi = { requestPermission?: () => Promise<string> } | undefined;

function permissionApis(): { dme: PermissionApi; doe: PermissionApi } {
  return {
    dme: (typeof DeviceMotionEvent !== 'undefined' ? DeviceMotionEvent : undefined) as unknown as PermissionApi,
    doe: (typeof DeviceOrientationEvent !== 'undefined' ? DeviceOrientationEvent : undefined) as unknown as PermissionApi,
  };
}

function detectInitialStatus(): MotionStatus {
  if (typeof window === 'undefined') return 'unsupported';
  if (typeof DeviceMotionEvent === 'undefined' && typeof DeviceOrientationEvent === 'undefined') {
    return 'unsupported';
  }
  const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if (!window.isSecureContext && !isLocal) return 'needs_https';
  const { dme, doe } = permissionApis();
  if (typeof dme?.requestPermission === 'function' || typeof doe?.requestPermission === 'function') {
    return 'prompt';
  }
  return 'enabled';
}

/* ------------------------------------------------------------------------------------------------
 * One shared motion hub for the whole phone app.
 *
 * Every screen that uses motion (the game pad, the dice roll, the calibration sheet) talks to the same
 * engine and the same permission state. So "Zero" and the sensitivity setting in the calibration sheet
 * change the game you are playing, and granting permission anywhere switches motion on everywhere.
 * ---------------------------------------------------------------------------------------------- */

interface HubSnapshot {
  status: MotionStatus;
  sensorAlive: boolean;
  sensitivity: MotionSensitivity;
}

interface Consumer {
  id: number;
  enabled: boolean;
  activatedAt: number;
  profile: SwingProfile;
  onSwing?: (result: SwingResult) => void;
  onTilt?: (tilt: CalibratedTilt) => void;
  onPointerAim?: (aim: { x: number; y: number }) => void;
  onPose?: (packet: number[]) => void;
  setLiveTilt: (tilt: CalibratedTilt) => void;
  setLiveIntensity: (value: number) => void;
  setLastSwing: (result: SwingResult) => void;
}

function loadSensitivity(): MotionSensitivity {
  try {
    const saved = localStorage.getItem(SENS_KEY);
    if (saved === 'gentle' || saved === 'standard' || saved === 'pro') return saved;
  } catch {
    // ignore (private browsing)
  }
  return 'standard';
}

let snapshot: HubSnapshot = {
  status: detectInitialStatus(),
  sensorAlive: false,
  sensitivity: typeof window === 'undefined' ? 'standard' : loadSensitivity(),
};
const storeListeners = new Set<() => void>();
const consumers = new Map<number, Consumer>();
let consumerSeq = 0;
let activationSeq = 0;

const engine = new MotionFusionEngine(detectMobilePlatform());
engine.setSensitivity(snapshot.sensitivity);

function setSnapshot(patch: Partial<HubSnapshot>): void {
  const next = { ...snapshot, ...patch };
  if (
    next.status === snapshot.status &&
    next.sensorAlive === snapshot.sensorAlive &&
    next.sensitivity === snapshot.sensitivity
  ) {
    return;
  }
  snapshot = next;
  syncSensorListeners();
  for (const fn of [...storeListeners]) fn();
}

function subscribeStore(fn: () => void): () => void {
  storeListeners.add(fn);
  return () => storeListeners.delete(fn);
}

function getSnapshot(): HubSnapshot {
  return snapshot;
}

function enabledConsumers(): Consumer[] {
  const list: Consumer[] = [];
  for (const c of consumers.values()) if (c.enabled) list.push(c);
  return list;
}

/** The screen opened most recently is the one that receives swings (e.g. the calibration sheet over a game). */
function swingConsumer(): Consumer | null {
  let best: Consumer | null = null;
  for (const c of consumers.values()) {
    if (c.enabled && (!best || c.activatedAt > best.activatedAt)) best = c;
  }
  return best;
}

function getScreenAngle(): number {
  try {
    const viaScreen = window.screen?.orientation?.angle;
    if (typeof viaScreen === 'number') return viaScreen;
    const legacy = (window as unknown as { orientation?: number }).orientation;
    return typeof legacy === 'number' ? legacy : 0;
  } catch {
    return 0;
  }
}

let listening = false;
let listenStartedAt = 0;
let lastOrientationAt = -1;
let lastTiltSentAt = 0;
let lastTiltUiAt = 0;
let lastIntensityUiAt = 0;
let lastSentTilt: CalibratedTilt = ZERO_TILT;

/**
 * Real sensor data is the best proof there is that motion works, whatever the permission call said.
 * (Chrome, for one, can answer "prompt" while happily delivering data.)
 */
function markSensorsWorking(): void {
  if (!snapshot.sensorAlive || snapshot.status !== 'enabled') {
    setSnapshot({ sensorAlive: true, status: 'enabled' });
  }
}

function deliverSwing(target: Consumer, swing: SwingResult): void {
  target.setLastSwing(swing);
  vibrate(swing.power > 0.8 ? [18, 18, 36] : 24);
  target.onSwing?.(swing);
}

function deliverTilt(tilt: CalibratedTilt, now: number): void {
  const moved =
    Math.abs(tilt.steerX - lastSentTilt.steerX) > 0.002 ||
    Math.abs(tilt.aimY - lastSentTilt.aimY) > 0.002 ||
    Math.abs(tilt.yawDeg - lastSentTilt.yawDeg) >= 0.3;
  const sinceSend = now - lastTiltSentAt;
  if (sinceSend >= TILT_SEND_MS && (moved || sinceSend >= TILT_KEEPALIVE_MS)) {
    lastTiltSentAt = now;
    lastSentTilt = tilt;
    for (const c of enabledConsumers()) c.onTilt?.(tilt);
  }
  if (now - lastTiltUiAt >= TILT_UI_MS) {
    lastTiltUiAt = now;
    for (const c of enabledConsumers()) c.setLiveTilt(tilt);
  }
}

/**
 * Live pose stream for the TV's mirror of the phone (bat, racket, club...). Sent often while the hand
 * is moving, rarely while it is still, and never queued: a late pose is worthless.
 */
const POSE_FAST_MS = 15;
const POSE_SLOW_MS = 20;
const POSE_KEEPALIVE_MS = 250;
/** Packet values are unit-vector components times this. */
export const POSE_SCALE = 1000;
let lastPoseSentAt = 0;
let lastSentPose: number[] | null = null;

/** [axis x, y, z, face x, y, z, sender clock in ms (wraps at 60 s)]: see LivePose for the vectors. */
export function encodePose(pose: LivePose, nowMs: number): number[] {
  const q = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * POSE_SCALE);
  return [q(pose.axis[0]), q(pose.axis[1]), q(pose.axis[2]), q(pose.face[0]), q(pose.face[1]), q(pose.face[2]), Math.round(nowMs) % 60000];
}

function deliverPose(now: number): void {
  const since = now - lastPoseSentAt;
  if (since < POSE_FAST_MS) return;
  let wanted = false;
  for (const c of consumers.values()) {
    if (c.enabled && c.onPose) {
      wanted = true;
      break;
    }
  }
  if (!wanted) return;
  const pose = engine.getPose();
  if (!pose) return;
  const packet = encodePose(pose, now);
  let change = POSE_SCALE;
  if (lastSentPose) {
    change = 0;
    for (let i = 0; i < 6; i++) change = Math.max(change, Math.abs(packet[i] - lastSentPose[i]));
  }
  // Moving (more than ~1 deg since last packet): full 60Hz sensor stream. Slight micro-move: 50Hz. Still: heartbeat.
  const due = change >= 15 ? POSE_FAST_MS : change >= 2 ? POSE_SLOW_MS : POSE_KEEPALIVE_MS;
  if (since < due) return;
  lastPoseSentAt = now;
  lastSentPose = packet;
  for (const c of enabledConsumers()) c.onPose?.(packet);
}

let lastPointerSentAt = 0;
let lastSentPointer: { x: number; y: number } = { x: 0, y: 0 };

function deliverPointerAim(now: number): void {
  const since = now - lastPointerSentAt;
  if (since < 24) return;
  let wanted = false;
  for (const c of consumers.values()) {
    if (c.enabled && c.onPointerAim) {
      wanted = true;
      break;
    }
  }
  if (!wanted) return;
  const aim = engine.getPointerAim();
  if (!aim) return;
  const moved = Math.abs(aim.x - lastSentPointer.x) > 0.004 || Math.abs(aim.y - lastSentPointer.y) > 0.004;
  if (!moved && since < 110) return;
  lastPointerSentAt = now;
  lastSentPointer = aim;
  for (const c of enabledConsumers()) c.onPointerAim?.(aim);
}

function handleMotion(ev: DeviceMotionEvent): void {
  const now = performance.now();
  const sample = motionSampleFromEvent(ev as unknown as DeviceMotionLike, now);
  // Desktop browsers fire empty motion events; they do not count as a working sensor.
  if (!motionSampleHasData(sample)) return;
  markSensorsWorking();

  const target = swingConsumer();
  const swing = engine.processMotion(sample, target?.profile ?? 'generic');

  if (now - lastIntensityUiAt > INTENSITY_UI_MS) {
    lastIntensityUiAt = now;
    const value = Number(engine.liveIntensity.toFixed(2));
    for (const c of enabledConsumers()) c.setLiveIntensity(value);
  }

  // A few phones send motion data but no orientation events: take tilt from gravity instead.
  const orientationSilentSince = lastOrientationAt < 0 ? listenStartedAt : lastOrientationAt;
  if (now - orientationSilentSince > ORIENTATION_FALLBACK_MS) {
    deliverTilt(engine.processGravityTilt(getScreenAngle(), now), now);
  }

  if (swing && target) deliverSwing(target, swing);
  deliverPointerAim(now);
  deliverPose(now);
}

function handleOrientation(ev: DeviceOrientationEvent): void {
  if (typeof ev.beta !== 'number' || typeof ev.gamma !== 'number') return;
  const now = performance.now();
  lastOrientationAt = now;
  markSensorsWorking();
  const tilt = engine.processOrientation({
    alpha: ev.alpha,
    beta: ev.beta,
    gamma: ev.gamma,
    screenAngle: getScreenAngle(),
    timestampMs: now,
  });
  deliverTilt(tilt, now);
}

function syncSensorListeners(): void {
  if (typeof window === 'undefined') return;
  // Listen whenever a screen wants motion, even before permission is settled: without permission
  // the browser simply sends nothing, and if data does arrive that settles it (markSensorsWorking).
  const want = enabledConsumers().length > 0;
  if (want === listening) return;
  listening = want;
  if (want) {
    listenStartedAt = performance.now();
    lastOrientationAt = -1;
    window.addEventListener('devicemotion', handleMotion);
    window.addEventListener('deviceorientation', handleOrientation);
  } else {
    window.removeEventListener('devicemotion', handleMotion);
    window.removeEventListener('deviceorientation', handleOrientation);
  }
}

/* --------------------------------- Permission (iOS asks, Android does not) --------------------- */

let inflightPermission: Promise<MotionStatus> | null = null;

async function runPermissionRequest(fromGesture: boolean): Promise<MotionStatus> {
  if (snapshot.status !== 'prompt' && !(fromGesture && snapshot.status === 'denied')) {
    return snapshot.status;
  }
  if (inflightPermission) return inflightPermission;

  const { dme, doe } = permissionApis();
  inflightPermission = (async () => {
    try {
      let answer = 'granted';
      if (typeof dme?.requestPermission === 'function') {
        answer = await dme.requestPermission();
      }
      if (answer === 'granted' && typeof doe?.requestPermission === 'function') {
        answer = await doe.requestPermission();
      }
      if (answer === 'granted') {
        setSnapshot({ status: 'enabled' });
      } else if (answer === 'denied') {
        setSnapshot({ status: 'denied' });
      } else if (fromGesture && !snapshot.sensorAlive) {
        // Asked with a real tap and the browser neither allowed nor refused: motion is simply not
        // available here (seen in automated / locked-down browsers). Touch controls take over.
        setSnapshot({ status: 'unsupported' });
      }
    } catch {
      // iOS throws when it would have to show its dialog but this call did not come from a tap.
      // That is not a "no": leave the Enable Motion button up so the player can tap it.
      if (snapshot.status !== 'enabled') setSnapshot({ status: 'prompt' });
    } finally {
      inflightPermission = null;
    }
    return snapshot.status;
  })();
  return inflightPermission;
}

/** Ask for motion access. Must be called directly from a tap / click handler on iOS. */
export function requestMotionPermissionsFromGesture(): Promise<MotionStatus> {
  return runPermissionRequest(true);
}

/**
 * On page load: iOS remembers "Allow" for the rest of the browser session, but every freshly loaded
 * page has to ask again before it receives data. If the answer is already known this switches motion
 * on without any dialog; otherwise nothing visible happens and the Enable Motion button stays.
 */
export function restoreMotionPermission(): Promise<MotionStatus> {
  if (snapshot.status !== 'prompt') return Promise.resolve(snapshot.status);
  return runPermissionRequest(false);
}

export function getMotionStatus(): MotionStatus {
  return snapshot.status;
}

export function vibrate(pattern: number | number[] = 18): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore on iOS / restricted devices
  }
}

/**
 * Keep the screen awake while `active`. The browser drops the lock whenever the page is hidden
 * (notification pulled down, app switched), so it is taken again each time the page comes back.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || typeof document === 'undefined') return;
    type Sentinel = { released?: boolean; release: () => Promise<void> };
    const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<Sentinel> } }).wakeLock;
    if (!wl) return;

    let sentinel: Sentinel | null = null;
    let cancelled = false;
    let requesting = false;

    const acquire = () => {
      if (cancelled || requesting || document.visibilityState !== 'visible') return;
      if (sentinel && sentinel.released === false) return;
      requesting = true;
      wl.request('screen')
        .then((s) => {
          if (cancelled) {
            s.release().catch(() => {});
            return;
          }
          sentinel = s;
        })
        .catch(() => {
          // Low battery mode or an old browser: nothing we can do.
        })
        .finally(() => {
          requesting = false;
        });
    };

    acquire();
    document.addEventListener('visibilitychange', acquire);
    // Some browsers only grant the lock after the first tap on the page.
    window.addEventListener('pointerdown', acquire, { passive: true });
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', acquire);
      window.removeEventListener('pointerdown', acquire);
      sentinel?.release().catch(() => {});
    };
  }, [active]);
}

export function useMotionController(options: {
  enabled: boolean;
  profile?: SwingProfile;
  onSwing?: (result: SwingResult) => void;
  onTilt?: (tilt: CalibratedTilt) => void;
  onPointerAim?: (aim: { x: number; y: number }) => void;
  /** Live pose packets for the TV's mirror of the phone (see encodePose). */
  onPose?: (packet: number[]) => void;
}) {
  const hub = useSyncExternalStore(subscribeStore, getSnapshot, getSnapshot);
  const [liveTilt, setLiveTilt] = useState<CalibratedTilt>(ZERO_TILT);
  const [liveIntensity, setLiveIntensity] = useState(0);
  const [lastSwing, setLastSwing] = useState<SwingResult | null>(null);

  const consumerRef = useRef<Consumer | null>(null);
  if (!consumerRef.current) {
    consumerSeq += 1;
    consumerRef.current = {
      id: consumerSeq,
      enabled: false,
      activatedAt: 0,
      profile: options.profile ?? 'generic',
      setLiveTilt,
      setLiveIntensity,
      setLastSwing,
    };
  }
  // Always use this render's callbacks, so they see current game state.
  consumerRef.current.profile = options.profile ?? 'generic';
  consumerRef.current.onSwing = options.onSwing;
  consumerRef.current.onTilt = options.onTilt;
  consumerRef.current.onPointerAim = options.onPointerAim;
  consumerRef.current.onPose = options.onPose;

  useEffect(() => {
    const consumer = consumerRef.current!;
    consumers.set(consumer.id, consumer);
    return () => {
      consumers.delete(consumer.id);
      syncSensorListeners();
    };
  }, []);

  useEffect(() => {
    const consumer = consumerRef.current!;
    if (options.enabled && !consumer.enabled) {
      activationSeq += 1;
      consumer.activatedAt = activationSeq;
    }
    consumer.enabled = options.enabled;
    syncSensorListeners();
    return () => {
      consumer.enabled = false;
      syncSensorListeners();
    };
  }, [options.enabled]);

  const setSensitivity = useCallback((s: MotionSensitivity) => {
    engine.setSensitivity(s);
    setSnapshot({ sensitivity: s });
    try {
      localStorage.setItem(SENS_KEY, s);
    } catch {
      // ignore
    }
  }, []);

  /** Manual "Zero": whatever way the phone is pointing now becomes straight ahead. */
  const recenter = useCallback(() => {
    engine.recenter();
    for (const c of enabledConsumers()) c.setLiveTilt(ZERO_TILT);
    vibrate([12, 20, 12]);
  }, []);

  /** "The way I am facing now is the TV": call when the player taps a button, so is looking at the phone. */
  const zeroHeading = useCallback(() => {
    engine.zeroHeading();
  }, []);

  /** Automatic zero at the start of a game: silent, and it will not treat a wildly tilted phone as centre. */
  const autoRecenter = useCallback(() => {
    engine.recenter({ soft: true });
  }, []);

  /** Begin Wii B-Trigger hold capture (Bowling / Golf) */
  const beginHold = useCallback(() => {
    engine.beginHold(performance.now());
  }, []);

  /** Release Wii B-Trigger hold and fire if the player swung */
  const releaseHold = useCallback((): SwingResult | null => {
    const consumer = consumerRef.current!;
    const res = engine.releaseHold(consumer.profile, performance.now());
    if (res) deliverSwing(consumer, res);
    return res;
  }, []);

  const cancelHold = useCallback(() => {
    engine.cancelHold();
  }, []);

  const requestPermission = useCallback(async (): Promise<MotionStatus> => {
    const next = await requestMotionPermissionsFromGesture();
    if (next === 'enabled') {
      engine.recenter({ soft: true });
      vibrate([15, 25, 20]);
    }
    return next;
  }, []);

  return {
    status: hub.status,
    sensorAlive: hub.sensorAlive,
    sensitivity: hub.sensitivity,
    setSensitivity,
    liveTilt,
    liveIntensity,
    lastSwing,
    recenter,
    autoRecenter,
    zeroHeading,
    beginHold,
    releaseHold,
    cancelHold,
    requestPermission,
  };
}
