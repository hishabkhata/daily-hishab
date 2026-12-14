// Daily Hishab — start-up. Opens the book from the device (instant), then lets sync and the rest follow.
import { openStore, on, list, getD, setting, flush } from './store.js';
import * as sync from './sync.js';
import * as Acc from './account.js';
import * as ads from './ads.js';
import { $, $$, h, acts, inputs, render, showPage, setOnShow, menu, toast, view, layersOpen, ic, ico, paintMe } from './ui.js';
import { route } from './gate.js';
import './form.js';
import { txRow, nm } from './pages.js';
import { bookXlsx } from './pages2.js';
import { syncText } from './settings.js';
import { lc, money, setMain } from './util.js';

// page, icon, name, icon colour (in menus)
const NAV = [['dashboard', 'home', 'Dashboard', ''], ['entries', 'list', 'Entries', 'bl'], ['income', 'in', 'Income', 'g'], ['expense', 'out', 'Expense', 'rd'], ['payments', 'pay', 'Payments', 'vi'], ['accounts', 'bank', 'Accounts', ''], ['people', 'users', 'Debts & Credits', 'o'], ['shopping', 'bag', 'Shopping List', 'bl'],
  ['investments', 'trend', 'Investments', 'g'], ['projects', 'folder', 'Projects', 'o'], ['reports', 'chart', 'Reports', 'vi'], ['tax', 'tax', 'Income Tax', 'rd'], ['categories', 'tag', 'Categories', 'bl'], ['settings', 'sliders', 'Settings', 'n']];
$('#snav').innerHTML = NAV.map(n => '<button class="ni" data-a="nav" data-nav="' + n[0] + '"><i>' + ic(n[1], 19) + '</i>' + n[2] + '</button>').join('');
$$('[data-ic]').forEach(el => { el.innerHTML = ic(el.dataset.ic, +el.dataset.size || 22, el.dataset.size ? 2.4 : 1.9); });
const mi = (icon, cls, text) => ico(icon, cls) + ' ' + text;

// the round + (and “Add Entry” at the top of a PC): the ten choices — acts.plus is in form.js
acts.more = () => menu('All pages', NAV.filter(n => ['dashboard', 'shopping', 'entries'].indexOf(n[0]) < 0).map(n => [mi(n[1], n[3], n[2]), () => showPage(n[0])]));
acts.me = () => showPage('settings');
// The monthly Excel report (sync.js → monthlyReport) is the same file as "Export everything to Excel", for last month.
sync.setReportMaker(rng => bookXlsx(rng, { by: 'Automatic monthly report' }));

// REFRESH — the round-arrows button at the top, and a pull down from the top of a page. A REAL refresh: what was typed is
// saved on the device, the book is brought up to date with Google Drive (when this device is signed in), a newer upload of
// the app is fetched and switched on, and then the app is LOADED AGAIN from the start — it comes back on the page that was
// open, says how it went, and does not ask the PIN again (the session is kept on the device; see gate.js → enterApp).
// With no connection and nothing stored to load the app from, it only draws the page again.
let refreshing = false;
// Ask the browser for a newer sw.js; when there is one, wait until it has stored the new files and taken over (at most 15 s).
// Returns true when the app that will be loaded is newer than the one on screen (also when it took over quietly before).
let swNew = false;
if ('serviceWorker' in navigator) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) swNew = true; }); }
async function newVersion() {
  if (!('serviceWorker' in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration(); if (!reg) return false;
    const was = reg.active; await reg.update();
    const w = reg.installing || reg.waiting || (reg.active !== was ? reg.active : null);
    if (w) await new Promise(res => { const t = setTimeout(res, 15000), chk = () => { if (w.state === 'activated' || w.state === 'redundant') { clearTimeout(t); res(); } }; w.addEventListener('statechange', chk); chk(); });
    return swNew || !!(w && w.state === 'activated');
  } catch (e) { return swNew; }                 // offline, or the browser refused: nothing newer to fetch now
}
acts.refresh = async () => {
  if (refreshing) return; refreshing = true; const b = $('#sync'); b.classList.add('rf');
  let msg = 'Refreshed ✓', bad = false, updated = false; const seen = new Promise(r => setTimeout(r, 450));      // let the turn of the arrows be seen
  try {
    await flush();
    if (sync.configured() && sync.account()) { const r = await sync.syncNow(); bad = !!r.error; msg = r.error ? r.error : r.offline ? 'You are offline — this is what is saved on this device' : 'Up to date ✓'; }
    updated = await newVersion();
  } catch (e) { bad = true; msg = (e && e.message) || 'Could not refresh'; }
  await seen;
  // load the app again — unless there is no connection and no stored copy of the app to load it from
  const stored = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
  if (navigator.onLine !== false || stored) {
    try { sessionStorage.setItem('dh_refresh', JSON.stringify({ page: view.page, msg: updated && !bad ? 'Updated to the newest version ✓' : msg, bad, at: Date.now() })); } catch (e) { /* private mode: it opens on the Dashboard */ }
    location.reload(); return;
  }
  render(); refreshing = false; b.classList.remove('rf'); toast(msg, bad);
};
acts.syncTap = acts.refresh;
// Pull down to refresh (touch screens): from the top of a page, with no sheet open — the same Refresh as the button.
// The browser's own pull-to-reload is switched off in the CSS: a short or accidental pull must not load the app again,
// and the app's own Refresh saves and syncs first and comes back on the same page.
{ const ind = document.createElement('div'); ind.id = 'ptr'; ind.setAttribute('aria-hidden', 'true'); ind.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.13-9.36L23 10"/></svg>'; document.body.appendChild(ind);
  let x0 = 0, y0 = null, pulling = false; const NEED = 64;
  const atTop = () => (document.scrollingElement || document.documentElement).scrollTop <= 0;
  const reset = () => { ind.classList.remove('on', 'go', 'drag'); ind.style.transform = ''; pulling = false; };
  addEventListener('touchstart', e => { y0 = e.touches.length === 1 && atTop() && !layersOpen() && !$('#app').hidden && !refreshing && !e.target.closest('input,textarea,select,#sres') ? e.touches[0].clientY : null; x0 = e.touches[0].clientX; pulling = false; }, { passive: true });
  addEventListener('touchmove', e => { if (y0 == null) return; const dy = e.touches[0].clientY - y0, dx = Math.abs(e.touches[0].clientX - x0);
    if (!pulling) { if (dy < -6 || dx > 14 || !atTop()) { y0 = null; return; } if (dy < 14 || dy < dx * 1.5) return; pulling = true; ind.classList.add('on', 'drag'); }      // a sideways swipe (the period chips) or a scroll is not a pull
    const p = Math.max(0, Math.min((dy - 14) * 0.55, 96)); ind.classList.toggle('go', p >= NEED); ind.style.transform = 'translate(-50%,' + p + 'px) rotate(' + Math.round(p * 3.2) + 'deg)'; }, { passive: true });
  const end = () => { if (y0 == null) return; y0 = null; if (!pulling) return; const go = ind.classList.contains('go'); ind.classList.remove('drag', 'go');
    if (!go) { reset(); return; } ind.classList.add('run'); ind.style.transform = 'translate(-50%,' + NEED + 'px)'; acts.refresh().then(() => { ind.classList.remove('run'); reset(); }); };
  addEventListener('touchend', end); addEventListener('touchcancel', () => { y0 = null; reset(); }); }

// search across the whole book
const closeSearch = () => { $('#sres').hidden = true; $('#q').value = ''; $('#top').classList.remove('searching'); };
acts.searchOpen = () => { $('#top').classList.add('searching'); $('#q').focus(); };
acts.searchClose = closeSearch;
inputs.search = el => {
  const q = lc(el.value), box = $('#sres'); if (q.length < 2) { box.hidden = true; return; }
  const tx = getD().live.filter(t => lc([t.desc, nm('cat', t.cat), nm('ppl', t.person), nm('acc', t.acc), t.ref, t.note, nm('prj', t.prj), Math.abs(t.amt)].join(' ')).indexOf(q) >= 0).slice(0, 25);
  const ppl = list('ppl').filter(p => lc(p.name).indexOf(q) >= 0).slice(0, 5), acc = list('acc').filter(a => lc(a.name).indexOf(q) >= 0).slice(0, 5);
  box.innerHTML = '<div class="rows" style="padding:4px 10px">' + ppl.map(p => '<button class="row" data-a="party" data-id="' + h(p.id) + '">' + ico('user', 'o') + '<div class="m"><div class="t">' + h(p.name) + '</div><div class="d">Person</div></div></button>').join('') +
    acc.map(a => '<button class="row" data-a="' + (a.type === 'cc' ? 'card' : 'acc') + '" data-id="' + h(a.id) + '">' + ico(a.type === 'cc' ? 'card' : 'bank') + '<div class="m"><div class="t">' + h(a.name) + '</div><div class="d">Account</div></div><div class="a">' + money(getD().acc[a.id]) + '</div></button>').join('') + tx.map(t => txRow(t)).join('') + (tx.length || ppl.length || acc.length ? '' : '<div class="empty">Nothing found</div>') + '</div>';
  box.hidden = false;
};
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sres').hidden) closeSearch(); });
document.addEventListener('mousedown', e => { if (!$('#sres').hidden && !e.target.closest('.srch')) $('#sres').hidden = true; });

function paintSync() { const el = $('#sync'), s = sync.state.status; el.className = 'sync ' + ({ idle: 'ok', syncing: 'busy', error: 'bad', signin: 'warn', offline: 'warn', revoked: 'bad' }[s] || ''); $('#syncT').textContent = s === 'idle' ? 'Synced' : s === 'syncing' ? 'Syncing' : s === 'off' ? 'This device' : s === 'offline' ? 'Offline' : s === 'signin' ? 'Sign in' : 'Sync'; el.title = syncText() + (sync.state.error ? ' — ' + sync.state.error : ''); }

async function boot() {
  try { const j = new URLSearchParams(location.search).get('join'); if (j && /^[A-Za-z0-9_-]{10,}$/.test(j)) { localStorage.setItem('dh_join', j); history.replaceState(null, '', location.pathname); } } catch (e) { /* ignore */ }
  Acc.inApp();                                   // remember that we were opened by the Android app, before the address changes
  await openStore();
  const back = await sync.finishSignIn();
  setOnShow(page => ads.zone(page));
  sync.onState(st => { paintSync(); if (st.status === 'revoked') route(); if ($('#app').hidden === false && view.page === 'settings') render(); });
  let wasIn = false;
  on(() => {                                     // any change to the book: redraw; if this user's access or PIN changed on another device, lock
    if ($('#app').hidden) return;
    if (!Acc.sessionUser()) { route(); return; }
    setMain(setting('mainCur')); paintMe(Acc.me()); render(); if (wasIn !== (Acc.plan() === 'pro')) { wasIn = Acc.plan() === 'pro'; ads.zone(view.page); }
  });
  // the same book open in two tabs or windows of one device: when one changes it, the other reloads it from the device
  if ('BroadcastChannel' in window) { const bc = new BroadcastChannel('daily-hishab'); let t = 0;
    on(() => bc.postMessage('changed'));
    bc.onmessage = () => { clearTimeout(t); t = setTimeout(function again() { if (layersOpen()) t = setTimeout(again, 1500); else location.reload(); }, 400); }; }
  await route(back && back.error ? back.error : '');
  if (back && back.error) toast(back.error, true);
  paintSync(); sync.startAutoSync();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); globalThis.dhInstall = e; if (!$('#app').hidden && view.page === 'settings') render(); });
window.addEventListener('beforeunload', e => { if (layersOpen() && document.querySelector('#layers .sh-f [data-go]')) { e.preventDefault(); e.returnValue = ''; } });
boot().catch(e => { console.error(e); $('#splash').hidden = true; document.body.insertAdjacentHTML('beforeend', '<div class="gate"><div class="gcard"><h2>Daily Hishab could not start</h2><p>' + h(e.message || String(e)) + '</p><a class="btn p g" href="./">Reload</a></div></div>'); });
