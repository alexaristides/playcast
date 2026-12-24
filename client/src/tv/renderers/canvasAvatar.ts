import { AVATAR_OPTIONS } from '@shared/avatars';

/**
 * Draws full Nintendo-expressive character tokens (distinct faces, animal ears,
 * specular shading, AND holiday hats!) directly on the 60fps HTML5 TV Canvas.
 */
export function drawExpressiveCanvasAvatar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  name: string,
  options?: {
    avatarId?: string;
    hatId?: string;
    highlight?: boolean;
    dim?: boolean;
    badge?: string;
    facingAngle?: number;
  }
): void {
  const avatar = AVATAR_OPTIONS.find((a) => a.id === options?.avatarId) ?? AVATAR_OPTIONS[0];
  const hatId = options?.hatId ?? 'santa';

  ctx.save();
  if (options?.dim) ctx.globalAlpha = 0.35;

  // Soft elliptical drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(x, y + radius * 0.85, radius * 0.95, radius * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Golden aura ring when active/boosting/targeted
  if (options?.highlight) {
    ctx.save();
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 4;
    ctx.shadowColor = '#FACC15';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(x, y, radius + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Directional aim chevron
  if (options?.facingAngle !== undefined) {
    const ang = options.facingAngle;
    const ax = x + Math.cos(ang) * (radius + 13);
    const ay = y + Math.sin(ang) * (radius + 13);
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, -5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Character ears / silhouettes behind head
  if (avatar.id === 'fox' || avatar.id === 'cat') {
    const earCol = avatar.id === 'fox' ? '#EA580C' : '#FDE68A';
    ctx.fillStyle = earCol;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - radius * 0.85, y - radius * 0.25);
    ctx.lineTo(x - radius * 0.72, y - radius * 1.15);
    ctx.lineTo(x - radius * 0.15, y - radius * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + radius * 0.85, y - radius * 0.25);
    ctx.lineTo(x + radius * 0.72, y - radius * 1.15);
    ctx.lineTo(x + radius * 0.15, y - radius * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (avatar.id === 'polar') {
    ctx.fillStyle = '#FFF7ED';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x - radius * 0.68, y - radius * 0.68, radius * 0.34, 0, Math.PI * 2);
    ctx.arc(x + radius * 0.68, y - radius * 0.68, radius * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Sculpted 3D colored jersey halo
  const haloGrad = ctx.createRadialGradient(x - radius * 0.3, y - radius * 0.35, radius * 0.1, x, y, radius);
  haloGrad.addColorStop(0, '#FFFFFF');
  haloGrad.addColorStop(0.28, color);
  haloGrad.addColorStop(1, color);
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Inner character face disc
  const faceR = radius * 0.78;
  ctx.fillStyle = avatar.baseSkin;
  ctx.beginPath();
  ctx.arc(x, y, faceR, 0, Math.PI * 2);
  ctx.fill();

  // Glossy specular sheen on top of head
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.ellipse(x - faceR * 0.15, y - faceR * 0.48, faceR * 0.5, faceR * 0.22, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Character-specific expressive face
  if (avatar.id === 'robot') {
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(x - faceR * 0.68, y - faceR * 0.32, faceR * 1.36, faceR * 0.52, 6);
    ctx.fill();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(x - faceR * 0.28, y - faceR * 0.06, faceR * 0.16, 0, Math.PI * 2);
    ctx.arc(x + faceR * 0.28, y - faceR * 0.06, faceR * 0.16, 0, Math.PI * 2);
    ctx.fill();
  } else if (avatar.id === 'penguin') {
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(x, y - faceR * 0.15, faceR * 0.92, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(x - faceR * 0.3, y - faceR * 0.04, faceR * 0.13, 0, Math.PI * 2);
    ctx.arc(x + faceR * 0.3, y - faceR * 0.04, faceR * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(x - faceR * 0.22, y + faceR * 0.14);
    ctx.lineTo(x + faceR * 0.22, y + faceR * 0.14);
    ctx.lineTo(x, y + faceR * 0.44);
    ctx.closePath();
    ctx.fill();
  } else if (avatar.id === 'frosty') {
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(x - faceR * 0.28, y - faceR * 0.12, faceR * 0.13, 0, Math.PI * 2);
    ctx.arc(x + faceR * 0.28, y - faceR * 0.12, faceR * 0.13, 0, Math.PI * 2);
    ctx.fill();
    // Carrot nose!
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + faceR * 0.55, y + faceR * 0.14);
    ctx.lineTo(x, y + faceR * 0.24);
    ctx.closePath();
    ctx.fill();
  } else if (avatar.id === 'rudolph') {
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(x - faceR * 0.3, y - faceR * 0.12, faceR * 0.13, 0, Math.PI * 2);
    ctx.arc(x + faceR * 0.3, y - faceR * 0.12, faceR * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(x, y + faceR * 0.18, faceR * 0.24, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Rosy cheeks + bright shiny eyes + warm Nintendo smile
    ctx.fillStyle = avatar.cheek;
    ctx.globalAlpha = (options?.dim ? 0.35 : 1) * 0.55;
    ctx.beginPath();
    ctx.ellipse(x - faceR * 0.45, y + faceR * 0.2, faceR * 0.18, faceR * 0.11, 0, 0, Math.PI * 2);
    ctx.ellipse(x + faceR * 0.45, y + faceR * 0.2, faceR * 0.18, faceR * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = options?.dim ? 0.35 : 1;

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(x - faceR * 0.28, y - faceR * 0.1, faceR * 0.14, 0, Math.PI * 2);
    ctx.arc(x + faceR * 0.28, y - faceR * 0.1, faceR * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x - faceR * 0.24, y - faceR * 0.15, faceR * 0.055, 0, Math.PI * 2);
    ctx.arc(x + faceR * 0.32, y - faceR * 0.15, faceR * 0.055, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = Math.max(1.8, radius * 0.1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y + faceR * 0.12, faceR * 0.26, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  // Holiday Hat right on top of their head on the TV canvas!
  const hy = y - radius * 0.82;
  if (hatId === 'santa') {
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.moveTo(x - radius * 0.72, hy + 4);
    ctx.quadraticCurveTo(x, hy - radius * 0.9, x + radius * 0.85, hy - 2);
    ctx.lineTo(x + radius * 0.68, hy + 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(x - radius * 0.78, hy, radius * 1.5, 6, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + radius * 0.86, hy - 1, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (hatId === 'crown') {
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x - radius * 0.58, hy + 4);
    ctx.lineTo(x - radius * 0.45, hy - 9);
    ctx.lineTo(x - radius * 0.15, hy - 2);
    ctx.lineTo(x, hy - 12);
    ctx.lineTo(x + radius * 0.15, hy - 2);
    ctx.lineTo(x + radius * 0.45, hy - 9);
    ctx.lineTo(x + radius * 0.58, hy + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (hatId === 'antlers') {
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - radius * 0.42, hy + 3);
    ctx.lineTo(x - radius * 0.78, hy - 11);
    ctx.moveTo(x - radius * 0.62, hy - 5);
    ctx.lineTo(x - radius * 0.95, hy - 6);
    ctx.moveTo(x + radius * 0.42, hy + 3);
    ctx.lineTo(x + radius * 0.78, hy - 11);
    ctx.moveTo(x + radius * 0.62, hy - 5);
    ctx.lineTo(x + radius * 0.95, hy - 6);
    ctx.stroke();
  } else if (hatId === 'elf') {
    ctx.fillStyle = '#10B981';
    ctx.beginPath();
    ctx.moveTo(x - radius * 0.7, hy + 4);
    ctx.lineTo(x, hy - radius * 0.75);
    ctx.lineTo(x + radius * 0.7, hy + 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(x, hy - radius * 0.75, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (hatId === 'star') {
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(x, hy - 4, radius * 0.55, 3.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (hatId === 'chef') {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x - 6, hy - 4, 6, 0, Math.PI * 2);
    ctx.arc(x, hy - 7, 7, 0, Math.PI * 2);
    ctx.arc(x + 6, hy - 4, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (hatId === 'beanie') {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, hy + 4, radius * 0.65, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x, hy - radius * 0.65 + 4, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp frosted glass nameplate underneath
  ctx.font = '700 13px "Fredoka", "Nunito", system-ui, sans-serif';
  const label = name.slice(0, 11);
  const pw = ctx.measureText(label).width + 16;
  ctx.fillStyle = 'rgba(9, 16, 30, 0.88)';
  ctx.beginPath();
  ctx.roundRect(x - pw / 2, y + radius + 5, pw, 20, 10);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + radius + 15.5);

  // Floating sculpted callout pill above hat
  if (options?.badge) {
    ctx.font = '700 13px "Fredoka", "Nunito", system-ui, sans-serif';
    const bw = ctx.measureText(options.badge).width + 18;
    const by = y - radius - 34;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, by, bw, 22, 11);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#0F172A';
    ctx.fillText(options.badge, x, by + 11.5);
  }

  ctx.restore();
}
