# Daily Hishab — "Export everything to Excel" (build 28).
# A book with every kind of thing in it is exported from the Reports page; the .xlsx is then opened with openpyxl (an
# independent reader) and compared with the book and with the reports as they are on the screen.
# Run: python3 tests/browser/excel.py   (local server on docs/ at :8765, or DH_URL; needs: pip install openpyxl)
import sys, os, re, json, datetime, shutil, subprocess, tempfile
CHROME = os.environ.get('DH_CHROME', '/usr/bin/google-chrome'); CHROME = CHROME if os.path.exists(CHROME) else None
from playwright.sync_api import sync_playwright
import openpyxl
URL = os.environ.get('DH_URL', 'http://localhost:8765/'); OUT = os.environ.get('DH_OUT', tempfile.mkdtemp(prefix='dh-excel-'))
fails = 0; n = 0; errs = []
def ok(c, m):
    global fails, n; n += 1
    if not c: fails += 1
    print(('ok   ' if c else 'FAIL ') + m)
near = lambda a, b: a is not None and b is not None and abs(float(a) - float(b)) < 0.006
REPORTS = ['Income Report', 'Expense Report', 'Profit & Loss', 'Cash Flow', 'Entry Summary', 'Balance Sheet', 'Net Worth', 'Receivable Report', 'Payable Report', 'Investment Report', 'Budget (this month)', 'Account Balances', 'Party Balances']
DATA = ['Summary', 'Entries', 'Accounts', 'People', 'Loans', 'Deposits & FDR', 'Investments', 'Projects', 'Categories', 'Shopping', 'EMI plans']
def amount(text):                              # "৳1,20,500" / "−৳300" → a number, else None
    s = text.replace('\xa0', ' ').strip().lstrip('≈').strip()
    m = re.fullmatch(r'([−-]?)৳([−-]?)(\d[\d,]*(?:\.\d+)?)', s)
    return None if not m else (-1 if (m.group(1) or m.group(2)) else 1) * float(m.group(3).replace(',', ''))

def run(p, width, height, mobile):
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']); ctx = b.new_context(viewport={'width': width, 'height': height}, has_touch=mobile, is_mobile=mobile, accept_downloads=True, service_workers='block'); pg = ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    tag = '%s %d' % ('phone' if mobile else 'PC', width); L = '.layer:last-child '
    J = lambda code: pg.evaluate("async () => { const A = await import('./js/actions.js'), S = await import('./js/store.js'), L = await import('./js/ledger.js'), U = await import('./js/ui.js'), T = await import('./js/util.js'); const D = () => S.getD(), id = (c, n) => (S.list(c).find(x => x.name === n) || {}).id; " + code + " }")
    pg.goto(URL); pg.wait_for_selector('#gName'); pg.fill('#gName', 'Rahim'); pg.fill('#gPin', '12345'); pg.fill('#gPin2', '12345'); pg.click('[data-g=create]'); pg.wait_for_selector('#app:not([hidden])')
    # ---- a book with every kind of thing in it
    r = J("""const out = [], t = T.today(), y = t.slice(0, 4), d = n => y + '-01-' + String(n).padStart(2, '0'), ok = (r, w) => { if (!r || r.error) out.push(w + ': ' + (r && r.error)); return r || {}; };
      const cat = (n, ty) => S.list('cat').find(c => c.name === n && c.type === (ty || 'expense') && !c.parent).id, e = o => ok(A.addEntry(o), o.type + ' ' + (o.desc || '')).id;
      if (!id('acc', 'Cash')) ok(A.addAccount({ name: 'Cash', type: 'cash' }), 'cash');
      ok(A.addAccount({ name: 'City Bank', type: 'bank', balance: 50000 }), 'bank'); ok(A.addAccount({ name: 'City Visa', type: 'cc', limit: 200000, sday: 20, dday: 5 }), 'card'); ok(A.addAccount({ name: 'PayPal', type: 'wallet', cur: 'USD', balance: 40 }), 'wallet');
      ['করিম', "O'Brien & Sons", 'Karim Store', 'Lender'].forEach(n => ok(A.addPerson({ name: n, type: n === 'Karim Store' ? 'Business' : 'Individual' }), n));
      ok(A.addProject({ name: 'Interior <A&B>' }), 'prj'); ok(A.addInvestment({ name: 'Shop' }), 'inv'); const Cash = id('acc', 'Cash'), Bank = id('acc', 'City Bank'), Visa = id('acc', 'City Visa'), PJ = id('prj', 'Interior <A&B>');
      ok(A.updateMaster('cat', cat('Food'), { budget: 5000 }), 'budget');
      e({ type: 'opening_balance', date: d(1), amount: 100000, acc: Cash });
      e({ type: 'income', date: d(2), amount: 50000, acc: Bank, cat: cat('Salary', 'income'), fee: 500, desc: 'January salary' });
      e({ type: 'income', date: d(3), amount: 100, cur: 'USD', rate: 118, acc: id('acc', 'PayPal'), cat: cat('Salary', 'income'), desc: 'Freelance $' });
      e({ type: 'expense', date: d(4), amount: 1200.5, acc: Cash, cat: cat('Food'), desc: 'Lunch = “quoted”, comma' });
      e({ type: 'expense', date: d(5), amount: 15000, acc: Cash, cat: cat('Food'), prj: PJ, desc: 'Site food' }); e({ type: 'income', date: d(6), amount: 40000, acc: Bank, cat: cat('Salary', 'income'), prj: PJ, desc: 'Stage payment' });
      e({ type: 'credit_purchase', date: d(7), amount: 3000, acc: Cash, person: id('ppl', 'Karim Store'), paid: 1000, cat: cat('Shopping'), desc: 'Shirt' });
      e({ type: 'add_receivable', date: d(8), amount: 5000, person: id('ppl', 'করিম') }); e({ type: 'receive_payment', date: d(9), amount: 2000, acc: Cash, person: id('ppl', 'করিম') });
      e({ type: 'pay_bill', date: d(10), amount: 900, acc: Cash, cat: cat('Utilities'), desc: 'Electricity' }); e({ type: 'gift', gk: 'zakat', date: d(11), amount: 700, acc: Cash });
      ok(A.addTransfer({ date: d(12), amount: 10000, from: Cash, to: Bank }), 'transfer'); const card = e({ type: 'expense', date: d(13), amount: 12000, acc: Visa, cat: cat('Shopping'), desc: 'Fridge' });
      ok(A.emiCreateFor([card], { months: 6, rate: 0, fee: 0 }), 'emi');
      ok(A.addLoan({ name: 'Loan to Brien', type: 'given', person: id('ppl', "O'Brien & Sons"), amount: 8000, acc: Cash, date: d(14) }), 'loan'); ok(A.addLoan({ name: 'Loan from Lender', type: 'received', person: id('ppl', 'Lender'), amount: 20000, acc: Bank, date: d(15), rate: 9 }), 'loan2');
      ok(A.repayLoan(S.list('loan').find(l => l.name === 'Loan to Brien').id, { amount: 3000, acc: Cash, date: d(16) }), 'repay');
      ok(A.addSaving('dep', { name: 'DPS', bank: 'City', principal: 6000, acc: Cash, opened: d(17), rate: 8 }), 'dps'); ok(A.addSaving('fdr', { name: 'FDR one', bank: 'City', principal: 30000, acc: Bank, opened: d(18), maturity: (+y + 1) + '-01-18', rate: 10 }), 'fdr');
      e({ type: 'new_investment', date: d(19), amount: 20000, acc: Cash, inv: id('inv', 'Shop') }); e({ type: 'profit_received', date: d(20), amount: 1500, acc: Cash, inv: id('inv', 'Shop') });
      const rev = e({ type: 'expense', date: d(21), amount: 333, acc: Cash, cat: cat('Food'), desc: 'To be reversed' }); ok(A.reverseEntry(rev), 'reverse');
      ok(A.shopAdd('Rice 5 kg', 'Miniket'), 'shop'); ok(A.shopAdd('Oil'), 'shop2'); return out;""")
    ok(r == [], tag + ': a book with every kind of thing in it is made' + ('' if not r else ' — ' + ' | '.join(r)))
    # ---- export from the Reports page, for the period chosen there (All)
    J("U.showPage('reports')"); pg.wait_for_timeout(150); pg.click('#main .chip[data-p=all]'); pg.wait_for_timeout(100)
    ok(pg.is_visible('#main [data-a=xlsx]') and 'Export everything to Excel' in pg.inner_text('#main [data-a=xlsx]'), tag + ': the Reports page has “Export everything to Excel”')
    pg.click('#main [data-a=xlsx]'); pg.wait_for_timeout(150)
    ok(pg.inner_text(L + 'h2') == 'Export to Excel' and pg.input_value(L + '[data-k=p]') == 'all', tag + ': it asks for the period of the reports, starting on the one chosen on the page (All time)')
    ok(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), tag + ': the form has no sideways scroll')
    pg.select_option(L + '[data-k=p]', 'custom'); pg.wait_for_timeout(80); pg.fill(L + '[data-k=f]', '2026-05-10'); pg.fill(L + '[data-k=t]', '2026-05-01'); pg.click(L + '[data-go]'); pg.wait_for_timeout(120)
    ok('must not be after' in pg.inner_text(L + '.ferr'), tag + ': custom dates the wrong way round are refused'); pg.select_option(L + '[data-k=p]', 'all'); pg.wait_for_timeout(80)
    with pg.expect_download() as dl: pg.click(L + '[data-go]')
    path = os.path.join(OUT, 'export-%d.xlsx' % width); dl.value.save_as(path); pg.wait_for_timeout(200)
    ok(re.fullmatch(r'Daily Hishab \d{4}-\d\d-\d\d\.xlsx', dl.value.suggested_filename) is not None and not pg.locator('#layers .layer').count() and 'Excel file saved' in (pg.text_content('#toast') or ''), tag + ': one file is saved, named “Daily Hishab <date>.xlsx”, and the form closes')
    wb = openpyxl.load_workbook(path)
    ok(wb.sheetnames == DATA + REPORTS, tag + ': the file has %d tabs: the 11 parts of the book, then the 13 reports — %s' % (len(wb.sheetnames), ', '.join(wb.sheetnames)))
    grid = lambda name: [[c.value for c in row] for row in wb[name].iter_rows()]
    table = lambda name, head=0: (lambda g: [dict(zip(g[head], row)) for row in g[head + 1:]])(grid(name))
    bad = [(ws.title, c.coordinate, c.value) for ws in wb for row in ws.iter_rows() for c in row if isinstance(c.value, str) and re.search(r'\bundefined\b|\bNaN\b|\[object |Invalid Date|\bnull\b', c.value)]
    ok(not bad, tag + ': no cell holds broken text (undefined, NaN …)' + ('' if not bad else ' — %s' % bad[:3]))
    # ---- Entries against the book
    book = J("""const d = D(), B = S.S.B, b = L.balances(B, d); return { tx: S.list('tx').filter(t => t.st !== 'X').map(t => ({ id: t.id, date: t.date, amt: t.amt, desc: t.desc || '', rev: t.st === 'R' })),
      acc: S.list('acc').map(a => ({ name: a.name, bal: d.acc[a.id] || 0 })), ppl: S.list('ppl').map(p => ({ name: p.name, recv: L.owed(d.ppl[p.id]).recv, pay: L.owed(d.ppl[p.id]).pay })), net: b.netWorth, liquid: b.liquid, inv: b.inv, fdr: b.fdr, dep: b.dep };""")
    E = table('Entries'); byid = {e['ID']: e for e in E}
    ok(len(E) == len(book['tx']) and all(t['id'] in byid for t in book['tx']), tag + ': Entries has every entry (%d rows for %d entries)' % (len(E), len(book['tx'])))
    ok(all(isinstance(byid[t['id']]['Date'], datetime.datetime) and byid[t['id']]['Date'].strftime('%Y-%m-%d') == t['date'] and near(byid[t['id']]['Amount (BDT)'], t['amt']) and (byid[t['id']]['Description'] or '') == t['desc'] for t in book['tx']), tag + ': each row has its real date, its amount as a number and its description, word for word')
    ok(sum(1 for e in E if e['Status'] == 'Reversed') == sum(1 for t in book['tx'] if t['rev']) >= 1 and any(e['Foreign currency'] == 'USD' and near(e['Foreign amount'], 100) and near(e['Rate'], 118) for e in E), tag + ': reversed entries are marked, and a $ entry keeps its currency, amount and rate')
    ok(any((e['Description'] or '') == 'Lunch = “quoted”, comma' for e in E) and any(e['Project'] == 'Interior <A&B>' for e in E) and any(e['Person'] == "O'Brien & Sons" for e in E) and any(e['Person'] == 'করিম' for e in E), tag + ': quotes, commas, <, & and Bengali names come through unchanged')
    ws = wb['Entries']; ok(ws.freeze_panes == 'A2' and ws.auto_filter.ref and ws['A1'].font.b and ws['K2'].number_format == '#,##0.00' and ws['A2'].number_format == 'yyyy-mm-dd', tag + ': the header row is bold and stays in view, with filter buttons; dates and amounts are formatted')
    # ---- the other tabs against the book
    A_ = {a['Account']: a for a in table('Accounts') if a['Account'] != 'Total'}
    ok(set(A_) == set(a['name'] for a in book['acc']) and all(near(A_[a['name']]['Balance'], a['bal']) for a in book['acc']) and near(A_['PayPal']['Balance in BDT'], A_['PayPal']['Balance'] * 120) and A_['PayPal']['Currency'] == 'USD', tag + ': Accounts: every account with its balance; the $ wallet also in the main currency')
    ok(near(A_['City Visa']['Card outstanding'], 12000) and near(A_['City Visa']['Card limit'], 200000), tag + ': the credit card shows its limit and what is outstanding')
    P_ = {x['Name']: x for x in table('People') if x['Name'] != 'Total'}
    ok(set(P_) == set(x['name'] for x in book['ppl']) and all(near(P_[x['name']]['Owes me (BDT)'], x['recv']) and near(P_[x['name']]['I owe (BDT)'], x['pay']) for x in book['ppl']), tag + ': People: what each owes and is owed, as on Debts & Credits')
    Ln = {x['Loan']: x for x in table('Loans')}
    ok(near(Ln['Loan to Brien']['Amount (BDT)'], 8000) and near(Ln['Loan to Brien']['Repaid'], 3000) and near(Ln['Loan to Brien']['Left'], 5000) and Ln['Loan from Lender']['Kind'] == 'Loan I took' and near(Ln['Loan from Lender']['Left'], 20000), tag + ': Loans: amount, repaid and left')
    Dp = {x['Name']: x for x in table('Deposits & FDR')}; Iv = {x['Investment']: x for x in table('Investments')}
    ok(near(Dp['DPS']['Principal (BDT)'], 6000) and near(Dp['FDR one']['Principal (BDT)'], 30000) and isinstance(Dp['FDR one']['Maturity'], datetime.datetime) and near(Iv['Shop']['Capital (BDT)'], 20000) and near(Iv['Shop']['Profit received'], 1500), tag + ': Deposits & FDR and Investments')
    Pj = {x['Project']: x for x in table('Projects', 1)}
    ok(near(Pj['Interior <A&B>']['Income (period)'], 40000) and near(Pj['Interior <A&B>']['Costs (period)'], 15000) and near(Pj['Interior <A&B>']['Profit (period)'], 25000) and near(Pj['Interior <A&B>']['Profit (all time)'], 25000), tag + ': Projects: income ৳40,000 − costs ৳15,000 = profit ৳25,000')
    Ct = table('Categories'); Sh = {x['Item']: x for x in table('Shopping')}; Em = table('EMI plans')
    ok(any(c['Category'] == 'Food' and near(c['Monthly budget (BDT)'], 5000) for c in Ct) and any(c['Sub-Category'] for c in Ct) and Sh['Rice 5 kg']['Note'] == 'Miniket' and Sh['Oil']['Status'] == 'To buy', tag + ': Categories (with the budget) and the Shopping list (with the note)')
    ok(len(Em) == 1 and Em[0]['Card'] == 'City Visa' and near(Em[0]['Purchase (BDT)'], 12000) and Em[0]['Months'] == 6 and near(Em[0]['Each month'], 2000), tag + ': EMI plans: the ৳12,000 purchase over 6 months, ৳2,000 a month')
    S_ = {row[0]: row[1] for row in grid('Summary') if row and row[0]}
    ok(near(S_['Net worth'], book['net']) and near(S_['Available balance'], book['liquid']) and near(S_['FDR'], book['fdr']) and S_['Exported by'] == 'Rahim' and S_['Period of the reports'] == 'All time' and S_['Number of entries'] == len(E), tag + ': Summary: net worth ৳%s and available balance as on the Dashboard, who exported, the period' % format(book['net'], ',.2f'))
    ok(all(S_.get(nm) for nm in (DATA[1:] + REPORTS)), tag + ': Summary lists every tab with what is in it')
    # ---- each report tab against the report on the screen
    for rid, name in zip(['inc', 'exp', 'pnl', 'cf', 'txs', 'bs', 'nw', 'rec', 'pay', 'invr', 'bud', 'acc', 'ps'], REPORTS):
        pg.click('#main [data-a=report][data-id=%s]' % rid); pg.wait_for_timeout(140)
        seen = pg.evaluate("""() => { const out = []; document.querySelectorAll('.layer:last-child .sh-b .kv, .layer:last-child .sh-b .k').forEach(el => { const t = [...el.querySelectorAll(':scope > span, :scope > .l, :scope > .v')].map(x => x.textContent.replace(/\\s+/g, ' ').trim()); if (t.length >= 2) out.push([t[0], t[t.length - 1]]); }); return out; }""")
        all_amounts = [amount(x) for x in re.findall(r'[−-]?৳[−-]?\d[\d,]*(?:\.\d+)?', pg.inner_text(L + '.sh-b'))]
        g = grid(name); nums = [c for row in g for c in row if isinstance(c, (int, float))]; rows = {str(row[0]): row for row in g if row and row[0] is not None}
        miss = [lab for lab, val in seen if amount(val) is not None and not (lab in rows and any(near(c, amount(val)) for c in rows[lab][1:] if isinstance(c, (int, float))))]
        lost = [a for a in all_amounts if not any(near(a, c) for c in nums)]
        ok(g[0][0] == name and (len(seen) > 0 or len(all_amounts) > 0) and not miss and not lost, '%s: report “%s” — every line and every amount on the screen is in its tab (%d lines, %d amounts)%s' % (tag, name, len(seen), len(all_amounts), '' if not (miss or lost) else ' — MISSING %s %s' % (miss[:3], lost[:3])))
        pg.click(L + '.xbtn'); pg.wait_for_timeout(60)
    # ---- a period: the reports follow it, the Entries tab does not
    pg.click('#main .chip[data-p=last_year]'); pg.wait_for_timeout(100); pg.click('#main [data-a=xlsx]'); pg.wait_for_timeout(150); ok(pg.input_value(L + '[data-k=p]') == 'last_year', tag + ': with “Last year” chosen on the page, the form starts on Last year')
    with pg.expect_download() as dl: pg.click(L + '[data-go]')
    p2 = os.path.join(OUT, 'export-%d-lastyear.xlsx' % width); dl.value.save_as(p2); w2 = openpyxl.load_workbook(p2); inc = {str(r[0].value): r[1].value for r in w2['Income Report'].iter_rows() if r[0].value is not None and len(r) > 1}
    ok(near(inc.get('Net income'), 0) and w2['Entries'].max_row - 1 == len(E) and 'Dec' in str(w2['Summary']['B7'].value), tag + ': for last year (no entries) the Income report is ৳0, the Entries tab still has every entry, and the Summary says the period')
    # ---- the same button in Settings → Backup Center
    J("U.showPage('settings')"); pg.wait_for_timeout(150); pg.click('[data-a=bkOpen]'); pg.wait_for_timeout(100); pg.click('.bkc [data-a=xlsx]'); pg.wait_for_timeout(150)
    ok(pg.inner_text(L + 'h2') == 'Export to Excel', tag + ': Settings → Backup Center has the same export'); pg.click(L + '.xbtn')
    # ---- LibreOffice opens it too (when it is installed)
    if shutil.which('soffice') and not mobile:
        out = tempfile.mkdtemp(prefix='dh-lo-'); subprocess.run(['soffice', '--headless', '--convert-to', 'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,-1', '--outdir', out, path], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120)
        ok(len(os.listdir(out)) == len(DATA) + len(REPORTS), tag + ': LibreOffice opens the file and reads all %d tabs' % (len(DATA) + len(REPORTS)))
    new = [e for e in errs if 'favicon' not in e]; ok(not new, tag + ': no errors in the browser console' + ('' if not new else ' — ' + ' | '.join(new[:3])))
    b.close()

with sync_playwright() as p:
    run(p, 390, 844, True)
    run(p, 1366, 768, False)
print('\n%d checks, %d failed' % (n, fails)); print('files: ' + OUT); sys.exit(1 if fails else 0)
