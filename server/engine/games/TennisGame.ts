import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, pickRandom, randRange, safeNumber } from '../BaseGame.js';

interface CourtPlayer {
  playerId: string;
  side: 0 | 1; // 0 = near (bottom), 1 = far (top)
  role: 'baseline' | 'net' | 'bench';
  onCourt: boolean;
  homeX: number;
  x: number; // 0.12..0.88 dynamic court position
  y: number; // near: 0.84 (baseline) or 0.64 (net); far: 0.16 (baseline) or 0.36 (net)
  swingAnim: number;
  /** Seconds until this player may swing again (short after a clean hit, longer after a whiff). */
  swingLock: number;
  lastStroke: 'forehand' | 'backhand' | 'lob';
  smashes: number;
  returns: number;
  lastCallout: string;
  calloutTimer: number;
}

type ShotType = 'flat' | 'smash' | 'topspin' | 'slice' | 'lob' | 'power_serve';
type ServePhase = 'toss_wait' | 'tossed' | 'rally';

/** Recovery after a swing that connected (same 0.2 s as before). */
const HIT_RECOVERY_SEC = 0.2;
/**
 * Recovery after a swing that hit nothing. Long enough that waving the phone non-stop only gets a real
 * swing in every half second or so (and so misses fast balls), short enough that one honest early
 * swing can still be followed by a second attempt inside the generous hit window.
 */
const WHIFF_LOCKOUT_SEC = 0.5;
const FLAIL_EXTEND_SEC = 0.15;
const MAX_SWING_LOCK_SEC = 0.9;
const FLAIL_WARN_SEC = 0.6;
/** Duration of the upward Wii Sports serve toss arc before auto-serving if un-struck. */
const TOSS_DURATION_SEC = 0.82;

/** Per-step probability for a bot action tuned as `per50ms` on the old 20 Hz loop, for any tick length. */
function botChance(per50ms: number, dt: number): boolean {
  return Math.random() < 1 - Math.pow(1 - per50ms, dt / 0.05);
}

export class TennisGame extends BaseGame {
  private courtPlayers: Record<string, CourtPlayer> = {};
  private sideLists: [string[], string[]] = [[], []];
  private activeSideLists: [string[], string[]] = [[], []];
  private rotationOffset: [number, number] = [0, 0];
  private teamScores: [number, number] = [0, 0];
  private cheerTimer = 0;
  private cheerText = '';

  private ball = {
    x: 0.5,
    y: 0.5,
    z: 0.2,
    startX: 0.5,
    startY: 0.82,
    targetX: 0.5,
    targetY: 0.18,
    progress: 0, // 0..1.15 flight
    flightDuration: 1.35,
    targetPlayerId: '',
    lastHitterId: '',
    serverId: '',
    servePhase: 'toss_wait' as ServePhase,
    tossProgress: 0,
    bounced: false,
    bounceX: 0.5,
    bounceY: 0.5,
    isSmash: false,
    isLob: false,
    spin: 0, // -1 slice .. +1 topspin
    shotType: 'flat' as ShotType,
    speedMph: 76,
    rally: 0,
    servePause: 0.95,
  };

  protected onInit(): void {
    this.hudMessage = 'WII TENNIS! Flick to Toss & Serve · Early = Cross · Center = Smash · Late = Line!';
    const s0: string[] = [];
    const s1: string[] = [];

    this.players.forEach((p, idx) => {
      if (idx % 2 === 0) s0.push(p.id);
      else s1.push(p.id);
    });
    this.sideLists = [s0, s1];

    for (const pid of s0) this.createCourtPlayer(pid, 0);
    for (const pid of s1) this.createCourtPlayer(pid, 1);

    this.assignCourtPositions();
    this.startServe(0);
  }

  private createCourtPlayer(pid: string, side: 0 | 1): void {
    this.courtPlayers[pid] = {
      playerId: pid,
      side,
      role: 'baseline',
      onCourt: true,
      homeX: 0.5,
      x: 0.5,
      y: side === 0 ? 0.84 : 0.16,
      swingAnim: 0,
      swingLock: 0,
      lastStroke: 'forehand',
      smashes: 0,
      returns: 0,
      lastCallout: '',
      calloutTimer: 0,
    };
  }

  /**
   * Classic Wii Sports Tennis court layout:
   * - 1 per side -> Singles (centered on baseline)
   * - 2+ per side -> Doubles (at most 2 active on court: 1 Baseline + 1 Net Volleyer; any extra wait on
   *   bench and rotate in cleanly on the next point so the court is never crowded!).
   */
  private assignCourtPositions(): void {
    for (const side of [0, 1] as const) {
      const roster = this.sideLists[side];
      const maxActive = Math.min(2, roster.length);
      const active: string[] = [];
      for (let i = 0; i < maxActive; i++) {
        active.push(roster[(this.rotationOffset[side] + i) % roster.length]);
      }
      this.activeSideLists[side] = active;

      for (const pid of roster) {
        const cp = this.courtPlayers[pid];
        const idx = active.indexOf(pid);
        if (idx < 0) {
          cp.onCourt = false;
          cp.role = 'bench';
          cp.homeX = 0.06;
          cp.x = 0.06;
          cp.y = side === 0 ? 0.86 : 0.14;
        } else if (active.length === 1) {
          cp.onCourt = true;
          cp.role = 'baseline';
          cp.homeX = 0.5;
          cp.x = 0.5;
          cp.y = side === 0 ? 0.84 : 0.16;
        } else {
          cp.onCourt = true;
          // idx 0 = Baseline (back court), idx 1 = Net Player (front court, classic Wii Sports Doubles!)
          const isNet = idx === 1;
          cp.role = isNet ? 'net' : 'baseline';
          cp.homeX = isNet ? (side === 0 ? 0.64 : 0.36) : side === 0 ? 0.36 : 0.64;
          cp.x = cp.homeX;
          cp.y = isNet ? (side === 0 ? 0.65 : 0.35) : side === 0 ? 0.85 : 0.15;
        }
      }
    }
  }

  private rotateBenchIfNeeded(): void {
    for (const side of [0, 1] as const) {
      if (this.sideLists[side].length > 2) {
        this.rotationOffset[side] = (this.rotationOffset[side] + 1) % this.sideLists[side].length;
      }
    }
    this.assignCourtPositions();
  }

  private startServe(fromSide: 0 | 1): void {
    const activeFrom = this.activeSideLists[fromSide];
    const targetSide: 0 | 1 = fromSide === 0 ? 1 : 0;
    const activeTarget = this.activeSideLists[targetSide];

    // Baseline player serves (index 0)
    const server = activeFrom[0] ?? pickRandom(this.sideLists[fromSide]);
    const receiver = activeTarget[0] ?? pickRandom(this.sideLists[targetSide]);
    const sp = this.courtPlayers[server];
    const rp = this.courtPlayers[receiver];

    const serveTargetX = clamp(rp.homeX + randRange(-0.14, 0.14), 0.22, 0.78);
    const serverProfile = this.playerMap.get(server);
    const waitSec = serverProfile?.isBot ? 0.45 : 0.7;

    this.ball = {
      x: sp.x,
      y: sp.y,
      z: 0.12,
      startX: sp.x,
      startY: sp.y,
      targetX: serveTargetX,
      targetY: rp.y,
      progress: 0,
      flightDuration: 1.42,
      targetPlayerId: receiver,
      lastHitterId: server,
      serverId: server,
      servePhase: 'toss_wait',
      tossProgress: 0,
      bounced: false,
      bounceX: sp.x + (serveTargetX - sp.x) * 0.74,
      bounceY: sp.y + (rp.y - sp.y) * 0.74,
      isSmash: false,
      isLob: false,
      spin: 0,
      shotType: 'flat',
      speedMph: 74,
      rally: 1,
      servePause: waitSec,
    };
    this.updateStatuses();
  }

  private launchServe(powerServe: boolean, dir = 0): void {
    const sp = this.courtPlayers[this.ball.serverId];
    const oppSide: 0 | 1 = sp && sp.side === 0 ? 1 : 0;
    const opps = this.activeSideLists[oppSide];
    const targetX = clamp(0.5 + dir * 0.32 + randRange(-0.08, 0.08), 0.18, 0.82);

    // Aim to the baseline receiver on the opposite side
    const receiverId = opps[0] ?? this.ball.targetPlayerId;
    const rp = this.courtPlayers[receiverId];

    this.ball.servePhase = 'rally';
    this.ball.servePause = 0;
    this.ball.tossProgress = 0;
    this.ball.progress = 0;
    this.ball.startX = sp ? sp.x : 0.5;
    this.ball.startY = sp ? sp.y : 0.84;
    this.ball.x = this.ball.startX;
    this.ball.y = this.ball.startY;
    this.ball.targetX = targetX;
    this.ball.targetY = rp ? rp.y : oppSide === 0 ? 0.84 : 0.16;
    this.ball.targetPlayerId = receiverId;
    this.ball.bounced = false;
    this.ball.bounceX = this.ball.startX + (this.ball.targetX - this.ball.startX) * 0.74;
    this.ball.bounceY = this.ball.startY + (this.ball.targetY - this.ball.startY) * 0.74;
    this.ball.isSmash = powerServe;
    this.ball.isLob = false;
    this.ball.shotType = powerServe ? 'power_serve' : 'flat';
    this.ball.speedMph = powerServe ? Math.round(randRange(112, 124)) : Math.round(randRange(74, 86));
    this.ball.flightDuration = powerServe ? 0.96 : 1.42;

    if (sp) {
      sp.swingAnim = 0.36;
      const sx = clamp(0.5 + (sp.x - 0.5) * (0.48 + sp.y * 0.36), 0.14, 0.86);
      const sy = clamp(0.24 + sp.y * 0.62, 0.22, 0.88);
      if (powerServe) {
        sp.smashes += 1;
        sp.lastCallout = `ROCKET SERVE! ${this.ball.speedMph}MPH`;
        sp.calloutTimer = 1.1;
        this.addScore(sp.playerId, 15);
        this.emitSound('smash');
        this.emitImpact({
          playerId: sp.playerId,
          power: 0.94,
          x: sx,
          y: sy,
          kind: 'tennis_smash',
          freezeMs: 88,
          shakePx: 26,
          label: `ROCKET SERVE! ${this.ball.speedMph} MPH`,
        });
        const name = this.playerMap.get(sp.playerId)?.name ?? 'Server';
        this.hudMessage = `${name} BLASTS A ${this.ball.speedMph} MPH ROCKET SERVE!!`;
      } else {
        this.emitSound('hit');
        this.emitImpact({
          playerId: sp.playerId,
          power: 0.36,
          x: sx,
          y: sy,
          kind: 'tennis_hit',
          freezeMs: 20,
          shakePx: 6,
        });
      }
    }
    this.updateStatuses();
  }

  private updateStatuses(): void {
    const serverName = this.playerMap.get(this.ball.serverId)?.name ?? 'Server';
    for (const p of this.players) {
      const cp = this.courtPlayers[p.id];
      if (!cp.onCourt) {
        this.playerStatus[p.id] = `Next Up on Court · Team ${cp.side === 0 ? 'A' : 'B'}`;
      } else if (this.ball.servePhase !== 'rally') {
        if (p.id === this.ball.serverId) {
          this.playerStatus[p.id] =
            this.ball.servePhase === 'toss_wait' ? 'YOUR SERVE! Swing up to TOSS!' : 'SWING AT PEAK FOR ROCKET SERVE!';
        } else {
          this.playerStatus[p.id] = `Team ${cp.side === 0 ? 'A' : 'B'} · ${serverName} serving…`;
        }
      } else if (p.id === this.ball.targetPlayerId) {
        const zone = this.ball.targetX < 0.38 ? 'LEFT' : this.ball.targetX > 0.62 ? 'RIGHT' : 'CENTER';
        this.playerStatus[p.id] = `INCOMING ${zone}! SWING!`;
      } else {
        this.playerStatus[p.id] = `Team ${cp.side === 0 ? 'A' : 'B'} · Rally ${this.ball.rally}`;
      }
    }
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const cp = this.courtPlayers[playerId];
    if (!cp) return;

    if (packet.type === 'cheer') {
      const fanName = this.playerMap.get(playerId)?.name ?? 'Fan';
      this.cheerTimer = 1.15;
      this.cheerText = `${fanName} cheers!`;
      this.emitSound('cheer');
      return;
    }

    if (packet.type !== 'swing' && packet.type !== 'action') return;
    if (!cp.onCourt) return;

    if (cp.swingLock > 0) {
      cp.swingAnim = Math.max(cp.swingAnim, 0.16);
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

    // If a test or timer already cleared servePause during toss_wait, the rally is live!
    if (this.ball.servePhase === 'toss_wait' && this.ball.servePause <= 0) {
      this.ball.servePhase = 'rally';
    }

    // AUTHENTIC WII SPORTS SERVE TOSS & ROCKET SERVE!
    if (this.ball.servePhase !== 'rally') {
      if (playerId === this.ball.serverId) {
        if (this.ball.servePhase === 'toss_wait') {
          this.ball.servePhase = 'tossed';
          this.ball.tossProgress = 0;
          this.ball.servePause = TOSS_DURATION_SEC;
          cp.swingLock = 0.24;
          cp.swingAnim = 0.2;
          cp.lastCallout = 'TOSS!';
          cp.calloutTimer = 0.55;
          this.emitSound('whoosh', 1.2);
          this.updateStatuses();
          return;
        }
        if (this.ball.servePhase === 'tossed') {
          const isRocketPeak = this.ball.tossProgress >= 0.34 && this.ball.tossProgress <= 0.7 && rawPower >= 0.65;
          cp.swingLock = HIT_RECOVERY_SEC;
          this.launchServe(isRocketPeak, rawDir);
          return;
        }
      }
      // Non-server swinging during serve pause still shows their racket waggle
      cp.swingAnim = 0.28;
      cp.lastStroke = stroke;
      return;
    }

    cp.swingAnim = 0.36;
    // Assume a whiff; a clean hit below shortens this to the normal recovery.
    cp.swingLock = WHIFF_LOCKOUT_SEC;
    cp.lastStroke = stroke;
    this.emitSound('whoosh');

    if (this.ball.servePause > 0) return;
    if (this.ball.targetPlayerId !== playerId) return;

    // Wii Sports Tennis timing window (0.44..1.14) — early pulls cross, center smashes, late pushes line!
    const seenProgress = this.ball.progress - this.lagFor(playerId) / this.ball.flightDuration;
    const timingDelta = seenProgress - 0.86; // negative = early, 0 = sweet spot, positive = late
    const timingErr = Math.abs(timingDelta);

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
    const timingAim = clamp(timingDelta * (stroke === 'backhand' ? -1.45 : 1.45), -0.65, 0.65);
    const combinedAim = clamp(rawDir * 0.78 + timingAim * 0.48, -1, 1);
    const targetX = clamp(0.5 + combinedAim * 0.38, 0.13, 0.87);

    const shotType: ShotType = lob
      ? 'lob'
      : isPerfect
      ? 'smash'
      : rawSpin >= 0.28
      ? 'topspin'
      : rawSpin <= -0.28
      ? 'slice'
      : 'flat';

    // Pick opponent on the opposite side (in Doubles, lobs fly over the net player to the baseline player!)
    const oppSide: 0 | 1 = cp.side === 0 ? 1 : 0;
    const opps = this.activeSideLists[oppSide];
    let bestOpp = opps[0];
    if (opps.length > 1) {
      if (lob) {
        bestOpp = opps[0]; // baseline player chases the lob
      } else {
        let bestDist = 999;
        for (const oid of opps) {
          const d = Math.abs(this.courtPlayers[oid].x - targetX);
          if (d < bestDist) {
            bestDist = d;
            bestOpp = oid;
          }
        }
      }
    }
    const targetP = this.courtPlayers[bestOpp];
    const bestDist = Math.abs(targetP.x - targetX);

    const cornerBonus = bestDist > 0.24 ? 15 : 0;
    const points =
      (isPerfect ? 35 + this.ball.rally * 3 : isGood ? 22 + this.ball.rally * 2 : 12) + cornerBonus;
    this.addScore(playerId, points);
    cp.returns += 1;
    cp.swingLock = HIT_RECOVERY_SEC;

    const speedMph = Math.round(
      lob
        ? 54 + rawPower * 22
        : isPerfect
        ? 98 + rawPower * 22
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
    const timingQuality = clamp(1 - timingErr / 0.36, 0, 1);
    const hitPower = clamp(rawPower * 0.65 + timingQuality * 0.4, 0.22, 1.0);
    const sx = clamp(0.5 + (cp.x - 0.5) * (0.48 + cp.y * 0.36), 0.14, 0.86);
    const sy = clamp(0.24 + cp.y * 0.62, 0.22, 0.88);
    if (isPerfect) {
      cp.smashes += 1;
      cp.lastCallout = `SMASH ${placeWord}! ${speedMph}MPH`;
      this.emitSound('smash');
      this.emitImpact({
        playerId,
        power: clamp(0.84 + rawPower * 0.16, 0.84, 1.0),
        x: sx,
        y: sy,
        kind: 'tennis_smash',
        freezeMs: Math.round(72 + rawPower * 34),
        shakePx: Math.round(18 + rawPower * 12),
        label: `SMASH! ${speedMph} MPH`,
      });
    } else if (lob) {
      cp.lastCallout = `HIGH LOB ${placeWord}!`;
      this.emitSound('hit', 1.18);
      this.emitImpact({
        playerId,
        power: clamp(0.24 + rawPower * 0.22, 0.24, 0.46),
        x: sx,
        y: sy,
        kind: 'tennis_hit',
        freezeMs: 18,
        shakePx: Math.round(4 + rawPower * 5),
        label: 'HIGH LOB!',
      });
    } else if (shotType === 'topspin') {
      cp.lastCallout = `TOPSPIN ${placeWord}!`;
      this.emitSound('hit', 1.1);
      this.emitImpact({
        playerId,
        power: clamp(hitPower * 0.8, 0.3, 0.8),
        x: sx,
        y: sy,
        kind: 'tennis_hit',
        freezeMs: Math.round(26 + hitPower * 34),
        shakePx: Math.round(7 + hitPower * 12),
        label: `TOPSPIN ${speedMph} MPH`,
      });
    } else if (shotType === 'slice') {
      cp.lastCallout = `SLICE ${placeWord}!`;
      this.emitSound('hit', 0.92);
      this.emitImpact({
        playerId,
        power: clamp(hitPower * 0.66, 0.25, 0.68),
        x: sx,
        y: sy,
        kind: 'tennis_hit',
        freezeMs: Math.round(22 + hitPower * 24),
        shakePx: Math.round(5 + hitPower * 10),
        label: `SLICE ${speedMph} MPH`,
      });
    } else {
      cp.lastCallout = `${stroke.toUpperCase()} ${placeWord}!`;
      this.emitSound('hit');
      this.emitImpact({
        playerId,
        power: clamp(hitPower * 0.76, 0.28, 0.76),
        x: sx,
        y: sy,
        kind: 'tennis_hit',
        freezeMs: Math.round(24 + hitPower * 30),
        shakePx: Math.round(6 + hitPower * 11),
        label: `${speedMph} MPH`,
      });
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
      serverId: this.ball.serverId,
      servePhase: 'rally',
      tossProgress: 0,
      bounced: false,
      bounceX: cp.x + (targetX - cp.x) * 0.74,
      bounceY: cp.y + (targetP.y - cp.y) * 0.74,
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
    if (this.cheerTimer > 0) {
      this.cheerTimer = Math.max(0, this.cheerTimer - dt);
      if (this.cheerTimer === 0) this.cheerText = '';
    }

    for (const cp of Object.values(this.courtPlayers)) {
      if (cp.swingAnim > 0) cp.swingAnim = Math.max(0, cp.swingAnim - dt);
      if (cp.swingLock > 0) cp.swingLock = Math.max(0, cp.swingLock - dt);
      if (cp.calloutTimer > 0) {
        cp.calloutTimer = Math.max(0, cp.calloutTimer - dt);
        if (cp.calloutTimer === 0) cp.lastCallout = '';
      }
      if (!cp.onCourt) continue;

      // Authentic Wii Tennis automatic athletic footwork!
      const goalX =
        this.ball.servePhase === 'rally' && cp.playerId === this.ball.targetPlayerId ? this.ball.targetX : cp.homeX;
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

    // Serve phases: waiting for toss or ball tossed in the air!
    if (this.ball.servePhase === 'toss_wait') {
      // If external state cleared servePause directly, jump straight into live rally!
      if (this.ball.servePause <= 0) {
        this.ball.servePhase = 'rally';
      } else {
        const sp = this.courtPlayers[this.ball.serverId];
        if (sp) {
          this.ball.x = sp.x;
          this.ball.y = sp.y;
          this.ball.z = 0.08 + Math.abs(Math.sin(this.elapsed * 7)) * 0.08;
        }
        this.ball.servePause = Math.max(0, this.ball.servePause - dt);
        if (this.ball.servePause <= 0) {
          // Auto-launch serve smoothly so the rally keeps flowing
          this.launchServe(false, randRange(-0.35, 0.35));
        }
        return;
      }
    }

    if (this.ball.servePhase === 'tossed') {
      const sp = this.courtPlayers[this.ball.serverId];
      this.ball.tossProgress = clamp(this.ball.tossProgress + dt / TOSS_DURATION_SEC, 0, 1);
      this.ball.servePause = Math.max(0, (1 - this.ball.tossProgress) * TOSS_DURATION_SEC);
      if (sp) {
        this.ball.x = sp.x;
        this.ball.y = sp.y;
        this.ball.z = 0.12 + Math.sin(this.ball.tossProgress * Math.PI) * 0.58;
      }
      if (this.ball.tossProgress >= 0.96) {
        this.launchServe(false, randRange(-0.25, 0.25));
      }
      return;
    }

    if (this.ball.servePause > 0) {
      this.ball.servePause = Math.max(0, this.ball.servePause - dt);
      return;
    }

    this.ball.progress += dt / this.ball.flightDuration;
    const t = clamp(this.ball.progress, 0, 1.15);
    const linX = this.ball.startX + (this.ball.targetX - this.ball.startX) * Math.min(1.12, t);
    const curveOffset = Math.sin(Math.min(1, t) * Math.PI) * this.ball.spin * 0.085;
    this.ball.x = clamp(linX + curveOffset, 0.08, 0.92);
    this.ball.y = this.ball.startY + (this.ball.targetY - this.ball.startY) * Math.min(1.12, t);

    // Track bounce point clearly on court!
    if (!this.ball.bounced && t >= 0.74) {
      this.ball.bounced = true;
      this.ball.bounceX = this.ball.x;
      this.ball.bounceY = this.ball.y;
    }

    const peakZ = this.ball.isLob ? 0.72 : this.ball.isSmash ? 0.22 : this.ball.shotType === 'topspin' ? 0.34 : 0.42;
    this.ball.z = Math.max(
      0,
      t < 0.74
        ? Math.sin((t / 0.74) * Math.PI) * peakZ
        : Math.sin(((t - 0.74) / 0.36) * Math.PI) * (this.ball.shotType === 'topspin' ? 0.22 : 0.15)
    );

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
      this.rotateBenchIfNeeded();
      this.startServe(nextServeSide);
    }
  }

  protected onBotStep(botId: string, dt: number, _pulse: boolean): void {
    const cp = this.courtPlayers[botId];
    if (!cp || !cp.onCourt) return;
    if (this.ball.servePhase !== 'rally') {
      // Bot performs clean toss & strike when serving
      if (this.ball.serverId === botId && this.ball.servePhase === 'tossed' && this.ball.tossProgress >= 0.45) {
        this.handleInput(botId, { type: 'swing', dir: randRange(-0.5, 0.5), power: randRange(0.6, 0.92) });
      }
      return;
    }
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
      cheerText: this.cheerText,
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
        serverId: this.ball.serverId,
        servePhase: this.ball.servePhase,
        tossProgress: Number(this.ball.tossProgress.toFixed(3)),
        bounced: this.ball.bounced,
        bounceX: Number(this.ball.bounceX.toFixed(3)),
        bounceY: Number(this.ball.bounceY.toFixed(3)),
        isSmash: this.ball.isSmash,
        isLob: this.ball.isLob,
        spin: Number(this.ball.spin.toFixed(2)),
        shotType: this.ball.shotType,
        speedMph: this.ball.speedMph,
        rally: this.ball.rally,
        inWindow: this.ball.servePhase === 'rally' && this.ball.servePause <= 0 && this.ball.progress >= 0.44 && this.ball.progress <= 1.1,
        sweetSpot: this.ball.servePhase === 'rally' && this.ball.servePause <= 0 && this.ball.progress >= 0.74 && this.ball.progress <= 0.98,
      },
      players: this.players.map((p) => {
        const cp = this.courtPlayers[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          side: cp.side,
          role: cp.role,
          onCourt: cp.onCourt,
          x: Number(cp.x.toFixed(3)),
          y: Number(cp.y.toFixed(3)),
          swingAnim: Number(cp.swingAnim.toFixed(2)),
          swingLock: Number(cp.swingLock.toFixed(2)),
          lastStroke: cp.lastStroke,
          lastCallout: cp.lastCallout,
          isTarget: this.ball.servePhase === 'rally' && this.ball.targetPlayerId === p.id,
          isServer: this.ball.servePhase !== 'rally' && this.ball.serverId === p.id,
        };
      }),
    };
  }
}
