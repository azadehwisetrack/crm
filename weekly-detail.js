import { el, openDialog, toastError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { dataTable } from './datatable.js';
import { formatDate } from './jalali.js';
import { openTaskDialog } from './dlg-task.js';

// Dialog that lists the rows behind one number of the weekly report.
//   kind: 'won' (optionally product) | 'meetings' (status: done | cancelled | todo) | 'new_touched'
export async function openWeeklyDetail({ day, kind, product = null, status = null, title }) {
  const host = el('div', { class: 'wk-detail' }, el('p', { class: 'muted' }, 'در حال بارگذاری…'));
  const { dlg, close } = openDialog(title, host);
  dlg.classList.add('wide');
  const onHash = () => close();
  window.addEventListener('hashchange', onHash, { once: true });          // opening an account link closes the dialog
  dlg.addEventListener('close', () => window.removeEventListener('hashchange', onHash));
  let rows;
  try { rows = await api.weeklyDetail(day, kind, product, status); } catch (e) { toastError(e); host.replaceChildren(el('p', { class: 'error' }, 'بارگذاری ناموفق بود.')); return; }
  const account = { key: 'account', title: 'اکانت', width: 220, value: (r) => r.account_name, render: (r) => el('a', { href: '#/account/' + r.account_id }, r.account_name) };
  const cols = kind === 'won'
    ? [account, { key: 'product', title: 'محصول', width: 130, value: (r) => r.product }, { key: 'date', title: 'تاریخ پیروزی', width: 130, value: (r) => r.date, text: (r) => formatDate(r.date), filterSort: 'desc' }]
    : [account,
      { key: 'person', title: 'شخص', width: 150, value: (r) => r.person_name },
      { key: 'date', title: 'تاریخ', width: 110, value: (r) => r.date, text: (r) => formatDate(r.date), filterSort: 'desc' },
      { key: 'time', title: 'ساعت', width: 80, value: (r) => String(r.time).slice(0, 5) },
      { key: 'description', title: 'شرح', width: 300, cls: 'note', value: (r) => r.description },
      { key: 'user', title: 'کاربر', width: 110, value: (r) => r.user_name },
      { key: 'status', title: 'وضعیت', width: 120, value: (r) => r.status_name },
      { key: 'open', title: '', width: 60, noSort: true, noFilter: true, noExport: true, value: () => '',
        render: (r) => {
          const b = el('button', { type: 'button', class: 'icon-btn', title: 'باز کردن کار', 'aria-label': 'باز کردن کار' }, icon('edit', 16));
          b.addEventListener('click', async () => { try { const t = await api.task(r.task_id); if (t) openTaskDialog({ task: t, onSaved: () => window.dispatchEvent(new HashChangeEvent('hashchange')) }); } catch (e) { toastError(e); } });
          return b;
        } }];
  const t = dataTable({ onRefresh: async () => { t.setRows(await api.weeklyDetail(day, kind, product, status)); },  id: 'wk-detail-' + kind, title, columns: cols, rows, emptyText: 'موردی نیست.', exportName: 'weekly-' + kind });
  host.replaceChildren(el('p', { class: 'muted' }, `${rows.length} مورد`), t.root);
}
