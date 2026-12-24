import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, pickRandom, randRange, safeNumber } from '../BaseGame.js';

interface CourtPlayer {
  playerId: string;
  side: 0 | 1; // 0 = near (bottom), 1 = far (top)
  x: number; // 0.15..0.85
  y: number; // 0.80 or 0.20
  swingAnim: number;
  smashes: number;
  returns: number;
  lastCallout: string;
  calloutTimer: number;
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
    progress: 0, // 0..1 flight
    flightDuration: 1.35,
    targetPlayerId: '',
    lastHitterId: '',
    isSmash: false,
    rally: 0,
    servePause: 0.6,
  };

  protected onInit(): void {
    this.hudMessage = 'Watch your glowing ring — SWING when the ball arrives!';
    const s0: string[] = [];
    const s1: string[] = [];

    this.players.forEach((p, idx) => {
      if (idx % 2 === 0) s0.push(p.id);
      else s1.push(p.id);
    });
    this.sideLists = [s0, s1];

    const placeSide = (ids: string[], side: 0 | 1) => {
      ids.forEach((pid, i) => {
        const x = ids.length === 1 ? 0.5 : 0.2 + (i / (ids.length - 1)) * 0.6;
        const y = side === 0 ? 0.82 - (i % 2) * 0.06 : 0.18 + (i % 2) * 0.06;
        this.courtPlayers[pid] = {
          playerId: pid,
          side,
          x,
          y,
          swingAnim: 0,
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

    this.ball = {
      x: sp.x,
      y: sp.y,
      z: 0.15,
      startX: sp.x,
      startY: sp.y,
      targetX: rp.x,
      targetY: rp.y,
      progress: 0,
      flightDuration: 1.45,
      targetPlayerId: receiver,
      lastHitterId: server,
      isSmash: false,
      rally: 1,
      servePause: 0.45,
    };
    this.updateStatuses();
  }

  private updateStatuses(): void {
    for (const p of this.players) {
      if (p.id === this.ball.targetPlayerId) {
        this.playerStatus[p.id] = 'BALL COMING! GET READY!';
      } else {
        this.playerStatus[p.id] = `Team ${this.courtPlayers[p.id].side === 0 ? 'A' : 'B'} · Rally ${this.ball.rally}`;
      }
    }
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const cp = this.courtPlayers[playerId];
    if (!cp) return;
    if (packet.type !== 'swing' && packet.type !== 'action') return;
    if (cp.swingAnim > 0.18) return; // debounce rapid double-fire

    cp.swingAnim = 0.38;
    this.emitSound('whoosh');

    // Only the targeted player (or teammate if right near ball) can return
    if (this.ball.servePause > 0) return;
    if (this.ball.targetPlayerId !== playerId) return;

    const timingErr = Math.abs(this.ball.progress - 0.88);
    if (timingErr > 0.34) {
      cp.lastCallout = 'TOO EARLY!';
      cp.calloutTimer = 0.8;
      this.emitSound('wrong');
      return;
    }

    const dir = clamp(safeNumber(packet.dir, 0), -1, 1);
    const lob = Boolean(packet.lob);
    const isPerfect = timingErr <= 0.11;
    const isGood = timingErr <= 0.22;

    const points = isPerfect ? 35 + this.ball.rally * 3 : isGood ? 22 + this.ball.rally * 2 : 12;
    this.addScore(playerId, points);
    cp.returns += 1;

    if (isPerfect) {
      cp.smashes += 1;
      cp.lastCallout = 'GOLD SMASH! 🔥';
      this.emitSound('smash');
    } else if (isGood) {
      cp.lastCallout = 'NICE SHOT! 🎾';
      this.emitSound('hit');
    } else {
      cp.lastCallout = 'SAVED!';
      this.emitSound('hit');
    }
    cp.calloutTimer = 1.0;

    // Choose opponent on opposite side based on player aim dir (-1 left, 0 center, +1 right)
    const oppSide: 0 | 1 = cp.side === 0 ? 1 : 0;
    const opps = this.sideLists[oppSide];
    const desiredX = clamp(0.5 + dir * 0.35, 0.15, 0.85);
    let bestOpp = opps[0];
    let bestDist = 999;
    for (const oid of opps) {
      const d = Math.abs(this.courtPlayers[oid].x - desiredX);
      if (d < bestDist) {
        bestDist = d;
        bestOpp = oid;
      }
    }
    const targetP = this.courtPlayers[bestOpp];
    const speedFactor = isPerfect ? 0.78 : lob ? 1.25 : 0.96;
    const nextDur = clamp(1.38 * speedFactor - this.ball.rally * 0.025, 0.78, 1.55);

    this.ball = {
      x: cp.x,
      y: cp.y,
      z: 0.12,
      startX: cp.x,
      startY: cp.y,
      targetX: targetP.x,
      targetY: targetP.y,
      progress: 0,
      flightDuration: nextDur,
      targetPlayerId: bestOpp,
      lastHitterId: playerId,
      isSmash: isPerfect,
      rally: this.ball.rally + 1,
      servePause: 0,
    };
    this.hudMessage = isPerfect
      ? `🔥 ${this.playerMap.get(playerId)?.name} unleashes a SMASH! (Rally ${this.ball.rally})`
      : `Rally ${this.ball.rally}! Watch the target ring!`;
    this.updateStatuses();
  }

  protected onTick(dt: number): void {
    for (const cp of Object.values(this.courtPlayers)) {
      if (cp.swingAnim > 0) cp.swingAnim = Math.max(0, cp.swingAnim - dt);
      if (cp.calloutTimer > 0) {
        cp.calloutTimer = Math.max(0, cp.calloutTimer - dt);
        if (cp.calloutTimer === 0) cp.lastCallout = '';
      }
    }

    if (this.ball.servePause > 0) {
      this.ball.servePause = Math.max(0, this.ball.servePause - dt);
      return;
    }

    this.ball.progress += dt / this.ball.flightDuration;
    const t = clamp(this.ball.progress, 0, 1.15);
    this.ball.x = this.ball.startX + (this.ball.targetX - this.ball.startX) * Math.min(1.12, t);
    this.ball.y = this.ball.startY + (this.ball.targetY - this.ball.startY) * Math.min(1.12, t);
    // Double bounce parabolic height
    this.ball.z = t < 0.75 ? Math.sin((t / 0.75) * Math.PI) * (this.ball.isSmash ? 0.25 : 0.42) : Math.sin(((t - 0.75) / 0.35) * Math.PI) * 0.16;

    if (this.ball.progress >= 1.12) {
      // Missed return -> point for last hitter & their team!
      const hitter = this.courtPlayers[this.ball.lastHitterId];
      const missed = this.courtPlayers[this.ball.targetPlayerId];
      if (hitter) {
        this.teamScores[hitter.side] += 1;
        this.addScore(hitter.playerId, 30);
        // Team cohesion bonus
        for (const tid of this.sideLists[hitter.side]) {
          if (tid !== hitter.playerId) this.addScore(tid, 10);
        }
        hitter.lastCallout = 'ACE POINT! +30';
        hitter.calloutTimer = 1.1;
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

  protected onBotStep(botId: string, _dt: number, _pulse: boolean): void {
    if (this.ball.servePause > 0) return;
    if (this.ball.targetPlayerId !== botId) return;
    // Bot reacts inside the sweet spot with human-like slight variance
    if (this.ball.progress >= 0.78 && this.ball.progress <= 0.96 && Math.random() < 0.42) {
      this.handleInput(botId, {
        type: 'swing',
        dir: randRange(-0.9, 0.9),
        lob: Math.random() < 0.15,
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
        progress: Number(this.ball.progress.toFixed(3)),
        targetPlayerId: this.ball.targetPlayerId,
        isSmash: this.ball.isSmash,
        rally: this.ball.rally,
        inWindow: this.ball.servePause <= 0 && this.ball.progress >= 0.56 && this.ball.progress <= 1.08,
        sweetSpot: this.ball.servePause <= 0 && this.ball.progress >= 0.77 && this.ball.progress <= 0.99,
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
          lastCallout: cp.lastCallout,
          isTarget: this.ball.targetPlayerId === p.id,
        };
      }),
    };
  }
}
