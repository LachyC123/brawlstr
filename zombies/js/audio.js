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
    this.master.gain.value = this.volume ?? 0.8;
    // Everything passes through a low-pass that slams shut after a gunshot in a
    // room (ears) and a hard compressor that pumps like a bodycam mic.
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 20000;
    this.muffle.Q.value = 0.4;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 6;
    comp.ratio.value = 14;
    comp.attack.value = 0.002;
    comp.release.value = 0.4;
    this.master.connect(this.muffle).connect(comp).connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // television static, somewhere in the living room
    const st = ctx.createBufferSource();
    st.buffer = this.noise;
    st.loop = true;
    const sf = ctx.createBiquadFilter();
    sf.type = 'highpass';
    sf.frequency.value = 2600;
    this.staticGain = ctx.createGain();
    this.staticGain.gain.value = 0;
    const sp = ctx.createPanner();
    sp.panningModel = 'HRTF';
    sp.distanceModel = 'inverse';
    sp.refDistance = 1;
    sp.rolloffFactor = 2.2;
    sp.positionX.value = -1.2; sp.positionY.value = 0.8; sp.positionZ.value = 4.2;
    st.connect(sf).connect(this.staticGain).connect(sp).connect(this.master);
    st.start();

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

    // rain: bright hiss outdoors, a dull drumming on the roof indoors
    const rain = ctx.createBufferSource();
    rain.buffer = this.noise;
    rain.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 900;
    this.rainLp = ctx.createBiquadFilter();
    this.rainLp.type = 'lowpass';
    this.rainLp.frequency.value = 7000;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0.1;
    rain.connect(hp).connect(this.rainLp).connect(this.rainGain).connect(this.master);
    rain.start();
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  setIndoors(inside) {
    if (!this.ctx || this.indoors === inside) return;
    this.indoors = inside;
    const t = this.ctx.currentTime;
    this.rainLp.frequency.setTargetAtTime(inside ? 1500 : 7000, t, 0.4);
    this.rainGain.gain.setTargetAtTime(inside ? 0.05 : 0.11, t, 0.4);
  }

  thunder(delay, close) {
    this.burst(3.5, 160, 'lowpass', close ? 1.6 : 0.8, 1, null, delay);
    this.burst(0.5, 900, 'lowpass', close ? 0.9 : 0.3, 1, null, delay);
    this.tone(55, 28, 2.6, close ? 0.9 : 0.5, 'sine', null, delay);
  }

  // Something settling, or moving, elsewhere in the house.
  creak(pos) {
    if (Math.random() < 0.5) {
      this.tone(180 + Math.random() * 120, 120 + Math.random() * 60, 0.5 + Math.random() * 0.5, 0.25, 'sawtooth', pos);
    } else {
      for (let i = 0; i < 2 + (Math.random() * 3 | 0); i++) {
        this.tone(95, 55, 0.09, 0.8, 'sine', pos, i * 0.28);
        this.burst(0.06, 500, 'lowpass', 0.5, 1, pos, i * 0.28);
      }
    }
  }

  screech(pos, dist) {
    if (!this.ctx || dist > 36) return;
    const d = 0.35 + Math.random() * 0.4;
    this.tone(900 + Math.random() * 500, 1800 + Math.random() * 700, d, 0.35, 'sawtooth', pos);
    this.tone(1300, 700, d, 0.2, 'square', pos);
    this.burst(d, 2600, 'bandpass', 0.35, 2, pos);
  }

  radio() {
    this.burst(0.12, 2200, 'bandpass', 0.35, 1.5);
    this.tone(1250, 1250, 0.08, 0.1, 'square', null, 0.1);
  }

  powerup() { for (let i = 0; i < 4; i++) this.tone(330 * (1 + i * 0.25), 330 * (1 + i * 0.25), 0.3, 0.14, 'triangle', null, i * 0.07); }
  casing() { this.burst(0.03, 5200, 'bandpass', 0.12, 9, null, 0.35 + Math.random() * 0.15); }
  upgrade() { this.burst(1.2, 1800, 'bandpass', 0.5, 2); this.tone(110, 440, 1.2, 0.3, 'sawtooth'); this.tone(880, 880, 0.5, 0.15, 'triangle', null, 1.2); }

  setStatic(on) {
    if (!this.ctx || this.staticOn === on) return;
    this.staticOn = on;
    this.staticGain.gain.setTargetAtTime(on ? 0.16 : 0, this.ctx.currentTime, 0.05);
  }

  explosion(pos, dist) {
    if (!this.ctx) return;
    const near = Math.max(0, 1 - dist / 14);
    this.burst(0.05, 3000, 'highpass', 1.2, 1, pos);
    this.burst(1.8, 300, 'lowpass', 2.2, 1, pos);
    this.burst(0.6, 1400, 'lowpass', 1.2, 1, pos);
    this.tone(70, 24, 1.1, 1.6 * (0.3 + near));
    this.burst(2.6, 500, 'lowpass', 0.5, 1, null, 0.25);
    if (near > 0.35) {
      this.tone(4100, 4000, 3, 0.05 * near);
      const f = this.muffle.frequency, t = this.ctx.currentTime;
      f.cancelScheduledValues(t);
      f.setValueAtTime(f.value, t);
      f.setTargetAtTime(500, t + 0.05, 0.03);
      f.setTargetAtTime(20000, t + 0.6 + near, 1.2);
    }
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

  shot(def, inside = false) {
    if (!this.ctx) return;
    const big = Math.min(1, def.kick * 3);
    this.burst(0.025, 3800, 'highpass', 1.1 + big * 0.5);                  // the crack
    this.burst(0.2 + big * 0.25, 2200 - big * 900, 'lowpass', 1.0 + big * 0.5);
    this.tone(170 - big * 50, 36, 0.16 + big * 0.14, 0.8 + big * 0.4);
    if (!inside) {
      // open air: a thin report, then it comes back off the tree line
      this.burst(0.7 + big * 0.6, 520, 'lowpass', 0.3 + big * 0.25);
      this.burst(0.5, 900, 'lowpass', 0.14 + big * 0.1, 1, null, 0.3);
      this.burst(0.7, 600, 'lowpass', 0.07 + big * 0.06, 1, null, 0.62);
      return;
    }
    // a small room: the blast slaps back off every wall, then rumbles
    this.tone(95, 30, 0.3 + big * 0.2, 1.1 + big * 0.6);
    const taps = [0.017, 0.038, 0.061, 0.097, 0.14];
    for (let i = 0; i < taps.length; i++) {
      this.burst(0.07 + i * 0.02, 1900 - i * 260, 'bandpass', (0.75 + big * 0.5) * (1 - i * 0.16), 0.8, null, taps[i] * (0.85 + Math.random() * 0.3));
    }
    this.burst(1.0 + big * 0.9, 620, 'lowpass', 0.55 + big * 0.45, 1, null, 0.03);
    this.burst(0.5 + big * 0.3, 240, 'lowpass', 0.5 + big * 0.4, 1, null, 0.02);
    // ears: a thin whine, and the world goes dull for a moment
    this.tone(3900 + Math.random() * 500, 3800, 0.8 + big * 1.4, 0.012 + big * 0.03);
    const f = this.muffle.frequency, t = this.ctx.currentTime;
    f.cancelScheduledValues(t);
    f.setValueAtTime(f.value, t);
    f.setTargetAtTime(3200 - big * 2300, t + 0.05, 0.025);
    f.setTargetAtTime(20000, t + 0.22 + big * 0.35, 0.5 + big * 0.6);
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
  groan(pos, dist, deep = false) {
    if (!this.ctx || dist > 32) return;
    const ctx = this.ctx, t = ctx.currentTime, dur = (0.7 + Math.random() * 1.1) * (deep ? 1.5 : 1);
    const base = (62 + Math.random() * 55) * (deep ? 0.55 : 1);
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
