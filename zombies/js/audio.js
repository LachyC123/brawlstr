// All sound is synthesised with Web Audio. World sounds go through HRTF
// panners so zombies can be heard and placed before they are seen.
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.beat = 0;
  }

  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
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
    gain.gain.value = 0.13;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 170;
    lfo.connect(lfoGain).connect(lp.frequency);
    src.connect(lp).connect(gain).connect(this.master);
    src.start();
    lfo.start();
  }

  suspend() { this.ctx?.suspend?.(); }

  setListener(camera) {
    if (!this.ctx) return;
    const l = this.ctx.listener, p = camera.position, e = camera.matrixWorld.elements;
    if (l.positionX) {
      l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
      l.forwardX.value = -e[8]; l.forwardY.value = -e[9]; l.forwardZ.value = -e[10];
      l.upX.value = e[4]; l.upY.value = e[5]; l.upZ.value = e[6];
    } else {
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]);
    }
  }

  // Output node for a sound at a world position (or the master bus if none).
  out(pos) {
    if (!pos) return this.master;
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 1.6;
    p.rolloffFactor = 1.3;
    p.maxDistance = 45;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = (pos.y || 0) + 1.2; p.positionZ.value = pos.z; }
    else p.setPosition(pos.x, (pos.y || 0) + 1.2, pos.z);
    p.connect(this.master);
    return p;
  }

  burst(duration, freq, type, volume, q = 1, pos = null, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(f).connect(g).connect(this.out(pos));
    src.start(t, Math.random());
    src.stop(t + duration);
  }

  tone(from, to, duration, volume, wave = 'sine', pos = null, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    o.connect(g).connect(this.out(pos));
    o.start(t);
    o.stop(t + duration);
  }

  step(running) {
    this.burst(0.09, 700 + Math.random() * 300, 'lowpass', running ? 0.3 : 0.18);
    this.tone(90, 50, 0.07, running ? 0.22 : 0.12);
  }

  shot(def) {
    const big = Math.min(1, def.kick * 3);
    this.burst(0.2 + big * 0.25, 2200 - big * 900, 'lowpass', 1.0 + big * 0.5);
    this.burst(0.7 + big * 0.6, 520, 'lowpass', 0.3 + big * 0.25);
    this.tone(170 - big * 50, 36, 0.16 + big * 0.14, 0.8 + big * 0.4);
  }

  dry() { this.burst(0.03, 3500, 'bandpass', 0.35, 6); }
  click() { this.burst(0.02, 4000, 'bandpass', 0.25, 8); }
  swing() { this.burst(0.16, 1400, 'bandpass', 0.3, 1.5); }

  reload(duration) {
    this.burst(0.05, 2400, 'bandpass', 0.4, 5);
    this.burst(0.06, 1700, 'bandpass', 0.5, 5, null, duration * 0.55);
    this.burst(0.05, 3000, 'bandpass', 0.5, 5, null, duration * 0.85);
  }

  hurt() {
    this.burst(0.25, 500, 'lowpass', 1.0);
    this.tone(120, 45, 0.3, 0.9);
    this.tone(2600, 2400, 1.3, 0.05);            // ringing ears
  }

  heartbeat(dt, level) {
    if (!this.ctx || level < 0.3) { this.beat = 0; return; }
    this.beat -= dt;
    if (this.beat > 0) return;
    this.beat = 0.95 - level * 0.45;
    this.tone(70, 40, 0.12, 0.5 * level);
    this.tone(60, 36, 0.14, 0.35 * level, 'sine', null, 0.16);
  }

  // A low, wavering moan from somewhere out in the dark.
  groan(pos, dist) {
    if (!this.ctx || dist > 32) return;
    const ctx = this.ctx, t = ctx.currentTime, dur = 0.7 + Math.random() * 1.1;
    const base = 62 + Math.random() * 55;
    const out = this.out(pos);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420 + Math.random() * 300, t);
    bp.frequency.linearRampToValueAtTime(700 + Math.random() * 500, t + dur);
    bp.Q.value = 2.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.9, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const trem = ctx.createOscillator();
    trem.frequency.value = 14 + Math.random() * 14;
    const tg = ctx.createGain();
    tg.gain.value = 0.4;
    trem.connect(tg).connect(g.gain);
    for (const det of [1, 1.013, 0.5]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * det, t);
      o.frequency.linearRampToValueAtTime(base * det * (0.75 + Math.random() * 0.5), t + dur);
      o.connect(bp);
      o.start(t); o.stop(t + dur);
    }
    bp.connect(g).connect(out);
    trem.start(t); trem.stop(t + dur);
    this.burst(dur, 900, 'bandpass', 0.12, 1, pos);
  }

  gore(pos) {
    this.burst(0.16, 800, 'lowpass', 0.9, 1, pos);
    this.burst(0.3, 300, 'lowpass', 0.6, 1, pos, 0.03);
    this.tone(110, 50, 0.12, 0.5, 'sine', pos);
  }

  thud(pos) {
    this.tone(80, 38, 0.2, 0.7, 'sine', pos);
    this.burst(0.15, 400, 'lowpass', 0.5, 1, pos);
  }

  plank(pos) {
    this.burst(0.07, 2600, 'bandpass', 1.0, 2, pos);
    this.burst(0.3, 700, 'lowpass', 0.7, 1, pos, 0.02);
    this.tone(260, 90, 0.12, 0.5, 'square', pos);
  }

  hammer(pos) {
    for (const d of [0, 0.22]) {
      this.burst(0.05, 1800, 'bandpass', 0.7, 3, pos, d);
      this.tone(200, 120, 0.06, 0.4, 'square', pos, d);
    }
  }

  buy() { this.tone(660, 660, 0.09, 0.2, 'square'); this.tone(990, 990, 0.14, 0.2, 'square', null, 0.09); }
  deny() { this.tone(150, 110, 0.22, 0.3, 'square'); }
  inject() { this.burst(0.4, 3000, 'highpass', 0.3); this.tone(200, 800, 0.5, 0.25, 'sawtooth'); }
  crate() { for (let i = 0; i < 12; i++) this.tone(400 + (i % 4) * 130, 400 + (i % 4) * 130, 0.1, 0.12, 'triangle', null, i * 0.25); }

  power(pos) {
    this.tone(30, 90, 1.6, 0.8, 'sawtooth', pos);
    this.burst(1.8, 300, 'lowpass', 0.7, 1, pos);
    this.tone(120, 120, 2.5, 0.12, 'square', null, 1.2);
  }

  sting() {
    this.tone(55, 49, 3.2, 0.5, 'sawtooth');
    this.tone(58.3, 52, 3.2, 0.4, 'sawtooth');
    this.tone(880, 831, 2.6, 0.06, 'sine', null, 0.4);
  }

  roundEnd() {
    this.tone(196, 196, 1.6, 0.14, 'triangle');
    this.tone(233, 233, 1.8, 0.1, 'triangle', null, 0.5);
  }
}
