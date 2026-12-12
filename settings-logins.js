import { el, openDialog, toast, friendlyError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { dataTable } from './datatable.js';
import { field } from './fields.js';
import { state } from './auth.js';
import { MENUS } from './i18n.js';
import { openUserAccountsDialog } from './account-access.js';

const menuText = (r) => (r.is_admin ? 'همه (مدیر)' : !r.allowed_menus ? 'همه' : r.allowed_menus.length ? MENUS.filter(([k]) => r.allowed_menus.includes(k)).map(([, l]) => l).join('، ') : 'هیچ‌کدام');
const randomPassword = () => {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', buf = new Uint32Array(12);
  crypto.getRandomValues(buf);
  return [...buf].map((n) => chars[n % chars.length]).join('');
};

// Admin only: login accounts. Shows each account's e-mail, links it to a task user, lets the admin
// set a new password and choose which menus the user can open.
export async function renderLogins(host) {
  const [users, taskUsers] = await Promise.all([api.adminListUsers(), api.listRows('task_users')]);
  const myId = state.session?.user?.id;
  const nameOf = (id) => taskUsers.find((x) => x.id === id)?.name || null;
  const rows = users.map((u) => ({ ...u, task_user_name: nameOf(u.task_user_id) }));

  function passwordDialog(r) {
    const pw = el('input', { type: 'text', class: 'ltr', autocomplete: 'off', 'aria-label': 'رمز جدید', placeholder: 'حداقل ۸ نویسه' });
    const gen = el('button', { type: 'button', class: 'btn ghost' }, icon('key', 16), 'ساخت رمز تصادفی');
    const err = el('div', { class: 'form-error error', role: 'alert' });
    const ok = el('button', { type: 'submit', class: 'primary' }, 'تغییر رمز');
    const form = el('form', { class: 'dform', novalidate: true },
      el('p', { class: 'muted' }, `ایمیل: ${r.email}`), field('رمز جدید', pw).root,
      el('p', { class: 'muted small' }, 'رمز را به خود کاربر بدهید. کاربر با رمز جدید وارد می‌شود و می‌تواند بعداً از صفحهٔ پروفایل رمزش را عوض کند.'),
      err, el('div', { class: 'actions' }, ok, gen));
    const { close } = openDialog('تغییر رمز — ' + (r.display_name || r.email), form);
    pw.focus();
    gen.addEventListener('click', () => { pw.value = randomPassword(); pw.select(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.textContent = '';
      if (pw.value.length < 8) { err.textContent = 'رمز باید حداقل ۸ نویسه باشد.'; pw.focus(); return; }
      ok.disabled = true;
      try { await api.adminSetPassword(r.user_id, pw.value); close(); toast('رمز تغییر کرد.', 'ok'); }
      catch (ex) { console.error(ex); err.textContent = ex.userMessage || friendlyError(ex); } finally { ok.disabled = false; }
    });
  }

  function menusDialog(r, ctx) {
    const cur = new Set(r.allowed_menus || MENUS.map(([k]) => k));
    const boxes = MENUS.map(([k, label]) => { const cb = el('input', { type: 'checkbox', checked: cur.has(k), disabled: r.is_admin }); return { k, cb, row: el('label', { class: 'gear-row' }, cb, el('span', { class: 'grow' }, label)) }; });
    const err = el('div', { class: 'form-error error', role: 'alert' });
    const ok = el('button', { type: 'submit', class: 'primary', disabled: r.is_admin }, 'ذخیره');
    const form = el('form', { class: 'dform', novalidate: true },
      el('p', { class: 'muted small' }, r.is_admin ? 'مدیر به همهٔ منوها (و تنظیمات) دسترسی دارد.' : 'فقط منوهای تیک‌خورده برای این کاربر دیده و باز می‌شود. «پروفایل» همیشه در دسترس است و «تنظیمات» فقط برای مدیر است.'),
      el('div', { class: 'gear-list' }, boxes.map((b) => b.row)), err, el('div', { class: 'actions' }, ok));
    const { close } = openDialog('دسترسی منوها — ' + (r.display_name || r.email), form);
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.textContent = ''; ok.disabled = true;
      const sel = boxes.filter((b) => b.cb.checked).map((b) => b.k);
      const menus = sel.length === MENUS.length ? null : sel;          // everything ticked = no restriction
      try { await api.adminSetUserAccess(r.user_id, r.task_user_id ?? null, menus, r.active); ctx.update({ allowed_menus: menus }); close(); toast('دسترسی ذخیره شد.', 'ok'); }
      catch (ex) { console.error(ex); err.textContent = ex.userMessage || friendlyError(ex); ok.disabled = false; }
    });
  }

  const t = dataTable({ onRefresh: async () => { const fresh = await api.adminListUsers(); t.setRows(fresh.map((u) => ({ ...u, task_user_name: nameOf(u.task_user_id) }))); },
    id: 'settings-logins', title: 'حساب‌های ورود', defaultSort: { key: 'name', dir: 'asc' },
    columns: [
      { key: 'email', title: 'ایمیل (نام ورود)', width: 240, value: (r) => r.email, render: (r) => el('span', { class: 'ltr' }, r.email || '—') },
      { key: 'name', title: 'نام نمایشی', width: 150, value: (r) => r.display_name },
      { key: 'task_user', title: 'متصل به کاربر کار', width: 170, value: (r) => r.task_user_name,
        edit: {
          type: 'select', options: () => [{ value: '', label: '— بدون اتصال —' }, ...taskUsers.map((x) => ({ value: x.id, label: x.name }))],
          getValue: (r) => r.task_user_id ?? '',
          save: async (r, v) => { const id = v ? Number(v) : null; await api.adminSetUserAccess(r.user_id, id, r.allowed_menus ?? null, r.active); return { task_user_id: id, task_user_name: nameOf(id) }; },
        } },
      { key: 'role', title: 'نقش', width: 90, value: (r) => (r.is_admin ? 'مدیر' : 'کاربر') },
      { key: 'active', title: 'وضعیت', width: 110, value: (r) => (r.active ? 'فعال' : 'غیرفعال'),
        edit: {
          type: 'select', canEdit: (r) => r.user_id !== myId, options: () => [{ value: '1', label: 'فعال' }, { value: '0', label: 'غیرفعال' }],
          getValue: (r) => (r.active ? '1' : '0'),
          save: async (r, v) => { await api.adminSetUserAccess(r.user_id, r.task_user_id ?? null, r.allowed_menus ?? null, v === '1'); return { active: v === '1' }; },
        } },
      { key: 'scope', title: 'دسترسی اکانت', width: 170, value: (r) => (r.is_admin || r.all_accounts ? 'همهٔ اکانت‌ها' : `محدود (${r.accounts_count || 0} اکانت)`) },
      { key: 'menus', title: 'منوهای قابل دسترسی', width: 260, value: (r) => menuText(r) },
      { key: 'act', title: '', width: 130, noSort: true, noFilter: true, noExport: true, value: () => '',
        render: (r, ctx) => {
          const b = (name, label, fn) => { const x = el('button', { type: 'button', class: 'icon-btn', title: label, 'aria-label': label }, icon(name, 16)); x.addEventListener('click', fn); return x; };
          return el('span', { class: 'row-actions' }, b('menu', 'دسترسی منوها', () => menusDialog(r, ctx)), b('building', 'دسترسی به اکانت‌ها', () => openUserAccountsDialog(r, ctx)), b('key', 'تغییر رمز', () => passwordDialog(r)));
        } },
    ],
    rows,
  });
  host.append(el('p', { class: 'muted' }, 'هر حساب ورود را به یک «کاربر کار» وصل کنید. اتصال، دسترسی منوها و فعال/غیرفعال بودن را همین‌جا تنظیم کنید. برای تغییر رمز، دکمهٔ کلید را بزنید. دسترسی منوها فقط نمایش و باز شدن بخش‌ها را کنترل می‌کند.'),
    el('div', { class: 'card flush' }, t.root));
}
