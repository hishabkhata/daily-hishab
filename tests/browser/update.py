# Daily Hishab — the Refresh button after a new upload (build 27).
# A copy of docs/ is served from a temporary folder; the app is opened and stored for offline use; then a "new build" is
# put in the folder (a changed file and a raised BUILD) and Refresh is tapped once: the app must come back as the new build,
# on the same page, without the PIN. Also: Refresh with no connection loads the stored app again.
# Run: python3 tests/browser/update.py        (starts its own server on :8790)
import os, re, sys, shutil, tempfile, threading, functools, http.server
CHROME = os.environ.get('DH_CHROME', '/usr/bin/google-chrome'); CHROME = CHROME if os.path.exists(CHROME) else None
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); DOCS = os.path.join(HERE, '..', '..', 'docs'); PORT = int(os.environ.get('DH_PORT', '8790'))
tmp = tempfile.mkdtemp(prefix='dh-update-'); D = os.path.join(tmp, 'docs'); shutil.copytree(DOCS, D)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=D)); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://localhost:%d/' % PORT
fails = 0; n = 0
def ok(c, m):
    global fails, n; n += 1
    if not c: fails += 1
    print(('ok   ' if c else 'FAIL ') + m)
def edit(name, fn):
    p = os.path.join(D, name); s = open(p, encoding='utf-8').read(); t = fn(s); assert t != s, name; open(p, 'w', encoding='utf-8').write(t)
def refresh(pg, ms=25000):                     # tap Refresh and wait until the app has been loaded again
    pg.evaluate("window.__old = 1"); pg.click('#sync')
    for _ in range(ms // 100):
        try:
            if pg.evaluate("!window.__old && !!document.getElementById('app') && !document.getElementById('app').hidden && !!document.querySelector('#main > *')"): return True
        except Exception: pass
        pg.wait_for_timeout(100)
    return False
label = lambda pg: pg.inner_text('#tabs [data-nav=entries]').strip()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']); ctx = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL); pg.fill('#gName', 'Rahim'); pg.fill('#gPin', '12345'); pg.fill('#gPin2', '12345'); pg.click('[data-g=create]'); pg.wait_for_selector('#app:not([hidden])')
    pg.evaluate("navigator.serviceWorker.ready.then(() => 1)"); pg.wait_for_timeout(1500)
    ok(label(pg) == 'Entries' and pg.evaluate("!!navigator.serviceWorker.controller"), 'the app is open and stored on the device for offline use')
    # a new build is uploaded
    edit('index.html', lambda s: s.replace('>Entries<', '>Entries v2<')); edit('sw.js', lambda s: re.sub(r'BUILD = (\d+)', lambda m: 'BUILD = %d' % (int(m.group(1)) + 1000), s))
    pg.click('#tabs [data-nav=entries]'); pg.wait_for_timeout(100)
    ok(refresh(pg), 'after a new upload, one tap on Refresh loads the app again')
    ok(label(pg) == 'Entries v2', 'it is the NEW build that comes back (the changed file is on screen)')
    ok(pg.text_content('#title') == 'Entries' and not pg.is_visible('#gate'), 'on the page that was open, and the PIN is not asked')
    ok('Updated to the newest version' in (pg.text_content('#toast') or ''), 'it says "Updated to the newest version"')
    pg.wait_for_timeout(2400); ok(refresh(pg) and label(pg) == 'Entries v2' and 'Refreshed' in (pg.text_content('#toast') or ''), 'Refresh again with nothing new: loaded again, same build, it says "Refreshed"')
    # an entry typed just before Refresh is not lost
    pg.click('#tabs .plus'); pg.click('.addm [data-g=income]'); pg.fill('.layer:last-child [data-k=amount]', '777'); pg.click('.layer:last-child [data-pk=acc] .dd'); pg.click('.layer:last-child [data-pk=acc] .it:has-text("Cash")'); pg.click('.layer:last-child [data-go]'); pg.wait_for_timeout(60)
    ok(refresh(pg) and '777' in pg.inner_text('#main'), 'an entry saved a moment before Refresh is still there after it')
    # no connection: the stored app is loaded again
    ctx.set_offline(True); pg.wait_for_timeout(300)
    ok(refresh(pg) and pg.text_content('#title') == 'Entries' and '777' in pg.inner_text('#main'), 'with no internet, Refresh loads the stored app again: same page, same entries')
    ok(not errs, 'no errors on the page' + ('' if not errs else ' — ' + ' | '.join(errs[:3])))
    b.close()
srv.shutdown(); shutil.rmtree(tmp, ignore_errors=True)
print('\n%d checks, %d failed' % (n, fails)); sys.exit(1 if fails else 0)
