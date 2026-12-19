/* MoneyWise — small UI toolkit: element builder, icons, toasts, modal + confirm dialog.
 * User text is always inserted with textContent (never innerHTML), so notes cannot inject markup. */
(function (root) {
  'use strict';
  const MW = (root.MW = root.MW || {});

  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    (function add(list) {
      for (const c of list) {
        if (Array.isArray(c)) add(c);
        else if (c === null || c === undefined || c === false) continue;
        else el.append(c.nodeType ? c : document.createTextNode(String(c)));
      }
    })(children);
    return el;
  }

  const ICONS = {
    dashboard: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM13 3v6h8V3zM3 21h8v-6H3z"/>',
    plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
    sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/>',
    down: '<path d="M12 5v14M5 12l7 7 7-7"/>',
    up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
    wallet: '<path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l2-3h12v3M16 13.5h2"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    alert: '<path d="M12 3l10 18H2zM12 10v5M12 18h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>',
    flame: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
    spark: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'
  };
  function icon(name, size) {
    const s = size || 18;
    const span = document.createElement('span');
    span.className = 'ico'; span.setAttribute('aria-hidden', 'true');
    span.innerHTML = '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
    return span;
  }

  function toast(message, kind) {
    const host = document.getElementById('toasts'); if (!host) return;
    const t = h('div', { class: 'toast toast-' + (kind || 'success'), role: 'status' },
      icon(kind === 'error' ? 'alert' : kind === 'info' ? 'info' : 'check', 18), h('span', { text: message }));
    host.append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 3400);
  }

  /** Opens a modal; returns a close() function. */
  function openModal(content, label, onClose) {
    const root = document.getElementById('modal-root');
    const prev = document.activeElement;
    const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': label || 'Dialog' }, content);
    const backdrop = h('div', { class: 'backdrop' }, box);
    function close() {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      document.body.classList.remove('modal-open');
      if (prev && prev.focus) prev.focus();
      if (onClose) onClose();
    }
    function onKey(e) {
      if (e.key === 'Escape') close();
      if (e.key === 'Tab') { // keep focus inside the dialog
        const f = box.querySelectorAll('button,input,select,textarea,[href]');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });
    document.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    root.append(backdrop);
    const auto = box.querySelector('[data-autofocus]') || box.querySelector('input,select,button');
    if (auto) auto.focus();
    return close;
  }

  /** Promise-based replacement for window.confirm (which is blocked in sandboxed frames). */
  function confirmDialog(opts) {
    return new Promise((resolve) => {
      let close;
      const done = (v) => () => { resolve(v); close(); };
      const body = h('div', {},
        h('h2', { class: 'modal-title', text: opts.title }),
        h('p', { class: 'modal-text', text: opts.message }),
        h('div', { class: 'modal-actions' },
          h('button', { class: 'btn btn-ghost', type: 'button', 'data-autofocus': true, onclick: done(false), text: 'Cancel' }),
          h('button', { class: 'btn ' + (opts.danger ? 'btn-danger' : 'btn-primary'), type: 'button', onclick: done(true), text: opts.confirmText || 'Confirm' })));
      close = openModal(body, opts.title, () => resolve(false));
    });
  }

  MW.ui = { h, icon, toast, openModal, confirmDialog };
})(typeof window !== 'undefined' ? window : this);
