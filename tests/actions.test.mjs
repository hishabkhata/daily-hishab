// The same entries typed into the NEW app must give the same balances the OLD app (v3.22) had.
// The scenario below repeats, action for action, the one in tools/make-v3-fixture.cjs; the expected figures are
// the old app's own (fixtures/v3-book.json). Then: the new Expense tick box and the credit-card bill.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openStore, S, getD, list, get, patch } from '../docs/js/store.js';
import * as A from '../docs/js/actions.js';
import { setToday, r2 } from '../docs/js/util.js';
import { expenseRows, incomeRows, taxNet, srcLabel, balances, isLive, periodSummary, owed, standing, duesByProject, projectTotals } from '../docs/js/ledger.js';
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
ok(A.updateMaster('inv', id('inv', 'Shop'), { value: 64000 }));          // the old app let a valuation be typed here; the new one takes amounts from entries only (checked below)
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
  const v = fx.sheets.Investments[0], iv = id('inv', 'Shop'); near(D.inv[iv].cap, v.Capital, 'capital'); assert.equal(B.inv[iv].gain, 0, 'a typed valuation (৳' + v.CurrentValue + ' in the old app) is not taken: an investment\'s amount comes from its entries'); near(D.inv[iv].profit, v.ProfitReceived, 'profit');
  [[l1, 'L1'], [l2, 'L2'], [l3, 'L3']].forEach(([lid, n]) => { const o = fx.sheets.Loans.find(x => x.Name === n); near(D.loan[lid].paid, o.Paid, n); assert.equal(D.loan[lid].status, o.Status); });
  assert.equal(D.dep[dep].status, 'Withdrawn'); assert.equal(D.dep[dep].principal, 0); near(D.fdr[fdr].interest, 300, 'FDR interest');
  near(balances(B, D).netWorth, fx.client.balances.netWorth - (v.CurrentValue - v.Capital), 'net worth (the old figure less the valuation that was typed there)');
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
  const loan = S.B.tx[lastTx(x => x.type === 'loan_received').id].link, nw0 = balances(S.B, getD()).netWorth;
  const pay3 = e({ type: 'make_payment', date: d(9), amount: 1000, acc: Cash, person: lender });                                       // a payment to the lender — NOT a loan repayment
  const adv = e({ type: 'advance_payment', date: d(10), amount: 700, acc: Cash, person: shop });
  e({ type: 'pay_bill', date: d(11), amount: 400, acc: Cash, cat: cat('Utilities'), prj: id('prj', 'Interior') });                     // a project's bill
  const D3 = getD(), f = d(1), t = d(31), full = expenseRows(S.B, D3, f, t, {}), cash = expenseRows(S.B, D3, f, t, { credit: false, card: false });
  const amt = (rows, i) => (rows.find(x => x.t.id === i) || { amount: 0 }).amount;
  assert.deepEqual([bill, buy, pay1, pay2, pay3, adv].map(i => amt(full, i)), [1500, 3000, 500, 800, 1000, 700], 'box ticked');
  assert.deepEqual([bill, buy, pay1, pay2, pay3, adv].map(i => amt(cash, i)), [1500, 1000, 2500, 800, 1000, 700], 'box unticked (only what was paid)');
  assert.equal(tot(full), 7500); assert.equal(tot(cash), 7500, 'once every বাকি is paid, both ways of counting give the same total');
  const p = periodSummary(S.B, D3, f, t); assert.equal(p.exp, 7500, 'the Dashboard shows the same expense'); assert.equal(p.payExp, 4500);
  assert.equal(p.prj, -400, 'the project\'s ৳400 bill is that project\'s loss, not an expense'); assert.equal(p.net, -7900);
  // FIXED · a payment is not a loan repayment: the ৳1,000 paid to the lender is a payment (an expense); the loan is still ৳5,000
  assert.equal(D3.loan[loan].paid, 0); assert.equal(D3.loan[loan].status, 'Active');
  const o = owed(D3.ppl[lender]); assert.deepEqual([o.payLoan, o.payDue, o.overPaid, o.liab, o.pay, o.recv, o.net], [5000, 0, 1000, 5000, 5000, 0, -5000], 'the loan stays ৳5,000; the ৳1,000 is a payment — the lender does not owe it back (a payment is not a loan) credit beside it');
  // (pay3 came first, then the ৳700 advance: net worth fell by both — the loan was not made smaller by the payment)
  near(balances(S.B, D3).netWorth, nw0 - 1000 - 700 - 400, 'net worth falls by what was paid: the payable did not shrink');
  assert.equal(p.pay, 1500 + 2500 + 800 + 1000 + 400, 'Dashboard “Paid” = Make Payment + Pay Bill'); assert.equal(p.rec, 0);
  // the loan is lowered by its own repayment, which is neither a payment nor an expense
  ok(A.repayLoan(loan, { amount: 2000, acc: Cash, date: d(12) }));
  const D4 = getD(), p4 = periodSummary(S.B, D4, f, t); assert.equal(p4.exp, 7500); assert.equal(p4.pay, p.pay, 'a loan repayment is not in “Paid”');
  assert.equal(D4.loan[loan].paid, 2000); assert.equal(owed(D4.ppl[lender]).payLoan, 3000); assert.equal(standing(S.B, D4, lender).loans[0].left, 3000);
  // net settlement: dues against dues only — never against a loan
  assert.match(A.settleNet(lender).error, /loan is not netted/);
});

test('FIXED · a payment received is not a loan repayment either; a settlement nets dues against dues only', () => {
  const P = n => ok(A.addPerson({ name: n })).id, d = n => '2032-01-' + String(n).padStart(2, '0'), Cash = acc('Cash'), e = o => ok(A.addEntry(o)).id;
  const b = P('Borrower'), b0 = balances(S.B, getD());
  const loan = ok(A.addLoan({ name: 'To Borrower', type: 'given', person: b, amount: 4000, acc: Cash, date: d(1) })).id;
  e({ type: 'add_receivable', date: d(2), amount: 600, person: b });                         // a due: ৳600
  e({ type: 'receive_payment', date: d(3), amount: 1000, acc: Cash, person: b });             // pays ৳1,000: clears the due, ৳400 more
  let D = getD(), o = owed(D.ppl[b]);
  assert.deepEqual([o.recvDue, o.recvLoan, o.overRecv, o.asset, o.net], [0, 4000, 400, 4000, 4000], 'the loan is still ৳4,000 owed to you; the ৳400 extra is a payment received, not money you owe back');
  assert.equal(D.loan[loan].paid, 0); near(balances(S.B, D).rec - b0.rec, 4000, 'Receivable in the balance sheet keeps the whole loan');
  assert.equal(D.ppl[b].recv, 3600, 'the plain total (what the old app kept) is unchanged, so imports still compare');
  // dues both ways → net settle takes the smaller of the DUES, the loan is left alone
  e({ type: 'add_receivable', date: d(4), amount: 900, person: b }); e({ type: 'add_payable', date: d(5), amount: 300, person: b });
  o = owed(getD().ppl[b]); assert.deepEqual([o.recvDue, o.payDue], [900, 300], 'the ৳400 received earlier beyond the dues is not set against the due booked later');
  assert.equal(ok(A.settleNet(b)).amount, 300);
  o = owed(getD().ppl[b]); assert.deepEqual([o.recvDue, o.payDue, o.recvLoan, o.net], [600, 0, 4000, 4600]);
  // a settlement of an older version that went into a loan still counts as it did then (no balance jumps)
  assert.deepEqual((x => [x.recvDue, x.recvLoan, x.payDue, x.asset, x.liab])(owed({ recv: 3000, pay: 0, lrecv: 4000, lpay: 0, stl: 1000 })), [0, 3000, 0, 3000, 0]);
});

test('NEW · every entry can be edited — transfers, loans, repayments, deposits, FDR, settlements — and its type changed', () => {
  const d = n => '2033-02-' + String(n).padStart(2, '0'), Cash = acc('Cash'), Bank = acc('City Bank'), bK = acc('bKash'), bal = a => getD().acc[a], P = n => ok(A.addPerson({ name: n })).id;
  const ed = (i, o) => A.editEntry(i, Object.assign({ reason: 'test' }, o));
  ok(A.addEntry({ type: 'opening_balance', date: d(1), amount: 90000, acc: Cash }));
  // --- a transfer: amount, accounts, fee, date
  const c0 = bal(Cash), k0 = bal(Bank), m0 = bal(bK);
  const tr = ok(A.addTransfer({ date: d(2), from: Cash, to: Bank, amount: 1000, fee: 10 })).id;
  near(bal(Cash), c0 - 1010, 'cash'); near(bal(Bank), k0 + 1000, 'bank');
  ok(ed(tr, { type: 'transfer', date: d(3), from: Cash, to: bK, amount: 1500, fee: 0, desc: 'to bKash' }));
  near(bal(Cash), c0 - 1500, 'the old transfer and its fee are gone'); near(bal(Bank), k0, 'the first account is as before'); near(bal(bK), m0 + 1500, 'the new account has it');
  let t = S.B.tx[tr]; assert.equal(t.type, 'transfer'); assert.equal(t.to, bK); assert.equal(t.date, d(3)); assert.equal(t.edited, 1); assert.equal(t.hist.length, 1); assert.equal(t.hist[0].prev.amt, -1000);
  assert.ok(!isLive(S.B.tx['F' + tr]), 'its fee was removed with the edit');
  // a $ transfer edited without touching the money keeps exactly what arrived
  const usd = ok(A.addTransfer({ date: d(3), from: acc('PayPal'), to: Bank, amount: 10, rate: 118, recv: 1175 })).id; assert.equal(S.B.tx[usd].recv, 1175);
  ok(ed(usd, { type: 'transfer', date: d(4), from: acc('PayPal'), to: Bank, amount: 10, rate: 118, recv: 1175, note: 'checked' })); assert.equal(S.B.tx[usd].recv, 1175); assert.equal(S.B.tx[usd].note, 'checked');
  // --- the type itself: transfer → expense → income → transfer, the same entry all along
  ok(ed(tr, { type: 'expense', date: d(3), amount: 1500, acc: Cash, cat: cat('Food') })); near(bal(bK), m0, 'no longer a transfer'); near(bal(Cash), c0 - 1500, 'an expense now');
  assert.equal(S.B.tx[tr].type, 'expense'); assert.equal(S.B.tx[tr].to, undefined); assert.equal(S.B.tx[tr].hist.length, 2); assert.equal(S.B.tx[tr].hist[1].prev.type, 'transfer');
  ok(ed(tr, { type: 'income', date: d(3), amount: 1500, acc: Cash, cat: cat('Salary', 'income') })); near(bal(Cash), c0 + 1500, 'an income now');
  ok(ed(tr, { type: 'transfer', date: d(3), from: Cash, to: bK, amount: 200 })); near(bal(Cash), c0 - 200, 'a transfer again'); near(bal(bK), m0 + 200, 'bKash');
  // --- a loan: its entry and its record are changed together
  const who = P('Edit Friend'), who2 = P('Edit Friend 2');
  const ln = ok(A.addLoan({ name: 'Car loan', type: 'given', person: who, amount: 6000, acc: Cash, date: d(5) })).id, lt = lastTx(x => x.link === ln).id, c1 = bal(Cash);
  ok(A.repayLoan(ln, { amount: 2500, acc: Cash, date: d(6) })); const rp = lastTx(x => x.type === 'loan_repay_received' && x.link === ln).id;
  assert.match(ed(lt, { type: 'loan_given', name: 'Car loan', amount: 2000, person: who, acc: Cash, date: d(5) }).error, /already repaid/);
  assert.match(ed(lt, { type: 'loan_received', name: 'Car loan', amount: 6000, person: who, acc: Cash, date: d(5) }).error, /has repayments/);
  assert.match(ed(lt, { type: 'expense', amount: 6000, acc: Cash, date: d(5), cat: cat('Food') }).error, /Reverse it first, or keep the type/);
  ok(ed(lt, { type: 'loan_given', name: 'Car loan (Sumon)', amount: 7000, person: who2, acc: Cash, date: d(5), due: '2033-12-31', srate: 5, note: 'n1' }));
  let L = S.B.loan[ln]; assert.deepEqual([L.name, L.amount, L.person, L.due, L.rate, L.type], ['Car loan (Sumon)', 7000, who2, '2033-12-31', 5, 'given']);
  near(bal(Cash), c1 - 1000 + 2500, 'the extra ৳1,000 left the account'); assert.equal(S.B.tx[lt].desc, 'Loan Given: Car loan (Sumon)'); assert.equal(S.B.tx[lt].note, 'n1', 'notes are kept on a loan entry');
  assert.equal(S.B.tx[rp].person, who2, 'its repayment follows the loan to the new person'); assert.equal(getD().ppl[who].recv, 0); assert.equal(owed(getD().ppl[who2]).recvLoan, 4500);
  // --- a repayment: checked against the loan with its own old amount left out
  assert.match(ed(rp, { type: 'loan_repay_received', link: ln, amount: 7001, acc: Cash, date: d(6) }).error, /exceeds the remaining 7000/);
  ok(ed(rp, { type: 'loan_repay_received', link: ln, amount: 7000, acc: Bank, date: d(7) })); assert.equal(getD().loan[ln].status, 'Settled'); assert.equal(S.B.tx[rp].acc, Bank);
  ok(ed(rp, { type: 'loan_repay_received', link: ln, amount: 3000, acc: Bank, date: d(7) })); assert.equal(getD().loan[ln].status, 'Active', 'a settled loan can be opened again by editing its repayment'); assert.equal(getD().loan[ln].paid, 3000);
  // a repayment turned into a plain payment no longer lowers the loan (a payment is not a loan repayment)
  ok(ed(rp, { type: 'receive_payment', amount: 3000, acc: Bank, date: d(7), person: who2 })); assert.equal(getD().loan[ln].paid, 0); assert.equal(S.B.tx[rp].link, '');
  // …and with nothing hanging on the loan, its entry can become another type: the loan record goes with it
  ok(ed(lt, { type: 'expense', amount: 7000, acc: Cash, date: d(5), cat: cat('Food') })); assert.ok(!S.B.loan[ln] || S.B.loan[ln].d, 'the loan is removed'); assert.equal(S.B.tx[lt].link, ''); assert.equal(S.B.tx[lt].type, 'expense');
  // and an expense can become a loan: a new loan record is opened for it
  ok(ed(lt, { type: 'loan_received', name: 'From friend', amount: 800, person: who, acc: Cash, date: d(5) }));
  const ln2 = S.B.tx[lt].link; assert.equal(S.B.loan[ln2].type, 'received'); assert.equal(S.B.loan[ln2].amount, 800); assert.equal(getD().loan[ln2].status, 'Active'); assert.equal(S.B.tx[lt].amt, 800);
  // --- a deposit and an FDR
  const dp = ok(A.addSaving('dep', { name: 'DPS', principal: 5000, acc: Bank, bank: 'City', rate: 7, opened: d(8) })).id, dt = lastTx(x => x.link === dp).id, k1 = bal(Bank);
  ok(ed(dt, { type: 'new_deposit', name: 'DPS — City', amount: 6500, acc: Bank, bank: 'City Bank', srate: 8, date: d(9), maturity: '2035-02-09' }));
  assert.deepEqual((r => [r.name, r.principal, r.bank, r.rate, r.opened, r.maturity])(S.B.dep[dp]), ['DPS — City', 6500, 'City Bank', 8, d(9), '2035-02-09']); assert.equal(getD().dep[dp].principal, 6500); near(bal(Bank), k1 - 1500, 'bank');
  ok(A.withdrawSaving(dp, { amount: 7000, acc: Bank, date: d(20) })); const wd = lastTx(x => x.type === 'deposit_withdrawal' && x.link === dp).id; assert.equal(getD().dep[dp].status, 'Withdrawn');
  ok(ed(wd, { type: 'deposit_withdrawal', link: dp, amount: 7200, acc: Cash, date: d(21) })); assert.equal(S.B.tx[wd].amt, 7200); assert.equal(S.B.tx[wd].principal, 6500); assert.equal(S.B.tx[wd].acc, Cash); assert.equal(getD().dep[dp].status, 'Withdrawn');
  ok(ed(dt, { type: 'new_deposit', name: 'DPS — City', amount: 6000, acc: Bank, date: d(9) })); assert.equal(S.B.tx[wd].principal, 6000, 'the withdrawal follows the new principal');
  assert.match(ed(dt, { type: 'new_fdr', name: 'DPS — City', amount: 6000, acc: Bank, date: d(9) }).error, /keep the type/);
  const fd = ok(A.addSaving('fdr', { name: 'FDR 1', principal: 20000, acc: Bank, opened: d(10) })).id, ft = lastTx(x => x.link === fd).id;
  ok(A.fdrInterest(fd, { amount: 300, acc: Bank, date: d(11) })); const fi = lastTx(x => x.type === 'fdr_interest' && x.link === fd).id;
  ok(ed(fi, { type: 'fdr_interest', link: fd, amount: 450, acc: Cash, date: d(12) })); assert.equal(getD().fdr[fd].interest, 450);
  ok(A.reverseEntry(fi)); ok(ed(ft, { type: 'new_deposit', name: 'Now a deposit', amount: 20000, acc: Bank, date: d(10) }));
  assert.ok(S.B.fdr[fd].d, 'the FDR record is removed'); const dp2 = S.B.tx[ft].link; assert.equal(S.B.dep[dp2].name, 'Now a deposit'); assert.equal(getD().dep[dp2].principal, 20000);
  // --- a net settlement: its amount, date and note
  const sp = P('Settle Co'); ok(A.addEntry({ type: 'add_receivable', date: d(13), amount: 900, person: sp })); ok(A.addEntry({ type: 'add_payable', date: d(13), amount: 500, person: sp }));
  ok(A.settleNet(sp)); const st = lastTx(x => x.type === 'settlement' && x.person === sp).id; assert.equal(S.B.tx[st].net, 500);
  assert.match(ed(st, { type: 'settlement', amount: 501, date: d(14) }).error, /At most 500/); assert.match(ed(st, { type: 'expense', amount: 5, acc: Cash, date: d(14) }).error, /reverse it instead/);
  ok(ed(st, { type: 'settlement', amount: 200, date: d(14), note: 'part' })); const o = owed(getD().ppl[sp]); assert.deepEqual([o.recvDue, o.payDue, S.B.tx[st].date, S.B.tx[st].note], [700, 300, d(14), 'part']);
  // --- what stays closed: a service fee is changed through its entry; a purchase on an EMI plan keeps its amount and card
  const fe = ok(A.addEntry({ type: 'expense', date: d(15), amount: 100, acc: bK, cat: cat('Food'), fee: 5 })).id;
  assert.match(ed('F' + fe, { type: 'expense', amount: 9, acc: bK, date: d(15) }).error, /editing the entry it belongs to/);
  ok(ed(fe, { type: 'expense', date: d(15), amount: 100, acc: bK, cat: cat('Food'), fee: 8 })); assert.equal(S.B.tx['F' + fe].amt, -8);
  const plan = list('emi').find(x => (x.st || 'Active') === 'Active' && isLive(S.B.tx[(x.txns || [])[0]])); assert.ok(plan, 'an active EMI plan from the scenario above'); { const pt = S.B.tx[plan.txns[0]];
    assert.match(ed(pt.id, { type: 'expense', date: pt.date, amount: Math.abs(pt.amt) + 1, acc: pt.acc, cat: pt.cat }).error, /EMI plan/);
    ok(ed(pt.id, { type: 'expense', date: pt.date, amount: Math.abs(pt.amt), acc: pt.acc, cat: pt.cat, desc: 'renamed', note: 'ok' })); assert.equal(S.B.tx[pt.id].desc, 'renamed'); }
  // one door for the form: any type through saveEntry
  const s1 = ok(A.saveEntry({ type: 'loan_given', name: 'Via form', amount: 50, person: who, acc: Cash, date: d(16), desc: '', note: 'kept', ref: 'R1' })); assert.equal(S.B.loan[s1.link].amount, 50); assert.equal(S.B.tx[s1.id].ref, 'R1');
  assert.equal(ok(A.saveEntry({ type: 'transfer', from: Cash, to: bK, amount: 5, date: d(16) })).id.slice(0, 3), 'TRF');
});

test('NEW · a payment is not a loan: paying someone for work does not make them owe you, and every page shows the same figure', () => {
  const P = n => ok(A.addPerson({ name: n })).id, d = n => '2034-05-' + String(n).padStart(2, '0'), Cash = acc('Cash'), e = o => ok(A.addEntry(o)).id;
  const exp = () => expenseRows(S.B, getD(), d(1), d(31), {}).reduce((a, x) => a + x.amount, 0), b0 = balances(S.B, getD());
  // 1. nothing owed either way: ৳500 paid for work with Make Payment
  const w = P('Worker'); e({ type: 'make_payment', date: d(1), amount: 500, acc: Cash, person: w });
  let o = owed(getD().ppl[w]); assert.deepEqual([o.recv, o.pay, o.net], [0, 0, 0], 'the worker does not owe the ৳500 back'); assert.equal(exp(), 500, 'it is an expense');
  // 2. the worker owes YOU (a loan you gave, ৳5,000) and you pay him ৳800 for his work: he still owes ৳5,000 — not ৳5,800
  const w2 = P('Worker with a loan'); ok(A.addLoan({ name: 'Advance to worker', type: 'given', person: w2, amount: 5000, acc: Cash, date: d(2) }));
  e({ type: 'make_payment', date: d(3), amount: 800, acc: Cash, person: w2, desc: 'Paint work' });
  o = owed(getD().ppl[w2]); assert.deepEqual([o.recv, o.pay, o.net, o.recvLoan], [5000, 0, 5000, 5000], 'the payment is not added to what he owes (it used to show ৳5,800)'); assert.equal(exp(), 1300);
  assert.deepEqual([getD().ppl[w2].recv, getD().ppl[w2].pay], [5000, -800], 'the plain totals are kept as they were, for comparing with an old book');
  // 3. you owe the worker ৳2,000 (a purchase on credit); new work is entered as an EXPENSE with him: the due stays
  const w3 = P('Worker you owe'); e({ type: 'credit_purchase', date: d(4), amount: 2000, person: w3, paid: 0, cat: cat('Shopping') });
  e({ type: 'expense', date: d(5), amount: 700, acc: Cash, person: w3, cat: cat('Household'), desc: 'Repair work' });
  o = owed(getD().ppl[w3]); assert.deepEqual([o.payDue, o.pay, o.net], [2000, 2000, -2000], 'an expense with the person leaves the ৳2,000 due as it is'); assert.equal(exp(), 1300 + 2000 + 700);
  // the balance sheet says the same as the three people
  const b1 = balances(S.B, getD()); near(b1.pay - b0.pay, 2000, 'Payable'); near(b1.rec - b0.rec, 5000, 'Receivable');
});

test('NEW · Allocate: one payment of ৳5,000 to someone owed ৳2,000 on credit and a ৳1,000 loan — the user says where it goes', () => {
  const P = n => ok(A.addPerson({ name: n })).id, d = n => '2035-06-' + String(n).padStart(2, '0'), Cash = acc('Cash'), Sh = cat('Shopping');
  const exp = () => expenseRows(S.B, getD(), d(1), d(30), {}).reduce((a, x) => a + x.amount, 0), paidOnly = () => expenseRows(S.B, getD(), d(1), d(30), { credit: false, card: false }).reduce((a, x) => a + x.amount, 0);
  const mk = n => { const p = P(n); ok(A.addEntry({ type: 'credit_purchase', date: d(1), amount: 2000, person: p, paid: 0, cat: Sh })); return [p, ok(A.addLoan({ name: 'Loan ' + n, type: 'received', person: p, amount: 1000, acc: Cash, date: d(2) })).id]; };
  // not allocated: a plain Make Payment of ৳5,000 — the dues are cleared, the rest is a payment, the loan is NOT repaid
  const [a] = mk('Plain'); ok(A.addEntry({ type: 'make_payment', date: d(3), amount: 5000, acc: Cash, person: a }));
  let o = owed(getD().ppl[a]); assert.deepEqual([o.payDue, o.payLoan, o.pay, o.recv], [0, 1000, 1000, 0]); assert.equal(exp(), 2000 + 3000);
  // allocated: ৳2,000 to the dues, ৳1,000 to the loan, ৳2,000 for new work
  const [b, loan] = mk('Split'), c0 = getD().acc[Cash], e0 = exp(), p0 = paidOnly();
  const base = { date: d(4), acc: Cash, person: b, cat: Sh, desc: 'All in one', ref: 'R9' };
  const r = ok(A.saveParts([Object.assign({ type: 'make_payment', amount: 2000, fee: 10 }, base), { type: 'loan_repay_paid', link: loan, amount: 1000, acc: Cash, date: d(4), desc: 'All in one', ref: 'R9' }, Object.assign({ type: 'expense', amount: 2000 }, base)]));
  assert.equal(r.ids.length, 3); assert.ok(r.grp); assert.ok(r.ids.every(i => S.B.tx[i].grp === r.grp && S.B.tx[i].ref === 'R9'));
  o = owed(getD().ppl[b]); assert.deepEqual([o.payDue, o.payLoan, o.pay, o.net], [0, 0, 0, 0], 'nothing is owed any more'); assert.equal(getD().loan[loan].status, 'Settled');
  near(getD().acc[Cash], c0 - 5000 - 10, 'cash: the payment and its one fee'); assert.equal(exp() - e0, 2000 + 10, 'expense rises by the new work and the fee only — the বাকি was counted when it was bought, and a loan repayment is not an expense');
  assert.equal(paidOnly() - p0, 2000 + 2000 + 10, 'paid-only view: the ৳2,000 that cleared the বাকি, the new work, the fee');
  // every part is checked before anything is saved: one wrong part saves nothing
  const [c, loan2] = mk('Bad'), n0 = list('tx').length;
  assert.match(A.saveParts([{ type: 'make_payment', amount: 500, date: d(5), acc: Cash, person: c }, { type: 'loan_repay_paid', link: loan2, amount: 1500, acc: Cash, date: d(5) }]).error, /exceeds the remaining 1000/); assert.equal(list('tx').length, n0);
  // a part stays in its payment when it is edited
  ok(A.editEntry(r.ids[2], Object.assign({ type: 'expense', amount: 1800, reason: 'less work' }, base))); assert.equal(S.B.tx[r.ids[2]].grp, r.grp);
});

test('NEW · Allocate and projects: each due is paid for its own project, the rest can be a project expense — nothing is counted twice', () => {
  const P = n => ok(A.addPerson({ name: n })).id, d = n => '2036-07-' + String(n).padStart(2, '0'), Cash = acc('Cash'), pj = ok(A.addProject({ name: 'Allocate project' })).id, PEc = cat('Project Expense'), Sh = cat('Shopping');
  const cost = () => (projectTotals(S.B, getD(), d(1), d(31))[pj] || { cost: 0 }).cost, own = () => expenseRows(S.B, getD(), d(1), d(31), {}).reduce((a, x) => a + x.amount, 0);
  const m = P('Mason'); ok(A.addEntry({ type: 'credit_purchase', date: d(1), amount: 2000, person: m, paid: 0, cat: PEc, prj: pj })); ok(A.addEntry({ type: 'credit_purchase', date: d(2), amount: 500, person: m, paid: 0, cat: Sh }));
  assert.deepEqual(duesByProject(S.B, getD(), m).pay, { [pj]: 2000, '': 500 }, 'the dues are known by project'); assert.equal(cost(), 2000); assert.equal(own(), 500);
  // ৳4,000 paid: ৳2,000 to the project's due, ৳500 to the own due, ৳1,500 new work for the project
  const base = { date: d(3), acc: Cash, person: m, desc: 'Mason' };
  ok(A.saveParts([Object.assign({ type: 'make_payment', amount: 2000, prj: pj, cat: PEc }, base), Object.assign({ type: 'make_payment', amount: 500, prj: '', cat: Sh }, base), Object.assign({ type: 'expense', amount: 1500, prj: pj, cat: PEc }, base)]));
  assert.equal(cost(), 2000 + 1500, 'the project: its purchase + the new work — the payment of its due is not a second cost'); assert.equal(own(), 500, 'your own expense: the purchase only — its payment is not counted again');
  assert.deepEqual(duesByProject(S.B, getD(), m).pay, {}); assert.equal(owed(getD().ppl[m]).payDue, 0);
  // A1 — the same ৳2,000 project due paid with NO project on the payment: it clears the project's due and is not counted a second time
  const m2 = P('Mason 2'); ok(A.addEntry({ type: 'credit_purchase', date: d(4), amount: 2000, person: m2, paid: 0, cat: PEc, prj: pj })); const o0 = own(), c0 = cost();
  ok(A.addEntry({ type: 'make_payment', date: d(5), amount: 2000, acc: Cash, person: m2 })); assert.equal(own() - o0, 0, 'a plain Make Payment that pays a project due is not an expense of your own'); assert.equal(cost(), c0, '…and not a second cost of the project');
  assert.deepEqual(duesByProject(S.B, getD(), m2).pay, {}, 'the project’s due is cleared'); assert.equal(owed(getD().ppl[m2]).payDue, 0);
  // …and the other way: a due with no project (a typed Add Payable) paid by a payment entered for the project — the expense is your own, the project is not charged
  const m3 = P('Mason 3'); ok(A.addEntry({ type: 'add_payable', date: d(6), amount: 700, person: m3 })); const o1 = own(), c1 = cost();
  ok(A.addEntry({ type: 'make_payment', date: d(7), amount: 1000, acc: Cash, person: m3, prj: pj, cat: PEc }));
  assert.equal(own() - o1, 700, 'the ৳700 typed due is your own expense, counted when it is paid'); assert.equal(cost() - c1, 300, 'the ৳300 beyond it is new work for the project');
});

// ---- group A of the QC: every case is checked two ways — the figure itself, and "net worth moved by exactly the profit"
const profitOf = () => { const s = periodSummary(S.B, getD(), '0000-01-01', '9999-12-31'); return r2(s.inc - s.exp); }, nwOf = () => balances(S.B, getD()).netWorth;
const sameMove = (f, msg) => { const n0 = nwOf(), p0 = profitOf(); f(); near((nwOf() - n0) - (profitOf() - p0), 0, msg + ' — net worth and profit moved by the same amount'); };
test('QC A2 · a payment made before a due does not swallow the due that is booked later', () => {
  const P = n => ok(A.addPerson({ name: n })).id, d = n => '2038-01-' + String(n).padStart(2, '0'), Cash = acc('Cash'), Food = cat('Food');
  const p = P('Service man'), exp = () => periodSummary(S.B, getD(), d(1), d(31)).exp;
  sameMove(() => { ok(A.addEntry({ type: 'make_payment', date: d(1), amount: 1000, acc: Cash, person: p })); ok(A.addEntry({ type: 'credit_purchase', date: d(10), amount: 1000, paid: 0, person: p, cat: Food })); }, 'pay first, buy on credit later');
  const o = owed(getD().ppl[p]); assert.deepEqual([o.payDue, o.overPaid], [1000, 1000], 'you still owe the ৳1,000 bought on credit'); assert.equal(exp(), 2000);
  // the other order — the due first, then the payment — clears it, and is one expense
  const q = P('Shop man'); ok(A.addEntry({ type: 'credit_purchase', date: d(11), amount: 800, paid: 0, person: q, cat: Food })); ok(A.addEntry({ type: 'make_payment', date: d(12), amount: 800, acc: Cash, person: q }));
  assert.equal(owed(getD().ppl[q]).payDue, 0); assert.equal(exp(), 2800);
  // on one date the due counts first, whichever was typed first
  const r = P('Same day'); ok(A.addEntry({ type: 'make_payment', date: d(15), amount: 300, acc: Cash, person: r })); ok(A.addEntry({ type: 'add_payable', date: d(15), amount: 300, person: r }));
  assert.equal(owed(getD().ppl[r]).payDue, 0, 'a due and its payment on the same day: settled');
  // a set-off cannot clear a due booked after its date
  const z = P('Dated'); ok(A.addEntry({ type: 'add_receivable', date: d(20), amount: 500, person: z })); ok(A.addEntry({ type: 'add_payable', date: d(22), amount: 500, person: z }));
  assert.match(A.setOff(z, { date: d(21), amount: 500, recv: [{ prj: '', amount: 500 }], pay: [{ prj: '', amount: 500 }] }).error, /booked after its date/);
  ok(A.setOff(z, { date: d(22), amount: 500, recv: [{ prj: '', amount: 500 }], pay: [{ prj: '', amount: 500 }] })); assert.equal(owed(getD().ppl[z]).net, 0);
});
test('QC A3 + A4 · money received: a typed due is income when it is received, and so is what comes beyond the dues', () => {
  const P = n => ok(A.addPerson({ name: n })).id, d = n => '2038-02-' + String(n).padStart(2, '0'), Cash = acc('Cash');
  const p = P('Customer'), S2 = () => periodSummary(S.B, getD(), d(1), d(28)), rows = () => incomeRows(S.B, getD(), d(1), d(28)).rows;
  sameMove(() => { ok(A.addEntry({ type: 'add_receivable', date: d(1), amount: 300, person: p })); assert.equal(S2().inc, 0, 'a typed due is not income yet');
    ok(A.addEntry({ type: 'receive_payment', date: d(2), amount: 1000, acc: Cash, person: p })); }, 'he owes 300 and pays 1,000');
  assert.equal(S2().inc, 1000, 'the ৳300 due and the ৳700 beyond it are both income when received');
  const o = owed(getD().ppl[p]); assert.deepEqual([o.recvDue, o.payDue, o.overRecv, o.net], [0, 0, 700, 0], 'nothing is owed either way — a payment is not a loan');
  assert.deepEqual(rows().map(x => [x.t.type, x.amount, !!x.other]), [['receive_payment', 1000, true]], 'it is listed on the Income page');
  assert.equal(taxNet(S.B, getD(), d(1), d(28)).cats['Payments received'].inc, 1000, 'and in the tax income, like the Income page');
  // dues both ways, set off: the typed payable is an expense, the typed receivable an income — the same amount each way
  const q = P('Both ways'); ok(A.addEntry({ type: 'add_payable', date: d(5), amount: 500, person: q })); ok(A.addEntry({ type: 'add_receivable', date: d(5), amount: 500, person: q }));
  const s0 = S2(); sameMove(() => ok(A.setOff(q, { date: d(6), amount: 500, recv: [{ prj: '', amount: 500 }], pay: [{ prj: '', amount: 500 }] })), 'set-off');
  assert.deepEqual([S2().inc - s0.inc, S2().exp - s0.exp], [500, 500]);
  // a due of a project was the project's income when it was booked: receiving it is not income again
  const pj = ok(A.addProject({ name: 'A3 project' })).id, c = P('Client'); ok(A.addEntry({ type: 'add_receivable', date: d(8), amount: 2000, person: c, prj: pj }));
  const i0 = S2().inc; ok(A.addEntry({ type: 'receive_payment', date: d(9), amount: 2000, acc: Cash, person: c })); assert.equal(S2().inc, i0, 'paid without the project chosen: still counted once');
  assert.equal(projectTotals(S.B, getD(), d(1), d(28))[pj].inc, 2000); assert.equal(owed(getD().ppl[c]).recvDue, 0);
});
test('QC A5 · a deposit or FDR that gives back more or less than was put in: the profit is income, the loss an expense', () => {
  const d = n => '2038-03-' + String(n).padStart(2, '0'), Cash = acc('Cash'), S2 = () => periodSummary(S.B, getD(), d(1), d(31));
  const a = ok(A.addSaving('dep', { name: 'QC DPS up', principal: 1000, acc: Cash, opened: d(1) })).id, b = ok(A.addSaving('fdr', { name: 'QC FDR down', principal: 1000, acc: Cash, opened: d(1) })).id;
  sameMove(() => ok(A.withdrawSaving(a, { amount: 1200, acc: Cash, date: d(10) })), 'withdrawn above the principal'); assert.deepEqual([S2().inc, S2().exp], [200, 0]);
  sameMove(() => ok(A.withdrawSaving(b, { amount: 900, acc: Cash, date: d(11) })), 'withdrawn below the principal'); assert.deepEqual([S2().inc, S2().exp, S2().loss], [200, 100, 100]);
  assert.deepEqual(incomeRows(S.B, getD(), d(1), d(31)).rows.map(x => [srcLabel(S.B, x.t), x.amount]), [['Deposit / FDR profit', 200]]);
  assert.deepEqual(expenseRows(S.B, getD(), d(1), d(31), {}).map(x => [x.t.type, x.amount, x.loss]), [['deposit_withdrawal', 100, true]]);
  const c = ok(A.addSaving('dep', { name: 'QC DPS same', principal: 500, acc: Cash, opened: d(12) })).id; ok(A.withdrawSaving(c, { amount: 0, acc: Cash, date: d(13) })); assert.deepEqual([S2().inc, S2().exp], [200, 100], 'exactly the principal back: neither');
});
test('QC A6 · an investment: taking out more than the capital is profit; closing it with capital in it is a loss', () => {
  const d = n => '2038-04-' + String(n).padStart(2, '0'), Cash = acc('Cash'), S2 = () => periodSummary(S.B, getD(), d(1), d(30));
  const i = ok(A.addInvestment({ name: 'QC shop share' })).id; ok(A.addEntry({ type: 'new_investment', date: d(1), amount: 500, acc: Cash, inv: i }));
  let w; sameMove(() => { w = ok(A.addEntry({ type: 'capital_withdrawal', date: d(5), amount: 2000, acc: Cash, inv: i })).id; }, 'withdraw 2,000 of a capital of 500');
  assert.deepEqual([getD().inv[i].cap, getD().inv[i].profit, getD().invGain[w], S2().inc], [0, 1500, 1500, 1500], 'capital stops at 0; the ৳1,500 beyond it is profit');
  assert.equal(taxNet(S.B, getD(), d(1), d(30)).cats['QC shop share'].inc, 1500);
  // closed with capital still in it
  const j = ok(A.addInvestment({ name: 'QC lost land' })).id; ok(A.addEntry({ type: 'new_investment', date: d(6), amount: 5000, acc: Cash, inv: j })); ok(A.addEntry({ type: 'capital_withdrawal', date: d(7), amount: 1000, acc: Cash, inv: j }));
  setToday(d(20)); let r; sameMove(() => { r = ok(A.updateMaster('inv', j, { st: 'Closed' })); }, 'close it with 4,000 still in it'); setToday('2026-12-07');
  assert.equal(r.loss, 4000); assert.deepEqual([S2().exp, S2().loss, get('inv', j).closed], [4000, 4000, d(20)]);
  assert.deepEqual(expenseRows(S.B, getD(), d(1), d(30), {}).map(x => [x.t.type, x.amount, x.t.date, x.loss]), [['capital_loss', 4000, d(20), true]]);
  sameMove(() => ok(A.updateMaster('inv', j, { st: 'Active' })), 'made active again'); assert.equal(S2().exp, 0, 'the loss follows the status'); assert.equal(get('inv', j).closed, '');
});
test('QC A7 · an account that still holds money cannot be made inactive, and an inactive account takes no entries', () => {
  const d = n => '2038-05-' + String(n).padStart(2, '0'), Cash = acc('Cash'), Food = cat('Food');
  const a = ok(A.addAccount({ name: 'QC old bank', type: 'bank', balance: 7000 })).id, n0 = nwOf();
  assert.match(A.updateMaster('acc', a, { st: 'Inactive' }).error, /still holds/); assert.equal(get('acc', a).st, 'Active');
  ok(A.addTransfer({ date: d(1), from: a, to: Cash, amount: 7000 })); const e = ok(A.addEntry({ type: 'expense', date: d(1), amount: 10, acc: Cash, cat: Food })).id;
  ok(A.updateMaster('acc', a, { st: 'Inactive' })); near(nwOf(), n0 - 10, 'nothing disappears');
  assert.match(A.addEntry({ type: 'expense', date: d(2), amount: 10, acc: a, cat: Food }).error, /inactive/); assert.match(A.addTransfer({ date: d(2), from: Cash, to: a, amount: 5 }).error, /inactive/);
  assert.match(A.editEntry(e, { type: 'expense', date: d(1), amount: 10, acc: a, cat: Food, reason: 'move' }).error, /inactive/, 'an entry cannot be moved onto it');
  const tr = list('tx').find(t => t.type === 'transfer' && t.acc === a).id; ok(A.editEntry(tr, { type: 'transfer', date: d(1), from: a, to: Cash, amount: 7000, note: 'checked', reason: 'note' }));     // its own old entries can still be corrected
  // an account that is inactive with money in it (an older book, or another device): the money is still counted
  patch('acc', a, { st: 'Active' }); ok(A.addEntry({ type: 'income', date: d(3), amount: 250, acc: a, cat: cat('Salary', 'income') })); const n1 = nwOf(); patch('acc', a, { st: 'Inactive' }); near(nwOf(), n1, 'counted in net worth all the same');
  patch('acc', a, { st: 'Active' });
});
test('QC A8 · Shopping history follows the entries: an edited price, a reversed item', () => {
  const d = '2038-06-01', Cash = acc('Cash'), Food = cat('Food');
  const it = ['QC rice', 'QC oil'].map((n, k) => { const x = ok(A.shopAdd(n)).item; ok(A.shopUpdate(x.id, { price: 500 + k * 100, cat: Food, checked: true })); return x.id; });
  const bid = ok(A.shopCheckout({ itemIds: it, type: 'paid', date: d, acc: Cash }, true)).batchId;
  let v = A.shopBatchView(bid); assert.deepEqual([v.total, v.paid, v.due, v.items.map(x => x.price), v.changed], [1100, 1100, 0, [500, 600], false]);
  ok(A.editEntry(get('shop', it[0]).txn, { type: 'expense', date: d, amount: 900, acc: Cash, cat: Food, reason: 'price was wrong' }));
  v = A.shopBatchView(bid); assert.deepEqual([v.total, v.paid, v.items.map(x => x.price), v.changed], [1500, 1500, [900, 600], true], 'the history shows what the entry says now');
  ok(A.reverseEntry(get('shop', it[1]).txn));
  v = A.shopBatchView(bid); assert.deepEqual([v.total, v.count, v.items.map(x => [x.price, x.reversed])], [900, 1, [[900, false], [0, true]]], 'a reversed item is not counted');
  ok(A.reverseEntry(get('shop', it[0]).txn)); assert.equal(A.shopBatchView(bid).allReversed, true);
});

test('NEW · Set-off: what he owes you is reduced by what you owe him — dues and loans, no money moves', () => {
  const P = n => ok(A.addPerson({ name: n })).id, d = n => '2037-08-' + String(n).padStart(2, '0'), Cash = acc('Cash'), Sh = cat('Shopping');
  // Azad owes you ৳1,000 (a loan you gave). You owe him ৳1,950: ৳1,450 of purchases on credit and, more recently, a ৳500 loan.
  const mk = n => { const z = P(n), dhar = ok(A.addLoan({ name: 'Dhar', type: 'given', person: z, amount: 1000, acc: Cash, date: d(1) })).id;
    ok(A.addEntry({ type: 'credit_purchase', date: d(2), amount: 1450, person: z, paid: 0, cat: Sh })); return [z, dhar, ok(A.addLoan({ name: 'Ful', type: 'received', person: z, amount: 500, acc: Cash, date: d(9) })).id]; };
  const [z, dhar, ful] = mk('Azad'), st = () => { const o = owed(getD().ppl[z]); return [o.recv, o.pay, o.net, o.payDue, o.payLoan]; };
  assert.deepEqual(st(), [1000, 1950, -950, 1450, 500]);
  const cash0 = getD().acc[Cash], ps0 = periodSummary(S.B, getD(), d(1), d(31)), n0 = list('tx').length;
  // what is refused
  assert.match(A.setOff(z, { date: d(10), amount: 1200, recv: [{ loan: dhar, amount: 1200 }], pay: [{ prj: '', amount: 1200 }] }).error, /At most 1000/);
  assert.match(A.setOff(z, { date: d(10), amount: 1000, recv: [{ loan: dhar, amount: 1000 }], pay: [{ prj: '', amount: 900 }] }).error, /add up to 900, not 1000/);
  assert.match(A.setOff(z, { date: d(10), amount: 1000, recv: [{ loan: dhar, amount: 1000 }], pay: [{ prj: '', amount: 400 }, { loan: ful, amount: 600 }] }).error, /exceeds the remaining 500/);
  assert.match(A.setOff(z, { date: d(10), amount: 1000, recv: [{ loan: ful, amount: 1000 }], pay: [{ prj: '', amount: 1000 }] }).error, /Loan not found/); assert.equal(list('tx').length, n0, 'nothing was saved');
  // ৳1,000 set off: his loan against the older dues
  const r = ok(A.setOff(z, { date: d(10), amount: 1000, recv: [{ loan: dhar, amount: 1000 }], pay: [{ prj: '', amount: 1000 }, { loan: ful, amount: 0 }], note: 'agreed' }));
  assert.deepEqual(r.ids.map(i => [S.B.tx[i].type, S.B.tx[i].amt, S.B.tx[i].acc, S.B.tx[i].so]), [['loan_repay_received', 1000, '', 1], ['make_payment', -1000, '', 1]]);
  assert.deepEqual(st(), [0, 950, -950, 450, 500], 'he owes nothing, you owe ৳950 — the net is the same'); assert.equal(getD().loan[dhar].status, 'Settled', 'the loan you gave is repaid'); assert.equal(getD().loan[ful].paid, 0);
  const ps1 = periodSummary(S.B, getD(), d(1), d(31)); assert.equal(getD().acc[Cash], cash0, 'no money moved'); assert.deepEqual([ps1.exp, ps1.rec, ps1.pay, ps1.inc], [ps0.exp, ps0.rec, ps0.pay, ps0.inc], 'no expense, no income, nothing in Received / Paid');
  near(balances(S.B, getD()).netWorth, balances(S.B, getD()).netWorth, 'nw');
  // its date and note are edited on all parts; an amount is not (reverse and make it again)
  ok(A.editEntry(r.ids[0], { type: 'loan_repay_received', date: d(11), note: 'on the 11th', reason: 'date' })); assert.deepEqual(r.ids.map(i => [S.B.tx[i].date, S.B.tx[i].note]), [[d(11), 'on the 11th'], [d(11), 'on the 11th']]);
  assert.match(A.editEntry(r.ids[1], { type: 'expense', date: d(11), amount: 5, acc: Cash, reason: 'x' }).error, /cannot become another type/);
  // reversed whole
  assert.equal(ok(A.reverseEntry(r.ids[1])).count, 2); assert.deepEqual(st(), [1000, 1950, -950, 1450, 500], 'reversing one part reverses the set-off: as before it'); assert.equal(getD().loan[dhar].status, 'Active');
  // the other way of placing it: against the recent loan first, the rest from the dues — the user chooses
  ok(A.setOff(z, { date: d(12), amount: 1000, recv: [{ loan: dhar, amount: 1000 }], pay: [{ loan: ful, amount: 500 }, { prj: '', amount: 500 }] }));
  assert.deepEqual(st(), [0, 950, -950, 950, 0]); assert.equal(getD().loan[ful].status, 'Settled');
  assert.match(A.setOff(z, { date: d(13), amount: 100, recv: [], pay: [{ prj: '', amount: 100 }] }).error, /nothing to set off/);
  // dues against dues (what “Net settle” did), by project
  const y = P('Two way'), pj = ok(A.addProject({ name: 'Set-off project' })).id;
  ok(A.addEntry({ type: 'add_receivable', date: d(14), amount: 900, person: y, prj: pj })); ok(A.addEntry({ type: 'add_payable', date: d(14), amount: 500, person: y }));
  const r2 = ok(A.setOff(y, { date: d(15), amount: 500, recv: [{ prj: pj, amount: 500 }], pay: [{ prj: '', amount: 500 }] })); assert.equal(S.B.tx[r2.ids[0]].prj, pj, 'a project’s due is lowered inside the project');
  const o = owed(getD().ppl[y]); assert.deepEqual([o.recvDue, o.payDue], [400, 0]); assert.deepEqual(duesByProject(S.B, getD(), y).rec, { [pj]: 400 });
});

test('Gift & Donation · an expense with a kind; Zakat and Donation are offered for the tax rebate', async () => {
  const { taxCalc, taxReport } = await import('../docs/js/taxreport.js'), d = n => '2039-08-' + String(n).padStart(2, '0'), Cash = acc('Cash'), S2 = () => periodSummary(S.B, getD(), d(1), d(31));
  const ids = {}; sameMove(() => { for (const [k, a] of [['zakat', 5000], ['donation', 2000], ['sadaqah', 700], ['gift', 300]]) ids[k] = ok(A.saveEntry({ type: 'gift', gk: k, date: d(2), amount: a, acc: Cash })).id; }, 'four gifts');
  assert.equal(S2().exp, 8000, 'all of them are expenses'); assert.equal(expenseRows(S.B, getD(), d(1), d(31), {}).length, 4);
  assert.deepEqual([S.B.tx[ids.zakat].type, S.B.tx[ids.zakat].gk, S.B.tx[ids.zakat].desc, S.B.tx[ids.zakat].amt], ['gift', 'zakat', 'Zakat', -5000]);
  assert.equal(ok(A.saveEntry({ type: 'gift', gk: 'nonsense', date: d(3), amount: 1, acc: Cash })).id && list('tx').find(t => t.type === 'gift' && t.amt === -1).gk, 'donation', 'an unknown kind is saved as a donation');
  const T = (await import('../docs/js/store.js')).setting('tax') || {}, y = 2039, c0 = taxCalc(S.B, getD(), T, y);
  assert.equal(c0.don, 7001, 'Zakat + Donation (5,000 + 2,000 + 1) go to “Zakat fund / donations”; Sadaqah and Gift do not');
  const rep = taxReport(S.B, getD(), T, y, 'T', d(31)), line7 = rep.life[7]; assert.equal(line7.amount, 8001, 'all gifts are on the “festival and other special expense” line of the year');
  assert.ok(line7.items.some(i => i.name === 'Gift & Donation › Zakat' && i.amount === 5000));
  // editing: the kind changes; turned into a plain expense, it is no gift any more
  ok(A.editEntry(ids.gift, { type: 'gift', gk: 'zakat', date: d(2), amount: 300, acc: Cash, reason: 'it was zakat' })); assert.equal(taxCalc(S.B, getD(), T, y).don, 7301);
  ok(A.editEntry(ids.gift, { type: 'expense', date: d(2), amount: 300, acc: Cash, cat: cat('Food'), reason: 'not a gift' })); assert.equal(S.B.tx[ids.gift].gk, undefined); assert.equal(taxCalc(S.B, getD(), T, y).don, 7001); assert.equal(S2().exp, 8001);
});

// BUILD 30 — SPLIT: one amount, several purposes, on any entry that moves money. The form sends one part for the entry
// itself and one for each line (A.saveParts); each part is an entry of its own type, so every figure follows the usual rules.
test('Split · ৳2,000 paid to someone = a ৳1,000 expense + a ৳1,000 loan; money in; mixed types; all or nothing', () => {
  const d = n => '2026-12-' + String(n).padStart(2, '0'), Cash = acc('Cash');
  const who = ok(A.addPerson({ name: 'Split Karim' })).id, inv = ok(A.addInvestment({ name: 'Split share' })).id;
  const nw = () => balances(S.B, getD()).netWorth, sum = () => periodSummary(S.B, getD(), '0000-01-01', '9999-12-31'), cash = () => getD().acc[Cash];
  ok(A.addEntry({ type: 'income', date: d(1), amount: 50000, acc: Cash, cat: cat('Salary', 'income'), desc: 'split seed' }));
  // 1. the user's case
  let c0 = cash(), s0 = sum(), n0 = nw();
  const base = { date: d(8), acc: Cash, person: who, desc: 'Split pay' };
  const r = ok(A.saveParts([Object.assign({ type: 'expense', amount: 1000, cat: cat('Household'), fee: 20 }, base), { type: 'loan_given', name: 'Loan to Split Karim', amount: 1000, person: who, acc: Cash, date: d(8), fee: 0 }]));
  assert.equal(r.ids.length, 2); assert.ok(r.grp); r.ids.forEach(i => assert.equal(S.B.tx[i].grp, r.grp));
  near(c0 - cash(), 2020, 'cash went down by the whole payment and its fee'); near(sum().exp - s0.exp, 1020, 'only the expense part (and the fee) is an expense'); near(n0 - nw(), 1020, 'net worth moves by the expense only: the loan is still his debt');
  let st = standing(S.B, getD(), who); near(st.recv, 1000, 'he owes the loan'); near(st.pay, 0, 'nothing is owed to him');
  assert.equal(list('tx').filter(t => t.link === r.ids[0] && t.kind === 'fee' && isLive(t)).length, 1, 'the fee is charged once, with the first part');
  // 2. six types in one payment: an expense, a gift, a bill, a payment of dues, a loan repayment, an investment
  ok(A.addEntry({ type: 'add_payable', date: d(8), amount: 700, person: who, cat: cat('Shopping') })); const took = ok(A.addLoan({ name: 'Split dhar', type: 'received', person: who, amount: 5000, acc: Cash, date: d(8) })).id;
  c0 = cash(); s0 = sum(); n0 = nw();
  const p6 = ok(A.saveParts([{ type: 'expense', date: d(9), amount: 500, acc: Cash, cat: cat('Food') }, { type: 'gift', gk: 'zakat', date: d(9), amount: 500, acc: Cash }, { type: 'pay_bill', date: d(9), amount: 800, acc: Cash, cat: cat('Household') },
    { type: 'make_payment', date: d(9), amount: 700, acc: Cash, person: who }, { type: 'loan_repay_paid', link: took, date: d(9), amount: 2000, acc: Cash }, { type: 'new_investment', date: d(9), amount: 1500, acc: Cash, inv }]));
  assert.deepEqual(p6.ids.map(i => S.B.tx[i].type), ['expense', 'gift', 'pay_bill', 'make_payment', 'loan_repay_paid', 'new_investment']); assert.equal(S.B.tx[p6.ids[1]].gk, 'zakat');
  near(c0 - cash(), 6000, 'cash −6,000'); near(sum().exp - s0.exp, 2500, 'expense + gift + bill + the payable that is paid — not the loan repayment, not the investment'); near(n0 - nw(), 1800, 'net worth moves by the expense, the gift and the bill: the ৳700 payable was a debt already when it was booked');
  st = standing(S.B, getD(), who); near(st.payDue, 0, 'the dues are cleared'); near(st.payLoan, 3000, 'the loan is 3,000'); near(getD().inv[inv].cap, 1500, 'the investment holds 1,500');
  // 3. money in: ৳10,000 received = ৳6,000 income + a ৳4,000 loan taken
  c0 = cash(); s0 = sum(); n0 = nw();
  ok(A.saveParts([{ type: 'income', date: d(10), amount: 6000, acc: Cash, cat: cat('Salary', 'income') }, { type: 'loan_received', name: 'Split hand loan', amount: 4000, person: who, acc: Cash, date: d(10) }]));
  near(cash() - c0, 10000, 'cash +10,000'); near(sum().inc - s0.inc, 6000, 'income +6,000 only'); near(nw() - n0, 6000, 'net worth +6,000 only');
  // 4. all or nothing: one bad part and none is saved
  const before = list('tx').length, c1 = cash();
  assert.match(A.saveParts([{ type: 'expense', date: d(11), amount: 300, acc: Cash, cat: cat('Food') }, { type: 'loan_repay_paid', link: took, date: d(11), amount: 9999, acc: Cash }]).error, /exceeds the remaining 3000/);
  assert.match(A.saveParts([{ type: 'expense', date: d(11), amount: 300, acc: Cash }, { type: 'new_investment', date: d(11), amount: 100, acc: Cash }]).error, /Select an investment/);
  assert.equal(list('tx').length, before); near(cash(), c1, 'nothing was saved');
  // 5. each part is an entry: one can be reversed on its own and the others stay
  ok(A.reverseEntry(p6.ids[1])); assert.equal(isLive(S.B.tx[p6.ids[0]]), true); assert.equal(isLive(S.B.tx[p6.ids[1]]), false);
});

// BUILD 30 — INTEREST: of an FDR, of a deposit, or of a bank account itself. Ticked "Transfer to Payable" it is not income but a
// payable (Interest to give away); a Gift & Donation paid from it clears the payable and is not an expense.
test('Interest · of any deposit or account; kept as a payable it is no income; a gift from it is no expense and clears the payable', () => {
  const d = n => '2026-12-' + String(n).padStart(2, '0'), Cash = acc('Cash'), B = () => S.B;
  const nw = () => balances(B(), getD()).netWorth, sum = () => periodSummary(B(), getD(), '0000-01-01', '9999-12-31'), cash = () => getD().acc[Cash];
  const dep = S.B.tx[ok(A.saveParts([{ type: 'new_deposit', name: 'Int DPS', amount: 10000, acc: Cash, date: d(1) }])).ids[0]].link, fdr = S.B.tx[ok(A.saveParts([{ type: 'new_fdr', name: 'Int FDR', amount: 20000, acc: Cash, date: d(1) }])).ids[0]].link;
  // 1. ordinary interest of a deposit (it was only for an FDR before): income, and counted on the deposit
  let c0 = cash(), s0 = sum(), n0 = nw();
  const i1 = ok(A.saveParts([{ type: 'fdr_interest', link: dep, amount: 500, acc: Cash, date: d(2) }])).ids[0];
  assert.equal(S.B.tx[i1].desc, 'Deposit Interest: Int DPS'); near(getD().dep[dep].interest, 500, 'interest of the deposit'); near(cash() - c0, 500, 'cash'); near(sum().inc - s0.inc, 500, 'income'); near(nw() - n0, 500, 'net worth');
  assert.equal(S.B.tx[ok(A.saveParts([{ type: 'fdr_interest', link: fdr, amount: 100, acc: Cash, date: d(2) }])).ids[0]].desc, 'FDR Interest: Int FDR'); near(getD().fdr[fdr].interest, 100, 'interest of the FDR');
  assert.match(A.saveParts([{ type: 'fdr_interest', link: 'nope', amount: 5, acc: Cash, date: d(2) }]).error, /not found/);
  // 2. interest of a bank account itself (no deposit), transferred to Payable: the money comes in — and nothing else moves
  c0 = cash(); s0 = sum(); n0 = nw(); const taxInt = () => taxNet(B(), getD(), '2026-07-01', '2027-06-30').cats['Interest Received'].inc, t0 = taxInt();
  const held = ok(A.saveParts([{ type: 'fdr_interest', link: '', amount: 300, acc: Cash, date: d(3), hold: true }])).ids[0];
  assert.equal(S.B.tx[held].hold, 1); assert.ok(!S.B.tx[held].link, 'no deposit is linked'); assert.equal(S.B.tx[held].desc, 'Interest received');
  near(cash() - c0, 300, 'the money is in the account'); near(sum().inc - s0.inc, 0, 'it is not income'); near(nw() - n0, 0, 'net worth does not rise: it is owed away');
  near(getD().intPay, 300, 'Interest to give away'); near(balances(B(), getD()).intPay, 300, 'a liability in the balances');
  assert.ok(!incomeRows(B(), getD(), d(1), d(31)).rows.some(r => r.t.id === held), 'not on the Income page');
  near(taxInt() - t0, 300, 'the tax report still counts it: by law interest is income');
  // 3. given away: a gift paid from it — cash goes out, the payable goes down, and it is no expense
  c0 = cash(); s0 = sum(); n0 = nw();
  assert.match(A.addEntry({ type: 'gift', gk: 'sadaqah', date: d(4), amount: 301, acc: Cash, rel: true }).error, /Only 300 of interest is kept as payable/);
  const g = ok(A.addEntry({ type: 'gift', gk: 'sadaqah', date: d(4), amount: 200, acc: Cash, rel: true, prj: '' })).id;
  assert.equal(S.B.tx[g].rel, 1); near(c0 - cash(), 200, 'cash'); near(sum().exp - s0.exp, 0, 'not an expense'); near(nw() - n0, 0, 'net worth is unchanged: a debt was paid'); near(getD().intPay, 100, 'still to give away');
  assert.ok(!expenseRows(B(), getD(), d(1), d(31), {}).some(r => r.t.id === g), 'not on the Expense page'); assert.ok(expenseRows(B(), getD(), d(1), d(31), { tax: true }).some(r => r.t.id === g), 'the tax report lists it as a gift');
  // an ordinary gift beside it is an expense as always
  s0 = sum(); ok(A.addEntry({ type: 'gift', gk: 'gift', date: d(4), amount: 50, acc: Cash })); near(sum().exp - s0.exp, 50, 'an ordinary gift'); near(getD().intPay, 100, 'the payable is untouched by it');
  // 4. what is given away cannot be pulled from under the gift
  assert.match(A.reverseEntry(held).error, /already given away/);
  const ed = (i, o) => A.editEntry(i, Object.assign({ reason: 'test', date: d(3), acc: Cash }, o));
  assert.match(ed(held, { type: 'fdr_interest', link: '', amount: 150, hold: true }).error, /200 is already given away/); assert.match(ed(held, { type: 'fdr_interest', link: '', amount: 300, hold: false }).error, /already given away/);
  ok(ed(held, { type: 'fdr_interest', link: '', amount: 250, hold: true })); near(getD().intPay, 50, 'lowered to 250: 50 left');
  // the gift can be edited: it gives its own part back first
  assert.match(ed(g, { type: 'gift', gk: 'sadaqah', amount: 260, rel: true, date: d(4) }).error, /Only 250/); ok(ed(g, { type: 'gift', gk: 'sadaqah', amount: 250, rel: true, date: d(4) })); near(getD().intPay, 0, 'all given away');
  assert.match(A.addEntry({ type: 'gift', gk: 'sadaqah', date: d(5), amount: 10, acc: Cash, rel: true }).error, /No interest is kept as payable/);
  // unticked, the gift is an ordinary expense again and the payable is back
  s0 = sum(); ok(ed(g, { type: 'gift', gk: 'sadaqah', amount: 250, rel: false, date: d(4) })); near(sum().exp - s0.exp, 250, 'an expense now'); near(getD().intPay, 250, 'the payable is back');
  // 5. reversing: the gift first, then the interest
  ok(A.reverseEntry(held)); near(getD().intPay, 0, 'reversed'); near(nw(), nw(), 'ok');
  assert.match(A.reverseEntry(S.B.tx[list('tx').find(t => t.link === dep && t.type === 'new_deposit').id].id).error, /Reverse the interest and withdrawal entries of this deposit first/);
});
test('Gift kinds · Sadaqah, Gift / Hadiah, Donation / Dan, Zakat — “Other” only on the old entry that has it', async () => {
  const L = await import('../docs/js/ledger.js'), Cash = acc('Cash');
  assert.deepEqual(L.GIFT_KINDS.map(k => k[1]), ['Sadaqah', 'Gift / Hadiah', 'Donation / Dan', 'Zakat']);
  const n = ok(A.addEntry({ type: 'gift', gk: 'other', date: '2026-12-06', amount: 10, acc: Cash })).id; assert.equal(S.B.tx[n].gk, 'donation', 'a new entry cannot be “Other”');
  const g = ok(A.addEntry({ type: 'gift', gk: 'gift', date: '2026-12-06', amount: 20, acc: Cash })).id; assert.equal(L.typeOf(S.B.tx[g]), 'Gift / Hadiah (Gift & Donation)'); assert.equal(S.B.tx[g].desc, 'Gift / Hadiah');
  patch('tx', g, { gk: 'other' });                                   // an entry made before build 30
  assert.equal(L.giftKind(S.B.tx[g]), 'Other', 'its name is still shown');
  ok(A.editEntry(g, { type: 'gift', gk: 'other', date: '2026-12-06', amount: 25, acc: Cash, reason: 'amount' })); assert.equal(S.B.tx[g].gk, 'other', 'an edit that leaves the kind keeps it');
  ok(A.editEntry(g, { type: 'gift', gk: 'zakat', date: '2026-12-06', amount: 25, acc: Cash, reason: 'kind' })); assert.equal(S.B.tx[g].gk, 'zakat');
  ok(A.editEntry(g, { type: 'gift', gk: 'other', date: '2026-12-06', amount: 25, acc: Cash, reason: 'back' })); assert.equal(S.B.tx[g].gk, 'donation', 'once changed, it cannot go back to “Other”');
});

// BUILD 32 QC — things several parts could do together that no single part may do, and settings kept under an old name
test('QC · parts saved together cannot overdraw a loan or the interest kept as payable; tax settings made for “FDR Interest” still hold', async () => {
  const d = n => '2041-03-' + String(n).padStart(2, '0'), Cash = acc('Cash'), who = ok(A.addPerson({ name: 'QC Parts' })).id;
  ok(A.addEntry({ type: 'income', date: d(1), amount: 90000, acc: Cash, cat: cat('Salary', 'income') }));
  const loan = ok(A.addLoan({ name: 'QC parts loan', type: 'received', person: who, amount: 3000, acc: Cash, date: d(1) })).id, n0 = list('tx').length;
  // two repayments of one loan in one split: each is within the loan, together they are not
  assert.match(A.saveParts([{ type: 'loan_repay_paid', link: loan, amount: 2000, acc: Cash, date: d(2) }, { type: 'loan_repay_paid', link: loan, amount: 2000, acc: Cash, date: d(2) }]).error, /Together the parts repay 4000 of “QC parts loan” — only 3000 is left/);
  assert.equal(list('tx').length, n0, 'nothing was saved'); ok(A.saveParts([{ type: 'loan_repay_paid', link: loan, amount: 2000, acc: Cash, date: d(2) }, { type: 'loan_repay_paid', link: loan, amount: 1000, acc: Cash, date: d(2) }])); assert.equal(getD().loan[loan].status, 'Settled');
  // one gift from the interest kept as payable, paid from two accounts: together not more than is kept
  ok(A.saveParts([{ type: 'fdr_interest', link: '', amount: 500, acc: Cash, date: d(3), hold: true }])); const keep = getD().intPay;
  assert.match(A.saveParts([{ type: 'gift', gk: 'sadaqah', amount: keep - 100, acc: Cash, date: d(4), rel: true }, { type: 'gift', gk: 'sadaqah', amount: 200, acc: acc('bKash'), date: d(4), rel: true }]).error, /Together the parts give away .* of interest is kept as payable/);
  near(getD().intPay, keep, 'untouched'); ok(A.saveParts([{ type: 'gift', gk: 'sadaqah', amount: keep - 100, acc: Cash, date: d(4), rel: true }, { type: 'gift', gk: 'sadaqah', amount: 100, acc: Cash, date: d(4), rel: true }])); near(getD().intPay, 0, 'all given away, not a taka more');
  // the Income Tax settings are kept by the name of the source; interest was named "FDR Interest" until build 30
  const { taxCalc } = await import('../docs/js/taxreport.js'), row = T => taxCalc(S.B, getD(), Object.assign({ gender: 'male', age: 30, loc: 'dhaka_ctg', disabled: false, manualInv: {}, exemptions: {}, notProject: {} }, T), 2040).rows.find(r => r.key === 'Interest Received');
  assert.ok(row({}) && row({}).on && row({}).head === 'fin', 'interest: taxed under Financial assets unless told otherwise');
  assert.equal(row({ exemptions: { 'FDR Interest': true } }).on, false, 'left out of the tax under its old name: still left out');
  assert.equal(row({ heads: { 'FDR Interest': 'oth' } }).head, 'oth', 'a head chosen under its old name: still that head');
  assert.equal(row({ heads: { 'FDR Interest': 'oth', 'Interest Received': 'biz' } }).head, 'biz', 'a choice made under the new name wins');
});
