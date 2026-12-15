// Daily Hishab — the tax figures of one income year, and a step-by-step report that follows the paper return for a
// natural person (IT-11GA2023: its serial numbers, Schedules 1–5, IT-10BB2023 and IT-10B2023), so the taxpayer can
// copy the figures line by line. The online e-Return asks for the same items in the same order.
// Everything here is an estimate made from the entries in the book. No DOM in this file.
import { derive, balances, taxNet, expenseRows, EXPENSE_TYPES, rateOf, giftKind } from './ledger.js';
import { fyRange, calcTax } from './tax.js';
import { num, r2, money, niceDate } from './util.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// heads of income: key, name, serial on the return, schedule to annex
export const HEADS = [['emp', 'Employment (salary)', 1, 'Schedule 1'], ['rent', 'Rent', 2, 'Schedule 2'], ['agri', 'Agriculture', 3, 'Schedule 3'], ['biz', 'Business or profession', 4, 'Schedule 4'],
  ['cg', 'Capital gain', 5, ''], ['fin', 'Financial assets (bank interest, dividend, profit on securities)', 6, ''], ['oth', 'Other sources', 7, ''], ['abroad', 'Taxable income from abroad', 10, '']];
// a first guess from the name of the income source; the taxpayer can change it in the report
export function guessHead(x) {
  const n = x.name || '';
  if (x.project) return 'biz';
  if (/salar|wage|bonus|payroll|বেতন/i.test(n)) return 'emp';
  if (/rent|ভাড়া/i.test(n)) return 'rent';
  if (/agri|farm|crop|কৃষি/i.test(n)) return 'agri';
  if (/interest|dividend|fdr|dps|sanchay|savings cert|সুদ|মুনাফা|লভ্যাংশ/i.test(n)) return 'fin';
  if (/capital gain|share sale/i.test(n)) return 'cg';
  if (/freelanc|business|shop|client|commission|sale|consult|service|ব্যবসা/i.test(n)) return 'biz';
  return 'oth';
}

// The figures of the Income Tax page (the page and the report both use this, so they cannot disagree).
// T = the tax settings {gender, age, loc, disabled, manualInv, exemptions, heads}; y = the year the income year starts.
export function taxCalc(B, D, T, y) {
  const R = fyRange(y), N = taxNet(B, D, R.from, R.to), ex = T.exemptions || {}, hd = T.heads || {}, rows = [], catName = id => (id && B.cat[id] && !B.cat[id].d && B.cat[id].name) || '';
  Object.keys(N.cats).forEach(c => { const x = N.cats[c]; if (x.inc || x.chg) rows.push({ key: c, name: c, project: false, inc: x.inc, cost: 0, chg: x.chg }); });
  Object.keys(N.projects).forEach(p => { const x = N.projects[p]; rows.push({ key: 'project:' + p, name: p, project: true, inc: x.inc, cost: x.cost, chg: x.chg }); });
  // the settings are kept by the name of the source. Until build 30 interest was named "FDR Interest": what was chosen under that name still holds
  const was = (o, k) => (o[k] !== undefined ? o[k] : k === 'Interest Received' ? o['FDR Interest'] : undefined);
  rows.forEach(x => { x.net = x.inc - x.cost - x.chg; x.on = was(ex, x.key) !== true; x.head = HEADS.some(h => h[0] === was(hd, x.key)) ? was(hd, x.key) : guessHead(x); });
  rows.sort((a, b) => b.inc - a.inc);
  let gross = 0, tInc = 0, tCost = 0, tChg = 0;
  rows.forEach(x => { if (x.on) { gross += Math.max(0, x.net); tInc += x.inc; tCost += x.cost; tChg += x.chg; } });
  const wd = Math.min(N.wd, gross); gross = Math.max(0, gross - wd);
  let dps = 0, don = 0;
  D.live.forEach(t => { if (t.date < R.from || t.date > R.to) return; if (t.type === 'new_deposit') dps += Math.abs(num(t.amt)); if (EXPENSE_TYPES.indexOf(t.type) >= 0 && (t.type === 'gift' ? t.gk === 'zakat' || t.gk === 'donation' : /donation|zakat|charity/i.test(catName(t.cat) + ' ' + catName(t.sub)))) don += Math.abs(D.bdt(t)); });
  const dpsE = Math.min(dps, 120000), manual = num((T.manualInv || {})[y]), elig = dpsE + don + manual, res = calcTax(gross, y, T, elig);
  return { R, rows, gross, tInc, tCost, tChg, wd, dps, dpsE, don, manual, elig, res };
}

// the book as it stood at the end of a day (entries, deposits and loans made later are left out)
function asOf(B, date) {
  const pick = (o, f) => { const r = {}; for (const k in o) if (f(o[k])) r[k] = o[k]; return r; };
  const B2 = Object.assign({}, B, { tx: pick(B.tx, t => t.date <= date), dep: pick(B.dep, d => !d.opened || d.opened <= date), fdr: pick(B.fdr, d => !d.opened || d.opened <= date), loan: pick(B.loan, l => !l.date || l.date <= date) });
  const D2 = derive(B2), b = balances(B2, D2), inv = [];
  for (const id in D2.inv) { const v = B2.inv[id], cap = r2(D2.inv[id].cap); if (v && !v.d && cap > 0) inv.push({ name: v.name, amount: cap }); }
  const accs = []; for (const id in D2.acc) { const a = B2.acc[id], bal = D2.acc[id]; if (!a || a.d || a.type === 'cc' || !bal) continue; const c = String(a.cur || 'BDT').toUpperCase(); accs.push({ name: a.name, type: a.type, cur: c, bal, bdt: r2(c === 'BDT' ? bal : bal * rateOf(B2, c)) }); }
  const invTot = r2(inv.reduce((s, x) => s + x.amount, 0)), others = r2(b.walletBdt + b.otherBdt + b.foreignBdt), cardDue = r2(Math.max(0, -b.cc));
  const assets = r2(b.cash + b.bankMfs + others + b.dep + b.fdr + b.rec + invTot), liab = r2(cardDue + b.pay);
  return { date, cash: b.cash, bank: b.bankMfs, others, foreignBdt: b.foreignBdt, dep: b.dep, fdr: b.fdr, rec: b.rec, inv, invTot, cardDue, pay: b.pay, assets, liab, net: r2(assets - liab), accs };
}

// lifestyle expenses (IT-10BB): a first guess of the line from the name of the category; 0 = not matched
const LIFE = ['', 'Personal and family food, clothing and other essentials', 'Housing expense', 'Personal transport expense', 'Utility expense (electricity, gas, water, telephone, internet …)', 'Education expense', 'Travel and vacation', 'Festival and other special expense', 'Tax deducted or collected at source, and tax paid', 'Interest paid on personal loan'];
const LIFE_RX = [[8, /income tax|advance tax|\bait\b|\btds\b|tax at source|আয়কর|উৎসে কর/i], [9, /loan interest|interest|সুদ/i], [5, /educat|school|tuition|coaching|course|শিক্ষা|পড়া/i], [2, /house rent|home rent|\brent\b|housing|বাসা ভাড়া|বাড়ি ভাড়া/i],
  [3, /transport|fuel|petrol|\bcar\b|bike|uber|pathao|rickshaw|\bbus\b|fare|যাতায়াত|গাড়ি/i], [4, /utilit|electric|\bgas\b|water|internet|wifi|mobile|phone|recharge|বিদ্যুৎ|গ্যাস|পানি/i], [6, /travel|tour|vacation|hotel|trip|ভ্রমণ/i],
  [7, /festival|eid|ঈদ|puja|পূজা|gift|donat|zakat|যাকাত|charity|wedding|উৎসব|উপহার/i], [1, /food|grocer|bazar|বাজার|খাবার|cloth|household|personal|medic|health|doctor|shopping|family|kids|child|পোশাক|চিকিৎসা|সংসার/i]];
const lifeLine = name => { const m = LIFE_RX.find(x => x[1].test(name)); return m ? m[0] : 0; };

// Everything the report shows, as plain data.
export function taxReport(B, D, T, y, who, todayStr) {
  const C = taxCalc(B, D, T, y), R = C.R, ended = todayStr > R.to, at = ended ? R.to : todayStr;
  const heads = HEADS.map(h => ({ key: h[0], name: h[1], serial: h[2], schedule: h[3], rows: C.rows.filter(x => x.on && x.head === h[0]), amount: 0, wd: 0 }));
  heads.forEach(h => { h.amount = r2(h.rows.reduce((s, x) => s + Math.max(0, x.net), 0)); h.inc = r2(h.rows.reduce((s, x) => s + x.inc, 0)); h.cost = r2(h.rows.reduce((s, x) => s + x.cost, 0)); h.chg = r2(h.rows.reduce((s, x) => s + x.chg, 0)); });
  if (C.wd > 0) { const biz = heads.find(h => h.key === 'biz'), to = biz.amount >= C.wd ? biz : heads.slice().sort((a, b) => b.amount - a.amount)[0]; to.wd = r2(C.wd); to.amount = r2(to.amount - C.wd); }
  const exempt = C.rows.filter(x => !x.on), exemptTot = r2(exempt.reduce((s, x) => s + Math.max(0, x.net), 0));
  const cat = id => (id && B.cat[id] && !B.cat[id].d && B.cat[id].name) || '', byCat = {};
  expenseRows(B, D, R.from, R.to, { tax: true }).forEach(x => { if (x.loss) return;       /* a loss on a deposit or an investment is not a living expense */ const gift = x.t.type === 'gift' ? 'Gift & Donation › ' + giftKind(x.t) : '', k = gift ? gift + (cat(x.t.cat) ? ' · ' + cat(x.t.cat) : '') : (cat(x.t.cat) || 'No category') + (cat(x.t.sub) ? ' › ' + cat(x.t.sub) : ''); byCat[k] = r2((byCat[k] || 0) + x.amount); });
  const life = LIFE.map((name, i) => ({ line: i, name, items: [], amount: 0 }));
  Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]).forEach(k => { const L = life[lifeLine(k)]; L.items.push({ name: k, amount: byCat[k] }); L.amount = r2(L.amount + byCat[k]); });
  const lifeTot = r2(life.reduce((s, L) => s + L.amount, 0)), now = asOf(B, at), prev = asOf(B, y + '-06-30');
  const fund = r2(C.gross + exemptTot + prev.net), expected = r2(fund - lifeTot);
  return { T, y, ay: (y + 1) + '-' + String(y + 2).slice(-2), iy: y + '-' + String(y + 1).slice(-2), who: who || '', made: todayStr, ended, at, C, heads, exempt, exemptTot, life, lifeTot, taxRec: life[8].amount, now, prev, fund, expected, diff: r2(now.net - expected) };
}

// ---------------------------------------------------------------- the report as HTML (no scripts; prints as it is)
export const REPORT_CSS = '.trp{font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Bengali",sans-serif;color:#0F1B2D}.trp h1{font-size:19px;margin:0 0 2px}.trp .sub{color:#5B6676;font-size:12.5px;margin-bottom:12px}' +
  '.trp section{border:1px solid #E3E7EC;border-radius:12px;margin:0 0 14px;overflow:hidden;break-inside:avoid-page;background:#fff}.trp h2{display:flex;align-items:center;gap:10px;margin:0;padding:10px 12px;font-size:14.5px;background:#ECFDF5;color:#01452E}' +
  '.trp h2 i{font-style:normal;flex:none;background:#01452E;color:#fff;border-radius:999px;padding:2px 10px;font-size:11.5px;font-weight:700;white-space:nowrap}.trp h2 small{display:block;font-weight:400;font-size:11.5px;color:#5B6676}' +
  '.trp .bd{padding:10px 12px;margin:0}.trp p{margin:0 0 8px}.trp table{width:100%;border-collapse:collapse;font-size:12.5px}.trp td,.trp th{padding:6px 6px;border-bottom:1px solid #EDF0F4;vertical-align:top;text-align:left}' +
  '.trp th{font-size:11px;color:#5B6676;font-weight:600}.trp td.n{width:44px;color:#01452E;font-weight:700;white-space:nowrap}.trp td.r,.trp th.r{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.trp tr.t td{font-weight:700;border-top:2px solid #CBD2DA;border-bottom:0}' +
  '.trp .src{color:#5B6676;font-size:11.5px;margin-top:2px}.trp .fill{color:#B45309;font-weight:600}.trp .tip{background:#FFFBEB;border:1px solid #FDE68A;color:#92400E;border-radius:8px;padding:8px 10px;font-size:12px;margin:8px 0 0}' +
  '.trp .tip.b{background:#EFF6FF;border-color:#BFDBFE;color:#1E40AF}.trp ul{margin:0;padding-left:18px}.trp li{margin-bottom:3px}.trp .big{font-size:17px;font-weight:700}.trp .foot{color:#5B6676;font-size:11.5px}' +
  '@media print{.trp section{border-color:#bbb}.trp h2{-webkit-print-color-adjust:exact;print-color-adjust:exact}}';

export function taxReportHtml(r) {
  const C = r.C, res = C.res, m = v => money(r2(v)), FILL = '<span class="fill">fill in</span>';
  const row = (n, label, amount, src, cls) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td class="n">' + n + '</td><td>' + label + (src ? '<div class="src">' + src + '</div>' : '') + '</td><td class="r">' + amount + '</td></tr>';
  const sec = (step, title, sub, body) => '<section><h2><i>Step ' + step + '</i><span>' + title + (sub ? '<small>' + sub + '</small>' : '') + '</span></h2><div class="bd">' + body + '</div></section>';
  const tbl = (rows, head) => '<table>' + (head ? '<thead><tr><th>' + head[0] + '</th><th>' + head[1] + '</th><th class="r">' + head[2] + '</th></tr></thead>' : '') + '<tbody>' + rows + '</tbody></table>';
  const srcs = h => h.rows.map(x => esc(x.name) + (x.project ? ' (project)' : '') + ' ' + m(Math.max(0, x.net))).join(' · ') + (h.wd ? ' · less charges on withdrawing income ' + m(h.wd) : '');
  const who = { male: 'General', female: 'Female', third: 'Third gender', freedom: 'Gazetted freedom fighter', july: 'July warrior' }[r.T.gender] || 'General';
  const where = { dhaka_ctg: 'Dhaka / Chattogram city corporation', other_city: 'Other city corporation', other: 'Outside the city corporations' }[r.T.loc] || '';
  const total = r2(r.heads.reduce((s, h) => s + h.amount, 0)), biz = r.heads.find(h => h.key === 'biz'), emp = r.heads.find(h => h.key === 'emp');

  let x = '<div class="trp"><h1>Income tax return — step by step</h1><div class="sub">' + (r.who ? esc(r.who) + ' · ' : '') + 'Income year ' + r.iy + ' (1 July ' + r.y + ' – 30 June ' + (r.y + 1) + ') · Assessment year ' + r.ay + ' · made ' + niceDate(r.made) + ' from Daily Hishab' +
    (r.ended ? '' : '<br><b>This income year has not ended — the figures are up to ' + niceDate(r.at) + '.</b>') + '</div>';

  x += sec(1, 'Before you start', 'Return form, Part I — basic information', '<p>Open the return (the online e-Return, or the paper form IT-11GA2023) and keep this report beside it. Each step below names the place on the form and the figure to write there. <span class="fill">Orange “fill in”</span> marks a figure the app does not have.</p>' +
    tbl(row('5', 'Assessment year', r.ay) + row('7–8', 'Taxpayer’s status, used for the tax-free limit', esc(who) + (r.T.disabled ? ' · person with disability' : ''), 'Age ' + esc(r.T.age) + (where ? ' · ' + where : '') + ' — change these on the Income Tax page') + row('', 'Tax-free limit used in this report', m(res.threshold))) +
    '<div class="tip b">Keep ready: TIN and NID, salary certificate, bank statements and bank certificates as at 30 June, receipts of DPS / insurance / savings certificates, and certificates of tax deducted at source.</div>');

  x += sec(2, 'Income', 'Return form — Particulars of Income, serials 1 to 11', tbl(r.heads.filter(h => h.serial < 8).map(h => row(h.serial, 'Income from ' + esc(h.name) + (h.schedule ? ' <span class="src" style="display:inline">(annex ' + h.schedule + ')</span>' : ''), h.rows.length ? m(h.amount) : '—', h.rows.length ? srcs(h) : '')).join('') +
      row('8–9', 'Share of income from a firm; income of minor or spouse', FILL, 'Not kept in the app') + (h => row(10, esc(h.name), h.rows.length ? m(h.amount) : '—', h.rows.length ? srcs(h) : ''))(r.heads.find(h => h.key === 'abroad')) + row(11, 'Total income', m(total), '', 't'), ['Serial', 'Head of income', 'Amount']) +
    (emp.rows.length ? '<div class="tip"><b>Schedule 1 (employment):</b> the app knows only what you received — ' + m(emp.inc) + '. Take the split (basic pay, allowances, bonus) and the exempted amount from your salary certificate. If part of your salary is exempt, your tax will be lower than this estimate.</div>' : '') +
    (biz.rows.length ? '<p style="margin-top:10px"><b>Schedule 4 (business) — income summary</b></p>' + tbl(row(1, 'Sales / turnover / receipts', m(biz.inc)) + row(2, 'Gross profit', m(biz.inc - biz.cost), biz.cost ? 'after direct costs of ' + m(biz.cost) : '') + row(3, 'General, administrative, selling and other expenses', m(biz.chg + biz.wd), biz.chg + biz.wd ? 'charges on receiving and withdrawing the income' : '') + row(5, 'Net profit', m(biz.amount), '', 't')) : '') +
    '<div class="tip b">A source is under the wrong head? Change it in the list above this report in the app, then make the report again. A project that made a loss is counted as ৳0.</div>');

  x += sec(3, 'Investment for tax rebate', 'Schedule 5 — investment tax credit', tbl(row(2, 'Contribution to deposit pension scheme (DPS)', m(C.dpsE), C.dps > C.dpsE ? 'You deposited ' + m(C.dps) + '; the allowable limit used is ' + m(C.dpsE) : 'New DPS deposits made in the income year') +
      row(9, 'Zakat fund / donations', m(C.don), 'Gift & Donation entries of the kind Zakat or Donation, and expenses in a category named donation, zakat or charity — keep only those the rules allow') + row(10, 'Others (life insurance, savings certificates, shares, provident fund …)', m(C.manual), 'The figure you typed under “Investment rebate” on the Income Tax page') +
      row(11, 'Total investment', m(C.elig), '', 't') + row(12, 'Amount of tax rebate', m(res.rebate), 'The lowest of 3% of total income, 15% of the investment and ৳10,00,000' + (res.rebate < res.rebateCap ? ' — limited to the gross tax' : ''))));

  x += sec(4, 'Tax computation', 'Return form — serials 12 to 19', '<table><thead><tr><th>Slab</th><th class="r">Income</th><th class="r">Rate</th><th class="r">Tax</th></tr></thead><tbody><tr><td>Tax-free</td><td class="r">' + m(Math.min(C.gross, res.threshold)) + '</td><td class="r">0%</td><td class="r">৳0</td></tr>' + res.slabs.map(s => '<tr><td>' + esc(s.label) + '</td><td class="r">' + m(s.amount) + '</td><td class="r">' + s.rate + '</td><td class="r">' + m(s.tax) + '</td></tr>').join('') + '</tbody></table>' +
    '<div style="height:8px"></div>' + tbl(row(12, 'Gross tax on taxable income', m(res.grossTax)) + row(13, 'Tax rebate (from Schedule 5)', m(res.rebate)) + row(14, 'Net tax after rebate (12 − 13)', m(res.netTax)) + row(15, 'Minimum tax', m(res.minTax), res.minTax ? 'Applies because the income is above the tax-free limit' : '') +
      row(16, 'Tax payable (the higher of 14 and 15)', '<span class="big">' + m(res.payable) + '</span>', '', 't') + row('17', '(a) Net wealth surcharge · (b) Environmental surcharge', FILL, 'Only for large net wealth, or more than one motor car — the app does not work these out') + row(18, 'Delay interest, penalty or any other amount', FILL, 'Only if the return is late') + row(19, 'Total amount payable (16 + 17 + 18)', m(res.payable) + ' + 17 + 18', '', 't')) +
    '<div class="tip">' + esc(res.note) + '</div>');

  x += sec(5, 'Tax already paid', 'Return form — serials 20 to 26', tbl(row(20, 'Tax deducted or collected at source', FILL, 'From your salary certificate, bank certificates and other TDS certificates' + (r.taxRec ? ' — you recorded ' + m(r.taxRec) + ' of tax payments in the app this year' : '')) + row(21, 'Advance tax paid', FILL) + row(22, 'Adjustment of tax refund', FILL) +
      row(23, 'Tax paid with this return', '19 − 20 − 21 − 22', 'If nothing was paid before: ' + m(res.payable)) + row(24, 'Total tax paid and adjusted (20 + 21 + 22 + 23)', 'equal to serial 19', '', 't') + row(26, 'Tax exempted / tax free income', m(r.exemptTot), r.exempt.length ? r.exempt.map(e => esc(e.name) + ' ' + m(Math.max(0, e.net))).join(' · ') + ' — the sources you unticked as “Taxable”' : 'None unticked on the Income Tax page')));

  x += sec(6, 'Expenses of the year', 'IT-10BB2023 — statement of expenses relating to lifestyle', tbl(r.life.slice(1).map(L => row(L.line, esc(L.name), L.items.length ? m(L.amount) : (L.line === 8 ? FILL : '—'), L.items.map(i => esc(i.name) + ' ' + m(i.amount)).join(' · ') + (L.line === 8 ? (L.items.length ? ' · ' : '') + 'add the tax at source of serial 20' : ''))).join('') +
      (r.life[0].items.length ? row('?', 'Not matched to a line — add each to the line that fits', m(r.life[0].amount), r.life[0].items.map(i => esc(i.name) + ' ' + m(i.amount)).join(' · ')) : '') + row('', 'Total expenses recorded in the app', m(r.lifeTot), '', 't'), ['Line', 'Expense', 'Amount']) +
    '<div class="tip b">The line of each category is a guess from its name. Project costs are not here — they are already inside the business income of Step 2.</div>');

  const N = r.now, P = r.prev;
  x += sec(7, 'Assets and liabilities', 'IT-10B2023 — as at ' + niceDate(N.date), tbl(row('8(k)(ii)', 'Cash in hand', m(N.cash)) + row('8(k)(i)', 'Bank balance (banks and mobile banking)', m(N.bank), N.accs.filter(a => a.cur === 'BDT' && (a.type === 'bank' || a.type === 'mfs')).map(a => esc(a.name) + ' ' + m(a.bal)).join(' · ')) +
      (N.others ? row('8(k)(iii)', 'Other funds (wallets, foreign-currency balances)', m(N.others), N.accs.filter(a => a.cur !== 'BDT' || (a.type !== 'bank' && a.type !== 'mfs' && a.type !== 'cash')).map(a => esc(a.name) + ' ' + m(a.bdt)).join(' · ') + (N.foreignBdt ? ' — foreign balances at the rate set in Settings; a balance held abroad belongs in line 9' : '')) : '') +
      row('8(f)(ii)', 'Savings certificates / deposit pension scheme (DPS)', m(N.dep)) + row('8(f)(iv)', 'Fixed deposit / term deposit (FDR)', m(N.fdr)) + row('8(f)(iii)', 'Loans given, and money others owe you', m(N.rec)) +
      (N.inv.length ? row('8(a)–(f)', 'Investments, at cost — put each where it belongs (business capital, land or flat, shares …)', m(N.invTot), N.inv.map(i => esc(i.name) + ' ' + m(i.amount)).join(' · ')) : '') +
      row('8(d)–(j)', 'Land, flat, motor vehicle, gold, furniture and electronics', FILL, 'Not kept in the app — write them at cost') + row(10, 'Total assets known to the app', m(N.assets), '', 't') +
      row('6(a)', 'Liabilities — institutional (credit card dues)', m(N.cardDue)) + row('6(b)', 'Liabilities — non-institutional (loans taken, money you owe others)', m(N.pay)) + row(5, 'Net wealth known to the app (assets − liabilities)', '<span class="big">' + m(N.net) + '</span>', '', 't'), ['Line', 'Item', 'Amount']) +
    '<p style="margin-top:12px"><b>Does it add up? (IT-10B lines 1 to 5)</b></p>' + tbl(row('1(a)', 'Income shown in the return (serial 11)', m(C.gross)) + row('1(b)', 'Tax exempted income (serial 26)', m(r.exemptTot)) + row('1(c)', 'Gifts received and other receipts', FILL) + row(2, 'Net wealth on ' + niceDate(P.date) + ' (last year’s return)', m(P.net), 'As the app works it out — use the figure of your last return if you filed one') +
      row(3, 'Sources of fund plus previous net wealth', m(r.fund)) + row('4(a)', 'Lifestyle expenses (IT-10BB, Step 6)', m(r.lifeTot)) + row(5, 'Net wealth expected on ' + niceDate(N.date) + ' (3 − 4)', m(r.expected), '', 't')) +
    (Math.abs(r.diff) >= 1 ? '<div class="tip">The assets and liabilities above come to ' + m(N.net) + ' — ' + m(Math.abs(r.diff)) + (r.diff > 0 ? ' more' : ' less') + ' than expected. Find the reason before you submit: a gift or loan received, an asset bought that the app does not keep, a loss, an opening balance entered during the year, or an expense not recorded.</div>' : '<div class="tip b">The assets and liabilities above agree with this figure.</div>'));

  x += sec(8, 'Before you submit', '', '<ul><li>Fill every orange “fill in” line from your own papers.</li><li>Check the head of each income source (Step 2) and the line of each expense (Step 6).</li><li>Add the assets the app does not keep (Step 7).</li><li>Pay the amount of serial 23, then submit and keep the acknowledgement.</li></ul>');
  return x + '<p class="foot">An estimate made from the entries recorded in Daily Hishab, to help fill in the return. It is not tax advice. Rates, limits and form numbers change — check the current National Board of Revenue rules, or ask a tax adviser, before filing.</p></div>';
}

// the report as a file that opens in any browser and prints as it is
export const taxReportFile = (r, body) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tax report — assessment year ' + r.ay + '</title><style>body{margin:0;padding:18px;background:#F3F5F8}.trp{max-width:820px;margin:0 auto}' + REPORT_CSS + '</style></head><body>' + body + '</body></html>';
