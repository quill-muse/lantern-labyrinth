// Lantern Labyrinth — tiny generated sound effects.
//
// No audio files: every sound is a short WebAudio oscillator blip shaped by
// an envelope. The context is created lazily on the first user gesture so
// browsers do not block it, and every call is a no-op until then (which also
// keeps headless screenshot runs silent and error-free).

export class LanternAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, { type = 'sine', dur = 0.12, vol = 0.16, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  step() {
    // A soft felt footfall; pitch wobbles a little so walking does not drone.
    this.tone(180 + Math.random() * 40, { type: 'triangle', dur: 0.06, vol: 0.05, slideTo: 110 });
  }

  bump() {
    this.tone(90, { type: 'square', dur: 0.09, vol: 0.10, slideTo: 55 });
  }

  pickupOil() {
    this.tone(520, { type: 'sine', dur: 0.10, vol: 0.14 });
    this.tone(780, { type: 'sine', dur: 0.14, vol: 0.14, delay: 0.07 });
  }

  pickupKey() {
    this.tone(1180, { type: 'triangle', dur: 0.09, vol: 0.15 });
    this.tone(1560, { type: 'triangle', dur: 0.16, vol: 0.15, delay: 0.08 });
  }

  pickupCompass() {
    [660, 880, 1100].forEach((f, i) =>
      this.tone(f, { type: 'sine', dur: 0.16, vol: 0.13, delay: i * 0.09 }));
  }

  unlockDoor() {
    this.tone(240, { type: 'square', dur: 0.10, vol: 0.10, slideTo: 160 });
    this.tone(980, { type: 'triangle', dur: 0.20, vol: 0.16, delay: 0.12 });
    this.tone(392, { type: 'sawtooth', dur: 0.30, vol: 0.05, slideTo: 196, delay: 0.12 });
  }

  lockedRattle() {
    this.tone(300, { type: 'square', dur: 0.06, vol: 0.09 });
    this.tone(260, { type: 'square', dur: 0.06, vol: 0.09, delay: 0.09 });
  }

  deadEnd() {
    this.tone(330, { type: 'sine', dur: 0.22, vol: 0.10, slideTo: 220 });
  }

  lowOil() {
    this.tone(880, { type: 'sine', dur: 0.10, vol: 0.07 });
    this.tone(880, { type: 'sine', dur: 0.10, vol: 0.07, delay: 0.16 });
  }

  win() {
    [523, 659, 784, 1047, 1319].forEach((f, i) =>
      this.tone(f, { type: 'triangle', dur: 0.34, vol: 0.16, delay: i * 0.13 }));
  }

  lose() {
    [392, 330, 262, 196].forEach((f, i) =>
      this.tone(f, { type: 'sine', dur: 0.36, vol: 0.13, delay: i * 0.18 }));
  }

  click() {
    this.tone(700, { type: 'triangle', dur: 0.05, vol: 0.08 });
  }
}
