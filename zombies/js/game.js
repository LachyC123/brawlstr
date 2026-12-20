// Round survival rules: spawning and scaling the horde, points, bullets and
// knife hits, and everything the player can buy or use around the house.
import * as THREE from 'three';
import { World } from './world.js';
import { Nav } from './nav.js';
import { Fx } from './fx.js';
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

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Game {
  constructor({ scene, camera, bodycam, input, audio, hud }) {
    Object.assign(this, { scene, camera, bodycam, input, audio, hud });
    this.world = new World(scene);
    this.nav = new Nav(this.world);
    this.fx = new Fx(scene, this.world);
    this.player = new Player(this);

    this.zombies = [];
    this.targetList = [];
    this.targetsDirty = true;
    this.raycaster = new THREE.Raycaster();
    this.round = 0;
    this.phase = 'break';
    this.timer = 5;
    this.toSpawn = 0;
    this.spawnTimer = 0;
    this.points = 500;
    this.kills = 0;
    this.headshots = 0;
    this.navTimer = 0;
    this.repairPts = 0;
    this.over = false;
    this.overT = 0;
    this.drop = null;
    this.interactables = [];
    this.holdT = 0;

    this.setupDoors();
    this.setupWindows();
    this.setupWallGuns();
    this.setupPower();
    this.setupPerks();
    this.setupCrate();
    this.nav.rebuild();
    this.nav.compute(this.player.pos.x, this.player.pos.z);
    hud.points(this.points);
  }

  // ---- economy ---------------------------------------------------------

  earn(n) { this.points += n; this.hud.points(this.points, n); }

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
      const pos = new THREE.Vector3(g.x, 1.3, g.z);
      this.interactables.push({
        pos, r: 1.5,
        prompt: () => (this.player.has(g.id) ? `Ammunition for the ${def.name.toLowerCase()} — ${g.cost / 2}` : `Take the ${def.name.toLowerCase()} — ${g.cost}`),
        use: () => {
          const owned = this.player.slots.find((s) => s.def.id === g.id);
          if (!this.spend(owned ? g.cost / 2 : g.cost)) return;
          if (owned) { owned.ammo = def.mag; owned.reserve = def.reserve; this.player.ammoFlash = 2.5; } else this.player.give(g.id);
        },
      });
    }
  }

  setupPower() {
    const pos = new THREE.Vector3(5, 0.8, -0.5);
    this.world.voxel(props.generator(), pos.x, 0, pos.z, 2);
    this.interactables.push({
      pos, r: 1.6,
      prompt: () => (this.world.power ? null : 'Start the generator'),
      use: () => {
        this.world.setPower(true);
        this.audio.power(pos);
        this.hud.message('POWER RESTORED', 2.5);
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
      const pos = new THREE.Vector3(p.x, 1.2, p.z);
      this.interactables.push({
        pos, r: 1.5,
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
      const pos = new THREE.Vector3(s.x, 0.6, s.z);
      this.interactables.push({
        pos, r: 1.7,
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

  updateInteract(dt) {
    const p = this.player.pos;
    let best = null, bestD = 1e9, text = null;
    for (const it of this.interactables) {
      const d = Math.hypot(it.pos.x - p.x, it.pos.z - p.z);
      if (d > it.r || d >= bestD) continue;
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

  shoot(origin, dir, def) {
    const rc = this.raycaster;
    rc.set(origin, dir);
    rc.far = 70;
    const zh = rc.intersectObjects(this.targets(), false)[0];
    const wh = rc.intersectObjects(this.world.meshes, false)[0];
    if (zh && (!wh || zh.distance < wh.distance)) {
      const part = zh.object.userData.part, z = part.zombie, wasDead = z.dead;
      const res = z.hit(part, zh.point, dir, def, this.player.perks.has('hollowpoint') ? 1.35 : 1);
      this.award(res, wasDead);
      this.targetsDirty = true;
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
      this.fx.burst(wh.point.addScaledVector(n, 0.02), n, chip, 9, 2.6, 0.035);
    }
  }

  knife(origin, dir) {
    const rc = this.raycaster;
    rc.set(origin, dir);
    rc.far = 1.9;
    const zh = rc.intersectObjects(this.targets(), false)[0];
    if (!zh) return;
    const part = zh.object.userData.part, z = part.zombie, wasDead = z.dead;
    this.award(z.hit(part, zh.point, dir, KNIFE), wasDead);
    this.targetsDirty = true;
    this.audio.gore(z.pos);
  }

  onZombieDown(z) {
    this.kills++;
    this.targetsDirty = true;
    if (!this.drop && Math.random() < 0.045) this.spawnDrop(z.pos);
  }

  spawnDrop(pos) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.22), new THREE.MeshBasicMaterial({ color: 0x4fb060 }));
    mesh.position.set(pos.x, 0.5, pos.z);
    this.scene.add(mesh);
    this.drop = { mesh, t: 0 };
  }

  updateDrop(dt) {
    const d = this.drop;
    if (!d) return;
    d.t += dt;
    d.mesh.rotation.y += dt * 2;
    d.mesh.position.y = 0.5 + Math.sin(d.t * 3) * 0.08;
    d.mesh.visible = d.t < 20 || Math.sin(d.t * 18) > 0;
    const p = this.player.pos;
    const near = Math.hypot(d.mesh.position.x - p.x, d.mesh.position.z - p.z) < 1;
    if (near) {
      this.player.refill();
      this.hud.message('AMMUNITION RESUPPLY', 2);
      this.audio.buy();
    }
    if (near || d.t > 26) { this.scene.remove(d.mesh); this.drop = null; }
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
    const r = this.round;
    this.toSpawn = Math.round(4 + r * 2.4 + r * r * 0.15);
    this.spawnTimer = 1.5;
    this.hud.round(r);
    this.hud.message(`ROUND ${r}`, 3);
    this.audio.sting();
    this.bodycam.glitch = 0.6;
  }

  stats() {
    const r = this.round;
    const hp = r < 10 ? 90 + 40 * (r - 1) : 450 * Math.pow(1.1, r - 9);
    const runner = Math.random() < Math.max(0, Math.min(0.65, (r - 3) * 0.09));
    const speed = runner ? 3.1 + Math.random() * 0.8 : Math.min(2.2, 0.85 + r * 0.1 + Math.random() * 0.5);
    return { hp, speed, damage: 34 };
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

    this.player.update(dt);
    this.world.update(dt);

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
    this.updateDrop(dt);
    if (!this.over) this.updateInteract(dt);
    for (const p of PERKS) p.lamp.material.color.setHex(this.world.power && !this.player.perks.has(p.id) ? p.color : 0x151515);

    const pl = this.player;
    this.hud.ammo(pl.ammoFlash > 0 || pl.reloading > 0 ? pl.slot : null, pl.reloading > 0);
    this.audio.heartbeat(dt, pl.dead ? 0 : 1 - pl.hp / pl.maxHp);
  }
}
