import * as THREE from 'three';
import { Bodycam } from './bodycam.js';
import { World } from './world.js';
import { Debris } from './debris.js';
import { GameAudio } from './audio.js';
import { Input } from './input.js';
import { Player } from './player.js';

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020306);
scene.fog = new THREE.FogExp2(0x020306, 0.045);

const camera = new THREE.PerspectiveCamera(98, 1, 0.04, 120);
const bodycam = new Bodycam(renderer);
const world = new World(scene);
const debris = new Debris(scene);
const audio = new GameAudio();
const input = new Input(canvas);
const player = new Player({ camera, scene, world, debris, audio, input, bodycam });

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  bodycam.resize(w, h);
}
addEventListener('resize', resize);
resize();

// overlay
const startEl = document.getElementById('start');
const hudEl = document.getElementById('hud');
const stampEl = document.getElementById('stamp');
const hintEl = document.getElementById('hint');
const tapeStart = new Date(2026, 11, 20, 2, 14, 7).getTime();
const pad = (n) => String(n).padStart(2, '0');
let lastStamp = -1;

function updateStamp(time) {
  const sec = Math.floor(time);
  if (sec === lastStamp) return;
  lastStamp = sec;
  const d = new Date(tapeStart + sec * 1000);
  stampEl.textContent = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

let running = false;
let tapeTime = 0;

function begin() {
  audio.start();
  input.lock();
  running = true;
  startEl.classList.add('hidden');
  hudEl.classList.remove('hidden');
  bodycam.glitch = 1;
  setTimeout(() => { hintEl.style.opacity = 0; }, 9000);
}
document.getElementById('play').addEventListener('click', begin);
input.onLockChange = (locked) => {
  if (locked || !running) return;
  running = false;                       // Esc pauses the tape
  startEl.classList.remove('hidden');
};

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (running) {
    tapeTime += dt;
    player.update(dt);
    world.update(dt);
    debris.update(dt);
    updateStamp(tapeTime);
  }
  bodycam.update(dt, now / 1000);
  bodycam.render(scene, camera);
  input.endFrame();
  requestAnimationFrame(frame);
}
player.update(0);
requestAnimationFrame(frame);

// handle for debugging and automated checks
window.__game = { player, world, bodycam, input, begin, setRunning: (v) => { running = v; } };
