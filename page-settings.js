import { renderLogAccess } from './log-access.js';
import { el, clear, toast, friendlyError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { resetLists } from './lists.js';
import { dataTable } from './datatable.js';
import { openImportDialog } from './import-dialog.js';
import { shortcutEditor } from './shortcuts.js';
import { buildBackup, downloadBlob, markBackupDone, lastBackup } from './export.js';
import { formatDateTime } from './jalali.js';
import { renderLogins } from './settings-logins.js';
import { renderTagsSettings } from './settings-tags.js';

// Admin only. One editable list per tab (the same table component: sort, filter, gear, Excel export / import).
const TABS = [
  { key: 'logins', title: 'حساب‌های ورود' },
  { key: 'users', title: 'کاربران کار', table: 'task_users', hint: 'کسانی که کارها به آن‌ها محول می‌شود (فقط نام لازم است). اتصال هر کاربر به حساب ورودش در «حساب‌های ورود» انجام می‌شود.' },
  { key: 'statuses', title: 'وضعیت کارها', table: 'task_statuses', hint: 'پیش‌فرض: برای انجام، انجام شده، کنسل شده. می‌توانید ویرایش، اضافه یا حذف کنید.' },
  { key: 'types', title: 'نوع کار', table: 'task_types', hint: 'پیش‌فرض: تماس، جلسه، یادداشت. می‌توانید ویرایش، اضافه یا حذف کنید.' },
  { key: 'products', title: 'محصولات', table: 'products', hint: 'محصولات در صفحهٔ هر اکانت با «وضعیت فروش» نمایش داده می‌شوند.' },
  { key: 'fields', title: 'حوزه فعالیت اکانت‌ها', table: 'activity_fields', hint: 'گزینه‌های «حوزه فعالیت» در فرم اکانت.' },
  { key: 'tags', title: 'تگ‌ها' },
  { key: 'shortcuts', title: 'میانبرها' },
  { key: 'backup', title: 'پشتیبان‌گیری' },
];
const IN_USE = 'این مورد در جای دیگری (اکانت، کار یا محصول) استفاده شده و حذف نمی‌شود. اگر دیگر نمی‌خواهیدش، نامش را ویرایش کنید.';
const fail = (m) => Object.assign(new Error('x'), { userMessage: m });

async function listEditor(host, cfg) {
  const err = el('div', { class: 'form-error error', role: 'alert' });
  const guard = async (btn, okMsg, fn) => { err.textContent = ''; btn.disabled = true; try { await fn(); if (okMsg) toast(okMsg, 'ok'); } catch (e) { console.error(e); err.textContent = e.userMessage || friendlyError(e); } finally { btn.disabled = false; } };
  let rows = [];
  const t = dataTable({ onRefresh: () => draw(), 
    id: 'settings-' + cfg.key, title: cfg.title, defaultSort: cfg.table === 'task_types' || cfg.table === 'task_statuses' ? null : { key: 'name', dir: 'asc' },
    onImport: () => openImportDialog(cfg.key, { onDone: draw }),
    columns: [
      { key: 'name', title: 'نام', width: 320, value: (r) => r.name, render: (r) => { const i = el('input', { type: 'text', value: r.name, 'aria-label': 'نام' }); r._input = i; return i; } },
      { key: 'act', title: '', width: 100, noSort: true, noFilter: true, noExport: true, value: () => '',
        render: (r) => {
          const sv = el('button', { type: 'button', class: 'icon-btn', title: 'ذخیره', 'aria-label': 'ذخیره' }, icon('check', 16));
          const del = el('button', { type: 'button', class: 'icon-btn danger', title: 'حذف', 'aria-label': 'حذف' }, icon('trash', 16));
          sv.addEventListener('click', () => guard(sv, 'ذخیره شد.', async () => {
            const name = (r._input.value || '').trim(); if (!name) throw fail('نام نباید خالی باشد.');
            try { await api.updateRow(cfg.table, r.id, { name }); } catch (e) { if (e.code === '23505') e.userMessage = 'این نام قبلاً ثبت شده است.'; throw e; }
            r.name = name; resetLists();
          }));
          del.addEventListener('click', () => guard(del, 'حذف شد.', async () => {
            if (!window.confirm(`«${r.name}» حذف شود؟`)) return;
            try { await api.deleteRow(cfg.table, r.id); } catch (e) { if (e.code === '23503') e.userMessage = IN_USE; throw e; }
            resetLists(); await draw();
          }));
          return el('span', { class: 'row-actions' }, sv, del);
        } },
    ],
  });
  const newName = el('input', { type: 'text', placeholder: 'مورد جدید…', 'aria-label': 'مورد جدید' });
  const add = el('button', { type: 'button', class: 'btn primary' }, icon('plus', 17), 'افزودن');
  const addRow = async () => guard(add, 'اضافه شد.', async () => {
    const name = newName.value.replace(/\s+/g, ' ').trim(); if (!name) throw fail('نام را وارد کنید.');
    const row = { name }; if (cfg.table === 'task_types' || cfg.table === 'task_statuses') row.sort = rows.reduce((m, r) => Math.max(m, r.sort || 0), 0) + 1;
    try { await api.addRow(cfg.table, row); } catch (e) { if (e.code === '23505') e.userMessage = 'این نام قبلاً ثبت شده است.'; throw e; }
    newName.value = ''; resetLists(); await draw();
  });
  add.addEventListener('click', addRow);
  newName.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addRow(); } });
  host.append(el('p', { class: 'muted' }, cfg.hint || ''), el('div', { class: 'add-row' }, newName, add), err, el('div', { class: 'card flush' }, t.root));
  async function draw() { rows = await api.listRows(cfg.table); t.setRows(rows); }
  await draw();
}

function backupCard(host) {
  const status = el('p', { class: 'muted' }), err = el('div', { class: 'form-error error', role: 'alert' });
  const btn = el('button', { type: 'button', class: 'btn primary' }, icon('download', 17), 'خروجی بکاپ');
  function showLast() {
    const last = lastBackup();
    if (!last) { status.textContent = 'در این مرورگر هنوز بکاپی گرفته نشده است.'; status.className = 'error'; return; }
    const days = Math.floor((Date.now() - new Date(last).getTime()) / 864e5);
    status.textContent = `آخرین بکاپ در این مرورگر: ${formatDateTime(last)} (${days} روز پیش)`; status.className = days > 7 ? 'error' : 'muted';
  }
  showLast();
  btn.addEventListener('click', async () => {
    err.textContent = ''; btn.disabled = true;
    try { const { blob, filename, counts } = await buildBackup(); downloadBlob(blob, filename); markBackupDone(); showLast(); toast(`بکاپ دانلود شد (${Object.values(counts).reduce((a, b) => a + b, 0)} ردیف).`, 'ok'); }
    catch (e) { console.error(e); err.textContent = e.userMessage || friendlyError(e); } finally { btn.disabled = false; }
  });
  host.append(el('div', { class: 'card' }, el('p', {}, 'یک فایل ZIP شامل یک فایل CSV برای هر جدول (UTF-8، مناسب Excel). بکاپ خودکار وجود ندارد؛ هفته‌ای یک بار بگیرید و جای امنی نگه دارید.'), status, err, el('div', { class: 'actions' }, btn)));
}

TABS.push({ key: 'log-access', title: 'دسترسی لاگ' });

export async function renderSettings(view, { params }) {
  const tab = TABS.find((x) => x.key === params.tab) || TABS[0];
  view.append(el('div', { class: 'page-head' }, el('h1', {}, 'تنظیمات')),
    el('div', { class: 'chips', role: 'navigation', 'aria-label': 'زیرمنوی تنظیمات' }, TABS.map((x) => el('a', { class: 'chip', href: '#/settings/' + x.key, 'aria-pressed': String(x.key === tab.key) }, x.title))));
  const host = el('div', { class: 'settings-body' });
  view.append(host);
  if (tab.key === 'backup') backupCard(host);
  else if (tab.key === 'shortcuts') host.append(el('div', { class: 'card' }, shortcutEditor()));
  else {
    try { if (tab.key === 'logins') await renderLogins(host); else if (tab.key === 'tags') await renderTagsSettings(host); else if (tab.key === 'log-access') await renderLogAccess(host); else await listEditor(host, tab); }
    catch (e) { console.error(e); host.append(el('div', { class: 'card error' }, 'بارگذاری ناموفق بود: ' + friendlyError(e))); }
  }
}
