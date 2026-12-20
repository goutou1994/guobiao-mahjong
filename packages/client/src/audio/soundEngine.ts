import type { ThemeSfxConfig, ThemeSfxPreset } from '@mahjong/shared';
import { tileThemeManager } from '../three/themes/themeManager';

/**
 * Procedural Web Audio API mahjong sound effects engine.
 * Synthesizes crisp ivory tile clicks, clacks, dice rattles, flower chimes, and Hu fanfare.
 */
class MahjongSoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  public volume = 0.65;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playClickTone(freq: number, duration: number, gainPeak: number, delay = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 0.45), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak * this.volume, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  private playNoiseBurst(duration: number, centerFreq: number, gainPeak: number, delay = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq, now);
    filter.Q.setValueAtTime(2.2, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
        } catch {
          return;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public playSelect(): void {
    this.playClickTone(1350, 0.04, 0.16);
  }

  public playDraw(): void {
    this.playNoiseBurst(0.055, 2200, 0.22);
    this.playClickTone(920, 0.045, 0.12, 0.015);
  }

  /** Crisp light clack for each sequential wall-to-hand dealing grab */
  public playDealTick(stepIdx = 0): void {
    const pitch = 1050 + (stepIdx % 4) * 90;
    this.playNoiseBurst(0.042, 2350 + (stepIdx % 4) * 140, 0.19);
    this.playClickTone(pitch, 0.038, 0.13, 0.008);
  }

  /** Soft quick riffle sound when the hand finishes sorting upright */
  public playSortSweep(): void {
    for (let i = 0; i < 4; i++) {
      this.playClickTone(1150 + i * 140, 0.032, 0.09, i * 0.028);
    }
  }

  private playFilteredNoise(
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    duration: number,
    gainPeak: number,
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const sampleRate = ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.32));
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  private playSynthOsc(
    wave: OscillatorType,
    freqFrom: number,
    freqTo: number | undefined,
    duration: number,
    gainPeak: number,
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(freqFrom, now);
    if (freqTo !== undefined && freqTo !== freqFrom) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), now + duration);
    }

    const gain = ctx.createGain();
    const peak = Math.min(
      0.55,
      gainPeak * this.volume * (wave === 'square' || wave === 'sawtooth' ? 1.1 : 1.55)
    );
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, peak), now + Math.min(0.01, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    if (wave === 'square' || wave === 'sawtooth') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(Math.min(5200, Math.max(freqFrom, freqTo ?? freqFrom) * 3.2), now);
      osc.connect(lp);
      lp.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  public playCustomSfx(sfx: ThemeSfxConfig): void {
    for (const ev of sfx.events.slice(0, 8)) {
      if (ev.type === 'noise') {
        this.playFilteredNoise(ev.filter, ev.freq, ev.q, ev.duration, ev.gain, ev.delay);
      } else {
        this.playSynthOsc(ev.wave, ev.freqFrom, ev.freqTo, ev.duration, ev.gain, ev.delay);
      }
    }
  }

  public playDiscardPreview(sfx?: ThemeSfxConfig | null, preset: ThemeSfxPreset = 'classic'): void {
    const hasCustom = Boolean(sfx && sfx.events.length > 0);
    // Keep crisp tile snap slightly softer when custom SFX is present so AI's custom audio shines clearly
    this.playNoiseBurst(0.055, 1750, hasCustom ? 0.24 : 0.42);
    this.playClickTone(1480, 0.05, hasCustom ? 0.16 : 0.3);
    this.playClickTone(620, 0.065, hasCustom ? 0.13 : 0.22, 0.012);
    if (hasCustom && sfx) {
      this.playCustomSfx(sfx);
      return;
    }
    this.playPresetAccent(preset);
  }

  private playPresetAccent(sfxPreset: ThemeSfxPreset): void {
    if (sfxPreset === 'spark') {
      this.playNoiseBurst(0.09, 3800, 0.26, 0);
      this.playClickTone(2400, 0.08, 0.14, 0.02);
      this.playClickTone(1800, 0.06, 0.12, 0.06);
    } else if (sfxPreset === 'bell') {
      this.playBell(880, 0.16, 0.12, 0.03);
      this.playBell(1318.5, 0.22, 0.14, 0.11);
    } else if (sfxPreset === 'pop') {
      this.playNoiseBurst(0.08, 650, 0.32, 0.02);
      this.playClickTone(420, 0.09, 0.2, 0.07);
      this.playBell(587.33, 0.14, 0.11, 0.12);
    } else if (sfxPreset === 'chime') {
      this.playBell(1046.5, 0.16, 0.12, 0.02);
      this.playBell(1318.5, 0.18, 0.12, 0.12);
      this.playBell(1567.98, 0.26, 0.15, 0.22);
    }
  }

  public playDiscard(tileTheme?: string): void {
    const customSfx = tileTheme ? tileThemeManager.getThemeSfx(tileTheme) : null;
    const hasCustom = Boolean(customSfx && customSfx.events.length > 0);

    // Crisp ivory-on-felt snap (softened slightly when custom SFX is present so it never masks custom synth audio)
    this.playNoiseBurst(0.055, 1750, hasCustom ? 0.24 : 0.42);
    this.playClickTone(1480, 0.05, hasCustom ? 0.16 : 0.3);
    this.playClickTone(620, 0.065, hasCustom ? 0.13 : 0.22, 0.012);

    if (tileTheme) {
      if (hasCustom && customSfx) {
        this.playCustomSfx(customSfx);
        return;
      }
      const sfxPreset = tileThemeManager.getThemeMeta(tileTheme)?.sfxPreset ?? 'classic';
      this.playPresetAccent(sfxPreset);
    }
  }

  public playDice(): void {
    for (let i = 0; i < 6; i++) {
      this.playNoiseBurst(0.035, 2400 + i * 160, 0.28, i * 0.065);
      this.playClickTone(1600 + (i % 3) * 280, 0.03, 0.18, i * 0.065);
    }
  }

  public playMeld(): void {
    // Double tile clack + warm chime
    this.playDiscard();
    this.playClickTone(1720, 0.05, 0.28, 0.07);
    this.playBell(523.25, 0.22, 0.18, 0.04);
    this.playBell(659.25, 0.28, 0.18, 0.1);
  }

  public playFlower(): void {
    this.playBell(659.25, 0.2, 0.16, 0);
    this.playBell(783.99, 0.22, 0.16, 0.08);
    this.playBell(1046.5, 0.3, 0.18, 0.16);
  }

  public playHu(): void {
    // Chinese pentatonic celebratory fanfare (C5, D5, E5, G5, A5, C6)
    const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    notes.forEach((n, i) => {
      this.playBell(n, 0.45, 0.22, i * 0.075);
    });
  }

  /** Dramatic Yakuman / Grand Hand cinema fanfare (deep gong swell + celestial chord cascade) */
  public playGrandWin(points: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Deep resonant ceremonial gong impact
    const now = ctx.currentTime;
    const gong = ctx.createOscillator();
    const gongGain = ctx.createGain();
    gong.type = 'sawtooth';
    gong.frequency.setValueAtTime(points >= 64 ? 98 : 110, now);
    gong.frequency.exponentialRampToValueAtTime(65.4, now + 1.4);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(520, now);
    lowpass.frequency.exponentialRampToValueAtTime(140, now + 1.4);

    gongGain.gain.setValueAtTime(0.001, now);
    gongGain.gain.linearRampToValueAtTime(0.32 * this.volume, now + 0.04);
    gongGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);

    gong.connect(lowpass);
    lowpass.connect(gongGain);
    gongGain.connect(ctx.destination);
    gong.start(now);
    gong.stop(now + 1.55);

    // Shimmering impact noise swell
    this.playNoiseBurst(0.28, 1400, 0.24, 0.02);

    // Ascending imperial pentatonic fanfare (C5 -> D5 -> E5 -> G5 -> A5 -> C6 -> E6 -> G6)
    const cascade =
      points >= 64
        ? [261.63, 329.63, 392.0, 523.25, 587.33, 659.25, 783.99, 1046.5, 1318.5]
        : [392.0, 523.25, 587.33, 659.25, 783.99, 1046.5];
    cascade.forEach((freq, idx) => {
      this.playBell(freq, 0.72, 0.19, 0.25 + idx * 0.075);
    });
  }

  /** Crisp stamp thud for each fan card appearing in settlement */
  public playFanStamp(idx: number): void {
    const base = 480 + Math.min(idx, 10) * 48;
    this.playClickTone(base, 0.06, 0.16);
    this.playBell(base * 1.5, 0.18, 0.08, 0.01);
  }

  private playBell(freq: number, duration: number, gainPeak: number, delay = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak * this.volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
}

export const soundEngine = new MahjongSoundEngine();
