import React, { useEffect, useMemo, useRef } from 'react';
import type { GameSnapshot, PlayerProfile } from '@shared/types';
import { audioEngine } from '../audio';
import type { PlayerMetaMap } from './renderUtils';
import { renderArchery, renderBowling, renderGolf, renderHomeRun, renderTennis } from './sportsRenderers';
import { renderBumper, renderCoinRush, renderTugOfWar } from './partyRenderers';
import { renderFishing, renderMemory, renderReflex, renderRhythm, renderTrivia } from './skillRenderers';
import { renderChimney, renderCookie, renderGiftStack, renderSleigh, renderSnowball } from './holidayRenderers';
import { renderKart } from './kartRenderer';
import { renderDeadSector } from './deadSectorRenderer';
import { renderQuackocalypse } from './quackocalypseRenderer';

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
  shape: 'circle' | 'star' | 'rect' | 'streak';
}

interface ShockRing {
  x: number;
  y: number;
  maxR: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
}

interface ScorePop {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  scale?: number;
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
  deadsector: renderDeadSector,
  quackocalypse: renderQuackocalypse,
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
  const lastImpactIdRef = useRef<number>(-1);
  const prevScoresRef = useRef<Record<string, number>>({});
  const lastSecBeepRef = useRef<number>(-1);

  // Nintendo Wii Sports "Game Feel" channels: power-scaled shake, rotational jolt, zoom punch & hit-stop freeze!
  const shakeRef = useRef<number>(0);
  const shakeRotRef = useRef<number>(0);
  const zoomPunchRef = useRef<number>(0);
  const freezeSecRef = useRef<number>(0);
  const frozenTimeRef = useRef<number>(0);
  const flashRef = useRef<{ alpha: number; color: string }>({ alpha: 0, color: '#FFFFFF' });
  const impactBurstRef = useRef<{ x: number; y: number; power: number; alpha: number; color: string } | null>(null);
  const particlesRef = useRef<BurstParticle[]>([]);
  const ringsRef = useRef<ShockRing[]>([]);
  const popsRef = useRef<ScorePop[]>([]);

  useEffect(() => {
    snapshotRef.current = snapshot;

    if (snapshot.phase === 'intro') {
      const sec = Math.ceil(snapshot.introRemaining);
      if (sec > 0 && sec <= 3 && sec !== lastSecBeepRef.current) {
        lastSecBeepRef.current = sec;
        audioEngine.playSfx('tick', 0.95 + (3 - sec) * 0.12);
      }
    } else if (snapshot.phase === 'playing' && !snapshot.paused) {
      const sec = Math.ceil(snapshot.remaining);
      if (sec > 0 && sec <= 5 && sec !== lastSecBeepRef.current) {
        lastSecBeepRef.current = sec;
        audioEngine.playSfx('tick', 1.2 + (5 - sec) * 0.08);
      }
    }

    // 1. FIRST-CLASS POWER-SCALED WII SPORTS IMPACT (exact contact point + hit-stop + shake + shockwave!)
    const imp = snapshot.impact;
    if (imp && imp.id !== lastImpactIdRef.current) {
      lastImpactIdRef.current = imp.id;
      const pwr = Math.max(0.15, Math.min(1, imp.power));
      const isMega =
        imp.kind === 'moonshot' ||
        imp.kind === 'bowl_strike' ||
        imp.kind === 'tennis_smash' ||
        imp.kind === 'explosion';
      const isHr = isMega || imp.kind === 'homerun' || imp.kind === 'headshot' || imp.kind === 'boss_hit';

      // Power-scaled multi-axis camera vibration & punch-in!
      shakeRef.current = Math.min(40, Math.max(shakeRef.current * 0.5, imp.shakePx));
      shakeRotRef.current = (Math.random() > 0.5 ? 1 : -1) * (0.004 + pwr * 0.018);
      zoomPunchRef.current = Math.max(zoomPunchRef.current, isMega ? 0.036 : isHr ? 0.024 : pwr * 0.014);

      // Authentic Nintendo hit-stop freeze frame at the exact moment of bat/racket/pin contact!
      if (imp.freezeMs > 0) {
        freezeSecRef.current = Math.max(freezeSecRef.current, imp.freezeMs / 1000);
      }

      // Bright impact screen flash scaled by swing force
      const accentColor =
        imp.kind === 'damage'
          ? '#EF4444'
          : imp.kind === 'explosion'
          ? '#F97316'
          : imp.kind === 'moonshot' ||
            imp.kind === 'homerun' ||
            imp.kind === 'bowl_strike' ||
            imp.kind === 'tennis_smash' ||
            imp.kind === 'headshot' ||
            imp.kind === 'boss_hit'
          ? '#FDE047'
          : imp.kind === 'foul'
          ? '#FB923C'
          : '#FFFFFF';
      flashRef.current = { alpha: Math.min(0.38, 0.08 + pwr * 0.28), color: accentColor };
      impactBurstRef.current = { x: imp.x, y: imp.y, power: pwr, alpha: 1, color: accentColor };

      // Concentric expanding Wii Sports shockwave rings RIGHT at the bat/racket/pin contact point!
      ringsRef.current.push({
        x: imp.x,
        y: imp.y,
        maxR: 65 + pwr * 150,
        color: '#FFFFFF',
        life: 0,
        maxLife: 0.26 + pwr * 0.16,
        lineWidth: 4 + pwr * 8,
      });
      if (pwr >= 0.5) {
        ringsRef.current.push({
          x: imp.x,
          y: imp.y,
          maxR: 110 + pwr * 210,
          color: accentColor,
          life: 0,
          maxLife: 0.36 + pwr * 0.2,
          lineWidth: 3 + pwr * 6,
        });
      }

      // Directional contact sparks bursting directly off the barrel / strings / head pin!
      const sparkCount = Math.round(12 + pwr * 38);
      for (let i = 0; i < sparkCount; i++) {
        const ang = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.35;
        const spd = (140 + pwr * 380) * (0.45 + Math.random() * 0.85);
        particlesRef.current.push({
          x: imp.x,
          y: imp.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - (50 + pwr * 90),
          size: (2.5 + pwr * 5.5) * (0.6 + Math.random() * 0.6),
          color: i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? accentColor : PALETTE_SPARK[i % PALETTE_SPARK.length],
          life: 0,
          maxLife: 0.28 + pwr * 0.42 + Math.random() * 0.22,
          shape: i % 2 === 0 ? 'streak' : isHr ? 'rect' : 'circle',
        });
      }
      if (particlesRef.current.length > 200) {
        particlesRef.current.splice(0, particlesRef.current.length - 200);
      }

      if (imp.label) {
        popsRef.current.push({
          x: imp.x,
          y: Math.max(0.18, imp.y - 0.08),
          text: imp.label,
          color: accentColor,
          life: 0.95,
          scale: 0.95 + pwr * 0.45,
        });
      }
    }

    // 2. General sound-cue juice for other party games (that don't emit GameImpactEvent)
    const cue = snapshot.soundCue;
    if (cue && cue.id !== lastCueIdRef.current) {
      lastCueIdRef.current = cue.id;
      const sfx = cue.sfx;
      const hadDirectImpact = Boolean(imp && imp.id === lastImpactIdRef.current && (snapshot.gameId === 'homerun' || snapshot.gameId === 'tennis' || snapshot.gameId === 'bowling'));
      if (!hadDirectImpact) {
        const isBig = sfx === 'strike' || sfx === 'smash' || sfx === 'boom' || sfx === 'win';
        const isMedium = sfx === 'hit' || sfx === 'splash' || sfx === 'cheer';

        if (isBig) {
          shakeRef.current = Math.min(18, Math.max(shakeRef.current, 12));
          flashRef.current = { alpha: 0.22, color: sfx === 'boom' ? '#F97316' : '#FEF08A' };
        } else if (isMedium) {
          shakeRef.current = Math.min(12, Math.max(shakeRef.current, 5));
        }

        if (isBig || isMedium || sfx === 'coin' || sfx === 'bell') {
          const count = isBig ? 26 : 10;
          const cx = 0.22 + Math.random() * 0.56;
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
          if (particlesRef.current.length > 200) {
            particlesRef.current.splice(0, particlesRef.current.length - 200);
          }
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
          scale: delta >= 80 ? 1.2 : 1.0,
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

      // Hit-stop freeze holds the moment of contact while camera vibrates hard; Pause holds frame clean!
      let renderTimeSec = now / 1000;
      if (snap.paused) {
        if (frozenTimeRef.current === 0) frozenTimeRef.current = renderTimeSec;
        renderTimeSec = frozenTimeRef.current;
      } else if (freezeSecRef.current > 0) {
        if (frozenTimeRef.current === 0) frozenTimeRef.current = renderTimeSec;
        renderTimeSec = frozenTimeRef.current;
        freezeSecRef.current = Math.max(0, freezeSecRef.current - dt);
      } else {
        frozenTimeRef.current = 0;
      }

      // Power-scaled damped camera shake + rotational jolt + subtle impact punch-zoom!
      let sx = 0;
      let sy = 0;
      let rot = 0;
      let zoom = 1;
      if (shakeRef.current > 0.25) {
        const freq = now * 0.085;
        sx = (Math.sin(freq) * 0.6 + (Math.random() - 0.5) * 0.8) * shakeRef.current;
        sy = (Math.cos(freq * 1.3) * 0.6 + (Math.random() - 0.5) * 0.8) * shakeRef.current;
        rot = Math.sin(freq * 1.1) * shakeRotRef.current;
        // During hit-stop hold full vibration; decay crisply after contact releases!
        if (freezeSecRef.current <= 0) {
          shakeRef.current *= Math.pow(0.0035, dt);
          shakeRotRef.current *= Math.pow(0.0035, dt);
        }
      } else {
        shakeRef.current = 0;
        shakeRotRef.current = 0;
      }

      if (zoomPunchRef.current > 0.001) {
        zoom = 1 + zoomPunchRef.current;
        if (freezeSecRef.current <= 0) {
          zoomPunchRef.current *= Math.pow(0.01, dt);
        }
      } else {
        zoomPunchRef.current = 0;
      }

      ctx.save();
      ctx.clearRect(0, 0, w, h);
      ctx.translate(w / 2 + sx, h / 2 + sy);
      if (rot !== 0) ctx.rotate(rot);
      if (zoom !== 1) ctx.scale(zoom, zoom);
      ctx.translate(-w / 2, -h / 2);

      const renderer = RENDERERS[snap.gameId];
      if (renderer) {
        renderer(ctx, w, h, snap.state, snap.scores, renderTimeSec, metaRef.current);
      }

      // Exact-contact Wii Sports white-gold starburst flare!
      const burst = impactBurstRef.current;
      if (burst && burst.alpha > 0.02) {
        const bx = burst.x * w;
        const by = burst.y * h;
        const spikes = 10;
        const outerR = (38 + burst.power * 75) * (1.25 - burst.alpha * 0.25);
        const innerR = outerR * 0.32;
        ctx.save();
        ctx.globalAlpha = burst.alpha;
        ctx.translate(bx, by);
        ctx.rotate(now * 0.008);
        ctx.fillStyle = burst.color;
        ctx.shadowColor = '#FFFFFF';
        ctx.shadowBlur = 24;
        ctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
          const r = i % 2 === 0 ? outerR : innerR;
          const a = (i * Math.PI) / spikes;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, innerR * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        if (freezeSecRef.current <= 0) {
          burst.alpha *= Math.pow(0.0008, dt);
        }
      } else {
        impactBurstRef.current = null;
      }

      // Expanding concentric Wii Sports contact shockwave rings!
      const rings = ringsRef.current;
      for (let i = rings.length - 1; i >= 0; i--) {
        const rg = rings[i];
        rg.life += dt;
        if (rg.life >= rg.maxLife) {
          rings.splice(i, 1);
          continue;
        }
        const u = rg.life / rg.maxLife;
        const eased = 1 - Math.pow(1 - u, 3);
        ctx.save();
        ctx.globalAlpha = (1 - u) * 0.9;
        ctx.strokeStyle = rg.color;
        ctx.shadowColor = rg.color;
        ctx.shadowBlur = 14;
        ctx.lineWidth = Math.max(1.5, rg.lineWidth * (1 - u * 0.7));
        ctx.beginPath();
        ctx.arc(rg.x * w, rg.y * h, 14 + eased * rg.maxR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Directional impact sparks & confetti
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
        ctx.strokeStyle = p.color;
        if (p.shape === 'streak') {
          ctx.lineWidth = Math.max(2, p.size * 0.6);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px - p.vx * 0.032, py - p.vy * 0.032);
          ctx.stroke();
        } else if (p.shape === 'rect') {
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
        const rise = (0.95 - pop.life) * 58;
        const sc = pop.scale ?? 1;
        ctx.save();
        ctx.globalAlpha = Math.min(1, pop.life * 1.6);
        ctx.font = `900 ${Math.round(28 * sc)}px "Fredoka", "Nunito", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(15,23,42,0.88)';
        ctx.strokeText(pop.text, pop.x * w, pop.y * h - rise);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x * w, pop.y * h - rise);
        ctx.restore();
      }

      if (flashRef.current.alpha > 0.01) {
        ctx.fillStyle = flashRef.current.color;
        ctx.globalAlpha = flashRef.current.alpha;
        ctx.fillRect(-40, -40, w + 80, h + 80);
        flashRef.current.alpha *= Math.pow(0.012, dt);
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
