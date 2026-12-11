// Daily Hishab — share as a picture: a person's account, one entry (a receipt), a shopping purchase.
// A Share button draws the page as a picture and hands it to the phone's share menu (WhatsApp, Messenger, …) or saves
// it. Nothing leaves the device except the picture the user sends: there is no server and no link.
//   · A person's account is drawn AS ITS PAGE LOOKS in the app — the two boxes, the balance, the open loans and the
//     statement rows, in the same words — without the buttons and the hints. A line at the foot says who shared it.
//   · A receipt (one entry, a shopping purchase) is written for both readers, with names.
//   · None of them carries the private Notes or the categories. A long list is drawn on several pictures (pages).
// How it is built: statementData / docEntry / docShop say what a picture holds (no drawing); renderPage draws the
// person's page, render draws a receipt; openShare shows the picture with Share… / Save picture.
import { S, getD, get, list, setting } from './store.js';
import { standing, personStatement, typeLabel, isLive, IN_TYPES, symOf, accCur } from './ledger.js';
import { user, autoDesc } from './actions.js';
import { money, units, num, r2, today, isDate, shortDate } from './util.js';
import { ICON } from './pages.js';            // (pages.js loads this file too: ICON is only read when a picture is drawn)
import { acts, sheet, toast, h, ic, $ } from './ui.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dmy = s => { if (!isDate(s)) return s || ''; const p = s.split('-'); return +p[2] + ' ' + MON[+p[1] - 1] + ' ' + p[0]; };
const myName = () => (user() && user().name && user().name !== 'system' ? user().name : '') || (setting('book') || {}).name || 'Me';
const nameOf = (coll, id) => (id && get(coll, id) ? get(coll, id).name : '');
// what an entry is, said so that both sides read it the same way ({t} = the other person)
const WHAT = { make_payment: 'Payment to {t}', receive_payment: 'Payment from {t}', credit_purchase: 'Bought on credit from {t}', add_payable: 'Due to {t}', add_receivable: 'Due from {t}',
  loan_given: 'Loan to {t}', loan_received: 'Loan from {t}', loan_repay_received: 'Loan repaid by {t}', loan_repay_paid: 'Loan repaid to {t}', settlement: 'Net settlement',
  expense: 'Paid to {t}', income: 'Received from {t}', advance_payment: 'Advance to {t}', pay_bill: 'Bill paid to {t}', profit_received: 'Profit from {t}', new_investment: 'Investment with {t}', capital_withdrawal: 'Capital back from {t}' };
// …and when no person is on the entry
const PLAIN = { expense: 'Expense', income: 'Income', credit_purchase: 'Bought on credit', transfer: 'Transfer', make_payment: 'Payment made', receive_payment: 'Payment received', advance_payment: 'Advance payment', pay_bill: 'Bill paid' };
const whatOf = (t, them) => (them && WHAT[t.type] ? WHAT[t.type].replace('{t}', them) : PLAIN[t.type] || typeLabel(t.type));
// The title of an entry: what the user typed in Description. A description the app wrote by itself ("Loan Given: Dhar",
// "Make Payment") is my side's wording, so the loan's own name — or the neutral wording — is used instead.
const titleOf = (t, what) => (t.desc && t.desc !== autoDesc(t) && t.desc !== typeLabel(t.type) ? t.desc : (t.link && (get('loan', t.link) || get('dep', t.link) || get('fdr', t.link) || {}).name) || what);

// ---------------------------------------------------------------- 1. a person's account — as its page shows it
// The same figures and the same words as the person's page (pages.js, acts.party): Receivable / Payable, the balance,
// the open loans, and the statement rows, the newest first.
export function statementData(personId) {
  const B = S.B, D = getD(), p = get('ppl', personId); if (!p) return null;
  const s = standing(B, D, personId), them = p.name;
  const rows = personStatement(B, D, personId).reverse().map(x => { const t = x.t, ch = r2(x.dA - x.dL), tags = [];
    if (x.over > 0.004) tags.push({ t: money(x.over) + (x.over < Math.abs(num(t.amt)) - 0.004 ? ' beyond the dues' : ' not from dues') + ' · a payment, not a loan', c: 'o' });
    tags.push({ t: x.net > 0 ? 'owes you ' + money(x.net) : x.net < 0 ? 'you owe ' + money(-x.net) : 'settled', c: x.net > 0 ? 'g' : x.net < 0 ? 'rd' : '' });
    return { icon: ICON[t.type] || ['book', 'n'], title: t.desc || typeLabel(t.type), sub: typeLabel(t.type) + (x.dA ? ' · receivable ' + (x.dA > 0 ? '+' : '') + money(x.dA) : '') + (x.dL ? ' · payable ' + (x.dL > 0 ? '+' : '') + money(x.dL) : ''),
      tags, amount: ch ? (ch > 0 ? '+' : '−') + money(Math.abs(ch)) : money(Math.abs(num(t.amt))), tone: ch > 0 ? 'in' : ch < 0 ? 'out' : '', date: shortDate(t.date) + ' ' + String(t.date).slice(0, 4), net: x.net }; });
  return { me: myName(), them, date: today(), recv: s.recv, pay: s.pay, net: s.net,
    netText: s.net > 0 ? them + ' owes you (আপনার পাওনা)' : s.net < 0 ? 'You owe ' + them + ' (আপনার দেনা)' : 'Settled (মিটে গেছে)',
    loans: s.loans.map(l => ({ name: l.name, sub: l.type === 'given' ? 'Loan you gave' : 'Loan you took', left: l.left, given: l.type === 'given' })), rows };
}
export function docStatement(personId) {
  const d = statementData(personId); if (!d) return null;
  return { page: d, data: d, file: 'Statement ' + d.them + ' ' + d.date, share: d.them + ' — ' + (d.net > 0 ? d.them + ' owes ' + d.me + ' ' + money(d.net) : d.net < 0 ? d.me + ' owes ' + d.them + ' ' + money(-d.net) : 'settled') + ' · ' + dmy(d.date),
    intro: 'The page as you see it — the balance, the open loans and the statement — without the buttons. Your notes are not in it.' };
}

// ---------------------------------------------------------------- 2. one entry: a receipt
export function docEntry(id) {
  const B = S.B, D = getD(), t = B.tx[id]; if (!t || t.d) return null;
  const me = myName(), them = nameOf('ppl', t.person), what = whatOf(t, them), title = titleOf(t, what), a = t.type === 'settlement' ? num(t.net) : Math.abs(num(t.amt)), into = num(t.amt) > 0 || IN_TYPES.indexOf(t.type) >= 0;
  const rows = [{ k: 'Date', v: dmy(t.date) }];
  if (title !== what) rows.push({ k: 'For', v: title });
  rows.push({ k: 'Type', v: what + (t.so ? ' · set-off, no cash' : '') });
  if (them) rows.push({ k: into ? 'From' : 'To', v: them }, { k: into ? 'To' : 'From', v: me }); else rows.push({ k: 'Recorded by', v: me });
  if (t.type === 'transfer') { rows.push({ k: 'From account', v: nameOf('acc', t.acc) }, { k: 'To account', v: nameOf('acc', t.to) }); if (t.fx || t.rate) rows.push({ k: 'Arrived', v: units(num(t.recv), symOf(B, accCur(B, t.to)).trim()) }); }
  else if (t.acc) rows.push({ k: into ? 'Received into' : 'Paid from', v: nameOf('acc', t.acc) });
  else if (t.so) rows.push({ k: 'Paid by', v: 'Set-off — no money moved' });
  if (t.fx && t.fx.c && t.type !== 'credit_purchase') rows.push({ k: 'In ' + t.fx.c, v: units(t.fx.a, symOf(B, t.fx.c).trim()) + '  ·  1 ' + t.fx.c + ' = ' + money(t.fx.r) });
  if (t.type === 'credit_purchase') { const paid = Math.min(num(t.paid), a); rows.push({ k: 'Paid then', v: money(paid) }, { k: 'Still owed for it', v: money(r2(a - paid)), c: a - paid > 0 ? 'neg' : '' }); }
  if (t.link && get('loan', t.link) && D.loan[t.link]) { const l = get('loan', t.link); rows.push({ k: 'Loan', v: l.name }, { k: 'Left of the loan now', v: money(r2(num(l.amount) - D.loan[t.link].paid)) }); }
  if (num(t.fee) > 0) rows.push({ k: 'Service fee', v: money(t.fee) });
  if (t.ref && t.ref !== t.batch) rows.push({ k: 'Reference', v: t.ref });
  const parts = t.grp ? list('tx').filter(o => o.grp === t.grp && !o.d && o.kind !== 'fee' && isLive(o)) : [], tot = parts.reduce((s, o) => s + Math.abs(num(o.amt)), 0);
  const blocks = [{ type: 'banner', big: money(a), text: title + (t.st === 'R' ? '  ·  REVERSED' : ''), tone: t.st === 'R' ? 'neg' : into ? 'pos' : '' }, { type: 'kv', title: 'Details', rows }];
  if (parts.length > 1) blocks.push({ type: 'kv', title: t.so ? 'Set-off of ' + money(tot / 2) + ' — no money moved' : 'One payment of ' + money(tot) + ' — its parts', rows: parts.map(o => ({ k: whatOf(o, nameOf('ppl', o.person)), ks: o.id === id ? 'this receipt' : '', v: money(Math.abs(num(o.amt))) })) });
  return { file: 'Receipt ' + title + ' ' + t.date, share: 'Receipt — ' + title + ' · ' + money(a) + ' · ' + dmy(t.date), data: { me, them, what, title, amount: a, rows },
    intro: 'A receipt of this entry: the date, what it was for, who paid whom, the amount and the account. Your notes and the category are not in it.',
    kicker: 'রসিদ  ·  RECEIPT', title: what, sub: dmy(t.date) + '  ·  recorded by ' + me, top: blocks, table: null, bottom: [] };
}

// ---------------------------------------------------------------- 3. a shopping purchase (one checkout)
export function docShop(batchId) {
  const b = get('shopb', batchId); if (!b) return null;
  const me = myName(), them = nameOf('ppl', b.person), items = list('shop').filter(i => i.batch === b.id && i.st === 'P').sort((x, y) => num(x.sort) - num(y.sort)), rate = num(b.rate) || 1;
  const gone = i => { const t = S.B.tx[i.txn]; return !t || !isLive(t); }, price = i => r2(num(i.priceBdt) + num(i.disc) * rate);
  const live = items.filter(i => !gone(i)), gross = r2(live.reduce((s, i) => s + price(i), 0)), disc = r2(live.reduce((s, i) => s + num(i.disc) * rate, 0)), total = r2(gross - disc), paid = r2(live.reduce((s, i) => s + num(i.paidBdt), 0)), due = r2(total - paid);
  const sums = [];
  if (disc > 0) sums.push({ k: 'Subtotal', v: money(gross) }, { k: 'Discount', v: '− ' + money(disc) });
  sums.push({ k: 'Total', v: money(total), big: 1 });
  if (paid > 0) sums.push({ k: 'Paid' + (b.acc && nameOf('acc', b.acc) ? ' — ' + nameOf('acc', b.acc) : ''), v: money(paid), c: 'pos' });
  if (due > 0) sums.push({ k: 'Still owed' + (them ? ' to ' + them : ''), v: money(due), c: 'neg' });
  if (num(b.feeBdt) > 0) sums.push({ k: 'Service fee', v: money(b.feeBdt) });
  if (b.cur && b.cur !== 'BDT') sums.push({ k: 'Paid in ' + b.cur, v: '1 ' + b.cur + ' = ' + money(rate) });
  if (b.emi) sums.push({ k: 'Payment', v: 'On EMI (credit card)' });
  if (b.ref) sums.push({ k: 'Reference', v: b.ref });
  return { file: 'Shopping ' + (them ? them + ' ' : '') + b.date, share: 'Shopping — ' + (them ? them + ' · ' : '') + dmy(b.date) + ' · ' + items.length + (items.length === 1 ? ' item' : ' items') + ' · ' + money(total), data: { me, them, total, paid, due, disc, items: items.length },
    intro: 'The receipt of this purchase: every item with its price, the discount, the total, what was paid and what is still owed. Your notes and the categories are not in it.',
    kicker: 'কেনাকাটা  ·  SHOPPING RECEIPT', title: them ? 'Bought from ' + them : 'Shopping', sub: dmy(b.date) + '  ·  ' + items.length + (items.length === 1 ? ' item' : ' items') + '  ·  ' + me,
    top: [{ type: 'banner', big: money(total), text: b.type === 'paid' ? 'Fully paid' : b.type === 'credit' ? 'On credit — ' + money(due) + ' still owed' : 'Partly paid — ' + money(due) + ' still owed', tone: due > 0 ? 'neg' : 'pos' }],
    table: { title: 'Items', again: 'Items', empty: 'No items',
      cols: [{ label: '#', w: 40 }, { label: 'Item', flex: 1 }, { label: 'Price', w: 130, a: 'right' }],
      rows: items.map((i, n) => [{ t: String(n + 1), c: 't2', mid: 1 }, { t: i.name, s: [i.qty ? 'Qty ' + i.qty : '', gone(i) ? 'reversed — not in the total' : ''].filter(Boolean).join(' · '), mid: !(i.qty || gone(i)) }, { t: money(price(i)), mid: 1, c: gone(i) ? 't3' : '' }]) },
    bottom: [{ type: 'kv', title: 'Summary', rows: sums }] };
}

// ---------------------------------------------------------------- drawing
const W = 720, PAD = 28, IN = W - 2 * PAD, SCALE = 2, MAXH = 2300, ROW = 58;       // logical px; a picture is 1440 px wide
const C = { bg: '#F3F5F8', card: '#FFFFFF', line: '#EDF0F4', tx: '#0F1B2D', t2: '#5B6676', t3: '#9AA4B2', pos: '#059669', neg: '#DC2626', posBg: '#ECFDF5', negBg: '#FEF2F2', b1: '#01452E', b2: '#0B7A55' };
const col = c => C[c] || C.tx;
const fam = () => getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
function tools(ctx) {
  const font = (px, w) => { ctx.font = (w || 400) + ' ' + px + 'px ' + fam(); };
  const fit = (s, max) => { s = String(s == null ? '' : s); if (ctx.measureText(s).width <= max) return s; let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ctx.measureText(s.slice(0, m) + '…').width <= max) lo = m; else hi = m - 1; } return s.slice(0, lo).trimEnd() + '…'; };
  const text = (s, x, y, o) => { o = o || {}; font(o.px || 14, o.w); ctx.fillStyle = o.c || C.tx; ctx.textAlign = o.a || 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(o.max ? fit(s, o.max) : String(s), x, y); };
  const width = (s, px, w) => { font(px, w); return ctx.measureText(String(s)).width; };
  const box = (x, y, w, hh, r, fill) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r); ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
  const rule = (x, y, w) => { ctx.fillStyle = C.line; ctx.fillRect(x, y, w, 1); };
  return { text, width, box, rule };
}
// Every block says how tall it is (h) and draws itself at y.
const HEAD = { first: 138, next: 92 };
const bHead = (d, first) => ({ h: first ? HEAD.first : HEAD.next, draw: (ctx, T, y) => { const hh = first ? HEAD.first : HEAD.next, g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, C.b1); g.addColorStop(1, C.b2); ctx.fillStyle = g; ctx.fillRect(0, y, W, hh);
  T.text(d.kicker, PAD, y + 34, { px: 12, w: 700, c: 'rgba(255,255,255,.72)' }); T.text('Daily Hishab', W - PAD, y + 34, { px: 12, w: 600, c: 'rgba(255,255,255,.72)', a: 'right' });
  T.text(d.title, PAD, y + (first ? 76 : 68), { px: first ? 30 : 22, w: 700, c: '#fff', max: IN - (first ? 0 : 150) });
  if (first) T.text(d.sub, PAD, y + 108, { px: 14, c: 'rgba(255,255,255,.86)', max: IN }); else T.text('continued', W - PAD, y + 68, { px: 13, c: 'rgba(255,255,255,.8)', a: 'right' }); } });
const bBoxes = b => ({ h: 20 + 92, draw: (ctx, T, y) => { const bw = (IN - 12) / 2; y += 20;
  [[b.a, PAD], [b.b, PAD + bw + 12]].forEach(k => { T.box(k[1], y, bw, 92, 16, C.card); T.text(k[0][0], k[1] + 18, y + 34, { px: 13, c: C.t2, max: bw - 36 }); T.text(k[0][1], k[1] + 18, y + 70, { px: 26, w: 700, c: col(k[0][2]), max: bw - 36 }); }); } });
const bBanner = b => ({ h: 12 + 84, draw: (ctx, T, y) => { y += 12; T.box(PAD, y, IN, 84, 16, b.tone === 'pos' ? C.posBg : b.tone === 'neg' ? C.negBg : C.card);
  T.text(b.big, W / 2, y + 38, { px: 26, w: 700, c: b.tone ? col(b.tone) : C.tx, a: 'center', max: IN - 36 }); T.text(b.text, W / 2, y + 64, { px: 14, c: b.tone === 'pos' ? '#065F46' : b.tone === 'neg' ? '#991B1B' : C.t2, a: 'center', max: IN - 36 }); } });
// a card of lines: label (with a small line under it) on the left, value on the right
const kvH = r => (r.ks || r.vs ? 54 : 44);
const bKv = b => ({ h: 16 + 46 + b.rows.reduce((s, r) => s + kvH(r), 0) + 8, draw: (ctx, T, y) => { y += 16; T.box(PAD, y, IN, 46 + b.rows.reduce((s, r) => s + kvH(r), 0) + 8, 16, C.card); T.text(b.title, PAD + 18, y + 30, { px: 13, w: 700, c: C.t2, max: IN - 36 });
  let yy = y + 46; b.rows.forEach(r => { const two = r.ks || r.vs, vw = Math.min(IN - 36 - 110, T.width(r.v, r.big ? 18 : 15, 700)); T.rule(PAD + 18, yy, IN - 36);
    T.text(r.k, PAD + 18, yy + (two ? 24 : 28), { px: r.big ? 16 : two ? 15 : 14, w: r.big || two ? 600 : 400, c: two || r.big ? C.tx : C.t2, max: IN - 36 - vw - 16 }); if (r.ks) T.text(r.ks, PAD + 18, yy + 43, { px: 12.5, c: C.t2, max: IN - 36 - vw - 16 });
    T.text(r.v, W - PAD - 18, yy + (two ? 26 : 28), { px: r.big ? 18 : 15, w: 700, c: r.c ? col(r.c) : C.tx, a: 'right', max: IN - 36 - 110 }); if (r.vs) T.text(r.vs, W - PAD - 18, yy + 43, { px: 12, c: C.t3, a: 'right' });
    yy += kvH(r); }); } });
// a table: its columns (w = fixed width, flex = takes the rest, a = alignment) and its rows of cells {t, s (small line), c, w, px, mid}
const bTable = (tb, rows, first) => { const inner = IN - 36, fixed = tb.cols.reduce((s, c) => s + (c.w || 0), 0), xs = []; let x = PAD + 18;
  tb.cols.forEach(c => { const w = c.w || inner - fixed; xs.push({ x: c.a === 'right' ? x + w : x, w: w - 10, a: c.a || 'left' }); x += w; });
  return { h: 16 + 62 + Math.max(1, rows.length) * ROW + 10, draw: (ctx, T, y) => { y += 16; T.box(PAD, y, IN, 62 + Math.max(1, rows.length) * ROW + 10, 16, C.card);
    T.text(first ? tb.title : tb.again, PAD + 18, y + 28, { px: 13, w: 700, c: C.t2 }); tb.cols.forEach((c, i) => T.text(c.label, xs[i].x, y + 52, { px: 11.5, w: 600, c: C.t3, a: xs[i].a }));
    rows.forEach((r, n) => { const yy = y + 62 + n * ROW; T.rule(PAD + 18, yy, inner);
      r.forEach((cell, i) => { const one = cell.mid || !cell.s; T.text(cell.t, xs[i].x, yy + (one ? 34 : 26), { px: cell.px || 14.5, w: cell.w || 600, c: cell.c ? col(cell.c) : C.tx, a: xs[i].a, max: xs[i].w }); if (cell.s && !cell.mid) T.text(cell.s, xs[i].x, yy + 44, { px: 12, c: C.t2, a: xs[i].a, max: xs[i].w }); }); });
    if (!rows.length) T.text(tb.empty || '', W / 2, y + 62 + 34, { px: 13, c: C.t3, a: 'center' }); } }; };
const bFoot = (page, pages) => ({ h: 54, draw: (ctx, T, y) => { T.text('Made with Daily Hishab' + (pages > 1 ? '  ·  page ' + page + ' of ' + pages : ''), W / 2, y + 32, { px: 12, c: C.t3, a: 'center' }); } });
const block = b => (b.type === 'boxes' ? bBoxes(b) : b.type === 'banner' ? bBanner(b) : bKv(b));
// Draw a document: the top blocks on the first picture, the table split over as many pictures as it needs (each stays
// under MAXH), the bottom blocks after its last row. One canvas a page.
export function render(d) {
  const top = d.top.map(block), bottom = d.bottom.map(block), hTop = top.reduce((s, b) => s + b.h, 0), hBot = bottom.reduce((s, b) => s + b.h, 0), rows = d.table ? d.table.rows : [], pagesRows = [];
  if (d.table) { const cap1 = Math.max(6, Math.floor((MAXH - HEAD.first - hTop - 88 - 54) / ROW)), capN = Math.floor((MAXH - HEAD.next - 88 - 54) / ROW); let i = 0; do { const n = pagesRows.length ? capN : cap1; pagesRows.push(rows.slice(i, i + n)); i += n; } while (i < rows.length); } else pagesRows.push(null);
  return pagesRows.map((pr, k) => { const first = k === 0, last = k === pagesRows.length - 1;
    const bl = [bHead(d, first)].concat(first ? top : [], pr ? [bTable(d.table, pr, first)] : [], last ? bottom : [], [bFoot(k + 1, pagesRows.length)]), H = bl.reduce((s, b) => s + b.h, 0) + (pr ? 0 : 12);
    const cv = document.createElement('canvas'); cv.width = W * SCALE; cv.height = H * SCALE; const ctx = cv.getContext('2d'); ctx.scale(SCALE, SCALE); ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const T = tools(ctx); let y = 0; bl.forEach(b => { b.draw(ctx, T, y); y += b.h; }); return cv; });
}
// ---------------------------------------------------------------- drawing a person's page (phone-wide, like the app)
const PW = 400, PP = 14, PIN = PW - 2 * PP, PSCALE = 3, PMAXH = 2300;        // logical px; the picture is 1200 px wide
const K = { sf: '#FFFFFF', sa: '#F7F9FB', bd: '#E3E7EC', bl: '#EDF0F4', tx: '#0F1B2D', t2: '#5B6676', t3: '#9AA4B2', ok: '#059669', okd: '#047857', okl: '#ECFDF5', okb: '#D1FAE5', rd: '#DC2626', rl: '#FEF2F2', rb: '#FEE2E2', rdd: '#991B1B' };
const TILE = { g: ['#ECFDF5', '#047857'], rd: ['#FEF2F2', '#DC2626'], bl: ['#EFF6FF', '#2563EB'], o: ['#FFF7E6', '#B45309'], vi: ['#F5F3FF', '#6D28D9'], n: ['#EDF0F4', '#5B6676'] };
const TAG = { g: ['#ECFDF5', '#047857'], rd: ['#FEF2F2', '#DC2626'], o: ['#FFFBEB', '#B45309'], '': ['#EDF0F4', '#5B6676'] };
// an icon of the app (ui.js) on the canvas: its SVG shapes are read and stroked
function drawIcon(ctx, name, x, y, size, color) {
  const svg = ic(name, 24), num2 = (m, k) => { const r = new RegExp('\\b' + k + '="([^"]*)"').exec(m); return r ? parseFloat(r[1]) : 0; };
  ctx.save(); ctx.translate(x, y); ctx.scale(size / 24, size / 24); ctx.strokeStyle = color; ctx.lineWidth = 1.9; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  (svg.match(/<(path|circle|rect)\b[^>]*>/g) || []).forEach(el => {
    if (el.indexOf('<path') === 0) { const d = /\bd="([^"]*)"/.exec(el); if (d) ctx.stroke(new Path2D(d[1])); }
    else if (el.indexOf('<circle') === 0) { ctx.beginPath(); ctx.arc(num2(el, 'cx'), num2(el, 'cy'), num2(el, 'r'), 0, Math.PI * 2); ctx.stroke(); }
    else { const X = num2(el, 'x'), Y = num2(el, 'y'), w = num2(el, 'width'), hh = num2(el, 'height'), r = Math.min(num2(el, 'rx'), w / 2, hh / 2); ctx.beginPath(); ctx.moveTo(X + r, Y); ctx.arcTo(X + w, Y, X + w, Y + hh, r); ctx.arcTo(X + w, Y + hh, X, Y + hh, r); ctx.arcTo(X, Y + hh, X, Y, r); ctx.arcTo(X, Y, X + w, Y, r); ctx.closePath(); ctx.stroke(); } });
  ctx.restore();
}
function renderPage(d) {
  const probe = document.createElement('canvas').getContext('2d'), M = tools(probe);
  const tagW = t => M.width(t.t, 10.5, 600) + 12, aW = r => Math.max(100, Math.ceil(Math.max(M.width(r.amount, 14, 700), M.width(r.date, 11, 400))) + 24);
  // a row: one line of tags when they fit beside each other, else one under the other
  const lay = r => { const textW = PIN - 58 - aW(r) - 10, oneLine = r.tags.reduce((s, t) => s + tagW(t), 0) + 5 * (r.tags.length - 1) <= textW; return { textW, oneLine, h: 76 + (oneLine ? 0 : 21 * (r.tags.length - 1)) }; };
  const stroke = (ctx, x, y, w, hh, r, c) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r); ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.strokeStyle = c; ctx.lineWidth = 1; ctx.stroke(); };
  const tile = (ctx, T, x, y, icon) => { const c = TILE[icon[1]] || TILE.n; T.box(x, y, 38, 38, 12, c[0]); drawIcon(ctx, icon[0], x + 9.5, y + 9.5, 19, c[1]); };
  const head = first => ({ h: 56, draw: (ctx, T, y) => { T.text(d.them, PP + 2, y + 35, { px: 17, w: 700, max: PIN - 110 }); T.text(first ? dmy(d.date) : 'continued', PW - PP - 2, y + 34, { px: 12, c: K.t2, a: 'right' }); ctx.fillStyle = K.bd; ctx.fillRect(0, y + 55, PW, 1); } });
  const top = [{ h: 12 + 62, draw: (ctx, T, y) => { const w = (PIN - 10) / 2; y += 12; [['Receivable (পাওনা)', money(d.recv), K.ok, PP], ['Payable (দেনা)', money(d.pay), K.rd, PP + w + 10]].forEach(k => { T.box(k[3], y, w, 62, 14, K.sa); T.text(k[0], k[3] + 14, y + 24, { px: 11.5, w: 600, c: K.t2, max: w - 28 }); T.text(k[1], k[3] + 14, y + 48, { px: 18, w: 700, c: k[2], max: w - 28 }); }); } },
    { h: 12 + 68, draw: (ctx, T, y) => { const up = d.net >= 0; y += 12; T.box(PP, y, PIN, 68, 10, up ? K.okl : K.rl); stroke(ctx, PP + 0.5, y + 0.5, PIN - 1, 67, 10, up ? K.okb : K.rb);
      T.text(money(Math.abs(d.net)), PW / 2, y + 31, { px: 20, w: 700, c: up ? K.okd : K.rdd, a: 'center' }); T.text(d.netText, PW / 2, y + 52, { px: 12.5, c: up ? K.okd : K.rdd, a: 'center', max: PIN - 24 }); } }];
  if (d.loans.length) top.push({ h: 12 + 8 + d.loans.length * 58 + 6, draw: (ctx, T, y) => { y += 12; const hh = 8 + d.loans.length * 58 + 6; T.box(PP, y, PIN, hh, 16, K.sf); stroke(ctx, PP + 0.5, y + 0.5, PIN - 1, hh - 1, 16, K.bd);
    d.loans.forEach((l, i) => { const yy = y + 8 + i * 58, amt = money(l.left), w = Math.max(M.width(amt, 14, 700), 24); if (i) { ctx.fillStyle = K.bl; ctx.fillRect(PP + 14, yy, PIN - 28, 1); }
      tile(ctx, T, PP + 14, yy + 10, ['loan', 'vi']); T.text(l.name, PP + 63, yy + 26, { px: 14, w: 600, max: PIN - 63 - 14 - w - 12 }); T.text(l.sub, PP + 63, yy + 43, { px: 11.5, c: K.t2, max: PIN - 63 - 14 - w - 12 });
      T.text(amt, PW - PP - 14, yy + 26, { px: 14, w: 700, c: l.given ? K.ok : K.rd, a: 'right' }); T.text('left', PW - PP - 14, yy + 42, { px: 11, c: K.t2, a: 'right' }); }); } });
  top.push({ h: 20 + 28, draw: (ctx, T, y) => { T.text('হিসাবের খাতা — statement (' + d.rows.length + ')', PP + 2, y + 20 + 15, { px: 14, w: 700 }); } });
  const row = r => { const L = lay(r), aw = aW(r); return { h: L.h + 8, draw: (ctx, T, y) => { const hh = L.h, x = PP, ax = PP + PIN - aw;
    ctx.save(); ctx.beginPath(); ctx.moveTo(x + 12, y); ctx.arcTo(x + PIN, y, x + PIN, y + hh, 12); ctx.arcTo(x + PIN, y + hh, x, y + hh, 12); ctx.arcTo(x, y + hh, x, y, 12); ctx.arcTo(x, y, x + PIN, y, 12); ctx.closePath(); ctx.clip();
    ctx.fillStyle = K.sf; ctx.fillRect(x, y, PIN, hh); ctx.fillStyle = r.tone === 'in' ? '#F0FDF6' : r.tone === 'out' ? '#FEF5F5' : K.sa; ctx.fillRect(ax, y, aw, hh); ctx.fillStyle = K.bl; ctx.fillRect(ax, y, 1, hh); ctx.restore();
    stroke(ctx, x + 0.5, y + 0.5, PIN - 1, hh - 1, 12, K.bl);
    tile(ctx, T, x + 10, y + 10, r.icon); T.text(r.title, x + 58, y + 24, { px: 14, w: 600, max: L.textW }); T.text(r.sub, x + 58, y + 41, { px: 11.5, c: K.t2, max: L.textW });
    let tx = x + 58, ty = y + 50; r.tags.forEach(t => { const c = TAG[t.c] || TAG[''], w = Math.min(tagW(t), L.textW); T.box(tx, ty, w, 17, 6, c[0]); T.text(t.t, tx + 6, ty + 12.5, { px: 10.5, w: 600, c: c[1], max: w - 12 }); if (L.oneLine) tx += w + 5; else ty += 21; });
    T.text(r.amount, x + PIN - 12, y + hh / 2 - 1, { px: 14, w: 700, c: r.tone === 'in' ? K.ok : r.tone === 'out' ? K.rd : K.t2, a: 'right' }); T.text(r.date, x + PIN - 12, y + hh / 2 + 15, { px: 11, c: K.t3, a: 'right' }); } }; };
  const empty = { h: 60, draw: (ctx, T, y) => { T.text('No entries with ' + d.them, PW / 2, y + 30, { px: 13, c: K.t3, a: 'center', max: PIN }); } };
  const foot = (page, pages) => ({ h: 44, draw: (ctx, T, y) => { T.text('Shared by ' + d.me + '  ·  Daily Hishab' + (pages > 1 ? '  ·  page ' + page + ' of ' + pages : ''), PW / 2, y + 24, { px: 11, c: K.t3, a: 'center', max: PIN }); } });
  // the rows go on as many pictures as they need
  const all = d.rows.length ? d.rows.map(row) : [empty], pages = [[]]; let used = 56 + top.reduce((s, b) => s + b.h, 0) + 44;
  all.forEach(b => { if (used + b.h > PMAXH && pages[pages.length - 1].length) { pages.push([]); used = 56 + 16 + 44; } pages[pages.length - 1].push(b); used += b.h; });
  return pages.map((pr, k) => { const bl = [head(k === 0)].concat(k === 0 ? top : [{ h: 16, draw: () => {} }], pr, [foot(k + 1, pages.length)]), H = Math.ceil(bl.reduce((s, b) => s + b.h, 0));
    const cv = document.createElement('canvas'); cv.width = PW * PSCALE; cv.height = H * PSCALE; const ctx = cv.getContext('2d'); ctx.scale(PSCALE, PSCALE); ctx.fillStyle = K.sf; ctx.fillRect(0, 0, PW, H);
    const T = tools(ctx); let y = 0; bl.forEach(b => { b.draw(ctx, T, y); y += b.h; }); return cv; });
}
const toBlob = cv => new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('Could not make the picture'))), 'image/png'));
const safe = s => String(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70) || 'picture';
// The pictures of a document as files, ready to share or save.
export async function docFiles(d) {
  if (!d) throw new Error('It no longer exists');
  if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) { /* draw with what there is */ } }
  const cvs = d.page ? renderPage(d.page) : render(d), files = [];
  for (let i = 0; i < cvs.length; i++) files.push(new File([await toBlob(cvs[i])], safe(d.file) + (cvs.length > 1 ? ' (' + (i + 1) + ')' : '') + '.png', { type: 'image/png' }));
  return files;
}
export const statementFiles = async personId => { const doc = docStatement(personId); return { d: doc && doc.data, files: await docFiles(doc) }; };

// ---------------------------------------------------------------- the Share sheet: the picture, then Share… / Save picture
let cur = null;                                // { doc, files, urls } of the sheet that is open
const drop = () => { if (cur) cur.urls.forEach(u => URL.revokeObjectURL(u)); cur = null; };
const canShare = files => { try { return !!navigator.canShare && navigator.canShare({ files }); } catch (e) { return false; } };
export async function openShare(title, make, opt) {
  opt = opt || {}; drop();
  const L = sheet(title, '<div class="empty">Making the picture…</div>', { onClose: drop, cls: opt.cls || '',
    foot: '<button class="btn" data-a="shareSave">' + ic('down', 17, 2) + 'Save picture</button><button class="btn p" data-a="shareSend" hidden>' + ic('share', 17, 2) + 'Share…</button>' });
  try {
    const doc = make(), files = await docFiles(doc), urls = files.map(f => URL.createObjectURL(f)); cur = { doc, files, urls };
    L.set((opt.done ? '<div class="note g">' + h(opt.done) + '</div>' : '') + '<div class="note i">' + h(doc.intro) + '</div>' + urls.map((u, i) => '<img class="shpic" src="' + u + '" alt="' + h(doc.file) + (urls.length > 1 ? ', page ' + (i + 1) : '') + '">').join('') +
      (urls.length > 1 ? '<div class="hint">' + urls.length + ' pictures — a long list is split into pages.</div>' : ''));
    const send = $('[data-a=shareSend]', L.el); if (send && canShare(files)) send.hidden = false; else { const sv = $('[data-a=shareSave]', L.el); if (sv) sv.classList.add('p'); }
  } catch (e) { L.set('<div class="note r">' + h(e.message || 'Could not make the picture') + '</div>'); }
  return L;
}
acts.sharePerson = el => { const p = get('ppl', el.dataset.id); if (p) openShare('Share — ' + p.name, () => docStatement(p.id)); };
acts.shareTx = el => { if (S.B.tx[el.dataset.id]) openShare('Share receipt', () => docEntry(el.dataset.id)); };
acts.shareShop = el => { if (get('shopb', el.dataset.id)) openShare('Share — shopping receipt', () => docShop(el.dataset.id)); };
// After a checkout of the shopping list: the receipt, ready to share. (The sheet is marked, so the ad after an entry is not held back by it.)
export const shopSaved = (batchId, msg) => openShare('Purchase saved ✓', () => docShop(batchId), { done: msg || 'The purchase is saved. Here is its receipt — share it, save it, or just close this.', cls: 'shdone' });
acts.shareSend = async () => {
  if (!cur) return;
  try { await navigator.share({ files: cur.files, title: cur.doc.share, text: cur.doc.share }); }
  catch (e) { if (e && e.name !== 'AbortError') toast('Sharing did not work here — use “Save picture” and send it from your gallery.', true); }
};
acts.shareSave = () => {
  if (!cur) return;
  cur.files.forEach((f, i) => { const a = document.createElement('a'); a.href = cur.urls[i]; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); });
  toast(cur.files.length > 1 ? cur.files.length + ' pictures saved ✓' : 'Picture saved ✓');
};
