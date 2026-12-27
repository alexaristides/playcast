import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, randRange } from '../BaseGame.js';

interface BatterState {
  playerId: string;
  swungThisPitch: boolean;
  swingAnim: number;
  homeRuns: number;
  bestFt: number;
  lastCallout: string;
  ballFlight: {
    active: boolean;
    x: number;
    y: number;
    vx: number;
    vy: number;
    isHr: boolean;
  };
}

interface PitchSpec {
  name: string;
  speed: number;
  curve: number;
  golden: boolean;
}

const PITCHES: PitchSpec[] = [
  { name: 'Fastball', speed: 0.72, curve: 0, golden: false },
  { name: 'Sinker', speed: 0.64, curve: 0.05, golden: false },
  { name: 'Slider', speed: 0.78, curve: -0.14, golden: false },
  { name: 'GOLDEN MONEYBALL 2x!', speed: 0.82, curve: 0.06, golden: true },
  { name: 'Changeup', speed: 0.54, curve: 0, golden: false },
  { name: 'Blizzard Curve', speed: 0.74, curve: 0.18, golden: false },
  { name: 'Heater!', speed: 0.90, curve: 0, golden: false },
  { name: 'GOLDEN MONEYBALL 2x!', speed: 0.85, curve: -0.1, golden: true },
];

/** Sweet spot of the pitch (pitchZ runs 1.0 at the mound -> 0 at the catcher). */
const SWEET_Z = 0.15;
/**
 * A swing only commits the batter once the ball is this close. Anything earlier is a back-swing / phone
 * twitch at pitch release: it is ignored and the batter may still swing at this pitch. Between this line
 * and the hit window (z 0.55 -> 0.37, roughly the last quarter-second) a swing is a genuine EARLY miss.
 */
const COMMIT_Z = 0.55;

/** Per-step probability for a bot action tuned as `per50ms` on the old 20 Hz loop, for any tick length. */
function botChance(per50ms: number, dt: number): boolean {
  return Math.random() < 1 - Math.pow(1 - per50ms, dt / 0.05);
}

export class HomeRunGame extends BaseGame {
  private batters: Record<string, BatterState> = {};
  private pitchIdx = 0;
  private pitchZ = 1.0; // 1.0 (mound) -> 0.0 (catcher), sweet spot at 0.14
  private pitchX = 0.5;
  private pitchDelay = 1.1;
  private pitchActive = false;

  protected onInit(): void {
    for (const p of this.players) {
      this.batters[p.id] = {
        playerId: p.id,
        swungThisPitch: false,
        swingAnim: 0,
        homeRuns: 0,
        bestFt: 0,
        lastCallout: '',
        ballFlight: { active: false, x: 0.5, y: 0.82, vx: 0, vy: 0, isHr: false },
      };
      this.playerStatus[p.id] = 'Step up to the plate!';
    }
    this.hudMessage = 'Pitch 1 coming — SWING when the ball hits the glowing plate!';
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    if (packet.type !== 'swing' && packet.type !== 'action') return;
    const b = this.batters[playerId];
    if (!b || b.swungThisPitch || !this.pitchActive) return;

    // Where the ball was when this batter swung at it on their own TV (see BaseGame.lagFor).
    const seenZ = this.pitchZ + PITCHES[this.pitchIdx].speed * this.lagFor(playerId);

    if (seenZ > COMMIT_Z) {
      // Wind-up while the ball has barely left the mound: show the waggle, but don't burn the pitch.
      if (b.swingAnim <= 0) b.swingAnim = 0.2;
      this.playerStatus[playerId] = 'Wait for it… swing at the plate!';
      return;
    }

    b.swungThisPitch = true;
    b.swingAnim = 0.4;
    const spec = PITCHES[this.pitchIdx];
    const mult = spec.golden ? 2 : 1;
    const err = Math.abs(seenZ - SWEET_Z);

    if (err <= 0.055) {
      const dist = Math.round(randRange(430, 495));
      b.homeRuns += 1;
      b.bestFt = Math.max(b.bestFt, dist);
      this.addScore(playerId, 120 * mult);
      b.lastCallout = `MOONSHOT! ${dist}ft ☄️`;
      b.ballFlight = { active: true, x: 0.5, y: 0.82, vx: randRange(-0.28, 0.28), vy: -1.15, isHr: true };
      this.emitSound('strike');
    } else if (err <= 0.12) {
      const dist = Math.round(randRange(365, 425));
      b.homeRuns += 1;
      b.bestFt = Math.max(b.bestFt, dist);
      this.addScore(playerId, 85 * mult);
      b.lastCallout = `HOME RUN! ${dist}ft ⚾`;
      b.ballFlight = { active: true, x: 0.5, y: 0.82, vx: randRange(-0.42, 0.42), vy: -0.95, isHr: true };
      this.emitSound('smash');
    } else if (err <= 0.22) {
      const dist = Math.round(randRange(220, 320));
      b.bestFt = Math.max(b.bestFt, dist);
      this.addScore(playerId, 40 * mult);
      b.lastCallout = `DOUBLE! ${dist}ft`;
      b.ballFlight = { active: true, x: 0.5, y: 0.82, vx: randRange(-0.5, 0.5), vy: -0.62, isHr: false };
      this.emitSound('hit');
    } else {
      b.lastCallout = seenZ > SWEET_Z ? 'EARLY SWING!' : 'LATE SWING!';
      this.emitSound('wrong');
    }
    this.playerStatus[playerId] = b.lastCallout;
  }

  protected onTick(dt: number): void {
    for (const b of Object.values(this.batters)) {
      if (b.swingAnim > 0) b.swingAnim = Math.max(0, b.swingAnim - dt);
      if (b.ballFlight.active) {
        b.ballFlight.x += b.ballFlight.vx * dt;
        b.ballFlight.y += b.ballFlight.vy * dt;
        if (b.ballFlight.y < -0.1 || b.ballFlight.x < -0.1 || b.ballFlight.x > 1.1) {
          b.ballFlight.active = false;
        }
      }
    }

    if (!this.pitchActive) {
      this.pitchDelay -= dt;
      if (this.pitchDelay <= 0) {
        if (this.pitchIdx >= PITCHES.length) {
          this.forceFinish();
          return;
        }
        this.pitchActive = true;
        this.pitchZ = 1.0;
        this.pitchX = 0.5;
        for (const b of Object.values(this.batters)) {
          b.swungThisPitch = false;
          b.lastCallout = '';
        }
        const spec = PITCHES[this.pitchIdx];
        this.hudMessage = `Pitch ${this.pitchIdx + 1}/${PITCHES.length}: ${spec.name}!`;
        this.emitSound('whoosh');
      }
      return;
    }

    const spec = PITCHES[this.pitchIdx];
    this.pitchZ -= spec.speed * dt;
    this.pitchX = 0.5 + Math.sin((1 - this.pitchZ) * Math.PI) * spec.curve;

    // The pitch stays live a moment longer for batters whose swing is still on its way here.
    const stillSwinging = this.maxLag((id) => !this.batters[id]?.swungThisPitch);
    if (this.pitchZ <= -0.16 - spec.speed * stillSwinging) {
      this.pitchActive = false;
      this.pitchIdx += 1;
      this.pitchDelay = 1.45;
      if (this.pitchIdx >= PITCHES.length) {
        this.pitchDelay = 1.2;
        this.hudMessage = `That was all ${PITCHES.length} pitches!`;
      } else {
        // The field already shows the next pitch, so the header must not keep naming the last one.
        this.hudMessage = `Pitch ${this.pitchIdx + 1}/${PITCHES.length} coming: ${PITCHES[this.pitchIdx].name}. Get set!`;
      }
    }
  }

  protected onBotStep(botId: string, dt: number, _pulse: boolean): void {
    const b = this.batters[botId];
    if (!b || !this.pitchActive || b.swungThisPitch) return;
    // Bot swings near z=0.15 with realistic timing spread
    if (this.pitchZ <= 0.27 && this.pitchZ >= 0.04 && botChance(0.36, dt)) {
      this.handleInput(botId, { type: 'swing' });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const b = this.batters[playerId];
    if (!b) return `${this.scores[playerId] ?? 0} pts`;
    return `${this.scores[playerId] ?? 0} pts · ${b.homeRuns} HR · Best ${b.bestFt}ft`;
  }

  protected serializeState(): Record<string, unknown> {
    const spec = PITCHES[Math.min(this.pitchIdx, PITCHES.length - 1)];
    return {
      pitchNumber: Math.min(this.pitchIdx + 1, PITCHES.length),
      totalPitches: PITCHES.length,
      pitchName: spec.name,
      isGolden: spec.golden,
      pitchActive: this.pitchActive,
      pitchZ: Number(clamp(this.pitchZ, -0.2, 1.0).toFixed(3)),
      pitchX: Number(this.pitchX.toFixed(3)),
      inZone: this.pitchActive && this.pitchZ <= 0.28 && this.pitchZ >= 0.03,
      batters: this.players.map((p) => {
        const b = this.batters[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          swingAnim: Number(b.swingAnim.toFixed(2)),
          homeRuns: b.homeRuns,
          lastCallout: b.lastCallout,
          ballFlight: b.ballFlight.active
            ? {
                x: Number(b.ballFlight.x.toFixed(3)),
                y: Number(b.ballFlight.y.toFixed(3)),
                isHr: b.ballFlight.isHr,
              }
            : null,
        };
      }),
    };
  }
}
