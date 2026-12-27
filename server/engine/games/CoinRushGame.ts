import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, randRange, safeNumber } from '../BaseGame.js';
import { arenaDir, arenaDist, arenaStepX, arenaStepY } from './arenaGeometry.js';

/**
 * Sizes and speeds are in ARENA UNITS (see arenaGeometry.ts): isotropic on the TV, and the
 * renderer draws tokens / loot at exactly these radii, so "touching" on screen means touching here.
 */
export const COINRUSH_PLAYER_RADIUS = 0.028;
export const COINRUSH_ITEM_RADIUS = 0.018;
const PICKUP_DIST = COINRUSH_PLAYER_RADIUS + COINRUSH_ITEM_RADIUS;
const BUMP_DIST = COINRUSH_PLAYER_RADIUS * 2;
const RUN_SPEED = 0.35;
const BOOST_SPEED = 0.6;

interface Runner {
  playerId: string;
  x: number;
  y: number;
  ix: number;
  iy: number;
  boostCd: number;
  boostTimer: number;
  frozenTimer: number;
  coinsPicked: number;
}

interface LootItem {
  id: number;
  x: number;
  y: number;
  kind: 'coin' | 'ruby' | 'chest' | 'ice';
  ttl: number;
}

export class CoinRushGame extends BaseGame {
  private runners: Record<string, Runner> = {};
  private items: LootItem[] = [];
  private itemSeq = 0;
  private spawnTimer = 0;

  protected onInit(): void {
    this.hudMessage = 'Grab Gold Coins & Ruby Gems! Avoid Blue Ice Traps!';
    const n = this.players.length;
    this.players.forEach((p, idx) => {
      const ang = (idx / n) * Math.PI * 2;
      this.runners[p.id] = {
        playerId: p.id,
        x: 0.5 + Math.cos(ang) * 0.25,
        y: 0.5 + Math.sin(ang) * 0.25,
        ix: 0,
        iy: 0,
        boostCd: 0,
        boostTimer: 0,
        frozenTimer: 0,
        coinsPicked: 0,
      };
      this.playerStatus[p.id] = 'Collect treasure!';
    });

    for (let i = 0; i < 12; i++) this.spawnItem('coin');
    this.spawnItem('ruby');
    this.spawnItem('ice');
  }

  private spawnItem(forcedKind?: LootItem['kind']): void {
    if (this.items.length >= 28) return;
    this.itemSeq += 1;
    const roll = Math.random();
    const kind: LootItem['kind'] =
      forcedKind ?? (roll < 0.64 ? 'coin' : roll < 0.82 ? 'ruby' : roll < 0.9 ? 'chest' : 'ice');
    this.items.push({
      id: this.itemSeq,
      x: randRange(0.1, 0.9),
      y: randRange(0.12, 0.88),
      kind,
      ttl: kind === 'ice' ? 9 : 14,
    });
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const r = this.runners[playerId];
    if (!r) return;
    if (packet.type === 'move') {
      const x = clamp(safeNumber(packet.x, 0), -1, 1);
      const y = clamp(safeNumber(packet.y, 0), -1, 1);
      const mag = Math.hypot(x, y);
      r.ix = mag > 1 ? x / mag : x;
      r.iy = mag > 1 ? y / mag : y;
    } else if (packet.type === 'action' && r.boostCd <= 0 && r.frozenTimer <= 0) {
      r.boostTimer = 0.65;
      r.boostCd = 2.4;
      this.emitSound('whoosh');
    }
  }

  protected onTick(dt: number): void {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnItem();
      if (this.elapsed > this.duration * 0.6) this.spawnItem(); // Fever gold rain!
      this.spawnTimer = 0.55;
    }

    const list = Object.values(this.runners);
    for (const r of list) {
      if (r.boostCd > 0) r.boostCd = Math.max(0, r.boostCd - dt);
      if (r.boostTimer > 0) r.boostTimer = Math.max(0, r.boostTimer - dt);
      if (r.frozenTimer > 0) {
        r.frozenTimer = Math.max(0, r.frozenTimer - dt);
        continue;
      }

      const speed = r.boostTimer > 0 ? BOOST_SPEED : RUN_SPEED;
      r.x = clamp(r.x + arenaStepX(r.ix * speed, dt), 0.06, 0.94);
      r.y = clamp(r.y + arenaStepY(r.iy * speed, dt), 0.08, 0.92);
    }

    // Boost bump steals a coin
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const dist = arenaDist(a.x - b.x, a.y - b.y);
        if (dist < BUMP_DIST) {
          if (a.boostTimer > 0 && b.boostTimer <= 0 && (this.scores[b.playerId] ?? 0) >= 10) {
            this.addScore(b.playerId, -10);
            this.addScore(a.playerId, 10);
            a.boostTimer = 0;
            this.emitSound('hit');
          } else if (b.boostTimer > 0 && a.boostTimer <= 0 && (this.scores[a.playerId] ?? 0) >= 10) {
            this.addScore(a.playerId, -10);
            this.addScore(b.playerId, 10);
            b.boostTimer = 0;
            this.emitSound('hit');
          }
        }
      }
    }

    // Item pickup
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.ttl -= dt;
      if (it.ttl <= 0) {
        this.items.splice(i, 1);
        continue;
      }
      for (const r of list) {
        if (arenaDist(r.x - it.x, r.y - it.y) < PICKUP_DIST) {
          if (it.kind === 'ice') {
            r.frozenTimer = 1.1;
            this.playerStatus[r.playerId] = 'CHILLED! ❄️';
            this.emitSound('wrong');
          } else {
            const val = it.kind === 'coin' ? 10 : it.kind === 'ruby' ? 35 : 65;
            this.addScore(r.playerId, val);
            r.coinsPicked += 1;
            this.playerStatus[r.playerId] = it.kind === 'chest' ? 'JACKPOT +65!' : `+${val}`;
            this.emitSound('coin');
          }
          this.items.splice(i, 1);
          break;
        }
      }
    }
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    const r = this.runners[botId];
    if (!r || r.frozenTimer > 0) return;
    let best: LootItem | null = null;
    let bestScore = -999;
    for (const it of this.items) {
      if (it.kind === 'ice') continue;
      const d = arenaDist(it.x - r.x, it.y - r.y);
      const weight = it.kind === 'chest' ? 3 : it.kind === 'ruby' ? 2 : 1;
      const sc = weight - d * 3;
      if (sc > bestScore) {
        bestScore = sc;
        best = it;
      }
    }
    if (best) {
      const dir = arenaDir(best.x - r.x, best.y - r.y);
      r.ix = dir.x;
      r.iy = dir.y;
      if (pulse && best.kind !== 'coin' && r.boostCd <= 0 && Math.random() < 0.5) {
        this.handleInput(botId, { type: 'action' });
      }
    }
  }

  /** A phone that drops can never send its stick release: stop its runner instead of running on. */
  public override updatePlayerConnection(playerId: string, connected: boolean): void {
    super.updatePlayerConnection(playerId, connected);
    const r = this.runners[playerId];
    if (r && !connected) {
      r.ix = 0;
      r.iy = 0;
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const r = this.runners[playerId];
    return `${this.scores[playerId] ?? 0} pts · ${r?.coinsPicked ?? 0} Treasures`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      fever: this.elapsed > this.duration * 0.6,
      playerRadius: COINRUSH_PLAYER_RADIUS,
      itemRadius: COINRUSH_ITEM_RADIUS,
      items: this.items.map((it) => ({
        id: it.id,
        x: Number(it.x.toFixed(3)),
        y: Number(it.y.toFixed(3)),
        kind: it.kind,
      })),
      runners: this.players.map((p) => {
        const r = this.runners[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          x: Number(r.x.toFixed(3)),
          y: Number(r.y.toFixed(3)),
          boosting: r.boostTimer > 0,
          frozen: r.frozenTimer > 0,
        };
      }),
    };
  }
}
