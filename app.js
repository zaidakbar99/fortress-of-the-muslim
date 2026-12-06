'use strict';
/* Fortress of the Muslim — UI */
const TOKEN = new URLSearchParams(location.search).get('t') || '';
const $ = (s, el = document) => el.querySelector(s);

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
// DESKTOP = running inside the Windows app (it passes a token). Otherwise it's the web/phone version.
const DESKTOP = !!TOKEN;
const LS_KEY = 'fortress-state';
const api = (path, body) => !DESKTOP ? webApi(path, body) : fetch('/api/' + path, {
  method: body ? 'POST' : 'GET', headers: { 'X-Token': TOKEN, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
}).then(r => r.json());

// Web version: progress and settings stay on the phone (browser storage), links open in a new tab.
async function webApi(path, body) {
  if (path === 'state') {
    if (body) { try { localStorage.setItem(LS_KEY, JSON.stringify(body)); } catch (e) {} return { ok: true }; }
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch (e) { return {}; }
  }
  if (path === 'open') { window.open(body.url, '_blank', 'noopener'); return { ok: true }; }
  if (path === 'window') return { phone: false };
  return {};
}

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 1800);
}

function gradTitle(t) {
  const i = t.lastIndexOf(' ');
  return i < 0 ? h('h1', null, h('span', { class: 'g' }, t)) : h('h1', null, t.slice(0, i + 1), h('span', { class: 'g' }, t.slice(i + 1)));
}

/* ---------------- state ---------------- */
let DATA = { adhkar: [], skipped: [] };
const DEFAULTS = { arSize: 34, showEn: true, showVirtue: true, autoNext: true, theme: 'light', accent: 'violet', tahlilCount: 10 };
let S = { settings: { ...DEFAULTS }, progress: {} };
let saveT;
let PHONE = false; // Phone view (the window is phone-sized), desktop app only
async function setPhone(on) {
  PHONE = on; render();                       // update the screen straight away
  try { PHONE = (await api('window', { phone: on })).phone; } catch (e) {}
  render();
}
// Maximized or stretched the window while in Phone view → that ends Phone view.
let phoneResizeT;
window.addEventListener('resize', () => {
  clearTimeout(phoneResizeT);
  phoneResizeT = setTimeout(() => { if (PHONE && window.innerWidth > 760) setPhone(false); }, 300);
});
function save() { clearTimeout(saveT); saveT = setTimeout(() => api('state', S).catch(() => {}), 250); }

function today() {
  // the "day" flips at Fajr-ish (3am), so evening adhkar after midnight still count for the same evening
  const d = new Date(Date.now() - 3 * 3600e3);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function prog(session) {
  const day = (S.progress[today()] ||= {});
  return (day[session] ||= {});
}
function pruneOld() {
  const keep = Object.keys(S.progress).sort().slice(-14);
  for (const k of Object.keys(S.progress)) if (!keep.includes(k)) delete S.progress[k];
}

function listFor(session) {
  return DATA.adhkar.filter(a => a.when === 'both' || a.when === session || a.when === 'day');
}
function target(a) {
  if (a.counts) return S.settings.tahlilCount || a.count;
  return a.count;
}
function textFor(a, session) {
  const ev = session === 'evening';
  return { ar: (ev && a.ar_e) || a.ar, en: (ev && a.en_e) || a.en, other: a.ar_e ? (ev ? a.ar : a.ar_e) : null };
}
// Words that change between the morning and evening wording, marked so they stand out.
function diffWords(text, other, forced) {
  if (!other || other === text) return [text];
  const A = text.split(' '), B = other.split(' ');
  const n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const keep = new Array(n).fill(false);
  for (let i = 0, j = 0; i < n && j < m;) { if (A[i] === B[j]) { keep[i] = true; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  if (forced) keep.forEach((_, i) => (keep[i] = !forced.includes(i)));
  const out = [];
  A.forEach((w, i) => { if (i) out.push(' '); out.push(keep[i] ? w : h('span', { class: 'hl', title: 'Different in the ' + (CUR_SESSION === 'evening' ? 'morning' : 'evening') }, w)); });
  return out;
}
let CUR_SESSION = 'morning';
function refsFor(a) { return (a.refs_by_count && a.refs_by_count[String(target(a))]) || a.refs || []; }
function virtueFor(a) {
  return (a.virtue_by_count && a.virtue_by_count[String(target(a))]) || a.virtue;
}
function stats(session) {
  const L = listFor(session), p = prog(session);
  const done = L.filter(a => (p[a.id] || 0) >= target(a)).length;
  return { done, total: L.length };
}

/* ---------------- appearance ---------------- */
function applySettings() {
  const r = document.documentElement, st = S.settings;
  const dark = st.theme === 'dark' || (st.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  r.dataset.theme = dark ? 'dark' : 'light';
  r.dataset.accent = 'violet'; // fixed, same as Let It Cook
  r.style.setProperty('--ar-size', st.arSize + 'px');
  document.body.classList.toggle('hide-en', !st.showEn);
  document.body.classList.toggle('hide-virtue', !st.showVirtue);
}

/* ---------------- routing ---------------- */
const NAV = [
  ['morning', '☀', 'Morning'],
  ['evening', '☾', 'Evening'],
  ['all', '▤', 'All adhkar'],
  ['settings', '⚙', 'Settings'],
];
function route() { return (location.hash.slice(2) || defaultSession()); }
function defaultSession() { const hr = new Date().getHours(); return hr >= 3 && hr < 14 ? 'morning' : 'evening'; }

function renderNav() {
  const r = route();
  $('#nav').replaceChildren(...NAV.map(([id, ico, label]) => {
    const st = (id === 'morning' || id === 'evening') ? stats(id) : null;
    return h('a', { class: r === id ? 'active' : '', href: '#/' + id },
      h('span', { class: 'ico' }, ico), label,
      st ? h('span', { class: 'cnt' }, st.done + '/' + st.total) : null);
  }));
  const row = (label, s) => [
    h('div', { class: 'sb-row' + (s.done === s.total ? ' done' : '') }, label, h('b', null, s.done === s.total ? '✓ Done' : s.done + ' / ' + s.total)),
    h('div', { class: 'minibar' }, h('i', { style: { width: (100 * s.done / s.total) + '%' } })),
  ];
  $('#bottomnav').replaceChildren(...NAV.map(([id, ico, label]) => {
    const st = (id === 'morning' || id === 'evening') ? stats(id) : null;
    return h('a', { class: r === id ? 'active' : '', href: '#/' + id },
      h('span', { class: 'ico' }, ico), h('span', { class: 'lb' }, label === 'All adhkar' ? 'All' : label),
      st ? h('span', { class: 'cnt' + (st.done === st.total ? ' done' : '') }, st.done === st.total ? '✓' : st.done + '/' + st.total) : null);
  }));
  $('#sbfoot').replaceChildren(
    !DESKTOP ? null : h('button', { class: 'sb-phone', title: 'See how it looks on a phone', onclick: () => setPhone(true) }, h('span', null, '📱'), 'Phone view'),
    h('div', { class: 'sb-card' },
    h('div', { class: 'sb-card-h' }, 'Today'),
    row('Morning', stats('morning')), row('Evening', stats('evening'))));
  document.body.classList.toggle('phone-mode', PHONE);
  let ex = $('#phone-exit');
  if (PHONE && !ex) document.body.append(h('button', { id: 'phone-exit', onclick: () => setPhone(false) }, '🖥 Exit phone view'));
  if (!PHONE && ex) ex.remove();
}

function render() {
  applySettings();
  renderNav();
  const r = route(), v = $('#view');
  v.replaceChildren();
  if (r === 'morning' || r === 'evening') renderSession(v, r);
  else if (r === 'all') renderAll(v);
  else if (r === 'settings') renderSettings(v);
}
window.addEventListener('hashchange', () => { render(); $('#main').scrollTop = 0; });

/* ---------------- session page (morning / evening) ---------------- */
let current = null; // id of the dhikr the keyboard acts on

function renderSession(v, session) {
  CUR_SESSION = session;
  const L = listFor(session), p = prog(session), st = stats(session);
  const title = session === 'morning' ? 'Morning adhkar' : 'Evening adhkar';
  const sub = session === 'morning' ? 'From Fajr until sunrise · ' + L.length + ' adhkar' : 'From Asr until Maghrib · ' + L.length + ' adhkar';
  v.append(h('div', { class: 'page-head' },
    h('div', null, gradTitle(title), h('div', { class: 'sub' }, sub)),
    h('div', { class: 'actions' },
      h('button', { class: 'btn secondary small', onclick: () => {
        if (!Object.keys(p).length) return;
        for (const k of Object.keys(p)) delete p[k];
        save(); render(); toast('Started over');
      } }, '↺ Start over'))));

  const complete = st.done === st.total;
  v.append(h('div', { class: 'progress' + (complete ? ' complete' : '') },
    h('span', { class: 'lbl' }, complete ? 'All done — BarakAllahu feek' : 'Progress'),
    h('div', { class: 'bar' }, h('i', { style: { width: (100 * st.done / st.total) + '%' } })),
    h('span', { class: 'num' }, st.done + ' / ' + st.total)));

  if (complete) v.append(h('div', { class: 'done-card' },
    h('div', { class: 'big' }, 'اَلۡحَمۡدُ لِلّٰهِ'),
    h('div', { class: 't' }, session === 'morning' ? 'Morning adhkar complete' : 'Evening adhkar complete'),
    h('div', { class: 's' }, 'Your progress resets on its own tomorrow.')));

  let lastGroup = null;
  L.forEach((a, i) => {
    const group = a.when === 'day' ? 'Any time in the day' : (a.when === session ? (session === 'morning' ? 'Morning only' : 'Evening only') : null);
    if (group && group !== lastGroup && a.when === 'day') v.append(h('div', { class: 'section-label' }, group));
    lastGroup = group;
    v.append(card(a, i + 1, session));
  });
  if (!current || !L.some(a => a.id === current) || (p[current] || 0) >= target(L.find(a => a.id === current))) pickCurrent(session, false);
  markCurrent();
  v.append(h('div', { class: 'keys' }, h('kbd', null, 'Space'), ' count   ', h('kbd', null, 'Backspace'), ' undo   ', h('kbd', null, '↑'), ' ', h('kbd', null, '↓'), ' move'));
}

function ringSvg(n, t) {
  const R = 18, C = 2 * Math.PI * R, f = t ? Math.min(1, n / t) : 0;
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 42 42'); s.setAttribute('class', 'ring');
  s.innerHTML = `<defs><linearGradient id="ringgrad" x1="0" x2="1"><stop offset="0" stop-color="#7c3aed"/><stop offset="1" stop-color="#c046f0"/></linearGradient></defs><circle class="bg" cx="21" cy="21" r="${R}"/><circle class="fg" cx="21" cy="21" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - f)}"/>`;
  return s;
}

function card(a, no, session) {
  const p = prog(session), n = p[a.id] || 0, t = target(a), done = n >= t;
  const tx = textFor(a, session);
  const chips = [];
  chips.push(h('span', { class: 'chip acc' }, t === 1 ? 'Once' : a.rounds ? t + ' rounds' : t + '×'));
  if (a.when === 'morning') chips.push(h('span', { class: 'chip' }, '☀ Morning only'));
  if (a.when === 'evening') chips.push(h('span', { class: 'chip' }, '☾ Evening only'));
  if (a.note) chips.push(h('span', { class: 'chip note' }, a.note));
  if (a.star) chips.push(h('span', { class: 'chip star' }, '★ V. important'));

  const el = h('div', { class: 'dhikr' + (done ? ' done' : ''), id: 'd-' + a.id, tabindex: '0',
      onclick: e => { if (!e.target.closest('button,a')) { current = a.id; markCurrent(); } } },
    h('div', { class: 'd-head' },
      h('span', { class: 'd-no' }, done ? '✓' : no),
      h('span', { class: 'd-title' }, a.title), chips,
      h('span', { class: 'd-grade' }, a.grade)),
    a.sections ? a.sections.map((sec, k) => h('div', { class: 'd-sec' },
        h('div', { class: 'd-sec-h' }, h('span', { class: 'd-sec-n' }, k + 1), sec.title),
        h('div', { class: 'd-pre' }, sec.pre),
        h('div', { class: 'd-ar', lang: 'ar' }, sec.ar),
        h('p', { class: 'd-en' }, sec.en))) : [
      a.pre ? h('div', { class: 'd-pre' }, a.pre) : null,
      h('div', { class: 'd-ar', lang: 'ar' }, diffWords(tx.ar, tx.other, a.hl_idx)),
      tx.other ? h('div', { class: 'd-hl-note' }, h('span', { class: 'hl-dot' }), (session === 'evening' ? 'Evening' : 'Morning') + ' wording — highlighted words change in the ' + (session === 'evening' ? 'morning' : 'evening')) : null,
      h('p', { class: 'd-en' }, tx.en)],
    a.virtues ? h('div', { class: 'd-virtue d-virtues' }, h('b', null, 'Virtue'),
        a.virtues.map(([head, txt]) => h('div', { class: 'vrow' }, h('div', { class: 'vh' }, head), h('div', null, txt))))
      : virtueFor(a) ? h('div', { class: 'd-virtue' }, h('b', null, 'Virtue'), virtueFor(a)) : null,
    h('div', { class: 'd-foot' },
      h('div', { class: 'refs' }, refsFor(a).map(r => r.url
        ? h('a', { class: 'ref', title: 'Open on ' + new URL(r.url).host, onclick: () => api('open', { url: r.url }) }, r.label + ' ↗')
        : h('span', { class: 'ref' }, r.label))),
      a.counts ? h('div', { class: 'seg', title: 'How many times' }, a.counts.map(c =>
        h('button', { class: t === c ? 'on' : '', onclick: () => { S.settings.tahlilCount = c; save(); render(); } }, c + '×'))) : null,
      h('div', { class: 'counter' },
        n > 0 ? h('button', { class: 'undo', title: 'Undo one (Backspace)', onclick: () => count(a.id, session, -1) }, '↺') : null,
        t > 1 ? ringSvg(n, t) : null,
        h('button', { class: 'tap' + (done ? ' done' : ''), onclick: () => count(a.id, session, 1) },
          done ? '✓ Done' : t === 1 ? 'Mark as read' : [h('span', { class: 'left' }, t - n), h('span', { class: 'of' }, a.rounds ? (t - n === 1 ? 'round left' : 'rounds left') : 'left')]))));
  return el;
}

function count(id, session, d) {
  const L = listFor(session), a = L.find(x => x.id === id); if (!a) return;
  const p = prog(session), t = target(a), n = p[id] || 0;
  if (d > 0 && n >= t) return;
  p[id] = Math.max(0, Math.min(t, n + d));
  if (!p[id]) delete p[id];
  current = id;
  save();
  const justDone = d > 0 && p[id] === t;
  const y = $('#main').scrollTop;
  render();
  $('#main').scrollTop = y;
  const el = $('#d-' + id); if (el && d > 0) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  if (justDone && S.settings.autoNext) {
    const idx = L.indexOf(a);
    const next = L.slice(idx + 1).concat(L.slice(0, idx)).find(x => (p[x.id] || 0) < target(x));
    if (next) { current = next.id; markCurrent(); scrollToCard(next.id); }
  }
}

function pickCurrent(session) {
  const L = listFor(session), p = prog(session);
  const next = L.find(x => (p[x.id] || 0) < target(x));
  current = next ? next.id : (L[0] && L[0].id);
}
function markCurrent() {
  document.querySelectorAll('.dhikr.current').forEach(e => e.classList.remove('current'));
  const el = current && $('#d-' + current); if (el) el.classList.add('current');
}
function scrollToCard(id) {
  const el = $('#d-' + id), m = $('#main'); if (!el) return;
  setTimeout(() => m.scrollTo({ top: el.offsetTop - 24, behavior: 'smooth' }), 120);
}

document.addEventListener('keydown', e => {
  const r = route();
  if (r !== 'morning' && r !== 'evening') return;
  if (e.target.closest && e.target.closest('input,textarea')) return;
  const L = listFor(r), i = L.findIndex(a => a.id === current);
  if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (current) count(current, r, 1); }
  else if (e.code === 'Backspace') { e.preventDefault(); if (current) count(current, r, -1); }
  else if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
    e.preventDefault();
    const j = Math.max(0, Math.min(L.length - 1, i + (e.code === 'ArrowDown' ? 1 : -1)));
    current = L[j].id; markCurrent(); scrollToCard(current);
  }
});

/* ---------------- all adhkar ---------------- */
let allFilter = 'all';
function renderAll(v) {
  v.append(h('div', { class: 'page-head' },
    h('div', null, gradTitle('All adhkar'), h('div', { class: 'sub' }, DATA.source)),
    h('div', { class: 'seg' }, [['all', 'All'], ['morning', 'Morning'], ['evening', 'Evening']].map(([k, l]) =>
      h('button', { class: allFilter === k ? 'on' : '', onclick: () => { allFilter = k; render(); } }, l)))));
  const L = allFilter === 'all' ? DATA.adhkar : listFor(allFilter);
  const when = a => ({ both: 'Morning & evening', morning: 'Morning', evening: 'Evening', day: 'Any time in the day' })[a.when];
  v.append(h('div', { class: 'panel' }, L.map((a, i) => h('div', { class: 'list-row', onclick: () => {
      const s = a.when === 'evening' ? 'evening' : a.when === 'morning' ? 'morning' : (allFilter === 'evening' ? 'evening' : 'morning');
      current = a.id; location.hash = '#/' + s; setTimeout(() => { markCurrent(); scrollToCard(a.id); }, 60);
    } },
    h('span', { class: 'd-no' }, i + 1),
    h('div', { class: 'lt' }, a.title, h('div', { class: 'd' , style: { fontWeight: 400, fontSize: '12.5px', color: 'var(--ink-3)' } },
      when(a) + ' · ' + (a.counts ? a.counts.join(' / ') + ' times' : a.rounds ? a.count + ' rounds' : a.count === 1 ? 'once' : a.count + ' times') + ' · ' + a.grade)),
    h('div', { class: 'la' }, a.ar || (a.sections && a.sections[0].ar))))));
  v.append(h('div', { class: 'panel' },
    h('h2', null, 'Left out'),
    h('p', { class: 'hint' }, 'In the book, but not included because they were marked weak in your copy.'),
    h('ul', { class: 'skipped' }, DATA.skipped.map(s => h('li', null, 'No. ' + s.book + ' — ' + s.why)))));
}

/* ---------------- settings ---------------- */
function renderSettings(v) {
  const st = S.settings;
  const set = (k, val) => { st[k] = val; save(); render(); };
  const sw = k => h('button', { class: 'switch' + (st[k] ? ' on' : ''), role: 'switch', 'aria-checked': String(!!st[k]), onclick: () => set(k, !st[k]) });
  const field = (l, d, ctl) => h('div', { class: 'field' }, h('div', null, h('div', { class: 'l' }, l), d ? h('div', { class: 'd' }, d) : null), ctl);
  v.append(h('div', { class: 'page-head' }, h('div', null, gradTitle('Settings'), h('div', { class: 'sub' }, DESKTOP ? 'Saved next to the app in Fortress-data' : 'Saved on this device'))));

  const range = h('input', { type: 'range', min: 24, max: 56, step: 1, value: st.arSize,
    oninput: e => { st.arSize = +e.target.value; document.documentElement.style.setProperty('--ar-size', st.arSize + 'px'); $('#arsz').textContent = st.arSize + 'px'; save(); } });
  v.append(h('div', { class: 'panel' },
    h('h2', null, 'Reading'),
    h('p', { class: 'hint' }, 'Arabic is shown in the Indo-Pak script, same font as quran.com.'),
    h('div', { class: 'preview-ar' }, 'بِسۡمِ اللّٰهِ الَّذِيۡ لَا يَضُرُّ مَعَ اسۡمِهٖ شَيۡءٌ'),
    field('Arabic size', null, h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, range, h('span', { id: 'arsz', style: { width: '42px', color: 'var(--ink-3)' } }, st.arSize + 'px'))),
    field('Show translation', 'English meaning under the Arabic', sw('showEn')),
    field('Show virtue', 'The reward or reason for each dhikr', sw('showVirtue')),
    field('Jump to the next one', 'When a dhikr is finished, scroll to the next one', sw('autoNext'))));

  if (DESKTOP) v.append(h('div', { class: 'panel' },
    h('h2', null, 'Phone view'),
    h('p', { class: 'hint' }, 'Shrinks the window to a phone screen so you can check the phone layout here on your PC.'),
    field('Phone view', PHONE ? 'On — the window is phone-sized' : 'Off', h('button', { class: 'switch' + (PHONE ? ' on' : ''), role: 'switch', onclick: () => setPhone(!PHONE) }))));

  v.append(h('div', { class: 'panel' },
    h('h2', null, 'Appearance'),
    field('Mode', null, h('div', { class: 'seg' }, [['light', 'Light'], ['dark', 'Dark'], ['system', 'Match Windows']].map(([k, l]) =>
      h('button', { class: st.theme === k ? 'on' : '', onclick: () => set('theme', k) }, l))))));

  v.append(h('div', { class: 'panel' },
    h('h2', null, 'Progress'),
    field('Clear today', 'Start both morning and evening again', h('button', { class: 'btn secondary small', onclick: () => { delete S.progress[today()]; save(); render(); toast('Today cleared'); } }, 'Clear'))));
}

/* ---------------- start ---------------- */
if (!DESKTOP && 'serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

(async function start() {
  const [data, state] = await Promise.all([fetch('adhkar.json').then(r => r.json()), api('state').catch(() => ({}))]);
  DATA = data;
  try { PHONE = (await api('window')).phone; } catch (e) {}
  S = { settings: { ...DEFAULTS, ...(state.settings || {}) }, progress: state.progress || {} };
  pruneOld();
  if (!location.hash) location.hash = '#/' + defaultSession();
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => S.settings.theme === 'system' && applySettings());
  await document.fonts.load('34px IndoPak');
  render();
})();
