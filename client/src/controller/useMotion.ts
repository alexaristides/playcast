import { useCallback, useEffect, useRef, useState } from 'react';

export type MotionStatus = 'unsupported' | 'prompt' | 'enabled' | 'denied';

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
    const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock;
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

export function useMotionController(options: {
  enabled: boolean;
  onSwing?: (power: number, tiltX: number) => void;
  onTilt?: (steer: number) => void;
}) {
  const [status, setStatus] = useState<MotionStatus>(() => {
    if (typeof window === 'undefined' || typeof DeviceMotionEvent === 'undefined') return 'unsupported';
    const dme = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
    return typeof dme.requestPermission === 'function' ? 'prompt' : 'enabled';
  });

  const lastSwingRef = useRef(0);
  const lastTiltRef = useRef(0);
  const onSwingRef = useRef(options.onSwing);
  const onTiltRef = useRef(options.onTilt);
  onSwingRef.current = options.onSwing;
  onTiltRef.current = options.onTilt;

  const requestPermission = useCallback(async () => {
    if (typeof DeviceMotionEvent === 'undefined') {
      setStatus('unsupported');
      return;
    }
    const dme = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof dme.requestPermission === 'function') {
      try {
        const res = await dme.requestPermission();
        setStatus(res === 'granted' ? 'enabled' : 'denied');
      } catch {
        setStatus('denied');
      }
    } else {
      setStatus('enabled');
    }
  }, []);

  useEffect(() => {
    if (!options.enabled || status !== 'enabled') return;

    const handleMotion = (ev: DeviceMotionEvent) => {
      const acc = ev.acceleration ?? ev.accelerationIncludingGravity;
      if (!acc) return;
      const ax = acc.x ?? 0;
      const ay = acc.y ?? 0;
      const az = acc.z ?? 0;
      const mag = Math.hypot(ax, ay, az);
      const threshold = ev.acceleration ? 13 : 21;
      const now = Date.now();
      if (mag > threshold && now - lastSwingRef.current > 360) {
        lastSwingRef.current = now;
        const power = Math.min(1, Math.max(0.45, (mag - threshold) / 18 + 0.55));
        const tiltX = Math.max(-1, Math.min(1, ax / 12));
        vibrate(25);
        onSwingRef.current?.(power, tiltX);
      }
    };

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      if (!onTiltRef.current || ev.gamma === null) return;
      const now = Date.now();
      if (now - lastTiltRef.current < 75) return;
      lastTiltRef.current = now;
      const steer = Math.max(-1, Math.min(1, ev.gamma / 32));
      if (Math.abs(steer) > 0.12) {
        onTiltRef.current(steer);
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('devicemotion', handleMotion);
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, [options.enabled, status]);

  return { status, requestPermission };
}
