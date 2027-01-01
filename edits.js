import { defMobile } from './phone.js';
import { api } from './api.js';
import { resetAccounts } from './lists.js';
import { faText, normMobile, isMobile } from './normalize.js';

// Inline-edit definitions for table cells (used by the accounts and persons tables).
export const clean = (s) => faText(s) || null;
export const fail = (msg) => Object.assign(new Error(msg), { userMessage: msg });
export const DUP_ACCOUNT = 'اکانت فعالی با این عنوان وجود دارد.';
export const BAD_MOBILE = 'شمارهٔ موبایل معتبر نیست (مثال: 09123456789).';
export async function dupMobileMessage(mobile) {
  const o = mobile ? await api.personByMobile(mobile).catch(() => null) : null;
  return o ? `این شماره موبایل قبلاً برای «${[o.first_name, o.last_name].filter(Boolean).join(' ')}» ثبت شده است.` : 'این شماره موبایل تکراری است و قبلاً در سیستم ثبت شده است.';
}

// Account text field: name (required), landline, city, district, address.
export const accountEdit = (field, { required = false, type = 'text', num = false } = {}) => ({
  type, required, num,
  getValue: (a) => a[field] || '',
  save: async (a, v) => {
    const value = clean(v);
    try { await api.updateAccount(a.id, { [field]: value }); }
    catch (e) { if (e.code === '23505') throw fail(DUP_ACCOUNT); throw e; }
    if (field === 'name') resetAccounts();
    return { [field]: value };
  },
});

export const accountFieldEdit = (fields) => ({
  type: 'select',
  options: () => [{ value: '', label: '— انتخاب نشده —' }, ...fields.map((f) => ({ value: f.id, label: f.name }))],
  getValue: (a) => a.field_id ?? '',
  save: async (a, v) => {
    const id = v ? Number(v) : null;
    await api.updateAccount(a.id, { field_id: id });
    const f = fields.find((x) => x.id === id);
    return { field_id: id, activity_fields: f ? { name: f.name } : null };
  },
});

// Person text field: first_name, last_name (required), job_title, mobile (validated).
export const personEdit = (field, { required = false, type = 'text' } = {}) => ({
  type, required, num: field === 'mobile',
  getValue: (p) => (field === 'mobile' ? defMobile(p) : p[field] || ''),
  save: async (p, v) => {
    let value = clean(v);
    if (field === 'mobile') {
      value = normMobile(v) || null;
      if (String(v ?? '').trim() && !isMobile(value)) throw fail(BAD_MOBILE);
    }
    const old = field === 'mobile' ? defMobile(p) : null;
    const patch = old && old !== p.mobile ? { extra_mobiles: p.extra_mobiles.map((m) => (m === old ? value : m)).filter(Boolean) } : { [field]: value };
    try {
      await api.updatePerson(p.id, patch);
      if (old && value && p.contact_phone_choice?.length) { await api.setDefaultMobile(p.id, value); p.contact_phone_choice = [{ mobile: value }]; }
    }
    catch (e) {
      if (e.code === '23505') throw fail(await dupMobileMessage(value));
      throw e;
    }
    return patch;
  },
});

// Bulk-edit definitions (column.bulk): { type, options?, hint?, apply(value) -> { db: patch for the database, local: patch for the table row } }
export const textBulk = (field, { type = 'text' } = {}) => ({
  type, hint: 'اگر خالی بگذارید، مقدار این ستون در ردیف‌های انتخاب‌شده پاک می‌شود.',
  apply: (v) => { const val = clean(v); return { db: { [field]: val }, local: { [field]: val } }; },
});
export const accountFieldBulk = (fields) => ({
  type: 'select',
  options: () => [{ value: '', label: '— خالی (پاک کردن) —' }, ...fields.map((f) => ({ value: f.id, label: f.name }))],
  apply: (v) => { const id = v ? Number(v) : null; const f = fields.find((x) => x.id === id); return { db: { field_id: id }, local: { field_id: id, activity_fields: f ? { name: f.name } : null } }; },
});
