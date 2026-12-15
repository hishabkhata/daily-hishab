// Daily Hishab — the screen toolkit: pages, sheets (panels), forms, the search-or-pick box, toasts, Back button.
// Pages return HTML text; clicks are routed through data-a="name" to acts[name]. No inline scripts anywhere.
import { esc, parseAmount, money, dateRange, niceDate } from './util.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
export const h = esc;
export const acts = {}, inputs = {};
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (!el || el.disabled) return; const f = acts[el.dataset.a]; if (f) { e.preventDefault(); f(el, e); } });
document.addEventListener('input', e => { const el = e.target.closest('[data-i]'); if (el && inputs[el.dataset.i]) inputs[el.dataset.i](el, e); });
document.addEventListener('change', e => { const el = e.target.closest('[data-c]'); if (el && inputs[el.dataset.c]) inputs[el.dataset.c](el, e); });

// ---------------------------------------------------------------- icons (line drawings, coloured by the text colour) and profile pictures
const IC = {
  home: '<path d="M3.5 10.8 12 3.6l8.5 7.2"/><path d="M5.5 9.3V19A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V9.3"/><path d="M10 20.5v-5a2 2 0 0 1 4 0v5"/>',
  bag: '<path d="M5.6 8h12.8l1 11.3a1.6 1.6 0 0 1-1.6 1.7H6.2a1.6 1.6 0 0 1-1.6-1.7z"/><path d="M8.8 11.2V7.2a3.2 3.2 0 0 1 6.4 0v4"/>',
  list: '<rect x="4" y="3.5" width="16" height="17" rx="2.8"/><path d="M8 8.5h.01M8 12h.01M8 15.5h.01"/><path d="M11.5 8.5H16M11.5 12H16M11.5 15.5H16"/>',
  // money: a payment going out, a payment coming in, a loan (a coin handed over), a loan coming back / going back
  pay: '<rect x="2.5" y="10" width="14" height="10" rx="2.2"/><circle cx="9.5" cy="15" r="2"/><path d="M16.5 3H21v4.5"/><path d="m21 3-5.2 5.2"/>',
  recv: '<rect x="2.5" y="10" width="14" height="10" rx="2.2"/><circle cx="9.5" cy="15" r="2"/><path d="M20.5 8.2H16V3.7"/><path d="m16 8.2 5-5.2"/>',
  loan: '<circle cx="14.5" cy="6.8" r="3.4"/><path d="M2.5 15h3.2a3 3 0 0 1 1.3.3l3 1.5h3.5a1.6 1.6 0 0 1 0 3.2H9.5"/><path d="M2.5 20.8h8.8a4 4 0 0 0 2.2-.7l6.9-4.6a1.5 1.5 0 0 0-1.6-2.5L15 15.2"/>',
  retin: '<path d="M20 5v6a3.5 3.5 0 0 1-3.5 3.5h-12"/><path d="M9 10l-4.5 4.5L9 19"/>',
  retout: '<path d="M4 19v-6a3.5 3.5 0 0 1 3.5-3.5h12"/><path d="m15 5 4.5 4.5L15 14"/>',
  later: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  adv: '<path d="m5 7 5 5-5 5"/><path d="m13 7 5 5-5 5"/>',
  owed: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 10.5-5.1"/><path d="M21.5 17H15"/><path d="M17.5 14.5 15 17l2.5 2.5"/>',
  owe: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 10.5-5.1"/><path d="M15 17h6.5"/><path d="m19 14.5 2.5 2.5-2.5 2.5"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><path d="M12 14.5v2"/>',
  pct: '<path d="m6 18 12-12"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
  flag: '<path d="M5.5 21V4"/><path d="M5.5 4.5h12l-2.5 4 2.5 4h-12"/>',
  bolt: '<path d="M13 2.8 5 13.5h6l-1 7.7 8-10.7h-6z"/>',
  share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/>',
  upc: '<path d="m6 14.5 6-6 6 6"/>',
  bank: '<path d="M3 9.5 12 4l9 5.5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>',
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/><path d="M9 8h6"/>',
  in: '<path d="M17 7 7 17"/><path d="M7 9v8h8"/>',
  out: '<path d="M7 17 17 7"/><path d="M9 7h8v8"/>',
  swap: '<path d="M7 4 3 8l4 4"/><path d="M3 8h14"/><path d="m17 12 4 4-4 4"/><path d="M21 16H7"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 10v4M18 10v4"/>',
  bill: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.3a6.5 6.5 0 0 1 3 5.7"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
  gift: '<path d="M4 11.5h16V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M3 7.5h18v4H3z"/><path d="M12 7.5V21"/><path d="M12 7.5C10.5 4 6.6 3.3 6.6 5.6c0 1.7 2.6 1.9 5.4 1.9zm0 0c1.5-3.5 5.4-4.2 5.4-1.9 0 1.7-2.6 1.9-5.4 1.9z"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  chart: '<path d="M3 20h18"/><path d="M6 20v-8M12 20V5M18 20v-5"/>',
  tax: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="m9.5 16.5 5-5"/><circle cx="9.8" cy="11.8" r=".9"/><circle cx="14.2" cy="16.2" r=".9"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  sliders: '<path d="M4 6h8M18 6h2M4 12h2M12 12h8M4 18h10M20 18h0"/><circle cx="15" cy="6" r="2.2"/><circle cx="9" cy="12" r="2.2"/><circle cx="17" cy="18" r="2.2"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.5 6.6C3.6 8.5 2 12 2 12s3.6 7 10 7a10.4 10.4 0 0 0 4.3-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
  chev: '<path d="m6 9 6 6 6-6"/>', right: '<path d="m9 6 6 6-6 6"/>', plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  camera: '<path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
  wallet: '<path d="M4 7a2 2 0 0 1 2-2h11v3"/><path d="M4 7v10a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H6a2 2 0 0 1-2-1z"/><circle cx="16" cy="13.5" r="1.2"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18h2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  safe: '<rect x="3" y="4" width="18" height="15" rx="2.5"/><circle cx="12" cy="11.5" r="3"/><path d="M12 8.5v-1M7 19v2M17 19v2"/>',
  cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.6a4.5 4.5 0 0 1-.5 8.9z"/><path d="M12 16v-5M9.8 13l2.2-2.2 2.2 2.2"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5"/><path d="M3.5 4v4.5H8M12 7.5V12l3 2"/>',
  down: '<path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15"/>',
  up: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4.5 19.5h15"/>',
  sheet: '<rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M4 9.5h16M4 15h16M10 9.5v11"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.5 3.1 8 7.5 9.5 4.4-1.5 7.5-5 7.5-9.5V6z"/><path d="m9 12 2.2 2.2L15.2 10"/>',
  coins: '<ellipse cx="9" cy="7.5" rx="5.5" ry="3"/><path d="M3.5 7.5v4.5c0 1.7 2.5 3 5.5 3M3.5 12v4.5c0 1.7 2.5 3 5.5 3"/><ellipse cx="15.5" cy="14" rx="5" ry="2.8"/><path d="M10.5 14v3.7c0 1.5 2.2 2.8 5 2.8s5-1.3 5-2.8V14"/>'
};
IC.cart = IC.bag;                                // the old name of the shopping icon
export const ic = (name, size = 22, sw = 1.9) => '<svg class="ic" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[name] || '') + '</svg>';
export const ico = (name, cls) => '<div class="ico' + (cls ? ' ' + cls : '') + '">' + ic(name, 19) + '</div>';
// A profile picture is kept in the user's record as a small data: image (made in Settings). Anything else is shown as the initial.
export const picOk = s => typeof s === 'string' && s.length < 120000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
const avInner = u => (u && picOk(u.pic) ? '<img src="' + u.pic + '" alt="">' : esc(String((u && u.name) || '?').trim().charAt(0).toUpperCase()));
export const avatar = (u, cls, style) => '<span class="av' + (cls ? ' ' + cls : '') + '"' + (style ? ' style="' + style + '"' : '') + '>' + avInner(u) + '</span>';
export const greeting = () => { const hr = new Date().getHours(); return hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : hr < 21 ? 'Good evening' : 'Good night'; };
// the signed-in user in the header and the sidebar: picture (or initial), name, greeting
export function paintMe(u) {
  if (!u) return; const inner = avInner(u);
  ['#meAv', '#hAv', '#hiAv'].forEach(s => { const el = $(s); if (el && el.innerHTML !== inner) el.innerHTML = inner; });
  $('#meName').textContent = $('#hiN').textContent = u.name; $('#meRole').textContent = u.role === 'Admin' ? 'Admin' : 'Accountant'; $('#hiT').textContent = greeting() + ',';
}

export function toast(msg, bad) { const t = document.createElement('div'); t.className = 'tst' + (bad ? ' e' : ''); t.textContent = msg; $('#toast').appendChild(t); setTimeout(() => t.remove(), bad ? 4500 : 2600); }

// ---------------------------------------------------------------- pages + the Back button
// The app keeps its own list of visited pages and open panels. The browser history only holds a few "guard" steps
// (one is added on each tap, because Chrome ignores history steps made without a tap). A Back press lands on a guard,
// and the app decides what Back means: close the open list → close the top panel → previous page → "press again to exit".
export const pages = {};
export const view = { page: 'dashboard', arg: null };
let guards = 0, lastBack = 0, leaving = false, onShow = null;
const stack = [], trail = [], MAX_GUARDS = 6;
export const setOnShow = f => { onShow = f; };
// softNext(): the next redraw only touches up the page in place (page.soft) instead of rebuilding it — used while the
// user is typing in a list, so the box being typed in and the next tap are never lost.
let soft = false;
export const softNext = () => { soft = true; };
export function render() {
  const p = pages[view.page]; if (!p || $('#app').hidden) return;
  document.body.dataset.page = view.page; { const g = $('#hiT'); if (g) g.textContent = greeting() + ','; }
  if (soft && p.soft) { soft = false; p.soft($('#main')); stack.forEach(L => { if (L.render && !L.el.contains(document.activeElement)) L.set(L.render()); }); return; }
  soft = false;
  const main = $('#main'), keep = document.activeElement && main.contains(document.activeElement) && document.activeElement.dataset.keep, pos = keep ? document.activeElement.selectionStart : 0;
  main.innerHTML = p.render(view.arg);
  if (keep) { const el = main.querySelector('[data-keep="' + keep + '"]'); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) { /* not a text box */ } } }
  $('#title').textContent = p.title; { const ht = $('#hTitle'); if (ht) ht.textContent = p.title; }      // phone: the page's name beside the logo (PC: #title)
  $$('.chips', main).forEach(c => { const on = c.querySelector('.chip.on'); if (on) c.scrollLeft = on.offsetLeft - (c.clientWidth - on.offsetWidth) / 2; });
  $$('[data-nav]').forEach(b => b.classList.toggle('on', b.dataset.nav === view.page));
  stack.forEach(L => { if (L.render && !L.el.contains(document.activeElement)) L.set(L.render()); else if (L.onData) L.onData(); });      // (onData: a form that shows figures of the book brings them up to date)
}
export function showPage(name, arg, isBack) {
  if (!pages[name]) name = 'dashboard';
  const go = () => {
    const was = pages[view.page]; if (was && was.leave && view.page !== name) was.leave();
    if (name === 'dashboard') trail.length = 0; else if (!isBack && view.page !== name) { trail.push(view.page); if (trail.length > 30) trail.shift(); }
    view.page = name; view.arg = arg || null; render(); window.scrollTo(0, 0); if (onShow) onShow(name);
  };
  if (pages[name].gate && !isBack) pages[name].gate(go); else go();
}
acts.nav = el => { closeAll(); showPage(el.dataset.nav || el.dataset.page); };
function arm() { if (!leaving && guards < MAX_GUARDS) { history.pushState({ dh: 'guard' }, ''); guards++; } }
export function initHistory() { history.replaceState({ dh: 'root' }, ''); guards = 0; arm(); document.addEventListener('pointerdown', arm, true); document.addEventListener('keydown', arm, true); }
// What Back does. Returns false when there is nothing left to go back to (the Dashboard, nothing open).
export function goBack() {
  if (openPk) { closePk(); return true; }
  const L = stack[stack.length - 1]; if (L) { closeLayer(L); return true; }
  if (!$('#app').hidden && view.page !== 'dashboard') { showPage(trail.pop() || 'dashboard', null, true); return true; }
  return false;
}
window.addEventListener('popstate', () => {
  if (leaving) return; guards = Math.max(0, guards - 1);
  if (goBack()) return;
  if (Date.now() - lastBack < 2000) { leaving = true; history.go(-(guards + 1)); return; }
  lastBack = Date.now(); toast('Press back again to exit');
});

// ---------------------------------------------------------------- layers: sheets and small dialogs
function openLayer(el, onClose) { $('#layers').appendChild(el); const L = { el, onClose }; stack.push(L); return L; }
export function closeLayer(L) { const i = stack.indexOf(L); if (i < 0) return; stack.splice(i, 1); L.el.remove(); if (L.onClose) L.onClose(); }
export function closeAll() { while (stack.length) closeLayer(stack[stack.length - 1]); }
export const layersOpen = () => stack.length;
acts.close = el => { const L = stack.find(x => x.el === el.closest('.layer')); if (L) closeLayer(L); };
// A panel from the right (phone: full screen). opt.render = function returning the body: it is redrawn when the data changes.
export function sheet(title, body, opt = {}) {
  const el = document.createElement('div'); el.className = 'layer' + (opt.cls ? ' ' + opt.cls : '');
  el.innerHTML = '<div class="sheet" role="dialog" aria-modal="true"><div class="sh-h"><h2></h2>' + (opt.head || '') + '<button class="xbtn" data-a="close" aria-label="Close">✕</button></div><div class="sh-b"></div>' + (opt.foot ? '<div class="ferr" hidden></div><div class="sh-f">' + opt.foot + '</div>' : '') + '</div>';
  $('h2', el).textContent = title;
  const L = openLayer(el, opt.onClose);
  L.body = $('.sh-b', el); L.set = html => { const y = L.body.scrollTop; L.body.innerHTML = html; L.body.scrollTop = y; }; L.close = () => closeLayer(L); L.render = opt.render || null;
  L.set(opt.render ? opt.render() : body);
  el.addEventListener('mousedown', e => { if (e.target === el) L.close(); });
  return L;
}
export function ask(msg, okText = 'OK', danger) {
  return new Promise(res => {
    const el = document.createElement('div'); el.className = 'layer c'; let done = false;
    el.innerHTML = '<div class="dlg" role="alertdialog"><p></p><div class="acts"><button class="btn" data-x="0">Cancel</button><button class="btn ' + (danger ? 'd' : 'p') + '" data-x="1"></button></div></div>';
    $('p', el).textContent = msg; $('[data-x="1"]', el).textContent = okText;
    const L = openLayer(el, () => { if (!done) res(false); });
    el.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b) { done = true; res(b.dataset.x === '1'); closeLayer(L); } else if (e.target === el) closeLayer(L); });
  });
}
// A short list of choices (the + button, "what to do with this").
export function menu(title, items) {
  const L = sheet(title, '<div class="menu">' + items.map((it, i) => '<button class="btn" data-m="' + i + '">' + it[0] + '</button>').join('') + '</div>', { cls: 'bs' });
  L.el.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) { L.close(); items[+b.dataset.m][1](); } });
  return L;
}
// Pick one from a list — with a search box and, when o.add is given, "add what I typed". For places a form's pick box
// does not fit (rows of a list, the Dashboard). o: {title, items: [{id, label, sub, ico, right}] or a function returning them,
// cur, none, search, ph, add: {label, fn(text, done(id))}, onPick(id)}
export function choose(o) {
  const items = () => (typeof o.items === 'function' ? o.items() : o.items) || [];
  const withSearch = o.search !== false && (!!o.add || items().length > 7);
  const L = sheet(o.title, (withSearch ? '<div class="cs"><input class="in" type="search" placeholder="' + h((o.ph || 'Search') + (o.add ? ' or type a new name' : '')) + '" autocomplete="off" enterkeyhint="done" aria-label="Search"></div>' : '') + '<div class="cl"></div>', { cls: withSearch ? 'bs tall' : 'bs' });
  const box = $('.cl', L.el), inp = $('.cs input', L.el), typed = () => (inp ? inp.value.trim() : '');
  const draw = () => {
    const text = typed(), q = text.toLowerCase(), all = items(), found = q ? all.filter(x => (x.label + ' ' + (x.sub || '')).toLowerCase().indexOf(q) >= 0) : all;
    box.innerHTML = (o.none && !q ? '<button type="button" class="it none" data-id="">' + h(o.none) + '</button>' : '') +
      found.slice(0, 300).map(x => '<button type="button" class="it' + (x.id === o.cur ? ' on' : '') + '" data-id="' + h(x.id) + '">' + (x.ico || '') + '<span class="m">' + h(x.label) + (x.sub ? '<small>' + h(x.sub) + '</small>' : '') + '</span>' + (x.right ? '<span class="a">' + x.right + '</span>' : '') + '</button>').join('') +
      (!found.length && !o.add ? '<div class="empty">Nothing found</div>' : '') +
      (o.add && !all.some(x => x.label.toLowerCase() === q) ? '<button type="button" class="it add" data-add="1">' + h(o.add.label) + (text ? ' “' + h(text) + '”' : '') + '</button>' : '');
  };
  const pick = id => { L.close(); o.onPick(id); };
  L.el.addEventListener('click', e => { const it = e.target.closest('.cl .it'); if (!it) return; if (it.dataset.add) o.add.fn(typed(), id => { if (id) pick(id); }); else pick(it.dataset.id); });
  if (inp) {
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); const first = $('.cl .it:not(.none)', L.el); if (first && typed()) first.click(); });
    if (matchMedia('(hover:hover)').matches) inp.focus();          // on a phone the list is shown first; the keyboard comes when the box is tapped
  }
  draw();
  return L;
}

// ---------------------------------------------------------------- forms
// field: {k, label, type: text|num|date|select|pick|check|seg|area|html, half, req, ph, opts, show(v), hint(v), html(v), add:{label, fn(text, v, done)}, none}
let openPk = null;
function closePk() { if (!openPk) return; const { box, sync } = openPk; openPk = null; $('.ls', box).hidden = true; sync(); }
document.addEventListener('mousedown', e => { if (openPk && !openPk.box.contains(e.target)) closePk(); });
const val = (f, v) => (typeof f === 'function' ? f(v) : f);
const optHtml = (opts, cur) => opts.map(o => (o.group ? '<optgroup label="' + h(o.group) + '">' + optHtml(o.items, cur) + '</optgroup>' : '<option value="' + h(o[0]) + '"' + (String(o[0]) === String(cur == null ? '' : cur) ? ' selected' : '') + '>' + h(o[1]) + '</option>')).join('');
export function form(cfg) {
  const v = cfg.values || {}, fields = cfg.fields, byK = {}; fields.forEach(f => { byK[f.k] = f; if (f.side) byK[f.side.k] = { k: f.side.k, type: 'select', sideOf: f.k }; });
  const ctl = f => {
    const k = h(f.k), ph = f.ph ? ' placeholder="' + h(f.ph) + '"' : '';
    switch (f.type) {
      case 'num': return '<input class="in" data-k="' + k + '" inputmode="decimal" autocomplete="off"' + ph + (f.ro ? ' readonly' : '') + '>';
      case 'date': return '<input class="in" data-k="' + k + '" type="date">';
      case 'select': return '<select class="in" data-k="' + k + '"></select>';
      case 'area': return '<textarea class="in" data-k="' + k + '" rows="2"' + ph + '></textarea>';
      case 'check': return '<label class="chk"><input type="checkbox" data-k="' + k + '"> <span>' + h(f.text || '') + '</span></label>';
      case 'seg': return '<div class="seg" data-seg="' + k + '"></div>';
      case 'pick': return '<div class="pk" data-pk="' + k + '"><input class="in" autocomplete="off"' + (f.ph ? ph : ' placeholder="Choose"') + '><button type="button" class="dd" tabindex="-1" aria-label="Show the list"></button><div class="ls" hidden></div></div>';
      case 'html': return '<div data-html="' + k + '"></div>';
      default: return '<input class="in" data-k="' + k + '" type="' + (f.type === 'password' ? 'password' : 'text') + '"' + (f.mode ? ' inputmode="' + f.mode + '"' : '') + (f.max ? ' maxlength="' + f.max + '"' : '') + ' autocomplete="off"' + ph + '>';
    }
  };
  // f.half: true, or a function of the values · f.cls: a class for the field's box ('big' = the amount)
  // f.col (1 | 2): a half-width field kept in the left or the right column · f.dis(v): a tick box that cannot be changed now
  // f.btn { fa, text: '+' | '×', label, show(v) }: a small button at the right of the control (it calls cfg.acts[fa]) — "+" adds a line, "×" removes one
  // f.side { k, opts, label, show(v) }: a small dropdown at the right of the control, with a value of its own (v[side.k]) — the currency beside the amount
  const ctlB = f => (f.btn || f.side ? '<div class="fr">' + ctl(f) + (f.side ? '<select class="in fsd" data-k="' + h(f.side.k) + '" aria-label="' + h(f.side.label || '') + '" title="' + h(f.side.label || '') + '"></select>' : '') +
    (f.btn ? '<button type="button" class="fb' + (f.btn.text === '×' ? ' x' : '') + '" data-fa="' + h(f.btn.fa) + '" aria-label="' + h(f.btn.label) + '" title="' + h(f.btn.label) + '">' + h(f.btn.text) + '</button>' : '') + '</div>' : ctl(f));
  // f.grp: fields that follow each other with the same grp sit together in one tinted panel (what a tick box, or a "+", opened);
  // the panel is not shown while none of its fields is
  const one = f => '<div class="f' + (f.half === true ? ' h' : '') + (f.col ? ' c' + f.col : '') + (f.cls ? ' ' + f.cls : '') + '" data-f="' + h(f.k) + '">' + (f.type === 'check' || f.type === 'html' || !f.label ? '' : '<label></label>') + ctlB(f) + '<div class="hint" hidden></div></div>';
  const body = '<div class="fg">' + fields.map((f, i) => (f.grp && (!i || fields[i - 1].grp !== f.grp) ? '<div class="fp">' : '') + one(f) + (f.grp && (i === fields.length - 1 || fields[i + 1].grp !== f.grp) ? '</div>' : '')).join('') + '</div>';
  const L = sheet(cfg.title, body, { foot: '<button class="btn" data-a="close">Cancel</button><button class="btn p" data-go>' + h(cfg.submit || 'Save') + '</button>', onClose: cfg.onClose });
  const root = L.el, errEl = $('.ferr', root), wrap = k => $('[data-f="' + k + '"]', root), sig = {};
  const F = { v, L, close: () => L.close(), error: m => { errEl.textContent = m || ''; errEl.hidden = !m; }, set: (k, x) => { v[k] = x; put(k); refresh(k); }, refresh: () => refresh(),
    change: (k, x) => { v[k] = x; put(k); changed(k); } };      // as if the user had chosen it: cfg.onChange is told
  const pickOpts = f => val(f.opts, v) || [];
  const pickLabel = f => { const o = pickOpts(f).find(x => x.id === v[f.k]); return o ? o.label : ''; };
  function put(k) {                        // show v[k] in its control
    const f = byK[k], w = wrap(k); if (!f || !w) return;
    if (f.type === 'check') $('input', w).checked = !!v[k];
    else if (f.type === 'pick') $('.pk input', w).value = pickLabel(f);
    else if (f.type === 'select') { /* options carry the value: refresh() */ }
    else if (f.type !== 'seg' && f.type !== 'html') { const el = $('[data-k]', w); if (el && document.activeElement !== el) el.value = v[k] == null ? '' : v[k]; }
  }
  function refresh(changed) {
    fields.forEach(f => {
      const w = wrap(f.k), show = !f.show || f.show(v); w.hidden = !show; if (!show) return;
      const lab = $('label:not(.chk)', w); if (lab) lab.textContent = val(f.label, v) + (val(f.req, v) ? ' *' : '');
      if (f.type === 'check' && typeof f.text === 'function') $('.chk span', w).textContent = f.text(v);
      if (f.type === 'check' && f.dis) { const off = !!f.dis(v); $('input', w).disabled = off; $('.chk', w).classList.toggle('off', off); }
      if (f.btn) $('.fb', w).hidden = !!(f.btn.show && !f.btn.show(v));
      if (f.side) { const el = $('.fsd', w), on = !f.side.show || f.side.show(v), sk = f.side.k; el.hidden = !on; if (on) { const o = val(f.side.opts, v), s = JSON.stringify(o) + '|' + v[sk]; if (sig[sk] !== s) { sig[sk] = s; el.innerHTML = optHtml(o, v[sk]); } } }
      if (typeof f.half === 'function') w.classList.toggle('h', !!f.half(v));
      const hint = $('.hint', w), ht = f.hint ? f.hint(v) : ''; hint.hidden = !ht; if (ht) hint.innerHTML = ht;
      if (f.type === 'select') { const o = val(f.opts, v), s = JSON.stringify(o) + '|' + v[f.k]; if (sig[f.k] !== s) { sig[f.k] = s; const el = $('select', w); el.innerHTML = optHtml(o, v[f.k]); if (el.value !== String(v[f.k] == null ? '' : v[f.k])) v[f.k] = el.value; } }
      else if (f.type === 'seg') { const o = val(f.opts, v), sg = $('.seg', w); sg.innerHTML = o.map(x => '<button type="button" data-v="' + h(x[0]) + '" class="' + (String(x[0]) === String(v[f.k]) ? 'on' : '') + '">' + h(x[1]) + '</button>').join('');
        // a row of pills that does not fit scrolls sideways (the types of an entry): keep the chosen one in sight, and mark the row as having more
        const more = sg.scrollWidth > sg.clientWidth + 2, on = more && $('.on', sg); sg.classList.toggle('ovf', more);
        if (on) { const l = on.getBoundingClientRect().left - sg.getBoundingClientRect().left + sg.scrollLeft; if (l < sg.scrollLeft + 4 || l + on.offsetWidth > sg.scrollLeft + sg.clientWidth - 34) sg.scrollLeft = Math.max(0, l - (sg.clientWidth - on.offsetWidth) / 2); }
        if (more) { sg.classList.toggle('sl', sg.scrollLeft > 4); sg.classList.toggle('se', sg.scrollLeft + sg.clientWidth >= sg.scrollWidth - 4); } }
      else if (f.type === 'html') $('[data-html]', w).innerHTML = f.html(v);
      else if (f.type === 'pick' && changed !== f.k && document.activeElement !== $('.pk input', w)) { if (v[f.k] && !pickOpts(f).some(x => x.id === v[f.k])) v[f.k] = ''; $('.pk input', w).value = pickLabel(f); }
      else if (f.type === 'num' && f.ro) $('[data-k]', w).value = v[f.k] == null ? '' : v[f.k];
    });
  }
  function changed(k) { F.error(''); if (cfg.onChange) cfg.onChange(v, F, k); refresh(k); }
  // the search-or-pick box
  function listPk(box, f, text) {
    const q = String(text || '').trim().toLowerCase(), all = pickOpts(f), items = q ? all.filter(o => (o.label + ' ' + (o.sub || '')).toLowerCase().indexOf(q) >= 0) : all;
    let html = (f.none && !q ? '<button type="button" class="it" data-id="">' + h(f.none) + '</button>' : '') + items.slice(0, 200).map(o => '<button type="button" class="it' + (o.id === v[f.k] ? ' on' : '') + '" data-id="' + h(o.id) + '">' + h(o.label) + (o.sub ? ' <small>— ' + h(o.sub) + '</small>' : '') + '</button>').join('');
    if (!items.length && !f.add) html += '<div class="empty">Nothing found</div>';
    if (f.add) html += '<button type="button" class="it add" data-add="1">' + h(val(f.add.label, v)) + (q && !items.some(o => o.label.toLowerCase() === q) ? ' “' + h(text.trim()) + '”' : '') + '</button>';
    const ls = $('.ls', box); ls.innerHTML = html; ls.hidden = false;
    openPk = { box, sync: () => { $('input', box).value = pickLabel(f); } };
  }
  root.addEventListener('focusin', e => { const box = e.target.closest('.pk'); if (box && e.target.matches('input')) { if (openPk && openPk.box !== box) closePk(); e.target.select(); listPk(box, byK[box.dataset.pk], ''); } });
  root.addEventListener('input', e => {
    const box = e.target.closest('.pk'); if (box) { listPk(box, byK[box.dataset.pk], e.target.value); return; }
    const k = e.target.dataset.k, f = byK[k]; if (!f) return;
    v[k] = f.type === 'check' ? e.target.checked : f.type === 'num' ? (e.target.value.trim() === '' ? '' : parseAmount(e.target.value)) : e.target.value;
    if (f.type !== 'select' && f.type !== 'date' && f.type !== 'check') changed(k);
  });
  root.addEventListener('change', e => { const k = e.target.dataset.k, f = byK[k]; if (f && (f.type === 'select' || f.type === 'date' || f.type === 'check')) { v[k] = f.type === 'check' ? e.target.checked : e.target.value; sig[k] = null; changed(k); } });
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && openPk) { e.stopPropagation(); closePk(); } });
  // a scrolled row of pills fades at the side(s) where there is more
  const edges = sg => { sg.classList.toggle('sl', sg.scrollLeft > 4); sg.classList.toggle('se', sg.scrollLeft + sg.clientWidth >= sg.scrollWidth - 4); };
  root.addEventListener('scroll', e => { if (e.target.classList && e.target.classList.contains('seg')) edges(e.target); }, true);
  root.addEventListener('click', e => {
    const dd = e.target.closest('.pk .dd'); if (dd) { const box = dd.parentElement; if (openPk && openPk.box === box) closePk(); else { if (openPk) closePk(); listPk(box, byK[box.dataset.pk], ''); } return; }
    const it = e.target.closest('.pk .it'); if (it) {
      const box = it.closest('.pk'), f = byK[box.dataset.pk], text = $('input', box).value;
      if (it.dataset.add) { const typed = pickOpts(f).some(o => o.label === text) ? '' : text; closePk(); f.add.fn(typed, v, id => { F.set(f.k, id); changed(f.k); }); return; }
      v[f.k] = it.dataset.id; closePk(); $('input', box).blur(); changed(f.k); return;
    }
    const sg = e.target.closest('.seg button'); if (sg) { const k = sg.parentElement.dataset.seg; v[k] = sg.dataset.v; changed(k); return; }
    if (e.target.closest('[data-go]')) submit(e.target.closest('[data-go]'));
    const fa = e.target.closest('[data-fa]'); if (fa && cfg.acts && cfg.acts[fa.dataset.fa]) cfg.acts[fa.dataset.fa](v, F, fa);
  });
  async function submit(btn) {
    if (btn.disabled) return; closePk();
    for (const f of fields) { if ((f.show && !f.show(v)) || !val(f.req, v)) continue; if (v[f.k] === '' || v[f.k] == null || (f.type === 'num' && !v[f.k])) { F.error((f.type === 'pick' || f.type === 'select' ? 'Choose: ' : 'Enter: ') + val(f.label, v)); const el = $('input,select,textarea', wrap(f.k)); if (el) el.focus(); return; } }
    btn.disabled = true;
    try { const r = await cfg.onSubmit(v, F); if (typeof r === 'string' && r) F.error(r); } catch (e) { console.error(e); F.error(e.message || 'Something went wrong'); }
    btn.disabled = false;
  }
  fields.forEach(f => put(f.k)); refresh();
  if (cfg.focus) { const el = $('[data-k="' + cfg.focus + '"]', root); if (el && !el.closest('[hidden]')) el.focus({ preventScroll: true }); }
  return F;
}

// ---------------------------------------------------------------- small HTML helpers used by the pages
// A figure in a box. Its note (sub), when there is one, is written under the box — not inside it.
export const kpi = (label, value, cls, sub, act) => '<div class="kw"><' + (act ? 'button data-a="' + act + '"' : 'div') + ' class="k"><div class="l">' + label + '</div><div class="v ' + (cls || '') + '">' + value + '</div></' + (act ? 'button' : 'div') + '>' + (sub ? '<div class="kn">' + sub + '</div>' : '') + '</div>';
// A colour for a name, always the same for the same name (cards of investments, projects, and accounts whose brand is not known)
const HUES = ['#2563EB', '#7C3AED', '#0891B2', '#DB2777', '#D97706', '#059669', '#4F46E5', '#DC2626'];
export const hue = s => { let n = 7; s = String(s || ''); for (let i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) >>> 0; return HUES[n % HUES.length]; };
// A card with the name on a coloured strip at the top; under it the amount at the left and the details at the right. A note goes under the card.
// o: {attrs, color, icon, name, tags, amount, amountCls, label, info: [[label, value, cls] or html], note}
export const bcard = o => '<div class="kw"><button class="card tap bc' + (o.cls ? ' ' + o.cls : '') + '" ' + o.attrs + ' style="--c:' + o.color + '"><span class="bh">' + (o.icon ? ic(o.icon, 17) : '') + '<span class="t">' + o.name + '</span>' + (o.tags || '') + '</span>' +
  '<span class="bb"><span class="bl"><b class="' + (o.amountCls || '') + '">' + o.amount + '</b><small>' + o.label + '</small></span><span class="br">' + o.info.map(r => (typeof r === 'string' ? '<span>' + r + '</span>' : '<span class="kl"><span>' + r[0] + '</span><b class="' + (r[2] || '') + '">' + r[1] + '</b></span>')).join('') + '</span></span></button>' +
  (o.note ? '<div class="kn">' + o.note + '</div>' : '') + '</div>';
export const kv = (l, v, cls) => '<div class="kv' + (cls === 'tot' ? ' tot' : '') + '"><span>' + l + '</span><span class="' + (cls && cls !== 'tot' ? cls : '') + '">' + v + '</span></div>';
const PALETTE = ['#059669', '#2563EB', '#7C3AED', '#D97706', '#E11D48', '#0891B2', '#4F46E5', '#6B7280', '#DC2626', '#9CA3AF'];
// A breakdown by category: the total at the top, ONE bar cut into the categories, then one line per category
// (its colour, its name, its share, its amount). The share is of the categories listed, so the lines add up to 100%.
// When the total is not the sum of the lines (income: charges that belong to no category, a project's loss), one last line says so.
export function breakdown(title, map, total, cls, restLabel) {
  const arr = Object.keys(map).map(n => ({ n, a: map[n] })).filter(x => x.a > 0).sort((a, b) => b.a - a.a), sum = arr.reduce((a, c) => a + c.a, 0) || 1;
  const col = i => (i < 9 ? PALETTE[i] : '#9CA3AF'), pct = a => { const p = a / sum * 100; return p >= 99.5 && arr.length > 1 ? '99' : p < 1 ? '<1' : String(Math.round(p)); };
  return '<div class="card bk"><div class="bkh"><span><b>' + h(title) + '</b><small>' + (arr.length ? arr.length + (arr.length === 1 ? ' category' : ' categories') : 'Nothing in this period') + '</small></span>' + (arr.length ? '<span class="bkt"><small>Total</small><b class="' + (cls || '') + '">' + money(total) + '</b></span>' : '') + '</div>' +
    (arr.length ? '<div class="bd bx"><div class="stk" role="img" aria-label="' + h(title) + '">' + arr.map((c, i) => '<i style="flex-grow:' + Math.max(c.a / sum * 1000, 6).toFixed(1) + ';background:' + col(i) + '"></i>').join('') + '</div>' +
      arr.map((c, i) => '<div class="bxr"><i style="background:' + col(i) + '"></i><span class="n">' + h(c.n) + '</span><span class="p">' + pct(c.a) + '%</span><b class="' + (cls || '') + '">' + money(c.a) + '</b></div>').join('') +
      (Math.abs(total - sum) >= 0.005 ? '<div class="bxr adj"><i></i><span class="n">' + h(restLabel || 'Other adjustments') + '</span><b class="' + (total - sum < 0 ? 'neg' : 'pos') + '">' + money(total - sum) + '</b></div>' : '') + '</div>' : '<div class="empty">No data</div>') + '</div>';
}
// period filter: one row of chips per page, remembered on the device
const PERIODS = [['today', 'Today'], ['7d', '7 days'], ['month', 'This month'], ['last_month', 'Last month'], ['3m', '3 months'], ['year', 'This year'], ['last_year', 'Last year'], ['all', 'All'], ['custom', 'Custom']];
const per = JSON.parse(localStorage.getItem('dh_periods') || '{}');
if (!per.prj) per.prj = { p: 'all' };            // Projects start on the whole life of the projects; the others on this month
export function range(key) { const p = per[key] || { p: 'month' }; if (p.p === 'custom') return { from: p.f || '0000-01-01', to: p.t || '9999-12-31' }; return dateRange(p.p); }
export function periodBar(key) {
  const p = per[key] || { p: 'month' };
  return '<div class="bar"><div class="chips">' + PERIODS.map(x => '<button class="chip' + (p.p === x[0] ? ' on' : '') + '" data-a="period" data-key="' + key + '" data-p="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
    (p.p === 'custom' ? '<input type="date" class="in" style="width:150px" value="' + h(p.f || '') + '" data-c="pfrom" data-key="' + key + '"><input type="date" class="in" style="width:150px" value="' + h(p.t || '') + '" data-c="pto" data-key="' + key + '">' : '') + '</div>';
}
const savePer = () => localStorage.setItem('dh_periods', JSON.stringify(per));
acts.period = el => { per[el.dataset.key] = Object.assign({}, per[el.dataset.key], { p: el.dataset.p }); savePer(); more = {}; render(); };
inputs.pfrom = el => { per[el.dataset.key].f = el.value; savePer(); render(); };
inputs.pto = el => { per[el.dataset.key].t = el.value; savePer(); render(); };
// long lists: 50 rows, then "Show more"
let more = {};
export function paged(key, list, rowFn, emptyText) {
  const n = more[key] || 50;
  return '<div class="rows">' + (list.slice(0, n).map(rowFn).join('') || '<div class="empty">' + (emptyText || 'Nothing here yet') + '</div>') + '</div>' + (list.length > n ? '<button class="btn w" style="margin-top:10px" data-a="showMore" data-key="' + key + '">Show more (' + (list.length - n) + ')</button>' : '');
}
acts.showMore = el => { more[el.dataset.key] = (more[el.dataset.key] || 50) + 100; render(); };
// remembered tick boxes / small preferences
export const pref = (k, d) => { const x = localStorage.getItem('dh_pref_' + k); return x === null ? d : x === '1'; };
export const setPref = (k, on) => localStorage.setItem('dh_pref_' + k, on ? '1' : '0');
export { niceDate };
