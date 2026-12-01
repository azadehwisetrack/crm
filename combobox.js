import { el, clear } from './ui.js';
import { normFa } from './normalize.js';

let uid = 0;

// Searchable chooser: the result list updates on EVERY typed character; pick with mouse, arrows + Enter.
// items: [{ id, text, sub?, name? }]   (name = the part used for "exact name" matching when text also carries e.g. a mobile number)
export function combobox({ items, placeholder = 'شروع به نوشتن کنید…', initialId = null, max = 50 }) {
  const listId = 'cb' + (++uid);
  const input = el('input', { type: 'text', autocomplete: 'off', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': listId, placeholder });
  const list = el('ul', { class: 'combo-list', role: 'listbox', id: listId, hidden: true });
  const root = el('div', { class: 'combo' }, input, list);
  const prepared = items.map((it) => ({ ...it, tkey: normFa(it.text), nkey: normFa(it.name ?? it.text), key: normFa([it.text, it.sub].filter(Boolean).join(' ')) }));
  let selected = null, active = -1, shown = [], isOpen = false;
  const listeners = [];
  const fire = () => listeners.forEach((cb) => cb(selected));

  function matches(q) {
    const n = normFa(q);
    if (!n) return prepared.slice(0, max);
    const starts = [], rest = [];
    for (const it of prepared) { if (it.tkey.startsWith(n)) starts.push(it); else if (it.key.includes(n)) rest.push(it); }
    return [...starts, ...rest].slice(0, max);
  }
  function draw() {
    clear(list);
    list.hidden = !isOpen;
    input.setAttribute('aria-expanded', String(isOpen));
    if (!isOpen) return;
    if (!shown.length) { list.append(el('li', { class: 'combo-empty' }, 'نتیجه‌ای پیدا نشد')); return; }
    shown.forEach((it, i) => {
      const li = el('li', { role: 'option', class: 'combo-item' + (i === active ? ' active' : ''), 'aria-selected': String(i === active) },
        el('span', { class: 'combo-text' }, it.text), it.sub ? el('span', { class: 'muted small' }, it.sub) : null);
      li.addEventListener('mousedown', (e) => { e.preventDefault(); choose(it); });
      list.append(li);
    });
  }
  function choose(it) { selected = it; input.value = it ? it.text : ''; isOpen = false; draw(); fire(); }
  function openList() { shown = matches(input.value); active = shown.length ? 0 : -1; isOpen = true; draw(); }
  // How many items have exactly the typed name (several people can share a name).
  const exactCount = () => { const n = normFa(input.value); return n ? prepared.filter((it) => it.nkey === n || it.tkey === n).length : 0; };

  input.addEventListener('input', () => { if (selected) { selected = null; fire(); } openList(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!isOpen) openList(); else if (shown.length) { active = (active + 1) % shown.length; draw(); } }
    else if (e.key === 'ArrowUp' && isOpen && shown.length) { e.preventDefault(); active = (active - 1 + shown.length) % shown.length; draw(); }
    else if (e.key === 'Enter' && isOpen && active >= 0) { e.preventDefault(); choose(shown[active]); }
    else if (e.key === 'Escape' && isOpen) { e.preventDefault(); e.stopPropagation(); isOpen = false; draw(); }
  });
  input.addEventListener('blur', () => {
    isOpen = false; draw();
    if (!selected && input.value.trim()) { const n = normFa(input.value); const exact = prepared.filter((it) => it.nkey === n || it.tkey === n); if (exact.length === 1) choose(exact[0]); }
  });
  if (initialId != null) { const it = prepared.find((p) => p.id === initialId); if (it) { selected = it; input.value = it.text; } }
  return { root, input, getItem: () => selected, setItem: choose, onChange: (cb) => listeners.push(cb), focus: () => input.focus(), exactCount };
}

// Labeled version used in forms.
export function comboField(labelText, items, opts = {}) {
  const cb = combobox({ items, ...opts });
  const hint = el('div', { class: 'hint muted small' });
  const id = 'cbf' + (++uid);
  cb.input.id = id;
  cb.input.addEventListener('blur', () => {
    if (!cb.input.value.trim() || cb.getItem()) { hint.textContent = ''; return; }
    hint.textContent = cb.exactCount() > 1 ? 'چند مورد با این نام هست؛ یکی را از فهرست (با شماره موبایل) انتخاب کنید.' : 'موردی با این نام پیدا نشد؛ از فهرست انتخاب کنید.';
  });
  cb.onChange(() => { hint.textContent = ''; });
  return { ...cb, root: el('div', { class: 'field' }, el('label', { for: id }, labelText), cb.root, hint), hint };
}
