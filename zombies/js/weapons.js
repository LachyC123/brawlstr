// Weapon stats and voxel models (1 cm voxels). In a weapon grid z = 0 is the
// muzzle and z grows toward the shooter; `grip` is where the firing hand sits.
import * as THREE from 'three';
import { VoxelGrid, voxelMaterial, hash3, shade } from './voxel.js';

const V = 0.01;
const STEEL = 0x2b2d31, LIGHT = 0x50545a, WOOD = 0x5e3d22, POLY = 0x19191b, GREEN = 0x3a4630;

export const WEAPONS = {
  pistol: {
    name: 'Service pistol', damage: 34, pellets: 1, spread: 0.012, gap: 0.14, auto: false,
    mag: 12, reserve: 96, reload: 1.5, carve: 1.7, kick: 0.1, gib: 0, long: false,
    size: [3, 15, 20], grip: [4, 16], fore: 16, barrelY: 12,
    boxes: [
      [0, 10, 0, 3, 14, 20, STEEL], [0, 8, 2, 3, 10, 20, POLY], [0, 0, 14, 3, 8, 19, POLY],
      [1, 5, 9, 2, 6, 14, POLY], [0, 5, 2, 3, 8, 8, 0x0e0e10], [1, 14, 1, 2, 15, 2, LIGHT], [0, 14, 18, 3, 15, 19, LIGHT],
    ],
  },
  revolver: {
    name: 'Revolver', damage: 150, pellets: 1, spread: 0.008, gap: 0.42, auto: false,
    mag: 6, reserve: 60, reload: 2.3, carve: 2.7, kick: 0.24, gib: 0.35, long: false,
    size: [4, 15, 26], grip: [4, 21], fore: 21, barrelY: 11,
    boxes: [
      [1, 10, 0, 3, 13, 12, LIGHT], [1, 8, 0, 3, 10, 12, LIGHT], [0, 8, 12, 4, 14, 18, 0x6a6e74],
      [1, 7, 18, 3, 14, 22, LIGHT], [1, 0, 19, 3, 8, 24, WOOD], [1, 14, 21, 3, 15, 22, STEEL], [1, 13, 0, 3, 14, 1, STEEL],
    ],
  },
  shotgun: {
    name: 'Pump shotgun', damage: 40, pellets: 8, spread: 0.075, gap: 0.85, auto: false,
    mag: 6, reserve: 48, reload: 2.6, carve: 2.1, kick: 0.3, gib: 0.8, long: true,
    size: [4, 14, 90], grip: [6, 70], fore: 38, barrelY: 11,
    boxes: [
      [1, 10, 0, 3, 12, 60, STEEL], [1, 7, 2, 3, 9, 56, STEEL], [0, 6, 30, 4, 10, 46, WOOD],
      [0, 7, 56, 4, 13, 72, LIGHT], [1, 7, 72, 3, 12, 80, WOOD], [1, 4, 78, 3, 11, 90, WOOD], [1, 4, 64, 3, 7, 71, STEEL],
    ],
  },
  smg: {
    name: 'Submachine gun', damage: 30, pellets: 1, spread: 0.03, gap: 0.075, auto: true,
    mag: 30, reserve: 210, reload: 1.9, carve: 1.5, kick: 0.05, gib: 0, long: true,
    size: [4, 20, 46], grip: [8, 30], fore: 18, barrelY: 15,
    boxes: [
      [0, 12, 5, 4, 18, 35, STEEL], [1, 14, 0, 3, 16, 5, LIGHT], [1, 0, 16, 3, 12, 20, POLY],
      [1, 3, 28, 3, 12, 32, POLY], [1, 14, 35, 3, 16, 46, LIGHT], [1, 8, 44, 3, 16, 46, LIGHT], [1, 18, 8, 3, 20, 10, LIGHT], [1, 18, 30, 3, 20, 32, LIGHT],
    ],
  },
  carbine: {
    name: 'Carbine', damage: 50, pellets: 1, spread: 0.018, gap: 0.1, auto: true,
    mag: 30, reserve: 240, reload: 2.1, carve: 1.9, kick: 0.07, gib: 0.15, long: true,
    size: [4, 21, 80], grip: [7, 54], fore: 24, barrelY: 15,
    boxes: [
      [1, 14, 0, 3, 16, 24, STEEL], [0, 12, 12, 4, 18, 36, POLY], [0, 11, 36, 4, 18, 56, STEEL],
      [1, 0, 38, 3, 11, 44, LIGHT], [1, 3, 52, 3, 11, 56, POLY], [1, 9, 56, 3, 17, 80, POLY], [1, 18, 40, 3, 21, 50, LIGHT],
    ],
  },
  lmg: {
    name: 'Belt-fed machine gun', damage: 58, pellets: 1, spread: 0.035, gap: 0.085, auto: true,
    mag: 100, reserve: 300, reload: 4.4, carve: 2.0, kick: 0.06, gib: 0.3, long: true,
    size: [6, 22, 100], grip: [6, 70], fore: 40, barrelY: 15,
    boxes: [
      [2, 14, 0, 4, 16, 36, STEEL], [1, 13, 20, 5, 17, 44, LIGHT], [0, 10, 44, 6, 19, 74, STEEL],
      [0, 1, 48, 6, 10, 62, GREEN], [2, 2, 68, 4, 10, 72, POLY], [1, 9, 74, 5, 18, 100, POLY],
      [1, 10, 6, 2, 12, 30, LIGHT], [4, 10, 6, 5, 12, 30, LIGHT], [2, 19, 50, 4, 21, 62, LIGHT],
    ],
  },
  sawnoff: {
    name: 'Sawn-off double', damage: 55, pellets: 10, spread: 0.12, gap: 0.3, auto: false,
    mag: 2, reserve: 40, reload: 2.0, carve: 2.3, kick: 0.4, gib: 1, long: false,
    size: [5, 12, 44], grip: [5, 38], fore: 17, barrelY: 9,
    boxes: [
      [0, 8, 0, 2, 11, 26, STEEL], [3, 8, 0, 5, 11, 26, STEEL], [2, 9, 0, 3, 10, 26, LIGHT],
      [0, 6, 26, 5, 11, 34, LIGHT], [0, 5, 10, 5, 8, 24, WOOD], [1, 3, 34, 4, 9, 40, WOOD], [1, 0, 38, 4, 7, 44, WOOD],
    ],
  },
};
for (const [id, w] of Object.entries(WEAPONS)) w.id = id;

export const KNIFE = { name: 'Knife', damage: 150, carve: 1.8, gib: 0 };
export const CRATE_POOL = ['revolver', 'shotgun', 'smg', 'carbine', 'lmg', 'sawnoff'];

const geoCache = new Map();

function gunGeometry(def) {
  if (geoCache.has(def.id)) return geoCache.get(def.id);
  const g = new VoxelGrid(...def.size);
  for (const [x0, y0, z0, x1, y1, z1, c] of def.boxes) {
    g.box(x0, y0, z0, x1, y1, z1, (x, y, z) => shade(c, 0.82 + hash3(x, y, z) * 0.3 + (hash3(x, y >> 1, z >> 2) > 0.93 ? 0.25 : 0)));
  }
  const geo = g.toGeometry(V, def.size[0] / 2, def.grip[0], def.grip[1]);
  geoCache.set(def.id, geo);
  return geo;
}

// Just the gun, for wall mounts and the crate.
export function worldModel(def) {
  const mesh = new THREE.Mesh(gunGeometry(def), voxelMaterial);
  mesh.castShadow = true;
  return mesh;
}

let handGeo = null;
function hand() {
  if (!handGeo) {
    const g = new VoxelGrid(8, 9, 9);
    g.box(0, 0, 0, 8, 9, 9, (x, y, z) => shade(0x26282a, (z % 3 === 0 && y > 5 ? 0.7 : 1) * (0.85 + hash3(x, y, z) * 0.3)));
    g.box(0, 7, 0, 8, 9, 1, -1);
    handGeo = g.toGeometry(V, 4, 4.5, 4.5);
  }
  return new THREE.Mesh(handGeo, voxelMaterial);
}

function arm(from, to) {
  const len = Math.round(from.distanceTo(to) / V);
  const g = new VoxelGrid(7, 7, len);
  g.box(0, 0, 0, 7, 7, len, (x, y, z) => {
    if (z < 5) return shade(0x1c1d1f, 0.85 + hash3(x, y, z) * 0.3);            // glove cuff
    return shade(0x141a26, (z % 11 === 0 ? 0.7 : 1) * (0.8 + hash3(x, y, z) * 0.35));
  });
  const mesh = new THREE.Mesh(g.toGeometry(V, 3.5, 3.5, 0), voxelMaterial);
  mesh.position.copy(from);
  mesh.lookAt(to);
  mesh.userData.ownGeo = true;
  return mesh;
}

// Gun plus gloved hands and sleeves. The group origin is the firing hand.
export function viewModel(def) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(gunGeometry(def), voxelMaterial));
  const right = hand();
  right.position.set(0.012, -0.015, 0.005);
  group.add(right);
  const left = hand();
  if (def.long) left.position.set(-0.01, (def.barrelY - def.grip[0]) * V - 0.07, (def.fore - def.grip[1]) * V);
  else left.position.set(-0.035, -0.03, 0);
  group.add(left);
  group.add(arm(new THREE.Vector3(0.03, -0.02, 0.05), new THREE.Vector3(0.27, -0.2, 0.6)));
  group.add(arm(left.position.clone().add(new THREE.Vector3(-0.02, -0.01, 0.04)), new THREE.Vector3(-0.3, -0.22, 0.6 + (def.long ? 0 : 0))));
  group.userData.muzzle = new THREE.Vector3(0, (def.barrelY - def.grip[0]) * V, -def.grip[1] * V);
  group.userData.rest = def.long ? new THREE.Vector3(0.05, -0.2, -0.34) : new THREE.Vector3(0, -0.16, -0.5);
  return group;
}
