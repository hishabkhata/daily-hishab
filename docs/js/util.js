// Daily Hishab — small helpers shared by every module (no DOM here, so tests can load it in Node).
export const num = x => { const n = parseFloat(x); return isNaN(n) ? 0 : n; };
export const r2 = x => Math.round(num(x) * 100) / 100;
export const str = x => (x === undefined || x === null ? '' : String(x).trim());
export const lc = x => str(x).toLowerCase();
export const pad = n => (n < 10 ? '0' : '') + n;
export const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
export const ymd = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
let fixedToday = '';
export const setToday = d => { fixedToday = d || ''; };          // tests pin the date; the app never calls this
export const today = () => fixedToday || ymd();
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let lastId = 0;
// Short, unique, roughly time-ordered id. The prefix says what the record is (T = entry, A = account …).
export function uid(prefix = 'X') {
  let t = Date.now(); if (t <= lastId) t = lastId + 1; lastId = t;
  return prefix + t.toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase().padStart(2, '0');
}

// The main currency of the book: every amount is in it unless an account says otherwise. Bangladeshi Taka unless the
// owner chose another one (Settings → Currencies). Inside the book the main currency is still written 'BDT', as it
// always was — only what is shown (the sign, the code, how thousands are grouped) comes from here. Changing it does
// not convert any amount. setMain() is called with the book's setting whenever the book is loaded or changes.
export const MAIN = { code: 'BDT', sym: '৳', name: 'Bangladeshi Taka', lakh: true };
const LAKH = ['BDT', 'INR', 'PKR', 'NPR', 'LKR'];                 // written 1,20,000 — the others 120,000
export function setMain(m) {
  const code = String((m && m.code) || 'BDT').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'BDT';
  let sym = String((m && m.symbol) || (code === 'BDT' ? '৳' : code)).replace(/[<>&"'\\\s]/g, '').slice(0, 4) || code;
  if (/[A-Za-z]$/.test(sym)) sym += '\u00a0';                    // "AED 1,200", not "AED1,200"
  MAIN.code = code; MAIN.sym = sym; MAIN.name = String((m && m.name) || (code === 'BDT' ? 'Bangladeshi Taka' : code)).slice(0, 40); MAIN.lakh = LAKH.indexOf(code) >= 0;
}
// ৳1,20,000.50 (or $120,000.50 …)
export function money(x, sym) {
  const n = r2(x), s = Math.abs(n).toLocaleString(MAIN.lakh ? 'en-IN' : 'en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return (n < 0 ? '−' : '') + (sym === undefined ? MAIN.sym : sym) + s;
}
export function units(x, sym) { return (num(x) < 0 ? '−' : '') + sym + Math.abs(r2(x)).toLocaleString('en-US', { maximumFractionDigits: 2 }); }

// "১২৩.৫০" or "1,200" typed on a phone keypad → 1200
export function parseAmount(v) {
  const s = String(v == null ? '' : v).replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/[,\s\u00a0৳$€£¥₹]/g, '').split(MAIN.sym.trim()).join('');
  return num(s);
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function niceDate(s) { if (!isDate(s)) return s || ''; const p = s.split('-'); return +p[2] + ' ' + MON[+p[1] - 1] + ' ' + p[0]; }
export function shortDate(s) { if (!isDate(s)) return s || ''; const p = s.split('-'); return +p[2] + ' ' + MON[+p[1] - 1]; }

export function dateRange(period, now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate(), D = (a, b, c) => ymd(new Date(a, b, c));
  switch (period) {
    case 'today': return { from: ymd(now), to: ymd(now) };
    case 'yesterday': return { from: D(y, m, d - 1), to: D(y, m, d - 1) };
    case '7d': return { from: D(y, m, d - 6), to: ymd(now) };
    case 'month': return { from: D(y, m, 1), to: D(y, m + 1, 0) };
    case 'last_month': return { from: D(y, m - 1, 1), to: D(y, m, 0) };
    case '3m': return { from: D(y, m - 2, 1), to: ymd(now) };
    case '6m': return { from: D(y, m - 5, 1), to: ymd(now) };
    case 'year': return { from: D(y, 0, 1), to: D(y, 11, 31) };
    case 'last_year': return { from: D(y - 1, 0, 1), to: D(y - 1, 11, 31) };
    default: return { from: '0000-01-01', to: '9999-12-31' };
  }
}
export const byDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.at || '') < (b.at || '') ? 1 : (a.at || '') > (b.at || '') ? -1 : a.id < b.id ? 1 : -1);
export const byDateAsc = (a, b) => -byDateDesc(a, b);
export const sum = (list, f) => r2(list.reduce((t, x) => t + num(f(x)), 0));
