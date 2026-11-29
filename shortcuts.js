import { el, toast } from './ui.js';
import { icon } from './icons.js';
import { getPref, setPref } from './prefs.js';

let registry = [];
export const setActions = (a) => { registry = a; };
export const getActions = () => registry;
export const getShortcuts = () => getPref('shortcuts', {}) || {};

// "F2", "Ctrl+Shift+K"... null = lone modifier, 'INVALID' = plain letter (would clash with typing)
export function comboFromEvent(e) {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
  let key;
  if (/^F\d{1,2}$/.test(e.key)) key = e.key;
  else if (/^Key[A-Z]$/.test(e.code || '')) key = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code || '')) key = e.code.slice(5);
  else return null;
  const mods = [];
  if (e.ctrlKey || e.metaKey) mods.push('Ctrl'); if (e.altKey) mods.push('Alt'); if (e.shiftKey) mods.push('Shift');
  return /^F\d/.test(key) || e.ctrlKey || e.metaKey || e.altKey ? [...mods, key].join('+') : 'INVALID';
}

// One global listener; actions come from the registry (set by app.js).
export function installShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.target?.getAttribute?.('data-capture') || document.querySelector('dialog[open]')) return;
    const combo = comboFromEvent(e);
    if (!combo || combo === 'INVALID') return;
    const map = getShortcuts();
    const id = Object.keys(map).find((k) => map[k] === combo);
    const action = id && registry.find((a) => a.id === id);
    if (action) { e.preventDefault(); action.run(); }
  });
}

// Editor: click a field and press the key combination you want.
export function shortcutEditor() {
  const msg = el('div', { class: 'form-error error', role: 'alert' });
  const body = el('tbody');
  const draw = () => {
    body.replaceChildren();
    const map = getShortcuts();
    for (const a of registry) {
      const input = el('input', { type: 'text', readonly: true, class: 'ltr key-capture', 'data-capture': '1', value: map[a.id] || '', placeholder: 'کلیک کنید و کلید را بزنید', 'aria-label': 'میانبر ' + a.label });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') return;
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'Delete') { clear(a.id); return; }
        const combo = comboFromEvent(e);
        if (!combo) return;
        if (combo === 'INVALID') { msg.textContent = 'میانبر باید با یکی از کلیدهای F1 تا F12 یا ترکیب Ctrl / Alt شروع شود تا هنگام تایپ مزاحم نشود.'; return; }
        const clash = Object.keys(getShortcuts()).find((k) => k !== a.id && getShortcuts()[k] === combo);
        if (clash) { msg.textContent = `«${combo}» قبلاً برای «${registry.find((x) => x.id === clash)?.label}» تعریف شده است.`; return; }
        msg.textContent = ''; setPref('shortcuts', { ...getShortcuts(), [a.id]: combo }); draw(); toast('میانبر ذخیره شد.', 'ok');
      });
      const rm = el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'حذف میانبر', title: 'حذف', disabled: !map[a.id] }, icon('x', 16));
      rm.addEventListener('click', () => clear(a.id));
      body.append(el('tr', {}, el('td', {}, a.label), el('td', {}, input), el('td', {}, rm)));
    }
  };
  const clear = (id) => { const m = { ...getShortcuts() }; delete m[id]; setPref('shortcuts', m); msg.textContent = ''; draw(); };
  draw();
  return el('div', {}, el('p', { class: 'muted small' }, 'روی فیلد کلیک کنید و ترکیب کلید دلخواه را بزنید (مثلاً F2 یا Ctrl+Shift+K). برای حذف: Backspace. بعضی ترکیب‌های رزروشدهٔ مرورگر (مثل Ctrl+T یا Ctrl+W) قابل استفاده نیستند.'),
    el('div', { class: 'table-wrap' }, el('table', {}, el('thead', {}, el('tr', {}, ['دستور', 'میانبر', ''].map((h) => el('th', {}, h)))), body)), msg);
}
