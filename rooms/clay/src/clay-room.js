// The clay room as ../../engine.js sees it: the engine owns the stations, their order, the prompts and the panels;
// this file draws the room, walks the robot and turns clicks into visits. The sculpting is in scenes/room.js.
import * as THREE from 'three';
import { mountStage } from '../stage/stage.js';
import * as room from '../scenes/room.js';
import { STEPS, SPOT } from './logic.js';

const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const k in props) e.setAttribute(k, props[k]); e.append(...kids); return e; };
const editable = (t) => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
const WAIT = { pl: 'Lepimy pokój z plasteliny…', en: 'Sculpting the clay room…' };

// One stage for the life of the page: the app mounts the room again on every language or team switch, and sculpting takes a second.
let canvas = null, stage = null, booting = null, wake = null;
function boot() {
  if (booting) return booting;
  canvas = el('canvas', { class: 'room-canvas', tabindex: '-1', role: 'img' });
  booting = new Promise((ok) => { wake = ok; }).then(() => mountStage({ scene: room, canvas, params: new URLSearchParams(), pixelRatio: 2, maxPixels: 2.2e6 })).then((s) => {
    // The two blur passes of the lens stay off, and shadows are redrawn on every second frame.
    s.lens.composer.passes[1].enabled = s.lens.composer.passes[2].enabled = false;
    const shoot = s.lens.render; let odd = false;
    s.lens.render = (f) => { odd = !odd; if (odd) s.renderer.shadowMap.needsUpdate = false; shoot(f); };
    return (stage = s);
  });
  return booting;
}

// What a click can hit at each station: a ball round the furniture (x, y, z, radius).
const HIT = { brief: [3.1, 0.9, -2.5, 0.85], data: [-4.1, 1.2, -1.2, 1.1], method: [-2.4, 1.55, -5.9, 0.85], experiment: [1.15, 1.15, 2.0, 0.75], results: [0.9, 1.3, -5.3, 1.0] };
const MOVE = { w: 'u', arrowup: 'u', s: 'd', arrowdown: 'd', a: 'l', arrowleft: 'l', d: 'r', arrowright: 'r', shift: 'run' };

function mount({ root, panel, lang, reducedMotion, text, titleOf, station, visit, leave, onFail }) {
  const ac = new AbortController(), on = (t, ev, f, o = {}) => t.addEventListener(ev, f, { ...o, signal: ac.signal });
  let api = null, dead = false, states = null, runs = 0, first = true, goal = null, arrived = null, hover = null;
  const cv = (boot(), canvas); cv.setAttribute('aria-label', text.canvas); cv.style.cursor = '';
  const note = el('p', { class: 'clay-wait', role: 'status' }, WAIT[lang]), tag = el('div', { class: 'clay-tag', 'aria-hidden': 'true', hidden: '' });
  const zoomBtn = (t, title, k) => { const b = el('button', { type: 'button', title, 'aria-label': title }, t); on(b, 'click', () => api?.zoom(k)); return b; };
  root.prepend(cv); root.classList.add('is-zoom', 'is-inside'); if (!stage) root.append(note);
  root.append(tag, el('div', { class: 'room-zoom', role: 'group', 'aria-label': text.zoomBar }, zoomBtn('+', text.zoomIn, 0.85), zoomBtn('\u2212', text.zoomOut, 1.18)));
  on(cv, 'webglcontextlost', (e) => { e.preventDefault(); fail(new Error('WebGL context lost')); });
  const fail = (e) => { if (!dead) { note.remove(); onFail(e); } };

  // A panel over the whole window: nothing of the room is seen, so it is not drawn.
  const covered = () => station() !== 'none' && panel.classList.contains('is-full');
  let sharp = 0;
  const rest = () => { if (!api || dead) return; if (covered()) { if (goal) api.game.stand(goal); goal = null; stage.pause(); } else { stage.play(); clearTimeout(sharp); sharp = setTimeout(() => { if (!dead) stage.sharpen(); }, 900); } };
  const mo = new MutationObserver(rest); mo.observe(root, { attributes: true, attributeFilter: ['data-room-panel', 'data-room-station'] }); mo.observe(panel, { attributes: true, attributeFilter: ['class', 'hidden'] });

  // The guide and the zoom buttons sit under the station bar, which wraps on a phone.
  const bar = root.querySelector('.room-toolbar'), ro = new ResizeObserver(() => root.style.setProperty('--room-bar-h', bar.offsetHeight + 'px')); ro.observe(bar);

  const away = (k) => { root.classList.toggle('is-away', !!k); };
  function start() {
    if (reducedMotion || covered()) { api.game.stand(goal); arrive(goal); return; }
    api.focus(null); api.game.goTo(goal);
  }
  function arrive(k) { goal = null; api.focus(k); const f = arrived; arrived = null; f?.(); }

  boot().then((s) => {
    if (dead) return;
    api = s.live; note.remove(); api.stop(); api.focus(null); api.onEvent((e) => { if (e.type === 'arrive' && e.station === goal) arrive(goal); });
    if (states) { api.setProgress(states, runs, true); first = false; }
    if (goal) start();
    rest();
  }).catch(fail);
  wake();                                                  // the canvas is in the page now, so it has its size

  // ---- Steering: keys walk, a click walks or visits, a drag looks round, the wheel comes closer.
  const free = () => api && !dead && station() === 'none';
  const loose = () => { goal = null; arrived = null; api.focus(null); away(null); leave(); };      // the player takes over
  const keys = new Set();
  const steer = () => { if (!api) return; const x = keys.has('r') - keys.has('l'), y = keys.has('d') - keys.has('u'), n = Math.hypot(x, y) || 1, [mx, mz] = api.toFloor(x / n, y / n); Object.assign(api.input, { mx, mz, run: keys.has('run') }); };
  on(window, 'keydown', (e) => {
    const k = MOVE[e.key.toLowerCase()], t = e.target;
    const zoom = e.key === '+' || e.key === '=' ? 0.85 : e.key === '-' ? 1.18 : 0;
    if ((!k && !zoom) || !free() || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || editable(t) || t.closest?.('dialog, [role=dialog], [role=tab], [role=radio]')) return;
    if (zoom) { e.preventDefault(); api.zoom(zoom); return; }
    if (k !== 'run') { e.preventDefault(); if (!keys.has(k)) loose(); }
    keys.add(k); steer();
  });
  on(window, 'keyup', (e) => { const k = MOVE[e.key.toLowerCase()]; if (k) { keys.delete(k); steer(); } });
  on(window, 'blur', () => { keys.clear(); steer(); });

  const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), at = new THREE.Vector3(), ball = new THREE.Sphere(), p = new THREE.Vector3();
  const look = (e) => {
    const r = cv.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), stage.camera);
    let key = null, dist = Infinity; const o = ray.ray.origin, g = api.game;
    ball.set(p.set(g.x, 0.65, g.z), 0.42); if (ray.ray.intersectSphere(ball, at)) { dist = at.distanceTo(o); key = 'bot'; }
    for (const k of STEPS) { const [x, y, z, rad] = HIT[k]; ball.set(p.set(x, y, z), rad); if (ray.ray.intersectSphere(ball, at)) { const d = at.distanceTo(o); if (d < dist) { dist = d; key = k; } } }
    const floor = ray.ray.intersectPlane(ground, at) ? [at.x, at.z] : null;
    if (!key && floor) for (const k of STEPS) { const n = api.nums[k].g.position; if (Math.hypot(SPOT[k][0] - at.x, SPOT[k][1] - at.z) < 0.55 || Math.hypot(n.x - at.x, n.z - at.z) < 0.4) key = k; }
    return { key, floor };
  };
  const fingers = new Map(); let drag = 0, pinch = 0;
  on(cv, 'pointerdown', (e) => { if (!api || e.button) return; try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 1) drag = 0; pinch = 0; });
  on(cv, 'pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) {
      if (e.pointerType !== 'mouse' || !free()) return;
      const { key } = look(e); cv.style.cursor = key ? 'pointer' : ''; hover = key && key !== 'bot' ? key : null; tag.hidden = !hover;
      if (hover) { const r = root.getBoundingClientRect(); tag.textContent = titleOf(hover); tag.style.left = `${e.clientX - r.left}px`; tag.style.top = `${e.clientY - r.top}px`; }
      return;
    }
    const dx = e.clientX - f[0], dy = e.clientY - f[1], was = drag; drag += Math.hypot(dx, dy); fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (!free()) return;
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) api.zoom(pinch / d); pinch = d; drag = 99; }
    else if (drag > 8) { if (was <= 8 && !goal) loose(); tag.hidden = true; api.turn(dx * 0.005, dy * 0.002); }
  });
  const up = (e) => {
    if (!fingers.delete(e.pointerId) || e.type !== 'pointerup' || drag > 8) return;
    const { key, floor } = look(e);
    if (key === 'bot') { if (free()) { api.game.jump(); api.cheer(); } return; }
    if (key) { visit(key); return; }
    if (floor && free()) { loose(); api.game.walkTo(Math.max(-5, Math.min(5, floor[0])), Math.max(-6.5, Math.min(6.5, floor[1]))); }
  };
  on(cv, 'pointerup', up); on(cv, 'pointercancel', up); on(cv, 'pointerleave', () => { tag.hidden = true; });
  on(cv, 'wheel', (e) => { if (free()) { e.preventDefault(); api.zoom(Math.exp(e.deltaY * 0.001)); } }, { passive: false });

  return {
    zoom: true,
    // The robot walks to the station by itself; `then` is called when it stands there.
    glideTo(k, then) { goal = k; arrived = then || null; away(k); tag.hidden = true; if (api) start(); return 0; },
    glideHome() { goal = null; arrived = null; away(null); if (api) { api.stop(); api.focus(null); } return 0; },
    setStates(st, n) { states = st; runs = n; if (api) { api.setProgress(st, n, first || reducedMotion); first = false; } },
    setData() {},
    dispose() { dead = true; ac.abort(); mo.disconnect(); ro.disconnect(); if (api) { api.stop(); Object.assign(api.input, { mx: 0, mz: 0, run: false }); stage.pause(); } cv.remove(); tag.remove(); note.remove(); root.querySelector('.room-zoom')?.remove(); root.classList.remove('is-zoom', 'is-inside', 'is-away'); },
    debug: { player: () => api && { x: api.game.x, z: api.game.z, walking: !!api.game.path, focus: api.cam.focus }, cameraPos: () => stage && stage.camera.position.toArray(), stage: () => stage },
  };
}
window.ClayRoom = { mount };
