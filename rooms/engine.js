// Walk-in 3D rooms: a first-person Three.js view with five clickable stations, each opening an HTML panel docked over it.
// Classic script (works from file://). Needs window.THREE from vendor/three/three.global.js; without it, or without
// WebGL, mount() still gives a working toolbar + panel ("fallback").
//
//   Rooms.define('vision', ctx => ({ scene, bounds, colliders, spawn, stations, ... }));
//   const room = Rooms.mount({ host, track: 'vision', lang: 'pl', data, titles, panels, onOpen, onClose, onExit2d });
//   room.open('data'); room.setPanels({ data: el }); room.setData(data); room.refresh(); room.dispose();
// refresh() asks opts.guide again (the app calls it when the task's state changed).
// opts.seen: stations already opened in an earlier mount (the app records them in onOpen), so the walk goes on where it stood.
// opts.gate(): the guided walk (wizard). Returns { stations: { brief: { done, todo }, ... }, tags?, finish?: { label, go } }.
//   A station is open only up to the first one not done ("next"); the ones after it are locked in the toolbar and in the room.
//   The panel foot then holds only "Wstecz" (previous station) and "Dalej" (next station, enabled once this one is done;
//   while it is not, the foot says what is missing). On the last station "Dalej" runs finish.go (leaving the room).
//   A station may have sub-steps: stations.x.subs = { items: [{ label, done }], cur, go(i) }. Back and Next then move between
//   them first (Next only once the current one is done); the app redraws the station in go(i) and calls refresh().
// opts.flat: no 3D at all, the same toolbar and panel as a page (the plain view of the wizard). The panel stays open, the
//   toolbar is the step strip, and the toolbar's 2D button becomes "Pokój 3D" (opts.onEnter3d; hidden without it).
// opts.fullStations: stations whose panel opens over the whole window (on screens wider than 900 px); "Wróć do pokoju" still returns to the room.
// setData passes new data to the room's own setData(data) (if it has one), e.g. photos that arrived after the mount.
//
// Look: the engine grounds and lights every room the same way. Contact shadows are traced from whatever stands
// within 0.4 m of the floor (spec.contacts: a hand-made list instead, with a band along the walls unless
// spec.wallShade is false; contacts: false = none); materials given kit.envAll()
// reflect a prefiltered HDR hall whose window sits on the side of the room's shadow-casting light; each station gets
// a soft pool of light on the floor that follows its glow (station.pool: [x, z] to place it, false = none);
// spec.exposure sets the tone-mapping exposure (default 1.25).
//
// spec.zoom: the room as a model seen from above, with a robot the team steers. { az, el, fov, home: [x, y, z],
//   fit: [w, h], orbit } = the overview (angles in radians, fit = metres that must stay in the picture). The wheel,
//   a pinch, + / - or the zoom buttons go from there down into the room (inside: { fov, h, el, y } = lens, metres of
//   picture height, camera angle and look-at height at the deepest point; there the team can turn all the way round and
//   the camera follows the robot; tall: [[x0, z0, x1, z1, height]] = furniture the camera must stay in front of). Opening a
//   station walks the robot to station.spot ([x, z]) while the camera flies down to station.view; leaving it flies back.
//   Locked stations (opts.gate) are blank paper and get their colours when they open. spec.onProgress({ brief: 'done' |
//   'next' | 'locked', ... }) lets the room react. Without spec.zoom the room is walked in first person, as before.
// spec.backdrop: a texture behind everything (instead of the plain spec.background colour).
//
// Panels are MOVED into the room (append), never cloned, so ids, listeners and typed values stay.
// dispose() takes them out of the slots again and leaves them detached (not in the document) for the app to reuse.
// Titles and labels may be strings or { pl, en }.
// handle.open(station) opens at once and glides the camera meanwhile (for jump links); a click on a station mesh or
// toolbar button glides first and opens on arrival.
(function () {
  'use strict';
  const STATIONS = ['brief', 'data', 'method', 'experiment', 'results'];
  const EYE = 1.65, RADIUS = 0.3, SPEED = 3.2, PITCH_MAX = Math.PI / 3, LOOK_RATE = 0.005, PR_MAX = 1.5;
  const LABEL_PX = 34, LABEL_PX_FAR = 28; // station label height on screen (CSS px), near and far
  const TXT = {
    pl: { bar: 'Stanowiska', exit: 'Widok 2D', exitTitle: 'Przełączcie na zwykły widok strony', save: 'Zapisz plik', saveTitle: 'Pobierzcie plik zespołu', wide: 'Poszerz lub zwęź panel', full: 'Otwórz', fullTitle: 'Otwórzcie panel na pełnym ekranie', back: 'Wróć do pokoju', homeTitle: 'Zamknijcie panel i zobaczcie cały pokój ze stanowiskami', backTitle: 'Zamknijcie pełny ekran i wróćcie do pokoju 3D', close: 'Zamknij', prev: 'Poprzednie stanowisko', next: 'Następne stanowisko', back1: 'Wstecz', enter3d: 'Pokój 3D', enter3dTitle: 'Przejdźcie do pokoju 3D z tymi samymi stanowiskami', locked: 'Najpierw skończcie bieżące stanowisko: ', todo: 'Aby przejść dalej: ', doLabel: 'Do zrobienia', ready: 'Gotowe – możecie przejść dalej.', canvas: 'Pokój 3D. Stanowiska są też dostępne z paska przycisków.', opened: 'Otwarte stanowisko: ', arriveOpen: 'Otwórz zadanie', arriveBack: 'Wróć' },
    en: { bar: 'Stations', exit: '2D view', exitTitle: 'Switch to the plain page view', save: 'Save file', saveTitle: 'Download the team file', wide: 'Widen or narrow panel', full: 'Open', fullTitle: 'Open the panel full screen', back: 'Back to the room', homeTitle: 'Close the panel and see the whole room with its stations', backTitle: 'Leave full screen and return to the 3D room', close: 'Close', prev: 'Previous station', next: 'Next station', back1: 'Back', enter3d: '3D room', enter3dTitle: 'Go to the 3D room with the same stations', locked: 'Finish the current station first: ', todo: 'To go on: ', doLabel: 'To do', ready: 'Done – you can go on.', canvas: '3D room. The stations are also available from the button bar.', opened: 'Station opened: ', arriveOpen: 'Open task', arriveBack: 'Back' },
  };
  // The walk through a room: five stations in a fixed order. The guide at the bottom names the next one, the panel
  // says what to do at this one (opts.steps overrides the lines per station: { brief: 'text' | { pl, en }, ... }).
  const GUIDE = {
    pl: {
      zoomIn: 'Przybliżcie (kółko myszy lub +)', zoomOut: 'Oddalcie (kółko myszy lub -)', zoomAll: 'Pokażcie cały pokój', zoomBar: 'Widok pokoju',
      step: (n, t) => `Krok ${n} z ${t}`, start: 'Przejdźcie pięć stanowisk po kolei. Zacznijcie od pierwszego.', next: 'Dalej:', go: 'Otwórzcie', finish: 'Zamknijcie',
      done: 'Wszystkie stanowiska odwiedzone. Wrócicie do każdego z paska u góry.', seen: 'odwiedzone', nextMark: 'następne',
      tip: 'Możecie też chodzić: WASD / strzałki, przeciągnijcie, żeby się rozejrzeć.',
      steps: { brief: 'Przeczytajcie zadanie: co system ma robić i na jakich danych.', data: 'Obejrzyjcie dane, na których pracuje system.', method: 'Zobaczcie, jak powstaje rozwiązanie: z czego je zbudujecie.', experiment: 'Zbudujcie pierwszą wersję, uruchomcie ją i zapiszcie wynik. Potem zmieniajcie po jednej rzeczy.', results: 'Obejrzyjcie zapisane eksperymenty i wynik końcowy.' },
    },
    en: {
      zoomIn: 'Zoom in (mouse wheel or +)', zoomOut: 'Zoom out (mouse wheel or -)', zoomAll: 'Show the whole room', zoomBar: 'Room view',
      step: (n, t) => `Step ${n} of ${t}`, start: 'Go through the five stations in order. Start with the first one.', next: 'Next:', go: 'Open', finish: 'Close',
      done: 'All stations visited. You can return to any of them from the bar at the top.', seen: 'visited', nextMark: 'next',
      tip: 'You can also walk: WASD / arrows, drag to look around.',
      steps: { brief: 'Read the brief: what the system should do and on what data.', data: 'Look at the data the system works on.', method: 'See how the solution is built: what you will make it from.', experiment: 'Build the first version, run it and save the result. Then change one thing at a time.', results: 'Look at your saved experiments and the final result.' },
    },
  };
  const builders = {};
  const live = new WeakMap(); // host -> handle, so a second mount into the same host disposes the first
  let uid = 0, supportedCache = null;

  function supported() {
    if (supportedCache !== null) return supportedCache;
    try {
      const c = document.createElement('canvas');
      // WebGL2 only: Three.js r170 refuses WebGL1, so offering 3D there would only end in an error and the fallback.
      const g = c.getContext('webgl2');
      supportedCache = !!g;
      const lose = g && g.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    } catch (e) { supportedCache = false; }
    return supportedCache;
  }

  // ---- room typeface ----
  // All text in the rooms is Raleway, from the page's font stylesheet. A canvas draws with whatever is loaded at
  // that moment, so the download starts here, and anything that drew text before the font arrived is drawn again
  // once it is in (whenFont). Without the font (offline, file:// without network) the text stays in system-ui.
  const FONT_SAMPLE = 'Aąćęłńóśźż0', fontWaiters = new Set();
  let fontPending = false, fontScope = null;
  // A mount collects the redraws registered while it builds (fontScope) and drops them on dispose, so a room that
  // is gone before the font arrives is neither kept alive nor redrawn.
  const whenFont = fn => { if (!fontPending) return; fontWaiters.add(fn); if (fontScope) fontScope.add(fn); };
  const fontScoped = (scope, fn) => { const prev = fontScope; fontScope = scope; try { return fn(); } finally { fontScope = prev; } };
  if (document.fonts && document.fonts.load) {
    fontPending = true;
    Promise.all([500, 600, 700, 800].map(w => document.fonts.load(`${w} 16px Raleway`, FONT_SAMPLE)))
      .then(r => r.some(faces => faces.length), () => false)
      .then(loaded => {
        fontPending = false; const run = [...fontWaiters]; fontWaiters.clear();
        if (loaded) run.forEach(fn => { try { fn(); } catch (e) { console.warn('Rooms: text redraw failed', e); } });
      });
  }

  // ---- kit: shared building helpers (rooms extend it) ----
  const kit = {
    // refont: false = the caller redraws for the late font itself.
    canvasTexture(w, h, draw, { repeat, refont = true } = {}) {
      const T = window.THREE, c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); let text = false;
      if (fontPending && refont) for (const k of ['fillText', 'strokeText']) g[k] = function (...a) { text = true; return CanvasRenderingContext2D.prototype[k].apply(this, a); };
      g.save(); draw(g, w, h); g.restore();
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
      if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
      if (text) whenFont(() => { g.clearRect(0, 0, w, h); g.save(); draw(g, w, h); g.restore(); t.needsUpdate = true; });
      return t;
    },
    // roughMap: [rx, ry] lays the shared smudge texture over the surface (rough is then the roughest value, the
    // smudges are glossier), so large surfaces do not shine evenly. bump: relief height taken from bumpMap (preferred,
    // non-color data) or from the colour map (grout lines, block joints, carpet pile).
    mat(color, { rough = 0.8, metal = 0, map, roughMap, bump, bumpMap } = {}) {
      const m = new window.THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, map: map || null });
      if (roughMap) m.roughnessMap = kit.tile(kit.tex.smudge(), roughMap[0], roughMap[1] == null ? roughMap[0] : roughMap[1]);
      if (bump && (bumpMap || map)) { m.bumpMap = bumpMap || map; m.bumpScale = bump; }
      return m;
    },
    box(parent, [w, h, d], [x, y, z], material) {
      const m = new window.THREE.Mesh(new window.THREE.BoxGeometry(w, h, d), material);
      m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
    },
    cyl(parent, r, h, [x, y, z], material) {
      const m = new window.THREE.Mesh(new window.THREE.CylinderGeometry(r, r, h, 24), material);
      m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
    },
    // Text on a canvas sprite (a light plate with a pointer). Starts 0.32 m tall; the engine rescales station labels every frame so
    // they keep a small, steady size on screen. userData.aspect = width / height.
    // n: a number badge in front (the station's place in the walk). userData.setState('next' | 'done' | 'locked' | ''):
    // next = a yellow plate, done = a green number and a green tick after the text, locked = a muted plate with a padlock.
    label(text, n) {
      const T = window.THREE, fs = 36, pad = 24, h = 72, R = 21, font = `600 ${fs}px Raleway, system-ui, sans-serif`;
      const probe = document.createElement('canvas').getContext('2d');
      let state = '';
      const make = () => { // the pill is as wide as its text, so a late font means a new canvas, not a redraw
        probe.font = font; const done = !!n && state === 'done', locked = state === 'locked', next = state === 'next';
        const TW = 30, TG = 14, LW = 26; // tick width / lock width and the gap before it
        const tw = Math.ceil(probe.measureText(text).width), x0 = n ? pad - 8 + R * 2 + 12 : pad;
        const w = tw + x0 + pad + (done ? TG + TW : locked ? TG + LW : 0);
        const ink = '#1c1917', M = 7, TAIL = 9, ph = h - M - TAIL; // margin for the soft shadow, the pointer under the plate
        const tex = kit.canvasTexture(w, h, g => {
          const plate = () => { const x0 = M, y0 = 3, x1 = w - M, y1 = y0 + ph - 3, r = ph / 2 - 2, c = w / 2; g.beginPath(); g.moveTo(x0 + r, y0); g.arcTo(x1, y0, x1, y1, r); g.arcTo(x1, y1, x0, y1, r); g.lineTo(c + 10, y1); g.lineTo(c, y1 + TAIL); g.lineTo(c - 10, y1); g.arcTo(x0, y1, x0, y0, r); g.arcTo(x0, y0, x1, y0, r); g.closePath(); };
          g.save(); g.shadowColor = 'rgba(28,25,23,.42)'; g.shadowBlur = 6; g.shadowOffsetY = 2; g.fillStyle = next ? '#FFD500' : locked ? '#EAE6E0' : '#ffffff'; plate(); g.fill(); g.restore();
          const cy = 3 + (ph - 3) / 2;
          if (n) {
            const cx = pad - 8 + R;
            g.fillStyle = next ? ink : done ? '#078342' : locked ? '#625B53' : ink; g.beginPath(); g.arc(cx, cy, R - 3, 0, Math.PI * 2); g.fill();
            // the digit centred on its own ink box (font metrics would put it off the circle's centre)
            g.fillStyle = '#ffffff'; g.font = `800 25px Raleway, system-ui, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
            const dm = g.measureText(String(n));
            g.fillText(String(n), cx - (dm.actualBoundingBoxRight - dm.actualBoundingBoxLeft) / 2, cy + (dm.actualBoundingBoxAscent - dm.actualBoundingBoxDescent) / 2);
          }
          g.font = font; g.fillStyle = locked ? '#524C45' : ink; g.textBaseline = 'middle'; g.fillText(text, x0, cy + 2);
          if (done) { const tx = x0 + tw + TG; g.strokeStyle = '#078342'; g.lineWidth = 6; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(tx + 2, cy + 1); g.lineTo(tx + 10, cy + 9); g.lineTo(tx + TW - 2, cy - 9); g.stroke(); }
          if (locked) {
            const lx = x0 + tw + TG + LW / 2;
            g.strokeStyle = '#625B53'; g.lineWidth = 4; g.lineCap = 'round';
            g.beginPath(); g.arc(lx, cy - 3, 7, Math.PI, 0, false); g.stroke();
            g.fillStyle = '#625B53'; g.beginPath(); g.roundRect(lx - 10, cy - 3, 20, 15, 4); g.fill();
            g.fillStyle = '#EAE6E0'; g.beginPath(); g.arc(lx, cy + 4, 2.5, 0, Math.PI * 2); g.fill();
          }
        }, { refont: false });
        return { tex, aspect: w / h };
      };
      const first = make();
      const s = new T.Sprite(new T.SpriteMaterial({ map: first.tex, depthTest: false, transparent: true }));
      s.scale.set(0.32 * first.aspect, 0.32, 1); s.renderOrder = 10; s.userData.aspect = first.aspect;
      const remake = () => { const old = s.material.map, m = make(); s.material.map = m.tex; old.dispose(); s.scale.x = s.scale.y * m.aspect; s.userData.aspect = m.aspect; };
      s.userData.setState = st => { if (st !== state) { state = st; remake(); } };
      whenFont(remake);
      return s;
    },
  };

  // ---- kit: realistic materials and building blocks (shared by the rooms) ----
  // Textures are drawn on canvases, deterministic (seeded) and cached per page: rooms share one image per kind and
  // take a clone with their own repeat via kit.tile(). Every texture is RepeatWrapping with repeat 1x1.
  const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const css = c => typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : c;
  const shade = (c, k) => { const n = parseInt(css(c).slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
  // sharedTex: the cached textures, used by every room of the page; a room's dispose leaves them for the next room.
  const texCache = new Map(), screenCache = new WeakMap(), sharedTex = new WeakSet();
  const cachedTex = (key, w, h, draw) => { let t = texCache.get(key); if (!t) { t = fontScoped(null, () => kit.canvasTexture(w, h, draw, { repeat: [1, 1] })); texCache.set(key, t); sharedTex.add(t); } return t; };
  // Per-pixel grain on our own canvas (never on a canvas holding an image, so file:// stays untainted).
  function grain(g, w, h, amt, r) {
    const img = g.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
  }
  // Draw fn(x, y) at every wrapped copy that touches the tile, so blotches repeat seamlessly.
  const wrap = (w, h, x, y, rad, fn) => { for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) if (x + ox > -rad && x + ox < w + rad && y + oy > -rad && y + oy < h + rad) fn(x + ox, y + oy); };
  function blotches(g, w, h, r, n, [r0, r1], tones) {
    for (let i = 0; i < n; i++) {
      const x = r() * w, y = r() * h, rad = r0 + r() * (r1 - r0), tone = tones[Math.floor(r() * tones.length)], a = 0.025 + r() * 0.06;
      wrap(w, h, x, y, rad, (cx, cy) => { const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad); gr.addColorStop(0, `rgba(${tone},${a})`); gr.addColorStop(1, `rgba(${tone},0)`); g.fillStyle = gr; g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2); });
    }
  }

  const tex = {
    // Power-floated concrete: soft mottling, aggregate specks, a few hairline cracks. One tile is about 2 m.
    concrete: () => cachedTex('concrete', 512, 512, (g, w, h) => {
      const r = rng(11);
      g.fillStyle = '#8e8c87'; g.fillRect(0, 0, w, h);
      blotches(g, w, h, r, 90, [30, 130], ['52,50,46', '196,194,186', '120,110,96']);
      for (let i = 0; i < 2600; i++) { const v = r() < 0.5 ? 40 : 210; g.fillStyle = `rgba(${v},${v},${v - 6},${0.08 + r() * 0.2})`; g.fillRect(r() * w, r() * h, 1 + r() * 1.6, 1 + r() * 1.6); }
      g.lineWidth = 1;
      for (let i = 0; i < 2; i++) {
        let x = r() * w, y = r() * h; g.strokeStyle = `rgba(40,38,34,${0.1 + r() * 0.12})`; g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 14; k++) { x += (r() - 0.5) * 22; y += 4 + r() * 10; g.lineTo(x, y); } g.stroke();
      }
      grain(g, w, h, 18, r);
    }),
    // Square floor or wall tiles with grout, each tile a slightly different shade. 4x4 tiles per image.
    tiles: (color = '#9b5b45') => cachedTex('tiles:' + css(color), 512, 512, (g, w, h) => {
      const r = rng(23), n = 4, s = w / n;
      g.fillStyle = shade(color, 0.62); g.fillRect(0, 0, w, h);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        g.fillStyle = shade(color, 0.9 + r() * 0.2); g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
        g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(i * s + 3, j * s + 3, s - 6, 3); g.fillRect(i * s + 3, j * s + 3, 3, s - 6);
        g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(i * s + 3, j * s + s - 6, s - 6, 3);
      }
      blotches(g, w, h, r, 40, [20, 70], ['40,30,25', '230,225,215']);
      grain(g, w, h, 16, r);
    }),
    // Brushed stainless: fine streaks along u.
    brushedSteel: () => cachedTex('steel', 512, 512, (g, w, h) => {
      const r = rng(31);
      g.fillStyle = '#b4b8bb'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 5200; i++) {
        const y = r() * h, x = r() * w, len = 30 + r() * 260, v = r() < 0.5 ? 255 : 70;
        g.strokeStyle = `rgba(${v},${v},${v},${0.025 + r() * 0.05})`; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
        if (x + len > w) { g.beginPath(); g.moveTo(x - w, y); g.lineTo(x + len - w, y); g.stroke(); }
      }
      blotches(g, w, h, r, 14, [40, 120], ['90,94,98', '235,238,240']);
      grain(g, w, h, 8, r);
    }),
    // Painted concrete blockwork (390x190 mm blocks): 4 blocks wide, 8 courses tall = 1.6 x 1.6 m per image.
    paintedWall: (color = '#e7e4dc') => cachedTex('wall:' + css(color), 512, 512, (g, w, h) => {
      const r = rng(41), bw = w / 4, bh = h / 8;
      g.fillStyle = css(color); g.fillRect(0, 0, w, h);
      blotches(g, w, h, r, 26, [20, 80], ['90,90,85', '255,255,255']);
      g.fillStyle = shade(color, 0.86);
      for (let row = 0; row < 8; row++) {
        g.fillRect(0, row * bh, w, 3);
        const off = row % 2 ? bw / 2 : 0;
        for (let c = 0; c <= 4; c++) g.fillRect((c * bw + off) % w - 1, row * bh, 3, bh);
      }
      g.fillStyle = 'rgba(255,255,255,.18)';
      for (let row = 0; row < 8; row++) g.fillRect(0, row * bh + 3, w, 1);
      for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.08})`; g.fillRect(r() * w, r() * h, 1.5, 1.5); }
      grain(g, w, h, 10, r);
    }),
    // Corrugated cardboard (kraft): fibres, faint flutes along v.
    cardboard: () => cachedTex('cardboard', 256, 256, (g, w, h) => {
      const r = rng(53);
      g.fillStyle = '#b48a58'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 6) { g.fillStyle = 'rgba(80,50,20,.05)'; g.fillRect(x, 0, 2, h); }
      blotches(g, w, h, r, 30, [15, 60], ['90,60,30', '220,190,140']);
      g.lineWidth = 1;
      for (let i = 0; i < 260; i++) { const x = r() * w, y = r() * h; g.strokeStyle = `rgba(70,45,20,${0.06 + r() * 0.1})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 14, y + (r() - 0.5) * 14); g.stroke(); }
      grain(g, w, h, 14, r);
    }),
    // Ribbed steel cladding (sandwich panel), ribs along v every 1/8 of the image.
    cladding: (color = '#d9dcdd') => cachedTex('clad:' + css(color), 256, 256, (g, w, h) => {
      const r = rng(61), p = w / 8;
      g.fillStyle = css(color); g.fillRect(0, 0, w, h);
      for (let i = 0; i < 8; i++) {
        const gr = g.createLinearGradient(i * p, 0, i * p + p, 0);
        gr.addColorStop(0, 'rgba(0,0,0,.16)'); gr.addColorStop(0.18, 'rgba(255,255,255,.14)'); gr.addColorStop(0.3, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.04)');
        g.fillStyle = gr; g.fillRect(i * p, 0, p, h);
      }
      blotches(g, w, h, r, 20, [20, 70], ['0,0,0', '255,255,255']);
      grain(g, w, h, 8, r);
    }),
    // Yellow and black hazard stripes at 45 degrees (column guards, machine edges, kerbs).
    hazard: () => cachedTex('hazard', 128, 128, (g, w, h) => {
      const r = rng(71);
      g.fillStyle = '#f2c200'; g.fillRect(0, 0, w, h); g.fillStyle = '#1c1b19';
      for (let k = -2; k < 4; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64 + 32, 0); g.lineTo(k * 64 + 32 + h, h); g.lineTo(k * 64 + h, h); g.closePath(); g.fill(); }
      blotches(g, w, h, r, 16, [8, 30], ['60,50,30', '255,255,240']);
      grain(g, w, h, 14, r);
    }),
    // Stainless drain grating: slots across u.
    grate: () => cachedTex('grate', 128, 128, (g, w, h) => {
      g.fillStyle = '#9da2a5'; g.fillRect(0, 0, w, h); g.fillStyle = '#16191b';
      for (let x = 4; x < w; x += 16) g.fillRect(x, 6, 9, h - 12);
      g.fillStyle = 'rgba(255,255,255,.25)'; for (let x = 4; x < w; x += 16) g.fillRect(x + 9, 6, 2, h - 12);
    }),
    // Roughness variation (data, not colour): wiped patches, scuffs and streaks. Light = as rough as the material
    // says, dark = glossier. Tileable; lay it at a different repeat than the colour map so the two do not line up.
    smudge: () => {
      const t = cachedTex('smudge', 256, 256, (g, w, h) => {
        const r = rng(131);
        g.fillStyle = '#e2e2e2'; g.fillRect(0, 0, w, h);
        blotches(g, w, h, r, 46, [18, 80], ['70,70,70', '255,255,255', '110,110,110']);
        blotches(g, w, h, r, 10, [40, 110], ['40,40,40']);
        g.lineCap = 'round';
        for (let i = 0; i < 40; i++) {
          const x = r() * w, y = r() * h, a = r() * Math.PI, len = 20 + r() * 70, v = r() < 0.6 ? 90 : 250;
          g.strokeStyle = `rgba(${v},${v},${v},${0.05 + r() * 0.1})`; g.lineWidth = 2 + r() * 7;
          wrap(w, h, x, y, len, (cx, cy) => { g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); g.stroke(); });
        }
        grain(g, w, h, 14, r);
      });
      t.colorSpace = window.THREE.NoColorSpace;
      return t;
    },
    // A screen image: drawFn(g, w, h) draws it, texture.redraw() draws it again (for data, or an image that has
    // just loaded). Cached per drawFn.
    screen(drawFn, { w = 512, h = 320 } = {}) {
      let t = screenCache.get(drawFn);
      if (t) { whenFont(t.redraw); return t; } // a cached screen used by a new room: that room waits for the font too
      const T = window.THREE, c = document.createElement('canvas'); c.width = w; c.height = h;
      t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
      t.redraw = () => { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); drawFn(g, w, h, t); t.needsUpdate = true; };
      t.redraw(); screenCache.set(drawFn, t); sharedTex.add(t); whenFont(t.redraw);
      return t;
    },
    // A generic hall for reflections: bright ceiling strips, walls with a light band, darker floor (cube texture).
    env: () => {
      let t = texCache.get('env');
      if (t) return t;
      const T = window.THREE, mk = draw => { const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d'), 128); return c; };
      const wall = mk((g, s) => { const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, '#c9cbcc'); gr.addColorStop(0.45, '#9fa3a5'); gr.addColorStop(1, '#55534f'); g.fillStyle = gr; g.fillRect(0, 0, s, s); g.fillStyle = '#f4f6f8'; g.fillRect(10, 22, s - 20, 10); g.fillStyle = '#e8eef3'; g.fillRect(30, 40, 26, 22); g.fillRect(72, 40, 26, 22); });
      const ceil = mk((g, s) => { g.fillStyle = '#b8babb'; g.fillRect(0, 0, s, s); g.fillStyle = '#ffffff'; for (let i = 0; i < 4; i++) g.fillRect(12 + i * 30, 10, 8, s - 20); });
      const floor = mk((g, s) => { g.fillStyle = '#4a4946'; g.fillRect(0, 0, s, s); });
      t = new T.CubeTexture([wall, wall, ceil, floor, wall, wall]); t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true;
      texCache.set('env', t); sharedTex.add(t);
      return t;
    },
    // A safety sign (ISO 7010 look): kind 'warning' (yellow triangle), 'mandatory' (blue disc), 'fire' (red
    // square), 'exit' (green), 'info' (white plate), with optional text below the pictogram.
    sign: (kind, text = '', glyph = '') => cachedTex(`sign:${kind}:${text}:${glyph}`, 256, text ? 320 : 256, (g, w, h) => {
      g.fillStyle = kind === 'exit' ? '#0b8a3e' : '#fbfaf6'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4);
      const cx = w / 2, cy = 120;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (kind === 'warning') {
        g.fillStyle = '#1c1917'; g.beginPath(); g.moveTo(cx, 18); g.lineTo(cx + 112, 214); g.lineTo(cx - 112, 214); g.closePath(); g.fill();
        g.fillStyle = '#f7c600'; g.beginPath(); g.moveTo(cx, 42); g.lineTo(cx + 92, 202); g.lineTo(cx - 92, 202); g.closePath(); g.fill();
        g.fillStyle = '#1c1917'; g.font = '800 110px Raleway, system-ui, sans-serif'; g.fillText(glyph || '!', cx, 146);
      } else if (kind === 'mandatory') {
        g.fillStyle = '#1764ad'; g.beginPath(); g.arc(cx, cy, 100, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; g.font = '700 96px Raleway, system-ui, sans-serif'; g.fillText(glyph || 'i', cx, cy + 4);
      } else if (kind === 'fire') {
        g.fillStyle = '#c8102e'; g.fillRect(28, 20, w - 56, 200);
        g.fillStyle = '#fff'; g.beginPath(); g.ellipse(cx, 138, 30, 62, 0, 0, Math.PI * 2); g.fill(); g.fillRect(cx - 12, 52, 24, 26); g.fillRect(cx - 12, 58, 64, 10);
      } else if (kind === 'exit') {
        g.fillStyle = '#fff'; g.font = '800 120px Raleway, system-ui, sans-serif'; g.fillText(glyph || '→', cx + 50, cy);
        g.beginPath(); g.arc(cx - 60, 60, 18, 0, Math.PI * 2); g.fill(); g.lineWidth = 18; g.strokeStyle = '#fff'; g.lineCap = 'round';
        g.beginPath(); g.moveTo(cx - 66, 90); g.lineTo(cx - 80, 150); g.lineTo(cx - 40, 200); g.moveTo(cx - 80, 150); g.lineTo(cx - 110, 200); g.moveTo(cx - 100, 110); g.lineTo(cx - 40, 125); g.stroke();
      } else {
        g.fillStyle = '#1c1917'; g.font = '800 120px Raleway, system-ui, sans-serif'; g.fillText(glyph || '', cx, cy);
      }
      if (text) {
        g.fillStyle = kind === 'exit' ? '#fff' : '#1c1917'; let fs = 40; g.font = `700 ${fs}px Raleway, system-ui, sans-serif`;
        while (g.measureText(text).width > w - 24 && fs > 18) { fs -= 2; g.font = `700 ${fs}px Raleway, system-ui, sans-serif`; }
        g.fillText(text, cx, h - 50);
      }
    }),
  };

  // Planar box-projected UVs in world metres (perMetre repeats per metre), so a texture keeps its scale on every
  // face of every size. Works on any geometry with normals; call after positioning the vertices.
  function worldUV(geo, perMetre = 1, off = [0, 0, 0]) {
    const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      const x = p.getX(i) + off[0], y = p.getY(i) + off[1], z = p.getZ(i) + off[2];
      let u, v;
      if (ay >= ax && ay >= az) { u = x; v = z; } else if (ax >= az) { u = z; v = y; } else { u = x; v = y; }
      uv[i * 2] = u * perMetre; uv[i * 2 + 1] = v * perMetre;
    }
    geo.setAttribute('uv', new window.THREE.BufferAttribute(uv, 2));
    return geo;
  }
  // Merge indexed or non-indexed geometries (position, normal, uv) into one: one draw call for static clutter.
  function merge(geos) {
    const T = window.THREE, pos = [], nor = [], uv = [], idx = []; let base = 0;
    for (const g0 of geos) {
      const g = g0, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
      for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0); }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base); else for (let i = 0; i < p.count; i++) idx.push(i + base);
      base += p.count; g0.dispose();
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    out.setIndex(base > 65535 ? new T.Uint32BufferAttribute(idx, 1) : new T.Uint16BufferAttribute(idx, 1));
    out.computeBoundingSphere(); out.computeBoundingBox();
    return out;
  }

  Object.assign(kit, {
    rng, tex, worldUV, merge,
    // A clone of a cached texture with its own repeat (clones share the image: one upload).
    tile(t, rx = 1, ry = rx) { const c = t.clone(); c.wrapS = c.wrapT = window.THREE.RepeatWrapping; c.repeat.set(rx, ry); c.needsUpdate = true; return c; },
    // Static clutter that shares a material: add boxes, cylinders or any geometry, then done() gives ONE mesh.
    // { uv: perMetre } gives world-scaled box-projected UVs; otherwise each part keeps its own 0..1 UVs.
    batch(parent, material, { uv = 0, shadow = true, receive = true } = {}) {
      const T = window.THREE, parts = [], m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1);
      const put = (geo, [x, y, z], [rx, ry, rz] = [0, 0, 0], s) => { geo.applyMatrix4(m4.compose(new T.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), s ? new T.Vector3(...s) : one)); parts.push(geo); return api; };
      const api = {
        box: ([w, h, d], p, r) => put(new T.BoxGeometry(w, h, d), p, r),
        // A box with bevelled edges (they catch a highlight); for parts the viewer gets close to.
        rbox: ([w, h, d], p, r, radius = 0.015) => put(new T.RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 2, h / 2, d / 2)), p, r),
        cyl: (rt, rb, h, p, r, seg = 16, open = false) => put(new T.CylinderGeometry(rt, rb, h, seg, 1, open), p, r),
        // A cylinder from point a to point b.
        rod(a, b, rad, seg = 10) { const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), geo = new T.CylinderGeometry(rad, rad, d.length(), seg); geo.applyMatrix4(m4.compose(A.add(B).multiplyScalar(0.5), q.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()), one)); parts.push(geo); return api; },
        add: (geo, p = [0, 0, 0], r, s) => put(geo, p, r, s),
        get count() { return parts.length; },
        done() {
          if (!parts.length) return null;
          const geo = merge(parts); if (uv) worldUV(geo, uv);
          const mesh = new T.Mesh(geo, material); mesh.castShadow = shadow; mesh.receiveShadow = receive; parent.add(mesh); return mesh;
        },
      };
      return api;
    },
    // Call last, when the room is built: still meshes with the same look become one mesh, so a frame needs far fewer
    // draw calls. apart: groups that move, hide or belong to a station (merged only inside themselves) and single meshes
    // that change later (left alone). See-through meshes keep their own place, or they would sort wrongly.
    settle(root, apart = []) {
      const T = window.THREE, own = new Set(apart.filter(Boolean)), looks = new Map(), box = new T.Box3(); root.updateMatrixWorld(true);
      const id = t => (t ? t.uuid : ''), lookOf = m => {
        const sig = [m.type, m.color.getHex(), m.roughness, m.metalness, m.side, m.toneMapped, m.bumpScale, m.emissive ? m.emissive.getHex() * m.emissiveIntensity : '', id(m.map), id(m.roughnessMap), id(m.bumpMap), id(m.emissiveMap), id(m.envMap), id(m.normalMap), m.envMapIntensity, m.polygonOffset, m.alphaTest, m.depthWrite].join('|');
        if (!looks.has(sig)) looks.set(sig, m); return looks.get(sig);
      };
      const still = o => o.isMesh && !o.isInstancedMesh && !o.children.length && !own.has(o) && !Array.isArray(o.material) && (o.material.isMeshStandardMaterial || o.material.isMeshBasicMaterial) && !o.material.transparent && !o.material.vertexColors && !o.renderOrder && !Object.keys(o.userData).length && o.matrixWorld.determinant() > 0;
      for (const home of [root, ...own]) {
        if (home.isMesh) continue;
        const sets = new Map(), back = home.matrixWorld.clone().invert();
        const walk = o => { for (const c of o.children) { if (own.has(c) || !c.visible) continue; if (still(c)) {
          if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
          const m = lookOf(c.material), flat = box.copy(c.geometry.boundingBox).applyMatrix4(c.matrixWorld).max.y < 0.03, key = [m.uuid, c.castShadow, c.receiveShadow, flat].join(); // marks on the floor stay apart: they throw no contact shadow
          if (!sets.has(key)) sets.set(key, { m, list: [] }); sets.get(key).list.push(c);
        } else walk(c); } };
        walk(home);
        for (const { m, list } of sets.values()) {
          if (list.length < 2) continue;
          const one = new T.Mesh(merge(list.map(c => c.geometry.clone().applyMatrix4(back.clone().multiply(c.matrixWorld)))), m); one.castShadow = list[0].castShadow; one.receiveShadow = list[0].receiveShadow;
          for (const c of list) c.removeFromParent(); for (const c of list) c.geometry.dispose(); home.add(one);
        }
      }
    },
    // Many copies of one geometry: list of { p:[x,y,z], r:[rx,ry,rz], s:[sx,sy,sz] }.
    inst(parent, geo, material, list, { shadow = false, receive = true } = {}) {
      const T = window.THREE, im = new T.InstancedMesh(geo, material, list.length), m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler();
      list.forEach((it, i) => im.setMatrixAt(i, m4.compose(new T.Vector3(...it.p), q.setFromEuler(e.set(...(it.r || [0, 0, 0]))), new T.Vector3(...(it.s || [1, 1, 1])))));
      im.instanceMatrix.needsUpdate = true; im.castShadow = shadow; im.receiveShadow = receive; im.computeBoundingSphere(); parent.add(im); return im;
    },
    plane(parent, [w, h], [x, y, z], [rx, ry, rz], material) {
      const m = new window.THREE.Mesh(new window.THREE.PlaneGeometry(w, h), material);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.receiveShadow = true; parent.add(m); return m;
    },
    rbox(parent, [w, h, d], [x, y, z], material, radius = 0.03) {
      const T = window.THREE, m = new T.Mesh(new T.RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 2, h / 2, d / 2)), material);
      m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
    },
    // A station view that leaves room for the panel docked on the right: the station ends up left of centre
    // (shift = fraction of the viewing distance the aim point moves to the right). pos/target are [x, y, z].
    view(pos, target, shift = 0.3) {
      const dx = target[0] - pos[0], dz = target[2] - pos[2], len = Math.hypot(dx, dz) || 1;
      return { pos, target: [target[0] - dz / len * len * shift, target[1], target[2] + dx / len * len * shift] };
    },
    // Highlight by hand for non-station props (the engine already pulses station meshes): on = true, false or an
    // intensity. On a station mesh the engine's pulse overrides it every frame.
    glow(obj, on) {
      obj.traverse(o => {
        if (!o.isMesh) return;
        o.material = [].concat(o.material).map(m => {
          if (!m || !m.emissive) return m;
          // Own flag (not the engine's roomGlow): a station mesh lit by hand still gets the engine highlight.
          if (!m.userData.kitGlow) { m = m.clone(); m.userData.kitGlow = true; m.emissive.copy(m.color); if (m.map && !m.emissiveMap) m.emissiveMap = m.map; }
          m.emissiveIntensity = on === true ? 0.42 : on ? Number(on) : 0;
          return m;
        });
        if (o.material.length === 1) o.material = o.material[0];
      });
      return obj;
    },
    // A self-lit screen (unlit, not tone-mapped): mesh.userData.redraw() draws it again.
    screenPlane(parent, [w, h], [x, y, z], rotY, drawFn) {
      const T = window.THREE, px = 512, t = tex.screen(drawFn, { w: Math.round(px * Math.min(2, w / h)), h: Math.round(px * Math.min(2, w / h) * h / w) });
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t, toneMapped: false }));
      m.position.set(x, y, z); m.rotation.y = rotY || 0; m.userData.redraw = t.redraw; parent.add(m); return m;
    },
    // Give every standard material under obj the shared reflection map (steel and wet floors need something to reflect).
    envAll(obj, intensity = 1) {
      const env = tex.env();
      obj.traverse(o => { for (const m of [].concat(o.material || [])) if (m.isMeshStandardMaterial && !m.envMap) { m.envMap = env; m.envMapIntensity = intensity * (1 + 0.8 * m.metalness); } }); // metal is lit by its reflections alone
      return obj;
    },
    // Common fittings for any room.
    prop: {
      // Wall-mounted extinguisher with its sign above; (x, z) on the wall face, rotY faces the room.
      extinguisher(parent, [x, z], rotY, lang = 'pl') {
        const T = window.THREE, g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; parent.add(g);
        const red = kit.mat(0xc21a1a, { rough: 0.35, metal: 0.1 }), black = kit.mat(0x1a1a1a, { rough: 0.6 });
        kit.cyl(g, 0.085, 0.5, [0, 0.95, 0.12], red);
        kit.cyl(g, 0.05, 0.1, [0, 1.25, 0.12], black);
        kit.box(g, [0.12, 0.03, 0.03], [0.03, 1.32, 0.12], black);
        kit.box(g, [0.16, 0.04, 0.06], [0, 0.82, 0.04], black);
        kit.plane(g, [0.3, 0.3], [0, 1.65, 0.012], [0, 0, 0], new T.MeshStandardMaterial({ map: tex.sign('fire'), roughness: 0.6 }));
        return g;
      },
      // Green illuminated exit sign (unlit, so it glows).
      exitSign(parent, [x, y, z], rotY, lang = 'pl') {
        const T = window.THREE, word = lang === 'en' ? 'EXIT' : 'WYJŚCIE';
        const t = cachedTex('exit:' + word, 512, 200, (g, w, h) => {
          g.fillStyle = '#0b8a3e'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = 16;
          g.beginPath(); g.arc(70, 46, 15, 0, Math.PI * 2); g.fill();
          g.beginPath(); g.moveTo(64, 72); g.lineTo(52, 122); g.lineTo(84, 166); g.moveTo(52, 122); g.lineTo(26, 166); g.moveTo(34, 88); g.lineTo(92, 100); g.stroke();
          g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = '800 78px Raleway, system-ui, sans-serif'; g.fillText(word, 128, h / 2 + 4);
          g.font = '800 90px Raleway, system-ui, sans-serif'; g.textAlign = 'right'; g.fillText('\u2192', w - 18, h / 2);
        });
        const face = new T.MeshBasicMaterial({ map: t, toneMapped: false }), body = kit.mat(0xe8e8e8, { rough: 0.5 });
        const m = new T.Mesh(new T.BoxGeometry(0.5, 0.2, 0.05), [body, body, body, body, face, body]);
        m.position.set(x, y, z); m.rotation.y = rotY; parent.add(m); return m;
      },
      // A sign plate on a wall (use tex.sign).
      sign(parent, [w, h], [x, y, z], rotY, t) {
        return kit.plane(parent, [w, h], [x, y, z], [0, rotY, 0], new window.THREE.MeshStandardMaterial({ map: t, roughness: 0.55 }));
      },
      // EUR pallet (1.2 x 0.8 x 0.144 m) added to a batch b, at (x, z), turned rotY (0 or PI/2).
      pallet(b, [x, z], rotY = 0) {
        const c = Math.cos(rotY), s = Math.sin(rotY), at = (lx, y, lz) => [x + lx * c + lz * s, y, z - lx * s + lz * c];
        for (const lz of [-0.35, 0, 0.35]) b.box([1.2, 0.022, 0.1], at(0, 0.133, lz), [0, rotY, 0]);
        for (const lz of [-0.35, 0, 0.35]) b.box([1.2, 0.022, 0.1], at(0, 0.011, lz), [0, rotY, 0]);
        for (const lx of [-0.55, 0, 0.55]) for (const lz of [-0.35, 0, 0.35]) b.box([0.145, 0.078, 0.1], at(lx, 0.061, lz), [0, rotY, 0]);
        for (const lx of [-0.5, -0.25, 0.25, 0.5]) b.box([0.1, 0.022, 0.8], at(lx, 0.133, 0), [0, rotY, 0]);
      },
    },
  });

  // ---- kit: office and warehouse materials and props (Task 3) ----
  Object.assign(tex, {
    // Carpet tiles, 0.5 m each, 2x2 per image (1 m): fibre lines quarter-turned tile to tile, as laid in offices.
    carpet: (color = '#3e4a57') => cachedTex('carpet:' + css(color), 512, 512, (g, w, h) => {
      const r = rng(83), s = w / 2;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        g.fillStyle = shade(color, 0.94 + r() * 0.1); g.fillRect(i * s, j * s, s, s);
        const along = (i + j) % 2 === 0;
        for (let k = 0; k < 900; k++) {
          const a = r() * s, b = r() * s, len = 4 + r() * 10, v = r() < 0.5 ? 0 : 255;
          g.strokeStyle = `rgba(${v},${v},${v},${0.04 + r() * 0.07})`; g.lineWidth = 1.2; g.beginPath();
          if (along) { g.moveTo(i * s + a, j * s + b); g.lineTo(i * s + a + len, j * s + b); } else { g.moveTo(i * s + a, j * s + b); g.lineTo(i * s + a, j * s + b + len); }
          g.stroke();
        }
        g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(i * s, j * s, s, 1.5); g.fillRect(i * s, j * s, 1.5, s);
      }
      blotches(g, w, h, r, 24, [30, 110], ['0,0,0', '255,255,255']);
      grain(g, w, h, 26, r);
    }),
    // Smooth painted plaster (office walls): very soft mottling only. One image is about 2 m.
    plaster: (color = '#f1efe9') => cachedTex('plaster:' + css(color), 256, 256, (g, w, h) => {
      const r = rng(89);
      g.fillStyle = css(color); g.fillRect(0, 0, w, h);
      blotches(g, w, h, r, 30, [30, 90], ['120,115,105', '255,255,255']);
      grain(g, w, h, 6, r);
    }),
    // Suspended ceiling: 600 mm mineral tiles in a white T-bar grid, 2x2 per image (1.2 m).
    ceiling: () => cachedTex('ceiling', 512, 512, (g, w, h) => {
      const r = rng(97), s = w / 2;
      g.fillStyle = '#ecebe6'; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 2600; k++) { g.fillStyle = `rgba(90,88,80,${0.08 + r() * 0.16})`; g.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r()); }
      blotches(g, w, h, r, 12, [30, 90], ['150,148,140', '255,255,255']);
      for (let i = 0; i < 2; i++) { g.fillStyle = '#f7f7f4'; g.fillRect(i * s, 0, 7, h); g.fillRect(0, i * s, w, 7); g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(i * s + 7, 0, 2, h); g.fillRect(0, i * s + 7, w, 2); }
      grain(g, w, h, 8, r);
    }),
    // Wood veneer (desks, tables, doors): wavy grain along u. One image is about 1 m.
    wood: (color = '#c89a62') => cachedTex('wood:' + css(color), 512, 512, (g, w, h) => {
      const r = rng(101);
      g.fillStyle = css(color); g.fillRect(0, 0, w, h);
      for (let k = 0; k < 140; k++) {
        const y0 = r() * h, amp = 2 + r() * 6, f = 0.004 + r() * 0.01, ph = r() * 6, a = 0.04 + r() * 0.1, dark = r() < 0.7;
        g.strokeStyle = dark ? `rgba(90,55,25,${a})` : `rgba(255,235,200,${a * 0.8})`; g.lineWidth = 1 + r() * 2.5; g.beginPath();
        for (let x = 0; x <= w; x += 8) { const y = y0 + Math.sin(x * f * Math.PI * 2 + ph) * amp; x ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.stroke();
      }
      blotches(g, w, h, r, 10, [40, 120], ['120,80,40', '240,210,170']);
      grain(g, w, h, 10, r);
    }),
    // Furniture veneer: fine, nearly straight grain along u with a few darker bands. One image is about 1 m.
    veneer: (color = '#8f5d38') => cachedTex('veneer:' + css(color), 1024, 1024, (g, w, h) => {
      const r = rng(103); g.fillStyle = css(color); g.fillRect(0, 0, w, h);
      for (let k = 0; k < 9; k++) { const y = r() * h, b = 24 + r() * 70, gr = g.createLinearGradient(0, y - b, 0, y + b), c = r() < 0.65 ? '50,26,10' : '255,226,180'; gr.addColorStop(0, `rgba(${c},0)`); gr.addColorStop(0.5, `rgba(${c},${0.08 + r() * 0.1})`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(0, y - b, w, b * 2); }
      for (let k = 0; k < 420; k++) { const y = r() * h, d = (r() - 0.5) * 7; g.strokeStyle = r() < 0.72 ? `rgba(52,28,10,${0.05 + r() * 0.13})` : `rgba(255,232,196,${0.04 + r() * 0.09})`; g.lineWidth = 0.6 + r() * 1.5; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + d, w * 0.7, y - d, w, y); g.stroke(); }
      for (let k = 0; k < 700; k++) { g.fillStyle = `rgba(40,20,8,${0.1 + r() * 0.16})`; g.fillRect(r() * w, r() * h, 6 + r() * 20, 1); }
      grain(g, w, h, 6, r);
    }),
    // Sheet vinyl with coloured chips (service rooms, corridors). One image is about 2 m.
    vinyl: (color = '#a7aeb0') => cachedTex('vinyl:' + css(color), 512, 512, (g, w, h) => {
      const r = rng(107);
      g.fillStyle = css(color); g.fillRect(0, 0, w, h);
      blotches(g, w, h, r, 40, [30, 120], ['60,64,66', '235,238,240']);
      const chips = ['250,250,248', '70,74,78', '120,128,132', '200,190,170'];
      for (let k = 0; k < 3200; k++) { g.fillStyle = `rgba(${chips[Math.floor(r() * chips.length)]},${0.3 + r() * 0.4})`; g.fillRect(r() * w, r() * h, 1 + r() * 2.2, 1 + r() * 1.6); }
      grain(g, w, h, 10, r);
    }),
    // Oak herringbone, 16 x 16 plank widths per image (about 2 m): every plank has its own tone and grain, a dark joint
    // and a lit edge. Planks are 1 x 4 units; the pattern repeats every 8 units both ways.
    herringbone: (color = '#c8935a') => cachedTex('herring:' + css(color), 1024, 1024, (g, w, h) => {
      const r = rng(211), u = w / 16, n = 4;
      g.fillStyle = shade(color, 0.55); g.fillRect(0, 0, w, h);
      const plank = (x, y, pw, ph) => {
        const along = pw > ph, tone = 0.91 + r() * 0.17, grainN = 9, seed = [...Array(grainN)].map(() => [r(), r(), 0.05 + r() * 0.13, r()]);
        for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
          const X = x + ox, Y = y + oy; if (X > w || Y > h || X + pw < 0 || Y + ph < 0) continue;
          g.save(); g.beginPath(); g.rect(X + 1, Y + 1, pw - 2, ph - 2); g.clip();
          g.fillStyle = shade(color, tone); g.fillRect(X, Y, pw, ph);
          for (const [a, b, al, c] of seed) {
            g.strokeStyle = c < 0.7 ? `rgba(84,46,16,${al})` : `rgba(255,232,190,${al})`; g.lineWidth = 0.8 + b * 2.4; g.beginPath();
            if (along) { const yy = Y + a * ph; g.moveTo(X, yy); g.bezierCurveTo(X + pw * 0.3, yy + (b - 0.5) * 9, X + pw * 0.7, yy - (b - 0.5) * 9, X + pw, yy + (c - 0.5) * 5); }
            else { const xx = X + a * pw; g.moveTo(xx, Y); g.bezierCurveTo(xx + (b - 0.5) * 9, Y + ph * 0.3, xx - (b - 0.5) * 9, Y + ph * 0.7, xx + (c - 0.5) * 5, Y + ph); }
            g.stroke();
          }
          if (seed[0][3] > 0.86) { const kx = X + pw * (0.25 + seed[1][0] * 0.5), ky = Y + ph * (0.3 + seed[2][0] * 0.4); g.fillStyle = 'rgba(70,36,12,.5)'; g.beginPath(); g.ellipse(kx, ky, along ? 7 : 4, along ? 4 : 7, 0, 0, Math.PI * 2); g.fill(); }
          g.fillStyle = 'rgba(255,244,220,.28)'; g.fillRect(X + 1, Y + 1, pw - 2, 1.5); g.fillRect(X + 1, Y + 1, 1.5, ph - 2);
          g.restore();
        }
      };
      for (let k = 0; k < 16; k++) for (let m = 0; m < 2; m++) { const x = k + m * 8, y = k; plank(((x % 16) * u), y * u, n * u, u); plank((((x + n) % 16) * u), ((y + 1 - n + 16) % 16) * u, u, n * u); }
      blotches(g, w, h, r, 12, [80, 240], ['90,50,20', '255,236,200']);
    }),
    // Tongue-and-groove boards (wainscot), 8 boards per image, painted.
    boards: (color = '#a9cfe2') => cachedTex('boards:' + css(color), 512, 256, (g, w, h) => {
      const r = rng(223), p = w / 8;
      for (let i = 0; i < 8; i++) {
        g.fillStyle = shade(color, 0.95 + r() * 0.08); g.fillRect(i * p, 0, p, h);
        for (let k = 0; k < 7; k++) { const x = i * p + 5 + r() * (p - 10); g.strokeStyle = `rgba(0,0,0,${0.02 + r() * 0.03})`; g.lineWidth = 1 + r() * 2; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 4, h * 0.3, x - 4, h * 0.7, x, h); g.stroke(); }
        g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(i * p, 0, 2.5, h); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(i * p + 2.5, 0, 2, h);
      }
      grain(g, w, h, 6, r);
    }),
    // Woven upholstery: a finer, softer plush basket weave with gentle stitching feel. One image is about 0.25 m.
    weave: (color = '#2f7396') => cachedTex('weave:' + css(color), 256, 256, (g, w, h) => {
      const r = rng(227), s = 4;
      g.fillStyle = shade(color, 0.96); g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
        const over = (x / s + y / s) % 2 === 0; g.fillStyle = shade(color, (over ? 1.05 : 0.91) + (r() - 0.5) * 0.08); g.fillRect(x, y, s, s);
        g.fillStyle = 'rgba(0,0,0,.09)'; if (over) g.fillRect(x, y + s - 1, s, 1); else g.fillRect(x + s - 1, y, 1, s);
        g.fillStyle = 'rgba(255,255,255,.07)'; if (over) g.fillRect(x, y, s, 1); else g.fillRect(x, y, 1, s);
      }
      blotches(g, w, h, r, 18, [18, 60], ['0,0,0', '255,255,255']);
      grain(g, w, h, 10, r);
    }),
    // Dedicated non-color bump maps (linear data space) so painted surfaces get realistic relief without dark-colour dips.
    herringboneBump: () => {
      const t = cachedTex('herring-bump', 512, 512, (g, w, h) => {
        const u = w / 16, n = 4;
        g.fillStyle = '#383838'; g.fillRect(0, 0, w, h);
        const plank = (x, y, pw, ph) => {
          for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
            const X = x + ox, Y = y + oy; if (X > w || Y > h || X + pw < 0 || Y + ph < 0) continue;
            g.fillStyle = '#d4d4d4'; g.fillRect(X + 1.5, Y + 1.5, pw - 3, ph - 3);
            g.fillStyle = '#eaeaea'; g.fillRect(X + 2.5, Y + 2.5, pw - 5, ph - 5);
          }
        };
        for (let k = 0; k < 16; k++) for (let m = 0; m < 2; m++) { const x = k + m * 8, y = k; plank(((x % 16) * u), y * u, n * u, u); plank((((x + n) % 16) * u), ((y + 1 - n + 16) % 16) * u, u, n * u); }
      });
      t.colorSpace = window.THREE.NoColorSpace; return t;
    },
    weaveBump: () => {
      const t = cachedTex('weave-bump', 256, 256, (g, w, h) => {
        const s = 4; g.fillStyle = '#606060'; g.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
          const over = (x / s + y / s) % 2 === 0; g.fillStyle = over ? '#e8e8e8' : '#a8a8a8'; g.fillRect(x + 0.5, y + 0.5, s - 1, s - 1);
        }
      });
      t.colorSpace = window.THREE.NoColorSpace; return t;
    },
    braidedBump: () => {
      const t = cachedTex('braid-bump', 256, 256, (g, w, h) => {
        const c = w / 2, step = 7.5; g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        for (let R = c - 4, i = 0; R > 2; R -= step, i++) {
          const nSt = Math.max(6, Math.round(R * 2 * Math.PI / 8.5));
          g.fillStyle = '#404040'; g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.fill();
          for (let k = 0; k < nSt; k++) { const a = (k + (i % 2) * 0.5) / nSt * Math.PI * 2; g.save(); g.translate(c + Math.cos(a) * (R - step / 2), c + Math.sin(a) * (R - step / 2)); g.rotate(a + Math.PI / 2 + 0.55); g.fillStyle = '#eaeaea'; g.beginPath(); g.ellipse(0, 0, 4.6, 2.4, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
        }
      });
      t.colorSpace = window.THREE.NoColorSpace; return t;
    },
    // Cozy Scandinavian geometric woven area rug with subtle weave grain and fringed ends.
    geoRug: (base = '#f4efe2', a1 = '#2f7fae', a2 = '#f0b90b', a3 = '#e0674e') => cachedTex(`georug:${base}:${a1}:${a2}`, 512, 512, (g, w, h) => {
      const r = rng(307);
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      // subtle woven horizontal yarn ridges
      for (let y = 0; y < h; y += 3) { g.fillStyle = y % 6 ? 'rgba(0,0,0,.035)' : 'rgba(255,255,255,.04)'; g.fillRect(0, y, w, 1.5); }
      // outer framed border stripes
      g.strokeStyle = a1; g.lineWidth = 14; g.strokeRect(20, 20, w - 40, h - 40);
      g.strokeStyle = a2; g.lineWidth = 6; g.strokeRect(36, 36, w - 72, h - 72);
      // playful soft diamond trellis in the middle
      g.save(); g.beginPath(); g.rect(50, 50, w - 100, h - 100); g.clip();
      g.strokeStyle = 'rgba(47,127,174,.22)'; g.lineWidth = 5;
      const step = 68;
      for (let y = -step; y < h + step; y += step) for (let x = -step; x < w + step; x += step) {
        g.beginPath(); g.moveTo(x, y - step / 2); g.lineTo(x + step / 2, y); g.lineTo(x, y + step / 2); g.lineTo(x - step / 2, y); g.closePath(); g.stroke();
        g.fillStyle = ((x / step + y / step) % 2 === 0) ? a2 : a3;
        g.globalAlpha = 0.28; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
      }
      g.restore();
      // corner geometric tassels/ticks
      g.fillStyle = a1; for (const [x, y] of [[20, 20], [w - 40, 20], [20, h - 40], [w - 40, h - 40]]) g.fillRect(x, y, 20, 20);
      grain(g, w, h, 12, r);
    }),
    // Crisp mechanical keyboard keycap plate (top face UV).
    keyboard: () => cachedTex('keyboard', 512, 192, (g, w, h) => {
      g.fillStyle = '#252a32'; g.fillRect(0, 0, w, h);
      const rows = [
        [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5],
        [1.3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.2],
        [1.6, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.9],
        [1.9, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.2],
        [1.2, 1.2, 1.2, 6.2, 1.2, 1.2, 1.2, 1.2],
      ];
      const pad = 12, gap = 5, rh = (h - pad * 2 - gap * (rows.length - 1)) / rows.length;
      rows.forEach((row, ri) => {
        const sum = row.reduce((a, b) => a + b, 0), kw = (w - pad * 2 - gap * (row.length - 1)) / sum;
        let x = pad; const y = pad + ri * (rh + gap);
        row.forEach((u, ci) => {
          const bw = kw * u;
          const isEsc = ri === 0 && ci === 0, isEnter = ri === 2 && ci === row.length - 1, isSpace = ri === 4 && ci === 3;
          g.fillStyle = isEsc ? '#e03a2f' : isEnter ? '#1f6fae' : isSpace ? '#f8f5ec' : '#ebe8df';
          g.beginPath(); g.roundRect(x, y, bw, rh, 4); g.fill();
          g.fillStyle = isEsc || isEnter ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.65)';
          g.beginPath(); g.roundRect(x + 2, y + 1.5, bw - 4, rh * 0.65, 3); g.fill();
          if (!isSpace) { g.fillStyle = isEsc || isEnter ? 'rgba(255,255,255,.75)' : 'rgba(40,44,52,.35)'; g.fillRect(x + 6, y + 6, Math.min(12, bw * 0.35), 3); }
          x += bw + gap;
        });
      });
    }),
    // A round braided rug seen from above (transparent outside the circle), richer thick toy-like rings.
    braided: (color = '#1E8FC2') => cachedTex('braid:' + css(color), 512, 512, (g, w, h) => {
      const r = rng(229), c = w / 2, step = 15; g.clearRect(0, 0, w, h);
      for (let R = c - 8, i = 0; R > 4; R -= step, i++) {
        const cream = i === 1 || i === 4 || i === 5, bright = i === 2, base = cream ? '#fbf4e2' : bright ? shade(color, 1.15) : css(color), nSt = Math.max(6, Math.round(R * 2 * Math.PI / 17));
        g.fillStyle = shade(base, 0.72); g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.fill();
        for (let k = 0; k < nSt; k++) { const a = (k + (i % 2) * 0.5) / nSt * Math.PI * 2; g.save(); g.translate(c + Math.cos(a) * (R - step / 2), c + Math.sin(a) * (R - step / 2)); g.rotate(a + Math.PI / 2 + 0.55); g.fillStyle = shade(base, 0.92 + r() * 0.18); g.beginPath(); g.ellipse(0, 0, 9.5, 5.2, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); g.ellipse(0, -1.6, 5, 1.6, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
      }
      g.strokeStyle = 'rgba(255,255,255,.32)'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, c - 10, 0, Math.PI * 2); g.stroke();
    }),
    // Plain drawing paper: fibres and a warm tone (the look of a station that is still locked).
    drawingPaper: () => cachedTex('drawpaper', 256, 256, (g, w, h) => {
      const r = rng(233); g.fillStyle = '#f6f1e6'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) { const x = r() * w, y = r() * h, a = r() * Math.PI; g.strokeStyle = `rgba(120,100,70,${0.04 + r() * 0.08})`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g.stroke(); }
      grain(g, w, h, 9, r);
    }),
    // Cork pinboard.
    cork: () => cachedTex('cork', 256, 256, (g, w, h) => {
      const r = rng(109);
      g.fillStyle = '#b8895a'; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 4200; k++) { const v = r(); g.fillStyle = v < 0.5 ? `rgba(110,70,35,${0.2 + r() * 0.3})` : `rgba(225,190,140,${0.2 + r() * 0.3})`; g.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r() * 2.5); }
      grain(g, w, h, 12, r);
    }),
  });

  // The robot the team steers in a zoom room (about 1.2 m tall, faces +z). pose(dt, { moving, cheer, still, boop, sprint, lookYaw }) animates it.
  kit.robot = () => {
    const T = window.THREE, g = new T.Group(), body = new T.Group(), head = new T.Group(); g.add(body); body.add(head); head.position.y = 0.86;
    const white = kit.mat(0xfdfbf6, { rough: 0.24 }), yel = kit.mat(0xffcc10, { rough: 0.28 }), ink = kit.mat(0x23252d, { rough: 0.36 }), steel = kit.mat(0xcdd3d8, { rough: 0.24, metal: 0.82 }), red = kit.mat(0xf03830, { rough: 0.22 }), blue = kit.mat(0x1f6fae, { rough: 0.32 });
    const glassMat = new T.MeshStandardMaterial({ color: 0x1e222b, roughness: 0.08, metalness: 0.2 });
    kit.rbox(body, [0.43, 0.41, 0.33], [0, 0.44, 0], yel, 0.13); kit.rbox(body, [0.3, 0.055, 0.24], [0, 0.66, 0], ink, 0.025);
    kit.rbox(body, [0.45, 0.055, 0.35], [0, 0.295, 0], ink, 0.025);
    // cute backpack with battery charge bar LEDs
    kit.rbox(body, [0.28, 0.26, 0.11], [0, 0.46, -0.19], blue, 0.045);
    const ledCols = [0x39e58c, 0x39e58c, 0xffe04a], packLeds = ledCols.map((c, i) => { const m = new T.Mesh(new T.BoxGeometry(0.052, 0.028, 0.014), new T.MeshBasicMaterial({ color: c, toneMapped: false })); m.position.set(0, 0.41 + i * 0.052, -0.246); body.add(m); return m; });
    // head with glossy visor screen, glowing expressive eyes, rosy cheeks, ear cups & springy antenna beacon
    kit.rbox(head, [0.57, 0.43, 0.43], [0, 0.02, 0], white, 0.16); kit.rbox(head, [0.47, 0.29, 0.05], [0, 0.01, 0.196], glassMat, 0.03);
    for (const x of [-1, 1]) { const e = kit.cyl(head, 0.078, 0.055, [x * 0.295, 0.02, 0], steel); e.rotation.z = Math.PI / 2; const c = kit.cyl(head, 0.042, 0.068, [x * 0.295, 0.02, 0], blue); c.rotation.z = Math.PI / 2; }
    const glow = new T.MeshBasicMaterial({ color: 0x86f3ff, toneMapped: false }), cheekMat = new T.MeshBasicMaterial({ color: 0xff8fa3, transparent: true, opacity: 0.72, toneMapped: false });
    const eyes = [-0.1, 0.1].map(x => { const e = new T.Mesh(new T.CapsuleGeometry(0.028, 0.042, 4, 12), glow); e.position.set(x, 0.038, 0.224); e.scale.z = 0.24; head.add(e); return e; });
    const cheeks = [-0.165, 0.165].map(x => { const c = new T.Mesh(new T.CircleGeometry(0.026, 16), cheekMat); c.position.set(x, -0.028, 0.224); head.add(c); return c; });
    const smile = new T.Mesh(new T.TorusGeometry(0.046, 0.0095, 8, 20, Math.PI), glow); smile.position.set(0, -0.035, 0.224); smile.rotation.z = Math.PI; head.add(smile);
    const ant = new T.Group(); ant.position.set(0, 0.22, 0); head.add(ant);
    kit.cyl(ant, 0.028, 0.028, [0, 0.014, 0], ink); kit.cyl(ant, 0.013, 0.13, [0, 0.08, 0], steel);
    const beaconMat = new T.MeshStandardMaterial({ color: 0xff4238, emissive: 0xff4238, emissiveIntensity: 0.35, roughness: 0.18 });
    const ball = new T.Mesh(new T.SphereGeometry(0.056, 20, 14), beaconMat); ball.position.y = 0.165; ball.castShadow = true; ant.add(ball);
    // badge on chest + shoulder collars + rounded sneaker shoes + clipboard
    const badge = kit.plane(body, [0.155, 0.105], [0.08, 0.495, 0.168], [0, 0, 0], kit.mat(0xffffff, { map: kit.canvasTexture(192, 128, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#1f5f9e'; c.fillRect(0, 0, w, 40); c.fillStyle = '#ffd500'; c.beginPath(); c.ellipse(w / 2, 20, 56, 15, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#1c1917'; c.textAlign = 'center'; c.font = '800 22px Raleway, system-ui'; c.fillText('RYBEX', w / 2, 28); c.font = '800 40px Raleway, system-ui'; c.fillText('R-01', w / 2, 96); }), rough: 0.35 })); badge.castShadow = false;
    const limb = (x, y, h, mat, foot) => {
      const p = new T.Group(); p.position.set(x, y, 0); body.add(p);
      if (!foot) { const sh = new T.Mesh(new T.SphereGeometry(0.068, 14, 12), steel); sh.castShadow = true; p.add(sh); }
      kit.rbox(p, [foot ? 0.13 : 0.1, h, foot ? 0.14 : 0.12], [0, -h / 2, 0], mat, 0.045);
      if (foot) { kit.rbox(p, [0.165, 0.06, 0.24], [0, -h + 0.032, 0.032], ink, 0.028); kit.rbox(p, [0.175, 0.028, 0.25], [0, -h - 0.008, 0.032], white, 0.012); }
      else kit.rbox(p, [0.122, 0.095, 0.14], [0, -h, 0], ink, 0.042);
      return p;
    };
    const legs = [-0.115, 0.115].map(x => limb(x, 0.27, 0.23, steel, true)), arms = [-0.275, 0.275].map(x => limb(x, 0.58, 0.24, white, false));
    const clip = new T.Group(); clip.position.set(0.02, -0.25, 0.11); clip.rotation.set(-1.15, 0, 0.12); arms[1].add(clip);
    kit.rbox(clip, [0.195, 0.014, 0.255], [0, 0, 0], kit.mat(0x9a6233, { rough: 0.52 }), 0.005); kit.box(clip, [0.168, 0.005, 0.212], [0, 0.009, 0.01], kit.mat(0xfdfcf7, { rough: 0.85 })); kit.rbox(clip, [0.072, 0.018, 0.03], [0, 0.014, -0.105], steel, 0.005);
    g.traverse(o => { if (o.isMesh && o.material !== glow && o.material !== cheekMat) o.castShadow = true; });
    let t = 0, sw = 0, blink = 2.4, prevMove = false, popSq = 0;
    return { group: g, body, get jumpY() { return Math.max(0, body.position.y); }, pose(dt, { moving = false, cheer = 0, still = false, boop = 0, sprint = false, lookYaw = 0 } = {}) {
      if (still) { arms[1].rotation.x = -0.75; return; }
      const rate = sprint ? 17.5 : 13;
      if (moving && !prevMove) popSq = 1; prevMove = moving;
      popSq = Math.max(0, popSq - dt * 4.2);
      t += dt; sw += ((moving ? 1 : 0) - sw) * Math.min(1, dt * 10); blink -= dt; if (blink < 0) blink = 2.2 + (t * 7.3 % 1) * 2.6;
      const k = Math.sin(t * rate) * sw, up = Math.min(1, Math.max(cheer * 2.2, boop * 2.6));
      const jumpH = Math.abs(Math.sin(cheer * 9.4)) * 0.34 * Math.min(1, cheer * 2.2) + Math.sin(Math.min(1, boop) * Math.PI) * 0.36;
      legs[0].rotation.x = k * (sprint ? 0.95 : 0.78); legs[1].rotation.x = -k * (sprint ? 0.95 : 0.78);
      arms[0].rotation.x = -k * (sprint ? 0.92 : 0.72) - up * 2.8; arms[1].rotation.x = -0.75 - up * 1.95; arms[0].rotation.z = -up * 0.3;
      body.position.y = Math.abs(Math.cos(t * rate)) * (sprint ? 0.055 : 0.038) * sw + jumpH;
      body.rotation.x = sw * (sprint ? 0.16 : 0.075);
      body.rotation.z = Math.sin(t * rate) * (sprint ? 0.065 : 0.048) * sw;
      const sq = Math.sin(popSq * Math.PI) * 0.1 + (boop > 0 ? Math.sin(boop * Math.PI * 2) * 0.08 * boop : 0);
      body.scale.set(1 - sq * 0.45, 1 + sq * 0.65, 1 - sq * 0.45);
      const idleLook = Math.sin(t * 0.9) * 0.18 * (1 - sw);
      head.rotation.y += ((lookYaw || idleLook) - head.rotation.y) * Math.min(1, dt * 6);
      head.rotation.z = -Math.sin(t * rate) * 0.035 * sw;
      head.position.y = 0.86 + Math.sin(t * 2.2) * 0.01;
      ant.rotation.x = -sw * (sprint ? 0.38 : 0.18) + Math.sin(t * 6) * 0.08;
      ant.rotation.z = Math.sin(t * 5.2) * 0.12 * (0.4 + up);
      beaconMat.emissive.setHex(up > 0.2 ? 0xffd500 : moving ? 0xff922b : 0xff4238);
      beaconMat.emissiveIntensity = 0.28 + (up > 0.2 ? 0.65 : 0.2 * (0.5 + 0.5 * Math.sin(t * 4.5)));
      const happy = up > 0.25;
      eyes.forEach(e => { e.scale.y = blink < 0.12 ? 0.12 : happy ? 0.42 : 1; e.scale.x = happy ? 1.25 : 1; });
      cheeks.forEach(c => { c.material.opacity = happy ? 0.95 : 0.6; });
      packLeds.forEach((m, i) => { m.material.color.setHex(Math.sin(t * 4 + i * 1.4) > -0.25 || moving ? ledCols[i] : 0x1b3a3a); });
    } };
  };

  // Local placement helper for props: a point (lx, y, lz) in a frame at (x, z) turned rotY.
  const frameAt = (x, z, rotY) => { const c = Math.cos(rotY), s = Math.sin(rotY); return (lx, y, lz) => [x + lx * c + lz * s, y, z - lx * s + lz * c]; };
  Object.assign(kit, { frameAt });
  // Painted pot and leaf materials for kit.prop.plant. Pot atlas: three styles stacked (cream with a coral wave and a blue
  // zigzag, terracotta with a cream band, mustard with a dark band), each with dark soil in its top tenth. Leaf atlas
  // columns: snake blade (banded dark green, pale midrib), broad leaf (veined, light tip), brown stem swatch.
  kit.plantMaterials = () => {
    const T = window.THREE;
    const potTex = cachedTex('plant-pot', 512, 768, (c, w, h) => {
      const cell = h / 3, sty = [['#f3ecdf', '#292824', '#d4765f', '#7d93ab'], ['#c5683f', '#7d3a21', '#f0dcc0', '#e9b48a'], ['#e8b923', '#3b3320', '#2b3a44', '#fff3c4']];
      sty.forEach(([bg, ink, a1, a2], s) => {
        const y0 = (2 - s) * cell;   // v = s/3 sits at the canvas bottom
        c.fillStyle = bg; c.fillRect(0, y0, w, cell);
        c.fillStyle = '#2d2219'; c.fillRect(0, y0, w, cell * 0.1);   // soil and rim (top tenth)
        c.strokeStyle = ink; c.lineWidth = 2; for (const f of [0.3, 0.5, 0.82]) { c.beginPath(); c.moveTo(0, y0 + cell * f); c.lineTo(w, y0 + cell * f); c.stroke(); }
        c.strokeStyle = a1; c.lineWidth = 5; c.beginPath(); for (let x = 0; x <= w; x += 4) c.lineTo(x, y0 + cell * 0.66 + Math.sin(x / 18) * 7); c.stroke();
        c.strokeStyle = a2; c.lineWidth = 4; c.beginPath(); for (let x = 0; x <= w; x += 16) c.lineTo(x, y0 + cell * ((x / 16) % 2 ? 0.34 : 0.44)); c.stroke();
      });
    });
    const leafTex = cachedTex('plant-leaf', 320, 320, (c, w, h) => {
      c.fillStyle = '#4a3b2c'; c.fillRect(w * 0.8, 0, w * 0.2, h);   // stem swatch
      // snake blade (u 0..0.4): dark base to a paler tip, cross bands, pale midrib, a yellow-green edge
      let g = c.createLinearGradient(0, h, 0, 0); g.addColorStop(0, '#244d2c'); g.addColorStop(0.6, '#3b7437'); g.addColorStop(1, '#6e9a4c');
      c.fillStyle = g; c.fillRect(0, 0, w * 0.4, h);
      c.strokeStyle = 'rgba(15,50,25,.35)'; c.lineWidth = 3;
      for (let y = 6; y < h; y += 14) { c.beginPath(); for (let x = 0; x <= w * 0.4; x += 4) c.lineTo(x, y + Math.sin(x / 6 + y) * 4); c.stroke(); }
      c.fillStyle = 'rgba(200,225,150,.55)'; c.fillRect(0, 0, 5, h); c.fillRect(w * 0.4 - 5, 0, 5, h); c.fillRect(w * 0.2 - 2, 0, 4, h);
      // broad leaf (u 0.4..0.8): glossy green, midrib and herringbone veins, lighter tip
      const x0 = w * 0.4, bw = w * 0.4;
      g = c.createLinearGradient(0, h, 0, 0); g.addColorStop(0, '#1f5a2e'); g.addColorStop(1, '#4f8f45'); c.fillStyle = g; c.fillRect(x0, 0, bw, h);
      c.strokeStyle = 'rgba(210,235,170,.75)'; c.lineWidth = 4; c.beginPath(); c.moveTo(x0 + bw / 2, 0); c.lineTo(x0 + bw / 2, h); c.stroke();
      c.lineWidth = 2; c.strokeStyle = 'rgba(190,225,150,.5)';
      for (let y = 20; y < h; y += 22) for (const sx of [-1, 1]) { c.beginPath(); c.moveTo(x0 + bw / 2, h - y); c.quadraticCurveTo(x0 + bw / 2 + sx * bw * 0.3, h - y - 8, x0 + bw / 2 + sx * bw * 0.48, h - y - 30); c.stroke(); }
      c.fillStyle = 'rgba(0,0,0,.08)'; for (let i = 0; i < 40; i++) c.fillRect(x0 + (i * 37 % bw), (i * 53) % h, 3, 3);
    });
    const leaf = kit.mat(0xffffff, { map: leafTex, rough: 0.5 }); leaf.side = T.DoubleSide;
    return { pot: kit.mat(0xffffff, { map: potTex, rough: 0.45 }), leaf };
  };

  // Painted scenery for the view outside a window (drawn on a 2d canvas, deterministic from the seeded rng r).
  // sky: a vertical gradient to a hazy horizon plus soft cumulus clouds (radial puffs). treeLine: rows of trees from
  // the far haze (pale, bluish) to the near row (dark, highlighted on the sun side), each a trunk and a cluster of
  // overlapping canopy discs, every few trees a conifer. Rows run far to near so nearer trees hide the farther ones;
  // y0 is the ground line where the trunks stand.
  const paint = {
    sky(c, w, h, r, { top = '#8fbbe0', horizon = '#eef3f5', to = 0.6, clouds = 8 } = {}) {
      const gr = c.createLinearGradient(0, 0, 0, h * to); gr.addColorStop(0, top); gr.addColorStop(1, horizon);
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      for (let i = 0; i < clouds; i++) {
        const cx = r() * w, cy = h * to * (0.12 + r() * 0.55), cw = 70 + r() * 150 * (w / 1536 + 0.4);
        for (let k = 0; k < 7; k++) {
          const px = cx + (k - 3) * cw * 0.22 + (r() - 0.5) * 20, py = cy - Math.sin(k / 6 * Math.PI) * cw * 0.1, pr = cw * (0.16 + r() * 0.14);
          const g2 = c.createRadialGradient(px, py - pr * 0.2, pr * 0.1, px, py, pr);
          g2.addColorStop(0, 'rgba(255,255,255,.95)'); g2.addColorStop(0.7, 'rgba(255,255,255,.55)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = g2; c.beginPath(); c.arc(px, py, pr, 0, Math.PI * 2); c.fill();
        }
      }
    },
    treeLine(c, w, h, y0, r, { rows = 3, size = 1, from = 0, to = w, step = 1 } = {}) {
      const tones = [['#9db5a8', '#b6cbbd'], ['#5f8a63', '#7ea77c'], ['#3d6b45', '#5b8d58']];   // far .. near: [body, sunlit]
      for (let row = 0; row < rows; row++) {
        const k = rows === 1 ? 2 : Math.round(row / (rows - 1) * 2), [body, lit] = tones[k];
        const sc = (0.55 + row * 0.3) * size * h * 0.11, gap = sc * (1.25 / step), base = y0 - (rows - 1 - row) * h * 0.006;
        for (let x = from - r() * gap; x < to + gap; x += gap * (0.8 + r() * 0.5)) {
          const th = sc * (0.9 + r() * 0.8);
          if (r() < 0.22) {   // conifer: stacked triangles
            c.fillStyle = body; for (let t = 0; t < 4; t++) { const ty = base - th * (0.25 + t * 0.24), tw = th * (0.5 - t * 0.1); c.beginPath(); c.moveTo(x - tw, ty); c.lineTo(x, ty - th * 0.34); c.lineTo(x + tw, ty); c.fill(); }
            c.fillStyle = '#4a3b2c'; c.fillRect(x - 1.5, base - th * 0.28, 3, th * 0.28); continue;
          }
          c.fillStyle = '#4a3b2c'; c.fillRect(x - th * 0.04, base - th * 0.5, th * 0.08, th * 0.5);
          const R = th * 0.36, cy = base - th * 0.68;
          for (let n = 0; n < 6; n++) {   // overlapping discs make a lumpy crown
            const a = r() * Math.PI * 2, d = r() * R * 0.55, px = x + Math.cos(a) * d, py = cy + Math.sin(a) * d * 0.7, pr = R * (0.5 + r() * 0.35);
            c.fillStyle = body; c.beginPath(); c.arc(px, py, pr, 0, Math.PI * 2); c.fill();
          }
          c.fillStyle = lit; c.globalAlpha = 0.55; c.beginPath(); c.arc(x - R * 0.28, cy - R * 0.3, R * 0.5, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
        }
      }
    },
  };
  Object.assign(kit, { paint });
  Object.assign(kit.prop, {
    // Office swivel chair into batches: b.dark (plush seat, curved back, T-arms) and b.metal (column, star base, casters). Faces +z at rotY 0.
    chair(b, [x, z], rotY = 0) {
      const at = frameAt(x, z, rotY), r = [0, rotY, 0];
      b.dark.rbox([0.52, 0.09, 0.49], at(0, 0.48, 0), r, 0.038);  // plush bevelled upholstery
      const back = new window.THREE.RoundedBoxGeometry(0.47, 0.54, 0.075, 3, 0.036); back.rotateX(-0.14); back.rotateY(rotY); b.dark.add(back, at(0, 0.87, -0.24));
      const head = new window.THREE.RoundedBoxGeometry(0.32, 0.11, 0.06, 2, 0.028); head.rotateX(-0.12); head.rotateY(rotY); b.dark.add(head, at(0, 1.15, -0.275));
      for (const sx of [-0.265, 0.265]) { b.dark.rbox([0.056, 0.034, 0.27], at(sx, 0.675, 0.02), r, 0.015); b.metal.rbox([0.026, 0.19, 0.032], at(sx, 0.575, -0.035), r, 0.008); }
      b.metal.cyl(0.03, 0.03, 0.34, at(0, 0.28, 0)).cyl(0.048, 0.052, 0.07, at(0, 0.135, 0)).rbox([0.28, 0.03, 0.26], at(0, 0.43, 0), r, 0.01);
      for (let k = 0; k < 5; k++) { const a = rotY + k * Math.PI * 2 / 5, ex = Math.sin(a) * 0.29, ez = Math.cos(a) * 0.29; b.metal.rod([x, 0.1, z], [x + ex, 0.065, z + ez], 0.019, 8).cyl(0.028, 0.028, 0.036, [x + ex, 0.028, z + ez], [Math.PI / 2, a, 0], 10); }
    },
    // Potted plant: b.pot and b.leaf batches (materials from kit.plantMaterials()). h = overall height. The seed picks
    // the kind (odd: snake plant, even: broadleaf fig) and the pot's painted style; every leaf is a curved, midrib-folded
    // blade whose texture carries the veins and the light-to-dark tone, so no leaf is a flat green blob.
    plant(b, [x, z], h = 1.1, seed = 1) {
      const T = window.THREE, r = rng(seed * 7919), style = seed % 3, fig = seed % 2 === 0, S = 0.34;
      // pot: lathe profile, then UVs rewritten by height into the painted atlas (style s owns the band v = s/3 .. (s+1)/3)
      const prof = [[0.001, 0], [0.14, 0], [0.16, 0.04], [0.19, 0.30], [0.2, 0.34], [0.18, 0.335], [0.175, 0.30], [0.001, 0.30]];
      const pot = new T.LatheGeometry(prof.map(([rr, yy]) => new T.Vector2(rr, yy)), 36), pp = pot.attributes.position, pu = pot.attributes.uv;
      for (let k = 0; k < pp.count; k++) {
        const yy = pp.getY(k), rr = Math.hypot(pp.getX(k), pp.getZ(k)), soil = yy >= 0.299 && rr < 0.178, rim = yy > 0.33;
        pu.setY(k, (style + (soil ? 0.97 : rim ? 0.93 : Math.min(0.88, yy / S * 0.88))) / 3);
      }
      b.pot.add(pot, [x, 0, z], [0, r() * 6, 0]);
      // leaf geometry: a strip along an arc (bend = radians turned over its length), tapered by prof(t), folded along the
      // midrib; u0..u1 select its column of the leaf atlas (snake blade, broad leaf)
      const leaf = (len, wid, bend, prof, u0, u1, yaw, tilt, at) => {
        const N = 9, pos = [], uv = [], idx = []; let y = 0, zf = 0;
        for (let k = 0; k <= N; k++) {
          const t = k / N, phi = bend * t, hw = wid / 2 * prof(t), fold = hw * 0.22;
          pos.push(-hw, y, zf, 0, y + fold * Math.sin(phi), zf - fold * Math.cos(phi), hw, y, zf);
          uv.push(u0, t, (u0 + u1) / 2, t, u1, t);
          if (k < N) { const a = k * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
          y += Math.cos(phi) * len / N; zf += Math.sin(phi) * len / N;
        }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
        g.rotateX(-tilt); g.rotateY(yaw); g.computeVertexNormals(); g.translate(at[0], at[1], at[2]);
        return g;
      };
      const stem = (a, c, rad) => {
        const A = new T.Vector3(...a), B = new T.Vector3(...c), d = B.clone().sub(A), g = new T.CylinderGeometry(rad * 0.7, rad, d.length(), 6);
        const u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, 0.9, 0.5);
        g.applyMatrix4(new T.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()), new T.Vector3(1, 1, 1)));
        return g;
      };
      const base = [x, 0.3, z];
      if (!fig) {   // snake plant: a fan of upright blades, the tallest in the middle, tips leaning out
        const n = 11;
        for (let k = 0; k < n; k++) {
          const yaw = k * 2.39 + r(), tall = 1 - k / n * 0.55, len = (h - 0.3) * (0.62 + r() * 0.38) * tall, lean = 0.06 + (k / n) * 0.32 + r() * 0.1;
          b.leaf.add(leaf(len, 0.08 + r() * 0.025, 0.25 + r() * 0.5, t => Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.6))) * (0.5 + 0.5 * Math.min(1, t * 7)), 0.02, 0.38, yaw, lean, [x + Math.sin(yaw) * 0.025 * (k % 4), 0.3, z + Math.cos(yaw) * 0.025 * (k % 4)]));
        }
      } else {   // broadleaf fig: two or three brown stems, big ovate leaves spiralling up them and drooping outwards
        const stems = 2 + (seed % 2);
        for (let k = 0; k < stems; k++) {
          const a = k * 2.2 + r(), top = (h - 0.55) * (0.75 + r() * 0.25), lean = 0.04 + r() * 0.12;
          const tip = [x + Math.sin(a) * lean * top, 0.3 + top, z + Math.cos(a) * lean * top];
          b.leaf.add(stem([x, 0.3, z], tip, 0.014));
          const nl = 6 + Math.round(top * 5);
          for (let m = 0; m < nl; m++) {
            const f = 0.28 + 0.72 * (m / (nl - 1)), yaw = a + m * 2.39 + r() * 0.5, size = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, 0.35 + f * 0.65)), len = (0.2 + r() * 0.1) * (h / 1.1) * size + 0.06;
            const at = [x + (tip[0] - x) * f, 0.3 + top * f, z + (tip[2] - z) * f], out = 0.04;
            b.leaf.add(stem(at, [at[0] + Math.sin(yaw) * out, at[1] + 0.02, at[2] + Math.cos(yaw) * out], 0.006));
            b.leaf.add(leaf(len, len * 0.5, 0.8 + r() * 0.6, t => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.8) * (t > 0.92 ? 0.8 : 1), 0.42, 0.78, yaw, 0.95 + r() * 0.5, [at[0] + Math.sin(yaw) * out, at[1] + 0.02, at[2] + Math.cos(yaw) * out]));
          }
        }
      }
    },
    // Wall art for the offices: a framed picture on a wall. [x, y, z] is the wall point where its centre goes (y = height),
    // rotY the wall's facing (0 faces +z, PI/2 faces +x, PI faces -z, -PI/2 faces -x). kind: 'popFish' (a Warhol-style
    // 2 x 2 grid of the Rybex fish in four colour ways over halftone dots), 'popBurst' (a comic starburst with a speech
    // bubble) or 'board' (a cork notice board with sticky notes and pinned sheets, texts in `lang`).
    wallArt(parent, [x, y, z], rotY, kind, { w = 1.2, h = 1.2, seed = 1, lang = 'pl' } = {}) {
      const T = window.THREE, at = frameAt(x, z, rotY), r = rng(seed * 4099), px = 700, W = Math.round(px * w), H = Math.round(px * h);
      const fish = (c, cx, cy, s, body, fin, line) => {   // a fish facing right, outline first
        c.lineWidth = s * 0.07; c.lineJoin = 'round'; c.strokeStyle = line;
        c.fillStyle = fin; c.beginPath(); c.moveTo(cx - s * 0.42, cy); c.lineTo(cx - s * 0.78, cy - s * 0.3); c.lineTo(cx - s * 0.7, cy); c.lineTo(cx - s * 0.78, cy + s * 0.3); c.closePath(); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(cx - s * 0.1, cy - s * 0.3); c.lineTo(cx + s * 0.05, cy - s * 0.52); c.lineTo(cx + s * 0.2, cy - s * 0.28); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = body; c.beginPath(); c.ellipse(cx, cy, s * 0.5, s * 0.3, 0, 0, Math.PI * 2); c.fill(); c.stroke();
        c.fillStyle = fin; c.beginPath(); c.ellipse(cx - s * 0.02, cy + s * 0.04, s * 0.2, s * 0.09, -0.3, 0, Math.PI * 2); c.fill(); c.lineWidth = s * 0.04; c.stroke();
        c.fillStyle = '#fff'; c.lineWidth = s * 0.05; c.beginPath(); c.arc(cx + s * 0.28, cy - s * 0.07, s * 0.07, 0, Math.PI * 2); c.fill(); c.stroke();
        c.fillStyle = line; c.beginPath(); c.arc(cx + s * 0.3, cy - s * 0.07, s * 0.03, 0, Math.PI * 2); c.fill();
        c.lineWidth = s * 0.04; c.beginPath(); c.arc(cx + s * 0.42, cy + s * 0.08, s * 0.05, 0.2, 2.6); c.stroke();
      };
      const dots = (c, x0, y0, ww, hh, step, col, rad) => { c.fillStyle = col; for (let j = 0, yy = y0; yy < y0 + hh; yy += step * 0.5, j++) for (let xx = x0 + (j % 2 ? step / 2 : 0); xx < x0 + ww; xx += step) { c.beginPath(); c.arc(xx, yy, rad, 0, Math.PI * 2); c.fill(); } };
      const tex = kit.canvasTexture(W, H, (c, cw, ch) => {
        if (kind === 'popFish') {
          const ways = [['#ffd500', '#e5322d', '#1f5f9e', '#1c1917'], ['#1fa3c9', '#ffd500', '#e5322d', '#1c1917'], ['#e5322d', '#1f5f9e', '#ffd500', '#1c1917'], ['#2fb36b', '#ff7ab6', '#ffd500', '#1c1917']];
          const cw2 = cw / 2, ch2 = ch / 2;
          ways.forEach(([bg, body, fin, ink], i) => {
            const x0 = (i % 2) * cw2, y0 = Math.floor(i / 2) * ch2;
            c.save(); c.beginPath(); c.rect(x0, y0, cw2, ch2); c.clip();
            c.fillStyle = bg; c.fillRect(x0, y0, cw2, ch2); dots(c, x0, y0, cw2, ch2, cw2 / 14, 'rgba(255,255,255,.35)', cw2 / 56);
            fish(c, x0 + cw2 * 0.5, y0 + ch2 * 0.52, Math.min(cw2, ch2) * 0.78, body, fin, ink); c.restore();
          });
          c.strokeStyle = '#1c1917'; c.lineWidth = 6; c.beginPath(); c.moveTo(cw / 2, 0); c.lineTo(cw / 2, ch); c.moveTo(0, ch / 2); c.lineTo(cw, ch / 2); c.stroke();
        } else if (kind === 'popBurst') {
          c.fillStyle = '#1f5f9e'; c.fillRect(0, 0, cw, ch);
          c.fillStyle = '#ffd500'; for (let k = 0; k < 28; k += 2) { c.beginPath(); c.moveTo(cw / 2, ch / 2); c.arc(cw / 2, ch / 2, cw, k / 28 * Math.PI * 2, (k + 1) / 28 * Math.PI * 2); c.closePath(); c.fill(); }
          dots(c, 0, 0, cw, ch, cw / 22, 'rgba(229,50,45,.55)', cw / 90);
          c.lineJoin = 'round'; c.lineWidth = cw * 0.025; c.strokeStyle = '#1c1917'; c.fillStyle = '#e5322d'; c.beginPath();
          for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, rr = Math.min(cw, ch) * (k % 2 ? 0.27 : 0.43); c.lineTo(cw / 2 + Math.cos(a) * rr * 1.1, ch / 2 + Math.sin(a) * rr); }
          c.closePath(); c.fill(); c.stroke();
          fish(c, cw / 2 + cw * 0.04, ch / 2 + ch * 0.04, Math.min(cw, ch) * 0.5, '#ffd500', '#1f5f9e', '#1c1917');
          c.fillStyle = '#fff'; c.beginPath(); c.ellipse(cw * 0.74, ch * 0.2, cw * 0.19, ch * 0.1, 0, 0, Math.PI * 2); c.fill(); c.beginPath(); c.moveTo(cw * 0.66, ch * 0.27); c.lineTo(cw * 0.6, ch * 0.36); c.lineTo(cw * 0.72, ch * 0.29); c.fill();
          c.lineWidth = cw * 0.012; c.beginPath(); c.ellipse(cw * 0.74, ch * 0.2, cw * 0.19, ch * 0.1, 0, 0, Math.PI * 2); c.stroke();
          c.fillStyle = '#1c1917'; c.font = `800 ${Math.round(ch * 0.09)}px Raleway, system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('BLUB!', cw * 0.74, ch * 0.2);
        } else {   // board
          c.fillStyle = '#c99b63'; c.fillRect(0, 0, cw, ch);
          for (let i = 0; i < 2600; i++) { c.fillStyle = r() < 0.5 ? 'rgba(90,55,25,.16)' : 'rgba(255,230,180,.16)'; c.fillRect(r() * cw, r() * ch, 2 + r() * 3, 2 + r() * 3); }
          c.fillStyle = '#1f5f9e'; c.fillRect(cw * 0.04, ch * 0.05, cw * 0.46, ch * 0.13); c.fillStyle = '#fff'; c.font = `800 ${Math.round(ch * 0.075)}px Raleway, system-ui`; c.textAlign = 'left'; c.textBaseline = 'middle';
          c.fillText(lang === 'en' ? 'NOTICES' : 'KOMUNIKATY', cw * 0.065, ch * 0.115);
          const msgs = lang === 'en' ? ['Fresh coffee in the kitchen', 'Team meeting Friday, 9:00', 'Who took the stapler?', 'Well done, team!', 'Leave requests by the 15th', 'Quality is everyone\'s job'] : ['Świeża kawa w kuchni', 'Zebranie w piątek, 9:00', 'Kto zabrał zszywacz?', 'Dobra robota, zespół!', 'Urlopy do 15-go', 'Jakość to sprawa nas wszystkich'];
          const cols = ['#ffe066', '#ff9ec7', '#8fd3f4', '#a6e3a1', '#ffe066', '#ffb870'], cells = [[0.04, 0.24], [0.36, 0.24], [0.68, 0.24], [0.04, 0.6], [0.36, 0.6], [0.68, 0.6]];
          cells.forEach(([fx, fy], i) => {
            c.save(); c.translate(cw * (fx + 0.13), ch * (fy + 0.15)); c.rotate((r() - 0.5) * 0.14);
            c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 8; c.shadowOffsetY = 4;
            if (i === 1 || i === 4) { c.fillStyle = '#fbfbf6'; c.fillRect(-cw * 0.14, -ch * 0.15, cw * 0.28, ch * 0.34); c.shadowColor = 'transparent'; c.fillStyle = '#c8ccd0'; for (let k = 0; k < 6; k++) c.fillRect(-cw * 0.11, -ch * 0.11 + k * ch * 0.04, cw * (0.22 - (k % 3) * 0.03), 4); c.fillStyle = '#e5322d'; c.fillRect(-cw * 0.11, -ch * 0.13, cw * 0.1, 6); }
            else { c.fillStyle = cols[i]; c.fillRect(-cw * 0.13, -ch * 0.14, cw * 0.26, ch * 0.28); c.shadowColor = 'transparent'; c.fillStyle = '#2a2a2a'; c.font = `600 ${Math.round(ch * 0.038)}px Raleway, system-ui`; c.textAlign = 'center'; c.textBaseline = 'top';
              msgs[i].split(' ').reduce((ls, wd) => { const l = ls[ls.length - 1]; if (l && (l + ' ' + wd).length <= 13) ls[ls.length - 1] = l + ' ' + wd; else ls.push(wd); return ls; }, []).forEach((ln, k) => c.fillText(ln, 0, -ch * 0.1 + k * ch * 0.05)); }
            c.fillStyle = ['#e5322d', '#1f5f9e', '#1c1917'][i % 3]; c.beginPath(); c.arc(0, -ch * (i === 1 || i === 4 ? 0.14 : 0.125), 7, 0, Math.PI * 2); c.fill();
            c.restore();
          });
        }
      });
      const frameMat = kit.mat(kind === 'board' ? 0xb7b9bb : 0x1c1917, { rough: kind === 'board' ? 0.35 : 0.5, metal: kind === 'board' ? 0.5 : 0 });
      const fr = kit.box(parent, [w + 0.06, h + 0.06, 0.03], at(0, y, 0.015), frameMat); fr.rotation.y = rotY; fr.castShadow = false;
      const pic = kit.plane(parent, [w, h], at(0, y, 0.0315), [0, rotY, 0], new T.MeshStandardMaterial({ map: tex, roughness: kind === 'board' ? 0.9 : 0.4 }));
      pic.castShadow = false;
      return pic;
    },
    // A desk monitor: bevelled bezel, webcam dot, tiny power LED and rounded stand into batch bDark, the screen as a self-lit plane (drawFn). Faces +z at rotY 0.
    // Returns the screen mesh. [x, y, z] is the desk-top point under the stand.
    monitor(parent, bDark, [x, y, z], rotY, drawFn, [w, h] = [0.56, 0.33]) {
      const T = window.THREE, at = frameAt(x, z, rotY), r = [0, rotY, 0];
      bDark.rbox([0.23, 0.016, 0.17], at(0, y + 0.008, 0), r, 0.007).rbox([0.048, 0.18, 0.028], at(0, y + 0.095, -0.022), r, 0.008);
      bDark.rbox([w + 0.036, h + 0.044, 0.032], at(0, y + 0.172 + h / 2, 0), r, 0.01);
      const led = new T.Mesh(new T.SphereGeometry(0.0045, 8, 6), new T.MeshBasicMaterial({ color: 0x39e58c, toneMapped: false }));
      led.position.set(...at(w / 2 - 0.015, y + 0.16, 0.017)); parent.add(led);
      const p = at(0, y + 0.176 + h / 2, 0.0168);
      return kit.screenPlane(parent, [w, h], p, rotY, drawFn);
    },
  });

  // ---- grounding and reflections (built per mount, they need the renderer) ----
  // A neutral studio hall rendered once into a prefiltered HDR environment: grey shell, ceiling strips far brighter
  // than white and one large soft window on the side the room's key light comes from (az, radians around y).
  // Metal, glass and glossy paint get highlights with real intensity instead of a flat grey reflection.
  function makeEnv(T, renderer, az) {
    const s = new T.Scene(), made = [];
    const lin = (r, g, b, side = T.BackSide) => { const m = new T.MeshBasicMaterial({ side, fog: false }); m.color.setRGB(r, g, b, T.LinearSRGBColorSpace); made.push(m); return m; };
    const add = (geo, mat, [x, y, z], ry = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; s.add(m); made.push(geo); return m; };
    const wall = lin(0.46, 0.5, 0.54);
    add(new T.BoxGeometry(22, 8, 22), [wall, wall, lin(0.32, 0.39, 0.48), lin(0.14, 0.11, 0.085), wall, wall], [0, 1.5, 0]);
    const strip = lin(17, 16.2, 14.4, T.DoubleSide);
    for (const x of [-6, -2, 2, 6]) add(new T.BoxGeometry(0.22, 0.05, 6.5), strip, [x, 5.3, 0]);
    add(new T.PlaneGeometry(10, 3.2), lin(4.2, 3.8, 3.1, T.DoubleSide), [Math.sin(az) * 10.6, 2.8, Math.cos(az) * 10.6], az);
    add(new T.PlaneGeometry(14, 2.4), lin(1.15, 1.55, 2.1, T.DoubleSide), [-Math.sin(az) * 10.7, 2.4, -Math.cos(az) * 10.7], az); // cool sky bounce opposite the sun
    const pm = new T.PMREMGenerator(renderer), rt = pm.fromScene(s, 0.03, 0.1, 40);
    pm.dispose(); made.forEach(o => o.dispose());
    return rt;
  }
  // Soft falloff for contact shadows: opaque black in the middle, clear at the edges (used 9-sliced: the footprint
  // itself is nearly all 'middle', the fade happens in the margin around it).
  function falloffTex(T, additive) {
    const n = 64, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data, sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n, v = (y + 0.5) / n, i = (y * n + x) * 4;
      const lim = t => Math.pow(Math.max(0, Math.min(1, t)), 1.9); // dense at the object, a long thin tail
      const a = additive ? Math.pow(sm(1 - Math.hypot(u - 0.5, v - 0.5) * 2), 1.6) : lim(1 - Math.abs(u - 0.5) * 2) * lim(1 - Math.abs(v - 0.5) * 2);
      const k = additive ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = k; d[i + 3] = Math.round(a * 255);
    }
    g.putImageData(img, 0, 0);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  // Contact shadows: one mesh of soft dark patches where things stand. Each item is [x0, z0, x1, z1] (a footprint,
  // as in colliders) or { c: [x, z], s: [w, d], r: rotY, k: strength 0..1, y: height of the surface, m: outer margin }.
  // The falloff keeps the same width whatever the footprint (9-slice), so long conveyors and small feet both read.
  function contactShadows(T, items, bounds) {
    const pos = [], uv = [], col = [];
    const quad = (P, U, k) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(P[i][0], P[i][1], P[i][2]); uv.push(U[i][0], U[i][1]); col.push(0, 0, 0, k); } };
    for (const it0 of items) {
      const it = Array.isArray(it0) ? { c: [(it0[0] + it0[2]) / 2, (it0[1] + it0[3]) / 2], s: [it0[2] - it0[0], it0[3] - it0[1]], k: it0[4] } : it0;
      const [w, dp] = it.s, k = it.k == null ? 0.5 : it.k, y = (it.y || 0) + 0.008, mo = it.m == null ? 0.3 : it.m, mi = Math.min(0.05, w / 2, dp / 2);
      const cs = Math.cos(it.r || 0), sn = Math.sin(it.r || 0), at = (lx, lz) => [it.c[0] + lx * cs + lz * sn, y, it.c[1] - lx * sn + lz * cs];
      const xs = [-w / 2 - mo, -w / 2 + mi, w / 2 - mi, w / 2 + mo], zs = [-dp / 2 - mo, -dp / 2 + mi, dp / 2 - mi, dp / 2 + mo], us = [0, 0.5, 0.5, 1];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        if (xs[i + 1] - xs[i] < 1e-4 || zs[j + 1] - zs[j] < 1e-4) continue;
        quad([at(xs[i], zs[j + 1]), at(xs[i + 1], zs[j + 1]), at(xs[i + 1], zs[j]), at(xs[i], zs[j])], [[us[i], us[j + 1]], [us[i + 1], us[j + 1]], [us[i + 1], us[j]], [us[i], us[j]]], k);
      }
    }
    if (bounds) { // where the floor meets the walls: a darker band all round
      const { x0, z0, x1, z1 } = bounds, wd = 0.7, k = 0.34, y = 0.007;
      quad([[x0, y, z1], [x0 + wd, y, z1], [x0 + wd, y, z0], [x0, y, z0]], [[0.5, 0.5], [0, 0.5], [0, 0.5], [0.5, 0.5]], k);
      quad([[x1 - wd, y, z1], [x1, y, z1], [x1, y, z0], [x1 - wd, y, z0]], [[0, 0.5], [0.5, 0.5], [0.5, 0.5], [0, 0.5]], k);
      quad([[x0, y, z0 + wd], [x1, y, z0 + wd], [x1, y, z0], [x0, y, z0]], [[0.5, 0], [0.5, 0], [0.5, 0.5], [0.5, 0.5]], k);
      quad([[x0, y, z1], [x1, y, z1], [x1, y, z1 - wd], [x0, y, z1 - wd]], [[0.5, 0.5], [0.5, 0.5], [0.5, 0], [0.5, 0]], k);
    }
    if (!pos.length) return null;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new T.Float32BufferAttribute(col, 4));
    const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ map: falloffTex(T, false), vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    mesh.renderOrder = 2; mesh.name = 'room-contact';
    return mesh;
  }

  // Contact shadows from the room itself: every lit, opaque part that lies within 0.4 m of the floor (feet, legs,
  // plinths, pallets, the undersides of cabinets, the foot of the walls) is drawn top-down into a canvas, blurred and
  // laid on the floor. Table tops, seats and anything else held up in the air leave the floor under them clear.
  function footprintShadows(T, root, b) {
    const pad = 0.6, PX = Math.min(25, 1024 / (b.x1 - b.x0 + pad * 2), 1024 / (b.z1 - b.z0 + pad * 2)), TOP = 0.4;
    const w = Math.ceil((b.x1 - b.x0 + pad * 2) * PX), h = Math.ceil((b.z1 - b.z0 + pad * 2) * PX);
    const mk = (cw, ch) => { const c = document.createElement('canvas'); c.width = Math.max(1, cw); c.height = Math.max(1, ch); return c; };
    const src = mk(w, h), g = src.getContext('2d'); g.fillStyle = g.strokeStyle = '#000'; g.lineWidth = 1.5; g.lineJoin = 'round';
    const X = x => (x - b.x0 + pad) * PX, Z = z => (z - b.z0 + pad) * PX;
    const m = new T.Matrix4(), box = new T.Box3(), v = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
    root.updateMatrixWorld(true);
    root.traverse(o => {
      if (!o.isMesh || !o.visible) return;
      const mat = [].concat(o.material)[0], geo = o.geometry, p = geo && geo.attributes.position;
      if (!mat || !p || mat.transparent || mat.isMeshBasicMaterial) return;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const idx = geo.index, nTri = Math.floor((idx ? idx.count : p.count) / 3);
      for (let k = 0, n = o.isInstancedMesh ? o.count : 1; k < n; k++) {
        if (o.isInstancedMesh) { o.getMatrixAt(k, m); m.premultiply(o.matrixWorld); } else m.copy(o.matrixWorld);
        box.copy(geo.boundingBox).applyMatrix4(m);
        if (box.min.y > TOP || box.max.y < 0.03) continue; // held up in the air, or a marking painted on the floor
        g.beginPath();
        for (let t = 0; t < nTri; t++) {
          let high = false;
          for (let c = 0; c < 3; c++) { v[c].fromBufferAttribute(p, idx ? idx.getX(t * 3 + c) : t * 3 + c).applyMatrix4(m); if (v[c].y > TOP) { high = true; break; } }
          if (high) continue;
          g.moveTo(X(v[0].x), Z(v[0].z)); g.lineTo(X(v[1].x), Z(v[1].z)); g.lineTo(X(v[2].x), Z(v[2].z)); g.closePath();
        }
        g.fill(); g.stroke();
      }
    });
    // Blur by halving (no canvas filter needed): a tight layer close to the object over a wide faint one.
    const half = c => { const d = mk(c.width >> 1, c.height >> 1), dg = d.getContext('2d'); dg.imageSmoothingEnabled = true; dg.drawImage(c, 0, 0, d.width, d.height); return d; };
    const tight = half(half(src)), wide = half(half(tight));
    const out = mk(w, h), og = out.getContext('2d'); og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high';
    og.globalAlpha = 0.55; og.drawImage(wide, 0, 0, w, h); og.globalAlpha = 0.6; og.drawImage(tight, 0, 0, w, h);
    const tex = new T.CanvasTexture(out); tex.colorSpace = T.SRGBColorSpace;
    const mesh = new T.Mesh(new T.PlaneGeometry(w / PX, h / PX).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    mesh.position.set(b.x0 - pad + w / PX / 2, 0.008, b.z0 - pad + h / PX / 2); mesh.renderOrder = 2; mesh.name = 'room-contact';
    return mesh;
  }

  function el(tag, attrs = {}, kids = []) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v); }
    for (const k of [].concat(kids)) e.append(k);
    return e;
  }
  const editable = t => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

  function mount(opts) {
    const { host, track, data, onOpen, onClose, onExit2d } = opts;
    const lang = opts.lang === 'en' ? 'en' : 'pl', L = TXT[lang], id = 'room' + (++uid);
    const titles = opts.titles || {};
    // Copy may be a plain string or { pl, en }.
    const tr = v => (v && typeof v === 'object') ? (v[lang] ?? v.pl ?? v.en) : v;
    if (live.has(host)) live.get(host).dispose();
    host.replaceChildren();
    const reducedMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

    // ---- DOM ----
    const flat = !!opts.flat;
    const rootEl = el('div', { class: 'room-root' + (opts.gate ? ' is-wizard' : '') + (flat ? ' is-flat room-fallback' : ''), 'data-room-track': track, 'data-room-status': 'loading', 'data-room-station': 'none' });
    const plainWorkshop = window.simpleWorkshop === true;
    const baseGuide = GUIDE[lang];
    const G = plainWorkshop ? {
      ...baseGuide,
      step: (n, t) => lang === 'en' ? `Station ${n} of ${t}` : `Stanowisko ${n} z ${t}`,
      start: lang === 'en' ? 'Start with station 1. We will show you the next task.' : 'Zacznijcie od stanowiska 1. Pokażemy wam następne zadanie.',
      go: lang === 'en' ? 'Open' : 'Otwórzcie',
      done: lang === 'en' ? 'All stations are done. You can return to any station from the bar above.' : 'Wszystkie stanowiska gotowe. Możecie wrócić do każdego z paska u góry.',
      tip: lang === 'en' ? 'You can use the buttons above instead of walking in the room.' : 'Możecie używać przycisków u góry zamiast chodzić po pokoju.',
      steps: lang === 'en' ? {
        brief: 'Read the manager’s note and connect with the class code.',
        data: 'Read the files and mark only the current instructions.',
        method: 'Keep the starting settings and build the knowledge base.',
        experiment: 'Run the assistant, save the result, then change one thing and try again.',
        results: 'Compare the results and choose the version to try in the chat.',
      } : {
        brief: 'Przeczytajcie notatkę kierownika i połączcie się kodem zajęć.',
        data: 'Przeczytajcie pliki i zaznaczcie tylko aktualne instrukcje.',
        method: 'Zostawcie ustawienia początkowe i zbudujcie bazę wiedzy.',
        experiment: 'Uruchomcie asystenta i zapiszcie wynik. Potem zmieńcie jedną rzecz i spróbujcie ponownie.',
        results: 'Porównajcie wyniki i wybierzcie wersję do sprawdzenia w czacie.',
      },
    } : baseGuide, N = STATIONS.length, numOf = s => STATIONS.indexOf(s) + 1;
    const doOf = s => tr((opts.steps || {})[s]) || G.steps[s];
    // The guide: what to open next, with a button that goes there. Shown while no station is open.
    const guideText = el('p', { class: 'room-guide-text' }), guideBtn = el('button', { type: 'button', class: 'room-guide-btn' }), guideTip = el('p', { class: 'room-guide-tip' }, G.tip);
    const hint = el('div', { class: 'room-hint room-guide' }, [el('div', { class: 'room-guide-row' }, [guideText, guideBtn]), guideTip]);
    // Stations opened so far. opts.seen restores a walk the app kept (the room is mounted again on a language or team switch).
    const seen = new Set((Array.isArray(opts.seen) ? opts.seen : []).filter(s => STATIONS.includes(s)));
    const fullAt = (Array.isArray(opts.fullStations) ? opts.fullStations : []).filter(s => STATIONS.includes(s));
    // Wizard state (opts.gate): read fresh on every progress(); frontier = the first station not done.
    let gateNow = null;
    const gateRead = () => { if (!opts.gate) return null; try { const g = opts.gate(); return g && g.stations ? g : null; } catch (e) { console.warn('Rooms: gate failed', e); return null; } };
    const gDone = s => !!(gateNow && gateNow.stations[s] && gateNow.stations[s].done);
    const frontier = () => STATIONS.find(s => !gDone(s)) || null;
    const allowed = s => !gateNow || STATIONS.indexOf(s) <= (frontier() ? STATIONS.indexOf(frontier()) : STATIONS.length - 1);
    const liveEl = el('div', { class: 'room-live', 'aria-live': 'polite', role: 'status' });
    const btns = {};
    const bar = el('div', { class: 'room-toolbar', role: 'toolbar', 'aria-label': L.bar });
    const btnText = {};
    for (const s of STATIONS) {
      btnText[s] = el('span', { class: 'room-btn-t' }, tr(titles[s]) || s);
      btns[s] = el('button', { type: 'button', class: 'room-btn', 'data-station': s }, [el('span', { class: 'room-n' }, String(numOf(s))), btnText[s], el('span', { class: 'room-tag', hidden: true }), el('span', { class: 'room-sr room-btn-state' })]);
      bar.append(btns[s]);
    }
    const saveBtn = opts.onSave ? el('button', { type: 'button', class: 'room-btn room-save', 'data-room-save': true, title: L.saveTitle }, L.save) : null;
    if (saveBtn) bar.append(saveBtn);
    const exitBtn = el('button', { type: 'button', class: 'room-btn room-2d', 'data-room-2d': true, title: flat ? L.enter3dTitle : L.exitTitle, hidden: flat && !opts.onEnter3d }, flat ? L.enter3d : L.exit);
    bar.append(exitBtn);
    const titleEl = el('h2', { class: 'room-panel-title', id: id + '-title', tabindex: '-1' });
    const wideBtn = el('button', { type: 'button', class: 'room-icon room-wide-btn', 'data-room-wide': true, 'aria-label': L.wide, 'aria-pressed': 'false', title: L.wide }, '↔');
    const fullBtn = el('button', { type: 'button', class: 'room-full-btn', 'data-room-full': true, 'aria-pressed': 'false', title: L.fullTitle }, L.full);
    const prevBtn = el('button', { type: 'button', class: 'room-icon', 'data-room-prev': true, 'aria-label': L.prev, title: L.prev }, '‹');
    const nextBtn = el('button', { type: 'button', class: 'room-icon', 'data-room-next': true, 'aria-label': L.next, title: L.next }, '›');
    const closeBtn = el('button', { type: 'button', class: 'room-icon', 'data-room-close': true, 'aria-label': L.close, title: L.close + ' (Esc)' }, '×');
    const slots = {};
    const body = el('div', { class: 'room-panel-body' });
    for (const s of STATIONS) { slots[s] = el('div', { class: 'room-slot', 'data-station': s, hidden: true }); body.append(slots[s]); }
    const stepEl = el('span', { class: 'room-step' }), doEl = el('p', { class: 'room-panel-do', 'data-label': L.doLabel || '' });
    const navEl = el('div', { class: 'room-panel-nav' }, [fullBtn, wideBtn, prevBtn, nextBtn, closeBtn]);
    const head = el('header', { class: 'room-panel-head' }, [el('div', { class: 'room-panel-heading' }, [stepEl, titleEl]), navEl]);
    const onwardBtn = el('button', { type: 'button', class: 'room-onward', 'data-room-onward': true });
    const backBtn = el('button', { type: 'button', class: 'room-back', 'data-room-back': true, hidden: true });
    const todoEl = el('p', { class: 'room-todo', 'aria-live': 'polite', hidden: true });
    // Wizard in 3D: Next sits at the top right of the panel (where "Wróć do pokoju" was), and the foot ends with
    // "Wróć do pokoju", which closes the panel and shows the whole room with the done stations ticked green.
    const homeBtn = el('button', { type: 'button', class: 'room-home', 'data-room-home': true, title: L.homeTitle, hidden: true }, L.back);
    const foot = el('footer', { class: 'room-panel-foot' }, [backBtn, todoEl, onwardBtn, homeBtn]);
    if (opts.gate && !flat) { navEl.prepend(onwardBtn); fullBtn.hidden = true; homeBtn.hidden = false; rootEl.classList.add('is-wizard-3d'); }
    const panel = el('section', { class: 'room-panel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': titleEl.id, hidden: true }, [head, doEl, body, foot]);
    // Arrival prompt (zoom rooms): waits for a user click at the desk before opening the exercise panel.
    const arriveTitle = el('span', { class: 'room-arrive-title' });
    const arriveOpenBtn = el('button', { type: 'button', class: 'room-arrive-open' }, `${L.arriveOpen} \u2192`);
    const arriveBackBtn = el('button', { type: 'button', class: 'room-arrive-back' }, `\u2190 ${L.arriveBack}`);
    const arriveEl = el('div', { class: 'room-arrive', hidden: true }, [arriveBackBtn, arriveTitle, arriveOpenBtn]);
    rootEl.append(hint, bar, panel, arriveEl, liveEl);
    host.append(rootEl);
    setPanels(opts.panels || {});

    let station = 'none', arrived = null, disposed = false, pendingOpen = 0;
    const setArrived = s => {
      arrived = s && STATIONS.includes(s) ? s : null;
      rootEl.dataset.roomArrived = arrived || 'none';
      arriveEl.hidden = !arrived;
      if (arrived) arriveTitle.textContent = `${numOf(arrived)}. ${titleOf(arrived)}`;
      hint.classList.toggle('is-gone', station !== 'none' || !!arrived);
    };
    const handle = { open, close, setPanels, setData, refresh: () => { if (!disposed) progress(); }, status: 'loading', dispose, _debug: { cameraPos: () => null, project: () => null, info: () => null, labels: () => null, room: () => null } };
    live.set(host, handle);
    const setStatus = s => { handle.status = s; rootEl.dataset.roomStatus = s; };
    const titleOf = s => tr(titles[s]) || (g3 && g3.byKey[s] && g3.byKey[s].label) || s;

    // Where the walk stands: the first station not opened yet is "next" (toolbar, 3D label and the guide say so).
    // opts.guide(seenStations) lets the app steer the walk by what the task still needs (say, three experiments, not
    // one visit): { station, text } = go there and do that, { done: true, text } = nothing left, { tags: { experiment:
    // '1/3' } } = a count shown on a toolbar button. Without a station (or without opts.guide) the visit order leads.
    const nextOf = () => STATIONS.find(s => !seen.has(s)) || null;
    let onwardTo = null, guideTo = null; // where the panel's onward button and the guide's button lead
    function progress() {
      gateNow = gateRead();
      if (gateNow) { progressGate(); return; }
      let ov = null;
      if (opts.guide) { try { ov = opts.guide([...seen]) || null; } catch (e) { console.warn('Rooms: guide failed', e); } }
      const led = !!ov && (ov.done || STATIONS.includes(ov.station)), nx = led ? (ov.done ? null : ov.station) : nextOf();
      for (const s of STATIONS) {
        const st = s === nx ? 'next' : seen.has(s) ? 'done' : '';
        btns[s].classList.toggle('is-done', st === 'done'); btns[s].classList.toggle('is-next', st === 'next');
        btns[s].querySelector('.room-btn-state').textContent = st === 'done' ? ` (${G.seen})` : st === 'next' ? ` (${G.nextMark})` : '';
        const tag = ov && ov.tags && ov.tags[s], tagEl = btns[s].querySelector('.room-tag'); tagEl.textContent = tag || ''; tagEl.hidden = !tag;
        const lab = g3 && g3.byKey[s] && g3.byKey[s].lab; if (lab && lab.userData.setState) lab.userData.setState(st);
      }
      guideTo = nx; rootEl.dataset.roomNext = nx || 'none';
      guideText.textContent = led ? ov.text : !nx ? G.done : seen.size ? `${G.step(numOf(nx), N)}. ${doOf(nx)}` : G.start;
      guideBtn.hidden = !nx; if (nx) guideBtn.textContent = `${G.go}: ${numOf(nx)}. ${titleOf(nx)} \u2192`;
      guideTip.hidden = seen.size > 0;
      if (station !== 'none') {
        const i = STATIONS.indexOf(station), here = led && nx === station;
        // Onward: to the station the app asks for; none while the work is at this station; else the next in order.
        onwardTo = led ? (here ? null : nx) : STATIONS[i + 1] || null;
        stepEl.textContent = G.step(i + 1, N); doEl.textContent = here ? ov.text : doOf(station);
        foot.hidden = here;
        onwardBtn.textContent = onwardTo ? `${G.next} ${numOf(onwardTo)}. ${titleOf(onwardTo)} \u2192` : G.finish;
      }
    }
    // The wizard: toolbar states (done / next / locked), the guide names the next station and its task, and the panel foot
    // has Back (previous station) and Next (enabled only when this station is done; otherwise the missing step is named).
    let finishGo = null, subNext = null, subBack = null, subGo = null;
    function progressGate() {
      const states = {};
      const fr = frontier(), g = gateNow, todoOf = s => (g.stations[s] && tr(g.stations[s].todo)) || doOf(s);
      for (const s of STATIONS) {
        const st = gDone(s) ? 'done' : s === fr ? 'next' : 'locked', b = btns[s];
        b.classList.toggle('is-done', st === 'done'); b.classList.toggle('is-next', st === 'next'); b.classList.toggle('is-locked', st === 'locked');
        b.disabled = st === 'locked'; b.setAttribute('aria-disabled', String(st === 'locked')); b.title = st === 'locked' && fr ? L.locked + `${numOf(fr)}. ${titleOf(fr)}` : '';
        b.querySelector('.room-btn-state').textContent = st === 'done' ? ` (${G.seen})` : st === 'next' ? ` (${G.nextMark})` : ` (${L.locked.replace(/: $/, '')})`;
        const tag = g.tags && g.tags[s], tagEl = b.querySelector('.room-tag'); tagEl.textContent = tag || ''; tagEl.hidden = !tag;
        const lab = g3 && g3.byKey[s] && g3.byKey[s].lab; if (lab && lab.userData.setState) lab.userData.setState(st);
        states[s] = st;
      }
      if (g3 && g3.setStates) g3.setStates(states);
      guideTo = fr; rootEl.dataset.roomNext = fr || 'none';
      guideText.textContent = plainWorkshop && fr === 'brief' ? G.step(1, N) + (lang === 'en' ? ': Open the manager’s note to enter your class code.' : ': Otwórzcie notatkę kierownika, żeby wpisać kod zajęć.') : fr ? `${G.step(numOf(fr), N)} · ${titleOf(fr)}: ${todoOf(fr)}` : (g.finish && tr(g.finish.text)) || G.done;
      guideBtn.hidden = !fr && !(g.finish && g.finish.go); guideBtn.textContent = fr ? `${G.go}: ${numOf(fr)}. ${titleOf(fr)} \u2192` : (g.finish ? `${tr(g.finish.label)} \u2192` : '');
      guideTip.hidden = true;
      finishGo = g.finish && g.finish.go || null;
      if (station === 'none') return;
      const i = STATIONS.indexOf(station), nxt = STATIONS[i + 1] || null, prev = STATIONS[i - 1] || null;
      const sub = g.stations[station] && g.stations[station].subs, c = sub ? Math.max(0, Math.min(sub.items.length - 1, sub.cur | 0)) : 0, it = sub ? sub.items[c] : null;
      const done = sub && c < sub.items.length - 1 ? !!it.done : gDone(station), todo = (it && tr(it.todo)) || todoOf(station);
      subGo = sub ? sub.go : null; subBack = sub && c > 0 ? c - 1 : null; subNext = sub && c < sub.items.length - 1 ? c + 1 : null;
      stepEl.textContent = G.step(i + 1, N) + (it ? ` \u00b7 ${tr(it.label)}` : ''); doEl.textContent = todo;
      foot.hidden = false; prevBtn.hidden = nextBtn.hidden = true;
      backBtn.hidden = subBack == null && !prev;
      backBtn.textContent = subBack != null ? `\u2190 ${L.back1}: ${tr(sub.items[subBack].label)}` : prev ? `\u2190 ${L.back1}: ${numOf(prev)}. ${titleOf(prev)}` : '';
      onwardTo = done && subNext == null ? nxt : null;
      onwardBtn.textContent = subNext != null ? `${G.next} ${tr(sub.items[subNext].label)} \u2192` : nxt ? `${G.next} ${numOf(nxt)}. ${titleOf(nxt)} \u2192` : (g.finish ? `${tr(g.finish.label)} \u2192` : G.finish);
      onwardBtn.disabled = !done; onwardBtn.setAttribute('aria-disabled', String(!done));
      todoEl.hidden = false; todoEl.textContent = done ? L.ready : L.todo + todo; todoEl.classList.toggle('is-ready', done);
    }
    // Full screen: the open panel covers the window so the task has room; any move to another station (the onward
    // button, the arrows, the toolbar) and Esc bring the 3D room back with the panel beside it.
    function setFull(v) {
      v = !!v && station !== 'none' && !flat; if (panel.classList.contains('is-full') === v) return;
      panel.classList.toggle('is-full', v); rootEl.dataset.roomPanel = v ? "full" : "side"; panel.setAttribute('aria-modal', String(v));
      fullBtn.setAttribute('aria-pressed', String(v)); fullBtn.textContent = v ? L.back : L.full; fullBtn.title = v ? L.backTitle : L.fullTitle;
    }
    function show(s) {
      clearTimeout(pendingOpen);
      if (!STATIONS.includes(s)) return;
      if (!allowed(s)) { refuse(s); return; }
      if (s !== station) setFull(false);
      // Flat wizard: the panel is in the page flow, so a move to another station starts at its top (as a sub-step does).
      const moved = flat && station !== 'none' && s !== station;
      station = s; rootEl.dataset.roomStation = s; setArrived(null); seen.add(s); progress(); body.scrollTop = 0;
      for (const k of STATIONS) { slots[k].hidden = k !== s; btns[k].setAttribute('aria-pressed', String(k === s)); }
      titleEl.textContent = titleOf(s);
      panel.hidden = false; hint.classList.add('is-gone');
      liveEl.textContent = L.opened + titleOf(s);
      // Keep focus on the panel's own buttons (prev/next) or inside the shown slot; otherwise start at the title.
      const a = document.activeElement;
      if (!a || !(head.contains(a) || slots[s].contains(a))) titleEl.focus({ preventScroll: true });
      if (fullAt.includes(s) && innerWidth > 900) setFull(true);
      if (moved && rootEl.getBoundingClientRect().top < 0) rootEl.scrollIntoView({ block: 'start' });
      if (onOpen) onOpen(s);
      if (gateNow) progress();
    }
    function open(s) { if (!STATIONS.includes(s) || !allowed(s)) { if (STATIONS.includes(s)) refuse(s); return; } setArrived(null); if (g3) g3.glideTo(s); show(s); }
    // User-initiated: in zoom rooms glide to the desk and WAIT for a click to open the exercise;
    // clicking the same station again (or its "Otwórz zadanie" button) opens it immediately.
    // A locked station (wizard): say which station comes first and point at it.
    function refuse(s) { const fr = frontier(); liveEl.textContent = L.locked + (fr ? `${numOf(fr)}. ${titleOf(fr)}` : ''); if (fr) { const b = btns[fr]; b.classList.remove('is-pulse'); void b.offsetWidth; b.classList.add('is-pulse'); } }
    function visit(s) {
      clearTimeout(pendingOpen);
      if (!allowed(s)) { refuse(s); return; }
      if (!g3) { show(s); return; }
      if (g3.zoom) {
        if (arrived === s) { show(s); return; }
        setArrived(null);
        const ms = g3.glideTo(s);
        const waitMs = Math.max(0, ms - 1000);
        if (waitMs <= 0) setArrived(s); else pendingOpen = setTimeout(() => { if (!disposed && station === 'none') setArrived(s); }, waitMs);
        return;
      }
      const ms = g3.glideTo(s);
      if (ms <= 0) show(s); else pendingOpen = setTimeout(() => { if (!disposed) show(s); }, ms);
    }
    function close() {
      clearTimeout(pendingOpen);
      setArrived(null);
      if (station === 'none' || flat) return;
      setFull(false);
      const was = station, focusBack = panel.contains(document.activeElement) || document.activeElement === document.body;
      station = 'none'; rootEl.dataset.roomStation = 'none';
      panel.hidden = true; hint.classList.remove('is-gone');
      for (const k of STATIONS) { slots[k].hidden = true; btns[k].setAttribute('aria-pressed', 'false'); }
      if (focusBack) btns[was].focus({ preventScroll: true });
      if (g3 && g3.zoom) g3.glideHome();
      if (onClose) onClose();
    }
    function step(d) { if (station === 'none') return; const s = STATIONS[(STATIONS.indexOf(station) + d + STATIONS.length) % STATIONS.length]; open(s); }
    function setData(d) { if (g3) fontScoped(fontOwned, () => g3.setData(d)); }
    function setPanels(panels) {
      const had = panel.contains(document.activeElement);
      for (const s of STATIONS) if (panels && panels[s]) slots[s].replaceChildren(panels[s]);
      if (had && !panel.contains(document.activeElement)) titleEl.focus({ preventScroll: true });
    }

    const domOff = [];
    const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); domOff.push(() => t.removeEventListener(ev, fn, o)); };
    for (const s of STATIONS) on(btns[s], 'click', () => visit(s));
    if (saveBtn) on(saveBtn, 'click', () => { if (opts.onSave) opts.onSave(); });
    on(exitBtn, 'click', () => { if (flat) { if (opts.onEnter3d) opts.onEnter3d(); } else if (onExit2d) onExit2d(); });
    on(wideBtn, 'click', () => { const w = panel.classList.toggle('is-wide'); wideBtn.setAttribute('aria-pressed', String(w)); });
    on(fullBtn, 'click', () => setFull(!panel.classList.contains('is-full')));
    on(prevBtn, 'click', () => step(-1));
    on(nextBtn, 'click', () => step(1));
    on(closeBtn, 'click', close);
    on(homeBtn, 'click', () => { close(); if (g3 && g3.glideHome) g3.glideHome(); });
    on(onwardBtn, 'click', () => { if (onwardBtn.disabled) return; if (gateNow && subNext != null && subGo) { subGo(subNext); body.scrollTop = 0; if (flat) rootEl.scrollIntoView({ block: 'start' }); return; } if (onwardTo) open(onwardTo); else if (gateNow && finishGo) { close(); finishGo(); } else close(); });
    on(backBtn, 'click', () => { if (gateNow && subBack != null && subGo) { subGo(subBack); body.scrollTop = 0; return; } const i = STATIONS.indexOf(station); if (i > 0) open(STATIONS[i - 1]); });
    on(guideBtn, 'click', () => { if (guideTo) visit(guideTo); else if (gateNow && finishGo) finishGo(); });
    on(arriveOpenBtn, 'click', () => { if (arrived) show(arrived); });
    on(arriveBackBtn, 'click', () => { clearTimeout(pendingOpen); setArrived(null); if (g3 && g3.glideHome) g3.glideHome(); });
    on(window, 'keydown', e => {
      if (flat) return;
      if (e.key === 'Escape' && station === 'none' && arrived && !e.defaultPrevented) { e.preventDefault(); clearTimeout(pendingOpen); setArrived(null); if (g3 && g3.glideHome) g3.glideHome(); return; }
      if ((e.key === 'Enter' || e.key === ' ') && station === 'none' && arrived && !editable(e.target) && !(e.target && e.target.closest && e.target.closest('button')) && !e.defaultPrevented) { e.preventDefault(); show(arrived); return; }
      if (e.key !== 'Escape' || station === 'none' || e.defaultPrevented) return;
      const a = document.activeElement;
      if (a && a !== document.body && !rootEl.contains(a)) return;
      // Wizard in 3D has no full-screen toggle (fullBtn hidden): leaving full screen would strand the task in the narrow side
      // panel with no way back, so Esc goes back to the room, as "Wróć do pokoju" does.
      e.preventDefault(); if (panel.classList.contains('is-full') && !fullBtn.hidden) setFull(false); else { close(); if (fullBtn.hidden && g3 && g3.glideHome) g3.glideHome(); }
    });

    // ---- 3D ----
    let g3 = null;
    const fontOwned = new Set(); // this room's late-font redraws
    if (flat) setStatus('flat'); else try {
      const T = window.THREE, build = builders[track];
      if (!T || !build || !supported()) throw new Error(!T ? 'THREE missing' : !build ? `no room "${track}"` : 'WebGL unavailable');
      g3 = fontScoped(fontOwned, () => create3d(T, build({ THREE: T, kit, lang, data, reducedMotion })));
    } catch (e) {
      g3 = null;
      console.warn('Rooms: 3D view unavailable, using the panel list.', e && e.message);
      rootEl.querySelectorAll('canvas').forEach(c => c.remove());
      rootEl.classList.add('room-fallback');
      setStatus('fallback');
    }
    if (g3) setStatus('ready');
    if (g3) for (const s of STATIONS) if (!tr(titles[s]) && g3.byKey[s]) btnText[s].textContent = g3.byKey[s].label;
    progress();
    if (flat) { const st = STATIONS.includes(opts.start) && allowed(opts.start) ? opts.start : (frontier() || STATIONS[STATIONS.length - 1]); show(st); }

    // A throw half-way (shader compile, bad spec) must not leave a WebGL context, listeners or a frame loop behind.
    function create3d(T, spec) {
      const local = { raf: 0, off: [], renderer: null, canvas: null, env: null };
      try { return build3d(T, spec, local); } catch (e) {
        cancelAnimationFrame(local.raf); local.off.forEach(f => f());
        if (local.env) local.env.dispose();
        if (local.renderer) { local.renderer.dispose(); local.renderer.forceContextLoss(); }
        if (local.canvas) local.canvas.remove();
        if (spec && spec.dispose) { try { spec.dispose(); } catch (_) { /* reported by the caller */ } }
        handle._debug = { cameraPos: () => null, project: () => null, info: () => null, labels: () => null, room: () => null };
        throw e;
      }
    }
    function build3d(T, spec, local) {
      const lon = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); local.off.push(() => t.removeEventListener(ev, fn, o)); };
      const canvas = local.canvas = el('canvas', { class: 'room-canvas', tabindex: '-1', role: 'img', 'aria-label': L.canvas });
      // No graphics card (the browser draws on the processor): a zoom room is drawn smaller, with simpler shadows, or it
      // would take seconds a frame.
      const soft = !!spec.zoom && (() => { try { const c = document.createElement('canvas'), gl = c.getContext('webgl2'), x = gl.getExtension('WEBGL_debug_renderer_info'), n = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)), l = gl.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(n); } catch (_) { return false; } })();
      const renderer = local.renderer = new T.WebGLRenderer({ canvas, antialias: !soft, powerPreference: 'high-performance' });
      if (spec.zoom) rootEl.classList.add('is-zoom');
      const api = { byKey: {}, glideTo: () => 0, dispose: () => {}, setData: d => { if (spec.setData) { try { spec.setData(d); } catch (err) { console.warn('Rooms: room setData failed', err); } } } };
      renderer.setPixelRatio(soft ? 0.5 : Math.min(window.devicePixelRatio || 1, PR_MAX));
      renderer.outputColorSpace = T.SRGBColorSpace;
      // Neutral keeps the brand yellow and blue at their own hue up to the highlights (ACES bleaches and shifts them).
      renderer.toneMapping = T.NeutralToneMapping;
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = soft ? T.BasicShadowMap : T.PCFSoftShadowMap;
      // Zoom rooms: the furniture stands still, so shadows are drawn again only while something moves (see zTick).
      if (spec.zoom) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }
      rootEl.prepend(canvas);

      renderer.toneMappingExposure = spec.exposure || 1.25;
      const scene = new T.Scene();
      const Z = spec.zoom || null;
      scene.background = spec.backdrop || new T.Color(spec.background != null ? spec.background : 0xdfe3e6);
      if (spec.fog) scene.fog = new T.Fog(spec.fog.color, spec.fog.near, spec.fog.far);
      scene.add(spec.scene);
      const b = spec.bounds, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, span = Math.max(b.x1 - b.x0, b.z1 - b.z0);
      if (spec.lights !== 'none') {
        scene.add(new T.HemisphereLight(0xfffaf2, 0x8a8174, 1.25));
        const sun = new T.DirectionalLight(0xfff6e8, 2.2);
        sun.position.set(cx + span * 0.35, 9, cz + span * 0.25); sun.target.position.set(cx, 0, cz);
        sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
        const sc = sun.shadow.camera, half = span * 0.75; sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 0.5; sc.far = 30;
        sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
        scene.add(sun, sun.target);
      }

      const camera = new T.PerspectiveCamera(Z ? Z.fov : 60, 1, Z ? 4 : 0.05, Z ? 120 : 80);
      camera.rotation.order = 'YXZ';
      const pos = new T.Vector3(...spec.spawn.pos); let yaw = spec.spawn.yaw || 0, pitch = 0;
      const apply = () => { if (Z) return; camera.position.copy(pos); camera.rotation.set(pitch, yaw, 0); };
      apply();

      // Stations: own glow material per mesh, floating label, key lookup from any hit object.
      const hitKey = new Map(), pickables = [];
      for (const st of spec.stations || []) {
        if (!STATIONS.includes(st.key)) continue;
        const mats = [];
        for (const m of st.meshes || []) m.traverse(o => {
          hitKey.set(o, st.key);
          if (o.isMesh && o.material && o.material.emissive && !o.material.userData.roomGlow) {
            // Glow = the material's own colour (and texture), so a lit station gets brighter without changing hue.
            o.material = o.material.clone(); o.material.userData.roomGlow = true; o.material.emissive.copy(o.material.color);
            if (o.material.map && !o.material.emissiveMap) o.material.emissiveMap = o.material.map;
            mats.push(o.material);
          }
        });
        const text = tr(st.label) || st.key;
        const lab = kit.label(text, STATIONS.indexOf(st.key) + 1);
        lab.position.set(st.anchor[0], st.anchor[1] + 0.55, st.anchor[2]);
        spec.scene.add(lab); hitKey.set(lab, st.key);
        api.byKey[st.key] = { ...st, label: text, mats, lab };
      }
      spec.scene.traverse(o => { if (o.isMesh || o.isSprite) pickables.push(o); });

      // ---- reflections: swap the kit's placeholder cube map for the HDR hall, its window on the key light's side ----
      let keyAz = spec.lights !== 'none' ? Math.atan2(0.35, 0.25) : 0.6; /* the engine's own sun, or a guess */ spec.scene.traverse(o => { if (o.isDirectionalLight && o.castShadow) keyAz = Math.atan2(o.position.x - o.target.position.x, o.position.z - o.target.position.z); });
      const cube = texCache.get('env');
      if (cube) {
        const env = local.env = makeEnv(T, renderer, keyAz);
        spec.scene.traverse(o => { for (const m of [].concat(o.material || [])) if (m.envMap === cube) m.envMap = env.texture; });
      }
      // ---- grounding: contact shadows under everything that stands on the floor (spec.contacts, else traced from the
      // room's own geometry)
      // and a soft pool of light on the floor at each station. Both sit outside spec.scene: never picked, so a
      // click on them still walks. ----
      if (spec.contacts !== false) { const cs = spec.contacts ? contactShadows(T, spec.contacts, spec.wallShade === false ? null : b) : footprintShadows(T, spec.scene, b); if (cs) scene.add(cs); }
      const poolTex = falloffTex(T, true), poolGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      for (const k of STATIONS) {
        const st = api.byKey[k]; if (!st || st.pool === false) continue;
        const a = st.anchor, v = (st.view && st.view.pos) || a, p = st.pool || [a[0] + (v[0] - a[0]) * 0.3, a[2] + (v[2] - a[2]) * 0.3];
        const m = new T.Mesh(poolGeo, new T.MeshBasicMaterial({ map: poolTex, color: 0xffe9b0, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
        m.position.set(Math.max(b.x0 + 0.5, Math.min(b.x1 - 0.5, p[0])), 0.01, Math.max(b.z0 + 0.5, Math.min(b.z1 - 0.5, p[1]))); m.scale.set(2.6, 1, 2.6); m.renderOrder = 3;
        scene.add(m); st.poolMesh = m;
      }

      // ---- movement, collision ----
      const cols = spec.colliders || [];
      const blocked = (x, z) => {
        if (x < b.x0 + RADIUS || x > b.x1 - RADIUS || z < b.z0 + RADIUS || z > b.z1 - RADIUS) return true;
        for (const [x0, z0, x1, z1] of cols) { const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1); if (dx * dx + dz * dz < RADIUS * RADIUS) return true; }
        return false;
      };
      const tryMove = (dx, dz) => {
        let moved = false;
        if (dx && !blocked(pos.x + dx, pos.z)) { pos.x += dx; moved = true; }
        if (dz && !blocked(pos.x, pos.z + dz)) { pos.z += dz; moved = true; }
        return moved;
      };
      for (const k of STATIONS) { const st = api.byKey[k]; if (st && st.view && (Z ? blocked(...st.spot) : blocked(st.view.pos[0], st.view.pos[2]))) console.warn(`Rooms: "${track}" station "${k}" view position is blocked by a collider or the walls.`); }
      const keys = new Set();
      let sprintHeld = false;
      const MOVE = { w: 'f', arrowup: 'f', s: 'b', arrowdown: 'b', a: 'l', arrowleft: 'l', d: 'r', arrowright: 'r' };
      lon(window, 'keydown', e => {
        if (e.key === 'Shift') { sprintHeld = true; return; }
        const k = MOVE[e.key.toLowerCase()];
        if (!k || e.ctrlKey || e.metaKey || e.altKey || editable(e.target) || panel.contains(e.target) || (e.target !== document.body && !rootEl.contains(e.target) && e.target !== document.documentElement)) return;
        e.preventDefault(); keys.add(k); glide = null; if (Z) { path = null; setArrived(null); if (station === 'none') api.glideHome(); } clearTimeout(pendingOpen); rootEl.classList.add('room-walked');
      });
      lon(window, 'keyup', e => { if (e.key === 'Shift') { sprintHeld = false; return; } const k = MOVE[e.key.toLowerCase()]; if (k) keys.delete(k); });
      lon(window, 'blur', () => { keys.clear(); sprintHeld = false; });

      // Glides: walk (straight line with collision) or view (fly to a station view, no collision).
      let glide = null;
      const lookAt = (from, to) => { const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2]; return [Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))]; };
      const angDiff = (a, c) => { let d = (c - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
      api.glideTo = key => {
        const st = api.byKey[key]; if (!st) return 0;
        const [ty, tp] = lookAt(st.view.pos, st.view.target);
        const dist = pos.distanceTo(new T.Vector3(...st.view.pos));
        const dur = reducedMotion ? 0 : Math.min(1.1, 0.35 + dist / 7);
        glide = { type: 'view', t0: performance.now(), dur, from: pos.clone(), to: new T.Vector3(...st.view.pos), y0: yaw, dy: angDiff(yaw, ty), p0: pitch, p1: tp };
        if (!dur) { finishGlide(); return 0; }
        return Math.round(dur * 1000);
      };
      // Back to where the walk starts (the door): the whole room in view.
      api.glideHome = () => {
        const to = new T.Vector3(...spec.spawn.pos), dur = reducedMotion ? 0 : Math.min(1.1, 0.35 + pos.distanceTo(to) / 7);
        glide = { type: 'view', t0: performance.now(), dur, from: pos.clone(), to, y0: yaw, dy: angDiff(yaw, spec.spawn.yaw || 0), p0: pitch, p1: 0 };
        if (!dur) finishGlide(); return Math.round(dur * 1000);
      };
      // ---- zoom rooms: the overview camera, the robot, its paths, and the look of locked stations ----
      let drag = null, hover = null; // the pointer (see below)
      let path = null, shot = null, zaz = Z ? Z.az : 0, zel = Z ? Z.el : 0, tZaz = zaz, tZel = zel, cheer = 0, boop = 0, bot = null, botMeshes = new Set(), botBlob = null, tapRipple = null, boopFn = () => {}, setLooks = () => {}, celebrate = () => {}, zTick = () => {};
      if (Z) {
        api.zoom = true; pos.y = EYE; let stir = 4;
        // Light mode: reflections alone take more than half of a frame drawn on the processor. Without them metal would
        // go black, so it turns matt and the sky light makes up for the brightness.
        if (soft) scene.traverse(o => { if (o.isHemisphereLight) o.intensity *= 1.9; for (const m of [].concat(o.material || [])) if (m.envMap) { m.envMap = null; m.metalness = Math.min(m.metalness, 0.15); m.needsUpdate = true; } });
        if (soft) scene.traverse(o => { // fewer and simpler shaders, no fine relief: it would not show at this size
          if (o.isLight && o.shadow) { o.shadow.mapSize.set(1024, 1024); o.shadow.bias = -0.002; }
          for (const m of [].concat(o.material || [])) { m.bumpMap = m.roughnessMap = m.normalMap = null; if (m.map) m.map.anisotropy = 1; }
        });
        // A* on a 0.2 m grid, then straightened; null when there is no way through.
        const G = 0.2, nx = Math.ceil((b.x1 - b.x0) / G), nz = Math.ceil((b.z1 - b.z0) / G);
        const clear = (a, c) => { const n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.08); for (let i = 1; i < n; i++) if (blocked(a[0] + (c[0] - a[0]) * i / n, a[1] + (c[1] - a[1]) * i / n)) return false; return true; };
        const free = new Uint8Array(nx * nz); for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) free[z * nx + x] = blocked(b.x0 + x * G, b.z0 + z * G) ? 0 : 1;
        const cell = p => { let best = -1, d = Infinity; for (let i = 0; i < free.length; i++) if (free[i]) { const e = Math.hypot(b.x0 + (i % nx) * G - p[0], b.z0 + (i / nx | 0) * G - p[1]); if (e < d) { d = e; best = i; } } return best; };
        // Only floor that can be reached from the start counts: no pockets behind furniture.
        { const seen = new Uint8Array(nx * nz), todo = [cell([pos.x, pos.z])]; seen[todo[0]] = 1;
          while (todo.length) { const i = todo.pop(), x = i % nx, z = i / nx | 0; for (const [X, Y] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) { const k = Y * nx + X; if (X >= 0 && Y >= 0 && X < nx && Y < nz && free[k] && !seen[k]) { seen[k] = 1; todo.push(k); } } }
          free.set(seen); }
        const nearest = c => { const i = cell(c), q = [b.x0 + (i % nx) * G, b.z0 + (i / nx | 0) * G]; return !blocked(...c) && clear(c, q) ? c : q; };
        const route = (a, c) => {
          if (clear(a, c)) return [c];
          const s0 = cell(a), e0 = cell(c), cost = new Float32Array(nx * nz).fill(Infinity), est = new Float32Array(nx * nz), from = new Int32Array(nx * nz).fill(-1), queue = [s0], h = i => Math.hypot(i % nx - e0 % nx, (i / nx | 0) - (e0 / nx | 0));
          cost[s0] = 0; est[s0] = h(s0);
          while (queue.length) {
            let k = 0; for (let i = 1; i < queue.length; i++) if (est[queue[i]] < est[queue[k]]) k = i;
            const cur = queue.splice(k, 1)[0]; if (cur === e0) break; const x = cur % nx, z = cur / nx | 0;
            for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
              const X = x + dx, Y = z + dz, i = Y * nx + X; if ((!dx && !dz) || X < 0 || Y < 0 || X >= nx || Y >= nz || !free[i]) continue;
              const q = cost[cur] + Math.hypot(dx, dz); if (q < cost[i]) { if (cost[i] === Infinity) queue.push(i); cost[i] = q; est[i] = q + h(i); from[i] = cur; }
            }
          }
          if (s0 !== e0 && from[e0] < 0) return null;
          const p = [c]; for (let i = e0; i >= 0 && i !== s0; i = from[i]) p.unshift([b.x0 + (i % nx) * G, b.z0 + (i / nx | 0) * G]);
          const out = []; let cur = a, i = 0; while (i < p.length) { let j = p.length - 1; while (j > i && !clear(cur, p[j])) j--; cur = p[j]; out.push(cur); i = j + 1; } return out;
        };
        const lenOf = (a, p) => { let l = 0; for (const c of p) { l += Math.hypot(c[0] - a[0], c[1] - a[1]); a = c; } return l; };
        api.walkTo = (x, z, secs, face) => { const p = route([pos.x, pos.z], nearest([x, z])); if (!p) return false; path = { p, face, v: secs ? Math.max(2.6, lenOf([pos.x, pos.z], p) / secs) : 3 }; return true; };

        bot = kit.robot(); bot.group.scale.setScalar(1.05); scene.add(bot.group); bot.group.position.set(pos.x, 0, pos.z); bot.group.rotation.y = Z.az;
        bot.group.traverse(o => { if (o.isMesh) { botMeshes.add(o); pickables.push(o); } });
        // Soft contact blob shadow right under the robot (scales down & fades as the robot hops).
        const blobTex = (() => {
          const n = 64, c = document.createElement('canvas'); c.width = c.height = n;
          const gr = c.getContext('2d').createRadialGradient(n / 2, n / 2, 2, n / 2, n / 2, n / 2);
          gr.addColorStop(0, 'rgba(20,30,40,0.48)'); gr.addColorStop(0.55, 'rgba(20,30,40,0.18)'); gr.addColorStop(1, 'rgba(20,30,40,0)');
          const ctx = c.getContext('2d'); ctx.fillStyle = gr; ctx.fillRect(0, 0, n, n);
          const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
        })();
        botBlob = new T.Mesh(new T.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
        botBlob.position.set(pos.x, 0.018, pos.z); botBlob.renderOrder = 3; scene.add(botBlob);
        // Click-to-walk floor ripple indicator + hover station halo ring.
        const ripMesh = new T.Mesh(new T.RingGeometry(0.18, 0.25, 36).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x1e8fc2, transparent: true, opacity: 0, depthWrite: false }));
        ripMesh.visible = false; ripMesh.renderOrder = 5; scene.add(ripMesh);
        let ripT = 9;
        tapRipple = (x, z) => { if (reducedMotion) return; ripMesh.position.set(x, 0.036, z); ripMesh.scale.setScalar(0.35); ripMesh.visible = true; ripT = 0; };
        const hoverRing = new T.Mesh(new T.RingGeometry(0.58, 0.72, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffd500, transparent: true, opacity: 0, depthWrite: false }));
        hoverRing.visible = false; hoverRing.renderOrder = 4; scene.add(hoverRing);
        // Footstep dust puffs (pooled spheres rising & fading softly behind the robot).
        const DN = 18, dust = new T.InstancedMesh(new T.IcosahedronGeometry(0.065, 1), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, depthWrite: false }), DN);
        const dustP = Array.from({ length: DN }, () => ({ t: 9, x: 0, y: 0, z: 0, vx: 0, vz: 0, s: 1 }));
        let dustI = 0, dustAcc = 0; dust.count = DN; dust.frustumCulled = false; dust.renderOrder = 4; dust.visible = !reducedMotion && !soft;
        const dO = new T.Object3D(); dO.scale.setScalar(0.0001); dO.updateMatrix();
        for (let i = 0; i < DN; i++) dust.setMatrixAt(i, dO.matrix); dust.instanceMatrix.needsUpdate = true;
        scene.add(dust);
        const spawnDust = (x, z, spread = 0.08) => {
          if (reducedMotion || soft) return;
          const p = dustP[dustI]; dustI = (dustI + 1) % DN;
          const a = Math.random() * 6.28;
          p.t = 0; p.x = x + Math.cos(a) * spread; p.y = 0.06; p.z = z + Math.sin(a) * spread;
          p.vx = Math.cos(a) * 0.28; p.vz = Math.sin(a) * 0.28; p.s = 0.65 + Math.random() * 0.55;
        };
        // The way to the next station: marching breadcrumb dots on the floor, a bobbing golden ring, and orbiting pips.
        const dots = new T.InstancedMesh(new T.CircleGeometry(0.06, 18).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.94, depthWrite: false }), 48), m4 = new T.Matrix4(), dotPos = [];
        dots.count = 0; dots.frustumCulled = false; dots.renderOrder = 4; scene.add(dots);
        const ring = new T.Mesh(new T.RingGeometry(0.42, 0.53, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffd500, transparent: true, opacity: 0.95, depthWrite: false })); ring.visible = false; ring.renderOrder = 4; scene.add(ring);
        const pips = Array.from({ length: 3 }, () => { const m = new T.Mesh(new T.OctahedronGeometry(0.06, 0), new T.MeshBasicMaterial({ color: 0xffe55c, toneMapped: false })); m.visible = false; m.renderOrder = 5; scene.add(m); return m; });
        let states = null, target = null, dirty = true;
        const drawDots = () => {
          dirty = false; dotPos.length = 0; const st = target && api.byKey[target]; let n = 0; ring.visible = !!st;
          if (st) { ring.position.set(st.spot[0], 0.034, st.spot[1]); const p = route([pos.x, pos.z], st.spot) || []; let a = [pos.x, pos.z], left = 0.72; for (const c of p) { const l = Math.hypot(c[0] - a[0], c[1] - a[1]); let d = left; for (; d < l && n < 48; d += 0.36) { const px = a[0] + (c[0] - a[0]) * d / l, pz = a[1] + (c[1] - a[1]) * d / l; dotPos.push([px, pz]); dots.setMatrixAt(n++, m4.makeTranslation(px, 0.032, pz)); } left = d - l; a = c; } }
          dots.count = n; dots.instanceMatrix.needsUpdate = true;
        };

        // Locked stations keep ALL their real textures and colors, just gently dimmed ("waiting in line / powered down"),
        // so students never mistake them for blank/missing textures. Cloned dim materials are cached and disposed cleanly.
        const dimCache = new Map(), dimTint = new T.Color(0x9ca6b2), looks = {};
        const dimMat = m => {
          if (!m) return m;
          if (Array.isArray(m)) return m.map(dimMat);
          let c = dimCache.get(m);
          if (!c) {
            c = m.clone();
            if (c.color) c.color.multiply(dimTint);
            if (c.emissiveIntensity != null) c.emissiveIntensity = 0;
            if (c.roughness != null) c.roughness = Math.max(c.roughness, 0.72);
            dimCache.set(m, c);
          }
          return c;
        };
        for (const k of STATIONS) { const st = api.byKey[k]; if (!st) continue; const list = []; for (const m of st.meshes || []) m.traverse(o => { if (o.isMesh) list.push({ o, m: o.material, dm: dimMat(o.material), vis: o.visible }); }); looks[k] = { list, locked: false, pop: 0 }; }
        const setLook = (k, locked) => {
          const L = looks[k]; if (!L || L.locked === locked) return false; L.locked = locked;
          for (const it of L.list) {
            const additive = [].concat(it.m).some(m => m && m.blending === T.AdditiveBlending);
            it.o.material = locked ? it.dm : it.m;
            it.o.visible = it.vis && !(locked && additive);
          }
          return true;
        };
        local.off.push(() => { for (const k in looks) setLook(k, false); for (const c of dimCache.values()) c.dispose(); dimCache.clear(); });

        // Paper confetti & golden sparkles over a station that has just been finished (or unlocked).
        const N = 84, bits = new T.InstancedMesh(new T.PlaneGeometry(0.1, 0.065), new T.MeshBasicMaterial({ side: T.DoubleSide }), N), fly = [], O = new T.Object3D(), COL = [0xffd500, 0x1e8fc2, 0x00a651, 0xe5322d, 0x7a5ac2, 0xff92b2, 0xffffff]; let flyT = 9;
        for (let i = 0; i < N; i++) bits.setColorAt(i, new T.Color(COL[i % COL.length])); bits.visible = false; bits.frustumCulled = false; scene.add(bits);
        const burstAt = (x, y, z, count = N, power = 1, seed = 5) => {
          if (reducedMotion) return;
          const r = kit.rng(seed); fly.length = 0;
          for (let i = 0; i < count; i++) { const a = r() * 6.28, v = (0.55 + r() * 1.75) * power; fly.push({ p: [x, y, z], v: [Math.cos(a) * v, (2.2 + r() * 2.5) * power, Math.sin(a) * v], r: r() * 6, sp: 4 + r() * 5 }); }
          flyT = 0; bits.visible = true;
        };
        const unlockWave = new T.Mesh(new T.RingGeometry(0.45, 0.65, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffd500, transparent: true, opacity: 0, depthWrite: false }));
        unlockWave.visible = false; unlockWave.renderOrder = 5; scene.add(unlockWave); let waveT = 9;
        celebrate = k => { const st = api.byKey[k]; if (reducedMotion || !st) return; burstAt(st.anchor[0], st.anchor[1] + 0.45, st.anchor[2], N, 1.05, STATIONS.indexOf(k) + 5); cheer = 1; };
        boopFn = () => { if (reducedMotion) return; boop = 1; burstAt(pos.x, 1.35, pos.z, 22, 0.68, Math.floor(clock * 100) + 1); spawnDust(pos.x, pos.z, 0.14); spawnDust(pos.x, pos.z, 0.14); };

        // Changes made while a panel is open wait until the whole room is back in the picture, so the team sees them.
        let shownStates = null;
        const flush = () => {
          if (!states) return; const first = !shownStates;
          for (const k of STATIONS) {
            if (setLook(k, states[k] === 'locked') && !first && states[k] !== 'locked' && !reducedMotion) {
              looks[k].pop = 1;
              const st = api.byKey[k]; if (st) { unlockWave.position.set(st.spot[0], 0.04, st.spot[1]); unlockWave.scale.setScalar(0.3); unlockWave.visible = true; waveT = 0; burstAt(st.anchor[0], st.anchor[1] + 0.3, st.anchor[2], 32, 0.72, 19); }
            }
            if (!first && states[k] === 'done' && shownStates[k] !== 'done') celebrate(k);
          }
          stir = 4; shownStates = { ...states }; target = STATIONS.find(k => states[k] === 'next') || null; dirty = true;
          if (spec.onProgress) { try { spec.onProgress(shownStates); } catch (err) { console.warn('Rooms: room onProgress failed', err); } }
        };
        api.setStates = st => { states = { ...st }; if (!shownStates || (station === 'none' && !shot)) flush(); };

        // Camera: two kinds of pose (the overview, a station's own view); a shot flies from the present one to the next.
        const oP = new T.Vector3(), oT = new T.Vector3(), oQ = new T.Quaternion(), rig = new T.PerspectiveCamera(); let at = null;
        const poseOf = k => {
          if (k) { const v = api.byKey[k].view; rig.position.set(...v.pos); rig.lookAt(...v.target); oP.copy(rig.position); oQ.copy(rig.quaternion); return v.fov || 50; }
          const fov = Z.fov + (IN.fov - Z.fov) * zi, out = 1 - zi, el = Math.max(0.06, zel + (IN.el - Z.el) * zi * zi);
          oT.set(ctr.x + (pos.x - Z.home[0]) * 0.06 * out, ctr.y + (camera.aspect < 0.8 ? 1.3 * out : 0), ctr.z + (pos.z - Z.home[2]) * 0.06 * out);
          const dx = Math.sin(zaz) * Math.cos(el), dy = Math.sin(el), dz = Math.cos(zaz) * Math.cos(el), far = spanAt(zi) / 2 / Math.tan(fov * Math.PI / 360);
          // Inside the room a wall or a tall piece of furniture between the camera and what it looks at pulls the camera closer.
          let d = far; if (zi > 0.05) for (let t = 0.3; t < far; t += 0.08) if (solid(oT.x + dx * t, oT.y + dy * t, oT.z + dz * t)) { d = Math.max(0.9, t - 0.2); break; }
          cut = d < cut * far ? d / far : Math.min(1, cut + 0.03 * (d / far - cut) + (d >= far ? 0.004 : 0)); if (reducedMotion || zi <= 0.05) cut = d / far;
          d = far * cut; rig.position.set(oT.x + dx * d, oT.y + dy * d, oT.z + dz * d); rig.lookAt(oT); oP.copy(rig.position); oQ.copy(rig.quaternion); return fov;
        };
        // How deep the team has gone into the room: zoomTo is where they steer (zMin = furthest back allowed, 1 = closest
        // next to the robot or thing pointed at), zi is where the camera is. spanAt = metres of room in the picture's height.
        const IN = Object.assign({ fov: 50, h: 3, el: 0.24, y: 1.05 }, Z.inside), HOME = new T.Vector3(...Z.home), ctr = HOME.clone(), aim = new T.Vector3(), tall = Z.tall || [];
        const zMin = Math.max(0, Math.min(1, Z.minZoom || 0)), zStart = Math.max(zMin, Math.min(1, Z.startZoom != null ? Z.startZoom : zMin));
        let zoomTo = zStart, zi = zStart, follow = true, cut = 1;
        if (zStart > 0.02) { ctr.set(pos.x, IN.y, pos.z); rootEl.classList.add('is-inside'); }
        const spanAt = z => { const a = Math.max(Z.fit[1], Z.fit[0] / camera.aspect), c = Math.min(4.6, Math.max(IN.h, 2.6 / camera.aspect)); return a * Math.pow(c / a, z); };
        const solid = (x, y, z) => {
          if (Z.enclosed) { if (x < b.x0 + 0.16 || x > b.x1 - 0.16 || z < b.z0 + 0.16 || z > b.z1 - 0.16) return true; }
          else if (y < wallH + 0.1 && (x < b.x0 + 0.12 && x > b.x0 - 0.4 || z < b.z0 + 0.12 && z > b.z0 - 0.4)) return true;
          for (const [x0, z0, x1, z1, h] of tall) if (y < h && x > x0 && x < x1 && z > z0 && z < z1) return true;
          return false;
        }, wallH = Z.wall || 2.7;
        // by > 0 goes in. (cx, cy) = the pointer: the camera heads for what lies under it; without it, for the robot.
        const zoomBy = (by, cx, cy) => {
          const to = Math.max(zMin, Math.min(1, zoomTo + by)); if (to === zoomTo) return false; zoomTo = to; rootEl.classList.toggle('is-inside', to > 0.02); clearTimeout(pendingOpen); paintZoom();
          if (cx == null) { if (by > 0) follow = true; return true; }
          if (by > 0) {
            const hit = cast(cx, cy), fl = ray.ray.intersectPlane(floor, hitP) ? ray.ray.origin.distanceTo(hitP) : Infinity, t = Math.min(hit.dist, fl); follow = false;
            if (t < 60) { ray.ray.at(t, aim); aim.x = Math.max(b.x0 + 0.5, Math.min(b.x1 - 0.5, aim.x)); aim.z = Math.max(b.z0 + 0.5, Math.min(b.z1 - 0.5, aim.z)); aim.y = Math.max(0.9, Math.min(1.5, aim.y)); }
          }
          return true;
        };
        // Two fingers / wheel: allow full 360° orbit inside an enclosed room.
        const zoomStep = (dt, going) => {
          const was = zi, lim = Z.enclosed ? Math.PI * 100 : Z.orbit + (Math.PI - Z.orbit) * zi * zi * zi; zi = reducedMotion ? zoomTo : zi + (zoomTo - zi) * Math.min(1, dt * 7); if (Math.abs(zoomTo - zi) < 0.0008) zi = zoomTo;
          const easeO = reducedMotion ? 1 : Math.min(1, dt * 11);
          if (!Z.enclosed) tZaz = Z.az + Math.max(-lim, Math.min(lim, angDiff(Z.az, tZaz)));
          zaz += (tZaz - zaz) * easeO; zel += (tZel - zel) * easeO;
          if (!Z.enclosed) zaz = Z.az + Math.max(-lim, Math.min(lim, angDiff(Z.az, zaz)));
          if (going && zi > 0.02) follow = true;
          if (zi < was) { ctr.sub(HOME).multiplyScalar(was ? zi / was : 0).add(HOME); }
          else if (zi > was && !follow) { const q = spanAt(zi) / spanAt(was); ctr.sub(aim).multiplyScalar(q).add(aim).lerp(aim, Math.min(1, (zi - was) * 1.6)); }
          if (follow && zi > 0) { const w = Math.min(1, zi / 0.35); aim.set(pos.x, IN.y, pos.z).sub(HOME).multiplyScalar(w).add(HOME); ctr.lerp(aim, reducedMotion ? 1 : Math.min(1, dt * 5)); }
        };
        const zoomBox = el('div', { class: 'room-zoom', role: 'group', 'aria-label': baseGuide.zoomBar }), zBtn = (t, title, go) => { const x = el('button', { type: 'button', title, 'aria-label': title }, t); lon(x, 'click', go); zoomBox.append(x); return x; };
        const zPlus = zBtn('+', baseGuide.zoomIn, () => zoomBy(0.1)), zMinus = zBtn('\u2212', baseGuide.zoomOut, () => zoomBy(-0.1)), zAll = zBtn(baseGuide.zoomAll, baseGuide.zoomAll, () => zoomBy(-1)); zAll.className = 'room-zoom-all'; if (zMin > 0) zAll.hidden = true; rootEl.append(zoomBox);
        const paintZoom = () => { zPlus.disabled = zoomTo >= 1; zMinus.disabled = zoomTo <= zMin; zAll.disabled = zMin > 0 || zoomTo <= 0; }; paintZoom();
        local.off.push(() => zoomBox.remove());
        // At either end the wheel scrolls the page again, but not in the same sweep that got there.
        let wheelAt = 0;
        lon(canvas, 'wheel', e => {
          if (station !== 'none' || shot || at) return; const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1), used = zoomBy(-Math.max(-160, Math.min(160, px)) * (e.ctrlKey ? 0.008 : 0.0013), e.clientX, e.clientY), t = performance.now();
          if (used || t - wheelAt < 350) { e.preventDefault(); wheelAt = t; }
        }, { passive: false });
        lon(window, 'keydown', e => {
          const by = e.key === '+' || e.key === '=' ? 0.1 : e.key === '-' || e.key === '_' ? -0.1 : 0;
          if (!by || station !== 'none' || e.ctrlKey || e.metaKey || e.altKey || editable(e.target) || (e.target !== document.body && !rootEl.contains(e.target))) return; e.preventDefault(); zoomBy(by);
        });
        // Two fingers: pinch.
        const fingers = new Map(); let gap = 0;
        const spread = () => { const [p1, p2] = [...fingers.values()]; return Math.hypot(p1[0] - p2[0], p1[1] - p2[1]); };
        lon(canvas, 'pointerdown', e => { if (e.pointerType !== 'touch') return; fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 2) { gap = spread(); drag = null; } });
        lon(canvas, 'pointermove', e => { if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size !== 2 || station !== 'none' || at) return; drag = null; const n = spread(); if (gap > 10 && n > 10) { const [p1, p2] = [...fingers.values()]; zoomBy(Math.log(n / gap) / Math.log(spanAt(0) / spanAt(1)), (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2); } gap = n; });
        for (const t of ['pointerup', 'pointercancel']) lon(canvas, t, e => { fingers.delete(e.pointerId); });
        api.zoomLevel = () => zi;
        const fly2 = (k, dur) => { if (at === k && !shot) return; at = k; rootEl.classList.toggle('is-away', !!k); shot = dur ? { t0: performance.now(), dur, p: camera.position.clone(), q: camera.quaternion.clone(), f: camera.fov } : null; };
        api.glideTo = k => {
          const st = api.byKey[k]; if (!st) return 0;
          if (states && states[k] !== 'locked') setLook(k, false);
          const face = Math.atan2(st.anchor[0] - st.spot[0], st.anchor[2] - st.spot[1]), dur = reducedMotion ? 0 : 1.35; glide = null;
          if (!dur || !api.walkTo(...st.spot, 1.1, face)) { pos.x = st.spot[0]; pos.z = st.spot[1]; path = null; bot.group.rotation.y = face; dirty = true; }
          fly2(k, dur); return dur ? Math.round(dur * 1000) + 1000 : 0; // a second at the station to look around before its panel opens
        };
        api.glideHome = () => { const dur = reducedMotion ? 0 : 1.05; if (at && zMin === 0 && zoomTo && states && shownStates && STATIONS.some(k => states[k] !== shownStates[k])) { zoomTo = zi = 0; ctr.copy(HOME); rootEl.classList.remove('is-inside'); paintZoom(); } if (at) fly2(null, dur); if (!dur) flush(); return Math.round(dur * 1000); };
        api.atHome = () => !at;
        zTick = (dt, now, moved) => {
          const px = bot.group.position.x, pz = bot.group.position.z; let face = null;
          if (path) {
            let step = path.v * dt; while (path && step > 0) { const [x, z] = path.p[0], dx = x - pos.x, dz = z - pos.z, l = Math.hypot(dx, dz); if (l > 0.001) face = Math.atan2(dx, dz); if (l <= step) { pos.x = x; pos.z = z; step -= l; path.p.shift(); if (!path.p.length) { if (path.face != null) bot.face = path.face; path = null; } } else { pos.x += dx / l * step; pos.z += dz / l * step; step = 0; } }
          } else if (moved) face = Math.atan2(pos.x - px, pos.z - pz);
          const go = Math.hypot(pos.x - px, pos.z - pz) > 1e-4; if (go && face != null) bot.face = face;
          bot.group.position.set(pos.x, 0, pos.z);
          if (bot.face != null) { let d = (bot.face - bot.group.rotation.y) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; bot.group.rotation.y += d * Math.min(1, dt * 11); }
          cheer = Math.max(0, cheer - dt * 0.75); boop = Math.max(0, boop - dt * 1.45);
          // Subtle head glance toward hovered station when idle.
          let lookYaw = 0;
          if (!go && hover && api.byKey[hover]) { const ha = api.byKey[hover].anchor, ang = Math.atan2(ha[0] - pos.x, ha[2] - pos.z); lookYaw = Math.max(-0.55, Math.min(0.55, angDiff(bot.group.rotation.y, ang))); }
          bot.pose(dt, { moving: go, cheer, boop, sprint: go && sprintHeld && !path, still: reducedMotion, lookYaw });
          // Blob shadow tracks robot height & position.
          if (botBlob) { const j = bot.jumpY || 0, bs = Math.max(0.55, 1 - j * 0.85); botBlob.position.set(pos.x, 0.018, pos.z); botBlob.scale.set(bs, 1, bs); botBlob.material.opacity = Math.max(0.28, 0.85 - j * 1.1); }
          // Footstep dust puffs when moving.
          if (go && !reducedMotion && !soft) { dustAcc += dt * (sprintHeld && !path ? 12 : 7.5); while (dustAcc >= 1) { dustAcc -= 1; spawnDust(pos.x, pos.z, 0.11); } }
          if (!reducedMotion && !soft) {
            for (let i = 0; i < DN; i++) {
              const p = dustP[i];
              if (p.t < 0.55) { p.t += dt; const k = p.t / 0.55, s = p.s * (0.65 + k * 0.85) * (1 - k * 0.55); dO.position.set(p.x + p.vx * p.t, p.y + p.t * 0.52, p.z + p.vz * p.t); dO.scale.setScalar(Math.max(0.001, s)); }
              else { dO.scale.setScalar(0.0001); }
              dO.updateMatrix(); dust.setMatrixAt(i, dO.matrix);
            }
            dust.instanceMatrix.needsUpdate = true;
          }
          bot.steps = go ? (bot.steps || 0) + 1 : 0; if (dirty || bot.steps % 14 === 13) drawDots(); else if (!go && bot.was) drawDots(); bot.was = go;
          const home = !at; dots.visible = home; ring.visible = home && !!target;
          // Animate marching breadcrumb dots & bobbing orbiting sparkle pips at next station.
          if (home && dotPos.length && !reducedMotion) {
            const dn = dotPos.length;
            for (let i = 0; i < dn; i++) {
              const wave = 0.72 + 0.42 * Math.pow(0.5 + 0.5 * Math.sin(clock * 5.2 - i * 0.65), 2);
              dO.position.set(dotPos[i][0], 0.032 + (wave - 0.72) * 0.02, dotPos[i][1]); dO.rotation.set(0, 0, 0); dO.scale.set(wave, 1, wave); dO.updateMatrix(); dots.setMatrixAt(i, dO.matrix);
            }
            dots.instanceMatrix.needsUpdate = true;
          }
          if (ring.visible && !reducedMotion) {
            const s = 1 + Math.sin(clock * 3.8) * 0.1; ring.scale.set(s, 1, s);
            const st = target && api.byKey[target];
            pips.forEach((m, i) => { m.visible = !!st; if (st) { const a = clock * 1.9 + i * 2.094; m.position.set(st.spot[0] + Math.cos(a) * 0.48, 0.22 + Math.sin(clock * 3.2 + i) * 0.07, st.spot[1] + Math.sin(a) * 0.48); m.rotation.y = a * 2; } });
          } else pips.forEach(m => { m.visible = false; });
          // Hover ring glow under hovered station.
          const hSt = home && hover && api.byKey[hover];
          if (hSt && hover !== target) { hoverRing.visible = true; hoverRing.position.set(hSt.spot[0], 0.03, hSt.spot[1]); const hs = 1 + (reducedMotion ? 0 : Math.sin(clock * 6) * 0.06); hoverRing.scale.set(hs, 1, hs); hoverRing.material.opacity = 0.55; } else hoverRing.visible = false;
          // Click-to-walk ripple ring.
          if (ripT < 0.65) { ripT += dt; const k = ripT / 0.65, s = 0.35 + (1 - (1 - k) * (1 - k)) * 1.8; ripMesh.scale.set(s, 1, s); ripMesh.material.opacity = (1 - k) * 0.85; } else ripMesh.visible = false;
          // Unlock shockwave ring.
          if (waveT < 0.9) { waveT += dt; const k = waveT / 0.9, s = 0.35 + (1 - (1 - k) * (1 - k)) * 3.4; unlockWave.scale.set(s, 1, s); unlockWave.material.opacity = (1 - k) * 0.9; } else unlockWave.visible = false;
          if (go || cheer > 0 || boop > 0 || (soft ? false : STATIONS.some(k => looks[k] && looks[k].pop > 0))) stir = 4;
          if (stir > 0) { stir--; if (!soft || !go || stir % 2) renderer.shadowMap.needsUpdate = true; }
          if (!at) zoomStep(dt, go);
          const fov = poseOf(at);
          if (shot) {
            const k = Math.min(1, (now - shot.t0) / 1000 / shot.dur), e = k * k * k * (k * (k * 6 - 15) + 10);
            camera.position.lerpVectors(shot.p, oP, e); camera.quaternion.copy(shot.q).slerp(oQ, e); camera.fov = shot.f + (fov - shot.f) * e; if (k >= 1) { shot = null; if (!at) flush(); }
          } else { camera.position.copy(oP); camera.quaternion.copy(oQ); camera.fov = fov; }
          // Backed against a wall the camera would sit in the robot's head: then the team sees through its eyes instead.
          { const l = Math.hypot(camera.position.x - pos.x, camera.position.z - pos.z); const v = !!at || !!shot || zi < 0.3 || l > (bot.group.visible ? 1.35 : 1.6); if (v !== bot.group.visible) { bot.group.visible = v; stir = 4; } }
          camera.near = at || shot ? 0.12 : Math.max(0.12, 4 * Math.pow(1 - zi, 3)); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
          for (const k in looks) { const L = looks[k]; if (L.pop > 0) { L.pop = Math.max(0, L.pop - dt * 1.6); const s = 1 + Math.sin(L.pop * Math.PI * 2) * 0.055 * L.pop; for (const m of api.byKey[k].meshes) m.scale.setScalar(s); } }
          if (flyT < 2.6) {
            flyT += dt;
            for (let i = 0; i < N; i++) {
              const f = fly[i];
              if (f) { f.v[1] -= 5.2 * dt; f.v[0] *= Math.pow(0.55, dt); f.v[2] *= Math.pow(0.55, dt); for (let j = 0; j < 3; j++) f.p[j] += f.v[j] * dt; O.position.set(f.p[0], Math.max(0.03, f.p[1]), f.p[2]); O.rotation.set(f.r + flyT * f.sp, f.r + flyT * (f.sp * 0.6), 0); O.scale.setScalar(Math.max(0.01, 1 - Math.max(0, flyT - 1.6))); }
              else O.scale.setScalar(0.0001);
              O.updateMatrix(); bits.setMatrixAt(i, O.matrix);
            }
            bits.instanceMatrix.needsUpdate = true;
          } else bits.visible = false;
        };
      }
      function finishGlide() { if (glide && glide.type === 'view') { pos.copy(glide.to); yaw = glide.y0 + glide.dy; pitch = glide.p1; } glide = null; apply(); }

      // ---- pointer: drag to look, click to pick ----
      const ray = new T.Raycaster(), ndc = new T.Vector2(), floor = new T.Plane(new T.Vector3(0, 1, 0), 0), hitP = new T.Vector3();
      ray.camera = camera;
      const cast = (cx, cy) => {
        const r = canvas.getBoundingClientRect();
        ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const hits = ray.intersectObjects(pickables, false);
        for (const h of hits) { if (!h.object.visible) continue; if (botMeshes.has(h.object)) return { bot: true, dist: h.distance }; let o = h.object; while (o && !hitKey.has(o)) o = o.parent; if (o) return { key: hitKey.get(o), dist: h.distance }; if (!h.object.isSprite) return { dist: h.distance }; }
        return { dist: Infinity };
      };
      lon(canvas, 'pointerdown', e => { if (e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false, id: e.pointerId }; try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointer */ } });
      lon(canvas, 'pointermove', e => {
        if (drag && e.pointerId === drag.id) {
          if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 5) drag.moved = true;
          if (drag.moved && Z) { if (station === 'none') { setArrived(null); api.glideHome(); tZaz -= (e.clientX - drag.x) * (0.0042 + 0.0022 * api.zoomLevel()); const elMax = Z.enclosed ? 0.55 : Z.el + 0.25 + 0.4 * api.zoomLevel(), elMin = Z.enclosed ? -0.18 : Z.el - 0.2; tZel = Math.max(elMin, Math.min(elMax, tZel + (e.clientY - drag.y) * 0.0032)); clearTimeout(pendingOpen); rootEl.classList.add('room-walked'); } }
          else if (drag.moved) { yaw -= (e.clientX - drag.x) * LOOK_RATE; pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, pitch - (e.clientY - drag.y) * LOOK_RATE)); if (glide && glide.type === 'view') glide = null; clearTimeout(pendingOpen); rootEl.classList.add('room-walked'); }
          drag.x = e.clientX; drag.y = e.clientY; return;
        }
        if (e.pointerType === 'mouse') { const res = cast(e.clientX, e.clientY), h = res.key || null; canvas.style.cursor = (h || res.bot) ? 'pointer' : ''; if (h !== hover) hover = h; }
      });
      const endDrag = e => {
        if (!drag || e.pointerId !== drag.id) return;
        const d = drag; drag = null;
        if (d.moved || e.type === 'pointercancel' || performance.now() - d.t > 600) return;
        const hit = cast(e.clientX, e.clientY);
        if (hit.bot && Z && station === 'none') { boopFn(); return; }
        if (hit.key) { visit(hit.key); return; }
        // In a zoom room a click on furniture also counts: the robot goes to the nearest free spot.
        if (ray.ray.intersectPlane(floor, hitP) && (Z ? hitP.x > b.x0 - 0.8 && hitP.x < b.x1 + 0.8 && hitP.z > b.z0 - 0.8 && hitP.z < b.z1 + 0.8 : ray.ray.origin.distanceTo(hitP) <= hit.dist + 0.05)) {
          const tx = Math.max(b.x0 + RADIUS, Math.min(b.x1 - RADIUS, hitP.x)), tz = Math.max(b.z0 + RADIUS, Math.min(b.z1 - RADIUS, hitP.z));
          if (Z) { if (station === 'none') { setArrived(null); api.glideHome(); api.walkTo(tx, tz); if (tapRipple) tapRipple(tx, tz); } } else glide = { type: 'walk', tx, tz };
          clearTimeout(pendingOpen); rootEl.classList.add('room-walked');
        }
      };
      lon(canvas, 'pointerup', endDrag); lon(canvas, 'pointercancel', endDrag);
      lon(canvas, 'pointerleave', () => { if (hover) { hover = null; canvas.style.cursor = ''; } });
      lon(canvas, 'webglcontextlost', e => { e.preventDefault(); toFallback('WebGL context lost'); });

      // ---- size ----
      const resize = () => {
        const w = rootEl.clientWidth, h = rootEl.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      };
      resize();
      if (window.ResizeObserver) { const bar = rootEl.querySelector('.room-toolbar'), ro = new ResizeObserver(() => { resize(); if (bar) rootEl.style.setProperty('--room-bar-h', bar.offsetHeight + 'px'); }); ro.observe(rootEl); if (bar) ro.observe(bar); local.off.push(() => ro.disconnect()); } else lon(window, 'resize', resize);

      // ---- loop ----
      let last = performance.now(), clock = 0, tickBroken = false;
      const near = new T.Vector3(), fwd = new T.Vector3(), rel = new T.Vector3();
      // Labels keep a steady on-screen size: LABEL_PX tall up close, easing to LABEL_PX_FAR at a distance (cap height
      // about 14-17 px), fade out closer than ~1.5 m and hide while a panel is open (they would cover the view).
      const shown = [], scr = new T.Vector3();
      function sizeLabel(lab, hide) {
        const base = lab.userData.base || (lab.userData.base = lab.position.clone());
        lab.position.copy(base); if (Z) lab.position.y += 0.6 * api.zoomLevel();
        rel.copy(lab.position).sub(Z ? camera.position : pos);
        const depth = rel.dot(camera.getWorldDirection(fwd)), dist = rel.length(), vh = canvas.clientHeight || 1;
        const px = Z ? (canvas.clientWidth < 700 ? 30 : 38) : LABEL_PX - (LABEL_PX - LABEL_PX_FAR) * Math.max(0, Math.min(1, (depth - 3) / 11));
        const hw = Math.max(0.01, px * Math.max(depth, 0.1) * 2 * Math.tan(camera.fov * Math.PI / 360) / vh);
        lab.scale.set(hw * (lab.userData.aspect || 4), hw, 1);
        lab.material.opacity = hide ? 0 : Math.max(0, Math.min(1, (dist - 1.0) / 0.5));
        lab.visible = lab.material.opacity > 0.01;
        if (lab.visible && depth > 0.1) {
          scr.copy(lab.position).project(camera);
          const sy = (1 - scr.y) / 2 * vh;
          shown.push({ lab, depth, x: (scr.x + 1) / 2 * canvas.clientWidth, y: sy, y0: sy, h: px, w: px * (lab.userData.aspect || 4), mPerPx: hw / px });
        }
      }
      // A farther label that would cover a nearer one moves up on screen until it clears (nearest labels stay put).
      function declutter() {
        shown.sort((a, b) => a.depth - b.depth);
        for (let i = 0; i < shown.length; i++) {
          const L = shown[i];
          for (let pass = 0; pass < 4; pass++) {
            let moved = false;
            for (let j = 0; j < i; j++) {
              const P = shown[j];
              if (Math.abs(L.x - P.x) * 2 < L.w + P.w && Math.abs(L.y - P.y) * 2 < L.h + P.h) { L.y = P.y - (L.h + P.h) / 2 - 3; moved = true; }
            }
            if (!moved) break;
          }
          if (L.y0 - L.y > 0.5) L.lab.position.y = L.lab.userData.base.y + (L.y0 - L.y) * L.mPerPx;
        }
        shown.length = 0;
      }
      function frame(now) {
        local.raf = 0; if (disposed) return;
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; clock += dt;
        let stepped = false;
        if (keys.size) {
          const f = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0), s = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0);
          if (f || s) {
            const len = Math.hypot(f, s), sp = SPEED * (sprintHeld ? 1.55 : 1) * dt / len, yw = Z ? zaz : yaw, sy = Math.sin(yw), cy = Math.cos(yw);
            stepped = tryMove((-sy * f + cy * s) * sp, (-cy * f - sy * s) * sp);
          }
        } else if (glide && glide.type === 'walk') {
          const dx = glide.tx - pos.x, dz = glide.tz - pos.z, d = Math.hypot(dx, dz), st = Math.min(d, SPEED * dt);
          if (d < 0.02 || !tryMove(dx / d * st, dz / d * st)) glide = null;
        } else if (glide && glide.type === 'view') {
          // Wall-clock, so a slow GPU still arrives when the panel opens.
          const k = Math.min(1, Math.max(0, (now - glide.t0) / 1000 / glide.dur)), e = k * k * (3 - 2 * k);
          pos.lerpVectors(glide.from, glide.to, e); yaw = glide.y0 + glide.dy * e; pitch = glide.p0 + (glide.p1 - glide.p0) * e;
          if (k >= 1) finishGlide();
        }
        if (!(glide && glide.type === 'view') && Math.abs(pos.y - EYE) > 1e-4) pos.y += (EYE - pos.y) * Math.min(1, dt * 4);
        apply(); zTick(dt, now, stepped);
        // Glow: gentle pulse, brighter on hover, when near, and for the open station.
        for (const k of STATIONS) {
          const st = api.byKey[k]; if (!st) continue;
          near.set(...st.anchor);
          const dist = near.distanceTo(pos), base = reducedMotion ? 0.14 : 0.06 + 0.14 * (0.5 + 0.5 * Math.sin(clock * 2.4 + STATIONS.indexOf(k)));
          const v = k === hover || k === station ? 0.42 : dist < 2.4 ? 0.26 : base;
          // Seen from above the labels and the ring already lead: only hovering lights a station, so papers keep their colours.
          for (const m of st.mats) m.emissiveIntensity = Z ? (k === hover && station === 'none' ? 0.16 : 0) : v;
          if (st.poolMesh) st.poolMesh.material.opacity = Z ? 0 : 0.16 + v;
          sizeLabel(st.lab, station !== 'none' || (Z && !(api.atHome() && !shot)));
        }
        declutter();
        if (spec.tick && !tickBroken) { try { spec.tick(dt, { reducedMotion, clock, soft }); } catch (err) { tickBroken = true; console.error('Rooms: room tick failed', err); } }
        renderer.render(scene, camera);
        if (!document.hidden) local.raf = window.requestAnimationFrame(frame);
      }
      lon(document, 'visibilitychange', () => { if (!document.hidden && !local.raf && !disposed) { last = performance.now(); local.raf = window.requestAnimationFrame(frame); } });
      frame(performance.now());

      handle._debug = {
        cameraPos: () => Z ? camera.position.toArray() : [pos.x, pos.y, pos.z],
        // Zoom rooms: where the robot stands and whether the whole room is in the picture.
        player: () => Z ? { x: pos.x, z: pos.z, home: api.atHome() && !shot, zoom: api.zoomLevel() } : null,
        project(key) {
          const st = api.byKey[key]; if (!st) return null;
          const v = new T.Vector3(...st.anchor).project(camera), r = canvas.getBoundingClientRect();
          return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
        },
        info: () => renderer.info,
        // The room's own state for tests (spec.debug), e.g. the photo set the vision monitor draws.
        room: () => (spec.debug ? spec.debug() : null),
        // Station labels as drawn: projected height in CSS px, centre, and whether they show.
        labels() {
          const r = canvas.getBoundingClientRect(), up = new T.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
          return STATIONS.filter(k => api.byKey[k]).map(k => {
            const lab = api.byKey[k].lab, half = up.clone().multiplyScalar(lab.scale.y / 2);
            const a = lab.position.clone().add(half).project(camera), c = lab.position.clone().sub(half).project(camera), m = lab.position.clone().project(camera);
            const hh = Math.abs(a.y - c.y) / 2 * r.height;
            return { key: k, visible: lab.visible && lab.material.opacity > 0.01, h: +hh.toFixed(1), w: Math.round(hh * (lab.userData.aspect || 1)), x: Math.round(r.left + (m.x + 1) / 2 * r.width), y: Math.round(r.top + (1 - m.y) / 2 * r.height) };
          });
        },
      };
      api.dispose = () => {
        cancelAnimationFrame(local.raf); local.raf = 0;
        local.off.forEach(f => f()); local.off.length = 0;
        if (spec.dispose) { try { spec.dispose(); } catch (err) { console.warn('Rooms: room dispose failed', err); } }
        const seen = new Set();
        scene.traverse(o => {
          if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
          for (const m of [].concat(o.material || [])) {
            if (seen.has(m)) continue; seen.add(m);
            for (const v of Object.values(m)) if (v && v.isTexture && !seen.has(v) && !sharedTex.has(v)) { seen.add(v); v.dispose(); }
            m.dispose();
          }
        });
        if (local.env) { local.env.dispose(); local.env = null; }
        renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
        handle._debug = { cameraPos: () => null, project: () => null, info: () => null, labels: () => null, room: () => null };
      };
      return api;
    }

    function toFallback(why) {
      if (!g3) return;
      console.warn('Rooms: switching to the panel list.', why);
      const g = g3; g3 = null; try { g.dispose(); } catch (_) { /* context already gone */ }
      rootEl.classList.add('room-fallback'); setStatus('fallback');
    }

    function dispose() {
      if (disposed) return;
      disposed = true; clearTimeout(pendingOpen);
      for (const f of fontOwned) fontWaiters.delete(f); fontOwned.clear();
      if (g3) { try { g3.dispose(); } catch (e) { console.warn('Rooms: dispose failed', e); } g3 = null; }
      domOff.forEach(f => f()); domOff.length = 0;
      if (live.get(host) === handle) live.delete(host);
      // The panels belong to the app: take them out of the slots first, so they survive (detached, listeners and
      // typed values intact) instead of going away with the room.
      for (const s of STATIONS) slots[s].replaceChildren();
      rootEl.remove();
      handle.status = 'disposed';
    }
    return handle;
  }

  window.Rooms = {
    STATIONS: STATIONS.slice(),
    supported,
    define(track, build) { builders[track] = build; },
    mount,
    kit,
    _debug: { fontWaiters: () => fontWaiters.size },
  };
})();
