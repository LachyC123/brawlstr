// Gore and impact effects: pooled voxel debris, blood decals and pools,
// severed body parts and bleeding stumps.
import * as THREE from 'three';

const MAX_DEBRIS = 3500;
const MAX_DECALS = 1300;
const MAX_PUFFS = 320;
const GRAVITY = -14;
const BLOOD = [0x7a0c0c, 0x5c0808, 0x8f1410, 0x450606];

const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const Z = new THREE.Vector3(0, 0, 1);

function splatTexture() {
  const n = 16;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5) / 8;
      const a = Math.atan2(y - 7.5, x - 7.5);
      const edge = 0.62 + Math.sin(a * 3 + 1) * 0.14 + Math.sin(a * 7) * 0.1;
      if (d < edge || (d < 0.98 && Math.random() < 0.1)) ctx.fillRect(x, y, 1, 1);
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  return t;
}

export class Fx {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;

    // debris
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), MAX_DEBRIS);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    this.pos = new Float32Array(MAX_DEBRIS * 3);
    this.vel = new Float32Array(MAX_DEBRIS * 3);
    this.spin = new Float32Array(MAX_DEBRIS * 3);
    this.rot = new Float32Array(MAX_DEBRIS * 3);
    this.size = new Float32Array(MAX_DEBRIS);
    this.state = new Uint8Array(MAX_DEBRIS);     // 0 resting, 1 flying, 2 flying blood
    this.next = 0;
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, this.color.set(0));
    }

    // decals
    this.decals = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshLambertMaterial({ map: splatTexture(), alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      MAX_DECALS,
    );
    this.decals.frustumCulled = false;
    this.decals.receiveShadow = true;
    scene.add(this.decals);
    for (let i = 0; i < MAX_DECALS; i++) {
      this.decals.setMatrixAt(i, zero);
      this.decals.setColorAt(i, this.color.set(0));
    }
    this.nextDecal = 0;

    // gun smoke and sparks: additive cubes that fade out by darkening
    this.puffs = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }),
      MAX_PUFFS,
    );
    this.puffs.frustumCulled = false;
    this.puffs.renderOrder = 5;
    scene.add(this.puffs);
    this.puffData = [];
    for (let i = 0; i < MAX_PUFFS; i++) {
      this.puffs.setMatrixAt(i, zero);
      this.puffs.setColorAt(i, this.color.set(0));
      this.puffData.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, g: 0, b: 0, s0: 0, s1: 0, grav: 0, drag: 0, lit: 0, rot: 0 });
    }
    this.nextPuff = 0;
    this.glow = 0;          // how hard the muzzle flash is lighting the smoke right now
    this.glowCol = new THREE.Color(1, 0.6, 0.3);
    this.pools = [];
    this.gibs = [];
    this.bleeds = [];
  }

  // Spray cubes from `origin`, roughly along `dir`.
  burst(origin, dir, hex, count, speed = 3, size = 0.035, blood = false) {
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX_DEBRIS;
      const j = i * 3;
      this.pos[j] = origin.x; this.pos[j + 1] = origin.y; this.pos[j + 2] = origin.z;
      const s = speed * (0.35 + Math.random() * 0.95);
      this.vel[j] = (dir.x + (Math.random() - 0.5) * 1.3) * s;
      this.vel[j + 1] = (dir.y + (Math.random() - 0.2) * 1.3) * s;
      this.vel[j + 2] = (dir.z + (Math.random() - 0.5) * 1.3) * s;
      this.spin[j] = (Math.random() - 0.5) * 20;
      this.spin[j + 1] = (Math.random() - 0.5) * 20;
      this.spin[j + 2] = (Math.random() - 0.5) * 20;
      this.size[i] = size * (0.6 + Math.random() * 0.9);
      this.state[i] = blood ? 2 : 1;
      this.color.set(hex).multiplyScalar(0.7 + Math.random() * 0.5);
      this.mesh.setColorAt(i, this.color);
    }
    this.mesh.instanceColor.needsUpdate = true;
  }

  blood(origin, dir, count, speed = 3.2) {
    this.burst(origin, dir, BLOOD[(Math.random() * BLOOD.length) | 0], count, speed, 0.028, true);
  }

  // One voxel with an exact position and colour (used when carving bodies).
  chunk(p, dir, hex, speed, size) {
    this.burst(p, dir, hex, 1, speed, size, false);
  }

  decal(point, normal, size, hex = null) {
    const i = this.nextDecal;
    this.nextDecal = (this.nextDecal + 1) % MAX_DECALS;
    tmpQ.setFromUnitVectors(Z, normal);
    tmpQ2.setFromAxisAngle(Z, Math.random() * Math.PI * 2);
    tmpQ.multiply(tmpQ2);
    tmpV.copy(point).addScaledVector(normal, 0.006 + Math.random() * 0.006);
    tmpM.compose(tmpV, tmpQ, tmpS.set(size, size, 1));
    this.decals.setMatrixAt(i, tmpM);
    this.decals.setColorAt(i, this.color.set(hex ?? BLOOD[(Math.random() * BLOOD.length) | 0]).multiplyScalar(0.6 + Math.random() * 0.5));
    this.decals.instanceMatrix.needsUpdate = true;
    this.decals.instanceColor.needsUpdate = true;
    return i;
  }

  // A floor pool that spreads over a few seconds.
  pool(x, z, target) {
    const pos = new THREE.Vector3(x, 0.004, z);
    const quat = new THREE.Quaternion().setFromUnitVectors(Z, new THREE.Vector3(0, 1, 0));
    quat.multiply(tmpQ2.setFromAxisAngle(Z, Math.random() * 6.28));
    const i = this.decal(pos, new THREE.Vector3(0, 1, 0), 0.15);
    this.pools.push({ i, pos, quat, size: 0.15, target });
  }

  // Hand a severed part (already in world space under the scene) to physics.
  addGib(obj, vel) {
    this.gibs.push({
      obj, vel: vel.clone(),
      ang: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12),
      life: 22, rest: false,
    });
    if (this.gibs.length > 36) this.removeGib(this.gibs.shift());
  }

  removeGib(g) {
    this.scene.remove(g.obj);
    g.obj.traverse((o) => { if (o.userData.ownGeo && o.geometry) o.geometry.dispose(); });
  }

  // Pump blood out of a point on a moving object for a while.
  bleed(obj, local, seconds, dir = null) {
    this.bleeds.push({ obj, local: local.clone(), t: seconds, dir });
  }

  // One additive particle. `lit` particles (smoke) flare up with the muzzle flash.
  puff(pos, vx, vy, vz, r, g, b, life, s0, s1, grav = 0, drag = 0, lit = 0) {
    const p = this.puffData[this.nextPuff];
    this.nextPuff = (this.nextPuff + 1) % MAX_PUFFS;
    p.life = p.max = life;
    p.x = pos.x; p.y = pos.y; p.z = pos.z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.r = r; p.g = g; p.b = b;
    p.s0 = s0; p.s1 = s1; p.grav = grav; p.drag = drag; p.lit = lit;
    p.rot = Math.random() * 6;
  }

  // Smoke rolling out of the barrel. Indoors it hangs in the room.
  smoke(pos, dir, count, linger) {
    for (let i = 0; i < count; i++) {
      const s = 0.6 + Math.random() * 2.6;
      const v = 0.055 + Math.random() * 0.05;
      this.puff(pos,
        dir.x * s + (Math.random() - 0.5) * 0.9, dir.y * s + (Math.random() - 0.3) * 0.7, dir.z * s + (Math.random() - 0.5) * 0.9,
        v, v, v * 1.08, linger * (0.5 + Math.random() * 0.7), 0.03, 0.12 + Math.random() * 0.16, 0.18, 3.2, 1);
    }
  }

  sparks(pos, dir, count, r, g, b) {
    for (let i = 0; i < count; i++) {
      const s = 4 + Math.random() * 9;
      this.puff(pos,
        (dir.x + (Math.random() - 0.5) * 0.9) * s, (dir.y + (Math.random() - 0.4) * 0.9) * s, (dir.z + (Math.random() - 0.5) * 0.9) * s,
        r * 5, g * 5, b * 5, 0.08 + Math.random() * 0.28, 0.012, 0.004, -9, 1.5, 0);
    }
  }

  updatePuffs(dt) {
    const d = this.dummy, col = this.color, glow = this.glow, gc = this.glowCol;
    let dirty = false;
    for (let i = 0; i < MAX_PUFFS; i++) {
      const p = this.puffData[i];
      if (p.life <= 0) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) { d.scale.setScalar(0); d.updateMatrix(); this.puffs.setMatrixAt(i, d.matrix); continue; }
      const k = 1 - p.life / p.max, damp = Math.exp(-dt * p.drag);
      p.vx *= damp; p.vz *= damp;
      p.vy = p.vy * damp + p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.02) { p.y = 0.02; p.vy *= -0.3; }
      d.position.set(p.x, p.y, p.z);
      d.rotation.set(p.rot, p.rot * 1.7 + k, 0);
      d.scale.setScalar(p.s0 + (p.s1 - p.s0) * (p.lit ? Math.sqrt(k) : k));
      d.updateMatrix();
      this.puffs.setMatrixAt(i, d.matrix);
      const fade = p.lit ? Math.min(1, k * 8) * (1 - k) * (1 - k) : 1 - k * k;
      const boost = p.lit * glow;
      this.puffs.setColorAt(i, col.setRGB((p.r + gc.r * boost) * fade, (p.g + gc.g * boost) * fade, (p.b + gc.b * boost) * fade));
    }
    if (dirty) {
      this.puffs.instanceMatrix.needsUpdate = true;
      this.puffs.instanceColor.needsUpdate = true;
    }
  }

  update(dt) {
    this.updateDebris(dt);
    this.updatePuffs(dt);

    for (let k = this.pools.length - 1; k >= 0; k--) {
      const p = this.pools[k];
      p.size += (p.target - p.size) * (1 - Math.exp(-dt * 0.9));
      tmpM.compose(p.pos, p.quat, tmpS.set(p.size, p.size, 1));
      this.decals.setMatrixAt(p.i, tmpM);
      this.decals.instanceMatrix.needsUpdate = true;
      if (p.target - p.size < 0.02) this.pools.splice(k, 1);
    }

    for (let k = this.gibs.length - 1; k >= 0; k--) {
      const g = this.gibs[k];
      g.life -= dt;
      if (g.life <= 0) { this.removeGib(g); this.gibs.splice(k, 1); continue; }
      if (g.life < 1.5) g.obj.position.y -= dt * 0.2;
      if (g.rest) continue;
      const p = g.obj.position;
      g.vel.y += GRAVITY * dt;
      const ox = p.x, oz = p.z;
      p.addScaledVector(g.vel, dt);
      if (this.world.solidAt(p.x, p.z) && p.y < 2.6) { p.x = ox; p.z = oz; g.vel.x *= -0.3; g.vel.z *= -0.3; }
      g.obj.rotation.x += g.ang.x * dt;
      g.obj.rotation.y += g.ang.y * dt;
      g.obj.rotation.z += g.ang.z * dt;
      if (p.y < 0.09) {
        p.y = 0.09;
        if (Math.abs(g.vel.y) > 2) { this.blood(p, tmpV.set(0, 1, 0), 5, 1.6); this.decal(tmpV.set(p.x, 0, p.z), Z.clone().set(0, 1, 0), 0.25 + Math.random() * 0.3); }
        g.vel.y *= -0.25; g.vel.x *= 0.5; g.vel.z *= 0.5;
        g.ang.multiplyScalar(0.4);
        if (Math.abs(g.vel.y) < 0.5) {
          g.rest = true;
          g.obj.rotation.x = Math.PI / 2;      // lie flat
          g.obj.rotation.z = 0;
        }
      }
    }

    for (let k = this.bleeds.length - 1; k >= 0; k--) {
      const b = this.bleeds[k];
      b.t -= dt;
      if (b.t <= 0 || !b.obj.parent) { this.bleeds.splice(k, 1); continue; }
      if (Math.random() < dt * 28) {
        b.obj.localToWorld(tmpV.copy(b.local));
        const d = b.dir ? b.dir.clone().transformDirection(b.obj.matrixWorld) : new THREE.Vector3(0, 0.6, 0);
        this.blood(tmpV, d, 2, 1.6 + Math.random() * 1.6);
      }
    }
  }

  updateDebris(dt) {
    let dirty = false;
    const d = this.dummy, world = this.world;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const st = this.state[i];
      if (!st) continue;
      dirty = true;
      const j = i * 3;
      this.vel[j + 1] += GRAVITY * dt;
      const ox = this.pos[j], oz = this.pos[j + 2];
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      this.rot[j] += this.spin[j] * dt;
      this.rot[j + 1] += this.spin[j + 1] * dt;
      this.rot[j + 2] += this.spin[j + 2] * dt;

      if (this.pos[j + 1] < 2.7 && world.solidAt(this.pos[j], this.pos[j + 2])) {
        // hit a wall or furniture: blood sticks as a splat, chips bounce back
        if (st === 2 && Math.random() < 0.5) {
          const nx = ox - this.pos[j], nz = oz - this.pos[j + 2];
          const ax = Math.abs(nx) > Math.abs(nz);
          tmpV.set(ox, this.pos[j + 1], oz);
          this.decal(tmpV, new THREE.Vector3(ax ? Math.sign(nx) : 0, 0, ax ? 0 : Math.sign(nz) || 1), 0.08 + Math.random() * 0.22);
          this.state[i] = 0;
          d.scale.setScalar(0);
          d.updateMatrix();
          this.mesh.setMatrixAt(i, d.matrix);
          continue;
        }
        this.pos[j] = ox; this.pos[j + 2] = oz;
        this.vel[j] *= -0.3; this.vel[j + 2] *= -0.3;
      }

      const floor = this.size[i] / 2;
      if (this.pos[j + 1] < floor) {
        this.pos[j + 1] = floor;
        if (st === 2 && Math.random() < 0.3) {
          this.decal(tmpV.set(this.pos[j], 0, this.pos[j + 2]), new THREE.Vector3(0, 1, 0), 0.07 + Math.random() * 0.25);
        }
        this.vel[j + 1] *= -0.3;
        this.vel[j] *= 0.55;
        this.vel[j + 2] *= 0.55;
        this.spin[j] *= 0.4; this.spin[j + 1] *= 0.4; this.spin[j + 2] *= 0.4;
        if (Math.abs(this.vel[j + 1]) < 0.4) {
          this.state[i] = 0;
          this.rot[j] = 0; this.rot[j + 2] = 0;
        }
      }
      d.position.set(this.pos[j], this.pos[j + 1], this.pos[j + 2]);
      d.rotation.set(this.rot[j], this.rot[j + 1], this.rot[j + 2]);
      d.scale.setScalar(this.size[i]);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
