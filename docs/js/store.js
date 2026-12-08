// Daily Hishab — the book in memory, saved on the device (IndexedDB), and the rule for merging two copies.
//
// The book is a set of collections; each holds records by id. Every record carries `u` (when it last changed).
// A deleted record stays as a small marker {id, u, d:1} so the deletion reaches the other devices.
// Merging two copies = for each record keep the one changed last. Balances are never stored (see ledger.js),
// so two devices adding entries at the same time can never leave a wrong balance behind.
import { derive } from './ledger.js';

export const COLLS = ['tx', 'acc', 'ppl', 'cat', 'prj', 'inv', 'dep', 'fdr', 'loan', 'shop', 'shopb', 'emi', 'usr', 'set'];
export const FORMAT = 'daily-hishab-book';
const empty = () => { const B = {}; COLLS.forEach(c => { B[c] = {}; }); return B; };

export const S = { B: empty(), rev: 0, lastU: 0, local: {}, ready: false };
let io = null, dirty = new Map(), kvDirty = new Map(), flushTimer = null, emitQueued = false, cacheD = null, cacheRev = -1, inBatch = 0;
const listeners = [];

export function on(fn) { listeners.push(fn); }
function emit() {
  if (inBatch || emitQueued) return; emitQueued = true;
  Promise.resolve().then(() => { emitQueued = false; listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } }); });
}
function nextU() { const t = Date.now(); S.lastU = t > S.lastU ? t : S.lastU + 1; return S.lastU; }
function mark(coll, rec) { dirty.set(coll + '/' + rec.id, rec); if (!flushTimer) flushTimer = setTimeout(flush, 30); }
function touched(localChange) { S.rev++; if (localChange) setLocal('unsynced', (S.local.unsynced || 0) + 1); emit(); }

export function getD() { if (cacheRev !== S.rev) { cacheD = derive(S.B); cacheRev = S.rev; } return cacheD; }
export const get = (coll, id) => { const r = S.B[coll][id]; return r && !r.d ? r : null; };
export function list(coll) { const o = S.B[coll], out = []; for (const k in o) if (!o[k].d) out.push(o[k]); return out; }
export const setting = (key, dflt) => { const r = S.B.set[key]; return r && !r.d && r.v !== undefined ? r.v : dflt; };

export function put(coll, rec) { rec.u = nextU(); S.B[coll][rec.id] = rec; mark(coll, rec); touched(true); return rec; }
export function patch(coll, id, fields) { const r = S.B[coll][id]; if (!r || r.d) return null; return put(coll, Object.assign({}, r, fields)); }
export function remove(coll, id) { if (!S.B[coll][id]) return; put(coll, { id, d: 1 }); }
export const setSetting = (key, v) => put('set', { id: key, v });
// Several changes shown and saved as one.
export function batch(fn) { inBatch++; try { return fn(); } finally { inBatch--; emit(); } }

// ---- merging a copy from Google Drive (or another device) into this one
// returns {pulled: records taken from the other copy, push: true when this device has something the other lacks}
// The rule itself, on two plain copies: `mine` takes every record of `theirs` that changed later.
export function mergeData(mine, theirs, onTake) {
  let pulled = 0, push = false;
  COLLS.forEach(c => {
    const m = mine[c] || (mine[c] = {}), t = (theirs && theirs[c]) || {};
    for (const id in t) {
      const r = t[id], l = m[id];
      if (!r || typeof r.u !== 'number') continue;
      if (!l || r.u > l.u) { m[id] = r; pulled++; if (onTake) onTake(c, r); }
      else if (l.u > r.u) push = true;
    }
    if (!push) for (const id in m) if (!t[id]) { push = true; break; }
  });
  return { pulled, push };
}
export function merge(data) {
  const res = mergeData(S.B, data, (c, r) => { mark(c, r); if (r.u > S.lastU) S.lastU = r.u; });
  if (res.pulled) touched(false);
  return res;
}
export function snapshot() {
  const book = S.B.set.book && S.B.set.book.v;
  return { format: FORMAT, v: 1, exported: new Date().toISOString(), bookId: (book && book.id) || '', data: S.B };
}
export const isSnapshot = o => !!o && o.format === FORMAT && !!o.data && typeof o.data === 'object';
// Replace the book with a backup. Everything in the backup becomes "newest"; anything not in it is deleted.
// `keep` collections (the users, with their PINs) are left as they are.
export function restore(snap, keep = ['usr']) {
  batch(() => COLLS.forEach(c => {
    if (keep.indexOf(c) >= 0) return;
    const src = snap.data[c] || {}, mine = S.B[c];
    for (const id in mine) if (!src[id] && !mine[id].d && !(c === 'set' && id === 'book')) put(c, { id, d: 1 });
    for (const id in src) { if (c === 'set' && id === 'book') continue; put(c, Object.assign({}, src[id])); }
  }));
}

// ---- this device only (never synced): sign-in, session, sync marks, preferences
export function setLocal(k, v) { if (v === undefined) delete S.local[k]; else S.local[k] = v; kvDirty.set(k, v); if (!flushTimer) flushTimer = setTimeout(flush, 30); }
export const local = (k, dflt) => (S.local[k] === undefined ? dflt : S.local[k]);

export async function flush() {
  clearTimeout(flushTimer); flushTimer = null;
  if (!io) { dirty = new Map(); kvDirty = new Map(); return; }
  const items = Array.from(dirty.entries()), kv = Array.from(kvDirty.entries()); dirty = new Map(); kvDirty = new Map();
  try { if (items.length) await io.saveRecs(items); if (kv.length) await io.kvSet(kv); }
  catch (e) { console.error('save failed', e); items.forEach(i => { if (!dirty.has(i[0])) dirty.set(i[0], i[1]); }); kv.forEach(i => { if (!kvDirty.has(i[0])) kvDirty.set(i[0], i[1]); }); }
}
// Forget the book on this device (Logout of a staff device, or "erase this device").
export async function wipe(keepLocal = []) {
  const kept = {}; keepLocal.forEach(k => { if (S.local[k] !== undefined) kept[k] = S.local[k]; });
  S.B = empty(); S.rev++; dirty = new Map(); kvDirty = new Map(); S.local = {};
  if (io) await io.clearAll();
  Object.keys(kept).forEach(k => setLocal(k, kept[k]));
  emit();
}

// ---- storage on the device
function idb(name) {
  let db;
  const open = () => new Promise((res, rej) => {
    const rq = indexedDB.open(name, 1);
    rq.onupgradeneeded = () => { rq.result.createObjectStore('rec'); rq.result.createObjectStore('kv'); };
    rq.onsuccess = () => { db = rq.result; res(); }; rq.onerror = () => rej(rq.error);
  });
  const tx = (store, mode, fn) => new Promise((res, rej) => { const t = db.transaction(store, mode); const out = fn(t.objectStore(store)); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = t.onabort = () => rej(t.error); });
  return {
    open,
    loadAll: () => new Promise((res, rej) => {                 // everything in four bulk reads (much faster than walking a cursor)
      const t = db.transaction(['rec', 'kv']), out = {}, get = (st, m, k) => { const rq = t.objectStore(st)[m](); rq.onsuccess = () => { out[k] = rq.result; }; };
      get('rec', 'getAll', 'recs'); get('rec', 'getAllKeys', 'recKeys'); get('kv', 'getAll', 'kvs'); get('kv', 'getAllKeys', 'kvKeys');
      t.oncomplete = () => { const kv = {}; out.kvKeys.forEach((k, i) => { kv[k] = out.kvs[i]; }); res({ recs: out.recKeys.map((k, i) => [k, out.recs[i]]), kv }); };
      t.onerror = t.onabort = () => rej(t.error);
    }),
    saveRecs: items => tx('rec', 'readwrite', st => { items.forEach(i => st.put(i[1], i[0])); }),
    kvSet: items => tx('kv', 'readwrite', st => { items.forEach(([k, v]) => { if (v === undefined) st.delete(k); else st.put(v, k); }); }),
    clearAll: async () => { await tx('rec', 'readwrite', st => { st.clear(); }); await tx('kv', 'readwrite', st => { st.clear(); }); }
  };
}
// Open the device storage and load the book. With no IndexedDB (tests) the book lives in memory only.
export async function openStore(name = 'daily-hishab') {
  S.B = empty(); S.local = {}; S.rev++; dirty = new Map();
  if (typeof indexedDB === 'undefined') { io = null; S.ready = true; return; }
  io = idb(name); await io.open();
  const all = await io.loadAll();
  all.recs.forEach(([key, rec]) => { const i = key.indexOf('/'), c = key.slice(0, i); if (S.B[c]) { S.B[c][rec.id] = rec; if (rec.u > S.lastU) S.lastU = rec.u; } });
  S.local = all.kv; S.ready = true; S.rev++;
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
export const hasBook = () => !!(S.B.set.book && !S.B.set.book.d);
