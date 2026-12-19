/* MoneyWise — application: state, views and event wiring. */
(function () {
  'use strict';
  const { calc, storage, demo, ui } = window.MW;
  const { h, icon, toast, openModal, confirmDialog } = ui;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const money = calc.fmtMoney;
  const today = () => calc.todayStr();

  const VIEWS = [
    { id: 'dashboard', label: 'Dashboard', title: 'Dashboard', icon: 'dashboard' },
    { id: 'add', label: 'Add', title: 'Add Transaction', icon: 'plus' },
    { id: 'history', label: 'History', title: 'Transaction History', icon: 'list' },
    { id: 'goals', label: 'Goals', title: 'Savings Goals', icon: 'target' },
    { id: 'insights', label: 'Insights', title: 'Smart Insights', icon: 'bulb' },
    { id: 'settings', label: 'Settings', title: 'Settings', icon: 'sliders' }
  ];
  const CAT_COLORS = ['#6c47ff', '#16143a', '#b9a7ff', '#f2709c', '#14b8a6', '#f5b942']; // indexed by EXPENSE_CATEGORIES order

  const loaded = storage.load();
  const state = { txs: loaded.txs, goal: loaded.goal, budget: loaded.budget, filters: { q: '', cat: 'all', type: 'all', from: '', to: '' }, view: 'dashboard' };

  const budgetAmount = () => (state.budget ? state.budget.amount : 0);
  const ctx = () => ({ txs: state.txs, goal: state.goal, budget: budgetAmount(), today: today() });
  const goalNow = () => calc.goalStatus(state.goal, calc.totals(state.txs).balance, today());

  function persist() {
    if (!storage.save(state)) toast('Could not save to this browser’s storage. Your changes may be lost on refresh.', 'error');
  }
  /** Re-render everything that depends on data. Called after every change. */
  function refresh() {
    renderDashboard(); renderHistory(); renderGoals(); renderInsights(); renderSettings();
  }
  function commit(message, kind) { persist(); refresh(); if (message) toast(message, kind); }

  /* ================= shared components ================= */
  function pill(isIn) {
    return h('span', { class: 'pill ' + (isIn ? 'pill-in' : 'pill-out') }, icon(isIn ? 'down' : 'up', 12), isIn ? 'Money In' : 'Money Out');
  }
  function txRow(t, withActions) {
    const isIn = t.type === 'in';
    return h('li', { class: 'tx ' + (isIn ? 'in' : 'out') + (withActions ? '' : ' no-act') },
      h('div', { class: 'tx-cat', text: t.category }),
      h('div', { class: 'tx-note', text: t.note || '—' }),
      h('div', { class: 'tx-amt', text: (isIn ? '+' : '−') + money(t.amount) }),
      h('div', { class: 'tx-meta' }, h('span', { class: 'tx-date', text: calc.fmtDate(t.date) }), h('span', { class: 'tx-type' }, pill(isIn))),
      withActions ? h('div', { class: 'tx-actions' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Edit ' + t.category + ' transaction of ' + money(t.amount), title: 'Edit', onclick: () => openEdit(t.id) }, icon('edit', 18)),
        h('button', { class: 'icon-btn danger', type: 'button', 'aria-label': 'Delete ' + t.category + ' transaction of ' + money(t.amount), title: 'Delete', onclick: () => deleteTx(t.id) }, icon('trash', 18))) : null);
  }
  function emptyState(title, text, actions) {
    return h('div', { class: 'empty' }, h('div', { class: 'empty-ico' }, icon('wallet', 28)), h('h3', { text: title }), h('p', { text }), actions ? h('div', { class: 'empty-actions' }, actions) : null);
  }
  function go(view) { location.hash = '#v-' + view; }

  /* ================= doughnut chart ================= */
  function doughnut(cats) {
    const R = 70, C = 2 * Math.PI * R, NS = 'http://www.w3.org/2000/svg';
    const wrap = h('div', { class: 'donut-wrap' });
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 200 200'); svg.setAttribute('class', 'donut'); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', cats.total > 0 ? 'Doughnut chart of spending by category. ' + cats.items.filter((i) => i.amount > 0).map((i) => i.category + ' ' + calc.fmtPct(i.pct) + ' percent').join(', ') : 'No spending yet');
    const mk = (cls, stroke) => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', 100); c.setAttribute('cy', 100); c.setAttribute('r', R); c.setAttribute('fill', 'none'); c.setAttribute('stroke-width', 26); c.setAttribute('class', cls); if (stroke) c.setAttribute('stroke', stroke); return c; };
    svg.append(mk('donut-track'));
    const center = h('div', { class: 'donut-center' }, h('div', { class: 'donut-label', text: 'Total spent' }), h('div', { class: 'donut-value', text: money(cats.total) }));
    const setCenter = (label, value) => { center.children[0].textContent = label; center.children[1].textContent = value; };
    const reset = () => setCenter('Total spent', money(cats.total));
    const visible = cats.items.filter((i) => i.amount > 0);
    let offset = 0; const segs = [];
    visible.forEach((it) => {
      const len = (it.pct / 100) * C; const gap = visible.length > 1 ? Math.min(3, len / 3) : 0;
      const c = mk('donut-seg', CAT_COLORS[it.idx]);
      c.setAttribute('stroke-dasharray', '0 ' + C); c.setAttribute('stroke-dashoffset', -offset);
      c.setAttribute('transform', 'rotate(-90 100 100)'); c.setAttribute('tabindex', '0');
      c.setAttribute('aria-label', it.category + ': ' + money(it.amount) + ', ' + calc.fmtPct(it.pct) + '%');
      const on = () => setCenter(it.category, money(it.amount));
      c.addEventListener('mouseenter', on); c.addEventListener('focus', on); c.addEventListener('click', on);
      c.addEventListener('mouseleave', reset); c.addEventListener('blur', reset);
      svg.append(c); segs.push([c, len - gap]);
      offset += len;
    });
    requestAnimationFrame(() => requestAnimationFrame(() => segs.forEach(([c, l]) => c.setAttribute('stroke-dasharray', Math.max(l, 0.5) + ' ' + C))));
    wrap.append(svg, center);

    const legend = h('ul', { class: 'legend' }, cats.items.slice().sort((a, b) => a.idx - b.idx).map((it) =>
      h('li', { class: it.amount > 0 ? '' : 'zero' },
        h('span', { class: 'dot', style: 'background:' + CAT_COLORS[it.idx] }),
        h('span', { class: 'lg-name', text: it.category }),
        h('span', { class: 'lg-amt', text: money(it.amount) }),
        h('span', { class: 'lg-pct', text: calc.fmtPct(it.pct) + '%' }))));
    return h('div', { class: 'donut-layout' }, wrap, legend);
  }

  /* ================= savings goal card ================= */
  function goalCard(gs, compact) {
    if (gs.state === 'none') {
      return emptyState('No savings goal yet', 'Set a goal with a target date and MoneyWise will work out your daily savings.',
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => go('goals'), text: 'Set a goal' }));
    }
    const pctText = gs.state === 'achieved' ? '100' : calc.floorPct(gs.pct);
    let daysTxt = gs.days + (Math.abs(gs.days) === 1 ? ' day' : ' days');
    if (gs.state === 'overdue') daysTxt = 'Overdue by ' + gs.daysOver + (gs.daysOver === 1 ? ' day' : ' days');
    if (gs.state === 'due-today') daysTxt = 'Due today';
    if (gs.state === 'achieved' && gs.days < 0) daysTxt = '—';
    let dailyTxt = '—';
    if (gs.state === 'active') dailyTxt = money(gs.daily) + ' / day';
    if (gs.state === 'due-today') dailyTxt = money(gs.daily) + ' today';
    if (gs.state === 'overdue') dailyTxt = 'Not applicable';

    const msg = {
      achieved: ['success', 'Congratulations! You’ve reached your goal of ' + money(gs.target) + '. 🎉'],
      overdue: ['warning', 'The deadline has passed and you’re ' + money(gs.remaining) + ' short. Set a new target date on the Goals page.'],
      'due-today': ['warning', 'Your goal is due today — you still need ' + money(gs.remaining) + '.'],
      active: ['info', 'Save ' + money(gs.daily) + ' a day for ' + gs.days + (gs.days === 1 ? ' day' : ' days') + ' to reach ' + money(gs.target) + '.']
    }[gs.state];

    const stats = [['Target', money(gs.target)], ['Saved', money(gs.saved)], ['Remaining', money(gs.remaining)], ['Target date', calc.fmtDate(gs.date)]];
    if (!compact) stats.push(['Days remaining', daysTxt], ['Daily savings needed', dailyTxt]);
    return h('div', { class: 'goal-card' },
      h('div', { class: 'goal-head' }, h('h3', { class: 'goal-name', text: gs.name }), h('span', { class: 'goal-pct', text: pctText + '%' })),
      h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.floor(gs.pct), 'aria-label': 'Savings goal progress' },
        h('div', { class: 'bar-fill' + (gs.state === 'achieved' ? ' done' : ''), style: 'width:' + gs.pct + '%' })),
      h('dl', { class: 'stats' + (compact ? ' compact' : '') }, stats.map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', { text: v })))),
      h('div', { class: 'note note-' + msg[0] }, icon(msg[0] === 'success' ? 'trophy' : msg[0] === 'warning' ? 'alert' : 'info', 18), h('span', { text: msg[1] })));
  }

  function insightNode(i) {
    const ic = { success: 'check', info: 'info', warning: 'alert', danger: 'alert' }[i.level];
    return h('li', { class: 'insight insight-' + i.level }, h('span', { class: 'insight-ico' }, icon(ic, 20)),
      h('div', {}, h('h4', { text: i.title }), h('p', { text: i.text })));
  }

  /* ================= dashboard ================= */
  function renderDashboard() {
    const root = $('#view-dashboard'); root.replaceChildren();
    const t = calc.totals(state.txs); const cats = calc.expenseByCategory(state.txs);
    const sorted = calc.sortTransactions(state.txs);

    if (!state.txs.length) {
      root.append(h('section', { class: 'card hero-empty' },
        h('h2', { text: 'Welcome to MoneyWise 👋' }),
        h('p', { text: 'Track what you receive and spend, set a savings goal, and get smart alerts. Start by adding a transaction or explore with fictional demo data.' }),
        h('div', { class: 'empty-actions' },
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => go('add'), text: 'Add first transaction' }),
          h('button', { class: 'btn btn-ghost', type: 'button', onclick: loadDemo, text: 'Load Demo Data' }))));
    }

    // Premium 3D-inspired welcome panel. The finance data and existing views remain unchanged.
    root.append(h('section', { class: 'mw-hero3d', 'aria-label': 'MoneyWise overview' },
      h('div', { class: 'mw-hero-copy' },
        h('div', { class: 'mw-eyebrow' }, h('span', { class: 'mw-live-dot' }), ' YOUR MONEY, IN MOTION'),
        h('h2', { text: 'Make every rupee', }),
        h('h2', { class: 'mw-gradient-text', text: 'move with purpose.' }),
        h('p', { text: 'A clearer view of what comes in, what goes out, and what you’re building next.' }),
        h('button', { class: 'btn mw-hero-btn', type: 'button', onclick: () => go('add') }, icon('plus', 17), ' Add transaction')),
      h('div', { class: 'mw-orbit-scene', 'aria-hidden': 'true' },
        h('div', { class: 'mw-orbit mw-orbit-one' }), h('div', { class: 'mw-orbit mw-orbit-two' }),
        h('div', { class: 'mw-coin' }, h('span', { class: 'mw-coin-symbol', text: '₹' }), h('span', { class: 'mw-coin-caption', text: 'MONEYWISE' })),
        h('div', { class: 'mw-float-card mw-float-top' }, h('span', { text: '✦' }), h('b', { text: 'Save smarter' })),
        h('div', { class: 'mw-float-card mw-float-bottom' }, h('span', { text: '↗' }), h('b', { text: 'Grow steadily' })))));

    root.append(h('section', { class: 'stat-grid', 'aria-label': 'Summary' },
      h('div', { class: 'stat stat-balance' }, h('span', { class: 'stat-ico' }, icon('wallet', 20)), h('div', { class: 'stat-label', text: 'Current Balance' }), h('div', { class: 'stat-value', id: 'balance', text: money(t.balance) }),
        h('div', { class: 'stat-sub', text: t.balance < 0 ? 'You’ve spent more than you received' : 'Money received − money spent' })),
      h('div', { class: 'stat' }, h('span', { class: 'stat-ico in', }, icon('down', 20)), h('div', { class: 'stat-label', text: 'Total Money Received' }), h('div', { class: 'stat-value', id: 'income', text: money(t.income) })),
      h('div', { class: 'stat' }, h('span', { class: 'stat-ico out' }, icon('up', 20)), h('div', { class: 'stat-label', text: 'Total Money Spent' }), h('div', { class: 'stat-value', id: 'expense', text: money(t.expense) }))));

    root.append(h('div', { class: 'grid-2' },
      h('section', { class: 'card' }, h('h2', { class: 'card-title', text: 'Spending Analytics' }),
        cats.total > 0 ? doughnut(cats) : emptyState('No spending yet', 'Add a “Money Out” transaction to see where your money goes.')),
      h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', { class: 'card-title', text: 'Savings Goal' }), state.goal ? h('a', { class: 'link', href: '#v-goals', text: 'Manage' }) : null), goalCard(goalNow(), true))));

    const ins = calc.generateInsights(ctx()).filter((i) => i.id !== 'empty').slice(0, 2);
    if (ins.length) root.append(h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', { class: 'card-title', text: 'Smart Insights' }), h('a', { class: 'link', href: '#v-insights', text: 'See all' })), h('ul', { class: 'insights' }, ins.map(insightNode))));

    root.append(h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', { class: 'card-title', text: 'Recent Transactions' }), sorted.length ? h('a', { class: 'link', href: '#v-history', text: 'View all' }) : null),
      sorted.length ? h('ul', { class: 'tx-list compact' }, sorted.slice(0, 5).map((x) => txRow(x, false))) : emptyState('No transactions yet', 'Your latest activity will show up here.')));
  }

  /* ================= transaction form (add + edit) ================= */
  function buildTxForm(opts) {
    const idp = opts.idp; const init = opts.tx || { type: 'out', date: today(), category: '', amount: '', note: '' };
    const f = { type: init.type };
    const err = (name) => h('p', { class: 'field-error', id: idp + '-' + name + '-err', 'aria-live': 'polite' });
    const errs = { date: err('date'), type: err('type'), category: err('category'), amount: err('amount'), note: err('note') };

    const typeRadios = ['out', 'in'].map((v) => {
      const input = h('input', { type: 'radio', name: idp + '-type', id: idp + '-type-' + v, value: v, checked: init.type === v });
      input.addEventListener('change', () => { f.type = v; fillCats(); });
      return h('label', { class: 'seg seg-' + v, for: idp + '-type-' + v }, input, h('span', {}, icon(v === 'in' ? 'down' : 'up', 16), v === 'in' ? 'Money In' : 'Money Out'));
    });
    const date = h('input', { type: 'date', id: idp + '-date', value: init.date, max: today(), required: true, 'aria-describedby': idp + '-date-err' });
    const cat = h('select', { id: idp + '-category', required: true, 'aria-describedby': idp + '-category-err' });
    const amount = h('input', { type: 'text', inputmode: 'decimal', id: idp + '-amount', placeholder: '0.00', value: init.amount === '' ? '' : String(init.amount), autocomplete: 'off', 'aria-describedby': idp + '-amount-err' });
    const note = h('input', { type: 'text', id: idp + '-note', maxlength: 120, placeholder: 'e.g. Canteen lunch', value: init.note || '', 'aria-describedby': idp + '-note-err' });

    function fillCats(keep) {
      const cur = keep !== undefined ? keep : cat.value;
      cat.replaceChildren(h('option', { value: '', text: 'Select category' }), ...calc.categoriesFor(f.type).map((c) => h('option', { value: c, text: c })));
      cat.value = calc.categoriesFor(f.type).includes(cur) ? cur : '';
    }
    fillCats(init.category);

    const field = (label, control, name, extra) => h('div', { class: 'field' }, h('label', { for: control.id, text: label }), extra || control, errs[name]);
    const submitBtn = h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: opts.submitLabel });
    const form = h('form', { class: 'form', novalidate: true },
      h('div', { class: 'field' }, h('span', { class: 'label', text: 'Transaction type' }), h('div', { class: 'seg-group', role: 'radiogroup', 'aria-label': 'Transaction type' }, typeRadios), errs.type),
      h('div', { class: 'row-2' }, field('Date', date, 'date'), field('Category', cat, 'category')),
      field('Amount (₹)', amount, 'amount', h('div', { class: 'money-input' }, h('span', { text: '₹' }), amount)),
      field('Description (optional)', note, 'note'),
      h('div', { class: 'form-actions' }, opts.onCancel ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: opts.onCancel, text: 'Cancel' }) : null, submitBtn));

    const controls = { date, category: cat, amount, note };
    function showErrors(errors) {
      let first = null;
      for (const k of Object.keys(errs)) {
        errs[k].textContent = errors[k] || '';
        const c = controls[k]; if (c) c.setAttribute('aria-invalid', errors[k] ? 'true' : 'false');
        if (errors[k] && !first) first = c || typeRadios[0].querySelector('input');
      }
      if (first) first.focus();
    }
    // clear an error as soon as the user edits that field
    for (const k of Object.keys(controls)) controls[k].addEventListener('input', () => { errs[k].textContent = ''; controls[k].setAttribute('aria-invalid', 'false'); });
    typeRadios.forEach((r) => r.addEventListener('change', () => { errs.type.textContent = ''; errs.category.textContent = ''; }));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const res = calc.validateTransaction({ date: date.value, type: f.type, category: cat.value, amount: amount.value, note: note.value }, today());
      showErrors(res.errors);
      if (res.ok) opts.onSubmit(res.value, { reset });
    });
    function reset() { amount.value = ''; note.value = ''; cat.value = ''; date.value = today(); date.max = today(); showErrors({}); }
    return form;
  }

  /* ================= add transaction view ================= */
  function renderAddView() {
    const root = $('#view-add'); root.replaceChildren();
    const banner = h('div', { class: 'success-banner', role: 'status', hidden: true });
    const form = buildTxForm({
      idp: 'add', submitLabel: 'Add Transaction',
      onSubmit(v, api) {
        state.txs.push(Object.assign({ id: storage.uid(), createdAt: Date.now(), demo: false }, v));
        api.reset(); commit('Transaction added', 'success');
        const bal = calc.totals(state.txs).balance;
        banner.hidden = false; banner.replaceChildren(icon('check', 18), h('span', { text: 'Saved ' + (v.type === 'in' ? '+' : '−') + money(v.amount) + ' · ' + v.category + '. Balance is now ' + money(bal) + '.' }));
      }
    });
    root.append(h('div', { class: 'grid-form' },
      h('section', { class: 'card' }, h('h2', { class: 'card-title', text: 'New transaction' }), banner, form),
      h('aside', { class: 'card tip-card' }, h('h3', { text: 'Quick tips' }),
        h('ul', { class: 'tips' }, h('li', { text: 'Log money as soon as you get or spend it — small amounts add up.' }), h('li', { text: 'Amounts are in Indian Rupees (₹) and must be greater than zero.' }), h('li', { text: 'Dates can’t be in the future. You can edit any entry later from History.' })))));
  }

  /* ================= edit / delete ================= */
  function openEdit(id) {
    const tx = state.txs.find((t) => t.id === id); if (!tx) return;
    let close;
    const form = buildTxForm({
      idp: 'edit', tx, submitLabel: 'Save changes', onCancel: () => close(),
      onSubmit(v) { Object.assign(tx, v); close(); commit('Transaction updated', 'success'); }
    });
    close = openModal(h('div', {}, h('h2', { class: 'modal-title', text: 'Edit transaction' }), form), 'Edit transaction');
  }
  async function deleteTx(id) {
    const tx = state.txs.find((t) => t.id === id); if (!tx) return;
    const ok = await confirmDialog({ title: 'Delete this transaction?', message: (tx.type === 'in' ? 'Money In' : 'Money Out') + ' · ' + tx.category + ' · ' + money(tx.amount) + ' on ' + calc.fmtDate(tx.date) + '. This can’t be undone.', confirmText: 'Delete', danger: true });
    if (!ok) return;
    state.txs = state.txs.filter((t) => t.id !== id);
    commit('Transaction deleted', 'info');
  }

  /* ================= history ================= */
  function buildHistoryShell() {
    const root = $('#view-history'); const f = state.filters;
    const q = h('input', { type: 'search', id: 'f-q', placeholder: 'Search description…', 'aria-label': 'Search by description', autocomplete: 'off' });
    const cat = h('select', { id: 'f-cat', 'aria-label': 'Filter by category' }, h('option', { value: 'all', text: 'All categories' }), ...calc.ALL_CATEGORIES.map((c) => h('option', { value: c, text: c })));
    const type = h('select', { id: 'f-type', 'aria-label': 'Filter by type' }, h('option', { value: 'all', text: 'All types' }), h('option', { value: 'in', text: 'Money In' }), h('option', { value: 'out', text: 'Money Out' }));
    const from = h('input', { type: 'date', id: 'f-from', 'aria-label': 'From date' });
    const to = h('input', { type: 'date', id: 'f-to', 'aria-label': 'To date' });
    const chips = [['all', 'All'], ['week', 'This Week'], ['month', 'This Month']].map(([k, label]) =>
      h('button', { class: 'chip', type: 'button', 'data-quick': k, onclick: () => { const r = calc.rangeFor(k, today()); f.from = r.from; f.to = r.to; from.value = r.from; to.value = r.to; renderHistory(); } , text: label }));
    const clear = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Clear filters', onclick: () => { Object.assign(f, { q: '', cat: 'all', type: 'all', from: '', to: '' }); q.value = ''; cat.value = 'all'; type.value = 'all'; from.value = ''; to.value = ''; renderHistory(); } });
    q.addEventListener('input', () => { f.q = q.value; renderHistory(); });
    cat.addEventListener('change', () => { f.cat = cat.value; renderHistory(); });
    type.addEventListener('change', () => { f.type = type.value; renderHistory(); });
    from.addEventListener('change', () => { f.from = from.value; renderHistory(); });
    to.addEventListener('change', () => { f.to = to.value; renderHistory(); });
    root.append(
      h('section', { class: 'card filters' },
        h('div', { class: 'search' }, icon('search', 18), q),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Quick filters' }, chips),
        h('div', { class: 'filter-grid' },
          h('label', { class: 'mini' }, h('span', { text: 'Category' }), cat), h('label', { class: 'mini' }, h('span', { text: 'Type' }), type),
          h('label', { class: 'mini' }, h('span', { text: 'From' }), from), h('label', { class: 'mini' }, h('span', { text: 'To' }), to)),
        h('div', { class: 'filter-foot' }, h('div', { id: 'hist-summary', class: 'hist-summary', 'aria-live': 'polite' }), clear)),
      h('section', { class: 'card list-card' }, h('div', { id: 'hist-body' })));
  }
  function renderHistory() {
    const body = $('#hist-body'); if (!body) return;
    const f = state.filters; const today_ = today();
    document.querySelectorAll('.chip').forEach((c) => { const r = calc.rangeFor(c.dataset.quick, today_); c.classList.toggle('active', r.from === f.from && r.to === f.to); c.setAttribute('aria-pressed', r.from === f.from && r.to === f.to); });
    const all = calc.sortTransactions(state.txs);
    const res = calc.filterTransactions(all, f);
    const t = calc.totals(res);
    const bad = f.from && f.to && f.from > f.to;
    $('#hist-summary').textContent = bad ? 'The start date is after the end date.' : res.length + ' of ' + all.length + ' transactions · In ' + money(t.income) + ' · Out ' + money(t.expense);
    body.replaceChildren();
    if (!all.length) { body.append(emptyState('No transactions yet', 'Add your first transaction to start building your history.', h('button', { class: 'btn btn-primary', type: 'button', onclick: () => go('add'), text: 'Add transaction' }))); return; }
    if (!res.length) { body.append(emptyState('No matching transactions', bad ? 'Fix the date range to see results.' : 'Try a different search or clear the filters.')); return; }
    body.append(h('ul', { class: 'tx-list' },
      h('li', { class: 'tx tx-head', 'aria-hidden': 'true' }, h('div', { class: 'th-cat', text: 'Category' }), h('div', { class: 'th-note', text: 'Description' }), h('div', { class: 'th-amt', text: 'Amount' }), h('div', { class: 'th-date', text: 'Date' }), h('div', { class: 'th-type', text: 'Type' }), h('div', { class: 'th-act', text: '' })),
      res.map((x) => txRow(x, true))));
  }

  /* ================= goals ================= */
  function buildGoalsShell() {
    const root = $('#view-goals');
    const g = state.goal || { name: '', target: '', date: '' };
    const name = h('input', { type: 'text', id: 'goal-name', maxlength: 60, placeholder: 'e.g. Buy Headphones', value: g.name, 'aria-describedby': 'goal-name-err' });
    const target = h('input', { type: 'text', inputmode: 'decimal', id: 'goal-target', placeholder: '2000', value: g.target === '' ? '' : String(g.target), autocomplete: 'off', 'aria-describedby': 'goal-target-err' });
    const date = h('input', { type: 'date', id: 'goal-date', value: g.date, 'aria-describedby': 'goal-date-err' });
    const E = { name: h('p', { class: 'field-error', id: 'goal-name-err' }), target: h('p', { class: 'field-error', id: 'goal-target-err' }), date: h('p', { class: 'field-error', id: 'goal-date-err' }) };
    const hint = h('p', { class: 'hint', id: 'goal-date-hint' });
    const form = h('form', { class: 'form', novalidate: true, id: 'goal-form' },
      h('div', { class: 'field' }, h('label', { for: 'goal-name', text: 'Goal name' }), name, E.name),
      h('div', { class: 'row-2' },
        h('div', { class: 'field' }, h('label', { for: 'goal-target', text: 'Target amount (₹)' }), h('div', { class: 'money-input' }, h('span', { text: '₹' }), target), E.target),
        h('div', { class: 'field' }, h('label', { for: 'goal-date', text: 'Target date' }), date, E.date)),
      hint,
      h('div', { class: 'form-actions' }, h('button', { class: 'btn btn-primary btn-block', type: 'submit', id: 'goal-save', text: state.goal ? 'Update goal' : 'Save goal' })));
    date.addEventListener('input', () => { hint.textContent = date.value && calc.isValidDateStr(date.value) && date.value < today() ? 'This date has already passed — the goal will show as overdue.' : ''; });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const res = calc.validateGoal({ name: name.value, target: target.value, date: date.value });
      let first = null;
      for (const k of ['name', 'target', 'date']) { E[k].textContent = res.errors[k] || ''; const c = { name, target, date }[k]; c.setAttribute('aria-invalid', res.errors[k] ? 'true' : 'false'); if (res.errors[k] && !first) first = c; }
      if (first) { first.focus(); return; }
      state.goal = Object.assign({ demo: false }, res.value);
      commit(res.value.name + ' saved as your savings goal', 'success');
    });
    root.append(
      h('div', { class: 'grid-2 goals-grid' },
        h('section', { class: 'card' }, h('h2', { class: 'card-title', text: 'Your savings goal' }), form),
        h('section', { class: 'card' }, h('h2', { class: 'card-title', text: 'Progress' }), h('div', { id: 'goal-progress' }))),
      h('section', { class: 'card', id: 'goal-explain' }));
  }
  function renderGoals() {
    const prog = $('#goal-progress'); if (!prog) return;
    const gs = goalNow(); const t = calc.totals(state.txs);
    prog.replaceChildren(goalCard(gs, false));
    if (gs.state !== 'none') {
      prog.append(h('div', { class: 'milestones' }, h('h4', { text: 'Milestones' }), h('ul', {}, calc.MILESTONES.map((m) => h('li', { class: gs.pct >= m ? 'hit' : '' }, icon(gs.pct >= m ? 'check' : 'target', 14), m + '%')))),
        h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: removeGoal, text: 'Remove goal' }));
    }
    const ex = $('#goal-explain'); ex.replaceChildren(h('h2', { class: 'card-title', text: 'How these numbers are calculated' }),
      h('ul', { class: 'explain' },
        h('li', {}, h('strong', { text: 'Current savings' }), ' = your current balance = money received − money spent = ' + money(t.income) + ' − ' + money(t.expense) + ' = ' + money(t.balance) + (t.balance < 0 ? ' (a negative balance counts as ₹0 saved).' : '.')),
        h('li', {}, h('strong', { text: 'Remaining' }), ' = target amount − current savings' + (gs.state !== 'none' ? ' = ' + money(gs.target) + ' − ' + money(gs.saved) + ' = ' + money(gs.remaining) + '.' : '.')),
        h('li', {}, h('strong', { text: 'Days remaining' }), ' = target date − today' + (gs.state !== 'none' ? ' (' + (gs.days >= 0 ? gs.days + ' days' : Math.abs(gs.days) + ' days ago') + ').' : '.')),
        h('li', {}, h('strong', { text: 'Daily savings required' }), ' = remaining ÷ days remaining, rounded up to the next rupee so you are never short on the deadline.')));
  }
  async function removeGoal() {
    if (!(await confirmDialog({ title: 'Remove savings goal?', message: 'Your transactions are not affected.', confirmText: 'Remove', danger: true }))) return;
    state.goal = null; const form = $('#goal-form'); form.reset(); ['goal-name', 'goal-target', 'goal-date'].forEach((i) => { $('#' + i).value = ''; });
    $('#goal-save').textContent = 'Save goal'; commit('Savings goal removed', 'info');
  }

  /* ================= insights ================= */
  function renderInsights() {
    const root = $('#view-insights'); root.replaceChildren();
    const c = ctx(); const td = today();
    const insights = calc.generateInsights(c);
    root.append(h('section', { class: 'card' }, h('h2', { class: 'card-title', text: 'Smart Alerts' }), h('ul', { class: 'insights' }, insights.map(insightNode))));

    root.append(h('section', { class: 'card coach' }, h('h2', { class: 'card-title' }, icon('spark', 20), ' Money Coach'), h('ul', { class: 'tips' }, calc.coachTips(c).map((t) => h('li', { text: t })))));

    const wk = calc.rangeFor('week', td), mo = calc.rangeFor('month', td);
    const sum = (title, sub, r) => { const s = calc.summary(state.txs, r.from, r.to); return h('div', { class: 'sum' }, h('h3', { text: title }), h('p', { class: 'muted', text: sub }), h('dl', { class: 'stats compact' },
      h('div', {}, h('dt', { text: 'Received' }), h('dd', { class: 'pos', text: money(s.income) })), h('div', {}, h('dt', { text: 'Spent' }), h('dd', { class: 'neg', text: money(s.expense) })), h('div', {}, h('dt', { text: 'Net' }), h('dd', { text: money(s.net) }))),
      h('p', { class: 'muted', text: s.top ? 'Top category: ' + s.top.category + ' (' + money(s.top.amount) + ')' : 'No spending in this period.' })); };
    root.append(h('section', { class: 'card' }, h('h2', { class: 'card-title', text: 'Weekly & Monthly Summary' }),
      h('div', { class: 'grid-2 tight' }, sum('Last 7 days', calc.fmtDate(wk.from) + ' – ' + calc.fmtDate(wk.to), wk), sum('This month', calc.fmtDate(mo.from) + ' – ' + calc.fmtDate(mo.to), mo)),
      barChart(calc.last7Days(state.txs, td))));

    const streak = calc.noSpendStreak(state.txs, td);
    const budgetCard = () => {
      if (!budgetAmount()) return h('p', { class: 'muted', text: 'No monthly budget set. Add one in Settings to track it here.' });
      const spent = calc.sumExpensesInRange(state.txs, mo.from, mo.to); const pct = Math.min(100, (spent / budgetAmount()) * 100);
      return h('div', {}, h('div', { class: 'goal-head' }, h('span', { text: money(spent) + ' of ' + money(budgetAmount()) }), h('span', { class: 'goal-pct', text: calc.fmtPct((spent / budgetAmount()) * 100) + '%' })),
        h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.floor(pct), 'aria-label': 'Monthly budget used' }, h('div', { class: 'bar-fill' + (spent > budgetAmount() ? ' over' : ''), style: 'width:' + pct + '%' })));
    };
    root.append(h('div', { class: 'grid-2' },
      h('section', { class: 'card' }, h('h2', { class: 'card-title' }, icon('flame', 20), ' No-Spend Streak'), h('div', { class: 'streak' }, h('span', { class: 'streak-num', text: streak.current }), h('span', { text: streak.current === 1 ? 'day without spending' : 'days without spending' })), h('p', { class: 'muted', text: 'Best streak: ' + streak.best + (streak.best === 1 ? ' day' : ' days') })),
      h('section', { class: 'card' }, h('h2', { class: 'card-title', text: 'Monthly Budget' }), budgetCard())));

    const bs = calc.badges(c);
    root.append(h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', { class: 'card-title', text: 'Achievement Badges' }), h('span', { class: 'muted', text: bs.filter((b) => b.earned).length + ' of ' + bs.length + ' earned' })),
      h('ul', { class: 'badges' }, bs.map((b) => h('li', { class: 'badge' + (b.earned ? ' earned' : '') }, h('span', { class: 'badge-ico' }, icon(b.earned ? 'trophy' : 'lock', 20)), h('div', {}, h('strong', { text: b.name }), h('small', { text: b.desc }), h('span', { class: 'sr-only', text: b.earned ? ' (earned)' : ' (locked)' })))))));
  }
  function barChart(days) {
    const NS = 'http://www.w3.org/2000/svg'; const W = 320, H = 150, pb = 22, pt = 18; const max = Math.max(1, ...days.map((d) => d.amount));
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'bars'); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Daily spending for the last 7 days: ' + days.map((d) => calc.fmtDate(d.date) + ' ' + money(d.amount)).join(', '));
    const bw = 28, gap = (W - 7 * bw) / 8; const dn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const el = (n, a, t) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t !== undefined) e.textContent = t; return e; };
    days.forEach((d, i) => {
      const x = gap + i * (bw + gap); const bh = d.amount > 0 ? Math.max(4, (d.amount / max) * (H - pb - pt)) : 0; const y = H - pb - bh;
      svg.append(el('rect', { x, y: H - pb - 3, width: bw, height: 3, rx: 1.5, fill: '#e6e1fb' }));
      if (bh) svg.append(el('rect', { x, y, width: bw, height: bh, rx: 6, fill: '#6c47ff' }));
      if (d.amount > 0) svg.append(el('text', { x: x + bw / 2, y: y - 5, 'text-anchor': 'middle', class: 'bar-val' }, '₹' + Math.round(d.amount)));
      const dow = dn[new Date(Number(d.date.slice(0, 4)), Number(d.date.slice(5, 7)) - 1, Number(d.date.slice(8, 10))).getDay()];
      svg.append(el('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle', class: 'bar-lbl' }, i === 6 ? 'Today' : dow));
    });
    return h('div', { class: 'bars-wrap' }, h('h3', { class: 'sub', text: 'Daily spending — last 7 days' }), svg);
  }

  /* ================= settings & demo data ================= */
  function renderSettings() {
    const root = $('#view-settings'); root.replaceChildren();
    const hasDemo = state.txs.some((t) => t.demo) || (state.goal && state.goal.demo) || (state.budget && state.budget.demo);
    const input = h('input', { type: 'text', inputmode: 'decimal', id: 'budget-input', placeholder: 'e.g. 1500', value: budgetAmount() ? String(budgetAmount()) : '', autocomplete: 'off', 'aria-describedby': 'budget-err' });
    const err = h('p', { class: 'field-error', id: 'budget-err' });
    const bform = h('form', { class: 'form', novalidate: true },
      h('div', { class: 'field' }, h('label', { for: 'budget-input', text: 'Monthly spending budget (₹)' }), h('div', { class: 'money-input' }, h('span', { text: '₹' }), input), err),
      h('div', { class: 'form-actions' }, budgetAmount() ? h('button', { class: 'btn btn-ghost', type: 'button', text: 'Remove budget', onclick: () => { state.budget = null; commit('Budget removed', 'info'); } }) : null, h('button', { class: 'btn btn-primary', type: 'submit', text: 'Save budget' })));
    bform.addEventListener('submit', (e) => {
      e.preventDefault(); const r = calc.parseAmount(input.value);
      if (r.error) { err.textContent = r.error; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
      state.budget = { amount: r.value, demo: false }; commit('Monthly budget saved', 'success');
    });
    root.append(
      h('div', { class: 'grid-2' },
        h('section', { class: 'card' }, h('h2', { class: 'card-title', text: 'Monthly budget' }), h('p', { class: 'muted', text: 'Optional. Track how much of your budget you’ve used this month.' }), bform),
        h('section', { class: 'card' }, h('h2', { class: 'card-title', text: 'Demo data' }), h('p', { class: 'muted', text: 'Fictional sample transactions, a ₹3,000 goal and a budget so you can explore every feature. Your own data is never overwritten.' }),
          h('div', { class: 'stack' },
            h('button', { class: 'btn btn-primary', type: 'button', onclick: loadDemo, text: 'Load Demo Data' }),
            h('button', { class: 'btn btn-ghost', type: 'button', disabled: !hasDemo, onclick: clearDemo, text: 'Clear demo data' })))),
      h('section', { class: 'card danger-zone' }, h('h2', { class: 'card-title', text: 'Your data' }),
        h('p', { class: 'muted', text: storage.persistent ? 'Everything is stored in this browser only (localStorage). There is no account, server or tracking.' : 'This browser is blocking storage, so data is kept only until you close or refresh the page.' }),
        h('p', { class: 'muted', text: state.txs.length + ' transactions saved' + (state.goal ? ' · 1 savings goal' : '') }),
        h('button', { class: 'btn btn-danger', type: 'button', onclick: clearAll, text: 'Delete all my data' })),
      h('p', { class: 'foot muted', text: 'MoneyWise — Track Smart. Save Better. Built for IAIB 2026.' }));
  }
  async function loadDemo() {
    if (state.txs.some((t) => t.demo)) { toast('Demo data is already loaded.', 'info'); return; }
    if (state.txs.length || state.goal) {
      const ok = await confirmDialog({ title: 'Add demo data?', message: 'You already have data. Demo transactions will be added alongside it — nothing is overwritten, and you can remove just the demo data later.', confirmText: 'Add demo data' });
      if (!ok) return;
    }
    const d = demo.build(today());
    state.txs = state.txs.concat(d.transactions);
    if (!state.goal) state.goal = d.goal;
    if (!state.budget) state.budget = d.budget;
    commit('Demo data loaded', 'success');
  }
  async function clearDemo() {
    if (!(await confirmDialog({ title: 'Clear demo data?', message: 'Only the demo transactions, demo goal and demo budget are removed. Anything you added yourself stays.', confirmText: 'Clear demo data', danger: true }))) return;
    state.txs = state.txs.filter((t) => !t.demo);
    if (state.goal && state.goal.demo) state.goal = null;
    if (state.budget && state.budget.demo) state.budget = null;
    const gf = $('#goal-form'); if (gf && !state.goal) { ['goal-name', 'goal-target', 'goal-date'].forEach((i) => { $('#' + i).value = ''; }); $('#goal-save').textContent = 'Save goal'; }
    commit('Demo data cleared', 'info');
  }
  async function clearAll() {
    if (!(await confirmDialog({ title: 'Delete all data?', message: 'This permanently removes every transaction, your goal and your budget from this browser.', confirmText: 'Delete everything', danger: true }))) return;
    state.txs = []; state.goal = null; state.budget = null;
    const gf = $('#goal-form'); if (gf) { ['goal-name', 'goal-target', 'goal-date'].forEach((i) => { $('#' + i).value = ''; }); $('#goal-save').textContent = 'Save goal'; }
    commit('All data deleted', 'info');
  }

  /* ================= navigation ================= */
  function buildNav() {
    VIEWS.forEach((v) => {
      $('#side-nav').append(h('a', { class: 'nav-link', href: '#v-' + v.id, 'data-view': v.id }, icon(v.icon, 20), h('span', { text: v.title })));
      $('#bottom-nav').append(h('a', { class: 'bn-link', href: '#v-' + v.id, 'data-view': v.id }, icon(v.icon, 22), h('span', { text: v.label })));
    });
  }
  function showView(id) {
    const v = VIEWS.find((x) => x.id === id) || VIEWS[0]; state.view = v.id;
    VIEWS.forEach((x) => { $('#view-' + x.id).hidden = x.id !== v.id; });
    document.querySelectorAll('[data-view]').forEach((a) => { if (a.dataset.view === v.id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('#page-title').textContent = v.title; document.title = v.title + ' · MoneyWise';
    window.scrollTo(0, 0);
    if (v.id === 'dashboard') renderDashboard();
  }
  function route() { const m = /^#v-(\w+)$/.exec(location.hash); showView(m ? m[1] : 'dashboard'); }

  /* ================= boot ================= */
  function boot() {
    buildNav(); renderAddView(); buildHistoryShell(); buildGoalsShell();
    refresh(); route();
    window.addEventListener('hashchange', route);
    $('#demo-btn').addEventListener('click', loadDemo);
    // keep "today" correct if the tab stays open past midnight
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); document.querySelectorAll('input[type=date]').forEach((d) => { if (d.max) d.max = today(); }); } });
    if (!storage.persistent) toast('Storage is blocked in this browser — data will not survive a refresh.', 'error');
  }
  boot();
})();
