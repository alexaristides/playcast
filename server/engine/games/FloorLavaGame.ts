import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, pickRandom, safeNumber } from '../BaseGame.js';

type TileColorId = 'red' | 'blue' | 'green' | 'gold';

const TILE_PALETTE: Array<{ id: TileColorId; label: string; hex: string; icon: string }> = [
  { id: 'red', label: 'RUBY RED', hex: '#E63946', icon: '♥' },
  { id: 'blue', label: 'GLACIER BLUE', hex: '#2563EB', icon: '❄' },
  { id: 'green', label: 'PINE GREEN', hex: '#10B981', icon: '🎄' },
  { id: 'gold', label: 'STAR GOLD', hex: '#F59E0B', icon: '★' },
];

interface FloePlayer {
  playerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ix: number;
  iy: number;
  shoveCd: number;
  fallen: boolean;
  streak: number;
  wavesSurvived: number;
}

export class FloorLavaGame extends BaseGame {
  private floePlayers: Record<string, FloePlayer> = {};
  private grid: TileColorId[] = []; // 4x4 = 16 tiles
  private safeColor: TileColorId = 'gold';
  private wave = 1;
  private wavePhase: 'scramble' | 'drop' = 'scramble';
  private phaseTimer = 3.8;

  protected onInit(): void {
    const n = this.players.length;
    this.players.forEach((p, idx) => {
      const ang = (idx / n) * Math.PI * 2;
      this.floePlayers[p.id] = {
        playerId: p.id,
        x: 0.5 + Math.cos(ang) * 0.2,
        y: 0.5 + Math.sin(ang) * 0.2,
        vx: 0,
        vy: 0,
        ix: 0,
        iy: 0,
        shoveCd: 0,
        fallen: false,
        streak: 0,
        wavesSurvived: 0,
      };
    });
    this.startWave(1);
  }

  private startWave(w: number): void {
    this.wave = w;
    this.wavePhase = 'scramble';
    this.phaseTimer = clamp(4.1 - w * 0.25, 2.0, 4.1);

    // Build 4x4 grid ensuring at least 3 tiles of safe color (tightening to 2 later!)
    const colors: TileColorId[] = ['red', 'blue', 'green', 'gold'];
    this.safeColor = pickRandom(colors);
    const minSafe = w >= 6 ? 2 : 3;
    const tiles: TileColorId[] = [];
    for (let i = 0; i < 16; i++) {
      tiles.push(colors[i % 4]);
    }
    // Shuffle
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    // Adjust safe count if late wave
    let safeCount = tiles.filter((c) => c === this.safeColor).length;
    while (safeCount > minSafe && w >= 5) {
      const idx = tiles.indexOf(this.safeColor);
      if (idx >= 0) tiles[idx] = colors.find((c) => c !== this.safeColor) ?? 'red';
      safeCount -= 1;
    }
    this.grid = tiles;

    const meta = TILE_PALETTE.find((t) => t.id === this.safeColor)!;
    this.hudMessage = `Wave ${w}: GET TO ${meta.icon} ${meta.label}!`;
    for (const p of Object.values(this.floePlayers)) {
      p.fallen = false;
      this.playerStatus[p.playerId] = `Run to ${meta.label}!`;
    }
    this.emitSound('bell');
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const p = this.floePlayers[playerId];
    if (!p || p.fallen) return;
    if (packet.type === 'move') {
      const x = clamp(safeNumber(packet.x, 0), -1, 1);
      const y = clamp(safeNumber(packet.y, 0), -1, 1);
      const mag = Math.hypot(x, y);
      p.ix = mag > 1 ? x / mag : x;
      p.iy = mag > 1 ? y / mag : y;
    } else if (packet.type === 'action' && p.shoveCd <= 0) {
      p.shoveCd = 1.6;
      this.emitSound('whoosh');
      for (const other of Object.values(this.floePlayers)) {
        if (other.playerId === playerId || other.fallen) continue;
        const dx = other.x - p.x;
        const dy = other.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < 0.14) {
          other.vx += (dx / d) * 0.55;
          other.vy += (dy / d) * 0.55;
          this.emitSound('hit');
        }
      }
    }
  }

  private getTileIndexAt(x: number, y: number): number {
    // Grid occupies 0.14..0.86 in X and 0.16..0.88 in Y
    const gx = clamp((x - 0.14) / 0.72, 0, 0.999);
    const gy = clamp((y - 0.16) / 0.72, 0, 0.999);
    const col = Math.floor(gx * 4);
    const row = Math.floor(gy * 4);
    return row * 4 + col;
  }

  protected onTick(dt: number): void {
    this.phaseTimer -= dt;

    for (const p of Object.values(this.floePlayers)) {
      if (p.shoveCd > 0) p.shoveCd = Math.max(0, p.shoveCd - dt);
      if (p.fallen) continue;

      const speed = 0.40;
      p.x = clamp(p.x + (p.ix * speed + p.vx) * dt, 0.16, 0.84);
      p.y = clamp(p.y + (p.iy * speed + p.vy) * dt, 0.18, 0.86);
      p.vx *= Math.pow(0.08, dt);
      p.vy *= Math.pow(0.08, dt);
    }

    if (this.wavePhase === 'scramble' && this.phaseTimer <= 0) {
      this.wavePhase = 'drop';
      this.phaseTimer = 1.5;
      let splashed = 0;
      for (const p of Object.values(this.floePlayers)) {
        const tileColor = this.grid[this.getTileIndexAt(p.x, p.y)];
        if (tileColor === this.safeColor) {
          p.streak += 1;
          p.wavesSurvived += 1;
          const bonus = 45 + Math.min(3, p.streak) * 15;
          this.addScore(p.playerId, bonus);
          this.playerStatus[p.playerId] = `SAFE! +${bonus} (${p.streak}x streak)`;
        } else {
          p.fallen = true;
          p.streak = 0;
          splashed += 1;
          this.playerStatus[p.playerId] = 'SPLASH! 💧';
        }
      }
      this.emitSound(splashed > 0 ? 'splash' : 'cheer');
      this.hudMessage = splashed > 0 ? `${splashed} player(s) fell into the icy splash!` : 'EVERYONE SURVIVED!';
    } else if (this.wavePhase === 'drop' && this.phaseTimer <= 0) {
      this.startWave(this.wave + 1);
    }
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    const p = this.floePlayers[botId];
    if (!p || p.fallen) return;
    // Find nearest safe tile center
    let bestX = 0.5;
    let bestY = 0.5;
    let bestD = 999;
    this.grid.forEach((col, idx) => {
      if (col !== this.safeColor) return;
      const c = idx % 4;
      const r = Math.floor(idx / 4);
      const tx = 0.14 + (c + 0.5) * 0.18;
      const ty = 0.16 + (r + 0.5) * 0.18;
      const d = Math.hypot(tx - p.x, ty - p.y);
      if (d < bestD) {
        bestD = d;
        bestX = tx;
        bestY = ty;
      }
    });
    if (bestD > 0.03) {
      const dx = bestX - p.x;
      const dy = bestY - p.y;
      const len = Math.max(0.01, Math.hypot(dx, dy));
      p.ix = dx / len;
      p.iy = dy / len;
    } else {
      p.ix = 0;
      p.iy = 0;
      if (pulse && p.shoveCd <= 0 && Math.random() < 0.3) {
        this.handleInput(botId, { type: 'action' });
      }
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const p = this.floePlayers[playerId];
    return `${this.scores[playerId] ?? 0} pts · ${p?.wavesSurvived ?? 0} Waves Survived`;
  }

  protected serializeState(): Record<string, unknown> {
    const meta = TILE_PALETTE.find((t) => t.id === this.safeColor)!;
    return {
      wave: this.wave,
      wavePhase: this.wavePhase,
      phaseTimer: Number(Math.max(0, this.phaseTimer).toFixed(2)),
      safeColor: meta,
      grid: this.grid,
      palette: TILE_PALETTE,
      players: this.players.map((pl) => {
        const fp = this.floePlayers[pl.id];
        return {
          playerId: pl.id,
          name: pl.name,
          color: pl.color,
          avatarId: pl.avatarId,
          x: Number(fp.x.toFixed(3)),
          y: Number(fp.y.toFixed(3)),
          fallen: fp.fallen,
          streak: fp.streak,
        };
      }),
    };
  }
}
