import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MotionFusionEngine,
  type CalibratedTilt,
  type MotionSensitivity,
  type SwingProfile,
  type SwingResult,
} from './motionEngine';

export type MotionStatus = 'unsupported' | 'needs_https' | 'prompt' | 'enabled' | 'denied';

const SENS_KEY = 'playcast_motion_sensitivity';

export async function requestMotionPermissionsFromGesture(): Promise<MotionStatus> {
  if (typeof window === 'undefined') return 'unsupported';
  const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if (!window.isSecureContext && !isLocal) return 'needs_https';

  const dme = (typeof DeviceMotionEvent !== 'undefined'
    ? DeviceMotionEvent
    : undefined) as unknown as { requestPermission?: () => Promise<string> } | undefined;
  const doe = (typeof DeviceOrientationEvent !== 'undefined'
    ? DeviceOrientationEvent
    : undefined) as unknown as { requestPermission?: () => Promise<string> } | undefined;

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
    return granted ? 'enabled' : 'denied';
  } catch {
    return 'denied';
  }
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
  });
  const [liveIntensity, setLiveIntensity] = useState(0);
  const [lastSwing, setLastSwing] = useState<SwingResult | null>(null);

  const engineRef = useRef<MotionFusionEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new MotionFusionEngine();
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
    setLiveTilt({ steerX: 0, aimY: 0, rawRollDeg: 0, rawPitchDeg: 0 });
    vibrate([12, 20, 12]);
  }, []);

  const requestPermission = useCallback(async (): Promise<MotionStatus> => {
    if (typeof window === 'undefined') return 'unsupported';
    const isLocal =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!window.isSecureContext && !isLocal) {
      setStatus('needs_https');
      return 'needs_https';
    }

    const dme = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
    const doe = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };

    try {
      let granted = true;
      if (typeof dme?.requestPermission === 'function') {
        const res = await dme.requestPermission();
        if (res !== 'granted') granted = false;
      }
      if (typeof doe?.requestPermission === 'function') {
        const res = await doe.requestPermission();
        if (res !== 'granted') granted = false;
      }
      const next: MotionStatus = granted ? 'enabled' : 'denied';
      setStatus(next);
      if (granted) {
        engineRef.current?.recenter();
        vibrate([15, 25, 20]);
      }
      return next;
    } catch {
      setStatus('denied');
      return 'denied';
    }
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
      if (!sensorAlive) setSensorAlive(true);

      const swing = engine.processMotion(
        {
          timestampMs: performance.now(),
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
      if (now - lastUiUpdate > 65) {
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
      if (!sensorAlive) setSensorAlive(true);

      const tilt = engine.processOrientation({
        alpha: ev.alpha,
        beta: ev.beta,
        gamma: ev.gamma,
        screenAngle: getScreenAngle(),
      });

      const now = performance.now();
      if (now - lastTiltEmit >= 48) {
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
  }, [options.enabled, status, sensitivity, sensorAlive]);

  return {
    status,
    sensorAlive,
    sensitivity,
    setSensitivity,
    liveTilt,
    liveIntensity,
    lastSwing,
    recenter,
    requestPermission,
  };
}
