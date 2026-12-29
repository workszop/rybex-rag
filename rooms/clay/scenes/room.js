// "The quality office at Rybex Mirszyce as a clay set, seen from inside: four walls, an open sky with
// clouds on threads, and a round-shouldered robot that walks between five coiled rugs, picking up clay binders."
// The rules are in src/logic.js; this file sculpts the room and poses it. Units are metres, as in the original room.
import { Game, SPOT, STEPS, ROOM, ANCHOR, route } from '../src/logic.js';

export const meta = {
  size: [1280, 720], seconds: 60, fps: 60, loop: false, still: 0,
  light: [0xfff0dc, 2.7, [2.3, 4.4, 2.7], 0xf3f7ff, 0xd9b592, 1.25, 0xdfeaff, 0.8, 1.0],
  set: { backdrop: 0xa9d3de, size: 13, back: 9, shadowSize: 8.6 },
  lens: { blur: 0, vignette: 0.12, grain: 0 }            // sharp from edge to edge, no film grain,
};

const C = {
  cream: 0xf3e6cf, white: 0xf6efe2, blue: 0x2f7db5, deep: 0x23608f, pale: 0xa5d2e0, yellow: 0xf3bd2c, red: 0xd9483a,
  green: 0x3f9d63, oak: 0xd9a566, walnut: 0x9b6440, dark: 0x3a3b42, grey: 0xaab2b6, purple: 0x8566b8, coral: 0xe2765c,
  screen: 0xd8edf2, terra: 0xcf6f45, leaf: 0x5fa24d, paper: 0xfaf4e6, kraft: 0xc79a66, cork: 0xc08d5b,
};
export const TONE = { brief: C.yellow, data: C.blue, method: C.green, experiment: C.red, results: C.purple };
// The binders on the free shelf of the cabinet.
const BINDERS = [['01', C.green], ['02', C.coral], ['04', C.blue], ['06', C.red], ['08', C.yellow]];

export function build({ THREE, kit, scene, camera, set, renderer, aspect, headless, meta: m }) {
  const { sd, op, piece, clay } = kit;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  renderer.localClippingEnabled = true;
  const world = new THREE.Group(); scene.add(world);
  set.backdrop.visible = false; scene.background = new THREE.Color(0xa9d3de);   // the sky over the walls
  let seed = 10;

  // ---- Helpers. Every piece is a sculpted shape; these only save typing the bounds.
  const pad = (b, p) => [b[0] - p, b[1] - p, b[2] - p, b[3] + p, b[4] + p, b[5] + p];
  const P = (f, b, c, o = {}) => piece(f, b, c, { seed: ++seed, detail: 34, ...o });
  // A block standing on y = 0, w wide, h high, d deep.
  const slab = (w, h, d, r = Math.min(w, h, d) * 0.32) => sd.box(0, h / 2, 0, w / 2, h / 2, d / 2, Math.min(r, 0.09));
  const block = (w, h, d, c, o = {}) => P(slab(w, h, d, o.r), pad([-w / 2, 0, -d / 2, w / 2, h, d / 2], 0.05), c, { lumps: 0.7, ...o });
  const put = (mesh, x, y, z, ry = 0, to = world) => { mesh.position.set(x, y, z); mesh.rotation.y = ry; to.add(mesh); return mesh; };
  const group = (x, y, z, ry = 0, to = world) => put(new THREE.Group(), x, y, z, ry, to);
  // Many copies of one sculpt in one draw call: list of [x, y, z, ry, scale, colour, rx, rz].
  const many = (mesh, list, to = world) => {
    const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length), o = new THREE.Object3D(), c = new THREE.Color();
    list.forEach(([x, y, z, ry = 0, s = 1, col = 0xffffff, rx = 0, rz = 0], i) => {
      o.position.set(x, y, z); o.rotation.set(rx, ry, rz); Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s); o.updateMatrix();
      im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.set(col));
    });
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false; to.add(im); return im;
  };
  // Drops the triangles that face (nx, ny, nz): undersides and the backs of walls, which nobody inside can see.
  const trim = (mesh, nx, ny, nz) => {
    const g = mesh.geometry, p = g.attributes.position, ix = g.index.array, out = [], a = V(), b = V(), c = V(), n = V(nx, ny, nz);
    for (let i = 0; i < ix.length; i += 3) { a.fromBufferAttribute(p, ix[i]); b.fromBufferAttribute(p, ix[i + 1]); c.fromBufferAttribute(p, ix[i + 2]); b.sub(a); c.sub(a); b.cross(c).normalize(); if (b.dot(n) < 0.6) out.push(ix[i], ix[i + 1], ix[i + 2]); }
    g.setIndex(out); return mesh;
  };
  let rs = 7; const rnd = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
  const vary = (c, k = 0.06) => new THREE.Color(c).multiplyScalar(1 + (rnd() - 0.5) * 2 * k).getHex();
  const word = (s, c, size, x, y, z, ry, to, o = {}) => put(kit.text(s, c, { style: 'slab', size, depth: 0.3, weight: 0.12, dents: 0, lumps: 0.4, ...o }), x, y, z, ry, to);

  // ---- The floor: herringbone planks, cut to the room.
  const planes = [new THREE.Plane(V(1, 0, 0), 4.5), new THREE.Plane(V(-1, 0, 0), 4.5), new THREE.Plane(V(0, 0, 1), 6), new THREE.Plane(V(0, 0, -1), 6)];
  put(new THREE.Mesh(new THREE.PlaneGeometry(9.2, 12.2).rotateX(-Math.PI / 2), clay(0x8a5a38)), 0, -0.07, 0);   // the dark clay in the gaps
  const plank = trim(block(1.26, 0.1, 0.3, 0xffffff, { detail: 20, lumps: 0.8, dents: 1, floor: null, material: { scale: 3, prints: 0.3 } }), 0, -1, 0);
  plank.material.clippingPlanes = planes;
  const planks = [], U = 0.32, n = 4;
  for (let a = -28; a <= 28; a++) for (let b = -28; b <= 28; b++) {
    const k = (((a - b) % 8) + 8) % 8; if (k !== 0 && k !== 7) continue;
    const flat = k === 0, u = (flat ? a + n / 2 : a + 0.5) * U, v = (flat ? b + 0.5 : b + n / 2) * U, c = Math.SQRT1_2;
    const x = (u - v) * c, z = (u + v) * c; if (Math.abs(x) > 5.1 || Math.abs(z) > 6.6) continue;
    planks.push([x, -0.1 + (rnd() - 0.5) * 0.008, z, (flat ? 0 : Math.PI / 2) - Math.PI / 4, 1, vary(rnd() < 0.3 ? 0xd69a58 : 0xe0aa6a, 0.05)]);
  }
  many(plank, planks).castShadow = false;

  // ---- Four walls with panelling, a rail and a skirting board.
  const H = 2.75;
  const wallO = { detail: 11, lumps: 1.1, dents: 7, material: { scale: 2.2, wax: 0.5, prints: 0 } };
  put(block(9.35, H, 0.24, C.blue, wallO), -0.08, 0, -6.12);
  // A side wall with a window hole at `at` along its length.
  const holed = (half, at) => P(op.carve(0.05, sd.box(0, H / 2, 0, 0.12, H / 2, half, 0.07), sd.box(0, 1.72, at, 0.4, 0.64, 0.92, 0.12)), [-0.18, -0.05, -half - 0.1, 0.18, H + 0.08, half + 0.1], C.cream, wallO);
  const WZ = 3.2, RZ = 2.75, FX = 2.75;
  put(trim(holed(6.1, WZ), -1, 0, 0), -4.62, 0, 0);
  // The lamp stands on the right, outside: the two walls on its side let the light through.
  const open = (mesh) => { mesh.castShadow = false; return mesh; };
  open(put(trim(holed(6.1, RZ), 1, 0, 0), 4.62, 0, 0)); open(put(trim(holed(4.68, FX), -1, 0, 0), 0, 0, 6.12, Math.PI / 2));
  const panel = (len, c) => {
    const grooves = []; for (let x = -len / 2 + 0.24; x < len / 2; x += 0.24) grooves.push(sd.capsule([x, 0.05, 0.055], [x, 0.9, 0.055], 0.02));
    return trim(P(op.carve(0.02, sd.box(0, 0.46, 0, len / 2, 0.46, 0.05, 0.03), op.union(...grooves)), pad([-len / 2, 0, -0.05, len / 2, 0.92, 0.05], 0.04), c, { detail: 24, lumps: 0.5, dents: 5 }), 0, 0, -1);
  };
  put(panel(8.95, C.deep), 0, 0, -5.96); put(panel(11.95, C.pale), -4.46, 0, 0, Math.PI / 2);
  open(put(panel(11.95, C.pale), 4.46, 0, 0, -Math.PI / 2)); open(put(panel(2.65, C.pale), -3.15, 0, 5.96, Math.PI)); open(put(panel(4.95, C.pale), 2.0, 0, 5.96, Math.PI));
  const rail = (len, y, r) => P(sd.capsule([-len / 2, 0, 0], [len / 2, 0, 0], r), pad([-len / 2 - r, -r, -r, len / 2 + r, r, r], 0.04), C.white, { detail: 26, lumps: 0.8, floor: null });
  put(rail(8.8, 0, 0.055), 0, 0.95, -5.93); put(rail(11.8, 0, 0.055), -4.43, 0.95, 0, Math.PI / 2);
  put(rail(8.8, 0, 0.07), 0, 0.06, -5.9); put(rail(11.8, 0, 0.07), -4.4, 0.06, 0, Math.PI / 2);
  for (const [y, r, d] of [[0.95, 0.055, 0.07], [0.06, 0.07, 0.1]]) { open(put(rail(11.8, 0, r), 4.5 - d, y, 0, Math.PI / 2)); open(put(rail(2.6, 0, r), -3.15, y, 6 - d)); open(put(rail(4.9, 0, r), 2.0, y, 6 - d)); }
  open(put(rail(12.2, 0, 0.1), 4.62, H, 0, Math.PI / 2)); open(put(rail(9.3, 0, 0.1), 0, H, 6.1));
  put(rail(9.3, 0, 0.1), -0.08, H, -6.1); put(rail(12.2, 0, 0.1), -4.62, H, 0, Math.PI / 2);

  // The windows onto the harbour: a coil frame, a clay sea, a little boat, curtains. Local +x points into the room.
  const boats = [];
  for (const [wx, wz, wr, tone] of [[-4.62, WZ, 0, C.red], [4.62, RZ, Math.PI, C.yellow], [FX, 6.12, Math.PI / 2, C.green]]) {
    const w = group(wx, 1.72, wz, wr);
    const fr = [[0.62, -0.95], [0.66, 0], [0.62, 0.95], [0, 0.98], [-0.62, 0.95], [-0.66, 0], [-0.62, -0.95], [0, -0.98], [0.62, -0.95]].map(([y, z]) => [0.12, y, z]);
    w.add(P(op.union(sd.coil(fr, 0.06), sd.capsule([0.06, -0.6, 0], [0.06, 0.6, 0], 0.035), sd.capsule([0.06, 0.05, -0.9], [0.06, 0.05, 0.9], 0.035)), [-0.02, -0.76, -1.1, 0.22, 0.78, 1.1], C.white, { detail: 40, floor: null }));
    put(block(0.32, 0.09, 2.1, C.white, { floor: null }), 0.2, -0.76, 0, 0, w);
    put(block(0.4, 0.85, 2.6, 0x5b9fbd, { floor: null, detail: 20, lumps: 2 }), -0.75, -1.2, 0, 0, w);
    const boat = group(-0.62, -0.34, 0.3, 0, w); boats.push(boat);
    boat.add(P(op.carve(0.03, sd.ellipsoid(0, 0.1, 0, 0.12, 0.16, 0.34), sd.box(0, 0.28, 0, 0.3, 0.12, 0.6, 0.02)), [-0.16, -0.1, -0.4, 0.16, 0.24, 0.4], tone, { floor: null }));
    put(block(0.13, 0.16, 0.2, C.white, { floor: null }), 0, 0.12, -0.05, 0, boat); put(block(0.05, 0.16, 0.06, C.dark, { floor: null }), 0, 0.26, -0.08, 0, boat);
    const drape = P(op.folds(sd.box(0, 0, 0, 0.05, 0.8, 0.2, 0.05), [0, 0, 1], 0.13, 0.035), [-0.13, -0.88, -0.28, 0.13, 0.88, 0.28], C.yellow, { floor: null });
    put(drape, 0.24, -0.02, -1.14, 0, w); put(drape.clone(), 0.24, -0.02, 1.14, Math.PI, w);
    w.add(P(sd.capsule([0.24, 0.85, -1.4], [0.24, 0.85, 1.4], 0.035), [0.16, 0.77, -1.5, 0.32, 0.93, 1.5], C.walnut, { floor: null }));
    if (wr) w.traverse((o) => { o.castShadow = false; });
  }

  // ---- Rugs. Two woven mats under the desks and the table; a coiled one at each station.
  const mat = (w, d, c, edge, x, z) => {
    const f = sd.box(0, 0.012, 0, w / 2, 0.022, d / 2, 0.02);
    put(P(f, pad([-w / 2, -0.01, -d / 2, w / 2, 0.034, d / 2], 0.04), 0, { detail: 26, lumps: 0.5, material: { prints: 0.2, detail: 1.4 },
      paint: (px, y, pz) => { const e = Math.min(w / 2 - Math.abs(px), d / 2 - Math.abs(pz)); return e < 0.12 ? edge : e < 0.24 ? C.cream : e < 0.32 ? C.yellow : c; } }), x, 0, z);
  };
  mat(3.5, 3.0, 0xefe3cb, C.blue, 0, -1.0); mat(3.1, 2.3, 0xe9dcc3, C.green, 0.9, -4.6);
  const rugs = {};
  for (const k of STEPS) {
    const f = sd.spiral(0, 0.03, 0, 0.04, 0.56, 0.036, -0.004), tone = TONE[k];
    rugs[k] = put(P(op.scale(f, 1, 0.8, 1), [-0.64, -0.02, -0.64, 0.64, 0.09, 0.64], 0, { detail: 52, lumps: 0.35, dents: 0,
      paint: (x, y, z) => { const r = Math.hypot(x, z); return r > 0.5 ? C.cream : r > 0.43 ? C.dark : r > 0.29 ? tone : r > 0.22 ? C.cream : tone; } }), SPOT[k][0], 0.02, SPOT[k][1], seed);
  }

  // ---- Shared furniture, sculpted once.
  const legs = (w, d, h, r = 0.045) => op.union(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => sd.capsule([a * (w / 2 - 0.09), 0, b * (d / 2 - 0.09)], [a * (w / 2 - 0.1), h, b * (d / 2 - 0.1)], r)));
  const deskTop = block(1.2, 0.09, 0.7, C.oak, { floor: null }), deskLegs = P(legs(1.2, 0.7, 0.72), [-0.62, -0.02, -0.38, 0.62, 0.78, 0.38], C.white);
  const monitorBody = P(op.blend(0.04, sd.box(0, 0.36, 0, 0.27, 0.18, 0.035, 0.03), sd.capsule([0, 0.02, -0.02], [0, 0.22, -0.02], 0.035), sd.ellipsoid(0, 0.02, 0, 0.14, 0.025, 0.09)), [-0.33, -0.03, -0.13, 0.33, 0.59, 0.13], C.dark, { floor: null, lumps: 0.5 });
  const lines = (w, ys, ws, r = 0.011) => op.union(...ys.map((y, i) => sd.capsule([-w / 2, y, 0], [-w / 2 + w * ws[i], y, 0], r)));
  const screen = P(sd.box(0, 0.36, 0.036, 0.23, 0.145, 0.012, 0.012), [-0.27, 0.18, 0, 0.27, 0.54, 0.075], C.screen, { floor: null, lumps: 0.3, dents: 0, detail: 46 });
  const text1 = P(lines(0.34, [0.44, 0.39, 0.34, 0.28], [0.5, 1, 0.8, 0.9]), [-0.2, 0.25, -0.03, 0.2, 0.47, 0.03], C.blue, { floor: null, lumps: 0.2, dents: 0, detail: 100 }); text1.position.z = 0.05;
  const monitor = new THREE.Group(); monitor.add(monitorBody, screen, text1);
  const keys = P(op.carve(0.01, sd.box(0, 0.02, 0, 0.19, 0.022, 0.075, 0.018), op.union(...[-0.12, -0.06, 0, 0.06, 0.12].map((x) => sd.capsule([x, 0.045, -0.05], [x, 0.045, 0.05], 0.008)), sd.capsule([-0.16, 0.045, 0], [0.16, 0.045, 0], 0.008))), [-0.23, -0.02, -0.11, 0.23, 0.07, 0.11], C.white, { floor: null, lumps: 0.3, dents: 0, detail: 70 });
  const chairOf = (c) => {
    const g = new THREE.Group();
    g.add(P(op.union(op.blend(0.05, sd.box(0, 0.46, 0, 0.24, 0.06, 0.23, 0.055)), sd.box(0, 0.8, -0.23, 0.22, 0.25, 0.055, 0.05)), [-0.31, 0.36, -0.36, 0.31, 1.12, 0.3], c, { floor: null, dents: 3 }));
    g.add(P(op.blend(0.03, sd.capsule([0, 0.06, 0], [0, 0.42, 0], 0.04), sd.capsule([0, 0.45, -0.2], [0, 0.65, -0.26], 0.035), ...[0, 1, 2, 3, 4].map((i) => sd.capsule([0, 0.08, 0], [Math.cos(i * 1.257) * 0.23, 0.04, Math.sin(i * 1.257) * 0.23], 0.035, 0.04))), [-0.32, -0.03, -0.36, 0.32, 0.7, 0.32], C.grey));
    return g;
  };
  const chairs = { blue: chairOf(C.blue), yellow: chairOf(C.yellow), coral: chairOf(C.coral) };
  const mugShape = op.blend(0.015, op.carve(0.012, sd.cylinder(0, 0.055, 0, 0.05, 0.055, 0.015), sd.cylinder(0, 0.1, 0, 0.034, 0.05, 0.01)), sd.coil([[0.045, 0.085, 0], [0.085, 0.08, 0], [0.085, 0.035, 0], [0.045, 0.03, 0]], 0.012));
  const mug = P(mugShape, [-0.07, -0.02, -0.07, 0.12, 0.13, 0.07], 0xffffff, { detail: 90, lumps: 0.3, dents: 0, floor: null });
  const sheet = P(sd.box(0, 0.008, 0, 0.11, 0.009, 0.15, 0.008), [-0.15, -0.02, -0.19, 0.15, 0.04, 0.19], C.paper, { detail: 70, lumps: 0.3, dents: 0, floor: null });
  const scrawl = P(op.union(...[-0.09, -0.05, -0.01, 0.03, 0.07].map((z, i) => sd.capsule([-0.08, 0, z], [i % 2 ? 0.08 : 0.04, 0, z], 0.007))), [-0.1, -0.02, -0.11, 0.1, 0.02, 0.09], C.deep, { detail: 130, lumps: 0.2, dents: 0, floor: null });
  const page = () => { const g = new THREE.Group(), s = scrawl.clone(); s.position.y = 0.018; g.add(sheet.clone(), s); return g; };
  const T = 0.79;                                         // table height

  // ---- The desk pod: four desks round a green divider.
  const mugs = [];
  [[-0.61, 0.38, 0], [0.61, 0.38, 0], [-0.61, -0.38, Math.PI], [0.61, -0.38, Math.PI]].forEach(([x, z, r], i) => {
    const g = group(x, 0, -1 + z, r);
    put(deskTop.clone(), 0, 0.7, 0, 0, g); g.add(deskLegs.clone());
    put(monitor.clone(), 0.02, T, -0.14, (i % 2 ? -1 : 1) * 0.08, g); put(keys.clone(), 0, T, 0.18, 0.05, g); put(page(), -0.42, T, 0.1, 0.2 - i * 0.12, g);
    put(chairs[i % 2 ? 'yellow' : 'blue'].clone(), 0.06, 0, 0.66, Math.PI + (i % 2 ? 0.45 : -0.35), g);
    mugs.push([x + (r ? -0.45 : 0.45), T, -1 + z + (r ? 0.05 : -0.05), i, 1, [C.yellow, C.red, C.white, C.blue][i]]);
  });
  put(block(2.45, 0.42, 0.08, C.green, { floor: null, dents: 4 }), 0, 0.8, -1); put(block(2.5, 0.06, 0.11, C.oak, { floor: null }), 0, 1.2, -1);

  // ---- Station 2: the procedures cabinet, facing the room.
  const cab = group(-4.13, 0, -1.2, Math.PI / 2);
  {
    const f = op.carve(0.02, sd.box(0, 1.1, 0, 1.12, 1.1, 0.25, 0.05), op.union(...[0, 1, 2, 3].flatMap((r) => [-1, 1].map((s) => sd.box(s * 0.53, 0.36 + r * 0.5, 0.12, 0.48, 0.21, 0.28, 0.03)))));
    cab.add(P(f, [-1.2, -0.05, -0.32, 1.2, 2.28, 0.32], C.oak, { detail: 28, lumps: 0.6 }));
    // One binder shape stands in every colour. A row leaves its end free for the ones the player brings.
    const b = P(op.carve(0.012, sd.box(0, 0.17, 0, 0.055, 0.17, 0.15, 0.025), sd.sphere(0, 0.09, 0.155, 0.026)), [-0.08, -0.02, -0.18, 0.08, 0.37, 0.2], 0xffffff, { detail: 44, lumps: 0.5, dents: 1, floor: null });
    const tag = P(sd.box(0, 0.22, 0.152, 0.032, 0.06, 0.01, 0.008), [-0.05, 0.14, 0.12, 0.05, 0.3, 0.18], C.paper, { detail: 70, lumps: 0.2, dents: 0, floor: null });
    const list = [], tones = [C.green, C.blue, C.red, C.yellow, C.purple, C.coral, C.deep];
    for (let r = 0; r < 4; r++) for (const s of [-1, 1]) {
      if (r === 2 && s === 1) continue;                   // the free shelf
      const count = [6, 7, 5, 6][r] - (s > 0 ? 1 : 0), run = tones[(r * 2 + (s > 0)) % 7];
      for (let i = 0; i < count; i++) { const last = i === count - 1; list.push([s * 0.53 - 0.4 + i * 0.122 + (last ? 0.04 : 0), 0.15 + r * 0.5, 0.05 + rnd() * 0.02, 0, 1, vary(i % 3 === 2 ? tones[(r + i) % 7] : run), 0, last ? 0.16 : (rnd() - 0.5) * 0.04]); }
    }
    many(b, list, cab); many(tag, list.map((q) => [...q.slice(0, 5), 0xffffff, 0, q[7]]), cab);
    put(plant(0.42, 5), 0.6, 2.2, 0, 0, cab); put(block(0.5, 0.26, 0.36, C.kraft, { floor: null }), -0.55, 2.19, 0, 0.1, cab);
  }

  // ---- Station 1: the manager's desk with the memo under a green lamp.
  const mgr = group(3.1, 0, -2.5);
  put(block(1.95, 0.1, 0.95, C.walnut, { floor: null }), 0, 0.7, 0, 0, mgr);
  mgr.add(P(op.carve(0.02, op.union(sd.box(0.62, 0.35, 0, 0.27, 0.35, 0.38, 0.05), sd.box(-0.85, 0.35, 0, 0.06, 0.35, 0.38, 0.05), sd.box(-0.1, 0.45, -0.34, 0.75, 0.25, 0.04, 0.03)), op.union(sd.capsule([0.4, 0.25, 0.39], [0.84, 0.25, 0.39], 0.018), sd.capsule([0.4, 0.47, 0.39], [0.84, 0.47, 0.39], 0.018))), [-0.97, -0.04, -0.45, 0.96, 0.76, 0.47], C.walnut));
  many(P(sd.sphere(0, 0, 0, 0.035), pad([-0.035, -0.035, -0.035, 0.035, 0.035, 0.035], 0.02), C.yellow, { detail: 100, dents: 0, floor: null }), [0.14, 0.36, 0.58].map((y) => [0.62, y, 0.4]), mgr);
  put(monitor.clone(), -0.56, 0.8, -0.14, 0.3, mgr).scale.setScalar(1.12); put(keys.clone(), -0.48, 0.8, 0.2, 0.25, mgr);
  put(block(0.42, 0.035, 0.54, 0xa8713f, { floor: null, detail: 50 }), 0.12, 0.8, 0.12, -0.1, mgr);
  const memo = group(0.12, 0.835, 0.14, -0.1, mgr); { const p = page(); p.scale.set(1.55, 1.2, 1.4); memo.add(p); put(block(0.16, 0.04, 0.06, C.grey, { floor: null, detail: 70 }), 0, 0, -0.22, 0, memo); }
  put(P(op.union(sd.cylinder(0, 0.03, 0, 0.11, 0.03, 0.02), sd.coil([[0, 0.04, 0], [0, 0.28, -0.03], [0, 0.4, 0.06]], 0.022)), [-0.15, -0.02, -0.15, 0.15, 0.45, 0.15], C.yellow, { detail: 60, floor: null }), 0.48, 0.8, -0.28, 0, mgr);
  put(P(op.carve(0.02, sd.box(0, 0, 0, 0.2, 0.07, 0.1, 0.07), sd.box(0, -0.07, 0, 0.16, 0.06, 0.07, 0.03)), [-0.25, -0.12, -0.15, 0.25, 0.12, 0.15], C.green, { detail: 56, floor: null }), 0.48, 1.2, -0.2, 0, mgr);
  put(P(sd.capsule([-0.1, 0, 0], [0.1, 0, 0], 0.03), pad([-0.13, -0.03, -0.03, 0.13, 0.03, 0.03], 0.02), 0xfff0b8, { detail: 80, floor: null, dents: 0, material: { wax: 1 } }), 0.48, 1.165, -0.2, 0, mgr).material.emissive.set(0xffd98a);
  mugs.push([2.85, 0.8, -2.75, 0.4, 1.1, C.white]);
  put(block(0.26, 0.05, 0.34, C.red, { floor: null }), 3.85, 0.8, -2.3, 0.3); put(block(0.25, 0.045, 0.33, C.yellow, { floor: null }), 3.84, 0.845, -2.3, 0.1);
  put(chairs.coral.clone(), 2.75, 0, -3.22, 0.1);
  // The coffee bar behind the desk.
  put(block(1.5, 0.72, 0.46, C.white, { dents: 4 }), 2.5, 0, -4.02); put(block(1.56, 0.07, 0.52, C.oak, { floor: null }), 2.5, 0.72, -4.02);
  put(P(op.carve(0.03, sd.box(0, 0.19, 0, 0.19, 0.19, 0.15, 0.06), sd.box(0, 0.14, 0.14, 0.12, 0.09, 0.1, 0.03)), [-0.25, -0.03, -0.2, 0.25, 0.43, 0.2], C.red, { detail: 50, floor: null }), 2.15, 0.79, -4.05, 0.15);
  mugs.push([2.17, 0.84, -3.95, 0, 0.8, C.white], [2.62, 0.79, -3.95, 1, 1, C.blue], [2.8, 0.79, -4.05, 2, 1, C.yellow]);
  put(P(op.union(sd.cylinder(0, 0.1, 0, 0.07, 0.1, 0.03), sd.sphere(0, 0.23, 0, 0.03)), [-0.11, -0.02, -0.11, 0.11, 0.28, 0.11], C.walnut, { detail: 60, floor: null }), 3.05, 0.79, -4.05);

  // ---- Station 3: the whiteboard with the pipeline drawn in coils.
  const wb = group(-2.4, 1.55, -5.95);
  wb.add(P(sd.box(0, 0, 0, 0.95, 0.55, 0.05, 0.04), [-1.05, -0.65, -0.1, 1.05, 0.65, 0.1], C.grey, { floor: null }));
  put(P(sd.box(0, 0, 0, 0.87, 0.47, 0.03, 0.02), [-0.95, -0.55, -0.07, 0.95, 0.55, 0.07], C.white, { floor: null, lumps: 0.4, dents: 1 }), 0, 0, 0.045, 0, wb);
  const ring = (w, h) => [[-w, -h, 0], [w, -h, 0], [w, h, 0], [-w, h, 0], [-w, -h, 0]];
  const draw = (f, b, c, x, y) => put(P(f, b, c, { detail: 80, lumps: 0.25, dents: 0, floor: null }), x, y, 0.085, 0, wb);
  for (const [x, c] of [[-0.56, C.blue], [0, C.green], [0.56, C.red]]) draw(op.union(sd.coil(ring(0.17, 0.11), 0.016), lines(0.2, [0.035, -0.03], [1, 0.6], 0.012)), [-0.22, -0.16, -0.04, 0.22, 0.16, 0.04], c, x, 0.17);
  for (const x of [-0.28, 0.28]) draw(op.union(sd.capsule([-0.07, 0, 0], [0.06, 0, 0], 0.013), sd.capsule([0.07, 0, 0], [0.02, 0.05, 0], 0.013), sd.capsule([0.07, 0, 0], [0.02, -0.05, 0], 0.013)), [-0.1, -0.08, -0.03, 0.1, 0.08, 0.03], C.dark, x, 0.17);
  // How the text is cut, shown under the pipeline: one loaf, four slices or many crumbs.
  const cutView = { doc: [[0, 1.2]], para: [-0.45, -0.15, 0.15, 0.45].map((x) => [x, 0.24]), sentence: Array.from({ length: 10 }, (_, i) => [-0.54 + i * 0.12, 0.08]) };
  const cutG = {}; for (const k in cutView) { cutG[k] = group(0, -0.2, 0.1, 0, wb); cutG[k].visible = false; const one = block(cutView[k][0][1], 0.2, 0.07, C.yellow, { floor: null, detail: 50 }); cutView[k].forEach(([x]) => put(one.clone(), x, -0.1, 0, 0, cutG[k])); }
  put(block(1.3, 0.05, 0.1, C.grey, { floor: null }), 0, -0.62, 0.1, 0, wb);
  many(P(sd.capsule([-0.06, 0, 0], [0.06, 0, 0], 0.018), [-0.1, -0.04, -0.04, 0.1, 0.04, 0.04], 0xffffff, { detail: 90, floor: null, dents: 0 }), [[-0.3, -0.55, 0.12, 0, 1, C.red], [-0.08, -0.55, 0.12, 0.1, 1, C.blue], [0.15, -0.55, 0.12, -0.1, 1, C.green]], wb);
  // The easel.
  const easel = group(-3.8, 0, -5.4, 0.35);
  easel.add(P(op.union(sd.capsule([-0.36, 0, 0.16], [-0.2, 1.9, -0.1], 0.035), sd.capsule([0.36, 0, 0.16], [0.2, 1.9, -0.1], 0.035), sd.capsule([0, 0, -0.4], [0, 1.8, -0.14], 0.035), sd.capsule([-0.34, 0.85, 0.08], [0.34, 0.85, 0.08], 0.035)), [-0.45, -0.04, -0.48, 0.45, 1.98, 0.24], C.walnut));
  { const s = put(P(sd.box(0, 0, 0, 0.33, 0.44, 0.02, 0.02), [-0.4, -0.5, -0.06, 0.4, 0.5, 0.06], C.paper, { floor: null, dents: 1 }), 0, 1.33, 0.07, 0, easel); s.rotation.x = -0.13; fishy(C.coral, 0.26, 0, 0.1, 0.04, s); fishy(C.blue, 0.2, 0.05, -0.17, 0.04, s); }

  // ---- Station 5: the meeting table and the wall screen.
  put(P(op.union(sd.box(0, 0.74, 0, 1.2, 0.05, 0.5, 0.045), sd.cylinder(-0.6, 0.36, 0, 0.07, 0.36, 0.03), sd.cylinder(0.6, 0.36, 0, 0.07, 0.36, 0.03), sd.cylinder(-0.6, 0.03, 0, 0.26, 0.03, 0.025), sd.cylinder(0.6, 0.03, 0, 0.26, 0.03, 0.025)), [-1.27, -0.03, -0.57, 1.27, 0.86, 0.57], C.walnut), 0.9, 0, -4.6);
  [[-0.5, 0.72, Math.PI], [0.55, 0.7, Math.PI + 0.25], [-0.55, -0.74, 0], [0.5, -0.76, 0.1]].forEach(([x, z, r], i) => put(chairs[i % 2 ? 'yellow' : 'coral'].clone(), 0.9 + x, 0, -4.6 + z, r));
  for (let i = 0; i < 3; i++) put(page(), 0.3 + i * 0.32, T, -4.36 + (i % 2) * 0.04, (1 - i) * 0.12);
  mugs.push([1.75, T, -4.5, 0.6, 1, C.red], [0.02, T, -4.75, 2, 1, C.green]);
  const tv = group(0.9, 1.6, -5.93);
  tv.add(P(sd.box(0, 0, 0, 0.8, 0.48, 0.05, 0.04), [-0.88, -0.56, -0.1, 0.88, 0.56, 0.1], C.dark, { floor: null }));
  put(P(sd.box(0, 0, 0, 0.72, 0.4, 0.025, 0.02), [-0.79, -0.47, -0.06, 0.79, 0.47, 0.06], C.screen, { floor: null, lumps: 0.4, dents: 1 }), 0, 0, 0.045, 0, tv);
  put(P(sd.box(0, 0, 0, 0.68, 0.065, 0.015, 0.012), [-0.73, -0.1, -0.04, 0.73, 0.1, 0.04], C.blue, { floor: null, lumps: 0.3, dents: 0 }), 0, 0.3, 0.075, 0, tv);
  // Three lamps on the screen, one per question: grey until asked, then green or red.
  const lampOf = (c) => P(sd.ellipsoid(0, 0, 0, 0.13, 0.13, 0.05), [-0.18, -0.18, -0.09, 0.18, 0.18, 0.09], c, { floor: null, detail: 60 });
  const lamps = { off: lampOf(0xb9c4c6), ok: lampOf(C.green), bad: lampOf(C.red) };
  const tick = P(op.union(sd.capsule([-0.06, 0, 0], [-0.015, -0.05, 0], 0.018), sd.capsule([-0.015, -0.05, 0], [0.07, 0.06, 0], 0.018)), [-0.1, -0.09, -0.04, 0.11, 0.1, 0.04], C.white, { detail: 90, lumps: 0.2, dents: 0, floor: null });
  const cross = P(op.union(sd.capsule([-0.05, -0.05, 0], [0.05, 0.05, 0], 0.018), sd.capsule([-0.05, 0.05, 0], [0.05, -0.05, 0], 0.018)), [-0.09, -0.09, -0.04, 0.09, 0.09, 0.04], C.white, { detail: 90, lumps: 0.2, dents: 0, floor: null });
  const board = [-0.42, 0, 0.42].map((x) => { const g = group(x, -0.05, 0.09, 0, tv), o = {}; for (const k in lamps) { o[k] = new THREE.Group(); o[k].add(lamps[k].clone()); if (k !== 'off') { const s = (k === 'ok' ? tick : cross).clone(); s.position.z = 0.055; o[k].add(s); } g.add(o[k]); } return o; });
  put(block(1.75, 0.5, 0.36, C.white, { dents: 3 }), 0.9, 0, -5.75);
  // The cups come out when all three answers are right.
  const cupShape = op.union(sd.cylinder(0, 0.04, 0, 0.085, 0.04, 0.02), sd.capsule([0, 0.06, 0], [0, 0.17, 0], 0.025), op.carve(0.015, sd.ellipsoid(0, 0.29, 0, 0.12, 0.15, 0.12), sd.cylinder(0, 0.42, 0, 0.075, 0.11, 0.02)), ...[-1, 1].map((s) => sd.coil([[s * 0.1, 0.35, 0], [s * 0.18, 0.34, 0], [s * 0.17, 0.25, 0], [s * 0.1, 0.22, 0]], 0.02)));
  const cups = [[-0.45, 0xc9ccc8, 0.9], [0, 0xf0b52a, 1.2], [0.45, 0xc07a45, 0.8]].map(([x, c, s]) => { const g = group(0.9 + x, T, -4.72); g.add(P(cupShape, [-0.24, -0.02, -0.17, 0.24, 0.42, 0.17], c, { detail: 100, lumps: 0.4, floor: null, material: { shine: 0.9 } })); g.userData.s = s; g.visible = false; return g; });

  // ---- Station 4: the knowledge terminal, an arcade cabinet.
  const kiosk = group(1.15, 0, 2.0, 0.22);
  {
    // The side silhouette of the original, built from slabs melted together, with yellow edges.
    const side = (w, k) => op.union(sd.box(0, 0.48, -0.02, w, 0.48, 0.3, k), sd.box(0, 1.45, -0.17, w, 0.62, 0.15, k), op.move(op.rotateX(sd.box(0, 0, 0, w, 0.11, 0.3, k), 0.18), 0, 1.0, 0.1), sd.box(0, 1.98, -0.05, w, 0.16, 0.28, k));
    const cheek = P(side(0.05, 0.045), [-0.1, -0.03, -0.4, 0.1, 2.2, 0.45], C.red, { dents: 3 });
    put(cheek, -0.36, 0, 0, 0, kiosk); put(cheek.clone(), 0.36, 0, 0, 0, kiosk);
    kiosk.add(P(op.union(sd.box(0, 0.44, -0.04, 0.34, 0.44, 0.26, 0.04), sd.box(0, 1.4, -0.2, 0.34, 0.6, 0.1, 0.04)), [-0.38, -0.03, -0.36, 0.38, 2.05, 0.28], 0x4a4c56));
    { const d = put(P(sd.box(0, 0, 0, 0.33, 0.05, 0.26, 0.04), [-0.38, -0.1, -0.31, 0.38, 0.1, 0.31], C.dark, { floor: null }), 0, 1.0, 0.1, 0, kiosk); d.rotation.x = 0.18;
      put(P(op.union(sd.capsule([0, 0, 0], [0.02, 0.12, 0.01], 0.018), sd.sphere(0.02, 0.15, 0.01, 0.045)), [-0.06, -0.03, -0.06, 0.09, 0.22, 0.08], C.red, { detail: 80, floor: null, dents: 0 }), -0.18, 0.04, 0.02, 0, d).name = 'stick';
      many(P(sd.ellipsoid(0, 0, 0, 0.042, 0.03, 0.042), pad([-0.042, -0.03, -0.042, 0.042, 0.03, 0.042], 0.02), 0xffffff, { detail: 90, floor: null, dents: 0, material: { shine: 0.8 } }), [[0.02, 0.055, 0.04, 0, 1, C.yellow], [0.13, 0.055, 0, 0, 1, C.green], [0.23, 0.055, 0.05, 0, 1, C.blue]], d); }
    const scr = group(0, 1.42, -0.06, 0, kiosk); scr.rotation.x = -0.12;
    scr.add(P(sd.box(0, 0, 0, 0.3, 0.27, 0.03, 0.03), [-0.36, -0.33, -0.07, 0.36, 0.33, 0.07], C.screen, { floor: null, lumps: 0.4 }));
    put(P(sd.coil(ring(0.2, 0.045), 0.014), [-0.25, -0.1, -0.04, 0.25, 0.1, 0.04], C.blue, { detail: 90, lumps: 0.2, dents: 0, floor: null }), 0, 0.14, 0.04, 0, scr);
    put(P(lines(0.4, [0.03, -0.05, -0.13], [1, 0.8, 0.55], 0.015), [-0.24, -0.18, -0.04, 0.24, 0.08, 0.04], C.grey, { detail: 80, lumps: 0.2, dents: 0, floor: null }), 0, 0, 0.04, 0, scr);
    put(P(sd.box(0, 0, 0, 0.33, 0.13, 0.04, 0.035), [-0.39, -0.19, -0.09, 0.39, 0.19, 0.09], C.yellow, { floor: null }), 0, 1.98, 0.22, 0, kiosk);
    word('TERMINAL', C.dark, 0.085, 0, 1.94, 0.265, 0, kiosk, { detail: 120, spacing: 0.08 });
    put(P(op.union(...[0, 1].map((i) => sd.box(-0.07 + i * 0.14, 0, 0, 0.03, 0.06, 0.02, 0.01))), [-0.14, -0.1, -0.05, 0.14, 0.1, 0.05], C.dark, { floor: null, dents: 0, detail: 70 }), 0, 0.3, 0.235, 0, kiosk);
    fishy(C.pale, 0.42, 0, 0.62, 0.24, kiosk);
  }

  // ---- The rest of the office.
  function fishy(c, size, x, y, z, to, ry = 0) {        // a flat clay fish, facing right, with a bead eye
    const g = group(x, y, z, ry, to);
    g.add(P(op.blend(0.05, sd.ellipsoid(0, 0, 0, 0.32, 0.17, 0.07), op.move(op.rotateZ(sd.box(0, 0, 0, 0.09, 0.09, 0.03, 0.03), Math.PI / 4), -0.38, 0, 0)), [-0.56, -0.22, -0.11, 0.38, 0.22, 0.11], c, { floor: null, detail: 46, dents: 1 }));
    const e = kit.eye(0.045); e.position.set(0.19, 0.04, 0.055); g.add(e); g.scale.setScalar(size); return g;
  }
  function plant(h, k = 0) {
    const g = new THREE.Group();
    g.add(P(op.carve(0.02, sd.cone(0, 0, 0, 0.13, 0.19, 0.3, 0.04), sd.cylinder(0, 0.32, 0, 0.13, 0.05, 0.02)), [-0.25, -0.03, -0.25, 0.25, 0.36, 0.25], k % 2 ? C.yellow : C.terra));
    g.add(P(sd.cylinder(0, 0.25, 0, 0.14, 0.02, 0.01), [-0.18, 0.2, -0.18, 0.18, 0.3, 0.18], 0x6a4630, { floor: null, detail: 44 }));
    plant.leaf ??= P(op.carve(0.015, sd.ellipsoid(0, 0.24, 0, 0.1, 0.26, 0.03), sd.capsule([0, 0.02, 0.035], [0, 0.44, 0.035], 0.012)), [-0.14, -0.06, -0.08, 0.14, 0.55, 0.08], 0xffffff, { detail: 46, floor: null, dents: 1 });
    const L = []; for (let i = 0; i < 11; i++) { const a = i * 2.4, t = i / 11; L.push([Math.sin(a) * 0.05, 0.22 + t * h * 0.45, Math.cos(a) * 0.05, a, h * (1.5 - t * 0.5), vary(C.leaf, 0.14), 1.05 - t * 0.85, 0]); }
    // Lean each leaf outward: tilt first, then turn.
    const im = many(plant.leaf, L, g), o = new THREE.Object3D(); o.rotation.order = 'YXZ';
    L.forEach(([x, y, z, ry, s, , rx], i) => { o.position.set(x, y, z); o.rotation.set(rx, ry, 0); o.scale.setScalar(s); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    return g;
  }
  put(plant(1.0), -4.12, 0, 1.45); put(plant(0.95, 1), -4.15, 0, 5.4); put(plant(0.75), 4.0, 0, -3.55);
  // Printer on its cabinet.
  put(block(0.62, 0.68, 0.8, C.oak, { dents: 3 }), -4.1, 0, 2.48); put(P(op.carve(0.02, sd.box(0, 0.16, 0, 0.27, 0.16, 0.33, 0.06), sd.box(0.24, 0.13, 0, 0.12, 0.04, 0.24, 0.02)), [-0.33, -0.03, -0.4, 0.33, 0.38, 0.4], C.white, { floor: null }), -4.1, 0.68, 2.48);
  put(page(), -3.82, 0.79, 2.48, Math.PI / 2); put(P(sd.sphere(0, 0, 0, 0.03), pad([-0.03, -0.03, -0.03, 0.03, 0.03, 0.03], 0.02), C.green, { detail: 90, floor: null, dents: 0 }), -3.86, 0.99, 2.72);
  // Water cooler.
  put(P(op.carve(0.02, sd.box(0, 0.48, 0, 0.18, 0.48, 0.18, 0.05), sd.box(0.18, 0.68, 0, 0.06, 0.13, 0.12, 0.02)), [-0.24, -0.03, -0.24, 0.24, 1.02, 0.24], C.white), -4.2, 0, 4.6);
  put(P(op.blend(0.05, sd.cylinder(0, 0.22, 0, 0.16, 0.18, 0.06), sd.cylinder(0, 0.02, 0, 0.07, 0.05, 0.02)), [-0.21, -0.06, -0.21, 0.21, 0.46, 0.21], 0x7cc0dc, { floor: null, material: { shine: 0.9 } }), -4.2, 0.97, 4.6);
  many(P(sd.sphere(0, 0, 0, 0.032), pad([-0.032, -0.032, -0.032, 0.032, 0.032, 0.032], 0.02), 0xffffff, { detail: 90, floor: null, dents: 0 }), [[-4.03, 0.74, 4.55, 0, 1, C.red], [-4.03, 0.74, 4.66, 0, 1, C.blue]]);
  // Aquarium: a frame of coils, blue water behind, fish that swim in front of it.
  const aq = group(3.98, 0, 0.45, -Math.PI / 2);
  put(block(1.6, 0.6, 0.62, C.walnut, { dents: 4 }), 0, 0, 0, 0, aq);
  put(block(1.4, 0.1, 0.5, 0xe5c98f, { floor: null, lumps: 2 }), 0, 0.6, 0, 0, aq); put(block(1.4, 0.55, 0.1, 0x6fc3cf, { floor: null, lumps: 1.4 }), 0, 0.62, -0.18, 0, aq);
  aq.add(P(op.union(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => sd.capsule([a * 0.72, 0.62, b * 0.26], [a * 0.72, 1.18, b * 0.26], 0.03)), ...[-1, 1].flatMap((b) => [sd.capsule([-0.72, 1.18, b * 0.26], [0.72, 1.18, b * 0.26], 0.035), sd.capsule([b * 0.72, 1.18, -0.26], [b * 0.72, 1.18, 0.26], 0.035)])), [-0.8, 0.56, -0.34, 0.8, 1.26, 0.34], C.white, { floor: null }));
  many(P(sd.coil([[0, 0, 0], [0.03, 0.13, 0], [-0.03, 0.27, 0], [0.02, 0.4, 0]], 0.03, 0.012), [-0.1, -0.05, -0.06, 0.1, 0.45, 0.06], 0xffffff, { detail: 60, floor: null, dents: 0 }), [[-0.55, 0.66, 0.02, 0, 1, C.leaf], [-0.45, 0.66, 0.1, 1, 0.75, C.green], [0.5, 0.66, 0, 2, 1.05, C.leaf], [0.6, 0.66, 0.1, 0, 0.7, C.green], [0.1, 0.66, -0.05, 1, 0.8, C.leaf]], aq);
  const fish = [[C.coral, 0.36, 0.86, 0.12, 1.1, 0], [C.yellow, 0.3, 1.02, 0.04, 0.8, 2], [C.purple, 0.27, 0.78, 0.17, 1.4, 4]].map(([c, s, y, z, sp, ph]) => ({ g: fishy(c, s, 0, y, z, aq), s, y, sp, ph }));
  // Cartons of the returned batch, and a pyramid of tins.
  many(block(1.3, 0.05, 0.14, C.oak, { floor: 0 }), [0, 1, 2, 3, 4].map((i) => [3.4, 0.06, 4.36 + i * 0.2, 0]));
  many(block(0.55, 0.36, 0.42, 0xffffff, { floor: null, dents: 2 }), [[3.08, 0.11, 4.52, 0.05, 1, C.kraft], [3.7, 0.11, 4.55, -0.06, 1, vary(C.kraft)], [3.1, 0.11, 5.0, -0.04, 1, vary(C.kraft)], [3.36, 0.47, 4.6, 0.2, 1, vary(C.kraft)]]);
  { const tin = [[C.blue, 0, 0.13], [C.yellow, 0.045, 0.06]], at = [[3.55, 0], [3.76, 0], [3.97, 0], [3.655, 1], [3.865, 1], [3.76, 2]];
    for (const [c, y, h] of tin) many(P(sd.cylinder(0, h / 2, 0, c === C.blue ? 0.095 : 0.102, h / 2, 0.02), [-0.13, -0.03, -0.13, 0.13, h + 0.03, 0.13], c, { detail: 60, floor: null, dents: 0, lumps: 0.3 }), at.map(([x, l]) => [x, 0.11 + l * 0.14 + y, 5.05])); }
  // Bench by the open edge, a coat stand with a yellow raincoat, a bin with paper balls.
  put(block(1.5, 0.12, 0.5, C.blue, { floor: null, dents: 5 }), 0.35, 0.34, 5.45); put(P(legs(1.4, 0.46, 0.36), [-0.7, -0.02, -0.25, 0.7, 0.42, 0.25], C.oak), 0.35, 0, 5.45);
  { const c = block(0.36, 0.3, 0.14, 0xffffff, { floor: null, r: 0.06 }); many(c, [[0.0, 0.45, 5.58, 0.2, 1, C.yellow, -0.3], [0.75, 0.45, 5.58, -0.15, 1, C.coral, -0.3]]); }
  put(P(op.blend(0.03, sd.capsule([0, 0.05, 0], [0, 1.65, 0], 0.04), sd.cylinder(0, 0.03, 0, 0.22, 0.03, 0.02), ...[0, 2.1, 4.2].map((a) => sd.capsule([0, 1.5, 0], [Math.cos(a) * 0.2, 1.68, Math.sin(a) * 0.2], 0.03))), [-0.28, -0.03, -0.28, 0.28, 1.78, 0.28], C.walnut), -1.9, 0, 5.6);
  put(P(op.folds(op.blend(0.08, sd.cone(0, 0.72, 0, 0.23, 0.1, 0.75, 0.06), sd.capsule([-0.13, 1.4, 0], [-0.27, 0.92, 0], 0.07), sd.capsule([0.13, 1.4, 0], [0.27, 0.92, 0], 0.07)), [1, 0, 0], 0.14, 0.02), [-0.42, 0.62, -0.32, 0.42, 1.58, 0.32], C.yellow, { floor: null }), -1.86, 0, 5.62, 0.5);
  put(P(op.carve(0.02, sd.cone(0, 0, 0, 0.13, 0.17, 0.36, 0.03), sd.cylinder(0, 0.36, 0, 0.12, 0.12, 0.02)), [-0.22, -0.03, -0.22, 0.22, 0.42, 0.22], C.dark), -1.48, 0, 0.5);
  many(P(op.noise(sd.sphere(0, 0, 0, 0.07), 22, 0.022), pad([-0.07, -0.07, -0.07, 0.07, 0.07, 0.07], 0.05), C.paper, { detail: 70, floor: null, dents: 4 }), [[-1.5, 0.3, 0.52], [-1.44, 0.34, 0.47, 2], [-1.68, 0.07, 0.72, 1], [-1.3, 0.06, 0.78, 3, 0.8]]);
  // On the walls: the poster, life ring, cork board, clock, pop-art fish, bunting.
  { const p = group(-4.46, 1.75, -3.6, Math.PI / 2); p.add(P(sd.box(0, 0, 0, 0.5, 0.64, 0.05, 0.04), [-0.58, -0.72, -0.1, 0.58, 0.72, 0.1], C.walnut, { floor: null })); put(P(sd.box(0, 0, 0, 0.43, 0.57, 0.025, 0.02), [-0.5, -0.64, -0.06, 0.5, 0.64, 0.06], C.deep, { floor: null }), 0, 0, 0.045, 0, p);
    put(P(sd.ellipsoid(0, 0, 0, 0.36, 0.17, 0.05), [-0.42, -0.22, -0.09, 0.42, 0.22, 0.09], C.yellow, { floor: null }), 0, 0.28, 0.075, 0, p); word('RYBEX', C.dark, 0.112, 0, 0.225, 0.135, 0, p, { detail: 90, spacing: 0.1 }); fishy(C.pale, 0.72, 0.06, -0.2, 0.09, p); }
  { const r = group(-4.4, 1.85, 5.15, Math.PI / 2); const f = op.rotateX(sd.torus(0, 0, 0, 0.27, 0.085), Math.PI / 2); r.add(P(f, [-0.42, -0.42, -0.14, 0.42, 0.42, 0.14], 0, { detail: 44, floor: null, paint: (x, y) => { const a = (Math.atan2(y, x) / Math.PI * 4 + 8.5) % 2; return a < 1 ? C.red : C.white; } })); }
  { const k = group(-4.44, 1.7, 0.95, Math.PI / 2); k.add(P(sd.box(0, 0, 0, 0.62, 0.42, 0.045, 0.04), [-0.7, -0.5, -0.09, 0.7, 0.5, 0.09], C.walnut, { floor: null })); put(P(sd.box(0, 0, 0, 0.55, 0.35, 0.02, 0.02), [-0.61, -0.41, -0.05, 0.61, 0.41, 0.05], C.cork, { floor: null, material: { detail: 2 } }), 0, 0, 0.04, 0, k);
    many(block(0.22, 0.24, 0.025, 0xffffff, { floor: null, detail: 60, dents: 0 }), [[-0.36, -0.02, 0.07, 0, 1, C.paper, 0, 0.08], [-0.08, -0.16, 0.07, 0, 0.85, C.yellow, 0, -0.1], [0.2, 0.0, 0.07, 0, 0.9, 0xf2a3a0, 0, 0.05], [0.38, -0.24, 0.07, 0, 0.8, C.pale, 0, -0.06]], k);
    many(P(sd.sphere(0, 0, 0, 0.025), pad([-0.025, -0.025, -0.025, 0.025, 0.025, 0.025], 0.02), C.red, { detail: 110, floor: null, dents: 0 }), [[-0.37, 0.18, 0.1], [-0.07, 0.01, 0.1], [0.19, 0.18, 0.1], [0.39, -0.08, 0.1]], k); }
  const clock = group(-0.6, 2.15, -5.95);
  { const f = op.rotateX(sd.cylinder(0, 0, 0, 0.22, 0.04, 0.03), Math.PI / 2); clock.add(P(f, [-0.28, -0.28, -0.08, 0.28, 0.28, 0.08], C.yellow, { floor: null })); put(P(op.rotateX(sd.cylinder(0, 0, 0, 0.175, 0.02, 0.015), Math.PI / 2), [-0.22, -0.22, -0.05, 0.22, 0.22, 0.05], C.white, { floor: null, dents: 0 }), 0, 0, 0.035, 0, clock); }
  const hand = (l, r, c, z) => put(P(sd.capsule([0, 0, 0], [0, l, 0], r), [-0.05, -0.05, -0.04, 0.05, l + 0.05, 0.04], c, { detail: 100, lumps: 0.2, dents: 0, floor: null }), 0, 0, z, 0, clock);
  const hour = hand(0.09, 0.016, C.dark, 0.07), minute = hand(0.14, 0.012, C.red, 0.085);
  hour.rotation.z = -1.1;
  { const a = group(3.1, 1.72, -5.93); [[-0.29, 0.29, C.yellow, C.red], [0.29, 0.29, C.pale, C.yellow], [-0.29, -0.29, C.green, C.blue], [0.29, -0.29, C.coral, C.green]].forEach(([x, y, c, f]) => { put(P(sd.box(0, 0, 0, 0.28, 0.28, 0.04, 0.03), [-0.34, -0.34, -0.08, 0.34, 0.34, 0.08], c, { floor: null }), x, y, 0, 0, a); fishy(f, 0.52, x + 0.02, y, 0.07, a); }); }
  { const pts = [], flags = []; const N = 15; for (let i = 0; i <= N; i++) { const u = i / N, x = -4.2 + u * 6.6; pts.push([x, 2.55 - Math.abs(Math.sin(u * Math.PI * 3)) * 0.17, 0]); if (i && i < N) flags.push([x, pts[i][1], -5.82, 0, 1, [C.red, C.yellow, C.green, C.white, C.coral][i % 5], 0, (rnd() - 0.5) * 0.3]); }
    put(P(sd.coil(pts, 0.018), [-4.3, 2.3, -0.06, 2.5, 2.62, 0.06], C.white, { detail: 50, lumps: 0.2, dents: 0, floor: null }), 0, 0, -5.84);
    many(P(op.intersect(op.move(op.rotateZ(sd.box(0, 0, 0, 0.13, 0.13, 0.018, 0.015), Math.PI / 4), 0, 0, 0), sd.box(0, -0.2, 0, 0.3, 0.2, 0.1, 0.01)), [-0.22, -0.24, -0.05, 0.22, 0.03, 0.05], 0xffffff, { detail: 60, floor: null, dents: 0, lumps: 0.4 }), flags); }
  many(mug, mugs);

  // The front wall: the office door with its sign, and a framed fish over the bench. The right wall: the big sign and a lighthouse.
  {
    const d = group(-1.15, 0, 5.98, Math.PI);
    d.add(P(op.union(sd.box(-0.56, 1.08, 0, 0.07, 1.08, 0.08, 0.05), sd.box(0.56, 1.08, 0, 0.07, 1.08, 0.08, 0.05), sd.box(0, 2.16, 0, 0.63, 0.07, 0.08, 0.05)), [-0.7, -0.03, -0.14, 0.7, 2.3, 0.14], C.white));
    d.add(P(op.carve(0.03, sd.box(0, 1.04, 0, 0.5, 1.04, 0.05, 0.03), op.union(sd.box(0, 0.5, 0.06, 0.34, 0.3, 0.03, 0.03), sd.box(0, 1.5, 0.06, 0.34, 0.38, 0.03, 0.03))), [-0.55, -0.03, -0.1, 0.55, 2.13, 0.1], C.green, { dents: 4 }));
    put(P(sd.box(0, 0, 0, 0.33, 0.37, 0.02, 0.02), [-0.38, -0.42, -0.05, 0.38, 0.42, 0.05], C.screen, { floor: null }), 0, 1.5, 0.03, 0, d);
    put(P(op.blend(0.02, sd.sphere(0, 0, 0, 0.04), sd.capsule([0, 0, 0.04], [-0.12, 0, 0.05], 0.022)), [-0.18, -0.07, -0.07, 0.07, 0.07, 0.1], C.yellow, { detail: 80, floor: null, dents: 0 }), 0.4, 1.0, 0.09, 0, d);
    put(P(sd.box(0, 0, 0, 0.27, 0.1, 0.03, 0.03), [-0.32, -0.15, -0.07, 0.32, 0.15, 0.07], C.green, { floor: null }), 0, 2.42, 0.02, 0, d); word('EXIT', C.white, 0.11, 0, 2.365, 0.06, 0, d, { detail: 100, spacing: 0.1 });
    const f = group(0.6, 1.75, 5.97, Math.PI);
    f.add(P(sd.box(0, 0, 0, 0.55, 0.36, 0.045, 0.04), [-0.63, -0.44, -0.1, 0.63, 0.44, 0.1], C.oak, { floor: null })); put(P(sd.box(0, 0, 0, 0.47, 0.28, 0.02, 0.02), [-0.53, -0.34, -0.06, 0.53, 0.34, 0.06], C.pale, { floor: null }), 0, 0, 0.04, 0, f); fishy(C.coral, 0.75, 0.04, 0, 0.09, f);
    const s = group(4.47, 1.85, -1.0, -Math.PI / 2);
    s.add(P(sd.ellipsoid(0, 0, 0, 0.98, 0.42, 0.07), [-1.06, -0.5, -0.12, 1.06, 0.5, 0.12], C.yellow, { floor: null, dents: 5 })); word('RYBEX', C.dark, 0.29, 0, -0.145, 0.1, 0, s, { spacing: 0.12 });
    const l = group(4.3, 1.45, -4.6, -Math.PI / 2);
    put(block(0.7, 0.06, 0.3, C.oak, { floor: null }), 0, -0.06, 0, 0, l);
    l.add(P(op.union(sd.cone(0, 0, 0, 0.13, 0.08, 0.5, 0.03), sd.cylinder(0, 0.57, 0, 0.065, 0.07, 0.02), sd.cone(0, 0.64, 0, 0.1, 0.02, 0.12, 0.02)), [-0.18, -0.03, -0.18, 0.18, 0.82, 0.18], 0, { detail: 60, floor: null, paint: (x, y) => (y > 0.63 ? C.red : y > 0.5 ? C.yellow : Math.floor(y / 0.125) % 2 ? C.white : C.red) }));
    for (const g of [d, f, s, l]) g.traverse((o) => { o.castShadow = false; });
  }
  // Clouds on threads, all round, over the walls.
  {
    const cloud = P(op.blend(0.15, sd.ellipsoid(0, 0.3, 0, 0.75, 0.36, 0.4), sd.ellipsoid(-0.6, 0.2, 0.05, 0.42, 0.26, 0.32), sd.ellipsoid(0.62, 0.22, 0, 0.46, 0.28, 0.34), sd.ellipsoid(0.2, 0.55, 0, 0.4, 0.3, 0.32)), [-1.15, -0.1, -0.55, 1.2, 0.95, 0.55], 0xf7f3ea, { detail: 20, dents: 6, floor: null, material: { wax: 0.6 } });
    const at = [[-4.2, 3.9, -10.5, 0, 1.6], [1.2, 4.8, -12, 0.1, 1.9], [5.8, 3.7, -10, -0.3, 1.3], [-9.5, 4.2, -3, 1.4, 1.6], [-10.5, 4.9, 3.2, 1.7, 1.8], [9.6, 4.3, -4, -1.4, 1.5], [10.5, 4.8, 2.5, -1.6, 1.8], [-4.5, 4.4, 11, 3, 1.7], [3.8, 4.1, 10.5, 3.2, 1.5]];
    many(cloud, at).castShadow = false;
    many(P(sd.capsule([0, 0, 0], [0, 3, 0], 0.02), [-0.05, -0.05, -0.05, 0.05, 3.05, 0.05], C.white, { detail: 40, floor: null, dents: 0, lumps: 0.2 }), at.map(([x, y, z, , s]) => [x, y + s * 0.6, z, 0, [1, 3, 1]])).castShadow = false;
  }

  // ---- The robot R-01. Origin at its feet, facing +z.
  const bot = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(); bot.name = 'robot'; bot.add(body); world.add(bot);
  const D = { detail: 60, floor: null };
  const torso = op.blend(0.08, sd.box(0, 0.4, 0, 0.215, 0.19, 0.165, 0.11), sd.ellipsoid(0, 0.3, 0, 0.24, 0.14, 0.19));
  body.add(P(torso, [-0.3, 0.1, -0.26, 0.3, 0.64, 0.26], C.yellow, { ...D, dents: 3 }));
  body.add(P(op.skin(torso, sd.box(0.03, 0.4, 0.2, 0.1, 0.06, 0.12, 0.02), 0.02, 0.015), [-0.1, 0.3, 0.05, 0.16, 0.5, 0.26], C.white, { ...D, detail: 90, lumps: 0.3, dents: 0 }));
  body.add(P(op.skin(torso, sd.box(0.03, 0.435, 0.2, 0.085, 0.018, 0.12, 0.01), 0.032, 0.01), [-0.08, 0.39, 0.05, 0.14, 0.48, 0.27], C.blue, { ...D, detail: 100, lumps: 0.3, dents: 0 }));
  head.position.y = 0.6; body.add(head);
  const skull = op.blend(0.06, sd.box(0, 0.27, 0, 0.32, 0.23, 0.235, 0.15), sd.ellipsoid(0, 0.36, 0, 0.3, 0.2, 0.23));
  head.add(P(skull, [-0.4, -0.03, -0.32, 0.4, 0.64, 0.32], C.white, { ...D, detail: 52, dents: 3, seed: 201 }));
  head.add(P(op.skin(skull, sd.box(0, 0.26, 0.24, 0.25, 0.165, 0.16, 0.07), 0.028, 0.03), [-0.31, 0.05, 0.02, 0.31, 0.48, 0.33], 0x23242c, { ...D, lumps: 0.3, dents: 0, material: { shine: 0.8, prints: 0.3 } }));
  const face = (f, b, c) => { const e = P(f, b, c, { ...D, detail: 120, lumps: 0.2, dents: 0 }); e.material.emissive.set(c).multiplyScalar(0.35); head.add(e); return e; };
  const FZ = 0.272, eyes = [-1, 1].map((s) => { const g = new THREE.Group(); g.position.set(s * 0.11, 0.31, FZ); const e = face(sd.capsule([0, -0.035, 0], [0, 0.035, 0], 0.036), [-0.05, -0.085, -0.05, 0.05, 0.085, 0.05], 0x7fe9f2); g.add(e); head.add(g); return g; });
  const smile = face(sd.coil([[-0.065, 0.015, 0], [-0.035, -0.02, 0], [0, -0.032, 0], [0.035, -0.02, 0], [0.065, 0.015, 0]], 0.015), [-0.1, -0.06, -0.03, 0.1, 0.05, 0.03], 0x7fe9f2); smile.position.set(0, 0.18, FZ);
  const wow = face(sd.ellipsoid(0, 0, 0, 0.035, 0.042, 0.018), [-0.06, -0.07, -0.04, 0.06, 0.07, 0.04], 0x7fe9f2); wow.position.set(0, 0.17, FZ); wow.visible = false;
  for (const s of [-1, 1]) { const c = face(sd.ellipsoid(0, 0, 0, 0.034, 0.026, 0.016), [-0.05, -0.045, -0.035, 0.05, 0.045, 0.035], 0xe58a92); c.position.set(s * 0.185, 0.19, FZ - 0.008); }
  { const ear = P(op.rotateZ(sd.cylinder(0, 0, 0, 0.095, 0.045, 0.03), Math.PI / 2), [-0.08, -0.13, -0.13, 0.08, 0.13, 0.13], C.grey, D); put(ear, -0.335, 0.27, 0, 0, head); put(ear.clone(), 0.335, 0.27, 0, 0, head); }
  const antenna = group(0, 0.53, 0, 0, head);
  antenna.add(P(sd.capsule([0, 0, 0], [0, 0.17, 0], 0.024), [-0.05, -0.05, -0.05, 0.05, 0.21, 0.05], C.dark, D), P(sd.sphere(0, 0.215, 0, 0.068), [-0.1, 0.12, -0.1, 0.1, 0.31, 0.1], C.red, { ...D, detail: 80, dents: 1, material: { shine: 0.7 } }));
  const armOf = (s) => {
    const g = group(s * 0.265, 0.5, 0, 0, body);
    g.add(P(sd.sphere(0, 0, 0, 0.075), pad([-0.075, -0.075, -0.075, 0.075, 0.075, 0.075], 0.03), C.grey, D), P(sd.capsule([0, -0.05, 0], [s * 0.02, -0.2, 0.01], 0.05), [-0.09, -0.27, -0.08, 0.09, 0.02, 0.08], C.white, D), P(op.blend(0.02, sd.sphere(s * 0.02, -0.25, 0.01, 0.062), sd.capsule([s * 0.02, -0.25, 0.01], [-s * 0.03, -0.29, 0.04], 0.025)), [-0.12, -0.36, -0.09, 0.12, -0.16, 0.11], C.dark, D));
    return g;
  };
  const arms = [armOf(-1), armOf(1)];
  const footOf = (s) => { const g = group(s * 0.115, 0, 0, 0, bot); g.add(P(sd.ellipsoid(0, 0.05, 0.03, 0.095, 0.06, 0.135), [-0.13, 0, -0.14, 0.13, 0.14, 0.2], C.dark, { ...D, floor: 0 }), P(sd.capsule([0, 0.08, 0], [0, 0.2, 0], 0.052), [-0.08, 0.02, -0.08, 0.08, 0.28, 0.08], C.grey, D)); return g; };
  const feet = [footOf(-1), footOf(1)];

  // ---- The binders on the free shelf: a cover, a block of pages and the number in clay.
  const cover = op.carve(0.02, sd.box(0, 0.2, 0, 0.17, 0.2, 0.08, 0.04), sd.box(0.06, 0.2, 0, 0.16, 0.165, 0.05, 0.02));
  const pages = P(sd.box(0.03, 0.2, 0, 0.125, 0.165, 0.05, 0.02), [-0.13, 0, -0.09, 0.19, 0.4, 0.09], C.paper, { detail: 50, floor: null, lumps: 0.5 });
  BINDERS.forEach(([tag, c], i) => {
    // The cabinet is turned, so along the shelf is along -z.
    const g = group(-3.98, 1.155, -1.37 - i * 0.17, Math.PI / 2 + 1.25); g.scale.setScalar(0.86);
    g.add(P(cover, [-0.22, -0.02, -0.13, 0.22, 0.42, 0.13], c, { detail: 50 }), pages.clone());
    word(tag, C.white, 0.145, -0.015, 0.13, 0.085, 0, g, { detail: 80, weight: 0.13, spacing: 0.08 });
  });
  // The numbers at the stations: they stand on the floor behind each rug and hop when it is their turn.
  const NUM = { brief: [2.5, -0.95], data: [-3.95, 0.45], method: [-2.55, -5.2], experiment: [-0.55, 1.5], results: [-1.72, -3.3] }, nums = {};
  STEPS.forEach((k, i) => {
    const g = group(NUM[k][0], 0, NUM[k][1], 0.5), S = { style: 'puffy', size: 0.42, weight: 0.17, depth: 0.42, detail: 44 };
    const on = kit.text(String(i + 1), TONE[k], S), off = kit.text(String(i + 1), 0xb7b2a8, S);
    // A green badge with a tick beside the number of a finished station; a locked one has a grey number.
    const ok = group(0.3, 0.44, 0.06, 0, g); ok.add(lamps.ok.clone()); { const q = tick.clone(); q.position.z = 0.055; ok.add(q); }
    g.add(on, off); nums[k] = { g, on, off, ok };
  });

  // ---- Clay balls to kick, confetti, dust.
  const ballGeo = [C.red, C.yellow, C.green, C.purple].map((c) => P(sd.sphere(0, 0, 0, 0.16), pad([-0.16, -0.16, -0.16, 0.16, 0.16, 0.16], 0.04), c, { detail: 50, dents: 4, floor: null }));
  ballGeo.forEach((b) => world.add(b));
  const puffM = P(sd.sphere(0, 0, 0, 0.06), pad([-0.06, -0.06, -0.06, 0.06, 0.06, 0.06], 0.02), 0xffffff, { detail: 60, dents: 1, floor: null });
  const BITS = 90, bits = many(puffM, Array.from({ length: BITS }, () => [0, -9, 0])), bit = Array.from({ length: BITS }, () => null); let nextBit = 0;
  const throwBits = (x, y, z, count, power, cols) => { for (let i = 0; i < count; i++) { const a = rnd() * 6.283, v = (0.4 + rnd()) * power; bit[nextBit] = { x, y, z, vx: Math.cos(a) * v * 0.6, vz: Math.sin(a) * v * 0.6, vy: (1 + rnd()) * power, s: 0.4 + rnd() * 0.7, life: 1.1 + rnd() * 0.6 }; bits.setColorAt(nextBit, new THREE.Color(cols[i % cols.length])); nextBit = (nextBit + 1) % BITS; } bits.instanceColor.needsUpdate = true; };
  // Clay pebbles along the way to the next station.
  const PEB = 40, pebbles = many(P(sd.ellipsoid(0, 0.012, 0, 0.055, 0.03, 0.055), [-0.08, -0.03, -0.08, 0.08, 0.06, 0.08], C.white, { detail: 70, dents: 0, floor: null }), Array.from({ length: PEB }, () => [0, -9, 0])); pebbles.castShadow = false;
  const steam = many(puffM, Array.from({ length: 6 }, () => [0, -9, 0]));
  steam.castShadow = false;

  // Pieces that never move are left out of the scene graph's matrix updates.
  const live = new Set([bot, pebbles, ...Object.values(nums).map((x) => x.g), ...ballGeo, ...fish.map((f) => f.g), ...cups, clock, bits, steam, ...boats, world.getObjectByName('stick'), ...Object.values(cutG), ...board.flatMap((o) => Object.values(o))]);
  const freeze = (o) => { if (live.has(o)) return; o.updateMatrix(); o.matrixAutoUpdate = false; o.children.forEach(freeze); };
  freeze(world);
  // The kit makes clay surfaces shimmer from frame to frame; here they stay still. The marks are also worked out with
  // fewer layers of noise than the kit uses for close-ups, so that a whole room can be drawn at full sharpness.
  const LEAN = [
    ['float smudge = clayFbm(', 'float smudge = clayFbm2('],
    [' + 0.2 * clayNoise(o * uClayScale * 19.0)', ''],
    ['0.10 * clayFbm(vClayPos * uClayScale * 0.6 + 4.0) - 0.03 * smoothstep(0.3, 0.9, clayNoise(vClayPos * uClayScale * 3.0))', '0.08 * clayNoise(vClayPos * uClayScale * 0.6 + 4.0)'],
    ['roughnessFactor + 0.14 * clayFbm(vClayPos * uClayScale * 0.7 + 1.3)', 'roughnessFactor'],
    ['// Fingerprints:', 'float clayFbm2(vec3 p){ return clayNoise(p) * 0.6 + clayNoise(p * 2.6 + 7.1) * 0.36; }\n// Fingerprints:'],
  ];
  const mats = new Set(); world.traverse((o) => { if (o.material?.userData?.clay) mats.add(o.material); });
  for (const q of mats) {
    q.userData.clay.uClayBoil.value = 0; q.clearcoat = 0;
    const compile = q.onBeforeCompile, key = q.customProgramCacheKey;
    q.onBeforeCompile = (s, r) => { compile(s, r); for (const [a, b] of LEAN) { if (!s.fragmentShader.includes(a)) console.error('clay shader changed:', a); s.fragmentShader = s.fragmentShader.replace(a, b); } };
    q.customProgramCacheKey = () => key() + 'lean';
  }
  set.fill.intensity = 1.6;                               // the walls that face away from the lamp

  const clampN = (v, a, b) => Math.min(b, Math.max(a, v));
  // ---- The camera: always inside the room. It walks behind the robot at head height and leans in at a station.
  const cam = { yaw: Math.PI, pitch: 0, dist: 3.1, focus: null, held: 0, snap: true, fov: 58, eye: V(0.7, 2.3, 5.55), at: V(-0.5, 0.9, -1) };
  // At an open station: where the lens stands and what it looks at.
  const VIEW = { brief: [[2.75, 2.0, -0.55], [3.05, 0.8, -2.6]], data: [[-1.55, 1.75, -0.5], [-4.1, 1.15, -1.25]], method: [[-2.15, 1.75, -3.1], [-2.35, 1.45, -5.95]], experiment: [[1.75, 1.75, 4.15], [1.1, 1.15, 2.0]], results: [[0.55, 2.05, -2.55], [0.9, 1.2, -5.7]] };
  // Furniture tall enough to stand between the lens and the robot.
  const TALL = [[-4.5, -2.35, -3.85, -0.05], [0.7, 1.5, 1.65, 2.5], [-4.3, -5.9, -3.3, -5.0], [-2.3, 5.2, -1.5, 5.95]];
  const inside = (v) => { v.x = clampN(v.x, ROOM.x0 + 0.42, ROOM.x1 - 0.42); v.z = clampN(v.z, ROOM.z0 + 0.42, ROOM.z1 - 0.42); v.y = clampN(v.y, 0.5, 2.62); return v; };
  let asp = aspect;
  const view = () => {
    camera.fov = asp < 1 ? cam.fov + 8 : cam.fov; camera.aspect = asp;
    camera.position.copy(inside(cam.eye)); camera.lookAt(cam.at);
  };

  const game = new Game(), input = { mx: 0, mz: 0, run: false }; let last = 0, mood = 0, wave = 0;
  // What the app says about the stations: 'done', 'next' or 'locked', and how many experiments are saved.
  let states = {}, runs = 0, won = false, way = [], wayAt = '';
  const next = () => STEPS.find((k) => states[k] === 'next') || null;
  const bend = (o, x, z = 0) => { o.rotation.x = x; o.rotation.z = z; };
  const o3 = new THREE.Object3D();
  const listeners = [];

  const api = {
    game, input, cam, nums, VIEW,
    onEvent(f) { listeners[0] = f; },
    // New states from the app: a station that has just been finished gets confetti and a wave from the robot.
    setProgress(st, n, quiet) {
      for (const k of STEPS) if (!quiet && st[k] === 'done' && states[k] && states[k] !== 'done') { throwBits(ANCHOR[k][0] * 0.9, 1.3, ANCHOR[k][1] * 0.94, 30, 2, [C.red, C.yellow, C.green, C.blue, C.white]); wave = 1.6; }
      states = { ...st }; runs = n; wayAt = '';
      const all = STEPS.every((k) => st[k] === 'done'); if (all !== won) cups.forEach((c, i) => { c.visible = all; c.userData.at = quiet ? -9 : last + i * 0.25; }); won = all;
    },
    focus(k) { cam.focus = k; },
    stop() { game.stop(); },
    turn(d, up = 0) { cam.yaw += d; cam.pitch = clampN(cam.pitch + up, -0.45, 0.3); cam.held = 1.5; },
    zoom(k) { cam.dist = clampN(cam.dist * k, 1.7, 4.6); },
    cheer() { wave = 1.4; },
    resize(a) { asp = a; view(); },
    // A direction pressed on the screen, turned into one on the floor.
    toFloor(sx, sy) { const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw); return [-sx * c - sy * s, sx * s - sy * c]; },
    update(t, frame) {
      const dt = clampN(t - last, 0, 0.1); last = t;
      const pt = t;                                         // smooth motion: no held poses
      game.step(dt, input);
      for (const e of game.drain()) {
        if (e.type === 'land') throwBits(game.x, 0.05, game.z, 7, 0.8, [C.cream, 0xe5c79a]);
        if (e.type === 'jump') mood = 0.6;
        listeners.forEach((f) => f(e));
      }
      mood = Math.max(0, mood - dt); wave = Math.max(0, wave - dt);

      // The robot: the feet step, the body bobs, arms swing or hold the pile up.
      const moving = game.speed > 0.15, ph = game.stride / 0.62 * Math.PI * 2, sw = moving ? Math.min(1, game.speed / 2) : 0;
      const land = game.landed < 0.3 ? 1 - 0.24 * Math.sin(Math.min(1, game.landed / 0.3) * Math.PI) : 1, air = game.y > 0 ? 1.1 : 1;
      bot.position.set(game.x, game.y, game.z); bot.rotation.y = game.yaw;
      feet.forEach((f, i) => { const a = ph + i * Math.PI; f.position.z = Math.sin(a) * 0.13 * sw; f.position.y = Math.max(0, Math.cos(a)) * 0.075 * sw + (game.y > 0 ? 0.05 : 0); f.rotation.x = -Math.sin(a) * 0.25 * sw; });
      const breath = moving ? 1 : 1 + 0.012 * Math.sin(pt * 2.6);
      kit.squash(body, land * air * breath); body.position.y = moving ? Math.abs(Math.sin(ph)) * 0.035 : 0;
      body.rotation.set(sw * 0.09, 0, Math.sin(ph) * 0.045 * sw);
      arms.forEach((a, i) => { const s = i ? 1 : -1, up = wave > 0 && (i || wave > 1.5); if (up) bend(a, 0, s * (2.5 + Math.sin(pt * 13) * 0.25)); else bend(a, -Math.sin(ph + i * Math.PI) * 0.7 * sw - (game.y > 0 ? 0.4 : 0), s * (game.y > 0 ? 0.9 : 0.12)); });
      head.rotation.set(sw * -0.05, moving ? 0 : 0.16 * clampN(Math.sin(pt * 0.7) * 2.2, -1, 1), 0.05 * Math.sin(ph) * sw);
      antenna.rotation.set(-sw * 0.25 * (0.6 + 0.4 * Math.cos(ph * 2)), 0, 0.16 * Math.sin(ph) * sw + 0.05 * Math.sin(pt * 3));
      const blink = pt % 3.4 < 0.14; eyes.forEach((e) => { e.scale.y = blink ? 0.15 : mood > 0 || wave > 0 ? 1.2 : 1; });
      wow.visible = mood > 0 || game.y > 0.1; smile.visible = !wow.visible;

      const to = next();
      STEPS.forEach((k) => { const N = nums[k], cur = to === k, lock = !states[k] || states[k] === 'locked'; N.on.visible = !lock; N.off.visible = lock; N.ok.visible = states[k] === 'done'; const h = cur ? kit.hop(pt, 1.1, 0.24) : { y: 0, s: 1 }; N.g.position.y = h.y; kit.squash(N.g, h.s * (cur ? 1.12 : 0.9)); });
      board.forEach((o, i) => { for (const k in o) o[k].visible = k === (i < runs ? 'ok' : 'off'); });
      for (const k in cutG) cutG[k].visible = k === (states.method === 'done' ? 'para' : 'doc');
      // The way to the next station, drawn again as the robot moves.
      const key = cam.focus || !to ? '' : `${to} ${game.x.toFixed(1)} ${game.z.toFixed(1)}`;
      if (key !== wayAt) {
        wayAt = key; way = []; let a = [game.x, game.z], left = 0.75;
        if (key) for (const p of route(a, SPOT[to])) { const l = Math.hypot(p[0] - a[0], p[1] - a[1]); let d = left; for (; d < l && way.length < PEB; d += 0.36) way.push([a[0] + (p[0] - a[0]) * d / l, a[1] + (p[1] - a[1]) * d / l]); left = d - l; a = p; }
      }
      for (let i = 0; i < PEB; i++) { const p = way[i]; o3.position.set(p ? p[0] : 0, p ? 0.015 : -9, p ? p[1] : 0); o3.rotation.set(0, i, 0); o3.scale.setScalar(p ? 0.8 + 0.4 * (0.5 + 0.5 * Math.sin(pt * 5 - i * 0.65)) ** 2 : 1); o3.updateMatrix(); pebbles.setMatrixAt(i, o3.matrix); }
      pebbles.instanceMatrix.needsUpdate = true;
      cups.forEach((c) => { if (c.visible) c.scale.setScalar(c.userData.s * Math.max(0.01, kit.ease.back(clampN((t - c.userData.at) / 0.5, 0, 1)))); });

      ballGeo.forEach((b, i) => { const q = game.balls[i]; b.position.set(q.x, q.r, q.z); b.scale.setScalar(q.r / 0.16); if (q.roll) { o3.quaternion.setFromAxisAngle(V(q.ax, 0, q.az), q.roll); b.quaternion.premultiply(o3.quaternion); q.roll = 0; } });

      // Small life in the room.
      fish.forEach((f) => { const a = pt * f.sp + f.ph, dir = Math.cos(a) >= 0 ? 1 : -1; f.g.position.x = Math.sin(a) * 0.42; f.g.position.y = f.y + Math.sin(pt * 1.7 + f.ph) * 0.03; f.g.scale.set(f.s * dir, f.s, f.s); f.g.rotation.z = Math.sin(pt * 6 + f.ph) * 0.07; });
      boats.forEach((w, i) => { w.position.y = -0.34 + Math.sin(pt * 1.5 + i) * 0.025; w.rotation.x = Math.sin(pt * 1.2 + i) * 0.07; });
      world.getObjectByName('stick').rotation.z = cam.focus === 'experiment' ? Math.sin(pt * 12) * 0.3 : 0;
      minute.rotation.z = -Math.floor(t) * Math.PI / 30;
      for (let i = 0; i < 6; i++) { const s = i < 3 ? mugs[4] : mugs[0], u = (pt * 0.5 + i / 3) % 1; o3.position.set(s[0] + Math.sin(u * 7 + i) * 0.025, s[1] + 0.14 + u * 0.3, s[2]); o3.rotation.set(0, i, 0); o3.scale.setScalar(Math.sin(u * Math.PI) * 0.5 + 0.001); o3.updateMatrix(); steam.setMatrixAt(i, o3.matrix); }
      steam.instanceMatrix.needsUpdate = true;
      bit.forEach((p, i) => { if (!p) return; p.life -= dt; p.vy -= 7 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.03 && p.vy < 0) { p.y = 0.03; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; } o3.position.set(p.x, p.y, p.z); o3.rotation.set(p.x * 9, p.z * 9, 0); o3.scale.setScalar(p.life <= 0 ? 0.0001 : p.s * Math.min(1, p.life * 4)); o3.updateMatrix(); bits.setMatrixAt(i, o3.matrix); if (p.life <= 0) bit[i] = null; });
      bits.instanceMatrix.needsUpdate = true;

      // Camera: a hand-cranked dolly, easing part of the way each frame.
      const v = cam.focus && VIEW[cam.focus], e = 1 - Math.exp(-dt * (v ? 3.6 : 9));
      cam.held = Math.max(0, cam.held - dt);
      if (moving && !cam.held && !v) { let d = game.yaw - cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); cam.yaw += (game.path ? clampN(d, -1, 1) : Math.sin(d)) * Math.min(1, dt * 1.9); }
      const eye = V(), at = V();
      if (v) { eye.set(...v[0]); at.set(...v[1]); }
      else {
        const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), up = 2.05 - cam.pitch * 1.6, want = cam.dist;
        // Step back from the robot until a wall or a tall piece of furniture is in the way, then look over its head.
        let d = 0.5; for (; d < want; d += 0.08) { const x = game.x - fx * d, z = game.z - fz * d; if (x < -4.08 || x > 4.08 || z < -5.58 || z > 5.58 || TALL.some(([a, b, c, q]) => x > a - 0.3 && x < c + 0.3 && z > b - 0.3 && z < q + 0.3)) break; }
        const near = 1 - Math.min(1, d / want);
        eye.set(game.x - fx * d, up + near * 0.45, game.z - fz * d); const a = 1.1 + near * 2.6; at.set(game.x + fx * a, 0.6 + near * 0.3 + cam.pitch * 1.2, game.z + fz * a);
      }
      const k = cam.snap || (headless && frame < 2) ? 1 : e; cam.snap = false;
      cam.eye.lerp(inside(eye), k); cam.at.lerp(at, k); 
      view();
    },
  };
  m.api?.(api);
  api.update(0, 0);
  return api;
}
