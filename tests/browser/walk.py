# Daily Hishab — a real Chrome goes through the app like a user (device-only mode: no Google needed).
# Run:  python3 tests/browser/walk.py   (needs: pip install playwright; a local server on docs/ at :8765)
import sys, os, json, re
CHROME = os.environ.get('DH_CHROME', '/usr/bin/google-chrome'); CHROME = CHROME if os.path.exists(CHROME) else None
from playwright.sync_api import sync_playwright
URL = os.environ.get('DH_URL', 'http://localhost:8765/')
SHOTS = os.environ.get('DH_SHOTS', '')
HERE = os.path.dirname(os.path.abspath(__file__))
import base64
PIC = '/tmp/dh-test-pic.png'; open(PIC, 'wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='))
fails = 0; n = 0; errs = []
def ok(c, m):
    global fails, n; n += 1
    if not c: fails += 1
    print(('ok   ' if c else 'FAIL ') + m)
def num(s): return float(re.sub(r'[^\d.\-−]', '', s).replace('−', '-') or 0)

def run(p, width, height, mobile):
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=1, has_touch=mobile, is_mobile=mobile, accept_downloads=True, service_workers='block')
    pg = ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    shot = lambda name: pg.screenshot(path=os.path.join(SHOTS, name + ('-m' if mobile else '-pc') + '.png')) if SHOTS else None
    tag = ('phone %d' % width) if mobile else ('PC %d' % width)
    def noscroll(what): ok(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), '%s: %s has no sideways scroll' % (tag, what))
    compact = width < 1024                     # below 1024px the app uses the bottom menu, also in a PC window
    def nav(page):
        if compact:
            if page in ('dashboard', 'shopping', 'entries'): pg.click('#tabs [data-nav=%s]' % page)
            else:
                name = {'accounts':'Accounts','income':'Income','expense':'Expense','payments':'Payments','people':'Debts & Credits','investments':'Investments','projects':'Projects','reports':'Reports','tax':'Income Tax','categories':'Categories','settings':'Settings'}[page]
                pg.click('#tabs [data-a=more]'); pg.locator('.menu .btn', has_text=re.compile(r'(^|\s)' + name + '$')).click()
        else: pg.click('#snav [data-nav=%s]' % page)
        pg.wait_for_timeout(120)
    # build 21: person, project, reference and notes are behind tick boxes — the box is ticked first when its field is not open
    TICK = {'person': 'onPerson', 'prj': 'onPrj', 'ref': 'onMore', 'note': 'onMore', 'fee': 'feeOn', 'feeCat': 'feeOn'}
    def opened(key):
        box = '.layer:last-child [data-k=%s]' % TICK.get(key, '-')
        if key in TICK and pg.locator(box).count() and pg.is_visible(box) and not pg.is_checked(box): pg.check(box); pg.wait_for_timeout(60)
    def pick(key, text):                       # the search-or-pick box: open with its arrow and tap the item
        opened(key); pg.click('.layer:last-child [data-pk=%s] .dd' % key); pg.click('.layer:last-child [data-pk=%s] .it:has-text("%s")' % (key, text))
    def fill(key, val): opened(key); pg.fill('.layer:last-child [data-k=%s]' % key, str(val))
    def on_credit(): pg.click('.layer:last-child [data-seg=ek] [data-v=credit]'); pg.wait_for_timeout(60)
    def save(): pg.click('.layer:last-child [data-go]'); pg.wait_for_timeout(150)
    # build 24: the + (phone: the round +; PC: "Add Entry" at the top) opens the ten choices; the Type box of the form opens them too,
    # and a choice with several types shows them as pills under it
    PLUS = '#tabs .plus' if compact else '#top .hadd'
    KIND = {'income':'income','expense':'expense','gift':'gift','transfer':'transfer','loan_given':'loan','loan_received':'loan','loan_repay_received':'loan','loan_repay_paid':'loan',
            'pay_bill':'bill','make_payment':'bill','receive_payment':'bill','advance_payment':'bill','add_payable':'bill','add_receivable':'bill','new_investment':'inv','profit_received':'inv','capital_withdrawal':'inv',
            'new_deposit':'dep','new_fdr':'dep','deposit_withdrawal':'dep','fdr_interest':'dep','adjustment':'adj','opening_balance':'adj'}
    def open_add(kind): pg.click(PLUS); pg.click('.addm [data-g=%s]' % kind.lower()); pg.wait_for_timeout(100)
    def typ(v):
        pg.click('.layer:last-child [data-fa=pickKind]'); pg.click('.addm [data-g=%s]' % KIND[v]); pg.wait_for_timeout(60)
        pill = pg.locator('.layer:last-child [data-seg=type] [data-v=%s]' % v)
        if pill.count() and pill.is_visible(): pill.click()
        pg.wait_for_timeout(80)
    typ_now = lambda: pg.get_attribute('.layer:last-child [data-fa=pickKind]', 'data-type')
    def reveal():                              # the Dashboard hides balances until "Tap for balance"
        if pg.locator('#main .bal[data-on="0"]').count(): pg.click('#main .bal')
    def kpi(label): reveal(); return num(pg.inner_text('.k:has(.l:text-is("%s")) .v' % label))
    def choose(text):                          # the search-or-add list that opens from the bottom
        pg.click('.layer.bs:last-child .cl .it:has-text("%s")' % text); pg.wait_for_timeout(60)

    pg.goto(URL); pg.wait_for_selector('#gName')
    ok(pg.is_visible('text=Set up your book'), tag + ': a new device shows the set-up screen'); shot('01-setup')
    pg.fill('#gName', 'Rahim'); pg.fill('#gPin', '1234'); pg.fill('#gPin2', '1234'); pg.click('[data-g=create]')
    ok('5 digits' in pg.inner_text('.gerr'), tag + ': a 4-digit PIN is refused')
    pg.fill('#gPin', '12345'); pg.fill('#gPin2', '12345'); pg.click('[data-g=create]'); pg.wait_for_selector('#app:not([hidden])')
    ok(pg.text_content('#title') == 'Dashboard', tag + ': after set-up the Dashboard opens'); noscroll('Dashboard')
    # the header. Phone: a coloured bar. On the Dashboard its left side is the profile picture with a greeting; on every other page the logo and "Daily Hishab"
    if compact:
        ok(pg.is_visible('#top .hme') and pg.inner_text('#hiN') == 'Rahim' and pg.inner_text('#hiAv') == 'R' and 'Good' in pg.inner_text('#hiT') and not pg.is_visible('.hbrand') and not pg.is_visible('#title'), tag + ': on the Dashboard the header shows the profile circle, a greeting and the name')
        ok(all(pg.is_visible(s) for s in ['#top [data-a=searchOpen]', '#top #sync']) and not pg.is_visible('#top .hadd') and not pg.is_visible('#top #hAv'), tag + ': then search and refresh — no + in the header (the round + of the bottom menu adds an entry)')
        xs = [pg.locator(s).bounding_box() for s in ['#top .hme', '#top [data-a=searchOpen]', '#top #sync']]
        ok(all(xs[i]['x'] + xs[i]['width'] <= xs[i + 1]['x'] + 0.5 for i in range(2)) and xs[2]['x'] + xs[2]['width'] <= width, tag + ': in that order, nothing overlapping or cut off')
        ok([b.strip() for b in pg.locator('#tabs button:not(.plus)').all_inner_texts()] == ['Home', 'Shopping', 'Entries', 'More'], tag + ': the bottom menu is Home · Shopping · + · Entries · More')
        pg.click('#top .hme'); ok(pg.text_content('#title') == 'Settings', tag + ': the profile circle opens Settings')
        ok(pg.is_visible('.hbrand img') and pg.inner_text('.hbrand').strip() == 'Settings' and pg.is_visible('#top #hAv') and pg.inner_text('#hAv') == 'R' and not pg.is_visible('#top .hme'), tag + ': on other pages the header shows the logo with the page’s name beside it (Settings) and the profile circle at the right')
        xs = [pg.locator(s).bounding_box() for s in ['.hbrand', '#top [data-a=searchOpen]', '#top #sync', '#top #hAv']]
        ok(all(xs[i]['x'] + xs[i]['width'] <= xs[i + 1]['x'] + 0.5 for i in range(3)) and xs[3]['x'] + xs[3]['width'] <= width, tag + ': in that order, nothing overlapping or cut off')
        pg.click('.hbrand'); ok(pg.text_content('#title') == 'Dashboard', tag + ': the logo goes Home')
    else:
        ok(pg.is_visible('#title') and pg.is_visible('#q') and 'Add Entry' in pg.inner_text('#top .hadd') and not pg.is_visible('.hbrand') and not pg.is_visible('#hAv'), tag + ': header shows the page title, the search box and "+ Add Entry" (old style)')

    # --- entries through the real form
    open_add('Income'); fill('amount', '50000'); pick('acc', 'Cash'); pick('cat', 'Salary'); fill('desc', 'December salary'); shot('02-form'); save()
    ok(kpi('Cash') == 50000, tag + ': income of 50,000 → Cash shows ৳50,000')
    open_add('Expense'); fill('amount', '১২০০'); pick('acc', 'Cash'); pick('cat', 'Food'); pick('sub', 'Lunch'); fill('desc', 'Lunch')
    pg.check('.layer:last-child [data-k=feeOn]'); fill('fee', '20'); save()
    ok(kpi('Cash') == 48780, tag + ': expense typed in Bengali digits (১২০০) with a ৳20 fee → Cash ৳48,780')
    open_add('Transfer'); pick('from', 'Cash'); pick('to', 'bKash'); fill('amount', '5000'); save()
    ok(kpi('Cash') == 43780 and kpi('Bank & Mobile') == 5000, tag + ': transfer Cash → bKash')
    # bought on credit, adding the shop from inside the form
    open_add('Expense'); on_credit(); fill('amount', '3000'); fill('paid', '1000'); pick('acc', 'Cash'); pick('cat', 'Shopping')
    pg.click('.layer:last-child [data-pk=person] .dd'); pg.click('.layer:last-child [data-pk=person] .it.add'); pg.fill('.layer:last-child [data-k=name]', 'Karim Store'); save()
    ok(pg.input_value('.layer:last-child [data-pk=person] input') == 'Karim Store', tag + ': a person added from inside the form is selected')
    ok('2,000' in pg.inner_text('.layer:last-child [data-f=paid] .hint'), tag + ': the form shows what is still owed (৳2,000)')
    fill('desc', 'Shirt'); save()
    ok(kpi('Cash') == 42780 and kpi('Payable (দেনা)') == 2000, tag + ': credit purchase: only the paid ৳1,000 left Cash, ৳2,000 is payable')
    # $ income into the Payoneer wallet: the form switches to USD by itself
    open_add('Income'); pick('acc', 'Payoneer'); pg.wait_for_timeout(80)
    ok(pg.is_visible('.layer:last-child [data-f=rate]') and pg.input_value('.layer:last-child [data-k=rate]') == '120', tag + ': choosing a $ wallet switches the form to USD with the standard rate')
    fill('amount', '500'); fill('rate', '122'); pick('cat', 'Freelance'); fill('desc', 'Upwork'); save()
    reveal(); ok(pg.inner_text('.k:has(.l:text-is("USD wallets")) .v') == '$500', tag + ': $500 in the wallet')
    # required fields
    open_add('Expense'); save(); ok(pg.is_visible('.layer:last-child .ferr:not([hidden])'), tag + ': an empty form is not saved and says what is missing')
    pg.click('.layer:last-child .xbtn'); pg.wait_for_timeout(120)
    ok(pg.locator('#layers .layer').count() == 0, tag + ': ✕ closes the form')

    # --- the Dashboard keeps balances hidden until asked for; the account on its card can be changed
    nav('entries'); nav('dashboard')
    ok(pg.get_attribute('#main .bal', 'data-on') == '0' and pg.inner_text('.hero .v') == 'Tap for balance' and '৳' not in pg.inner_text('.hero .v2') and pg.locator('.k:has(.l:text-is("Cash"))').count() == 0 and pg.locator('.k:has(.l:text-is("Payable (দেনা)"))').count() == 0 and pg.is_visible('.balc [data-a=balToggle]') and pg.evaluate("(c => { const m = c.match(/\\d+/g).map(Number); return m.length === 3 && Math.min(...m) > 215 && Math.min(...m) < 255; })(getComputedStyle(document.querySelector('.balc')).backgroundColor)"), tag + ': back on the Dashboard, Available Balance and Net Worth are hidden again and the Balances boxes are not there at all — only the Balances card (a light colour, not white, not deep) with Show')
    pg.click('#main .bal'); ok(num(pg.inner_text('.hero .v')) == 42780 + 5000 and num(pg.inner_text('.hero .v2')) > 0 and num(pg.inner_text('.k:has(.l:text-is("Cash")) .v')) == 42780, tag + ': "Tap for balance" shows them (Available Balance ৳47,780)')
    pg.click('#main .bal'); ok(pg.inner_text('.hero .v') == 'Tap for balance' and pg.locator('.k:has(.l:text-is("Cash"))').count() == 0, tag + ': a second tap hides them')
    pg.click('.balc [data-a=balToggle]'); ok(pg.is_visible('.balc .k:has(.l:text-is("Cash"))') and pg.get_attribute('#main .bal', 'data-on') == '1', tag + ': "Show" on the Balances card brings the boxes back, inside the card (and shows the balance)'); pg.click('.balc [data-a=balToggle]')
    if compact: ok(pg.evaluate("getComputedStyle(document.querySelector('.hero'), '::before').bottom") == '50px', tag + ': the coloured top ends inside the account card, just under "Tap for balance"')
    pg.click('[data-a=dashAcc]'); pg.wait_for_timeout(80); ok('৳' not in pg.inner_text('.layer.bs:last-child .cl'), tag + ': the account list does not show balances while they are hidden'); choose('bKash'); pg.click('#main .bal')
    ok('bKash' in pg.inner_text('.acsel') and num(pg.inner_text('.hero .v')) == 5000, tag + ': the card can show one account: bKash ৳5,000')
    pg.reload(); pg.wait_for_selector('#app:not([hidden])'); ok('bKash' in pg.inner_text('.acsel') and pg.inner_text('.hero .v') == 'Tap for balance', tag + ': the chosen account is remembered; after reopening the balance is hidden')
    pg.click('[data-a=dashAcc]'); choose('All accounts'); ok('All accounts' in pg.inner_text('.acsel'), tag + ': and back to all accounts')
    # the shortcuts: two tabs over one card — Quick Pages at the left, Quick Entry at the far right
    box = lambda sel: pg.locator(sel).bounding_box(); css = lambda sel, prop: pg.evaluate("([s, p]) => getComputedStyle(document.querySelector(s))[p]", [sel, prop])
    tiles = lambda: [t.strip().replace('\n', ' ').replace('\xa0', ' ') for t in pg.locator('.qs .q').all_inner_texts()]
    rows = lambda: len(set(round(b.bounding_box()['y']) for b in pg.locator('.qs .q').all()))
    ok([t.strip() for t in pg.locator('.qtab').all_inner_texts()] == ['Quick Pages', 'Quick Entry'] and pg.get_attribute('#qt-pages', 'aria-selected') == 'true', tag + ': the shortcuts have two tabs — Quick Pages (open at first) and Quick Entry')
    card, tl, tr = box('.qs .qa'), box('#qt-pages'), box('#qt-entry')
    ok(abs(tl['x'] - card['x']) < 1 and abs(tr['x'] + tr['width'] - card['x'] - card['width']) < 1, tag + ': Quick Pages is at the left edge of the card, Quick Entry at the far right')
    ok(abs(tl['y'] + tl['height'] - card['y']) < 1 and css('#qt-pages', 'backgroundColor') == css('.qs .qa', 'backgroundColor') and css('.qs .qa', 'borderTopLeftRadius') == '0px' and css('.qs .qa', 'borderTopRightRadius') != '0px',
       tag + ': the open tab has the card’s background and runs into it (no gap, square corner under it)')
    ok(css('#qt-entry', 'backgroundColor') == 'rgba(0, 0, 0, 0)', tag + ': the other tab has no background')
    ok(tiles() == ['Accounts', 'Income', 'Expense', 'Payments', 'Debts & Credits', 'Investments', 'Reports', 'All pages'] and rows() == (2 if width < 1024 else 1), tag + ': Quick Pages shows eight tiles' + (' in two rows' if width < 1024 else ' in one row'))
    pg.click('.qs .qm'); pg.wait_for_timeout(300)
    ok(tiles()[:7] == ['Accounts', 'Income', 'Expense', 'Payments', 'Debts & Credits', 'Investments', 'Reports'] and tiles()[7:] == ['Entries', 'Shopping', 'Projects', 'Income Tax', 'Categories', 'Settings'] and pg.locator('.qs .qm').count() == 0 and pg.locator('#layers .layer').count() == 0 and rows() == (4 if width < 1024 else 2),
       tag + ': "All pages" gives its place to the other pages, in new rows (no list opens over the page, and no "Show less" tile)'); noscroll('Dashboard, all pages'); shot('05b-quick-pages-all')
    pg.click('.qs .q:has-text("Categories")'); ok(pg.text_content('#title') == 'Categories', tag + ': a tile of the new rows opens its page'); nav('dashboard')
    ok(len(tiles()) == 8, tag + ': back on the Dashboard the extra rows are closed again')
    pg.click('.qs .qm'); pg.wait_for_timeout(60); ok(len(tiles()) == 13, tag + ': opened again'); pg.click('#qt-pages'); pg.wait_for_timeout(60); ok(len(tiles()) == 8 and tiles()[7] == 'All pages', tag + ': tapping the open tab closes the extra rows')
    pg.click('.qs .q:has-text("Payments")'); ok(pg.text_content('#title') == 'Payments', tag + ': tile "Payments" opens the Payments page'); nav('dashboard')
    pg.click('#qt-entry'); pg.wait_for_timeout(80); card, tr = box('.qs .qa'), box('#qt-entry')
    ok(pg.get_attribute('#qt-entry', 'aria-selected') == 'true' and abs(tr['y'] + tr['height'] - card['y']) < 1 and css('#qt-entry', 'backgroundColor') == css('.qs .qa', 'backgroundColor') and css('.qs .qa', 'borderTopRightRadius') == '0px' and css('.qs .qa', 'borderTopLeftRadius') != '0px' and css('#qt-pages', 'backgroundColor') == 'rgba(0, 0, 0, 0)',
       tag + ': Quick Entry opens: now that tab runs into the card')
    # build 25 · Quick Entry is sorted as the + button (Add Entry) is, and nothing of it is missing: every kind of Gift & Donation,
    # a set-off (no cash) and the Shopping List are tiles too
    ok(tiles() == ['Income', 'Expense', 'Buy on Credit', 'Sadaqah', 'Gift', 'Donation / Dan', 'Zakat', 'All entries'] and rows() == (2 if width < 1024 else 1), tag + ': Quick Entry shows eight tiles, in the order of Add Entry: Income, Expense (and on credit), then Gift & Donation by kind'); shot('05c-quick-entry')
    pg.click('.qs .qm'); pg.wait_for_timeout(300); n_all = pg.locator('.qs .q').count()
    ok(n_all == 30 and pg.locator('.qs .qm').count() == 0 and pg.locator('#layers .layer').count() == 0, tag + ': "All entries" gives its place to the rest: every way to record something, 30 tiles, no "Show less" tile'); noscroll('Dashboard, all entries'); shot('05d-quick-entry-all')
    ok(tiles()[:7] == ['Income', 'Expense', 'Buy on Credit', 'Sadaqah', 'Gift', 'Donation / Dan', 'Zakat'] and tiles()[7:] == ['Other Gift', 'Transfer', 'Loan Given', 'Loan Received', 'Loan Repaid to Me', 'Repay a Loan', 'Pay Bill', 'Make Payment', 'Receive Payment', 'Advance Payment', 'Add Payable', 'Add Receivable', 'Set-off (No Cash)',
                           'New Investment', 'Profit Received', 'Capital Withdrawal', 'New Deposit', 'New FDR', 'Withdraw Deposit / FDR', 'FDR Interest', 'Adjustment', 'Opening Balance', 'Shopping List'],
       tag + ': the new rows go on in the same order: Transfer, Loans & Repayment, Bill & Payments (with Set-off), Investment & Returns, Deposits & FDR, Adjustment, Shopping List')
    want = ['income', 'expense', 'expense', 'gift:sadaqah', 'gift:gift', 'gift:donation', 'gift:zakat', 'gift:other', 'transfer', 'loan_given', 'loan_received', 'loan_repay_received', 'loan_repay_paid', 'pay_bill', 'make_payment', 'receive_payment', 'advance_payment', 'add_payable', 'add_receivable', 'SETOFF',
            'new_investment', 'profit_received', 'capital_withdrawal', 'new_deposit', 'new_fdr', 'deposit_withdrawal', 'fdr_interest', 'adjustment', 'opening_balance', 'SHOP']
    got = []; on = lambda seg, v: 'on' in (pg.get_attribute('.layer:last-child [data-seg=%s] [data-v=%s]' % (seg, v), 'class') or '')
    for i in range(n_all):
        pg.locator('.qs .q').nth(i).click(); pg.wait_for_timeout(50)
        if want[i] == 'SETOFF':                  # nobody owes both ways yet: it says so, and opens nothing
            got.append('SETOFF' if 'Nothing to set off' in pg.inner_text('#toast') and pg.locator('#layers .layer').count() == 0 else '?'); continue
        if want[i] == 'SHOP':                    # the Shopping page (the last tile)
            got.append('SHOP' if pg.text_content('#title') == 'Shopping List' and pg.locator('#layers .layer').count() == 0 else '?'); nav('dashboard'); continue
        ty = typ_now() if pg.locator('.layer:last-child [data-fa=pickKind]').count() else '?'
        if ty == 'gift': ty = 'gift:' + ''.join(k for k in ['sadaqah', 'gift', 'donation', 'zakat', 'other'] if on('gk', k))       # the kind that is chosen in the form
        if i == 1: ty = ty if on('ek', 'paid') else 'not paid now'
        if i == 2: ty = ty if on('ek', 'credit') else 'not on credit'
        got.append(ty); pg.click('.layer:last-child .xbtn')
    ok(got == want, tag + ': every Quick Entry tile opens what it says (Expense = paid now, Buy on Credit = on credit; each gift tile opens Gift & Donation on its kind; Set-off says nobody owes both ways; Shopping List opens Shopping)' + ('' if got == want else ' — got %s' % got))
    # the order is the + button's, and every type it offers has a tile (so Quick Entry cannot fall behind the entry form again)
    plus_types = pg.evaluate("import('./js/form.js').then(m => m.KINDS.flatMap(g => g.types.length ? g.types.map(t => t[0]) : ['shop']))")
    keys = pg.evaluate("import('./js/pages.js').then(m => m.QENTRY.map(x => x[0]))"); kinds = pg.evaluate("import('./js/ledger.js').then(m => m.GIFT_KINDS.map(k => 'gift:' + k[0]))")
    flat = [];
    for k in keys:
        k2 = 'gift' if k.startswith('gift:') else k
        if k in ('credit', 'setoff') or (flat and flat[-1] == k2): continue
        flat.append(k2)
    ok(len(plus_types) == 24 and flat == plus_types, tag + ': the tiles follow the + button exactly: its 23 entry types in its order, then the Shopping List')
    ok([k for k in keys if k.startswith('gift:')] == kinds and keys.index('credit') == keys.index('expense') + 1 and keys.index('setoff') == keys.index('add_receivable') + 1,
       tag + ': Gift & Donation has a tile for each kind, in the order of the form; Buy on Credit follows Expense; Set-off closes the dues')
    pg.reload(); pg.wait_for_selector('#app:not([hidden])'); ok(pg.get_attribute('#qt-entry', 'aria-selected') == 'true' and len(tiles()) == 8, tag + ': the open tab is remembered after reopening')
    pg.click('#qt-pages'); ok(pg.get_attribute('#qt-pages', 'aria-selected') == 'true' and tiles()[0] == 'Accounts', tag + ': and back to Quick Pages')
    # --- build 24 · the + button: ten choices, in a decorated sheet; the Type box of the form opens the same sheet
    TEN = ['Income', 'Expense', 'Gift & Donation', 'Transfer', 'Loans & Repayment', 'Bill & Payments', 'Investment & Returns', 'Deposits & FDR', 'Adjustment', 'Shopping List']
    names = lambda: [t.strip() for t in pg.locator('.layer.addm [data-g] b').all_inner_texts()]
    pg.click(PLUS); pg.wait_for_selector('.layer.addm [data-g]'); pg.wait_for_timeout(400)
    ok(names() == TEN and pg.inner_text('.layer.addm h2') == 'Add Entry', tag + ': + opens “Add Entry” with the ten choices, in order: ' + ' · '.join(TEN))
    ok('negative balance' in pg.inner_text('.layer.addm [data-g=adj]').lower() and all(len(pg.inner_text('.layer.addm [data-g=%s] small' % g).strip()) > 3 for g in ['income', 'loan', 'shop']), tag + ': each choice has its icon, its name and a line about it (Adjustment: a negative balance is accepted)')
    fits = pg.evaluate("(() => { const b = document.querySelector('.layer.addm .sh-b'), s = document.querySelector('.layer.addm .sheet').getBoundingClientRect(); return b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1 && s.top >= 0 && s.bottom <= innerHeight + 1 && [...document.querySelectorAll('.layer.addm [data-g]')].every(x => { const r = x.getBoundingClientRect(); return r.width >= 120 && r.height >= 44 && r.left >= s.left && r.right <= s.right + 1; }); })()")
    ok(fits, tag + ': all ten are seen at once — nothing to scroll, nothing cut off, each one big enough for a thumb'); shot('05e-plus-choices')
    pg.click('.layer.addm .xbtn'); ok(pg.locator('#layers .layer').count() == 0, tag + ': ✕ closes it; nothing is opened')
    first = {'income': 'income', 'expense': 'expense', 'gift': 'gift', 'transfer': 'transfer', 'loan': 'loan_given', 'bill': 'pay_bill', 'inv': 'new_investment', 'dep': 'new_deposit', 'adj': 'adjustment'}
    pills = {'loan': ['loan_given', 'loan_received', 'loan_repay_received', 'loan_repay_paid'], 'bill': ['pay_bill', 'make_payment', 'receive_payment', 'advance_payment', 'add_payable', 'add_receivable'],
             'inv': ['new_investment', 'profit_received', 'capital_withdrawal'], 'dep': ['new_deposit', 'new_fdr', 'deposit_withdrawal', 'fdr_interest'], 'adj': ['adjustment', 'opening_balance']}
    got, gp = {}, {}
    for g in first:
        pg.click(PLUS); pg.click('.addm [data-g=%s]' % g); pg.wait_for_timeout(80); got[g] = typ_now()
        seg = pg.locator('.layer:last-child [data-seg=type]'); gp[g] = [b.get_attribute('data-v') for b in seg.locator('button').all()] if seg.is_visible() else []
        if g == 'bill': noscroll('the form with six type pills'); shot('05f-form-bill')
        pg.click('.layer:last-child .xbtn')
    ok(got == first, tag + ': each choice opens the entry form on its own type (Loans → Loan Given, Bill & Payments → Pay Bill, Deposits → New Deposit …)')
    ok(all(gp[g] == pills.get(g, []) for g in first), tag + ': a choice with several types shows them as pills under the Type box (4 loans, 6 payments, 3 investment, 4 deposit, 2 adjustment); Income, Expense, Gift, Transfer have none')
    ok(set(sum(pills.values(), [])) | {'income', 'expense', 'gift', 'transfer'} == set(KIND), tag + ': every one of the 23 entry types is reached from the ten choices')
    pg.click(PLUS); pg.click('.addm [data-g=shop]'); pg.wait_for_timeout(200)
    ok(pg.text_content('#title') == 'Shopping List' and pg.locator('#layers .layer').count() == 0 and pg.evaluate("document.activeElement && document.activeElement.id") == 'shopNew', tag + ': “Shopping List” opens the Shopping page, ready to type an item')
    nav('dashboard')
    # the Type box of the form: no native list any more — a button with the choice, and the same sheet
    open_add('Expense'); L0 = '.layer:last-child '
    ok(pg.locator(L0 + 'select[data-k=type]').count() == 0 and pg.inner_text(L0 + '[data-fa=pickKind]').strip() == 'Expense' and not pg.locator(L0 + '[data-seg=type]').is_visible(), tag + ': in the form, Type is a button showing the choice (Expense) — the plain list of the phone is gone')
    pg.click(L0 + '[data-fa=pickKind]'); pg.wait_for_selector('.layer.addm [data-g]')
    ok(names() == TEN and pg.get_attribute('.layer.addm [data-g=expense]', 'aria-current') == 'true' and pg.locator('.layer.addm [aria-current]').count() == 1, tag + ': tapping it opens the same ten choices, the present one marked'); shot('05g-type-choices')
    pg.click('.addm [data-g=loan]'); pg.wait_for_timeout(80)
    ok(typ_now() == 'loan_given' and pg.inner_text(L0 + '[data-fa=pickKind]').strip() == 'Loans & Repayment' and pg.is_visible(L0 + '[data-f=name]') and 'on' in pg.get_attribute(L0 + '[data-seg=type] [data-v=loan_given]', 'class'), tag + ': choosing Loans & Repayment turns the form into a Loan Given (its boxes appear)')
    pg.click(L0 + '[data-seg=type] [data-v=loan_repay_paid]'); pg.wait_for_timeout(80)
    ok(typ_now() == 'loan_repay_paid' and pg.is_visible(L0 + '[data-f=link]') and not pg.is_visible(L0 + '[data-f=name]'), tag + ': a pill changes the type inside the choice (Repayment Paid asks for the loan)')
    pg.click(L0 + '[data-fa=pickKind]'); pg.click('.addm [data-g=loan]'); pg.wait_for_timeout(80); ok(typ_now() == 'loan_repay_paid', tag + ': choosing the same choice again changes nothing')
    pg.click(L0 + '[data-fa=pickKind]'); pg.click('.addm [data-g=shop]'); pg.wait_for_timeout(200)
    ok(pg.text_content('#title') == 'Shopping List' and pg.locator('#layers .layer').count() == 0, tag + ': from a new entry, Shopping List closes the form and opens the Shopping page'); nav('dashboard')
    if compact:
        ok(not pg.is_visible('#top .hadd'), tag + ': on a phone the round + is the only Add button')
        pg.click('#tabs [data-a=more]'); ok(pg.locator('.menu .btn').count() == 11, tag + ': "More" in the bottom menu still lists the pages'); pg.click('.layer:last-child .xbtn')

    # --- profile picture and colour
    nav('settings')
    with pg.expect_file_chooser() as fc: pg.click('.avw')
    fc.value.set_files(PIC); pg.wait_for_selector('#main .av.xl img'); who = '#hAv' if compact else '#meAv'
    ok(pg.get_attribute(who + ' img', 'src').startswith('data:image/jpeg;base64,') and pg.is_visible('[data-a=delPhoto]'), tag + ': a profile picture is set (made small, kept as a JPEG) and shown in the ' + ('header' if compact else 'sidebar'))
    nav('dashboard'); ok(pg.locator(('#hiAv' if compact else '.hello .av') + ' img').count() == 1, tag + ': and on the Dashboard')
    pg.reload(); pg.wait_for_selector('#app:not([hidden])'); ok(pg.locator(('#hiAv' if compact else '#meAv') + ' img').count() == 1, tag + ': it is still there after reopening')
    nav('settings'); pg.click('[data-a=delPhoto]'); pg.click('.dlg [data-x="1"]'); pg.wait_for_timeout(120)
    ok(pg.locator('#main .av.xl img').count() == 0 and pg.inner_text('#main .av.xl') == 'R' and pg.inner_text(who) == 'R', tag + ': removing it brings the initial back')
    ok(pg.locator('[data-a=theme]').count() == 0 and 'Green' in pg.inner_text('[data-a=themeOpen]'), tag + ': Appearance is closed at first and shows the colour in use'); pg.click('[data-a=themeOpen]')
    pg.click('[data-a=theme][data-t=blue]'); ok(pg.evaluate("document.documentElement.dataset.theme + '|' + localStorage.getItem('dh_theme') + '|' + getComputedStyle(document.documentElement).getPropertyValue('--pr').trim()") == 'blue|blue|#1D5FD1', tag + ': the colour can be changed (Sky blue)')
    css = lambda v: pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('%s').trim()" % v)
    ok(pg.locator('[data-a=theme]').count() >= 15 and all(g in pg.inner_text('#main') for g in ['One colour', 'Gradient', 'Colour set']), tag + ': Appearance offers single colours, gradients and colour sets')
    pg.click('[data-a=theme][data-t=dusk]'); ok(css('--gh').count('#') == 3 and 'gradient' in pg.evaluate("getComputedStyle(document.querySelector('%s')).backgroundImage" % ('#top' if compact else '.sw .on i')), tag + ': a gradient theme (Dusk) runs three colours across the top')
    pg.click('[data-a=theme][data-t=navygold]'); ok(css('--pr') == '#1E4FC2' and css('--fab') == '#F5B301' and css('--brand') == '#0B2545', tag + ': a colour set (Navy, Blue & Gold) uses three colours: the top, the buttons and the round +')
    pg.reload(); pg.wait_for_selector('#app:not([hidden])'); ok(css('--fab') == '#F5B301' and pg.get_attribute('meta[name=theme-color]', 'content') == '#0B2545', tag + ': the theme is still there after reopening'); nav('settings'); pg.click('[data-a=themeOpen]')
    pg.click('[data-a=theme][data-t=green]'); ok(pg.evaluate("(document.documentElement.dataset.theme || '') + '|' + localStorage.getItem('dh_theme')") == '|null' and css('--pr') == '#059669', tag + ': and back to green')

    # --- category boxes: search, and add what was typed
    open_add('Expense'); pg.fill('.layer:last-child [data-pk=cat] input', 'Pet care'); pg.click('.layer:last-child [data-pk=cat] .it.add'); pg.wait_for_timeout(120)
    ok(pg.input_value('.layer:last-child [data-pk=cat] input') == 'Pet care' and pg.locator('#layers .layer').count() == 1, tag + ': a Category typed into the entry form is added and chosen at once')
    pg.fill('.layer:last-child [data-pk=sub] input', 'Vet'); pg.click('.layer:last-child [data-pk=sub] .it.add'); pg.wait_for_timeout(120)
    ok(pg.input_value('.layer:last-child [data-pk=sub] input') == 'Vet', tag + ': so is a Sub-Category')
    pg.check('.layer:last-child [data-k=feeOn]'); pg.fill('.layer:last-child [data-pk=feeCat] input', 'mfs'); pg.wait_for_timeout(60)
    ok(pg.locator('.layer:last-child [data-pk=feeCat] .it:not(.add)').count() == 1 and 'MFS Charges' in pg.inner_text('.layer:last-child [data-pk=feeCat] .ls') and pg.is_visible('.layer:last-child [data-pk=feeCat] .it.add'), tag + ': the Fee category box is searched as you type and offers "+ Add Category"')
    pg.click('.layer:last-child .xbtn'); pg.wait_for_timeout(80)
    nav('categories'); pg.fill('[data-i=catQ]', 'vet'); pg.wait_for_timeout(80); txt = pg.inner_text('#main')
    ok(pg.locator('#main .card').count() == 1 and 'Pet care' in txt and 'Vet' in txt and 'Food' not in txt, tag + ': Categories: searching "vet" finds the sub-category and shows its category')
    pg.fill('[data-i=catQ]', 'Festival'); pg.wait_for_timeout(80); pg.click('[data-a=addCatQ]'); pg.wait_for_timeout(120)
    ok(pg.input_value('[data-i=catQ]') == '' and 'Festival' in pg.inner_text('#main'), tag + ': a name that is not found can be added from the search box')

    # --- credit card with a limit and a statement day; a purchase; the bill; paying it
    nav('accounts'); pg.click('[data-a=addAcc][data-type=cc]'); fill('name', 'City Visa'); fill('limit', '100000'); fill('sday', '1'); fill('dday', '15'); save()
    open_add('Expense'); fill('amount', '8000'); pick('acc', 'City Visa'); pick('cat', 'Shopping'); fill('desc', 'Shoes')
    pg.fill('.layer:last-child [data-k=date]', '2026-11-20'); save()
    nav('accounts'); pg.click('[data-a=card]'); pg.wait_for_timeout(150); shot('03-card')
    txt = pg.inner_text('.layer:last-child .sh-b')
    ok('Payable this month' in txt and 'Payable next month' in txt, tag + ': the card shows "Payable this month" and "Payable next month"')
    ok('৳8,000' in txt and '৳92,000' in txt, tag + ': outstanding ৳8,000, available ৳92,000 of the ৳1,00,000 limit')
    pg.click('.layer:last-child [data-a=payCard]'); pg.click('.menu .btn:has-text("This month\'s bill")'); pg.wait_for_timeout(120)
    ok(pg.input_value('.layer:last-child [data-k=amount]') == '8000', tag + ': "Pay card bill" fills this month\'s bill (8,000)')
    pick('from', 'Cash'); save(); pg.wait_for_timeout(150)
    txt = pg.inner_text('.layer:last-child .sh-b')
    ok('fully paid' in txt, tag + ': after paying, the card says this month\'s bill is fully paid'); pg.click('.layer:last-child .xbtn')

    # --- Expense page: the two tick boxes
    nav('expense'); pg.click('.chip[data-p=all]'); noscroll('Expense'); shot('04-expense')
    total = kpi('Total expense'); ok(total == 1200 + 20 + 3000 + 8000, tag + ': Expense shows everything by default (12,220)')
    ok(pg.locator('#main input[type=checkbox]').count() == 1 and pg.is_checked('[data-c=expOnCredit]') and 'বাকি and credit card' in pg.inner_text('#main .chk'), tag + ': ONE tick box, "Show bought on credit (বাকি and credit card)", ticked by default')
    ok(kpi('On credit (বাকি)') == 2000 and kpi('By credit card') == 8000, tag + ': it shows ৳2,000 on credit and ৳8,000 by card')
    pg.uncheck('[data-c=expOnCredit]'); ok(kpi('Paid expense') == 1200 + 20 + 1000, tag + ': untick it → only what was paid: 2,220 (the unpaid ৳2,000 and the ৳8,000 card purchase are both left out)'); shot('05-expense-paid')
    ok(pg.locator('#main .row:has-text("Shoes")').count() == 0 and '৳1,000' in pg.inner_text('#main .row:has-text("Shirt")'), tag + ': the card purchase is not listed; the part-paid shirt shows its paid ৳1,000')
    pg.reload(); pg.wait_for_selector('#app:not([hidden])'); nav('expense')
    ok(not pg.is_checked('[data-c=expOnCredit]'), tag + ': the choice is remembered'); pg.check('[data-c=expOnCredit]'); ok(kpi('Total expense') >= 1200 + 20 + 3000, tag + ': tick it again → everything is back')

    # --- Shopping list → checkout
    nav('shopping'); pg.fill('#shopNew', 'Rice'); pg.keyboard.press('Enter'); pg.fill('#shopNew', 'Oil'); pg.click('[data-a=shopAdd]'); pg.wait_for_timeout(100)
    ok(pg.locator('.si').count() == 2, tag + ': two items added (Enter and the + Add button)')
    for i, price in enumerate(['1500', '850.50']):
        pg.locator('.si').nth(i).locator('[data-c=shopChk]').check(); pg.locator('.si').nth(i).locator('[data-c=shopPrice]').fill(price); pg.locator('.si').nth(i).locator('[data-c=shopPrice]').blur()
        pg.locator('.si').nth(i).locator('[data-a=shopCat]').click(); choose('Food')
    pg.wait_for_timeout(100); ok('2 items · ৳2,350.5' in pg.inner_text('.cobar'), tag + ': the checkout bar shows 2 items · ৳2,350.5')
    # a note on an item; its sub-category from the search-or-add list
    pg.locator('.si').nth(0).locator('.nt').fill('Miniket, 5 kg bag'); pg.locator('.si').nth(0).locator('.nt').blur(); pg.wait_for_timeout(60)
    pg.locator('.si').nth(0).locator('[data-a=shopSub]').click(); pg.fill('.layer.bs:last-child .cs input', 'bre'); pg.wait_for_timeout(60)
    ok(pg.locator('.layer.bs:last-child .cl .it:not(.add)').count() == 1 and 'Breakfast' in pg.inner_text('.layer.bs:last-child .cl'), tag + ': the sub-category list is searched as you type ("bre" → Breakfast)')
    pg.fill('.layer.bs:last-child .cs input', 'Chal'); pg.click('.layer.bs:last-child .cl .it.add'); pg.wait_for_timeout(120)
    ok(pg.locator('.si').nth(0).locator('[data-a=shopSub]').inner_text().strip() == 'Chal' and pg.locator('.si').nth(0).locator('[data-a=shopCat]').inner_text().strip() == 'Food' and pg.locator('.si').nth(0).locator('.nt').input_value() == 'Miniket, 5 kg bag' and pg.locator('#layers .layer').count() == 0,
       tag + ': a new sub-category typed there is added under Food and chosen; the note stays on the item'); noscroll('Shopping'); shot('06-shopping')
    # typing a price and tapping straight into the next box must not lose the tap (the page is touched up, not rebuilt)
    pg.locator('.si').nth(0).locator('[data-c=shopPrice]').fill('1600'); pg.locator('.si').nth(1).locator('[data-c=shopQty]').click(); pg.keyboard.type('2 L'); pg.wait_for_timeout(80)
    ok(pg.locator('.si').nth(1).locator('[data-c=shopQty]').input_value() == '2 L' and '৳2,450.5' in pg.inner_text('.cobar'), tag + ': typing a price then tapping the next box keeps the tap; the bar updates to ৳2,450.5')
    pg.locator('.si').nth(0).locator('[data-c=shopPrice]').fill('1500'); pg.locator('.si').nth(0).locator('[data-c=shopPrice]').blur(); pg.wait_for_timeout(60)
    bar = pg.locator('.cobar').bounding_box(); tabs = pg.locator('#tabs').bounding_box() if compact else {'y': height}
    ok(bar['y'] + bar['height'] <= tabs['y'] + 1, tag + ': the checkout bar is fully visible above the bottom menu')
    pg.click('[data-a=shopOut]'); pg.click('.layer:last-child [data-seg=type] [data-v=partial]'); fill('paid', '1000'); pick('acc', 'Cash'); pick('person', 'Karim Store'); pg.wait_for_timeout(100)
    ok('1,350.5' in pg.inner_text('.layer:last-child [data-f=sum]'), tag + ': the summary shows ৳1,350.5 owed before saving')
    pg.check('.layer:last-child [data-k=feeOn]'); pg.click('.layer:last-child [data-seg=feeType] [data-v=pct]'); fill('fee', '2'); pg.wait_for_timeout(80)
    ok('(%)' in pg.inner_text('.layer:last-child [data-f=fee] label') and '৳20' in pg.inner_text('.layer:last-child [data-f=fee] .hint'), tag + ': checkout fee as Percent: 2% of the ৳1,000 paid now = ৳20'); shot('07-checkout')
    pg.uncheck('.layer:last-child [data-k=feeOn]'); save()
    ok(pg.locator('.si').count() == 0, tag + ': bought items leave the list')
    # after the checkout: the receipt of the purchase, ready to share
    pg.wait_for_selector('.layer.shdone .shpic'); pg.wait_for_timeout(300)
    im = pg.evaluate("() => { const i = document.querySelector('.layer:last-child .shpic'); return [i.complete, i.naturalWidth]; }")
    ok(pg.inner_text('.layer:last-child h2') == 'Purchase saved ✓' and im == [True, 1440] and pg.is_visible('.layer:last-child [data-a=shareSave]'), tag + ': after the checkout the receipt of the purchase is shown, with Share / Save picture'); shot('07b-checkout-receipt')
    sr = pg.evaluate("async () => { const Sh = await import('./js/share.js'), S = await import('./js/store.js'); const b = S.list('shopb').sort((x, y) => (x.at < y.at ? 1 : -1))[0], d = Sh.docShop(b.id); return [d.title, d.table.rows.length, d.top[0].big, d.top[0].text, d.bottom[0].rows.map(r => r.k + ' ' + r.v)]; }")
    ok(sr[0] == 'Bought from Karim Store' and sr[1] == 2 and sr[2] == '৳2,350.5' and 'Partly paid' in sr[3] and sr[4] == ['Total ৳2,350.5', 'Paid — Cash ৳1,000', 'Still owed to Karim Store ৳1,350.5'], tag + ': the receipt: the items, the total ৳2,350.5, ৳1,000 paid from Cash, ৳1,350.5 still owed to Karim Store')
    with pg.expect_download() as dl: pg.click('.layer:last-child [data-a=shareSave]')
    ok(dl.value.suggested_filename.startswith('Shopping Karim Store') and dl.value.suggested_filename.endswith('.png'), tag + ': “Save picture” saves the shopping receipt'); pg.click('.layer:last-child .xbtn'); pg.wait_for_timeout(80)
    pg.click('[data-a=shopHist]'); pg.wait_for_timeout(120); txt = pg.inner_text('.layer:last-child .sh-b'); ok('Food › Chal' in txt and 'Miniket, 5 kg bag' in txt, tag + ': Shopping history shows the item with its sub-category and its note')
    pg.click('.layer:last-child [data-a=shareShop] >> nth=0'); pg.wait_for_selector('.layer:last-child .shpic'); ok(pg.inner_text('.layer:last-child h2') == 'Share — shopping receipt', tag + ': every purchase in the Shopping history has Share'); pg.click('.layer:last-child .xbtn'); pg.wait_for_timeout(80)
    pg.click('.layer:last-child .row:has-text("Rice")'); pg.wait_for_timeout(120); ok('Miniket, 5 kg bag' in pg.inner_text('.layer:last-child .sh-b'), tag + ': the note is kept on the expense entry'); pg.click('.layer:last-child .xbtn'); pg.click('.layer:last-child .xbtn'); pg.wait_for_timeout(80)
    nav('people'); ok('3,350.5' in pg.inner_text('#main'), tag + ': Karim Store is now owed ৳3,350.5 (2,000 + 1,350.5)')
    # Debts & Credits: + Person at the left and the search at the right; tabs All · Debts · Credits; then everyone
    ok(pg.text_content('#title') == 'Debts & Credits', tag + ': the page is named Debts & Credits')
    b1 = pg.locator('#main [data-a=addPerson]').bounding_box(); b2 = pg.locator('#main .find').bounding_box()
    ok(b1['x'] + b1['width'] <= b2['x'] and abs((b1['y'] + b1['height'] / 2) - (b2['y'] + b2['height'] / 2)) < 6 and b2['x'] + b2['width'] <= width and pg.locator('#main .find svg').count() == 1, tag + ': “+ Person” is at the left and the search box, with its icon, at the right of the same row')
    ok([c.split(' · ')[0] for c in pg.locator('#main [data-a=pplTab]').all_inner_texts()] == ['All', 'Debts', 'Credits'] and pg.inner_text('#main [data-a=pplTab].on').startswith('All'), tag + ': three tabs — All, Debts, Credits')
    pg.click('#main [data-a=pplTab][data-t=debts]'); ok(pg.locator('#main .row.tx.t-out:has-text("Karim Store")').count() == 1 and 'you owe' in pg.inner_text('#main .row.tx'), tag + ': someone you owe (Karim Store) is under Debts')
    pg.click('#main [data-a=pplTab][data-t=credits]'); ok(pg.locator('#main .row.tx:has-text("Karim Store")').count() == 0 and pg.locator('#main .row:not(.tx):has-text("Karim Store")').count() == 1, tag + ': not under Credits — but still in the list of everyone below')
    pg.click('#main [data-a=pplTab][data-t=all]'); pg.fill('#main [data-i=pplQ]', 'zzz'); pg.wait_for_timeout(80); ok(pg.locator('#main [data-a=party]').count() == 0, tag + ': the search narrows both lists')
    pg.fill('#main [data-i=pplQ]', 'kar'); pg.wait_for_timeout(80); ok(pg.locator('#main [data-a=party]').count() == 2, tag + ': and finds by part of the name'); pg.fill('#main [data-i=pplQ]', ''); pg.wait_for_timeout(80); noscroll('Debts & Credits')
    pg.click('[data-a=party]'); pg.wait_for_timeout(120); ok(pg.locator('.layer:last-child .sh-b .row').count() == 3, tag + ': the party statement lists the 3 purchases'); shot('08-party')
    k0 = pg.locator('.layer:last-child .sh-b .row.tx').first; ok(pg.locator('.layer:last-child .sh-b .row.tx').count() == 3 and k0.locator('.a small.dt').count() == 1 and 'you owe' in k0.locator('.x').inner_text(), tag + ': হিসাবের খাতা rows are in the Entries style — details at the left, the amount and date at the right, the balance after each')
    pg.click('.layer:last-child [data-a=addEntry][data-type=make_payment]'); pg.wait_for_timeout(120)
    ok('you owe' in pg.inner_text('.layer:last-child [data-f=pinfo]'), tag + ': the payment form shows where you stand with the person')
    fill('amount', '350.5'); pick('acc', 'Cash'); save(); pg.wait_for_timeout(120)
    ok('3,000' in pg.inner_text('.layer:last-child .two'), tag + ': after paying ৳350.5 the statement shows ৳3,000 payable'); pg.click('.layer:last-child .xbtn')

    # --- entry detail, edit, reverse
    nav('entries'); pg.fill('[data-i=fQ]', 'Lunch'); pg.wait_for_timeout(100); ok(pg.locator('#main .row').count() == 2, tag + ': searching "Lunch" finds the expense and its fee')
    pg.click('#main .row:has-text("Lunch") >> nth=0'); pg.wait_for_timeout(100); pg.click('.layer:last-child [data-a=editEntry]'); pg.wait_for_timeout(120)
    fill('amount', '1500'); save(); ok('reason' in pg.inner_text('.layer:last-child .ferr').lower(), tag + ': an edit needs a reason')
    fill('reason', 'wrong amount'); save(); pg.wait_for_timeout(120)
    ok('1,500' in pg.inner_text('.layer:last-child .two') and 'Edit history' in pg.inner_text('.layer:last-child .sh-b'), tag + ': the edit is saved and its history kept')
    pg.click('.layer:last-child [data-a=reverse]'); pg.click('.dlg [data-x="1"]'); pg.wait_for_timeout(120)
    ok('Reversed' in pg.inner_text('.layer:last-child .sh-b'), tag + ': the entry is reversed'); pg.click('.layer:last-child .xbtn'); pg.fill('[data-i=fQ]', '')
    nav('dashboard'); cash = kpi('Cash'); ok(cash == 50000 - 5000 - 1000 - 8000 - 1000 - 350.5, tag + ': Cash after everything, with the lunch and its fee reversed: ৳34,649.5')

    # --- the other pages open, with no sideways scroll
    for page in ['income', 'payments', 'accounts', 'people', 'investments', 'projects', 'reports', 'tax', 'categories', 'settings', 'entries']:
        nav(page); noscroll(page)
    nav('reports'); pg.click('[data-a=report][data-id=pnl]'); pg.wait_for_timeout(100); ok('Net profit / loss' in pg.inner_text('.layer:last-child'), tag + ': the Profit & Loss report opens'); shot('09-report'); pg.click('.layer:last-child .xbtn')
    pg.click('[data-a=report][data-id=bs]'); ok('Total assets' in pg.inner_text('.layer:last-child') and pg.is_visible('.layer:last-child .total') and pg.locator('.layer:last-child .bd .prog').count() >= 1, tag + ': the Balance Sheet opens — the total first, then each line with its share'); pg.click('.layer:last-child .xbtn')
    pg.click('[data-a=report][data-id=acc]'); ok(pg.locator('.layer:last-child .card.ac').count() >= 3 and pg.is_visible('.layer:last-child .sec:has-text("Cash, bank")'), tag + ': Account Balances lists the accounts in groups, as two-part cards'); pg.click('.layer:last-child .xbtn')
    pg.click('[data-a=report][data-id=ps]'); ok(pg.locator('.layer:last-child .row.tx[data-a=party]').count() >= 1 and 'Credits' in pg.inner_text('.layer:last-child .two') and 'Debts' in pg.inner_text('.layer:last-child .two'), tag + ': Party Balances shows Credits and Debts, then each person in the Entries style'); pg.click('.layer:last-child .xbtn')
    nav('tax'); ok('Estimated tax payable' in pg.inner_text('#main') and 'Salary' in pg.inner_text('#main'), tag + ': Income Tax lists the salary and an estimate'); shot('10-tax')
    # the step-by-step tax report: it follows the return form; a source can be moved to another head; it can be downloaded
    pg.click('[data-a=taxReport]'); pg.wait_for_timeout(200); rep = pg.inner_text('.layer:last-child .trp')
    ok(all(('Step %d' % i) in rep for i in range(1, 9)) and 'serials 1 to 11' in rep and 'Schedule 5' in rep and 'serials 12 to 19' in rep and 'IT-10BB2023' in rep and 'IT-10B2023' in rep, tag + ': the Tax report walks through the return in 8 steps — income, rebate, tax, tax paid, expenses, assets and liabilities')
    inc = pg.locator('.layer:last-child .trp section').nth(1); line = lambda n: inc.locator('tr:has(td.n:text-is("%s"))' % n).first.inner_text()
    ok('Salary' in line(1) and '৳' in line(1) and '৳' in line(11), tag + ': Step 2 puts the salary on serial 1 (Income from Employment) and totals on serial 11')
    pg.select_option('.layer:last-child [data-c=taxHead][data-key="Salary"]', 'oth'); pg.wait_for_timeout(150)
    ok('Salary' in line(7) and 'Salary' not in line(1), tag + ': choosing another head moves the source to that serial (7, Other sources)')
    pg.select_option('.layer:last-child [data-c=taxHead][data-key="Salary"]', 'emp'); pg.wait_for_timeout(150)
    with pg.expect_download() as dl: pg.click('.layer:last-child [data-a=taxFile]')
    f = open(dl.value.path(), encoding='utf-8').read()
    ok(dl.value.suggested_filename.startswith('Daily-Hishab-tax-report-AY-') and dl.value.suggested_filename.endswith('.html') and f.startswith('<!doctype html>') and 'Step 8' in f and '<script' not in f and '<select' not in f, tag + ': Download saves the report as one file that opens in any browser')
    ok(pg.is_visible('.layer:last-child [data-a=print]'), tag + ': and it can be printed or saved as PDF'); pg.click('.layer:last-child .xbtn')
    # search from the header; convert a card purchase to EMI
    if compact: pg.click('[data-a=searchOpen]')
    pg.fill('#q', 'karim'); pg.wait_for_timeout(100); ok(pg.locator('#sres .row').count() >= 3 and 'Person' in pg.inner_text('#sres'), tag + ': the search finds the person and their entries')
    pg.click('#sres [data-a=party]'); pg.wait_for_timeout(100); ok('statement' in pg.inner_text('.layer:last-child').lower(), tag + ': tapping a result opens it'); pg.click('.layer:last-child .xbtn')
    if compact: pg.click('[data-a=searchClose]'); ok(pg.is_visible('.hbrand') and not pg.is_visible('#q'), tag + ': the × closes the search')
    else: pg.fill('#q', '')
    nav('entries'); pg.click('.chip[data-p=all]'); pg.click('#main .row:has-text("Shoes")'); pg.click('.layer:last-child [data-a=toEmi]'); pg.click('.layer:last-child [data-seg=months] [data-v="3"]'); pg.wait_for_timeout(60)
    ok('2,666.67' in pg.inner_text('.layer:last-child [data-f=pv]'), tag + ': Convert to EMI previews ৳8,000 ÷ 3 = ৳2,666.67 a month')
    pg.click('.layer:last-child [data-seg=feeType] [data-v=pct]'); fill('fee', '1.5'); pg.wait_for_timeout(80); ok('৳120' in pg.inner_text('.layer:last-child [data-f=fee] .hint'), tag + ': EMI processing fee as Percent: 1.5% of ৳8,000 = ৳120')
    fill('fee', ''); pg.click('.layer:last-child [data-seg=feeType] [data-v=amt]'); save(); pg.click('.layer:last-child .xbtn')
    nav('accounts'); pg.click('[data-a=card]'); txt = pg.inner_text('.layer:last-child .sh-b'); ok('Shoes' in txt and '/ 3 months' in txt, tag + ': the card now shows the EMI plan'); pg.click('.layer:last-child .xbtn')
    nav('accounts'); pg.click('[data-a=acc] >> nth=0'); pg.wait_for_timeout(100); ok(pg.locator('.layer:last-child .row').count() >= 5, tag + ': the Cash statement lists its entries with a running balance'); shot('11-account'); pg.click('.layer:last-child .xbtn')

    # --- settings: currency, staff (device mode), backup file; lock and PIN
    nav('settings'); pg.click('[data-a=curAdd]'); fill('code', 'eur'); fill('symbol', '€'); fill('name', 'Euro'); fill('rate', '130'); save(); ok(pg.locator('.curr:has-text("EUR"):has-text("Euro")').count() == 1 and pg.input_value('[data-c=curRate][data-code=EUR]') == '130', tag + ': a currency is added')
    # the main currency: Bangladeshi Taka unless the owner picks another; only the sign changes, never an amount
    util = lambda js: pg.evaluate("import('./js/util.js').then(u => %s)" % js)
    def main_cur(name, typed=None):
        pg.click('[data-a=mainCur]'); pg.wait_for_selector('.layer.bs .cl .it')
        if typed: pg.fill('.layer.bs .cs input', typed); pg.wait_for_timeout(120)
        pg.click('.layer.bs .cl .it:has-text("%s")' % name); pg.wait_for_timeout(200)
    yes = lambda: (pg.click('.layer.c [data-x="1"]'), pg.wait_for_timeout(300))
    ok(pg.inner_text('#mainCur b') == 'Bangladeshi Taka' and util('u.money(120000)') == '৳1,20,000', tag + ': the main currency is Bangladeshi Taka by default')
    nav('dashboard'); cash_bdt = kpi('Cash'); nav('settings')
    main_cur('British Pound'); ok('No amount is converted' in pg.inner_text('.layer.c'), tag + ': changing the main currency first says that no amount is converted'); pg.click('.layer.c [data-x="0"]'); pg.wait_for_timeout(200)
    ok(pg.inner_text('#mainCur b') == 'Bangladeshi Taka', tag + ': Cancel leaves the main currency as it was')
    main_cur('British Pound'); yes(); ok(pg.inner_text('#mainCur b') == 'British Pound' and 'GBP' in pg.inner_text('#mainCur small') and util('u.money(120000)') == '£120,000', tag + ': the main currency can be changed (£, grouped 120,000)')
    ok('Value of 1 in £' in pg.inner_text('#main'), tag + ': the other currencies now give their rate in the new main currency')
    nav('dashboard'); reveal(); txt = pg.inner_text('#main'); ok('£' in txt and '৳' not in txt and kpi('Cash') == cash_bdt, tag + ': the Dashboard shows £ everywhere, with the same amounts'); shot('12b-main-currency')
    nav('entries'); pg.click('.chip[data-p=all]'); txt = pg.inner_text('#main'); ok('£' in txt and '৳' not in txt, tag + ': Entries show £'); noscroll('Entries in another main currency')
    pg.reload(); pg.wait_for_selector('#app:not([hidden])'); nav('settings')
    ok(pg.inner_text('#mainCur b') == 'British Pound' and util('u.money(5)') == '£5', tag + ': the main currency is kept after the app is closed and opened')
    main_cur('Euro'); yes(); ok('other currencies' in pg.inner_text('#toast') and pg.inner_text('#mainCur b') == 'British Pound', tag + ': a currency in the list of other currencies cannot also be the main one')
    pg.click('[data-a=curAdd]'); fill('code', 'gbp'); fill('rate', '150'); save(); ok('main currency' in pg.inner_text('.layer:last-child .ferr'), tag + ': the main currency cannot be added as another currency'); pg.click('.layer:last-child .xbtn')
    main_cur('Another currency', 'THB'); fill('symbol', '฿'); fill('name', 'Thai Baht'); save(); yes(); ok(pg.inner_text('#mainCur b') == 'Thai Baht' and util('u.money(-1500.5)') == '−฿1,500.5', tag + ': a currency that is not in the list can be typed in')
    main_cur('UAE Dirham'); yes(); ok(util('u.money(2500)') == 'AED\u00a02,500' and pg.inner_text('#mainCur .cur') == 'AED', tag + ': a sign made of letters is followed by a space (AED 2,500)')
    main_cur('Bangladeshi Taka'); yes(); ok(pg.inner_text('#mainCur b') == 'Bangladeshi Taka' and util('u.money(120000)') == '৳1,20,000', tag + ': back to Bangladeshi Taka'); nav('dashboard'); ok(kpi('Cash') == cash_bdt, tag + ': the amounts never changed'); nav('settings')
    pg.click('[data-a=addUser]'); fill('name', 'Sumi'); fill('pin', '654321'); save(); ok('Sumi' in pg.inner_text('#main'), tag + ': a staff user with a 6-digit PIN is added'); shot('12-settings')
    # the Backup Center is closed until it is opened, and closed again every time Settings is opened
    ok(pg.locator('[data-a=bkFile]').count() == 0 and pg.get_attribute('[data-a=bkOpen]', 'aria-expanded') == 'false' and 'No automatic backup' in pg.inner_text('[data-a=bkOpen]'), tag + ': the Backup Center is collapsed, with one line that says how the book is backed up')
    pg.click('[data-a=bkOpen]'); ok(pg.locator('.bkc .bki').count() == 4 and pg.is_visible('[data-a=bkFile]') and pg.is_visible('[data-a=bkRestoreFile]') and pg.is_visible('.bkc [data-a=xlsx]') and pg.is_visible('[data-a=csv]') and pg.get_attribute('[data-a=bkOpen]', 'aria-expanded') == 'true', tag + ': opened, it shows the backup tools'); noscroll('Settings with the Backup Center open'); shot('12c-backup-center')
    nav('dashboard'); nav('settings'); ok(pg.locator('[data-a=bkFile]').count() == 0, tag + ': it is collapsed again when Settings is opened the next time'); pg.click('[data-a=bkOpen]')
    with pg.expect_download() as d: pg.click('[data-a=bkFile]')
    backup = d.value.path(); data = json.load(open(backup, encoding='utf-8'))
    ok(data.get('format') == 'daily-hishab-book' and len(data['data']['tx']) >= 9, tag + ': "Download a backup file" gives the whole book')
    pg.click('[data-a=lockNow]'); pg.wait_for_selector('#gUnlock'); shot('13-lock')
    pg.fill('#gUnlock', '111111'); pg.wait_for_timeout(900); ok(pg.is_visible('#gUnlock') and pg.input_value('#gUnlock') == '' and 'Wrong PIN' in pg.inner_text('.gerr'), tag + ': a wrong PIN keeps the app locked and clears the box')
    pg.fill('#gUnlock', '654321'); pg.wait_for_selector('#app:not([hidden])'); ok(pg.text_content('#meName') == 'Sumi', tag + ': the staff PIN opens the app as that user (no Unlock button: it sends itself)')
    nav('entries'); pg.click('#main .row >> nth=0'); ok(pg.locator('.layer:last-child [data-a=reverse]').count() == 0, tag + ': an Accountant sees no Edit / Reverse'); pg.click('.layer:last-child .xbtn')
    nav('settings'); ok(pg.locator('[data-a=addUser]').count() == 0, tag + ': an Accountant cannot manage users')
    pg.click('[data-a=lockNow]'); pg.fill('#gUnlock', '12345'); pg.wait_for_selector('#app:not([hidden])')
    # --- reload: straight to the Dashboard, data still there
    pg.reload(); pg.wait_for_selector('#app:not([hidden])'); ok(kpi('Cash') == cash, tag + ': after closing and reopening, the Dashboard opens at once with the same figures (no PIN again)')

    # --- import the old v3 book from its Excel file: net worth must equal the old app's
    fx = json.load(open(os.path.join(HERE, '..', 'fixtures', 'v3-book.json'), encoding='utf-8'))
    nav('settings'); pg.click('[data-a=importV3]')
    with pg.expect_file_chooser() as fc: pg.click('[data-a=impFile]')
    fc.value.set_files(os.path.join(HERE, '..', 'fixtures', 'v3-book.xlsx')); pg.wait_for_selector('.layer:last-child [data-go]'); shot('14-import')
    txt = pg.inner_text('.layer:last-child .sh-b'); ok('Every account balance matches the old book exactly' in txt, tag + ': the import screen confirms every balance matches the old book')
    save(); pg.wait_for_timeout(400); nav('dashboard')
    reveal(); nw = num(pg.inner_text('.hero .v2')); ok(abs(nw - fx['client']['balances']['netWorth']) < 0.01, tag + ': after import, Net Worth = the old app\'s ৳%s' % fx['client']['balances']['netWorth']); shot('15-imported')
    nav('accounts'); pg.click('[data-a=card]'); txt = pg.inner_text('.layer:last-child .sh-b'); ok('emi plans' in txt.lower() and 'TV' in txt and 'Fridge' in txt, tag + ': the imported card shows its EMI plans'); shot('16-card-emi'); pg.click('.layer:last-child .xbtn')
    nav('entries'); pg.click('.chip[data-p=all]'); n0 = pg.locator('#main .row').count(); pg.click('[data-a=showMore]'); pg.wait_for_timeout(100)
    ok(n0 == 50 and pg.locator('#main .row').count() > 50 and pg.locator('#layers .layer').count() == 0, tag + ': "Show more" lists the rest of a long list (it used to open the page menu instead)')
    # cards: an account is name (on its colour) | amount; investments, projects and credit cards have the name on a coloured strip; notes are under the card, not in it
    nav('accounts'); a = pg.locator('.card.ac:has-text("bKash")'); an = a.locator('.an').bounding_box(); aa = a.locator('.aa b').bounding_box()
    ok(an['x'] + an['width'] <= aa['x'] + 0.5 and 'rgb(255, 255, 255)' not in a.locator('.an').evaluate('e => getComputedStyle(e).backgroundColor') and '৳' in a.locator('.aa').inner_text(), tag + ': an account card has the name at the left on a light colour and the amount at the right')
    ok(pg.locator('.card.ac .kn').count() == 0 and '≈' in pg.locator('.kw:has(.card.ac:has-text("Payoneer")) > .kn').inner_text() and pg.locator('.card.bc[data-a=card] .bh').inner_text().strip() == 'City Visa', tag + ': the ৳ value of a foreign balance is a note under its card; the credit card has its name on a strip')
    nav('investments'); c = pg.locator('.card.bc').first; bl = c.locator('.bl').bounding_box(); br = c.locator('.br').bounding_box(); bh = c.locator('.bh').bounding_box()
    ok(bh['y'] + bh['height'] <= bl['y'] + 0.5 and bl['x'] + bl['width'] <= br['x'] + 0.5 and 'Capital' in c.locator('.bl').inner_text() and 'ROI' in c.locator('.br').inner_text() and 'its entries' in pg.locator('.kw:has(.card.bc) > .kn').first.inner_text(), tag + ': an investment card: name on a coloured strip, amount at the left, details at the right, the note under the card'); noscroll('Investments')
    # an investment's amount is not typed: it comes from its entries, and an entry is what is edited
    iv = pg.evaluate("async () => { const A = await import('./js/actions.js'), S = await import('./js/store.js'); const id = A.addInvestment({ name: 'Edit-lock fund', capital: 5000 }).id; return { id, cap: S.getD().inv[id].cap, n: S.list('tx').filter(t => t.inv === id).length }; }")
    pg.click('.card.bc:has-text("Edit-lock fund")'); pg.wait_for_timeout(120); body = pg.inner_text('.layer:last-child .sh-b')
    ok(iv['cap'] == 5000 and iv['n'] == 1 and pg.locator('.layer:last-child input[data-k=value]').count() == 0 and [e.get_attribute('data-k') for e in pg.locator('.layer:last-child input:visible').all()] == ['name'] and 'Capital put in' in body and '5,000' in body and 'cannot be typed here' in body,
       tag + ': the investment’s form has no amount box — only the name (and status); the capital is shown, not typed')
    ok(pg.locator('.layer:last-child .row[data-a=tx]').count() == 1 and 'Initial capital' in body, tag + ': it lists the investment’s entries'); shot('20b-investment')
    pg.click('.layer:last-child .row[data-a=tx]'); pg.wait_for_timeout(120); pg.click('.layer:last-child [data-a=editEntry]'); pg.wait_for_timeout(120); fill('reason', 'more capital'); fill('amount', '6500'); save(); pg.wait_for_timeout(120)
    ok(pg.evaluate("async id => (await import('./js/store.js')).getD().inv[id].cap", iv['id']) == 6500, tag + ': the amount is changed by editing the entry (৳6,500), with a reason and a history'); pg.click('.layer:last-child .xbtn'); pg.wait_for_timeout(80)
    ok('6,500' in pg.inner_text('.layer:last-child .sh-b'), tag + ': and the investment follows'); pg.click('.layer:last-child .xbtn')
    r = pg.evaluate("async id => { const A = await import('./js/actions.js'), S = await import('./js/store.js'); const r = A.updateMaster('inv', id, { name: 'Edit-lock fund', value: 99999, gain: 5, cap: 1 }); return [!!r.ok, S.get('inv', id).gain, S.getD().inv[id].cap]; }", iv['id'])
    ok(r == [True, 0, 6500], tag + ': nothing else can set an investment’s amount or valuation')
    nav('projects'); ok(pg.locator('.card.bc .bh').count() >= 1 and 'Profit' in pg.locator('.card.bc .bl').first.inner_text(), tag + ': project cards are laid out the same way'); noscroll('Projects')
    pinc = lambda: num(pg.inner_text('.k:has(.l:text-is("Project income")) .v')); allv = pinc()
    ok(pg.inner_text('.chip.on[data-key=prj]') == 'All' and allv > 0, tag + ': Projects has the period chips and starts on All')
    pg.click('.chip[data-key=prj][data-p=today]'); pg.wait_for_timeout(100); ok(pg.inner_text('.chip.on[data-key=prj]') == 'Today' and pinc() < allv and pg.locator('.card.bc').count() >= 1, tag + ': choosing a period (Today) changes the project figures to that period')
    pg.click('.card.bc >> nth=0'); pg.wait_for_timeout(120); ok(pg.locator('.layer:last-child .chip.on[data-key=prj]').inner_text() == 'Today', tag + ': the project’s own page shows the same period'); pg.click('.layer:last-child .chip[data-p=all]'); pg.wait_for_timeout(100); pg.click('.layer:last-child .xbtn')
    ok(pinc() == allv, tag + ': and back to All')
    nav('entries'); pg.click('.chip[data-p=all]'); r0 = pg.locator('#main .row.tx').first; t = r0.locator('.t').bounding_box(); d = r0.locator('.d').bounding_box(); a = r0.locator('.a').bounding_box()
    ok(pg.locator('#main .row.tx .t .tag').count() == 0 and r0.locator('.a small.dt').count() == 1 and t['x'] + t['width'] <= a['x'] + 0.5 and d['y'] >= t['y'] + t['height'] - 1 and pg.locator('#main .row.tx .d svg').count() >= 1, tag + ': an entry row: what it was and the amount on the first line, category · account and the date under them; a card payment has a small card sign; no labels squeezed into the title')
    nav('accounts'); ys = [round(b.bounding_box()['y']) for b in pg.locator('.qa.sm .q').all()]; ok(len(ys) == 6 and len(set(ys)) == 1, tag + ': Accounts: the six actions are one line of small icons'); noscroll('Accounts')
    ok(pg.locator('.card.bc[data-a=saving]').count() >= 2 and pg.locator('.card.bc[data-a=saving] .bh').first.is_visible() and pg.locator('.card.bc[data-a=saving] .bl:has-text("Deposited so far"), .card.bc[data-a=saving] .bl:has-text("Principal")').count() >= 2 and pg.locator('.card.bc[data-a=saving] .kn').count() == 0, tag + ': Deposits & FDR are cards — name on a strip, money at the left, terms at the right')
    ok(pg.locator('.row.tx[data-a=loan]').count() >= 1 and pg.locator('.row.tx[data-a=loan] .a small.dt').count() >= 2 and 'left' in pg.locator('.row.tx[data-a=loan] .a').first.inner_text(), tag + ': Loans are rows in the Entries style')
    pg.click('.card.bc[data-a=saving] >> nth=0'); pg.wait_for_timeout(100); ok('Principal' in pg.inner_text('.layer:last-child'), tag + ': a deposit card opens its page'); pg.click('.layer:last-child .xbtn')
    nav('investments'); ys = [round(b.bounding_box()['y']) for b in pg.locator('.qa.sm .q').all()]; ok(len(ys) == 4 and len(set(ys)) == 1, tag + ': Investments: its four actions too')
    nav('dashboard'); pg.click('.chip[data-p=all]'); ok(pg.locator('.k .s, .k .kn').count() == 0 and 'project profit' in pg.locator('.kw:has(.l:text-is("Income")) > .kn').inner_text(), tag + ': the note of the Income box is under the box, not inside it')
    nav('shopping'); ok(pg.locator('.si').count() == 2, tag + ': the imported shopping list has its 2 open items'); nav('projects'); ok('64,000' in pg.inner_text('#main'), tag + ': project Interior shows its profit of ৳64,000'); shot('17-projects')
    nav('tax'); txt = pg.inner_text('#main'); ok('look' in txt and 'no project' in txt, tag + ': Income Tax warns about a project-looking cost that has no project')
    before = pg.inner_text('#main .hint >> nth=0'); left = pg.locator('[data-a=taxAssign]').count(); pg.locator('[data-a=taxAssign]').first.dispatch_event('click'); pg.wait_for_timeout(150)
    ok(pg.locator('[data-a=taxAssign]').count() == left - 1 and pg.inner_text('#main .hint >> nth=0') != before, tag + ': Assign puts a cost on the suggested project: one fewer in the list, and the taxable income changes'); noscroll('Income Tax with imported data')
    nav('expense'); pg.click('.chip[data-p=all]'); noscroll('Expense with imported data'); nav('entries'); pg.click('.chip[data-p=all]'); noscroll('Entries with imported data')

    # --- projects are kept apart: a project's cost is not an Expense, its income is not Income, its net profit is income
    row = lambda name: num(pg.inner_text('#incPrj .row:has-text("%s") .a' % name))
    nav('expense'); pg.click('.chip[data-p=all]'); exp0 = kpi('Total expense'); pc0 = kpi('Project costs'); txt = pg.inner_text('#main')
    ok('📁' not in pg.inner_text('#main .rows'), tag + ': no project entry is listed on the Expense page'); ok('not counted here' in txt, tag + ': the Expense page says project costs are not counted here'); shot('18-expense-projects')
    nav('income'); pg.click('.chip[data-p=all]'); inc0 = kpi('Net income'); pp0 = kpi('Project net profit'); int0 = row('Interior')
    ok(pg.locator('#incPrj .row').count() >= 1 and 'Project profit — Interior' in pg.inner_text('#main'), tag + ': the Income page lists each project with its net profit, and counts it in income')
    bk = '#main .card.bk:has-text("Income by category")'; shares = [0.5 if '<' in x else float(x.replace('%', '')) for x in pg.locator(bk + ' .bxr .p').all_inner_texts()]; rows_n = pg.locator(bk + ' .bxr:not(.adj)').count()
    ok(rows_n >= 2 and pg.locator(bk + ' .stk i').count() == rows_n and num(pg.inner_text(bk + ' .bkt b')) == inc0, tag + ': "Income by category" shows the total, one bar cut into the categories and a line for each')
    ok(98 <= sum(shares) <= 102 and abs(sum(num(x) for x in pg.locator(bk + ' .bxr b').all_inner_texts()) - inc0) < 0.01, tag + ': its lines add up to the total (a last line gives charges that belong to no category) and the shares to 100%')
    pb = '#main .card.bk:has(#incPrj)'; ok(num(pg.inner_text(pb + ' .bkt b')) == pp0 and pg.locator('#incPrj .row.tx:has-text("Interior") .x .tag').count() >= 2 and 'net p' in pg.inner_text('#incPrj .row:has-text("Interior") .a'), tag + ': the projects card shows the net profit in all, and for each project its income, costs and net profit')
    ok('📁' not in pg.inner_text('#main .card:has(h3:has-text("Income entries")) .rows'), tag + ': no project income entry is listed on the Income page'); noscroll('Income with projects'); shot('19-income-projects')
    nav('dashboard'); pg.click('.chip[data-p=all]'); ok(kpi('Income') == inc0 and kpi('Expense') == exp0 and 'incl. project profit' in pg.inner_text('#main'), tag + ': the Dashboard shows the same Income (incl. project profit) and Expense')
    # a project cost of ৳1,000 with a fee typed as 1.5%
    open_add('Expense'); fill('amount', '1000'); pick('acc', 'Cash'); pick('cat', 'Food'); pick('prj', 'Interior'); fill('desc', 'Site lunch')
    pg.check('.layer:last-child [data-k=feeOn]'); ok(pg.is_visible('.layer:last-child [data-seg=feeType] [data-v=amt]') and pg.is_visible('.layer:last-child [data-seg=feeType] [data-v=pct]'), tag + ': the fee has two choices: Amount or Percent')
    pg.click('.layer:last-child [data-seg=feeType] [data-v=pct]'); fill('fee', '1.5'); pg.wait_for_timeout(80); h = pg.inner_text('.layer:last-child [data-f=fee] .hint')
    ok('(%)' in pg.inner_text('.layer:last-child [data-f=fee] label') and '৳15' in h and '1,015' in h, tag + ': fee as Percent: 1.5% of ৳1,000 = ৳15, total out ৳1,015'); shot('20-fee-percent')
    fill('fee', '150'); save(); ok('less than 100' in pg.inner_text('.layer:last-child .ferr'), tag + ': a fee of 150% is refused'); fill('fee', '1.5'); save()
    nav('entries'); pg.click('.chip[data-p=all]'); pg.wait_for_timeout(100); txt = pg.inner_text('#main .rows')
    ok('Service Fee — Site lunch' in txt and re.search(r'৳15(?![\d,.])', txt) is not None, tag + ': it is saved as the entry and a ৳15 fee entry')
    nav('expense'); ok(kpi('Total expense') == exp0 and 'Site lunch' not in pg.inner_text('#main'), tag + ': the project cost is NOT in Expense (total unchanged)'); ok(abs(kpi('Project costs') - pc0 - 1015) < 0.01, tag + ': …it is in Project costs (+৳1,015 with its fee)')
    nav('income'); ok(abs(row('Interior') - (int0 - 1015)) < 0.01 and abs(kpi('Project net profit') - (pp0 - 1015)) < 0.01 and abs(kpi('Net income') - (inc0 - 1015)) < 0.01, tag + ': …and the project\'s net profit, and so income, is ৳1,015 lower')
    nav('projects'); ct = pg.inner_text('#main [data-a=prj]:has-text("Interior")'); ok(any(abs(num(m) - (int0 - 1015)) < 0.01 for m in re.findall(r'৳[\d,.]+', ct)), tag + ': the Projects page shows the same profit for Interior'); pg.click('#main [data-a=prj]:has-text("Interior")'); pg.wait_for_timeout(100)
    ok('Site lunch' in pg.inner_text('.layer:last-child'), tag + ': the cost is listed inside the project'); pg.click('.layer:last-child .xbtn')
    # a project income: not in the Income entries, but in the project's profit
    open_add('Income'); fill('amount', '5000'); pick('acc', 'Cash'); pick('cat', 'Salary'); pick('prj', 'Interior'); fill('desc', 'Stage payment'); save()
    nav('income'); ok('Stage payment' not in pg.inner_text('#main .card:has(h3:has-text("Income entries"))') and abs(row('Interior') - (int0 - 1015 + 5000)) < 0.01 and abs(kpi('Net income') - (inc0 - 1015 + 5000)) < 0.01, tag + ': project income is not an Income entry; the project\'s net profit (+৳5,000) is')
    nav('reports'); pg.click('.chip[data-p=all]'); pg.click('#main [data-a=report][data-id=pnl]'); pg.wait_for_timeout(100); txt = pg.inner_text('.layer:last-child')
    ok('Project net profit' in txt and 'not for a project' in txt, tag + ': the Profit & Loss report shows project net profit on its own line'); noscroll('P&L report'); pg.click('.layer:last-child .xbtn')

    # --- payments are expenses too (Pay Bill, Make Payment, Advance Payment) — but a বাকি paid later is not counted twice
    nav('expense'); pg.click('.chip[data-p=all]'); e0 = kpi('Total expense'); pg.uncheck('[data-c=expOnCredit]'); pg.wait_for_timeout(80); p0 = kpi('Paid expense'); pg.check('[data-c=expOnCredit]'); pg.wait_for_timeout(80)
    open_add('Expense'); typ('pay_bill'); fill('amount', '1500'); pick('acc', 'Cash'); pick('cat', 'Utilities'); fill('desc', 'Electricity bill'); save()
    nav('expense'); txt = pg.inner_text('#main'); ok(abs(kpi('Total expense') - (e0 + 1500)) < 0.01 and 'Electricity bill' in txt and 'Payments & bills' in txt, tag + ': Pay Bill ৳1,500 (electricity) is counted and listed in Expense'); shot('21-expense-payments')
    open_add('Expense'); on_credit(); fill('amount', '3000'); fill('paid', '1000'); pick('acc', 'Cash'); pick('cat', 'Shopping')
    pg.click('.layer:last-child [data-pk=person] .dd'); pg.click('.layer:last-child [data-pk=person] .it.add'); pg.fill('.layer:last-child [data-k=name]', 'Bill Shop'); save(); fill('desc', 'Fan on credit'); save()
    nav('expense'); ok(abs(kpi('Total expense') - (e0 + 4500)) < 0.01, tag + ': a ৳3,000 purchase with ৳2,000 বাকি counts in full on the day it is bought')
    open_add('Expense'); typ('make_payment'); fill('amount', '2000'); pick('acc', 'Cash'); pick('person', 'Bill Shop'); fill('desc', 'Fan baki paid'); save()
    nav('expense'); ok(abs(kpi('Total expense') - (e0 + 4500)) < 0.01 and 'Fan baki paid' not in pg.inner_text('#main'), tag + ': paying that বাকি later (Make Payment ৳2,000) is NOT counted a second time')
    pg.uncheck('[data-c=expOnCredit]'); pg.wait_for_timeout(80)
    ok(abs(kpi('Paid expense') - (p0 + 4500)) < 0.01 and 'Fan baki paid' in pg.inner_text('#main'), tag + ': with the box unticked (only what was paid): ৳1,000 on the day + the ৳2,000 payment when it was paid')
    pg.check('[data-c=expOnCredit]'); pg.wait_for_timeout(80); noscroll('Expense with payments')
    nav('dashboard'); ok(abs(kpi('Expense') - (e0 + 4500)) < 0.01, tag + ': the Dashboard shows the same Expense')
    nav('payments'); pg.click('.chip[data-p=all]'); ok('Electricity bill' in pg.inner_text('#main') and 'Fan baki paid' in pg.inner_text('#main'), tag + ': both payments are still on the Payments page')

    # --- build 10 · a payment is not a loan repayment
    J = lambda code: pg.evaluate("async () => { const A = await import('./js/actions.js'), S = await import('./js/store.js'), L = await import('./js/ledger.js'), U = await import('./js/util.js'); const acc = n => S.list('acc').find(a => a.name === n).id, D = () => S.getD(); " + code + " }")
    ids = J("const p = A.addPerson({ name: 'Lender Ali' }).id, loan = A.addLoan({ name: 'Hand loan', type: 'received', person: p, amount: 5000, acc: acc('Cash'), date: U.today() }).id; return { p, loan };")
    nav('expense'); pg.click('.chip[data-p=all]'); x0 = kpi('Total expense'); nav('dashboard'); pg.click('.chip[data-p=all]'); paid0 = kpi('Paid'); pay0 = kpi('Payable (দেনা)')
    nav('people'); pg.click('#main .row:has-text("Lender Ali") >> nth=0'); pg.wait_for_timeout(100)
    ok('Hand loan' in pg.inner_text('.layer:last-child .sh-b') and pg.locator('.layer:last-child [data-a=setoff]').count() == 0, tag + ': the person’s page lists the open loan (no “Set off”: nothing is owed the other way)')
    pg.click('.layer:last-child [data-a=addEntry][data-type=make_payment]'); pg.wait_for_timeout(120)
    al = '.layer:last-child [data-f=%s]'; alv = lambda k: pg.input_value('.layer:last-child [data-k=%s]' % k)
    ok(pg.is_visible(al % 'alloc') and not pg.is_checked('.layer:last-child [data-k=alloc]') and 'A loan is not repaid' in pg.inner_text(al % 'alloc') and not pg.is_visible(al % 'al_l0') and not pg.is_visible(al % 'al_new'),
       tag + ': Pay (দিলাম) to someone who lent you money has the tick box “Allocate” — not ticked, and it says a loan is not repaid; the options are hidden')
    pg.check('.layer:last-child [data-k=alloc]'); pg.wait_for_timeout(80)
    ok(pg.is_visible(al % 'al_l0') and 'Hand loan' in pg.inner_text(al % 'al_l0') and '5,000 left' in pg.inner_text(al % 'al_l0') and pg.is_visible(al % 'al_new') and not pg.is_visible(al % 'al_d0'), tag + ': ticked, it shows the loan (৳5,000 left) and “the rest” — no dues row, nothing is owed as dues'); shot('22-allocate-loan')
    fill('al_l0', '1000')
    fill('amount', '1000'); pick('acc', 'Cash'); save()
    ok(J("return D().loan['%s'].paid" % ids['loan']) == 1000, tag + ': the repayment lowers the loan to ৳4,000'); pg.click('.layer:last-child .xbtn')
    nav('expense'); ok(abs(kpi('Total expense') - x0) < 0.01, tag + ': a loan repayment is not an expense')
    nav('dashboard'); ok(abs(kpi('Paid') - paid0) < 0.01 and abs(kpi('Payable (দেনা)') - (pay0 - 1000)) < 0.01, tag + ': …and is not in “Paid” on the Dashboard (Payable is ৳1,000 lower)')
    # build 20: nothing is owed to him as dues, so the ৳300 is extra money — the form asks where it goes (the Allocate rule)
    open_add('Expense'); typ('make_payment'); fill('amount', '300'); pick('acc', 'Cash'); pick('person', 'Lender Ali'); fill('desc', 'Tea money for Ali')
    L1 = '.layer:last-child '; hint = pg.inner_text(L1 + '[data-f=alloc] .hint')
    ok(pg.is_checked(L1 + '[data-k=alloc]') and 'is not for a due' in hint and 'always allocated' in hint, tag + ': a payment with nothing owed: Allocate ticks itself and says the ৳300 is not for a due')
    ok(pg.is_visible(L1 + '[data-k=al_kind]') and num(pg.input_value(L1 + '[data-k=al_new]')) == 300 and [o.strip() for o in pg.locator(L1 + '[data-k=al_kind] option').all_inner_texts()] == ['Expense — new work or service', 'Advance payment', 'A loan to Lender Ali'],
       tag + ': “The rest of the money” is ৳300 and the user chooses where it goes: expense, advance or a loan')
    pg.click(L1 + '[data-k=alloc]'); pg.wait_for_timeout(120); ok(pg.is_checked(L1 + '[data-k=alloc]') and pg.is_visible(L1 + '[data-k=al_kind]'), tag + ': the box cannot be unticked while there is extra money')
    fill('amount', ''); pg.wait_for_timeout(80); ok(not pg.is_visible(L1 + '[data-k=al_kind]'), tag + ': with no amount there is nothing to allocate'); fill('amount', '300'); pg.wait_for_timeout(80)
    save()
    ok(J("return D().loan['%s'].paid" % ids['loan']) == 1000, tag + ': ৳300 paid to the lender as an expense leaves the loan at ৳4,000')
    ok(J("const t = S.list('tx').find(x => x.desc === 'Tea money for Ali'); return [t.type, t.amt, !!t.person]") == ['expense', -300, True], tag + ': it is saved as what was chosen — an Expense, with his name')
    ok(abs(kpi('Paid') - paid0) < 0.01 and abs(kpi('Payable (দেনা)') - (pay0 - 1000)) < 0.01, tag + ': Payable does not shrink (and “Paid” counts payments of dues only)')
    nav('expense'); ok(abs(kpi('Total expense') - (x0 + 300)) < 0.01 and 'Tea money for Ali' in pg.inner_text('#main'), tag + ': it is counted as an expense (it used to be taken for a loan repayment and left out)')
    nav('payments'); pg.click('.chip[data-p=all]'); paidP = kpi('Total paid'); nav('dashboard'); ok(abs(kpi('Paid') - paidP) < 0.01, tag + ': “Paid” on the Dashboard = “Total paid” on the Payments page')
    nav('people'); pg.click('#main .row:has-text("Lender Ali") >> nth=0'); pg.wait_for_timeout(100); txt = pg.inner_text('.layer:last-child .sh-b')
    ok(num(pg.inner_text('.layer:last-child .two .k:nth-child(2) .v')) == 4000 and num(pg.inner_text('.layer:last-child .two .k:nth-child(1) .v')) == 0 and 'You owe Lender Ali' in txt and num(pg.inner_text('.layer:last-child .note div')) == 4000 and 'Tea money for Ali' in txt,
       tag + ': the person’s page: you owe ৳4,000 (the loan) — the ৳300 is listed, and is not money he owes back'); shot('23-person-loan')
    pg.click('.layer:last-child .row[data-a=loan]'); pg.wait_for_timeout(100); ok(pg.is_visible('.layer:last-child [data-type=loan_repay_paid]'), tag + ': tapping the loan there opens it, with “Record repayment”'); pg.click('.layer:last-child .xbtn'); pg.click('.layer:last-child .xbtn')

    # --- build 12 · Allocate: one payment to someone you owe ৳2,000 on credit AND a ৳1,000 loan — ৳5,000 paid, the user says where it goes
    mb = J("const p = A.addPerson({ name: 'Mistri Babu' }).id, hh = S.list('cat').find(c => c.name === 'Household').id; A.addEntry({ type: 'credit_purchase', date: U.today(), amount: 2000, person: p, paid: 0, cat: hh, desc: 'Tiles on credit' }); const loan = A.addLoan({ name: 'Mistri loan', type: 'received', person: p, amount: 1000, acc: acc('Cash'), date: U.today() }).id; return { p, loan };")
    nav('expense'); pg.click('.chip[data-p=all]'); x1 = kpi('Total expense')
    open_add('Expense'); typ('make_payment'); ok(not pg.is_visible(al % 'alloc'), tag + ': “Allocate” is not shown before a person is chosen'); pick('person', 'Mistri Babu'); pg.wait_for_timeout(80)
    ok(pg.is_visible(al % 'alloc') and not pg.is_checked('.layer:last-child [data-k=alloc]') and '2,000' in pg.inner_text(al % 'alloc') and not pg.is_visible(al % 'al_d0'), tag + ': with the person chosen the tick box appears, not ticked: “taken off the dues (৳2,000); anything more is a plain payment. A loan is not repaid.”')
    fill('amount', '5000'); pg.check('.layer:last-child [data-k=alloc]'); pg.wait_for_timeout(80)
    ok(alv('al_d0') == '2000' and alv('al_l0') == '' and alv('al_new') == '3000' and '2,000 open' in pg.inner_text(al % 'al_d0') and '1,000 left' in pg.inner_text(al % 'al_l0'), tag + ': ticked: ৳2,000 to the dues, nothing to the loan until the user types it, the rest (৳3,000) for new work')
    fill('al_l0', '1500'); ok(alv('al_new') == '1500', tag + ': typing the loan part changes “the rest” at once'); pick('acc', 'Cash'); save()
    ok('only ৳1,000 is left' in pg.inner_text('.layer:last-child .ferr'), tag + ': a loan cannot be given more than is left of it')
    fill('al_l0', '1000'); ok(alv('al_new') == '2000', tag + ': ৳2,000 dues + ৳1,000 loan + ৳2,000 new work = ৳5,000'); shot('26-allocate')
    pick('cat', 'Household'); fill('desc', 'Tiles, loan and fitting'); save()
    r = J("const p = '%s', o = L.owed(D().ppl[p]), tx = S.list('tx').filter(t => t.desc === 'Tiles, loan and fitting').sort((a, b) => a.type < b.type ? -1 : 1); return [tx.map(t => t.type + ' ' + Math.abs(t.amt)), new Set(tx.map(t => t.grp)).size, !!tx[0].grp, o.payDue, o.payLoan, o.net, D().loan['%s'].status]" % (mb['p'], mb['loan']))
    ok(r == [['expense 2000', 'loan_repay_paid 1000', 'make_payment 2000'], 1, True, 0, 0, 0, 'Settled'], tag + ': saved as three entries of one payment — the dues cleared, the loan repaid by the ৳1,000 the user gave it, ৳2,000 an expense')
    nav('expense'); ok(abs(kpi('Total expense') - (x1 + 2000)) < 0.01, tag + ': Expense rises by the ৳2,000 of new work only (the বাকি was counted when bought; a loan repayment is not an expense)')
    nav('entries'); pg.click('.chip[data-p=all]'); pg.fill('[data-i=fQ]', 'Tiles, loan and fitting'); pg.wait_for_timeout(120); ok(pg.locator('#main .row').count() == 3, tag + ': Entries lists the three parts')
    pg.click('#main .row >> nth=0'); pg.wait_for_timeout(100); txt = pg.inner_text('.layer:last-child .sh-b'); ok('One payment of ৳5,000 — in ' in txt and ' parts' in txt and 'Loan Repayment Paid' in txt and 'Make Payment' in txt and 'this entry' in txt, tag + ': each part shows the whole payment and its other parts'); shot('27-allocated-entry'); pg.click('.layer:last-child .xbtn'); pg.fill('[data-i=fQ]', ''); pg.wait_for_timeout(80)
    # not ticked, a Make Payment is as before; ticked with nothing to the dues, the whole payment is for new work and the dues stay
    ts = J("const p = A.addPerson({ name: 'Tiles Shop' }).id; A.addEntry({ type: 'credit_purchase', date: U.today(), amount: 2000, person: p, paid: 0, cat: S.list('cat').find(c => c.name === 'Household').id, desc: 'More tiles' }); return p;")
    open_add('Expense'); typ('make_payment'); pick('person', 'Tiles Shop'); fill('amount', '800'); pick('acc', 'Cash'); fill('desc', 'Part of the tiles'); save()
    ok(J("return L.owed(D().ppl['%s']).payDue" % ts) == 1200, tag + ': not ticked, a Make Payment lowers the due as before (৳1,200 left)')
    open_add('Expense'); typ('make_payment'); pick('person', 'Tiles Shop'); fill('amount', '500'); pg.check('.layer:last-child [data-k=alloc]'); pg.wait_for_timeout(80); fill('al_d0', '0')
    ok(alv('al_new') == '500' and not pg.is_visible(al % 'al_l0'), tag + ': someone you owe, paid for NEW work: tick Allocate, put 0 to the dues — the ৳500 is “the rest”'); pick('acc', 'Cash'); pick('cat', 'Household'); fill('desc', 'Fitting work'); save()
    r = J("const o = L.owed(D().ppl['%s']), t = S.list('tx').find(x => x.desc === 'Fitting work'); return [t.type, t.person, o.payDue, !!t.grp]" % ts)
    ok(r == ['expense', ts, 1200, False], tag + ': saved as one Expense with the person; the ৳1,200 due is untouched')
    nav('people'); pg.click('#main .row:has-text("Tiles Shop") >> nth=0'); pg.wait_for_timeout(100); txt = pg.inner_text('.layer:last-child .sh-b')
    ok('Fitting work' in txt and 'Part of the tiles' in txt and num(pg.inner_text('.layer:last-child .two .k:nth-child(2) .v')) == 1200, tag + ': his statement lists both; Payable ৳1,200'); pg.click('.layer:last-child .xbtn')
    # Allocate and projects: a due booked for a project is paid for that project; the Project box is for the new work
    pc = J("const p = A.addPerson({ name: 'Project Mason' }).id, pj = (S.list('prj').find(x => x.name === 'Allocate House') || { id: A.addProject({ name: 'Allocate House' }).id }).id, c = n => S.list('cat').find(x => x.name === n && x.type === 'expense').id; A.addEntry({ type: 'credit_purchase', date: U.today(), amount: 2000, person: p, paid: 0, cat: c('Project Expense'), prj: pj, desc: 'Bricks for the house' }); A.addEntry({ type: 'credit_purchase', date: U.today(), amount: 500, person: p, paid: 0, cat: c('Household'), desc: 'Own repair' }); const T = () => { const x = L.projectTotals(S.S.B, D(), '0000-01-01', '9999-12-31')[pj]; return x ? x.cost : 0; }; return { p, pj, cost: T() };")
    nav('expense'); pg.click('.chip[data-p=all]'); x2 = kpi('Total expense')
    open_add('Expense'); typ('make_payment'); pick('person', 'Project Mason'); fill('amount', '4000'); pg.check('.layer:last-child [data-k=alloc]'); pg.wait_for_timeout(80)
    l0, l1 = pg.inner_text(al % 'al_d0'), pg.inner_text(al % 'al_d1')
    ok('no project' in l0 and '500 open' in l0 and 'Allocate House (project)' in l1 and '2,000 open' in l1 and alv('al_d0') == '500' and alv('al_d1') == '2000' and alv('al_new') == '1500', tag + ': Allocate lists the dues by project: no project ৳500, the project ৳2,000 — the rest ৳1,500')
    opened('prj'); pg.wait_for_timeout(60); ok('Project of the rest' in pg.inner_text(al % 'prj') and 'its own project' in pg.inner_text(al % 'prj'), tag + ': the Project box is then for the rest only'); shot('28-allocate-project')
    pick('prj', 'Allocate House'); pick('acc', 'Cash'); pick('cat', 'Project Expense'); fill('desc', 'Mason paid'); save()
    r = J("const tx = S.list('tx').filter(t => t.desc === 'Mason paid').map(t => t.type + ' ' + Math.abs(t.amt) + ' ' + (t.prj === '%s' ? 'house' : t.prj ? 'other' : 'none')).sort(), x = L.projectTotals(S.S.B, D(), '0000-01-01', '9999-12-31')['%s']; return [tx, x.cost - %s, L.owed(D().ppl['%s']).payDue]" % (pc['pj'], pc['pj'], pc['cost'], pc['p']))
    ok(r == [['expense 1500 house', 'make_payment 2000 house', 'make_payment 500 none'], 1500, 0], tag + ': saved for the right projects — the project’s due paid for the project, the own due for none, the new work a project expense: the project’s cost rises by the ৳1,500 only')
    nav('expense'); ok(abs(kpi('Total expense') - x2) < 0.01, tag + ': and nothing is counted twice in your own Expense (the ৳500 was counted when it was bought)')

    # --- build 14 · the rest of an allocated payment goes where the user says: an expense with its own category, an advance, a new loan
    rb = J("const p = A.addPerson({ name: 'Rest Babu' }).id; A.addEntry({ type: 'credit_purchase', date: U.today(), amount: 1000, person: p, paid: 0, cat: S.list('cat').find(c => c.name === 'Household').id, desc: 'Sand on credit' }); return p;")
    sel = lambda k, val: (pg.select_option('.layer:last-child [data-k=%s]' % k, val), pg.wait_for_timeout(80))
    open_add('Expense'); typ('make_payment'); pick('person', 'Rest Babu'); fill('amount', '900'); pick('cat', 'Household'); pg.check('.layer:last-child [data-k=alloc]'); pg.wait_for_timeout(80); fill('al_d0', '300')
    ok([o.strip() for o in pg.locator('.layer:last-child [data-k=al_kind] option').all_inner_texts()] == ['Expense — new work or service', 'Advance payment', 'A loan to Rest Babu'] and alv('al_kind') == 'exp' and alv('al_new') == '600', tag + ': “The rest goes to” is chosen by the user: an expense, an advance, or a loan to him')
    ok(pg.is_visible(al % 'al_cat') and pg.input_value('.layer:last-child [data-pk=al_cat] input') == 'Household' and 'Category of the dues payment' in pg.inner_text(al % 'cat'), tag + ': the rest has a category of its own (it starts with the one already chosen)')
    pick('al_cat', 'Food'); pick('acc', 'Cash'); fill('desc', 'Rest as expense'); shot('29-rest-manual'); save()
    r = J("const c = id => (S.get('cat', id) || {}).name || ''; return S.list('tx').filter(t => t.desc === 'Rest as expense').map(t => t.type + ' ' + Math.abs(t.amt) + ' ' + c(t.cat)).sort()")
    ok(r == ['expense 600 Food', 'make_payment 300 Household'], tag + ': saved: ৳300 to the dues, the rest an Expense under the category chosen for it (Food)')
    open_add('Expense'); typ('make_payment'); pick('person', 'Rest Babu'); fill('amount', '500'); pg.check('.layer:last-child [data-k=alloc]'); pg.wait_for_timeout(80); fill('al_d0', '200'); sel('al_kind', 'adv'); pick('al_cat', 'Household'); pick('acc', 'Cash'); fill('desc', 'Rest as advance'); save()
    ok(J("return S.list('tx').filter(t => t.desc === 'Rest as advance').map(t => t.type + ' ' + Math.abs(t.amt)).sort()") == ['advance_payment 300', 'make_payment 200'], tag + ': …or an Advance Payment')
    open_add('Expense'); typ('make_payment'); pick('person', 'Rest Babu'); fill('amount', '900'); pg.check('.layer:last-child [data-k=alloc]'); pg.wait_for_timeout(80); sel('al_kind', 'loan')
    ok(alv('al_d0') == '500' and alv('al_new') == '400' and pg.is_visible(al % 'al_lname') and not pg.is_visible(al % 'al_cat') and not pg.is_visible(al % 'prj'), tag + ': …or a loan to him: it asks the loan’s name (no category, no project)')
    fill('al_lname', 'Extra to Babu'); pick('acc', 'Cash'); fill('desc', 'Rest as loan'); save()
    r = J("const o = L.owed(D().ppl['%s']), l = S.list('loan').find(x => x.name === 'Extra to Babu'); return [o.payDue, o.recvLoan, o.net, l.amount, l.type, D().loan[l.id].status]" % rb)
    ok(r == [0, 400, 400, 400, 'given', 'Active'], tag + ': the dues are cleared and the ৳400 is a loan he owes — a loan because the user said so')

    # --- build 14 · Set off: what he owes you is reduced by what you owe him (dues and loans), no money moves
    az = J("const p = A.addPerson({ name: 'Azad Vai' }).id, dhar = A.addLoan({ name: 'Dhar', type: 'given', person: p, amount: 1000, acc: acc('Cash'), date: '2026-01-05' }).id; A.addEntry({ type: 'credit_purchase', date: '2026-02-01', amount: 1450, person: p, paid: 0, cat: S.list('cat').find(c => c.name === 'Household').id, desc: 'Old dues' }); const ful = A.addLoan({ name: 'Ful', type: 'received', person: p, amount: 500, acc: acc('Cash'), date: U.today() }).id; return { p, dhar, ful, cash: D().acc[acc('Cash')] };")
    nav('dashboard'); pg.click('.chip[data-p=all]'); paid1 = kpi('Paid'); rec1 = kpi('Received'); nav('expense'); pg.click('.chip[data-p=all]'); x3 = kpi('Total expense')
    so = '.layer:last-child [data-f=%s]'
    open_add('Expense'); typ('make_payment'); pick('person', 'Azad Vai'); pg.wait_for_timeout(80)
    ok(pg.is_visible('.layer:last-child [data-fa=setoff]') and 'reduce what Azad Vai owes you' in pg.inner_text('.layer:last-child [data-fa=setoff]'), tag + ': in the entry form, someone who owes you and whom you owe: a button “Set off — reduce what he owes you by what you owe (no cash)”')
    pg.click('.layer:last-child [data-fa=setoff]'); pg.wait_for_timeout(150)
    ok(pg.inner_text('.layer:last-child h2') == 'Set off with Azad Vai' and alv('amount') == '1000' and 'At most ৳1,000' in pg.inner_text(so % 'amount'), tag + ': it opens the set-off: the most that can be set off is filled in (৳1,000)')
    ok('Loan I gave — Dhar' in pg.inner_text(so % 'r0') and alv('r0') == '1000' and 'Dues I owe' in pg.inner_text(so % 'p0') and '1,450 open' in pg.inner_text(so % 'p0') and alv('p0') == '1000' and 'Loan I took — Ful' in pg.inner_text(so % 'p1') and alv('p1') == '',
       tag + ': both sides are listed — his loan; my dues (older) and my loan (recent) — filled oldest first: ৳1,000 off the dues')
    ok('owes you ৳0' in pg.inner_text(so % 'sum') and 'you owe ৳950' in pg.inner_text(so % 'sum'), tag + ': it says what will be left: he owes ৳0, you owe ৳950'); shot('30-setoff')
    fill('p1', '400'); ok('too much' in pg.inner_text(so % 'sum'), tag + ': the user can place it differently; the form says when the sides do not add up'); save(); ok('add up to' in pg.inner_text('.layer:last-child .ferr'), tag + ': …and does not save then')
    fill('p0', '500'); fill('p1', '500'); ok('you owe ৳950' in pg.inner_text(so % 'sum'), tag + ': ৳500 off the dues + ৳500 off the recent loan is fine too'); fill('p0', '1000'); fill('p1', '0'); save(); pg.wait_for_timeout(200)
    ok(pg.inner_text('.layer:last-child h2') == 'Add Entry' and 'owes you ৳0' in pg.inner_text(al % 'pinfo') and 'you owe ৳950' in pg.inner_text(al % 'pinfo') and pg.locator('.layer:last-child [data-fa=setoff]').count() == 0, tag + ': back in the entry form the figures are the new ones (he owes ৳0, you owe ৳950)')
    pg.click('.layer:last-child .xbtn')
    r = J("const o = L.owed(D().ppl['%s']); return [o.recv, o.pay, o.payDue, o.payLoan, D().loan['%s'].status, D().loan['%s'].paid, D().acc[acc('Cash')] === %s]" % (az['p'], az['dhar'], az['ful'], az['cash']))
    ok(r == [0, 950, 450, 500, 'Settled', 0, True], tag + ': his loan is repaid, my dues are ৳450, my loan ৳500 — and the cash is untouched')
    nav('dashboard'); ok(abs(kpi('Paid') - paid1) < 0.01 and abs(kpi('Received') - rec1) < 0.01, tag + ': nothing is added to Received or Paid'); nav('expense'); ok(abs(kpi('Total expense') - x3) < 0.01, tag + ': and nothing to Expense')
    nav('entries'); pg.click('.chip[data-p=all]'); pg.fill('[data-i=fQ]', 'Set-off with Azad'); pg.wait_for_timeout(120); ok(pg.locator('#main .row').count() == 2 and pg.locator('#main .row .tag:has-text("Set-off · no cash")').count() == 2, tag + ': Entries lists its two parts, marked “Set-off · no cash”')
    pg.click('#main .row >> nth=0'); pg.wait_for_timeout(100); txt = pg.inner_text('.layer:last-child .sh-b'); ok('Set-off of ৳1,000 — no money moved' in txt and 'Paid by' in txt, tag + ': each part shows the whole set-off')
    pg.click('.layer:last-child [data-a=editEntry]'); pg.wait_for_timeout(120); ok(pg.inner_text('.layer:last-child h2') == 'Edit Set-off', tag + ': Edit changes its date and note (on all parts)'); pg.click('.layer:last-child .xbtn')
    pg.click('.layer:last-child [data-a=reverse]'); ok('All its parts' in pg.inner_text('.dlg p'), tag + ': Reverse says all its parts go together'); pg.click('.dlg [data-x="1"]'); pg.wait_for_timeout(150); pg.click('.layer:last-child .xbtn'); pg.fill('[data-i=fQ]', ''); pg.wait_for_timeout(80)
    ok(J("const o = L.owed(D().ppl['%s']); return [o.recv, o.pay, D().loan['%s'].status]" % (az['p'], az['dhar'])) == [1000, 1950, 'Active'], tag + ': reversed whole: he owes ৳1,000 and you owe ৳1,950 again')
    # build 25 · the same set-off from the Dashboard: Quick Entry → Set-off (No Cash) lists who owes both ways
    nav('dashboard'); pg.click('#qt-entry'); pg.click('.qs .qm'); pg.wait_for_timeout(250); pg.click('.qs .q:has-text("Set-off (No Cash)")'); pg.wait_for_timeout(150)
    its = pg.locator('.layer:last-child .cl .it'); names = [x.split('\n')[0].strip() for x in its.all_inner_texts()]; mine = pg.locator('.layer:last-child .cl .it:has-text("Azad Vai")')
    ok(pg.inner_text('.layer:last-child h2') == 'Set off with …' and names == sorted(names) and mine.count() == 1 and 'Owes you ৳1,000 · you owe ৳1,950' in mine.inner_text(), tag + ': Quick Entry → Set-off lists who owes both ways, by name, with both figures (%s)' % ', '.join(names)); shot('31a-quick-setoff')
    mine.click(); pg.wait_for_timeout(150); ok(pg.inner_text('.layer:last-child h2') == 'Set off with Azad Vai' and alv('amount') == '1000' and pg.locator('#layers .layer').count() == 1, tag + ': picking him opens the set-off, the most (৳1,000) filled in')
    pg.click('.layer:last-child .xbtn'); pg.click('#qt-pages'); pg.wait_for_timeout(60)
    nav('people'); pg.click('#main .row:has-text("Azad Vai") >> nth=0'); pg.wait_for_timeout(100); ok(pg.is_visible('.layer:last-child [data-a=setoff]'), tag + ': the person’s page has “Set off” too'); pg.click('.layer:last-child [data-a=setoff]'); pg.wait_for_timeout(150)
    ok(pg.inner_text('.layer:last-child h2') == 'Set off with Azad Vai' and alv('amount') == '1000', tag + ': it opens the same set-off'); save(); pg.wait_for_timeout(200)
    ok(num(pg.inner_text('.layer:last-child .two .k:nth-child(1) .v')) == 0 and num(pg.inner_text('.layer:last-child .two .k:nth-child(2) .v')) == 950 and pg.locator('.layer:last-child [data-a=setoff]').count() == 0, tag + ': saved from there: Receivable ৳0, Payable ৳950'); shot('31-after-setoff'); pg.click('.layer:last-child .xbtn')

    # --- build 15 · Share: a person's account as a picture (what is owed, the open loans, the full statement)
    nav('people'); pg.click('#main .row:has-text("Azad Vai") >> nth=0'); pg.wait_for_timeout(100)
    ok(pg.is_visible('.layer:last-child [data-a=sharePerson]'), tag + ': a person’s page has a Share button'); pg.click('.layer:last-child [data-a=sharePerson]'); pg.wait_for_selector('.layer:last-child .shpic'); pg.wait_for_timeout(300)
    im = pg.evaluate("() => { const i = document.querySelector('.layer:last-child .shpic'); return [i.complete, i.naturalWidth, i.naturalHeight > 1200, document.querySelectorAll('.layer:last-child .shpic').length]; }")
    ok(pg.inner_text('.layer:last-child h2') == 'Share — Azad Vai' and im == [True, 1200, True, 1] and 'without the buttons' in pg.inner_text('.layer:last-child .sh-b'), tag + ': it shows the picture that will be sent: the page as it looks, without the buttons'); shot('32-share')
    sd = J("const Sh = await import('./js/share.js'); const d = Sh.statementData('%s'), r = x => x.title + '|' + x.tags.map(t => t.t).join(',') + '|' + x.amount + '|' + x.icon[0]; return [d.them, d.me, d.recv, d.pay, d.netText, d.loans.map(l => l.name + '|' + l.sub + '|' + l.left), d.rows.length, r(d.rows[0]), r(d.rows[d.rows.length - 1]), d.rows.every(x => /^\\d+ [A-Z][a-z]{2} \\d{4}$/.test(x.date))]" % az['p'])
    ok(sd[:6] == ['Azad Vai', 'Rahim', 0, 950, 'You owe Azad Vai (আপনার দেনা)', ['Ful|Loan you took|500']], tag + ': it holds what the page shows: Receivable ৳0, Payable ৳950, “You owe Azad Vai”, the open loan')
    ok(sd[6] == 5 and sd[7] == 'Set-off with Azad Vai|you owe ৳950|+৳1,000|pay' and sd[8] == 'Loan Given: Dhar|owes you ৳1,000|+৳1,000|loan' and sd[9], tag + ': …and the statement rows as on the page, the newest first: title, balance tag, amount, date and icon')
    with pg.expect_download() as dl: pg.click('.layer:last-child [data-a=shareSave]')
    ok(dl.value.suggested_filename.startswith('Statement Azad Vai ') and dl.value.suggested_filename.endswith('.png'), tag + ': “Save picture” saves it as a PNG named after the person')
    pg.click('.layer:last-child .xbtn'); pg.click('.layer:last-child .xbtn')
    lg = J("const p = A.addPerson({ name: 'Long Khata' }).id, c = S.list('cat').find(x => x.name === 'Household').id; for (let i = 0; i < 70; i++) A.addEntry({ type: 'credit_purchase', date: '2026-0' + (1 + i % 9) + '-' + String(1 + i % 27).padStart(2, '0'), amount: 100 + i, person: p, paid: 0, cat: c, desc: 'Goods ' + i }); const Sh = await import('./js/share.js'), r = await Sh.statementFiles(p); return [r.files.length, r.files.every(f => f.type === 'image/png' && f.size > 20000), r.files[0].name, r.d.rows.length];")
    ok(lg[0] == 3 and lg[1] and '(1)' in lg[2] and lg[3] == 70, tag + ': a long statement (70 entries) is split into 3 pictures')

    # --- build 10 · every entry can be edited, and its type changed
    def open_tx(text, nth=0):
        nav('entries'); pg.click('.chip[data-p=all]'); pg.fill('[data-i=fQ]', text); pg.wait_for_timeout(120); pg.click('#main .row:has-text("%s") >> nth=%d' % (text, nth)); pg.wait_for_timeout(100)
    def edit(): pg.click('.layer:last-child [data-a=editEntry]'); pg.wait_for_timeout(120)
    val = lambda k: pg.input_value('.layer:last-child [data-k=%s]' % k); pkv = lambda k: pg.input_value('.layer:last-child [data-pk=%s] input' % k)
    def done(reason='fix'): fill('reason', reason); save(); pg.wait_for_timeout(120)
    tid = J("return A.addTransfer({ date: U.today(), from: acc('Cash'), to: acc('bKash'), amount: 700, fee: 5, desc: 'Editable transfer' }).id")
    c0 = J("return [D().acc[acc('Cash')], D().acc[acc('bKash')]]")
    open_tx('Editable transfer'); ok(pg.is_visible('.layer:last-child [data-a=editEntry]'), tag + ': a transfer has an Edit button'); edit()
    ok(pg.inner_text('.layer:last-child h2') == 'Edit Entry' and typ_now() == 'transfer' and pkv('from') == 'Cash' and pkv('to') == 'bKash' and val('amount') == '700' and val('fee') == '5', tag + ': the form opens with the transfer as it is (from, to, amount, fee)'); shot('24-edit-transfer')
    fill('amount', '900'); done('wrong amount'); c1 = J("return [D().acc[acc('Cash')], D().acc[acc('bKash')]]")
    ok(abs(c1[0] - (c0[0] - 200)) < 0.01 and abs(c1[1] - (c0[1] + 200)) < 0.01 and 'Edit history' in pg.inner_text('.layer:last-child .sh-b'), tag + ': the edit is saved: both accounts follow, the history is kept')
    edit(); typ('expense'); ok('Was: Transfer' in pg.inner_text('.layer:last-child [data-f=kind]') and pkv('acc') == 'Cash', tag + ': the type can be changed — to Expense, and the account follows'); shot('25-edit-type')
    pick('cat', 'Food'); done('it was an expense'); c2 = J("return [D().acc[acc('Cash')], D().acc[acc('bKash')], S.S.B.tx['%s'].type, S.S.B.tx['%s'].id]" % (tid, tid))
    ok(abs(c2[0] - c1[0]) < 0.01 and abs(c2[1] - (c0[1] - 700)) < 0.01 and c2[2] == 'expense' and 'Transfer' in pg.inner_text('.layer:last-child .sh-b'), tag + ': saved as an expense — the same entry, bKash no longer gets the money, the old type is in its history')
    pg.click('.layer:last-child .xbtn')
    open_tx('Loan Received: Hand loan'); edit()
    ok(typ_now() == 'loan_received' and val('name') == 'Hand loan' and val('amount') == '5000' and pkv('person') == 'Lender Ali' and val('desc') == '', tag + ': a loan entry opens for editing with its name, amount and person')
    fill('name', 'Hand loan (Ali)'); fill('amount', '5500'); done('more was lent'); pg.click('.layer:last-child .xbtn')
    ok(J("const l = S.get('loan', '%s'); return [l.name, l.amount, D().loan[l.id].paid, S.list('tx').find(t => t.link === l.id && t.type === 'loan_received').desc]" % ids['loan']) == ['Hand loan (Ali)', 5500, 1000, 'Loan Received: Hand loan (Ali)'], tag + ': the loan and its entry are changed together (৳5,500, ৳1,000 repaid)')
    open_tx('Loan Repayment: Hand loan'); edit(); ok(typ_now() == 'loan_repay_paid' and val('link') == ids['loan'] and val('amount') == '1000', tag + ': a loan repayment opens for editing on its loan')
    fill('amount', '9000'); done(); ok('exceeds' in pg.inner_text('.layer:last-child .ferr'), tag + ': it cannot be more than the loan'); fill('amount', '1500'); save(); pg.wait_for_timeout(120); pg.click('.layer:last-child .xbtn')
    ok(J("return D().loan['%s'].paid" % ids['loan']) == 1500, tag + ': ৳1,500 repaid after the edit')
    J("A.addSaving('fdr', { name: 'Edit FDR', principal: 20000, acc: acc('Cash'), opened: U.today() }); const p = A.addPerson({ name: 'Net Co' }).id; A.addEntry({ type: 'add_receivable', date: U.today(), amount: 900, person: p }); A.addEntry({ type: 'add_payable', date: U.today(), amount: 500, person: p }); A.settleNet(p);")
    open_tx('New FDR: Edit FDR'); edit(); ok(typ_now() == 'new_fdr' and val('name') == 'Edit FDR' and val('amount') == '20000', tag + ': an FDR entry opens for editing'); fill('amount', '25000'); fill('bank', 'City'); done(); pg.click('.layer:last-child .xbtn')
    ok(J("const f = S.list('fdr').find(x => x.name === 'Edit FDR'); return [f.principal, f.bank, D().fdr[f.id].principal]") == [25000, 'City', 25000], tag + ': the FDR follows (৳25,000, bank City)')
    open_tx('Net Settlement with Net Co'); edit(); ok(pg.inner_text('.layer:last-child h2') == 'Edit Net Settlement' and val('amount') == '500', tag + ': a net settlement can be edited (amount, date, note)'); fill('amount', '200'); done(); pg.click('.layer:last-child .xbtn')
    ok(J("const p = S.list('ppl').find(x => x.name === 'Net Co'), o = L.owed(D().ppl[p.id]); return [o.recvDue, o.payDue]") == [700, 300], tag + ': ৳200 netted after the edit: ৳700 and ৳300 stay open')
    J("A.addEntry({ type: 'expense', date: U.today(), amount: 400, acc: acc('bKash'), desc: 'Fee parent', fee: 6 });")
    open_tx('Service Fee — Fee parent'); edit(); ok(pg.inner_text('.layer:last-child h2') == 'Edit Entry' and val('amount') == '400' and val('fee') == '6', tag + ': Edit on a service fee opens the entry it belongs to, where the fee is'); pg.click('.layer:last-child .xbtn'); pg.click('.layer:last-child .xbtn')
    pg.fill('[data-i=fQ]', ''); pg.wait_for_timeout(80)

    # --- build 16 · Share on every entry's page: a receipt of the entry
    rid = J("return A.addEntry({ type: 'make_payment', date: U.today(), amount: 1500, acc: acc('bKash'), person: '%s', desc: 'Receipt test payment', ref: 'TXN8K2', fee: 15, note: 'private note' }).id" % az['p'])
    open_tx('Receipt test payment'); ok(pg.is_visible('.layer:last-child [data-a=shareTx]'), tag + ': an entry’s page has “Share receipt”'); pg.click('.layer:last-child [data-a=shareTx]'); pg.wait_for_selector('.layer:last-child .shpic'); pg.wait_for_timeout(300)
    im = pg.evaluate("() => { const i = document.querySelector('.layer:last-child .shpic'); return [i.complete, i.naturalWidth]; }")
    ok(pg.inner_text('.layer:last-child h2') == 'Share receipt' and im == [True, 1440], tag + ': it shows the receipt picture'); shot('33-share-receipt')
    rd = J("const Sh = await import('./js/share.js'), d = Sh.docEntry('%s'); return [d.title, d.top[0].big, d.top[0].text, d.top[1].rows.map(r => r.k + ': ' + r.v), JSON.stringify(d).indexOf('private note') < 0]" % rid)
    ok(rd[0] == 'Payment to Azad Vai' and rd[1] == '৳1,500' and rd[2] == 'Receipt test payment' and rd[3] == ['Date: ' + pg.evaluate("() => { const d = new Date(); return d.getDate() + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()] + ' ' + d.getFullYear(); }"), 'For: Receipt test payment', 'Type: Payment to Azad Vai', 'To: Azad Vai', 'From: Rahim', 'Paid from: bKash', 'Service fee: ৳15', 'Reference: TXN8K2'] and rd[4],
       tag + ': the receipt: date, what for, who paid whom, the account, the fee and the reference — and not the private note')
    with pg.expect_download() as dl: pg.click('.layer:last-child [data-a=shareSave]')
    ok(dl.value.suggested_filename.startswith('Receipt Receipt test payment') and dl.value.suggested_filename.endswith('.png'), tag + ': “Save picture” saves the receipt'); pg.click('.layer:last-child .xbtn'); pg.click('.layer:last-child .xbtn')
    kinds = J("const Sh = await import('./js/share.js'); const out = []; for (const t of S.list('tx')) { try { const d = Sh.docEntry(t.id); if (!d) continue; const f = await Sh.docFiles(d); if (!(f.length === 1 && f[0].size > 8000)) out.push(t.type + ' ' + t.id); } catch (e) { out.push(t.type + ': ' + e.message); } if (out.length > 4) break; } return [out, S.list('tx').length, new Set(S.list('tx').map(t => t.type)).size];")
    ok(kinds[0] == [] and kinds[1] > 60 and kinds[2] >= 15, tag + ': a receipt can be made of every entry in the book (%d entries of %d types)' % (kinds[1], kinds[2]))
    pg.fill('[data-i=fQ]', ''); pg.wait_for_timeout(80)

    # --- build 20 · group A of the QC (payments and dues, extra money, deposits, investments, hidden accounts, shopping history)
    L1 = '.layer:last-child '; close = lambda: (pg.click(L1 + '.xbtn'), pg.wait_for_timeout(80))
    allT = lambda: J("const s = L.periodSummary(S.S.B, D(), '0000-01-01', '9999-12-31'), b = L.balances(S.S.B, D()); return { inc: s.inc, exp: s.exp, nw: b.netWorth }")
    find = lambda text: (nav('entries'), pg.click('.chip[data-p=all]'), pg.fill('[data-i=fQ]', text), pg.wait_for_timeout(150), pg.click('#main .row.tx:has-text("%s") >> nth=0' % text), pg.wait_for_timeout(120))
    q = J("const P = n => A.addPerson({ name: n }).id, c = n => S.list('cat').find(x => x.name === n && !x.parent).id, T = U.today(), pj = A.addProject({ name: 'QC project' }).id; const mason = P('QC Mason'), cust = P('QC Customer'), late = P('QC Late'); A.addEntry({ type: 'credit_purchase', date: T, amount: 2000, paid: 0, person: mason, cat: c('Project Expense'), prj: pj, desc: 'QC bricks' }); A.addEntry({ type: 'add_receivable', date: T, amount: 300, person: cust, desc: 'QC due' }); A.addEntry({ type: 'credit_purchase', date: T, amount: 500, paid: 0, person: late, cat: c('Food'), desc: 'QC late rice' }); return { pj, mason, cust, late, T, cost: (L.projectTotals(S.S.B, D(), '0000-01-01', '9999-12-31')[pj] || {}).cost }")
    # A1 — a project's due paid with a plain Make Payment (no project chosen): counted once
    a0 = allT(); open_add('Expense'); typ('make_payment'); fill('amount', '2000'); pick('acc', 'Cash'); pick('person', 'QC Mason'); fill('desc', 'QC pay bricks')
    ok(not pg.is_checked(L1 + '[data-k=alloc]') and 'taken off the dues (৳2,000)' in pg.inner_text(L1 + '[data-f=alloc] .hint'), tag + ': A1 · a payment of exactly the dues is a plain payment — Allocate stays a choice'); save()
    a1 = allT(); ok(abs(a1['exp'] - a0['exp']) < 0.01 and abs(a1['inc'] - a0['inc']) < 0.01 and J("return (L.projectTotals(S.S.B, D(), '0000-01-01', '9999-12-31')['%s']).cost" % q['pj']) == q['cost'] and J("return L.owed(D().ppl['%s']).payDue" % q['mason']) == 0,
       tag + ': A1 · it clears the project’s due and is not counted a second time — neither as your expense nor as a project cost')
    find('QC pay bricks'); ok('Cleared dues · QC project' in pg.inner_text(L1 + '.sh-b'), tag + ': A1 · the entry’s page says which dues it cleared'); close()
    # A2 — a payment cannot clear a due booked after its date: the form says so and asks where the money goes
    yday = J("const d = new Date(); d.setDate(d.getDate() - 1); return U.ymd(d)")
    open_add('Expense'); typ('make_payment'); pick('acc', 'Cash'); pick('person', 'QC Late'); fill('date', yday); fill('amount', '500'); pg.wait_for_timeout(100); hint = pg.inner_text(L1 + '[data-f=alloc] .hint')
    ok(pg.is_checked(L1 + '[data-k=alloc]') and 'booked after this date' in hint and num(pg.input_value(L1 + '[data-k=al_new]')) == 500, tag + ': A2 · dated the day before the purchase on credit, the payment cannot clear it: the ৳500 is extra money to allocate')
    fill('date', q['T']); pg.wait_for_timeout(120); ok(not pg.is_checked(L1 + '[data-k=alloc]') and not pg.is_visible(L1 + '[data-k=al_kind]'), tag + ': A2 · dated today it simply pays the due — the tick the form made goes away'); close()
    J("A.addEntry({ type: 'make_payment', date: '%s', amount: 500, acc: acc('Cash'), person: '%s', desc: 'QC early payment' })" % (yday, q['late']))
    ok(J("const o = L.owed(D().ppl['%s']); return [o.payDue, o.overPaid]" % q['late']) == [500, 500], tag + ': A2 · a payment saved before the due leaves the due open (you still owe ৳500)')
    # A3 + A4 — he owes ৳300 and pays ৳1,000: the extra is allocated (here: income), and the typed due is income when received
    a0 = allT(); open_add('Expense'); typ('receive_payment'); fill('amount', '1000'); pick('acc', 'Cash'); pick('person', 'QC Customer'); fill('desc', 'QC customer pays'); pg.wait_for_timeout(100)
    ok(pg.is_checked(L1 + '[data-k=alloc]') and num(pg.input_value(L1 + '[data-k=al_d0]')) == 300 and num(pg.input_value(L1 + '[data-k=al_new]')) == 700 and 'more than the dues' in pg.inner_text(L1 + '[data-f=alloc] .hint'),
       tag + ': A3 · he owes ৳300 and pays ৳1,000: ৳300 goes to the due, and the form asks where the other ৳700 goes')
    ok([o.strip() for o in pg.locator(L1 + '[data-k=al_kind] option').all_inner_texts()] == ['Income — new sale or work', 'Payment on account (advance)', 'A loan from QC Customer'], tag + ': A3 · the choices for money received: income, on account, or a loan from him')
    save(); a1 = allT(); o = J("const o = L.owed(D().ppl['%s']); return [o.recvDue, o.payDue, o.net]" % q['cust'])
    ok(abs(a1['inc'] - a0['inc'] - 1000) < 0.01 and abs(a1['nw'] - a0['nw'] - 700) < 0.01 and o == [0, 0, 0], tag + ': A3 + A4 · ৳1,000 is income (the ৳300 due now that it is received, and the ৳700), nothing is owed either way')
    nav('income'); pg.click('.chip[data-p=all]'); pg.wait_for_timeout(100); txt = pg.inner_text('#main')
    ok('Payments received' in txt and 'QC customer pays' in txt and abs(kpi('Net income') - a1['inc']) < 0.01, tag + ': A4 · the Income page lists it (“Payments received”) and its total is the Dashboard’s')
    # A5 — a deposit that gives back more than was put in: the profit is income
    J("const id = A.addSaving('dep', { name: 'QC DPS', principal: 1000, acc: acc('Cash'), opened: U.today() }).id; A.withdrawSaving(id, { amount: 1200, acc: acc('Cash'), date: U.today(), desc: 'QC DPS closed' }); const id2 = A.addSaving('fdr', { name: 'QC FDR', principal: 1000, acc: acc('Cash'), opened: U.today() }).id; A.withdrawSaving(id2, { amount: 900, acc: acc('Cash'), date: U.today(), desc: 'QC FDR broken' });")
    a2 = allT(); ok(abs(a2['inc'] - a1['inc'] - 200) < 0.01 and abs(a2['exp'] - a1['exp'] - 100) < 0.01 and abs(a2['nw'] - a1['nw'] - 100) < 0.01, tag + ': A5 · ৳1,200 back from a ৳1,000 deposit is ৳200 income; ৳900 back from a ৳1,000 FDR is a ৳100 expense')
    find('QC DPS closed'); ok('Profit — counted as income' in pg.inner_text(L1 + '.sh-b'), tag + ': A5 · the withdrawal’s page shows the principal and the profit'); close()
    nav('expense'); pg.click('.chip[data-p=all]'); pg.wait_for_timeout(100); ok('Losses (deposit, investment)' in pg.inner_text('#main') and 'QC FDR broken' in pg.inner_text('#main') and abs(kpi('Total expense') - a2['exp']) < 0.01, tag + ': A5 · the loss is on the Expense page, and its total is the Dashboard’s')
    # A6 — an investment: more than the capital taken out is profit; closed with capital in it is a loss
    J("A.addInvestment({ name: 'QC land', capital: 5000 }); A.addInvestment({ name: 'QC shop share', capital: 4000 });")
    a2 = allT()
    nav('investments'); pg.click('#main [data-a=addEntry][data-type=capital_withdrawal]'); pg.wait_for_timeout(120); pick('inv', 'QC land'); fill('amount', '6000'); pick('acc', 'Cash'); fill('desc', 'QC land sold'); pg.wait_for_timeout(80); hint = pg.inner_text(L1 + '[data-f=inv] .hint')
    ok('Capital still in it: ৳5,000' in hint and '৳1,000 beyond it' in hint and 'profit' in hint, tag + ': A6 · taking out more than the capital: the form says the ৳1,000 beyond it will be counted as profit'); save()
    a3 = allT(); ok(abs(a3['inc'] - a2['inc'] - 1000) < 0.01 and abs(a3['nw'] - a2['nw'] - 1000) < 0.01 and J("const v = S.list('inv').find(x => x.name === 'QC land'); return [D().inv[v.id].cap, D().inv[v.id].profit]") == [0, 1000], tag + ': A6 · the capital stops at ৳0 and the ৳1,000 is profit (income)')
    pg.click('#main [data-a=editInv]:has-text("QC shop share")'); pg.wait_for_timeout(120); pg.click(L1 + '[data-f=st] .seg [data-v=Closed]'); pg.wait_for_timeout(80); hint = pg.inner_text(L1 + '[data-f=st] .hint')
    ok('৳4,000' in hint and 'still in it' in hint and 'loss' in hint, tag + ': A6 · closing an investment that still holds ৳4,000 warns that it will be counted as a loss'); save()
    a4 = allT(); ok('counted as a loss' in (pg.text_content('#toast') or '') and abs(a4['exp'] - a3['exp'] - 4000) < 0.01 and abs(a4['nw'] - a3['nw'] + 4000) < 0.01, tag + ': A6 · closed: net worth is ৳4,000 lower and the ৳4,000 is an expense — nothing vanishes unseen')
    ok('lost ৳4,000' in pg.inner_text('#main [data-a=editInv]:has-text("QC shop share")'), tag + ': A6 · the investment’s card says what was lost')
    nav('expense'); pg.click('.chip[data-p=all]'); pg.wait_for_timeout(100); row = '#main .row.tx:has-text("Closed with capital still in it — QC shop share")'
    ok(pg.locator(row).count() == 1 and abs(kpi('Total expense') - a4['exp']) < 0.01, tag + ': A6 · the loss is listed on the Expense page'); pg.click(row); pg.wait_for_timeout(120)
    ok('QC shop share' in pg.inner_text(L1 + '.sh-h') and 'Lost when it was closed' in pg.inner_text(L1 + '.sh-b'), tag + ': A6 · tapping it opens the investment'); pg.click(L1 + '[data-f=st] .seg [data-v=Active]'); save()
    ok(abs(allT()['exp'] - a3['exp']) < 0.01, tag + ': A6 · made Active again, the loss is taken away')
    # A7 — an account that still holds money cannot be hidden
    aid = J("return A.addAccount({ name: 'QC old bank', type: 'bank', balance: 7000 }).id"); a5 = allT()
    pg.evaluate("id => { const b = document.createElement('button'); b.dataset.a = 'editAcc'; b.dataset.id = id; b.id = 'qcEditAcc'; b.style.cssText = 'position:fixed;left:0;bottom:90px;z-index:99999'; b.textContent = 'e'; document.body.appendChild(b); }", aid)
    pg.click('#qcEditAcc'); pg.wait_for_timeout(120); pg.click(L1 + '[data-f=st] .seg [data-v=Inactive]'); pg.wait_for_timeout(80)
    ok('still holds' in pg.inner_text(L1 + '[data-f=st] .hint') and '7,000' in pg.inner_text(L1 + '[data-f=st] .hint'), tag + ': A7 · hiding an account that holds ৳7,000: the form says to move the money first'); save()
    ok(pg.is_visible(L1 + '.ferr') and 'still holds' in pg.inner_text(L1 + '.ferr') and J("return S.get('acc', '%s').st" % aid) == 'Active' and abs(allT()['nw'] - a5['nw']) < 0.01, tag + ': A7 · it is not saved: the account stays active and net worth is unchanged'); close()
    ok(J("A.addTransfer({ date: U.today(), from: '%s', to: acc('Cash'), amount: 7000 }); const r = A.updateMaster('acc', '%s', { st: 'Inactive' }), e = A.addEntry({ type: 'income', date: U.today(), amount: 5, acc: '%s' }); return [!!r.ok, /inactive/.test(e.error || '')]" % (aid, aid, aid)) == [True, True] and abs(allT()['nw'] - a5['nw']) < 0.01,
       tag + ': A7 · emptied by a transfer it can be hidden, and a hidden account takes no new entries')
    pg.evaluate("document.getElementById('qcEditAcc').remove()")
    # A8 — Shopping history follows the entries
    sb = J("const c = S.list('cat').find(x => x.name === 'Food' && !x.parent).id, it = ['QC rice', 'QC oil'].map((n, k) => { const x = A.shopAdd(n).item; A.shopUpdate(x.id, { price: 500 + k * 100, cat: c, checked: true }); return x.id; }); const b = A.shopCheckout({ itemIds: it, type: 'paid', date: U.today(), acc: acc('Cash') }, true).batchId; A.editEntry(S.get('shop', it[0]).txn, { type: 'expense', date: U.today(), amount: 900, acc: acc('Cash'), cat: c, desc: 'QC rice', reason: 'price was wrong' }); return { b, it }")
    nav('shopping'); pg.click('#main [data-a=shopHist]'); pg.wait_for_timeout(150); cardS = L1 + '.card:has-text("QC rice")'
    ok('৳1,500' in pg.inner_text(cardS + ' h3') and '৳900' in pg.inner_text(cardS + ' .row:has-text("QC rice")') and 'Edited' in pg.inner_text(cardS + ' .row:has-text("QC rice")') and 'follow the entries' in pg.inner_text(cardS), tag + ': A8 · an item’s entry edited from ৳500 to ৳900: the history shows ৳900 and the purchase total ৳1,500')
    J("A.reverseEntry(S.get('shop', '%s').txn)" % sb['it'][1]); pg.wait_for_timeout(200)
    ok('৳900' in pg.inner_text(cardS + ' h3') and 'Reversed' in pg.inner_text(cardS + ' .row:has-text("QC oil")') and '৳600' not in pg.inner_text(cardS + ' .row:has-text("QC oil")'), tag + ': A8 · the other item reversed: it is marked Reversed and left out of the total (৳900)')
    rc = J("const Sh = await import('./js/share.js'); const d = Sh.docShop('%s'); return [d.data.total, d.data.paid, d.table.rows.map(r => r[1].s).join('|')]" % sb['b'])
    ok(rc[0] == 900 and rc[1] == 900 and 'reversed — not in the total' in rc[2], tag + ': A8 · the shared receipt of that purchase says the same'); close()
    pg.fill('[data-i=fQ]', '') if pg.locator('[data-i=fQ]').count() else None

    # --- build 21 · the entry form: tick boxes, the kinds of a type, several accounts, several purposes; Gift & Donation; People tabs
    L1 = '.layer:last-child '; vis = lambda k: pg.is_visible(L1 + '[data-f=%s]' % k); close = lambda: (pg.click(L1 + '.xbtn'), pg.wait_for_timeout(80))
    box = lambda sel: pg.evaluate("s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }", L1 + sel)
    open_add('Expense'); fill('amount', '1000'); pg.wait_for_timeout(80)
    order = pg.evaluate("() => [...document.querySelectorAll('.layer:last-child .f')].filter(f => !f.hidden).map(f => f.dataset.f)")
    ok(order.index('feeOn') == order.index('amount') + 1 and order.index('onPerson') + 1 == order.index('onPrj') and order[-1] == 'onMore' and not vis('person') and not vis('prj') and not vis('ref') and not vis('note') and not vis('fee'),
       tag + ': the Service fee tick is right under the amount; person, project, reference and notes stay closed behind their ticks')
    p1, p2 = box('[data-f=onPerson] .chk'), box('[data-f=onPrj] .chk'); ok(abs((p1[1] + p1[3] / 2) - (p2[1] + p2[3] / 2)) < 1.5 and p1[0] < p2[0] and p1[0] + p1[2] <= p2[0], tag + ': “Person / organization” is at the left and “Project” at the right, in one row')
    al2 = pg.evaluate("() => [...document.querySelectorAll('.layer:last-child .fg .chk')].filter(c => c.offsetParent).map(c => { const i = c.querySelector('input').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(c.querySelector('span')); const t = r.getClientRects()[0]; return Math.abs((i.y + i.height / 2) - (t.y + t.height / 2)); })")
    ok(len(al2) >= 4 and max(al2) < 1.6 and pg.evaluate("() => getComputedStyle(document.querySelector('.layer:last-child [data-k=onPrj]')).borderRadius") == '50%', tag + ': every tick is a circle, level with the middle of its text (off by %.1f px at most)' % max(al2))
    pg.check(L1 + '[data-k=onPerson]'); pg.check(L1 + '[data-k=onPrj]'); pg.check(L1 + '[data-k=onMore]'); pg.check(L1 + '[data-k=feeOn]'); pg.wait_for_timeout(100)
    p1, p2 = box('[data-f=person]'), box('[data-f=prj]'); ok(vis('person') and vis('prj') and vis('ref') and vis('note') and vis('fee') and abs(p1[1] - p2[1]) < 1.5 and p1[0] < p2[0], tag + ': ticked, each opens its box — the person at the left of the project, in one row'); shot('40-form-ticks')
    pick('person', 'Karim Store'); pg.uncheck(L1 + '[data-k=onPerson]'); pg.wait_for_timeout(80); pg.check(L1 + '[data-k=onPerson]'); pg.wait_for_timeout(80)
    ok(pg.input_value(L1 + '[data-pk=person] input') == '', tag + ': taking the tick off empties what was behind it')
    pg.uncheck(L1 + '[data-k=onPerson]'); pg.click(L1 + '[data-seg=ek] [data-v=credit]'); pg.wait_for_timeout(100)
    ok(vis('person') and pg.is_checked(L1 + '[data-k=onPerson]') and pg.is_disabled(L1 + '[data-k=onPerson]') and vis('paid'), tag + ': bought on credit is about a person: the person box opens by itself and its tick is locked')
    pg.click(L1 + '[data-seg=ek] [data-v=paid]'); pg.wait_for_timeout(80); ok(not vis('person') and not pg.is_checked(L1 + '[data-k=onPerson]'), tag + ': back to “Paid now”, the tick the form made is taken off again')
    # several accounts: + adds a line, × removes it; the first account takes what is left
    for k in ('onPrj', 'onMore', 'feeOn'): pg.uncheck(L1 + '[data-k=%s]' % k)
    pick('acc', 'Cash'); pick('cat', 'Food'); fill('desc', 'QC two accounts'); pg.click(L1 + '[data-fa=addAcc]'); pg.wait_for_timeout(80); pick('ma_a1', 'bKash'); fill('ma_m1', '400'); pg.wait_for_timeout(80)
    ok('৳600' in pg.inner_text(L1 + '[data-f=acc] .hint') and 'from this account' in pg.inner_text(L1 + '[data-f=acc] .hint'), tag + ': + adds an account line; the first account takes what is left (৳600 of ৳1,000)'); shot('41-form-accounts')
    pg.click(L1 + '[data-fa=addAcc]'); pg.wait_for_timeout(60); ok(vis('ma_a2'), tag + ': + again adds a second line'); pg.click(L1 + '[data-fa=delAcc2]'); pg.wait_for_timeout(60); ok(not vis('ma_a2') and vis('ma_a1') and pg.input_value(L1 + '[data-k=ma_m1]') == '400', tag + ': × removes that line only')
    c0 = J("return [D().acc[acc('Cash')], D().acc[acc('bKash')]]"); save(); c1 = J("return [D().acc[acc('Cash')], D().acc[acc('bKash')]]")
    two = J("return S.list('tx').filter(t => t.desc === 'QC two accounts').map(t => [t.type, t.amt, S.get('acc', t.acc).name, !!t.grp]).sort((a, b) => a[1] - b[1])")
    ok('2 entries' in (pg.text_content('#toast') or '') and two == [['expense', -600, 'Cash', True], ['expense', -400, 'bKash', True]] and abs(c0[0] - c1[0] - 600) < 0.01 and abs(c0[1] - c1[1] - 400) < 0.01, tag + ': ৳1,000 paid from two accounts is saved as ৳600 from Cash and ৳400 from bKash, tied together')
    # several purposes: one payment = loan repayment + a new loan + a purchase
    pid = J("const p = A.addPerson({ name: 'QC Many' }).id; A.addLoan({ name: 'QC borrowed', type: 'received', person: p, amount: 3000, acc: acc('Cash'), date: U.today() }); return p")
    open_add('Expense'); typ('make_payment'); fill('amount', '10000'); pick('acc', 'Cash'); pick('person', 'QC Many'); fill('desc', 'QC many purposes'); pg.wait_for_timeout(100)
    ok(pg.is_checked(L1 + '[data-k=onPerson]') and pg.is_disabled(L1 + '[data-k=onPerson]'), tag + ': a payment is about a person: the person box is open from the start')
    fill('al_l0', '3000'); pg.click(L1 + '[data-fa=addRest]'); pg.wait_for_timeout(80); fill('ra1', '5000'); pg.select_option(L1 + '[data-k=rk1]', 'loan'); pg.wait_for_timeout(80)
    ok(num(pg.input_value(L1 + '[data-k=al_new]')) == 7000 and '৳2,000' in pg.inner_text(L1 + '[data-f=al_kind] .hint') and vis('rl1'), tag + ': + at “The rest goes to” adds a purpose: of the ৳7,000 rest, ৳5,000 is a new loan and ৳2,000 stays an expense'); shot('42-form-purposes')
    pg.click(L1 + '[data-fa=addAcc]'); pg.wait_for_timeout(60); pick('ma_a1', 'bKash'); fill('ma_m1', '5000'); save()
    parts = J("return S.list('tx').filter(t => t.grp && (t.desc === 'QC many purposes' || /QC borrowed|Loan to QC Many/.test(t.desc))).map(t => [t.type, t.amt, S.get('acc', t.acc).name]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])")
    ok(parts == [['expense', -2000, 'bKash'], ['loan_given', -5000, 'Cash'], ['loan_repay_paid', -3000, 'bKash']] and J("const o = L.standing(S.S.B, D(), '%s'); return [o.payLoan, o.recvLoan]" % pid) == [0, 5000],
       tag + ': ৳10,000 from two accounts = a ৳5,000 new loan from Cash (a loan comes whole from one account), and the ৳3,000 loan repayment + ৳2,000 expense from bKash — %s' % parts)
    # Gift & Donation
    a0 = allT(); open_add('Expense'); typ('gift'); pg.wait_for_timeout(80)
    ok([o.strip() for o in pg.locator(L1 + '[data-seg=gk] button').all_inner_texts()] == ['Sadaqah', 'Gift', 'Donation / Dan', 'Zakat', 'Other'], tag + ': the type “Gift & Donation” has its kinds: Sadaqah, Gift, Donation / Dan, Zakat, Other')
    pg.click(L1 + '[data-seg=gk] [data-v=zakat]'); fill('amount', '2500'); pick('acc', 'Cash'); pg.wait_for_timeout(60); ok('rebate' in pg.inner_text(L1 + '[data-f=gk] .hint'), tag + ': a Zakat: the form says it is an expense that the tax report offers for the rebate'); shot('43-form-gift'); save()
    a1 = allT(); g = J("const t = S.list('tx').filter(x => x.type === 'gift').pop(); return [t.gk, t.desc, t.amt]")
    ok(g == ['zakat', 'Zakat', -2500] and abs(a1['exp'] - a0['exp'] - 2500) < 0.01 and abs(a1['nw'] - a0['nw'] + 2500) < 0.01, tag + ': it is saved with its kind and counted as an expense')
    nav('expense'); pg.click('.chip[data-p=all]'); pg.wait_for_timeout(100); ok('Gift & Donation' in pg.inner_text('#main') and 'Zakat (Gift & Donation)' in pg.inner_text('#main'), tag + ': the Expense page lists it under “Gift & Donation”')
    tx = J("const T = await import('./js/taxreport.js'), y = +U.today().slice(0, 4) - (U.today().slice(5) < '07-01' ? 1 : 0); const c = T.taxCalc(S.S.B, D(), S.setting('tax') || {}, y); return c.don")
    ok(tx >= 2500, tag + ': the tax report counts it under “Zakat fund / donations” (৳%s)' % tx)
    # Debts & Credits: the balances are for everyone; only the list of people has tabs — Person, Business, Organization
    J("A.addPerson({ name: 'QC Traders Ltd', type: 'Business' }); A.addPerson({ name: 'QC Welfare Trust', type: 'Organization' }); const b = A.addPerson({ name: 'QC Owing Shop', type: 'Business' }).id; A.addEntry({ type: 'add_payable', date: U.today(), amount: 150, person: b })")
    nav('people'); pg.wait_for_timeout(100); pg.click('#pk-Individual'); pg.wait_for_timeout(100)
    tabs = [x.split('\n')[0].strip() for x in pg.locator('#main .qs.pt .qtab').all_inner_texts()]; top = pg.inner_text('#main > .card >> nth=0'); pan = lambda: pg.inner_text('#ppanel')
    ok(tabs == ['Person', 'Business', 'Organization'] and pg.evaluate("() => document.querySelector('#main .qs.pt').getBoundingClientRect().top > document.querySelector('#main > .card').getBoundingClientRect().bottom"), tag + ': the list of people, under the balances, has three tabs — Person, Business, Organization')
    ok('QC Owing Shop' in top and 'QC Many' in top, tag + ': the balances at the top are not split: a person and a business that owe or are owed are listed together')
    ok('QC Many' in pan() and 'QC Traders Ltd' not in pan() and 'QC Welfare Trust' not in pan(), tag + ': the Person tab lists persons only')
    pg.click('#pk-Business'); pg.wait_for_timeout(120); ok('QC Traders Ltd' in pan() and 'QC Owing Shop' in pan() and 'QC Many' not in pan() and 'QC Welfare Trust' not in pan() and pg.get_attribute('#pk-Business', 'aria-selected') == 'true' and 'QC Many' in pg.inner_text('#main > .card >> nth=0'), tag + ': the Business tab lists the businesses only — the balances above stay as they were'); shot('44-people-tabs')
    pg.click('#main [data-a=addPerson]'); pg.wait_for_timeout(100); ok('on' in (pg.get_attribute(L1 + '[data-seg=type] [data-v=Business]', 'class') or '') and [x.strip() for x in pg.locator(L1 + '[data-seg=type] button').all_inner_texts()] == ['Person', 'Business', 'Organization'], tag + ': “+ Business” opens the form with Business chosen; the type is Person, Business or Organization'); close()
    pg.click('#pk-Organization'); pg.wait_for_timeout(120); ok('QC Welfare Trust' in pan() and 'QC Traders Ltd' not in pan() and 'QC Many' not in pan(), tag + ': the Organization tab lists the organizations only')
    pg.click('#pk-Individual'); pg.wait_for_timeout(80)

    # --- Refresh: the button at the top, and pulling the page down. Build 27: a REAL refresh — the app is loaded again
    # from the start, comes back on the page that was open, and does not ask the PIN again
    def loaded_again(ms=6000):                 # the mark set in the old page is gone and the app is on screen again
        for _ in range(ms // 100):
            try:
                if pg.evaluate("!window.__old && !!document.getElementById('app') && !document.getElementById('app').hidden && !!document.querySelector('#main > *')"): return True
            except Exception: pass
            pg.wait_for_timeout(100)
        return False
    nav('entries'); pg.evaluate("window.scrollTo(0, 0)"); before = pg.text_content('#title'); n_tx = J("return Object.keys(S.S.B.tx).length")
    ok(pg.get_attribute('#sync', 'aria-label') == 'Refresh', tag + ': the button at the top is named Refresh')
    pg.evaluate("window.__old = 1"); pg.click('#sync'); ok(pg.evaluate("document.getElementById('sync').classList.contains('rf')"), tag + ': tapping Refresh turns the arrows while it works')
    ok(loaded_again(), tag + ': Refresh is a real refresh: the app is loaded again from the start')
    ok(pg.text_content('#title') == before and 'Refreshed' in (pg.text_content('#toast') or '') and not pg.evaluate("document.getElementById('sync').classList.contains('rf')") and not pg.is_visible('#gate'), tag + ': it comes back on the same page, says "Refreshed", and does not ask the PIN')
    ok(J("return Object.keys(S.S.B.tx).length") == n_tx and pg.evaluate("sessionStorage.getItem('dh_refresh')") is None, tag + ': the book is as it was (nothing lost), and the note for the reload is used up')
    pg.go_back(); pg.wait_for_timeout(150); ok(pg.text_content('#title') == 'Dashboard', tag + ': Back from there goes to the Dashboard'); nav('entries')
    SW = """async ([x0, y0, x1, y1]) => { const el = document.elementFromPoint(x0, y0), mk = (x, y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
      const fire = (type, x, y) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [mk(x, y)], changedTouches: [mk(x, y)] }));
      fire('touchstart', x0, y0); for (let i = 1; i <= 10; i++) { fire('touchmove', x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * i / 10); await new Promise(r => setTimeout(r, 10)); }
      const c = document.getElementById('ptr').className; fire('touchend', x1, y1); return c; }"""
    if mobile:
        pg.wait_for_timeout(1700); pg.evaluate("document.getElementById('toast').textContent = ''")
        pg.evaluate("window.__old = 1"); c = pg.evaluate(SW, [200, 300, 200, 520]); ok('go' in c, tag + ': pulling the page down shows the refresh mark, ready to let go')
        ok(loaded_again() and pg.text_content('#title') == before and 'Refreshed' in (pg.text_content('#toast') or '') and pg.evaluate("document.getElementById('ptr').className") == '', tag + ': letting go refreshes the same way: loaded again, same page, "Refreshed", the mark gone')
        pg.wait_for_timeout(1700); pg.evaluate("document.getElementById('toast').textContent = ''")
        c = pg.evaluate(SW, [200, 300, 200, 350]); pg.wait_for_timeout(500); ok('go' not in c and 'Refreshed' not in (pg.text_content('#toast') or ''), tag + ': a short pull does nothing')
        c = pg.evaluate(SW, [300, 300, 80, 320]); ok(c == '', tag + ': a sideways swipe is not a pull')
        open_add('Expense'); c = pg.evaluate(SW, [200, 200, 200, 420]); ok(c == '', tag + ': with a form open, pulling does not refresh'); pg.click('.layer:last-child .xbtn'); pg.wait_for_timeout(100)
        ok(pg.evaluate("getComputedStyle(document.body).overscrollBehaviorY") == 'contain', tag + ': the browser\'s own pull-to-reload is off (a short or accidental pull never reloads the app)')

    # --- Back button
    nav('people'); pg.go_back(); pg.wait_for_timeout(150); ok(pg.text_content('#title') != 'Debts & Credits', tag + ': Back leaves the page')
    open_add('Expense'); pg.go_back(); pg.wait_for_timeout(150); ok(pg.locator('#layers .layer').count() == 0, tag + ': Back closes an open form')
    b.close()

def offline(p):
    # the installed app with no internet: it must open and save
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']); ctx = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.goto(URL); pg.fill('#gName', 'Rahim'); pg.fill('#gPin', '12345'); pg.fill('#gPin2', '12345'); pg.click('[data-g=create]'); pg.wait_for_selector('#app:not([hidden])')
    pg.evaluate("navigator.serviceWorker.ready.then(() => 1)"); pg.wait_for_timeout(1500)
    ctx.set_offline(True); pg.reload(); pg.wait_for_selector('#app:not([hidden])', timeout=8000)
    ok(pg.text_content('#title') == 'Dashboard', 'no internet: the app still opens, straight to the Dashboard')
    pg.click('#tabs .plus'); pg.click('.addm [data-g=income]'); pg.fill('.layer:last-child [data-k=amount]', '777'); pg.click('.layer:last-child [data-pk=acc] .dd'); pg.click('.layer:last-child [data-pk=acc] .it:has-text("Cash")'); pg.click('.layer:last-child [data-go]'); pg.wait_for_timeout(200)
    pg.reload(); pg.wait_for_selector('#app:not([hidden])'); pg.click('#main .bal'); ok(num(pg.inner_text('.k:has(.l:text-is("Cash")) .v')) == 777, 'no internet: an entry is saved on the device and is there after reopening')
    for page in ['shopping', 'entries']: pg.click('#tabs [data-nav=%s]' % page)
    pg.click('#tabs [data-a=more]'); pg.click('.menu .btn:has-text("Income Tax")'); ok(pg.text_content('#title') == 'Income Tax', 'no internet: every page still opens')
    b.close()
def adjust(p):
    # build 24 · Adjustment: a minus amount, typed or with ±; an account may go below zero. In a book of its own.
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']); ctx = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, service_workers='block'); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.goto(URL); pg.fill('#gName', 'Rahim'); pg.fill('#gPin', '12345'); pg.fill('#gPin2', '12345'); pg.click('[data-g=create]'); pg.wait_for_selector('#app:not([hidden])')
    tag = 'adjustment'; L0 = '.layer:last-child '
    typ_now = lambda: pg.get_attribute(L0 + '[data-fa=pickKind]', 'data-type')
    def open_adj(): pg.click('#tabs .plus'); pg.click('.addm [data-g=adj]'); pg.wait_for_timeout(100)
    def fill(key, val): pg.fill(L0 + '[data-k=%s]' % key, str(val))
    def cash_acc(): pg.click(L0 + '[data-pk=acc] .dd'); pg.click(L0 + '[data-pk=acc] .it:has-text("Cash")')
    def save(): pg.click(L0 + '[data-go]'); pg.wait_for_timeout(200)
    cash = lambda: pg.evaluate("async () => { const S = await import('./js/store.js'); return S.getD().acc[S.list('acc').find(a => a.name === 'Cash').id] || 0; }")
    c24 = cash()
    open_adj(); ok(typ_now() == 'adjustment' and pg.is_visible(L0 + '[data-fa=flip]') and 'below zero' in pg.inner_text(L0 + '[data-f=amount] .hint'), tag + ': Adjustment has ± beside the amount and says a balance may go below zero')
    pg.click(L0 + '[data-fa=flip]'); pg.wait_for_timeout(60); ok(pg.input_value(L0 + '[data-k=amount]') == '' and 'Type the amount first' in pg.inner_text('#toast'), tag + ': ± with no amount asks for the amount')
    amt = int(abs(c24)) + 2500; fill('amount', str(amt)); pg.click(L0 + '[data-fa=flip]'); pg.wait_for_timeout(60)
    ok(pg.input_value(L0 + '[data-k=amount]') == str(-amt), tag + ': ± turns the amount into a minus (for a keypad without one)')
    pg.click(L0 + '[data-fa=flip]'); pg.wait_for_timeout(60); ok(pg.input_value(L0 + '[data-k=amount]') == str(amt), tag + ': and back to plus')
    pg.click(L0 + '[data-fa=flip]'); cash_acc(); fill('desc', 'Count correction b24'); save()
    ok(pg.locator('#layers .layer').count() == 0 and abs(cash() - (c24 - amt)) < 0.01 and c24 - amt < 0, tag + ': an adjustment bigger than the balance is saved — Cash is below zero (a negative balance is accepted)')
    open_adj(); fill('amount', str(amt)); cash_acc(); fill('desc', 'Count correction back b24'); save()
    ok(abs(cash() - c24) < 0.01, tag + ': a plus adjustment brings it back')
    open_adj(); pg.click(L0 + '[data-seg=type] [data-v=opening_balance]'); pg.wait_for_timeout(60); ok(typ_now() == 'opening_balance' and pg.is_visible(L0 + '[data-fa=flip]'), tag + ': Opening Balance is the second pill of Adjustment, with ± too')
    pg.click(L0 + '[data-fa=pickKind]'); pg.click('.addm [data-g=income]'); pg.wait_for_timeout(80); ok(typ_now() == 'income' and not pg.is_visible(L0 + '[data-fa=flip]'), tag + ': other types have no ±'); pg.click('.layer:last-child .xbtn')
    b.close()
with sync_playwright() as p:
    run(p, 390, 844, True)
    run(p, 1366, 768, False)
    run(p, 800, 900, False)
    offline(p)
    adjust(p)
bad = [e for e in errs if 'favicon' not in e]
ok(not bad, 'no errors in the browser console' + (': ' + ' | '.join(bad[:5]) if bad else ''))
print('\n%d checks, %d failed' % (n, fails)); sys.exit(1 if fails else 0)
