// 100% Procedural Web Audio API Motorsport Sound Engine

export class RaceAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  private engOsc1: OscillatorNode | null = null;
  private engOsc2: OscillatorNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private engGain: GainNode | null = null;

  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;

  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;

  private nitroGain: GainNode | null = null;

  private muted = false;
  private initialized = false;

  public init() {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.42;
    master.connect(ctx.destination);
    this.masterGain = master;

    // 1. V8/GT Engine Synth (two detuned sawtooth oscillators + dynamic lowpass)
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 320;
    engFilter.Q.value = 2.4;

    const engGain = ctx.createGain();
    engGain.gain.value = 0.0;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 62;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 124;

    osc1.connect(engFilter);
    osc2.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(master);

    osc1.start();
    osc2.start();

    this.engOsc1 = osc1;
    this.engOsc2 = osc2;
    this.engFilter = engFilter;
    this.engGain = engGain;

    // Shared white noise buffer for tire screech, rain ambience & nitro whoosh
    const noiseLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // 2. Tire Screech / Wet Hiss
    const screechSrc = ctx.createBufferSource();
    screechSrc.buffer = noiseBuf;
    screechSrc.loop = true;

    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1350;
    screechFilter.Q.value = 5.5;

    const screechGain = ctx.createGain();
    screechGain.gain.value = 0;

    screechSrc.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechGain.connect(master);
    screechSrc.start();

    this.screechFilter = screechFilter;
    this.screechGain = screechGain;

    // 3. Rain Ambience
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 2400;
    rainFilter.Q.value = 0.7;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;

    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    rainSrc.start();

    this.rainFilter = rainFilter;
    this.rainGain = rainGain;

    // 4. Nitro Boost Jet
    const nitroSrc = ctx.createBufferSource();
    nitroSrc.buffer = noiseBuf;
    nitroSrc.loop = true;

    const nitroFilter = ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 520;
    nitroFilter.Q.value = 1.2;

    const nitroGain = ctx.createGain();
    nitroGain.gain.value = 0;

    nitroSrc.connect(nitroFilter);
    nitroFilter.connect(nitroGain);
    nitroGain.connect(master);
    nitroSrc.start();

    this.nitroGain = nitroGain;
    this.initialized = true;
  }

  public setMuted(mute: boolean) {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        mute ? 0 : 0.42,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public update(params: {
    active: boolean;
    rpm: number;
    throttle: boolean;
    slipIntensity: number;
    wetness: number;
    nitroActive: boolean;
    speedKmh: number;
  }) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (!params.active) {
      this.engGain?.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain?.gain.setTargetAtTime(0, now, 0.08);
      this.rainGain?.gain.setTargetAtTime(params.wetness * 0.06, now, 0.2);
      return;
    }

    const rpmNorm = Math.max(0, Math.min(1, (params.rpm - 1000) / 7500));
    const baseFreq = 46 + rpmNorm * 145;
    this.engOsc1?.frequency.setTargetAtTime(baseFreq, now, 0.03);
    this.engOsc2?.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.03);
    this.engFilter?.frequency.setTargetAtTime(
      260 + rpmNorm * 1150 + (params.throttle ? 340 : 0),
      now,
      0.04,
    );
    this.engGain?.gain.setTargetAtTime(
      0.13 + rpmNorm * 0.14 + (params.throttle ? 0.06 : 0),
      now,
      0.04,
    );

    // Tire screech (dry) or wet tire hiss (rain)
    const isWet = params.wetness > 0.35;
    if (this.screechFilter) {
      this.screechFilter.frequency.setTargetAtTime(
        isWet ? 2800 : 1380,
        now,
        0.08,
      );
      this.screechFilter.Q.setTargetAtTime(isWet ? 1.1 : 6.0, now, 0.08);
    }
    const wetRollHiss =
      isWet && params.speedKmh > 30
        ? Math.min(0.11, (params.speedKmh / 240) * params.wetness * 0.12)
        : 0;
    const screechTarget = Math.max(
      wetRollHiss,
      params.slipIntensity * (isWet ? 0.14 : 0.22),
    );
    this.screechGain?.gain.setTargetAtTime(screechTarget, now, 0.05);

    // Rain patter
    this.rainGain?.gain.setTargetAtTime(params.wetness * 0.14, now, 0.2);
    this.rainFilter?.frequency.setTargetAtTime(
      2100 + params.wetness * 900,
      now,
      0.2,
    );

    // Nitro
    this.nitroGain?.gain.setTargetAtTime(
      params.nitroActive ? 0.24 : 0,
      now,
      0.04,
    );
  }

  public playCountdownTone(isGo: boolean) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = isGo ? 880 : 440;
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.42 : 0.2));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.45 : 0.22));
  }

  public playCollision(strength: number) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140 + strength * 60, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.18);
    g.gain.setValueAtTime(0.32 * Math.min(1, strength + 0.25), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playLapChime(isFinal: boolean) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = isFinal ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const t = now + idx * 0.085;
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
