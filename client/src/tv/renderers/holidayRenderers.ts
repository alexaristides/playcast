import { drawCalloutPill, drawPlayerToken, drawRoundedRect } from './renderUtils';

export function renderSnowball(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number
): void {
  // Crisp snowy meadow
  const bg = ctx.createRadialGradient(w / 2, h / 2, 50, w / 2, h / 2, w * 0.7);
  bg.addColorStop(0, '#F0F9FF');
  bg.addColorStop(1, '#BAE6FD');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const pad = 34;
  drawRoundedRect(ctx, pad, pad, w - pad * 2, h - pad * 2, 28);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 6;
  ctx.stroke();

  // Snow forts
  const forts = (state.forts as Array<{ x: number; y: number; r: number }>) || [];
  for (const ft of forts) {
    const fx = pad + ft.x * (w - pad * 2);
    const fy = pad + ft.y * (h - pad * 2);
    const fr = ft.r * Math.min(w, h);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(fx, fy, fr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Candy cane powerups
  const powerups = (state.powerups as Array<{ x: number; y: number }>) || [];
  for (const pu of powerups) {
    const px = pad + pu.x * (w - pad * 2);
    const py = pad + pu.y * (h - pad * 2) + Math.sin(time * 7) * 4;
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(px, py, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🍬', px, py);
  }

  // Flying snowballs
  const balls = (state.balls as Array<{ x: number; y: number; color: string }>) || [];
  for (const b of balls) {
    const bx = pad + b.x * (w - pad * 2);
    const by = pad + b.y * (h - pad * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(bx, by, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Fighters
  const fighters = (state.fighters as Array<Record<string, unknown>>) || [];
  for (const f of fighters) {
    const fx = pad + Number(f.x) * (w - pad * 2);
    const fy = pad + Number(f.y) * (h - pad * 2);
    const angle = Math.atan2(Number(f.aimY || 0), Number(f.aimX || 1));
    drawPlayerToken(ctx, fx, fy, 22, String(f.color), String(f.name), {
      highlight: Boolean(f.triple),
      facingAngle: angle,
      badge: Boolean(f.hitFlash) ? '❄️ HIT!' : Boolean(f.triple) ? '🍬 3x SHOT' : undefined,
    });
  }
}

export function renderSleigh(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  _time: number
): void {
  // Snowy downhill mountain piste
  ctx.fillStyle = '#E0F2FE';
  ctx.fillRect(0, 0, w, h);

  // Side pine borders
  ctx.fillStyle = '#0F766E';
  ctx.fillRect(0, 0, w * 0.09, h);
  ctx.fillRect(w * 0.91, 0, w * 0.09, h);

  // Groomed ski slope grooves
  ctx.strokeStyle = 'rgba(14, 165, 233, 0.16)';
  ctx.lineWidth = 3;
  for (let i = 1; i <= 5; i++) {
    const lx = w * (0.09 + (i / 6) * 0.82);
    ctx.beginPath();
    ctx.moveTo(lx, 0);
    ctx.lineTo(lx, h);
    ctx.stroke();
  }

  // Track objects (candy gates, trees, snowmen)
  const objects = (state.objects as Array<{ kind: string; x: number; relY: number }>) || [];
  for (const obj of objects) {
    const ox = obj.x * w;
    const oy = obj.relY * h;
    if (obj.kind === 'gate') {
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(ox - 58, oy);
      ctx.lineTo(ox - 58, oy - 36);
      ctx.moveTo(ox + 58, oy);
      ctx.lineTo(ox + 58, oy - 36);
      ctx.stroke();
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(ox - 58, oy - 34);
      ctx.lineTo(ox + 58, oy - 34);
      ctx.stroke();
    } else if (obj.kind === 'tree') {
      ctx.fillStyle = '#059669';
      ctx.beginPath();
      ctx.moveTo(ox, oy - 34);
      ctx.lineTo(ox - 24, oy + 12);
      ctx.lineTo(ox + 24, oy + 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(ox, oy - 34);
      ctx.lineTo(ox - 10, oy - 16);
      ctx.lineTo(ox + 10, oy - 16);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox, oy, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ox, oy - 18, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Racers
  const racers = (state.racers as Array<Record<string, unknown>>) || [];
  for (const r of racers) {
    const rx = Number(r.x) * w;
    const ry = Number(r.relY) * h;
    const color = String(r.color);

    // Sleigh runners
    drawRoundedRect(ctx, rx - 18, ry - 26, 36, 48, 12);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = Boolean(r.turbo) ? '#FDE047' : '#FFFFFF';
    ctx.lineWidth = Boolean(r.turbo) ? 5 : 2.5;
    ctx.stroke();

    drawPlayerToken(ctx, rx, ry, 19, color, String(r.name), {
      highlight: Boolean(r.turbo),
      badge: r.finishedRank ? `#${r.finishedRank} 🏁` : Boolean(r.turbo) ? '🔥 TURBO' : `${r.pct}%`,
    });
  }

  // Mini progress track along right edge
  drawRoundedRect(ctx, w - 58, 42, 34, h - 84, 17);
  ctx.fillStyle = 'rgba(15,23,42,0.75)';
  ctx.fill();
  for (const r of racers) {
    const pct = Number(r.pct || 0) / 100;
    const my = h - 58 - pct * (h - 116);
    ctx.fillStyle = String(r.color);
    ctx.beginPath();
    ctx.arc(w - 41, my, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export function renderGiftStack(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  scores: Record<string, number>,
  _time: number
): void {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0F172A');
  bg.addColorStop(1, '#1E1B4B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const towers = (state.towers as Array<Record<string, unknown>>) || [];
  const n = Math.max(1, towers.length);
  const padX = 20;
  const gap = n > 5 ? 10 : 16;
  const colW = (w - padX * 2 - gap * (n - 1)) / n;
  const baseY = h - 68;
  const boxH = 38;

  towers.forEach((t, idx) => {
    const pid = String(t.playerId);
    const color = String(t.color);
    const sx = padX + idx * (colW + gap);
    const cx = sx + colW / 2;

    // Column backdrop
    drawRoundedRect(ctx, sx, 26, colW, h - 46, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = `${color}66`;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Nameplate & score at bottom
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${n > 6 ? 12 : 14}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(String(t.name).slice(0, 10), cx, h - 42);
    ctx.fillStyle = '#FACC15';
    ctx.font = `700 ${n > 6 ? 12 : 14}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(`H:${t.height} · ${scores[pid] ?? 0} pts`, cx, h - 25);

    // Stacked gifts
    const stack = (t.stack as Array<{ x: number; width: number; perfect: boolean; ribbonColor: string }>) || [];
    stack.forEach((box, bIdx) => {
      const bw = box.width * (colW * 0.84);
      const bx = cx + box.x * (colW * 0.42) - bw / 2;
      const by = baseY - (bIdx + 1) * boxH;

      drawRoundedRect(ctx, bx, by, bw, boxH - 3, 6);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = box.perfect ? '#FDE047' : '#FFFFFF';
      ctx.lineWidth = box.perfect ? 3 : 1.5;
      ctx.stroke();

      // Ribbon cross
      ctx.fillStyle = box.ribbonColor;
      ctx.fillRect(bx + bw / 2 - 4, by, 8, boxH - 3);
      ctx.fillRect(bx, by + (boxH - 3) / 2 - 3, bw, 6);
    });

    // Swaying workshop crane box at top
    const craneX = cx + Number(t.craneX || 0) * (colW * 0.42);
    const curW = Number(t.currentWidth || 0.5) * (colW * 0.84);
    const craneY = 74;

    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(craneX, 26);
    ctx.lineTo(craneX, craneY);
    ctx.stroke();

    drawRoundedRect(ctx, craneX - curW / 2, craneY, curW, boxH - 3, 6);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 3;
    ctx.stroke();

    if (t.lastCallout) {
      drawCalloutPill(ctx, cx, 136, String(t.lastCallout), '#FACC15', '#0F172A');
    }
  });
}

export function renderChimney(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number
): void {
  // Starry Christmas Eve night sky
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#090D1F');
  sky.addColorStop(0.7, '#1E293B');
  sky.addColorStop(1, '#334155');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Moon & twinkling stars
  ctx.fillStyle = '#FEF08A';
  ctx.beginPath();
  ctx.arc(w * 0.88, 72, 34, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 24; i++) {
    const sx = (i * 97) % w;
    const sy = 24 + ((i * 53) % (h * 0.45));
    ctx.fillStyle = `rgba(255,255,255,${0.35 + Math.sin(time * 3 + i) * 0.3})`;
    ctx.fillRect(sx, sy, 3, 3);
  }

  // Snowy rooftops & scrolling chimneys
  const chimneys = (state.chimneys as Array<{ x: number; kind: string; delivered: boolean }>) || [];
  for (const c of chimneys) {
    const cx = c.x * w;
    const roofY = h * 0.78;

    // Cozy cottage silhouette
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(cx - 58, roofY + 24, 116, h - roofY);
    ctx.fillStyle = c.kind === 'golden' ? '#B45309' : '#334155';
    ctx.beginPath();
    ctx.moveTo(cx - 68, roofY + 26);
    ctx.lineTo(cx, roofY - 12);
    ctx.lineTo(cx + 68, roofY + 26);
    ctx.closePath();
    ctx.fill();

    // Chimney shaft
    const isGold = c.kind === 'golden';
    const isSmoky = c.kind === 'smoky';
    drawRoundedRect(ctx, cx - 26, roofY - 38, 52, 54, 6);
    ctx.fillStyle = isGold ? '#FACC15' : isSmoky ? '#475569' : '#B91C1C';
    ctx.fill();
    ctx.strokeStyle = isGold ? '#FEF08A' : '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Warm glow or grinch smoke
    if (isSmoky) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.beginPath();
      ctx.arc(cx, roofY - 56 - Math.sin(time * 4) * 6, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 12px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SMOKE!', cx, roofY - 52);
    } else if (isGold) {
      drawCalloutPill(ctx, cx, roofY - 58, '⭐ 3x GOLD', '#FACC15', '#0F172A');
    } else if (c.delivered) {
      drawCalloutPill(ctx, cx, roofY - 54, '🎁 DONE!', '#10B981', '#FFFFFF');
    }
  }

  // Falling gifts
  const gifts = (state.gifts as Array<{ x: number; y: number; color: string }>) || [];
  for (const g of gifts) {
    const gx = g.x * w;
    const gy = g.y * h;
    drawRoundedRect(ctx, gx - 12, gy - 12, 24, 24, 5);
    ctx.fillStyle = g.color;
    ctx.fill();
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(gx - 3, gy - 12, 6, 24);
    ctx.fillRect(gx - 12, gy - 3, 24, 6);
  }

  // Pilots in mini sleighs
  const pilots = (state.pilots as Array<Record<string, unknown>>) || [];
  for (const p of pilots) {
    const px = Number(p.x) * w;
    const py = Number(p.y) * h;
    drawPlayerToken(ctx, px, py, 21, String(p.color), String(p.name), {
      badge: `🎁 ${p.deliveries}`,
    });
  }
}

export function renderCookie(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  scores: Record<string, number>,
  _time: number
): void {
  // Warm gingerbread bakery counter
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#451A03');
  bg.addColorStop(1, '#78350F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const shapes = (state.shapes as Array<{ label: string; emoji: string }>) || [];
  const frostings = (state.frostings as Array<{ label: string; color: string }>) || [];
  const toppings = (state.toppings as Array<{ label: string; emoji: string }>) || [];
  const chefs = (state.chefs as Array<Record<string, unknown>>) || [];

  const cols = chefs.length <= 4 ? Math.max(2, chefs.length) : 4;
  const rows = chefs.length <= 4 ? 1 : 2;
  const padX = 28;
  const padY = 28;
  const gap = 18;
  const cardW = (w - padX * 2 - gap * (cols - 1)) / cols;
  const cardH = (h - padY * 2 - gap * (rows - 1)) / rows;

  chefs.forEach((c, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = padX + col * (cardW + gap);
    const y = padY + row * (cardH + gap);
    const color = String(c.color);
    const pid = String(c.playerId);
    const order = c.order as { shape: number; frosting: number; topping: number };

    // Bakery station card
    drawRoundedRect(ctx, x, y, cardW, cardH, 22);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Header
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 18px "Outfit", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(c.name).slice(0, 12), x + 18, y + 32);
    ctx.fillStyle = '#FACC15';
    ctx.textAlign = 'right';
    ctx.fillText(`${scores[pid] ?? 0} pts`, x + cardW - 18, y + 32);

    // Order ticket
    const sh = shapes[order?.shape ?? 0];
    const fr = frostings[order?.frosting ?? 0];
    const tp = toppings[order?.topping ?? 0];

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FDE68A';
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('TARGET COOKIE ORDER', x + cardW / 2, y + 60);

    // Visual cookie preview
    const cx = x + cardW / 2;
    const cy = y + cardH * 0.48;
    ctx.fillStyle = '#C68642';
    ctx.strokeStyle = fr?.color || '#FFFFFF';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(48, cardH * 0.2), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = '34px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(sh?.emoji || '🍪', cx - 12, cy);
    ctx.font = '24px sans-serif';
    ctx.fillText(tp?.emoji || '✨', cx + 22, cy - 12);

    // 3 step checklist pills
    const steps = [
      { label: sh?.label || 'Shape', ok: c.selShape === order?.shape },
      { label: fr?.label || 'Icing', ok: c.selFrosting === order?.frosting },
      { label: tp?.label || 'Top', ok: c.selTopping === order?.topping },
    ];
    const pillW = (cardW - 40) / 3;
    steps.forEach((st, si) => {
      const px = x + 14 + si * (pillW + 6);
      const py = y + cardH - 52;
      drawRoundedRect(ctx, px, py, pillW, 34, 10);
      ctx.fillStyle = st.ok ? '#10B981' : 'rgba(255,255,255,0.12)';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(st.ok ? `✓ ${st.label}` : st.label, px + pillW / 2, py + 17);
    });

    if (c.lastCallout) {
      drawCalloutPill(ctx, cx, y + cardH * 0.72, String(c.lastCallout), '#FACC15', '#0F172A');
    }
  });
}
