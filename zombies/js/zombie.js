// Zombies are jointed voxel bodies. Every part is its own voxel grid with skin
// or cloth outside and flesh and bone inside, so hits carve real holes, limbs
// come off at the joint, and what is left keeps coming.
import * as THREE from 'three';
import { VoxelGrid, voxelMaterial, hash3, shade } from './voxel.js';

const S = 0.025;
const CARVE = 0.05 / S;        // weapon carve radii are given in 5 cm units
const HIP = 0.8;
const RADIUS = 0.28;

const FLESH = [0x7a1a16, 0x8f2620, 0x64100e, 0x9a3530];
const BONE = 0xcfc8ae;
const SHIRTS = [0x3e4852, 0x5a4c32, 0x625e56, 0x44302f, 0x334232, 0x4a4458];
const PANTS = [0x2c3140, 0x3a3428, 0x26282a];
const SKINS = [0x5f6b58, 0x6a6f68, 0x565f52];

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpC = new THREE.Vector3();

const flesh = (x, y, z) => FLESH[(hash3(x, y, z) * FLESH.length) | 0];
const low = (x, y, z, s) => hash3((x >> 2) + s, y >> 2, z >> 2);

// Build a part from a function that returns a colour (or -1) for each cell.
function build(sx, sy, sz, fn) {
  const g = new VoxelGrid(sx, sy, sz);
  for (let z = 0; z < sz; z++) for (let y = 0; y < sy; y++) for (let x = 0; x < sx; x++) {
    // distance to the nearest face of the bounding box: 0 is the surface layer
    const depth = Math.min(x, y, z, sx - 1 - x, sy - 1 - y, sz - 1 - z);
    g.set(x, y, z, fn(x, y, z, depth));
  }
  return g;
}

function makeTemplates(v, stalker = false) {
  // stalkers are charred, unclothed things: one dark colour for everything
  const shirtC = stalker ? 0x1b1719 : SHIRTS[v % SHIRTS.length];
  const pantsC = stalker ? 0x181516 : PANTS[v % PANTS.length];
  const skinC = stalker ? 0x1e1a1c : SKINS[v % SKINS.length];
  // mottled dead skin with bruising and dark veins
  const skin = (x, y, z) => {
    const bruise = low(x, y, z, v * 3);
    let m = 0.8 + hash3(x + v, y, z) * 0.28;
    if (bruise > 0.78) m *= 0.62;
    if (hash3(x + v, y >> 2, z) > 0.94) m *= 0.55;
    return shade(skinC, m);
  };
  const gore = (x, y, z) => shade(0x420a09, 0.65 + hash3(x, y, z + v) * 0.7);
  const cloth = (c, seed) => (x, y, z) => {
    const patch = low(x, y, z, v * 5 + seed);
    if (patch > 0.9) return gore(x, y, z);
    let m = 0.74 + hash3(x + v * 7, y, z) * 0.3;
    if (patch < 0.14) m *= 0.6;                       // grime
    if (y % 7 === 0 && hash3(x, y, v) > 0.5) m *= 0.8; // creases
    return shade(c, m);
  };
  const shirt = cloth(shirtC, 0), pants = cloth(pantsC, 9);
  const inner = (x, y, z, bone) => (bone ? shade(BONE, 0.85 + hash3(x, y, z) * 0.2) : flesh(x, y, z));

  // ---- head: 14 x 15 x 14, face on +z ----
  const oneEye = v % 3 === 1, tornCheek = v % 2 === 0;
  const head = build(14, 15, 14, (x, y, z, depth) => {
    const ex = Math.abs(x - 6.5), ez = Math.abs(z - 6.5);
    // round off the skull and narrow the jaw
    if (ex + ez > 11) return -1;
    if (y > 12 && ex + ez > 9.5 - (y - 13) * 1.5) return -1;
    if (y < 4 && (ex > 5.5 - (3 - y) * 0.5 || z < 2)) return -1;
    const front = z >= 12;
    if (front) {
      const socket = y >= 8 && y <= 10 && ((x >= 2 && x <= 5) || (x >= 8 && x <= 11));
      if (socket) {
        if (z === 13) return -1;
        const right = x >= 8;
        if (y === 9 && (x === 4 || x === 9) && !(oneEye && right)) return 0xe8e2b0;       // dull pupil
        return oneEye && right ? gore(x, y, z) : 0x070505;
      }
      if (y >= 6 && y <= 7 && x >= 6 && x <= 7) return z === 13 ? -1 : 0x120808;           // rotted nose
      const mouth = y >= 2 && y <= 4 && x >= 3 && x <= 10;
      if (mouth) {
        if (z === 13) {
          if (y === 4 && x % 2 === 1) return 0xb8b08a;                                     // upper teeth
          if (y === 2 && (x === 4 || x === 5 || x === 8)) return 0xa8a07c;                 // lower teeth
          return -1;
        }
        return shade(0x2a0606, 0.7 + hash3(x, y, z) * 0.6);
      }
      if (z === 13) {
        if (y === 11 && x >= 1 && x <= 12) return shade(skinC, 0.5);                       // brow
        if (y < 2 && x >= 3 && x <= 10) return gore(x, y, z);                              // chin
        if (tornCheek && x >= 10 && y >= 3 && y <= 7) return flesh(x, y, z);
        if (y === 7 && (x === 3 || x === 4 || x === 9 || x === 10)) return shade(skinC, 0.55);
      }
    }
    const scalp = y >= 13 || (y >= 9 && z <= 1) || (y >= 11 && (x === 0 || x === 13) && z < 9);
    if (depth === 0 || ex + ez > 10) {
      if (scalp && hash3(x >> 1, y >> 1, (z >> 1) + v) > 0.3) return shade(0x15120e, 0.6 + hash3(x, y, z + v) * 0.8);
      return skin(x, y, z);
    }
    if (depth === 1) return inner(x, y, z, true);                                           // skull
    if (y > 5) return shade(0xa9666f, 0.75 + hash3(x, y, z) * 0.4);                         // brain
    return flesh(x, y, z);
  });

  // ---- torso: 20 x 24 x 10 ----
  const ribs = v % 3 === 2;
  const torso = build(20, 24, 10, (x, y, z, depth) => {
    const isRib = y > 9 && y % 3 === 0 && (z === 8 || z === 1 || x === 1 || x === 18);
    const spine = (x === 9 || x === 10) && z >= 1 && z <= 2;
    if (depth === 0) {
      if (ribs && z === 9 && x >= 3 && x <= 9 && y >= 9 && y <= 17 && hash3(x, y, v) > 0.15) return -1;   // old wound
      if (y >= 22 && x >= 7 && x <= 12) return skin(x, y, z);                              // neck
      if (y < 2) return shade(0x14110e, 0.8 + hash3(x, y, z) * 0.4);                       // belt
      if (z === 9 && y > 12 && Math.abs(x - 9.5) < (22 - y) * 0.45 && hash3(x, y, v + 3) > 0.35) return gore(x, y, z);  // bib of blood
      return shirt(x, y, z);
    }
    return inner(x, y, z, isRib || spine);
  });

  const limb = (sx, sy, sz, surface, bx, bz) => build(sx, sy, sz, (x, y, z, depth) => {
    if (depth === 0) return surface(x, y, z);
    return inner(x, y, z, Math.abs(x - bx) < 1 && Math.abs(z - bz) < 1);
  });
  const upperArm = limb(6, 14, 6, (x, y, z) => (y >= 5 ? shirt(x, y, z) : skin(x, y, z)), 2.5, 2.5);
  const lowerArm = limb(6, 14, 6, (x, y, z) => {
    if (y < 4) {                                                                           // hand
      if (y < 2 && x % 2 === 1 && z > 2) return 0x1a0605;                                  // gaps between fingers
      return hash3(x, y, z + v) > 0.45 ? gore(x, y, z) : skin(x, y, z);
    }
    return skin(x, y, z);
  }, 2.5, 2.5);
  const upperLeg = limb(8, 16, 8, pants, 3.5, 4);
  const lowerLeg = build(8, 16, 10, (x, y, z, depth) => {
    if (z >= 8 && y > 3) return -1;                                                        // only the shoe sticks forward
    const d = Math.min(x, 7 - x, z, y, 15 - y, (y > 3 ? 7 : 9) - z);
    if (y < 4) return shade(y === 0 ? 0x0c0b0a : 0x1a1612, 0.8 + hash3(x, y, z) * 0.4);    // shoe
    if (d === 0) return y > 12 && low(x, y, z, v) > 0.7 ? skin(x, y, z) : pants(x, y, z);  // torn at the knee
    return inner(x, y, z, Math.abs(x - 3.5) < 1 && Math.abs(z - 4) < 1);
  });

  const tpl = (grid, pivot) => ({ grid, pivot, geo: grid.toGeometry(S, ...pivot), total: grid.count() });
  return {
    head: tpl(head, [7, 0, 7]),
    torso: tpl(torso, [10, 0, 5]),
    upperArm: tpl(upperArm, [3, 14, 3]),
    lowerArm: tpl(lowerArm, [3, 14, 3]),
    upperLeg: tpl(upperLeg, [4, 16, 4]),
    lowerLeg: tpl(lowerLeg, [4, 16, 4]),
  };
}

let TEMPLATES = null;
let STALKER = null;

const eyeGeo = new THREE.BoxGeometry(0.028, 0.028, 0.012);
const EYE = {
  walker: new THREE.MeshBasicMaterial({ color: 0x5a5430 }),
  brute: new THREE.MeshBasicMaterial({ color: 0x7a6a30 }),
  stalker: new THREE.MeshBasicMaterial({ color: 0xd02a18 }),
};

const MULT = { head: 2.5, torso: 1, arm: 0.6, leg: 0.6 };

export class Zombie {
  constructor(game, x, z, stats) {
    TEMPLATES ||= [0, 1, 2, 3, 4, 5].map((v) => makeTemplates(v));
    this.game = game;
    this.kind = stats.kind || 'walker';
    this.scale = this.kind === 'brute' ? 1.35 : this.kind === 'stalker' ? 0.94 : 1;
    const variant = (Math.random() * TEMPLATES.length) | 0;
    if (this.kind === 'stalker') this.tpl = STALKER ||= makeTemplates(6, true);
    else this.tpl = TEMPLATES[variant];
    this.maxHp = this.hp = stats.hp;
    this.speed = stats.speed;
    this.damage = stats.damage;
    this.pos = new THREE.Vector3(x, 0, z);
    this.yaw = Math.random() * 6.28;
    this.state = 'spawn';
    this.t = 0;
    this.phase = Math.random() * 6.28;
    this.crawl = false;
    this.dead = false;
    this.removed = false;
    this.attackCool = 0;
    this.groan = 1 + Math.random() * 5;
    this.win = null;
    this.side = 1;
    this.fall = 1;
    this.seed = Math.random() * 100;
    this.twitch = 0;
    this.armStyle = Math.random();

    const root = this.root = new THREE.Group();
    const body = this.body = new THREE.Group();
    root.add(body);
    this.parts = [];
    const torso = this.torso = this.part('torso', 'torso', this.tpl.torso, body, 0, 0, 0, null);
    this.head = this.part('head', 'head', this.tpl.head, body, 0, 0.6, 0, null);
    this.arms = []; this.legs = [];
    for (const s of [-1, 1]) {
      const ua = this.part('upperArm', 'arm', this.tpl.upperArm, body, s * 0.325, 0.57, 0, null);
      const la = this.part('lowerArm', 'arm', this.tpl.lowerArm, ua.mesh, 0, -0.35, 0, ua);
      const ul = this.part('upperLeg', 'leg', this.tpl.upperLeg, body, s * 0.13, 0, 0, null);
      const ll = this.part('lowerLeg', 'leg', this.tpl.lowerLeg, ul.mesh, 0, -0.4, 0, ul);
      this.arms.push({ upper: ua, lower: la, s });
      this.legs.push({ upper: ul, lower: ll, s });
    }
    torso.hp = Infinity;
    // eyes catch the light: often the first thing you see of them
    this.eyes = [];
    for (const ex of [4, 9]) {
      if (this.kind !== 'stalker' && variant % 3 === 1 && ex === 9) continue;
      const eye = new THREE.Mesh(eyeGeo, EYE[this.kind]);
      eye.position.set((ex + 0.5 - 7) * S, 9.5 * S, 6 * S + 0.007);
      eye.userData.voxel = [ex, 9, 12];
      this.head.mesh.add(eye);
      this.eyes.push(eye);
    }
    root.scale.setScalar(this.scale);
    root.position.copy(this.pos);
    body.position.y = HIP - 1.9;          // rises out of the ground
    game.scene.add(root);
  }

  part(name, kind, tpl, parent, x, y, z, parentPart) {
    const mesh = new THREE.Mesh(tpl.geo, voxelMaterial);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    const part = {
      name, kind, tpl, mesh, zombie: this, grid: tpl.grid, own: false, alive: true,
      count: tpl.total, hp: this.maxHp * 0.45, parent: parentPart, children: [],
      home: parent, at: new THREE.Vector3(x, y, z),
    };
    if (parentPart) parentPart.children.push(part);
    mesh.userData.part = part;
    this.parts.push(part);
    return part;
  }

  targets(out) {
    for (const p of this.parts) if (p.alive) out.push(p.mesh);
  }

  // ---- damage ----------------------------------------------------------

  // A bullet struck `part` at world `point` travelling along `dir`.
  hit(part, point, dir, weapon, dmgScale = 1) {
    if (!part.alive) return null;
    const fx = this.game.fx, mesh = part.mesh;
    const [ox, oy, oz] = part.tpl.pivot;
    const local = mesh.worldToLocal(tmpA.copy(point));
    const ldir = tmpB.copy(point).add(dir);
    mesh.worldToLocal(ldir).sub(local).normalize();
    local.addScaledVector(ldir, S * 0.8);
    const cx = local.x / S + ox, cy = local.y / S + oy, cz = local.z / S + oz;

    if (!part.own) { part.grid = part.grid.clone(); part.own = true; }
    const g = part.grid, r = weapon.carve * CARVE;
    let removed = 0, flung = 0;
    const R = Math.ceil(r);
    for (let z = Math.floor(cz) - R; z <= cz + R; z++) for (let y = Math.floor(cy) - R; y <= cy + R; y++) for (let x = Math.floor(cx) - R; x <= cx + R; x++) {
      const c = g.get(x, y, z);
      if (c < 0) continue;
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy, z + 0.5 - cz);
      if (d > r - hash3(x, y, z) * 1.3) continue;
      g.set(x, y, z, -1);
      removed++;
      if (flung < 16 && Math.random() < 0.22) {
        flung++;
        mesh.localToWorld(tmpC.set((x + 0.5 - ox) * S, (y + 0.5 - oy) * S, (z + 0.5 - oz) * S));
        fx.chunk(tmpC, dir, c, 2 + Math.random() * 3, S * 1.5);
      }
    }
    if (removed) {
      part.count -= removed;
      this.remesh(part);
      if (part.kind === 'head') for (const e of this.eyes) if (g.get(...e.userData.voxel) < 0) e.visible = false;
    }
    fx.blood(point, dir, 6 + (weapon.carve * 3 | 0), 3.5);
    fx.blood(point, tmpC.copy(dir).multiplyScalar(-0.5), 3, 2);

    const dmg = weapon.damage * dmgScale;
    const head = part.kind === 'head';
    let killed = false;
    if (!this.dead) {
      this.hp -= dmg * MULT[part.kind];
      part.hp -= dmg;
      this.twitch = 0.18;
      if (this.hp <= 0) {
        killed = true;
        if (head) this.sever(part, dir);
        this.die(dir, weapon);
      }
    } else {
      part.hp -= dmg;
    }
    if (part.alive && part.kind !== 'torso' && (part.hp <= 0 || part.count < part.tpl.total * 0.35)) {
      this.sever(part, dir);
      if (head && !this.dead) { killed = true; this.die(dir, weapon); }
    }
    return { killed, head };
  }

  remesh(part) {
    const mesh = part.mesh;
    if (mesh.userData.ownGeo) mesh.geometry.dispose();
    mesh.geometry = part.grid.toGeometry(S, ...part.tpl.pivot);
    mesh.userData.ownGeo = true;
  }

  // Take a part off. Heads burst; limbs fly off as a single piece.
  sever(part, dir) {
    if (!part.alive || part.kind === 'torso') return;
    const fx = this.game.fx, mesh = part.mesh;
    const stack = [part];
    while (stack.length) { const p = stack.pop(); p.alive = false; stack.push(...p.children); }

    const stumpDir = part.kind === 'head' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, -0.4, 0);
    fx.bleed(part.home, part.at, part.kind === 'head' ? 4 : 2.6, stumpDir);
    this.game.audio.gore(this.pos);

    if (part.kind === 'head') {
      const [ox, oy, oz] = part.tpl.pivot, g = part.grid;
      for (let z = 0; z < g.sz; z++) for (let y = 0; y < g.sy; y++) for (let x = 0; x < g.sx; x++) {
        const c = g.get(x, y, z);
        if (c < 0 || Math.random() < 0.9) continue;
        mesh.localToWorld(tmpC.set((x + 0.5 - ox) * S, (y + 0.5 - oy) * S, (z + 0.5 - oz) * S));
        fx.chunk(tmpC, tmpA.set(dir.x * 0.5, 0.9, dir.z * 0.5), c, 2.5 + Math.random() * 3.5, S * 1.6);
      }
      mesh.getWorldPosition(tmpC).y += 0.2;
      fx.blood(tmpC, tmpA.set(0, 1, 0), 40, 4);
      mesh.parent.remove(mesh);
      if (mesh.userData.ownGeo) mesh.geometry.dispose();
      return;
    }

    this.game.scene.attach(mesh);
    fx.addGib(mesh, tmpA.set(dir.x * 2 + (Math.random() - 0.5) * 2, 2 + Math.random() * 2, dir.z * 2 + (Math.random() - 0.5) * 2));
    mesh.getWorldPosition(tmpC);
    fx.blood(tmpC, dir, 16, 3);
    if (part.kind === 'leg' && !this.crawl) { this.crawl = true; this.attackCool = Math.max(this.attackCool, 0.8); }
  }

  die(dir, weapon) {
    if (this.dead) return;
    this.dead = true;
    this.state = 'dying';
    this.t = 0;
    const facing = tmpA.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.fall = facing.dot(dir) > 0 ? 1 : -1;
    this.fromY = this.body.position.y;
    this.fromLean = this.body.rotation.x;
    this.limp = this.parts.map(() => (Math.random() - 0.5) * 1.6);
    // heavy weapons blow limbs off the corpse
    if (weapon && weapon.gib && Math.random() < weapon.gib) {
      for (const p of this.parts) if (p.alive && p.kind !== 'torso' && !p.parent && Math.random() < 0.6) this.sever(p, dir);
    }
    this.game.onZombieDown(this);
  }

  dispose() {
    if (this.removed) return;
    this.removed = true;
    this.game.scene.remove(this.root);
    for (const p of this.parts) {
      if (p.alive && p.mesh.userData.ownGeo) p.mesh.geometry.dispose();
      p.alive = false;
    }
  }

  // ---- behaviour -------------------------------------------------------

  update(dt) {
    const game = this.game;
    this.t += dt;
    this.twitch = Math.max(0, this.twitch - dt);

    if (this.dead) return this.updateDead(dt);

    const player = game.player;
    const dx = player.pos.x - this.pos.x, dz = player.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    let speed = this.crawl ? Math.max(0.7, this.speed * 0.42) : this.speed;
    let moveX = 0, moveZ = 0, moving = false;

    this.groan -= dt;
    if (this.groan <= 0) {
      this.groan = 3 + Math.random() * 7;
      if (this.kind === 'stalker') game.audio.screech(this.pos, dist); else game.audio.groan(this.pos, dist, this.kind === 'brute');
    }

    switch (this.state) {
      case 'spawn': {
        const k = Math.min(1, this.t / 1.3);
        this.body.position.y = HIP - 1.9 * (1 - k);
        if (Math.random() < dt * 20) game.fx.burst(tmpA.set(this.pos.x, 0.05, this.pos.z), tmpB.set(0, 1, 0), 0x3b2d1f, 2, 1.6, 0.04);
        if (k >= 1) this.state = 'chase';
        break;
      }
      case 'chase': {
        const near = game.nav.distAt(this.pos.x, this.pos.z) <= 3;
        if (near && dist < 1.8) {
          moveX = dx; moveZ = dz;
        } else {
          const n = game.nav.next(this.pos.x, this.pos.z);
          if (n.win >= 0) {
            this.win = game.world.windows[n.win];
            this.side = Math.sign((this.pos.x - this.win.center.x) * this.win.normal.x + (this.pos.z - this.win.center.z) * this.win.normal.z) || 1;
            this.state = 'toWindow';
            break;
          }
          if (n.ok) { moveX = n.x - this.pos.x; moveZ = n.z - this.pos.z; } else { moveX = dx; moveZ = dz; }
        }
        moving = true;
        if (near && dist < (this.crawl ? 1.05 : 1.15) * this.scale && this.attackCool <= 0) { this.state = 'attack'; this.t = 0; }
        break;
      }
      case 'toWindow': {
        const w = this.win;
        const tx = w.center.x + w.normal.x * this.side * 0.62, tz = w.center.z + w.normal.z * this.side * 0.62;
        moveX = tx - this.pos.x; moveZ = tz - this.pos.z;
        moving = true;
        if (Math.hypot(moveX, moveZ) < 0.3) { this.state = w.count > 0 ? 'tear' : 'climb'; this.t = 0; this.from = this.pos.clone(); }
        break;
      }
      case 'tear': {
        const w = this.win;
        this.faceTo(w.center.x - this.pos.x, w.center.z - this.pos.z, dt);
        if (dist < 1.25 && this.attackCool <= 0) { this.state = 'attack'; this.t = 0; this.resume = 'tear'; break; }
        if (w.count <= 0) { this.state = 'climb'; this.t = 0; this.from = this.pos.clone(); break; }
        if (this.t > (this.kind === 'stalker' ? 0.6 : this.kind === 'brute' ? 0.9 : 1.5)) {
          this.t = 0;
          game.world.setPlanks(w, w.count - 1);
          tmpA.set(w.center.x, 1.4, w.center.z);
          game.fx.burst(tmpA, tmpB.copy(w.normal).multiplyScalar(this.side), 0x543a22, 14, 3, 0.06);
          game.audio.plank(tmpA);
          if (dist < 7) game.bodycam.glitch = Math.max(game.bodycam.glitch, 0.4);
        }
        break;
      }
      case 'climb': {
        const w = this.win, k = Math.min(1, this.t / 1.25);
        const tx = w.center.x - w.normal.x * this.side * 0.66, tz = w.center.z - w.normal.z * this.side * 0.66;
        this.pos.x = this.from.x + (tx - this.from.x) * k;
        this.pos.z = this.from.z + (tz - this.from.z) * k;
        this.faceTo(tx - this.from.x, tz - this.from.z, dt);
        this.climbK = k;
        if (k >= 1) { this.state = 'chase'; this.climbK = 0; }
        break;
      }
      case 'attack': {
        this.faceTo(dx, dz, dt);
        if (this.t > 0.42 && !this.struck) {
          this.struck = true;
          if (dist < 1.5 * this.scale && game.nav.distAt(this.pos.x, this.pos.z) <= 4) player.hurt(this.damage, this.pos);
        }
        if (this.t > 0.8) {
          this.struck = false;
          this.attackCool = 0.5;
          this.state = this.resume || 'chase';
          this.resume = null;
          this.t = 0;
        }
        break;
      }
    }
    this.attackCool -= dt;

    if (moving) {
      const len = Math.hypot(moveX, moveZ) || 1;
      this.pos.x += (moveX / len) * speed * dt;
      this.pos.z += (moveZ / len) * speed * dt;
      this.faceTo(moveX, moveZ, dt);
      this.phase += speed * dt * (this.crawl ? 5 : 3.4);
    }
    if (this.state !== 'climb' && this.state !== 'spawn') {
      // keep off the player and out of the furniture
      const keep = 0.8 * this.scale;
      if (dist < keep && dist > 0.001) { this.pos.x -= (dx / dist) * (keep - dist); this.pos.z -= (dz / dist) * (keep - dist); }
      game.world.resolve(this.pos, RADIUS, false);
    }
    this.root.position.set(this.pos.x, 0, this.pos.z);
    this.root.rotation.y = this.yaw;
    this.animate(dt, moving);
  }

  faceTo(dx, dz, dt) {
    if (Math.abs(dx) + Math.abs(dz) < 1e-4) return;
    let d = Math.atan2(dx, dz) - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * (1 - Math.exp(-dt * 7));
  }

  animate(dt, moving) {
    const p = this.phase, t = this.t, body = this.body;
    const ease = 1 - Math.exp(-dt * 10);
    const lerp = (obj, key, v) => { obj[key] += (v - obj[key]) * ease; };
    const jerk = this.twitch > 0 ? (Math.random() - 0.5) * 0.5 : 0;
    const attack = this.state === 'attack' ? Math.sin(Math.min(1, t / 0.5) * Math.PI) : 0;
    const tearing = this.state === 'tear' ? Math.sin(t * 9) : 0;

    if (this.state === 'spawn') {
      for (const a of this.arms) if (a.upper.alive) a.upper.mesh.rotation.x = -2.6 + Math.sin(t * 6 + a.s) * 0.3;
      return;
    }

    if (this.crawl) {
      lerp(body.position, 'y', 0.2 + (this.climbK ? Math.sin(this.climbK * Math.PI) * 0.95 : 0));
      lerp(body.rotation, 'x', 1.38);
      body.rotation.z = Math.sin(p) * 0.12 + jerk;
      if (this.head.alive) this.head.mesh.rotation.x = -1.0 + Math.sin(this.seed + t * 2) * 0.15;
      for (const a of this.arms) {
        if (!a.upper.alive) continue;
        a.upper.mesh.rotation.x = Math.PI - 0.3 + Math.sin(p + a.s * 1.57) * 0.55 - attack * 0.6;
        a.upper.mesh.rotation.z = a.s * 0.25;
        if (a.lower.alive) a.lower.mesh.rotation.x = -0.5 - Math.max(0, Math.cos(p + a.s * 1.57)) * 0.7;
      }
      for (const l of this.legs) {
        if (!l.upper.alive) continue;
        lerp(l.upper.mesh.rotation, 'x', Math.sin(p * 0.5 + l.s) * 0.12);
        if (l.lower.alive) lerp(l.lower.mesh.rotation, 'x', 0.1);
      }
      return;
    }

    const climb = this.climbK ? Math.sin(this.climbK * Math.PI) : 0;
    const stride = moving ? 1 : 0;
    lerp(body.position, 'y', HIP - Math.abs(Math.sin(p)) * 0.03 * stride + climb * 0.5);
    lerp(body.rotation, 'x', (this.kind === 'stalker' ? 0.62 : 0.16) + attack * 0.45 + climb * 0.9 + tearing * 0.08);
    body.rotation.z = Math.sin(p) * 0.07 * stride + Math.sin(t * 1.3 + this.seed) * 0.03 + jerk;
    if (this.head.alive) {
      this.head.mesh.rotation.z = Math.sin(t * 1.7 + this.seed) * 0.22 + jerk;
      this.head.mesh.rotation.x = -0.1 + Math.sin(t * 2.3 + this.seed) * 0.1 - attack * 0.3;
    }
    for (const a of this.arms) {
      if (!a.upper.alive) continue;
      // one arm reaches, the other hangs, depending on the individual
      const reach = this.kind === 'stalker' ? 0.75 : (a.s > 0) === (this.armStyle > 0.5) || this.armStyle > 0.8 ? 1 : 0.35;
      let rx = -1.35 * reach + Math.sin(p + a.s) * 0.18 * stride + Math.sin(t * 2 + a.s + this.seed) * 0.06;
      rx = rx * (1 - attack) + (-2.3 + attack * 1.2) * attack;
      if (this.state === 'tear') rx = -1.5 + tearing * 0.5 * a.s;
      lerp(a.upper.mesh.rotation, 'x', rx);
      a.upper.mesh.rotation.z = a.s * (0.12 + attack * -0.25);
      if (a.lower.alive) lerp(a.lower.mesh.rotation, 'x', -0.25 - reach * 0.2 - attack * 0.6);
    }
    for (const l of this.legs) {
      if (!l.upper.alive) continue;
      const sw = Math.sin(p + (l.s > 0 ? 0 : Math.PI));
      lerp(l.upper.mesh.rotation, 'x', -sw * 0.55 * stride - climb * 0.8);
      if (l.lower.alive) lerp(l.lower.mesh.rotation, 'x', Math.max(0, sw) * 0.85 * stride + 0.06 + climb * 0.9);
    }
  }

  updateDead(dt) {
    const body = this.body;
    if (this.state === 'dying') {
      const k = Math.min(1, this.t / 0.55), e = k * k;
      const flat = this.crawl ? 1.5 : this.fall * 1.5;
      body.rotation.x = this.fromLean + (flat - this.fromLean) * e;
      body.position.y = this.fromY + (0.14 - this.fromY) * e;
      this.parts.forEach((p, i) => {
        if (p.alive && p.kind !== 'torso' && p.kind !== 'head') p.mesh.rotation.x += (this.limp[i] - p.mesh.rotation.x) * e * 0.3;
      });
      if (k >= 1) {
        this.state = 'corpse';
        this.t = 0;
        this.game.fx.pool(this.pos.x + Math.sin(this.yaw) * this.fall * 0.5, this.pos.z + Math.cos(this.yaw) * this.fall * 0.5, 0.9 + Math.random() * 0.8);
        this.game.audio.thud(this.pos);
      }
    } else if (this.t > 16) {
      this.root.position.y -= dt * 0.18;
      if (this.t > 18.5) this.dispose();
    }
  }
}
