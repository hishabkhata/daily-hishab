# Daily Hishab — build 30, the entry form and interest:
#   · the currency is a dropdown at the right of the amount box, the same height; the amount box is lower than it was
#   · the types of an entry are one row that scrolls sideways, never two rows
#   · Gift & Donation: Sadaqah, Gift / Hadiah, Donation / Dan, Zakat — no "Other"
#   · Interest Received: of an FDR, a deposit or a bank account; "Transfer to Payable"; given away by a gift
# A real Chrome types into the real form (device-only mode: no Google needed).
# Run:  python3 tests/browser/form30.py   (needs: pip install playwright; a local server on docs/ at :8765)
import sys, os, re
CHROME = os.environ.get('DH_CHROME', '/usr/bin/google-chrome'); CHROME = CHROME if os.path.exists(CHROME) else None
from playwright.sync_api import sync_playwright
URL = os.environ.get('DH_URL', 'http://localhost:8765/')
SHOTS = os.environ.get('DH_SHOTS', '')
fails = 0; n = 0; errs = []
def ok(c, m):
    global fails, n; n += 1
    if not c: fails += 1
    print(('ok   ' if c else 'FAIL ') + m)

def run(p, width, height, mobile):
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=1, has_touch=mobile, is_mobile=mobile, service_workers='block')
    pg = ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    shot = lambda name: (pg.wait_for_timeout(400), pg.screenshot(path=os.path.join(SHOTS, name + ('-m' if mobile else '-pc') + '.png'))) if SHOTS else None
    tag = ('phone %d' % width) if mobile else ('PC %d' % width)
    compact = width < 1024
    PLUS = '#tabs .plus' if compact else '#top .hadd'
    L1 = '.layer:last-child '
    def pick(key, text):
        if not pg.is_visible(L1 + '[data-pk=%s] .ls' % key): pg.click(L1 + '[data-pk=%s] .dd' % key)
        pg.click(L1 + '[data-pk=%s] .it:has-text("%s")' % (key, text)); pg.wait_for_timeout(50)
    fill = lambda key, val: (pg.fill(L1 + '[data-k=%s]' % key, str(val)), pg.wait_for_timeout(40))
    save = lambda: (pg.click(L1 + '[data-go]'), pg.wait_for_timeout(200))
    close = lambda: (pg.click(L1 + '.xbtn'), pg.wait_for_timeout(100))
    open_add = lambda kind: (pg.click(PLUS), pg.click('.addm [data-g=%s]' % kind), pg.wait_for_timeout(420))      # the sheet has slid in: its boxes can be measured
    rows_of = lambda seg: pg.eval_on_selector_all(L1 + '[data-seg=%s] button' % seg, 'els => [els.length, new Set(els.map(e => Math.round(e.getBoundingClientRect().top))).size]')     # [buttons, rows]
    pill = lambda v: (pg.click(L1 + '[data-seg=type] [data-v=%s]' % v), pg.wait_for_timeout(100))
    vis = lambda k: pg.is_visible(L1 + '[data-f=%s]' % k)
    box = lambda sel: pg.locator(sel).bounding_box()
    err = lambda: (pg.text_content(L1 + '.ferr') or '').strip()
    J = lambda code: pg.evaluate("async () => { const A = await import('./js/actions.js'), S = await import('./js/store.js'), L = await import('./js/ledger.js'), U = await import('./js/util.js'); const acc = n => S.list('acc').find(a => a.name === n).id, cat = n => S.list('cat').find(c => c.name === n).id, D = () => S.getD(); " + code + " }")
    fig = lambda: J("const s = L.periodSummary(S.S.B, D(), '0000-01-01', '9999-12-31'), b = L.balances(S.S.B, D()); return { inc: s.inc, exp: s.exp, nw: b.netWorth, cash: D().acc[acc('Cash')], pay: D().intPay }")
    noscroll = lambda what: ok(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), '%s: %s has no sideways scroll' % (tag, what))
    def go(page):
        if page in ('Entries', 'Dashboard'): pg.click(('#tabs' if compact else '#snav') + ' [data-nav=%s]' % page.lower()); pg.wait_for_timeout(200); return
        if compact: pg.click('#tabs [data-a=more]'); pg.locator('.menu .btn', has_text=re.compile(r'(^|\s)' + page + '$')).click()
        else: pg.click('#snav [data-nav=%s]' % page.lower())
        pg.wait_for_timeout(150)

    pg.goto(URL); pg.wait_for_selector('#gName')
    pg.fill('#gName', 'Rahim'); pg.fill('#gPin', '12345'); pg.fill('#gPin2', '12345'); pg.click('[data-g=create]'); pg.wait_for_selector('#app:not([hidden])')
    J("A.addEntry({ type: 'income', date: U.today(), amount: 100000, acc: acc('Cash'), cat: cat('Salary'), desc: 'seed' }); A.saveParts([{ type: 'new_deposit', name: 'Islami DPS', amount: 10000, acc: acc('Cash'), date: U.today() }]); A.saveParts([{ type: 'new_fdr', name: 'City FDR', amount: 20000, acc: acc('Cash'), date: U.today() }])")

    # ---- 1. the amount and its currency
    open_add('expense')
    a, c = box(L1 + '[data-f=amount] input[data-k=amount]'), box(L1 + '[data-f=amount] select[data-k=cur]')
    ok(not pg.locator(L1 + '[data-seg=cur]').count() and 'Entered in' not in pg.inner_text(L1), tag + ': the row of currency pills (“Entered in”) is gone')
    ok(abs(a['y'] - c['y']) < 1 and abs(a['height'] - c['height']) < 1 and 4 <= c['x'] - (a['x'] + a['width']) <= 12, tag + ': the currency is a dropdown at the right of the amount box: same top, same height (%.0f px), %0.f px apart' % (a['height'], c['x'] - (a['x'] + a['width'])))
    ok(abs(a['height'] - 48) < 0.5 and a['width'] > 2 * c['width'], tag + ': the amount box is lower than before (48 px, it was 56) and still the wide one')
    ok(pg.eval_on_selector_all(L1 + 'select[data-k=cur] option', 'els => els.map(e => e.textContent)') == ['৳ BDT', '$ USD'] and pg.input_value(L1 + 'select[data-k=cur]') == 'BDT', tag + ': it lists the currencies of the book, the main one chosen')
    lab = lambda: pg.inner_text(L1 + '[data-f=amount] label')
    pg.select_option(L1 + 'select[data-k=cur]', 'USD'); pg.wait_for_timeout(120); a2 = box(L1 + '[data-f=amount] input[data-k=amount]')
    ok('Amount ($)' in lab() and vis('rate') and pg.input_value(L1 + '[data-k=rate]') == '120' and abs(a2['width'] - a['width']) < 12, tag + ': choosing $ USD: the label says $, the rate box comes under it, and the amount keeps its row')
    fill('amount', '10'); ok('৳1,200' in pg.inner_text(L1 + '[data-f=rate]'), tag + ': $10 at 120 = ৳1,200'); shot('60-amount-usd'); noscroll('the form in USD')
    pg.select_option(L1 + 'select[data-k=cur]', 'BDT'); pg.wait_for_timeout(100); ok('Amount (৳)' in lab() and not vis('rate'), tag + ': back to ৳ BDT')
    # a wallet in dollars switches it by itself, as before
    pick('acc', 'Payoneer'); pg.wait_for_timeout(120); ok(pg.input_value(L1 + 'select[data-k=cur]') == 'USD' and vis('rate'), tag + ': choosing a $ wallet sets the dropdown to USD')
    close()
    # where the entry is in the main currency only there is no dropdown, and the amount has the whole row
    open_add('loan'); ok(not pg.is_visible(L1 + 'select[data-k=cur]') and box(L1 + '[data-f=amount] input[data-k=amount]')['width'] > a['width'] + 60, tag + ': a loan is in the main currency only: no dropdown, the amount box takes the row'); close()
    open_add('adj'); ok(pg.is_visible(L1 + '[data-f=amount] [data-fa=flip]'), tag + ': the ± of an Adjustment is still at the right of the amount'); close()

    # ---- 2. the types of an entry: one row
    open_add('bill')
    sw = pg.eval_on_selector(L1 + '[data-seg=type]', 'e => [e.scrollWidth, e.clientWidth, getComputedStyle(e).overflowX, e.classList.contains("ovf")]')
    ok(rows_of('type') == [6, 1], tag + ': Bill & Payments: its six types are in ONE row')
    if sw[0] > sw[1] + 2:
        ok(sw[2] == 'auto' and sw[3], tag + ': the row is wider than the form (%d of %d px), so it scrolls sideways and fades at the right' % (sw[1], sw[0]))
        pill('add_receivable'); st = pg.eval_on_selector(L1 + '[data-seg=type]', 'e => { const b = e.querySelector(".on").getBoundingClientRect(), r = e.getBoundingClientRect(); return [e.scrollLeft > 0, b.left >= r.left - 1 && b.right <= r.right + 1, e.querySelector(".on").dataset.v]; }')
        ok(st == [True, True, 'add_receivable'], tag + ': choosing the last type keeps it in sight (the row has scrolled to it)'); shot('61-types-row')
    else: ok(sw[0] <= sw[1] + 2, tag + ': here the six fit, so nothing scrolls')
    noscroll('the form with the row of types'); close()
    for kind, count in (('loan', 4), ('inv', 3), ('dep', 4)):
        open_add(kind); ok(rows_of('type') == [count, 1], tag + ': %s: its %d types in one row' % (kind, count)); close()

    # ---- 3. Gift & Donation
    open_add('gift'); kinds = [o.strip() for o in pg.locator(L1 + '[data-seg=gk] button').all_inner_texts()]
    ok(kinds == ['Sadaqah', 'Gift / Hadiah', 'Donation / Dan', 'Zakat'], tag + ': the kinds are Sadaqah, Gift / Hadiah, Donation / Dan, Zakat — no “Other”')
    ok(rows_of('gk') == [4, 1], tag + ': in one row too')
    ok(not vis('rel'), tag + ': no interest is kept as payable, so the gift form does not mention it')
    pg.click(L1 + '[data-seg=gk] [data-v=gift]'); fill('amount', '300'); pick('acc', 'Cash'); save()
    g = J("const t = S.list('tx').filter(x => x.type === 'gift').pop(); return [t.gk, t.desc, L.typeOf(t)]"); ok(g == ['gift', 'Gift / Hadiah', 'Gift / Hadiah (Gift & Donation)'], tag + ': saved as “Gift / Hadiah” — %s' % g)
    # an entry made before build 30 with the kind "Other" keeps it
    J("const t = S.list('tx').filter(x => x.type === 'gift').pop(); S.patch('tx', t.id, { gk: 'other' })"); pg.wait_for_timeout(250)
    J("const t = S.list('tx').filter(x => x.type === 'gift').pop(); document.querySelector('#main').insertAdjacentHTML('beforeend', '<button id=\"qcEd\" data-a=\"editEntry\" data-id=\"' + t.id + '\">edit</button>')"); pg.click('#qcEd'); pg.wait_for_timeout(200)
    ok([o.strip() for o in pg.locator(L1 + '[data-seg=gk] button').all_inner_texts()] == kinds + ['Other'] and pg.locator(L1 + '[data-seg=gk] .on').inner_text().strip() == 'Other', tag + ': editing an old gift of the kind “Other”: it is still offered there, and chosen'); close(); pg.evaluate("document.querySelector('#qcEd').remove()")

    # ---- 4. Interest Received — of a deposit too, and of a bank account
    open_add('dep'); types = [o.strip() for o in pg.locator(L1 + '[data-seg=type] button').all_inner_texts()]
    ok(types[-1] == 'Interest Received' and not any('FDR Interest' in x for x in types), tag + ': Deposits & FDR: the type is “Interest Received” (not “FDR Interest”)')
    ok(not vis('hold'), tag + ': the tick “Transfer to Payable” is not there on the other types'); pill('fdr_interest')
    lo = pg.eval_on_selector_all(L1 + '[data-k=link] option', 'els => els.map(e => e.textContent)')
    ok(lo[0] == 'A bank account — no deposit or FDR' and any(x.startswith('FDR — City FDR') for x in lo) and any(x.startswith('Deposit — Islami DPS') for x in lo), tag + ': “Interest of”: a bank account, an FDR, or a deposit — %s' % lo)
    tb, hb = box(L1 + '[data-seg=type]'), box(L1 + '[data-f=hold] .chk')
    ok(vis('hold') and 'Transfer to Payable' in pg.inner_text(L1 + '[data-f=hold]') and 0 < hb['y'] - (tb['y'] + tb['height']) < 30 and hb['height'] <= (32 if width >= 360 else 50) and not pg.is_checked(L1 + '[data-k=hold]'), tag + ': with Interest chosen, a small tick comes right under the types: “Transfer to Payable — I will not use this money” (not ticked)')
    # (a) ordinary interest of a deposit: income
    pg.select_option(L1 + '[data-k=link]', J("return S.list('dep').find(d => d.name === 'Islami DPS').id")); fill('amount', '500'); pick('acc', 'Cash'); f0 = fig(); save(); f1 = fig()
    ok(abs(f1['inc'] - f0['inc'] - 500) < 0.01 and abs(f1['nw'] - f0['nw'] - 500) < 0.01 and f1['pay'] == 0 and J("return D().dep[S.list('dep').find(d => d.name === 'Islami DPS').id].interest") == 500, tag + ': interest of a deposit, not ticked: income +৳500, counted on the deposit')
    # (b) interest of a bank account, transferred to Payable
    open_add('dep'); pill('fdr_interest'); pg.check(L1 + '[data-k=hold]'); pg.wait_for_timeout(80)
    ok('Not counted as income' in pg.inner_text(L1 + '[data-f=hold]') and 'Interest to give away' in pg.inner_text(L1 + '[data-f=hold]'), tag + ': ticked, it says what happens: not income, kept as “Interest to give away”'); shot('62-interest-payable')
    fill('amount', '1250'); pick('acc', 'Cash'); fill('desc', 'Bank interest June'); f0 = fig(); save(); f1 = fig()
    ok(abs(f1['cash'] - f0['cash'] - 1250) < 0.01 and f1['inc'] == f0['inc'] and f1['nw'] == f0['nw'] and f1['pay'] == 1250, tag + ': saved: Cash +৳1,250, income unchanged, net worth unchanged, ৳1,250 to give away')
    t = J("const t = S.list('tx').find(x => x.desc === 'Bank interest June'); return [t.type, !!t.hold, t.link || '', L.typeOf(t)]"); ok(t == ['fdr_interest', True, '', 'Interest Received — kept as payable'], tag + ': the entry says “Interest Received — kept as payable” — %s' % t)
    # where it shows
    go('Income'); pg.wait_for_timeout(200); ok('Bank interest June' not in pg.inner_text('#main'), tag + ': it is not on the Income page')
    go('Accounts'); pg.wait_for_timeout(250); acct = pg.inner_text('#main')
    ok('Interest to give away' in acct and '৳1,250' in pg.inner_text('.card.intp') and 'Give it away' in pg.inner_text('.card.intp'), tag + ': Accounts shows “Interest to give away ৳1,250” with the button “Give it away”'); shot('63-accounts-interest'); noscroll('Accounts')
    # (c) give a part away
    pg.click('.card.intp [data-a=addEntry]'); pg.wait_for_timeout(200)
    ok(pg.is_checked(L1 + '[data-k=rel]') and '৳1,250' in pg.inner_text(L1 + '[data-f=rel]') and pg.input_value(L1 + '[data-k=amount]') == '1250' and pg.locator(L1 + '[data-seg=gk] .on').inner_text().strip() == 'Sadaqah' and not pg.is_visible(L1 + '[data-f=onPrj]'), tag + ': the button opens a Gift & Donation with “Paid from the interest kept as payable (৳1,250)” ticked and the amount filled in')
    fill('amount', '1300'); pick('acc', 'Cash'); save(); ok('Only 1250 of interest is kept as payable' in err(), tag + ': more than is kept is refused: “%s”' % err())
    fill('amount', '1000'); fill('desc', 'Given to the poor'); shot('64-gift-from-interest'); f0 = fig(); save(); f1 = fig()
    ok(abs(f0['cash'] - f1['cash'] - 1000) < 0.01 and f1['exp'] == f0['exp'] and f1['nw'] == f0['nw'] and f1['pay'] == 250, tag + ': given: Cash −৳1,000, expense unchanged, net worth unchanged, ৳250 still to give away')
    go('Expense'); pg.wait_for_timeout(200); ok('Given to the poor' not in pg.inner_text('#main'), tag + ': the gift is not on the Expense page')
    # an ordinary gift is still an expense, and the tick is offered while something is kept
    open_add('gift'); ok(vis('rel') and not pg.is_checked(L1 + '[data-k=rel]') and '৳250' in pg.inner_text(L1 + '[data-f=rel]'), tag + ': the gift form now offers the tick (৳250), not ticked by itself')
    fill('amount', '70'); pick('acc', 'Cash'); f0 = fig(); save(); f1 = fig(); ok(abs(f1['exp'] - f0['exp'] - 70) < 0.01 and f1['pay'] == 250, tag + ': not ticked: an ordinary gift, an expense of ৳70')
    # the entries say what they are — in the list and on their own page
    go('Entries'); row = lambda desc: '#main .row.tx:has-text("%s")' % desc
    ok('Kept as payable' in pg.inner_text(row('Bank interest June')) and 'From interest payable' in pg.inner_text(row('Given to the poor')) and 'payable' not in pg.inner_text(row('seed')), tag + ': in Entries the interest carries the tag “Kept as payable” and the gift “From interest payable”'); shot('65-entries-tags'); noscroll('Entries')
    pg.click(row('Bank interest June')); pg.wait_for_timeout(350); tx = pg.inner_text(L1); ok('Counted as' in tx and 'Interest to give away' in tx and 'not income' in tx, tag + ': the interest’s page says: counted as a payable — Interest to give away, not income')
    # editing it: the form opens on Interest Received with the tick set; it cannot go under what is given away
    pg.click(L1 + '[data-a=editEntry]'); pg.wait_for_timeout(420)
    ok(pg.get_attribute(L1 + '[data-seg=type] .on', 'data-v') == 'fdr_interest' and pg.is_checked(L1 + '[data-k=hold]') and pg.input_value(L1 + '[data-k=amount]') == '1250' and pg.input_value(L1 + '[data-k=link]') == '', tag + ': Edit opens it as Interest Received of a bank account, ৳1,250, “Transfer to Payable” ticked')
    fill('amount', '900'); fill('reason', 'test'); save(); ok('already given away' in err(), tag + ': it cannot be lowered under the ৳1,000 that is given away: “%s”' % err())
    pg.uncheck(L1 + '[data-k=hold]'); fill('amount', '1250'); save(); ok('already given away' in err(), tag + ': nor unticked'); close(); pg.wait_for_timeout(150)
    if pg.locator('#layers .layer').count(): close()
    pg.click(row('Given to the poor')); pg.wait_for_timeout(350); tx = pg.inner_text(L1); ok('Paid from' in tx and 'not an expense' in tx, tag + ': the gift’s page says: paid from the interest kept as payable — not an expense')
    pg.click(L1 + '[data-a=editEntry]'); pg.wait_for_timeout(420)
    ok(pg.is_checked(L1 + '[data-k=rel]') and '৳1,250' in pg.inner_text(L1 + '[data-f=rel]') and pg.get_attribute(L1 + '[data-seg=gk] .on', 'data-v') == 'sadaqah', tag + ': Edit opens the gift with its tick set; it may be up to ৳1,250 (the ৳250 still kept + its own ৳1,000)'); close(); pg.wait_for_timeout(150)
    if pg.locator('#layers .layer').count(): close()
    # one gift from it paid from two accounts: together not more than is kept
    r = J("return A.saveParts([{ type: 'gift', gk: 'sadaqah', date: U.today(), amount: 200, acc: acc('Cash'), rel: true }, { type: 'gift', gk: 'sadaqah', date: U.today(), amount: 100, acc: acc('bKash'), rel: true }]).error || ''"); ok('only 250 of interest is kept as payable' in r and fig()['pay'] == 250, tag + ': ৳200 + ৳100 from two accounts is refused while ৳250 is kept: “%s”' % r)
    # the Dashboard shows it among the balances
    go('Dashboard')
    if pg.get_attribute('[data-a=balToggle]', 'data-on') == '0': pg.click('[data-a=balToggle]'); pg.wait_for_timeout(250)
    k = pg.locator('#main .kw:has(.l:text-is("Interest to give away"))'); ok(k.count() == 1 and '৳250' in k.inner_text() and 'not your income' in k.inner_text(), tag + ': the Dashboard’s balances have a box “Interest to give away ৳250”'); shot('66-dashboard-interest'); noscroll('Dashboard')
    # a deposit's own page records interest too
    go('Accounts'); pg.click('#main [data-a=saving][data-coll=dep]'); pg.wait_for_timeout(350); ok('Interest received' in pg.inner_text(L1) and '৳500' in pg.inner_text(L1) and pg.is_visible(L1 + '[data-a=addEntry][data-type=fdr_interest]'), tag + ': the deposit’s page shows “Interest received ৳500” and has “Record interest”')
    pg.click(L1 + '[data-a=addEntry][data-type=fdr_interest]'); pg.wait_for_timeout(420); ok(pg.get_attribute(L1 + '[data-seg=type] .on', 'data-v') == 'fdr_interest' and pg.input_value(L1 + '[data-k=link]') == J("return S.list('dep').find(d => d.name === 'Islami DPS').id"), tag + ': it opens Interest Received with that deposit chosen'); close(); pg.wait_for_timeout(150)
    while pg.locator('#layers .layer').count(): close()
    # (d) the interest cannot be reversed from under the gift
    r = J("const t = S.list('tx').find(x => x.desc === 'Bank interest June'); return A.reverseEntry(t.id).error || ''"); ok('already given away' in r, tag + ': the interest entry cannot be reversed while its money is given away: “%s”' % r)
    # give the rest: the payable is gone from Accounts and the gift form
    J("A.addEntry({ type: 'gift', gk: 'sadaqah', date: U.today(), amount: 250, acc: acc('Cash'), rel: true })"); go('Accounts'); pg.wait_for_timeout(250)
    ok(fig()['pay'] == 0 and not pg.locator('.card.intp').count(), tag + ': all given away: nothing is left to give, and Accounts no longer shows it')
    open_add('gift'); ok(not vis('rel'), tag + ': and the gift form no longer offers the tick'); close()
    b.close()

with sync_playwright() as p:
    run(p, 390, 844, True)
    run(p, 1366, 768, False)
    run(p, 320, 640, True)
bad = [e for e in errs if 'favicon' not in e]
ok(not bad, 'no errors in the browser console' + (': ' + ' | '.join(bad[:5]) if bad else ''))
print('\n%d checks, %d failed' % (n, fails)); sys.exit(1 if fails else 0)
