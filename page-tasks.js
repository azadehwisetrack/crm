import { el, toastError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { loadLists } from './lists.js';
import { dataTable } from './datatable.js';
import { taskColumns, taskRowClass } from './tasks-ui.js';
import { openTaskDialog } from './dlg-task.js';
import { openImportDialog } from './import-dialog.js';

export async function renderTasks(view) {
  const add = el('button', { type: 'button', class: 'btn primary' }, icon('plus', 17), el('span', { class: 'btn-label' }, 'کار جدید'));
  const lists = await loadLists().catch((e) => { toastError(e); return { statuses: [] }; });
  const edit = (r) => openTaskDialog({ task: r, onSaved: load });
  const t = dataTable({
    id: 'tasks', title: 'کارها', defaultSort: { key: 'date', dir: 'desc' }, emptyText: 'هنوز کاری ثبت نشده است.', actions: [add],
    onImport: () => openImportDialog('tasks', { onDone: load }), rowClass: taskRowClass(),
    columns: taskColumns({ statuses: lists.statuses, onChanged: load, onEdit: edit }),
  });
  view.append(el('div', { class: 'page-head' }, el('h1', {}, 'کارها'),
    el('div', { class: 'legend' }, el('span', { class: 'lg lg-over' }, 'گذشته (برای انجام)'), el('span', { class: 'lg lg-today' }, 'امروز'), el('span', { class: 'lg lg-done' }, 'انجام‌شده / کنسل'))),
    el('div', { class: 'card flush' }, t.root));
  add.addEventListener('click', () => openTaskDialog({ onSaved: load }));
  async function load() { try { t.setRows(await api.allTasks()); } catch (e) { toastError(e); } }
  await load();
}
