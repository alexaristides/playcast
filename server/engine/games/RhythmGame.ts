import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, safeNumber } from '../BaseGame.js';

interface BeatNote {
  id: number;
  lane: 0 | 1 | 2;
  y: number; // 0 (top) -> 0.84 (hit line) -> 1.05 (miss)
  isGolden: boolean;
  hitBy: Set<string>;
}

interface Dancer {
  playerId: string;
  combo: number;
  maxCombo: number;
  perfects: number;
  lastJudge: string;
  judgeTimer: number;
  danceAnim: number;
}

const PATTERN: Array<0 | 1 | 2> = [0, 1, 2, 1, 0, 0, 2, 1, 2, 0, 1, 2, 1, 1, 0, 2];

export class RhythmGame extends BaseGame {
  private dancers: Record<string, Dancer> = {};
  private notes: BeatNote[] = [];
  private noteSeq = 0;
  private spawnTimer = 0.6;
  private patternIdx = 0;
  private readonly hitLineY = 0.84;

  protected onInit(): void {
    this.hudMessage = 'Hit LEFT · CENTER · RIGHT on the glowing beat bar!';
    for (const p of this.players) {
      this.dancers[p.id] = {
        playerId: p.id,
        combo: 0,
        maxCombo: 0,
        perfects: 0,
        lastJudge: '',
        judgeTimer: 0,
        danceAnim: 0,
      };
      this.playerStatus[p.id] = 'Feel the beat!';
    }
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    if (packet.type !== 'lane' && packet.type !== 'pad' && packet.type !== 'action') return;
    const d = this.dancers[playerId];
    if (!d) return;

    const lane = clamp(Math.round(safeNumber(packet.lane, 1)), 0, 2) as 0 | 1 | 2;

    // Find closest unhit note in this lane, with each note where this player saw it when they
    // tapped (the picture reaches their TV late, and the tap takes time to get here).
    const seenBack = this.noteSpeed() * this.lagFor(playerId);
    let best: BeatNote | null = null;
    let bestErr = 999;
    for (const n of this.notes) {
      if (n.lane !== lane || n.hitBy.has(playerId)) continue;
      const err = Math.abs(n.y - seenBack - this.hitLineY);
      if (err < bestErr) {
        bestErr = err;
        best = n;
      }
    }

    if (!best || bestErr > 0.16) {
      d.combo = 0;
      d.lastJudge = 'MISS';
      d.judgeTimer = 0.55;
      this.emitSound('wrong');
      return;
    }

    best.hitBy.add(playerId);
    d.combo += 1;
    d.maxCombo = Math.max(d.maxCombo, d.combo);
    d.danceAnim = 0.35;

    const mult = d.combo >= 12 ? 3 : d.combo >= 6 ? 2 : 1;
    const goldenMult = best.isGolden ? 2 : 1;

    if (bestErr <= 0.06) {
      d.perfects += 1;
      const pts = 30 * mult * goldenMult;
      this.addScore(playerId, pts);
      d.lastJudge = mult >= 3 ? `FEVER PERFECT! +${pts}` : `PERFECT! +${pts}`;
      this.emitSound('bell', 0.9 + lane * 0.2);
    } else {
      const pts = 18 * mult * goldenMult;
      this.addScore(playerId, pts);
      d.lastJudge = `GOOD +${pts}`;
      this.emitSound('pop', 0.9 + lane * 0.15);
    }
    d.judgeTimer = 0.65;
    this.playerStatus[playerId] = d.combo >= 6 ? `🔥 ${d.combo}x Combo!` : `${d.lastJudge}`;
  }

  /** How fast the notes fall right now, in lane heights per second. */
  private noteSpeed(): number {
    return 0.42 + (this.elapsed / this.duration) * 0.22;
  }

  protected onTick(dt: number): void {
    const progress = this.elapsed / this.duration;
    const noteSpeed = this.noteSpeed();
    const spawnInterval = Math.max(0.38, 0.78 - progress * 0.34);

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = spawnInterval;
      this.noteSeq += 1;
      const lane = PATTERN[this.patternIdx % PATTERN.length];
      this.patternIdx += 1;
      this.notes.push({
        id: this.noteSeq,
        lane,
        y: 0.04,
        isGolden: this.noteSeq % 7 === 0,
        hitBy: new Set(),
      });
    }

    for (let i = this.notes.length - 1; i >= 0; i--) {
      const n = this.notes[i];
      n.y += noteSpeed * dt;
      // A note stays hittable a moment after it leaves the lane, for taps that are still on their way.
      if (n.y > 1.04 + noteSpeed * this.maxLag((id) => !n.hitBy.has(id))) {
        // Players who missed lose combo
        for (const d of Object.values(this.dancers)) {
          if (!n.hitBy.has(d.playerId) && d.combo > 0) {
            d.combo = 0;
          }
        }
        this.notes.splice(i, 1);
      }
    }

    for (const d of Object.values(this.dancers)) {
      if (d.judgeTimer > 0) {
        d.judgeTimer = Math.max(0, d.judgeTimer - dt);
        if (d.judgeTimer === 0) d.lastJudge = '';
      }
      if (d.danceAnim > 0) d.danceAnim = Math.max(0, d.danceAnim - dt);
    }

    this.hudMessage =
      progress > 0.65 ? '🎵 FEVER TEMPO! Keep the holiday groove alive!' : '🎵 Jingle Beat Jam — Tap on the glowing line!';
  }

  protected onBotStep(botId: string, dt: number, _pulse: boolean): void {
    // Tuned as "48% per tick at 20 Hz"; expressed per second so bots play the same at any tick rate.
    const tapChance = 1 - Math.pow(1 - 0.48, dt / 0.05);
    for (const n of this.notes) {
      if (n.hitBy.has(botId)) continue;
      if (Math.abs(n.y - this.hitLineY) < 0.08 && Math.random() < tapChance) {
        this.handleInput(botId, { type: 'lane', lane: n.lane });
        return;
      }
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const d = this.dancers[playerId];
    return `${this.scores[playerId] ?? 0} pts · Max ${d?.maxCombo ?? 0}x · ${d?.perfects ?? 0} Perfects`;
  }

  protected serializeState(): Record<string, unknown> {
    return {
      hitLineY: this.hitLineY,
      fever: this.elapsed > this.duration * 0.65,
      notes: this.notes.map((n) => ({
        id: n.id,
        lane: n.lane,
        y: Number(n.y.toFixed(3)),
        isGolden: n.isGolden,
      })),
      dancers: this.players.map((p) => {
        const d = this.dancers[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          combo: d.combo,
          lastJudge: d.lastJudge,
          dancing: d.danceAnim > 0,
        };
      }),
    };
  }
}
