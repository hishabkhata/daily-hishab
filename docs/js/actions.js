// Daily Hishab — everything that changes the book. Each action checks its input, writes, and returns
// {ok:true, …} or {error:'message for the user'}. Nothing here touches the screen or the network.
import { S, get, list, put, patch, remove, batch, getD, setting, setSetting } from './store.js';
import { BASIC_TYPES, IN_TYPES, SIGNED_TYPES, NO_CASH, INV_TYPES, OWNER, LINKED_TYPES, GIFT_KINDS, giftKind, isHeld, isRelease, isLive, accCur, rateOf, typeLabel, refCount, findByName, currencies, owed, duesByProject } from './ledger.js';
import * as cards from './cards.js';
import { num, r2, str, lc, uid, today, isDate, MAIN } from './util.js';

let ctx = { id: '', name: 'system', role: 'Admin' };
export const setUser = u => { ctx = u || { id: '', name: 'system', role: 'Admin' }; };
export const user = () => ctx;
export const isAdmin = () => ctx.role === 'Admin';
const err = m => ({ error: m });
const ok = o => Object.assign({ ok: true }, o || {});
const ACCT_TYPES = ['cash', 'bank', 'mfs', 'wallet', 'cc'];
export const FEE_CAT = 'Bank & Transfer Charges';
const NO_FEE = ['add_receivable', 'add_payable', 'adjustment', 'opening_balance'];
export const feeAllowed = type => NO_FEE.indexOf(type) < 0;

// ------------------------------------------------------------------ entries
function postTxn(t) {
  const row = Object.assign({ id: uid('T'), date: today(), desc: '', cat: '', sub: '', acc: '', person: '', prj: '', inv: '', note: '', ref: '', link: '', st: '' }, t);
  row.amt = r2(row.amt); row.by = row.by || ctx.name; row.at = row.at || new Date().toISOString();
  Object.keys(row).forEach(k => { if (row[k] === undefined) delete row[k]; });
  return put('tx', row);
}
// The category a fee goes to (by id or name). Created the first time it is needed.
function feeCatId(v) {
  if (v && get('cat', v)) return v;
  const name = str(v) || FEE_CAT, c = findByName(S.B, 'cat', name, x => x.type === 'expense' && !x.parent);
  return c ? c.id : put('cat', { id: uid('C'), name, type: 'expense', parent: '', budget: 0, color: '#6B7280' }).id;
}
// A service fee is its own expense, linked to its entry. Its id is fixed by the entry, so it can never be doubled.
function postFee(parent, feeBdt, feeCat, fx) {
  const id = 'F' + parent.id, old = S.B.tx[id];
  if (!(feeBdt > 0) || !parent.acc) { if (old && isLive(old)) patch('tx', id, { st: 'X' }); return; }
  postTxn({ id, date: parent.date, desc: 'Service Fee — ' + parent.desc, type: 'expense', cat: feeCatId(feeCat), acc: parent.acc, amt: -feeBdt,
    fx: fx || undefined, prj: parent.prj || '', link: parent.id, kind: 'fee', at: parent.at });   // same moment as its entry, so lists always show the entry first, its fee right under it
}
// The service fee of a transfer, loan, deposit or FDR entry: typed in the currency of the account it is paid from.
function feeOf(d, acc) {
  const fee = Math.max(0, r2(d && d.fee)); if (!(fee > 0) || !acc) return { fee: 0, feeCat: '', feeFx: null };
  const cur = accCur(S.B, acc), r = cur === 'BDT' ? 1 : rateOf(S.B, cur);
  return { fee: r2(fee * r), feeCat: feeCatId(d.feeCat), feeFx: cur === 'BDT' ? null : { c: cur, a: fee, r } };
}
// Every entry is made in two steps, so that adding and editing follow the same rules:
//   build…(d)  checks what the form sends and returns what would be written — {t: the entry, rec: its own record
//              (a loan, a deposit, an FDR) when it has one, feeFx} — or {error}. Nothing is saved.
//   commit(b)  writes it: the record, the entry, its fee. When editing, `keep` carries the ids and what stays.
function commit(b, keep) {
  keep = keep || {}; let link = b.t.link || '';
  if (b.rec) { const id = keep.rec || uid(b.rec[2]); put(b.rec[0], Object.assign({}, keep.recOld, b.rec[1], { id })); link = id; }
  const row = postTxn(Object.assign({}, b.t, { link }, keep.row));
  postFee(row, row.fee, row.feeCat, b.feeFx);
  return { row, link };
}
// Notes and Reference are kept on every type of entry (loans, deposits and FDR used to drop them)
const text3 = d => ({ note: str(d.note), ref: str(d.ref) });

// An inactive account takes no new entries. (self = the entry being edited: it may stay on the account it is already on.)
const dormant = (id, self) => { const a = id ? get('acc', id) : null; return a && a.st === 'Inactive' && !(self && (self.acc === id || self.to === id)) ? '“' + a.name + '” is inactive. Make it active again (Accounts), or choose another account.' : ''; };
// Check and normalise what the Add Entry form (or the shopping checkout) sends.
function buildBasic(d, self) {
  d = d || {};
  const B = S.B, type = str(d.type);
  if (BASIC_TYPES.indexOf(type) < 0) return err('Unsupported type: ' + type);
  if (!isDate(d.date)) return err('Invalid date');
  // noCash: a Receive / Make Payment that is part of a set-off — the due goes down, no account is touched (see setOff)
  const noCash = !!d.noCash && (type === 'receive_payment' || type === 'make_payment');
  let acct = noCash ? '' : str(d.acc); const person = str(d.person), prj = str(d.prj), inv = str(d.inv), cur = noCash ? 'BDT' : str(d.cur).toUpperCase() || 'BDT';
  if (acct && !get('acc', acct)) return err('Account not found');
  if (dormant(acct, self)) return err(dormant(acct, self));
  if (person && !get('ppl', person)) return err('Person not found');
  if (prj && !get('prj', prj)) return err('Project not found');
  const entered = num(d.amount), signed = SIGNED_TYPES.indexOf(type) >= 0;
  if (signed ? entered === 0 : Math.abs(entered) <= 0) return err('Enter amount');
  const bdtOnly = type === 'credit_purchase' || type === 'add_receivable' || type === 'add_payable';
  let fx = d.fxRaw || null, bdt = Math.abs(entered), rate = 1;
  if (!fx) {
    const ac = acct ? accCur(B, acct) : 'BDT';
    if (ac !== 'BDT' && cur !== ac && NO_CASH.indexOf(type) < 0) return err('That account holds ' + ac + ' — enter the amount in ' + ac);
    if (cur !== 'BDT') {
      if (bdtOnly) return err('This entry is recorded in ' + MAIN.sym.trim());
      rate = num(d.rate); if (!(rate > 0)) return err('Enter the ' + cur + ' rate');
      if (!currencies(B).some(c => c.code === cur)) return err('Currency ' + cur + ' is not set up (Settings → Currencies)');
      fx = { c: cur, a: Math.abs(entered), r: rate }; bdt = r2(Math.abs(entered) * rate);
    }
  } else rate = num(fx.r) || 1;
  let amount = signed ? (entered < 0 ? -bdt : bdt) : IN_TYPES.indexOf(type) >= 0 ? bdt : -bdt;
  if (NO_CASH.indexOf(type) >= 0) { acct = ''; if (!person) return err('Select a person'); }
  if ((type === 'receive_payment' || type === 'make_payment') && !person) return err('Select a person');
  if (INV_TYPES.indexOf(type) >= 0) { if (!inv) return err('Select an investment'); if (!get('inv', inv)) return err('Investment not found'); }
  let paid;
  if (type === 'credit_purchase') {
    if (!person) return err('Person/Business is mandatory for a credit purchase');
    paid = r2(Math.min(Math.max(num(d.paid), 0), bdt));
    if (paid > 0 && !acct) return err('Select the account you paid from');
    if (paid === 0) acct = '';
    amount = -bdt;
  } else if (!acct && !noCash && ['income', 'expense', 'gift', 'receive_payment', 'make_payment', 'advance_payment', 'pay_bill', 'profit_received', 'capital_withdrawal', 'opening_balance', 'adjustment'].indexOf(type) >= 0) return err('Select an account');
  let cat = str(d.cat), sub = str(d.sub);
  if (INV_TYPES.indexOf(type) >= 0) { cat = ''; sub = ''; }
  if (cat && !get('cat', cat)) return err('Category not found');
  if (sub) { const sc = get('cat', sub); if (!sc || sc.parent !== cat) sub = ''; }
  let fee = Math.max(0, num(d.fee)), feeFx = null;
  if (!feeAllowed(type) || !acct) fee = 0;
  if (fee > 0 && fx && fx.c !== 'BDT' && !d.feeIsBdt) { feeFx = { c: fx.c, a: fee, r: rate }; fee = r2(fee * rate); }
  // a gift keeps its kind. "Other" is not a kind any more: only the entry that already has it keeps it through an edit
  const gk = type === 'gift' ? (GIFT_KINDS.some(k => k[0] === str(d.gk)) || (self && self.type === 'gift' && str(d.gk) && self.gk === str(d.gk)) ? str(d.gk) : 'donation') : '';
  // a gift paid out of the interest kept as a payable (ledger.js: isRelease): not more than is still kept. Being edited, it gives its own part back first.
  const rel = type === 'gift' && !!d.rel;
  if (rel) { const open = r2(getD().intPay + (isRelease(self) ? Math.abs(num(self.amt)) : 0)); if (!(open > 0.004)) return err('No interest is kept as payable'); if (Math.abs(amount) > open + 0.005) return err('Only ' + open + ' of interest is kept as payable — give the rest as an ordinary gift (or split the amount)'); }
  const t = { date: d.date, desc: str(d.desc) || (gk ? giftKind({ type, gk }) : typeLabel(type)), type, gk: gk || undefined, cat, sub, acc: acct, amt: amount, person, prj, inv,
    note: str(d.note), ref: str(d.ref), fee: r2(fee), feeCat: fee > 0 ? feeCatId(d.feeCat) : '' };
  if (fx) t.fx = fx; if (paid !== undefined) t.paid = paid; if (noCash) t.so = 1;
  if (rel) { t.rel = 1; t.prj = ''; }             // it is not a cost of anything — not of a project either
  return { t, feeFx };
}
export function addEntry(d) {
  const b = buildBasic(d); if (b.error) return b;
  return batch(() => { const row = commit(b, { row: d.id ? { id: d.id } : null }).row; return ok({ id: row.id }); });
}
function buildTransfer(d, self) {
  d = d || {};
  const B = S.B, from = str(d.from), to = str(d.to), amt = Math.abs(num(d.amount)), fee = Math.max(0, num(d.fee));
  if (!isDate(d.date)) return err('Invalid date');
  if (!from || !to) return err('Select both accounts');
  if (from === to) return err('Same account');
  if (!get('acc', from) || !get('acc', to)) return err('Account not found');
  if (dormant(from, self) || dormant(to, self)) return err(dormant(from, self) || dormant(to, self));
  if (amt <= 0) return err('Enter amount');
  const fc = accCur(B, from), tc = accCur(B, to), rate = num(d.rate);
  let recv = amt, r = fc === 'BDT' ? 1 : rateOf(B, fc);
  if (fc !== tc) {
    if (rate <= 0) return err('Enter exchange rate');
    r = fc === 'BDT' ? 1 : rate;
    recv = fc === 'BDT' ? amt / rate : tc === 'BDT' ? amt * rate : amt * rate / (rateOf(B, tc) || 1);
    if (num(d.recv) > 0) recv = num(d.recv);
  }
  return { t: Object.assign({ date: d.date, desc: str(d.desc) || 'Transfer', type: 'transfer', acc: from, to, amt: -r2(amt * r),
    fx: fc !== 'BDT' ? { c: fc, a: amt, r } : undefined, recv: r2(recv), rate: fc !== tc ? rate : undefined,
    fee: fee > 0 ? r2(fee * r) : 0, feeCat: fee > 0 ? feeCatId(d.feeCat) : '' }, text3(d)), feeFx: fee > 0 && fc !== 'BDT' ? { c: fc, a: fee, r } : null };
}
export function addTransfer(d) {
  const b = buildTransfer(d); if (b.error) return b;
  return batch(() => ok({ id: commit(b, { row: { id: uid('TRF') } }).row.id }));
}

// ------------------------------------------------------------------ deposits, FDR, loans
const validAcc = a => !a || !!get('acc', a);
const creator = (coll, id) => list('tx').find(t => t.link === id && OWNER[t.type] === coll && isLive(t));
function buildSaving(kind, d, self) {
  d = d || {}; const fdr = kind === 'fdr', name = str(d.name), p = Math.abs(num(d.principal));
  if (!name) return err('Enter a name');
  if (p <= 0) return err('Enter the principal amount');
  if (!validAcc(d.acc)) return err('Account not found');
  if (dormant(str(d.acc), self)) return err(dormant(str(d.acc), self));
  if (d.acc && accCur(S.B, d.acc) !== 'BDT') return err('Choose a ' + MAIN.sym.trim() + ' account');
  const opened = isDate(d.opened) ? d.opened : isDate(d.date) ? d.date : today(), f = feeOf(d, str(d.acc));
  return { rec: [fdr ? 'fdr' : 'dep', { name, bank: str(d.bank), principal: p, rate: num(d.rate), opened, maturity: isDate(d.maturity) ? d.maturity : '' }, fdr ? 'FDR' : 'DEP'],
    t: Object.assign({ date: opened, desc: str(d.desc) || (fdr ? 'New FDR: ' : 'New Deposit: ') + name, type: fdr ? 'new_fdr' : 'new_deposit', acc: str(d.acc), amt: -p, fee: f.fee, feeCat: f.feeCat }, text3(d)), feeFx: f.feeFx };
}
export function addSaving(kind, d) {
  const b = buildSaving(kind, d); if (b.error) return b;
  return batch(() => ok({ id: commit(b).link }));
}
// self = the entry being edited (its own effect is left out of the checks)
function buildWithdraw(id, d, self) {
  d = d || {}; const coll = get('dep', id) ? 'dep' : get('fdr', id) ? 'fdr' : '', D = getD();
  if (!coll) return err('Deposit not found');
  const mine = !!self && self.type === 'deposit_withdrawal' && self.link === id;
  if (D[coll][id].status !== 'Active' && !mine) return err('It is not active');
  if (!d.acc || !get('acc', d.acc)) return err('Select the account that receives the money');
  if (dormant(d.acc, self)) return err(dormant(d.acc, self));
  const cr = creator(coll, id), principal = mine ? (cr ? Math.abs(num(cr.amt)) : num(self.principal)) : D[coll][id].principal, amt = Math.abs(num(d.amount)) || principal, name = get(coll, id).name, f = feeOf(d, str(d.acc));
  return { t: Object.assign({ date: isDate(d.date) ? d.date : today(), desc: str(d.desc) || (coll === 'fdr' ? 'FDR Encashed: ' : 'Deposit Withdrawal: ') + name, type: 'deposit_withdrawal', acc: d.acc, amt, principal, link: id, fee: f.fee, feeCat: f.feeCat }, text3(d)), feeFx: f.feeFx };
}
export function withdrawSaving(id, d) {
  const b = buildWithdraw(id, d); if (b.error) return b;
  return batch(() => { commit(b); return ok(); });
}
// INTEREST RECEIVED — of an FDR, of a deposit (DPS, savings), or of a bank account itself (no record: id ''). d.hold: "Transfer to
// Payable" — the money comes in, but as a payable (interest to give away), not as income (ledger.js: isHeld).
function buildInterest(id, d, self) {
  d = d || {}; id = str(id); const coll = !id ? '' : get('fdr', id) ? 'fdr' : get('dep', id) ? 'dep' : null; if (coll === null) return err('Deposit / FDR not found');
  const amt = Math.abs(num(d.amount)); if (amt <= 0) return err('Enter amount');
  if (!d.acc || !get('acc', d.acc)) return err('Select the account');
  if (dormant(d.acc, self)) return err(dormant(d.acc, self));
  const f = feeOf(d, str(d.acc));
  const t = Object.assign({ date: isDate(d.date) ? d.date : today(), desc: str(d.desc) || (coll ? (coll === 'fdr' ? 'FDR Interest: ' : 'Deposit Interest: ') + get(coll, id).name : 'Interest received'), type: 'fdr_interest', acc: d.acc, amt, fee: f.fee, feeCat: f.feeCat }, text3(d));
  if (id) t.link = id; if (d.hold) t.hold = 1;
  return { t, feeFx: f.feeFx };
}
export function fdrInterest(id, d) {
  const b = buildInterest(id, d); if (b.error) return b;
  return batch(() => { commit(b); return ok(); });
}
function buildLoan(d, self) {
  d = d || {}; const name = str(d.name), amt = Math.abs(num(d.amount)), person = str(d.person), type = d.type === 'received' ? 'received' : 'given';
  if (!name) return err('Enter loan name');
  if (amt <= 0) return err('Enter amount');
  if (!person || !get('ppl', person)) return err('Select a person');
  if (!validAcc(d.acc)) return err('Account not found');
  if (dormant(str(d.acc), self)) return err(dormant(str(d.acc), self));
  if (d.acc && accCur(S.B, d.acc) !== 'BDT') return err('Choose a ' + MAIN.sym.trim() + ' account');
  const date = isDate(d.date) ? d.date : today(), f = feeOf(d, str(d.acc));
  return { rec: ['loan', { name, type, person, amount: amt, date, due: isDate(d.due) ? d.due : '', rate: num(d.rate) }, 'LN'],
    t: Object.assign({ date, desc: str(d.desc) || (type === 'given' ? 'Loan Given: ' : 'Loan Received: ') + name, type: type === 'given' ? 'loan_given' : 'loan_received', acc: str(d.acc), amt: type === 'given' ? -amt : amt, person, fee: f.fee, feeCat: f.feeCat }, text3(d)), feeFx: f.feeFx };
}
export function addLoan(d) {
  const b = buildLoan(d); if (b.error) return b;
  return batch(() => ok({ id: commit(b).link }));
}
function buildRepay(id, d, self) {
  d = d || {}; const l = get('loan', id), D = getD(); if (!l) return err('Loan not found');
  const mine = !!self && (self.type === 'loan_repay_received' || self.type === 'loan_repay_paid') && self.link === id;
  if (D.loan[id].status !== 'Active' && !mine) return err('Loan is not active');
  if (d.noCash) d = Object.assign({}, d, { acc: '', fee: 0 });      // repaid by a set-off: no account is touched
  if (!validAcc(d.acc)) return err('Account not found');
  if (dormant(str(d.acc), self)) return err(dormant(str(d.acc), self));
  const amt = Math.abs(num(d.amount)), left = r2(num(l.amount) - D.loan[id].paid + (mine ? Math.abs(num(self.amt)) : 0));
  if (amt <= 0) return err('Enter amount');
  if (amt > left + 0.005) return err('Repayment exceeds the remaining ' + left);
  const given = l.type === 'given', f = feeOf(d, str(d.acc));
  return { t: Object.assign({ date: isDate(d.date) ? d.date : today(), desc: str(d.desc) || 'Loan Repayment: ' + l.name, type: given ? 'loan_repay_received' : 'loan_repay_paid', acc: str(d.acc), amt: given ? amt : -amt, person: l.person, link: id, fee: f.fee, feeCat: f.feeCat, so: d.noCash ? 1 : undefined }, text3(d)), feeFx: f.feeFx };
}
export function repayLoan(id, d) {
  const b = buildRepay(id, d); if (b.error) return b;
  return batch(() => { commit(b); return ok(); });
}

// ------------------------------------------------------------------ one door for the Add Entry form: any type, new or edited
// d is what the form holds: type, date, amount, cur, rate, acc, from, to, cat, sub, person, prj, inv, link, paid,
// name, bank, srate (interest % a year), maturity, due, fee, feeCat, desc, ref, note (+ reason when editing).
function build(d, self) {
  const type = str(d.type);
  if (type === 'transfer') return buildTransfer(d, self);
  if (type === 'new_deposit' || type === 'new_fdr') return buildSaving(type === 'new_fdr' ? 'fdr' : 'dep', Object.assign({}, d, { principal: d.amount, rate: d.srate, opened: d.date }), self);
  if (type === 'deposit_withdrawal') return buildWithdraw(str(d.link), d, self);
  if (type === 'fdr_interest') return buildInterest(str(d.link), d, self);
  if (type === 'loan_given' || type === 'loan_received') return buildLoan(Object.assign({}, d, { type: type === 'loan_given' ? 'given' : 'received', rate: d.srate }), self);
  if (type === 'loan_repay_received' || type === 'loan_repay_paid') return buildRepay(str(d.link), d, self);
  return buildBasic(d, self);
}
export function saveEntry(d) {
  d = d || {}; const b = build(d); if (b.error) return b;
  return batch(() => { const c = commit(b, { row: d.type === 'transfer' ? { id: uid('TRF') } : null }); return ok({ id: c.row.id, link: c.link }); });
}
// One payment allocated to several things (the Allocate box of the form: so much to the dues, so much to a loan, the rest
// for new work). Each part is an entry of its own type, so every figure follows the usual rules — the loan is lowered
// only by the part the user gave to it. All parts are checked first, then saved together; `grp` ties them to each other.
export function saveParts(parts) {
  parts = (parts || []).filter(Boolean); if (!parts.length) return err('Nothing to save');
  const built = []; for (const d of parts) { const b = build(d); if (b.error) return b; built.push(b); }
  // each part was checked against the book as it is now. Together they must not take more than there is: two repayments of the
  // same loan (a split), or one gift from the interest kept as payable that is paid from two accounts
  if (built.length > 1) { const D = getD(), rep = {}; let rel = 0;
    built.forEach(b => { const t = b.t, a = Math.abs(num(t.amt)); if ((t.type === 'loan_repay_paid' || t.type === 'loan_repay_received') && t.link) rep[t.link] = r2((rep[t.link] || 0) + a); if (isRelease(t)) rel = r2(rel + a); });
    for (const id in rep) { const l = get('loan', id), left = r2(num(l.amount) - D.loan[id].paid); if (rep[id] > left + 0.005) return err('Together the parts repay ' + rep[id] + ' of “' + l.name + '” — only ' + left + ' is left of that loan'); }
    if (rel > D.intPay + 0.005) return err('Together the parts give away ' + rel + ' — only ' + D.intPay + ' of interest is kept as payable'); }
  const grp = built.length > 1 ? uid('G') : undefined;
  return batch(() => ok({ grp, ids: built.map(b => commit(b, { row: Object.assign(b.t.type === 'transfer' ? { id: uid('TRF') } : {}, { grp }) }).row.id) }));
}
// SET-OFF — what they owe you is reduced by what you owe them. No money moves. The user says what is taken from each side:
// dues (by project) and loans, on both sides, the same total. Each piece is an ordinary entry without an account —
//   they owe you:  a due → Receive Payment · a loan you gave → Loan Repayment Received
//   you owe them:  a due → Make Payment    · a loan you took → Loan Repayment Paid
// — so every figure follows the usual rules: a loan is lowered by its own repayment entry, a due by its payment, a due of
// a project inside that project. The pieces are tied by `grp`, marked `so`, and are reversed together.
// d: { date, amount, recv: [{prj, amount} | {loan, amount}], pay: [the same], note }
export function setOff(personId, d) {
  d = d || {}; const p = get('ppl', personId), D = getD(); if (!p || !D.ppl[personId]) return err('Person not found');
  if (!isDate(d.date)) return err('Invalid date');
  const o = owed(D.ppl[personId]), by = duesByProject(S.B, D, personId, d.date), amt = r2(Math.abs(num(d.amount))), max = r2(Math.min(o.recv, o.pay));
  if (!(max > 0)) return err('There is nothing to set off: it needs something owed both ways');
  if (!(amt > 0)) return err('Enter amount'); if (amt > max + 0.005) return err('At most ' + max + ' can be set off');
  const side = (rows, mine) => {              // mine = the "you owe them" side
    let sum = 0, dues = 0; const out = [];
    for (const x of rows || []) { const a = r2(num(x.amount)); if (a < 0) return err('An amount cannot be less than 0'); if (!a) continue; sum = r2(sum + a);
      if (x.loan) { const l = get('loan', x.loan); if (!l || l.person !== personId || l.type !== (mine ? 'received' : 'given')) return err('Loan not found'); out.push({ type: mine ? 'loan_repay_paid' : 'loan_repay_received', link: x.loan, amount: a }); }
      else { const k = str(x.prj), open = Math.min((by[mine ? 'pay' : 'rec'][k]) || 0, mine ? o.payDue : o.recvDue); if (a > open + 0.005) return err('Only ' + r2(open) + ' is open as dues' + (k ? ' for that project' : '') + (by.newest > d.date ? ' on ' + d.date + ' — a set-off cannot clear a due that is booked after its date' : '')); dues = r2(dues + a);
        out.push({ type: mine ? 'make_payment' : 'receive_payment', person: personId, prj: k, amount: a }); } }
    if (dues > (mine ? o.payDue : o.recvDue) + 0.005) return err('More than the open dues');
    if (Math.abs(sum - amt) > 0.005) return err((mine ? 'What you owe ' + p.name : 'What ' + p.name + ' owes you') + ': the parts add up to ' + sum + ', not ' + amt);
    return out;
  };
  const a = side(d.recv, false); if (a.error) return a; const b = side(d.pay, true); if (b.error) return b;
  const r = saveParts(a.concat(b).map(x => Object.assign(x, { noCash: true, date: d.date, desc: 'Set-off with ' + p.name, note: str(d.note) })));
  return r.error ? r : ok({ grp: r.grp, ids: r.ids, amount: amt });
}
// the Description an entry gets when none is typed (the form leaves the box empty for these, so a new name is followed)
export function autoDesc(t) {
  const n = { loan_given: 'Loan Given: ', loan_received: 'Loan Received: ', new_deposit: 'New Deposit: ', new_fdr: 'New FDR: ', loan_repay_received: 'Loan Repayment: ', loan_repay_paid: 'Loan Repayment: ', fdr_interest: t.link && get('dep', t.link) ? 'Deposit Interest: ' : 'FDR Interest: ' }[t.type];
  const rec = t.link ? get('loan', t.link) || get('dep', t.link) || get('fdr', t.link) : null;
  if (t.type === 'fdr_interest' && !rec) return 'Interest received';
  if (t.type === 'deposit_withdrawal') return rec ? (get('fdr', t.link) ? 'FDR Encashed: ' : 'Deposit Withdrawal: ') + rec.name : '';
  return n ? (rec ? n + rec.name : '') : t.type === 'transfer' ? 'Transfer' : t.type === 'gift' ? giftKind(t) : typeLabel(t.type);
}
const REC_NAME = { loan: 'loan', dep: 'deposit', fdr: 'FDR' };
// Edit an entry — ANY type, and the type itself. The entry keeps its id, so its service fee, its place in the lists and its
// edit history stay with it. What the old type left behind is looked after:
//   · a loan / deposit / FDR entry keeps its record and the record is changed with it; when the type is changed to
//     something else the record is removed (not allowed while repayments, withdrawals or interest hang on it);
//   · a repayment, withdrawal or interest entry is checked again against its loan / deposit / FDR, leaving its own
//     old amount out;
//   · a net settlement has only its amount, date and note.
// A service fee is changed through its entry; the interest and fee entries of an EMI plan come from the plan.
export function editEntry(id, d) {
  if (!isAdmin()) return err('Only an Admin can edit entries');
  const orig = S.B.tx[id]; if (!orig || !isLive(orig)) return err('This entry cannot be edited');
  if (orig.kind === 'fee') return err('A service fee is changed by editing the entry it belongs to');
  if (orig.kind) return err('This entry comes from an EMI plan — change the plan instead');
  d = d || {}; const reason = str(d.reason); if (!reason) return err('Enter a reason for this edit');
  const hist = (orig.hist || []).concat([{ at: new Date().toISOString(), by: ctx.name, reason,
    prev: { type: orig.type, amt: orig.type === 'settlement' ? num(orig.net) : orig.amt, date: orig.date, desc: orig.desc, cat: orig.cat, acc: orig.acc, to: orig.to, person: orig.person, note: orig.note } }]);
  const type = str(d.type) || orig.type, D = getD();
  if (orig.so) {                              // a set-off: its date and note, on all its pieces at once (amounts: reverse it and make it again)
    if (type !== (orig.type === 'credit_purchase' ? 'expense' : orig.type)) return err('A set-off moves no money, so it cannot become another type — reverse it instead');
    if (!isDate(d.date)) return err('Invalid date');
    return batch(() => { list('tx').filter(t => t.id === id || (orig.grp && t.grp === orig.grp && t.so && isLive(t))).forEach(t => put('tx', Object.assign({}, t, { date: d.date, note: str(d.note), edited: 1, hist: (t.hist || []).concat([{ at: new Date().toISOString(), by: ctx.name, reason, prev: { type: t.type, amt: t.amt, date: t.date, note: t.note } }]) }))); return ok({ id }); });
  }
  if (orig.type === 'settlement') {
    if (type !== 'settlement') return err('A net settlement moves no money, so it cannot become another type — reverse it instead');
    const o = owed(D.ppl[orig.person]), amt = r2(Math.abs(num(d.amount))), max = r2(Math.max(num(orig.net), Math.min(o.recvDue, o.payDue) + num(orig.net)));
    if (!(amt > 0)) return err('Enter amount'); if (amt > max + 0.005) return err('At most ' + max + ' can be netted off');
    if (!isDate(d.date)) return err('Invalid date');
    put('tx', Object.assign({}, orig, { date: d.date, net: amt, note: str(d.note), edited: 1, hist })); return ok({ id });
  }
  if (type === 'settlement') return err('Use “Set off” on the person’s page');
  const b = build(Object.assign({}, d, { type }), orig); if (b.error) return b;
  // interest kept as a payable, of which a part is already given away, cannot be taken from under those gifts
  { const was = isHeld(orig) ? Math.abs(num(orig.amt)) : 0, now = isHeld(b.t) ? Math.abs(num(b.t.amt)) : 0; if (was > now + 0.005 && D.intPay - was + now < -0.005) return err('Of the interest kept as payable, ' + D.intGiven + ' is already given away. Reverse that gift first, or keep this entry as a payable of at least ' + r2(was - D.intPay) + '.'); }
  // the record this entry opened (a loan, a deposit, an FDR), and the other entries that hang on it
  const own = OWNER[orig.type], ownId = own && orig.link && get(own, orig.link) ? orig.link : '', keepRec = !!ownId && !!b.rec && b.rec[0] === own;
  const others = ownId ? list('tx').filter(t => t.link === ownId && t.id !== id && t.kind !== 'fee' && isLive(t)) : [];
  if (ownId && !keepRec && others.length) return err('This ' + REC_NAME[own] + ' has ' + others.length + ' other entr' + (others.length > 1 ? 'ies' : 'y') + ' (repayment, withdrawal or interest). Reverse ' + (others.length > 1 ? 'them' : 'it') + ' first, or keep the type.');
  if (keepRec && own === 'loan' && others.length) {
    if (b.t.type !== orig.type) return err('This loan has repayments — reverse them before changing Loan Given ↔ Loan Received');
    const paid = D.loan[ownId] ? D.loan[ownId].paid : 0; if (b.rec[1].amount < paid - 0.005) return err(paid + ' of this loan is already repaid — the amount cannot be less');
  }
  // a purchase on an EMI plan: the plan was worked out from this amount on this card
  if (list('emi').some(p => (p.st || 'Active') === 'Active' && (p.txns || []).indexOf(id) >= 0) && (b.t.type !== 'expense' || b.t.acc !== orig.acc || Math.abs(num(b.t.amt) - num(orig.amt)) > 0.005))
    return err('This purchase is on an EMI plan. Close or delete the plan first to change its type, card or amount.');
  return batch(() => {
    if (ownId && !keepRec) remove(own, ownId);
    const basic = !b.rec && !b.t.link;
    commit(b, { rec: keepRec ? ownId : '', recOld: keepRec ? get(own, ownId) : null,
      row: Object.assign({ id, st: '', edited: 1, hist, by: orig.by, at: orig.at, batch: orig.batch, grp: orig.grp }, basic && !own && LINKED_TYPES.indexOf(orig.type) < 0 && orig.link ? { link: orig.link } : null) });
    if (keepRec) others.forEach(t => {                // what the linked entries copied from the record follows it
      if (own === 'loan' && t.person !== b.rec[1].person) patch('tx', t.id, { person: b.rec[1].person });
      if (own !== 'loan' && t.type === 'deposit_withdrawal' && num(t.principal) !== b.rec[1].principal) patch('tx', t.id, { principal: b.rec[1].principal });
    });
    emiSync();
    return ok({ id });
  });
}
export function reverseEntry(id) {
  if (!isAdmin()) return err('Only an Admin can reverse entries');
  const t = S.B.tx[id]; if (!t || t.d) return err('Not found');
  if (t.st === 'R') return err('Already reversed');
  if (t.st === 'X') return err('This entry was replaced by an edit');
  const linked = t.link ? list('tx').filter(x => x.link === t.link && isLive(x)) : [];
  if (t.type === 'loan_given' || t.type === 'loan_received') {
    const n = linked.filter(x => x.type === 'loan_repay_received' || x.type === 'loan_repay_paid').length;
    if (n) return err('Reverse the ' + n + ' repayment(s) of this loan first');
  }
  if (t.type === 'new_deposit' && linked.some(x => x.type === 'deposit_withdrawal' || x.type === 'fdr_interest')) return err('Reverse the interest and withdrawal entries of this deposit first');
  if (isHeld(t) && getD().intPay - Math.abs(num(t.amt)) < -0.005) return err('This interest was kept as payable and is already given away. Reverse that gift first.');
  if (t.type === 'new_fdr' && linked.some(x => x.type === 'fdr_interest' || x.type === 'deposit_withdrawal')) return err('Reverse the interest and withdrawal entries of this FDR first');
  return batch(() => {
    const stamp = { st: 'R', revAt: new Date().toISOString(), revBy: ctx.name };
    patch('tx', id, stamp);
    list('tx').forEach(f => { if (f.link === id && f.kind === 'fee' && isLive(f)) patch('tx', f.id, stamp); });
    // a set-off is one thing: the other side would be left hanging, so all its pieces are reversed together
    let n = 1; if (t.so && t.grp) list('tx').forEach(x => { if (x.grp === t.grp && x.so && x.id !== id && isLive(x)) { patch('tx', x.id, stamp); n++; } });
    emiSync();
    return ok({ count: n });
  });
}
// Put an entry (and its fee) on a project. Only the project changes — no balance moves.
export function setProject(id, prj) {
  if (!isAdmin()) return err('Only an Admin can do this');
  const t = S.B.tx[id]; if (!t || !isLive(t)) return err('Entry not found');
  if (prj && !get('prj', prj)) return err('Project not found');
  return batch(() => { patch('tx', id, { prj: prj || '' }); list('tx').forEach(f => { if (f.link === id && f.kind === 'fee') patch('tx', f.id, { prj: prj || '' }); }); return ok(); });
}
// Net settlement: what they owe you is set off against what you owe them — dues against dues. Loans stay as they are
// (a loan is lowered only by a Loan Repayment), and so does the credit of an overpayment.
export function settleNet(personId) {
  const p = get('ppl', personId), d = getD().ppl[personId]; if (!p || !d) return err('Person not found');
  const o = owed(d), amt = r2(Math.min(o.recvDue, o.payDue));
  if (amt <= 0) return err(o.recvLoan > 0 || o.payLoan > 0 ? 'Nothing to net off — a loan is not netted here. Record a Loan Repayment instead.' : 'No overlap to net off');
  const newest = duesByProject(S.B, getD(), personId).newest, date = newest > today() ? newest : today();      // never dated before the dues it nets
  postTxn({ id: uid('STL'), date, desc: 'Net Settlement with ' + p.name, type: 'settlement', amt: 0, net: amt, person: personId, note: 'Netted ' + amt + ' of receivable against payable' });
  return ok({ amount: amt });
}

// ------------------------------------------------------------------ master data
const taken = (coll, name, skipId, extra) => { const r = findByName(S.B, coll, name, x => x.id !== skipId && (!extra || extra(x))); return !!r; };
export function addAccount(d) {
  d = d || {}; const name = str(d.name); if (!name) return err('Name required');
  if (taken('acc', name)) return err('"' + name + '" already exists');
  const type = ACCT_TYPES.indexOf(d.type) >= 0 ? d.type : 'bank', cur = str(d.cur).toUpperCase() || 'BDT';
  if (cur !== 'BDT' && !currencies(S.B).some(c => c.code === cur)) return err('Add the currency ' + cur + ' in Settings first');
  return batch(() => {
    const a = put('acc', { id: uid('A'), name, type, cur, icon: d.icon || { cash: '💵', mfs: '📱', wallet: '🌐', cc: '💳' }[type] || '🏦', color: d.color || '#2563EB', st: 'Active',
      limit: type === 'cc' ? num(d.limit) || '' : '', sday: type === 'cc' ? parseInt(d.sday, 10) || '' : '', dday: type === 'cc' ? parseInt(d.dday, 10) || '' : '' });
    const ob = num(d.balance);
    if (ob !== 0) { const r = rateOf(S.B, cur); postTxn({ desc: 'Opening balance — ' + name, type: 'opening_balance', acc: a.id, amt: cur === 'BDT' ? ob : r2(ob * r), fx: cur === 'BDT' ? undefined : { c: cur, a: Math.abs(ob), r } }); }
    return ok({ id: a.id });
  });
}
export function addPerson(d) { d = d || {}; const name = str(d.name); if (!name) return err('Name required'); if (taken('ppl', name)) return err('"' + name + '" already exists');
  return ok({ id: put('ppl', { id: uid('P'), name, type: PPL_KINDS.indexOf(d.type) >= 0 ? d.type : 'Individual', contact: str(d.contact), color: d.color || '#4F46E5', st: 'Active' }).id }); }
// a person is a Person (Individual), a Business or an Organization — the tab it is listed under on the People page
export const PPL_KINDS = ['Individual', 'Business', 'Organization'];
export function addCategory(d) {
  d = d || {}; const name = str(d.name), type = d.type === 'income' ? 'income' : 'expense', parent = str(d.parent);
  if (!name) return err('Name required');
  if (parent) { const p = get('cat', parent); if (!p || p.type !== type || p.parent) return err('Choose the Category first'); }
  if (taken('cat', name, '', x => x.type === type && (x.parent || '') === parent)) return err('"' + name + '" already exists');
  return ok({ id: put('cat', { id: uid('C'), name, type, parent, budget: num(d.budget), color: d.color || '#6B7280' }).id });
}
export function addProject(d) { d = d || {}; const name = str(d.name); if (!name) return err('Name required'); if (taken('prj', name)) return err('"' + name + '" already exists');
  return ok({ id: put('prj', { id: uid('J'), name, type: str(d.type) || 'General', st: 'Active', investment: num(d.investment) }).id }); }
export function addInvestment(d) {
  d = d || {}; const name = str(d.name); if (!name) return err('Name required'); if (taken('inv', name)) return err('"' + name + '" already exists');
  return batch(() => {
    const v = put('inv', { id: uid('I'), name, gain: 0, st: 'Active' }), cap = num(d.capital);
    if (cap > 0) postTxn({ desc: 'Initial capital — ' + name, type: 'new_investment', inv: v.id, amt: -cap, note: 'Initial capital (no cash movement)' });
    return ok({ id: v.id });
  });
}
const EDITABLE = { cat: ['name', 'budget', 'color'], acc: ['name', 'type', 'cur', 'icon', 'color', 'st', 'limit', 'sday', 'dday'], ppl: ['name', 'type', 'contact', 'color', 'st'],
  inv: ['name', 'st'], prj: ['name', 'type', 'st', 'investment'], dep: ['name', 'bank', 'rate', 'maturity'], fdr: ['name', 'bank', 'rate', 'maturity'], loan: ['name', 'due', 'rate'] };
export function updateMaster(coll, id, d) {
  const fields = EDITABLE[coll], item = get(coll, id); if (!fields) return err('Not allowed'); if (!item) return err('Not found');
  const u = {}; fields.forEach(k => { if (d[k] !== undefined) u[k] = typeof d[k] === 'string' ? d[k].trim() : d[k]; });
  if (u.name !== undefined) {
    if (!u.name) return err('Name cannot be empty');
    if (taken(coll, u.name, id, coll === 'cat' ? x => x.type === item.type && (x.parent || '') === (item.parent || '') : null)) return err('"' + u.name + '" already exists');
  }
  if (coll === 'acc') {
    if (u.type !== undefined && ACCT_TYPES.indexOf(u.type) < 0) return err('Unknown account type');
    if (u.cur !== undefined) { u.cur = String(u.cur).toUpperCase() || 'BDT'; if (u.cur !== (item.cur || 'BDT') && refCount(S.B, getD(), 'acc', id) > 0) return err('Cannot change the currency of an account that has entries'); }
    if ((u.limit !== undefined || u.sday !== undefined || u.dday !== undefined) && !isAdmin()) return err('Only the owner/admin can change card settings');
    if (u.limit !== undefined && u.limit !== '' && !(num(u.limit) >= 0 && num(u.limit) <= 1e10)) return err('Enter a valid credit limit');
    for (const k of ['sday', 'dday']) if (u[k] !== undefined && u[k] !== '') { u[k] = parseInt(u[k], 10); if (!(u[k] >= 1 && u[k] <= 31)) return err((k === 'sday' ? 'Statement day' : 'Payment due day') + ' must be 1–31'); }
    // an account that still holds money (or a card that still owes) stays active: made inactive, it would drop out of sight with its money
    if (u.st === 'Inactive' && item.st !== 'Inactive') { const b = r2(getD().acc[id]); if (Math.abs(b) > 0.004) { const c = accCur(S.B, id), sym = c === 'BDT' ? MAIN.sym : c + ' ';
      return err(item.type === 'cc' && b < 0 ? '“' + item.name + '” still owes ' + sym + Math.abs(b) + '. Pay the card first, then make it inactive.' : '“' + item.name + '” still holds ' + sym + b + '. Move it to another account with a Transfer (or correct the balance with an Adjustment), then make it inactive.'); } }
  }
  // (an investment's amounts are not set here: its capital and profit come from its entries, and only an entry is edited)
  // Closing an investment: the capital still in it is lost — counted as an expense on the day it is closed (ledger: D.invLoss).
  // The day is kept on the record; making it Active again clears it, and the loss with it.
  let loss = 0;
  if (coll === 'inv' && u.st !== undefined && u.st !== (item.st || 'Active')) { if (u.st === 'Closed') { u.closed = today(); loss = r2((getD().inv[id] || { cap: 0 }).cap); } else u.closed = ''; }
  ['budget', 'investment', 'rate'].forEach(k => { if (u[k] !== undefined) u[k] = num(u[k]); });
  patch(coll, id, u); return ok(loss > 0.004 ? { loss } : null);
}
export function deleteMaster(coll, id) {
  if (!isAdmin()) return err('Only an Admin can delete');
  const item = get(coll, id); if (!EDITABLE[coll] || !item) return err('Not found');
  const n = refCount(S.B, getD(), coll, id);
  if (n > 0) return err('Cannot delete: used by ' + n + ' active entr' + (n > 1 ? 'ies' : 'y') + '. Reverse them first or rename instead.');
  if (coll === 'cat' && list('cat').some(c => c.parent === id)) return err('Delete its sub-categories first');
  remove(coll, id); return ok();
}
// The main currency: what every amount in the book is in. Only its sign, code and name are kept — no amount is converted.
export function saveMainCurrency(m) {
  if (!isAdmin()) return err('Only an Admin can change the main currency');
  const code = str(m && m.code).toUpperCase(), symbol = str(m && m.symbol).replace(/[<>&"'\\\s]/g, '').slice(0, 4), name = str(m && m.name).slice(0, 40);
  if (!/^[A-Z]{3}$/.test(code)) return err('The code is 3 letters, like BDT or USD');
  if (currencies(S.B).some(c => c.code === code)) return err(code + ' is in your list of other currencies. Remove it there first.');
  setSetting('mainCur', { code, symbol: symbol || (code === 'BDT' ? '৳' : code), name: name || code }); return ok();
}
export function saveCurrencies(listIn) {
  if (!isAdmin()) return err('Only an Admin can change currencies');
  if (!Array.isArray(listIn)) return err('Invalid list');
  const seen = {}, clean = [];
  for (const c0 of listIn) {
    const c = c0 || {}, code = str(c.code).toUpperCase();
    if (!/^[A-Z]{3}$/.test(code) || code === 'BDT') return err('Invalid currency code: ' + code);
    if (code === MAIN.code) return err(code + ' is the main currency of the book');
    if (seen[code]) return err('Duplicate currency ' + code);
    if (num(c.rate) <= 0) return err(code + ' rate must be more than 0');
    seen[code] = 1; clean.push({ code, symbol: str(c.symbol).slice(0, 4) || code, name: str(c.name).slice(0, 40) || code, rate: num(c.rate) });
  }
  const used = list('acc').find(a => (a.cur || 'BDT') !== 'BDT' && !seen[a.cur]);
  if (used) return err('Currency ' + used.cur + ' is used by account "' + used.name + '"');
  setSetting('currencies', clean); return ok();
}
export function saveTax(v) { setSetting('tax', v || {}); return ok(); }

// ------------------------------------------------------------------ shopping list
export function shopStatus(it) { if (it.st === 'P') return 'PURCHASED'; if (!it.checked) return 'DRAFT'; return num(it.price) > 0 && it.cat ? 'READY' : 'SELECTED'; }
const clip = (s, n) => str(s).replace(/\s+/g, ' ').slice(0, n);
export function shopAdd(name, note) {
  name = clip(name, 80); if (!name) return err('Enter an item name');
  const items = list('shop'); if (items.filter(i => i.st !== 'P').length >= 300) return err('The list is full (300 items)');
  const sort = items.reduce((m, i) => Math.max(m, num(i.sort)), 0) + 1;
  return ok({ item: put('shop', { id: uid('S'), name, note: clip(note, 200), qty: '', price: '', cat: '', sub: '', checked: false, sort, st: '', by: ctx.name, at: new Date().toISOString() }) });
}
export function shopUpdate(id, p) {
  const it = get('shop', id); if (!it) return err('Item not found (it may have been deleted on another device)');
  if (it.st === 'P') return err('This item was already purchased');
  const u = {};
  if (p.name !== undefined) { u.name = clip(p.name, 80); if (!u.name) return err('Item name cannot be empty'); }
  if (p.note !== undefined) u.note = clip(p.note, 200);
  if (p.qty !== undefined) u.qty = clip(p.qty, 40);
  if (p.checked !== undefined) u.checked = !!p.checked;
  if (p.price !== undefined) { if (p.price === '' || p.price === null) u.price = ''; else { u.price = r2(p.price); if (!(u.price > 0) || u.price > 1e9) return err('Enter a valid price'); } }
  if (p.cat !== undefined) { if (p.cat) { const c = get('cat', p.cat); if (!c || c.type !== 'expense' || c.parent) return err('Unknown expense category'); } u.cat = p.cat || ''; if (p.sub === undefined && u.cat !== it.cat) u.sub = ''; }
  if (p.sub !== undefined) { if (p.sub) { const s = get('cat', p.sub), cat = u.cat !== undefined ? u.cat : it.cat; if (!s || !s.parent) return err('Unknown sub-category'); if (s.parent !== cat) u.cat = s.parent; } u.sub = p.sub || ''; }
  return ok({ item: patch('shop', id, u) });
}
export function shopDelete(id) { const it = get('shop', id); if (!it) return ok(); if (it.st === 'P') return err('Purchased items stay in Shopping History'); remove('shop', id); return ok(); }
// Split `paid` across prices in proportion, exact to the poisha (caps = the most each may take).
export function allocate(prices, paid, caps) {
  let total = 0; prices.forEach(p => { total += Math.round(p * 100); });
  const cap = (caps || prices).map(c => Math.max(0, Math.round(c * 100))), paidC = Math.round(paid * 100), out = []; let used = 0;
  prices.forEach((p, i) => { const c = total ? Math.min(cap[i], Math.floor(Math.round(p * 100) * paidC / total)) : 0; out.push(c); used += c; });
  for (let i = 0; used < paidC && i < prices.length; i++) { const add = Math.min(cap[i] - out[i], paidC - used); out[i] += add; used += add; }
  return out.map(c => c / 100);
}
const qtyLabel = q => { q = str(q); if (!q || q === '1') return ''; return /^\d+(\.\d+)?$/.test(q) ? ' × ' + q : ' (' + q + ')'; };
// Work out a checkout without saving it (the review screen shows this); save = true records it.
export function shopCheckout(spec, save) {
  spec = spec || {}; const B = S.B;
  const ids = (spec.itemIds || []).map(String); if (!ids.length) return err('Select at least one purchased item');
  const items = [];
  for (const id of ids) { const it = get('shop', id); if (!it) return err('An item was deleted on another device.'); if (it.st === 'P') return err('"' + it.name + '" was already purchased'); if (shopStatus(it) !== 'READY') return err('Enter the price and category for "' + it.name + '"'); items.push(it); }
  const type = spec.type; if (['paid', 'credit', 'partial'].indexOf(type) < 0) return err('Choose the purchase type');
  if (!isDate(spec.date)) return err('Choose the purchase date');
  const cur = str(spec.cur).toUpperCase() || 'BDT'; let rate = 1;
  if (cur !== 'BDT') { if (!currencies(B).some(c => c.code === cur)) return err('Currency ' + cur + ' is not set up (Settings → Currencies)'); rate = num(spec.rate); if (!(rate > 0)) return err('Enter the exchange rate (1 ' + cur + ' = ' + MAIN.sym.trim() + ' …)'); }
  const prices = items.map(x => num(x.price)), gross = r2(prices.reduce((a, b) => a + b, 0));
  const dType = spec.discountType === 'percent' ? 'percent' : 'amount', dVal = Math.max(0, r2(spec.discount));
  if (dType === 'percent' && dVal >= 100) return err('The discount must be less than 100%');
  const disc = dType === 'percent' ? r2(gross * dVal / 100) : dVal;
  if (disc > 0 && disc > r2(gross - 0.01 * items.length)) return err('The discount must be less than the total');
  const dPlan = disc > 0 ? allocate(prices, disc, prices.map(p => r2(p - 0.01))) : prices.map(() => 0), nets = prices.map((p, j) => r2(p - dPlan[j])), total = r2(gross - disc);
  const paid = type === 'paid' ? total : type === 'credit' ? 0 : r2(spec.paid);
  if (type === 'partial' && !(paid > 0 && paid < total)) return err('For a partial payment, the amount paid must be more than 0 and less than ' + total);
  const person = str(spec.person); let account = str(spec.acc);
  if (type !== 'paid' && !person) return err('Choose who you bought from — the due is recorded against them');
  if (person && !get('ppl', person)) return err('Person not found');
  let ac = 'BDT';
  if (paid > 0) {
    if (!account) return err('Choose the account you paid from');
    const a = get('acc', account); if (!a) return err('Account not found'); if (a.st === 'Inactive') return err('That account is inactive');
    ac = accCur(B, account);
    if (ac !== 'BDT' && ac !== cur) return err('That account holds ' + ac + '. Pay from a ' + MAIN.sym.trim() + ' account or a ' + cur + ' account.');
    if (ac !== 'BDT' && type !== 'paid') return err('Credit and partial purchases record the due in ' + MAIN.sym.trim() + ' — pay the part paid now from a ' + MAIN.sym.trim() + ' account.');
  } else account = '';
  const emi = spec.emi && parseInt(spec.emi.months, 10) > 0 ? spec.emi : null;
  if (emi) {
    if (type !== 'paid') return err('EMI is for fully paid credit card purchases');
    const card = get('acc', account); if (!card || card.type !== 'cc') return err('EMI needs a credit card as the payment account');
    if (ac !== 'BDT') return err('EMI is available for ' + MAIN.sym.trim() + ' credit cards');
    const te = cards.validTerms(emi); if (te) return err(te);
  }
  const fee = Math.max(0, r2(spec.fee)); if (fee > 0 && !account) return err('A service fee needs the account it was paid from');
  const prj = str(spec.prj); if (prj && !get('prj', prj)) return err('Project not found');
  const plan = allocate(nets, paid);
  const rows = items.map((x, j) => ({ x, net: nets[j], disc: dPlan[j], priceBdt: r2(nets[j] * rate), paidBdt: r2(plan[j] * rate) }));
  const totalBdt = r2(rows.reduce((a, r) => a + r.priceBdt, 0)), paidBdt = r2(rows.reduce((a, r) => a + r.paidBdt, 0));
  const sum = { gross, disc, total, paid, due: r2(total - paid), cur, rate, totalBdt, paidBdt, dueBdt: r2(totalBdt - paidBdt), fee, feeBdt: r2(fee * rate), rows };
  if (!save) return ok({ summary: sum });
  const bid = spec.batchId || uid('B');
  if (get('shopb', bid)) return ok({ batchId: bid, already: true });
  const built = [];
  for (const r of rows) {                     // every entry is checked before anything is written
    const it = r.x, due = r2(r.priceBdt - r.paidBdt);
    const note = [it.qty ? 'Qty: ' + it.qty : '', r.disc > 0 ? 'Discount: ' + r.disc + ' (price ' + r2(it.price) + ')' : '', it.note, clip(spec.note, 200)].filter(Boolean).join(' | ');
    const b = buildBasic({ type: due > 0 ? 'credit_purchase' : 'expense', date: spec.date, desc: it.name + qtyLabel(it.qty), cat: it.cat, sub: it.sub, acc: r.paidBdt > 0 ? account : '',
      amount: r.priceBdt, person, prj, note, ref: clip(spec.ref, 100) || bid, paid: r.paidBdt, fxRaw: cur !== 'BDT' ? { c: cur, a: r.net, r: rate } : null });
    if (b.error) return b;
    built.push(b.t);
  }
  return batch(() => {
    const now = new Date().toISOString(), txIds = [];
    rows.forEach((r, j) => {
      const it = r.x, row = postTxn(Object.assign(built[j], { id: 'SHP' + it.id, batch: bid })); txIds.push(row.id);
      patch('shop', it.id, { st: 'P', batch: bid, txn: row.id, date: spec.date, priceBdt: r.priceBdt, paidBdt: r.paidBdt, disc: r.disc, purchasedAt: now });
    });
    if (fee > 0) { const parent = S.B.tx[txIds[0]]; patch('tx', parent.id, { fee: sum.feeBdt, feeCat: feeCatId(spec.feeCat) }); postFee(S.B.tx[parent.id], sum.feeBdt, spec.feeCat, cur !== 'BDT' ? { c: cur, a: fee, r: rate } : null); }
    let emiNote = '';
    if (emi) { const e = emiCreate('EP' + bid, account, txIds, emi, { desc: items.length === 1 ? items[0].name : items.length + ' items', date: spec.date, batch: bid }); if (e.error) emiNote = e.error; }
    put('shopb', { id: bid, date: spec.date, type, acc: account, person, count: items.length, total: totalBdt, paid: paidBdt, due: sum.dueBdt, note: clip(spec.note, 200), cur, rate, fee, feeBdt: sum.feeBdt,
      prj, ref: clip(spec.ref, 100), disc, dType, dVal, emi: emi ? 'EP' + bid : '', by: ctx.name, at: now });
    return ok({ batchId: bid, summary: sum, emiNote });
  });
}

// One purchase of the Shopping history, AS ITS ENTRIES STAND NOW. A checkout writes one entry for each item; the item and
// the purchase keep a copy of the figures of that day, and a copy goes stale when the entry is edited or reversed later.
// So the history (and the shared receipt) read the entries:
//   · an item's price / paid / due = what its entry says now · an item whose entry was reversed (or turned into something
//     that is not a purchase) is shown as reversed and left out of the totals · the totals are the sums of the items.
//   · an item of an old book whose entry is not in this book keeps the figures that were stored with it.
// → { id, date, acc, person, cur, rate, emi, ref, feeBdt, type: 'paid' | 'credit' | 'partial', items: [{id, txn, name, qty, cat, sub, note,
//     price, paid, due, disc, reversed, edited}], count (not reversed), gross, disc, total, paid, due, changed, allReversed }
export function shopBatchView(bid) {
  const b = get('shopb', bid); if (!b) return null;
  const rate = num(b.rate) || 1;
  const items = list('shop').filter(i => i.batch === bid && i.st === 'P').sort((x, y) => num(x.sort) - num(y.sort)).map(i => {
    const t = S.B.tx[i.txn], was = r2(i.priceBdt), base = { id: i.id, txn: i.txn, name: i.name, qty: i.qty, cat: i.cat, sub: i.sub, note: i.note };
    if (!t || (t.d && !t.type)) return Object.assign(base, { price: was, paid: r2(Math.min(num(i.paidBdt), was)), due: r2(was - Math.min(num(i.paidBdt), was)), disc: r2(num(i.disc) * rate), reversed: false, edited: false });
    const buy = isLive(t) && (t.type === 'expense' || t.type === 'credit_purchase');
    if (!buy) return Object.assign(base, { price: 0, paid: 0, due: 0, disc: 0, reversed: true, edited: false, was });
    const price = r2(Math.abs(num(t.amt))), paid = t.type === 'credit_purchase' ? r2(Math.min(num(t.paid), price)) : price, same = Math.abs(price - was) < 0.005;
    return Object.assign(base, { cat: t.cat || i.cat, sub: t.cat ? t.sub || '' : i.sub, price, paid, due: r2(price - paid), disc: same ? r2(num(i.disc) * rate) : 0, reversed: false, edited: !same || Math.abs(paid - r2(Math.min(num(i.paidBdt), was))) > 0.004 });
  });
  const live = items.filter(i => !i.reversed), sum = k => r2(live.reduce((a, i) => a + i[k], 0));
  const v = { id: b.id, date: b.date, acc: b.acc, person: b.person, cur: b.cur || 'BDT', rate, emi: b.emi || '', ref: b.ref || '', feeBdt: num(b.feeBdt), items, count: live.length, total: sum('price'), paid: sum('paid'), due: sum('due'), disc: sum('disc'),
    changed: items.some(i => i.reversed || i.edited), allReversed: items.length > 0 && !live.length };
  if (!items.length) Object.assign(v, { count: num(b.count), total: r2(b.total), paid: r2(b.paid), due: r2(b.due), disc: r2(num(b.disc) * rate) });      // an old purchase whose items are not in this book
  v.gross = r2(v.total + v.disc); v.type = v.due > 0.004 ? (v.paid > 0.004 ? 'partial' : 'credit') : 'paid';
  return v;
}

// ------------------------------------------------------------------ EMI plans
export function emiCreate(planId, cardId, txnIds, terms, opts) {
  opts = opts || {}; const e = cards.validTerms(terms); if (e) return err(e);
  const card = get('acc', cardId); if (!card || card.type !== 'cc') return err('Choose a credit card');
  if (accCur(S.B, cardId) !== 'BDT') return err('EMI is available for ' + MAIN.sym.trim() + ' credit cards');
  if (S.B.emi[planId] && !S.B.emi[planId].d) return ok({ planId, already: true });
  const busy = {}; list('emi').forEach(p => { if ((p.st || 'Active') === 'Active') (p.txns || []).forEach(x => { busy[x] = 1; }); });
  let principal = 0, first = null; const items = [];
  for (const id of txnIds) {
    const t = S.B.tx[id]; if (!t || !isLive(t)) return err('A purchase was not found or was reversed');
    if (t.type !== 'expense') return err('Only card expenses can be converted to EMI');
    if (t.acc !== cardId) return err('"' + t.desc + '" was not paid with ' + card.name);
    if (busy[id]) return err('"' + t.desc + '" is already on an EMI plan');
    const a = r2(Math.abs(num(t.amt))); principal = r2(principal + a); items.push({ name: t.desc || '', principal: a, txn: id });
    if (!first || t.date < first) first = t.date;
  }
  if (!(principal > 0)) return err('Nothing to convert');
  const date = opts.date || first, fb = cards.firstBill(date, card.sday), months = parseInt(terms.months, 10), fee = r2(terms.fee);
  return batch(() => {
    const plan = { id: planId, acc: cardId, desc: String(opts.desc || (items.length === 1 ? items[0].name : items.length + ' items')).slice(0, 120), txns: items.map(x => x.txn), batch: opts.batch || '',
      date, first: fb.date, day: fb.day, months, principal, rate: r2(terms.rate), inst: cards.installment(principal, months, terms.rate), fee, feeTxn: '', intCat: feeCatId(terms.intCat), st: 'Active', closed: '', items, warn: '', by: ctx.name };
    if (fee > 0) { plan.feeTxn = 'EMF' + planId; if (!S.B.tx[plan.feeTxn]) postTxn({ id: plan.feeTxn, date, desc: 'EMI processing fee — ' + plan.desc, type: 'expense', cat: plan.intCat, acc: cardId, amt: -fee, ref: planId, kind: 'emi' }); }
    put('emi', plan); emiSync();
    return ok({ planId });
  });
}
export function emiCreateFor(txnIds, terms) { const t = S.B.tx[txnIds[0]], card = t && get('acc', t.acc); if (!card || card.type !== 'cc') return err('This purchase was not paid with a credit card'); return emiCreate('EP' + txnIds[0], card.id, txnIds, terms, { desc: terms.desc }); }
// Post the interest of every instalment already billed (fixed ids: never twice), finish completed plans, stop plans whose purchase was reversed.
export function emiSync(now) {
  const day = now || today(); let posted = 0;
  batch(() => list('emi').filter(p => (p.st || 'Active') === 'Active').forEach(p => {
    const links = p.txns || [], gone = links.filter(id => !isLive(S.B.tx[id]));
    if (links.length && gone.length === links.length) { patch('emi', p.id, { st: 'Cancelled', closed: day, warn: 'Purchase was reversed' }); return; }
    if (gone.length && !p.warn) patch('emi', p.id, { warn: 'Part of the purchase was reversed — check the plan' });
    const st = cards.emiState(p, day);
    st.schedule.slice(0, st.billed).forEach(x => {
      const id = 'EMI' + p.id + '-' + x.k; if (!(x.interest > 0) || S.B.tx[id]) return;
      postTxn({ id, date: x.date, desc: 'EMI interest — ' + p.desc + ' (' + x.k + '/' + st.months + ')', type: 'expense', cat: p.intCat, acc: p.acc, amt: -x.interest, ref: p.id, kind: 'emi', by: 'emi-auto' }); posted++;
    });
    if (st.done) patch('emi', p.id, { st: 'Completed', closed: st.lastDate });
  }));
  return { posted };
}
export function emiClose(id) { const p = get('emi', id); if (!p) return err('Plan not found'); if ((p.st || 'Active') !== 'Active') return err('This plan is already ' + String(p.st).toLowerCase()); emiSync(); patch('emi', id, { st: 'Closed', closed: today() }); return ok(); }
export function emiDelete(id) {
  const p = get('emi', id); if (!p) return err('Plan not found'); if (p.st === 'Cancelled') return ok();
  if (cards.emiState(p, today()).billed > 0) return err('Instalments were already billed — use "Close early" instead');
  return batch(() => { if (p.feeTxn && isLive(S.B.tx[p.feeTxn])) patch('tx', p.feeTxn, { st: 'R', revAt: new Date().toISOString(), revBy: ctx.name }); patch('emi', id, { st: 'Cancelled', closed: today(), warn: 'Deleted by ' + ctx.name }); return ok(); });
}

// ------------------------------------------------------------------ a new book
const SEED_ACC = [['Cash', 'cash', 'BDT', '💵', '#059669'], ['bKash', 'mfs', 'BDT', '📱', '#E11D48'], ['Nagad', 'mfs', 'BDT', '📱', '#D97706'], ['Payoneer', 'wallet', 'USD', '🌐', '#D97706'], ['Wise', 'wallet', 'USD', '🌐', '#059669']];
const SEED_CAT = { income: [['Salary', '#059669', ['Monthly', 'Bonus', 'Overtime']], ['Freelance', '#2563EB', ['Web Dev', 'Consulting', 'Writing']], ['Business Income', '#7C3AED', ['Sales', 'Commission', 'Service']],
  ['Investment Profit', '#D97706', ['Dividend', 'Interest', 'Capital Gain']], ['Project Income', '#0891B2', []], ['Gift', '#EC4899', []], ['Donation', '#9333EA', []], ['Other Income', '#9CA3AF', []]],
  expense: [['Food', '#E11D48', ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'কাঁচা বাজার']], ['Transport', '#D97706', []], ['Shopping', '#7C3AED', []], ['Utilities', '#2563EB', []], ['Business Expenses', '#059669', []],
  ['Office Expenses', '#4F46E5', []], [FEE_CAT, '#6B7280', []], ['MFS Charges', '#6B7280', []], ['Education', '#0891B2', []], ['Medical', '#DC2626', ['Medicine', 'Doctor', 'Hospital']], ['Rent', '#7C3AED', []],
  ['Household', '#6B7280', []], ['Project Expense', '#0891B2', ['Team Payment']], ['Gift', '#EC4899', []], ['Donation', '#9333EA', []], ['Other Expenses', '#9CA3AF', []]] };
export function createBook(name, withDefaults = true) {
  return batch(() => {
    const id = uid('BK');
    setSetting('book', { id, name: name || 'Daily Hishab', created: new Date().toISOString(), schema: 1 });
    setSetting('currencies', [{ code: 'USD', symbol: '$', name: 'US Dollar', rate: 120 }]);
    if (withDefaults) {
      SEED_ACC.forEach(a => put('acc', { id: uid('A'), name: a[0], type: a[1], cur: a[2], icon: a[3], color: a[4], st: 'Active', limit: '', sday: '', dday: '' }));
      Object.keys(SEED_CAT).forEach(type => SEED_CAT[type].forEach(c => { const p = put('cat', { id: uid('C'), name: c[0], type, parent: '', budget: 0, color: c[1] }); c[2].forEach(s => put('cat', { id: uid('C'), name: s, type, parent: p.id, budget: 0, color: c[1] })); }));
    }
    return id;
  });
}
export function saveUser(u) {
  if (!str(u.name)) return err('Name required');
  const email = lc(u.email);
  if (email && list('usr').some(x => x.id !== u.id && lc(x.email) === email)) return err('That Google account is already a user of this book');
  return ok({ user: put('usr', Object.assign({ id: uid('U'), role: 'Accountant', st: 'Active', at: new Date().toISOString() }, u, { name: str(u.name), email })) });
}
