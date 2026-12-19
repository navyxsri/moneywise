/* MoneyWise — localStorage wrapper with graceful fallback to memory if storage is blocked. */
(function (root) {
  'use strict';
  const MW = (root.MW = root.MW || {});
  const calc = MW.calc;
  const KEYS = { txs: 'moneywise.v1.transactions', goal: 'moneywise.v1.goal', budget: 'moneywise.v1.budget' };
  const memory = {};

  function probe() {
    try { const k = '__mw_probe'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; } catch (e) { return false; }
  }
  const persistent = probe();

  function read(key) {
    try {
      const raw = persistent ? localStorage.getItem(key) : memory[key];
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; } // corrupted JSON → start clean rather than crash
  }
  function write(key, val) {
    try {
      const s = JSON.stringify(val);
      if (persistent) localStorage.setItem(key, s); else memory[key] = s;
      return true;
    } catch (e) { return false; }
  }

  function cleanTx(t) {
    if (!t || typeof t !== 'object') return null;
    if (t.type !== 'in' && t.type !== 'out') return null;
    if (!calc.isValidDateStr(t.date)) return null;
    const amount = Number(t.amount);
    if (!isFinite(amount) || amount <= 0) return null;
    const cats = calc.categoriesFor(t.type);
    return {
      id: String(t.id || uid()), date: t.date, type: t.type,
      category: cats.includes(t.category) ? t.category : cats[cats.length - 1],
      amount: Math.round(amount * 100) / 100, note: String(t.note || '').slice(0, 80),
      demo: !!t.demo, createdAt: Number(t.createdAt) || 0
    };
  }
  function uid() {
    try { if (crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* fall through */ }
    return 'tx-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function load() {
    const txsRaw = read(KEYS.txs);
    const txs = Array.isArray(txsRaw) ? txsRaw.map(cleanTx).filter(Boolean) : [];
    let goal = read(KEYS.goal);
    goal = goal && goal.name && Number(goal.target) > 0 && calc.isValidDateStr(goal.date)
      ? { name: String(goal.name).slice(0, 40), target: Number(goal.target), date: goal.date, demo: !!goal.demo } : null;
    let budget = read(KEYS.budget);
    budget = budget && Number(budget.amount) > 0 ? { amount: Number(budget.amount), demo: !!budget.demo } : null;
    return { txs, goal, budget };
  }
  function save(state) {
    const a = write(KEYS.txs, state.txs);
    const b = write(KEYS.goal, state.goal);
    const c = write(KEYS.budget, state.budget);
    return a && b && c;
  }
  MW.storage = { load, save, uid, persistent };
})(typeof window !== 'undefined' ? window : this);
