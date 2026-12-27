import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, randRange, safeNumber } from '../BaseGame.js';

interface PinState {
  id: number;
  x: number; // -0.45..0.45 lane space
  y: number; // 0.78..0.94
  standing: boolean;
  vx: number;
  vy: number;
  rot: number;
}

interface FrameBox {
  b1: string;
  b2: string;
  total: number | null;
}

interface LaneState {
  playerId: string;
  frame: number; // 1..maxFrames
  ballInFrame: 1 | 2;
  aimX: number; // -0.65..0.65
  aimAngle: number; // -0.3..0.3
  spin: number; // -1..1
  holding: boolean;
  ball: {
    active: boolean;
    x: number;
    y: number; // 0 (foul line) -> 1 (pin deck)
    vx: number;
    vy: number;
    spin: number;
  };
  pins: PinState[];
  strikes: number;
  spares: number;
  banner: string;
  bannerTimer: number;
  resetTimer: number;
  done: boolean;
  /** Pins knocked down so far in the current frame (0..10), across both balls. */
  framePinsDown: number;
  /** Overhead Wii Sports scoreboard boxes per frame. */
  frameHistory: FrameBox[];
  /** Prevents double-emitting pin explosion shockwave on consecutive ticks of the same roll. */
  impactEmittedThisBall: boolean;
  /** A throw that arrived during the Ball 1 -> Ball 2 pin-sweep pause; released as soon as ready. */
  pendingThrow: { power: number; angle: number; spin: number } | null;
}

const RACK_SIZE = 10;
/** Once the active human bowler is disconnected for this long, skip their frame so nobody stalls. */
const ABSENT_GRACE_SEC = 4;

function createPinRack(): PinState[] {
  const pins: PinState[] = [];
  const rows = [
    [0],
    [-0.14, 0.14],
    [-0.28, 0, 0.28],
    [-0.42, -0.14, 0.14, 0.42],
  ];
  let id = 1;
  rows.forEach((xs, rIdx) => {
    const y = 0.78 + rIdx * 0.052;
    for (const x of xs) {
      pins.push({ id: id++, x, y, standing: true, vx: 0, vy: 0, rot: 0 });
    }
  });
  return pins;
}

export class BowlingGame extends BaseGame {
  private lanes: Record<string, LaneState> = {};
  private turnOrder: string[] = [];
  private activeTurnIdx = 0;
  private maxFrames = 4;
  private absentTimer = 0;
  private cheerTimer = 0;
  private cheerText = '';
  private celebratingTimer = 0;

  protected onInit(): void {
    // In Solo Practice (1 human + Practice Coach), skip Practice Coach so the human bowls every frame!
    const nonCoach = this.players.filter((p) => !p.id.startsWith('coach_'));
    this.turnOrder = nonCoach.length > 0 ? nonCoach.map((p) => p.id) : this.players.map((p) => p.id);

    const n = this.turnOrder.length;
    this.maxFrames = n === 1 ? 5 : n <= 3 ? 4 : n <= 5 ? 3 : 2;

    for (const p of this.players) {
      const excludedCoach = !this.turnOrder.includes(p.id);
      this.lanes[p.id] = {
        playerId: p.id,
        frame: 1,
        ballInFrame: 1,
        aimX: 0,
        aimAngle: 0,
        spin: 0,
        holding: false,
        ball: { active: false, x: 0, y: 0.05, vx: 0, vy: 0, spin: 0 },
        pins: createPinRack(),
        strikes: 0,
        spares: 0,
        banner: '',
        bannerTimer: 0,
        resetTimer: 0,
        done: excludedCoach,
        framePinsDown: 0,
        frameHistory: Array.from({ length: this.maxFrames }, () => ({ b1: '', b2: '', total: null })),
        impactEmittedThisBall: false,
        pendingThrow: null,
      };
    }

    this.activeTurnIdx = 0;
    this.updateStatuses();
    const first = this.playerMap.get(this.getActiveBowlerId());
    this.hudMessage = `NOW BOWLING: ${first?.name ?? 'Player'} · Frame 1/${this.maxFrames} — Aim, Hold & Swing!`;
  }

  private getActiveBowlerId(): string {
    return this.turnOrder[this.activeTurnIdx] ?? this.turnOrder[0] ?? this.players[0]?.id ?? '';
  }

  private getOnDeckId(): string | null {
    if (this.turnOrder.length <= 1) return null;
    for (let offset = 1; offset < this.turnOrder.length; offset++) {
      const idx = (this.activeTurnIdx + offset) % this.turnOrder.length;
      const cand = this.turnOrder[idx];
      if (!this.lanes[cand]?.done) return cand;
    }
    return null;
  }

  private updateStatuses(): void {
    const activeId = this.getActiveBowlerId();
    const onDeckId = this.getOnDeckId();
    const activeName = this.playerMap.get(activeId)?.name ?? 'Bowler';
    const activeLane = this.lanes[activeId];

    for (const p of this.players) {
      const l = this.lanes[p.id];
      if (l?.done) {
        this.playerStatus[p.id] = `Finished · ${this.scores[p.id] ?? 0} pts`;
      } else if (p.id === activeId && activeLane) {
        const finalTag = activeLane.frame === this.maxFrames ? ' (2x FINAL)' : '';
        this.playerStatus[p.id] = `YOUR TURN · Frame ${activeLane.frame}/${this.maxFrames}${finalTag} · Ball ${activeLane.ballInFrame}`;
      } else if (p.id === onDeckId) {
        this.playerStatus[p.id] = `UP NEXT! Watching ${activeName}`;
      } else {
        this.playerStatus[p.id] = `Watching ${activeName} bowl`;
      }
    }
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    if (packet.type === 'cheer') {
      const fan = this.playerMap.get(playerId)?.name ?? 'Fan';
      this.cheerTimer = 1.25;
      this.cheerText = `${fan} cheers!`;
      this.emitSound('cheer');
      return;
    }

    // Only the active bowler on the lane can aim, grip, or roll!
    if (playerId !== this.getActiveBowlerId()) return;
    const lane = this.lanes[playerId];
    if (!lane || lane.done) return;

    if (packet.type === 'hold') {
      if (!lane.ball.active) {
        lane.holding = Boolean(packet.active);
      }
      return;
    }

    if (packet.type === 'aim') {
      if (!lane.ball.active) {
        lane.aimX = clamp(safeNumber(packet.x, lane.aimX), -0.68, 0.68);
        if (lane.resetTimer <= 0) lane.ball.x = lane.aimX;
      }
      if (packet.angle !== undefined) {
        lane.aimAngle = clamp(safeNumber(packet.angle, lane.aimAngle), -0.35, 0.35);
      }
      if (packet.spin !== undefined) {
        lane.spin = clamp(safeNumber(packet.spin, lane.spin), -1, 1);
      }
      return;
    }

    if (packet.type === 'throw' || packet.type === 'action') {
      if (lane.ball.active) return;
      lane.holding = false;
      const power = clamp(safeNumber(packet.power, 0.8), 0.35, 1.0);
      const angle = clamp(safeNumber(packet.angle, lane.aimAngle), -0.55, 0.55);
      const spin = clamp(safeNumber(packet.spin, lane.spin), -1, 1);
      if (lane.resetTimer > 0) {
        // Only buffer if the same bowler still has Ball 2 coming up in this frame!
        const allDown = lane.pins.every((p) => !p.standing);
        if (lane.ballInFrame === 1 && !allDown) {
          lane.pendingThrow = { power, angle, spin };
        }
        return;
      }
      this.launchBall(lane, power, angle, spin);
    }
  }

  private launchBall(lane: LaneState, power: number, angle: number, spin: number): void {
    lane.pendingThrow = null;
    lane.holding = false;
    lane.impactEmittedThisBall = false;
    lane.spin = spin;
    lane.ball = {
      active: true,
      x: lane.aimX,
      y: 0.06,
      vx: angle * 0.65,
      vy: 0.72 + power * 0.62,
      spin,
    };
    this.playerStatus[lane.playerId] = `Frame ${lane.frame} · Rolling!`;
    this.emitSound('whoosh');
  }

  protected onTick(dt: number): void {
    if (this.cheerTimer > 0) {
      this.cheerTimer = Math.max(0, this.cheerTimer - dt);
      if (this.cheerTimer === 0) this.cheerText = '';
    }
    if (this.celebratingTimer > 0) {
      this.celebratingTimer = Math.max(0, this.celebratingTimer - dt);
    }

    // Animate banners & knocked pins on all lanes
    const pinDamp = Math.pow(0.92, dt / 0.05);
    for (const lane of Object.values(this.lanes)) {
      if (lane.bannerTimer > 0) {
        lane.bannerTimer = Math.max(0, lane.bannerTimer - dt);
        if (lane.bannerTimer === 0) lane.banner = '';
      }
      for (const pin of lane.pins) {
        if (!pin.standing) {
          pin.x += pin.vx * dt;
          pin.y += pin.vy * dt;
          pin.vx *= pinDamp;
          pin.vy *= pinDamp;
          pin.rot += (pin.vx + 1.5) * dt * 4;
        }
      }
    }

    // Check if everyone in turnOrder is done
    if (this.turnOrder.every((id) => this.lanes[id]?.done)) {
      this.forceFinish();
      return;
    }

    const activeId = this.getActiveBowlerId();
    const lane = this.lanes[activeId];
    if (!lane || lane.done) {
      this.advanceToNextBowler();
      return;
    }

    // Check disconnected active human bowler so the room is never held up
    const owner = this.playerMap.get(activeId);
    const present = Boolean(owner && (owner.connected || owner.isBot));
    const someoneConnectedWaiting = this.turnOrder.some((id) => {
      if (id === activeId) return false;
      const p = this.playerMap.get(id);
      return Boolean(p && (p.connected || p.isBot));
    });

    if (!present && !lane.ball.active && lane.resetTimer <= 0 && (someoneConnectedWaiting || this.turnOrder.some((id) => this.lanes[id]?.done))) {
      this.absentTimer += dt;
      if (this.absentTimer >= ABSENT_GRACE_SEC) {
        this.absentTimer = 0;
        // Skip this disconnected player's current frame cleanly
        const box = lane.frameHistory[lane.frame - 1];
        if (box) {
          box.b1 = box.b1 || '-';
          box.b2 = '-';
          box.total = this.scores[lane.playerId] ?? 0;
        }
        lane.ballInFrame = 2;
        this.finishCurrentFrame(lane);
        return;
      }
    } else {
      this.absentTimer = 0;
    }

    if (lane.resetTimer > 0) {
      lane.resetTimer -= dt;
      if (lane.resetTimer <= 0) {
        lane.resetTimer = 0;
        this.advanceLaneAfterRoll(lane);
        const queued = lane.pendingThrow;
        lane.pendingThrow = null;
        if (queued && !lane.done && this.getActiveBowlerId() === lane.playerId) {
          this.launchBall(lane, queued.power, queued.angle, queued.spin);
        }
      }
      return;
    }

    if (lane.ball.active) {
      const b = lane.ball;
      // Apply smooth skid -> hook -> roll physics in the back two-thirds of the oiled lane
      const hookStrength = b.y > 0.25 ? b.spin * 0.65 : b.spin * 0.15;
      b.vx += hookStrength * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Gutter check
      const inGutter = Math.abs(b.x) > 0.78;
      if (inGutter) {
        b.x = Math.sign(b.x) * 0.86;
        b.vx = 0;
      }

      // Pin collisions
      if (!inGutter && b.y >= 0.71 && b.y <= 1.03) {
        let hitNow = 0;
        for (const pin of lane.pins) {
          if (!pin.standing) continue;
          const dx = pin.x - b.x;
          const dy = pin.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 0.165) {
            pin.standing = false;
            hitNow += 1;
            const pushX = dx === 0 ? randRange(-0.4, 0.4) : dx / Math.max(0.02, dist);
            pin.vx = pushX * (0.9 + Math.abs(b.spin) * 0.4) + b.vx * 0.5;
            pin.vy = 0.7 + b.vy * 0.45;
          }
        }

        // Cascade pin-to-pin knocks
        if (hitNow > 0) {
          this.emitSound('hit');
          for (let pass = 0; pass < 2; pass++) {
            for (const fallen of lane.pins) {
              if (fallen.standing) continue;
              for (const target of lane.pins) {
                if (!target.standing) continue;
                const dist = Math.hypot(target.x - fallen.x, target.y - fallen.y);
                if (dist < 0.205 && target.y >= fallen.y - 0.03) {
                  target.standing = false;
                  target.vx = (target.x - fallen.x) * 2.8 + randRange(-0.25, 0.25);
                  target.vy = 0.65 + randRange(0.1, 0.4);
                }
              }
            }
          }

          if (!lane.impactEmittedThisBall) {
            lane.impactEmittedThisBall = true;
            const standingNow = lane.pins.filter((p) => p.standing).length;
            const totalDown = clamp(RACK_SIZE - standingNow, 0, RACK_SIZE);
            const knockedThisRoll = Math.max(1, totalDown - lane.framePinsDown);
            const speedNorm = clamp((b.vy - 0.72) / 0.62, 0.15, 1.0);
            const sx = clamp(0.5 + b.x * 0.15, 0.34, 0.66);
            const sy = 0.31;

            if (lane.ballInFrame === 1 && totalDown === RACK_SIZE) {
              this.emitImpact({
                playerId: lane.playerId,
                power: clamp(0.88 + speedNorm * 0.12, 0.88, 1.0),
                x: sx,
                y: sy,
                kind: 'bowl_strike',
                freezeMs: Math.round(65 + speedNorm * 30),
                shakePx: Math.round(24 + speedNorm * 10),
                label: 'STRIKE!!',
              });
            } else if (lane.ballInFrame === 2 && totalDown === RACK_SIZE) {
              this.emitImpact({
                playerId: lane.playerId,
                power: clamp(0.68 + speedNorm * 0.2, 0.68, 0.88),
                x: sx,
                y: sy,
                kind: 'bowl_strike',
                freezeMs: Math.round(46 + speedNorm * 20),
                shakePx: Math.round(16 + speedNorm * 8),
                label: 'SPARE!',
              });
            } else {
              const pinRatio = clamp(knockedThisRoll / RACK_SIZE, 0.1, 0.9);
              const impPower = clamp(0.22 + pinRatio * 0.54 + speedNorm * 0.24, 0.22, 0.85);
              this.emitImpact({
                playerId: lane.playerId,
                power: impPower,
                x: sx,
                y: sy,
                kind: 'bowl_pins',
                freezeMs: Math.round(16 + impPower * 36),
                shakePx: Math.round(5 + impPower * 17),
                label: knockedThisRoll >= 7 ? `${knockedThisRoll} PINS!` : undefined,
              });
            }
          }
        }
      }

      if (b.y >= 1.06) {
        b.active = false;
        this.scoreRoll(lane);
      }
    }
  }

  private scoreRoll(lane: LaneState): void {
    const standingNow = lane.pins.filter((p) => p.standing).length;
    const downTotal = clamp(RACK_SIZE - standingNow, 0, RACK_SIZE);
    const knockedThisBall = Math.max(0, downTotal - lane.framePinsDown);
    lane.framePinsDown = downTotal;
    const bonusMult = lane.frame === this.maxFrames && this.maxFrames > 1 ? 2 : 1;
    const box = lane.frameHistory[lane.frame - 1];
    const bowlerName = this.playerMap.get(lane.playerId)?.name ?? 'Bowler';

    if (lane.ballInFrame === 1 && downTotal === RACK_SIZE) {
      lane.strikes += 1;
      this.addScore(lane.playerId, (10 + 10) * bonusMult);
      if (box) {
        box.b1 = 'X';
        box.b2 = '';
        box.total = this.scores[lane.playerId];
      }
      lane.banner = bonusMult === 2 ? 'DOUBLE STRIKE!!' : 'STRIKE!';
      lane.bannerTimer = 1.65;
      this.celebratingTimer = 1.6;
      this.playerStatus[lane.playerId] = 'STRIKE!';
      this.hudMessage = `${bowlerName} NAILS A ${lane.banner} (+${20 * bonusMult} pts)`;
      this.emitSound('strike');
      lane.resetTimer = 1.25;
      lane.ballInFrame = 2; // forces frame advance
    } else if (lane.ballInFrame === 2 && downTotal === RACK_SIZE) {
      lane.spares += 1;
      this.addScore(lane.playerId, (knockedThisBall + 5) * bonusMult);
      if (box) {
        box.b2 = '/';
        box.total = this.scores[lane.playerId];
      }
      lane.banner = 'SPARE!';
      lane.bannerTimer = 1.45;
      this.celebratingTimer = 1.3;
      this.playerStatus[lane.playerId] = 'SPARE!';
      this.hudMessage = `${bowlerName} picks up the SPARE! (+${(knockedThisBall + 5) * bonusMult} pts)`;
      this.emitSound('cheer');
      lane.resetTimer = 1.15;
    } else {
      this.addScore(lane.playerId, knockedThisBall * bonusMult);
      if (box) {
        const mark = knockedThisBall === 0 ? '-' : String(knockedThisBall);
        if (lane.ballInFrame === 1) {
          box.b1 = mark;
        } else {
          box.b2 = mark;
          box.total = this.scores[lane.playerId];
        }
      }
      lane.banner = knockedThisBall === 0 ? 'GUTTER!' : `+${knockedThisBall} PINS`;
      lane.bannerTimer = 1.05;
      this.playerStatus[lane.playerId] =
        lane.ballInFrame === 1 ? `Frame ${lane.frame} · Ball 2` : `Frame ${lane.frame} done`;
      this.hudMessage =
        knockedThisBall === 0
          ? `${bowlerName} rolls into the GUTTER!`
          : `${bowlerName} knocks down ${knockedThisBall} pin${knockedThisBall === 1 ? '' : 's'}!`;
      if (knockedThisBall === 0) this.emitSound('wrong');
      lane.resetTimer = 0.95;
    }
  }

  private advanceLaneAfterRoll(lane: LaneState): void {
    const allDown = lane.pins.every((p) => !p.standing);
    if (lane.ballInFrame === 1 && !allDown) {
      lane.ballInFrame = 2;
      // Clear fallen pins off deck while keeping the same bowler up for Ball 2!
      lane.pins = lane.pins.filter((p) => p.standing);
      lane.ball = { active: false, x: lane.aimX, y: 0.05, vx: 0, vy: 0, spin: lane.spin };
      this.updateStatuses();
      const name = this.playerMap.get(lane.playerId)?.name ?? 'Bowler';
      this.hudMessage = `${name} · Frame ${lane.frame}/${this.maxFrames} · Ball 2 (${lane.pins.length} left for SPARE!)`;
      return;
    }

    this.finishCurrentFrame(lane);
  }

  private finishCurrentFrame(lane: LaneState): void {
    lane.holding = false;
    lane.pendingThrow = null;

    if (lane.frame >= this.maxFrames) {
      lane.done = true;
      lane.banner = 'FINISHED!';
      lane.bannerTimer = 1.4;
    } else {
      lane.frame += 1;
      lane.ballInFrame = 1;
      lane.framePinsDown = 0;
      lane.pins = createPinRack();
      lane.ball = { active: false, x: lane.aimX, y: 0.05, vx: 0, vy: 0, spin: lane.spin };
    }

    if (this.turnOrder.every((id) => this.lanes[id]?.done)) {
      this.forceFinish();
      return;
    }

    this.advanceToNextBowler();
  }

  private advanceToNextBowler(): void {
    const len = this.turnOrder.length;
    for (let step = 1; step <= len; step++) {
      const nextIdx = (this.activeTurnIdx + step) % len;
      const pid = this.turnOrder[nextIdx];
      if (!this.lanes[pid]?.done) {
        this.activeTurnIdx = nextIdx;
        this.absentTimer = 0;
        const nextLane = this.lanes[pid];
        nextLane.ball.x = nextLane.aimX;
        const nextName = this.playerMap.get(pid)?.name ?? 'Bowler';
        const finalTag = nextLane.frame === this.maxFrames && this.maxFrames > 1 ? ' (2x FINAL!)' : '';
        this.hudMessage = `NOW BOWLING: ${nextName} · Frame ${nextLane.frame}/${this.maxFrames}${finalTag}`;
        this.updateStatuses();
        return;
      }
    }
    this.forceFinish();
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    if (botId !== this.getActiveBowlerId()) return;
    const lane = this.lanes[botId];
    if (!lane || lane.done || lane.ball.active || lane.resetTimer > 0 || !pulse) return;
    if (Math.random() < 0.68) {
      const standing = lane.pins.filter((p) => p.standing);
      const targetX = standing.length > 0 ? standing[0].x : 0;
      const aimX = clamp(targetX + randRange(-0.18, 0.18), -0.55, 0.55);
      lane.aimX = aimX;
      lane.ball.x = aimX;
      this.handleInput(botId, {
        type: 'throw',
        power: randRange(0.7, 0.98),
        angle: randRange(-0.08, 0.08),
        spin: randRange(-0.32, 0.32),
      });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const lane = this.lanes[playerId];
    if (!lane) return `${this.scores[playerId] ?? 0} pts`;
    return `${this.scores[playerId] ?? 0} pts · ${lane.strikes} Strike${lane.strikes === 1 ? '' : 's'}, ${lane.spares} Spare${lane.spares === 1 ? '' : 's'}`;
  }

  protected serializeState(): Record<string, unknown> {
    const activeId = this.getActiveBowlerId();
    const onDeckId = this.getOnDeckId();
    return {
      maxFrames: this.maxFrames,
      activeBowlerId: activeId,
      onDeckId,
      turnOrder: this.turnOrder,
      celebrating: this.celebratingTimer > 0,
      cheerText: this.cheerText,
      lanes: this.players.map((p) => {
        const l = this.lanes[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          isActive: p.id === activeId,
          isOnDeck: p.id === onDeckId,
          frame: l.frame,
          ballInFrame: l.ballInFrame,
          aimX: Number(l.aimX.toFixed(3)),
          aimAngle: Number(l.aimAngle.toFixed(3)),
          spin: Number(l.spin.toFixed(2)),
          holding: l.holding,
          sweeping: l.resetTimer > 0,
          ball: {
            active: l.ball.active,
            x: Number(l.ball.x.toFixed(3)),
            y: Number(l.ball.y.toFixed(3)),
          },
          pins: l.pins.map((pin) => ({
            id: pin.id,
            x: Number(pin.x.toFixed(3)),
            y: Number(pin.y.toFixed(3)),
            standing: pin.standing,
            rot: Number(pin.rot.toFixed(2)),
          })),
          frameHistory: l.frameHistory,
          strikes: l.strikes,
          spares: l.spares,
          banner: l.banner,
          done: l.done,
        };
      }),
    };
  }
}
