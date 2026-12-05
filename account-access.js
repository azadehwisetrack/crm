import { el, openDialog, toast, toastError, friendlyError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { getAccounts } from './lists.js';
import { accountPicker } from './account-picker.js';

// Account-level access (admin only). A "restricted" user sees only the accounts granted to him/her
// (plus the accounts he/she creates): their persons, tasks, sales status and history. Everyone else is unchanged.

const restrictedOnly = (users) => users.filter((u) => !u.all_accounts && !u.is_admin && u.active);

// Dialog from "settings > login accounts": choose "all accounts" or restricted, and manage the granted accounts.
export async function openUserAccountsDialog(user, ctx) {
  let granted = [];
  const body = el('div', { class: 'dform' });
  const err = el('div', { class: 'form-error error', role: 'alert' });
  const { close } = openDialog('دسترسی به اکانت‌ها — ' + (user.display_name || user.email), body);

  const all = el('input', { type: 'checkbox', checked: user.all_accounts, disabled: user.is_admin, id: 'ua-all' });
  const chips = el('div', { class: 'link-chips' });
  const accounts = await getAccounts().catch(() => []);
  const picker = accountPicker(accounts, null, 'افزودن اکانت به این کاربر (جستجو)');
  const section = el('div', {}, el('h3', { class: 'dlg-sub' }, 'اکانت‌های این کاربر'), chips, picker.root);

  const note = (n) => ctx && ctx.update({ all_accounts: all.checked || user.is_admin, accounts_count: n });
  function drawChips() {
    chips.replaceChildren(...(granted.length ? granted.map((a) => {
      const x = el('button', { type: 'button', class: 'chip-x', title: 'گرفتن دسترسی', 'aria-label': 'گرفتن دسترسی ' + a.name }, icon('x', 13));
      x.addEventListener('click', async () => {
        err.textContent = '';
        try { await api.adminRevokeAccounts(user.user_id, [a.id]); granted = granted.filter((g) => g.id !== a.id); drawChips(); note(granted.length); }
        catch (e) { err.textContent = e.userMessage || friendlyError(e); }
      });
      return el('span', { class: 'link-chip' }, a.name, x);
    }) : [el('span', { class: 'muted' }, 'هنوز اکانتی به این کاربر سپرده نشده است؛ فعلاً هیچ اکانتی نمی‌بیند.')]));
    section.hidden = all.checked;
  }
  picker.onPick(async (id) => {
    if (!id) return;
    const a = accounts.find((x) => x.id === id);
    setTimeout(() => picker.clear(), 0);
    if (!a || granted.some((g) => g.id === id)) return;
    err.textContent = '';
    try { await api.adminGrantAccounts(user.user_id, [id]); granted = [...granted, { id: a.id, name: a.name }].sort((x, y) => x.name.localeCompare(y.name, 'fa')); drawChips(); note(granted.length); }
    catch (e) { err.textContent = e.userMessage || friendlyError(e); }
  });
  all.addEventListener('change', async () => {
    err.textContent = '';
    try { await api.adminSetUserScope(user.user_id, all.checked); drawChips(); note(granted.length); toast(all.checked ? 'این کاربر همهٔ اکانت‌ها را می‌بیند.' : 'این کاربر فقط اکانت‌های سپرده‌شده را می‌بیند.', 'ok'); }
    catch (e) { all.checked = !all.checked; err.textContent = e.userMessage || friendlyError(e); }
  });

  body.append(
    el('label', { class: 'gear-row', for: 'ua-all' }, all, el('span', { class: 'grow' }, user.is_admin ? 'مدیر همیشه همهٔ اکانت‌ها را می‌بیند' : 'دسترسی به همهٔ اکانت‌ها')),
    el('p', { class: 'muted small' }, 'اگر این گزینه خاموش باشد، کاربر فقط اکانت‌های سپرده‌شده به خودش (و اکانت‌هایی که خودش می‌سازد) را می‌بیند؛ همراه با اشخاص، همهٔ کارها و وضعیت فروشِ همان اکانت‌ها. بقیهٔ اکانت‌ها برایش وجود ندارند.'),
    section, err);
  try { granted = await api.adminUserAccounts(user.user_id); } catch (e) { toastError(e); }
  drawChips();
  const done = el('button', { type: 'button', class: 'primary' }, 'بستن');
  done.addEventListener('click', close);
  body.append(el('div', { class: 'actions' }, done));
}

// Bulk action on the accounts table: give the ticked accounts to a restricted user (or take them away).
export async function openGrantDialog(rows) {
  let users;
  try { users = restrictedOnly(await api.adminListUsers()); } catch (e) { toastError(e); return; }
  if (!users.length) { toast('هنوز کاربر محدودی نداریم. در تنظیمات ← حساب‌های ورود، برای یک کاربر «دسترسی اکانت» را محدود کنید.', 'info', 8000); return; }
  const sel = el('select', { 'aria-label': 'کاربر' }, users.map((u) => el('option', { value: u.user_id }, u.display_name || u.email)));
  const mode = el('select', { 'aria-label': 'عمل' }, el('option', { value: 'grant' }, 'سپردن این اکانت‌ها به کاربر'), el('option', { value: 'revoke' }, 'گرفتن دسترسی کاربر از این اکانت‌ها'));
  const err = el('div', { class: 'form-error error', role: 'alert' });
  const ok = el('button', { type: 'submit', class: 'primary' }, `اعمال روی ${rows.length} اکانت`);
  const form = el('form', { class: 'dform', novalidate: true },
    el('p', { class: 'muted' }, `${rows.length} اکانت انتخاب شده است. فقط کاربرانِ «محدود» در این فهرست هستند.`),
    el('div', { class: 'field' }, el('label', {}, 'کاربر'), sel), el('div', { class: 'field' }, el('label', {}, 'عمل'), mode), err, el('div', { class: 'actions' }, ok));
  const { close } = openDialog('سپردن اکانت به کاربر', form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = ''; ok.disabled = true;
    try {
      const ids = rows.map((r) => r.id);
      if (mode.value === 'grant') await api.adminGrantAccounts(sel.value, ids); else await api.adminRevokeAccounts(sel.value, ids);
      close(); toast(mode.value === 'grant' ? `${rows.length} اکانت به کاربر سپرده شد.` : 'دسترسی کاربر گرفته شد.', 'ok');
    } catch (ex) { console.error(ex); err.textContent = ex.userMessage || friendlyError(ex); ok.disabled = false; }
  });
}

// Card on an account page: which restricted users can see this account (add / remove).
export function accessCard(account) {
  const body = el('div', {});
  const card = el('div', { class: 'card' }, el('h2', { class: 'card-title' }, icon('shield', 18), ' کاربران محدود با دسترسی به این اکانت'), body);
  async function load() {
    let granted, users;
    try { [granted, users] = await Promise.all([api.accountAccessUsers(account.id), api.adminListUsers()]); } catch (e) { body.replaceChildren(el('p', { class: 'muted' }, 'بارگذاری نشد.')); return; }
    const restricted = restrictedOnly(users), has = new Set(granted.map((g) => g.user_id));
    const chips = el('div', { class: 'link-chips' }, ...(granted.length ? granted.map((g) => {
      const x = el('button', { type: 'button', class: 'chip-x', title: 'گرفتن دسترسی', 'aria-label': 'گرفتن دسترسی ' + g.display_name }, icon('x', 13));
      x.addEventListener('click', async () => { try { await api.adminRevokeAccounts(g.user_id, [account.id]); await load(); } catch (e) { toast(e.userMessage || friendlyError(e), 'error'); } });
      return el('span', { class: 'link-chip' }, g.display_name, x);
    }) : [el('span', { class: 'muted' }, 'هیچ کاربر محدودی این اکانت را نمی‌بیند. (کاربران با دسترسی کامل و مدیر همیشه می‌بینند.)')]));
    const rest = restricted.filter((u) => !has.has(u.user_id));
    const wrap = [chips];
    if (rest.length) {
      const sel = el('select', { 'aria-label': 'کاربر' }, rest.map((u) => el('option', { value: u.user_id }, u.display_name || u.email)));
      const add = el('button', { type: 'button', class: 'btn' }, icon('plus', 16), 'سپردن به کاربر');
      add.addEventListener('click', async () => { add.disabled = true; try { await api.adminGrantAccounts(sel.value, [account.id]); toast('اکانت به کاربر سپرده شد.', 'ok'); await load(); } catch (e) { toast(e.userMessage || friendlyError(e), 'error'); add.disabled = false; } });
      wrap.push(el('div', { class: 'actions' }, sel, add));
    } else if (!restricted.length) wrap.push(el('p', { class: 'muted small' }, 'هنوز کاربر محدودی تعریف نشده است (تنظیمات ← حساب‌های ورود ← دسترسی اکانت).'));
    body.replaceChildren(...wrap);
  }
  load();
  return card;
}
