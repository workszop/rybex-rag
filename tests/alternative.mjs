// The guided workshop page (index.html): goals, Data check, lifecycle hints, lab wording, final test, report, PL/EN.
// Starts the mock server itself. Usage: cd tests && node alternative.mjs   (ALT_PORT=<port> when 8842 is taken; SHOTS=<dir> also saves screenshots)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..');
const PORT = +process.env.ALT_PORT || 8842, BASE = `http://127.0.0.1:${PORT}`, SHOTS = process.env.SHOTS || '';
const url = (hash = '#/home', page = 'index.html', q = '') => `${BASE}/${page}?ai=${encodeURIComponent(BASE + '/mock')}&i18n=all${q}${hash}`;
let pass = 0, fail = 0;
const ok = (id, cond, detail = '') => { if (cond) { pass++; console.log('  PASS', id); } else { fail++; console.log('  FAIL', id, detail); } };

// ─── Static: the page shell ───
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const assets = h => [...h.matchAll(/(?:href|src)="((?:css|js|rooms|vendor|i18n)\/[^"?]+)(?:\?v=(\w+))?"/g)].map(m => [m[1], m[2]]);
console.log('shell');
ok('every local asset exists and carries one version, the same as ASSET_V', assets(html).every(([f, v]) => fs.existsSync(path.join(ROOT, f)) && v === html.match(/ASSET_V='(\w+)'/)[1]), JSON.stringify(assets(html).filter(([, v]) => !v)));
{ const all = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f), here = assets(html).map(([f]) => f); ok('loads every app script', all.every(f => here.includes(f)), all.filter(f => !here.includes(f)).join()); }
ok('asset-version.sh stamps the page', /PAGES=\(index\.html\)/.test(fs.readFileSync(path.join(ROOT, 'tools/asset-version.sh'), 'utf8')));
ok('no inline styles besides the boot gate', (html.match(/<style>/g) || []).length === 2);

const srv = spawn('node', [path.join(HERE, 'mock-server.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.once('data', r));
const browser = await chromium.launch().catch(e => { srv.kill(); throw e; });
const errs = [];
{ // The app lives at the bare address; its former address forwards there with the query and the hash.
  const ctx = await browser.newContext(), p = await ctx.newPage(), ready = () => p.waitForFunction(() => document.documentElement.classList.contains('app-ready'));
  await p.goto(`${BASE}/index.html`).then(ready); ok('address: index.html is the app', new URL(p.url()).pathname === '/index.html', p.url());
  await p.route(u => u.pathname === '/', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html })); // the mock server has no directory index
  await p.goto(`${BASE}/alternative_index.html?i18n=all#/data`); await p.waitForURL(u => !u.pathname.includes('alternative')); await ready();
  ok('address: the former page forwards to the root, query and hash kept', p.url().startsWith(`${BASE}/?i18n=all`) && p.url().includes('#/data'), p.url());
  for (const old of ['old_index.html', 'rybex-ai-workshop.html']) { await p.goto(`${BASE}/${old}#/data`); await p.waitForURL(u => !u.pathname.includes(old)); await ready(); ok(`address: ${old} leads to the guided workshop`, new URL(p.url()).pathname === '/' && p.url().endsWith('#/data') && await p.evaluate(() => window.simpleWorkshop === true), p.url()); }
  ok('nothing in the app links to the full workshop', !(await p.$('a[href*="rybex-ai-workshop"]')) && !html.includes('rybex-ai-workshop')); await ctx.close();
}
async function open(hash, { page, q, seed } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }), p = await ctx.newPage();
  p.on('pageerror', e => errs.push(`${hash}: ${e.message}`));
  await p.goto(url('#/home', page, q)); await p.waitForFunction(() => document.documentElement.classList.contains('app-ready'));
  // A team past onboarding, plus what the section needs.
  await p.evaluate(s => { const t = team(); t.name = 'Test'; t.onboardedAt = 'x'; t.site.newsRead = true; if (s) Object.assign(t, s); save(); }, seed || null);
  await go(p, hash); return p;
}
const go = async (p, hash) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForFunction(h => location.hash === h && S.view === h.split('/')[1], hash); await p.evaluate(() => render()); };
const goals = p => p.evaluate(() => { const t = team(); return { a: t.goalAccuracy, r: t.goalRefusal, at: t.goalSavedAt, goal: t.goal, ready: simpleGoalReady(t) }; });
const txt = (p, s) => p.$eval(s, e => e.innerText.trim());
const lang = async (p, l) => { await p.click(`#langSeg [data-l=${l}]`); await p.waitForFunction(x => S.lang === x, l); };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); };

const sections = {
  async slow() {
    // This browser draws WebGL on the processor, as a computer without a graphics chip does.
    const p = await open('#/home'); await p.evaluate(() => { location.hash = '#/lab/rag'; }); await p.waitForSelector('.room-root.is-flat');
    ok('slow: no graphics chip opens the 2D view with a note', await p.evaluate(() => glSlow() && /karty graficznej/.test(document.querySelector('.room-note')?.textContent || '') && !document.querySelector('#roomHost canvas')));
    ok('slow: the note is on the screen', await p.waitForTimeout(500).then(() => p.$eval('.room-note', e => { const r = e.getBoundingClientRect(), b = document.querySelector('.room-toolbar').getBoundingClientRect(); return r.top >= b.bottom && r.bottom < innerHeight; })));
    ok('slow: the heavy room is not even downloaded', await p.evaluate(() => !window.ClayRoom && S.rooms !== false));
    await p.click('#langSeg [data-l=en]'); await p.waitForFunction(() => S.lang === 'en' && /graphics chip/.test(document.querySelector('.room-note')?.textContent || '')); ok('slow: the note is in English too', true);
    await p.evaluate(() => { roomSrc('rooms/clay-room.js').then(() => { window.ClayRoom.mount = () => { window.__entered = true; const no = () => 0; return { zoom: true, glideTo: no, glideHome: no, setStates: no, setData: no, dispose: no, debug: {} }; /* a stand-in: nothing is drawn */ }; document.querySelector('[data-room-2d]').click(); }); });
    await p.waitForFunction(() => window.__entered); ok('slow: the 3D button still enters the room, without the note', await p.evaluate(() => !document.querySelector('.room-root.is-flat') && !document.querySelector('.room-note')), await p.evaluate(() => document.querySelector('#roomHost').innerHTML.slice(0, 200)));
    await p.reload(); await p.waitForSelector('.room-root.is-flat'); ok('slow: after a reload the 2D view is back', true); await p.context().close();
  },
  async goals() {
    const p = await open('#/brief');
    for (const bad of ['80.5', '1e2', '101', '-1']) {
      await p.fill('#goalAccuracy', bad); await p.fill('#goalRefusal', '100'); await p.click('#simpleGoalSave');
      ok(`goals: ${bad} is refused with a message`, !(await goals(p)).ready && (await txt(p, '#goalAccuracyMsg')).length > 0 && await p.$eval('#goalAccuracy', e => e.getAttribute('aria-invalid')) === 'true');
    }
    await p.fill('#goalAccuracy', '80'); await p.click('#simpleGoalSave');
    const g = await goals(p); ok('goals: valid whole numbers are saved', g.ready && g.a === 80 && g.r === 100 && /80%/.test(g.goal), JSON.stringify(g));
    await p.fill('#goalAccuracy', '7');
    ok('goals: typing keeps the saved goal and says the change is not saved', JSON.stringify(await goals(p)) === JSON.stringify(g) && /nie są zapisane/.test(await txt(p, '#simpleGoalStatus')) && await p.$eval('#simpleGoalCard', e => e.dataset.goalDirty) === 'true');
    await p.fill('#goalAccuracy', '7.5'); await lang(p, 'en');
    ok('goals: a language switch keeps the draft', await p.inputValue('#goalAccuracy') === '7.5' && /Unsaved/.test(await txt(p, '#simpleGoalStatus')));
    await shot(p, 'goal-dirty-en');
    await p.fill('#goalAccuracy', '80');
    ok('goals: typing the saved number back clears the warning', /Goals saved/.test(await txt(p, '#simpleGoalStatus')));
    await lang(p, 'pl');
    await p.fill('#goalAccuracy', '100'); ok('goals: no tip while typing', !(await txt(p, '#goalAccuracyTip')));
    await p.press('#goalAccuracy', 'Tab'); ok('goals: 100% accuracy gets a tip', /80–90%/.test(await txt(p, '#goalAccuracyTip')));
    await p.fill('#goalRefusal', '60'); await p.press('#goalRefusal', 'Tab'); ok('goals: a refusal goal under 80% gets a tip', /zgadywać/.test(await txt(p, '#goalRefusalTip')));
    await shot(p, 'goal-tips');
    await p.click('#simpleGoalSave'); ok('goals: tips do not block saving', (await goals(p)).a === 100 && (await goals(p)).r === 60);
    await p.fill('#goalRefusal', '80'); ok('goals: the tip goes away once it no longer applies', !(await txt(p, '#goalRefusalTip')));
    await p.context().close();
  },
  async example() {
    const p = await open('#/home', { seed: { goalAccuracy: 70, goalRefusal: 90, goalSavedAt: 'x', goal: 'g' } });
    await p.evaluate(() => { X.goalDraft = { team: S.team, a: '5', r: '5' }; enterExample(); }); await go(p, '#/brief');
    ok('example: the goal fields and the button are disabled', await p.$$eval('#goalAccuracy,#goalRefusal,#simpleGoalSave', e => e.length === 3 && e.every(x => x.disabled)));
    ok('example: shows its own goals, not the draft', await p.inputValue('#goalAccuracy') === '80');
    await p.evaluate(() => { const a = document.querySelector('#goalAccuracy'), b = document.querySelector('#simpleGoalSave'); a.disabled = b.disabled = false; a.value = '1'; a.dispatchEvent(new Event('input')); b.click(); });
    ok('example: nothing is bound even when a control is re-enabled', (await goals(p)).a === 80 && await p.evaluate(() => S.teams[S.team].goalAccuracy) === 70);
    await p.context().close();
  },
  async data() {
    const p = await open('#/data', { seed: { goalAccuracy: 80, goalRefusal: 100, goalSavedAt: 'x', goal: 'g' } });
    await p.evaluate(() => { const t = team(), r = QUIZZES().life; t.quizzes.life = { answers: Object.fromEntries(r.map(x => [x.id, x.answer])) }; r.forEach((_, i) => { t.disc['life' + i] = 'Wniosek zespołu'; }); save(); render(); });
    const next = () => txt(p, '#pathNext'), focus = () => p.evaluate(() => document.activeElement.dataset.folder || document.activeElement.id);
    ok('data: the bar first asks for folders', /Wybierzcie foldery/.test(await next()), await next());
    await p.click('.tree [data-folder]'); ok('data: then for the check', /Sprawdźcie wybór/.test(await next()), await next());
    await p.click('#pathNext');
    ok('data: a failed check shows feedback and asks for a change', /Poprawcie wybór/.test(await next()) && (await txt(p, '#dataFb')).length > 20, await next());
    await p.evaluate(() => { const c = $('#dataCheck').onclick; window.checks = 0; $('#dataCheck').onclick = e => { window.checks++; c(e); }; });
    await p.click('#pathNext');
    ok('data: the bar leads to the folders instead of repeating the check', await p.evaluate(() => window.checks) === 0 && await p.evaluate(() => document.activeElement.matches('.tree [data-folder]')), await focus());
    await shot(p, 'data-failed');
    await p.click('.tree button.in-folder'); ok('data: feedback stays when a file is opened', (await txt(p, '#dataFb')).length > 20);
    await p.click('.tree [data-folder]:not(:checked)'); ok('data: a changed selection can be checked again', /Sprawdźcie wybór/.test(await next()) && !(await txt(p, '#dataFb')));
    await p.evaluate(() => { const t = team(); t.dataFolders = [...new Set(DOCS.filter(d => !/^(ARCH|OLD|PROJ|EMPTY|BROKEN)-/.test(d.id)).map(d => DOC_FOLDER[d.id]))]; save(); render(); });
    await p.click('#pathNext'); ok('data: the right folders finish the step', await p.evaluate(() => team().dataOk) && /Dalej/.test(await next()), await next());
    await p.context().close();
  },
  async life() {
    const p = await open('#/demos/life'), seen = { hints: [], prompts: [] };
    for (const l of ['pl', 'en']) {
      await lang(p, l);
      for (let i = 0; i < 6; i++) {
        await p.click(`#lifeSteps [data-i="${i}"]`); seen.prompts.push(await txt(p, 'label[for=lifeDisc]'));
        const right = await p.evaluate(i => QUIZZES().life[i].answer, i), explain = await p.evaluate(i => QUIZZES().life[i].explain, i);
        for (const o of [0, 1, 2].filter(x => x !== right)) { await p.click(`#lifeQ [data-lo="${o}"]`); const h = await txt(p, '.qz-fb'); seen.hints.push(h); if (h.includes(explain)) seen.leak = h; }
        if (i === 1 && l === 'pl') await shot(p, 'life-hint');
      }
    }
    ok('life: every wrong option has its own reason (24 in two languages)', new Set(seen.hints).size === 24, String(new Set(seen.hints).size));
    ok('life: a wrong answer does not print the explanation of the right one', !seen.leak, seen.leak);
    ok('life: six different team questions per language', new Set(seen.prompts).size === 12);
    ok('life: the report carries the questions the team saw', await p.evaluate(() => lifeDiscRows(team()).every((r, i) => r[1] === LIFE_DISC()[i])) && seen.prompts.includes(await p.evaluate(() => lifeDiscRows(team())[1][1])));
    // The hint sits on the option it talks about (lifeRot moves the options).
    ok('life: hints follow their option', await p.evaluate(() => { S.lang = 'en'; const q = QUIZZES().life; return /old instruction/.test(q[1].simpleWrong[q[1].options.findIndex(o => /^Keep it/.test(o))]) && /nice chat/.test(q[3].simpleWrong[q[3].options.findIndex(o => /looks good/.test(o))]); }));
    await p.context().close();
  },
  async lab() {
    const p = await open('#/home', { seed: { goalAccuracy: 80, goalRefusal: 100, goalSavedAt: 'x', goal: 'g' } });
    await p.evaluate(() => { S.rooms = false; const t = team(), ids = DOCS.filter(d => /^PROCES-/.test(d.id)).map(d => d.id); t.dataFolders = [...new Set(DOCS.map(d => DOC_FOLDER[d.id]))]; t.dataOk = true; t.lab.rag.docs = ids; t.lab.rag.read = DOCS.map(d => d.id); save(); });
    await go(p, '#/lab/rag'); await p.waitForSelector('#ragChunkSet', { state: 'attached' });
    ok('lab: the split sliders are folded in the first try', await p.$eval('#ragChunkSet', e => !e.open));
    ok('lab: the hint matches the first try', /pierwszej próbie/.test(await p.$eval('#ragChunkHint', e => e.textContent)));
    const run = n => p.evaluate(n => { const t = team(), L = t.lab.rag; t.log.push({ id: 'r' + n, ts: new Date().toISOString(), track: 'rag', cfg: { mode: 'llm', docs: L.docs, size: 40, overlap: 5 * n, k: 3 + n, min: .3, ins: null, lang: S.lang, model: AI_MODELS.deepseek.id }, res: { ok: 15 + n, n: 26, ref: 5, nOos: 6, hit: 20, prec: .8, primary: { m: 'x', v: .6, hi: true } }, note: 'Wniosek po próbie', testViews: 0 }); save(); renderHeroProg('rag'); renderProg(); }, n);
    await run(1); ok('lab: they open once the first try is saved', await p.$eval('#ragChunkSet', e => e.open));
    await p.$eval('#ragChunkSet', e => { e.open = false; }); await run(2); ok('lab: a set the team folded stays folded', await p.$eval('#ragChunkSet', e => !e.open));
    await run(3);
    // All text of the lab, folded parts and tooltips included, in both languages, page and room panels.
    const words = { pl: /eksperyment|zakładk|próg podobie|progu podobie|stacj/i, en: /experiment|overlap|similarity threshold|\btrials?\b/i };
    const scan = (re) => p.evaluate(([src]) => { const re = new RegExp(src, 'i'), out = [], roots = [document.querySelector('#main'), document.querySelector('#roomHost'), document.querySelector('#pathBar'), document.querySelector('#teamBar')].filter(Boolean);
      for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const s = w.currentNode.textContent.trim(); if (re.test(s) && !w.currentNode.parentElement.closest('script,style,.rag-dv-doc')) out.push(s.slice(0, 90)); } r.querySelectorAll('[title],[aria-label]').forEach(e => ['title', 'aria-label'].forEach(a => { const s = e.getAttribute(a) || ''; if (re.test(s)) out.push(a + '=' + s.slice(0, 90)); })); }
      return [...new Set(out)]; }, [re.source]);
    for (const l of ['pl', 'en']) {
      await lang(p, l);
      for (const [view, hash] of [['lab', '#/lab/rag'], ['go-live', '#/golive'], ['report', '#/deliver'], ['architecture', '#/arch']]) {
        await go(p, hash); if (view === 'lab') { await p.waitForSelector('#roomHost #ragExpSplit', { state: 'attached', timeout: 15000 }); ok(`words: ${l} the scan sees the lab panels`, await p.evaluate(l => document.querySelector('#roomHost').textContent.includes(l === 'pl' ? 'Próba 1' : 'Try 1'), l)); for (const i of [0, 3]) { await p.evaluate(i => { X.ragExp = i; ragExpRender(); }, i); const f = await scan(words[l]); ok(`words: ${l} lab, ${i ? 'open' : 'saved'} try has no full-workshop terms`, !f.length, f.join(' | ')); } } else { const f = (await scan(words[l])).filter(s => !/Jakie eksperymenty|Przeprowadzone eksperymenty|What experiments|Which experiments|Experiments (run|carried)/i.test(s)); ok(`words: ${l} ${view} has no full-workshop terms`, !f.length, f.join(' | ')); }
      }
    }
    ok('words: the architecture page leads to the chat', /Next: Try the chat/.test(await txt(p, '#archNext')));
    await p.context().close();
  },
  async walk() {
    // The lab as a team uses it: class code, folded sliders, build, run, save.
    const p = await open('#/home', { seed: { goalAccuracy: 80, goalRefusal: 100, goalSavedAt: 'x', goal: 'g' } });
    await p.evaluate(() => { S.rooms = false; const t = team(); t.dataFolders = [...new Set(DOCS.map(d => DOC_FOLDER[d.id]))]; t.dataOk = true; t.lab.rag.docs = DOCS.filter(d => /^PROCES-/.test(d.id)).map(d => d.id); t.lab.rag.read = DOCS.map(d => d.id); save(); });
    await go(p, '#/lab/rag'); await p.waitForSelector('.room-root', { timeout: 15000 });
    const station = s => p.evaluate(s => X.room.handle.open(s), s);
    await station('brief'); await p.fill('#aiCode', 'test-code'); await p.click('#aiConnect'); await p.waitForFunction(() => AIS.state === 'ready');
    await station('method'); ok('walk: sliders are hidden in try 1, the build button is not', !(await p.isVisible('#rcs')) && await p.isVisible('#ragBuildBtn')); await shot(p, 'lab-method-try1');
    await p.click('#ragBuildBtn'); await p.waitForFunction(() => document.querySelector('#ragBase').dataset.built === 'true' && !RAGB.busy, null, { timeout: 20000 });
    await station('experiment'); await p.click('#ragRun'); await p.waitForFunction(() => { const m = team().lab.rag.mrun; return m && m.set === 'dev'; }, null, { timeout: 40000 });
    await p.waitForFunction(() => !AIS.run); await shot(p, 'lab-try1'); await p.click('#sv'); await p.waitForFunction(() => ragLabRuns(team()).length === 1);
    await station('method'); ok('walk: after the first saved try the sliders are in view', await p.isVisible('#rcs')); await shot(p, 'lab-method-try2');
    await p.context().close();
  },
  async report() {
    const old = { goal: 'Asystent odpowiada na 80% pytań', goalAccuracy: null, goalRefusal: null, goalSavedAt: '' };
    const p = await open('#/brief');
    // A team file from the full workshop: a goal in words, no percentages.
    const file = path.join(os.tmpdir(), `alt-team-${process.pid}.json`); fs.writeFileSync(file, JSON.stringify({ app: 'rybex-ai-workshop', version: 3, team: 2, data: { name: 'Import', track: 'rag', onboardedAt: 'x', site: { newsRead: true }, goal: old.goal } }));
    await p.setInputFiles('#teamFile', file); await p.click('#toast button'); fs.unlinkSync(file); await p.waitForFunction(() => team().name === 'Import');
    ok('import: the message names the missing goals', /dwóch celów/.test(await txt(p, '#toast')), await txt(p, '#toast'));
    ok('import: the goal card shows the old goal and asks for two numbers', (await txt(p, '#simpleGoalImported')).includes(old.goal)); await shot(p, 'goal-imported');
    const agree = () => p.evaluate(() => ({ path: pathState(team()).steps.find(s => s.id === 'task').done, gap: reportGaps(team()).some(g => g[1] === 'brief') }));
    let a = await agree(); ok('import: the path and the report agree that the goal is missing', !a.path && a.gap, JSON.stringify(a));
    await p.fill('#goalAccuracy', '80'); await p.fill('#goalRefusal', '100'); await p.click('#simpleGoalSave'); a = await agree();
    ok('import: saving two goals closes both and the notice', a.path && !a.gap && !(await p.$('#simpleGoalImported')), JSON.stringify(a));
    const q = await p.evaluate(() => { const r = DP_WHY(), out = {}; for (const l of ['pl', 'en']) { S.lang = l; out[l] = dpResHTML([{ q: RQ_TEST[0].q[0], a: 'x', why: 'ok' }], { ok: 9, n: 10, ref: 2, nOos: 2, hit: 9 }, null); } S.lang = 'pl'; return out; });
    ok('final test: asks about both goals in PL and EN', /spełnia oba cele/.test(q.pl) && /meet both goals/.test(q.en) && !/kryterium i może/.test(q.pl));
    ok('path: a step key without a demo tab falls back to the step label', await p.evaluate(() => simpleNext({ id: 'demos', label: 'Etykieta', go: ['demos', 'nope'] }, { steps: [{ id: 'demos' }], cur: 'demos' })) === 'Dalej: Etykieta');
    // The helper names the station as the lab does, and the goal cards inside the blue box stay readable.
    const st = await p.evaluate(() => { const o = {}; for (const l of ['pl', 'en']) { S.lang = l; o[l] = helpCodeStation(); } S.lang = 'pl'; return o; });
    ok('helper: names the code station as the lab does', st.pl === 'na stanowisku 1 „Notatka i kod”' && st.en === 'station 1 “Note and code”', JSON.stringify(st));
    const col = await p.evaluate(() => { const d = document.createElement('div'); d.id = 'goalComparison'; d.className = 'callout tone-blue'; d.innerHTML = '<div class="card"><b>x</b></div>'; document.querySelector('#main').append(d); const c = getComputedStyle(d.firstChild), o = [getComputedStyle(d).color, c.color, c.backgroundColor]; d.remove(); return o; });
    ok('final test: goal cards do not print white on white', col[1] !== col[2] && col[1] !== col[0], col.join(' | '));
    await p.context().close();
  },
  async tasks() {
    const p = await open('#/home');
    const d = await p.evaluate(() => ['pl', 'en'].flatMap(l => { S.lang = l; const plain = Object.fromEntries(TK.map(k => [k, PAGE_TASKS(k)])); window.simpleWorkshop = false; const f = Object.fromEntries(TK.map(k => [k, PAGE_TASKS(k)])); window.simpleWorkshop = true; return TK.flatMap(k => plain[k].map((x, i) => f[k][i] && x[1] === f[k][i][1] ? `${l} ${k}.${i}` : null)); }).filter(Boolean), await p.evaluate(() => { window.TK = ['brief', 'data', 'demos.life', 'demos.split', 'demos.metr', 'demos.tok', 'demos.rag', 'demos.risk', 'arch']; }));
    ok('tasks: every task box uses the plain wording', !d.length, d.join()); await p.context().close();
  }
};
const want = process.argv.slice(2);
// Every section has its own browser context (own localStorage), so they run side by side; the output is grouped by the section's prefix.
try { await Promise.all(Object.entries(sections).filter(([k]) => !want.length || want.includes(k)).map(([k, f]) => f().catch(e => ok(`${k}: ran to the end`, false, e.message.split('\n')[0])))); ok('no page errors', !errs.length, errs.join(' | ')); }
finally { await browser.close(); srv.kill(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
