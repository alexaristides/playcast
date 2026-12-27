import React, { useEffect, useRef, useState } from 'react';

interface VirtualJoystickProps {
  color: string;
  onMove: (x: number, y: number) => void;
}

/** Stick packets are sent at most this often while the thumb moves (the server ticks at ~30 Hz). */
export const STICK_SEND_INTERVAL_MS = 30;
/**
 * While the thumb rests on the stick without moving, its value is re-sent this often. The server
 * drops input outside the playing phase (countdown, round breaks) and forgets it when a phone
 * reconnects, so without this a stick held still stayed dead until the thumb happened to move.
 */
export const STICK_HOLD_RESEND_MS = 200;

export interface StickSender {
  /** Thumb moved to (x, y). `force` sends right now (used for the first touch). */
  push(x: number, y: number, force?: boolean): void;
  /** Thumb lifted: sends (0, 0) immediately and drops anything still queued. */
  release(): void;
  /** Stops all timers (component unmount). Sends (0, 0) first if the stick was still held. */
  dispose(): void;
}

/**
 * Throttle for joystick packets, kept free of React / DOM so it can be unit tested.
 *
 *  - leading send: the first movement goes out immediately;
 *  - at most one packet per `intervalMs` while the thumb keeps moving;
 *  - TRAILING send: the newest position is always delivered once the interval has passed, so the
 *    final thumb position can never be swallowed by the throttle (it used to be: a quick flick
 *    that ended inside the throttle window left the avatar walking in the old direction);
 *  - release always sends (0, 0) immediately and cancels anything queued, so a stale direction can
 *    never arrive after the stop.
 */
export function createStickSender(
  send: (x: number, y: number) => void,
  opts: {
    intervalMs?: number;
    holdResendMs?: number;
    now?: () => number;
  } = {}
): StickSender {
  const intervalMs = opts.intervalMs ?? STICK_SEND_INTERVAL_MS;
  const holdResendMs = opts.holdResendMs ?? STICK_HOLD_RESEND_MS;
  const now = opts.now ?? (() => Date.now());

  let held = false;
  let latestX = 0;
  let latestY = 0;
  let sentX = 0;
  let sentY = 0;
  let lastSentAt = -Infinity;
  let trailingTimer: ReturnType<typeof setTimeout> | null = null;
  let holdTimer: ReturnType<typeof setInterval> | null = null;

  const emit = (x: number, y: number) => {
    sentX = x;
    sentY = y;
    lastSentAt = now();
    send(x, y);
  };

  const clearTrailing = () => {
    if (trailingTimer !== null) {
      clearTimeout(trailingTimer);
      trailingTimer = null;
    }
  };

  const clearHold = () => {
    if (holdTimer !== null) {
      clearInterval(holdTimer);
      holdTimer = null;
    }
  };

  const flushTrailing = () => {
    trailingTimer = null;
    if (!held) return;
    if (latestX !== sentX || latestY !== sentY) emit(latestX, latestY);
  };

  return {
    push(x, y, force = false) {
      latestX = x;
      latestY = y;
      if (!held) {
        held = true;
        if (holdResendMs > 0) {
          holdTimer = setInterval(() => {
            if (held && now() - lastSentAt >= holdResendMs) emit(latestX, latestY);
          }, holdResendMs);
        }
      }
      const wait = intervalMs - (now() - lastSentAt);
      if (force || wait <= 0) {
        clearTrailing();
        emit(x, y);
        return;
      }
      if (trailingTimer === null) trailingTimer = setTimeout(flushTrailing, wait);
    },
    release() {
      held = false;
      latestX = 0;
      latestY = 0;
      clearTrailing();
      clearHold();
      emit(0, 0);
    },
    dispose() {
      const wasHeld = held;
      held = false;
      clearTrailing();
      clearHold();
      if (wasHeld) emit(0, 0);
    },
  };
}

/**
 * Nintendo Switch Pro-Controller style sculpted analog thumbstick with recessed
 * metallic gate, directional ticks, concave grip rings, and glowing tilt aura.
 */
export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ color, onMove }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const maxR = 56;

  // Always call the newest onMove (the parent re-creates it on every render).
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const senderRef = useRef<StickSender | null>(null);
  if (senderRef.current === null) {
    senderRef.current = createStickSender((x, y) => onMoveRef.current(x, y));
  }

  useEffect(() => {
    // StrictMode mounts twice in dev: make sure a live sender exists after the first cleanup.
    if (senderRef.current === null) {
      senderRef.current = createStickSender((x, y) => onMoveRef.current(x, y));
    }
    return () => {
      // Unmounting with the thumb still down (game ended, layout switched): stop cleanly.
      senderRef.current?.dispose();
      senderRef.current = null;
      pointerIdRef.current = null;
    };
  }, []);

  const releaseStick = () => {
    if (pointerIdRef.current === null) return;
    pointerIdRef.current = null;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    senderRef.current?.release();
  };

  const updateFromClient = (clientX: number, clientY: number, force = false) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });

    senderRef.current?.push(Number((dx / maxR).toFixed(3)), Number((dy / maxR).toFixed(3)), force);
  };

  // Track active pointer globally on window so dragging outside the circle on iOS Chrome/Safari NEVER drops!
  const updateRef = useRef(updateFromClient);
  updateRef.current = updateFromClient;
  const releaseRef = useRef(releaseStick);
  releaseRef.current = releaseStick;

  useEffect(() => {
    if (!active) return;
    const onWinMove = (e: PointerEvent) => {
      if (pointerIdRef.current !== e.pointerId) return;
      updateRef.current(e.clientX, e.clientY);
    };
    const onWinUp = (e: PointerEvent) => {
      if (pointerIdRef.current !== e.pointerId) return;
      releaseRef.current();
    };
    const onBlur = () => releaseRef.current();

    window.addEventListener('pointermove', onWinMove, { passive: true });
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [active]);

  return (
    <div
      ref={baseRef}
      data-testid="virtual-joystick"
      onPointerDown={(e) => {
        e.preventDefault();
        pointerIdRef.current = e.pointerId;
        setActive(true);
        // Send movement BEFORE optional pointer capture (setPointerCapture can throw on iOS WKWebView!).
        updateFromClient(e.clientX, e.clientY, true);
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {
          // Window listeners handle tracking smoothly even without pointer capture
        }
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        releaseStick();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        releaseStick();
      }}
      className="controller-surface touch-none select-none relative w-48 h-48 rounded-full flex items-center justify-center"
      style={{
        background: 'radial-gradient(circle at 50% 42%, #1E293B 0%, #0F172A 62%, #020617 100%)',
        boxShadow: active
          ? `inset 0 8px 22px rgba(0,0,0,0.85), 0 0 0 3px ${color}aa, 0 0 28px ${color}55`
          : 'inset 0 10px 24px rgba(0,0,0,0.85), 0 0 0 3px rgba(255,255,255,0.22), 0 12px 30px rgba(0,0,0,0.5)',
      }}
    >
      {/* Recessed octagonal/circular metallic gate + cardinal tick marks */}
      <div className="absolute inset-4 rounded-full border border-white/15 pointer-events-none" />
      <div className="absolute top-2.5 left-1/2 -translate-x-1/2 w-1.5 h-3 rounded-full bg-white/30 pointer-events-none" />
      <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 w-1.5 h-3 rounded-full bg-white/30 pointer-events-none" />
      <div className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-1.5 rounded-full bg-white/30 pointer-events-none" />
      <div className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3 h-1.5 rounded-full bg-white/30 pointer-events-none" />

      {/* Sculpted Concave Thumbstick Cap */}
      <div
        className="w-22 h-22 rounded-full pointer-events-none flex items-center justify-center"
        style={{
          width: 84,
          height: 84,
          transform: `translate(${knob.x}px, ${knob.y}px)`,
          // Glued to the thumb while held (no easing = no visual lag); springs back on release.
          transition: active ? 'none' : 'transform 90ms ease-out',
          background: `radial-gradient(circle at 32% 28%, #FFFFFF55 0%, ${color} 45%, #0F172A 120%)`,
          boxShadow: '0 10px 22px rgba(0,0,0,0.65), inset 0 2px 3px rgba(255,255,255,0.65)',
          border: '3px solid rgba(255,255,255,0.88)',
        }}
      >
        {/* Inner concave grip dish */}
        <div
          className="w-13 h-13 rounded-full border border-white/35"
          style={{
            width: 52,
            height: 52,
            background: `radial-gradient(circle at 65% 68%, rgba(255,255,255,0.24) 0%, rgba(0,0,0,0.3) 100%)`,
            boxShadow: 'inset 0 4px 10px rgba(0,0,0,0.45)',
          }}
        />
      </div>
    </div>
  );
};
