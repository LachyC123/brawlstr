// First-person controller for a chest-mounted camera. The mouse drives the
// weapon; the camera trails it, so the gun moves on screen before the view does.
import * as THREE from 'three';

const EYE = 1.42;
const RADIUS = 0.32;
const WALK = 2.5;
const RUN = 4.6;
const MAG = 12;
const RELOAD_TIME = 1.7;
const FIRE_GAP = 0.15;
const LIGHT = 240;

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

export class Player {
  constructor({ camera, scene, world, debris, audio, input, bodycam }) {
    Object.assign(this, { camera, scene, world, debris, audio, input, bodycam });
    this.pos = new THREE.Vector3(1, 0, 3.4);
    this.vel = new THREE.Vector3();
    this.aimYaw = 0; this.aimPitch = 0;
    this.camYaw = 0; this.camPitch = 0;
    this.bob = 0;
    this.lastStep = 0;
    this.time = 0;
    this.kick = 0;
    this.shake = 0;
    this.ammo = MAG;
    this.reloading = 0;
    this.cooldown = 0;
    this.lightOn = true;
    this.lightDip = 0;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 80;

    camera.rotation.order = 'YXZ';
    scene.add(camera);
    this.buildRig();
  }

  buildRig() {
    const rig = this.rig = new THREE.Group();
    rig.rotation.order = 'YXZ';
    this.camera.add(rig);
    const gun = this.gun = new THREE.Group();
    gun.position.set(0, -0.15, -0.5);
    rig.add(gun);

    const dark = new THREE.MeshLambertMaterial({ color: 0x17181a });
    const glove = new THREE.MeshLambertMaterial({ color: 0x22231f });
    const sleeve = new THREE.MeshLambertMaterial({ color: 0x1a2230 });
    const part = (w, h, d, x, y, z, m) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      gun.add(mesh);
      return mesh;
    };
    part(0.034, 0.044, 0.2, 0, 0, 0, dark);                 // slide
    part(0.03, 0.03, 0.07, 0, -0.036, -0.05, dark);         // weapon light
    part(0.03, 0.1, 0.045, 0, -0.065, 0.075, dark).rotation.x = 0.25;
    part(0.075, 0.085, 0.085, 0.012, -0.06, 0.085, glove);  // hands
    part(0.07, 0.08, 0.08, -0.03, -0.065, 0.075, glove);
    for (const side of [-1, 1]) {
      const from = new THREE.Vector3(side * 0.02, -0.06, 0.12);
      const to = new THREE.Vector3(side * 0.24, -0.2, 0.62);
      const arm = part(0.085, 0.085, from.distanceTo(to), 0, 0, 0, sleeve);
      arm.position.copy(from).add(to).multiplyScalar(0.5);
      arm.lookAt(to);
    }

    const light = this.light = new THREE.SpotLight(0xdfe8ff, LIGHT, 38, 0.6, 0.75, 1.8);
    light.position.set(0, -0.036, -0.1);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.near = 0.3;
    light.shadow.camera.far = 34;
    light.shadow.bias = -0.002;
    gun.add(light);
    light.target.position.set(0, -0.036, -10);
    gun.add(light.target);

    // bounce from the beam that catches the arms and nearby surfaces
    this.spill = new THREE.PointLight(0xcfd8ee, 0.9, 4.5, 1.6);
    this.spill.position.set(0, 0.05, 0.1);
    this.camera.add(this.spill);

    this.muzzle = new THREE.PointLight(0xffb060, 0, 14, 1.6);
    this.muzzle.position.set(0, 0.02, -0.18);
    gun.add(this.muzzle);
    this.flashMesh = part(0.09, 0.09, 0.12, 0, 0.005, -0.17,
      new THREE.MeshBasicMaterial({ color: 0xffd28a }));
    this.flashMesh.visible = false;
  }

  update(dt) {
    const input = this.input;
    this.time += dt;

    // aim
    const m = input.consumeMouse();
    this.aimYaw -= m.x * 0.0021;
    this.aimPitch = Math.max(-1.25, Math.min(1.25, this.aimPitch - m.y * 0.0021));
    const follow = 1 - Math.exp(-dt * 8);
    this.camYaw += (this.aimYaw - this.camYaw) * follow;
    this.camPitch += (this.aimPitch - this.camPitch) * follow;

    // move
    const fwd = (input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0);
    const side = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0);
    const running = input.down('ShiftLeft') && fwd > 0 && !this.reloading;
    const speed = running ? RUN : WALK;
    const sin = Math.sin(this.camYaw), cos = Math.cos(this.camYaw);
    tmpA.set(side * cos - fwd * sin, 0, -side * sin - fwd * cos);
    if (tmpA.lengthSq() > 1) tmpA.normalize();
    tmpA.multiplyScalar(speed);
    this.vel.lerp(tmpA, 1 - Math.exp(-dt * 9));
    this.pos.addScaledVector(this.vel, dt);
    this.world.resolve(this.pos, RADIUS);

    // body motion
    const moving = this.vel.length();
    this.bob += moving * dt * (running ? 1.75 : 2.3);
    if (moving > 0.6 && Math.floor(this.bob / Math.PI) !== this.lastStep) {
      this.lastStep = Math.floor(this.bob / Math.PI);
      this.audio.step(running);
      this.shake += running ? 0.012 : 0.004;
    }
    const amp = Math.min(1, moving / WALK) * (running ? 1.9 : 1);
    const t = this.time;
    const breatheY = Math.sin(t * 1.7) * 0.004;
    const swayYaw = (Math.sin(t * 0.83) + Math.sin(t * 1.31) * 0.6) * 0.004;
    const swayPitch = (Math.sin(t * 1.07) + Math.sin(t * 0.59) * 0.7) * 0.004;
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

    // weapon: leads the camera by the aim error, drops when running or reloading
    this.cooldown -= dt;
    this.kick *= Math.exp(-dt * 14);
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) { this.reloading = 0; this.ammo = MAG; }
    }
    const reloadDip = this.reloading > 0 ? Math.sin(Math.PI * (1 - this.reloading / RELOAD_TIME)) : 0;
    const lower = running ? 1 : 0;
    this.lowered = (this.lowered || 0) + (lower - (this.lowered || 0)) * (1 - Math.exp(-dt * 8));
    const lead = 1.15;
    this.rig.rotation.set(
      (this.aimPitch - this.camPitch) * lead + this.kick - this.lowered * 0.45 - reloadDip * 0.5,
      (this.aimYaw - this.camYaw) * lead + this.lowered * 0.25,
      reloadDip * 0.5,
    );
    this.gun.position.set(
      Math.sin(this.bob) * 0.008 * amp,
      -0.15 + Math.sin(this.bob * 2) * 0.006 * amp - reloadDip * 0.07,
      -0.5 + this.kick * 0.25,
    );

    // weapon light with an unreliable connection
    if (input.pressed('KeyF')) { this.lightOn = !this.lightOn; this.audio.click(); }
    if (Math.random() < dt * 0.25) this.lightDip = 0.05 + Math.random() * 0.12;
    this.lightDip -= dt;
    const flicker = this.lightDip > 0 ? 0.25 + Math.random() * 0.4 : 1;
    this.light.intensity = this.lightOn ? LIGHT * flicker : 0;
    this.spill.intensity = this.lightOn ? 0.9 * flicker : 0.08;

    // muzzle flash lasts about one frame
    this.muzzle.intensity *= Math.exp(-dt * 45);
    this.flashMesh.visible = this.muzzle.intensity > 12;

    if (input.pressed('KeyR') && !this.reloading && this.ammo < MAG) this.reload();
    if (input.mousePressed() && !running) this.fire();

    this.updateExposure();
  }

  reload() {
    this.reloading = RELOAD_TIME;
    this.audio.reload();
  }

  fire() {
    if (this.cooldown > 0 || this.reloading) return;
    if (this.ammo <= 0) { this.audio.dry(); this.cooldown = 0.2; return; }
    this.ammo--;
    this.cooldown = FIRE_GAP;
    this.kick += 0.11;
    this.shake += 0.03;
    this.aimPitch += 0.012;
    this.aimYaw += (Math.random() - 0.5) * 0.012;
    this.muzzle.intensity = 60;
    this.flashMesh.rotation.z = Math.random() * 3;
    this.bodycam.flash = 1;
    this.bodycam.glitch = Math.max(this.bodycam.glitch, 0.25);
    this.audio.shot();

    this.camera.updateMatrixWorld(true);
    const origin = this.gun.getWorldPosition(tmpA);
    const dir = this.gun.getWorldDirection(tmpB).negate();
    this.raycaster.set(origin, dir);
    const hit = this.raycaster.intersectObjects(this.world.meshes, false)[0];
    if (hit) {
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      const chip = hit.object.material.userData.chip ?? 0x888888;
      this.debris.burst(hit.point.addScaledVector(n, 0.02), n, chip, 14, 2.6, 0.035);
    }
    if (this.onFire) this.onFire(origin, dir, hit);
  }

  // Fake auto-exposure: a near, lit surface stops the sensor down; darkness opens it up.
  updateExposure() {
    this.raycaster.set(this.camera.position, this.camera.getWorldDirection(tmpA));
    const hit = this.raycaster.intersectObjects(this.world.meshes, false)[0];
    const dist = hit ? hit.distance : 40;
    const lit = this.lightOn ? THREE.MathUtils.clamp((dist - 0.8) / 9, 0, 1) : 1;
    this.bodycam.exposureTarget = this.lightOn ? 0.8 + lit * 1.6 : 4.5;
  }
}
