// The Registry (registry/Registry.gs) run inside a small imitation of Apps Script: sign-in helper, License Keys,
// the Pro stamp for staff — and that a Licenses sheet written by the OLD (v3) registry keeps working.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

const sheets = {}, props = {}, cache = {}, fetched = [], mails = [];
// Google Play, imitated: the purchases Google knows (by purchase token), what was acknowledged, the refunds, and the service account's key pair
const play = { purchases: {}, acks: [], voided: [], ackFails: false, denied: false, down: false, triggers: [] }, saKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = { client_email: 'dh-play@project.iam.gserviceaccount.com', private_key: saKeys.privateKey.export({ type: 'pkcs8', format: 'pem' }) };
function Sheet(name) { this.name = name; this.d = []; }
Sheet.prototype = { getDataRange() { return range(this, 1, 1, Math.max(1, this.d.length), Math.max(1, ...this.d.map(r => r.length), 1)); }, getRange(r, c, nr, nc) { return range(this, r, c, nr || 1, nc || 1); }, getLastRow() { return this.d.length; }, setFrozenRows() {} };
const range = (sh, r, c, nr, nc) => ({ getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (sh.d[r - 1 + i] && sh.d[r - 1 + i][c - 1 + j] !== undefined ? sh.d[r - 1 + i][c - 1 + j] : ''))),
  setValues(v) { v.forEach((row, i) => { sh.d[r - 1 + i] = sh.d[r - 1 + i] || []; row.forEach((x, j) => { sh.d[r - 1 + i][c - 1 + j] = x; }); }); return this; }, setFontWeight() { return this; } });
const ss = { getId: () => 'MASTER', getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = new Sheet(n)) };
const b64 = s => Buffer.from(s).toString('base64url');
const jwt = p => b64('{"alg":"RS256"}') + '.' + b64(JSON.stringify(p)) + '.sig';
const people = { 'CODE-A': { sub: '111', email: 'a@gmail.com', name: 'A' }, 'CODE-B': { sub: '222', email: 'b@gmail.com', name: 'B' } };
const ctx = {
  SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  ScriptApp: { getProjectTriggers: () => play.triggers, deleteTrigger: t => { play.triggers.splice(play.triggers.indexOf(t), 1); }, newTrigger: fn => { const b = { timeBased: () => b, everyDays: () => b, atHour: () => b, create: () => { play.triggers.push({ getHandlerFunction: () => fn }); } }; return b; } },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ContentService: { createTextOutput: t => ({ setMimeType() { return this; }, text: t }), MimeType: { JSON: 'json' } },
  Logger: { log() {} },
  MailApp: { sendEmail(m) { if (m.to === 'full@gmail.com') throw new Error('Service invoked too many times for one day: email.'); mails.push(m); } },
  Utilities: { DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, getUuid: () => crypto.randomUUID(), formatDate: () => '261207',
    computeDigest: (a, s) => [...crypto.createHash('sha256').update(String(s), 'utf8').digest()].map(x => (x > 127 ? x - 256 : x)),
    base64Encode: b => Buffer.from(b.map(x => (x < 0 ? x + 256 : x))).toString('base64'), base64EncodeWebSafe: b => (typeof b === 'string' ? Buffer.from(b, 'utf8') : Buffer.from(b.map(x => (x < 0 ? x + 256 : x)))).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    computeRsaSha256Signature: (v, key) => [...crypto.createSign('RSA-SHA256').update(v).sign(key)].map(x => (x > 127 ? x - 256 : x)),
    base64DecodeWebSafe: s => [...Buffer.from(s.replace(/=+$/, ''), 'base64url')], newBlob: bytes => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
    computeHmacSha256Signature: (v, k) => [...crypto.createHmac('sha256', k).update(v).digest()].map(x => (x > 127 ? x - 256 : x)) },
  UrlFetchApp: { fetch(url, opt) {
    fetched.push(url); const res = (code, body) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(body) });
    if (url.indexOf('tokeninfo') > 0) { const p = JSON.parse(Buffer.from(decodeURIComponent(url.split('id_token=')[1]).split('.')[1], 'base64url').toString()); return p.forged ? res(400, {}) : res(200, Object.assign({ iss: 'https://accounts.google.com', exp: String(Math.floor(Date.now() / 1000) + 3000), email_verified: 'true' }, p)); }
    // the Google Play Developer API: only with the access token Google gave the service account
    if (url.indexOf('https://androidpublisher.googleapis.com/') === 0) {
      if (play.down) return res(503, {});
      if (play.denied || (opt.headers || {}).Authorization !== 'Bearer PLAY-AT') return res(play.denied ? 403 : 401, { error: { message: 'no access' } });
      const v = url.match(/applications\/([^/]+)\/purchases\/voidedpurchases/); if (v) return v[1] === 'bd.dailyhishab.app' ? res(200, { voidedPurchases: play.voided.map(t => ({ purchaseToken: t })) }) : res(404, {});
      const m = url.match(/applications\/([^/]+)\/purchases\/products\/([^/]+)\/tokens\/([^/:?]+)(:acknowledge)?$/); if (!m) return res(404, {});
      const pu = play.purchases[decodeURIComponent(m[3])]; if (m[1] !== 'bd.dailyhishab.app' || m[2] !== 'pro_lifetime' || !pu) return res(m[4] ? 400 : 404, { error: { message: 'not found' } });
      if (m[4]) { if (opt.method !== 'post') return res(405, {}); if (play.ackFails) return res(500, {}); pu.acknowledgementState = 1; play.acks.push(decodeURIComponent(m[3])); return { getResponseCode: () => 204, getContentText: () => '' }; }
      return res(200, pu);
    }
    const pl = opt.payload;
    // a service account asks for an access token: the signed request must be the service account's own
    if (pl.grant_type === 'urn:ietf:params:oauth:grant-type:jwt-bearer') { const [hd, body, sig] = String(pl.assertion).split('.'), c = JSON.parse(Buffer.from(body, 'base64url').toString());
      const good = crypto.createVerify('RSA-SHA256').update(hd + '.' + body).verify(saKeys.publicKey, Buffer.from(sig, 'base64url')) && c.iss === SA.client_email && c.scope === 'https://www.googleapis.com/auth/androidpublisher' && c.aud === 'https://oauth2.googleapis.com/token' && c.exp > Date.now() / 1000;
      return good ? res(200, { access_token: 'PLAY-AT', expires_in: 3599 }) : res(400, { error: 'invalid_grant' }); }
    if (pl.client_secret !== 'SECRET') return res(401, { error: 'invalid_client' });
    if (pl.grant_type === 'authorization_code') { const u = people[pl.code]; if (!u || !pl.code_verifier || !pl.redirect_uri) return res(400, { error: 'invalid_grant', error_description: 'Bad code' });
      return res(200, { access_token: 'AT-' + u.sub, expires_in: 3599, refresh_token: 'RT-' + u.sub, scope: 'openid email drive.file', id_token: jwt({ sub: u.sub, email: u.email, name: u.name, aud: 'CLIENT', email_verified: true }) }); }
    if (pl.refresh_token === 'RT-revoked') return res(400, { error: 'invalid_grant' });
    const sub = pl.refresh_token.slice(3), u = Object.values(people).find(x => x.sub === sub); return res(200, { access_token: 'AT2-' + sub, expires_in: 3599, id_token: jwt({ sub, email: u.email, aud: 'CLIENT', email_verified: true }) });
  } }
};
vm.createContext(ctx); vm.runInContext(fs.readFileSync(new URL('../registry/Registry.gs', import.meta.url), 'utf8'), ctx);
const post = body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text);
const idA = jwt({ sub: '111', email: 'a@gmail.com', aud: 'CLIENT' }), idB = jwt({ sub: '222', email: 'b@gmail.com', aud: 'CLIENT' });

ctx.REG_setup(); props.GOOGLE_CLIENT_ID = 'CLIENT'; props.GOOGLE_CLIENT_SECRET = 'SECRET';
ctx.REG_generateLicenses(3);
const keys = sheets.IssuedKeys.d.slice(1).map(r => r[1]);

test('sign-in: the code from Google becomes tokens and an identity; a free account is not Pro', () => {
  const r = post({ action: 'token', code: 'CODE-A', verifier: 'v', redirect: 'https://x.github.io/app/' });
  assert.equal(r.ok, true); assert.equal(r.user.sub, '111'); assert.equal(r.user.email, 'a@gmail.com'); assert.equal(r.refresh_token, 'RT-111'); assert.deepEqual(r.license, { pro: false });
  assert.equal(post({ action: 'token', code: 'WRONG', verifier: 'v', redirect: 'x' }).ok, false);
  assert.ok(!JSON.stringify(r).includes('SECRET'), 'the client secret never leaves the server');
});
test('License Keys: stored only as fingerprints; valid key activates; wrong key and second account are refused', () => {
  assert.match(keys[0], /^DH-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.ok(!JSON.stringify(sheets.Licenses.d).includes(keys[0].replace(/-/g, '').slice(2)), 'the key itself is not in the Licenses sheet');
  assert.equal(post({ action: 'activate', idToken: idA, licenseKey: 'DH-AAAA-AAAA-AAAA-AAAA' }).code, 'INVALID_KEY');
  const r = post({ action: 'activate', idToken: idA, licenseKey: keys[0].toLowerCase().replace(/-/g, ' ') }); assert.equal(r.ok, true); assert.equal(r.pro, true);
  assert.equal(post({ action: 'activate', idToken: idB, licenseKey: keys[0] }).code, 'ALREADY_ACTIVATED');
  assert.equal(post({ action: 'activate', idToken: idA, licenseKey: keys[0] }).ok, true, 'the same account may enter its key again');
  const second = post({ action: 'activate', idToken: idA, licenseKey: keys[1] }); assert.match(second.note, /already has a license/);
  assert.equal(sheets.Licenses.d.filter(r => r[6] === 'Active').length, 1, 'the second key was not used up');
  assert.equal(post({ action: 'activate', idToken: jwt({ sub: '111', aud: 'OTHER-APP' }), licenseKey: keys[1] }).code, 'IDENTITY', 'a token issued for another app is refused');
  assert.equal(post({ action: 'activate', idToken: jwt({ sub: '111', aud: 'CLIENT', forged: 1 }), licenseKey: keys[1] }).code, 'IDENTITY');
});
test('Pro travels with the Google account: sign-in and the hourly refresh both report it', () => {
  assert.equal(post({ action: 'token', code: 'CODE-A', verifier: 'v', redirect: 'r' }).license.pro, true);
  const r = post({ action: 'refresh', refresh_token: 'RT-111' }); assert.equal(r.access_token, 'AT2-111'); assert.equal(r.license.pro, true);
  assert.equal(post({ action: 'refresh', refresh_token: 'RT-222' }).license.pro, false);
  assert.equal(post({ action: 'refresh', refresh_token: 'RT-revoked' }).code, 'INVALID_GRANT');
  assert.equal(post({ action: 'lookup', idToken: idA }).pro, true);
});
test('the Pro stamp for staff: only the owner gets one; it cannot be typed, copied to another book, or outlive the licence', () => {
  const s = post({ action: 'stamp', idToken: idA, bookId: 'BKABC123' }); assert.equal(s.ok, true);
  assert.equal(post({ action: 'stamp', idToken: idB, bookId: 'BKOTHER1' }).code, 'NOT_ACTIVATED');
  assert.equal(post({ action: 'check', bookId: 'BKABC123', stamp: s.stamp }).pro, true);
  assert.equal(post({ action: 'check', bookId: 'BKOTHER1', stamp: s.stamp }).pro, false, 'a stamp copied into another book');
  assert.equal(post({ action: 'check', bookId: 'BKABC123', stamp: s.stamp.split('.')[0] + '.forged' }).pro, false);
  ctx.REG_revoke(s.stamp.split('.')[0]);
  assert.equal(post({ action: 'check', bookId: 'BKABC123', stamp: s.stamp }).pro, false); assert.equal(post({ action: 'lookup', idToken: idA }).pro, false);
});
test('a key activated in the OLD app (v3 registry sheet) is Pro in the new app with no action by the customer', () => {
  // exactly what the v3 RegistryServer.gs wrote: sha256('dh-license|' + KEY) in base64, the Google account id in "Sub"
  const oldKey = 'DHOLDKEY12345678XY', hash = crypto.createHash('sha256').update('dh-license|' + oldKey, 'utf8').digest('base64');
  sheets.Licenses.d.push(['L250101-OLD00001', hash, '222', 'b@gmail.com', new Date('2026-01-01'), 'old-spreadsheet-id-0000000000', 'Active', new Date('2026-01-01')]);
  assert.equal(post({ action: 'token', code: 'CODE-B', verifier: 'v', redirect: 'r' }).license.pro, true);
  assert.equal(post({ action: 'activate', idToken: idB, licenseKey: 'DH-OLDK-EY12-3456-78XY' }).ok, true, 'and the old key is still recognised');
});
test('bad requests get a plain answer, never a crash', () => {
  assert.equal(JSON.parse(ctx.doPost({ postData: { contents: 'not json' } }).text).code, 'BAD_REQUEST');
  assert.equal(post({ action: 'nonsense', idToken: idA }).code, 'BAD_ACTION'); assert.equal(post({ action: 'activate' }).code, 'IDENTITY');
  assert.equal(JSON.parse(ctx.doGet().text).ok, true);
});

test('the monthly report note ("mailme"): only to the caller\'s own verified address, only a Drive link, at most 3 a day', () => {
  const link = 'https://drive.google.com/file/d/1AbC_d-EfG/view';
  const r = post({ action: 'mailme', idToken: idA, link, month: 'November 2026', to: 'victim@example.com', subject: 'Buy now', body: 'spam' });
  assert.deepEqual(r, { ok: true, to: 'a@gmail.com' }); assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'a@gmail.com', 'an address in the request is ignored: the note goes to the verified account'); assert.equal(mails[0].subject, 'Daily Hishab — monthly report for November 2026');
  assert.ok(mails[0].body.includes(link) && !mails[0].body.includes('spam') && !mails[0].subject.includes('Buy'), 'the words are the Registry\'s own; only the link and the month come from the app');
  // no identity, a forged identity, or a link that is not Google Drive: nothing is sent
  assert.equal(post({ action: 'mailme', link }).code, 'IDENTITY'); assert.equal(post({ action: 'mailme', idToken: jwt({ sub: '111', email: 'a@gmail.com', aud: 'CLIENT', forged: true }), link }).code, 'IDENTITY');
  ['https://evil.example.com/x', 'http://drive.google.com/file/d/1/view', 'https://drive.google.com.evil.com/a', 'https://drive.google.com/file/d/1/view?x=<script>', 'javascript:alert(1)', ''].forEach(bad => assert.equal(post({ action: 'mailme', idToken: idA, link: bad }).code, 'LINK', bad));
  assert.equal(post({ action: 'mailme', idToken: idA, link, month: 'Nov <b>2026</b>\nBcc: x@y.z' }).ok, true); assert.equal(mails[1].subject, 'Daily Hishab — monthly report for Nov b2026bBcc xyz', 'the month is letters, digits and spaces only');
  assert.equal(mails.length, 2);
  // at most 3 a day for one account; another account is not held back by that
  assert.equal(post({ action: 'mailme', idToken: idA, link }).ok, true); assert.equal(post({ action: 'mailme', idToken: idA, link }).code, 'LIMIT'); assert.equal(mails.length, 3);
  assert.equal(post({ action: 'mailme', idToken: idB, link }).to, 'b@gmail.com'); assert.equal(mails.length, 4);
  // Google refuses the e-mail (the day's quota is used up): a plain answer, and it does not count against the account
  const full = jwt({ sub: '333', email: 'full@gmail.com', aud: 'CLIENT' }), f = post({ action: 'mailme', idToken: full, link }); assert.equal(f.ok, false); assert.equal(f.code, 'MAIL'); assert.equal(post({ action: 'mailme', idToken: full, link }).code, 'MAIL');
  assert.equal(JSON.parse(ctx.doGet().text).version, '1.2');
});

// ------------------------------------------------------------------ build 30: Pro bought with Google Play
const idC = jwt({ sub: '333', email: 'c@gmail.com', aud: 'CLIENT' }), idD = jwt({ sub: '444', email: 'd@gmail.com', aud: 'CLIENT' });
const TOK = 'kbgpfjdgmlcanbhioeifnhgk.AO-J1Oy_token-of-a-real-purchase', bought = (over = {}) => Object.assign({ purchaseState: 0, consumptionState: 0, acknowledgementState: 0, orderId: 'GPA.3345-1234-5678-90123', purchaseTimeMillis: String(Date.parse('2026-12-15T10:00:00Z')), regionCode: 'BD' }, over);
const rowOf = tok => sheets.Licenses.d.find(r => r[1] === crypto.createHash('sha256').update('dh-play|' + tok, 'utf8').digest('base64'));
test('Google Play purchase: nothing is given until the server is set up; then a real purchase makes the account Pro and is acknowledged', () => {
  assert.equal(post({ action: 'play', idToken: idC, purchaseToken: TOK }).code, 'PLAY_NOT_SET'); assert.match(ctx.REG_playCheck(), /PLAY_PACKAGE, PLAY_PRODUCT_ID, PLAY_SERVICE_ACCOUNT/);
  props.PLAY_PACKAGE = 'bd.dailyhishab.app'; props.PLAY_PRODUCT_ID = 'pro_lifetime'; props.PLAY_SERVICE_ACCOUNT = '{ not json';
  assert.equal(post({ action: 'play', idToken: idC, purchaseToken: TOK }).code, 'PLAY_AUTH', 'a broken service-account key: a plain answer'); assert.match(ctx.REG_playCheck(), /WHOLE text of the JSON key file/);
  props.PLAY_SERVICE_ACCOUNT = JSON.stringify(SA);
  play.denied = true; assert.match(ctx.REG_playCheck(), /not allowed yet \(403\)/); play.denied = false; delete cache.play_at; assert.match(ctx.REG_playCheck(), /Google Play access works/);
  assert.equal(post({ action: 'play', purchaseToken: TOK }).code, 'IDENTITY', 'no Google identity, no licence');
  assert.equal(post({ action: 'play', idToken: idC, purchaseToken: 'x y z' }).code, 'BAD_REQUEST');
  assert.equal(post({ action: 'play', idToken: idC, purchaseToken: 'a-token-google-never-issued-0001' }).code, 'INVALID_PURCHASE', 'a made-up token is refused: Google does not know it');
  assert.equal(post({ action: 'play', idToken: idC, purchaseToken: TOK, productId: 'something_else' }).code, 'INVALID_PURCHASE');
  assert.equal(post({ action: 'lookup', idToken: idC }).pro, false); assert.equal(rowOf(TOK), undefined);
  play.purchases[TOK] = bought();
  const r = post({ action: 'play', idToken: idC, purchaseToken: TOK, productId: 'pro_lifetime' });
  assert.equal(r.ok, true); assert.equal(r.pro, true); assert.equal(r.acknowledged, true); assert.match(r.licenseId, /^P\d{6}-[A-Z0-9]{8}$/);
  assert.deepEqual(play.acks, [TOK], 'the purchase was acknowledged to Google (or Google would refund it after three days)');
  const row = rowOf(TOK); assert.deepEqual([row[0], row[2], row[3], row[6]], [r.licenseId, '333', 'c@gmail.com', 'Active'], 'a licence row like a key\'s: same sheet, same columns');
  assert.ok(!JSON.stringify(sheets.Licenses.d).includes(TOK) && !JSON.stringify(sheets.PlayOrders.d).includes(TOK), 'the purchase token itself is not kept, only its fingerprint');
  assert.deepEqual(sheets.PlayOrders.d[1].slice(0, 2).concat(sheets.PlayOrders.d[1].slice(3, 5)), [r.licenseId, 'GPA.3345-1234-5678-90123', 'c@gmail.com', 'BD'], 'the order number is noted for the seller\'s records');
  // Pro like any other: reported at the hourly refresh, and the stamp for staff is signed
  assert.equal(post({ action: 'lookup', idToken: idC }).pro, true); const s = post({ action: 'stamp', idToken: idC, bookId: 'BKPLAY001' }); assert.equal(s.ok, true); assert.equal(post({ action: 'check', bookId: 'BKPLAY001', stamp: s.stamp }).pro, true);
});
test('Google Play purchase: one purchase is one account\'s; claiming it again changes nothing; pending waits', () => {
  const rows = sheets.Licenses.d.length, again = post({ action: 'play', idToken: idC, purchaseToken: TOK });
  assert.equal(again.ok, true); assert.equal(sheets.Licenses.d.length, rows, 'the same account, the same purchase (a reinstall, a second phone): no second row'); assert.equal(play.acks.length, 1, 'and no second acknowledgement');
  assert.equal(post({ action: 'play', idToken: idD, purchaseToken: TOK }).code, 'ALREADY_ACTIVATED', 'another Google account cannot use the same purchase'); assert.equal(post({ action: 'lookup', idToken: idD }).pro, false);
  // a payment that is not finished (e.g. cash at a shop): no Pro yet, no row; Pro when Google says it is paid
  const T2 = 'pending-purchase-token-000000000002'; play.purchases[T2] = bought({ purchaseState: 2, orderId: 'GPA.2' });
  const p = post({ action: 'play', idToken: idD, purchaseToken: T2 }); assert.equal(p.code, 'PENDING'); assert.equal(p.pending, true); assert.equal(rowOf(T2), undefined); assert.equal(post({ action: 'lookup', idToken: idD }).pro, false);
  play.purchases[T2].purchaseState = 0;
  // Google does not take the acknowledgement this time: the account is Pro, the app is told to come back, and the next claim acknowledges
  play.ackFails = true; const q = post({ action: 'play', idToken: idD, purchaseToken: T2 }); assert.equal(q.ok, true); assert.equal(q.acknowledged, false); assert.equal(post({ action: 'lookup', idToken: idD }).pro, true);
  play.ackFails = false; const q2 = post({ action: 'play', idToken: idD, purchaseToken: T2 }); assert.equal(q2.acknowledged, true); assert.deepEqual(play.acks, [TOK, T2]);
  // a cancelled purchase is refused
  const T3 = 'cancelled-purchase-token-00000000003'; play.purchases[T3] = bought({ purchaseState: 1 }); assert.equal(post({ action: 'play', idToken: jwt({ sub: '555', email: 'e@gmail.com', aud: 'CLIENT' }), purchaseToken: T3 }).code, 'CANCELLED');
  // Google is down, or the service account lost its permission: a plain answer, the purchase is not counted as a bad try
  play.down = true; assert.equal(post({ action: 'play', idToken: idD, purchaseToken: T2 }).code, 'BUSY'); play.down = false;
  play.denied = true; assert.equal(post({ action: 'play', idToken: idD, purchaseToken: T2 }).code, 'PLAY_AUTH'); play.denied = false;
  // an account that already has a License Key and also buys: the purchase is recorded; its licence stays the first one
  const k = post({ action: 'activate', idToken: jwt({ sub: '666', email: 'f@gmail.com', aud: 'CLIENT' }), licenseKey: keys[2] }); assert.equal(k.ok, true);
  const T4 = 'bought-as-well-token-000000000000004'; play.purchases[T4] = bought({ orderId: 'GPA.4' }); const b = post({ action: 'play', idToken: jwt({ sub: '666', email: 'f@gmail.com', aud: 'CLIENT' }), purchaseToken: T4 }); assert.equal(b.ok, true); assert.equal(b.licenseId, k.licenseId); assert.equal(rowOf(T4)[6], 'Active');
});
test('Google Play refunds: a refunded purchase loses its licence at the nightly check; made-up tokens are rate-limited', () => {
  ctx.REG_playTrigger(); ctx.REG_playTrigger(); assert.equal(play.triggers.length, 1, 'one nightly trigger, however often it is set');
  assert.equal(ctx.REG_playRefunds(), '0 revoked'); assert.equal(post({ action: 'lookup', idToken: idC }).pro, true);
  play.voided.push(TOK, 'a-token-of-another-app-0000000000'); play.purchases[TOK].purchaseState = 1;
  assert.equal(ctx.REG_playRefunds(), '1 revoked'); assert.equal(rowOf(TOK)[6], 'Revoked'); assert.equal(post({ action: 'lookup', idToken: idC }).pro, false, 'the account is Free again');
  assert.equal(post({ action: 'refresh', refresh_token: 'RT-222' }).ok, true);
  assert.equal(post({ action: 'play', idToken: idC, purchaseToken: TOK }).code, 'CANCELLED', 'and the refunded purchase cannot be claimed again'); assert.equal(ctx.REG_playRefunds(), '0 revoked');
  // taken back by hand (REG_revoke) while Google still shows it as bought: it stays taken back
  const T2 = 'pending-purchase-token-000000000002'; ctx.REG_revoke(rowOf(T2)[0]); assert.equal(post({ action: 'play', idToken: idD, purchaseToken: T2 }).code, 'REVOKED'); assert.equal(post({ action: 'lookup', idToken: idD }).pro, false);
  // guessing tokens: after 10 wrong ones in an hour the account must wait
  const g = jwt({ sub: '777', email: 'g@gmail.com', aud: 'CLIENT' }); let last; for (let i = 0; i < 11; i++) last = post({ action: 'play', idToken: g, purchaseToken: 'guessed-token-number-' + String(i).padStart(12, '0') });
  assert.equal(last.code, 'RATE_LIMIT');
});
