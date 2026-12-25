import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, pickRandom, randRange } from '../BaseGame.js';

interface CatchSpecies {
  name: string;
  emoji: string;
  points: number;
  pullStrength: number;
  weight: number;
}

const SPECIES: CatchSpecies[] = [
  { name: 'Snow Minnow', emoji: '🐟', points: 45, pullStrength: 0.25, weight: 32 },
  { name: 'Rainbow Trout', emoji: '🐠', points: 90, pullStrength: 0.42, weight: 32 },
  { name: 'Golden Koi', emoji: '🐡', points: 150, pullStrength: 0.58, weight: 20 },
  { name: 'Holiday Narwhal', emoji: '🦄', points: 240, pullStrength: 0.72, weight: 10 },
  { name: 'Soggy Boot', emoji: '🥾', points: 15, pullStrength: 0.18, weight: 6 },
];

function pickSpecies(): CatchSpecies {
  const total = SPECIES.reduce((s, x) => s + x.weight, 0);
  let r = Math.random() * total;
  for (const sp of SPECIES) {
    r -= sp.weight;
    if (r <= 0) return sp;
  }
  return SPECIES[0];
}

/** Per-step probability for a bot action tuned as `per50ms` on the old 20 Hz loop, for any tick length. */
function botChance(per50ms: number, dt: number): boolean {
  return Math.random() < 1 - Math.pow(1 - per50ms, dt / 0.05);
}

interface Angler {
  playerId: string;
  state: 'idle' | 'waiting' | 'bite' | 'reeling' | 'caught';
  timer: number;
  species: CatchSpecies | null;
  reelProgress: number; // 0..100
  tension: number; // 0..100
  catches: number;
  biggestCatch: string;
  lastBanner: string;
}

export class FishingGame extends BaseGame {
  private anglers: Record<string, Angler> = {};
  private pondFish: Array<{ x: number; y: number; vx: number; vy: number; size: number }> = [];

  protected onInit(): void {
    this.hudMessage = 'Cast your line, YANK on BITE!, then tap REEL!';
    for (const p of this.players) {
      this.anglers[p.id] = {
        playerId: p.id,
        state: 'idle',
        timer: 0,
        species: null,
        reelProgress: 0,
        tension: 0,
        catches: 0,
        biggestCatch: 'None',
        lastBanner: '',
      };
      this.playerStatus[p.id] = 'Tap CAST to start fishing!';
    }
    for (let i = 0; i < 8; i++) {
      this.pondFish.push({
        x: randRange(0.2, 0.8),
        y: randRange(0.25, 0.75),
        vx: randRange(-0.08, 0.08),
        vy: randRange(-0.05, 0.05),
        size: randRange(0.7, 1.5),
      });
    }
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const a = this.anglers[playerId];
    if (!a) return;
    const t = packet.type;
    if (t !== 'cast' && t !== 'yank' && t !== 'reel' && t !== 'action') return;

    if (a.state === 'idle') {
      a.state = 'waiting';
      a.timer = randRange(1.4, 3.6);
      a.lastBanner = 'CAST!';
      this.playerStatus[playerId] = 'Waiting for a bite...';
      this.emitSound('splash');
      return;
    }

    if (a.state === 'waiting') {
      // Early or extra rod movement while waiting is harmless: the bite timer is never pushed back.
      // (Motion controls send an action on every rod movement, so this must not be able to starve a player.)
      a.lastBanner = 'No bite yet… hold steady!';
      return;
    }

    if (a.state === 'bite') {
      a.state = 'reeling';
      a.reelProgress = 22;
      a.tension = 20;
      a.lastBanner = 'HOOKED! TAP REEL!';
      this.playerStatus[playerId] = 'HOOKED! Tap REEL smoothly!';
      this.emitSound('hit');
      return;
    }

    if (a.state === 'reeling' && a.species) {
      a.reelProgress = Math.min(100, a.reelProgress + 19 - a.species.pullStrength * 6);
      a.tension = Math.min(100, a.tension + 14 + a.species.pullStrength * 8);
      this.emitSound('pop', 1.1);

      if (a.tension >= 100) {
        // Line snapped!
        a.state = 'idle';
        a.species = null;
        a.lastBanner = 'LINE SNAPPED! 💦';
        this.playerStatus[playerId] = 'Line snapped! Cast again!';
        this.emitSound('wrong');
        return;
      }

      if (a.reelProgress >= 100) {
        const sp = a.species;
        a.catches += 1;
        this.addScore(playerId, sp.points);
        a.biggestCatch = `${sp.emoji} ${sp.name}`;
        a.lastBanner = `CAUGHT ${sp.emoji} +${sp.points}!`;
        a.state = 'caught';
        a.timer = 1.3;
        this.playerStatus[playerId] = `Caught ${sp.name}! (+${sp.points})`;
        this.emitSound(sp.points >= 150 ? 'strike' : 'cheer');
      }
    }
  }

  protected onTick(dt: number): void {
    // Animate ambient silhouettes
    for (const f of this.pondFish) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.x < 0.18 || f.x > 0.82) f.vx *= -1;
      if (f.y < 0.22 || f.y > 0.78) f.vy *= -1;
    }

    for (const a of Object.values(this.anglers)) {
      if (a.state === 'waiting') {
        a.timer -= dt;
        if (a.timer <= 0) {
          a.state = 'bite';
          a.species = pickSpecies();
          a.timer = 1.85;
          a.lastBanner = 'BITE!! YANK NOW! 🎣';
          this.playerStatus[a.playerId] = 'BITE!! YANK NOW!';
          this.emitSound('bell');
        }
      } else if (a.state === 'bite') {
        a.timer -= dt;
        if (a.timer <= 0) {
          a.state = 'idle';
          a.species = null;
          a.lastBanner = 'GOT AWAY!';
          this.playerStatus[a.playerId] = 'Too slow! Tap CAST again!';
          this.emitSound('wrong');
        }
      } else if (a.state === 'reeling' && a.species) {
        a.tension = Math.max(0, a.tension - dt * 36);
        a.reelProgress = Math.max(0, a.reelProgress - dt * (10 + a.species.pullStrength * 14));
        if (a.reelProgress <= 0) {
          a.state = 'idle';
          a.species = null;
          a.lastBanner = 'ESCAPED!';
          this.playerStatus[a.playerId] = 'Fish escaped! Cast again!';
        }
      } else if (a.state === 'caught') {
        a.timer -= dt;
        if (a.timer <= 0) {
          a.state = 'idle';
          a.species = null;
          this.playerStatus[a.playerId] = 'Tap CAST for another catch!';
        }
      }
    }
  }

  protected onBotStep(botId: string, dt: number, pulse: boolean): void {
    const a = this.anglers[botId];
    if (!a) return;
    if (a.state === 'idle' && pulse) {
      this.handleInput(botId, { type: 'cast' });
    } else if (a.state === 'bite' && botChance(0.35, dt)) {
      this.handleInput(botId, { type: 'yank' });
    } else if (a.state === 'reeling' && a.tension < 72 && botChance(0.32, dt)) {
      this.handleInput(botId, { type: 'reel' });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const a = this.anglers[playerId];
    return `${this.scores[playerId] ?? 0} pts · ${a?.catches ?? 0} Caught`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      pondFish: this.pondFish.map((f) => ({
        x: Number(f.x.toFixed(3)),
        y: Number(f.y.toFixed(3)),
        vx: Number(f.vx.toFixed(3)),
        size: Number(f.size.toFixed(2)),
      })),
      anglers: this.players.map((p) => {
        const a = this.anglers[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          state: a.state,
          reelProgress: Math.round(a.reelProgress),
          tension: Math.round(a.tension),
          catches: a.catches,
          lastBanner: a.lastBanner,
          speciesEmoji: a.species?.emoji ?? null,
        };
      }),
    };
  }
}
