// Pooled voxel debris: one InstancedMesh of small cubes with simple
// ballistic physics. Bullet chips use it now; gore will use it next.
import * as THREE from 'three';

const MAX = 2000;
const GRAVITY = -14;

export class Debris {
  constructor(scene) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial(),
      MAX,
    );
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);

    this.pos = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.spin = new Float32Array(MAX * 3);
    this.rot = new Float32Array(MAX * 3);
    this.size = new Float32Array(MAX);
    this.awake = new Uint8Array(MAX);
    this.next = 0;

    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, this.color.set(0x000000));
    }
  }

  // Spray `count` cubes from `origin`, roughly along `dir`.
  burst(origin, dir, hex, count, speed = 3, size = 0.035) {
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const j = i * 3;
      this.pos[j] = origin.x; this.pos[j + 1] = origin.y; this.pos[j + 2] = origin.z;
      const s = speed * (0.4 + Math.random() * 0.9);
      this.vel[j] = (dir.x + (Math.random() - 0.5) * 1.3) * s;
      this.vel[j + 1] = (dir.y + (Math.random() - 0.2) * 1.3) * s;
      this.vel[j + 2] = (dir.z + (Math.random() - 0.5) * 1.3) * s;
      this.spin[j] = (Math.random() - 0.5) * 20;
      this.spin[j + 1] = (Math.random() - 0.5) * 20;
      this.spin[j + 2] = (Math.random() - 0.5) * 20;
      this.size[i] = size * (0.6 + Math.random() * 0.9);
      this.awake[i] = 1;
      this.color.set(hex).multiplyScalar(0.7 + Math.random() * 0.5);
      this.mesh.setColorAt(i, this.color);
    }
    this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    let dirty = false;
    const d = this.dummy;
    for (let i = 0; i < MAX; i++) {
      if (!this.awake[i]) continue;
      dirty = true;
      const j = i * 3;
      this.vel[j + 1] += GRAVITY * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      this.rot[j] += this.spin[j] * dt;
      this.rot[j + 1] += this.spin[j + 1] * dt;
      this.rot[j + 2] += this.spin[j + 2] * dt;

      const floor = this.size[i] / 2;
      if (this.pos[j + 1] < floor) {
        this.pos[j + 1] = floor;
        this.vel[j + 1] *= -0.3;
        this.vel[j] *= 0.55;
        this.vel[j + 2] *= 0.55;
        this.spin[j] *= 0.4; this.spin[j + 1] *= 0.4; this.spin[j + 2] *= 0.4;
        if (Math.abs(this.vel[j + 1]) < 0.4) {
          this.awake[i] = 0;          // comes to rest and stays as litter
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
