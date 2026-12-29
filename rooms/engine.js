// Walk-in 3D rooms: a 3D view with five clickable stations, each opening an HTML panel docked over it.
// Classic script (works from file://). Needs window.ClayRoom from rooms/clay-room.js; without it, or without
// WebGL, mount() still gives a working toolbar + panel ("fallback").
//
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
  const TXT = {
    pl: { bar: 'Stanowiska', exit: 'Widok 2D', exitTitle: 'Przełączcie na zwykły widok strony', save: 'Zapisz plik', saveTitle: 'Pobierzcie plik zespołu', wide: 'Poszerz lub zwęź panel', full: 'Otwórz', fullTitle: 'Otwórzcie panel na pełnym ekranie', back: 'Wróć do pokoju', homeTitle: 'Zamknijcie panel i zobaczcie cały pokój ze stanowiskami', backTitle: 'Zamknijcie pełny ekran i wróćcie do pokoju 3D', close: 'Zamknij', prev: 'Poprzednie stanowisko', next: 'Następne stanowisko', back1: 'Wstecz', enter3d: 'Pokój 3D', enter3dTitle: 'Przejdźcie do pokoju 3D z tymi samymi stanowiskami', lockedTag: 'zamknięte', lockedClose: 'Zamknijcie komunikat', lockedMsg: (s, first) => `Stanowisko „${s}” jest jeszcze zamknięte. Najpierw skończcie stanowisko „${first}”.`, locked: 'Najpierw skończcie bieżące stanowisko: ', todo: 'Aby przejść dalej: ', doLabel: 'Do zrobienia', ready: 'Gotowe – możecie przejść dalej.', canvas: 'Pokój 3D. Stanowiska są też dostępne z paska przycisków.', opened: 'Otwarte stanowisko: ', arriveOpen: 'Otwórz zadanie', arriveBack: 'Wróć' },
    en: { bar: 'Stations', exit: '2D view', exitTitle: 'Switch to the plain page view', save: 'Save file', saveTitle: 'Download the team file', wide: 'Widen or narrow panel', full: 'Open', fullTitle: 'Open the panel full screen', back: 'Back to the room', homeTitle: 'Close the panel and see the whole room with its stations', backTitle: 'Leave full screen and return to the 3D room', close: 'Close', prev: 'Previous station', next: 'Next station', back1: 'Back', enter3d: '3D room', enter3dTitle: 'Go to the 3D room with the same stations', lockedTag: 'locked', lockedClose: 'Close the message', lockedMsg: (s, first) => `Station “${s}” is still locked. Finish station “${first}” first.`, locked: 'Finish the current station first: ', todo: 'To go on: ', doLabel: 'To do', ready: 'Done – you can go on.', canvas: '3D room. The stations are also available from the button bar.', opened: 'Station opened: ', arriveOpen: 'Open task', arriveBack: 'Back' },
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
    // A locked station was tried: says so, names the station to finish first and offers to go there.
    const lockText = el('p', { class: 'room-locked-text' }), lockGo = el('button', { type: 'button', class: 'room-arrive-open' });
    const lockX = el('button', { type: 'button', class: 'room-locked-x', 'aria-label': L.lockedClose, title: L.lockedClose }, '\u00d7');
    const lockEl = el('div', { class: 'room-locked', hidden: true }, [lockText, lockGo, lockX]);
    rootEl.append(hint, bar, panel, arriveEl, lockEl, liveEl);
    // opts.note: a line under the station bar (why the app chose the 2D view).
    if (opts.note) bar.after(el('p', { class: 'room-note', role: 'note' }, opts.note));
    host.append(rootEl);
    setPanels(opts.panels || {});

    let station = 'none', arrived = null, disposed = false, pendingOpen = 0, lockTimer = 0;
    const lockHide = () => { clearTimeout(lockTimer); lockEl.hidden = true; };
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
    const titleOf = s => tr(titles[s]) || s;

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
        b.setAttribute('aria-disabled', String(st === 'locked')); b.title = st === 'locked' && fr ? L.locked + `${numOf(fr)}. ${titleOf(fr)}` : '';
        b.querySelector('.room-btn-state').textContent = st === 'done' ? ` (${G.seen})` : st === 'next' ? ` (${G.nextMark})` : ` (${L.locked.replace(/: $/, '')})`;
        const tag = g.tags && g.tags[s], tagEl = b.querySelector('.room-tag'); tagEl.textContent = tag || ''; tagEl.hidden = !tag;
        states[s] = st;
      }
      if (g3) g3.setStates(states, parseInt((g.tags || {}).experiment, 10) || 0);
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
      lockHide(); liveEl.textContent = L.opened + titleOf(s);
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
    function refuse(s) {
      const fr = frontier(); if (!fr) return;
      const name = k => `${numOf(k)}. ${titleOf(k)}`;
      lockText.textContent = L.lockedMsg(name(s), name(fr)); lockGo.textContent = `${G.go}: ${name(fr)} \u2192`; lockGo.hidden = station === fr;
      lockEl.style.top = `${Math.max(8, bar.getBoundingClientRect().bottom + 12)}px`; lockEl.hidden = false;
      lockEl.classList.remove('is-new'); void lockEl.offsetWidth; lockEl.classList.add('is-new');
      clearTimeout(lockTimer); lockTimer = setTimeout(lockHide, 9000);
      liveEl.textContent = ''; requestAnimationFrame(() => { liveEl.textContent = lockText.textContent; });
      const b = btns[fr]; b.classList.remove('is-pulse'); void b.offsetWidth; b.classList.add('is-pulse');
    }
    function visit(s) {
      clearTimeout(pendingOpen);
      if (!allowed(s)) { refuse(s); return; }
      lockHide();
      if (!g3) { show(s); return; }
      if (g3.zoom) {
        if (arrived === s) { show(s); return; }
        setArrived(null);
        // The robot walks there by itself; the prompt appears when it has arrived.
        g3.glideTo(s, () => { if (!disposed && station === 'none') setArrived(s); });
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
    function setData(d) { if (g3) g3.setData(d); }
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
    on(lockGo, 'click', () => { const fr = frontier(); lockHide(); if (fr) visit(fr); });
    on(lockX, 'click', lockHide);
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

    // ---- 3D: the clay room (rooms/clay/src/clay-room.js, bundled as rooms/clay-room.js) ----
    let g3 = null;
    if (flat) setStatus('flat'); else try {
      if (!window.ClayRoom || !supported()) throw new Error(!window.ClayRoom ? 'clay room missing' : 'WebGL unavailable');
      g3 = window.ClayRoom.mount({
        root: rootEl, panel, lang, reducedMotion, text: { canvas: L.canvas, zoomIn: baseGuide.zoomIn, zoomOut: baseGuide.zoomOut, zoomBar: baseGuide.zoomBar },
        titleOf: s => `${numOf(s)}. ${titleOf(s)}${allowed(s) ? '' : ` \u2013 ${L.lockedTag}`}`, station: () => station, visit, leave: () => { clearTimeout(pendingOpen); setArrived(null); }, onFail: toFallback,
      });
      handle._debug = g3.debug;
    } catch (e) {
      g3 = null;
      console.warn('Rooms: 3D view unavailable, using the panel list.', e && e.message);
      rootEl.classList.add('room-fallback');
      setStatus('fallback');
    }
    if (g3) setStatus('ready');
    progress();
    if (flat) { const st = STATIONS.includes(opts.start) && allowed(opts.start) ? opts.start : (frontier() || STATIONS[STATIONS.length - 1]); show(st); }

    function toFallback(why) {
      if (!g3) return;
      console.warn('Rooms: switching to the panel list.', why);
      const g = g3; g3 = null; try { g.dispose(); } catch (_) { /* context already gone */ }
      rootEl.classList.add('room-fallback'); setStatus('fallback');
    }

    function dispose() {
      if (disposed) return;
      disposed = true; clearTimeout(pendingOpen);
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

  window.Rooms = { STATIONS: STATIONS.slice(), supported, mount };
})();
