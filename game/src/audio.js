// Procedural WebAudio: a puttering toy engine, a music-box loop, and
// springy cartoon effects. No audio files, everything synthesised.

export class ToyAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.musicTimer = 0;
    this.noteStep = 0;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    // toy engine: two detuned squares through a lowpass, pitch = speed
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'square';
    const sub = this.ctx.createOscillator();
    sub.type = 'triangle';
    this.engineSub = sub;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 700;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter); sub.connect(filter);
    filter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); sub.start();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.55;
  }

  engine(speedRatio, boosting, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = 55 + speedRatio * 150 + (boosting ? 45 : 0);
    this.engineOsc.frequency.setTargetAtTime(base, t, 0.06);
    this.engineSub.frequency.setTargetAtTime(base / 2, t, 0.06);
    this.engineGain.gain.setTargetAtTime(racing ? 0.045 + speedRatio * 0.04 : 0, t, 0.1);
  }

  blip(freq, dur = 0.12, type = 'sine', vol = 0.16, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  star() { this.blip(1180, 0.14, 'sine', 0.14, 1760); }
  pickup() { this.blip(660, 0.1, 'triangle', 0.18); setTimeout(() => this.blip(990, 0.14, 'triangle', 0.18), 70); }
  boost() { this.blip(300, 0.35, 'sawtooth', 0.1, 900); }
  spring() { this.blip(240, 0.3, 'sine', 0.2, 980); }
  land() { this.blip(180, 0.12, 'triangle', 0.16, 90); }
  gum() { this.blip(420, 0.22, 'sine', 0.16, 140); }
  plane() { this.blip(900, 0.25, 'triangle', 0.1, 1500); }
  spin() { this.blip(800, 0.4, 'square', 0.08, 200); }
  bump() { this.blip(140, 0.1, 'triangle', 0.14, 80); }
  count(final) { this.blip(final ? 1046 : 523, final ? 0.4 : 0.18, 'square', 0.12); }
  lap() { this.blip(784, 0.12, 'triangle', 0.16); setTimeout(() => this.blip(1046, 0.2, 'triangle', 0.16), 110); }
  fanfare() {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
      setTimeout(() => this.blip(f, 0.28, 'triangle', 0.18), i * 150));
  }

  // Music-box waltz over a soft bass, scheduled a step at a time.
  music(dt, racing) {
    if (!this.ctx || this.muted || !racing) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 0.21;
    const melody = [659, 784, 988, 784, 880, 988, 1175, 988,
                    659, 784, 988, 1319, 1175, 988, 880, 784,
                    587, 740, 880, 740, 659, 784, 988, 784,
                    880, 740, 659, 587, 523, 587, 659, 0];
    const bass = [131, 0, 196, 0, 147, 0, 196, 0, 165, 0, 196, 0, 131, 0, 147, 0];
    const step = this.noteStep++;
    const note = melody[step % melody.length];
    if (note) this.blip(note, 0.24, 'sine', 0.055);
    const low = bass[step % bass.length];
    if (low) this.blip(low, 0.3, 'triangle', 0.07);
  }
}
