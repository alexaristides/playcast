import { drawExpressiveCanvasAvatar } from './canvasAvatar';

export type PlayerMetaMap = Record<string, { avatarId: string; hatId: string }>;

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawPlayerToken(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  name: string,
  options?: {
    playerId?: string;
    meta?: PlayerMetaMap;
    avatarId?: string;
    hatId?: string;
    highlight?: boolean;
    dim?: boolean;
    badge?: string;
    facingAngle?: number;
  }
): void {
  const lookedUp = options?.playerId && options?.meta ? options.meta[options.playerId] : undefined;
  drawExpressiveCanvasAvatar(ctx, x, y, radius, color, name, {
    avatarId: options?.avatarId ?? lookedUp?.avatarId ?? 'joy',
    hatId: options?.hatId ?? lookedUp?.hatId ?? 'santa',
    highlight: options?.highlight,
    dim: options?.dim,
    badge: options?.badge,
    facingAngle: options?.facingAngle,
  });
}

export function drawCalloutPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bg = '#FACC15',
  fg = '#0F172A'
): void {
  if (!text) return;
  ctx.save();
  ctx.font = '700 14px "Fredoka", "Nunito", system-ui, sans-serif';
  const w = ctx.measureText(text).width + 24;
  ctx.shadowColor = 'rgba(0,0,0,0.38)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;
  drawRoundedRect(ctx, x - w / 2, y - 15, w, 30, 15);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

export function drawLayeredPine(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Ground shadow
  ctx.fillStyle = 'rgba(15,23,42,0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 18, 22, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Trunk
  ctx.fillStyle = '#78350F';
  ctx.fillRect(-4, 6, 8, 12);

  // 3 snowy layered boughs
  const layers = [
    { ty: -10, by: 10, hw: 24, col: '#047857' },
    { ty: -24, by: -2, hw: 19, col: '#059669' },
    { ty: -38, by: -14, hw: 13, col: '#10B981' },
  ];
  for (const l of layers) {
    ctx.fillStyle = l.col;
    ctx.beginPath();
    ctx.moveTo(0, l.ty);
    ctx.lineTo(-l.hw, l.by);
    ctx.lineTo(l.hw, l.by);
    ctx.closePath();
    ctx.fill();
    // Fresh snow cap on tip
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.moveTo(0, l.ty);
    ctx.lineTo(-l.hw * 0.42, l.ty + (l.by - l.ty) * 0.42);
    ctx.lineTo(0, l.ty + (l.by - l.ty) * 0.34);
    ctx.lineTo(l.hw * 0.42, l.ty + (l.by - l.ty) * 0.42);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawSculptedSnowman(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(15,23,42,0.2)';
  ctx.beginPath();
  ctx.ellipse(0, 16, 17, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Body & head with subtle sky shading
  const bodyG = ctx.createRadialGradient(-4, 2, 2, 0, 4, 16);
  bodyG.addColorStop(0, '#FFFFFF');
  bodyG.addColorStop(1, '#CBD5E1');
  ctx.fillStyle = bodyG;
  ctx.beginPath();
  ctx.arc(0, 4, 15, 0, Math.PI * 2);
  ctx.fill();

  const headG = ctx.createRadialGradient(-3, -14, 1, 0, -13, 11);
  headG.addColorStop(0, '#FFFFFF');
  headG.addColorStop(1, '#CBD5E1');
  ctx.fillStyle = headG;
  ctx.beginPath();
  ctx.arc(0, -13, 10.5, 0, Math.PI * 2);
  ctx.fill();

  // Red scarf
  ctx.fillStyle = '#DC2626';
  drawRoundedRect(ctx, -10, -6, 20, 5, 2.5);
  ctx.fill();
  ctx.fillRect(4, -4, 4, 10);

  // Eyes & carrot nose
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(-3.5, -15, 1.6, 0, Math.PI * 2);
  ctx.arc(3.5, -15, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#F97316';
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(10, -11);
  ctx.lineTo(0, -10);
  ctx.closePath();
  ctx.fill();

  // Top hat
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(-10, -23, 20, 3);
  ctx.fillRect(-6.5, -33, 13, 11);
  ctx.fillStyle = '#EF4444';
  ctx.fillRect(-6.5, -25, 13, 2.5);

  ctx.restore();
}

export function drawWrappedGift(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  boxColor: string,
  ribbonColor: string,
  goldenRim = false
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 6);
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, boxColor);
  g.addColorStop(1, '#0F172A');
  ctx.fillStyle = boxColor;
  ctx.fill();

  // Subtle bottom shade & top sheen
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(x, y + h * 0.72, w, h * 0.28);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(x + 2, y + 2, w - 4, h * 0.2);

  // Silk ribbons
  ctx.fillStyle = ribbonColor;
  ctx.fillRect(x + w / 2 - 4, y, 8, h);
  ctx.fillRect(x, y + h / 2 - 3, w, 6);

  drawRoundedRect(ctx, x, y, w, h, 6);
  ctx.strokeStyle = goldenRim ? '#FDE047' : 'rgba(255,255,255,0.55)';
  ctx.lineWidth = goldenRim ? 3 : 1.5;
  ctx.stroke();
  ctx.restore();
}
