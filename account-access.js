import { el, openDialog, toast, toastError, friendlyError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { getAccounts } from './lists.js';
import { accountPicker } from './account-picker.js';

// Account-level access (admin only). A "restricted" user sees only the accounts granted to him/her
// (plus the accounts he/she creates): their persons, tasks, sales status and history. Everyone else is unchanged.

const restrictedOnly = (users) => users.filter((u) => !u.all_accounts && !u.is_admin && u.active);

// Dialog from "settings > login accounts": choose "all accounts" or restricted, and manage two lists:
//  - accounts the user can see (✕ = take the access away; this is remembered as a block)
//  - accounts an admin blocked by hand (they are never granted automatically again; each can be granted again or just unblocked)
export async function openUserAccountsDialog(user, ctx) {
  let granted = [], blocked = [], term = '';
  const body = el('div', { class: 'dform' });
  const err = el('div', { class: 'form-error error', role: 'alert' });
  const { close } = openDialog('دسترسی به اکانت‌ها — ' + (user.display_name || user.email), body);
  const norm = (t) => String(t || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLowerCase();

  const all = el('input', { type: 'checkbox', checked: user.all_accounts, disabled: user.is_admin, id: 'ua-all' });
  const grantedChips = el('div', { class: 'link-chips scroll' });
  const blockedChips = el('div', { class: 'link-chips scroll' });
  const grantedTitle = el('h3', { class: 'dlg-sub' }), blockedTitle = el('h3', { class: 'dlg-sub' });
  const accounts = await getAccounts().catch(() => []);
  const picker = accountPicker(accounts, null, 'افزودن اکانت به این کاربر (جستجو)');
  const filter = el('input', { type: 'search', placeholder: 'جستجو در هر دو فهرست…', 'aria-label': 'جستجو در فهرست اکانت‌ها' });
  filter.addEventListener('input', () => { term = norm(filter.value); draw(); });
  const section = el('div', {}, picker.root, filter, grantedTitle, grantedChips, blockedTitle, blockedChips);

  const fail = (e) => { err.textContent = e.userMessage || friendlyError(e); };
  const note = () => ctx && ctx.update({ all_accounts: all.checked || user.is_admin, accounts_count: granted.length });
  async function reload() {
    [granted, blocked] = await Promise.all([api.adminUserAccounts(user.user_id), api.adminUserBlocks(user.user_id)]);
    draw(); note();
  }
  const chipBtn = (ic, title, fn) => { const b = el('button', { type: 'button', class: 'chip-x', title, 'aria-label': title }, icon(ic, 13)); b.addEventListener('click', async () => { err.textContent = ''; try { await fn(); await reload(); } catch (e) { fail(e); } }); return b; };
  function draw() {
    const f = (list) => list.filter((a) => !term || norm(a.name).includes(term));
    const g = f(granted), b = f(blocked);
    grantedTitle.textContent = `اکانت‌هایی که دسترسی دارد (${granted.length})`;
    blockedTitle.textContent = `اکانت‌هایی که ادمین دستی مسدود کرده (${blocked.length})`;
    grantedChips.replaceChildren(...(g.length ? g.map((a) => el('span', { class: 'link-chip' }, a.name,
      chipBtn('x', 'گرفتن دسترسی (مسدود می‌شود و تعریف کار جدید آن را برنمی‌گرداند)', () => api.adminRevokeAccounts(user.user_id, [a.id])))) : [el('span', { class: 'muted' }, granted.length ? 'موردی پیدا نشد.' : 'هنوز اکانتی به این کاربر سپرده نشده است؛ فعلاً هیچ اکانتی نمی‌بیند.')]));
    blockedChips.replaceChildren(...(b.length ? b.map((a) => el('span', { class: 'link-chip blocked' }, a.name,
      chipBtn('check', 'سپردن دوباره (مسدودی برداشته و دسترسی داده می‌شود)', () => api.adminGrantAccounts(user.user_id, [a.id])),
      chipBtn('trash', 'فقط رفع مسدودی (دسترسی داده نمی‌شود؛ ممکن است با تعریف کار جدید خودکار باز شود)', () => api.adminUnblockAccounts(user.user_id, [a.id])))) : [el('span', { class: 'muted' }, blocked.length ? 'موردی پیدا نشد.' : 'هیچ اکانتی مسدود نشده است.')]));
    section.hidden = all.checked;
  }
  picker.onPick(async (id) => {
    if (!id) return;
    setTimeout(() => picker.clear(), 0);
    if (granted.some((g) => g.id === id)) return;
    err.textContent = '';
    try { await api.adminGrantAccounts(user.user_id, [id]); await reload(); } catch (e) { fail(e); }
  });
  all.addEventListener('change', async () => {
    err.textContent = '';
    try { await api.adminSetUserScope(user.user_id, all.checked); draw(); note(); toast(all.checked ? 'این کاربر همهٔ اکانت‌ها را می‌بیند.' : 'این کاربر فقط اکانت‌های سپرده‌شده را می‌بیند.', 'ok'); }
    catch (e) { all.checked = !all.checked; fail(e); }
  });

  const done = el('button', { type: 'button', class: 'primary' }, 'بستن');
  done.addEventListener('click', close);
  body.append(
    el('label', { class: 'gear-row', for: 'ua-all' }, all, el('span', { class: 'grow' }, user.is_admin ? 'مدیر همیشه همهٔ اکانت‌ها را می‌بیند' : 'دسترسی به همهٔ اکانت‌ها')),
    el('p', { class: 'muted small' }, 'اگر این گزینه خاموش باشد، کاربر فقط اکانت‌های سپرده‌شده به خودش (و اکانت‌هایی که خودش می‌سازد) را می‌بیند؛ همراه با اشخاص، همهٔ کارها و وضعیت فروشِ همان اکانت‌ها. وقتی برای او کار تعریف شود، اکانتش خودکار باز می‌شود، مگر اینکه شما دسترسی آن اکانت را دستی گرفته (مسدود کرده) باشید.'),
    section, err, el('div', { class: 'actions' }, done));
  try { await reload(); } catch (e) { toastError(e); draw(); }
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
