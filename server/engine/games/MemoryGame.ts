import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, randInt, safeNumber } from '../BaseGame.js';

interface MemoryPlayer {
  playerId: string;
  progress: number;
  bestProgressThisRound: number;
  completedRound: boolean;
  mistakes: number;
  roundsCleared: number;
  lastFlashPad: number | null;
  flashTimer: number;
}

/**
 * Round pacing. All five rounds must fit inside the game clock (78 s in the catalogue) even when a
 * player never clears a round and every repeat timer runs out:
 *   sum over L = 3..7 of (0.6 + 0.7 L  +  4.5 + 1.0 L  +  1.3) = 74.5 s.
 * (It used to need ~84 s against a 60 s clock, so round 5 was cut off or never reached.)
 */
const WATCH_LEAD_IN = 0.6;
const WATCH_LIT = 0.5;
const WATCH_GAP = 0.2;
const REPEAT_BASE = 4.5;
const REPEAT_PER_NOTE = 1.0;
const BETWEEN_ROUNDS = 1.3;

export class MemoryGame extends BaseGame {
  private memPlayers: Record<string, MemoryPlayer> = {};
  private round = 1;
  private readonly maxRounds = 5;
  private sequence: number[] = [];
  private memPhase: 'watch' | 'repeat' | 'between' = 'watch';
  private showIdx = 0;
  private showTimer = WATCH_LEAD_IN;
  private litPad: number | null = null;
  private repeatTimer = 9.0;
  private finishOrder: string[] = [];

  protected onInit(): void {
    for (const p of this.players) {
      this.memPlayers[p.id] = {
        playerId: p.id,
        progress: 0,
        bestProgressThisRound: 0,
        completedRound: false,
        mistakes: 0,
        roundsCleared: 0,
        lastFlashPad: null,
        flashTimer: 0,
      };
    }
    this.startRound(1);
  }

  private startRound(r: number): void {
    this.round = r;
    this.memPhase = 'watch';
    this.showIdx = 0;
    this.showTimer = WATCH_LEAD_IN;
    this.litPad = null;
    this.finishOrder = [];
    const seqLen = 2 + r; // 3, 4, 5, 6, 7 notes
    if (r === 1) {
      this.sequence = Array.from({ length: seqLen }, () => randInt(0, 3));
    } else {
      // Build upon previous sequence (classic Simon!)
      while (this.sequence.length < seqLen) {
        this.sequence.push(randInt(0, 3));
      }
    }

    for (const mp of Object.values(this.memPlayers)) {
      mp.progress = 0;
      mp.bestProgressThisRound = 0;
      mp.completedRound = false;
      this.playerStatus[mp.playerId] = `Round ${r}/${this.maxRounds} · WATCH THE TV!`;
    }
    this.hudMessage = `Round ${r}/${this.maxRounds} — Watch the ${this.sequence.length} Musical Toy Bells!`;
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    if (this.memPhase !== 'repeat') return;
    if (packet.type !== 'pad' && packet.type !== 'action') return;
    const mp = this.memPlayers[playerId];
    if (!mp || mp.completedRound) return;

    const pad = clamp(Math.round(safeNumber(packet.pad, 0)), 0, 3);
    mp.lastFlashPad = pad;
    mp.flashTimer = 0.25;

    const expected = this.sequence[mp.progress];
    if (pad === expected) {
      mp.progress += 1;
      if (mp.progress > mp.bestProgressThisRound) {
        mp.bestProgressThisRound = mp.progress;
        this.addScore(playerId, 15);
      }
      this.emitSound('bell', 0.85 + pad * 0.2);

      if (mp.progress >= this.sequence.length) {
        mp.completedRound = true;
        mp.roundsCleared += 1;
        this.finishOrder.push(playerId);
        const speedBonus = Math.max(0, 50 - (this.finishOrder.length - 1) * 8);
        const pts = 70 + this.round * 20 + speedBonus;
        this.addScore(playerId, pts);
        this.playerStatus[playerId] = `CLEARED! +${pts} 🔔`;
        this.emitSound('cheer');
      } else {
        this.playerStatus[playerId] = `${mp.progress}/${this.sequence.length} matched!`;
      }
    } else {
      mp.progress = 0;
      mp.mistakes += 1;
      this.playerStatus[playerId] = 'Oops! Restart pattern from #1!';
      this.emitSound('wrong');
    }
  }

  protected onTick(dt: number): void {
    for (const mp of Object.values(this.memPlayers)) {
      if (mp.flashTimer > 0) {
        mp.flashTimer = Math.max(0, mp.flashTimer - dt);
        if (mp.flashTimer === 0) mp.lastFlashPad = null;
      }
    }

    if (this.memPhase === 'watch') {
      this.showTimer -= dt;
      if (this.showTimer <= 0) {
        // Timers carry their overshoot (+=) so the show takes the same time at any tick rate.
        if (this.litPad !== null) {
          // Gap between flashes
          this.litPad = null;
          this.showTimer += WATCH_GAP;
          return;
        }
        if (this.showIdx < this.sequence.length) {
          this.litPad = this.sequence[this.showIdx];
          this.emitSound('bell', 0.85 + this.litPad * 0.2);
          this.showIdx += 1;
          this.showTimer += WATCH_LIT;
        } else {
          this.memPhase = 'repeat';
          this.repeatTimer = REPEAT_BASE + this.sequence.length * REPEAT_PER_NOTE;
          this.hudMessage = `YOUR TURN! Repeat all ${this.sequence.length} bells on your phone!`;
          for (const mp of Object.values(this.memPlayers)) {
            this.playerStatus[mp.playerId] = `Repeat ${this.sequence.length} bells!`;
          }
          this.emitSound('go');
        }
      }
      return;
    }

    if (this.memPhase === 'repeat') {
      this.repeatTimer -= dt;
      // Only connected phones can hold the round open (a dropped phone can never clear it).
      const waitingOn = Object.values(this.memPlayers).filter((m) => this.playerMap.get(m.playerId)?.connected !== false);
      const allCleared = waitingOn.length > 0 && waitingOn.every((m) => m.completedRound);
      if (allCleared || this.repeatTimer <= 0) {
        this.memPhase = 'between';
        this.showTimer = BETWEEN_ROUNDS;
        this.hudMessage = `${this.finishOrder.length}/${this.players.length} players nailed the melody!`;
      }
      return;
    }

    if (this.memPhase === 'between') {
      this.showTimer -= dt;
      if (this.showTimer <= 0) {
        if (this.round >= this.maxRounds) {
          this.forceFinish();
        } else {
          this.startRound(this.round + 1);
        }
      }
    }
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    if (this.memPhase !== 'repeat' || !pulse) return;
    const mp = this.memPlayers[botId];
    if (!mp || mp.completedRound) return;
    const correct = this.sequence[mp.progress];
    const pad = Math.random() < 0.86 ? correct : randInt(0, 3);
    this.handleInput(botId, { type: 'pad', pad });
  }

  protected getPlayerStatText(playerId: string): string {
    const mp = this.memPlayers[playerId];
    return `${this.scores[playerId] ?? 0} pts · ${mp?.roundsCleared ?? 0}/${this.maxRounds} Melodies`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      round: this.round,
      maxRounds: this.maxRounds,
      memPhase: this.memPhase,
      litPad: this.litPad,
      sequenceLength: this.sequence.length,
      repeatTimer: Number(Math.max(0, this.repeatTimer).toFixed(1)),
      players: this.players.map((p) => {
        const mp = this.memPlayers[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          progress: mp.progress,
          completedRound: mp.completedRound,
          lastFlashPad: mp.lastFlashPad,
        };
      }),
    };
  }
}
