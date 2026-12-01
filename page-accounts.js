import { el, toastError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { dataTable } from './datatable.js';
import { phoneCell } from './phone.js';
import { openAccountDialog } from './dlg-account.js';
import { openImportDialog } from './import-dialog.js';

export async function renderAccounts(view) {
  const add = el('button', { type: 'button', class: 'btn primary' }, icon('plus', 17), el('span', { class: 'btn-label' }, 'اکانت جدید'));
  const prodImp = el('button', { type: 'button', class: 'btn ghost', title: 'ورود وضعیت محصولات از اکسل' }, icon('upload', 17), el('span', { class: 'btn-label' }, 'وضعیت محصولات (اکسل)'));
  const t = dataTable({
    id: 'accounts', title: 'اکانت‌ها', defaultSort: { key: 'name', dir: 'asc' }, emptyText: 'هنوز اکانتی تعریف نشده است.', actions: [add, prodImp],
    onImport: () => openImportDialog('accounts', { onDone: load }), onRowClick: (a) => { location.hash = '#/account/' + a.id; },
    columns: [
      { key: 'name', title: 'عنوان', width: 240, value: (a) => a.name, render: (a) => el('a', { href: '#/account/' + a.id }, a.name) },
      { key: 'phone', title: 'تلفن', width: 140, value: (a) => a.landline, render: (a) => (a.landline ? phoneCell(a.landline) : '—') },
      { key: 'city', title: 'شهر', width: 120, value: (a) => a.city },
      { key: 'district', title: 'منطقه', width: 120, value: (a) => a.district },
      { key: 'address', title: 'آدرس', width: 280, value: (a) => a.address },
      { key: 'field', title: 'حوزه فعالیت', width: 150, value: (a) => a.activity_fields?.name },
    ],
  });
  view.append(el('div', { class: 'page-head' }, el('h1', {}, 'اکانت‌ها')), el('div', { class: 'card flush' }, t.root));
  add.addEventListener('click', () => openAccountDialog({ onSaved: (a) => { location.hash = '#/account/' + a.id; } }));
  prodImp.addEventListener('click', () => openImportDialog('productstatus', { onDone: () => {} }));
  async function load() {
    try { t.setRows((await api.accounts()).filter((a) => a.status === 'active')); } catch (e) { toastError(e); }
  }
  await load();
}
