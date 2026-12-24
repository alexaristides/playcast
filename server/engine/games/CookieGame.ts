import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, randInt, safeNumber } from '../BaseGame.js';

export const COOKIE_SHAPES = [
  { id: 0, label: 'Tree', emoji: '🎄' },
  { id: 1, label: 'Star', emoji: '⭐' },
  { id: 2, label: 'Snowman', emoji: '⛄' },
  { id: 3, label: 'Bell', emoji: '🔔' },
];

export const COOKIE_FROSTINGS = [
  { id: 0, label: 'Cherry', color: '#E63946' },
  { id: 1, label: 'Glacier', color: '#38BDF8' },
  { id: 2, label: 'Mint', color: '#10B981' },
  { id: 3, label: 'Gold', color: '#F59E0B' },
];

export const COOKIE_TOPPINGS = [
  { id: 0, label: 'Sprinkles', emoji: '✨' },
  { id: 1, label: 'Candy', emoji: '🍬' },
  { id: 2, label: 'Choco', emoji: '🍫' },
  { id: 3, label: 'Berry', emoji: '🍒' },
];

interface CookieOrder {
  id: number;
  shape: number;
  frosting: number;
  topping: number;
}

interface ChefState {
  playerId: string;
  order: CookieOrder;
  selShape: number | null;
  selFrosting: number | null;
  selTopping: number | null;
  bakedCount: number;
  streak: number;
  lastCallout: string;
  calloutTimer: number;
}

export class CookieGame extends BaseGame {
  private chefs: Record<string, ChefState> = {};
  private orderSeq = 0;

  private newOrder(): CookieOrder {
    this.orderSeq += 1;
    return {
      id: this.orderSeq,
      shape: randInt(0, 3),
      frosting: randInt(0, 3),
      topping: randInt(0, 3),
    };
  }

  protected onInit(): void {
    this.hudMessage = 'Match your Cookie Order: Shape + Frosting + Topping → BAKE!';
    for (const p of this.players) {
      this.chefs[p.id] = {
        playerId: p.id,
        order: this.newOrder(),
        selShape: null,
        selFrosting: null,
        selTopping: null,
        bakedCount: 0,
        streak: 0,
        lastCallout: '',
        calloutTimer: 0,
      };
      this.playerStatus[p.id] = 'Assemble & BAKE!';
    }
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const c = this.chefs[playerId];
    if (!c) return;

    if (packet.type === 'select') {
      const slot = String(packet.slot || '');
      const val = clamp(Math.round(safeNumber(packet.value, 0)), 0, 3);
      if (slot === 'shape') c.selShape = val;
      else if (slot === 'frosting') c.selFrosting = val;
      else if (slot === 'topping') c.selTopping = val;
      this.emitSound('pop', 1.0 + val * 0.08);
      return;
    }

    if (packet.type === 'bake' || packet.type === 'action') {
      const shape = packet.shape !== undefined ? clamp(Math.round(safeNumber(packet.shape, -1)), 0, 3) : c.selShape;
      const frosting =
        packet.frosting !== undefined ? clamp(Math.round(safeNumber(packet.frosting, -1)), 0, 3) : c.selFrosting;
      const topping =
        packet.topping !== undefined ? clamp(Math.round(safeNumber(packet.topping, -1)), 0, 3) : c.selTopping;

      if (shape === c.order.shape && frosting === c.order.frosting && topping === c.order.topping) {
        c.bakedCount += 1;
        c.streak += 1;
        const pts = 85 + Math.min(4, c.streak - 1) * 20;
        this.addScore(playerId, pts);
        c.lastCallout = c.streak >= 3 ? `CHEF STREAK x${c.streak}! +${pts} 🍪` : `DELICIOUS! +${pts}`;
        c.calloutTimer = 1.1;
        c.order = this.newOrder();
        c.selShape = null;
        c.selFrosting = null;
        c.selTopping = null;
        this.playerStatus[playerId] = `Baked ${c.bakedCount}! Next order ready!`;
        this.emitSound('bell');
      } else {
        c.streak = 0;
        c.lastCallout = 'WRONG RECIPE! Try again!';
        c.calloutTimer = 1.0;
        c.selShape = null;
        c.selFrosting = null;
        c.selTopping = null;
        this.playerStatus[playerId] = 'Oops! Check TV or Phone order!';
        this.emitSound('wrong');
      }
    }
  }

  protected onTick(dt: number): void {
    for (const c of Object.values(this.chefs)) {
      if (c.calloutTimer > 0) {
        c.calloutTimer = Math.max(0, c.calloutTimer - dt);
        if (c.calloutTimer === 0) c.lastCallout = '';
      }
    }
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    if (!pulse) return;
    const c = this.chefs[botId];
    if (!c) return;
    if (c.selShape === null) {
      this.handleInput(botId, { type: 'select', slot: 'shape', value: c.order.shape });
    } else if (c.selFrosting === null) {
      this.handleInput(botId, { type: 'select', slot: 'frosting', value: c.order.frosting });
    } else if (c.selTopping === null) {
      this.handleInput(botId, { type: 'select', slot: 'topping', value: c.order.topping });
    } else if (Math.random() < 0.7) {
      this.handleInput(botId, { type: 'bake' });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const c = this.chefs[playerId];
    return `${this.scores[playerId] ?? 0} pts · ${c?.bakedCount ?? 0} Cookies Baked`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      shapes: COOKIE_SHAPES,
      frostings: COOKIE_FROSTINGS,
      toppings: COOKIE_TOPPINGS,
      chefs: this.players.map((p) => {
        const c = this.chefs[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          order: c.order,
          selShape: c.selShape,
          selFrosting: c.selFrosting,
          selTopping: c.selTopping,
          bakedCount: c.bakedCount,
          streak: c.streak,
          lastCallout: c.lastCallout,
        };
      }),
    };
  }
}
