// All sound is synthesised with Web Audio for now: wind bed, footsteps, gun.
export class GameAudio {
  constructor() {
    this.ctx = null;
  }

  start() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = this.ctx = new Ctx();
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // wind: looping noise through a slowly wandering low-pass
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    lp.Q.value = 1.5;
    const gain = ctx.createGain();
    gain.gain.value = 0.16;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 170;
    lfo.connect(lfoGain).connect(lp.frequency);
    src.connect(lp).connect(gain).connect(this.master);
    src.start();
    lfo.start();
  }

  burst(duration, freq, type, volume, q = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + duration);
  }

  thump(from, to, duration, volume) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + duration);
  }

  step(running) {
    this.burst(0.09, 700 + Math.random() * 300, 'lowpass', running ? 0.32 : 0.2);
    this.thump(90, 50, 0.07, running ? 0.25 : 0.14);
  }

  shot() {
    this.burst(0.28, 1800, 'lowpass', 1.3);
    this.burst(0.9, 500, 'lowpass', 0.4);     // room tail
    this.thump(160, 38, 0.2, 1.0);
  }

  dry() { this.burst(0.03, 3500, 'bandpass', 0.35, 6); }

  reload() {
    this.burst(0.05, 2400, 'bandpass', 0.4, 5);
    setTimeout(() => this.burst(0.06, 1700, 'bandpass', 0.5, 5), 900);
    setTimeout(() => this.burst(0.05, 3000, 'bandpass', 0.5, 5), 1350);
  }

  click() { this.burst(0.02, 4000, 'bandpass', 0.25, 8); }
}
