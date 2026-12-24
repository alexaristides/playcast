import { drawCalloutPill, drawPlayerToken, drawRoundedRect } from './renderUtils';

export function renderFishing(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number
): void {
  // Snowy shore
  ctx.fillStyle = '#E0F2FE';
  ctx.fillRect(0, 0, w, h);

  // Crystal winter pond
  const pond = ctx.createRadialGradient(w / 2, h / 2, 30, w / 2, h / 2, Math.min(w, h) * 0.45);
  pond.addColorStop(0, '#38BDF8');
  pond.addColorStop(0.7, '#0284C7');
  pond.addColorStop(1, '#075985');
  ctx.fillStyle = pond;
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w * 0.36, h * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 8;
  ctx.stroke();

  // Swimming fish silhouettes
  const fish = (state.pondFish as Array<{ x: number; y: number; vx: number; size: number }>) || [];
  for (const f of fish) {
    const fx = f.x * w;
    const fy = f.y * h;
    ctx.save();
    ctx.translate(fx, fy);
    if (f.vx < 0) ctx.scale(-1, 1);
    ctx.fillStyle = 'rgba(7, 89, 133, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 18 * f.size, 8 * f.size, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-16 * f.size, 0);
    ctx.lineTo(-27 * f.size, -8 * f.size);
    ctx.lineTo(-27 * f.size, 8 * f.size);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Anglers positioned around the pond rim
  const anglers = (state.anglers as Array<Record<string, unknown>>) || [];
  const n = Math.max(1, anglers.length);
  anglers.forEach((a, idx) => {
    const ang = (idx / n) * Math.PI * 2 - Math.PI / 2;
    const ax = w / 2 + Math.cos(ang) * w * 0.43;
    const ay = h / 2 + Math.sin(ang) * h * 0.41;
    const bobX = w / 2 + Math.cos(ang) * w * 0.22;
    const bobY = h / 2 + Math.sin(ang) * h * 0.2;
    const st = String(a.state || 'idle');
    const color = String(a.color);

    if (st !== 'idle') {
      // Fishing line
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bobX, bobY);
      ctx.stroke();

      // Bobber + bite ripple
      const splash = st === 'bite' || st === 'reeling';
      if (splash) {
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(bobX, bobY, 16 + Math.sin(time * 18) * 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = st === 'bite' ? '#EF4444' : color;
      ctx.beginPath();
      ctx.arc(bobX, bobY + (st === 'bite' ? 6 : Math.sin(time * 4 + idx) * 2), 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Reeling progress bar near bobber
      if (st === 'reeling') {
        const prog = Number(a.reelProgress || 0) / 100;
        const tens = Number(a.tension || 0) / 100;
        drawRoundedRect(ctx, bobX - 36, bobY - 30, 72, 10, 5);
        ctx.fillStyle = 'rgba(15,23,42,0.8)';
        ctx.fill();
        drawRoundedRect(ctx, bobX - 34, bobY - 28, 68 * prog, 6, 3);
        ctx.fillStyle = tens > 0.75 ? '#EF4444' : '#22C55E';
        ctx.fill();
      }
    }

    drawPlayerToken(ctx, ax, ay, 22, color, String(a.name), {
      highlight: st === 'bite',
      badge: st === 'bite' ? '🎣 BITE!!' : String(a.lastBanner || '') || undefined,
    });
  });
}

export function renderRhythm(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  time: number
): void {
  const fever = Boolean(state.fever);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, fever ? '#4C1D95' : '#0F172A');
  bg.addColorStop(1, fever ? '#831843' : '#1E1B4B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Stage spotlights
  for (let i = 0; i < 3; i++) {
    const sx = w * (0.2 + i * 0.3) + Math.sin(time * 2 + i) * 40;
    const g = ctx.createRadialGradient(sx, 0, 10, sx, h * 0.5, 220);
    g.addColorStop(0, 'rgba(244, 114, 182, 0.22)');
    g.addColorStop(1, 'rgba(244, 114, 182, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // 3-Lane Highway in center
  const highwayW = Math.min(480, w * 0.44);
  const hx = (w - highwayW) / 2;
  const laneW = highwayW / 3;
  const laneColors = ['#EF4444', '#F59E0B', '#38BDF8'];
  const laneNames = ['LEFT', 'CENTER', 'RIGHT'];

  drawRoundedRect(ctx, hx - 12, 20, highwayW + 24, h - 40, 24);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.fill();
  ctx.strokeStyle = fever ? '#FACC15' : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.stroke();

  const hitY = Number(state.hitLineY ?? 0.84) * h;

  for (let l = 0; l < 3; l++) {
    const lx = hx + l * laneW;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lx + laneW / 2, 34);
    ctx.lineTo(lx + laneW / 2, h - 34);
    ctx.stroke();

    // Glowing receptor ring
    ctx.fillStyle = `${laneColors[l]}33`;
    ctx.strokeStyle = laneColors[l];
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(lx + laneW / 2, hitY, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 12px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(laneNames[l], lx + laneW / 2, hitY + 4);
  }

  // Falling notes
  const notes = (state.notes as Array<{ lane: number; y: number; isGolden: boolean }>) || [];
  for (const n of notes) {
    const nx = hx + n.lane * laneW + laneW / 2;
    const ny = n.y * h;
    ctx.fillStyle = n.isGolden ? '#FDE047' : laneColors[n.lane];
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(nx, ny, n.isGolden ? 24 : 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Dancing players on left & right wings
  const dancers = (state.dancers as Array<Record<string, unknown>>) || [];
  dancers.forEach((d, idx) => {
    const isLeft = idx % 2 === 0;
    const row = Math.floor(idx / 2);
    const dx = isLeft ? hx * 0.48 : w - hx * 0.48;
    const dy = 135 + row * 125 + (Boolean(d.dancing) ? -14 : Math.sin(time * 5 + idx) * 4);
    drawPlayerToken(ctx, dx, dy, 23, String(d.color), String(d.name), {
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
  time: number
): void {
  const phase = String(state.duelPhase || 'wait');
  const isDraw = phase === 'draw';

  // Dramatic sunset / lightning sky
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, isDraw ? '#F59E0B' : '#0F172A');
  bg.addColorStop(0.55, isDraw ? '#FDE047' : '#312E81');
  bg.addColorStop(0.55, '#E2E8F0');
  bg.addColorStop(1, '#CBD5E1');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Center dramatic cue
  const cy = h * 0.34;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isDraw) {
    const scale = 1 + Math.sin(time * 30) * 0.06;
    ctx.translate(w / 2, cy);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#DC2626';
    ctx.font = '900 96px "Outfit", sans-serif';
    ctx.fillText('⚡ DRAW!! ⚡', 0, 0);
  } else if (state.fakeoutBanner) {
    drawCalloutPill(ctx, w / 2, cy, String(state.fakeoutBanner), '#38BDF8', '#0F172A');
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 48px "Outfit", sans-serif';
    ctx.fillText(phase === 'reveal' ? 'ROUND COMPLETE!' : 'WAIT FOR THE SIGNAL...', w / 2, cy);
  }
  ctx.restore();

  drawCalloutPill(ctx, 110, 40, `DUEL ${state.round}/${state.maxRounds}`, 'rgba(15,23,42,0.8)', '#FFFFFF');

  // Duelists lined up across the snowy horizon
  const duelists = (state.duelists as Array<Record<string, unknown>>) || [];
  const n = Math.max(1, duelists.length);
  duelists.forEach((d, idx) => {
    const px = n === 1 ? w / 2 : w * 0.1 + (idx / (n - 1)) * w * 0.8;
    const py = h * 0.72 + (Boolean(d.foul) ? 26 : d.reactedMs !== null ? -18 : 0);
    const badge = Boolean(d.foul)
      ? 'SLIP! ❌'
      : d.reactedMs !== null
      ? `${d.reactedMs}ms ⚡`
      : undefined;
    drawPlayerToken(ctx, px, py, 25, String(d.color), String(d.name), {
      highlight: d.reactedMs !== null,
      dim: Boolean(d.foul),
      badge,
    });
  });
}

export function renderMemory(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  _time: number
): void {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#1E1B4B');
  bg.addColorStop(1, '#0F172A');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const memPhase = String(state.memPhase || 'watch');
  const litPad = state.litPad as number | null;

  drawCalloutPill(
    ctx,
    w / 2,
    42,
    memPhase === 'watch'
      ? `ROUND ${state.round}/${state.maxRounds} · 👀 WATCH THE ${state.sequenceLength} BELLS!`
      : `🔔 REPEAT ON YOUR PHONE! (${state.repeatTimer}s)`,
    memPhase === 'watch' ? '#F59E0B' : '#10B981',
    '#0F172A'
  );

  // 4 Giant Musical Toy Bells
  const bells = [
    { id: 0, name: 'RED STAR', color: '#EF4444', glow: '#FCA5A5', icon: '★' },
    { id: 1, name: 'BLUE BELL', color: '#2563EB', glow: '#93C5FD', icon: '🔔' },
    { id: 2, name: 'GREEN TREE', color: '#10B981', glow: '#6EE7B7', icon: '🎄' },
    { id: 3, name: 'GOLD DRUM', color: '#F59E0B', glow: '#FDE047', icon: '🥁' },
  ];

  const bw = Math.min(180, w * 0.18);
  const gap = 24;
  const totalW = bw * 4 + gap * 3;
  const startX = (w - totalW) / 2;
  const by = h * 0.22;

  bells.forEach((b, i) => {
    const isLit = litPad === i;
    const x = startX + i * (bw + gap);
    ctx.save();
    if (isLit) {
      ctx.shadowColor = b.glow;
      ctx.shadowBlur = 42;
    }
    drawRoundedRect(ctx, x, by, bw, bw, 28);
    ctx.fillStyle = isLit ? b.glow : b.color;
    ctx.globalAlpha = isLit ? 1 : 0.72;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = isLit ? '#FFFFFF' : 'rgba(255,255,255,0.28)';
    ctx.lineWidth = isLit ? 6 : 3;
    ctx.stroke();

    ctx.font = '700 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(b.icon, x + bw / 2, by + bw * 0.46);
    ctx.font = '800 15px "Outfit", sans-serif';
    ctx.fillText(b.name, x + bw / 2, by + bw * 0.8);
    ctx.restore();
  });

  // Player progress cards along bottom
  const players = (state.players as Array<Record<string, unknown>>) || [];
  const n = Math.max(1, players.length);
  const seqLen = Number(state.sequenceLength || 3);
  players.forEach((p, idx) => {
    const px = n === 1 ? w / 2 : w * 0.1 + (idx / (n - 1)) * w * 0.8;
    const py = h * 0.78;
    const prog = Number(p.progress || 0);
    const done = Boolean(p.completedRound);
    drawPlayerToken(ctx, px, py, 22, String(p.color), String(p.name), {
      highlight: done,
      badge: done ? 'CLEARED! ✅' : `${prog}/${seqLen}`,
    });
  });
}

export function renderTrivia(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  _scores: Record<string, number>,
  _time: number
): void {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#1E1B4B');
  bg.addColorStop(1, '#312E81');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const isDouble = Boolean(state.isDouble);
  drawCalloutPill(
    ctx,
    w / 2,
    40,
    `Q${state.questionNumber}/${state.totalQuestions} · ${String(state.category || '').toUpperCase()} ${isDouble ? '· 2x DOUBLE!' : ''} · ${state.phaseTimer}s`,
    isDouble ? '#FACC15' : '#38BDF8',
    '#0F172A'
  );

  // Question card
  drawRoundedRect(ctx, w * 0.08, 80, w * 0.84, 130, 24);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Wrap question text cleanly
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
    ctx.fillText(line, w / 2, 145 + (i - (lines.length - 1) / 2) * 38);
  });

  // 4 Color Answer Boxes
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
    const by = 238 + row * (bh + 20);
    const isCorrect = quizPhase === 'reveal' && correctIdx === i;
    const dim = quizPhase === 'reveal' && correctIdx !== i;

    ctx.save();
    if (dim) ctx.globalAlpha = 0.35;
    drawRoundedRect(ctx, bx, by, bw, bh, 20);
    ctx.fillStyle = boxColors[i];
    ctx.fill();
    ctx.strokeStyle = isCorrect ? '#FDE047' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = isCorrect ? 7 : 2.5;
    ctx.stroke();

    // Letter badge
    ctx.fillStyle = 'rgba(15,23,42,0.35)';
    ctx.beginPath();
    ctx.arc(bx + 36, by + bh / 2, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 22px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letters[i], bx + 36, by + bh / 2 + 1);

    ctx.textAlign = 'left';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(choice.slice(0, 32), bx + 72, by + bh / 2 + 1);
    ctx.restore();
  });

  // Players locked-in status bar at bottom
  const players = (state.players as Array<Record<string, unknown>>) || [];
  const n = Math.max(1, players.length);
  players.forEach((p, idx) => {
    const px = n === 1 ? w / 2 : w * 0.1 + (idx / (n - 1)) * w * 0.8;
    const py = h - 78;
    const badge =
      quizPhase === 'reveal'
        ? Boolean(p.isCorrect)
          ? 'RIGHT ✅'
          : 'MISS ❌'
        : Boolean(p.answered)
        ? 'LOCKED 🔒'
        : '...';
    drawPlayerToken(ctx, px, py, 20, String(p.color), String(p.name), {
      highlight: Boolean(p.isCorrect),
      badge,
    });
  });
}
