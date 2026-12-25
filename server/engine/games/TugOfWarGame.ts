import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp } from '../BaseGame.js';

interface Puller {
  playerId: string;
  team: 0 | 1; // 0 = left (Crimson), 1 = right (Glacier)
  surgeHits: number;
  pullAnim: number;
  /** Seconds left recovering from an off-beat slip; pulls are ignored until it runs out. */
  stumble: number;
  slips: number;
  lastCallout: string;
}

// The rhythm ring is golden while pulsePhase >= GOLD_FROM or <= GOLD_TO (unchanged).
const GOLD_FROM = 0.78;
/** Beats per second of the rhythm ring. */
const PULSE_PER_SEC = 1.15;
const GOLD_TO = 0.14;
/**
 * Either side of the golden window a pull is still an ordinary PULL, exactly as before, so network /
 * motion latency never turns an on-beat yank into a penalty. Only the middle of the off-beat costs.
 */
const NEAR_BEAT_PHASE = 0.1;
/** Off-beat pull: the puller slips, hands this much rope (per team, before team-size scaling) back... */
const SLIP_GIVEBACK = 0.03;
/**
 * ...and needs this long to find their footing. Tuned by simulation: at 0.42 s a blind shaker (any
 * interval from 0.1 s to 0.6 s) still out-pulled a player hitting every beat; at 0.65 s the best blind
 * shake rate moves under half the rope of one clean pull per beat. A slip early in the off-beat still
 * leaves the next golden window reachable; a late one costs that beat.
 */
const SLIP_STUMBLE_SEC = 0.65;

/** Per-step probability for a bot action tuned as `per50ms` on the old 20 Hz loop, for any tick length. */
function botChance(per50ms: number, dt: number): boolean {
  return Math.random() < 1 - Math.pow(1 - per50ms, dt / 0.05);
}

export class TugOfWarGame extends BaseGame {
  private pullers: Record<string, Puller> = {};
  private heat = 1;
  private readonly maxHeats = 3;
  private ropePos = 0; // -1 (team 0 wins) .. +1 (team 1 wins)
  private pulsePhase = 0; // 0..1 repeating rhythm wave
  private heatTimer = 15;
  private intermission = 0;
  private teamPullPower: [number, number] = [0, 0];

  protected onInit(): void {
    for (const p of this.players) {
      this.pullers[p.id] = {
        playerId: p.id,
        team: 0,
        surgeHits: 0,
        pullAnim: 0,
        stumble: 0,
        slips: 0,
        lastCallout: '',
      };
    }
    this.setupHeat(1);
  }

  private setupHeat(h: number): void {
    this.heat = h;
    this.ropePos = 0;
    this.heatTimer = 14;
    this.intermission = 0;
    this.teamPullPower = [0, 0];

    // Rotate/shuffle teams across heats so everyone pairs differently!
    const rotated = [...this.players].sort((a, b) => {
      const ha = (a.name.charCodeAt(0) + h * 7) % 13;
      const hb = (b.name.charCodeAt(0) + h * 7) % 13;
      return ha - hb;
    });
    rotated.forEach((p, idx) => {
      const team: 0 | 1 = idx % 2 === 0 ? 0 : 1;
      this.pullers[p.id].team = team;
      this.pullers[p.id].stumble = 0;
      this.pullers[p.id].lastCallout = '';
      this.playerStatus[p.id] = `Heat ${h}/3 · ${team === 0 ? 'LEFT SQUAD 🔴' : 'RIGHT SQUAD 🔵'}`;
    });
    this.hudMessage = `Heat ${h}/3 — Pull on the GOLDEN PULSE for 2x Rocket Surge!`;
  }

  private isGoldenWindow(phase: number = this.pulsePhase): boolean {
    return phase >= GOLD_FROM || phase <= GOLD_TO;
  }

  /** The beat as this player saw it when they pulled (see BaseGame.lagFor). */
  private seenPhase(playerId: string): number {
    return (((this.pulsePhase - PULSE_PER_SEC * this.lagFor(playerId)) % 1) + 1) % 1;
  }

  /** Golden window plus the latency grace band on both sides. */
  private isNearBeat(phase: number = this.pulsePhase): boolean {
    return phase >= GOLD_FROM - NEAR_BEAT_PHASE || phase <= GOLD_TO + NEAR_BEAT_PHASE;
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    if (packet.type !== 'pull' && packet.type !== 'action') return;
    if (this.intermission > 0) return;
    const pl = this.pullers[playerId];
    // One yank is one pull: while the pull animation runs (0.24 s) anything further is ignored, not
    // punished. The tail end of a real yank, or a double tap, must never count as an off-beat slip.
    if (!pl || pl.pullAnim > 0 || pl.stumble > 0) return;

    const phase = this.seenPhase(playerId);
    const golden = this.isGoldenWindow(phase);
    const teamSize = Math.max(1, Object.values(this.pullers).filter((x) => x.team === pl.team).length);
    const towardOwnSide = pl.team === 0 ? -1 : 1;

    if (!golden && !this.isNearBeat(phase)) {
      // Off the beat: feet slip, a little rope goes back to the other side, and it takes a moment to
      // recover. This is what makes rhythm beat blind shaking — on-beat pulls are untouched.
      this.ropePos -= towardOwnSide * (SLIP_GIVEBACK / teamSize);
      pl.stumble = SLIP_STUMBLE_SEC;
      pl.slips += 1;
      pl.lastCallout = 'SLIP! 💦';
      this.playerStatus[playerId] = 'SLIPPED! Wait for the gold ring…';
      this.emitSound('pop', 0.6);
      return;
    }

    pl.pullAnim = 0.24;
    // Linearly normalize by teamSize so uneven teams (2v1, 3v2, 4v3) have 100% identical total pulling power!
    const normalizedForce = (golden ? 0.18 : 0.06) / teamSize;
    this.ropePos += towardOwnSide * normalizedForce;
    this.teamPullPower[pl.team] += golden ? 2 : 1;

    if (golden) {
      pl.surgeHits += 1;
      pl.lastCallout = 'SURGE! ⚡';
      this.addScore(playerId, 14);
      this.emitSound('hit', 1.25);
    } else {
      pl.lastCallout = 'PULL';
      this.addScore(playerId, 4);
      this.emitSound('pop', 0.9);
    }
  }

  protected onTick(dt: number): void {
    this.pulsePhase = (this.pulsePhase + dt * PULSE_PER_SEC) % 1;
    this.teamPullPower[0] *= Math.pow(0.2, dt);
    this.teamPullPower[1] *= Math.pow(0.2, dt);

    for (const pl of Object.values(this.pullers)) {
      if (pl.pullAnim > 0) pl.pullAnim = Math.max(0, pl.pullAnim - dt);
      if (pl.stumble > 0) pl.stumble = Math.max(0, pl.stumble - dt);
    }

    if (this.intermission > 0) {
      this.intermission -= dt;
      if (this.intermission <= 0) {
        if (this.heat >= this.maxHeats) {
          this.forceFinish();
        } else {
          this.setupHeat(this.heat + 1);
        }
      }
      return;
    }

    this.heatTimer -= dt;
    this.ropePos = clamp(this.ropePos, -1, 1);

    if (Math.abs(this.ropePos) >= 0.98 || this.heatTimer <= 0) {
      const winnerTeam: 0 | 1 | -1 = this.ropePos < -0.05 ? 0 : this.ropePos > 0.05 ? 1 : -1;
      if (winnerTeam !== -1) {
        for (const pl of Object.values(this.pullers)) {
          if (pl.team === winnerTeam) this.addScore(pl.playerId, 85);
        }
        this.hudMessage =
          winnerTeam === 0
            ? `🔴 LEFT SQUAD WINS HEAT ${this.heat}! (+85 pts each)`
            : `🔵 RIGHT SQUAD WINS HEAT ${this.heat}! (+85 pts each)`;
        this.emitSound('cheer');
      } else {
        this.hudMessage = `Heat ${this.heat} Dead Heat Tie!`;
      }
      this.intermission = 1.8;
    }
  }

  protected onBotStep(botId: string, dt: number, _pulse: boolean): void {
    if (this.intermission > 0) return;
    const pl = this.pullers[botId];
    if (!pl || pl.pullAnim > 0.12 || pl.stumble > 0) return;
    if (this.isGoldenWindow()) {
      if (botChance(0.35, dt)) this.handleInput(botId, { type: 'pull' });
    } else if (this.isNearBeat()) {
      // Slightly early / late yank — an ordinary pull
      if (botChance(0.06, dt)) this.handleInput(botId, { type: 'pull' });
    } else if (botChance(0.012, dt)) {
      // Now and then a bot loses the rhythm and slips, like a person would
      this.handleInput(botId, { type: 'pull' });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const pl = this.pullers[playerId];
    return `${this.scores[playerId] ?? 0} pts · ${pl?.surgeHits ?? 0} Golden Surges`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      heat: this.heat,
      maxHeats: this.maxHeats,
      ropePos: Number(this.ropePos.toFixed(3)),
      pulsePhase: Number(this.pulsePhase.toFixed(3)),
      goldenWindow: this.isGoldenWindow(),
      heatTimer: Number(Math.max(0, this.heatTimer).toFixed(1)),
      pullers: this.players.map((p) => {
        const pl = this.pullers[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          team: pl.team,
          pulling: pl.pullAnim > 0,
          slipping: pl.stumble > 0,
          lastCallout: pl.lastCallout,
        };
      }),
    };
  }
}
