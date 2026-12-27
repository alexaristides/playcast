import type { PlayerInputPacket } from '../../../shared/types.js';
import {
  KART_BOOST_PADS,
  KART_LAPS,
  KART_SHARDS,
  KART_TRACK_LENGTH,
  KART_TRACK_SAMPLES,
  KART_TRACK_STEP,
  kartGridSlot,
  trackDelta,
  trackIndexAt,
  trackPointAt,
  wrapTrackS,
} from '../../../shared/kartTrack.js';
import { BaseGame, clamp, randRange, safeNumber } from '../BaseGame.js';

/**
 * Aurora Grand Prix: a 3-lap kart race on a ribbon of northern lights with no walls.
 *
 * Everything is simulated in the track units of shared/kartTrack.ts (the TV draws the same
 * circuit from the same file). Karts drive themselves forward; players only steer and fire turbo.
 *
 * Progress is the distance driven ALONG the centre line, tracked continuously from wherever the
 * kart was a moment ago (never by "which part of the track is nearest"). So driving backwards
 * over the line only un-does progress, and nothing gained in mid-air ever counts.
 */

/** Cruising speed (track units / s) and the two faster states. */
const CRUISE_SPEED = 200;
const TURBO_SPEED = 310;
const PAD_SPEED = 290;
/** How fast the speed closes in on its target (1 / s). */
const SPEED_RESPONSE = 2.4;
/** Full steering lock turns this fast (rad / s) and scrubs this fraction of the speed. */
const YAW_RATE = 2.7;
const STEER_SCRUB = 0.2;
/** The kart follows the phone this quickly (1 / s): about 70 ms, so it reads as "live". */
const STEER_RESPONSE = 14;

/** Same cost as the sleigh's turbo: the phone's steering wheel lights up at this level. */
const TURBO_COST = 45;
const TURBO_SECONDS = 1.5;
const TURBO_START = 45;
/**
 * A trickle of free turbo, so nobody is stuck with an empty meter all race. Karts further back get
 * a little more of it per place, which keeps the pack together without ever steering for anyone.
 */
const TURBO_REGEN_PER_SEC = 1.5;
const TURBO_REGEN_PER_PLACE = 0.45;
const PAD_SECONDS = 0.85;
const SHARD_GAIN = 15;
const SHARD_RESPAWN_SECONDS = 2.5;
/** A shard is collected when the kart's centre comes this close (the TV draws both from this). */
const SHARD_PICKUP_RADIUS = 27;
/** Drawn half-length of a kart, published so the TV sizes its sprites from the simulation. */
const KART_RADIUS = 21;

/** Time off the track after falling, and how the kart comes back. */
const FALL_SECONDS = 1.35;
const RESPAWN_BACK = 44;
const RESPAWN_SPEED = 80;
/** After the balloon sets a kart down, steering fades back in over this long. */
const STEER_RETURN_SECONDS = 0.6;

/** Largest physics step: keeps 20 Hz and 30 Hz servers (and a lag spike) driving identically. */
const MAX_SUBSTEP = 1 / 50;
/** Samples searched either side of a kart's last known position on the track. */
const SEARCH_WINDOW = 16;

/** Score for finishing 1st, 2nd, ... 8th. */
const PLACE_POINTS = [500, 420, 360, 310, 270, 240, 210, 180];
/** While still racing, the score simply follows race progress up to this. */
const LIVE_PROGRESS_POINTS = 80;
/** Once the last human crosses the line, the race wraps up after this beat. */
const END_GRACE_SECONDS = 1.2;

const RACE_LENGTH = KART_TRACK_LENGTH * KART_LAPS;

interface KartRacer {
  playerId: string;
  x: number;
  y: number;
  heading: number;
  speed: number;
  /** What the player is asking for (-1 left .. 1 right, relative to the kart). */
  steer: number;
  /** What the wheels are actually doing: `steer`, smoothed. */
  steerNow: number;
  /** Position on the lap (0..length) and the sample it is nearest to. */
  s: number;
  idx: number;
  /** Distance raced, unwrapped: negative on the grid, one lap length per lap. */
  dist: number;
  lapsDone: number;
  turboEnergy: number;
  turboTimer: number;
  padTimer: number;
  /** Per pad: true while the kart is still on it, so one pass gives one burst. */
  onPad: boolean[];
  fallTimer: number;
  respawnS: number;
  steerReturn: number;
  falls: number;
  shards: number;
  finishedRank: number | null;
  finishTime: number;
  /** Race position right now (1 = leading). */
  position: number;
  // Bot personality
  botPace: number;
  botWobble: number;
  botWobbleRate: number;
  botPhase: number;
  botSlipIn: number;
  botSlipTimer: number;
}

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  const mod10 = n % 10;
  return `${n}${mod10 === 1 ? 'st' : mod10 === 2 ? 'nd' : mod10 === 3 ? 'rd' : 'th'}`;
}

/** Rounds for the wire. Never -0: JSON turns that into 0, and the TV should see what we sent. */
function rounded(value: number, digits: number): number {
  return Number(value.toFixed(digits)) + 0;
}

function wrapAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export class KartGame extends BaseGame {
  private racers: Record<string, KartRacer> = {};
  /** Seconds until each star shard is back (0 = there to collect). */
  private shardTimers: number[] = KART_SHARDS.map(() => 0);
  private finishedCount = 0;
  private endTimer = 0;
  private finalLapCalled = false;

  protected onInit(): void {
    this.hudMessage = `${KART_LAPS} laps on the northern lights. No walls: stay on the ribbon!`;
    this.players.forEach((p, idx) => {
      const slot = kartGridSlot(idx);
      const at = trackPointAt(slot.s, slot.lat);
      this.racers[p.id] = {
        playerId: p.id,
        x: at.x,
        y: at.y,
        heading: Math.atan2(at.ty, at.tx),
        speed: 0,
        steer: 0,
        steerNow: 0,
        s: wrapTrackS(slot.s),
        idx: trackIndexAt(slot.s),
        dist: slot.s,
        lapsDone: 0,
        turboEnergy: TURBO_START,
        turboTimer: 0,
        padTimer: 0,
        onPad: KART_BOOST_PADS.map(() => false),
        fallTimer: 0,
        respawnS: 0,
        steerReturn: 0,
        falls: 0,
        shards: 0,
        finishedRank: null,
        finishTime: 0,
        position: idx + 1,
        // Bots are a touch slower than a clean human lap, each with its own line and its own lapses.
        botPace: randRange(0.8, 0.92),
        botWobble: randRange(7, 20),
        botWobbleRate: randRange(0.5, 1.1),
        botPhase: randRange(0, Math.PI * 2),
        botSlipIn: randRange(6, 18),
        botSlipTimer: 0,
      };
      this.playerStatus[p.id] = `Lap 1/${KART_LAPS} · Steer & Boost!`;
    });
    this.updatePositions();
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const r = this.racers[playerId];
    if (!r || r.finishedRank !== null) return;

    if (packet.type === 'steer' || packet.type === 'move') {
      r.steer = clamp(safeNumber(packet.x ?? packet.steer, 0), -1, 1);
      return;
    }

    if (packet.type === 'turbo' || packet.type === 'action') {
      this.tryTurbo(r);
    }
  }

  private tryTurbo(r: KartRacer): boolean {
    if (r.fallTimer > 0 || r.turboTimer > 0 || r.turboEnergy < TURBO_COST) return false;
    r.turboEnergy -= TURBO_COST;
    r.turboTimer = TURBO_SECONDS;
    this.emitSound('whoosh', 1.15);
    return true;
  }

  protected onTick(dt: number): void {
    for (let i = 0; i < this.shardTimers.length; i++) {
      if (this.shardTimers[i] > 0) this.shardTimers[i] = Math.max(0, this.shardTimers[i] - dt);
    }

    const steps = Math.max(1, Math.ceil(dt / MAX_SUBSTEP));
    const h = dt / steps;
    const crossed: Array<{ r: KartRacer; over: number }> = [];

    for (const p of this.players) {
      const r = this.racers[p.id];
      if (r.finishedRank !== null) {
        this.coastAfterFinish(r, dt);
        continue;
      }
      for (let i = 0; i < steps; i++) this.driveStep(r, h, p.isBot);

      const laps = Math.floor(r.dist / KART_TRACK_LENGTH);
      if (laps > r.lapsDone) {
        r.lapsDone = laps;
        if (laps < KART_LAPS) {
          this.emitSound('bell', 1 + laps * 0.12);
          if (laps === KART_LAPS - 1 && !this.finalLapCalled) {
            this.finalLapCalled = true;
            this.hudMessage = `FINAL LAP! ${p.name} leads the way!`;
          }
        }
      }
      if (r.dist >= RACE_LENGTH) crossed.push({ r, over: (r.dist - RACE_LENGTH) / Math.max(1, r.speed) });
    }

    // Whoever crossed the line earliest inside this tick takes the better place.
    crossed.sort((a, b) => b.over - a.over);
    for (const { r } of crossed) {
      this.finishedCount += 1;
      r.finishedRank = this.finishedCount;
      r.finishTime = this.elapsed;
      r.dist = RACE_LENGTH;
      r.turboTimer = 0;
      r.padTimer = 0;
      r.steer = 0;
      const points = PLACE_POINTS[Math.min(r.finishedRank, PLACE_POINTS.length) - 1];
      this.setScore(r.playerId, points);
      this.playerStatus[r.playerId] = `FINISHED ${ordinal(r.finishedRank)}! (+${points})`;
      if (r.finishedRank === 1) {
        this.hudMessage = `${this.playerMap.get(r.playerId)?.name ?? 'Someone'} takes the chequered flag!`;
      }
      this.emitSound('cheer');
    }

    this.updatePositions();

    for (const p of this.players) {
      const r = this.racers[p.id];
      if (r.finishedRank !== null) continue;
      this.setScore(p.id, LIVE_PROGRESS_POINTS * this.progressOf(r));
      const lap = this.lapOf(r);
      this.playerStatus[p.id] =
        r.fallTimer > 0
          ? 'Off the ribbon! Balloon rescue…'
          : r.turboTimer > 0
          ? `🔥 TURBO! ${ordinal(r.position)} · Lap ${lap}/${KART_LAPS}`
          : `${ordinal(r.position)} · Lap ${lap}/${KART_LAPS} · Turbo ${Math.round(r.turboEnergy)}%`;
    }

    // The race is over once every connected human is home (bots never hold it up). With no
    // humans at all, it runs until every kart is home. The clock ends it either way.
    const humans = this.players.filter((p) => !p.isBot && p.connected !== false);
    const waitingOn = humans.length > 0 ? humans : this.players;
    if (waitingOn.every((p) => this.racers[p.id].finishedRank !== null)) {
      this.endTimer += dt;
      if (this.endTimer >= END_GRACE_SECONDS) this.forceFinish();
    } else {
      this.endTimer = 0;
    }
  }

  /** One small physics step for a kart that is still racing. */
  private driveStep(r: KartRacer, h: number, isBot: boolean): void {
    if (r.turboTimer > 0) r.turboTimer = Math.max(0, r.turboTimer - h);
    if (r.padTimer > 0) r.padTimer = Math.max(0, r.padTimer - h);

    if (r.fallTimer > 0) {
      // Tumbling: it keeps drifting the way it was going while the balloon comes for it.
      r.fallTimer -= h;
      r.speed *= Math.exp(-h * 2.2);
      r.x += Math.cos(r.heading) * r.speed * h;
      r.y += Math.sin(r.heading) * r.speed * h;
      if (r.fallTimer <= 0) this.respawn(r);
      return;
    }

    const regen = TURBO_REGEN_PER_SEC + TURBO_REGEN_PER_PLACE * (r.position - 1);
    r.turboEnergy = Math.min(100, r.turboEnergy + regen * h);
    if (r.steerReturn > 0) r.steerReturn = Math.max(0, r.steerReturn - h);

    // Steering: the wheels chase the phone almost instantly, relative to the kart itself.
    const authority = 1 - r.steerReturn / STEER_RETURN_SECONDS;
    r.steerNow += (r.steer * authority - r.steerNow) * Math.min(1, h * STEER_RESPONSE);

    const pace = isBot ? r.botPace : 1;
    let target = CRUISE_SPEED * pace * (1 - STEER_SCRUB * r.steerNow * r.steerNow);
    if (r.padTimer > 0) target = Math.max(target, PAD_SPEED);
    if (r.turboTimer > 0) target = Math.max(target, TURBO_SPEED);
    r.speed += (target - r.speed) * Math.min(1, h * SPEED_RESPONSE);

    // A kart that is barely rolling cannot spin on the spot.
    const grip = clamp(r.speed / 120, 0.3, 1);
    r.heading = wrapAngle(r.heading + r.steerNow * YAW_RATE * grip * h);
    r.x += Math.cos(r.heading) * r.speed * h;
    r.y += Math.sin(r.heading) * r.speed * h;

    const at = this.locate(r);
    r.dist += trackDelta(r.s, at.s);
    r.s = wrapTrackS(at.s);
    r.idx = at.idx;

    if (Math.abs(at.lat) > at.hw) {
      this.fall(r);
      return;
    }

    // Boost pads: one burst per pass.
    for (let i = 0; i < KART_BOOST_PADS.length; i++) {
      const pad = KART_BOOST_PADS[i];
      const on = Math.abs(trackDelta(pad.s, r.s)) <= pad.halfLen && Math.abs(at.lat - pad.lat) <= pad.halfWid;
      if (on && !r.onPad[i]) {
        r.padTimer = PAD_SECONDS;
        this.emitSound('whoosh', 1.45);
      }
      r.onPad[i] = on;
    }

    // Star shards.
    for (let i = 0; i < KART_SHARDS.length; i++) {
      if (this.shardTimers[i] > 0) continue;
      const shard = KART_SHARDS[i];
      if (Math.hypot(shard.x - r.x, shard.y - r.y) <= SHARD_PICKUP_RADIUS) {
        this.shardTimers[i] = SHARD_RESPAWN_SECONDS;
        r.turboEnergy = Math.min(100, r.turboEnergy + SHARD_GAIN);
        r.shards += 1;
        this.emitSound('pop', 1.3);
      }
    }
  }

  /**
   * Where the kart is on the track: nearest centre-line sample NEAR ITS LAST KNOWN ONE, then its
   * distance along and across the track from there. Searching only nearby is what makes cutting
   * across the sky to another part of the circuit impossible.
   */
  private locate(r: KartRacer): { idx: number; s: number; lat: number; hw: number } {
    const n = KART_TRACK_SAMPLES.length;
    let best = r.idx;
    let bestD = Infinity;
    for (let o = -SEARCH_WINDOW; o <= SEARCH_WINDOW; o++) {
      const i = (((r.idx + o) % n) + n) % n;
      const p = KART_TRACK_SAMPLES[i];
      const d = (p.x - r.x) * (p.x - r.x) + (p.y - r.y) * (p.y - r.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const p = KART_TRACK_SAMPLES[best];
    const dx = r.x - p.x;
    const dy = r.y - p.y;
    const along = dx * p.tx + dy * p.ty;
    // Driver's right-hand normal is (-ty, tx).
    const lat = -dx * p.ty + dy * p.tx;
    return { idx: best, s: best * KART_TRACK_STEP + along, lat, hw: p.hw };
  }

  private fall(r: KartRacer): void {
    r.fallTimer = FALL_SECONDS;
    r.falls += 1;
    r.turboTimer = 0;
    r.padTimer = 0;
    r.onPad.fill(false);
    // Back on the centre line a little before where it left, so a fall never gains ground.
    r.respawnS = wrapTrackS(r.s - RESPAWN_BACK);
    this.emitSound('whoosh', 0.6);
  }

  private respawn(r: KartRacer): void {
    const at = trackPointAt(r.respawnS, 0);
    r.dist += trackDelta(r.s, r.respawnS);
    r.s = r.respawnS;
    r.idx = trackIndexAt(r.respawnS);
    r.x = at.x;
    r.y = at.y;
    r.heading = Math.atan2(at.ty, at.tx);
    r.speed = RESPAWN_SPEED;
    r.steerNow = 0;
    r.fallTimer = 0;
    r.steerReturn = STEER_RETURN_SECONDS;
  }

  /** A finished kart rolls on down the middle of the ribbon and parks. */
  private coastAfterFinish(r: KartRacer, dt: number): void {
    r.speed *= Math.exp(-dt * 1.3);
    if (r.speed < 6) {
      r.speed = 0;
      r.steerNow = 0;
      return;
    }
    const at = this.locate(r);
    const lat = at.lat * Math.exp(-dt * 2);
    r.s = wrapTrackS(at.s + r.speed * dt);
    r.idx = trackIndexAt(r.s);
    const next = trackPointAt(r.s, lat);
    const heading = Math.atan2(next.ty, next.tx);
    r.steerNow = clamp(wrapAngle(heading - r.heading) / Math.max(0.001, YAW_RATE * dt), -1, 1);
    r.heading = heading;
    r.x = next.x;
    r.y = next.y;
  }

  private lapOf(r: KartRacer): number {
    return clamp(Math.floor(Math.max(0, r.dist) / KART_TRACK_LENGTH) + 1, 1, KART_LAPS);
  }

  /** 0..1 of the whole race. */
  private progressOf(r: KartRacer): number {
    return clamp(r.dist / RACE_LENGTH, 0, 1);
  }

  /** Finishers in finishing order, then everyone else by distance raced. */
  private ranking(): KartRacer[] {
    return this.players
      .map((p, idx) => ({ r: this.racers[p.id], idx }))
      .sort((a, b) => {
        const af = a.r.finishedRank;
        const bf = b.r.finishedRank;
        if (af !== null || bf !== null) {
          if (af !== null && bf !== null) return af - bf;
          return af !== null ? -1 : 1;
        }
        return b.r.dist - a.r.dist || a.idx - b.idx;
      })
      .map((e) => e.r);
  }

  private updatePositions(): void {
    this.ranking().forEach((r, i) => {
      r.position = i + 1;
    });
  }

  protected onFinish(): void {
    // Karts still out on the track are placed by how far they got. Their score stays below every
    // finisher's, strictly follows their position, and is never zero: even a race cut short after
    // a few seconds gives a clear order.
    const order = this.ranking();
    const n = order.length;
    order.forEach((r, i) => {
      r.position = i + 1;
      if (r.finishedRank !== null) return;
      const points = 10 + (n - 1 - i) * 8 + Math.round(LIVE_PROGRESS_POINTS * this.progressOf(r));
      this.setScore(r.playerId, points);
      this.playerStatus[r.playerId] = `${ordinal(r.position)} · ${Math.round(this.progressOf(r) * 100)}% of the race`;
    });
  }

  protected onBotStep(botId: string, dt: number, pulse: boolean): void {
    const r = this.racers[botId];
    if (!r || r.finishedRank !== null || r.fallTimer > 0) return;

    // Aim at a point a little way down the road, on this bot's own slightly wandering line.
    const look = 50 + r.speed * 0.22;
    const ahead = trackPointAt(r.s + look);
    const wander = Math.sin(this.elapsed * r.botWobbleRate + r.botPhase) * r.botWobble;
    const lateral = clamp(wander, -(ahead.hw - 24), ahead.hw - 24);
    const aim = trackPointAt(r.s + look, lateral);
    const want = Math.atan2(aim.y - r.y, aim.x - r.x);
    let steer = clamp(wrapAngle(want - r.heading) * 3.2, -1, 1);

    // Every so often a bot is late turning in and runs wide (sometimes right off the edge).
    const bend = Math.abs(KART_TRACK_SAMPLES[trackIndexAt(r.s + look)].k);
    if (r.botSlipTimer > 0) {
      r.botSlipTimer -= dt;
      steer *= 0.1;
    } else {
      r.botSlipIn -= dt;
      if (r.botSlipIn <= 0) {
        if (bend > 1 / 260) {
          r.botSlipTimer = randRange(0.55, 0.95);
          r.botSlipIn = randRange(8, 20);
        } else {
          r.botSlipIn = 0.4;
        }
      }
    }
    r.steer = steer;

    // Turbo when the road ahead is fairly straight, and not every time it could.
    if (pulse && r.turboEnergy >= TURBO_COST && r.turboTimer <= 0 && Math.random() < 0.22) {
      let straight = true;
      for (let d = 0; d <= 280; d += 40) {
        if (Math.abs(KART_TRACK_SAMPLES[trackIndexAt(r.s + d)].k) > 1 / 240) {
          straight = false;
          break;
        }
      }
      if (straight) this.tryTurbo(r);
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const r = this.racers[playerId];
    const points = `${this.scores[playerId] ?? 0} pts`;
    if (!r) return points;
    if (r.finishedRank !== null) return `${points} · ${KART_LAPS} laps in ${r.finishTime.toFixed(1)}s`;
    return `${points} · Lap ${this.lapOf(r)}/${KART_LAPS} · ${Math.round(this.progressOf(r) * 100)}%`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      laps: KART_LAPS,
      trackLength: Math.round(KART_TRACK_LENGTH),
      // Published so the phone and the TV use the simulation's own numbers.
      turboCost: TURBO_COST,
      kartRadius: KART_RADIUS,
      shardRadius: SHARD_PICKUP_RADIUS,
      fallSeconds: FALL_SECONDS,
      // One character per star shard: '1' = there to collect.
      shards: this.shardTimers.map((t) => (t > 0 ? '0' : '1')).join(''),
      racers: this.players.map((p) => {
        const r = this.racers[p.id];
        const falling = r.fallTimer > 0;
        const out: Record<string, unknown> = {
          playerId: p.id,
          name: p.name,
          color: p.color,
          x: rounded(r.x, 1),
          y: rounded(r.y, 1),
          a: rounded(r.heading, 3),
          // Live steering (-1..1): the TV turns the front wheels and leans the kart with it.
          st: rounded(r.steerNow, 2),
          v: Math.round(r.speed),
          lap: this.lapOf(r),
          pos: r.position,
          pct: Math.round(this.progressOf(r) * 100),
          turboEnergy: Math.round(r.turboEnergy),
          turbo: r.turboTimer > 0,
          pad: r.padTimer > 0,
          finishedRank: r.finishedRank,
        };
        if (falling) {
          // 0 → 1 over the fall, plus where the balloon is taking the kart.
          const back = trackPointAt(r.respawnS, 0);
          out.fall = rounded(clamp(1 - r.fallTimer / FALL_SECONDS, 0, 1), 2);
          out.rx = rounded(back.x, 1);
          out.ry = rounded(back.y, 1);
          out.ra = rounded(Math.atan2(back.ty, back.tx), 3);
        }
        return out;
      }),
    };
  }
}
