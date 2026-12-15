// Daily Hishab — pages: Shopping List, Investments, Projects, Reports, Income Tax, Categories.
import { S, get, list, getD, setting } from './store.js';
import * as A from './actions.js';
import { pages, acts, inputs, h, sheet, ask, form, toast, render, kpi, kv, breakdown, periodBar, range, paged, softNext, $, choose, ico, ic, hue, bcard } from './ui.js';
import { balances, periodSummary, incomeRows, expenseRows, projectTotals, unassignedCosts, taxNet, accCur, symOf, rateOf, currencies, typeLabel, isLive, INCOME_TYPES, EXPENSE_TYPES, NO_CASH, INV_TYPES, srcLabel, owed } from './ledger.js';
import { EMI_MONTHS, installment, firstBill, cardOverview } from './cards.js';
import { curFYStart, fyLabel } from './tax.js';
import { HEADS, taxCalc, taxReport, taxReportHtml, taxReportFile, REPORT_CSS } from './taxreport.js';
import { num, r2, money, units, today, niceDate, shortDate, byDateDesc, parseAmount, dateRange, isDate, MAIN } from './util.js';
import { accOpts, personOpts, prjOpts, catOpts, subOpts, personForm, projectForm, investmentForm, categoryForm, accountForm, quickCat, catAdd } from './form.js';
import { nm, txRow, qs, partyRow, partyBal, accCard } from './pages.js';
import * as ads from './ads.js';
import { shopSaved } from './share.js';
import { workbook } from './xlsx.js';
import { dataSheets, reportSheet } from './export.js';

const card = (title, body, extra) => '<div class="card"><h3><span>' + title + '</span>' + (extra || '') + '</h3>' + body + '</div>';

// ---------------------------------------------------------------- Shopping List
// Write the list at home → tick and price at the shop → Checkout turns each item into an expense (or a credit purchase).
pages.shopping = { title: 'Shopping List', render() {
  const items = list('shop').filter(i => i.st !== 'P').sort((a, b) => num(a.sort) - num(b.sort));
  const ready = items.filter(i => A.shopStatus(i) === 'READY'), total = ready.reduce((a, i) => a + num(i.price), 0), hist = list('shopb').length;
  const sel = (act, id, text, ph) => '<button type="button" class="in sel' + (text ? '' : ' ph') + '" data-a="' + act + '" data-id="' + id + '"><span>' + h(text || ph) + '</span></button>';
  const row = i => { const st = A.shopStatus(i), q = h(i.id);
    return '<div class="si' + (st === 'READY' ? ' rdy' : '') + '" data-item="' + q + '"><div class="top"><input type="checkbox" data-c="shopChk" data-id="' + q + '"' + (i.checked ? ' checked' : '') + ' aria-label="Bought"><input class="nm" value="' + h(i.name) + '" data-c="shopName" data-id="' + q + '" aria-label="Item">' +
      (i.qty && !i.checked ? '<span class="tag">' + h(i.qty) + '</span>' : '') + '<button class="del" data-a="shopDel" data-id="' + q + '" aria-label="Delete">✕</button></div>' +
      '<input class="nt" placeholder="Add a note (brand, size, which shop…)" maxlength="200" value="' + h(i.note || '') + '" data-c="shopNote" data-id="' + q + '" aria-label="Note for ' + h(i.name) + '">' +
      (i.checked ? '<div class="more"><input class="in" placeholder="Qty (5 kg)" value="' + h(i.qty || '') + '" data-c="shopQty" data-id="' + q + '"><input class="in" inputmode="decimal" placeholder="Price" value="' + h(i.price || '') + '" data-c="shopPrice" data-id="' + q + '">' +
        sel('shopCat', q, nm('cat', i.cat), 'Category…') + sel('shopSub', q, nm('cat', i.sub), 'Sub-category…') + '</div>' +
        '<div class="hint"' + (st === 'SELECTED' ? '' : ' hidden') + '>Enter the price and category to check out.</div>' : '') + '</div>'; };
  return '<div class="shop-add"><input class="in" id="shopNew" placeholder="Add item… (e.g. Rice 5 kg)" data-keep="shopnew" enterkeyhint="done"><button class="btn p" data-a="shopAdd">+ Add</button></div>' +
    (items.map(row).join('') || '<div class="empty">Your list is empty. Add what you need to buy.</div>') +
    '<div class="bar" style="margin-top:12px"><button class="btn" data-a="shopHist">🧾 Shopping history' + (hist ? ' (' + hist + ')' : '') + '</button></div>' +
    '<div id="cobar">' + cobar(ready, total) + '</div>';
},
  // while a name, quantity or price is being typed: touch up the row and the checkout bar, rebuild nothing
  soft(main) {
    const ready = []; list('shop').filter(i => i.st !== 'P').forEach(i => { const st = A.shopStatus(i), row = main.querySelector('.si[data-item="' + CSS.escape(i.id) + '"]'); if (st === 'READY') ready.push(i);
      if (row) { row.classList.toggle('rdy', st === 'READY'); const hint = row.querySelector('.hint'); if (hint) hint.hidden = st !== 'SELECTED'; } });
    const bar = main.querySelector('#cobar'); if (bar) bar.innerHTML = cobar(ready, ready.reduce((a, i) => a + num(i.price), 0));
  } };
const cobar = (ready, total) => (ready.length ? '<div class="cobar"><div class="m"><b>' + ready.length + ' item' + (ready.length > 1 ? 's' : '') + ' · ' + money(total) + '</b><small>ticked, priced and categorised</small></div><button class="btn" data-a="shopOut">Checkout</button></div>' : '');
function addShop() { const el = $('#shopNew'), name = el.value.trim(); if (!name) { el.focus(); return; }
  el.value = ''; el.focus();                                  // the box is free for the next item at once
  const r = A.shopAdd(name, ''); if (r.error) { el.value = name; toast(r.error, true); return; }
  const last = list('shop').filter(i => i.st === 'P' && i.cat && i.name.toLowerCase() === name.toLowerCase()).sort((a, b) => (a.purchasedAt < b.purchasedAt ? 1 : -1))[0];
  if (last) A.shopUpdate(r.item.id, { cat: last.cat, sub: last.sub }); }
acts.shopAdd = addShop;
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'shopNew') { e.preventDefault(); addShop(); } });
const shopUp = (el, p) => { const r = A.shopUpdate(el.dataset.id, p); if (r.error) { toast(r.error, true); render(); } };
const shopSoft = (el, p) => { softNext(); shopUp(el, p); };
inputs.shopChk = el => shopUp(el, { checked: el.checked }); inputs.shopName = el => shopSoft(el, { name: el.value }); inputs.shopQty = el => shopSoft(el, { qty: el.value });
inputs.shopPrice = el => shopSoft(el, { price: el.value.trim() === '' ? '' : parseAmount(el.value) }); inputs.shopNote = el => shopSoft(el, { note: el.value });
// Category / Sub-category of an item: a list to search, with "+ Add" for a name that is not there yet
acts.shopCat = el => { const it = get('shop', el.dataset.id); if (!it) return;
  choose({ title: 'Category — ' + it.name, cur: it.cat, ph: 'Search categories', items: () => catOpts('expense'), add: { label: '+ Add Category', fn: (x, done) => quickCat('expense', '', x, done) }, onPick: id => shopUp(el, { cat: id }) }); };
acts.shopSub = el => { const it = get('shop', el.dataset.id); if (!it) return;
  choose({ title: 'Sub-category — ' + it.name, cur: it.sub, none: '— None —', ph: 'Search sub-categories', items: () => subOpts('expense', it.cat),
    add: { label: '+ Add Sub-Category', fn: (x, done) => quickCat('expense', (get('shop', it.id) || {}).cat || null, x, done) }, onPick: id => shopUp(el, { sub: id }) }); };
acts.shopDel = el => { const r = A.shopDelete(el.dataset.id); if (r.error) toast(r.error, true); };
acts.shopOut = () => {
  const B = S.B, ids = list('shop').filter(i => A.shopStatus(i) === 'READY').sort((a, b) => num(a.sort) - num(b.sort)).map(i => i.id); if (!ids.length) return;
  const isCard = v => { const a = get('acc', v.acc); return !!a && a.type === 'cc' && (a.cur || 'BDT') === 'BDT'; }, sym = c => symOf(B, c).trim();
  const raw = v => ({ itemIds: ids, type: v.type, date: v.date, cur: v.cur, rate: v.rate, discount: v.discount, discountType: v.dType, paid: v.paid, person: v.person, acc: v.type === 'credit' ? '' : v.acc, fee: 0, feeCat: v.feeCat, prj: v.prj, ref: v.ref, note: v.note, emi: null });
  // a fee typed as a percent is taken on what is paid now (the total; for a part payment, the part paid); the EMI processing fee on the total
  const base = v => { const r0 = A.shopCheckout(raw(v), false); return r0.ok ? r0.summary : null; };
  const feeOf = v => { if (!v.feeOn || v.type === 'credit') return 0; if (v.feeType !== 'pct') return num(v.fee); const s0 = base(v); return s0 ? r2((v.type === 'partial' ? s0.paid : s0.total) * num(v.fee) / 100) : 0; };
  const emiFee = v => { if (v.efeeType !== 'pct') return num(v.efee); const s0 = base(v); return s0 ? r2(s0.totalBdt * num(v.efee) / 100) : 0; };
  const spec = v => Object.assign(raw(v), { fee: feeOf(v), emi: v.emiOn && isCard(v) && v.type === 'paid' ? { months: v.months, rate: num(v.erate), fee: emiFee(v) } : null });
  form({ title: 'Checkout — ' + ids.length + ' item' + (ids.length > 1 ? 's' : ''), submit: 'Confirm & Save', batch: null,
    values: { type: 'paid', date: today(), cur: 'BDT', rate: '', dType: 'amount', discount: '', paid: '', acc: '', person: '', emiOn: false, months: '6', erate: '', efeeType: 'amt', efee: '', feeOn: false, feeType: 'amt', fee: '', feeCat: (list('cat').find(c => c.name === A.FEE_CAT && c.type === 'expense') || {}).id || '', prj: '', ref: '', note: '', bid: '' },
    fields: [
      { k: 'type', label: 'How did you pay?', type: 'seg', opts: [['paid', 'Fully paid'], ['partial', 'Partly paid'], ['credit', 'On credit (বাকি)']] },
      { k: 'date', label: 'Purchase date', type: 'date', half: true, req: true },
      { k: 'cur', label: 'Prices are in', type: 'select', half: true, opts: () => [['BDT', MAIN.sym.trim() + ' ' + MAIN.code]].concat(currencies(B).map(c => [c.code, c.symbol + ' ' + c.code])) },
      { k: 'rate', label: v => '1 ' + v.cur + ' = ' + MAIN.sym.trim(), type: 'num', half: true, show: v => v.cur !== 'BDT', req: true },
      { k: 'dType', label: 'Discount', type: 'seg', half: true, opts: v => [['amount', sym(v.cur)], ['percent', '%']] }, { k: 'discount', label: 'Discount value', type: 'num', half: true, ph: '0' },
      { k: 'paid', label: v => 'Paid now (' + sym(v.cur) + ')', type: 'num', show: v => v.type === 'partial', req: true },
      { k: 'acc', label: 'Paid from', type: 'pick', show: v => v.type !== 'credit', req: true, opts: () => accOpts(), add: { label: '+ Add account', fn: (x, v, done) => accountForm(done) },
        hint: v => { if (!isCard(v)) return ''; const c = cardOverview(B, getD(), today()).find(x => x.id === v.acc); return c && c.limit ? 'Available credit: <b>' + money(c.available) + '</b>' : ''; } },
      { k: 'person', label: v => (v.type === 'paid' ? 'Bought from (optional)' : 'Bought from — the due is recorded against them'), type: 'pick', none: '— None —', req: v => v.type !== 'paid', opts: personOpts, add: { label: '+ Add person / shop', fn: (x, v, done) => personForm(x, done) } },
      { k: 'emiOn', type: 'check', text: 'Pay in instalments (EMI)', show: v => v.type === 'paid' && isCard(v) && v.cur === 'BDT' },
      { k: 'months', label: 'Months', type: 'seg', opts: EMI_MONTHS.map(m => [String(m), String(m)]), show: v => v.emiOn && v.type === 'paid' && isCard(v) },
      { k: 'erate', label: 'Interest % a year (0 = no-cost)', type: 'num', ph: '0', show: v => v.emiOn && v.type === 'paid' && isCard(v) },
      { k: 'efeeType', label: 'Processing fee as', type: 'seg', half: true, opts: [['amt', 'Amount'], ['pct', 'Percent %']], show: v => v.emiOn && v.type === 'paid' && isCard(v) }, { k: 'efee', label: v => (v.efeeType === 'pct' ? 'Processing fee (%)' : 'Processing fee (' + MAIN.sym.trim() + ')'), type: 'num', half: true, ph: '0', show: v => v.emiOn && v.type === 'paid' && isCard(v), hint: v => (v.efeeType === 'pct' && emiFee(v) ? 'Fee = <b>' + money(emiFee(v)) + '</b>' : '') },
      { k: 'feeOn', type: 'check', text: 'Add a service fee', show: v => v.type !== 'credit' }, { k: 'feeType', label: 'Fee as', type: 'seg', half: true, opts: [['amt', 'Amount'], ['pct', 'Percent %']], show: v => v.feeOn && v.type !== 'credit' },
      { k: 'fee', label: v => (v.feeType === 'pct' ? 'Fee (%)' : 'Fee (' + sym(v.cur) + ')'), type: 'num', half: true, show: v => v.feeOn && v.type !== 'credit', hint: v => (v.feeType === 'pct' && feeOf(v) ? 'Fee = <b>' + units(feeOf(v), sym(v.cur)) + '</b>' : '') },
      { k: 'feeCat', label: 'Fee category', type: 'pick', show: v => v.feeOn && v.type !== 'credit', opts: () => catOpts('expense'), add: catAdd('expense') },
      { k: 'prj', label: 'Project (optional)', type: 'pick', none: '— None —', half: true, show: () => list('prj').length > 0, opts: prjOpts }, { k: 'ref', label: 'Reference (optional)', half: true }, { k: 'note', label: 'Notes (optional)' },
      { k: 'sum', type: 'html', html: v => { const r = A.shopCheckout(spec(v), false); if (r.error) return '<div class="note">' + h(r.error) + '</div>'; const s = r.summary, f = x => (s.cur === 'BDT' ? money(x) : units(x, sym(s.cur)));
        let x = '<div class="card" style="background:var(--sa);box-shadow:none;margin:0"><h3>Summary — please check</h3>' + s.rows.map(w => kv(h(w.x.name) + (w.disc ? ' <span class="sm mut">(−' + f(w.disc) + ')</span>' : '') + (w.x.note ? '<br><span class="sm mut">' + h(w.x.note) + '</span>' : ''), f(w.net))).join('') + (s.disc ? kv('Discount', '−' + f(s.disc), 'pos') : '') + kv('Total', f(s.total) + (s.cur !== 'BDT' ? ' = ' + money(s.totalBdt) : ''), 'tot') +
          (v.type !== 'credit' ? kv('Leaves ' + h(nm('acc', v.acc) || 'the account'), (accCur(B, v.acc || '') !== 'BDT' ? f(s.paid + s.fee) : money(s.paidBdt + s.feeBdt)) + (s.fee ? ' (incl. fee)' : ''), 'neg') : '') + (s.dueBdt ? kv('Owed to ' + h(nm('ppl', v.person) || '…') + ' (বাকি)', money(s.dueBdt), 'neg') : '');
        if (v.emiOn && v.type === 'paid' && isCard(v)) { const n = +v.months, inst = installment(s.totalBdt, n, num(v.erate)), fb = firstBill(v.date, get('acc', v.acc).sday); x += kv('EMI each month × ' + n, money(inst)) + kv('First bill', niceDate(fb.date)) + kv('Total interest', money(Math.max(0, r2(inst * n - s.totalBdt)))); }
        return x + '</div>'; } }],
    onChange: (v, F, k) => { if (k === 'cur' && v.cur !== 'BDT' && !num(v.rate)) F.set('rate', rateOf(B, v.cur) || ''); if (k === 'acc' && v.acc) { const c = accCur(B, v.acc); if (c !== 'BDT' && v.cur !== c) { v.cur = c; F.set('rate', rateOf(B, c) || ''); } } },
    onSubmit: (v, F) => { if (v.feeOn && v.type !== 'credit' && v.feeType === 'pct' && !(num(v.fee) > 0 && num(v.fee) < 100)) return 'Enter the fee percent (more than 0, less than 100)';
      if (v.emiOn && v.efeeType === 'pct' && num(v.efee) >= 100) return 'The processing fee percent must be less than 100';
      if (!v.bid) v.bid = 'B' + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 46656).toString(36).toUpperCase(); const r = A.shopCheckout(Object.assign(spec(v), { batchId: v.bid }), true); if (r.error) return r.error;
      F.close(); toast(r.emiNote ? 'Saved, but the EMI plan was not created: ' + r.emiNote : 'Purchase saved ✓', !!r.emiNote);
      // the receipt of the purchase, ready to share (its sheet does not hold back the ad that follows an entry)
      ads.afterEntry(() => !!document.querySelector('#layers .layer:not(.shdone)')); if (r.batchId) shopSaved(r.batchId); } });
};
// Shopping history shows each purchase as its entries stand now (A.shopBatchView): an edited price is followed, a reversed item is struck out
acts.shopHist = () => sheet('Shopping history', '', { render: () => { const bs = list('shopb').sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.at < b.at ? 1 : -1)));
  return bs.map(b => { const v = A.shopBatchView(b.id), n = v.items.length || v.count;
    return '<div class="card"><h3><span>' + niceDate(b.date) + ' · ' + n + ' item' + (n > 1 ? 's' : '') + '</span><span>' + (v.allReversed ? '<span class="tag rd">Reversed</span>' : money(v.total)) + ' <button class="btn s" style="margin-left:6px;vertical-align:middle" data-a="shareShop" data-id="' + h(b.id) + '" aria-label="Share this purchase">' + ic('share', 15, 2) + 'Share</button></span></h3><div class="sm mut" style="margin-bottom:6px">' +
      h([v.allReversed ? '' : v.type === 'paid' ? 'Fully paid' : v.type === 'credit' ? 'On credit' : 'Partly paid', nm('acc', b.acc), nm('ppl', b.person), v.due ? 'due ' + money(v.due) : '', v.disc ? 'discount ' + money(v.disc) : '', b.emi ? 'EMI' : ''].filter(Boolean).join(' · ')) + '</div>' +
      (v.changed ? '<div class="sm mut" style="margin-bottom:6px">' + (v.allReversed ? 'Every item of this purchase was reversed.' : 'Changed after the purchase — the figures here follow the entries.') + '</div>' : '') + '<div class="rows">' +
      v.items.map(i => '<button class="row' + (i.reversed ? ' rev' : '') + '" data-a="tx" data-id="' + h(i.txn) + '"><div class="m"><div class="t">' + h(i.name) + (i.qty ? ' <span class="tag">' + h(i.qty) + '</span>' : '') + '</div><div class="d">' + h(nm('cat', i.cat) + (i.sub ? ' › ' + nm('cat', i.sub) : '') + (i.note ? ' · ' + i.note : '')) + '</div>' +
        (i.reversed || i.edited ? '<div class="x">' + (i.reversed ? '<span class="tag rd">Reversed</span>' : '<span class="tag bl">Edited</span>') + '</div>' : '') + '</div><div class="a">' + (i.reversed ? '<span class="mut">—</span>' : money(i.price)) + '</div></button>').join('') + '</div></div>'; }).join('') || '<div class="empty">Nothing bought through the list yet.</div>'; } });
pages.investments = { title: 'Investments', render() {
  const D = getD(), inv = list('inv'); let tc = 0, tv = 0, tp = 0; inv.forEach(v => { const d = D.inv[v.id]; if (v.st !== 'Closed') { tc += d.cap; tv += d.cap + num(v.gain); } tp += d.profit; });
  const tx = D.live.filter(t => INV_TYPES.indexOf(t.type) >= 0);
  return '<div class="qa sm noprint">' + qs('plus', 'New', '#059669', 'data-a="addInv"', 'Add an investment') + qs('in', 'Put in', '#2563EB', 'data-a="addEntry" data-type="new_investment"', 'Put money in') + qs('trend', 'Profit', '#7C3AED', 'data-a="addEntry" data-type="profit_received"', 'Profit received') + qs('out', 'Take out', '#D97706', 'data-a="addEntry" data-type="capital_withdrawal"', 'Take money out') + '</div>' +
    '<div class="grid">' + kpi('Capital', money(tc)) + kpi('Valuation', money(tv)) + kpi('Profit received', money(tp), 'pos') + kpi('Gain', money(tv - tc), tv - tc >= 0 ? 'pos' : 'neg') + '</div><div class="grid x">' +
    (inv.sort((a, b) => D.inv[b.id].cap - D.inv[a.id].cap).map(v => { const d = D.inv[v.id], g = num(v.gain), roi = d.cap ? Math.round((d.profit + g) / d.cap * 1000) / 10 : 0;
      return bcard({ attrs: 'data-a="editInv" data-id="' + h(v.id) + '"', color: hue(v.name), icon: 'trend', name: h(v.name), tags: v.st === 'Closed' ? '<span class="tag">Closed</span>' + (D.invLoss[v.id] ? '<span class="tag rd">lost ' + money(D.invLoss[v.id].amount) + '</span>' : '') : '', amount: money(d.cap), label: D.invLoss[v.id] ? 'Capital lost' : 'Capital',
        info: [['Value', money(d.cap + g)], ['Profit', money(d.profit), 'pos'], ['Gain', money(g), g >= 0 ? 'pos' : 'neg'], ['ROI', roi + '%']], note: 'Tap the card for its entries, or to rename or close it' }); }).join('') || '<div class="empty">No investments yet</div>') + '</div>' +
    card('Investment entries', paged('inv', tx, t => txRow(t), 'No investment entries'));
} };
acts.addInv = () => investmentForm(''); acts.editInv = el => investmentForm('', null, el.dataset.id);

// ---------------------------------------------------------------- Projects (profit = the same figure Tax uses)
pages.projects = { title: 'Projects', render() {
  const r = range('prj'), P = projectTotals(S.B, getD(), r.from, r.to), prj = list('prj'); let ti = 0, tc = 0;      // income, costs and profit inside the chosen period
  const cards = prj.map(j => { const x = P[j.id] || { inc: 0, cost: 0, chg: 0 }, pr = x.inc - x.cost - x.chg; ti += x.inc; tc += x.cost + x.chg;
    return bcard({ attrs: 'data-a="prj" data-id="' + h(j.id) + '"', color: hue(j.name), icon: 'folder', name: h(j.name), tags: '<span class="tag ' + (j.st === 'Completed' ? '' : 'g') + '">' + h(j.st || 'Active') + '</span>', amount: money(pr), amountCls: pr >= 0 ? 'pos' : 'neg', label: 'Profit',
      info: [['Income', money(x.inc)], ['Costs', money(x.cost)]].concat(x.chg ? [['Charges', money(x.chg)]] : []), note: h(j.type || '') }); }).join('');
  return '<div class="bar noprint"><button class="btn p" data-a="addPrj">+ Project</button></div>' + periodBar('prj') + '<div class="grid">' + kpi('Project income', money(ti), 'pos') + kpi('Costs & charges', money(tc), 'neg') + kpi('Profit', money(ti - tc), ti - tc >= 0 ? 'pos' : 'neg') + kpi('Projects', prj.length) + '</div><div class="grid x">' + (cards || '<div class="empty">No projects yet. Add one, then choose it in Add Entry.</div>') + '</div>';
} };
acts.addPrj = () => projectForm(''); acts.editPrj = el => projectForm('', null, el.dataset.id);
acts.prj = el => { const id = el.dataset.id;
  sheet('📁 ' + nm('prj', id), '', { render: () => { const D = getD(), r = range('prj'), x = projectTotals(S.B, D, r.from, r.to)[id] || { inc: 0, cost: 0, chg: 0 }, tx = D.live.filter(t => D.prjOf(t) === id && t.type !== 'transfer' && t.date >= r.from && t.date <= r.to), pr = x.inc - x.cost - x.chg;
    return periodBar('prj') + '<div class="two"><div class="k"><div class="l">Profit</div><div class="v ' + (pr >= 0 ? 'pos' : 'neg') + '">' + money(pr) + '</div></div><div class="k"><div class="l">Entries</div><div class="v">' + tx.length + '</div></div></div><div class="card">' + kv('Income', money(x.inc), 'pos') + kv('Costs', money(x.cost), 'neg') + kv('Charges on its income', money(x.chg), 'neg') + kv('Profit', money(pr), 'tot') +
      '<div class="hint">A due booked for the project counts once: when booked, not again when it is paid.</div></div><div class="bar noprint"><button class="btn s" data-a="editPrj" data-id="' + h(id) + '">Edit</button><button class="btn s d" data-a="delMaster" data-coll="prj" data-id="' + h(id) + '">Delete</button></div><div class="rows">' + (tx.map(t => txRow(t)).join('') || '<div class="empty">No entries for this project in this period</div>') + '</div>'; } }); };

// ---------------------------------------------------------------- Reports
const REPORTS = [['inc', 'Income Report', 'in', 1, 'g'], ['exp', 'Expense Report', 'out', 1, 'rd'], ['pnl', 'Profit & Loss', 'chart', 1, 'vi'], ['cf', 'Cash Flow', 'swap', 1, 'bl'], ['txs', 'Entry Summary', 'book', 1, 'n'], ['bs', 'Balance Sheet', 'safe', 0, 'bl'], ['nw', 'Net Worth', 'wallet', 0, 'g'], ['rec', 'Receivable Report', 'in', 0, 'g'], ['pay', 'Payable Report', 'out', 0, 'o'],
  ['invr', 'Investment Report', 'trend', 0, 'g'], ['bud', 'Budget (this month)', 'tag', 0, 'o'], ['acc', 'Account Balances', 'bank', 0, ''], ['ps', 'Party Balances', 'users', 0, 'vi']];
pages.reports = { title: 'Reports', gate: go => ads.gate('reports', go), render() {
  const btn = r => '<button class="card tap" data-a="report" data-id="' + r[0] + '" style="display:flex;align-items:center;gap:12px">' + ico(r[2], r[4]) + '<b>' + r[1] + '</b></button>';
  return (A.isAdmin() ? '<div class="bar noprint"><button class="btn" data-a="xlsx">' + ic('sheet', 16, 2) + 'Export everything to Excel</button></div>' : '') + '<div class="sec" style="margin-top:0">For a period</div>' + periodBar('rpt') + '<div class="grid w">' + REPORTS.filter(r => r[3]).map(btn).join('') + '</div><div class="sec">As of today</div><div class="grid w">' + REPORTS.filter(r => !r[3]).map(btn).join('') + '</div>';
} };
const sumBy = (rows, key, valf) => { const m = {}; rows.forEach(x => { const k = key(x); m[k] = (m[k] || 0) + valf(x); }); return m; };
const listMap = (m, cls) => Object.keys(m).sort((a, b) => m[b] - m[a]).map(k => kv(h(k), typeof m[k] === 'number' && cls !== 'n' ? money(m[k]) : m[k], cls === 'n' ? '' : cls)).join('') || '<div class="empty">None</div>';
const two = (a, b) => '<div class="two"><div class="k"><div class="l">' + a[0] + '</div><div class="v ' + (a[2] || '') + '">' + a[1] + '</div></div>' + (b ? '<div class="k"><div class="l">' + b[0] + '</div><div class="v ' + (b[2] || '') + '">' + b[1] + '</div></div>' : '') + '</div>';
// rng: the period to work it out for ({from, to}); left out = the period chosen on the Reports page
function reportHtml(id, rng) {
  const B = S.B, D = getD(), r = rng || range('rpt'), inP = t => t.date >= r.from && t.date <= r.to, live = D.live.filter(inP), b = balances(B, D);
  const span = '<div class="sm mut" style="margin-bottom:10px">' + (r.from < '1900' ? 'All time' : niceDate(r.from) + ' – ' + niceDate(r.to > '9000' ? today() : r.to)) + '</div>', label = t => srcLabel(B, t);
  if (id === 'inc') { const I = incomeRows(B, D, r.from, r.to), m = sumBy(I.rows, x => label(x.t), x => x.amount); let tot = I.rows.reduce((a, x) => a + x.amount, 0), ch = 0; I.charges.forEach(c => { ch += c.amount; tot -= c.amount; if (c.kind === 'income') { const k = label(c.parent); if (m[k] !== undefined) m[k] = Math.max(0, m[k] - c.amount); } });
    let pt = 0; I.projects.forEach(p => { pt += p.profit; if (p.profit) m['Project profit — ' + p.name] = p.profit; }); tot += pt;
    return span + two(['Net income', money(tot), 'pos'], ['Charges deducted', money(ch), 'neg']) + (I.projects.length ? two(['Of which project net profit', money(pt), pt >= 0 ? 'pos' : 'neg']) : '') + card('By category', listMap(m, 'pos')) + (I.projects.length ? '<div class="note i">A project\'s own income is not listed as income; its net profit is.</div>' : ''); }
  if (id === 'exp') { const E = expenseRows(B, D, r.from, r.to, {}), m = sumBy(E, x => nm('cat', x.t.cat) || (x.pay || x.t.type === 'gift' ? typeLabel(x.t.type) : x.loss ? 'Losses (deposit, investment)' : 'Other'), x => x.amount), tot = E.reduce((a, x) => a + x.amount, 0), due = E.reduce((a, x) => a + x.due, 0), cardAmt = E.reduce((a, x) => a + (x.byCard ? x.amount : 0), 0);
    return span + two(['Total expense', money(tot), 'neg'], ['Categories', Object.keys(m).length]) + two(['Of which on credit (বাকি)', money(due)], ['Of which by credit card', money(cardAmt)]) + card('By category', listMap(m, 'neg')) + '<div class="note i">Project costs are not counted here; they are in each project (see Projects).</div>'; }
  if (id === 'pnl') { const p = periodSummary(B, D, r.from, r.to); let fees = 0; live.forEach(t => { if (t.kind === 'fee' && EXPENSE_TYPES.indexOf(t.type) >= 0 && !D.isIncomeCharge(t) && !D.prjOf(t)) fees += Math.abs(D.bdt(t)); });
    return span + '<div class="card">' + kv('Income (not for a project)', money(p.inc - p.prj + p.chg), 'pos') + kv('Less: charges on income', money(p.chg), 'neg') + kv('Project net profit', money(p.prj), p.prj >= 0 ? 'pos' : 'neg') + kv('Net income', money(p.inc), 'tot') + kv('Expense (not for a project)', money(p.exp), 'neg') + kv('· of which payments and bills', money(p.payExp)) + (p.loss ? kv('· of which losses (deposit, investment)', money(p.loss)) : '') + kv('· of which other fees', money(fees)) + kv('Net profit / loss', money(p.net), 'tot') + '</div>'; }
  if (id === 'cf') { const inM = {}, outM = {}; let ti = 0, to = 0; live.forEach(t => { if (t.type === 'transfer' || NO_CASH.indexOf(t.type) >= 0 || !t.acc) return; let a = D.bdt(t); if (t.type === 'credit_purchase') a = -num(t.paid); const k = typeLabel(t.type); if (a > 0) { ti += a; inM[k] = (inM[k] || 0) + a; } else if (a < 0) { to -= a; outM[k] = (outM[k] || 0) - a; } });
    return span + two(['Money in', money(ti), 'pos'], ['Money out', money(to), 'neg']) + two(['Net cash flow', money(ti - to), ti - to >= 0 ? 'pos' : 'neg']) + card('Inflows', listMap(inM, 'pos')) + card('Outflows', listMap(outM, 'neg')) + '<div class="note i">Transfers between your own accounts and dues with no cash are left out.</div>'; }
  if (id === 'txs') { const cnt = sumBy(live, t => typeLabel(t.type), () => 1); return span + two(['Live entries', live.length], ['Reversed', list('tx').filter(t => t.st === 'R' && inP(t)).length]) + card('By type', listMap(cnt, 'n')); }
  if (id === 'bs' || id === 'nw') { const assets = b.liquid + b.foreignBdt + b.inv + b.dep + b.fdr + b.rec + Math.max(0, b.cc), liab = b.pay + b.intPay + Math.max(0, -b.cc);
    const share = (label, v, of, color) => (v ? '<div class="bd"><div class="h"><span>' + label + '</span><span class="b">' + money(v) + ' <span class="mut" style="font-weight:400">· ' + (of > 0 ? Math.round(v / of * 100) : 0) + '%</span></span></div><div class="prog"><i style="width:' + (of > 0 ? Math.max(2, Math.min(100, Math.round(v / of * 100))) : 0) + '%;background:' + color + '"></i></div></div>' : '');
    return '<div class="total" style="margin:0 0 14px"><div class="l">' + (id === 'nw' ? 'Net worth' : 'Net equity') + ' · as of today</div><div class="v">' + money(assets - liab) + '</div><div class="l">Assets ' + money(assets) + ' − Liabilities ' + money(liab) + '</div></div>' +
      card('Assets', share('Cash, bank & mobile (' + MAIN.sym.trim() + ')', b.liquid, assets, '#059669') + share('Foreign wallets (≈' + MAIN.sym.trim() + ')', b.foreignBdt, assets, '#0891B2') + share('Investments (valuation)', b.inv, assets, '#7C3AED') + share('Deposits', b.dep, assets, '#2563EB') + share('FDR', b.fdr, assets, '#4F46E5') + share('Receivables', b.rec, assets, '#D97706') + (assets ? '' : '<div class="empty">None</div>') + kv('Total assets', money(assets), 'tot'), '<span class="pos">' + money(assets) + '</span>') +
      card('Liabilities', share('Payables', b.pay, liab, '#DC2626') + share('Credit cards', Math.max(0, -b.cc), liab, '#BE185D') + (b.intPay > 0.004 ? share('Interest to give away', b.intPay, liab, '#B45309') : '') + (liab ? '' : '<div class="empty">No liabilities</div>') + kv('Total liabilities', money(liab), 'tot'), '<span class="neg">' + money(liab) + '</span>'); }
  if (id === 'rec' || id === 'pay') { const f = id === 'rec' ? 'asset' : 'liab', rows = list('ppl').map(p => [p, owed(D.ppl[p.id])[f]]).filter(x => x[1] > 0).sort((a, c) => c[1] - a[1]), tot = rows.reduce((a, x) => a + x[1], 0);
    return two([id === 'rec' ? 'Total owed to you (পাওনা)' : 'Total you owe (দেনা)', money(tot), id === 'rec' ? 'pos' : 'neg'], [id === 'rec' ? 'People who owe you' : 'People you owe', rows.length]) +
      '<div class="rows">' + (rows.map(x => partyRow({ p: x[0], recv: id === 'rec' ? x[1] : 0, pay: id === 'rec' ? 0 : x[1], net: id === 'rec' ? x[1] : -x[1] })).join('') || '<div class="empty">None</div>') + '</div>'; }
  if (id === 'invr') { let tc = 0, tv = 0, tp = 0, rows = ''; list('inv').forEach(v => { const d = D.inv[v.id], closed = v.st === 'Closed'; if (!closed) { tc += d.cap; tv += d.cap + num(v.gain); } tp += d.profit; rows += kv(h(v.name) + (closed ? ' (closed)' : ''), closed ? (D.invLoss[v.id] ? 'lost ' + money(D.invLoss[v.id].amount) : '—') : money(d.cap) + ' → ' + money(d.cap + num(v.gain))); });
    return two(['Capital', money(tc)], ['Valuation', money(tv)]) + two(['Profit received', money(tp), 'pos'], ['Gain', money(tv - tc), tv - tc >= 0 ? 'pos' : 'neg']) + card('Portfolio', rows || '<div class="empty">None</div>'); }
  if (id === 'bud') { const m = dateRange('month'), sp = spentByCat(m.from, m.to), rows = list('cat').filter(c => c.type === 'expense' && num(c.budget) > 0).map(c => { const s = sp[c.id] || 0, pct = Math.round(s / c.budget * 100); return '<div class="bd"><div class="h"><span>' + h(c.name) + ' (' + pct + '%)</span><span class="b ' + (s > c.budget ? 'neg' : '') + '">' + money(s) + ' / ' + money(c.budget) + '</span></div><div class="prog"><i style="width:' + Math.min(100, pct) + '%;background:' + (s > c.budget ? 'var(--rd)' : 'var(--pr)') + '"></i></div></div>'; }).join('');
    return card('Budget vs actual — this month', rows || '<div class="empty">No budgets set. Open Categories, tap a category and enter a monthly budget.</div>'); }
  if (id === 'acc') { const accs = list('acc').filter(a => a.st !== 'Inactive' || D.acc[a.id]), isBdt = a => String(a.cur || 'BDT').toUpperCase() === 'BDT';
    const group = (title, f, total) => { const g = accs.filter(f).sort((x, y) => Math.abs(D.acc[y.id] || 0) * rateOf(B, y.cur || 'BDT') - Math.abs(D.acc[x.id] || 0) * rateOf(B, x.cur || 'BDT')); return g.length ? '<div class="sec"><span>' + title + '</span><span class="' + (total < 0 ? 'neg' : '') + '">' + money(total) + '</span></div><div class="stack">' + g.map(a => accCard(a, D.acc[a.id] || 0, B)).join('') + '</div>' : ''; };
    return two(['Available (' + MAIN.sym.trim() + ')', money(b.liquid)], ['Foreign wallets', '≈ ' + money(b.foreignBdt)]) + (b.cc ? two(['Credit card due', money(-b.cc), b.cc < 0 ? 'neg' : ''], ['Accounts', accs.length]) : '') +
      group('Cash, bank &amp; mobile', a => a.type !== 'cc' && isBdt(a), b.liquid) + group('Foreign wallets', a => a.type !== 'cc' && !isBdt(a), b.foreignBdt) + group('Credit cards', a => a.type === 'cc', b.cc) || '<div class="empty">No accounts yet</div>'; }
  // party balances: the totals, then everyone with an open balance (largest first), then the settled ones
  const P = partyBal(D).sort((x, y) => Math.abs(y.net) - Math.abs(x.net) || x.p.name.localeCompare(y.p.name)), open = P.filter(x => x.net !== 0), done = P.filter(x => x.net === 0), cr = open.reduce((s, x) => s + Math.max(0, x.net), 0), db = open.reduce((s, x) => s + Math.max(0, -x.net), 0);
  return two(['Credits (পাওনা)', money(cr), 'pos'], ['Debts (দেনা)', money(db), 'neg']) + '<div class="rows">' + (open.map(partyRow).join('') || '<div class="empty">No open balance</div>') + '</div>' + (done.length ? '<div class="sec"><span>Settled</span><span class="sm mut" style="font-weight:400">' + done.length + '</span></div><div class="rows">' + done.map(partyRow).join('') + '</div>' : '');
}
export function spentByCat(from, to) { const D = getD(), m = {}; expenseRows(S.B, D, from, to, {}).forEach(x => { if (x.t.cat) m[x.t.cat] = (m[x.t.cat] || 0) + x.amount; }); return m; }
acts.report = el => { const r = REPORTS.find(x => x[0] === el.dataset.id); sheet(r[1], '', { head: '<button class="btn s noprint" data-a="print">Print</button>', render: () => reportHtml(r[0]) }); };
acts.print = () => window.print();

// ---------------------------------------------------------------- Export everything to Excel
// One .xlsx file, made on the device: a tab for each part of the book (export.js → dataSheets) and a tab for each report,
// read off the report as it is drawn (reportHtml), so a figure in the file is the figure on the screen.
const XL_ABOUT = { Entries: 'Every entry, the newest first (reversed ones are marked)', Accounts: 'Each account and card with its balance', People: 'Debts and credits with each person', Loans: 'Loans given and taken, with what is left',
  'Deposits & FDR': 'Deposits (DPS / savings) and FDRs', Investments: 'Capital, valuation and profit of each investment', Projects: 'Income, costs and profit of each project', Categories: 'Categories, sub-categories and monthly budgets',
  Shopping: 'The shopping list and what was bought', 'EMI plans': 'Credit-card EMI plans' };
const XL_PERIODS = [['month', 'This month'], ['last_month', 'Last month'], ['year', 'This year'], ['last_year', 'Last year'], ['all', 'All time'], ['custom', 'Custom dates']];
const periodWords = r => (r.from < '1900' && r.to > '9000' ? 'All time' : (r.from < '1900' ? 'the beginning' : niceDate(r.from)) + ' – ' + niceDate(r.to > '9000' ? today() : r.to));
// opt.by: who to name as the one who exported (the automatic monthly report has no person)
export async function bookXlsx(rng, opt) {
  const B = S.B, D = getD(), cu = A.user() || {}, u = get('usr', cu.id) || cu, period = periodWords(rng), bk = setting('book') || {};
  const d = dataSheets(B, D, { today: today(), from: rng.from, to: rng.to, period, by: (opt && opt.by) || u.name || '', book: bk.name && bk.name !== 'Daily Hishab' ? bk.name : '' });
  const reps = REPORTS.map(r => { const box = document.createElement('div'); box.innerHTML = reportHtml(r[0], rng); return reportSheet(r[1], r[3] ? '' : 'As of ' + niceDate(today()), box); });
  const sheets = d.sheets.concat(reps), index = sheets.map(s => [s.name, XL_ABOUT[s.name] || (REPORTS.find(r => r[1] === s.name)[3] ? 'Report — for the period' : 'Report — as of today')]);
  return workbook([{ name: 'Summary', widths: [46, 58], rows: d.summary.concat(index) }].concat(sheets));
}
acts.xlsx = () => {
  if (!A.isAdmin()) { toast('Only an Admin can export the book.', true); return; }
  const now = range('rpt'), same = XL_PERIODS.find(p => p[0] !== 'custom' && dateRange(p[0]).from === now.from && dateRange(p[0]).to === now.to);      // start on the period chosen on the Reports page
  const v = { p: same ? same[0] : now.from > '1900' && now.to < '9000' ? 'custom' : 'year', f: same ? '' : now.from > '1900' ? now.from : '', t: same ? '' : now.to < '9000' ? now.to : '' };
  form({ title: 'Export to Excel', submit: 'Export', values: v,
    fields: [{ k: 'info', type: 'html', html: () => '<div class="note i">One Excel file (.xlsx) with a separate tab for each part: Summary, Entries, Accounts, People, Loans, Deposits &amp; FDR, Investments, Projects, Categories, Shopping, EMI plans — and one tab for each of the ' + REPORTS.length + ' reports.<br>It is made on this device and saved to your downloads; nothing is sent anywhere.</div>' },
      { k: 'p', label: 'Period for the reports', type: 'select', opts: XL_PERIODS, hint: () => 'Income, Expense, Profit &amp; Loss, Cash Flow, Entry Summary and the Projects tab use this period. The other reports are as of today. The Entries tab always has every entry.' },
      { k: 'f', label: 'From', type: 'date', half: true, show: () => v.p === 'custom', req: () => v.p === 'custom' }, { k: 't', label: 'To', type: 'date', half: true, show: () => v.p === 'custom', req: () => v.p === 'custom' }],
    onSubmit: async (vv, F) => {
      if (v.p === 'custom' && (!isDate(v.f) || !isDate(v.t) || v.f > v.t)) return 'Choose the two dates: “From” must not be after “To”.';
      const bytes = await bookXlsx(v.p === 'custom' ? { from: v.f, to: v.t } : dateRange(v.p));
      saveFile('Daily Hishab ' + today() + '.xlsx', bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); F.close(); toast('Excel file saved ✓');
    } });
};

// ---------------------------------------------------------------- Income Tax (Bangladesh, estimate)
let taxY = null;
const taxSet = () => Object.assign({ gender: 'male', age: 30, loc: 'dhaka_ctg', disabled: false, manualInv: {}, exemptions: {}, notProject: {} }, setting('tax', {}));
const saveTaxSet = p => A.saveTax(Object.assign(taxSet(), p));
pages.tax = { title: 'Income Tax', gate: go => ads.gate('tax', go), render() {
  const B = S.B, D = getD(), cur = curFYStart(), y = taxY || cur, T = taxSet(), C = taxCalc(B, D, T, y), R = C.R, rows = C.rows, gross = C.gross, tInc = C.tInc, tCost = C.tCost, tChg = C.tChg, wd = C.wd, dpsE = C.dpsE, don = C.don, manual = C.manual, elig = C.elig, res = C.res;
  const years = [cur, cur - 1, cur - 2, cur - 3, cur - 4, cur - 5, cur - 6, cur + 1], cell = v => '<td class="r' + (v ? ' neg' : '') + '">' + (v ? '−' + money(v) : '—') + '</td>';
  let body = rows.map(x => '<tr><td>' + (x.project ? '<span class="mut">Project ·</span> ' : '') + h(x.name) + '</td><td class="r">' + money(x.inc) + '</td>' + cell(x.cost) + cell(x.chg) + '<td class="r b' + (x.net < 0 ? ' neg' : '') + '">' + money(x.net) + (x.net < 0 ? '<div class="sm mut" style="font-weight:400">loss · counted as ৳0</div>' : '') + '</td><td style="text-align:center"><input type="checkbox" data-c="taxEx" data-key="' + h(x.key) + '"' + (x.on ? ' checked' : '') + ' aria-label="Taxable"></td></tr>').join('');
  if (wd > 0) body += '<tr><td>Charges on withdrawing income<div class="sm mut">foreign wallet → bank / mobile</div></td><td class="r">—</td><td class="r">—</td>' + cell(wd) + '<td class="r b neg">−' + money(wd) + '</td><td></td></tr>';
  const un = unassignedCosts(B, D, R.from, R.to), unTot = un.reduce((a, x) => a + Math.abs(D.bdt(x.t)), 0), sel = (k, opts, v) => '<select class="in" data-c="taxProf" data-key="' + k + '">' + opts.map(o => '<option value="' + o[0] + '"' + (String(v) === String(o[0]) ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>';
  return (MAIN.code !== 'BDT' ? '<div class="note">These are Bangladesh\'s income-tax rules (NBR) and their limits are in Taka. Your main currency is ' + h(MAIN.name) + ', so the figures on this page are not a real calculation.</div>' : '') + '<div class="bar"><select class="in" style="width:auto" data-c="taxFY">' + years.map(x => '<option value="' + x + '"' + (x === y ? ' selected' : '') + '>' + fyLabel(x) + (x === cur ? ' — Current' : x === cur + 1 ? ' — Next' : '') + '</option>').join('') + '</select><span class="sm mut" style="flex:1;min-width:150px">Income year July ' + y + ' – June ' + (y + 1) + '</span><button class="btn p" data-a="taxReport">Tax report — step by step</button></div>' +
    card('Your tax profile', '<div class="fg"><div class="f h"><div class="fl">Taxpayer</div>' + sel('gender', [['male', 'General (male)'], ['female', 'Female'], ['third', 'Third gender'], ['freedom', 'Gazetted freedom fighter'], ['july', 'July warrior']], T.gender) + '</div><div class="f h"><div class="fl">Age</div><input class="in" inputmode="numeric" value="' + h(T.age) + '" data-c="taxProf" data-key="age"></div>' +
      '<div class="f h"><div class="fl">Where you live</div>' + sel('loc', [['dhaka_ctg', 'Dhaka / Chattogram city'], ['other_city', 'Other city corporation'], ['other', 'Elsewhere']], T.loc) + '</div><div class="f h"><div class="fl">&nbsp;</div><label class="chk"><input type="checkbox" data-c="taxProf" data-key="disabled"' + (T.disabled ? ' checked' : '') + '> Person with disability</label></div></div>') +
    card('Income for tax — after costs and charges', (rows.length ? '<div class="tw"><table><thead><tr><th>Income source</th><th class="r">Income</th><th class="r">Costs</th><th class="r">Charges</th><th class="r">Net</th><th>Taxable</th></tr></thead><tbody>' + body + '</tbody></table></div><div class="hint">Taxable income = income ' + money(tInc) + (tCost ? ' − project costs ' + money(tCost) : '') + (tChg + wd ? ' − charges ' + money(tChg + wd) : '') + ' = <b>' + money(gross) + '</b>. Only the costs of earning the income are deducted; household expenses are not. A project loss counts as ৳0.</div>' : '<div class="empty">No income recorded in this income year</div>') +
      (un.length ? '<div class="note" style="margin-top:12px"><b>⚠ ' + un.length + ' cost' + (un.length > 1 ? 's' : '') + ' (' + money(unTot) + ') look' + (un.length > 1 ? '' : 's') + ' like project costs but ' + (un.length > 1 ? 'have' : 'has') + ' no project — not deducted.</b> Choose the project and tap Assign.' +
        un.map(x => '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 0;border-top:1px solid #FDE68A;margin-top:8px"><div style="flex:1;min-width:160px"><b>' + h(x.t.desc || typeLabel(x.t.type)) + '</b><div class="sm">' + shortDate(x.t.date) + ' · ' + h(nm('ppl', x.t.person) || typeLabel(x.t.type)) + ' · ' + money(Math.abs(D.bdt(x.t))) + '</div></div><select class="in" style="width:auto;min-width:130px" id="un-' + h(x.t.id) + '"><option value="">Choose project…</option>' + list('prj').map(j => '<option value="' + h(j.id) + '"' + (j.id === x.guess ? ' selected' : '') + '>' + h(j.name) + '</option>').join('') + '</select><button class="btn s p" data-a="taxAssign" data-id="' + h(x.t.id) + '">Assign</button><button class="btn s" data-a="taxSkip" data-id="' + h(x.t.id) + '">Not a project cost</button></div>').join('') + '</div>' : '')) +
    card('Investment rebate', '<div class="f" style="margin-bottom:10px"><div class="fl">Other eligible investment this year (savings certificates, shares, life insurance …)</div><input class="in" inputmode="decimal" value="' + h(manual || '') + '" data-c="taxInv" placeholder="0"></div>' + kv('DPS deposits (max ৳1,20,000)', money(dpsE)) + kv('Donations / Zakat', money(don)) + kv('Total eligible investment', money(elig)) + kv('Rebate (lowest of 3% of income, 15% of investment, ৳10 lakh)', money(res.rebateCap), 'pos')) +
    card('Tax calculation', '<div class="tw"><table><thead><tr><th>Slab</th><th class="r">Income</th><th class="r">Rate</th><th class="r">Tax</th></tr></thead><tbody><tr><td class="mut">Tax-free</td><td class="r">' + money(Math.min(gross, res.threshold)) + ' / ' + money(res.threshold) + '</td><td class="r">0%</td><td class="r">৳0</td></tr>' + res.slabs.map(s => '<tr><td class="mut">' + s.label + '</td><td class="r">' + money(s.amount) + '</td><td class="r">' + s.rate + '</td><td class="r">' + money(s.tax) + '</td></tr>').join('') + '</tbody></table></div>' +
      '<div style="margin-top:10px">' + kv('Gross tax', money(res.grossTax)) + kv('Less: rebate', money(res.rebate), 'pos') + kv('Net tax', money(res.netTax)) + kv('Minimum tax', money(res.minTax)) + '</div><div class="total"><div class="l">Estimated tax payable</div><div class="v">' + money(res.payable) + '</div><div class="l">' + (res.payable === 0 ? 'No tax liability' : res.payable === res.minTax && res.minTax > res.netTax ? 'Minimum tax applies' : '') + '</div></div>') +
    '<div class="note i">' + h(res.note) + '<br>Income received in a foreign currency is counted at the ৳ actually received when withdrawn; money not yet withdrawn at the standard rate in Settings.<br>Estimate only — tax deducted at source is not subtracted. Confirm with the NBR rules or a tax adviser before filing.</div>';
} };
inputs.taxFY = el => { taxY = +el.value; render(); };
inputs.taxProf = el => { const k = el.dataset.key; saveTaxSet({ [k]: k === 'disabled' ? el.checked : k === 'age' ? parseInt(el.value, 10) || 30 : el.value }); };
inputs.taxEx = el => { const T = taxSet(), e = Object.assign({}, T.exemptions); if (el.dataset.key === 'Interest Received') delete e['FDR Interest'];      /* its name until build 30 */
  if (el.checked) delete e[el.dataset.key]; else e[el.dataset.key] = true; saveTaxSet({ exemptions: e }); };
inputs.taxInv = el => { const T = taxSet(), m = Object.assign({}, T.manualInv); m[taxY || curFYStart()] = parseAmount(el.value); saveTaxSet({ manualInv: m }); };
acts.taxAssign = el => { const p = $('#un-' + CSS.escape(el.dataset.id)).value; if (!p) { toast('Choose the project first', true); return; } const r = A.setProject(el.dataset.id, p); toast(r.error || 'Assigned to ' + nm('prj', p) + ' ✓', !!r.error); };
// ---- the step-by-step report: it follows the return form line by line; print it (or save as PDF), or download it as a file
const saveFile = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
const taxRep = () => { const u = get('usr', A.user().id) || A.user(); return taxReport(S.B, getD(), taxSet(), taxY || curFYStart(), u.name, today()); };
acts.taxReport = () => sheet('Tax report', '', { head: '<button class="btn s noprint" data-a="taxFile">Download</button><button class="btn s p noprint" data-a="print">Print / PDF</button>', render: () => { const r = taxRep(), src = r.C.rows.filter(x => x.on);
  return '<style>' + REPORT_CSS + '</style><div class="card noprint" style="box-shadow:none;border:1px solid var(--bd)"><h3><span>Head of each income source</span></h3><div class="sm mut" style="margin-bottom:8px">The return lists income under fixed heads. Check that each of your sources is under the right one — the report below follows your choice.</div>' +
    (src.map(x => '<div class="kv" style="align-items:center"><span style="color:var(--tx);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + (x.project ? '<span class="mut">Project ·</span> ' : '') + h(x.name) + '</span><span><select class="in" style="width:auto;max-width:190px;height:36px" data-c="taxHead" data-key="' + h(x.key) + '" aria-label="Head of income for ' + h(x.name) + '">' + HEADS.map(o => '<option value="' + o[0] + '"' + (o[0] === x.head ? ' selected' : '') + '>' + o[2] + '. ' + h(o[1].split(' (')[0]) + '</option>').join('') + '</select></span></div>').join('') || '<div class="empty">No taxable income recorded in this income year</div>') + '</div>' + taxReportHtml(r); } });
inputs.taxHead = el => { const T = taxSet(), m = Object.assign({}, T.heads); m[el.dataset.key] = el.value; saveTaxSet({ heads: m }); };
acts.taxFile = () => { const r = taxRep(); saveFile('Daily-Hishab-tax-report-AY-' + r.ay + '.html', taxReportFile(r, taxReportHtml(r)), 'text/html'); toast('Saved to your downloads — open it in a browser to read or print'); };
acts.taxSkip = el => { const T = taxSet(), n = Object.assign({}, T.notProject); n[el.dataset.id] = true; saveTaxSet({ notProject: n }); };

// ---------------------------------------------------------------- Categories
let catTab = 'expense', catQ = '';
pages.categories = { title: 'Categories', render() {
  const m = dateRange('month'), sp = spentByCat(m.from, m.to), subSp = {}; expenseRows(S.B, getD(), m.from, m.to, {}).forEach(x => { if (x.t.sub) subSp[x.t.sub] = (subSp[x.t.sub] || 0) + x.amount; });
  // the search box finds a category by its own name or by one of its sub-categories (then only the matching ones are listed)
  const qq = catQ.trim().toLowerCase(), hit = x => x.name.toLowerCase().indexOf(qq) >= 0, subsOf = c => list('cat').filter(s => s.parent === c.id).sort((a, b) => a.name.localeCompare(b.name));
  const cats = list('cat').filter(c => c.type === catTab && !c.parent && (!qq || hit(c) || subsOf(c).some(hit))).sort((a, b) => a.name.localeCompare(b.name));
  return '<div class="bar"><div class="chips"><button class="chip' + (catTab === 'expense' ? ' on' : '') + '" data-a="catTab" data-t="expense">Expense</button><button class="chip' + (catTab === 'income' ? ' on' : '') + '" data-a="catTab" data-t="income">Income</button></div><button class="btn p" data-a="addCat">+ Category</button></div>' +
    '<div class="bar"><input class="in" type="search" style="flex:1" placeholder="Search categories and sub-categories" value="' + h(catQ) + '" data-i="catQ" data-keep="catq" autocomplete="off" aria-label="Search categories"></div>' +
    (cats.map(c => { const all = subsOf(c), subs = qq && !hit(c) ? all.filter(hit) : all, s = sp[c.id] || 0;
      return '<div class="card"><h3><span><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + h(c.color || '#6B7280') + ';margin-right:8px"></span>' + h(c.name) + '</span><span class="noprint"><button class="btn s" data-a="addSub" data-id="' + h(c.id) + '">+ Sub</button> <button class="btn s" data-a="editCat" data-id="' + h(c.id) + '">Edit</button> <button class="btn s d" data-a="delMaster" data-coll="cat" data-id="' + h(c.id) + '">✕</button></span></h3>' +
        (catTab === 'expense' && (c.budget || s) ? '<div class="sm mut" style="margin-bottom:6px">This month ' + money(s) + (c.budget ? ' of budget ' + money(c.budget) : '') + '</div>' + (c.budget ? '<div class="prog" style="margin-bottom:8px"><i style="width:' + Math.min(100, Math.round(s / c.budget * 100)) + '%;background:' + (s > c.budget ? 'var(--rd)' : 'var(--pr)') + '"></i></div>' : '') : '') +
        (subs.length ? '<div class="rows">' + subs.map(x => '<div class="row"><div class="m"><div class="t">↳ ' + h(x.name) + '</div></div>' + (subSp[x.id] ? '<span class="sm mut">' + money(subSp[x.id]) + '</span>' : '') + '<button class="btn s" data-a="editCat" data-id="' + h(x.id) + '">Edit</button><button class="btn s d" data-a="delMaster" data-coll="cat" data-id="' + h(x.id) + '">✕</button></div>').join('') + '</div>' : '') + '</div>'; }).join('') || (qq ? '<div class="card"><div class="empty" style="padding:14px 10px 10px">No category matches “' + h(catQ.trim()) + '”.</div><button class="btn p w" data-a="addCatQ">+ Add “' + h(catQ.trim()) + '” as a new ' + catTab + ' category</button></div>' : '<div class="empty">No categories</div>'));
} };
acts.catTab = el => { catTab = el.dataset.t; render(); };
inputs.catQ = el => { catQ = el.value; render(); };
acts.addCatQ = () => quickCat(catTab, '', catQ, () => { catQ = ''; render(); });
acts.addCat = () => categoryForm(catTab, '', ''); acts.addSub = el => categoryForm(catTab, el.dataset.id, ''); acts.editCat = el => { const c = get('cat', el.dataset.id); categoryForm(c.type, c.parent, '', null, c.id); };
