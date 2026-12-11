export class StadiumAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private crowdGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private enabled = true;
  private crowdVolume = 0.7;
  private commentaryEnabled = true;
  private lastSpokenAt = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 0.85 : 0;
      this.masterGain.connect(this.ctx.destination);
      this.startCrowdBed();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setConfig(enabled: boolean, crowdVolume: number, commentaryEnabled: boolean): void {
    this.enabled = enabled;
    this.crowdVolume = crowdVolume;
    this.commentaryEnabled = commentaryEnabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? 0.85 : 0, this.ctx.currentTime, 0.08);
    }
    if (this.crowdGain && this.ctx) {
      this.crowdGain.gain.setTargetAtTime(0.09 * crowdVolume, this.ctx.currentTime, 0.12);
    }
  }

  private startCrowdBed(): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Pink-ish noise for authentic distant stadium murmur
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    this.crowdFilter = this.ctx.createBiquadFilter();
    this.crowdFilter.type = 'bandpass';
    this.crowdFilter.frequency.value = 520;
    this.crowdFilter.Q.value = 0.7;

    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = 0.09 * this.crowdVolume;

    src.connect(this.crowdFilter);
    this.crowdFilter.connect(this.crowdGain);
    this.crowdGain.connect(this.masterGain);
    src.start();
  }

  public swellCrowd(intensity: number, duration = 1.6): void {
    if (!this.ctx || !this.crowdGain || !this.crowdFilter || !this.enabled) return;
    const now = this.ctx.currentTime;
    const base = 0.09 * this.crowdVolume;
    const peak = Math.min(0.55, base + intensity * 0.35 * this.crowdVolume);
    this.crowdGain.gain.cancelScheduledValues(now);
    this.crowdGain.gain.setTargetAtTime(peak, now, 0.15);
    this.crowdGain.gain.setTargetAtTime(base, now + duration, 0.7);

    this.crowdFilter.frequency.cancelScheduledValues(now);
    this.crowdFilter.frequency.setTargetAtTime(520 + intensity * 650, now, 0.15);
    this.crowdFilter.frequency.setTargetAtTime(520, now + duration, 0.8);
  }

  public playWhistle(kind: 'short' | 'double' | 'fulltime'): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const triggerBlast = (startOffset: number, len: number) => {
      if (!this.ctx || !this.masterGain) return;
      const t = this.ctx.currentTime + startOffset;
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const g = this.ctx.createGain();

      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(2860, t);
      osc2.frequency.setValueAtTime(2980, t);

      // Pea-whistle trill
      lfo.frequency.value = 38;
      lfoGain.gain.value = 110;
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);

      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.025);
      g.gain.setValueAtTime(0.15, t + len - 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + len);

      osc1.connect(g);
      osc2.connect(g);
      g.connect(this.masterGain);

      osc1.start(t);
      osc2.start(t);
      lfo.start(t);
      osc1.stop(t + len + 0.02);
      osc2.stop(t + len + 0.02);
      lfo.stop(t + len + 0.02);
    };

    if (kind === 'short') {
      triggerBlast(0, 0.24);
    } else if (kind === 'double') {
      triggerBlast(0, 0.16);
      triggerBlast(0.22, 0.34);
    } else {
      triggerBlast(0, 0.18);
      triggerBlast(0.25, 0.18);
      triggerBlast(0.5, 0.55);
    }
  }

  public playKick(power = 0.7): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    osc.type = 'sine';
    const startFreq = 130 + power * 70;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.11);

    const vol = 0.18 + power * 0.26;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public playPostHit(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(415, t);
    osc2.frequency.setValueAtTime(842, t);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    osc.connect(g);
    osc2.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + 0.5);
    osc2.stop(t + 0.5);
  }

  public playGoalCelebration(): void {
    this.swellCrowd(1.3, 3.2);
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    // Brief stadium brass horn chord
    const t = this.ctx.currentTime;
    [220, 277.18, 329.63].forEach((freq) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      filter.type = 'lowpass';
      filter.frequency.value = 950;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.045, t + 0.12);
      g.gain.setValueAtTime(0.04, t + 0.9);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 1.55);
    });
  }

  public speakCommentary(text: string, priority = false): void {
    if (!this.enabled || !this.commentaryEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const now = performance.now();
    if (!priority && now - this.lastSpokenAt < 3400) return;
    if (priority) {
      window.speechSynthesis.cancel();
    } else if (window.speechSynthesis.speaking) {
      return;
    }

    this.lastSpokenAt = now;
    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.12;
      utter.pitch = 1.02;
      utter.volume = 0.72;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech synthesis errors on restricted environments
    }
  }

  public dispose(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
