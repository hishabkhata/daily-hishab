// Daily Hishab — start-up. Opens the book from the device (instant), then lets sync and the rest follow.
import { openStore, on, list, getD } from './store.js';
import * as sync from './sync.js';
import * as Acc from './account.js';
import * as ads from './ads.js';
import { $, h, acts, inputs, render, showPage, setOnShow, menu, toast, view, layersOpen } from './ui.js';
import { route } from './gate.js';
import { openEntry } from './form.js';
import { txRow, nm } from './pages.js';
import './pages2.js';
import { syncText } from './settings.js';
import { lc, money } from './util.js';

const NAV = [['dashboard', '🏠', 'Dashboard'], ['entries', '📒', 'Entries'], ['income', '💰', 'Income'], ['expense', '💸', 'Expense'], ['payments', '🤝', 'Payments'], ['accounts', '🏦', 'Accounts'], ['people', '👥', 'People'], ['shopping', '🛒', 'Shopping List'],
  ['investments', '📈', 'Investments'], ['projects', '📁', 'Projects'], ['reports', '📊', 'Reports'], ['tax', '🧾', 'Income Tax'], ['categories', '🏷️', 'Categories'], ['settings', '⚙️', 'Settings']];
$('#snav').innerHTML = NAV.map(n => '<button class="ni" data-a="nav" data-nav="' + n[0] + '"><i>' + n[1] + '</i>' + n[2] + '</button>').join('');

acts.plus = () => menu('Add', [['💸 Expense', () => openEntry({ type: 'expense' })], ['💰 Income', () => openEntry({ type: 'income' })], ['🔁 Transfer between accounts', () => openEntry({ type: 'transfer' })], ['🤝 Payment, due or loan', () => openEntry({ type: 'receive_payment' })],
  ['🛒 Shopping list item', () => { showPage('shopping'); setTimeout(() => { const e = $('#shopNew'); if (e) e.focus(); }, 80); }]]);
acts.more = () => menu('All pages', NAV.filter(n => ['dashboard', 'shopping', 'accounts'].indexOf(n[0]) < 0).map(n => [n[1] + ' ' + n[2], () => showPage(n[0])]));
acts.me = () => showPage('settings');
acts.syncTap = () => { if (sync.configured() && sync.account()) acts.syncNow(); else showPage('settings'); };

// search across the whole book
const closeSearch = () => { $('#sres').hidden = true; $('#q').value = ''; $('#top').classList.remove('searching'); };
acts.searchOpen = () => { $('#top').classList.add('searching'); $('#q').focus(); };
acts.searchClose = closeSearch;
inputs.search = el => {
  const q = lc(el.value), box = $('#sres'); if (q.length < 2) { box.hidden = true; return; }
  const tx = getD().live.filter(t => lc([t.desc, nm('cat', t.cat), nm('ppl', t.person), nm('acc', t.acc), t.ref, t.note, nm('prj', t.prj), Math.abs(t.amt)].join(' ')).indexOf(q) >= 0).slice(0, 25);
  const ppl = list('ppl').filter(p => lc(p.name).indexOf(q) >= 0).slice(0, 5), acc = list('acc').filter(a => lc(a.name).indexOf(q) >= 0).slice(0, 5);
  box.innerHTML = '<div class="rows" style="padding:4px 10px">' + ppl.map(p => '<button class="row" data-a="party" data-id="' + h(p.id) + '"><div class="ico">👤</div><div class="m"><div class="t">' + h(p.name) + '</div><div class="d">Person</div></div></button>').join('') +
    acc.map(a => '<button class="row" data-a="' + (a.type === 'cc' ? 'card' : 'acc') + '" data-id="' + h(a.id) + '"><div class="ico">🏦</div><div class="m"><div class="t">' + h(a.name) + '</div><div class="d">Account</div></div><div class="a">' + money(getD().acc[a.id]) + '</div></button>').join('') + tx.map(t => txRow(t)).join('') + (tx.length || ppl.length || acc.length ? '' : '<div class="empty">Nothing found</div>') + '</div>';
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
    render(); if (wasIn !== (Acc.plan() === 'pro')) { wasIn = Acc.plan() === 'pro'; ads.zone(view.page); }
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
