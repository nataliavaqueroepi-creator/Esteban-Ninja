// 4-Channel Retro 8-bit Chiptune Audio Engine (Web Audio API)
// Designed for crisp, audible playback on both Desktop and iPhone Safari.

class RetroAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private bgmEnabled = true;
  private bgmPlaying = false;
  private bgmTimer: number | null = null;
  private nextNoteTime = 0;
  private bgmStep = 0;
  private tempoMultiplier = 1;
  private unlocked = false;

  private initContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, ctx.currentTime);
      compressor.release.setValueAtTime(0.12, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(this.muted ? 0 : 0.72, ctx.currentTime);

      const bgm = ctx.createGain();
      bgm.gain.setValueAtTime(this.bgmEnabled ? 0.58 : 0, ctx.currentTime);

      const sfx = ctx.createGain();
      sfx.gain.setValueAtTime(0.85, ctx.currentTime);

      bgm.connect(compressor);
      sfx.connect(compressor);
      compressor.connect(master);
      master.connect(ctx.destination);

      // Pre-build short white noise buffer for retro 8-bit percussion
      const bufferSize = Math.floor(ctx.sampleRate * 0.12);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.ctx = ctx;
      this.masterGain = master;
      this.bgmGain = bgm;
      this.sfxGain = sfx;
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  /**
   * Must be invoked synchronously inside a direct user gesture (tap, click, keydown)
   * so iPhone Safari / iOS unlocks Web Audio immediately.
   */
  public unlock(): void {
    const ctx = this.initContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (!this.unlocked) {
      try {
        const silentBuf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
        this.unlocked = true;
      } catch {
        // Ignore if already started
      }
    }

    // If BGM was requested before unlock completed, make sure scheduler is aligned
    if (this.bgmPlaying && this.ctx) {
      if (this.nextNoteTime < this.ctx.currentTime) {
        this.nextNoteTime = this.ctx.currentTime + 0.02;
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    const ctx = this.initContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.72, this.ctx.currentTime, 0.015);
    }
    if (mute) {
      this.stopBgm();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    if (this.ctx && this.bgmGain) {
      this.bgmGain.gain.setTargetAtTime(enabled ? 0.58 : 0, this.ctx.currentTime, 0.02);
    }
    if (!enabled) {
      this.stopBgm();
    }
  }

  public isBgmEnabled(): boolean {
    return this.bgmEnabled;
  }

  public setTempoMultiplier(mult: number): void {
    this.tempoMultiplier = mult;
  }

  private scheduleNote(
    freq: number,
    startTime: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    bus: 'sfx' | 'bgm',
    endFreq?: number,
    filterCutoff?: number
  ): void {
    const ctx = this.ctx;
    const targetBus = bus === 'bgm' ? this.bgmGain : this.sfxGain;
    if (!ctx || !targetBus || this.muted) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.008);
    gain.gain.setValueAtTime(volume * 0.85, startTime + duration * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    if (filterCutoff) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterCutoff, startTime);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(targetBus);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private scheduleDrum(startTime: number, kind: 'kick' | 'snare' | 'hat'): void {
    const ctx = this.ctx;
    if (!ctx || !this.bgmGain || this.muted) return;

    if (kind === 'kick') {
      this.scheduleNote(145, startTime, 0.09, 'triangle', 0.34, 'bgm', 42);
      return;
    }

    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = kind === 'hat' ? 'highpass' : 'bandpass';
    filter.frequency.setValueAtTime(kind === 'hat' ? 6200 : 1800, startTime);

    const gain = ctx.createGain();
    const dur = kind === 'hat' ? 0.035 : 0.085;
    const vol = kind === 'hat' ? 0.09 : 0.16;
    gain.gain.setValueAtTime(vol, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmGain);
    src.start(startTime);
    src.stop(startTime + dur + 0.01);
  }

  private playSfx(
    freq: number,
    duration: number,
    type: OscillatorType = 'square',
    volume = 0.2,
    delay = 0,
    endFreq?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.scheduleNote(freq, ctx.currentTime + delay, duration, type, volume, 'sfx', endFreq, 4200);
  }

  public playJump(): void {
    this.playSfx(230, 0.14, 'square', 0.19, 0, 660);
  }

  public playCoin(): void {
    // Classic retro two-note coin chime (B5 -> E6)
    this.playSfx(987.77, 0.075, 'square', 0.2, 0);
    this.playSfx(1318.51, 0.22, 'square', 0.2, 0.07);
  }

  public playBlockBump(): void {
    this.playSfx(175, 0.075, 'triangle', 0.28, 0, 92);
  }

  public playBlockReward(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playSfx(n, 0.085, 'square', 0.18, i * 0.055);
    });
  }

  public playOneUp(): void {
    const notes = [329.63, 392.0, 659.25, 523.25, 587.33, 783.99];
    notes.forEach((n, i) => {
      this.playSfx(n, 0.095, 'square', 0.2, i * 0.075);
    });
  }

  public playStomp(combo = 1): void {
    const pitchBoost = Math.min(combo - 1, 5) * 65;
    this.playSfx(290 + pitchBoost, 0.065, 'square', 0.22, 0, 110);
    this.playSfx(480 + pitchBoost * 1.4, 0.095, 'triangle', 0.22, 0.04, 700 + pitchBoost);
  }

  public playHurt(): void {
    this.playSfx(260, 0.12, 'sawtooth', 0.2, 0, 110);
    this.playSfx(180, 0.18, 'sawtooth', 0.2, 0.11, 70);
  }

  public playFall(): void {
    const notes = [440, 392, 349, 293, 220, 146];
    notes.forEach((n, i) => {
      this.playSfx(n, 0.095, 'sawtooth', 0.18, i * 0.065);
    });
  }

  public playFlagpole(): void {
    this.stopBgm();
    const fanfare = [
      { f: 523.25, d: 0.1, t: 0 },
      { f: 659.25, d: 0.1, t: 0.1 },
      { f: 783.99, d: 0.1, t: 0.2 },
      { f: 1046.5, d: 0.17, t: 0.3 },
      { f: 783.99, d: 0.1, t: 0.49 },
      { f: 1046.5, d: 0.42, t: 0.61 },
    ];
    fanfare.forEach((n) => {
      this.playSfx(n.f, n.d, 'square', 0.2, n.t);
      this.playSfx(n.f * 0.5, n.d, 'triangle', 0.18, n.t);
    });
  }

  public playGameOver(): void {
    this.stopBgm();
    const notes = [
      { f: 392.0, d: 0.18, t: 0 },
      { f: 349.23, d: 0.18, t: 0.2 },
      { f: 329.63, d: 0.18, t: 0.4 },
      { f: 261.63, d: 0.48, t: 0.62 },
    ];
    notes.forEach((n) => {
      this.playSfx(n.f, n.d, 'sawtooth', 0.18, n.t);
      this.playSfx(n.f * 0.5, n.d, 'triangle', 0.18, n.t);
    });
  }

  // Catchy 64-step (4-bar) NES-style futuristic adventure melody!
  private readonly leadMelody: (number | null)[] = [
    // Bar 1 (C major hero motif)
    659.25, null, 659.25, null, 783.99, null, 659.25, 523.25,
    587.33, null, 659.25, 783.99, 880.0, null, 783.99, null,
    // Bar 2 (Am -> F playful bounce)
    659.25, null, 523.25, null, 587.33, 659.25, 523.25, null,
    440.0, null, 523.25, 587.33, 659.25, null, 587.33, null,
    // Bar 3 (G -> E -> Am soaring night-city run)
    523.25, null, 659.25, 783.99, 1046.5, null, 987.77, 880.0,
    783.99, null, 659.25, 783.99, 880.0, null, 659.25, null,
    // Bar 4 (F -> G -> C energetic turnaround)
    698.46, null, 659.25, 587.33, 523.25, null, 587.33, 659.25,
    783.99, null, 587.33, null, 523.25, null, null, null,
  ];

  private readonly harmonyMelody: (number | null)[] = [
    // Bar 1
    329.63, null, null, 392.0, 523.25, null, 392.0, null,
    392.0, null, null, 493.88, 523.25, null, 493.88, null,
    // Bar 2
    329.63, null, null, 392.0, 349.23, null, 329.63, null,
    261.63, null, 329.63, null, 392.0, null, 349.23, null,
    // Bar 3
    329.63, null, 392.0, null, 523.25, null, 493.88, null,
    440.0, null, 392.0, null, 440.0, null, 329.63, null,
    // Bar 4
    349.23, null, 329.63, null, 392.0, null, 493.88, null,
    392.0, null, 349.23, null, 329.63, null, null, null,
  ];

  private readonly bassLine: (number | null)[] = [
    // Bar 1 (C -> G)
    130.81, null, 196.0, null, 130.81, null, 196.0, null,
    146.83, null, 196.0, null, 130.81, null, 196.0, null,
    // Bar 2 (Am -> F -> G)
    110.0, null, 164.81, null, 110.0, null, 164.81, null,
    174.61, null, 220.0, null, 196.0, null, 146.83, null,
    // Bar 3 (C -> E -> Am)
    130.81, null, 196.0, null, 164.81, null, 246.94, null,
    110.0, null, 164.81, null, 110.0, null, 196.0, null,
    // Bar 4 (F -> G -> C)
    174.61, null, 220.0, null, 196.0, null, 246.94, null,
    196.0, null, 146.83, null, 130.81, null, 196.0, null,
  ];

  private scheduleBgmStep(stepIdx: number, when: number, stepSec: number): void {
    const idx = stepIdx % this.leadMelody.length;
    const lead = this.leadMelody[idx];
    const harm = this.harmonyMelody[idx];
    const bass = this.bassLine[idx];

    if (lead) {
      this.scheduleNote(lead, when, stepSec * 1.15, 'square', 0.17, 'bgm', undefined, 3200);
    }
    if (harm) {
      this.scheduleNote(harm, when, stepSec * 1.1, 'square', 0.085, 'bgm', undefined, 2200);
    }
    if (bass) {
      this.scheduleNote(bass, when, stepSec * 1.3, 'triangle', 0.26, 'bgm');
    }

    // Crisp 8-bit drum groove
    const beatPos = idx % 8;
    if (beatPos === 0 || beatPos === 4) {
      this.scheduleDrum(when, 'kick');
    }
    if (beatPos === 2 || beatPos === 6) {
      this.scheduleDrum(when, 'snare');
    } else if (beatPos % 2 === 1) {
      this.scheduleDrum(when, 'hat');
    }
  }

  public startBgm(): void {
    if (this.muted || !this.bgmEnabled) return;
    this.unlock();
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (this.bgmGain) {
      this.bgmGain.gain.setTargetAtTime(0.58, ctx.currentTime, 0.02);
    }

    if (this.bgmPlaying && this.bgmTimer !== null) return;
    this.bgmPlaying = true;
    this.nextNoteTime = ctx.currentTime + 0.02;

    const scheduleAhead = 0.18;
    const pump = () => {
      if (!this.bgmPlaying || this.muted || !this.bgmEnabled || !this.ctx) {
        this.stopBgm();
        return;
      }
      if (this.ctx.state === 'suspended') {
        // Wait cleanly until unlocked; keep cursor fresh
        this.nextNoteTime = this.ctx.currentTime + 0.04;
        return;
      }
      const stepSec = 0.135 / this.tempoMultiplier;
      // Guard against tab-background catch-up bursts
      if (this.nextNoteTime < this.ctx.currentTime - 0.3) {
        this.nextNoteTime = this.ctx.currentTime + 0.02;
      }
      while (this.nextNoteTime < this.ctx.currentTime + scheduleAhead) {
        this.scheduleBgmStep(this.bgmStep, this.nextNoteTime, stepSec);
        this.nextNoteTime += stepSec;
        this.bgmStep = (this.bgmStep + 1) % this.leadMelody.length;
      }
    };

    // Fire immediately inside the gesture tick so the music begins with zero delay!
    pump();
    this.bgmTimer = window.setInterval(pump, 45);
  }

  public stopBgm(): void {
    this.bgmPlaying = false;
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}

export const retroAudio = new RetroAudio();
