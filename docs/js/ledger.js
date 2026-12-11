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
import { num, r2, lc, byDateDesc, byDateAsc, MAIN } from './util.js';

export const INCOME_TYPES = ['income', 'profit_received', 'fdr_interest'];
export const EXPENSE_TYPES = ['expense', 'credit_purchase'];
export const NO_CASH = ['add_receivable', 'add_payable', 'settlement'];
export const INV_TYPES = ['new_investment', 'profit_received', 'capital_withdrawal'];
export const IN_TYPES = ['income', 'receive_payment', 'profit_received', 'capital_withdrawal', 'add_receivable'];
export const SIGNED_TYPES = ['adjustment', 'opening_balance'];
export const BASIC_TYPES = ['income', 'expense', 'credit_purchase', 'add_receivable', 'add_payable', 'receive_payment', 'make_payment',
  'advance_payment', 'pay_bill', 'new_investment', 'profit_received', 'capital_withdrawal', 'adjustment', 'opening_balance'];
// an entry that opens a record of its own (the loan, the deposit, the FDR), and the entries that belong to one
export const OWNER = { loan_given: 'loan', loan_received: 'loan', new_deposit: 'dep', new_fdr: 'fdr' };
export const LINKED_TYPES = ['deposit_withdrawal', 'fdr_interest', 'loan_repay_received', 'loan_repay_paid'];
export const COST_TYPES = ['expense', 'credit_purchase', 'make_payment', 'pay_bill', 'advance_payment'];
export const TYPE_LABEL = {
  income: 'Income', expense: 'Expense', credit_purchase: 'Bought on credit (বাকি)', transfer: 'Transfer',
  loan_given: 'Loan Given', loan_received: 'Loan Received', loan_repay_received: 'Loan Repayment Received', loan_repay_paid: 'Loan Repayment Paid',
  add_receivable: 'Add Receivable', add_payable: 'Add Payable', receive_payment: 'Receive Payment', make_payment: 'Make Payment',
  advance_payment: 'Advance Payment', pay_bill: 'Pay Bill', new_investment: 'New Investment', profit_received: 'Profit Received',
  capital_withdrawal: 'Capital Withdrawal', new_deposit: 'New Deposit', deposit_withdrawal: 'Deposit / FDR Withdrawal', new_fdr: 'New FDR',
  fdr_interest: 'FDR Interest', adjustment: 'Adjustment', opening_balance: 'Opening Balance', settlement: 'Net Settlement'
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
  const D = { acc: {}, ppl: {}, prj: {}, inv: {}, loan: {}, dep: {}, fdr: {}, byLink: {}, live: [], feeKind: {}, parentOf: {} };
  const each = (c, f) => { const o = B[c]; for (const k in o) if (!o[k].d) f(o[k]); };
  each('acc', a => { D.acc[a.id] = 0; });
  each('ppl', p => { D.ppl[p.id] = { recv: 0, pay: 0, lrecv: 0, lpay: 0, stl: 0 }; });
  each('prj', p => { D.prj[p.id] = { inc: 0, incUsd: 0, exp: 0 }; });
  each('inv', v => { D.inv[v.id] = { cap: 0, profit: 0 }; });
  each('loan', l => { D.loan[l.id] = { paid: 0, status: l.st || 'Active' }; });
  each('dep', d => { D.dep[d.id] = { principal: num(d.principal), status: d.st || 'Active' }; });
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
    if (INV_TYPES.indexOf(type) >= 0 && t.inv) {
      if (type === 'new_investment') bump(D.inv, t.inv, 'cap', abs);
      else if (type === 'profit_received') bump(D.inv, t.inv, 'profit', abs);
      else bump(D.inv, t.inv, 'cap', -abs);
    }
    if ((type === 'loan_repay_received' || type === 'loan_repay_paid') && t.link) bump(D.loan, t.link, 'paid', abs);
    if (type === 'fdr_interest' && t.link) bump(D.fdr, t.link, 'interest', abs);
  });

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
    D.feeKind[f.id] = INCOME_TYPES.indexOf(p.type) >= 0 ? 'income' : (p.type === 'transfer' && accCur(B, p.acc) !== 'BDT') ? 'withdraw' : 'cost';
  });
  D.live.sort(byDateDesc);
  D.fxv = fxValuation(B, D);
  D.bdt = t => { const v = D.fxv[t.id]; return v && INCOME_TYPES.indexOf(t.type) >= 0 && isLive(t) ? v.value : num(t.amt); };
  D.isIncomeCharge = t => { const k = D.feeKind[t.id]; return k === 'income' || k === 'withdraw'; };
  D.prjOf = t => t.prj || (D.parentOf[t.id] && D.parentOf[t.id].prj) || '';
  return D;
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
    const a = B.acc[id]; if (a.st === 'Inactive') continue;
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
  r.netWorth = r.liquid + r.foreignBdt + r.cc + r.inv + r.rec - r.pay + r.dep + r.fdr;
  Object.keys(r).forEach(k => { if (typeof r[k] === 'number') r[k] = r2(r[k]); });
  return r;
}

// What is owed each way with one person, from the totals in D.ppl (recv and pay hold dues and loans together).
// A PAYMENT IS NOT A LOAN — neither a repayment of one, nor a new one.
//   · Receive Payment / Make Payment are taken off the dues. A loan is lowered only by its own Loan Repayment entries.
//   · What is paid beyond the dues is simply a payment (Make Payment: an expense). It does not lower a loan, and it
//     does not turn into money the other side owes back: paying someone ৳500 for work does not make them owe you ৳500.
//     (overPaid / overRecv say how much went beyond the dues, for the note on the person's page; no balance uses them.)
//   · A net settlement sets dues against dues. (One made by an older version may have gone further; that part is
//     taken off the loans, as it was then, so no balance changes.)
// asset / liab = what is owed to you / by you: dues still open + loans still open. recv / pay are the same two
// figures under the names the pages use; net = recv − pay. The Dashboard, the balance sheet, Debts & Credits and
// the person's own page all show these, so they always agree.
export function owed(p) {
  p = p || {}; const S = num(p.stl);
  const side = (tot, loan) => { loan = num(loan); const d = num(tot) + S - loan, a = Math.max(0, d); return { due: r2(Math.max(0, a - S)), loan: r2(Math.max(0, Math.max(0, loan) - Math.max(0, S - a))), over: r2(Math.max(0, -d)) }; };
  const r = side(p.recv, p.lrecv), y = side(p.pay, p.lpay), asset = r2(r.due + r.loan), liab = r2(y.due + y.loan);
  return { recvDue: r.due, recvLoan: r.loan, overRecv: r.over, payDue: y.due, payLoan: y.loan, overPaid: y.over, asset, liab,
    recv: asset, pay: liab, net: r2(asset - liab) };
}
// One person's statement, oldest first: after each entry, what is owed each way by the same rule (owed) —
// dA / dL = how the entry moved what they owe you / what you owe them · over = the part of a payment beyond the dues ·
// net = the balance after it (+ they owe you). The person's page shows it, and the shared picture is drawn from it.
export function personStatement(B, D, personId) {
  const MOVE = { add_receivable: ['recv', 1], loan_given: ['recv', 1], receive_payment: ['recv', -1], loan_repay_received: ['recv', -1], add_payable: ['pay', 1], loan_received: ['pay', 1], make_payment: ['pay', -1], loan_repay_paid: ['pay', -1] };
  const c = { recv: 0, pay: 0, lrecv: 0, lpay: 0, stl: 0 }; let was = owed(c);
  return D.live.filter(t => t.person === personId).sort(byDateAsc).map(t => { const a = Math.abs(num(t.amt)), m = MOVE[t.type], l = LOAN_MAP[t.type];
    if (t.type === 'credit_purchase') c.pay += a - Math.min(num(t.paid), a); else if (m) c[m[0]] += m[1] * a; if (l) c[l[0]] += l[1] * a;
    if (t.type === 'settlement') { c.recv -= num(t.net); c.pay -= num(t.net); c.stl += num(t.net); }
    const o = owed(c), dA = r2(o.asset - was.asset), dL = r2(o.liab - was.liab), over = t.type === 'make_payment' ? r2(a + dL) : t.type === 'receive_payment' ? r2(a + dA) : 0; was = o;
    return { t, dA, dL, over, net: o.net }; });
}
// Where you stand with one person: what is owed both ways and their open loans.
export function standing(B, D, personId) {
  const o = owed(D.ppl[personId]), loans = [];
  for (const id in B.loan) { const l = B.loan[id]; if (l.d || l.person !== personId || !D.loan[id] || D.loan[id].status !== 'Active') continue; loans.push({ id, name: l.name, type: l.type, left: r2(num(l.amount) - D.loan[id].paid) }); }
  return Object.assign(o, { loans });
}

// ---------------------------------------------------------------- project profit: one calculation for Projects and Tax
// Income / Profit count when received. Add Receivable counts when booked; the later Payment Received is not counted
// again. Expense / Pay Bill / Advance count when paid. Add Payable / বাকি count when booked; the later Make Payment
// is not counted again. A Make Payment with nothing owed is a cost. Charges on project income are kept apart.
export function projectEvents(B, D) {
  if (D._pev) return D._pev;
  const ev = [], owe = {}, due = {};
  D.live.filter(t => t.type !== 'transfer' && D.prjOf(t)).slice().sort(byDateAsc).forEach(t => {
    const pj = D.prjOf(t), who = pj + '|' + (t.person || ''), a = Math.abs(D.bdt(t)), e = { pj, date: t.date, inc: 0, cost: 0, chg: 0 }, kind = D.feeKind[t.id];
    if (kind === 'income' || kind === 'withdraw') e.chg = a;
    else if (t.type === 'income' || t.type === 'profit_received') e.inc = a;
    else if (t.type === 'add_receivable') { e.inc = a; due[who] = (due[who] || 0) + a; }
    else if (t.type === 'receive_payment') { const m = Math.min(a, due[who] || 0); due[who] = (due[who] || 0) - m; e.inc = a - m; }
    else if (t.type === 'expense' || t.type === 'pay_bill' || t.type === 'advance_payment') e.cost = a;
    else if (t.type === 'add_payable' || t.type === 'credit_purchase') { e.cost = a; owe[who] = (owe[who] || 0) + a; }
    else if (t.type === 'make_payment') { const m2 = Math.min(a, owe[who] || 0); owe[who] = (owe[who] || 0) - m2; e.cost = a - m2; }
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
  return D.live.filter(t => t.date >= from && t.date <= to && !D.prjOf(t) && !skip[t.id] && COST_TYPES.indexOf(t.type) >= 0 && !t.kind &&
    (/project/i.test(catName(t.cat) + ' ' + catName(t.sub)) || (t.person && team[t.person])))
    .map(t => { const m = t.person && team[t.person]; return { t, guess: m ? Object.keys(m).sort((a, b) => m[b] - m[a])[0] : projects.length === 1 ? projects[0] : '' }; });
}
// The name an income is listed under: its category; for investment profit, the investment; else the entry type.
export const srcLabel = (B, t) => (t.cat && B.cat[t.cat] && !B.cat[t.cat].d && B.cat[t.cat].name) || (t.inv && B.inv[t.inv] && !B.inv[t.inv].d && B.inv[t.inv].name) || typeLabel(t.type);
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
// Payments count as expenses too: Pay Bill, Advance Payment and Make Payment (not those entered for a project).
// A Make Payment is matched, oldest due first, against the DUES owed to that person, so nothing is counted twice:
//   · the part that pays off a purchase on credit (বাকি) is not a second expense — that purchase is already an
//     expense, in full, on its own date.
// A payment is never read as a loan repayment: money borrowed is given back with a Loan Repayment entry (which is
// not an expense, and is what lowers the loan). A Make Payment to someone who lent you money is a payment like any other.
// Returned for every such entry:  full = what counts as expense (with বাকি purchases counted in full)
//                                 cash = what counts when only PAID expenses are shown (বাকি purchases counted for the part paid,
//                                        so the payment that clears the বাকি later counts here)
export const PAY_EXPENSE_TYPES = ['pay_bill', 'advance_payment', 'make_payment'];
export function payExpense(B, D) {
  if (D._pex) return D._pex;
  const out = {}, lots = {}, q = t => { const k = D.prjOf(t) + '|' + t.person; return lots[k] || (lots[k] = []); };
  const take = (L, want) => { const got = { cp: 0, ap: 0 }; for (const l of L) { if (want <= 0.004) break; if (l.left <= 0) continue; const m = Math.min(l.left, want); l.left = r2(l.left - m); want = r2(want - m); got[l.k] = r2(got[l.k] + m); } return got; };
  D.live.slice().sort(byDateAsc).forEach(t => {
    const a = Math.abs(D.bdt(t));
    if (t.type === 'pay_bill' || t.type === 'advance_payment') { out[t.id] = { full: r2(a), cash: r2(a) }; return; }
    if (!t.person) return;
    if (t.type === 'credit_purchase') { const due = r2(Math.abs(num(t.amt)) - Math.min(num(t.paid), Math.abs(num(t.amt)))); if (due > 0) q(t).push({ k: 'cp', left: due }); }
    else if (t.type === 'add_payable') q(t).push({ k: 'ap', left: r2(a) });
    else if (t.type === 'settlement' && num(t.net) > 0) take(q(t), num(t.net));
    else if (t.type === 'make_payment') { const x = take(q(t), a); out[t.id] = { full: r2(a - x.cp), cash: r2(a) }; }
  });
  return (D._pex = out);
}
// Open dues with one person, by project ('' = no project) — { pay: {project: open}, rec: {project: open} }.
// The rules above (and projectEvents) match a payment only with dues of the SAME project: a Make Payment entered for
// another project, or for none, does not clear them and is counted as a cost of its own. So when a payment is allocated
// (the Allocate box of the entry form), each due is offered with its project and its part is saved for that project.
export function duesByProject(B, D, personId) {
  const pay = {}, rec = {}, add = (o, k, v) => { o[k] = r2(Math.max(0, (o[k] || 0) + v)); };
  D.live.slice().sort(byDateAsc).forEach(t => {
    if (t.person !== personId) return; const k = D.prjOf(t), a = Math.abs(num(t.amt));
    if (t.type === 'credit_purchase') add(pay, k, a - Math.min(num(t.paid), a)); else if (t.type === 'add_payable') add(pay, k, a); else if (t.type === 'make_payment') add(pay, k, -a);
    else if (t.type === 'add_receivable') add(rec, k, a); else if (t.type === 'receive_payment') add(rec, k, -a);
    else if (t.type === 'settlement' && num(t.net) > 0) { add(pay, '', -num(t.net)); add(rec, '', -num(t.net)); }
  });
  return { pay, rec };
}
// opts.credit === false  → leave out what was bought on credit (বাকি) and not paid yet
// opts.card   === false  → leave out what was bought with a credit card
export function expenseRows(B, D, from, to, opts = {}) {
  const rows = [], PX = payExpense(B, D);
  D.live.forEach(t => {
    if (t.date < from || t.date > to || D.prjOf(t)) return;
    const pay = PX[t.id];
    if (!pay && (EXPENSE_TYPES.indexOf(t.type) < 0 || D.isIncomeCharge(t))) return;
    const byCard = !!(t.acc && B.acc[t.acc] && B.acc[t.acc].type === 'cc');
    let a = Math.abs(D.bdt(t)), due = 0;
    if (pay) a = opts.credit === false ? pay.cash : pay.full;
    else if (t.type === 'credit_purchase') { due = r2(a - Math.min(num(t.paid), a)); if (opts.credit === false) a = r2(a - due); }
    if (opts.card === false && byCard) return;
    if (a <= 0) return;
    rows.push({ t, amount: a, due, byCard, pay: !!pay });
  });
  return rows;
}
// rows = income entries that are not for a project · charges = fees on those · projects = each project's net profit
export function incomeRows(B, D, from, to) {
  const rows = [], charges = [];
  D.live.forEach(t => {
    if (t.date < from || t.date > to || D.prjOf(t)) return;
    if (INCOME_TYPES.indexOf(t.type) >= 0 && num(t.amt) > 0) rows.push({ t, amount: D.bdt(t) });
    else if (D.isIncomeCharge(t)) charges.push({ t, amount: Math.abs(D.bdt(t)), parent: D.parentOf[t.id], kind: D.feeKind[t.id] });
  });
  return { rows, charges, projects: projectProfits(B, D, from, to) };
}
// inc = income that is not for a project, after its charges, + the net profit of every project · exp = expenses that are not for a project
//       + payments that are expenses (payExp) · rec / pay = payments received and made (loan repayments are not payments)
// all = the plain totals with project entries counted as ordinary income and expense, and no payments (how v3 showed them)
export function periodSummary(B, D, from, to) {
  let inc = 0, exp = 0, rec = 0, pay = 0, chg = 0, payExp = 0; const all = { inc: 0, exp: 0, chg: 0 }, PX = payExpense(B, D);
  D.live.forEach(t => {
    if (t.date < from || t.date > to) return;
    const a = D.bdt(t), mine = !D.prjOf(t);
    if (INCOME_TYPES.indexOf(t.type) >= 0) { all.inc += a; if (mine) inc += a; }
    else if (EXPENSE_TYPES.indexOf(t.type) >= 0) {
      if (D.isIncomeCharge(t)) { all.inc -= Math.abs(a); all.chg += Math.abs(a); if (mine) { inc -= Math.abs(a); chg += Math.abs(a); } }
      else { all.exp += Math.abs(a); if (mine) exp += Math.abs(a); }
    }
    else if (t.type === 'receive_payment') { if (!t.so) rec += Math.abs(a); }                    // Received / Paid = payments only, the same figures as the
    else if (t.type === 'make_payment' || t.type === 'pay_bill') { if (!t.so) pay += Math.abs(a); }  // Payments page (not loan repayments; not set-offs: no money moved)
    if (mine && PX[t.id]) payExp += PX[t.id].full;          // payments that are expenses (see payExpense)
  });
  exp += payExp;
  const prj = projectProfits(B, D, from, to).reduce((x, p) => x + p.profit, 0); inc += prj;
  return { inc: r2(inc), exp: r2(exp), rec: r2(rec), pay: r2(pay), chg: r2(chg), prj: r2(prj), payExp: r2(payExp), net: r2(inc - exp), all: { inc: r2(all.inc), exp: r2(all.exp), chg: r2(all.chg) } };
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
