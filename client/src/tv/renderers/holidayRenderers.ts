import {
  drawCalloutPill,
  drawLayeredPine,
  drawPlayerToken,
  drawRoundedRect,
  drawSculptedSnowman,
  drawWrappedGift,
  type PlayerMetaMap,
} from './renderUtils';

export function renderSnowball(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  // Sunlit winter meadow courtyard
  const bg = ctx.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, w * 0.72);
  bg.addColorStop(0, '#FFFFFF');
  bg.addColorStop(0.65, '#E0F2FE');
  bg.addColorStop(1, '#93C5FD');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const pad = 38;
  drawRoundedRect(ctx, pad, pad, w - pad * 2, h - pad * 2, 28);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 7;
  ctx.stroke();

  // Corner pine accents outside fence
  drawLayeredPine(ctx, 26, 48, 0.8);
  drawLayeredPine(ctx, w - 26, 48, 0.8);
  drawLayeredPine(ctx, 26, h - 32, 0.8);
  drawLayeredPine(ctx, w - 26, h - 32, 0.8);

  // Carved snow-brick igloo forts with shadows
  const forts = (state.forts as Array<{ x: number; y: number; r: number }>) || [];
  for (const ft of forts) {
    const fx = pad + ft.x * (w - pad * 2);
    const fy = pad + ft.y * (h - pad * 2);
    const fr = ft.r * Math.min(w, h);

    ctx.fillStyle = 'rgba(14, 116, 144, 0.18)';
    ctx.beginPath();
    ctx.ellipse(fx + 4, fy + 8, fr * 1.05, fr * 0.96, 0, 0, Math.PI * 2);
    ctx.fill();

    const fg = ctx.createRadialGradient(fx - fr * 0.3, fy - fr * 0.3, 4, fx, fy, fr);
    fg.addColorStop(0, '#FFFFFF');
    fg.addColorStop(0.7, '#E0F2FE');
    fg.addColorStop(1, '#7DD3FC');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(fx, fy, fr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Inner snow-brick arch rings
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(fx, fy, fr * 0.58, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Peppermint Candy Cane triple-shot powerups (vector art!)
  const powerups = (state.powerups as Array<{ x: number; y: number }>) || [];
  for (const pu of powerups) {
    const px = pad + pu.x * (w - pad * 2);
    const py = pad + pu.y * (h - pad * 2) + Math.sin(time * 7) * 4;
    ctx.save();
    ctx.shadowColor = '#FACC15';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(px, py, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(px, py - 5, 6, Math.PI, 0);
    ctx.lineTo(px + 6, py + 10);
    ctx.stroke();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.restore();
  }

  // Flying snowballs with ice-blue trails
  const balls = (state.balls as Array<{ x: number; y: number; color: string }>) || [];
  for (const b of balls) {
    const bx = pad + b.x * (w - pad * 2);
    const by = pad + b.y * (h - pad * 2);
    ctx.fillStyle = 'rgba(15,23,42,0.16)';
    ctx.beginPath();
    ctx.arc(bx, by + 6, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(bx, by, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const fighters = (state.fighters as Array<Record<string, unknown>>) || [];
  for (const f of fighters) {
    const fx = pad + Number(f.x) * (w - pad * 2);
    const fy = pad + Number(f.y) * (h - pad * 2);
    const angle = Math.atan2(Number(f.aimY || 0), Number(f.aimX || 1));
    drawPlayerToken(ctx, fx, fy, 23, String(f.color), String(f.name), {
      playerId: String(f.playerId),
      meta,
      highlight: Boolean(f.triple),
      facingAngle: angle,
      badge: Boolean(f.hitFlash) ? 'HIT!' : Boolean(f.triple) ? '3x SHOT!' : undefined,
    });
  }
}

export function renderSleigh(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  // Groomed snowy alpine downhill piste
  const piste = ctx.createLinearGradient(0, 0, 0, h);
  piste.addColorStop(0, '#F0F9FF');
  piste.addColorStop(1, '#DBEAFE');
  ctx.fillStyle = piste;
  ctx.fillRect(0, 0, w, h);

  // Deep alpine evergreen forest edges on left & right
  ctx.fillStyle = '#064E3B';
  ctx.fillRect(0, 0, w * 0.095, h);
  ctx.fillRect(w * 0.905, 0, w * 0.095, h);

  // Scrolling scenic border pines
  const scroll = (Number(state.camDist || 0) * 4) % 95;
  for (let py = -40 + scroll; py < h + 60; py += 95) {
    drawLayeredPine(ctx, w * 0.048, py, 0.85);
    drawLayeredPine(ctx, w * 0.952, py + 40, 0.85);
  }

  // Groomed corduroy ski tracks
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
  ctx.lineWidth = 3;
  for (let i = 1; i <= 5; i++) {
    const lx = w * (0.095 + (i / 6) * 0.81);
    ctx.beginPath();
    ctx.moveTo(lx, 0);
    ctx.lineTo(lx, h);
    ctx.stroke();
  }

  const objects = (state.objects as Array<{ kind: string; x: number; relY: number }>) || [];
  for (const obj of objects) {
    const ox = obj.x * w;
    const oy = obj.relY * h;
    if (obj.kind === 'gate') {
      // Striped peppermint Candy Cane boost gate + glowing gold chevron!
      ctx.save();
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ox - 62, oy + 4);
      ctx.lineTo(ox - 62, oy - 38);
      ctx.moveTo(ox + 62, oy + 4);
      ctx.lineTo(ox + 62, oy - 38);
      ctx.stroke();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.setLineDash([7, 7]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Overhead boost banner
      drawRoundedRect(ctx, ox - 64, oy - 48, 128, 16, 8);
      ctx.fillStyle = '#FACC15';
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.font = '900 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BOOST GATE', ox, oy - 36.5);
      ctx.restore();
    } else if (obj.kind === 'tree') {
      drawLayeredPine(ctx, ox, oy, 1.05);
    } else {
      drawSculptedSnowman(ctx, ox, oy, 1.0);
    }
  }

  const racers = (state.racers as Array<Record<string, unknown>>) || [];
  for (const r of racers) {
    const rx = Number(r.x) * w;
    const ry = Number(r.relY) * h;
    const color = String(r.color);
    const isTurbo = Boolean(r.turbo);

    // Golden turbo rocket flames behind sleigh!
    if (isTurbo) {
      const fl = 28 + Math.sin(time * 40) * 10;
      const fg = ctx.createLinearGradient(rx, ry + 20, rx, ry + 20 + fl);
      fg.addColorStop(0, '#FEF08A');
      fg.addColorStop(0.5, '#F97316');
      fg.addColorStop(1, 'rgba(239,68,68,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(rx - 14, ry + 20);
      ctx.lineTo(rx + 14, ry + 20);
      ctx.lineTo(rx, ry + 24 + fl);
      ctx.closePath();
      ctx.fill();
    }

    // Polished golden sleigh runners & hull
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(rx - 20, ry - 26);
    ctx.lineTo(rx - 20, ry + 24);
    ctx.moveTo(rx + 20, ry - 26);
    ctx.lineTo(rx + 20, ry + 24);
    ctx.stroke();

    drawRoundedRect(ctx, rx - 18, ry - 24, 36, 46, 14);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = isTurbo ? '#FEF08A' : '#FFFFFF';
    ctx.lineWidth = isTurbo ? 4 : 2.5;
    ctx.stroke();

    drawPlayerToken(ctx, rx, ry, 19, color, String(r.name), {
      playerId: String(r.playerId),
      meta,
      highlight: isTurbo,
      badge: r.finishedRank ? `#${r.finishedRank}` : isTurbo ? 'TURBO!' : `${r.pct}%`,
    });
  }

  // Sleek vertical finish progress gauge on right
  drawRoundedRect(ctx, w - 58, 38, 36, h - 76, 18);
  ctx.fillStyle = 'rgba(15,23,42,0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const r of racers) {
    const pct = Number(r.pct || 0) / 100;
    const my = h - 58 - pct * (h - 116);
    ctx.fillStyle = String(r.color);
    ctx.beginPath();
    ctx.arc(w - 40, my, 8.5, 0, Math.PI * 2);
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
  _time: number,
  _meta: PlayerMetaMap
): void {
  // Cozy Santa's Workshop bay backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0B1224');
  bg.addColorStop(0.5, '#1E1B4B');
  bg.addColorStop(1, '#0F172A');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Overhead steel gantry beam
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 14, w, 16);
  ctx.fillStyle = '#FACC15';
  for (let gx = 0; gx < w; gx += 42) {
    ctx.fillRect(gx, 14, 18, 5);
  }

  const towers = (state.towers as Array<Record<string, unknown>>) || [];
  const n = Math.max(1, towers.length);
  const padX = 20;
  const gap = n > 5 ? 10 : 16;
  const colW = (w - padX * 2 - gap * (n - 1)) / n;
  const baseY = h - 70;
  const boxH = 38;

  towers.forEach((t, idx) => {
    const pid = String(t.playerId);
    const color = String(t.color);
    const sx = padX + idx * (colW + gap);
    const cx = sx + colW / 2;

    drawRoundedRect(ctx, sx, 34, colW, h - 50, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fill();
    ctx.strokeStyle = `${color}77`;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Pedestal base
    drawRoundedRect(ctx, sx + 8, baseY + 2, colW - 16, 10, 5);
    ctx.fillStyle = '#475569';
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${n > 6 ? 12 : 14}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(String(t.name).slice(0, 10), cx, h - 42);
    ctx.fillStyle = '#FACC15';
    ctx.font = `800 ${n > 6 ? 11.5 : 13.5}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(`H:${t.height} · ${scores[pid] ?? 0} pts`, cx, h - 24);

    const stack = (t.stack as Array<{ x: number; width: number; perfect: boolean; ribbonColor: string }>) || [];
    stack.forEach((box, bIdx) => {
      const bw = box.width * (colW * 0.84);
      const bx = cx + box.x * (colW * 0.42) - bw / 2;
      const by = baseY - (bIdx + 1) * boxH;
      drawWrappedGift(ctx, bx, by, bw, boxH - 3, color, box.ribbonColor, box.perfect);
    });

    // Swaying steel crane hook & suspended gift
    const craneX = cx + Number(t.craneX || 0) * (colW * 0.42);
    const curW = Number(t.currentWidth || 0.5) * (colW * 0.84);
    const craneY = 74;

    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(craneX, 28);
    ctx.lineTo(craneX, craneY);
    ctx.stroke();
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.arc(craneX, craneY, 5, 0, Math.PI * 2);
    ctx.fill();

    drawWrappedGift(ctx, craneX - curW / 2, craneY + 2, curW, boxH - 3, color, '#FDE047', true);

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
  time: number,
  meta: PlayerMetaMap
): void {
  // Starry Northern Lights Christmas Eve sky
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#050816');
  sky.addColorStop(0.55, '#0F1D3A');
  sky.addColorStop(1, '#1E293B');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Shimmering Aurora Borealis ribbons!
  const aurora = ctx.createLinearGradient(0, h * 0.1, w, h * 0.35);
  aurora.addColorStop(0, 'rgba(16, 185, 129, 0.12)');
  aurora.addColorStop(0.5, 'rgba(56, 189, 248, 0.16)');
  aurora.addColorStop(1, 'rgba(168, 85, 247, 0.14)');
  ctx.fillStyle = aurora;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.18);
  ctx.bezierCurveTo(w * 0.3, h * 0.06 + Math.sin(time) * 20, w * 0.7, h * 0.3 + Math.cos(time) * 20, w, h * 0.14);
  ctx.lineTo(w, h * 0.38);
  ctx.bezierCurveTo(w * 0.65, h * 0.44, w * 0.3, h * 0.22, 0, h * 0.35);
  ctx.closePath();
  ctx.fill();

  // Glowing harvest moon
  const moonG = ctx.createRadialGradient(w * 0.88, 74, 10, w * 0.88, 74, 65);
  moonG.addColorStop(0, '#FEF9C3');
  moonG.addColorStop(0.45, 'rgba(254,240,138,0.5)');
  moonG.addColorStop(1, 'rgba(254,240,138,0)');
  ctx.fillStyle = moonG;
  ctx.beginPath();
  ctx.arc(w * 0.88, 74, 65, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FEF08A';
  ctx.beginPath();
  ctx.arc(w * 0.88, 74, 30, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 32; i++) {
    const sx = (i * 97) % w;
    const sy = 20 + ((i * 53) % (h * 0.48));
    ctx.fillStyle = `rgba(255,255,255,${0.35 + Math.sin(time * 3 + i) * 0.35})`;
    ctx.fillRect(sx, sy, 3, 3);
  }

  // Illustrated snowy Victorian village cottages
  const chimneys = (state.chimneys as Array<{ x: number; kind: string; delivered: boolean }>) || [];
  for (const c of chimneys) {
    const cx = c.x * w;
    const roofY = h * 0.76;
    const isGold = c.kind === 'golden';
    const isSmoky = c.kind === 'smoky';

    // House wall & cozy glowing paned windows
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(cx - 60, roofY + 26, 120, h - roofY);
    ctx.fillStyle = isSmoky ? '#334155' : '#FDE047';
    drawRoundedRect(ctx, cx - 38, roofY + 46, 26, 28, 4);
    ctx.fill();
    drawRoundedRect(ctx, cx + 12, roofY + 46, 26, 28, 4);
    ctx.fill();

    // Pitched snowy roof
    ctx.fillStyle = isGold ? '#B45309' : '#334155';
    ctx.beginPath();
    ctx.moveTo(cx - 72, roofY + 28);
    ctx.lineTo(cx, roofY - 12);
    ctx.lineTo(cx + 72, roofY + 28);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 70, roofY + 26);
    ctx.lineTo(cx, roofY - 12);
    ctx.lineTo(cx + 70, roofY + 26);
    ctx.stroke();

    // Brick chimney shaft + snow collar
    drawRoundedRect(ctx, cx - 26, roofY - 40, 52, 56, 6);
    ctx.fillStyle = isGold ? '#FACC15' : isSmoky ? '#475569' : '#B91C1C';
    ctx.fill();
    ctx.strokeStyle = isGold ? '#FEF08A' : '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.stroke();
    drawRoundedRect(ctx, cx - 30, roofY - 44, 60, 10, 5);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    if (isSmoky) {
      for (let s = 0; s < 3; s++) {
        ctx.fillStyle = `rgba(148, 163, 184, ${0.45 - s * 0.1})`;
        ctx.beginPath();
        ctx.arc(cx + Math.sin(time * 3 + s) * 8, roofY - 62 - s * 16, 14 + s * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      drawCalloutPill(ctx, cx, roofY - 62, 'SMOKE!', '#475569', '#FFFFFF');
    } else if (isGold) {
      drawCalloutPill(ctx, cx, roofY - 66, '3x GOLD!', '#FACC15', '#0F172A');
    } else if (c.delivered) {
      drawCalloutPill(ctx, cx, roofY - 62, 'DELIVERED!', '#10B981', '#FFFFFF');
    }
  }

  const gifts = (state.gifts as Array<{ x: number; y: number; color: string }>) || [];
  for (const g of gifts) {
    drawWrappedGift(ctx, g.x * w - 13, g.y * h - 13, 26, 26, g.color, '#FACC15', true);
  }

  const pilots = (state.pilots as Array<Record<string, unknown>>) || [];
  for (const p of pilots) {
    const px = Number(p.x) * w;
    const py = Number(p.y) * h;
    drawPlayerToken(ctx, px, py, 21, String(p.color), String(p.name), {
      playerId: String(p.playerId),
      meta,
      badge: `${p.deliveries} GIFTS`,
    });
  }
}

export function renderCookie(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  scores: Record<string, number>,
  _time: number,
  _meta: PlayerMetaMap
): void {
  // Warm gingerbread bakery counter
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#3F1807');
  bg.addColorStop(1, '#71320F');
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

    drawRoundedRect(ctx, x, y, cardW, cardH, 24);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 18px "Outfit", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(c.name).slice(0, 12), x + 18, y + 32);
    ctx.fillStyle = '#FACC15';
    ctx.textAlign = 'right';
    ctx.fillText(`${scores[pid] ?? 0} pts`, x + cardW - 18, y + 32);

    const sh = shapes[order?.shape ?? 0];
    const fr = frostings[order?.frosting ?? 0];
    const tp = toppings[order?.topping ?? 0];

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FDE68A';
    ctx.font = '800 11.5px "Outfit", sans-serif';
    ctx.fillText('TARGET COOKIE ORDER', x + cardW / 2, y + 58);

    // Sculpted vector gingerbread cookie in actual target shape + piped icing border!
    const cx = x + cardW / 2;
    const cy = y + cardH * 0.48;
    const cr = Math.min(48, cardH * 0.19);
    ctx.save();
    ctx.fillStyle = '#C68642';
    ctx.strokeStyle = fr?.color || '#FFFFFF';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    const shIdx = order?.shape ?? 0;
    if (shIdx === 0) {
      // Tree cookie
      ctx.beginPath();
      ctx.moveTo(cx, cy - cr);
      ctx.lineTo(cx + cr, cy + cr * 0.85);
      ctx.lineTo(cx - cr, cy + cr * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (shIdx === 1) {
      // Star cookie
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const rad = k % 2 === 0 ? cr * 1.05 : cr * 0.48;
        const a = (k * Math.PI) / 5 - Math.PI / 2;
        if (k === 0) ctx.moveTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        else ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (shIdx === 2) {
      // Snowman cookie
      ctx.beginPath();
      ctx.arc(cx, cy + cr * 0.35, cr * 0.65, 0, Math.PI * 2);
      ctx.arc(cx, cy - cr * 0.42, cr * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Bell cookie
      ctx.beginPath();
      ctx.arc(cx, cy - cr * 0.15, cr * 0.65, Math.PI, 0);
      ctx.lineTo(cx + cr * 0.9, cy + cr * 0.72);
      ctx.lineTo(cx - cr * 0.9, cy + cr * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Topping sparkle/dots right on cookie!
    const topCols = ['#FDE047', '#F43F5E', '#451A03', '#EF4444'];
    const tCol = topCols[order?.topping ?? 0];
    ctx.fillStyle = tCol;
    for (const [ox, oy] of [[-12, -4], [10, -8], [0, 12], [14, 10]]) {
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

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
      ctx.font = '800 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(st.ok ? `✓ ${st.label}` : st.label, px + pillW / 2, py + 17);
    });

    if (c.lastCallout) {
      drawCalloutPill(ctx, cx, y + cardH * 0.72, String(c.lastCallout), '#FACC15', '#0F172A');
    }
  });
}
