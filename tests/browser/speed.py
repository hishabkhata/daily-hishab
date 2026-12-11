# Daily Hishab — speed with a big book: 5,000 entries, CPU slowed 4× (roughly a mid-range Android phone).
# Run:  python3 tests/browser/speed.py   (local server on docs/ at :8765)
import os, json, random, time, sys, datetime
import os as _os
CHROME = _os.environ.get('DH_CHROME', '/usr/bin/google-chrome'); CHROME = CHROME if _os.path.exists(CHROME) else None
from playwright.sync_api import sync_playwright
URL = os.environ.get('DH_URL', 'http://localhost:8765/'); N = int(os.environ.get('DH_N', '5000'))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, accept_downloads=True); pg = ctx.new_page()
    pg.goto(URL); pg.fill('#gName', 'Speed'); pg.fill('#gPin', '12345'); pg.fill('#gPin2', '12345'); pg.click('[data-g=create]'); pg.wait_for_selector('#app:not([hidden])')
    pg.click('#tabs [data-a=more]'); pg.click('.menu .btn:has-text("Settings")')
    pg.click('[data-a=bkOpen]')
    with pg.expect_download() as d: pg.click('[data-a=bkFile]')
    snap = json.load(open(d.value.path(), encoding='utf-8')); D = snap['data']; random.seed(7)
    accs = [a['id'] for a in D['acc'].values() if a.get('cur') == 'BDT']; cats = {t: [c['id'] for c in D['cat'].values() if c['type'] == t and not c['parent']] for t in ('income', 'expense')}; u = int(time.time() * 1000)
    for i in range(N):
        inc = random.random() < 0.15; date = (datetime.date(2025, 1, 1) + datetime.timedelta(days=i * 690 // N)).isoformat()      # two years, ending last month
        tid = 'T%06d' % i; amt = round(random.uniform(20, 60000 if inc else 4000), 2)
        D['tx'][tid] = {'id': tid, 'u': u + i, 'date': date, 'type': 'income' if inc else 'expense', 'desc': 'Entry %d' % i, 'cat': random.choice(cats['income' if inc else 'expense']), 'sub': '', 'acc': random.choice(accs),
                        'amt': amt if inc else -amt, 'person': '', 'prj': '', 'inv': '', 'note': '', 'ref': '', 'link': '', 'st': '', 'by': 'Speed', 'at': '2026-01-01T00:00:00.000Z'}
    path = '/tmp/dh-big-book.json'; json.dump(snap, open(path, 'w', encoding='utf-8')); size = os.path.getsize(path) / 1e6
    with pg.expect_file_chooser() as fc: pg.click('[data-a=bkRestoreFile]')
    fc.value.set_files(path); pg.fill('.layer:last-child [data-k=w]', 'RESTORE'); pg.click('.layer:last-child [data-go]'); pg.wait_for_selector('#toast :text("Restored")', timeout=60000); pg.wait_for_timeout(2500)
    cdp = ctx.new_cdp_session(pg); cdp.send('Emulation.setCPUThrottlingRate', {'rate': int(os.environ.get('DH_SLOW', '4'))})
    def timed(fn):
        t = time.perf_counter(); fn(); return (time.perf_counter() - t) * 1000
    opens = []
    for _ in range(3): opens.append(timed(lambda: (pg.reload(), pg.wait_for_selector('.hero .v'))))
    def save():
        pg.fill('.layer:last-child [data-k=amount]', '123'); pg.click('.layer:last-child [data-pk=acc] .dd'); pg.click('.layer:last-child [data-pk=acc] .it:has-text("Cash")')
        pg.click('.layer:last-child [data-pk=cat] .dd'); pg.click('.layer:last-child [data-pk=cat] .it:has-text("Food")'); pg.fill('.layer:last-child [data-k=desc]', 'speed test')
        return timed(lambda: (pg.click('.layer:last-child [data-go]'), pg.wait_for_selector('#main .row:has-text("speed test")')))
    pg.click('#tabs .plus'); pg.click('.menu .btn:has-text("Expense")'); t_save = save()
    t_form = timed(lambda: (pg.click('#tabs .plus'), pg.click('.menu .btn:has-text("Expense")'), pg.wait_for_selector('.layer [data-k=amount]'))); pg.click('.layer:last-child .xbtn')
    def page(name, sel): pg.click('#tabs [data-a=more]'); return timed(lambda: (pg.locator('.menu .btn', has_text=name).first.click(), pg.wait_for_selector(sel)))
    t_exp = page('Expense', '#main .bd'); pg.click('.chip[data-p=all]'); t_all = timed(lambda: (pg.click('.chip[data-p=year]'), pg.wait_for_selector('.chip.on[data-p=year]'), pg.wait_for_selector('#main .bd')))
    t_ent = timed(lambda: (pg.click('#tabs [data-nav=entries]'), pg.wait_for_selector('#main .row'))); t_tax = page('Income Tax', '#main table')
    res = pg.evaluate("performance.getEntriesByType('resource').filter(r => /\\.(js|css)$/.test(r.name)).reduce((a, r) => a + r.decodedBodySize, 0)")
    print('Book: %d entries (%.1f MB as a file). CPU slowed %s×.' % (N + 1, size, os.environ.get('DH_SLOW', '4')))
    print('  Open the app → Dashboard on screen : %4.0f ms  (3 runs: %s)' % (sorted(opens)[1], ', '.join('%.0f' % x for x in opens)))
    print('  Tap Save → entry on the Dashboard  : %4.0f ms' % t_save)
    print('  Open the Add Entry form            : %4.0f ms' % t_form)
    print('  Open Expense page                  : %4.0f ms   · change period: %.0f ms' % (t_exp, t_all))
    print('  Open Entries page                  : %4.0f ms   · Income Tax page: %.0f ms' % (t_ent, t_tax))
    print('  App code (all JS + CSS, unzipped)  : %4.0f KB' % (res / 1024))
    b.close()
