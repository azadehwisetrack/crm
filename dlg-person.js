import { el, openDialog, toast } from './ui.js';
import { api } from './api.js';
import { getAccounts } from './lists.js';
import { normMobile, isMobile } from './normalize.js';
import { field, wireForm } from './fields.js';
import { clean, BAD_MOBILE, dupMobileMessage } from './edits.js';
import { accountPicker } from './account-picker.js';
import { allMobiles, defMobile } from './phone.js';
import { deletePerson } from './delete-dialogs.js';
import { state } from './auth.js';
import { icon } from './icons.js';

// Create / edit a person. Only the last name is required; a mobile number (if given) must be a valid mobile.
// Two people may have the same NAME; the same MOBILE number may belong to one person only.
// New person: the account field is a live search (or fixed when opened from an account page).
// Editing a person: the accounts are listed with ✕ to remove, and a search box adds more (applied when you press Save).
export async function openPersonDialog({ person = null, account = null, onSaved }) {
  const edit = !!person, p = person || {};
  const accounts = await getAccounts();
  const picker = !edit && !account ? accountPicker(accounts, null, 'اکانت') : null;

  // ---- accounts of an existing person
  let links = [], original = [];
  if (edit) { try { links = await api.personLinks(p.id); } catch { links = []; } original = links.map((a) => a.id); }
  const chips = el('div', { class: 'link-chips' });
  const addPicker = edit ? accountPicker(accounts, null, 'افزودن به اکانت (جستجو)') : null;
  function drawChips() {
    chips.replaceChildren(...(links.length ? links.map((a) => {
      const x = el('button', { type: 'button', class: 'chip-x', title: 'جدا کردن از این اکانت', 'aria-label': 'جدا کردن از ' + a.name }, icon('x', 13));
      x.addEventListener('click', () => { links = links.filter((l) => l.id !== a.id); drawChips(); });
      return el('span', { class: 'link-chip' }, a.name, x);
    }) : [el('span', { class: 'muted' }, 'به هیچ اکانتی وصل نیست.')]));
  }
  if (addPicker) {
    drawChips();
    addPicker.onPick((id) => {
      if (!id) return;
      const a = accounts.find((x) => x.id === id);
      if (a && !links.some((l) => l.id === id)) { links = [...links, { id: a.id, name: a.name }]; drawChips(); }
      setTimeout(() => addPicker.clear(), 0);
    });
  }

  const inp = (v, cls, num) => { const i = el('input', { type: 'text', autocomplete: 'off', value: v || '', class: cls }); if (num) i.setAttribute('data-kind', 'num'); return i; };
  const first = inp(p.first_name), last = inp(p.last_name), job = inp(p.job_title);
  const notes = el('textarea', { rows: 3 }); notes.value = p.notes || '';
  // Several mobile numbers: "+" adds a row, the radio marks YOUR default one.
  const phoneBox = el('div', { class: 'phone-rows' });
  const rows = [];
  const def = defMobile(p);
  function addRow(value = '', checked = false) {
    const input = inp(value, 'ltr', true); input.setAttribute('inputmode', 'tel'); input.setAttribute('aria-label', 'شماره موبایل');
    const radio = el('input', { type: 'radio', name: 'def-mobile', checked, title: 'پیش‌فرض' });
    const del = el('button', { type: 'button', class: 'icon-btn', title: 'حذف شماره', 'aria-label': 'حذف شماره' }, icon('x', 14));
    const line = el('div', { class: 'phone-row' }, input, el('label', {}, radio, ' پیش‌فرض'), del);
    const row = { input, radio };
    del.addEventListener('click', () => {
      if (rows.length === 1) { input.value = ''; return; }
      rows.splice(rows.indexOf(row), 1); line.remove();
      if (!rows.some((r) => r.radio.checked)) rows[0].radio.checked = true;
    });
    rows.push(row); phoneBox.append(line);
    return input;
  }
  (allMobiles(p).length ? allMobiles(p) : ['']).forEach((m, i) => addRow(m, def ? m === def : i === 0));
  const plus = el('button', { type: 'button', class: 'btn ghost' }, icon('plus', 14), 'شمارهٔ دیگر');
  plus.addEventListener('click', () => addRow().focus());

  const err = el('div', { class: 'form-error error', role: 'alert' });
  const btn = el('button', { type: 'submit', class: 'primary' }, edit ? 'ذخیره' : 'ایجاد شخص');
  const delBtn = edit && state.profile?.is_admin ? el('button', { type: 'button', class: 'btn ghost danger' }, icon('trash', 16), 'حذف شخص') : null;
  const form = el('form', { class: 'dform', novalidate: true },
    el('div', { class: 'grid2' }, field('نام', first).root, field('نام خانوادگی *', last).root),
    el('div', { class: 'field' }, el('label', {}, 'شماره موبایل'), phoneBox, plus),
    field('عنوان شغلی', job).root,
    field('توضیحات', notes).root,
    picker ? picker.root : (edit ? el('div', { class: 'field' }, el('label', {}, 'اکانت‌ها'), chips, addPicker.root) : el('p', { class: 'muted' }, `اکانت: ${account.name}`)),
    err, el('div', { class: 'actions' }, btn, delBtn));
  const { close } = openDialog(edit ? 'ویرایش شخص' : 'شخص جدید', form);
  (edit ? last : first).focus();
  if (delBtn) delBtn.addEventListener('click', () => { close(); deletePerson(p, onSaved); });

  let createdId = null;   // set once the new person is saved, so a retry never creates a second copy
  wireForm(form, btn, err, async () => {
    const lastName = clean(last.value);
    if (!lastName) { err.textContent = 'نام خانوادگی را وارد کنید.'; last.focus(); return; }
    const nums = [];
    let chosen = null;
    for (const r of rows) {
      if (!r.input.value.trim()) continue;
      const m = normMobile(r.input.value);
      if (!isMobile(m)) { err.textContent = BAD_MOBILE; r.input.focus(); return; }
      if (!nums.includes(m)) nums.push(m);
      if (r.radio.checked) chosen = m;
    }
    chosen = chosen || nums[0] || null;
    // the stored first number stays as it is (other users see it unless they chose their own)
    const main = nums.includes(p.mobile) ? p.mobile : chosen;
    let accountId = account ? account.id : null;
    if (picker) {
      accountId = picker.getId();
      if (picker.input.value.trim() && !accountId) { err.textContent = 'اکانت را از فهرست انتخاب کنید یا خالی بگذارید.'; picker.input.focus(); return; }
    }
    const row = { first_name: clean(first.value), last_name: lastName, mobile: main, extra_mobiles: nums.filter((m) => m !== main), job_title: clean(job.value), notes: clean(notes.value) };
    const id = edit ? p.id : createdId;
    try {
      if (id) await api.updatePerson(id, row);
      else createdId = (await api.createPerson(row)).id;
    } catch (e) {
      // only the person write can collide on the mobile number; link errors keep their own message
      if (e.code === '23505') {
        for (const m of nums) { const o = await api.personByMobile(m).catch(() => null); if (o && o.id !== id) { e.userMessage = await dupMobileMessage(m); break; } }
      }
      throw e;
    }
    if (chosen) await api.setDefaultMobile(id || createdId, chosen);
    if (edit) {
      const now = links.map((l) => l.id);
      for (const a of now.filter((x) => !original.includes(x))) await api.linkPerson(a, p.id);
      for (const a of original.filter((x) => !now.includes(x))) await api.unlinkPerson(a, p.id);
    } else if (accountId) await api.linkPerson(accountId, createdId);
    close();
    toast(edit ? 'شخص ذخیره شد.' : 'شخص اضافه شد.', 'ok');
    if (onSaved) onSaved();
  });
}
