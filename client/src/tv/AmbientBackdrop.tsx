import React, { useEffect, useRef } from 'react';
import type { PartyTheme } from '@shared/types';

export const AmbientBackdrop: React.FC<{ theme: PartyTheme }> = ({ theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const particles = Array.from({ length: 54 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.5 + Math.random() * 4.5,
      vx: (Math.random() - 0.5) * 0.015,
      vy: 0.012 + Math.random() * 0.025,
      alpha: 0.18 + Math.random() * 0.45,
    }));

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      for (const p of particles) {
        p.x = (p.x + p.vx * 0.25 + 1) % 1;
        p.y = (p.y + (theme === 'wii' ? -p.vy * 0.35 : p.vy * 0.35) + 1) % 1;
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, theme === 'wii' ? p.r * 3.5 : p.r, 0, Math.PI * 2);
        ctx.fillStyle =
          theme === 'christmas'
            ? `rgba(255, 255, 255, ${p.alpha})`
            : theme === 'wii'
            ? `rgba(56, 189, 248, ${p.alpha * 0.24})`
            : `rgba(192, 132, 252, ${p.alpha * 0.45})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [theme]);

  return <canvas ref={canvasRef} className="fixed inset-0 pointer-events-none z-0" />;
};
