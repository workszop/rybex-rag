// Pictures of the 3D room for the two workshop decks (assets/workszop/ and assets/workszop-alt/). Needs Chrome, a GPU and Python with Pillow.
// Usage (from the repo root): node tools/room-shots.mjs
// Prints where the highlighted button sits in each picture, in percent: the numbers for the .spot frame on its slide.
import { chromium } from '../tests/node_modules/playwright/index.mjs';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 8874, BASE = `http://127.0.0.1:${PORT}`, W = 1200, H = 675;
const DECKS = [['rybex-ai-workshop.html', 'workszop', 'room-3d'], ['alternative_index.html', 'workszop-alt', 'room']];
const srv = spawn('node', [path.join(ROOT, 'tests', 'mock-server.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'room-shots-'));
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
try {
  for (const [page, dir, name] of DECKS) {
    const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5 });
    await p.goto(`${BASE}/${page}?ai=${encodeURIComponent(BASE + '/mock')}`); await p.waitForFunction(() => document.documentElement.classList.contains('app-ready'));
    // A team that comes to the lab for the first time, with the earlier steps done.
    await p.evaluate(() => { const t = team(); t.name = 'Zespół Szprot'; t.onboardedAt = 'x'; t.site.newsRead = true; Object.assign(t, { goalAccuracy: 80, goalRefusal: 100, goalSavedAt: 'x', goal: 'Co najmniej 80% poprawnych odpowiedzi.', dataOk: true, dataFolders: DATA_FOLDERS.filter((g) => g.kind === 'useful').map((g) => g.id) }); t.badges = earnedBadges(t); save(); location.hash = '#/lab/rag'; });
    await p.waitForFunction(() => X.room?.handle._debug.player()); await p.waitForTimeout(2500);
    const shot = async (file, sel) => {
      await p.evaluate(() => hideToast()); await p.mouse.move(W - 5, H / 2);
      const png = path.join(tmp, file + '.png'), r = await p.locator(sel).boundingBox(), pc = (v, of) => +(v / of * 100).toFixed(1);
      await p.screenshot({ path: png }); execFileSync('python3', ['-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2], quality=88, method=6)', png, path.join(ROOT, 'assets', dir, file + '.webp')]);
      console.log(`${dir}/${file}.webp`, sel, `left:${pc(r.x, W)}% top:${pc(r.y, H)}% width:${pc(r.width, W)}% height:${pc(r.height, H)}%`);
    };
    await shot(name, '.room-guide');
    await p.click('.room-guide-btn'); await p.waitForFunction(() => document.querySelector('.room-root').dataset.roomArrived === 'brief'); await p.waitForTimeout(2500);
    await shot('st-arrive', '.room-arrive .room-arrive-open'); await p.close();
  }
} finally { await b.close(); srv.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
