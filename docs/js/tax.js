// Daily Hishab — Bangladesh income tax (estimate). y = the year an income year starts (July y – June y+1).
import { money } from './util.js';

export const curFYStart = (d = new Date()) => (d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1);
export const fyLabel = y => 'FY ' + y + '-' + String(y + 1).slice(-2) + ' (AY ' + (y + 1) + '-' + String(y + 2).slice(-2) + ')';
export const fyRange = y => ({ from: y + '-07-01', to: (y + 1) + '-06-30' });

export function taxRegime(y) {
  const ay = 'AY ' + (y + 1) + '-' + String(y + 2).slice(-2);
  if (y >= 2025) {
    const r = { th: { general: 375000, female: 425000, disabled: 500000, third: 500000, freedom: 525000, july: 525000 }, minTax: () => 5000,
      slabs: [[300000, .10], [400000, .15], [500000, .20], [2000000, .25], [Infinity, .30]],
      note: ay + ': ৳3,75,000 tax-free (general); slabs 10/15/20/25/30%; flat minimum tax ৳5,000.' };
    if (y >= 2026) { r.slabs = [[300000, .10], [400000, .15], [500000, .20], [2000000, .25], [26425000, .30], [Infinity, .35]]; r.note += ' Budget 2026-27 adds a 35% slab for income above ~৳3 crore — verify against the final Finance Act.'; }
    return r;
  }
  const minTax = loc => (loc === 'dhaka_ctg' ? 5000 : loc === 'other_city' ? 4000 : 3000);
  if (y >= 2023) return { th: { general: 350000, female: 400000, disabled: 475000, third: 475000, freedom: 500000, july: 350000 }, minTax,
    slabs: [[100000, .05], [400000, .10], [500000, .15], [500000, .20], [2000000, .25], [Infinity, .30]],
    note: ay + ': ৳3,50,000 tax-free (general); slabs 5/10/15/20/25/30%; minimum tax ৳5,000/4,000/3,000 by location.' };
  return { th: { general: 300000, female: 350000, disabled: 450000, third: 450000, freedom: 475000, july: 300000 }, minTax,
    slabs: [[100000, .05], [300000, .10], [400000, .15], [500000, .20], [Infinity, .25]], note: 'Older year — rates are approximate.' };
}

// p = {gender:'male'|'female'|'third'|'freedom'|'july', age, loc, disabled}
export function calcTax(income, y, p, eligibleInv) {
  const R = taxRegime(y); let th = R.th.general;
  if (p.gender === 'female' || p.age >= 65) th = Math.max(th, R.th.female);
  if (p.gender === 'third') th = Math.max(th, R.th.third);
  if (p.disabled) th = Math.max(th, R.th.disabled);
  if (p.gender === 'freedom') th = Math.max(th, R.th.freedom);
  if (p.gender === 'july') th = Math.max(th, R.th.july);
  const res = { threshold: th, slabs: [], grossTax: 0, rebate: 0, netTax: 0, minTax: 0, payable: 0, note: R.note, rebateCap: 0 };
  let rem = Math.max(0, income - th), used = th;
  R.slabs.forEach(s => {
    if (rem <= 0) return;
    const a = Math.min(rem, s[0]), tax = a * s[1];
    res.grossTax += tax;
    res.slabs.push({ label: s[0] === Infinity ? 'Above ' + money(used) : 'Next ' + money(s[0]), amount: a, rate: Math.round(s[1] * 100) + '%', tax });
    rem -= a; used += a;
  });
  res.rebateCap = Math.min(income * 0.03, eligibleInv * 0.15, 1000000);
  res.rebate = Math.min(res.rebateCap, res.grossTax);
  res.netTax = Math.max(0, res.grossTax - res.rebate);
  if (income > th) res.minTax = R.minTax(p.loc);
  res.payable = income > th ? Math.max(res.netTax, res.minTax) : 0;
  return res;
}
