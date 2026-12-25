import React, { useEffect, useMemo, useRef } from 'react';
import type { GameSnapshot, PlayerProfile } from '@shared/types';
import { audioEngine } from '../audio';
import type { PlayerMetaMap } from './renderUtils';
import { renderArchery, renderBowling, renderGolf, renderHomeRun, renderTennis } from './sportsRenderers';
import { renderBumper, renderCoinRush, renderFloorLava, renderHotPotato, renderTugOfWar } from './partyRenderers';
import { renderFishing, renderMemory, renderReflex, renderRhythm, renderTrivia } from './skillRenderers';
import { renderChimney, renderCookie, renderGiftStack, renderSleigh, renderSnowball } from './holidayRenderers';
import { renderKart } from './kartRenderer';

interface GameCanvasProps {
  snapshot: GameSnapshot;
  players?: PlayerProfile[];
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  shape: 'circle' | 'star' | 'rect';
}

interface ScorePop {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

type RendererFn = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
) => void;

const RENDERERS: Record<GameSnapshot['gameId'], RendererFn> = {
  bowling: renderBowling,
  tennis: renderTennis,
  archery: renderArchery,
  golf: renderGolf,
  homerun: renderHomeRun,
  bumper: renderBumper,
  coinrush: renderCoinRush,
  hotpotato: renderHotPotato,
  floorlava: renderFloorLava,
  tugofwar: renderTugOfWar,
  fishing: renderFishing,
  rhythm: renderRhythm,
  reflex: renderReflex,
  memory: renderMemory,
  trivia: renderTrivia,
  snowball: renderSnowball,
  sleigh: renderSleigh,
  giftstack: renderGiftStack,
  chimney: renderChimney,
  cookie: renderCookie,
  kart: renderKart,
};

const PALETTE_SPARK = ['#FDE047', '#F97316', '#38BDF8', '#F43F5E', '#34D399', '#FFFFFF'];

export const GameCanvas: React.FC<GameCanvasProps> = ({ snapshot, players = [] }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const snapshotRef = useRef<GameSnapshot>(snapshot);
  const metaMap = useMemo<PlayerMetaMap>(() => {
    const out: PlayerMetaMap = {};
    for (const p of players) out[p.id] = { avatarId: p.avatarId, hatId: p.hatId };
    return out;
  }, [players]);
  const metaRef = useRef<PlayerMetaMap>(metaMap);
  metaRef.current = metaMap;

  const lastCueIdRef = useRef<number>(-1);
  const prevScoresRef = useRef<Record<string, number>>({});
  const lastSecBeepRef = useRef<number>(-1);
  const shakeRef = useRef<number>(0);
  const flashRef = useRef<{ alpha: number; color: string }>({ alpha: 0, color: '#FFFFFF' });
  const particlesRef = useRef<BurstParticle[]>([]);
  const popsRef = useRef<ScorePop[]>([]);

  useEffect(() => {
    snapshotRef.current = snapshot;

    if (snapshot.phase === 'intro') {
      const sec = Math.ceil(snapshot.introRemaining);
      if (sec > 0 && sec <= 3 && sec !== lastSecBeepRef.current) {
        lastSecBeepRef.current = sec;
        audioEngine.playSfx('tick', 0.95 + (3 - sec) * 0.12);
      }
    } else if (snapshot.phase === 'playing') {
      const sec = Math.ceil(snapshot.remaining);
      if (sec > 0 && sec <= 5 && sec !== lastSecBeepRef.current) {
        lastSecBeepRef.current = sec;
        audioEngine.playSfx('tick', 1.2 + (5 - sec) * 0.08);
      }
    }

    const cue = snapshot.soundCue;
    if (cue && cue.id !== lastCueIdRef.current) {
      lastCueIdRef.current = cue.id;
      const sfx = cue.sfx;
      const isBig = sfx === 'strike' || sfx === 'smash' || sfx === 'boom' || sfx === 'win';
      const isMedium = sfx === 'hit' || sfx === 'splash' || sfx === 'cheer';

      if (isBig) {
        shakeRef.current = Math.min(16, shakeRef.current + 12);
        flashRef.current = { alpha: 0.24, color: sfx === 'boom' ? '#F97316' : '#FEF08A' };
      } else if (isMedium) {
        shakeRef.current = Math.min(10, shakeRef.current + 5);
      }

      if (isBig || isMedium || sfx === 'coin' || sfx === 'bell') {
        const count = isBig ? 28 : 12;
        const cx = 0.2 + Math.random() * 0.6;
        const cy = 0.25 + Math.random() * 0.45;
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          const spd = (isBig ? 240 : 140) * (0.5 + Math.random() * 0.9);
          particlesRef.current.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - (isBig ? 60 : 30),
            size: isBig ? 4 + Math.random() * 6 : 3 + Math.random() * 4,
            color:
              sfx === 'splash'
                ? '#7DD3FC'
                : sfx === 'coin'
                ? '#FACC15'
                : PALETTE_SPARK[i % PALETTE_SPARK.length],
            life: 0,
            maxLife: 0.45 + Math.random() * 0.45,
            shape: isBig ? (i % 2 === 0 ? 'star' : 'rect') : 'circle',
          });
        }
        if (particlesRef.current.length > 140) {
          particlesRef.current.splice(0, particlesRef.current.length - 140);
        }
      }
    }

    const prev = prevScoresRef.current;
    const keys = Object.keys(snapshot.scores);
    keys.forEach((pid, idx) => {
      const cur = snapshot.scores[pid] ?? 0;
      const old = prev[pid] ?? 0;
      const delta = cur - old;
      if (delta >= 15 && snapshot.phase === 'playing') {
        popsRef.current.push({
          x: 0.14 + ((idx + 0.5) / Math.max(1, keys.length)) * 0.72,
          y: 0.22 + (Math.random() - 0.5) * 0.08,
          text: `+${delta}`,
          color: delta >= 80 ? '#FDE047' : '#34D399',
          life: 0.95,
        });
      }
    });
    prevScoresRef.current = { ...snapshot.scores };
  }, [snapshot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(320, Math.floor(rect.width * dpr));
      canvas.height = Math.max(240, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;

      const snap = snapshotRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;

      let sx = 0;
      let sy = 0;
      if (shakeRef.current > 0.2) {
        sx = (Math.random() - 0.5) * shakeRef.current * 1.4;
        sy = (Math.random() - 0.5) * shakeRef.current * 1.4;
        shakeRef.current *= Math.pow(0.008, dt);
      } else {
        shakeRef.current = 0;
      }

      ctx.save();
      ctx.clearRect(0, 0, w, h);
      ctx.translate(sx, sy);

      const renderer = RENDERERS[snap.gameId];
      if (renderer) {
        renderer(ctx, w, h, snap.state, snap.scores, now / 1000, metaRef.current);
      }

      const parts = particlesRef.current;
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          parts.splice(i, 1);
          continue;
        }
        const t = p.life / p.maxLife;
        const px = p.x * w + p.vx * p.life;
        const py = p.y * h + p.vy * p.life + 190 * p.life * p.life;
        ctx.save();
        ctx.globalAlpha = 1 - t;
        ctx.fillStyle = p.color;
        if (p.shape === 'rect') {
          ctx.translate(px, py);
          ctx.rotate(p.life * 8);
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        } else {
          ctx.beginPath();
          ctx.arc(px, py, p.size * (1 - t * 0.35), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      const pops = popsRef.current;
      for (let i = pops.length - 1; i >= 0; i--) {
        const pop = pops[i];
        pop.life -= dt;
        if (pop.life <= 0) {
          pops.splice(i, 1);
          continue;
        }
        const rise = (0.95 - pop.life) * 52;
        ctx.save();
        ctx.globalAlpha = Math.min(1, pop.life * 1.6);
        ctx.font = '700 26px "Fredoka", "Nunito", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(15,23,42,0.85)';
        ctx.strokeText(pop.text, pop.x * w, pop.y * h - rise);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x * w, pop.y * h - rise);
        ctx.restore();
      }

      if (flashRef.current.alpha > 0.01) {
        ctx.fillStyle = flashRef.current.color;
        ctx.globalAlpha = flashRef.current.alpha;
        ctx.fillRect(-20, -20, w + 40, h + 40);
        flashRef.current.alpha *= Math.pow(0.015, dt);
      }

      ctx.restore();
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden rounded-3xl shadow-2xl border border-white/20 bg-slate-950">
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
};
