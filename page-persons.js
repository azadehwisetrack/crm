import { el, toastError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { dataTable } from './datatable.js';
import { phonesCell, allMobiles } from './phone.js';
import { personEdit, textBulk } from './edits.js';
import { openPersonDialog } from './dlg-person.js';
import { openImportDialog } from './import-dialog.js';
import { deletePerson } from './delete-dialogs.js';
import { lastTaskColumns, withLastTask } from './last-task-cols.js';
import { state } from './auth.js';

export async function renderPersons(view) {
  const add = el('button', { type: 'button', class: 'btn primary' }, icon('plus', 17), el('span', { class: 'btn-label' }, 'شخص جدید'));
  const accountsOf = (p) => (p.account_contacts || []).filter((l) => l.status === 'active' && l.accounts).map((l) => l.accounts);
  const t = dataTable({ onRefresh: () => load(), 
    id: 'persons', title: 'اشخاص', defaultSort: { key: 'last', dir: 'asc' }, emptyText: 'هنوز شخصی تعریف نشده است.', actions: [add],
    onImport: () => openImportDialog('persons', { onDone: load }),
    onBulk: (rows, patch) => api.bulkUpdatePersons(rows.map((r) => r.id), patch),
    columns: [
      { key: 'first', title: 'نام', width: 130, value: (p) => p.first_name, edit: personEdit('first_name') },
      { key: 'open', title: 'صفحه', width: 70, noSort: true, noFilter: true, noExport: true, value: () => '', render: (p) => el('a', { href: '#/person/' + p.id }, 'باز کردن') },
      { key: 'last', title: 'نام خانوادگی', width: 160, value: (p) => p.last_name, edit: personEdit('last_name', { required: true }) },
      { key: 'mobile', title: 'شماره موبایل', width: 150, value: (p) => allMobiles(p).join('، '), render: (p) => phonesCell(p), edit: personEdit('mobile') },
      { key: 'job', title: 'عنوان شغلی', width: 150, value: (p) => p.job_title, edit: personEdit('job_title'), bulk: textBulk('job_title') },
      { key: 'notes', title: 'توضیحات', width: 260, cls: 'note', value: (p) => p.notes, edit: personEdit('notes', { type: 'textarea' }) },
      { key: 'accounts', title: 'اکانت', width: 240, value: (p) => accountsOf(p).map((a) => a.name).join('، '),
        render: (p) => { const a = accountsOf(p); return a.length ? a.map((x, i) => [i ? '، ' : '', el('a', { href: '#/account/' + x.id }, x.name)]) : '—'; } },
      ...lastTaskColumns(),
      { key: 'edit', title: '', width: 90, noSort: true, noFilter: true, noExport: true, value: () => '',
        render: (p) => {
          const b = el('button', { type: 'button', class: 'icon-btn', title: 'ویرایش', 'aria-label': 'ویرایش شخص' }, icon('edit', 16)); b.addEventListener('click', () => openPersonDialog({ person: p, onSaved: load }));
          if (!state.profile?.is_admin) return b;
          const d = el('button', { type: 'button', class: 'icon-btn danger', title: 'حذف شخص', 'aria-label': 'حذف شخص' }, icon('trash', 16)); d.addEventListener('click', () => deletePerson(p, load));
          return el('span', { class: 'row-actions' }, b, d);
        } },
    ],
  });
  view.append(el('div', { class: 'page-head' }, el('h1', {}, 'اشخاص')), el('div', { class: 'card flush' }, t.root));
  add.addEventListener('click', () => openPersonDialog({ onSaved: load }));
  async function load() {
    try {
      const [people, lasts] = await Promise.all([api.persons(), api.personLastTasks()]);
      const lastOf = new Map(lasts.map((x) => [x.person_id, x]));
      t.setRows(people.map((p) => withLastTask(p, lastOf.get(p.id))));
    } catch (e) { toastError(e); }
  }
  await load();
}
