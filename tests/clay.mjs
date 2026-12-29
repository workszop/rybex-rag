// The whole lab in a real browser, against the mock class server. node tests/clay.mjs lab|phone|firefox|file [outdir]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const mode = process.argv[2] || 'lab', out = process.argv[3] || '../scratch/clay', port = { lab: 8871, phone: 8872, firefox: 8873, file: 0 }[mode];
const pw = await import(process.env.PLAYWRIGHT || 'playwright'), lib = pw.default ?? pw;
fs.mkdirSync(out, { recursive: true });
let srv = null; if (port) { srv = spawn('node', [new URL('./mock-server.mjs', import.meta.url).pathname, String(port)], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((r) => srv.stdout.once('data', r)); }
const b = mode === 'firefox' ? await lib.firefox.launch() : await lib.chromium.launch({ channel: 'chrome', args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
let bad = 0; const errs = [], ok = (c, t, d = '') => { console.log(c ? 'ok  ' : 'FAIL', t, c ? '' : d); if (!c) bad++; };
try {
  const p = await b.newPage(mode === 'phone' ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
  const base = port ? `http://127.0.0.1:${port}/alternative_index.html?ai=${encodeURIComponent(`http://127.0.0.1:${port}/mock`)}` : new URL('../alternative_index.html', import.meta.url).href;
  await p.goto(base); await p.waitForFunction(() => document.documentElement.classList.contains('app-ready'));
  // The pages before the lab: the team has a name and has marked the useful folders.
  await p.evaluate(() => { const t = team(); t.name = 'Test'; t.onboardedAt = 'x'; t.site.newsRead = true; Object.assign(t, { goalAccuracy: 80, goalRefusal: 100, goalSavedAt: 'x', goal: 'g', dataOk: true, dataFolders: DATA_FOLDERS.filter((g) => g.kind === 'useful').map((g) => g.id) }); save(); location.hash = '#/lab/rag'; });
  const t0 = Date.now(), pl = () => p.evaluate(() => X.room.handle._debug.player()), shot = (n) => p.screenshot({ path: `${out}/${mode}-${n}.png` });
  await p.waitForFunction(() => X.room?.handle._debug.player()); console.log('room ready in', Date.now() - t0, 'ms'); await p.waitForTimeout(700); await shot('1-room');
  // Sends the robot from the guide's button and waits for the prompt.
  const travel = async (k, how) => {
    const a = await pl(); how ? await how() : await p.click('.room-guide-btn'); await p.waitForTimeout(700); const m = await pl(); if (k === 'data') await shot('walk');
    await p.waitForFunction((k) => document.querySelector('.room-root').dataset.roomArrived === k, k); const z = await pl(); await p.waitForTimeout(1300); await shot('at-' + k);
    ok(Math.hypot(m.x - a.x, m.z - a.z) > 0.2 && z.focus === k, `the robot walks to "${k}" by itself`, JSON.stringify([a, m, z]));
    await p.click('.room-arrive-open'); await p.waitForFunction((k) => document.querySelector('.room-root').dataset.roomStation === k, k);
  };
  const home = async () => { await p.click('[data-room-home]'); await p.waitForTimeout(1200); }, done = (k) => p.waitForFunction((k) => document.querySelector(`.room-btn[data-station=${k}]`).classList.contains('is-done'), k).then(() => ok(true, `"${k}" is finished`));
  // A locked station answers a click: on the bar and on the furniture itself.
  const told = (n) => p.$eval('.room-locked', (e, n) => !e.hidden && e.textContent.includes(n) && /zamknięte/.test(e.textContent), n);
  await p.click('.room-btn[data-station=data]', { force: true }); ok(await told('2. '), 'a locked station on the bar says it is locked'); await p.waitForTimeout(350); await shot('locked');
  const box = await p.$eval('.room-locked', (e) => { const r = e.getBoundingClientRect(), b = document.querySelector('.room-toolbar').getBoundingClientRect(); return [r.left, innerWidth - r.right, r.top - b.bottom]; }); ok(box.every((v) => v >= 0), 'the message fits under the bar', String(box));
  await p.click('.room-locked-x'); ok(await p.$eval('.room-locked', (e) => e.hidden), 'the message closes');
  if (mode === 'lab') {
    const cv = await p.locator('#roomHost canvas').boundingBox(); let hit = null;
    for (let y = 0.25; y < 0.8 && !hit; y += 0.06) for (let x = 0.05; x < 0.95 && !hit; x += 0.04) {
      const at = [cv.x + cv.width * x, cv.y + cv.height * y]; await p.mouse.move(...at);
      const t = await p.$eval('.clay-tag', (e) => (e.hidden ? '' : e.textContent));
      if (/zamknięte/.test(t) && await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', at)) hit = t;
    }
    ok(!!hit, 'locked furniture is labelled as locked');
    const a = await pl(); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(400); const z = await pl();
    ok(await told(hit.split(' \u2013')[0]) && Math.hypot(a.x - z.x, a.z - z.z) < 0.05, `a click on it says so and the robot stays (${hit})`); await shot('locked-furniture');
    await p.click('.room-locked .room-arrive-open'); await p.waitForFunction(() => document.querySelector('.room-root').dataset.roomArrived === 'brief'); ok(await p.$eval('.room-locked', (e) => e.hidden), 'its button leads to station 1');
    await p.click('.room-arrive-back'); await p.keyboard.down('KeyS'); await p.waitForTimeout(900); await p.keyboard.up('KeyS');
  }
  await travel('brief'); await shot('panel-brief');
  if (mode === 'lab') {
    ok(await p.evaluate(() => getComputedStyle(document.querySelector('.room-panel')).fontFamily) .then((f) => !/clay/i.test(f)), 'the panel is the app\'s own');
    await p.fill('#aiCode', 'test-code'); await p.click('#aiConnect'); await done('brief'); await home(); await shot('2-after-brief');
    await travel('data');
    await p.evaluate(() => { const L = lab().rag, cur = DOCS.filter((d) => /^(PROCES|FAQ)-/.test(d.id)).map((d) => d.id); L.read = [...cur]; L.docs = []; save(); render(); });
    for (const c of await p.$$('#ragDocs [data-doc-id]:not([disabled])')) await c.check(); await done('data'); await shot('panel-data'); await home();
    await travel('method'); await p.click('#ragBuildBtn'); await done('method'); await shot('panel-method'); await home();
    await travel('experiment');
    for (let i = 1; i <= 3; i++) {
      if (i > 1) { await p.evaluate((k) => { const s = document.querySelector('#rk'); s.value = k; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); }, String(i + 2)); }
      await p.click('#ragRun'); await p.waitForFunction(() => !document.querySelector('#sv').disabled && lab().rag.mrun && !RAGB.busy && !AIS.run); if (i === 1) await shot('panel-experiment'); await p.fill('#expNote', 'Wniosek z próby'); await p.click('#sv');
      await p.waitForFunction((i) => team().log.length >= i, i); ok(true, `try ${i} saved`);
      if (i < 3) await p.click('[data-room-onward]');
    }
    await done('experiment'); await home(); await travel('results'); await p.click('[data-pick]'); await done('results'); await shot('panel-results'); await home(); await p.waitForTimeout(900); await shot('3-all-done');
    // The language switch mounts the room again on the same stage.
    await p.click('#langSeg [data-l=en]'); await p.waitForFunction(() => S.lang === 'en' && X.room?.lang === 'en' && X.room.handle._debug.player()); await p.waitForTimeout(500); await shot('4-en'); ok(/Go to|Architecture|Next/.test(await p.$eval('.room-guide', (e) => e.innerText)), 'the room comes back in English');
    // Hands on: keys, a drag, a click on furniture.
    const a = await pl(); await p.keyboard.down('KeyS'); await p.waitForTimeout(700); await p.keyboard.up('KeyS'); const c = await pl(); ok(Math.hypot(a.x - c.x, a.z - c.z) > 0.3, 'keys walk'); await shot('5-back');
    const cams = await p.evaluate(async () => { const s = X.room.handle._debug, bad = []; for (let i = 0; i < 40; i++) { const [x, y, z] = s.cameraPos(); if (Math.abs(x) > 4.4 || Math.abs(z) > 5.9 || y > 2.8) bad.push([x, y, z]); await new Promise((r) => setTimeout(r, 50)); } return bad.length; }); ok(!cams, 'the camera is inside the room');
    await p.click('[data-room-2d]'); await p.waitForSelector('.room-root.is-flat'); ok(!(await p.$('#roomHost canvas')), '2D view works'); await p.click('[data-room-2d]'); await p.waitForFunction(() => X.room?.handle._debug.player()); ok(true, 'and back to the room');
    const r = await p.evaluate(() => new Promise((done) => { const s = X.room.handle._debug.stage(), a = s.clock.frame, t = performance.now(); setTimeout(() => done({ fps: +((s.clock.frame - a) / (performance.now() - t) * 1000).toFixed(1), quality: s.quality(), px: s.renderer.domElement.width }), 3000); })); console.log(JSON.stringify(r));
  }
  const real = errs.filter((e) => !/openrouter|fonts\.g|net::ERR|CORS/i.test(e)); ok(!real.length, 'no errors', real.join(' | '));
} catch (e) { await b.contexts()[0]?.pages()[0]?.screenshot({ path: `${out}/${mode}-fail.png` }); ok(false, 'stopped', e.message.slice(0, 400) + ' ' + errs.join(' | ')); } finally { await b.close(); srv?.kill(); }
process.exit(bad ? 1 : 0);
