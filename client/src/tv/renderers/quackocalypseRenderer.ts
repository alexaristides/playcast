import { drawCalloutPill, drawPlayerToken, drawRoundedRect, type PlayerMetaMap } from './renderUtils';

interface QuackPlayerSnap {
  playerId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  aimX: number;
  aimY: number;
  hp: number;
  maxHp: number;
  downed: boolean;
  dashing: boolean;
  honkWave: number;
  weapon: string;
  orbitDucks: number;
  discoAura: boolean;
  kills: number;
  combo: number;
  lastCallout: string;
}

interface QuackEnemySnap {
  id: number;
  kind: 'roomba' | 'flamingo' | 'baguette_golem' | 'pigeon' | 'toaster_boss';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  hitFlash: number;
  phase: number;
  mutated?: boolean;
}

interface QuackBulletSnap {
  id: number;
  kind: string;
  fromEnemy: boolean;
  x: number;
  y: number;
  radius: number;
  color: string;
}

export function renderQuackocalypse(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  const players = (state.players as QuackPlayerSnap[]) || [];
  const enemies = (state.enemies as QuackEnemySnap[]) || [];
  const bullets = (state.bullets as QuackBulletSnap[]) || [];
  const pizzas = (state.pizzas as Array<{ id: number; x: number; y: number }>) || [];
  const boss = state.boss as { name: string; hp: number; maxHp: number; phase: number } | null;
  const bannerText = String(state.bannerText || '');
  const bannerSub = String(state.bannerSub || '');

  // Neon 3AM Cursed Supermarket checkered linoleum floor!
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
  bg.addColorStop(0, '#241447');
  bg.addColorStop(0.6, '#140B2D');
  bg.addColorStop(1, '#090418');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Checkered supermarket tiles + neon aisle lines
  const tile = Math.max(36, Math.round(Math.min(w, h) * 0.07));
  ctx.save();
  for (let gx = 0; gx < w; gx += tile) {
    for (let gy = 0; gy < h; gy += tile) {
      if ((Math.floor(gx / tile) + Math.floor(gy / tile)) % 2 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
        ctx.fillRect(gx, gy, tile, tile);
      }
    }
  }

  // Wacky supermarket aisle lane markers
  ctx.strokeStyle = 'rgba(232, 121, 249, 0.16)';
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 14]);
  ctx.strokeRect(w * 0.05, h * 0.07, w * 0.9, h * 0.86);
  ctx.setLineDash([]);

  // Floating neon aisle signs along top edge
  ctx.font = '900 12px "Fredoka", sans-serif';
  ctx.textAlign = 'center';
  const aisles = ['AISLE 1: CHEESE', 'AISLE 4: BAGUETTES', 'AISLE 9: CURSED ROOMBAS', 'CHECKOUT'];
  aisles.forEach((txt, i) => {
    const ax = w * (0.16 + i * 0.225);
    drawRoundedRect(ctx, ax - 76, 10, 152, 24, 12);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fill();
    ctx.strokeStyle = i % 2 === 0 ? '#FACC15' : '#EC4899';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = i % 2 === 0 ? '#FEF08A' : '#FBCFE8';
    ctx.fillText(txt, ax, 26);
  });
  ctx.restore();

  const mapX = (nx: number) => ((nx + 1) * 0.5) * (w * 0.9) + w * 0.05;
  const mapY = (ny: number) => ((ny + 1) * 0.5) * (h * 0.84) + h * 0.08;
  const unit = Math.min(w, h) * 0.45;

  // Healing Pepperoni Pizza Slices
  for (const pz of pizzas) {
    const px = mapX(pz.x);
    const py = mapY(pz.y);
    const bob = Math.sin(time * 7 + pz.id) * 4;
    ctx.save();
    ctx.translate(px, py + bob);
    ctx.shadowColor = '#FACC15';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(13, 12);
    ctx.lineTo(-13, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#B45309';
    ctx.fillRect(-13, 9, 26, 4);
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(-3, 2, 3, 0, Math.PI * 2);
    ctx.arc(4, 4, 2.8, 0, Math.PI * 2);
    ctx.arc(0, -5, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Wacky Enemies
  for (const e of enemies) {
    const ex = mapX(e.x);
    const ey = mapY(e.y);
    const r = e.radius * unit;
    const flash = e.hitFlash > 0.35;

    ctx.save();
    ctx.translate(ex, ey);

    if (e.mutated && e.kind !== 'toaster_boss') {
      ctx.strokeStyle = 'rgba(217, 70, 239, 0.7)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (e.kind === 'roomba') {
      // Rogue Disco Roomba with angry eyebrows & glowing LED rim!
      ctx.fillStyle = flash ? '#FFFFFF' : '#1E293B';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = Math.sin(time * 12 + e.id) > 0 ? '#22D3EE' : '#EC4899';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'flamingo') {
      // Neon Laser Flamingo!
      ctx.fillStyle = flash ? '#FFFFFF' : '#EC4899';
      ctx.beginPath();
      ctx.ellipse(0, 4, r * 0.88, r * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(r * 0.25, -r * 0.55, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      // Laser sunglasses
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(r * 0.05, -r * 0.7, r * 0.55, r * 0.22);
      ctx.fillStyle = '#22D3EE';
      ctx.fillRect(r * 0.12, -r * 0.64, r * 0.4, r * 0.1);
    } else if (e.kind === 'baguette_golem') {
      // Giant Angry French Baguette Golem!
      ctx.rotate(Math.sin(time * 5 + e.id) * 0.15);
      drawRoundedRect(ctx, -r * 0.7, -r * 1.1, r * 1.4, r * 2.2, r * 0.55);
      ctx.fillStyle = flash ? '#FFFFFF' : '#D97706';
      ctx.fill();
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 3;
      ctx.stroke();
      // Crust slashes & angry eyes
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-r * 0.35, -r * 0.55);
      ctx.lineTo(r * 0.35, -r * 0.35);
      ctx.moveTo(-r * 0.35, r * 0.15);
      ctx.lineTo(r * 0.35, r * 0.35);
      ctx.stroke();
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(-r * 0.22, -r * 0.12, 4.5, 0, Math.PI * 2);
      ctx.arc(r * 0.22, -r * 0.12, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'pigeon') {
      // Swooping Mega Pigeon!
      const wingFlap = Math.sin(time * 18 + e.id) * r * 0.45;
      ctx.fillStyle = flash ? '#FFFFFF' : '#94A3B8';
      ctx.beginPath();
      ctx.ellipse(-r * 0.75, wingFlap * 0.4, r * 0.65, r * 0.32, -0.3, 0, Math.PI * 2);
      ctx.ellipse(r * 0.75, -wingFlap * 0.4, r * 0.65, r * 0.32, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#10B981';
      ctx.fillRect(-r * 0.45, -r * 0.25, r * 0.9, r * 0.25);
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(-5, -4, 3, 0, Math.PI * 2);
      ctx.arc(5, -4, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // BOSS: THE MEGA-TOASTER 9000!
      const shake = e.phase === 2 ? Math.sin(time * 36) * 4 : 0;
      ctx.translate(shake, 0);
      drawRoundedRect(ctx, -r, -r * 0.78, r * 2, r * 1.56, 18);
      const tg = ctx.createLinearGradient(-r, -r, r, r);
      tg.addColorStop(0, flash ? '#FFFFFF' : '#E2E8F0');
      tg.addColorStop(0.5, flash ? '#FFFFFF' : '#94A3B8');
      tg.addColorStop(1, flash ? '#FFFFFF' : '#334155');
      ctx.fillStyle = tg;
      ctx.fill();
      ctx.strokeStyle = e.phase === 2 ? '#FF1E42' : '#FACC15';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Glowing toast slots on top!
      ctx.fillStyle = '#F97316';
      ctx.fillRect(-r * 0.65, -r * 0.62, r * 1.3, r * 0.16);
      ctx.fillRect(-r * 0.65, -r * 0.38, r * 1.3, r * 0.16);

      // Evil LED Toaster Eyes + Dial
      ctx.fillStyle = e.phase === 2 ? '#FF1E42' : '#EF4444';
      ctx.shadowColor = '#EF4444';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(-r * 0.36, r * 0.14, r * 0.16, 0, Math.PI * 2);
      ctx.arc(r * 0.36, r * 0.14, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#0F172A';
      ctx.font = '900 11px "Titan One", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('9000', 0, r * 0.56);
    }

    // Mini HP bar
    if (e.kind !== 'toaster_boss' && e.hp < e.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(-r, -r - 10, r * 2, 5);
      ctx.fillStyle = '#F43F5E';
      ctx.fillRect(-r, -r - 10, r * 2 * Math.max(0, e.hp / e.maxHp), 5);
    }

    ctx.restore();
  }

  // Bullets (Baguettes, Rubber Chickens, Cheese, Disco Lasers, Flaming Pop-Tarts!)
  for (const b of bullets) {
    const bx = mapX(b.x);
    const by = mapY(b.y);
    const br = Math.max(5, b.radius * unit);
    ctx.save();
    ctx.translate(bx, by);
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 12;
    if (b.kind === 'poptart') {
      ctx.rotate(time * 8 + b.id);
      drawRoundedRect(ctx, -br, -br * 0.72, br * 2, br * 1.44, 4);
      ctx.fillStyle = '#FDE68A';
      ctx.fill();
      ctx.fillStyle = '#EC4899';
      ctx.fillRect(-br * 0.7, -br * 0.45, br * 1.4, br * 0.9);
      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (b.kind === 'baguette') {
      ctx.rotate(time * 14 + b.id);
      drawRoundedRect(ctx, -br * 1.35, -br * 0.45, br * 2.7, br * 0.9, 5);
      ctx.fillStyle = '#F59E0B';
      ctx.fill();
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(0, 0, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, br * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Players (Mutant Laser Ducks in Shopping Carts + Orbiting Ducks + Disco Aura + Mega-Honk!)
  for (const p of players) {
    const px = mapX(p.x);
    const py = mapY(p.y);
    const pr = 22;

    ctx.save();
    // Disco Fever Aura
    if (p.discoAura && !p.downed) {
      const auraR = 0.28 * unit;
      const hue = (time * 180) % 360;
      ctx.strokeStyle = `hsla(${hue}, 95%, 65%, 0.65)`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(px, py, auraR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Mega-Honk Shockwave Ring!
    if (p.honkWave > 0) {
      const u = 1 - p.honkWave / 0.4;
      ctx.strokeStyle = '#22D3EE';
      ctx.lineWidth = 6 * (1 - u);
      ctx.beginPath();
      ctx.arc(px, py, (0.08 + u * 0.38) * unit, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Orbiting Rubber Ducks!
    if (p.orbitDucks > 0 && !p.downed) {
      for (let k = 0; k < p.orbitDucks; k++) {
        const ang = time * 4.5 + (Math.PI * 2 * k) / p.orbitDucks;
        const ox = px + Math.cos(ang) * (0.16 * unit);
        const oy = py + Math.sin(ang) * (0.16 * unit);
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(ox, oy, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F97316';
        ctx.beginPath();
        ctx.moveTo(ox + 6, oy - 2);
        ctx.lineTo(ox + 13, oy);
        ctx.lineTo(ox + 6, oy + 3);
        ctx.fill();
      }
    }

    // Player Avatar + Aim Arrow
    const aimAng = Math.atan2(p.aimY, p.aimX);
    drawPlayerToken(ctx, px, py, p.dashing ? pr * 1.18 : pr, p.color, p.name, {
      playerId: p.playerId,
      meta,
      highlight: p.dashing,
      dim: p.downed,
      facingAngle: p.downed ? undefined : aimAng,
      badge: p.downed ? 'REVIVE!' : `${scores[p.playerId] ?? 0}`,
    });

    // Overhead HP Bar
    const bw = 48;
    const hpPct = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
    ctx.fillStyle = 'rgba(15,23,42,0.85)';
    ctx.fillRect(px - bw / 2, py - pr - 14, bw, 6);
    ctx.fillStyle = p.downed ? '#94A3B8' : hpPct > 0.5 ? '#34D399' : '#F43F5E';
    ctx.fillRect(px - bw / 2, py - pr - 14, bw * hpPct, 6);

    if (p.lastCallout) {
      drawCalloutPill(ctx, px, py - pr - 32, p.lastCallout, '#FACC15', '#0F172A');
    }
    ctx.restore();
  }

  // Boss HP Bar (MEGA-TOASTER 9000)
  if (boss) {
    const bw = Math.min(460, w * 0.56);
    const bx = (w - bw) / 2;
    const by = 42;
    ctx.save();
    drawRoundedRect(ctx, bx - 10, by, bw + 20, 46, 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fill();
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#FEF08A';
    ctx.font = '900 13px "Titan One", "Fredoka", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${boss.name}${boss.phase === 2 ? ' · EXTRA CRISPY!!' : ''}`, w / 2, by + 16);
    const pct = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));
    drawRoundedRect(ctx, bx, by + 25, bw, 13, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fill();
    drawRoundedRect(ctx, bx, by + 25, bw * pct, 13, 6);
    ctx.fillStyle = '#F97316';
    ctx.fill();
    ctx.restore();
  }

  if (bannerText) {
    ctx.save();
    const cy = h * 0.45;
    ctx.fillStyle = 'rgba(9, 4, 24, 0.76)';
    ctx.fillRect(0, cy - 48, w, 96);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(0, cy - 48, w, 4);
    ctx.fillRect(0, cy + 44, w, 4);
    ctx.font = `900 ${Math.min(50, Math.round(w * 0.05))}px "Titan One", "Fredoka", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 7;
    ctx.strokeText(bannerText, w / 2, cy - 8);
    ctx.fillText(bannerText, w / 2, cy - 8);
    if (bannerSub) {
      ctx.font = `900 ${Math.min(19, Math.round(w * 0.019))}px "Fredoka", sans-serif`;
      ctx.fillStyle = '#FBCFE8';
      ctx.fillText(bannerSub, w / 2, cy + 26);
    }
    ctx.restore();
  }
}
