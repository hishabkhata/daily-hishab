// Daily Hishab — who is using this device (PIN), and which plan the book is on (Free with ads / Pro).
import { S, get, list, local, setLocal, setting, setSetting, flush } from './store.js';
import * as sync from './sync.js';
import { saveUser, setUser } from './actions.js';
import { lc } from './util.js';

const CFG = () => globalThis.DH_CONFIG || {};

// ---------------------------------------------------------------- PIN (never stored: only a salted, slow hash of it)
const b64 = buf => btoa(String.fromCharCode.apply(null, new Uint8Array(buf)));
export async function hashPin(pin, salt) {
  salt = salt || b64(crypto.getRandomValues(new Uint8Array(16)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('dh|' + salt), iterations: 60000 }, key, 256);
  return { s: salt, h: b64(bits) };
}
export const pinLen = role => (role === 'Admin' ? 5 : 6);
export function pinFormatError(role, p) {
  p = String(p || '');
  if (!/^\d+$/.test(p)) return 'The PIN must be digits only';
  if (p.length !== pinLen(role)) return (role === 'Admin' ? 'An Admin' : 'A staff') + ' PIN has exactly ' + pinLen(role) + ' digits';
  return '';
}
// The users who may unlock THIS device: with Google sign-in, the user(s) of that Google account; otherwise every active user.
export function candidates() {
  const users = list('usr').filter(u => u.st === 'Active' && u.pin), a = sync.account();
  if (!a) return users;
  const mine = users.filter(u => lc(u.email) === lc(a.email) || (u.owner && u.sub === a.sub));
  return mine.length || sync.isMember() ? mine : users.filter(u => u.owner);
}
export function lockInfo() { const f = local('pinFails') || { n: 0, until: 0 }; return { locked: f.until > Date.now(), minutes: Math.ceil((f.until - Date.now()) / 60000), fails: f.n }; }
// → {user} when the PIN opens the device, {wait:true} while more digits may follow, {error}
export async function tryPin(pin) {
  const li = lockInfo(); if (li.locked) return { error: 'Too many wrong PINs. Try again in ' + li.minutes + ' minute' + (li.minutes > 1 ? 's' : '') + '.' };
  const c = candidates(); if (!c.length) return { error: sync.account() ? 'This Google account is not a user of this book.' : 'No user is set up on this device.' };
  const max = Math.max.apply(null, c.map(u => pinLen(u.role)));
  for (const u of c) if (String(pin).length === pinLen(u.role) && (await hashPin(pin, u.pin.s)).h === u.pin.h) { setLocal('pinFails', undefined); startSession(u); return { user: u }; }
  if (String(pin).length < max) return { wait: true };
  const f = local('pinFails') || { n: 0, until: 0 }, n = f.n + 1, maxFails = CFG().PIN_MAX_FAILS || 5;
  setLocal('pinFails', n >= maxFails ? { n: 0, until: Date.now() + (CFG().PIN_LOCK_SECONDS || 900) * 1000 } : { n, until: 0 });
  return { error: n >= maxFails ? 'Too many wrong PINs. Locked for 15 minutes.' : 'Wrong PIN' };
}
export function startSession(u) { setLocal('session', { uid: u.id, mark: u.pin.h }); setUser({ id: u.id, name: u.name, role: u.role }); try { sessionStorage.setItem('dh_open', '1'); } catch (e) { /* private mode */ } }
export function endSession() { setLocal('session', undefined); setUser(null); }
// The signed-in user of this device, or null when the PIN is needed (first use, Logout, PIN changed, user removed).
export function sessionUser() {
  const s = local('session'); if (!s) return null;
  const u = get('usr', s.uid); if (!u || u.st !== 'Active' || !u.pin || u.pin.h !== s.mark) return null;
  if (CFG().STAY_SIGNED_IN === false && !sessionStorage.getItem('dh_open')) return null;
  setUser({ id: u.id, name: u.name, role: u.role }); return u;
}
// why a remembered device is asked for the PIN again (shown on the lock screen)
export function lockReason() { const s = local('session'); if (!s) return ''; const u = get('usr', s.uid); if (!u || u.st !== 'Active') return 'Your access was removed. Ask the owner.'; if (u.pin && u.pin.h !== s.mark) return 'Your PIN was changed — enter the new PIN once.'; return ''; }
export async function createOwner(name, pin) {
  const a = sync.account(), r = saveUser({ name, email: a ? a.email : '', sub: a ? a.sub : '', role: 'Admin', owner: 1, pin: await hashPin(pin) });
  if (r.ok) { startSession(r.user); const b = setting('book'); if (b && a) setSetting('book', Object.assign({}, b, { owner: { sub: a.sub, email: a.email } })); }
  return r;
}
export const me = () => { const s = local('session'); return s ? get('usr', s.uid) : null; };
export const isOwnerDevice = () => !sync.isMember();

// ---------------------------------------------------------------- plan
// 'pro' = a License Key is active for the owner's Google account (staff follow their owner through a signed stamp).
export function plan() {
  if (!sync.configured()) return 'pro';                     // no licence server set up: nothing is locked, no ads
  if (sync.isMember()) { const p = setting('plan'); return p && p.stamp && local('stampOk') === p.stamp ? 'pro' : 'free'; }
  const lic = local('lic'); return lic && lic.pro ? 'pro' : 'free';
}
export const needsKey = () => sync.configured() && CFG().FREE_PLAN === false && plan() === 'free';
export function inApp() {
  try {
    const ref = document.referrer || '', pkg = CFG().ANDROID_PACKAGE, tok = new URLSearchParams(location.search).get('twa');
    if ((ref.indexOf('android-app://') === 0 && (!pkg || ref.replace(/\/$/, '') === 'android-app://' + pkg)) || (CFG().APP_TOKEN && tok === CFG().APP_TOKEN)) localStorage.setItem('dh_inapp', '1');
    return localStorage.getItem('dh_inapp') === '1';
  } catch (e) { return false; }
}
// Free works only inside the Android app (where the ads are); Pro works everywhere.
export const freeBlocked = () => plan() === 'free' && sync.configured() && !!(CFG().ADS && CFG().ADS.FREE_APP_ONLY) && !!CFG().FREE_PLAN && !inApp();
export async function activate(key) {
  const r = await sync.registry('activate', { idToken: await sync.idToken(), licenseKey: key });
  if (!r.ok) return { error: r.error || 'The key could not be activated' };
  setLocal('lic', { pro: true, licenseId: r.licenseId, at: Date.now(), sub: sync.account().sub }); await flush();
  ensureStamp().catch(() => {});
  return { ok: true, note: r.note || '' };
}
// Owner (Pro): write the signed "Pro" stamp into the book so staff devices show no ads either.
export async function ensureStamp() {
  if (sync.isMember() || plan() !== 'pro' || !sync.configured() || !sync.account()) return;
  const book = setting('book'), cur = setting('plan'); if (!book || (cur && cur.book === book.id && cur.stamp)) return;
  const r = await sync.registry('stamp', { idToken: await sync.idToken(), bookId: book.id });
  if (r.ok && r.stamp) setSetting('plan', { book: book.id, stamp: r.stamp });
}
// Staff: ask the licence server whether the stamp in the book is genuine (typing one into the file does not work).
export async function checkStamp() {
  if (!sync.isMember() || !sync.configured()) return;
  const p = setting('plan'), book = setting('book'); if (!p || !p.stamp || !book) { setLocal('stampOk', undefined); return; }
  if (local('stampOk') === p.stamp && Date.now() - (local('stampAt') || 0) < 7 * 86400000) return;
  try { const r = await sync.registry('check', { bookId: book.id, stamp: p.stamp }); setLocal('stampOk', r.ok && r.pro ? p.stamp : undefined); setLocal('stampAt', Date.now()); } catch (e) { /* offline: keep what we knew */ }
}
