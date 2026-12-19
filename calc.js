/* MoneyWise — pure calculation layer (no DOM, no storage).
 * Works in the browser (window.MW.calc) and in Node (module.exports) so it can be unit-tested.
 * Money is summed in paise (integers) to avoid floating-point drift. */
(function (root) {
  'use strict';

  const EXPENSE_CATEGORIES = ['Food & Snacks', 'Travel', 'Education', 'Entertainment', 'Shopping', 'Other'];
  const INCOME_CATEGORIES = ['Pocket Money', 'Gift', 'Other Income'];
  const ALL_CATEGORIES = EXPENSE_CATEGORIES.concat(INCOME_CATEGORIES);
  const INACTIVE_DAYS = 7;      // inactivity alert after this many days without a transaction
  const MAX_AMOUNT = 10000000;  // ₹1 crore sanity cap

  /* ---------- dates (all dates are local 'YYYY-MM-DD' strings) ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  function toDateStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayStr(now) { return toDateStr(now || new Date()); }
  function isValidDateStr(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  function dayNum(s) { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); }
  function diffDays(a, b) { return dayNum(a) - dayNum(b); }
  function addDays(s, n) {
    const dt = new Date((dayNum(s) + n) * 86400000);
    return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
  }
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(s) {
    if (!isValidDateStr(s)) return '—';
    const [y, m, d] = s.split('-').map(Number);
    return d + ' ' + MONTHS[m - 1] + ' ' + y;
  }
  /** "This Week" = today and the previous six calendar days. "This Month" = 1st of month → today. */
  function rangeFor(kind, today) {
    if (kind === 'week') return { from: addDays(today, -6), to: today };
    if (kind === 'month') return { from: today.slice(0, 8) + '01', to: today };
    return { from: '', to: '' };
  }

  /* ---------- formatting ---------- */
  const fmtInt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const fmtDec = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function fmtMoney(n) {
    const v = Math.round(Number(n) * 100) / 100;
    return Number.isInteger(v) ? fmtInt.format(v) : fmtDec.format(v);
  }
  /** One decimal at most, trailing ".0" removed. */
  function fmtPct(p) { return (Math.round(p * 10) / 10).toFixed(1).replace(/\.0$/, ''); }
  /** For progress: never round up to a number the user has not reached yet. */
  function floorPct(p) { return (Math.floor(p * 10) / 10).toFixed(1).replace(/\.0$/, ''); }
  const toPaise = (a) => Math.round(Number(a) * 100);

  /* ---------- validation ---------- */
  function parseAmount(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (s === '') return { error: 'Enter an amount.' };
    if (/^-/.test(s)) return { error: 'Amount cannot be negative.' };
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return { error: 'Enter a valid amount (numbers only, up to 2 decimals).' };
    const n = Number(s);
    if (!(n > 0)) return { error: 'Amount must be greater than zero.' };
    if (n > MAX_AMOUNT) return { error: 'Amount is too large (max ₹1,00,00,000).' };
    return { value: n };
  }
  function categoriesFor(type) { return type === 'in' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES; }

  function validateTransaction(input, today) {
    const errors = {};
    const date = String(input.date || '').trim();
    if (!date) errors.date = 'Please choose a date.';
    else if (!isValidDateStr(date) || Number(date.slice(0, 4)) < 2000) errors.date = 'Enter a valid date.';
    else if (date > today) errors.date = 'Future dates are not allowed.';

    if (input.type !== 'in' && input.type !== 'out') errors.type = 'Choose Money In or Money Out.';

    if (!input.category) errors.category = 'Please choose a category.';
    else if (!errors.type && !categoriesFor(input.type).includes(input.category)) errors.category = 'Choose a category that matches the type.';

    const amt = parseAmount(input.amount);
    if (amt.error) errors.amount = amt.error;

    const note = String(input.note || '').trim();
    if (note.length > 80) errors.note = 'Keep the note under 80 characters.';

    if (Object.keys(errors).length) return { ok: false, errors };
    return { ok: true, errors, value: { date, type: input.type, category: input.category, amount: amt.value, note } };
  }

  function validateGoal(input) {
    const errors = {};
    const name = String(input.name || '').trim();
    if (!name) errors.name = 'Give your goal a name.';
    else if (name.length > 40) errors.name = 'Keep the name under 40 characters.';
    const amt = parseAmount(input.target);
    if (amt.error) errors.target = amt.error.replace('Enter an amount.', 'Enter a target amount.');
    const date = String(input.date || '').trim();
    if (!date) errors.date = 'Choose a target date.';
    else if (!isValidDateStr(date) || Number(date.slice(0, 4)) < 2000 || Number(date.slice(0, 4)) > 2100) errors.date = 'Enter a valid date.';
    if (Object.keys(errors).length) return { ok: false, errors };
    return { ok: true, errors, value: { name, target: amt.value, date } };
  }

  /* ---------- totals & breakdown ---------- */
  function totals(txs) {
    let i = 0, e = 0;
    for (const t of txs) {
      const p = toPaise(t.amount);
      if (t.type === 'in') i += p; else if (t.type === 'out') e += p;
    }
    return { income: i / 100, expense: e / 100, balance: (i - e) / 100 };
  }
  function expenseByCategory(txs) {
    const map = {}; EXPENSE_CATEGORIES.forEach((c) => { map[c] = 0; });
    let total = 0;
    for (const t of txs) {
      if (t.type !== 'out') continue;
      const c = EXPENSE_CATEGORIES.includes(t.category) ? t.category : 'Other';
      const p = toPaise(t.amount); map[c] += p; total += p;
    }
    const items = EXPENSE_CATEGORIES.map((c, idx) => ({ category: c, idx, amount: map[c] / 100, pct: total > 0 ? (map[c] * 100) / total : 0 }));
    items.sort((a, b) => b.amount - a.amount || a.idx - b.idx);
    return { total: total / 100, items };
  }

  /* ---------- sorting & filtering ---------- */
  function sortTransactions(txs) {
    return txs.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)));
  }
  function inRange(date, from, to) { return (!from || date >= from) && (!to || date <= to); }
  function filterTransactions(txs, f) {
    const q = String(f.q || '').trim().toLowerCase();
    if (f.from && f.to && f.from > f.to) return [];
    return txs.filter((t) =>
      (!q || String(t.note || '').toLowerCase().includes(q)) &&
      (!f.cat || f.cat === 'all' || t.category === f.cat) &&
      (!f.type || f.type === 'all' || t.type === f.type) &&
      inRange(t.date, f.from, f.to));
  }
  function sumExpensesInRange(txs, from, to) {
    let p = 0; for (const t of txs) if (t.type === 'out' && inRange(t.date, from, to)) p += toPaise(t.amount);
    return p / 100;
  }
  function summary(txs, from, to) {
    const sub = txs.filter((t) => inRange(t.date, from, to));
    const tot = totals(sub); const cat = expenseByCategory(sub);
    return { income: tot.income, expense: tot.expense, net: tot.balance, count: sub.length, top: cat.total > 0 ? cat.items[0] : null };
  }
  function last7Days(txs, today) {
    const out = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(today, -i);
      out.push({ date: d, amount: sumExpensesInRange(txs, d, d) });
    }
    return out;
  }

  /* ---------- savings goal ---------- */
  /** Current savings = current balance (never below 0). Daily target = ceil(remaining ÷ days left). */
  function goalStatus(goal, balance, today) {
    if (!goal) return { state: 'none' };
    const savedP = Math.max(0, toPaise(balance));
    const targetP = toPaise(goal.target);
    const remainingP = Math.max(0, targetP - savedP);
    const days = diffDays(goal.date, today);
    const pct = targetP > 0 ? Math.min(100, (savedP / targetP) * 100) : 0;
    const base = { name: goal.name, date: goal.date, target: targetP / 100, saved: savedP / 100, remaining: remainingP / 100, days, pct, daily: null };
    if (savedP >= targetP) return Object.assign(base, { state: 'achieved' });
    if (days < 0) return Object.assign(base, { state: 'overdue', daysOver: -days });
    if (days === 0) return Object.assign(base, { state: 'due-today', daily: Math.ceil(remainingP / 100) });
    return Object.assign(base, { state: 'active', daily: Math.ceil(remainingP / (days * 100)) });
  }
  const MILESTONES = [25, 50, 75, 100];

  /* ---------- streak & badges ---------- */
  function noSpendStreak(txs, today) {
    if (!txs.length) return { current: 0, best: 0 };
    let first = txs[0].date; const spend = new Set();
    for (const t of txs) { if (t.date < first) first = t.date; if (t.type === 'out') spend.add(t.date); }
    if (first > today) return { current: 0, best: 0 };
    let current = 0; let d = today;
    while (d >= first && !spend.has(d)) { current++; d = addDays(d, -1); }
    let best = 0, run = 0;
    for (let x = first; x <= today; x = addDays(x, 1)) { if (spend.has(x)) run = 0; else { run++; if (run > best) best = run; } }
    return { current, best };
  }

  function badges(ctx) {
    const { txs, goal, budget, today } = ctx;
    const tot = totals(txs); const gs = goalStatus(goal, tot.balance, today);
    const streak = noSpendStreak(txs, today);
    const mRange = rangeFor('month', today);
    const monthSpend = sumExpensesInRange(txs, mRange.from, mRange.to);
    return [
      { id: 'first', name: 'First Step', desc: 'Record your first transaction', earned: txs.length >= 1 },
      { id: 'tracker', name: 'Consistent Tracker', desc: 'Record 10 transactions', earned: txs.length >= 10 },
      { id: 'planner', name: 'Goal Setter', desc: 'Create a savings goal', earned: !!goal },
      { id: 'saver', name: 'Healthy Balance', desc: 'Hold a balance of ₹1,000 or more', earned: tot.balance >= 1000 },
      { id: 'streak3', name: '3-Day No-Spend', desc: 'Go 3 days without spending', earned: streak.best >= 3 },
      { id: 'streak7', name: 'Week of Willpower', desc: 'Go 7 days without spending', earned: streak.best >= 7 },
      { id: 'budget', name: 'Budget Keeper', desc: 'Stay within this month’s budget', earned: budget > 0 && monthSpend > 0 && monthSpend <= budget },
      { id: 'achiever', name: 'Goal Getter', desc: 'Reach your savings goal', earned: gs.state === 'achieved' }
    ];
  }

  /* ---------- smart insights (everything computed from data) ---------- */
  function generateInsights(ctx) {
    const { txs, goal, budget, today } = ctx;
    const out = [];
    const tot = totals(txs);
    const gs = goalStatus(goal, tot.balance, today);

    if (!txs.length) {
      out.push({ id: 'empty', level: 'info', title: 'No transactions yet', text: 'Add your first transaction (or load demo data) and MoneyWise will start spotting patterns for you.' });
    }

    // Alert 1: daily savings recommendation
    if (gs.state === 'none') {
      out.push({ id: 'nogoal', level: 'info', title: 'Set a savings goal', text: 'Pick something to save for and MoneyWise will tell you how much to put aside each day.' });
    } else if (gs.state === 'achieved') {
      out.push({ id: 'goal', level: 'success', title: 'Goal reached! 🎉', text: 'Congratulations! You have saved ' + fmtMoney(gs.saved) + ' — enough for “' + gs.name + '” (' + fmtMoney(gs.target) + ').' });
    } else if (gs.state === 'overdue') {
      out.push({ id: 'goal', level: 'warning', title: 'Goal deadline passed', text: 'The target date for “' + gs.name + '” was ' + gs.daysOver + (gs.daysOver === 1 ? ' day' : ' days') + ' ago and you are ' + fmtMoney(gs.remaining) + ' short. Set a new target date to get a fresh daily plan.' });
    } else if (gs.state === 'due-today') {
      out.push({ id: 'goal', level: 'warning', title: 'Goal due today', text: 'Your goal “' + gs.name + '” is due today and you still need ' + fmtMoney(gs.remaining) + '.' });
    } else {
      out.push({ id: 'goal', level: 'info', title: 'Daily savings recommendation', text: 'Save ' + fmtMoney(gs.daily) + ' a day to reach your goal in ' + gs.days + (gs.days === 1 ? ' day.' : ' days.') });
    }

    // Alert 2: spending category insight
    const cats = expenseByCategory(txs);
    if (cats.total > 0) {
      const top = cats.items[0];
      out.push({ id: 'topcat', level: 'info', title: 'Spending category insight', text: top.category + ' account for ' + fmtPct(top.pct) + '% of your total spending.' });
    }

    // Expenses exceed income
    if (tot.expense > tot.income) {
      out.push({ id: 'overspend', level: 'danger', title: 'Expenses exceed income', text: 'You have spent ' + fmtMoney(tot.expense - tot.income) + ' more than you have received. Hold off on extras until your balance recovers.' });
    }

    // Spending trend: last 7 days vs the 7 days before
    if (txs.length) {
      const last = sumExpensesInRange(txs, addDays(today, -6), today);
      const prev = sumExpensesInRange(txs, addDays(today, -13), addDays(today, -7));
      if (last > prev) {
        out.push({ id: 'trend', level: 'warning', title: 'Spending is increasing', text: prev > 0
          ? 'You spent ' + fmtMoney(last) + ' in the last 7 days — up ' + fmtPct(((last - prev) / prev) * 100) + '% from ' + fmtMoney(prev) + ' the 7 days before.'
          : 'You spent ' + fmtMoney(last) + ' in the last 7 days, compared with nothing in the 7 days before.' });
      } else if (last < prev) {
        out.push({ id: 'trend', level: 'success', title: 'Spending is down', text: 'You spent ' + fmtMoney(last) + ' in the last 7 days — down ' + fmtPct(((prev - last) / prev) * 100) + '% from ' + fmtMoney(prev) + ' the 7 days before. Nice work!' });
      }
    }

    // Inactivity
    if (txs.length) {
      let latest = txs[0].date; for (const t of txs) if (t.date > latest) latest = t.date;
      const gap = diffDays(today, latest);
      if (gap >= INACTIVE_DAYS) {
        out.push({ id: 'inactive', level: 'warning', title: 'Time to catch up', text: 'No transaction recorded in ' + gap + ' days. Add any recent spending so your balance stays accurate.' });
      }
    }

    // Monthly budget (bonus)
    if (budget > 0) {
      const r = rangeFor('month', today); const spent = sumExpensesInRange(txs, r.from, r.to);
      const pct = (spent / budget) * 100;
      if (spent > budget) out.push({ id: 'budget', level: 'danger', title: 'Monthly budget exceeded', text: 'You have spent ' + fmtMoney(spent) + ' this month, ' + fmtMoney(spent - budget) + ' over your ' + fmtMoney(budget) + ' budget.' });
      else if (pct >= 80) out.push({ id: 'budget', level: 'warning', title: 'Close to your budget', text: 'You have used ' + fmtPct(pct) + '% of this month’s budget (' + fmtMoney(spent) + ' of ' + fmtMoney(budget) + ').' });
      else out.push({ id: 'budget', level: 'success', title: 'Within budget', text: 'You have used ' + fmtPct(pct) + '% of this month’s budget — ' + fmtMoney(budget - spent) + ' left to spend.' });
    }
    return out;
  }

  /* ---------- money coach (bonus) ---------- */
  function coachTips(ctx) {
    const { txs, goal, budget, today } = ctx;
    const tips = [];
    if (!txs.length) return ['Add a few transactions and your coach will suggest where you can save.'];
    const tot = totals(txs); const cats = expenseByCategory(txs); const gs = goalStatus(goal, tot.balance, today);
    if (cats.total > 0) {
      const top = cats.items[0];
      if (top.pct >= 35) {
        const cut = Math.round(top.amount * 0.2);
        if (cut > 0) tips.push('Most of your money goes to ' + top.category + ' (' + fmtPct(top.pct) + '%). Trimming it by just 20% would free up about ' + fmtMoney(cut) + '.');
      }
    }
    if (tot.income > 0) {
      const rate = (Math.max(0, tot.balance) / tot.income) * 100;
      tips.push(rate >= 20
        ? 'You are keeping ' + fmtPct(rate) + '% of what you receive — above the 20% saving rule of thumb. Keep it up!'
        : 'You are keeping only ' + fmtPct(rate) + '% of what you receive. Try the 20% rule: set aside one-fifth of each pocket-money top-up first.');
    }
    if (gs.state === 'active') {
      const week = sumExpensesInRange(txs, addDays(today, -6), today);
      tips.push('To hit your goal you need ' + fmtMoney(gs.daily) + ' a day. Last week you spent ' + fmtMoney(Math.round(week / 7)) + ' a day on average — each no-spend day helps.');
    }
    if (budget > 0) {
      const r = rangeFor('month', today); const spent = sumExpensesInRange(txs, r.from, r.to);
      const dim = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate();
      const left = dim - Number(today.slice(8, 10)) + 1;
      if (spent < budget) tips.push('You can spend about ' + fmtMoney(Math.floor((budget - spent) / left)) + ' a day for the rest of the month and still stay within budget.');
    }
    const s = noSpendStreak(txs, today);
    if (s.current >= 2) tips.push('You are on a ' + s.current + '-day no-spend streak. Protect it!');
    if (!tips.length) tips.push('Great job keeping on top of things. Keep logging every rupee.');
    return tips;
  }

  const api = {
    EXPENSE_CATEGORIES, INCOME_CATEGORIES, ALL_CATEGORIES, INACTIVE_DAYS, MAX_AMOUNT, MILESTONES,
    toDateStr, todayStr, isValidDateStr, diffDays, addDays, fmtDate, rangeFor,
    fmtMoney, fmtPct, floorPct, parseAmount, categoriesFor,
    validateTransaction, validateGoal, totals, expenseByCategory, sortTransactions, filterTransactions,
    sumExpensesInRange, summary, last7Days, goalStatus, noSpendStreak, badges, generateInsights, coachTips
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.MW = root.MW || {}; root.MW.calc = api; }
})(typeof window !== 'undefined' ? window : this);
