import { el, friendlyError } from './ui.js';
import { icon } from './icons.js';
import { formatDate, parseDateInput, parseTimeInput } from './jalali.js';
import { attachDatePicker } from './calendar.js';

let uid = 0;
export function field(labelText, input, hintText = '') {
  const id = 'f' + (++uid);
  input.id = id;
  const hint = el('div', { class: 'hint muted small' }, hintText);
  const root = el('div', { class: 'field' }, el('label', { for: id }, labelText), input, hint);
  return { root, input, hint };
}

export function selectEl(opts, value = '') {
  return el('select', {}, opts.map((o) => el('option', { value: o.value, selected: String(o.value) === String(value), disabled: o.disabled }, o.label)));
}

function setHint(f, text, isError) {
  f.hint.textContent = text || '';
  f.hint.className = 'hint small ' + (isError ? 'error' : 'muted');
  f.input.classList.toggle('invalid', !!isError);
}

// Jalali date input with a calendar popup. value() -> {ok, iso|null, text}.
// Accepts 1405/08/12, 14050812, 1405812, t (today), Persian or English digits.
export function dateField(labelText, { iso = null, required = false } = {}) {
  const input = el('input', { type: 'text', class: 'ltr', autocomplete: 'off', placeholder: '1405/08/12', 'data-kind': 'num', 'aria-haspopup': 'dialog' });
  if (iso) input.value = formatDate(iso);
  const f = field(labelText, input);
  const wrap = el('div', { class: 'date-wrap' }, input, icon('calendar', 16));
  f.root.replaceChildren(f.root.childNodes[0], wrap, f.hint);
  attachDatePicker(input);
  function check() {
    const v = input.value.trim();
    if (!v) {
      if (required) { setHint(f, 'تاریخ را وارد کنید.', true); return { ok: false, iso: null }; }
      setHint(f, ''); return { ok: true, iso: null };
    }
    const r = parseDateInput(v);
    if (!r.ok) { setHint(f, r.error, true); return { ok: false, iso: null }; }
    setHint(f, r.warning || '', false);
    return { ok: true, iso: r.iso, text: r.text };
  }
  input.addEventListener('input', check);
  input.addEventListener('blur', () => { const r = check(); if (r.ok && r.text) input.value = r.text; });
  return { root: f.root, input, value: check };
}

// Time input: click selects everything; 9, 930, 9.30, 9:30 (any digits) become 09:30 when you leave the field.
export function timeField(labelText, def = '10:00') {
  const input = el('input', { type: 'text', class: 'ltr', autocomplete: 'off', value: def, placeholder: '10:00', 'data-kind': 'num' });
  const f = field(labelText, input);
  let justFocused = false;
  input.addEventListener('focus', () => { justFocused = true; setTimeout(() => input.select(), 0); });
  input.addEventListener('mouseup', (e) => { if (justFocused) { e.preventDefault(); justFocused = false; } });
  function check() {
    const r = parseTimeInput(input.value);
    if (!r.ok) { setHint(f, r.error, true); return { ok: false }; }
    setHint(f, ''); return { ok: true, text: r.text };
  }
  input.addEventListener('input', check);
  input.addEventListener('blur', () => { const r = check(); if (r.ok) input.value = r.text; });
  return { root: f.root, input, value: check };
}

// Wires a form: Enter submits, errors appear inline, button is disabled while busy.
export function wireForm(form, btn, errBox, fn) {
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    errBox.textContent = '';
    btn.disabled = true;
    try { await fn(); } catch (e) { console.error(e); errBox.textContent = e.userMessage || friendlyError(e); } finally { btn.disabled = false; }
  });
}
