// Round survival rules: spawning and scaling the horde, points, bullets and
// knife hits, and everything the player can buy or use around the house.
import * as THREE from 'three';
import { World } from './world.js';
import { Nav } from './nav.js';
import { Fx } from './fx.js';
import { Weather } from './weather.js';
import { Player } from './player.js';
import { Zombie } from './zombie.js';
import { WEAPONS, KNIFE, CRATE_POOL, worldModel } from './weapons.js';
import * as props from './props.js';

const MAX_ALIVE = 22;
const MAX_CORPSES = 12;
const CRATE_COST = 950;

const PERKS = [
  { id: 'coagulant', name: 'Coagulant', desc: 'survive far more hits', cost: 2500, color: 0x9a2420, x: -1.2, z: -0.33, rot: 2 },
  { id: 'twitch', name: 'Twitch', desc: 'reload twice as fast', cost: 3000, color: 0x2a5a9a, x: 6.67, z: 0.8, rot: 3 },
  { id: 'adrenal', name: 'Adrenal', desc: 'run faster and never tire', cost: 2000, color: 0xb09a20, x: 2.33, z: -4.2, rot: 1 },
  { id: 'hollowpoint', name: 'Hollowpoint', desc: 'bullets hit a third harder', cost: 3500, color: 0x6a3a8a, x: 11.72, z: -12, rot: 3 },
];

const WALL_GUNS = [
  { id: 'shotgun', cost: 500, x: -0.12, z: 1.0, axis: 'z' },
  { id: 'smg', cost: 1000, x: -0.12, z: -1.0, axis: 'z' },
  { id: 'carbine', cost: 1500, x: 3.1, z: 5.15, axis: 'x' },
];

const CRATE_SPOTS = [
  { x: 2.45, z: 4.1, rot: 1 },
  { x: 14, z: -10.0, rot: 0 },
];

const DROPS = {
  ammo: { color: 0x4fb060, text: 'AMMUNITION RESUPPLY', weight: 3 },
  insta: { color: 0xc03a2a, text: 'ONE-SHOT KILLS', weight: 2 },
  double: { color: 0xc9b040, text: 'DOUBLE POINTS', weight: 2 },
  boards: { color: 0x9a6a3a, text: 'BARRICADES REBUILT', weight: 2 },
  purge: { color: 0xc8d0d8, text: 'PURGE', weight: 1 },
};

const INTRO = [
  [1.2, 'DISPATCH: Unit 7, welfare check at Harrow Farm, County Road 9. Caller reported screaming.'],
  [6, 'UNIT 7: On scene. Windows are boarded from the inside. Nobody is answering.'],
  [10.5, "DISPATCH: Unit 7, be advised, we're getting more calls from your ar—"],
  [13.5, '[ SIGNAL LOST ]'],
];

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Game {
  constructor({ scene, camera, bodycam, input, audio, hud, settings }) {
    Object.assign(this, { scene, camera, bodycam, input, audio, hud, settings });
    this.world = new World(scene);
    this.nav = new Nav(this.world);
    this.fx = new Fx(scene, this.world);
    this.weather = new Weather(scene, audio, bodycam);
    this.player = new Player(this);

    this.zombies = [];
    this.targetList = [];
    this.targetsDirty = true;
    this.raycaster = new THREE.Raycaster();
    this.round = 0;
    this.phase = 'break';
    this.timer = 15;
    this.time = 0;
    this.subs = INTRO.map(([at, text]) => ({ at, text }));
    this.said = new Set();
    this.special = false;
    this.fogTarget = 0.045;
    this.buffs = { insta: 0, double: 0 };
    this.drops = [];
    this.dropsThisRound = 0;
    this.ambient = 20;
    this.toSpawn = 0;
    this.spawnTimer = 0;
    this.points = 500;
    this.kills = 0;
    this.headshots = 0;
    this.navTimer = 0;
    this.repairPts = 0;
    this.over = false;
    this.overT = 0;
    this.interactables = [];
    this.holdT = 0;

    this.setupDoors();
    this.setupWindows();
    this.setupWallGuns();
    this.setupPower();
    this.setupPerks();
    this.setupCrate();
    this.setupBench();
    this.setupCans();
    this.dressScene();
    this.nav.rebuild();
    this.nav.compute(this.player.pos.x, this.player.pos.z);
    hud.points(this.points);
  }

  // ---- economy ---------------------------------------------------------

  earn(n) {
    if (this.buffs.double > 0) n *= 2;
    this.points += n;
    this.hud.points(this.points, n);
  }

  // Queue a line of radio traffic; each distinct `key` is only ever said once.
  say(text, key = null, delay = 0) {
    if (key) { if (this.said.has(key)) return; this.said.add(key); }
    this.subs.push({ at: this.time + delay, text });
  }

  spend(cost) {
    if (this.points < cost) {
      this.hud.message('NOT ENOUGH POINTS', 1.2);
      this.audio.deny();
      return false;
    }
    this.points -= cost;
    this.hud.points(this.points, -cost);
    this.audio.buy();
    return true;
  }

  // ---- things to buy and use -------------------------------------------

  setupDoors() {
    for (const door of this.world.doors) {
      if (door.sealed) continue;
      this.interactables.push({
        pos: door.pos, r: 1.6,
        prompt: () => (door.open ? null : `Clear the way to ${door.name} — ${door.cost}`),
        use: () => {
          if (!this.spend(door.cost)) return;
          this.world.openDoor(door);
          this.nav.rebuild();
          this.fx.burst(door.pos, tmpA.set(0, 0.5, 0), 0x543a22, 40, 3, 0.07);
          this.audio.plank(door.pos);
        },
      });
    }
  }

  setupWindows() {
    for (const win of this.world.windows) {
      const pos = new THREE.Vector3(win.center.x, 1.2, win.center.z);
      this.interactables.push({
        pos, r: 1.5, hold: true,
        prompt: () => (win.count < win.max ? 'Hold E to board up the window' : null),
        use: (dt) => {
          this.holdT += dt;
          if (this.holdT < 0.8) return;
          this.holdT = 0;
          this.world.setPlanks(win, win.count + 1);
          this.audio.hammer(pos);
          if (this.repairPts < 80) { this.repairPts += 10; this.earn(10); }
        },
      });
    }
  }

  setupWallGuns() {
    const board = new THREE.MeshLambertMaterial({ color: 0x6f6a58 });
    for (const g of WALL_GUNS) {
      const def = WEAPONS[g.id];
      const len = def.size[2] * 0.01 + 0.2;
      const back = new THREE.Mesh(new THREE.BoxGeometry(g.axis === 'z' ? 0.03 : len, 0.42, g.axis === 'z' ? len : 0.03), board);
      back.position.set(g.x, 1.35, g.z);
      back.receiveShadow = true;
      this.scene.add(back);
      const mesh = worldModel(def);
      mesh.position.set(g.x + (g.axis === 'z' ? -0.035 : 0), 1.33, g.z + (g.axis === 'x' ? 0.035 : 0));
      if (g.axis === 'x') mesh.rotation.y = Math.PI / 2;
      mesh.position.addScaledVector(g.axis === 'z' ? tmpA.set(0, 0, 1) : tmpA.set(1, 0, 0), (def.grip[1] - def.size[2] / 2) * 0.01);
      this.scene.add(mesh);
      const pos = g.axis === 'z' ? new THREE.Vector3(g.x - 0.55, 1.3, g.z) : new THREE.Vector3(g.x, 1.3, g.z + 0.55);
      this.interactables.push({
        pos, r: 1.3, los: true,
        prompt: () => (this.player.has(g.id) ? `Ammunition for the ${def.name.toLowerCase()} — ${g.cost / 2}` : `Take the ${def.name.toLowerCase()} — ${g.cost}`),
        use: () => {
          const owned = this.player.slots.find((s) => s.def.id === g.id);
          if (!this.spend(owned ? g.cost / 2 : g.cost)) return;
          if (owned) { owned.ammo = owned.def.mag; owned.reserve = owned.def.reserve; this.player.ammoFlash = 2.5; } else this.player.give(g.id);
        },
      });
    }
  }

  setupPower() {
    this.world.voxel(props.generator(), 5, 0, -0.5, 2);
    const pos = new THREE.Vector3(5, 0.8, -1.25);
    this.interactables.push({
      pos, r: 1.3, los: true,
      prompt: () => (this.world.power ? null : 'Start the generator'),
      use: () => {
        this.world.setPower(true);
        this.audio.power(pos);
        this.hud.message('POWER RESTORED', 2.5);
        this.say('UNIT 7: Generator is running. Lights are back.', 'power', 1.5);
        this.bodycam.glitch = 1;
      },
    });
  }

  setupPerks() {
    for (const p of PERKS) {
      this.world.voxel(props.perkCabinet(p.color), p.x, 0, p.z, p.rot);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.2), new THREE.MeshBasicMaterial({ color: 0x151515 }));
      lamp.position.set(p.x, 1.93, p.z);
      this.scene.add(lamp);
      p.lamp = lamp;
      const pos = new THREE.Vector3(p.x + Math.sin(p.rot * Math.PI / 2) * 0.7, 1.2, p.z + Math.cos(p.rot * Math.PI / 2) * 0.7);
      this.interactables.push({
        pos, r: 1.3, los: true,
        prompt: () => {
          if (this.player.perks.has(p.id)) return null;
          if (!this.world.power) return `${p.name} injector — no power`;
          return `${p.name} injector: ${p.desc} — ${p.cost}`;
        },
        use: () => {
          if (!this.world.power) { this.audio.deny(); return; }
          if (!this.spend(p.cost)) return;
          const pl = this.player;
          pl.perks.add(p.id);
          if (p.id === 'coagulant') { pl.maxHp = 250; pl.hp = 250; }
          this.hud.perks(PERKS.filter((q) => pl.perks.has(q.id)));
          this.hud.message(p.name.toUpperCase(), 1.8);
          this.audio.inject();
          this.bodycam.glitch = 0.8;
        },
      });
    }
  }

  setupBench() {
    this.world.voxel(props.workbench(), 1, 0, -4.45, 0);
    const pos = new THREE.Vector3(1, 0.9, -3.7);
    this.interactables.push({
      pos, r: 1.3, los: true,
      prompt: () => {
        const def = this.player.weapon;
        if (def.up) return null;
        if (!this.world.power) return 'Workbench — no power';
        return `Modify the ${def.name.toLowerCase()} at the workbench — 5000`;
      },
      use: () => {
        if (!this.world.power) { this.audio.deny(); return; }
        if (!this.spend(5000)) return;
        this.player.upgrade();
        this.audio.upgrade();
        this.hud.message('WEAPON MODIFIED', 2);
        this.bodycam.glitch = 0.8;
      },
    });
  }

  // Signs that things went wrong here before the camera arrived.
  dressScene() {
    const fx = this.fx, up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 9; i++) fx.decal(new THREE.Vector3(1 + Math.sin(i * 1.7) * 0.3, 0, 1.5 - i * 0.7), up, 0.35 + (i % 3) * 0.15);
    fx.decal(new THREE.Vector3(1, 0, -4.4), up, 1.1);
    fx.decal(new THREE.Vector3(1, 1.1, -4.88), new THREE.Vector3(0, 0, 1), 0.5);
    fx.decal(new THREE.Vector3(1.35, 0.9, -4.88), new THREE.Vector3(0, 0, 1), 0.25);
    fx.decal(new THREE.Vector3(-4.2, 0, -3.2), up, 1.4);
    fx.decal(new THREE.Vector3(4.4, 0.56, 1.9), up, 0.7);
    fx.decal(new THREE.Vector3(-6.88, 1.3, 3.4), new THREE.Vector3(1, 0, 0), 0.4);
  }

  setupCrate() {
    const grid = props.weaponCrate();
    const crate = this.crate = { spot: 0, state: 'idle', t: 0, uses: 0, limit: 4 + (Math.random() * 3 | 0), show: null, pick: null, flip: 0 };
    crate.light = new THREE.PointLight(0x7fd08a, 1.4, 5, 2);
    this.scene.add(crate.light);
    crate.strips = [];
    CRATE_SPOTS.forEach((s, i) => {
      this.world.voxel(grid, s.x, 0, s.z, s.rot);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(s.rot % 2 ? 0.06 : 1.2, 0.03, s.rot % 2 ? 1.2 : 0.06), new THREE.MeshBasicMaterial({ color: 0x101010 }));
      strip.position.set(s.x, 0.57, s.z);
      this.scene.add(strip);
      crate.strips.push(strip);
      const pos = new THREE.Vector3(s.x + Math.sin(s.rot * Math.PI / 2) * 0.85, 0.6, s.z + Math.cos(s.rot * Math.PI / 2) * 0.85);
      this.interactables.push({
        pos, r: 1.4, los: true,
        prompt: () => {
          if (crate.spot !== i) return 'Evidence locker — sealed';
          if (crate.state === 'idle') return `Open the evidence locker — ${CRATE_COST}`;
          if (crate.state === 'ready') return `Take the ${WEAPONS[crate.pick].name.toLowerCase()}`;
          return null;
        },
        use: () => {
          if (crate.spot !== i) { this.audio.deny(); return; }
          if (crate.state === 'idle') {
            if (!this.spend(CRATE_COST)) return;
            crate.state = 'rolling';
            crate.t = 0;
            crate.uses++;
            const pool = CRATE_POOL.filter((id) => !this.player.has(id));
            crate.pick = pool[(Math.random() * pool.length) | 0];
            crate.moving = crate.uses > crate.limit;
            this.audio.crate();
          } else if (crate.state === 'ready') {
            this.player.give(crate.pick);
            this.setCrateShow(null);
            crate.state = 'idle';
          }
        },
      });
    });
    this.placeCrate(0);
  }

  placeCrate(i) {
    const c = this.crate, s = CRATE_SPOTS[i];
    c.spot = i;
    c.light.position.set(s.x, 1.1, s.z);
    c.strips.forEach((m, k) => m.material.color.setHex(k === i ? 0x8fe89a : 0x101010));
  }

  setCrateShow(id) {
    const c = this.crate;
    if (c.show) this.scene.remove(c.show);
    c.show = null;
    if (!id) return;
    const s = CRATE_SPOTS[c.spot];
    c.show = worldModel(WEAPONS[id]);
    c.show.position.set(s.x, 1.0, s.z);
    c.show.rotation.y = s.rot % 2 ? 0 : Math.PI / 2;
    this.scene.add(c.show);
  }

  updateCrate(dt) {
    const c = this.crate;
    c.light.intensity = 1.2 + Math.sin(performance.now() / 300) * 0.4;
    if (c.state === 'rolling') {
      c.t += dt;
      c.flip -= dt;
      if (c.flip <= 0) {
        c.flip = 0.09 + c.t * 0.04;
        this.setCrateShow(CRATE_POOL[(Math.random() * CRATE_POOL.length) | 0]);
      }
      if (c.show) c.show.position.y = 0.75 + Math.min(1, c.t / 2) * 0.4;
      if (c.t > 3.2) {
        if (c.moving) {
          // the locker seals itself and another one unlocks elsewhere
          this.setCrateShow(null);
          this.points += CRATE_COST;
          this.hud.points(this.points, CRATE_COST);
          this.hud.message('LOCKER SEALED — ANOTHER HAS UNLOCKED', 3);
          c.uses = 0;
          c.limit = 4 + (Math.random() * 3 | 0);
          this.placeCrate((c.spot + 1) % CRATE_SPOTS.length);
          c.state = 'idle';
          this.audio.deny();
        } else {
          this.setCrateShow(c.pick);
          c.state = 'ready';
          c.t = 0;
        }
      }
    } else if (c.state === 'ready') {
      c.t += dt;
      if (c.show) { c.show.position.y = 1.15 - c.t * 0.035; c.show.visible = c.t < 7 || Math.sin(c.t * 20) > 0; }
      if (c.t > 9) { this.setCrateShow(null); c.state = 'idle'; }
    }
  }

  // True if nothing solid lies on the straight line between two floor points.
  clear(a, b) {
    for (let i = 1; i <= 6; i++) {
      const k = i / 7;
      if (this.world.solidAt(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)) return false;
    }
    return true;
  }

  updateInteract(dt) {
    const p = this.player.pos;
    let best = null, bestD = 1e9, text = null;
    for (const it of this.interactables) {
      const d = Math.hypot(it.pos.x - p.x, it.pos.z - p.z);
      if (d > it.r || d >= bestD) continue;
      if (it.los && !this.clear(p, it.pos)) continue;
      const pr = it.prompt();
      if (!pr) continue;
      best = it; bestD = d; text = pr;
    }
    this.hud.prompt(best ? (best.hold ? text : `[E] ${text}`) : '');
    if (!best) { this.holdT = 0; return; }
    if (best.hold) {
      if (this.input.down('KeyE')) best.use(dt); else this.holdT = 0;
    } else if (this.input.pressed('KeyE')) {
      best.use();
    }
  }

  // ---- combat ----------------------------------------------------------

  targets() {
    if (this.targetsDirty) {
      this.targetList.length = 0;
      for (const z of this.zombies) if (!z.removed) z.targets(this.targetList);
      this.targetsDirty = false;
    }
    return this.targetList;
  }

  award(res, wasDead) {
    if (wasDead || !res) return;
    this.earn(res.killed ? (res.head ? 100 : 60) : 10);
    if (res.killed && res.head) this.headshots++;
  }

  damageScale() {
    if (this.buffs.insta > 0) return 1e6;
    return this.player.perks.has('hollowpoint') ? 1.35 : 1;
  }

  shoot(origin, dir, def) {
    const rc = this.raycaster;
    rc.set(origin, dir);
    rc.far = 70;
    const zh = rc.intersectObjects(this.targets(), false)[0];
    const wh = rc.intersectObjects(this.world.meshes, false)[0];
    if (zh && (!wh || zh.distance < wh.distance)) {
      const part = zh.object.userData.part, z = part.zombie, wasDead = z.dead;
      const res = z.hit(part, zh.point, dir, def, this.damageScale());
      this.award(res, wasDead);
      this.targetsDirty = true;
      for (let i = 0; i < 2; i++) {                        // red mist hangs where the round went in
        this.fx.puff(zh.point, -dir.x * 0.5 + (Math.random() - 0.5) * 0.8, 0.2 + Math.random() * 0.5, -dir.z * 0.5 + (Math.random() - 0.5) * 0.8,
          0.16, 0.004, 0.004, 0.3 + Math.random() * 0.4, 0.04, 0.2 + Math.random() * 0.12, 0.3, 3, 0.25);
      }
      // spray the wall or floor behind the target
      if (Math.random() < 0.75) {
        rc.set(zh.point, dir);
        rc.far = 3.5;
        const back = rc.intersectObjects(this.world.meshes, false)[0];
        if (back && back.face) {
          const n = tmpA.copy(back.face.normal).transformDirection(back.object.matrixWorld);
          this.fx.decal(back.point, n, 0.25 + Math.random() * 0.6);
        } else if (!back) {
          tmpB.copy(zh.point).addScaledVector(dir, 0.6 + Math.random());
          this.fx.decal(tmpB.setY(0), UP, 0.25 + Math.random() * 0.5);
        }
      }
    } else if (wh) {
      const n = tmpA.copy(wh.face.normal).transformDirection(wh.object.matrixWorld);
      let chip = wh.object.material.userData.chip ?? 0x777777;
      if (wh.object.userData.voxel) {
        const col = wh.object.geometry.attributes.color, i = wh.face.a;
        chip = new THREE.Color(col.getX(i), col.getY(i), col.getZ(i)).getHex();
      }
      if (wh.object.userData.can) { this.explode(wh.object.userData.can); return; }
      if (!wh.object.userData.dynamic) this.fx.decal(wh.point, n, 0.05 + Math.random() * 0.05, 0x060606);
      this.fx.burst(wh.point.addScaledVector(n, 0.02), n, chip, 9, 2.6, 0.035);
      // a puff of plaster dust, and now and then the round sparks off something hard
      for (let i = 0; i < 3; i++) {
        this.fx.puff(wh.point, n.x * (0.4 + Math.random()) + (Math.random() - 0.5) * 0.5, n.y * 0.6 + Math.random() * 0.5, n.z * (0.4 + Math.random()) + (Math.random() - 0.5) * 0.5,
          0.05, 0.048, 0.044, 0.5 + Math.random() * 0.7, 0.03, 0.14 + Math.random() * 0.1, 0.1, 3, 1);
      }
      if (Math.random() < 0.3) this.fx.sparks(wh.point, n, 5, 1, 0.7, 0.3);
    }
  }

  // ---- fuel cans --------------------------------------------------------

  setupCans() {
    const grid = props.fuelCan();
    this.cans = [];
    this.boom = new THREE.PointLight(0xff8a30, 0, 22, 1.4);
    this.scene.add(this.boom);
    this.fuse = [];
    for (const [x, z, rot] of [[-9.5, 3.5, 0], [3.4, 8.6, 1], [10.5, -8.5, 2], [-6, -9.5, 1], [9, 7, 0], [-12, -3, 3]]) {
      if (this.world.solidAt(x, z)) continue;
      const mesh = this.world.voxel(grid, x, 0, z, rot, { collide: false, hit: false });
      const can = { mesh, pos: new THREE.Vector3(x, 0.25, z), alive: false };
      mesh.userData.can = can;
      mesh.visible = false;
      this.cans.push(can);
    }
    this.restockCans();
  }

  restockCans() {
    for (const c of this.cans) {
      if (c.alive) continue;
      c.alive = true;
      c.mesh.visible = true;
      this.world.meshes.push(c.mesh);
    }
  }

  explode(can) {
    if (!can.alive) return;
    can.alive = false;
    can.mesh.visible = false;
    const i = this.world.meshes.indexOf(can.mesh);
    if (i >= 0) this.world.meshes.splice(i, 1);
    const pos = can.pos, fx = this.fx, pl = this.player;
    const RANGE = 4.6;

    for (const z of this.zombies) {
      if (z.removed) continue;
      const d = Math.hypot(z.pos.x - pos.x, z.pos.z - pos.z);
      if (d > RANGE) continue;
      const f = 1 - d / RANGE;
      const dir = new THREE.Vector3(z.pos.x - pos.x, 0, z.pos.z - pos.z).normalize().setY(0.5).normalize();
      const torso = z.parts.find((p) => p.kind === 'torso');
      const wasDead = z.dead;
      if (torso && torso.alive) {
        torso.mesh.getWorldPosition(tmpB).addScaledVector(dir, -0.1);
        this.award(z.hit(torso, tmpB, dir, { carve: 2 + f * 2.2, damage: 250 + 2600 * f * f, gib: 1 }, 1), wasDead);
      }
      for (const p of z.parts) if (p.alive && p.kind !== 'torso' && !p.parent && Math.random() < f * 1.1) z.sever(p, dir);
    }
    this.targetsDirty = true;

    const pd = Math.hypot(pl.pos.x - pos.x, pl.pos.z - pos.z);
    const near = Math.max(0, 1 - pd / 12);
    if (pd < 4 && this.clear(pos, pl.pos)) pl.hurt(75 * (1 - pd / 4), pos);
    pl.shake += 0.35 * near;
    pl.punch = Math.min(9, pl.punch + 8 * near);
    pl.roll += (Math.random() - 0.5) * 0.15 * near;
    this.bodycam.flash = Math.max(this.bodycam.flash, 1.5 * near);
    this.bodycam.uniforms.uBand.value.set(0, 1);
    tmpA.copy(pos).project(this.camera);
    if (tmpA.z < 1) this.bodycam.uniforms.uFlashPos.value.set(tmpA.x * 0.5 + 0.5, tmpA.y * 0.5 + 0.5);
    this.bodycam.uniforms.uFlashCol.value.setRGB(1, 0.55, 0.22);
    this.bodycam.glitch = Math.max(this.bodycam.glitch, near);
    this.bodycam.exposure *= 1 - 0.6 * near;
    this.world.shock = 0.8;
    this.boom.position.set(pos.x, 1.1, pos.z);
    this.boom.intensity = 900;
    this.audio.explosion(pos, pd);

    fx.glowCol.setRGB(1, 0.55, 0.22);
    fx.burst(pos, UP, 0x8e1a12, 14, 7, 0.05);
    fx.burst(pos, UP, 0x2a2118, 34, 6, 0.06);
    fx.sparks(pos, UP, 40, 1, 0.6, 0.2);
    for (let k = 0; k < 30; k++) {                       // fireball
      const a = Math.random() * 6.283, s = Math.random() * 4.5, heat = 0.5 + Math.random();
      fx.puff(pos, Math.cos(a) * s, 1 + Math.random() * 5, Math.sin(a) * s, 2.6 * heat, 1.1 * heat, 0.22 * heat, 0.25 + Math.random() * 0.5, 0.2, 0.5 + Math.random() * 0.5, 2, 2.5, 0);
    }
    for (let k = 0; k < 26; k++) {                       // smoke column
      const a = Math.random() * 6.283, s = Math.random() * 2.2, v = 0.035 + Math.random() * 0.04;
      fx.puff(pos, Math.cos(a) * s, 1.5 + Math.random() * 3.5, Math.sin(a) * s, v, v, v, 2.5 + Math.random() * 3, 0.2, 0.6 + Math.random() * 0.6, 0.5, 1.2, 1);
    }
    fx.decal(tmpA.set(pos.x, 0, pos.z), UP, 2.2, 0x040404);
    for (let k = 0; k < 5; k++) fx.decal(tmpA.set(pos.x + (Math.random() - 0.5) * 3, 0, pos.z + (Math.random() - 0.5) * 3), UP, 0.3 + Math.random() * 0.6, 0x050505);

    // anything else nearby cooks off a moment later
    for (const c of this.cans) if (c.alive && c.pos.distanceTo(pos) < 5) this.fuse.push({ can: c, t: 0.18 + Math.random() * 0.2 });
    this.say('UNIT 7: Fuel can went up. That works.', 'can', 1.2);
  }

  knife(origin, dir) {
    const rc = this.raycaster;
    rc.set(origin, dir);
    rc.far = 1.9;
    const zh = rc.intersectObjects(this.targets(), false)[0];
    if (!zh) return;
    const part = zh.object.userData.part, z = part.zombie, wasDead = z.dead;
    this.award(z.hit(part, zh.point, dir, KNIFE, this.damageScale()), wasDead);
    this.targetsDirty = true;
    this.audio.gore(z.pos);
  }

  onZombieDown(z) {
    this.kills++;
    this.targetsDirty = true;
    this.say('UNIT 7: Shots fired, shots fired! It is still moving!', 'first', 0.4);
    if (this.drops.length < 2 && this.dropsThisRound < 3 && Math.random() < 0.04) this.spawnDrop(z.pos);
    this.lastDown = z.pos.clone();
  }

  spawnDrop(pos, type = null) {
    if (!type) {
      let roll = Math.random() * Object.values(DROPS).reduce((a, d) => a + d.weight, 0);
      for (const [id, d] of Object.entries(DROPS)) { roll -= d.weight; if (roll <= 0) { type = id; break; } }
    }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.22), new THREE.MeshBasicMaterial({ color: DROPS[type].color }));
    mesh.position.set(pos.x, 0.5, pos.z);
    this.scene.add(mesh);
    this.drops.push({ mesh, t: 0, type });
    this.dropsThisRound++;
  }

  collect(type) {
    this.hud.message(DROPS[type].text, 2.2);
    this.audio.powerup();
    if (type === 'ammo') this.player.refill();
    else if (type === 'insta') this.buffs.insta = 20;
    else if (type === 'double') this.buffs.double = 25;
    else if (type === 'boards') for (const w of this.world.windows) this.world.setPlanks(w, w.max);
    else if (type === 'purge') {
      for (const z of [...this.zombies]) {
        if (z.dead) continue;
        tmpB.set(Math.random() - 0.5, 0.5, Math.random() - 0.5);
        z.sever(z.head, tmpB);
        z.die(tmpB, null);
      }
      this.earn(400);
      this.bodycam.flash = 1.2;
    }
  }

  updateDrops(dt) {
    const p = this.player.pos;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.t += dt;
      d.mesh.rotation.y += dt * 2;
      d.mesh.position.y = 0.5 + Math.sin(d.t * 3) * 0.08;
      d.mesh.visible = d.t < 20 || Math.sin(d.t * 18) > 0;
      const near = Math.hypot(d.mesh.position.x - p.x, d.mesh.position.z - p.z) < 1;
      if (near && !this.over) this.collect(d.type);
      if (near || d.t > 26) { this.scene.remove(d.mesh); this.drops.splice(i, 1); }
    }
  }

  onPlayerDeath() {
    this.over = true;
    this.overT = 0;
    this.hud.prompt('');
  }

  // ---- rounds ----------------------------------------------------------

  startRound() {
    this.round++;
    this.phase = 'fight';
    this.repairPts = 0;
    this.dropsThisRound = 0;
    const r = this.round;
    // every fifth round belongs to the stalkers
    this.special = r % 5 === 0;
    this.toSpawn = this.special ? 8 + r : Math.round(4 + r * 2.4 + r * r * 0.15);
    this.spawnTimer = 1.5;
    this.fogTarget = this.special ? 0.085 : 0.045;
    this.hud.round(r);
    if (r > 1 && r % 3 === 1) this.restockCans();
    if (this.special && this.world.power) {                // the generator never survives these
      this.world.setPower(false);
      this.world.shock = 0;
      this.audio.deny();
      this.say('UNIT 7: Lights just went. Generator is down again.', null, 2);
    }
    this.hud.message(this.special ? 'SOMETHING ELSE IS OUT THERE' : `ROUND ${r}`, 3.5);
    if (this.special) this.say('UNIT 7: That is not a person. That is NOT a person.', 'stalker', 4);
    this.audio.sting();
    this.bodycam.glitch = this.special ? 1 : 0.6;
  }

  stats() {
    const r = this.round;
    const hp = r < 10 ? 90 + 40 * (r - 1) : 450 * Math.pow(1.1, r - 9);
    if (this.special) return { kind: 'stalker', hp: hp * 0.55, speed: 3.9 + Math.random() * 0.6, damage: 25 };
    const brutes = this.zombies.filter((z) => !z.dead && z.kind === 'brute').length;
    if (r >= 6 && brutes < 2 && Math.random() < 0.07) {
      this.say('UNIT 7: Big one coming through!', 'brute', 3);
      return { kind: 'brute', hp: hp * 4.5, speed: 1.3, damage: 55 };
    }
    const runner = Math.random() < Math.max(0, Math.min(0.65, (r - 3) * 0.09));
    const speed = runner ? 3.1 + Math.random() * 0.8 : Math.min(2.2, 0.85 + r * 0.1 + Math.random() * 0.5);
    return { kind: 'walker', hp, speed, damage: 34 };
  }

  spawn() {
    const p = this.player.pos;
    for (let tries = 0; tries < 16; tries++) {
      const a = Math.random() * Math.PI * 2, d = 15 + Math.random() * 7;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.hypot(x - p.x, z - p.z) < 10) continue;
      if (this.world.solidAt(x, z) || this.nav.distAt(x, z) >= 999) continue;
      this.zombies.push(new Zombie(this, x, z, this.stats()));
      this.targetsDirty = true;
      return true;
    }
    return false;
  }

  update(dt) {
    if (this.over) {
      this.overT += dt;
      if (this.overT > 3 && !this.ended) {
        this.ended = true;
        this.hud.end({ round: this.round, kills: this.kills, headshots: this.headshots });
      }
    }

    this.time += dt;
    this.player.update(dt);
    this.world.update(dt);
    this.audio.setStatic(this.world.power);
    if (this.boom.intensity > 0.5) this.boom.intensity *= Math.exp(-dt * 9); else this.boom.intensity = 0;
    for (let i = this.fuse.length - 1; i >= 0; i--) {
      if ((this.fuse[i].t -= dt) > 0) continue;
      this.explode(this.fuse[i].can);
      this.fuse.splice(i, 1);
    }
    this.weather.update(dt, this.player.pos);
    this.scene.fog.density += (this.fogTarget - this.scene.fog.density) * (1 - Math.exp(-dt * 0.5));

    // radio traffic
    for (let i = this.subs.length - 1; i >= 0; i--) {
      if (this.subs[i].at > this.time) continue;
      this.hud.sub(this.subs[i].text, 4.6);
      this.audio.radio();
      this.subs.splice(i, 1);
    }

    // the house makes noises of its own
    this.ambient -= dt;
    if (this.ambient <= 0) {
      this.ambient = 12 + Math.random() * 24;
      const a = Math.random() * 6.28, d = 4 + Math.random() * 6;
      this.audio.creak(tmpA.set(this.player.pos.x + Math.cos(a) * d, 0, this.player.pos.z + Math.sin(a) * d));
    }

    const bf = this.buffs;
    bf.insta = Math.max(0, bf.insta - dt);
    bf.double = Math.max(0, bf.double - dt);
    this.hud.buffs((bf.insta > 0 ? `ONE-SHOT ${Math.ceil(bf.insta)}s  ` : '') + (bf.double > 0 ? `2X POINTS ${Math.ceil(bf.double)}s` : ''));

    this.navTimer -= dt;
    if (this.navTimer <= 0) {
      this.navTimer = 0.25;
      this.nav.compute(this.player.pos.x, this.player.pos.z);
    }

    // round flow
    let alive = 0, corpses = 0;
    for (const z of this.zombies) { if (!z.dead) alive++; else corpses++; }
    if (this.phase === 'break') {
      this.timer -= dt;
      if (this.timer <= 0 && !this.over) this.startRound();
    } else {
      this.spawnTimer -= dt;
      if (this.toSpawn > 0 && this.spawnTimer <= 0 && alive < MAX_ALIVE) {
        if (this.spawn()) this.toSpawn--;
        this.spawnTimer = Math.max(0.5, 2.6 - this.round * 0.18) * (0.6 + Math.random() * 0.8);
      }
      if (this.toSpawn === 0 && alive === 0) {
        this.phase = 'break';
        this.timer = 9;
        this.audio.roundEnd();
        this.fogTarget = 0.045;
        if (this.special && this.lastDown) this.spawnDrop(this.lastDown, 'ammo');
      }
    }

    // keep zombies from stacking on one spot
    const zs = this.zombies;
    for (let i = 0; i < zs.length; i++) {
      const a = zs[i];
      if (a.dead || a.state === 'climb' || a.state === 'spawn') continue;
      for (let j = i + 1; j < zs.length; j++) {
        const b = zs[j];
        if (b.dead || b.state === 'climb' || b.state === 'spawn') continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.6 || d < 1e-4) continue;
        const push = (0.6 - d) / 2 / d;
        a.pos.x -= dx * push; a.pos.z -= dz * push;
        b.pos.x += dx * push; b.pos.z += dz * push;
      }
    }

    let extra = corpses - MAX_CORPSES;
    for (let i = zs.length - 1; i >= 0; i--) {
      const z = zs[i];
      z.update(dt);
      if (z.removed) { zs.splice(i, 1); this.targetsDirty = true; }
    }
    for (const z of zs) {
      if (extra <= 0) break;
      if (z.state === 'corpse' && z.t < 16) { z.t = 16; extra--; }
    }

    this.fx.update(dt);
    this.updateCrate(dt);
    this.updateDrops(dt);
    if (!this.over) this.updateInteract(dt);
    for (const p of PERKS) p.lamp.material.color.setHex(this.world.power && !this.player.perks.has(p.id) ? p.color : 0x151515);

    const pl = this.player;
    this.hud.ammo(pl.ammoFlash > 0 || pl.reloading > 0 ? pl.slot : null, pl.reloading > 0);
    this.audio.heartbeat(dt, pl.dead ? 0 : 1 - pl.hp / pl.maxHp);
  }
}
