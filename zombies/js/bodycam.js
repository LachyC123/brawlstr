// Bodycam look: the scene renders to a low-res HDR target, then one fullscreen
// pass applies lens distortion, chromatic aberration, exposure, grain,
// compression blocking, signal glitches and vignette.
import * as THREE from 'three';

const INTERNAL_HEIGHT = 600;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene;
uniform vec2 uRes;
uniform float uTime, uExposure, uFlash, uGlitch, uAspect, uNoise, uHurt;
uniform vec2 uFlashPos, uBand;
uniform vec3 uFlashCol;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 lens(vec2 uv, float k) {
  vec2 c = uv - 0.5;
  c.x *= uAspect;
  float r2 = dot(c, c);
  float f = 1.0 + k * r2 + k * 0.6 * r2 * r2;
  float rm = 0.25 * (uAspect * uAspect + 1.0);
  c *= f / (1.0 + k * rm * 0.9);
  c.x /= uAspect;
  return c + 0.5;
}

void main() {
  vec2 uv = vUv;

  // horizontal row tearing when the signal is disturbed
  float row = floor(uv.y * uRes.y / 5.0);
  float tear = step(1.0 - uGlitch * 0.55, hash(vec2(row, floor(uTime * 30.0))));
  uv.x += tear * (hash(vec2(row, uTime)) - 0.5) * 0.14 * uGlitch;

  // occasional macroblock slip, like a starved video encoder
  vec2 blk = floor(uv * uRes / 8.0);
  float bj = hash(blk + floor(uTime * 12.0));
  uv += step(0.992 - uGlitch * 0.25, bj) * (vec2(hash(blk), hash(blk + 7.0)) - 0.5) * 0.012;

  // the report punches the picture in and smears the colour channels apart
  uv = 0.5 + (uv - 0.5) * (1.0 - uFlash * 0.03);
  float k = 0.42, ca = 0.04 * (1.0 + uFlash * 3.0);
  vec2 lr = lens(uv, k * (1.0 + ca)), lg = lens(uv, k), lb = lens(uv, k * (1.0 - ca));
  vec3 col = vec3(texture2D(tScene, lr).r, texture2D(tScene, lg).g, texture2D(tScene, lb).b);
  float inside = step(0.0, lg.x) * step(lg.x, 1.0) * step(0.0, lg.y) * step(lg.y, 1.0);

  // A muzzle flash is shorter than the sensor readout, so a rolling shutter
  // only catches it across a band of rows; the rest of the frame gets the spill.
  float band = smoothstep(uBand.x - 0.03, uBand.x, vUv.y) * (1.0 - smoothstep(uBand.y, uBand.y + 0.03, vUv.y));
  float gain = uFlash * mix(0.3, 1.0, band);
  vec2 fd = vUv - uFlashPos;
  fd.x *= uAspect;
  float glow = exp(-dot(fd, fd) * 16.0) + 0.7 * exp(-abs(fd.y) * 60.0) * exp(-abs(fd.x) * 1.5);
  col = col * uExposure * (1.0 + gain * 6.0) + uFlashCol * glow * uFlash * 3.0;
  col = col / (1.0 + col);                       // highlights roll off and clip
  col = mix(col, vec3(1.0, 0.9, 0.72) * (0.55 + uFlashCol * 0.6), gain * 0.3);

  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, 0.72 - uHurt * 0.5) * vec3(0.95 + uHurt * 0.2, 1.02 - uHurt * 0.12, 1.0 - uHurt * 0.14);

  // sensor gain noise, heavier in the dark
  col += 0.004;

  vec2 c = vUv - 0.5;
  float v = smoothstep(0.78 - uHurt * 0.3, 0.22 - uHurt * 0.12, length(c * vec2(1.0, 0.92)));
  col *= mix(0.12, 1.0, v) * inside;

  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  float n = hash(floor(vUv * uRes) + fract(uTime) * 91.7) - 0.5;
  col += n * uNoise * (0.45 + (1.0 - lum) * 0.55) * inside;
  gl_FragColor = vec4(col, 1.0);
}`;

export class Bodycam {
  constructor(renderer) {
    this.renderer = renderer;
    this.target = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.uniforms = {
      tScene: { value: this.target.texture },
      uRes: { value: new THREE.Vector2() },
      uTime: { value: 0 },
      uExposure: { value: 1 },
      uFlash: { value: 0 },
      uGlitch: { value: 0 },
      uAspect: { value: 1 },
      uNoise: { value: 0.08 },
      uHurt: { value: 0 },
      uFlashPos: { value: new THREE.Vector2(0.6, 0.4) },
      uBand: { value: new THREE.Vector2(0, 1) },
      uFlashCol: { value: new THREE.Color(1, 0.62, 0.3) },
    };
    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadScene.add(new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: FRAG,
        depthTest: false,
        depthWrite: false,
      }),
    ));
    this.scale = 1;           // internal resolution steps down if the machine cannot keep up
    this.avgDt = 1 / 60;
    this.slowT = 0;
    this.fastT = 0;
    this.exposure = 1;
    this.exposureTarget = 1;
    this.flash = 0;
    this.glitch = 0;
    this.hurt = 0;
  }

  resize(w, h) {
    this.w = w; this.h = h;
    const aspect = w / h;
    const ih = Math.round(Math.min(INTERNAL_HEIGHT, h) * this.scale);
    const iw = Math.round(ih * aspect);
    this.target.setSize(iw, ih);
    this.uniforms.uRes.value.set(iw, ih);
    this.uniforms.uAspect.value = aspect;
  }

  // The sensor adapts slowly, so stepping from dark to a lit wall blows out for a moment.
  update(dt, time) {
    this.avgDt += (dt - this.avgDt) * 0.05;
    this.slowT = this.avgDt > 1 / 42 ? this.slowT + dt : 0;
    this.fastT = this.avgDt < 1 / 57 ? this.fastT + dt : 0;
    if (this.slowT > 2.5 && this.scale > 0.55) { this.scale = Math.max(0.55, this.scale - 0.15); this.slowT = 0; this.resize(this.w, this.h); }
    else if (this.fastT > 12 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.15); this.fastT = 0; this.resize(this.w, this.h); }
    this.exposure += (this.exposureTarget - this.exposure) * (1 - Math.exp(-dt * 1.6));
    this.flash *= Math.exp(-dt * 16);
    this.glitch *= Math.exp(-dt * 3.5);
    const u = this.uniforms;
    u.uTime.value = time;
    u.uExposure.value = this.exposure;
    u.uFlash.value = this.flash;
    u.uGlitch.value = Math.min(1, this.glitch + this.hurt * 0.12);
    u.uHurt.value += (this.hurt - u.uHurt.value) * (1 - Math.exp(-dt * 6));
    u.uNoise.value = 0.035 + this.exposure * 0.022;
  }

  render(scene, camera) {
    const r = this.renderer;
    r.setRenderTarget(this.target);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);
  }
}
