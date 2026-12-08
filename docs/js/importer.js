// Daily Hishab — bring a v3 book (the Google Sheet) into the new app.
//   readXlsx(arrayBuffer)  → {SheetName: [ {Header: value, …}, … ]}   (the Excel download / export of the old book)
//   convertV3(sheets)      → {data, report}   the same book in the new format, plus what was found
// Old entries refer to accounts, people and categories by NAME and keep rates and part-payments inside the notes;
// here they become ids and proper fields. Balances are not copied: they are worked out again from the entries and
// compared with what the old sheet showed (report.diffs).
import { num, r2, str, lc, uid, today, pad } from './util.js';
import { derive, isLive, INV_TYPES, accCur as accCurOf, rateOf } from './ledger.js';
import { COLLS } from './store.js';

// ------------------------------------------------------------------ a small .xlsx reader (no library)
async function inflate(bytes) {
  const ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter();
  w.write(bytes); w.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}
async function unzip(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), dec = new TextDecoder();
  let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This is not an Excel (.xlsx) file');
  const n = dv.getUint16(e + 10, true), files = {}; let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    const lnl = dv.getUint16(off + 26, true), lel = dv.getUint16(off + 28, true), start = off + 30 + lnl + lel;
    files[name] = { method, data: u8.subarray(start, start + csize) };
    p += 46 + nl + el + cl;
  }
  return { names: Object.keys(files), text: async name => { const f = files[name]; if (!f) return ''; return dec.decode(f.method === 0 ? f.data : await inflate(f.data)); } };
}
const xmlText = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
const colNo = ref => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + (c - 64); } return n - 1; };
export async function readXlsx(buf) {
  const zip = await unzip(buf), shared = [];
  const ss = await zip.text('xl/sharedStrings.xml');
  ss.replace(/<si>([\s\S]*?)<\/si>/g, (m, body) => { let s = ''; body.replace(/<t[^>]*>([\s\S]*?)<\/t>/g, (m2, t) => { s += xmlText(t); return ''; }); shared.push(s); return ''; });
  const rels = {}; (await zip.text('xl/_rels/workbook.xml.rels')).replace(/<Relationship\b[^>]*>/g, m => { const id = /Id="([^"]+)"/.exec(m), t = /Target="([^"]+)"/.exec(m); if (id && t) rels[id[1]] = t[1].replace(/^\/?(xl\/)?/, 'xl/'); return ''; });
  const out = {}, sheets = [];
  (await zip.text('xl/workbook.xml')).replace(/<sheet\b[^>]*>/g, m => { const nm = /name="([^"]+)"/.exec(m), id = /r:id="([^"]+)"/.exec(m); if (nm && id) sheets.push([xmlText(nm[1]), rels[id[1]]]); return ''; });
  for (const [name, path] of sheets) {
    const xml = await zip.text(path), rows = [];
    xml.replace(/<row\b[^>]*>([\s\S]*?)<\/row>/g, (m, body) => {
      const row = [];
      body.replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, (m2, attr, inner) => {
        const r = /r="([A-Z]+)\d+"/.exec(attr), t = /t="([^"]+)"/.exec(attr), i = r ? colNo(r[1]) : row.length; let v = '';
        if (inner) {
          const mv = /<v>([\s\S]*?)<\/v>/.exec(inner), type = t ? t[1] : 'n';
          if (type === 's') v = shared[+(mv ? mv[1] : 0)] || '';
          else if (type === 'inlineStr') { v = ''; inner.replace(/<t[^>]*>([\s\S]*?)<\/t>/g, (m3, x) => { v += xmlText(x); return ''; }); }
          else if (type === 'b') v = !!(mv && mv[1] === '1');
          else if (type === 'str' || type === 'e') v = mv ? xmlText(mv[1]) : '';
          else v = mv ? Number(mv[1]) : '';
        }
        row[i] = v; return '';
      });
      rows.push(row); return '';
    });
    const head = (rows[0] || []).map(h => str(h));
    out[name] = rows.slice(1).map(r => { const o = {}; let has = false; head.forEach((h, i) => { if (!h) return; const v = r[i] === undefined ? '' : r[i]; if (v !== '') has = true; o[h] = v; }); return has ? o : null; }).filter(Boolean);
  }
  return out;
}

// ------------------------------------------------------------------ old notes → fields
const serialDate = n => { const d = new Date(Math.round((n - 25569) * 86400000)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
const dateOf = v => { if (typeof v === 'number') return serialDate(v); const s = str(v); const m = /^(\d{4}-\d{2}-\d{2})/.exec(s); return m ? m[1] : ''; };
const timeOf = v => (typeof v === 'number' ? new Date(Math.round((v - 25569) * 86400000)).toISOString() : str(v));
const bool = v => v === true || String(v).toUpperCase() === 'TRUE';
function splitNotes(notes) {
  const s = String(notes || ''), hist = []; let out = '', i = 0;
  while (i < s.length) {
    const k = s.indexOf('[EDITED', i); if (k < 0) { out += s.slice(i); break; }
    out += s.slice(i, k); const j = k + 7;
    if (s.charAt(j) === '{') {
      let depth = 0, inStr = false, escp = false, m = j;
      for (; m < s.length; m++) { const c = s.charAt(m); if (inStr) { if (escp) escp = false; else if (c === '\\') escp = true; else if (c === '"') inStr = false; continue; } if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) break; } }
      if (m < s.length && s.charAt(m + 1) === ']') { try { hist.push(JSON.parse(s.slice(j, m + 1))); } catch (e) { /* ignore */ } i = m + 2; continue; }
    }
    const close = s.indexOf(']', k); if (close < 0) { out += s.slice(k); break; }
    hist.push({ legacy: s.slice(k + 1, close) }); i = close + 1;
  }
  return { user: out.replace(/\s+/g, ' ').trim(), history: hist };
}
const FX_RE = /\b([A-Z]{3}):\s*[^\d\s@]{0,3}\s*([\d.]+)\s*@\s*৳?\s*([\d.]+)/;
const parseFx = u => { const m = FX_RE.exec(String(u || '')); return m ? { c: m[1], a: num(m[2]), r: num(m[3]) } : null; };
const PAID_RE = /^Paid:\s*৳?\s*([\d.]+),\s*Credit:\s*৳?\s*[\d.]+\s*(\|\s*)?/;
function parseTransfer(u) {
  u = String(u || ''); const r = { to: '', rate: 0, from: '', toCur: '', recv: null, rest: '' };
  if (u.indexOf('To: ') !== 0) return r;
  const segs = u.split(' | '); r.to = segs[0].substring(4).trim();
  const mr = /Rate:\s*([\d.]+)/.exec(u); if (mr) r.rate = num(mr[1]);
  const md = /\b([A-Z]{3})→([A-Z]{3})\b/.exec(u); if (md) { r.from = md[1]; r.toCur = md[2]; }
  const mv = /Recv:\s*([\d.]+)/.exec(u); if (mv) r.recv = num(mv[1]);
  r.rest = segs.slice(1).filter(s => !/^(Rate: |Recv: |[A-Z]{3}→[A-Z]{3}$)/.test(s)).join(' | ');
  return r;
}
const SPECIAL_CATS = ['transfer', 'loan', 'deposit', 'fdr', 'fdr interest', 'settlement', 'opening balance'];

// ------------------------------------------------------------------ the conversion
export function convertV3(sheets, opts = {}) {
  const B = {}; COLLS.forEach(c => { B[c] = {}; });
  const rows = n => sheets[n] || [], warn = [], now = Date.now(); let seq = 0;
  const add = (coll, rec) => { rec.u = now + (seq++ % 1000); B[coll][rec.id] = rec; return rec; };
  const need = ['Transactions', 'Accounts', 'Categories'].filter(n => !sheets[n]);
  if (need.length) throw new Error('This file is not a Daily Hishab book (missing sheet: ' + need.join(', ') + ')');

  // settings
  const set = {}; rows('Settings').forEach(r => { set[str(r.Key)] = r.Value; });
  let cur = []; try { cur = JSON.parse(set.Currencies || '[]'); } catch (e) { cur = []; }
  if (!Array.isArray(cur) || !cur.length) cur = [{ code: 'USD', symbol: '$', name: 'US Dollar', rate: num(set.UsdRate) || 120 }];
  add('set', { id: 'currencies', v: cur.map(c => ({ code: String(c.code).toUpperCase(), symbol: c.symbol || c.code, name: c.name || c.code, rate: num(c.rate) })) });
  let tax = {}; try { tax = JSON.parse(set.TaxSettings || '{}') || {}; } catch (e) { tax = {}; }
  add('set', { id: 'tax', v: tax });

  // master data, with look-ups by old id and by name
  const key = {}, look = (coll, v) => (key[coll] || {})[lc(v)] || '', reg = (coll, id, ...names) => { key[coll] = key[coll] || {}; names.concat([id]).forEach(n => { if (str(n) && !key[coll][lc(n)]) key[coll][lc(n)] = id; }); };
  const newId = (coll, raw, p) => { let id = str(raw); if (!id || B[coll][id]) id = uid(p); return id; };
  rows('Accounts').forEach(r => { const id = newId('acc', r.ID, 'A'); add('acc', { id, name: str(r.Name), type: str(r.Type) || 'bank', cur: str(r.Currency).toUpperCase() || 'BDT', icon: str(r.Icon), color: str(r.Color) || '#2563EB', st: str(r.Status) || 'Active', limit: num(r.CreditLimit) || '', sday: parseInt(r.StatementDay, 10) || '', dday: parseInt(r.DueDay, 10) || '' }); reg('acc', id, r.Name, r.ID); });
  rows('People').forEach(r => { const id = newId('ppl', r.ID, 'P'); add('ppl', { id, name: str(r.Name), type: str(r.Type) || 'Individual', contact: str(r.Contact), color: str(r.Color) || '#4F46E5', st: str(r.Status) || 'Active' }); reg('ppl', id, r.Name, r.ID); });
  rows('Projects').forEach(r => { const id = newId('prj', r.ID, 'J'); add('prj', { id, name: str(r.Name), type: str(r.Type) || 'General', st: str(r.Status) || 'Active', investment: num(r.Investment) }); reg('prj', id, r.Name, r.ID); });
  rows('Investments').forEach(r => { const id = newId('inv', r.ID, 'I'); add('inv', { id, name: str(r.Name), gain: 0, st: str(r.Status) || 'Active', _value: num(r.CurrentValue) }); reg('inv', id, r.Name, r.ID); });
  const catKey = {}, ck = (type, parent, name) => type + '|' + lc(parent) + '|' + lc(name);
  rows('Categories').filter(r => !str(r.Parent)).forEach(r => { const id = newId('cat', r.ID, 'C'), type = r.Type === 'income' ? 'income' : 'expense'; add('cat', { id, name: str(r.Name), type, parent: '', budget: num(r.Budget), color: str(r.Color) || '#6B7280' }); catKey[ck(type, '', r.Name)] = id; });
  rows('Categories').filter(r => str(r.Parent)).forEach(r => { const type = r.Type === 'income' ? 'income' : 'expense', par = catKey[ck(type, '', r.Parent)]; if (!par) { warn.push('Sub-category "' + r.Name + '" has no parent "' + r.Parent + '" — skipped'); return; } const id = newId('cat', r.ID, 'C'); add('cat', { id, name: str(r.Name), type, parent: par, budget: num(r.Budget), color: str(r.Color) || '#6B7280' }); catKey[ck(type, r.Parent, r.Name)] = id; });
  const want = { acc: (n) => add('acc', { id: uid('A'), name: n, type: 'bank', cur: 'BDT', icon: '🏦', color: '#6B7280', st: 'Inactive', limit: '', sday: '', dday: '' }),
    ppl: n => add('ppl', { id: uid('P'), name: n, type: 'Individual', contact: '', color: '#6B7280', st: 'Active' }), prj: n => add('prj', { id: uid('J'), name: n, type: 'General', st: 'Active', investment: 0 }), inv: n => add('inv', { id: uid('I'), name: n, gain: 0, st: 'Active', _value: null }) };
  const ref = (coll, v) => { v = str(v); if (!v) return ''; let id = look(coll, v); if (!id) { id = want[coll](v).id; reg(coll, id, v); warn.push('"' + v + '" was used by entries but was missing from the list — added again'); } return id; };
  const catRef = (name, type) => { name = str(name); if (!name) return ''; const other = type === 'income' ? 'expense' : 'income'; let id = catKey[ck(type, '', name)] || catKey[ck(other, '', name)]; if (!id) { id = add('cat', { id: uid('C'), name, type, parent: '', budget: 0, color: '#6B7280' }).id; catKey[ck(type, '', name)] = id; } return id; };
  const subRef = (catId, name) => { name = str(name); const c = B.cat[catId]; if (!name || !c) return ''; let id = catKey[ck(c.type, c.name, name)]; if (!id) { id = add('cat', { id: uid('C'), name, type: c.type, parent: catId, budget: 0, color: c.color }).id; catKey[ck(c.type, c.name, name)] = id; } return id; };
  const stdRate = c => { const x = B.set.currencies.v.find(k => k.code === c); return x ? num(x.rate) : 0; };

  // entries
  const txRows = rows('Transactions').filter(r => str(r.ID)), liveFeeCount = {};
  txRows.forEach(r => { if (String(r.ID).indexOf('FEE') === 0 && str(r.LinkedTo) && r.Status !== 'Reversed' && r.Status !== 'EditInternal') liveFeeCount[r.LinkedTo] = (liveFeeCount[r.LinkedTo] || 0) + 1; });
  let skipped = 0;
  txRows.forEach(r => {
    const oid = String(r.ID), status = str(r.Status), sn = splitNotes(r.Notes), un = sn.user, type = str(r.Type);
    if (status === 'EditInternal' || (status === 'Reversed' && (un.indexOf('Reversal of') === 0 || oid.indexOf('REV') === 0))) { skipped++; return; }
    const isFee = oid.indexOf('FEE') === 0 && !!str(r.LinkedTo), isEmi = /^EM[IF]/.test(oid);
    let id = oid; if (isFee && status !== 'Reversed' && liveFeeCount[r.LinkedTo] === 1) id = 'F' + r.LinkedTo;
    if (B.tx[id]) id = uid('T');
    const amount = num(r.Amount), abs = Math.abs(amount), acc = type === 'add_receivable' || type === 'add_payable' || type === 'settlement' ? '' : ref('acc', r.Account), ac = acc ? B.acc[acc].cur : 'BDT';
    const t = { id, date: dateOf(r.Date) || today(), desc: str(r.Description), type, cat: '', sub: '', acc, amt: amount, person: ref('ppl', r.Person), prj: ref('prj', r.Project), inv: '', note: un, ref: str(r.Reference), link: str(r.LinkedTo),
      st: status === 'Reversed' ? 'R' : '', by: str(r.CreatedBy), at: timeOf(r.CreatedAt) };
    if (status === 'Edited') t.edited = 1;
    if (sn.history.length) t.hist = sn.history.map(h => (h.legacy ? { at: '', by: '', reason: h.legacy } : { at: h.date || '', by: h.by || '', reason: h.reason || '', prev: h.prev ? { amt: h.prev.Amount, date: h.prev.Date, desc: h.prev.Description, note: h.prev.Notes } : undefined }));
    if (isFee) t.kind = 'fee'; else if (isEmi) t.kind = 'emi';
    if (INV_TYPES.indexOf(type) >= 0) t.inv = ref('inv', str(r.Investment) || str(r.Category));
    else if (str(r.Category) && lc(r.Category) !== lc(type) && lc(r.Category) !== lc(type).replace(/_/g, ' ') && SPECIAL_CATS.indexOf(lc(r.Category)) < 0) { t.cat = catRef(r.Category, amount > 0 && type !== 'expense' && type !== 'credit_purchase' ? 'income' : 'expense'); t.sub = subRef(t.cat, r.SubCategory); }
    if (num(r.ServiceFee) > 0) { t.fee = r2(r.ServiceFee); t.feeCat = catRef(str(r.FeeCategory) || 'Bank & Transfer Charges', 'expense'); }
    if (type === 'transfer') {
      const tr = parseTransfer(un), to = ref('acc', tr.to), tc = to ? B.acc[to].cur : 'BDT';
      t.to = to; t.note = tr.rest;
      if (ac !== 'BDT') { const rt = ac !== tc && tr.rate > 0 ? tr.rate : stdRate(ac) || 1; t.fx = { c: ac, a: abs, r: rt }; t.amt = -r2(abs * rt); }
      if (ac !== tc && tr.rate > 0) t.rate = tr.rate;
      t.recv = tr.recv !== null ? tr.recv : tr.rate > 0 ? (tr.from === 'BDT' && tr.toCur && tr.toCur !== 'BDT' ? r2(abs / tr.rate) : r2(abs * tr.rate)) : abs;
    } else {
      let fx = parseFx(un);
      if (fx && ac !== 'BDT' && fx.c !== ac) fx = null;                      // a note in another currency than the wallet: the amount is wallet units
      if (fx) { t.fx = fx; t.note = un.replace(FX_RE, '').replace(/^\s*\|\s*|\s*\|\s*$/g, '').trim(); }
      else if (ac !== 'BDT' && amount !== 0) { const rt = stdRate(ac) || 1; t.fx = { c: ac, a: abs, r: rt }; t.amt = r2(amount * rt); }
      if (type === 'credit_purchase') { const m = PAID_RE.exec(un) || /Paid:\s*৳?\s*([\d.]+)/.exec(un); t.paid = Math.min(m ? num(m[1]) : 0, abs); t.note = t.note.replace(PAID_RE, '').trim(); if (!(t.paid > 0)) t.acc = ''; }
      if (type === 'settlement') { const m = /Netted\s+([\d.]+)/.exec(un); t.net = m ? num(m[1]) : 0; }
      if (type === 'deposit_withdrawal') { const m = /Principal:\s*([\d.]+)/.exec(un); if (m) { t.principal = num(m[1]); t.note = ''; } }
    }
    if (oid.indexOf('SHP') === 0) { const m = /Shopping (B[A-Za-z0-9]+)/.exec(un); if (m) t.batch = m[1]; }
    add('tx', t);
  });

  // deposits, FDR, loans (their status comes from their entries; very old rows without one keep the stored status)
  const creator = {}; Object.keys(B.tx).forEach(k => { const t = B.tx[k]; if (t.link && (t.type === 'new_deposit' || t.type === 'new_fdr')) creator[t.link] = t; });
  [['Deposits', 'dep'], ['FDR', 'fdr']].forEach(p => rows(p[0]).forEach(r => { const id = str(r.ID); if (!id) return; const cr = creator[id];
    add(p[1], { id, name: str(r.Name), bank: str(r.Bank), principal: cr ? Math.abs(num(cr.amt)) : num(r.Principal), rate: num(r.Rate), opened: dateOf(r.Opened), maturity: dateOf(r.Maturity), st: cr ? undefined : str(r.Status) || 'Active' }); }));
  rows('Loans').forEach(r => { const id = str(r.ID); if (!id) return; add('loan', { id, name: str(r.Name), type: r.Type === 'received' ? 'received' : 'given', person: ref('ppl', r.Person), amount: num(r.Amount), date: dateOf(r.Date), due: dateOf(r.DueDate), rate: num(r.Rate) }); });

  // shopping list and EMI plans
  rows('ShoppingItems').forEach(r => { const id = str(r.ID); if (!id) return; const cat = str(r.Category) ? catRef(r.Category, 'expense') : '';
    add('shop', { id, name: str(r.ItemName), note: str(r.Notes), qty: str(r.Quantity), price: num(r.ActualPrice) || '', cat, sub: subRef(cat, r.SubCategory), checked: bool(r.Checked), sort: num(r.SortOrder), st: r.Status === 'PURCHASED' ? 'P' : '',
      batch: r.Status === 'PURCHASED' ? str(r.BatchID) : '', txn: str(r.LinkedExpenseTxnId), date: dateOf(r.PurchaseDate), priceBdt: num(r.PriceBdt) || num(r.ActualPrice), paidBdt: num(r.PaidAmount), disc: num(r.Discount), purchasedAt: timeOf(r.PurchasedAt), by: str(r.CreatedBy), at: timeOf(r.CreatedAt) }); });
  rows('ShoppingBatches').forEach(r => { const id = str(r.BatchID); if (!id || (r.Status !== 'COMPLETE' && r.Status !== 'PARTIAL')) return;
    add('shopb', { id, date: dateOf(r.PurchaseDate), type: str(r.PurchaseType), acc: look('acc', r.Account), person: look('ppl', r.Person), count: num(r.ItemCount), total: num(r.Total), paid: num(r.Paid), due: num(r.Due), note: str(r.Notes), cur: str(r.Currency) || 'BDT', rate: num(r.Rate) || 1,
      fee: num(r.Fee), feeBdt: num(r.FeeBdt), prj: look('prj', r.Project), ref: str(r.Reference), disc: num(r.Discount), dType: str(r.DiscountType), dVal: num(r.DiscountValue), emi: str(r.EmiPlanId), by: str(r.CreatedBy), at: timeOf(r.CreatedAt) }); });
  rows('EmiPlans').forEach(r => { const id = str(r.PlanID); if (!id) return; let items = []; try { items = JSON.parse(r.ItemsJson || '[]'); } catch (e) { items = []; }
    add('emi', { id, acc: look('acc', r.Account), desc: str(r.Description), txns: str(r.LinkedTxnIds).split(',').filter(Boolean), batch: str(r.BatchID), date: dateOf(r.PurchaseDate), first: dateOf(r.FirstBillDate), day: parseInt(r.BillDay, 10) || 0, months: parseInt(r.Months, 10),
      principal: num(r.Principal), rate: num(r.AnnualRate), inst: num(r.Installment), fee: num(r.ProcessingFee), feeTxn: str(r.FeeTxnId), intCat: catRef(str(r.InterestCategory) || 'Bank & Transfer Charges', 'expense'), st: str(r.Status) || 'Active', closed: dateOf(r.ClosedDate),
      items: items.map(x => ({ name: x.name, principal: num(x.principal), txn: x.txnId || x.txn || '' })), warn: str(r.Warning), by: str(r.CreatedBy) }); });

  // compare the balances worked out from the entries with what the old sheet showed
  let D = derive(B); const diffs = [];
  rows('Accounts').forEach(r => { const id = look('acc', r.ID) || look('acc', r.Name), was = r2(r.Balance), is = r2(D.acc[id]); if (Math.abs(was - is) > 0.005) diffs.push({ kind: 'acc', id, name: str(r.Name), was, is }); });
  rows('People').forEach(r => { const id = look('ppl', r.Name), d = D.ppl[id]; if (!d) return; if (Math.abs(r2(r.Receivable) - d.recv) > 0.005) diffs.push({ kind: 'recv', id, name: str(r.Name), was: r2(r.Receivable), is: d.recv }); if (Math.abs(r2(r.Payable) - d.pay) > 0.005) diffs.push({ kind: 'pay', id, name: str(r.Name), was: r2(r.Payable), is: d.pay }); });
  if (opts.matchBalances) {
    diffs.filter(x => x.kind === 'acc').forEach(x => { const c = accCurOf(B, x.id), delta = r2(x.was - x.is), rt = rateOf(B, c) || 1;
      add('tx', { id: uid('T'), date: today(), desc: 'Import adjustment — ' + x.name, type: 'adjustment', cat: '', sub: '', acc: x.id, amt: c === 'BDT' ? delta : r2(delta * rt), fx: c === 'BDT' ? undefined : { c, a: Math.abs(delta), r: rt },
        person: '', prj: '', inv: '', note: 'Matches the balance shown in the old app (' + x.was + ')', ref: '', link: '', st: '', by: 'import', at: new Date().toISOString() }); x.adjusted = true; });
    D = derive(B);
  }
  Object.keys(B.inv).forEach(id => { const v = B.inv[id]; if (v._value !== null && v._value !== undefined) v.gain = r2(v._value - D.inv[id].cap); delete v._value; });
  const count = c => Object.keys(B[c]).length;
  return { data: B, report: { entries: count('tx'), live: Object.keys(B.tx).filter(k => isLive(B.tx[k])).length, skipped, accounts: count('acc'), people: count('ppl'), categories: count('cat'), projects: count('prj'), shopping: count('shop'), emi: count('emi'), diffs, warnings: warn } };
}
