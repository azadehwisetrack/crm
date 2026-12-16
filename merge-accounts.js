import { el, openDialog, toast, friendlyError } from './ui.js';
import { icon } from './icons.js';
import { api, sb, run } from './api.js';
import { getAccounts, resetAccounts } from './lists.js';
import { accountPicker } from './account-picker.js';

// Merge accounts (admin only). Pick the MAIN account; the others are merged into it: their persons, tasks, tags and sales status
// move to the main account, then the other accounts are removed (a copy of each is kept in the database log).
// accounts: [{ id, name }] to start with (more can be added by search). onDone(mainId, removedIds) runs after a successful merge.

// calls the database function rpc_merge_accounts (all or nothing); messages raised by the function are shown as they are
async function mergeRequest(mainId, otherIds) {
  try {
    const res = await run(sb.rpc('rpc_merge_accounts', { p_main: mainId, p_others: otherIds }), { quiet: true });
    api.clearCache();
    return res;
  } catch (e) {
    if (e && (e.code === 'P0001' || e.code === '42501') && e.message) e.userMessage = e.message;
    throw e;
  }
}

export async function openMergeDialog({ accounts: initial, onDone }) {
  let list = initial.map((a) => ({ id: a.id, name: a.name }));
  let mainId = list[0]?.id;
  const usage = new Map();
  const body = el('div', { class: 'dform' });
  const err = el('div', { class: 'form-error error', role: 'alert' });
  const { close } = openDialog('ادغام اکانت‌ها', body);
  const all = await getAccounts().catch(() => []);
  const picker = accountPicker(all, null, 'افزودن اکانت دیگر به این ادغام (جستجو)');
  const rows = el('div', { class: 'merge-list' });
  const sure = el('input', { type: 'checkbox', id: 'merge-sure' });
  const go = el('button', { type: 'submit', class: 'primary danger-btn' });
  const summary = el('p', { class: 'warn-text' });

  async function loadUsage(a) {
    if (usage.has(a.id)) return;
    usage.set(a.id, undefined);
    try { usage.set(a.id, await run(sb.rpc('rpc_account_usage', { p_id: a.id }), { quiet: true })); } catch { usage.set(a.id, null); }
    draw();
  }
  function draw() {
    rows.replaceChildren(...list.map((a) => {
      const u = usage.get(a.id);
      const radio = el('input', { type: 'radio', name: 'merge-main', checked: a.id === mainId, 'aria-label': 'اکانت اصلی' });
      radio.addEventListener('change', () => { mainId = a.id; draw(); });
      const rm = el('button', { type: 'button', class: 'chip-x', title: 'حذف از ادغام', 'aria-label': 'حذف ' + a.name }, icon('x', 13));
      rm.addEventListener('click', (e) => { e.preventDefault(); list = list.filter((x) => x.id !== a.id); if (mainId === a.id) mainId = list[0]?.id; draw(); });
      return el('label', { class: 'merge-row' + (a.id === mainId ? ' main' : '') }, radio,
        el('span', { class: 'grow' }, el('b', {}, a.name), a.id === mainId ? el('span', { class: 'tag-badge c-green' }, 'اکانت اصلی') : null),
        el('span', { class: 'muted small' }, u ? `${u.tasks} کار · ${u.persons} شخص · ${u.opportunities} وضعیت فروش` : '…'), rm);
    }));
    const main = list.find((a) => a.id === mainId), others = list.filter((a) => a.id !== mainId);
    go.textContent = main ? `ادغام ${others.length} اکانت در «${main.name}»` : 'ادغام';
    go.disabled = !(main && others.length >= 1 && sure.checked);
    summary.textContent = main && others.length
      ? `اکانت‌های ${others.map((a) => '«' + a.name + '»').join('، ')} در «${main.name}» ادغام و حذف می‌شوند. همهٔ اشخاص، کارها و تگ‌هایشان به «${main.name}» منتقل می‌شود.` : 'حداقل دو اکانت لازم است.';
    list.forEach(loadUsage);
  }
  picker.onPick((id) => {
    if (!id) return;
    setTimeout(() => picker.clear(), 0);
    const a = all.find((x) => x.id === id);
    if (a && !list.some((x) => x.id === id)) { list = [...list, { id: a.id, name: a.name }]; if (!mainId) mainId = a.id; draw(); }
  });
  sure.addEventListener('change', draw);

  const form = el('form', { novalidate: true, class: 'dform' },
    el('p', { class: 'muted' }, 'اکانتی را که می‌خواهید بماند، «اصلی» انتخاب کنید. بقیه در آن ادغام می‌شوند.'),
    rows, picker.root, summary,
    el('ul', { class: 'muted small merge-notes' },
      el('li', {}, 'اشخاص: به اکانت اصلی وصل می‌شوند (شخص تکراری دوباره ساخته نمی‌شود) و شخص اصلیِ اکانت اصلی عوض نمی‌شود.'),
      el('li', {}, 'کارها و تگ‌ها: همه منتقل می‌شوند (تگ‌ها بدون تکرار جمع می‌شوند).'),
      el('li', {}, 'وضعیت فروش هر محصول: اگر هر دو اکانت دارند، پیشرفته‌تر می‌ماند (پیروزی، در جریان، در انتظار، شکست، بالقوه).'),
      el('li', {}, 'اطلاعات خالیِ اکانت اصلی (تلفن، شهر، آدرس…) از بقیه پر می‌شود و ستارهٔ بیشتر می‌ماند.'),
      el('li', {}, 'کاربران محدودی که به اکانت‌های حذف‌شده دسترسی داشتند، به اکانت اصلی دسترسی می‌گیرند.'),
      el('li', {}, 'یک نسخهٔ کامل از هر اکانت حذف‌شده در لاگ دیتابیس می‌ماند.')),
    el('label', { class: 'gear-row', for: 'merge-sure' }, sure, el('span', { class: 'grow' }, 'متوجه‌ام که اکانت‌های غیر اصلی حذف می‌شوند.')),
    err, el('div', { class: 'actions' }, go));
  body.append(form);
  draw();
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    const others = list.filter((a) => a.id !== mainId);
    if (!mainId || !others.length || !sure.checked) return;
    go.disabled = true;
    try {
      const r = await mergeRequest(mainId, others.map((a) => a.id));
      resetAccounts(); close();
      toast(`ادغام انجام شد: ${r.accounts_removed} اکانت، ${r.tasks} کار و ${r.persons} شخص به اکانت اصلی منتقل شد.`, 'ok', 7000);
      if (onDone) onDone(mainId, others.map((a) => a.id));
    } catch (ex) { console.error(ex); err.textContent = ex.userMessage || friendlyError(ex); go.disabled = false; }
  });
}
