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

interface LaneState {
  playerId: string;
  frame: number; // 1..4
  ballInFrame: 1 | 2;
  aimX: number; // -0.65..0.65
  spin: number; // -1..1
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
  /** A throw that arrived during the pin-reset pause; released as soon as the lane is ready. */
  pendingThrow: { power: number; angle: number; spin: number } | null;
}

const MAX_FRAMES = 4;
const RACK_SIZE = 10;
/** Once every lane still bowling belongs to a disconnected player, wait this long, then end the game. */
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
  private absentTimer = 0;

  protected onInit(): void {
    this.hudMessage = 'Line up your shot & SWIPE UP or SWING to bowl!';
    for (const p of this.players) {
      this.lanes[p.id] = {
        playerId: p.id,
        frame: 1,
        ballInFrame: 1,
        aimX: 0,
        spin: 0,
        ball: { active: false, x: 0, y: 0.05, vx: 0, vy: 0, spin: 0 },
        pins: createPinRack(),
        strikes: 0,
        spares: 0,
        banner: '',
        bannerTimer: 0,
        resetTimer: 0,
        done: false,
        framePinsDown: 0,
        pendingThrow: null,
      };
      this.playerStatus[p.id] = 'Frame 1 · Aim & Bowl';
    }
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const lane = this.lanes[playerId];
    if (!lane || lane.done) return;

    if (packet.type === 'aim') {
      if (!lane.ball.active) {
        // Aim stays live during the pin-reset pause (so a buffered throw uses the aim the player sees);
        // the spent ball itself only snaps back to the foul line once the reset is over.
        lane.aimX = clamp(safeNumber(packet.x, lane.aimX), -0.68, 0.68);
        if (lane.resetTimer <= 0) lane.ball.x = lane.aimX;
      }
      if (packet.spin !== undefined) {
        lane.spin = clamp(safeNumber(packet.spin, lane.spin), -1, 1);
      }
      return;
    }

    if (packet.type === 'throw' || packet.type === 'action') {
      if (lane.ball.active) return;
      const power = clamp(safeNumber(packet.power, 0.8), 0.35, 1.0);
      const angle = clamp(safeNumber(packet.angle, 0), -0.55, 0.55);
      const spin = clamp(safeNumber(packet.spin, lane.spin), -1, 1);
      if (lane.resetTimer > 0) {
        // The phone already showed "BOWLED!" — keep the throw and roll it the moment the pins are reset.
        lane.pendingThrow = { power, angle, spin };
        return;
      }
      this.launchBall(lane, power, angle, spin);
    }
  }

  private launchBall(lane: LaneState, power: number, angle: number, spin: number): void {
    lane.pendingThrow = null;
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
    let allDone = true;
    let waitingOnConnected = false;
    let someoneIsWaiting = false;

    for (const lane of Object.values(this.lanes)) {
      if (lane.bannerTimer > 0) {
        lane.bannerTimer = Math.max(0, lane.bannerTimer - dt);
        if (lane.bannerTimer === 0) lane.banner = '';
      }

      // Animate knocked pins flying (damping expressed per 50 ms so it is tick-rate independent)
      const pinDamp = Math.pow(0.92, dt / 0.05);
      for (const pin of lane.pins) {
        if (!pin.standing) {
          pin.x += pin.vx * dt;
          pin.y += pin.vy * dt;
          pin.vx *= pinDamp;
          pin.vy *= pinDamp;
          pin.rot += (pin.vx + 1.5) * dt * 4;
        }
      }

      const owner = this.playerMap.get(lane.playerId);
      const present = Boolean(owner && (owner.connected || owner.isBot));
      if (lane.done) {
        if (present) someoneIsWaiting = true;
        continue;
      }
      allDone = false;
      if (present) waitingOnConnected = true;

      if (lane.resetTimer > 0) {
        lane.resetTimer -= dt;
        if (lane.resetTimer <= 0) {
          lane.resetTimer = 0;
          this.advanceLaneAfterRoll(lane);
          const queued = lane.pendingThrow;
          lane.pendingThrow = null;
          if (queued && !lane.done) this.launchBall(lane, queued.power, queued.angle, queued.spin);
        }
        continue;
      }

      if (lane.ball.active) {
        const b = lane.ball;
        // Apply curve hook smoothly in the back two-thirds of the lane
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
            // Check 2 cascade passes so pocket hits feel authentically Wii-Sports juicy!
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
          }
        }

        if (b.y >= 1.06) {
          b.active = false;
          this.scoreRoll(lane);
        }
      }
    }

    if (allDone) {
      this.forceFinish();
      return;
    }

    // Everyone who is still here has finished: don't make the room wait out the clock for a dropped phone.
    // (If nobody present has finished, nobody is being held up: a phone that blinks out keeps its game.)
    if (waitingOnConnected || !someoneIsWaiting) {
      this.absentTimer = 0;
    } else {
      this.absentTimer += dt;
      if (this.absentTimer >= ABSENT_GRACE_SEC) this.forceFinish();
    }
  }

  private scoreRoll(lane: LaneState): void {
    // Fallen pins are swept off the deck between balls, so count what is still standing against the
    // full rack rather than counting fallen pins in the (already swept) array.
    const standingNow = lane.pins.filter((p) => p.standing).length;
    const downTotal = clamp(RACK_SIZE - standingNow, 0, RACK_SIZE);
    const knockedThisBall = Math.max(0, downTotal - lane.framePinsDown);
    lane.framePinsDown = downTotal;
    const bonusMult = lane.frame === MAX_FRAMES ? 2 : 1; // Final frame double bonus!

    if (lane.ballInFrame === 1 && downTotal === RACK_SIZE) {
      lane.strikes += 1;
      this.addScore(lane.playerId, (10 + 10) * bonusMult);
      lane.banner = lane.frame === MAX_FRAMES ? 'DOUBLE STRIKE!! 🎳🔥' : 'STRIKE! 🎳';
      lane.bannerTimer = 1.6;
      this.playerStatus[lane.playerId] = 'STRIKE! 🎳';
      this.emitSound('strike');
      lane.resetTimer = 1.25;
      lane.ballInFrame = 2; // forces frame advance
    } else if (lane.ballInFrame === 2 && downTotal === RACK_SIZE) {
      lane.spares += 1;
      this.addScore(lane.playerId, (knockedThisBall + 5) * bonusMult);
      lane.banner = 'SPARE! ✨';
      lane.bannerTimer = 1.4;
      this.playerStatus[lane.playerId] = 'SPARE! ✨';
      this.emitSound('cheer');
      lane.resetTimer = 1.15;
    } else {
      this.addScore(lane.playerId, knockedThisBall * bonusMult);
      lane.banner = knockedThisBall === 0 ? 'GUTTER!' : `+${knockedThisBall} PINS`;
      lane.bannerTimer = 1.0;
      this.playerStatus[lane.playerId] =
        lane.ballInFrame === 1 ? `Frame ${lane.frame} · Ball 2` : `Frame ${lane.frame} done`;
      if (knockedThisBall === 0) this.emitSound('wrong');
      lane.resetTimer = 0.95;
    }
  }

  private advanceLaneAfterRoll(lane: LaneState): void {
    const allDown = lane.pins.every((p) => !p.standing);
    if (lane.ballInFrame === 1 && !allDown) {
      lane.ballInFrame = 2;
      // Clear fallen pins off deck
      lane.pins = lane.pins.filter((p) => p.standing);
      lane.ball = { active: false, x: lane.aimX, y: 0.05, vx: 0, vy: 0, spin: lane.spin };
      this.playerStatus[lane.playerId] = `Frame ${lane.frame} · Ball 2`;
      return;
    }

    if (lane.frame >= MAX_FRAMES) {
      lane.done = true;
      lane.banner = 'FINISHED!';
      lane.bannerTimer = 2.0;
      this.playerStatus[lane.playerId] = `Finished · ${this.scores[lane.playerId]} pts`;
      return;
    }

    lane.frame += 1;
    lane.ballInFrame = 1;
    lane.framePinsDown = 0;
    lane.pins = createPinRack();
    lane.ball = { active: false, x: lane.aimX, y: 0.05, vx: 0, vy: 0, spin: lane.spin };
    this.playerStatus[lane.playerId] =
      lane.frame === MAX_FRAMES ? 'FINAL 2x FRAME!' : `Frame ${lane.frame} · Bowl!`;
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    const lane = this.lanes[botId];
    if (!lane || lane.done || lane.ball.active || lane.resetTimer > 0 || !pulse) return;
    if (Math.random() < 0.65) {
      // Aim toward remaining pins
      const standing = lane.pins.filter((p) => p.standing);
      const targetX = standing.length > 0 ? standing[0].x : 0;
      const aimX = clamp(targetX + randRange(-0.18, 0.18), -0.55, 0.55);
      lane.aimX = aimX;
      this.handleInput(botId, {
        type: 'throw',
        power: randRange(0.7, 0.98),
        angle: randRange(-0.1, 0.1),
        spin: randRange(-0.35, 0.35),
      });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const lane = this.lanes[playerId];
    if (!lane) return `${this.scores[playerId] ?? 0} pts`;
    return `${this.scores[playerId] ?? 0} pts · ${lane.strikes} Strike${lane.strikes === 1 ? '' : 's'}, ${lane.spares} Spare${lane.spares === 1 ? '' : 's'}`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      maxFrames: MAX_FRAMES,
      lanes: this.players.map((p) => {
        const l = this.lanes[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          frame: l.frame,
          ballInFrame: l.ballInFrame,
          aimX: Number(l.aimX.toFixed(3)),
          spin: Number(l.spin.toFixed(2)),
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
          strikes: l.strikes,
          spares: l.spares,
          banner: l.banner,
          done: l.done,
        };
      }),
    };
  }
}
