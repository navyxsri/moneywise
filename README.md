# MoneyWise — Track Smart. Save Better.

A responsive, browser-based personal finance tracker for students, built for **IAIB 2026**.
Record money received and spent, see where it goes, set a savings goal with a deadline, and get smart alerts computed from your real data. No login, no backend, no API keys — everything is stored in your browser's `localStorage`.

## Features
**Mandatory (F1–F6)**
- **F1 Add Transaction** – date, Money In/Out, category, ₹ amount, optional note. Validation: required fields, amount > 0, no negatives/text/3-decimals, no impossible or future dates; clear messages + success toast.
- **F2 Transaction History** – newest first, Money In/Out labels, Indian ₹ formatting, saved in `localStorage` (survives refresh/reopen).
- **F3 Edit & Delete** – edit every field (same validation); delete asks for confirmation; totals, chart, goal and alerts update instantly.
- **F4 Search & Filters** – description search, category, type, date range and quick filters (All / This Week = today + previous 6 days / This Month); all combine live.
- **F5 Savings Goal** – name, target ₹, target date; shows saved, remaining, days left, daily savings needed, progress bar; congratulation and overdue states; explains the calculation on screen.
- **F6 Smart Insights** – daily-savings recommendation, top spending category %, expenses-exceed-income warning, spending-increase notice, no-transactions message, inactivity alert, goal-reached congratulation. Nothing is hard-coded.

**Bonus:** monthly budget, no-spend streak, savings milestones (25/50/75/100%), 8 achievement badges, weekly & monthly summaries with a 7-day chart, Money Coach tips, Load/Clear Demo Data (never overwrites your data).

**Dashboard:** total received, total spent, balance, animated doughnut chart (amount + % per category), goal progress, recent transactions.

## Technologies
HTML5, CSS3 (mobile-first, grid/flex, no framework), vanilla JavaScript (ES2018, no build step), `localStorage`, hand-written SVG charts (no chart library, no CDN — works offline). Tested with Node (`assert`) and Playwright + Chrome.

## Project structure
```
index.html          app shell
css/styles.css      design system + responsive layout
js/calc.js          pure calculation/validation/insight logic (unit-tested)
js/storage.js       localStorage wrapper with safe fallback
js/demo.js          fictional demo data
js/ui.js            DOM helpers, toasts, modal/confirm dialogs
js/app.js           views and event wiring
tests/calc.test.js  41 unit tests
screenshots/        desktop, tablet and mobile screenshots
```

## Run locally
1. Download/clone the folder and open `index.html` in any modern browser — that's it.
2. Optional local server: `python3 -m http.server 8000` then visit http://localhost:8000
3. Run the tests: `node tests/calc.test.js`

## Publish on GitHub Pages
1. Create a GitHub repository (e.g. `moneywise`) and push the files: `git init && git add . && git commit -m "MoneyWise" && git branch -M main && git remote add origin https://github.com/<you>/moneywise.git && git push -u origin main`
2. Repository → **Settings → Pages** → Source: *Deploy from a branch* → Branch `main`, folder `/ (root)` → Save.
3. After a minute the app is live at `https://<you>.github.io/moneywise/`. (Netlify Drop or Cloudflare Pages work too: just drag in the folder.)

## How each mandatory feature works
- **F1** – `validateTransaction()` in `calc.js` checks every field; errors appear under the field and focus jumps to the first one. On success the transaction is stored, a toast and banner confirm it, and all views re-render.
- **F2** – every change calls `storage.save()`; on load `storage.load()` sanitises the data (bad records are dropped, corrupted JSON doesn't crash). The list is sorted by date, newest first.
- **F3** – Edit opens a pre-filled modal using the same form and validation. Delete opens a confirmation dialog. Both call one `commit()` that saves and re-renders totals, chart, goal and alerts.
- **F4** – one `filterTransactions()` applies search + category + type + date range together on each keystroke/change. Quick chips just set the date range (`This Week` = today − 6 days → today).
- **F5** – Current savings = current balance (never below ₹0). Remaining = target − savings. Days = target date − today. Daily = ⌈remaining ÷ days⌉ so the goal is met on time. Achieved → congratulations; deadline passed → overdue message instead of a daily figure.
- **F6** – `generateInsights()` recomputes alerts from transactions, goal and budget on every change, e.g. “Save ₹55 a day to reach your goal in 20 days.” and “Travel account for 55% of your total spending.” (percentage = category ÷ total spending × 100).

## Notes
Dates are local-time `YYYY-MM-DD`; money is summed in paise to avoid floating-point errors. All sample data is fictional.
