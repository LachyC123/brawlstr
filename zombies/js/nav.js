// Grid navigation. A breadth-first flood from the player gives every cell a
// distance, and zombies walk downhill. Window cells are passable so the flood
// crosses barricades; zombies handle the tearing and climbing themselves.
const CELL = 0.5;
const N = 100;
const ORIGIN = -25;
const INFLATE = 0.28;

export class Nav {
  constructor(world) {
    this.world = world;
    this.blocked = new Uint8Array(N * N);
    this.win = new Int8Array(N * N);
    this.dist = new Int16Array(N * N);
    this.queue = new Int32Array(N * N);
    this.out = { x: 0, z: 0, win: -1, ok: false };
    this.rebuild();
  }

  cell(v) { return Math.max(0, Math.min(N - 1, Math.floor((v - ORIGIN) / CELL))); }
  center(c) { return ORIGIN + (c + 0.5) * CELL; }

  mark(c, inflateX, inflateZ, fn) {
    const x0 = Math.ceil((c.minX - inflateX - ORIGIN) / CELL - 0.5 + 1e-6);
    const x1 = Math.floor((c.maxX + inflateX - ORIGIN) / CELL - 0.5 - 1e-6);
    const z0 = Math.ceil((c.minZ - inflateZ - ORIGIN) / CELL - 0.5 + 1e-6);
    const z1 = Math.floor((c.maxZ + inflateZ - ORIGIN) / CELL - 0.5 - 1e-6);
    for (let z = Math.max(0, z0); z <= Math.min(N - 1, z1); z++) {
      for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) fn(z * N + x);
    }
  }

  // Call after colliders change (a door opens).
  rebuild() {
    this.blocked.fill(0);
    this.win.fill(-1);
    for (const c of this.world.colliders) {
      if (!c.window) this.mark(c, INFLATE, INFLATE, (i) => { this.blocked[i] = 1; });
    }
    for (const c of this.world.colliders) {
      if (!c.window) continue;
      const alongX = c.window.axis === 'x';
      this.mark(c, alongX ? -0.05 : INFLATE, alongX ? INFLATE : -0.05, (i) => {
        this.blocked[i] = 0;
        this.win[i] = c.window.id;
      });
    }
  }

  // Flood distances outward from the player's position.
  compute(px, pz) {
    const { dist, blocked, queue } = this;
    dist.fill(-1);
    let head = 0, tail = 0;
    const cx = this.cell(px), cz = this.cell(pz);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx, z = cz + dz;
        if (x < 0 || z < 0 || x >= N || z >= N) continue;
        const i = z * N + x;
        if (blocked[i]) continue;
        if (Math.abs(this.center(x) - px) > 0.55 || Math.abs(this.center(z) - pz) > 0.55) continue;
        dist[i] = 0;
        queue[tail++] = i;
      }
    }
    while (head < tail) {
      const i = queue[head++];
      const x = i % N, z = (i / N) | 0, d = dist[i] + 1;
      if (x > 0 && !blocked[i - 1] && dist[i - 1] < 0) { dist[i - 1] = d; queue[tail++] = i - 1; }
      if (x < N - 1 && !blocked[i + 1] && dist[i + 1] < 0) { dist[i + 1] = d; queue[tail++] = i + 1; }
      if (z > 0 && !blocked[i - N] && dist[i - N] < 0) { dist[i - N] = d; queue[tail++] = i - N; }
      if (z < N - 1 && !blocked[i + N] && dist[i + N] < 0) { dist[i + N] = d; queue[tail++] = i + N; }
    }
  }

  // Path length in cells from a position to the player, or 999 if unreachable.
  distAt(x, z) {
    const d = this.dist[this.cell(z) * N + this.cell(x)];
    return d < 0 ? 999 : d;
  }

  // The neighbouring cell that is closest to the player.
  next(x, z) {
    const cx = this.cell(x), cz = this.cell(z);
    const here = this.dist[cz * N + cx];
    let best = here < 0 ? 32000 : here, bx = -1, bz = -1;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const i = nz * N + nx;
        if (this.dist[i] < 0) continue;
        if (dx && dz && (this.blocked[cz * N + nx] || this.blocked[nz * N + cx])) continue;
        // prefer straight moves on ties so paths don't zig-zag
        const score = this.dist[i] + (dx && dz ? 0.4 : 0);
        if (score < best) { best = score; bx = nx; bz = nz; }
      }
    }
    const o = this.out;
    o.ok = bx >= 0;
    o.win = -1;
    if (o.ok) {
      o.x = this.center(bx);
      o.z = this.center(bz);
      o.win = this.win[bz * N + bx];
    }
    return o;
  }
}
