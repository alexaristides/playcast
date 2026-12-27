import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp } from '../BaseGame.js';

interface StackedGift {
  x: number; // -1..1 column relative center
  width: number; // 0.18..0.68
  perfect: boolean;
  ribbonColor: string;
}

interface TowerState {
  playerId: string;
  stack: StackedGift[];
  cranePhase: number;
  craneX: number;
  currentWidth: number;
  combo: number;
  bestHeight: number;
  perfectDrops: number;
  lastCallout: string;
  calloutTimer: number;
  dropCd: number;
}

const RIBBONS = ['#F59E0B', '#E63946', '#10B981', '#38BDF8', '#EC4899', '#A855F7'];

export class GiftStackGame extends BaseGame {
  private towers: Record<string, TowerState> = {};

  protected onInit(): void {
    this.hudMessage = 'Tap DROP when your swaying present lines up dead center!';
    for (const p of this.players) {
      this.towers[p.id] = {
        playerId: p.id,
        stack: [{ x: 0, width: 0.64, perfect: true, ribbonColor: '#F59E0B' }],
        cranePhase: Math.random() * Math.PI * 2,
        craneX: 0,
        currentWidth: 0.64,
        combo: 0,
        bestHeight: 1,
        perfectDrops: 0,
        lastCallout: '',
        calloutTimer: 0,
        dropCd: 0,
      };
      this.playerStatus[p.id] = 'Height 1 · Tap DROP!';
    }
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    if (packet.type !== 'drop' && packet.type !== 'action') return;
    const t = this.towers[playerId];
    if (!t || t.dropCd > 0) return;

    t.dropCd = 0.28;
    const top = t.stack[t.stack.length - 1];
    const diff = t.craneX - top.x;
    const absDiff = Math.abs(diff);

    // Check miss
    if (absDiff >= (top.width + t.currentWidth) * 0.48) {
      t.combo = 0;
      t.lastCallout = 'TUMBLED!';
      t.calloutTimer = 1.1;
      // Reset stack cleanly so they keep scoring immediately!
      t.stack = [{ x: 0, width: 0.64, perfect: true, ribbonColor: '#F59E0B' }];
      t.currentWidth = 0.64;
      this.playerStatus[playerId] = 'Tumbled! Keep stacking!';
      this.emitSound('wrong');
      return;
    }

    const isPerfect = absDiff <= 0.065;
    let newX = top.x + diff * 0.5;
    let newWidth = isPerfect ? Math.min(0.68, t.currentWidth + 0.04) : Math.max(0.14, t.currentWidth - absDiff * 0.85);
    if (isPerfect) {
      newX = top.x;
      t.combo += 1;
      t.perfectDrops += 1;
      const pts = 55 + t.combo * 15;
      this.addScore(playerId, pts);
      t.lastCallout = t.combo >= 3 ? `GOLD x${t.combo}!` : `PERFECT +${pts}`;
      this.emitSound('bell', 0.9 + Math.min(0.5, t.combo * 0.1));
    } else {
      t.combo = 0;
      const pts = 30;
      this.addScore(playerId, pts);
      t.lastCallout = `STACKED! +${pts}`;
      this.emitSound('pop');
    }

    t.currentWidth = newWidth;
    t.stack.push({
      x: clamp(newX, -0.55, 0.55),
      width: newWidth,
      perfect: isPerfect,
      ribbonColor: RIBBONS[t.stack.length % RIBBONS.length],
    });
    t.bestHeight = Math.max(t.bestHeight, t.stack.length);
    t.calloutTimer = 0.95;
    this.playerStatus[playerId] = `Height ${t.stack.length} · ${t.combo > 1 ? `${t.combo}x Perfect!` : 'Keep going!'}`;
  }

  protected onTick(dt: number): void {
    for (const t of Object.values(this.towers)) {
      if (t.dropCd > 0) t.dropCd = Math.max(0, t.dropCd - dt);
      if (t.calloutTimer > 0) {
        t.calloutTimer = Math.max(0, t.calloutTimer - dt);
        if (t.calloutTimer === 0) t.lastCallout = '';
      }
      const speed = 2.0 + Math.min(2.6, t.stack.length * 0.16);
      t.cranePhase += dt * speed;
      t.craneX = Math.sin(t.cranePhase) * 0.68;
    }
  }

  protected onBotStep(botId: string, dt: number, _pulse: boolean): void {
    const t = this.towers[botId];
    if (!t || t.dropCd > 0) return;
    const top = t.stack[t.stack.length - 1];
    // Tuned as "35% per tick at 20 Hz"; expressed per second so bots play the same at any tick rate.
    const dropChance = 1 - Math.pow(1 - 0.35, dt / 0.05);
    if (Math.abs(t.craneX - top.x) < 0.12 && Math.random() < dropChance) {
      this.handleInput(botId, { type: 'drop' });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const t = this.towers[playerId];
    return `${this.scores[playerId] ?? 0} pts · Peak ${t?.bestHeight ?? 1} Gifts · ${t?.perfectDrops ?? 0} Perfects`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      towers: this.players.map((p) => {
        const t = this.towers[p.id];
        const visibleStack = t.stack.slice(-9); // Show top 9 boxes smoothly
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          height: t.stack.length,
          craneX: Number(t.craneX.toFixed(3)),
          currentWidth: Number(t.currentWidth.toFixed(3)),
          combo: t.combo,
          lastCallout: t.lastCallout,
          stack: visibleStack.map((b) => ({
            x: Number(b.x.toFixed(3)),
            width: Number(b.width.toFixed(3)),
            perfect: b.perfect,
            ribbonColor: b.ribbonColor,
          })),
        };
      }),
    };
  }
}
