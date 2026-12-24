import { drawCalloutPill, drawPlayerToken, drawRoundedRect } from './renderUtils';

export function renderBumper(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number
): void {
  // Freezing Arctic sea
  const sea = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, Math.max(w, h) * 0.7);
  sea.addColorStop(0, '#0C4A6E');
  sea.addColorStop(1, '#082F49');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, w, h);

  const size = Math.min(w, h);
  const ox = (w - size) / 2;
  const oy = (h - size) / 2;
  const radius = Number(state.arenaRadius ?? 0.4) * size;

  // Ripples around ice floe
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.25)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, radius + 12 + Math.sin(time * 4) * 5, 0, Math.PI * 2);
  ctx.stroke();

  // Floating icy rink
  const ice = ctx.createRadialGradient(w / 2 - 40, h / 2 - 40, 20, w / 2, h / 2, radius);
  ice.addColorStop(0, '#F0F9FF');
  ice.addColorStop(0.75, '#BAE6FD');
  ice.addColorStop(1, '#7DD3FC');
  ctx.fillStyle = ice;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 8;
  ctx.stroke();

  // Danger outer edge ring
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
  ctx.setLineDash([12, 10]);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, Math.max(10, radius - 18), 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  drawCalloutPill(ctx, 115, 38, `ROUND ${state.round}/${state.maxRounds}`, 'rgba(15,23,42,0.8)', '#38BDF8');

  const skaters = (state.skaters as Array<Record<string, unknown>>) || [];
  for (const s of skaters) {
    const px = ox + Number(s.x) * size;
    const py = oy + Number(s.y) * size;
    if (!s.alive) continue;
    drawPlayerToken(ctx, px, py, 24, String(s.color), String(s.name), {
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
  time: number
): void {
  const fever = Boolean(state.fever);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, fever ? '#3B0764' : '#0F172A');
  bg.addColorStop(1, fever ? '#1E1B4B' : '#1E293B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Festive checker floor
  const pad = 34;
  drawRoundedRect(ctx, pad, pad, w - pad * 2, h - pad * 2, 28);
  ctx.fillStyle = fever ? '#312E81' : '#1E3A5F';
  ctx.fill();
  ctx.strokeStyle = fever ? '#FACC15' : '#38BDF8';
  ctx.lineWidth = 5;
  ctx.stroke();

  const items = (state.items as Array<{ x: number; y: number; kind: string }>) || [];
  for (const it of items) {
    const ix = pad + it.x * (w - pad * 2);
    const iy = pad + it.y * (h - pad * 2) + Math.sin(time * 6 + ix) * 3;
    if (it.kind === 'coin') {
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ix, iy, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (it.kind === 'ruby') {
      ctx.fillStyle = '#F43F5E';
      ctx.beginPath();
      ctx.moveTo(ix, iy - 16);
      ctx.lineTo(ix + 14, iy);
      ctx.lineTo(ix, iy + 16);
      ctx.lineTo(ix - 14, iy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#FECDD3';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (it.kind === 'chest') {
      drawRoundedRect(ctx, ix - 16, iy - 13, 32, 26, 6);
      ctx.fillStyle = '#D97706';
      ctx.fill();
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else {
      // Blue ice trap
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.beginPath();
      ctx.arc(ix, iy, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#BAE6FD';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  const runners = (state.runners as Array<Record<string, unknown>>) || [];
  for (const r of runners) {
    const rx = pad + Number(r.x) * (w - pad * 2);
    const ry = pad + Number(r.y) * (h - pad * 2);
    drawPlayerToken(ctx, rx, ry, 23, String(r.color), String(r.name), {
      highlight: Boolean(r.boosting),
      badge: Boolean(r.frozen) ? '❄️ FROZEN' : Boolean(r.boosting) ? '⚡ BOOST' : undefined,
    });
  }
}

export function renderHotPotato(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number
): void {
  const fuse = Number(state.fuse ?? 5);
  const maxFuse = Number(state.maxFuse ?? 8);
  const urgency = 1 - Math.min(1, fuse / Math.max(0.1, maxFuse));

  const bg = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w * 0.7);
  bg.addColorStop(0, urgency > 0.7 ? '#7F1D1D' : '#1E293B');
  bg.addColorStop(1, '#0F172A');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const pad = 38;
  drawRoundedRect(ctx, pad, pad, w - pad * 2, h - pad * 2, 30);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fill();
  ctx.strokeStyle = urgency > 0.7 ? '#EF4444' : '#F59E0B';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Giant fuse countdown meter
  drawCalloutPill(
    ctx,
    w / 2,
    46,
    `💣 FUSE: ${fuse.toFixed(1)}s`,
    urgency > 0.7 ? '#EF4444' : '#FBBF24',
    urgency > 0.7 ? '#FFFFFF' : '#0F172A'
  );

  // Boom explosion flash
  const boomFlash = Number(state.boomFlash ?? 0);
  if (boomFlash > 0) {
    const bp = state.boomPos as { x: number; y: number };
    const bx = pad + (bp?.x ?? 0.5) * (w - pad * 2);
    const by = pad + (bp?.y ?? 0.5) * (h - pad * 2);
    ctx.fillStyle = `rgba(251, 146, 60, ${boomFlash * 0.7})`;
    ctx.beginPath();
    ctx.arc(bx, by, (1.1 - boomFlash) * 180, 0, Math.PI * 2);
    ctx.fill();
  }

  const runners = (state.runners as Array<Record<string, unknown>>) || [];
  for (const r of runners) {
    const rx = pad + Number(r.x) * (w - pad * 2);
    const ry = pad + Number(r.y) * (h - pad * 2);
    const hasBomb = Boolean(r.hasBomb);
    const alive = Boolean(r.alive);

    if (hasBomb) {
      const pulse = 36 + Math.sin(time * (10 + urgency * 24)) * 9;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.beginPath();
      ctx.arc(rx, ry, pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    drawPlayerToken(ctx, rx, ry, alive ? 24 : 18, String(r.color), String(r.name), {
      highlight: hasBomb,
      dim: !alive,
      badge: hasBomb ? '💣 PASS IT!' : !alive ? '👻' : undefined,
    });
  }
}

export function renderFloorLava(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  _time: number
): void {
  // Deep chilly pool beneath tiles
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0C4A6E');
  bg.addColorStop(1, '#082F49');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const safeMeta = state.safeColor as { id: string; label: string; hex: string; icon: string };
  const palette = (state.palette as Array<{ id: string; hex: string; icon: string }>) || [];
  const grid = (state.grid as string[]) || [];
  const wavePhase = String(state.wavePhase || 'scramble');
  const timer = Number(state.phaseTimer ?? 0);

  // Top safe-color jumbo banner
  if (safeMeta) {
    drawCalloutPill(
      ctx,
      w / 2,
      44,
      wavePhase === 'drop'
        ? `DROP! SAFE WAS ${safeMeta.icon} ${safeMeta.label}`
        : `RUN TO ${safeMeta.icon} ${safeMeta.label} · ${timer.toFixed(1)}s`,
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
    if (wavePhase === 'drop' && !isSafe) return; // Non-safe tiles dropped away!

    const pal = palette.find((p) => p.id === cid);
    const tx = gx + c * cellW + 6;
    const ty = gy + r * cellH + 6;
    drawRoundedRect(ctx, tx, ty, cellW - 12, cellH - 12, 18);
    ctx.fillStyle = pal?.hex || '#64748B';
    ctx.fill();
    ctx.strokeStyle = isSafe && wavePhase === 'drop' ? '#FDE047' : 'rgba(255,255,255,0.4)';
    ctx.lineWidth = isSafe && wavePhase === 'drop' ? 6 : 2.5;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.font = '700 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pal?.icon || '', tx + (cellW - 12) / 2, ty + (cellH - 12) / 2);
  });

  const players = (state.players as Array<Record<string, unknown>>) || [];
  for (const p of players) {
    const px = Number(p.x) * w;
    const py = Number(p.y) * h;
    drawPlayerToken(ctx, px, py, 22, String(p.color), String(p.name), {
      dim: Boolean(p.fallen),
      badge: Boolean(p.fallen) ? '💦' : Number(p.streak) >= 2 ? `🔥 ${p.streak}x` : undefined,
    });
  }
}

export function renderTugOfWar(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  _time: number
): void {
  // Snowy mountain cliffs & icy chasm
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0F172A');
  bg.addColorStop(0.55, '#1E3A5F');
  bg.addColorStop(1, '#082F49');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Left and Right snowy ledges
  ctx.fillStyle = '#E2E8F0';
  drawRoundedRect(ctx, -20, h * 0.56, w * 0.4, h * 0.5, 24);
  ctx.fill();
  drawRoundedRect(ctx, w * 0.62, h * 0.56, w * 0.4, h * 0.5, 24);
  ctx.fill();

  // Team banners
  drawCalloutPill(ctx, w * 0.2, 46, '🔴 LEFT SQUAD', '#E63946', '#FFFFFF');
  drawCalloutPill(ctx, w * 0.8, 46, '🔵 RIGHT SQUAD', '#2563EB', '#FFFFFF');
  drawCalloutPill(ctx, w / 2, 46, `HEAT ${state.heat}/${state.maxHeats} · ${state.heatTimer}s`, '#1E293B', '#FDE047');

  // Rhythm Surge Pulse Ring at top center!
  const pulsePhase = Number(state.pulsePhase ?? 0);
  const golden = Boolean(state.goldenWindow);
  const ringR = 54 - pulsePhase * 34;
  ctx.save();
  ctx.strokeStyle = golden ? '#FACC15' : 'rgba(255,255,255,0.4)';
  ctx.lineWidth = golden ? 8 : 4;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.24, 34, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = golden ? '#FDE047' : '#38BDF8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.24, Math.max(12, ringR + 20), 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = golden ? '#FACC15' : '#FFFFFF';
  ctx.font = '900 18px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(golden ? 'PULL!!' : 'WAIT', w / 2, h * 0.24);
  ctx.restore();

  // Rope & glowing center ribbon
  const ropePos = Number(state.ropePos ?? 0);
  const flagX = w / 2 + ropePos * (w * 0.26);
  const ropeY = h * 0.54;

  ctx.strokeStyle = '#D97706';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(w * 0.08 + ropePos * 70, ropeY);
  ctx.lineTo(w * 0.92 + ropePos * 70, ropeY);
  ctx.stroke();

  // Center win lines
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.24, h * 0.42);
  ctx.lineTo(w * 0.24, h * 0.68);
  ctx.moveTo(w * 0.76, h * 0.42);
  ctx.lineTo(w * 0.76, h * 0.68);
  ctx.stroke();
  ctx.setLineDash([]);

  // Ribbon knot
  ctx.fillStyle = '#EF4444';
  ctx.beginPath();
  ctx.arc(flagX, ropeY, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Pullers on each ledge
  const pullers = (state.pullers as Array<Record<string, unknown>>) || [];
  const lefts = pullers.filter((p) => Number(p.team) === 0);
  const rights = pullers.filter((p) => Number(p.team) === 1);

  lefts.forEach((p, idx) => {
    const px = w * 0.32 - idx * 62 + ropePos * 35 + (Boolean(p.pulling) ? -10 : 0);
    const py = h * 0.56 + (idx % 2) * 34;
    drawPlayerToken(ctx, px, py, 22, String(p.color), String(p.name), {
      highlight: Boolean(p.pulling),
      badge: String(p.lastCallout || '') || undefined,
    });
  });

  rights.forEach((p, idx) => {
    const px = w * 0.68 + idx * 62 + ropePos * 35 + (Boolean(p.pulling) ? 10 : 0);
    const py = h * 0.56 + (idx % 2) * 34;
    drawPlayerToken(ctx, px, py, 22, String(p.color), String(p.name), {
      highlight: Boolean(p.pulling),
      badge: String(p.lastCallout || '') || undefined,
    });
  });
}
