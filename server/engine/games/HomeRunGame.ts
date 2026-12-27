import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, randRange, safeNumber } from '../BaseGame.js';

type PitchOutcome = 'hr' | 'hit' | 'miss' | 'pending';
type BatterHand = 'right' | 'left';
type DerbyStage = 'intro_batter' | 'windup' | 'pitch' | 'result';

interface BatterState {
  playerId: string;
  hand: BatterHand;
  swungThisPitch: boolean;
  swingAnim: number;
  swingPower: number;
  homeRuns: number;
  hits: number;
  bestFt: number;
  pitchesFaced: number;
  pitchResults: PitchOutcome[];
  lastCallout: string;
  lastExitMph: number;
  lastDistFt: number;
  ballFlight: {
    active: boolean;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    isHr: boolean;
    distFt: number;
    exitMph: number;
  };
}

interface PitchSpec {
  name: string;
  mph: number;
  speed: number;
  curve: number;
  drop: number;
  golden: boolean;
}

const PITCHES: PitchSpec[] = [
  { name: 'Fastball', mph: 91, speed: 0.72, curve: 0, drop: 0.02, golden: false },
  { name: 'Sinker', mph: 85, speed: 0.65, curve: 0.04, drop: 0.14, golden: false },
  { name: 'Slider', mph: 87, speed: 0.76, curve: -0.15, drop: 0.06, golden: false },
  { name: 'Changeup', mph: 71, speed: 0.54, curve: 0.02, drop: 0.1, golden: false },
  { name: 'Curveball', mph: 76, speed: 0.68, curve: 0.17, drop: 0.16, golden: false },
  { name: 'Heater!', mph: 98, speed: 0.88, curve: 0, drop: 0.01, golden: false },
  { name: 'Screwball', mph: 82, speed: 0.72, curve: -0.17, drop: 0.12, golden: false },
];

const GOLDEN_PITCH: PitchSpec = {
  name: 'GOLDEN MONEYBALL 2x!',
  mph: 90,
  speed: 0.8,
  curve: 0.05,
  drop: 0.04,
  golden: true,
};

/** Sweet spot of the pitch (pitchZ runs 1.0 at the mound -> 0 at home plate). */
const SWEET_Z = 0.15;
/**
 * A swing only commits the batter once the ball is this close. Anything earlier is a back-swing / phone
 * twitch at pitch release: it is ignored and the batter may still swing at this pitch. Between this line
 * and the hit window (z 0.55 -> 0.37, roughly the last quarter-second) a swing is a genuine EARLY miss.
 */
const COMMIT_Z = 0.55;
/** If the active human batter disconnected, skip their remaining at-bat after this many seconds. */
const ABSENT_SKIP_SEC = 3.5;

/** Per-step probability for a bot action tuned as `per50ms` on the old 20 Hz loop, for any tick length. */
function botChance(per50ms: number, dt: number): boolean {
  return Math.random() < 1 - Math.pow(1 - per50ms, dt / 0.05);
}

export class HomeRunGame extends BaseGame {
  private batters: Record<string, BatterState> = {};
  private battingOrder: string[] = [];
  private activeBatterIdx = 0;
  private pitchesPerBatter = 5;
  private pitchInTurn = 0;
  private globalPitchSeq = 0;
  private currentSpec: PitchSpec = PITCHES[0];

  private stage: DerbyStage = 'windup';
  private stageTimer = 0.75;
  private windupDuration = 0.75;
  private pitchZ = 1.0; // 1.0 (mound) -> 0.0 (plate) -> -0.16 (catcher)
  private pitchX = 0.5;
  private pitchY = 0.45;
  private pitchActive = false;

  private pitcherName = 'Pitcher Bot';
  private pitcherAvatarId = 'robot';
  private pitcherColor = '#38BDF8';
  private absentTimer = 0;
  private cheerTimer = 0;
  private cheerText = '';
  private fireworksTimer = 0;

  protected onInit(): void {
    // In Solo Practice (1 human + temporary Practice Coach), Coach pitches on the mound so the human bats 100% of turns!
    const nonCoach = this.players.filter((p) => !p.id.startsWith('coach_'));
    const coach = this.players.find((p) => p.id.startsWith('coach_'));
    this.battingOrder = nonCoach.length > 0 ? nonCoach.map((p) => p.id) : this.players.map((p) => p.id);

    if (coach) {
      this.pitcherName = coach.name;
      this.pitcherAvatarId = coach.avatarId;
      this.pitcherColor = coach.color;
    }

    const n = this.battingOrder.length;
    this.pitchesPerBatter = n === 1 ? 10 : n === 2 ? 5 : n <= 4 ? 4 : 3;

    for (const p of this.players) {
      this.batters[p.id] = {
        playerId: p.id,
        hand: 'right',
        swungThisPitch: false,
        swingAnim: 0,
        swingPower: 0.85,
        homeRuns: 0,
        hits: 0,
        bestFt: 0,
        pitchesFaced: 0,
        pitchResults: Array.from({ length: this.pitchesPerBatter }, () => 'pending'),
        lastCallout: '',
        lastExitMph: 0,
        lastDistFt: 0,
        ballFlight: { active: false, x: 0.5, y: 0.8, z: 0.05, vx: 0, vy: 0, vz: 0, isHr: false, distFt: 0, exitMph: 0 },
      };
    }

    this.activeBatterIdx = 0;
    this.pitchInTurn = 0;
    this.selectNextPitchSpec();
    this.stage = 'windup';
    this.stageTimer = 0.72;
    this.windupDuration = 0.72;
    this.pitchActive = false;
    this.updateStatuses();
    const firstName = this.playerMap.get(this.getActiveBatterId())?.name ?? 'Batter';
    this.hudMessage = `Pitch 1/${this.pitchesPerBatter} · ${firstName} at bat: ${this.currentSpec.name} (${this.currentSpec.mph} MPH)!`;
  }

  private getActiveBatterId(): string {
    return this.battingOrder[this.activeBatterIdx] ?? this.battingOrder[0] ?? this.players[0]?.id ?? '';
  }

  private getOnDeckId(): string | null {
    if (this.battingOrder.length <= 1) return null;
    const nextIdx = this.activeBatterIdx + 1;
    return nextIdx < this.battingOrder.length ? this.battingOrder[nextIdx] : null;
  }

  private selectNextPitchSpec(): void {
    const isFinalMoneyball = this.pitchInTurn === this.pitchesPerBatter - 1;
    const isMidMoneyball = this.pitchesPerBatter >= 8 && this.pitchInTurn === 4;
    if (isFinalMoneyball || isMidMoneyball) {
      this.currentSpec = GOLDEN_PITCH;
    } else {
      this.currentSpec = PITCHES[this.pitchInTurn % PITCHES.length];
    }
  }

  private updateStatuses(): void {
    const activeId = this.getActiveBatterId();
    const onDeckId = this.getOnDeckId();
    const activeName = this.playerMap.get(activeId)?.name ?? 'Batter';
    for (const p of this.players) {
      if (p.id === activeId) {
        this.playerStatus[p.id] = `AT BAT · Pitch ${this.pitchInTurn + 1}/${this.pitchesPerBatter} (${this.currentSpec.name})`;
      } else if (p.id === onDeckId) {
        this.playerStatus[p.id] = `ON DECK! Watching ${activeName} bat`;
      } else {
        this.playerStatus[p.id] = `Watching ${activeName} bat`;
      }
    }
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const b = this.batters[playerId];
    if (!b) return;

    // Batter stance handedness toggle works anytime
    if (packet.type === 'stance') {
      b.hand = packet.hand === 'left' ? 'left' : 'right';
      return;
    }

    // Waiting spectators can cheer on the stadium crowd!
    if (packet.type === 'cheer') {
      const fanName = this.playerMap.get(playerId)?.name ?? 'Fan';
      this.cheerTimer = 1.2;
      this.cheerText = `${fanName} cheers!`;
      this.emitSound('cheer');
      return;
    }

    if (packet.type !== 'swing' && packet.type !== 'action') return;

    // Only the active batter at home plate can swing at the live pitch!
    if (playerId !== this.getActiveBatterId()) return;
    if (b.swungThisPitch) return;

    const rawPower = clamp(safeNumber(packet.power, 0.85), 0.38, 1.0);
    const rawDir = clamp(safeNumber(packet.dir, 0), -1, 1);

    // Practice swing during windup / between pitches: animate the bat cleanly without burning a pitch!
    if (!this.pitchActive) {
      if (b.swingAnim <= 0) {
        b.swingAnim = 0.28;
        b.swingPower = rawPower;
        this.emitSound('whoosh');
      }
      return;
    }

    // Where the ball was when this batter swung at it on their own TV (see BaseGame.lagFor).
    const seenZ = this.pitchZ + this.currentSpec.speed * this.lagFor(playerId);

    if (seenZ > COMMIT_Z) {
      // Wind-up while the ball has barely left the mound: show the waggle, don't burn the pitch.
      if (b.swingAnim <= 0) b.swingAnim = 0.2;
      this.playerStatus[playerId] = 'Wait for it… swing at the plate!';
      return;
    }

    b.swungThisPitch = true;
    b.swingAnim = 0.44;
    b.swingPower = rawPower;

    const spec = this.currentSpec;
    const mult = spec.golden ? 2 : 1;
    const signedDelta = seenZ - SWEET_Z; // > 0 = early, < 0 = late
    const err = Math.abs(signedDelta);

    // Authentic Wii Sports spray direction:
    // Right-handed batter pulls early swings to Left Field (-x) and pushes late swings to Right Field (+x);
    // Left-handed batter is mirrored! Blended softly with physical gyro swing direction.
    const handSign = b.hand === 'left' ? -1 : 1;
    const timingSpray = clamp(-signedDelta * 3.1 * handSign, -0.75, 0.75);
    const sprayX = clamp(timingSpray * 0.8 + rawDir * 0.25, -0.82, 0.82);

    if (err <= 0.055) {
      const dist = Math.round(395 + rawPower * 115 + randRange(-8, 12));
      const exitMph = Math.round(98 + rawPower * 22);
      b.homeRuns += 1;
      b.hits += 1;
      b.bestFt = Math.max(b.bestFt, dist);
      b.lastExitMph = exitMph;
      b.lastDistFt = dist;
      b.pitchResults[this.pitchInTurn] = 'hr';
      const pts = rawPower >= 0.62 ? 120 * mult : 95 * mult;
      this.addScore(playerId, pts);
      b.lastCallout = dist >= 450 ? `MOONSHOT! ${dist}ft` : `HOME RUN! ${dist}ft`;
      b.ballFlight = {
        active: true,
        x: 0.5,
        y: 0.78,
        z: 0.08,
        vx: sprayX * 0.55,
        vy: -(0.88 + rawPower * 0.28),
        vz: 0.85 + rawPower * 0.35,
        isHr: true,
        distFt: dist,
        exitMph,
      };
      this.fireworksTimer = 1.6;
      this.emitSound('strike');
      this.hudMessage = `${this.playerMap.get(playerId)?.name} CRUSHES A ${dist}ft ${exitMph} MPH ${spec.golden ? '2x ' : ''}MOONSHOT!!`;
      this.enterResultPhase(1.25);
    } else if (err <= 0.12) {
      const dist = Math.round(345 + rawPower * 85 + randRange(-10, 12));
      const exitMph = Math.round(90 + rawPower * 18);
      b.homeRuns += 1;
      b.hits += 1;
      b.bestFt = Math.max(b.bestFt, dist);
      b.lastExitMph = exitMph;
      b.lastDistFt = dist;
      b.pitchResults[this.pitchInTurn] = 'hr';
      this.addScore(playerId, 85 * mult);
      b.lastCallout = `HOME RUN! ${dist}ft`;
      b.ballFlight = {
        active: true,
        x: 0.5,
        y: 0.78,
        z: 0.08,
        vx: sprayX * 0.65,
        vy: -(0.78 + rawPower * 0.2),
        vz: 0.72 + rawPower * 0.25,
        isHr: true,
        distFt: dist,
        exitMph,
      };
      this.fireworksTimer = 1.3;
      this.emitSound('smash');
      this.hudMessage = `${this.playerMap.get(playerId)?.name} launches a ${dist}ft HOME RUN! (${exitMph} MPH)`;
      this.enterResultPhase(1.15);
    } else if (err <= 0.22) {
      const dist = Math.round(185 + rawPower * 135 + randRange(-12, 12));
      const exitMph = Math.round(76 + rawPower * 18);
      b.hits += 1;
      b.bestFt = Math.max(b.bestFt, dist);
      b.lastExitMph = exitMph;
      b.lastDistFt = dist;
      b.pitchResults[this.pitchInTurn] = 'hit';
      this.addScore(playerId, 40 * mult);
      b.lastCallout = dist >= 270 ? `DEEP DOUBLE! ${dist}ft` : `BASE HIT! ${dist}ft`;
      b.ballFlight = {
        active: true,
        x: 0.5,
        y: 0.78,
        z: 0.06,
        vx: sprayX * 0.75,
        vy: -(0.52 + rawPower * 0.16),
        vz: 0.45 + rawPower * 0.18,
        isHr: false,
        distFt: dist,
        exitMph,
      };
      this.emitSound('hit');
      this.hudMessage = `${this.playerMap.get(playerId)?.name} rips a ${dist}ft line drive!`;
      this.enterResultPhase(1.0);
    } else {
      b.lastCallout = seenZ > SWEET_Z ? 'EARLY SWING!' : 'LATE SWING!';
      b.pitchResults[this.pitchInTurn] = 'miss';
      this.emitSound('wrong');
      this.hudMessage = `${this.playerMap.get(playerId)?.name}: ${b.lastCallout}`;
    }
    this.playerStatus[playerId] = b.lastCallout;
  }

  private enterResultPhase(durationSec: number): void {
    this.pitchActive = false;
    this.stage = 'result';
    this.stageTimer = durationSec;
  }

  private advanceAfterPitch(): void {
    const activeId = this.getActiveBatterId();
    const b = this.batters[activeId];
    if (b) {
      b.pitchesFaced += 1;
      if (b.pitchResults[this.pitchInTurn] === 'pending') {
        b.pitchResults[this.pitchInTurn] = 'miss';
      }
    }

    this.pitchInTurn += 1;
    this.globalPitchSeq += 1;

    if (this.pitchInTurn >= this.pitchesPerBatter) {
      // Advance to the next batter in line!
      this.activeBatterIdx += 1;
      this.pitchInTurn = 0;
      this.absentTimer = 0;

      if (this.activeBatterIdx >= this.battingOrder.length) {
        this.hudMessage = 'DERBY COMPLETE — WHAT A SHOW!';
        this.forceFinish();
        return;
      }

      this.selectNextPitchSpec();
      const nextId = this.getActiveBatterId();
      const nextName = this.playerMap.get(nextId)?.name ?? 'Next Batter';
      this.stage = 'intro_batter';
      this.stageTimer = 1.35;
      this.pitchActive = false;
      this.hudMessage = `STEP UP TO THE PLATE: ${nextName}!`;
      this.emitSound('go');
      this.updateStatuses();
      return;
    }

    this.selectNextPitchSpec();
    this.stage = 'windup';
    this.windupDuration = 0.72;
    this.stageTimer = this.windupDuration;
    this.pitchActive = false;
    const batterName = this.playerMap.get(activeId)?.name ?? 'Batter';
    this.hudMessage = `Pitch ${this.pitchInTurn + 1}/${this.pitchesPerBatter} · ${batterName} at bat: ${this.currentSpec.name} (${this.currentSpec.mph} MPH)`;
    this.updateStatuses();
  }

  protected onTick(dt: number): void {
    if (this.cheerTimer > 0) {
      this.cheerTimer = Math.max(0, this.cheerTimer - dt);
      if (this.cheerTimer === 0) this.cheerText = '';
    }
    if (this.fireworksTimer > 0) {
      this.fireworksTimer = Math.max(0, this.fireworksTimer - dt);
    }

    for (const b of Object.values(this.batters)) {
      if (b.swingAnim > 0) b.swingAnim = Math.max(0, b.swingAnim - dt);
      if (b.ballFlight.active) {
        b.ballFlight.x += b.ballFlight.vx * dt;
        b.ballFlight.y += b.ballFlight.vy * dt;
        b.ballFlight.vz -= 1.05 * dt;
        b.ballFlight.z = Math.max(0, b.ballFlight.z + b.ballFlight.vz * dt);
        if (b.ballFlight.y < -0.15 || b.ballFlight.x < -0.15 || b.ballFlight.x > 1.15 || b.ballFlight.z <= 0) {
          b.ballFlight.active = false;
        }
      }
    }

    // Don't hold the living room if the active human batter's phone dropped.
    const activeId = this.getActiveBatterId();
    const activePlayer = this.playerMap.get(activeId);
    if (activePlayer && !activePlayer.isBot && !activePlayer.connected) {
      this.absentTimer += dt;
      if (this.absentTimer >= ABSENT_SKIP_SEC) {
        this.absentTimer = 0;
        // Skip remaining pitches for the disconnected batter
        this.pitchInTurn = this.pitchesPerBatter - 1;
        this.advanceAfterPitch();
        return;
      }
    } else {
      this.absentTimer = 0;
    }

    if (this.stage === 'intro_batter') {
      this.stageTimer -= dt;
      if (this.stageTimer <= 0) {
        this.stage = 'windup';
        this.windupDuration = 0.72;
        this.stageTimer = this.windupDuration;
      }
      return;
    }

    if (this.stage === 'windup') {
      this.stageTimer -= dt;
      if (this.stageTimer <= 0) {
        this.stage = 'pitch';
        this.pitchActive = true;
        this.pitchZ = 1.0;
        this.pitchX = 0.5;
        this.pitchY = 0.44;
        const b = this.batters[activeId];
        if (b) {
          b.swungThisPitch = false;
          b.lastCallout = '';
        }
        const batterName = activePlayer?.name ?? 'Batter';
        this.hudMessage = `Pitch ${this.pitchInTurn + 1}/${this.pitchesPerBatter} · ${batterName}: ${this.currentSpec.name} (${this.currentSpec.mph} MPH)!`;
        this.emitSound('whoosh');
      }
      return;
    }

    if (this.stage === 'result') {
      this.stageTimer -= dt;
      if (this.stageTimer <= 0) {
        this.advanceAfterPitch();
      }
      return;
    }

    // stage === 'pitch'
    const spec = this.currentSpec;
    this.pitchZ -= spec.speed * dt;
    const travel = clamp(1 - this.pitchZ, 0, 1.2);
    this.pitchX = 0.5 + Math.sin(Math.min(1, travel) * Math.PI) * spec.curve;
    this.pitchY = 0.44 + travel * travel * spec.drop;

    const b = this.batters[activeId];
    const stillSwinging = b && !b.swungThisPitch ? this.lagFor(activeId) : 0;
    if (this.pitchZ <= -0.16 - spec.speed * stillSwinging) {
      if (b && !b.swungThisPitch) {
        b.lastCallout = 'CALLED STRIKE!';
        b.pitchResults[this.pitchInTurn] = 'miss';
        this.playerStatus[activeId] = 'STRIKE LOOKING!';
        this.emitSound('wrong');
      }
      this.enterResultPhase(0.75);
    }
  }

  protected onBotStep(botId: string, dt: number, _pulse: boolean): void {
    if (botId !== this.getActiveBatterId()) return;
    const b = this.batters[botId];
    if (!b || !this.pitchActive || b.swungThisPitch) return;
    // Bot swings near z=0.15 with realistic Wii Sports timing & power spread
    if (this.pitchZ <= 0.27 && this.pitchZ >= 0.04 && botChance(0.38, dt)) {
      this.handleInput(botId, {
        type: 'swing',
        power: randRange(0.68, 0.96),
        dir: randRange(-0.45, 0.45),
      });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const b = this.batters[playerId];
    if (!b) return `${this.scores[playerId] ?? 0} pts`;
    return `${this.scores[playerId] ?? 0} pts · ${b.homeRuns} HR · Best ${b.bestFt}ft`;
  }

  protected serializeState(): Record<string, unknown> {
    const activeId = this.getActiveBatterId();
    const onDeckId = this.getOnDeckId();
    const spec = this.currentSpec;
    const windupProgress =
      this.stage === 'windup' ? clamp(1 - this.stageTimer / Math.max(0.1, this.windupDuration), 0, 1) : this.stage === 'pitch' ? 1 : 0;

    return {
      stage: this.stage,
      windupProgress: Number(windupProgress.toFixed(3)),
      activeBatterId: activeId,
      onDeckId,
      batterIndex: Math.min(this.activeBatterIdx + 1, this.battingOrder.length),
      totalBatters: this.battingOrder.length,
      pitchNumber: Math.min(this.pitchInTurn + 1, this.pitchesPerBatter),
      totalPitches: this.pitchesPerBatter,
      globalPitchSeq: this.globalPitchSeq,
      pitchName: spec.name,
      pitchMph: spec.mph,
      isGolden: spec.golden,
      pitchActive: this.pitchActive,
      pitchZ: Number(clamp(this.pitchZ, -0.2, 1.0).toFixed(3)),
      pitchX: Number(this.pitchX.toFixed(3)),
      pitchY: Number(this.pitchY.toFixed(3)),
      inZone: this.pitchActive && this.pitchZ <= 0.28 && this.pitchZ >= 0.03,
      sweetSpot: this.pitchActive && this.pitchZ <= 0.21 && this.pitchZ >= 0.09,
      pitcher: {
        name: this.pitcherName,
        avatarId: this.pitcherAvatarId,
        color: this.pitcherColor,
      },
      fireworks: this.fireworksTimer > 0,
      cheerText: this.cheerText,
      battingOrder: this.battingOrder,
      batters: this.players.map((p) => {
        const b = this.batters[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          hand: b.hand,
          isActive: p.id === activeId,
          isOnDeck: p.id === onDeckId,
          swingAnim: Number(b.swingAnim.toFixed(2)),
          swingPower: Number(b.swingPower.toFixed(2)),
          homeRuns: b.homeRuns,
          hits: b.hits,
          bestFt: b.bestFt,
          pitchesFaced: b.pitchesFaced,
          pitchResults: b.pitchResults,
          lastCallout: b.lastCallout,
          lastExitMph: b.lastExitMph,
          lastDistFt: b.lastDistFt,
          ballFlight: b.ballFlight.active
            ? {
                x: Number(b.ballFlight.x.toFixed(3)),
                y: Number(b.ballFlight.y.toFixed(3)),
                z: Number(b.ballFlight.z.toFixed(3)),
                isHr: b.ballFlight.isHr,
                distFt: b.ballFlight.distFt,
                exitMph: b.ballFlight.exitMph,
              }
            : null,
        };
      }),
    };
  }
}
