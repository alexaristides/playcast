import { drawCalloutPill, drawLayeredPine, drawPlayerToken, drawRoundedRect, type PlayerMetaMap } from './renderUtils';
import {
  axisFromAngles,
  drawBat,
  drawBowlingArmAndBall,
  drawClub,
  drawRacket,
  drawSportsTorsoAndArms,
  glide,
  heldPose,
  mirroredForFarSide,
  projectFromBehind,
} from './poseDraw';

export function renderBowling(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  const lanes = (state.lanes as Array<Record<string, unknown>>) || [];
  const activeBowlerId = String(state.activeBowlerId || lanes[0]?.playerId || '');
  const activeLane = lanes.find((l) => String(l.playerId) === activeBowlerId) ?? lanes[0];
  const maxFrames = Number(state.maxFrames || 4);
  const celebrating = Boolean(state.celebrating);
  const cheerText = String(state.cheerText || '');

  // Iconic Wii Sports Sunlit Resort Bowling Hall backdrop (bright sky-lit lounge + warm hardwood!)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0EA5E9');
  bg.addColorStop(0.18, '#7DD3FC');
  bg.addColorStop(0.24, '#1E3A8A');
  bg.addColorStop(0.55, '#1E293B');
  bg.addColorStop(1, '#0F172A');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Sunlit panoramic resort skylight windows & architectural ceiling beams
  const windowBand = ctx.createLinearGradient(0, 0, 0, h * 0.23);
  windowBand.addColorStop(0, 'rgba(224, 242, 254, 0.92)');
  windowBand.addColorStop(1, 'rgba(56, 189, 248, 0.45)');
  ctx.fillStyle = windowBand;
  ctx.fillRect(0, 0, w, h * 0.22);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo((w * i) / 6, 0);
    ctx.lineTo((w * i) / 6, h * 0.22);
    ctx.stroke();
  }
  // Crisp resort hall divider trim
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, h * 0.215, w, 8);

  if (!activeLane) return;

  const pid = String(activeLane.playerId);
  const color = String(activeLane.color || '#2563EB');
  const name = String(activeLane.name || 'Bowler');
  const frameNum = Number(activeLane.frame || 1);
  const ballInFrame = Number(activeLane.ballInFrame || 1);
  const isHolding = Boolean(activeLane.holding);
  const isSweeping = Boolean(activeLane.sweeping);
  const ball = activeLane.ball as { active: boolean; x: number; y: number };

  const cx = w * 0.5;
  const topY = h * 0.23;
  const foulY = h * 0.78;
  const botY = h * 0.99;
  const laneH = foulY - topY;
  const topW = Math.min(w * 0.27, 360);
  const foulW = Math.min(w * 0.54, 720);
  const approachW = foulW * 1.18;

  // Decorative neighboring alleys left & right for genuine Wii Sports Bowling Hall depth!
  for (const side of [-1, 1]) {
    const nTopX = cx + side * (topW * 1.28);
    const nBotX = cx + side * (foulW * 1.16);
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#C9975B';
    ctx.beginPath();
    ctx.moveTo(nTopX - topW * 0.42, topY + 6);
    ctx.lineTo(nTopX + topW * 0.42, topY + 6);
    ctx.lineTo(nBotX + foulW * 0.44, botY);
    ctx.lineTo(nBotX - foulW * 0.44, botY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Deep recessed left & right gutters
  ctx.fillStyle = '#060B17';
  ctx.beginPath();
  ctx.moveTo(cx - topW * 0.64, topY);
  ctx.lineTo(cx + topW * 0.64, topY);
  ctx.lineTo(cx + foulW * 0.61, foulY);
  ctx.lineTo(cx + approachW * 0.56, botY);
  ctx.lineTo(cx - approachW * 0.56, botY);
  ctx.lineTo(cx - foulW * 0.61, foulY);
  ctx.closePath();
  ctx.fill();

  // Warm hardwood approach deck (behind foul line)
  const approachGrad = ctx.createLinearGradient(cx, foulY, cx, botY);
  approachGrad.addColorStop(0, '#C78E50');
  approachGrad.addColorStop(1, '#8A5628');
  ctx.fillStyle = approachGrad;
  ctx.beginPath();
  ctx.moveTo(cx - foulW * 0.55, foulY);
  ctx.lineTo(cx + foulW * 0.55, foulY);
  ctx.lineTo(cx + approachW * 0.55, botY);
  ctx.lineTo(cx - approachW * 0.55, botY);
  ctx.closePath();
  ctx.fill();

  // Main lacquered honey-maple bowling alley!
  const wood = ctx.createLinearGradient(cx, topY, cx, foulY);
  wood.addColorStop(0, '#A96F36');
  wood.addColorStop(0.18, '#DDA96D');
  wood.addColorStop(0.58, '#F5D5A6');
  wood.addColorStop(1, '#E2B47A');
  ctx.fillStyle = wood;
  ctx.beginPath();
  ctx.moveTo(cx - topW / 2, topY);
  ctx.lineTo(cx + topW / 2, topY);
  ctx.lineTo(cx + foulW / 2, foulY);
  ctx.lineTo(cx - foulW / 2, foulY);
  ctx.closePath();
  ctx.fill();

  // Glossy oil-pattern specular reflection strip
  const sheen = ctx.createLinearGradient(cx - topW * 0.25, topY, cx + foulW * 0.2, foulY);
  sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.20)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.moveTo(cx - topW * 0.22, topY);
  ctx.lineTo(cx + topW * 0.22, topY);
  ctx.lineTo(cx + foulW * 0.26, foulY);
  ctx.lineTo(cx - foulW * 0.26, foulY);
  ctx.closePath();
  ctx.fill();

  // Perspective maple plank boards (39-board bowling alley feel!)
  ctx.strokeStyle = 'rgba(120, 62, 18, 0.20)';
  ctx.lineWidth = 1;
  for (let b = -7; b <= 7; b++) {
    ctx.beginPath();
    ctx.moveTo(cx + (b / 15) * topW, topY);
    ctx.lineTo(cx + (b / 15) * foulW, foulY);
    ctx.stroke();
  }

  // Perspective mapping helper: lx in -1..1 across lane, ly in 0 (foul) -> 1 (pin deck)
  const mapLane = (lx: number, ly: number) => {
    const py = foulY - ly * laneH;
    const wAtY = foulW + (topW - foulW) * ly;
    const px = cx + lx * (wAtY * 0.56);
    const scale = 1 - ly * 0.44;
    return { px, py, scale };
  };

  // Classic 7 dark-maple aiming chevrons & foul line!
  ctx.fillStyle = 'rgba(92, 42, 12, 0.55)';
  for (const ax of [-0.52, -0.35, -0.18, 0, 0.18, 0.35, 0.52]) {
    const pt = mapLane(ax, 0.28 - Math.abs(ax) * 0.08);
    const sz = 7 * pt.scale;
    ctx.beginPath();
    ctx.moveTo(pt.px, pt.py - sz * 1.3);
    ctx.lineTo(pt.px - sz * 0.7, pt.py + sz * 0.6);
    ctx.lineTo(pt.px + sz * 0.7, pt.py + sz * 0.6);
    ctx.closePath();
    ctx.fill();
  }

  // Foul line crimson stripe + approach stance dots
  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - foulW * 0.52, foulY);
  ctx.lineTo(cx + foulW * 0.52, foulY);
  ctx.stroke();
  ctx.fillStyle = '#334155';
  for (const dx of [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45]) {
    const pt = mapLane(dx, -0.06);
    ctx.beginPath();
    ctx.arc(pt.px, pt.py, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Glowing active-player LED gutter rails
  ctx.save();
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - topW / 2, topY);
  ctx.lineTo(cx - foulW / 2, foulY);
  ctx.moveTo(cx + topW / 2, topY);
  ctx.lineTo(cx + foulW / 2, foulY);
  ctx.stroke();
  ctx.restore();

  // Recessed pinsetter hood & dark pin pit
  ctx.fillStyle = 'rgba(2,6,23,0.72)';
  ctx.fillRect(cx - topW * 0.62, topY - 12, topW * 1.24, 34);
  drawRoundedRect(ctx, cx - topW * 0.64, topY - 40, topW * 1.28, 36, 12);
  const hoodG = ctx.createLinearGradient(cx, topY - 40, cx, topY);
  hoodG.addColorStop(0, '#1E293B');
  hoodG.addColorStop(1, '#090F1E');
  ctx.fillStyle = hoodG;
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Pin deck spotlight glow
  const pinGlow = ctx.createRadialGradient(cx, topY + 26, 10, cx, topY + 26, topW * 0.58);
  pinGlow.addColorStop(0, 'rgba(254,249,195,0.28)');
  pinGlow.addColorStop(1, 'rgba(254,249,195,0)');
  ctx.fillStyle = pinGlow;
  ctx.fillRect(cx - topW * 0.6, topY, topW * 1.2, 110);

  // Wii Sports dotted lane aim & hook trajectory guide while waiting to roll!
  const aimX = glide(`bowl-aim:${pid}`, Number(activeLane.aimX || 0), undefined, 0.5);
  const spin = Number(activeLane.spin || 0);
  const liveBowlerPose = heldPose(pid, { axis: axisFromAngles(0, 0.14 + Math.sin(time * 1.8) * 0.04) });
  const previewSpin = liveBowlerPose.live && isHolding ? Math.max(-1, Math.min(1, liveBowlerPose.face[0] * 1.15)) : spin;

  if (!ball.active && !activeLane.done && !isSweeping) {
    const p0 = mapLane(aimX, 0.02);
    const pm = mapLane(aimX + previewSpin * 0.1, 0.42);
    const p1 = mapLane(aimX + previewSpin * 0.28, 0.78);
    ctx.save();
    ctx.strokeStyle = isHolding ? '#FACC15' : '#38BDF8';
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 10;
    ctx.setLineDash([12, 9]);
    ctx.lineWidth = isHolding ? 5 : 4;
    ctx.beginPath();
    ctx.moveTo(p0.px, p0.py);
    ctx.quadraticCurveTo(pm.px, pm.py, p1.px, p1.py);
    ctx.stroke();
    // Target arrow tip near the head pin
    ctx.setLineDash([]);
    ctx.fillStyle = isHolding ? '#FACC15' : '#38BDF8';
    ctx.beginPath();
    ctx.moveTo(p1.px, p1.py - 12);
    ctx.lineTo(p1.px - 9, p1.py + 5);
    ctx.lineTo(p1.px + 9, p1.py + 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // HUGE 3D-shaded bowling pins (drawn back-to-front so front pins overlap cleanly!)
  const pins = ((activeLane.pins as Array<{ x: number; y: number; standing: boolean; rot: number }>) || []).slice().sort((a, b) => b.y - a.y);
  for (const pin of pins) {
    const { px, py, scale } = mapLane(pin.x, pin.y);
    ctx.save();
    ctx.translate(px, py);
    if (!pin.standing) {
      ctx.rotate(pin.rot || 1.2);
      ctx.globalAlpha = 0.78;
    }
    const pr = Math.max(9, 20 * scale);
    // Ground contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(0, pr * 1.15, pr * 0.72, pr * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sculpted classic bowling pin silhouette (belly + tapered neck + rounded head)
    const pg = ctx.createRadialGradient(-pr * 0.28, -pr * 0.25, 1, 0, 0, pr * 1.5);
    pg.addColorStop(0, '#FFFFFF');
    pg.addColorStop(0.68, '#E2E8F0');
    pg.addColorStop(1, '#94A3B8');
    ctx.fillStyle = pg;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-pr * 0.44, pr * 1.15);
    ctx.quadraticCurveTo(-pr * 0.7, pr * 0.35, -pr * 0.32, -pr * 0.35);
    ctx.quadraticCurveTo(-pr * 0.42, -pr * 0.95, 0, -pr * 1.18);
    ctx.quadraticCurveTo(pr * 0.42, -pr * 0.95, pr * 0.32, -pr * 0.35);
    ctx.quadraticCurveTo(pr * 0.7, pr * 0.35, pr * 0.44, pr * 1.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Iconic crimson double neck stripes
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(-pr * 0.34, -pr * 0.56, pr * 0.68, pr * 0.17);
    ctx.fillRect(-pr * 0.32, -pr * 0.28, pr * 0.64, pr * 0.13);
    ctx.restore();
  }

  // Mechanical pinsetter sweep bar when clearing fallen pins between rolls!
  if (isSweeping) {
    const sweepY = topY + 34 + Math.sin(time * 9) * 16;
    ctx.save();
    drawRoundedRect(ctx, cx - topW * 0.56, sweepY, topW * 1.12, 16, 6);
    ctx.fillStyle = '#1E293B';
    ctx.fill();
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  // Rolling glossy pearl bowling ball down the full-screen lane!
  if (ball.active) {
    const pos = mapLane(glide(`bowl-x:${pid}`, ball.x, undefined, 0.3), glide(`bowl-y:${pid}`, ball.y, undefined, 0.3));
    const br = Math.max(13, 34 * pos.scale);

    // Dynamic velocity comet trail
    const trailG = ctx.createLinearGradient(pos.px, pos.py, pos.px, pos.py + 90 * pos.scale);
    trailG.addColorStop(0, `${color}AA`);
    trailG.addColorStop(1, `${color}00`);
    ctx.fillStyle = trailG;
    ctx.beginPath();
    ctx.moveTo(pos.px - br * 0.72, pos.py);
    ctx.lineTo(pos.px + br * 0.72, pos.py);
    ctx.lineTo(pos.px + br * 0.25, pos.py + 90 * pos.scale);
    ctx.lineTo(pos.px - br * 0.25, pos.py + 90 * pos.scale);
    ctx.closePath();
    ctx.fill();

    // Contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(pos.px, pos.py + br * 0.85, br * 0.92, br * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pearl marble shading
    const ballGrad = ctx.createRadialGradient(pos.px - br * 0.34, pos.py - br * 0.36, br * 0.08, pos.px, pos.py, br);
    ballGrad.addColorStop(0, '#FFFFFF');
    ballGrad.addColorStop(0.28, color);
    ballGrad.addColorStop(0.84, '#0F172A');
    ballGrad.addColorStop(1, '#020617');
    ctx.fillStyle = ballGrad;
    ctx.beginPath();
    ctx.arc(pos.px, pos.py, br, 0, Math.PI * 2);
    ctx.fill();

    // Spinning finger holes
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    for (let k = 0; k < 3; k++) {
      const ang = time * 18 + k * 0.75;
      ctx.beginPath();
      ctx.arc(pos.px + Math.cos(ang) * br * 0.38, pos.py + Math.sin(ang) * br * 0.34, Math.max(2, br * 0.1), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // HERO ACTIVE BOWLER IN THE FOREGROUND APPROACH — 1:1 LIVE ARM & BALL MIRROR!
  const approachPt = mapLane(aimX, -0.14);
  const bowlerScale = Math.max(0.95, Math.min(1.45, h / 620));
  const bowlerX = approachPt.px - 28 * bowlerScale;
  const bowlerY = Math.min(h - 68 * bowlerScale, foulY + 52 * bowlerScale);
  const { headX, headY } = drawBowlingArmAndBall(ctx, bowlerX, bowlerY, bowlerScale, liveBowlerPose, color, {
    holding: isHolding,
    spin: previewSpin,
    showBall: !ball.active && !activeLane.done,
    trailKey: `bowl-arm:${pid}`,
  });
  drawPlayerToken(ctx, headX, headY, 27 * bowlerScale, color, name, {
    playerId: pid,
    meta,
    highlight: isHolding || celebrating,
  });

  // Live Wii Motion tracking badge next to bowler
  if (liveBowlerPose.live && !ball.active) {
    drawCalloutPill(
      ctx,
      bowlerX - 66 * bowlerScale,
      bowlerY - 62 * bowlerScale,
      isHolding ? 'SWING & LET GO!' : 'LIVE ARM TRACKING',
      isHolding ? '#FACC15' : 'rgba(16,185,129,0.9)',
      '#0F172A'
    );
  }

  // Waiting players cheering cleanly along left & right bowling lounge panels (zero badge overlap even at 8 players!)
  const others = lanes.filter((l) => String(l.playerId) !== pid);
  others.forEach((o, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    const sx = side < 0 ? w * 0.085 : w * 0.915;
    const hop = celebrating || cheerText ? Math.abs(Math.sin(time * 12 + i)) * 10 : Math.sin(time * 2.5 + i) * 2;
    const sy = h * 0.30 + row * 118 - hop;
    const isNext = Boolean(o.isOnDeck);
    drawPlayerToken(ctx, sx, sy, 20, String(o.color), String(o.name), {
      playerId: String(o.playerId),
      meta,
      highlight: isNext,
      badge: isNext ? 'UP NEXT' : `${scores[String(o.playerId)] ?? 0} pts`,
    });
  });

  // AUTHENTIC OVERHEAD WII SPORTS DIGITAL BOWLING SCOREBOARD!
  const boardW = Math.min(w - 36, 760);
  const boardX = cx - boardW / 2;
  const boardY = 14;
  const boardH = 92;
  ctx.save();
  drawRoundedRect(ctx, boardX, boardY, boardW, boardH, 18);
  const sbGrad = ctx.createLinearGradient(boardX, boardY, boardX, boardY + boardH);
  sbGrad.addColorStop(0, 'rgba(15, 23, 42, 0.94)');
  sbGrad.addColorStop(1, 'rgba(2, 6, 23, 0.92)');
  ctx.fillStyle = sbGrad;
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Active bowler header + frame boxes
  ctx.fillStyle = color;
  drawRoundedRect(ctx, boardX + 10, boardY + 10, 178, boardH - 20, 12);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 11px "Fredoka", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('NOW BOWLING', boardX + 20, boardY + 29);
  ctx.font = '800 18px "Fredoka", sans-serif';
  ctx.fillText(name.slice(0, 11), boardX + 20, boardY + 51);
  ctx.fillStyle = '#FEF08A';
  ctx.font = '800 13px "Fredoka", sans-serif';
  ctx.fillText(`F${frameNum}/${maxFrames} · Ball ${ballInFrame}`, boardX + 20, boardY + 71);

  const history = (activeLane.frameHistory as Array<{ b1: string; b2: string; total: number | null }>) || [];
  const boxAreaX = boardX + 200;
  const totalBoxW = 94;
  const boxAreaW = boardW - 214 - totalBoxW;
  const fCount = Math.max(1, maxFrames);
  const fW = boxAreaW / fCount;

  for (let i = 0; i < fCount; i++) {
    const fx = boxAreaX + i * fW;
    const isCur = i + 1 === frameNum && !activeLane.done;
    const fh = history[i] ?? { b1: '', b2: '', total: null };
    drawRoundedRect(ctx, fx + 3, boardY + 10, fW - 6, boardH - 20, 10);
    ctx.fillStyle = isCur ? 'rgba(250, 204, 21, 0.18)' : 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = isCur ? '#FACC15' : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = isCur ? 2.2 : 1;
    ctx.stroke();

    // Frame label
    ctx.fillStyle = i + 1 === maxFrames && maxFrames > 1 ? '#FDE047' : 'rgba(255,255,255,0.6)';
    ctx.font = '800 10px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(i + 1 === maxFrames && maxFrames > 1 ? `F${i + 1} · 2x` : `FRAME ${i + 1}`, fx + fW / 2, boardY + 24);

    // Ball 1 & Ball 2 mini boxes
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 16px "Fredoka", sans-serif';
    ctx.fillText(fh.b1 || (isCur && ballInFrame === 1 ? '•' : ''), fx + fW * 0.34, boardY + 46);
    ctx.fillStyle = fh.b2 === '/' ? '#34D399' : '#E2E8F0';
    ctx.fillText(fh.b2 || (isCur && ballInFrame === 2 ? '•' : ''), fx + fW * 0.68, boardY + 46);

    // Running frame total
    ctx.fillStyle = '#FDE047';
    ctx.font = '800 15px "Fredoka", sans-serif';
    ctx.fillText(fh.total !== null ? String(fh.total) : '—', fx + fW / 2, boardY + 71);
  }

  // Total Score Box
  const tx = boardX + boardW - totalBoxW - 6;
  drawRoundedRect(ctx, tx, boardY + 10, totalBoxW, boardH - 20, 12);
  ctx.fillStyle = 'rgba(250, 204, 21, 0.2)';
  ctx.fill();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#FDE047';
  ctx.font = '800 11px "Fredoka", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TOTAL', tx + totalBoxW / 2, boardY + 30);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 28px "Titan One", "Fredoka", sans-serif';
  ctx.fillText(String(scores[pid] ?? 0), tx + totalBoxW / 2, boardY + 66);
  ctx.restore();

  // Giant Wii Sports Strike / Spare / Gutter callout banner!
  if (activeLane.banner) {
    const bannerTxt = String(activeLane.banner);
    const isBig = bannerTxt.includes('STRIKE') || bannerTxt.includes('SPARE');
    drawCalloutPill(ctx, cx, topY + laneH * 0.36, bannerTxt, isBig ? '#FACC15' : '#FFFFFF', '#0F172A');
  }
  if (cheerText) {
    drawCalloutPill(ctx, cx, h * 0.25, cheerText, '#38BDF8', '#0F172A');
  }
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
  // Bright Sunny Wii Sports Grand Slam Tennis Stadium!
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.2);
  sky.addColorStop(0, '#0284C7');
  sky.addColorStop(0.65, '#38BDF8');
  sky.addColorStop(1, '#BAE6FD');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.16);

  // Fluffy daylight clouds above the tennis stadium
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  for (let i = 0; i < 4; i++) {
    const cx0 = ((i * 360 + time * 8) % (w + 200)) - 100;
    const cy0 = 24 + (i % 2) * 14;
    ctx.beginPath();
    ctx.arc(cx0, cy0, 18, 0, Math.PI * 2);
    ctx.arc(cx0 + 18, cy0 - 5, 22, 0, Math.PI * 2);
    ctx.arc(cx0 + 38, cy0 + 2, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sunlit bright-blue court stadium apron
  const bg = ctx.createLinearGradient(0, h * 0.11, 0, h);
  bg.addColorStop(0, '#0284C7');
  bg.addColorStop(0.4, '#0EA5E9');
  bg.addColorStop(1, '#0369A1');
  ctx.fillStyle = bg;
  ctx.fillRect(0, h * 0.11, w, h * 0.89);

  // Sunlit Wii Sports tiered stadium bleachers & vibrant cheering crowd!
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(0, h * 0.055, w, h * 0.068);
  ctx.fillStyle = '#1D4ED8';
  ctx.fillRect(0, h * 0.115, w, 7);
  const cheerText = String(state.cheerText || '');
  const fanPalette = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#EC4899', '#FFFFFF'];
  for (let i = 0; i < 56; i++) {
    const bounce = cheerText ? Math.abs(Math.sin(time * 13 + i)) * 5 : Math.sin(time * 2.5 + i) * 1;
    ctx.fillStyle = fanPalette[i % fanPalette.length];
    ctx.beginPath();
    ctx.arc(14 + i * (w / 56), h * 0.08 + (i % 2) * 9 - bounce, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Perspective emerald court with mowed grass stripes
  const padX = w * 0.12;
  const topY = h * 0.12;
  const botY = h * 0.92;
  const topInset = w * 0.11;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(padX + topInset, topY);
  ctx.lineTo(w - padX - topInset, topY);
  ctx.lineTo(w - padX, botY);
  ctx.lineTo(padX, botY);
  ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,0.38)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#059669';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.clip();

  for (let s = 0; s < 10; s++) {
    if (s % 2 === 0) continue;
    const sy = topY + (s / 10) * (botY - topY);
    const sh = (botY - topY) / 10;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.26)';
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

  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(w / 2, topY + (botY - topY) * 0.24);
  ctx.lineTo(w / 2, botY - (botY - topY) * 0.24);
  ctx.moveTo(padX + topInset * 0.76, topY + (botY - topY) * 0.24);
  ctx.lineTo(w - padX - topInset * 0.76, topY + (botY - topY) * 0.24);
  ctx.moveTo(padX + topInset * 0.24, botY - (botY - topY) * 0.24);
  ctx.lineTo(w - padX - topInset * 0.24, botY - (botY - topY) * 0.24);
  ctx.stroke();

  const teamScores = (state.teamScores as [number, number]) || [0, 0];
  drawCalloutPill(ctx, w * 0.095, h * 0.24, `TEAM B · ${teamScores[1]}`, '#0F172A', '#38BDF8');
  drawCalloutPill(ctx, w * 0.095, h * 0.76, `TEAM A · ${teamScores[0]}`, '#0F172A', '#FB7185');

  const ball = state.ball as {
    x: number;
    y: number;
    z: number;
    startX?: number;
    startY?: number;
    targetX?: number;
    targetY?: number;
    targetPlayerId: string;
    serverId?: string;
    servePhase?: string;
    tossProgress?: number;
    bounced?: boolean;
    bounceX?: number;
    bounceY?: number;
    isSmash: boolean;
    isLob?: boolean;
    shotType?: string;
    speedMph?: number;
    rally: number;
    inWindow: boolean;
    sweetSpot?: boolean;
  };
  const allPlayers = (state.players as Array<Record<string, unknown>>) || [];
  const onCourtPlayers = allPlayers.filter((p) => p.onCourt !== false);
  const benchPlayers = allPlayers.filter((p) => p.onCourt === false);

  drawCalloutPill(ctx, w * 0.9, h * 0.2, `RALLY ${ball?.rally ?? 1}`, ball?.isSmash ? '#F97316' : '#FACC15', '#0F172A');
  if (ball?.speedMph) {
    const shotCol =
      ball.shotType === 'smash' || ball.shotType === 'power_serve'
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
      `${ball.speedMph} MPH · ${(ball.shotType || 'flat').replace('_', ' ').toUpperCase()}`,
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

  // Bounce chalk ring on court so players see the exact Wii Sports first bounce!
  if (ball?.bounced && typeof ball.bounceX === 'number' && typeof ball.bounceY === 'number') {
    const bp = mapCourt(ball.bounceX, ball.bounceY);
    ctx.save();
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.75)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(bp.px, bp.py + 8, 22, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Glowing Landing Target Spot on court
  if (ball && ball.servePhase === 'rally' && typeof ball.targetX === 'number' && typeof ball.targetY === 'number') {
    const lp = mapCourt(ball.targetX, ball.targetY);
    const pulse = 1 + Math.sin(time * 12) * 0.14;
    ctx.save();
    ctx.strokeStyle = ball.isSmash ? '#FACC15' : ball.shotType === 'slice' ? '#38BDF8' : '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.ellipse(lp.px, lp.py + 8, 28 * pulse, 14 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Helper to render one articulated Wii Sports Tennis player with cross-body 1:1 live racket!
  const drawCourtPlayer = (pl: Record<string, unknown>) => {
    const pid = String(pl.playerId);
    const { px, py } = mapCourt(
      glide(`tennis-x:${pid}`, Number(pl.x), undefined, 0.3),
      glide(`tennis-y:${pid}`, Number(pl.y), undefined, 0.3)
    );
    const farSide = Number(pl.y) < 0.5;
    const isTarget = Boolean(pl.isTarget);
    const isServer = Boolean(pl.isServer);
    const bodyScale = (farSide ? 0.78 : 1.18) * Math.max(0.75, Math.min(1.22, h / 700));
    const color = String(pl.color);

    if (isTarget) {
      const pulse = 1 + Math.sin(time * 14) * 0.12;
      ctx.save();
      ctx.strokeStyle = ball?.sweetSpot ? '#FACC15' : ball?.inWindow ? '#34D399' : '#38BDF8';
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = ball?.sweetSpot ? 20 : 10;
      ctx.lineWidth = ball?.sweetSpot ? 6.5 : 4;
      ctx.beginPath();
      ctx.ellipse(px, py + 26 * bodyScale, 52 * bodyScale * pulse, 22 * bodyScale * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const swing = Number(pl.swingAnim || 0);
    const isBackhand = String(pl.lastStroke || 'forehand') === 'backhand';
    const sideSign = isBackhand ? -1 : 1;

    const racketCanned =
      swing > 0
        ? { axis: axisFromAngles(-sideSign * 1.35, 0.15), face: [0, 0.2, -1] as [number, number, number], speed: 750 }
        : {
            axis: axisFromAngles(sideSign * 0.42 + Math.sin(time * 2.2 + px) * 0.06, 0.95),
            face: [0, 0.2, -1] as [number, number, number],
            speed: 0,
          };
    let racketPose = heldPose(pid, racketCanned);
    if (racketPose.live && farSide) racketPose = mirroredForFarSide(racketPose);

    // Cross-body real-time hand tracking: moving your phone right -> forehand, left -> backhand, high -> overhead!
    let handX: number;
    let handY: number;
    let armSide: 1 | -1;
    if (racketPose.live) {
      const crossX = Math.max(-1, Math.min(1, racketPose.axis[0] * 1.25));
      const liftY = Math.max(-0.5, Math.min(1, racketPose.axis[1]));
      // Keep racket clearly outside torso silhouette even when held upright at center!
      const minSideOffset = (crossX >= -0.1 ? 1 : -1) * 24 * bodyScale;
      handX = px + (Math.abs(crossX * 44 * bodyScale) > 22 * bodyScale ? crossX * 44 * bodyScale : minSideOffset);
      handY = py - 8 * bodyScale - liftY * 24 * bodyScale;
      armSide = handX >= px ? 1 : -1;
    } else {
      armSide = sideSign > 0 ? 1 : -1;
      handX = px + sideSign * 34 * bodyScale;
      handY = py - 14 * bodyScale;
    }

    if (swing > 0 || (racketPose.live && racketPose.speed > 150)) {
      ctx.save();
      ctx.translate(handX, handY);
      ctx.strokeStyle = ball?.isSmash ? 'rgba(250, 204, 21, 0.92)' : 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = (ball?.isSmash ? 9 : 7) * bodyScale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (isBackhand || (racketPose.live && armSide < 0)) ctx.arc(8, 0, 42 * bodyScale, Math.PI * 0.72, Math.PI * 1.88);
      else ctx.arc(-8, 0, 42 * bodyScale, -Math.PI * 0.88, Math.PI * 0.28);
      ctx.stroke();
      ctx.restore();
    }

    const { headX, headY } = drawSportsTorsoAndArms(ctx, px, py + 4 * bodyScale, bodyScale, color, {
      handX,
      handY,
      armSide,
      lean: racketPose.live ? racketPose.axis[0] * 0.18 : sideSign * 0.1,
    });

    const racketLen = Math.max(54, h * (farSide ? 0.105 : 0.148));
    drawRacket(ctx, handX, handY, racketPose, racketLen, color, {
      glow: (isTarget && Boolean(ball?.sweetSpot)) || (isServer && ball?.servePhase === 'tossed'),
      trailKey: racketPose.live ? `racket:${pid}` : undefined,
    });

    drawPlayerToken(ctx, headX, headY, 21 * bodyScale, color, String(pl.name), {
      playerId: pid,
      meta,
      highlight: (isTarget && Boolean(ball?.inWindow)) || isServer,
      badge: String(pl.lastCallout || '') || (isServer && ball?.servePhase === 'toss_wait' ? 'SERVE!' : undefined),
    });
  };

  // Draw FAR-side players behind the net first
  for (const pl of onCourtPlayers.filter((p) => Number(p.y) < 0.5)) {
    drawCourtPlayer(pl);
  }

  // 3D Woven Tennis Net with posts & shadow
  const midY = (topY + botY) / 2;
  const netL = padX + topInset * 0.42;
  const netR = w - padX - topInset * 0.42;
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(netL, midY + 2, netR - netL, 11);
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.fillRect(netL, midY - 20, netR - netL, 20);
  ctx.strokeStyle = 'rgba(255,255,255,0.38)';
  ctx.lineWidth = 1;
  for (let gx = netL; gx <= netR; gx += 16) {
    ctx.beginPath();
    ctx.moveTo(gx, midY - 20);
    ctx.lineTo(gx, midY);
    ctx.stroke();
  }
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(netL, midY - 20);
  ctx.lineTo(netR, midY - 20);
  ctx.stroke();
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(netL - 5, midY - 26, 10, 30);
  ctx.fillRect(netR - 5, midY - 26, 10, 30);

  // Draw NEAR-side players in front of the net (authentic Wii Sports depth!)
  for (const pl of onCourtPlayers.filter((p) => Number(p.y) >= 0.5)) {
    drawCourtPlayer(pl);
  }

  // Sleek translucent Sideline Bench card for 5–8 player rotation (zero overlap!)
  if (benchPlayers.length > 0) {
    const bx = w - 166;
    const by = h * 0.42;
    const bh = 34 + benchPlayers.length * 36;
    ctx.save();
    drawRoundedRect(ctx, bx, by, 150, bh, 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    ctx.font = '800 11px "Fredoka", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('NEXT POINT UP', bx + 12, by + 20);
    benchPlayers.forEach((bp, idx) => {
      const ry = by + 38 + idx * 34;
      ctx.fillStyle = String(bp.color);
      ctx.beginPath();
      ctx.arc(bx + 18, ry + 2, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 12px "Fredoka", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(String(bp.name).slice(0, 9), bx + 30, ry + 5);
      ctx.textAlign = 'right';
      ctx.fillStyle = Number(bp.side) === 0 ? '#FB7185' : '#38BDF8';
      ctx.font = '800 10px "Nunito", sans-serif';
      ctx.fillText(Number(bp.side) === 0 ? 'TEAM A' : 'TEAM B', bx + 140, ry + 5);
    });
    ctx.restore();
  }

  // Ball flight ribbon, serve toss peak ring, shadow & aura
  if (ball) {
    const { px, py } = mapCourt(glide('tennis-ball-x', ball.x, undefined, 0.25), glide('tennis-ball-y', ball.y, undefined, 0.25));
    const lift = glide('tennis-ball-z', ball.z, undefined, 0.5) * 180;

    if (ball.servePhase === 'tossed') {
      const peak = (ball.tossProgress ?? 0) >= 0.34 && (ball.tossProgress ?? 0) <= 0.7;
      ctx.save();
      ctx.strokeStyle = peak ? '#FACC15' : '#38BDF8';
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = peak ? 22 : 10;
      ctx.lineWidth = peak ? 5 : 3;
      ctx.beginPath();
      ctx.arc(px, py - lift, peak ? 28 : 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      if (peak) drawCalloutPill(ctx, px, py - lift - 36, 'SMASH NOW!', '#FACC15', '#0F172A');
    }

    if (ball.servePhase === 'rally' && typeof ball.startX === 'number' && typeof ball.startY === 'number') {
      const sp = mapCourt(ball.startX, ball.startY);
      const trailCol =
        ball.shotType === 'smash' || ball.shotType === 'power_serve'
          ? 'rgba(250,204,21,0.62)'
          : ball.shotType === 'topspin'
          ? 'rgba(249,115,22,0.5)'
          : ball.shotType === 'slice'
          ? 'rgba(56,189,248,0.55)'
          : ball.shotType === 'lob'
          ? 'rgba(192,132,252,0.52)'
          : 'rgba(190,242,100,0.42)';
      ctx.save();
      ctx.strokeStyle = trailCol;
      ctx.lineWidth = ball.isSmash ? 10 : 6;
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
          ? ['rgba(253,224,71,0.92)', 'rgba(249,115,22,0)']
          : ball.shotType === 'slice'
          ? ['rgba(56,189,248,0.85)', 'rgba(56,189,248,0)']
          : ['rgba(251,146,60,0.85)', 'rgba(251,146,60,0)'];
      const aura = ctx.createRadialGradient(px, py - lift, 4, px, py - lift, 32);
      aura.addColorStop(0, auraCol[0]);
      aura.addColorStop(1, auraCol[1]);
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(px, py - lift, 32, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = ball.isSmash ? '#FDE047' : ball.shotType === 'slice' ? '#7DD3FC' : '#BEF264';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(px, py - lift, 11.5 + ball.z * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  if (cheerText) {
    drawCalloutPill(ctx, w / 2, h * 0.14, cheerText, '#38BDF8', '#0F172A');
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
  scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  const batters = (state.batters as Array<Record<string, unknown>>) || [];
  const activeBatterId = String(state.activeBatterId || batters[0]?.playerId || '');
  const activeBatter = batters.find((b) => String(b.playerId) === activeBatterId) ?? batters[0];
  const stage = String(state.stage || 'pitch');
  const windup = Number(state.windupProgress || 0);
  const inZone = Boolean(state.inZone);
  const sweetSpot = Boolean(state.sweetSpot);
  const isGolden = Boolean(state.isGolden);
  const fireworks = Boolean(state.fireworks);
  const cheerText = String(state.cheerText || '');
  const pitcher = (state.pitcher as { name?: string; avatarId?: string; color?: string } | undefined) ?? {};

  const cx = w * 0.5;
  const horizonY = h * 0.43; // Authentic Wii Sports eye-level horizon right at the outfield fence base!
  const plateX = cx;
  const plateY = h * 0.875;
  const moundX = cx;
  const moundY = h * 0.575;

  // 1. BRIGHT SUNNY WII SPORTS DAYLIGHT BLUE SKY + FLUFFY CUMULUS CLOUDS!
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, '#1D6FE8');
  sky.addColorStop(0.55, '#48A9FA');
  sky.addColorStop(1, '#C4EBFF');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizonY + 12);

  // Soft sunlit puffy white clouds drifting across the sky
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  for (let i = 0; i < 6; i++) {
    const cloudX = ((i * (w / 4.8) + time * (6 + (i % 3) * 2)) % (w + 260)) - 130;
    const cloudY = h * (0.065 + (i % 3) * 0.042);
    const cs = 0.85 + (i % 3) * 0.25;
    ctx.beginPath();
    ctx.arc(cloudX, cloudY, 24 * cs, 0, Math.PI * 2);
    ctx.arc(cloudX + 24 * cs, cloudY - 9 * cs, 30 * cs, 0, Math.PI * 2);
    ctx.arc(cloudX + 54 * cs, cloudY - 3 * cs, 26 * cs, 0, Math.PI * 2);
    ctx.arc(cloudX + 74 * cs, cloudY + 5 * cs, 18 * cs, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Daytime Stadium Streamers & Fireworks bursting above the upper deck on Home Runs!
  if (fireworks) {
    const bursts = [
      { bx: w * 0.2, by: h * 0.13, col: '#FACC15' },
      { bx: w * 0.8, by: h * 0.13, col: '#EF4444' },
      { bx: w * 0.34, by: h * 0.09, col: '#FFFFFF' },
      { bx: w * 0.66, by: h * 0.09, col: '#34D399' },
    ];
    for (const [bi, f] of bursts.entries()) {
      const phase = (time * 2.5 + bi * 0.28) % 1;
      const rad = 16 + phase * 76;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - phase);
      ctx.strokeStyle = f.col;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(f.bx + Math.cos(a) * rad * 0.42, f.by + Math.sin(a) * rad * 0.42);
        ctx.lineTo(f.bx + Math.cos(a) * rad, f.by + Math.sin(a) * rad);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 2. ICONIC CURVED BLUE-AND-WHITE WII SPORTS BALLPARK BOWL & STADIUM ROOF!
  const wallYAt = (nx: number) => horizonY - 22 + Math.pow((nx - 0.5) * 2, 2) * 34;

  // Upper Stadium Cantilever White Canopy Roof & Blue Facade
  ctx.save();
  ctx.fillStyle = '#E0F2FE';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.19);
  ctx.quadraticCurveTo(cx, h * 0.145, w, h * 0.19);
  ctx.lineTo(w, h * 0.24);
  ctx.quadraticCurveTo(cx, h * 0.19, 0, h * 0.24);
  ctx.closePath();
  ctx.fill();

  // Blue stadium deck structure & support ribs
  const bowlG = ctx.createLinearGradient(0, h * 0.21, 0, horizonY);
  bowlG.addColorStop(0, '#1D4ED8');
  bowlG.addColorStop(0.45, '#1E3A8A');
  bowlG.addColorStop(1, '#0F172A');
  ctx.fillStyle = bowlG;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.23);
  ctx.quadraticCurveTo(cx, h * 0.185, w, h * 0.23);
  ctx.lineTo(w, horizonY + 18);
  ctx.lineTo(0, horizonY + 18);
  ctx.closePath();
  ctx.fill();

  // Packed colorful Wii Sports Mii Crowd in tiered grandstand seats!
  const crowdPalette = ['#F8FAFC', '#FACC15', '#EF4444', '#38BDF8', '#34D399', '#FB923C', '#E879F9'];
  for (let row = 0; row < 4; row++) {
    const count = 64;
    for (let i = 0; i < count; i++) {
      const nx = (i + 0.5) / count;
      const baseRowY = wallYAt(nx) - 18 - row * 17;
      if (nx > 0.34 && nx < 0.66 && row >= 1) continue; // clear space for center-field batter's eye & scoreboard
      const hop = fireworks || cheerText ? Math.abs(Math.sin(time * 15 + i * 0.7 + row)) * 6 : Math.sin(time * 2.2 + i) * 0.8;
      ctx.fillStyle = crowdPalette[(i * 7 + row * 3) % crowdPalette.length];
      ctx.beginPath();
      ctx.arc(nx * w, baseRowY - hop, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Stadium Roof Light Banks (daylight white architectural towers)
  for (const lx of [w * 0.12, w * 0.88]) {
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(lx - 4, h * 0.08, 8, h * 0.15);
    drawRoundedRect(ctx, lx - 30, h * 0.055, 60, 22, 6);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Tall Iconic Yellow Left & Right Foul Poles!
  for (const px of [w * 0.045, w * 0.955]) {
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 2;
    ctx.fillRect(px - 3.5, h * 0.14, 7, horizonY - h * 0.12);
    ctx.strokeRect(px - 3.5, h * 0.14, 7, horizonY - h * 0.12);
  }
  ctx.restore();

  // 3. CENTER-FIELD GREEN BATTER'S EYE & WII SPORTS BROADCAST SCOREBOARD!
  const jw = Math.min(w * 0.48, 520);
  const jh = 98;
  const jx = cx - jw / 2;
  const jy = 14;
  ctx.save();
  // Support pillars connecting scoreboard to center-field wall
  ctx.fillStyle = '#065F46';
  ctx.fillRect(cx - jw * 0.42, jy + jh - 8, jw * 0.84, horizonY - (jy + jh) + 12);

  drawRoundedRect(ctx, jx, jy, jw, jh, 16);
  const jg = ctx.createLinearGradient(jx, jy, jx, jy + jh);
  jg.addColorStop(0, '#0F172A');
  jg.addColorStop(1, '#1E293B');
  ctx.fillStyle = jg;
  ctx.fill();
  ctx.strokeStyle = isGolden ? '#FACC15' : '#FFFFFF';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  if (activeBatter) {
    const bName = String(activeBatter.name || 'Batter');
    const pitchResults = (activeBatter.pitchResults as string[]) || [];
    ctx.fillStyle = '#38BDF8';
    ctx.font = '800 11px "Fredoka", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`AT BAT (${state.batterIndex}/${state.totalBatters})`, jx + 16, jy + 22);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 21px "Fredoka", sans-serif';
    ctx.fillText(bName.slice(0, 14), jx + 16, jy + 48);

    // Pitch-by-pitch result LED dots
    pitchResults.forEach((r, idx) => {
      const dx = jx + 22 + idx * 20;
      const dy = jy + 74;
      const isCur = idx + 1 === Number(state.pitchNumber);
      ctx.beginPath();
      ctx.arc(dx, dy, isCur ? 7 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle =
        r === 'hr' ? '#FACC15' : r === 'hit' ? '#34D399' : r === 'miss' ? '#F43F5E' : isCur ? '#38BDF8' : 'rgba(255,255,255,0.22)';
      ctx.fill();
      if (isCur) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });

    // Right side: Pitch Type + Radar Gun MPH + HR Counter
    ctx.textAlign = 'right';
    ctx.fillStyle = isGolden ? '#FACC15' : '#7DD3FC';
    ctx.font = '800 12px "Fredoka", sans-serif';
    ctx.fillText(`PITCH ${state.pitchNumber}/${state.totalPitches} · ${String(state.pitchName || '')}`, jx + jw - 16, jy + 23);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 24px "Titan One", "Fredoka", sans-serif';
    ctx.fillText(`${state.pitchMph ?? 90} MPH`, jx + jw - 16, jy + 53);
    ctx.fillStyle = '#FDE047';
    ctx.font = '800 13px "Fredoka", sans-serif';
    ctx.fillText(`${activeBatter.homeRuns ?? 0} HR · BEST ${activeBatter.bestFt ?? 0} FT`, jx + jw - 16, jy + 79);
  }
  ctx.restore();

  // 4. CURVED PADDED GREEN OUTFIELD WALL WITH YELLOW HOME RUN LINE & DISTANCE SIGNS!
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, wallYAt(0) - 24);
  for (let i = 1; i <= 32; i++) {
    const nx = i / 32;
    ctx.lineTo(nx * w, wallYAt(nx) - 24);
  }
  ctx.lineTo(w, wallYAt(1) + 12);
  for (let i = 32; i >= 0; i--) {
    const nx = i / 32;
    ctx.lineTo(nx * w, wallYAt(nx) + 12);
  }
  ctx.closePath();
  const wallG = ctx.createLinearGradient(0, horizonY - 46, 0, horizonY + 14);
  wallG.addColorStop(0, '#047857');
  wallG.addColorStop(1, '#064E3B');
  ctx.fillStyle = wallG;
  ctx.fill();

  // Crisp bright yellow Home Run rail along the top of the wall
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let i = 0; i <= 32; i++) {
    const nx = i / 32;
    const x = nx * w;
    const y = wallYAt(nx) - 24;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Outfield wall distance markers
  ctx.fillStyle = '#FEF08A';
  ctx.font = '900 12px "Fredoka", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('330', w * 0.14, wallYAt(0.14) - 5);
  ctx.fillText('380', w * 0.32, wallYAt(0.32) - 5);
  ctx.fillText('400 FT', cx, wallYAt(0.5) - 5);
  ctx.fillText('380', w * 0.68, wallYAt(0.68) - 5);
  ctx.fillText('330', w * 0.86, wallYAt(0.86) - 5);
  ctx.restore();

  // 5. TRUE EYE-LEVEL 3D PERSPECTIVE SUNLIT EMERALD GRASS & WARM CLAY INFIELD!
  ctx.save();
  // Base bright sunny Nintendo grass field
  const turfG = ctx.createLinearGradient(0, horizonY, 0, h);
  turfG.addColorStop(0, '#1EA346');
  turfG.addColorStop(0.45, '#29BA52');
  turfG.addColorStop(1, '#1E9B42');
  ctx.fillStyle = turfG;
  ctx.beginPath();
  ctx.moveTo(0, wallYAt(0) + 10);
  for (let i = 1; i <= 32; i++) {
    const nx = i / 32;
    ctx.lineTo(nx * w, wallYAt(nx) + 10);
  }
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  ctx.clip();

  // Radiating perspective mowed grass stripes fanning outward from home plate!
  ctx.fillStyle = 'rgba(134, 239, 172, 0.22)';
  for (let s = -7; s <= 7; s += 2) {
    const a1 = -Math.PI * 0.5 + s * 0.135;
    const a2 = -Math.PI * 0.5 + (s + 1) * 0.135;
    ctx.beginPath();
    ctx.moveTo(plateX, plateY + 40);
    ctx.lineTo(plateX + Math.cos(a1) * w * 1.4, plateY + 40 + Math.sin(a1) * h * 1.4);
    ctx.lineTo(plateX + Math.cos(a2) * w * 1.4, plateY + 40 + Math.sin(a2) * h * 1.4);
    ctx.closePath();
    ctx.fill();
  }

  // Tan warning track hugging the outfield fence
  ctx.strokeStyle = '#C9965E';
  ctx.lineWidth = 18;
  ctx.beginPath();
  for (let i = 0; i <= 32; i++) {
    const nx = i / 32;
    const x = nx * w;
    const y = wallYAt(nx) + 14;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Perspective infield dirt arc (classic curved baseball infield clay!)
  const clayG = ctx.createLinearGradient(0, h * 0.48, 0, h * 0.72);
  clayG.addColorStop(0, '#C98A4B');
  clayG.addColorStop(1, '#B8763A');
  ctx.fillStyle = clayG;
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.62, w * 0.44, h * 0.125, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lush inner infield grass cutout between mound & home plate
  ctx.fillStyle = '#25B14D';
  ctx.beginPath();
  ctx.moveTo(cx, h * 0.525);
  ctx.lineTo(cx + w * 0.34, h * 0.62);
  ctx.lineTo(cx, h * 0.85);
  ctx.lineTo(cx - w * 0.34, h * 0.62);
  ctx.closePath();
  ctx.fill();

  // Distant 1st, 2nd & 3rd white canvas base bags
  ctx.fillStyle = '#FFFFFF';
  for (const [bx, by, rw, rh] of [
    [cx - w * 0.32, h * 0.62, 16, 6],
    [cx, h * 0.515, 13, 5],
    [cx + w * 0.32, h * 0.62, 16, 6],
  ]) {
    ctx.beginPath();
    ctx.moveTo(bx, by - rh);
    ctx.lineTo(bx + rw, by);
    ctx.lineTo(bx, by + rh);
    ctx.lineTo(bx - rw, by);
    ctx.closePath();
    ctx.fill();
  }

  // Foreground warm tan clay Home Plate Circle (fills bottom third like Wii Sports!)
  const homeDirtG = ctx.createRadialGradient(plateX, plateY, 20, plateX, plateY + 12, w * 0.38);
  homeDirtG.addColorStop(0, '#D89E60');
  homeDirtG.addColorStop(0.75, '#C28244');
  homeDirtG.addColorStop(1, '#A96B33');
  ctx.fillStyle = homeDirtG;
  ctx.beginPath();
  ctx.ellipse(plateX, plateY + 18, w * 0.36, h * 0.165, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp White Perspective Foul Lines running from home plate to the foul poles!
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(plateX - 18, plateY + 6);
  ctx.lineTo(w * 0.045, wallYAt(0.045) + 12);
  ctx.moveTo(plateX + 18, plateY + 6);
  ctx.lineTo(w * 0.955, wallYAt(0.955) + 12);
  ctx.stroke();

  // Perspective Trapezoidal Chalk Batter's Boxes (left & right of Home Plate!)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.lineWidth = 3.5;
  for (const side of [-1, 1]) {
    const innerTopX = plateX + side * 46;
    const outerTopX = plateX + side * 148;
    const innerBotX = plateX + side * 56;
    const outerBotX = plateX + side * 192;
    ctx.beginPath();
    ctx.moveTo(innerTopX, plateY - 42);
    ctx.lineTo(outerTopX, plateY - 42);
    ctx.lineTo(outerBotX, plateY + 62);
    ctx.lineTo(innerBotX, plateY + 62);
    ctx.closePath();
    ctx.stroke();
  }

  // Big Crisp White Perspective Home Plate Pentagon!
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(plateX - 30, plateY - 10);
  ctx.lineTo(plateX + 30, plateY - 10);
  ctx.lineTo(plateX + 34, plateY + 7);
  ctx.lineTo(plateX, plateY + 23);
  ctx.lineTo(plateX - 34, plateY + 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 6. RAISED PITCHER'S MOUND & ANIMATED WII SPORTS PITCHER FACING THE CAMERA!
  ctx.save();
  const moundGrad = ctx.createRadialGradient(moundX, moundY - 4, 8, moundX, moundY + 4, 62);
  moundGrad.addColorStop(0, '#D99E62');
  moundGrad.addColorStop(1, '#AE7038');
  ctx.fillStyle = moundGrad;
  ctx.beginPath();
  ctx.ellipse(moundX, moundY + 8, 56, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(moundX - 16, moundY + 4, 32, 4.5);

  const pScale = Math.max(0.58, Math.min(0.86, h / 800));
  const armAngle = stage === 'windup' ? -Math.PI * 0.72 - windup * 1.45 : stage === 'pitch' ? Math.PI * 0.42 : 0.15;
  const pitchHandX = moundX + Math.cos(armAngle) * 30 * pScale;
  const pitchHandY = moundY - 28 * pScale + Math.sin(armAngle) * 30 * pScale;
  const pitcherColor = pitcher.color || '#2563EB';
  const { headX: pHeadX, headY: pHeadY } = drawSportsTorsoAndArms(ctx, moundX, moundY - 12 * pScale, pScale, pitcherColor, {
    handX: pitchHandX,
    handY: pitchHandY,
    armSide: -1,
    lean: stage === 'windup' ? -windup * 0.25 : 0.18,
  });
  drawPlayerToken(ctx, pHeadX, pHeadY, 18 * pScale, pitcherColor, pitcher.name || 'Pitcher', {
    avatarId: pitcher.avatarId || 'robot',
    hatId: 'none',
  });
  if (stage === 'windup') {
    ctx.fillStyle = isGolden ? '#FACC15' : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(pitchHandX, pitchHandY, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 7. 3D TRANSLUCENT WII SPORTS STRIKE ZONE BOX FLOATING OVER HOME PLATE (CENTERED AT y = 0.71 * h!)
  const szW = 122;
  const szH = 120;
  const szX = plateX - szW / 2;
  const szY = h * 0.71 - szH / 2;
  ctx.save();
  drawRoundedRect(ctx, szX, szY, szW, szH, 12);
  ctx.fillStyle = sweetSpot
    ? 'rgba(250, 204, 21, 0.26)'
    : inZone
    ? 'rgba(52, 211, 153, 0.18)'
    : 'rgba(255, 255, 255, 0.12)';
  ctx.fill();
  ctx.strokeStyle = sweetSpot ? '#FACC15' : inZone ? '#34D399' : 'rgba(255, 255, 255, 0.72)';
  if (inZone) {
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = sweetSpot ? 26 : 14;
  }
  ctx.lineWidth = sweetSpot ? 5 : 2.8;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Inner 3x3 Wii Sports strike zone grid
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (const frac of [1 / 3, 2 / 3]) {
    ctx.moveTo(szX + szW * frac, szY);
    ctx.lineTo(szX + szW * frac, szY + szH);
    ctx.moveTo(szX, szY + szH * frac);
    ctx.lineTo(szX + szW, szY + szH * frac);
  }
  ctx.stroke();

  // Contracting sweet-spot timing reticle inside strike zone
  if (state.pitchActive) {
    const zNow = Math.max(0, Number(state.pitchZ ?? 1));
    const ringR = 16 + Math.max(0, zNow - 0.14) * 62;
    ctx.strokeStyle = sweetSpot ? '#FACC15' : inZone ? '#10B981' : 'rgba(255,255,255,0.65)';
    ctx.lineWidth = sweetSpot ? 5.5 : 3;
    ctx.beginPath();
    ctx.arc(plateX, h * 0.71, ringR, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // 8. INCOMING 3D BASEBALL ZOOMING FROM MOUND -> STRIKE ZONE WITH SPINNING RED SEAMS!
  if (state.pitchActive) {
    const z = glide('pitch-z', Number(state.pitchZ ?? 1), undefined, 0.5);
    const px = glide('pitch-x', Number(state.pitchX ?? 0.5), undefined, 0.3) * w;
    const travel = Math.max(0, Math.min(1.25, (1 - z) / 0.85));
    // Perspective quadratic acceleration: grows dramatically as it approaches the plate!
    const persp = Math.pow(Math.min(1.25, travel), 1.35);
    const py = moundY - 14 + travel * (h * 0.71 - (moundY - 14));
    const groundY = moundY + 12 + travel * (plateY + 4 - (moundY + 12));
    const r = Math.max(5, 5 + persp * 22);

    // Ground shadow sliding across grass & clay
    ctx.fillStyle = 'rgba(15,23,42,0.34)';
    ctx.beginPath();
    ctx.ellipse(px, groundY, r * 0.95, r * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isGolden) {
      const aura = ctx.createRadialGradient(px, py, r * 0.35, px, py, r * 2.4);
      aura.addColorStop(0, 'rgba(250, 204, 21, 0.92)');
      aura.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(px, py, r * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    const ballG = ctx.createRadialGradient(px - r * 0.3, py - r * 0.3, 1, px, py, r);
    ballG.addColorStop(0, '#FFFFFF');
    ballG.addColorStop(0.76, isGolden ? '#FACC15' : '#F8FAFC');
    ballG.addColorStop(1, isGolden ? '#CA8A04' : '#CBD5E1');
    ctx.fillStyle = ballG;
    ctx.strokeStyle = isGolden ? '#EA580C' : '#DC2626';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Spinning crimson baseball stitches
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(time * 26);
    ctx.strokeStyle = isGolden ? '#B45309' : '#DC2626';
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.beginPath();
    ctx.arc(-r * 0.55, 0, r * 0.62, -0.7, 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 0.55, 0, r * 0.62, Math.PI - 0.7, Math.PI + 0.7);
    ctx.stroke();
    ctx.restore();
  }

  // 9. HUGE FOREGROUND WII SPORTS BATTER (DOMINATING THE BATTER'S BOX JUST LIKE WII BASEBALL!)
  if (activeBatter) {
    const pid = String(activeBatter.playerId);
    const bColor = String(activeBatter.color || '#EF4444');
    const bName = String(activeBatter.name || 'Batter');
    const isLefty = String(activeBatter.hand || 'right') === 'left';
    const boxSign = isLefty ? 1 : -1; // Righty in LEFT batter's box (-1), Lefty in RIGHT (+1)
    const batterScale = Math.max(1.32, Math.min(1.85, h / 465));
    const bx = plateX + boxSign * Math.min(w * 0.165, 205);
    const by = plateY - 46 * batterScale;

    const swingLeft = Number(activeBatter.swingAnim) || 0;
    const swingPwr = Number(activeBatter.swingPower) || 0.85;
    let cannedAxis = axisFromAngles(
      boxSign * 0.42 + Math.sin(time * 2.6) * 0.08,
      1.12 + Math.sin(time * 1.9) * 0.05
    );
    let cannedSpeed = 0;
    if (swingLeft > 0) {
      const u = 1 - Math.min(1, swingLeft / 0.46);
      cannedAxis = axisFromAngles(boxSign * (1.9 - u * 4.35), 0.36 - Math.sin(u * Math.PI) * 0.44);
      cannedSpeed = 950 + swingPwr * 450;
    }
    const batPose = heldPose(pid, { axis: cannedAxis, speed: cannedSpeed });

    // Dynamic two-handed bat grip tracking live phone pose!
    const baseHandX = bx - boxSign * 28 * batterScale;
    const baseHandY = by - 34 * batterScale;
    const handX = batPose.live
      ? baseHandX + Math.max(-52 * batterScale, Math.min(52 * batterScale, batPose.axis[0] * 38 * batterScale))
      : baseHandX + (swingLeft > 0 ? -boxSign * 28 * batterScale : 0);
    const handY = batPose.live
      ? baseHandY - Math.max(-38 * batterScale, Math.min(38 * batterScale, (batPose.axis[1] - 0.5) * 42 * batterScale))
      : baseHandY;
    const torsoLean = batPose.live ? batPose.axis[0] * 0.25 : swingLeft > 0 ? -boxSign * 0.28 : boxSign * 0.08;

    // Dramatic translucent Wii Sports SWING FAN across the strike zone on swing!
    if (swingLeft > 0.14 || (batPose.live && batPose.speed > 260)) {
      const fanAlpha = swingLeft > 0.14 ? Math.min(0.65, (swingLeft - 0.14) * 2.1) : Math.min(0.55, (batPose.speed - 260) / 700);
      ctx.save();
      const fanG = ctx.createRadialGradient(handX, handY, 24, handX, handY, Math.max(155, h * 0.33));
      fanG.addColorStop(0, `rgba(255, 255, 255, 0)`);
      fanG.addColorStop(0.55, `rgba(254, 240, 138, ${fanAlpha * 0.72})`);
      fanG.addColorStop(1, `rgba(255, 255, 255, ${fanAlpha})`);
      ctx.fillStyle = fanG;
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      if (boxSign < 0) ctx.arc(handX, handY, Math.max(155, h * 0.33), -0.65, 0.52);
      else ctx.arc(handX, handY, Math.max(155, h * 0.33), Math.PI - 0.52, Math.PI + 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const { headX, headY } = drawSportsTorsoAndArms(ctx, bx, by, batterScale, bColor, {
      handX,
      handY,
      twoHanded: true,
      lean: torsoLean,
    });

    // HUGE REAL-TIME ASH-WOOD WII BASEBALL BAT!
    const batLen = Math.max(162, h * 0.355);
    const { tipX, tipY } = drawBat(ctx, handX, handY, batPose, batLen, bColor, {
      glow: inZone && !activeBatter.ballFlight,
      trailKey: `bat:${pid}`,
    });

    if (batPose.live) {
      ctx.save();
      ctx.strokeStyle = sweetSpot ? '#FACC15' : 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tipX, tipY, sweetSpot ? 17 : 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      drawCalloutPill(
        ctx,
        bx + boxSign * 85 * batterScale,
        by + 28 * batterScale,
        'LIVE BAT 1:1',
        'rgba(16, 185, 129, 0.94)',
        '#FFFFFF'
      );
    }

    drawPlayerToken(ctx, headX, headY, 30 * batterScale, bColor, bName, {
      playerId: pid,
      meta,
      highlight: inZone || swingLeft > 0,
    });

    // 10. TRUE 3D PERSPECTIVE BALL FLIGHT LAUNCHING INTO THE SUNNY BLUE SKY OVER THE OUTFIELD WALL!
    const flight = activeBatter.ballFlight as
      | {
          t?: number;
          startX?: number;
          sprayX?: number;
          depth?: number;
          maxDepth?: number;
          height?: number;
          peakHeight?: number;
          x: number;
          y: number;
          z?: number;
          isHr: boolean;
          isFoul?: boolean;
          distFt?: number;
          exitMph?: number;
          impactPower?: number;
        }
      | null;
    if (flight) {
      const depth = Math.max(0, Number(flight.depth ?? 0.5));
      const height = Math.max(0, Number(flight.height ?? flight.z ?? 0.2));
      const startScreenX = Number(flight.startX ?? 0.5) * w;
      const spray = Number(flight.sprayX ?? 0);

      // Perspective mapping: depth 0 = home plate (y=0.71h), depth 1.0 = outfield wall (y=horizonY), depth 1.4 = upper deck!
      const mapFlightPt = (d: number, alt: number) => {
        const groundY = h * 0.71 - (h * 0.71 - horizonY) * Math.min(1.22, d);
        const perspShrink = 1 / (1 + d * 1.45);
        const screenX = startScreenX + spray * w * 0.44 * Math.min(1.4, d);
        const screenY = groundY - alt * h * (0.48 * (0.55 + 0.45 * perspShrink));
        const radius = Math.max(4, 21 * perspShrink);
        return { sx: screenX, sy: screenY, gy: groundY, r: radius };
      };

      const cur = mapFlightPt(depth, height);
      const isMoon = flight.isHr && Number(flight.distFt ?? 0) >= 450;

      // Ground shadow racing across the sunny grass!
      if (!flight.isFoul && depth <= 1.04) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
        ctx.beginPath();
        ctx.ellipse(cur.sx, cur.gy + 12, cur.r * 1.05, Math.max(2.5, cur.r * 0.38), 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sweeping 3D Wii Sports Baseball flight comet ribbon from bat barrel to ball!
      const tNow = Math.min(1, Number(flight.t ?? 0.5));
      const maxD = Number(flight.maxDepth ?? 1);
      const peakH = Number(flight.peakHeight ?? 0.5);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = isMoon
        ? 'rgba(250, 204, 21, 0.92)'
        : flight.isHr
        ? 'rgba(253, 224, 71, 0.85)'
        : flight.isFoul
        ? 'rgba(251, 146, 60, 0.78)'
        : 'rgba(255, 255, 255, 0.82)';
      ctx.shadowColor = isMoon ? '#F97316' : flight.isHr ? '#FACC15' : '#FFFFFF';
      ctx.shadowBlur = flight.isHr ? 22 : 10;
      ctx.lineWidth = isMoon ? 11 : flight.isHr ? 8 : 5;
      ctx.beginPath();
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const st = (i / steps) * tNow;
        const sd = maxD * Math.pow(st, 0.84);
        const sh = Math.sin(Math.pow(st, 0.88) * Math.PI) * peakH;
        const pt = mapFlightPt(sd, sh);
        if (i === 0) ctx.moveTo(pt.sx, pt.sy);
        else ctx.lineTo(pt.sx, pt.sy);
      }
      ctx.stroke();

      // Blazing ball halo on Home Runs / Moonshots
      if (flight.isHr) {
        const halo = ctx.createRadialGradient(cur.sx, cur.sy, cur.r * 0.3, cur.sx, cur.sy, cur.r * 3.1);
        halo.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
        halo.addColorStop(0.5, 'rgba(249, 115, 22, 0.55)');
        halo.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cur.sx, cur.sy, cur.r * 3.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp 3D baseball flying through the daylight sky!
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = flight.isHr ? '#EA580C' : '#DC2626';
      ctx.lineWidth = Math.max(1.5, cur.r * 0.16);
      ctx.beginPath();
      ctx.arc(cur.sx, cur.sy, cur.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 11. BROADCAST CONTACT CALLOUT BANNER (DISTANCE + EXIT VELOCITY + TIMING!)
    if (activeBatter.lastCallout) {
      const txt = String(activeBatter.lastCallout);
      const isHr = txt.includes('MOONSHOT') || txt.includes('HOME RUN');
      const isMiss = txt.includes('EARLY') || txt.includes('LATE') || txt.includes('STRIKE') || txt.includes('FOUL');
      const exitStr = Number(activeBatter.lastExitMph || 0) > 0 && !txt.includes('STRIKE') ? ` · ${activeBatter.lastExitMph} MPH` : '';
      const timingTag = String(activeBatter.lastTimingLabel || '');
      const fullLabel = timingTag && !isMiss ? `${txt}${exitStr} · ${timingTag}` : `${txt}${exitStr}`;
      drawCalloutPill(
        ctx,
        cx,
        h * 0.295,
        fullLabel,
        isHr ? '#FACC15' : isMiss ? '#F43F5E' : '#10B981',
        isHr ? '#0F172A' : '#FFFFFF'
      );
    }

    if (stage === 'intro_batter') {
      drawCalloutPill(ctx, cx, h * 0.52, `STEP UP TO THE PLATE: ${bName.toUpperCase()}!`, '#FACC15', '#0F172A');
    }
  }

  // Dugout Lineup & On-Deck Strip (for 2–8 player party tracking)
  const lineup = batters.filter((b) => !String(b.playerId).startsWith('coach_'));
  if (lineup.length > 1) {
    const lx = w - 166;
    const ly = h * 0.45;
    ctx.save();
    drawRoundedRect(ctx, lx, ly, 152, Math.min(h * 0.48, 34 + lineup.length * 36), 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    ctx.font = '800 11px "Fredoka", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('BATTING LINEUP', lx + 12, ly + 20);

    lineup.forEach((b, i) => {
      const ry = ly + 36 + i * 34;
      const isAct = Boolean(b.isActive);
      const isDeck = Boolean(b.isOnDeck);
      if (isAct) {
        drawRoundedRect(ctx, lx + 6, ry - 12, 140, 28, 8);
        ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
        ctx.fill();
      }
      ctx.fillStyle = String(b.color);
      ctx.beginPath();
      ctx.arc(lx + 18, ry + 2, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isAct ? '#FEF08A' : '#FFFFFF';
      ctx.font = '800 12px "Fredoka", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(String(b.name).slice(0, 8), lx + 30, ry + 5);
      ctx.textAlign = 'right';
      ctx.fillStyle = isDeck ? '#38BDF8' : '#FDE047';
      ctx.font = '800 11px "Nunito", sans-serif';
      ctx.fillText(isAct ? 'AT BAT' : isDeck ? 'ON DECK' : `${scores[String(b.playerId)] ?? 0}`, lx + 142, ry + 5);
    });
    ctx.restore();
  }

  if (cheerText) {
    drawCalloutPill(ctx, cx, h * 0.21, cheerText, '#38BDF8', '#0F172A');
  }
}
