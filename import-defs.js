import { api } from './api.js';
import { normFa, faText, arabicToPersian, digitsEn, normMobile, isMobile, faKey } from './normalize.js';
import { parseDateInput, parseTimeInput, excelSerialToIso, excelFractionToTime, todayTehran } from './jalali.js';
import { loadLists } from './lists.js';
import { friendlyError } from './ui.js';
import { isPastTask, isClosedKind, PAST_ALARM_MSG, CLOSED_ALARM_MSG } from './tasks-ui.js';

// Excel/CSV import definitions. Every row is validated on its own: valid rows are imported, invalid rows are
// reported with the row number, the column and a plain explanation.
const empty = (v) => v == null || String(v).trim() === '';
const S = (v) => (empty(v) ? '' : faText(String(v)));
const NUM = (v) => (empty(v) ? '' : digitsEn(String(v)).replace(/[\s\u200c-]/g, ''));
const fail = (column, message, value) => ({ column, message, value: value == null ? '' : String(value) });
const pad = (n) => String(n).padStart(2, '0');

function parseDate(v) {
  if (empty(v)) return { iso: todayTehran() };
  if (typeof v === 'number') return v > 20000 && v < 80000 ? { iso: excelSerialToIso(v) } : null;
  const s = digitsEn(String(v)).trim();
  const g = /^((?:19|20)\d\d)[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (g) { const [y, m, d] = [+g[1], +g[2], +g[3]]; const dt = new Date(Date.UTC(y, m - 1, d)); return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? { iso: `${y}-${pad(m)}-${pad(d)}` } : null; }
  const r = parseDateInput(s); return r.ok ? { iso: r.iso } : null;
}
function parseTime(v) {
  if (empty(v)) return { text: '00:00' };
  if (typeof v === 'number') { if (v < 1 || v % 1) return { text: excelFractionToTime(v) }; const r = parseTimeInput(String(v)); return r.ok ? { text: r.text } : null; }
  const r = parseTimeInput(digitsEn(String(v))); return r.ok ? { text: r.text } : null;
}
// A decimal coordinate; accepts Persian digits and , or ٫ as the decimal mark. null = empty, undefined = invalid.
function parseCoord(v, limit) {
  if (empty(v)) return null;
  const s = digitsEn(String(v)).replace(/[\s\u200c\u200e\u200f]/g, '').replace(/[,٫]/, '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return undefined;
  const n = Number(s); return Math.abs(n) <= limit ? n : undefined;
}
// 0..5: a number, or stars as written by the Excel export (★★★☆☆)
function parseStars(v) {
  if (empty(v)) return 0;
  const s = digitsEn(String(v)).replace('بدون ستاره', '0').replace('ستاره', '').trim();
  if (/^[★☆⭐\s]+$/.test(s)) { const n = (s.match(/[★⭐]/g) || []).length; return n <= 5 ? n : null; }
  return /^[0-5]$/.test(s) ? Number(s) : null;
}
const byName = (rows) => new Map(rows.map((r) => [normFa(r.name), r.id]));
const lookup = (map, v, label, column, errs) => { if (empty(v)) return null; const id = map.get(normFa(S(v))); if (id == null) errs.push(fail(column, `${label} «${S(v)}» در تنظیمات تعریف نشده است.`, v)); return id ?? null; };

function nameDef(key, title, table, example, sorted) {
  return {
    key, title, example: 'نام',
    columns: [{ key: 'name', title: 'نام', required: true, aliases: ['عنوان'], example }],
    async context() { const rows = await api.listRows(table); return { names: new Set(rows.map((r) => normFa(r.name))), max: rows.reduce((m, r) => Math.max(m, r.sort || 0), 0), n: 0 }; },
    row(c, ctx, st) {
      const name = S(c.name);
      if (!name) return { errors: [fail('نام', 'نام خالی است.')] };
      const k = normFa(name);
      if (ctx.names.has(k)) return { errors: [fail('نام', `«${name}» از قبل وجود دارد.`, name)] };
      if (st.seen.has(k)) return { errors: [fail('نام', `«${name}» در همین فایل تکراری است (ردیف ${st.seen.get(k)}).`, name)] };
      st.seen.set(k, st.rowNo); return { payload: { name } };
    },
    async insertMany(payloads, ctx) { await api.bulkInsert(table, sorted ? payloads.map((p) => ({ ...p, sort: ctx.max + (++ctx.n) })) : payloads); },
  };
}

// The account fields that are validated the same way when creating and when updating. Empty cell -> null.
function parseExtras(c, ctx, errs) {
  const latitude = parseCoord(c.latitude, 90), longitude = parseCoord(c.longitude, 180);
  if (latitude === undefined) errs.push(fail('عرض جغرافیایی', 'عرض جغرافیایی باید عددی بین -90 و 90 باشد.', c.latitude));
  if (longitude === undefined) errs.push(fail('طول جغرافیایی', 'طول جغرافیایی باید عددی بین -180 و 180 باشد.', c.longitude));
  if (latitude !== undefined && longitude !== undefined && (latitude === null) !== (longitude === null)) errs.push(fail(latitude === null ? 'عرض جغرافیایی' : 'طول جغرافیایی', 'طول و عرض جغرافیایی باید هر دو پر یا هر دو خالی باشند.'));
  const gln = NUM(c.gln);
  if (gln && !/^\d{13}$/.test(gln)) errs.push(fail('کد GLN', 'کد GLN باید ۱۳ رقم باشد.', c.gln));
  const importance = parseStars(c.importance);
  if (importance === null) errs.push(fail('ستاره', 'ستاره باید عددی از 0 تا 5 باشد.', c.importance));
  const image = empty(c.image) ? '' : String(c.image).trim();
  if (image && !/^https:\/\//i.test(image)) errs.push(fail('لینک تصویر', 'لینک تصویر باید با https:// شروع شود.', image));
  const tagIds = new Set();
  for (const t of S(c.tags).split(/[،,؛;]/).map((x) => x.trim()).filter(Boolean)) { const id = lookup(ctx.tags, t, 'تگ', 'تگ‌ها', errs); if (id != null) tagIds.add(id); }
  return { latitude, longitude, gln: gln || null, importance, image_url: image || null,
    notes: empty(c.notes) ? null : arabicToPersian(String(c.notes)).trim(), tags: [...tagIds] };
}
async function addTags(ids, payloads, message) {
  const groups = new Map();                    // same tag set -> one call
  payloads.forEach((p, i) => { if (!p._tags.length) return; const k = p._tags.join(','); if (!groups.has(k)) groups.set(k, { tags: p._tags, ids: [] }); groups.get(k).ids.push(ids[i]); });
  try { for (const g of groups.values()) await api.bulkTagAccounts(g.ids, g.tags); }
  catch (e) { e.noRetry = true; e.userMessage = message + friendlyError(e); throw e; }
}

export const IMPORT_DEFS = {
  accounts: {
    key: 'accounts', title: 'اکانت‌ها',
    columns: [
      { key: 'title', title: 'عنوان', required: true, aliases: ['نام', 'نام اکانت', 'اکانت'], example: 'داروخانه دکتر احمدی' },
      { key: 'phone', title: 'تلفن', aliases: ['شماره تلفن', 'تلفن ثابت'], example: '02112345678' },
      { key: 'city', title: 'شهر', example: 'تهران' }, { key: 'district', title: 'منطقه', example: 'منطقه ۳' },
      { key: 'address', title: 'آدرس', example: 'خیابان ولیعصر' }, { key: 'field', title: 'حوزه فعالیت', aliases: ['حوزه'], example: 'داروخانه' },
      { key: 'latitude', title: 'عرض جغرافیایی', aliases: ['عرض', 'latitude', 'lat'], example: '35.7219' },
      { key: 'longitude', title: 'طول جغرافیایی', aliases: ['طول', 'longitude', 'lng', 'lon'], example: '51.3347' },
      { key: 'gln', title: 'کد GLN', aliases: ['GLN'], example: '6260000000000' },
      { key: 'software', title: 'نرم‌افزار', aliases: ['نرم افزار داروخانه', 'software'], example: '' },
      { key: 'importance', title: 'ستاره', aliases: ['اهمیت'], example: '3' },
      { key: 'tags', title: 'تگ‌ها', aliases: ['تگ', 'برچسب', 'برچسب‌ها'], example: '' },
      { key: 'image', title: 'لینک تصویر', aliases: ['تصویر'], example: '' },
      { key: 'notes', title: 'توضیحات', aliases: ['توضیح', 'یادداشت'], example: '' },
    ],
    async context() { const [accs, lists, tags] = await Promise.all([api.accountNames(), loadLists(true), api.tags()]); return { names: new Set(accs.map((a) => normFa(a.name))), fields: byName(lists.fields), tags: byName(tags) }; },
    row(c, ctx, st) {
      const errs = [], name = S(c.title);
      if (!name) errs.push(fail('عنوان', 'عنوان خالی است.'));
      else if (ctx.names.has(normFa(name))) errs.push(fail('عنوان', `اکانتی با عنوان «${name}» از قبل ثبت شده است.`, name));
      else if (st.seen.has(normFa(name))) errs.push(fail('عنوان', `عنوان «${name}» در همین فایل تکراری است (ردیف ${st.seen.get(normFa(name))}).`, name));
      const field_id = lookup(ctx.fields, c.field, 'حوزه فعالیت', 'حوزه فعالیت', errs);
      let phone = NUM(c.phone); if (/^[1-9]\d{9}$/.test(phone)) phone = '0' + phone;
      const x = parseExtras(c, ctx, errs);
      if (errs.length) return { errors: errs };
      st.seen.set(normFa(name), st.rowNo);
      return { payload: { name, landline: phone || null, city: S(c.city) || null, district: S(c.district) || null, address: S(c.address) || null, field_id,
        latitude: x.latitude, longitude: x.longitude, gln: x.gln, software: S(c.software) || null, importance: x.importance, image_url: x.image_url,
        notes: x.notes, _tags: x.tags } };
    },
    async insertMany(payloads) {
      const created = await api.bulkInsert('accounts', payloads.map(({ _tags, ...p }) => p), 'id');
      await addTags(created.map((r) => r.id), payloads, 'اکانت ساخته شد ولی تگ‌گذاری انجام نشد: ');
    },
  },

  persons: {
    key: 'persons', title: 'اشخاص',
    columns: [
      { key: 'first', title: 'نام', example: 'علی' },
      { key: 'last', title: 'نام خانوادگی', required: true, aliases: ['فامیل', 'فامیلی'], example: 'احمدی' },
      { key: 'mobile', title: 'شماره موبایل', aliases: ['موبایل', 'همراه', 'شماره همراه'], example: '09123456789' },
      { key: 'job', title: 'عنوان شغلی', aliases: ['سمت', 'شغل'], example: 'مدیر' },
      { key: 'account', title: 'اکانت', aliases: ['عنوان اکانت', 'نام اکانت'], example: 'داروخانه دکتر احمدی' },
      { key: 'notes', title: 'توضیحات', aliases: ['توضیح', 'یادداشت'], example: '' },
    ],
    async context() { const [persons, accs] = await Promise.all([api.persons(), api.accountNames()]); return { mobiles: new Set(persons.flatMap((p) => [p.mobile, ...(p.extra_mobiles || [])]).filter(Boolean)), accounts: new Map(accs.map((a) => [normFa(a.name), a.id])) }; },
    row(c, ctx, st) {
      const errs = [], last = S(c.last);
      if (!last) errs.push(fail('نام خانوادگی', 'نام خانوادگی خالی است.'));
      let mobile = null;
      if (!empty(c.mobile)) {
        mobile = normMobile(NUM(c.mobile));
        if (!isMobile(mobile)) { errs.push(fail('شماره موبایل', `«${c.mobile}» شمارهٔ موبایل معتبر نیست (باید مثل 09123456789 باشد).`, c.mobile)); mobile = null; }
        else if (ctx.mobiles.has(mobile)) errs.push(fail('شماره موبایل', `شمارهٔ ${mobile} قبلاً برای شخص دیگری ثبت شده است.`, c.mobile));
        else if (st.seen.has(mobile)) errs.push(fail('شماره موبایل', `شمارهٔ ${mobile} در همین فایل تکراری است (ردیف ${st.seen.get(mobile)}).`, c.mobile));
      }
      let account_id = null;
      if (!empty(c.account)) { account_id = ctx.accounts.get(normFa(S(c.account))); if (!account_id) errs.push(fail('اکانت', `اکانتی با عنوان «${S(c.account)}» پیدا نشد.`, c.account)); }
      if (errs.length) return { errors: errs };
      if (mobile) st.seen.set(mobile, st.rowNo);
      return { payload: { first_name: S(c.first) || null, last_name: last, mobile, job_title: S(c.job) || null, notes: empty(c.notes) ? null : arabicToPersian(String(c.notes)).trim(), _account_id: account_id } };
    },
    async insertMany(payloads) {
      const created = await api.bulkInsert('contacts', payloads.map(({ _account_id, ...p }) => p), 'id');
      const links = payloads.map((p, i) => (p._account_id ? { account_id: p._account_id, contact_id: created[i].id, status: 'active', is_primary: false } : null)).filter(Boolean);
      if (links.length) { try { await api.bulkInsert('account_contacts', links, 'contact_id'); } catch (e) { e.noRetry = true; e.userMessage = 'شخص ساخته شد ولی اتصال او به اکانت انجام نشد: ' + friendlyError(e); throw e; } }
    },
  },

  tasks: {
    key: 'tasks', title: 'کارها',
    columns: [
      { key: 'account', title: 'اکانت', required: true, aliases: ['عنوان اکانت', 'نام اکانت'], example: 'داروخانه دکتر احمدی' },
      { key: 'person', title: 'شخص', aliases: ['نام شخص'], example: 'علی احمدی' },
      { key: 'description', title: 'شرح', aliases: ['توضیحات', 'توضیح'], example: 'پیگیری پیشنهاد' },
      { key: 'date', title: 'تاریخ', example: '1405/09/10' }, { key: 'time', title: 'ساعت', example: '09:30' },
      { key: 'product', title: 'محصول', example: '' }, { key: 'type', title: 'نوع', aliases: ['نوع کار'], example: 'تماس' }, { key: 'user', title: 'کاربر', example: '' }, { key: 'status', title: 'وضعیت', example: 'برای انجام' },
      { key: 'reminder', title: 'یادآوری', aliases: ['آلارم'], example: 'خاموش' },
    ],
    async context() {
      const [lists, accs, persons] = await Promise.all([loadLists(true), api.accountNames(), api.persons()]);
      const byAccount = new Map();
      for (const p of persons) for (const l of p.account_contacts || []) if (l.status === 'active' && l.accounts) {
        if (!byAccount.has(l.accounts.id)) byAccount.set(l.accounts.id, []);
        byAccount.get(l.accounts.id).push({ id: p.id, full: normFa([p.first_name, p.last_name].filter(Boolean).join(' ')), last: normFa(p.last_name), mobiles: [p.mobile, ...(p.extra_mobiles || [])] });
      }
      return { accounts: new Map(accs.map((a) => [normFa(a.name), a])), byAccount, types: byName(lists.types), products: byName(lists.products), closed: new Set(lists.statuses.filter((s) => isClosedKind(s.kind)).map((s) => s.id)), users: byName(lists.users), statuses: byName(lists.statuses), todo: (lists.statuses.find((s) => s.kind === 'todo') || {}).id ?? null };
    },
    row(c, ctx) {
      const errs = [];
      const acc = ctx.accounts.get(normFa(S(c.account)));
      if (empty(c.account)) errs.push(fail('اکانت', 'اکانت خالی است.'));
      else if (!acc) errs.push(fail('اکانت', `اکانتی با عنوان «${S(c.account)}» پیدا نشد.`, c.account));
      let person_id = null;
      if (!empty(c.person) && acc) {
        const q = normFa(S(c.person)), m = normMobile(NUM(c.person)), list = ctx.byAccount.get(acc.id) || [];
        const hit = list.find((p) => p.full === q) || list.find((p) => p.last === q) || list.find((p) => m && p.mobiles.includes(m));
        if (hit) person_id = hit.id; else errs.push(fail('شخص', `شخصی با نام «${S(c.person)}» در اکانت «${acc.name}» پیدا نشد (ابتدا شخص را به این اکانت اضافه کنید).`, c.person));
      }
      const d = parseDate(c.date); if (!d) errs.push(fail('تاریخ', `تاریخ «${c.date}» معتبر نیست (نمونه: 1405/09/10).`, c.date));
      const t = parseTime(c.time); if (!t) errs.push(fail('ساعت', `ساعت «${c.time}» معتبر نیست (نمونه: 09:30).`, c.time));
      const type_id = lookup(ctx.types, c.type, 'نوع کار', 'نوع', errs), user_id = lookup(ctx.users, c.user, 'کاربر', 'کاربر', errs);
      const status_id = empty(c.status) ? ctx.todo : lookup(ctx.statuses, c.status, 'وضعیت', 'وضعیت', errs);
      const product_id = lookup(ctx.products, c.product, 'محصول', 'محصول', errs);
      const bell = faKey(S(c.reminder)), reminder = ['روشن', 'بله', '1', 'on', 'yes'].includes(bell);
      if (bell && !reminder && !['خاموش', 'خیر', '0', 'off', 'no'].includes(bell)) errs.push(fail('یادآوری', 'یادآوری باید «روشن» یا «خاموش» باشد.', c.reminder));
      if (reminder && d && t) {                        // same alarm rules as the task form
        if (ctx.closed.has(status_id)) errs.push(fail('یادآوری', CLOSED_ALARM_MSG, c.reminder));
        else if (isPastTask({ due_date: d.iso, due_time: t.text })) errs.push(fail('یادآوری', PAST_ALARM_MSG, c.reminder));
      }
      if (errs.length) return { errors: errs };
      return { payload: { account_id: acc.id, person_id, description: S(c.description) || null, due_date: d.iso, due_time: t.text, type_id, user_id, status_id, product_id, reminder } };
    },
    async insertMany(payloads) { await api.bulkInsert('tasks', payloads); },
  },

  productstatus: {
    key: 'productstatus', title: 'وضعیت محصولات اکانت‌ها',
    columns: [
      { key: 'account', title: 'اکانت', required: true, example: 'داروخانه دکتر احمدی' },
      { key: 'product', title: 'محصول', required: true, example: 'محصول اصلی' },
      { key: 'status', title: 'وضعیت فروش', required: true, aliases: ['وضعیت'], example: 'در جریان' },
    ],
    async context() { const [lists, accs] = await Promise.all([loadLists(true), api.accountNames()]); return { accounts: new Map(accs.map((a) => [normFa(a.name), a.id])), products: byName(lists.products) }; },
    row(c, ctx, st) {
      const errs = [], stages = { بالقوه: 'New', new: 'New', درجریان: 'In progress', inprogress: 'In progress', پیروزی: 'Won', won: 'Won', شکست: 'Lost', lost: 'Lost' };
      const a = ctx.accounts.get(normFa(S(c.account))), p = ctx.products.get(normFa(S(c.product))), stage = stages[faKey(S(c.status))];
      if (!a) errs.push(fail('اکانت', empty(c.account) ? 'اکانت خالی است.' : `اکانتی با عنوان «${S(c.account)}» پیدا نشد.`, c.account));
      if (!p) errs.push(fail('محصول', empty(c.product) ? 'محصول خالی است.' : `محصول «${S(c.product)}» در تنظیمات تعریف نشده است.`, c.product));
      if (!stage) errs.push(fail('وضعیت فروش', `«${c.status ?? ''}» معتبر نیست؛ یکی از: بالقوه، در جریان، پیروزی، شکست.`, c.status));
      if (errs.length) return { errors: errs };
      const k = a + '|' + p; if (st.seen.has(k)) return { errors: [fail('محصول', `این اکانت و محصول در همین فایل تکراری است (ردیف ${st.seen.get(k)}).`)] };
      st.seen.set(k, st.rowNo); return { payload: { account_id: a, product_id: p, stage } };
    },
    async insertMany(payloads) { await api.bulkUpsertOpps(payloads); },
  },

  products: nameDef('products', 'محصولات', 'products', 'محصول اصلی'),
  users: nameDef('users', 'کاربران', 'task_users', 'مهدی آزاده'),
  statuses: nameDef('statuses', 'وضعیت کارها', 'task_statuses', 'در انتظار مشتری', true),
  types: nameDef('types', 'نوع کار', 'task_types', 'بازدید', true),
  fields: nameDef('fields', 'حوزه فعالیت اکانت‌ها', 'activity_fields', 'داروخانه شهری'),
};

// Update mode for accounts: rows are matched to existing active accounts by code (if the cell is filled) or by title.
// Only filled cells are written; empty cells keep the stored value. Tags are added, never removed. Nothing is created.
const acc = IMPORT_DEFS.accounts;
acc.updateMode = {
  key: 'accounts-update', title: 'به‌روزرسانی اکانت‌ها',
  columns: [{ key: 'code', title: 'کد اکانت', aliases: ['کد'], example: 'P-0001' }, ...acc.columns.map((c) => ({ ...c, required: false }))],
  async context() {
    const [accs, lists, tags] = await Promise.all([api.accounts(), loadLists(true), api.tags()]);
    const byCode = new Map(), byTitle = new Map();
    for (const a of accs) {
      if (a.status !== 'active') continue;
      byCode.set(faKey(a.code), a);
      const k = normFa(a.name); byTitle.set(k, [...(byTitle.get(k) || []), a]);
    }
    return { byCode, byTitle, fields: byName(lists.fields), tags: byName(tags) };
  },
  row(c, ctx, st) {
    const errs = [], name = S(c.title), code = S(c.code);
    let hit = null;
    if (code) { hit = ctx.byCode.get(faKey(code)); if (!hit) return { errors: [fail('کد اکانت', `اکانتی با کد «${code}» پیدا نشد.`, c.code)] }; }
    else if (name) {
      const list = ctx.byTitle.get(normFa(name)) || [];
      if (!list.length) return { errors: [fail('عنوان', `اکانتی با عنوان «${name}» پیدا نشد.`, name)] };
      if (list.length > 1) return { errors: [fail('عنوان', `چند اکانت با عنوان «${name}» وجود دارد؛ ستون «کد اکانت» را پر کنید.`, name)] };
      hit = list[0];
    } else return { errors: [fail('کد اکانت', 'کد اکانت و عنوان هر دو خالی است.')] };
    if (st.seen.has(hit.id)) return { errors: [fail('عنوان', `این اکانت در همین فایل تکراری است (ردیف ${st.seen.get(hit.id)}).`, name || code)] };

    const patch = {};
    if (name && name !== faText(hit.name)) {          // renaming is only possible when matched by code
      if ((ctx.byTitle.get(normFa(name)) || []).some((a) => a.id !== hit.id)) errs.push(fail('عنوان', `اکانت دیگری با عنوان «${name}» ثبت شده است.`, name));
      else patch.name = name;
    }
    let phone = NUM(c.phone); if (/^[1-9]\d{9}$/.test(phone)) phone = '0' + phone;
    if (phone) patch.landline = phone;
    for (const k of ['city', 'district', 'address', 'software']) if (S(c[k])) patch[k] = S(c[k]);
    if (!empty(c.field)) patch.field_id = lookup(ctx.fields, c.field, 'حوزه فعالیت', 'حوزه فعالیت', errs);
    const extra = parseExtras(c, ctx, errs);
    for (const k of ['latitude', 'longitude', 'gln', 'image_url', 'notes']) if (extra[k] != null) patch[k] = extra[k];
    if (!empty(c.importance) && extra.importance != null) patch.importance = extra.importance;
    if (errs.length) return { errors: errs };
    if (!Object.keys(patch).length && !extra.tags.length) return { errors: [fail('', 'در این ردیف مقداری برای به‌روزرسانی نیست.')] };
    st.seen.set(hit.id, st.rowNo);
    return { payload: { id: hit.id, patch, _tags: extra.tags } };
  },
  async insertMany(payloads) {
    for (let i = 0; i < payloads.length; i += 8) {       // 8 requests at a time; repeating an update is harmless
      await Promise.all(payloads.slice(i, i + 8).map((p) => (Object.keys(p.patch).length ? api.updateAccount(p.id, p.patch) : null)));
    }
    await addTags(payloads.map((p) => p.id), payloads, 'اطلاعات اکانت به‌روز شد ولی تگ‌گذاری انجام نشد: ');
  },
};

export const templateRows = (def) => [def.columns.map((c) => c.title + (c.required ? ' *' : '')), def.columns.map((c) => c.example || '')];

const colKeys = (c) => [c.title, ...(c.aliases || [])].map(faKey);
// Finds the header row (within the first 10 rows) and which sheet column holds which field.
export function mapColumns(rows, def) {
  let best = null;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const map = {}; let n = 0;
    (rows[i] || []).forEach((cell, ci) => {
      if (empty(cell)) return;
      const col = def.columns.find((c) => colKeys(c).includes(faKey(String(cell))));
      if (col && map[col.key] === undefined) { map[col.key] = ci; n++; }
    });
    if (n && (!best || n > best.n)) best = { row: i, map, n };
  }
  return best;
}

// -> { items: [{row, payload}], errors: [{row, column, value, message}], total }
export function validateRows(rows, def, ctx) {
  const m = mapColumns(rows, def);
  if (!m) return { items: [], errors: [{ row: '', column: '', value: '', message: `ردیف عنوان ستون‌ها پیدا نشد. ستون‌های لازم: ${def.columns.filter((c) => c.required).map((c) => c.title).join('، ')}. «قالب نمونه» را دانلود کنید.` }], total: 0 };
  const missing = def.columns.filter((c) => c.required && m.map[c.key] === undefined);
  if (missing.length) return { items: [], errors: missing.map((c) => ({ row: m.row + 1, column: c.title, value: '', message: `ستون «${c.title}» در فایل پیدا نشد. ستون‌های پیدا‌شده با «قالب نمونه» مقایسه شود.` })), total: 0 };
  const items = [], errors = [], st = { seen: new Map(), rowNo: 0 };
  let total = 0;
  for (let i = m.row + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    if (r.every(empty)) continue;
    total++; st.rowNo = i + 1;
    const cells = {}; for (const c of def.columns) cells[c.key] = m.map[c.key] === undefined ? null : r[m.map[c.key]];
    const res = def.row(cells, ctx, st);
    if (res.errors) errors.push(...res.errors.map((e) => ({ row: i + 1, ...e }))); else items.push({ row: i + 1, payload: res.payload });
  }
  return { items, errors, total };
}

// Inserts in batches of 100; if a batch fails, its rows are retried one by one so only the bad rows are reported.
export async function insertItems(def, items, ctx, onProgress = () => {}) {
  const errors = []; let inserted = 0;
  for (let i = 0; i < items.length; i += 100) {
    const chunk = items.slice(i, i + 100);
    try { await def.insertMany(chunk.map((x) => x.payload), ctx); inserted += chunk.length; }
    catch (e) {
      if (e.noRetry) { chunk.forEach((x) => errors.push({ row: x.row, column: '', value: '', message: e.userMessage || friendlyError(e) })); continue; }
      for (const x of chunk) {
        try { await def.insertMany([x.payload], ctx); inserted++; }
        catch (e2) { errors.push({ row: x.row, column: '', value: '', message: e2.userMessage || friendlyError(e2) }); }
      }
    }
    onProgress(Math.min(i + 100, items.length), items.length);
  }
  return { inserted, errors };
}
