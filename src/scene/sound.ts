/**
 * Pure Web Audio API procedural sound engine for fireworks and night ambience.
 * Zero external audio files.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private initialized = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);

      // Shared white-noise buffer (2.5s)
      const sampleRate = this.ctx.sampleRate;
      const len = Math.floor(sampleRate * 2.5);
      this.noiseBuffer = this.ctx.createBuffer(1, len, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Soft waterfront reverb impulse response
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createReverbImpulse(sampleRate, 2.4, 2.9);

      const reverbFilter = this.ctx.createBiquadFilter();
      reverbFilter.type = 'lowpass';
      reverbFilter.frequency.value = 1600;

      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.34;
      this.reverbSend.connect(this.reverbNode);
      this.reverbNode.connect(reverbFilter);
      reverbFilter.connect(this.masterGain);

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }

      this.initialized = true;
    } catch {
      // Silently ignore environments without Web Audio
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.04);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private createReverbImpulse(sampleRate: number, duration: number, decay: number): AudioBuffer {
    const length = Math.floor(sampleRate * duration);
    const impulse = this.ctx!.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const channel = impulse.getChannelData(ch);
      let prev = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        // Slightly smoothed noise so river echo sounds soft and natural
        const raw = Math.random() * 2 - 1;
        prev = prev * 0.35 + raw * 0.65;
        channel[i] = prev * env * 0.55;
      }
    }
    return impulse;
  }

  private routeOutput(node: AudioNode, sendAmount = 0.35): void {
    if (!this.masterGain) return;
    node.connect(this.masterGain);
    if (this.reverbSend && sendAmount > 0) {
      const send = this.ctx!.createGain();
      send.gain.value = sendAmount;
      node.connect(send);
      send.connect(this.reverbSend);
    }
  }

  public playLaunch(duration = 1.6, isHero = false): void {
    if (!this.ctx || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const vol = isHero ? 0.22 : 0.12 + Math.random() * 0.05;

    // Soft ignition thump at rooftop
    const thump = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(115, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    thumpGain.gain.setValueAtTime(vol * 0.9, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thump.connect(thumpGain);
    this.routeOutput(thumpGain, 0.2);
    thump.start(now);
    thump.stop(now + 0.2);

    // Rising airy hiss / subtle whistle
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = isHero ? 3.8 : 2.6;
    filter.frequency.setValueAtTime(isHero ? 560 : 620 + Math.random() * 140, now);
    filter.frequency.exponentialRampToValueAtTime(isHero ? 1950 : 1450 + Math.random() * 350, now + duration * 0.85);
    filter.frequency.exponentialRampToValueAtTime(920, now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol * 0.65, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(vol * 0.35, now + duration * 0.78);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    this.routeOutput(gain, 0.25);

    noise.start(now);
    noise.stop(now + duration + 0.05);
  }

  public playBurst(intensity: 'hero' | 'normal' | 'soft' = 'normal', pan = 0): void {
    if (!this.ctx || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const scale = intensity === 'hero' ? 1.0 : intensity === 'normal' ? 0.62 : 0.36;

    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = Math.max(-0.7, Math.min(0.7, pan));
    }
    const target = panner ?? this.masterGain!;
    if (panner) {
      this.routeOutput(panner, intensity === 'hero' ? 0.7 : 0.48);
    }

    // Sub bass concussion boom
    const boom = this.ctx.createOscillator();
    const boomGain = this.ctx.createGain();
    boom.type = 'sine';
    const startFreq = intensity === 'hero' ? 118 : 96 + Math.random() * 24;
    boom.frequency.setValueAtTime(startFreq, now);
    boom.frequency.exponentialRampToValueAtTime(28, now + (intensity === 'hero' ? 0.72 : 0.42));
    boomGain.gain.setValueAtTime(0.46 * scale, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + (intensity === 'hero' ? 0.95 : 0.55));
    boom.connect(boomGain);
    boomGain.connect(target);
    boom.start(now);
    boom.stop(now + 1.0);

    // Mid-low crisp burst body
    const burstNoise = this.ctx.createBufferSource();
    burstNoise.buffer = this.noiseBuffer;

    const lowFilter = this.ctx.createBiquadFilter();
    lowFilter.type = 'lowpass';
    lowFilter.frequency.setValueAtTime(intensity === 'hero' ? 1650 : 1200 + Math.random() * 350, now);
    lowFilter.frequency.exponentialRampToValueAtTime(160, now + (intensity === 'hero' ? 1.2 : 0.78));

    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(0.38 * scale, now + 0.012);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + (intensity === 'hero' ? 1.4 : 0.85));

    burstNoise.connect(lowFilter);
    lowFilter.connect(bodyGain);
    bodyGain.connect(target);
    burstNoise.start(now);
    burstNoise.stop(now + 1.5);

    // Sharp transient crack at detonation instant
    const snap = this.ctx.createBufferSource();
    snap.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 1800 + Math.random() * 700;
    hp.Q.value = 0.9;
    const snapGain = this.ctx.createGain();
    snapGain.gain.setValueAtTime(0.2 * scale, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    snap.connect(hp);
    hp.connect(snapGain);
    snapGain.connect(target);
    snap.start(now);
    snap.stop(now + 0.11);
  }

  public playCrackleBurst(count = 10, pan = 0): void {
    if (!this.ctx || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const pops = Math.min(18, Math.max(4, count));

    for (let i = 0; i < pops; i++) {
      const t = now + Math.random() * 0.42;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'highpass';
      bp.frequency.value = 2400 + Math.random() * 2600;

      const g = this.ctx.createGain();
      const peak = 0.03 + Math.random() * 0.045;
      g.gain.setValueAtTime(peak, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.028 + Math.random() * 0.025);

      src.connect(bp);
      bp.connect(g);

      if (this.ctx.createStereoPanner) {
        const p = this.ctx.createStereoPanner();
        p.pan.value = Math.max(-0.8, Math.min(0.8, pan + (Math.random() - 0.5) * 0.3));
        g.connect(p);
        this.routeOutput(p, 0.18);
      } else {
        this.routeOutput(g, 0.18);
      }

      src.start(t, Math.random() * 1.2, 0.08);
    }
  }

  public playFormationShimmer(): void {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // Soft restrained warm major-9th harmonic shimmer
    const freqs = [293.66, 440.0, 554.37, 659.25];
    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.09);

      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1400;

      g.gain.setValueAtTime(0.0001, now + idx * 0.09);
      g.gain.linearRampToValueAtTime(0.022 / (idx * 0.35 + 1), now + idx * 0.09 + 0.65);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 3.4);

      osc.connect(filter);
      filter.connect(g);
      this.routeOutput(g, 0.65);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 3.6);
    });
  }

  public playWishChime(): void {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const freqs = [392.0, 587.33, 783.99];
    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.07);
      g.gain.setValueAtTime(0.0001, now + idx * 0.07);
      g.gain.linearRampToValueAtTime(0.026, now + idx * 0.07 + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.07 + 2.2);
      osc.connect(g);
      this.routeOutput(g, 0.6);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 2.4);
    });
  }
}
