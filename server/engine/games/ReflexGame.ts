import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, pickRandom, randRange } from '../BaseGame.js';

interface Duelist {
  playerId: string;
  reactedMs: number | null;
  foul: boolean;
  roundWins: number;
  bestMs: number;
}

const FAKEOUTS = ['🦆 Just a rubber duck...', '❄️ Falling snowflake...', '🐧 Penguin waddling by...', '🍪 Smells like cookies...'];

export class ReflexGame extends BaseGame {
  private duelists: Record<string, Duelist> = {};
  private round = 1;
  private readonly maxRounds = 5;
  private duelPhase: 'ready' | 'wait' | 'draw' | 'reveal' = 'ready';
  private phaseTimer = 1.4;
  private drawElapsed = 0;
  private fakeoutTimer = 1.2;
  private fakeoutBanner = '';
  private reactionOrder: string[] = [];

  protected onInit(): void {
    for (const p of this.players) {
      this.duelists[p.id] = {
        playerId: p.id,
        reactedMs: null,
        foul: false,
        roundWins: 0,
        bestMs: 9999,
      };
    }
    this.setupRound(1);
  }

  private setupRound(r: number): void {
    this.round = r;
    this.duelPhase = 'ready';
    this.phaseTimer = 1.2;
    this.drawElapsed = 0;
    this.fakeoutBanner = '';
    this.reactionOrder = [];
    for (const d of Object.values(this.duelists)) {
      d.reactedMs = null;
      d.foul = false;
      this.playerStatus[d.playerId] = `Round ${r}/${this.maxRounds} · HOLD STILL...`;
    }
    this.hudMessage = `Round ${r}/${this.maxRounds} — Hands steady! Do NOT tap early!`;
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    if (packet.type !== 'draw' && packet.type !== 'action') return;
    const d = this.duelists[playerId];
    if (!d || d.foul || d.reactedMs !== null) return;

    if (this.duelPhase === 'wait' || this.duelPhase === 'ready') {
      d.foul = true;
      this.playerStatus[playerId] = 'FALSE START! Slip! ❄️';
      this.emitSound('wrong');
      return;
    }

    if (this.duelPhase === 'draw') {
      const ms = Math.max(45, Math.round(this.drawElapsed * 1000));
      d.reactedMs = ms;
      d.bestMs = Math.min(d.bestMs, ms);
      this.reactionOrder.push(playerId);
      const place = this.reactionOrder.length;
      const tierPts = Math.max(25, 130 - (place - 1) * 20);
      const speedBonus = Math.max(0, Math.round((700 - ms) / 15));
      this.addScore(playerId, tierPts + speedBonus);
      if (place === 1) {
        d.roundWins += 1;
        this.emitSound('strike');
      } else {
        this.emitSound('hit');
      }
      this.playerStatus[playerId] = `#${place} · ${ms} ms!`;
    }
  }

  protected onTick(dt: number): void {
    if (this.duelPhase === 'ready') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.duelPhase = 'wait';
        this.phaseTimer = randRange(2.1, 4.4);
        this.fakeoutTimer = randRange(0.9, 1.8);
      }
      return;
    }

    if (this.duelPhase === 'wait') {
      this.phaseTimer -= dt;
      this.fakeoutTimer -= dt;
      if (this.fakeoutTimer <= 0 && this.phaseTimer > 0.7 && !this.fakeoutBanner) {
        this.fakeoutBanner = pickRandom(FAKEOUTS);
        this.emitSound('pop', 0.8);
      }
      if (this.phaseTimer <= 0) {
        this.duelPhase = 'draw';
        this.drawElapsed = 0;
        this.fakeoutBanner = '';
        this.hudMessage = '⚡ DRAW!! TAP NOW!! ⚡';
        for (const d of Object.values(this.duelists)) {
          if (!d.foul) this.playerStatus[d.playerId] = '⚡ DRAW NOW!! ⚡';
        }
        this.emitSound('go');
      }
      return;
    }

    if (this.duelPhase === 'draw') {
      this.drawElapsed += dt;
      const allDone = Object.values(this.duelists).every((d) => d.foul || d.reactedMs !== null);
      if (allDone || this.drawElapsed >= 2.6) {
        this.duelPhase = 'reveal';
        this.phaseTimer = 1.9;
        const fastest = this.reactionOrder[0];
        if (fastest) {
          const name = this.playerMap.get(fastest)?.name ?? 'Winner';
          this.hudMessage = `⚡ ${name} was fastest (${this.duelists[fastest].reactedMs} ms)!`;
        } else {
          this.hudMessage = 'Nobody drew in time!';
        }
      }
      return;
    }

    if (this.duelPhase === 'reveal') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        if (this.round >= this.maxRounds) {
          this.forceFinish();
        } else {
          this.setupRound(this.round + 1);
        }
      }
    }
  }

  protected onBotStep(botId: string, _dt: number, _pulse: boolean): void {
    const d = this.duelists[botId];
    if (!d || d.foul || d.reactedMs !== null) return;
    if (this.duelPhase === 'wait' && this.fakeoutBanner && Math.random() < 0.012) {
      // Occasional hilarious bot fake-out slip!
      this.handleInput(botId, { type: 'draw' });
    } else if (this.duelPhase === 'draw' && this.drawElapsed > 0.22 && Math.random() < 0.32) {
      this.handleInput(botId, { type: 'draw' });
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const d = this.duelists[playerId];
    const best = d && d.bestMs < 9000 ? `${d.bestMs}ms best` : 'No draw';
    return `${this.scores[playerId] ?? 0} pts · ${best}`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      round: this.round,
      maxRounds: this.maxRounds,
      duelPhase: this.duelPhase,
      fakeoutBanner: this.fakeoutBanner,
      duelists: this.players.map((p) => {
        const d = this.duelists[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          reactedMs: d.reactedMs,
          foul: d.foul,
          roundWins: d.roundWins,
        };
      }),
    };
  }
}
