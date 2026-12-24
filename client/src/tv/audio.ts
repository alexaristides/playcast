import type { GameSoundCue } from '@shared/types';

class PlaycastAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastCueId = -1;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmStep = 0;

  public setMuted(m: boolean): void {
    this.muted = m;
    if (m) this.stopLobbyBgm();
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'triangle', gainVal = 0.14, delay = 0): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playCue(cue: GameSoundCue | null | undefined): void {
    if (!cue || cue.id === this.lastCueId || this.muted) return;
    this.lastCueId = cue.id;
    this.playSfx(cue.sfx, cue.pitch ?? 1);
  }

  public playSfx(sfx: GameSoundCue['sfx'], pitch = 1): void {
    if (this.muted) return;
    const p = Math.max(0.5, Math.min(2, pitch));

    switch (sfx) {
      case 'tick':
        this.tone(660 * p, 0.07, 'sine', 0.12);
        break;
      case 'go':
        this.tone(523 * p, 0.1, 'triangle', 0.16, 0);
        this.tone(659 * p, 0.1, 'triangle', 0.16, 0.07);
        this.tone(1046 * p, 0.24, 'triangle', 0.2, 0.14);
        break;
      case 'hit':
        this.tone(240 * p, 0.09, 'square', 0.1);
        this.tone(360 * p, 0.08, 'triangle', 0.12, 0.02);
        break;
      case 'smash':
        this.tone(190 * p, 0.16, 'sawtooth', 0.15);
        this.tone(520 * p, 0.18, 'triangle', 0.16, 0.03);
        break;
      case 'strike':
        this.tone(523, 0.11, 'triangle', 0.18, 0);
        this.tone(659, 0.11, 'triangle', 0.18, 0.08);
        this.tone(784, 0.11, 'triangle', 0.18, 0.16);
        this.tone(1046, 0.32, 'sine', 0.22, 0.24);
        break;
      case 'coin':
        this.tone(988 * p, 0.07, 'sine', 0.14, 0);
        this.tone(1318 * p, 0.16, 'sine', 0.15, 0.06);
        break;
      case 'splash':
        this.tone(320, 0.12, 'sine', 0.12, 0);
        this.tone(180, 0.22, 'triangle', 0.14, 0.06);
        break;
      case 'boom':
        this.tone(110, 0.35, 'sawtooth', 0.2, 0);
        this.tone(70, 0.4, 'square', 0.15, 0.05);
        break;
      case 'bell':
        this.tone(880 * p, 0.24, 'sine', 0.15);
        this.tone(1760 * p, 0.18, 'sine', 0.07, 0.01);
        break;
      case 'cheer':
        this.tone(587, 0.1, 'triangle', 0.15, 0);
        this.tone(740, 0.1, 'triangle', 0.15, 0.07);
        this.tone(880, 0.22, 'triangle', 0.18, 0.14);
        break;
      case 'wrong':
        this.tone(220, 0.14, 'sawtooth', 0.11, 0);
        this.tone(175, 0.22, 'sawtooth', 0.11, 0.11);
        break;
      case 'whoosh':
        this.tone(420 * p, 0.09, 'sine', 0.09);
        this.tone(640 * p, 0.07, 'sine', 0.07, 0.03);
        break;
      case 'pop':
        this.tone(540 * p, 0.06, 'sine', 0.12);
        break;
      case 'dice':
        this.tone(440, 0.05, 'triangle', 0.12, 0);
        this.tone(560, 0.05, 'triangle', 0.12, 0.06);
        this.tone(720, 0.09, 'triangle', 0.14, 0.12);
        break;
      case 'star':
      case 'win':
        [523, 659, 784, 1046, 1318].forEach((f, idx) => {
          this.tone(f, 0.22, 'triangle', 0.16, idx * 0.09);
        });
        break;
    }
  }

  public startLobbyBgm(): void {
    if (this.bgmTimer || this.muted) return;
    // Gentle Wii-meets-Jingle-Bells music-box arpeggio
    const melody = [659, 659, 659, 0, 659, 659, 659, 0, 659, 784, 523, 587, 659, 0, 0, 0, 698, 698, 698, 698, 698, 659, 659, 659, 659, 587, 587, 659, 587, 0, 784, 0];
    this.bgmTimer = setInterval(() => {
      if (this.muted) return;
      const note = melody[this.bgmStep % melody.length];
      this.bgmStep += 1;
      if (note > 0) {
        this.tone(note, 0.22, 'sine', 0.045);
      }
    }, 340);
  }

  public stopLobbyBgm(): void {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}

export const audioEngine = new PlaycastAudioEngine();
