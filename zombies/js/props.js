// Voxel models for furniture and set dressing. Every builder returns a
// VoxelGrid at 5 cm per voxel with its front facing +z.
import { VoxelGrid, noisy, shade, hash3 } from './voxel.js';

const WOOD = 0x5a3c22, DARKWOOD = 0x3a2616, METAL = 0x666c70, WHITE = 0xb9b7ac;

export function sofa() {
  const g = new VoxelGrid(48, 17, 18);
  const cloth = (x, y, z) => shade(0x47262a, (x % 16 === 0 ? 0.7 : 1) * (0.9 + hash3(x, y, z) * 0.22));
  g.box(0, 3, 0, 48, 9, 18, cloth);
  g.box(0, 9, 0, 48, 17, 5, cloth);
  g.box(0, 9, 0, 5, 13, 18, cloth);
  g.box(43, 9, 0, 48, 13, 18, cloth);
  g.box(5, 9, 5, 43, 11, 17, (x, y, z) => shade(0x522c30, (x % 19 === 5 ? 0.6 : 1) * (0.9 + hash3(x, y, z) * 0.2)));
  for (const [x, z] of [[1, 1], [45, 1], [1, 15], [45, 15]]) g.box(x, 0, z, x + 2, 3, z + 2, DARKWOOD);
  return g;
}

export function coffeeTable() {
  const g = new VoxelGrid(24, 9, 14);
  g.box(0, 7, 0, 24, 9, 14, noisy(WOOD, 0.3));
  for (const [x, z] of [[1, 1], [21, 1], [1, 11], [21, 11]]) g.box(x, 0, z, x + 2, 7, z + 2, DARKWOOD);
  g.box(2, 3, 2, 22, 4, 12, noisy(DARKWOOD, 0.2));
  return g;
}

export function bookshelf() {
  const g = new VoxelGrid(28, 38, 7);
  g.box(0, 0, 0, 28, 38, 7, noisy(DARKWOOD, 0.25));
  const spines = [0x6d2b2b, 0x2b3f5c, 0x3b5a35, 0x7a6a3a, 0x4a3050, 0x8a8478, 0x2a2a2a];
  for (let s = 0; s < 4; s++) {
    const y0 = 2 + s * 9;
    g.box(1, y0, 1, 27, y0 + 8, 7, -1);
    let x = 1;
    while (x < 26) {
      const w = 1 + (hash3(x, s, 3) * 2 | 0);
      const h = 4 + (hash3(x, s, 9) * 4 | 0);
      if (hash3(x, s, 21) > 0.18) g.box(x, y0, 2, Math.min(27, x + w), y0 + h, 6, noisy(spines[(hash3(x, s, 5) * spines.length) | 0], 0.15));
      x += w;
    }
  }
  return g;
}

export function tv() {
  const g = new VoxelGrid(22, 22, 11);
  g.box(0, 0, 0, 22, 10, 10, noisy(WOOD, 0.25));
  g.box(2, 2, 9, 20, 8, 10, DARKWOOD);
  g.box(3, 10, 0, 19, 22, 11, noisy(0x24262a, 0.15));
  g.box(5, 12, 10, 17, 20, 11, noisy(0x2c3a36, 0.25));
  g.box(18, 11, 10, 19, 12, 11, 0x8a1c1c);
  return g;
}

export function counter(len = 48) {
  const g = new VoxelGrid(len, 19, 14);
  g.box(0, 0, 1, len, 17, 14, (x, y, z) => shade(0x8a8d7c, (x % 12 === 0 || y === 12 ? 0.6 : 1) * (0.92 + hash3(x, y, z) * 0.16)));
  g.box(0, 17, 0, len, 19, 14, noisy(0x3c3a38, 0.2));
  for (let x = 5; x < len; x += 12) { g.box(x, 9, 13, x + 2, 10, 14, METAL); g.box(x, 14, 13, x + 2, 15, 14, METAL); }
  // sink
  g.box(6, 18, 3, 18, 19, 11, -1);
  g.box(6, 16, 3, 18, 18, 11, noisy(METAL, 0.15));
  g.box(7, 17, 4, 17, 19, 10, -1);
  g.box(11, 18, 1, 13, 19, 3, METAL);
  // stove
  if (len >= 40) {
    g.box(len - 16, 0, 1, len - 2, 17, 14, noisy(0x2a2b2d, 0.18));
    g.box(len - 14, 4, 13, len - 4, 12, 14, 0x15161a);
    for (const [x, z] of [[len - 14, 3], [len - 8, 3], [len - 14, 9], [len - 8, 9]]) g.box(x, 18, z, x + 4, 19, z + 3, 0x141414);
  }
  return g;
}

export function fridge() {
  const g = new VoxelGrid(15, 38, 14);
  g.box(0, 0, 0, 15, 38, 13, (x, y, z) => shade(WHITE, (0.9 + hash3(x, y, z) * 0.14) * (hash3(x >> 2, y >> 2, z) > 0.86 ? 0.75 : 1)));
  g.box(0, 25, 12, 15, 26, 13, 0x4a4a46);
  g.box(12, 14, 13, 13, 23, 14, METAL);
  g.box(12, 28, 13, 13, 34, 14, METAL);
  return g;
}

export function table() {
  const g = new VoxelGrid(32, 15, 20);
  g.box(0, 13, 0, 32, 15, 20, (x, y, z) => shade(WOOD, (z % 5 === 0 ? 0.75 : 1) * (0.9 + hash3(x, y, z) * 0.2)));
  for (const [x, z] of [[1, 1], [29, 1], [1, 17], [29, 17]]) g.box(x, 0, z, x + 2, 13, z + 2, DARKWOOD);
  g.box(12, 15, 7, 17, 16, 12, 0xa9a9a0);          // plate
  g.box(21, 15, 9, 23, 19, 11, 0x35523a);           // bottle
  return g;
}

export function chair() {
  const g = new VoxelGrid(8, 19, 8);
  g.box(0, 8, 0, 8, 9, 8, noisy(WOOD, 0.25));
  for (const [x, z] of [[0, 0], [7, 0], [0, 7], [7, 7]]) g.box(x, 0, z, x + 1, 8, z + 1, DARKWOOD);
  g.box(0, 9, 0, 1, 19, 1, DARKWOOD);
  g.box(7, 9, 0, 8, 19, 1, DARKWOOD);
  g.box(0, 14, 0, 8, 18, 1, noisy(WOOD, 0.25));
  return g;
}

export function bed() {
  const g = new VoxelGrid(32, 22, 42);
  g.box(0, 2, 0, 32, 6, 42, noisy(DARKWOOD, 0.25));
  for (const [x, z] of [[0, 0], [30, 0], [0, 40], [30, 40]]) g.box(x, 0, z, x + 2, 2, z + 2, DARKWOOD);
  g.box(0, 6, 0, 32, 22, 2, (x, y, z) => shade(DARKWOOD, (x % 8 === 0 ? 0.7 : 1) * (0.9 + hash3(x, y, z) * 0.2)));
  g.box(1, 6, 2, 31, 10, 41, noisy(0xa6a294, 0.12));
  g.box(1, 10, 14, 31, 11, 41, (x, y, z) => shade(0x4c5a4a, ((x + z) % 6 < 3 ? 0.8 : 1) * (0.9 + hash3(x, y, z) * 0.2)));
  g.box(4, 10, 4, 14, 12, 11, noisy(0xb8b5aa, 0.1));
  g.box(18, 10, 4, 28, 12, 11, noisy(0xb8b5aa, 0.1));
  // an old stain
  g.box(12, 10, 20, 22, 11, 30, (x, y, z) => (hash3(x, y, z) > 0.35 ? shade(0x4a1512, 0.8 + hash3(z, x, y) * 0.4) : shade(0x4c5a4a, 0.9)));
  return g;
}

export function wardrobe() {
  const g = new VoxelGrid(24, 40, 12);
  g.box(0, 0, 0, 24, 40, 11, (x, y, z) => shade(WOOD, (x === 12 || y === 2 || y === 37 ? 0.55 : 1) * (0.88 + hash3(x, y, z) * 0.22)));
  g.box(10, 18, 11, 11, 22, 12, METAL);
  g.box(13, 18, 11, 14, 22, 12, METAL);
  return g;
}

export function nightstand() {
  const g = new VoxelGrid(9, 18, 9);
  g.box(0, 0, 0, 9, 10, 9, noisy(WOOD, 0.25));
  g.box(1, 5, 8, 8, 6, 9, DARKWOOD);
  g.box(3, 10, 3, 6, 11, 6, METAL);
  g.box(4, 11, 4, 5, 14, 5, METAL);
  g.box(2, 14, 2, 7, 18, 7, noisy(0x9a8f6a, 0.2));
  return g;
}

export function shelves() {
  const g = new VoxelGrid(26, 38, 9);
  for (const x of [0, 25]) for (const z of [0, 8]) g.box(x, 0, z, x + 1, 38, z + 1, METAL);
  const stuff = [0x6b4a2a, 0x7a2a22, 0x2f4a5a, 0x8a8a80, 0x4a5a30, 0x9a7a30];
  for (let s = 0; s < 4; s++) {
    const y = 1 + s * 10;
    g.box(0, y, 0, 26, y + 1, 9, noisy(METAL, 0.2));
    let x = 1;
    while (x < 23) {
      const w = 2 + (hash3(x, s, 1) * 5 | 0), h = 2 + (hash3(x, s, 2) * 6 | 0);
      if (hash3(x, s, 3) > 0.3) g.box(x, y + 1, 1, Math.min(25, x + w), y + 1 + h, 8, noisy(stuff[(hash3(x, s, 4) * stuff.length) | 0], 0.2));
      x += w + 1;
    }
  }
  return g;
}

export function crate(n = 14) {
  const g = new VoxelGrid(n, n, n);
  g.box(0, 0, 0, n, n, n, (x, y, z) => {
    const edge = [x, y, z].filter((v) => v < 2 || v >= n - 2).length >= 2;
    const diag = Math.abs(x - y) < 2 || Math.abs(z - y) < 2;
    return shade(0x6a4c2a, (edge ? 0.6 : diag ? 0.75 : 1) * (0.88 + hash3(x, y, z) * 0.24));
  });
  g.box(1, 1, 1, n - 1, n - 1, n - 1, DARKWOOD);
  return g;
}

export function generator() {
  const g = new VoxelGrid(24, 17, 13);
  const frame = 0x2a2a2a;
  for (const x of [0, 23]) for (const z of [0, 12]) g.box(x, 0, z, x + 1, 17, z + 1, frame);
  g.box(0, 16, 0, 24, 17, 1, frame); g.box(0, 16, 12, 24, 17, 13, frame);
  g.box(0, 0, 0, 24, 1, 13, frame);
  g.box(2, 2, 2, 13, 12, 11, noisy(0x8a2a1c, 0.2));     // engine housing
  g.box(13, 2, 3, 22, 10, 10, noisy(0x34363a, 0.2));    // alternator
  g.box(3, 12, 3, 20, 15, 10, noisy(0xa88a22, 0.15));   // fuel tank
  g.box(9, 15, 5, 12, 16, 8, 0x1a1a1a);
  g.box(15, 5, 10, 20, 9, 11, 0x9a9a92);                // panel
  g.box(16, 7, 11, 17, 8, 12, 0x30a040);
  return g;
}

export function lever() {
  const g = new VoxelGrid(8, 12, 4);
  g.box(0, 0, 0, 8, 12, 2, noisy(0x55585a, 0.2));
  g.box(1, 9, 2, 7, 11, 3, 0xb09a20);
  return g;
}

export function perkCabinet(color) {
  const g = new VoxelGrid(14, 38, 9);
  g.box(0, 0, 0, 14, 38, 8, (x, y, z) => shade(0x70736e, (hash3(x >> 1, y >> 1, z) > 0.8 ? 0.7 : 1) * (0.9 + hash3(x, y, z) * 0.16)));
  g.box(1, 22, 8, 13, 36, 9, noisy(color, 0.18));
  g.box(6, 24, 8, 8, 34, 9, 0xd8d8d0);                  // cross
  g.box(3, 28, 8, 11, 30, 9, 0xd8d8d0);
  g.box(2, 8, 8, 12, 18, 9, 0x1c1d1f);                  // dispenser slot
  g.box(4, 10, 8, 10, 11, 9, noisy(color, 0.1));
  return g;
}

export function weaponCrate() {
  const g = new VoxelGrid(30, 11, 13);
  g.box(0, 0, 0, 30, 11, 13, (x, y, z) => shade(0x39452c, (x === 7 || x === 22 ? 0.5 : 1) * (y === 8 ? 0.55 : 1) * (0.88 + hash3(x, y, z) * 0.22)));
  g.box(13, 5, 12, 17, 8, 13, METAL);
  for (let x = 10; x < 20; x += 2) g.box(x, 2, 12, x + 1, 4, 13, 0xb8b090);
  return g;
}

export function doorSlab() {
  const g = new VoxelGrid(22, 42, 3);
  g.box(0, 0, 1, 22, 42, 2, (x, y, z) => shade(0x4f3824, (x % 7 === 0 ? 0.6 : 1) * (0.86 + hash3(x, y, z) * 0.26)));
  // nailed boards across the front and back
  for (const [y, lean] of [[10, 1], [22, -1], [33, 1]]) {
    for (let x = 0; x < 22; x++) {
      const yy = y + Math.round((x - 11) * 0.12 * lean);
      g.box(x, yy, 0, x + 1, yy + 4, 3, shade(0x6a4e2e, 0.85 + hash3(x, yy, 1) * 0.3));
    }
  }
  return g;
}

export function truck() {
  const g = new VoxelGrid(38, 36, 100);
  const body = (x, y, z) => {
    const rust = hash3(x >> 1, y >> 1, z >> 1) > 0.78 || y < 9 && hash3(x, y, z) > 0.5;
    return rust ? shade(0x5a3418, 0.8 + hash3(x, y, z) * 0.4) : shade(0x2f4a58, 0.88 + hash3(x, y, z) * 0.2);
  };
  g.box(1, 7, 2, 37, 19, 98, body);                      // lower body
  g.box(2, 19, 30, 36, 33, 60, body);                    // cab
  g.box(3, 21, 29, 35, 31, 61, 0x0c1014);                // glass
  g.box(1, 21, 33, 37, 30, 57, 0x0c1014);
  g.box(2, 19, 43, 36, 33, 46, body);                    // pillar
  g.box(3, 12, 62, 35, 19, 96, -1);                      // open bed
  g.box(3, 11, 62, 35, 12, 96, noisy(0x2a2a2a, 0.2));
  g.box(0, 6, 0, 38, 9, 3, noisy(METAL, 0.2));           // bumpers
  g.box(0, 6, 97, 38, 9, 100, noisy(METAL, 0.2));
  g.box(4, 12, 1, 10, 16, 2, 0xb8b49a);                  // headlights
  g.box(28, 12, 1, 34, 16, 2, 0xb8b49a);
  for (const z of [10, 72]) {
    for (const x of [0, 33]) {
      for (let dy = 0; dy < 14; dy++) for (let dz = 0; dz < 14; dz++) {
        const r = Math.hypot(dy - 6.5, dz - 6.5);
        if (r < 7) g.box(x, dy, z + dz, x + 5, dy + 1, z + dz + 1, r < 3 ? 0x777a7c : 0x121212);
      }
    }
  }
  return g;
}

// Trees use 12.5 cm voxels. `dead` gives a bare, branching silhouette.
export function tree(seed, dead = false) {
  const g = new VoxelGrid(27, 48, 27);
  const h = 26 + (hash3(seed, 1, 1) * 8 | 0);
  const bark = (x, y, z) => shade(0x30241a, (x + z) % 2 ? 0.8 : 1.05 + hash3(x, y, z) * 0.2);
  for (let y = 0; y < h; y++) {
    const r = y < 3 ? 2 : 1;
    g.box(13 - r, y, 13 - r, 14 + r, y + 1, 14 + r, bark);
  }
  if (dead) {
    for (let b = 0; b < 7; b++) {
      let x = 13, y = 10 + (hash3(seed, b, 2) * (h - 12) | 0), z = 13;
      const dx = hash3(seed, b, 3) > 0.5 ? 1 : -1, dz = hash3(seed, b, 4) > 0.5 ? 1 : -1;
      for (let i = 0; i < 11; i++) {
        const r = hash3(seed + i, b, 5);
        if (r < 0.4) x += dx; else if (r < 0.75) z += dz; else y++;
        if (hash3(seed + i, b, 6) > 0.6) y++;
        g.set(x, y, z, bark(x, y, z));
      }
    }
    return g;
  }
  const cy = h + 3, rad = 9 + hash3(seed, 2, 2) * 3;
  for (let z = 0; z < 27; z++) for (let y = h - 8; y < 48; y++) for (let x = 0; x < 27; x++) {
    const d = Math.hypot(x - 13, (y - cy) * 1.25, z - 13);
    const n = hash3(x + seed, y, z);
    if (d < rad - n * 3.5 && n > 0.16) g.set(x, y, z, shade(0x1c3a20, 0.6 + n * 0.8 + (y - cy) * 0.02));
  }
  return g;
}

export function workbench() {
  const g = new VoxelGrid(26, 24, 12);
  g.box(0, 15, 0, 26, 17, 12, (x, y, z) => shade(WOOD, (z % 4 === 0 ? 0.7 : 1) * (0.85 + hash3(x, y, z) * 0.3)));
  for (const [x, z] of [[1, 1], [23, 1], [1, 9], [23, 9]]) g.box(x, 0, z, x + 2, 15, z + 2, DARKWOOD);
  g.box(1, 5, 1, 25, 6, 11, noisy(DARKWOOD, 0.2));
  g.box(0, 17, 0, 26, 24, 1, noisy(0x4a4d50, 0.15));                 // pegboard
  for (let x = 2; x < 24; x += 4) g.box(x, 19, 1, x + 1, 23, 2, x % 8 === 2 ? 0x8a2a1c : METAL);
  g.box(3, 17, 5, 8, 20, 10, noisy(0x2c3238, 0.2));                  // vise
  g.box(4, 20, 6, 7, 21, 9, METAL);
  g.box(14, 17, 4, 22, 18, 6, METAL);                                // tools
  g.box(15, 17, 8, 17, 19, 10, 0xa88a22);
  g.box(3, 6, 3, 10, 11, 9, noisy(0x39452c, 0.2));                   // ammo tin
  return g;
}

export function fuelCan() {
  const g = new VoxelGrid(7, 9, 4);
  g.box(0, 0, 0, 7, 7, 4, noisy(0x8e1a12, 0.2));
  g.box(1, 2, 0, 6, 5, 4, noisy(0x74140e, 0.2));       // pressed panel
  g.box(4, 7, 1, 6, 8, 3, 0x1c1c1c);                   // cap
  g.box(0, 7, 1, 4, 9, 3, -1);
  g.box(0, 8, 1, 4, 9, 3, noisy(0x8e1a12, 0.2));       // handle
  g.box(0, 7, 1, 1, 8, 3, noisy(0x8e1a12, 0.2));
  g.box(2, 3, 3, 5, 4, 4, 0xc9b34a);                   // hazard label
  return g;
}
