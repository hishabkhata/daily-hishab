// Daily Hishab — the accounting rules.
// Nothing here stores a balance. Every figure (account balances, dues, loans, projects, tax income)
// is worked out from the list of entries, so a figure can never disagree with the entries behind it.
//
// An entry (collection "tx"):
//   id, date, type, desc, cat, sub, acc, amt, person, prj, inv, note, ref, link, by, at
//   amt   signed, ALWAYS in ৳. Money in is +, money out is −.
//   fx    {c:'USD', a:500, r:121}  the foreign amount and rate, when one is involved
//   to, recv, rate   transfer: destination account, units arriving there, ৳ per 1 foreign unit
//   paid  credit purchase (বাকি): the part paid now
//   net   settlement: amount netted off   ·   principal: deposit withdrawal
//   kind  'fee' (service fee of entry `link`) | 'emi' (card interest / processing fee)
//   st    '' live | 'R' reversed | 'X' replaced by an edit
import { num, r2, lc, ymd, byDateDesc, byDateAsc, MAIN } from './util.js';

export const INCOME_TYPES = ['income', 'profit_received', 'fdr_interest'];
export const EXPENSE_TYPES = ['expense', 'credit_purchase', 'gift'];
// GIFT & DONATION — money given away: an expense like any other (Expense page, Dashboard, a project's cost), with its kind
// kept on the entry (t.gk). The tax report reads the kind: a Zakat and a Donation are offered for the tax rebate, and
// all of them go to the "festival and other special expense" line of the yearly expenses.
export const GIFT_KINDS = [['sadaqah', 'Sadaqah'], ['gift', 'Gift / Hadiah'], ['donation', 'Donation / Dan'], ['zakat', 'Zakat']];
// "Other" was a kind until build 30. An entry that has it keeps it — its name is still shown, and an edit leaves it — but a new entry cannot choose it.
export const GIFT_OLD = [['other', 'Other']];
export const giftKind = t => (t && t.type === 'gift' ? (GIFT_KINDS.concat(GIFT_OLD).find(k => k[0] === t.gk) || GIFT_KINDS[2])[1] : '');
// INTEREST KEPT AS A PAYABLE (build 30) — for someone who will not use interest. An Interest Received entry ticked "Transfer to
// Payable" (t.hold) puts the money in the account as always, but it is NOT income: it is a payable, "Interest to give away"
// (D.intPay; a liability in net worth). A Gift & Donation ticked "paid from the interest kept as payable" (t.rel) gives it away:
// it is NOT an expense — the money was never the user's income — and it lowers that payable.
// The Income Tax report does not follow this: by law the interest is income and the money given away is a gift.
export const isHeld = t => !!t && t.type === 'fdr_interest' && !!t.hold;
export const isRelease = t => !!t && t.type === 'gift' && !!t.rel;
// the type as it is shown for one entry: a gift says its kind
export const typeOf = t => (t && t.type === 'gift' ? giftKind(t) + ' (' + TYPE_LABEL.gift + ')' + (t.rel ? ' — from interest payable' : '') : typeLabel(t ? t.type : '') + (isHeld(t) ? ' — kept as payable' : ''));
export const NO_CASH = ['add_receivable', 'add_payable', 'settlement'];
export const INV_TYPES = ['new_investment', 'profit_received', 'capital_withdrawal'];
export const IN_TYPES = ['income', 'receive_payment', 'profit_received', 'capital_withdrawal', 'add_receivable'];
export const SIGNED_TYPES = ['adjustment', 'opening_balance'];
export const BASIC_TYPES = ['income', 'expense', 'gift', 'credit_purchase', 'add_receivable', 'add_payable', 'receive_payment', 'make_payment',
  'advance_payment', 'pay_bill', 'new_investment', 'profit_received', 'capital_withdrawal', 'adjustment', 'opening_balance'];
// an entry that opens a record of its own (the loan, the deposit, the FDR), and the entries that belong to one
export const OWNER = { loan_given: 'loan', loan_received: 'loan', new_deposit: 'dep', new_fdr: 'fdr' };
export const LINKED_TYPES = ['deposit_withdrawal', 'fdr_interest', 'loan_repay_received', 'loan_repay_paid'];
export const COST_TYPES = ['expense', 'gift', 'credit_purchase', 'make_payment', 'pay_bill', 'advance_payment'];
export const TYPE_LABEL = {
  income: 'Income', expense: 'Expense', credit_purchase: 'Bought on credit (বাকি)', transfer: 'Transfer',
  loan_given: 'Loan Given', loan_received: 'Loan Received', loan_repay_received: 'Loan Repayment Received', loan_repay_paid: 'Loan Repayment Paid',
  add_receivable: 'Add Receivable', add_payable: 'Add Payable', receive_payment: 'Receive Payment', make_payment: 'Make Payment',
  advance_payment: 'Advance Payment', pay_bill: 'Pay Bill', new_investment: 'New Investment', profit_received: 'Profit Received',
  capital_withdrawal: 'Capital Withdrawal', new_deposit: 'New Deposit', deposit_withdrawal: 'Deposit / FDR Withdrawal', new_fdr: 'New FDR',
  fdr_interest: 'Interest Received', adjustment: 'Adjustment', opening_balance: 'Opening Balance', settlement: 'Net Settlement',
  gift: 'Gift & Donation',
  capital_loss: 'Investment loss'              // not an entry: the capital still in an investment when it was closed (derive → D.invLoss)
};
export const typeLabel = t => TYPE_LABEL[t] || String(t || '').replace(/_/g, ' ');
const PERSON_MAP = {
  add_receivable: ['recv', 1], loan_given: ['recv', 1], add_payable: ['pay', 1], loan_received: ['pay', 1],
  receive_payment: ['recv', -1], loan_repay_received: ['recv', -1], make_payment: ['pay', -1], loan_repay_paid: ['pay', -1]
};
// the part of those totals that is a loan — only a loan and its own repayments move it
const LOAN_MAP = { loan_given: ['lrecv', 1], loan_repay_received: ['lrecv', -1], loan_received: ['lpay', 1], loan_repay_paid: ['lpay', -1] };

export const isLive = t => !!t && !t.d && t.st !== 'R' && t.st !== 'X';
export const currencies = B => (B.set.currencies && Array.isArray(B.set.currencies.v) ? B.set.currencies.v : []);
export function rateOf(B, cur) { if (!cur || cur === 'BDT') return 1; const c = currencies(B).find(x => x.code === cur); return c ? num(c.rate) : 0; }
export function symOf(B, cur) { if (!cur || cur === 'BDT') return MAIN.sym; const c = currencies(B).find(x => x.code === cur); return c ? c.symbol : cur + ' '; }
export const accCur = (B, id) => { const a = B.acc[id]; return (a && String(a.cur || 'BDT').toUpperCase()) || 'BDT'; };

// What an entry does to accounts: [[accountId, change in the account's own currency], …]
export function accMoves(B, t) {
  const out = [], amt = num(t.amt), abs = Math.abs(amt);
  if (t.type === 'credit_purchase') {
    const paid = Math.min(num(t.paid), abs);
    if (paid > 0 && t.acc) out.push([t.acc, -paid]);
  } else if (NO_CASH.indexOf(t.type) < 0 && t.acc && amt !== 0) {
    const cur = accCur(B, t.acc);
    let u = amt;
    if (cur !== 'BDT') {
      if (t.fx && t.fx.c === cur && t.fx.a > 0) u = (amt < 0 ? -1 : 1) * t.fx.a;
      else { const r = rateOf(B, cur); u = r ? amt / r : amt; }
    }
    out.push([t.acc, u]);
  }
  if (t.type === 'transfer' && t.to) out.push([t.to, r2(t.recv != null ? t.recv : abs)]);
  return out;
}

// ---------------------------------------------------------------- everything derived from the entries
export function derive(B) {
  const D = { acc: {}, ppl: {}, prj: {}, inv: {}, loan: {}, dep: {}, fdr: {}, byLink: {}, live: [], feeKind: {}, parentOf: {}, intHeld: 0, intGiven: 0, intPay: 0 };
  const each = (c, f) => { const o = B[c]; for (const k in o) if (!o[k].d) f(o[k]); };
  each('acc', a => { D.acc[a.id] = 0; });
  each('ppl', p => { D.ppl[p.id] = { recv: 0, pay: 0, lrecv: 0, lpay: 0, stl: 0 }; });
  each('prj', p => { D.prj[p.id] = { inc: 0, incUsd: 0, exp: 0 }; });
  each('inv', v => { D.inv[v.id] = { cap: 0, profit: 0 }; });
  each('loan', l => { D.loan[l.id] = { paid: 0, status: l.st || 'Active' }; });
  each('dep', d => { D.dep[d.id] = { principal: num(d.principal), interest: 0, status: d.st || 'Active' }; });
  each('fdr', f => { D.fdr[f.id] = { principal: num(f.principal), interest: 0, status: f.st || 'Active' }; });
  const bump = (o, k, f, v) => { if (o[k]) o[k][f] = r2(o[k][f] + v); };

  each('tx', t => {
    if (t.link) (D.byLink[t.link] = D.byLink[t.link] || []).push(t);
    if (!isLive(t)) return;
    D.live.push(t);
    const amt = num(t.amt), abs = Math.abs(amt), type = t.type;
    accMoves(B, t).forEach(m => { if (D.acc[m[0]] !== undefined) D.acc[m[0]] = r2(D.acc[m[0]] + m[1]); });
    if (type === 'credit_purchase') {
      const due = abs - Math.min(num(t.paid), abs);
      if (due > 0 && t.person) bump(D.ppl, t.person, 'pay', due);
    } else if (t.person && PERSON_MAP[type]) bump(D.ppl, t.person, PERSON_MAP[type][0], PERSON_MAP[type][1] * abs);
    if (t.person && LOAN_MAP[type]) bump(D.ppl, t.person, LOAN_MAP[type][0], LOAN_MAP[type][1] * abs);
    if (type === 'settlement' && t.person && num(t.net) > 0) { bump(D.ppl, t.person, 'recv', -num(t.net)); bump(D.ppl, t.person, 'pay', -num(t.net)); bump(D.ppl, t.person, 'stl', num(t.net)); }
    if (t.prj && amt !== 0 && type !== 'transfer') {
      if (amt > 0) { bump(D.prj, t.prj, 'inc', amt); if (t.fx && t.fx.c === 'USD') bump(D.prj, t.prj, 'incUsd', t.fx.a); }
      else bump(D.prj, t.prj, 'exp', abs);
    }
    if (type === 'profit_received' && t.inv) bump(D.inv, t.inv, 'profit', abs);
    if ((type === 'loan_repay_received' || type === 'loan_repay_paid') && t.link) bump(D.loan, t.link, 'paid', abs);
    if (type === 'fdr_interest' && t.link) { bump(D.fdr, t.link, 'interest', abs); bump(D.dep, t.link, 'interest', abs); }    // interest of an FDR, or of a deposit
    if (isHeld(t)) D.intHeld = r2(D.intHeld + abs); else if (isRelease(t)) D.intGiven = r2(D.intGiven + abs);
  });
  D.intPay = r2(D.intHeld - D.intGiven);              // interest still to give away

  // status of loans, deposits and FDRs comes from the entries that created / closed them
  each('loan', l => {
    const lk = D.byLink[l.id] || [], create = lk.filter(t => t.type === 'loan_given' || t.type === 'loan_received');
    if (create.length && create.every(t => !isLive(t))) D.loan[l.id].status = 'Cancelled';
    else D.loan[l.id].status = D.loan[l.id].paid >= num(l.amount) - 0.005 ? 'Settled' : 'Active';
  });
  [['dep', 'new_deposit'], ['fdr', 'new_fdr']].forEach(p => each(p[0], d => {
    const lk = D.byLink[d.id] || [], cr = lk.find(t => t.type === p[1]), o = D[p[0]][d.id];
    if (!cr) return;                                  // very old record with no creating entry: keep what is stored
    if (!isLive(cr)) { o.principal = 0; o.status = 'Reversed'; return; }
    if (lk.some(t => t.type === 'deposit_withdrawal' && isLive(t))) { o.principal = 0; o.status = 'Withdrawn'; }
    else { o.principal = Math.abs(num(cr.amt)); o.status = 'Active'; }
  }));

  // service fees: what kind of cost is each one?
  D.live.forEach(f => {
    if (f.kind !== 'fee' || !f.link) return;
    const p = B.tx[f.link]; if (!p) return;
    D.parentOf[f.id] = p;
    D.feeKind[f.id] = INCOME_TYPES.indexOf(p.type) >= 0 && !isHeld(p) ? 'income' : (p.type === 'transfer' && accCur(B, p.acc) !== 'BDT') ? 'withdraw' : 'cost';
  });
  D.live.sort(byDateDesc);
  // INVESTMENTS, oldest entry first (on one date, money put in comes before money taken out): a Capital Withdrawal takes
  // the capital back. What is taken beyond the capital still in it is not capital — it is profit (D.invGain: counted as
  // income, like Profit Received), so the capital never goes below 0.
  D.invGain = {}; D.invLoss = {};
  D.live.filter(t => t.inv && D.inv[t.inv] && (t.type === 'new_investment' || t.type === 'capital_withdrawal'))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.type === 'new_investment' ? 0 : 1) - (b.type === 'new_investment' ? 0 : 1) || byDateAsc(a, b)))
    .forEach(t => { const v = D.inv[t.inv], a = Math.abs(num(t.amt));
      if (t.type === 'new_investment') { v.cap = r2(v.cap + a); return; }
      const back = Math.min(a, v.cap), gain = r2(a - back); v.cap = r2(v.cap - back);
      if (gain > 0.004) { D.invGain[t.id] = gain; v.profit = r2(v.profit + gain); } });
  // An investment that is CLOSED with capital still in it: that capital is lost — an expense on the day it was closed.
  // (It is not an entry: it follows the status, so making the investment Active again takes the loss away.)
  each('inv', v => { const c = D.inv[v.id].cap; if (v.st !== 'Closed' || !(c > 0.004)) return; const date = /^\d{4}-\d{2}-\d{2}$/.test(v.closed || '') ? v.closed : ymd(new Date(num(v.u) || Date.now()));
    D.invLoss[v.id] = { date, amount: c, t: { id: 'IL' + v.id, type: 'capital_loss', date, desc: 'Closed with capital still in it — ' + v.name, amt: -c, inv: v.id, cat: '', sub: '', acc: '', person: '', prj: '', syn: 1 } }; });
  D.fxv = fxValuation(B, D);
  D.bdt = t => { const v = D.fxv[t.id]; return v && INCOME_TYPES.indexOf(t.type) >= 0 && isLive(t) ? v.value : num(t.amt); };
  D.isIncomeCharge = t => { const k = D.feeKind[t.id]; return k === 'income' || k === 'withdraw'; };
  D.prjOf = t => t.prj || (D.parentOf[t.id] && D.parentOf[t.id].prj) || '';
  matchDues(B, D);
  return D;
}

// ---------------------------------------------------------------- dues and payments, matched one by one
// Every person's entries are gone through oldest first (on one date: what is booked comes before what is paid).
//   · Add Payable / a purchase on credit (বাকি) / Add Receivable open a DUE (with its project, if it has one).
//   · A Make Payment / Receive Payment is taken off the dues that are open ON ITS DATE: those of its own project first,
//     then the person's other dues, the oldest first. So a payment entered without the project still clears the
//     project's due (and is not counted a second time), and a payment can never clear a due that is booked later.
//   · What a payment has left after the open dues is its EXTRA: money for something new. It is an expense (Make Payment)
//     or an income (Receive Payment) of its own project or of none — never a loan, never money owed back, and never set
//     against a later due. (The entry form asks where an extra goes — the Allocate rule — and saves that part as an
//     entry of that kind, so a plain payment with an extra is rare.)
//   · A net settlement takes the same amount off both sides' dues. (One made by an old version may have gone further;
//     that part — the spill — lowers the loans, as it did then.)
// D.match = { E: {entry id: {parts: [{prj, k: 'cp' | 'ap' | 'ar', a}], extra}},   what each payment was matched with
//             P: {person id: {pay: [open dues I owe], rec: [open dues owed to me]}},
//             rows: {person id: [the statement, oldest first]} }
// and D.ppl[id].o = { dr, dp: dues open each way · sr, sp: settlement spill · or, op: extras so far } for owed().
const DUE_UP = { add_receivable: 1, add_payable: 1, credit_purchase: 1, loan_given: 1, loan_received: 1 };
function matchDues(B, D) {
  const P = {}, E = {}, rows = {};
  const st = id => P[id] || (P[id] = { pay: [], rec: [], dr: 0, dp: 0, lr: 0, lp: 0, sr: 0, sp: 0, or: 0, op: 0 });
  const take = (L, want, prj) => { const parts = [];
    for (let pass = 0; pass < 2 && want > 0.004; pass++) for (const l of L) { if (want <= 0.004) break; if (l.left <= 0 || (pass === 0) !== (l.prj === prj)) continue;
      const m = Math.min(l.left, want); l.left = r2(l.left - m); want = r2(want - m); parts.push({ prj: l.prj, k: l.k, a: m }); }
    while (L.length && L[0].left <= 0) L.shift();
    return { parts, got: r2(parts.reduce((x, y) => x + y.a, 0)), rest: r2(Math.max(0, want)) }; };
  const snap = s => ({ a: r2(s.dr + Math.max(0, Math.max(0, s.lr) - s.sr)), l: r2(s.dp + Math.max(0, Math.max(0, s.lp) - s.sp)) });
  const rank = t => (DUE_UP[t.type] ? 0 : t.type === 'settlement' ? 1 : 2);
  D.live.filter(t => t.person && D.ppl[t.person]).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : rank(a) - rank(b) || byDateAsc(a, b))).forEach(t => {
    const s = st(t.person), a = r2(Math.abs(num(t.amt))), pj = D.prjOf(t), was = snap(s); let over = 0;
    if (t.type === 'credit_purchase') { const due = r2(a - Math.min(num(t.paid), a)); if (due > 0) { s.pay.push({ prj: pj, k: 'cp', left: due, date: t.date }); s.dp = r2(s.dp + due); } }
    else if (t.type === 'add_payable') { if (a > 0) { s.pay.push({ prj: pj, k: 'ap', left: a, date: t.date }); s.dp = r2(s.dp + a); } }
    else if (t.type === 'add_receivable') { if (a > 0) { s.rec.push({ prj: pj, k: 'ar', left: a, date: t.date }); s.dr = r2(s.dr + a); } }
    else if (t.type === 'make_payment') { const m = take(s.pay, a, pj); s.dp = r2(s.dp - m.got); s.op = r2(s.op + m.rest); over = m.rest; E[t.id] = { parts: m.parts, extra: m.rest }; }
    else if (t.type === 'receive_payment') { const m = take(s.rec, a, pj); s.dr = r2(s.dr - m.got); s.or = r2(s.or + m.rest); over = m.rest; E[t.id] = { parts: m.parts, extra: m.rest }; }
    else if (t.type === 'settlement') { const n = num(t.net); if (n > 0) { const y = take(s.pay, n, ''), x = take(s.rec, n, ''); s.dp = r2(s.dp - y.got); s.dr = r2(s.dr - x.got); s.sp = r2(s.sp + y.rest); s.sr = r2(s.sr + x.rest); } }
    else if (t.type === 'loan_given') s.lr = r2(s.lr + a); else if (t.type === 'loan_repay_received') s.lr = r2(s.lr - a);
    else if (t.type === 'loan_received') s.lp = r2(s.lp + a); else if (t.type === 'loan_repay_paid') s.lp = r2(s.lp - a);
    const now = snap(s);
    (rows[t.person] || (rows[t.person] = [])).push({ t, dA: r2(now.a - was.a), dL: r2(now.l - was.l), over: r2(over), net: r2(now.a - now.l) });
  });
  for (const id in D.ppl) { const s = P[id]; D.ppl[id].o = s ? { dr: s.dr, dp: s.dp, sr: s.sr, sp: s.sp, or: s.or, op: s.op } : { dr: 0, dp: 0, sr: 0, sp: 0, or: 0, op: 0 }; }
  D.match = { E, P, rows };
}

// ---------------------------------------------------------------- $ income is worth the ৳ actually received
// Dollars already withdrawn count at the withdrawal rate; dollars still in a wallet at the standard rate.
// First in, first out per wallet. Follows wallet-to-wallet moves and money spent directly in that currency.
export function fxValuation(B, D) {
  const Q = {}, DEF = {}, res = {}, E = 1e-9;
  const rec = ref => res[ref] || (res[ref] = { segs: [], open: {}, cur: '', units: 0 });
  const realize = (ref, u, info) => { if (ref) rec(ref).segs.push({ u, rate: info.rate, kind: info.kind, date: info.date, tx: info.tx }); };
  const q = id => Q[id] || (Q[id] = []);
  const fxAcc = id => { const a = B.acc[id]; if (!a || a.d) return null; const c = accCur(B, id); return c === 'BDT' ? null : { id, cur: c, name: a.name }; };
  function put(a, lot) {
    const d = DEF[a.id] || [];
    while (lot.u > E && d.length) { const x = d[0], m = Math.min(lot.u, x.u); realize(lot.ref, m, x.info); lot.u -= m; x.u -= m; if (x.u <= E) d.shift(); }
    if (lot.u > E) q(a.id).push({ ref: lot.ref, u: lot.u, acct: a });
  }
  function take(a, u) { const out = [], qq = q(a.id); while (u > E && qq.length) { const l = qq[0], m = Math.min(u, l.u); out.push({ ref: l.ref, u: m }); l.u -= m; u -= m; if (l.u <= E) qq.shift(); } return { segs: out, short: u }; }
  function spend(a, u, info) { const t = take(a, u); t.segs.forEach(s => realize(s.ref, s.u, info)); if (t.short > E) (DEF[a.id] = DEF[a.id] || []).push({ u: t.short, info }); }
  const hasForeign = Object.keys(B.acc).some(id => !B.acc[id].d && accCur(B, id) !== 'BDT');
  if (!hasForeign) return {};
  D.live.slice().sort(byDateAsc).forEach(t => {
    const src = fxAcc(t.acc), amt = num(t.amt);
    if (t.type === 'transfer') {
      const dst = fxAcc(t.to), u = src ? (t.fx && t.fx.a > 0 ? t.fx.a : Math.abs(amt) / (rateOf(B, src.cur) || 1)) : Math.abs(amt);
      if (src && !dst) spend(src, u, { rate: num(t.rate) > 0 ? num(t.rate) : (t.recv != null && u ? t.recv / u : rateOf(B, src.cur)), kind: 'withdrawn', date: t.date, tx: t.id });
      else if (src && dst && src.cur === dst.cur) take(src, u).segs.forEach(s => put(dst, { ref: s.ref, u: s.u }));
      else if (src && dst) spend(src, u, { rate: rateOf(B, src.cur), kind: 'exchanged', date: t.date, tx: t.id });
      else if (dst) put(dst, { ref: null, u: t.recv != null ? num(t.recv) : (num(t.rate) ? u / num(t.rate) : u) });
      return;
    }
    if (!src || t.type === 'settlement' || t.type === 'credit_purchase') return;
    const mv = accMoves(B, t)[0], u2 = mv ? mv[1] : 0;
    if (u2 > 0) { const inc = INCOME_TYPES.indexOf(t.type) >= 0; if (inc) { const r = rec(t.id); r.cur = src.cur; r.units += u2; } put(src, { ref: inc ? t.id : null, u: u2 }); }
    else if (u2 < 0) spend(src, -u2, { rate: Math.abs(amt) / (-u2), kind: t.kind === 'fee' ? 'fee' : 'spent', date: t.date, tx: t.id });
  });
  Object.keys(Q).forEach(id => Q[id].forEach(l => { if (l.ref) { const o = rec(l.ref).open; o[l.acct.name] = (o[l.acct.name] || 0) + l.u; } }));
  const map = {};
  Object.keys(res).forEach(ref => {
    const r = res[ref], std = rateOf(B, r.cur); let v = 0, open = 0;
    r.segs.forEach(s => { v += s.u * s.rate; }); Object.keys(r.open).forEach(k => { open += r.open[k]; }); v += open * std;
    map[ref] = { value: r2(v), cur: r.cur, units: r.units, segs: r.segs, open: r.open, openUnits: open, std };
  });
  return map;
}

// ---------------------------------------------------------------- balance sheet figures
export function balances(B, D) {
  const r = { cash: 0, bankMfs: 0, walletBdt: 0, otherBdt: 0, foreign: {}, foreignBdt: 0, cc: 0, inv: 0, prof: 0, rec: 0, pay: 0, dep: 0, fdr: 0 };
  for (const id in D.acc) {
    const a = B.acc[id];                    // an inactive account is counted too: the money in it is still yours
    const b = D.acc[id], c = accCur(B, id), bdt = c === 'BDT' ? b : b * rateOf(B, c);
    if (a.type === 'cc') { r.cc += bdt; continue; }
    if (c !== 'BDT') { r.foreign[c] = r2((r.foreign[c] || 0) + b); r.foreignBdt += bdt; continue; }
    if (a.type === 'cash') r.cash += b; else if (a.type === 'bank' || a.type === 'mfs') r.bankMfs += b; else if (a.type === 'wallet') r.walletBdt += b; else r.otherBdt += b;
  }
  r.liquid = r.cash + r.bankMfs + r.walletBdt + r.otherBdt;
  for (const id in D.inv) { const v = B.inv[id]; if (v.st === 'Closed') continue; r.inv += D.inv[id].cap + num(v.gain); r.prof += D.inv[id].profit; }
  for (const id in D.ppl) { const o = owed(D.ppl[id]); r.rec += o.asset; r.pay += o.liab; }
  for (const id in D.dep) if (D.dep[id].status === 'Active') r.dep += D.dep[id].principal;
  for (const id in D.fdr) if (D.fdr[id].status === 'Active') r.fdr += D.fdr[id].principal;
  r.intPay = D.intPay || 0;                         // interest kept as a payable, not yet given away
  r.netWorth = r.liquid + r.foreignBdt + r.cc + r.inv + r.rec - r.pay - r.intPay + r.dep + r.fdr;
  Object.keys(r).forEach(k => { if (typeof r[k] === 'number') r[k] = r2(r[k]); });
  return r;
}

// What is owed each way with one person (D.ppl[id]: the dues still open come from the matching above; the loans from
// the loan totals).
// A PAYMENT IS NOT A LOAN — neither a repayment of one, nor a new one.
//   · Receive Payment / Make Payment are taken off the dues open on their date. A loan is lowered only by its own Loan
//     Repayment entries.
//   · What is paid beyond the dues is simply a payment (Make Payment: an expense; Receive Payment: an income). It does
//     not lower a loan, it does not turn into money the other side owes back — paying someone ৳500 for work does not
//     make them owe you ৳500 — and it is not set against a due that is booked later.
//     (overPaid / overRecv say how much went beyond the dues, for the note on the person's page; no balance uses them.)
//   · A net settlement sets dues against dues. (One made by an older version may have gone further; that part is
//     taken off the loans, as it was then.)
// asset / liab = what is owed to you / by you: dues still open + loans still open. recv / pay are the same two
// figures under the names the pages use; net = recv − pay. The Dashboard, the balance sheet, Debts & Credits and
// the person's own page all show these, so they always agree.
export function owed(p) {
  p = p || {};
  if (p.o) { const o = p.o, rl = r2(Math.max(0, Math.max(0, num(p.lrecv)) - o.sr)), pl = r2(Math.max(0, Math.max(0, num(p.lpay)) - o.sp)), as = r2(o.dr + rl), li = r2(o.dp + pl);
    return { recvDue: o.dr, recvLoan: rl, overRecv: o.or, payDue: o.dp, payLoan: pl, overPaid: o.op, asset: as, liab: li, recv: as, pay: li, net: r2(as - li) }; }
  const S = num(p.stl);                    // plain totals with no matching (not a person of the book): the same rule without dates
  const side = (tot, loan) => { loan = num(loan); const d = num(tot) + S - loan, a = Math.max(0, d); return { due: r2(Math.max(0, a - S)), loan: r2(Math.max(0, Math.max(0, loan) - Math.max(0, S - a))), over: r2(Math.max(0, -d)) }; };
  const r = side(p.recv, p.lrecv), y = side(p.pay, p.lpay), asset = r2(r.due + r.loan), liab = r2(y.due + y.loan);
  return { recvDue: r.due, recvLoan: r.loan, overRecv: r.over, payDue: y.due, payLoan: y.loan, overPaid: y.over, asset, liab,
    recv: asset, pay: liab, net: r2(asset - liab) };
}
// One person's statement, oldest first: after each entry, what is owed each way by the same rule (owed) —
// dA / dL = how the entry moved what they owe you / what you owe them · over = the part of a payment beyond the dues ·
// net = the balance after it (+ they owe you). The person's page shows it, and the shared picture is drawn from it.
export function personStatement(B, D, personId) { return (D.match.rows[personId] || []).slice(); }
// Where you stand with one person: what is owed both ways and their open loans.
export function standing(B, D, personId) {
  const o = owed(D.ppl[personId]), loans = [];
  for (const id in B.loan) { const l = B.loan[id]; if (l.d || l.person !== personId || !D.loan[id] || D.loan[id].status !== 'Active') continue; loans.push({ id, name: l.name, type: l.type, left: r2(num(l.amount) - D.loan[id].paid) }); }
  return Object.assign(o, { loans });
}

// ---------------------------------------------------------------- project profit: one calculation for Projects and Tax
// Income / Profit count when received. Add Receivable counts when booked; the later Payment Received is not counted
// again. Expense / Pay Bill / Advance count when paid. Add Payable / বাকি count when booked; the later Make Payment
// is not counted again — whether or not that payment was entered with the project (matchDues). The part of a payment
// that is not for a due (its extra) is a cost / an income of the payment's own project. Charges on project income are kept apart.
export function projectEvents(B, D) {
  if (D._pev) return D._pev;
  const ev = [], M = D.match.E, extra = (t, a) => (M[t.id] ? M[t.id].extra : a);
  D.live.filter(t => t.type !== 'transfer' && D.prjOf(t)).slice().sort(byDateAsc).forEach(t => {
    const pj = D.prjOf(t), a = Math.abs(D.bdt(t)), e = { pj, date: t.date, inc: 0, cost: 0, chg: 0 }, kind = D.feeKind[t.id];
    if (kind === 'income' || kind === 'withdraw') e.chg = a;
    else if (t.type === 'income' || t.type === 'profit_received') e.inc = a;
    else if (t.type === 'capital_withdrawal') e.inc = D.invGain[t.id] || 0;            // only what was taken beyond the capital
    else if (t.type === 'add_receivable') e.inc = a;
    else if (t.type === 'receive_payment') e.inc = extra(t, a);                         // what it had left after the dues (see matchDues)
    else if (t.type === 'expense' || t.type === 'gift' || t.type === 'pay_bill' || t.type === 'advance_payment') e.cost = a;
    else if (t.type === 'add_payable' || t.type === 'credit_purchase') e.cost = a;
    else if (t.type === 'make_payment') e.cost = extra(t, a);
    else return;
    if (e.inc || e.cost || e.chg) ev.push(e);
  });
  return (D._pev = ev);
}
export function projectTotals(B, D, from, to) {
  const P = {};
  projectEvents(B, D).forEach(e => {
    if (from && (e.date < from || e.date > to)) return;
    const x = P[e.pj] || (P[e.pj] = { id: e.pj, name: (B.prj[e.pj] && B.prj[e.pj].name) || '(deleted project)', inc: 0, cost: 0, chg: 0 });
    x.inc += e.inc; x.cost += e.cost; x.chg += e.chg;
  });
  return P;
}
// Costs that look like project costs but have no project chosen (they are not deducted until one is chosen).
export function unassignedCosts(B, D, from, to) {
  const projects = Object.keys(B.prj).filter(id => !B.prj[id].d); if (!projects.length) return [];
  const skip = (B.set.tax && B.set.tax.v && B.set.tax.v.notProject) || {}, team = {};
  D.live.forEach(t => { if (t.prj && t.person) { team[t.person] = team[t.person] || {}; team[t.person][t.prj] = (team[t.person][t.prj] || 0) + 1; } });
  const catName = id => (B.cat[id] && B.cat[id].name) || '';
  return D.live.filter(t => t.date >= from && t.date <= to && !D.prjOf(t) && !skip[t.id] && COST_TYPES.indexOf(t.type) >= 0 && !t.kind && !isRelease(t) &&
    (/project/i.test(catName(t.cat) + ' ' + catName(t.sub)) || (t.person && team[t.person])))
    .map(t => { const m = t.person && team[t.person]; return { t, guess: m ? Object.keys(m).sort((a, b) => m[b] - m[a])[0] : projects.length === 1 ? projects[0] : '' }; });
}
// The name an income is listed under: its category; for investment profit, the investment; else the entry type.
export const srcLabel = (B, t) => (t.cat && B.cat[t.cat] && !B.cat[t.cat].d && B.cat[t.cat].name) || (t.inv && B.inv[t.inv] && !B.inv[t.inv].d && B.inv[t.inv].name) ||
  (t.type === 'receive_payment' ? 'Payments received' : t.type === 'deposit_withdrawal' ? 'Deposit / FDR profit' : typeLabel(t.type));
// Taxable income for an income year: per income category (no project), per project, and withdrawal charges.
export function taxNet(B, D, from, to) {
  const R = { cats: {}, projects: {}, wd: 0 };
  const catLabel = t => srcLabel(B, t);
  const cat = c => R.cats[c] || (R.cats[c] = { inc: 0, chg: 0 });
  D.live.forEach(t => {
    if (t.date < from || t.date > to) return;
    const a = D.bdt(t), k = D.feeKind[t.id];
    if (k === 'withdraw') { R.wd += Math.abs(a); return; }
    if (D.prjOf(t)) return;
    if (INCOME_TYPES.indexOf(t.type) >= 0) { cat(catLabel(t)).inc += a; return; }
    if (k === 'income') cat(catLabel(D.parentOf[t.id])).chg += Math.abs(a);
  });
  const PI = otherIncome(B, D);                      // payments received that are income, deposit profit, investment gain
  D.live.forEach(t => { if (PI[t.id] && t.date >= from && t.date <= to) cat(catLabel(t)).inc += PI[t.id]; });
  const P = projectTotals(B, D, from, to);
  Object.keys(P).forEach(k => { R.projects[P[k].name] = { inc: P[k].inc, cost: P[k].cost, chg: P[k].chg }; });
  return R;
}

// ---------------------------------------------------------------- period totals used by Dashboard / Income / Expense
// Projects are kept apart from personal money:
//   • a project's income is NOT listed as Income, and its costs are NOT listed as Expense (they belong to the project);
//   • the project's NET PROFIT in the period — the same figure the Projects and Tax pages use — counts as income
//     (a loss in the period counts as minus).
export function projectProfits(B, D, from, to) {
  const P = projectTotals(B, D, from, to);
  return Object.keys(P).map(k => ({ id: k, name: P[k].name, inc: r2(P[k].inc), cost: r2(P[k].cost), chg: r2(P[k].chg), profit: r2(P[k].inc - P[k].cost - P[k].chg) })).sort((x, y) => y.profit - x.profit);
}
// Payments count as expenses too: Pay Bill, Advance Payment and Make Payment.
// A Make Payment is matched with the dues owed to that person (matchDues), so nothing is counted twice:
//   · the part that pays off a purchase on credit (বাকি) is not a second expense — that purchase is already an
//     expense, in full, on its own date;
//   · the part that pays off a due of a PROJECT is not an expense here — it is a cost of that project, counted when booked;
//   · the part that pays off a typed due (Add Payable) with no project is the expense: it counts when it is paid;
//   · its extra (nothing was owed for it) is an expense too, unless the payment was entered for a project (then a project cost).
// A payment is never read as a loan repayment: money borrowed is given back with a Loan Repayment entry (which is
// not an expense, and is what lowers the loan). A Make Payment to someone who lent you money is a payment like any other.
// Returned for every such entry that has a part outside the projects:
//   full = what counts as expense (with বাকি purchases counted in full, on their own date)
//   cash = what counts when only PAID expenses are shown (বাকি purchases counted for the part paid, so the payment
//          that clears the বাকি later counts here)
export const PAY_EXPENSE_TYPES = ['pay_bill', 'advance_payment', 'make_payment'];
export function payExpense(B, D) {
  if (D._pex) return D._pex;
  const out = {}, M = D.match.E;
  D.live.forEach(t => {
    const a = r2(Math.abs(D.bdt(t))), own = !D.prjOf(t);
    if (t.type === 'pay_bill' || t.type === 'advance_payment') { if (own) out[t.id] = { full: a, cash: a }; return; }
    if (t.type !== 'make_payment') return;
    const m = M[t.id] || { parts: [], extra: a }; let full = own ? m.extra : 0, cash = full;
    m.parts.forEach(x => { if (x.prj) return; cash += x.a; if (x.k === 'ap') full += x.a; });
    if (own || full > 0.004 || cash > 0.004) out[t.id] = { full: r2(full), cash: r2(cash) };
  });
  return (D._pex = out);
}
// Income that is not an Income entry — { entry id: amount } (the mirror of payExpense, and by the same matching):
//   · Receive Payment: the part that clears a typed due (Add Receivable) with no project counts as income when it is
//     received — as an Add Payable counts as an expense when it is paid — and so does its extra (nothing was owed for it),
//     unless the payment was entered for a project (then it is the project's income). A due of a project was counted
//     by the project when it was booked.
//   · Deposit / FDR withdrawal: what came back above the principal (the profit).
//   · Capital Withdrawal: what was taken beyond the capital still in the investment (D.invGain).
export function otherIncome(B, D) {
  if (D._oin) return D._oin;
  const out = {}, M = D.match.E;
  D.live.forEach(t => {
    if (t.type === 'receive_payment') { const a = r2(Math.abs(num(t.amt))), m = M[t.id] || { parts: [], extra: a }; let v = D.prjOf(t) ? 0 : m.extra; m.parts.forEach(x => { if (!x.prj && x.k === 'ar') v += x.a; }); if (v > 0.004) out[t.id] = r2(v); }
    else if (t.type === 'deposit_withdrawal') { const g = savingGain(t); if (g > 0.004) out[t.id] = g; }
    else if (t.type === 'capital_withdrawal' && D.invGain[t.id] && !D.prjOf(t)) out[t.id] = D.invGain[t.id];
  });
  return (D._oin = out);
}
// A deposit / FDR withdrawal: what came back, less the principal that was put in (+ profit, − loss).
export const savingGain = t => (t && t.type === 'deposit_withdrawal' && num(t.principal) > 0 ? r2(Math.abs(num(t.amt)) - num(t.principal)) : 0);
// Open dues with one person, by project ('' = no project) — { pay: {project: open}, rec: {project: open} } — as the
// matching left them. A payment clears the dues of its own project first, then the person's other dues, so when a
// payment is allocated (the Allocate box of the entry form) each due is offered with its project and its part is
// saved for that project.
// asOf (a date): only the dues booked on or before it — a payment dated that day cannot clear a due booked later.
// payTotal / recTotal = the sums.
export function duesByProject(B, D, personId, asOf) {
  const pay = {}, rec = {}, s = D.match.P[personId], add = (o, L) => { let n = 0; L.forEach(l => { if (l.left > 0.004 && (!asOf || l.date <= asOf)) { o[l.prj] = r2((o[l.prj] || 0) + l.left); n = r2(n + l.left); } }); return n; };
  const payTotal = s ? add(pay, s.pay) : 0, recTotal = s ? add(rec, s.rec) : 0;
  return { pay, rec, payTotal, recTotal, newest: s ? s.pay.concat(s.rec).reduce((m, l) => (l.left > 0.004 && l.date > m ? l.date : m), '') : '' };
}
// opts.tax    === true   → the Income Tax report: a gift paid from interest kept as payable is listed too (by law it is a gift)
// opts.credit === false  → leave out what was bought on credit (বাকি) and not paid yet
// opts.card   === false  → leave out what was bought with a credit card
// Besides the expense entries and the payments: the loss of a deposit / FDR that gave back less than was put in, and
// the capital still in an investment when it was closed (loss: true — its `t` is then not a real entry).
export function expenseRows(B, D, from, to, opts = {}) {
  const rows = [], PX = payExpense(B, D);
  D.live.forEach(t => {
    if (t.date < from || t.date > to) return;
    const pay = PX[t.id];
    if (D.prjOf(t) && !pay) return;
    if (t.type === 'deposit_withdrawal') { const g = savingGain(t); if (g < -0.004) rows.push({ t, amount: -g, due: 0, byCard: false, pay: false, loss: true }); return; }
    if (!pay && (EXPENSE_TYPES.indexOf(t.type) < 0 || D.isIncomeCharge(t) || (isRelease(t) && !opts.tax))) return;
    const byCard = !!(t.acc && B.acc[t.acc] && B.acc[t.acc].type === 'cc');
    let a = Math.abs(D.bdt(t)), due = 0;
    if (pay) a = opts.credit === false ? pay.cash : pay.full;
    else if (t.type === 'credit_purchase') { due = r2(a - Math.min(num(t.paid), a)); if (opts.credit === false) a = r2(a - due); }
    if (opts.card === false && byCard) return;
    if (a <= 0) return;
    rows.push({ t, amount: a, due, byCard, pay: !!pay });
  });
  for (const id in D.invLoss) { const x = D.invLoss[id]; if (x.date >= from && x.date <= to) rows.push({ t: x.t, amount: x.amount, due: 0, byCard: false, pay: false, loss: true }); }
  return rows;
}
// rows = income entries that are not for a project, and the other income (otherIncome: other = true) · charges = fees
// on those · projects = each project's net profit
export function incomeRows(B, D, from, to) {
  const rows = [], charges = [], PI = otherIncome(B, D);
  D.live.forEach(t => {
    if (t.date < from || t.date > to) return;
    if (PI[t.id]) { rows.push({ t, amount: PI[t.id], other: true }); return; }
    if (D.prjOf(t)) return;
    if (INCOME_TYPES.indexOf(t.type) >= 0 && num(t.amt) > 0 && !isHeld(t)) rows.push({ t, amount: D.bdt(t) });
    else if (D.isIncomeCharge(t)) charges.push({ t, amount: Math.abs(D.bdt(t)), parent: D.parentOf[t.id], kind: D.feeKind[t.id] });
  });
  return { rows, charges, projects: projectProfits(B, D, from, to) };
}
// inc = income that is not for a project, after its charges, + the other income (otherIncome) + the net profit of every project
// exp = expenses that are not for a project + payments that are expenses (payExp) + losses (a deposit that gave back
//       less, an investment closed with capital in it) · rec / pay = payments received and made (loan repayments are not payments)
// all = the plain totals with project entries counted as ordinary income and expense, and no payments (how v3 showed them)
export function periodSummary(B, D, from, to) {
  let inc = 0, exp = 0, rec = 0, pay = 0, chg = 0, payExp = 0, othInc = 0, loss = 0; const all = { inc: 0, exp: 0, chg: 0 }, PX = payExpense(B, D), PI = otherIncome(B, D);
  D.live.forEach(t => {
    if (t.date < from || t.date > to) return;
    const a = D.bdt(t), mine = !D.prjOf(t);
    if (isHeld(t) || isRelease(t)) return;                  // interest kept as a payable, and its giving away: neither income nor expense
    if (INCOME_TYPES.indexOf(t.type) >= 0) { all.inc += a; if (mine) inc += a; }
    else if (EXPENSE_TYPES.indexOf(t.type) >= 0) {
      if (D.isIncomeCharge(t)) { all.inc -= Math.abs(a); all.chg += Math.abs(a); if (mine) { inc -= Math.abs(a); chg += Math.abs(a); } }
      else { all.exp += Math.abs(a); if (mine) exp += Math.abs(a); }
    }
    else if (t.type === 'receive_payment') { if (!t.so) rec += Math.abs(a); }                    // Received / Paid = payments only, the same figures as the
    else if (t.type === 'make_payment' || t.type === 'pay_bill') { if (!t.so) pay += Math.abs(a); }  // Payments page (not loan repayments; not set-offs: no money moved)
    else if (t.type === 'deposit_withdrawal') { const g = savingGain(t); if (g < 0) loss -= g; }
    if (PX[t.id]) payExp += PX[t.id].full;                  // payments that are expenses (see payExpense)
    if (PI[t.id]) othInc += PI[t.id];                       // payments received that are income, deposit profit, investment gain
  });
  for (const id in D.invLoss) { const x = D.invLoss[id]; if (x.date >= from && x.date <= to) loss += x.amount; }
  exp += payExp + loss; inc += othInc;
  const prj = projectProfits(B, D, from, to).reduce((x, p) => x + p.profit, 0); inc += prj;
  return { inc: r2(inc), exp: r2(exp), rec: r2(rec), pay: r2(pay), chg: r2(chg), prj: r2(prj), payExp: r2(payExp), othInc: r2(othInc), loss: r2(loss), net: r2(inc - exp), all: { inc: r2(all.inc), exp: r2(all.exp), chg: r2(all.chg) } };
}
// How many live entries use a master record (it cannot be deleted while any does).
export function refCount(B, D, coll, id) {
  let n = 0;
  D.live.forEach(t => {
    if (coll === 'acc' && (t.acc === id || t.to === id)) n++;
    else if (coll === 'ppl' && t.person === id) n++;
    else if (coll === 'prj' && t.prj === id) n++;
    else if (coll === 'inv' && t.inv === id) n++;
    else if (coll === 'cat' && (t.cat === id || t.sub === id)) n++;
    else if ((coll === 'dep' || coll === 'fdr' || coll === 'loan') && t.link === id) n++;
  });
  return n;
}
export const findByName = (B, coll, name, extra) => { const q = lc(name); for (const id in B[coll]) { const r = B[coll][id]; if (!r.d && lc(r.name) === q && (!extra || extra(r))) return r; } return null; };
