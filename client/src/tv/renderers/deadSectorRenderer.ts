import { drawCalloutPill, drawPlayerToken, drawRoundedRect, type PlayerMetaMap } from './renderUtils';

interface SerializedShooterPlayer {
  playerId: string;
  name: string;
  color: string;
  aimX: number;
  aimY: number;
  hp: number;
  maxHp: number;
  shields?: number;
  downed: boolean;
  reviveProgress: number;
  inCover: boolean;
  coverBlend: number;
  weapon: 'pistol' | 'shotgun' | 'smg' | 'magnum' | 'burst';
  weaponLabel: string;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  muzzleFlash: number;
  damageFlash: number;
  healFlash: number;
  shieldFlash?: number;
  recoil: number;
  kills: number;
  headshots: number;
  combo: number;
  lastCallout: string;
}

interface SerializedEnemy {
  id: number;
  kind: 'walker' | 'runner' | 'spitter' | 'licker' | 'riot' | 'brute' | 'boss';
  x: number;
  y: number;
  depth: number;
  scale: number;
  hp: number;
  maxHp: number;
  armorBroken: boolean;
  attackCharge: number;
  targetPlayerId: string;
  hitFlash: number;
  staggered: boolean;
  phase: number;
  mutated?: boolean;
  dying: boolean;
  dyingTimer: number;
  swaySeed: number;
}

interface SerializedProp {
  id: number;
  kind: 'barrel' | 'medkit' | 'crate_shotgun' | 'crate_smg' | 'crate_magnum' | 'crate_burst';
  x: number;
  y: number;
  depth: number;
  active: boolean;
  explodeTimer: number;
}

interface SerializedProjectile {
  id: number;
  kind: 'acid' | 'rocket';
  x: number;
  y: number;
  progress: number;
  targetPlayerId: string;
}

interface SerializedTracer {
  id: number;
  playerId: string;
  color: string;
  x: number;
  y: number;
  hit: boolean;
  crit: boolean;
  blast?: boolean;
  weapon: string;
  life: number;
}

function drawEnvironment(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  theme: string,
  time: number,
  parallaxX: number,
  sprintProgress: number
): void {
  const vx = vw * 0.5 + parallaxX * vw * 0.06;
  const vy = vh * 0.44;
  const sprintShift = sprintProgress > 0 ? (sprintProgress * 6) % 1 : 0;

  // Sky / Ceiling backdrop gradient
  const sky = ctx.createLinearGradient(0, 0, 0, vh);
  if (theme === 'alley') {
    sky.addColorStop(0, '#070B18');
    sky.addColorStop(0.45, '#18223C');
    sky.addColorStop(0.55, '#1E1B2E');
    sky.addColorStop(1, '#0A0D16');
  } else if (theme === 'mansion') {
    sky.addColorStop(0, '#12080E');
    sky.addColorStop(0.42, '#2B141E');
    sky.addColorStop(0.55, '#1C0F14');
    sky.addColorStop(1, '#0D0609');
  } else if (theme === 'lab') {
    sky.addColorStop(0, '#05151A');
    sky.addColorStop(0.45, '#0D2930');
    sky.addColorStop(0.55, '#0A1E24');
    sky.addColorStop(1, '#040C10');
  } else {
    // Helipad storm
    sky.addColorStop(0, '#040814');
    sky.addColorStop(0.38, '#172542');
    sky.addColorStop(0.54, '#111827');
    sky.addColorStop(1, '#060912');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, vw, vh);

  // Lightning flash for Mansion & Helipad
  if (theme === 'mansion' || theme === 'helipad') {
    const flashWave = Math.sin(time * 0.85) * Math.sin(time * 3.7);
    if (flashWave > 0.92) {
      ctx.fillStyle = `rgba(186, 230, 253, ${(flashWave - 0.92) * 3.2})`;
      ctx.fillRect(0, 0, vw, vh * 0.56);
    }
  }

  // Perspective corridor walls & floor
  const floorGrad = ctx.createLinearGradient(0, vy, 0, vh);
  if (theme === 'alley') {
    floorGrad.addColorStop(0, '#111827');
    floorGrad.addColorStop(1, '#1F2937');
  } else if (theme === 'mansion') {
    floorGrad.addColorStop(0, '#2A1215');
    floorGrad.addColorStop(1, '#451A1E');
  } else if (theme === 'lab') {
    floorGrad.addColorStop(0, '#0B1D26');
    floorGrad.addColorStop(1, '#163240');
  } else {
    floorGrad.addColorStop(0, '#111827');
    floorGrad.addColorStop(1, '#1E293B');
  }
  ctx.fillStyle = floorGrad;
  ctx.beginPath();
  ctx.moveTo(0, vh);
  ctx.lineTo(vx - vw * 0.22, vy);
  ctx.lineTo(vx + vw * 0.22, vy);
  ctx.lineTo(vw, vh);
  ctx.closePath();
  ctx.fill();

  // Perspective depth ribs / pillars (scrolls forward dramatically during rail transitions!)
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const t = ((i / 6 + sprintShift) % 1);
    const depth = t * t; // perspective foreshortening
    const yFloor = vy + depth * (vh - vy);
    const yCeil = vy - depth * vy * 0.92;
    const halfW = vw * (0.2 + depth * 0.42);

    ctx.strokeStyle =
      theme === 'lab'
        ? `rgba(45, 212, 191, ${0.12 + depth * 0.22})`
        : theme === 'mansion'
        ? `rgba(251, 191, 36, ${0.1 + depth * 0.16})`
        : `rgba(148, 163, 184, ${0.1 + depth * 0.18})`;
    ctx.lineWidth = 1.5 + depth * 2.5;

    // Floor line
    ctx.beginPath();
    ctx.moveTo(vx - halfW, yFloor);
    ctx.lineTo(vx + halfW, yFloor);
    ctx.stroke();

    // Wall pillars
    if (theme !== 'helipad') {
      ctx.beginPath();
      ctx.moveTo(vx - halfW, yCeil);
      ctx.lineTo(vx - halfW, yFloor);
      ctx.moveTo(vx + halfW, yCeil);
      ctx.lineTo(vx + halfW, yFloor);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Theme-specific signature details
  if (theme === 'alley') {
    // Distant burning amber firelight & police strobe glow
    const fireGlow = ctx.createRadialGradient(vx - vw * 0.16, vy + 6, 4, vx - vw * 0.16, vy + 6, vw * 0.26);
    fireGlow.addColorStop(0, `rgba(249, 115, 22, ${0.42 + Math.sin(time * 9) * 0.08})`);
    fireGlow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = fireGlow;
    ctx.fillRect(0, 0, vw, vh);

    const strobeBlue = Math.sin(time * 10) > 0;
    const strobeGrad = ctx.createRadialGradient(vx + vw * 0.22, vy + 8, 2, vx + vw * 0.22, vy + 8, vw * 0.22);
    strobeGrad.addColorStop(0, strobeBlue ? 'rgba(59,130,246,0.34)' : 'rgba(239,68,68,0.34)');
    strobeGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = strobeGrad;
    ctx.fillRect(0, 0, vw, vh);

    // Neon alley sign on left brick building
    ctx.save();
    ctx.fillStyle = 'rgba(244, 63, 94, 0.2)';
    ctx.strokeStyle = '#FB7185';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, vw * 0.06, vh * 0.16, vw * 0.14, vh * 0.075, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFE4E6';
    ctx.font = `900 ${Math.max(9, Math.round(vw * 0.017))}px "Fredoka", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RACCOON PD', vw * 0.13, vh * 0.198);
    ctx.restore();

    // Animated rain streaks
    ctx.save();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 28; i++) {
      const rx = ((i * 97 + time * 140) % (vw + 60)) - 30;
      const ry = ((i * 73 + time * 520) % (vh + 40)) - 20;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 5, ry + 18);
      ctx.stroke();
    }
    ctx.restore();
  } else if (theme === 'mansion') {
    // Crimson royal carpet runner
    ctx.fillStyle = 'rgba(153, 27, 27, 0.55)';
    ctx.beginPath();
    ctx.moveTo(vx - vw * 0.06, vy);
    ctx.lineTo(vx + vw * 0.06, vy);
    ctx.lineTo(vx + vw * 0.24, vh);
    ctx.lineTo(vx - vw * 0.24, vh);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Tall gothic arched moonlit windows at back wall
    for (const offset of [-0.11, 0, 0.11]) {
      const wx = vx + offset * vw;
      ctx.fillStyle = 'rgba(147, 197, 253, 0.16)';
      ctx.beginPath();
      ctx.arc(wx, vy - vh * 0.18, vw * 0.036, Math.PI, 0);
      ctx.lineTo(wx + vw * 0.036, vy - vh * 0.02);
      ctx.lineTo(wx - vw * 0.036, vy - vh * 0.02);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Flickering chandelier glow at top
    const chand = ctx.createRadialGradient(vx, vh * 0.1, 4, vx, vh * 0.1, vw * 0.25);
    chand.addColorStop(0, `rgba(253, 224, 71, ${0.32 + Math.sin(time * 7) * 0.06})`);
    chand.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = chand;
    ctx.fillRect(0, 0, vw, vh * 0.45);
  } else if (theme === 'lab') {
    // Glowing emerald bio-containment vats on both sides
    for (const side of [-1, 1]) {
      const vxVat = vx + side * vw * 0.34;
      const vatW = vw * 0.085;
      const vatH = vh * 0.34;
      const vatY = vh * 0.2;
      const g = ctx.createLinearGradient(vxVat - vatW / 2, vatY, vxVat + vatW / 2, vatY);
      g.addColorStop(0, 'rgba(16, 185, 129, 0.15)');
      g.addColorStop(0.5, 'rgba(52, 211, 153, 0.45)');
      g.addColorStop(1, 'rgba(16, 185, 129, 0.15)');
      ctx.fillStyle = g;
      drawRoundedRect(ctx, vxVat - vatW / 2, vatY, vatW, vatH, 8);
      ctx.fill();
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Rising bubbles
      ctx.fillStyle = 'rgba(209, 250, 229, 0.7)';
      for (let b = 0; b < 4; b++) {
        const by = vatY + vatH - (((time * 42 + b * 27) % (vatH - 12)) + 6);
        const bx = vxVat + Math.sin(time * 3 + b * 2) * (vatW * 0.22);
        ctx.beginPath();
        ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Red rotating emergency klaxon pulse
    const klaxon = (Math.sin(time * 5.2) + 1) * 0.5;
    const kGrad = ctx.createRadialGradient(vx, vh * 0.08, 2, vx, vh * 0.08, vw * 0.4);
    kGrad.addColorStop(0, `rgba(239, 68, 68, ${0.15 + klaxon * 0.26})`);
    kGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = kGrad;
    ctx.fillRect(0, 0, vw, vh * 0.55);
  } else {
    // Helipad evacuation — sweeping searchlights + yellow H + rescue chopper!
    for (const side of [-1, 1]) {
      const ang = Math.sin(time * 1.4 + side * 1.3) * 0.42;
      ctx.save();
      ctx.translate(vx + side * vw * 0.35, vy);
      ctx.rotate(ang);
      const beam = ctx.createLinearGradient(0, 0, 0, -vh * 0.7);
      beam.addColorStop(0, 'rgba(224, 242, 254, 0.3)');
      beam.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(-vw * 0.1, -vh * 0.7);
      ctx.lineTo(vw * 0.1, -vh * 0.7);
      ctx.lineTo(8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Helipad painted H ring on rooftop deck
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(vx, vh * 0.74, vw * 0.28, vh * 0.12, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
    ctx.font = `900 ${Math.round(vh * 0.11)}px "Titan One", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', vx, vh * 0.74);
    ctx.restore();

    // Hovering Rescue Chopper silhouette in upper sky
    const chopX = vx + Math.sin(time * 0.9) * vw * 0.08;
    const chopY = vh * 0.14 + Math.cos(time * 2.1) * 5;
    ctx.save();
    ctx.translate(chopX, chopY);
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.5;
    // Rotor blur
    const rotorW = 36 + Math.sin(time * 45) * 14;
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.7)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-rotorW, -14);
    ctx.lineTo(rotorW, -14);
    ctx.stroke();
    // Fuselage
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(18, -3, 24, 5);
    // Blinking red nav light & spotlight
    ctx.fillStyle = Math.sin(time * 9) > 0 ? '#EF4444' : '#FDE047';
    ctx.beginPath();
    ctx.arc(-18, 2, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Heavy storm rain
    ctx.save();
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.26)';
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 34; i++) {
      const rx = ((i * 89 + time * 190) % (vw + 60)) - 30;
      const ry = ((i * 67 + time * 640) % (vh + 40)) - 20;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 8, ry + 20);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawProp(
  ctx: CanvasRenderingContext2D,
  pr: SerializedProp,
  vw: number,
  vh: number,
  time: number
): void {
  const px = ((pr.x + 1) * 0.5) * vw;
  const py = ((pr.y + 1) * 0.5) * vh;
  const sz = Math.min(vw, vh) * (0.068 + pr.depth * 0.045);

  if (!pr.active && pr.explodeTimer > 0) {
    // Dramatic barrel fireball!
    const u = 1 - pr.explodeTimer / 0.72;
    const r = sz * (1.2 + u * 5.2);
    ctx.save();
    const g = ctx.createRadialGradient(px, py, r * 0.1, px, py, r);
    g.addColorStop(0, `rgba(255, 255, 255, ${(1 - u) * 0.95})`);
    g.addColorStop(0.35, `rgba(251, 146, 60, ${(1 - u) * 0.85})`);
    g.addColorStop(0.75, `rgba(220, 38, 38, ${(1 - u) * 0.6})`);
    g.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (!pr.active) return;

  ctx.save();
  const pulse = 1 + Math.sin(time * 6 + pr.id) * 0.06;
  ctx.translate(px, py);
  ctx.scale(pulse, pulse);

  if (pr.kind === 'barrel') {
    // Red Explosive Bio-Fuel Barrel
    ctx.shadowColor = '#EF4444';
    ctx.shadowBlur = 16;
    drawRoundedRect(ctx, -sz * 0.55, -sz * 0.85, sz * 1.1, sz * 1.65, 8);
    const bg = ctx.createLinearGradient(-sz * 0.55, 0, sz * 0.55, 0);
    bg.addColorStop(0, '#991B1B');
    bg.addColorStop(0.45, '#EF4444');
    bg.addColorStop(1, '#7F1D1D');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = '#FCA5A5';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Yellow hazard band + flame diamond
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(-sz * 0.54, -sz * 0.16, sz * 1.08, sz * 0.32);
    ctx.fillStyle = '#0F172A';
    ctx.font = `900 ${Math.max(9, Math.round(sz * 0.34))}px "Fredoka", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BOOM', 0, 0);
  } else if (pr.kind === 'medkit') {
    // Glowing Resident Evil Green Herb / First-Aid Box
    ctx.shadowColor = '#10B981';
    ctx.shadowBlur = 20;
    drawRoundedRect(ctx, -sz * 0.72, -sz * 0.58, sz * 1.44, sz * 1.16, 10);
    ctx.fillStyle = '#ECFDF5';
    ctx.fill();
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#10B981';
    ctx.fillRect(-sz * 0.16, -sz * 0.36, sz * 0.32, sz * 0.72);
    ctx.fillRect(-sz * 0.36, -sz * 0.16, sz * 0.72, sz * 0.32);
    ctx.fillStyle = '#A7F3D0';
    ctx.font = `900 ${Math.max(8, Math.round(sz * 0.28))}px "Fredoka", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('HEAL', 0, sz * 0.84);
  } else {
    // Glowing Tactical Weapon Supply Crate
    const accent =
      pr.kind === 'crate_shotgun'
        ? '#FB923C'
        : pr.kind === 'crate_smg'
        ? '#22D3EE'
        : pr.kind === 'crate_burst'
        ? '#A855F7'
        : '#FACC15';
    const label =
      pr.kind === 'crate_shotgun'
        ? 'SHOTGUN'
        : pr.kind === 'crate_smg'
        ? 'SMG'
        : pr.kind === 'crate_burst'
        ? 'PULSE'
        : 'MAGNUM';

    ctx.shadowColor = accent;
    ctx.shadowBlur = 18;
    drawRoundedRect(ctx, -sz * 0.78, -sz * 0.56, sz * 1.56, sz * 1.12, 8);
    ctx.fillStyle = '#1E293B';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = accent;
    ctx.fillRect(-sz * 0.72, -sz * 0.18, sz * 1.44, sz * 0.36);
    ctx.fillStyle = '#0F172A';
    ctx.font = `900 ${Math.max(8, Math.round(sz * 0.27))}px "Fredoka", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0);
  }

  ctx.restore();
}

function drawEnemy(
  ctx: CanvasRenderingContext2D,
  e: SerializedEnemy,
  vw: number,
  vh: number,
  time: number,
  viewerPlayerId: string
): void {
  const px = ((e.x + 1) * 0.5) * vw;
  const py = ((e.y + 1) * 0.5) * vh;
  const unit = Math.min(vw, vh) * 0.5;
  const sc = e.scale;

  const wobble = e.dying ? 0 : Math.sin(time * (e.kind === 'runner' ? 11 : 4.2) + e.swaySeed) * 6 * sc;
  const bob = e.dying ? 0 : Math.abs(Math.cos(time * (e.kind === 'runner' ? 11 : 4.2) + e.swaySeed)) * 5 * sc;
  const collapse = e.dying ? Math.min(1, (0.42 - Math.min(0.42, e.dyingTimer)) / 0.42) : 0;

  ctx.save();
  ctx.translate(px + wobble * 0.45, py - bob + collapse * 32 * sc);
  if (e.dying) {
    ctx.globalAlpha = Math.max(0, 1 - collapse * 0.9);
    ctx.rotate(collapse * 0.65);
  } else if (e.staggered) {
    ctx.rotate(Math.sin(time * 40) * 0.12);
  }

  // Loop 2+ Overdrive mutation aura!
  if (!e.dying && e.mutated && e.kind !== 'boss') {
    const mg = ctx.createRadialGradient(0, 0, unit * 0.04 * sc, 0, 0, unit * 0.24 * sc);
    mg.addColorStop(0, 'rgba(192, 132, 252, 0.34)');
    mg.addColorStop(1, 'rgba(192, 132, 252, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(0, 0, unit * 0.24 * sc, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ground shadow (except ceiling licker)
  if (e.kind !== 'licker') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, unit * 0.34 * sc, unit * 0.16 * sc, unit * 0.045 * sc, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const flashWhite = e.hitFlash > 0.35;

  if (e.kind === 'boss') {
    // BIO-TYRANT OMEGA (Massive Resident Evil Nemesis/Tyrant Silhouette!)
    const enraged = e.phase === 2;
    const torsoW = unit * 0.32 * sc;
    const torsoH = unit * 0.36 * sc;

    if (enraged) {
      ctx.save();
      const aura = ctx.createRadialGradient(0, 0, torsoW * 0.2, 0, 0, torsoW * 1.25);
      aura.addColorStop(0, 'rgba(239, 68, 68, 0.42)');
      aura.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, torsoW * 1.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Trenchcoat torso
    drawRoundedRect(ctx, -torsoW / 2, -torsoH * 0.42, torsoW, torsoH, 16);
    ctx.fillStyle = flashWhite ? '#FFFFFF' : '#1E293B';
    ctx.fill();
    ctx.strokeStyle = enraged ? '#F87171' : '#64748B';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Giant mutated claw arm (right) & armored arm (left)
    ctx.fillStyle = flashWhite ? '#FFFFFF' : '#7F1D1D';
    ctx.beginPath();
    ctx.ellipse(torsoW * 0.62, 0, torsoW * 0.22, torsoH * 0.42, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FCA5A5';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Claws
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 3;
    for (let c = -1; c <= 1; c++) {
      ctx.beginPath();
      ctx.moveTo(torsoW * 0.62 + c * 7, torsoH * 0.34);
      ctx.lineTo(torsoW * 0.68 + c * 10, torsoH * 0.56);
      ctx.stroke();
    }
    ctx.fillStyle = flashWhite ? '#FFFFFF' : '#334155';
    ctx.beginPath();
    ctx.ellipse(-torsoW * 0.56, 4, torsoW * 0.16, torsoH * 0.34, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Pulsing Exposed BIO-HEART CRITICAL WEAKSPOT on chest!
    const heartPulse = 1 + Math.sin(time * (enraged ? 14 : 7)) * 0.14;
    ctx.save();
    ctx.shadowColor = '#F43F5E';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.arc(0, unit * 0.01 * sc, unit * 0.068 * sc * heartPulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(0, unit * 0.01 * sc, unit * 0.032 * sc * heartPulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Head
    const headY = -unit * 0.17 * sc;
    const headR = unit * 0.088 * sc;
    ctx.fillStyle = flashWhite ? '#FFFFFF' : '#94A3B8';
    ctx.beginPath();
    ctx.arc(0, headY, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#F87171';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Glowing Tyrant eyes & stitched jaw
    ctx.fillStyle = '#EF4444';
    ctx.shadowColor = '#EF4444';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(-headR * 0.34, headY - headR * 0.12, headR * 0.18, 0, Math.PI * 2);
    ctx.arc(headR * 0.34, headY - headR * 0.12, headR * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  } else if (e.kind === 'licker') {
    // Ceiling Crawler (Crimson Muscle + Exposed Brain!)
    const r = unit * 0.12 * sc;
    // Spidery clinging limbs to ceiling
    ctx.strokeStyle = flashWhite ? '#FFFFFF' : '#991B1B';
    ctx.lineWidth = Math.max(3, 6 * sc);
    ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.4, 0);
      ctx.lineTo(s * r * 1.45, -r * 0.7);
      ctx.lineTo(s * r * 1.15, -r * 1.5);
      ctx.stroke();
    }
    // Exposed crimson head/brain
    ctx.fillStyle = flashWhite ? '#FFFFFF' : '#DC2626';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.95, r * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FDA4AF';
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.25, r * 0.62, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    // Whipping tongue
    ctx.strokeStyle = '#FB7185';
    ctx.lineWidth = Math.max(2, 4 * sc);
    ctx.beginPath();
    ctx.moveTo(0, r * 0.45);
    ctx.quadraticCurveTo(Math.sin(time * 12) * r * 0.7, r * 1.0, 0, r * 1.4);
    ctx.stroke();
  } else {
    // Humanoid Infected: walker, runner, spitter, riot, brute
    const isBrute = e.kind === 'brute';
    const isRiot = e.kind === 'riot';
    const isSpitter = e.kind === 'spitter';
    const isRunner = e.kind === 'runner';

    const bodyW = unit * (isBrute ? 0.25 : 0.18) * sc;
    const bodyH = unit * (isBrute ? 0.3 : 0.26) * sc;
    const headR = unit * (isBrute ? 0.068 : 0.062) * sc;
    const headY = -unit * (isBrute ? 0.135 : 0.125) * sc;

    // Outstretched zombie arms
    ctx.strokeStyle = flashWhite
      ? '#FFFFFF'
      : isSpitter
      ? '#CA8A04'
      : isRiot
      ? '#1E3A8A'
      : isBrute
      ? '#451A03'
      : '#475569';
    ctx.lineWidth = Math.max(4, (isBrute ? 14 : 9) * sc);
    ctx.lineCap = 'round';
    const armReach = Math.sin(time * (isRunner ? 12 : 4.5) + e.swaySeed) * 10 * sc;
    ctx.beginPath();
    ctx.moveTo(-bodyW * 0.45, -bodyH * 0.12);
    ctx.lineTo(-bodyW * 0.85, bodyH * 0.18 + armReach);
    ctx.moveTo(bodyW * 0.45, -bodyH * 0.12);
    ctx.lineTo(bodyW * 0.85, bodyH * 0.18 - armReach);
    ctx.stroke();

    // Torso
    drawRoundedRect(ctx, -bodyW / 2, -bodyH * 0.34, bodyW, bodyH, 10);
    ctx.fillStyle = flashWhite
      ? '#FFFFFF'
      : isSpitter
      ? '#EAB308'
      : isRiot
      ? '#1E293B'
      : isBrute
      ? '#7C2D12'
      : isRunner
      ? '#7F1D1D'
      : '#334155';
    ctx.fill();
    ctx.strokeStyle = isRiot && !e.armorBroken ? '#60A5FA' : 'rgba(255,255,255,0.28)';
    ctx.lineWidth = isRiot && !e.armorBroken ? 3 : 1.5;
    ctx.stroke();

    // Spitter glowing acid sac / Brute glowing weakspot / Riot SWAT badge
    if (isSpitter) {
      ctx.fillStyle = '#4ADE80';
      ctx.shadowColor = '#22C55E';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, bodyH * 0.08, bodyW * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else if (isRiot && !e.armorBroken) {
      ctx.fillStyle = '#3B82F6';
      ctx.fillRect(-bodyW * 0.32, -bodyH * 0.15, bodyW * 0.64, bodyH * 0.14);
    } else if (isBrute) {
      ctx.fillStyle = '#FB923C';
      ctx.beginPath();
      ctx.arc(0, -bodyH * 0.05, bodyW * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }

    // Head (clear crisp headshot target!)
    ctx.fillStyle = flashWhite
      ? '#FFFFFF'
      : isSpitter
      ? '#A3E635'
      : isRunner
      ? '#DC2626'
      : isBrute
      ? '#9A3412'
      : '#86EFAC';
    ctx.beginPath();
    ctx.arc(0, headY, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15,23,42,0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Riot helmet visor if intact
    if (isRiot && !e.armorBroken) {
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(0, headY - headR * 0.12, headR * 1.08, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(-headR * 0.65, headY - headR * 0.28, headR * 1.3, headR * 0.38);
    } else {
      // Glowing zombie eyes + snarling mouth
      ctx.fillStyle = isRunner ? '#FEF08A' : isSpitter ? '#4ADE80' : '#EF4444';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(-headR * 0.32, headY - headR * 0.12, headR * 0.18, 0, Math.PI * 2);
      ctx.arc(headR * 0.32, headY - headR * 0.12, headR * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.ellipse(0, headY + headR * 0.36, headR * 0.35, headR * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Health bar above damaged non-boss enemies
  if (!e.dying && e.kind !== 'boss' && e.hp < e.maxHp) {
    const bw = unit * 0.22 * sc;
    const by = -unit * 0.24 * sc;
    ctx.fillStyle = 'rgba(15,23,42,0.8)';
    ctx.fillRect(-bw / 2, by, bw, 5);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-bw / 2, by, bw * Math.max(0, e.hp / e.maxHp), 5);
  }

  // ICONIC TIME CRISIS TELEGRAPHED RED DANGER RING!
  if (!e.dying && e.attackCharge > 0) {
    const targetingMe = e.targetPlayerId === viewerPlayerId;
    const maxR = unit * (e.kind === 'boss' ? 0.36 : 0.24) * sc;
    const curR = maxR * (1.2 - e.attackCharge * 0.85);
    ctx.save();
    ctx.strokeStyle = targetingMe ? '#FF1E42' : '#FBBF24';
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 16;
    ctx.lineWidth = targetingMe ? 4.5 : 3;
    ctx.beginPath();
    ctx.arc(0, -unit * 0.06 * sc, Math.max(8, curR), 0, Math.PI * 2);
    ctx.stroke();

    // Inner lock reticle + DANGER! text
    ctx.font = `900 ${Math.max(10, Math.round(13 * sc))}px "Titan One", "Fredoka", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = targetingMe ? '#FFE4E6' : '#FEF3C7';
    ctx.strokeStyle = 'rgba(15,23,42,0.9)';
    ctx.lineWidth = 4;
    const warn = targetingMe ? 'DANGER! COVER!' : 'SAVE ALLY!';
    ctx.strokeText(warn, 0, -unit * 0.26 * sc);
    ctx.fillText(warn, 0, -unit * 0.26 * sc);
    ctx.restore();
  }

  ctx.restore();
}

function drawProjectile(
  ctx: CanvasRenderingContext2D,
  pr: SerializedProjectile,
  vw: number,
  vh: number,
  time: number,
  viewerPlayerId: string
): void {
  const px = ((pr.x + 1) * 0.5) * vw;
  const py = ((pr.y + 1) * 0.5) * vh;
  const r = Math.min(vw, vh) * (pr.kind === 'rocket' ? 0.048 : 0.036) * (0.55 + pr.progress * 1.15);
  const targetingMe = pr.targetPlayerId === viewerPlayerId;

  ctx.save();
  ctx.translate(px, py);
  const col = pr.kind === 'rocket' ? '#F97316' : '#4ADE80';
  ctx.shadowColor = col;
  ctx.shadowBlur = 22;
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
  ctx.fill();

  // Pulsing "SHOOT!" ring around incoming projectile
  ctx.strokeStyle = targetingMe ? '#FF1E42' : '#FDE047';
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 4]);
  ctx.rotate(time * 6);
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.rotate(-time * 6);
  ctx.font = '900 11px "Fredoka", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('SHOOT!', 0, -r * 1.85);
  ctx.restore();
}

function drawFirstPersonGun(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  p: SerializedShooterPlayer,
  time: number
): void {
  if (p.downed || p.coverBlend > 0.72) return;
  const gx = vw * 0.68 + p.aimX * vw * 0.14;
  const gy = vh * 0.94 + p.coverBlend * vh * 0.25 + p.recoil * 18 + Math.sin(time * 3) * 2.5;
  const angle = p.aimX * 0.22 - p.recoil * 0.16;

  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(angle);

  // Muzzle flash starburst!
  if (p.muzzleFlash > 0.08) {
    ctx.save();
    ctx.translate(-12, -vh * 0.14);
    ctx.globalAlpha = p.muzzleFlash;
    const fr = (22 + (p.weapon === 'shotgun' || p.weapon === 'magnum' ? 24 : 10)) * p.muzzleFlash;
    const fg = ctx.createRadialGradient(0, 0, 2, 0, 0, fr);
    fg.addColorStop(0, '#FFFFFF');
    fg.addColorStop(0.45, '#FDE047');
    fg.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(0, 0, fr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Stylized Tactical Gun Slide + Player Accent Strip
  const gunW = p.weapon === 'shotgun' ? 32 : p.weapon === 'smg' ? 28 : 22;
  const gunH = p.weapon === 'shotgun' ? vh * 0.19 : vh * 0.15;
  drawRoundedRect(ctx, -gunW / 2 - 10, -gunH, gunW, gunH, 6);
  ctx.fillStyle = '#1E293B';
  ctx.fill();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Player-colored LED tactical rail along top of slide
  ctx.fillStyle = p.color;
  ctx.fillRect(-gunW * 0.18 - 10, -gunH + 6, gunW * 0.36, gunH * 0.55);

  ctx.restore();
}

function drawCoverBarricade(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  p: SerializedShooterPlayer
): void {
  const b = p.coverBlend;
  if (b <= 0.02) return;
  const wallH = vh * (0.14 + b * 0.62);
  const wallY = vh - wallH;

  ctx.save();
  const g = ctx.createLinearGradient(0, wallY, 0, vh);
  g.addColorStop(0, '#334155');
  g.addColorStop(0.15, '#1E293B');
  g.addColorStop(1, '#090F1D');
  ctx.fillStyle = g;
  ctx.fillRect(0, wallY, vw, wallH);

  // Yellow/black tactical hazard stripe along top lip of barricade
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(0, wallY, vw, 10);
  ctx.fillStyle = '#0F172A';
  for (let x = -20; x < vw + 20; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, wallY);
    ctx.lineTo(x + 16, wallY);
    ctx.lineTo(x + 8, wallY + 10);
    ctx.lineTo(x - 8, wallY + 10);
    ctx.closePath();
    ctx.fill();
  }

  if (b > 0.45) {
    ctx.globalAlpha = Math.min(1, (b - 0.45) * 2);
    ctx.fillStyle = '#38BDF8';
    ctx.font = `900 ${Math.max(16, Math.round(vw * 0.048))}px "Titan One", "Fredoka", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.reloading ? 'IN COVER · RELOADING…' : 'PROTECTED IN COVER', vw / 2, wallY + wallH * 0.44);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `800 ${Math.max(11, Math.round(vw * 0.024))}px "Nunito", sans-serif`;
    ctx.fillText('Release COVER on phone to pop up & shoot!', vw / 2, wallY + wallH * 0.6);
  }
  ctx.restore();
}

function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  aimX: number,
  aimY: number,
  color: string,
  isOwner: boolean,
  label: string,
  recoil: number
): void {
  const cx = ((aimX + 1) * 0.5) * vw;
  const cy = ((aimY + 1) * 0.5) * vh;
  const r = (isOwner ? 20 : 12) + recoil * 9;

  ctx.save();
  ctx.globalAlpha = isOwner ? 0.96 : 0.36;
  ctx.translate(cx, cy);

  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = isOwner ? 14 : 6;
  ctx.lineWidth = isOwner ? 3 : 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  if (isOwner) {
    // 4 crisp tactical brackets
    const gap = r * 0.48;
    const tip = r * 1.48;
    ctx.beginPath();
    ctx.moveTo(-tip, 0);
    ctx.lineTo(-gap, 0);
    ctx.moveTo(gap, 0);
    ctx.lineTo(tip, 0);
    ctx.moveTo(0, -tip);
    ctx.lineTo(0, -gap);
    ctx.moveTo(0, gap);
    ctx.lineTo(0, tip);
    ctx.stroke();
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(0, 0, isOwner ? 3.2 : 2, 0, Math.PI * 2);
  ctx.fill();

  if (!isOwner) {
    ctx.shadowBlur = 0;
    ctx.font = '800 10px "Nunito", sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(label, 0, r + 11);
  }

  ctx.restore();
}

function drawViewportHud(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  p: SerializedShooterPlayer,
  score: number,
  meta: PlayerMetaMap,
  compact: boolean
): void {
  const pad = compact ? 8 : 14;
  // Top-left player badge & HP bar
  const barW = compact ? Math.min(180, vw * 0.44) : Math.min(240, vw * 0.28);
  const barH = compact ? 38 : 48;
  ctx.save();
  drawRoundedRect(ctx, pad, pad, barW, barH, 12);
  ctx.fillStyle = 'rgba(9, 15, 29, 0.78)';
  ctx.fill();
  ctx.strokeStyle = p.color;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const avR = compact ? 13 : 16;
  drawPlayerToken(ctx, pad + avR + 6, pad + barH / 2, avR, p.color, '', {
    playerId: p.playerId,
    meta,
  });

  const tx = pad + avR * 2 + 12;
  const innerW = barW - (avR * 2 + 20);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 ${compact ? 11 : 13}px "Fredoka", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`${p.name} · ${score}`, tx, pad + 5);

  const hpPct = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  drawRoundedRect(ctx, tx, pad + (compact ? 22 : 26), innerW, compact ? 9 : 11, 5);
  ctx.fill();
  ctx.fillStyle = p.downed ? '#94A3B8' : hpPct > 0.55 ? '#34D399' : hpPct > 0.28 ? '#FBBF24' : '#EF4444';
  drawRoundedRect(ctx, tx, pad + (compact ? 22 : 26), innerW * hpPct, compact ? 9 : 11, 5);
  ctx.fill();

  // Bottom-left Weapon & Ammo block
  const ammoW = compact ? 148 : 196;
  const ammoH = compact ? 40 : 48;
  const ay = vh - ammoH - pad;
  drawRoundedRect(ctx, pad, ay, ammoW, ammoH, 12);
  ctx.fillStyle = 'rgba(9, 15, 29, 0.8)';
  ctx.fill();
  ctx.strokeStyle = p.ammo === 0 ? '#EF4444' : 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle =
    p.weapon === 'magnum'
      ? '#FDE047'
      : p.weapon === 'shotgun'
      ? '#FB923C'
      : p.weapon === 'smg'
      ? '#38BDF8'
      : p.weapon === 'burst'
      ? '#C084FC'
      : '#F8FAFC';
  ctx.font = `900 ${compact ? 10 : 12}px "Fredoka", sans-serif`;
  ctx.fillText(p.weaponLabel, pad + 10, ay + 6);

  ctx.fillStyle = p.reloading ? '#38BDF8' : p.ammo === 0 ? '#FB7185' : '#FACC15';
  ctx.font = `900 ${compact ? 13 : 16}px "Titan One", "Fredoka", sans-serif`;
  ctx.fillText(
    `${p.reloading ? 'RELOAD…' : `${p.ammo} / ${p.maxAmmo}`}${(p.shields ?? 0) > 0 ? `  🛡${p.shields}` : ''}`,
    pad + 10,
    ay + (compact ? 20 : 24)
  );

  if (p.combo >= 3) {
    drawCalloutPill(ctx, vw - pad - 54, pad + 18, `${p.combo}x COMBO`, '#FACC15', '#0F172A');
  }

  if (p.lastCallout) {
    drawCalloutPill(
      ctx,
      vw * 0.5,
      vh * 0.22,
      p.lastCallout,
      p.lastCallout.includes('HEADSHOT') || p.lastCallout.includes('CRITICAL')
        ? '#FACC15'
        : p.lastCallout.includes('HEAL') || p.lastCallout.includes('REVIV')
        ? '#34D399'
        : p.lastCallout.includes('COVER') || p.lastCallout.includes('SHIELD')
        ? '#38BDF8'
        : '#F43F5E',
      p.lastCallout.includes('HEADSHOT') || p.lastCallout.includes('CRITICAL') ? '#0F172A' : '#FFFFFF'
    );
  }

  // Damage, Shield & Heal Screen Vignettes
  if (p.damageFlash > 0.02) {
    const dg = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.2, vw / 2, vh / 2, Math.max(vw, vh) * 0.65);
    dg.addColorStop(0, 'rgba(220, 38, 38, 0)');
    dg.addColorStop(1, `rgba(220, 38, 38, ${p.damageFlash * 0.68})`);
    ctx.fillStyle = dg;
    ctx.fillRect(0, 0, vw, vh);
  }
  if ((p.shieldFlash ?? 0) > 0.02) {
    const sg = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.2, vw / 2, vh / 2, Math.max(vw, vh) * 0.65);
    sg.addColorStop(0, 'rgba(56, 189, 248, 0)');
    sg.addColorStop(1, `rgba(56, 189, 248, ${(p.shieldFlash ?? 0) * 0.58})`);
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, vw, vh);
  }
  if (p.healFlash > 0.02) {
    const hg = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.2, vw / 2, vh / 2, Math.max(vw, vh) * 0.65);
    hg.addColorStop(0, 'rgba(16, 185, 129, 0)');
    hg.addColorStop(1, `rgba(16, 185, 129, ${p.healFlash * 0.52})`);
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, vw, vh);
  }

  if (p.downed) {
    ctx.fillStyle = 'rgba(127, 29, 29, 0.52)';
    ctx.fillRect(0, 0, vw, vh);
    ctx.fillStyle = '#FECDD3';
    ctx.font = `900 ${compact ? 22 : 34}px "Titan One", "Fredoka", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DOWNED!', vw / 2, vh * 0.46);
    ctx.font = `800 ${compact ? 11 : 15}px "Nunito", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('Teammate: Shoot Revive Beacon or Green Herb!', vw / 2, vh * 0.56);
  }

  ctx.restore();
}

function drawTacticalRadarQuadrant(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  state: Record<string, unknown>,
  enemies: SerializedEnemy[],
  players: SerializedShooterPlayer[],
  time: number
): void {
  ctx.save();
  ctx.fillStyle = '#070F1E';
  ctx.fillRect(0, 0, vw, vh);

  // Radar grid
  const cx = vw * 0.5;
  const cy = vh * 0.54;
  const maxR = Math.min(vw, vh) * 0.34;
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.25)';
  ctx.lineWidth = 1.5;
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath();
    ctx.arc(cx, cy, (maxR * i) / 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Rotating radar sweep
  const sweepAng = (time * 2.1) % (Math.PI * 2);
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.7)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(sweepAng) * maxR, cy + Math.sin(sweepAng) * maxR);
  ctx.stroke();

  // Enemy blips on radar
  for (const e of enemies) {
    if (e.dying) continue;
    const bx = cx + e.x * maxR * 0.85;
    const by = cy - (1 - e.depth) * maxR * 0.85;
    ctx.fillStyle = e.kind === 'boss' ? '#FACC15' : e.attackCharge > 0 ? '#FF1E42' : '#EF4444';
    ctx.beginPath();
    ctx.arc(bx, by, e.kind === 'boss' ? 7 : 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#34D399';
  ctx.font = '900 13px "Fredoka", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TACTICAL SQUAD RADAR', cx, 22);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '800 11px "Nunito", sans-serif';
  ctx.fillText(
    `${String(state.stageTitle ?? 'STAGE 1')} · KILLS: ${Number(state.squadKills ?? 0)} · SQUAD: ${players.length}P`,
    cx,
    vh - 18
  );
  ctx.restore();
}

export function renderDeadSector(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: Record<string, unknown>,
  scores: Record<string, number>,
  time: number,
  meta: PlayerMetaMap
): void {
  const players = (state.players as SerializedShooterPlayer[]) || [];
  const enemies = (state.enemies as SerializedEnemy[]) || [];
  const props = (state.props as SerializedProp[]) || [];
  const projectiles = (state.projectiles as SerializedProjectile[]) || [];
  const tracers = (state.tracers as SerializedTracer[]) || [];
  const theme = String(state.theme || 'alley');
  const transitionProgress = Number(state.transitionProgress || 0);
  const bannerText = String(state.bannerText || '');
  const bannerSub = String(state.bannerSub || '');
  const boss = state.boss as { name: string; hp: number; maxHp: number; phase: number } | null;

  const count = Math.max(1, Math.min(4, players.length));

  // Determine Split-Screen Layout Rectangles (1P = Full, 2P = 2x1 Side-by-Side, 3–4P = 2x2 Quad!)
  type Rect = { x: number; y: number; w: number; h: number };
  const viewports: Rect[] =
    count === 1
      ? [{ x: 0, y: 0, w, h }]
      : count === 2
      ? [
          { x: 0, y: 0, w: w / 2, h },
          { x: w / 2, y: 0, w: w / 2, h },
        ]
      : [
          { x: 0, y: 0, w: w / 2, h: h / 2 },
          { x: w / 2, y: 0, w: w / 2, h: h / 2 },
          { x: 0, y: h / 2, w: w / 2, h: h / 2 },
          { x: w / 2, y: h / 2, w: w / 2, h: h / 2 },
        ];

  const sortedEnemies = [...enemies].sort((a, b) => a.depth - b.depth);
  const downedAllies = players.filter((pl) => pl.downed);
  const compactHud = count >= 3;

  // Render each player's personal split-screen viewport
  for (let i = 0; i < count; i++) {
    const p = players[i];
    const vp = viewports[i];
    if (!p || !vp) continue;

    // Subtle parallax per slot + personal recoil/cover vertical offset
    const parallaxX = count === 1 ? 0 : i % 2 === 0 ? -0.4 : 0.4;
    const sprintBobY = transitionProgress > 0 ? Math.sin(time * 16) * 6 : 0;

    ctx.save();
    ctx.beginPath();
    ctx.rect(vp.x, vp.y, vp.w, vp.h);
    ctx.clip();
    ctx.translate(vp.x, vp.y + sprintBobY);

    // 1. Atmospheric 3D-perspective Resident Evil environment
    drawEnvironment(ctx, vp.w, vp.h, theme, time, parallaxX, transitionProgress);

    // 2. Interactive Props (Barrels, Medkits, Weapon Crates)
    for (const pr of props) {
      drawProp(ctx, pr, vp.w, vp.h, time);
    }

    // 3. Co-Op Revive Beacons for downed teammates
    if (players.length > 1 && downedAllies.length > 0) {
      downedAllies.forEach((ally, idx) => {
        if (ally.playerId === p.playerId) return;
        const bx = ((-0.35 + idx * 0.35 + 1) * 0.5) * vp.w;
        const by = ((0.25 + 1) * 0.5) * vp.h;
        ctx.save();
        ctx.translate(bx, by);
        const pulse = 1 + Math.sin(time * 8) * 0.12;
        ctx.scale(pulse, pulse);
        ctx.shadowColor = '#10B981';
        ctx.shadowBlur = 18;
        ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
        ctx.strokeStyle = '#34D399';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ECFDF5';
        ctx.font = '900 11px "Fredoka", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`REVIVE ${ally.name.slice(0, 6)}`, 0, -2);
        ctx.fillStyle = '#FDE047';
        ctx.fillText(`SHOOT (${ally.reviveProgress}/2)`, 0, 11);
        ctx.restore();
      });
    }

    // 4. Enemies back-to-front
    for (const e of sortedEnemies) {
      drawEnemy(ctx, e, vp.w, vp.h, time, p.playerId);
    }

    // 5. Incoming Shootable Projectiles
    for (const pr of projectiles) {
      drawProjectile(ctx, pr, vp.w, vp.h, time, p.playerId);
    }

    // 6. Shot Tracers & Hit Sparks
    for (const tr of tracers) {
      const tx = ((tr.x + 1) * 0.5) * vp.w;
      const ty = ((tr.y + 1) * 0.5) * vp.h;
      const alpha = Math.min(1, tr.life / 0.26);
      ctx.save();
      ctx.globalAlpha = alpha * (tr.playerId === p.playerId ? 0.95 : 0.45);
      // Bullet tracer streak from bottom-right gun to impact point
      if (tr.playerId === p.playerId) {
        ctx.strokeStyle = tr.crit ? '#FDE047' : '#FFFFFF';
        ctx.lineWidth = tr.weapon === 'magnum' ? 4 : 2.2;
        ctx.beginPath();
        ctx.moveTo(vp.w * 0.68, vp.h * 0.85);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      // Impact ring
      ctx.strokeStyle = tr.crit ? '#FACC15' : tr.hit ? '#FB7185' : '#94A3B8';
      ctx.lineWidth = tr.crit ? 4 : 2.5;
      ctx.beginPath();
      ctx.arc(tx, ty, (1 - alpha) * (tr.crit ? 30 : 18) + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 7. First-person weapon + muzzle flash + Cover Barricade
    drawFirstPersonGun(ctx, vp.w, vp.h, p, time);
    drawCoverBarricade(ctx, vp.w, vp.h, p);

    // 8. Teammate ghost laser sights + Player's primary laser reticle
    for (const other of players) {
      if (other.playerId === p.playerId || other.downed) continue;
      drawCrosshair(ctx, vp.w, vp.h, other.aimX, other.aimY, other.color, false, other.name.slice(0, 6), 0);
    }
    if (!p.downed && !p.inCover) {
      drawCrosshair(ctx, vp.w, vp.h, p.aimX, p.aimY, p.color, true, p.name, p.recoil);
    }

    // 9. Personal Viewport HUD
    drawViewportHud(ctx, vp.w, vp.h, p, scores[p.playerId] ?? 0, meta, compactHud);

    // Crisp colored viewport frame border
    ctx.strokeStyle = p.color;
    ctx.lineWidth = count === 1 ? 4 : 3;
    ctx.strokeRect(1.5, 1.5, vp.w - 3, vp.h - 3);

    ctx.restore();
  }

  // 3-Player mode: 4th quadrant shows live Tactical Squad Radar!
  if (count === 3 && viewports[3]) {
    const vp = viewports[3];
    ctx.save();
    ctx.beginPath();
    ctx.rect(vp.x, vp.y, vp.w, vp.h);
    ctx.clip();
    ctx.translate(vp.x, vp.y);
    drawTacticalRadarQuadrant(ctx, vp.w, vp.h, state, enemies, players, time);
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, vp.w - 3, vp.h - 3);
    ctx.restore();
  }

  // Split-Screen Center Divider Lines
  if (count >= 2) {
    ctx.save();
    ctx.fillStyle = '#020617';
    ctx.fillRect(w / 2 - 3, 0, 6, h);
    if (count >= 3) {
      ctx.fillRect(0, h / 2 - 3, w, 6);
    }
    ctx.restore();
  }

  // Shared Top-Center Boss Health Bar (Stage 4 Finale!)
  if (boss) {
    const bw = Math.min(460, w * 0.56);
    const bx = (w - bw) / 2;
    const by = 12;
    ctx.save();
    drawRoundedRect(ctx, bx - 10, by, bw + 20, 46, 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fill();
    ctx.strokeStyle = boss.phase === 2 ? '#FF1E42' : '#F59E0B';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = boss.phase === 2 ? '#FDA4AF' : '#FDE047';
    ctx.font = '900 13px "Titan One", "Fredoka", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${boss.name}${boss.phase === 2 ? ' · ENRAGED!' : ''}`, w / 2, by + 16);

    const pct = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));
    drawRoundedRect(ctx, bx, by + 25, bw, 13, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fill();
    const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    bg.addColorStop(0, '#DC2626');
    bg.addColorStop(1, '#F97316');
    drawRoundedRect(ctx, bx, by + 25, bw * pct, 13, 6);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.restore();
  }

  // Dramatic Time Crisis Arcade Banner ("ACTION!", "AREA CLEAR!", "STAGE 2 CLEAR!", "MISSION COMPLETE!")
  if (bannerText) {
    ctx.save();
    const cy = h * 0.46;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
    ctx.fillRect(0, cy - 52, w, 104);
    ctx.fillStyle = bannerText.includes('WARNING') || bannerText.includes('OVERRUN') || bannerText.includes('ENRAGED')
      ? '#FB7185'
      : '#FACC15';
    ctx.fillRect(0, cy - 52, w, 4);
    ctx.fillRect(0, cy + 48, w, 4);

    ctx.font = `900 ${Math.min(54, Math.round(w * 0.052))}px "Titan One", "Fredoka", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 8;
    ctx.strokeText(bannerText, w / 2, cy - 8);
    ctx.fillText(bannerText, w / 2, cy - 8);

    if (bannerSub) {
      ctx.font = `900 ${Math.min(20, Math.round(w * 0.02))}px "Fredoka", sans-serif`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(bannerSub, w / 2, cy + 28);
    }
    ctx.restore();
  }
}
