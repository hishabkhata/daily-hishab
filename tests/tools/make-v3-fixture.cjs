// Builds tests/fixtures/v3-book.json by running a rich scenario through the ORIGINAL v3.22 server code
// (in its own simulated Google platform) and dumping every sheet exactly as the old app stored it.
// Usage: node tests/tools/make-v3-fixture.cjs <path-to-v3 tests folder>
const path = require('path'), fs = require('fs');
const dir = path.resolve(process.argv[2]);
const { World, tick } = require(path.join(dir, 'world.js'));
const W = new World(); W.reg.REG_generateLicenses(1); const K = W.regIssued(), A = 'owner@gmail.com';
const goTo = ymd => { const [y, m, d] = ymd.split('-').map(Number); tick(Date.UTC(y, m - 1, d, 6, 0, 0) - W.app.Date.now()); };
goTo('2026-12-07');
[['activateLicense', K[0]], ['createDatabase', {}], ['initDatabase', '12345', 'Owner'], ['finishInstall']].forEach(s => { const r = W.as(A, g => g.DHApi(null, s[0], s.slice(1))); if (!r.success) throw new Error(s[0] + ': ' + r.error); });
const T = W.as(A, g => g.DHApi(null, 'pinUnlock', ['12345'])).token;
const must = (r, what) => { if (!r || r.success === false) throw new Error(what + ': ' + (r && r.error)); return r; };
const D = (a, ...x) => must(W.as(A, g => g.DHApi(T, a, x)), a), C = (a, ...x) => must(W.as(A, g => g.api(T, a, x)), a);
const sheet = n => W.as(A, g => g.toArr_(n)), txns = () => sheet('Transactions');
const last = pred => txns().filter(pred).pop();

C('addNewAccount', { Name: 'City Bank', Type: 'bank', Balance: 10000 });
C('addNewAccount', { Name: 'City Visa', Type: 'cc', Currency: 'BDT' });
C('addNewAccount', { Name: 'PayPal', Type: 'wallet', Currency: 'USD', Balance: 40 });
const cardId = sheet('Accounts').find(a => a.Name === 'City Visa').ID;
D('ccSaveSettings', cardId, { limit: 200000, statementDay: 20, dueDay: 5 });
['রহিম', 'করিম', "O'Brien", 'Karim Store', 'Amazon', 'Sumon'].forEach(n => C('addNewPerson', { Name: n }));
C('addNewProject', { Name: 'Website' }); C('addNewProject', { Name: 'Interior' });
C('addNewInvestment', { Name: 'Shop', Capital: 50000 });
C('addNewCategory', { Name: 'Tea', Type: 'expense', Parent: 'Food' });
const t = (o) => C('addTransaction', o).id;
C('addTransaction', { Type: 'opening_balance', Date: '2026-07-01', Amount: 100000, Account: 'Cash' });
const salary = t({ Type: 'income', Date: '2026-08-01', Amount: 50000, Account: 'City Bank', Category: 'Salary', SubCategory: 'Monthly', ServiceFee: 500, Description: 'August salary' });
const lunch = t({ Type: 'expense', Date: '2026-08-02', Amount: 1200, Account: 'bKash', Category: 'Food', SubCategory: 'Lunch', ServiceFee: 20, FeeCategory: 'MFS Charges' });
const usd1 = t({ Type: 'income', Date: '2026-08-05', Amount: 61000, Account: 'Payoneer', Category: 'Freelance', Project: 'Website', Notes: 'USD: $500 @ ৳122', ServiceFee: 244, FeeFx: 2, FeeCur: 'USD', FeeRate: 122 });
t({ Type: 'income', Date: '2026-08-06', Amount: 12200, Account: 'City Bank', Category: 'Freelance', Project: 'Website', Notes: 'USD: $100 @ ৳122 | client bonus' });
t({ Type: 'income', Date: '2026-09-10', Amount: 36300, Account: 'Payoneer', Category: 'Freelance', Notes: 'USD: $300 @ ৳121' });
t({ Type: 'credit_purchase', Date: '2026-08-07', Amount: 3000, Account: 'Cash', Person: 'রহিম', BakiPaid: 1000, Category: 'Shopping', Notes: 'shirt' });
t({ Type: 'credit_purchase', Date: '2026-08-08', Amount: 900, Person: 'Karim Store', BakiPaid: 0, Category: 'Food' });
t({ Type: 'add_receivable', Date: '2026-08-09', Amount: 5000, Person: 'করিম' });
t({ Type: 'receive_payment', Date: '2026-08-10', Amount: 2000, Account: 'Cash', Person: 'করিম' });
t({ Type: 'add_payable', Date: '2026-08-11', Amount: 800, Person: 'করিম' });
C('settleNet', 'করিম');
t({ Type: 'make_payment', Date: '2026-08-12', Amount: 500, Account: 'Cash', Person: 'রহিম', ServiceFee: 5 });
t({ Type: 'advance_payment', Date: '2026-08-13', Amount: 700, Account: 'Cash', Person: 'Sumon' });
t({ Type: 'pay_bill', Date: '2026-08-14', Amount: 1500, Account: 'bKash', Category: 'Utilities' });
t({ Type: 'profit_received', Date: '2026-08-15', Amount: 700, Account: 'Cash', Investment: 'Shop' });
t({ Type: 'new_investment', Date: '2026-08-16', Amount: 10000, Account: 'Cash', Investment: 'Shop' });
t({ Type: 'capital_withdrawal', Date: '2026-08-17', Amount: 3000, Account: 'Cash', Investment: 'Shop' });
const shopInv = sheet('Investments').find(v => v.Name === 'Shop'); C('updateMasterItem', 'Investments', shopInv.ID, { CurrentValue: 64000 });
t({ Type: 'adjustment', Date: '2026-08-18', Amount: -50, Account: 'Cash' });
C('addTransfer', { Date: '2026-08-20', FromAccount: 'Payoneer', ToAccount: 'Cash', Amount: 200, FxRate: 118, Fee: 2 });
C('addTransfer', { Date: '2026-08-21', FromAccount: 'Cash', ToAccount: 'Wise', Amount: 12000, FxRate: 120 });
C('addTransfer', { Date: '2026-08-22', FromAccount: 'Cash', ToAccount: 'bKash', Amount: 5000, Fee: 10, FeeCategory: 'MFS Charges' });
C('addTransfer', { Date: '2026-08-23', FromAccount: 'Payoneer', ToAccount: 'Wise', Amount: 50 });
C('addTransfer', { Date: '2026-09-15', FromAccount: 'Payoneer', ToAccount: 'City Bank', Amount: 400, FxRate: 119.5, Fee: 3 });
const dep = C('addDeposit', { Name: 'DPS1', Principal: 2000, Account: 'Cash', Opened: '2026-08-24', ServiceFee: 15 }).id;
C('addDeposit', { Name: 'DPS2', Principal: 3000, Account: 'City Bank', Opened: '2026-08-24' });
C('withdrawDeposit', dep, 2100, 'Cash', '2026-10-24', { ServiceFee: 10 });
const fdr = C('addFDR', { Name: 'FDR1', Principal: 10000, Account: 'City Bank', Opened: '2026-08-25' }).id;
C('recordFDRInterest', fdr, 300, 'City Bank', '2026-11-25', { ServiceFee: 30 });
const l1 = C('addLoan', { Name: 'L1', Type: 'given', Person: "O'Brien", Amount: 4000, Account: 'Cash', Date: '2026-08-26' }).id;
C('recordLoanRepayment', l1, 1500, 'Cash', '2026-09-26');
C('recordLoanRepayment', l1, 500, 'Cash', '2026-09-27');
C('reverseTransaction', last(x => x.Type === 'loan_repay_received').ID);
const l2 = C('addLoan', { Name: 'L2', Type: 'received', Person: 'করিম', Amount: 7000, Account: 'City Bank', Date: '2026-08-27', ServiceFee: 70 }).id;
C('recordLoanRepayment', l2, 2000, 'City Bank', '2026-09-28');
const l3 = C('addLoan', { Name: 'L3', Type: 'given', Person: 'Sumon', Amount: 1000, Account: 'Cash', Date: '2026-08-28' }).id;
C('recordLoanRepayment', l3, 1000, 'Cash', '2026-09-29');
// project "Interior": 1,10,000 − 46,000 = 64,000
t({ Type: 'income', Date: '2026-09-01', Amount: 110000, Account: 'City Bank', Category: 'Project Income', Project: 'Interior' });
t({ Type: 'make_payment', Date: '2026-09-02', Amount: 15000, Account: 'Cash', Person: 'Sumon', Project: 'Interior', Category: 'Project Expense', SubCategory: 'Team Payment' });
t({ Type: 'add_payable', Date: '2026-09-03', Amount: 10000, Person: 'Karim Store', Project: 'Interior' });
t({ Type: 'make_payment', Date: '2026-09-04', Amount: 10000, Account: 'City Bank', Person: 'Karim Store', Project: 'Interior' });
t({ Type: 'credit_purchase', Date: '2026-09-05', Amount: 8000, Account: 'Cash', Person: 'রহিম', BakiPaid: 3000, Category: 'Project Expense', Project: 'Interior' });
t({ Type: 'make_payment', Date: '2026-09-06', Amount: 5000, Account: 'Cash', Person: 'রহিম', Project: 'Interior' });
t({ Type: 'pay_bill', Date: '2026-09-07', Amount: 6000, Account: 'bKash', Category: 'Utilities', Project: 'Interior' });
t({ Type: 'expense', Date: '2026-09-08', Amount: 7000, Account: 'Cash', Category: 'Project Expense', Project: 'Interior', ServiceFee: 0 });
t({ Type: 'expense', Date: '2026-09-09', Amount: 2400, Account: 'bKash', Category: 'Household' });
// an untagged project-looking cost, an edit and a reversal
t({ Type: 'expense', Date: '2026-09-12', Amount: 4000, Account: 'Cash', Category: 'Project Expense', SubCategory: 'Team Payment', Person: 'Sumon' });
C('editTransaction', lunch, { Type: 'expense', Date: '2026-08-02', Amount: 1500, Account: 'bKash', Category: 'Food', SubCategory: 'Tea', ServiceFee: 25, FeeCategory: 'MFS Charges', EditReason: 'wrong amount', Notes: 'team lunch' });
const gone = t({ Type: 'income', Date: '2026-09-13', Amount: 9999, Account: 'Cash', Category: 'Other Income', ServiceFee: 99 });
C('reverseTransaction', gone);
t({ Type: 'expense', Date: '2026-09-14', Amount: 2420, Account: 'City Bank', Category: 'Shopping', Notes: 'USD: $20 @ ৳121', ServiceFee: 121, FeeFx: 1, FeeCur: 'USD', FeeRate: 121 });
t({ Type: 'expense', Date: '2026-09-16', Amount: 10, Account: 'Wise', Category: 'Shopping', Notes: 'USD: $10 @ ৳120' });
// credit card: purchase → EMI with interest, another purchase, a card payment
const tv = t({ Type: 'expense', Date: '2026-10-10', Amount: 30000, Account: 'City Visa', Category: 'Shopping', Description: 'TV' });
D('emiCreate', { txnIds: [tv], months: 6, rate: 12, fee: 300 });
t({ Type: 'expense', Date: '2026-12-01', Amount: 5000, Account: 'City Visa', Category: 'Food', Description: 'Dinner' });
t({ Type: 'expense', Date: '2026-11-05', Amount: 2000, Account: 'City Visa', Category: 'Transport', Description: 'Fuel' });
C('addTransfer', { Date: '2026-12-03', FromAccount: 'City Bank', ToAccount: 'City Visa', Amount: 8000, Description: 'Card bill — City Visa' });
// shopping list
const add = (nm, price, qty, cat, sub) => { const it = D('shopAdd', nm, '').item; D('shopUpdate', it.ID, Object.assign({ Checked: true, Category: cat || 'Food', ActualPrice: price, Quantity: qty || '' }, sub ? { SubCategory: sub } : {})); return it.ID; };
D('shopCheckout', { batchId: 'Bpart00000001', itemIds: [add('Rice', 1500, '5 kg'), add('Oil', 850.5, '2'), add('Tea', 333.33, '', 'Food', 'Tea')], purchaseType: 'partial', paid: 1000, account: 'Cash', person: 'Karim Store', date: '2026-11-10', discount: 10, discountType: 'percent', fee: 12, notes: 'bazar' });
D('shopCheckout', { batchId: 'Bemi000000001', itemIds: [add('Fridge', 48000, '', 'Household'), add('Stand', 2000, '', 'Household')], purchaseType: 'paid', account: 'City Visa', date: '2026-11-25', discount: 2000, emi: { months: 3, rate: 0, fee: 0 } });
D('shopCheckout', { batchId: 'Busd000000001', itemIds: [add('Hosting', 20, '', 'Office Expenses'), add('Domain', 12.5, '', 'Office Expenses')], purchaseType: 'paid', account: 'Payoneer', person: 'Amazon', date: '2026-11-12', currency: 'USD', rate: 121, fee: 1, project: 'Website', reference: 'INV-778' });
D('shopCheckout', { batchId: 'Bcred00000001', itemIds: [add('Cement', 4000, '10 bag', 'Household')], purchaseType: 'credit', person: 'Karim Store', date: '2026-11-13' });
D('shopAdd', 'Milk', 'full cream'); add('Eggs', 180, '1 dozen');
C('saveTaxSettings', { gender: 'male', age: 35, loc: 'dhaka_ctg', exemptions: { Gift: true }, manualInv: { 2026: 50000 } });
C('saveCurrencies', [{ code: 'USD', symbol: '$', name: 'US Dollar', rate: 120 }, { code: 'EUR', symbol: '€', name: 'Euro', rate: 130 }]);
C('getAllData');                                       // posts the EMI interest that is due on 2026-12-07
const names = ['Transactions', 'Accounts', 'People', 'Investments', 'Projects', 'Deposits', 'FDR', 'Loans', 'Categories', 'Settings', 'ShoppingItems', 'ShoppingBatches', 'EmiPlans'];
const sheets = {}; names.forEach(n => { sheets[n] = sheet(n); });
const out = { made: 'v3.22 server + v3.22 page code, simulated platform', today: '2026-12-07', sheets, cc: D('ccOverview'), ids: { salary, lunch, usd1, tv, l1, l2, l3, dep, fdr } };
// The figures the OLD PAGE worked out in the browser ($ valuation, net income, tax income, project profit, net worth):
// load the real v3.22 page in jsdom, sign in, and read them.
const { JSDOM, VirtualConsole } = require('jsdom');
const errors = [], vc = new VirtualConsole(); vc.on('jsdomError', e => errors.push(e.message));
function run() { let okf = null, fl = null; const r = new Proxy({}, { get: (t, k) => { if (k === 'withSuccessHandler') return x => { okf = x; return r; }; if (k === 'withFailureHandler') return x => { fl = x; return r; };
  return (...a) => setTimeout(() => { let o; try { o = W.as(A, g => g[k](...JSON.parse(JSON.stringify(a)))); } catch (e) { fl && fl(e); return; } okf && okf(o == null ? null : JSON.parse(JSON.stringify(o))); }, 1); } }); return r; }
const w = new JSDOM(W.as(A, g => g.doGet({}).getContent()).replace(/<link[^>]+fonts[^>]+>/, ''), { runScripts: 'dangerously', virtualConsole: vc, pretendToBeVisual: true, url: 'https://x-0lu-script.googleusercontent.com/',
  beforeParse(w) { w.google = { script: { get run() { return run(); } } }; w.scrollTo = () => {}; w.postMessage = () => {}; } }).window;
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await wait(200); w.document.getElementById('logP').value = '12345'; w.doLogin(); await wait(900);
  if (!w.D || !w.D.transactions || !w.D.transactions.length) throw new Error('the old page did not load its data: ' + errors.join('; '));
  const bdt = {}, kinds = {}; w.D.transactions.forEach(t => { if (w.isLive(t)) { bdt[t.ID] = w.getBdt(t); const k = w.niKind(t); if (k) kinds[t.ID] = k; } });
  const sums = (from, to) => { let inc = 0, exp = 0, chg = 0; w.D.transactions.forEach(t => { if (!w.isLive(t) || t.Date < from || t.Date > to) return; const a = w.getBdt(t);
    if (w.INCOME_TYPES.indexOf(t.Type) >= 0) inc += a; else if (w.EXPENSE_TYPES.indexOf(t.Type) >= 0) { if (w.niIsIncomeCharge(t)) { inc -= Math.abs(a); chg += Math.abs(a); } else exp += Math.abs(a); } }); return { inc, exp, chg }; };
  out.client = JSON.parse(JSON.stringify({ bdt, kinds, tax: w.niTaxNet('2026-07-01', '2027-06-30'), projects: w.niProjects(), balances: w.balances(),
    unassigned: w.niUnassigned('2026-07-01', '2027-06-30').map(x => ({ id: x.t.ID, guess: x.guess })), year: sums('2026-07-01', '2027-06-30'), nov: sums('2026-11-01', '2026-11-30') }));
  fs.writeFileSync(path.join(__dirname, '../fixtures/v3-book.json'), JSON.stringify(out, null, 1));
  console.log('fixture written:', sheets.Transactions.length, 'transaction rows,', sheets.EmiPlans.length, 'EMI plans,', sheets.ShoppingItems.length, 'shopping items; page figures for', Object.keys(bdt).length, 'entries; net worth', out.client.balances.netWorth);
  w.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
