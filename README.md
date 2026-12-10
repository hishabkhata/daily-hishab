# Daily Hishab 1.0

A new Daily Hishab, written from scratch and numbered **version 1.0**. Below, "the old app" means v3.22. Same accounting, same look, far fewer parts.

## Builds 5 to 8 — new look (December 2026)

Nothing in the accounting changed; every figure is worked out as before. What changed is how the app looks and a few things on the screen.

- **Dashboard laid out like a banking app.** On a phone the top bar is coloured and, on the Dashboard, shows the profile picture with a greeting. Under it: the account card, a grid of eight shortcuts (Expense, Income, Transfer, Payment, Pay Bill, Shopping, Reports, All pages), then Income & expense for the chosen period, the balance boxes and the recent entries.
- **Balances are hidden until asked for.** Available Balance and Net Worth show dots, and the Balances section (Cash, Bank & Mobile, wallets, deposits, investments, receivable, payable, card due) is not shown, until the user taps **Tap for balance** (or *Show*). They are hidden again when the user taps once more, leaves the Dashboard, puts the app in the background, or locks or reopens it. Income, Expense and the recent entries of the period are not hidden.
- **Account on the card.** *Change* on the account card lets the user pick which account the card shows — all accounts together (Available Balance) or one account. The choice is remembered on the device.
- **Profile picture.** *Settings → You → Add photo.* The picture is cut square, made small (192 px, about 10 KB) and saved in the user's record, so it follows the user to their other devices. It shows in the header, the sidebar, the Dashboard, Users & staff and on the PIN screen. Without a picture the initial is shown, as before.
- **Category and Sub-Category: search, or add what you typed — everywhere.** The entry form, the Fee category (entry form and Shopping checkout), each Shopping List item and the Categories page. Typing a name that is not in the list offers *+ Add Category “name”*, which saves it and chooses it at once.
- **Shopping List: a note on every item** (brand, size, which shop…). The note is shown in the checkout summary and in Shopping history, and is kept in the Notes of the expense entry.
- **Colour** (*Settings → Appearance*, closed until *Change* is tapped): eight single colours, five gradients (two or three colours across the top) and five colour sets (one colour for the top, one for buttons, one for the round +). Green is as before. Kept on the device. The list is in `docs/js/theme.js`; add a line there to add a theme.
- Line icons in place of emoji in the menus and lists; the + menu, “All pages” and the pick lists open from the bottom on a phone.
- **Cards.** An account card is in two parts: the name at the left on a light tint of the account's own colour (close to the brand's for known names such as bKash, Nagad, Rocket and the larger banks and wallets; otherwise a colour from a fixed set), the amount at the right. Investment, project and credit-card cards have the name on a coloured strip at the top, the amount at the left under it and the details at the right. A note is written under its card, not inside it — this goes for the figure boxes too (for example “incl. project profit…” under Income).
- **Balances on the Dashboard** is a lightly coloured card: while balances are hidden it is only its heading with *Show*; shown, the boxes are inside it.
- **The coloured top of the Dashboard** (phone) ends just under *Tap for balance*; the rest of the account card hangs below it.
- **Entries** are in two parts: at the left what it was, with the category and the account under it; at the right, in its own panel, the amount and the date (green for money in, red for money out). Labels such as *Reversed*, *বাকি* or the project are on a line of their own, only when there is one.
- **Accounts and Investments**: the row of buttons at the top is one line of small icons.
- **Projects** has the period chips (it starts on *All*); the figures and each project's own page follow the chosen period.
- **Income Tax → Tax report — step by step.** A report that follows the return for a natural person (IT-11GA2023) in eight steps: basic information; income by head (serials 1–11, with the Schedule 4 summary for business income); investment for rebate (Schedule 5); tax computation (serials 12–19); tax already paid (20–26); expenses of the year (IT-10BB2023); assets and liabilities at the end of the income year, with the check that net wealth adds up (IT-10B2023); and a list of what to do before submitting. Each income source is put under a head by its name and can be moved to another; a figure the app does not have is marked *fill in*. *Print / PDF* prints it; *Download* saves it as one `.html` file that opens in any browser. The figures are the same ones the Income Tax page shows (`taxCalc` in `docs/js/taxreport.js` serves both). It is an estimate, not tax advice.
- **Phone:** the header shows the logo with the page's name beside it (the greeting on the Dashboard) and has no + (the round + of the bottom menu adds an entry). The bottom menu is Home · Shopping · + · Entries · More; Accounts is under More.
- **Debts & Credits** (the page that was *People*). Top row: *+ Person* at the left, the search box at the right. Then the open balances under three tabs — *All*, *Debts* (you owe them), *Credits* (they owe you) — worked out from the balance with each one, the largest first; the three totals above them are the totals of those tabs. Under that, everyone by name, as before. A person's **হিসাবের খাতা** is in the Entries style, with the balance after each entry.
- **Accounts:** *Loans* are rows in the Entries style (who and what at the left; what is left and the date at the right; a label when it is due or overdue). *Deposits & FDR* are cards — the name on a strip in the bank's colour, the money at the left, the terms at the right with a bar for how far it is to maturity, and under the card when it matures (or that it has matured) and about what it earns in a year.
- **Reports → Balance Sheet / Net Worth, Account Balances, Party Balances, Receivable, Payable:** the total first; assets and liabilities each with their share of the whole; accounts in groups as the two-part cards; people as rows in the Entries style.
- **Fixed:** *Show more* under a long list (more than 50 rows) opened the page menu instead of showing the rest.

`config.js` is not changed in this build — keep your own filled-in copy. `sw.js` is already at `BUILD = 8`. Two new files: `docs/js/theme.js` and `docs/js/taxreport.js`.

**The book now lives on the device.** It opens and saves at once, and works with no internet. One copy is kept as a file in the user's own Google Drive, which is how their other devices and their staff see the same book. The app's files are hosted on GitHub Pages.

| | Old app (v3.22) | Daily Hishab 1.0 |
|---|---|---|
| Where the book lives | Google Sheet, read and written through Apps Script on every open and every save | On the device; one file in the user's Google Drive for sync |
| Open the app (5,000 entries) | 1–2 s for Google to send the page, then the data | **0.3 s** (0.65 s on a slow phone) |
| Save an entry | 1–3 s round trip (hidden by a background queue) | **under 0.1 s** (0.3 s on a slow phone), nothing to queue |
| No internet | Offline screen | Works fully; syncs when the connection returns |
| Hosting | Firebase shell + Apps Script app in a frame | GitHub Pages only |
| Servers you run | Apps Script app (36 files) + Registry | Registry only (1 file) |
| Code | about 690 KB in 48 files | about 360 KB in 26 files |
| Google permission shown to users | Google Sheets (a "sensitive" scope: unverified-app warning, 100-user cap until verified) + Drive files + run when absent | Drive files used with this app only (not a sensitive scope) |

Speed was measured in Chrome with a 5,000-entry book; "slow phone" is the same test with the processor slowed four times.

## What is in this package

```
docs/                 the app — this folder is the website (GitHub Pages serves it)
  index.html, config.js, sw.js, manifest.webmanifest, about.html, privacy.html
  css/  js/  icons/  .well-known/
registry/Registry.gs  the one server: Google sign-in helper + License Keys (Apps Script)
tests/                calculation tests, real-browser tests, and a book made by the v3.22 code to compare against
```

## What stayed, what changed, what is gone

**Stayed, with the same results as v3.22** (checked figure by figure against the old code, see Tests): every entry type, service fees, ৳ and foreign currencies, $ income valued at the ৳ actually received, credit purchases (বাকি), dues and net settlement, loans, deposits and FDR, investments, projects and project profit, the Shopping List with discount / part payment / EMI, credit-card limits and EMI plans, income tax on net income, reports, budgets, Admin and Accountant roles with 5- and 6-digit PINs, Free plan with ads and Pro with a License Key, staff following the owner's plan, the Android-app-only Free plan, backups and restore.

**New**
- **Expense page:** one tick box, ticked by default — *Show bought on credit (বাকি and credit card)*. Untick it and the page shows only what was actually paid in cash, bank or mobile: a credit purchase counts only for the part that was paid, and credit-card purchases are left out. The choice is remembered.
- **Credit card bill, worked out automatically:** *Payable this month* (the bill of the last statement day, minus what has been paid since, with the pay-by date) and *Payable next month* (new purchases plus the EMI instalments of the next statement). Paying the card lowers this month at once; anything paid beyond it comes off next month. Needs the card's statement day and due day; without a statement day, calendar months are used.
- **Payments are expenses too.** *Pay Bill* (electricity, internet…), *Advance Payment* and *Make Payment* are now counted and listed on the Expense page, in the Dashboard's Expense, the Expense report, Profit & Loss and category budgets — under their category, or under the entry type when no category was chosen. They also stay on the Payments page. Nothing is counted twice: a purchase on credit (বাকি) is an expense in full on the day it is bought, so the *Make Payment* that clears that বাকি later is not a second expense; and paying back a loan is not an expense. With the Expense tick box off (only what was paid), the purchase counts for the part paid on the day and the later payment counts when it is made. *Add Payable (no cash)* is not an expense by itself — the payment is. Because of this, Net surplus is lower than v3 showed by the payments of the period.
- **Projects are kept apart from your own money.** An entry with a project picked is a cost or income *of that project*: it is listed and added up under Projects, not on the Expense or Income page. What does count as income is each project's **net profit** for the period (its income − costs − charges; a loss lowers income). The Income page lists the projects with their profit, the Expense page shows the project costs it left out, and the Dashboard, the Income / Expense reports and Profit & Loss follow the same rule. This part does not change Net surplus — only where the figures appear. An entry counts for a project only when a project is picked on it; choosing the category "Project Expense" alone does not do it (Income Tax → *Assign* finds those).
- **Every fee: Amount or Percent.** The service fee on an entry, the service fee at Shopping checkout and the EMI processing fee (at checkout and in *Convert to EMI*) can each be typed as an amount or as a percent. The form shows the amount it works out before you save, and that amount is what is stored. The percent is taken on the money that moves: the amount of the entry; for a purchase on credit, the part paid now; for an EMI, the purchase total.
- Works with no internet. Two tabs or two devices never overwrite each other: entries are merged one by one.
- FDR can be encashed (v3 had no way to close one). Flow reports (Income, Expense, P&L, Cash Flow) take a period.

**Changed — please read**
1. **The book is a file, not a Google Sheet.** Users can no longer open it in Google Sheets. *Settings → Export entries for Excel* gives a CSV; *Download a backup file* gives the whole book.
2. **Automatic backups run when the owner opens the app** (first sync of the day: 30 daily and 12 monthly kept), not at 2 a.m. by a timer.
3. **The PIN is checked on the device.** It stops people who pick up the phone. It is not a server check, because there is no server holding the book.
4. **Plan and ads are enforced by the app itself.** As in v3 ("a lock for ordinary users, not a security boundary"), someone technical could switch them off in their own browser. They would still only reach their own book.
5. **Reversing an entry** marks it Reversed; it no longer adds a second "REVERSAL:" row.
6. **A transfer out of a $ wallet** is shown at its own rate (the ৳ that arrived), where v3 showed the standard rate. No total uses that figure.
7. **Staff choose their own PIN** when they first open the invite link; there is no one-time code.

**Gone:** the Apps Script app and its installer, Firebase, the save queue and receipt numbers, the instant-open cache, remembered-device keys, the project check, the Recalculate button (balances are always worked out from the entries, so they cannot drift), fingerprint unlock (it was switched off in v3.22), XLSX export.

## Set-up

Until step 2–4 are done the app already works from GitHub: the book is kept on the device only, nothing is locked and no ads show. That is a good way to try it first.

### 1. Put the app on GitHub
1. Create a GitHub account and a **public** repository. Name it `YOURNAME.github.io` if you can: the app then lives at `https://YOURNAME.github.io/`, and the Android app can be verified (step 5). With any other name it lives at `https://YOURNAME.github.io/REPO/`.
2. Upload everything in this package, keeping the folders (*Add file → Upload files*, drag the folders in). Inside `docs` there is a file `.nojekyll` and a folder `.well-known`: names that start with a dot are often hidden on a computer, so check on GitHub that both arrived (GitHub Desktop uploads them without fuss).
3. *Settings → Pages → Build and deployment → Deploy from a branch → Branch `main`, folder `/docs` → Save.*
4. Open the address after a minute. Try the app.

Every time you upload changed files, **raise `BUILD` in `docs/sw.js`** (also after editing `config.js`). Phones keep the app stored for offline use and only fetch a new copy when that number changes.

### 2. Google Cloud
Use **the same Google Cloud project your v3 app uses** (the one from Step B of the old guide). Customers then see the same app name, and the new app may be allowed to find their old book for the one-tap import.

1. *APIs & Services → Library:* enable **Google Drive API** and **Google Picker API**.
2. *Google Auth Platform (OAuth consent screen):* scopes `openid`, `email`, `profile`, `.../auth/drive.file`. Home page `…/about.html`, privacy policy `…/privacy.html`. Set **Publishing status: In production** — in "Testing", Google signs every user out after 7 days.
3. *Credentials → Create credentials → OAuth client ID → Web application.*
   - Authorized JavaScript origins: `https://YOURNAME.github.io`
   - Authorized redirect URIs: the app's exact address with the final slash, e.g. `https://YOURNAME.github.io/`
   - Keep the **Client ID** and **Client secret**.
4. *Credentials → Create credentials → API key.* Restrict it to your website and to the Google Picker API. It is only used when a staff phone opens a shared book.

### 3. The Registry (sign-in helper and License Keys)
It reads the same *Licenses* sheet as v3, in the same format, so **keys you already sold keep working and every customer who activated one is Pro in the new app** as soon as they sign in with the same Google account.

To keep v3 running during the move, leave the old registry project alone and add a second one:
1. Go to `script.new`, paste `registry/Registry.gs`, and copy `registry/appsscript.json` into the manifest (*Project Settings → Show appsscript.json*).
2. *Project Settings → Script Properties:* add `REGISTRY_SHEET_ID` = the ID of your **Master Licenses** sheet (the long part of its address).
3. Run `REG_setup` once and authorize. Then fill the Script Properties `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from step 2.
4. *Deploy → New deployment → Web app → Execute as: Me · Who has access: Anyone.* Copy the `/exec` address.

New keys: run `REG_generate10`. Take a licence back: `REG_revoke('L…')`.

### 4. `docs/config.js`
Fill `GOOGLE_CLIENT_ID`, `REGISTRY_URL`, `GOOGLE_API_KEY`, `GOOGLE_APP_ID` (the project *number*), `UPGRADE_HELP`, `PLAY_URL`, `ANDROID_PACKAGE`, and the `ADS` block (`provider: 'test'` first, to see every placement). In `about.html` and `privacy.html` replace `OWNER-NAME-HERE` and `CONTACT-EMAIL-HERE`. Raise `VERSION` in `sw.js`, upload.

### 5. The Android app
The app is still a Trusted Web Activity, now pointing at the GitHub address.
- Build a new version at PWABuilder from the new address, with the **same Package ID and signing key**, and publish it as an update.
- Rename `docs/.well-known/assetlinks.TEMPLATE.json` to `assetlinks.json` and fill it in. It must be reachable at `https://YOURNAME.github.io/.well-known/assetlinks.json`, which needs the `YOURNAME.github.io` repository (or a custom domain).
- Until customers update, their installed app still opens the old Firebase address, so keep v3 running until the update is out.

### 6. Moving customers
A customer opens the new address and taps **Continue with Google** with the same account. Pro is recognised by itself. On the set-up screen they tick **"I used the old Daily Hishab — bring my data"**, choose a PIN, and then either:
- **Find my old book in Google Drive** (works if Google lets the new app see files the old app made, which depends on step 2 using the same project), or
- **Choose the Excel file**: in Google Sheets, open the old book → *File → Download → Microsoft Excel (.xlsx)*.

The import screen says whether every balance matches the old book before anything is saved. Entries, accounts, people, categories, projects, loans, deposits, the shopping list and its history, EMI plans, currencies and tax settings come across. Users and PINs do not: staff are invited again.

Entries made in the old app after the import are not carried over, so tell customers to stop using the old one once they have moved.

## Tests

Run from this folder: `npm test`, then `npm run serve` in one window and `npm run test:browser` in another (needs Python with Playwright and Chrome).

| Suite | Result | What it shows |
|---|---|---|
| `tests/import.test.mjs` | 13 passed | A book made by the **original v3.22 server and page code** (85 entries: every entry type, fees, $ wallets, an edit, reversals, loans, deposits, a project, shopping with discount and EMI, a card) is imported. Every account balance, due, loan, deposit, project, investment, card and EMI figure, each entry's ৳ value, tax income per source, project profit and net worth equal what the old code had. |
| `tests/actions.test.mjs` | 7 passed | The same entries typed into the new app end at the old app's balances. The card bill against a case worked by hand (this month, next month, after paying, after overpaying, on the next statement day). The Expense tick box. |
| `tests/core.test.mjs` | 12 passed | Two devices entering at the same time, a conflicting edit, a deletion, restore from a backup, roles, the Excel import, tax, EMI maths. |
| `tests/registry.test.mjs` | 6 passed | The Registry inside an imitation of Apps Script: sign-in exchange, keys, the Pro stamp for staff, and that a row written by the v3 registry is Pro in the new app. |
| `tests/browser/walk.py` | 556 passed | Real Chrome at phone size, a full PC window and a half-width window: set-up, the new header and Dashboard (balances hidden until “Tap for balance”, the account on the card, the shortcuts), profile picture, colour, category boxes that search and add, a note on a shopping item, the entry form, credit purchase, $ wallet, card bill and payment, the Expense tick box, payments counted as expenses (and a বাকি paid later not counted twice), fee as amount or percent, projects kept out of Income / Expense with their net profit counted as income, shopping and checkout, people, edit and reverse, reports, tax, staff PIN and roles, backup file, importing the old book (net worth equals the old app's), Back button, no sideways scroll on any page, no console errors, and the app with no internet. |
| `tests/browser/google.py` | 50 passed | Real Chrome against a **pretend Google**: sign-in, the book saved as one Drive file, Free-plan ads in each placement, upgrade with a key, backups and restore, a second device, entries from two devices at once, the hourly sign-in renewal, inviting staff, staff joining and following the owner's plan, removing staff, logout, Free only inside the Android app. |

### Before you sell — not verified here
These need real accounts and devices, which were not available:
1. **Real Google sign-in and real Drive.** The app follows Google's documented requests, and was tested against a simulation of them. Sign in with two real accounts on two real devices first.
2. **Staff joining.** Google lets an app see a shared file only after the user picks it in Google's file picker. That picker step is written but could not be run here. Test one invitation end to end.
3. **Finding the old book in Drive** from the new app (step 6). The Excel route does not depend on it.
4. **Real ads**, the real Android app and an iPhone.

## Limits to know
- The Registry runs on Apps Script: every phone asks it for a fresh Google pass about once an hour while in use. Google's free limit is 20,000 such calls a day, enough for a few thousand daily users.
- If two devices change the *same* entry before syncing, the later change wins.
- A sign-in is kept on the device so the app stays signed in. Logout removes it and the book from that device.
- The Free plan's ad rules are unchanged from v3.22, including the Google Play limit of one full-screen ad per three minutes.
