// Daily Hishab — ads for Free-plan users. Pro users: no ad is requested and no ad script is ever loaded.
//   strip         bottom of the screen: a banner on the Dashboard, a native ad on every other page
//   interstitial  after an entry is saved, a moment later, at most one every few minutes (Google Play rule)
//   rewarded      watched by choice to open a Pro page; skippable after a few seconds; the page then stays open until Logout
// Providers (config.js → ADS.provider):  'off' nothing · 'test' labelled placeholders · 'gpt' Google Ad Manager
import { plan } from './account.js';

const C = () => (globalThis.DH_CONFIG || {}).ADS || {};
const prov = () => (C().provider === 'gpt' || C().provider === 'test' ? C().provider : 'off');
const unit = k => C()[k] || '';
const has = k => prov() === 'test' || (prov() === 'gpt' && !!unit(k));
export const adsOn = () => plan() === 'free' && prov() !== 'off';
const $ = id => document.getElementById(id);
let kind = 'none', filled = false, kbd = false, baseH = 0, lastFull = 0;
const unlocked = new Set();

function layout() { const on = kind !== 'none' && !kbd && filled, z = $('adz'); if (!z) return; z.hidden = !on; document.body.classList.toggle('has-ad', on); document.body.classList.toggle('ad-native', on && kind === 'native'); }
if (typeof window !== 'undefined' && window.visualViewport) visualViewport.addEventListener('resize', () => { const h = visualViewport.height; if (h > baseH) baseH = h; const k = h < baseH * 0.75; if (k !== kbd) { kbd = k; layout(); } });

// ---- placeholders
function testZone() { $('adSlot').innerHTML = kind === 'banner' ? '<div class="ad-t"><b>Test ad</b> · banner 320×50</div>' : '<div class="ad-t ad-tn"><span class="ad-ic">◆</span><span><b>Test native ad</b><small>Headline and button come from the advertiser</small></span><span class="ad-cta">Open</span></div>'; }
function testFull(title, skip, total, cb) {
  const full = $('adFull'), t0 = Date.now(); let done = false;
  full.innerHTML = '<div class="ad-f"><div class="ad-f-top"><span class="ad-tag">Ad</span><button id="adFullX" disabled></button></div><div class="ad-f-body"><div class="ad-f-ic">▶</div><h2>' + title + '</h2><p>Test ad — a real ad appears here once your ad units are approved.</p></div></div>';
  full.hidden = false;
  const x = $('adFullX'), sec = () => Math.floor((Date.now() - t0) / 1000);
  const paint = () => { const s = sec(); x.disabled = s < skip; x.textContent = s < skip ? 'Skip in ' + (skip - s) : total && s < total ? 'Skip ad ✕' : 'Close ✕'; };
  const iv = setInterval(paint, 250); paint();
  x.onclick = () => { if (done) return; done = true; clearInterval(iv); full.hidden = true; full.innerHTML = ''; cb({ seconds: sec(), completed: !total || sec() >= total }); };
}

// ---- Google Ad Manager (Google Publisher Tag)
let gptOn = false, zoneSlot = null, zoneAt = 0, intSlot = null, intReady = null, rw = null;
function gpt(fn) {
  window.googletag = window.googletag || { cmd: [] };
  if (!gptOn) {
    gptOn = true; const s = document.createElement('script'); s.async = true; s.src = 'https://securepubads.g.doubleclick.net/tag/js/gpt.js'; document.head.appendChild(s);
    googletag.cmd.push(() => {
      const p = googletag.pubads();
      p.addEventListener('slotRenderEnded', e => { if (e.slot === zoneSlot) { filled = !e.isEmpty; layout(); } if (rw && e.slot === rw.slot && e.isEmpty) rwEnd(true); });
      p.addEventListener('gameManualInterstitialSlotReady', e => { if (e.slot === intSlot) intReady = e; });
      p.addEventListener('gameManualInterstitialSlotClosed', e => { if (e.slot === intSlot) intPrep(); });
      p.addEventListener('rewardedSlotReady', e => { if (rw && e.slot === rw.slot && !rw.at) { rw.at = Date.now(); e.makeRewardedVisible(); } });
      p.addEventListener('rewardedSlotGranted', e => { if (rw && e.slot === rw.slot) rw.granted = true; });
      p.addEventListener('rewardedSlotClosed', e => { if (rw && e.slot === rw.slot) rwEnd(false); });
      googletag.enableServices();
    });
  }
  googletag.cmd.push(fn);
}
function gptZone() { gpt(() => { if (zoneSlot) { googletag.destroySlots([zoneSlot]); zoneSlot = null; } $('adSlot').innerHTML = ''; if (kind === 'none') return;
  zoneSlot = googletag.defineSlot(unit(kind), kind === 'banner' ? [[320, 50]] : ['fluid', [320, 100]], 'adSlot'); if (!zoneSlot) return; zoneSlot.addService(googletag.pubads()); zoneAt = Date.now(); googletag.display('adSlot'); }); }
function intPrep() { if (!unit('interstitial')) return; gpt(() => { if (intSlot) googletag.destroySlots([intSlot]); intReady = null; intSlot = googletag.defineOutOfPageSlot(unit('interstitial'), googletag.enums.OutOfPageFormat.GAME_MANUAL_INTERSTITIAL); if (intSlot) { intSlot.addService(googletag.pubads()); googletag.display(intSlot); } }); }
function rwEnd(empty) { const r = rw; if (!r) return; rw = null; clearTimeout(r.to); try { googletag.destroySlots([r.slot]); } catch (e) { /* ignore */ } const secs = r.at ? (Date.now() - r.at) / 1000 : 0; r.cb(empty ? { unavailable: true } : { granted: !!r.granted || secs >= r.skip }); }

// ---- what the app calls
// The strip for the page being shown.
export function zone(page) {
  let k = !adsOn() ? 'none' : page === 'dashboard' ? 'banner' : 'native'; if (k !== 'none' && !has(k)) k = 'none';
  const same = k === kind; kind = k; if (!same) filled = prov() === 'test' && k !== 'none'; layout();
  if (prov() === 'test') { if (k === 'none') { if ($('adSlot')) $('adSlot').innerHTML = ''; } else testZone(); return; }
  if (prov() !== 'gpt' || (k === 'none' && !gptOn)) return;
  if (same && k !== 'none' && zoneSlot) { if (Date.now() - zoneAt >= 30000) { zoneAt = Date.now(); googletag.cmd.push(() => googletag.pubads().refresh([zoneSlot])); } return; }
  gptZone(); if (k !== 'none' && !intSlot) intPrep();
}
// After an entry was saved. `busy()` says whether the user has already opened the next form.
export function afterEntry(busy) {
  if (!adsOn() || C().INTERSTITIAL_AFTER_ENTRY === false || !has('interstitial')) return;
  if (Date.now() - lastFull < (C().INTERSTITIAL_MIN_GAP_SECONDS === undefined ? 180 : C().INTERSTITIAL_MIN_GAP_SECONDS) * 1000) return;
  setTimeout(() => { if (busy && busy()) return;
    if (prov() === 'test') { lastFull = Date.now(); testFull('Full-screen ad', 2, 0, () => {}); }
    else if (intReady) { lastFull = Date.now(); const e = intReady; intReady = null; e.makeGameManualInterstitialVisible(); } else if (!intSlot) intPrep(); }, 700);
}
export const isProFeature = key => (C().PRO_PAGES || ['tax', 'reports']).concat(['backup', 'staff', 'currency']).indexOf(key) >= 0;
export const needsAd = key => adsOn() && isProFeature(key) && !unlocked.has(key === 'staff' || key === 'currency' || key === 'backup' ? 'settings' : key);
// Open a Pro feature: Pro users at once; Free users after a rewarded ad (or at once when no ad is available).
export function gate(key, open) {
  if (!needsAd(key)) return open();
  const group = key === 'staff' || key === 'currency' || key === 'backup' ? 'settings' : key, skip = C().REWARD_SKIP_SECONDS === undefined ? 5 : C().REWARD_SKIP_SECONDS;
  const done = r => { if (r.unavailable || r.granted) { unlocked.add(group); open(); } };
  if (!has('rewarded')) return done({ unavailable: true });
  if (prov() === 'test') return testFull('Watch to open this page', skip, 15, r => done({ granted: r.completed || r.seconds >= skip }));
  if (rw) return;
  gpt(() => { const s = googletag.defineOutOfPageSlot(unit('rewarded'), googletag.enums.OutOfPageFormat.REWARDED); if (!s) return done({ unavailable: true });
    rw = { slot: s, cb: done, skip, granted: false, at: 0 }; rw.to = setTimeout(() => { if (rw && !rw.at) rwEnd(true); }, 8000); s.addService(googletag.pubads()); googletag.display(s); });
}
export function resetSession() { unlocked.clear(); }
