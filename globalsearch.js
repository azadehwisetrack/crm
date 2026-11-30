import { el, clear, toastError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { normFa, digitsEn } from './normalize.js';
import { formatDate } from './jalali.js';
import { openTaskDialog } from './dlg-task.js';

const cut = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

// Global search box shown at the top of every page. Typing searches accounts, persons and tasks at once
// (database function rpc_global_search) and groups the results. Arrow keys + Enter, or click, open a result.
export function createGlobalSearch() {
  const input = el('input', { type: 'search', placeholder: 'جستجو در اکانت‌ها، اشخاص و کارها…  ( / )', autocomplete: 'off', 'aria-label': 'جستجوی سراسری' });
  const panel = el('div', { class: 'gs-panel', hidden: true, role: 'listbox' });
  const root = el('div', { class: 'gsearch' }, icon('search', 16), input, panel);
  let flat = [], active = -1, seq = 0, timer = null;

  const hide = () => { panel.hidden = true; };
  const reset = () => { input.value = ''; flat = []; active = -1; seq++; hide(); };
  const go = (item) => { reset(); input.blur(); item.go(); };

  function markActive() {
    flat.forEach((it, i) => it.node.classList.toggle('active', i === active));
    const n = flat[active]?.node;
    if (n && n.scrollIntoView) n.scrollIntoView({ block: 'nearest' });
  }

  function note(text, cls = '') { clear(panel); flat = []; active = -1; panel.append(el('div', { class: 'gs-empty ' + cls }, text)); panel.hidden = false; }

  function draw(res) {
    clear(panel); flat = []; active = -1;
    const groups = [
      ['اکانت‌ها', res.accounts || [], (a) => ({
        main: [a.name, el('span', { class: 'muted' }, ' ' + (a.code || ''))], sub: [a.district, a.city].filter(Boolean).join('، '), go: () => { location.hash = '#/account/' + a.id; } })],
      ['اشخاص', res.persons || [], (p) => ({
        main: p.name || '(بدون نام)', sub: [p.mobile, p.account_name].filter(Boolean).join(' · '), go: () => { location.hash = p.account_id ? '#/account/' + p.account_id : '#/persons'; } })],
      ['کارها', res.tasks || [], (t) => ({
        main: cut(t.description, 90) || '(بدون شرح)', sub: [t.account_name, t.due_date ? formatDate(t.due_date) : '', t.status_name].filter(Boolean).join(' · '),
        go: async () => {
          try {
            const row = await api.task(t.id);
            if (!row) { location.hash = '#/account/' + t.account_id; return; }
            openTaskDialog({ task: row, onSaved: () => window.dispatchEvent(new HashChangeEvent('hashchange')) });
          } catch (e) { toastError(e); }
        } })],
    ];
    let any = false;
    for (const [label, items, build] of groups) {
      if (!items.length) continue;
      any = true;
      panel.append(el('div', { class: 'gs-head' }, el('span', {}, label), el('span', { class: 'muted' }, String(items.length))));
      for (const it of items) {
        const b = build(it);
        const node = el('div', { class: 'gs-item', role: 'option' }, el('span', { class: 'gs-main' }, b.main), b.sub ? el('span', { class: 'gs-sub' }, b.sub) : null);
        node.addEventListener('mousedown', (e) => e.preventDefault());   // keep focus in the input
        node.addEventListener('click', () => go(b));
        b.node = node; flat.push(b); panel.append(node);
      }
    }
    if (!any) { panel.append(el('div', { class: 'gs-empty' }, 'نتیجه‌ای پیدا نشد.')); }
    else { active = 0; markActive(); }
    panel.hidden = false;
  }

  async function doSearch() {
    const text = input.value.trim();
    if (!text) { reset(); return; }
    const digits = digitsEn(text).replace(/\D/g, '');
    if (normFa(text).length < 2 && digits.length < 3) { note('حداقل ۲ حرف (یا ۳ رقم برای شماره) بنویسید.', 'muted'); return; }
    const my = ++seq;
    try {
      const res = await api.globalSearch(text);
      if (my !== seq) return;
      draw(res || {});
    } catch (e) {
      if (my !== seq) return;
      note('جستجو ناموفق بود. دوباره تلاش کنید.', 'error');
    }
  }

  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(doSearch, 250); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && flat.length) { e.preventDefault(); active = (active + 1) % flat.length; markActive(); }
    else if (e.key === 'ArrowUp' && flat.length) { e.preventDefault(); active = (active - 1 + flat.length) % flat.length; markActive(); }
    else if (e.key === 'Escape') { reset(); input.blur(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (flat[active]) go(flat[active]); }
  });
  input.addEventListener('blur', () => setTimeout(hide, 150));
  input.addEventListener('focus', () => { if (flat.length || panel.childNodes.length) panel.hidden = false; });

  // "/" focuses the search when you are not typing somewhere else.
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    const t = e.target, tag = String(t?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable) return;
    e.preventDefault(); input.focus(); input.select();
  });

  return { root, input, focus: () => { input.focus(); input.select(); } };
}
