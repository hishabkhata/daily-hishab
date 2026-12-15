// Daily Hishab — everything in the book as the tabs of one Excel file.
//   dataSheets(B, D, o)   the book itself: Summary, Entries, Accounts, People, Loans, Deposits & FDR, Investments, Projects,
//                         Categories, Shopping, EMI plans — read from the entries, as the pages do
//   reportSheet(name, period, root)   one report as a tab: it is read off the report exactly as the app draws it, so a
//                         figure in the Excel file is the figure on the screen
// The file is made by xlsx.js. The button and the form are in pages2.js (acts.xlsx).
import { balances, owed, typeLabel, giftKind, isLive, projectTotals, rateOf } from './ledger.js';
import { cardOverview } from './cards.js';
import { num, r2, MAIN } from './util.js';

const H = v => ({ v, s: 'h' }), Bd = v => ({ v, s: 'b' }), T = v => ({ v, s: 't' }), U = v => ({ v, s: 'u' });
const M = v => ({ v: r2(num(v)), s: 'm' }), MB = v => ({ v: r2(num(v)), s: 'M' }), N = v => ({ v: num(v), s: 'n' }), Dt = v => ({ v: v || '', s: 'd' });
const ACC_KIND = { cash: 'Cash', bank: 'Bank', mfs: 'Mobile banking', wallet: 'Wallet', cc: 'Credit card' };

// o: { today, from, to, period (words), by, book }
export function dataSheets(B, D, o) {
  const all = c => Object.keys(B[c] || {}).map(k => B[c][k]).filter(r => !r.d), nm = (c, id) => { const r = id && B[c] && B[c][id]; return r && !r.d ? r.name : id ? '(deleted)' : ''; };
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || '')), cur = MAIN.code, b = balances(B, D), sheets = [];
  const dateDesc = (x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : (x.at || '') < (y.at || '') ? 1 : (x.at || '') > (y.at || '') ? -1 : x.id < y.id ? 1 : -1);

  // ---- Entries: every entry, the newest first (reversed ones are kept and marked)
  const tx = all('tx').filter(t => t.st !== 'X').sort(dateDesc);
  sheets.push({ name: 'Entries', freeze: 1, filter: true, rows: [['Date', 'Type', 'Description', 'Category', 'Sub-Category', 'Account', 'To account', 'Person', 'Project', 'Investment', 'Amount (' + cur + ')', 'Foreign currency', 'Foreign amount', 'Rate', 'Paid now (' + cur + ')', 'Reference', 'Notes', 'Status', 'Entered by', 'ID'].map(H)]
    .concat(tx.map(t => [Dt(t.date), t.type === 'gift' ? giftKind(t) + ' (' + typeLabel('gift') + ')' + (t.rel ? ' — from interest payable' : '') : typeLabel(t.type) + (t.kind === 'fee' ? ' — fee' : t.kind === 'emi' ? ' — EMI' : t.hold ? ' — kept as payable' : ''), t.desc || '', nm('cat', t.cat), nm('cat', t.sub), nm('acc', t.acc), nm('acc', t.to), nm('ppl', t.person), nm('prj', D.prjOf(t)), nm('inv', t.inv),
      M(t.amt), t.fx ? t.fx.c : '', t.fx ? num(t.fx.a) : '', t.fx ? num(t.fx.r) : t.rate ? num(t.rate) : '', t.type === 'credit_purchase' ? M(t.paid) : '', t.ref || '', t.note || '', t.st === 'R' ? 'Reversed' : isLive(t) ? 'OK' : '', t.by || '', t.id])) });

  // ---- Accounts
  const cards = {}; cardOverview(B, D, o.today).forEach(c => { cards[c.id] = c; });
  const accs = all('acc').sort((x, y) => (x.type === 'cc' ? 1 : 0) - (y.type === 'cc' ? 1 : 0) || byName(x, y)); let tb = 0;
  sheets.push({ name: 'Accounts', freeze: 1, filter: true, rows: [['Account', 'Type', 'Currency', 'Balance', 'Balance in ' + cur, 'Status', 'Card limit', 'Card outstanding', 'Payable this month', 'Payable next month'].map(H)]
    .concat(accs.map(a => { const c = String(a.cur || 'BDT').toUpperCase(), code = c === 'BDT' ? cur : c, bal = D.acc[a.id] || 0, inMain = c === 'BDT' ? bal : bal * rateOf(B, c), k = cards[a.id]; tb += inMain;
      return [a.name, ACC_KIND[a.type] || a.type, code, M(bal), M(inMain), a.st === 'Inactive' ? 'Hidden' : 'Active', k && k.limit ? M(k.limit) : '', k ? M(k.outstanding) : '', k ? M(k.bill.remaining) : '', k ? M(k.bill.next) : '']; }),
    [[Bd('Total'), '', '', '', MB(tb)]]) });

  // ---- People (debts and credits)
  const ppl = all('ppl').sort(byName); let tr = 0, tp = 0;
  sheets.push({ name: 'People', freeze: 1, filter: true, rows: [['Name', 'Kind', 'Contact', 'Owes me (' + cur + ')', 'of which dues', 'of which loans I gave', 'I owe (' + cur + ')', 'of which dues ', 'of which loans I took', 'Net (+ they owe me)'].map(H)]
    .concat(ppl.map(p => { const w = owed(D.ppl[p.id]); tr += w.recv; tp += w.pay; return [p.name, p.type === 'Individual' ? 'Person' : p.type || '', p.contact || '', M(w.recv), M(w.recvDue), M(w.recvLoan), M(w.pay), M(w.payDue), M(w.payLoan), M(w.net)]; }),
    [[Bd('Total'), '', '', MB(tr), '', '', MB(tp), '', '', MB(tr - tp)]]) });

  // ---- Loans
  sheets.push({ name: 'Loans', freeze: 1, filter: true, rows: [['Loan', 'Kind', 'Person', 'Date', 'Amount (' + cur + ')', 'Repaid', 'Left', 'Rate % a year', 'Due date', 'Status'].map(H)]
    .concat(all('loan').sort((x, y) => (x.date || '') < (y.date || '') ? 1 : -1).map(l => { const d = D.loan[l.id] || { paid: 0, status: l.st || 'Active' }, left = d.status === 'Cancelled' ? 0 : Math.max(0, num(l.amount) - d.paid);
      return [l.name, l.type === 'received' ? 'Loan I took' : 'Loan I gave', nm('ppl', l.person), Dt(l.date), M(l.amount), M(d.paid), M(left), l.rate ? num(l.rate) : '', Dt(l.due), d.status]; })) });

  // ---- Deposits & FDR
  const sav = kind => all(kind).sort(byName).map(s => { const d = D[kind][s.id] || { principal: num(s.principal), status: s.st || 'Active' };
    return [s.name, kind === 'fdr' ? 'FDR' : 'Deposit (DPS / savings)', s.bank || '', M(d.principal), s.rate ? num(s.rate) : '', Dt(s.opened), Dt(s.maturity), kind === 'fdr' || d.interest ? M(d.interest || 0) : '', d.status]; });
  sheets.push({ name: 'Deposits & FDR', freeze: 1, filter: true, rows: [['Name', 'Kind', 'Bank', 'Principal (' + cur + ')', 'Rate % a year', 'Opened', 'Maturity', 'Interest received', 'Status'].map(H)].concat(sav('dep'), sav('fdr')) });

  // ---- Investments
  sheets.push({ name: 'Investments', freeze: 1, filter: true, rows: [['Investment', 'Capital (' + cur + ')', 'Gain (valuation)', 'Value', 'Profit received', 'Capital lost', 'Status'].map(H)]
    .concat(all('inv').sort(byName).map(v => { const d = D.inv[v.id] || { cap: 0, profit: 0 }, lost = D.invLoss && D.invLoss[v.id] ? D.invLoss[v.id].amount : 0, closed = v.st === 'Closed';
      return [v.name, M(d.cap), M(closed ? 0 : v.gain), M(closed ? 0 : d.cap + num(v.gain)), M(d.profit), lost ? M(lost) : '', v.st || 'Active']; })) });

  // ---- Projects: in the period of the reports, and since the beginning
  const P = projectTotals(B, D, o.from, o.to), PA = projectTotals(B, D, '0000-01-01', '9999-12-31'), z = { inc: 0, cost: 0, chg: 0 };
  sheets.push({ name: 'Projects', freeze: 2, rows: [[U('In the period: ' + o.period + '. A project\'s income and costs are kept apart from your own; only its net profit counts as income.')],
    ['Project', 'Kind', 'Status', 'Income (period)', 'Costs (period)', 'Charges (period)', 'Profit (period)', 'Income (all time)', 'Costs (all time)', 'Charges (all time)', 'Profit (all time)'].map(H)]
    .concat(all('prj').sort(byName).map(j => { const x = P[j.id] || z, y = PA[j.id] || z; return [j.name, j.type || '', j.st || 'Active', M(x.inc), M(x.cost), M(x.chg), M(x.inc - x.cost - x.chg), M(y.inc), M(y.cost), M(y.chg), M(y.inc - y.cost - y.chg)]; })) });

  // ---- Categories
  const cats = all('cat'), tops = cats.filter(c => !c.parent).sort((x, y) => (x.type < y.type ? 1 : x.type > y.type ? -1 : byName(x, y))), crow = [];
  tops.forEach(c => { crow.push([c.type === 'income' ? 'Income' : 'Expense', c.name, '', num(c.budget) > 0 ? M(c.budget) : '']); cats.filter(s => s.parent === c.id).sort(byName).forEach(s => crow.push([c.type === 'income' ? 'Income' : 'Expense', c.name, s.name, ''])); });
  sheets.push({ name: 'Categories', freeze: 1, filter: true, rows: [['For', 'Category', 'Sub-Category', 'Monthly budget (' + cur + ')'].map(H)].concat(crow) });

  // ---- Shopping: what is still to buy, then what was bought (the newest first)
  const shop = all('shop').sort((x, y) => (x.st === 'P' ? 1 : 0) - (y.st === 'P' ? 1 : 0) || (x.st === 'P' ? ((x.date || '') < (y.date || '') ? 1 : -1) : num(x.sort) - num(y.sort)));
  sheets.push({ name: 'Shopping', freeze: 1, filter: true, rows: [['Item', 'Note', 'Quantity', 'Price', 'Category', 'Sub-Category', 'Status', 'Bought on', 'Price paid for (' + cur + ')'].map(H)]
    .concat(shop.map(i => { const bought = i.st === 'P', t = bought && i.txn ? B.tx[i.txn] : null, gone = t && !isLive(t);
      return [i.name, i.note || '', i.qty === '' || i.qty == null ? '' : String(i.qty), num(i.price) > 0 ? M(i.price) : '', nm('cat', i.cat), nm('cat', i.sub), bought ? (gone ? 'Bought — reversed' : 'Bought') : i.checked ? 'To buy — ticked' : 'To buy', bought ? Dt(i.date) : '', bought && !gone ? M(t ? Math.abs(num(t.amt)) : i.priceBdt) : '']; })) });

  // ---- EMI plans (credit cards)
  const emi = []; Object.keys(cards).forEach(k => cards[k].plans.forEach(p => emi.push([cards[k].name, p.desc || '', Dt(p.date), M(p.principal), N(p.months), N(p.billed), M(p.inst), M(p.remaining), Dt(p.nextDate), Dt(p.lastDate), p.rate ? num(p.rate) : '', M(p.totalInterest), M(p.fee), p.status])));
  if (emi.length) sheets.push({ name: 'EMI plans', freeze: 1, filter: true, rows: [['Card', 'Plan', 'Start', 'Purchase (' + cur + ')', 'Months', 'Billed', 'Each month', 'Remaining', 'Next bill', 'Ends', 'Interest % a year', 'Total interest', 'Fee', 'Status'].map(H)].concat(emi) });

  // ---- Summary, the first tab
  const fx = Object.keys(b.foreign || {}).filter(c => b.foreign[c]);
  const sum = [[T('Daily Hishab' + (o.book ? ' — ' + o.book : ''))], [U('Everything in the book, one tab for each part. Made on this device; nothing was sent anywhere.')], [],
    [Bd('Exported on'), Dt(o.today)], [Bd('Exported by'), o.by || ''], [Bd('Main currency'), cur + (MAIN.name ? ' — ' + MAIN.name : '')], [Bd('Period of the reports'), o.period], [Bd('Number of entries'), N(tx.length)], [],
    [H('Balances as of today'), H(cur)], ['Cash', M(b.cash)], ['Bank & mobile banking', M(b.bankMfs)]].concat(
    b.walletBdt ? [['Wallets in ' + cur, M(b.walletBdt)]] : [], b.otherBdt ? [['Other accounts', M(b.otherBdt)]] : [], [[Bd('Available balance'), MB(b.liquid)]],
    fx.map(c => ['Foreign wallets — ' + c + ' ' + r2(b.foreign[c]) + ' (≈ in ' + cur + ')', M(b.foreign[c] * rateOf(B, c))]),
    [['Deposits', M(b.dep)], ['FDR', M(b.fdr)], ['Investments (valuation)', M(b.inv)], ['Receivable — owed to me', M(b.rec)], ['Payable — I owe', M(-b.pay)]], b.intPay > 0.004 ? [['Interest to give away (kept as payable)', M(-b.intPay)]] : [], [['Credit cards', M(b.cc)], [Bd('Net worth'), MB(b.netWorth)], [],
      [H('Tabs in this file'), H('What is in it')]]);
  return { summary: sum, sheets };
}

// ---------------------------------------------------------------- a report → rows
// The words of an amount as the app writes it ("৳1,20,500", "−৳300", "≈ ৳1,200") → a number; anything else → null.
export function amountOf(text) {
  let s = String(text == null ? '' : text).replace(/ /g, ' ').trim(); if (!s) return null;
  const sym = MAIN.sym.trim(); if (s.indexOf(sym) < 0) return null;
  s = s.replace(/^≈\s*/, '').replace(/^\+/, ''); let neg = false;
  if (/^[−-]/.test(s)) { neg = true; s = s.slice(1).trim(); }
  if (s.indexOf(sym) !== 0) return null; s = s.slice(sym.length).trim();
  if (/^[−-]/.test(s)) { neg = !neg; s = s.slice(1); }
  if (!/^\d[\d,]*(\.\d+)?$/.test(s)) return null;
  const n = Number(s.replace(/,/g, '')); return isFinite(n) ? (neg ? -n : n) : null;
}
const SKIP = 'svg,.av,.ico,.prog,.noprint,i,script,style', clean = s => String(s || '').replace(/[ \s]+/g, ' ').trim();
// the pieces of text of one item, in the order they are read: each piece is the text an element holds directly
function pieces(el, out) {
  out = out || []; let own = '';
  el.childNodes.forEach(n => {
    if (n.nodeType === 3) own += n.nodeValue;
    else if (n.nodeType === 1 && !n.matches(SKIP)) { if (clean(own)) { out.push(clean(own)); } own = ''; pieces(n, out); }
  });
  if (clean(own)) out.push(clean(own));
  return out;
}
// one piece → one or more cells: an amount becomes a number; "a / b" and "a → b" of two amounts become two cells
function cells(list, bold) {
  const out = [];
  list.forEach((p, i) => {
    if (i > 0) p = p.replace(/^·\s*/, '');                 // "৳500 · 40%" → 500 and 40%
    const one = amountOf(p); if (one !== null) { out.push(bold ? MB(one) : M(one)); return; }
    const parts = p.split(/\s(?:\/|→)\s/); if (parts.length === 2 && parts.every(x => amountOf(x) !== null)) { parts.forEach(x => out.push(bold ? MB(amountOf(x)) : M(amountOf(x)))); return; }
    if (i > 0 && /^\d+(\.\d+)?%$/.test(p)) { out.push({ v: p, s: 'p' }); return; }
    if (i > 0 && /^\d[\d,]*$/.test(p)) { out.push(N(Number(p.replace(/,/g, '')))); return; }
    out.push(bold ? Bd(p) : p);
  });
  return out;
}
// root: an element holding the report as the app drew it
export function htmlRows(root) {
  const rows = [], text = el => clean(el.textContent);
  (function walk(el) {
    Array.prototype.forEach.call(el.children, c => {
      if (c.matches(SKIP)) return;
      if (c.matches('.sec, h3, h2, h4')) { const p = pieces(c); if (p.length) { rows.push([]); rows.push(cells(p, true)); } return; }
      if (c.matches('.kw, .kv, .k, .bd, .row, tr, button.card')) { const p = pieces(c); if (p.length) rows.push(cells(p, c.matches('.kv.tot'))); return; }
      if (c.matches('.total')) { const kids = Array.prototype.filter.call(c.children, x => clean(x.textContent)), v = kids.findIndex(x => x.matches('.v'));       // a label, the figure, a line under it
        if (v === 1) { rows.push(cells([text(kids[0]), text(kids[1])], true)); kids.slice(2).forEach(x => rows.push([U(text(x))])); } else kids.forEach(x => rows.push(cells(pieces(x), x.matches('.v')))); rows.push([]); return; }
      if (c.matches('.note, .hint, .empty, .kn, .sm, p')) { const t = text(c); if (t) rows.push([U(t)]); return; }
      if (c.children.length) walk(c); else { const t = text(c); if (t) rows.push([t]); }
    });
  })(root);
  while (rows.length && !rows[0].length) rows.shift();
  return rows.filter((r, i) => r.length || (i > 0 && rows[i - 1].length));       // never two empty rows together
}
export function reportSheet(name, period, root) {
  return { name, freeze: 2, rows: [[T(name)], [U(period)], []].concat(htmlRows(root)) };
}
