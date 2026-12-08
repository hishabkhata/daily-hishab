// Daily Hishab — credit cards: limits, the monthly bill, and EMI (instalment) plans.
//
//  • A card purchase is an expense of the FULL price on the purchase day and raises the card debt by the full price.
//  • An EMI plan is a repayment schedule of that debt: each month one instalment is billed. Interest is posted once
//    on each bill date with a fixed id, so two devices can never post it twice.
//  • The bill:  what was billed up to the last statement day − what has been paid since = payable this month.
//               what is billed between the last and the next statement day           = payable next month.
//    Paying the card (a transfer into it) lowers "payable this month" at once; anything paid beyond it lowers next month.
import { num, r2, pad } from './util.js';
import { accMoves } from './ledger.js';

export const EMI_MONTHS = [3, 6, 9, 12, 18, 24, 36];
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const mk = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
const parse = s => { const p = String(s).split('-'); return { y: +p[0], m: +p[1], d: +p[2] }; };
// the date in the month k months after (y, m), on `day` (clamped to that month's last day)
export function monthDay(y, m, k, day) { const t = y * 12 + (m - 1) + k, Y = Math.floor(t / 12), M = (t % 12) + 1; return mk(Y, M, Math.min(day, dim(Y, M))); }
// first bill after a purchase: the next statement day if the card has one, else one month later
export function firstBill(purchaseDate, statementDay) {
  const p = parse(purchaseDate), sd = parseInt(statementDay, 10);
  if (sd >= 1 && sd <= 31) { const same = monthDay(p.y, p.m, 0, sd); return { date: same > purchaseDate ? same : monthDay(p.y, p.m, 1, sd), day: sd }; }
  return { date: monthDay(p.y, p.m, 1, p.d), day: p.d };
}
// reducing balance; 0% = equal instalments
export function installment(principal, months, annualRate) {
  const r = num(annualRate) / 1200;
  if (!(r > 0)) return r2(principal / months);
  const f = Math.pow(1 + r, months);
  return r2(principal * r * f / (f - 1));
}
export function schedule(plan) {
  const P = r2(plan.principal), n = parseInt(plan.months, 10), r = num(plan.rate) / 1200, emi = installment(P, n, plan.rate), out = [];
  const f = parse(plan.first), day = parseInt(plan.day, 10) || f.d; let bal = P;
  for (let k = 1; k <= n; k++) {
    const interest = r > 0 ? r2(bal * r) : 0, principal = k === n ? bal : r2(Math.min(bal, emi - interest));
    bal = r2(bal - principal);
    out.push({ k, date: k === 1 ? plan.first : monthDay(f.y, f.m, k - 1, day), principal, interest, amount: r2(principal + interest) });
  }
  return out;
}
// where a plan stands on `today`
export function emiState(plan, today) {
  const s = schedule(plan), st = plan.st || 'Active', cutoff = st === 'Closed' ? (plan.closed || today) : today;
  const billed = st === 'Cancelled' ? 0 : s.filter(x => x.date <= cutoff).length;
  const future = st === 'Active' || st === 'Completed' ? s.slice(billed) : [];
  const tot = (a, k) => r2(a.reduce((t, x) => t + x[k], 0)), next = future[0] || null, month = today.slice(0, 7);
  const thisMonth = st === 'Cancelled' ? [] : s.filter(x => x.date.slice(0, 7) === month && x.date <= cutoff);
  return { schedule: s, billed, months: s.length, unbilledPrincipal: tot(future, 'principal'), remainingAmount: tot(future, 'amount'),
    nextDate: next ? next.date : '', nextAmount: next ? next.amount : 0, lastDate: s.length ? s[s.length - 1].date : '',
    thisMonthAmount: tot(thisMonth, 'amount'), totalInterest: tot(s, 'interest'), totalPayable: tot(s, 'amount'), done: st === 'Active' && billed >= s.length };
}
export function validTerms(t) {
  const months = parseInt(t.months, 10), rate = num(t.rate), fee = num(t.fee);
  if (!(months >= 2 && months <= 60)) return 'Choose 2 to 60 months';
  if (!(rate >= 0 && rate <= 60)) return 'Interest must be between 0% and 60% a year';
  if (!(fee >= 0 && fee <= 1e7)) return 'Enter a valid processing fee';
  return '';
}

// EMI principal of this card that is NOT yet billed on date X
function unbilledAt(plans, X) {
  let u = 0;
  plans.forEach(p => {
    const st = p.st || 'Active';
    if (st === 'Cancelled' || p.date > X) return;
    if (st === 'Closed' && X >= (p.closed || X)) return;      // closed early: the rest became payable that day
    schedule(p).forEach(x => { if (x.date > X) u += x.principal; });
  });
  return r2(u);
}

// The bill of one card. moves = [{date, amt}] in the card's currency (− spent, + paid/refunded).
export function cardBill(card, moves, plans, today) {
  const sd = parseInt(card.sday, 10), dd = parseInt(card.dday, 10), T = parse(today);
  let last, next;
  if (sd >= 1 && sd <= 31) {
    const cur = monthDay(T.y, T.m, 0, sd);
    if (cur <= today) { last = cur; next = monthDay(T.y, T.m, 1, sd); } else { last = monthDay(T.y, T.m, -1, sd); next = cur; }
  } else { last = monthDay(T.y, T.m, -1, 31); next = monthDay(T.y, T.m, 0, 31); }   // no statement day: calendar months
  const dueOf = s => { if (!(dd >= 1 && dd <= 31)) return ''; const p = parse(s), a = monthDay(p.y, p.m, 0, dd); return a > s ? a : monthDay(p.y, p.m, 1, dd); };
  const debitsTo = X => r2(moves.reduce((t, m) => t + (m.amt < 0 && m.date <= X ? -m.amt : 0), 0));
  const creditsIn = (a, b) => r2(moves.reduce((t, m) => t + (m.amt > 0 && m.date > a && m.date <= b ? m.amt : 0), 0));
  const billedTo = X => r2(debitsTo(X) - unbilledAt(plans, X));
  const owedLast = r2(billedTo(last) - creditsIn('', last));
  const statement = Math.max(0, owedLast);                       // the bill made on the last statement day
  const paid = creditsIn(last, today);                           // paid since then
  const remaining = r2(Math.max(0, statement - paid));
  let futureInterest = 0;                                        // interest of instalments that will be billed before the next statement
  plans.forEach(p => { if ((p.st || 'Active') === 'Active') schedule(p).forEach(x => { if (x.date > today && x.date <= next) futureInterest += x.interest; }); });
  const newCharges = r2(billedTo(next) - billedTo(last) + futureInterest);
  const credit = r2(Math.max(0, paid - statement) + Math.max(0, -owedLast));
  const due = dueOf(last);
  return { lastStatement: last, nextStatement: next, statement: r2(statement), paid, remaining, due, overdue: remaining > 0 && !!due && due < today,
    next: r2(Math.max(0, newCharges - credit)), nextDue: dueOf(next), hasStatementDay: sd >= 1 && sd <= 31 };
}

// Everything the card screens show.
export function cardOverview(B, D, today) {
  const month = today.slice(0, 7), movesBy = {};
  D.live.forEach(t => accMoves(B, t).forEach(m => { const a = B.acc[m[0]]; if (a && a.type === 'cc') (movesBy[m[0]] = movesBy[m[0]] || []).push({ date: t.date, amt: m[1], id: t.id }); }));
  const allPlans = Object.keys(B.emi).map(k => B.emi[k]).filter(p => !p.d);
  return Object.keys(B.acc).map(k => B.acc[k]).filter(a => !a.d && a.type === 'cc' && a.st !== 'Inactive').map(c => {
    const bal = D.acc[c.id] || 0, outstanding = r2(Math.max(0, -bal)), limit = num(c.limit), mine = allPlans.filter(p => p.acc === c.id), moves = movesBy[c.id] || [];
    let unbilled = 0, thisMonth = 0, emiRemaining = 0, active = 0;
    const plans = mine.map(p => {
      const st = emiState(p, today), status = p.st || 'Active';
      if (status === 'Active') { unbilled += st.unbilledPrincipal; emiRemaining += st.remainingAmount; active++; }
      if (status !== 'Cancelled') thisMonth += st.thisMonthAmount;
      return { id: p.id, desc: p.desc, status, warn: p.warn || '', date: p.date, principal: num(p.principal), months: st.months, billed: st.billed, inst: num(p.inst), rate: num(p.rate),
        fee: num(p.fee), totalInterest: st.totalInterest, totalPayable: st.totalPayable, remaining: st.remainingAmount, unbilled: st.unbilledPrincipal,
        nextDate: st.nextDate, nextAmount: st.nextAmount, lastDate: st.lastDate, first: p.first, closed: p.closed || '',
        items: (p.items || []).map(x => ({ name: x.name, principal: x.principal, monthly: p.principal ? r2(x.principal / num(p.principal) * num(p.inst)) : 0 })),
        canDelete: status === 'Active' && st.billed === 0, txns: p.txns || [] };
    }).sort((a, b) => { const o = { Active: 0, Closed: 1, Completed: 2, Cancelled: 3 }; return (o[a.status] - o[b.status]) || (a.date < b.date ? 1 : -1); });
    const paidThisMonth = r2(moves.reduce((t, m) => t + (m.amt > 0 && m.date.slice(0, 7) === month ? m.amt : 0), 0));
    return { id: c.id, name: c.name, balance: bal, outstanding, limit: limit || 0, available: limit > 0 ? r2(limit - outstanding) : null,
      usedPct: limit > 0 ? Math.min(100, Math.round(outstanding / limit * 100)) : null, unbilledEmi: r2(unbilled),
      payableNow: r2(Math.max(0, outstanding - unbilled)), thisMonthEmi: r2(thisMonth), emiRemaining: r2(emiRemaining), activePlans: active, paidThisMonth,
      bill: cardBill(c, moves, mine, today), plans };
  });
}
