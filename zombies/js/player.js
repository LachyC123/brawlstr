// First-person controller for a chest-mounted camera. The mouse drives the
// weapon; the camera trails it, so the gun moves on screen before the view does.
import * as THREE from 'three';
import { WEAPONS, viewModel } from './weapons.js';

const EYE = 1.42;
const RADIUS = 0.32;
const WALK = 2.6;
const RUN = 4.5;
const LIGHT = 120;

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpC = new THREE.Vector3();
const tmpD = new THREE.Vector3();
const tmpE = new THREE.Vector3();

export class Player {
  constructor(game) {
    this.game = game;
    const { camera, scene } = game;
    this.camera = camera;
    this.pos = new THREE.Vector3(-2.2, 0, 3.2);
    this.vel = new THREE.Vector3();
    this.aimYaw = 0.6; this.aimPitch = 0;
    this.camYaw = 0.6; this.camPitch = 0;
    this.bob = 0;
    this.lastStep = 0;
    this.time = 0;
    this.kick = 0;
    this.shake = 0;
    this.cooldown = 0;
    this.reloading = 0;
    this.reloadTotal = 1;
    this.swap = 0;
    this.swapTo = -1;
    this.melee = 0;
    this.lowered = 0;
    this.lightOn = true;
    this.lightDip = 0;
    this.stamina = 1;

    this.maxHp = 100;
    this.hp = 100;
    this.sinceHurt = 99;
    this.dead = false;
    this.deadT = 0;
    this.perks = new Set();
    this.slots = [];
    this.current = 0;
    this.ammoFlash = 0;
    this.frame = 0;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 60;

    camera.rotation.order = 'YXZ';
    scene.add(camera);

    const rig = this.rig = new THREE.Group();
    rig.rotation.order = 'YXZ';
    camera.add(rig);
    const mount = this.mount = new THREE.Group();
    rig.add(mount);

    const light = this.light = new THREE.SpotLight(0xdfe8ff, LIGHT, 38, 0.72, 0.9, 1.8);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.near = 0.3;
    light.shadow.camera.far = 38;
    light.shadow.bias = -0.002;
    mount.add(light);
    mount.add(light.target);

    // bounce from the beam that catches the arms and nearby surfaces
    this.spill = new THREE.PointLight(0xcfd8ee, 0.9, 4.5, 1.6);
    this.spill.position.set(0, 0.05, 0.1);
    camera.add(this.spill);

    this.muzzle = new THREE.PointLight(0xffb060, 0, 14, 1.6);
    mount.add(this.muzzle);
    this.flashMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.14), new THREE.MeshBasicMaterial({ color: 0xffd28a }));
    this.flashMesh.visible = false;
    mount.add(this.flashMesh);

    this.give('pistol');
  }

  get slot() { return this.slots[this.current]; }
  get weapon() { return this.slot.def; }

  has(id) { return this.slots.some((s) => s.def.id === id); }

  // Add a weapon, replacing the one in hand if both slots are full.
  give(id) {
    const def = WEAPONS[id];
    const slot = { def, ammo: def.mag, reserve: def.reserve, model: viewModel(def) };
    slot.model.traverse((o) => { o.castShadow = false; });
    if (this.slots.length < 2) {
      this.slots.push(slot);
      this.equip(this.slots.length - 1);
    } else {
      this.mount.remove(this.slot.model);
      this.slots[this.current] = slot;
      this.equip(this.current);
    }
  }

  equip(i) {
    for (const s of this.slots) this.mount.remove(s.model);
    this.current = i;
    const m = this.slot.model;
    this.mount.add(m);
    const mz = m.userData.muzzle;
    this.light.position.set(0, mz.y - 0.035, mz.z + 0.06);
    this.light.target.position.set(0, mz.y - 0.035, mz.z - 10);
    this.muzzle.position.set(0, mz.y, mz.z - 0.04);
    this.flashMesh.position.set(0, mz.y, mz.z - 0.07);
    this.reloading = 0;
    this.ammoFlash = 2.5;
  }

  // Workbench upgrade for the weapon in hand.
  upgrade() {
    const slot = this.slot, d = slot.def;
    slot.def = {
      ...d, up: true, name: `Modified ${d.name.toLowerCase()}`, damage: d.damage * 2, carve: d.carve * 1.2,
      mag: Math.ceil(d.mag * 1.5), reserve: Math.ceil(d.reserve * 1.5), gib: Math.max(d.gib, 0.35),
    };
    slot.ammo = slot.def.mag;
    slot.reserve = slot.def.reserve;
    this.ammoFlash = 3;
  }

  refill() {
    for (const s of this.slots) { s.ammo = s.def.mag; s.reserve = s.def.reserve; }
    this.ammoFlash = 2.5;
  }

  hurt(amount, from) {
    if (this.dead) return;
    this.hp -= amount;
    this.sinceHurt = 0;
    this.shake += 0.09;
    this.game.bodycam.glitch = 1;
    this.game.audio.hurt();
    // get shoved away from the attacker
    tmpA.set(this.pos.x - from.x, 0, this.pos.z - from.z).normalize();
    this.vel.addScaledVector(tmpA, 3);
    this.aimYaw += (Math.random() - 0.5) * 0.25;
    this.aimPitch += (Math.random() - 0.5) * 0.15;
    if (this.hp <= 0) {
      this.dead = true;
      this.deadT = 0;
      this.game.onPlayerDeath();
    }
  }

  update(dt) {
    const game = this.game, input = game.input;
    this.time += dt;
    this.frame++;
    if (this.dead) return this.updateDead(dt);

    // health comes back after a few seconds without being hit
    this.sinceHurt += dt;
    if (this.sinceHurt > 4 && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + dt * 30);

    // aim
    const m = input.consumeMouse();
    const sens = 0.0021 * (game.settings?.sens ?? 1);
    this.aimYaw -= m.x * sens;
    this.aimPitch = Math.max(-1.25, Math.min(1.25, this.aimPitch - m.y * sens));
    const follow = 1 - Math.exp(-dt * 8);
    this.camYaw += (this.aimYaw - this.camYaw) * follow;
    this.camPitch += (this.aimPitch - this.camPitch) * follow;

    // move
    const fwd = (input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0);
    const side = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0);
    const fast = this.perks.has('adrenal');
    let running = input.down('ShiftLeft') && fwd > 0 && !this.reloading && this.stamina > 0.05;
    this.stamina = Math.max(0, Math.min(1, this.stamina + (running ? (fast ? 0 : -dt / 5) : dt / 4)));
    const speed = running ? RUN * (fast ? 1.15 : 1) : WALK;
    const sin = Math.sin(this.camYaw), cos = Math.cos(this.camYaw);
    tmpA.set(side * cos - fwd * sin, 0, -side * sin - fwd * cos);
    if (tmpA.lengthSq() > 1) tmpA.normalize();
    tmpA.multiplyScalar(speed);
    this.vel.lerp(tmpA, 1 - Math.exp(-dt * 9));
    this.pos.addScaledVector(this.vel, dt);
    game.world.resolve(this.pos, RADIUS);

    // body motion
    const moving = this.vel.length();
    this.bob += moving * dt * (running ? 1.75 : 2.3);
    if (moving > 0.6 && Math.floor(this.bob / Math.PI) !== this.lastStep) {
      this.lastStep = Math.floor(this.bob / Math.PI);
      game.audio.step(running);
      this.shake += running ? 0.012 : 0.004;
    }
    const amp = Math.min(1, moving / WALK) * (running ? 1.9 : 1);
    const t = this.time;
    const panic = 1 + (1 - this.hp / this.maxHp) * 2.5;
    const breatheY = Math.sin(t * 1.7 * panic) * 0.004 * panic;
    const swayYaw = (Math.sin(t * 0.83) + Math.sin(t * 1.31) * 0.6) * 0.004 * panic;
    const swayPitch = (Math.sin(t * 1.07) + Math.sin(t * 0.59) * 0.7) * 0.004 * panic;
    this.shake *= Math.exp(-dt * 9);
    const jx = (Math.random() - 0.5) * this.shake, jy = (Math.random() - 0.5) * this.shake;

    this.camera.position.set(
      this.pos.x,
      EYE + Math.abs(Math.sin(this.bob)) * -0.045 * amp + breatheY,
      this.pos.z,
    );
    this.camera.rotation.set(
      this.camPitch + swayPitch + jx + this.kick * 0.35,
      this.camYaw + swayYaw + jy,
      Math.sin(this.bob) * 0.012 * amp + side * -0.012,
    );

    // weapon handling
    const slot = this.slot, def = slot.def;
    this.cooldown -= dt;
    this.melee = Math.max(0, this.melee - dt);
    this.ammoFlash -= dt;
    this.kick *= Math.exp(-dt * 14);
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) {
        this.reloading = 0;
        const take = Math.min(def.mag - slot.ammo, slot.reserve);
        slot.ammo += take;
        slot.reserve -= take;
        this.ammoFlash = 2.5;
      }
    }
    if (this.swap > 0) {
      const before = this.swap;
      this.swap -= dt;
      if (before > 0.2 && this.swap <= 0.2) this.equip(this.swapTo);
    }
    if (input.pressed('KeyQ') || input.pressed('Digit1') || input.pressed('Digit2')) {
      let to = input.pressed('Digit1') ? 0 : input.pressed('Digit2') ? 1 : (this.current + 1) % this.slots.length;
      if (to < this.slots.length && to !== this.current && this.swap <= 0) { this.swap = 0.4; this.swapTo = to; this.reloading = 0; }
    }

    const reloadDip = this.reloading > 0 ? Math.sin(Math.PI * (1 - this.reloading / this.reloadTotal)) : 0;
    const swapDip = this.swap > 0 ? Math.sin(Math.PI * (1 - this.swap / 0.4)) : 0;
    const stab = this.melee > 0 ? Math.sin(Math.PI * (1 - this.melee / 0.45)) : 0;
    this.lowered += ((running ? 1 : 0) - this.lowered) * (1 - Math.exp(-dt * 8));
    const lead = 1.15;
    this.rig.rotation.set(
      (this.aimPitch - this.camPitch) * lead + this.kick - this.lowered * 0.45 - reloadDip * 0.5 - swapDip * 0.9,
      (this.aimYaw - this.camYaw) * lead + this.lowered * 0.25,
      reloadDip * 0.5,
    );
    const rest = slot.model.userData.rest;
    this.mount.position.set(
      rest.x + Math.sin(this.bob) * 0.008 * amp,
      rest.y + Math.sin(this.bob * 2) * 0.006 * amp - reloadDip * 0.07 - swapDip * 0.15,
      rest.z + this.kick * 0.25 - stab * 0.22,
    );
    this.mount.rotation.x = stab * 0.25;

    // weapon light with an unreliable connection
    if (input.pressed('KeyF')) { this.lightOn = !this.lightOn; game.audio.click(); }
    if (Math.random() < dt * 0.25) this.lightDip = 0.05 + Math.random() * 0.12;
    this.lightDip -= dt;
    const flicker = this.lightDip > 0 ? 0.25 + Math.random() * 0.4 : 1;
    this.light.intensity = this.lightOn ? LIGHT * flicker : 0;
    this.spill.intensity = this.lightOn ? 0.9 * flicker : 0.08;

    this.muzzle.intensity *= Math.exp(-dt * 45);
    this.flashMesh.visible = this.muzzle.intensity > 12;

    const busy = this.swap > 0 || this.melee > 0;
    if (input.pressed('KeyR') && !busy) {
      if (!this.reloading && slot.ammo < def.mag && slot.reserve > 0) this.reload();
      else this.ammoFlash = 2.5;
    }
    if (input.pressed('KeyV') && !busy && !this.reloading) this.stab();
    const trigger = def.auto ? input.mouseHeld : input.mousePressed();
    if (trigger && !running && !busy) this.fire();

    if (this.frame % 4 === 0) this.updateExposure();
  }

  reload() {
    const def = this.weapon;
    this.reloadTotal = def.reload * (this.perks.has('twitch') ? 0.5 : 1);
    this.reloading = this.reloadTotal;
    this.game.audio.reload(this.reloadTotal);
  }

  stab() {
    this.melee = 0.45;
    this.game.audio.swing();
    this.camera.updateMatrixWorld(true);
    const dir = this.camera.getWorldDirection(tmpB);
    this.game.knife(this.camera.getWorldPosition(tmpA), dir);
  }

  fire() {
    const slot = this.slot, def = slot.def, game = this.game;
    if (this.cooldown > 0 || this.reloading) return;
    if (slot.ammo <= 0) {
      game.audio.dry();
      this.cooldown = 0.25;
      if (slot.reserve > 0) this.reload(); else this.ammoFlash = 2.5;
      return;
    }
    slot.ammo--;
    this.cooldown = def.gap;
    this.kick += def.kick;
    this.shake += def.kick * 0.3;
    this.aimPitch += def.kick * 0.12;
    this.aimYaw += (Math.random() - 0.5) * def.kick * 0.12;
    this.muzzle.intensity = 60;
    this.muzzle.color.setHex(def.up ? 0x9ac8ff : 0xffb060);
    this.flashMesh.material.color.setHex(def.up ? 0xbfe0ff : 0xffd28a);
    this.flashMesh.rotation.z = Math.random() * 3;
    game.bodycam.flash = Math.min(1.2, 0.5 + def.kick * 2);
    game.bodycam.glitch = Math.max(game.bodycam.glitch, 0.12 + def.kick * 0.6);
    game.audio.shot(def);

    this.camera.updateMatrixWorld(true);
    const origin = this.mount.localToWorld(tmpA.copy(slot.model.userData.muzzle));
    const base = this.mount.getWorldDirection(tmpB).negate();
    // spent brass kicks out to the right
    const right = tmpD.set(1, 0.6, 0).transformDirection(this.camera.matrixWorld);
    game.fx.burst(tmpE.copy(origin).addScaledVector(base, -0.12), right, 0xb08a30, 1, 2.2, 0.02);
    game.audio.casing();
    for (let i = 0; i < def.pellets; i++) {
      tmpC.set(base.x + (Math.random() - 0.5) * 2 * def.spread, base.y + (Math.random() - 0.5) * 2 * def.spread, base.z + (Math.random() - 0.5) * 2 * def.spread).normalize();
      game.shoot(origin, tmpC, def);
    }
  }

  // Fake auto-exposure: a near, lit surface stops the sensor down; darkness opens it up.
  updateExposure() {
    const bodycam = this.game.bodycam;
    this.raycaster.set(this.camera.position, this.camera.getWorldDirection(tmpA));
    const hit = this.raycaster.intersectObjects(this.game.world.meshes, false)[0];
    const dist = hit ? hit.distance : 40;
    const lit = this.lightOn ? THREE.MathUtils.clamp((dist - 0.8) / 10, 0, 1) : 1;
    bodycam.exposureTarget = this.lightOn ? 0.3 + lit * 2.5 : 5;
    bodycam.hurt = 1 - this.hp / this.maxHp;
  }

  // The officer goes down and the camera ends up on the floor, still recording.
  updateDead(dt) {
    this.deadT += dt;
    const k = Math.min(1, this.deadT / 0.9), e = k * k;
    this.camera.position.y = EYE + (0.22 - EYE) * e;
    this.camera.rotation.z = 1.25 * e;
    this.camera.rotation.x = this.camPitch * (1 - e) + 0.15 * e;
    this.rig.rotation.x = -1.2 * e;
    this.light.intensity = LIGHT * (Math.random() < 0.9 ? 1 : 0.2);
    this.game.bodycam.hurt = 1;
    this.game.bodycam.exposureTarget = 1.6;
  }
}
