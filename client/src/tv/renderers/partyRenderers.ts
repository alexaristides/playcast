import { drawCalloutPill, drawPlayerToken, drawRoundedRect, drawWrappedGift, type PlayerMetaMap } from './renderUtils';

export function renderBumper(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  // Deep Arctic ocean with caustics
  const sea = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, Math.max(w, h) * 0.72);
  sea.addColorStop(0, '#0E7490');
  sea.addColorStop(0.55, '#0C4A6E');
  sea.addColorStop(1, '#041C2C');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, w, h);

  const size = Math.min(w, h);
  const ox = (w - size) / 2;
  const oy = (h - size) / 2;
  const radius = Number(state.arenaRadius ?? 0.4) * size;

  // Expanding arctic water ripples
  for (let r = 0; r < 2; r++) {
    const prog = (time * 0.45 + r * 0.5) % 1;
    ctx.strokeStyle = `rgba(186, 230, 253, ${(1 - prog) * 0.3})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, radius + 12 + prog * 45, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Thick beveled 3D glacier rim underneath
  ctx.fillStyle = '#0284C7';
  ctx.beginPath();
  ctx.arc(w / 2, h / 2 + 12, radius + 3, 0, Math.PI * 2);
  ctx.fill();

  // Polished crystalline ice slab
  const ice = ctx.createRadialGradient(w / 2 - radius * 0.25, h / 2 - radius * 0.25, 16, w / 2, h / 2, radius);
  ice.addColorStop(0, '#FFFFFF');
  ice.addColorStop(0.55, '#E0F2FE');
  ice.addColorStop(0.88, '#7DD3FC');
  ice.addColorStop(1, '#38BDF8');
  ctx.fillStyle = ice;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 7;
  ctx.stroke();

  // Subtle geometric skate cracks & crystal facets
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 2;
  for (let a = 0; a < 6; a++) {
    const ang = a * (Math.PI / 3) + 0.3;
    ctx.beginPath();
    ctx.moveTo(w / 2 + Math.cos(ang) * radius * 0.72, h / 2 + Math.sin(ang) * radius * 0.72);
    ctx.lineTo(w / 2 + Math.cos(ang + 0.08) * radius * 0.96, h / 2 + Math.sin(ang + 0.08) * radius * 0.96);
    ctx.stroke();
  }

  // Shrinking red hazard warning dashed ring
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
  ctx.setLineDash([12, 10]);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, Math.max(10, radius - 18), 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  drawCalloutPill(ctx, 118, 38, `ROUND ${state.round}/${state.maxRounds}`, 'rgba(15,23,42,0.85)', '#38BDF8');

  const skaters = (state.skaters as Array<Record<string, unknown>>) || [];
  for (const s of skaters) {
    const px = ox + Number(s.x) * size;
    const py = oy + Number(s.y) * size;
    if (!s.alive) continue;
    drawPlayerToken(ctx, px, py, 24, String(s.color), String(s.name), {
      playerId: String(s.playerId),
      meta,
      highlight: Boolean(s.dashing),
      badge: Boolean(s.dashing) ? 'DASH!' : undefined,
    });
  }
}

export function renderCoinRush(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  const fever = Boolean(state.fever);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, fever ? '#3B0764' : '#0B1324');
  bg.addColorStop(1, fever ? '#1E1B4B' : '#172554');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Ornate checkered courtyard floor
  const pad = 34;
  const fw = w - pad * 2;
  const fh = h - pad * 2;
  ctx.save();
  drawRoundedRect(ctx, pad, pad, fw, fh, 28);
  ctx.fillStyle = fever ? '#312E81' : '#1E3A5F';
  ctx.fill();
  ctx.clip();

  const tile = 54;
  ctx.fillStyle = fever ? 'rgba(250, 204, 21, 0.06)' : 'rgba(255, 255, 255, 0.045)';
  for (let gx = pad; gx < pad + fw; gx += tile) {
    for (let gy = pad; gy < pad + fh; gy += tile) {
      if ((Math.floor((gx - pad) / tile) + Math.floor((gy - pad) / tile)) % 2 === 0) {
        ctx.fillRect(gx, gy, tile, tile);
      }
    }
  }
  ctx.restore();

  drawRoundedRect(ctx, pad, pad, fw, fh, 28);
  ctx.strokeStyle = fever ? '#FACC15' : '#38BDF8';
  ctx.lineWidth = 5;
  ctx.stroke();

  const items = (state.items as Array<{ x: number; y: number; kind: string }>) || [];
  for (const it of items) {
    const ix = pad + it.x * fw;
    const iy = pad + it.y * fh + Math.sin(time * 6 + ix) * 3;
    if (it.kind === 'coin') {
      // Minted 3D gold coin with specular glint
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(ix, iy + 13, 10, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      const cg = ctx.createRadialGradient(ix - 4, iy - 4, 2, ix, iy, 13);
      cg.addColorStop(0, '#FEF9C3');
      cg.addColorStop(0.5, '#FACC15');
      cg.addColorStop(1, '#B45309');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(ix, iy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (it.kind === 'ruby') {
      ctx.save();
      ctx.shadowColor = '#F43F5E';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#F43F5E';
      ctx.beginPath();
      ctx.moveTo(ix, iy - 17);
      ctx.lineTo(ix + 14, iy);
      ctx.lineTo(ix, iy + 17);
      ctx.lineTo(ix - 14, iy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FECDD3';
      ctx.beginPath();
      ctx.moveTo(ix, iy - 12);
      ctx.lineTo(ix + 6, iy);
      ctx.lineTo(ix, iy + 12);
      ctx.lineTo(ix - 6, iy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (it.kind === 'chest') {
      drawWrappedGift(ctx, ix - 17, iy - 14, 34, 28, '#D97706', '#FDE047', true);
    } else {
      // Crystalline blue ice hazard patch
      const ig = ctx.createRadialGradient(ix, iy, 3, ix, iy, 22);
      ig.addColorStop(0, 'rgba(186, 230, 253, 0.85)');
      ig.addColorStop(1, 'rgba(14, 165, 233, 0.25)');
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.arc(ix, iy, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#E0F2FE';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  const runners = (state.runners as Array<Record<string, unknown>>) || [];
  for (const r of runners) {
    const rx = pad + Number(r.x) * fw;
    const ry = pad + Number(r.y) * fh;
    drawPlayerToken(ctx, rx, ry, 23, String(r.color), String(r.name), {
      playerId: String(r.playerId),
      meta,
      highlight: Boolean(r.boosting),
      badge: Boolean(r.frozen) ? 'FROZEN!' : Boolean(r.boosting) ? 'BOOST!' : undefined,
    });
  }
}

export function renderHotPotato(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  const fuse = Number(state.fuse ?? 5);
  const maxFuse = Number(state.maxFuse ?? 8);
  const urgency = 1 - Math.min(1, fuse / Math.max(0.1, maxFuse));

  const bg = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w * 0.72);
  bg.addColorStop(0, urgency > 0.65 ? '#7F1D1D' : '#1E293B');
  bg.addColorStop(1, '#070D1B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const pad = 38;
  drawRoundedRect(ctx, pad, pad, w - pad * 2, h - pad * 2, 30);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fill();
  ctx.strokeStyle = urgency > 0.65 ? '#EF4444' : '#F59E0B';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  // Center hazard ring on floor
  ctx.strokeStyle = urgency > 0.65 ? 'rgba(239,68,68,0.28)' : 'rgba(251,191,36,0.14)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 110 + Math.sin(time * 8) * 8, 0, Math.PI * 2);
  ctx.stroke();

  drawCalloutPill(
    ctx,
    w / 2,
    46,
    `FUSE · ${fuse.toFixed(1)}s`,
    urgency > 0.65 ? '#EF4444' : '#FACC15',
    urgency > 0.65 ? '#FFFFFF' : '#0F172A'
  );

  const boomFlash = Number(state.boomFlash ?? 0);
  if (boomFlash > 0) {
    const bp = state.boomPos as { x: number; y: number };
    const bx = pad + (bp?.x ?? 0.5) * (w - pad * 2);
    const by = pad + (bp?.y ?? 0.5) * (h - pad * 2);
    const ex = ctx.createRadialGradient(bx, by, 10, bx, by, (1.1 - boomFlash) * 200);
    ex.addColorStop(0, `rgba(254, 240, 138, ${boomFlash})`);
    ex.addColorStop(0.5, `rgba(249, 115, 22, ${boomFlash * 0.7})`);
    ex.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = ex;
    ctx.beginPath();
    ctx.arc(bx, by, (1.1 - boomFlash) * 200, 0, Math.PI * 2);
    ctx.fill();
  }

  const runners = (state.runners as Array<Record<string, unknown>>) || [];
  for (const r of runners) {
    const rx = pad + Number(r.x) * (w - pad * 2);
    const ry = pad + Number(r.y) * (h - pad * 2);
    const hasBomb = Boolean(r.hasBomb);
    const alive = Boolean(r.alive);

    if (hasBomb) {
      const pulse = 38 + Math.sin(time * (10 + urgency * 26)) * 10;
      const g = ctx.createRadialGradient(rx, ry, 10, rx, ry, pulse);
      g.addColorStop(0, 'rgba(239, 68, 68, 0.55)');
      g.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(rx, ry, pulse, 0, Math.PI * 2);
      ctx.fill();

      // Draw actual sparking wrapped Prank Gift Bomb hovering beside holder!
      drawWrappedGift(ctx, rx + 18, ry - 32, 22, 22, '#DC2626', '#FACC15', true);
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(rx + 29, ry - 38 + Math.sin(time * 30) * 3, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    drawPlayerToken(ctx, rx, ry, alive ? 24 : 18, String(r.color), String(r.name), {
      playerId: String(r.playerId),
      meta,
      highlight: hasBomb,
      dim: !alive,
      badge: hasBomb ? 'PASS IT!' : !alive ? 'OUT' : undefined,
    });
  }
}

export function renderFloorLava(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  // Swirling deep arctic water pool below platforms
  const bg = ctx.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, w * 0.72);
  bg.addColorStop(0, '#0E7490');
  bg.addColorStop(0.6, '#082F49');
  bg.addColorStop(1, '#041422');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const safeMeta = state.safeColor as { id: string; label: string; hex: string; icon: string };
  const palette = (state.palette as Array<{ id: string; hex: string; icon: string }>) || [];
  const grid = (state.grid as string[]) || [];
  const wavePhase = String(state.wavePhase || 'scramble');
  const timer = Number(state.phaseTimer ?? 0);

  if (safeMeta) {
    drawCalloutPill(
      ctx,
      w / 2,
      44,
      wavePhase === 'drop'
        ? `DROP! SAFE WAS ${safeMeta.label}`
        : `RUN TO ${safeMeta.label} · ${timer.toFixed(1)}s`,
      safeMeta.hex,
      '#FFFFFF'
    );
  }

  const gx = w * 0.14;
  const gy = h * 0.16;
  const gw = w * 0.72;
  const gh = h * 0.72;
  const cellW = gw / 4;
  const cellH = gh / 4;

  grid.forEach((cid, idx) => {
    const c = idx % 4;
    const r = Math.floor(idx / 4);
    const isSafe = cid === safeMeta?.id;
    if (wavePhase === 'drop' && !isSafe) {
      // Splash ripple where unsafe tile plunged
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(gx + (c + 0.5) * cellW, gy + (r + 0.5) * cellH, 32 + Math.sin(time * 8 + idx) * 6, 18, 0, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }

    const pal = palette.find((p) => p.id === cid);
    const tx = gx + c * cellW + 7;
    const ty = gy + r * cellH + 7;
    const tw = cellW - 14;
    const th = cellH - 14;

    // 3D beveled block side
    drawRoundedRect(ctx, tx, ty + 8, tw, th, 18);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fill();

    // Glowing top surface
    drawRoundedRect(ctx, tx, ty, tw, th, 18);
    ctx.fillStyle = pal?.hex || '#64748B';
    ctx.fill();

    // Top sheen
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    drawRoundedRect(ctx, tx + 6, ty + 5, tw - 12, th * 0.28, 10);
    ctx.fill();

    drawRoundedRect(ctx, tx, ty, tw, th, 18);
    ctx.strokeStyle = isSafe && wavePhase === 'drop' ? '#FDE047' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = isSafe && wavePhase === 'drop' ? 6 : 2.5;
    ctx.stroke();

    // Clean geometric emblem in center (colorblind-safe, zero OS emoji!)
    const cx = tx + tw / 2;
    const cy = ty + th / 2;
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    if (cid === 'gold') {
      // Star
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const rad = k % 2 === 0 ? 22 : 10;
        const a = (k * Math.PI) / 5 - Math.PI / 2;
        if (k === 0) ctx.moveTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        else ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
    } else if (cid === 'red') {
      // Diamond
      ctx.beginPath();
      ctx.moveTo(cx, cy - 22);
      ctx.lineTo(cx + 20, cy);
      ctx.lineTo(cx, cy + 22);
      ctx.lineTo(cx - 20, cy);
      ctx.closePath();
      ctx.fill();
    } else if (cid === 'green') {
      // Pine triangle
      ctx.beginPath();
      ctx.moveTo(cx, cy - 22);
      ctx.lineTo(cx + 22, cy + 18);
      ctx.lineTo(cx - 22, cy + 18);
      ctx.closePath();
      ctx.fill();
    } else {
      // Hexagon
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        if (k === 0) ctx.moveTo(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20);
        else ctx.lineTo(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20);
      }
      ctx.closePath();
      ctx.fill();
    }
  });

  const players = (state.players as Array<Record<string, unknown>>) || [];
  for (const p of players) {
    const px = Number(p.x) * w;
    const py = Number(p.y) * h;
    drawPlayerToken(ctx, px, py, 22, String(p.color), String(p.name), {
      playerId: String(p.playerId),
      meta,
      dim: Boolean(p.fallen),
      badge: Boolean(p.fallen) ? 'SPLASH!' : Number(p.streak) >= 2 ? `${p.streak}x STREAK` : undefined,
    });
  }
}

export function renderTugOfWar(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  _time: number,
  meta: PlayerMetaMap
): void {
  // Dramatic twilight mountain canyon
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#070E20');
  bg.addColorStop(0.55, '#172E52');
  bg.addColorStop(1, '#07223B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Distant snowy alpine peaks
  ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.6);
  ctx.lineTo(w * 0.25, h * 0.22);
  ctx.lineTo(w * 0.5, h * 0.58);
  ctx.lineTo(w * 0.76, h * 0.2);
  ctx.lineTo(w, h * 0.6);
  ctx.closePath();
  ctx.fill();

  // Sculpted Left & Right rocky cliff plateaus with snow caps
  const drawCliff = (x: number, cw: number) => {
    drawRoundedRect(ctx, x, h * 0.56, cw, h * 0.5, 22);
    ctx.fillStyle = '#334155';
    ctx.fill();
    drawRoundedRect(ctx, x, h * 0.55, cw, 34, 18);
    ctx.fillStyle = '#F1F5F9';
    ctx.fill();
  };
  drawCliff(-20, w * 0.41);
  drawCliff(w * 0.61, w * 0.41);

  drawCalloutPill(ctx, w * 0.18, 46, 'LEFT SQUAD', '#E63946', '#FFFFFF');
  drawCalloutPill(ctx, w * 0.82, 46, 'RIGHT SQUAD', '#2563EB', '#FFFFFF');
  drawCalloutPill(ctx, w / 2, 46, `HEAT ${state.heat}/${state.maxHeats} · ${state.heatTimer}s`, '#0F172A', '#FDE047');

  // Cinematic Rhythm Surge Core at top center
  const pulsePhase = Number(state.pulsePhase ?? 0);
  const golden = Boolean(state.goldenWindow);
  const ringR = 54 - pulsePhase * 34;
  ctx.save();
  if (golden) {
    ctx.shadowColor = '#FACC15';
    ctx.shadowBlur = 24;
  }
  ctx.fillStyle = golden ? 'rgba(250,204,21,0.22)' : 'rgba(15,23,42,0.75)';
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.25, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = golden ? '#FACC15' : 'rgba(255,255,255,0.35)';
  ctx.lineWidth = golden ? 7 : 4;
  ctx.stroke();

  ctx.strokeStyle = golden ? '#FEF08A' : '#38BDF8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.25, Math.max(14, ringR + 22), 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = golden ? '#FEF08A' : '#FFFFFF';
  ctx.font = '900 18px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(golden ? 'YANK!!' : 'WAIT', w / 2, h * 0.25);
  ctx.restore();

  // Braided rope & crimson victory knot
  const ropePos = Number(state.ropePos ?? 0);
  const flagX = w / 2 + ropePos * (w * 0.26);
  const ropeY = h * 0.54;

  ctx.strokeStyle = '#92400E';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.06 + ropePos * 70, ropeY);
  ctx.lineTo(w * 0.94 + ropePos * 70, ropeY);
  ctx.stroke();
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 6;
  ctx.setLineDash([12, 8]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Victory chalk markers
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.24, h * 0.42);
  ctx.lineTo(w * 0.24, h * 0.68);
  ctx.moveTo(w * 0.76, h * 0.42);
  ctx.lineTo(w * 0.76, h * 0.68);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#EF4444';
  ctx.beginPath();
  ctx.arc(flagX, ropeY, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  const pullers = (state.pullers as Array<Record<string, unknown>>) || [];
  const lefts = pullers.filter((p) => Number(p.team) === 0);
  const rights = pullers.filter((p) => Number(p.team) === 1);

  lefts.forEach((p, idx) => {
    const px = w * 0.33 - idx * 72 + ropePos * 35 + (Boolean(p.pulling) ? -10 : 0);
    const py = h * 0.57 + (idx % 2) * 44;
    drawPlayerToken(ctx, px, py, 22, String(p.color), String(p.name), {
      playerId: String(p.playerId),
      meta,
      highlight: Boolean(p.pulling),
      badge: String(p.lastCallout || '') || undefined,
    });
  });

  rights.forEach((p, idx) => {
    const px = w * 0.67 + idx * 72 + ropePos * 35 + (Boolean(p.pulling) ? 10 : 0);
    const py = h * 0.57 + (idx % 2) * 44;
    drawPlayerToken(ctx, px, py, 22, String(p.color), String(p.name), {
      playerId: String(p.playerId),
      meta,
      highlight: Boolean(p.pulling),
      badge: String(p.lastCallout || '') || undefined,
    });
  });
}
