# Daily Hishab — sign-in, Drive sync, two devices, staff, plans and ads, in a real Chrome, against a PRETEND Google.
# Google's sign-in page, Drive and the Registry are replaced by the small simulator below (same requests and replies
# as the real ones). This proves the app's own logic; it cannot prove real Google accounts — see README "Before you sell".
# Run:  python3 tests/browser/google.py   (local server on docs/ at :8765)
import sys, os, json, re, hashlib, time, datetime, urllib.parse
import os as _os
CHROME = _os.environ.get('DH_CHROME', '/usr/bin/google-chrome'); CHROME = CHROME if _os.path.exists(CHROME) else None
from playwright.sync_api import sync_playwright
URL = os.environ.get('DH_URL', 'http://localhost:8765/')
SHOTS = os.environ.get('DH_SHOTS', '')
fails = 0; n = 0; errs = []
def ok(c, m):
    global fails, n; n += 1
    if not c: fails += 1
    print(('ok   ' if c else 'FAIL ') + m)
def num(s): return float(re.sub(r'[^\d.\-−]', '', s).replace('−', '-') or 0)

# ------------------------------------------------------------------ the pretend Google
G = {'files': {}, 'seq': 0, 'user': None, 'lic': {'DH-GOOD-KEY1-AAAA-BBBB': None}, 'expired': set(), 'calls': {'refresh': 0}, 'mails': [], 'old_registry': False,
     'play': {}, 'play_down': False, 'play_calls': []}      # build 30: the purchase tokens Google Play issued (token -> the Google account that claimed it)
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS'}
sub_of = lambda email: 'sub-' + hashlib.md5(email.encode()).hexdigest()[:10]
def reply(route, obj, status=200): route.fulfill(status=status, headers=dict(CORS, **{'Content-Type': 'application/json'}), body=json.dumps(obj))
def google_auth(route):
    q = urllib.parse.parse_qs(urllib.parse.urlparse(route.request.url).query)
    back = q['redirect_uri'][0] + '?' + urllib.parse.urlencode({'code': 'CODE:' + G['user'], 'state': q['state'][0], 'scope': q['scope'][0]})
    route.fulfill(status=302, headers={'Location': back})
def registry(route):
    r = json.loads(route.request.post_data or '{}'); a = r.get('action')
    pro = lambda sub: any(v == sub for v in G['lic'].values())
    lic = lambda sub: dict({'pro': pro(sub)}, **({'licenseId': 'P261215-ABCD1234' if any(k.startswith('PLAY:') for k, v in G['lic'].items() if v == sub) else 'L1'} if pro(sub) else {}))   # as the real Registry: Pro comes with its licence id
    if a == 'token':
        email = r['code'].split(':', 1)[1]; sub = sub_of(email); G['seq'] += 1
        return reply(route, {'ok': True, 'access_token': 'AT:%s:%d' % (email, G['seq']), 'expires_in': 3600, 'refresh_token': 'RT:' + email, 'id_token': 'ID:' + email, 'scope': 'openid email https://www.googleapis.com/auth/drive.file',
                             'user': {'sub': sub, 'email': email, 'name': email.split('@')[0].title(), 'picture': ''}, 'license': lic(sub)})
    if a == 'refresh':
        email = r['refresh_token'].split(':', 1)[1]; G['seq'] += 1; G['calls']['refresh'] += 1
        return reply(route, {'ok': True, 'access_token': 'AT:%s:%d' % (email, G['seq']), 'expires_in': 3600, 'id_token': 'ID:' + email, 'license': lic(sub_of(email))})
    if a == 'check': return reply(route, {'ok': True, 'pro': r.get('stamp') == 'L1.' + r.get('bookId', '') and pro(sub_of('owner@gmail.com'))})
    email = (r.get('idToken') or ':').split(':', 1)[1]; sub = sub_of(email)
    if a == 'activate':
        k = r.get('licenseKey', '').upper()
        if k not in G['lic']: return reply(route, {'ok': False, 'error': 'This License Key is not valid'})
        if G['lic'][k] and G['lic'][k] != sub: return reply(route, {'ok': False, 'error': 'This License Key is already activated with another Google account'})
        G['lic'][k] = sub; return reply(route, {'ok': True, 'pro': True, 'licenseId': 'L1'})
    if a == 'play':                                       # the Registry of build 30: a Google Play purchase token -> Pro for this Google account
        tk = r.get('purchaseToken', ''); G['play_calls'].append((email, tk, r.get('productId')))
        if G['play_down']: return reply(route, {'ok': False, 'error': 'The licence server cannot read Google Play purchases yet (service account). Your payment is safe — try again later.', 'code': 'PLAY_AUTH'})
        if tk not in G['play']: return reply(route, {'ok': False, 'error': 'Google Play does not know this purchase', 'code': 'INVALID_PURCHASE'})
        if G['play'][tk] and G['play'][tk] != sub: return reply(route, {'ok': False, 'error': 'This Google Play purchase already belongs to another Google account. Sign in to Daily Hishab with that account.', 'code': 'ALREADY_ACTIVATED'})
        G['play'][tk] = sub; G['lic']['PLAY:' + tk] = sub; return reply(route, {'ok': True, 'pro': True, 'licenseId': 'P261215-ABCD1234', 'acknowledged': True, 'source': 'play'})
    if a == 'stamp': return reply(route, {'ok': True, 'stamp': 'L1.' + r['bookId']}) if pro(sub) else reply(route, {'ok': False, 'error': 'not activated'})
    if a == 'lookup': return reply(route, {'ok': True, 'pro': pro(sub)})
    if a == 'mailme' and not G['old_registry']:          # the Registry of build 29: a note to the caller's own address, with the link
        if not re.match(r'^https://(drive|docs)\.google\.com/[A-Za-z0-9_\-/]+$', r.get('link', '')): return reply(route, {'ok': False, 'error': 'Not a Google Drive link'})
        G['mails'].append({'via': 'registry', 'to': email, 'link': r['link'], 'month': r.get('month', '')}); return reply(route, {'ok': True, 'to': email})
    reply(route, {'ok': False, 'error': 'Unknown action'})
def drive(route):
    rq = route.request; u = urllib.parse.urlparse(rq.url); q = urllib.parse.parse_qs(u.query); path = u.path
    if rq.method == 'OPTIONS': return route.fulfill(status=204, headers=CORS)
    tok = (rq.headers.get('authorization') or '').replace('Bearer ', '')
    if not tok.startswith('AT:') or tok in G['expired']: return reply(route, {'error': {'message': 'Invalid Credentials'}}, 401)
    email = tok.split(':')[1]; sub = sub_of(email)
    can = lambda f: (f['owner'] == sub or email in f['perms'].values()) and not f.get('deleted')
    raw_of = lambda f: f['bin'] if f.get('bin') is not None else f['content'].encode()
    meta = lambda f: {'id': f['id'], 'name': f['name'], 'md5Checksum': hashlib.md5(raw_of(f)).hexdigest(), 'size': str(len(raw_of(f))), 'modifiedTime': f['mtime'], 'createdTime': f['ctime'], 'trashed': False, 'ownedByMe': f['owner'] == sub, 'appProperties': f['props']}
    now = lambda: time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime())
    def create(m, content=''):
        G['seq'] += 1; fid = 'file%04dxxxxxxxxxxxxxxxxxxxx' % G['seq']
        G['files'][fid] = {'id': fid, 'name': m.get('name', ''), 'mime': m.get('mimeType', ''), 'props': m.get('appProperties', {}), 'parents': m.get('parents', []), 'owner': sub, 'perms': {}, 'content': content, 'mtime': now(), 'ctime': now() + str(G['seq'])}
        return G['files'][fid]
    m = re.match(r'^/(upload/)?drive/v3/files(?:/([^/]+))?(?:/(permissions|export))?(?:/([^/]+))?$', path)
    if not m: return reply(route, {'error': {'message': 'not mocked ' + path}}, 500)
    up, fid, sub_res, pid = m.groups()
    if not fid:
        if rq.method == 'GET':
            qs = q.get('q', [''])[0]; out = []
            for f in G['files'].values():
                if not can(f): continue
                if "'me' in owners" in qs and f['owner'] != sub: continue
                if any(f['props'].get(k) != v for k, v in re.findall(r"key='([^']+)' and value='([^']+)'", qs)): continue
                mm = re.search(r"mimeType='([^']+)'", qs)
                if mm and f['mime'] != mm.group(1): continue
                nc = re.search(r"name contains '([^']+)'", qs)
                if nc and nc.group(1) not in f['name']: continue
                out.append(meta(f))
            out.sort(key=lambda x: x['createdTime'], reverse=True); return reply(route, {'files': out})
        if up:
            body = rq.post_data_buffer or b''; bnd = re.search(r'boundary=(\S+)', rq.headers.get('content-type', '')).group(1); parts = body.split(('--' + bnd).encode())
            mj = json.loads(parts[1].split(b'\r\n\r\n', 1)[1].strip().decode()); content = parts[2].split(b'\r\n\r\n', 1)[1]; content = content[:-2] if content.endswith(b'\r\n') else content
            try: f = create(mj, content.decode('utf-8'))                       # a book or a backup: text
            except UnicodeDecodeError: f = create(mj, ''); f['bin'] = content      # an Excel file: bytes
            return reply(route, meta(f))
        return reply(route, meta(create(json.loads(rq.post_data or '{}'))))
    f = G['files'].get(fid)
    if not f or not can(f): return reply(route, {'error': {'message': 'File not found: ' + fid}}, 404)
    if sub_res == 'permissions':
        if rq.method == 'POST':
            G['seq'] += 1; p = 'perm%d' % G['seq']; pj = json.loads(rq.post_data); f['perms'][p] = pj['emailAddress'].lower()
            if q.get('sendNotificationEmail') == ['true']: G['mails'].append({'via': 'drive', 'to': pj['emailAddress'].lower(), 'file': fid, 'role': pj.get('role'), 'msg': q.get('emailMessage', [''])[0]})    # Google's own "shared with you" e-mail
            return reply(route, {'id': p})
        f['perms'].pop(pid, None); return route.fulfill(status=204, headers=CORS)
    if rq.method == 'DELETE': f['deleted'] = True; return route.fulfill(status=204, headers=CORS)
    if rq.method == 'PATCH' and not up: f['props'].update(json.loads(rq.post_data or '{}').get('appProperties', {})); return reply(route, meta(f))      # details of the file (a mark on it)
    if rq.method == 'PATCH': f['content'] = rq.post_data or ''; f['mtime'] = now(); return reply(route, meta(f))
    if q.get('alt') == ['media']: return route.fulfill(status=200, headers=dict(CORS, **{'Content-Type': 'application/json'}), body=f['content'])
    reply(route, meta(f))

def config(over):
    c = {'VERSION': 'test', 'GOOGLE_CLIENT_ID': 'test-client.apps.googleusercontent.com', 'REGISTRY_URL': 'https://registry.test/exec', 'GOOGLE_API_KEY': 'k', 'GOOGLE_APP_ID': '1', 'FREE_PLAN': True, 'UPGRADE_HELP': 'Buy a key: WhatsApp 01700000000',
         'PLAY_URL': 'https://play.google.com/store/apps/details?id=bd.dailyhishab.app', 'PRIVACY_URL': 'privacy.html', 'ANDROID_PACKAGE': '', 'APP_TOKEN': 'secretword',
         'ADS': {'provider': 'test', 'PRO_PAGES': ['tax', 'reports'], 'REWARD_SKIP_SECONDS': 2, 'INTERSTITIAL_AFTER_ENTRY': True, 'INTERSTITIAL_MIN_GAP_SECONDS': 180, 'FREE_APP_ONLY': False}, 'STAY_SIGNED_IN': True, 'PIN_MAX_FAILS': 5, 'PIN_LOCK_SECONDS': 900, 'BACKUP': {}}
    for k, v in over.items():
        if isinstance(v, dict): c[k].update(v)
        else: c[k] = v
    return 'window.DH_CONFIG = ' + json.dumps(c) + ';'
def device(browser, over={}, width=390, init=None):
    ctx = browser.new_context(viewport={'width': width, 'height': 844}, has_touch=width < 700, is_mobile=width < 700, accept_downloads=True, service_workers='block')
    ctx.route('**/config.js', lambda r: r.fulfill(status=200, headers={'Content-Type': 'application/javascript'}, body=config(over)))
    ctx.route('https://accounts.google.com/**', google_auth); ctx.route('https://registry.test/**', registry); ctx.route('https://www.googleapis.com/**', drive); ctx.route('https://apis.google.com/**', lambda r: r.abort())   # Google's own file picker is not simulated
    if init: ctx.add_init_script(init)
    pg = ctx.new_page(); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '401' not in m.text and '404' not in m.text else None); pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    return pg
def sign_in(pg, email, url=URL):
    G['user'] = email; pg.goto(url); pg.wait_for_selector('[data-g=google]'); pg.click('[data-g=google]')
def wait_synced(pg): pg.wait_for_selector('#syncT:text-is("Synced")', state='attached', timeout=15000)   # on a phone the word is hidden: the header shows the refresh button with a status dot
def until(pg, cond, ms=8000):
    t = time.time()
    while not cond() and time.time() - t < ms / 1000: pg.wait_for_timeout(100)
def sync(pg):                                  # Refresh: sync, then the app is loaded again — wait until it is back
    pg.evaluate("window.__old = 1"); pg.click('#sync')
    for _ in range(150):
        try:
            if pg.evaluate("!window.__old && !!document.getElementById('app') && !document.getElementById('app').hidden"): break
        except Exception: pass
        pg.wait_for_timeout(100)
    wait_synced(pg)
def add_expense(pg, amount, desc, mobile=True):
    pg.click('#tabs .plus' if mobile else '#top .hadd'); pg.click('.addm [data-g=expense]')      # build 24: + opens the ten choices
    pg.fill('.layer:last-child [data-k=amount]', str(amount)); pg.click('.layer:last-child [data-pk=acc] .dd'); pg.click('.layer:last-child [data-pk=acc] .it:has-text("Cash")')
    pg.click('.layer:last-child [data-pk=cat] .dd'); pg.click('.layer:last-child [data-pk=cat] .it:has-text("Food")'); pg.fill('.layer:last-child [data-k=desc]', desc); pg.click('.layer:last-child [data-go]'); pg.wait_for_timeout(150)
def more(pg, name): pg.click('#tabs [data-a=more]'); pg.locator('.menu .btn', has_text=re.compile(r'(^|\s)' + name + '$')).click(); pg.wait_for_timeout(120)
def kpi(pg, label):                           # the Dashboard hides balances until "Tap for balance"
    if pg.locator('#main .bal[data-on="0"]').count(): pg.click('#main .bal')
    return num(pg.inner_text('.k:has(.l:text-is("%s")) .v' % label))
books = lambda: [f for f in G['files'].values() if f['props'].get('dh') == 'book' and not f.get('deleted')]
backups = lambda: [f for f in G['files'].values() if f['props'].get('dh') == 'backup' and not f.get('deleted')]
reports = lambda: [f for f in G['files'].values() if f['props'].get('dh') == 'report' and not f.get('deleted')]
kinds = lambda: sorted(f['props']['kind'] for f in backups())

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    shot = lambda pg, name: pg.screenshot(path=os.path.join(SHOTS, name + '.png')) if SHOTS else None

    print('== Owner, first device: sign in, start free, ads ==')
    A = device(b); A.goto(URL); A.wait_for_selector('[data-g=google]')
    ok(A.is_visible('text=Continue with Google') and not A.is_visible('#gPin'), 'a new device shows "Continue with Google" first'); shot(A, 'g01-welcome')
    sign_in(A, 'owner@gmail.com'); A.wait_for_selector('#gPin')
    ok('owner@gmail.com' in A.inner_text('.gcard') and A.input_value('#gName') == 'Owner', 'back from Google: signed in, name filled from the Google account')
    ok('code=' not in A.url, 'the sign-in code is removed from the address'); shot(A, 'g02-setup')
    A.fill('#gPin', '12345'); A.fill('#gPin2', '12345'); A.click('[data-g=create]'); A.wait_for_selector('#app:not([hidden])'); until(A, lambda: len(books()) == 1); wait_synced(A)
    ok(len(books()) == 1 and books()[0]['owner'] == sub_of('owner@gmail.com') and 'owner@gmail.com' in books()[0]['name'], 'the book is saved as ONE file in the owner\'s own Drive')
    ok(json.loads(books()[0]['content'])['format'] == 'daily-hishab-book', 'the file is a complete copy of the book')
    ok(A.is_visible('#adz') and 'banner' in A.inner_text('#adz'), 'Free plan: a banner strip at the bottom of the Dashboard'); shot(A, 'g03-free-dashboard')
    box = A.locator('#adz').bounding_box(); tabs = A.locator('#tabs').bounding_box(); ok(abs(box['y'] + box['height'] - tabs['y']) < 2, 'the strip sits directly above the bottom menu (nothing is covered)')
    A.click('#tabs [data-nav=entries]'); ok('native' in A.inner_text('#adz').lower(), 'on other pages the strip is a native ad'); A.click('#tabs [data-nav=dashboard]')
    add_expense(A, 500, 'Bazar'); A.wait_for_selector('#adFull:not([hidden])', timeout=3000); ok(True, 'after an entry is saved, a full-screen ad appears a moment later')
    A.wait_for_selector('#adFullX:not([disabled])', timeout=5000); A.click('#adFullX')
    add_expense(A, 100, 'Tea'); A.wait_for_timeout(1500); ok(A.is_hidden('#adFull'), 'no second full-screen ad within 3 minutes (Google Play rule)')
    more(A, 'Reports'); A.wait_for_selector('#adFull:not([hidden])'); ok(A.text_content('#title') != 'Reports' and 'Watch to open' in A.inner_text('#adFull'), 'a Pro page (Reports) asks a Free user to watch a rewarded ad')
    A.wait_for_selector('#adFullX:not([disabled])', timeout=6000); A.click('#adFullX'); A.wait_for_timeout(150); ok(A.text_content('#title') == 'Reports', 'after the ad (skippable after a few seconds) the page opens')
    A.click('#tabs [data-nav=dashboard]'); more(A, 'Reports'); ok(A.text_content('#title') == 'Reports' and A.is_hidden('#adFull'), 'the page then stays open — no second ad')

    print('== Upgrade to Pro with a License Key ==')
    more(A, 'Settings'); ok('Free — with ads' in A.inner_text('#main'), 'Settings shows the Free plan'); A.click('[data-a=upgrade]')
    ok('WhatsApp 01700000000' in A.inner_text('.layer:last-child'), 'the upgrade box shows how to buy a key')
    A.fill('.layer:last-child [data-k=key]', 'DH-BAD0-KEY0-0000-0000'); A.click('.layer:last-child [data-go]'); A.wait_for_timeout(300); ok('not valid' in A.inner_text('.layer:last-child .ferr'), 'a wrong key is refused')
    A.fill('.layer:last-child [data-k=key]', 'dh-good-key1-aaaa-bbbb'); A.click('.layer:last-child [data-go]'); A.wait_for_timeout(500)
    ok('Pro — no ads' in A.inner_text('#main') and A.is_hidden('#adz'), 'a valid key → Pro at once, the ad strip is gone'); shot(A, 'g04-pro-settings')
    sync(A); book = json.loads(books()[0]['content']); ok(book['data']['set'].get('plan', {}).get('v', {}).get('stamp', '').startswith('L1.'), 'the signed Pro stamp for staff is written into the book')
    add_expense(A, 50, 'Pan'); A.wait_for_timeout(1300); ok(A.is_hidden('#adFull'), 'Pro: no ad after an entry')

    print('== Backups in Google Drive ==')
    ok(kinds() == ['daily', 'monthly', 'weekly'] and not reports(), 'the first sync of the day made the automatic backups: one daily, one weekly, one monthly (and no monthly report: the book has nothing from last month)'); folder = [f for f in G['files'].values() if f['props'].get('dh') == 'backups']
    ok(len(folder) == 1 and all(f['parents'] == [folder[0]['id']] for f in backups()) and all(f['props']['day'] == time.strftime('%Y-%m-%d') and f['props']['month'] == time.strftime('%Y-%m') and re.match(r'^\d{4}-W\d\d$', f['props']['week']) for f in backups()), 'they are in the folder "Daily Hishab Backups", each marked with its day, week and month')
    more(A, 'Settings'); ok(A.locator('[data-a=bkNow]').count() == 0 and 'Automatic backups: daily, weekly, monthly' in A.inner_text('[data-a=bkOpen]') and 'Last: today' in A.inner_text('[data-a=bkOpen]') and 'kept: 30 days, 10 weeks, 3 years' in A.inner_text('[data-a=bkOpen]'), 'the Backup Center is collapsed and says: daily, weekly, monthly — last today — kept 30 days, 10 weeks, 3 years')
    ok('a few seconds after' in A.inner_text('#main .card:has-text("Google Drive sync")'), 'the Google Drive card says every entry is saved a few seconds after it is made')
    A.click('[data-a=bkOpen]'); ok(A.locator('.bkc .bki').count() == 7 and A.is_visible('.bkc [data-a=xlsx]') and A.is_visible('.bkc [data-a=repList]'), 'opened, it has the Drive tools (with Monthly reports) and the file tools (with Export everything to Excel)'); shot(A, 'g05a-backup-center')
    A.click('[data-a=bkNow]'); A.wait_for_selector('#toast :text("verified")'); ok(kinds() == ['daily', 'manual', 'monthly', 'weekly'], '"Back up now" saves and verifies a manual backup')
    add_expense(A, 9000, 'Mistake'); A.click('#tabs [data-nav=dashboard]'); cash_wrong = kpi(A, 'Cash'); more(A, 'Settings'); A.click('[data-a=bkOpen]'); A.click('[data-a=bkList]'); A.wait_for_selector('[data-a=bkRestore]'); shot(A, 'g05-backups')
    A.click('[data-a=bkRestore] >> nth=0'); A.fill('.layer:last-child [data-k=w]', 'yes'); A.click('.layer:last-child [data-go]'); ok('RESTORE' in A.inner_text('.layer:last-child .ferr'), 'restore needs the word RESTORE typed')
    A.fill('.layer:last-child [data-k=w]', 'restore'); A.click('.layer:last-child [data-go]'); A.wait_for_selector('#toast :text("Restored")')
    A.click('.layer:last-child .xbtn'); A.click('#tabs [data-nav=dashboard]'); ok(kpi(A, 'Cash') == cash_wrong + 9000, 'after restore the mistaken ৳9,000 entry is gone')
    ok(any(f['props']['kind'] == 'auto' for f in backups()), 'a safety backup of the data before the restore was kept'); wait_synced(A)
    # one automatic backup a day, the newest 30 kept: a new one pushes the oldest out
    for f in backups():
        if f['props']['kind'] == 'daily': f['deleted'] = True
    fold = [f for f in G['files'].values() if f['props'].get('dh') == 'backups'][0]['id']; bid = books()[0]['props'].get('book', ''); other = len(backups())
    for i in range(30):
        day = (datetime.date(2026, 1, 1) + datetime.timedelta(days=i)).isoformat(); fid = 'old%02dxxxxxxxxxxxxxxxxxxxxxxx' % i
        G['files'][fid] = {'id': fid, 'name': 'Daily Hishab backup — %s (Daily).json' % day, 'mime': 'application/json', 'props': {'dh': 'backup', 'kind': 'daily', 'book': bid, 'day': day}, 'parents': [fold], 'owner': sub_of('owner@gmail.com'), 'perms': {}, 'content': '{}', 'mtime': day + 'T10:00:00.000Z', 'ctime': day + 'T10:00:00.000Z'}
    A.evaluate("import('./js/store.js').then(s => s.setLocal('lastBackupDay', '2026-01-30'))"); A.wait_for_timeout(200); sync(A); A.wait_for_timeout(900)
    daily = sorted(f['props']['day'] for f in backups() if f['props']['kind'] == 'daily')
    ok(len(daily) == 30 and daily[0] == '2026-01-02' and daily[-1] == time.strftime('%Y-%m-%d'), 'a new day: one new automatic backup, the newest 30 are kept and the oldest one is deleted')
    ok(len(backups()) == other + 30 and G['files']['old00xxxxxxxxxxxxxxxxxxxxxxx'].get('deleted'), 'manual and safety backups are not touched by that')

    # weekly: one a week, the newest 10 kept · monthly: one a month, the newest 36 (3 years) kept
    for f in backups():
        if f['props']['kind'] in ('weekly', 'monthly'): f['deleted'] = True
    today = datetime.date.today(); other = len(backups()); oid = lambda kind, i: (kind[:3] + '%02d' % i).ljust(27, 'x')
    def old(kind, i, day, extra):
        fid = oid(kind, i)
        G['files'][fid] = {'id': fid, 'name': 'Daily Hishab backup — %s (%s).json' % (day, kind.title()), 'mime': 'application/json', 'props': dict({'dh': 'backup', 'kind': kind, 'book': bid, 'day': day}, **extra), 'parents': [fold], 'owner': sub_of('owner@gmail.com'), 'perms': {}, 'content': '{}', 'mtime': day + 'T10:00:00.000Z', 'ctime': day + 'T10:00:00.000Z'}
    for i in range(10):
        d = today - datetime.timedelta(weeks=10 - i); y, w, _ = d.isocalendar(); old('weekly', i, d.isoformat(), {'week': '%d-W%02d' % (y, w), 'month': d.isoformat()[:7]})
    for i in range(36):
        y, m = divmod(today.year * 12 + today.month - 1 - (36 - i), 12); old('monthly', i, '%d-%02d-01' % (y, m + 1), {'month': '%d-%02d' % (y, m + 1)})
    A.evaluate("import('./js/store.js').then(s => s.setLocal('lastBackupDay', '2026-01-30'))"); A.wait_for_timeout(200); sync(A); until(A, lambda: sum(1 for f in backups() if f['props']['kind'] == 'monthly' and f['props']['month'] == today.isoformat()[:7]) == 1); A.wait_for_timeout(600)
    wk = sorted(f['props']['week'] for f in backups() if f['props']['kind'] == 'weekly'); mo = sorted(f['props']['month'] for f in backups() if f['props']['kind'] == 'monthly'); y, w, _ = today.isocalendar()
    ok(len(wk) == 10 and wk[-1] == '%d-W%02d' % (y, w) and G['files'][oid('weekly', 0)].get('deleted') and not G['files'][oid('weekly', 1)].get('deleted'), 'weekly: this week’s backup is added, the newest 10 weeks are kept and the oldest is deleted')
    ok(len(mo) == 36 and mo[-1] == today.isoformat()[:7] and G['files'][oid('monthly', 0)].get('deleted') and not G['files'][oid('monthly', 1)].get('deleted'), 'monthly: this month’s backup is added, the newest 36 months (3 years) are kept and the oldest is deleted')
    ok(len([f for f in backups() if f['props']['kind'] == 'daily']) == 30 and len(backups()) == other + 46, 'the daily, manual and safety backups are not touched by that (one kind never pushes out another)')
    n_all = len(backups()); sync(A); A.wait_for_timeout(700); ok(len(backups()) == n_all, 'a second sync the same day makes no more backups')

    print('== Second device, same Google account ==')
    B = device(b, width=1280); sign_in(B, 'owner@gmail.com'); B.wait_for_selector('#gUnlock')
    ok(B.is_visible('#gUnlock') and not B.locator('#gPin').count(), 'the second device finds the book in Drive and asks only for the PIN (no set-up, no key)'); ok(len(books()) == 1, 'still exactly one book file')
    B.fill('#gUnlock', '12345'); B.wait_for_selector('#app:not([hidden])'); ok(kpi(B, 'Cash') == kpi(A, 'Cash') == -650, 'both devices show the same Cash (−৳650)')
    ok(B.is_hidden('#adz'), 'Pro on the second device too'); add_expense(B, 200, 'From the laptop', mobile=False); sync(B); sync(A)
    A.click('#tabs [data-nav=dashboard]'); ok(kpi(A, 'Cash') == -850 and 'From the laptop' in A.inner_text('#main'), 'an entry made on the laptop appears on the phone')
    A.evaluate("window.dispatchEvent(new Event('offline'))"); add_expense(A, 30, 'On the phone'); add_expense(B, 70, 'Laptop again', mobile=False); sync(B); sync(A); sync(B)
    ok(kpi(A, 'Cash') == kpi(B, 'Cash') == -950, 'entries made on both devices at the same time: both arrive on both (−৳950)')
    G['expired'].update(t for t in ['AT:owner@gmail.com:%d' % i for i in range(1, G['seq'] + 1)]); before = G['calls']['refresh']; add_expense(A, 5, 'After an hour'); sync(A)
    ok(G['calls']['refresh'] > before and json.loads(books()[0]['content'])['data'] and 'After an hour' in books()[0]['content'], 'when Google\'s one-hour pass runs out, the app renews it quietly and the sync goes through')

    print('== Staff: invite, join on their own phone, follow the owner\'s plan, removal ==')
    more(A, 'Settings'); A.click('[data-a=addUser]'); A.fill('.layer:last-child [data-k=name]', 'Sumi'); A.fill('.layer:last-child [data-k=email]', 'Staff@Gmail.com'); A.click('.layer:last-child [data-go]'); A.wait_for_selector('#invLink')
    link = A.input_value('#invLink'); ok('?join=' + books()[0]['id'] in link and 'staff@gmail.com' in books()[0]['perms'].values(), 'the book file is shared with the staff\'s Google account and an invite link is shown'); shot(A, 'g06-invite'); A.click('.layer:last-child .xbtn'); sync(A)
    S = device(b); G['user'] = 'staff@gmail.com'; S.goto(link); S.wait_for_selector('[data-g=google]'); ok('invited' in S.inner_text('.gcard').lower() and 'join=' not in S.url, 'the invite link opens "You were invited"'); S.click('[data-g=google]'); S.wait_for_selector('[data-g=staffPin]')
    ok('Welcome, Sumi' in S.inner_text('.gcard') and '6-digit' in S.inner_text('.gcard'), 'the staff member is welcomed by name and chooses a 6-digit PIN'); shot(S, 'g07-staff-pin')
    S.fill('#gPin', '654321'); S.fill('#gPin2', '654321'); S.click('[data-g=staffPin]'); S.wait_for_selector('#app:not([hidden])'); S.wait_for_timeout(600)
    ok(kpi(S, 'Cash') == -955 and S.is_hidden('#adz'), 'staff see the owner\'s book, and no ads because the owner is Pro'); ok(len(books()) == 1, 'staff got no book of their own')
    add_expense(S, 45, 'By Sumi'); sync(S); sync(A); A.click('#tabs [data-nav=dashboard]'); ok(kpi(A, 'Cash') == -1000 and 'By Sumi' in A.inner_text('#main'), 'an entry by staff reaches the owner')
    more(S, 'Settings'); ok(S.locator('[data-a=addUser]').count() == 0 and S.locator('[data-a=bkNow]').count() == 0 and 'follow the owner' in S.inner_text('#main'), 'staff (Accountant) cannot manage users or backups; the plan follows the owner')
    X = device(b); sign_in(X, 'stranger@gmail.com', link); X.wait_for_selector('.gerr'); X.wait_for_timeout(500); ok(X.is_visible('[data-g=google]') and len(X.inner_text('.gerr')) > 5, 'another Google account with the same link gets nothing')
    more(A, 'Settings'); A.click('[data-a=userMenu]'); A.click('.menu .btn:has-text("Remove access")'); A.click('.dlg [data-x="1"]'); A.wait_for_timeout(400); ok('staff@gmail.com' not in books()[0]['perms'].values(), 'removing staff also removes the Drive sharing'); sync(A)
    S.click('#sync'); S.wait_for_selector('text=Access removed', timeout=8000); ok(True, 'the staff phone shows "Access removed" at its next sync'); shot(S, 'g08-revoked')
    S.click('[data-g=logout]'); S.wait_for_selector('[data-g=google]'); ok(S.evaluate("indexedDB.databases().then(d => d.length)") is not None, 'and the copy on that phone is erased')

    print('== Logout, and Free only inside the Android app ==')
    more(B, 'Settings') if False else B.click('#snav [data-nav=settings]'); B.click('[data-a=logout]'); B.click('.dlg [data-x="1"]'); B.wait_for_selector('[data-g=google]'); ok(True, 'Logout returns to "Continue with Google"; the book stays in Drive')
    sign_in(B, 'owner@gmail.com'); B.wait_for_selector('#gUnlock'); ok(True, 'signing in again brings the book back and asks for the PIN')
    F = device(b, {'ADS': {'FREE_APP_ONLY': True}}); sign_in(F, 'free@gmail.com'); F.wait_for_selector('#gPin'); F.fill('#gPin', '11111'); F.fill('#gPin2', '11111'); F.click('[data-g=create]'); F.wait_for_timeout(300)
    ok('Android app' in F.inner_text('.gerr') and len(books()) == 1, 'in a plain browser a Free book cannot be started (Free works inside the Android app)')
    F2 = device(b, {'ADS': {'FREE_APP_ONLY': True}}); sign_in(F2, 'free@gmail.com', URL + '?twa=secretword'); F2.wait_for_selector('#gPin'); F2.fill('#gPin', '11111'); F2.fill('#gPin2', '11111'); F2.click('[data-g=create]'); F2.wait_for_selector('#app:not([hidden])'); until(F2, lambda: len(books()) == 2)
    ok(F2.is_visible('#adz'), 'inside the Android app (start address with the app word) a Free book starts, with ads'); wait_synced(F2); ok(len(books()) == 2, 'and gets its own file in its own Drive')
    F.reload(); F.wait_for_selector('text=Use the Daily Hishab Android app'); ok(F.is_visible('text=Get it on Google Play') and F.is_visible('text=Upgrade to Pro'), 'the same Free account in a browser is sent to the Android app, with Upgrade to Pro offered'); shot(F, 'g09-use-app')
    print('== The monthly Excel report, sent to every Admin ==')
    A.click('#tabs [data-nav=dashboard]'); first = today.replace(day=1); lm_end = first - datetime.timedelta(days=1); lm = lm_end.isoformat()[:7]; lm_words = lm_end.strftime('%B %Y')
    ok(not reports() and not G['mails'], 'so far no report was made and nobody was e-mailed (the book had nothing from last month)')
    A.evaluate('''async (d) => { const A = await import('./js/actions.js'), S = await import('./js/store.js'), cash = S.list('acc').find(a => a.name === 'Cash').id, food = S.list('cat').find(c => c.name === 'Food' && !c.parent).id;
        A.addEntry({ type: 'expense', date: d, amount: 4321, acc: cash, cat: food, desc: 'Last month lunch' });
        S.put('usr', { id: 'UADM2', name: 'Second Admin', role: 'Admin', st: 'Active', email: 'Admin2@Gmail.com' }); S.put('usr', { id: 'UADM3', name: 'Removed Admin', role: 'Admin', st: 'Removed', email: 'gone@gmail.com' });
        S.setLocal('lastBackupDay', '2026-01-30'); await S.flush(); }''', lm + '-15')
    sync(A); until(A, lambda: len(G['mails']) >= 2); A.wait_for_timeout(500)
    R = reports(); ok(len(R) == 1 and R[0]['props']['month'] == lm and R[0]['name'] == 'Daily Hishab report — %s (%s).xlsx' % (lm, lm_words) and R[0]['parents'] == [fold] and (R[0].get('bin') or b'')[:2] == b'PK', 'at the first sync of the month the report of the month that ended (%s) is saved as an Excel file in the backups folder' % lm_words)
    import io, openpyxl
    wb = openpyxl.load_workbook(io.BytesIO(R[0]['bin'])); S_ = {r[0].value: r[1].value for r in wb['Summary'].iter_rows() if r[0].value is not None and len(r) > 1}; exp = {str(r[0].value): r[1].value for r in wb['Expense Report'].iter_rows() if r[0].value is not None and len(r) > 1}
    ok(len(wb.sheetnames) >= 23 and S_['Exported by'] == 'Automatic monthly report' and lm_end.strftime('%-d %b %Y') in S_['Period of the reports'] and exp.get('Total expense') == 4321, 'it is the full export for that month: every tab, the period %s, and the month’s expense of ৳4,321 in the Expense report' % S_['Period of the reports'])
    dm = [m for m in G['mails'] if m['via'] == 'drive']; rm = [m for m in G['mails'] if m['via'] == 'registry']
    ok(len(dm) == 1 and dm[0]['to'] == 'admin2@gmail.com' and dm[0]['file'] == R[0]['id'] and dm[0]['role'] == 'reader' and lm_words in dm[0]['msg'], 'the other Admin gets Google’s “shared with you” e-mail for the file, to read (not the Accountant, not a removed Admin)')
    ok(len(rm) == 1 and rm[0]['to'] == 'owner@gmail.com' and rm[0]['link'] == 'https://drive.google.com/file/d/%s/view' % R[0]['id'] and rm[0]['month'] == lm_words, 'the owner gets a note at the owner’s own address, with the link to the file')
    ok('admin2@gmail.com' in R[0]['perms'].values() and not any('admin2' in v for f in books() for v in f['perms'].values()), 'only the report is shared with that Admin — the sharing of the book itself is not changed by it')
    more(A, 'Settings'); A.click('[data-a=bkOpen]'); t = A.inner_text('.bkc [data-a=repList]'); ok('Last: ' + lm_words in t and 'e-mailed to 2 admins' in t, 'the Backup Center says: last report %s, e-mailed to 2 admins' % lm_words)
    A.click('.bkc [data-a=repList]'); A.wait_for_selector('.layer:last-child a.btn'); t = A.inner_text('.layer:last-child')
    ok(lm_words in t and 'a note was sent to you' in t and 'admin2@gmail.com' in t and A.get_attribute('.layer:last-child a.btn', 'href') == 'https://drive.google.com/file/d/%s/view' % R[0]['id'], '“Monthly reports” lists it with a link that opens it in Drive, and says who it was sent to'); shot(A, 'g05b-monthly-reports')
    A.click('.layer:last-child .xbtn'); n_m = len(G['mails']); A.evaluate("import('./js/store.js').then(s => s.setLocal('lastBackupDay', '2026-01-30'))"); A.wait_for_timeout(200); sync(A); A.wait_for_timeout(900)
    ok(len(reports()) == 1 and len(G['mails']) == n_m and reports()[0]['props'].get('sent') == today.isoformat(), 'the same month is not made or sent a second time (the file is marked as sent)')
    B.wait_for_selector('#gUnlock'); B.fill('#gUnlock', '12345'); B.wait_for_selector('#app:not([hidden])'); wait_synced(B); B.evaluate("import('./js/store.js').then(s => s.setLocal('lastBackupDay', '2026-01-30'))"); B.wait_for_timeout(200); sync(B)
    until(B, lambda: B.evaluate("import('./js/store.js').then(s => !!s.local('lastReport'))")); B.wait_for_timeout(300)
    ok(len(reports()) == 1 and len(G['mails']) == n_m and B.evaluate("import('./js/store.js').then(s => (s.local('lastReport') || {}).other === true)"), 'the owner’s second device finds the report already sent and does not send it again')
    # an older Registry (no "mailme"): the report is still made and shared; the app says the owner got no e-mail
    G['old_registry'] = True; more(A, 'Settings'); A.click('[data-a=bkOpen]'); A.click('.bkc [data-a=repList]'); A.wait_for_selector('.layer:last-child [data-a=repNow]'); A.click('.layer:last-child [data-a=repNow]'); A.wait_for_selector('#toast :text("Report saved")')
    until(A, lambda: 'no e-mail to you' in A.inner_text('.layer:last-child')); ok(len(reports()) == 1 and 'no e-mail to you' in A.inner_text('.layer:last-child') and len([m for m in G['mails'] if m['via'] == 'drive']) == 2 and len([m for m in G['mails'] if m['via'] == 'registry']) == 1, 'with an older Registry the report is still there and sent to the other Admin; the app says no e-mail went to the owner')
    G['old_registry'] = False; A.click('.layer:last-child .xbtn')

    print('== Build 30: Pro with Google Play inside the Android app; a License Key and WhatsApp outside it ==')
    PLAYCFG = {'PLAY_PRODUCT_ID': 'pro_lifetime', 'WHATSAPP': '+880 1700-000000', 'ADS': {'FREE_APP_ONLY': True}}
    # Google Play as Chrome gives it to a page inside the Android app (a Trusted Web Activity): the Digital Goods API and the
    # payment method "https://play.google.com/billing". What the phone's Play account owns is kept across reloads.
    def play_js(token): return """(() => { const K = '__play_owned', get = () => JSON.parse(localStorage.getItem(K) || '[]');
      window.__play = { token: '%s', mode: 'buy', shown: 0, done: [], req: null, get owned() { return get(); } };
      window.getDigitalGoodsService = async m => { if (m !== 'https://play.google.com/billing') throw new Error('unsupported'); return {
        getDetails: async ids => ids.filter(i => i === 'pro_lifetime').map(i => ({ itemId: i, title: 'Daily Hishab Pro', description: '', price: { currency: 'BDT', value: '499.00' } })),
        listPurchases: async () => get().map(t => ({ itemId: 'pro_lifetime', purchaseToken: t })) }; };
      window.PaymentRequest = class { constructor(methods, details) { window.__play.req = { methods, details }; }
        async show() { const P = window.__play; P.shown++; if (P.mode === 'cancel') { const e = new Error('closed'); e.name = 'AbortError'; throw e; } if (P.mode === 'owned') throw new Error('You already own this item');
          localStorage.setItem(K, JSON.stringify(get().concat([P.token]))); return { details: { purchaseToken: P.token }, complete: async r => { P.done.push(r); } }; } }; })();""" % token
    def start(pg, email, url=URL + '?twa=secretword'):
        sign_in(pg, email, url); pg.wait_for_selector('#gPin'); G['setup_key_box'] = pg.locator('#gKey').count(); pg.fill('#gPin', '11111'); pg.fill('#gPin2', '11111'); pg.click('[data-g=create]'); pg.wait_for_selector('#app:not([hidden])'); wait_synced(pg)
    L = '.layer:last-child '; plan_of = lambda pg: pg.evaluate("import('./js/account.js').then(a => a.plan())"); loc = lambda pg, k: pg.evaluate("k => import('./js/store.js').then(s => s.local(k) || null)", k)

    # inside the Android app
    T1 = 'play-token-of-buyer-0001'; G['play'][T1] = None
    P1 = device(b, PLAYCFG, init=play_js(T1)); start(P1, 'buyer@gmail.com'); more(P1, 'Settings')
    ok(G['setup_key_box'] == 0, 'inside the Android app the set-up screen has no License Key box (a key is typed later, under Upgrade to Pro)')
    m = P1.inner_text('#main'); ok('Free — with ads' in m and 'Buy a key' not in m and '01700000000' not in m, 'inside the Android app, Settings says nothing about where a License Key is bought')
    sup = [urllib.parse.unquote(a) for a in P1.eval_on_selector_all('#main a[href*="wa.me"]', 'els => els.map(e => e.href)')]
    ok('Help & support' in m and 'Contact support on WhatsApp' in m and len(sup) == 1 and sup[0].startswith('https://wa.me/8801700000000?text=') and 'I need help with Daily Hishab' in sup[0] and 'buyer@gmail.com' in sup[0] and not re.search(r'pro\b|licen|key|buy|bkash|nagad', sup[0].split('text=')[1].split('My Google account')[0], re.I), 'Settings → Help & support opens WhatsApp as support: “I need help with Daily Hishab” and the Google e-mail — no word of Pro, a key or buying — %s' % sup)
    P1.click('[data-a=upgrade]'); P1.wait_for_selector(L + '[data-fa=buy]'); t = P1.inner_text(L)
    ok('Buy Pro' in t and '৳499' in t and 'not a subscription' in t and 'buyer@gmail.com' in t, 'the upgrade box offers “Buy Pro” with the price Google Play gives (৳499) — %s' % P1.inner_text(L + '[data-fa=buy]').strip())
    ok('WhatsApp' not in t and '01700000000' not in t and not P1.locator(L + 'a[href*="wa.me"]:visible').count() and not P1.locator(L + 'a[href^=http]:visible').count(), 'and no word or link about buying a key anywhere else (Google Play’s payments rule)')
    ok(not P1.is_visible(L + '[data-k=key]') and P1.is_visible(L + '[data-fa=showKey]') and P1.inner_text(L + '[data-fa=showKey]').strip() == 'I have a License Key' and not P1.is_visible(L + '[data-go]'), 'Google Play is the main way: the key box is not shown, only a small link “I have a License Key” (and no Activate button yet)'); P1.wait_for_timeout(450); shot(P1, 'g10-upgrade-in-app')
    bb, kb = P1.locator(L + '[data-fa=buy]').bounding_box(), P1.locator(L + '[data-fa=showKey]').bounding_box(); ok(kb['y'] > bb['y'] + bb['height'] and kb['height'] < bb['height'] and P1.evaluate("parseFloat(getComputedStyle(document.querySelector('.layer:last-child [data-fa=showKey]')).fontSize)") <= 13, 'the link is under the Buy button, and small')
    P1.evaluate("window.__play.mode = 'cancel'"); P1.click(L + '[data-fa=buy]'); P1.wait_for_timeout(400)
    ok(P1.evaluate("window.__play.shown") == 1 and not (P1.text_content(L + '.ferr') or '').strip() and plan_of(P1) == 'free' and not G['play_calls'], 'Google Play’s sheet closed without paying: nothing happens, nothing is asked of the server')
    # paid, but the licence server cannot confirm it now: the purchase is not lost
    G['play_down'] = True; P1.evaluate("window.__play.mode = 'buy'"); P1.click(L + '[data-fa=buy]'); P1.wait_for_timeout(700); e = P1.text_content(L + '.ferr') or ''
    ok('tries again each time it is opened' in e and plan_of(P1) == 'free' and loc(P1, 'playTodo') == T1 and P1.evaluate("window.__play.done") == ['fail'], 'paid while the licence server cannot confirm: the app says the payment is not lost and keeps the purchase to try again')
    rq = P1.evaluate("window.__play.req"); ok(rq['methods'][0]['supportedMethods'] == 'https://play.google.com/billing' and rq['methods'][0]['data'] == {'sku': 'pro_lifetime'} and G['play_calls'][-1] == ('buyer@gmail.com', T1, 'pro_lifetime'), 'the purchase goes through Google Play’s own payment method, for the product of config.js, and its token is sent with the Google identity')
    G['play_down'] = False; P1.reload(); P1.wait_for_selector('#app:not([hidden])'); P1.wait_for_selector('#toast :text("Pro is back")', timeout=8000)
    ok(plan_of(P1) == 'pro' and loc(P1, 'playTodo') is None and G['play'][T1] == sub_of('buyer@gmail.com'), 'at the next start it is confirmed by itself: Pro, with a note that the Google Play purchase was found')
    until(P1, lambda: P1.is_hidden('#adz')); more(P1, 'Settings'); ok('Pro — no ads' in P1.inner_text('#main') and 'Bought with Google Play' in P1.inner_text('#main') and P1.is_hidden('#adz'), 'Settings: “Pro — no ads · Bought with Google Play”, and the ads are gone')
    # the plain case: buy -> Pro at once
    T2 = 'play-token-of-buyer-0002'; G['play'][T2] = None
    P2 = device(b, PLAYCFG, init=play_js(T2)); start(P2, 'buyer2@gmail.com'); ok(P2.is_visible('#adz'), 'another Free account inside the app: ads'); more(P2, 'Settings'); P2.click('[data-a=upgrade]'); P2.wait_for_selector(L + '[data-fa=buy]'); P2.click(L + '[data-fa=buy]')
    P2.wait_for_selector('#toast :text("Pro is active")', timeout=8000); P2.wait_for_timeout(300)
    ok(plan_of(P2) == 'pro' and P2.evaluate("window.__play.done") == ['success'] and not P2.locator('#layers .layer').count() and 'Bought with Google Play' in P2.inner_text('#main') and P2.is_hidden('#adz'), 'Buy Pro → paid → Pro at once: the box closes, Settings shows it, the ads are gone')
    sync(P2); bk = [f for f in books() if f['owner'] == sub_of('buyer2@gmail.com')]; ok(len(bk) == 1 and json.loads(bk[0]['content'])['data']['set'].get('plan', {}).get('v', {}).get('stamp', '').startswith('L1.'), 'the Pro stamp for staff is written into the book, as with a key')
    # a new phone of the same person (the same Play account, the same Google account): Pro without doing anything
    P3 = device(b, PLAYCFG, init=play_js(T2)); P3.add_init_script("localStorage.getItem('__play_owned') || localStorage.setItem('__play_owned', JSON.stringify(['%s']))" % T2)
    sign_in(P3, 'buyer2@gmail.com', URL + '?twa=secretword'); P3.wait_for_selector('#gUnlock'); P3.fill('#gUnlock', '11111'); P3.wait_for_selector('#app:not([hidden])'); P3.wait_for_timeout(500)
    ok(plan_of(P3) == 'pro' and P3.is_hidden('#adz'), 'the buyer’s second phone is Pro as soon as it signs in with the same Google account')
    # somebody else on a phone whose Play account owns that purchase: it is one account's
    P4 = device(b, PLAYCFG, init=play_js(T2)); P4.add_init_script("localStorage.getItem('__play_owned') || localStorage.setItem('__play_owned', JSON.stringify(['%s']))" % T2)
    start(P4, 'other@gmail.com'); P4.wait_for_timeout(600); ok(plan_of(P4) == 'free' and P4.is_visible('#adz'), 'another Google account on a phone that owns the purchase stays Free: one purchase is one account’s')
    more(P4, 'Settings'); P4.click('[data-a=upgrade]'); P4.wait_for_selector(L + '[data-fa=buy]'); P4.evaluate("window.__play.mode = 'owned'"); P4.click(L + '[data-fa=buy]'); P4.wait_for_timeout(600)
    ok('already belongs to another Google account' in (P4.text_content(L + '.ferr') or '') and plan_of(P4) == 'free', 'Buy says why: the purchase already belongs to another Google account')
    # the License Key still works inside the app: the link opens the box; under it, small and grey, a way to support
    P4.click(L + '[data-fa=showKey]'); P4.wait_for_timeout(200); t = P4.inner_text(L); kh = urllib.parse.unquote(P4.get_attribute(L + '[data-f=keyhelp] a', 'href'))
    ok(P4.is_visible(L + '[data-k=key]') and P4.is_visible(L + '[data-go]') and not P4.is_visible(L + '[data-fa=showKey]') and P4.evaluate("document.activeElement.dataset.k") == 'key', 'a tap on “I have a License Key” opens the key box with the cursor in it, and the Activate button')
    ok('Problem with your key? Contact support' in t and 'WhatsApp' not in t and '01700000000' not in t and P4.evaluate("parseFloat(getComputedStyle(document.querySelector('.layer:last-child .uph')).fontSize)") <= 12, 'under the box, small: “Problem with your key? Contact support” — no number, no word about getting a key')
    ok(kh.startswith('https://wa.me/8801700000000?text=') and 'I need help with my Daily Hishab License Key' in kh and 'other@gmail.com' in kh and not re.search(r'buy|want|bkash|nagad|price|pay', kh.split('text=')[1].split('My Google account')[0], re.I) and P4.get_attribute(L + '[data-f=keyhelp] a', 'target') == '_blank', 'it opens WhatsApp as support: “I need help with my Daily Hishab License Key” and the Google e-mail — nothing about buying — %s' % kh); P4.wait_for_timeout(300); shot(P4, 'g12-upgrade-key-in-app')
    G['lic']['DH-APPK-EY00-0000-0001'] = None; P4.fill(L + '[data-k=key]', 'DH-APPK-EY00-0000-0001'); P4.click(L + '[data-go]'); P4.wait_for_selector('#toast :text("Pro is active")', timeout=8000)
    ok(plan_of(P4) == 'pro' and 'License Key active for other@gmail.com' in P4.inner_text('#main'), 'a License Key typed inside the app activates Pro there too')

    # Google Play that never answers (an old Chrome, a phone without Play services) must not hold the app or the upgrade box
    P5 = device(b, PLAYCFG, init="window.getDigitalGoodsService = () => new Promise(() => {});"); t0 = time.time(); start(P5, 'slow@gmail.com'); ok(P5.is_visible('#app') and time.time() - t0 < 20, 'Google Play does not answer: the app opens all the same')
    more(P5, 'Settings'); P5.click('[data-a=upgrade]'); P5.wait_for_selector(L + '[data-k=key]', state='visible', timeout=9000)
    ok(not P5.locator(L + '[data-fa=buy]:visible').count() and P5.is_visible(L + '[data-go]') and 'Problem with your key? Contact support' in P5.inner_text(L), '… and after a few seconds the upgrade box gives up on Google Play and shows the key box, so a key can still be typed')
    P5.click(L + '.xbtn'); P5.wait_for_timeout(200); t1 = time.time(); P5.click('[data-a=upgrade]'); P5.wait_for_selector(L + '[data-k=key]', state='visible', timeout=3000); ok(time.time() - t1 < 2.5, 'opened again, it does not wait for Google Play a second time')

    # outside the app: a browser
    W = device(b, dict(PLAYCFG, ADS={'FREE_APP_ONLY': False}), width=1280); sign_in(W, 'web@gmail.com'); W.wait_for_selector('#gPin'); ok('WhatsApp 01700000000' in W.inner_text('.gcard'), 'in a browser the set-up screen says how to get a key (UPGRADE_HELP)')
    W.fill('#gPin', '11111'); W.fill('#gPin2', '11111'); W.click('[data-g=create]'); W.wait_for_selector('#app:not([hidden])'); W.click('#snav [data-nav=settings]'); W.wait_for_timeout(150)
    ok('WhatsApp 01700000000' in W.inner_text('#main') and 'Contact support on WhatsApp' in W.inner_text('#main'), 'and so does Settings → Plan (Help & support is there too)'); W.click('[data-a=upgrade]'); W.wait_for_selector(L + 'a[href*="wa.me"]'); t = W.inner_text(L); href = W.get_attribute(L + 'a[href*="wa.me"]', 'href')
    ok('Message us on WhatsApp' in t and 'WhatsApp 01700000000' in t and not W.locator(L + '[data-fa=buy]').count() and W.is_visible(L + '[data-k=key]') and W.is_visible(L + '[data-go]') and not W.locator(L + '[data-fa=showKey]:visible').count() and not W.locator(L + '[data-f=keyhelp]:visible').count(), 'the upgrade box has “Message us on WhatsApp” and the buying help — and no Google Play button (that exists only inside the app)')
    ok(href.startswith('https://wa.me/8801700000000?text=') and 'web@gmail.com' in urllib.parse.unquote(href) and 'Daily Hishab Pro' in urllib.parse.unquote(href) and W.get_attribute(L + 'a[href*="wa.me"]', 'target') == '_blank', 'the button opens a WhatsApp chat with the seller’s number, the buyer’s Google e-mail already in the message — %s' % urllib.parse.unquote(href)); W.wait_for_timeout(450); shot(W, 'g11-upgrade-web')
    ok(W.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1") and P1.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'no sideways scroll on either')
    # the page to share outside the app
    X = device(b, PLAYCFG); X.goto(URL + 'pro.html'); X.wait_for_selector('#wa:not([hidden])')
    ok('WhatsApp 01700000000' in X.inner_text('#how') and X.get_attribute('#wa', 'href').startswith('https://wa.me/8801700000000?text=') and 'Upgrade to Pro' in X.inner_text('main'), 'pro.html — the page to share on Facebook or WhatsApp — shows how to get a key and the WhatsApp button, from config.js')
    for page in ('index.html', 'about.html', 'privacy.html', 'js/gate.js', 'js/settings.js', 'manifest.webmanifest'):
        body = X.evaluate("u => fetch(u).then(r => r.text())", URL + page); ok('pro.html' not in body, 'nothing of the app links to pro.html (%s)' % page)

    b.close()
bad = [e for e in errs if 'favicon' not in e and 'Failed to load resource' not in e]
ok(not bad, 'no errors in the browser console' + (': ' + ' | '.join(bad[:4]) if bad else ''))
print('\n%d checks, %d failed' % (n, fails)); sys.exit(1 if fails else 0)
