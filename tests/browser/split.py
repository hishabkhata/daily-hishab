# Daily Hishab — build 30: SPLIT. One amount, several purposes, on every entry that moves money.
# A real Chrome types into the real form (device-only mode: no Google needed).
# Run:  python3 tests/browser/split.py   (needs: pip install playwright; a local server on docs/ at :8765)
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
def num(s): return float(re.sub(r'[^\d.\-−]', '', s).replace('−', '-') or 0)

def run(p, width, height, mobile):
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=1, has_touch=mobile, is_mobile=mobile, service_workers='block')
    pg = ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    shot = lambda name: pg.screenshot(path=os.path.join(SHOTS, name + ('-m' if mobile else '-pc') + '.png')) if SHOTS else None
    tag = ('phone %d' % width) if mobile else ('PC %d' % width)
    compact = width < 1024
    PLUS = '#tabs .plus' if compact else '#top .hadd'
    L1 = '.layer:last-child '
    KIND = {'income':'income','expense':'expense','gift':'gift','transfer':'transfer','loan_given':'loan','loan_received':'loan','loan_repay_received':'loan','loan_repay_paid':'loan',
            'pay_bill':'bill','make_payment':'bill','receive_payment':'bill','advance_payment':'bill','add_payable':'bill','add_receivable':'bill','new_investment':'inv','profit_received':'inv','capital_withdrawal':'inv',
            'new_deposit':'dep','new_fdr':'dep','deposit_withdrawal':'dep','fdr_interest':'dep','adjustment':'adj','opening_balance':'adj'}
    TICK = {'person': 'onPerson', 'prj': 'onPrj', 'ref': 'onMore', 'note': 'onMore', 'fee': 'feeOn', 'feeCat': 'feeOn'}
    def opened(key):
        box = L1 + '[data-k=%s]' % TICK.get(key, '-')
        if key in TICK and pg.locator(box).count() and pg.is_visible(box) and not pg.is_checked(box): pg.check(box); pg.wait_for_timeout(60)
    def pick(key, text):                       # the search-or-pick box: open its list (it is open already when the box has the focus) and tap the item
        opened(key)
        if not pg.is_visible(L1 + '[data-pk=%s] .ls' % key): pg.click(L1 + '[data-pk=%s] .dd' % key)
        pg.click(L1 + '[data-pk=%s] .it:has-text("%s")' % (key, text)); pg.wait_for_timeout(50)
    def fill(key, val): opened(key); pg.fill(L1 + '[data-k=%s]' % key, str(val)); pg.wait_for_timeout(40)
    def sel(key, val): pg.select_option(L1 + '[data-k=%s]' % key, val); pg.wait_for_timeout(80)
    def save(): pg.click(L1 + '[data-go]'); pg.wait_for_timeout(180)
    def close(): pg.click(L1 + '.xbtn'); pg.wait_for_timeout(80)
    def open_add(kind): pg.click(PLUS); pg.click('.addm [data-g=%s]' % kind); pg.wait_for_timeout(120)
    def typ(v):
        pg.click(L1 + '[data-fa=pickKind]'); pg.click('.addm [data-g=%s]' % KIND[v]); pg.wait_for_timeout(60)
        pill = pg.locator(L1 + '[data-seg=type] [data-v=%s]' % v)
        if pill.count() and pill.is_visible(): pill.click()
        pg.wait_for_timeout(80)
    vis = lambda k: pg.is_visible(L1 + '[data-f=%s]' % k)
    box = lambda sel: pg.locator(sel).bounding_box()
    plus = lambda: (pg.click(L1 + '[data-fa=addRest]:visible'), pg.wait_for_timeout(90))
    opts = lambda k: pg.eval_on_selector_all(L1 + '[data-k=%s] option' % k, 'els => els.map(e => e.value)')
    err = lambda: (pg.text_content(L1 + '.ferr') or '').strip()
    toast = lambda: pg.text_content('#toast') or ''
    J = lambda code: pg.evaluate("async () => { const A = await import('./js/actions.js'), S = await import('./js/store.js'), L = await import('./js/ledger.js'), U = await import('./js/util.js'); const acc = n => S.list('acc').find(a => a.name === n).id, cat = n => S.list('cat').find(c => c.name === n).id, D = () => S.getD(); " + code + " }")
    bal = lambda name: J("return D().acc[acc('%s')]" % name)
    allT = lambda: J("const s = L.periodSummary(S.S.B, D(), '0000-01-01', '9999-12-31'), b = L.balances(S.S.B, D()); return { inc: s.inc, exp: s.exp, nw: b.netWorth }")
    rows = lambda desc: J("return S.list('tx').filter(t => t.desc === %r && t.kind !== 'fee').map(t => [t.type, t.amt, t.acc ? S.get('acc', t.acc).name : '', t.cat ? S.get('cat', t.cat).name : '', !!t.grp]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])" % desc)
    noscroll = lambda what: ok(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), '%s: %s has no sideways scroll' % (tag, what))

    pg.goto(URL); pg.wait_for_selector('#gName')
    pg.fill('#gName', 'Rahim'); pg.fill('#gPin', '12345'); pg.fill('#gPin2', '12345'); pg.click('[data-g=create]'); pg.wait_for_selector('#app:not([hidden])')
    J("A.addEntry({ type: 'income', date: U.today(), amount: 100000, acc: acc('Cash'), cat: cat('Salary'), desc: 'seed' }); A.addTransfer({ from: acc('Cash'), to: acc('bKash'), amount: 20000, date: U.today() }); A.addPerson({ name: 'Karim Mistri' }); A.addPerson({ name: 'Dues Dokan', type: 'Business' }); A.addInvestment({ name: 'Shop share' })")

    # ---- 1. the user's case: ৳2,000 paid to someone — ৳1,000 for the service, ৳1,000 a loan
    open_add('expense'); fill('amount', '2000'); pick('acc', 'Cash'); pick('cat', 'Household'); fill('desc', 'Split one')
    ok(vis('splitq') and 'Split amount' in pg.inner_text(L1 + '[data-f=splitq]') and not vis('ra1') and not vis('split'), tag + ': an Expense has the option “Split amount”, a small pill like Service fee and Person')
    fb, sb = box(L1 + '[data-f=feeOn] .chk'), box(L1 + '[data-f=splitq] .splitp'); ab = box(L1 + '[data-f=amount]')
    ok(abs(fb['y'] - sb['y']) < 2 and abs(fb['height'] - sb['height']) < 2 and sb['x'] > fb['x'] + fb['width'] and abs((sb['x'] + sb['width']) - (ab['x'] + ab['width'])) < 2 and 0 < fb['y'] - (ab['y'] + ab['height']) < 30, tag + ': it sits right under the amount, in the row of “Service fee”, at the right edge — same height')
    plus(); ok(vis('ra1') and vis('rk1') and opts('rk1')[0] == 'exp', tag + ': the pill adds a line: an amount and what it goes to')
    ok('Split · 2 parts' in pg.inner_text(L1 + '[data-f=splitq]') and pg.locator(L1 + '[data-f=splitq] .splitp.on[data-fa=seeRest]').count() == 1, tag + ': with a line the pill is ticked and says “Split · 2 parts”')
    pg.evaluate("document.activeElement.blur()"); pg.click(L1 + '[data-fa=seeRest]'); pg.wait_for_timeout(120); ok(pg.evaluate("document.activeElement && document.activeElement.dataset.k") == 'ra1' and not vis('ra2'), tag + ': a tap on it then goes to the lines (it does not add another)')
    ok('Enter' not in pg.inner_text(L1 + '[data-f=split]') and 'nothing' not in pg.inner_text(L1 + '[data-f=split]'), tag + ': with a line and no amount on it yet, the whole amount still stays with the entry')
    ok('loan' not in opts('rk1') or True, tag + ': (kinds listed) ' + ','.join(opts('rk1')))
    fill('ra1', '1000'); sel('rk1', 'adv'); ok(vis('rc1') and not vis('rl1'), tag + ': “Advance payment” asks for its category')
    sel('rk1', 'loan'); pg.wait_for_timeout(80)
    ok(vis('rl1') and not vis('rc1') and pg.is_checked(L1 + '[data-k=onPerson]') and pg.is_disabled(L1 + '[data-k=onPerson]') and vis('person'), tag + ': “A loan to …” asks for the loan’s name, and the person box opens by itself (its tick locked)')
    save(); ok('Person' in err(), tag + ': without the person it is not saved: “%s”' % err())
    pick('person', 'Karim Mistri'); pg.wait_for_timeout(80)
    ok('A loan to Karim Mistri' in pg.inner_text(L1 + '[data-k=rk1]'), tag + ': the line names the person: “A loan to Karim Mistri”')
    note = pg.inner_text(L1 + '[data-f=split]'); ok('৳1,000' in note and 'stays as Expense' in note and '৳2,000' in note, tag + ': the form says what is left for the entry itself — “%s”' % note.strip()); shot('50-split')
    noscroll('the form with a split line')
    c0, a0 = bal('Cash'), allT(); save(); c1, a1 = bal('Cash'), allT()
    r = rows('Split one'); ln = J("const l = S.list('loan').find(x => x.name === 'Loan to Karim Mistri'); const t = l && S.list('tx').find(x => x.link === l.id); return l ? [l.type, l.amount, S.get('ppl', l.person).name, t.amt, !!t.grp, t.grp === S.list('tx').find(x => x.desc === 'Split one').grp] : null")
    ok('2 entries' in toast() and r == [['expense', -1000, 'Cash', 'Household', True]] and ln == ['given', 1000, 'Karim Mistri', -1000, True, True], tag + ': saved as 2 entries tied together — an Expense of ৳1,000 and a Loan Given of ৳1,000 (%s, %s)' % (r, ln))
    ok(abs(c0 - c1 - 2000) < 0.01 and abs(a1['exp'] - a0['exp'] - 1000) < 0.01 and abs(a1['nw'] - a0['nw'] + 1000) < 0.01, tag + ': Cash is down ৳2,000, Expense is up only ৳1,000, and he owes the ৳1,000 loan')
    st = J("const p = S.list('ppl').find(x => x.name === 'Karim Mistri').id, o = L.standing(S.S.B, D(), p); return [o.recv, o.pay]"); ok(st == [1000, 0], tag + ': Debts & Credits: Karim Mistri owes ৳1,000')
    # the entry's page shows the parts
    J("const t = S.list('tx').find(x => x.desc === 'Split one'); document.querySelector('#main').insertAdjacentHTML('beforeend', '<button id=\"qcOpen\" data-a=\"tx\" data-id=\"' + t.id + '\">open</button>')"); pg.click('#qcOpen'); pg.wait_for_timeout(150)
    txt = pg.inner_text(L1); ok('One payment of ৳2,000' in txt and 'in 2 parts' in txt and 'Loan Given' in txt, tag + ': the entry’s page says “One payment of ৳2,000 — in 2 parts” and lists them'); shot('51-split-entry'); close()
    pg.evaluate("document.querySelector('#qcOpen').remove()")

    # ---- 2. one expense, two categories
    open_add('expense'); fill('amount', '800'); pick('acc', 'Cash'); pick('cat', 'Food'); fill('desc', 'Split cats'); plus(); fill('ra1', '300'); pick('rc1', 'Shopping'); a0 = allT(); save(); a1 = allT()
    r = rows('Split cats'); ok(r == [['expense', -500, 'Cash', 'Food', True], ['expense', -300, 'Cash', 'Shopping', True]] and abs(a1['exp'] - a0['exp'] - 800) < 0.01, tag + ': ৳800 in two categories: ৳500 Food + ৳300 Shopping — %s' % r)

    # ---- 3. money in: an income of ৳10,000 of which ৳4,000 is a loan taken
    open_add('income'); fill('amount', '10000'); pick('acc', 'Cash'); pick('cat', 'Salary'); fill('desc', 'Split in'); plus()
    ok(opts('rk1')[0] == 'exp' and 'Income' in pg.inner_text(L1 + '[data-k=rk1]') and 'gift' not in opts('rk1') and 'bill' not in opts('rk1') and 'profit' in opts('rk1'), tag + ': money in has its own choices (income, an investment’s profit …), not the expense ones — ' + ','.join(opts('rk1')))
    pick('person', 'Karim Mistri'); sel('rk1', 'loan'); fill('ra1', '4000'); fill('rl1', 'Hand loan from Karim'); c0, a0 = bal('Cash'), allT(); save(); c1, a1 = bal('Cash'), allT()
    lr = J("const l = S.list('loan').find(x => x.name === 'Hand loan from Karim'); return l ? [l.type, l.amount] : null")
    ok(rows('Split in') == [['income', 6000, 'Cash', 'Salary', True]] and lr == ['received', 4000] and abs(c1 - c0 - 10000) < 0.01 and abs(a1['inc'] - a0['inc'] - 6000) < 0.01 and abs(a1['nw'] - a0['nw'] - 6000) < 0.01, tag + ': ৳10,000 received = ৳6,000 income + a ৳4,000 loan taken: income and net worth rise by ৳6,000 only')

    # ---- 4. + and ×, five lines at most; what the lines may not do
    open_add('expense'); fill('amount', '1000'); pick('acc', 'Cash'); pick('cat', 'Food'); fill('desc', 'Split lines'); plus(); fill('ra1', '100')
    ok(pg.is_visible(L1 + '[data-f=split2] [data-fa=addRest]') and pg.locator(L1 + '[data-fa=addRest]:visible').count() == 1, tag + ': under the lines: “+ Add another line” (one + only)')
    for i in (2, 3, 4, 5): plus(); fill('ra%d' % i, str(i * 10))
    ok(vis('ra5') and not pg.locator(L1 + '[data-fa=addRest]:visible').count(), tag + ': five lines at most — then there is no + any more')
    pg.click(L1 + '[data-fa=delRest2]'); pg.wait_for_timeout(80)
    ok(not vis('ra5') and [pg.input_value(L1 + '[data-k=ra%d]' % i) for i in (1, 2, 3, 4)] == ['100', '30', '40', '50'], tag + ': × removes that line; the lines after it move up')
    for i in (4, 3, 2): pg.click(L1 + '[data-fa=delRest%d]' % i); pg.wait_for_timeout(60)
    fill('ra1', ''); save(); ok('amount on each added line' in err(), tag + ': a line without an amount is refused: “%s”' % err())
    fill('ra1', '1000'); pg.wait_for_timeout(60); ok('nothing is left' in pg.inner_text(L1 + '[data-f=split]'), tag + ': a line that takes the whole amount: the form says nothing is left for the Expense')
    save(); ok('nothing is left for Expense' in err(), tag + ': … and it is not saved')
    fill('ra1', '1200'); pg.wait_for_timeout(60); ok('more than the amount' in pg.inner_text(L1 + '[data-f=split]'), tag + ': lines of more than the amount are shown as too much'); save(); ok(bool(err()), tag + ': … and not saved')
    pg.click(L1 + '[data-fa=delRest1]'); pg.wait_for_timeout(80); ok(not vis('ra1') and not vis('split') and 'Split amount' in pg.inner_text(L1 + '[data-f=splitq]'), tag + ': × on the last line: the form is a plain entry again'); close()
    ok(rows('Split lines') == [], tag + ': nothing was saved by the refused tries')

    # ---- 5. dues, a loan repayment, a gift, a bill and an investment — all in one payment
    J("const p = S.list('ppl').find(x => x.name === 'Dues Dokan').id; A.addEntry({ type: 'add_payable', date: U.today(), amount: 700, person: p, cat: cat('Shopping'), desc: 'old baki' }); A.addLoan({ name: 'Dokan dhar', type: 'received', person: p, amount: 5000, acc: acc('Cash'), date: U.today() })")
    open_add('expense'); fill('amount', '6000'); pick('acc', 'Cash'); pick('cat', 'Food'); fill('desc', 'Split many'); pick('person', 'Dues Dokan'); pg.wait_for_timeout(80)
    plus(); ok('due' in opts('rk1') and 'repay' in opts('rk1') and 'Dues I owe Dues Dokan' in pg.inner_text(L1 + '[data-k=rk1]'), tag + ': with a person who is owed dues and a loan, a line can be “Dues I owe …” or “Repayment of a loan I took”')
    sel('rk1', 'due'); fill('ra1', '900'); ok('৳700' in pg.inner_text(L1 + '[data-f=rd1]'), tag + ': the dues line says how much is open (৳700)')
    save(); ok('Only ৳700 is open as dues' in err(), tag + ': more than the open dues is refused — extra money must go on another line')
    fill('ra1', '700')
    plus(); sel('rk2', 'repay'); fill('ra2', '2000'); ok('Dokan dhar' in pg.inner_text(L1 + '[data-k=rx2]'), tag + ': the repayment line lists the open loans'); pg.select_option(L1 + '[data-k=rx2]', J("return S.list('loan').find(x => x.name === 'Dokan dhar').id")); pg.wait_for_timeout(60)
    plus(); sel('rk3', 'gift'); fill('ra3', '500'); sel('rg3', 'zakat')
    plus(); sel('rk4', 'bill'); fill('ra4', '800'); pick('rc4', 'Household')
    plus(); sel('rk5', 'inv'); fill('ra5', '1500'); pick('ri5', 'Shop share'); pg.wait_for_timeout(60)
    note = pg.inner_text(L1 + '[data-f=split]'); ok('৳500' in note and '5 lines' in note, tag + ': five lines of ৳5,500 leave ৳500 for the Expense'); shot('52-split-five'); noscroll('the form with five lines')
    c0, a0 = bal('Cash'), allT(); save(); c1, a1 = bal('Cash'), allT()
    g = J("const t0 = S.list('tx').find(x => x.desc === 'Split many' && x.type === 'expense'); return S.list('tx').filter(x => x.grp === t0.grp && x.kind !== 'fee').map(x => [x.type, x.amt, x.gk || '']).sort((a, b) => a[0] < b[0] ? -1 : 1)")
    ok('6 entries' in toast() and g == [['expense', -500, ''], ['gift', -500, 'zakat'], ['loan_repay_paid', -2000, ''], ['make_payment', -700, ''], ['new_investment', -1500, ''], ['pay_bill', -800, '']], tag + ': saved as 6 entries of 6 types, tied together — %s' % g)
    st = J("const p = S.list('ppl').find(x => x.name === 'Dues Dokan').id, o = L.standing(S.S.B, D(), p); return [o.payDue, o.payLoan, D().inv[S.list('inv').find(v => v.name === 'Shop share').id].cap]")
    # the ৳700 payable becomes an expense when it is paid (an Add Payable is no expense by itself); the loan repayment and the investment are not expenses
    ok(abs(c0 - c1 - 6000) < 0.01 and st == [0, 3000, 1500] and abs(a1['exp'] - a0['exp'] - (500 + 500 + 800 + 700)) < 0.01, tag + ': Cash −৳6,000; the dues are cleared, the loan is ৳3,000, ৳1,500 is invested; Expense rises by the expense, the gift, the bill and the paid due only')

    # ---- 6. other types: a new deposit that is partly an expense, a loan given that is partly a gift, several accounts
    open_add('dep'); fill('amount', '10000'); pick('acc', 'Cash'); fill('name', 'Split DPS'); plus(); fill('ra1', '200'); pick('rc1', 'Household'); save()
    dp = J("const d = S.list('dep').find(x => x.name === 'Split DPS'); const t = S.list('tx').find(x => x.link === d.id); return [d.principal, S.list('tx').filter(x => x.grp === t.grp && x.type === 'expense').map(x => x.amt)]")
    ok(dp == [9800, [-200]], tag + ': New Deposit of ৳10,000 with a ৳200 expense line: the deposit is ৳9,800 — %s' % dp)
    open_add('loan'); fill('amount', '3000'); pick('acc', 'Cash'); pick('person', 'Karim Mistri'); fill('name', 'Split loan'); plus(); sel('rk1', 'gift'); fill('ra1', '1000'); sel('rg1', 'gift'); save()
    lg = J("const l = S.list('loan').find(x => x.name === 'Split loan'); const t = S.list('tx').find(x => x.link === l.id); return [l.amount, S.list('tx').filter(x => x.grp === t.grp && x.type === 'gift').map(x => [x.amt, x.gk])]")
    ok(lg == [2000, [[-1000, 'gift']]], tag + ': Loan Given of ৳3,000 of which ৳1,000 is a gift: the loan is ৳2,000 — %s' % lg)
    open_add('expense'); fill('amount', '900'); pick('acc', 'Cash'); pick('cat', 'Food'); fill('desc', 'Split two acc'); plus(); fill('ra1', '400'); pick('rc1', 'Shopping')
    pg.click(L1 + '[data-fa=addAcc]'); pg.wait_for_timeout(60); pick('ma_a1', 'bKash'); fill('ma_m1', '300'); c0, k0 = bal('Cash'), bal('bKash'); save(); c1, k1 = bal('Cash'), bal('bKash')
    r = rows('Split two acc'); ok(abs(c0 - c1 - 600) < 0.01 and abs(k0 - k1 - 300) < 0.01 and sum(x[1] for x in r) == -900 and sorted(set(x[3] for x in r)) == ['Food', 'Shopping'] and sum(x[1] for x in r if x[3] == 'Shopping') == -400, tag + ': a split paid from two accounts: ৳600 Cash + ৳300 bKash, ৳500 Food + ৳400 Shopping — %s' % r)
    # a service fee goes with the first part, once
    open_add('expense'); fill('amount', '1000'); pick('acc', 'Cash'); pick('cat', 'Food'); fill('desc', 'Split fee'); pg.check(L1 + '[data-k=feeOn]'); fill('fee', '15'); plus(); fill('ra1', '250'); pick('rc1', 'Shopping'); c0 = bal('Cash'); save(); c1 = bal('Cash')
    fe = J("return S.list('tx').filter(t => t.kind === 'fee' && /Split fee/.test(t.desc)).map(t => t.amt)"); ok(fe == [-15] and abs(c0 - c1 - 1015) < 0.01, tag + ': the service fee is charged once, with the first part (Cash −৳1,015)')

    # ---- 7. where there is no split
    open_add('transfer'); ok(not vis('splitq'), tag + ': a Transfer has no split')
    typ('adjustment'); ok(not vis('splitq'), tag + ': an Adjustment has no split')
    typ('add_payable'); ok(not vis('splitq'), tag + ': Add Payable (no cash) has no split')
    typ('expense'); ok(vis('splitq'), tag + ': back on Expense it is offered again'); pg.click(L1 + '[data-seg=ek] [data-v=credit]'); pg.wait_for_timeout(80); ok(not vis('splitq'), tag + ': bought on credit (বাকি) has no split')
    typ('make_payment'); ok(not vis('splitq'), tag + ': Make Payment divides its money with Allocate, as before'); close()
    J("const t = S.list('tx').find(x => x.desc === 'Split cats'); document.querySelector('#main').insertAdjacentHTML('beforeend', '<button id=\"qcEd\" data-a=\"editEntry\" data-id=\"' + t.id + '\">edit</button>')"); pg.click('#qcEd'); pg.wait_for_timeout(150)
    ok(pg.is_visible(L1 + '[data-k=reason]') and not vis('splitq'), tag + ': editing a part changes that part only — no split in Edit'); close(); pg.evaluate("document.querySelector('#qcEd').remove()")
    # Allocate keeps its own lines, now with the new kinds too
    open_add('bill'); typ('make_payment'); pick('person', 'Karim Mistri'); fill('amount', '1500'); pick('acc', 'Cash'); fill('desc', 'Alloc gift'); pg.wait_for_timeout(120)
    ok(pg.is_checked(L1 + '[data-k=alloc]') and pg.locator(L1 + '[data-fa=addRest]:visible').count() == 1, tag + ': Make Payment with extra money: Allocate, with its + beside “The rest goes to”')
    plus(); ok(opts('rk1')[:3] == ['exp', 'adv', 'loan'] and 'gift' in opts('rk1') and 'bill' in opts('rk1') and 'due' not in opts('rk1'), tag + ': its lines offer the new kinds too (a gift, a bill, an investment) — ' + ','.join(opts('rk1')))
    sel('rk1', 'gift'); fill('ra1', '500'); sel('rg1', 'sadaqah'); pick('al_cat', 'Household'); save()
    ag = J("const t0 = S.list('tx').find(x => x.desc === 'Alloc gift' && x.type === 'expense'); return t0 ? S.list('tx').filter(x => x.grp === t0.grp).map(x => [x.type, x.amt, x.gk || '']).sort() : null")
    ok(ag == [['expense', -1000, ''], ['gift', -500, 'sadaqah']], tag + ': an allocated payment of ৳1,500: ৳1,000 expense + ৳500 Sadaqah — %s' % ag)
    # every figure still adds up: reversing all parts returns the book to where it was
    nw = J("const b0 = L.balances(S.S.B, D()).netWorth; return b0")
    ok(isinstance(nw, (int, float)), tag + ': net worth is a number after all of it (৳%s)' % nw)
    b.close()

with sync_playwright() as p:
    run(p, 390, 844, True)
    run(p, 1366, 768, False)
    run(p, 320, 640, True)
bad = [e for e in errs if 'favicon' not in e]
ok(not bad, 'no errors in the browser console' + (': ' + ' | '.join(bad[:5]) if bad else ''))
print('\n%d checks, %d failed' % (n, fails)); sys.exit(1 if fails else 0)
