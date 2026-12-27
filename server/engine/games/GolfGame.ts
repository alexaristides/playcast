import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, randRange, safeNumber } from '../BaseGame.js';

interface HoleDef {
  name: string;
  pinX: number; // 0..1
  pinY: number; // 0..1
  greenR: number;
  bunkerX: number;
  bunkerY: number;
  bunkerR: number;
  windX: number;
}

interface GolfPlayer {
  playerId: string;
  aimAngle: number; // -0.65..0.65 radians off straight north
  power: number; // 0..1
  shotTaken: boolean;
  ballX: number;
  ballY: number;
  ballZ: number;
  flightT: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  settled: boolean;
  inWater: boolean;
  distFt: number;
  holeInOnes: number;
  callout: string;
}

const HOLES: HoleDef[] = [
  { name: 'Pine Island Par-3', pinX: 0.5, pinY: 0.25, greenR: 0.16, bunkerX: 0.42, bunkerY: 0.29, bunkerR: 0.042, windX: 0.03 },
  { name: 'Snowflake Ridge', pinX: 0.62, pinY: 0.23, greenR: 0.15, bunkerX: 0.55, bunkerY: 0.27, bunkerR: 0.042, windX: -0.07 },
  { name: 'North Star Lagoon', pinX: 0.39, pinY: 0.22, greenR: 0.145, bunkerX: 0.46, bunkerY: 0.26, bunkerR: 0.042, windX: 0.09 },
];

/**
 * Dry land reaches this many green-radii from the pin; anything further is water. All golf distances are
 * measured in normalized screen units (x / width, y / height) — the TV draws the island from `islandR`
 * in those same units so a ball that looks wet is wet.
 */
const ISLAND_RADIUS_FACTOR = 1.42;

export class GolfGame extends BaseGame {
  private holeIdx = 0;
  private holeTimer = 18;
  private holeScored = false;
  private settleDelay = 0;
  private golfers: Record<string, GolfPlayer> = {};

  protected onInit(): void {
    for (const p of this.players) {
      this.golfers[p.id] = {
        playerId: p.id,
        aimAngle: 0,
        power: 0.65,
        shotTaken: false,
        ballX: 0.5,
        ballY: 0.86,
        ballZ: 0,
        flightT: 0,
        startX: 0.5,
        startY: 0.86,
        endX: 0.5,
        endY: 0.86,
        settled: false,
        inWater: false,
        distFt: 99,
        holeInOnes: 0,
        callout: '',
      };
    }
    this.setupHole(0);
  }

  private setupHole(idx: number): void {
    this.holeIdx = idx;
    this.holeTimer = 17;
    this.holeScored = false;
    this.settleDelay = 0;
    const hole = HOLES[idx];

    this.players.forEach((p, i) => {
      const teeX = this.players.length === 1 ? 0.5 : 0.36 + (i / (this.players.length - 1)) * 0.28;
      const g = this.golfers[p.id];
      g.aimAngle = 0;
      g.power = 0.65;
      g.shotTaken = false;
      g.ballX = teeX;
      g.ballY = 0.87;
      g.ballZ = 0;
      g.flightT = 0;
      g.startX = teeX;
      g.startY = 0.87;
      g.endX = teeX;
      g.endY = 0.87;
      g.settled = false;
      g.inWater = false;
      g.distFt = 99;
      g.callout = '';
      this.playerStatus[p.id] = `Hole ${idx + 1}/3 · Aim & Tee Off!`;
    });

    this.hudMessage = `Hole ${idx + 1}/3: ${hole.name} — Land nearest the pin!`;
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const g = this.golfers[playerId];
    if (!g || g.shotTaken) return;

    if (packet.type === 'aim') {
      g.aimAngle = clamp(safeNumber(packet.angle, g.aimAngle), -0.7, 0.7);
      if (packet.power !== undefined) g.power = clamp(safeNumber(packet.power, g.power), 0.15, 1.0);
      return;
    }

    if (packet.type === 'shoot' || packet.type === 'swing' || packet.type === 'action') {
      if (packet.angle !== undefined) g.aimAngle = clamp(safeNumber(packet.angle, g.aimAngle), -0.7, 0.7);
      const power = clamp(safeNumber(packet.power, g.power), 0.2, 1.0);
      const hole = HOLES[this.holeIdx];
      g.power = power;
      g.shotTaken = true;
      g.flightT = 0;

      const travelDist = 0.22 + power * 0.68;
      const rawEndX = g.startX + Math.sin(g.aimAngle) * travelDist + hole.windX * power;
      const rawEndY = g.startY - Math.cos(g.aimAngle) * travelDist;
      g.endX = clamp(rawEndX, 0.08, 0.92);
      g.endY = clamp(rawEndY, 0.06, 0.92);
      this.playerStatus[playerId] = 'Ball in flight!';
      this.emitSound('whoosh');
    }
  }

  protected onTick(dt: number): void {
    this.holeTimer -= dt;
    const hole = HOLES[this.holeIdx];

    for (const g of Object.values(this.golfers)) {
      if (!g.shotTaken || g.settled) continue;
      g.flightT += dt / 1.35;
      const t = clamp(g.flightT, 0, 1);
      g.ballX = g.startX + (g.endX - g.startX) * t;
      g.ballY = g.startY + (g.endY - g.startY) * t;
      g.ballZ = t < 0.78 ? Math.sin((t / 0.78) * Math.PI) * 0.45 : Math.sin(((t - 0.78) / 0.22) * Math.PI) * 0.08;

      if (t >= 1) {
        g.settled = true;
        g.ballZ = 0;
        const distToPin = Math.hypot(g.ballX - hole.pinX, g.ballY - hole.pinY);
        const onIsland = distToPin <= hole.greenR * ISLAND_RADIUS_FACTOR;
        const inBunker = Math.hypot(g.ballX - hole.bunkerX, g.ballY - hole.bunkerY) <= hole.bunkerR;

        if (!onIsland) {
          g.inWater = true;
          g.distFt = 95;
          g.callout = 'SPLASH! 💧';
          this.playerStatus[g.playerId] = 'Water Hazard!';
          this.emitSound('splash');
        } else {
          g.distFt = Math.max(0, Math.round(distToPin * 180));
          if (distToPin <= 0.024) {
            g.holeInOnes += 1;
            g.distFt = 0;
            g.callout = 'HOLE IN ONE!! ⛳🔥';
            this.addScore(g.playerId, 260);
            this.emitSound('strike');
          } else {
            const pts = Math.max(20, Math.round(180 - distToPin * 620) - (inBunker ? 20 : 0));
            this.addScore(g.playerId, pts);
            g.callout = inBunker ? `SAND · ${g.distFt}ft` : `${g.distFt}ft (+${pts})`;
            this.emitSound('hit');
          }
          this.playerStatus[g.playerId] = g.callout;
        }
      }
    }

    const allDone = Object.values(this.golfers).every((g) => g.settled);
    if ((allDone || this.holeTimer <= 0) && !this.holeScored) {
      this.holeScored = true;
      // Closest-to-pin bonus
      const ranked = Object.values(this.golfers)
        .filter((g) => g.settled && !g.inWater)
        .sort((a, b) => a.distFt - b.distFt);
      if (ranked[0]) {
        this.addScore(ranked[0].playerId, 45);
        const winnerName = this.playerMap.get(ranked[0].playerId)?.name ?? 'Player';
        this.hudMessage = `⛳ ${winnerName} wins Closest to Pin (${ranked[0].distFt} ft) +45!`;
        this.emitSound('cheer');
      }
      this.settleDelay = 2.0;
    }

    if (this.holeScored) {
      this.settleDelay -= dt;
      if (this.settleDelay <= 0) {
        if (this.holeIdx + 1 >= HOLES.length) {
          this.forceFinish();
        } else {
          this.setupHole(this.holeIdx + 1);
        }
      }
    }
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    const g = this.golfers[botId];
    if (!g || g.shotTaken || !pulse) return;
    const hole = HOLES[this.holeIdx];
    const dx = hole.pinX - g.startX - hole.windX * 0.7;
    const dy = g.startY - hole.pinY;
    const idealAngle = Math.atan2(dx, dy);
    const idealDist = Math.hypot(dx, dy);
    const idealPower = clamp((idealDist - 0.22) / 0.68, 0.25, 0.98);
    if (Math.random() < 0.45) {
      this.handleInput(botId, {
        type: 'shoot',
        angle: clamp(idealAngle + randRange(-0.12, 0.12), -0.65, 0.65),
        power: clamp(idealPower + randRange(-0.11, 0.11), 0.25, 0.98),
      });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const g = this.golfers[playerId];
    const hio = g && g.holeInOnes > 0 ? ` · ${g.holeInOnes} Ace!` : '';
    return `${this.scores[playerId] ?? 0} pts${hio}`;
  }

  protected serializeState(): Record<string, unknown> {
    const hole = HOLES[this.holeIdx];
    return {
      holeIndex: this.holeIdx + 1,
      totalHoles: HOLES.length,
      hole,
      islandR: Number((hole.greenR * ISLAND_RADIUS_FACTOR).toFixed(4)),
      holeTimer: Number(Math.max(0, this.holeTimer).toFixed(1)),
      golfers: this.players.map((p) => {
        const g = this.golfers[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          aimAngle: Number(g.aimAngle.toFixed(3)),
          power: Number(g.power.toFixed(2)),
          shotTaken: g.shotTaken,
          ballX: Number(g.ballX.toFixed(3)),
          ballY: Number(g.ballY.toFixed(3)),
          ballZ: Number(g.ballZ.toFixed(3)),
          settled: g.settled,
          inWater: g.inWater,
          callout: g.callout,
        };
      }),
    };
  }
}
