// Voxel grids and meshing. A grid stores one colour per cell (-1 = empty)
// and meshes to a vertex-coloured geometry with hidden faces removed.
import * as THREE from 'three';

const FACES = [];
for (let a = 0; a < 3; a++) {
  for (const s of [1, -1]) {
    const n = [0, 0, 0];
    n[a] = s;
    const u = (a + 1) % 3, v = (a + 2) % 3;
    let corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([cu, cv]) => {
      const p = [0, 0, 0];
      p[a] = s > 0 ? 1 : 0;
      p[u] = cu;
      p[v] = cv;
      return p;
    });
    // make the winding counter-clockwise when seen from outside
    const e1 = corners[1].map((c, i) => c - corners[0][i]);
    const e2 = corners[2].map((c, i) => c - corners[0][i]);
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) corners = corners.reverse();
    // baked directional tint keeps voxel edges readable in flat light
    const tint = a === 1 ? (s > 0 ? 1 : 0.62) : (a === 0 ? 0.86 : 0.76);
    FACES.push({ n, corners, tint });
  }
}

const tmpColor = new THREE.Color();

export function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function shade(hex, m) {
  const r = Math.min(255, ((hex >> 16) & 255) * m) | 0;
  const g = Math.min(255, ((hex >> 8) & 255) * m) | 0;
  const b = Math.min(255, (hex & 255) * m) | 0;
  return (r << 16) | (g << 8) | b;
}

// Colour function: base colour with per-voxel brightness noise.
export function noisy(hex, amount = 0.2, seed = 0) {
  return (x, y, z) => shade(hex, 1 + (hash3(x + seed, y, z) - 0.5) * amount);
}

export class VoxelGrid {
  constructor(sx, sy, sz) {
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.data = new Int32Array(sx * sy * sz).fill(-1);
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz;
  }

  get(x, y, z) {
    return this.inside(x, y, z) ? this.data[x + this.sx * (y + this.sy * z)] : -1;
  }

  set(x, y, z, c) {
    if (this.inside(x, y, z)) this.data[x + this.sx * (y + this.sy * z)] = c;
  }

  // Fill [x0,x1) x [y0,y1) x [z0,z1). `c` is a colour, -1 to erase, or a function.
  box(x0, y0, z0, x1, y1, z1, c) {
    const fn = typeof c === 'function' ? c : null;
    for (let z = Math.max(0, z0); z < Math.min(this.sz, z1); z++) {
      for (let y = Math.max(0, y0); y < Math.min(this.sy, y1); y++) {
        for (let x = Math.max(0, x0); x < Math.min(this.sx, x1); x++) {
          this.data[x + this.sx * (y + this.sy * z)] = fn ? fn(x, y, z) : c;
        }
      }
    }
    return this;
  }

  clone() {
    const g = new VoxelGrid(this.sx, this.sy, this.sz);
    g.data.set(this.data);
    return g;
  }

  count() {
    let n = 0;
    for (let i = 0; i < this.data.length; i++) if (this.data[i] >= 0) n++;
    return n;
  }

  // Voxel (x,y,z) spans [(x-ox)*s, (x-ox+1)*s] on each axis.
  toGeometry(s, ox = 0, oy = 0, oz = 0) {
    const pos = [], nor = [], col = [], idx = [];
    const { sx, sy, sz, data } = this;
    let vi = 0;
    for (let z = 0; z < sz; z++) {
      for (let y = 0; y < sy; y++) {
        for (let x = 0; x < sx; x++) {
          const c = data[x + sx * (y + sy * z)];
          if (c < 0) continue;
          tmpColor.setHex(c);
          for (const f of FACES) {
            if (this.get(x + f.n[0], y + f.n[1], z + f.n[2]) >= 0) continue;
            for (const p of f.corners) {
              pos.push((x + p[0] - ox) * s, (y + p[1] - oy) * s, (z + p[2] - oz) * s);
              nor.push(f.n[0], f.n[1], f.n[2]);
              col.push(tmpColor.r * f.tint, tmpColor.g * f.tint, tmpColor.b * f.tint);
            }
            idx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
            vi += 4;
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(vi > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

export const voxelMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
