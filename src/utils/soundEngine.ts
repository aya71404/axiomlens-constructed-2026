// Pure Web Audio API tactile acoustic feedback engine (zero external audio files).
// Synthesizes subtle wooden/brass detents, harmonic plucks mapped to recursion depth,
// tether-release snaps, gentle conflict tones, and resolution chimes.

const STORAGE_KEY = "axiomlens_sound_muted";

// Warm pentatonic harmonic frequencies (Hz) from C4 upward for recursion depth mapping
const DEPTH_SCALE_HZ = [
  261.63, // C4 (depth 0)
  293.66, // D4 (depth 1)
  329.63, // E4 (depth 2)
  392.0,  // G4 (depth 3)
  440.0,  // A4 (depth 4)
  523.25, // C5 (depth 5)
  587.33, // D5 (depth 6)
  659.25, // E5 (depth 7)
  783.99, // G5 (depth 8)
  880.0,  // A5 (depth 9)
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private lastDetentMs = 0;

  constructor() {
    try {
      const saved = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
      this.muted = saved === "true";
    } catch {
      this.muted = false;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(STORAGE_KEY, mute ? "true" : "false");
      }
    } catch {
      // ignore storage failure
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.playDetent(true);
    }
    return this.muted;
  }

  /** Crisp, subtle wooden/brass micrometer detent click for sliders & buttons. */
  public playDetent(force = false): void {
    const nowMs = performance.now();
    if (!force && nowMs - this.lastDetentMs < 42) return;
    this.lastDetentMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(1180, t);
    osc.frequency.exponentialRampToValueAtTime(290, t + 0.022);

    filter.type = "bandpass";
    filter.frequency.setValueAtTime(920, t);
    filter.Q.setValueAtTime(2.4, t);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.055, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t);
    osc.stop(t + 0.032);
  }

  /** Warm plucked harmonic string note; pitch cleanly mapped to depth (0..9). */
  public playPluck(depth = 2, isReturning = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const idx = Math.max(0, Math.min(DEPTH_SCALE_HZ.length - 1, Math.round(depth)));
    const baseFreq = DEPTH_SCALE_HZ[idx];
    const t = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = "triangle";
    osc2.type = "sine";
    osc1.frequency.setValueAtTime(baseFreq, t);
    osc2.frequency.setValueAtTime(baseFreq * (isReturning ? 1.5 : 2.0), t);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(isReturning ? 2400 : 1850, t);
    filter.frequency.exponentialRampToValueAtTime(480, t + 0.24);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.075, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.32, t);

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + 0.28);
    osc2.stop(t + 0.28);
  }

  /** Brass tether snap + subtle harmonic ping at release gate. */
  public playSnap(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;

    // Short filtered noise impulse
    const bufferSize = Math.floor(ctx.sampleRate * 0.045);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.22));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const hp = ctx.createBiquadFilter();
    hp.type = "bandpass";
    hp.frequency.setValueAtTime(1650, t);
    hp.Q.setValueAtTime(1.8, t);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.09, t);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(t);

    // Subtle brass harmonic ping
    this.playPluck(4, false);
  }

  /** Gentle inquisitive dual-tone when a cognitive conflict is detected (never harsh). */
  public playConflict(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const notes = [329.63, 277.18]; // E4 -> C#4 gentle descent
    notes.forEach((freq, i) => {
      const start = t + i * 0.095;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.055, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  /** Warm archival chime when a misconception is resolved / transfer verified. */
  public playChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    // C5 - E5 - G5 - B5 soft rising bell chord
    const notes = [523.25, 659.25, 783.99, 987.77];
    notes.forEach((freq, i) => {
      const start = t + i * 0.068;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.052, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  /** Soft fountain-pen release confirmation when finishing a drawn trajectory. */
  public playInkLift(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(480, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.045);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.032, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  }
}

export const soundEngine = new SoundEngine();
