import { el, toastError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { loadLists } from './lists.js';
import { dataTable } from './datatable.js';
import { taskColumns, taskRowClass, taskChips } from './tasks-ui.js';
import { openTaskDialog } from './dlg-task.js';
import { openImportDialog } from './import-dialog.js';

export async function renderTasks(view) {
  const add = el('button', { type: 'button', class: 'btn primary' }, icon('plus', 17), el('span', { class: 'btn-label' }, 'کار جدید'));
  const lists = await loadLists().catch((e) => { toastError(e); return { statuses: [], types: [], users: [] }; });
  const t = dataTable({ onRefresh: () => load(), 
    id: 'tasks', title: 'کارها', defaultSort: { key: 'date', dir: 'desc' }, emptyText: 'هنوز کاری ثبت نشده است.', actions: [add],
    onImport: () => openImportDialog('tasks', { onDone: load }), rowClass: taskRowClass(), chips: taskChips(),
    columns: taskColumns({ statuses: lists.statuses, lists, onSaved: load }),
    onBulk: (rows, patch) => api.bulkUpdateTasks(rows.map((r) => r.id), patch),
  });
  view.append(el('div', { class: 'page-head' }, el('h1', {}, 'کارها')), el('div', { class: 'card flush' }, t.root));
  add.addEventListener('click', () => openTaskDialog({ onSaved: load }));
  async function load() { try { t.setRows(await api.allTasks()); } catch (e) { toastError(e); } }
  await load();
}
