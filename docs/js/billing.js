// Daily Hishab — buying Pro with Google Play, inside the Android app (build 30).
//
// The Android app is a Trusted Web Activity: this same web app, opened by the app from Google Play. There, and only
// there, Chrome gives a page two things: the Digital Goods API (the product's price, the purchases of the phone's Play
// account) and the Payment Request API with the method "https://play.google.com/billing" (Google Play's own payment
// sheet). In a browser neither is there: service() is null and nothing of this file is shown.
//
// A purchase is not believed on the phone's word. Google Play hands the app a PURCHASE TOKEN; the app sends it to the
// Registry with the Google identity of the signed-in account; the Registry asks Google whether it is a real, paid
// purchase, writes the licence for that Google account and acknowledges the purchase (registry/Registry.gs, "play").
// So Pro belongs to the Google account, as with a License Key: every device of that account, and its staff.
import { local, setLocal, flush } from './store.js';
import * as sync from './sync.js';
import { plan, ensureStamp } from './account.js';

const CFG = () => globalThis.DH_CONFIG || {}, STORE = 'https://play.google.com/billing';
export const sku = () => String(CFG().PLAY_PRODUCT_ID || '').trim();
let svc = null, dead = false;
// Google Play is asked through the browser. If it does not answer — an old Chrome, a phone without Play services — the app goes on without it.
const within = (p, ms) => Promise.race([p, new Promise(res => setTimeout(() => res(undefined), ms))]);
// Google Play's service — null wherever the app was not opened by the Android app (or it was built without Play Billing)
export async function service() {
  if (svc) return svc;
  if (dead || !sku() || typeof window === 'undefined' || !('getDigitalGoodsService' in window) || !('PaymentRequest' in window)) return null;
  try { const r = await within(window.getDigitalGoodsService(STORE), 4000); if (r === undefined) dead = true;       // no answer: not asked again in this visit
    svc = r || null; } catch (e) { svc = null; }
  if (svc) { try { localStorage.setItem('dh_inapp', '1'); } catch (e) { /* private mode */ } }     // it exists only inside the Android app
  return svc;
}
// The Pro product as Google Play sells it to this user: its price in the user's own currency. → { id, title, price } | null
export async function product() {
  const s = await service(); if (!s) return null;
  try {
    const it = ((await within(s.getDetails([sku()]), 4000)) || [])[0]; if (!it) return null;
    let price = '';
    const fmt = disp => new Intl.NumberFormat(navigator.language || 'en', { style: 'currency', currency: it.price.currency, currencyDisplay: disp }).format(it.price.value);
    try { price = fmt('narrowSymbol'); } catch (e) { try { price = fmt('symbol'); } catch (e2) { price = it.price ? it.price.value + ' ' + it.price.currency : ''; } }     // ৳499.00
    return { id: it.itemId, title: it.title || '', price };
  } catch (e) { return null; }
}
// What the Registry may still change its mind about: keep the token and ask again at the next start
const LATER = ['PENDING', 'BUSY', 'PLAY_AUTH', 'PLAY_NOT_SET', 'RATE_LIMIT', 'IDENTITY'];
// One purchase token → the Registry. ok: this Google account is Pro (and the purchase is acknowledged to Google).
async function claim(token) {
  let r;
  try { r = await sync.registry('play', { idToken: await sync.idToken(), purchaseToken: token, productId: sku() }); }
  catch (e) { return { ok: false, later: true, error: 'The licence server could not be reached. Check the internet connection.' }; }
  r = r || { ok: false, error: 'No answer from the licence server' };
  if (r.ok) {
    setLocal('lic', { pro: true, licenseId: r.licenseId, at: Date.now(), sub: sync.account().sub, via: 'play' });
    setLocal('playTodo', r.acknowledged === false ? token : undefined);      // not acknowledged yet: come back with it
    await flush(); ensureStamp().catch(() => {});
  } else r.later = LATER.indexOf(r.code) >= 0;
  return r;
}
// Purchases the phone's Play account already has — after a reinstall, on a new phone, or one that could not be confirmed
// when it was made — are claimed for the signed-in Google account. → { ok } | { ok:false, error, pending }
export async function restore() {
  if (!sync.account() || sync.isMember()) return { ok: false };
  // a purchase that is still waiting to be confirmed needs no Google Play to be claimed: its token is kept on the device
  const s = await service(); if (!s && !local('playTodo')) return { ok: false };
  let owned = []; if (s) { try { owned = (await within(s.listPurchases(), 6000)) || []; } catch (e) { owned = []; } }
  const todo = local('playTodo'), tokens = owned.filter(p => p.itemId === sku()).map(p => p.purchaseToken);
  if (todo && tokens.indexOf(todo) < 0) tokens.push(todo);
  let last = { ok: false };
  for (const tk of tokens) {
    last = await claim(tk); if (last.ok) return { ok: true, restored: true };
    if (tk === todo && !last.later) setLocal('playTodo', undefined);        // refused for good: stop asking
  }
  return last;
}
// When the app is opened: a Free account inside the Android app whose Play account owns Pro gets it back by itself;
// and a purchase that still waits for its acknowledgement is finished. → true when the plan changed to Pro
export async function autoRestore() {
  if (!sync.configured() || !sync.account() || sync.isMember()) return false;
  const was = plan(); if (was === 'pro' && !local('playTodo')) return false;
  const r = await restore(); return !!r.ok && was !== 'pro';
}
// BUY: Google Play's payment sheet. → { ok } | { cancelled } | { pending, error } | { error }
export async function buy() {
  const s = await service(); if (!s) return { error: 'Google Play is not available here. Open Daily Hishab from the Android app.' };
  if (!sync.account()) return { error: 'Sign in with Google first' };
  let resp;
  try {
    // "total" is required by the browser and ignored by Google Play: the price is the one set in Play Console
    resp = await new PaymentRequest([{ supportedMethods: STORE, data: { sku: sku() } }], { total: { label: 'Total', amount: { currency: 'USD', value: '0' } } }).show();
  } catch (e) {
    // closed without paying — or Google Play says "you already own this": then it only has to be claimed
    const r = await restore(); if (r.ok) return { ok: true, restored: true };
    return r.pending ? { pending: true, error: r.error } : r.error && r.code ? { error: r.error } : { cancelled: true };
  }
  const token = resp && resp.details && resp.details.purchaseToken;
  if (!token) { try { await resp.complete('fail'); } catch (e) { /* ignore */ } return { error: 'Google Play did not return a purchase. Nothing was charged.' }; }
  setLocal('playTodo', token); await flush();                                 // paid: from here on it is never forgotten
  const r = await claim(token);
  try { await resp.complete(r.ok ? 'success' : 'fail'); } catch (e) { /* the sheet is closed already */ }
  if (r.ok) return { ok: true };
  if (r.pending) return { pending: true, error: r.error };
  if (!r.later) { setLocal('playTodo', undefined); return { error: r.error || 'The purchase could not be confirmed.' }; }
  return { error: (r.error || 'The purchase could not be confirmed yet.') + ' Your payment is not lost: Daily Hishab tries again each time it is opened, and Google Play refunds by itself a purchase that is not confirmed within three days.' };
}
