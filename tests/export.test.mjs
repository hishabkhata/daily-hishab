// The Excel export: the writer (xlsx.js) and the tabs of the book (export.js → dataSheets).
// The file that is written is read back with the app's own reader of .xlsx files (importer.js → readXlsx).
import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, S, getD, list } from '../docs/js/store.js';
import * as A from '../docs/js/actions.js';
import { setToday, setMain } from '../docs/js/util.js';
import { balances, owed } from '../docs/js/ledger.js';
import { workbook, zip, crc32, colName, serial, tabNames } from '../docs/js/xlsx.js';
import { dataSheets, amountOf } from '../docs/js/export.js';
import { readXlsx } from '../docs/js/importer.js';
import { weekOf, lastMonth, monthWords, backupKeep } from '../docs/js/sync.js';

const ok = r => { assert.ok(r && r.ok, r && r.error); return r; };
const id = (coll, name) => list(coll).find(x => x.name === name).id;
setToday('2026-12-14'); await openStore(); A.createBook('Export test');

test('the writer: check sum, column letters, dates, tab names', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')).toString(16), 'cbf43926');
  assert.deepEqual([0, 25, 26, 701, 702].map(colName), ['A', 'Z', 'AA', 'ZZ', 'AAA']);
  assert.deepEqual([serial('1900-03-01'), serial('2026-12-14'), serial('nonsense'), serial('')], [61, 46370, null, null]);
  assert.deepEqual(tabNames(['Profit & Loss', 'a/b', 'a b', '', 'x'.repeat(40), 'A B']), ['Profit & Loss', 'a b', 'a b (2)', 'Sheet4', 'x'.repeat(31), 'A B (3)']);
});
test('a zip it writes has the right layout', async () => {
  const z = await zip([{ name: 'a.txt', data: new TextEncoder().encode('hello '.repeat(50)) }, { name: 'b/c.xml', data: new TextEncoder().encode('<x/>') }]), v = new DataView(z.buffer);
  assert.equal(v.getUint32(0, true), 0x04034b50, 'starts with a file header'); assert.equal(v.getUint32(z.length - 22, true), 0x06054b50, 'ends with the directory record');
  assert.equal(v.getUint16(z.length - 22 + 10, true), 2, 'two files'); assert.equal(v.getUint32(v.getUint32(z.length - 22 + 16, true), true), 0x02014b50, 'the directory is where the end record says');
});
test('a workbook is read back cell for cell (text with < & " and Bengali, numbers, dates)', async () => {
  const u8 = await workbook([{ name: 'One', freeze: 1, filter: true, rows: [[{ v: 'Name', s: 'h' }, { v: 'Amount', s: 'h' }, { v: 'Day', s: 'h' }], ['A <b> & "c"', { v: 1234.56, s: 'm' }, { v: '2026-01-05', s: 'd' }], ['দান ৳', -5, { v: 'not a date', s: 'd' }], [null, { v: 0, s: 'n' }, '']] }, { name: 'Two/2', rows: [[{ v: 'K', s: 'h' }], ['x']] }]);
  const back = await readXlsx(u8.buffer);
  assert.deepEqual(Object.keys(back), ['One', 'Two 2']);
  assert.deepEqual(back.One, [{ Name: 'A <b> & "c"', Amount: 1234.56, Day: 46027 }, { Name: 'দান ৳', Amount: -5, Day: 'not a date' }, { Name: '', Amount: 0, Day: '' }]);
});
test('an amount as the app writes it becomes a number', () => {
  assert.deepEqual(['৳1,20,500', '−৳300', '≈ ৳1,200.5', '৳0', '+৳50', '৳−7', '$40', '40%', 'lost ৳5', '', '৳', '৳1,2x'].map(amountOf), [120500, -300, 1200.5, 0, 50, -7, null, null, null, null, null, null]);
  setMain({ code: 'AED', symbol: 'AED' }); assert.equal(amountOf('AED 1,200'), 1200); assert.equal(amountOf('−AED 5'), -5); setMain({ code: 'BDT', symbol: '৳' });
});
test('the tabs of the book hold the book', async () => {
  ok(A.addAccount({ name: 'City Bank', type: 'bank', balance: 50000 })); ok(A.addPerson({ name: 'Karim Store', type: 'Business' })); ok(A.addProject({ name: 'Interior' }));
  const cat = n => list('cat').find(c => c.name === n && c.type === 'expense' && !c.parent).id, Cash = id('acc', 'Cash');
  ok(A.addEntry({ type: 'opening_balance', date: '2026-01-01', amount: 10000, acc: Cash }));
  ok(A.addEntry({ type: 'expense', date: '2026-01-02', amount: 1200.5, acc: Cash, cat: cat('Food'), desc: 'Lunch' }));
  ok(A.addEntry({ type: 'credit_purchase', date: '2026-01-03', amount: 3000, acc: Cash, person: id('ppl', 'Karim Store'), paid: 1000, cat: cat('Shopping') }));
  ok(A.addEntry({ type: 'expense', date: '2026-02-01', amount: 500, acc: Cash, cat: cat('Food'), prj: id('prj', 'Interior') }));
  ok(A.addLoan({ name: 'Loan out', type: 'given', person: id('ppl', 'Karim Store'), amount: 2000, acc: Cash, date: '2026-01-04' }));
  ok(A.shopAdd('Rice', '5 kg'));
  const B = S.B, D = getD(), b = balances(B, D), d = dataSheets(B, D, { today: '2026-12-14', from: '2026-01-01', to: '2026-01-31', period: '1 Jan 2026 – 31 Jan 2026', by: 'Tester', book: 'Export test' });
  assert.deepEqual(d.sheets.map(s => s.name), ['Entries', 'Accounts', 'People', 'Loans', 'Deposits & FDR', 'Investments', 'Projects', 'Categories', 'Shopping'], 'no EMI tab when there is no plan');
  const back = await readXlsx((await workbook([{ name: 'Summary', rows: d.summary }].concat(d.sheets))).buffer);
  assert.equal(back.Entries.length, list('tx').length); assert.ok(back.Entries.every(e => typeof e.Date === 'number' && typeof e['Amount (BDT)'] === 'number'));
  const acc = Object.fromEntries(back.Accounts.map(a => [a.Account, a])); assert.equal(acc.Cash.Balance, D.acc[Cash]); assert.equal(acc['City Bank'].Balance, 50000); assert.equal(acc.Total['Balance in BDT'], b.liquid);
  const who = back.People.find(p => p.Name === 'Karim Store'), o = owed(D.ppl[id('ppl', 'Karim Store')]); assert.deepEqual([who['Owes me (BDT)'], who['I owe (BDT)'], who.Kind], [o.recv, o.pay, 'Business']);
  assert.deepEqual([back.Loans[0].Loan, back.Loans[0].Kind, back.Loans[0].Left], ['Loan out', 'Loan I gave', 2000]);
  assert.equal(back.Shopping[0].Item, 'Rice'); assert.equal(back.Shopping[0].Note, '5 kg'); assert.equal(back.Shopping[0].Status, 'To buy');
  const prj = d.sheets.find(s => s.name === 'Projects').rows[2].map(c => (c && typeof c === 'object' ? c.v : c));       // the period is January: the February cost is only in "all time"
  assert.deepEqual(prj.slice(3), [0, 0, 0, 0, 0, 500, 0, -500]);
  const net = d.summary.find(r => r[0] && r[0].v === 'Net worth'); assert.equal(net[1].v, b.netWorth);
});

test('backups: the week and the month a day belongs to, and how many of each kind are kept', () => {
  // weeks begin on Monday; the days around New Year belong to the week of their Thursday
  assert.deepEqual(['2026-12-14', '2026-12-13', '2027-01-01', '2026-01-01', '2024-12-30', '2025-12-29', '2021-01-03', '2020-12-31', '2026-06-15'].map(weekOf), ['2026-W51', '2026-W50', '2026-W53', '2026-W01', '2025-W01', '2026-W01', '2020-W53', '2020-W53', '2026-W25']);
  assert.deepEqual(lastMonth('2026-12-14'), { month: '2026-11', from: '2026-11-01', to: '2026-11-30' });
  assert.deepEqual(lastMonth('2026-01-05'), { month: '2025-12', from: '2025-12-01', to: '2025-12-31' }); assert.deepEqual(lastMonth('2024-03-01'), { month: '2024-02', from: '2024-02-01', to: '2024-02-29' });
  assert.equal(monthWords('2026-11'), 'November 2026');
  globalThis.DH_CONFIG = {}; assert.deepEqual(backupKeep(), { daily: 30, weekly: 10, monthly: 36, manual: 30, auto: 10 }, 'with nothing set: 30 days, 10 weeks, 36 months');
  globalThis.DH_CONFIG = { BACKUP: { DAILY_KEEP: 7, WEEKLY_KEEP: 4, MONTHLY_KEEP: 12, MANUAL_KEEP: 5 } }; assert.deepEqual(backupKeep(), { daily: 7, weekly: 4, monthly: 12, manual: 5, auto: 10 }, 'config.js decides');
  globalThis.DH_CONFIG = {};
});

// BUILD 33 — interest: of a deposit too, kept as a payable, given away
test('Excel: interest of a deposit is in its column; interest kept as payable and the gift from it are named; the payable is in the summary', () => {
  const Cash = id('acc', 'Cash'), day = '2026-12-10';
  const dep = S.B.tx[ok(A.saveParts([{ type: 'new_deposit', name: 'XL DPS', amount: 5000, acc: Cash, date: day }])).ids[0]].link;
  ok(A.saveParts([{ type: 'fdr_interest', link: dep, amount: 250, acc: Cash, date: day }]));
  ok(A.saveParts([{ type: 'fdr_interest', link: '', amount: 400, acc: Cash, date: day, hold: true, desc: 'XL held' }]));
  ok(A.addEntry({ type: 'gift', gk: 'sadaqah', amount: 150, acc: Cash, date: day, rel: true, desc: 'XL given' }));
  const out = dataSheets(S.B, getD(), { today: '2026-12-14', by: 'Test', period: 'All' }), tab = n => out.sheets.find(s => s.name === n).rows, val = c => (c && typeof c === 'object' ? c.v : c);
  const head = tab('Deposits & FDR')[0].map(val), row = tab('Deposits & FDR').find(r => val(r[0]) === 'XL DPS').map(val);
  assert.equal(row[head.indexOf('Interest received')], 250, 'a deposit\'s interest is in the column (it was filled for an FDR only)');
  const type = desc => val(tab('Entries').find(r => r.map(val).indexOf(desc) >= 0)[1]);
  assert.equal(type('XL held'), 'Interest Received — kept as payable'); assert.equal(type('XL given'), 'Sadaqah (Gift & Donation) — from interest payable');
  const sum = (out.summary || []).map(r => (r || []).map(val)), line = sum.find(r => r[0] === 'Interest to give away (kept as payable)');
  assert.ok(line && line[1] === -250, 'the summary lists what is still to give away, as a minus: ' + JSON.stringify(line));
});
