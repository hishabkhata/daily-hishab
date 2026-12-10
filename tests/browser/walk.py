# Daily Hishab — a real Chrome goes through the app like a user (device-only mode: no Google needed).
# Run:  python3 tests/browser/walk.py   (needs: pip install playwright; a local server on docs/ at :8765)
import sys, os, json, re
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
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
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
    def pick(key, text):                       # the search-or-pick box: open with ▼ and tap the item
        pg.click('.layer:last-child [data-pk=%s] .dd' % key); pg.click('.layer:last-child [data-pk=%s] .it:has-text("%s")' % (key, text))
    def fill(key, val): pg.fill('.layer:last-child [data-k=%s]' % key, str(val))
    def save(): pg.click('.layer:last-child [data-go]'); pg.wait_for_timeout(150)
    def open_add(kind):
        if compact: pg.click('#tabs .plus'); pg.click('.menu .btn:has-text("%s")' % kind)
        else:
            pg.click('#top [data-a=addEntry]')
            if kind != 'Expense': pg.select_option('.layer:last-child [data-k=type]', {'Income':'income','Transfer':'transfer'}[kind])
        pg.wait_for_timeout(100)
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
    open_add('Expense'); pg.check('.layer:last-child [data-k=credit]'); fill('amount', '3000'); fill('paid', '1000'); pick('acc', 'Cash'); pick('cat', 'Shopping')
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
    for qa in ['Expense', 'Income', 'Transfer', 'Payment', 'Pay Bill']:
        pg.click('.qa .q:has-text("%s")' % qa); pg.wait_for_timeout(60); good = pg.is_visible('.layer:last-child [data-k=amount]'); pg.click('.layer:last-child .xbtn')
        ok(good, tag + ': shortcut "%s" opens the entry form' % qa)
    pg.click('.qa .q:has-text("All pages")'); ok(pg.locator('.menu .btn').count() == 11, tag + ': shortcut "All pages" lists the pages'); pg.click('.layer:last-child .xbtn')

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
    pg.click('[data-a=shopHist]'); pg.wait_for_timeout(120); txt = pg.inner_text('.layer:last-child .sh-b'); ok('Food › Chal' in txt and 'Miniket, 5 kg bag' in txt, tag + ': Shopping history shows the item with its sub-category and its note')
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
    nav('settings'); pg.click('[data-a=curAdd]'); fill('code', 'eur'); fill('symbol', '€'); fill('name', 'Euro'); fill('rate', '130'); save(); ok('€ EUR' in pg.inner_text('#main'), tag + ': a currency is added')
    pg.click('[data-a=addUser]'); fill('name', 'Sumi'); fill('pin', '654321'); save(); ok('Sumi' in pg.inner_text('#main'), tag + ': a staff user with a 6-digit PIN is added'); shot('12-settings')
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
    ok(bh['y'] + bh['height'] <= bl['y'] + 0.5 and bl['x'] + bl['width'] <= br['x'] + 0.5 and 'Capital' in c.locator('.bl').inner_text() and 'ROI' in c.locator('.br').inner_text() and 'valuation' in pg.locator('.kw:has(.card.bc) > .kn').first.inner_text(), tag + ': an investment card: name on a coloured strip, amount at the left, details at the right, the note under the card'); noscroll('Investments')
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
    before = pg.inner_text('#main .hint >> nth=0'); left = pg.locator('[data-a=taxAssign]').count(); pg.click('[data-a=taxAssign]'); pg.wait_for_timeout(150)
    ok(pg.locator('[data-a=taxAssign]').count() == left - 1 and pg.inner_text('#main .hint >> nth=0') != before, tag + ': Assign puts a cost on the suggested project: one fewer in the list, and the taxable income changes'); noscroll('Income Tax with imported data')
    nav('expense'); pg.click('.chip[data-p=all]'); noscroll('Expense with imported data'); nav('entries'); pg.click('.chip[data-p=all]'); noscroll('Entries with imported data')

    # --- projects are kept apart: a project's cost is not an Expense, its income is not Income, its net profit is income
    row = lambda name: num(pg.inner_text('#incPrj .row:has-text("%s") .a' % name))
    nav('expense'); pg.click('.chip[data-p=all]'); exp0 = kpi('Total expense'); pc0 = kpi('Project costs'); txt = pg.inner_text('#main')
    ok('📁' not in pg.inner_text('#main .rows'), tag + ': no project entry is listed on the Expense page'); ok('not counted here' in txt, tag + ': the Expense page says project costs are not counted here'); shot('18-expense-projects')
    nav('income'); pg.click('.chip[data-p=all]'); inc0 = kpi('Net income'); pp0 = kpi('Project net profit'); int0 = row('Interior')
    ok(pg.locator('#incPrj .row').count() >= 1 and 'Project profit — Interior' in pg.inner_text('#main'), tag + ': the Income page lists each project with its net profit, and counts it in income')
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
    typ = lambda v: (pg.select_option('.layer:last-child [data-k=type]', v), pg.wait_for_timeout(80))
    nav('expense'); pg.click('.chip[data-p=all]'); e0 = kpi('Total expense'); pg.uncheck('[data-c=expOnCredit]'); pg.wait_for_timeout(80); p0 = kpi('Paid expense'); pg.check('[data-c=expOnCredit]'); pg.wait_for_timeout(80)
    open_add('Expense'); typ('pay_bill'); fill('amount', '1500'); pick('acc', 'Cash'); pick('cat', 'Utilities'); fill('desc', 'Electricity bill'); save()
    nav('expense'); txt = pg.inner_text('#main'); ok(abs(kpi('Total expense') - (e0 + 1500)) < 0.01 and 'Electricity bill' in txt and 'Payments & bills' in txt, tag + ': Pay Bill ৳1,500 (electricity) is counted and listed in Expense'); shot('21-expense-payments')
    open_add('Expense'); pg.check('.layer:last-child [data-k=credit]'); fill('amount', '3000'); fill('paid', '1000'); pick('acc', 'Cash'); pick('cat', 'Shopping')
    pg.click('.layer:last-child [data-pk=person] .dd'); pg.click('.layer:last-child [data-pk=person] .it.add'); pg.fill('.layer:last-child [data-k=name]', 'Bill Shop'); save(); fill('desc', 'Fan on credit'); save()
    nav('expense'); ok(abs(kpi('Total expense') - (e0 + 4500)) < 0.01, tag + ': a ৳3,000 purchase with ৳2,000 বাকি counts in full on the day it is bought')
    open_add('Expense'); typ('make_payment'); fill('amount', '2000'); pick('acc', 'Cash'); pick('person', 'Bill Shop'); fill('desc', 'Fan baki paid'); save()
    nav('expense'); ok(abs(kpi('Total expense') - (e0 + 4500)) < 0.01 and 'Fan baki paid' not in pg.inner_text('#main'), tag + ': paying that বাকি later (Make Payment ৳2,000) is NOT counted a second time')
    pg.uncheck('[data-c=expOnCredit]'); pg.wait_for_timeout(80)
    ok(abs(kpi('Paid expense') - (p0 + 4500)) < 0.01 and 'Fan baki paid' in pg.inner_text('#main'), tag + ': with the box unticked (only what was paid): ৳1,000 on the day + the ৳2,000 payment when it was paid')
    pg.check('[data-c=expOnCredit]'); pg.wait_for_timeout(80); noscroll('Expense with payments')
    nav('dashboard'); ok(abs(kpi('Expense') - (e0 + 4500)) < 0.01, tag + ': the Dashboard shows the same Expense')
    nav('payments'); pg.click('.chip[data-p=all]'); ok('Electricity bill' in pg.inner_text('#main') and 'Fan baki paid' in pg.inner_text('#main'), tag + ': both payments are still on the Payments page')

    # --- Back button
    nav('people'); pg.go_back(); pg.wait_for_timeout(150); ok(pg.text_content('#title') != 'Debts & Credits', tag + ': Back leaves the page')
    open_add('Expense'); pg.go_back(); pg.wait_for_timeout(150); ok(pg.locator('#layers .layer').count() == 0, tag + ': Back closes an open form')
    b.close()

def offline(p):
    # the installed app with no internet: it must open and save
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); ctx = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.goto(URL); pg.fill('#gName', 'Rahim'); pg.fill('#gPin', '12345'); pg.fill('#gPin2', '12345'); pg.click('[data-g=create]'); pg.wait_for_selector('#app:not([hidden])')
    pg.evaluate("navigator.serviceWorker.ready.then(() => 1)"); pg.wait_for_timeout(1500)
    ctx.set_offline(True); pg.reload(); pg.wait_for_selector('#app:not([hidden])', timeout=8000)
    ok(pg.text_content('#title') == 'Dashboard', 'no internet: the app still opens, straight to the Dashboard')
    pg.click('#tabs .plus'); pg.click('.menu .btn:has-text("Income")'); pg.fill('.layer:last-child [data-k=amount]', '777'); pg.click('.layer:last-child [data-pk=acc] .dd'); pg.click('.layer:last-child [data-pk=acc] .it:has-text("Cash")'); pg.click('.layer:last-child [data-go]'); pg.wait_for_timeout(200)
    pg.reload(); pg.wait_for_selector('#app:not([hidden])'); pg.click('#main .bal'); ok(num(pg.inner_text('.k:has(.l:text-is("Cash")) .v')) == 777, 'no internet: an entry is saved on the device and is there after reopening')
    for page in ['shopping', 'entries']: pg.click('#tabs [data-nav=%s]' % page)
    pg.click('#tabs [data-a=more]'); pg.click('.menu .btn:has-text("Income Tax")'); ok(pg.text_content('#title') == 'Income Tax', 'no internet: every page still opens')
    b.close()
with sync_playwright() as p:
    run(p, 390, 844, True)
    run(p, 1366, 768, False)
    run(p, 800, 900, False)
    offline(p)
bad = [e for e in errs if 'favicon' not in e]
ok(not bad, 'no errors in the browser console' + (': ' + ' | '.join(bad[:5]) if bad else ''))
print('\n%d checks, %d failed' % (n, fails)); sys.exit(1 if fails else 0)
