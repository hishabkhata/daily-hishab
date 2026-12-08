// The same entries typed into the NEW app must give the same balances the OLD app (v3.22) had.
// The scenario below repeats, action for action, the one in tools/make-v3-fixture.cjs; the expected figures are
// the old app's own (fixtures/v3-book.json). Then: the new Expense tick box and the credit-card bill.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openStore, S, getD, list } from '../docs/js/store.js';
import * as A from '../docs/js/actions.js';
import { setToday } from '../docs/js/util.js';
import { expenseRows, balances, isLive, periodSummary } from '../docs/js/ledger.js';
import { cardOverview } from '../docs/js/cards.js';

const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/v3-book.json', import.meta.url)));
const near = (a, b, what) => assert.ok(Math.abs(Number(a) - Number(b)) < 0.006, what + ': new ' + a + ' ≠ old ' + b);
const id = (coll, name) => { const r = list(coll).find(x => x.name === name); assert.ok(r, coll + ' ' + name); return r.id; };
const cat = (name, type = 'expense') => list('cat').find(c => c.name === name && c.type === type && !c.parent).id;
const sub = (parent, name) => list('cat').find(c => c.name === name && c.parent === parent).id;
const ok = r => { assert.ok(r && r.ok, r && r.error); return r; };
const lastTx = pred => list('tx').filter(pred).sort((a, b) => a.u - b.u).pop();

setToday('2026-12-07'); await openStore(); A.createBook('Test');
const acc = n => id('acc', n), ppl = n => id('ppl', n);
ok(A.addAccount({ name: 'City Bank', type: 'bank', balance: 10000 }));
ok(A.addAccount({ name: 'City Visa', type: 'cc', limit: 200000, sday: 20, dday: 5 }));
ok(A.addAccount({ name: 'PayPal', type: 'wallet', cur: 'USD', balance: 40 }));
['রহিম', 'করিম', "O'Brien", 'Karim Store', 'Amazon', 'Sumon'].forEach(n => ok(A.addPerson({ name: n })));
ok(A.addProject({ name: 'Website' })); ok(A.addProject({ name: 'Interior' }));
ok(A.addInvestment({ name: 'Shop', capital: 50000 }));
ok(A.addCategory({ name: 'Tea', type: 'expense', parent: cat('Food') }));
const t = o => ok(A.addEntry(o)).id, Food = cat('Food'), PE = cat('Project Expense');
t({ type: 'opening_balance', date: '2026-07-01', amount: 100000, acc: acc('Cash') });
t({ type: 'income', date: '2026-08-01', amount: 50000, acc: acc('City Bank'), cat: cat('Salary', 'income'), fee: 500, desc: 'August salary' });
const lunch = t({ type: 'expense', date: '2026-08-02', amount: 1200, acc: acc('bKash'), cat: Food, sub: sub(Food, 'Lunch'), fee: 20, feeCat: cat('MFS Charges') });
t({ type: 'income', date: '2026-08-05', amount: 500, cur: 'USD', rate: 122, acc: acc('Payoneer'), cat: cat('Freelance', 'income'), prj: id('prj', 'Website'), fee: 2 });
t({ type: 'income', date: '2026-08-06', amount: 100, cur: 'USD', rate: 122, acc: acc('City Bank'), cat: cat('Freelance', 'income'), prj: id('prj', 'Website') });
t({ type: 'income', date: '2026-09-10', amount: 300, cur: 'USD', rate: 121, acc: acc('Payoneer'), cat: cat('Freelance', 'income') });
t({ type: 'credit_purchase', date: '2026-08-07', amount: 3000, acc: acc('Cash'), person: ppl('রহিম'), paid: 1000, cat: cat('Shopping') });
t({ type: 'credit_purchase', date: '2026-08-08', amount: 900, person: ppl('Karim Store'), paid: 0, cat: Food });
t({ type: 'add_receivable', date: '2026-08-09', amount: 5000, person: ppl('করিম') });
t({ type: 'receive_payment', date: '2026-08-10', amount: 2000, acc: acc('Cash'), person: ppl('করিম') });
t({ type: 'add_payable', date: '2026-08-11', amount: 800, person: ppl('করিম') });
ok(A.settleNet(ppl('করিম')));
t({ type: 'make_payment', date: '2026-08-12', amount: 500, acc: acc('Cash'), person: ppl('রহিম'), fee: 5 });
t({ type: 'advance_payment', date: '2026-08-13', amount: 700, acc: acc('Cash'), person: ppl('Sumon') });
t({ type: 'pay_bill', date: '2026-08-14', amount: 1500, acc: acc('bKash'), cat: cat('Utilities') });
t({ type: 'profit_received', date: '2026-08-15', amount: 700, acc: acc('Cash'), inv: id('inv', 'Shop') });
t({ type: 'new_investment', date: '2026-08-16', amount: 10000, acc: acc('Cash'), inv: id('inv', 'Shop') });
t({ type: 'capital_withdrawal', date: '2026-08-17', amount: 3000, acc: acc('Cash'), inv: id('inv', 'Shop') });
ok(A.updateMaster('inv', id('inv', 'Shop'), { value: 64000 }));
t({ type: 'adjustment', date: '2026-08-18', amount: -50, acc: acc('Cash') });
const tr = o => ok(A.addTransfer(o));
tr({ date: '2026-08-20', from: acc('Payoneer'), to: acc('Cash'), amount: 200, rate: 118, fee: 2 });
tr({ date: '2026-08-21', from: acc('Cash'), to: acc('Wise'), amount: 12000, rate: 120 });
tr({ date: '2026-08-22', from: acc('Cash'), to: acc('bKash'), amount: 5000, fee: 10, feeCat: cat('MFS Charges') });
tr({ date: '2026-08-23', from: acc('Payoneer'), to: acc('Wise'), amount: 50 });
tr({ date: '2026-09-15', from: acc('Payoneer'), to: acc('City Bank'), amount: 400, rate: 119.5, fee: 3 });
const dep = ok(A.addSaving('dep', { name: 'DPS1', principal: 2000, acc: acc('Cash'), opened: '2026-08-24', fee: 15 })).id;
ok(A.addSaving('dep', { name: 'DPS2', principal: 3000, acc: acc('City Bank'), opened: '2026-08-24' }));
ok(A.withdrawSaving(dep, { amount: 2100, acc: acc('Cash'), date: '2026-10-24', fee: 10 }));
const fdr = ok(A.addSaving('fdr', { name: 'FDR1', principal: 10000, acc: acc('City Bank'), opened: '2026-08-25' })).id;
ok(A.fdrInterest(fdr, { amount: 300, acc: acc('City Bank'), date: '2026-11-25', fee: 30 }));
const l1 = ok(A.addLoan({ name: 'L1', type: 'given', person: ppl("O'Brien"), amount: 4000, acc: acc('Cash'), date: '2026-08-26' })).id;
ok(A.repayLoan(l1, { amount: 1500, acc: acc('Cash'), date: '2026-09-26' }));
ok(A.repayLoan(l1, { amount: 500, acc: acc('Cash'), date: '2026-09-27' }));
ok(A.reverseEntry(lastTx(x => x.type === 'loan_repay_received').id));
const l2 = ok(A.addLoan({ name: 'L2', type: 'received', person: ppl('করিম'), amount: 7000, acc: acc('City Bank'), date: '2026-08-27', fee: 70 })).id;
ok(A.repayLoan(l2, { amount: 2000, acc: acc('City Bank'), date: '2026-09-28' }));
const l3 = ok(A.addLoan({ name: 'L3', type: 'given', person: ppl('Sumon'), amount: 1000, acc: acc('Cash'), date: '2026-08-28' })).id;
ok(A.repayLoan(l3, { amount: 1000, acc: acc('Cash'), date: '2026-09-29' }));
const IN = id('prj', 'Interior');
t({ type: 'income', date: '2026-09-01', amount: 110000, acc: acc('City Bank'), cat: cat('Project Income', 'income'), prj: IN });
t({ type: 'make_payment', date: '2026-09-02', amount: 15000, acc: acc('Cash'), person: ppl('Sumon'), prj: IN, cat: PE, sub: sub(PE, 'Team Payment') });
t({ type: 'add_payable', date: '2026-09-03', amount: 10000, person: ppl('Karim Store'), prj: IN });
t({ type: 'make_payment', date: '2026-09-04', amount: 10000, acc: acc('City Bank'), person: ppl('Karim Store'), prj: IN });
t({ type: 'credit_purchase', date: '2026-09-05', amount: 8000, acc: acc('Cash'), person: ppl('রহিম'), paid: 3000, cat: PE, prj: IN });
t({ type: 'make_payment', date: '2026-09-06', amount: 5000, acc: acc('Cash'), person: ppl('রহিম'), prj: IN });
t({ type: 'pay_bill', date: '2026-09-07', amount: 6000, acc: acc('bKash'), cat: cat('Utilities'), prj: IN });
t({ type: 'expense', date: '2026-09-08', amount: 7000, acc: acc('Cash'), cat: PE, prj: IN });
t({ type: 'expense', date: '2026-09-09', amount: 2400, acc: acc('bKash'), cat: cat('Household') });
t({ type: 'expense', date: '2026-09-12', amount: 4000, acc: acc('Cash'), cat: PE, sub: sub(PE, 'Team Payment'), person: ppl('Sumon') });
ok(A.editEntry(lunch, { type: 'expense', date: '2026-08-02', amount: 1500, acc: acc('bKash'), cat: Food, sub: sub(Food, 'Tea'), fee: 25, feeCat: cat('MFS Charges'), reason: 'wrong amount', note: 'team lunch' }));
ok(A.reverseEntry(t({ type: 'income', date: '2026-09-13', amount: 9999, acc: acc('Cash'), cat: cat('Other Income', 'income'), fee: 99 })));
t({ type: 'expense', date: '2026-09-14', amount: 20, cur: 'USD', rate: 121, acc: acc('City Bank'), cat: cat('Shopping'), fee: 1 });
t({ type: 'expense', date: '2026-09-16', amount: 10, cur: 'USD', rate: 120, acc: acc('Wise'), cat: cat('Shopping') });
const tv = t({ type: 'expense', date: '2026-10-10', amount: 30000, acc: acc('City Visa'), cat: cat('Shopping'), desc: 'TV' });
ok(A.emiCreateFor([tv], { months: 6, rate: 12, fee: 300 }));
t({ type: 'expense', date: '2026-12-01', amount: 5000, acc: acc('City Visa'), cat: Food, desc: 'Dinner' });
t({ type: 'expense', date: '2026-11-05', amount: 2000, acc: acc('City Visa'), cat: cat('Transport'), desc: 'Fuel' });
tr({ date: '2026-12-03', from: acc('City Bank'), to: acc('City Visa'), amount: 8000, desc: 'Card bill — City Visa' });
const add = (name, price, qty, c, s) => { const it = ok(A.shopAdd(name, '')).item; ok(A.shopUpdate(it.id, Object.assign({ checked: true, cat: c || Food, price, qty: qty || '' }, s ? { sub: s } : {}))); return it.id; };
ok(A.shopCheckout({ batchId: 'Bpart00000001', itemIds: [add('Rice', 1500, '5 kg'), add('Oil', 850.5, '2'), add('Tea', 333.33, '', Food, sub(Food, 'Tea'))], type: 'partial', paid: 1000, acc: acc('Cash'), person: ppl('Karim Store'), date: '2026-11-10', discount: 10, discountType: 'percent', fee: 12, note: 'bazar' }, true));
ok(A.shopCheckout({ batchId: 'Bemi000000001', itemIds: [add('Fridge', 48000, '', cat('Household')), add('Stand', 2000, '', cat('Household'))], type: 'paid', acc: acc('City Visa'), date: '2026-11-25', discount: 2000, emi: { months: 3, rate: 0, fee: 0 } }, true));
ok(A.shopCheckout({ batchId: 'Busd000000001', itemIds: [add('Hosting', 20, '', cat('Office Expenses')), add('Domain', 12.5, '', cat('Office Expenses'))], type: 'paid', acc: acc('Payoneer'), person: ppl('Amazon'), date: '2026-11-12', cur: 'USD', rate: 121, fee: 1, prj: id('prj', 'Website'), ref: 'INV-778' }, true));
ok(A.shopCheckout({ batchId: 'Bcred00000001', itemIds: [add('Cement', 4000, '10 bag', cat('Household'))], type: 'credit', person: ppl('Karim Store'), date: '2026-11-13' }, true));
ok(A.shopAdd('Milk', 'full cream')); add('Eggs', 180, '1 dozen');
A.emiSync('2026-12-07');
const B = S.B, D = getD();

test('typed into the new app, every account ends at the old app\'s balance', () => {
  fx.sheets.Accounts.forEach(a => near(D.acc[acc(a.Name)], a.Balance, 'balance of ' + a.Name));
});
test('…and so do people, projects, investments, loans, deposits and FDR', () => {
  fx.sheets.People.forEach(p => { near(D.ppl[ppl(p.Name)].recv, p.Receivable, p.Name + ' receivable'); near(D.ppl[ppl(p.Name)].pay, p.Payable, p.Name + ' payable'); });
  // (the $1 fee of the "Website" shopping checkout now carries the project, as every other fee does: +121 on that project)
  fx.sheets.Projects.forEach(p => { near(D.prj[id('prj', p.Name)].inc, p.Income, p.Name + ' income'); near(D.prj[id('prj', p.Name)].exp, p.Expense + (p.Name === 'Website' ? 121 : 0), p.Name + ' expense'); });
  const v = fx.sheets.Investments[0], iv = id('inv', 'Shop'); near(D.inv[iv].cap, v.Capital, 'capital'); near(D.inv[iv].cap + B.inv[iv].gain, v.CurrentValue, 'valuation'); near(D.inv[iv].profit, v.ProfitReceived, 'profit');
  [[l1, 'L1'], [l2, 'L2'], [l3, 'L3']].forEach(([lid, n]) => { const o = fx.sheets.Loans.find(x => x.Name === n); near(D.loan[lid].paid, o.Paid, n); assert.equal(D.loan[lid].status, o.Status); });
  assert.equal(D.dep[dep].status, 'Withdrawn'); assert.equal(D.dep[dep].principal, 0); near(D.fdr[fdr].interest, 300, 'FDR interest');
  near(balances(B, D).netWorth, fx.client.balances.netWorth, 'net worth');
});
test('the same number of live entries as the old app made', () => {
  assert.equal(list('tx').filter(isLive).length, fx.sheets.Transactions.filter(x => x.Status !== 'Reversed' && x.Status !== 'EditInternal').length);
});
test('credit card: limit, EMI and "payable now" as on the old card screen', () => {
  const c = cardOverview(B, D, '2026-12-07')[0], o = fx.cc.cards[0];
  [['outstanding', 'Outstanding'], ['available', 'Available'], ['unbilledEmi', 'UnbilledEmi'], ['payableNow', 'PayableNow'], ['thisMonthEmi', 'ThisMonthEmi'], ['emiRemaining', 'EmiRemaining'], ['paidThisMonth', 'PaidThisMonth']].forEach(([a, b]) => near(c[a], o[b], b));
});

test('NEW · credit card bill: payable this month, next month, and what happens when it is paid', () => {
  // Statement day 20, due day 5, today 7 Dec. Billed up to 20 Nov: fee 300 + interest 300 + 251.24 + Fuel 2,000
  // + two TV instalments (4,876.45 + 4,925.21) = 12,652.90. Paid on 3 Dec: 8,000 → 4,652.90 still to pay (was due 5 Dec).
  let c = cardOverview(S.B, getD(), '2026-12-07')[0].bill;
  assert.equal(c.lastStatement, '2026-11-20'); assert.equal(c.nextStatement, '2026-12-20'); assert.equal(c.due, '2026-12-05'); assert.equal(c.nextDue, '2027-01-05');
  near(c.statement, 12652.90, 'bill of 20 Nov'); near(c.paid, 8000, 'paid since'); near(c.remaining, 4652.90, 'payable this month'); assert.equal(c.overdue, true);
  // Next statement (20 Dec): Dinner 5,000 + first fridge instalment 16,000 + third TV instalment 5,176.45
  near(c.next, 26176.45, 'payable next month');
  tr({ date: '2026-12-07', from: acc('City Bank'), to: acc('City Visa'), amount: 4652.90 });
  c = cardOverview(S.B, getD(), '2026-12-07')[0].bill;
  near(c.remaining, 0, 'this month after paying it'); assert.equal(c.overdue, false); near(c.next, 26176.45, 'next month unchanged');
  tr({ date: '2026-12-07', from: acc('City Bank'), to: acc('City Visa'), amount: 1000 });
  c = cardOverview(S.B, getD(), '2026-12-07')[0].bill;
  near(c.remaining, 0, 'this month'); near(c.next, 25176.45, 'paying 1,000 extra comes off next month');
  // on the statement day the next bill becomes this month's bill (its interest of 201.98 is posted that day)
  A.emiSync('2026-12-20'); c = cardOverview(S.B, getD(), '2026-12-20')[0].bill;
  assert.equal(c.lastStatement, '2026-12-20'); near(c.remaining, 25176.45, 'the new bill'); assert.equal(c.due, '2027-01-05');
  near(c.next, 16000 + 5176.45, 'the month after: one fridge and one TV instalment');
  const o = cardOverview(S.B, getD(), '2026-12-20')[0]; near(o.outstanding, c.remaining + o.unbilledEmi, 'outstanding = this bill + EMI not yet billed');
});

test('NEW · Expense page tick box "Show bought on credit (বাকি and credit card)": off = only what was paid', () => {
  const D2 = getD(), f = '2026-07-01', to = '2027-06-30', tot = rows => rows.reduce((a, x) => a + x.amount, 0);
  // (purchases only here; payments, which are expenses too, have their own test below)
  const buy = o => expenseRows(S.B, D2, f, to, o).filter(x => !x.pay);
  const all = buy({}), noCredit = buy({ credit: false }), noCard = buy({ card: false }), paidOnly = buy({ credit: false, card: false });
  const due = all.reduce((a, x) => a + x.due, 0), byCard = all.filter(x => x.byCard).reduce((a, x) => a + x.amount, 0);
  assert.ok(due > 0 && byCard > 0);
  near(tot(all) - tot(noCredit), due, 'unticking credit removes exactly the unpaid part');
  near(tot(all) - tot(noCard), byCard, 'unticking card removes exactly the card purchases');
  near(tot(paidOnly), tot(all) - due - byCard, 'both off = only what was paid in cash, bank or mobile');
  assert.ok(!noCredit.some(x => x.t.type === 'credit_purchase' && !(x.t.paid > 0)), 'a purchase fully on credit is not listed');
  const shirt = noCredit.find(x => x.t.type === 'credit_purchase' && x.t.paid === 1000); assert.equal(shirt.amount, 1000, 'a part-paid purchase shows the paid part only');
  assert.ok(!noCard.some(x => x.byCard)); assert.ok(noCard.some(x => x.t.type === 'credit_purchase'), 'credit purchases stay when only the card box is off');
  const paid = all.reduce((a, x) => a + (x.t.type === 'credit_purchase' ? Math.min(x.t.paid, x.amount) : x.byCard ? 0 : x.amount), 0); near(tot(paidOnly), paid, 'cross-check');
});

test('NEW · payments are expenses too — and a বাকি that is paid later is never counted twice', () => {
  const tot = rows => r2n(rows.reduce((a, x) => a + x.amount, 0)), r2n = x => Math.round(x * 100) / 100;
  // 1. the entries typed above (Aug 2026): রহিম was owed ৳2,000 for a shirt bought on credit, then paid ৳500
  const f0 = '2026-08-01', t0 = '2026-08-31', E0 = expenseRows(S.B, getD(), f0, t0, {}), C0 = expenseRows(S.B, getD(), f0, t0, { credit: false });
  const find = (rows, type) => rows.filter(x => x.t.type === type && x.pay);
  assert.equal(find(E0, 'pay_bill')[0].amount, 1500, 'Pay Bill ৳1,500 (Utilities) is an expense');
  assert.equal(find(E0, 'advance_payment')[0].amount, 700, 'Advance Payment ৳700 is an expense');
  assert.equal(find(E0, 'make_payment').length, 0, 'paying ৳500 of the shirt বাকি is not a second expense (the shirt is already counted in full)');
  assert.equal(find(C0, 'make_payment')[0].amount, 500, '…with the box unticked the shirt counts for the ৳1,000 paid, so this ৳500 counts when it is paid');
  assert.ok(!E0.some(x => x.pay && x.t.prj), 'payments for a project stay in the project');
  // 2. a case worked by hand, in a month of its own
  const P = n => ok(A.addPerson({ name: n })).id || id('ppl', n), shop = P('Hand Shop'), desco = P('DESCO'), lender = P('Lender');
  const d = n => '2031-03-' + String(n).padStart(2, '0'), e = o => ok(A.addEntry(o)).id, Cash = acc('Cash');
  e({ type: 'opening_balance', date: d(1), amount: 50000, acc: Cash });
  const bill = e({ type: 'pay_bill', date: d(2), amount: 1500, acc: Cash, cat: cat('Utilities'), desc: 'Electricity' });
  const buy = e({ type: 'credit_purchase', date: d(3), amount: 3000, acc: Cash, person: shop, paid: 1000, cat: cat('Shopping') });      // বাকি 2,000
  const pay1 = e({ type: 'make_payment', date: d(5), amount: 2500, acc: Cash, person: shop });                                         // clears 2,000 + 500 more
  e({ type: 'add_payable', date: d(6), amount: 800, person: desco });                                                                  // a bill received, no cash
  const pay2 = e({ type: 'make_payment', date: d(7), amount: 800, acc: Cash, person: desco });                                         // …paid
  ok(A.addLoan({ name: 'Hand loan', type: 'received', person: lender, amount: 5000, acc: Cash, date: d(8) }));
  const pay3 = e({ type: 'make_payment', date: d(9), amount: 1000, acc: Cash, person: lender });                                       // giving borrowed money back
  const adv = e({ type: 'advance_payment', date: d(10), amount: 700, acc: Cash, person: shop });
  e({ type: 'pay_bill', date: d(11), amount: 400, acc: Cash, cat: cat('Utilities'), prj: id('prj', 'Interior') });                     // a project's bill
  const D3 = getD(), f = d(1), t = d(31), full = expenseRows(S.B, D3, f, t, {}), cash = expenseRows(S.B, D3, f, t, { credit: false, card: false });
  const amt = (rows, i) => (rows.find(x => x.t.id === i) || { amount: 0 }).amount;
  assert.deepEqual([bill, buy, pay1, pay2, pay3, adv].map(i => amt(full, i)), [1500, 3000, 500, 800, 0, 700], 'box ticked');
  assert.deepEqual([bill, buy, pay1, pay2, pay3, adv].map(i => amt(cash, i)), [1500, 1000, 2500, 800, 0, 700], 'box unticked (only what was paid)');
  assert.equal(tot(full), 6500); assert.equal(tot(cash), 6500, 'once every বাকি is paid, both ways of counting give the same total');
  const p = periodSummary(S.B, D3, f, t); assert.equal(p.exp, 6500, 'the Dashboard shows the same expense'); assert.equal(p.payExp, 3500);
  assert.equal(p.prj, -400, 'the project\'s ৳400 bill is that project\'s loss, not an expense'); assert.equal(p.net, -6900);
});
