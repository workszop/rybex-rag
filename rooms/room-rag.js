// Room "rag": the quality office at Rybex Mirszyce as a model seen from above (spec.zoom in rooms/engine.js). The right
// and the front wall are cut away; the team steers a robot between five stations, and the camera flies down to eye level
// at each of them. Stations: brief = the memo on the manager's desk, data = the procedures cabinet (data.docs), method =
// the whiteboard, experiment = the knowledge terminal, results = the meeting table with a wall screen.
// The papers lying around are the app's own documents: data.sheets = [{ id, title, paras }] (the current procedures).
// Classic script; needs rooms/engine.js (window.Rooms) first.
(function () {
  'use strict';
  if (!window.Rooms) return;
  const W = 9, D = 12, H = 2.7;                      // x -4.5..4.5, z -6..6, walls 2.7 m
  const WIN = { z0: 2.3, z1: 4.1, y0: 1.05, y1: 2.3 }; // the window in the left wall
  const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive, system-ui';

  Rooms.define('rag', ({ THREE: T, kit, lang, data }) => {
    const tx = (pl, en) => lang === 'en' ? en : pl;
    const tex = kit.tex, g = new T.Group();
    const d = (data && data.rag) || data || {};
    const docs = (Array.isArray(d.docs) ? d.docs : []).map(String).filter(Boolean).slice(0, 10);
    const sheets = (Array.isArray(d.sheets) ? d.sheets : []).filter(s => s && s.id && Array.isArray(s.paras));
    const sheetOf = i => sheets.length ? sheets[i % sheets.length] : null;
    const titleOf = id => (sheets.find(s => s.id === id) || {}).title || '';

    // ---- materials ----
    const M = {
      floor: kit.mat(0xffffff, { map: kit.tile(tex.herringbone('#cf9a62'), W / 2, D / 2), rough: 0.56, roughMap: [3.1, 4.3], bump: 0.018, bumpMap: kit.tile(tex.herringboneBump(), W / 2, D / 2) }),
      wall: kit.mat(0xffffff, { map: tex.plaster('#fcf4e6'), rough: 0.94 }),
      accent: kit.mat(0xffffff, { map: tex.plaster('#2a76b2'), rough: 0.9 }),
      boards: kit.mat(0xffffff, { map: tex.boards('#a8d3e6'), rough: 0.52 }),
      boardsBlue: kit.mat(0xffffff, { map: tex.boards('#1e5e94'), rough: 0.52 }),
      white: kit.mat(0xfcfaf5, { rough: 0.4 }),
      cream: kit.mat(0xf5ede0, { rough: 0.65 }),
      base: kit.mat(0xfdfaf3, { rough: 0.6 }),
      frame: kit.mat(0x4d545b, { rough: 0.36, metal: 0.55 }),
      oak: kit.mat(0xffffff, { map: tex.veneer('#ddb07a'), rough: 0.46, roughMap: [2, 2] }),
      walnut: kit.mat(0xffffff, { map: tex.veneer('#96623d'), rough: 0.38, roughMap: [2, 2] }),
      lam: kit.mat(0xf5f2eb, { rough: 0.48 }),
      blotter: kit.mat(0x284e68, { rough: 0.78 }),
      grey: kit.mat(0xb8bec4, { rough: 0.32, metal: 0.62 }),
      dark: kit.mat(0x262930, { rough: 0.35 }),
      felt: kit.mat(0xffffff, { map: tex.weave('#2f8f6b'), rough: 0.95, bump: 0.012, bumpMap: tex.weaveBump() }),
      seat: kit.mat(0xffffff, { map: tex.weave('#2d7dad'), rough: 0.9, bump: 0.014, bumpMap: tex.weaveBump() }),
      seatB: kit.mat(0xffffff, { map: tex.weave('#e5a524'), rough: 0.9, bump: 0.014, bumpMap: tex.weaveBump() }),
      coral: kit.mat(0xffffff, { map: tex.weave('#e06b52'), rough: 0.9, bump: 0.014, bumpMap: tex.weaveBump() }),
      curtain: kit.mat(0xffffff, { map: tex.weave('#f8f2e4'), rough: 0.92 }),
      kraft: kit.mat(0xffffff, { map: tex.cardboard(), rough: 0.86 }),
      cork: kit.mat(0xffffff, { map: tex.cork(), rough: 0.95, bump: 0.018 }),
      ...kit.plantMaterials(),
      alu: kit.mat(0xd7dbde, { map: tex.brushedSteel(), rough: 0.3, metal: 0.8 }),
      brass: kit.mat(0xe0b14b, { rough: 0.22, metal: 0.92 }),
      paper: kit.mat(0xfdfbf4, { rough: 0.84 }),
      red: kit.mat(0xe53c30, { rough: 0.3 }), yellow: kit.mat(0xffcc24, { rough: 0.34 }), green: kit.mat(0x18a558, { rough: 0.38 }), blue: kit.mat(0x1f6fae, { rough: 0.34 }),
      teal: kit.mat(0x28b2c4, { rough: 0.32 }),
      gold: kit.mat(0xf5bc34, { rough: 0.18, metal: 0.92 }), silver: kit.mat(0xd9dee2, { rough: 0.2, metal: 0.92 }), bronze: kit.mat(0xcd8447, { rough: 0.25, metal: 0.88 }),
      kbTop: kit.mat(0xffffff, { map: tex.keyboard(), rough: 0.42 }),
    };
    M.curtain.side = T.DoubleSide;
    // Animated props registry (updated inside tick; frozen when reducedMotion is true).
    const steamMotes = [], aquFish = [], aquBubbles = [], coolerBubbles = [], kelpBlades = [], dustData = [];
    let clockSecHand = null, clockMinHand = null, clockHrHand = null, swayPlant = null, harbourBoat = null, gullGroup = null, kioskCursor = null, kioskBtnGlow = null, printerLed = null, cupSparkle = [];

    // ---- printed matter ----
    const ink = '#22252b', soft = '#6b6a66', blue = '#1f5f9e', R = 'Raleway, system-ui, sans-serif';
    const T2 = (fn, w = 620, h = 877) => { const t = kit.canvasTexture(w, h, fn); t.anisotropy = 8; return t; };
    // Text in lines of at most mw; returns the next free y. Stops at maxY.
    const para = (c, text, x, y, mw, lh, maxY = Infinity) => {
      let line = ''; for (const word of String(text).split(' ')) { const t = line ? line + ' ' + word : word; if (c.measureText(t).width > mw && line) { if (y > maxY) return y; c.fillText(line, x, y); y += lh; line = word; } else line = t; }
      if (line && y <= maxY) { c.fillText(line, x, y); y += lh; } return y;
    };
    const logo = (c, x, y, k = 1) => { c.save(); c.translate(x, y); c.scale(k, k); c.fillStyle = '#ffd500'; c.beginPath(); c.ellipse(0, 0, 58, 24, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#1c1917'; c.font = `800 25px ${R}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('RYBEX', 0, 2); c.restore(); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; };
    const sheen = (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#fffefa'); gr.addColorStop(1, '#f6f1e4'); c.fillStyle = gr; c.fillRect(0, 0, w, h); };
    const seal = (c, x, y, col, top, mid, rot = -0.22) => { c.save(); c.translate(x, y); c.rotate(rot); c.globalAlpha = 0.78; c.strokeStyle = c.fillStyle = col; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, 66, 0, Math.PI * 2); c.stroke(); c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 57, 0, Math.PI * 2); c.stroke(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 17px ${R}`; c.fillText(top, 0, -22); c.font = `800 25px ${R}`; c.fillText('RYBEX', 0, 4); c.font = `700 14px ${R}`; c.fillText(mid, 0, 28); c.restore(); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; };
    const sign = (c, x, y, col = '#23408f') => { c.strokeStyle = col; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + 18, y - 46, x + 34, y - 30, x + 20, y + 6); c.bezierCurveTo(x + 40, y - 24, x + 52, y - 18, x + 58, y - 2); c.bezierCurveTo(x + 72, y - 22, x + 84, y - 12, x + 92, y - 2); c.bezierCurveTo(x + 112, y - 14, x + 124, y - 6, x + 150, y - 12); c.stroke(); };
    // A page of a procedure, set from the document the students also get at the cabinet.
    const drawProc = (s, page = 0) => (c, w, h) => {
      sheen(c, w, h); c.fillStyle = blue; c.fillRect(0, 0, w, 78); logo(c, 82, 39); c.fillStyle = '#fff'; c.font = `800 34px ${R}`; c.fillText(s ? s.id : 'PROCES', 168, 51); c.font = `600 18px ${R}`; c.textAlign = 'right'; c.fillText(tx('Procedura', 'Procedure'), w - 32, 46); c.textAlign = 'left';
      c.fillStyle = ink; c.font = `800 36px ${R}`; let y = para(c, s ? s.title : tx('Procedura', 'Procedure'), 40, 134, w - 80, 40);
      c.fillStyle = '#ffd500'; c.fillRect(40, y - 22, 92, 7); y += 24;
      if (s) s.paras.slice(page).forEach((p, i) => { if (y > h - 150) return; c.fillStyle = blue; c.font = `800 19px ${R}`; c.fillText('\u00a7' + (i + 1 + page), 40, y); c.fillStyle = ink; c.font = `500 18px ${R}`; y = para(c, p, 82, y, w - 124, 25, h - 128) + 12; });
      else { c.fillStyle = '#c9c6bd'; for (let i = 0; i < 18; i++) c.fillRect(40, y + i * 30, w - 100 - (i * 53) % 150, 9); }
      c.fillStyle = '#d9d4c7'; c.fillRect(40, h - 96, w - 80, 2); c.fillStyle = soft; c.font = `600 15px ${R}`; c.fillText('Rybex Mirszyce', 40, h - 62); sign(c, w - 370, h - 52); seal(c, w - 106, h - 98, '#1f5f9e', tx('DZIAŁ', 'QUALITY'), tx('JAKOŚCI', 'DEPT.'));
    };
    const drawMemo = (c, w, h) => {
      sheen(c, w, h); logo(c, 98, 62, 1.15); c.fillStyle = ink; c.font = `800 52px ${R}`; c.textAlign = 'right'; c.fillText(tx('NOTATKA', 'MEMO'), w - 40, 80); c.textAlign = 'left'; c.fillStyle = blue; c.fillRect(40, 112, w - 80, 6);
      c.font = `600 24px ${R}`; [[tx('Od', 'From'), tx('Piotr Zielak, dział jakości', 'Piotr Zielak, quality department')], [tx('Do', 'To'), tx('zespół projektowy', 'the project team')], [tx('Sprawa', 'Re'), tx('pytania o procedury na zmianie', 'questions about procedures on shift')]].forEach(([a, b], i) => { c.fillStyle = soft; c.fillText(a, 40, 164 + i * 40); c.fillStyle = ink; c.fillText(b, 152, 164 + i * 40); });
      c.fillStyle = 'rgba(255,213,0,.5)'; c.font = `800 38px ${R}`; { const s = tx('Partia RYB-261031-L2 wróciła', 'Batch RYB-261031-L2 came back'); c.fillRect(32, 304, c.measureText(s).width + 16, 48); c.fillStyle = ink; c.fillText(s, 40, 341); }
      c.font = `500 32px ${R}`; let y = para(c, tx('Sieć zwróciła szprot w oleju. Pracownicy szukają w procedurach, co zrobić z taką partią, i tracą na to czas.', 'A retail chain returned the sprats in oil. The staff search the procedures for what to do with such a batch, and lose time.'), 40, 412, w - 80, 45) + 20;
      y = para(c, tx('Potrzebujemy asystenta, który odpowie na pytanie i pokaże, z którego dokumentu korzysta.', 'We need an assistant that answers the question and shows which document it used.'), 40, y, w - 80, 45) + 22;
      c.fillStyle = '#c4261d'; c.font = `800 32px ${R}`; c.fillText(tx('Dokumenty są w szafie.', 'The documents are in the cabinet.'), 40, y); sign(c, 48, h - 74); c.fillStyle = soft; c.font = `600 18px ${R}`; c.fillText('P. Zielak', 58, h - 36); seal(c, w - 112, h - 104, '#c4261d', tx('PILNE', 'URGENT'), tx('JAKOŚĆ', 'QUALITY'), 0.16);
    };
    const tinArt = (c, x, y, k) => { c.save(); c.translate(x, y); c.scale(k, k); c.fillStyle = '#c3cad0'; c.beginPath(); c.ellipse(0, 46, 92, 26, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#1f6fae'; c.fillRect(-92, -34, 184, 80); c.fillStyle = '#ffd500'; c.fillRect(-92, -8, 184, 26); c.fillStyle = '#eef1f3'; c.beginPath(); c.ellipse(0, -34, 92, 26, 0, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#9aa4ab'; c.lineWidth = 3; c.beginPath(); c.ellipse(0, -34, 74, 19, 0, 0, Math.PI * 2); c.stroke(); c.restore(); };
    const drawReturn = (c, w, h) => { // the returned batch: a form with a photo, clipped on
      sheen(c, w, h); c.fillStyle = '#c4261d'; c.fillRect(0, 0, 16, h); logo(c, 100, 56); c.fillStyle = ink; c.font = `800 42px ${R}`; c.fillText(tx('Zwrot z sieci', 'Return from a chain'), 184, 68);
      [[tx('Partia', 'Batch'), 'RYB-261031-L2'], [tx('Produkt', 'Product'), tx('Szprot w oleju', 'Sprats in oil')]].forEach(([a, b], i) => { c.strokeStyle = '#d6d0c2'; c.lineWidth = 2; c.strokeRect(44, 112 + i * 62, w - 84, 62); c.fillStyle = soft; c.font = `600 24px ${R}`; c.fillText(a, 60, 151 + i * 62); c.fillStyle = ink; c.font = `800 33px ${R}`; c.fillText(b, 184, 152 + i * 62); });
      c.save(); c.translate(w / 2 + 8, 440); c.rotate(-0.035); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 14; c.fillStyle = '#fff'; c.fillRect(-190, -150, 380, 310); c.shadowBlur = 0; c.fillStyle = '#dfc8a0'; c.fillRect(-172, -132, 344, 238); tinArt(c, -62, -6, 1); tinArt(c, 66, 34, 0.94); c.fillStyle = ink; c.font = `600 24px ${HAND}`; c.textAlign = 'center'; c.fillText('L2', 0, 142); c.restore(); c.textAlign = 'left';
      c.fillStyle = '#c9c6bd'; for (let i = 0; i < 5; i++) c.fillRect(44, 660 + i * 32, 480 - (i * 67) % 170, 9);
    };
    const drawTry = n => (c, w, h) => { // a form for one try: empty on purpose, the numbers come from the team's own runs
      sheen(c, w, h); const col = ['#1f6fae', '#18a558', '#7a5ac2'][n - 1]; c.fillStyle = col; c.fillRect(0, 0, w, 150); c.fillStyle = '#fff'; c.font = `800 74px ${R}`; c.fillText(tx('Próba ', 'Try ') + n, 40, 102);
      c.fillStyle = ink; c.font = `700 36px ${R}`; [tx('Co zmieniamy?', 'What do we change?'), tx('Poprawne odpowiedzi', 'Correct answers'), tx('Źródło podane', 'Source given')].forEach((t, i) => { c.fillStyle = ink; c.fillText(t, 44, 206 + i * 100); c.strokeStyle = '#cfc9bb'; c.lineWidth = 3; c.strokeRect(44, 220 + i * 100, w - 88, 46); });
      c.strokeStyle = '#8d8a82'; c.lineWidth = 4; c.beginPath(); c.moveTo(70, 530); c.lineTo(70, h - 70); c.lineTo(w - 50, h - 70); c.stroke(); c.setLineDash([10, 10]); c.strokeStyle = '#d5cfc1'; c.lineWidth = 2; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(74, 560 + i * 62); c.lineTo(w - 50, 560 + i * 62); c.stroke(); } c.setLineDash([]);
    };
    const drawCheck = (c, w, h) => {
      sheen(c, w, h); c.fillStyle = '#18a558'; c.fillRect(0, 0, w, 70); c.fillStyle = '#fff'; c.font = `800 32px ${R}`; c.fillText(tx('Przekazanie zmiany', 'Shift handover'), 34, 47);
      for (let i = 0; i < 12; i++) { const y = 122 + i * 56; c.strokeStyle = '#8d8a82'; c.lineWidth = 3; c.strokeRect(40, y, 30, 30); if (i < 8) { c.strokeStyle = '#23408f'; c.lineWidth = 5; c.beginPath(); c.moveTo(45, y + 14); c.lineTo(55, y + 26); c.lineTo(80, y - 6); c.stroke(); } c.fillStyle = '#bdb9ae'; c.fillRect(96, y + 10, 300 + (i * 71) % 150, 10); }
      c.strokeStyle = 'rgba(122,72,30,.32)'; c.lineWidth = 9; c.beginPath(); c.arc(w - 120, h - 150, 72, 0.4, 5.9); c.stroke(); // a mug stood here
    };
    const drawLabel = (c, w, h) => { // proof of the can label
      c.fillStyle = '#fffdf6'; c.fillRect(0, 0, w, h); c.fillStyle = '#1f6fae'; c.fillRect(40, 40, w - 80, h - 80); c.fillStyle = '#ffd500'; c.fillRect(40, h * 0.52, w - 80, h * 0.2); c.fillStyle = '#1c1917'; c.font = `800 ${Math.round(h * 0.13)}px ${R}`; c.textAlign = 'center'; c.fillText(tx('SZPROT W OLEJU', 'SPRATS IN OIL'), w / 2, h * 0.665); fish(c, w * 0.5, h * 0.3, h * 0.0021, '#fff'); c.fillStyle = '#fff'; c.font = `700 ${Math.round(h * 0.075)}px ${R}`; c.fillText('170 g', w / 2, h * 0.83); c.textAlign = 'left';
      c.strokeStyle = '#1c1917'; c.lineWidth = 2; for (const [x, y] of [[40, 40], [w - 40, 40], [40, h - 40], [w - 40, h - 40]]) { c.beginPath(); c.moveTo(x - 26, y); c.lineTo(x + 26, y); c.moveTo(x, y - 26); c.lineTo(x, y + 26); c.stroke(); }
    };
    function fish(c, x, y, k, col) { c.save(); c.translate(x, y); c.scale(k, k); c.fillStyle = col; c.beginPath(); c.moveTo(-150, 0); c.quadraticCurveTo(-20, -84, 110, 0); c.quadraticCurveTo(-20, 84, -150, 0); c.moveTo(92, 0); c.lineTo(166, -50); c.lineTo(166, 50); c.closePath(); c.fill(); c.fillStyle = '#1f6fae'; c.beginPath(); c.arc(-96, -12, 9, 0, Math.PI * 2); c.fill(); c.restore(); }
    const procTex = [0, 1, 2, 3, 4].map(i => T2(drawProc(sheetOf(i)))), procTex2 = [0, 1].map(i => T2(drawProc(sheetOf(i), 3)));
    const memoTex = T2(drawMemo, 744, 1052), returnTex = T2(drawReturn), checkTex = T2(drawCheck), tryTex = [1, 2, 3].map(n => T2(drawTry(n))), labelTex = T2(drawLabel, 768, 420);

    // One sheet of paper, lying on a surface at height y, its top edge pointing away from the reader at rotY 0. Corners lift a little.
    const paperMat = map => kit.mat(0xffffff, { map, rough: 0.82 });
    const sheet = (p, map, [x, y, z], rotY = 0, k = 1, [w, h] = [0.21, 0.297], curl = 0.012) => {
      const geo = new T.PlaneGeometry(w * k, h * k, 6, 8), q = geo.attributes.position; for (let i = 0; i < q.count; i++) { const u = q.getX(i) / (w * k) * 2, v = q.getY(i) / (h * k) * 2; q.setZ(i, curl * Math.pow(Math.max(0, u * 0.6 + v * 0.55 - 0.35), 2) + curl * 0.6 * Math.pow(Math.max(0, -u * 0.6 - v * 0.55 - 0.45), 2)); }
      geo.computeVertexNormals(); geo.rotateX(-Math.PI / 2); const m = new T.Mesh(geo, paperMat(map)); m.position.set(x, y + 0.002, z); m.rotation.y = rotY; m.receiveShadow = true; p.add(m); return m;
    };
    // A pile of paper with a printed top sheet.
    const pile = (p, map, [x, y, z], rotY, n, seed) => { const r = kit.rng(seed), b = kit.batch(p, M.paper); for (let i = 0; i < n; i++) b.box([0.215, 0.011, 0.302], [x + (r() - 0.5) * 0.02, y + 0.006 + i * 0.012, z + (r() - 0.5) * 0.02], [0, rotY + (r() - 0.5) * 0.2, 0]); b.done(); return sheet(p, map, [x, y + n * 0.012, z], rotY + 0.05); };
    const clipboard = (p, map, [x, y, z], rotY, k = 1.2) => {
      const c = new T.Group(); c.position.set(x, y, z); c.rotation.y = rotY; p.add(c); kit.rbox(c, [0.25 * k, 0.012, 0.36 * k], [0, 0.006, 0], M.walnut, 0.005); sheet(c, map, [0, 0.013, 0.012 * k], 0, k);
      kit.rbox(c, [0.1 * k, 0.014, 0.034 * k], [0, 0.022, -0.158 * k], M.alu, 0.005); const roll = kit.cyl(c, 0.008 * k, 0.07 * k, [0, 0.032, -0.166 * k], M.alu); roll.rotation.z = Math.PI / 2; return c;
    };
    // An open ring binder: covers, two page blocks with printed pages, the ring mechanism.
    const openBinder = (p, a, bm, mat, [x, y, z], rotY) => {
      const c = new T.Group(); c.position.set(x, y, z); c.rotation.y = rotY; p.add(c); for (const s of [-1, 1]) { kit.rbox(c, [0.26, 0.008, 0.33], [s * 0.158, 0.005, 0], mat, 0.003); kit.rbox(c, [0.222, s < 0 ? 0.016 : 0.03, 0.302], [s * 0.15, s < 0 ? 0.017 : 0.024, 0], M.paper, 0.004); }
      kit.box(c, [0.056, 0.008, 0.33], [0, 0.005, 0], mat); sheet(c, a, [-0.15, 0.025, 0], 0, 1, undefined, 0.016); sheet(c, bm, [0.15, 0.039, 0], 0, 1, undefined, 0.016);
      kit.box(c, [0.02, 0.012, 0.24], [0, 0.014, 0], M.alu); for (const s of [-0.08, 0.08]) { const t = new T.Mesh(new T.TorusGeometry(0.034, 0.0035, 8, 20, Math.PI), M.alu); t.position.set(0, 0.016, s); t.castShadow = true; c.add(t); } return c;
    };
    const folder = (p, mat, [x, y, z], rotY, label) => {
      const c = new T.Group(); c.position.set(x, y, z); c.rotation.y = rotY; p.add(c); kit.box(c, [0.235, 0.004, 0.32], [0, 0.003, 0], mat); kit.box(c, [0.215, 0.006, 0.3], [0.006, 0.008, 0], M.paper); kit.box(c, [0.235, 0.004, 0.32], [0, 0.013, 0], mat).rotation.z = 0.012; kit.box(c, [0.075, 0.004, 0.022], [0.06, 0.009, -0.169], mat);
      if (label) sheet(c, kit.canvasTexture(256, 96, (q, w, h) => { q.fillStyle = '#fffdf6'; q.fillRect(0, 0, w, h); q.fillStyle = ink; q.font = `800 44px ${R}`; q.textAlign = 'center'; q.textBaseline = 'middle'; let fs = 44; while (q.measureText(label).width > w - 20) q.font = `800 ${--fs}px ${R}`; q.fillText(label, w / 2, h / 2); }), [0, 0.0165, 0.02], 0, 1, [0.12, 0.045], 0); return c;
    };
    const noteCol = ['#ffe45c', '#ffb3c1', '#a8e6b0', '#a9dcf5'];
    const stickyTex = (text, i) => kit.canvasTexture(160, 160, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, noteCol[i % 4]); gr.addColorStop(1, '#fff6c8'); c.fillStyle = noteCol[i % 4]; c.fillRect(0, 0, w, h); c.globalAlpha = 0.35; c.fillStyle = gr; c.fillRect(0, 0, w, h); c.globalAlpha = 1; c.fillStyle = '#2b3350'; let fs = 25; do { c.font = `600 ${fs}px ${HAND}`; } while (fs > 16 && text.split(' ').some(x => c.measureText(x).width > w - 26) && fs--); para(c, text, 14, 46, w - 24, 33); });
    // A note stuck on an upright surface facing +z of its parent; the lower edge curls out.
    const sticky = (p, text, i, [x, y, z], s = 0.12, rot = 0) => { const geo = new T.PlaneGeometry(s, s, 1, 5), q = geo.attributes.position; for (let k = 0; k < q.count; k++) q.setZ(k, 0.16 * s * Math.pow(0.5 - q.getY(k) / s, 2)); geo.computeVertexNormals(); const m = new T.Mesh(geo, kit.mat(0xffffff, { map: stickyTex(text, i), rough: 0.9 })); m.position.set(x, y, z); m.rotation.z = rot; m.castShadow = m.receiveShadow = true; p.add(m); return m; };
    const mug = (p, [x, y, z], mat, rotY = 0, withSteam = false) => {
      const c = new T.Group(); c.position.set(x, y, z); c.rotation.y = rotY; p.add(c);
      // cork coaster underneath
      const cst = kit.cyl(c, 0.056, 0.006, [0, 0.003, 0], M.cork); cst.castShadow = false;
      const geo = new T.LatheGeometry([[0.001, 0], [0.036, 0], [0.041, 0.008], [0.042, 0.09], [0.038, 0.09], [0.037, 0.02]].map(([a, b]) => new T.Vector2(a, b)), 24);
      const m = new T.Mesh(geo, mat); m.position.y = 0.006; m.castShadow = m.receiveShadow = true; c.add(m);
      const cof = new T.Mesh(new T.CircleGeometry(0.037, 24).rotateX(-Math.PI / 2), kit.mat(0x4a2612, { rough: 0.14 })); cof.position.y = 0.08; c.add(cof);
      const hd = new T.Mesh(new T.TorusGeometry(0.024, 0.006, 8, 16), mat); hd.position.set(0.05, 0.052, 0); hd.castShadow = true; c.add(hd);
      if (withSteam) for (let i = 0; i < 3; i++) {
        const wisp = new T.Mesh(new T.SphereGeometry(0.015, 8, 6), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.24, depthWrite: false }));
        wisp.position.set((i - 1) * 0.014, 0.12 + i * 0.05, 0); c.add(wisp);
        steamMotes.push({ mesh: wisp, baseX: (i - 1) * 0.012, baseZ: (i % 2 ? 0.008 : -0.008), phase: i * 2.1 + x * 3.1 });
      }
      return c;
    };
    const pens = (p, [x, y, z], mat) => { const c = new T.Group(); c.position.set(x, y, z); p.add(c); const cup = new T.Mesh(new T.CylinderGeometry(0.036, 0.032, 0.095, 20, 1, true), mat.clone()); cup.material.side = T.DoubleSide; cup.position.y = 0.048; cup.castShadow = true; c.add(cup); [M.red, M.blue, M.yellow, M.green].forEach((m, i) => { const a = i * 1.7, r = kit.cyl(c, 0.0045, 0.15, [Math.cos(a) * 0.014, 0.095, Math.sin(a) * 0.014], m); r.rotation.set(Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2); }); return c; };
    // Rybex tins: a printed label round the side, a steel lid with a ring.
    const tinTex = kit.canvasTexture(1024, 200, (c, w, h) => { for (let i = 0; i < 2; i++) { const x = i * w / 2; c.fillStyle = '#1f6fae'; c.fillRect(x, 0, w / 2, h); c.fillStyle = '#ffd500'; c.fillRect(x, h * 0.58, w / 2, h * 0.3); c.fillStyle = '#1c1917'; c.font = `800 38px ${R}`; c.textAlign = 'center'; c.fillText(tx('SZPROT W OLEJU', 'SPRATS IN OIL'), x + w / 4, h * 0.8); fish(c, x + w / 4, h * 0.29, 0.5, '#fff'); } });
    const lidTex = kit.canvasTexture(128, 128, (c, w) => { c.fillStyle = '#d9dee1'; c.fillRect(0, 0, w, w); for (const [r, col] of [[60, '#f4f6f7'], [54, '#aab2b8'], [51, '#dfe4e7'], [40, '#b9c1c6'], [38, '#e4e8ea']]) { c.fillStyle = col; c.beginPath(); c.arc(w / 2, w / 2, r, 0, Math.PI * 2); c.fill(); } c.strokeStyle = '#8b949a'; c.lineWidth = 5; c.beginPath(); c.arc(w / 2, w / 2 + 16, 10, 0, Math.PI * 2); c.stroke(); });
    const tins = (p, list, s = 1) => { const rad = 0.058 * s, h = 0.062 * s, lid = kit.mat(0xffffff, { map: lidTex, rough: 0.28, metal: 0.55 }); kit.inst(p, new T.CylinderGeometry(rad, rad, h, 28), [kit.mat(0xffffff, { map: tinTex, rough: 0.35 }), lid, lid], list.map(([x, y, z, r = 0]) => ({ p: [x, y + h / 2, z], r: [0, r, 0] })), { shadow: true }); };

    // ---- shell: floor, two walls with panelling, a window, the cut edges and the plinth ----
    kit.plane(g, [W, D], [0, 0, 0], [-Math.PI / 2, 0, 0], M.floor);
    const wallB = kit.batch(g, M.wall, { uv: 0.5 }), wx = -W / 2 - 0.1;
    const RWIN = { z0: 1.8, z1: 3.6, y0: 1.05, y1: 2.3 };   // right wall harbour window
    const FWIN = { x0: 1.75, x1: 3.35, y0: 1.05, y1: 2.3 }; // front wall window
    const DOOR = { x0: -1.68, x1: -0.62, y1: 2.18 };        // front wall office entrance door (over welcome mat)
    const rx = W / 2 + 0.1, fz = D / 2 + 0.1;
    // Left wall (window WIN), Right wall (window RWIN), Front wall (door DOOR & window FWIN)
    wallB.box([0.2, H, D / 2 + WIN.z0], [wx, H / 2, (-D / 2 + WIN.z0) / 2]).box([0.2, H, D / 2 - WIN.z1], [wx, H / 2, (D / 2 + WIN.z1) / 2]).box([0.2, WIN.y0, WIN.z1 - WIN.z0], [wx, WIN.y0 / 2, (WIN.z0 + WIN.z1) / 2]).box([0.2, H - WIN.y1, WIN.z1 - WIN.z0], [wx, (H + WIN.y1) / 2, (WIN.z0 + WIN.z1) / 2]);
    wallB.box([0.2, H, D / 2 + RWIN.z0], [rx, H / 2, (-D / 2 + RWIN.z0) / 2]).box([0.2, H, D / 2 - RWIN.z1], [rx, H / 2, (D / 2 + RWIN.z1) / 2]).box([0.2, RWIN.y0, RWIN.z1 - RWIN.z0], [rx, RWIN.y0 / 2, (RWIN.z0 + RWIN.z1) / 2]).box([0.2, H - RWIN.y1, RWIN.z1 - RWIN.z0], [rx, (H + RWIN.y1) / 2, (RWIN.z0 + RWIN.z1) / 2]);
    wallB.box([DOOR.x0 - (-W / 2), H, 0.2], [(-W / 2 + DOOR.x0) / 2, H / 2, fz]).box([DOOR.x1 - DOOR.x0, H - DOOR.y1, 0.2], [(DOOR.x0 + DOOR.x1) / 2, (H + DOOR.y1) / 2, fz]).box([FWIN.x0 - DOOR.x1, H, 0.2], [(DOOR.x1 + FWIN.x0) / 2, H / 2, fz]).box([FWIN.x1 - FWIN.x0, FWIN.y0, 0.2], [(FWIN.x0 + FWIN.x1) / 2, FWIN.y0 / 2, fz]).box([FWIN.x1 - FWIN.x0, H - FWIN.y1, 0.2], [(FWIN.x0 + FWIN.x1) / 2, (H + FWIN.y1) / 2, fz]).box([W / 2 - FWIN.x1, H, 0.2], [(FWIN.x1 + W / 2) / 2, H / 2, fz]);
    wallB.done();
    kit.batch(g, M.accent, { uv: 0.5 }).box([W + 0.4, H, 0.2], [0, H / 2, -D / 2 - 0.1]).done();
    // Wainscot panelling on Left, Right, and Front (split cleanly around the entrance door)
    kit.batch(g, M.boards, { uv: 1.25 }).box([0.03, 0.92, D], [-W / 2 + 0.015, 0.46, 0]).box([0.03, 0.92, D], [W / 2 - 0.015, 0.46, 0]).box([DOOR.x0 - (-W / 2), 0.92, 0.03], [(-W / 2 + DOOR.x0) / 2, 0.46, D / 2 - 0.015]).box([W / 2 - DOOR.x1, 0.92, 0.03], [(DOOR.x1 + W / 2) / 2, 0.46, D / 2 - 0.015]).done();
    kit.batch(g, M.boardsBlue, { uv: 1.25 }).box([W, 0.92, 0.03], [0, 0.46, -D / 2 + 0.015]).done();
    const trim = kit.batch(g, M.white);
    // Chair rails & baseboards on all 4 walls (split cleanly around the entrance door on front wall)
    const fL0 = -W / 2, fLw = DOOR.x0 - fL0, fR0 = DOOR.x1, fRw = W / 2 - fR0;
    trim.rbox([0.055, 0.055, D], [-W / 2 + 0.025, 0.94, 0], undefined, 0.014).rbox([0.055, 0.055, D], [W / 2 - 0.025, 0.94, 0], undefined, 0.014).rbox([W, 0.055, 0.055], [0, 0.94, -D / 2 + 0.025], undefined, 0.014);
    trim.rbox([fLw, 0.055, 0.055], [fL0 + fLw / 2, 0.94, D / 2 - 0.025], undefined, 0.014).rbox([fRw, 0.055, 0.055], [fR0 + fRw / 2, 0.94, D / 2 - 0.025], undefined, 0.014);
    trim.box([0.048, 0.11, D], [-W / 2 + 0.022, 0.055, 0]).box([0.048, 0.11, D], [W / 2 - 0.022, 0.055, 0]).box([W, 0.11, 0.048], [0, 0.055, -D / 2 + 0.022]);
    trim.box([fLw, 0.11, 0.048], [fL0 + fLw / 2, 0.055, D / 2 - 0.022]).box([fRw, 0.11, 0.048], [fR0 + fRw / 2, 0.055, D / 2 - 0.022]);
    // Crown cornice molding on all 4 walls
    trim.rbox([0.06, 0.08, D + 0.04], [-W / 2 + 0.026, H - 0.04, 0], undefined, 0.018).rbox([0.06, 0.08, D + 0.04], [W / 2 - 0.026, H - 0.04, 0], undefined, 0.018).rbox([W + 0.04, 0.08, 0.06], [0, H - 0.04, -D / 2 + 0.026], undefined, 0.018).rbox([W + 0.04, 0.08, 0.06], [0, H - 0.04, D / 2 - 0.026], undefined, 0.018);
    // Interior corner posts at all 4 corners + clean wall caps all around
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) trim.rbox([0.055, H, 0.055], [sx * (W / 2 - 0.022), H / 2, sz * (D / 2 - 0.022)], undefined, 0.014);
    trim.rbox([0.28, 0.07, D + 0.44], [wx, H + 0.035, 0], undefined, 0.018).rbox([0.28, 0.07, D + 0.44], [rx, H + 0.035, 0], undefined, 0.018).rbox([W + 0.44, 0.07, 0.28], [0, H + 0.035, -D / 2 - 0.1], undefined, 0.018).rbox([W + 0.44, 0.07, 0.28], [0, H + 0.035, fz], undefined, 0.018);
    // tiny wall electrical outlets & light switch along the walls
    for (const [ox, oz, ry] of [[-W / 2 + 0.035, 2.2, Math.PI / 2], [-W / 2 + 0.035, -3.1, Math.PI / 2], [W / 2 - 0.035, -2.1, Math.PI / 2], [W / 2 - 0.035, 0.9, Math.PI / 2], [2.4, -D / 2 + 0.035, 0], [0.4, D / 2 - 0.035, 0]]) trim.rbox(ry ? [0.018, 0.09, 0.14] : [0.14, 0.09, 0.018], [ox, 0.34, oz], undefined, 0.005);
    trim.rbox([0.1, 0.1, 0.022], [DOOR.x1 + 0.2, 1.26, D / 2 - 0.014], undefined, 0.006); // light switch beside door
    // Right wall window frame & mullions (mirror of left window)
    { const zc = (RWIN.z0 + RWIN.z1) / 2, wz = RWIN.z1 - RWIN.z0, yc = (RWIN.y0 + RWIN.y1) / 2, hy = RWIN.y1 - RWIN.y0, x = W / 2 + 0.04;
      trim.box([0.075, 0.065, wz], [x, RWIN.y0 + 0.03, zc]).box([0.075, 0.065, wz], [x, RWIN.y1 - 0.03, zc]);
      for (const z of [RWIN.z0 + 0.03, zc, RWIN.z1 - 0.03]) trim.box([0.075, hy, 0.06], [x, yc, z]);
      trim.box([0.025, 0.095, wz + 0.22], [W / 2 - 0.012, RWIN.y1 + 0.04, zc]);
      for (const z of [RWIN.z0 - 0.045, RWIN.z1 + 0.045]) trim.box([0.025, hy, 0.095], [W / 2 - 0.012, yc, z]);
      trim.rbox([0.28, 0.045, wz + 0.28], [W / 2 - 0.07, RWIN.y0 - 0.01, zc], undefined, 0.014); }
    // Front wall window frame & mullions
    { const xc = (FWIN.x0 + FWIN.x1) / 2, wx2 = FWIN.x1 - FWIN.x0, yc = (FWIN.y0 + FWIN.y1) / 2, hy = FWIN.y1 - FWIN.y0, z = D / 2 + 0.04;
      trim.box([wx2, 0.065, 0.075], [xc, FWIN.y0 + 0.03, z]).box([wx2, 0.065, 0.075], [xc, FWIN.y1 - 0.03, z]);
      for (const x2 of [FWIN.x0 + 0.03, xc, FWIN.x1 - 0.03]) trim.box([0.06, hy, 0.075], [x2, yc, z]);
      trim.box([wx2 + 0.22, 0.095, 0.025], [xc, FWIN.y1 + 0.04, D / 2 - 0.012]);
      for (const x2 of [FWIN.x0 - 0.045, FWIN.x1 + 0.045]) trim.box([0.095, hy, 0.025], [x2, yc, D / 2 - 0.012]);
      trim.rbox([wx2 + 0.28, 0.045, 0.28], [xc, FWIN.y0 - 0.01, D / 2 - 0.07], undefined, 0.014); }
    // Entrance door outer casing trim
    trim.box([0.09, DOOR.y1 + 0.08, 0.05], [DOOR.x0 - 0.045, (DOOR.y1 + 0.08) / 2, D / 2 - 0.015]).box([0.09, DOOR.y1 + 0.08, 0.05], [DOOR.x1 + 0.045, (DOOR.y1 + 0.08) / 2, D / 2 - 0.015]).box([DOOR.x1 - DOOR.x0 + 0.18, 0.09, 0.05], [(DOOR.x0 + DOOR.x1) / 2, DOOR.y1 + 0.045, D / 2 - 0.015]);
    trim.done();
    // Multi-layered crafted toy diorama plinth with recessed brass band and front RYBEX nameplate plaque.
    kit.rbox(g, [W + 0.78, 0.38, D + 0.78], [0, -0.2, 0], M.base, 0.11);
    kit.rbox(g, [W + 0.92, 0.055, D + 0.92], [0, -0.4, 0], M.brass, 0.025);
    kit.rbox(g, [W + 1.24, 0.13, D + 1.24], [0, -0.48, 0], M.walnut, 0.055);
    // front & side brass diorama nameplate plaque
    const plaqueTex = kit.canvasTexture(512, 112, (c, w, h) => {
      c.fillStyle = '#183e63'; c.fillRect(0, 0, w, h); c.strokeStyle = '#e6b84e'; c.lineWidth = 10; c.strokeRect(8, 8, w - 16, h - 16);
      logo(c, 92, h / 2, 0.98); c.fillStyle = '#fffdf5'; c.font = `800 34px ${R}`; c.textBaseline = 'middle'; c.fillText(tx('BIURO JAKOŚCI', 'QUALITY OFFICE'), 172, h / 2 + 2);
    });
    kit.rbox(g, [1.55, 0.25, 0.05], [0, -0.2, D / 2 + 0.41], M.brass, 0.014);
    kit.plane(g, [1.44, 0.2], [0, -0.2, D / 2 + 0.438], [0, 0, 0], kit.mat(0xffffff, { map: plaqueTex, rough: 0.35 })).castShadow = false;
    kit.rbox(g, [0.05, 0.25, 1.55], [W / 2 + 0.41, -0.2, 0], M.brass, 0.014);
    kit.plane(g, [1.44, 0.2], [W / 2 + 0.438, -0.2, 0], [0, Math.PI / 2, 0], kit.mat(0xffffff, { map: plaqueTex, rough: 0.35 })).castShadow = false;
    const ground = new T.Mesh(new T.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new T.ShadowMaterial({ color: 0x16394e, opacity: 0.24 })); ground.position.y = -0.545; ground.receiveShadow = true; g.add(ground);
    // the window onto the harbour: deep parallax view, animated boat & seagulls, exterior striped awning & flower box, interior curtains, and golden sunbeams!
    { const zc = (WIN.z0 + WIN.z1) / 2, wz = WIN.z1 - WIN.z0, yc = (WIN.y0 + WIN.y1) / 2, hy = WIN.y1 - WIN.y0, f = kit.batch(g, M.white), x = -W / 2 - 0.04;
      kit.plane(g, [wz + 0.4, hy + 0.2], [-W / 2 - 0.55, yc, zc], [0, Math.PI / 2, 0], new T.MeshBasicMaterial({ map: harbourTex() }));
      // Animated tiny harbour trawler boat & seagulls inside the window parallax bay
      harbourBoat = new T.Group(); harbourBoat.position.set(-W / 2 - 0.44, WIN.y0 + 0.28, zc - 0.12); g.add(harbourBoat);
      const bHull = new T.Mesh(new T.BoxGeometry(0.03, 0.08, 0.38), M.red); harbourBoat.add(bHull);
      const bDeck = new T.Mesh(new T.BoxGeometry(0.032, 0.06, 0.14), M.white); bDeck.position.set(0, 0.06, 0.02); harbourBoat.add(bDeck);
      const bMast = new T.Mesh(new T.BoxGeometry(0.015, 0.15, 0.015), M.yellow); bMast.position.set(0, 0.12, -0.05); harbourBoat.add(bMast);
      gullGroup = new T.Group(); gullGroup.position.set(-W / 2 - 0.38, WIN.y1 - 0.28, zc); g.add(gullGroup);
      const gullMat = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide });
      for (let i = 0; i < 3; i++) { const gl = new T.Mesh(new T.RingGeometry(0.025, 0.038, 8, 1, 0.2, Math.PI - 0.4), gullMat); gl.rotation.y = Math.PI / 2; gl.position.set(0, i * 0.08, (i - 1) * 0.32); gullGroup.add(gl); }
      // Window frame & mullions
      f.box([0.075, 0.065, wz], [x, WIN.y0 + 0.03, zc]).box([0.075, 0.065, wz], [x, WIN.y1 - 0.03, zc]);
      for (const z of [WIN.z0 + 0.03, zc, WIN.z1 - 0.03]) f.box([0.075, hy, 0.06], [x, yc, z]);
      f.box([0.025, 0.095, wz + 0.22], [-W / 2 + 0.012, WIN.y1 + 0.04, zc]);
      for (const z of [WIN.z0 - 0.045, WIN.z1 + 0.045]) f.box([0.025, hy, 0.095], [-W / 2 + 0.012, yc, z]);
      f.rbox([0.28, 0.045, wz + 0.28], [-W / 2 + 0.07, WIN.y0 - 0.01, zc], undefined, 0.014); f.done();
      // Interior linen side curtains + brass curtain rod
      kit.cyl(g, 0.014, wz + 0.48, [-W / 2 + 0.09, WIN.y1 + 0.13, zc], M.brass).rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) {
        kit.cyl(g, 0.028, 0.03, [-W / 2 + 0.09, WIN.y1 + 0.13, zc + s * (wz / 2 + 0.25)], M.brass).rotation.x = Math.PI / 2;
        for (let k = 0; k < 3; k++) { const fold = kit.cyl(g, 0.038, hy + 0.28, [-W / 2 + 0.095 + (k % 2 ? 0.016 : -0.01), yc - 0.02, zc + s * (wz / 2 + 0.02 + k * 0.055)], M.curtain); fold.castShadow = false; }
      }
      // Subtle exterior striped canvas awning & blooming flower box on outer sill
      const awnTex = kit.canvasTexture(256, 64, (c, w, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#fffdf5' : '#e03a2f'; c.fillRect(i * w / 8, 0, w / 8, h); } });
      const awn = kit.box(g, [0.44, 0.035, wz + 0.24], [-W / 2 - 0.36, WIN.y1 + 0.1, zc], kit.mat(0xffffff, { map: awnTex, rough: 0.72 })); awn.rotation.z = 0.38;
      kit.rbox(g, [0.18, 0.14, wz * 0.72], [-W / 2 - 0.27, WIN.y0 - 0.02, zc], M.walnut, 0.015);
      const fbLeaf = kit.batch(g, M.green), fbRed = kit.batch(g, M.red), fbYel = kit.batch(g, M.yellow);
      for (let i = 0; i < 10; i++) { const fz = zc + (i - 4.5) * 0.125; fbLeaf.add(new T.IcosahedronGeometry(0.068, 0), [-W / 2 - 0.27 + (i % 2 ? 0.02 : -0.02), WIN.y0 + 0.08, fz]); (i % 2 ? fbRed : fbYel).add(new T.SphereGeometry(0.034, 8, 6), [-W / 2 - 0.26, WIN.y0 + 0.14 + (i % 3) * 0.018, fz + (i % 2 ? 0.02 : -0.02)]); }
      fbLeaf.done(); fbRed.done(); fbYel.done();
      tins(g, [[-4.41, WIN.y0 + 0.01, 3.75, 0.4], [-4.41, WIN.y0 + 0.01, 3.62, 1.2], [-4.41, WIN.y0 + 0.072, 3.69, 2]]);
      // Volumetric golden sunbeam light shaft (feathered on ALL 4 edges) & soft feathered sunlit window patch on the floor
      const shaftTex = kit.canvasTexture(192, 256, (c, w, h) => {
        const gr = c.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, 'rgba(255,244,200,0.42)'); gr.addColorStop(0.55, 'rgba(255,238,185,0.16)'); gr.addColorStop(1, 'rgba(255,238,185,0)');
        c.fillStyle = gr; c.fillRect(0, 0, w, h);
        c.globalCompositeOperation = 'destination-in';
        const hx = c.createLinearGradient(0, 0, w, 0);
        hx.addColorStop(0, 'rgba(0,0,0,0)'); hx.addColorStop(0.18, 'rgba(0,0,0,1)'); hx.addColorStop(0.82, 'rgba(0,0,0,1)'); hx.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = hx; c.fillRect(0, 0, w, h);
        c.globalCompositeOperation = 'source-over';
      });
      const shaftMat = new T.MeshBasicMaterial({ map: shaftTex, transparent: true, opacity: 0.34, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      const shaft = new T.Mesh(new T.PlaneGeometry(wz * 0.95, 3.2), shaftMat); shaft.position.set(-W / 2 + 1.05, 0.92, zc); shaft.rotation.order = 'YXZ'; shaft.rotation.y = Math.PI / 2; shaft.rotation.x = -0.92; shaft.renderOrder = 2; g.add(shaft);
      const patchTex = kit.canvasTexture(256, 256, (c, w, h) => {
        const gr = c.createRadialGradient(w * 0.42, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.48);
        gr.addColorStop(0, 'rgba(255,242,196,0.52)'); gr.addColorStop(0.5, 'rgba(255,236,180,0.22)'); gr.addColorStop(1, 'rgba(255,236,180,0)');
        c.fillStyle = gr; c.fillRect(0, 0, w, h);
      });
      const sunPatch = new T.Mesh(new T.PlaneGeometry(3.2, wz * 1.15).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: patchTex, transparent: true, opacity: 0.65, blending: T.AdditiveBlending, depthWrite: false }));
      sunPatch.position.set(-W / 2 + 1.65, 0.012, zc); sunPatch.renderOrder = 1; g.add(sunPatch);
      // Floating golden dust motes lazily sparkling inside the window sunbeam
      const dustGeo = new T.OctahedronGeometry(0.022, 0), dustMat = new T.MeshBasicMaterial({ color: 0xfff5c0, transparent: true, opacity: 0.8, toneMapped: false });
      const dustMesh = new T.InstancedMesh(dustGeo, dustMat, 28), dr = kit.rng(77); dustMesh.renderOrder = 5;
      const dO = new T.Object3D();
      for (let i = 0; i < 28; i++) {
        const px = -W / 2 + 0.35 + dr() * 3.1, py = 0.25 + dr() * 2.0, pz = zc + (dr() - 0.5) * wz * 1.1;
        dustData.push({ x: px, y: py, z: pz, ph: dr() * 6.28, sp: 0.5 + dr() * 0.9, sc: 0.55 + dr() * 0.9 });
        dO.position.set(px, py, pz); dO.scale.setScalar(0.6); dO.updateMatrix(); dustMesh.setMatrixAt(i, dO.matrix);
      }
      dustMesh.instanceMatrix.needsUpdate = true; dustMesh.userData.dustData = dustData; g.add(dustMesh);
    }
    // ---- Right wall window coastal view, curtains, flower box & sunlit patch + Front wall window & Entrance Door ----
    { const hbTex = harbourTex();
      // Right wall harbour window
      const rzc = (RWIN.z0 + RWIN.z1) / 2, rwz = RWIN.z1 - RWIN.z0, ryc = (RWIN.y0 + RWIN.y1) / 2, rhy = RWIN.y1 - RWIN.y0;
      kit.plane(g, [rwz + 0.4, rhy + 0.2], [W / 2 + 0.45, ryc, rzc], [0, -Math.PI / 2, 0], new T.MeshBasicMaterial({ map: hbTex }));
      kit.cyl(g, 0.014, rwz + 0.48, [W / 2 - 0.09, RWIN.y1 + 0.13, rzc], M.brass).rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) {
        kit.cyl(g, 0.028, 0.03, [W / 2 - 0.09, RWIN.y1 + 0.13, rzc + s * (rwz / 2 + 0.25)], M.brass).rotation.x = Math.PI / 2;
        for (let k = 0; k < 3; k++) { const fold = kit.cyl(g, 0.038, rhy + 0.28, [W / 2 - 0.095 - (k % 2 ? 0.016 : -0.01), ryc - 0.02, rzc + s * (rwz / 2 + 0.02 + k * 0.055)], M.curtain); fold.castShadow = false; }
      }
      tins(g, [[4.41, RWIN.y0 + 0.01, 2.02, 0.3], [4.41, RWIN.y0 + 0.01, 2.15, 1.5]], 1);
      // Front wall window view & curtains
      const fxc = (FWIN.x0 + FWIN.x1) / 2, fwx = FWIN.x1 - FWIN.x0, fyc = (FWIN.y0 + FWIN.y1) / 2, fhy = FWIN.y1 - FWIN.y0;
      kit.plane(g, [fwx + 0.4, fhy + 0.2], [fxc, fyc, D / 2 + 0.45], [0, Math.PI, 0], new T.MeshBasicMaterial({ map: hbTex }));
      kit.cyl(g, 0.014, fwx + 0.48, [fxc, FWIN.y1 + 0.13, D / 2 - 0.09], M.brass).rotation.z = Math.PI / 2;
      for (const s of [-1, 1]) {
        kit.cyl(g, 0.028, 0.03, [fxc + s * (fwx / 2 + 0.25), FWIN.y1 + 0.13, D / 2 - 0.09], M.brass).rotation.z = Math.PI / 2;
        for (let k = 0; k < 3; k++) { const fold = kit.cyl(g, 0.038, fhy + 0.28, [fxc + s * (fwx / 2 + 0.02 + k * 0.055), fyc - 0.02, D / 2 - 0.095 - (k % 2 ? 0.016 : -0.01)], M.curtain); fold.castShadow = false; }
      }
      // Subtle exterior flower boxes visible from inside right & front windows
      const fbL = kit.batch(g, M.green), fbR = kit.batch(g, M.red), fbY = kit.batch(g, M.yellow);
      for (let i = 0; i < 8; i++) {
        const fz = rzc + (i - 3.5) * 0.16; fbL.add(new T.IcosahedronGeometry(0.065, 0), [W / 2 + 0.25, RWIN.y0 + 0.08, fz]); (i % 2 ? fbR : fbY).add(new T.SphereGeometry(0.033, 8, 6), [W / 2 + 0.24, RWIN.y0 + 0.15, fz]);
        const fx = fxc + (i - 3.5) * 0.15; fbL.add(new T.IcosahedronGeometry(0.065, 0), [fx, FWIN.y0 + 0.08, D / 2 + 0.25]); (i % 2 ? fbY : fbR).add(new T.SphereGeometry(0.033, 8, 6), [fx, FWIN.y0 + 0.15, D / 2 + 0.24]);
      }
      fbL.done(); fbR.done(); fbY.done();
      // Crafted RYBEX Office Entrance Door on front wall (centered over the welcome mat)
      const dc = (DOOR.x0 + DOOR.x1) / 2, dw = DOOR.x1 - DOOR.x0;
      const doorG = new T.Group(); doorG.position.set(dc, 0, D / 2 - 0.01); doorG.rotation.y = Math.PI; g.add(doorG);
      kit.rbox(doorG, [dw - 0.02, DOOR.y1, 0.055], [0, DOOR.y1 / 2, 0], M.blue, 0.008);
      // raised lower recessed panel & brushed brass kick plate
      kit.rbox(doorG, [dw - 0.22, 0.68, 0.018], [0, 0.56, 0.03], kit.mat(0x185a8f, { rough: 0.45 }), 0.006);
      kit.rbox(doorG, [dw - 0.08, 0.18, 0.01], [0, 0.1, 0.03], M.brass, 0.003);
      // frosted glass upper pane with warm corridor glow
      kit.rbox(doorG, [dw - 0.24, 0.72, 0.022], [0, 1.54, 0.028], M.white, 0.006);
      kit.plane(doorG, [dw - 0.32, 0.64], [0, 1.54, 0.042], [0, 0, 0], new T.MeshBasicMaterial({ color: 0xe6f2f8, toneMapped: false }));
      // crisp brass lever handle & lock escutcheon
      kit.rbox(doorG, [0.055, 0.18, 0.014], [-dw / 2 + 0.11, 1.0, 0.034], M.brass, 0.005);
      kit.rbox(doorG, [0.13, 0.024, 0.038], [-dw / 2 + 0.15, 1.03, 0.056], M.brass, 0.008);
      // brass nameplate right on the door
      kit.plane(doorG, [0.46, 0.11], [0, 1.12, 0.033], [0, 0, 0], kit.mat(0xffffff, { map: plaqueTex, rough: 0.35 })).castShadow = false;
      // Glowing green EXIT sign above the door!
      kit.prop.exitSign(g, [dc, DOOR.y1 + 0.25, D / 2 - 0.04], Math.PI, lang);
      // Right wall & Front wall details (Warhol fish art, notice board, lighthouse shelf, sconces, safety sign)
      kit.prop.wallArt(g, [W / 2 - 0.015, 1.82, 0.45], -Math.PI / 2, 'popFish', { w: 1.02, h: 0.9, seed: 22 });
      kit.prop.wallArt(g, [0.35, 1.66, D / 2 - 0.015], Math.PI, 'board', { w: 1.15, h: 0.88, seed: 33, lang });
      kit.prop.sign(g, [0.4, 0.48], [W / 2 - 0.02, 1.72, 4.7], -Math.PI / 2, tex.sign('warning', tx('UWAGA', 'CAUTION'), '!'));
      // Miniature lighthouse & oak wall shelf beside the manager's desk on the right wall
      const shR = kit.batch(g, M.oak, { uv: 1 }); shR.rbox([0.22, 0.03, 0.9], [W / 2 - 0.11, 1.56, -2.8], undefined, 0.008); shR.done();
      kit.cyl(g, 0.055, 0.26, [W / 2 - 0.12, 1.71, -2.56], M.white); kit.cyl(g, 0.056, 0.05, [W / 2 - 0.12, 1.69, -2.56], M.red); kit.cyl(g, 0.042, 0.05, [W / 2 - 0.12, 1.86, -2.56], M.yellow); kit.cyl(g, 0.002, 0.06, [W / 2 - 0.12, 1.91, -2.56], M.red);
      tins(g, [[W / 2 - 0.12, 1.58, -2.98, 0.4], [W / 2 - 0.12, 1.58, -2.84, 1.8]], 0.9);
      // Warm brass wall sconce lamps on the right & front walls
      for (const [sx, sy, sz, ry] of [[W / 2 - 0.08, 1.78, -4.45, -Math.PI / 2], [-3.05, 1.72, D / 2 - 0.08, Math.PI]]) {
        const sc = new T.Group(); sc.position.set(sx, sy, sz); sc.rotation.y = ry; g.add(sc);
        kit.cyl(sc, 0.065, 0.025, [0, 0, -0.05], M.brass).rotation.x = Math.PI / 2;
        const sh = new T.Mesh(new T.CylinderGeometry(0.055, 0.1, 0.12, 20, 1, true), kit.mat(0xfff1c9, { rough: 0.4 })); sh.position.set(0, 0.04, 0.08); sh.material.side = T.DoubleSide; sc.add(sh);
        const bl = new T.Mesh(new T.SphereGeometry(0.036, 12, 10), new T.MeshBasicMaterial({ color: 0xfff3c8, toneMapped: false })); bl.position.set(0, 0.02, 0.08); sc.add(bl);
      }
      // Framed harbour poster mirror on the right-back wall + nautical framed print beside front door
      kit.plane(g, [0.58, 0.82], [W / 2 - 0.03, 1.62, -1.55], [0, -Math.PI / 2, 0], kit.mat(0xffffff, { map: posterTex(), rough: 0.4 })).castShadow = false;
      kit.batch(g, M.walnut, { uv: 1 }).rbox([0.025, 0.89, 0.65], [W / 2 - 0.012, 1.62, -1.55], undefined, 0.006).done();
      kit.prop.sign(g, [0.46, 0.46], [-3.05, 1.24, D / 2 - 0.02], Math.PI, tex.sign('mandatory', tx('RYBEX', 'RYBEX'), '⚓'));
    }

    // ---- shared furniture batches ----
    const oak = kit.batch(g, M.oak, { uv: 1 }), lam = kit.batch(g, M.lam), grey = kit.batch(g, M.grey), dark = kit.batch(g, M.dark), seat = kit.batch(g, M.seat, { uv: 4 }), seatB = kit.batch(g, M.seatB, { uv: 4 });
    const chair = { dark: seat, metal: grey }, chairB = { dark: seatB, metal: grey }, greenB = { pot: kit.batch(g, M.pot), leaf: kit.batch(g, M.leaf) };
    const desk = (x, z, rotY, w = 1.2, dd = 0.7) => { const at = kit.frameAt(x, z, rotY), r = [0, rotY, 0]; oak.rbox([w - 0.01, 0.04, dd], at(0, 0.73, 0), r, 0.012); for (const sx of [-1, 1]) lam.rbox([0.05, 0.71, dd - 0.1], at(sx * (w / 2 - 0.06), 0.355, 0), r, 0.012); lam.box([w - 0.2, 0.35, 0.02], at(0, 0.5, -dd / 2 + 0.06), r); };
    // keyboard: a bevelled tray with a crisp mechanical keycap texture and sculpted ergonomic mouse
    const kb = (parent, bd, bl, at, rotY) => {
      bd.rbox([0.44, 0.018, 0.165], at(0, 0.76, 0.14), [0, rotY, 0], 0.007);
      const kp = kit.plane(parent, [0.42, 0.15], at(0, 0.7705, 0.14), [-Math.PI / 2, 0, -rotY], M.kbTop);
      kp.rotation.order = 'YXZ'; kp.rotation.set(-Math.PI / 2, rotY, 0); kp.castShadow = false;
      // sculpted ergonomic mouse + scroll wheel
      bl.rbox([0.064, 0.028, 0.108], at(0.3, 0.764, 0.15), [0, rotY, 0], 0.014);
      bd.rbox([0.01, 0.008, 0.024], at(0.3, 0.779, 0.125), [0, rotY, 0], 0.003);
    };
    const drawWork = (title, rows) => (c, w, h) => {
      c.fillStyle = '#f2f6fa'; c.fillRect(0, 0, w, h);
      // OS title bar with macOS/kids-game traffic-light dots
      c.fillStyle = '#1f5f9e'; c.fillRect(0, 0, w, 44);
      ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => { c.fillStyle = col; c.beginPath(); c.arc(20 + i * 20, 22, 6, 0, Math.PI * 2); c.fill(); });
      c.fillStyle = '#fff'; c.font = '700 21px Raleway, system-ui'; c.fillText(title, 82, 29);
      // mini sidebar card
      c.fillStyle = '#dde7f0'; c.fillRect(10, 54, 78, h - 64);
      for (let i = 0; i < 4; i++) { c.fillStyle = i === 0 ? '#ffd500' : '#b7cad9'; c.beginPath(); c.roundRect(18, 66 + i * 36, 62, 22, 6); c.fill(); }
      for (let i = 0; i < rows; i++) {
        c.fillStyle = i % 2 ? '#e6eef5' : '#fff'; c.beginPath(); c.roundRect(98, 56 + i * 34, w - 114, 28, 5); c.fill();
        c.fillStyle = ['#1f6fae', '#18a558', '#e5a524', '#e06b52'][i % 4]; c.beginPath(); c.arc(114, 70 + i * 34, 7, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#8d9ca8'; c.fillRect(128, 66 + i * 34, 90 + ((i * 53) % 140), 8);
      }
    };

    // ---- desk pod (2 x 2) with a felt divider: the shift's papers, notes and mugs ----
    const POD = [0.0, -1.0], podScreens = [drawWork(tx('Poczta', 'Mail'), 7), drawWork(tx('Kalendarz', 'Calendar'), 6), drawWork(tx('Raport partii', 'Batch report'), 7), drawWork(tx('Procedury', 'Procedures'), 6)];
    // Big soft woven geometric area rug under the desk pod (breaks up parquet cleanly, sits below station rugs)
    kit.plane(g, [3.65, 2.75], [POD[0], 0.005, POD[1]], [-Math.PI / 2, 0, 0], kit.mat(0xffffff, { map: tex.geoRug('#f5efe0', '#2b7ba8', '#f0b90b', '#e06b52'), rough: 0.96 })).receiveShadow = true;
    [[-0.6, 0.36, 0], [0.6, 0.36, 0], [-0.6, -0.36, Math.PI], [0.6, -0.36, Math.PI]].forEach(([lx, lz, rotY], i) => {
      const x = POD[0] + lx, z = POD[1] + lz, at = kit.frameAt(x, z, rotY); desk(x, z, rotY); kit.prop.monitor(g, dark, at(0, 0.75, -0.18), rotY, podScreens[i]); kb(g, dark, lam, at, rotY);
      { const [cx, , cz] = at(0.05, 0, 0.66); kit.prop.chair(i % 2 ? chairB : chair, [cx, cz], rotY + Math.PI + (i % 2 ? 0.25 : -0.3)); }
      const on = (lx2, lz2) => at(lx2, 0.75, lz2);
      if (i === 0) { sheet(g, procTex[0], on(-0.4, 0.12), 0.18, 1.15); mug(g, on(-0.36, -0.2), M.yellow, 2.4, true); } else if (i === 1) { clipboard(g, checkTex, on(-0.4, 0.12), -0.12, 0.95); mug(g, on(0.46, -0.12), M.red, 0.6, true); pens(g, on(0.42, -0.24), M.blue); }
      else if (i === 2) { sheet(g, labelTex, on(-0.38, 0.12), rotY + 0.2, 1, [0.3, 0.165]); pile(g, procTex[3], on(0.46, -0.05), rotY + 0.1, 7, 31); } else { openBinder(g, procTex[1], procTex2[1], M.green, on(-0.36, 0.08), rotY - 0.1); mug(g, on(0.44, -0.16), M.blue, 1); }
    });
    kit.batch(g, M.felt, { uv: 4 }).rbox([2.38, 0.42, 0.04], [POD[0], 0.97, POD[1]], undefined, 0.015).done(); kit.batch(g, M.oak, { uv: 1 }).box([2.4, 0.02, 0.05], [POD[0], 1.19, POD[1]]).done();
    [[tx('smar Z-2?', 'grease Z-2?'), -0.98, 0], [tx('zmiana B', 'shift B'), -0.15, 1], [tx('kto pyta?', 'who asks?'), 0.12, 3], [tx('kod partii', 'batch code'), 1.0, 2]].forEach(([t, x, c], i) => sticky(g, t, c, [POD[0] + x, 1.04, POD[1] + 0.022], 0.12, (i % 2 ? 1 : -1) * 0.06));

    // ---- STATION data: the procedures cabinet against the left wall (front faces +x) ----
    const cab = new T.Group(); cab.position.set(-W / 2 + 0.26, 0, -1.2); cab.rotation.y = Math.PI / 2; g.add(cab);
    const CW = 2.1, CH = 2.02, CD = 0.42, SH_Y = [0.06, 0.44, 0.82, 1.2, 1.58], SPINE_H = 0.31;
    const carc = kit.batch(cab, M.oak, { uv: 1 }); for (const x of [-CW / 2, 0, CW / 2]) carc.box([0.03, CH, CD], [x, CH / 2, 0]); carc.rbox([CW + 0.08, 0.045, CD + 0.05], [0, CH, 0.01], undefined, 0.012); for (const y of SH_Y) carc.box([CW, 0.028, CD - 0.01], [0, y, 0]); carc.box([CW, 0.06, 0.02], [0, 0.03, CD / 2 - 0.015]); carc.done();
    kit.batch(cab, M.boardsBlue, { uv: 1.25 }).box([CW, CH, 0.012], [0, CH / 2, -CD / 2 + 0.006]).done();
    const BIN = ['#1f6fae', '#d9392e', '#18a05a', '#eeb111', '#5f6b75', '#7a5ac2'], binderList = [], colors = [];
    // One row of binders: bodies are instanced, the spines share one printed strip (label with the code and the title, finger ring).
    const row = (y, x0, items) => {
      const bw = 0.082, step = bw + 0.003, wM = items.length * step;
      items.forEach((it, i) => { binderList.push({ p: [x0 + (i + 0.5) * step, y + SPINE_H / 2, -0.025] }); colors.push(it.c); });
      const px = Math.min(2048, items.length * 170), t = kit.canvasTexture(px, Math.round(px * SPINE_H / wM), (c, w, h) => items.forEach((it, i) => {
        const k = w / items.length, x = i * k, b = k * 0.965; c.fillStyle = it.c; c.fillRect(x, 0, b, h); const gr = c.createLinearGradient(x, 0, x + b, 0); gr.addColorStop(0, 'rgba(0,0,0,.34)'); gr.addColorStop(0.14, 'rgba(255,255,255,.22)'); gr.addColorStop(0.4, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.3)'); c.fillStyle = gr; c.fillRect(x, 0, b, h);
        const lx = x + b * 0.13, lw = b * 0.74, ly = h * 0.06, lh = h * 0.62; c.fillStyle = '#fffdf5'; c.fillRect(lx, ly, lw, lh); c.fillStyle = it.code ? '#ffd500' : '#d8d3c6'; c.fillRect(lx, ly, lw, lh * 0.08);
        c.save(); c.translate(x + b / 2, ly + lh * 0.54); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.textBaseline = 'middle';
        if (it.code) { const fit = (txt, wt, fs, max) => { do { c.font = `${wt} ${fs}px ${R}`; } while (c.measureText(txt).width > max && --fs > 9); return fs; }; c.fillStyle = ink; fit(it.code, 800, Math.round(lw * 0.42), lh * 0.86); c.fillText(it.code, 0, it.title ? -lw * 0.19 : 0); if (it.title) { c.fillStyle = soft; fit(it.title, 600, Math.round(lw * 0.24), lh * 0.86); c.fillText(it.title, 0, lw * 0.24); } }
        else { c.fillStyle = '#bcb8ad'; c.fillRect(-lh * 0.36, -lw * 0.2, lh * 0.6, lw * 0.13); c.fillRect(-lh * 0.36, lw * 0.08, lh * 0.42, lw * 0.1); }
        c.restore(); c.fillStyle = '#c9cfd4'; c.beginPath(); c.arc(x + b / 2, h * 0.84, b * 0.2, 0, Math.PI * 2); c.fill(); c.fillStyle = '#17191c'; c.beginPath(); c.arc(x + b / 2, h * 0.84, b * 0.14, 0, Math.PI * 2); c.fill();
      })); t.anisotropy = 8;
      kit.plane(cab, [wM, SPINE_H], [x0 + wM / 2, y + SPINE_H / 2, 0.127], [0, 0, 0], kit.mat(0xffffff, { map: t, rough: 0.46 })).castShadow = false;
    };
    const plain = (n, pal, seed) => { const r = kit.rng(seed); return Array.from({ length: n }, () => ({ c: pal[Math.floor(r() * pal.length)] })); }, top = i => SH_Y[i] + 0.014, L0 = -CW / 2 + 0.05, R0 = 0.05;
    row(top(3), L0, docs.length ? docs.map((id, i) => ({ c: BIN[i % BIN.length], code: id, title: titleOf(id) })) : plain(8, BIN, 3));
    row(top(3), R0, plain(7, ['#5f6b75', '#8a96a0', '#1f6fae'], 5)); row(top(2), L0, plain(9, ['#5f6b75', '#1f6fae', '#8a96a0'], 7)); row(top(4), R0 + 0.32, plain(7, ['#18a05a', '#5f6b75', '#d9392e'], 9)); row(top(1), L0 + 0.36, plain(6, ['#eeb111', '#8a96a0', '#7a5ac2'], 15));
    const binders = kit.inst(cab, new T.RoundedBoxGeometry(0.081, SPINE_H, 0.3, 2, 0.006), kit.mat(0xffffff, { rough: 0.45 }), binderList, { shadow: true }); colors.forEach((c, i) => binders.setColorAt(i, new T.Color(c))); binders.instanceColor.needsUpdate = true;
    // subtle shelf lip brass trim molding, leaning binder + colorful sticky index page tabs poking out of binders
    const cabBrass = kit.batch(cab, M.brass);
    for (const y of SH_Y) cabBrass.box([CW - 0.02, 0.008, 0.01], [0, y + 0.008, CD / 2 - 0.002]);
    // tiny brass label holders on the front of the archive boxes
    for (const x of [...Array(5)].map((_, i) => L0 + 0.1 + i * 0.196).concat([...Array(5)].map((_, i) => R0 + 0.1 + i * 0.196))) cabBrass.rbox([0.072, 0.028, 0.006], [x, top(0) + 0.13, 0.183], undefined, 0.002);
    for (const x of [...Array(5)].map((_, i) => R0 + 0.1 + i * 0.196)) cabBrass.rbox([0.072, 0.028, 0.006], [x, top(1) + 0.13, 0.183], undefined, 0.002);
    cabBrass.done();
    // cheerful sticky tabs sticking up out of the active procedure binders
    [M.yellow, M.red, M.green, M.blue].forEach((tm, i) => kit.box(cab, [0.024, 0.032, 0.008], [L0 + 0.04 + i * 0.17, top(3) + SPINE_H + 0.012, 0.05], tm).rotation.z = (i % 2 ? 0.1 : -0.08));
    // one playfully tilted leaning binder on shelf 4
    kit.rbox(cab, [0.075, SPINE_H, 0.29], [R0 + 0.24, top(4) + SPINE_H / 2 - 0.01, -0.02], M.yellow, 0.006).rotation.z = -0.24;
    // what else lives on the shelves: folders lying flat, magazine files, tins, a small plant, archive boxes with labels
    const lie = kit.batch(cab, M.paper); for (let i = 0; i < 5; i++) lie.box([0.23, 0.016, 0.3], [R0 + 0.16, top(2) + 0.012 + i * 0.026, 0.01], [0, (i % 3 - 1) * 0.05, 0]); lie.done(); [M.yellow, M.blue, M.red, M.green, M.yellow].forEach((m, i) => kit.box(cab, [0.24, 0.008, 0.31], [R0 + 0.16, top(2) + 0.024 + i * 0.026, 0.01], m).rotation.y = (i % 3 - 1) * 0.05);
    [[M.red, 0], [M.blue, 1], [M.yellow, 2], [M.green, 3]].forEach(([m, i]) => { kit.rbox(cab, [0.085, 0.24, 0.26], [R0 + 0.42 + i * 0.095, top(2) + 0.12, 0], m, 0.006); kit.box(cab, [0.062, 0.05, 0.22], [R0 + 0.42 + i * 0.095, top(2) + 0.262, -0.01], M.paper); kit.plane(cab, [0.05, 0.08], [R0 + 0.42 + i * 0.095, top(2) + 0.15, 0.1315], [0, 0, 0], M.paper); });
    for (let i = 0; i < 4; i++) kit.box(cab, [0.24, 0.03, 0.31], [L0 + 0.15, top(1) + 0.016 + i * 0.033, 0], [M.kraft, M.blue, M.kraft, M.red][i]).rotation.y = (i - 1.5) * 0.05; sheet(cab, procTex[4], [L0 + 0.15, top(1) + 0.132, 0.01], 0.1);
    tins(cab, [[L0 + 0.1, top(4), 0.06], [L0 + 0.225, top(4), 0.05, 1], [L0 + 0.35, top(4), 0.06, 2.2], [L0 + 0.16, top(4) + 0.062, 0.055, 0.6], [L0 + 0.285, top(4) + 0.062, 0.055, 1.7], [L0 + 0.225, top(4) + 0.124, 0.055, 3]]); { const cp = { pot: kit.batch(cab, M.pot), leaf: kit.batch(cab, M.leaf) }; kit.prop.plant(cp, [0, 0], 0.62, 3); const a = cp.pot.done(), b = cp.leaf.done(); for (const m of [a, b]) { m.scale.setScalar(0.46); m.position.set(L0 + 0.62, top(4), 0.03); } for (const m of [a, b]) m.updateMatrix(); }
    kit.rbox(cab, [0.16, 0.2, 0.02], [L0 + 0.86, top(4) + 0.1, 0.03], M.walnut, 0.006).rotation.x = -0.14; sheet(cab, kit.canvasTexture(160, 200, (c, w, h) => { c.fillStyle = '#9fd0ea'; c.fillRect(0, 0, w, h); c.fillStyle = '#2f86ad'; c.fillRect(0, 120, w, 80); c.fillStyle = '#e03a2f'; c.beginPath(); c.moveTo(34, 128); c.lineTo(126, 128); c.lineTo(108, 154); c.lineTo(48, 154); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(80, 122); c.lineTo(80, 48); c.lineTo(120, 122); c.fill(); }), [L0 + 0.86, top(4) + 0.099, 0.04], 0, 1, [0.13, 0.165], 0).rotation.x = Math.PI / 2 - 0.14;
    const arch = kit.batch(cab, M.kraft, { uv: 3 }), boxX = [...Array(5)].map((_, i) => L0 + 0.1 + i * 0.196), boxR = [...Array(5)].map((_, i) => R0 + 0.1 + i * 0.196); for (const x of [...boxX, ...boxR]) arch.box([0.185, 0.33, 0.36], [x, top(0) + 0.165, 0]); for (const x of boxR) arch.box([0.185, 0.33, 0.36], [x, top(1) + 0.165, 0]); arch.done();
    const archLab = kit.canvasTexture(980, 330, (c, w, h) => { c.clearRect(0, 0, w, h); for (let i = 0; i < 5; i++) { const x = i * 196 + 20; c.fillStyle = 'rgba(60,34,12,.55)'; c.beginPath(); c.ellipse(x + 78, 70, 34, 15, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#fffdf5'; c.fillRect(x, 130, 156, 112); c.fillStyle = '#d9392e'; c.fillRect(x, 130, 156, 14); c.fillStyle = ink; c.font = `800 25px ${R}`; c.fillText(tx('ARCHIWUM', 'ARCHIVE'), x + 9, 178); c.fillStyle = '#23408f'; c.font = `600 34px ${HAND}`; c.fillText('20' + (19 + i), x + 34, 226); } });
    for (const [x, y] of [[L0 + 0.49, 0], [R0 + 0.49, 0], [R0 + 0.49, 1]]) kit.plane(cab, [0.98, 0.33], [x, top(y) + 0.165, 0.1815], [0, 0, 0], new T.MeshStandardMaterial({ map: archLab, transparent: true, roughness: 0.7 })).castShadow = false;
    kit.rbox(cab, [1.62, 0.26, 0.03], [0, CH + 0.18, 0], M.white, 0.012); kit.plane(cab, [1.56, 0.21], [0, CH + 0.18, 0.0165], [0, 0, 0], kit.mat(0xffffff, { map: kit.canvasTexture(1024, 138, (c, w, h) => { c.fillStyle = blue; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd500'; c.fillRect(0, h - 12, w, 12); c.fillStyle = '#fff'; c.font = `800 72px ${R}`; c.textBaseline = 'middle'; c.fillText(tx('PROCEDURY', 'PROCEDURES'), 34, h / 2); c.font = `700 36px ${R}`; c.fillStyle = '#d5e6f5'; c.textAlign = 'right'; c.fillText(tx('wydania aktualne', 'current issues'), w - 30, h / 2); }), rough: 0.5 })).castShadow = false;

    // ---- STATION brief: the manager's desk, the memo on a clipboard under a warm brass banker's lamp ----
    const mgr = new T.Group(); mgr.position.set(3.0, 0, -2.55); g.add(mgr);
    const mW = kit.batch(mgr, M.walnut, { uv: 1 }), mG = kit.batch(mgr, M.grey), mBr = kit.batch(mgr, M.brass), mD = kit.batch(mgr, M.dark), mL = kit.batch(mgr, M.lam), mS = kit.batch(mgr, M.seat, { uv: 4 });
    mW.rbox([1.75, 0.05, 0.9], [0, 0.735, 0], undefined, 0.015).box([0.04, 0.71, 0.8], [-0.83, 0.355, 0]).box([1.5, 0.42, 0.025], [-0.1, 0.5, -0.38]).box([0.44, 0.68, 0.72], [0.6, 0.35, -0.02]); for (const y of [0.15, 0.37, 0.58]) { mL.box([0.4, 0.19, 0.012], [0.6, y, 0.345]); mBr.rbox([0.14, 0.018, 0.02], [0.6, y + 0.03, 0.358], undefined, 0.007); }
    // stitched navy leather desk blotter mat under the keyboard & memo clipboard
    kit.rbox(mgr, [0.96, 0.006, 0.54], [0.12, 0.761, 0.1], M.blotter, 0.003);
    kit.prop.monitor(mgr, mD, [-0.52, 0.76, -0.2], 0.28, drawWork(tx('Poczta · dział jakości', 'Mail · quality department'), 7), [0.56, 0.33]); kb(mgr, mD, mL, kit.frameAt(-0.5, 0.0, 0.28), 0.28);
    clipboard(mgr, memoTex, [0.1, 0.764, 0.16], -0.06, 1.42); clipboard(mgr, returnTex, [0.5, 0.764, 0.1], -0.3, 0.95); folder(mgr, M.red, [0.62, 0.76, -0.24], 0.35); folder(mgr, M.yellow, [0.6, 0.776, -0.23], 0.12, 'RYB-261031-L2'); mug(mgr, [-0.12, 0.76, -0.2], M.white, 0.5, true); pens(mgr, [0.28, 0.76, -0.3], M.yellow); tins(mgr, [[-0.72, 0.76, 0.3, 1.1]], 1.15);
    { const pen = kit.cyl(mgr, 0.0055, 0.155, [0.33, 0.77, 0.3], M.blue); pen.rotation.set(Math.PI / 2, 0, 0.5); kit.cyl(mgr, 0.006, 0.025, [0.37, 0.77, 0.23], M.brass).rotation.set(Math.PI / 2, 0, 0.5); }
    // Upgraded brass banker's/architect desk lamp with grouped tilted head & soft feathered warm light pool over the memo
    mBr.cyl(0.082, 0.095, 0.026, [0.02, 0.773, -0.34]).rod([0.02, 0.78, -0.34], [0.08, 1.09, -0.36], 0.011, 10).rod([0.08, 1.09, -0.36], [0.1, 1.24, -0.12], 0.011, 10);
    { const lampHead = new T.Group(); lampHead.position.set(0.1, 1.2, -0.08); lampHead.rotation.x = 0.35; mgr.add(lampHead);
      const sh = new T.Mesh(new T.CylinderGeometry(0.036, 0.105, 0.11, 28, 1, true), new T.MeshStandardMaterial({ color: 0x168d52, roughness: 0.22, metalness: 0.1, emissive: 0x1b6d3c, emissiveIntensity: 0.25, side: T.DoubleSide })); sh.castShadow = true; lampHead.add(sh);
      const rim = new T.Mesh(new T.TorusGeometry(0.105, 0.006, 8, 28), M.brass); rim.position.set(0, -0.055, 0); rim.rotation.x = Math.PI / 2; lampHead.add(rim);
      const topCap = new T.Mesh(new T.CylinderGeometry(0.038, 0.038, 0.022, 16), M.brass); topCap.position.set(0, 0.058, 0); lampHead.add(topCap);
      const bulb = new T.Mesh(new T.SphereGeometry(0.034, 16, 12), new T.MeshBasicMaterial({ color: 0xfff3c8, toneMapped: false })); bulb.position.set(0, -0.032, 0); lampHead.add(bulb);
      const lampPoolTex = kit.canvasTexture(128, 128, (c, w, h) => {
        const gr = c.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
        gr.addColorStop(0, 'rgba(255,232,158,0.42)'); gr.addColorStop(0.55, 'rgba(255,224,140,0.14)'); gr.addColorStop(1, 'rgba(255,224,140,0)');
        c.fillStyle = gr; c.fillRect(0, 0, w, h);
      });
      const warmSpot = new T.Mesh(new T.CircleGeometry(0.54, 32).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: lampPoolTex, transparent: true, opacity: 0.72, blending: T.AdditiveBlending, depthWrite: false }));
      warmSpot.position.set(0.1, 0.768, 0.14); mgr.add(warmSpot); }
    kit.prop.chair({ dark: mS, metal: mG }, [-0.35, -0.78], 0.1); kit.prop.chair({ dark: mS, metal: mG }, [0.86, 0.86], Math.PI + 0.45); [mW, mG, mBr, mD, mL, mS].forEach(b => b.done());
    // Credenza coffee & snack bar behind the manager's desk
    oak.rbox([1.45, 0.7, 0.46], [2.4, 0.35, -4.0], undefined, 0.02); pile(g, procTex[2], [1.96, 0.7, -4.0], 0.2, 8, 41); folder(g, M.blue, [2.85, 0.7, -3.98], -0.2, 'L1 \u00b7 L2 \u00b7 L3');
    // Compact red & chrome espresso machine + ceramic cup + coffee bean jar
    kit.rbox(g, [0.22, 0.28, 0.26], [2.38, 0.84, -4.03], M.red, 0.02); kit.rbox(g, [0.22, 0.04, 0.09], [2.38, 0.72, -3.88], M.alu, 0.008);
    kit.cyl(g, 0.028, 0.05, [2.38, 0.86, -3.88], M.alu); kit.cyl(g, 0.01, 0.09, [2.44, 0.83, -3.84], M.dark).rotation.x = Math.PI / 2 - 0.2;
    mug(g, [2.38, 0.74, -3.87], M.white, 0.2, true);
    kit.cyl(g, 0.055, 0.13, [2.6, 0.765, -4.0], kit.mat(0x5b341b, { rough: 0.3 })); kit.cyl(g, 0.058, 0.026, [2.6, 0.84, -4.0], M.brass);
    kit.prop.plant(greenB, [4.0, -3.55], 1.35, 2);

    // ---- STATION method: whiteboard on the back wall ----
    const WBX = -2.4, wb = new T.Group(); wb.position.set(WBX, 0, -D / 2 + 0.035); g.add(wb);
    const drawBoard = (c, w, h) => {
      c.fillStyle = '#fbfcfc'; c.fillRect(0, 0, w, h);
      const pen = (col, lw) => { c.strokeStyle = col; c.fillStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; };
      const word = (t, x, y, fs = 30) => { c.font = `600 ${fs}px "Comic Sans MS", "Segoe Print", cursive, system-ui`; c.fillText(t, x, y); };
      const boxAt = (x, y, bw, bh, t, col) => { pen(col, 4); c.beginPath(); c.moveTo(x + 4, y); c.lineTo(x + bw, y + 3); c.lineTo(x + bw - 2, y + bh); c.lineTo(x, y + bh - 2); c.closePath(); c.stroke(); word(t, x + 14, y + bh / 2 + 10, 26); };
      const arrow = (x0, y0, x1, y1, col) => { pen(col, 4); c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); const a = Math.atan2(y1 - y0, x1 - x0); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - 16 * Math.cos(a - 0.45), y1 - 16 * Math.sin(a - 0.45)); c.moveTo(x1, y1); c.lineTo(x1 - 16 * Math.cos(a + 0.45), y1 - 16 * Math.sin(a + 0.45)); c.stroke(); };
      pen('#1f3f8f', 3); word(tx('Jak asystent znajdzie odpowiedź?', 'How does the assistant find the answer?'), 40, 62, 36);
      boxAt(40, 120, 190, 76, tx('pytanie', 'question'), '#1f3f8f');
      boxAt(330, 120, 250, 76, tx('szukaj w bazie', 'search the base'), '#1f3f8f');
      boxAt(680, 120, 200, 76, tx('fragmenty', 'passages'), '#1f3f8f');
      boxAt(330, 290, 300, 76, tx('odpowiedź + źródło', 'answer + source'), '#2f7f3f');
      arrow(232, 158, 322, 158, '#1f3f8f'); arrow(582, 158, 672, 158, '#1f3f8f'); arrow(780, 200, 600, 284, '#1f3f8f');
      pen('#c0221c', 4); word(tx('ile fragmentów?', 'how many passages?'), 660, 262, 24); word('?', 900, 160, 54);
      c.beginPath(); c.ellipse(480, 330, 190, 64, -0.02, 0, Math.PI * 2); c.stroke();
      pen('#1c1917', 3); word(tx('wersja obowiązująca, nie archiwum!', 'the version in force, not the archive!'), 40, 440, 26);
      c.beginPath(); c.moveTo(40, 452); c.lineTo(520, 456); c.stroke();
    };
    const wbFrame = kit.batch(wb, M.alu); wbFrame.rbox([2.3, 0.045, 0.045], [0, 2.13, 0.02], undefined, 0.01).rbox([2.3, 0.045, 0.045], [0, 0.985, 0.02], undefined, 0.01).rbox([0.045, 1.19, 0.045], [-1.13, 1.557, 0.02], undefined, 0.01).rbox([0.045, 1.19, 0.045], [1.13, 1.557, 0.02], undefined, 0.01).box([1.0, 0.02, 0.09], [0.4, 0.96, 0.06]).box([1.0, 0.035, 0.008], [0.4, 0.97, 0.104]); wbFrame.done();
    // molded dark corner caps on the whiteboard frame
    const wbCaps = kit.batch(wb, M.dark); for (const sx of [-1, 1]) for (const sy of [0.985, 2.13]) wbCaps.rbox([0.065, 0.065, 0.056], [sx * 1.13, sy, 0.022], undefined, 0.014); wbCaps.done();
    kit.plane(wb, [2.24, 1.12], [0, 1.557, 0.014], [0, 0, 0], kit.mat(0xffffff, { map: T2((c, w, h) => { c.save(); c.scale(2, 2); drawBoard(c, w / 2, h / 2); c.restore(); }, 2048, 1044), rough: 0.2, roughMap: [1.8, 1] })).castShadow = false;
    [M.red, M.blue, M.dark, M.green].forEach((m, i) => { const b = kit.cyl(wb, 0.011, 0.12, [0.08 + i * 0.15, 0.984, 0.06], M.white), cap = kit.cyl(wb, 0.012, 0.045, [0.12 + i * 0.15, 0.984, 0.06], m); b.rotation.z = cap.rotation.z = Math.PI / 2; });
    kit.rbox(wb, [0.13, 0.032, 0.05], [0.8, 0.996, 0.06], M.yellow, 0.008); kit.rbox(wb, [0.126, 0.012, 0.046], [0.8, 0.975, 0.06], M.dark, 0.004); // felt-padded eraser
    [[tx('ile słów?', 'how many words?'), 1, -0.86, 1.4, 0.17], [tx('test: 26 pytań', 'test: 26 questions'), 0, 0.44, 1.17, 0.2], [tx('które źródło?', 'which source?'), 2, 0.52, 1.42, 0.17]].forEach(([t, c, x, y, s], i) => { sticky(wb, t, c, [x, y, 0.018], s, (i - 1) * 0.06); const mag = kit.cyl(wb, 0.014, 0.009, [x, y + s * 0.47, 0.024], [M.blue, M.red, M.green][i]); mag.rotation.x = Math.PI / 2; });
    { const m = sheet(wb, procTex[1], [0.86, 1.31, 0.02], 0, 1.35, undefined, 0.02); m.rotation.set(Math.PI / 2, 0, 0); m.rotation.order = 'ZXY'; m.rotation.z = -0.04; kit.cyl(wb, 0.019, 0.014, [0.865, 1.485, 0.03], M.red).rotation.x = Math.PI / 2; }
    const fc = kit.batch(g, M.walnut, { uv: 1 }); fc.rod([-4.12, 0, -5.12], [-3.95, 1.95, -5.42], 0.018, 8).rod([-3.42, 0, -5.12], [-3.6, 1.95, -5.42], 0.018, 8).rod([-3.77, 0, -5.8], [-3.77, 1.95, -5.46], 0.018, 8).rbox([0.74, 0.03, 0.06], [-3.77, 0.9, -5.24], undefined, 0.008); fc.done(); // easel
    kit.rbox(g, [0.74, 1.0, 0.02], [-3.77, 1.42, -5.31], M.oak, 0.008).rotation.x = -0.14;
    kit.rbox(g, [0.68, 0.038, 0.032], [-3.77, 1.885, -5.358], M.brass, 0.008).rotation.x = -0.14; // brass flipchart clamp bar kit.plane(g, [0.68, 0.92], [-3.77, 1.42, -5.297], [-0.14, 0, 0], kit.mat(0xffffff, { map: T2((c, w, h) => { sheen(c, w, h); c.fillStyle = '#23408f'; c.font = `600 50px ${HAND}`; c.fillText(tx('Pytania zmiany B', 'Shift B questions'), 34, 84); c.fillStyle = '#d9392e'; c.fillRect(34, 104, 420, 6); c.font = `600 34px ${HAND}`; [tx('Co z puszką bez kodu?', 'A can with no code?'), tx('Kto zatrzymuje linię?', 'Who stops the line?'), tx('Co robić ze zwrotem?', 'What about a return?'), tx('Gdzie to jest zapisane?', 'Where is it written?')].forEach((t, i) => { c.fillStyle = ['#d9392e', '#18a05a', '#1f6fae', '#eeb111'][i]; c.beginPath(); c.arc(52, 176 + i * 118, 12, 0, Math.PI * 2); c.fill(); c.fillStyle = ink; para(c, t, 84, 188 + i * 118, w - 120, 42); }); }, 560, 758), rough: 0.8 })).castShadow = false;

    // ---- STATION results: meeting table with the forms for three tries, wall screen ----
    const TVX = 0.9, res = new T.Group(); g.add(res);
    // Soft woven rug under meeting table (underneath station braided rugs)
    kit.plane(g, [3.2, 2.3], [TVX, 0.005, -4.55], [-Math.PI / 2, 0, 0], kit.mat(0xffffff, { map: tex.geoRug('#efe9db', '#1f6096', '#ffc928', '#18a558'), rough: 0.96 })).receiveShadow = true;
    const rO = kit.batch(res, M.walnut, { uv: 1 }), rG = kit.batch(res, M.grey), rD = kit.batch(res, M.dark), rS = kit.batch(res, M.seatB, { uv: 4 }); rO.add(roundedTop(2.4, 1.1, 0.05), [TVX, 0.71, -4.55]); for (const s of [-0.65, 0.65]) rG.cyl(0.05, 0.05, 0.7, [TVX + s, 0.36, -4.55]).cyl(0.27, 0.29, 0.025, [TVX + s, 0.013, -4.55], undefined, 28);
    for (const [lx, lz, ry] of [[-0.6, 0.88, Math.PI], [0.5, 0.86, Math.PI + 0.2], [-0.6, -0.82, 0], [0.55, -0.86, 0.1]]) kit.prop.chair({ dark: rS, metal: rG }, [TVX + lx, -4.55 + lz], ry);
    // Realistic laptop with textured keyboard & glowing mini screen on meeting table
    const lapG = new T.Group(); lapG.position.set(TVX + 0.72, 0.768, -4.62); lapG.rotation.y = -0.5; res.add(lapG);
    kit.rbox(lapG, [0.34, 0.016, 0.23], [0, 0, 0], M.alu, 0.006);
    kit.plane(lapG, [0.3, 0.12], [0, 0.009, -0.02], [-Math.PI / 2, 0, 0], M.kbTop).castShadow = false;
    const lapLid = new T.Group(); lapLid.position.set(0, 0.008, -0.11); lapLid.rotation.x = -0.25; lapG.add(lapLid);
    kit.rbox(lapLid, [0.34, 0.23, 0.012], [0, 0.115, 0], M.alu, 0.006);
    kit.plane(lapLid, [0.31, 0.195], [0, 0.115, 0.0075], [0, 0, 0], new T.MeshBasicMaterial({ map: kit.tex.screen(drawWork(tx('Wyniki', 'Results'), 4), { w: 320, h: 200 }), toneMapped: false }));
    [rO, rG, rD, rS].forEach(b => b.done());
    tryTex.forEach((t, i) => sheet(res, t, [TVX - 0.62 + i * 0.36, 0.76, -4.38 + (i % 2) * 0.03], (1 - i) * 0.08, 1.25)); pens(res, [TVX - 0.86, 0.76, -4.72], M.red); mug(res, [TVX + 0.42, 0.76, -4.3], M.blue, 0.8, true); mug(res, [TVX - 0.2, 0.76, -4.85], M.yellow, 2, true); tins(res, [[TVX + 0.14, 0.76, -4.84, 0.4], [TVX + 0.27, 0.76, -4.86, 2]]);
    // the cups: put on the table when all five stations are done, with orbiting golden sparkles
    const cups = [[-0.42, M.silver, 0.8], [0, M.gold, 1.05], [0.42, M.bronze, 0.68]].map(([x, m, k], i) => {
      const c = new T.Group(); c.position.set(TVX + x, 0.76, -4.62); c.scale.setScalar(k);
      const cup = new T.Mesh(new T.LatheGeometry([[0.001, 0.05], [0.05, 0.05], [0.05, 0.065], [0.014, 0.08], [0.012, 0.14], [0.05, 0.17], [0.09, 0.22], [0.1, 0.32], [0.094, 0.32], [0.08, 0.23], [0.001, 0.18]].map(([a, b]) => new T.Vector2(a, b)), 36), m); cup.castShadow = true; c.add(cup);
      kit.cyl(c, 0.07, 0.05, [0, 0.025, 0], M.walnut);
      for (const s of [-1, 1]) { const t = new T.Mesh(new T.TorusGeometry(0.04, 0.008, 8, 20), m); t.position.set(s * 0.115, 0.265, 0); t.castShadow = true; c.add(t); }
      const sp = new T.Mesh(new T.OctahedronGeometry(0.032, 0), new T.MeshBasicMaterial({ color: 0xfff1a0, toneMapped: false }));
      sp.position.set(0, 0.44, 0); c.add(sp); cupSparkle.push({ mesh: sp, parent: c, ph: i * 1.9 });
      c.visible = false; g.add(c); return c;
    });
    const tv = new T.Group(); tv.position.set(TVX, 1.55, -D / 2 + 0.07); g.add(tv);
    // Soft ambient blue backlight halo behind the wall TV + sleek soundbar below
    const tvHalo = new T.Mesh(new T.PlaneGeometry(1.9, 1.2), new T.MeshBasicMaterial({ color: 0x62b8f5, transparent: true, opacity: 0.22, blending: T.AdditiveBlending, depthWrite: false }));
    tvHalo.position.set(0, 0, -0.028); tv.add(tvHalo);
    const tvBody = kit.rbox(tv, [1.56, 0.92, 0.06], [0, 0, 0], M.dark, 0.02);
    kit.rbox(tv, [1.02, 0.068, 0.075], [0, -0.56, 0.015], M.dark, 0.02); // wall soundbar
    kit.rbox(tv, [0.96, 0.016, 0.008], [0, -0.56, 0.056], M.alu, 0.004);
    const drawRes = (c, w, h) => {
      c.fillStyle = '#eef2f5'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#1f5f9e'; c.fillRect(0, 0, w, 74); c.fillStyle = '#ffd500'; c.beginPath(); c.ellipse(70, 37, 52, 22, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#1c1917'; c.font = '800 24px Raleway, system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('RYBEX', 70, 39); c.textAlign = 'left';
      c.fillStyle = '#fff'; c.font = '700 32px Raleway, system-ui'; c.fillText(tx('Asystent procedur · wyniki', 'Procedures assistant · results'), 140, 39);
      c.textBaseline = 'alphabetic';
      // empty KPI tiles and empty axes: filled by the experiments, never invented here
      [tx('Poprawne odpowiedzi', 'Correct answers'), tx('Ze źródłem PROCES', 'With a PROCES source'), tx('Próby', 'Tries')].forEach((t, i) => { const x = 24 + i * 330; c.fillStyle = '#fff'; c.fillRect(x, 96, 310, 118); c.fillStyle = '#6b6a66'; c.font = '600 22px Raleway, system-ui'; c.fillText(t, x + 16, 132); c.fillStyle = '#c9d1d6'; c.font = '700 50px Raleway, system-ui'; c.fillText('–', x + 16, 194); });
      c.fillStyle = '#fff'; c.fillRect(24, 232, w - 48, h - 256);
      c.strokeStyle = '#9aa5ad'; c.lineWidth = 3; c.beginPath(); c.moveTo(80, 254); c.lineTo(80, h - 60); c.lineTo(w - 50, h - 60); c.stroke();
      c.fillStyle = '#6b6a66'; c.font = '500 24px Raleway, system-ui'; c.fillText(tx('Tu porównacie swoje trzy próby.', 'You will compare your three tries here.'), 110, h - 110);
    };
    const tvScreen = new T.Mesh(new T.PlaneGeometry(1.48, 0.834), new T.MeshBasicMaterial({ map: T2((c, w, h) => { c.save(); c.scale(1.5, 1.5); drawRes(c, w / 1.5, h / 1.5); c.restore(); }, 1536, 864), toneMapped: false })); tvScreen.position.set(0, 0, 0.0315); tvBody.add(tvScreen);
    lam.rbox([1.7, 0.5, 0.42], [TVX, 0.25, -D / 2 + 0.25], undefined, 0.015);
    // Low TV cabinet: oak top lip, recessed dark toe-kick, vertical door seam & crisp brass handles
    oak.rbox([1.73, 0.035, 0.44], [TVX, 0.505, -D / 2 + 0.255], undefined, 0.01);
    dark.box([1.66, 0.06, 0.36], [TVX, 0.03, -D / 2 + 0.22]).box([0.012, 0.4, 0.01], [TVX, 0.27, -D / 2 + 0.46]);
    for (const s of [-1, 1]) grey.rbox([0.18, 0.016, 0.02], [TVX + s * 0.4, 0.4, -D / 2 + 0.47], undefined, 0.006);

    // ---- STATION experiment: the knowledge terminal, an arcade cabinet with the search screen ----
    const KX = 1.15, KZ = 2.0, KR = 0.22, kiosk = new T.Group(); kiosk.position.set(KX, 0, KZ); kiosk.rotation.y = KR; g.add(kiosk);
    const SIL = [[-0.32, 0.03], [0.27, 0.03], [0.3, 0.86], [0.42, 0.95], [0.4, 1.02], [0.1, 1.14], [-0.04, 1.2], [-0.16, 1.74], [0.12, 1.83], [0.16, 2.08], [-0.32, 2.12]]; // side silhouette, (z, y)
    const slab = (inset, x0, dep) => { const s = new T.Shape(); SIL.forEach(([z, y], i) => { const Z = z + (z > -0.2 ? -inset : inset), Y = y + (y > 1.8 ? -inset : 0); i ? s.lineTo(Z, Y) : s.moveTo(Z, Y); }); s.closePath(); const geo = new T.ExtrudeGeometry(s, { depth: dep, bevelEnabled: !inset, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2 }); geo.rotateY(-Math.PI / 2); geo.translate(x0 + dep, 0, 0); return geo; };
    const art = kit.canvasTexture(512, 1400, (c, w, h) => { c.fillStyle = '#d8342a'; c.fillRect(0, 0, w, h); [['#ffc928', 0], ['#fff6e0', 62], ['#1f6fae', 106]].forEach(([col, o2]) => { c.strokeStyle = col; c.lineWidth = o2 ? 30 : 58; c.beginPath(); c.moveTo(-40, h * 0.86 - o2); c.bezierCurveTo(w * 0.5, h * 0.8 - o2, w * 0.35, h * 0.42 - o2, w + 40, h * 0.3 - o2); c.stroke(); }); fish(c, w * 0.42, h * 0.62, 1.05, '#fff6e0'); c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(0, h - 40, w, 40); }); art.repeat.set(1 / 0.8, 1 / 2.15); art.offset.set(0.42, 0); art.wrapS = art.wrapT = T.RepeatWrapping;
    for (const x of [-0.37, 0.33]) { const m = new T.Mesh(slab(0, x, 0.04), kit.mat(0xffffff, { map: art, rough: 0.34 })); m.castShadow = m.receiveShadow = true; kiosk.add(m); }
    { const m = new T.Mesh(slab(0.03, -0.33, 0.66), kit.mat(0x24303c, { rough: 0.5 })); m.castShadow = m.receiveShadow = true; kiosk.add(m); }
    const drawKiosk = (c, w, h) => {
      c.fillStyle = '#f5f7f9'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#1f5f9e'; c.fillRect(0, 0, w, 64); c.fillStyle = '#fff'; c.font = '700 28px Raleway, system-ui'; c.fillText(tx('Baza wiedzy · procedury', 'Knowledge base · procedures'), 20, 42);
      c.fillStyle = '#fff'; c.strokeStyle = '#1f5f9e'; c.lineWidth = 3; c.fillRect(20, 90, w - 40, 60); c.strokeRect(20, 90, w - 40, 60);
      c.fillStyle = '#8a949b'; c.font = '500 24px Raleway, system-ui'; c.fillText(tx('Zadajcie pytanie o procedury…', 'Ask a question about the procedures…'), 36, 128);
      c.fillStyle = '#1f5f9e'; c.fillRect(w - 110, 98, 82, 44); c.fillStyle = '#fff'; c.font = '700 20px Raleway, system-ui'; c.fillText(tx('Szukaj', 'Search'), w - 98, 127);
      c.fillStyle = '#5b5a56'; c.font = '600 20px Raleway, system-ui'; c.fillText(tx('Źródła w bazie', 'Sources in the base'), 20, 196);
      const list = docs.length ? docs : ['PROCES'];
      list.forEach((code, i) => { const x = 20 + (i % 3) * 150, y = 214 + Math.floor(i / 3) * 52; c.fillStyle = '#e1eaf2'; c.fillRect(x, y, 138, 40); c.fillStyle = '#1f3f6f'; c.font = '700 19px Raleway, system-ui'; c.fillText(code, x + 12, y + 27); });
    };
    const kMon = kit.rbox(kiosk, [0.655, 0.5, 0.03], [0, 1.475, -0.118], M.dark, 0.012); kMon.rotation.x = -0.218;
    const kScreen = new T.Mesh(new T.PlaneGeometry(0.6, 0.44), new T.MeshBasicMaterial({ map: T2((c, w, h) => { c.save(); c.scale(2, 2); drawKiosk(c, w / 2, h / 2); c.restore(); }, 1280, 940), toneMapped: false })); kScreen.position.z = 0.0165; kMon.add(kScreen);
    // Live blinking search cursor (cleanly aligned left of the placeholder) & gently pulsing Search button highlight
    kioskCursor = new T.Mesh(new T.PlaneGeometry(0.005, 0.024), new T.MeshBasicMaterial({ color: 0x1f5f9e, toneMapped: false })); kioskCursor.position.set(-0.27, 0.1, 0.0185); kMon.add(kioskCursor);
    kioskBtnGlow = new T.Mesh(new T.PlaneGeometry(0.09, 0.044), new T.MeshBasicMaterial({ color: 0x5cc9ff, transparent: true, opacity: 0.22, blending: T.AdditiveBlending, depthWrite: false })); kioskBtnGlow.position.set(0.224, 0.1, 0.018); kMon.add(kioskBtnGlow);
    // Glossy yellow T-molding arcade trim rails + rubber leveling feet + speaker grille slots
    const tMold = kit.batch(kiosk, M.yellow);
    for (const sx of [-0.35, 0.35]) {
      tMold.rod([sx, 0.86, 0.3], [sx, 0.95, 0.42], 0.013, 8).rod([sx, 0.95, 0.42], [sx, 1.02, 0.4], 0.013, 8).rod([sx, 1.14, 0.1], [sx, 1.74, -0.16], 0.013, 8).rod([sx, 1.83, 0.12], [sx, 2.08, 0.16], 0.013, 8).rod([sx, 2.12, -0.32], [sx, 2.08, 0.16], 0.013, 8);
    }
    tMold.done();
    for (const [fx, fz] of [[-0.28, -0.22], [0.28, -0.22], [-0.28, 0.2], [0.28, 0.2]]) kit.cyl(kiosk, 0.036, 0.032, [fx, 0.016, fz], M.dark);
    for (let i = -3; i <= 3; i++) kit.rbox(kiosk, [0.042, 0.01, 0.016], [i * 0.075, 1.78, -0.02], M.dark, 0.004); // speaker grille slots
    kit.plane(kiosk, [0.655, 0.2], [0, 1.945, 0.119], [0.17, 0, 0], new T.MeshBasicMaterial({ map: kit.canvasTexture(768, 258, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ffe06a'); gr.addColorStop(1, '#ffc21a'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.strokeStyle = '#d8342a'; c.lineWidth = 16; c.strokeRect(8, 8, w - 16, h - 16); c.fillStyle = '#1c1917'; c.textAlign = 'center'; c.textBaseline = 'middle'; let fs = 92; do { c.font = `800 ${fs}px ${R}`; } while (c.measureText(tx('TERMINAL WIEDZY', 'KNOWLEDGE TERMINAL')).width > w - 70 && --fs); c.fillText(tx('TERMINAL WIEDZY', 'KNOWLEDGE TERMINAL'), w / 2, h / 2 + 4); }), toneMapped: false }));
    { const p = new T.Group(); p.position.set(0, 1.082, 0.222); p.rotation.x = 0.38; kiosk.add(p); kit.rbox(p, [0.655, 0.03, 0.3], [0, 0, 0], M.alu, 0.008);
      [[M.yellow, 0xffe06a], [M.green, 0x4dff9e], [M.blue, 0x56c2ff]].forEach(([m, gc], i) => { kit.cyl(p, 0.044, 0.012, [0.02 + i * 0.11, 0.02, 0.02], M.dark); const btn = kit.cyl(p, 0.034, 0.035, [0.02 + i * 0.11, 0.032, 0.02], m); const ring = new T.Mesh(new T.TorusGeometry(0.038, 0.0045, 6, 20), new T.MeshBasicMaterial({ color: gc, toneMapped: false })); ring.position.set(0.02 + i * 0.11, 0.027, 0.02); ring.rotation.x = Math.PI / 2; p.add(ring); btn.castShadow = true; });
      kit.cyl(p, 0.052, 0.012, [-0.18, 0.02, 0.02], M.dark); kit.cyl(p, 0.009, 0.1, [-0.18, 0.07, 0.02], M.alu); const b = new T.Mesh(new T.SphereGeometry(0.036, 20, 14), M.red); b.position.set(-0.18, 0.13, 0.02); b.castShadow = true; p.add(b); }
    kit.rbox(kiosk, [0.4, 0.46, 0.02], [0, 0.45, 0.262], M.alu, 0.01).rotation.x = 0.036; kit.plane(kiosk, [0.34, 0.2], [0, 0.53, 0.2765], [0.036, 0, 0], kit.mat(0xffffff, { map: kit.canvasTexture(340, 200, (c, w, h) => { c.fillStyle = blue; c.fillRect(0, 0, w, h); logo(c, w / 2, 62, 1.7); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = `700 27px ${R}`; c.fillText(tx('Zapytajcie o procedurę', 'Ask about a procedure'), w / 2, 160); }), rough: 0.4 })).castShadow = false; for (const s of [-0.07, 0.07]) kit.rbox(kiosk, [0.05, 0.07, 0.012], [s, 0.33, 0.268], M.dark, 0.004);

    // ---- the rest of the office ----
    kit.prop.plant(greenB, [-4.1, -5.55], 1.2, 1); kit.prop.plant(greenB, [-4.1, 1.45], 0.95, 4);
    // Window-side plant gently sways in the sea breeze
    { swayPlant = new T.Group(); swayPlant.position.set(-4.05, 0, 5.4); g.add(swayPlant); const sp = { pot: kit.batch(swayPlant, M.pot), leaf: kit.batch(swayPlant, M.leaf) }; kit.prop.plant(sp, [0, 0], 1.25, 5); sp.pot.done(); sp.leaf.done(); }
    // Detailed water cooler: oak base plinth, recessed dispensing niche, red/blue taps, stainless drip tray, side cup dispenser
    lam.rbox([0.33, 0.94, 0.33], [-4.24, 0.47, 4.6], undefined, 0.02);
    dark.rbox([0.04, 0.26, 0.22], [-4.07, 0.72, 4.6], undefined, 0.008); // recessed niche
    grey.rbox([0.08, 0.02, 0.22], [-4.06, 0.59, 4.6], undefined, 0.005); // drip tray
    kit.box(g, [0.035, 0.05, 0.028], [-4.05, 0.81, 4.55], M.red); kit.box(g, [0.035, 0.05, 0.028], [-4.05, 0.81, 4.65], M.blue); // hot/cold taps
    kit.cyl(g, 0.04, 0.34, [-4.24, 0.72, 4.79], M.white); kit.cyl(g, 0.042, 0.03, [-4.24, 0.89, 4.79], M.grey); // paper cup dispenser tube
    kit.cyl(g, 0.145, 0.035, [-4.24, 0.955, 4.6], M.grey); // bottle collar
    { const w = kit.cyl(g, 0.14, 0.36, [-4.24, 1.14, 4.6], new T.MeshStandardMaterial({ color: 0x8fcbee, roughness: 0.08, transparent: true, opacity: 0.62 })); w.castShadow = false; for (let i = 0; i < 4; i++) { const b = new T.Mesh(new T.SphereGeometry(0.012 + (i % 2) * 0.005, 8, 6), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 })); b.position.set(-4.24 + (i % 2 ? 0.04 : -0.04), 1.0 + i * 0.08, 4.6 + (i < 2 ? 0.03 : -0.03)); g.add(b); coolerBubbles.push({ mesh: b, y0: 0.98, y1: 1.28, ph: i * 1.6, sp: 0.14 + (i % 2) * 0.05 }); } }
    // Detailed printer & oak-topped cabinet: door seams, brass handles, paper drawer, LCD control panel & output tray
    lam.rbox([0.56, 0.68, 0.95], [-4.18, 0.34, 2.45], undefined, 0.015);
    oak.rbox([0.59, 0.035, 0.98], [-4.18, 0.695, 2.45], undefined, 0.01);
    dark.box([0.012, 0.56, 0.01], [-3.898, 0.36, 2.45]).box([0.012, 0.01, 0.9], [-3.898, 0.07, 2.45]);
    for (const dz of [2.36, 2.54]) kit.rbox(g, [0.02, 0.09, 0.018], [-3.888, 0.44, dz], M.brass, 0.005);
    lam.rbox([0.45, 0.25, 0.55], [-4.2, 0.835, 2.45], undefined, 0.03);
    dark.box([0.3, 0.022, 0.4], [-4.18, 0.968, 2.45]).box([0.022, 0.1, 0.38], [-3.965, 0.81, 2.45]).box([0.018, 0.014, 0.36], [-3.965, 0.75, 2.45]);
    grey.rbox([0.04, 0.045, 0.18], [-3.965, 0.91, 2.56], undefined, 0.008); // control panel bezel
    kit.box(g, [0.014, 0.022, 0.07], [-3.943, 0.91, 2.53], new T.MeshBasicMaterial({ color: 0x62d0ff, toneMapped: false })); // mini LCD screen
    printerLed = new T.Mesh(new T.SphereGeometry(0.01, 8, 6), new T.MeshBasicMaterial({ color: 0x39e58c, toneMapped: false })); printerLed.position.set(-3.95, 0.91, 2.66); g.add(printerLed);
    sheet(g, checkTex, [-3.86, 0.72, 2.45], Math.PI / 2, 0.95);
    // ---- Glowing bubbling Rybex Aquarium on a low oak sideboard (right side, totally clear of paths & station views) ----
    { const aq = new T.Group(); aq.position.set(3.92, 0, 0.45); aq.rotation.y = -Math.PI / 2; g.add(aq);
      kit.rbox(aq, [1.45, 0.68, 0.46], [0, 0.34, 0], M.walnut, 0.022);
      kit.rbox(aq, [1.49, 0.04, 0.5], [0, 0.69, 0], M.oak, 0.012);
      for (const s of [-0.36, 0.36]) kit.rbox(aq, [0.16, 0.018, 0.02], [s, 0.5, 0.24], M.brass, 0.006);
      // water volume, glowing LED canopy, sandy gravel bed
      kit.rbox(aq, [1.26, 0.06, 0.36], [0, 0.74, 0], kit.mat(0xdcb982, { rough: 0.95 }), 0.01);
      const wat = new T.Mesh(new T.BoxGeometry(1.26, 0.48, 0.36), new T.MeshStandardMaterial({ color: 0x3ecbf0, emissive: 0x1b8fb8, emissiveIntensity: 0.22, roughness: 0.08, transparent: true, opacity: 0.34, depthWrite: false }));
      wat.position.set(0, 1.0, 0); wat.renderOrder = 3; aq.add(wat);
      // Slim open frame canopy so the glowing water & swimming fish read vividly from the overview camera
      const aqTop = new T.Group(); aqTop.position.set(0, 1.255, 0); aq.add(aqTop);
      const af = kit.batch(aqTop, M.dark); af.box([1.3, 0.045, 0.04], [0, 0, 0.185]).box([1.3, 0.045, 0.04], [0, 0, -0.185]).box([0.04, 0.045, 0.4], [-0.63, 0, 0]).box([0.04, 0.045, 0.4], [0.63, 0, 0]); af.done();
      const ledStrip = new T.Mesh(new T.PlaneGeometry(1.18, 0.12).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: 0xaef9ff, toneMapped: false })); ledStrip.position.set(0, -0.015, -0.12); aqTop.add(ledStrip);
      // tiny sunken Rybex tin & swaying green kelp blades inside tank
      tins(aq, [[-0.28, 0.76, -0.02, 0.6]], 0.95);
      for (let i = 0; i < 6; i++) {
        const kb = kit.box(aq, [0.032, 0.28 + (i % 3) * 0.08, 0.014], [-0.46 + i * 0.18, 0.9, -0.08 + (i % 2) * 0.08], i % 2 ? M.green : M.teal);
        kb.castShadow = false; kelpBlades.push({ mesh: kb, ph: i * 1.1 });
      }
      // 5 colorful animated swimming tropical fish (sized vividly for the toy diorama overview)
      [0xff6b1a, 0xffd500, 0xff4f86, 0x2de8a6, 0xff9b38].forEach((col, i) => {
        const f = new T.Group(), fm = new T.MeshBasicMaterial({ color: col, toneMapped: false });
        const body = new T.Mesh(new T.SphereGeometry(0.052, 10, 8), fm); body.scale.set(1.45, 0.92, 0.58); f.add(body);
        const tail = new T.Mesh(new T.ConeGeometry(0.042, 0.052, 4), fm); tail.rotation.z = Math.PI / 2; tail.position.x = -0.072; f.add(tail);
        f.position.set(-0.4 + i * 0.2, 0.94 + (i % 3) * 0.09, (i % 2 ? 0.05 : -0.05)); aq.add(f);
        aquFish.push({ group: f, dir: i % 2 ? 1 : -1, sp: 0.18 + (i % 3) * 0.07, y0: 0.93 + (i % 3) * 0.09, z0: (i % 2 ? 0.06 : -0.06), ph: i * 1.7 });
      });
      // rising translucent aquarium bubbles
      for (let i = 0; i < 8; i++) {
        const b = new T.Mesh(new T.SphereGeometry(0.011 + (i % 3) * 0.004, 8, 6), new T.MeshBasicMaterial({ color: 0xe6fcff, transparent: true, opacity: 0.8 }));
        b.position.set(-0.45 + i * 0.13, 0.8 + (i % 4) * 0.1, (i % 2 ? 0.06 : -0.06)); aq.add(b);
        aquBubbles.push({ mesh: b, y0: 0.78, y1: 1.21, sp: 0.15 + (i % 3) * 0.05, ph: i * 0.9 });
      }
      // soft turquoise bounce pool on the floor next to the aquarium
      const aqGlow = new T.Mesh(new T.CircleGeometry(0.95, 28).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x5be3ff, transparent: true, opacity: 0.11, blending: T.AdditiveBlending, depthWrite: false }));
      aqGlow.position.set(0, 0.013, 0.52); aq.add(aqGlow);
    }
    // ---- Low cozy waiting bench with striped pillows & welcome mat ----
    { const bn = new T.Group(); bn.position.set(0.35, 0, 5.42); g.add(bn);
      kit.rbox(bn, [1.45, 0.055, 0.48], [0, 0.34, 0], M.oak, 0.018);
      for (const sx of [-0.62, 0.62]) for (const sz of [-0.17, 0.17]) kit.cyl(bn, 0.028, 0.33, [sx, 0.165, sz], M.oak);
      kit.rbox(bn, [1.38, 0.09, 0.44], [0, 0.41, 0], M.seat, 0.036);
      kit.rbox(bn, [0.3, 0.11, 0.26], [-0.46, 0.48, 0.0], M.seatB, 0.05).rotation.set(0.05, 0.28, -0.08);
      kit.rbox(bn, [0.28, 0.11, 0.24], [0.46, 0.48, 0.0], M.coral, 0.05).rotation.set(-0.04, -0.32, 0.08);
    }
    // Welcome mat near coat stand & entrance door (oriented cleanly facing the room interior)
    kit.rbox(g, [1.0, 0.016, 0.58], [-1.15, 0.008, 5.42], kit.mat(0xffffff, { map: kit.canvasTexture(256, 148, (c, w, h) => { c.fillStyle = '#c88c4b'; c.fillRect(0, 0, w, h); c.strokeStyle = '#1f5f9e'; c.lineWidth = 10; c.strokeRect(10, 10, w - 20, h - 20); c.fillStyle = '#183e63'; c.font = `800 44px ${R}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('RYBEX', w / 2, h / 2 + 2); }), rough: 0.96 }), 0.008).rotation.y = Math.PI;
    // ---- Playful Rybex Nautical Bunting / Pennant Garland across the upper back-left wall ----
    { const bCols = [M.yellow, M.red, M.blue, M.teal, M.green, M.coral];
      const nF = 11, x0 = -4.35, x1 = -0.35, z0 = -5.9;
      const pts = [];
      for (let i = 0; i <= nF; i++) { const t = i / nF, x = x0 + (x1 - x0) * t, y = 2.52 - Math.sin(t * Math.PI) * 0.24; pts.push(new T.Vector3(x, y, z0)); }
      const cord = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 24, 0.006, 6, false), M.white); g.add(cord);
      const triGeo = new T.ConeGeometry(0.085, 0.19, 3); triGeo.rotateX(Math.PI);
      for (let i = 1; i < nF; i++) { const p = pts[i], fl = new T.Mesh(triGeo, bCols[i % bCols.length]); fl.position.set(p.x, p.y - 0.1, p.z + 0.01); fl.scale.z = 0.18; g.add(fl); }
    }
    // ---- Nautical life preserver ring on the left wall above the water cooler ----
    { const lp = new T.Group(); lp.position.set(-W / 2 + 0.06, 1.88, 4.6); lp.rotation.y = Math.PI / 2; g.add(lp);
      const torus = new T.Mesh(new T.TorusGeometry(0.22, 0.058, 14, 32), M.white); torus.castShadow = true; lp.add(torus);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, band = new T.Mesh(new T.TorusGeometry(0.22, 0.062, 12, 8, 0.34), M.red); band.rotation.z = a - 0.17; lp.add(band); }
    }
    // cork board: notes and prints on pins, the harbour postcard
    { const b = new T.Group(); b.position.set(-W / 2 + 0.02, 1.62, 1.55); b.rotation.y = Math.PI / 2; g.add(b); kit.rbox(b, [1.0, 0.86, 0.03], [0, 0, 0], M.walnut, 0.01); kit.batch(b, M.cork, { uv: 3 }).box([0.92, 0.78, 0.012], [0, 0, 0.012]).done();
      const pin = (x, y, m) => { const p = new T.Mesh(new T.SphereGeometry(0.013, 12, 10), m); p.position.set(x, y, 0.034); b.add(p); }, up = (t, x, y, r, k, s) => { const m = sheet(b, t, [x, y, 0.02], 0, k, s, 0.02); m.rotation.set(Math.PI / 2, 0, 0); m.rotation.order = 'ZXY'; m.rotation.z = r; pin(x, y + (s ? s[1] : 0.297) * k / 2 - 0.02, [M.red, M.blue, M.yellow, M.green][Math.abs(Math.round(x * 10)) % 4]); };
      up(procTex[2], -0.3, 0.08, 0.05, 1.1); up(checkTex, 0.0, 0.16, -0.04, 0.85); up(labelTex, 0.27, 0.23, 0.05, 0.9, [0.3, 0.165]); [[tx('Zebranie 14:00', 'Meeting 14:00'), 0, 0.2, -0.03], [tx('Zamówić segregatory', 'Order binders'), 1, 0.36, -0.06], [tx('oddać suwmiarkę', 'return the caliper'), 3, 0.05, -0.22], [tx('kto ma klucz?', 'who has the key?'), 2, 0.3, -0.24]].forEach(([t, c, x, y], i) => { sticky(b, t, c, [x, y, 0.02], 0.13, (i % 2 ? 1 : -1) * 0.07); pin(x, y + 0.05, M.red); }); }
    // pallet with cartons of the returned batch and a pyramid of tins
    const pal = kit.batch(g, M.oak, { uv: 1 }); kit.prop.pallet(pal, [3.35, 4.75], 0); pal.done(); const cart = kit.batch(g, M.kraft, { uv: 1.6 }), tape = kit.batch(g, kit.mat(0xd9b06f, { rough: 0.3 }), { shadow: false }), cl = [[3.05, 0.145, 4.6, 0.05], [3.6, 0.145, 4.62, -0.04], [3.08, 0.485, 4.64, -0.08]];
    const ctTex = kit.canvasTexture(360, 220, (c, w, h) => { c.fillStyle = '#fffdf5'; c.fillRect(0, 0, w, h); logo(c, 76, 40, 0.95); c.fillStyle = ink; c.font = `800 34px ${R}`; c.fillText('RYB-261031-L2', 20, 116); c.font = `600 24px ${R}`; c.fillText(tx('Szprot w oleju', 'Sprats in oil'), 20, 152); for (let i = 0, x = 20; i < 44; i++) { const b = 2 + (i * 7) % 5; c.fillRect(x, 168, b, 38); x += b + 3; } });
    for (const [x, y, z, r] of cl) { cart.box([0.5, 0.34, 0.42], [x, y + 0.17, z], [0, r, 0]); tape.box([0.055, 0.342, 0.422], [x, y + 0.171, z], [0, r, 0]); const at = kit.frameAt(x, z, r); kit.plane(g, [0.27, 0.165], at(0.1, y + 0.17, 0.2125), [0, r, 0], kit.mat(0xffffff, { map: ctTex, rough: 0.7 })).castShadow = false; } cart.done(); tape.done();
    tins(g, [0, 1, 2, 3].flatMap(i => Array.from({ length: 4 - i }, (_, k) => [3.33 + k * 0.17 + i * 0.085, 0.145 + i * 0.087, 5.02, k + i])), 1.4);
    grey.cyl(0.02, 0.02, 1.7, [-1.9, 0.85, 5.6]).cyl(0.2, 0.22, 0.03, [-1.9, 0.015, 5.6], undefined, 28); for (const a of [0, 2.1, 4.2]) grey.rod([-1.9, 1.62, 5.6], [-1.9 + Math.cos(a) * 0.16, 1.7, 5.6 + Math.sin(a) * 0.16], 0.012, 8); { const coat = new T.Mesh(new T.CylinderGeometry(0.07, 0.2, 0.78, 20, 6), M.seatB); coat.position.set(-1.78, 1.2, 5.62); coat.scale.z = 0.6; coat.castShadow = coat.receiveShadow = true; g.add(coat); const hat = new T.Mesh(new T.SphereGeometry(0.12, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.red); hat.position.set(-1.9, 1.7, 5.6); hat.castShadow = true; g.add(hat); }
    dark.cyl(0.14, 0.11, 0.32, [POD[0] - 1.42, 0.16, POD[1] + 0.5], undefined, 20); for (const [x, z, s] of [[-1.44, -0.52, 0.055], [-1.38, -0.47, 0.05], [-1.62, -0.28, 0.045]]) { const b = new T.Mesh(new T.IcosahedronGeometry(s, 1), M.paper); b.position.set(x, z === -0.28 ? 0.045 : 0.32, z); b.castShadow = true; g.add(b); }
    kit.prop.extinguisher(g, [-W / 2 + 0.03, 5.0], Math.PI / 2, lang); kit.prop.wallArt(g, [-W / 2 + 0.01, 1.72, -3.8], Math.PI / 2, 'popBurst', { w: 1.1, h: 1.1, seed: 10 });
    // ---- Upgraded 3D brass wall clock with live ticking second hand ----
    { const clk = new T.Group(); clk.position.set(-0.75, 2.32, -D / 2 + 0.045); g.add(clk);
      const bez = new T.Mesh(new T.TorusGeometry(0.185, 0.022, 12, 36), M.brass); bez.castShadow = true; clk.add(bez);
      const face = new T.Mesh(new T.CircleGeometry(0.178, 36), kit.mat(0xffffff, { map: kit.canvasTexture(256, 256, (c, w, h) => { c.fillStyle = '#fffdf6'; c.fillRect(0, 0, w, h); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.strokeStyle = i % 3 === 0 ? '#1f5f9e' : '#3a3a3c'; c.lineWidth = i % 3 === 0 ? 10 : 5; c.beginPath(); c.moveTo(w / 2 + Math.sin(a) * 86, h / 2 - Math.cos(a) * 86); c.lineTo(w / 2 + Math.sin(a) * 110, h / 2 - Math.cos(a) * 110); c.stroke(); } }), rough: 0.4 }));
      face.position.z = 0.008; clk.add(face);
      const hand = (len, wd, mat, z) => { const gr = new T.Group(); gr.position.z = z; const b = new T.Mesh(new T.BoxGeometry(wd, len, 0.008), mat); b.position.y = len / 2 - 0.015; gr.add(b); clk.add(gr); return gr; };
      clockHrHand = hand(0.095, 0.018, M.dark, 0.014); clockHrHand.rotation.z = -1.1;
      clockMinHand = hand(0.135, 0.012, M.dark, 0.02); clockMinHand.rotation.z = 0.65;
      clockSecHand = hand(0.145, 0.0055, M.red, 0.025);
      const hub = new T.Mesh(new T.SphereGeometry(0.014, 12, 8), M.brass); hub.position.z = 0.027; clk.add(hub);
    }
    kit.plane(g, [0.6, 0.86], [-W / 2 + 0.03, 1.62, 0.55], [0, Math.PI / 2, 0], kit.mat(0xffffff, { map: posterTex(), rough: 0.4 })).castShadow = false; kit.batch(g, M.walnut, { uv: 1 }).rbox([0.025, 0.93, 0.67], [-W / 2 + 0.012, 1.62, 0.55], undefined, 0.006).done();
    [oak, lam, grey, dark, seat, seatB, greenB.pot, greenB.leaf].forEach(b => b.done());

    // ---- a braided rug where the robot stops at each station (with dedicated non-color bump map) ----
    const SPOT = { brief: [1.72, -1.75], data: [-3.15, 0.35], method: [-1.0, -4.75], experiment: [-0.1, 2.2], results: [-0.95, -3.55] }, RUG = { brief: '#f0b90b', data: '#1f7fb8', method: '#16a05a', experiment: '#dc3b30', results: '#7a5ac2' }, rugs = {};
    for (const k in SPOT) { const m = new T.Mesh(new T.CircleGeometry(0.62, 48).rotateX(-Math.PI / 2), kit.mat(0xffffff, { map: tex.braided(RUG[k]), rough: 0.95, bump: 0.026, bumpMap: tex.braidedBump() })); m.position.set(SPOT[k][0], 0.014, SPOT[k][1]); m.receiveShadow = true; g.add(m); rugs[k] = m; }

    // ---- light: a warm afternoon sun over the open side, soft sky ----
    g.add(new T.HemisphereLight(0xf5faff, 0xd9cdbb, 1.3));
    const sun = new T.DirectionalLight(0xfff5e6, 2.75); sun.position.set(11, 14, 6.5); sun.target.position.set(0, 0, -0.5); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 4, far: 36 }); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.02; sun.shadow.radius = 5; g.add(sun, sun.target);
    kit.envAll(g, 0.45);

    function roundedTop(w, dd, h) {
      const s = new T.Shape(), r = dd / 2;
      s.moveTo(-w / 2 + r, -dd / 2); s.lineTo(w / 2 - r, -dd / 2); s.absarc(w / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2); s.lineTo(-w / 2 + r, dd / 2); s.absarc(-w / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5);
      const geo = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 16 });
      geo.rotateX(-Math.PI / 2);                                                                   // lie flat; top at y = h
      kit.worldUV(geo, 1);
      return geo;
    }
    function harbourTex() {
      return kit.canvasTexture(2048, 716, (c, w, h) => {
        const r = kit.rng(17);
        kit.paint.sky(c, w, h, r, { top: '#97c0e4', horizon: '#e9f1f4', to: 0.62, clouds: 9 });
        c.fillStyle = '#9fb2bb'; c.beginPath(); c.moveTo(0, h * 0.58); for (let x = 0; x <= w; x += 64) c.lineTo(x, h * 0.58 - 10 - r() * 26); c.lineTo(w, h * 0.62); c.lineTo(0, h * 0.62); c.fill(); // far shore
        kit.paint.treeLine(c, w, h, h * 0.625, r, { rows: 1, size: 0.5, step: 0.55 });   // trees along the far shore, hazy
        const sea = c.createLinearGradient(0, h * 0.6, 0, h); sea.addColorStop(0, '#6f97ad'); sea.addColorStop(1, '#3f6a80'); c.fillStyle = sea; c.fillRect(0, h * 0.6, w, h * 0.4);
        for (let i = 0; i < 160; i++) { c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(r() * w, h * 0.62 + r() * h * 0.38, 20 + r() * 50, 2); }
        // quay sheds and cranes
        for (const [x, bw, bh, col] of [[160, 360, 120, '#c9c3b8'], [600, 260, 90, '#a9b4ba'], [1300, 420, 130, '#d5d0c6'], [1780, 220, 100, '#b5b0a6']]) { c.fillStyle = col; c.fillRect(x, h * 0.62 - bh, bw, bh); c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(x, h * 0.62 - bh, bw, 10); }
        c.fillStyle = '#1f5f9e'; c.fillRect(1330, h * 0.62 - 104, 160, 30); c.fillStyle = '#fff'; c.font = '800 22px Raleway, system-ui'; c.fillText('RYBEX', 1370, h * 0.62 - 82);
        c.strokeStyle = '#c0392b'; c.lineWidth = 9;
        for (const x of [980, 1150]) { c.beginPath(); c.moveTo(x, h * 0.62); c.lineTo(x, h * 0.62 - 260); c.lineTo(x - 180, h * 0.62 - 230); c.moveTo(x, h * 0.62 - 240); c.lineTo(x + 60, h * 0.62 - 220); c.stroke(); }
        c.fillStyle = '#2b3a44'; c.fillRect(820, h * 0.66, 260, 34); c.fillStyle = '#e0e4e6'; c.fillRect(900, h * 0.66 - 26, 90, 26);  // a boat
      });
    }
    function posterTex() {
      return kit.canvasTexture(420, 600, (c, w, h) => {
        c.fillStyle = '#1f5f9e'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#ffd500'; c.beginPath(); c.ellipse(w / 2, 150, 150, 66, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#1c1917'; c.font = '800 66px Raleway, system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('RYBEX', w / 2, 154);
        c.fillStyle = '#fff'; c.font = '700 34px Raleway, system-ui'; c.fillText(tx('Mirszyce', 'Mirszyce'), w / 2, 270);
        c.strokeStyle = '#cfe0f0'; c.lineWidth = 6; c.beginPath(); c.moveTo(80, 420); c.quadraticCurveTo(210, 340, 330, 420); c.quadraticCurveTo(210, 500, 80, 420); c.stroke();
        c.beginPath(); c.moveTo(330, 420); c.lineTo(372, 386); c.lineTo(372, 454); c.closePath(); c.stroke();
        c.fillStyle = '#cfe0f0'; c.font = '600 26px Raleway, system-ui'; c.fillText(tx('jakość z każdej puszki', 'quality in every can'), w / 2, 550);
      });
    }

    // Collect dust mesh reference for tick()
    let dustMeshRef = null; g.traverse(o => { if (o.isInstancedMesh && o.userData.dustData) dustMeshRef = o; });
    const tmpObj = new T.Object3D();
    let tLife = 0;

    // Still furniture with the same look is drawn in one go; what moves, hides or belongs to a station stays apart.
    kit.settle(g, [mgr, cab, wb, kiosk, tv, res, ...Object.values(rugs), ...cups, ...cupSparkle.map(s => s.mesh), ...steamMotes.map(s => s.mesh), ...aquFish.map(f => f.group), ...kelpBlades.map(k => k.mesh), ...aquBubbles.map(b => b.mesh), ...coolerBubbles.map(b => b.mesh),
      clockSecHand, clockMinHand, clockHrHand, swayPlant, harbourBoat, gullGroup, kioskCursor, kioskBtnGlow, printerLed, dustMeshRef]);

    return {
      scene: g,
      bounds: { x0: -W / 2, z0: -D / 2, x1: W / 2, z1: D / 2 },
      lights: 'none', wallShade: true,
      // High-budget kids game sky backdrop: sunny sky blue with crisp puffy stylized clouds & warm sun glow
      backdrop: kit.canvasTexture(1024, 512, (c, w, h) => {
        const r = kit.rng(55);
        kit.paint.sky(c, w, h, r, { top: '#79c2e8', horizon: '#c8ebf7', to: 0.78, clouds: 7 });
        const low = c.createLinearGradient(0, h * 0.72, 0, h); low.addColorStop(0, 'rgba(200,235,247,0)'); low.addColorStop(1, '#eaf6ef'); c.fillStyle = low; c.fillRect(0, h * 0.72, w, h * 0.28);
        const sunG = c.createRadialGradient(w * 0.88, h * 0.14, 8, w * 0.88, h * 0.14, 210);
        sunG.addColorStop(0, 'rgba(255,250,210,0.52)'); sunG.addColorStop(0.5, 'rgba(255,245,190,0.14)'); sunG.addColorStop(1, 'rgba(255,245,190,0)');
        c.fillStyle = sunG; c.fillRect(w * 0.62, 0, w * 0.38, h * 0.52);
      }),
      exposure: 1.12,
      // The start (spawn, az, el, startZoom) keeps the arcade off the line to the manager's desk and the meeting screen:
      // every station can be seen and clicked at once, on screens from 1024 px up. tests/rooms.mjs look checks it.
      zoom: { az: -0.28, el: 0.2, fov: 24, home: [0.2, 0.3, 0.15], fit: [15.6, 14.3], orbit: 0.42, enclosed: true, minZoom: 0.82, startZoom: 0.9, inside: { fov: 62, h: 2.75, el: 0.14, y: 1.12 }, wall: H, tall: [[KX - 0.5, KZ - 0.45, KX + 0.5, KZ + 0.5, 2.15], [-W / 2, -2.3, -W / 2 + 0.5, -0.1, 2.3], [-4.2, -5.9, -3.35, -5.1, 1.95], [-2.15, 5.35, -1.55, 5.85, 1.9]] },
      spawn: { pos: [-1.2, 1.65, 3.0], yaw: 0 },
      colliders: [
        [POD[0] - 1.3, POD[1] - 1.3, POD[0] + 1.3, POD[1] + 1.3], [POD[0] - 1.6, POD[1] + 0.35, POD[0] - 1.28, POD[1] + 0.65], // desk pod with chairs, bin
        [-W / 2, -2.3, -W / 2 + 0.55, -0.1],                                    // procedures cabinet
        [2.1, -3.65, 4.2, -1.4], [1.65, -4.3, 3.2, -3.75], [3.75, -3.8, 4.25, -3.3], // manager's desk and chairs, credenza, plant
        [TVX - 1.3, -5.75, TVX + 1.3, -3.3], [TVX - 0.85, -D / 2, TVX + 0.85, -5.5], // meeting table with chairs, low cabinet
        [KX - 0.45, KZ - 0.4, KX + 0.5, KZ + 0.5],                              // terminal
        [-4.2, -5.9, -3.3, -5.0], [-W / 2, 1.2, -3.8, 1.7], [-W / 2, 1.95, -3.75, 2.95], [-W / 2, 4.4, -4.0, 5.65], // easel, plant, printer, cooler and plant
        [2.7, 4.3, 4.0, 5.2], [-2.1, 5.4, -1.6, 5.8],                           // pallet, coat stand
        [3.6, -0.35, 4.3, 1.25], [-0.42, 5.14, 1.12, 5.72],                     // aquarium sideboard, waiting bench
      ],
      stations: [
        { key: 'brief', label: { pl: 'Notatka kierownika', en: 'Manager’s memo' }, meshes: [mgr, rugs.brief], spot: SPOT.brief, anchor: [3.0, 0.76, -2.2], view: { pos: [3.0, 1.72, -1.72], target: [3.1, 0.76, -2.42], fov: 48 } },
        { key: 'data', label: { pl: 'Szafa z procedurami', en: 'Procedures cabinet' }, meshes: [cab, rugs.data], spot: SPOT.data, anchor: [-W / 2 + 0.45, 1.6, -1.2], view: { pos: [-2.1, 1.55, -1.1], target: [-4.2, 1.24, -1.2], fov: 48 } },
        { key: 'method', label: { pl: 'Tablica', en: 'Whiteboard' }, meshes: [wb, rugs.method], spot: SPOT.method, anchor: [WBX, 1.75, -D / 2 + 0.05], view: { pos: [WBX + 0.1, 1.62, -3.75], target: [WBX, 1.5, -D / 2], fov: 42 } },
        { key: 'experiment', label: { pl: 'Terminal wiedzy', en: 'Knowledge terminal' }, meshes: [kiosk, rugs.experiment], spot: SPOT.experiment, anchor: [KX, 1.75, KZ], view: { pos: [KX + 0.4, 1.72, KZ + 1.75], target: [KX, 1.5, KZ], fov: 48 } },
        { key: 'results', label: { pl: 'Ekran przy stole', en: 'Meeting screen' }, meshes: [tv, res, rugs.results], spot: SPOT.results, anchor: [TVX, 1.75, -D / 2 + 0.1], view: { pos: [TVX - 0.1, 2.05, -2.95], target: [TVX, 1.08, -5.0], fov: 50 } },
      ],
      onProgress(st) { const all = Object.values(st).every(s => s === 'done'); cups.forEach(c => { c.visible = all; }); },
      tick(dt, env) {
        if (env && env.reducedMotion) return;
        tLife += dt;
        // Coffee steam wisps rising gently above hot mugs
        steamMotes.forEach(s => {
          const cyc = (tLife * 0.45 + s.phase) % 1;
          s.mesh.position.set(s.baseX + Math.sin(tLife * 2.2 + s.phase) * 0.015, 0.1 + cyc * 0.18, s.baseZ + Math.cos(tLife * 1.8 + s.phase) * 0.012);
          s.mesh.scale.setScalar(0.55 + cyc * 1.0);
          s.mesh.material.opacity = Math.sin(cyc * Math.PI) * 0.24;
        });
        // Swimming colorful fish & swaying kelp & bubbles inside the Rybex Aquarium
        aquFish.forEach(f => {
          const x = Math.sin(tLife * f.sp * 1.9 + f.ph) * 0.48, dx = Math.cos(tLife * f.sp * 1.9 + f.ph);
          f.group.position.set(x, f.y0 + Math.sin(tLife * 1.6 + f.ph) * 0.025, f.z0 + Math.sin(tLife * 0.9 + f.ph) * 0.03);
          f.group.rotation.y = dx >= 0 ? 0 : Math.PI;
          f.group.rotation.z = Math.sin(tLife * 5 + f.ph) * 0.06;
        });
        kelpBlades.forEach(k => { k.mesh.rotation.z = Math.sin(tLife * 1.6 + k.ph) * 0.08; });
        aquBubbles.forEach(b => { const u = (tLife * b.sp + b.ph) % 1; b.mesh.position.y = b.y0 + u * (b.y1 - b.y0); });
        coolerBubbles.forEach(b => { const u = (tLife * b.sp + b.ph) % 1; b.mesh.position.y = b.y0 + u * (b.y1 - b.y0); });
        // Floating sunlit golden dust motes in the window beam
        if (dustMeshRef && (!env || !env.soft)) {
          for (let i = 0; i < dustData.length; i++) {
            const p = dustData[i];
            tmpObj.position.set(p.x + Math.sin(tLife * 0.45 * p.sp + p.ph) * 0.14, p.y + Math.sin(tLife * 0.6 * p.sp + p.ph) * 0.12, p.z + Math.cos(tLife * 0.35 * p.sp + p.ph) * 0.1);
            tmpObj.rotation.set(tLife * 0.7 + p.ph, tLife * 0.5 + p.ph, 0);
            tmpObj.scale.setScalar(p.sc * (0.65 + 0.35 * Math.sin(tLife * 2.2 + p.ph)));
            tmpObj.updateMatrix(); dustMeshRef.setMatrixAt(i, tmpObj.matrix);
          }
          dustMeshRef.instanceMatrix.needsUpdate = true;
        }
        // Live ticking wall clock
        if (clockSecHand) clockSecHand.rotation.z = -Math.floor(tLife * 1.0) * (Math.PI / 30);
        if (clockMinHand) clockMinHand.rotation.z = 0.65 - tLife * 0.015;
        // Harbour trawler bobbing & seagulls gliding outside window
        if (harbourBoat) { harbourBoat.position.y = WIN.y0 + 0.28 + Math.sin(tLife * 1.5) * 0.018; harbourBoat.rotation.x = Math.sin(tLife * 1.2) * 0.04; }
        if (gullGroup) { gullGroup.position.z = (WIN.z0 + WIN.z1) / 2 + Math.sin(tLife * 0.35) * 0.35; gullGroup.position.y = WIN.y1 - 0.28 + Math.sin(tLife * 1.1) * 0.04; }
        // Window plant gentle breeze sway
        if (swayPlant) swayPlant.rotation.z = Math.sin(tLife * 1.3) * 0.018;
        // Knowledge Terminal blinking cursor & pulsing search glow + printer LED
        if (kioskCursor) kioskCursor.visible = Math.sin(tLife * 6.5) > 0;
        if (kioskBtnGlow) kioskBtnGlow.material.opacity = 0.14 + 0.14 * (0.5 + 0.5 * Math.sin(tLife * 3.0));
        if (printerLed) printerLed.material.color.setHex(Math.sin(tLife * 4.0) > -0.3 ? 0x39e58c : 0x195e3a);
        // Gleaming sparkles over unlocked trophies
        cupSparkle.forEach(s => { if (s.parent.visible) { s.mesh.rotation.y = tLife * 2.4 + s.ph; s.mesh.position.y = 0.44 + Math.sin(tLife * 3.2 + s.ph) * 0.04; s.mesh.scale.setScalar(0.75 + 0.35 * Math.sin(tLife * 4.5 + s.ph)); } });
      },
      dispose() {},
    };
  });
})();
