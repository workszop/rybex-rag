// Where the robot can walk, with no three.js. The exercises and their rules live in the app (js/), not here.

export const ROOM = { x0: -4.5, x1: 4.5, z0: -6, z1: 6 };
export const R = 0.27;                                   // the robot's radius
export const STEPS = ['brief', 'data', 'method', 'experiment', 'results'];
// Where the robot stands to use each station (the rugs), as in the original room.
export const SPOT = { brief: [1.72, -1.6], data: [-3.15, 0.35], method: [-1.75, -4.75], experiment: [-0.1, 2.2], results: [-0.95, -3.5] };
// What the robot turns to once it stands there.
export const ANCHOR = { brief: [3.0, -2.2], data: [-4.05, -1.2], method: [-2.35, -5.95], experiment: [1.15, 2.0], results: [0.9, -5.9] };

// Furniture as boxes on the floor: x0, z0, x1, z1. Taken from the original room's colliders.
export const BLOCKS = [
  [-1.3, -2.3, 1.3, 0.3],                                // desk pod
  [-4.5, -2.35, -3.85, -0.05],                           // procedures cabinet
  [2.1, -3.2, 4.2, -1.85], [1.7, -4.3, 3.3, -3.75],      // manager's desk, coffee bar
  [-0.35, -5.6, 2.15, -3.75],                            // meeting table
  [0.7, 1.55, 1.65, 2.5],                                // terminal
  [-4.3, -5.9, -3.3, -5.0],                              // easel
  [-4.5, 1.15, -3.8, 1.75], [-4.5, 2.0, -3.75, 2.95],    // plant, printer
  [-4.5, 4.3, -3.95, 5.7],                               // water cooler, plant
  [2.7, 4.2, 4.1, 5.3], [-2.2, 5.3, -1.6, 5.9],          // cartons, coat stand
  [3.55, -0.4, 4.4, 1.3], [-0.45, 5.1, 1.15, 5.8],       // aquarium, bench
];

// ---- Walking.
export const blocked = (x, z, r = R) => x < ROOM.x0 + r + 0.12 || x > ROOM.x1 - r - 0.12 || z < ROOM.z0 + r + 0.12 || z > ROOM.z1 - r - 0.12
  || BLOCKS.some(([a, b, c, d]) => { const dx = Math.max(a - x, 0, x - c), dz = Math.max(b - z, 0, z - d); return dx * dx + dz * dz < r * r; });

const CELL = 0.15, NX = Math.round((ROOM.x1 - ROOM.x0) / CELL), NZ = Math.round((ROOM.z1 - ROOM.z0) / CELL);
const cellAt = (x, z) => [Math.min(NX, Math.max(0, Math.round((x - ROOM.x0) / CELL))), Math.min(NZ, Math.max(0, Math.round((z - ROOM.z0) / CELL)))];
const cx = (i) => ROOM.x0 + i * CELL, cz = (j) => ROOM.z0 + j * CELL;
let grid = null;
const open = (i, j) => { grid ??= Array.from({ length: (NX + 1) * (NZ + 1) }, (_, k) => !blocked(cx(k % (NX + 1)), cz(Math.floor(k / (NX + 1))), R + 0.02)); return i >= 0 && j >= 0 && i <= NX && j <= NZ && grid[j * (NX + 1) + i]; };
const nearestOpen = (x, z) => {
  const [i, j] = cellAt(x, z); let best = null, bd = Infinity;
  for (let b = 0; b <= NZ; b++) for (let a = 0; a <= NX; a++) if (open(a, b)) { const d = (a - i) ** 2 + (b - j) ** 2; if (d < bd) { bd = d; best = [a, b]; } }
  return best;
};
const clear = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05); for (let k = 1; k <= n; k++) if (blocked(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)) return false; return true; };

// A path round the furniture: breadth first with diagonal steps, then pulled straight.
export function route(from, to) {
  const s = nearestOpen(...from), g = nearestOpen(...to), W = NX + 1;
  const dist = new Map([[s[1] * W + s[0], 0]]), prev = new Map(), queue = [s];
  while (queue.length) {
    let bi = 0; for (let k = 1; k < queue.length; k++) if (dist.get(queue[k][1] * W + queue[k][0]) < dist.get(queue[bi][1] * W + queue[bi][0])) bi = k;
    const [i, j] = queue.splice(bi, 1)[0], k0 = j * W + i;
    if (i === g[0] && j === g[1]) break;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if ((!di && !dj) || !open(i + di, j + dj) || (di && dj && !(open(i + di, j) && open(i, j + dj)))) continue;
      const k1 = (j + dj) * W + i + di, d = dist.get(k0) + Math.hypot(di, dj);
      if (d < (dist.get(k1) ?? Infinity) - 1e-9) { if (!dist.has(k1)) queue.push([i + di, j + dj]); dist.set(k1, d); prev.set(k1, k0); }
    }
  }
  const pts = []; for (let k = g[1] * W + g[0]; k != null; k = prev.get(k)) pts.unshift([cx(k % W), cz(Math.floor(k / W))]);
  const out = []; let a = from, n = 0;
  while (n < pts.length) { let m = pts.length - 1; while (m > n && !clear(a, pts[m])) m--; out.push(pts[m]); a = pts[m]; n = m + 1; }
  return out;
}

export class Game {
  constructor() {
    this.x = -1.7; this.z = 1.9; this.y = 0; this.vy = 0; this.yaw = Math.PI; this.speed = 0; this.stride = 0; this.landed = 9; this.air = 0;
    this.path = null; this.goal = null; this.face = null; this.pace = 0; this.t = 0;
    this.balls = [[-3.0, 3.2, 0.17], [1.9, 3.35, 0.15], [-1.9, -1.1, 0.14], [2.9, -0.7, 0.16]].map(([x, z, r]) => ({ x, z, r, vx: 0, vz: 0, roll: 0, ax: 1, az: 0 }));
    this.events = [];
  }
  emit(type, data) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }

  walkTo(x, z, station = null) { this.path = route([this.x, this.z], [x, z]); this.goal = station; this.face = null; this.pace = 0; }
  // To a station, by itself: a long way is walked faster, so nobody waits more than about two seconds.
  goTo(k) {
    this.walkTo(...SPOT[k], k);
    let l = 0, a = [this.x, this.z]; for (const p of this.path) { l += Math.hypot(p[0] - a[0], p[1] - a[1]); a = p; }
    this.pace = Math.min(4.6, Math.max(2.4, l / 2.1));
  }
  stand(k) { this.stop(); [this.x, this.z] = SPOT[k]; this.speed = 0; this.look(k); }
  look(k) { this.face = Math.atan2(ANCHOR[k][0] - this.x, ANCHOR[k][1] - this.z); }
  arrive() { const g = this.goal; this.stop(); if (g) { if (Math.hypot(SPOT[g][0] - this.x, SPOT[g][1] - this.z) > 0.4) this.stand(g); this.look(g); this.emit('arrive', { station: g }); } }
  stop() { this.path = null; this.goal = null; this.pace = 0; }
  jump() { if (this.y === 0) { this.vy = 3.6; this.emit('jump'); } }

  // input: mx, mz (a direction on the floor, length up to 1), run
  step(dt, { mx = 0, mz = 0, run = false } = {}) {
    this.t += dt; this.landed += dt;
    let want = Math.hypot(mx, mz);
    if (want > 0.05) { this.stop(); this.face = null; if (want > 1) { mx /= want; mz /= want; want = 1; } }
    else if (this.path) {
      const p = this.path[0], dx = p[0] - this.x, dz = p[1] - this.z, d = Math.hypot(dx, dz);
      if (d < 0.09) { this.path.shift(); if (!this.path.length) this.arrive(); }
      else { mx = dx / d; mz = dz / d; want = 1; }
    }
    const top = (this.path && this.pace ? this.pace : run ? 3.4 : 2.3) * want;
    this.speed += (top - this.speed) * Math.min(1, dt * 12); if (this.speed < 0.03) this.speed = 0;
    if (want > 0.05) {
      let d = Math.atan2(mx, mz) - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * 14);
      const l = Math.hypot(mx, mz) || 1, left = this.path?.length === 1 ? Math.hypot(this.path[0][0] - this.x, this.path[0][1] - this.z) : 9;
      const s = Math.min(this.speed * dt, left), n = Math.max(1, Math.ceil(s / 0.05));
      for (let k = 0; k < n; k++) {
        const ax = mx / l * s / n, az = mz / l * s / n;
        if (!blocked(this.x + ax, this.z + az)) { this.x += ax; this.z += az; }
        else if (!blocked(this.x + ax, this.z)) this.x += ax;
        else if (!blocked(this.x, this.z + az)) this.z += az;
        else if (this.path) { this.arrive(); break; }
      }
      this.stride += this.speed * dt;
    } else if (this.face != null) { let d = this.face - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * 9); }
    if (this.vy || this.y > 0) { this.vy -= 11 * dt; this.y += this.vy * dt; this.air += dt; if (this.y <= 0) { this.y = 0; this.vy = 0; this.landed = 0; this.air = 0; this.emit('land'); } }

    for (const b of this.balls) {
      const dx = b.x - this.x, dz = b.z - this.z, d = Math.hypot(dx, dz) || 1e-6, gap = R + b.r - d;
      if (gap > 0 && this.y < b.r * 2) { const nx = dx / d, nz = dz / d, kick = 1.2 + this.speed * 1.3; b.vx = nx * kick; b.vz = nz * kick; if (!blocked(b.x + nx * gap, b.z + nz * gap, b.r)) { b.x += nx * gap; b.z += nz * gap; } this.emit('kick'); }
      const s = Math.hypot(b.vx, b.vz); if (s < 0.05) { b.vx = b.vz = 0; continue; }
      const n = Math.max(1, Math.ceil(s * dt / 0.05));
      for (let k = 0; k < n; k++) {
        const nx = b.x + b.vx * dt / n, nz = b.z + b.vz * dt / n;
        if (!blocked(nx, b.z, b.r)) b.x = nx; else b.vx *= -0.6;
        if (!blocked(b.x, nz, b.r)) b.z = nz; else b.vz *= -0.6;
      }
      b.ax = b.vz / s; b.az = -b.vx / s; b.roll = s * dt / b.r;
      const f = Math.max(0, 1 - 1.5 * dt); b.vx *= f; b.vz *= f;
    }
  }
}
