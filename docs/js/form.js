// Daily Hishab — the Add Entry form (every entry type) and the small "add a person / account / category" forms.
import { S, get, list, getD, setting } from './store.js';
import * as A from './actions.js';
import { form, toast, h, acts } from './ui.js';
import { accCur, rateOf, symOf, currencies, standing, owed, duesByProject, typeLabel, INV_TYPES, isLive, OWNER } from './ledger.js';
import { num, r2, money, today, units, MAIN } from './util.js';
import * as ads from './ads.js';

const SPECIAL = ['new_deposit', 'new_fdr', 'deposit_withdrawal', 'fdr_interest', 'loan_given', 'loan_received', 'loan_repay_received', 'loan_repay_paid'];
const LINKED = ['deposit_withdrawal', 'fdr_interest', 'loan_repay_received', 'loan_repay_paid'];
const PERSON_TYPES = ['add_receivable', 'add_payable', 'receive_payment', 'make_payment', 'advance_payment', 'pay_bill', 'loan_given', 'loan_received', 'new_investment', 'profit_received', 'capital_withdrawal', 'income', 'expense'];
const PERSON_REQ = ['add_receivable', 'add_payable', 'receive_payment', 'make_payment', 'loan_given', 'loan_received'];
const TYPE_OPTS = [
  { group: 'Basic', items: [['income', 'Income'], ['expense', 'Expense'], ['transfer', 'Transfer']] },
  { group: 'Loans', items: [['loan_given', 'Loan Given'], ['loan_received', 'Loan Received'], ['loan_repay_received', 'Loan Repayment Received'], ['loan_repay_paid', 'Loan Repayment Paid']] },
  { group: 'Payments & dues', items: [['add_receivable', 'Add Receivable (no cash)'], ['add_payable', 'Add Payable (no cash)'], ['receive_payment', 'Receive Payment (পেলাম)'], ['make_payment', 'Make Payment (দিলাম)'], ['advance_payment', 'Advance Payment'], ['pay_bill', 'Pay Bill']] },
  { group: 'Investment', items: [['new_investment', 'New Investment'], ['profit_received', 'Profit Received'], ['capital_withdrawal', 'Capital Withdrawal']] },
  { group: 'Deposits & FDR', items: [['new_deposit', 'New Deposit (DPS/Savings)'], ['deposit_withdrawal', 'Deposit / FDR Withdrawal'], ['new_fdr', 'New FDR'], ['fdr_interest', 'FDR Interest Received']] },
  { group: 'Other', items: [['adjustment', 'Adjustment (+/−)'], ['opening_balance', 'Opening Balance (+/−)']] }];
const ACC_KIND = { cash: 'Cash', bank: 'Bank', mfs: 'Mobile banking', wallet: 'Wallet', cc: 'Credit card' };

export const accOpts = filter => list('acc').filter(a => a.st !== 'Inactive' && (!filter || filter(a))).map(a => ({ id: a.id, label: a.name, sub: (ACC_KIND[a.type] || a.type) + ((a.cur || 'BDT') !== 'BDT' ? ' · ' + a.cur : '') }));
export const personOpts = () => list('ppl').filter(p => p.st !== 'Inactive').map(p => ({ id: p.id, label: p.name })).sort((a, b) => a.label.localeCompare(b.label));
export const catOpts = type => list('cat').filter(c => c.type === type && !c.parent).map(c => ({ id: c.id, label: c.name }));
export const subOpts = (type, catId) => list('cat').filter(c => c.type === type && c.parent && (!catId || c.parent === catId)).map(c => ({ id: c.id, label: c.name, sub: catId ? '' : (get('cat', c.parent) || {}).name }));
export const prjOpts = () => list('prj').map(p => ({ id: p.id, label: p.name, sub: p.st === 'Completed' ? 'completed' : '' }));
const invOpts = () => list('inv').filter(v => v.st !== 'Closed').map(v => ({ id: v.id, label: v.name }));
// Category and Sub-Category boxes are the same everywhere: type to search; a name that is not in the list can be added on
// the spot ("+ Add Category “…”" saves it at once; with nothing typed, the full form opens).
export function quickCat(type, parent, text, done) {
  if (parent === null) { toast('Choose the Category first', true); return; }
  if (!String(text || '').trim()) { categoryForm(type, parent, '', done); return; }
  const r = A.addCategory({ name: text, type, parent: parent || '' }); if (r.error) { toast(r.error, true); return; }
  toast((parent ? 'Sub-Category' : 'Category') + ' “' + String(text).trim() + '” added ✓'); done(r.id);
}
export const catAdd = type => ({ label: '+ Add Category', fn: (x, v, done) => quickCat(typeof type === 'function' ? type() : type, '', x, done) });
const defaultFeeCat = () => { const c = list('cat').find(x => x.type === 'expense' && !x.parent && x.name === A.FEE_CAT); return c ? c.id : ''; };
const fail = r => (r && r.error) || '';

// ---------------------------------------------------------------- small "add" forms (also opened from inside the entry form)
export function personForm(name, done, id) {
  const p = id ? get('ppl', id) : null;
  form({ title: p ? 'Edit person' : 'Add person / organization', values: { name: p ? p.name : name || '', type: p ? p.type : 'Individual', contact: p ? p.contact : '' }, focus: 'name',
    fields: [{ k: 'name', label: 'Name', req: true }, { k: 'type', label: 'Type', type: 'seg', opts: [['Individual', 'Person'], ['Business', 'Business / shop']] }, { k: 'contact', label: 'Phone / contact', mode: 'tel' }],
    onSubmit: (v, F) => { const r = p ? A.updateMaster('ppl', id, v) : A.addPerson(v); if (r.error) return r.error; F.close(); toast('Saved ✓'); if (done) done(r.id); } });
}
export function categoryForm(type, parent, name, done, id) {
  const c = id ? get('cat', id) : null, par = parent ? get('cat', parent) : null;
  form({ title: c ? 'Edit category' : par ? 'Add Sub-Category under ' + par.name : 'Add ' + (type === 'income' ? 'income' : 'expense') + ' Category', values: { name: c ? c.name : name || '', budget: c ? c.budget || '' : '' }, focus: 'name',
    fields: [{ k: 'name', label: 'Name', req: true }, { k: 'budget', label: 'Monthly budget (optional)', type: 'num', show: () => type === 'expense' && !(c ? c.parent : parent) }],
    onSubmit: (v, F) => { const r = c ? A.updateMaster('cat', id, v) : A.addCategory({ name: v.name, type, parent: parent || '', budget: v.budget }); if (r.error) return r.error; F.close(); toast('Saved ✓'); if (done) done(r.id); } });
}
export function projectForm(name, done, id) {
  const p = id ? get('prj', id) : null;
  form({ title: p ? 'Edit project' : 'Add project', values: { name: p ? p.name : name || '', type: p ? p.type : '', st: p ? p.st : 'Active' }, focus: 'name',
    fields: [{ k: 'name', label: 'Project name', req: true }, { k: 'type', label: 'Kind (optional)', ph: 'Client work, construction …' }, { k: 'st', label: 'Status', type: 'seg', opts: [['Active', 'Active'], ['Completed', 'Completed']], show: () => !!p }],
    onSubmit: (v, F) => { const r = p ? A.updateMaster('prj', id, v) : A.addProject(v); if (r.error) return r.error; F.close(); toast('Saved ✓'); if (done) done(r.id); } });
}
export function investmentForm(name, done, id) {
  const x = id ? get('inv', id) : null, d = x ? getD().inv[id] : null;
  form({ title: x ? 'Investment — ' + x.name : 'Add investment', values: { name: x ? x.name : name || '', capital: '', value: x ? r2(d.cap + num(x.gain)) : '', st: x ? x.st || 'Active' : 'Active' }, focus: x ? 'value' : 'name',
    fields: [{ k: 'name', label: 'Name', req: true }, { k: 'capital', label: 'Capital already invested (no cash moves)', type: 'num', show: () => !x },
      { k: 'value', label: 'What it is worth today (valuation)', type: 'num', show: () => !!x, hint: () => (x ? 'Capital put in: ' + money(d.cap) : '') }, { k: 'st', label: 'Status', type: 'seg', opts: [['Active', 'Active'], ['Closed', 'Closed']], show: () => !!x }],
    onSubmit: (v, F) => { const r = x ? A.updateMaster('inv', id, v) : A.addInvestment(v); if (r.error) return r.error; F.close(); toast('Saved ✓'); if (done) done(r.id); } });
}
export function accountForm(done, id, presetType) {
  const a = id ? get('acc', id) : null;
  form({ title: a ? 'Edit account' : 'Add account', focus: 'name',
    values: { name: a ? a.name : '', type: a ? a.type : presetType || 'bank', cur: a ? a.cur || 'BDT' : 'BDT', balance: '', limit: a ? a.limit : '', sday: a ? a.sday : '', dday: a ? a.dday : '', st: a ? a.st || 'Active' : 'Active' },
    fields: [{ k: 'name', label: 'Account name', req: true, ph: 'e.g. City Bank, bKash' },
      { k: 'type', label: 'Type', type: 'select', opts: Object.keys(ACC_KIND).map(k => [k, ACC_KIND[k]]) },
      { k: 'cur', label: 'Currency', type: 'select', opts: () => [['BDT', MAIN.sym.trim() + ' ' + MAIN.code]].concat(currencies(S.B).map(c => [c.code, c.symbol + ' ' + c.code])), hint: () => (a ? 'Can only be changed while the account has no entries.' : '') },
      { k: 'balance', label: v => (v.type === 'cc' ? 'Amount owed now (enter as minus, e.g. -5000)' : 'Opening balance'), type: 'num', show: () => !a, ph: '0' },
      { k: 'limit', label: 'Credit limit', type: 'num', half: true, show: v => v.type === 'cc' }, { k: 'sday', label: 'Statement day (1–31)', type: 'num', half: true, show: v => v.type === 'cc' },
      { k: 'dday', label: 'Payment due day (1–31)', type: 'num', half: true, show: v => v.type === 'cc', hint: () => 'The bill is worked out from these two days.' },
      { k: 'st', label: 'Status', type: 'seg', opts: [['Active', 'Active'], ['Inactive', 'Hidden']], show: () => !!a }],
    onSubmit: (v, F) => { const r = a ? A.updateMaster('acc', id, v) : A.addAccount(v); if (r.error) return r.error; F.close(); toast('Saved ✓'); if (done) done(r.id); } });
}

// ---------------------------------------------------------------- Add Entry / Edit Entry
// The note under Person: where you stand with them.
function standingHtml(personId) {
  if (!personId) return ''; const s = standing(S.B, getD(), personId), p = get('ppl', personId); if (!p || (!s.recv && !s.pay && !s.loans.length)) return '';
  return '<div class="note i">' + h(p.name) + ' owes you <b>' + money(s.recv) + '</b> · you owe <b>' + money(s.pay) + '</b> · Overall: <b>' + (s.net > 0 ? h(p.name) + ' owes you ' + money(s.net) : s.net < 0 ? 'you owe ' + money(-s.net) : 'settled') + '</b>' +
    s.loans.map(l => '<br>' + (l.type === 'given' ? 'Loan you gave' : 'Loan you took') + ' — ' + h(l.name) + ': ' + money(l.left) + ' left').join('') + '</div>';
}
// own = the entry being edited: its own loan / deposit / FDR stays in the list, with its own amount given back
function linkOpts(t, own) {
  const D = getD(), out = [['', 'Select…']], mine = id => !!own && own.link === id && own.type === t, back = id => (mine(id) ? Math.abs(num(own.amt)) : 0);
  const pr = (c, d) => (mine(d.id) && D[c][d.id].status !== 'Active' ? num(own.principal) : D[c][d.id].principal);
  if (t === 'deposit_withdrawal') { list('dep').forEach(d => { if (D.dep[d.id].status === 'Active' || mine(d.id)) out.push([d.id, 'Deposit — ' + d.name + ' (' + money(pr('dep', d)) + ')']); }); list('fdr').forEach(f => { if (D.fdr[f.id].status === 'Active' || mine(f.id)) out.push([f.id, 'FDR — ' + f.name + ' (' + money(pr('fdr', f)) + ')']); }); }
  else if (t === 'fdr_interest') list('fdr').forEach(f => { if (D.fdr[f.id].status === 'Active' || mine(f.id)) out.push([f.id, f.name + ' (' + money(D.fdr[f.id].principal) + ')']); });
  else { const want = t === 'loan_repay_received' ? 'given' : 'received'; list('loan').forEach(l => { if (l.type === want && (D.loan[l.id].status === 'Active' || mine(l.id))) out.push([l.id, l.name + ' — ' + ((get('ppl', l.person) || {}).name || '') + ' (due ' + money(num(l.amount) - D.loan[l.id].paid + back(l.id)) + ')']); }); }
  if (out.length === 1) out[0][1] = 'None available';
  return out;
}
// A net settlement moves no money: only how much was netted off, its date and its note can be changed.
function settlementForm(t) {
  const o = owed(getD().ppl[t.person]), max = r2(Math.max(num(t.net), Math.min(o.recvDue, o.payDue) + num(t.net)));
  form({ title: 'Edit Net Settlement', submit: 'Save Edit', focus: 'reason', values: { reason: '', date: t.date, amount: num(t.net), note: t.note || '' },
    fields: [{ k: 'reason', label: 'Reason for this edit', req: true, ph: 'e.g. wrong amount' }, { k: 'date', label: 'Date', type: 'date', half: true, req: true },
      { k: 'amount', label: 'Amount netted off (' + MAIN.sym.trim() + ')', type: 'num', half: true, req: true, hint: () => 'With ' + h((get('ppl', t.person) || {}).name || '') + ' · at most ' + money(max) },
      { k: 'note', label: 'Notes (optional)' }],
    onSubmit: (v, F) => { const r = A.editEntry(t.id, { type: 'settlement', date: v.date, amount: v.amount, note: v.note, reason: v.reason }); if (r.error) return r.error; F.close(); toast('Edit saved ✓'); } });
}
// Add an entry, or edit one (pre.edit = its id). Every type can be edited, and the type itself can be changed.
export function openEntry(pre = {}) {
  let edit = pre.edit ? S.B.tx[pre.edit] : null;
  if (edit && edit.kind === 'fee' && isLive(edit) && S.B.tx[edit.link]) edit = S.B.tx[edit.link];         // a service fee is a field of its entry
  if (edit && !isLive(edit)) { toast('A reversed entry can\'t be edited.', true); return; }
  if (edit && edit.kind) { toast('This entry comes from an EMI plan — change the plan instead.', true); return; }
  if (edit && edit.type === 'settlement') { settlementForm(edit); return; }
  const B = S.B, v = { type: pre.type || 'expense', date: today(), credit: !!pre.credit, cur: 'BDT', amount: pre.amount || '', rate: '', acc: pre.acc || '', from: pre.from || '', to: pre.to || '', cat: '', sub: '', person: pre.person || '', prj: '', inv: pre.inv || '',
    link: pre.link || '', paid: '', alloc: false, al_d0: '', al_d1: '', al_d2: '', al_d3: '', al_l0: '', al_l1: '', al_l2: '', al_l3: '', al_new: '', feeOn: false, feeType: 'amt', fee: '', feeCat: defaultFeeCat(), desc: pre.desc || '', ref: '', note: '', name: '', bank: '', srate: '', maturity: '', due: '', reason: '' };
  if (edit) {
    const own = OWNER[edit.type], rec = (own && get(own, edit.link)) || {}, feeRow = B.tx['F' + edit.id], abs = Math.abs(num(edit.amt));
    Object.assign(v, { type: edit.type === 'credit_purchase' ? 'expense' : edit.type, credit: edit.type === 'credit_purchase', date: edit.date, acc: edit.acc || '', cat: edit.cat || '', sub: edit.sub || '', person: edit.person || '', prj: edit.prj || '', inv: edit.inv || '',
      link: own ? '' : edit.link || '', desc: edit.desc === A.autoDesc(edit) ? '' : edit.desc || '', ref: edit.ref || '', note: edit.note || '', paid: edit.paid || '' });
    const signed = edit.type === 'adjustment' || edit.type === 'opening_balance';
    if (edit.type === 'transfer') Object.assign(v, { acc: '', from: edit.acc || '', to: edit.to || '', amount: edit.fx && edit.fx.a ? edit.fx.a : abs, rate: edit.rate || '' });
    else if (own) Object.assign(v, { amount: abs, name: rec.name || '', bank: rec.bank || '', srate: rec.rate || '', maturity: rec.maturity || '', due: rec.due || '' });
    else if (edit.fx && edit.type !== 'credit_purchase') { v.cur = edit.fx.c; v.amount = (signed && edit.amt < 0 ? -1 : 1) * edit.fx.a; v.rate = edit.fx.r; }
    else v.amount = signed ? edit.amt : abs;
    // the fee as it was typed: in the currency of the account (its fee entry keeps that), else in the main currency
    v.fee = !(num(edit.fee) > 0) ? '' : feeRow && isLive(feeRow) && feeRow.fx && feeRow.fx.a ? feeRow.fx.a : edit.fx && edit.fx.r && edit.type !== 'credit_purchase' ? r2(edit.fee / edit.fx.r) : edit.fee;
    v.feeOn = num(edit.fee) > 0; if (edit.feeCat) v.feeCat = edit.feeCat;
  }
  const t = () => v.type, isTr = () => t() === 'transfer', isSp = () => SPECIAL.indexOf(t()) >= 0, shIn = () => INV_TYPES.indexOf(t()) >= 0, noAcct = () => t() === 'add_receivable' || t() === 'add_payable', isBaki = () => t() === 'expense' && v.credit;
  const catType = () => (['income', 'receive_payment', 'add_receivable', 'profit_received'].indexOf(t()) >= 0 ? 'income' : 'expense');
  const bdtOnly = () => isSp() || isBaki() || noAcct() || isTr();
  const hasCat = () => !isTr() && !isSp() && !shIn(), hasPerson = () => PERSON_TYPES.indexOf(t()) >= 0, hasPrj = () => !isTr() && !isSp() && !noAcct();
  const fromCur = () => (v.from ? accCur(B, v.from) : 'BDT'), toCur = () => (v.to ? accCur(B, v.to) : 'BDT');
  const sym = c => symOf(B, c).trim();
  const recvCalc = () => { const a = num(v.amount), r = num(v.rate), fc = fromCur(), tc = toCur(); if (fc === tc) return a; if (!(r > 0)) return 0; return r2(fc === 'BDT' ? a / r : tc === 'BDT' ? a * r : a * r / (rateOf(B, tc) || 1)); };
  // a fee can be typed as an amount or as a percent of the money that moves (for a credit purchase: of the part paid now)
  const feeBase = () => { if (isBaki()) return num(v.paid); const a = Math.abs(num(v.amount)); if (!a && t() === 'deposit_withdrawal' && v.link) { const D = getD(), d = D.dep[v.link] || D.fdr[v.link]; return d ? d.principal : 0; } return a; };
  const feeAmt = () => (!v.feeOn || !A.feeAllowed(t()) ? 0 : v.feeType === 'pct' ? r2(feeBase() * num(v.fee) / 100) : num(v.fee));
  const feeSym = () => sym(isTr() ? fromCur() : bdtOnly() ? 'BDT' : v.cur);
  const typeOf = () => (edit ? (edit.type === 'credit_purchase' ? 'expense' : edit.type) : '');
  // ALLOCATE — one payment, several things. A Make Payment (or Receive Payment) with someone who has open dues or an open
  // loan has a tick box "Allocate". Not ticked, it is a plain payment: taken off the dues, the rest a payment, a loan
  // untouched. Ticked, the user says where the money goes: so much to the dues, so much to each loan (a Loan Repayment —
  // a loan is lowered only here, by the user's own choice), and the rest for new work or a service (an Expense; for a
  // payment received: an Income). Each part is saved as an entry of its own (A.saveParts).
  // The dues are offered by project (ledger.duesByProject): a due booked for a project is cleared by a payment for that
  // project, so each dues line is saved for its own project. The Project box of the form is for the new work (the rest).
  const AL = ['al_l0', 'al_l1', 'al_l2', 'al_l3'], AD = ['al_d0', 'al_d1', 'al_d2', 'al_d3'], paying = () => t() === 'make_payment';
  const alSt = () => (!edit && v.person && (paying() || t() === 'receive_payment') ? standing(B, getD(), v.person) : null);
  const alDue = () => { const s = alSt(); return s ? (paying() ? s.payDue : s.recvDue) : 0; };
  let alMemo = null;
  const alDues = () => { const tot = alDue(); if (!(tot > 0)) return []; const D = getD(), key = v.person + '|' + t();
    if (!alMemo || alMemo.D !== D || alMemo.key !== key) { const m = duesByProject(B, D, v.person)[paying() ? 'pay' : 'rec'];
      let rows = Object.keys(m).filter(k => m[k] > 0.004).map(k => ({ k, open: Math.min(m[k], tot), name: k ? (get('prj', k) || {}).name || 'project' : '' })).sort((a, b) => (a.k ? 1 : 0) - (b.k ? 1 : 0) || a.name.localeCompare(b.name));
      if (!rows.length) rows = [{ k: '', open: tot, name: '' }];
      alMemo = { D, key, rows: rows.slice(0, AD.length) }; }
    return alMemo.rows; };
  const alLoans = () => { const s = alSt(); return s ? s.loans.filter(l => l.type === (paying() ? 'received' : 'given')).slice(0, AL.length) : []; };
  const canAlloc = () => v.cur === 'BDT' && (alDue() > 0 || alLoans().length > 0), alOn = () => !!v.alloc && canAlloc();
  const alDueSum = () => r2(alDues().reduce((a, x, i) => a + num(v[AD[i]]), 0));
  const alUsed = () => r2(alDueSum() + alLoans().reduce((a, l, i) => a + num(v[AL[i]]), 0)), alRest = () => r2(num(v.amount) - alUsed());
  let alTouched = false;
  // filled in at first: the dues (those of the project chosen in the Project box before the others); a loan only when the user types it
  const alFill = F => { let left = Math.min(Math.abs(num(v.amount)), alDue()); const rows = alDues(), order = rows.map((x, i) => i).sort((a, b) => (rows[b].k && rows[b].k === v.prj ? 1 : 0) - (rows[a].k && rows[a].k === v.prj ? 1 : 0)), val = {};
    order.forEach(i => { const m = Math.min(rows[i].open, left); val[i] = m; left = r2(left - m); });
    AD.forEach((k, i) => F.set(k, val[i] || '')); AL.forEach(k => F.set(k, '')); alTouched = false; };
  let lastAcc = v.acc;
  form({
    title: edit ? 'Edit Entry' : 'Add Entry', submit: edit ? 'Save Edit' : 'Save', values: v, focus: edit ? 'reason' : 'amount',
    fields: [
      { k: 'reason', label: 'Reason for this edit', req: () => !!edit, show: () => !!edit, ph: 'e.g. wrong amount' },
      { k: 'type', label: 'Type', type: 'select', half: true, opts: TYPE_OPTS, hint: () => (edit && t() !== typeOf() ? 'Was: ' + h(typeLabel(edit.type)) + ' — it will be saved as this type.' : '') },
      { k: 'date', label: 'Date', type: 'date', half: true, req: true },
      { k: 'credit', type: 'check', text: 'Bought on credit (বাকি) — all or part is still owed', show: () => t() === 'expense' },
      { k: 'cur', label: 'Entered in', type: 'seg', opts: () => [['BDT', MAIN.sym.trim() + ' ' + MAIN.code]].concat(currencies(B).map(c => [c.code, c.symbol + ' ' + c.code])), show: () => !bdtOnly() && currencies(B).length > 0 },
      { k: 'from', label: 'From account', type: 'pick', req: isTr, show: isTr, opts: () => accOpts(), add: { label: '+ Add account', fn: (x, vv, done) => accountForm(done) } },
      { k: 'to', label: 'To account', type: 'pick', req: isTr, show: isTr, opts: () => accOpts(a => a.id !== v.from), add: { label: '+ Add account', fn: (x, vv, done) => accountForm(done) } },
      { k: 'amount', type: 'num', half: true, ph: '0',
        label: () => (isTr() ? 'Amount sent (' + sym(fromCur()) + ')' : t() === 'new_deposit' || t() === 'new_fdr' ? 'Principal (' + MAIN.sym.trim() + ')' : 'Amount (' + sym(bdtOnly() ? 'BDT' : v.cur) + ')'),
        hint: () => (t() === 'adjustment' || t() === 'opening_balance' ? 'Use a minus amount to lower the balance.' : t() === 'deposit_withdrawal' ? 'Total received (principal + profit). Leave 0 to use the principal.' : noAcct() ? 'Records a due only — no account balance changes.' : ''),
        req: () => t() !== 'deposit_withdrawal' },
      { k: 'rate', type: 'num', half: true, label: () => '1 ' + (isTr() ? (fromCur() !== 'BDT' ? fromCur() : toCur()) : v.cur) + ' = ' + MAIN.sym.trim(), show: () => (isTr() ? fromCur() !== toCur() : !bdtOnly() && v.cur !== 'BDT'),
        req: true, hint: () => (isTr() ? (num(v.amount) && num(v.rate) ? 'Arrives: <b>' + units(recvCalc(), sym(toCur())) + '</b>' : '') : num(v.amount) && num(v.rate) ? '= <b>' + money(num(v.amount) * num(v.rate)) + '</b>' : '') },
      { k: 'paid', type: 'num', half: true, label: 'Paid now (' + MAIN.sym.trim() + ')', show: isBaki, ph: '0', hint: () => 'Still owed (বাকি): <b>' + money(Math.max(0, num(v.amount) - num(v.paid))) + '</b>' },
      { k: 'link', type: 'select', label: () => (t() === 'deposit_withdrawal' ? 'Deposit / FDR' : t() === 'fdr_interest' ? 'FDR' : t() === 'loan_repay_received' ? 'Loan you gave' : 'Loan you took'), show: () => LINKED.indexOf(t()) >= 0, req: true, opts: () => linkOpts(t(), edit) },
      { k: 'acc', type: 'pick', show: () => !isTr() && !noAcct(), opts: () => accOpts(isSp() ? a => (a.cur || 'BDT') === 'BDT' : null), add: { label: '+ Add account', fn: (x, vv, done) => accountForm(done) },
        label: () => (isBaki() ? 'Paid from account (only if “Paid now” is more than 0)' : t() === 'new_investment' ? 'Account (leave empty if no cash moved)' : t() === 'deposit_withdrawal' ? 'Receive into account' : t() === 'fdr_interest' ? 'Interest credited to' : 'Account'),
        req: () => !isBaki() && t() !== 'new_investment' && t() !== 'new_deposit' && t() !== 'new_fdr' && t() !== 'loan_given' && t() !== 'loan_received' },
      { k: 'name', label: () => (t().indexOf('loan') === 0 ? 'Loan name' : 'Name'), show: () => ['new_deposit', 'new_fdr', 'loan_given', 'loan_received'].indexOf(t()) >= 0, req: true, ph: 'e.g. DPS — City Bank' },
      { k: 'bank', label: 'Bank', half: true, show: () => t() === 'new_deposit' || t() === 'new_fdr' },
      { k: 'srate', label: 'Rate % a year', type: 'num', half: true, show: () => ['new_deposit', 'new_fdr', 'loan_given', 'loan_received'].indexOf(t()) >= 0 },
      { k: 'maturity', label: 'Maturity date', type: 'date', half: true, show: () => t() === 'new_deposit' || t() === 'new_fdr' },
      { k: 'due', label: 'Due date', type: 'date', half: true, show: () => t() === 'loan_given' || t() === 'loan_received' },
      { k: 'cat', label: 'Category', type: 'pick', half: true, show: hasCat, opts: () => catOpts(catType()), add: catAdd(catType) },
      { k: 'sub', label: 'Sub-Category', type: 'pick', half: true, none: '— None —', show: hasCat, opts: () => subOpts(catType(), v.cat),
        add: { label: '+ Add Sub-Category', fn: (x, vv, done) => quickCat(catType(), v.cat || null, x, done) } },
      { k: 'inv', label: 'Investment', type: 'pick', show: shIn, req: shIn, opts: invOpts, add: { label: '+ Add investment', fn: (x, vv, done) => investmentForm(x, done) } },
      { k: 'person', type: 'pick', none: '— None —', show: hasPerson, opts: personOpts, add: { label: '+ Add person', fn: (x, vv, done) => personForm(x, done) },
        label: () => (shIn() ? 'Partner / Person (optional)' : 'Person / Organization' + (isBaki() || PERSON_REQ.indexOf(t()) >= 0 ? '' : ' (optional)')), req: () => isBaki() || PERSON_REQ.indexOf(t()) >= 0 },
      { k: 'pinfo', type: 'html', show: () => !!v.person && hasPerson(), html: () => standingHtml(v.person) },
      { k: 'alloc', type: 'check', text: 'Allocate — choose what this payment is for', show: canAlloc,
        hint: () => (alOn() ? 'Type how much goes where. What is left is ' + (paying() ? 'for new work or a service.' : 'new income.')
          : 'Not ticked: ' + (alDue() > 0 ? 'it is taken off the dues (' + money(alDue()) + '); anything more is a plain payment.' : 'it is a plain payment.') + (alLoans().length ? ' A loan is not repaid.' : '')) }]
      .concat(AD.map((k, i) => ({ k, type: 'num', ph: '0', show: () => alOn() && !!alDues()[i],
        label: () => { const x = alDues()[i]; if (!x) return ''; const many = alDues().length > 1 || !!x.k; return (paying() ? 'To the dues I owe' : 'To the dues owed to me') + (many ? ' · ' + (x.k ? x.name + ' (project)' : 'no project') : '') + ' — ' + money(x.open) + ' open'; } })))
      .concat(AL.map((k, i) => ({ k, type: 'num', ph: '0', label: () => { const l = alLoans()[i]; return l ? 'Loan repayment — ' + l.name + ' — ' + money(l.left) + ' left' : ''; }, show: () => alOn() && !!alLoans()[i] })), [
      { k: 'al_new', type: 'num', ro: true, label: () => (paying() ? 'New work or service (Expense)' : 'New income') + ' — the rest', show: alOn,
        hint: () => (alRest() < 0 ? '<span class="neg">' + money(-alRest()) + ' more is allocated than the amount.</span>' : !num(v.amount) ? 'Enter the amount first.' : '') },
      { k: 'prj', label: () => (alOn() ? 'Project of the new work (optional)' : 'Project (optional)'), type: 'pick', none: '— None —', show: () => hasPrj() && list('prj').length > 0, opts: prjOpts, add: { label: '+ Add project', fn: (x, vv, done) => projectForm(x, done) },
        hint: () => (alOn() ? 'For “the rest” only. Each dues line above is saved for its own project.' : '') },
      { k: 'feeOn', type: 'check', text: 'Add a service fee', show: () => A.feeAllowed(t()) },
      { k: 'feeType', type: 'seg', half: true, label: 'Fee as', opts: [['amt', 'Amount'], ['pct', 'Percent %']], show: () => v.feeOn && A.feeAllowed(t()) },
      { k: 'fee', type: 'num', half: true, label: () => (v.feeType === 'pct' ? 'Fee (%)' : 'Fee (' + feeSym() + ')'), show: () => v.feeOn && A.feeAllowed(t()),
        hint: () => { const f = feeAmt(); if (!f) return v.feeType === 'pct' && num(v.fee) && !feeBase() ? 'Enter the amount first' : ''; const pre = v.feeType === 'pct' ? 'Fee = <b>' + units(f, feeSym()) + '</b>' : ''; if (isTr()) return pre;
          const r = !bdtOnly() && v.cur !== 'BDT' ? num(v.rate) : 1, a = (isBaki() ? num(v.paid) : num(v.amount)) * r, isIn = ['income', 'receive_payment', 'profit_received', 'capital_withdrawal'].indexOf(t()) >= 0; return (pre ? pre + ' · ' : '') + (isIn ? 'Net received: ' : 'Total out: ') + '<b>' + money(isIn ? a - f * r : a + f * r) + '</b>'; } },
      { k: 'feeCat', type: 'pick', label: 'Fee category', show: () => v.feeOn && A.feeAllowed(t()), opts: () => catOpts('expense'), add: catAdd('expense') },
      { k: 'desc', label: 'Description', ph: 'What was it for?', hint: () => (isSp() && !v.desc ? 'Left empty, the name is used.' : '') },
      { k: 'ref', label: 'Reference (optional)', half: true }, { k: 'note', label: 'Notes (optional)', half: true }]),
    onChange: (vv, F, k) => {
      if (k === 'type') {
        if (t() !== 'expense') v.credit = false; if (bdtOnly()) v.cur = 'BDT'; v.cat = ''; v.sub = '';
        v.link = edit && LINKED.indexOf(t()) >= 0 && t() === edit.type ? edit.link : '';            // back on its own type: its own loan / deposit again
        if (isTr() && !v.from && v.acc) v.from = v.acc; else if (!isTr() && !v.acc && v.from) v.acc = v.from;    // the account follows to and from a transfer
        if (isSp() && v.acc && accCur(B, v.acc) !== 'BDT') v.acc = '';
        lastAcc = v.acc;
      }
      if (k === 'credit' && v.credit) v.cur = 'BDT';
      if (k === 'acc' && v.acc !== lastAcc) { const c = v.acc ? accCur(B, v.acc) : 'BDT', prev = lastAcc ? accCur(B, lastAcc) : 'BDT'; lastAcc = v.acc; if (!bdtOnly()) { if (c !== 'BDT' && v.cur !== c) { v.cur = c; v.rate = rateOf(B, c) || ''; F.set('rate', v.rate); } else if (c === 'BDT' && prev !== 'BDT' && v.cur !== 'BDT') v.cur = 'BDT'; } }
      if (k === 'cur' && v.cur !== 'BDT' && !num(v.rate)) F.set('rate', rateOf(B, v.cur) || '');
      if ((k === 'from' || k === 'to') && fromCur() !== toCur() && !num(v.rate)) F.set('rate', rateOf(B, fromCur() !== 'BDT' ? fromCur() : toCur()) || '');
      if (k === 'sub' && v.sub) { const s = get('cat', v.sub); if (s && s.parent !== v.cat) F.set('cat', s.parent); }
      if (k === 'link' && v.link && t().indexOf('loan_repay') === 0) { const l = get('loan', v.link); if (l) v.person = l.person; }
      // Allocate: filled in when it is ticked, and again when the amount or the person changes — until the user types a split of their own
      if (k.indexOf('al_') === 0) alTouched = true;
      if (alOn() && (k === 'alloc' || k === 'person' || k === 'type' || k === 'cur' || ((k === 'amount' || k === 'prj') && !alTouched))) alFill(F);
      v.al_new = alOn() ? alRest() : '';
    },
    onSubmit: (vv, F) => {
      if (v.feeOn && A.feeAllowed(t()) && v.feeType === 'pct' && !(num(v.fee) > 0 && num(v.fee) < 100)) return 'Enter the fee percent (more than 0, less than 100)';
      const type = t(), fee = feeAmt(), basic = !isTr() && !isSp();
      if (basic) { const c = get('cat', v.cat), s = get('cat', v.sub); if (!noAcct() && list('prj').length && !v.prj && /project/i.test(((c && c.name) || '') + ' ' + ((s && s.name) || ''))) return 'Select which project this is for'; }
      // only what this type shows is sent: a box that is hidden for the type (left over from another type) is not saved with it
      const d = { type: isBaki() ? 'credit_purchase' : type, date: v.date, amount: v.amount, cur: bdtOnly() ? 'BDT' : v.cur, rate: v.rate, acc: isTr() || noAcct() ? '' : v.acc, from: v.from, to: v.to,
        cat: hasCat() ? v.cat : '', sub: hasCat() ? v.sub : '', person: hasPerson() ? v.person : '', prj: hasPrj() ? v.prj : '', inv: shIn() ? v.inv : '', link: LINKED.indexOf(type) >= 0 ? v.link : '', paid: isBaki() ? v.paid : '',
        name: v.name, bank: v.bank, srate: v.srate, maturity: v.maturity, due: v.due, desc: v.desc, ref: v.ref, note: v.note, fee, feeCat: v.feeCat, reason: v.reason };
      if (alOn()) {                              // one payment, saved as one entry for each part it was allocated to
        const dues = alDues().map((x, i) => ({ x, a: num(v[AD[i]]) })), loans = alLoans().map((l, i) => ({ l, a: num(v[AL[i]]) })), rest = alRest();
        if (dues.some(x => x.a < 0) || loans.some(x => x.a < 0)) return 'An allocated amount cannot be less than 0';
        const dBig = dues.find(x => x.a > x.x.open + 0.005); if (dBig) return 'Only ' + money(dBig.x.open) + ' is open' + (dBig.x.k ? ' for ' + dBig.x.name : dues.length > 1 ? ' with no project' : ' as dues') + ' — put the rest somewhere else';
        if (alDueSum() > alDue() + 0.005) return 'The dues are ' + money(alDue()) + ' in all — put the rest somewhere else';
        const big = loans.find(x => x.a > x.l.left + 0.005); if (big) return big.l.name + ': only ' + money(big.l.left) + ' is left to repay';
        if (rest < -0.005) return 'More is allocated than the amount (' + money(-rest) + ' too much)';
        const parts = dues.filter(x => x.a > 0).map(x => Object.assign({}, d, { amount: x.a, prj: x.x.k, fee: 0 }))          // each due is paid for its own project
          .concat(loans.filter(x => x.a > 0).map(x => ({ type: paying() ? 'loan_repay_paid' : 'loan_repay_received', link: x.l.id, amount: x.a, acc: v.acc, date: v.date, desc: v.desc, ref: v.ref, note: v.note, fee: 0 })),
            [rest > 0.004 ? Object.assign({}, d, { type: paying() ? 'expense' : 'income', amount: rest, fee: 0 }) : null]).filter(Boolean);
        if (!parts.length) return 'Enter amount';
        parts[0].fee = fee; parts[0].feeCat = v.feeCat;      // the service fee of the whole payment goes with its first part
        const rs = A.saveParts(parts); if (fail(rs)) return rs.error;
        F.close(); toast(parts.length > 1 ? 'Saved as ' + parts.length + ' entries ✓' : 'Saved ✓'); ads.afterEntry(() => !!document.querySelector('#layers .layer')); return;
      }
      // a transfer between two currencies that is edited without touching the money keeps exactly what arrived
      if (edit && edit.type === 'transfer' && isTr() && v.from === edit.acc && v.to === edit.to && num(v.rate) === num(edit.rate) && num(v.amount) === (edit.fx && edit.fx.a ? edit.fx.a : Math.abs(num(edit.amt)))) d.recv = edit.recv;
      const r = edit ? A.editEntry(edit.id, d) : A.saveEntry(d);
      if (fail(r)) return r.error;
      F.close(); toast(edit ? 'Edit saved ✓' : 'Saved ✓');
      if (!edit) ads.afterEntry(() => !!document.querySelector('#layers .layer'));
    }
  });
}
acts.addEntry = el => openEntry({ type: el.dataset.type || 'expense', credit: el.dataset.credit === '1', person: el.dataset.person || '', link: el.dataset.link || '', acc: el.dataset.acc || '', to: el.dataset.to || '', inv: el.dataset.inv || '' });
acts.editEntry = el => openEntry({ edit: el.dataset.id });
