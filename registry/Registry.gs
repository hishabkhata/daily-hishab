// ============================================================
// DAILY HISHAB — Registry (the only server the app needs)
// A small Apps Script web app, bound to your "Master Licenses" Google Sheet.
//   1. Google sign-in helper: swaps the sign-in code for tokens and refreshes them. Google requires a client
//      secret for that, and a secret cannot live in a web page — so it lives here, in Script Properties.
//   2. License Keys: activate a key for a Google account, tell the app whether an account is Pro, and sign the
//      "Pro" stamp that lets an owner's staff run without ads.
// It never sees or stores any customer's accounting data.
//
// It uses the SAME "Licenses" sheet and key format as v3 — keys you already sold keep working, and every
// customer who activated one is Pro in the new app as soon as they sign in with the same Google account.
//
// Deploy: Deploy → New deployment → Web app → Execute as: Me · Who has access: Anyone.
// ============================================================
var REG = { MAX_FAILS_PER_HOUR: 10, KEY_PREFIX: 'DH' };
var REG_COLS_ = ['LicenseId', 'KeyHash', 'Sub', 'Email', 'ActivatedAt', 'DatabaseId', 'Status', 'UpdatedAt'];

function doGet() { return REG_json_({ ok: true, service: 'Daily Hishab Registry', version: '1.1' }); }
function doPost(e) {
  var out;
  try { out = REG_handle_(JSON.parse(e.postData.contents)); }
  catch (x) { out = { ok: false, error: 'Bad request', code: 'BAD_REQUEST' }; }
  return REG_json_(out);
}
function REG_json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function REG_prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }

// ---------------- sheet ----------------
function REG_ss_() { var id = REG_prop_('REGISTRY_SHEET_ID'); return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet(); }
function REG_sheet_() {
  var ss = REG_ss_(), s = ss.getSheetByName('Licenses');
  if (!s) { s = ss.insertSheet('Licenses'); s.getRange(1, 1, 1, REG_COLS_.length).setValues([REG_COLS_]).setFontWeight('bold'); s.setFrozenRows(1); }
  return s;
}
function REG_rows_() {
  var s = REG_sheet_(), d = s.getDataRange().getValues(), h = d[0].map(String), out = [];
  for (var i = 1; i < d.length; i++) { var o = { _row: i + 1 }; h.forEach(function (k, j) { o[k] = d[i][j]; }); out.push(o); }
  return { sheet: s, header: h, rows: out };
}
function REG_update_(t, rowObj, upd) {
  var cur = t.header.map(function (k) { return upd.hasOwnProperty(k) ? upd[k] : rowObj[k]; });
  t.sheet.getRange(rowObj._row, 1, 1, cur.length).setValues([cur]);
}
function REG_sha_(s) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)); }
function REG_keyHash_(normKey) { return REG_sha_('dh-license|' + normKey); }
function REG_norm_(k) { return String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function REG_iso_(v) { return v instanceof Date ? v.toISOString() : String(v || ''); }
function REG_mine_(t, sub) { return t.rows.filter(function (r) { return String(r.Sub) === String(sub) && r.Status === 'Active'; })[0] || null; }
function REG_license_(sub) { var m = REG_mine_(REG_rows_(), sub); return m ? { pro: true, licenseId: String(m.LicenseId) } : { pro: false }; }

// ---------------- Google identity ----------------
function REG_jwt_(idToken) {            // payload of a token we received from Google ourselves, over HTTPS
  try { var p = String(idToken).split('.')[1]; return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p + '==='.slice((p.length + 3) % 4))).getDataAsString()); } catch (e) { return null; }
}
function REG_verify_(idToken) {         // a token the BROWSER sent: have Google check it
  var cid = REG_prop_('GOOGLE_CLIENT_ID');
  if (!cid) return { error: 'The Registry is not configured (GOOGLE_CLIENT_ID).' };
  if (!idToken || String(idToken).split('.').length !== 3) return { error: 'Missing identity' };
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return { error: 'Google identity could not be verified. Sign in again.' };
  var c = JSON.parse(r.getContentText());
  if (c.aud !== cid) return { error: 'Identity token was not issued for Daily Hishab' };
  if (c.iss !== 'https://accounts.google.com' && c.iss !== 'accounts.google.com') return { error: 'Bad token issuer' };
  if (parseInt(c.exp, 10) * 1000 < Date.now()) return { error: 'Identity token expired' };
  if (String(c.email_verified) !== 'true') return { error: 'Google email not verified' };
  if (!c.sub) return { error: 'No account id' };
  return { sub: String(c.sub), email: String(c.email || '').toLowerCase() };
}
function REG_google_(payload) {
  payload.client_id = REG_prop_('GOOGLE_CLIENT_ID'); payload.client_secret = REG_prop_('GOOGLE_CLIENT_SECRET');
  if (!payload.client_id || !payload.client_secret) return { code: 500, body: { error: 'not_configured', error_description: 'The Registry is not configured (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).' } };
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', payload: payload, muteHttpExceptions: true }), body = {};
  try { body = JSON.parse(r.getContentText()); } catch (e) { body = { error: 'bad_response' }; }
  return { code: r.getResponseCode(), body: body };
}
function REG_stamp_(licenseId, bookId) {
  var sig = Utilities.computeHmacSha256Signature(licenseId + '|' + bookId, REG_prop_('STAMP_SECRET'));
  return licenseId + '.' + Utilities.base64EncodeWebSafe(sig).replace(/=+$/, '');
}

// ---------------- requests ----------------
function REG_handle_(req) {
  var action = req && req.action;

  if (action === 'token') {             // sign-in: code → tokens
    var g = REG_google_({ grant_type: 'authorization_code', code: String(req.code || ''), code_verifier: String(req.verifier || ''), redirect_uri: String(req.redirect || '') });
    if (g.code !== 200) return { ok: false, error: 'Google sign-in failed: ' + (g.body.error_description || g.body.error || g.code), code: 'GOOGLE' };
    var p = REG_jwt_(g.body.id_token);
    if (!p || !p.sub || p.aud !== REG_prop_('GOOGLE_CLIENT_ID')) return { ok: false, error: 'Google did not return an identity', code: 'IDENTITY' };
    if (String(p.email_verified) !== 'true') return { ok: false, error: 'Google email not verified', code: 'IDENTITY' };
    return { ok: true, access_token: g.body.access_token, expires_in: g.body.expires_in, refresh_token: g.body.refresh_token || '', id_token: g.body.id_token, scope: g.body.scope || '',
      user: { sub: String(p.sub), email: String(p.email || '').toLowerCase(), name: p.name || '', picture: p.picture || '' }, license: REG_license_(p.sub) };
  }
  if (action === 'refresh') {           // a new one-hour access token (the app calls this in the background)
    var g2 = REG_google_({ grant_type: 'refresh_token', refresh_token: String(req.refresh_token || '') });
    if (g2.code !== 200) return { ok: false, error: g2.body.error_description || g2.body.error || 'refresh failed', code: g2.body.error === 'invalid_grant' ? 'INVALID_GRANT' : 'GOOGLE' };
    var out = { ok: true, access_token: g2.body.access_token, expires_in: g2.body.expires_in, id_token: g2.body.id_token || '' };
    var p2 = g2.body.id_token ? REG_jwt_(g2.body.id_token) : null;
    if (p2 && p2.sub) out.license = REG_license_(p2.sub);
    return out;
  }
  if (action === 'check') {             // staff device: is the "Pro" stamp in this book genuine and still valid?
    var st = String(req.stamp || ''), lid = st.split('.')[0], book = String(req.bookId || '');
    if (!lid || !book || REG_stamp_(lid, book) !== st) return { ok: true, pro: false };
    var row = REG_rows_().rows.filter(function (r) { return String(r.LicenseId) === lid; })[0];
    return { ok: true, pro: !!row && row.Status === 'Active' };
  }

  // everything below is for one verified Google account
  var id = REG_verify_(req && req.idToken);
  if (id.error) return { ok: false, error: id.error, code: 'IDENTITY' };
  if (action === 'lookup') return Object.assign({ ok: true }, REG_license_(id.sub));
  if (action === 'mailme') {            // the monthly report: a short note to the signed-in person's OWN verified address, with the link
    // Only ever to the caller's own address, only a link to a file in Google Drive, at most 3 a day for one account:
    // this cannot be used to send anything to anybody else. No accounting data passes through here.
    var link = String(req.link || ''), month = String(req.month || '').replace(/[^A-Za-z0-9 ]/g, '').slice(0, 30);
    if (!/^https:\/\/(drive|docs)\.google\.com\/[A-Za-z0-9_\-\/]+$/.test(link)) return { ok: false, error: 'Not a Google Drive link', code: 'LINK' };
    var mc = CacheService.getScriptCache(), mk = 'mailme|' + id.sub, sentToday = parseInt(mc.get(mk) || '0', 10) || 0;
    if (sentToday >= 3) return { ok: false, error: 'Already sent today', code: 'LIMIT' };
    if (!id.email) return { ok: false, error: 'No e-mail address', code: 'ADDRESS' };
    try {
      MailApp.sendEmail({ to: id.email, name: 'Daily Hishab', subject: 'Daily Hishab — monthly report' + (month ? ' for ' + month : ''),
        body: 'Your monthly report' + (month ? ' for ' + month : '') + ' is ready.\n\nOpen it (Excel or Google Sheets), one tab for each part of the book and for each report:\n' + link +
          '\n\nThe file is in your own Google Drive, in the folder "Daily Hishab Backups". It was made by the Daily Hishab app on your device; this note carries only the link.' });
    } catch (e) { return { ok: false, error: 'The e-mail could not be sent: ' + e.message, code: 'MAIL' }; }
    mc.put(mk, String(sentToday + 1), 21600);
    return { ok: true, to: id.email };
  }
  if (action === 'stamp') {
    var mine0 = REG_mine_(REG_rows_(), id.sub);
    if (!mine0) return { ok: false, error: 'No License Key is active for this Google account', code: 'NOT_ACTIVATED' };
    if (!/^[A-Za-z0-9_-]{6,60}$/.test(String(req.bookId || ''))) return { ok: false, error: 'Bad book id' };
    if (String(mine0.DatabaseId) !== String(req.bookId)) { var t0 = REG_rows_(); REG_update_(t0, REG_mine_(t0, id.sub), { DatabaseId: req.bookId, UpdatedAt: new Date() }); }
    return { ok: true, stamp: REG_stamp_(String(mine0.LicenseId), String(req.bookId)) };
  }
  if (action !== 'activate') return { ok: false, error: 'Unknown action', code: 'BAD_ACTION' };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'License server busy, try again', code: 'BUSY' };
  try {
    var cache = CacheService.getScriptCache(), fk = 'reg_fail_' + id.sub, fails = parseInt(cache.get(fk) || '0', 10);
    if (fails >= REG.MAX_FAILS_PER_HOUR) return { ok: false, error: 'Too many attempts. Try again in an hour.', code: 'RATE_LIMIT' };
    var t = REG_rows_(), mine = REG_mine_(t, id.sub), hash = REG_keyHash_(REG_norm_(req.licenseKey));
    var hit = t.rows.filter(function (r) { return r.KeyHash === hash; })[0];
    if (!hit) { cache.put(fk, String(fails + 1), 3600); return { ok: false, error: 'This License Key is not valid', code: 'INVALID_KEY' }; }
    if (hit.Sub && String(hit.Sub) !== id.sub) return { ok: false, error: 'This License Key is already activated with another Google account', code: 'ALREADY_ACTIVATED' };
    if (mine && mine.LicenseId !== hit.LicenseId) return { ok: true, pro: true, licenseId: String(mine.LicenseId), note: 'This Google account already has a license; the new key was not used.' };
    if (String(hit.Sub) === id.sub) return { ok: true, pro: true, licenseId: String(hit.LicenseId) };
    var now = new Date();
    REG_update_(t, hit, { Sub: id.sub, Email: id.email, ActivatedAt: now, Status: 'Active', UpdatedAt: now });
    return { ok: true, pro: true, licenseId: String(hit.LicenseId) };
  } finally { lock.releaseLock(); }
}

// ---------------- run these from the editor ----------------
// 1. Run once. Then open Project Settings → Script Properties and fill GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.
function REG_setup() {
  var p = PropertiesService.getScriptProperties(), active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) p.setProperty('REGISTRY_SHEET_ID', active.getId());      // opened from the sheet (Extensions → Apps Script)
  else if (!p.getProperty('REGISTRY_SHEET_ID')) throw new Error('This script was not opened from a sheet. Put the ID of your Master Licenses sheet in Script Properties as REGISTRY_SHEET_ID, then run REG_setup again.');
  if (!p.getProperty('STAMP_SECRET')) p.setProperty('STAMP_SECRET', Utilities.getUuid() + Utilities.getUuid());
  if (!p.getProperty('GOOGLE_CLIENT_ID')) p.setProperty('GOOGLE_CLIENT_ID', '');
  if (!p.getProperty('GOOGLE_CLIENT_SECRET')) p.setProperty('GOOGLE_CLIENT_SECRET', '');
  REG_sheet_();
  Logger.log('Registry ready. Fill GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Script Properties, then deploy as a Web app (Execute as: Me, Access: Anyone).');
}
// 2. Create License Keys. They appear ONCE in the sheet "IssuedKeys"; only their fingerprints are stored in "Licenses".
function REG_generate10() { return REG_generateLicenses(10); }
function REG_generateLicenses(count) {
  count = Math.min(Math.max(parseInt(count, 10) || 10, 1), 500);
  var ss = REG_ss_(), s = REG_sheet_(), issued = ss.getSheetByName('IssuedKeys') || ss.insertSheet('IssuedKeys');
  if (issued.getLastRow() === 0) issued.getRange(1, 1, 1, 3).setValues([['LicenseId', 'LicenseKey', 'CreatedAt']]).setFontWeight('bold');
  var alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', rows = [], keys = [], now = new Date(), existing = {};
  REG_rows_().rows.forEach(function (r) { existing[r.KeyHash] = 1; });
  while (rows.length < count) {
    var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random());
    var chars = ''; for (var i = 0; i < 16; i++) chars += alphabet.charAt((bytes[i] + 256) % alphabet.length);
    var hash = REG_keyHash_(REG.KEY_PREFIX + chars);
    if (existing[hash]) continue; existing[hash] = 1;
    var lid = 'L' + Utilities.formatDate(now, 'GMT', 'yyMMdd') + '-' + Utilities.getUuid().slice(0, 8).toUpperCase();
    rows.push([lid, hash, '', '', '', '', 'Unused', now]);
    keys.push([lid, REG.KEY_PREFIX + '-' + chars.match(/.{4}/g).join('-'), now]);
  }
  s.getRange(s.getLastRow() + 1, 1, rows.length, REG_COLS_.length).setValues(rows);
  issued.getRange(issued.getLastRow() + 1, 1, keys.length, 3).setValues(keys);
  Logger.log(count + ' keys created. Copy them from the sheet "IssuedKeys" to your sales records, then delete that sheet.');
  return count;
}
// Take a licence back (refund, abuse): the account becomes Free at its next sign-in refresh (within the hour).
function REG_revoke(licenseId) {
  var t = REG_rows_(), r = t.rows.filter(function (x) { return String(x.LicenseId) === String(licenseId); })[0];
  if (!r) return 'Not found'; REG_update_(t, r, { Status: 'Revoked', UpdatedAt: new Date() }); return 'Revoked ' + licenseId;
}
