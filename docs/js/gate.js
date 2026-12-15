// Daily Hishab — what stands before the Dashboard: welcome, first set-up, the PIN, joining as staff, plan screens.
// route() looks at the device and shows the one screen that is needed — or the app itself.
import { list, get, hasBook, local, flush, wipe, setting } from './store.js';
import { setMain } from './util.js';
import * as A from './actions.js';
import * as Acc from './account.js';
import * as sync from './sync.js';
import * as ads from './ads.js';
import * as Billing from './billing.js';
import { $, h, showPage, initHistory, closeAll, paintMe, avatar, pages, toast, view } from './ui.js';
import { keyForm, openImport } from './settings.js';

const CFG = () => globalThis.DH_CONFIG || {}, num0 = x => +x || 0;
const gate = () => $('#gate');
const LOGO = '<img class="logo" src="icons/icon-192.png" alt=""><div class="name">Daily Hishab</div>';
const links = () => '<div class="glinks"><a href="' + h(CFG().PRIVACY_URL || 'privacy.html') + '" target="_blank" rel="noopener">Privacy Policy</a><a href="about.html" target="_blank" rel="noopener">About</a></div>';
let started = false, busy = false;
function show(html) { $('#splash').hidden = true; $('#app').hidden = true; closeAll(); const g = gate(); g.hidden = false; g.className = 'gate'; g.innerHTML = LOGO + html + links(); const f = g.querySelector('[data-focus]'); if (f) f.focus(); }
function err(m) { const e = gate().querySelector('.gerr'); if (e) e.textContent = m || ''; }
function enterApp() {
  $('#splash').hidden = true; gate().hidden = true; gate().innerHTML = ''; $('#app').hidden = false;
  setMain(setting('mainCur')); paintMe(Acc.me()); if (pages.dashboard && pages.dashboard.leave) pages.dashboard.leave();      // balances start hidden every time the app is opened or unlocked
  if (!started) { started = true; initHistory(); }
  A.emiSync();
  showPage('dashboard', null, true); ads.zone('dashboard');
  // after a Refresh (app.js loads the app again): back on the page that was open — it had been opened already, so its
  // gate is not asked again — and say how the refresh went
  let rf = null; try { rf = JSON.parse(sessionStorage.getItem('dh_refresh') || 'null'); sessionStorage.removeItem('dh_refresh'); } catch (e) { /* ignore */ }
  if (rf && Date.now() - num0(rf.at) < 60000) { if (rf.page && rf.page !== 'dashboard' && pages[rf.page]) showPage(rf.page, null, true); if (rf.msg) toast(String(rf.msg), !!rf.bad); }
  Acc.ensureStamp().catch(() => {}); Acc.checkStamp().then(() => ads.zone(view.page)).catch(() => {});
  // inside the Android app: Pro bought with Google Play on this phone's Play account comes back by itself (a reinstall, a new phone)
  Billing.autoRestore().then(got => { if (got) { toast('Pro is back — your Google Play purchase was found ✓'); ads.zone(view.page); if (view.page === 'settings') showPage('settings', null, true); } }).catch(() => {});
  if (sessionStorage.getItem('dh_after') === 'import') { sessionStorage.removeItem('dh_after'); openImport(); }
}
const pendingJoin = () => { try { return localStorage.getItem('dh_join') || ''; } catch (e) { return ''; } };
const clearJoin = () => { try { localStorage.removeItem('dh_join'); } catch (e) { /* ignore */ } };

export async function route(note) {
  if (busy) return; busy = true;
  try { await decide(note); } catch (e) { console.error(e); show('<div class="gcard"><h2>Something went wrong</h2><p>' + h(e.message || String(e)) + '</p><button class="btn p g" data-g="retry">Try again</button></div>'); } finally { busy = false; }
}
globalThis.dhRoute = route;
async function decide(note) {
  const conf = sync.configured(), acc = sync.account();
  if (!hasBook()) {
    if (conf && !acc) return welcome(note);
    if (conf && acc) {
      show('<div class="gcard"><p style="text-align:center">Opening your book…</p></div>');
      const join = pendingJoin();
      if (join) { try { await sync.joinBook(join); clearJoin(); } catch (e) { clearJoin(); return welcome(e.message, true); } }
      else { const r = await sync.syncNow(); if (r.error && !r.nobook) return welcome('Could not reach Google Drive: ' + r.error, true); }
      if (!hasBook()) return setup();
    } else return setup();
  }
  if (sync.state.status === 'revoked') return revoked();
  if (Acc.needsKey()) { try { await Billing.autoRestore(); } catch (e) { /* no Google Play here */ } if (Acc.needsKey()) return needKey(); }
  if (Acc.freeBlocked()) return useApp();
  if (Acc.sessionUser()) return enterApp();
  if (!list('usr').length) return setup(true);                       // a restored / imported book with no users yet
  const a = sync.account();
  if (a) { const mine = list('usr').find(u => (u.email || '').toLowerCase() === a.email.toLowerCase() || (u.owner && u.sub === a.sub));
    if (!mine || mine.st !== 'Active') return notInvited(a.email);
    if (!mine.pin) return choosePin(mine); }
  return lock(note || Acc.lockReason());
}

// ---------------------------------------------------------------- screens
function welcome(note, bad) {
  const join = pendingJoin();
  show('<div class="gcard"><h2>' + (join ? 'You were invited to a book' : 'Your daily accounts, on your phone') + '</h2><p>' + (join ? 'Sign in with the Google account the owner invited.' : 'Income, expenses, dues, cards and tax — fast, and it works without internet. Your book is saved in <b>your own Google Drive</b>; nobody else can see it.') + '</p>' +
    '<button class="btn p g w" data-g="google">Continue with Google</button><div class="gerr" style="' + (bad ? '' : 'color:var(--t2)') + '">' + h(note || '') + '</div></div>');
}
function setup(usersOnly) {
  const a = sync.account(), conf = sync.configured(), lic = local('lic'), pro = !!(lic && lic.pro), freeOk = CFG().FREE_PLAN !== false && (!(CFG().ADS || {}).FREE_APP_ONLY || Acc.inApp());
  show('<div class="gcard"><h2>' + (usersOnly ? 'Choose your PIN' : 'Set up your book') + '</h2>' + (a ? '<p>Signed in as <b>' + h(a.email) + '</b></p>' : '') +
    (conf && a && !usersOnly ? (pro ? '<div class="note g">⭐ A Pro licence is active for this Google account.</div>' : freeOk && Acc.inApp() ? '' : '<div><div class="fl">License Key ' + (freeOk ? '(leave empty to start free, with ads)' : '') + '</div><input class="in" id="gKey" placeholder="DH-XXXX-XXXX-XXXX-XXXX" autocomplete="off">' + (CFG().UPGRADE_HELP && !Acc.inApp() ? '<div class="hint">' + h(CFG().UPGRADE_HELP) + '</div>' : '') + '</div>') : '') +
    '<div><div class="fl">Your name</div><input class="in" id="gName" value="' + h((a && a.name) || '') + '" autocomplete="name"' + (a && a.name ? '' : ' data-focus') + '></div>' +
    '<div><div class="fl">Choose a 5-digit PIN</div><input class="in pin" id="gPin" type="password" inputmode="numeric" maxlength="5" autocomplete="new-password"' + (a && a.name ? ' data-focus' : '') + '></div>' +
    '<div><div class="fl">PIN again</div><input class="in pin" id="gPin2" type="password" inputmode="numeric" maxlength="5" autocomplete="new-password"></div>' +
    (usersOnly ? '' : '<label class="chk"><input type="checkbox" id="gOld"> I used the old Daily Hishab — bring my data</label>') +
    '<button class="btn p g w" data-g="' + (usersOnly ? 'createUser' : 'create') + '">' + (usersOnly ? 'Save' : 'Create my book') + '</button><div class="gerr"></div>' + (a ? '<div class="glinks"><button class="lnk" data-g="logout">Use another Google account</button></div>' : '') + '</div>');
}
function lock(note) {
  const a = sync.account(), c = Acc.candidates(), one = c.length === 1 ? c[0] : null, max = Math.max.apply(null, c.map(u => Acc.pinLen(u.role)).concat([5]));
  show('<div class="gcard">' + (one ? avatar(one, 'xl') : '') + '<h2 style="text-align:center">' + h(one ? one.name : 'Enter your PIN') + '</h2>' + (a ? '<p style="text-align:center">' + h(a.email) + '</p>' : '') +
    '<input class="in pin" id="gUnlock" type="password" inputmode="numeric" maxlength="' + max + '" autocomplete="off" data-focus aria-label="PIN"><div class="gerr">' + h(note || '') + '</div>' +
    '<div class="glinks">' + (a ? '<button class="lnk" data-g="logout">Logout</button>' : '') + '</div></div>');
}
function choosePin(u) { const n = Acc.pinLen(u.role);
  show('<div class="gcard"><h2>Welcome, ' + h(u.name) + '</h2><p>You were added as ' + (u.role === 'Admin' ? 'an Admin' : 'staff') + '. Choose your ' + n + '-digit PIN.</p><input class="in pin" id="gPin" type="password" inputmode="numeric" maxlength="' + n + '" data-focus autocomplete="new-password"><div class="fl">PIN again</div><input class="in pin" id="gPin2" type="password" inputmode="numeric" maxlength="' + n + '" autocomplete="new-password"><button class="btn p g w" data-g="staffPin" data-id="' + h(u.id) + '">Save</button><div class="gerr"></div></div>'); }
function notInvited(email) { show('<div class="gcard"><h2>No access</h2><p><b>' + h(email) + '</b> is not a user of this book, or the access was removed. Ask the owner to add this Google account under Settings → Users &amp; staff.</p><button class="btn g w" data-g="logout">Use another Google account</button></div>'); }
function revoked() { show('<div class="gcard"><h2>Access removed</h2><p>The owner removed your access to this book. Its copy is deleted from this device.</p><button class="btn p g w" data-g="logout">OK</button></div>'); }
function needKey() { const app = Acc.inApp(); show('<div class="gcard"><h2>' + (app ? 'Daily Hishab Pro' : 'License Key needed') + '</h2><p>' + (app ? 'Daily Hishab needs Pro to be used.' : 'Enter the License Key you received to use Daily Hishab.') + (CFG().UPGRADE_HELP && !app ? '<br><b>' + h(CFG().UPGRADE_HELP) + '</b>' : '') + '</p><button class="btn p g w" data-g="key">' + (app ? 'Upgrade to Pro' : 'Enter License Key') + '</button><div class="glinks"><button class="lnk" data-g="logout">Logout</button></div></div>'); }
function useApp() { show('<div class="gcard"><h2>Use the Daily Hishab Android app</h2><p>The Free plan works inside the Android app. Pro works everywhere — in any browser and on a PC.</p>' + (CFG().PLAY_URL ? '<a class="btn p g w" href="' + h(CFG().PLAY_URL) + '" target="_blank" rel="noopener">Get it on Google Play</a>' : '') + '<button class="btn g w" data-g="key">Upgrade to Pro</button><div class="glinks"><button class="lnk" data-g="logout">Logout</button></div></div>'); }

// ---------------------------------------------------------------- what the screens do
const G = {
  retry: () => route(),
  google: () => sync.signIn().catch(e => err(e.message)),
  key: () => keyForm(() => route()),
  logout: async () => { await wipe(); clearJoin(); location.reload(); },
  async create(btn) {
    const name = $('#gName').value.trim(), pin = $('#gPin').value, key = $('#gKey') ? $('#gKey').value.trim() : '', old = $('#gOld') && $('#gOld').checked;
    if (!name) return err('Enter your name'); const pe = Acc.pinFormatError('Admin', pin); if (pe) return err(pe); if (pin !== $('#gPin2').value) return err('The two PINs are different');
    btn.disabled = true; err('');
    if (key) { try { const r = await Acc.activate(key); if (r.error) { btn.disabled = false; return err(r.error); } } catch (e) { btn.disabled = false; return err(e.message); } }
    else if (sync.configured() && Acc.plan() !== 'pro' && (CFG().FREE_PLAN === false || ((CFG().ADS || {}).FREE_APP_ONLY && !Acc.inApp()))) { btn.disabled = false; return err(CFG().FREE_PLAN === false ? 'Enter your License Key' : 'The Free plan works inside the Android app. Enter a License Key to use it here.'); }
    A.createBook(name + '’s book', !old);
    const r = await Acc.createOwner(name, pin); if (r.error) { btn.disabled = false; return err(r.error); }
    await flush(); if (old) sessionStorage.setItem('dh_after', 'import');
    sync.scheduleSync(300); route();
  },
  async createUser(btn) { const name = $('#gName').value.trim(), pin = $('#gPin').value; if (!name) return err('Enter your name'); const pe = Acc.pinFormatError('Admin', pin); if (pe) return err(pe); if (pin !== $('#gPin2').value) return err('The two PINs are different');
    btn.disabled = true; const r = await Acc.createOwner(name, pin); if (r.error) { btn.disabled = false; return err(r.error); } await flush(); route(); },
  async staffPin(btn) { const u = get('usr', btn.dataset.id), pin = $('#gPin').value, pe = Acc.pinFormatError(u.role, pin); if (pe) return err(pe); if (pin !== $('#gPin2').value) return err('The two PINs are different');
    btn.disabled = true; const r = A.saveUser(Object.assign({}, u, { pin: await Acc.hashPin(pin) })); if (r.error) { btn.disabled = false; return err(r.error); } Acc.startSession(r.user); await flush(); sync.scheduleSync(300); route(); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b && !b.disabled && G[b.dataset.g]) { e.preventDefault(); G[b.dataset.g](b); } });
// the PIN sends itself when its last digit is typed
let pinBusy = false;
document.addEventListener('input', async e => {
  if (e.target.id !== 'gUnlock' || pinBusy) return; const v = e.target.value.replace(/\D/g, ''); e.target.value = v; if (v.length < 5) return;
  pinBusy = true; const r = await Acc.tryPin(v); pinBusy = false;
  if (r.user) { try { sessionStorage.setItem('dh_open', '1'); } catch (x) { /* ignore */ } await flush(); return route(); }
  if (r.wait) return; err(r.error); e.target.value = ''; e.target.focus();
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && gate() && !gate().hidden) { const b = gate().querySelector('.btn.p[data-g]'); if (b && e.target.tagName === 'INPUT') b.click(); } });
