import React, { useRef, useState } from 'react';

interface VirtualJoystickProps {
  color: string;
  onMove: (x: number, y: number) => void;
}

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ color, onMove }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const lastEmitRef = useRef(0);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const maxR = 54;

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
        setKnob({ x: 0, y: 0 });
        onMove(0, 0);
      }}
      onPointerCancel={() => {
        pointerIdRef.current = null;
        setKnob({ x: 0, y: 0 });
        onMove(0, 0);
      }}
      className="controller-surface relative w-44 h-44 rounded-full bg-white/10 border-4 border-white/25 shadow-inner flex items-center justify-center"
    >
      {/* Crosshair guides */}
      <div className="absolute inset-5 rounded-full border border-dashed border-white/20 pointer-events-none" />
      <div
        className="w-20 h-20 rounded-full shadow-2xl border-4 border-white/90 pointer-events-none transition-transform duration-75"
        style={{
          backgroundColor: color,
          transform: `translate(${knob.x}px, ${knob.y}px)`,
        }}
      />
    </div>
  );
};
