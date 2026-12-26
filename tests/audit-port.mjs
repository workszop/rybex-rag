// Regression tests for the audit fixes ported from workszop/rybex 645c314: scoring, folder rules on a restored run, the go-live
// question count, the helper's Stop button and per-team chat, the report gaps, and one team walking lab -> go-live -> final test.
// Starts the mock server itself; no real model calls.  Usage: cd tests && node audit-port.mjs [section...]   (port: AP_PORT, default 8843)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), PORT = +process.env.AP_PORT || 8843, BASE = `http://127.0.0.1:${PORT}`, MOCK = `${BASE}/mock`;
const APP = q => `${BASE}/rybex-ai-workshop.html?ai=${encodeURIComponent(MOCK)}&i18n=all${q}`;
const srv = spawn('node', [path.join(HERE, 'mock-server.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r, j) => { srv.stdout.once('data', r); srv.once('exit', c => j(new Error('mock server exited ' + c))); });
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch()).catch(e => { srv.kill(); throw e; });
let pass = 0, fail = 0;
const ok = (id, cond, detail = '') => { if (cond) { pass++; console.log('  PASS', id); } else { fail++; console.log('  FAIL', id, detail); } };
const want = process.argv.slice(2);  // sections by the start of their name, e.g. scoring walk
const section = async (name, f) => { if (want.length && !want.some(w => name.startsWith(w))) return; console.log(name); try { await f(); } catch (e) { ok(name + ' ran to the end', false, String(e.message).split('\n')[0]); } };
async function open(q = '&rooms=0', hash = '#/home') {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), p = await ctx.newPage(); p.errs = [];
  p.setDefaultTimeout(8000); p.on('pageerror', e => p.errs.push(e.message));
  await p.goto(APP(q) + hash, { timeout: 30000 }); await p.waitForFunction(() => document.documentElement.classList.contains('app-ready')); return p;
}
// A team that passed Dane, with every file read and the documents in force in the base.
const seed = p => p.evaluate(() => { const t = team(); t.name = 'Test'; t.onboardedAt = 'x'; t.goal = '8 z 10 poprawnych'; t.seen.data = true; t.dataOk = true;
  t.dataFolders = DATA_FOLDERS.filter(g => g.kind === 'useful').map(g => g.id); t.lab.rag.read = DOCS.map(d => d.id);
  t.lab.rag.docs = DOCS.map(d => d.id).filter(id => ragDocVisible(id) && !/^(ARCH|OLD|PROJ|EMPTY|BROKEN)-/.test(id)); save(); });
const connect = async p => { await p.evaluate(async () => { S.ai.code = 'test-code'; save(); await aiCheck(); }); };

await section('scoring', async () => {
  const p = await open(), r = await p.evaluate(() => {
    const out = {};
    // Every fact must be found in its own document, in both languages.
    out.miss = RQ.concat(RQ_TEST).filter(r => !r.oos).flatMap(r => [0, 1].flatMap(li => rqOks(r).filter(x => !rqDocs(r).some(id => DOCS.find(d => d.id === id).p[li].some(t => x.test(t)))).map(x => li + ' ' + x)));
    out.minus = ['-18°C', '−18 °C', '–18°C', 'minus 18°C'].map(v => { const q = RQ.concat(RQ_TEST).find(r => r.type === 'context' && rqOks(r).some(x => /18/.test(x.source))); return rqGood(q, `Bloki mrożone: ${v}.`); });
    return out; });
  ok('every expected fact is found in its document, PL and EN', r.miss.length === 0, r.miss.join(' | '));
  ok('-18 is accepted with a hyphen, a minus sign, a dash or the word', r.minus.every(Boolean), JSON.stringify(r.minus));
  ok('no page errors (scoring)', !p.errs.length, p.errs.join(' | ')); await p.context().close();
});

await section('restore and pick', async () => {
  const p = await open(); await seed(p); await p.evaluate(() => go('lab', 'rag'));
  const r = await p.evaluate(async () => { const L = lab().rag, hidden = DOCS.map(d => d.id).filter(id => !ragDocVisible(id));
    const drop = ragApplyPick(L, { docs: ['PROCES-01', hidden[0]], size: 50, overlap: 10, k: 4, min: .3, ins: null });
    const a = { hidden: hidden.length, drop, docs: L.docs.slice() };
    restoreRun({ id: 'r', track: 'rag', cfg: { mode: 'llm', model: AI_MODELS.haiku.id, docs: ['PROCES-02', hidden[0]], size: 60, overlap: 0, k: 5, min: .3, ins: null, lang: 'en' }, res: {} });
    await new Promise(r => setTimeout(r, 400)); return { ...a, lang: S.lang, docs2: lab().rag.docs, k: lab().rag.k, model: S.ai.model, title: document.querySelector('h1').textContent }; });
  ok('a picked run brings back only files from the marked folders and names the rest', r.hidden > 0 && r.drop.length === 1 && r.docs.join() === 'PROCES-01', JSON.stringify(r));
  ok('restoring an English run switches the page language and keeps the folder rule', r.lang === 'en' && r.docs2.join() === 'PROCES-02' && r.k === 5 && r.model === 'haiku', JSON.stringify(r));
  ok('no page errors (restore)', !p.errs.length, p.errs.join(' | ')); await p.context().close();
});

await section('state', async () => {
  const p = await open(), r = await p.evaluate(() => {
    const big = normTeam({ ...defaultTeam(), log: Array.from({ length: 400 }, (_, i) => ({ id: 'e' + i, track: 'rag', cfg: i === 399 ? { x: 'y'.repeat(30000) } : { k: 1 }, res: {} })) });
    const res = ms => ({ primary: { v: .5, m: 'a' }, ai: { calls: 3, cost: 1, ms, cached: ms, paid: ms } });
    return { n: big.log.length, last: big.log.at(-1).id, bigCfg: 'cfg' in big.log.at(-1), same: logSig({ k: 1 }, res(1)) === logSig({ k: 1 }, res(2)) }; });
  ok('the log keeps its newest 300 entries and drops an oversized settings object', r.n === 300 && r.last === 'e399' && !r.bigCfg, JSON.stringify(r));
  ok('the same result saved twice has one signature whatever its timing', r.same);
  const t = await p.evaluate(async () => { importTeam(new File([new Uint8Array(6 * 1024 * 1024)], 'x.json')); await new Promise(r => setTimeout(r, 200)); return document.body.innerText; });
  ok('a team file over 5 MB is refused', /większy niż 5 MB/.test(t)); await p.context().close();
});

await section('helper', async () => {
  const p = await open(); await seed(p); await connect(p);
  await fetch(MOCK + '/reset?delay=1500'); await p.evaluate(async () => { AIS.checked = false; await aiCheck(); });
  await p.click('#helpBot'); await p.fill('#helpQ', 'Co dalej?'); await p.click('#helpSend'); await p.waitForTimeout(200);
  ok('while a question runs the button says Stop', /Przerwij/.test(await p.textContent('#helpSend')));
  await p.click('#helpSend'); await p.waitForFunction(() => !X.helpBusy);
  ok('Stop ends the question', /Przerwano/.test(await p.textContent('#helpMsgs')));
  const other = await p.evaluate(() => { const a = helpLog().length; S.team = 2; const b = helpLog().length; S.team = 1; return [a, b]; });
  ok('each team has its own chat', other[0] === 2 && other[1] === 0, JSON.stringify(other));
  ok('the helper cannot read the answer keys', await p.evaluate(() => !HELP_FILES.some(f => /constants|demos|demo-seed/.test(f))));
  await fetch(MOCK + '/reset'); ok('no page errors (helper)', !p.errs.length, p.errs.join(' | ')); await p.context().close();
});

await section('walk: lab, go-live, final test, report', async () => {
  const p = await open(); await seed(p); await fetch(MOCK + '/reset'); await connect(p);
  await p.evaluate(() => go('lab', 'rag')); await p.waitForSelector('#ragDocs', { state: 'attached' });
  const sw = await p.evaluate(() => { lab().rag.read = []; lab().rag.docs = []; save(); render(); return [...new Set([...document.querySelectorAll('#ragDocs .rag-sw')].map(e => e.style.background))]; });
  ok('unread files all have one neutral colour (no trap is given away)', sw.length === 1, JSON.stringify(sw));
  await seed(p); await p.evaluate(() => render());
  const click = s => p.evaluate(s => document.querySelector(s).click(), s);
  await click('#ragBuildBtn'); await p.waitForFunction(() => ragReady());
  for (const k of [3, 4, 5]) {
    await p.evaluate(k => { lab().rag.k = k; save(); render(); }, k); await click('#ragRun'); await p.waitForFunction(() => { const m = lab().rag.mrun; return !AIS.run && m && m.sig === ragSig(lab().rag, 'dev'); }, null, { timeout: 30000 });
    await p.evaluate(k => { const n = document.querySelector('#expNote'); n.value = 'Wniosek z eksperymentu k=' + k; n.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#sv').click(); }, k); await p.waitForTimeout(150);
  }
  ok('three experiments are saved', await p.evaluate(() => expCount('rag')) === 3, String(await p.evaluate(() => expCount('rag'))));
  await p.evaluate(() => { const l = team().log.at(-1); team().lab.rag.pick = l.id; ragApplyPick(lab().rag, l.cfg); save(); go('golive'); }); await p.waitForSelector('#dpQ');
  const ask = async q => { await p.fill('#dpQ', q); await p.click('#dpSend'); await p.waitForFunction(() => !X.dpBusy); };
  await ask('Co ile minut sprawdza się szew?'); await ask('co ile minut sprawdza się szew'); await ask('Jak długo ważna jest puszka?');
  ok('the same question asked twice counts once', await p.evaluate(() => team().deploy.asked) === 2, String(await p.evaluate(() => team().deploy.asked)));
  ok('the final test stays closed at two different questions', await p.evaluate(() => !dpChatDone()));
  await ask('Kto zwalnia wstrzymaną partię?');
  await p.evaluate(() => { const D = team().deploy; DP_PROBLEMS().forEach(([k]) => D.checks[k] = 'yes'); save(); });
  const g1 = await p.evaluate(() => reportGaps(team()).map(x => x[1]));
  ok('the report names the lifecycle and the final test as missing, not the data or the go-live', g1.includes('demos/life') && g1.includes('test') && !g1.includes('data') && !g1.includes('golive'), g1.join());
  await p.evaluate(() => { S.ai.model = 'haiku'; save(); }); ok('another language model than the picked version’s counts as drift', await p.evaluate(() => dpDrift()));
  await p.evaluate(() => { S.ai.model = 'deepseek'; save(); go('deliver'); }); await p.waitForSelector('#dpRun:not([disabled])'); await p.click('#dpRun');
  await p.waitForSelector('#dpSave', { timeout: 30000 }); await p.check('[name=dpMeets][value=no]'); await p.fill('#dpNote', 'Poprawimy polecenie i próg.'); await p.click('#dpSave');
  ok('the final test is saved and leaves the gaps list', await p.evaluate(() => team().deploy.done && !reportGaps(team()).some(x => x[1] === 'test')));
  await p.reload(); await p.waitForFunction(() => document.documentElement.classList.contains('app-ready'));
  ok('after a reload the log, the pick and the test are still there', await p.evaluate(() => expCount('rag') >= 3 && !!ragPickedRun(team()) && team().deploy.done === true));
  ok('no page errors (walk)', !p.errs.length, p.errs.join(' | ')); await p.context().close();
});

await section('3D room', async () => {
  const p = await open('', '#/lab/rag'); await seed(p); await p.evaluate(() => render()); await p.waitForTimeout(4000);
  const r = await p.evaluate(() => ({ room: !!(X.room && X.room.handle), docs: roomData('rag').rag.docs }));
  ok('the room opens', r.room); ok('the binder cabinet holds only procedures in force', r.docs.length === 8 && r.docs.every(d => d.startsWith('PROCES-')), r.docs.join());
  await p.evaluate(() => X.room.handle.open('brief')); await p.waitForTimeout(500); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  for (const v of ['data', 'lab', 'data', 'lab']) { await p.evaluate(v => v === 'lab' ? go('lab', 'rag') : go(v), v); await p.waitForTimeout(700); }
  ok('leaving and entering the room again works', await p.evaluate(() => !!(X.room && X.room.handle)));
  ok('no page errors (room)', !p.errs.length, p.errs.join(' | ')); if (process.env.AP_SHOT) await p.screenshot({ path: process.env.AP_SHOT }); await p.context().close();
});

await browser.close(); srv.kill();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
