// Daily Hishab — pages: Dashboard, Entries, Income, Expense, Payments, Accounts (cards, deposits, loans), People.
import { S, get, list, getD } from './store.js';
import * as A from './actions.js';
import { pages, acts, inputs, h, sheet, ask, menu, form, toast, render, kpi, kv, breakdown, periodBar, range, paged, pref, setPref, showPage, view, choose, ic, ico, avatar, greeting, hue, bcard } from './ui.js';
import { balances, periodSummary, incomeRows, expenseRows, projectProfits, accMoves, accCur, symOf, rateOf, typeLabel, isLive, INCOME_TYPES, standing, owed, personStatement, srcLabel, savingGain, giftKind, isHeld, isRelease } from './ledger.js';
import { cardOverview, EMI_MONTHS, installment } from './cards.js';
import { num, r2, money, units, today, niceDate, shortDate, byDateDesc, byDateAsc, lc, MAIN } from './util.js';
import { openEntry, accountForm, personForm, prjOpts, setoffForm, goShop } from './form.js';
import './share.js';                       // the Share button of a person's page (acts.sharePerson)

export const nm = (coll, id) => { const r = S.B[coll][id]; return r && !r.d ? r.name : id ? '(deleted)' : ''; };
// entry type → icon and its colour
// (a payment and a loan never share an icon: a payment is a note with an arrow, a loan is a coin handed over, its repayment a turning arrow)
export const ICON = { income: ['in', 'g'], expense: ['out', 'rd'], credit_purchase: ['later', 'o'], transfer: ['swap', 'bl'], loan_given: ['loan', 'vi'], loan_received: ['loan', 'vi'], loan_repay_received: ['retin', 'vi'], loan_repay_paid: ['retout', 'vi'], add_receivable: ['owed', 'n'], add_payable: ['owe', 'n'],
  receive_payment: ['recv', 'g'], make_payment: ['pay', 'o'], advance_payment: ['adv', 'o'], pay_bill: ['bill', 'o'], new_investment: ['trend', 'bl'], profit_received: ['coins', 'g'], capital_withdrawal: ['trend', 'o'], new_deposit: ['safe', 'bl'], deposit_withdrawal: ['safe', 'g'], new_fdr: ['lock', 'bl'], fdr_interest: ['pct', 'g'],
  adjustment: ['sliders', 'n'], opening_balance: ['flag', 'n'], settlement: ['swap', 'n'], capital_loss: ['trend', 'rd'], gift: ['gift', 'vi'] };
const ACC_ICON = { cash: 'cash', bank: 'bank', mfs: 'phone', wallet: 'globe', cc: 'card' }, ACC_KIND = { cash: 'Cash', bank: 'Bank', mfs: 'Mobile banking', wallet: 'Wallet', cc: 'Credit card' };
// The colour of an account: close to its brand's when the name is a known one (bKash, Nagad, a bank, a wallet…), green for cash,
// otherwise one of a fixed set. Used lightly: a tint behind the name and the colour of the icon.
const BRANDS = [[/bkash|বিকাশ/i, '#E2136E'], [/nagad|নগদ/i, '#EC6A1F'], [/rocket|রকেট/i, '#8C3494'], [/upay|উপায়/i, '#B88A00'], [/dutch|dbbl/i, '#1E7B3C'], [/eastern|\bebl\b/i, '#0B5CAB'], [/city/i, '#D71920'], [/brac/i, '#0A4EA3'], [/islami|ibbl/i, '#0A8A4A'],
  [/standard chartered|\bscb\b/i, '#0473EA'], [/hsbc/i, '#DB0011'], [/\bucb\b/i, '#D6001C'], [/payoneer/i, '#F0540F'], [/paypal/i, '#003087'], [/\bwise\b/i, '#3A8F1F'], [/skrill/i, '#862165'], [/binance/i, '#B88A00'], [/visa/i, '#1A1F71'], [/master/i, '#D9001B'], [/amex|american express/i, '#016FD0']];
export const accColor = a => { const b = BRANDS.find(x => x[0].test(a.name || '')); return b ? b[1] : a.type === 'cash' ? '#059669' : hue(a.name); };
export const accIco = a => '<div class="ico br" style="--c:' + accColor(a) + '">' + ic(ACC_ICON[a.type] || 'bank', 19) + '</div>';
export function amountHtml(t) {
  const B = S.B, a = num(t.amt), ac = t.acc ? accCur(B, t.acc) : 'BDT';
  if (t.type === 'settlement') return '<span class="mut">' + money(t.net) + '</span>';
  if (t.fx && (ac === t.fx.c || t.type !== 'transfer')) return '<span class="' + (a >= 0 ? 'pos' : 'neg') + '">' + units((a < 0 ? -1 : 1) * t.fx.a, symOf(B, t.fx.c).trim()) + '</span><small>' + money(Math.abs(a)) + '</small>';
  return '<span class="' + (t.type === 'transfer' ? 'mut' : a >= 0 ? 'pos' : 'neg') + '">' + money(t.type === 'transfer' ? Math.abs(a) : a) + '</span>';
}
// One entry in a list, in two parts. Left: what it was; under it the category (or the kind of entry) and the account or person;
// and, only when there is something to flag, a third line: reversed, edited, part still owed (বাকি), or its project.
// Right, in its own panel (green for money in, red for money out): the amount and the date.
// shown = the part that is counted on this page, when it is not the whole entry (inc: it is income, shown green)
export function txRow(t, shown, inc) {
  const B = S.B, cat = nm('cat', t.cat), what = (t.type === 'gift' ? giftKind(t) + ' (' + typeLabel('gift') + ')' + (cat ? ' · ' : '') : '') + (cat ? cat + (t.sub ? ' › ' + nm('cat', t.sub) : '') : t.type === 'gift' ? '' : typeLabel(t.type)), byCard = !!(t.acc && B.acc[t.acc] && B.acc[t.acc].type === 'cc');
  const where = t.type === 'transfer' ? h(nm('acc', t.acc) + ' → ' + nm('acc', t.to)) : [t.acc ? (byCard ? ic('card', 12, 2) : '') + h(nm('acc', t.acc)) : '', t.person ? h(nm('ppl', t.person)) : '', t.inv ? h(nm('inv', t.inv)) : ''].filter(Boolean).join(' · ');
  const due = t.type === 'credit_purchase' ? r2(Math.abs(t.amt) - num(t.paid)) : 0, icon = ICON[t.type] || ['book', 'n'];
  const flags = (t.st === 'R' ? '<span class="tag rd">Reversed</span>' : '') + (t.edited ? '<span class="tag bl">Edited</span>' : '') + (t.so ? '<span class="tag">Set-off · no cash</span>' : '') + (isHeld(t) ? '<span class="tag o">Kept as payable</span>' : isRelease(t) ? '<span class="tag">From interest payable</span>' : '') + (due > 0 ? '<span class="tag o">বাকি ' + money(due) + '</span>' : '') + (t.prj ? '<span class="tag">' + ic('folder', 11, 2) + h(nm('prj', t.prj)) + '</span>' : '');
  const date = shortDate(t.date) + (t.date.slice(0, 4) !== today().slice(0, 4) ? ' ' + t.date.slice(0, 4) : '');
  const tone = shown !== undefined ? (inc ? ' t-in' : ' t-out') : t.type === 'transfer' || t.type === 'settlement' ? '' : num(t.amt) >= 0 ? ' t-in' : ' t-out';
  return '<button class="row tx' + tone + (t.st === 'R' ? ' rev' : '') + '" ' + (t.syn ? 'data-a="editInv" data-id="' + h(t.inv) : 'data-a="tx" data-id="' + h(t.id)) + '">' + ico(icon[0], icon[1]) + '<div class="m"><div class="t">' + h(t.desc || typeLabel(t.type)) + '</div><div class="d">' + h(what) + (where ? ' · ' + where : '') + '</div>' + (flags ? '<div class="x">' + flags + '</div>' : '') + '</div>' +
    '<div class="a">' + (shown !== undefined ? (inc ? '<span class="pos">' + money(shown) + '</span>' : '<span class="neg">' + money(-shown) + '</span>') : amountHtml(t)) + '<small class="dt">' + date + '</small></div></button>';
}
const card = (title, body, extra) => '<div class="card"><h3><span>' + title + '</span>' + (extra || '') + '</h3>' + body + '</div>';

// ---------------------------------------------------------------- entry detail
acts.tx = el => {
  const id = el.dataset.id;
  sheet('Entry', '', { render: () => {
    const B = S.B, D = getD(), t = B.tx[id]; if (!t || t.d) return '<div class="empty">This entry no longer exists.</div>';
    const live = isLive(t), fees = list('tx').filter(f => f.link === id && f.kind === 'fee' && isLive(f)), fxv = live && INCOME_TYPES.indexOf(t.type) >= 0 ? D.fxv[id] : null;
    const due = t.type === 'credit_purchase' ? r2(Math.abs(t.amt) - num(t.paid)) : 0, isCard = t.type === 'expense' && t.acc && B.acc[t.acc] && B.acc[t.acc].type === 'cc';
    const onPlan = list('emi').some(p => (p.st || 'Active') !== 'Cancelled' && (p.txns || []).indexOf(id) >= 0);
    let x = '<div class="two"><div class="k"><div class="l">' + h(typeLabel(t.type)) + '</div><div class="v">' + amountHtml(t).replace(/<small>.*<\/small>/, '') + '</div></div><div class="k"><div class="l">Date</div><div class="v" style="font-size:15px">' + niceDate(t.date) + '</div></div></div>';
    if (t.st === 'R') x += '<div class="note r">Reversed' + (t.revAt ? ' on ' + niceDate(t.revAt.slice(0, 10)) : '') + (t.revBy ? ' by ' + h(t.revBy) : '') + '. It is not counted anywhere.</div>';
    x += '<div class="card">' + kv('Description', h(t.desc || '—'));
    if (t.type === 'gift') x += kv('Kind', h(giftKind(t)));
    if (isHeld(t)) x += kv('Counted as', 'A payable — <b>Interest to give away</b>, not income');
    if (isRelease(t)) x += kv('Paid from', 'The interest kept as payable — not an expense');
    if (t.cat) x += kv('Category', h(nm('cat', t.cat) + (t.sub ? ' › ' + nm('cat', t.sub) : '')));
    if (t.type === 'transfer') x += kv('From', h(nm('acc', t.acc))) + kv('To', h(nm('acc', t.to))) + (t.rate ? kv('Rate', MAIN.sym + t.rate) + kv('Arrived', units(t.recv, symOf(B, accCur(B, t.to)).trim())) : '');
    else if (t.acc) x += kv('Account', h(nm('acc', t.acc)));
    else if (t.so) x += kv('Paid by', 'Set-off — no money moved');
    if (t.fx) x += kv('Foreign amount', units(t.fx.a, symOf(B, t.fx.c).trim()) + ' @ ' + MAIN.sym + t.fx.r + ' = ' + money(Math.abs(t.amt)));
    if (t.type === 'credit_purchase') x += kv('Paid now', money(t.paid)) + kv('Still owed (বাকি)', money(due), 'neg');
    // how it was counted: a payment against the dues open on its date; a withdrawal against what was put in
    const mt = live && (t.type === 'make_payment' || t.type === 'receive_payment') ? D.match.E[id] : null;
    if (mt) { const out = t.type === 'make_payment', byP = {}; mt.parts.forEach(q => { byP[q.prj] = r2((byP[q.prj] || 0) + q.a); });
      Object.keys(byP).forEach(k => { x += kv('Cleared dues' + (k ? ' · ' + h(nm('prj', k)) : ''), money(byP[k])); });
      if (mt.extra > 0.004) x += kv(mt.parts.length ? 'Beyond the dues' : 'Not for a due', money(mt.extra) + ' — ' + (t.prj ? (out ? 'a cost' : 'income') + ' of the project' : out ? 'an expense' : 'income'), out ? 'neg' : 'pos'); }
    if (live && t.type === 'deposit_withdrawal' && num(t.principal) > 0) { const g = savingGain(t); x += kv('Principal put in', money(t.principal)); if (Math.abs(g) > 0.004) x += kv(g > 0 ? 'Profit — counted as income' : 'Loss — counted as an expense', money(Math.abs(g)), g > 0 ? 'pos' : 'neg'); }
    if (live && t.type === 'capital_withdrawal' && D.invGain[id]) x += kv('Capital taken back', money(Math.abs(num(t.amt)) - D.invGain[id])) + kv('Beyond the capital — profit (income)', money(D.invGain[id]), 'pos');
    if (t.person) x += kv('Person', '<button class="lnk" data-a="party" data-id="' + h(t.person) + '">' + h(nm('ppl', t.person)) + '</button>');
    if (t.prj) x += kv('Project', h(nm('prj', t.prj))); if (t.inv) x += kv('Investment', h(nm('inv', t.inv)));
    if (t.ref) x += kv('Reference', h(t.ref)); if (t.note) x += kv('Notes', h(t.note));
    fees.forEach(f => { x += kv('Service fee · ' + h(nm('cat', f.cat)), money(Math.abs(f.amt)), 'neg'); });
    if (t.kind === 'fee' && D.parentOf[id]) x += kv('Fee of', '<button class="lnk" data-a="tx" data-id="' + h(t.link) + '">' + h(D.parentOf[id].desc) + '</button>');
    const parts = t.grp ? list('tx').filter(o => o.grp === t.grp && !o.d && o.kind !== 'fee') : [];
    x += kv('Entered by', h((t.by || '—') + (t.at ? ' · ' + niceDate(String(t.at).slice(0, 10)) : ''))) + '</div>';
    // one payment that was allocated to several things: its parts, each an entry of its own
    if (parts.length > 1) x += card(t.so ? 'Set-off of ' + money(parts.reduce((a, o) => a + (isLive(o) ? Math.abs(num(o.amt)) : 0), 0) / 2) + ' — no money moved' : 'One payment of ' + money(parts.reduce((a, o) => a + (isLive(o) ? Math.abs(num(o.amt)) : 0), 0)) + ' — in ' + parts.length + ' parts', '<div class="rows">' + parts.sort(byDateDesc).map(o => '<button class="row" ' + (o.id === id ? 'disabled style="cursor:default;color:inherit"' : 'data-a="tx" data-id="' + h(o.id) + '"') + '><div class="m"><div class="t">' + h(typeLabel(o.type)) + (o.id === id ? ' <span class="tag">this entry</span>' : '') + (o.st === 'R' ? ' <span class="tag rd">Reversed</span>' : '') + '</div><div class="d">' + h([o.desc, nm('acc', o.acc)].filter(Boolean).join(' · ')) + '</div></div><div class="a">' + money(Math.abs(num(o.amt))) + '</div></button>').join('') + '</div>');
    if (fxv) { const sym = symOf(B, fxv.cur).trim(), lbl = { withdrawn: 'withdrawn', fee: 'paid as fee', spent: 'spent', exchanged: 'exchanged' };
      x += card(MAIN.sym.trim() + ' value — actually received', fxv.segs.map(s => kv(units(s.u, sym) + ' ' + lbl[s.kind] + ' on ' + shortDate(s.date) + ' @ ' + MAIN.sym + r2(s.rate), money(s.u * s.rate))).join('') + Object.keys(fxv.open).map(k => kv(units(fxv.open[k], sym) + ' still in ' + h(k) + ' @ standard ' + MAIN.sym.trim() + fxv.std, money(fxv.open[k] * fxv.std))).join('') + kv('Counted as income', money(fxv.value), 'tot') +
        (fxv.openUnits > 0 ? '<div class="hint">Money not yet withdrawn is counted at the standard rate in Settings and updates when you withdraw it.</div>' : '')); }
    if (t.hist && t.hist.length) x += card('Edit history', t.hist.map(e => '<div class="kv"><span>' + h((e.at ? niceDate(String(e.at).slice(0, 10)) + ' · ' : '') + (e.by || '')) + '<br><span class="sm">' + h(e.reason || '') + '</span></span><span>' + (e.prev && e.prev.amt !== undefined ? 'was ' + money(e.prev.amt) : '') + (e.prev && e.prev.type && e.prev.type !== t.type ? '<br><span class="sm mut">' + h(typeLabel(e.prev.type)) + '</span>' : '') + '</span></div>').join(''));
    x += '<div class="menu noprint"><button class="btn" data-a="shareTx" data-id="' + h(id) + '">' + ic('share', 17, 2) + 'Share receipt</button></div>';      // a receipt of this entry, as a picture
    if (live && A.isAdmin()) {
      x += '<div class="menu noprint">';
      // every entry can be edited, and its type changed. A service fee is a part of its entry, so Edit opens that entry;
      // the interest and fee of an EMI plan are made by the plan.
      if (!t.kind) x += '<button class="btn" data-a="editEntry" data-id="' + h(id) + '">✏️ Edit</button>';
      else if (t.kind === 'fee' && D.parentOf[id]) x += '<button class="btn" data-a="editEntry" data-id="' + h(t.link) + '">✏️ Edit (the fee is changed in its entry)</button>';
      if (isCard && !onPlan && !t.kind && accCur(B, t.acc) === 'BDT') x += '<button class="btn" data-a="toEmi" data-id="' + h(id) + '">💳 Convert to EMI (instalments)</button>';
      if (!t.kind) x += '<button class="btn d" data-a="reverse" data-id="' + h(id) + '">' + (t.so && t.grp ? '↩ Reverse this set-off (all its parts)' : '↩ Reverse this entry') + '</button>';
      x += '</div>';
      if (t.kind === 'emi') x += '<div class="hint">This entry is made by an EMI plan. To change it, open the card and change or close the plan.</div>';
    }
    return x;
  } });
};
acts.reverse = async el => { const t = S.B.tx[el.dataset.id]; if (!t) return; if (!(await ask(t.so && t.grp ? 'Reverse this set-off?\nAll its parts are reversed together: both sides owe again what they owed before it.' : 'Reverse “' + (t.desc || typeLabel(t.type)) + '”?\nIts effect on balances is removed. The entry stays in the list, marked Reversed.', 'Reverse', true))) return; const r = A.reverseEntry(t.id); toast(r.error || 'Reversed', !!r.error); };
acts.toEmi = el => emiForm([el.dataset.id]);
export function emiForm(txnIds) {
  const t = S.B.tx[txnIds[0]], P = Math.abs(num(t.amt)), feeOf = v => (v.feeType === 'pct' ? r2(P * num(v.fee) / 100) : num(v.fee));
  form({ title: 'Convert to EMI', submit: 'Create plan', values: { months: '6', rate: '', feeType: 'amt', fee: '' },
    fields: [{ k: 'info', type: 'html', html: () => '<div class="note i">' + h(t.desc) + ' — ' + money(P) + ' on ' + h(nm('acc', t.acc)) + '</div>' },
      { k: 'months', label: 'Months', type: 'seg', opts: EMI_MONTHS.map(m => [String(m), m + ' mo']) }, { k: 'rate', label: 'Interest % a year (0 = no-cost)', type: 'num', ph: '0' },
      { k: 'feeType', label: 'Processing fee as', type: 'seg', half: true, opts: [['amt', 'Amount'], ['pct', 'Percent %']] }, { k: 'fee', label: v => (v.feeType === 'pct' ? 'Processing fee (%)' : 'Processing fee (' + MAIN.sym.trim() + ')'), type: 'num', half: true, ph: '0', hint: v => (v.feeType === 'pct' && feeOf(v) ? 'Fee = <b>' + money(feeOf(v)) + '</b>' : '') },
      { k: 'pv', type: 'html', html: v => { const n = +v.months, inst = installment(P, n, num(v.rate)); return '<div class="two"><div class="k"><div class="l">Each month</div><div class="v">' + money(inst) + '</div></div><div class="k"><div class="l">Total interest</div><div class="v">' + money(Math.max(0, inst * n - P)) + '</div></div></div>'; } }],
    onSubmit: (v, F) => { if (v.feeType === 'pct' && num(v.fee) >= 100) return 'The fee percent must be less than 100'; const r = A.emiCreateFor(txnIds, { months: v.months, rate: num(v.rate), fee: feeOf(v) }); if (r.error) return r.error; F.close(); toast('EMI plan created ✓'); } });
}

// ---------------------------------------------------------------- Dashboard
// Laid out like a banking app: the profile picture and a greeting, the account card with "Tap for balance",
// the shortcuts under two tabs (Quick Pages · Quick Entry), then the figures. Balances stay hidden until the user asks for them, and are hidden again
// when the Dashboard is left, the app is put in the background, or it is locked.
let balOn = false;
const MASK = '• • • • •';
const dashAcc = () => { let id = ''; try { id = localStorage.getItem('dh_dash_acc') || ''; } catch (e) { /* ignore */ } const a = id ? get('acc', id) : null; return a && a.st !== 'Inactive' ? a : null; };
const accSub = a => (ACC_KIND[a.type] || a.type) + ((a.cur || 'BDT') !== 'BDT' ? ' · ' + a.cur : '');
const q = (icon, label, color, attrs, cls) => '<button class="q' + (cls || '') + '" ' + attrs + '><span class="qi" style="--c:' + color + '">' + ic(icon, 24) + '</span><span>' + label + '</span></button>';
// The shortcuts: two tabs over one card — Quick Pages at the left, Quick Entry at the far right. The open tab shares the
// card's background and runs into it. Two rows are shown; the last tile ("All pages" / "All entries") gives its place to
// the rest, in new rows — there is no "Show less" tile. The rows close again when the open tab is tapped, the other tab
// is opened, or the Dashboard is left. The tab that was open is remembered on the device.
// Quick Pages: page, icon, name, colour. The first seven leave out what the bottom menu already has (Shopping, Entries).
const QPAGES = [['accounts', 'bank', 'Accounts', '#0D9488'], ['income', 'in', 'Income', '#059669'], ['expense', 'out', 'Expense', '#E11D48'], ['payments', 'pay', 'Payments', '#7C3AED'],
  ['people', 'users', 'Debts &amp; Credits', '#D97706'], ['investments', 'trend', 'Investments', '#2563EB'], ['reports', 'chart', 'Reports', '#4F46E5'],
  ['entries', 'list', 'Entries', '#2563EB'], ['shopping', 'bag', 'Shopping', '#0891B2'], ['projects', 'folder', 'Projects', '#D97706'], ['tax', 'tax', 'Income Tax', '#DC2626'], ['categories', 'tag', 'Categories', '#0D9488'], ['settings', 'sliders', 'Settings', '#475569']];
// Quick Entry: key, icon, name, colour — EVERY way to record something, in the order of the + button (Add Entry):
// Income · Expense · Gift & Donation · Transfer · Loans & Repayment · Bill & Payments · Investment & Returns · Deposits & FDR ·
// Adjustment · Shopping List — and inside a choice, its types in the order of their pills.
// A key is an entry type, or: "credit" = an expense bought on credit (বাকি) · "gift:<kind>" = a Gift & Donation of that kind
// (Sadaqah, Gift / Hadiah, Donation, Zakat — the order of the form) · "setoff" = a set-off (no cash; it asks with whom), kept with
// the dues · "shop" = the Shopping List. tests/browser/walk.py compares this list with the + button, so nothing can be left out.
export const QENTRY = [['income', 'in', 'Income', '#059669'], ['expense', 'out', 'Expense', '#E11D48'], ['credit', 'later', 'Buy on Credit', '#DB2777'],
  ['gift:sadaqah', 'gift', 'Sadaqah', '#DB2777'], ['gift:gift', 'gift', 'Gift / Hadiah', '#7C3AED'], ['gift:donation', 'gift', 'Donation / Dan', '#0D9488'], ['gift:zakat', 'gift', 'Zakat', '#059669'],
  ['transfer', 'swap', 'Transfer', '#2563EB'],
  ['loan_given', 'loan', 'Loan Given', '#D97706'], ['loan_received', 'loan', 'Loan Received', '#7C3AED'], ['loan_repay_received', 'retin', 'Loan Repaid to Me', '#059669'], ['loan_repay_paid', 'retout', 'Repay a Loan', '#E11D48'],
  ['pay_bill', 'bill', 'Pay Bill', '#D97706'], ['make_payment', 'pay', 'Make Payment', '#7C3AED'], ['receive_payment', 'recv', 'Receive Payment', '#0D9488'], ['advance_payment', 'adv', 'Advance Payment', '#4F46E5'],
  ['add_payable', 'owe', 'Add Payable', '#DC2626'], ['add_receivable', 'owed', 'Add Receivable', '#059669'], ['setoff', 'swap', 'Set-off (No&nbsp;Cash)', '#475569'],
  ['new_investment', 'trend', 'New Investment', '#2563EB'], ['profit_received', 'coins', 'Profit Received', '#059669'], ['capital_withdrawal', 'down', 'Capital Withdrawal', '#D97706'],
  ['new_deposit', 'safe', 'New Deposit', '#2563EB'], ['new_fdr', 'lock', 'New FDR', '#0891B2'], ['deposit_withdrawal', 'up', 'Withdraw Deposit / FDR', '#0D9488'], ['fdr_interest', 'pct', 'Interest Received', '#059669'],
  ['adjustment', 'sliders', 'Adjustment', '#475569'], ['opening_balance', 'flag', 'Opening Balance', '#475569'], ['shop', 'bag', 'Shopping List', '#0891B2']];
// what a tile does: the form on its type (with the kind of an expense or of a gift chosen), or an action of its own
const qAttr = k => (k === 'setoff' ? 'data-a="qSetoff"' : k === 'shop' ? 'data-a="qShop"' : k === 'credit' ? 'data-a="addEntry" data-type="expense" data-credit="1"'
  : k.indexOf('gift:') === 0 ? 'data-a="addEntry" data-type="gift" data-gk="' + k.slice(5) + '"' : 'data-a="addEntry" data-type="' + k + '"');
const QSHOWN = 7;
let qOpen = false;
const qTab = () => { try { return localStorage.getItem('dh_qtab') === 'entry' ? 'entry' : 'pages'; } catch (e) { return 'pages'; } };
function quick() {
  const tab = qTab(), entry = tab === 'entry', all = entry ? QENTRY : QPAGES;
  const tile = (x, cls) => q(x[1], x[2], x[3], entry ? qAttr(x[0]) : 'data-a="nav" data-nav="' + x[0] + '"', cls);
  const tb = (key, icon, label) => '<button class="qtab' + (tab === key ? ' on' : '') + '" role="tab" id="qt-' + key + '" aria-selected="' + (tab === key) + '" aria-controls="qpanel" data-a="qTab" data-t="' + key + '">' + ic(icon, 16, 2.2) + '<span>' + label + '</span></button>';
  return '<section class="qs" data-t="' + tab + '"><div class="qtabs" role="tablist" aria-label="Shortcuts">' + tb('pages', 'grid', 'Quick Pages') + tb('entry', 'bolt', 'Quick Entry') + '</div>' +
    '<div class="qa" id="qpanel" role="tabpanel" aria-labelledby="qt-' + tab + '">' + all.slice(0, QSHOWN).map(x => tile(x)).join('') +
    (qOpen ? all.slice(QSHOWN).map(x => tile(x, ' x')).join('') : q('grid', entry ? 'All entries' : 'All pages', '#475569', 'data-a="qMore" aria-expanded="false"', ' qm')) + '</div></section>';
}
acts.qTab = el => { const key = el.dataset.t, kb = el.matches(':focus-visible'); try { localStorage.setItem('dh_qtab', key); } catch (e) { /* ignore */ } qOpen = false; render(); const b = document.getElementById('qt-' + key); if (b && kb) b.focus(); };
acts.qMore = el => { const kb = el && el.matches(':focus-visible'); qOpen = true; render(); const first = document.querySelector('.qs .q.x'); if (first && kb) first.focus(); };
// Set-off from the Dashboard: it needs someone who owes you and whom you owe — they are listed with both figures.
acts.qSetoff = () => {
  const B = S.B, D = getD(), both = list('ppl').map(p => ({ p, s: standing(B, D, p.id) })).filter(x => x.s.recv > 0 && x.s.pay > 0).sort((a, b) => a.p.name.localeCompare(b.p.name));
  if (!both.length) { toast('Nothing to set off: it needs someone who owes you and whom you also owe.', true); return; }
  choose({ title: 'Set off with …', ph: 'Search people', items: both.map(x => ({ id: x.p.id, label: x.p.name, sub: 'Owes you ' + money(x.s.recv) + ' · you owe ' + money(x.s.pay) })), onPick: id => setoffForm(id) });
};
acts.qShop = () => goShop();
// the same, small: the row of actions at the top of a page
export const qs = (icon, label, color, attrs, title) => '<button class="q" ' + attrs + ' title="' + title + '" aria-label="' + title + '"><span class="qi" style="--c:' + color + '">' + ic(icon, 20) + '</span><span>' + label + '</span></button>';
pages.dashboard = { title: 'Dashboard', leave() { balOn = false; qOpen = false; }, render() {
  const B = S.B, D = getD(), b = balances(B, D), r = range('dash'), p = periodSummary(B, D, r.from, r.to), cc = cardOverview(B, D, today());
  const fxTxt = Object.keys(b.foreign).filter(c => b.foreign[c]).map(c => units(b.foreign[c], symOf(B, c).trim())).join(' + ');
  const todo = list('shop').filter(i => i.st !== 'P'), ready = todo.filter(i => A.shopStatus(i) === 'READY').length;
  const ccDue = cc.reduce((a, c) => a + c.outstanding, 0), ccNow = cc.reduce((a, c) => a + c.bill.remaining, 0), ccNext = cc.reduce((a, c) => a + c.bill.next, 0);
  const u = get('usr', A.user().id) || A.user(), acc = dashAcc(), nAcc = list('acc').filter(a => a.st !== 'Inactive' && a.type !== 'cc' && (a.cur || 'BDT') === 'BDT').length;
  // what the account card shows: every account together (Available Balance), or the one account the user chose
  let label = 'Available Balance', value = money(b.liquid), approx = '';
  if (acc) { const c = acc.cur || 'BDT', bal = D.acc[acc.id] || 0, card = acc.type === 'cc' ? cc.find(x => x.id === acc.id) : null;
    label = card ? 'Card due' : 'Balance'; value = card ? money(card.outstanding) : units(bal, symOf(B, c).trim()); if (c !== 'BDT') approx = '≈ ' + money(bal * rateOf(B, c)); }
  let x = '<section class="hero"><button class="hello only-d" data-a="me" aria-label="Your profile">' + avatar(u, 'lg') + '<span><small>' + greeting() + ',</small><b>' + h(u.name) + '</b></span></button>' +
    '<div class="acard"><button class="acsel" data-a="dashAcc" aria-label="Choose the account shown here">' + (acc ? accIco(acc) : ico('wallet')) + '<span class="m"><b>' + h(acc ? acc.name : 'All accounts') + '</b><small>' + h(acc ? accSub(acc) : 'Cash, bank & mobile · ' + nAcc + ' account' + (nAcc === 1 ? '' : 's')) + '</small></span><span class="chg">Change' + ic('chev', 14, 2.4) + '</span></button>' +
    '<div class="l" style="margin-top:12px">' + label + '</div>' +
    '<button class="bal" data-a="balToggle" data-on="' + (balOn ? 1 : 0) + '" aria-pressed="' + balOn + '" aria-label="' + (balOn ? 'Hide the balance' : 'Show the balance') + '"><span class="coin"' + (MAIN.sym.trim().length > 1 ? ' style="font-size:12px"' : '') + '>' + (balOn ? ic('eyeoff', 18) : MAIN.sym.trim()) + '</span><span class="v">' + (balOn ? value + (approx ? '<small>' + approx + '</small>' : '') : 'Tap for balance') + '</span></button>' +
    '<div class="nwr"><span class="l">Net Worth</span>' + (balOn && fxTxt ? '<span class="fx">incl. ' + h(fxTxt) + '</span>' : '') + '<span class="v2' + (balOn ? '' : ' msk') + '">' + (balOn ? money(b.netWorth) : MASK) + '</span></div></div></section>';
  x += quick();
  if (todo.length) x += '<button class="strip" data-a="nav" data-nav="shopping">' + ico('bag', 'bl') + '<span class="m"><b>' + todo.length + '</b> item' + (todo.length > 1 ? 's' : '') + ' to buy' + (ready ? ' · <span class="pos b">' + ready + ' ready to check out</span>' : '') + '</span><span class="go">' + ic('right', 18) + '</span></button>';
  x += '<div class="sec"><span>Income &amp; expense</span></div>' + periodBar('dash') + '<div class="grid">' + kpi('Income', money(p.inc), 'pos', [p.prj ? 'incl. project profit ' + money(p.prj) : '', p.chg ? 'after ' + money(p.chg) + ' charges' : ''].filter(Boolean).join(' · '), 'goInc') + kpi('Expense', money(p.exp), 'neg', '', 'goExp') + kpi('Net surplus', money(p.net), p.net >= 0 ? 'pos' : 'neg') + kpi('Received', money(p.rec), '', '', 'goPay') + kpi('Paid', money(p.pay), '', '', 'goPay') + '</div>';
  // Balances: a coloured card. Hidden, it is only its heading with "Show"; shown, the boxes are inside it.
  x += '<section class="balc"><div class="bch"><span class="bct">' + ic('wallet', 20) + '<span><b>Balances</b><small>' + (balOn ? 'Cash, bank, deposits, investments and dues' : 'Hidden — tap Show to see them') + '</small></span></span><button class="eyeb" data-a="balToggle" data-on="' + (balOn ? 1 : 0) + '">' + ic(balOn ? 'eyeoff' : 'eye', 15) + (balOn ? 'Hide' : 'Show') + '</button></div>';
  if (balOn) x += '<div class="grid">' + kpi('Cash', money(b.cash), '', '', 'goAcc') + kpi('Bank & Mobile', money(b.bankMfs), '', '', 'goAcc') +
    Object.keys(b.foreign).map(c => kpi(h(c) + ' wallets', units(b.foreign[c], symOf(B, c).trim()), '', '≈ ' + money(b.foreign[c] * rateOf(B, c)), 'goAcc')).join('') +
    kpi('Deposits & FDR', money(b.dep + b.fdr), '', '', 'goAcc') + kpi('Investments', money(b.inv), '', b.prof ? 'profit received ' + money(b.prof) : '', 'goInv') + kpi('Receivable (পাওনা)', money(b.rec), 'pos', '', 'goPpl') + kpi('Payable (দেনা)', money(b.pay), 'neg', '', 'goPpl') + (b.intPay > 0.004 ? kpi('Interest to give away', money(b.intPay), 'neg', 'kept as payable — not your income', 'goAcc') : '') +
    (cc.length ? kpi('Credit card due', money(ccDue), ccDue ? 'neg' : '', 'this month ' + money(ccNow) + ' · next ' + money(ccNext), 'goAcc') : '') + '</div>';
  x += '</section>';
  const recent = D.live.filter(t => t.date >= r.from && t.date <= r.to).slice(0, 12);
  return x + card('Recent entries', '<div class="rows">' + (recent.map(t => txRow(t)).join('') || '<div class="empty">No entries in this period. Tap + to add the first one.</div>') + '</div>', '<button class="lnk" data-a="nav" data-nav="entries">All →</button>');
} };
acts.balToggle = () => { balOn = !balOn; render(); };
document.addEventListener('visibilitychange', () => { if (document.hidden && balOn) { balOn = false; if (view.page === 'dashboard') render(); } });
// the account shown on the Dashboard's card: all of them together, or one — remembered on this device
acts.dashAcc = () => {
  const B = S.B, D = getD(), b = balances(B, D), cur = (dashAcc() || {}).id || '', amt = v => (balOn ? v : MASK);
  choose({ title: 'Account on the Dashboard', cur, ph: 'Search accounts',
    items: [{ id: '', label: 'All accounts', sub: 'Available Balance — cash, bank & mobile', ico: ico('wallet'), right: amt(money(b.liquid)) }].concat(list('acc').filter(a => a.st !== 'Inactive').sort((x, y) => (x.type === 'cc') - (y.type === 'cc') || x.name.localeCompare(y.name))
      .map(a => ({ id: a.id, label: a.name, sub: accSub(a), ico: accIco(a), right: amt(units(D.acc[a.id] || 0, symOf(B, a.cur || 'BDT').trim())) }))),
    onPick: id => { try { localStorage.setItem('dh_dash_acc', id); } catch (e) { /* ignore */ } render(); } });
};
[['goAcc', 'accounts'], ['goInv', 'investments'], ['goPpl', 'people'], ['goInc', 'income'], ['goExp', 'expense'], ['goPay', 'payments'], ['goPrj', 'projects']].forEach(p => { acts[p[0]] = () => showPage(p[1]); });

// ---------------------------------------------------------------- Entries (all transactions)
const F = { type: '', q: '', rev: false };
pages.entries = { title: 'Entries', render() {
  const D = getD(), r = range('ent'), q = lc(F.q), B = S.B;
  const all = list('tx').filter(t => t.st !== 'X' && (F.rev || t.st !== 'R') && t.date >= r.from && t.date <= r.to && (!F.type || t.type === F.type) &&
    (!q || lc([t.desc, t.id, nm('cat', t.cat), nm('cat', t.sub), nm('ppl', t.person), nm('acc', t.acc), t.ref, nm('prj', t.prj), t.note, Math.abs(t.amt)].join(' ')).indexOf(q) >= 0)).sort(byDateDesc);
  let inc = 0, out = 0; all.forEach(t => { if (!isLive(t) || t.type === 'transfer' || t.type === 'settlement') return; const a = D.bdt(t); if (a > 0) inc += a; else out -= a; });
  const types = Array.from(new Set(list('tx').map(t => t.type))).sort();
  return periodBar('ent') + '<div class="bar"><select class="in" style="width:auto;max-width:180px" data-c="fType"><option value="">All types</option>' + types.map(t => '<option value="' + t + '"' + (F.type === t ? ' selected' : '') + '>' + h(typeLabel(t)) + '</option>').join('') + '</select>' +
    '<input class="in" style="flex:1;min-width:140px" placeholder="Search these entries" value="' + h(F.q) + '" data-i="fQ" data-keep="fq"><label class="chk"><input type="checkbox" data-c="fRev"' + (F.rev ? ' checked' : '') + '> Show reversed</label></div>' +
    '<div class="card"><div class="sm mut" style="margin-bottom:6px"><b>' + all.length + '</b> entries · In <b class="pos">' + money(inc) + '</b> · Out <b class="neg">' + money(out) + '</b> <span class="mut">(transfers not counted)</span></div>' + paged('ent', all, t => txRow(t), 'No entries match') + '</div>';
} };
inputs.fType = el => { F.type = el.value; render(); }; inputs.fQ = el => { F.q = el.value; render(); }; inputs.fRev = el => { F.rev = el.checked; render(); };

// ---------------------------------------------------------------- Income
pages.income = { title: 'Income', render() {
  // Income that is not for a project, after its charges — plus each project's NET PROFIT in the period.
  // (A project's own income and costs are listed under Projects; only what the project earned in the end is income.)
  const B = S.B, D = getD(), r = range('inc'), I = incomeRows(B, D, r.from, r.to), by = {}; let tot = 0, chg = 0;
  const label = t => srcLabel(B, t);
  I.rows.forEach(x => { tot += x.amount; by[label(x.t)] = (by[label(x.t)] || 0) + x.amount; });
  I.charges.forEach(c => { chg += c.amount; tot -= c.amount; if (c.kind === 'income') { const k = label(c.parent); if (by[k] !== undefined) by[k] = Math.max(0, by[k] - c.amount); } });
  const prj = I.projects, prjTot = r2(prj.reduce((a, p) => a + p.profit, 0)); tot = r2(tot + prjTot);
  prj.forEach(p => { if (p.profit > 0) by['Project profit — ' + p.name] = p.profit; });
  const top = Object.keys(by).sort((a, b) => by[b] - by[a]).slice(0, 3);
  return periodBar('inc') + '<div class="grid">' + kpi('Net income', money(tot), tot >= 0 ? 'pos' : 'neg', chg ? 'after ' + money(chg) + ' charges' : '') + (prj.length ? kpi('Project net profit', money(prjTot), prjTot >= 0 ? 'pos' : 'neg', 'counted as income', 'goPrj') : '') + (chg ? kpi('Charges deducted', money(chg), 'neg') : '') + kpi('Entries', I.rows.length) + top.map(c => kpi(h(c), money(by[c]), 'pos')).join('') + '</div>' +
    breakdown('Income by category', by, tot, 'pos', 'Other charges and project losses') +
    (prj.length ? '<div class="kw"><div class="card bk"><div class="bkh"><span><b>Project profit</b><small>' + prj.length + (prj.length === 1 ? ' project' : ' projects') + ' · counted as income</small></span><span class="bkt"><small>Net profit</small><b class="' + (prjTot >= 0 ? 'pos' : 'neg') + '">' + money(prjTot) + '</b></span></div><div class="rows" id="incPrj">' +
      prj.map(p => '<button class="row tx ' + (p.profit >= 0 ? 't-in' : 't-out') + '" data-a="prj" data-id="' + h(p.id) + '">' + ico('folder', p.profit >= 0 ? 'g' : 'rd') + '<div class="m"><div class="t">' + h(p.name) + '</div><div class="x"><span class="tag g">Income ' + money(p.inc) + '</span><span class="tag rd">Costs ' + money(p.cost) + '</span>' + (p.chg ? '<span class="tag o">Charges ' + money(p.chg) + '</span>' : '') + '</div></div><div class="a"><span class="' + (p.profit >= 0 ? 'pos' : 'neg') + '">' + money(p.profit) + '</span><small class="dt">' + (p.profit >= 0 ? 'net profit' : 'net loss') + '</small></div></button>').join('') +
      '</div></div><div class="kn">Only a project\'s net profit in this period counts as income. Its own income and costs are listed under Projects.</div></div>' : '') +
    card('Income entries', paged('inc', I.rows.slice().sort((a, b) => byDateDesc(a.t, b.t)), x => txRow(x.t, x.other ? x.amount : undefined, true), 'No income in this period')) +
    (I.rows.some(x => x.other) ? '<div class="kn">Also income: a payment received (the part that is not for a project’s due), the profit of a deposit or FDR, and what is taken out of an investment beyond its capital.</div>' : '');
} };

// ---------------------------------------------------------------- Expense
// Payments (Pay Bill, Advance Payment, Make Payment) are expenses too — except the part of a Make Payment that clears a
// বাকি purchase or a project's due already counted (ledger.payExpense). Losses are listed too: a deposit / FDR that gave
// back less than was put in, and the capital still in an investment when it was closed.
// Personal expenses only: anything entered for a project is a cost of that project and is listed under Projects.
// One tick box, on by default: "Show bought on credit (বাকি and credit card)".
// Off → only what was actually PAID is counted: the unpaid part of a credit purchase (বাকি) is left out, and so is
// everything bought with a credit card (it is not paid until the card bill is paid).
pages.expense = { title: 'Expense', render() {
  const B = S.B, D = getD(), r = range('exp'), show = pref('expOnCredit', true);
  const full = expenseRows(B, D, r.from, r.to, {}), rows = show ? full : expenseRows(B, D, r.from, r.to, { credit: false, card: false }), by = {};
  let tot = 0, payTot = 0; rows.forEach(x => { tot += x.amount; if (x.pay) payTot += x.amount; const k = nm('cat', x.t.cat) || (x.pay || x.t.type === 'gift' ? typeLabel(x.t.type) : x.loss ? 'Losses (deposit, investment)' : 'Other'); by[k] = (by[k] || 0) + x.amount; });
  const onCredit = full.reduce((a, x) => a + x.due, 0), byCard = full.reduce((a, x) => a + (x.byCard ? x.amount - x.due : 0), 0), all = full.reduce((a, x) => a + x.amount, 0);
  const prjCost = r2(projectProfits(B, D, r.from, r.to).reduce((a, p) => a + p.cost + p.chg, 0));
  return periodBar('exp') + '<div class="card" style="display:flex;gap:6px 22px;flex-wrap:wrap;padding:8px 14px"><label class="chk"><input type="checkbox" data-c="expOnCredit"' + (show ? ' checked' : '') + '> Show bought on credit (বাকি and credit card)</label>' +
    (show ? '' : '<span class="sm mut" style="align-self:center">Showing only what was paid in cash, bank or mobile</span>') + '</div>' +
    '<div class="grid">' + kpi(show ? 'Total expense' : 'Paid expense', money(tot), 'neg', show ? '' : 'of ' + money(all) + ' in total') + (show ? kpi('Paid (cash, bank, mobile)', money(all - onCredit - byCard), '') : '') +
    kpi('On credit (বাকি)', money(onCredit), onCredit ? 'neg' : '', show ? 'included' : 'not shown') + kpi('By credit card', money(byCard), '', show ? 'included' : 'not shown') + kpi('Entries', rows.length) + (payTot ? kpi('Payments & bills', money(payTot), '', 'counted as expense', 'goPay') : '') + (prjCost ? kpi('Project costs', money(prjCost), '', 'not counted here · see Projects', 'goPrj') : '') + '</div>' +
    breakdown('Expense by category', by, tot, 'neg') + card('Expense entries', paged('exp', rows.sort((a, b) => byDateDesc(a.t, b.t)), x => txRow(x.t, x.amount !== Math.abs(D.bdt(x.t)) ? x.amount : undefined), 'No expenses in this period'));
} };
inputs.expOnCredit = el => { setPref('expOnCredit', el.checked); render(); };

// ---------------------------------------------------------------- Payments
const PAY_TYPES = ['add_receivable', 'add_payable', 'receive_payment', 'make_payment', 'advance_payment', 'pay_bill'];
pages.payments = { title: 'Payments', render() {
  const D = getD(), r = range('pay'), rows = D.live.filter(t => PAY_TYPES.indexOf(t.type) >= 0 && t.date >= r.from && t.date <= r.to), byP = {}, byC = {};
  let paid = 0, recv = 0, adv = 0, bill = 0, all = 0;
  rows.forEach(t => { const a = t.so ? 0 : Math.abs(D.bdt(t));       // a set-off is listed, but no money moved: it is in no total
    if (t.type === 'make_payment' || t.type === 'pay_bill') paid += a; if (t.type === 'receive_payment') recv += a; if (t.type === 'advance_payment') adv += a; if (t.type === 'pay_bill') bill += a;
    if (t.type !== 'add_receivable' && t.type !== 'add_payable') { const c = nm('cat', t.cat) || typeLabel(t.type); byC[c] = (byC[c] || 0) + a; all += a; }
    if (t.person) { const p = byP[t.person] = byP[t.person] || { paid: 0, recv: 0, due: 0 }; if (t.type === 'receive_payment') p.recv += a; else if (t.type === 'add_receivable' || t.type === 'add_payable') p.due += a; else p.paid += a; } });
  const ppl = Object.keys(byP).sort((a, b) => (byP[b].paid + byP[b].recv) - (byP[a].paid + byP[a].recv));
  return periodBar('pay') + '<div class="grid">' + kpi('Total paid', money(paid), 'neg') + kpi('Total received', money(recv), 'pos') + kpi('Advance payments', money(adv)) + kpi('Bills paid', money(bill)) + kpi('Entries', rows.length) + '</div>' +
    breakdown('Cash payments by category', byC, all, '') + card('By person', '<div class="rows">' + (ppl.map(id => '<button class="row" data-a="party" data-id="' + h(id) + '"><div class="m"><div class="t">' + h(nm('ppl', id)) + '</div><div class="d">Paid ' + money(byP[id].paid) + ' · Received ' + money(byP[id].recv) + (byP[id].due ? ' · Dues added ' + money(byP[id].due) : '') + '</div></div></button>').join('') || '<div class="empty">No person in this period</div>') + '</div>') +
    card('Payment entries', paged('pay', rows, t => txRow(t), 'No payments in this period'));
} };

// ---------------------------------------------------------------- Accounts: accounts, credit cards, deposits & FDR, loans
pages.accounts = { title: 'Accounts', render() {
  const B = S.B, D = getD(), b = balances(B, D), cc = cardOverview(B, D, today()), accs = list('acc').filter(a => a.type !== 'cc');
  // an account: at the left its name on a light tint of its own colour, at the right the amount; a note (the value in ৳ of a foreign balance) goes under the card
  const acCard = a => accCard(a, D.acc[a.id] || 0, B);
  let x = '<div class="qa sm noprint">' + qs('bank', 'Account', '#059669', 'data-a="addAcc"', 'Add an account') + qs('card', 'Card', '#7C3AED', 'data-a="addAcc" data-type="cc"', 'Add a credit card') + qs('safe', 'Deposit', '#2563EB', 'data-a="addEntry" data-type="new_deposit"', 'Open a deposit (DPS)') + qs('safe', 'FDR', '#0891B2', 'data-a="addEntry" data-type="new_fdr"', 'Open an FDR') +
    qs('loan', 'Loan', '#D97706', 'data-a="addEntry" data-type="loan_given"', 'Give or take a loan') + qs('swap', 'Transfer', '#475569', 'data-a="addEntry" data-type="transfer"', 'Transfer between accounts') + '</div>';
  x += '<div class="grid">' + kpi('Available (' + MAIN.sym.trim() + ')', money(b.liquid)) + kpi('Foreign wallets', '≈ ' + money(b.foreignBdt)) + kpi('Deposits & FDR', money(b.dep + b.fdr)) + (cc.length ? kpi('Credit card due', money(-b.cc), b.cc < 0 ? 'neg' : '') : '') + '</div>';
  x += '<div class="sec">Cash, bank, mobile &amp; wallets</div><div class="grid x">' + (accs.filter(a => a.st !== 'Inactive').map(acCard).join('') || '<div class="empty">No accounts yet</div>') + accs.filter(a => a.st === 'Inactive').map(acCard).join('') + '</div>';
  if (cc.length) x += '<div class="sec">Credit cards</div><div class="grid x">' + cc.map(c => bcard({ attrs: 'data-a="card" data-id="' + h(c.id) + '"', color: accColor({ name: c.name, type: 'cc' }), icon: 'card', name: h(c.name), amount: money(c.outstanding), amountCls: c.outstanding ? 'neg' : '', label: 'Outstanding',
    info: (c.limit ? ['<span class="prog"><i style="width:' + c.usedPct + '%;background:' + (c.usedPct > 85 ? 'var(--rd)' : 'var(--c)') + '"></i></span>', ['Available', money(c.available)], ['Limit', money(c.limit)]] : []).concat([['This month', money(c.bill.remaining), c.bill.remaining ? 'neg' : 'pos'], ['Next month', money(c.bill.next)]]),
    note: [c.limit ? '' : 'No credit limit set', c.bill.due && c.bill.remaining ? 'This month’s bill is due by ' + shortDate(c.bill.due) : ''].filter(Boolean).join(' · ') })).join('') + '</div>';
  // Deposits & FDR: a card each — the name on a strip, the money at the left, the terms at the right with how far it is to maturity; what to know next is the note under it
  const dleft = d => Math.round((Date.parse(d) - Date.parse(today())) / 864e5), span = n => (n < 60 ? n + ' day' + (n === 1 ? '' : 's') : n < 730 ? Math.round(n / 30.4) + ' months' : (n / 365).toFixed(1) + ' years');
  const paidIn = id => (D.byLink[id] || []).filter(t => t.type === 'new_deposit').length;
  const sav = list('dep').map(d => ['dep', d]).concat(list('fdr').map(f => ['fdr', f])).sort((a, b) => (D[a[0]][a[1].id].status !== 'Active') - (D[b[0]][b[1].id].status !== 'Active') || String(a[1].maturity || '9999').localeCompare(String(b[1].maturity || '9999')));
  if (D.intPay > 0.004) x += '<div class="sec">Interest to give away</div><div class="card intp"><div><b class="neg">' + money(D.intPay) + '</b><small>Interest you received and marked “Transfer to Payable”. It is in your accounts, but it is not your income and not part of your net worth.</small></div>' +
    '<button class="btn p noprint" data-a="addEntry" data-type="gift" data-gk="sadaqah" data-rel="1" data-amount="' + D.intPay + '">Give it away</button></div>';
  if (sav.length) x += '<div class="sec">Deposits &amp; FDR</div><div class="grid x">' + sav.map(([c, d]) => { const s = D[c][d.id], on = s.status === 'Active', days = d.maturity ? dleft(d.maturity) : null, rate = num(d.rate);
    const pct = d.maturity && d.opened && d.maturity > d.opened ? Math.max(0, Math.min(100, Math.round((Date.parse(today()) - Date.parse(d.opened)) / (Date.parse(d.maturity) - Date.parse(d.opened)) * 100))) : null;
    return bcard({ cls: on ? '' : 'rev', attrs: 'data-a="saving" data-coll="' + c + '" data-id="' + h(d.id) + '"', color: accColor({ name: d.bank || d.name, type: 'bank' }), icon: 'safe', name: h(d.name), tags: '<span class="tag">' + (c === 'fdr' ? 'FDR' : 'Deposit') + '</span>' + (on ? '' : '<span class="tag">' + h(s.status) + '</span>'),
      amount: money(s.principal), label: c === 'fdr' ? 'Principal' : 'Deposited so far',
      info: (on && pct !== null ? ['<span class="prog"><i style="width:' + pct + '%;background:var(--c)"></i></span>'] : []).concat(d.bank ? [['Bank', h(d.bank)]] : [], rate ? [['Rate', h(d.rate) + '%']] : [], d.opened ? [['Opened', niceDate(d.opened)]] : [], d.maturity ? [['Matures', niceDate(d.maturity)]] : [], c === 'dep' && paidIn(d.id) > 1 ? [['Deposits made', paidIn(d.id)]] : [], s.interest ? [['Interest received', money(s.interest), 'pos']] : []),
      note: !on ? '' : [days === null ? '' : days > 0 ? 'Matures in ' + span(days) : days === 0 ? '<b class="neg">Matures today</b>' : '<b class="neg">Matured ' + span(-days) + ' ago</b> — ' + (c === 'fdr' ? 'encash it or record the renewal' : 'withdraw it'), rate && s.principal > 0 ? 'earns about ' + money(r2(s.principal * rate / 100)) + ' a year' : ''].filter(Boolean).join(' · ') }); }).join('') + '</div>';
  // Loans: in the same two parts as an entry — who and what at the left; what is left, and the date, at the right
  const loans = list('loan');
  if (loans.length) x += '<div class="sec">Loans</div><div class="card"><div class="rows">' + loans.sort((a, b) => (a.date < b.date ? 1 : -1)).map(l => { const s = D.loan[l.id], left = r2(num(l.amount) - s.paid), gave = l.type === 'given', on = s.status === 'Active', late = on && l.due && l.due < today();
    return '<button class="row tx ' + (gave ? 't-in' : 't-out') + (on ? '' : ' rev') + '" data-a="loan" data-id="' + h(l.id) + '">' + ico('loan', 'vi') + '<div class="m"><div class="t">' + h(l.name) + '</div><div class="d">' + h(nm('ppl', l.person)) + ' · ' + (gave ? 'you gave ' : 'you took ') + money(l.amount) + '</div>' +
      (l.due || !on ? '<div class="x">' + (on ? '' : '<span class="tag">' + h(s.status) + '</span>') + (l.due ? '<span class="tag ' + (late ? 'rd' : 'o') + '">' + (late ? 'was due ' : 'due ') + niceDate(l.due) + '</span>' : '') + '</div>' : '') + '</div>' +
      '<div class="a"><span class="' + (gave ? 'pos' : 'neg') + '">' + money(left) + '</span><small class="dt">left</small><small class="dt">' + shortDate(l.date) + ' ' + String(l.date || '').slice(0, 4) + '</small></div></button>'; }).join('') + '</div></div>';
  return x;
} };
acts.addAcc = el => accountForm(null, null, el.dataset.type);
acts.editAcc = el => accountForm(null, el.dataset.id);
acts.acc = el => {
  const id = el.dataset.id;
  sheet(nm('acc', id), '', { render: () => {
    const B = S.B, D = getD(), a = get('acc', id); if (!a) return '<div class="empty">Deleted</div>';
    const sym = symOf(B, a.cur || 'BDT').trim(), moves = []; D.live.forEach(t => accMoves(B, t).forEach(m => { if (m[0] === id) moves.push({ t, u: m[1] }); }));
    moves.sort((x, y) => byDateAsc(x.t, y.t)); let run = 0; moves.forEach(m => { run = r2(run + m.u); m.run = run; }); moves.reverse();
    return '<div class="two"><div class="k"><div class="l">Balance</div><div class="v ' + (run < 0 ? 'neg' : '') + '">' + units(D.acc[id], sym) + '</div></div><div class="k"><div class="l">Entries</div><div class="v">' + moves.length + '</div></div></div>' +
      '<div class="bar noprint"><button class="btn s" data-a="addEntry" data-type="income" data-acc="' + h(id) + '">+ Income</button><button class="btn s" data-a="addEntry" data-type="expense" data-acc="' + h(id) + '">+ Expense</button><button class="btn s" data-a="editAcc" data-id="' + h(id) + '">Edit</button><button class="btn s d" data-a="delMaster" data-coll="acc" data-id="' + h(id) + '">Delete</button></div>' +
      '<div class="rows">' + (moves.slice(0, 300).map(m => '<button class="row" data-a="tx" data-id="' + h(m.t.id) + '"><div class="m"><div class="t">' + h(m.t.desc || typeLabel(m.t.type)) + '</div><div class="d">' + shortDate(m.t.date) + ' ' + m.t.date.slice(0, 4) + ' · ' + h(typeLabel(m.t.type)) + '</div></div><div class="a ' + (m.u >= 0 ? 'pos' : 'neg') + '">' + (m.u >= 0 ? '+' : '') + units(m.u, sym) + '<small>' + units(m.run, sym) + '</small></div></button>').join('') || '<div class="empty">No entries in this account yet</div>') + '</div>';
  } });
};
acts.delMaster = async el => { const c = el.dataset.coll, id = el.dataset.id; if (!(await ask('Delete “' + nm(c, id) + '”?', 'Delete', true))) return; const r = A.deleteMaster(c, id); toast(r.error || 'Deleted', !!r.error); if (r.ok) { const b = document.querySelector('#layers .layer:last-child [data-a="close"]'); if (b) b.click(); } };

acts.card = el => {
  const id = el.dataset.id;
  sheet('💳 ' + nm('acc', id), '', { render: () => {
    const c = cardOverview(S.B, getD(), today()).find(x => x.id === id); if (!c) return '<div class="empty">This card is hidden or deleted.</div>';
    const b = c.bill, a = get('acc', id);
    let x = (c.limit ? '<div class="prog" style="height:10px;margin-bottom:6px"><i style="width:' + c.usedPct + '%;background:' + (c.usedPct > 85 ? 'var(--rd)' : 'var(--pr)') + '"></i></div><div class="sm mut" style="margin-bottom:12px">' + c.usedPct + '% of the limit used</div>' : '<div class="note">Set the credit limit, statement day and payment due day in <b>Card settings</b> — the bill is worked out from them.</div>');
    x += '<div class="two"><div class="k"><div class="l">Total outstanding</div><div class="v ' + (c.outstanding ? 'neg' : '') + '">' + money(c.outstanding) + '</div></div><div class="k"><div class="l">Available credit</div><div class="v">' + (c.limit ? money(c.available) : '—') + '</div><div class="s">' + (c.limit ? 'limit ' + money(c.limit) : '') + '</div></div></div>';
    x += '<div class="card" style="border:1px solid ' + (b.overdue ? 'var(--rb)' : 'var(--gb)') + '"><h3><span>Payable this month</span><span class="' + (b.remaining ? 'neg' : 'pos') + '" style="font-size:18px">' + money(b.remaining) + '</span></h3>' +
      kv('Bill of ' + niceDate(b.lastStatement) + (b.hasStatementDay ? '' : ' (month end)'), money(b.statement)) + kv('Paid since then', money(b.paid), 'pos') + kv(b.overdue ? 'Was due' : 'Pay by', b.due ? niceDate(b.due) : 'set a due day', b.overdue ? 'neg' : '') +
      (b.remaining === 0 && b.statement > 0 ? '<div class="hint pos">✓ This month\'s bill is fully paid.</div>' : '') + '</div>';
    x += '<div class="card"><h3><span>Payable next month</span><span style="font-size:18px">' + money(b.next) + '</span></h3>' + kv('Next statement', niceDate(b.nextStatement)) + (b.nextDue ? kv('Pay by', niceDate(b.nextDue)) : '') + '<div class="hint">New purchases since the last statement, plus the EMI instalments that fall in it. Anything you pay beyond this month\'s bill comes off here.</div></div>';
    x += '<div class="card">' + kv('EMI not yet billed', money(c.unbilledEmi)) + kv('This month\'s EMI', money(c.thisMonthEmi)) + kv('Paid this month', money(c.paidThisMonth), 'pos') + kv('Outstanding, leaving out EMI not yet billed', money(c.payableNow)) + kv('Statement day · Due day', (a.sday || '—') + ' · ' + (a.dday || '—')) + '</div>';
    x += '<div class="bar noprint"><button class="btn p" data-a="payCard" data-id="' + h(id) + '">Pay card bill</button><button class="btn" data-a="editAcc" data-id="' + h(id) + '">Card settings</button><button class="btn" data-a="acc" data-id="' + h(id) + '">All card entries</button></div>';
    if (c.plans.length) x += '<div class="sec">EMI plans</div>' + c.plans.map(p => '<div class="card"><h3><span>' + h(p.desc) + '</span><span class="tag ' + (p.status === 'Active' ? 'g' : '') + '">' + p.status + '</span></h3>' + (p.warn ? '<div class="note">' + h(p.warn) + '</div>' : '') +
      '<div class="prog" style="margin-bottom:6px"><i style="width:' + Math.round(p.billed / p.months * 100) + '%"></i></div>' + kv('Billed', p.billed + ' / ' + p.months + ' months') + kv('Each month', money(p.inst)) + kv('Remaining', money(p.remaining)) + (p.nextDate ? kv('Next bill', niceDate(p.nextDate) + ' · ' + money(p.nextAmount)) : '') + kv('Ends', niceDate(p.lastDate)) +
      (p.totalInterest || p.fee ? kv('Interest · fee', money(p.totalInterest) + ' · ' + money(p.fee)) : kv('Interest', 'no-cost (0%)')) + (p.items.length > 1 ? p.items.map(i => kv('· ' + h(i.name), money(i.monthly) + ' / month')).join('') : '') +
      (p.status === 'Active' ? '<div class="bar noprint" style="margin:10px 0 0"><button class="btn s" data-a="emiClose" data-id="' + h(p.id) + '">Close early</button>' + (p.canDelete ? '<button class="btn s d" data-a="emiDel" data-id="' + h(p.id) + '">Delete plan</button>' : '') + '</div>' : '') + '</div>').join('');
    return x;
  } });
};
acts.payCard = el => { const id = el.dataset.id, c = cardOverview(S.B, getD(), today()).find(x => x.id === id); if (!c) return;
  const go = amount => openEntry({ type: 'transfer', to: id, amount: amount || '', desc: 'Card bill — ' + c.name });
  menu('Pay ' + c.name, [['This month\'s bill — ' + money(c.bill.remaining), () => go(c.bill.remaining)], ['This month + next month — ' + money(c.bill.remaining + c.bill.next), () => go(r2(c.bill.remaining + c.bill.next))], ['Full outstanding — ' + money(c.outstanding), () => go(c.outstanding)], ['Another amount', () => go('')]]); };
acts.emiClose = async el => { if (!(await ask('Close this EMI plan early?\nEverything left becomes payable now and no more interest is added.', 'Close early'))) return; const r = A.emiClose(el.dataset.id); toast(r.error || 'Plan closed', !!r.error); };
acts.emiDel = async el => { if (!(await ask('Delete this EMI plan? The purchase stays as a normal card expense.', 'Delete', true))) return; const r = A.emiDelete(el.dataset.id); toast(r.error || 'Plan deleted', !!r.error); };
const linkedRows = id => { const tx = list('tx').filter(t => t.link === id && t.kind !== 'fee').sort(byDateDesc); return '<div class="rows">' + (tx.map(t => txRow(t)).join('') || '<div class="empty">None</div>') + '</div>'; };
acts.saving = el => { const c = el.dataset.coll, id = el.dataset.id;
  sheet(nm(c, id), '', { render: () => { const d = get(c, id), s = getD()[c][id]; if (!d) return '';
    return '<div class="two"><div class="k"><div class="l">Principal</div><div class="v">' + money(s.principal) + '</div></div><div class="k"><div class="l">Rate</div><div class="v">' + h(d.rate || 0) + '%</div></div></div><div class="card">' + kv('Bank', h(d.bank || '—')) + kv('Opened', niceDate(d.opened)) + kv('Maturity', d.maturity ? niceDate(d.maturity) : '—') + (c === 'fdr' || s.interest ? kv('Interest received', money(s.interest), 'pos') : '') + kv('Status', s.status) + '</div>' +
      (s.status === 'Active' ? '<div class="bar noprint"><button class="btn p" data-a="addEntry" data-type="deposit_withdrawal" data-link="' + h(id) + '">' + (c === 'fdr' ? 'Encash' : 'Withdraw') + '</button>' + '<button class="btn" data-a="addEntry" data-type="fdr_interest" data-link="' + h(id) + '">Record interest</button></div>' : '') + '<div class="sec">Entries</div>' + linkedRows(id); } }); };
acts.loan = el => { const id = el.dataset.id;
  sheet(nm('loan', id), '', { render: () => { const l = get('loan', id), s = getD().loan[id]; if (!l) return ''; const left = r2(num(l.amount) - s.paid);
    return '<div class="two"><div class="k"><div class="l">' + (l.type === 'given' ? 'They still owe you' : 'You still owe') + '</div><div class="v ' + (l.type === 'given' ? 'pos' : 'neg') + '">' + money(left) + '</div></div><div class="k"><div class="l">Loan</div><div class="v">' + money(l.amount) + '</div></div></div><div class="card">' + kv('Person', h(nm('ppl', l.person))) + kv('Date', niceDate(l.date)) + kv('Due', l.due ? niceDate(l.due) : '—') + kv('Repaid', money(s.paid)) + kv('Status', s.status) + '</div>' +
      (s.status === 'Active' ? '<div class="bar noprint"><button class="btn p" data-a="addEntry" data-type="' + (l.type === 'given' ? 'loan_repay_received' : 'loan_repay_paid') + '" data-link="' + h(id) + '">Record repayment</button></div>' : '') + '<div class="sec">Entries</div>' + linkedRows(id); } }); };

// ---------------------------------------------------------------- Debts & Credits (people and organisations)
// After the balance with each one is worked out: someone who owes you is a Credit, someone you owe is a Debt.
// Part 1: the open balances under three tabs (All · Debts · Credits), the largest first. Part 2: everyone, by name.
let pplTab = 'all', pplQ = '';
// Debts & Credits: the balances at the top are for everyone. Only the list of people under them has tabs — Person,
// Business, Organization (the type chosen in the person's form; the open tab is remembered on the device).
const KINDS = [['Individual', 'Person'], ['Business', 'Business'], ['Organization', 'Organization']], kindOf = p => (p.type === 'Business' || p.type === 'Organization' ? p.type : 'Individual');
const pplKind = () => { try { const k = localStorage.getItem('dh_pkind'); return k === 'Business' || k === 'Organization' ? k : 'Individual'; } catch (e) { return 'Individual'; } };
const PTYPE = { Individual: 'Person', Business: 'Business', Organization: 'Organization' };
const pav = p => '<div class="av" style="background:' + h(p.color || '#059669') + '">' + h(p.name.charAt(0).toUpperCase()) + '</div>', psub = p => h(PTYPE[p.type] || p.type || '') + (p.contact ? ' · ' + h(p.contact) : '');
// one person with where the balance stands, in two parts like an entry. x: {p, recv, pay, net} — net above zero means they owe you
export const partyRow = x => '<button class="row tx' + (x.net > 0 ? ' t-in' : x.net < 0 ? ' t-out' : '') + '" data-a="party" data-id="' + h(x.p.id) + '">' + pav(x.p) + '<div class="m"><div class="t">' + h(x.p.name) + '</div><div class="d">' + psub(x.p) + '</div>' + (x.recv > 0 && x.pay > 0 ? '<div class="x"><span class="tag g">owes you ' + money(x.recv) + '</span><span class="tag rd">you owe ' + money(x.pay) + '</span></div>' : '') + '</div>' +
  '<div class="a"><span class="' + (x.net > 0 ? 'pos' : x.net < 0 ? 'neg' : 'mut') + '">' + money(Math.abs(x.net)) + '</span><small class="dt">' + (x.net > 0 ? 'owes you' : x.net < 0 ? 'you owe' : 'settled') + '</small></div></button>';
// (ledger.owed: a loan stays apart from the dues — a payment beyond the dues shows as a credit of its own, not as a smaller loan)
export const partyBal = D => list('ppl').map(p => { const o = owed(D.ppl[p.id]); return { p, recv: o.recv, pay: o.pay, net: o.net }; });
// an account as a card in two parts: the name on a light tint of its own colour, the amount at the right; the ৳ value of a foreign balance is the note under it
export const accCard = (a, bal, B) => { const c = a.cur || 'BDT';
  return '<div class="kw"><button class="card tap ac' + (a.st === 'Inactive' ? ' rev' : '') + '" data-a="acc" data-id="' + h(a.id) + '" style="--c:' + accColor(a) + '"><span class="an">' + accIco(a) + '<span><b>' + h(a.name) + '</b><small>' + h(ACC_KIND[a.type] || a.type) + (a.st === 'Inactive' ? ' · hidden' : '') + '</small></span></span>' +
    '<span class="aa"><b class="' + (bal < 0 ? 'neg' : '') + '">' + units(bal, symOf(B, c).trim()) + '</b></span></button>' + (c !== 'BDT' ? '<div class="kn">≈ ' + money(bal * rateOf(B, c)) + '</div>' : '') + '</div>'; };
pages.people = { title: 'Debts & Credits', render() {
  const D = getD(), q = pplQ.trim().toLowerCase(), hit = x => !q || (x.p.name + ' ' + (x.p.contact || '')).toLowerCase().indexOf(q) >= 0;
  const all = partyBal(D), kind = pplKind(), pos = kind === 'Individual' ? 'l' : kind === 'Organization' ? 'r' : 'm';
  const rec = all.reduce((a, x) => a + Math.max(0, x.net), 0), pay = all.reduce((a, x) => a + Math.max(0, -x.net), 0), open = all.filter(x => x.net !== 0), credits = open.filter(x => x.net > 0), debts = open.filter(x => x.net < 0);
  const shown = (pplTab === 'credits' ? credits : pplTab === 'debts' ? debts : open).filter(hit).sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.p.name.localeCompare(b.p.name));
  const av = pav, sub = psub, balRow = partyRow;
  const tab = (key, label, n) => '<button class="chip' + (pplTab === key ? ' on' : '') + '" data-a="pplTab" data-t="' + key + '">' + label + ' · ' + n + '</button>';
  const kt = k => '<button class="qtab' + (kind === k[0] ? ' on' : '') + '" role="tab" id="pk-' + k[0] + '" aria-selected="' + (kind === k[0]) + '" aria-controls="ppanel" data-a="pplKind" data-t="' + k[0] + '"><span>' + k[1] + '</span><small>' + all.filter(x => kindOf(x.p) === k[0]).length + '</small></button>';
  const mine = all.filter(x => kindOf(x.p) === kind).filter(hit).sort((a, b) => a.p.name.localeCompare(b.p.name)), who = kind === 'Business' ? 'business' : kind === 'Organization' ? 'organization' : 'person';
  return '<div class="bar noprint"><button class="btn p" data-a="addPerson">+ ' + PTYPE[kind] + '</button><label class="find">' + ic('search', 17, 2) + '<input class="in" type="search" placeholder="Search name or phone" value="' + h(pplQ) + '" data-i="pplQ" data-keep="pplq" autocomplete="off" aria-label="Search people"></label></div>' +
    '<div class="grid">' + kpi('Credits (পাওনা)', money(rec), 'pos', 'owed to you') + kpi('Debts (দেনা)', money(pay), 'neg', 'you owe') + kpi('Net', money(rec - pay), rec - pay >= 0 ? 'pos' : 'neg') + '</div>' +
    '<div class="chips" style="margin-bottom:10px">' + tab('all', 'All', open.length) + tab('debts', 'Debts', debts.length) + tab('credits', 'Credits', credits.length) + '</div>' +
    '<div class="card"><div class="rows">' + (shown.map(balRow).join('') || '<div class="empty">' + (q ? 'No one matches “' + h(pplQ.trim()) + '” here' : pplTab === 'debts' ? 'You owe nobody.' : pplTab === 'credits' ? 'Nobody owes you.' : 'No open balance — nobody owes you and you owe nobody.') + '</div>') + '</div></div>' +
    '<div class="sec"><span>People</span><span class="sm mut" style="font-weight:400">' + all.length + '</span></div>' +
    '<div class="qs pt" data-t="' + pos + '"><div class="qtabs" role="tablist" aria-label="Persons, businesses, organizations">' + KINDS.map(kt).join('') + '</div>' +
    '<div class="card qp" id="ppanel" role="tabpanel" aria-labelledby="pk-' + kind + '"><div class="rows">' + (mine.map(x => '<button class="row" data-a="party" data-id="' + h(x.p.id) + '">' + av(x.p) + '<div class="m"><div class="t">' + h(x.p.name) + '</div><div class="d">' + sub(x.p) + '</div></div><div class="a ' + (x.net > 0 ? 'pos' : x.net < 0 ? 'neg' : 'mut') + '">' + money(Math.abs(x.net)) + '<small>' + (x.net > 0 ? 'owes you' : x.net < 0 ? 'you owe' : 'settled') + '</small></div></button>').join('') ||
      '<div class="empty">' + (q ? 'No ' + who + ' matches “' + h(pplQ.trim()) + '”' : kind === 'Individual' ? 'No persons yet. Add the people you deal with.' : 'No ' + who + ' yet. Add one with “+ ' + PTYPE[kind] + '” — or open someone from the Person tab and change the type.') + '</div>') + '</div></div></div>';
} };
acts.pplKind = el => { const key = KINDS.some(k => k[0] === el.dataset.t) ? el.dataset.t : 'Individual', kb = el.matches(':focus-visible'); try { localStorage.setItem('dh_pkind', key); } catch (e) { /* ignore */ } render(); const b = document.getElementById('pk-' + key); if (b && kb) b.focus(); };
acts.pplTab = el => { pplTab = el.dataset.t; render(); };
inputs.pplQ = el => { pplQ = el.value; render(); };
acts.addPerson = () => personForm('', null, '', pplKind());
acts.editPerson = el => personForm('', null, el.dataset.id);
acts.setoff = el => setoffForm(el.dataset.id);
acts.settle = async el => { const id = el.dataset.id; if (!(await ask('Net settle ' + nm('ppl', id) + '?\nWhat they owe you is set off against what you owe them.', 'Settle'))) return; const r = A.settleNet(id); toast(r.error || 'Settled ' + money(r.amount), !!r.error); };
acts.party = el => {
  const id = el.dataset.id;
  sheet(nm('ppl', id), '', { render: () => {
    const B = S.B, D = getD(), p = get('ppl', id); if (!p) return '<div class="empty">Deleted</div>';
    const s = standing(B, D, id), rows = personStatement(B, D, id).reverse();      // the statement, the newest entry first
    const q = h(id);
    return '<div class="two"><div class="k"><div class="l">Receivable (পাওনা)</div><div class="v pos">' + money(s.recv) + '</div></div><div class="k"><div class="l">Payable (দেনা)</div><div class="v neg">' + money(s.pay) + '</div></div></div>' +
      '<div class="note ' + (s.net >= 0 ? 'g' : 'r') + '" style="text-align:center"><div style="font-size:20px;font-weight:700">' + money(Math.abs(s.net)) + '</div>' + (s.net > 0 ? h(p.name) + ' owes you (আপনার পাওনা)' : s.net < 0 ? 'You owe ' + h(p.name) + ' (আপনার দেনা)' : 'Settled (মিটে গেছে)') + '</div>' +
      '<div class="bar noprint"><button class="btn p" data-a="addEntry" data-type="receive_payment" data-person="' + q + '">Receive (পেলাম)</button><button class="btn" data-a="addEntry" data-type="make_payment" data-person="' + q + '">Pay (দিলাম)</button><button class="btn" data-a="addEntry" data-type="add_receivable" data-person="' + q + '">Add due</button><button class="btn" data-a="addEntry" data-type="add_payable" data-person="' + q + '">I owe</button>' +
      (s.recv > 0 && s.pay > 0 ? '<button class="btn" data-a="setoff" data-id="' + q + '">Set off</button>' : '') + '<button class="btn" data-a="sharePerson" data-id="' + q + '">' + ic('share', 16, 2) + 'Share</button><button class="btn s" data-a="editPerson" data-id="' + q + '">Edit</button><button class="btn s d" data-a="delMaster" data-coll="ppl" data-id="' + q + '">Delete</button></div>' +
      // open loans: each opens the loan, where its repayment is recorded (Receive / Pay above are payments — they do not lower a loan)
      (s.loans.length ? '<div class="card"><div class="rows">' + s.loans.map(l => '<button class="row" data-a="loan" data-id="' + h(l.id) + '">' + ico('loan', 'vi') + '<div class="m"><div class="t">' + h(l.name) + '</div><div class="d">' + (l.type === 'given' ? 'Loan you gave' : 'Loan you took') + ' · tap to record a repayment</div></div><div class="a ' + (l.type === 'given' ? 'pos' : 'neg') + '">' + money(l.left) + '<small>left</small></div></button>').join('') + '</div>' +
        '<div class="hint">A payment is not a loan: Receive / Pay never change a loan. Tap the loan to record its repayment.</div></div>' : '') +
      '<div class="sec">হিসাবের খাতা — statement (' + rows.length + ')</div><div class="rows">' + (rows.map(x => { const ch = r2(x.dA - x.dL), icon = ICON[x.t.type] || ['book', 'n'];     // ch: how this entry moved the balance (+ they owe more / you owe less)
        return '<button class="row tx' + (ch > 0 ? ' t-in' : ch < 0 ? ' t-out' : '') + '" data-a="tx" data-id="' + h(x.t.id) + '">' + ico(icon[0], icon[1]) + '<div class="m"><div class="t">' + h(x.t.desc || typeLabel(x.t.type)) + '</div><div class="d">' + h(typeLabel(x.t.type)) + (x.dA ? ' · receivable ' + (x.dA > 0 ? '+' : '') + money(x.dA) : '') + (x.dL ? ' · payable ' + (x.dL > 0 ? '+' : '') + money(x.dL) : '') + '</div>' +
          '<div class="x">' + (x.over > 0.004 ? '<span class="tag o">' + money(x.over) + (x.over < Math.abs(num(x.t.amt)) - 0.004 ? ' beyond the dues' : ' not from dues') + ' · a payment, not a loan</span>' : '') + '<span class="tag ' + (x.net > 0 ? 'g' : x.net < 0 ? 'rd' : '') + '">' + (x.net > 0 ? 'owes you ' + money(x.net) : x.net < 0 ? 'you owe ' + money(-x.net) : 'settled') + '</span></div></div>' +
          '<div class="a"><span class="' + (ch > 0 ? 'pos' : ch < 0 ? 'neg' : 'mut') + '">' + (ch ? (ch > 0 ? '+' : '−') + money(Math.abs(ch)) : money(Math.abs(num(x.t.amt)))) + '</span><small class="dt">' + shortDate(x.t.date) + ' ' + x.t.date.slice(0, 4) + '</small></div></button>'; }).join('') || '<div class="empty">No entries with ' + h(p.name) + '</div>') + '</div>';
  } });
};
