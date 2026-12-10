// Sync between devices, backups, the Excel import, tax, $ valuation examples, and the small calculations.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openStore, S, getD, list, get, snapshot, restore, mergeData, merge, COLLS, isSnapshot } from '../docs/js/store.js';
import * as A from '../docs/js/actions.js';
import { setToday, parseAmount, money } from '../docs/js/util.js';
import { derive, balances } from '../docs/js/ledger.js';
import { readXlsx, convertV3 } from '../docs/js/importer.js';
import { calcTax, curFYStart } from '../docs/js/tax.js';
import { installment, schedule, firstBill, emiState } from '../docs/js/cards.js';

setToday('2026-12-07'); await openStore(); A.createBook('Test');
const acc = n => list('acc').find(a => a.name === n).id, cat = (n, t = 'expense') => list('cat').find(c => c.name === n && c.type === t).id;
const ok = r => { assert.ok(r && r.ok, r && r.error); return r; };
const clone = o => JSON.parse(JSON.stringify(o));
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('$ income is valued at the ৳ actually received (the two examples from the v3 guide)', () => {
  const a = ok(A.addEntry({ type: 'income', date: '2026-08-01', amount: 500, cur: 'USD', rate: 122, acc: acc('Payoneer'), cat: cat('Freelance', 'income') })).id;
  assert.equal(getD().bdt(S.B.tx[a]), 60000, 'still in the wallet: standard rate 120');
  ok(A.addTransfer({ date: '2026-08-03', from: acc('Payoneer'), to: acc('Cash'), amount: 200, rate: 118 }));
  assert.equal(getD().bdt(S.B.tx[a]), 200 * 118 + 300 * 120, '$200 withdrawn @118 = 23,600 · $300 still in Payoneer @120 = 36,000');
  ok(A.addTransfer({ date: '2026-08-04', from: acc('Payoneer'), to: acc('Cash'), amount: 300, rate: 118 }));
  assert.equal(getD().bdt(S.B.tx[a]), 59000, '$500 @122 → withdrawn @118 = ৳59,000');
  assert.equal(getD().acc[acc('Cash')], 59000); assert.equal(getD().acc[acc('Payoneer')], 0);
  ok(A.saveCurrencies([{ code: 'USD', symbol: '$', name: 'US Dollar', rate: 125 }]));
  assert.equal(getD().bdt(S.B.tx[a]), 59000, 'a new standard rate does not change money already withdrawn');
});

test('two devices: entries made on both arrive on both, and the balances agree', async () => {
  const start = clone(S.B);                                   // both phones start from the same book
  const phone = clone(start), cash = acc('Cash');
  ok(A.addEntry({ type: 'expense', date: '2026-12-01', amount: 700, acc: cash, cat: cat('Food'), desc: 'on the laptop' }));
  await sleep(3);
  const u = Date.now() + 5;                                   // meanwhile, on the phone (offline): an income and an edit of the name of an account
  phone.tx.PH1 = { id: 'PH1', u, date: '2026-12-02', type: 'income', desc: 'on the phone', acc: cash, amt: 1500, cat: cat('Salary', 'income'), st: '' };
  phone.acc[cash] = Object.assign({}, phone.acc[cash], { name: 'Cash in hand', u });
  const laptop = clone(S.B);
  const r1 = mergeData(phone, laptop);                        // the phone syncs: takes the laptop's entry, knows it has news to upload
  assert.equal(r1.pulled > 0, true); assert.equal(r1.push, true);
  const r2 = merge(clone(phone));                             // the laptop syncs with what the phone uploaded
  assert.equal(r2.pulled, 2); assert.equal(r2.push, false, 'nothing left to upload');
  assert.deepEqual(clone(S.B), phone, 'both devices hold exactly the same book');
  assert.equal(get('acc', cash).name, 'Cash in hand');
  assert.equal(getD().acc[cash], derive(phone).acc[cash]);
  assert.equal(getD().acc[cash], 59000 - 700 + 1500);
  assert.deepEqual(mergeData(clone(phone), clone(S.B)), { pulled: 0, push: false }, 'a second sync changes nothing');
});
test('the same record changed on two devices: the later change wins on both; a deletion travels too', async () => {
  const other = clone(S.B), food = cat('Food'), t1 = list('tx').find(t => t.desc === 'on the laptop');
  await sleep(2); ok(A.editEntry(t1.id, { type: 'expense', date: '2026-12-01', amount: 900, acc: acc('Cash in hand'), cat: food, reason: 'fix' }));
  other.tx[t1.id] = Object.assign({}, other.tx[t1.id], { amt: -650, u: Date.now() - 100000 });   // an older change on the other device
  const milk = ok(A.shopAdd('Milk', '')).item.id; other.shop[milk] = clone(S.B.shop[milk]);
  await sleep(2); ok(A.shopDelete(milk));
  mergeData(other, clone(S.B)); merge(clone(other));
  assert.equal(S.B.tx[t1.id].amt, -900); assert.equal(other.tx[t1.id].amt, -900);
  assert.equal(get('shop', milk), null); assert.equal(other.shop[milk].d, 1, 'the deletion reached the other device');
});
test('a fee is one fixed record: editing an entry on two devices can never double it', () => {
  const id = ok(A.addEntry({ type: 'expense', date: '2026-12-03', amount: 100, acc: acc('bKash'), cat: cat('Food'), fee: 5 })).id;
  ok(A.editEntry(id, { type: 'expense', date: '2026-12-03', amount: 100, acc: acc('bKash'), cat: cat('Food'), fee: 7, reason: 'fee' }));
  const fees = list('tx').filter(t => t.link === id && t.kind === 'fee'); assert.equal(fees.length, 1); assert.equal(fees[0].amt, -7); assert.equal(fees[0].id, 'F' + id);
  ok(A.editEntry(id, { type: 'expense', date: '2026-12-03', amount: 100, acc: acc('bKash'), cat: cat('Food'), fee: 0, reason: 'no fee' }));
  assert.equal(getD().acc[acc('bKash')], -100);
});
test('backup and restore: the book returns to the backup, users are kept, newer entries are removed everywhere', async () => {
  ok(A.saveUser({ name: 'Owner', role: 'Admin', owner: 1, pin: { s: 'x', h: 'y' } }));
  const snap = clone(snapshot()), before = balances(S.B, getD()).netWorth, n = list('tx').length; assert.ok(isSnapshot(snap));
  await sleep(2); ok(A.addEntry({ type: 'expense', date: '2026-12-05', amount: 5000, acc: acc('Cash in hand'), cat: cat('Food'), desc: 'after the backup' }));
  ok(A.saveUser({ name: 'Staff', role: 'Accountant', pin: { s: 'a', h: 'b' } }));
  const other = clone(S.B);
  await sleep(2); restore(snap);
  assert.equal(list('tx').length, n); assert.equal(balances(S.B, getD()).netWorth, before);
  assert.equal(list('usr').length, 2, 'users and PINs are not rolled back');
  mergeData(other, clone(S.B)); assert.equal(derive(other).acc[acc('Cash in hand')], getD().acc[acc('Cash in hand')], 'the other device follows the restore');
});
test('Accountant cannot edit, reverse or delete; Admin can', () => {
  const id = ok(A.addEntry({ type: 'expense', date: '2026-12-06', amount: 50, acc: acc('Cash in hand'), cat: cat('Food') })).id;
  A.setUser({ id: 'u2', name: 'Staff', role: 'Accountant' });
  assert.match(A.reverseEntry(id).error, /Admin/); assert.match(A.editEntry(id, { reason: 'x' }).error, /Admin/); assert.match(A.deleteMaster('acc', acc('Nagad')).error, /Admin/); assert.match(A.saveCurrencies([]).error, /Admin/);
  ok(A.addEntry({ type: 'expense', date: '2026-12-06', amount: 10, acc: acc('Cash in hand'), cat: cat('Food') }));
  A.setUser({ id: 'u1', name: 'Owner', role: 'Admin' }); ok(A.reverseEntry(id)); ok(A.deleteMaster('acc', acc('Nagad')));
  assert.match(A.deleteMaster('acc', acc('Cash in hand')).error, /used by/);
});
test('the form refuses what the old form refused', () => {
  const e = o => A.addEntry(Object.assign({ date: '2026-12-06' }, o)).error;
  assert.match(e({ type: 'expense', amount: 0, acc: acc('Cash in hand') }), /Enter amount/); assert.match(e({ type: 'expense', amount: 10 }), /Select an account/);
  assert.match(e({ type: 'make_payment', amount: 10, acc: acc('Cash in hand') }), /Select a person/); assert.match(e({ type: 'credit_purchase', amount: 10 }), /mandatory/);
  assert.match(e({ type: 'expense', amount: 10, acc: acc('Payoneer') }), /holds USD/); assert.match(e({ type: 'expense', amount: 10, cur: 'USD', acc: acc('Payoneer') }), /rate/);
  assert.match(A.addTransfer({ date: '2026-12-06', from: acc('Cash in hand'), to: acc('Cash in hand'), amount: 5 }).error, /Same account/);
  assert.match(A.addTransfer({ date: '2026-12-06', from: acc('Cash in hand'), to: acc('Wise'), amount: 5 }).error, /exchange rate/);
});

test('the Excel file of an old book imports to the same balances (dates stored as Google stores them)', async () => {
  const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/v3-book.json', import.meta.url)));
  const buf = fs.readFileSync(new URL('./fixtures/v3-book.xlsx', import.meta.url));
  const sheets = await readXlsx(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  assert.equal(sheets.Transactions.length, fx.sheets.Transactions.length);
  const a = convertV3(sheets), b = convertV3(fx.sheets);
  assert.deepEqual(a.report.diffs, []); assert.equal(a.report.entries, b.report.entries);
  const Da = derive(a.data), Db = derive(b.data); assert.deepEqual(Da.acc, Db.acc); assert.deepEqual(Da.ppl, Db.ppl);
  const d1 = Object.values(a.data.tx).map(t => t.date).sort(), d2 = Object.values(b.data.tx).map(t => t.date).sort(); assert.deepEqual(d1, d2, 'every date survives');
  assert.throws(() => convertV3({ Sheet1: [] }), /not a Daily Hishab book/);
});
test('an old sheet whose stored balance disagreed with its entries: reported, and matched on request', () => {
  const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/v3-book.json', import.meta.url)));
  fx.sheets.Accounts.find(a => a.Name === 'Cash').Balance += 250;
  const plain = convertV3(fx.sheets); assert.equal(plain.report.diffs.length, 1); assert.equal(plain.report.diffs[0].name, 'Cash');
  const fixed = convertV3(fx.sheets, { matchBalances: true }), id = Object.values(fixed.data.acc).find(a => a.name === 'Cash').id;
  assert.equal(derive(fixed.data).acc[id], plain.report.diffs[0].was);
});

test('income tax: slabs, threshold, rebate cap and minimum tax', () => {
  let r = calcTax(800000, 2025, { gender: 'male', age: 35, loc: 'dhaka_ctg' }, 0);
  assert.equal(r.threshold, 375000); assert.equal(r.grossTax, 300000 * 0.10 + 125000 * 0.15); assert.equal(r.payable, 48750);
  r = calcTax(800000, 2025, { gender: 'female', age: 35 }, 200000); assert.equal(r.threshold, 425000); assert.equal(r.rebate, Math.min(800000 * 0.03, 200000 * 0.15)); assert.equal(r.grossTax, 300000 * 0.10 + 75000 * 0.15); assert.equal(r.payable, 41250 - 24000);
  r = calcTax(380000, 2025, { gender: 'male', age: 30 }, 0); assert.equal(r.payable, 5000, 'minimum tax'); assert.equal(calcTax(300000, 2025, { gender: 'male', age: 30 }, 0).payable, 0);
  r = calcTax(500000, 2023, { gender: 'male', age: 30, loc: 'other' }, 0); assert.equal(r.threshold, 350000); assert.equal(r.grossTax, 100000 * 0.05 + 50000 * 0.10);
  assert.equal(curFYStart(new Date(2026, 11, 7)), 2026); assert.equal(curFYStart(new Date(2026, 5, 30)), 2025);
});
test('EMI maths: independent formula, exact principal, bill dates', () => {
  const P = 120000, r = 15 / 1200, f = Math.pow(1 + r, 12), ref = Math.round(P * r * f / (f - 1) * 100) / 100;
  assert.equal(installment(P, 12, 15), ref);
  const s = schedule({ principal: P, months: 12, rate: 15, first: '2026-12-20', day: 20 });
  assert.ok(Math.abs(s.reduce((t, x) => t + x.principal, 0) - P) < 0.005); assert.equal(s[0].interest, 1500); assert.equal(s[11].date, '2027-11-20');
  assert.deepEqual(schedule({ principal: 1000, months: 3, rate: 0, first: '2026-01-31', day: 31 }).map(x => x.amount + '@' + x.date), ['333.33@2026-01-31', '333.33@2026-02-28', '333.34@2026-03-31']);
  assert.equal(firstBill('2026-11-10', 20).date, '2026-11-20'); assert.equal(firstBill('2026-11-25', 20).date, '2026-12-20'); assert.equal(firstBill('2026-01-31', '').date, '2026-02-28');
  assert.equal(emiState({ principal: 12000, months: 12, rate: 0, first: '2026-12-20', day: 20, st: 'Active' }, '2027-02-20').billed, 3);
});
test('small things: splitting a discount to the poisha, Bengali digits, ৳ format', () => {
  const parts = A.allocate([1500, 850.5, 333.33], 268.38); assert.equal(Math.round(parts.reduce((a, b) => a + b, 0) * 100), 26838);
  assert.deepEqual(A.allocate([100, 100, 100], 100), [33.34, 33.33, 33.33]);
  assert.equal(parseAmount('১,২৫০.৫০'), 1250.5); assert.equal(parseAmount('৳ 1,200'), 1200);
  assert.equal(money(120000), '৳1,20,000'); assert.equal(money(-1234.5), '−৳1,234.5');
  assert.equal(COLLS.length, 14);
});
test('NEW · the main currency: Bangladeshi Taka by default, another by choice — the sign changes, no amount does', async () => {
  const { MAIN, setMain } = await import('../docs/js/util.js'), { setting } = await import('../docs/js/store.js'), { symOf, balances: bal } = await import('../docs/js/ledger.js');
  assert.equal(MAIN.code, 'BDT'); assert.equal(MAIN.name, 'Bangladeshi Taka'); assert.equal(setting('mainCur'), undefined);
  const before = JSON.stringify(bal(S.B, getD()));
  assert.match(A.saveMainCurrency({ code: 'USD', symbol: '$', name: 'US Dollar' }).error, /other currencies/);      // USD is one of the book's other currencies
  assert.match(A.saveMainCurrency({ code: 'pound' }).error, /3 letters/);
  assert.equal(A.saveMainCurrency({ code: 'gbp', symbol: '£', name: 'British Pound' }).ok, true); setMain(setting('mainCur'));
  assert.equal(money(120000), '£120,000'); assert.equal(money(-1234.5), '−£1,234.5'); assert.equal(symOf(S.B, 'BDT'), '£'); assert.equal(parseAmount('£1,200.50'), 1200.5);
  assert.equal(JSON.stringify(bal(S.B, getD())), before);                                                          // not one amount moved
  assert.match(A.saveCurrencies([{ code: 'GBP', symbol: '£', name: 'Pound', rate: 150 }]).error, /main currency/);
  A.saveMainCurrency({ code: 'AED', symbol: 'AED', name: 'UAE Dirham' }); setMain(setting('mainCur')); assert.equal(money(2500), 'AED 2,500'); assert.equal(parseAmount('AED 2,500'), 2500);
  A.saveMainCurrency({ code: 'INR', symbol: '₹', name: 'Indian Rupee' }); setMain(setting('mainCur')); assert.equal(money(120000), '₹1,20,000');
  setMain({ code: 'X<b', symbol: '<i>"' }); assert.equal(/[<>"]/.test(MAIN.sym + MAIN.code), false);                 // nothing that could end up as markup
  A.saveMainCurrency({ code: 'BDT', symbol: '৳', name: 'Bangladeshi Taka' }); setMain(setting('mainCur')); assert.equal(money(120000), '৳1,20,000'); assert.equal(MAIN.lakh, true);
});
