import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, pickRandom, randRange, safeNumber } from '../BaseGame.js';
import { arenaDir, arenaDist, arenaStepX, arenaStepY } from './arenaGeometry.js';

/**
 * Sizes and speeds are in ARENA UNITS (see arenaGeometry.ts): isotropic on the TV. The renderer
 * draws tokens at HOTPOTATO_PLAYER_RADIUS, so the bomb passes exactly when two tokens touch.
 */
export const HOTPOTATO_PLAYER_RADIUS = 0.03;
const TAG_DIST = HOTPOTATO_PLAYER_RADIUS * 2;
const RUN_SPEED = 0.34;
const BOMB_RUN_SPEED = 0.4;

interface BombRunner {
  playerId: string;
  x: number;
  y: number;
  ix: number;
  iy: number;
  alive: boolean;
  hasBomb: boolean;
  tagImmunity: number;
  lungeCd: number;
  lungeTimer: number;
  passes: number;
}

export class HotPotatoGame extends BaseGame {
  private runners: Record<string, BombRunner> = {};
  private fuse = 9.0;
  private maxFuse = 9.0;
  private boomFlash = 0;
  private lastBoomX = 0.5;
  private lastBoomY = 0.5;
  private wave = 1;

  protected onInit(): void {
    const n = this.players.length;
    this.players.forEach((p, idx) => {
      const ang = (idx / n) * Math.PI * 2;
      this.runners[p.id] = {
        playerId: p.id,
        x: 0.5 + Math.cos(ang) * 0.28,
        y: 0.5 + Math.sin(ang) * 0.28,
        ix: 0,
        iy: 0,
        alive: true,
        hasBomb: false,
        tagImmunity: 0,
        lungeCd: 0,
        lungeTimer: 0,
        passes: 0,
      };
    });
    this.assignBombs();
  }

  private assignBombs(): void {
    const alive = Object.values(this.runners).filter((r) => r.alive);
    for (const r of Object.values(this.runners)) r.hasBomb = false;
    if (alive.length <= 1) {
      if (alive[0]) {
        this.addScore(alive[0].playerId, 120);
        this.hudMessage = `🏆 ${this.playerMap.get(alive[0].playerId)?.name} survived every Prank Bomb!`;
      }
      this.forceFinish();
      return;
    }

    const bombCount = alive.length >= 6 ? 2 : 1;
    const shuffled = [...alive].sort(() => Math.random() - 0.5);
    for (let i = 0; i < bombCount; i++) {
      shuffled[i].hasBomb = true;
      shuffled[i].tagImmunity = 0.4;
    }
    this.maxFuse = clamp(10.5 - this.wave * 0.8, 5.5, 10.5);
    this.fuse = this.maxFuse;
    this.updateStatuses();
  }

  private updateStatuses(): void {
    for (const r of Object.values(this.runners)) {
      if (!r.alive) this.playerStatus[r.playerId] = 'Snow Ghost 👻';
      else if (r.hasBomb) this.playerStatus[r.playerId] = 'YOU HAVE THE BOMB! TAG SOMEONE!';
      else this.playerStatus[r.playerId] = 'RUN! Avoid the ticking gift!';
    }
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const r = this.runners[playerId];
    if (!r || !r.alive) return;
    if (packet.type === 'move') {
      const x = clamp(safeNumber(packet.x, 0), -1, 1);
      const y = clamp(safeNumber(packet.y, 0), -1, 1);
      const mag = Math.hypot(x, y);
      r.ix = mag > 1 ? x / mag : x;
      r.iy = mag > 1 ? y / mag : y;
    } else if (packet.type === 'action' && r.lungeCd <= 0) {
      r.lungeTimer = 0.35;
      r.lungeCd = 1.9;
      this.emitSound('whoosh');
    }
  }

  protected onTick(dt: number): void {
    if (this.boomFlash > 0) this.boomFlash = Math.max(0, this.boomFlash - dt);

    const alive = Object.values(this.runners).filter((r) => r.alive);
    for (const r of alive) {
      if (r.tagImmunity > 0) r.tagImmunity = Math.max(0, r.tagImmunity - dt);
      if (r.lungeCd > 0) r.lungeCd = Math.max(0, r.lungeCd - dt);
      if (r.lungeTimer > 0) r.lungeTimer = Math.max(0, r.lungeTimer - dt);

      const baseSpeed = r.hasBomb ? BOMB_RUN_SPEED : RUN_SPEED;
      const speed = r.lungeTimer > 0 ? baseSpeed * 1.65 : baseSpeed;
      r.x = clamp(r.x + arenaStepX(r.ix * speed, dt), 0.06, 0.94);
      r.y = clamp(r.y + arenaStepY(r.iy * speed, dt), 0.08, 0.92);
    }

    // Pass bomb on tag collision
    for (const holder of alive) {
      if (!holder.hasBomb || holder.tagImmunity > 0) continue;
      for (const target of alive) {
        if (target.playerId === holder.playerId || target.hasBomb || target.tagImmunity > 0) continue;
        if (arenaDist(holder.x - target.x, holder.y - target.y) < TAG_DIST) {
          holder.hasBomb = false;
          holder.tagImmunity = 0.7;
          holder.passes += 1;
          this.addScore(holder.playerId, 15);
          target.hasBomb = true;
          target.tagImmunity = 0.45;
          this.emitSound('pop');
          this.updateStatuses();
          break;
        }
      }
    }

    this.fuse -= dt;
    this.hudMessage =
      this.fuse < 2.5 ? '💣 ABOUT TO BLOW!! PASS IT NOW!!' : `Wave ${this.wave} — Pass the Ticking Gift Bomb!`;

    if (this.fuse <= 0) {
      for (const r of alive) {
        if (r.hasBomb) {
          r.alive = false;
          r.hasBomb = false;
          this.lastBoomX = r.x;
          this.lastBoomY = r.y;
          this.boomFlash = 0.9;
        } else {
          this.addScore(r.playerId, 60);
        }
      }
      this.emitSound('boom');
      this.wave += 1;
      this.assignBombs();
    }
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    const r = this.runners[botId];
    if (!r || !r.alive) return;
    const alive = Object.values(this.runners).filter((x) => x.alive && x.playerId !== botId);
    if (alive.length === 0) return;

    if (r.hasBomb) {
      // Chase closest non-bomb target
      const targets = alive.filter((x) => !x.hasBomb);
      const target = targets.sort((a, b) => arenaDist(a.x - r.x, a.y - r.y) - arenaDist(b.x - r.x, b.y - r.y))[0];
      if (target) {
        const dir = arenaDir(target.x - r.x, target.y - r.y);
        r.ix = dir.x;
        r.iy = dir.y;
        if (pulse && dir.dist < 0.22 && r.lungeCd <= 0) this.handleInput(botId, { type: 'action' });
      }
    } else {
      // Run away from closest bomb holder
      const holders = alive.filter((x) => x.hasBomb);
      const threat = holders.sort((a, b) => arenaDist(a.x - r.x, a.y - r.y) - arenaDist(b.x - r.x, b.y - r.y))[0];
      if (threat) {
        let dx = r.x - threat.x;
        let dy = r.y - threat.y;
        // Steer away from corners
        if (r.x < 0.16) dx += 0.35;
        if (r.x > 0.84) dx -= 0.35;
        if (r.y < 0.18) dy += 0.35;
        if (r.y > 0.82) dy -= 0.35;
        const dir = arenaDir(dx, dy);
        r.ix = dir.x;
        r.iy = dir.y;
        if (pulse && arenaDist(r.x - threat.x, r.y - threat.y) < 0.18 && r.lungeCd <= 0) {
          this.handleInput(botId, { type: 'action' });
        }
      } else if (pulse) {
        r.ix = randRange(-0.5, 0.5);
        r.iy = randRange(-0.5, 0.5);
      }
    }
  }

  protected onFinish(): void {
    for (const r of Object.values(this.runners)) {
      if (r.alive) this.addScore(r.playerId, 40);
    }
  }

  /** A phone that drops can never send its stick release: stop its runner instead of running on. */
  public override updatePlayerConnection(playerId: string, connected: boolean): void {
    super.updatePlayerConnection(playerId, connected);
    const r = this.runners[playerId];
    if (r && !connected) {
      r.ix = 0;
      r.iy = 0;
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const r = this.runners[playerId];
    return `${this.scores[playerId] ?? 0} pts · ${r?.passes ?? 0} Hot Passes`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      wave: this.wave,
      playerRadius: HOTPOTATO_PLAYER_RADIUS,
      fuse: Number(Math.max(0, this.fuse).toFixed(2)),
      maxFuse: Number(this.maxFuse.toFixed(2)),
      boomFlash: Number(this.boomFlash.toFixed(2)),
      boomPos: { x: Number(this.lastBoomX.toFixed(3)), y: Number(this.lastBoomY.toFixed(3)) },
      runners: this.players.map((p) => {
        const r = this.runners[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          x: Number(r.x.toFixed(3)),
          y: Number(r.y.toFixed(3)),
          alive: r.alive,
          hasBomb: r.hasBomb,
          lunging: r.lungeTimer > 0,
        };
      }),
    };
  }
}
