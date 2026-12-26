import { el, toast, friendlyError } from './ui.js';
import { faText } from './normalize.js';

// A value on a page that turns into an input when you click it (Enter = save, Esc = cancel, clicking elsewhere = save).
//  get()      current value          render(v) -> text / node shown when not editing
//  save(v)    stores it (throws on error)   type: 'text' | 'textarea' | 'select' (options: [{ value, label }])
export function inlineEdit({ get, render, save, type = 'text', options = [], required = false, num = false, hint = 'برای ویرایش کلیک کنید' }) {
  const host = el('span', { class: 'if-field', tabindex: '0', role: 'button', title: hint });
  function show() {
    host.classList.remove('editing');
    const content = [render(get())].flat(Infinity).filter((x) => x !== '' && x != null && x !== false);
    host.replaceChildren(...(content.length ? content : [el('span', { class: 'muted' }, '—')]));
  }
  function start() {
    if (host.classList.contains('editing')) return;
    host.classList.add('editing');
    const cur = get();
    let input;
    if (type === 'select') input = el('select', { 'aria-label': 'مقدار' }, options.map((o) => el('option', { value: o.value, selected: String(o.value) === String(cur ?? '') }, o.label)));
    else if (type === 'textarea') { input = el('textarea', { rows: 2, 'aria-label': 'مقدار' }); input.value = cur ?? ''; }
    else { input = el('input', { type: 'text', autocomplete: 'off', 'aria-label': 'مقدار', class: num ? 'ltr' : '' }); if (num) input.setAttribute('data-kind', 'num'); input.value = cur ?? ''; }
    host.replaceChildren(input);
    input.focus(); if (input.select && type !== 'select') input.select();
    let done = false;
    const finish = () => { done = true; show(); host.focus(); };
    async function commit() {
      if (done) return;
      const raw = type === 'select' ? input.value : faText(input.value);
      const v = type === 'select' ? raw : (raw || '');
      if (required && !v) { toast('این مقدار نمی‌تواند خالی باشد.', 'error', 3000); input.focus(); return; }
      if (String(v) === String(cur ?? '')) { finish(); return; }
      done = true; input.disabled = true;
      try { await save(v); toast('ذخیره شد.', 'ok', 1500); }
      catch (e) { console.error(e); toast(e.userMessage || friendlyError(e), 'error', 6000); }
      show(); host.focus();
    }
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!done) finish(); }
      else if (e.key === 'Enter' && !(type === 'textarea' && e.shiftKey)) { e.preventDefault(); commit(); }
    });
    if (type === 'select') input.addEventListener('change', commit);
    input.addEventListener('blur', () => setTimeout(() => { if (!done && document.activeElement !== input) commit(); }, 100));
  }
  host.addEventListener('click', (e) => { if (e.target.closest('a,button,input,select,textarea')) return; start(); });
  host.addEventListener('dblclick', (e) => { if (e.target.closest('.phone-btn')) start(); });
  host.addEventListener('keydown', (e) => { if (e.target === host && (e.key === 'Enter' || e.key === 'F2')) { e.preventDefault(); start(); } });
  show();
  return host;
}
