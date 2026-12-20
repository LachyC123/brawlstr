// The farmhouse and its yard, built from textured boxes. Also owns the
// collision boxes and the list of meshes bullets can hit.
import * as THREE from 'three';

const H = 2.7;      // ceiling height
const T = 0.2;      // wall thickness

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function pixelTex(base, variance, pattern, seed) {
  const size = 16;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const r = rng(seed);
  const c = new THREE.Color(base);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let m = 1 + (r() - 0.5) * variance;
      if (pattern === 'planks' && (x % 4 === 0)) m *= 0.72;
      if (pattern === 'planks' && r() < 0.03) m *= 0.6;
      if (pattern === 'siding' && (y % 4 === 0)) m *= 0.7;
      if (pattern === 'paper' && (x % 8 === 3)) m *= 0.86;
      if (pattern === 'tile' && (x % 8 === 0 || y % 8 === 0)) m *= 0.6;
      ctx.fillStyle = `rgb(${c.r * 255 * m | 0},${c.g * 255 * m | 0},${c.b * 255 * m | 0})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mat(base, variance, pattern, seed) {
  const m = new THREE.MeshLambertMaterial({ map: pixelTex(base, variance, pattern, seed) });
  m.userData.chip = base;
  return m;
}

// Box whose texture repeats per metre (scaled by `density`) instead of stretching.
function boxGeo(w, h, d, density = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const j = f * 4 + i;
      uv.setXY(j, uv.getX(j) * dims[f][0] * density, uv.getY(j) * dims[f][1] * density);
    }
  }
  return g;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.colliders = [];
    this.meshes = [];
    this.time = 0;

    const M = this.mats = {
      floor: mat(0x5a3f28, 0.28, 'planks', 1),
      paper: mat(0x8d8a6c, 0.14, 'paper', 2),
      siding: mat(0x9a998f, 0.2, 'siding', 3),
      ceiling: mat(0x77746a, 0.12, null, 4),
      grass: mat(0x24361c, 0.5, null, 5),
      dirt: mat(0x3a2c1e, 0.35, null, 6),
      wood: mat(0x4a321e, 0.3, 'planks', 7),
      bark: mat(0x2e2218, 0.4, 'planks', 8),
      leaves: mat(0x16301a, 0.6, null, 9),
      cloth: mat(0x5a2a2a, 0.25, null, 10),
      tile: mat(0x8f9a94, 0.12, 'tile', 11),
      metal: mat(0x60666a, 0.18, null, 12),
      roof: mat(0x2a2422, 0.3, 'siding', 13),
    };

    this.buildHouse(M);
    this.buildYard(M);
    this.buildLights();
  }

  box(x, y, z, w, h, d, material, opts = {}) {
    const mesh = new THREE.Mesh(boxGeo(w, h, d, opts.density || 1), material);
    mesh.position.set(x, y, z);
    if (opts.rotY) mesh.rotation.y = opts.rotY;
    if (opts.rotZ) mesh.rotation.z = opts.rotZ;
    mesh.castShadow = opts.shadow !== false;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.meshes.push(mesh);
    if (opts.collide !== false && !opts.rotY && !opts.rotZ && y - h / 2 < 1.5 && y + h / 2 > 0.35) {
      this.collider(x, z, w, d);
    }
    return mesh;
  }

  collider(x, z, w, d) {
    this.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  }

  // A wall along `axis` at the fixed coordinate, from a to b, with door/window openings.
  wall(axis, fixed, a, b, openings, material) {
    const seg = (a0, a1, y0, y1) => {
      if (a1 - a0 < 0.01) return;
      const mid = (a0 + a1) / 2, len = a1 - a0, h = y1 - y0, y = (y0 + y1) / 2;
      if (axis === 'x') this.box(mid, y, fixed, len, h, T, material);
      else this.box(fixed, y, mid, T, h, len, material);
    };
    let cur = a;
    for (const o of [...openings].sort((p, q) => p.at - q.at)) {
      const g0 = o.at - o.w / 2, g1 = o.at + o.w / 2;
      seg(cur, g0, 0, H);
      if (o.type === 'door') {
        seg(g0, g1, 2.1, H);
      } else {
        seg(g0, g1, 0, 0.9);
        seg(g0, g1, 2.05, H);
        this.window(axis, fixed, o.at, o.w);
      }
      cur = g1;
    }
    seg(cur, b, 0, H);
  }

  window(axis, fixed, at, w) {
    const M = this.mats;
    const plank = (y, tilt) => {
      if (axis === 'x') this.box(at, y, fixed, w + 0.3, 0.14, 0.05, M.wood, { rotZ: tilt, collide: false });
      else this.box(fixed, y, at, 0.05, 0.14, w + 0.3, M.wood, { collide: false }).rotation.x = tilt;
    };
    plank(1.2, 0.09);
    plank(1.72, -0.07);
    if (axis === 'x') this.collider(at, fixed, w, T);
    else this.collider(fixed, at, T, w);
  }

  buildHouse(M) {
    // floor, ceiling and a simple pitched roof
    this.box(0, -0.1, 0, 14.4, 0.2, 10.4, M.floor);
    this.box(0, H + 0.1, 0, 14.4, 0.2, 10.4, M.ceiling);
    this.box(0, H + 1.5, -2.75, 15, 0.2, 6.4, M.roof, { collide: false }).rotation.x = 0.45;
    this.box(0, H + 1.5, 2.75, 15, 0.2, 6.4, M.roof, { collide: false }).rotation.x = -0.45;

    const door = (at) => ({ at, w: 1.1, type: 'door' });
    const win = (at) => ({ at, w: 1.3, type: 'window' });

    // exterior
    this.wall('x', 5, -7, 7, [win(-3.5), door(1), win(4.5)], M.siding);
    this.wall('x', -5, -7, 7, [win(-3.5), door(1), win(4.5)], M.siding);
    this.wall('z', -7, -5, 5, [win(-2.5), win(2.5)], M.siding);
    this.wall('z', 7, -5, 5, [win(-2.5), win(2.5)], M.siding);
    // interior: hall down the middle, two rooms each side
    this.wall('z', 0, -5, 5, [door(-2.5), door(2.5)], M.paper);
    this.wall('z', 2, -5, 5, [door(-2.5), door(2.5)], M.paper);
    this.wall('x', 0, -7, 0, [door(-5.6)], M.paper);
    this.wall('x', 0, 2, 7, [], M.paper);

    // living room (south-west)
    this.box(-4.2, 0.35, 4.2, 2.4, 0.7, 0.9, M.cloth);
    this.box(-4.2, 0.85, 4.55, 2.4, 0.5, 0.25, M.cloth);
    this.box(-4.2, 0.25, 2.5, 1.2, 0.5, 0.7, M.wood);
    this.box(-6.5, 0.9, 1.2, 0.6, 1.8, 1.4, M.wood);
    // kitchen (north-west)
    this.box(-3.8, 0.45, -4.55, 5.6, 0.9, 0.7, M.tile);
    this.box(-6.5, 0.95, -2.4, 0.7, 1.9, 0.8, M.metal);
    this.box(-3.2, 0.72, -2.2, 1.6, 0.08, 1.0, M.wood);
    for (const [lx, lz] of [[-3.9, -2.6], [-2.5, -2.6], [-3.9, -1.8], [-2.5, -1.8]]) {
      this.box(lx, 0.34, lz, 0.08, 0.68, 0.08, M.wood, { collide: false });
    }
    this.collider(-3.2, -2.2, 1.6, 1.0);
    // bedroom (south-east)
    this.box(5.2, 0.3, 3.4, 1.6, 0.6, 2.4, M.cloth);
    this.box(5.2, 0.75, 4.5, 1.6, 0.5, 0.2, M.wood);
    this.box(2.6, 1.0, 1.0, 0.7, 2.0, 1.2, M.wood);
    // store room (north-east)
    this.box(6.3, 0.5, -1.2, 0.9, 1.0, 1.6, M.wood);
    this.box(6.3, 1.3, -1.0, 0.7, 0.6, 0.9, M.wood);
    this.box(3.2, 0.4, -4.3, 1.4, 0.8, 0.8, M.metal);
    // porch
    this.box(1, -0.05, 6.2, 3.2, 0.14, 2.2, M.wood, { collide: false });
  }

  buildYard(M) {
    const ground = this.box(0, -0.3, 0, 90, 0.2, 90, M.grass, { collide: false, shadow: false });
    ground.position.y = -0.21;
    this.box(1, -0.1, 14, 2.4, 0.04, 16, M.dirt, { collide: false, shadow: false });

    const r = rng(77);
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, dist = 13 + r() * 18;
      const x = Math.cos(a) * dist, z = Math.sin(a) * dist;
      if (Math.abs(x - 1) < 2.5 && z > 5) continue;
      const h = 3.5 + r() * 2.5;
      this.box(x, h / 2, z, 0.45, h, 0.45, M.bark);
      this.box(x, h + 0.6, z, 2.4, 1.6, 2.4, M.leaves, { collide: false });
      this.box(x + 0.4, h + 1.8, z - 0.3, 1.5, 1.1, 1.5, M.leaves, { collide: false });
    }

    // shed and fence line
    this.box(14, 1.3, -12, 4, 2.6, 3.2, M.wood);
    this.box(14, 2.75, -12, 4.5, 0.3, 3.7, M.roof, { collide: false });
    const F = 24;
    for (let i = -F; i <= F; i += 3) {
      for (const [x, z] of [[i, -F], [i, F], [-F, i], [F, i]]) {
        this.box(x, 0.6, z, 0.16, 1.2, 0.16, M.wood, { collide: false });
      }
    }
    for (const y of [0.45, 0.95]) {
      this.box(0, y, -F, F * 2, 0.08, 0.06, M.wood, { collide: false });
      this.box(0, y, F, F * 2, 0.08, 0.06, M.wood, { collide: false });
      this.box(-F, y, 0, 0.06, 0.08, F * 2, M.wood, { collide: false });
      this.box(F, y, 0, 0.06, 0.08, F * 2, M.wood, { collide: false });
    }
    this.collider(0, -F, F * 2, 0.4);
    this.collider(0, F, F * 2, 0.4);
    this.collider(-F, 0, 0.4, F * 2);
    this.collider(F, 0, 0.4, F * 2);
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0x4a5a78, 0x0a0c08, 0.4));
    const moon = new THREE.DirectionalLight(0x6f86b8, 0.3);
    moon.position.set(-12, 20, 8);
    this.scene.add(moon);

    // one failing bulb in the kitchen
    this.lamp = new THREE.PointLight(0xffc27a, 0, 9, 2);
    this.lamp.position.set(-3.4, 2.35, -2.3);
    this.scene.add(this.lamp);
    this.box(-3.4, 2.55, -2.3, 0.12, 0.3, 0.12, this.mats.metal, { collide: false, shadow: false });
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    const buzz = Math.sin(t * 37) * Math.sin(t * 5.3) > 0.55 ? 0.15 : 1;
    const dead = Math.sin(t * 0.7) > 0.86 ? 0 : 1;
    this.lamp.intensity = 5 * buzz * dead;
  }

  // Push a circle (the player) out of every collider it overlaps.
  resolve(pos, radius) {
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.colliders) {
        const cx = Math.max(c.minX, Math.min(pos.x, c.maxX));
        const cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
        const dx = pos.x - cx, dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          pos.x += (dx / d) * (radius - d);
          pos.z += (dz / d) * (radius - d);
        } else {
          // centre is inside the box: leave through the nearest face
          const l = pos.x - c.minX, rr = c.maxX - pos.x, n = pos.z - c.minZ, f = c.maxZ - pos.z;
          const m = Math.min(l, rr, n, f);
          if (m === l) pos.x = c.minX - radius;
          else if (m === rr) pos.x = c.maxX + radius;
          else if (m === n) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }
  }
}
