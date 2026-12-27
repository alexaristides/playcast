import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, safeNumber } from '../BaseGame.js';

interface Skater {
  playerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ix: number;
  iy: number;
  alive: boolean;
  dashCd: number;
  dashBurst: number;
  lastHitBy: string | null;
  lastHitTimer: number;
  kos: number;
  roundsWon: number;
}

export class BumperGame extends BaseGame {
  private skaters: Record<string, Skater> = {};
  private round = 1;
  private readonly maxRounds = 3;
  private arenaRadius = 0.42;
  private roundTime = 0;
  private intermission = 0;

  protected onInit(): void {
    for (const p of this.players) {
      this.skaters[p.id] = {
        playerId: p.id,
        x: 0.5,
        y: 0.5,
        vx: 0,
        vy: 0,
        ix: 0,
        iy: 0,
        alive: true,
        dashCd: 0,
        dashBurst: 0,
        lastHitBy: null,
        lastHitTimer: 0,
        kos: 0,
        roundsWon: 0,
      };
    }
    this.setupRound(1);
  }

  private setupRound(r: number): void {
    this.round = r;
    this.arenaRadius = 0.43;
    this.roundTime = 0;
    this.intermission = 0;
    const n = this.players.length;
    this.players.forEach((p, idx) => {
      const ang = (idx / n) * Math.PI * 2;
      const dist = 0.24;
      const s = this.skaters[p.id];
      s.x = 0.5 + Math.cos(ang) * dist;
      s.y = 0.5 + Math.sin(ang) * dist;
      s.vx = 0;
      s.vy = 0;
      // The stick is deliberately NOT reset: it mirrors the player's thumb, which may be holding a
      // direction across the round break (zeroing it left a held stick dead until it was wiggled).
      // Bots re-aim every tick anyway.
      s.alive = true;
      s.dashCd = 0;
      s.dashBurst = 0;
      s.lastHitBy = null;
      s.lastHitTimer = 0;
      this.playerStatus[p.id] = `Round ${r}/3 · Knock rivals off!`;
    });
    this.hudMessage = `Round ${r}/3 — Ice rink is shrinking! Bump everyone off!`;
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const s = this.skaters[playerId];
    if (!s) return;

    if (packet.type === 'move') {
      // Tracked always (also while knocked out / between rounds) so the stick state stays true to
      // the player's thumb: a release is never lost and a held stick works from the first tick.
      const x = clamp(safeNumber(packet.x, 0), -1, 1);
      const y = clamp(safeNumber(packet.y, 0), -1, 1);
      const mag = Math.hypot(x, y);
      s.ix = mag > 1 ? x / mag : x;
      s.iy = mag > 1 ? y / mag : y;
      return;
    }

    if (!s.alive || this.intermission > 0) return;

    if (packet.type === 'action' && s.dashCd <= 0) {
      let dx = s.ix;
      let dy = s.iy;
      if (Math.hypot(dx, dy) < 0.15) {
        // Dash toward center if standing still
        dx = 0.5 - s.x;
        dy = 0.5 - s.y;
      }
      const len = Math.max(0.01, Math.hypot(dx, dy));
      s.vx += (dx / len) * 0.52;
      s.vy += (dy / len) * 0.52;
      s.dashCd = 1.9;
      s.dashBurst = 0.32;
      this.emitSound('whoosh');
    }
  }

  protected onTick(dt: number): void {
    if (this.intermission > 0) {
      this.intermission -= dt;
      if (this.intermission <= 0) {
        if (this.round >= this.maxRounds) {
          this.forceFinish();
        } else {
          this.setupRound(this.round + 1);
        }
      }
      return;
    }

    this.roundTime += dt;
    this.arenaRadius = Math.max(0.15, 0.43 - this.roundTime * 0.013);

    const aliveList = Object.values(this.skaters).filter((s) => s.alive);

    // Integrate icy velocity
    for (const s of aliveList) {
      if (s.dashCd > 0) s.dashCd = Math.max(0, s.dashCd - dt);
      if (s.dashBurst > 0) s.dashBurst = Math.max(0, s.dashBurst - dt);
      if (s.lastHitTimer > 0) {
        s.lastHitTimer = Math.max(0, s.lastHitTimer - dt);
        if (s.lastHitTimer === 0) s.lastHitBy = null;
      }

      const accel = 0.85;
      s.vx += s.ix * accel * dt;
      s.vy += s.iy * accel * dt;
      // Slippery ice drag
      const drag = Math.pow(0.26, dt);
      s.vx *= drag;
      s.vy *= drag;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }

    // Elastic skater-to-skater collisions
    const r = 0.038;
    for (let i = 0; i < aliveList.length; i++) {
      for (let j = i + 1; j < aliveList.length; j++) {
        const a = aliveList[i];
        const b = aliveList[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.0001 && dist < r * 2) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = r * 2 - dist;
          a.x -= nx * overlap * 0.5;
          a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.y += ny * overlap * 0.5;

          const aPower = a.dashBurst > 0 ? 1.65 : 1.0;
          const bPower = b.dashBurst > 0 ? 1.65 : 1.0;
          const bump = 0.28;
          a.vx -= nx * bump * bPower;
          a.vy -= ny * bump * bPower;
          b.vx += nx * bump * aPower;
          b.vy += ny * bump * aPower;

          a.lastHitBy = b.playerId;
          a.lastHitTimer = 3.0;
          b.lastHitBy = a.playerId;
          b.lastHitTimer = 3.0;
          this.emitSound('hit');
        }
      }
    }

    // Ring-out checks
    for (const s of aliveList) {
      const distFromCenter = Math.hypot(s.x - 0.5, s.y - 0.5);
      if (distFromCenter > this.arenaRadius) {
        s.alive = false;
        this.playerStatus[s.playerId] = 'SPLASH! Eliminated';
        this.emitSound('splash');
        if (s.lastHitBy && this.skaters[s.lastHitBy]) {
          this.skaters[s.lastHitBy].kos += 1;
          this.addScore(s.lastHitBy, 55);
        }
        // Survival drip to remaining skaters
        for (const rem of Object.values(this.skaters)) {
          if (rem.alive) this.addScore(rem.playerId, 15);
        }
      }
    }

    const remaining = Object.values(this.skaters).filter((s) => s.alive);
    if (remaining.length <= 1 || this.roundTime >= 18) {
      if (remaining.length === 1) {
        const w = remaining[0];
        w.roundsWon += 1;
        this.addScore(w.playerId, 90);
        const wName = this.playerMap.get(w.playerId)?.name ?? 'Winner';
        this.hudMessage = `🧊 ${wName} wins Round ${this.round}! (+90)`;
        this.emitSound('cheer');
      } else {
        for (const rem of remaining) this.addScore(rem.playerId, 45);
        this.hudMessage = `Round ${this.round} Draw — Survivors get +45!`;
      }
      this.intermission = 1.9;
    }
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    const s = this.skaters[botId];
    if (!s || !s.alive) return;

    const distCenter = Math.hypot(s.x - 0.5, s.y - 0.5);
    if (distCenter > this.arenaRadius * 0.65) {
      // Rush back toward safety
      const dx = 0.5 - s.x;
      const dy = 0.5 - s.y;
      const len = Math.max(0.01, Math.hypot(dx, dy));
      s.ix = dx / len;
      s.iy = dy / len;
    } else {
      // Chase nearest alive rival
      let nearest: Skater | null = null;
      let bestD = 999;
      for (const other of Object.values(this.skaters)) {
        if (!other.alive || other.playerId === botId) continue;
        const d = Math.hypot(other.x - s.x, other.y - s.y);
        if (d < bestD) {
          bestD = d;
          nearest = other;
        }
      }
      if (nearest) {
        const dx = nearest.x - s.x;
        const dy = nearest.y - s.y;
        const len = Math.max(0.01, Math.hypot(dx, dy));
        s.ix = dx / len;
        s.iy = dy / len;
        if (pulse && bestD < 0.22 && s.dashCd <= 0 && Math.random() < 0.55) {
          this.handleInput(botId, { type: 'action' });
        }
      }
    }
  }

  /** A phone that drops can never send its stick release: stop steering instead of skating on. */
  public override updatePlayerConnection(playerId: string, connected: boolean): void {
    super.updatePlayerConnection(playerId, connected);
    const s = this.skaters[playerId];
    if (s && !connected) {
      s.ix = 0;
      s.iy = 0;
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const s = this.skaters[playerId];
    return `${this.scores[playerId] ?? 0} pts · ${s?.kos ?? 0} KOs · ${s?.roundsWon ?? 0} Rd Wins`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      round: this.round,
      maxRounds: this.maxRounds,
      arenaRadius: Number(this.arenaRadius.toFixed(3)),
      skaters: this.players.map((p) => {
        const s = this.skaters[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          x: Number(s.x.toFixed(3)),
          y: Number(s.y.toFixed(3)),
          alive: s.alive,
          dashing: s.dashBurst > 0,
          dashReady: s.dashCd <= 0,
        };
      }),
    };
  }
}
