import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, randRange, safeNumber } from '../BaseGame.js';

interface ArcherState {
  playerId: string;
  aimX: number; // -1..1
  aimY: number; // -1..1
  drawing: boolean;
  tension: number; // 0..1
  arrowsLeft: number;
  bullseyes: number;
  lastHitText: string;
}

interface ArrowFlight {
  id: number;
  playerId: string;
  color: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  progress: number; // 0..1
  landed: boolean;
  points: number;
  /** Set when the arrow lands in the target face: it then rides along with the moving target. */
  stuck: boolean;
  stuckDx: number;
  stuckDy: number;
}

/** After the last arrow lands (or the clock runs out) the round lingers this long so the hit can be seen. */
const ROUND_END_PAUSE_SEC = 1.1;
/** Radius of the straw target backing the TV draws; arrows inside it stick to the target. */
const TARGET_FACE_RADIUS = 0.405;

export class ArcheryGame extends BaseGame {
  private archers: Record<string, ArcherState> = {};
  private arrows: ArrowFlight[] = [];
  private arrowSeq = 0;
  private round = 1;
  private readonly maxRounds = 3;
  private roundTimer = 17;
  private roundEndPause = 0;
  private targetX = 0; // -0.5..0.5
  private targetY = 0;
  private windX = 0;
  private windY = 0;
  private balloon = { active: true, x: 0.45, y: -0.35, vx: -0.22 };

  protected onInit(): void {
    for (const p of this.players) {
      this.archers[p.id] = {
        playerId: p.id,
        aimX: randRange(-0.2, 0.2),
        aimY: randRange(-0.2, 0.2),
        drawing: false,
        tension: 0,
        arrowsLeft: 2,
        bullseyes: 0,
        lastHitText: '',
      };
    }
    this.setupRound(1);
  }

  private setupRound(roundNum: number): void {
    this.round = roundNum;
    this.roundTimer = 16.5;
    this.roundEndPause = 0;
    this.arrows = [];
    const windScale = roundNum === 1 ? 0.14 : roundNum === 2 ? 0.26 : 0.36;
    this.windX = randRange(-windScale, windScale);
    this.windY = randRange(-windScale * 0.5, windScale * 0.5);
    this.balloon = {
      active: roundNum >= 2,
      x: roundNum === 2 ? -0.55 : 0.55,
      y: -0.34,
      vx: roundNum === 2 ? 0.28 : -0.34,
    };
    for (const a of Object.values(this.archers)) {
      a.arrowsLeft = 2;
      a.drawing = false;
      a.tension = 0;
      this.playerStatus[a.playerId] = `Round ${roundNum}/3 · 2 Arrows`;
    }
    this.hudMessage = `Round ${roundNum}/3 — Compensate for the alpine wind!`;
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const a = this.archers[playerId];
    if (!a || a.arrowsLeft <= 0) return;

    if (packet.type === 'aim') {
      a.aimX = clamp(safeNumber(packet.x, a.aimX), -0.95, 0.95);
      a.aimY = clamp(safeNumber(packet.y, a.aimY), -0.85, 0.85);
      if (packet.drawing !== undefined) a.drawing = Boolean(packet.drawing);
      if (packet.tension !== undefined) a.tension = clamp(safeNumber(packet.tension, a.tension), 0, 1);
      return;
    }

    if (packet.type === 'shoot' || packet.type === 'action') {
      if (this.roundEndPause > 0) return; // round is over — arrows are being admired
      if (packet.x !== undefined) a.aimX = clamp(safeNumber(packet.x, a.aimX), -0.95, 0.95);
      if (packet.y !== undefined) a.aimY = clamp(safeNumber(packet.y, a.aimY), -0.85, 0.85);
      const power = clamp(safeNumber(packet.tension, a.tension || 0.9), 0.35, 1.0);
      a.arrowsLeft -= 1;
      a.drawing = false;
      a.tension = 0;

      // Apply wind & gravity drop if underdrawn
      const drop = (1 - power) * 0.25;
      const endX = clamp(a.aimX + this.windX * (1.2 - power * 0.35), -0.98, 0.98);
      const endY = clamp(a.aimY + this.windY + drop, -0.92, 0.92);

      this.arrowSeq += 1;
      this.arrows.push({
        id: this.arrowSeq,
        playerId,
        color: this.playerMap.get(playerId)?.color ?? '#fff',
        startX: a.aimX * 0.35,
        startY: 0.95,
        endX,
        endY,
        progress: 0,
        landed: false,
        points: 0,
        stuck: false,
        stuckDx: 0,
        stuckDy: 0,
      });
      this.playerStatus[playerId] = a.arrowsLeft > 0 ? `${a.arrowsLeft} Arrow Left` : 'Arrows Fired!';
      this.emitSound('whoosh');
    }
  }

  protected onTick(dt: number): void {
    if (this.roundEndPause <= 0) this.roundTimer -= dt;

    // Move target based on round difficulty
    if (this.round === 1) {
      this.targetX = Math.sin(this.elapsed * 0.7) * 0.08;
      this.targetY = 0;
    } else if (this.round === 2) {
      this.targetX = Math.sin(this.elapsed * 1.35) * 0.36;
      this.targetY = Math.cos(this.elapsed * 0.8) * 0.08;
    } else {
      this.targetX = Math.sin(this.elapsed * 1.8) * 0.44;
      this.targetY = Math.sin(this.elapsed * 2.5) * 0.16;
    }

    if (this.balloon.active) {
      this.balloon.x += this.balloon.vx * dt;
      if (this.balloon.x > 0.72 || this.balloon.x < -0.72) {
        this.balloon.vx *= -1;
      }
    }

    for (const arrow of this.arrows) {
      if (arrow.landed) continue;
      arrow.progress += dt / 0.36;
      if (arrow.progress >= 1) {
        arrow.progress = 1;
        arrow.landed = true;
        this.scoreArrow(arrow);
      }
    }

    // End-of-round beat: hold the scene so the final arrow is seen landing before the round (or game) flips.
    if (this.roundEndPause > 0) {
      this.roundEndPause -= dt;
      if (this.roundEndPause <= 0) {
        this.roundEndPause = 0;
        if (this.round >= this.maxRounds) {
          this.forceFinish();
        } else {
          this.setupRound(this.round + 1);
        }
      }
      return;
    }

    const allShot = Object.values(this.archers).every((a) => a.arrowsLeft <= 0);
    const allLanded = this.arrows.every((ar) => ar.landed);

    if ((allShot && allLanded && this.roundTimer < 14.5) || this.roundTimer <= 0) {
      this.roundEndPause = ROUND_END_PAUSE_SEC;
      for (const a of Object.values(this.archers)) {
        a.drawing = false;
        a.tension = 0;
      }
      this.hudMessage =
        this.round >= this.maxRounds ? 'Final arrows are in!' : `Round ${this.round}/${this.maxRounds} complete!`;
    }
  }

  private scoreArrow(arrow: ArrowFlight): void {
    const a = this.archers[arrow.playerId];
    if (!a) return;

    // Check bonus balloon pop!
    if (this.balloon.active) {
      const bDist = Math.hypot(arrow.endX - this.balloon.x, arrow.endY - this.balloon.y);
      if (bDist < 0.14) {
        this.balloon.active = false;
        this.addScore(arrow.playerId, 60);
        a.lastHitText = 'BALLOON +60! 🎈';
        this.emitSound('pop');
      }
    }

    const dist = Math.hypot(arrow.endX - this.targetX, arrow.endY - this.targetY);
    if (dist <= TARGET_FACE_RADIUS) {
      // Pin the arrow to the target face so it keeps riding the target as it sways.
      arrow.stuck = true;
      arrow.stuckDx = arrow.endX - this.targetX;
      arrow.stuckDy = arrow.endY - this.targetY;
    }
    let pts = 0;
    if (dist <= 0.065) {
      pts = 100;
      a.bullseyes += 1;
      a.lastHitText = 'BULLSEYE! +100 🎯';
      this.emitSound('strike');
    } else if (dist <= 0.13) {
      pts = 80;
      a.lastHitText = 'GOLD RING +80';
      this.emitSound('cheer');
    } else if (dist <= 0.21) {
      pts = 60;
      a.lastHitText = 'RED RING +60';
      this.emitSound('hit');
    } else if (dist <= 0.29) {
      pts = 40;
      a.lastHitText = 'BLUE RING +40';
      this.emitSound('hit');
    } else if (dist <= 0.37) {
      pts = 20;
      a.lastHitText = 'OUTER +20';
      this.emitSound('hit');
    } else {
      a.lastHitText = 'MISS!';
      this.emitSound('wrong');
    }

    arrow.points = pts;
    this.addScore(arrow.playerId, pts);
  }

  protected onBotStep(botId: string, dt: number, pulse: boolean): void {
    const a = this.archers[botId];
    if (!a || a.arrowsLeft <= 0) return;
    // Smoothly track target minus wind
    const idealX = clamp(this.targetX - this.windX * 0.85, -0.9, 0.9);
    const idealY = clamp(this.targetY - this.windY, -0.8, 0.8);
    a.aimX += (idealX - a.aimX) * Math.min(1, dt * 3.5);
    a.aimY += (idealY - a.aimY) * Math.min(1, dt * 3.5);
    if (pulse && Math.random() < 0.35) {
      this.handleInput(botId, {
        type: 'shoot',
        x: a.aimX + randRange(-0.14, 0.14),
        y: a.aimY + randRange(-0.14, 0.14),
        tension: randRange(0.75, 1.0),
      });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const a = this.archers[playerId];
    return `${this.scores[playerId] ?? 0} pts · ${a?.bullseyes ?? 0} Bullseye${a?.bullseyes === 1 ? '' : 's'}`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      round: this.round,
      maxRounds: this.maxRounds,
      roundTimer: Number(Math.max(0, this.roundTimer).toFixed(1)),
      target: { x: Number(this.targetX.toFixed(3)), y: Number(this.targetY.toFixed(3)) },
      wind: { x: Number(this.windX.toFixed(3)), y: Number(this.windY.toFixed(3)) },
      balloon: {
        active: this.balloon.active,
        x: Number(this.balloon.x.toFixed(3)),
        y: Number(this.balloon.y.toFixed(3)),
      },
      archers: this.players.map((p) => {
        const a = this.archers[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          aimX: Number(a.aimX.toFixed(3)),
          aimY: Number(a.aimY.toFixed(3)),
          arrowsLeft: a.arrowsLeft,
          lastHitText: a.lastHitText,
        };
      }),
      roundOver: this.roundEndPause > 0,
      arrows: this.arrows.map((ar) => {
        const x = ar.stuck ? this.targetX + ar.stuckDx : ar.startX + (ar.endX - ar.startX) * ar.progress;
        const y = ar.stuck ? this.targetY + ar.stuckDy : ar.startY + (ar.endY - ar.startY) * ar.progress;
        return {
          id: ar.id,
          playerId: ar.playerId,
          color: ar.color,
          x: Number(x.toFixed(3)),
          y: Number(y.toFixed(3)),
          progress: Number(ar.progress.toFixed(2)),
          landed: ar.landed,
          stuck: ar.stuck,
          points: ar.points,
        };
      }),
    };
  }
}
