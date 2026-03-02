/**
 * Ambient audio system using Web Audio API.
 * Procedural sounds — no audio files needed.
 */
export class AmbientAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;
  private droneOsc2: OscillatorNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private muted = false;
  private started = false;
  private birdTimer = 0;

  /** Must be called from a user gesture (click/tap) */
  init(): void {
    if (this.started) return;
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.12;
    this.masterGain.connect(this.ctx.destination);

    // Low drone pad
    const droneFilter = this.ctx.createBiquadFilter();
    droneFilter.type = "lowpass";
    droneFilter.frequency.value = 180;
    droneFilter.connect(this.masterGain);

    this.droneOsc = this.ctx.createOscillator();
    this.droneOsc.type = "sine";
    this.droneOsc.frequency.value = 55;
    const droneGain = this.ctx.createGain();
    droneGain.gain.value = 0.06;
    this.droneOsc.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(this.masterGain);
    this.droneOsc.start();

    // Second harmonic
    this.droneOsc2 = this.ctx.createOscillator();
    this.droneOsc2.type = "sine";
    this.droneOsc2.frequency.value = 82.5;
    const d2g = this.ctx.createGain();
    d2g.gain.value = 0.03;
    this.droneOsc2.connect(droneFilter);
    d2g.connect(this.masterGain);
    this.droneOsc2.start();

    // Car engine hum — disabled
    // this.engineOsc = this.ctx.createOscillator();
    // this.engineOsc.type = "sawtooth";
    // this.engineOsc.frequency.value = 80;
    // this.engineGain = this.ctx.createGain();
    // this.engineGain.gain.value = 0.02;
    // const engFilter = this.ctx.createBiquadFilter();
    // engFilter.type = "lowpass";
    // engFilter.frequency.value = 250;
    // this.engineOsc.connect(engFilter);
    // engFilter.connect(this.engineGain);
    // this.engineGain.connect(this.masterGain);
    // this.engineOsc.start();

    this.started = true;
  }

  update(dt: number, dayFactor: number, engineRunning = true): void {
    if (!this.ctx || !this.started) return;

    // Engine variation
    if (this.engineOsc && this.engineGain) {
      this.engineOsc.frequency.value = 75 + Math.sin(Date.now() * 0.003) * 10;
      this.engineGain.gain.value = engineRunning ? 0.02 : 0.005;
    }

    // Bird chirps during day
    this.birdTimer -= dt;
    if (this.birdTimer <= 0 && dayFactor > 0.3) {
      this.birdTimer = 2 + Math.random() * 6;
      this.playBirdChirp(dayFactor);
    }
  }

  private playBirdChirp(dayFactor: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Random chirp pattern (1-3 notes)
    const notes = 1 + Math.floor(Math.random() * 3);
    for (let n = 0; n < notes; n++) {
      const offset = n * 0.08;
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      const baseFreq = 1800 + Math.random() * 1500;
      osc.frequency.setValueAtTime(baseFreq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(
        baseFreq * (1.1 + Math.random() * 0.5),
        now + offset + 0.04
      );
      osc.frequency.exponentialRampToValueAtTime(
        baseFreq * 0.8,
        now + offset + 0.1
      );

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0, now + offset);
      gain.gain.linearRampToValueAtTime(
        0.025 * dayFactor,
        now + offset + 0.01
      );
      gain.gain.linearRampToValueAtTime(0, now + offset + 0.12);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.12);
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : 0.12;
    }
    return this.muted;
  }

  get isMuted(): boolean {
    return this.muted;
  }
}
