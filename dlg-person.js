import { el, openDialog, toast } from './ui.js';
import { api } from './api.js';
import { getAccounts } from './lists.js';
import { normMobile, isMobile, faText } from './normalize.js';
import { field, wireForm } from './fields.js';
import { accountPicker } from './account-picker.js';
import { deletePerson } from './delete-dialogs.js';
import { state } from './auth.js';
import { icon } from './icons.js';

const clean = (s) => faText(s) || null;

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
  const first = inp(p.first_name), last = inp(p.last_name), mobile = inp(p.mobile, 'ltr', true), job = inp(p.job_title);
  const notes = el('textarea', { rows: 3 }); notes.value = p.notes || '';
  mobile.setAttribute('inputmode', 'tel');

  const err = el('div', { class: 'form-error error', role: 'alert' });
  const btn = el('button', { type: 'submit', class: 'primary' }, edit ? 'ذخیره' : 'ایجاد شخص');
  const delBtn = edit && state.profile?.is_admin ? el('button', { type: 'button', class: 'btn ghost danger' }, icon('trash', 16), 'حذف شخص') : null;
  const form = el('form', { class: 'dform', novalidate: true },
    el('div', { class: 'grid2' }, field('نام', first).root, field('نام خانوادگی *', last).root),
    el('div', { class: 'grid2' }, field('شماره موبایل', mobile).root, field('عنوان شغلی', job).root),
    field('توضیحات', notes).root,
    picker ? picker.root : (edit ? el('div', { class: 'field' }, el('label', {}, 'اکانت‌ها'), chips, addPicker.root) : el('p', { class: 'muted' }, `اکانت: ${account.name}`)),
    err, el('div', { class: 'actions' }, btn, delBtn));
  const { close } = openDialog(edit ? 'ویرایش شخص' : 'شخص جدید', form);
  (edit ? last : first).focus();
  if (delBtn) delBtn.addEventListener('click', () => { close(); deletePerson(p, onSaved); });

  wireForm(form, btn, err, async () => {
    const lastName = clean(last.value);
    if (!lastName) { err.textContent = 'نام خانوادگی را وارد کنید.'; last.focus(); return; }
    const mob = normMobile(mobile.value);
    if (mobile.value.trim() && !isMobile(mob)) { err.textContent = 'شمارهٔ موبایل معتبر نیست (مثال: 09123456789).'; mobile.focus(); return; }
    let accountId = account ? account.id : null;
    if (picker) {
      accountId = picker.getId();
      if (picker.input.value.trim() && !accountId) { err.textContent = 'اکانت را از فهرست انتخاب کنید یا خالی بگذارید.'; picker.input.focus(); return; }
    }
    const row = { first_name: clean(first.value), last_name: lastName, mobile: mob || null, job_title: clean(job.value), notes: clean(notes.value) };
    try {
      if (edit) {
        await api.updatePerson(p.id, row);
        const now = links.map((l) => l.id);
        for (const id of now.filter((x) => !original.includes(x))) await api.linkPerson(id, p.id);
        for (const id of original.filter((x) => !now.includes(x))) await api.unlinkPerson(id, p.id);
      } else { const created = await api.createPerson(row); if (accountId) await api.linkPerson(accountId, created.id); }
    } catch (e) {
      if (e.code === '23505') {
        const o = await api.personByMobile(mob).catch(() => null);
        e.userMessage = o ? `این شماره موبایل قبلاً برای «${[o.first_name, o.last_name].filter(Boolean).join(' ')}» ثبت شده است.` : 'این شماره موبایل تکراری است و قبلاً در سیستم ثبت شده است.';
      }
      throw e;
    }
    close();
    toast(edit ? 'شخص ذخیره شد.' : 'شخص اضافه شد.', 'ok');
    if (onSaved) onSaved();
  });
}
