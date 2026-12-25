import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, randRange, safeNumber } from '../BaseGame.js';

interface Pilot {
  playerId: string;
  x: number;
  y: number;
  steer: number;
  dropCd: number;
  deliveries: number;
  goldenHits: number;
}

interface FallingGift {
  id: number;
  ownerId: string;
  color: string;
  x: number;
  y: number;
  vy: number;
}

interface Chimney {
  id: number;
  x: number;
  kind: 'normal' | 'golden' | 'smoky';
  delivered: boolean;
}

// Payouts match the How-To-Play card and the "3x GOLD!" label on the TV: gold is exactly 3x a normal delivery.
const NORMAL_POINTS = 100;
const GOLDEN_POINTS = NORMAL_POINTS * 3;
const SMOKY_PENALTY = 40;

export class ChimneyGame extends BaseGame {
  private pilots: Record<string, Pilot> = {};
  private gifts: FallingGift[] = [];
  private chimneys: Chimney[] = [];
  private seq = 0;
  private spawnTimer = 0.4;

  protected onInit(): void {
    this.hudMessage = 'Fly over roofs & DROP presents down lit chimneys! Golden = 3x!';
    const n = this.players.length;
    this.players.forEach((p, idx) => {
      this.pilots[p.id] = {
        playerId: p.id,
        x: n === 1 ? 0.5 : 0.16 + (idx / (n - 1)) * 0.68,
        y: 0.16 + (idx % 2) * 0.06,
        steer: 0,
        dropCd: 0,
        deliveries: 0,
        goldenHits: 0,
      };
      this.playerStatus[p.id] = 'Glide & Drop Gifts! 🎁';
    });

    for (let i = 0; i < 4; i++) {
      this.spawnChimney(0.2 + i * 0.24);
    }
  }

  private spawnChimney(xPos = 1.08): void {
    this.seq += 1;
    const roll = Math.random();
    const kind: Chimney['kind'] = roll < 0.2 ? 'golden' : roll < 0.36 ? 'smoky' : 'normal';
    this.chimneys.push({ id: this.seq, x: xPos, kind, delivered: false });
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const p = this.pilots[playerId];
    if (!p) return;
    if (packet.type === 'steer' || packet.type === 'move') {
      p.steer = clamp(safeNumber(packet.x ?? packet.steer, 0), -1, 1);
      return;
    }
    if ((packet.type === 'drop' || packet.type === 'action') && p.dropCd <= 0) {
      p.dropCd = 0.52;
      this.seq += 1;
      this.gifts.push({
        id: this.seq,
        ownerId: playerId,
        color: this.playerMap.get(playerId)?.color ?? '#E63946',
        x: p.x,
        y: p.y + 0.04,
        vy: 0.58,
      });
      this.emitSound('whoosh');
    }
  }

  protected onTick(dt: number): void {
    const scrollSpeed = 0.19 + (this.elapsed / this.duration) * 0.09;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnChimney(1.08);
      this.spawnTimer = randRange(1.05, 1.55);
    }

    for (const p of Object.values(this.pilots)) {
      if (p.dropCd > 0) p.dropCd = Math.max(0, p.dropCd - dt);
      p.x = clamp(p.x + p.steer * 0.58 * dt, 0.07, 0.93);
    }

    for (let i = this.chimneys.length - 1; i >= 0; i--) {
      const c = this.chimneys[i];
      c.x -= scrollSpeed * dt;
      if (c.x < -0.1) this.chimneys.splice(i, 1);
    }

    for (let i = this.gifts.length - 1; i >= 0; i--) {
      const g = this.gifts[i];
      g.y += g.vy * dt;
      g.vy += 0.55 * dt;

      if (g.y >= 0.76) {
        // Check chimney hit. A chimney that already has its present is closed: it pays exactly once.
        let hit: Chimney | null = null;
        for (const c of this.chimneys) {
          if (c.delivered) continue;
          if (Math.abs(c.x - g.x) < 0.068) {
            hit = c;
            break;
          }
        }
        if (hit) {
          const pilot = this.pilots[g.ownerId];
          if (hit.kind === 'smoky') {
            this.addScore(g.ownerId, -SMOKY_PENALTY);
            this.playerStatus[g.ownerId] = `Smoky Grinch Chimney! -${SMOKY_PENALTY}`;
            this.emitSound('wrong');
          } else if (hit.kind === 'golden') {
            hit.delivered = true;
            if (pilot) {
              pilot.deliveries += 1;
              pilot.goldenHits += 1;
            }
            this.addScore(g.ownerId, GOLDEN_POINTS);
            this.playerStatus[g.ownerId] = `GOLDEN CHIMNEY!! +${GOLDEN_POINTS} ⭐`;
            this.emitSound('strike');
          } else {
            hit.delivered = true;
            if (pilot) pilot.deliveries += 1;
            this.addScore(g.ownerId, NORMAL_POINTS);
            this.playerStatus[g.ownerId] = `Delivered! +${NORMAL_POINTS} 🎁`;
            this.emitSound('bell');
          }
        } else if (this.chimneys.some((c) => c.delivered && Math.abs(c.x - g.x) < 0.068)) {
          this.playerStatus[g.ownerId] = 'Already delivered — find a lit chimney!';
        }
        this.gifts.splice(i, 1);
      }
    }
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    const p = this.pilots[botId];
    if (!p) return;
    // Target best non-smoky chimney in view that still needs a present
    const target = this.chimneys
      .filter((c) => c.kind !== 'smoky' && !c.delivered && c.x > 0.14 && c.x < 0.88)
      .sort((a, b) => (b.kind === 'golden' ? 1 : 0) - (a.kind === 'golden' ? 1 : 0))[0];
    if (target) {
      // Lead the scrolling chimney slightly
      const leadX = target.x - 0.16;
      p.steer = clamp((leadX - p.x) * 5, -1, 1);
      if (pulse && Math.abs(leadX - p.x) < 0.08 && p.dropCd <= 0) {
        this.handleInput(botId, { type: 'drop' });
      }
    } else {
      // Nothing left to deliver in view: drift back toward where new roofs scroll in.
      p.steer = clamp((0.62 - p.x) * 3, -1, 1);
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const p = this.pilots[playerId];
    return `${this.scores[playerId] ?? 0} pts · ${p?.deliveries ?? 0} Delivered (${p?.goldenHits ?? 0} Gold)`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      chimneys: this.chimneys.map((c) => ({
        id: c.id,
        x: Number(c.x.toFixed(3)),
        kind: c.kind,
        delivered: c.delivered,
      })),
      gifts: this.gifts.map((g) => ({
        id: g.id,
        color: g.color,
        x: Number(g.x.toFixed(3)),
        y: Number(g.y.toFixed(3)),
      })),
      pilots: this.players.map((p) => {
        const pl = this.pilots[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          x: Number(pl.x.toFixed(3)),
          y: Number(pl.y.toFixed(3)),
          // How hard the pilot is steering right now (-1..1), so the TV can bank the sleigh with the phone.
          steer: Number(pl.steer.toFixed(2)) + 0,
          deliveries: pl.deliveries,
        };
      }),
    };
  }
}
