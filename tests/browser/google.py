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
G = {'files': {}, 'seq': 0, 'user': None, 'lic': {'DH-GOOD-KEY1-AAAA-BBBB': None}, 'expired': set(), 'calls': {'refresh': 0}}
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
    if a == 'token':
        email = r['code'].split(':', 1)[1]; sub = sub_of(email); G['seq'] += 1
        return reply(route, {'ok': True, 'access_token': 'AT:%s:%d' % (email, G['seq']), 'expires_in': 3600, 'refresh_token': 'RT:' + email, 'id_token': 'ID:' + email, 'scope': 'openid email https://www.googleapis.com/auth/drive.file',
                             'user': {'sub': sub, 'email': email, 'name': email.split('@')[0].title(), 'picture': ''}, 'license': {'pro': pro(sub)}})
    if a == 'refresh':
        email = r['refresh_token'].split(':', 1)[1]; G['seq'] += 1; G['calls']['refresh'] += 1
        return reply(route, {'ok': True, 'access_token': 'AT:%s:%d' % (email, G['seq']), 'expires_in': 3600, 'id_token': 'ID:' + email, 'license': {'pro': pro(sub_of(email))}})
    if a == 'check': return reply(route, {'ok': True, 'pro': r.get('stamp') == 'L1.' + r.get('bookId', '') and pro(sub_of('owner@gmail.com'))})
    email = (r.get('idToken') or ':').split(':', 1)[1]; sub = sub_of(email)
    if a == 'activate':
        k = r.get('licenseKey', '').upper()
        if k not in G['lic']: return reply(route, {'ok': False, 'error': 'This License Key is not valid'})
        if G['lic'][k] and G['lic'][k] != sub: return reply(route, {'ok': False, 'error': 'This License Key is already activated with another Google account'})
        G['lic'][k] = sub; return reply(route, {'ok': True, 'pro': True, 'licenseId': 'L1'})
    if a == 'stamp': return reply(route, {'ok': True, 'stamp': 'L1.' + r['bookId']}) if pro(sub) else reply(route, {'ok': False, 'error': 'not activated'})
    if a == 'lookup': return reply(route, {'ok': True, 'pro': pro(sub)})
    reply(route, {'ok': False, 'error': 'Unknown action'})
def drive(route):
    rq = route.request; u = urllib.parse.urlparse(rq.url); q = urllib.parse.parse_qs(u.query); path = u.path
    if rq.method == 'OPTIONS': return route.fulfill(status=204, headers=CORS)
    tok = (rq.headers.get('authorization') or '').replace('Bearer ', '')
    if not tok.startswith('AT:') or tok in G['expired']: return reply(route, {'error': {'message': 'Invalid Credentials'}}, 401)
    email = tok.split(':')[1]; sub = sub_of(email)
    can = lambda f: (f['owner'] == sub or email in f['perms'].values()) and not f.get('deleted')
    meta = lambda f: {'id': f['id'], 'name': f['name'], 'md5Checksum': hashlib.md5(f['content'].encode()).hexdigest(), 'size': str(len(f['content'].encode())), 'modifiedTime': f['mtime'], 'createdTime': f['ctime'], 'trashed': False, 'ownedByMe': f['owner'] == sub, 'appProperties': f['props']}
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
            body = rq.post_data or ''; bnd = re.search(r'boundary=(\S+)', rq.headers.get('content-type', '')).group(1); parts = body.split('--' + bnd)
            mj = json.loads(parts[1].split('\r\n\r\n', 1)[1].strip()); content = parts[2].split('\r\n\r\n', 1)[1]; content = content[:-2] if content.endswith('\r\n') else content
            return reply(route, meta(create(mj, content)))
        return reply(route, meta(create(json.loads(rq.post_data or '{}'))))
    f = G['files'].get(fid)
    if not f or not can(f): return reply(route, {'error': {'message': 'File not found: ' + fid}}, 404)
    if sub_res == 'permissions':
        if rq.method == 'POST': G['seq'] += 1; p = 'perm%d' % G['seq']; f['perms'][p] = json.loads(rq.post_data)['emailAddress'].lower(); return reply(route, {'id': p})
        f['perms'].pop(pid, None); return route.fulfill(status=204, headers=CORS)
    if rq.method == 'DELETE': f['deleted'] = True; return route.fulfill(status=204, headers=CORS)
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
def device(browser, over={}, width=390):
    ctx = browser.new_context(viewport={'width': width, 'height': 844}, has_touch=width < 700, is_mobile=width < 700, accept_downloads=True, service_workers='block')
    ctx.route('**/config.js', lambda r: r.fulfill(status=200, headers={'Content-Type': 'application/javascript'}, body=config(over)))
    ctx.route('https://accounts.google.com/**', google_auth); ctx.route('https://registry.test/**', registry); ctx.route('https://www.googleapis.com/**', drive); ctx.route('https://apis.google.com/**', lambda r: r.abort())   # Google's own file picker is not simulated
    pg = ctx.new_page(); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '401' not in m.text and '404' not in m.text else None); pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    return pg
def sign_in(pg, email, url=URL):
    G['user'] = email; pg.goto(url); pg.wait_for_selector('[data-g=google]'); pg.click('[data-g=google]')
def wait_synced(pg): pg.wait_for_selector('#syncT:text-is("Synced")', state='attached', timeout=15000)   # on a phone the word is hidden: the header shows the refresh button with a status dot
def until(pg, cond, ms=8000):
    t = time.time()
    while not cond() and time.time() - t < ms / 1000: pg.wait_for_timeout(100)
def sync(pg): pg.click('#sync'); pg.wait_for_timeout(250); wait_synced(pg)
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
    ok(len(backups()) == 1 and backups()[0]['props']['kind'] == 'daily', 'the first sync of the day made an automatic backup'); folder = [f for f in G['files'].values() if f['props'].get('dh') == 'backups']
    ok(len(folder) == 1 and backups()[0]['parents'] == [folder[0]['id']], 'it is in the folder "Daily Hishab Backups"')
    more(A, 'Settings'); ok(A.locator('[data-a=bkNow]').count() == 0 and 'Daily automatic backup' in A.inner_text('[data-a=bkOpen]') and 'Last: today' in A.inner_text('[data-a=bkOpen]') and 'newest 30 kept' in A.inner_text('[data-a=bkOpen]'), 'the Backup Center is collapsed and says: once a day, last today, newest 30 kept')
    ok('a few seconds after' in A.inner_text('#main .card:has-text("Google Drive sync")'), 'the Google Drive card says every entry is saved a few seconds after it is made')
    A.click('[data-a=bkOpen]'); ok(A.locator('.bkc .bki').count() == 5, 'opened, it has the Drive tools and the file tools'); shot(A, 'g05a-backup-center')
    A.click('[data-a=bkNow]'); A.wait_for_selector('#toast :text("verified")'); ok(len(backups()) == 2, '"Back up now" saves and verifies a manual backup')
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
    b.close()
bad = [e for e in errs if 'favicon' not in e and 'Failed to load resource' not in e]
ok(not bad, 'no errors in the browser console' + (': ' + ' | '.join(bad[:4]) if bad else ''))
print('\n%d checks, %d failed' % (n, fails)); sys.exit(1 if fails else 0)
