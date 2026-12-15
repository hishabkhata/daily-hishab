// The new accounting rules against the ORIGINAL v3.22 engine.
// tests/fixtures/v3-book.json is a book produced by the old server code (see tools/make-v3-fixture.cjs).
// After importing it, every balance the new app works out must equal what the old app had stored.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { convertV3 } from '../docs/js/importer.js';
import { derive, isLive } from '../docs/js/ledger.js';
import { cardOverview } from '../docs/js/cards.js';

const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/v3-book.json', import.meta.url)));
const { data: B, report } = convertV3(fx.sheets), D = derive(B);
const near = (a, b, what) => assert.ok(Math.abs(Number(a) - Number(b)) < 0.006, what + ': new ' + a + ' ≠ old ' + b);
const byName = (coll, name) => Object.values(B[coll]).find(r => r.name === name);

test('every account balance equals the old stored balance', () => {
  assert.deepEqual(report.diffs.filter(d => d.kind === 'acc'), []);
  fx.sheets.Accounts.forEach(a => near(D.acc[byName('acc', a.Name).id], a.Balance, 'balance of ' + a.Name));
});
test('every person: receivable and payable equal the old ones', () => {
  assert.deepEqual(report.diffs.filter(d => d.kind !== 'acc'), []);
  fx.sheets.People.forEach(p => { const d = D.ppl[byName('ppl', p.Name).id]; near(d.recv, p.Receivable, p.Name + ' receivable'); near(d.pay, p.Payable, p.Name + ' payable'); });
});
test('projects, investments, loans, deposits and FDR equal the old ones', () => {
  fx.sheets.Projects.forEach(p => { const d = D.prj[byName('prj', p.Name).id]; near(d.inc, p.Income, p.Name + ' income'); near(d.exp, p.Expense, p.Name + ' expense'); near(d.incUsd, p.IncomeUsd || 0, p.Name + ' income $'); });
  fx.sheets.Investments.forEach(v => { const r = byName('inv', v.Name), d = D.inv[r.id]; near(d.cap, v.Capital, 'capital'); near(d.profit, v.ProfitReceived, 'profit'); near(d.cap + r.gain, v.CurrentValue, 'valuation'); });
  fx.sheets.Loans.forEach(l => { near(D.loan[l.ID].paid, l.Paid, l.Name + ' paid'); assert.equal(D.loan[l.ID].status, l.Status, l.Name + ' status'); });
  fx.sheets.Deposits.forEach(d => { near(D.dep[d.ID].principal, d.Principal, d.Name + ' principal'); assert.equal(D.dep[d.ID].status, d.Status); });
  fx.sheets.FDR.forEach(f => { near(D.fdr[f.ID].principal, f.Principal, f.Name); near(D.fdr[f.ID].interest, f.InterestReceived, f.Name + ' interest'); assert.equal(D.fdr[f.ID].status, f.Status); });
});
test('nothing is lost: every live old entry is a live new entry', () => {
  const oldLive = fx.sheets.Transactions.filter(t => t.Status !== 'Reversed' && t.Status !== 'EditInternal').length;
  assert.equal(Object.values(B.tx).filter(isLive).length, oldLive);
  assert.equal(report.warnings.length, 0, report.warnings.join('; '));
});
test('credit card figures equal the old card screen (limit, EMI, payable now)', () => {
  const mine = cardOverview(B, D, fx.today)[0], old = fx.cc.cards[0];
  assert.equal(mine.name, old.Name);
  [['outstanding', 'Outstanding'], ['limit', 'CreditLimit'], ['available', 'Available'], ['unbilledEmi', 'UnbilledEmi'], ['payableNow', 'PayableNow'], ['thisMonthEmi', 'ThisMonthEmi'], ['emiRemaining', 'EmiRemaining'], ['paidThisMonth', 'PaidThisMonth']]
    .forEach(([a, b]) => near(mine[a], old[b], b));
  assert.equal(mine.usedPct, old.UsedPct); assert.equal(mine.activePlans, old.ActivePlans);
  old.Plans.forEach(op => { const p = mine.plans.find(x => x.id === op.PlanID); assert.ok(p, 'plan ' + op.PlanID);
    [['principal', 'Principal'], ['inst', 'Installment'], ['billed', 'Billed'], ['months', 'Months'], ['totalInterest', 'TotalInterest'], ['totalPayable', 'TotalPayable'], ['remaining', 'RemainingAmount'], ['unbilled', 'UnbilledPrincipal'], ['nextAmount', 'NextAmount']].forEach(([a, b]) => near(p[a], op[b], op.Description + ' ' + b));
    assert.equal(p.nextDate, op.NextDate); assert.equal(p.status, op.Status); assert.equal(p.first, op.FirstBillDate); });
});
test('shopping list, history and settings come across', () => {
  assert.equal(Object.values(B.shop).filter(i => i.st !== 'P').length, fx.sheets.ShoppingItems.filter(i => i.Status !== 'PURCHASED').length);
  assert.equal(Object.keys(B.shopb).length, 4);
  assert.equal(B.set.currencies.v.length, 2); assert.equal(B.set.tax.v.age, 35);
  const tea = Object.values(B.cat).find(c => c.name === 'Tea'); assert.equal(B.cat[tea.parent].name, 'Food');
});

// ---- the figures the OLD PAGE itself calculated ($ valuation, net income, tax, project profit, net worth)
import { balances, taxNet, projectTotals, unassignedCosts, periodSummary, incomeRows, expenseRows } from '../docs/js/ledger.js';
const C = fx.client, newId = oldId => { const row = fx.sheets.Transactions.find(t => t.ID === oldId); return String(oldId).startsWith('FEE') && row.LinkedTo && B.tx['F' + row.LinkedTo] ? 'F' + row.LinkedTo : oldId; };
test('each entry has the same ৳ value as on the old page ($ income at what was actually received)', () => {
  // (a transfer out of a $ wallet is now kept at its own rate — the ৳ that arrived — where the old page showed the
  //  standard rate; transfers are not income or expense, so no total uses that figure)
  let n = 0; Object.keys(C.bdt).forEach(id => { const t = B.tx[newId(id)]; assert.ok(t, 'entry ' + id); if (t.type === 'transfer') return; near(D.bdt(t), C.bdt[id], 'value of ' + t.desc); n++; });
  assert.ok(n > 60);
  const usd = B.tx[fx.ids.usd1]; near(D.bdt(usd), 2 * 122 + 200 * 118 + 2 * 118 + 246 * 119.5 + 50 * 120, 'the $500 income, worked by hand');
});
test('fees are sorted the same way (charge on income / withdrawal charge / cost)', () => {
  Object.keys(C.kinds).forEach(id => assert.equal(D.feeKind[newId(id)], C.kinds[id], 'fee ' + id));
  assert.equal(Object.keys(D.feeKind).length, Object.keys(C.kinds).length);
});
test('income for tax (per source, per project, withdrawal charges) equals the old Tax page', () => {
  const mine = taxNet(B, D, '2026-07-01', '2027-06-30');
  near(mine.wd, C.tax.wd, 'withdrawal charges');
  const now = k => (k === 'FDR Interest' ? 'Interest Received' : k);       // build 30: interest is of any deposit or account, so the type is named “Interest Received”
  Object.keys(C.tax.cats).forEach(k => { near((mine.cats[now(k)] || {}).inc || 0, C.tax.cats[k].inc, k + ' income'); near((mine.cats[now(k)] || {}).chg || 0, C.tax.cats[k].chg, k + ' charges'); });
  Object.keys(C.tax.projects).forEach(k => ['inc', 'cost', 'chg'].forEach(f => near(mine.projects[k][f], C.tax.projects[k][f], 'project ' + k + ' ' + f)));
  assert.equal(Object.keys(mine.projects).length, Object.keys(C.tax.projects).length);
  assert.deepEqual(unassignedCosts(B, D, '2026-07-01', '2027-06-30').map(x => x.t.id).sort(), C.unassigned.map(x => x.id).sort());
});
test('project profit equals the old Projects page (Interior: 1,10,000 − 46,000 = 64,000)', () => {
  const P = projectTotals(B, D);
  Object.values(C.projects).forEach(o => { const m = Object.values(P).find(x => x.name === o.name); ['inc', 'cost', 'chg'].forEach(f => near(m[f], o[f], o.name + ' ' + f)); });
  const it = Object.values(P).find(x => x.name === 'Interior'); assert.equal(it.inc - it.cost - it.chg, 64000);
});
test('net worth and every balance-sheet figure equal the old Dashboard', () => {
  const b = balances(B, D), o = C.balances;
  [['cash', 'cash'], ['bankMfs', 'bankMfs'], ['walletBdt', 'walletBdt'], ['liquid', 'liquidBdt'], ['foreignBdt', 'foreignBdt'], ['cc', 'cc'], ['inv', 'inv'], ['prof', 'prof'], ['rec', 'rec'], ['pay', 'pay'], ['dep', 'dep'], ['fdr', 'fdr'], ['netWorth', 'netWorth']].forEach(([a, c]) => near(b[a], o[c], c));
  near(b.foreign.USD, o.foreign.USD, 'USD in wallets');
});
test('period income, expense and charges, with project entries counted in, equal the old Dashboard', () => {
  // `all` = the old way of adding up (a project's income is income, a project's cost is expense)
  [['2026-07-01', '2027-06-30', C.year], ['2026-11-01', '2026-11-30', C.nov]].forEach(([f, t, o]) => { const p = periodSummary(B, D, f, t).all; near(p.inc, o.inc, 'income'); near(p.exp, o.exp, 'expense'); near(p.chg, o.chg, 'charges'); });
});
test('NEW · projects are kept apart: their income and costs are not Income / Expense, their net profit is income', () => {
  const f = '2026-07-01', t = '2027-06-30', I = incomeRows(B, D, f, t), E = expenseRows(B, D, f, t, {}), p = periodSummary(B, D, f, t);
  assert.ok(D.live.some(x => x.prj && x.type === 'expense') && D.live.some(x => x.prj && x.type === 'income'), 'the book has project entries');
  E.forEach(x => assert.ok(!D.prjOf(x.t), 'project cost on the Expense page: ' + x.t.desc));
  I.rows.forEach(x => assert.ok(!D.prjOf(x.t), 'project income on the Income page: ' + x.t.desc));
  I.charges.forEach(c => assert.ok(!D.prjOf(c.t), 'project charge on the Income page'));
  // every project is there with the profit the Projects page shows
  const P = projectTotals(B, D, f, t);
  assert.equal(I.projects.length, Object.keys(P).length);
  I.projects.forEach(j => near(j.profit, P[j.id].inc - P[j.id].cost - P[j.id].chg, j.name));
  assert.equal(I.projects.find(j => j.name === 'Interior').profit, 64000);
  // the totals on the Dashboard are exactly: own income − its charges + project profits, and own expenses
  const own = I.rows.reduce((a, x) => a + x.amount, 0) - I.charges.reduce((a, c) => a + c.amount, 0), prj = I.projects.reduce((a, j) => a + j.profit, 0);
  near(p.prj, prj, 'project profit'); near(p.inc, own + prj, 'income'); near(p.exp, E.reduce((a, x) => a + x.amount, 0), 'expense'); near(p.net, p.inc - p.exp, 'net');
  assert.ok(p.exp - p.payExp < p.all.exp, 'project costs left the expense total');
  // nothing is lost: what left Expense is inside the project costs, entry by entry
  const moved = D.live.filter(x => x.date >= f && x.date <= t && D.prjOf(x) && (x.type === 'expense' || x.type === 'credit_purchase') && !D.isIncomeCharge(x)).reduce((a, x) => a + Math.abs(D.bdt(x)), 0);
  near(p.all.exp - (p.exp - p.payExp), moved, 'expense moved to projects');
  near(p.payExp, E.filter(x => x.pay).reduce((a, x) => a + x.amount, 0), 'payments counted as expense'); assert.ok(p.payExp > 0);
});
