// Rain over the yard and the occasional lightning strike. Lightning brightens
// the sky and fog rather than the scene lights, so whatever stands between you
// and the outside shows up as a silhouette.
import * as THREE from 'three';

const DROPS = 1500;
const AREA = 26;
const NIGHT = new THREE.Color(0x020306);
const STRIKE = new THREE.Color(0x6f84a8);

export class Weather {
  constructor(scene, audio, bodycam) {
    this.scene = scene;
    this.audio = audio;
    this.bodycam = bodycam;
    this.drops = new Float32Array(DROPS * 3);
    for (let i = 0; i < DROPS; i++) {
      this.drops[i * 3] = (Math.random() - 0.5) * AREA;
      this.drops[i * 3 + 1] = Math.random() * 11;
      this.drops[i * 3 + 2] = (Math.random() - 0.5) * AREA;
    }
    this.geo = new THREE.BufferGeometry();
    this.buf = new Float32Array(DROPS * 6);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.buf, 3));
    this.lines = new THREE.LineSegments(this.geo, new THREE.LineBasicMaterial({ color: 0x556270, transparent: true, opacity: 0.45 }));
    this.lines.frustumCulled = false;
    scene.add(this.lines);
    this.flash = 0;
    this.pending = [];
    this.next = 14 + Math.random() * 20;
  }

  strike() {
    const close = Math.random() < 0.35;
    this.pending.push({ t: 0, k: 1 }, { t: 0.09, k: 0 }, { t: 0.16, k: close ? 1 : 0.6 }, { t: 0.34, k: 0.35 });
    this.audio.thunder(close ? 0.25 : 0.8 + Math.random() * 1.6, close);
    this.next = 16 + Math.random() * 34;
  }

  update(dt, p) {
    const d = this.drops, b = this.buf;
    for (let i = 0; i < DROPS; i++) {
      const j = i * 3;
      d[j + 1] -= 16 * dt;
      d[j] += 1.6 * dt;
      if (d[j + 1] < 0 || Math.abs(d[j] - p.x) > AREA / 2 || Math.abs(d[j + 2] - p.z) > AREA / 2) {
        d[j] = p.x + (Math.random() - 0.5) * AREA;
        d[j + 1] = 8 + Math.random() * 4;
        d[j + 2] = p.z + (Math.random() - 0.5) * AREA;
      }
      // the roof keeps the house and porch dry
      const dry = Math.abs(d[j]) < 7.5 && Math.abs(d[j + 2]) < 5.5 || (Math.abs(d[j] - 1) < 1.9 && d[j + 2] > 5 && d[j + 2] < 7.5);
      const y = dry ? -50 : d[j + 1], k = i * 6;
      b[k] = d[j]; b[k + 1] = y; b[k + 2] = d[j + 2];
      b[k + 3] = d[j] - 0.035; b[k + 4] = y + 0.34; b[k + 5] = d[j + 2];
    }
    this.geo.attributes.position.needsUpdate = true;

    this.next -= dt;
    if (this.next <= 0) this.strike();
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const s = this.pending[i];
      s.t -= dt;
      if (s.t <= 0) { this.flash = s.k; this.pending.splice(i, 1); if (s.k > 0.5) this.bodycam.glitch = Math.max(this.bodycam.glitch, 0.3); }
    }
    this.flash *= Math.exp(-dt * 7);
    this.scene.background.copy(NIGHT).lerp(STRIKE, this.flash);
    this.scene.fog.color.copy(this.scene.background);
    this.lines.material.opacity = 0.45 + this.flash * 0.5;

    this.audio.setIndoors(Math.abs(p.x) < 7 && Math.abs(p.z) < 5);
  }
}
