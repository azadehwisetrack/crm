import { el, openDialog, toastError } from './ui.js';
import { api } from './api.js';
import { loadLists } from './lists.js';
import { dataTable } from './datatable.js';
import { taskColumns, taskRowClass } from './tasks-ui.js';
import { formatDate } from './jalali.js';

const tehranDay = (ts) => (ts ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date(ts)) : null);

// Dashboard card "کارهای برای انجام": every task whose status is "to do" (all dates), editable like the tasks table.
export async function openTodoList() {
  const host = el('div', { class: 'wk-detail' }, el('p', { class: 'muted' }, 'در حال بارگذاری…'));
  const { dlg } = openDialog('کارهای برای انجام', host);
  dlg.classList.add('wide');
  let lists, rows;
  try { [lists, rows] = await Promise.all([loadLists(), api.tasksByKind('todo')]); } catch (e) { toastError(e); host.replaceChildren(el('p', { class: 'error' }, 'بارگذاری ناموفق بود.')); return; }
  const reload = async () => { t.setRows(await api.tasksByKind('todo')); };    // a task that is no longer "to do" leaves the list
  const t = dataTable({
    onRefresh: reload, id: 'dash-todo', title: 'کارهای برای انجام', rows, defaultSort: { key: 'date', dir: 'asc' }, rowClass: taskRowClass(), exportName: 'todo-tasks',
    columns: taskColumns({ statuses: lists.statuses, lists, onChanged: reload, onSaved: reload }),
    onBulk: async (rs, patch) => { await api.bulkUpdateTasks(rs.map((r) => r.id), patch); reload(); },
  });
  host.replaceChildren(t.root);
}

// Dashboard card "پیروزی‌ها": every account/product that is in the Won status.
export async function openWonList() {
  const host = el('div', { class: 'wk-detail' }, el('p', { class: 'muted' }, 'در حال بارگذاری…'));
  const { dlg, close } = openDialog('پیروزی‌ها', host);
  dlg.classList.add('wide');
  window.addEventListener('hashchange', close, { once: true });
  const build = async () => {
    const [opps, accounts, products] = await Promise.all([api.allOpps(), api.accounts(), api.activeProducts().catch(() => [])]);
    const acc = new Map(accounts.map((a) => [a.id, a])), prod = new Map(products.map((p) => [p.id, p.name]));
    return opps.filter((o) => o.stage === 'Won' && acc.has(o.account_id)).map((o) => ({ account_id: o.account_id, account_name: acc.get(o.account_id).name, product: prod.get(o.product_id) || '#' + o.product_id, date: tehranDay(o.closed_at) }));
  };
  let rows;
  try { rows = await build(); } catch (e) { toastError(e); host.replaceChildren(el('p', { class: 'error' }, 'بارگذاری ناموفق بود.')); return; }
  const t = dataTable({
    onRefresh: async () => { t.setRows(await build()); }, id: 'dash-won', title: 'پیروزی‌ها', rows, defaultSort: { key: 'date', dir: 'desc' }, emptyText: 'موردی نیست.', exportName: 'won',
    columns: [
      { key: 'account', title: 'اکانت', width: 240, value: (r) => r.account_name, render: (r) => el('a', { href: '#/account/' + r.account_id }, r.account_name) },
      { key: 'product', title: 'محصول', width: 140, value: (r) => r.product },
      { key: 'date', title: 'تاریخ پیروزی', width: 140, value: (r) => r.date, text: (r) => (r.date ? formatDate(r.date) : 'ثبت نشده'), filterSort: 'desc' },
    ],
  });
  host.replaceChildren(el('p', { class: 'muted small' }, 'پیروزی‌های قدیمی که از اکسل آمده‌اند تاریخ ندارند و «ثبت نشده» نشان داده می‌شوند.'), t.root);
}
