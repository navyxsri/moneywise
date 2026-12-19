// Run with:  node tests/calc.test.js
const assert = require('assert');
const c = require('../js/calc.js');
let passed = 0;
const t = (name, fn) => { try { fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name + '\n      ' + e.message); process.exitCode = 1; } };
const TODAY = '2026-12-19';
const tx = (date, type, category, amount, note = '') => ({ id: date + category + amount, date, type, category, amount, note });

t('totals: zero transactions', () => assert.deepStrictEqual(c.totals([]), { income: 0, expense: 0, balance: 0 }));
t('totals: only income', () => assert.strictEqual(c.totals([tx(TODAY, 'in', 'Gift', 500)]).balance, 500));
t('totals: only expense gives negative balance', () => assert.strictEqual(c.totals([tx(TODAY, 'out', 'Travel', 150)]).balance, -150));
t('totals: no float drift (0.1 + 0.2)', () => assert.strictEqual(c.totals([tx(TODAY, 'in', 'Gift', 0.1), tx(TODAY, 'in', 'Gift', 0.2)]).income, 0.3));

t('validation: accepts a good transaction', () => assert.ok(c.validateTransaction({ date: TODAY, type: 'out', category: 'Travel', amount: '150', note: 'bus' }, TODAY).ok));
t('validation: rejects zero', () => assert.match(c.validateTransaction({ date: TODAY, type: 'out', category: 'Travel', amount: '0' }, TODAY).errors.amount, /greater than zero/));
t('validation: rejects negative', () => assert.match(c.validateTransaction({ date: TODAY, type: 'out', category: 'Travel', amount: '-5' }, TODAY).errors.amount, /negative/));
t('validation: rejects text / exponent / 3 decimals', () => ['abc', '1e3', '1.234', '1,000'].forEach((a) => assert.ok(c.validateTransaction({ date: TODAY, type: 'out', category: 'Travel', amount: a }, TODAY).errors.amount)));
t('validation: rejects empty required fields', () => { const r = c.validateTransaction({}, TODAY); ['date', 'type', 'category', 'amount'].forEach((k) => assert.ok(r.errors[k], k)); });
t('validation: rejects future date', () => assert.match(c.validateTransaction({ date: '2026-12-20', type: 'out', category: 'Travel', amount: '5' }, TODAY).errors.date, /Future/));
t('validation: rejects impossible dates', () => ['2026-02-30', '2026-13-01', '2025-00-10', 'garbage', '1999-01-01'].forEach((d) => assert.ok(c.validateTransaction({ date: d, type: 'out', category: 'Travel', amount: '5' }, TODAY).errors.date, d)));
t('validation: accepts leap day, rejects non-leap', () => { assert.ok(c.isValidDateStr('2028-02-29')); assert.ok(!c.isValidDateStr('2027-02-29')); });
t('validation: category must match type', () => assert.ok(c.validateTransaction({ date: TODAY, type: 'in', category: 'Travel', amount: '5' }, TODAY).errors.category));

t('categories: percentages and ordering', () => {
  const r = c.expenseByCategory([tx(TODAY, 'out', 'Food & Snacks', 450), tx(TODAY, 'out', 'Travel', 550), tx(TODAY, 'in', 'Gift', 9999)]);
  assert.strictEqual(r.total, 1000); assert.strictEqual(r.items[0].category, 'Travel'); assert.strictEqual(r.items[0].pct, 55);
  assert.strictEqual(r.items.find((i) => i.category === 'Food & Snacks').pct, 45);
});

t('week = today + previous six days (7 calendar days)', () => {
  const r = c.rangeFor('week', TODAY); assert.strictEqual(r.from, '2026-12-13'); assert.strictEqual(r.to, TODAY);
  const list = [tx('2026-12-12', 'out', 'Other', 1), tx('2026-12-13', 'out', 'Other', 1), tx(TODAY, 'out', 'Other', 1)];
  assert.strictEqual(c.filterTransactions(list, r).length, 2);
});
t('week range crosses month/year boundary', () => assert.strictEqual(c.rangeFor('week', '2027-01-03').from, '2026-12-28'));
t('month = 1st → today', () => assert.deepStrictEqual(c.rangeFor('month', TODAY), { from: '2026-12-01', to: TODAY }));
t('filters combine: search + category + type + dates', () => {
  const list = [tx('2026-12-18', 'out', 'Food & Snacks', 50, 'Samosa'), tx('2026-12-18', 'out', 'Travel', 50, 'Samosa trip'), tx('2026-12-10', 'out', 'Food & Snacks', 50, 'Samosa'), tx('2026-12-18', 'in', 'Gift', 50, 'samosa money')];
  assert.strictEqual(c.filterTransactions(list, { q: 'SAMOSA', cat: 'Food & Snacks', type: 'out', from: '2026-12-13', to: TODAY }).length, 1);
  assert.strictEqual(c.filterTransactions(list, { q: 'samosa', cat: 'all', type: 'all', from: '', to: '' }).length, 4);
  assert.strictEqual(c.filterTransactions(list, { q: '', cat: 'all', type: 'all', from: '2026-12-19', to: '2026-12-01' }).length, 0);
});
t('sorting: newest first', () => assert.deepStrictEqual(c.sortTransactions([tx('2026-12-01', 'in', 'Gift', 1), tx('2026-12-18', 'in', 'Gift', 2), tx('2026-12-10', 'in', 'Gift', 3)]).map((x) => x.date), ['2026-12-18', '2026-12-10', '2026-12-01']));

t('goal: daily savings rounds UP (never short)', () => {
  const g = { name: 'x', target: 1000, date: c.addDays(TODAY, 3) };
  const s = c.goalStatus(g, 0, TODAY); assert.strictEqual(s.daily, 334); assert.ok(s.daily * s.days >= s.remaining);
});
t('goal: exact division stays exact (₹1000 over 20 days = ₹50)', () => assert.strictEqual(c.goalStatus({ name: 'x', target: 1000, date: c.addDays(TODAY, 20) }, 0, TODAY).daily, 50));
t('goal: uses balance as savings, negative balance counts as 0', () => { const s = c.goalStatus({ name: 'x', target: 500, date: c.addDays(TODAY, 10) }, -200, TODAY); assert.strictEqual(s.saved, 0); assert.strictEqual(s.remaining, 500); });
t('goal: achieved', () => { const s = c.goalStatus({ name: 'x', target: 500, date: c.addDays(TODAY, 10) }, 500, TODAY); assert.strictEqual(s.state, 'achieved'); assert.strictEqual(s.pct, 100); });
t('goal: achieved even if deadline passed', () => assert.strictEqual(c.goalStatus({ name: 'x', target: 500, date: '2020-01-01' }, 900, TODAY).state, 'achieved'));
t('goal: overdue has no daily target', () => { const s = c.goalStatus({ name: 'x', target: 500, date: '2026-12-10' }, 100, TODAY); assert.strictEqual(s.state, 'overdue'); assert.strictEqual(s.daily, null); assert.strictEqual(s.daysOver, 9); });
t('goal: due today', () => { const s = c.goalStatus({ name: 'x', target: 500, date: TODAY }, 100, TODAY); assert.strictEqual(s.state, 'due-today'); assert.strictEqual(s.daily, 400); });
t('goal: pct display never rounds up to a false 100', () => assert.strictEqual(c.floorPct(99.96), '99.9'));
t('goal: validation', () => { assert.ok(!c.validateGoal({ name: '', target: '0', date: 'x' }).ok); assert.ok(c.validateGoal({ name: 'Buy Headphones', target: '2000', date: '2027-01-31' }).ok); });

t('insights: no transactions, no goal', () => { const i = c.generateInsights({ txs: [], goal: null, budget: 0, today: TODAY }); assert.ok(i.find((x) => x.id === 'empty')); assert.ok(!i.find((x) => x.id === 'topcat')); });
t('insights: daily savings + category share use real data', () => {
  const txs = [tx('2026-12-10', 'in', 'Pocket Money', 3000), tx('2026-12-18', 'out', 'Food & Snacks', 450), tx('2026-12-18', 'out', 'Travel', 550)];
  // balance 2000, goal 3100 → remaining 1100 over 20 days = 55/day
  const i = c.generateInsights({ txs, goal: { name: 'H', target: 3100, date: c.addDays(TODAY, 20) }, budget: 0, today: TODAY });
  assert.strictEqual(i.find((x) => x.id === 'goal').text, 'Save ₹55 a day to reach your goal in 20 days.');
  assert.strictEqual(i.find((x) => x.id === 'topcat').text, 'Travel account for 55% of your total spending.');
});
t('insights: change data → alerts change', () => {
  const base = [tx('2026-12-10', 'in', 'Pocket Money', 3000), tx('2026-12-18', 'out', 'Food & Snacks', 900), tx('2026-12-18', 'out', 'Travel', 100)];
  const a = c.generateInsights({ txs: base, goal: null, budget: 0, today: TODAY }).find((x) => x.id === 'topcat').text;
  const b = c.generateInsights({ txs: base.concat(tx('2026-12-18', 'out', 'Travel', 2000)), goal: null, budget: 0, today: TODAY }).find((x) => x.id === 'topcat').text;
  assert.match(a, /^Food & Snacks account for 90% /); assert.match(b, /^Travel account for 70% /);
});
t('insights: expenses exceed income → danger alert', () => assert.strictEqual(c.generateInsights({ txs: [tx(TODAY, 'out', 'Other', 50)], goal: null, budget: 0, today: TODAY }).find((x) => x.id === 'overspend').level, 'danger'));
t('insights: only income → no category alert, no overspend', () => { const i = c.generateInsights({ txs: [tx(TODAY, 'in', 'Gift', 50)], goal: null, budget: 0, today: TODAY }); assert.ok(!i.find((x) => x.id === 'topcat') && !i.find((x) => x.id === 'overspend')); });
t('insights: goal achieved → congratulations', () => assert.match(c.generateInsights({ txs: [tx(TODAY, 'in', 'Gift', 900)], goal: { name: 'Pen', target: 500, date: '2027-06-01' }, budget: 0, today: TODAY }).find((x) => x.id === 'goal').title, /Goal reached/));
t('insights: deadline passed → overdue message, no invalid daily target', () => { const g = c.generateInsights({ txs: [tx(TODAY, 'in', 'Gift', 100)], goal: { name: 'Pen', target: 500, date: '2026-12-01' }, budget: 0, today: TODAY }).find((x) => x.id === 'goal'); assert.match(g.title, /passed/); assert.ok(!/a day/.test(g.text)); });
t('insights: spending increase vs previous 7 days', () => {
  const txs = [tx('2026-12-01', 'in', 'Gift', 5000), tx('2026-12-10', 'out', 'Other', 100), tx('2026-12-18', 'out', 'Other', 250)];
  assert.match(c.generateInsights({ txs, goal: null, budget: 0, today: TODAY }).find((x) => x.id === 'trend').text, /up 150%/);
});
t('insights: inactivity after 7+ days', () => {
  assert.ok(c.generateInsights({ txs: [tx('2026-12-05', 'in', 'Gift', 5)], goal: null, budget: 0, today: TODAY }).find((x) => x.id === 'inactive'));
  assert.ok(!c.generateInsights({ txs: [tx('2026-12-15', 'in', 'Gift', 5)], goal: null, budget: 0, today: TODAY }).find((x) => x.id === 'inactive'));
});
t('insights: budget levels', () => {
  const lvl = (spent) => c.generateInsights({ txs: [tx('2026-12-10', 'in', 'Gift', 9999), tx('2026-12-10', 'out', 'Other', spent)], goal: null, budget: 1000, today: TODAY }).find((x) => x.id === 'budget').level;
  assert.strictEqual(lvl(500), 'success'); assert.strictEqual(lvl(850), 'warning'); assert.strictEqual(lvl(1200), 'danger');
});
t('streak: counts days since last spend, bounded by first record', () => {
  assert.deepStrictEqual(c.noSpendStreak([], TODAY), { current: 0, best: 0 });
  assert.strictEqual(c.noSpendStreak([tx('2026-12-10', 'in', 'Gift', 5), tx('2026-12-16', 'out', 'Other', 5)], TODAY).current, 3);
});
t('badges + coach return sensible output', () => {
  const x = { txs: [tx('2026-12-10', 'in', 'Gift', 1500)], goal: null, budget: 0, today: TODAY };
  assert.ok(c.badges(x).find((b) => b.id === 'first').earned); assert.ok(c.coachTips(x).length >= 1); assert.strictEqual(c.coachTips({ ...x, txs: [] }).length, 1);
});
t('formatting: Indian grouping, decimals only when needed', () => { assert.strictEqual(c.fmtMoney(123456), '₹1,23,456'); assert.strictEqual(c.fmtMoney(12.5), '₹12.50'); assert.strictEqual(c.fmtMoney(-500), '-₹500'); assert.strictEqual(c.fmtPct(45), '45'); assert.strictEqual(c.fmtPct(33.333), '33.3'); });

console.log('\n' + passed + ' tests passed' + (process.exitCode ? ' — WITH FAILURES' : ''));
