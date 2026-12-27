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

  // Boutique Wii Sports Bowling Hall backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#070E20');
  bg.addColorStop(0.28, '#172554');
  bg.addColorStop(0.75, '#0F172A');
  bg.addColorStop(1, '#050914');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Overhead resort skylight & recessed ceiling strips
  const skyBar = ctx.createLinearGradient(0, 0, w, 0);
  skyBar.addColorStop(0, 'rgba(56,189,248,0.12)');
  skyBar.addColorStop(0.5, 'rgba(250,204,21,0.25)');
  skyBar.addColorStop(1, 'rgba(244,63,94,0.12)');
  ctx.fillStyle = skyBar;
  ctx.fillRect(0, 0, w, h * 0.22);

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
  // Wii Sports Resort / Grand Slam blue stadium apron
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0C4A6E');
  bg.addColorStop(0.22, '#0284C7');
  bg.addColorStop(1, '#0369A1');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Tiered stadium grandstand & animated crowd
  ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
  ctx.fillRect(0, 0, w, h * 0.095);
  const cheerText = String(state.cheerText || '');
  for (let i = 0; i < 44; i++) {
    const bounce = cheerText ? Math.abs(Math.sin(time * 12 + i)) * 4 : 0;
    ctx.fillStyle = i % 6 === 0 ? 'rgba(250, 204, 21, 0.22)' : 'rgba(255, 255, 255, 0.11)';
    ctx.beginPath();
    ctx.arc(16 + i * (w / 44), h * 0.055 + (i % 2) * 6 - bounce, 5.5, 0, Math.PI * 2);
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

    if (swing > 0 && !racketPose.live) {
      ctx.save();
      ctx.translate(handX, handY);
      ctx.strokeStyle = ball?.isSmash ? 'rgba(250, 204, 21, 0.92)' : 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 7 * bodyScale;
      ctx.beginPath();
      if (isBackhand) ctx.arc(8, 0, 38 * bodyScale, Math.PI * 0.75, Math.PI * 1.85);
      else ctx.arc(-8, 0, 38 * bodyScale, -Math.PI * 0.85, Math.PI * 0.25);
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

  // Dramatic Twilight-to-Golden-Hour Wii Sports Ballpark Sky
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.44);
  sky.addColorStop(0, '#070E24');
  sky.addColorStop(0.55, '#1E1B4B');
  sky.addColorStop(0.88, '#3B2F7F');
  sky.addColorStop(1, '#581C87');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.44);

  // Fireworks bursting behind center-field scoreboard on Home Runs!
  if (fireworks) {
    const bursts = [
      { bx: w * 0.24, by: h * 0.16, col: '#FACC15' },
      { bx: w * 0.76, by: h * 0.15, col: '#38BDF8' },
      { bx: w * 0.5, by: h * 0.11, col: '#FB7185' },
    ];
    for (const [bi, f] of bursts.entries()) {
      const phase = (time * 2.4 + bi * 0.35) % 1;
      const rad = 18 + phase * 68;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - phase);
      ctx.strokeStyle = f.col;
      ctx.lineWidth = 3;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(f.bx + Math.cos(a) * rad * 0.45, f.by + Math.sin(a) * rad * 0.45);
        ctx.lineTo(f.bx + Math.cos(a) * rad, f.by + Math.sin(a) * rad);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Stadium grandstand tier & cheering animated crowd!
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, h * 0.25, w, h * 0.17);
  for (let i = 0; i < 72; i++) {
    const hop = fireworks || cheerText ? Math.abs(Math.sin(time * 14 + i)) * 6 : 0;
    ctx.fillStyle = i % 5 === 0 ? 'rgba(250,204,21,0.42)' : i % 3 === 0 ? 'rgba(56,189,248,0.28)' : 'rgba(148,163,184,0.24)';
    ctx.beginPath();
    ctx.arc((i * w) / 72 + 8, h * 0.295 + (i % 3) * 14 - hop, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Towering floodlight towers + volumetric beams
  for (const lx of [w * 0.13, w * 0.87]) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(lx - 6, 48, 12, h * 0.24);
    drawRoundedRect(ctx, lx - 38, 22, 76, 30, 7);
    ctx.fillStyle = '#FEF9C3';
    ctx.fill();
    const glow = ctx.createRadialGradient(lx, 38, 12, lx, 38, 195);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
    glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx, 38, 195, 0, Math.PI * 2);
    ctx.fill();
  }

  // GIANT CENTER-FIELD JUMBOTRON SCOREBOARD!
  const jw = Math.min(w * 0.56, 560);
  const jh = 104;
  const jx = w / 2 - jw / 2;
  const jy = 14;
  ctx.save();
  drawRoundedRect(ctx, jx, jy, jw, jh, 16);
  const jg = ctx.createLinearGradient(jx, jy, jx, jy + jh);
  jg.addColorStop(0, '#0F172A');
  jg.addColorStop(1, '#020617');
  ctx.fillStyle = jg;
  ctx.fill();
  ctx.strokeStyle = isGolden ? '#FACC15' : activeBatter ? String(activeBatter.color) : '#38BDF8';
  ctx.lineWidth = 3;
  ctx.stroke();

  if (activeBatter) {
    const bColor = String(activeBatter.color || '#F59E0B');
    const bName = String(activeBatter.name || 'Batter');
    const pitchResults = (activeBatter.pitchResults as string[]) || [];
    ctx.fillStyle = '#FDE047';
    ctx.font = '800 12px "Fredoka", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `NOW BATTING (${state.batterIndex}/${state.totalBatters})`,
      jx + 18,
      jy + 24
    );
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 22px "Fredoka", sans-serif';
    ctx.fillText(bName.slice(0, 14), jx + 18, jy + 50);

    // Pitch-by-pitch result LED dots!
    pitchResults.forEach((r, idx) => {
      const dx = jx + 24 + idx * 22;
      const dy = jy + 76;
      const isCur = idx + 1 === Number(state.pitchNumber);
      ctx.beginPath();
      ctx.arc(dx, dy, isCur ? 7.5 : 6, 0, Math.PI * 2);
      ctx.fillStyle =
        r === 'hr' ? '#FACC15' : r === 'hit' ? '#34D399' : r === 'miss' ? '#F43F5E' : isCur ? '#38BDF8' : 'rgba(255,255,255,0.2)';
      ctx.fill();
      if (isCur) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });

    // Right side of Jumbotron: Incoming Pitch Radar & HR Counter!
    ctx.textAlign = 'right';
    ctx.fillStyle = isGolden ? '#FACC15' : '#38BDF8';
    ctx.font = '800 13px "Fredoka", sans-serif';
    ctx.fillText(
      `PITCH ${state.pitchNumber}/${state.totalPitches} · ${String(state.pitchName || '')}`,
      jx + jw - 18,
      jy + 26
    );
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 24px "Titan One", "Fredoka", sans-serif';
    ctx.fillText(`${state.pitchMph ?? 90} MPH`, jx + jw - 18, jy + 56);
    ctx.fillStyle = bColor === '#0F172A' ? '#FDE047' : '#FDE047';
    ctx.font = '800 13px "Fredoka", sans-serif';
    ctx.fillText(
      `${activeBatter.homeRuns ?? 0} HR · BEST ${activeBatter.bestFt ?? 0} FT`,
      jx + jw - 18,
      jy + 82
    );
  }
  ctx.restore();

  // Lush mowed stadium turf
  const field = ctx.createLinearGradient(0, h * 0.4, 0, h);
  field.addColorStop(0, '#15803D');
  field.addColorStop(1, '#14532D');
  ctx.fillStyle = field;
  ctx.fillRect(0, h * 0.4, w, h * 0.6);

  ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
  for (let gx = 0; gx < w; gx += 76) {
    ctx.fillRect(gx, h * 0.4, 38, h * 0.6);
  }

  // Curved green padded outfield wall + iconic golden Home Run fence line + distance signs!
  ctx.strokeStyle = '#064E3B';
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.96, h * 0.66, Math.PI * 1.14, Math.PI * 1.86);
  ctx.stroke();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.96, h * 0.66, Math.PI * 1.14, Math.PI * 1.86);
  ctx.stroke();

  ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
  ctx.font = '900 12px "Fredoka", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('330 FT', w * 0.2, h * 0.445);
  ctx.fillText('400 FT', w * 0.5, h * 0.345);
  ctx.fillText('330 FT', w * 0.8, h * 0.445);

  // Clay infield diamond & dirt home-plate batter's circle
  const plateX = w / 2;
  const plateY = h * 0.81;
  ctx.fillStyle = '#B45309';
  ctx.beginPath();
  ctx.moveTo(w / 2, h * 0.44);
  ctx.lineTo(w * 0.72, h * 0.69);
  ctx.lineTo(w / 2, h * 0.96);
  ctx.lineTo(w * 0.28, h * 0.69);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#15803D';
  ctx.beginPath();
  ctx.moveTo(w / 2, h * 0.50);
  ctx.lineTo(w * 0.65, h * 0.69);
  ctx.lineTo(w / 2, h * 0.84);
  ctx.lineTo(w * 0.35, h * 0.69);
  ctx.closePath();
  ctx.fill();

  // Dirt circle around home plate + chalk batter's boxes (Left & Right)
  ctx.fillStyle = '#A16207';
  ctx.beginPath();
  ctx.ellipse(plateX, plateY + 12, w * 0.22, h * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 3;
  // Foul lines
  ctx.beginPath();
  ctx.moveTo(plateX, plateY + 8);
  ctx.lineTo(w * 0.08, h * 0.42);
  ctx.moveTo(plateX, plateY + 8);
  ctx.lineTo(w * 0.92, h * 0.42);
  ctx.stroke();

  // Chalk batter's boxes on both sides of Home Plate
  ctx.strokeStyle = 'rgba(255,255,255,0.68)';
  ctx.lineWidth = 2.8;
  ctx.strokeRect(plateX - w * 0.165, plateY - 46, w * 0.105, 108);
  ctx.strokeRect(plateX + w * 0.06, plateY - 46, w * 0.105, 108);

  // White home plate pentagon
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(plateX - 24, plateY - 6);
  ctx.lineTo(plateX + 24, plateY - 6);
  ctx.lineTo(plateX + 24, plateY + 8);
  ctx.lineTo(plateX, plateY + 20);
  ctx.lineTo(plateX - 24, plateY + 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Pitcher's dirt mound & ANIMATED WII SPORTS PITCHER!
  const moundX = w / 2;
  const moundY = h * 0.455;
  ctx.fillStyle = '#92400E';
  ctx.beginPath();
  ctx.ellipse(moundX, moundY + 8, 36, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(moundX - 13, moundY + 4, 26, 4.5);

  const pScale = Math.max(0.55, Math.min(0.85, h / 820));
  const armAngle = stage === 'windup' ? -Math.PI * 0.65 - windup * 1.4 : stage === 'pitch' ? Math.PI * 0.45 : 0.2;
  const pitchHandX = moundX + Math.cos(armAngle) * 28 * pScale;
  const pitchHandY = moundY - 26 * pScale + Math.sin(armAngle) * 28 * pScale;
  const pitcherColor = pitcher.color || '#38BDF8';
  const { headX: pHeadX, headY: pHeadY } = drawSportsTorsoAndArms(ctx, moundX, moundY - 12 * pScale, pScale, pitcherColor, {
    handX: pitchHandX,
    handY: pitchHandY,
    armSide: -1,
    lean: stage === 'windup' ? -windup * 0.25 : 0.15,
  });
  drawPlayerToken(ctx, pHeadX, pHeadY, 17 * pScale, pitcherColor, pitcher.name || 'Pitcher', {
    avatarId: pitcher.avatarId || 'robot',
    hatId: 'none',
  });
  if (stage === 'windup') {
    ctx.fillStyle = isGolden ? '#FACC15' : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(pitchHandX, pitchHandY, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3D TRANSLUCENT WII SPORTS STRIKE ZONE BOX OVER HOME PLATE!
  const szW = 104;
  const szH = 106;
  const szX = plateX - szW / 2;
  const szY = plateY - 124;
  ctx.save();
  drawRoundedRect(ctx, szX, szY, szW, szH, 10);
  ctx.fillStyle = sweetSpot ? 'rgba(250, 204, 21, 0.20)' : inZone ? 'rgba(52, 211, 153, 0.14)' : 'rgba(255, 255, 255, 0.06)';
  ctx.fill();
  ctx.strokeStyle = sweetSpot ? '#FACC15' : inZone ? '#34D399' : 'rgba(255, 255, 255, 0.45)';
  if (inZone) {
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = sweetSpot ? 22 : 12;
  }
  ctx.lineWidth = sweetSpot ? 4.5 : 2.5;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Inner 3x3 strike-zone grid
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (const frac of [1 / 3, 2 / 3]) {
    ctx.moveTo(szX + szW * frac, szY);
    ctx.lineTo(szX + szW * frac, szY + szH);
    ctx.moveTo(szX, szY + szH * frac);
    ctx.lineTo(szX + szW, szY + szH * frac);
  }
  ctx.stroke();

  // Sweet-spot contracting timing target ring inside the strike zone
  if (state.pitchActive) {
    const zNow = Math.max(0, Number(state.pitchZ ?? 1));
    const ringR = 16 + Math.max(0, zNow - 0.14) * 58;
    ctx.strokeStyle = sweetSpot ? '#FACC15' : inZone ? '#34D399' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = sweetSpot ? 5 : 2.5;
    ctx.beginPath();
    ctx.arc(plateX, szY + szH * 0.54, ringR, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // INCOMING 3D BASEBALL WITH SPINNING RED SEAMS & GROUND SHADOW!
  if (state.pitchActive) {
    const z = glide('pitch-z', Number(state.pitchZ ?? 1), undefined, 0.5);
    const px = glide('pitch-x', Number(state.pitchX ?? 0.5), undefined, 0.3) * w;
    const travel = Math.max(0, Math.min(1.25, (1 - z) / 0.85));
    const py = moundY - 12 + travel * (szY + szH * 0.54 - (moundY - 12));
    const groundY = moundY + 8 + travel * (plateY + 6 - (moundY + 8));
    const r = Math.max(6, 6 + travel * 20);

    // Ball ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(px, groundY, r * 0.9, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();

    // Golden Moneyball aura
    if (isGolden) {
      const aura = ctx.createRadialGradient(px, py, r * 0.4, px, py, r * 2.2);
      aura.addColorStop(0, 'rgba(250, 204, 21, 0.85)');
      aura.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(px, py, r * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    const ballG = ctx.createRadialGradient(px - r * 0.3, py - r * 0.3, 1, px, py, r);
    ballG.addColorStop(0, '#FFFFFF');
    ballG.addColorStop(0.75, isGolden ? '#FACC15' : '#F1F5F9');
    ballG.addColorStop(1, isGolden ? '#CA8A04' : '#94A3B8');
    ctx.fillStyle = ballG;
    ctx.strokeStyle = isGolden ? '#EA580C' : '#DC2626';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Spinning baseball stitching curves
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(time * 24);
    ctx.strokeStyle = isGolden ? '#B45309' : '#DC2626';
    ctx.lineWidth = Math.max(1.5, r * 0.11);
    ctx.beginPath();
    ctx.arc(-r * 0.55, 0, r * 0.62, -0.7, 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 0.55, 0, r * 0.62, Math.PI - 0.7, Math.PI + 0.7);
    ctx.stroke();
    ctx.restore();
  }

  // HERO ACTIVE BATTER IN THE FOREGROUND BATTER'S BOX — HUGE 1:1 REAL-TIME BAT!
  if (activeBatter) {
    const pid = String(activeBatter.playerId);
    const bColor = String(activeBatter.color || '#F59E0B');
    const bName = String(activeBatter.name || 'Batter');
    const isLefty = String(activeBatter.hand || 'right') === 'left';
    const boxSign = isLefty ? 1 : -1; // Righty stands on LEFT of plate (-1), Lefty on RIGHT (+1)
    const batterScale = Math.max(1.0, Math.min(1.48, h / 600));
    const bx = plateX + boxSign * Math.min(w * 0.135, 168);
    const by = plateY - 22 * batterScale;

    // Live phone pose -> 1:1 bat angle, tilt, elevation, and full swing sweep!
    const swingLeft = Number(activeBatter.swingAnim) || 0;
    let cannedAxis = axisFromAngles(
      boxSign * 0.35 + Math.sin(time * 2.5) * 0.08,
      1.08 + Math.sin(time * 1.8) * 0.05
    );
    let cannedSpeed = 0;
    if (swingLeft > 0) {
      const u = 1 - Math.min(1, swingLeft / 0.44);
      // Full horizontal Wii Baseball whip sweeping directly across home plate!
      cannedAxis = axisFromAngles(boxSign * (1.85 - u * 4.2), 0.42 - Math.sin(u * Math.PI) * 0.42);
      cannedSpeed = 1050;
    }
    const batPose = heldPose(pid, { axis: cannedAxis, speed: cannedSpeed });

    // Dynamic two-handed bat grip shifts organically as the player cocks, dips, or whips the phone!
    const baseHandX = bx - boxSign * 26 * batterScale;
    const baseHandY = by - 36 * batterScale;
    const handX = batPose.live
      ? baseHandX + Math.max(-44 * batterScale, Math.min(44 * batterScale, batPose.axis[0] * 34 * batterScale))
      : baseHandX + (swingLeft > 0 ? -boxSign * 24 * batterScale : 0);
    const handY = batPose.live
      ? baseHandY - Math.max(-34 * batterScale, Math.min(34 * batterScale, (batPose.axis[1] - 0.5) * 38 * batterScale))
      : baseHandY;
    const torsoLean = batPose.live ? batPose.axis[0] * 0.22 : swingLeft > 0 ? -boxSign * 0.26 : boxSign * 0.08;

    const { headX, headY } = drawSportsTorsoAndArms(ctx, bx, by, batterScale, bColor, {
      handX,
      handY,
      twoHanded: true,
      lean: torsoLean,
    });

    // GIANT REAL-TIME WOODEN BASEBALL BAT!
    const batLen = Math.max(132, h * 0.285);
    const { tipX, tipY } = drawBat(ctx, handX, handY, batPose, batLen, bColor, {
      glow: inZone && !activeBatter.ballFlight,
      trailKey: `bat:${pid}`,
    });

    // Subtle real-time sweet-spot barrel beacon when live motion is active!
    if (batPose.live) {
      ctx.save();
      ctx.strokeStyle = sweetSpot ? '#FACC15' : 'rgba(254, 240, 138, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(tipX, tipY, sweetSpot ? 15 : 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      drawCalloutPill(
        ctx,
        bx + boxSign * 110 * batterScale,
        by + 20 * batterScale,
        'LIVE BAT TRACKING',
        'rgba(16, 185, 129, 0.92)',
        '#0F172A'
      );
    }

    drawPlayerToken(ctx, headX, headY, 28 * batterScale, bColor, bName, {
      playerId: pid,
      meta,
      highlight: inZone || swingLeft > 0,
    });

    // Hit ball 3D parabolic flight + giant stadium Moonshot / HR / Double callout!
    const flight = activeBatter.ballFlight as
      | { x: number; y: number; z?: number; isHr: boolean; distFt?: number; exitMph?: number }
      | null;
    if (flight) {
      const fx = flight.x * w;
      const fz = Number(flight.z ?? 0.2);
      const fy = flight.y * h - fz * h * 0.38;
      ctx.save();
      ctx.strokeStyle = flight.isHr ? '#FACC15' : bColor;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = flight.isHr ? 18 : 6;
      ctx.lineWidth = flight.isHr ? 7.5 : 4;
      ctx.beginPath();
      ctx.moveTo(plateX, plateY - 40);
      ctx.quadraticCurveTo((plateX + fx) / 2, Math.min(plateY - 60, fy) - 110, fx, fy);
      ctx.stroke();
      ctx.fillStyle = flight.isHr ? '#FEF08A' : '#FFFFFF';
      ctx.beginPath();
      ctx.arc(fx, fy, flight.isHr ? 13 : 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (activeBatter.lastCallout) {
      const txt = String(activeBatter.lastCallout);
      const isHr = txt.includes('MOONSHOT') || txt.includes('HOME RUN');
      const exitStr = Number(activeBatter.lastExitMph || 0) > 0 ? ` · ${activeBatter.lastExitMph} MPH` : '';
      drawCalloutPill(
        ctx,
        w / 2,
        h * 0.29,
        `${txt}${exitStr}`,
        isHr ? '#FACC15' : txt.includes('EARLY') || txt.includes('LATE') || txt.includes('STRIKE') ? '#F43F5E' : '#34D399',
        isHr ? '#0F172A' : '#FFFFFF'
      );
    }

    // Batter Step-Up spotlight banner between turns!
    if (stage === 'intro_batter') {
      drawCalloutPill(ctx, w / 2, h * 0.52, `STEP UP TO THE PLATE: ${bName.toUpperCase()}!`, '#FACC15', '#0F172A');
    }
  }

  // Dugout Lineup & On-Deck Strip (for 2–8 player party tracking!)
  const lineup = batters.filter((b) => !String(b.playerId).startsWith('coach_'));
  if (lineup.length > 1) {
    const lx = w - 166;
    const ly = h * 0.44;
    ctx.save();
    drawRoundedRect(ctx, lx, ly, 152, Math.min(h * 0.5, 34 + lineup.length * 36), 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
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
        ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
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
    drawCalloutPill(ctx, w / 2, h * 0.21, cheerText, '#38BDF8', '#0F172A');
  }
}
