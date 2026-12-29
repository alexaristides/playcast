import type { GameImpactEvent, GameSoundCue } from '@shared/types';

class PlaycastAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastCueId = -1;
  private lastImpactId = -1;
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

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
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
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainVal), now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  /** Sub-bass kinetic impact punch (sweeps downward rapidly like a real physical strike!). */
  private punch(startFreq: number, endFreq: number, dur: number, gainVal: number, delay = 0): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + dur);
    gain.gain.setValueAtTime(Math.max(0.001, gainVal), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  /** Filtered white-noise burst for authentic wood-bat CRACK, tennis string THWACK, pin clatter & crowd roar! */
  private noiseBurst(
    dur: number,
    freq: number,
    q: number,
    gainVal: number,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass',
    attack = 0.004
  ): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, gainVal), now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.03);
  }

  public playImpact(impact: GameImpactEvent | null | undefined): void {
    if (!impact || impact.id === this.lastImpactId || this.muted) return;
    this.lastImpactId = impact.id;
    const p = Math.max(0.15, Math.min(1, impact.power));

    switch (impact.kind) {
      case 'moonshot': {
        // THUNDEROUS WOODEN BAT CRACK + DEEP BASS BOOM + STADIUM CROWD ROAR!
        this.noiseBurst(0.075, 2200, 1.4, 0.55, 0, 'bandpass', 0.002);
        this.noiseBurst(0.045, 3600, 1.8, 0.38, 0, 'highpass', 0.001);
        this.tone(720, 0.055, 'triangle', 0.24, 0);
        this.punch(165, 36, 0.24, 0.52, 0);
        // Crowd erupts in sunlit ballpark cheer!
        this.noiseBurst(0.95, 950, 0.7, 0.19, 0.09, 'bandpass', 0.14);
        this.tone(523, 0.12, 'triangle', 0.18, 0.12);
        this.tone(659, 0.12, 'triangle', 0.18, 0.2);
        this.tone(784, 0.14, 'triangle', 0.2, 0.28);
        this.tone(1046, 0.36, 'triangle', 0.24, 0.36);
        break;
      }
      case 'homerun': {
        // Crisp ash-wood crack + solid bass kick + crowd cheer!
        this.noiseBurst(0.068, 2050, 1.6, 0.32 + p * 0.2, 0, 'bandpass', 0.002);
        this.tone(640, 0.05, 'triangle', 0.16 + p * 0.08, 0);
        this.punch(145, 42, 0.19, 0.3 + p * 0.18, 0);
        this.noiseBurst(0.72, 900, 0.75, 0.14, 0.1, 'bandpass', 0.12);
        break;
      }
      case 'bat_hit': {
        // Authentic wooden-bat hit scaled cleanly from gentle check-swing tap to ripping double!
        this.noiseBurst(0.055, 1750 + p * 450, 2.0, 0.14 + p * 0.26, 0, 'bandpass', 0.002);
        this.tone(520 + p * 180, 0.042, 'triangle', 0.08 + p * 0.12, 0);
        this.punch(130, 48, 0.12 + p * 0.06, 0.12 + p * 0.24, 0);
        break;
      }
      case 'foul': {
        // Sharp high edge-of-barrel tick!
        this.noiseBurst(0.04, 3100, 3.2, 0.24, 0, 'bandpass', 0.002);
        this.tone(980, 0.035, 'triangle', 0.11, 0);
        break;
      }
      case 'tennis_smash': {
        // Booming Wimbledon string POP + bass slam + sizzling gold chime!
        this.noiseBurst(0.065, 1150, 1.8, 0.44, 0, 'bandpass', 0.002);
        this.punch(260, 56, 0.18, 0.44, 0);
        this.tone(420, 0.08, 'triangle', 0.2, 0.01);
        this.tone(880, 0.18, 'sine', 0.16, 0.05);
        break;
      }
      case 'tennis_hit': {
        // Tight hollow racket-string THWACK scaled by swing speed & timing!
        this.noiseBurst(0.05, 920 + p * 350, 2.3, 0.16 + p * 0.22, 0, 'bandpass', 0.002);
        this.punch(220 + p * 60, 74, 0.11, 0.14 + p * 0.22, 0);
        break;
      }
      case 'bowl_strike': {
        // EXPLOSIVE 10-PIN MAPLE CRASH + BOWLING ALLEY CHEER!
        this.punch(120, 34, 0.26, 0.48, 0);
        const knockTimes = [0, 0.025, 0.052, 0.085, 0.125, 0.17, 0.22];
        knockTimes.forEach((dt, idx) => {
          this.noiseBurst(0.06, 1300 + (idx % 4) * 340, 2.8, 0.34 - idx * 0.03, dt, 'bandpass', 0.002);
          this.tone(880 + (idx % 3) * 210, 0.045, 'triangle', 0.12, dt);
        });
        this.noiseBurst(0.85, 980, 0.75, 0.16, 0.14, 'bandpass', 0.12);
        break;
      }
      case 'bowl_pins': {
        // Staggered maple pin clatter scaled by pins knocked + ball velocity!
        this.punch(115, 42, 0.16, 0.16 + p * 0.24, 0);
        const knocks = Math.max(2, Math.round(2 + p * 4));
        for (let i = 0; i < knocks; i++) {
          const dt = i * 0.042;
          this.noiseBurst(0.055, 1250 + (i % 3) * 380, 3.0, 0.15 + p * 0.18 - i * 0.02, dt, 'bandpass', 0.002);
          this.tone(820 + (i % 3) * 190, 0.04, 'triangle', 0.08 + p * 0.06, dt);
        }
        break;
      }
      case 'headshot': {
        this.noiseBurst(0.055, 2900, 2.2, 0.34, 0, 'bandpass', 0.002);
        this.tone(1120, 0.08, 'triangle', 0.18, 0.01);
        this.tone(1560, 0.12, 'sine', 0.16, 0.05);
        break;
      }
      case 'explosion': {
        this.punch(140, 28, 0.38, 0.56, 0);
        this.noiseBurst(0.5, 420, 0.8, 0.45, 0, 'lowpass', 0.004);
        this.noiseBurst(0.24, 1500, 1.2, 0.28, 0.02, 'bandpass', 0.004);
        break;
      }
      case 'damage': {
        this.punch(120, 42, 0.18, 0.34, 0);
        this.tone(160, 0.14, 'sawtooth', 0.14, 0);
        break;
      }
      case 'boss_hit': {
        this.noiseBurst(0.06, 2100, 1.6, 0.36, 0, 'bandpass', 0.002);
        this.punch(180, 52, 0.16, 0.32, 0);
        this.tone(880, 0.09, 'triangle', 0.15, 0.02);
        break;
      }
    }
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
        this.noiseBurst(0.085, 620 * p, 1.2, 0.09, 0, 'bandpass', 0.015);
        this.tone(420 * p, 0.08, 'sine', 0.07);
        break;
      case 'pop':
        this.tone(540 * p, 0.06, 'sine', 0.12);
        break;
      case 'dice':
        this.tone(440, 0.05, 'triangle', 0.12, 0);
        this.tone(560, 0.05, 'triangle', 0.12, 0.06);
        this.tone(720, 0.09, 'triangle', 0.14, 0.12);
        break;
      case 'gunshot':
        this.noiseBurst(0.075, 1950 * p, 1.1, 0.32, 0, 'bandpass', 0.001);
        this.punch(220 * p, 52, 0.09, 0.26, 0);
        break;
      case 'shotgun':
        this.noiseBurst(0.18, 1050 * p, 0.75, 0.48, 0, 'lowpass', 0.001);
        this.punch(165, 34, 0.18, 0.45, 0);
        break;
      case 'reload':
        this.noiseBurst(0.035, 3200, 3.0, 0.16, 0, 'bandpass', 0.001);
        this.tone(620, 0.04, 'square', 0.08, 0.08);
        this.tone(840, 0.05, 'square', 0.09, 0.16);
        break;
      case 'alert':
        this.tone(920 * p, 0.07, 'sawtooth', 0.11, 0);
        this.tone(1180 * p, 0.09, 'sawtooth', 0.11, 0.09);
        break;
      case 'hurt':
        this.punch(130, 44, 0.16, 0.32, 0);
        this.tone(175, 0.15, 'sawtooth', 0.13, 0);
        break;
      case 'heal':
        this.tone(587, 0.1, 'sine', 0.15, 0);
        this.tone(784, 0.12, 'sine', 0.15, 0.08);
        this.tone(1174, 0.22, 'sine', 0.16, 0.16);
        break;
      case 'clear':
        [523, 659, 784, 1046].forEach((f, idx) => {
          this.tone(f, 0.18, 'triangle', 0.17, idx * 0.07);
        });
        break;
      case 'boss_roar':
        this.punch(110 * p, 32, 0.55, 0.45, 0);
        this.noiseBurst(0.55, 360 * p, 1.4, 0.28, 0.02, 'bandpass', 0.04);
        this.tone(95 * p, 0.5, 'sawtooth', 0.18, 0);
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
