export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientOsc: OscillatorNode | null = null;
  private rainNode: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private volume = 0.7;
  private initialized = false;
  private noiseBuffer: AudioBuffer | null = null;

  public init(): void {
    if (this.initialized && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.ratio.value = 6;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume;

    compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // Pre-build 2-second white noise buffer
    const sampleRate = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.startAmbientBed(compressor);
    this.initialized = true;
  }

  private startAmbientBed(dest: AudioNode): void {
    if (!this.ctx || !this.noiseBuffer) return;

    // Subtle deep hotel resonance
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.04;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 110;

    this.ambientOsc = this.ctx.createOscillator();
    this.ambientOsc.type = 'sawtooth';
    this.ambientOsc.frequency.value = 42;
    this.ambientOsc.connect(filter);
    filter.connect(this.ambientGain);
    this.ambientGain.connect(dest);
    this.ambientOsc.start();

    // Rain loop for Courtyard & Greenhouse
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.0;

    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1200;
    rainFilter.Q.value = 0.7;

    this.rainNode = this.ctx.createBufferSource();
    this.rainNode.buffer = this.noiseBuffer;
    this.rainNode.loop = true;
    this.rainNode.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(dest);
    this.rainNode.start();
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public setRainIntensity(amount: number): void {
    if (!this.rainGain || !this.ctx) return;
    this.rainGain.gain.setTargetAtTime(Math.max(0, Math.min(0.18, amount * 0.16)), this.ctx.currentTime, 0.35);
  }

  private getDest(): AudioNode | null {
    this.init();
    return this.masterGain;
  }

  public playFootstep(surface: 'wood' | 'tile' | 'wet' | 'metal', crouch = false): void {
    const dest = this.getDest();
    if (!this.ctx || !dest || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value =
      surface === 'tile' ? 680 : surface === 'metal' ? 920 : surface === 'wet' ? 420 : 280;
    filter.Q.value = surface === 'metal' ? 4.5 : 1.8;

    const gain = this.ctx.createGain();
    const peak = crouch ? 0.045 : 0.14;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    src.start(now, Math.random() * 0.5, 0.13);
  }

  public playDoorOpen(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;

    // Creak oscillator + latch thud
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.linearRampToValueAtTime(295, now + 0.22);
    osc.frequency.linearRampToValueAtTime(210, now + 0.42);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public playLockedDoor(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;

    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.09;
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(140 - i * 25, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 0.07);
    }
  }

  public playUnlock(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;

    [540, 790, 1080].forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  public playBell(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;

    [1318, 2637].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(i === 0 ? 0.24 : 0.1, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 1.15);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 1.2);
    });
  }

  public playDrawer(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.linearRampToValueAtTime(240, now + 0.18);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(now, 0.1, 0.2);
  }

  public playPickup(kind: 'gold' | 'key' | 'item'): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const freqs =
      kind === 'gold' ? [1250, 1680] : kind === 'key' ? [1900, 2400, 2900] : [520, 740];

    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      osc.type = kind === 'key' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  public playLightFlicker(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    for (let i = 0; i < 4; i++) {
      const t = now + i * (0.09 + Math.random() * 0.08);
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110 + Math.random() * 60, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 0.07);
    }
  }

  public playBulbShatter(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2400;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(now, 0, 0.38);
  }

  public playRushPass(distanceFactor: number): void {
    const dest = this.getDest();
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const amp = Math.max(0.03, Math.min(0.45, distanceFactor * 0.42));

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 260 + distanceFactor * 640;
    filter.Q.value = 0.85;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 68 + distanceFactor * 95;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    src.connect(filter);
    filter.connect(g);
    osc.connect(g);
    g.connect(dest);

    src.start(now, Math.random() * 0.4, 0.3);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playAmbushRebound(intensity: number): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'square';
    osc1.frequency.setValueAtTime(280 + intensity * 420, now);
    osc2.frequency.setValueAtTime(297 + intensity * 440, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.18 * Math.max(0.2, intensity), now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc1.connect(g);
    osc2.connect(g);
    g.connect(dest);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.25);
    osc2.stop(now + 0.25);
  }

  public playPsst(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 4200;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.start(now, 0.2, 0.25);
  }

  public playScreechBanish(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.28);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playJumpscare(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.linearRampToValueAtTime(620, now + 0.12);
    osc.frequency.linearRampToValueAtTime(95, now + 0.55);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    src.connect(g);
    osc.connect(g);
    g.connect(dest);
    src.start(now, 0, 0.62);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  public playEyesChime(lookingAt: boolean): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = lookingAt ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(lookingAt ? 415 : 330, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(lookingAt ? 0.16 : 0.05, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playFigureStep(distance: number): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const proximity = Math.max(0.05, 1 - Math.min(distance, 32) / 32);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(75, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.18);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32 * proximity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playFigureRoar(proximity = 0.7): void {
    const dest = this.getDest();
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.linearRampToValueAtTime(54, now + 0.65);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 460;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.28 * proximity, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.7);

    osc.connect(filter);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(now, 0, 0.72);
    osc.start(now);
    osc.stop(now + 0.72);
  }

  public playHeartbeat(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;

    [0, 0.16].forEach((offset, idx) => {
      if (!this.ctx) return;
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 64 : 52, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.12);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(idx === 0 ? 0.3 : 0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  public playSeekBeat(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playCrucifixBanish(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.04);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, now + i * 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
      osc.connect(g);
      g.connect(dest);
      osc.start(now + i * 0.04);
      osc.stop(now + 1.45);
    });
  }

  public playGuidingLight(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((f, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.18;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.1);
      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 1.15);
    });
  }

  public playPingChime(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    [988, 1318].forEach((f, i) => {
      if (!this.ctx) return;
      const t = now + i * 0.12;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 0.52);
    });
  }

  public playChatBlip(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.06);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playToggleClick(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(840, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.04);
  }
}
