import * as THREE from 'three';
import { Bodycam } from './bodycam.js';
import { GameAudio } from './audio.js';
import { Input } from './input.js';
import { Game } from './game.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020306);
scene.fog = new THREE.FogExp2(0x020306, 0.045);

const camera = new THREE.PerspectiveCamera(98, 1, 0.04, 120);
const bodycam = new Bodycam(renderer);
const audio = new GameAudio();
const input = new Input(canvas);

// settings and best round persist between tapes
const saved = (() => { try { return JSON.parse(localStorage.getItem('unit7') || '{}'); } catch { return {}; } })();
const settings = { sens: saved.sens ?? 1, volume: saved.volume ?? 0.8 };
let best = saved.best ?? 0;
const save = () => { try { localStorage.setItem('unit7', JSON.stringify({ ...settings, best })); } catch { /* private mode */ } };
audio.setVolume(settings.volume);
for (const key of ['sens', 'volume']) {
  const el = $(key);
  el.value = settings[key];
  el.addEventListener('input', () => {
    settings[key] = Number(el.value);
    if (key === 'volume') audio.setVolume(settings.volume);
    save();
  });
}
const showBest = () => { $('best').textContent = best ? `Longest tape on file: round ${best}` : ''; };
showBest();

// The overlay is the camera's own display plus the few things a player must know.
let msgTimer = 0;
let subTimer = 0;
const hud = {
  points(total, delta) {
    $('points').textContent = String(total).padStart(5, '0');
    if (!delta) return;
    const el = $('delta');
    el.textContent = (delta > 0 ? '+' : '') + delta;
    el.className = delta > 0 ? 'gain' : 'loss';
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  },
  round(n) { $('round').textContent = `ROUND ${String(n).padStart(2, '0')}`; },
  message(text, seconds) { $('msg').textContent = text; $('msg').style.opacity = 1; msgTimer = seconds; },
  sub(text, seconds) { $('sub').textContent = text; $('sub').style.opacity = 1; subTimer = seconds; },
  buffs(text) { if ($('buffs').textContent !== text) $('buffs').textContent = text; },
  prompt(text) { if ($('prompt').textContent !== text) $('prompt').textContent = text; },
  ammo(slot, reloading) {
    const text = !slot ? '' : reloading ? `${slot.def.name.toUpperCase()}  RELOADING` : `${slot.def.name.toUpperCase()}  ${slot.ammo} / ${slot.reserve}`;
    if ($('ammo').textContent !== text) $('ammo').textContent = text;
  },
  perks(list) {
    $('perks').innerHTML = list.map((p) => `<span style="background:#${p.color.toString(16).padStart(6, '0')}">${p.name[0]}</span>`).join('');
  },
  end(s) {
    const record = s.round > best;
    if (record) { best = s.round; save(); }
    $('end-stats').textContent = `Survived to round ${s.round} · ${s.kills} put down · ${s.headshots} headshots` + (record ? ' · longest tape on file' : '');
    $('end').classList.remove('hidden');
    document.exitPointerLock?.();
  },
};

const game = new Game({ scene, camera, bodycam, input, audio, hud, settings });

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  bodycam.resize(w, h);
}
addEventListener('resize', resize);
resize();

const tapeStart = new Date(2026, 11, 20, 2, 14, 7).getTime();
const pad = (n) => String(n).padStart(2, '0');
let lastStamp = -1;
function updateStamp(time) {
  const sec = Math.floor(time);
  if (sec === lastStamp) return;
  lastStamp = sec;
  const d = new Date(tapeStart + sec * 1000);
  $('stamp').textContent = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

let running = false;
let tapeTime = 0;

function begin() {
  audio.start();
  input.lock();
  running = true;
  $('start').classList.add('hidden');
  $('hud').classList.remove('hidden');
  bodycam.glitch = 1;
  setTimeout(() => { $('hint').style.opacity = 0; }, 14000);
}
$('play').addEventListener('click', begin);
$('again').addEventListener('click', () => location.reload());
input.onLockChange = (locked) => {
  if (locked || !running || game.ended) return;
  running = false;                       // Esc pauses the tape
  audio.suspend();
  $('play').textContent = '▶ RESUME PLAYBACK';
  $('start').classList.remove('hidden');
};

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (running) {
    tapeTime += dt;
    game.update(dt);
    audio.setListener(camera);
    updateStamp(tapeTime);
    if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) $('msg').style.opacity = 0; }
    if (subTimer > 0) { subTimer -= dt; if (subTimer <= 0) $('sub').style.opacity = 0; }
  }
  bodycam.update(dt, now / 1000);
  bodycam.render(scene, camera);
  input.endFrame();
  requestAnimationFrame(frame);
}
game.player.update(0);
requestAnimationFrame(frame);

// handle for debugging and automated checks
window.__game = { game, begin, setRunning: (v) => { running = v; } };
