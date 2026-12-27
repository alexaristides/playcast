import { drawCalloutPill, drawLayeredPine, drawPlayerToken, drawRoundedRect, type PlayerMetaMap } from './renderUtils';
import { axisFromAngles, drawSwingTrail, heldPose, projectFromBehind } from './poseDraw';
import {
  drawArm,
  drawFishingLine,
  drawFishingRod,
  drawMitten,
  drawSnowShot,
  drawSnowballLauncher,
  easeAxisToward,
  easeToward,
  mirrorSlot,
  sinceStateChange,
  turnPose,
} from './poseDrawExtra';

export function renderFishing(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  // Scenic snow-covered alpine cove
  const snow = ctx.createRadialGradient(w / 2, h / 2, 100, w / 2, h / 2, w * 0.72);
  snow.addColorStop(0, '#F8FAFC');
  snow.addColorStop(1, '#CBD5E1');
  ctx.fillStyle = snow;
  ctx.fillRect(0, 0, w, h);

  // Corner pine trees
  drawLayeredPine(ctx, w * 0.06, h * 0.14, 1.15);
  drawLayeredPine(ctx, w * 0.94, h * 0.16, 1.2);
  drawLayeredPine(ctx, w * 0.07, h * 0.86, 1.1);
  drawLayeredPine(ctx, w * 0.93, h * 0.85, 1.15);

  // Ice-rimmed crystal winter pond with layered depth
  ctx.fillStyle = '#BAE6FD';
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w * 0.375, h * 0.355, 0, 0, Math.PI * 2);
  ctx.fill();

  const pond = ctx.createRadialGradient(w / 2, h / 2, 30, w / 2, h / 2, Math.min(w, h) * 0.45);
  pond.addColorStop(0, '#38BDF8');
  pond.addColorStop(0.6, '#0284C7');
  pond.addColorStop(1, '#0C4A6E');
  ctx.fillStyle = pond;
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w * 0.355, h * 0.335, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 7;
  ctx.stroke();

  // Animated specular lake ripples
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const r = ((time * 28 + i * 70) % 210) + 20;
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, r * 1.4, r * 0.8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Swimming fish silhouettes
  const fish = (state.pondFish as Array<{ x: number; y: number; vx: number; size: number }>) || [];
  for (const f of fish) {
    const fx = f.x * w;
    const fy = f.y * h;
    ctx.save();
    ctx.translate(fx, fy);
    if (f.vx < 0) ctx.scale(-1, 1);
    ctx.fillStyle = 'rgba(7, 89, 133, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 19 * f.size, 8.5 * f.size, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-16 * f.size, 0);
    ctx.lineTo(-28 * f.size, -9 * f.size);
    ctx.lineTo(-28 * f.size, 9 * f.size);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // The anglers stand along the near shore, all seen from behind, so every rod can copy its player's
  // phone the way the player sees it: right is right, up is up, "toward the TV" is out over the water.
  const anglers = (state.anglers as Array<Record<string, unknown>>) || [];
  const n = Math.max(1, anglers.length);
  const nowMs = time * 1000;
  const spread = (Math.min(190, 70 * (n - 1)) * Math.PI) / 180;
  const rodLen = Math.max(44, Math.min(h * 0.15, w * 0.16));
  anglers.forEach((a, idx) => {
    const ang = n === 1 ? Math.PI / 2 : Math.PI / 2 + spread / 2 - (idx / (n - 1)) * spread;
    const ax = w / 2 + Math.cos(ang) * w * 0.43;
    const ay = h / 2 + Math.sin(ang) * h * 0.41;
    const bobX = w / 2 + Math.cos(ang) * w * 0.22;
    const bobY = h / 2 + Math.sin(ang) * h * 0.2;
    const st = String(a.state || 'idle');
    const color = String(a.color);
    const id = String(a.playerId);
    const slot = mirrorSlot('fishing', id, nowMs);
    const sinceChange = sinceStateChange(slot, st, nowMs);
    const cast = st === 'waiting' || st === 'bite' || st === 'reeling';

    // The rod copies the player's phone live. Touch players and bots get a canned rod (in the angler's
    // own frame, facing the middle of the pond): held up while idle, whipped forward on the cast,
    // lowered while waiting, twitching on a bite, pumping while reeling, raised with the catch.
    let lift = 1.02 + Math.sin(time * 1.3 + idx * 2.1) * 0.04;
    let yaw = Math.sin(time * 0.9 + idx * 1.7) * 0.07;
    let cannedSpeed = 0;
    if (st === 'waiting') {
      lift = 0.56 + Math.sin(time * 1.1 + idx) * 0.03;
      if (sinceChange < 240 && slot.prevState === 'idle') {
        lift = 1.9 - (sinceChange / 240) * 1.55;
        cannedSpeed = 500;
      }
    } else if (st === 'bite') {
      lift = 0.36 + Math.sin(time * 31) * 0.05;
    } else if (st === 'reeling') {
      lift = 0.98 + Math.sin(time * 9 + idx) * 0.15;
      yaw += Math.sin(time * 4.3 + idx) * 0.09;
    } else if (st === 'caught') {
      // Held up and out to the side, so the catch swings clear of the CAUGHT badge.
      lift = 0.92;
      yaw = (ax > w / 2 + 1 ? -1 : 1) * 1.15;
    }
    const cannedAxis = easeAxisToward(slot, 0, axisFromAngles(yaw, lift), 70);
    const pose = heldPose(id, { axis: cannedAxis, speed: cannedSpeed });
    // Anglers out on the sides are turned only part-way toward the pond: enough that a forward cast
    // heads over the water, little enough that the player's right still reads as right on screen.
    const turn = (ang - Math.PI / 2) * 0.55;
    const dir = projectFromBehind(turnPose(pose.axis, Math.sin(turn), Math.cos(turn)));
    const side: 1 | -1 = ax > w / 2 + 1 ? -1 : 1;
    const handX = ax + side * 30;
    const handY = ay + 3;
    const tip0X = handX + dir.x * rodLen;
    const tip0Y = handY + dir.y * rodLen;

    // The float: out on the water once cast, otherwise reeled in and hanging from the rod tip (it
    // trails behind a moving tip). It flies between the two, so the line never lets go of the rod.
    const out = easeToward(slot, 3, cast ? 1 : 0, 110, 80);
    const hang = rodLen * 0.3;
    let hangX = easeToward(slot, 4, tip0X, 130) - tip0X;
    let hangY = Math.max(hang * 0.3, easeToward(slot, 5, tip0Y + hang, 130) - tip0Y);
    const hangLen = Math.hypot(hangX, hangY) || 1;
    hangX = (hangX / hangLen) * hang;
    hangY = (hangY / hangLen) * hang;
    const waterY = bobY + (st === 'bite' ? 6 : Math.sin(time * 4 + idx) * 2);
    const float0X = tip0X + hangX + (bobX - tip0X - hangX) * out;
    const float0Y = tip0Y + hangY + (waterY - tip0Y - hangY) * out - Math.sin(out * Math.PI) * h * 0.05;

    // A fish on the line bends the rod tip toward it.
    const tens = Number(a.tension || 0) / 100;
    const loadTarget =
      st === 'bite' ? 0.1 : st === 'reeling' ? 0.1 + tens * 0.13 + Math.sin(time * 26) * 0.02 : st === 'caught' ? 0.07 : 0.012;
    const load = easeToward(slot, 6, loadTarget, 60, 140) * rodLen;
    const pullLen = Math.hypot(float0X - tip0X, float0Y - tip0Y) || 1;
    const pullX = ((float0X - tip0X) / pullLen) * load;
    const pullY = ((float0Y - tip0Y) / pullLen) * load;
    const tipX = tip0X + pullX;
    const tipY = tip0Y + pullY;
    const floatX = float0X + pullX * (1 - out);
    const floatY = float0Y + pullY * (1 - out);

    if (cast && out > 0.5) {
      const splash = st === 'bite' || st === 'reeling';
      if (splash) {
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(bobX, bobY, 17 + Math.sin(time * 20) * 6, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (st === 'reeling') {
        const prog = Number(a.reelProgress || 0) / 100;
        drawRoundedRect(ctx, bobX - 38, bobY - 32, 76, 11, 5.5);
        ctx.fillStyle = 'rgba(15,23,42,0.85)';
        ctx.fill();
        drawRoundedRect(ctx, bobX - 36, bobY - 30, 72 * prog, 7, 3.5);
        ctx.fillStyle = tens > 0.75 ? '#EF4444' : '#22C55E';
        ctx.fill();
      }
    }

    // Line (slack while waiting, taut with a fish on), then whatever is on the end of it. All of it
    // goes under the angler's token, so the rod never covers a BITE! or CAUGHT badge.
    drawSwingTrail(ctx, `rod:${id}`, tipX, tipY, pose.speed, '#E0F2FE', Math.max(2, rodLen * 0.035));
    drawFishingLine(ctx, tipX, tipY, floatX, floatY, st === 'waiting' ? out * pullLen * 0.1 : 0);
    if (st === 'caught') {
      // The catch, swinging from the rod tip.
      ctx.save();
      ctx.translate(floatX, floatY);
      ctx.rotate(Math.sin(time * 7 + idx) * 0.22);
      ctx.font = `${Math.round(Math.max(20, rodLen * 0.3))}px "Outfit", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(String(a.speciesEmoji || '🐟'), 0, -2);
      ctx.restore();
    } else {
      // Classic red-and-white fishing bobber (smaller while it hangs from the rod)
      const bobR = 6 + 3 * out;
      ctx.fillStyle = st === 'bite' ? '#EF4444' : color;
      ctx.beginPath();
      ctx.arc(floatX, floatY, bobR, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(floatX, floatY, bobR, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,23,42,0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(floatX, floatY, bobR, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawFishingRod(ctx, handX, handY, dir, rodLen, color, side, { pullX, pullY, glow: st === 'bite' });

    drawPlayerToken(ctx, ax, ay, 22, color, String(a.name), {
      playerId: id,
      meta,
      highlight: st === 'bite',
      badge: st === 'bite' ? 'BITE!! YANK!' : String(a.lastBanner || '') || undefined,
    });
    drawMitten(ctx, handX, handY, Math.max(5, rodLen * 0.062), color);
  });
}

export function renderRhythm(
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
  bg.addColorStop(0, fever ? '#4C1D95' : '#090D1F');
  bg.addColorStop(1, fever ? '#831843' : '#1E1B4B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Volumetric concert spotlights
  const beamColors = ['rgba(244,63,94,0.2)', 'rgba(250,204,21,0.18)', 'rgba(56,189,248,0.2)'];
  for (let i = 0; i < 3; i++) {
    const sx = w * (0.18 + i * 0.32) + Math.sin(time * 2.2 + i) * 55;
    ctx.fillStyle = beamColors[i];
    ctx.beginPath();
    ctx.moveTo(w * (0.2 + i * 0.3), 0);
    ctx.lineTo(sx - 120, h);
    ctx.lineTo(sx + 120, h);
    ctx.closePath();
    ctx.fill();
  }

  // Animated background stage equalizer bars
  for (let b = 0; b < 28; b++) {
    const bh = 28 + Math.abs(Math.sin(time * 5 + b * 0.7)) * 75;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect((b * w) / 28 + 4, h - bh, w / 28 - 8, bh);
  }

  const highwayW = Math.min(480, w * 0.44);
  const hx = (w - highwayW) / 2;
  const laneW = highwayW / 3;
  const laneColors = ['#EF4444', '#F59E0B', '#38BDF8'];
  const laneNames = ['LEFT', 'CENTER', 'RIGHT'];

  drawRoundedRect(ctx, hx - 14, 18, highwayW + 28, h - 36, 26);
  ctx.fillStyle = 'rgba(9, 14, 32, 0.88)';
  ctx.fill();
  ctx.strokeStyle = fever ? '#FACC15' : 'rgba(255,255,255,0.26)';
  ctx.lineWidth = 4;
  ctx.stroke();

  const hitY = Number(state.hitLineY ?? 0.84) * h;

  // Glowing horizontal beat laser line
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(hx, hitY);
  ctx.lineTo(hx + highwayW, hitY);
  ctx.stroke();

  for (let l = 0; l < 3; l++) {
    const lx = hx + l * laneW;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lx + laneW / 2, 34);
    ctx.lineTo(lx + laneW / 2, h - 34);
    ctx.stroke();

    // Sculpted chrome beat receptor
    ctx.save();
    ctx.shadowColor = laneColors[l];
    ctx.shadowBlur = 16;
    ctx.fillStyle = `${laneColors[l]}33`;
    ctx.strokeStyle = laneColors[l];
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(lx + laneW / 2, hitY, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 12px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(laneNames[l], lx + laneW / 2, hitY + 4);
  }

  // Crystalline falling beat gems
  const notes = (state.notes as Array<{ lane: number; y: number; isGolden: boolean }>) || [];
  for (const n of notes) {
    const nx = hx + n.lane * laneW + laneW / 2;
    const ny = n.y * h;
    const r = n.isGolden ? 24 : 20;
    const col = n.isGolden ? '#FDE047' : laneColors[n.lane];
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 14;
    const ng = ctx.createRadialGradient(nx - 6, ny - 6, 3, nx, ny, r);
    ng.addColorStop(0, '#FFFFFF');
    ng.addColorStop(0.4, col);
    ng.addColorStop(1, '#0F172A');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(nx, ny, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  const dancers = (state.dancers as Array<Record<string, unknown>>) || [];
  dancers.forEach((d, idx) => {
    const isLeft = idx % 2 === 0;
    const row = Math.floor(idx / 2);
    const dx = isLeft ? hx * 0.48 : w - hx * 0.48;
    const dy = 135 + row * 125 + (Boolean(d.dancing) ? -14 : Math.sin(time * 5 + idx) * 4);
    drawPlayerToken(ctx, dx, dy, 23, String(d.color), String(d.name), {
      playerId: String(d.playerId),
      meta,
      highlight: Number(d.combo) >= 6,
      badge: String(d.lastJudge || '') || (Number(d.combo) >= 3 ? `${d.combo}x` : undefined),
    });
  });
}

export function renderReflex(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  const phase = String(state.duelPhase || 'wait');
  const isDraw = phase === 'draw';

  // Atmospheric twilight / lightning standoff sky
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, isDraw ? '#EA580C' : '#090D1F');
  bg.addColorStop(0.56, isDraw ? '#FDE047' : '#312E81');
  bg.addColorStop(0.56, '#E2E8F0');
  bg.addColorStop(1, '#CBD5E1');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Flanking snow pines along horizon
  drawLayeredPine(ctx, w * 0.06, h * 0.56, 1.3);
  drawLayeredPine(ctx, w * 0.94, h * 0.56, 1.3);

  const cy = h * 0.31;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isDraw) {
    const scale = 1 + Math.sin(time * 32) * 0.06;
    ctx.translate(w / 2, cy);
    ctx.scale(scale, scale);
    ctx.shadowColor = '#FFFFFF';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#DC2626';
    ctx.font = '900 96px "Outfit", sans-serif';
    ctx.fillText('DRAW!!', 0, 0);
  } else if (state.fakeoutBanner) {
    drawCalloutPill(ctx, w / 2, cy, String(state.fakeoutBanner), '#38BDF8', '#0F172A');
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 48px "Outfit", sans-serif';
    ctx.fillText(phase === 'reveal' ? 'ROUND COMPLETE!' : 'HOLD STILL…', w / 2, cy);
  }
  ctx.restore();

  drawCalloutPill(ctx, 110, 40, `DUEL ${state.round}/${state.maxRounds}`, 'rgba(15,23,42,0.85)', '#FFFFFF');

  const duelists = (state.duelists as Array<Record<string, unknown>>) || [];
  const n = Math.max(1, duelists.length);
  const nowMs = time * 1000;
  const launcherLen = Math.max(36, Math.min(h * 0.1, w * 0.1));
  duelists.forEach((d, idx) => {
    const px = n === 1 ? w / 2 : w * 0.1 + (idx / (n - 1)) * w * 0.8;
    const py = h * 0.72 + (Boolean(d.foul) ? 24 : d.reactedMs !== null ? -18 : 0);
    const badge = Boolean(d.foul)
      ? 'SLIP!'
      : d.reactedMs !== null
      ? `${d.reactedMs} ms`
      : undefined;
    // The drawing hand holds a toy snowball launcher that copies the player's phone live: hanging by
    // the hip while they wait, whipped up when they draw. It is a standoff: duelists left of the
    // middle face right, those right of it face left, so "toward the TV" is "at the opponent"
    // (one dead centre is seen from behind). Touch players and bots get the same launcher canned.
    const id = String(d.playerId);
    const foul = Boolean(d.foul);
    const shot = !foul && d.reactedMs !== null;
    const facing = Math.abs(px - w / 2) < 1 ? 0 : px < w / 2 ? 1 : -1;
    const slot = mirrorSlot('reflex', id, nowMs);
    const since = sinceStateChange(slot, foul ? 'foul' : shot ? 'shot' : 'wait', nowMs);
    let lift = -1.3 + Math.sin(time * 1.7 + idx * 2.3) * 0.035;
    let yaw = Math.sin(time * 1.1 + idx) * 0.06;
    let tau = 90;
    let cannedSpeed = 0;
    if (shot) {
      // Snapped level at the opponent, with a kick from the shot.
      lift = since < 120 ? 0.5 : 0.06 + Math.sin(time * 2.1 + idx) * 0.02;
      tau = 36;
      if (since < 170) cannedSpeed = 800;
    } else if (foul) {
      // False start: it droops.
      lift = -1.48 + Math.sin(time * 2.6 + idx) * 0.05;
      yaw = 0.35;
      tau = 150;
    }
    const pose = heldPose(id, { axis: easeAxisToward(slot, 0, axisFromAngles(yaw, lift), tau), speed: cannedSpeed });
    // Three-quarter view (turned 62 degrees), so "at the opponent" runs across the screen while the
    // player's own left and right still show as left and right.
    const dir = projectFromBehind(facing === 0 ? pose.axis : turnPose(pose.axis, facing * 0.883, 0.469));
    // The arm reaches wherever the launcher points: down by the hip, out at the opponent, up in the air.
    const handSide: 1 | -1 = facing === -1 ? -1 : 1;
    const shoulderX = px + handSide * 30;
    const shoulderY = py + 8;
    const handX = shoulderX + dir.x * launcherLen * 0.5;
    const handY = shoulderY + dir.y * launcherLen * 0.5;
    ctx.save();
    if (foul) ctx.globalAlpha = 0.55;
    drawArm(ctx, shoulderX, shoulderY, handX, handY, 0, String(d.color), Math.max(4, launcherLen * 0.1));
    drawSnowballLauncher(ctx, handX, handY, dir, launcherLen, String(d.color), handSide, {
      loaded: !shot && !foul,
      trailKey: `draw:${id}`,
      speed: pose.speed,
    });
    ctx.restore();

    // The token goes on top, so a raised launcher never hides the reaction-time badge.
    drawPlayerToken(ctx, px, py, 25, String(d.color), String(d.name), {
      playerId: String(d.playerId),
      meta,
      highlight: d.reactedMs !== null,
      dim: Boolean(d.foul),
      badge,
    });
    if (shot && slot.prevState === 'wait') {
      // The snowball they just fired, off toward the opponent.
      if (facing === 0) drawSnowShot(ctx, shoulderX, shoulderY - launcherLen * 0.9, 0, -1, since, launcherLen * 0.14, h * 0.3, 0.6);
      else drawSnowShot(ctx, shoulderX + facing * launcherLen * 1.4, shoulderY - launcherLen * 0.5, facing, -0.05, since, launcherLen * 0.14, w * 0.34);
    }
  });
}

export function renderMemory(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  _time: number,
  meta: PlayerMetaMap
): void {
  const bg = ctx.createRadialGradient(w / 2, h * 0.4, 60, w / 2, h / 2, w * 0.7);
  bg.addColorStop(0, '#312E81');
  bg.addColorStop(1, '#090D1F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const memPhase = String(state.memPhase || 'watch');
  const litPad = state.litPad as number | null;

  drawCalloutPill(
    ctx,
    w / 2,
    42,
    memPhase === 'watch'
      ? `ROUND ${state.round}/${state.maxRounds} · WATCH THE ${state.sequenceLength} TOY BELLS`
      : `REPEAT ON YOUR PHONE! (${state.repeatTimer}s)`,
    memPhase === 'watch' ? '#FACC15' : '#10B981',
    '#0F172A'
  );

  // Brass & mahogany workshop console tray behind the 4 musical bells
  const bw = Math.min(182, w * 0.18);
  const gap = 24;
  const totalW = bw * 4 + gap * 3;
  const startX = (w - totalW) / 2;
  const by = h * 0.22;

  drawRoundedRect(ctx, startX - 24, by - 22, totalW + 48, bw + 44, 34);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();

  const bells = [
    { id: 0, name: 'RED STAR', color: '#DC2626', glow: '#FCA5A5' },
    { id: 1, name: 'BLUE BELL', color: '#2563EB', glow: '#93C5FD' },
    { id: 2, name: 'GREEN TREE', color: '#059669', glow: '#6EE7B7' },
    { id: 3, name: 'GOLD DRUM', color: '#D97706', glow: '#FDE047' },
  ];

  bells.forEach((b, i) => {
    const isLit = litPad === i;
    const x = startX + i * (bw + gap);
    ctx.save();
    if (isLit) {
      ctx.shadowColor = b.glow;
      ctx.shadowBlur = 46;
    }
    drawRoundedRect(ctx, x, by, bw, bw, 28);
    ctx.fillStyle = isLit ? b.glow : b.color;
    ctx.globalAlpha = isLit ? 1 : 0.78;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Glossy Apple top specular reflection
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    drawRoundedRect(ctx, x + 10, by + 8, bw - 20, bw * 0.32, 16);
    ctx.fill();

    drawRoundedRect(ctx, x, by, bw, bw, 28);
    ctx.strokeStyle = isLit ? '#FFFFFF' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = isLit ? 6 : 3;
    ctx.stroke();

    // Custom crisp vector icon inside each pad (zero OS emoji!)
    const icx = x + bw / 2;
    const icy = by + bw * 0.45;
    ctx.fillStyle = '#FFFFFF';
    if (i === 0) {
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const rad = k % 2 === 0 ? 30 : 13;
        const a = (k * Math.PI) / 5 - Math.PI / 2;
        if (k === 0) ctx.moveTo(icx + Math.cos(a) * rad, icy + Math.sin(a) * rad);
        else ctx.lineTo(icx + Math.cos(a) * rad, icy + Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
    } else if (i === 1) {
      ctx.beginPath();
      ctx.arc(icx, icy - 4, 20, Math.PI, 0);
      ctx.lineTo(icx + 26, icy + 18);
      ctx.lineTo(icx - 26, icy + 18);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(icx, icy + 22, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (i === 2) {
      ctx.beginPath();
      ctx.moveTo(icx, icy - 28);
      ctx.lineTo(icx + 26, icy + 18);
      ctx.lineTo(icx - 26, icy + 18);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(icx - 6, icy + 18, 12, 10);
    } else {
      ctx.beginPath();
      ctx.ellipse(icx, icy - 8, 26, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(icx - 26, icy - 8, 52, 22);
      ctx.beginPath();
      ctx.ellipse(icx, icy + 14, 26, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.font = '900 14px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isLit ? '#0F172A' : '#FFFFFF';
    ctx.fillText(b.name, x + bw / 2, by + bw * 0.83);
    ctx.restore();
  });

  const players = (state.players as Array<Record<string, unknown>>) || [];
  const n = Math.max(1, players.length);
  const seqLen = Number(state.sequenceLength || 3);
  players.forEach((p, idx) => {
    const px = n === 1 ? w / 2 : w * 0.1 + (idx / (n - 1)) * w * 0.8;
    const py = h * 0.78;
    const prog = Number(p.progress || 0);
    const done = Boolean(p.completedRound);
    drawPlayerToken(ctx, px, py, 22, String(p.color), String(p.name), {
      playerId: String(p.playerId),
      meta,
      highlight: done,
      badge: done ? 'CLEARED!' : `${prog}/${seqLen}`,
    });
  });
}

export function renderTrivia(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  _time: number,
  meta: PlayerMetaMap
): void {
  // Prime-time broadcast TV studio stage
  const bg = ctx.createRadialGradient(w / 2, h * 0.25, 50, w / 2, h / 2, w * 0.75);
  bg.addColorStop(0, '#3730A3');
  bg.addColorStop(0.6, '#1E1B4B');
  bg.addColorStop(1, '#0B0F26');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle decorative studio light rings
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.4, 240, 0, Math.PI * 2);
  ctx.arc(w / 2, h * 0.4, 380, 0, Math.PI * 2);
  ctx.stroke();

  const isDouble = Boolean(state.isDouble);
  drawCalloutPill(
    ctx,
    w / 2,
    40,
    `Q${state.questionNumber}/${state.totalQuestions} · ${String(state.category || '').toUpperCase()} ${isDouble ? '· 2x DOUBLE!' : ''} · ${state.phaseTimer}s`,
    isDouble ? '#FACC15' : '#38BDF8',
    '#0F172A'
  );

  // Glass-morphic question billboard
  drawRoundedRect(ctx, w * 0.08, 76, w * 0.84, 134, 26);
  ctx.fillStyle = 'rgba(9, 14, 32, 0.84)';
  ctx.fill();
  ctx.strokeStyle = isDouble ? '#FACC15' : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const qText = String(state.question || '');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 30px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const words = qText.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const test = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(test).width > w * 0.76) {
      lines.push(cur);
      cur = word;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  lines.forEach((line, i) => {
    ctx.fillText(line, w / 2, 143 + (i - (lines.length - 1) / 2) * 38);
  });

  const choices = (state.choices as string[]) || [];
  const correctIdx = state.correctIndex as number | null;
  const quizPhase = String(state.quizPhase || 'question');
  const boxColors = ['#E63946', '#2563EB', '#10B981', '#F59E0B'];
  const letters = ['A', 'B', 'C', 'D'];
  const bw = w * 0.4;
  const bh = 96;

  choices.forEach((choice, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const bx = w * 0.08 + col * (bw + w * 0.04);
    const by = 236 + row * (bh + 20);
    const isCorrect = quizPhase === 'reveal' && correctIdx === i;
    const dim = quizPhase === 'reveal' && correctIdx !== i;

    ctx.save();
    if (dim) ctx.globalAlpha = 0.32;
    // Bevel shadow
    drawRoundedRect(ctx, bx, by + 6, bw, bh, 22);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();

    drawRoundedRect(ctx, bx, by, bw, bh, 22);
    ctx.fillStyle = boxColors[i];
    ctx.fill();
    // Top gloss highlight
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    drawRoundedRect(ctx, bx + 8, by + 6, bw - 16, bh * 0.34, 14);
    ctx.fill();

    drawRoundedRect(ctx, bx, by, bw, bh, 22);
    ctx.strokeStyle = isCorrect ? '#FDE047' : 'rgba(255,255,255,0.38)';
    ctx.lineWidth = isCorrect ? 7 : 2.5;
    ctx.stroke();

    ctx.fillStyle = 'rgba(15,23,42,0.36)';
    ctx.beginPath();
    ctx.arc(bx + 38, by + bh / 2, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 22px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letters[i], bx + 38, by + bh / 2 + 1);

    ctx.textAlign = 'left';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(choice.slice(0, 32), bx + 74, by + bh / 2 + 1);
    ctx.restore();
  });

  const players = (state.players as Array<Record<string, unknown>>) || [];
  const n = Math.max(1, players.length);
  players.forEach((p, idx) => {
    const px = n === 1 ? w / 2 : w * 0.1 + (idx / (n - 1)) * w * 0.8;
    const py = h - 78;
    const badge =
      quizPhase === 'reveal'
        ? Boolean(p.isCorrect)
          ? 'CORRECT!'
          : 'MISS'
        : Boolean(p.answered)
        ? 'LOCKED'
        : undefined;
    drawPlayerToken(ctx, px, py, 21, String(p.color), String(p.name), {
      playerId: String(p.playerId),
      meta,
      highlight: Boolean(p.isCorrect),
      badge,
    });
  });
}
