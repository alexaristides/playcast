import React, { useEffect, useRef } from 'react';
import type { PartyTheme } from '@shared/types';

const THEME_ART: Record<PartyTheme, string> = {
  christmas: '/art/lobby-christmas.jpg',
  wii: '/art/lobby-plaza.jpg',
  neon: '/art/lobby-neon.jpg',
};

const FAIRY_COLORS = ['#FF4D6D', '#FACC15', '#34D399', '#38BDF8', '#F97316', '#C084FC'];

export const AmbientBackdrop: React.FC<{ theme: PartyTheme; showLights?: boolean }> = ({
  theme,
  showLights = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const particles = Array.from({ length: 58 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.6 + Math.random() * 4.2,
      vx: (Math.random() - 0.5) * 0.016,
      vy: 0.012 + Math.random() * 0.024,
      alpha: 0.25 + Math.random() * 0.55,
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
        p.x = (p.x + p.vx * 0.22 + 1) % 1;
        p.y = (p.y + (theme === 'wii' ? -p.vy * 0.25 : p.vy * 0.34) + 1) % 1;
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, theme === 'wii' ? p.r * 2.4 : p.r, 0, Math.PI * 2);
        ctx.fillStyle =
          theme === 'christmas'
            ? `rgba(255, 255, 255, ${p.alpha})`
            : theme === 'wii'
            ? `rgba(255, 255, 255, ${p.alpha * 0.45})`
            : `rgba(250, 204, 21, ${p.alpha * 0.52})`;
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

  return (
    <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
      {/* Full-Bleed Pixar × Nintendo Studio World Painting */}
      <img
        src={THEME_ART[theme]}
        alt=""
        aria-hidden="true"
        className="w-full h-full object-cover scale-[1.01] transition-opacity duration-500"
      />

      {/* Balanced Cinematic Vignette so bright game UI always pops cleanly */}
      <div
        className="absolute inset-0"
        style={{
          background:
            theme === 'wii'
              ? 'linear-gradient(180deg, rgba(224,242,254,0.34) 0%, rgba(14,116,144,0.12) 55%, rgba(15,23,42,0.22) 100%)'
              : theme === 'neon'
              ? 'linear-gradient(180deg, rgba(13,6,34,0.48) 0%, rgba(13,6,34,0.26) 48%, rgba(7,4,20,0.62) 100%)'
              : 'linear-gradient(180deg, rgba(7,19,42,0.52) 0%, rgba(10,24,52,0.28) 48%, rgba(7,17,38,0.62) 100%)',
        }}
      />

      {/* 60fps Snowfall / Sunlit Motes / Party Sparkles */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Festive Twinkling Fairy Light String along top edge in Holiday Lobby */}
      {showLights && theme === 'christmas' && (
        <svg
          viewBox="0 0 1440 44"
          preserveAspectRatio="none"
          className="absolute top-0 inset-x-0 w-full h-10 opacity-95"
          aria-hidden="true"
        >
          <path
            d="M0,4 Q120,28 240,8 T480,8 T720,8 T960,8 T1200,8 T1440,6"
            fill="none"
            stroke="rgba(15,23,42,0.75)"
            strokeWidth="3"
          />
          {Array.from({ length: 24 }).map((_, i) => {
            const x = 30 + i * 60;
            const y = 14 + Math.sin((i / 4) * Math.PI) * 9;
            const col = FAIRY_COLORS[i % FAIRY_COLORS.length];
            return (
              <g key={i} className={i % 2 === 0 ? 'fairy-bulb-a' : 'fairy-bulb-b'} style={{ transformOrigin: `${x}px ${y}px` }}>
                <circle cx={x} cy={y} r="9" fill={col} opacity="0.28" />
                <circle cx={x} cy={y} r="4.5" fill={col} stroke="#FFFFFF" strokeWidth="1" />
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
};
