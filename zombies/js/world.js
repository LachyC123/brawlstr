// The farmhouse and its yard. Walls and ground are textured boxes merged per
// material; furniture and set dressing are voxel models. Also owns collision,
// the boardable windows, the buyable doors and the house lights.
import * as THREE from 'three';
import { voxelMaterial, hash3, shade } from './voxel.js';
import * as props from './props.js';

const H = 2.7;      // ceiling height
const T = 0.2;      // wall thickness
const PX = 40;      // texture tile: 40 px covers 2 m, so one texel is a 5 cm voxel face

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function makeTex(fn) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = PX;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(PX, PX);
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      const c = fn(x, y);
      const i = (y * PX + x) * 4;
      img.data[i] = (c >> 16) & 255;
      img.data[i + 1] = (c >> 8) & 255;
      img.data[i + 2] = c & 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const n2 = (x, y, s = 0) => hash3(x, y, s);
const blot = (x, y, s) => hash3(((x >> 3) % 5), ((y >> 3) % 5), s) * 0.6 + hash3(((x >> 2) % 10), ((y >> 2) % 10), s + 1) * 0.4;

const PATTERNS = {
  floor: (x, y) => {
    const board = x >> 2;
    let m = 0.78 + n2(board, 0, 1) * 0.4 + (n2(x, y, 2) - 0.5) * 0.14;
    if (x % 4 === 0) m *= 0.55;
    if ((y + ((n2(board, 1, 3) * PX) | 0)) % PX === 0) m *= 0.5;
    if (blot(x, y, 4) > 0.72) m *= 0.7;
    return shade(0x5e4128, m);
  },
  paper: (x, y) => {
    if (blot(x, y, 5) > 0.8 && n2(x >> 1, y >> 1, 6) > 0.3) return shade(0x8f8b80, 0.8 + n2(x, y, 7) * 0.3);
    let m = 0.9 + (n2(x, y, 8) - 0.5) * 0.12;
    if (x % 8 === 0) m *= 0.82;
    if (x % 8 === 4 && y % 8 === 4) m *= 1.25;
    if ((x % 8 === 3 || x % 8 === 5) && y % 8 === 4) m *= 0.8;
    m *= 1 - blot(x, y, 9) * 0.3;
    return shade(0x8c8a66, m);
  },
  siding: (x, y) => {
    const row = (y / 3) | 0;
    if (blot(x, y, 10) > 0.74) return shade(0x6a665c, (y % 3 === 0 ? 0.6 : 0.9) + n2(x, y, 11) * 0.2);
    let m = 0.9 + n2(row, 0, 12) * 0.14 + (n2(x, y, 13) - 0.5) * 0.08;
    if (y % 3 === 0) m *= 0.62;
    return shade(0xa9a89c, m);
  },
  ceiling: (x, y) => shade(0x7d7a70, (0.92 + n2(x, y, 14) * 0.1) * (blot(x, y, 15) > 0.76 ? 0.72 : 1)),
  grass: (x, y) => {
    const b = blot(x, y, 16);
    if (b > 0.8) return shade(0x33291c, 0.8 + n2(x, y, 17) * 0.4);
    return shade(0x23371b, 0.55 + n2(x, y, 18) * 0.7 + (n2(x, y, 19) > 0.9 ? 0.5 : 0));
  },
  dirt: (x, y) => shade(0x3b2d1f, 0.7 + n2(x, y, 20) * 0.5 + (n2(x, y, 21) > 0.93 ? 0.5 : 0)),
  wood: (x, y) => {
    let m = 0.8 + n2(0, y >> 2, 22) * 0.3 + (n2(x, y, 23) - 0.5) * 0.2;
    if (y % 4 === 0) m *= 0.6;
    return shade(0x543a22, m);
  },
  trim: (x, y) => shade(0x3a2a1a, 0.85 + n2(x, y, 24) * 0.3),
  tile: (x, y) => {
    const dark = ((x / 5 | 0) + (y / 5 | 0)) % 2;
    let m = (dark ? 0.62 : 1) * (0.9 + n2(x, y, 25) * 0.14);
    if (x % 5 === 0 || y % 5 === 0) m *= 0.6;
    if (blot(x, y, 26) > 0.78) m *= 0.75;
    return shade(0x8f9a8e, m);
  },
  roof: (x, y) => {
    const row = y >> 2, off = row % 2 ? 3 : 0;
    let m = 0.8 + n2((x + off) / 6 | 0, row, 27) * 0.35;
    if (y % 4 === 0 || (x + off) % 6 === 0) m *= 0.6;
    return shade(0x2c2523, m);
  },
  metal: (x, y) => shade(0x5c6266, 0.85 + n2(x, y, 28) * 0.2 - (blot(x, y, 29) > 0.75 ? 0.25 : 0)),
  rug: (x, y) => {
    const d = Math.max(Math.abs(x - 20), Math.abs(y - 20));
    const band = d > 17 || (d > 11 && d < 14) || d < 4;
    return shade(band ? 0x8a7a4a : 0x5a2428, 0.82 + n2(x, y, 30) * 0.3);
  },
};

function boxGeo(w, h, d, density) {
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

// Collects static boxes and merges them into one mesh per material.
class Batch {
  constructor() { this.groups = new Map(); }

  add(geo, matrix, material) {
    if (!this.groups.has(material)) this.groups.set(material, []);
    geo.applyMatrix4(matrix);
    this.groups.get(material).push(geo);
  }

  build(scene, meshes) {
    for (const [material, geos] of this.groups) {
      let verts = 0, inds = 0;
      for (const g of geos) { verts += g.attributes.position.count; inds += g.index.count; }
      const pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), uv = new Float32Array(verts * 2);
      const idx = new Uint32Array(inds);
      let vo = 0, io = 0;
      for (const g of geos) {
        pos.set(g.attributes.position.array, vo * 3);
        nor.set(g.attributes.normal.array, vo * 3);
        uv.set(g.attributes.uv.array, vo * 2);
        const gi = g.index.array;
        for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
        vo += g.attributes.position.count;
        io += gi.length;
        g.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      merged.setIndex(new THREE.BufferAttribute(idx, 1));
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = material.userData.shadow !== false;
      mesh.receiveShadow = true;
      scene.add(mesh);
      meshes.push(mesh);
    }
  }
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const ONE = new THREE.Vector3(1, 1, 1);

export class World {
  constructor(scene) {
    this.scene = scene;
    this.colliders = [];
    this.meshes = [];       // everything a bullet can hit
    this.windows = [];
    this.doors = [];
    this.bulbs = [];
    this.power = false;
    this.time = 0;
    this.batch = new Batch();
    this.geoCache = new Map();

    const M = this.mats = {};
    for (const [name, fn] of Object.entries(PATTERNS)) {
      M[name] = new THREE.MeshLambertMaterial({ map: makeTex(fn) });
      M[name].userData.chip = fn(7, 9);
    }
    M.grass.userData.shadow = false;

    this.buildHouse(M);
    this.buildYard(M);
    this.buildLights();
    this.batch.build(scene, this.meshes);
    this.batch = null;
  }

  // ---- building blocks -------------------------------------------------

  box(x, y, z, w, h, d, material, opts = {}) {
    const geo = boxGeo(w, h, d, 0.5);
    tmpE.set(opts.rx || 0, opts.ry || 0, opts.rz || 0);
    tmpM.compose(new THREE.Vector3(x, y, z), tmpQ.setFromEuler(tmpE), ONE);
    const rotated = opts.rx || opts.ry || opts.rz;
    if (opts.collide !== false && !rotated && y - h / 2 < 1.5 && y + h / 2 > 0.35) this.collider(x, z, w, d);
    if (opts.dynamic) {
      const mesh = new THREE.Mesh(geo, material);
      mesh.applyMatrix4(tmpM);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.dynamic = true;
      this.scene.add(mesh);
      this.meshes.push(mesh);
      return mesh;
    }
    this.batch.add(geo, tmpM, material);
    return null;
  }

  collider(x, z, w, d, extra) {
    const c = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, ...extra };
    this.colliders.push(c);
    return c;
  }

  removeCollider(c) {
    const i = this.colliders.indexOf(c);
    if (i >= 0) this.colliders.splice(i, 1);
  }

  // Place a voxel model with its base centred at (x, y, z). `rot` is in quarter turns.
  voxel(grid, x, y, z, rot = 0, opts = {}) {
    const size = opts.size || 0.05;
    let geo = this.geoCache.get(grid);
    if (!geo) {
      geo = grid.toGeometry(size, grid.sx / 2, 0, grid.sz / 2);
      this.geoCache.set(grid, geo);
    }
    const mesh = new THREE.Mesh(geo, voxelMaterial);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rot * Math.PI / 2;
    mesh.castShadow = opts.shadow !== false;
    mesh.receiveShadow = true;
    mesh.userData.voxel = true;
    this.scene.add(mesh);
    if (opts.hit !== false) this.meshes.push(mesh);
    if (opts.collide !== false) {
      const w = (rot % 2 ? grid.sz : grid.sx) * size, d = (rot % 2 ? grid.sx : grid.sz) * size;
      mesh.userData.collider = this.collider(x, z, opts.cw || w, opts.cd || d);
    }
    return mesh;
  }

  // A wall along `axis` at the fixed coordinate. Exterior walls pass an outer
  // material and which side (`out`) faces the yard.
  wall(axis, fixed, a, b, openings, matIn, matOut = null, out = 1) {
    const M = this.mats;
    const place = (a0, a1, y0, y1, off, thick, material) => {
      const mid = (a0 + a1) / 2, len = a1 - a0, h = y1 - y0, y = (y0 + y1) / 2;
      if (axis === 'x') this.box(mid, y, fixed + off, len, h, thick, material, { collide: false });
      else this.box(fixed + off, y, mid, thick, h, len, material, { collide: false });
    };
    const seg = (a0, a1, y0, y1) => {
      if (a1 - a0 < 0.01) return;
      if (matOut) {
        place(a0, a1, y0, y1, -out * T / 4, T / 2, matIn);
        place(a0, a1, y0, y1, out * T / 4, T / 2, matOut);
      } else {
        place(a0, a1, y0, y1, 0, T, matIn);
      }
      if (y0 < 1.5 && y1 > 0.35) {
        if (axis === 'x') this.collider((a0 + a1) / 2, fixed, a1 - a0, T);
        else this.collider(fixed, (a0 + a1) / 2, T, a1 - a0);
      }
      if (y0 === 0) {
        for (const s of matOut ? [-out] : [-1, 1]) place(a0, a1, 0, 0.12, s * (T / 2 + 0.015), 0.03, M.trim);
      }
    };
    const frame = (g0, g1, y0, y1) => {
      const d = T + 0.08;
      place(g0 - 0.06, g0, y0, y1, 0, d, M.trim);
      place(g1, g1 + 0.06, y0, y1, 0, d, M.trim);
      place(g0 - 0.06, g1 + 0.06, y1, y1 + 0.07, 0, d, M.trim);
    };

    let cur = a;
    for (const o of [...openings].sort((p, q) => p.at - q.at)) {
      const g0 = o.at - o.w / 2, g1 = o.at + o.w / 2;
      seg(cur, g0, 0, H);
      if (o.type === 'door') {
        seg(g0, g1, 2.1, H);
        frame(g0, g1, 0, 2.1);
        if (o.door) this.door(axis, fixed, o.at, o.door);
      } else {
        seg(g0, g1, 0, 0.9);
        seg(g0, g1, 2.05, H);
        frame(g0, g1, 0.9, 2.05);
        place(g0 - 0.1, g1 + 0.1, 0.86, 0.92, 0, T + 0.16, M.trim);
        this.window(axis, fixed, o.at, o.w, out);
      }
      cur = g1;
    }
    seg(cur, b, 0, H);
  }

  window(axis, fixed, at, w, out) {
    const M = this.mats;
    const center = axis === 'x' ? new THREE.Vector3(at, 0, fixed) : new THREE.Vector3(fixed, 0, at);
    const normal = axis === 'x' ? new THREE.Vector3(0, 0, out) : new THREE.Vector3(out, 0, 0);
    const win = { id: this.windows.length, axis, fixed, at, w, center, normal, planks: [], count: 5, max: 5 };
    const r = rng(win.id * 31 + 5);
    for (let i = 0; i < win.max; i++) {
      const y = 1.02 + i * 0.22, tilt = (r() - 0.5) * 0.1, off = out * (T / 2 + 0.04 + (i % 2) * 0.03);
      const plank = axis === 'x'
        ? this.box(at, y, fixed + off, w + 0.36, 0.16, 0.04, M.wood, { rz: tilt, collide: false, dynamic: true })
        : this.box(fixed + off, y, at, 0.04, 0.16, w + 0.36, M.wood, { rx: tilt, collide: false, dynamic: true });
      win.planks.push(plank);
    }
    win.collider = axis === 'x'
      ? this.collider(at, fixed, w, T, { window: win })
      : this.collider(fixed, at, T, w, { window: win });
    this.windows.push(win);
  }

  setPlanks(win, count) {
    win.count = Math.max(0, Math.min(win.max, count));
    // layers rather than `visible`, so bullets pass through missing boards too
    win.planks.forEach((p, i) => { p.layers.set(i < win.count ? 0 : 1); });
  }

  door(axis, fixed, at, info) {
    this.doorGrid ||= props.doorSlab();
    const x = axis === 'x' ? at : fixed, z = axis === 'x' ? fixed : at;
    const mesh = this.voxel(this.doorGrid, x, 0, z, axis === 'x' ? 0 : 1, { collide: false });
    mesh.userData.dynamic = true;
    const collider = axis === 'x' ? this.collider(x, z, 1.1, T) : this.collider(x, z, T, 1.1);
    const door = { ...info, mesh, collider, open: false, pos: new THREE.Vector3(x, 1, z) };
    this.doors.push(door);
  }

  openDoor(door) {
    if (door.open) return;
    door.open = true;
    this.scene.remove(door.mesh);
    this.meshes.splice(this.meshes.indexOf(door.mesh), 1);
    this.removeCollider(door.collider);
  }

  // ---- layout ----------------------------------------------------------

  buildHouse(M) {
    this.box(0, -0.1, 0, 14.4, 0.2, 10.4, M.floor, { collide: false });
    this.box(-3.5, 0.004, -2.5, 6.8, 0.008, 4.8, M.tile, { collide: false });
    this.box(0, H + 0.1, 0, 14.4, 0.2, 10.4, M.ceiling, { collide: false });
    this.box(0, H + 1.55, -2.85, 15.2, 0.2, 6.7, M.roof, { collide: false, rx: 0.47 });
    this.box(0, H + 1.55, 2.85, 15.2, 0.2, 6.7, M.roof, { collide: false, rx: -0.47 });
    this.box(-4.5, H + 2.6, -1, 0.9, 1.6, 0.9, M.trim, { collide: false });

    const door = (at, info) => ({ at, w: 1.1, type: 'door', door: info });
    const win = (at) => ({ at, w: 1.3, type: 'window' });

    // exterior
    this.wall('x', 5, -7, 7, [win(-3.5), door(1, { name: 'the front door', cost: 1250 }), win(4.5)], M.paper, M.siding, 1);
    this.wall('x', -5, -7, 7, [win(-3.5), door(1, { name: 'back door', cost: 0, sealed: true }), win(4.5)], M.paper, M.siding, -1);
    this.wall('z', -7, -5, 5, [win(-2.5), win(2.5)], M.paper, M.siding, -1);
    this.wall('z', 7, -5, 5, [win(-2.5), win(2.5)], M.paper, M.siding, 1);
    // interior: a hall down the middle with two rooms on each side
    this.wall('z', 0, -5, 5, [door(-2.5, { name: 'the kitchen', cost: 750 }), door(2.5, null)], M.paper);
    this.wall('z', 2, -5, 5, [door(-2.5, { name: 'the utility room', cost: 1000 }), door(2.5, { name: 'the bedroom', cost: 750 })], M.paper);
    this.wall('x', 0, -7, 0, [door(-5.6, { name: 'the kitchen', cost: 750 })], M.paper);
    this.wall('x', 0, 2, 7, [], M.paper);

    // living room (south-west)
    this.voxel(props.sofa(), -3.4, 0, 0.56, 0);
    this.voxel(props.coffeeTable(), -3.4, 0, 1.9, 0);
    this.voxel(props.tv(), -1.2, 0, 4.6, 2);
    this.voxel(props.bookshelf(), -6.72, 0, 1.0, 1);
    this.box(-3.4, 0.006, 2.7, 3.0, 0.012, 2.0, M.rug, { collide: false });
    // kitchen (north-west)
    this.voxel(props.counter(48), -1.42, 0, -4.55, 0);
    this.voxel(props.fridge(), -6.52, 0, -4.5, 0);
    this.voxel(props.table(), -3.3, 0, -1.55, 0);
    const chair = props.chair();
    this.voxel(chair, -3.9, 0, -2.3, 0, { collide: false });
    this.voxel(chair, -2.7, 0, -0.8, 2, { collide: false });
    this.voxel(chair, -4.35, 0, -1.5, 1, { collide: false });
    // bedroom (south-east)
    this.voxel(props.bed(), 4.4, 0, 1.17, 0);
    this.voxel(props.wardrobe(), 2.42, 0, 0.9, 1);
    this.voxel(props.nightstand(), 5.6, 0, 0.35, 0);
    // utility room (north-east)
    this.voxel(props.shelves(), 2.34, 0, -0.9, 1);
    const crate = props.crate();
    this.voxel(crate, 6.4, 0, -4.4, 0);
    this.voxel(crate, 6.42, 0.7, -4.42, 0, { collide: false });
    this.voxel(props.crate(10), 5.6, 0, -4.6, 0);

    // porch
    this.box(1, -0.06, 6.2, 3.4, 0.12, 2.3, M.wood, { collide: false });
    for (const px of [-0.55, 2.55]) this.box(px, 1.2, 7.2, 0.14, 2.4, 0.14, M.trim);
    this.box(1, 2.5, 6.25, 3.6, 0.1, 2.5, M.roof, { collide: false, rx: -0.12 });
  }

  buildYard(M) {
    this.box(0, -0.12, 0, 90, 0.2, 90, M.grass, { collide: false });
    this.box(1, -0.014, 15, 2.4, 0.012, 16, M.dirt, { collide: false });

    const trees = [props.tree(1), props.tree(2), props.tree(3), props.tree(4, true), props.tree(5, true)];
    const r = rng(77);
    for (let i = 0; i < 34; i++) {
      const a = r() * Math.PI * 2, dist = 12.5 + r() * 19;
      const x = Math.cos(a) * dist, z = Math.sin(a) * dist;
      if (Math.abs(x - 1) < 3 && z > 5) continue;
      if (Math.abs(x) < 10 && Math.abs(z) < 8) continue;
      if (Math.abs(x - 14) < 4 && Math.abs(z + 12) < 4) continue;
      this.voxel(trees[(r() * trees.length) | 0], x, -0.02, z, (r() * 4) | 0, { size: 0.125, cw: 0.6, cd: 0.6 });
    }

    this.voxel(props.truck(), -9.5, -0.02, 11.5, 1);

    // shed
    const sx = 14, sz = -12;
    this.box(sx, 1.3, sz - 1.55, 4, 2.6, 0.1, M.wood, { collide: false });
    this.box(sx, 1.3, sz + 1.55, 4, 2.6, 0.1, M.wood, { collide: false });
    this.box(sx - 1.95, 1.3, sz, 0.1, 2.6, 3.2, M.wood, { collide: false });
    this.box(sx + 1.95, 1.3, sz, 0.1, 2.6, 3.2, M.wood, { collide: false });
    this.collider(sx, sz, 4, 3.2);
    this.box(sx, 2.8, sz, 4.6, 0.14, 3.9, M.roof, { collide: false, rz: 0.1 });

    const F = 24;
    for (let i = -F; i <= F; i += 3) {
      for (const [x, z] of [[i, -F], [i, F], [-F, i], [F, i]]) {
        this.box(x, 0.6, z, 0.16, 1.2 + hash3(x, z, 3) * 0.15, 0.16, M.trim, { collide: false });
      }
    }
    for (const y of [0.45, 0.95]) {
      this.box(0, y, -F, F * 2, 0.1, 0.06, M.wood, { collide: false });
      this.box(0, y, F, F * 2, 0.1, 0.06, M.wood, { collide: false });
      this.box(-F, y, 0, 0.06, 0.1, F * 2, M.wood, { collide: false });
      this.box(F, y, 0, 0.06, 0.1, F * 2, M.wood, { collide: false });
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

    // ceiling bulbs stay dead until the generator runs
    const spots = [[-3.5, 2.5, 4, false], [-3.4, -2.4, 5, true], [1, 0, 3, false], [4.5, -2.5, 4, false]];
    for (const [x, z, power, flicker] of spots) {
      const light = new THREE.PointLight(0xffc27a, 0, 8.5, 2);
      light.position.set(x, 2.3, z);
      this.scene.add(light);
      this.box(x, 2.6, z, 0.06, 0.2, 0.06, this.mats.metal, { collide: false });
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.1), new THREE.MeshBasicMaterial({ color: 0x1a1612 }));
      glow.position.set(x, 2.46, z);
      this.scene.add(glow);
      this.bulbs.push({ light, glow, power, flicker });
    }

    // the television comes on with the power and shows nothing but snow
    this.tvLight = new THREE.PointLight(0x9fb4e8, 0, 5.5, 1.8);
    this.tvLight.position.set(-1.2, 0.85, 4.05);
    this.scene.add(this.tvLight);
    this.tvScreen = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.012), new THREE.MeshBasicMaterial({ color: 0x050607 }));
    this.tvScreen.position.set(-1.2, 0.8, 4.6 - 0.283);
    this.scene.add(this.tvScreen);
    this.shock = 0;
  }

  setPower(on) { this.power = on; }

  update(dt) {
    this.time += dt;
    const t = this.time;
    this.shock -= dt;
    const snow = this.power ? 0.25 + Math.random() * 0.75 : 0;
    this.tvLight.intensity = snow * 1.6;
    this.tvScreen.material.color.setRGB(0.02 + snow * 0.4, 0.02 + snow * 0.45, 0.03 + snow * 0.55);
    for (const b of this.bulbs) {
      let k = this.power ? 1 : 0;
      if (this.shock > 0 && Math.random() < 0.55) k *= 0.15;     // a blast rattles the wiring
      if (b.flicker && k) {
        k *= Math.sin(t * 37) * Math.sin(t * 5.3) > 0.55 ? 0.15 : 1;
        k *= Math.sin(t * 0.7) > 0.86 ? 0 : 1;
      }
      b.light.intensity = b.power * k;
      b.glow.material.color.setHex(k > 0.5 ? 0xffe2a8 : 0x1a1612);
    }
  }

  // ---- collision -------------------------------------------------------

  // Push a circle out of every collider it overlaps.
  resolve(pos, radius, ignoreWindows = false) {
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.colliders) {
        if (ignoreWindows && c.window) continue;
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

  solidAt(x, z) {
    for (const c of this.colliders) {
      if (!c.window && x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true;
    }
    return false;
  }
}
