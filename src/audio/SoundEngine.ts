import type { BgmTrack, EnemyKind, Phase } from '../game/types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private inNullZone = false;
  private bgmVolume = 0.52;
  private voiceVolume = 0.92;
  private sfxVolume = 0.82;

  // BGM playback state
  private bgmEl: HTMLAudioElement | null = null;
  private bgmTrack: BgmTrack | null = null;
  private bgmDucking = false;
  private bgmMediaNode: MediaElementAudioSourceNode | null = null;
  private bgmGainNode: GainNode | null = null;
  private bgmFadeTimer: number | null = null;

  // Voice playback state
  private voiceEl: HTMLAudioElement | null = null;
  private lastBarkTime = 0;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.03);
    }
    this.syncBgmVolume(true);
    if (this.voiceEl) {
      this.voiceEl.muted = muted;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolumes(bgm: number, voice: number, sfx: number): void {
    this.bgmVolume = Math.max(0, Math.min(1, bgm));
    this.voiceVolume = Math.max(0, Math.min(1, voice));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.03);
    }
    this.syncBgmVolume(false);
    if (this.voiceEl) {
      this.voiceEl.volume = this.voiceVolume;
    }
  }

  public getVolumes(): { bgm: number; voice: number; sfx: number } {
    return { bgm: this.bgmVolume, voice: this.voiceVolume, sfx: this.sfxVolume };
  }

  /**
   * Must be called inside a user gesture handler on iOS Safari to unlock audio.
   */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;

      this.masterFilter = this.ctx.createBiquadFilter();
      this.masterFilter.type = 'lowpass';
      this.masterFilter.frequency.value = 18000;
      this.masterFilter.Q.value = 0.8;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.85;

      this.sfxGain.connect(this.masterFilter);
      this.masterFilter.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    // Ensure pending BGM resumes after user unlock gesture
    if (this.bgmEl && this.bgmEl.paused && !this.muted && this.bgmTrack) {
      this.connectBgmToWebAudio();
      this.bgmEl.play().catch(() => {});
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private connectBgmToWebAudio(): void {
    if (!this.ctx || !this.masterFilter || !this.bgmEl || this.bgmMediaNode) return;
    try {
      this.bgmMediaNode = this.ctx.createMediaElementSource(this.bgmEl);
      this.bgmGainNode = this.ctx.createGain();
      this.bgmGainNode.gain.value = this.computeTargetBgmGain();
      this.bgmMediaNode.connect(this.bgmGainNode);
      this.bgmGainNode.connect(this.masterFilter);
      this.bgmEl.volume = 1;
    } catch {
      // Fallback gracefully to direct HTMLAudioElement volume control
      this.bgmMediaNode = null;
      this.bgmGainNode = null;
    }
  }

  private computeTargetBgmGain(): number {
    if (this.muted) return 0;
    const duck = this.bgmDucking ? 0.42 : 1.0;
    return this.bgmVolume * duck;
  }

  private syncBgmVolume(immediate = false): void {
    const target = this.computeTargetBgmGain();
    if (this.bgmGainNode && this.ctx) {
      if (immediate) {
        this.bgmGainNode.gain.setValueAtTime(target, this.ctx.currentTime);
      } else {
        this.bgmGainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.14);
      }
    } else if (this.bgmEl) {
      this.bgmEl.volume = target;
    }
  }

  public playBgm(track: BgmTrack): void {
    if (typeof window === 'undefined') return;
    if (this.bgmTrack === track && this.bgmEl) {
      if (this.bgmEl.paused && !this.muted) {
        this.bgmEl.play().catch(() => {});
      }
      return;
    }
    this.bgmTrack = track;

    if (!this.bgmEl) {
      this.bgmEl = new Audio();
      this.bgmEl.loop = true;
      this.bgmEl.preload = 'auto';
      this.connectBgmToWebAudio();
    }

    if (this.bgmFadeTimer !== null) {
      window.clearInterval(this.bgmFadeTimer);
      this.bgmFadeTimer = null;
    }

    const src = `./assets/audio/bgm-${track}.mp3`;
    if (this.bgmEl.getAttribute('data-track') !== track) {
      this.bgmEl.setAttribute('data-track', track);
      this.bgmEl.src = src;
      this.bgmEl.currentTime = 0;
    }

    this.syncBgmVolume(false);
    if (!this.muted) {
      this.bgmEl.play().catch(() => {});
    }
  }

  public stopBgm(): void {
    this.bgmTrack = null;
    if (this.bgmEl) {
      this.bgmEl.pause();
    }
  }

  /**
   * Play a neural voice acting clip (dialogue line or combat bark).
   * Returns true if playback was initiated.
   */
  public playVoice(voiceId: string, isBark = false): boolean {
    if (typeof window === 'undefined' || this.muted || this.voiceVolume <= 0.01) return false;
    const now = performance.now();
    if (isBark && now - this.lastBarkTime < 5200) {
      return false;
    }
    if (isBark) {
      this.lastBarkTime = now;
    }

    if (this.voiceEl) {
      this.voiceEl.pause();
      this.voiceEl.onended = null;
      this.voiceEl.onerror = null;
    }

    const audio = new Audio(`./assets/audio/voice/${voiceId}.mp3`);
    audio.volume = this.voiceVolume;
    audio.muted = this.muted;
    this.voiceEl = audio;

    this.bgmDucking = true;
    this.syncBgmVolume(false);

    const restore = () => {
      if (this.voiceEl === audio) {
        this.bgmDucking = false;
        this.syncBgmVolume(false);
      }
    };
    audio.onended = restore;
    audio.onerror = restore;

    audio.play().catch(restore);
    return true;
  }

  public stopVoice(): void {
    if (this.voiceEl) {
      this.voiceEl.pause();
      this.voiceEl.onended = null;
      this.voiceEl.onerror = null;
      this.voiceEl = null;
    }
    this.bgmDucking = false;
    this.syncBgmVolume(false);
  }

  public setNullZoneEffect(active: boolean): void {
    if (this.inNullZone === active) return;
    this.inNullZone = active;
    if (!this.ctx || !this.masterFilter) return;
    const targetFreq = active ? 520 : 18000;
    this.masterFilter.frequency.setTargetAtTime(
      targetFreq,
      this.ctx.currentTime,
      active ? 0.08 : 0.18,
    );
  }

  private makePanner(pan: number): AudioNode | null {
    if (!this.ctx || !this.sfxGain) return null;
    const clamped = Math.max(-1, Math.min(1, pan));
    if (typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = clamped;
      p.connect(this.sfxGain);
      return p;
    }
    return this.sfxGain;
  }

  public playPulse(phase: Phase, pan = 0, isResonator = false): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const out = this.makePanner(pan);
    if (!out) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (isResonator) {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(98, now + 0.42);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(330, now);
      osc2.frequency.exponentialRampToValueAtTime(147, now + 0.36);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    } else if (phase === 1) {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.52);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(1480, now);
      osc2.frequency.exponentialRampToValueAtTime(520, now + 0.25);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(390, now);
      osc.frequency.exponentialRampToValueAtTime(165, now + 0.52);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(585, now);
      osc2.frequency.exponentialRampToValueAtTime(195, now + 0.32);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    }

    const g2 = this.ctx.createGain();
    g2.gain.value = 0.28;

    osc.connect(gain);
    osc2.connect(g2);
    g2.connect(gain);
    gain.connect(out);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.62);
    osc2.stop(now + 0.62);
  }

  public playConstructiveShock(pan = 0): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const out = this.makePanner(pan);
    if (!out) return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(185, now);
    sub.frequency.exponentialRampToValueAtTime(46, now + 0.36);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.38, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.45);

    const freqs = [440, 659.25, 880, 1318.5];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 1.02, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.08);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11 / (idx * 0.4 + 1), now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.58);
    });
  }

  public playDestructiveNull(pan = 0): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.noiseBuffer) return;
    const out = this.makePanner(pan);
    if (!out) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.34);
    filter.Q.value = 3.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + 0.4);

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.28);
    og.gain.setValueAtTime(0.12, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(og);
    og.connect(out);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public playBeaconThrow(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.14);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.1, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playBeaconTick(pan = 0, progress = 0): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const out = this.makePanner(pan);
    if (!out) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620 + progress * 480, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playCrystalShatter(pan = 0): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const out = this.makePanner(pan);
    if (!out) return;
    const now = this.ctx.currentTime;

    const chimes = [1640, 2180, 2637, 3136, 1320];
    chimes.forEach((f, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.028;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, t + 0.22);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playGateOpen(pan = 0): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const out = this.makePanner(pan);
    if (!out) return;
    const now = this.ctx.currentTime;
    const notes = [330, 440, 659.25];
    notes.forEach((f, i) => {
      if (!this.ctx) return;
      const t = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playEnemyAlert(kind: EnemyKind, pan = 0): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const out = this.makePanner(pan);
    if (!out) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = kind === 'lurker' ? 'sawtooth' : 'triangle';
    const base = kind === 'stalker' ? 300 : kind === 'lurker' ? 190 : 250;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.9, now + 0.14);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.12, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playEnemyStun(pan = 0): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const out = this.makePanner(pan);
    if (!out) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.26);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playFootstep(pan = 0): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const out = this.makePanner(pan);
    if (!out) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.06);
    g.gain.setValueAtTime(0.035, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playVictory(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const chord = [392, 493.88, 587.33, 783.99, 987.77];
    chord.forEach((f, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + i * 0.085;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.85);
    });
  }

  public playDefeat(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = [246.94, 196, 146.83];
    notes.forEach((f, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + i * 0.14;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 600;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.85, t + 0.35);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.1, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  public playRelicPick(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 1046.5].forEach((f, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public playUiClick(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(1240, now + 0.05);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }
}
