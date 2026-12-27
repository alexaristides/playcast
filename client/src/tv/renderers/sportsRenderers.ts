import { drawCalloutPill, drawLayeredPine, drawPlayerToken, drawRoundedRect, type PlayerMetaMap } from './renderUtils';
import { axisFromAngles, drawBat, drawClub, drawRacket, glide, heldPose, mirroredForFarSide, projectFromBehind } from './poseDraw';

export function renderBowling(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  scores: Record<string, number>,
  time: number,
  _meta: PlayerMetaMap
): void {
  const lanes = (state.lanes as Array<Record<string, unknown>>) || [];
  const n = Math.max(1, lanes.length);

  // Boutique cosmic-alpine bowling lounge backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#091124');
  bg.addColorStop(0.25, '#172554');
  bg.addColorStop(1, '#060B18');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Overhead lounge light glow bar
  const barG = ctx.createLinearGradient(0, 0, w, 0);
  barG.addColorStop(0, 'rgba(56,189,248,0.18)');
  barG.addColorStop(0.5, 'rgba(250,204,21,0.24)');
  barG.addColorStop(1, 'rgba(244,63,94,0.18)');
  ctx.fillStyle = barG;
  ctx.fillRect(0, 0, w, 64);

  const padX = 22;
  const gap = n > 5 ? 10 : 18;
  const laneSlotW = (w - padX * 2 - gap * (n - 1)) / n;
  const topY = 78;
  const botY = h - 34;
  const laneH = botY - topY;

  lanes.forEach((lane, idx) => {
    const pid = String(lane.playerId);
    const color = String(lane.color || '#2563EB');
    const name = String(lane.name || 'Player');
    const sx = padX + idx * (laneSlotW + gap);
    const cx = sx + laneSlotW / 2;

    const topW = laneSlotW * 0.64;
    const botW = laneSlotW * 0.94;

    // Deep recessed gutters
    ctx.fillStyle = '#070D1B';
    ctx.beginPath();
    ctx.moveTo(cx - topW * 0.66, topY);
    ctx.lineTo(cx + topW * 0.66, topY);
    ctx.lineTo(cx + botW * 0.58, botY);
    ctx.lineTo(cx - botW * 0.58, botY);
    ctx.closePath();
    ctx.fill();

    // Rich lacquered honey-maple lane planks
    const wood = ctx.createLinearGradient(cx, topY, cx, botY);
    wood.addColorStop(0, '#B97E42');
    wood.addColorStop(0.22, '#E5B77E');
    wood.addColorStop(0.65, '#F5D5A6');
    wood.addColorStop(1, '#DEB075');
    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.moveTo(cx - topW / 2, topY);
    ctx.lineTo(cx + topW / 2, topY);
    ctx.lineTo(cx + botW / 2, botY);
    ctx.lineTo(cx - botW / 2, botY);
    ctx.closePath();
    ctx.fill();

    // Glossy overhead light reflection strip down the waxed wood!
    const sheen = ctx.createLinearGradient(cx - topW * 0.2, topY, cx + botW * 0.15, botY);
    sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.06)');
    sheen.addColorStop(1, 'rgba(255,255,255,0.16)');
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.moveTo(cx - topW * 0.18, topY);
    ctx.lineTo(cx + topW * 0.18, topY);
    ctx.lineTo(cx + botW * 0.24, botY);
    ctx.lineTo(cx - botW * 0.24, botY);
    ctx.closePath();
    ctx.fill();

    // Plank seams & classic bowling chevron arrows
    ctx.strokeStyle = 'rgba(130, 75, 25, 0.22)';
    ctx.lineWidth = 1;
    for (let b = -3; b <= 3; b++) {
      ctx.beginPath();
      ctx.moveTo(cx + (b / 7) * topW, topY);
      ctx.lineTo(cx + (b / 7) * botW, botY);
      ctx.stroke();
    }

    // Foul line & chevron guide dots
    const mapPoint = (lx: number, ly: number) => {
      const py = botY - ly * laneH;
      const wAtY = botW + (topW - botW) * ly;
      const px = cx + lx * (wAtY * 0.56);
      const scale = 1 - ly * 0.34;
      return { px, py, scale };
    };

    ctx.fillStyle = 'rgba(120, 53, 15, 0.45)';
    for (const ax of [-0.35, -0.18, 0, 0.18, 0.35]) {
      const pt = mapPoint(ax, 0.32 - Math.abs(ax) * 0.08);
      ctx.beginPath();
      ctx.moveTo(pt.px, pt.py - 5);
      ctx.lineTo(pt.px - 3, pt.py + 3);
      ctx.lineTo(pt.px + 3, pt.py + 3);
      ctx.closePath();
      ctx.fill();
    }

    // Glowing LED bumper trim
    ctx.save();
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(cx - topW / 2, topY);
    ctx.lineTo(cx - botW / 2, botY);
    ctx.moveTo(cx + topW / 2, topY);
    ctx.lineTo(cx + botW / 2, botY);
    ctx.stroke();
    ctx.restore();

    // Sculpted overhead pinsetter hood + digital scoreboard
    drawRoundedRect(ctx, cx - topW * 0.66, topY - 54, topW * 1.32, 54, 12);
    const hoodG = ctx.createLinearGradient(cx, topY - 54, cx, topY);
    hoodG.addColorStop(0, '#1E293B');
    hoodG.addColorStop(1, '#090F1E');
    ctx.fillStyle = hoodG;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Glowing color accent bar on hood
    ctx.fillStyle = color;
    drawRoundedRect(ctx, cx - topW * 0.55, topY - 50, topW * 1.1, 4, 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${n > 6 ? 12 : 14}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(name.slice(0, 10), cx, topY - 30);
    ctx.fillStyle = '#FDE047';
    ctx.font = `800 ${n > 6 ? 11.5 : 13.5}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(`F${lane.frame}/4 · ${scores[pid] ?? 0} pts`, cx, topY - 12);

    // Pin pit shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(cx - topW / 2, topY, topW, 18);

    // Curved aim trajectory guide when waiting to roll
    const ball = lane.ball as { active: boolean; x: number; y: number };
    if (!ball.active && !lane.done) {
      const aimX = Number(lane.aimX || 0);
      const spin = Number(lane.spin || 0);
      const p0 = mapPoint(aimX, 0.08);
      const pm = mapPoint(aimX + spin * 0.06, 0.35);
      const p1 = mapPoint(aimX + spin * 0.22, 0.62);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.setLineDash([7, 6]);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p0.px, p0.py);
      ctx.quadraticCurveTo(pm.px, pm.py, p1.px, p1.py);
      ctx.stroke();
      ctx.restore();
    }

    // 3D-shaded bowling pins with ground shadows
    const pins = (lane.pins as Array<{ x: number; y: number; standing: boolean; rot: number }>) || [];
    for (const pin of pins) {
      const { px, py, scale } = mapPoint(pin.x, pin.y);
      ctx.save();
      ctx.translate(px, py);
      if (!pin.standing) {
        ctx.rotate(pin.rot || 1.2);
        ctx.globalAlpha = 0.7;
      }
      const pr = Math.max(4.5, (n > 6 ? 7.5 : 10.5) * scale);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, pr * 0.9, pr * 0.65, pr * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();

      const pg = ctx.createRadialGradient(-pr * 0.25, -pr * 0.3, 1, 0, 0, pr * 1.2);
      pg.addColorStop(0, '#FFFFFF');
      pg.addColorStop(0.7, '#E2E8F0');
      pg.addColorStop(1, '#94A3B8');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(0, 0, pr * 0.56, pr * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();

      // Classic double red neck stripes
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(-pr * 0.42, -pr * 0.52, pr * 0.84, pr * 0.2);
      ctx.fillRect(-pr * 0.38, -pr * 0.22, pr * 0.76, pr * 0.14);
      ctx.restore();
    }

    // Glossy 3D pearl bowling ball + motion trail!
    const rest = mapPoint(glide(`bowl-x:${pid}`, ball.x, undefined, 0.3), glide(`bowl-y:${pid}`, ball.y, undefined, 0.3));
    let bx = rest.px;
    let by = rest.py;
    let br = Math.max(10, (n > 6 ? 15 : 21) * rest.scale);
    if (!ball.active && !lane.done) {
      // Waiting to roll: the ball is in the bowler's hand and copies the phone's under-arm swing
      // (drawn back and up toward the camera, then forward). Touch players and bots hold it still
      // with a gentle sway. Sideways position stays with the aim, so only a little of the hand's
      // sideways movement is shown.
      const hand = heldPose(pid, { axis: axisFromAngles(0, 0.12 + Math.sin(time * 1.5 + cx) * 0.05) });
      const arm = Math.min(laneH * 0.2, botW * 0.9);
      const maxSide = botW * 0.22;
      const [sideways, up, forward] = hand.axis;
      // Raised (address held high, or the follow-through): the ball lifts. Arm hanging or drawn back:
      // it sinks a touch and swells as it comes toward the camera. It never leaves the lane.
      bx += Math.max(-maxSide, Math.min(maxSide, sideways * arm * 0.35));
      by += -Math.max(0, up - 0.12) * arm * 0.95 + Math.max(0, -up) * arm * 0.16;
      br *= 1 + 0.16 * Math.max(0, 1 - forward);
    }

    if (ball.active) {
      const trailG = ctx.createLinearGradient(bx, by, bx, by + 55);
      trailG.addColorStop(0, `${color}88`);
      trailG.addColorStop(1, `${color}00`);
      ctx.fillStyle = trailG;
      ctx.beginPath();
      ctx.moveTo(bx - br * 0.7, by);
      ctx.lineTo(bx + br * 0.7, by);
      ctx.lineTo(bx + br * 0.25, by + 58);
      ctx.lineTo(bx - br * 0.25, by + 58);
      ctx.closePath();
      ctx.fill();
    }

    // Ground contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(bx, by + br * 0.85, br * 0.9, br * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();

    const ballGrad = ctx.createRadialGradient(bx - br * 0.32, by - br * 0.35, br * 0.08, bx, by, br);
    ballGrad.addColorStop(0, '#FFFFFF');
    ballGrad.addColorStop(0.28, color);
    ballGrad.addColorStop(0.82, '#0F172A');
    ballGrad.addColorStop(1, '#020617');
    ctx.fillStyle = ballGrad;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();

    // Spinning finger holes highlight
    if (ball.active) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.arc(bx + Math.cos(time * 16) * br * 0.35, by + Math.sin(time * 16) * br * 0.35, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    if (lane.banner) {
      const isBig = String(lane.banner).includes('STRIKE');
      drawCalloutPill(ctx, cx, topY + laneH * 0.38, String(lane.banner), isBig ? '#FACC15' : '#FFFFFF', '#0F172A');
    }
  });
}

export function renderTennis(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  // Wii Sports Resort / Grand Slam blue stadium apron
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0C4A6E');
  bg.addColorStop(0.22, '#0284C7');
  bg.addColorStop(1, '#0369A1');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle grandstand tiers along top
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.fillRect(0, 0, w, h * 0.09);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let i = 0; i < 40; i++) {
    ctx.beginPath();
    ctx.arc(20 + i * (w / 40), h * 0.055 + (i % 2) * 5, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Perspective emerald court with mowed grass stripes
  const padX = w * 0.12;
  const topY = h * 0.12;
  const botY = h * 0.91;
  const topInset = w * 0.1;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(padX + topInset, topY);
  ctx.lineTo(w - padX - topInset, topY);
  ctx.lineTo(w - padX, botY);
  ctx.lineTo(padX, botY);
  ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#059669';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.clip();

  // Alternating mowed court bands
  for (let s = 0; s < 10; s++) {
    if (s % 2 === 0) continue;
    const sy = topY + (s / 10) * (botY - topY);
    const sh = (botY - topY) / 10;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
    ctx.fillRect(0, sy, w, sh);
  }
  ctx.restore();

  // Crisp court boundary & service lines
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(padX + topInset, topY);
  ctx.lineTo(w - padX - topInset, topY);
  ctx.lineTo(w - padX, botY);
  ctx.lineTo(padX, botY);
  ctx.closePath();
  ctx.stroke();

  // Doubles sidelines & service boxes
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(w / 2, topY + (botY - topY) * 0.24);
  ctx.lineTo(w / 2, botY - (botY - topY) * 0.24);
  ctx.moveTo(padX + topInset * 0.76, topY + (botY - topY) * 0.24);
  ctx.lineTo(w - padX - topInset * 0.76, topY + (botY - topY) * 0.24);
  ctx.moveTo(padX + topInset * 0.24, botY - (botY - topY) * 0.24);
  ctx.lineTo(w - padX - topInset * 0.24, botY - (botY - topY) * 0.24);
  ctx.stroke();

  // 3D Woven Tennis Net with posts & shadow
  const midY = (topY + botY) / 2;
  const netL = padX + topInset * 0.42;
  const netR = w - padX - topInset * 0.42;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(netL, midY + 2, netR - netL, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(netL, midY - 18, netR - netL, 18);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  for (let gx = netL; gx <= netR; gx += 16) {
    ctx.beginPath();
    ctx.moveTo(gx, midY - 18);
    ctx.lineTo(gx, midY);
    ctx.stroke();
  }
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(netL, midY - 18);
  ctx.lineTo(netR, midY - 18);
  ctx.stroke();
  // Net posts
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(netL - 5, midY - 24, 10, 28);
  ctx.fillRect(netR - 5, midY - 24, 10, 28);

  const teamScores = (state.teamScores as [number, number]) || [0, 0];
  drawCalloutPill(ctx, w * 0.1, h * 0.28, `TEAM B · ${teamScores[1]}`, '#0F172A', '#38BDF8');
  drawCalloutPill(ctx, w * 0.1, h * 0.72, `TEAM A · ${teamScores[0]}`, '#0F172A', '#FB7185');

  const ball = state.ball as {
    x: number;
    y: number;
    z: number;
    startX?: number;
    startY?: number;
    targetX?: number;
    targetY?: number;
    targetPlayerId: string;
    isSmash: boolean;
    isLob?: boolean;
    shotType?: string;
    speedMph?: number;
    rally: number;
    inWindow: boolean;
    sweetSpot?: boolean;
  };
  const players = (state.players as Array<Record<string, unknown>>) || [];
  drawCalloutPill(ctx, w * 0.9, h * 0.2, `RALLY ${ball?.rally ?? 1}`, ball?.isSmash ? '#F97316' : '#FACC15', '#0F172A');
  if (ball?.speedMph) {
    const shotCol =
      ball.shotType === 'smash'
        ? '#F97316'
        : ball.shotType === 'slice'
        ? '#38BDF8'
        : ball.shotType === 'lob'
        ? '#A855F7'
        : '#10B981';
    drawCalloutPill(
      ctx,
      w * 0.9,
      h * 0.29,
      `${ball.speedMph} MPH · ${(ball.shotType || 'flat').toUpperCase()}`,
      '#0F172A',
      shotCol
    );
  }

  const mapCourt = (nx: number, ny: number) => {
    const py = topY + ny * (botY - topY);
    const shrink = (1 - ny) * topInset;
    const left = padX + shrink;
    const right = w - padX - shrink;
    return { px: left + nx * (right - left), py };
  };

  // Glowing Landing Target Spot on court so players see EXACTLY where angled shots are flying!
  if (ball && typeof ball.targetX === 'number' && typeof ball.targetY === 'number') {
    const lp = mapCourt(ball.targetX, ball.targetY);
    const pulse = 1 + Math.sin(time * 12) * 0.14;
    ctx.save();
    ctx.strokeStyle = ball.isSmash ? '#FACC15' : ball.shotType === 'slice' ? '#38BDF8' : '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.ellipse(lp.px, lp.py + 8, 26 * pulse, 13 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const pl of players) {
    const { px, py } = mapCourt(
      glide(`tennis-x:${String(pl.playerId)}`, Number(pl.x), undefined, 0.3),
      glide(`tennis-y:${String(pl.playerId)}`, Number(pl.y), undefined, 0.3)
    );
    const isTarget = Boolean(pl.isTarget);
    if (isTarget) {
      const pulse = 1 + Math.sin(time * 14) * 0.12;
      ctx.save();
      ctx.strokeStyle = ball?.sweetSpot ? '#FACC15' : ball?.inWindow ? '#34D399' : '#38BDF8';
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = ball?.sweetSpot ? 18 : 8;
      ctx.lineWidth = ball?.sweetSpot ? 6 : 3.5;
      ctx.beginPath();
      ctx.ellipse(px, py + 8, 42 * pulse, 21 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // The racket copies the player's phone live (which way it points, and how the wrist turns the
    // strings). Touch players and bots get the old stance: racket up on the forehand or backhand
    // side, snapping across while the server's swing animation runs.
    const swing = Number(pl.swingAnim || 0);
    const isBackhand = String(pl.lastStroke || 'forehand') === 'backhand';
    const sideSign = isBackhand ? -1 : 1;
    const farSide = Number(pl.y) < 0.5;
    if (swing > 0) {
      ctx.save();
      ctx.translate(px + sideSign * 24, py);
      ctx.strokeStyle = ball?.isSmash ? 'rgba(250, 204, 21, 0.9)' : 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      if (isBackhand) {
        ctx.arc(8, 0, 34, Math.PI * 0.75, Math.PI * 1.85);
      } else {
        ctx.arc(-8, 0, 34, -Math.PI * 0.85, Math.PI * 0.25);
      }
      ctx.stroke();
      ctx.restore();
    }
    const racketCanned =
      swing > 0
        ? { axis: axisFromAngles(-sideSign * 1.35, 0.12), face: [0, 0.2, -1] as [number, number, number], speed: 700 }
        : {
            axis: axisFromAngles(sideSign * 0.4 + Math.sin(time * 2 + px) * 0.06, 1.05),
            face: [0, 0.2, -1] as [number, number, number],
            speed: 0,
          };
    let racketPose = heldPose(String(pl.playerId), racketCanned);
    // Players at the far end face the camera, so their right hand is on our left.
    if (racketPose.live && farSide) racketPose = mirroredForFarSide(racketPose);
    const handSide = racketPose.live ? (farSide ? -1 : 1) : sideSign;
    drawRacket(ctx, px + handSide * 24, py + 2, racketPose, Math.max(40, h * (farSide ? 0.085 : 0.105)), String(pl.color), {
      glow: isTarget && Boolean(ball?.sweetSpot),
      trailKey: racketPose.live ? `racket:${String(pl.playerId)}` : undefined,
    });

    drawPlayerToken(ctx, px, py, 23, String(pl.color), String(pl.name), {
      playerId: String(pl.playerId),
      meta,
      highlight: isTarget && Boolean(ball?.inWindow),
      badge: String(pl.lastCallout || '') || undefined,
    });
  }

  // Color-Coded Shot Flight Ribbon Trail + Ball Shadow + Smash/Spin Aura
  if (ball) {
    const { px, py } = mapCourt(glide('tennis-ball-x', ball.x, undefined, 0.25), glide('tennis-ball-y', ball.y, undefined, 0.25));
    const lift = glide('tennis-ball-z', ball.z, undefined, 0.5) * 165;

    if (typeof ball.startX === 'number' && typeof ball.startY === 'number') {
      const sp = mapCourt(ball.startX, ball.startY);
      const trailCol =
        ball.shotType === 'smash'
          ? 'rgba(250,204,21,0.55)'
          : ball.shotType === 'topspin'
          ? 'rgba(249,115,22,0.45)'
          : ball.shotType === 'slice'
          ? 'rgba(56,189,248,0.52)'
          : ball.shotType === 'lob'
          ? 'rgba(192,132,252,0.5)'
          : 'rgba(190,242,100,0.38)';
      ctx.save();
      ctx.strokeStyle = trailCol;
      ctx.lineWidth = ball.isSmash ? 9 : 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sp.px, sp.py - 12);
      ctx.quadraticCurveTo((sp.px + px) / 2, (sp.py + py) / 2 - lift * 0.9, px, py - lift);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(px, py + 12, Math.max(6, 13 - ball.z * 6), Math.max(3, 6 - ball.z * 2), 0, 0, Math.PI * 2);
    ctx.fill();

    if (ball.isSmash || ball.shotType === 'slice' || ball.shotType === 'topspin') {
      const auraCol =
        ball.isSmash
          ? ['rgba(253,224,71,0.9)', 'rgba(249,115,22,0)']
          : ball.shotType === 'slice'
          ? ['rgba(56,189,248,0.85)', 'rgba(56,189,248,0)']
          : ['rgba(251,146,60,0.85)', 'rgba(251,146,60,0)'];
      const aura = ctx.createRadialGradient(px, py - lift, 4, px, py - lift, 30);
      aura.addColorStop(0, auraCol[0]);
      aura.addColorStop(1, auraCol[1]);
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(px, py - lift, 30, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = ball.isSmash ? '#FDE047' : ball.shotType === 'slice' ? '#7DD3FC' : '#BEF264';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.4;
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
  time: number,
  _meta: PlayerMetaMap
): void {
  // Crisp alpine daylight gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0284C7');
  sky.addColorStop(0.45, '#7DD3FC');
  sky.addColorStop(0.6, '#E0F2FE');
  sky.addColorStop(1, '#F8FAFC');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Soft drifting alpine clouds
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  for (let i = 0; i < 4; i++) {
    const cx0 = ((i * 380 + time * 12) % (w + 180)) - 90;
    const cy0 = 60 + (i % 2) * 44;
    ctx.beginPath();
    ctx.arc(cx0, cy0, 26, 0, Math.PI * 2);
    ctx.arc(cx0 + 26, cy0 - 6, 32, 0, Math.PI * 2);
    ctx.arc(cx0 + 54, cy0 + 2, 24, 0, Math.PI * 2);
    ctx.fill();
  }

  // Layered snow-capped mountain range
  const peaks = [
    { x: w * 0.16, y: h * 0.24, bw: w * 0.32, col: '#475569' },
    { x: w * 0.48, y: h * 0.18, bw: w * 0.36, col: '#334155' },
    { x: w * 0.82, y: h * 0.22, bw: w * 0.34, col: '#475569' },
  ];
  for (const pk of peaks) {
    ctx.fillStyle = pk.col;
    ctx.beginPath();
    ctx.moveTo(pk.x - pk.bw, h * 0.62);
    ctx.lineTo(pk.x, pk.y);
    ctx.lineTo(pk.x + pk.bw, h * 0.62);
    ctx.closePath();
    ctx.fill();
    // Snow cap
    ctx.fillStyle = '#F1F5F9';
    ctx.beginPath();
    ctx.moveTo(pk.x, pk.y);
    ctx.lineTo(pk.x - pk.bw * 0.28, pk.y + (h * 0.62 - pk.y) * 0.32);
    ctx.lineTo(pk.x - pk.bw * 0.08, pk.y + (h * 0.62 - pk.y) * 0.24);
    ctx.lineTo(pk.x + pk.bw * 0.08, pk.y + (h * 0.62 - pk.y) * 0.3);
    ctx.lineTo(pk.x + pk.bw * 0.28, pk.y + (h * 0.62 - pk.y) * 0.32);
    ctx.closePath();
    ctx.fill();
  }

  // Foreground snow meadow + flanking evergreen pines
  const meadow = ctx.createLinearGradient(0, h * 0.6, 0, h);
  meadow.addColorStop(0, '#E2E8F0');
  meadow.addColorStop(1, '#FFFFFF');
  ctx.fillStyle = meadow;
  ctx.fillRect(0, h * 0.6, w, h * 0.4);

  for (const [px, py, sc] of [[w * 0.08, h * 0.66, 1.3], [w * 0.15, h * 0.72, 1.0], [w * 0.86, h * 0.7, 1.15], [w * 0.93, h * 0.65, 1.35]]) {
    drawLayeredPine(ctx, px, py, sc);
  }

  const cx = w / 2;
  const cy = h * 0.5;
  const rangeR = Math.min(w, h) * 0.42;

  const target = (state.target as { x: number; y: number }) || { x: 0, y: 0 };
  const tx = cx + target.x * rangeR;
  const ty = cy + target.y * rangeR;

  // Target shadow + timber tripod easel
  ctx.fillStyle = 'rgba(15,23,42,0.18)';
  ctx.beginPath();
  ctx.ellipse(tx, ty + rangeR * 0.52, 90, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tx, ty - rangeR * 0.38);
  ctx.lineTo(tx - 68, ty + rangeR * 0.52);
  ctx.moveTo(tx, ty - rangeR * 0.38);
  ctx.lineTo(tx + 68, ty + rangeR * 0.52);
  ctx.stroke();

  // Woven straw rim backing
  ctx.fillStyle = '#D97706';
  ctx.beginPath();
  ctx.arc(tx, ty, 0.405 * rangeR, 0, Math.PI * 2);
  ctx.fill();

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

  // Drifting golden bonus balloon
  const balloon = state.balloon as { active: boolean; x: number; y: number };
  if (balloon?.active) {
    const bx = cx + balloon.x * rangeR;
    const by = cy + balloon.y * rangeR + Math.sin(time * 5) * 6;
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx, by + 26);
    ctx.quadraticCurveTo(bx + 6, by + 40, bx - 4, by + 56);
    ctx.stroke();
    const bg = ctx.createRadialGradient(bx - 7, by - 8, 3, bx, by, 26);
    bg.addColorStop(0, '#FEF08A');
    bg.addColorStop(0.6, '#F59E0B');
    bg.addColorStop(1, '#B45309');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(bx, by, 22, 27, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.font = '900 13px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('+60', bx, by + 4);
  }

  // Sleek Wind HUD widget
  const wind = (state.wind as { x: number; y: number }) || { x: 0, y: 0 };
  drawRoundedRect(ctx, 24, 24, 196, 74, 18);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#7DD3FC';
  ctx.font = '800 12px "Outfit", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`ROUND ${state.round}/${state.maxRounds} · ALPINE WIND`, 38, 45);
  const wx = 122;
  const wy = 72;
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(wx - wind.x * 100, wy - wind.y * 55);
  ctx.lineTo(wx + wind.x * 100, wy + wind.y * 55);
  ctx.stroke();
  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.arc(wx + wind.x * 100, wy + wind.y * 55, 6, 0, Math.PI * 2);
  ctx.fill();

  const archers = (state.archers as Array<Record<string, unknown>>) || [];
  for (const a of archers) {
    const ax = cx + glide(`aim-x:${String(a.playerId)}`, Number(a.aimX)) * rangeR;
    const ay = cy + glide(`aim-y:${String(a.playerId)}`, Number(a.aimY)) * rangeR;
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
      drawCalloutPill(ctx, ax, ay - 30, String(a.name).slice(0, 8), 'rgba(15,23,42,0.85)', '#FFFFFF');
      ctx.restore();
    }
  }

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
    ctx.lineTo(ax + (landed ? 16 : 6), ay + (landed ? 22 : 36));
    ctx.stroke();
    // Colored fletching feathers
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ax + (landed ? 14 : 5), ay + (landed ? 19 : 31), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ax, ay, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Golf geometry. The server measures every golf distance in normalized units (x / width, y / height), so
 * a "circle" of normalized radius r around the pin is an r*w by r*h ellipse on screen. Drawing with these
 * helpers keeps the picture identical to what the server scores, at any TV aspect ratio.
 */
export function golfScreenEllipse(
  cxNorm: number,
  cyNorm: number,
  rNorm: number,
  w: number,
  h: number
): { cx: number; cy: number; rx: number; ry: number } {
  return { cx: cxNorm * w, cy: cyNorm * h, rx: rNorm * w, ry: rNorm * h };
}

/** True when a ball at normalized (ballX, ballY) is drawn inside the given screen ellipse. */
export function golfBallInsideEllipse(
  ballX: number,
  ballY: number,
  e: { cx: number; cy: number; rx: number; ry: number },
  w: number,
  h: number
): boolean {
  const dx = (ballX * w - e.cx) / Math.max(1e-6, e.rx);
  const dy = (ballY * h - e.cy) / Math.max(1e-6, e.ry);
  return dx * dx + dy * dy <= 1;
}

/**
 * Screen-space tip offset of the aim arrow for a shot aimed `angle` radians off straight up-screen.
 * `lenPx` is the arrow's length for a dead-straight shot; the arrow follows the line the ball really
 * flies (sin * width, cos * height), so on a wide TV sideways aims lean further than the raw angle.
 */
export function golfAimOffset(angle: number, lenPx: number, w: number, h: number): { dx: number; dy: number } {
  const l = lenPx / Math.max(1, h);
  return { dx: Math.sin(angle) * l * w, dy: -Math.cos(angle) * l * h };
}

export function renderGolf(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number,
  _meta: PlayerMetaMap
): void {
  // Resort ocean gradient
  const sea = ctx.createLinearGradient(0, 0, 0, h);
  sea.addColorStop(0, '#0369A1');
  sea.addColorStop(0.5, '#0284C7');
  sea.addColorStop(1, '#0EA5E9');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, w, h);

  // Sparkling sunlight glints on waves
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const wy = (i * 75 + time * 14) % h;
    ctx.beginPath();
    ctx.moveTo(0, wy);
    ctx.bezierCurveTo(w * 0.3, wy - 9, w * 0.65, wy + 9, w, wy);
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
  // Dry land ends exactly where the server starts calling "SPLASH!" (islandR is sent by the server).
  const islandR = Number(state.islandR) > 0 ? Number(state.islandR) : hole.greenR * 1.42;
  const land = golfScreenEllipse(hole.pinX, hole.pinY, islandR, w, h);
  const green = golfScreenEllipse(hole.pinX, hole.pinY, hole.greenR, w, h);

  // Shallow turquoise reef & animated shoreline foam rings (decorative: this is still water)
  const foam = Math.sin(time * 2) * 5;
  ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.beginPath();
  ctx.ellipse(px, py, land.rx * 1.16 + foam, land.ry * 1.16 + foam, 0, 0, Math.PI * 2);
  ctx.fill();

  // Warm sandy beach perimeter — its outer edge is the scoring boundary between land and water
  ctx.fillStyle = '#FDE68A';
  ctx.beginPath();
  ctx.ellipse(px, py, land.rx, land.ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lush fairway rough
  ctx.fillStyle = '#15803D';
  ctx.beginPath();
  ctx.ellipse(px, py, land.rx * 0.9, land.ry * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Mowed putting green with subtle stripe pattern
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(px, py, green.rx, green.ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#22C55E';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = 'rgba(134, 239, 172, 0.25)';
  for (let gx = px - green.rx; gx < px + green.rx; gx += 24) {
    ctx.fillRect(gx, py - green.ry, 12, green.ry * 2);
  }
  ctx.restore();

  // Sculpted sand bunker with recessed lip shadow (inner sand = the exact area scored as SAND)
  const bunker = golfScreenEllipse(hole.bunkerX, hole.bunkerY, hole.bunkerR, w, h);
  ctx.fillStyle = '#D97706';
  ctx.beginPath();
  ctx.ellipse(bunker.cx, bunker.cy - 2, bunker.rx * 1.1, bunker.ry * 1.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FEF08A';
  ctx.beginPath();
  ctx.ellipse(bunker.cx, bunker.cy, bunker.rx, bunker.ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Accent pine trees on the far back rim of the island!
  drawLayeredPine(ctx, px - green.rx * 1.12, py - green.ry * 0.62, 0.72);
  drawLayeredPine(ctx, px + green.rx * 1.1, py - green.ry * 0.5, 0.65);

  // Elevated resort tee box
  ctx.fillStyle = '#FDE68A';
  drawRoundedRect(ctx, w * 0.29, h * 0.80, w * 0.42, h * 0.16, 28);
  ctx.fill();
  ctx.fillStyle = '#16A34A';
  drawRoundedRect(ctx, w * 0.305, h * 0.815, w * 0.39, h * 0.13, 22);
  ctx.fill();

  // Cup & waving flagstick
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(px, py, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px, py - 58);
  ctx.stroke();
  ctx.fillStyle = '#EF4444';
  ctx.beginPath();
  ctx.moveTo(px, py - 58);
  ctx.lineTo(px + 32 + Math.sin(time * 7) * 4, py - 46);
  ctx.lineTo(px, py - 35);
  ctx.closePath();
  ctx.fill();

  drawCalloutPill(ctx, 180, 40, `HOLE ${state.holeIndex}/${state.totalHoles} · ${hole.name}`, 'rgba(15,23,42,0.85)', '#FFFFFF');
  drawCalloutPill(ctx, w - 135, 40, `WIND ${hole.windX > 0 ? '→' : '←'} ${Math.round(Math.abs(hole.windX) * 100)} mph`, '#38BDF8', '#0F172A');

  const golfers = (state.golfers as Array<Record<string, unknown>>) || [];
  for (const g of golfers) {
    const bx = glide(`golf-x:${String(g.playerId)}`, Number(g.ballX), undefined, 0.2) * w;
    const by = glide(`golf-y:${String(g.playerId)}`, Number(g.ballY), undefined, 0.2) * h;
    const bz = Math.max(0, glide(`golf-z:${String(g.playerId)}`, Number(g.ballZ || 0), undefined, 0.5));
    const color = String(g.color);

    if (!g.shotTaken) {
      // The club copies the player's phone: hanging at address, back over the shoulder, through the
      // ball. Touch players and bots get a club at address with a slow waggle.
      const clubLen = Math.max(52, h * 0.15);
      const clubPose = heldPose(String(g.playerId), {
        axis: axisFromAngles(Math.sin(time * 1.7 + bx) * 0.12, -1.25),
        face: [0, 0.3, -1],
      });
      const atAddress = projectFromBehind([0, -0.95, 0.31]);
      const gripX = bx - atAddress.x * clubLen - clubLen * 0.16;
      const gripY = by - atAddress.y * clubLen;
      drawClub(ctx, gripX, gripY, clubPose, clubLen, color, {
        trailKey: clubPose.live ? `club:${String(g.playerId)}` : undefined,
      });
      // Gloved hands on the grip, so it reads as held rather than floating.
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(gripX, gripY, clubLen * 0.085, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const ang = Number(g.aimAngle || 0);
      const pwr = Number(g.power || 0.65);
      const len = 55 + pwr * 95;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      // The arrow follows the line the ball will really fly (normalized space stretched to this screen).
      const tip = golfAimOffset(ang, len, w, h);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + tip.dx, by + tip.dy);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.arc(bx, by + 5, 6.5, 0, Math.PI * 2);
    ctx.fill();

    const lift = bz * 135;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(bx, by - lift, 7.5 + bz * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (g.callout) {
      drawCalloutPill(ctx, bx, by - 28, `${String(g.name).slice(0, 7)}: ${g.callout}`, color, '#FFFFFF');
    }
  }
}

export function renderHomeRun(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  // Twilight ballpark sky
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.44);
  sky.addColorStop(0, '#070D1F');
  sky.addColorStop(0.65, '#1E1B4B');
  sky.addColorStop(1, '#312E81');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.44);

  // Stadium grandstand tier & glowing crowd lights
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, h * 0.28, w, h * 0.16);
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = i % 5 === 0 ? 'rgba(250,204,21,0.35)' : 'rgba(148,163,184,0.22)';
    ctx.beginPath();
    ctx.arc((i * w) / 60 + 8, h * 0.32 + (i % 3) * 14, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Floodlight towers + volumetric beams
  for (const lx of [w * 0.15, w * 0.85]) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(lx - 6, 56, 12, h * 0.24);
    drawRoundedRect(ctx, lx - 36, 32, 72, 28, 6);
    ctx.fillStyle = '#FEF9C3';
    ctx.fill();
    const glow = ctx.createRadialGradient(lx, 46, 12, lx, 46, 175);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
    glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx, 46, 175, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lush mowed stadium turf
  const field = ctx.createLinearGradient(0, h * 0.42, 0, h);
  field.addColorStop(0, '#15803D');
  field.addColorStop(1, '#14532D');
  ctx.fillStyle = field;
  ctx.fillRect(0, h * 0.42, w, h * 0.58);

  // Outfield grass mow stripes
  ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
  for (let gx = 0; gx < w; gx += 76) {
    ctx.fillRect(gx, h * 0.42, 38, h * 0.58);
  }

  // Outfield padded green wall + iconic yellow Home Run line!
  ctx.strokeStyle = '#064E3B';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.96, h * 0.65, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.96, h * 0.65, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();

  // Clay infield diamond + crisp chalk foul lines
  ctx.fillStyle = '#B45309';
  ctx.beginPath();
  ctx.moveTo(w / 2, h * 0.47);
  ctx.lineTo(w * 0.67, h * 0.69);
  ctx.lineTo(w / 2, h * 0.92);
  ctx.lineTo(w * 0.33, h * 0.69);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#15803D';
  ctx.beginPath();
  ctx.moveTo(w / 2, h * 0.53);
  ctx.lineTo(w * 0.62, h * 0.69);
  ctx.lineTo(w / 2, h * 0.85);
  ctx.lineTo(w * 0.38, h * 0.69);
  ctx.closePath();
  ctx.fill();

  const plateX = w / 2;
  const plateY = h * 0.82;

  // Chalk foul lines
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(plateX, plateY);
  ctx.lineTo(w * 0.12, h * 0.44);
  ctx.moveTo(plateX, plateY);
  ctx.lineTo(w * 0.88, h * 0.44);
  ctx.stroke();

  // White home plate pentagon
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(plateX - 16, plateY - 8);
  ctx.lineTo(plateX + 16, plateY - 8);
  ctx.lineTo(plateX + 16, plateY + 4);
  ctx.lineTo(plateX, plateY + 14);
  ctx.lineTo(plateX - 16, plateY + 4);
  ctx.closePath();
  ctx.fill();

  // Glowing Strike Zone Ring
  const inZone = Boolean(state.inZone);
  ctx.save();
  ctx.strokeStyle = inZone ? '#FACC15' : 'rgba(255,255,255,0.45)';
  if (inZone) {
    ctx.shadowColor = '#FACC15';
    ctx.shadowBlur = 20;
  }
  ctx.lineWidth = inZone ? 7 : 3;
  ctx.beginPath();
  ctx.arc(plateX, plateY, inZone ? 48 + Math.sin(time * 24) * 5 : 42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Pitcher's dirt mound & rubber
  ctx.fillStyle = '#92400E';
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.45, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(w / 2 - 10, h * 0.45 - 2, 20, 4);

  // Incoming pitch
  if (state.pitchActive) {
    // The pitch is what the batter times a swing against: it glides at the screen's frame rate.
    const z = glide('pitch-z', Number(state.pitchZ ?? 1), undefined, 0.5);
    const px = glide('pitch-x', Number(state.pitchX ?? 0.5), undefined, 0.3) * w;
    const py = h * 0.45 + ((1 - z) * (plateY - h * 0.45)) / 0.85;
    const r = Math.max(6, 7 + (1 - z) * 21);
    const isGolden = Boolean(state.isGolden);

    ctx.fillStyle = isGolden ? '#FACC15' : '#FFFFFF';
    ctx.strokeStyle = isGolden ? '#F97316' : '#DC2626';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Batters & flaming moonshot ball flights!
  const batters = (state.batters as Array<Record<string, unknown>>) || [];
  batters.forEach((b, idx) => {
    const side = idx % 2 === 0 ? -1 : 1;
    const row = Math.floor(idx / 2);
    const bx = w / 2 + side * (128 + row * 96);
    const by = h * 0.83 - row * 24;
    drawPlayerToken(ctx, bx, by, 22, String(b.color), String(b.name), {
      playerId: String(b.playerId),
      meta,
      highlight: Number(b.swingAnim) > 0,
      badge: String(b.lastCallout || '') || undefined,
    });

    // The bat copies the player's phone live. Touch players and bots get a stance with a slow
    // waggle, and a full sweep when the server says they swung.
    const swingLeft = Number(b.swingAnim) || 0;
    let cannedAxis = axisFromAngles(-side * 0.5 + Math.sin(time * 2.3 + idx * 1.7) * 0.1, 1.12 + Math.sin(time * 1.6 + idx) * 0.05);
    let cannedSpeed = 0;
    if (swingLeft > 0) {
      const u = 1 - Math.min(1, swingLeft / 0.4);
      cannedAxis = axisFromAngles(-side * (2.0 - u * 4.1), 0.5 - Math.sin(u * Math.PI) * 0.42);
      cannedSpeed = 900;
    }
    const batPose = heldPose(String(b.playerId), { axis: cannedAxis, speed: cannedSpeed });
    drawBat(ctx, bx - side * 30, by - 6, batPose, Math.max(58, h * 0.15), String(b.color), {
      glow: inZone && !b.ballFlight,
      trailKey: `bat:${String(b.playerId)}`,
    });

    const flight = b.ballFlight as { x: number; y: number; isHr: boolean } | null;
    if (flight) {
      const fx = flight.x * w;
      const fy = flight.y * h;
      ctx.save();
      ctx.strokeStyle = flight.isHr ? '#FACC15' : String(b.color);
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = flight.isHr ? 14 : 4;
      ctx.lineWidth = flight.isHr ? 6 : 3;
      ctx.beginPath();
      ctx.moveTo(plateX, plateY);
      ctx.quadraticCurveTo((plateX + fx) / 2, Math.min(plateY, fy) - 80, fx, fy);
      ctx.stroke();
      ctx.fillStyle = flight.isHr ? '#FEF08A' : '#FFFFFF';
      ctx.beginPath();
      ctx.arc(fx, fy, flight.isHr ? 12 : 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });

  drawCalloutPill(
    ctx,
    w / 2,
    46,
    `PITCH ${state.pitchNumber}/${state.totalPitches} · ${String(state.pitchName || '')}`,
    Boolean(state.isGolden) ? '#FACC15' : 'rgba(15,23,42,0.88)',
    Boolean(state.isGolden) ? '#0F172A' : '#FFFFFF'
  );
}
