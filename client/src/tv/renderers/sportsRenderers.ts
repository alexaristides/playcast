import { drawCalloutPill, drawPlayerToken, drawRoundedRect } from './renderUtils';

export function renderBowling(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  scores: Record<string, number>,
  time: number
): void {
  const lanes = (state.lanes as Array<Record<string, unknown>>) || [];
  const n = Math.max(1, lanes.length);

  // Bowling hall alpine backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0F172A');
  bg.addColorStop(0.35, '#1E293B');
  bg.addColorStop(1, '#0B1324');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const padX = 24;
  const gap = n > 5 ? 10 : 18;
  const laneSlotW = (w - padX * 2 - gap * (n - 1)) / n;
  const topY = 72;
  const botY = h - 42;
  const laneH = botY - topY;

  lanes.forEach((lane, idx) => {
    const pid = String(lane.playerId);
    const color = String(lane.color || '#2563EB');
    const name = String(lane.name || 'Player');
    const sx = padX + idx * (laneSlotW + gap);
    const cx = sx + laneSlotW / 2;

    // Perspective maple wood lane trapezoid
    const topW = laneSlotW * 0.64;
    const botW = laneSlotW * 0.94;

    // Gutters
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.moveTo(cx - topW * 0.64, topY);
    ctx.lineTo(cx + topW * 0.64, topY);
    ctx.lineTo(cx + botW * 0.58, botY);
    ctx.lineTo(cx - botW * 0.58, botY);
    ctx.closePath();
    ctx.fill();

    // Polished maple wood
    const wood = ctx.createLinearGradient(cx, topY, cx, botY);
    wood.addColorStop(0, '#D9A76A');
    wood.addColorStop(0.5, '#F3CFA0');
    wood.addColorStop(1, '#E5BA80');
    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.moveTo(cx - topW / 2, topY);
    ctx.lineTo(cx + topW / 2, topY);
    ctx.lineTo(cx + botW / 2, botY);
    ctx.lineTo(cx - botW / 2, botY);
    ctx.closePath();
    ctx.fill();

    // Board sheen & foul line
    ctx.strokeStyle = 'rgba(180, 120, 60, 0.25)';
    ctx.lineWidth = 1;
    for (let b = -2; b <= 2; b++) {
      ctx.beginPath();
      ctx.moveTo(cx + (b / 5) * topW, topY);
      ctx.lineTo(cx + (b / 5) * botW, botY);
      ctx.stroke();
    }

    // Glowing colored side bumper trim
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - topW / 2, topY);
    ctx.lineTo(cx - botW / 2, botY);
    ctx.moveTo(cx + topW / 2, topY);
    ctx.lineTo(cx + botW / 2, botY);
    ctx.stroke();

    // Back pinsetter hood
    drawRoundedRect(ctx, cx - topW * 0.64, topY - 46, topW * 1.28, 48, 10);
    ctx.fillStyle = '#0B1220';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${n > 6 ? 12 : 14}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(name.slice(0, 10), cx, topY - 28);
    ctx.fillStyle = '#FCD34D';
    ctx.font = `700 ${n > 6 ? 12 : 14}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(`F${lane.frame}/4 · ${scores[pid] ?? 0}`, cx, topY - 11);

    const mapPoint = (lx: number, ly: number) => {
      // ly: 0 (bottom) -> 1 (top)
      const py = botY - ly * laneH;
      const wAtY = botW + (topW - botW) * ly;
      const px = cx + lx * (wAtY * 0.56);
      const scale = 1 - ly * 0.34;
      return { px, py, scale };
    };

    // Aim guide arrow when ready
    const ball = lane.ball as { active: boolean; x: number; y: number };
    if (!ball.active && !lane.done) {
      const aimX = Number(lane.aimX || 0);
      const spin = Number(lane.spin || 0);
      const p0 = mapPoint(aimX, 0.08);
      const p1 = mapPoint(aimX + spin * 0.2, 0.55);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(p0.px, p0.py);
      ctx.lineTo(p1.px, p1.py);
      ctx.stroke();
      ctx.restore();
    }

    // Pins
    const pins = (lane.pins as Array<{ x: number; y: number; standing: boolean; rot: number }>) || [];
    for (const pin of pins) {
      const { px, py, scale } = mapPoint(pin.x, pin.y);
      ctx.save();
      ctx.translate(px, py);
      if (!pin.standing) {
        ctx.rotate(pin.rot || 1.2);
        ctx.globalAlpha = 0.65;
      }
      const pr = Math.max(4, (n > 6 ? 7 : 10) * scale);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, pr * 0.55, pr * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();
      // Classic red neck stripe
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(-pr * 0.4, -pr * 0.45, pr * 0.8, pr * 0.25);
      ctx.restore();
    }

    // Bowling ball
    const { px: bx, py: by, scale: bScale } = mapPoint(ball.x, ball.y);
    const br = Math.max(9, (n > 6 ? 14 : 20) * bScale);
    const ballGrad = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.3, br * 0.1, bx, by, br);
    ballGrad.addColorStop(0, '#FFFFFF');
    ballGrad.addColorStop(0.28, color);
    ballGrad.addColorStop(1, '#0F172A');
    ctx.fillStyle = ballGrad;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();

    // Finger holes spin glint
    if (ball.active) {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.arc(bx + Math.cos(time * 12) * br * 0.3, by + Math.sin(time * 12) * br * 0.3, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Banner (STRIKE! / SPARE!)
    if (lane.banner) {
      const isBig = String(lane.banner).includes('STRIKE');
      drawCalloutPill(ctx, cx, topY + laneH * 0.38, String(lane.banner), isBig ? '#FBBF24' : '#FFFFFF', '#0F172A');
    }
  });
}

export function renderTennis(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number
): void {
  // Stadium apron
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0C4A6E');
  bg.addColorStop(1, '#0369A1');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Perspective tennis court
  const padX = w * 0.12;
  const topY = h * 0.1;
  const botY = h * 0.9;
  const topInset = w * 0.1;

  ctx.fillStyle = '#059669';
  ctx.beginPath();
  ctx.moveTo(padX + topInset, topY);
  ctx.lineTo(w - padX - topInset, topY);
  ctx.lineTo(w - padX, botY);
  ctx.lineTo(padX, botY);
  ctx.closePath();
  ctx.fill();

  // Court white lines
  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Service lines & center line
  const midY = (topY + botY) / 2;
  ctx.beginPath();
  ctx.moveTo(w / 2, topY);
  ctx.lineTo(w / 2, botY);
  ctx.stroke();

  // Net across middle
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(padX + topInset * 0.45, midY);
  ctx.lineTo(w - padX - topInset * 0.45, midY);
  ctx.stroke();

  // Team scoreboards on sides
  const teamScores = (state.teamScores as [number, number]) || [0, 0];
  drawCalloutPill(ctx, w * 0.11, h * 0.25, `TEAM B: ${teamScores[1]}`, '#1E293B', '#38BDF8');
  drawCalloutPill(ctx, w * 0.11, h * 0.75, `TEAM A: ${teamScores[0]}`, '#1E293B', '#FB7185');

  const ball = state.ball as {
    x: number;
    y: number;
    z: number;
    targetPlayerId: string;
    isSmash: boolean;
    rally: number;
    inWindow: boolean;
  };
  const players = (state.players as Array<Record<string, unknown>>) || [];

  // Rally badge
  drawCalloutPill(ctx, w * 0.89, h * 0.18, `RALLY ${ball?.rally ?? 1}`, ball?.isSmash ? '#F97316' : '#FBBF24', '#0F172A');

  const mapCourt = (nx: number, ny: number) => {
    const py = topY + ny * (botY - topY);
    const shrink = (1 - ny) * topInset;
    const left = padX + shrink;
    const right = w - padX - shrink;
    return { px: left + nx * (right - left), py };
  };

  // Draw players
  for (const pl of players) {
    const { px, py } = mapCourt(Number(pl.x), Number(pl.y));
    const isTarget = Boolean(pl.isTarget);
    if (isTarget) {
      const pulse = 1 + Math.sin(time * 12) * 0.14;
      ctx.save();
      ctx.strokeStyle = ball?.inWindow ? '#FACC15' : '#38BDF8';
      ctx.lineWidth = ball?.inWindow ? 6 : 3;
      ctx.beginPath();
      ctx.ellipse(px, py + 6, 40 * pulse, 20 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Tennis racket swing graphic
    const swing = Number(pl.swingAnim || 0);
    ctx.save();
    ctx.translate(px + 22, py);
    ctx.rotate(swing > 0 ? -1.4 : 0.4);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(0, -14);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, -24, 10, 14, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawPlayerToken(ctx, px, py, 22, String(pl.color), String(pl.name), {
      highlight: isTarget && Boolean(ball?.inWindow),
      badge: String(pl.lastCallout || '') || undefined,
    });
  }

  // Ball shadow & height arc
  if (ball) {
    const { px, py } = mapCourt(ball.x, ball.y);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(px, py + 12, 12, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    const lift = ball.z * 165;
    if (ball.isSmash) {
      ctx.fillStyle = 'rgba(249, 115, 22, 0.35)';
      ctx.beginPath();
      ctx.arc(px, py - lift, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = ball.isSmash ? '#FDE047' : '#BEF264';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py - lift, 11 + ball.z * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

export function renderArchery(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number
): void {
  // Snowy mountain sky
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0EA5E9');
  sky.addColorStop(0.58, '#BAE6FD');
  sky.addColorStop(0.58, '#E0F2FE');
  sky.addColorStop(1, '#F8FAFC');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Alpine peaks
  ctx.fillStyle = '#64748B';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.62);
  ctx.lineTo(w * 0.22, h * 0.25);
  ctx.lineTo(w * 0.45, h * 0.62);
  ctx.lineTo(w * 0.72, h * 0.2);
  ctx.lineTo(w, h * 0.62);
  ctx.closePath();
  ctx.fill();

  const cx = w / 2;
  const cy = h * 0.5;
  const rangeR = Math.min(w, h) * 0.42;

  const target = (state.target as { x: number; y: number }) || { x: 0, y: 0 };
  const tx = cx + target.x * rangeR;
  const ty = cy + target.y * rangeR;

  // Wooden stand behind target
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx - 65, ty + rangeR * 0.52);
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx + 65, ty + rangeR * 0.52);
  ctx.stroke();

  // Concentric Olympic archery target rings
  const rings = [
    { r: 0.37, color: '#F8FAFC' },
    { r: 0.29, color: '#0284C7' },
    { r: 0.21, color: '#EF4444' },
    { r: 0.13, color: '#FACC15' },
    { r: 0.065, color: '#F59E0B' },
  ];
  for (const ring of rings) {
    ctx.fillStyle = ring.color;
    ctx.beginPath();
    ctx.arc(tx, ty, ring.r * rangeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15,23,42,0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Bonus drifting balloon
  const balloon = state.balloon as { active: boolean; x: number; y: number };
  if (balloon?.active) {
    const bx = cx + balloon.x * rangeR;
    const by = cy + balloon.y * rangeR + Math.sin(time * 5) * 6;
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.ellipse(bx, by, 22, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#0F172A';
    ctx.font = '800 13px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('+60', bx, by + 4);
  }

  // Wind indicator widget top-left
  const wind = (state.wind as { x: number; y: number }) || { x: 0, y: 0 };
  drawRoundedRect(ctx, 24, 24, 180, 68, 16);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.76)';
  ctx.fill();
  ctx.fillStyle = '#BAE6FD';
  ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`ROUND ${state.round}/${state.maxRounds} · WIND`, 38, 44);
  const wx = 114;
  const wy = 68;
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(wx - wind.x * 90, wy - wind.y * 50);
  ctx.lineTo(wx + wind.x * 90, wy + wind.y * 50);
  ctx.stroke();
  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.arc(wx + wind.x * 90, wy + wind.y * 50, 5, 0, Math.PI * 2);
  ctx.fill();

  // Player live aiming crosshairs
  const archers = (state.archers as Array<Record<string, unknown>>) || [];
  for (const a of archers) {
    const ax = cx + Number(a.aimX) * rangeR;
    const ay = cy + Number(a.aimY) * rangeR;
    const color = String(a.color);
    if (Number(a.arrowsLeft) > 0) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ax, ay, 15, 0, Math.PI * 2);
      ctx.moveTo(ax - 22, ay);
      ctx.lineTo(ax + 22, ay);
      ctx.moveTo(ax, ay - 22);
      ctx.lineTo(ax, ay + 22);
      ctx.stroke();
      ctx.fillStyle = '#0F172A';
      ctx.font = '800 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(a.name).slice(0, 8), ax, ay - 20);
      ctx.restore();
    }
  }

  // Arrows in flight & stuck in target
  const arrows = (state.arrows as Array<Record<string, unknown>>) || [];
  for (const ar of arrows) {
    const ax = cx + Number(ar.x) * rangeR;
    const ay = cy + Number(ar.y) * rangeR;
    const color = String(ar.color);
    const landed = Boolean(ar.landed);
    ctx.save();
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax + (landed ? 14 : 6), ay + (landed ? 18 : 34));
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ax, ay, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

export function renderGolf(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number
): void {
  // Sparkling ocean water
  const sea = ctx.createLinearGradient(0, 0, 0, h);
  sea.addColorStop(0, '#0284C7');
  sea.addColorStop(1, '#0369A1');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, w, h);

  // Subtle waves
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const wy = ((i * 75 + time * 14) % h);
    ctx.beginPath();
    ctx.moveTo(0, wy);
    ctx.bezierCurveTo(w * 0.3, wy - 10, w * 0.6, wy + 10, w, wy);
    ctx.stroke();
  }

  const hole = state.hole as {
    name: string;
    pinX: number;
    pinY: number;
    greenR: number;
    bunkerX: number;
    bunkerY: number;
    bunkerR: number;
    windX: number;
  };
  if (!hole) return;

  const px = hole.pinX * w;
  const py = hole.pinY * h;
  const greenR = hole.greenR * Math.min(w, h);

  // Island rough
  ctx.fillStyle = '#15803D';
  ctx.beginPath();
  ctx.ellipse(px, py + 12, greenR * 1.55, greenR * 1.38, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FDE68A';
  ctx.lineWidth = 7;
  ctx.stroke();

  // Putting green
  ctx.fillStyle = '#22C55E';
  ctx.beginPath();
  ctx.arc(px, py, greenR, 0, Math.PI * 2);
  ctx.fill();

  // Sand bunker
  ctx.fillStyle = '#FDE68A';
  ctx.beginPath();
  ctx.ellipse(hole.bunkerX * w, hole.bunkerY * h, hole.bunkerR * w, hole.bunkerR * h * 0.9, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Tee box island at bottom
  drawRoundedRect(ctx, w * 0.3, h * 0.81, w * 0.4, h * 0.14, 24);
  ctx.fillStyle = '#16A34A';
  ctx.fill();
  ctx.strokeStyle = '#86EFAC';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Hole & fluttering red flag
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(px, py, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px, py - 52);
  ctx.stroke();
  ctx.fillStyle = '#EF4444';
  ctx.beginPath();
  ctx.moveTo(px, py - 52);
  ctx.lineTo(px + 28 + Math.sin(time * 6) * 4, py - 42);
  ctx.lineTo(px, py - 32);
  ctx.closePath();
  ctx.fill();

  // Hole HUD info
  drawCalloutPill(
    ctx,
    170,
    40,
    `HOLE ${state.holeIndex}/${state.totalHoles} · ${hole.name}`,
    'rgba(15,23,42,0.8)',
    '#FFFFFF'
  );
  drawCalloutPill(
    ctx,
    w - 130,
    40,
    `WIND ${hole.windX > 0 ? '→' : '←'} ${Math.round(Math.abs(hole.windX) * 100)} mph`,
    '#38BDF8',
    '#0F172A'
  );

  // Golfers & balls
  const golfers = (state.golfers as Array<Record<string, unknown>>) || [];
  for (const g of golfers) {
    const bx = Number(g.ballX) * w;
    const by = Number(g.ballY) * h;
    const bz = Number(g.ballZ || 0);
    const color = String(g.color);

    if (!g.shotTaken) {
      // Aim arrow
      const ang = Number(g.aimAngle || 0);
      const pwr = Number(g.power || 0.6);
      const len = 50 + pwr * 95;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.sin(ang) * len, by - Math.cos(ang) * len);
      ctx.stroke();
      ctx.restore();
    }

    // Ball shadow & flying ball
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.arc(bx, by + 4, 6, 0, Math.PI * 2);
    ctx.fill();

    const lift = bz * 130;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(bx, by - lift, 7 + bz * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (g.callout) {
      drawCalloutPill(ctx, bx, by - 26, `${String(g.name).slice(0, 7)}: ${g.callout}`, color, '#FFFFFF');
    }
  }
}

export function renderHomeRun(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number
): void {
  // Night stadium atmosphere
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0B1120');
  bg.addColorStop(0.42, '#1E293B');
  bg.addColorStop(0.42, '#15803D');
  bg.addColorStop(1, '#14532D');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Stadium floodlights
  for (const lx of [w * 0.16, w * 0.84]) {
    const glow = ctx.createRadialGradient(lx, 54, 10, lx, 54, 140);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.75)');
    glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx, 54, 140, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outfield wall arc
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.92, h * 0.62, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();

  // Infield diamond dirt
  ctx.fillStyle = '#D97706';
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(w / 2, h * 0.48);
  ctx.lineTo(w * 0.68, h * 0.68);
  ctx.lineTo(w / 2, h * 0.9);
  ctx.lineTo(w * 0.32, h * 0.68);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Glowing Strike Zone Ring at home plate
  const plateX = w / 2;
  const plateY = h * 0.81;
  const inZone = Boolean(state.inZone);
  ctx.strokeStyle = inZone ? '#FACC15' : 'rgba(255,255,255,0.45)';
  ctx.lineWidth = inZone ? 7 : 3;
  ctx.beginPath();
  ctx.arc(plateX, plateY, inZone ? 46 + Math.sin(time * 24) * 5 : 40, 0, Math.PI * 2);
  ctx.stroke();

  // Pitching machine mound
  ctx.fillStyle = '#94A3B8';
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.44, 18, 0, Math.PI * 2);
  ctx.fill();

  // Incoming pitched baseball
  if (state.pitchActive) {
    const z = Number(state.pitchZ ?? 1);
    const px = Number(state.pitchX ?? 0.5) * w;
    const py = h * 0.44 + (1 - z) * (plateY - h * 0.44) / 0.85;
    const r = Math.max(6, 7 + (1 - z) * 20);
    const isGolden = Boolean(state.isGolden);

    ctx.fillStyle = isGolden ? '#FACC15' : '#FFFFFF';
    ctx.strokeStyle = isGolden ? '#F97316' : '#DC2626';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Batters lined along left/right dugout arcs + soaring home run trails!
  const batters = (state.batters as Array<Record<string, unknown>>) || [];
  batters.forEach((b, idx) => {
    const side = idx % 2 === 0 ? -1 : 1;
    const row = Math.floor(idx / 2);
    const bx = w / 2 + side * (120 + row * 95);
    const by = h * 0.83 - row * 24;
    drawPlayerToken(ctx, bx, by, 21, String(b.color), String(b.name), {
      highlight: Number(b.swingAnim) > 0,
      badge: String(b.lastCallout || '') || undefined,
    });

    const flight = b.ballFlight as { x: number; y: number; isHr: boolean } | null;
    if (flight) {
      const fx = flight.x * w;
      const fy = flight.y * h;
      ctx.strokeStyle = String(b.color);
      ctx.lineWidth = flight.isHr ? 6 : 3;
      ctx.beginPath();
      ctx.moveTo(plateX, plateY);
      ctx.lineTo(fx, fy);
      ctx.stroke();

      ctx.fillStyle = flight.isHr ? '#FDE047' : '#FFFFFF';
      ctx.beginPath();
      ctx.arc(fx, fy, flight.isHr ? 11 : 7, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  drawCalloutPill(
    ctx,
    w / 2,
    42,
    `PITCH ${state.pitchNumber}/${state.totalPitches} · ${String(state.pitchName || '')}`,
    Boolean(state.isGolden) ? '#FACC15' : 'rgba(15,23,42,0.84)',
    Boolean(state.isGolden) ? '#0F172A' : '#FFFFFF'
  );
}
