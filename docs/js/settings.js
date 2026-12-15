// Daily Hishab — Settings: profile & PIN, Google sync, plan, users & staff, currencies, backups, import from v3.
import { S, get, list, local, snapshot, isSnapshot, restore, flush, wipe } from './store.js';
import * as A from './actions.js';
import * as Acc from './account.js';
import * as sync from './sync.js';
import * as ads from './ads.js';
import * as Billing from './billing.js';
import { pages, acts, inputs, h, sheet, ask, form, toast, render, kv, menu, $, ic, ico, avatar, choose } from './ui.js';
import { currencies, typeLabel, isLive } from './ledger.js';
import { readXlsx, convertV3 } from './importer.js';
import { num, today, niceDate, parseAmount, byDateDesc, MAIN } from './util.js';
import { nm } from './pages.js';

const CFG = () => globalThis.DH_CONFIG || {};
const card = (title, body) => '<div class="card"><h3><span>' + title + '</span></h3>' + body + '</div>';
const ago = t => { if (!t) return 'never'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : niceDate(new Date(t).toISOString().slice(0, 10)); };
export const syncText = () => ({ off: 'On this device only', signin: 'Sign in needed', idle: 'Saved to Google Drive', syncing: 'Syncing…', offline: 'Offline — saved on this device', error: 'Sync problem', revoked: 'Access removed' }[sync.state.status] || '');

pages.settings = { title: 'Settings', leave() { bkOpen = false; }, render() {
  const u = Acc.me() || {}, a = sync.account(), admin = A.isAdmin(), owner = Acc.isOwnerDevice(), pl = Acc.plan(), conf = sync.configured();
  let x = card('You', '<div style="display:flex;gap:14px;align-items:center;margin-bottom:14px"><button class="avw" data-a="setPhoto" aria-label="Change your profile picture">' + avatar(u, 'xl') + '<span class="cam">' + ic('camera', 15) + '</span></button><div style="min-width:0"><b style="font-size:16px">' + h(u.name || '') + '</b><div class="sm mut">' + h(u.role === 'Admin' ? (u.owner ? 'Owner · Admin' : 'Admin') : 'Staff · Accountant') + (a ? ' · ' + h(a.email) : '') + '</div></div></div>' +
    '<div class="bar" style="margin:0"><button class="btn" data-a="setPhoto">' + (u.pic ? 'Change photo' : 'Add photo') + '</button>' + (u.pic ? '<button class="btn" data-a="delPhoto">Remove photo</button>' : '') + '<button class="btn" data-a="setName">Change name</button><button class="btn" data-a="setPin">Change PIN</button><button class="btn" data-a="lockNow">Lock now</button></div>');
  // Appearance: closed, it shows only the colours in use; "Change" opens the palette
  const cur = THEMES().find(t => t[0] === theme()) || THEMES()[0], swi = (t, cls) => '<i class="swi' + (cls || '') + '" style="background:' + (t[5] ? 'linear-gradient(90deg,' + t[3][0] + ' 50%,' + t[4] + ' 50%)' : 'linear-gradient(90deg,' + t[3].join(',') + ')') + '">' + (t[5] ? '<b style="background:' + t[5] + '"></b>' : '') + '</i>';
  if (cur) x += card('Appearance', '<button class="acsel" data-a="themeOpen" aria-expanded="' + themeOpen + '">' + swi(cur, ' lg') + '<span class="m"><b>' + h(cur[1]) + '</b><small>' + h(cur[2]) + ' · kept on this device</small></span><span class="chg">' + (themeOpen ? 'Close' : 'Change') + ic('chev', 14, 2.4) + '</span></button>' +
    (themeOpen ? '<div style="margin-top:14px">' + THEME_GROUPS.map(g => '<div class="fl">' + g + '</div><div class="sw">' + THEMES().filter(t => t[2] === g).map(t => '<button data-a="theme" data-t="' + t[0] + '" class="' + (cur[0] === t[0] ? 'on' : '') + '" aria-pressed="' + (cur[0] === t[0]) + '">' + swi(t) + h(t[1]) + '</button>').join('') + '</div>').join('') + '<div class="hint">A colour set uses one colour for the top, one for buttons and one for the round +.</div></div>' : ''));
  x += card('Google Drive sync', !conf ? '<div class="note">Google sign-in is not set up in this copy of the app yet (config.js). The book is kept <b>on this device only</b> — download a backup file regularly.</div>'
    : !a ? '<p class="sm mut" style="margin-bottom:10px">Connect a Google account to keep a copy of the book in your own Google Drive and use it on your other devices.</p><button class="btn p" data-a="gSignIn">Continue with Google</button>'
    : kv('Google account', h(a.email)) + kv('Status', h(syncText()) + (sync.state.error ? '<div class="sm neg">' + h(sync.state.error) + '</div>' : '')) + kv('Last synced', ago(local('lastSync'))) + (local('unsynced') ? kv('Waiting to upload', 'yes') : '') +
      '<div class="bar" style="margin:10px 0 0"><button class="btn p" data-a="syncNow">Sync now</button>' + (sync.state.status === 'signin' ? '<button class="btn" data-a="gSignIn">Sign in again</button>' : '') + '</div><div class="hint">Every entry is saved to your Google Drive a few seconds after you make it — and again whenever the app is opened.</div>');
  if (conf) x += card('Plan', '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><div><b>' + (pl === 'pro' ? '⭐ Pro — no ads' : 'Free — with ads') + '</b><div class="sm mut">' + (!owner ? 'Staff follow the owner\'s plan.' : pl === 'pro' ? (playLic() ? 'Bought with Google Play · ' : 'License Key active for ') + h(a ? a.email : '') : 'Upgrade to remove the ads and open every page.') + '</div></div>' +
    (owner && pl !== 'pro' ? '<button class="btn p" data-a="upgrade">Upgrade to Pro</button>' : '') + '</div>' + (owner && pl !== 'pro' && !Acc.inApp() && CFG().UPGRADE_HELP ? '<div class="hint">' + h(CFG().UPGRADE_HELP) + '</div>' : ''));
  if (admin) {
    const users = list('usr').sort((p, q) => (q.owner || 0) - (p.owner || 0) || p.name.localeCompare(q.name));
    x += card('Users &amp; staff', '<div class="rows">' + users.map(p => '<div class="row">' + avatar(p, '', p.st === 'Active' ? '' : 'background:var(--t3);filter:grayscale(1)') + '<div class="m"><div class="t">' + h(p.name) + (p.owner ? ' <span class="tag g">Owner</span>' : '') + (p.st !== 'Active' ? ' <span class="tag rd">Removed</span>' : !p.pin ? ' <span class="tag o">has not joined yet</span>' : '') + '</div><div class="d">' + h(p.role + (p.email ? ' · ' + p.email : '')) + '</div></div>' +
      (p.owner ? '' : '<button class="btn s" data-a="userMenu" data-id="' + h(p.id) + '">Manage</button>') + '</div>').join('') + '</div><div class="bar" style="margin:10px 0 0"><button class="btn" data-a="addUser">+ Add staff</button></div><div class="hint">Admin: 5-digit PIN, can edit, reverse and manage. Accountant: 6-digit PIN, can add entries.</div>');
    // Currencies: first the main one (every amount in the book is in it), then the others with their rate to the main one
    const others = currencies(S.B);
    x += card('Currencies', '<div class="fl" style="margin-top:0">Main currency</div><button class="acsel" data-a="mainCur" id="mainCur">' + curB(MAIN.sym.trim()) + '<span class="m"><b>' + h(MAIN.name) + '</b><small>' + h(MAIN.code) + ' · all amounts are in it</small></span><span class="chg">Change' + ic('chev', 14, 2.4) + '</span></button>' +
      '<div class="fl fl2" style="margin-top:16px"><span>Other currencies</span>' + (others.length ? '<span>Value of 1 in ' + h(MAIN.sym.trim()) + '</span>' : '') + '</div>' + (others.length ? '<div class="curs">' + others.map(c => '<div class="curr">' + curB(String(c.symbol).trim(), ' sm') + '<span class="m"><b>' + h(c.code) + '</b><small>' + h(c.name) + '</small></span><label><span>1 ' + h(c.code) + ' =</span><input class="in" inputmode="decimal" value="' + h(c.rate) + '" data-c="curRate" data-code="' + h(c.code) + '" aria-label="Rate of ' + h(c.code) + '"><span>' + h(MAIN.sym.trim()) + '</span></label><button class="btn s d" data-a="curDel" data-code="' + h(c.code) + '" aria-label="Remove ' + h(c.code) + '">✕</button></div>').join('') + '</div>' : '<div class="sm mut">None yet. Add one to keep a wallet or record income in it.</div>') +
      '<div class="bar" style="margin:10px 0 0"><button class="btn" data-a="curAdd">+ Add currency</button></div><div class="hint">The rate is used for net worth, as the default in forms, and for foreign income that is still in a wallet.</div>');
  }
  // Backup Center: closed every time Settings is opened — one line says how the book is kept safe; "Open" shows the tools
  if (owner && admin) {
    const drive = !!(conf && a), last = local('lastBackupDay'), keep = sync.backupKeep(), rep = local('lastReport'), repOn = sync.monthlyReportOn();
    const yrs = keep.monthly % 12 === 0 && keep.monthly >= 12 ? keep.monthly / 12 + (keep.monthly === 12 ? ' year' : ' years') : keep.monthly + ' months';
    const bki = (act, icon, tone, t, d) => '<button class="bki" data-a="' + act + '">' + ico(icon, tone) + '<span class="m"><b>' + t + '</b><small>' + d + '</small></span>' + ic('chev', 15, 2.2) + '</button>';
    x += card('Backup Center', '<button class="acsel" data-a="bkOpen" aria-expanded="' + bkOpen + '">' + ico('shield', drive ? 'g' : 'o') + '<span class="m"><b>' + (drive ? 'Automatic backups: daily, weekly, monthly' : 'No automatic backup') + '</b><small>' + (drive ? 'Last: ' + (last ? (last === today() ? 'today' : niceDate(last)) : 'not yet') + ' · kept: ' + keep.daily + ' days, ' + keep.weekly + ' weeks, ' + yrs : 'Connect Google Drive, or save a file') + '</small></span><span class="chg">' + (bkOpen ? 'Close' : 'Open') + ic('chev', 14, 2.4) + '</span></button>' +
      (bkOpen ? '<div class="bkc">' + (drive ? '<div class="fl">In Google Drive</div><div class="bkl">' + bki('bkNow', 'cloud', 'bl', 'Back up now', 'Save a copy in your Drive this minute') + bki('bkList', 'history', 'vi', 'Restore from Google Drive', 'Go back to one of the saved backups') + (repOn ? bki('repList', 'sheet', 'g', 'Monthly reports (Excel)', rep ? 'Last: ' + sync.monthWords(rep.month) + (rep.sent && rep.sent.length || rep.mine ? ' · e-mailed to ' + ((rep.sent || []).length + (rep.mine ? 1 : 0)) + ' admin' + ((rep.sent || []).length + (rep.mine ? 1 : 0) > 1 ? 's' : '') : ' · in your Drive') : 'Made at the start of each month and e-mailed to the admins') : '') + '</div>' : '') +
        '<div class="fl">As a file</div><div class="bkl">' + bki('bkFile', 'down', 'g', 'Download a backup file', 'The whole book in one file, kept by you') + bki('bkRestoreFile', 'up', 'o', 'Restore from a backup file', 'Replace the book with a file you saved') + bki('xlsx', 'sheet', 'g', 'Export everything to Excel', 'The whole book and every report, one tab each (.xlsx)') + bki('csv', 'sheet', 'n', 'Export entries as CSV', 'All entries in one plain file') + '</div>' +
        '<div class="hint">' + (drive ? 'Backups are made automatically in the folder “Daily Hishab Backups” in your Drive, at the first sync of the day on this (the owner’s) device: <b>one a day</b> (the last ' + keep.daily + ' are kept), <b>one a week</b> (the last ' + keep.weekly + ') and <b>one a month</b> (the last ' + keep.monthly + ' — ' + yrs + '). Older ones are deleted when a new one has been saved. Backups you make yourself with “Back up now” are kept apart (the newest ' + keep.manual + ').' + (repOn ? ' At the start of each month an Excel report of the month that ended is saved there too and sent to every Admin by e-mail.' : '') : 'Automatic daily backups need Google Drive (see “Google Drive sync” above). Until then, download a backup file from time to time and keep it somewhere safe.') + '</div></div>' : '')) +
    card('Move from the old Daily Hishab (v3)', '<p class="sm mut" style="margin-bottom:10px">Bring your accounts, entries, people, shopping list and EMI plans from the old Google Sheet book.</p><button class="btn" data-a="importV3">Import an old book…</button>');
  }
  // Help & support: a chat on WhatsApp with the people who make the app (config.js: WHATSAPP). General help — not a way to buy.
  if (helpLink()) x += card('Help &amp; support', '<div class="menu"><a class="btn" href="' + h(helpLink()) + '" target="_blank" rel="noopener">' + WA_IC + 'Contact support on WhatsApp</a></div><div class="hint">It opens WhatsApp with a message to us' + (a ? ' that has your Google account in it (' + h(a.email) + '), so we can find your book’s licence' : '') + '. Nothing is sent until you send it.</div>');
  x += card('App', '<div class="menu">' + (globalThis.dhInstall ? '<button class="btn" data-a="install">📲 Install the app on this device</button>' : '') + '<a class="btn" href="' + h(CFG().PRIVACY_URL || 'privacy.html') + '" target="_blank" rel="noopener">Privacy Policy</a><a class="btn" href="about.html" target="_blank" rel="noopener">About Daily Hishab</a></div><div class="hint">Version ' + h(CFG().VERSION || '1.0') + '</div>');
  return x + '<div class="menu" style="margin-bottom:20px">' + (conf && a ? '<button class="btn d" data-a="logout">Logout</button>' : '<button class="btn d" data-a="erase">Erase the book from this device</button>') + '</div>';
} };

// ---- profile
// The picture is cut to a square, made small (192 px, about 10 KB) and kept in the user's record, so the other devices get it too.
async function squarePhoto(file, size = 192) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('not a picture')); i.src = url; });
    const w = img.naturalWidth, hh = img.naturalHeight, s = Math.min(w, hh); if (!s) throw new Error('empty picture');
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.imageSmoothingQuality = 'high'; g.drawImage(img, (w - s) / 2, (hh - s) / 2, s, s, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}
acts.setPhoto = async () => { const f = await pickFile('image/*'); if (!f) return; let pic; try { pic = await squarePhoto(f); } catch (e) { toast('That picture could not be opened. Try another one.', true); return; }
  const r = A.saveUser(Object.assign({}, Acc.me(), { pic })); toast(r.error || 'Profile picture saved ✓', !!r.error); };
acts.delPhoto = async () => { if (!(await ask('Remove your profile picture?', 'Remove', true))) return; const u = Object.assign({}, Acc.me()); delete u.pic; const r = A.saveUser(u); toast(r.error || 'Removed', !!r.error); };
// ---- appearance (this device)
// the list of themes and the code that applies one are in js/theme.js (it runs before the first paint)
const THEMES = () => window.DH_THEMES || [], THEME_GROUPS = ['One colour', 'Gradient', 'Colour set'], theme = () => (window.dhThemeNow ? window.dhThemeNow() : 'green');
let themeOpen = false, bkOpen = false;
acts.bkOpen = () => { bkOpen = !bkOpen; render(); };
acts.themeOpen = () => { themeOpen = !themeOpen; render(); };
acts.theme = el => { if (window.dhTheme) window.dhTheme(el.dataset.t); render(); };
acts.setName = () => { const u = Acc.me(); form({ title: 'Your name', values: { name: u.name }, focus: 'name', fields: [{ k: 'name', label: 'Name', req: true }], onSubmit: (v, F) => { const r = A.saveUser(Object.assign({}, u, { name: v.name })); if (r.error) return r.error; Acc.startSession(r.user); F.close(); toast('Saved ✓'); } }); };
acts.setPin = () => { const u = Acc.me(), n = Acc.pinLen(u.role);
  form({ title: 'Change PIN', values: { old: '', p1: '', p2: '' }, focus: 'old', fields: [{ k: 'old', label: 'Current PIN', type: 'password', mode: 'numeric', max: 6, req: true }, { k: 'p1', label: 'New PIN (' + n + ' digits)', type: 'password', mode: 'numeric', max: n, req: true }, { k: 'p2', label: 'New PIN again', type: 'password', mode: 'numeric', max: n, req: true }],
    onSubmit: async (v, F) => { if ((await Acc.hashPin(v.old, u.pin.s)).h !== u.pin.h) return 'The current PIN is not right'; const e = Acc.pinFormatError(u.role, v.p1); if (e) return e; if (v.p1 !== v.p2) return 'The two new PINs are different';
      const r = A.saveUser(Object.assign({}, u, { pin: await Acc.hashPin(v.p1) })); if (r.error) return r.error; Acc.startSession(r.user); F.close(); toast('PIN changed ✓'); } }); };
acts.lockNow = () => { Acc.endSession(); ads.resetSession(); globalThis.dhRoute(); };

// ---- Google
acts.gSignIn = () => sync.signIn().catch(e => toast(e.message, true));
acts.syncNow = async () => { toast('Syncing…'); const r = await sync.syncNow(); toast(r.error ? r.error : r.offline ? 'You are offline — saved on this device' : 'Up to date ✓', !!r.error); render(); };
// was Pro bought with Google Play? (its licence id starts with P; a License Key's with L)
const playLic = () => { const l = local('lic') || {}; return l.via === 'play' || /^P\d/.test(String(l.licenseId || '')); };
// OUTSIDE the Android app: a chat with the seller on WhatsApp, the buyer's Google e-mail already written in the message —
// so the seller gets the buyer's WhatsApp number and Google account in one message, and no server is involved.
export const waLink = () => { const n = String(CFG().WHATSAPP || '').replace(/\D/g, ''), a = sync.account(); return n ? 'https://wa.me/' + n + '?text=' + encodeURIComponent('Assalamu alaikum. I want Daily Hishab Pro (a License Key).' + (a && a.email ? '\nMy Google account: ' + a.email : '')) : ''; };
// plain icons of the app's own set: a speech bubble for the chat, a bag for the purchase
const WA_IC = '<svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 01-12.3 7.4L3 20.5l1.6-5.4A8.4 8.4 0 1121 11.5z"/></svg>', GP_IC = ic('bag', 18, 2);
// SUPPORT on WhatsApp — help with the app, or with a key that does not work. It is support, not a shop: the message that is
// written for the user says "I need help", and nothing inside the Android app says that a key can be had there (Google Play's
// Payments policy lets an app point to help, not to another way of paying).
export const helpLink = about => { const n = String(CFG().WHATSAPP || '').replace(/\D/g, ''), a = sync.account(); return n ? 'https://wa.me/' + n + '?text=' + encodeURIComponent('Assalamu alaikum. I need help with ' + (about === 'key' ? 'my Daily Hishab License Key' : 'Daily Hishab') + '.' + (a && a.email ? '\nMy Google account: ' + a.email : '')) : ''; };
// UPGRADE TO PRO.
//   · Inside the Android app: the main thing is "Buy Pro" with Google Play. Under it a small link, "I have a License Key", opens the
//     key box (for someone who already has a key); under the box, small and grey: "Problem with your key? Contact support". No
//     word about where a key is bought — an app from Google Play may not lead its users to another way of paying.
//     (Where Google Play's button cannot be shown — the product is not set up yet — the key box is there at once.)
//   · Outside the app (a browser, a PC): the key box, how to get a key (UPGRADE_HELP) and "Message us on WhatsApp".
export function keyForm(done) {
  const inApp = Acc.inApp(), a = sync.account(), mail = a && a.email ? a.email : 'your Google account'; let prod = null, busy = false, wait = true, keyOpen = false;
  const keyOn = () => !wait && (!prod || keyOpen);                 // the key box: behind its link where there is a Google Play button
  const goBtn = () => { const g = F.L.el.querySelector('[data-go]'); if (g) g.hidden = !keyOn(); };   // "Activate" belongs to the key box
  const fin = msg => { F.close(); toast(msg || 'Pro is active — thank you ✓'); ads.zone('settings'); render(); if (done) done(); };
  const F = form({ title: 'Upgrade to Pro', submit: 'Activate', values: { key: '' },
    acts: { buy: async (v, FF, el) => { if (busy) return; busy = true; el.disabled = true; FF.error(''); let r; try { r = await Billing.buy(); } catch (e) { r = { error: e.message || 'Google Play could not be opened' }; } busy = false; el.disabled = false;
      if (r.ok) fin(r.restored ? 'Pro is back — your Google Play purchase was found ✓' : 'Pro is active — thank you ✓'); else if (r.error) FF.error(r.error); },
      showKey: (v, FF) => { keyOpen = true; FF.error(''); FF.refresh(); goBtn(); const el = FF.L.el.querySelector('[data-k="key"]'); if (el) el.focus(); } },
    fields: [{ k: 'info', type: 'html', html: () => '<div class="note i">Pro removes all ads and opens every page, for you and your staff. Same book, same data.' + (!inApp && CFG().UPGRADE_HELP ? '<br><b>' + h(CFG().UPGRADE_HELP) + '</b>' : '') + '</div>' },
      { k: 'waiting', type: 'html', show: () => wait, html: () => '<div class="hint">One moment…</div>' },
      { k: 'play', type: 'html', show: () => !!prod, html: () => '<button type="button" class="btn p w upb" data-fa="buy">' + GP_IC + '<span>Buy Pro' + (prod.price ? ' — ' + h(prod.price) : '') + '</span></button><div class="hint">One payment with Google Play — not a subscription. Pro is for <b>' + h(mail) + '</b>: on all your devices, and for your staff.</div>' },
      { k: 'havekey', type: 'html', show: () => !!prod && !keyOpen, html: () => '<button type="button" class="upk" data-fa="showKey">I have a License Key</button>' },
      { k: 'wa', type: 'html', show: () => !inApp && !prod && !!waLink(), html: () => '<a class="btn w upb wa" href="' + h(waLink()) + '" target="_blank" rel="noopener">' + WA_IC + '<span>Message us on WhatsApp</span></a><div class="hint">It opens WhatsApp with a message to us that already has your Google account in it (' + h(mail) + '). When you have the key, type it below.</div>' },
      { k: 'key', label: 'License Key', req: true, show: keyOn, ph: 'DH-XXXX-XXXX-XXXX-XXXX' },
      { k: 'keyhelp', type: 'html', show: () => inApp && keyOn() && !!helpLink('key'), html: () => '<div class="uph">Problem with your key? <a href="' + h(helpLink('key')) + '" target="_blank" rel="noopener">Contact support</a></div>' }],
    onSubmit: async (v, FF) => { if (!keyOn()) return; let r; try { r = await Acc.activate(v.key); } catch (e) { return e.message; } if (r.error) return r.error; fin(r.note); } });
  goBtn();
  Billing.product().catch(() => null).then(p => { if (!F.L.el.isConnected) return; wait = false; prod = p || null; F.refresh(); goBtn(); if (keyOn() && !inApp) { const el = F.L.el.querySelector('[data-k="key"]'); if (el) el.focus({ preventScroll: true }); } });
  return F;
}
acts.upgrade = () => { if (!sync.account()) { toast('Sign in with Google first', true); return; } keyForm(); };

// ---- users & staff
acts.addUser = () => ads.gate('staff', () => { const g = sync.configured() && !!sync.account();
  form({ title: 'Add staff', submit: g ? 'Add & invite' : 'Add', values: { name: '', role: 'Accountant', email: '', pin: '' }, focus: 'name',
    fields: [{ k: 'name', label: 'Name', req: true }, { k: 'role', label: 'Role', type: 'seg', opts: [['Accountant', 'Accountant (adds entries)'], ['Admin', 'Admin (full access)']] },
      { k: 'email', label: 'Their Google account (Gmail address)', mode: 'email', show: () => g, req: true, hint: () => 'They sign in with this account on their own phone and choose their own PIN.' },
      { k: 'pin', label: v => 'PIN for this user (' + Acc.pinLen(v.role) + ' digits)', type: 'password', mode: 'numeric', max: 6, show: () => !g, req: true }],
    onSubmit: async (v, F) => { const rec = { name: v.name, role: v.role, email: g ? v.email : '' };
      if (g) { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim())) return 'Enter a valid email address'; } else { const e = Acc.pinFormatError(v.role, v.pin); if (e) return e; rec.pin = await Acc.hashPin(v.pin); }
      const r = A.saveUser(rec); if (r.error) return r.error; F.close();
      if (g) { try { await sync.syncNow(); const s = await sync.shareWith(v.email.trim()); A.saveUser(Object.assign({}, r.user, { perm: s.permId })); inviteSheet(r.user, s.link); } catch (e) { toast('Added, but sharing failed: ' + e.message, true); } } else toast('User added ✓'); } }); });
function inviteSheet(u, link) { sheet('Invite ' + u.name, '<div class="note g">The book is now shared with <b>' + h(u.email) + '</b>.</div><p style="margin-bottom:10px">Send them this link. They open it on their phone, sign in with that Google account, and choose their PIN.</p><textarea class="in" readonly rows="3" id="invLink">' + h(link) + '</textarea><div class="bar" style="margin-top:10px"><button class="btn p" data-a="copyLink">Copy link</button>' + (navigator.share ? '<button class="btn" data-a="shareLink">Share…</button>' : '') + '</div>'); }
acts.copyLink = async () => { const t = $('#invLink').value; try { await navigator.clipboard.writeText(t); toast('Link copied ✓'); } catch (e) { $('#invLink').select(); toast('Select and copy the link'); } };
acts.shareLink = () => navigator.share({ title: 'Daily Hishab', text: 'Open our Daily Hishab book:', url: $('#invLink').value }).catch(() => {});
acts.userMenu = el => { const u = get('usr', el.dataset.id); if (!u) return; const g = sync.configured() && !!sync.account(), items = [];
  if (g && u.st === 'Active') items.push(['🔗 Show the invite link', () => inviteSheet(u, sync.joinLink())]);
  if (u.st === 'Active') items.push(['🔑 Reset their PIN', async () => { if (g) { if (await ask(u.name + ' will choose a new PIN the next time they open the app.', 'Reset PIN')) { A.saveUser(Object.assign({}, u, { pin: null })); toast('PIN reset ✓'); } } else form({ title: 'New PIN for ' + u.name, values: { pin: '' }, fields: [{ k: 'pin', label: 'New PIN (' + Acc.pinLen(u.role) + ' digits)', type: 'password', mode: 'numeric', max: 6, req: true }], onSubmit: async (v, F) => { const e = Acc.pinFormatError(u.role, v.pin); if (e) return e; A.saveUser(Object.assign({}, u, { pin: await Acc.hashPin(v.pin) })); F.close(); toast('PIN changed ✓'); } }); }]);
  items.push([u.role === 'Admin' ? 'Make Accountant' : 'Make Admin', () => { A.saveUser(Object.assign({}, u, { role: u.role === 'Admin' ? 'Accountant' : 'Admin', pin: null })); toast('Role changed — they choose a new PIN'); }]);
  items.push(u.st === 'Active' ? ['🚫 Remove access', async () => { if (!(await ask('Remove ' + u.name + '?\nThey can no longer open this book.', 'Remove', true))) return; A.saveUser(Object.assign({}, u, { st: 'Inactive' })); if (u.perm) sync.unshare(u.perm).catch(e => toast('Removed here, but Drive sharing could not be removed: ' + e.message, true)); toast('Access removed'); }]
    : ['Give access back', async () => { const r = A.saveUser(Object.assign({}, u, { st: 'Active' })); if (g && u.email) { try { const s = await sync.shareWith(u.email); A.saveUser(Object.assign({}, r.user, { perm: s.permId })); } catch (e) { toast(e.message, true); } } toast('Access given back'); }]);
  menu(u.name, items); };

// ---- currencies
function curB(sym, cls) { return '<i class="cur' + (cls || '') + (sym.length > 1 ? ' w' : '') + '">' + h(sym) + '</i>'; }      // a currency's sign in a round badge
// The main currency. Picking one changes the sign and the name only: no amount is converted.
const CUR_LIST = [['BDT', '৳', 'Bangladeshi Taka'], ['USD', '$', 'US Dollar'], ['EUR', '€', 'Euro'], ['GBP', '£', 'British Pound'], ['INR', '₹', 'Indian Rupee'], ['PKR', 'Rs', 'Pakistani Rupee'], ['NPR', 'रू', 'Nepalese Rupee'], ['LKR', 'Rs', 'Sri Lankan Rupee'], ['SAR', 'SAR', 'Saudi Riyal'], ['AED', 'AED', 'UAE Dirham'], ['QAR', 'QAR', 'Qatari Riyal'], ['KWD', 'KD', 'Kuwaiti Dinar'], ['OMR', 'OMR', 'Omani Rial'], ['BHD', 'BD', 'Bahraini Dinar'], ['MYR', 'RM', 'Malaysian Ringgit'], ['SGD', 'S$', 'Singapore Dollar'], ['CAD', 'C$', 'Canadian Dollar'], ['AUD', 'A$', 'Australian Dollar'], ['JPY', '¥', 'Japanese Yen'], ['CNY', 'CN¥', 'Chinese Yuan']];
async function setMainCur(m) {
  if (m.code === MAIN.code && m.symbol === MAIN.sym.trim()) return true;
  if (!(await ask('Make ' + m.name + ' (' + m.symbol + ') the main currency?\nNo amount is converted: ' + MAIN.sym + '500 will simply read ' + m.symbol + (/[A-Za-z]$/.test(m.symbol) ? ' ' : '') + '500. Only the sign changes.' + (currencies(S.B).length ? '\nAfterwards, set the rates of your other currencies in ' + m.name + '.' : ''), 'Change'))) return false;
  const r = A.saveMainCurrency(m); toast(r.error || 'Main currency: ' + m.name + ' ✓', !!r.error); return !r.error;
}
acts.mainCur = () => choose({ title: 'Main currency', ph: 'Search a currency', cur: MAIN.code, search: true,
  items: () => { const L = CUR_LIST.slice(); if (!L.some(c => c[0] === MAIN.code)) L.unshift([MAIN.code, MAIN.sym.trim(), MAIN.name]); return L.map(c => ({ id: c[0], label: c[2], sub: c[0] + (c[0] === 'BDT' ? ' · the default' : ''), ico: curB(c[1], ' sm') })); },
  add: { label: '+ Another currency', fn: (text, done) => form({ title: 'Another currency', values: { code: /^[A-Za-z]{3}$/.test(text) ? text.toUpperCase() : '', symbol: '', name: /^[A-Za-z]{3}$/.test(text) ? '' : text }, focus: 'code',
    fields: [{ k: 'code', label: 'Code (3 letters)', half: true, req: true, ph: 'THB', max: 3 }, { k: 'symbol', label: 'Sign', half: true, ph: '฿', max: 4 }, { k: 'name', label: 'Name', ph: 'Thai Baht' }],
    onSubmit: async (v, F) => { const code = String(v.code || '').toUpperCase().trim(); if (!/^[A-Z]{3}$/.test(code)) return 'The code is 3 letters, like THB'; F.close(); if (await setMainCur({ code, symbol: String(v.symbol || '').trim() || code, name: String(v.name || '').trim() || code })) done('*'); } }) },
  onPick: id => { const c = CUR_LIST.find(x => x[0] === id); if (c) setMainCur({ code: c[0], symbol: c[1], name: c[2] }); } });
inputs.curRate = el => { const c = currencies(S.B).map(x => (x.code === el.dataset.code ? Object.assign({}, x, { rate: parseAmount(el.value) }) : x)), r = A.saveCurrencies(c); toast(r.error || 'Rate saved ✓', !!r.error); if (r.error) render(); };
acts.curDel = async el => { if (!(await ask('Remove ' + el.dataset.code + '?', 'Remove', true))) return; const r = A.saveCurrencies(currencies(S.B).filter(x => x.code !== el.dataset.code)); toast(r.error || 'Removed', !!r.error); };
acts.curAdd = () => ads.gate('currency', () => form({ title: 'Add currency', values: { code: '', symbol: '', name: '', rate: '' }, focus: 'code', fields: [{ k: 'code', label: 'Code (3 letters)', half: true, req: true, ph: 'EUR', max: 3 }, { k: 'symbol', label: 'Symbol', half: true, ph: '€' }, { k: 'name', label: 'Name', ph: 'Euro' }, { k: 'rate', label: '1 unit = ' + MAIN.sym.trim(), type: 'num', req: true }],
  onSubmit: (v, F) => { const r = A.saveCurrencies(currencies(S.B).concat([v])); if (r.error) return r.error; F.close(); toast('Currency added ✓'); } }));

// ---- backups
const saveFile = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
const pickFile = accept => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => res(i.files[0] || null); i.click(); });
const typed = (title, msg, word, go) => form({ title, submit: word, values: { w: '' }, fields: [{ k: 'i', type: 'html', html: () => '<div class="note r">' + msg + '</div>' }, { k: 'w', label: 'Type ' + word + ' to confirm', req: true }], onSubmit: async (v, F) => { if (v.w.trim().toUpperCase() !== word) return 'Type ' + word + ' exactly'; const e = await go(); if (e) return e; F.close(); } });
acts.bkNow = () => ads.gate('backup', async () => { toast('Backing up…'); try { const r = await sync.backupNow('manual'); toast('Backup saved and verified ✓'); return r; } catch (e) { toast(e.message, true); } });
acts.bkFile = () => saveFile('Daily Hishab backup ' + today() + '.json', JSON.stringify(snapshot()), 'application/json');
acts.bkList = () => ads.gate('backup', async () => { const L = sheet('Backups in Google Drive', '<div class="empty">Loading…</div>');
  try { const files = await sync.listBackups(); L.set(files.map(f => '<div class="row"><div class="m"><div class="t">' + h((f.appProperties && { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', manual: 'Manual', auto: 'Before a change' }[f.appProperties.kind]) || 'Backup') + ' · ' + niceDate(f.createdTime.slice(0, 10)) + '</div><div class="d">' + h(f.name) + ' · ' + Math.round(num(f.size) / 1024) + ' KB</div></div><button class="btn s" data-a="bkRestore" data-id="' + h(f.id) + '">Restore</button></div>').join('') || '<div class="empty">No backups yet</div>'); }
  catch (e) { L.set('<div class="note r">' + h(e.message) + '</div>'); } });
// The monthly Excel reports kept in Drive: open one, or make last month's now and send it again
acts.repList = () => ads.gate('backup', async () => { const L = sheet('Monthly reports (Excel)', '<div class="empty">Loading…</div>');
  const draw = async () => { const files = await sync.listReports(), r = local('lastReport');
    L.set('<p class="sm mut" style="margin-bottom:10px">At the first sync of a month the report of the month that ended is saved in your Drive (folder “Daily Hishab Backups”) and sent to every Admin by e-mail: other Admins get Google’s “shared with you” e-mail with the link; you get a note at your own address.</p>' +
      (r && r.other ? '<div class="note g">' + h(sync.monthWords(r.month)) + ': made and sent from another of your devices.</div>' : r ? '<div class="note ' + ((r.failed || []).length ? '' : 'g') + '">' + h(sync.monthWords(r.month)) + ': ' + (r.mine ? 'a note was sent to you' : 'no e-mail to you (the Registry has no “mailme” yet — see the README)') + ((r.sent || []).length ? ' · sent to ' + r.sent.map(h).join(', ') : '') + ((r.failed || []).length ? ' · could NOT be sent to ' + r.failed.map(h).join(', ') : '') + '</div>' : '') +
      (files.map(f => '<div class="row"><div class="m"><div class="t">' + h(f.appProperties && f.appProperties.month ? sync.monthWords(f.appProperties.month) : f.name) + '</div><div class="d">' + h(f.name) + ' · ' + Math.round(num(f.size) / 1024) + ' KB</div></div><a class="btn s" href="' + h(sync.reportLink(f.id)) + '" target="_blank" rel="noopener">Open</a></div>').join('') || '<div class="empty">No monthly report yet. The first one is made at the start of next month.</div>') +
      '<div class="bar" style="margin-top:12px"><button class="btn" data-a="repNow">Make last month’s report now and send it</button></div>'); };
  acts.repNow = async () => { toast('Making the report…'); try { const r = await sync.monthlyReport(true); toast(r ? 'Report saved in your Drive' + (r.sent.length || r.mine ? ' and sent ✓' : ' ✓') : 'There is nothing to report for last month', !r); await draw(); } catch (e) { toast(e.message, true); } };
  try { await draw(); } catch (e) { L.set('<div class="note r">' + h(e.message) + '</div>'); } });
acts.bkRestore = el => typed('Restore this backup', 'Everything in the book is replaced by this backup, on all your devices. A safety backup of today\'s data is made first. Users and PINs are not changed.', 'RESTORE', async () => { try { await sync.restoreBackup(el.dataset.id); toast('Restored ✓'); A.emiSync(); } catch (e) { return e.message; } });
acts.bkRestoreFile = async () => { const f = await pickFile('.json,application/json'); if (!f) return; let snap; try { snap = JSON.parse(await f.text()); } catch (e) { snap = null; }
  if (!isSnapshot(snap)) { toast('This is not a Daily Hishab backup file', true); return; }
  typed('Restore from ' + f.name, 'Everything in the book is replaced by this file (' + Object.keys(snap.data.tx || {}).length + ' entries, saved ' + niceDate(String(snap.exported).slice(0, 10)) + '). Users and PINs are not changed.', 'RESTORE', async () => { if (sync.configured() && sync.account()) { try { await sync.backupNow('auto', 'Before restore'); } catch (e) { /* offline: the file restore still goes ahead */ } } restore(snap); await flush(); toast('Restored ✓'); A.emiSync(); }); };
acts.csv = () => { const q = s => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
  const rows = [['Date', 'Type', 'Description', 'Category', 'Sub-Category', 'Account', 'To account', 'Person', 'Project', 'Amount (BDT)', 'Foreign', 'Rate', 'Paid now', 'Reference', 'Notes', 'Status', 'By', 'ID']].concat(list('tx').filter(t => t.st !== 'X').sort(byDateDesc).map(t => [t.date, typeLabel(t.type), t.desc, nm('cat', t.cat), nm('cat', t.sub), nm('acc', t.acc), nm('acc', t.to), nm('ppl', t.person), nm('prj', t.prj), t.amt, t.fx ? t.fx.c + ' ' + t.fx.a : '', t.fx ? t.fx.r : '', t.paid == null ? '' : t.paid, t.ref, t.note, t.st === 'R' ? 'Reversed' : isLive(t) ? 'OK' : '', t.by, t.id]));
  saveFile('Daily Hishab entries ' + today() + '.csv', '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv'); };

// ---- import from v3
acts.importV3 = () => openImport();
export function openImport() {
  const g = sync.configured() && !!sync.account();
  const L = sheet('Import an old book', '<p style="margin-bottom:12px">Two ways to bring the old book:</p><div class="menu">' + (g ? '<button class="btn" data-a="impDrive">🔎 Find my old book in Google Drive</button>' : '') + '<button class="btn" data-a="impFile">📂 Choose the Excel file (.xlsx)</button></div><div class="note i" style="margin-top:12px">To get the Excel file: open the old Daily Hishab spreadsheet in Google Sheets → <b>File → Download → Microsoft Excel (.xlsx)</b>. Or in the old app: Settings → Backup Center → Export.</div><div id="impOut"></div>');
  return L;
}
acts.impFile = async () => { const f = await pickFile('.xlsx'); if (f) runImport(await f.arrayBuffer(), f.name); };
acts.impDrive = async () => { const out = $('#impOut'); out.innerHTML = '<div class="empty">Looking in your Drive…</div>';
  try { const files = await sync.findOldBooks(); out.innerHTML = files.length ? '<div class="sec">Found</div>' + files.map(f => '<button class="row" data-a="impPick" data-id="' + h(f.id) + '" data-name="' + h(f.name) + '"><div class="m"><div class="t">' + h(f.name) + '</div><div class="d">changed ' + niceDate(f.modifiedTime.slice(0, 10)) + '</div></div><span class="btn s">Import</span></button>').join('')
    : '<div class="note">No old book was found that this app is allowed to see. Google only shows the app files created by the same app project — use “Choose the Excel file” instead.</div>'; } catch (e) { out.innerHTML = '<div class="note r">' + h(e.message) + '</div>'; } };
acts.impPick = async el => { toast('Downloading…'); try { runImport(await sync.exportOldBook(el.dataset.id), el.dataset.name); } catch (e) { toast(e.message, true); } };
async function runImport(buf, name) {
  let sheets, conv; try { sheets = await readXlsx(buf); conv = convertV3(sheets); } catch (e) { toast(e.message || 'This file could not be read', true); return; }
  const r = conv.report, accDiffs = r.diffs.filter(d => d.kind === 'acc'), pplDiffs = r.diffs.filter(d => d.kind !== 'acc'), mine = Object.keys(S.B.tx).filter(k => !S.B.tx[k].d).length;
  form({ title: 'Import “' + name + '”', submit: 'Import ' + r.entries + ' entries', values: { match: true },
    fields: [{ k: 'sum', type: 'html', html: () => '<div class="card" style="background:var(--sa);box-shadow:none">' + kv('Entries', r.entries + ' (' + r.live + ' live)') + kv('Accounts', r.accounts) + kv('People', r.people) + kv('Categories', r.categories) + kv('Projects', r.projects) + kv('Shopping items', r.shopping) + kv('EMI plans', r.emi) + '</div>' +
        (accDiffs.length ? '<div class="note"><b>' + accDiffs.length + ' account balance' + (accDiffs.length > 1 ? 's' : '') + ' in the old sheet did not match its own entries:</b>' + accDiffs.map(d => '<br>' + h(d.name) + ': old sheet ' + d.was + ', entries add up to ' + d.is).join('') + '</div>' : '<div class="note g">✓ Every account balance matches the old book exactly.</div>') +
        (pplDiffs.length ? '<div class="note">' + pplDiffs.length + ' due figure(s) differ from the old sheet; the new app shows what the entries add up to.</div>' : '') + (r.warnings.length ? '<div class="note">' + r.warnings.slice(0, 8).map(h).join('<br>') + '</div>' : '') +
        (mine ? '<div class="note r"><b>This replaces the ' + mine + ' entries now in this book.</b> ' + (sync.account() ? 'A safety backup is made first.' : 'Download a backup file first if you need them.') + '</div>' : '') },
      { k: 'match', type: 'check', text: 'Add an adjustment so each balance equals the old sheet', show: () => accDiffs.length > 0 }],
    onSubmit: async (v, F) => { const final = v.match && accDiffs.length ? convertV3(sheets, { matchBalances: true }) : conv;
      if (mine && sync.configured() && sync.account()) { try { await sync.backupNow('auto', 'Before import'); } catch (e) { /* offline */ } }
      restore({ data: final.data }); await flush(); A.emiSync(); F.close(); document.querySelectorAll('#layers .layer [data-a="close"]').forEach(b => b.click()); toast('Imported ' + final.report.entries + ' entries ✓'); } });
}

// ---- app
acts.install = async () => { const p = globalThis.dhInstall; if (!p) return; p.prompt(); await p.userChoice; globalThis.dhInstall = null; render(); };
acts.logout = async () => { const pending = local('unsynced');
  if (!(await ask('Logout?\nThe book is removed from this device. It stays in ' + (Acc.isOwnerDevice() ? 'your' : 'the owner\'s') + ' Google Drive and opens again when you sign in.', 'Logout', true))) return;
  if (pending) { toast('Saving to Google Drive first…'); const r = await sync.syncNow(); if ((r.error || r.offline) && !(await ask('The last changes could NOT be saved to Google Drive (' + (r.error || 'offline') + ').\nLogout anyway and lose them?', 'Logout and lose them', true))) return; }
  await wipe(); try { localStorage.removeItem('dh_join'); } catch (e) { /* ignore */ } location.reload(); };
acts.erase = () => typed('Erase this device', 'The whole book is deleted from this device and cannot be brought back unless you have a backup file. Download a backup first.', 'ERASE', async () => { await wipe(); location.reload(); });
