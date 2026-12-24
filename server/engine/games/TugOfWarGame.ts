import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp } from '../BaseGame.js';

interface Puller {
  playerId: string;
  team: 0 | 1; // 0 = left (Crimson), 1 = right (Glacier)
  surgeHits: number;
  pullAnim: number;
  lastCallout: string;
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
      this.pullers[p.id].lastCallout = '';
      this.playerStatus[p.id] = `Heat ${h}/3 · ${team === 0 ? 'LEFT SQUAD 🔴' : 'RIGHT SQUAD 🔵'}`;
    });
    this.hudMessage = `Heat ${h}/3 — Pull on the GOLDEN PULSE for 2x Rocket Surge!`;
  }

  private isGoldenWindow(): boolean {
    return this.pulsePhase >= 0.78 || this.pulsePhase <= 0.14;
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    if (packet.type !== 'pull' && packet.type !== 'action') return;
    if (this.intermission > 0) return;
    const pl = this.pullers[playerId];
    if (!pl || pl.pullAnim > 0.12) return; // prevents spam macros

    pl.pullAnim = 0.24;
    const golden = this.isGoldenWindow();
    const teamSize = Math.max(1, Object.values(this.pullers).filter((x) => x.team === pl.team).length);
    // Linearly normalize by teamSize so uneven teams (2v1, 3v2, 4v3) have 100% identical total pulling power!
    const normalizedForce = (golden ? 0.18 : 0.06) / teamSize;

    if (pl.team === 0) {
      this.ropePos -= normalizedForce;
      this.teamPullPower[0] += golden ? 2 : 1;
    } else {
      this.ropePos += normalizedForce;
      this.teamPullPower[1] += golden ? 2 : 1;
    }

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
    this.pulsePhase = (this.pulsePhase + dt * 1.15) % 1;
    this.teamPullPower[0] *= Math.pow(0.2, dt);
    this.teamPullPower[1] *= Math.pow(0.2, dt);

    for (const pl of Object.values(this.pullers)) {
      if (pl.pullAnim > 0) pl.pullAnim = Math.max(0, pl.pullAnim - dt);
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

  protected onBotStep(botId: string, _dt: number, _pulse: boolean): void {
    if (this.intermission > 0) return;
    const pl = this.pullers[botId];
    if (!pl || pl.pullAnim > 0.12) return;
    if (this.isGoldenWindow() && Math.random() < 0.35) {
      this.handleInput(botId, { type: 'pull' });
    } else if (Math.random() < 0.06) {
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
          lastCallout: pl.lastCallout,
        };
      }),
    };
  }
}
