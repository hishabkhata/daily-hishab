# Daily Hishab — an independent QC pass (separate from walk.py).
#   1. EVERY Quick Entry tile is used to save a real entry; the balances are compared with figures worked by hand.
#   2. Every page, every report and the detail sheets are opened and read for broken text (undefined, NaN, [object …]),
#      sideways scroll and console errors — on an empty book, a full book and a book with everything reversed.
#   3. Every entry is opened in Edit and saved unchanged: no figure may move.
#   4. Every entry is reversed, newest first: every balance must return to zero.
# Run: python3 tests/browser/qc.py    (local server on docs/ at :8765, or DH_URL)
import sys, os, re, json
CHROME = os.environ.get('DH_CHROME', '/usr/bin/google-chrome'); CHROME = CHROME if os.path.exists(CHROME) else None
from playwright.sync_api import sync_playwright
URL = os.environ.get('DH_URL', 'http://localhost:8765/')
SHOTS = os.environ.get('DH_SHOTS', '')
fails = 0; n = 0; errs = []
def ok(c, m):
    global fails, n; n += 1
    if not c: fails += 1
    print(('ok   ' if c else 'FAIL ') + m)
BAD = re.compile(r'\bundefined\b|\bNaN\b|\[object |Invalid Date|\bnull\b|\bInfinity\b')
PAGES = ['dashboard', 'entries', 'income', 'expense', 'payments', 'accounts', 'people', 'shopping', 'investments', 'projects', 'reports', 'tax', 'categories', 'settings']

def run(p, width, height, mobile, theme=''):
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=1, has_touch=mobile, is_mobile=mobile, service_workers='block')
    pg = ctx.new_page(); mark = len(errs)
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    tag = ('%s %d%s' % ('phone' if mobile else 'PC', width, ' · ' + theme if theme else ''))
    shot = lambda name: pg.screenshot(path=os.path.join(SHOTS, '%s-%d%s.png' % (name, width, '-' + theme if theme else ''))) if SHOTS else None
    J = lambda code: pg.evaluate("async () => { const A = await import('./js/actions.js'), S = await import('./js/store.js'), L = await import('./js/ledger.js'), U = await import('./js/ui.js'); const D = () => S.getD(), id = (c, n) => (S.list(c).find(x => x.name === n) || {}).id; " + code + " }")
    L = '.layer:last-child '
    def scan(what, sel='#main'):
        txt = pg.inner_text(sel) if pg.locator(sel).count() else ''
        m = BAD.search(txt); wide = pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
        ok(not m and wide, '%s: %s reads clean%s%s' % (tag, what, '' if not m else ' — FOUND "%s" in: …%s…' % (m.group(0), txt[max(0, m.start() - 60):m.end() + 40].replace('\n', ' ')), '' if wide else ' — SIDEWAYS SCROLL'))
    def close_layers():
        for _ in range(6):
            if not pg.locator('#layers .layer').count(): break
            x = pg.locator(L + '.xbtn')
            if x.count(): x.first.click()
            else: pg.keyboard.press('Escape')
            pg.wait_for_timeout(80)
    def go(page): J("U.showPage('%s')" % page); pg.wait_for_timeout(120)
    def crawl(state):
        for page in PAGES:
            go(page)
            if page == 'dashboard' and pg.locator('#main .bal[data-on="0"]').count(): pg.click('#main .bal'); pg.wait_for_timeout(60)
            allc = pg.locator('#main .chip[data-p=all]')
            if allc.count(): allc.first.click(); pg.wait_for_timeout(80)
            scan('%s · page %s' % (state, page))
            # one of each kind of row that opens a sheet
            kinds = pg.evaluate("[...new Set([...document.querySelectorAll('#main button.row[data-a], #main button.card[data-a], #main .k[data-a]')].map(e => e.dataset.a))]")
            for a in kinds:
                if a in ('nav', 'impPick') or a.startswith('go') or a.startswith('del'): continue
                el = pg.locator('#main [data-a=%s]' % a).first
                if not el.is_visible(): continue
                el.click(); pg.wait_for_timeout(140)
                if pg.locator('#layers .layer').count(): scan('%s · %s → sheet "%s"' % (state, page, a), L); close_layers()
                else: go(page)
        go('reports')
        for rid in pg.evaluate("[...document.querySelectorAll('#main [data-a=report]')].map(e => e.dataset.id)"):
            pg.click('#main [data-a=report][data-id="%s"]' % rid); pg.wait_for_timeout(140); c = pg.locator(L + '.chip[data-p=all]')
            if c.count(): c.first.click(); pg.wait_for_timeout(80)
            scan('%s · report %s' % (state, rid), L); close_layers()
        go('dashboard')

    pg.goto(URL); pg.wait_for_selector('#gName')
    if theme: pg.evaluate("window.dhTheme('%s')" % theme)
    pg.fill('#gName', 'QC User'); pg.fill('#gPin', '12345'); pg.fill('#gPin2', '12345'); pg.click('[data-g=create]'); pg.wait_for_selector('#app:not([hidden])')
    crawl('empty book')

    # ---- masters (through the same actions the forms call)
    r = J("""const out = []; const add = (f, d) => { const r = A[f](d); if (r.error) out.push(f + ': ' + r.error); };
      if (!id('acc', 'Cash')) add('addAccount', { name: 'Cash', type: 'cash' });
      add('addAccount', { name: 'QC Bank', type: 'bank', balance: 50000 });
      add('addPerson', { name: 'QC Rafiq', type: 'Individual' }); add('addPerson', { name: 'QC Store', type: 'Business' }); add('addPerson', { name: 'QC Lender', type: 'Individual' });
      add('addProject', { name: 'QC Project' }); add('addInvestment', { name: 'QC Shop' }); return out;""")
    ok(r == [], tag + ': accounts, people, a project and an investment are added' + (' — ' + '; '.join(r) if r else ''))

    # ---- 1. every Quick Entry tile saves an entry
    def tile(label):
        go('dashboard')
        if pg.get_attribute('#qt-entry', 'aria-selected') != 'true': pg.click('#qt-entry'); pg.wait_for_timeout(60)
        if pg.locator('.qs .qm').count(): pg.click('.qs .qm'); pg.wait_for_timeout(260)      # "All entries" gives its place to the rest of the tiles
        pg.locator('.qs .q', has=pg.locator('span:last-child', has_text=re.compile('^' + re.escape(label).replace('\\ ', '\\s') + '$'))).first.click(); pg.wait_for_timeout(140)
    TICK = {'person': 'onPerson', 'prj': 'onPrj', 'ref': 'onMore', 'note': 'onMore'}
    def opened(key):
        box = L + '[data-k=%s]' % TICK.get(key, '-')
        if key in TICK and pg.locator(box).count() and pg.is_visible(box) and pg.is_enabled(box) and not pg.is_checked(box): pg.check(box); pg.wait_for_timeout(60)
    def pick(key, text): opened(key); pg.click(L + '[data-pk=%s] .dd' % key); pg.click(L + '[data-pk=%s] .it:has-text("%s")' % (key, text)); pg.wait_for_timeout(40)
    def fill(key, val): opened(key); pg.fill(L + '[data-k=%s]' % key, str(val))
    def link(i=1): pg.select_option(L + '[data-k=link]', index=i); pg.wait_for_timeout(60)
    def link_by(text): pg.select_option(L + '[data-k=link]', value=pg.evaluate("t => [...document.querySelectorAll('.layer:last-child [data-k=link] option')].find(o => o.textContent.includes(t)).value", text)); pg.wait_for_timeout(60)
    def last(): return J("const a = Object.values(S.S.B.tx).filter(t => !t.d).sort((x, y) => (y.at || 0) - (x.at || 0) || (y.u || 0) - (x.u || 0)); return a.length ? { type: a[0].type, n: a.length, amt: a[0].amt } : { n: 0 };")
    def count(): return J("return Object.values(S.S.B.tx).filter(t => !t.d).length")
    def save_as(label, types, more=''):
        before = count(); pg.click(L + '[data-go]'); pg.wait_for_timeout(220)
        err = pg.inner_text(L + '.ferr') if pg.locator(L + '.ferr').count() and pg.locator('#layers .layer').count() else ''
        added = J("const a = Object.values(S.S.B.tx).filter(t => !t.d).sort((x, y) => (x.at || 0) - (y.at || 0)); return a.slice(%d).map(t => t.type + (t.kind ? ':' + t.kind : ''))" % before)
        good = not pg.locator('#layers .layer').count() and sorted(added) == sorted(types)
        ok(good, '%s: Quick Entry → %s saves %s%s' % (tag, label, ' + '.join(types), '' if good else ' — GOT %s%s' % (added, ' · form says: ' + err if err else '')))
        close_layers()
    steps = [
        ('Opening Balance', ['opening_balance'], lambda: (fill('amount', 100000), pick('acc', 'Cash'))),
        ('Income', ['income'], lambda: (fill('amount', 50000), pick('acc', 'Cash'), pick('cat', 'Salary'))),
        ('Expense', ['expense'], lambda: (fill('amount', 1200), pick('acc', 'Cash'), pick('cat', 'Food'))),
        ('Transfer', ['transfer'], lambda: (pick('from', 'Cash'), pick('to', 'QC Bank'), fill('amount', 10000))),
        ('Add Receivable', ['add_receivable'], lambda: (pick('person', 'QC Rafiq'), fill('amount', 3000))),
        ('Receive Payment', ['receive_payment'], lambda: (pick('person', 'QC Rafiq'), fill('amount', 2000), pick('acc', 'Cash'))),
        ('Add Payable', ['add_payable'], lambda: (pick('person', 'QC Store'), fill('amount', 4000))),
        ('Make Payment', ['make_payment'], lambda: (pick('person', 'QC Store'), fill('amount', 1500), pick('acc', 'Cash'))),
        ('Pay Bill', ['pay_bill'], lambda: (fill('amount', 900), pick('acc', 'Cash'), pick('cat', 'Utilities'))),
        ('Buy on Credit', ['credit_purchase'], lambda: (fill('amount', 3000), fill('paid', 1000), pick('acc', 'Cash'), pick('person', 'QC Store'), pick('cat', 'Shopping'))),
        ('Sadaqah', ['gift'], lambda: (fill('amount', 100), pick('acc', 'Cash'))),
        ('Gift', ['gift'], lambda: (fill('amount', 100), pick('acc', 'Cash'))),
        ('Donation / Dan', ['gift'], lambda: (fill('amount', 100), pick('acc', 'Cash'))),
        ('Zakat', ['gift'], lambda: (fill('amount', 100), pick('acc', 'Cash'))),
        ('Other Gift', ['gift'], lambda: (fill('amount', 100), pick('acc', 'Cash'))),
        ('Advance Payment', ['advance_payment'], lambda: (fill('amount', 700), pick('acc', 'Cash'), pick('person', 'QC Rafiq'))),
        ('Loan Given', ['loan_given'], lambda: (pick('person', 'QC Rafiq'), fill('amount', 5000), pick('acc', 'Cash'), fill('name', 'QC loan out'))),
        ('Loan Received', ['loan_received'], lambda: (pick('person', 'QC Lender'), fill('amount', 8000), pick('acc', 'Cash'), fill('name', 'QC loan in'))),
        ('Loan Repaid to Me', ['loan_repay_received'], lambda: (link(), fill('amount', 1000), pick('acc', 'Cash'))),
        ('Repay a Loan', ['loan_repay_paid'], lambda: (link(), fill('amount', 2000), pick('acc', 'Cash'))),
        ('New Investment', ['new_investment'], lambda: (pick('inv', 'QC Shop'), fill('amount', 20000), pick('acc', 'Cash'))),
        ('Profit Received', ['profit_received'], lambda: (pick('inv', 'QC Shop'), fill('amount', 1500), pick('acc', 'Cash'))),
        ('Capital Withdrawal', ['capital_withdrawal'], lambda: (pick('inv', 'QC Shop'), fill('amount', 5000), pick('acc', 'Cash'))),
        ('New Deposit', ['new_deposit'], lambda: (fill('name', 'QC DPS'), fill('amount', 6000), pick('acc', 'Cash'))),
        ('New FDR', ['new_fdr'], lambda: (fill('name', 'QC FDR'), fill('amount', 30000), pick('acc', 'QC Bank'))),
        ('Withdraw Deposit / FDR', ['deposit_withdrawal'], lambda: (link_by('QC DPS'), fill('amount', 6200), pick('acc', 'Cash'))),
        ('FDR Interest', ['fdr_interest'], lambda: (link_by('QC FDR'), fill('amount', 800), pick('acc', 'QC Bank'))),
        ('Adjustment', ['adjustment'], lambda: (fill('amount', -50), pick('acc', 'Cash'))),
    ]
    for label, types, do in steps:
        tile(label)
        if not pg.locator(L + '[data-go]').count(): ok(False, '%s: Quick Entry → %s opens the entry form' % (tag, label)); close_layers(); continue
        try: do()
        except Exception as e: ok(False, '%s: Quick Entry → %s: the form could not be filled (%s)' % (tag, label, str(e).split('\n')[0][:160])); close_layers(); continue
        save_as(label, types)
    gk = J("return Object.values(S.S.B.tx).filter(t => !t.d && t.type === 'gift').sort((x, y) => (x.at || 0) - (y.at || 0)).map(t => t.gk)")
    ok(gk == ['sadaqah', 'gift', 'donation', 'zakat', 'other'], tag + ': each gift tile saved its own kind (%s)' % ', '.join(gk))
    # Set-off (No Cash): QC Rafiq owes ৳1,000 of dues and ৳4,000 of the loan; I owe him ৳600
    J("A.addEntry({ type: 'add_payable', date: (await import('./js/util.js')).today(), amount: 600, person: id('ppl', 'QC Rafiq') })")
    tile('Set-off (No Cash)')
    names = [x.split('\n')[0].strip() for x in pg.locator(L + '.cl .it').all_inner_texts()]
    ok(names == ['QC Rafiq'], tag + ': Quick Entry → Set-off lists only who owes both ways (%s)' % ', '.join(names))
    if names:
        pg.click(L + '.cl .it'); pg.wait_for_timeout(160); cash0 = J("return D().acc[id('acc', 'Cash')]")
        save_as('Set-off (No Cash)', ['receive_payment', 'make_payment'])
        ok(J("return D().acc[id('acc', 'Cash')]") == cash0, tag + ': the set-off moved no money')
    close_layers(); tile('Shopping List')
    ok(pg.text_content('#title') == 'Shopping List' and not pg.locator('#layers .layer').count(), tag + ': Quick Entry → Shopping List opens the Shopping page')
    if pg.locator('#shopNew').count(): pg.fill('#shopNew', 'QC item'); pg.keyboard.press('Enter'); pg.wait_for_timeout(120)
    ok(J("return S.list('shop').some(i => i.name === 'QC item')"), tag + ': an item typed there is on the list')

    # ---- the figures, against a sum worked by hand
    f = J("""const B = S.S.B, d = D(), b = L.balances(B, d), o = n => L.owed(d.ppl[id('ppl', n)]);
      return { cash: d.acc[id('acc', 'Cash')], bank: d.acc[id('acc', 'QC Bank')], rafiq: [o('QC Rafiq').recv, o('QC Rafiq').pay], store: [o('QC Store').recv, o('QC Store').pay], lender: [o('QC Lender').recv, o('QC Lender').pay],
        inv: b.inv, dep: b.dep, fdr: b.fdr, net: b.netWorth, finite: Object.values(d.acc).every(Number.isFinite) && Number.isFinite(b.netWorth) };""")
    # Cash: 100000 +50000 −1200 −10000 +2000 −1500 −900 −1000 −500 −700 −5000 +8000 +1000 −2000 −20000 +1500 +5000 −6000 +6200 −50
    ok(f['cash'] == 124850 and f['bank'] == 50000 + 10000 - 30000 + 800, tag + ': Cash is ৳1,24,850 and the bank ৳30,800 — every type moved money the right way (cash %s, bank %s)' % (f['cash'], f['bank']))
    # Rafiq: due 3000 − 2000 received = 1000, loan 5000 − 1000 = 4000 → owes 5000; I owed 600; set-off 600 → owes 4400, I owe 0
    ok(f['rafiq'] == [4400, 0], tag + ': QC Rafiq owes ৳4,400 and is owed nothing after the set-off (%s)' % f['rafiq'])
    # Store: payable 4000 − 1500 paid + 2000 bought on credit = 4500
    ok(f['store'] == [0, 4500], tag + ': I owe QC Store ৳4,500 (%s)' % f['store'])
    ok(f['lender'] == [0, 6000], tag + ': I owe QC Lender ৳6,000 of the loan (%s)' % f['lender'])
    ok(f['inv'] == 15000 and f['dep'] == 0 and f['fdr'] == 30000 and f['finite'], tag + ': investment ৳15,000, deposit withdrawn, FDR ৳30,000 (inv %s, dep %s, fdr %s)' % (f['inv'], f['dep'], f['fdr']))
    shot('qc-dashboard'); crawl('full book')

    # ---- 3. every entry: open Edit, save unchanged — nothing may move
    snap = lambda: J("const B = S.S.B, d = D(), b = L.balances(B, d); return JSON.stringify([d.acc, b, Object.keys(d.ppl).sort().map(k => [L.owed(d.ppl[k]).recv, L.owed(d.ppl[k]).pay])])")
    ids = J("return Object.values(S.S.B.tx).filter(t => !t.d && L.isLive(t) && !t.kind).sort((x, y) => (x.at || 0) - (y.at || 0)).map(t => [t.id, t.type])")
    before = snap(); bad = []
    for tid, ty in ids:
        J("U.acts.editEntry({ dataset: { id: '%s' } })" % tid); pg.wait_for_timeout(140)
        if not pg.locator(L + '[data-go]').count(): bad.append(ty + ': no form'); close_layers(); continue
        if pg.locator(L + '[data-k=reason]').count() and pg.is_visible(L + '[data-k=reason]'): pg.fill(L + '[data-k=reason]', 'QC — saved unchanged')
        pg.click(L + '[data-go]'); pg.wait_for_timeout(200)
        if pg.locator('#layers .layer').count(): bad.append(ty + ': ' + (pg.inner_text(L + '.ferr') if pg.locator(L + '.ferr').count() else 'form stayed open')[:120]); close_layers()
        elif snap() != before: bad.append(ty + ': FIGURES MOVED'); before = snap()
    ok(not bad, '%s: all %d entries open in Edit and save unchanged without moving any figure%s' % (tag, len(ids), '' if not bad else ' — ' + ' | '.join(bad)))

    # ---- 4. reverse everything, newest first: back to zero
    r = J("""const all = Object.values(S.S.B.tx).filter(t => !t.d && L.isLive(t) && !t.kind).sort((x, y) => (y.at || 0) - (x.at || 0)); const out = [];
      for (let pass = 0; pass < 3; pass++) for (const t of all) { const now = S.S.B.tx[t.id]; if (!now || !L.isLive(now)) continue; const r = A.reverseEntry(t.id); if (r.error && pass === 2) out.push(t.type + ': ' + r.error); }
      const d = D(), b = L.balances(S.S.B, d); return { refused: out, acc: Object.values(d.acc).filter(x => Math.abs(x) > 0.004), net: b.netWorth, rec: b.rec, pay: b.pay, inv: b.inv, dep: b.dep, fdr: b.fdr };""")
    ok(r['refused'] == [], tag + ': every entry can be reversed' + ('' if not r['refused'] else ' — ' + ' | '.join(r['refused'])))
    ok(r['acc'] == [] and all(abs(r[k]) < 0.005 for k in ('net', 'rec', 'pay', 'inv', 'dep', 'fdr')), tag + ': with everything reversed every balance is zero again (%s)' % json.dumps(r))
    crawl('everything reversed')
    new = [e for e in errs[mark:] if 'favicon' not in e]
    ok(not new, tag + ': no errors in the browser console' + ('' if not new else ' — ' + ' | '.join(new[:4])))
    b.close()

with sync_playwright() as p:
    run(p, 390, 844, True)
    run(p, 1366, 768, False)
    run(p, 360, 740, True, 'navygold')
    run(p, 320, 640, True, 'charlime')
print('\n%d checks, %d failed' % (n, fails)); sys.exit(1 if fails else 0)
