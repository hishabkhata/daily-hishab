// Daily Hishab — the Add Entry form (every entry type) and the small "add a person / account / category" forms.
import { S, get, list, getD, setting } from './store.js';
import * as A from './actions.js';
import { form, toast, h, acts } from './ui.js';
import { accCur, rateOf, symOf, currencies, standing, typeLabel, INV_TYPES, isLive, NON_EDITABLE } from './ledger.js';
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
function standingHtml(personId) {
  if (!personId) return ''; const s = standing(S.B, getD(), personId), p = get('ppl', personId); if (!p || (!s.recv && !s.pay && !s.loans.length)) return '';
  return '<div class="note i">' + h(p.name) + ' owes you <b>' + money(s.recv) + '</b> · you owe <b>' + money(s.pay) + '</b> · Overall: <b>' + (s.net > 0 ? h(p.name) + ' owes you ' + money(s.net) : s.net < 0 ? 'you owe ' + money(-s.net) : 'settled') + '</b>' +
    s.loans.map(l => '<br>' + (l.type === 'given' ? 'Loan you gave' : 'Loan you took') + ' — ' + h(l.name) + ': ' + money(l.left) + ' left').join('') + '</div>';
}
function linkOpts(t) {
  const D = getD(), out = [['', 'Select…']];
  if (t === 'deposit_withdrawal') { list('dep').forEach(d => { if (D.dep[d.id].status === 'Active') out.push([d.id, 'Deposit — ' + d.name + ' (' + money(D.dep[d.id].principal) + ')']); }); list('fdr').forEach(f => { if (D.fdr[f.id].status === 'Active') out.push([f.id, 'FDR — ' + f.name + ' (' + money(D.fdr[f.id].principal) + ')']); }); }
  else if (t === 'fdr_interest') list('fdr').forEach(f => { if (D.fdr[f.id].status === 'Active') out.push([f.id, f.name + ' (' + money(D.fdr[f.id].principal) + ')']); });
  else { const want = t === 'loan_repay_received' ? 'given' : 'received'; list('loan').forEach(l => { if (l.type === want && D.loan[l.id].status === 'Active') out.push([l.id, l.name + ' — ' + ((get('ppl', l.person) || {}).name || '') + ' (due ' + money(num(l.amount) - D.loan[l.id].paid) + ')']); }); }
  if (out.length === 1) out[0][1] = 'None available';
  return out;
}
export function openEntry(pre = {}) {
  const edit = pre.edit ? S.B.tx[pre.edit] : null;
  if (edit && (NON_EDITABLE.indexOf(edit.type) >= 0 || !isLive(edit))) { toast('This entry can\'t be edited — reverse it and enter it again.', true); return; }
  const B = S.B, v = { type: pre.type || 'expense', date: today(), credit: false, cur: 'BDT', amount: pre.amount || '', rate: '', acc: pre.acc || '', from: pre.from || '', to: pre.to || '', cat: '', sub: '', person: pre.person || '', prj: '', inv: pre.inv || '',
    link: pre.link || '', paid: '', feeOn: false, feeType: 'amt', fee: '', feeCat: defaultFeeCat(), desc: pre.desc || '', ref: '', note: '', name: '', bank: '', srate: '', maturity: '', due: '', reason: '' };
  if (edit) {
    Object.assign(v, { type: edit.type === 'credit_purchase' ? 'expense' : edit.type, credit: edit.type === 'credit_purchase', date: edit.date, acc: edit.acc || '', cat: edit.cat || '', sub: edit.sub || '', person: edit.person || '', prj: edit.prj || '', inv: edit.inv || '', desc: edit.desc || '', ref: edit.ref || '', note: edit.note || '', paid: edit.paid || '' });
    const signed = edit.type === 'adjustment' || edit.type === 'opening_balance';
    if (edit.fx && edit.type !== 'credit_purchase') { v.cur = edit.fx.c; v.amount = (signed && edit.amt < 0 ? -1 : 1) * edit.fx.a; v.rate = edit.fx.r; v.fee = edit.fee && edit.fx.r ? r2(edit.fee / edit.fx.r) : ''; }
    else { v.amount = signed ? edit.amt : Math.abs(edit.amt); v.fee = edit.fee || ''; }
    v.feeOn = num(edit.fee) > 0; if (edit.feeCat) v.feeCat = edit.feeCat;
  }
  const t = () => v.type, isTr = () => t() === 'transfer', isSp = () => SPECIAL.indexOf(t()) >= 0, shIn = () => INV_TYPES.indexOf(t()) >= 0, noAcct = () => t() === 'add_receivable' || t() === 'add_payable', isBaki = () => t() === 'expense' && v.credit;
  const catType = () => (['income', 'receive_payment', 'add_receivable', 'profit_received'].indexOf(t()) >= 0 ? 'income' : 'expense');
  const bdtOnly = () => isSp() || isBaki() || noAcct() || isTr();
  const fromCur = () => (v.from ? accCur(B, v.from) : 'BDT'), toCur = () => (v.to ? accCur(B, v.to) : 'BDT');
  const sym = c => symOf(B, c).trim();
  const recvCalc = () => { const a = num(v.amount), r = num(v.rate), fc = fromCur(), tc = toCur(); if (fc === tc) return a; if (!(r > 0)) return 0; return r2(fc === 'BDT' ? a / r : tc === 'BDT' ? a * r : a * r / (rateOf(B, tc) || 1)); };
  // a fee can be typed as an amount or as a percent of the money that moves (for a credit purchase: of the part paid now)
  const feeBase = () => { if (isBaki()) return num(v.paid); const a = Math.abs(num(v.amount)); if (!a && t() === 'deposit_withdrawal' && v.link) { const D = getD(), d = D.dep[v.link] || D.fdr[v.link]; return d ? d.principal : 0; } return a; };
  const feeAmt = () => (!v.feeOn || !A.feeAllowed(t()) ? 0 : v.feeType === 'pct' ? r2(feeBase() * num(v.fee) / 100) : num(v.fee));
  const feeSym = () => sym(isTr() ? fromCur() : bdtOnly() ? 'BDT' : v.cur);
  let lastAcc = v.acc;
  form({
    title: edit ? 'Edit Entry' : 'Add Entry', submit: edit ? 'Save Edit' : 'Save', values: v, focus: edit ? 'reason' : 'amount',
    fields: [
      { k: 'reason', label: 'Reason for this edit', req: () => !!edit, show: () => !!edit, ph: 'e.g. wrong amount' },
      { k: 'type', label: 'Type', type: 'select', half: true, opts: () => (edit ? [[v.type, typeLabel(v.type)]] : TYPE_OPTS) },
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
      { k: 'link', type: 'select', label: () => (t() === 'deposit_withdrawal' ? 'Deposit / FDR' : t() === 'fdr_interest' ? 'FDR' : t() === 'loan_repay_received' ? 'Loan you gave' : 'Loan you took'), show: () => LINKED.indexOf(t()) >= 0, req: true, opts: () => linkOpts(t()) },
      { k: 'acc', type: 'pick', show: () => !isTr() && !noAcct(), opts: () => accOpts(isSp() ? a => (a.cur || 'BDT') === 'BDT' : null), add: { label: '+ Add account', fn: (x, vv, done) => accountForm(done) },
        label: () => (isBaki() ? 'Paid from account (only if “Paid now” is more than 0)' : t() === 'new_investment' ? 'Account (leave empty if no cash moved)' : t() === 'deposit_withdrawal' ? 'Receive into account' : t() === 'fdr_interest' ? 'Interest credited to' : 'Account'),
        req: () => !isBaki() && t() !== 'new_investment' && t() !== 'new_deposit' && t() !== 'new_fdr' && t() !== 'loan_given' && t() !== 'loan_received' },
      { k: 'name', label: () => (t().indexOf('loan') === 0 ? 'Loan name' : 'Name'), show: () => ['new_deposit', 'new_fdr', 'loan_given', 'loan_received'].indexOf(t()) >= 0, req: true, ph: 'e.g. DPS — City Bank' },
      { k: 'bank', label: 'Bank', half: true, show: () => t() === 'new_deposit' || t() === 'new_fdr' },
      { k: 'srate', label: 'Rate % a year', type: 'num', half: true, show: () => ['new_deposit', 'new_fdr', 'loan_given', 'loan_received'].indexOf(t()) >= 0 },
      { k: 'maturity', label: 'Maturity date', type: 'date', half: true, show: () => t() === 'new_deposit' || t() === 'new_fdr' },
      { k: 'due', label: 'Due date', type: 'date', half: true, show: () => t() === 'loan_given' || t() === 'loan_received' },
      { k: 'cat', label: 'Category', type: 'pick', half: true, show: () => !isTr() && !isSp() && !shIn(), opts: () => catOpts(catType()), add: catAdd(catType) },
      { k: 'sub', label: 'Sub-Category', type: 'pick', half: true, none: '— None —', show: () => !isTr() && !isSp() && !shIn(), opts: () => subOpts(catType(), v.cat),
        add: { label: '+ Add Sub-Category', fn: (x, vv, done) => quickCat(catType(), v.cat || null, x, done) } },
      { k: 'inv', label: 'Investment', type: 'pick', show: shIn, req: shIn, opts: invOpts, add: { label: '+ Add investment', fn: (x, vv, done) => investmentForm(x, done) } },
      { k: 'person', type: 'pick', none: '— None —', show: () => PERSON_TYPES.indexOf(t()) >= 0, opts: personOpts, add: { label: '+ Add person', fn: (x, vv, done) => personForm(x, done) },
        label: () => (shIn() ? 'Partner / Person (optional)' : 'Person / Organization' + (isBaki() || PERSON_REQ.indexOf(t()) >= 0 ? '' : ' (optional)')), req: () => isBaki() || PERSON_REQ.indexOf(t()) >= 0 },
      { k: 'pinfo', type: 'html', show: () => !!v.person && PERSON_TYPES.indexOf(t()) >= 0, html: () => standingHtml(v.person) },
      { k: 'prj', label: 'Project (optional)', type: 'pick', none: '— None —', show: () => !isTr() && !isSp() && !noAcct() && list('prj').length > 0, opts: prjOpts, add: { label: '+ Add project', fn: (x, vv, done) => projectForm(x, done) } },
      { k: 'feeOn', type: 'check', text: 'Add a service fee', show: () => A.feeAllowed(t()) },
      { k: 'feeType', type: 'seg', half: true, label: 'Fee as', opts: [['amt', 'Amount'], ['pct', 'Percent %']], show: () => v.feeOn && A.feeAllowed(t()) },
      { k: 'fee', type: 'num', half: true, label: () => (v.feeType === 'pct' ? 'Fee (%)' : 'Fee (' + feeSym() + ')'), show: () => v.feeOn && A.feeAllowed(t()),
        hint: () => { const f = feeAmt(); if (!f) return v.feeType === 'pct' && num(v.fee) && !feeBase() ? 'Enter the amount first' : ''; const pre = v.feeType === 'pct' ? 'Fee = <b>' + units(f, feeSym()) + '</b>' : ''; if (isTr()) return pre;
          const r = !bdtOnly() && v.cur !== 'BDT' ? num(v.rate) : 1, a = (isBaki() ? num(v.paid) : num(v.amount)) * r, isIn = ['income', 'receive_payment', 'profit_received', 'capital_withdrawal'].indexOf(t()) >= 0; return (pre ? pre + ' · ' : '') + (isIn ? 'Net received: ' : 'Total out: ') + '<b>' + money(isIn ? a - f * r : a + f * r) + '</b>'; } },
      { k: 'feeCat', type: 'pick', label: 'Fee category', show: () => v.feeOn && A.feeAllowed(t()), opts: () => catOpts('expense'), add: catAdd('expense') },
      { k: 'desc', label: 'Description', ph: 'What was it for?' },
      { k: 'ref', label: 'Reference (optional)', half: true }, { k: 'note', label: 'Notes (optional)', half: true }],
    onChange: (vv, F, k) => {
      if (k === 'type') { if (t() !== 'expense') v.credit = false; if (bdtOnly()) v.cur = 'BDT'; v.cat = ''; v.sub = ''; v.link = edit ? v.link : ''; }
      if (k === 'credit' && v.credit) v.cur = 'BDT';
      if (k === 'acc' && v.acc !== lastAcc) { const c = v.acc ? accCur(B, v.acc) : 'BDT', prev = lastAcc ? accCur(B, lastAcc) : 'BDT'; lastAcc = v.acc; if (!bdtOnly()) { if (c !== 'BDT' && v.cur !== c) { v.cur = c; v.rate = rateOf(B, c) || ''; F.set('rate', v.rate); } else if (c === 'BDT' && prev !== 'BDT' && v.cur !== 'BDT') v.cur = 'BDT'; } }
      if (k === 'cur' && v.cur !== 'BDT' && !num(v.rate)) F.set('rate', rateOf(B, v.cur) || '');
      if ((k === 'from' || k === 'to') && fromCur() !== toCur() && !num(v.rate)) F.set('rate', rateOf(B, fromCur() !== 'BDT' ? fromCur() : toCur()) || '');
      if (k === 'sub' && v.sub) { const s = get('cat', v.sub); if (s && s.parent !== v.cat) F.set('cat', s.parent); }
      if (k === 'link' && v.link && t().indexOf('loan_repay') === 0) { const l = get('loan', v.link); if (l) v.person = l.person; }
    },
    onSubmit: (vv, F) => {
      if (v.feeOn && A.feeAllowed(t()) && v.feeType === 'pct' && !(num(v.fee) > 0 && num(v.fee) < 100)) return 'Enter the fee percent (more than 0, less than 100)';
      const type = t(), fee = feeAmt(), feeO = { fee, feeCat: v.feeCat };
      let r;
      if (type === 'transfer') r = A.addTransfer({ date: v.date, from: v.from, to: v.to, amount: v.amount, rate: v.rate, fee, feeCat: v.feeCat, desc: v.desc, ref: v.ref, note: v.note });
      else if (type === 'new_deposit' || type === 'new_fdr') r = A.addSaving(type === 'new_fdr' ? 'fdr' : 'dep', Object.assign({ name: v.name, principal: v.amount, acc: v.acc, bank: v.bank, rate: v.srate, opened: v.date, maturity: v.maturity }, feeO));
      else if (type === 'deposit_withdrawal') r = A.withdrawSaving(v.link, Object.assign({ amount: v.amount, acc: v.acc, date: v.date }, feeO));
      else if (type === 'fdr_interest') r = A.fdrInterest(v.link, Object.assign({ amount: v.amount, acc: v.acc, date: v.date }, feeO));
      else if (type === 'loan_given' || type === 'loan_received') r = A.addLoan(Object.assign({ name: v.name, amount: v.amount, person: v.person, type: type === 'loan_given' ? 'given' : 'received', acc: v.acc, date: v.date, due: v.due, rate: v.srate }, feeO));
      else if (type === 'loan_repay_received' || type === 'loan_repay_paid') r = A.repayLoan(v.link, Object.assign({ amount: v.amount, acc: v.acc, date: v.date }, feeO));
      else {
        const c = get('cat', v.cat), s = get('cat', v.sub);
        if (!noAcct() && list('prj').length && !v.prj && /project/i.test(((c && c.name) || '') + ' ' + ((s && s.name) || ''))) return 'Select which project this is for';
        const d = { type: isBaki() ? 'credit_purchase' : type, date: v.date, amount: v.amount, cur: bdtOnly() ? 'BDT' : v.cur, rate: v.rate, acc: v.acc, cat: v.cat, sub: v.sub, person: v.person, prj: v.prj, inv: v.inv, desc: v.desc, ref: v.ref, note: v.note, paid: v.paid, fee, feeCat: v.feeCat, reason: v.reason };
        r = edit ? A.editEntry(edit.id, d) : A.addEntry(d);
      }
      if (fail(r)) return r.error;
      F.close(); toast(edit ? 'Edit saved ✓' : 'Saved ✓');
      if (!edit) ads.afterEntry(() => !!document.querySelector('#layers .layer'));
    }
  });
}
acts.addEntry = el => openEntry({ type: el.dataset.type || 'expense', person: el.dataset.person || '', link: el.dataset.link || '', acc: el.dataset.acc || '', to: el.dataset.to || '', inv: el.dataset.inv || '' });
acts.editEntry = el => openEntry({ edit: el.dataset.id });
