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
  if (soft && p.soft) { soft = false; p.soft($('#main')); stack.forEach(L => { if (L.render && !L.el.contains(document.activeElement)) L.set(L.render()); }); return; }
  soft = false;
  const main = $('#main'), keep = document.activeElement && main.contains(document.activeElement) && document.activeElement.dataset.keep, pos = keep ? document.activeElement.selectionStart : 0;
  main.innerHTML = p.render(view.arg);
  if (keep) { const el = main.querySelector('[data-keep="' + keep + '"]'); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) { /* not a text box */ } } }
  $('#title').textContent = p.title;
  $$('.chips', main).forEach(c => { const on = c.querySelector('.chip.on'); if (on) c.scrollLeft = on.offsetLeft - (c.clientWidth - on.offsetWidth) / 2; });
  $$('[data-nav]').forEach(b => b.classList.toggle('on', b.dataset.nav === view.page));
  stack.forEach(L => { if (L.render && !L.el.contains(document.activeElement)) L.set(L.render()); });
}
export function showPage(name, arg, isBack) {
  if (!pages[name]) name = 'dashboard';
  const go = () => {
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
  const el = document.createElement('div'); el.className = 'layer';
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
  const L = sheet(title, '<div class="menu">' + items.map((it, i) => '<button class="btn" data-m="' + i + '">' + it[0] + '</button>').join('') + '</div>');
  L.el.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) { L.close(); items[+b.dataset.m][1](); } });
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
  const v = cfg.values || {}, fields = cfg.fields, byK = {}; fields.forEach(f => { byK[f.k] = f; });
  const ctl = f => {
    const k = h(f.k), ph = f.ph ? ' placeholder="' + h(f.ph) + '"' : '';
    switch (f.type) {
      case 'num': return '<input class="in" data-k="' + k + '" inputmode="decimal" autocomplete="off"' + ph + (f.ro ? ' readonly' : '') + '>';
      case 'date': return '<input class="in" data-k="' + k + '" type="date">';
      case 'select': return '<select class="in" data-k="' + k + '"></select>';
      case 'area': return '<textarea class="in" data-k="' + k + '" rows="2"' + ph + '></textarea>';
      case 'check': return '<label class="chk"><input type="checkbox" data-k="' + k + '"> <span>' + h(f.text || '') + '</span></label>';
      case 'seg': return '<div class="seg" data-seg="' + k + '"></div>';
      case 'pick': return '<div class="pk" data-pk="' + k + '"><input class="in" autocomplete="off"' + (f.ph ? ph : ' placeholder="Search or tap ▼"') + '><button type="button" class="dd" tabindex="-1" aria-label="Show the list">▼</button><div class="ls" hidden></div></div>';
      case 'html': return '<div data-html="' + k + '"></div>';
      default: return '<input class="in" data-k="' + k + '" type="' + (f.type === 'password' ? 'password' : 'text') + '"' + (f.mode ? ' inputmode="' + f.mode + '"' : '') + (f.max ? ' maxlength="' + f.max + '"' : '') + ' autocomplete="off"' + ph + '>';
    }
  };
  const body = '<div class="fg">' + fields.map(f => '<div class="f' + (f.half ? ' h' : '') + '" data-f="' + h(f.k) + '">' + (f.type === 'check' || f.type === 'html' || !f.label ? '' : '<label></label>') + ctl(f) + '<div class="hint" hidden></div></div>').join('') + '</div>';
  const L = sheet(cfg.title, body, { foot: '<button class="btn" data-a="close">Cancel</button><button class="btn p" data-go>' + h(cfg.submit || 'Save') + '</button>', onClose: cfg.onClose });
  const root = L.el, errEl = $('.ferr', root), wrap = k => $('[data-f="' + k + '"]', root), sig = {};
  const F = { v, L, close: () => L.close(), error: m => { errEl.textContent = m || ''; errEl.hidden = !m; }, set: (k, x) => { v[k] = x; put(k); refresh(k); }, refresh: () => refresh() };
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
      const hint = $('.hint', w), ht = f.hint ? f.hint(v) : ''; hint.hidden = !ht; if (ht) hint.innerHTML = ht;
      if (f.type === 'select') { const o = val(f.opts, v), s = JSON.stringify(o) + '|' + v[f.k]; if (sig[f.k] !== s) { sig[f.k] = s; const el = $('select', w); el.innerHTML = optHtml(o, v[f.k]); if (el.value !== String(v[f.k] == null ? '' : v[f.k])) v[f.k] = el.value; } }
      else if (f.type === 'seg') { const o = val(f.opts, v); $('.seg', w).innerHTML = o.map(x => '<button type="button" data-v="' + h(x[0]) + '" class="' + (String(x[0]) === String(v[f.k]) ? 'on' : '') + '">' + h(x[1]) + '</button>').join(''); }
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
export const kpi = (label, value, cls, sub, act) => '<' + (act ? 'button data-a="' + act + '"' : 'div') + ' class="k"><div class="l">' + label + '</div><div class="v ' + (cls || '') + '">' + value + '</div>' + (sub ? '<div class="s">' + sub + '</div>' : '') + '</' + (act ? 'button' : 'div') + '>';
export const kv = (l, v, cls) => '<div class="kv' + (cls === 'tot' ? ' tot' : '') + '"><span>' + l + '</span><span class="' + (cls && cls !== 'tot' ? cls : '') + '">' + v + '</span></div>';
const PALETTE = ['#059669', '#2563EB', '#7C3AED', '#D97706', '#E11D48', '#0891B2', '#4F46E5', '#6B7280', '#DC2626', '#9CA3AF'];
export function breakdown(title, map, total, cls) {
  const arr = Object.keys(map).map(n => ({ n, a: map[n] })).filter(x => x.a > 0).sort((a, b) => b.a - a.a), max = arr.length ? arr[0].a : 1;
  return '<div class="card"><h3>' + h(title) + '</h3>' + (arr.length ? arr.map((c, i) => '<div class="bd"><div class="h"><span>' + h(c.n) + '</span><span class="b ' + (cls || '') + ' nw">' + money(c.a) + ' <span class="mut sm">(' + (total ? Math.round(c.a / total * 100) : 0) + '%)</span></span></div><div class="prog"><i style="width:' + Math.round(c.a / max * 100) + '%;background:' + PALETTE[i % 10] + '"></i></div></div>').join('') : '<div class="empty">No data</div>') + '</div>';
}
// period filter: one row of chips per page, remembered on the device
const PERIODS = [['today', 'Today'], ['7d', '7 days'], ['month', 'This month'], ['last_month', 'Last month'], ['3m', '3 months'], ['year', 'This year'], ['last_year', 'Last year'], ['all', 'All'], ['custom', 'Custom']];
const per = JSON.parse(localStorage.getItem('dh_periods') || '{}');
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
  return '<div class="rows">' + (list.slice(0, n).map(rowFn).join('') || '<div class="empty">' + (emptyText || 'Nothing here yet') + '</div>') + '</div>' + (list.length > n ? '<button class="btn w" style="margin-top:10px" data-a="more" data-key="' + key + '">Show more (' + (list.length - n) + ')</button>' : '');
}
acts.more = el => { more[el.dataset.key] = (more[el.dataset.key] || 50) + 100; render(); };
// remembered tick boxes / small preferences
export const pref = (k, d) => { const x = localStorage.getItem('dh_pref_' + k); return x === null ? d : x === '1'; };
export const setPref = (k, on) => localStorage.setItem('dh_pref_' + k, on ? '1' : '0');
export { niceDate };
