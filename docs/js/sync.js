// Daily Hishab — Google sign-in, sync with the user's own Google Drive, backups, and sharing with staff.
//
// The book lives on the device. One copy of it is kept as a file in the owner's Google Drive (scope drive.file:
// the app can only see files it created or the user picked — never the rest of the Drive). Sync = read that file
// if it changed, merge (store.merge), write it back if this device has something new. No server of ours holds data.
// The only server is the small Registry (registry/Registry.gs): it swaps Google's sign-in code for tokens (the
// client secret must not be in a web page), refreshes them, and checks License Keys.
import { S, local, setLocal, merge, snapshot, isSnapshot, restore, flush, hasBook, on } from './store.js';
import { today } from './util.js';

const CFG = () => globalThis.DH_CONFIG || {};
export const configured = () => !!(CFG().GOOGLE_CLIENT_ID && CFG().REGISTRY_URL);
const SCOPE = 'openid email profile https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
const BOOK_MIME = 'application/json';

export const state = { status: 'off', error: '', busy: false };   // off | signin | idle | syncing | offline | error | revoked
const subs = []; export const onState = f => subs.push(f);
function set(status, error) { state.status = status; state.error = error || ''; subs.forEach(f => { try { f(state); } catch (e) { console.error(e); } }); }
export const account = () => local('auth') || null;
export const isMember = () => !!local('member');
class AppError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

// ---------------------------------------------------------------- the Registry (token broker + licences)
export async function registry(action, body) {
  const r = await fetch(CFG().REGISTRY_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action }, body || {})), redirect: 'follow' });
  if (!r.ok) throw new AppError('SERVER', 'The server could not be reached (' + r.status + ')');
  return r.json();
}

// ---------------------------------------------------------------- sign-in (a normal redirect to Google and back; no pop-up)
const b64u = buf => btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');
export async function signIn(extra) {
  if (!configured()) throw new AppError('CONFIG', 'Google sign-in is not set up yet (config.js)');
  const verifier = b64u(crypto.getRandomValues(new Uint8Array(32))), st = b64u(crypto.getRandomValues(new Uint8Array(12)));
  const challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  localStorage.setItem('dh_oauth', JSON.stringify({ verifier, st, extra: extra || null, at: Date.now() }));
  const p = new URLSearchParams({ client_id: CFG().GOOGLE_CLIENT_ID, redirect_uri: redirectUri(), response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent',
    include_granted_scopes: 'true', state: st, code_challenge: challenge, code_challenge_method: 'S256' });
  const a = account(); if (a && a.email) p.set('login_hint', a.email);
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + p.toString());
}
// Called once when the app starts: are we coming back from Google?  → {signedIn, extra} | {error} | null
export async function finishSignIn() {
  const q = new URLSearchParams(location.search), code = q.get('code'), st = q.get('state'), gerr = q.get('error');
  if (!code && !gerr) return null;
  let saved = null; try { saved = JSON.parse(localStorage.getItem('dh_oauth') || 'null'); } catch (e) { saved = null; }
  localStorage.removeItem('dh_oauth');
  history.replaceState(null, '', location.pathname + location.hash);
  if (gerr) return { error: gerr === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google sign-in failed: ' + gerr };
  if (!saved || saved.st !== st || Date.now() - saved.at > 15 * 60000) return { error: 'The sign-in took too long or was started elsewhere. Please try again.' };
  let r;
  try { r = await registry('token', { code, verifier: saved.verifier, redirect: redirectUri() }); } catch (e) { return { error: e.message }; }
  if (!r || !r.ok) return { error: (r && r.error) || 'Google sign-in could not be completed' };
  const prev = local('account');
  if (prev && prev !== r.user.sub && hasBook()) return { error: 'This device holds the book of another Google account. Log out first (Settings → Logout).' };
  if (!r.refresh_token && !(account() && account().refresh)) return { error: 'Google did not allow the app to stay signed in. Please try again and tick the Google Drive box.' };
  setLocal('auth', { sub: r.user.sub, email: r.user.email, name: r.user.name || '', picture: r.user.picture || '', refresh: r.refresh_token || account().refresh, access: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000, idToken: r.id_token || '' });
  setLocal('account', r.user.sub);
  if (r.license) setLocal('lic', Object.assign({ at: Date.now(), sub: r.user.sub }, r.license));
  if (r.scope && r.scope.indexOf('drive.file') < 0) return { error: 'Google Drive access was not ticked, so the book cannot be saved to your Drive. Please sign in again and allow it.', signedIn: true };
  await flush();
  return { signedIn: true, extra: saved.extra };
}
let refreshing = null;
export async function accessToken(force) {
  const a = account(); if (!a || !a.refresh) throw new AppError('SIGNIN', 'Sign in with Google');
  if (!force && a.access && a.exp > Date.now()) return a.access;
  if (!refreshing) refreshing = (async () => {
    const r = await registry('refresh', { refresh_token: a.refresh });
    if (!r.ok) { if (r.code === 'INVALID_GRANT') { setLocal('auth', Object.assign({}, a, { access: '', exp: 0, expired: true })); throw new AppError('SIGNIN', 'Google asks you to sign in again'); } throw new AppError('SERVER', r.error || 'Could not refresh the Google session'); }
    setLocal('auth', Object.assign({}, a, { access: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000, idToken: r.id_token || a.idToken, expired: false }));
    if (r.license) setLocal('lic', Object.assign({ at: Date.now(), sub: a.sub }, r.license));
    return r.access_token;
  })().finally(() => { refreshing = null; });
  return refreshing;
}
export async function idToken() { await accessToken(true); return account().idToken; }

// ---------------------------------------------------------------- Google Drive
async function g(method, url, opt = {}) {
  for (let i = 0; i < 2; i++) {
    const tok = await accessToken(i > 0), headers = Object.assign({ Authorization: 'Bearer ' + tok }, opt.headers || {});
    let body = opt.body; if (opt.json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opt.json); }
    const r = await fetch(url, { method, headers, body });
    if (r.status === 401 && i === 0) continue;
    if (!r.ok) { let m = ''; try { m = (await r.json()).error.message; } catch (e) { m = r.statusText; } throw new AppError(r.status === 404 ? 'NOT_FOUND' : r.status === 403 ? 'FORBIDDEN' : 'DRIVE', m || 'Google Drive error ' + r.status); }
    return opt.raw ? r : r.status === 204 ? null : r.json();
  }
}
const q = s => encodeURIComponent(s);
const listFiles = (query, fields, extra) => g('GET', API + '/files?q=' + q(query) + '&fields=' + q('files(' + fields + ')') + '&pageSize=200&spaces=drive' + (extra || '')).then(r => r.files || []);
const fileMeta = id => g('GET', API + '/files/' + id + '?fields=' + q('id,name,md5Checksum,modifiedTime,trashed,ownedByMe,size') + '&supportsAllDrives=true');
const download = id => g('GET', API + '/files/' + id + '?alt=media', { raw: true }).then(r => r.json());
async function createFile(name, mime, appProperties, content, parent) {
  const meta = { name, mimeType: mime, appProperties }; if (parent) meta.parents = [parent];
  if (content === undefined) return g('POST', API + '/files?fields=id', { json: meta });
  const bnd = 'dh' + Date.now(), body = '--' + bnd + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + bnd + '\r\nContent-Type: ' + mime + '\r\n\r\n' + content + '\r\n--' + bnd + '--';
  return g('POST', UP + '/files?uploadType=multipart&fields=id,md5Checksum,size', { body, headers: { 'Content-Type': 'multipart/related; boundary=' + bnd } });
}
const updateFile = (id, content) => g('PATCH', UP + '/files/' + id + '?uploadType=media&fields=id,md5Checksum,size&supportsAllDrives=true', { body: content, headers: { 'Content-Type': BOOK_MIME } });
const bookId = () => (S.B.set.book && S.B.set.book.v && S.B.set.book.v.id) || '';

// ---------------------------------------------------------------- sync
let again = false, timer = null;
export function scheduleSync(ms = 2500) { if (!configured() || !account()) return; clearTimeout(timer); timer = setTimeout(() => syncNow(), ms); }
// Look in Drive for this account's own book (used right after sign-in on a new device).  → fileId | ''
export async function findOwnBook() {
  const f = await listFiles("appProperties has { key='dh' and value='book' } and trashed=false and 'me' in owners", 'id,name,modifiedTime', '&orderBy=modifiedTime%20desc');
  return f.length ? f[0].id : '';
}
export async function syncNow() {
  if (!configured()) { set('off'); return { off: true }; }
  if (!account()) { set('signin'); return { signin: true }; }
  if (state.busy) { again = true; return { queued: true }; }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { set('offline'); return { offline: true }; }
  state.busy = true; set('syncing');
  try {
    let id = local('bookFile');
    if (!id) {
      id = await findOwnBook();
      if (!id) {
        if (!hasBook()) { set('idle'); return { nobook: true }; }
        const made = await createFile('Daily Hishab — ' + account().email + '.dhbook.json', BOOK_MIME, { dh: 'book', book: bookId() }, JSON.stringify(snapshot()));
        id = made.id; setLocal('bookMd5', made.md5Checksum); setLocal('unsynced', 0);
      }
      setLocal('bookFile', id);
    }
    let pulled = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      const m = await fileMeta(id);
      if (m.trashed) throw new AppError('TRASHED', 'Your book file is in the Google Drive trash. Restore it from the trash, then sync again.');
      let push = (local('unsynced') || 0) > 0;
      if (m.md5Checksum !== local('bookMd5')) {
        const remote = await download(id);
        if (!isSnapshot(remote)) throw new AppError('BAD_FILE', 'The book file in Google Drive cannot be read.');
        const hadBook = hasBook(), res = merge(remote.data); pulled += res.pulled; push = push || (hadBook && res.push);
        setLocal('bookMd5', m.md5Checksum);
      }
      if (!push) break;
      const mark = local('unsynced') || 0, up = await updateFile(id, JSON.stringify(snapshot()));
      setLocal('bookMd5', up.md5Checksum);
      if ((local('unsynced') || 0) === mark) { setLocal('unsynced', 0); break; }      // nothing was entered while uploading
    }
    setLocal('lastSync', Date.now());
    if (!isMember()) autoBackup().catch(e => console.warn('backup', e));
    set('idle'); return { ok: true, pulled };
  } catch (e) {
    if (e.code === 'SIGNIN') set('signin', e.message);
    else if (e.code === 'NOT_FOUND' || e.code === 'FORBIDDEN') { if (isMember()) set('revoked', 'Your access to this book was removed.'); else { setLocal('bookFile', undefined); setLocal('bookMd5', undefined); setLocal('unsynced', 1); set('error', 'The book file was not found in Google Drive. It will be saved again.'); scheduleSync(4000); } }
    else if (e instanceof TypeError || (typeof navigator !== 'undefined' && navigator.onLine === false)) set('offline');
    else set('error', e.message);
    return { error: e.message, code: e.code };
  } finally { state.busy = false; if (again) { again = false; scheduleSync(500); } }
}
// Start the automatic sync: after each change, when the app comes back to the front, when the connection returns, every 5 minutes.
export function startAutoSync() {
  if (!configured()) return;
  let lastMark = local('unsynced') || 0;
  on(() => { const m = local('unsynced') || 0; if (m && m !== lastMark) { lastMark = m; scheduleSync(); } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(300); });
  window.addEventListener('online', () => scheduleSync(300));
  setInterval(() => { if (document.visibilityState === 'visible') scheduleSync(0); }, 5 * 60000);
  scheduleSync(200);
}

// ---------------------------------------------------------------- backups (files in "Daily Hishab Backups" in the owner's Drive)
async function backupFolder() {
  let id = local('backupFolder');
  if (id) { try { const m = await fileMeta(id); if (!m.trashed) return id; } catch (e) { /* look again */ } }
  const f = await listFiles("appProperties has { key='dh' and value='backups' } and trashed=false and mimeType='application/vnd.google-apps.folder'", 'id');
  id = f.length ? f[0].id : (await createFile('Daily Hishab Backups', 'application/vnd.google-apps.folder', { dh: 'backups' })).id;
  setLocal('backupFolder', id); return id;
}
export const dailyKeep = () => { const n = (CFG().BACKUP || {}).DAILY_KEEP; return n == null ? 30 : Math.max(0, Number(n) || 0); };
export const listBackups = () => listFiles("appProperties has { key='dh' and value='backup' } and trashed=false", 'id,name,size,createdTime,appProperties', '&orderBy=createdTime%20desc');
const KIND_LABEL = { daily: 'Daily', monthly: 'Monthly', manual: 'Manual', auto: 'Before change' };
export async function backupNow(kind = 'manual', label) {
  const folder = await backupFolder(), text = JSON.stringify(snapshot()), bytes = new TextEncoder().encode(text).length, d = new Date();
  const name = 'Daily Hishab backup — ' + today() + ' ' + String(d.getHours()).padStart(2, '0') + '-' + String(d.getMinutes()).padStart(2, '0') + ' (' + (label || KIND_LABEL[kind] || kind) + ').json';
  const f = await createFile(name, BOOK_MIME, { dh: 'backup', kind, book: bookId(), day: today() }, text, folder);
  if (Number(f.size) !== bytes) { await g('DELETE', API + '/files/' + f.id).catch(() => {}); throw new AppError('VERIFY', 'The backup could not be verified and was discarded. Try again.'); }
  await prune().catch(e => console.warn('prune', e));          // older backups go only after a verified new one exists
  return { id: f.id, name };
}
async function prune() {
  const keep = Object.assign({ daily: 30, monthly: 12, manual: 30, auto: 10 }, { daily: (CFG().BACKUP || {}).DAILY_KEEP, monthly: (CFG().BACKUP || {}).MONTHLY_KEEP, manual: (CFG().BACKUP || {}).MANUAL_KEEP }), seen = {};
  for (const f of await listBackups()) { const k = (f.appProperties && f.appProperties.kind) || 'manual'; seen[k] = (seen[k] || 0) + 1; if (seen[k] > (keep[k] == null ? 30 : Math.max(0, Number(keep[k]) || 0))) await g('DELETE', API + '/files/' + f.id).catch(() => {}); }
}
async function autoBackup() {
  if (!hasBook() || local('lastBackupDay') === today()) return;
  // One automatic backup a day. Each is a "daily" one, so after a new one is saved and verified prune() leaves the newest 30
  // (BACKUP.DAILY_KEEP) and deletes the oldest. (Until build 8 the first one of a month was kept apart as "monthly";
  // those already in Drive are left alone, up to BACKUP.MONTHLY_KEEP of them.)
  const all = await listBackups(), day = today(), mine = all.filter(f => f.appProperties && (f.appProperties.kind === 'daily' || f.appProperties.kind === 'monthly'));
  if (!mine.some(f => f.appProperties.day === day)) await backupNow('daily');
  setLocal('lastBackupDay', day);
}
export async function readBackup(id) { const snap = await download(id); if (!isSnapshot(snap)) throw new AppError('BAD_FILE', 'This backup cannot be read.'); return snap; }
// Restore = verify the backup, keep a safety copy of today's data, replace the book, sync.
export async function restoreBackup(id) {
  const snap = await readBackup(id);
  await backupNow('auto', 'Before restore');
  restore(snap); await flush(); scheduleSync(100);
  return { ok: true };
}

// ---------------------------------------------------------------- staff: share the book file with another Google account
export async function shareWith(email) {
  const id = local('bookFile'); if (!id) throw new AppError('NOSYNC', 'Sync the book with Google Drive first.');
  const p = await g('POST', API + '/files/' + id + '/permissions?sendNotificationEmail=false&fields=id', { json: { type: 'user', role: 'writer', emailAddress: email } });
  return { permId: p.id, link: redirectUri() + '?join=' + id };
}
export async function unshare(permId) { const id = local('bookFile'); if (id && permId) await g('DELETE', API + '/files/' + id + '/permissions/' + permId).catch(e => { if (e.code !== 'NOT_FOUND') throw e; }); }
export const joinLink = () => (local('bookFile') ? redirectUri() + '?join=' + local('bookFile') : '');
// A staff device opens the owner's book. Google only lets the app see a shared file after the user picks it once.
export async function joinBook(fileId) {
  try { const m = await fileMeta(fileId); if (m.ownedByMe) throw new AppError('OWN', 'This link opens your own book — you are its owner.'); }
  catch (e) { if (e.code !== 'NOT_FOUND' && e.code !== 'FORBIDDEN') throw e; await pickFile(fileId); }
  setLocal('bookFile', fileId); setLocal('member', true); setLocal('bookMd5', undefined);
  const r = await syncNow(); if (r.error) { setLocal('bookFile', undefined); setLocal('member', undefined); throw new AppError(r.code || 'JOIN', r.error); }
  return { ok: true };
}
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new AppError('NET', 'Could not load Google\'s file picker')); document.head.appendChild(s); }); }
async function pickFile(fileId) {
  if (!CFG().GOOGLE_API_KEY) throw new AppError('CONFIG', 'Opening a shared book needs GOOGLE_API_KEY in config.js');
  if (!globalThis.gapi) await loadScript('https://apis.google.com/js/api.js');
  await new Promise(res => globalThis.gapi.load('picker', res));
  const tok = await accessToken(), P = globalThis.google.picker;
  return new Promise((res, rej) => {
    const view = new P.DocsView(P.ViewId.DOCS).setMimeTypes(BOOK_MIME).setOwnedByMe(false); if (view.setFileIds) view.setFileIds(fileId);
    const b = new P.PickerBuilder().addView(view).setOAuthToken(tok).setDeveloperKey(CFG().GOOGLE_API_KEY).setTitle('Choose the Daily Hishab book that was shared with you')
      .setCallback(d => { if (d.action === P.Action.PICKED) { d.docs.some(x => x.id === fileId) ? res() : rej(new AppError('PICK', 'That is not the book from your invitation link.')); } else if (d.action === P.Action.CANCEL) rej(new AppError('PICK', 'No book was chosen.')); });
    if (CFG().GOOGLE_APP_ID) b.setAppId(CFG().GOOGLE_APP_ID);
    b.build().setVisible(true);
  });
}

// ---------------------------------------------------------------- the old (v3) book in Google Drive
export const findOldBooks = () => listFiles("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false and name contains 'Daily Hishab'", 'id,name,modifiedTime', '&orderBy=modifiedTime%20desc');
export const exportOldBook = id => g('GET', API + '/files/' + id + '/export?mimeType=' + q('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), { raw: true }).then(r => r.arrayBuffer());

export function signOutLocal() { setLocal('auth', undefined); set(configured() ? 'signin' : 'off'); }
