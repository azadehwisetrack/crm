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
export async function openPersonDialog({ person = null, account = null, onSaved }) {
  const edit = !!person, p = person || {};
  const accounts = (p.account_contacts || []).filter((l) => l.status === 'active' && l.accounts).map((l) => l.accounts.name);
  const picker = !edit && !account ? accountPicker(await getAccounts(), null, 'اکانت') : null;
  const inp = (v, cls, num) => { const i = el('input', { type: 'text', autocomplete: 'off', value: v || '', class: cls }); if (num) i.setAttribute('data-kind', 'num'); return i; };
  const first = inp(p.first_name), last = inp(p.last_name), mobile = inp(p.mobile, 'ltr', true), job = inp(p.job_title);
  mobile.setAttribute('inputmode', 'tel');

  const err = el('div', { class: 'form-error error', role: 'alert' });
  const btn = el('button', { type: 'submit', class: 'primary' }, edit ? 'ذخیره' : 'ایجاد شخص');
  const delBtn = edit && state.profile?.is_admin ? el('button', { type: 'button', class: 'btn ghost danger' }, icon('trash', 16), 'حذف شخص') : null;
  const form = el('form', { class: 'dform', novalidate: true },
    el('div', { class: 'grid2' }, field('نام', first).root, field('نام خانوادگی *', last).root),
    el('div', { class: 'grid2' }, field('شماره موبایل', mobile).root, field('عنوان شغلی', job).root),
    picker ? picker.root : el('p', { class: 'muted' }, edit ? `اکانت‌ها: ${accounts.join('، ') || '—'}` : `اکانت: ${account.name}`),
    err, el('div', { class: 'actions' }, btn, delBtn));
  const { close } = openDialog(edit ? 'ویرایش شخص' : 'شخص جدید', form);
  if (delBtn) delBtn.addEventListener('click', () => { close(); deletePerson(p, onSaved); });
  (edit ? last : first).focus();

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
    const row = { first_name: clean(first.value), last_name: lastName, mobile: mob || null, job_title: clean(job.value) };
    try {
      if (edit) await api.updatePerson(p.id, row);
      else { const created = await api.createPerson(row); if (accountId) await api.linkPerson(accountId, created.id); }
    } catch (e) {
      if (e.code === '23505') {
        const o = await api.personByMobile(mob).catch(() => null);
        e.userMessage = `این شماره موبایل قبلاً برای «${o ? [o.first_name, o.last_name].filter(Boolean).join(' ') : 'شخص دیگری'}» ثبت شده است.`;
      }
      throw e;
    }
    close();
    toast(edit ? 'شخص ذخیره شد.' : 'شخص اضافه شد.', 'ok');
    if (onSaved) onSaved();
  });
}
