import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MotionFusionEngine,
  type CalibratedTilt,
  type MotionPlatform,
  type MotionSensitivity,
  type SwingProfile,
  type SwingResult,
} from './motionEngine';

export type MotionStatus = 'unsupported' | 'needs_https' | 'prompt' | 'enabled' | 'denied';

const SENS_KEY = 'playcast_motion_sensitivity';

let cachedPermissionStatus: MotionStatus | null = null;
let inflightPermissionPromise: Promise<MotionStatus> | null = null;

export function detectMobilePlatform(): MotionPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export async function requestMotionPermissionsFromGesture(): Promise<MotionStatus> {
  if (cachedPermissionStatus === 'enabled') return 'enabled';
  if (inflightPermissionPromise) return inflightPermissionPromise;

  if (typeof window === 'undefined') return 'unsupported';
  const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if (!window.isSecureContext && !isLocal) {
    cachedPermissionStatus = 'needs_https';
    return 'needs_https';
  }

  const dme = (typeof DeviceMotionEvent !== 'undefined'
    ? DeviceMotionEvent
    : undefined) as unknown as { requestPermission?: () => Promise<string> } | undefined;
  const doe = (typeof DeviceOrientationEvent !== 'undefined'
    ? DeviceOrientationEvent
    : undefined) as unknown as { requestPermission?: () => Promise<string> } | undefined;

  inflightPermissionPromise = (async () => {
    try {
      let granted = true;
      if (typeof dme?.requestPermission === 'function') {
        const r1 = await dme.requestPermission();
        if (r1 !== 'granted') granted = false;
      }
      if (typeof doe?.requestPermission === 'function') {
        const r2 = await doe.requestPermission();
        if (r2 !== 'granted') granted = false;
      }
      cachedPermissionStatus = granted ? 'enabled' : 'denied';
      return cachedPermissionStatus;
    } catch {
      cachedPermissionStatus = 'denied';
      return 'denied';
    } finally {
      inflightPermissionPromise = null;
    }
  })();

  return inflightPermissionPromise;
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

export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined') return;
    let sentinel: { release: () => Promise<void> } | null = null;
    const wl = (
      navigator as unknown as {
        wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> };
      }
    ).wakeLock;
    if (wl) {
      wl.request('screen')
        .then((s) => {
          sentinel = s;
        })
        .catch(() => {});
    }
    return () => {
      sentinel?.release().catch(() => {});
    };
  }, [active]);
}

function detectInitialStatus(): MotionStatus {
  if (cachedPermissionStatus) return cachedPermissionStatus;
  if (typeof window === 'undefined') return 'unsupported';
  if (typeof DeviceMotionEvent === 'undefined' && typeof DeviceOrientationEvent === 'undefined') {
    return 'unsupported';
  }
  const isLocal =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if (!window.isSecureContext && !isLocal) {
    return 'needs_https';
  }
  const dme = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
  const doe = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
  if (typeof dme?.requestPermission === 'function' || typeof doe?.requestPermission === 'function') {
    return 'prompt';
  }
  return 'enabled';
}

export function useMotionController(options: {
  enabled: boolean;
  profile?: SwingProfile;
  onSwing?: (result: SwingResult) => void;
  onTilt?: (tilt: CalibratedTilt) => void;
}) {
  const [status, setStatus] = useState<MotionStatus>(detectInitialStatus);
  const [sensorAlive, setSensorAlive] = useState(false);
  const sensorAliveRef = useRef(false);
  const [sensitivity, setSensitivityState] = useState<MotionSensitivity>(() => {
    try {
      const saved = localStorage.getItem(SENS_KEY);
      if (saved === 'gentle' || saved === 'standard' || saved === 'pro') return saved;
    } catch {
      // ignore
    }
    return 'standard';
  });
  const [liveTilt, setLiveTilt] = useState<CalibratedTilt>({
    steerX: 0,
    aimY: 0,
    rawRollDeg: 0,
    rawPitchDeg: 0,
    yawDeg: 0,
  });
  const [liveIntensity, setLiveIntensity] = useState(0);
  const [lastSwing, setLastSwing] = useState<SwingResult | null>(null);

  const engineRef = useRef<MotionFusionEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new MotionFusionEngine(detectMobilePlatform());
    engineRef.current.setSensitivity(sensitivity);
  }

  const onSwingRef = useRef(options.onSwing);
  const onTiltRef = useRef(options.onTilt);
  const profileRef = useRef<SwingProfile>(options.profile ?? 'generic');
  onSwingRef.current = options.onSwing;
  onTiltRef.current = options.onTilt;
  profileRef.current = options.profile ?? 'generic';

  const setSensitivity = useCallback((s: MotionSensitivity) => {
    setSensitivityState(s);
    engineRef.current?.setSensitivity(s);
    try {
      localStorage.setItem(SENS_KEY, s);
    } catch {
      // ignore
    }
  }, []);

  const recenter = useCallback(() => {
    engineRef.current?.recenter();
    setLiveTilt({ steerX: 0, aimY: 0, rawRollDeg: 0, rawPitchDeg: 0, yawDeg: 0 });
    vibrate([12, 20, 12]);
  }, []);

  /** Begin Wii B-Trigger hold capture (Bowling / Golf) */
  const beginHold = useCallback(() => {
    engineRef.current?.beginHold(performance.now());
  }, []);

  /** Release Wii B-Trigger hold and fire if player swung forward */
  const releaseHold = useCallback((): SwingResult | null => {
    const res = engineRef.current?.releaseHold(profileRef.current, performance.now()) ?? null;
    if (res) {
      setLastSwing(res);
      vibrate(res.power > 0.8 ? [18, 18, 36] : 24);
      onSwingRef.current?.(res);
    }
    return res;
  }, []);

  const cancelHold = useCallback(() => {
    engineRef.current?.cancelHold();
  }, []);

  const requestPermission = useCallback(async (): Promise<MotionStatus> => {
    const next = await requestMotionPermissionsFromGesture();
    setStatus(next);
    if (next === 'enabled') {
      engineRef.current?.recenter();
      vibrate([15, 25, 20]);
    }
    return next;
  }, []);

  useEffect(() => {
    if (!options.enabled || status !== 'enabled') return;

    const engine = engineRef.current!;
    engine.setSensitivity(sensitivity);
    let lastTiltEmit = 0;
    let lastUiUpdate = 0;

    const getScreenAngle = (): number => {
      try {
        return window.screen?.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;
      } catch {
        return 0;
      }
    };

    const handleMotion = (ev: DeviceMotionEvent) => {
      const acc = ev.acceleration;
      const ag = ev.accelerationIncludingGravity;
      const rot = ev.rotationRate;
      if (!acc && !ag && !rot) return;
      if (!sensorAliveRef.current) {
        sensorAliveRef.current = true;
        setSensorAlive(true);
      }

      const swing = engine.processMotion(
        {
          timestampMs: performance.now(),
          intervalMs: typeof ev.interval === 'number' && ev.interval > 0 ? ev.interval : undefined,
          ax: acc?.x,
          ay: acc?.y,
          az: acc?.z,
          agx: ag?.x,
          agy: ag?.y,
          agz: ag?.z,
          rotAlpha: rot?.alpha,
          rotBeta: rot?.beta,
          rotGamma: rot?.gamma,
        },
        profileRef.current
      );

      const now = performance.now();
      if (now - lastUiUpdate > 55) {
        lastUiUpdate = now;
        setLiveIntensity(Number(engine.liveIntensity.toFixed(2)));
      }

      if (swing) {
        setLastSwing(swing);
        vibrate(swing.power > 0.8 ? [18, 18, 36] : 24);
        onSwingRef.current?.(swing);
      }
    };

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.beta === null && ev.gamma === null) return;
      if (!sensorAliveRef.current) {
        sensorAliveRef.current = true;
        setSensorAlive(true);
      }

      const tilt = engine.processOrientation({
        alpha: ev.alpha,
        beta: ev.beta,
        gamma: ev.gamma,
        screenAngle: getScreenAngle(),
      });

      const now = performance.now();
      if (now - lastTiltEmit >= 40) {
        lastTiltEmit = now;
        setLiveTilt(tilt);
        onTiltRef.current?.(tilt);
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('devicemotion', handleMotion);
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, [options.enabled, status, sensitivity]);

  return {
    status,
    sensorAlive,
    sensitivity,
    setSensitivity,
    liveTilt,
    liveIntensity,
    lastSwing,
    recenter,
    beginHold,
    releaseHold,
    cancelHold,
    requestPermission,
  };
}
