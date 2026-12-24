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
    highlight?: boolean;
    dim?: boolean;
    badge?: string;
    facingAngle?: number;
  }
): void {
  ctx.save();
  if (options?.dim) ctx.globalAlpha = 0.35;

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(x, y + radius * 0.78, radius * 0.9, radius * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pulsing glow ring if highlighted
  if (options?.highlight) {
    ctx.strokeStyle = '#FCD34D';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, radius + 7, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Aim pointer chevron
  if (options?.facingAngle !== undefined) {
    const ax = x + Math.cos(options.facingAngle) * (radius + 11);
    const ay = y + Math.sin(options.facingAngle) * (radius + 11);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ax, ay, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Colored body circle
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  // Inner glossy highlight & crisp white border
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Cute expressive face
  ctx.fillStyle = '#FFF7ED';
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.72, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(x - radius * 0.24, y - radius * 0.08, Math.max(2, radius * 0.12), 0, Math.PI * 2);
  ctx.arc(x + radius * 0.24, y - radius * 0.08, Math.max(2, radius * 0.12), 0, Math.PI * 2);
  ctx.fill();

  // Smile
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y + radius * 0.08, radius * 0.22, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Name pill underneath
  ctx.font = '700 13px "Plus Jakarta Sans", system-ui, sans-serif';
  const label = name.slice(0, 11);
  const tw = ctx.measureText(label).width;
  const pw = tw + 14;
  drawRoundedRect(ctx, x - pw / 2, y + radius + 5, pw, 20, 10);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + radius + 15.5);

  // Floating badge callout above
  if (options?.badge) {
    ctx.font = '800 13px "Outfit", system-ui, sans-serif';
    const bw = ctx.measureText(options.badge).width + 16;
    drawRoundedRect(ctx, x - bw / 2, y - radius - 28, bw, 22, 11);
    ctx.fillStyle = '#FBBF24';
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.fillText(options.badge, x, y - radius - 16.5);
  }

  ctx.restore();
}

export function drawCalloutPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bg = '#FBBF24',
  fg = '#0F172A'
): void {
  if (!text) return;
  ctx.save();
  ctx.font = '800 14px "Outfit", system-ui, sans-serif';
  const w = ctx.measureText(text).width + 20;
  drawRoundedRect(ctx, x - w / 2, y - 14, w, 28, 14);
  ctx.fillStyle = bg;
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}
