import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, pickRandom, randRange, safeNumber } from '../BaseGame.js';

interface CourtPlayer {
  playerId: string;
  side: 0 | 1; // 0 = near (bottom), 1 = far (top)
  homeX: number;
  x: number; // 0.12..0.88 dynamic court position!
  y: number; // 0.82 or 0.18
  swingAnim: number;
  /** Seconds until this player may swing again (short after a clean hit, longer after a whiff). */
  swingLock: number;
  lastStroke: 'forehand' | 'backhand' | 'lob';
  smashes: number;
  returns: number;
  lastCallout: string;
  calloutTimer: number;
}

type ShotType = 'flat' | 'smash' | 'topspin' | 'slice' | 'lob';

/** Recovery after a swing that connected (same 0.2 s as before). */
const HIT_RECOVERY_SEC = 0.2;
/**
 * Recovery after a swing that hit nothing. Long enough that waving the phone non-stop only gets a real
 * swing in every half second or so (and so misses fast balls), short enough that one honest early
 * swing can still be followed by a second attempt inside the generous hit window.
 */
const WHIFF_LOCKOUT_SEC = 0.5;
/**
 * Swinging again while still recovering is flailing: each such swing adds a little to the recovery
 * (capped). A single impatient extra swing barely matters; non-stop shaking keeps the racket tied up,
 * so it cannot cover the whole (deliberately generous) hit window the way one timed swing does.
 */
const FLAIL_EXTEND_SEC = 0.15;
const MAX_SWING_LOCK_SEC = 0.9;
/** Recovery this long can only come from repeated flailing: time to tell the player why nothing connects. */
const FLAIL_WARN_SEC = 0.6;

/** Per-step probability for a bot action tuned as `per50ms` on the old 20 Hz loop, for any tick length. */
function botChance(per50ms: number, dt: number): boolean {
  return Math.random() < 1 - Math.pow(1 - per50ms, dt / 0.05);
}

export class TennisGame extends BaseGame {
  private courtPlayers: Record<string, CourtPlayer> = {};
  private sideLists: [string[], string[]] = [[], []];
  private teamScores: [number, number] = [0, 0];

  private ball = {
    x: 0.5,
    y: 0.5,
    z: 0.2,
    startX: 0.5,
    startY: 0.8,
    targetX: 0.5,
    targetY: 0.2,
    progress: 0, // 0..1.15 flight
    flightDuration: 1.35,
    targetPlayerId: '',
    lastHitterId: '',
    isSmash: false,
    isLob: false,
    spin: 0, // -1 slice .. +1 topspin
    shotType: 'flat' as ShotType,
    speedMph: 76,
    rally: 0,
    servePause: 0.6,
  };

  protected onInit(): void {
    this.hudMessage = 'Swing EARLY = Cross-Court · CENTER = Smash · LATE = Down the Line!';
    const s0: string[] = [];
    const s1: string[] = [];

    this.players.forEach((p, idx) => {
      if (idx % 2 === 0) s0.push(p.id);
      else s1.push(p.id);
    });
    this.sideLists = [s0, s1];

    const placeSide = (ids: string[], side: 0 | 1) => {
      ids.forEach((pid, i) => {
        const homeX = ids.length === 1 ? 0.5 : 0.22 + (i / (ids.length - 1)) * 0.56;
        const y = side === 0 ? 0.82 - (i % 2) * 0.05 : 0.18 + (i % 2) * 0.05;
        this.courtPlayers[pid] = {
          playerId: pid,
          side,
          homeX,
          x: homeX,
          y,
          swingAnim: 0,
          swingLock: 0,
          lastStroke: 'forehand',
          smashes: 0,
          returns: 0,
          lastCallout: '',
          calloutTimer: 0,
        };
      });
    };

    placeSide(s0, 0);
    placeSide(s1, 1);
    this.startServe(0);
  }

  private startServe(fromSide: 0 | 1): void {
    const server = pickRandom(this.sideLists[fromSide]);
    const targetSide: 0 | 1 = fromSide === 0 ? 1 : 0;
    const receiver = pickRandom(this.sideLists[targetSide]);
    const sp = this.courtPlayers[server];
    const rp = this.courtPlayers[receiver];

    // Gentle centered serve so every rally opens cleanly
    const serveTargetX = clamp(rp.homeX + randRange(-0.12, 0.12), 0.22, 0.78);

    this.ball = {
      x: sp.x,
      y: sp.y,
      z: 0.15,
      startX: sp.x,
      startY: sp.y,
      targetX: serveTargetX,
      targetY: rp.y,
      progress: 0,
      flightDuration: 1.42,
      targetPlayerId: receiver,
      lastHitterId: server,
      isSmash: false,
      isLob: false,
      spin: 0,
      shotType: 'flat',
      speedMph: 72,
      rally: 1,
      servePause: 0.45,
    };
    this.updateStatuses();
  }

  private updateStatuses(): void {
    for (const p of this.players) {
      if (p.id === this.ball.targetPlayerId) {
        const zone = this.ball.targetX < 0.38 ? 'LEFT' : this.ball.targetX > 0.62 ? 'RIGHT' : 'CENTER';
        this.playerStatus[p.id] = `INCOMING ${zone}! SWING!`;
      } else {
        this.playerStatus[p.id] = `Team ${this.courtPlayers[p.id].side === 0 ? 'A' : 'B'} · Rally ${this.ball.rally}`;
      }
    }
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const cp = this.courtPlayers[playerId];
    if (!cp) return;
    if (packet.type !== 'swing' && packet.type !== 'action') return;
    if (cp.swingLock > 0) {
      cp.swingLock = Math.min(MAX_SWING_LOCK_SEC, cp.swingLock + FLAIL_EXTEND_SEC);
      if (cp.swingLock >= FLAIL_WARN_SEC) {
        cp.lastCallout = 'TOO WILD!';
        cp.calloutTimer = 0.75;
        this.playerStatus[playerId] = 'Too wild! ONE clean swing as the ball arrives';
      }
      return;
    }

    const rawDir = clamp(safeNumber(packet.dir, 0), -1, 1);
    const rawPower = clamp(safeNumber(packet.power, 0.74), 0.35, 1.0);
    const rawSpin = clamp(safeNumber(packet.spin, 0), -1, 1);
    const lob = Boolean(packet.lob);
    const stroke: 'forehand' | 'backhand' | 'lob' =
      lob || packet.stroke === 'lob'
        ? 'lob'
        : packet.stroke === 'backhand'
        ? 'backhand'
        : packet.stroke === 'forehand'
        ? 'forehand'
        : rawDir < -0.15
        ? 'backhand'
        : 'forehand';

    cp.swingAnim = 0.36;
    // Assume a whiff; a clean hit below shortens this to the normal recovery.
    cp.swingLock = WHIFF_LOCKOUT_SEC;
    cp.lastStroke = stroke;
    this.emitSound('whoosh');

    if (this.ball.servePause > 0) return;
    if (this.ball.targetPlayerId !== playerId) return;

    // Wii Sports Tennis timing window (0.44..1.14) — early pulls cross, center smashes, late pushes line!
    // Judged against the ball as this player saw it when they swung, not as it is now: the picture
    // takes time to reach their TV and the swing takes time to get back (see BaseGame.lagFor).
    const seenProgress = this.ball.progress - this.lagFor(playerId) / this.ball.flightDuration;
    const timingDelta = seenProgress - 0.86; // negative = early, 0 = sweet spot, positive = late
    const timingErr = Math.abs(timingDelta);

    // If defender was forced way out of position by a sharp corner winner, require slightly tighter reach!
    const reachGap = Math.abs(cp.x - this.ball.targetX);
    const maxWindow = reachGap > 0.2 ? 0.36 : 0.44;

    if (timingErr > maxWindow) {
      cp.lastCallout = timingDelta < 0 ? 'TOO EARLY!' : 'TOO LATE!';
      cp.calloutTimer = 0.75;
      this.emitSound('wrong');
      return;
    }

    const isPerfect = timingErr <= 0.12 && rawPower >= 0.68 && !lob;
    const isGood = timingErr <= 0.25;

    // AUTHENTIC WII SPORTS COURT PLACEMENT:
    // Blend physical gyro swing direction (rawDir) + Wii swing timing offset!
    // Early swing bends left on forehand / right on backhand; late swing pushes opposite corner!
    const timingAim = clamp(timingDelta * (stroke === 'backhand' ? -1.45 : 1.45), -0.65, 0.65);
    const combinedAim = clamp(rawDir * 0.78 + timingAim * 0.48, -1, 1);
    const targetX = clamp(0.5 + combinedAim * 0.38, 0.13, 0.87);

    // Determine shot type from physical wrist spin, lob lift, and smash power!
    const shotType: ShotType = lob
      ? 'lob'
      : isPerfect
      ? 'smash'
      : rawSpin >= 0.28
      ? 'topspin'
      : rawSpin <= -0.28
      ? 'slice'
      : 'flat';

    // Select closest opponent on the opposite side to sprint for the ball!
    const oppSide: 0 | 1 = cp.side === 0 ? 1 : 0;
    const opps = this.sideLists[oppSide];
    let bestOpp = opps[0];
    let bestDist = 999;
    for (const oid of opps) {
      const d = Math.abs(this.courtPlayers[oid].x - targetX);
      if (d < bestDist) {
        bestDist = d;
        bestOpp = oid;
      }
    }
    const targetP = this.courtPlayers[bestOpp];

    // Corner-angle bonus when you pull the opponent across the court!
    const cornerBonus = bestDist > 0.24 ? 15 : 0;
    const points =
      (isPerfect ? 35 + this.ball.rally * 3 : isGood ? 22 + this.ball.rally * 2 : 12) + cornerBonus;
    this.addScore(playerId, points);
    cp.returns += 1;
    cp.swingLock = HIT_RECOVERY_SEC;

    // Speed & flight duration faithfully reflect swing velocity & shot type!
    const speedMph = Math.round(
      lob
        ? 54 + rawPower * 22
        : isPerfect
        ? 98 + rawPower * 20
        : shotType === 'slice'
        ? 62 + rawPower * 26
        : 68 + rawPower * 36
    );
    const baseFlight = lob
      ? 1.52
      : shotType === 'slice'
      ? 1.28
      : isPerfect
      ? 0.86
      : 1.32 - rawPower * 0.34;
    const nextDur = clamp(baseFlight - this.ball.rally * 0.018, 0.74, 1.58);

    const placeWord = targetX < 0.36 ? 'LEFT' : targetX > 0.64 ? 'RIGHT' : 'CENTER';
    if (isPerfect) {
      cp.smashes += 1;
      cp.lastCallout = `SMASH ${placeWord}! ${speedMph}MPH`;
      this.emitSound('smash');
    } else if (lob) {
      cp.lastCallout = `HIGH LOB ${placeWord}!`;
      this.emitSound('hit', 1.18);
    } else if (shotType === 'topspin') {
      cp.lastCallout = `TOPSPIN ${placeWord}!`;
      this.emitSound('hit', 1.1);
    } else if (shotType === 'slice') {
      cp.lastCallout = `SLICE ${placeWord}!`;
      this.emitSound('hit', 0.92);
    } else {
      cp.lastCallout = `${stroke.toUpperCase()} ${placeWord}!`;
      this.emitSound('hit');
    }
    cp.calloutTimer = 1.05;

    this.ball = {
      x: cp.x,
      y: cp.y,
      z: 0.14,
      startX: cp.x,
      startY: cp.y,
      targetX,
      targetY: targetP.y,
      progress: 0,
      flightDuration: nextDur,
      targetPlayerId: bestOpp,
      lastHitterId: playerId,
      isSmash: isPerfect,
      isLob: lob,
      spin: rawSpin,
      shotType,
      speedMph,
      rally: this.ball.rally + 1,
      servePause: 0,
    };

    const hitterName = this.playerMap.get(playerId)?.name ?? 'Player';
    this.hudMessage = isPerfect
      ? `${hitterName} CRUSHES a ${speedMph} MPH ${placeWord} SMASH! (Rally ${this.ball.rally})`
      : `${hitterName} hits ${shotType.toUpperCase()} ${placeWord} · ${speedMph} MPH!`;
    this.updateStatuses();
  }

  protected onTick(dt: number): void {
    for (const cp of Object.values(this.courtPlayers)) {
      if (cp.swingAnim > 0) cp.swingAnim = Math.max(0, cp.swingAnim - dt);
      if (cp.swingLock > 0) cp.swingLock = Math.max(0, cp.swingLock - dt);
      if (cp.calloutTimer > 0) {
        cp.calloutTimer = Math.max(0, cp.calloutTimer - dt);
        if (cp.calloutTimer === 0) cp.lastCallout = '';
      }

      // Authentic Wii Tennis automatic athletic court footwork!
      // Targeted defender sprints toward ball.targetX; teammates recover smoothly to homeX!
      const goalX =
        this.ball.servePause <= 0 && cp.playerId === this.ball.targetPlayerId ? this.ball.targetX : cp.homeX;
      const dx = goalX - cp.x;
      const moveSpeed = cp.playerId === this.ball.targetPlayerId ? 0.58 : 0.28;
      const maxStep = moveSpeed * dt;
      if (Math.abs(dx) <= maxStep) {
        cp.x = goalX;
      } else {
        cp.x += Math.sign(dx) * maxStep;
      }
      cp.x = clamp(cp.x, 0.12, 0.88);
    }

    if (this.ball.servePause > 0) {
      this.ball.servePause = Math.max(0, this.ball.servePause - dt);
      return;
    }

    this.ball.progress += dt / this.ball.flightDuration;
    const t = clamp(this.ball.progress, 0, 1.15);
    const linX = this.ball.startX + (this.ball.targetX - this.ball.startX) * Math.min(1.12, t);
    // Lateral slice/topspin mid-air bend curve!
    const curveOffset = Math.sin(Math.min(1, t) * Math.PI) * this.ball.spin * 0.085;
    this.ball.x = clamp(linX + curveOffset, 0.08, 0.92);
    this.ball.y = this.ball.startY + (this.ball.targetY - this.ball.startY) * Math.min(1.12, t);

    // Distinct vertical arc per shot type (High Lob vs Low Blazing Smash vs Topspin Dip)
    const peakZ = this.ball.isLob ? 0.72 : this.ball.isSmash ? 0.22 : this.ball.shotType === 'topspin' ? 0.34 : 0.42;
    this.ball.z = Math.max(
      0,
      t < 0.74
        ? Math.sin((t / 0.74) * Math.PI) * peakZ
        : Math.sin(((t - 0.74) / 0.36) * Math.PI) * (this.ball.shotType === 'topspin' ? 0.22 : 0.15)
    );

    // The ball is lost once it is past the receiver. A swing made as it passed on their TV is still
    // on its way here, so the point waits for exactly that long before it is awarded.
    const lostAt = 1.12 + this.lagFor(this.ball.targetPlayerId) / this.ball.flightDuration;
    if (this.ball.progress >= lostAt) {
      const hitter = this.courtPlayers[this.ball.lastHitterId];
      const missed = this.courtPlayers[this.ball.targetPlayerId];
      if (hitter) {
        this.teamScores[hitter.side] += 1;
        this.addScore(hitter.playerId, 30);
        for (const tid of this.sideLists[hitter.side]) {
          if (tid !== hitter.playerId) this.addScore(tid, 10);
        }
        hitter.lastCallout = 'WINNER! +30';
        hitter.calloutTimer = 1.15;
      }
      if (missed) {
        missed.lastCallout = 'MISSED!';
        missed.calloutTimer = 0.9;
      }
      this.emitSound('cheer');
      const nextServeSide: 0 | 1 = hitter ? hitter.side : 0;
      this.startServe(nextServeSide);
    }
  }

  protected onBotStep(botId: string, dt: number, _pulse: boolean): void {
    if (this.ball.servePause > 0) return;
    if (this.ball.targetPlayerId !== botId) return;
    if (this.ball.progress >= 0.76 && this.ball.progress <= 0.96 && botChance(0.42, dt)) {
      const aimDir = randRange(-0.92, 0.92);
      this.handleInput(botId, {
        type: 'swing',
        dir: aimDir,
        power: randRange(0.55, 0.95),
        spin: randRange(-0.6, 0.6),
        stroke: aimDir < 0 ? 'backhand' : 'forehand',
        lob: Math.random() < 0.14,
      });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const cp = this.courtPlayers[playerId];
    if (!cp) return `${this.scores[playerId] ?? 0} pts`;
    return `${this.scores[playerId] ?? 0} pts · ${cp.returns} Returns · ${cp.smashes} Smashes`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      teamScores: [...this.teamScores],
      ball: {
        x: Number(this.ball.x.toFixed(3)),
        y: Number(this.ball.y.toFixed(3)),
        z: Number(Math.max(0, this.ball.z).toFixed(3)),
        startX: Number(this.ball.startX.toFixed(3)),
        startY: Number(this.ball.startY.toFixed(3)),
        targetX: Number(this.ball.targetX.toFixed(3)),
        targetY: Number(this.ball.targetY.toFixed(3)),
        progress: Number(this.ball.progress.toFixed(3)),
        targetPlayerId: this.ball.targetPlayerId,
        isSmash: this.ball.isSmash,
        isLob: this.ball.isLob,
        spin: Number(this.ball.spin.toFixed(2)),
        shotType: this.ball.shotType,
        speedMph: this.ball.speedMph,
        rally: this.ball.rally,
        inWindow: this.ball.servePause <= 0 && this.ball.progress >= 0.44 && this.ball.progress <= 1.1,
        sweetSpot: this.ball.servePause <= 0 && this.ball.progress >= 0.74 && this.ball.progress <= 0.98,
      },
      players: this.players.map((p) => {
        const cp = this.courtPlayers[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          side: cp.side,
          x: Number(cp.x.toFixed(3)),
          y: Number(cp.y.toFixed(3)),
          swingAnim: Number(cp.swingAnim.toFixed(2)),
          swingLock: Number(cp.swingLock.toFixed(2)),
          lastStroke: cp.lastStroke,
          lastCallout: cp.lastCallout,
          isTarget: this.ball.targetPlayerId === p.id,
        };
      }),
    };
  }
}
