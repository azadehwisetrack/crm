import { el, clear, openDialog, toast, friendlyError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { normFa } from './normalize.js';

export const TAG_COLORS = [['gray', 'خاکستری'], ['blue', 'آبی'], ['green', 'سبز'], ['amber', 'زرد'], ['red', 'قرمز'], ['purple', 'بنفش'], ['teal', 'سبزآبی'], ['pink', 'صورتی']];

export const tagBadge = (t) => el('span', { class: 'tag-badge c-' + (t.color || 'gray') }, t.name);

// The cell of the "تگ‌ها" column / the tags line of an account page: badges + a button that opens the chooser.
export function tagsView(tagObjs, onEdit) {
  const wrap = el('span', { class: 'tags-cell' }, ...tagObjs.map(tagBadge));
  if (onEdit) {
    const b = el('button', { type: 'button', class: 'tag-add', title: 'ویرایش تگ‌ها', 'aria-label': 'ویرایش تگ‌ها' }, icon(tagObjs.length ? 'edit' : 'plus', 13));
    b.addEventListener('click', onEdit);
    wrap.append(b);
  }
  return wrap;
}

// Checklist of tags with a search box. selected: Set of tag ids. Returns { root, getIds }.
function tagChecklist(tags, selected) {
  const list = el('div', { class: 'ff-list tag-list' });
  const search = el('input', { type: 'search', placeholder: 'جستجو در تگ‌ها…', 'aria-label': 'جستجو در تگ‌ها' });
  const sel = new Set(selected);
  function draw() {
    clear(list);
    const n = normFa(search.value);
    const shown = tags.filter((t) => !n || normFa(t.name).includes(n));
    if (!shown.length) list.append(el('div', { class: 'muted small ff-empty' }, tags.length ? 'تگی پیدا نشد.' : 'هنوز تگی تعریف نشده است. (تنظیمات ← تگ‌ها)'));
    for (const t of shown) {
      const cb = el('input', { type: 'checkbox', checked: sel.has(t.id) });
      cb.addEventListener('change', () => { if (cb.checked) sel.add(t.id); else sel.delete(t.id); });
      list.append(el('label', { class: 'ff-item' }, cb, tagBadge(t)));
    }
  }
  search.addEventListener('input', draw);
  draw();
  return { root: el('div', {}, search, list), getIds: () => [...sel], focus: () => search.focus() };
}

// Tags of ONE account. onSaved(tagIds) is called after saving.
export async function openAccountTagsDialog({ account, current = [], onSaved }) {
  let tags;
  try { tags = await api.tags(); } catch (e) { toast(friendlyError(e), 'error'); return; }
  const cl = tagChecklist(tags, current);
  const err = el('div', { class: 'form-error error', role: 'alert' });
  const ok = el('button', { type: 'submit', class: 'primary' }, 'ذخیره');
  const form = el('form', { class: 'dform', novalidate: true }, el('p', { class: 'muted' }, account.name), cl.root, err, el('div', { class: 'actions' }, ok));
  const { close } = openDialog('تگ‌های اکانت', form);
  cl.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; ok.disabled = true;
    try { const ids = cl.getIds(); await api.setAccountTags(account.id, ids); close(); toast('تگ‌ها ذخیره شد.', 'ok'); if (onSaved) onSaved(ids); }
    catch (ex) { console.error(ex); err.textContent = ex.userMessage || friendlyError(ex); ok.disabled = false; }
  });
}

// Add / remove tags on MANY accounts at once (the ticked rows of the accounts table).
export async function openBulkTagsDialog(rows, onDone) {
  let tags;
  try { tags = await api.tags(); } catch (e) { toast(friendlyError(e), 'error'); return; }
  const cl = tagChecklist(tags, []);
  const mode = el('select', { 'aria-label': 'عمل' }, el('option', { value: 'add' }, 'افزودن تگ‌های انتخاب‌شده به این اکانت‌ها'), el('option', { value: 'remove' }, 'برداشتن تگ‌های انتخاب‌شده از این اکانت‌ها'));
  const err = el('div', { class: 'form-error error', role: 'alert' });
  const ok = el('button', { type: 'submit', class: 'primary' }, `اعمال روی ${rows.length} اکانت`);
  const form = el('form', { class: 'dform', novalidate: true },
    el('p', { class: 'muted' }, `${rows.length} اکانت انتخاب شده است. تگ‌هایی را که می‌خواهید تیک بزنید.`),
    el('div', { class: 'field' }, el('label', {}, 'عمل'), mode), cl.root, err, el('div', { class: 'actions' }, ok));
  const { close } = openDialog('تگ‌گذاری گروهی', form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    const ids = cl.getIds();
    if (!ids.length) { err.textContent = 'حداقل یک تگ را تیک بزنید.'; return; }
    ok.disabled = true;
    try {
      await api.bulkTagAccounts(rows.map((r) => r.id), ids, mode.value === 'remove');
      close(); toast(mode.value === 'remove' ? 'تگ‌ها برداشته شد.' : 'تگ‌ها اضافه شد.', 'ok'); if (onDone) onDone();
    } catch (ex) { console.error(ex); err.textContent = ex.userMessage || friendlyError(ex); ok.disabled = false; }
  });
}

// The row used on an account page: the user's 5 most used tags as switches (grey = off, coloured = on), then "+" for the full list.
// Tags that are on but not among the 5 are shown after the "+" (click one to switch it off).
export function quickTagBar({ account, tags, current, top, onChange }) {
  let cur = new Set(current);
  const byId = new Map(tags.map((t) => [t.id, t]));
  const wrap = el('div', { class: 'quick-tags' });
  async function toggle(id, btn) {
    const next = new Set(cur);
    if (next.has(id)) next.delete(id); else next.add(id);
    btn.disabled = true;
    try { await api.setAccountTags(account.id, [...next]); cur = next; draw(); if (onChange) onChange([...cur]); }
    catch (e) { toast(e.userMessage || friendlyError(e), 'error'); btn.disabled = false; }
  }
  function chip(t, on) {
    const b = el('button', { type: 'button', class: 'tag-chip ' + (on ? 'tag-badge on c-' + (t.color || 'gray') : 'off'), 'aria-pressed': String(on), title: on ? 'برداشتن این تگ' : 'افزودن این تگ' }, t.name);
    b.addEventListener('click', () => toggle(t.id, b));
    return b;
  }
  function draw() {
    const items = top.map((id) => byId.get(id)).filter(Boolean).map((t) => chip(t, cur.has(t.id)));
    const plus = el('button', { type: 'button', class: 'tag-plus', title: 'همهٔ تگ‌ها', 'aria-label': 'همهٔ تگ‌ها' }, icon('plus', 15));
    plus.addEventListener('click', () => openAccountTagsDialog({ account, current: [...cur], onSaved: (ids) => { cur = new Set(ids); draw(); if (onChange) onChange(ids); } }));
    const others = [...cur].filter((id) => !top.includes(id)).map((id) => byId.get(id)).filter(Boolean).map((t) => chip(t, true));
    wrap.replaceChildren(...items, plus, ...others);
  }
  draw();
  return wrap;
}
