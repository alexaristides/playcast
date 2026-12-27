import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, randRange, safeNumber } from '../BaseGame.js';
import { arenaDir, arenaDist, arenaStepX, arenaStepY } from './arenaGeometry.js';

/**
 * Sizes and speeds are in ARENA UNITS (see arenaGeometry.ts): isotropic on the TV. The renderer
 * draws fighters, snowballs, forts and candy canes at exactly these radii, so a snowball that
 * visibly misses a fort or a player really does miss.
 */
export const SNOWBALL_PLAYER_RADIUS = 0.032;
export const SNOWBALL_BALL_RADIUS = 0.015;
export const SNOWBALL_POWERUP_RADIUS = 0.022;
const HIT_DIST = SNOWBALL_PLAYER_RADIUS + SNOWBALL_BALL_RADIUS;
const POWERUP_DIST = SNOWBALL_PLAYER_RADIUS + SNOWBALL_POWERUP_RADIUS;
const RUN_SPEED = 0.35;
const STUNNED_SPEED = 0.11;
const BALL_SPEED = 0.82;

interface Fighter {
  playerId: string;
  x: number;
  y: number;
  ix: number;
  iy: number;
  aimX: number;
  aimY: number;
  throwCd: number;
  stunTimer: number;
  tripleTimer: number;
  hitsLanded: number;
  hitFlash: number;
}

interface SnowballProj {
  id: number;
  ownerId: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ttl: number;
}

interface Powerup {
  id: number;
  x: number;
  y: number;
  ttl: number;
}

const FORTS = [
  { x: 0.3, y: 0.34, r: 0.055 },
  { x: 0.7, y: 0.34, r: 0.055 },
  { x: 0.3, y: 0.68, r: 0.055 },
  { x: 0.7, y: 0.68, r: 0.055 },
];

export class SnowballGame extends BaseGame {
  private fighters: Record<string, Fighter> = {};
  private balls: SnowballProj[] = [];
  private powerups: Powerup[] = [];
  private seq = 0;
  private powerupTimer = 4.5;

  protected onInit(): void {
    this.hudMessage = 'Move behind Snow Forts & THROW Snowballs! Grab Candy Canes for Triple Shot!';
    const n = this.players.length;
    this.players.forEach((p, idx) => {
      const ang = (idx / n) * Math.PI * 2;
      // Everyone starts facing the middle of the field (as seen on the TV).
      const faceCenter = arenaDir(-Math.cos(ang), -Math.sin(ang));
      this.fighters[p.id] = {
        playerId: p.id,
        x: 0.5 + Math.cos(ang) * 0.32,
        y: 0.5 + Math.sin(ang) * 0.32,
        ix: 0,
        iy: 0,
        aimX: faceCenter.x,
        aimY: faceCenter.y,
        throwCd: 0,
        stunTimer: 0,
        tripleTimer: 0,
        hitsLanded: 0,
        hitFlash: 0,
      };
      this.playerStatus[p.id] = 'Ready to throw ❄️';
    });
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const f = this.fighters[playerId];
    if (!f) return;

    if (packet.type === 'move') {
      const x = clamp(safeNumber(packet.x, 0), -1, 1);
      const y = clamp(safeNumber(packet.y, 0), -1, 1);
      const mag = Math.hypot(x, y);
      f.ix = mag > 1 ? x / mag : x;
      f.iy = mag > 1 ? y / mag : y;
      if (mag > 0.2) {
        // The stick is already an on-screen direction, and so is the aim.
        f.aimX = f.ix / Math.max(0.01, Math.hypot(f.ix, f.iy));
        f.aimY = f.iy / Math.max(0.01, Math.hypot(f.ix, f.iy));
      }
      return;
    }

    if ((packet.type === 'action' || packet.type === 'throw') && f.throwCd <= 0 && f.stunTimer <= 0) {
      f.throwCd = f.tripleTimer > 0 ? 0.38 : 0.45;
      const baseAngle = Math.atan2(f.aimY, f.aimX);
      const angles = f.tripleTimer > 0 ? [baseAngle - 0.22, baseAngle, baseAngle + 0.22] : [baseAngle];
      const color = this.playerMap.get(playerId)?.color ?? '#38BDF8';
      for (const ang of angles) {
        this.seq += 1;
        // vx / vy are on-screen velocities (arena units / s); `ang` is an on-screen angle.
        this.balls.push({
          id: this.seq,
          ownerId: playerId,
          color,
          x: f.x + arenaStepX(Math.cos(ang) * HIT_DIST, 1),
          y: f.y + arenaStepY(Math.sin(ang) * HIT_DIST, 1),
          vx: Math.cos(ang) * BALL_SPEED,
          vy: Math.sin(ang) * BALL_SPEED,
          ttl: 1.4,
        });
      }
      this.emitSound('whoosh');
    }
  }

  protected onTick(dt: number): void {
    this.powerupTimer -= dt;
    if (this.powerupTimer <= 0 && this.powerups.length < 3) {
      this.seq += 1;
      this.powerups.push({
        id: this.seq,
        x: randRange(0.2, 0.8),
        y: randRange(0.2, 0.8),
        ttl: 11,
      });
      this.powerupTimer = 5.5;
    }

    const list = Object.values(this.fighters);
    for (const f of list) {
      if (f.throwCd > 0) f.throwCd = Math.max(0, f.throwCd - dt);
      if (f.stunTimer > 0) f.stunTimer = Math.max(0, f.stunTimer - dt);
      if (f.tripleTimer > 0) f.tripleTimer = Math.max(0, f.tripleTimer - dt);
      if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt);

      const speed = f.stunTimer > 0 ? STUNNED_SPEED : RUN_SPEED;
      let nx = clamp(f.x + arenaStepX(f.ix * speed, dt), 0.06, 0.94);
      let ny = clamp(f.y + arenaStepY(f.iy * speed, dt), 0.08, 0.92);

      // Push out of snow forts (round on screen: scale the offset until it is minDist long on screen)
      for (const fort of FORTS) {
        const dx = nx - fort.x;
        const dy = ny - fort.y;
        const dist = arenaDist(dx, dy);
        const minDist = fort.r + SNOWBALL_PLAYER_RADIUS;
        if (dist > 0.0001 && dist < minDist) {
          nx = fort.x + (dx / dist) * minDist;
          ny = fort.y + (dy / dist) * minDist;
        }
      }
      f.x = nx;
      f.y = ny;
    }

    // Powerup pickups
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const pu = this.powerups[i];
      pu.ttl -= dt;
      if (pu.ttl <= 0) {
        this.powerups.splice(i, 1);
        continue;
      }
      for (const f of list) {
        if (arenaDist(f.x - pu.x, f.y - pu.y) < POWERUP_DIST) {
          f.tripleTimer = 6.5;
          this.addScore(f.playerId, 25);
          this.playerStatus[f.playerId] = 'TRIPLE SNOWBALLS! 🍬';
          this.emitSound('coin');
          this.powerups.splice(i, 1);
          break;
        }
      }
    }

    // Update snowballs
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.x += arenaStepX(b.vx, dt);
      b.y += arenaStepY(b.vy, dt);
      b.ttl -= dt;

      let remove = b.ttl <= 0 || b.x < 0.02 || b.x > 0.98 || b.y < 0.02 || b.y > 0.98;
      if (!remove) {
        for (const fort of FORTS) {
          if (arenaDist(b.x - fort.x, b.y - fort.y) < fort.r) {
            remove = true;
            this.emitSound('pop', 0.7);
            break;
          }
        }
      }
      if (!remove) {
        for (const target of list) {
          if (target.playerId === b.ownerId) continue;
          if (arenaDist(b.x - target.x, b.y - target.y) < HIT_DIST) {
            remove = true;
            const shooter = this.fighters[b.ownerId];
            if (shooter) {
              shooter.hitsLanded += 1;
              this.addScore(shooter.playerId, 75);
              this.playerStatus[shooter.playerId] = `DIRECT HIT! +75 ❄️`;
            }
            target.stunTimer = 0.55;
            target.hitFlash = 0.45;
            this.emitSound('hit');
            break;
          }
        }
      }

      if (remove) this.balls.splice(i, 1);
    }
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    const f = this.fighters[botId];
    if (!f) return;
    let target: Fighter | null = null;
    let bestD = 999;
    for (const other of Object.values(this.fighters)) {
      if (other.playerId === botId) continue;
      const d = arenaDist(other.x - f.x, other.y - f.y);
      if (d < bestD) {
        bestD = d;
        target = other;
      }
    }
    if (target) {
      // On-screen direction to the target: aiming along it flies the ball straight at them.
      const dir = arenaDir(target.x - f.x, target.y - f.y);
      if (dir.dist > 0) {
        f.aimX = dir.x;
        f.aimY = dir.y;
      }
      // Strafe around target
      f.ix = bestD > 0.34 ? dir.x : -dir.y * 0.7;
      f.iy = bestD > 0.34 ? dir.y : dir.x * 0.7;
      if (pulse && f.throwCd <= 0 && Math.random() < 0.6) {
        this.handleInput(botId, { type: 'action' });
      }
    }
  }

  /** A phone that drops can never send its stick release: stop its fighter instead of running on. */
  public override updatePlayerConnection(playerId: string, connected: boolean): void {
    super.updatePlayerConnection(playerId, connected);
    const f = this.fighters[playerId];
    if (f && !connected) {
      f.ix = 0;
      f.iy = 0;
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const f = this.fighters[playerId];
    return `${this.scores[playerId] ?? 0} pts · ${f?.hitsLanded ?? 0} Snowball Hits`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      forts: FORTS,
      playerRadius: SNOWBALL_PLAYER_RADIUS,
      ballRadius: SNOWBALL_BALL_RADIUS,
      powerupRadius: SNOWBALL_POWERUP_RADIUS,
      powerups: this.powerups.map((p) => ({
        id: p.id,
        x: Number(p.x.toFixed(3)),
        y: Number(p.y.toFixed(3)),
      })),
      balls: this.balls.map((b) => ({
        id: b.id,
        color: b.color,
        x: Number(b.x.toFixed(3)),
        y: Number(b.y.toFixed(3)),
      })),
      fighters: this.players.map((p) => {
        const f = this.fighters[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          x: Number(f.x.toFixed(3)),
          y: Number(f.y.toFixed(3)),
          aimX: Number(f.aimX.toFixed(2)),
          aimY: Number(f.aimY.toFixed(2)),
          triple: f.tripleTimer > 0,
          hitFlash: f.hitFlash > 0,
        };
      }),
    };
  }
}
