// Daily Hishab — the Add Entry form (every entry type) and the small "add a person / account / category" forms.
import { S, get, list, getD, setting } from './store.js';
import * as A from './actions.js';
import { form, toast, h, acts, sheet, ic, showPage, $ } from './ui.js';
import { accCur, rateOf, symOf, currencies, standing, owed, duesByProject, typeLabel, INV_TYPES, isLive, OWNER, GIFT_KINDS, GIFT_OLD } from './ledger.js';
import { num, r2, money, today, units, isDate, niceDate, MAIN } from './util.js';
import * as ads from './ads.js';

const SPECIAL = ['new_deposit', 'new_fdr', 'deposit_withdrawal', 'fdr_interest', 'loan_given', 'loan_received', 'loan_repay_received', 'loan_repay_paid'];
const LINKED = ['deposit_withdrawal', 'fdr_interest', 'loan_repay_received', 'loan_repay_paid'];
const PERSON_TYPES = ['add_receivable', 'add_payable', 'receive_payment', 'make_payment', 'advance_payment', 'pay_bill', 'loan_given', 'loan_received', 'new_investment', 'profit_received', 'capital_withdrawal', 'income', 'expense', 'gift'];
const PERSON_REQ = ['add_receivable', 'add_payable', 'receive_payment', 'make_payment', 'loan_given', 'loan_received'];
// THE TEN CHOICES of the + button and of the Type box of the entry form: id, name, a line about it, icon, colour, and the
// entry types behind it — [type, its name on the pill; \u00a0 keeps the words in brackets on one line]. A choice with several
// types shows them as pills under the Type box; it opens on the first one. "Shopping List" is not an entry: it opens the Shopping page.
export const KINDS = [
  { id: 'income', name: 'Income', sub: 'Salary, sales, earnings', ic: 'in', c: '#059669', types: [['income', 'Income']] },
  { id: 'expense', name: 'Expense', sub: 'Paid now or on credit', ic: 'out', c: '#E11D48', types: [['expense', 'Expense']] },
  { id: 'gift', name: 'Gift & Donation', sub: 'Sadaqah, Zakat, gifts', ic: 'gift', c: '#DB2777', types: [['gift', 'Gift & Donation']] },
  { id: 'transfer', name: 'Transfer', sub: 'Between your accounts', ic: 'swap', c: '#2563EB', types: [['transfer', 'Transfer']] },
  { id: 'loan', name: 'Loans & Repayment', sub: 'Give, take or repay', ic: 'loan', c: '#D97706', types: [['loan_given', 'Loan Given'], ['loan_received', 'Loan Received'], ['loan_repay_received', 'Repayment Received'], ['loan_repay_paid', 'Repayment Paid']] },
  { id: 'bill', name: 'Bill & Payments', sub: 'Bills, dues, advances', ic: 'bill', c: '#7C3AED', types: [['pay_bill', 'Pay Bill'], ['make_payment', 'Make Payment (দিলাম)'], ['receive_payment', 'Receive Payment (পেলাম)'], ['advance_payment', 'Advance Payment'], ['add_payable', 'Add Payable (no\u00a0cash)'], ['add_receivable', 'Add Receivable (no\u00a0cash)']] },
  { id: 'inv', name: 'Investment & Returns', sub: 'Put in, profit, take out', ic: 'trend', c: '#0D9488', types: [['new_investment', 'New Investment'], ['profit_received', 'Profit Received'], ['capital_withdrawal', 'Capital Withdrawal']] },
  { id: 'dep', name: 'Deposits & FDR', sub: 'DPS, savings, FDR', ic: 'safe', c: '#4F46E5', types: [['new_deposit', 'New Deposit (DPS\u00a0/\u00a0Savings)'], ['new_fdr', 'New FDR'], ['deposit_withdrawal', 'Deposit / FDR Withdrawal'], ['fdr_interest', 'Interest Received']] },
  { id: 'adj', name: 'Adjustment', sub: 'Negative balance accepted', ic: 'sliders', c: '#475569', types: [['adjustment', 'Adjustment (+/−)'], ['opening_balance', 'Opening Balance (+/−)']] },
  { id: 'shop', name: 'Shopping List', sub: 'Items to buy', ic: 'bag', c: '#0891B2', types: [] }];
export const kindOf = type => KINDS.find(g => g.types.some(x => x[0] === type)) || KINDS[1];
export const goShop = () => { showPage('shopping'); setTimeout(() => { const e = $('#shopNew'); if (e) e.focus(); }, 80); };
// How the choices are drawn: the first two (Income, Expense) as two large buttons side by side; the others as a list —
// the icon, the name with a line about it, and an arrow.
const kindsHtml = (list, cur) => { const b = (g, cls, end) => '<button type="button" class="' + cls + (g.id === cur ? ' on' : '') + '" data-g="' + g.id + '" style="--c:' + g.c + '"' + (g.id === cur ? ' aria-current="true"' : '') + '><i>' + ic(g.ic, 20, 2.1) + '</i><span class="m"><b>' + h(g.name) + '</b><small>' + h(g.sub) + '</small></span>' + end + '</button>';
  return '<div class="k2">' + list.slice(0, 2).map(g => b(g, 'kb', g.id === cur ? '<span class="kc">' + ic('check', 12, 3.2) + '</span>' : '')).join('') + '</div><div class="kl">' + list.slice(2).map(g => b(g, 'kr', ic(g.id === cur ? 'check' : 'right', 18, g.id === cur ? 2.6 : 2))).join('') + '</div>'; };
// The sheet with the choices. o: {title, sub, cur (the choice that is open now), shop (offer the Shopping List), onPick(choice)}
export function kindSheet(o) {
  const L = sheet(o.title, kindsHtml(KINDS.filter(g => o.shop || g.id !== 'shop'), o.cur || ''), { cls: 'bs addm', head: '<small class="ksub">' + h(o.sub || '') + '</small>' });
  L.el.addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; const g = KINDS.find(x => x.id === b.dataset.g); L.close(); if (g) o.onPick(g); });
  return L;
}
const ACC_KIND = { cash: 'Cash', bank: 'Bank', mfs: 'Mobile banking', wallet: 'Wallet', cc: 'Credit card' };

export const accOpts = filter => list('acc').filter(a => a.st !== 'Inactive' && (!filter || filter(a))).map(a => ({ id: a.id, label: a.name, sub: (ACC_KIND[a.type] || a.type) + ((a.cur || 'BDT') !== 'BDT' ? ' · ' + a.cur : '') }));
export const personOpts = () => list('ppl').filter(p => p.st !== 'Inactive').map(p => ({ id: p.id, label: p.name, sub: p.type === 'Business' ? 'business' : p.type === 'Organization' ? 'organization' : '' })).sort((a, b) => a.label.localeCompare(b.label));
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
export function personForm(name, done, id, kind) {
  const p = id ? get('ppl', id) : null;
  const K = { Business: 'business', Organization: 'organization' };
  form({ title: p ? 'Edit ' + (K[p.type] || 'person') : K[kind] ? 'Add ' + K[kind] : 'Add person / organization', values: { name: p ? p.name : name || '', type: p ? (A.PPL_KINDS.indexOf(p.type) >= 0 ? p.type : 'Individual') : K[kind] ? kind : 'Individual', contact: p ? p.contact : '' }, focus: 'name',
    fields: [{ k: 'name', label: 'Name', req: true }, { k: 'type', label: 'Type', type: 'seg', opts: [['Individual', 'Person'], ['Business', 'Business'], ['Organization', 'Organization']], hint: () => 'Decides its tab in the list of people (Debts & Credits).' }, { k: 'contact', label: 'Phone / contact', mode: 'tel' }],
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
// An investment: its name and status can be changed here. Its AMOUNTS cannot — the capital, the profit and what it is
// worth come only from its entries (Put in · Profit · Take out), and an entry is what is edited. The form shows the
// figures and lists the entries, each one tap from its Edit.
export function investmentForm(name, done, id) {
  const x = id ? get('inv', id) : null;
  const figures = () => { const d = getD().inv[id] || { cap: 0, profit: 0 }, g = num((get('inv', id) || {}).gain), tx = getD().live.filter(t => t.inv === id && INV_TYPES.indexOf(t.type) >= 0);
    return '<div class="card" style="margin:2px 0 10px"><div class="kv"><span>Capital put in</span><span><b>' + money(d.cap) + '</b></span></div><div class="kv"><span>Profit received</span><span class="pos"><b>' + money(d.profit) + '</b></span></div>' +
      (g ? '<div class="kv"><span>Worth today (valuation set earlier)</span><span><b>' + money(d.cap + g) + '</b></span></div>' : '') +
      (getD().invLoss[id] ? '<div class="kv"><span>Lost when it was closed (' + h(niceDate(getD().invLoss[id].date)) + ')</span><span class="neg"><b>' + money(getD().invLoss[id].amount) + '</b></span></div>' : '') +
      '<div class="hint">These amounts cannot be typed here. They come from the entries below: to change one, open the entry and tap Edit — or add a new one from the Investments page (Put in · Profit · Take out).</div></div>' +
      '<div class="sec" style="margin:6px 2px 8px">Entries (' + tx.length + ')</div><div class="rows">' + (tx.map(t => '<button type="button" class="row" data-a="tx" data-id="' + h(t.id) + '"><div class="m"><div class="t">' + h(t.desc || typeLabel(t.type)) + '</div><div class="d">' + h(typeLabel(t.type)) + ' · ' + h(t.date) + '</div></div><div class="a">' + money(Math.abs(num(t.amt))) + '</div></button>').join('') || '<div class="empty">No entries yet</div>') + '</div>'; };
  const F = form({ title: x ? 'Investment — ' + x.name : 'Add investment', values: { name: x ? x.name : name || '', capital: '', st: x ? x.st || 'Active' : 'Active' }, focus: 'name',
    fields: [{ k: 'name', label: 'Name', req: true }, { k: 'capital', label: 'Capital already invested (no cash moves)', type: 'num', show: () => !x, hint: () => 'Saved as a “New Investment” entry, which can be edited later like any entry.' },
      { k: 'st', label: 'Status', type: 'seg', opts: [['Active', 'Active'], ['Closed', 'Closed']], show: () => !!x,
        // closing with capital still in it: that capital is lost. Said here, before it is saved.
        hint: v => { const cap = x ? r2((getD().inv[id] || { cap: 0 }).cap) : 0, was = x ? (get('inv', id) || {}).st || 'Active' : 'Active';
          return v.st === 'Closed' && was !== 'Closed' && cap > 0.004 ? '<span class="neg"><b>' + money(cap) + '</b> of capital is still in it.</span> Closing it counts that as a <b>loss</b> (an expense, dated today). If money came back, record it first: Investments → Take out.'
            : v.st !== 'Closed' && was === 'Closed' && getD().invLoss[id] ? 'Made active again, the loss of ' + money(getD().invLoss[id].amount) + ' is taken away.' : ''; } },
      { k: 'fig', type: 'html', show: () => !!x, html: figures }],
    onSubmit: (v, FF) => { const r = x ? A.updateMaster('inv', id, { name: v.name, st: v.st }) : A.addInvestment(v); if (r.error) return r.error; FF.close(); toast(r.loss ? 'Closed — ' + money(r.loss) + ' counted as a loss' : 'Saved ✓'); if (done) done(r.id); } });
  if (x) F.L.onData = () => F.refresh();          // an entry edited from the list: the figures here follow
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
      { k: 'st', label: 'Status', type: 'seg', opts: [['Active', 'Active'], ['Inactive', 'Hidden']], show: () => !!a,
        hint: v => { const b = a ? r2(getD().acc[id]) : 0; return a && v.st === 'Inactive' && (a.st || 'Active') !== 'Inactive' && Math.abs(b) > 0.004 ? '<span class="neg">It still ' + (a.type === 'cc' && b < 0 ? 'owes' : 'holds') + ' <b>' + units(Math.abs(b), symOf(S.B, accCur(S.B, id))) + '</b>.</span> ' + (a.type === 'cc' && b < 0 ? 'Pay the card first.' : 'Move the money to another account (Transfer) first.') + ' An account can be hidden when it is empty.'
          : v.st === 'Inactive' ? 'A hidden account takes no new entries. Its old entries stay.' : ''; } }],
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
  else if (t === 'fdr_interest') { out[0][1] = 'A bank account — no deposit or FDR'; list('fdr').forEach(f => { if (D.fdr[f.id].status === 'Active' || mine(f.id)) out.push([f.id, 'FDR — ' + f.name + ' (' + money(D.fdr[f.id].principal) + ')']); });
    list('dep').forEach(d => { if (D.dep[d.id].status === 'Active' || mine(d.id)) out.push([d.id, 'Deposit — ' + d.name + ' (' + money(D.dep[d.id].principal) + ')']); }); return out; }
  else { const want = t === 'loan_repay_received' ? 'given' : 'received'; list('loan').forEach(l => { if (l.type === want && (D.loan[l.id].status === 'Active' || mine(l.id))) out.push([l.id, l.name + ' — ' + ((get('ppl', l.person) || {}).name || '') + ' (due ' + money(num(l.amount) - D.loan[l.id].paid + back(l.id)) + ')']); }); }
  if (out.length === 1) out[0][1] = 'None available';
  return out;
}
// ---- SET-OFF: what they owe you is reduced by what you owe them — no money moves (A.setOff).
// One side of what is owed with a person, as lines: the dues first (by project), then the open loans, the oldest first.
const SO_N = 6;
function oweLines(pid, mine) {
  const B = S.B, D = getD(), st = standing(B, D, pid), tot = mine ? st.payDue : st.recvDue, m = duesByProject(B, D, pid)[mine ? 'pay' : 'rec'], word = mine ? 'Dues I owe' : 'Dues owed to me';
  let dues = tot > 0 ? Object.keys(m).filter(k => m[k] > 0.004).map(k => ({ prj: k, open: Math.min(m[k], tot), label: word + (k ? ' · ' + ((get('prj', k) || {}).name || 'project') + ' (project)' : '') })).sort((a, b) => (a.prj ? 1 : 0) - (b.prj ? 1 : 0) || a.label.localeCompare(b.label)) : [];
  if (tot > 0 && !dues.length) dues = [{ prj: '', open: tot, label: word }];
  const loans = st.loans.filter(l => l.type === (mine ? 'received' : 'given')).map(l => ({ loan: l.id, open: l.left, date: (get('loan', l.id) || {}).date || '', label: (mine ? 'Loan I took' : 'Loan I gave') + ' — ' + l.name })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return dues.concat(loans).slice(0, SO_N);
}
// The form: the amount (at first the most that can be set off), then, for each side, how much is taken from which due or
// loan — filled in oldest first (dues, then loans), and the user can change it. Both sides must add up to the amount.
export function setoffForm(pid, done) {
  const p = get('ppl', pid); if (!p) return; const name = h(p.name);
  let memo = null; const L = () => { const D = getD(); if (!memo || memo.D !== D) { const st = standing(S.B, D, pid); memo = { D, st, R: oweLines(pid, false), P: oweLines(pid, true), max: r2(Math.min(st.recv, st.pay)) }; } return memo; };
  if (!(L().max > 0)) { toast('Nothing to set off: it needs something owed both ways.', true); return; }
  const RK = [], PK = []; for (let i = 0; i < SO_N; i++) { RK.push('r' + i); PK.push('p' + i); }
  const v = { date: today(), amount: L().max, note: '' }; RK.concat(PK).forEach(k => { v[k] = ''; });
  const used = (keys, rows) => r2(rows.reduce((a, x, i) => a + num(v[keys[i]]), 0)); let touched = false;
  const fill = F => { [[RK, L().R], [PK, L().P]].forEach(([keys, rows]) => { let left = Math.min(Math.abs(num(v.amount)), L().max); keys.forEach((k, i) => { const m = rows[i] ? Math.min(rows[i].open, left) : 0; left = r2(left - m); F.set(k, m || ''); }); }); touched = false; };
  const line = (keys, rows) => keys.map((k, i) => ({ k, type: 'num', ph: '0', show: () => !!rows()[i], label: () => { const x = rows()[i]; return x ? x.label + ' — ' + money(x.open) + (x.loan ? ' left' : ' open') : ''; } }));
  const F = form({ title: 'Set off with ' + p.name, submit: 'Set off', values: v,
    fields: [{ k: 'info', type: 'html', html: () => '<div class="note i">' + name + ' owes you <b>' + money(L().st.recv) + '</b> · you owe <b>' + money(L().st.pay) + '</b>.<br>A set-off moves no money: both go down by the same amount.</div>' },
      { k: 'amount', label: 'Amount to set off (' + MAIN.sym.trim() + ')', type: 'num', half: true, req: true, hint: () => 'At most ' + money(L().max) }, { k: 'date', label: 'Date', type: 'date', half: true, req: true },
      { k: 'hr', type: 'html', html: () => '<div class="sec" style="margin:4px 0 0">Taken from what ' + name + ' owes you</div>' }].concat(line(RK, () => L().R), [
      { k: 'hp', type: 'html', html: () => '<div class="sec" style="margin:4px 0 0">Taken off what you owe ' + name + '</div>' }], line(PK, () => L().P), [
      { k: 'sum', type: 'html', html: () => { const a = Math.abs(num(v.amount)), dr = r2(a - used(RK, L().R)), dp = r2(a - used(PK, L().P)), bad = x => Math.abs(x) > 0.004, say = x => (x > 0 ? money(x) + ' more to place' : money(-x) + ' too much');
        return bad(dr) || bad(dp) ? '<div class="note">' + [bad(dr) ? 'What ' + name + ' owes you: ' + say(dr) : '', bad(dp) ? 'What you owe: ' + say(dp) : ''].filter(Boolean).join('<br>') + '. Both sides must add up to ' + money(a) + '.</div>'
          : a > 0 ? '<div class="note g">After this: ' + name + ' owes you <b>' + money(L().st.recv - a) + '</b> · you owe <b>' + money(L().st.pay - a) + '</b></div>' : ''; } },
      { k: 'note', label: 'Notes (optional)' }]),
    onChange: (vv, FF, k) => { if (/^[rp]\d$/.test(k)) touched = true; if (k === 'amount' && !touched) fill(FF); },
    onSubmit: (vv, FF) => { const rows = (keys, list) => list.map((x, i) => ({ prj: x.prj, loan: x.loan, amount: num(v[keys[i]]) }));
      const r = A.setOff(pid, { date: v.date, amount: v.amount, recv: rows(RK, L().R), pay: rows(PK, L().P), note: v.note }); if (r.error) return r.error;
      FF.close(); toast('Set off ' + money(r.amount) + ' ✓ — no money moved'); if (done) done(); } });
  fill(F); F.refresh();
}
function setoffEdit(t) {
  form({ title: 'Edit Set-off', submit: 'Save Edit', focus: 'reason', values: { reason: '', date: t.date, note: t.note || '' },
    fields: [{ k: 'reason', label: 'Reason for this edit', req: true, ph: 'e.g. wrong date' }, { k: 'date', label: 'Date', type: 'date', req: true }, { k: 'note', label: 'Notes (optional)' },
      { k: 'i', type: 'html', html: () => '<div class="hint">The date and the note are changed on every part of the set-off. To change its amounts, reverse it (all its parts are reversed together) and make it again.</div>' }],
    onSubmit: (v, F) => { const r = A.editEntry(t.id, { type: t.type, date: v.date, note: v.note, reason: v.reason }); if (r.error) return r.error; F.close(); toast('Edit saved ✓'); } });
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
  if (edit && edit.so) { setoffEdit(edit); return; }
  if (edit && edit.type === 'settlement') { settlementForm(edit); return; }
  const B = S.B, v = { type: pre.type || 'expense', date: today(), credit: !!pre.credit, cur: 'BDT', amount: pre.amount || '', rate: '', acc: pre.acc || '', from: pre.from || '', to: pre.to || '', cat: '', sub: '', person: pre.person || '', prj: '', inv: pre.inv || '',
    link: pre.link || '', paid: '', alloc: false, al_d0: '', al_d1: '', al_d2: '', al_d3: '', al_l0: '', al_l1: '', al_l2: '', al_l3: '', al_new: '', al_kind: 'exp', al_cat: '', al_sub: '', al_lname: '', rn: 0,
    onPerson: false, onPrj: false, onMore: false, ek: pre.credit ? 'credit' : 'paid', hold: !!pre.hold, rel: !!pre.rel, gk: GIFT_KINDS.some(k => k[0] === pre.gk) ? pre.gk : 'sadaqah', ma_n: 0, ma_a1: '', ma_m1: '', ma_a2: '', ma_m2: '', ma_a3: '', ma_m3: '', feeOn: false, feeType: 'amt', fee: '', feeCat: defaultFeeCat(), desc: pre.desc || '', ref: '', note: '', name: '', bank: '', srate: '', maturity: '', due: '', reason: '' };
  [1, 2, 3, 4, 5].forEach(i => Object.assign(v, { ['ra' + i]: '', ['rk' + i]: 'exp', ['rg' + i]: 'sadaqah', ['rc' + i]: '', ['rs' + i]: '', ['rl' + i]: '', ['rx' + i]: '', ['ri' + i]: '' }));
  if (edit) {
    v.hold = !!edit.hold; v.rel = !!edit.rel;
    const own = OWNER[edit.type], rec = (own && get(own, edit.link)) || {}, feeRow = B.tx['F' + edit.id], abs = Math.abs(num(edit.amt));
    Object.assign(v, { type: edit.type === 'credit_purchase' ? 'expense' : edit.type, credit: edit.type === 'credit_purchase', ek: edit.type === 'credit_purchase' ? 'credit' : 'paid', gk: edit.gk || 'donation', date: edit.date, acc: edit.acc || '', cat: edit.cat || '', sub: edit.sub || '', person: edit.person || '', prj: edit.prj || '', inv: edit.inv || '',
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
  // what is behind a tick box starts open when there is something in it
  v.onPerson = !!v.person; v.onPrj = !!v.prj; v.onMore = !!(v.ref || v.note);
  const t = () => v.type, signedT = () => t() === 'adjustment' || t() === 'opening_balance', isTr = () => t() === 'transfer', isSp = () => SPECIAL.indexOf(t()) >= 0, shIn = () => INV_TYPES.indexOf(t()) >= 0, noAcct = () => t() === 'add_receivable' || t() === 'add_payable', isBaki = () => t() === 'expense' && v.credit;
  const catType = () => (['income', 'receive_payment', 'add_receivable', 'profit_received'].indexOf(t()) >= 0 ? 'income' : 'expense');
  const bdtOnly = () => isSp() || isBaki() || noAcct() || isTr();
  const hasCat = () => !isTr() && !isSp() && !shIn(), hasPerson = () => PERSON_TYPES.indexOf(t()) >= 0, hasPrj = () => !isTr() && !isSp() && !noAcct();
  // PERSON and PROJECT are behind two tick boxes in one row — the person at the left, the project at the right. Where the
  // entry is about a person (a loan, a purchase on credit, a due, a payment) the person box is open already: its tick is
  // set and locked. REFERENCE and NOTES are behind one tick box.
  // interest kept as a payable and not yet given away (an edited gift from it gives its own part back first)
  const intOpen = () => r2(num(getD().intPay) + (edit && edit.type === 'gift' && edit.rel ? Math.abs(num(edit.amt)) : 0));
  const personReq = () => isBaki() || PERSON_REQ.indexOf(t()) >= 0 || (v.rn > 0 && lineNeedsPerson()), personOn = () => hasPerson() && (personReq() || !!v.onPerson), prjOn = () => hasPrj() && !!v.onPrj;
  let autoPerson = false;
  const onSync = F => { const set = F ? F.set : (k, x) => { v[k] = x; };
    if (hasPerson() && personReq()) { if (!v.onPerson) { autoPerson = true; set('onPerson', true); } }
    else if (autoPerson) { autoPerson = false; if (!v.person && v.onPerson) set('onPerson', false); } };
  onSync(null);
  const moneyIn = () => ['income', 'receive_payment', 'profit_received', 'capital_withdrawal'].indexOf(t()) >= 0;
  // SEVERAL ACCOUNTS — one amount paid from (or received into) more than one account. "+" at the right of the Account box adds
  // a line (account + amount), "×" removes it. The first account takes what is left of the amount. Each account's share is
  // saved as an entry of its own, tied together (A.saveParts). For money in the main currency, on a new entry.
  const MA = [1, 2, 3], canMulti = () => !edit && !isTr() && !isSp() && !noAcct() && !isBaki() && v.cur === 'BDT' && t() !== 'adjustment' && t() !== 'opening_balance';
  const maOn = () => canMulti() && v.ma_n > 0, maSum = () => r2(MA.slice(0, v.ma_n).reduce((a, i) => a + num(v['ma_m' + i]), 0)), maMain = () => r2(Math.abs(num(v.amount)) - maSum());
  const maList = () => { const rows = MA.slice(0, v.ma_n).map(i => ({ acc: v['ma_a' + i], a: num(v['ma_m' + i]) }));
    if (rows.some(x => !x.acc || !(x.a > 0))) return 'Choose the account and type the amount on each added account line (or remove the line with ×)';
    if (!v.acc) return 'Choose: Account';
    if (!(maMain() > 0.004)) return 'The added accounts take the whole amount (' + money(maSum()) + ' of ' + money(Math.abs(num(v.amount))) + ') — nothing is left for ' + ((get('acc', v.acc) || {}).name || 'the first account') + '. Lower an amount, or remove a line with ×.';
    const all = [{ acc: v.acc, a: maMain() }].concat(rows); if (new Set(all.map(x => x.acc)).size !== all.length) return 'The same account is chosen twice';
    return all; };
  // the parts of a payment (each with its amount), given to the accounts in order: a part that one account cannot cover
  // is cut in two. A new loan is one record, so it is given whole to an account that can cover it.
  const spread = (parts, accs) => { const left = accs.map(x => ({ acc: x.acc, a: x.a })), out = [], whole = q => q.type === 'loan_given' || q.type === 'loan_received', at = new Map();
    for (const q of parts) if (whole(q)) { const a0 = left.find(x => x.a >= q.amount - 0.004); if (!a0) return { error: 'A new loan comes from one account: none of the accounts here has ' + money(q.amount) + ' of this payment. Change the account amounts.' }; a0.a = r2(a0.a - q.amount); at.set(q, a0.acc); }
    for (const q of parts) { if (whole(q)) { out.push(Object.assign({}, q, { acc: at.get(q) })); continue; } let need = q.amount; for (const x of left) { if (need <= 0.004) break; if (x.a <= 0.004) continue; const m = Math.min(x.a, need); x.a = r2(x.a - m); need = r2(need - m); out.push(Object.assign({}, q, { acc: x.acc, amount: m })); } }
    return { parts: out }; };
  const fromCur = () => (v.from ? accCur(B, v.from) : 'BDT'), toCur = () => (v.to ? accCur(B, v.to) : 'BDT');
  const sym = c => symOf(B, c).trim();
  const recvCalc = () => { const a = num(v.amount), r = num(v.rate), fc = fromCur(), tc = toCur(); if (fc === tc) return a; if (!(r > 0)) return 0; return r2(fc === 'BDT' ? a / r : tc === 'BDT' ? a * r : a * r / (rateOf(B, tc) || 1)); };
  // a fee can be typed as an amount or as a percent of the money that moves (for a credit purchase: of the part paid now)
  const feeBase = () => { if (isBaki()) return num(v.paid); const a = Math.abs(num(v.amount)); if (!a && t() === 'deposit_withdrawal' && v.link) { const D = getD(), d = D.dep[v.link] || D.fdr[v.link]; return d ? d.principal : 0; } return a; };
  const feeAmt = () => (!v.feeOn || !A.feeAllowed(t()) ? 0 : v.feeType === 'pct' ? r2(feeBase() * num(v.fee) / 100) : num(v.fee));
  const feeSym = () => sym(isTr() ? fromCur() : bdtOnly() ? 'BDT' : v.cur);
  const typeOf = () => (edit ? (edit.type === 'credit_purchase' ? 'expense' : edit.type) : '');
  // ALLOCATE — one payment, several things. A Make Payment (or Receive Payment) with someone who has open dues or an open
  // loan has a tick box "Allocate". Not ticked, it is a plain payment: taken off the dues, a loan untouched. Ticked, the
  // user says where the money goes: so much to the dues, so much to each loan (a Loan Repayment — a loan is lowered only
  // here, by the user's own choice), and the rest for new work or a service (an Expense; for a payment received: an
  // Income). Each part is saved as an entry of its own (A.saveParts).
  // EXTRA MONEY IS ALWAYS ALLOCATED: when the amount is more than the dues open on the date of the payment — also when
  // nothing is owed at all — the box ticks itself and stays ticked, and the user chooses where the extra ("the rest")
  // goes. So no money is left as a payment for nothing.
  // The dues are offered by project (ledger.duesByProject): a due booked for a project is cleared by a payment for that
  // project, so each dues line is saved for its own project. The Project box of the form is for the new work (the rest).
  const AL = ['al_l0', 'al_l1', 'al_l2', 'al_l3'], AD = ['al_d0', 'al_d1', 'al_d2', 'al_d3'], paying = () => t() === 'make_payment';
  const alSt = () => (!edit && v.person && (paying() || t() === 'receive_payment') ? standing(B, getD(), v.person) : null);
  // the dues a payment of this date can clear: those booked on or before it (a payment never clears a due booked later)
  let alMemo = null;
  const alBy = () => { const D = getD(), key = v.person + '|' + t() + '|' + v.date; if (!alMemo || alMemo.D !== D || alMemo.key !== key) { const by = alSt() ? duesByProject(B, D, v.person, isDate(v.date) ? v.date : '') : { pay: {}, rec: {}, payTotal: 0, recTotal: 0 };
      const m = by[paying() ? 'pay' : 'rec'], tot = paying() ? by.payTotal : by.recTotal;
      const rows = Object.keys(m).filter(k => m[k] > 0.004).map(k => ({ k, open: Math.min(m[k], tot), name: k ? (get('prj', k) || {}).name || 'project' : '' })).sort((a, b) => (a.k ? 1 : 0) - (b.k ? 1 : 0) || a.name.localeCompare(b.name));
      // more projects than there are lines: only what the lines hold can be given to the dues here
      alMemo = { D, key, rows: rows.slice(0, AD.length), tot: r2(rows.slice(0, AD.length).reduce((a, x) => a + x.open, 0)), later: alSt() ? r2((paying() ? alSt().payDue : alSt().recvDue) - tot) : 0 }; }
    return alMemo; };
  const alDue = () => alBy().tot, alDues = () => alBy().rows;
  const alLoans = () => { const s = alSt(); return s ? s.loans.filter(l => l.type === (paying() ? 'received' : 'given')).slice(0, AL.length) : []; };
  const alExtra = () => (alSt() && v.cur === 'BDT' ? r2(Math.abs(num(v.amount)) - alDue()) : 0), mustAlloc = () => alExtra() > 0.004;
  const canAlloc = () => !!alSt() && v.cur === 'BDT' && (alDue() > 0 || alLoans().length > 0 || mustAlloc()), alOn = () => canAlloc() && (!!v.alloc || mustAlloc());
  let alAuto = false;                           // the box was ticked by the form (an extra), not by the user
  const alDueSum = () => r2(alDues().reduce((a, x, i) => a + num(v[AD[i]]), 0));
  const alUsed = () => r2(alDueSum() + alLoans().reduce((a, l, i) => a + num(v[AL[i]]), 0)), alRest = () => r2(num(v.amount) - alUsed());
  let alTouched = false;
  // THE REST — what is left after the dues and the loans — goes where the user says: a new expense (with a category of its
  // own), an advance, or a new loan to that person. (For a payment received: a new income, a payment on account, a loan from them.)
  const whoName = () => (get('ppl', v.person) || {}).name || '';
  const restOpts = () => (paying() ? [['exp', 'Expense — new work or service'], ['adv', 'Advance payment'], ['loan', 'A loan to ' + whoName()]] : [['exp', 'Income — new sale or work'], ['adv', 'Payment on account (advance)'], ['loan', 'A loan from ' + whoName()]]);
  const restCatType = () => (out() ? 'expense' : 'income'), restHasCat = () => alOn() && kindCat(v.al_kind);
  // SEVERAL PURPOSES — one amount, several things. "+" adds a line (amount + what it is for), "×" removes it.
  //   · In an allocated payment (above) the lines divide THE REST: its first purpose takes what the lines leave.
  //   · In every other entry that moves money in the main currency (SPLIT) the lines divide THE AMOUNT: the entry itself
  //     takes what the lines leave. ৳2,000 paid to someone — an Expense of ৳1,000 and a line "A loan to him" of ৳1,000.
  // A line can be of another type than the entry: an expense, a gift, a bill, an advance, a new loan, a loan repayment,
  // a payment of dues, an investment (money out) — an income, a new loan taken, a repayment received, a payment of dues
  // received, an investment's profit or capital (money in). Each line is saved as an entry of its own type, tied to the
  // others (A.saveParts), so every figure follows the usual rules.
  const RL = [1, 2, 3, 4, 5], SPLIT_OUT = ['expense', 'gift', 'pay_bill', 'advance_payment', 'loan_given', 'loan_repay_paid', 'new_investment', 'new_deposit', 'new_fdr'], SPLIT_IN = ['income', 'loan_received', 'loan_repay_received', 'profit_received', 'capital_withdrawal', 'deposit_withdrawal', 'fdr_interest'];
  const canSplit = () => !edit && v.cur === 'BDT' && !isBaki() && (SPLIT_OUT.indexOf(t()) >= 0 || SPLIT_IN.indexOf(t()) >= 0), spOn = () => canSplit() && v.rn > 0;
  const out = () => paying() || SPLIT_OUT.indexOf(t()) >= 0;            // the money goes out (else: it comes in)
  const restOn = i => (alOn() || canSplit()) && i <= v.rn, restSum = () => r2(RL.slice(0, v.rn).reduce((a, i) => a + num(v['ra' + i]), 0)), restMain = () => r2(alRest() - (alOn() ? restSum() : 0));
  const spMain = () => r2(Math.abs(num(v.amount)) - restSum());          // what is left for the entry itself
  const restKinds = () => [v.al_kind].concat(RL.slice(0, v.rn).map(i => v['rk' + i])), restAllLoan = () => alOn() && restKinds().every(k => k === 'loan');
  const lineNeedsPerson = () => (alOn() || canSplit()) && RL.slice(0, v.rn).some(i => v['rk' + i] === 'loan' || v['rk' + i] === 'due');
  // the dues a line "payment of dues" can clear: those open with the person on the date of the entry
  const dueOpen = () => { if (!v.person || !getD().ppl[v.person]) return 0; const by = duesByProject(B, getD(), v.person, isDate(v.date) ? v.date : ''); return r2(out() ? by.payTotal : by.recTotal); };
  const INVK = ['inv', 'profit', 'capout'], someLoan = () => linkOpts(out() ? 'loan_repay_paid' : 'loan_repay_received', null).length > 1;
  // what a line can be. Allocated: the three of "The rest goes to" first (the dues and the loans have their own lines there).
  const lineOpts = () => { const who = whoName() || 'the person', al = alOn(), per = al || hasPerson();
    return out() ? (al ? restOpts() : [['exp', 'Expense'], ['adv', 'Advance payment']].concat(per ? [['loan', 'A loan to ' + who]] : []))
        .concat([['gift', 'Gift & Donation'], ['bill', 'Pay Bill']], !al && per && dueOpen() > 0.004 ? [['due', 'Dues I owe ' + who]] : [], !al && someLoan() ? [['repay', 'Repayment of a loan I took']] : [], [['inv', 'New investment']])
      : (al ? restOpts() : [['exp', 'Income']].concat(per ? [['loan', 'A loan from ' + who]] : []))
        .concat(!al && per && dueOpen() > 0.004 ? [['due', 'Dues ' + who + ' owes me']] : [], !al && someLoan() ? [['repay', 'Repayment of a loan I gave']] : [], [['profit', 'Profit of an investment'], ['capout', 'Capital back from an investment']]); };
  const kindCat = k => k === 'exp' || k === 'gift' || k === 'bill' || (k === 'adv' && out());
  // filled in at first: the dues (those of the project chosen in the Project box before the others); a loan only when the user types it
  const alFill = F => { let left = Math.min(Math.abs(num(v.amount)), alDue()); const rows = alDues(), order = rows.map((x, i) => i).sort((a, b) => (rows[b].k && rows[b].k === v.prj ? 1 : 0) - (rows[a].k && rows[a].k === v.prj ? 1 : 0)), val = {};
    const set = F ? F.set : (k, x) => { v[k] = x; };
    order.forEach(i => { const m = Math.min(rows[i].open, left); val[i] = m; left = r2(left - m); });
    AD.forEach((k, i) => set(k, val[i] || '')); AL.forEach(k => set(k, '')); alTouched = false; };
  // an extra ticks the box, and it stays ticked while there is one; the tick the form made goes away with the extra
  const alSync = F => { const set = F ? F.set : (k, x) => { v[k] = x; };
    if (mustAlloc()) { if (!v.alloc) { alAuto = true; set('alloc', true); if (!v.al_cat && paying()) { v.al_cat = v.cat; v.al_sub = v.sub; } alFill(F); } }
    else if (alAuto && v.alloc) { alAuto = false; set('alloc', false); } };
  alSync(null); v.al_new = alOn() ? alRest() : '';
  let lastAcc = v.acc;
  form({
    title: edit ? 'Edit Entry' : 'Add Entry', submit: edit ? 'Save Edit' : 'Save', values: v, focus: edit ? 'reason' : 'amount',
    acts: Object.assign({
      // the Type box: the same ten choices as the + button. (A new entry can still become a Shopping List item: the form is closed.)
      pickKind: (vv, F) => kindSheet({ title: 'Type of entry', sub: edit ? 'Change what this entry is' : 'What do you want to record?', cur: kindOf(t()).id, shop: !edit,
        onPick: g => { if (g.id === 'shop') { F.close(); goShop(); } else if (g.id !== kindOf(t()).id) F.change('type', g.types[0][0]); } }),
      // ± beside the amount of an adjustment / opening balance: a phone keypad does not always have a minus
      flip: (vv, F) => { const a = num(v.amount), el = F.L.el.querySelector('[data-k="amount"]'); if (!a) { toast('Type the amount first — then ± makes it minus.', true); if (el) el.focus(); return; } F.set('amount', -a); if (el) el.value = v.amount; },
      setoff: (vv, F) => setoffForm(v.person, () => { if (alOn()) alFill(F); v.al_new = alOn() ? alRest() : ''; F.refresh(); }),
      // "+" adds a line, "×" removes that line (the lines after it move up)
      addAcc: (vv, F) => { if (!canMulti() || v.ma_n >= MA.length) return; v.ma_n++; const acc = v.acc; if (acc && accCur(B, acc) !== 'BDT') F.set('acc', ''); F.refresh(); },
      seeRest: (vv, F) => { const el = F.L.el.querySelector('[data-k="ra1"]'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } },
      addRest: (vv, F) => { if (!(alOn() || canSplit()) || v.rn >= RL.length) return; v.rn++; F.set('rk' + v.rn, alOn() && v.al_kind !== 'loan' ? 'loan' : 'exp'); onSync(F); F.refresh(); const el = F.L.el.querySelector('[data-k="ra' + v.rn + '"]'); if (el) el.focus(); } },
      MA.reduce((o, i) => { o['delAcc' + i] = (vv, F) => { for (let j = i; j < MA.length; j++) { F.set('ma_a' + j, v['ma_a' + (j + 1)] || ''); F.set('ma_m' + j, v['ma_m' + (j + 1)] || ''); } F.set('ma_a' + MA.length, ''); F.set('ma_m' + MA.length, ''); v.ma_n = Math.max(0, v.ma_n - 1); F.refresh(); }; return o; }, {}),
      RL.reduce((o, i) => { o['delRest' + i] = (vv, F) => { const K = ['ra', 'rk', 'rg', 'rc', 'rs', 'rl', 'rx', 'ri'], zero = k => (k === 'rk' ? 'exp' : k === 'rg' ? 'sadaqah' : ''); for (let j = i; j < RL.length; j++) K.forEach(k => F.set(k + j, v[k + (j + 1)] || zero(k))); K.forEach(k => F.set(k + RL.length, zero(k))); v.rn = Math.max(0, v.rn - 1); onSync(F); F.refresh(); }; return o; }, {})),
    fields: [].concat([
      { k: 'reason', label: 'Reason for this edit', req: () => !!edit, show: () => !!edit, ph: 'e.g. wrong amount' },
      // TYPE — a button that opens the ten choices (kindSheet). A choice with several types shows them as pills under it.
      { k: 'kind', type: 'html', half: true, html: () => { const g = kindOf(t()); return '<span class="fl">Type</span><button type="button" class="in tyb" data-fa="pickKind" data-type="' + h(t()) + '" style="--c:' + g.c + '" aria-haspopup="dialog" aria-label="Type: ' + h(g.name) + ' — change"><i>' + ic(g.ic, 17, 2.1) + '</i><span>' + h(g.name) + '</span></button>'; },
        hint: () => (edit && t() !== typeOf() ? 'Was: ' + h(typeLabel(edit.type)) + ' — it will be saved as this type.' : '') },
      { k: 'date', label: 'Date', type: 'date', half: true, req: true },
      { k: 'type', type: 'seg', cls: 'tys', opts: () => kindOf(t()).types, show: () => kindOf(t()).types.length > 1 },
      // the kind of the type, where it has kinds: an expense is paid now or bought on credit; a gift is a Sadaqah, a Gift, a Donation, a Zakat …
      // INTEREST: "Transfer to Payable" — for someone who will not use interest. Ticked, the money still comes into the account,
      // but as a payable (Interest to give away), not as income. A Gift & Donation paid from it clears the payable.
      { k: 'hold', type: 'check', text: 'Transfer to Payable — I will not use this money', show: () => t() === 'fdr_interest',
        hint: () => (v.hold ? 'Not counted as income. It is kept as a payable, <b>Interest to give away</b>, until you give it away: add a Gift &amp; Donation and tick “Paid from the interest kept as payable”.' : '') },
      { k: 'ek', type: 'seg', opts: [['paid', 'Paid now'], ['credit', 'On credit (বাকি)']], show: () => t() === 'expense', hint: () => (isBaki() ? 'All or part is still owed. Type below what was paid now.' : '') },
      { k: 'gk', type: 'seg', cls: 'tys', opts: () => GIFT_KINDS.concat(edit && edit.gk === 'other' ? GIFT_OLD : []), show: () => t() === 'gift', hint: () => (v.rel ? '' : v.gk === 'zakat' || v.gk === 'donation' ? 'An expense. The tax report also offers it for the rebate (Zakat fund / donations).' : 'An expense. The tax report lists it with the year’s special expenses.') },
      // shown while interest is kept as a payable: this gift gives it away
      { k: 'rel', type: 'check', text: () => 'Paid from the interest kept as payable (' + money(intOpen()) + ')', show: () => t() === 'gift' && (intOpen() > 0.004 || v.rel),
        hint: () => (v.rel ? 'Not an expense: it clears that much of the payable “Interest to give away”. At most ' + money(intOpen()) + '.' : '') },
      { k: 'from', label: 'From account', type: 'pick', req: isTr, show: isTr, opts: () => accOpts(), add: { label: '+ Add account', fn: (x, vv, done) => accountForm(done) } },
      { k: 'to', label: 'To account', type: 'pick', req: isTr, show: isTr, opts: () => accOpts(a => a.id !== v.from), add: { label: '+ Add account', fn: (x, vv, done) => accountForm(done) } },
      // the currency the amount is typed in: a dropdown at the right of the amount box (only when the book has another currency and the entry may use one)
      { k: 'amount', type: 'num', cls: 'big', ph: '0', btn: { fa: 'flip', text: '±', label: 'Plus ↔ minus', show: signedT },
        side: { k: 'cur', label: 'Currency', opts: () => [['BDT', MAIN.sym.trim() + ' ' + MAIN.code]].concat(currencies(B).map(c => [c.code, c.symbol + ' ' + c.code])), show: () => !bdtOnly() && currencies(B).length > 0 }, half: () => isBaki() || (isTr() && fromCur() !== toCur()),      // with its currency beside it the amount keeps the whole row; the rate goes under it
        label: () => (isTr() ? 'Amount sent (' + sym(fromCur()) + ')' : t() === 'new_deposit' || t() === 'new_fdr' ? 'Principal (' + MAIN.sym.trim() + ')' : 'Amount (' + sym(bdtOnly() ? 'BDT' : v.cur) + ')'),
        hint: () => (signedT() ? 'A minus amount lowers the balance — type it, or tap <b>±</b>. The balance may go below zero.' : t() === 'deposit_withdrawal' ? 'Total received (principal + profit). Leave 0 to use the principal.' : noAcct() ? 'Records a due only — no account balance changes.' : ''),
        req: () => t() !== 'deposit_withdrawal' },
      { k: 'rate', type: 'num', half: true, label: () => '1 ' + (isTr() ? (fromCur() !== 'BDT' ? fromCur() : toCur()) : v.cur) + ' = ' + MAIN.sym.trim(), show: () => (isTr() ? fromCur() !== toCur() : !bdtOnly() && v.cur !== 'BDT'),
        req: true, hint: () => (isTr() ? (num(v.amount) && num(v.rate) ? 'Arrives: <b>' + units(recvCalc(), sym(toCur())) + '</b>' : '') : num(v.amount) && num(v.rate) ? '= <b>' + money(num(v.amount) * num(v.rate)) + '</b>' : '') },
      { k: 'paid', type: 'num', half: true, label: 'Paid now (' + MAIN.sym.trim() + ')', show: isBaki, ph: '0', hint: () => 'Still owed (বাকি): <b>' + money(Math.max(0, num(v.amount) - num(v.paid))) + '</b>' },
      { k: 'feeOn', type: 'check', half: true, col: 1, text: 'Service fee', show: () => A.feeAllowed(t()) },
      // SPLIT, beside it: a small pill under the amount it divides. With lines it says how many parts there are, and a tap goes to them.
      { k: 'splitq', type: 'html', half: true, col: 2, show: () => canSplit() && !alOn(), html: () => (!v.rn ? '<button type="button" class="splitp" data-fa="addRest" title="A part of this amount is for something else: add a line for it"><i aria-hidden="true"></i><span>Split amount</span></button>'
        : '<button type="button" class="splitp on" data-fa="seeRest" title="Go to the lines"><i aria-hidden="true"></i><span>Split · ' + (v.rn + 1) + ' parts</span></button>') },
      { k: 'feeType', type: 'seg', grp: 'fee', label: 'Fee as', opts: [['amt', 'Amount'], ['pct', 'Percent %']], show: () => v.feeOn && A.feeAllowed(t()) },
      { k: 'fee', type: 'num', half: true, grp: 'fee', label: () => (v.feeType === 'pct' ? 'Fee (%)' : 'Fee (' + feeSym() + ')'), show: () => v.feeOn && A.feeAllowed(t()),
        hint: () => { const f = feeAmt(); if (!f) return v.feeType === 'pct' && num(v.fee) && !feeBase() ? 'Enter the amount first' : ''; const pre = v.feeType === 'pct' ? 'Fee = <b>' + units(f, feeSym()) + '</b>' : ''; if (isTr()) return pre;
          const r = !bdtOnly() && v.cur !== 'BDT' ? num(v.rate) : 1, a = (isBaki() ? num(v.paid) : num(v.amount)) * r, isIn = ['income', 'receive_payment', 'profit_received', 'capital_withdrawal'].indexOf(t()) >= 0; return (pre ? pre + ' · ' : '') + (isIn ? 'Net received: ' : 'Total out: ') + '<b>' + money(isIn ? a - f * r : a + f * r) + '</b>'; } },
      { k: 'feeCat', type: 'pick', half: true, grp: 'fee', label: 'Fee category', show: () => v.feeOn && A.feeAllowed(t()), opts: () => catOpts('expense'), add: catAdd('expense') },
      { k: 'link', type: 'select', label: () => (t() === 'deposit_withdrawal' ? 'Deposit / FDR' : t() === 'fdr_interest' ? 'Interest of' : t() === 'loan_repay_received' ? 'Loan you gave' : 'Loan you took'), show: () => LINKED.indexOf(t()) >= 0, req: () => t() !== 'fdr_interest', opts: () => linkOpts(t(), edit) },
      { k: 'acc', type: 'pick', show: () => !isTr() && !noAcct(), opts: () => accOpts(isSp() || maOn() ? a => (a.cur || 'BDT') === 'BDT' : null), add: { label: '+ Add account', fn: (x, vv, done) => accountForm(done) },
        btn: { fa: 'addAcc', text: '+', label: 'Add another account', show: () => canMulti() && v.ma_n < MA.length },
        hint: () => (maOn() ? (maMain() > 0.004 ? '<b>' + money(maMain()) + '</b> ' + (moneyIn() ? 'into' : 'from') + ' this account — what is left of the amount.' : num(v.amount) ? '<span class="neg">The added accounts take the whole amount — nothing is left for this one.</span>' : 'Enter the amount first.') : ''),
        label: () => (isBaki() ? 'Paid from account (only if “Paid now” is more than 0)' : t() === 'new_investment' ? 'Account (leave empty if no cash moved)' : t() === 'deposit_withdrawal' ? 'Receive into account' : t() === 'fdr_interest' ? 'Interest credited to' : 'Account'),
        req: () => !isBaki() && t() !== 'new_investment' && t() !== 'new_deposit' && t() !== 'new_fdr' && t() !== 'loan_given' && t() !== 'loan_received' },
    ].concat([].concat.apply([], MA.map(i => [
      { k: 'ma_a' + i, type: 'pick', half: true, col: 1, grp: 'ma', label: 'Another account', show: () => maOn() && i <= v.ma_n, add: { label: '+ Add account', fn: (x, vv, done) => accountForm(done) },
        opts: () => accOpts(a => (a.cur || 'BDT') === 'BDT' && a.id !== v.acc && !MA.some(o => o !== i && o <= v.ma_n && v['ma_a' + o] === a.id)) },
      { k: 'ma_m' + i, type: 'num', half: true, col: 2, grp: 'ma', ph: '0', label: 'Amount (' + MAIN.sym.trim() + ')', show: () => maOn() && i <= v.ma_n, btn: { fa: 'delAcc' + i, text: '×', label: 'Remove this account' } }])), [
      { k: 'name', label: () => (t().indexOf('loan') === 0 ? 'Loan name' : 'Name'), show: () => ['new_deposit', 'new_fdr', 'loan_given', 'loan_received'].indexOf(t()) >= 0, req: true, ph: 'e.g. DPS — City Bank' },
      { k: 'bank', label: 'Bank', half: true, show: () => t() === 'new_deposit' || t() === 'new_fdr' },
      { k: 'srate', label: 'Rate % a year', type: 'num', half: true, show: () => ['new_deposit', 'new_fdr', 'loan_given', 'loan_received'].indexOf(t()) >= 0 },
      { k: 'maturity', label: 'Maturity date', type: 'date', half: true, show: () => t() === 'new_deposit' || t() === 'new_fdr' },
      { k: 'due', label: 'Due date', type: 'date', half: true, show: () => t() === 'loan_given' || t() === 'loan_received' },
      { k: 'cat', label: () => (alOn() ? 'Category of the dues payment' : 'Category'), type: 'pick', half: true, show: () => hasCat() && !(alOn() && !(alDue() > 0)), opts: () => catOpts(catType()), add: catAdd(catType) },
      { k: 'sub', label: 'Sub-Category', type: 'pick', half: true, none: '— None —', show: () => hasCat() && !(alOn() && !(alDue() > 0)), opts: () => subOpts(catType(), v.cat),
        add: { label: '+ Add Sub-Category', fn: (x, vv, done) => quickCat(catType(), v.cat || null, x, done) } },
      { k: 'inv', label: 'Investment', type: 'pick', show: shIn, req: shIn, opts: invOpts, add: { label: '+ Add investment', fn: (x, vv, done) => investmentForm(x, done) },
        hint: () => { if (t() !== 'capital_withdrawal' || !v.inv || !getD().inv[v.inv]) return ''; const r = !bdtOnly() && v.cur !== 'BDT' ? num(v.rate) : 1, a = r2(Math.abs(num(v.amount)) * r), cap = r2(getD().inv[v.inv].cap + (edit && edit.type === 'capital_withdrawal' && edit.inv === v.inv ? Math.abs(num(edit.amt)) - (getD().invGain[edit.id] || 0) : 0));
          return 'Capital still in it: <b>' + money(cap) + '</b>.' + (a > cap + 0.004 ? ' The ' + money(a - cap) + ' beyond it is not capital — it will be counted as <b>profit</b> (income).' : ''); } },
      { k: 'onPerson', type: 'check', half: true, col: 1, text: () => (shIn() ? 'Partner / person' : 'Person / organization'), show: hasPerson, dis: personReq },
      { k: 'onPrj', type: 'check', half: true, col: 2, text: 'Project', show: () => hasPrj() && !restAllLoan() && !(t() === 'gift' && v.rel) },
      { k: 'person', type: 'pick', half: true, col: 1, grp: 'pp', none: '— None —', show: personOn, opts: personOpts, add: { label: '+ Add person', fn: (x, vv, done) => personForm(x, done) },
        label: () => (shIn() ? 'Partner / Person' : 'Person / Organization'), req: personReq },
      { k: 'prj', label: () => (alOn() ? 'Project of the rest' : 'Project'), type: 'pick', half: true, col: 2, grp: 'pp', none: '— None —', show: () => prjOn() && !restAllLoan(), opts: prjOpts, add: { label: '+ Add project', fn: (x, vv, done) => projectForm(x, done) },
        hint: () => (alOn() ? 'For “the rest” only. Each dues line is saved for its own project.' : '') },
      { k: 'pinfo', type: 'html', show: () => !!v.person && personOn(), html: () => { const s = alSt(); return standingHtml(v.person) + (s && s.recv > 0 && s.pay > 0 ? '<button type="button" class="btn s w" style="margin:-4px 0 10px;height:auto;min-height:34px;white-space:normal;padding:6px 10px" data-fa="setoff">Set off — reduce what ' + h(whoName()) + ' owes you by what you owe (no cash)</button>' : ''); } },
      { k: 'alloc', type: 'check', text: 'Allocate — choose what this payment is for', show: canAlloc,
        hint: () => (mustAlloc() ? '<b>' + money(alExtra()) + '</b> of this ' + (alDue() > 0 ? 'is more than the dues' + (alBy().later > 0.004 ? ' open on this date' : '') + ' (' + money(alDue()) + ')' : 'is not for a due' + (alBy().later > 0.004 ? ' open on this date' : ' — nothing is owed')) + '. Choose below where it goes: extra money is always allocated.'
          : alOn() ? 'Type how much goes where. What is left is “the rest” — choose below where it goes.'
            : 'Not ticked: it is taken off the dues (' + money(alDue()) + ').' + (alLoans().length ? ' A loan is not repaid.' : '')) +
          (alBy().later > 0.004 ? '<br><span class="mut">' + money(alBy().later) + ' more is owed, booked after this date — a payment cannot clear a due that is booked later. Change the date to pay it.</span>' : '') }]
      .concat(AD.map((k, i) => ({ k, type: 'num', ph: '0', show: () => alOn() && !!alDues()[i],
        label: () => { const x = alDues()[i]; if (!x) return ''; const many = alDues().length > 1 || !!x.k; return (paying() ? 'To the dues I owe' : 'To the dues owed to me') + (many ? ' · ' + (x.k ? x.name + ' (project)' : 'no project') : '') + ' — ' + money(x.open) + ' open'; } })))
      .concat(AL.map((k, i) => ({ k, type: 'num', ph: '0', label: () => { const l = alLoans()[i]; return l ? 'Loan repayment — ' + l.name + ' — ' + money(l.left) + ' left' : ''; }, show: () => alOn() && !!alLoans()[i] })), [
      { k: 'al_new', type: 'num', ro: true, label: 'The rest of the money', show: alOn,
        hint: () => (alRest() < 0 ? '<span class="neg">' + money(-alRest()) + ' more is allocated than the amount.</span>' : !num(v.amount) ? 'Enter the amount first.' : '') },
      { k: 'al_kind', type: 'select', label: 'The rest goes to', show: alOn, opts: restOpts, btn: { fa: 'addRest', text: '+', label: 'Divide the rest: add another purpose', show: () => alOn() && v.rn < RL.length },
        hint: () => (v.rn > 0 ? (restMain() > 0.004 ? '<b>' + money(restMain()) + '</b> goes here — what is left of the rest.' : restMain() < -0.004 ? '<span class="neg">The lines below take ' + money(-restMain()) + ' more than the rest.</span>' : 'Nothing is left for this one: the lines below take the whole rest.') : '') },
      { k: 'al_cat', label: 'Category of the rest', type: 'pick', half: true, show: restHasCat, opts: () => catOpts(restCatType()), add: catAdd(restCatType) },
      { k: 'al_sub', label: 'Sub-Category', type: 'pick', half: true, none: '— None —', show: restHasCat, opts: () => subOpts(restCatType(), v.al_cat), add: { label: '+ Add Sub-Category', fn: (x, vv, done) => quickCat(restCatType(), v.al_cat || null, x, done) } },
      { k: 'al_lname', label: 'Loan name', show: () => alOn() && v.al_kind === 'loan', ph: 'e.g. Hand loan', hint: () => 'A new loan is opened for this part. Left empty: “Loan ' + (paying() ? 'to ' : 'from ') + h(whoName()) + '”.' },
      // SPLIT: the button that adds the first line, or — with lines — what is left for the entry itself
      { k: 'split', type: 'html', show: () => spOn() && !alOn(), html: () => { const a = Math.abs(num(v.amount)), m = spMain(), name = typeLabel(isBaki() ? 'credit_purchase' : t());
        return !a ? '<div class="note">Enter the amount first: the lines below take their part of it.</div>'
            : m > 0.004 ? '<div class="note g"><b>' + money(m) + '</b> stays as <b>' + h(name) + '</b> — what is left of ' + money(a) + ' after the ' + (v.rn > 1 ? v.rn + ' lines' : 'line') + ' below.</div>'
              : '<div class="note"><span class="neg">The ' + (v.rn > 1 ? 'lines' : 'line') + ' below take' + (v.rn > 1 ? '' : 's') + ' ' + money(restSum()) + (m < -0.004 ? ' — ' + money(-m) + ' more than the amount.' : ' — the whole amount: nothing is left for ' + h(name) + '.') + '</span></div>'; } },
    ].concat([].concat.apply([], RL.map(i => [
      { k: 'ra' + i, type: 'num', half: true, col: 1, grp: 'rest', ph: '0', label: 'Amount (' + MAIN.sym.trim() + ')', show: () => restOn(i) },
      { k: 'rk' + i, type: 'select', half: true, col: 2, grp: 'rest', label: 'goes to', show: () => restOn(i), opts: lineOpts, btn: { fa: 'delRest' + i, text: '×', label: 'Remove this purpose' } },
      { k: 'rg' + i, type: 'select', grp: 'rest', label: 'Kind of gift', show: () => restOn(i) && v['rk' + i] === 'gift', opts: GIFT_KINDS },
      { k: 'rc' + i, label: 'Category', type: 'pick', half: true, col: 1, grp: 'rest', show: () => restOn(i) && kindCat(v['rk' + i]), opts: () => catOpts(restCatType()), add: catAdd(restCatType) },
      { k: 'rs' + i, label: 'Sub-Category', type: 'pick', half: true, col: 2, grp: 'rest', none: '— None —', show: () => restOn(i) && kindCat(v['rk' + i]), opts: () => subOpts(restCatType(), v['rc' + i]), add: { label: '+ Add Sub-Category', fn: (x, vv, done) => quickCat(restCatType(), v['rc' + i] || null, x, done) } },
      { k: 'rl' + i, label: 'Loan name', grp: 'rest', show: () => restOn(i) && v['rk' + i] === 'loan', ph: 'e.g. Hand loan', hint: () => (v.person ? '' : 'Choose the person above: the loan is ' + (out() ? 'given to' : 'taken from') + ' that person.') },
      { k: 'rx' + i, type: 'select', grp: 'rest', label: () => (out() ? 'Loan you took' : 'Loan you gave'), show: () => restOn(i) && v['rk' + i] === 'repay', opts: () => linkOpts(out() ? 'loan_repay_paid' : 'loan_repay_received', null) },
      { k: 'ri' + i, type: 'pick', grp: 'rest', label: 'Investment', show: () => restOn(i) && INVK.indexOf(v['rk' + i]) >= 0, opts: invOpts, add: { label: '+ Add investment', fn: (x, vv, done) => investmentForm(x, done) } },
      { k: 'rd' + i, type: 'html', grp: 'rest', show: () => restOn(i) && v['rk' + i] === 'due', html: () => '<div class="hint" style="margin-top:-6px">' + (v.person ? '<b>' + money(dueOpen()) + '</b> is open as dues with ' + h(whoName()) + ' on this date. This line cannot be more.' : 'Choose the person above.') + '</div>' }])), [
      { k: 'split2', type: 'html', grp: 'rest', show: () => spOn() && !alOn() && v.rn < RL.length, html: () => '<button type="button" class="splitp" data-fa="addRest"><i aria-hidden="true"></i><span>Add another line</span></button>' },
      { k: 'desc', label: 'Description', ph: 'What was it for?', hint: () => (isSp() && !v.desc ? 'Left empty, the name is used.' : '') },
      { k: 'onMore', type: 'check', text: 'Reference / notes' },
      { k: 'ref', label: 'Reference', half: true, col: 1, grp: 'more', show: () => !!v.onMore }, { k: 'note', label: 'Notes', half: true, col: 2, grp: 'more', show: () => !!v.onMore }])))),
    onChange: (vv, F, k) => {
      if (k === 'type') {
        if (t() !== 'expense') { v.credit = false; v.ek = 'paid'; } if (bdtOnly()) v.cur = 'BDT'; v.cat = ''; v.sub = '';
        v.link = edit && LINKED.indexOf(t()) >= 0 && t() === edit.type ? edit.link : '';            // back on its own type: its own loan / deposit again
        if (isTr() && !v.from && v.acc) v.from = v.acc; else if (!isTr() && !v.acc && v.from) v.acc = v.from;    // the account follows to and from a transfer
        if (isSp() && v.acc && accCur(B, v.acc) !== 'BDT') v.acc = '';
        lastAcc = v.acc;
      }
      if (k === 'ek') { v.credit = v.ek === 'credit'; k = 'credit'; }
      if (k === 'credit' && v.credit) v.cur = 'BDT';
      // a tick box taken off empties what was behind it; an entry about a person has the person box open
      if (k === 'onPerson' && !v.onPerson) F.set('person', ''); if (k === 'onPrj' && !v.onPrj) F.set('prj', '');
      if (k === 'type' || k === 'credit' || /^rk\d$/.test(k)) onSync(F);
      for (const i of RL) if (k === 'rs' + i && v['rs' + i]) { const s3 = get('cat', v['rs' + i]); if (s3 && s3.parent !== v['rc' + i]) F.set('rc' + i, s3.parent); }
      if (k === 'acc' && v.acc !== lastAcc) { const c = v.acc ? accCur(B, v.acc) : 'BDT', prev = lastAcc ? accCur(B, lastAcc) : 'BDT'; lastAcc = v.acc; if (!bdtOnly()) { if (c !== 'BDT' && v.cur !== c) { v.cur = c; v.rate = rateOf(B, c) || ''; F.set('rate', v.rate); } else if (c === 'BDT' && prev !== 'BDT' && v.cur !== 'BDT') v.cur = 'BDT'; } }
      if (k === 'cur' && v.cur !== 'BDT' && !num(v.rate)) F.set('rate', rateOf(B, v.cur) || '');
      if ((k === 'from' || k === 'to') && fromCur() !== toCur() && !num(v.rate)) F.set('rate', rateOf(B, fromCur() !== 'BDT' ? fromCur() : toCur()) || '');
      if (k === 'sub' && v.sub) { const s = get('cat', v.sub); if (s && s.parent !== v.cat) F.set('cat', s.parent); }
      if (k === 'link' && v.link && t().indexOf('loan_repay') === 0) { const l = get('loan', v.link); if (l) v.person = l.person; }
      // Allocate: filled in when it is ticked, and again when the amount or the person changes — until the user types a split of their own
      if (AD.indexOf(k) >= 0 || AL.indexOf(k) >= 0) alTouched = true;
      if (k === 'alloc') { if (!v.alloc && mustAlloc()) { v.alloc = true; F.set('alloc', true); toast('Extra money is always allocated — choose where the rest goes.', true); } else alAuto = false; }
      else alSync(F);
      if (k === 'alloc' && v.alloc && !v.al_cat && paying()) { v.al_cat = v.cat; v.al_sub = v.sub; }                      // the rest starts with the category already chosen
      if (k === 'al_sub' && v.al_sub) { const s2 = get('cat', v.al_sub); if (s2 && s2.parent !== v.al_cat) F.set('al_cat', s2.parent); }
      if (alOn() && (k === 'alloc' || k === 'person' || k === 'type' || k === 'cur' || k === 'date' || ((k === 'amount' || k === 'prj') && !alTouched))) alFill(F);
      v.al_new = alOn() ? alRest() : '';
    },
    onSubmit: (vv, F) => {
      if (v.feeOn && A.feeAllowed(t()) && v.feeType === 'pct' && !(num(v.fee) > 0 && num(v.fee) < 100)) return 'Enter the fee percent (more than 0, less than 100)';
      const type = t(), fee = feeAmt(), basic = !isTr() && !isSp();
      // a category named “Project…” needs its project. Allocated: that is asked of the rest (each due keeps its own project)
      const lineCats = () => RL.slice(0, v.rn).filter(i => kindCat(v['rk' + i])).map(i => [v['rc' + i], v['rs' + i]]);
      const pcs = alOn() ? (restHasCat() && restMain() > 0.004 ? [[v.al_cat, v.al_sub]] : []).concat(lineCats()) : [[v.cat, v.sub]].concat(spOn() ? lineCats() : []);
      if (basic) for (const pc of pcs) { const c = get('cat', pc[0]), s = get('cat', pc[1]); if (!noAcct() && list('prj').length && !(prjOn() && v.prj) && /project/i.test(((c && c.name) || '') + ' ' + ((s && s.name) || ''))) { if (!v.onPrj) F.set('onPrj', true); F.refresh(); return 'Select which project this is for'; } }
      // only what this type shows is sent: a box that is hidden for the type (left over from another type) is not saved with it
      const d = { type: isBaki() ? 'credit_purchase' : type, date: v.date, amount: v.amount, cur: bdtOnly() ? 'BDT' : v.cur, rate: v.rate, acc: isTr() || noAcct() ? '' : v.acc, from: v.from, to: v.to,
        gk: type === 'gift' ? v.gk : '', rel: type === 'gift' && !!v.rel, hold: type === 'fdr_interest' && !!v.hold, cat: hasCat() ? v.cat : '', sub: hasCat() ? v.sub : '', person: personOn() ? v.person : '', prj: prjOn() ? v.prj : '', inv: shIn() ? v.inv : '', link: LINKED.indexOf(type) >= 0 ? v.link : '', paid: isBaki() ? v.paid : '',
        name: v.name, bank: v.bank, srate: v.srate, maturity: v.maturity, due: v.due, desc: v.desc, ref: v.onMore ? v.ref : '', note: v.onMore ? v.note : '', fee, feeCat: v.feeCat, reason: v.reason };
      const accs = maOn() ? maList() : null; if (typeof accs === 'string') return accs;
      const done = n => { F.close(); toast(n > 1 ? 'Saved as ' + n + ' entries ✓' : 'Saved ✓'); ads.afterEntry(() => !!document.querySelector('#layers .layer')); };
      // THE LINES ("+"): what was typed on each, the check of it, and the entry a line is saved as
      const lines = () => RL.slice(0, v.rn).map(i => ({ kind: v['rk' + i], a: num(v['ra' + i]), cat: v['rc' + i], sub: v['rs' + i], name: v['rl' + i], gk: v['rg' + i], link: v['rx' + i], inv: v['ri' + i] }));
      const lineError = L => { if (L.some(x => !(x.a > 0))) return 'Type the amount on each added line (or remove the line with ×)';
        if (L.some(x => (x.kind === 'loan' || x.kind === 'due') && !v.person)) return 'Choose: Person / Organization — a line is a loan or a payment of dues';
        if (L.some(x => x.kind === 'repay' && !x.link)) return 'Choose the loan on the repayment line';
        if (L.some(x => INVK.indexOf(x.kind) >= 0 && !x.inv)) return 'Choose the investment on its line';
        const du = r2(L.reduce((a, x) => a + (x.kind === 'due' ? x.a : 0), 0)); if (du > dueOpen() + 0.005) return 'Only ' + money(dueOpen()) + ' is open as dues with ' + whoName() + ' on this date — put the rest on another line';
        return ''; };
      const linePart = x => { const o = out(), a = x.a, base = Object.assign({}, d, { amount: a, fee: 0, link: '', inv: '', gk: '', paid: '', rel: false, hold: false }), who = v.person;
        return x.kind === 'loan' ? { type: o ? 'loan_given' : 'loan_received', name: String(x.name || '').trim() || 'Loan ' + (o ? 'to ' : 'from ') + whoName(), amount: a, person: who, acc: v.acc, date: v.date, ref: d.ref, note: d.note, fee: 0 }
          : x.kind === 'repay' ? { type: o ? 'loan_repay_paid' : 'loan_repay_received', link: x.link, amount: a, acc: v.acc, date: v.date, desc: v.desc, ref: d.ref, note: d.note, fee: 0 }
            : x.kind === 'adv' ? (o ? Object.assign(base, { type: 'advance_payment', cat: x.cat, sub: x.sub }) : Object.assign({}, d, { amount: a, fee: 0 }))
              : x.kind === 'due' ? Object.assign(base, { type: o ? 'make_payment' : 'receive_payment', person: who, cat: '', sub: '', prj: '' })
                : x.kind === 'gift' ? Object.assign(base, { type: 'gift', gk: x.gk, cat: x.cat, sub: x.sub })
                  : x.kind === 'bill' ? Object.assign(base, { type: 'pay_bill', cat: x.cat, sub: x.sub })
                    : INVK.indexOf(x.kind) >= 0 ? Object.assign(base, { type: x.kind === 'inv' ? 'new_investment' : x.kind === 'profit' ? 'profit_received' : 'capital_withdrawal', inv: x.inv, cat: '', sub: '' })
                      : Object.assign(base, { type: o ? 'expense' : 'income', cat: x.cat, sub: x.sub }); };
      if (alOn()) {                              // one payment, saved as one entry for each part it was allocated to
        const dues = alDues().map((x, i) => ({ x, a: num(v[AD[i]]) })), loans = alLoans().map((l, i) => ({ l, a: num(v[AL[i]]) })), rest = alRest();
        if (dues.some(x => x.a < 0) || loans.some(x => x.a < 0)) return 'An allocated amount cannot be less than 0';
        const dBig = dues.find(x => x.a > x.x.open + 0.005); if (dBig) return 'Only ' + money(dBig.x.open) + ' is open' + (dBig.x.k ? ' for ' + dBig.x.name : dues.length > 1 ? ' with no project' : ' as dues') + ' — put the rest somewhere else';
        if (alDueSum() > alDue() + 0.005) return 'The dues are ' + money(alDue()) + ' in all — put the rest somewhere else';
        const big = loans.find(x => x.a > x.l.left + 0.005); if (big) return big.l.name + ': only ' + money(big.l.left) + ' is left to repay';
        if (rest < -0.005) return 'More is allocated than the amount (' + money(-rest) + ' too much)';
        // the rest: its first purpose takes what the added lines leave
        const more = lines();
        const bad = lineError(more); if (bad) return bad;
        if (restSum() > rest + 0.005) return 'The added lines take ' + money(restSum()) + ' — the rest is only ' + money(Math.max(0, rest));
        const restPart = (kind, a, cat, sub, name) => linePart({ kind, a, cat, sub, name });
        let parts = dues.filter(x => x.a > 0).map(x => Object.assign({}, d, { amount: x.a, prj: x.x.k, fee: 0 }))          // each due is paid for its own project
          .concat(loans.filter(x => x.a > 0).map(x => ({ type: paying() ? 'loan_repay_paid' : 'loan_repay_received', link: x.l.id, amount: x.a, acc: v.acc, date: v.date, desc: v.desc, ref: d.ref, note: d.note, fee: 0 })),
            restMain() > 0.004 ? [restPart(v.al_kind, restMain(), v.al_cat, v.al_sub, v.al_lname)] : [], more.map(linePart));
        if (!parts.length) return 'Enter amount';
        if (accs) { const sp = spread(parts, accs); if (sp.error) return sp.error; parts = sp.parts; }       // several accounts: the parts are paid from them in order
        parts[0].fee = fee; parts[0].feeCat = v.feeCat;      // the service fee of the whole payment goes with its first part
        const rs = A.saveParts(parts); if (fail(rs)) return rs.error;
        done(parts.length); return;
      }
      // SPLIT: the entry takes what its lines leave; every line is an entry of its own type. All are checked, then saved together.
      if (spOn()) {
        const L = lines(), bad = lineError(L); if (bad) return bad;
        if (!(spMain() > 0.004)) return 'The lines take ' + money(restSum()) + ' of ' + money(Math.abs(num(v.amount))) + ' — nothing is left for ' + typeLabel(type) + '. Lower a line, remove one with ×, or change the type of the entry.';
        let parts = [Object.assign({}, d, { amount: spMain(), fee: 0 })].concat(L.map(linePart));
        if (accs) { const sp = spread(parts, accs); if (sp.error) return sp.error; parts = sp.parts; }
        parts[0].fee = fee; parts[0].feeCat = v.feeCat;
        const rs = A.saveParts(parts); if (fail(rs)) return rs.error;
        done(parts.length); return;
      }
      // several accounts, nothing allocated: the same entry once for each account, with that account's share
      if (accs) { const parts = accs.map((x, n) => Object.assign({}, d, { acc: x.acc, amount: x.a, fee: n ? 0 : fee })); const rs = A.saveParts(parts); if (fail(rs)) return rs.error; done(parts.length); return; }
      // a transfer between two currencies that is edited without touching the money keeps exactly what arrived
      if (edit && edit.type === 'transfer' && isTr() && v.from === edit.acc && v.to === edit.to && num(v.rate) === num(edit.rate) && num(v.amount) === (edit.fx && edit.fx.a ? edit.fx.a : Math.abs(num(edit.amt)))) d.recv = edit.recv;
      const r = edit ? A.editEntry(edit.id, d) : A.saveEntry(d);
      if (fail(r)) return r.error;
      F.close(); toast(edit ? 'Edit saved ✓' : 'Saved ✓');
      if (!edit) ads.afterEntry(() => !!document.querySelector('#layers .layer'));
    }
  });
}
// THE + BUTTON (the round + of a phone, “Add Entry” at the top of a PC): the ten choices, then the form on that choice
acts.plus = () => kindSheet({ title: 'Add Entry', sub: 'What do you want to record?', shop: true, onPick: g => (g.id === 'shop' ? goShop() : openEntry({ type: g.types[0][0] })) });
acts.addEntry = el => openEntry({ type: el.dataset.type || 'expense', credit: el.dataset.credit === '1', rel: el.dataset.rel === '1', amount: el.dataset.amount || '', gk: el.dataset.gk || '', person: el.dataset.person || '', link: el.dataset.link || '', acc: el.dataset.acc || '', to: el.dataset.to || '', inv: el.dataset.inv || '' });
acts.editEntry = el => openEntry({ edit: el.dataset.id });
