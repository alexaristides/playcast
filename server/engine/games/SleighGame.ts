import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, randRange, safeNumber } from '../BaseGame.js';

interface SleighRacer {
  playerId: string;
  x: number; // 0.12..0.88 track width
  dist: number; // 0..1000m
  speed: number;
  steer: number; // -1..1
  turboEnergy: number; // 0..100
  turboTimer: number;
  slowTimer: number;
  gatesCleared: number;
  finishedRank: number | null;
}

interface TrackObject {
  id: number;
  kind: 'gate' | 'tree' | 'snowman';
  x: number;
  dist: number;
  hitBy: Set<string>;
}

const TRACK_LENGTH = 900;

export class SleighGame extends BaseGame {
  private racers: Record<string, SleighRacer> = {};
  private objects: TrackObject[] = [];
  private finishedCount = 0;

  protected onInit(): void {
    this.hudMessage = 'Steer through Candy-Cane Gates for TURBO! Dodge Pine Trees!';
    const n = this.players.length;
    this.players.forEach((p, idx) => {
      const startX = n === 1 ? 0.5 : 0.2 + (idx / (n - 1)) * 0.6;
      this.racers[p.id] = {
        playerId: p.id,
        x: startX,
        dist: 0,
        speed: 19,
        steer: 0,
        turboEnergy: 50,
        turboTimer: 0,
        slowTimer: 0,
        gatesCleared: 0,
        finishedRank: null,
      };
      this.playerStatus[p.id] = '0% · Steer & Boost!';
    });

    // Generate deterministic scenic alpine slalom track
    let seq = 1;
    for (let d = 55; d < TRACK_LENGTH - 30; d += 38) {
      const gateX = clamp(0.5 + Math.sin(d * 0.025) * 0.27 + randRange(-0.08, 0.08), 0.18, 0.82);
      this.objects.push({ id: seq++, kind: 'gate', x: gateX, dist: d, hitBy: new Set() });

      // Add a pine tree or snowman off-gate
      const obsX = gateX > 0.5 ? randRange(0.14, gateX - 0.18) : randRange(gateX + 0.18, 0.86);
      this.objects.push({
        id: seq++,
        kind: seq % 3 === 0 ? 'snowman' : 'tree',
        x: obsX,
        dist: d + 16,
        hitBy: new Set(),
      });
    }
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const r = this.racers[playerId];
    if (!r || r.finishedRank !== null) return;

    if (packet.type === 'steer' || packet.type === 'move') {
      r.steer = clamp(safeNumber(packet.x ?? packet.steer, 0), -1, 1);
      return;
    }

    if ((packet.type === 'turbo' || packet.type === 'action') && r.turboEnergy >= 45 && r.turboTimer <= 0) {
      r.turboEnergy = Math.max(0, r.turboEnergy - 45);
      r.turboTimer = 1.65;
      this.emitSound('whoosh');
    }
  }

  protected onTick(dt: number): void {
    let allFinished = true;

    for (const r of Object.values(this.racers)) {
      if (r.finishedRank !== null) continue;
      allFinished = false;

      if (r.turboTimer > 0) r.turboTimer = Math.max(0, r.turboTimer - dt);
      if (r.slowTimer > 0) r.slowTimer = Math.max(0, r.slowTimer - dt);

      const targetSpeed = r.slowTimer > 0 ? 13 : r.turboTimer > 0 ? 41 : 25;
      r.speed += (targetSpeed - r.speed) * Math.min(1, dt * 4.5);
      r.x = clamp(r.x + r.steer * 0.55 * dt, 0.11, 0.89);
      r.dist += r.speed * dt;
      r.turboEnergy = Math.min(100, r.turboEnergy + dt * 6);

      // Check track objects near racer
      for (const obj of this.objects) {
        if (obj.hitBy.has(r.playerId)) continue;
        if (Math.abs(obj.dist - r.dist) < 8) {
          if (obj.kind === 'gate' && Math.abs(obj.x - r.x) < 0.115) {
            obj.hitBy.add(r.playerId);
            r.gatesCleared += 1;
            r.turboEnergy = Math.min(100, r.turboEnergy + 30);
            this.addScore(r.playerId, 35);
            this.emitSound('coin');
          } else if (obj.kind !== 'gate' && Math.abs(obj.x - r.x) < 0.068) {
            obj.hitBy.add(r.playerId);
            r.slowTimer = 1.0;
            r.turboTimer = 0;
            this.emitSound('hit', 0.7);
          }
        }
      }

      const pct = Math.min(100, Math.round((r.dist / TRACK_LENGTH) * 100));
      this.playerStatus[r.playerId] = r.turboTimer > 0 ? `🔥 TURBO! ${pct}%` : `${pct}% · Turbo ${Math.round(r.turboEnergy)}%`;

      if (r.dist >= TRACK_LENGTH) {
        r.dist = TRACK_LENGTH;
        this.finishedCount += 1;
        r.finishedRank = this.finishedCount;
        const placeBonus = Math.max(60, 280 - (this.finishedCount - 1) * 35);
        this.addScore(r.playerId, placeBonus);
        this.playerStatus[r.playerId] = `FINISHED #${r.finishedRank}! (+${placeBonus})`;
        this.emitSound('cheer');
      }
    }

    if (allFinished) {
      this.forceFinish();
    }
  }

  protected onFinish(): void {
    // Award partial distance points for anyone still racing when timer hits 0
    for (const r of Object.values(this.racers)) {
      if (r.finishedRank === null) {
        this.addScore(r.playerId, Math.round((r.dist / TRACK_LENGTH) * 120));
      }
    }
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    const r = this.racers[botId];
    if (!r || r.finishedRank !== null) return;
    // Aim for next upcoming gate
    const nextGate = this.objects.find((o) => o.kind === 'gate' && o.dist > r.dist && o.dist < r.dist + 80);
    if (nextGate) {
      const diff = nextGate.x - r.x;
      r.steer = clamp(diff * 4.5, -1, 1);
    } else {
      r.steer = 0;
    }
    if (pulse && r.turboEnergy >= 60 && Math.random() < 0.45) {
      this.handleInput(botId, { type: 'turbo' });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const r = this.racers[playerId];
    const finish = r?.finishedRank ? `Finished #${r.finishedRank}` : `${Math.round(((r?.dist ?? 0) / TRACK_LENGTH) * 100)}%`;
    return `${this.scores[playerId] ?? 0} pts · ${finish} · ${r?.gatesCleared ?? 0} Gates`;
  }

  protected serializeState(): Record<string, unknown> {
    const leadDist = Math.max(...Object.values(this.racers).map((r) => r.dist), 0);
    const camDist = Math.max(0, leadDist - 35);
    const visibleObjects = this.objects
      .filter((o) => o.dist >= camDist - 15 && o.dist <= camDist + 145)
      .map((o) => ({
        id: o.id,
        kind: o.kind,
        x: Number(o.x.toFixed(3)),
        relY: Number((1 - (o.dist - camDist) / 140).toFixed(3)),
      }));

    return {
      trackLength: TRACK_LENGTH,
      camDist: Math.round(camDist),
      objects: visibleObjects,
      racers: this.players.map((p) => {
        const r = this.racers[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          x: Number(r.x.toFixed(3)),
          dist: Math.round(r.dist),
          relY: Number(clamp(1 - (r.dist - camDist) / 140, 0.08, 0.96).toFixed(3)),
          pct: Math.min(100, Math.round((r.dist / TRACK_LENGTH) * 100)),
          turbo: r.turboTimer > 0,
          turboEnergy: Math.round(r.turboEnergy),
          slowed: r.slowTimer > 0,
          finishedRank: r.finishedRank,
        };
      }),
    };
  }
}
