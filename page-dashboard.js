import { el, toastError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { loadLists } from './lists.js';
import { dataTable } from './datatable.js';
import { taskColumns, taskRowClass } from './tasks-ui.js';
import { todayTehran, formatDate, weekdayName } from './jalali.js';

const stat = (iconName, cls, value, text) => el('div', { class: 'stat ' + cls }, el('div', { class: 'stat-icon' }, icon(iconName, 22)), el('div', {}, el('div', { class: 'stat-value' }, String(value ?? 0)), el('div', { class: 'muted' }, text)));

export async function renderDashboard(view) {
  const stats = el('div', { class: 'stats' });
  const lists = await loadLists().catch((e) => { toastError(e); return { statuses: [], types: [], users: [] }; });
  const t = dataTable({
    id: 'tasks-today', title: 'کارهای امروز', defaultSort: { key: 'time', dir: 'asc' }, emptyText: 'برای امروز کاری ثبت نشده است.', rowClass: taskRowClass(),
    columns: taskColumns({ statuses: lists.statuses, lists, omit: ['date'], onChanged: loadStats, onSaved: load }),
  });
  const today = todayTehran();
  view.append(el('div', { class: 'page-head' }, el('h1', {}, 'داشبورد'), el('span', { class: 'muted' }, `${weekdayName(today)} ${formatDate(today)}`)), stats,
    el('div', { class: 'card flush' }, el('h2', { class: 'card-title' }, 'کارهای امروز'), t.root));
  function drawStats(d) {
    const x = d || {};
    stats.replaceChildren(stat('tasks', 's-blue', x.todo_count, 'کارهای برای انجام'), stat('check', 's-green', x.won_count, 'پیروزی‌ها'), stat('calendar', 's-amber', x.meetings_week, 'جلسات هفتهٔ جاری'));
  }
  async function loadStats() { try { drawStats(await api.dashboard()); } catch (e) { toastError(e); } }
  async function load() {
    try {
      const [d, tasks] = await Promise.all([api.dashboard(), api.tasksOnDate(todayTehran())]);
      drawStats(d);
      t.setRows(tasks);
    } catch (e) { toastError(e); }
  }
  await load();
}
