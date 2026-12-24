import React, { useRef, useState } from 'react';

interface VirtualJoystickProps {
  color: string;
  onMove: (x: number, y: number) => void;
}

/**
 * Nintendo Switch Pro-Controller style sculpted analog thumbstick with recessed
 * metallic gate, directional ticks, concave grip rings, and glowing tilt aura.
 */
export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ color, onMove }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const lastEmitRef = useRef(0);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const maxR = 56;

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

    const now = Date.now();
    if (force || now - lastEmitRef.current >= 42) {
      lastEmitRef.current = now;
      onMove(Number((dx / maxR).toFixed(3)), Number((dy / maxR).toFixed(3)));
    }
  };

  return (
    <div
      ref={baseRef}
      data-testid="virtual-joystick"
      onPointerDown={(e) => {
        pointerIdRef.current = e.pointerId;
        setActive(true);
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClient(e.clientX, e.clientY, true);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        pointerIdRef.current = null;
        setActive(false);
        setKnob({ x: 0, y: 0 });
        onMove(0, 0);
      }}
      onPointerCancel={() => {
        pointerIdRef.current = null;
        setActive(false);
        setKnob({ x: 0, y: 0 });
        onMove(0, 0);
      }}
      className="controller-surface relative w-48 h-48 rounded-full flex items-center justify-center"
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
        className="w-22 h-22 rounded-full pointer-events-none transition-transform duration-75 flex items-center justify-center"
        style={{
          width: 84,
          height: 84,
          transform: `translate(${knob.x}px, ${knob.y}px)`,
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
