/* MoneyWise — fictional demo data, dated relative to today so every feature has something to show. */
(function (root) {
  'use strict';
  const MW = (root.MW = root.MW || {});
  function build(today) {
    const d = (n) => MW.calc.addDays(today, -n);
    const rows = [
      [27, 'in', 'Pocket Money', 2000, 'Monthly pocket money'],
      [20, 'out', 'Food & Snacks', 120, 'Canteen lunches'],
      [18, 'out', 'Travel', 150, 'Bus pass top-up'],
      [14, 'out', 'Education', 400, 'Reference books'],
      [12, 'in', 'Pocket Money', 1000, 'Extra pocket money'],
      [9, 'out', 'Food & Snacks', 80, 'Snacks with friends'],
      [5, 'out', 'Entertainment', 200, 'Movie night'],
      [3, 'out', 'Food & Snacks', 130, 'Pizza and chai']
    ];
    return {
      transactions: rows.map((r, i) => ({ id: 'demo-' + (i + 1), date: d(r[0]), type: r[1], category: r[2], amount: r[3], note: r[4], demo: true, createdAt: i + 1 })),
      goal: { name: 'New Headphones', target: 3000, date: MW.calc.addDays(today, 45), demo: true },
      budget: { amount: 1500, demo: true }
    };
  }
  MW.demo = { build };
})(typeof window !== 'undefined' ? window : this);
