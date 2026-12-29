import { logCard } from './log.js';
import { el, clear, toastError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { loadLists } from './lists.js';
import { dataTable } from './datatable.js';
import { taskColumns, taskRowClass, isPastTask, today as todayDay } from './tasks-ui.js';
import { todayTehran, formatDate, weekdayName, addDays } from './jalali.js';
import { openWeeklyDetail } from './weekly-detail.js';
import { openTodoList, openWonList } from './dashboard-lists.js';
import { attachDatePicker } from './calendar.js';
import { parseDateInput } from './jalali.js';

// The three cards are clickable: they open the list behind the number.
const stat = (iconName, cls, value, text, onClick) => cardClick(el('div', { class: 'stat ' + cls + (onClick ? ' clickable' : ''), role: onClick ? 'button' : null, tabindex: onClick ? '0' : null, title: onClick ? 'نمایش لیست' : null }, el('div', { class: 'stat-icon' }, icon(iconName, 22)), el('div', {}, el('div', { class: 'stat-value' }, String(value ?? 0)), el('div', { class: 'muted' }, text))), onClick);
function cardClick(node, onClick) { if (onClick) { node.addEventListener('click', onClick); node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }); } return node; }

// "عملکرد هفته": wins per product, meetings (done / cancelled) and brand-new touched accounts for one week (Saturday..Friday).
function weeklyReportCard() {
  let anchor = null;                          // null = this week, otherwise the ISO date of the shown week's Saturday
  const range = el('div', { class: 'wk-range-line' });
  // `shownFrom` (the Saturday of the shown week) is also what the detail lists are asked for
  const body = el('div', { class: 'wk-body' });
  const mk = (label, ic, fn) => { const b = el('button', { type: 'button', class: 'btn ghost', 'aria-label': label }, ic ? icon(ic, 16) : null, label); b.addEventListener('click', fn); return b; };
  let shownFrom = null, curFrom = null;                         // curFrom = Saturday of the CURRENT week (known after the first load)
  const prev = mk('هفتهٔ قبل', 'right', () => { anchor = addDays(shownFrom, -7); load(); });
  const next = mk('هفتهٔ بعد', 'left', () => { anchor = addDays(shownFrom, 7); load(); });
  const cur = mk('هفتهٔ جاری', null, () => { anchor = null; load(); });
  const weekSel = el('select', { class: 'wk-sel', 'aria-label': 'انتخاب هفته' });
  weekSel.addEventListener('change', () => { anchor = weekSel.value || null; load(); });
  const jump = el('input', { type: 'text', class: 'ltr wk-jump', readonly: true, placeholder: 'رفتن به تاریخ…', 'aria-label': 'رفتن به هفتهٔ یک تاریخ' });
  attachDatePicker(jump);
  jump.addEventListener('change', () => { const p = parseDateInput(jump.value); if (p.ok && p.iso) { anchor = p.iso; load(); } });
  // the last 26 weeks as a list: "1405/09/14 تا 1405/09/20"
  function fillWeeks() {
    if (!curFrom || weekSel.options.length) return;
    for (let i = 0; i < 26; i++) { const s = addDays(curFrom, -7 * i); weekSel.append(el('option', { value: i === 0 ? '' : s }, `${i === 0 ? 'هفتهٔ جاری: ' : ''}${formatDate(s)} تا ${formatDate(addDays(s, 6))}`)); }
  }
  const card = el('div', { class: 'card' }, el('div', { class: 'wk-head' }, el('h2', { class: 'card-title' }, 'عملکرد هفته'), el('div', { class: 'wk-nav' }, prev, next, cur, weekSel, jump)), range, body);

  // Every number is a button: clicking it lists the rows that make up that number.
  const num = (label, n, cls, detail) => {
    const b = el('button', { type: 'button', class: 'wk-num ' + (cls || ''), title: 'نمایش موارد این عدد', 'aria-label': `${label}: ${n ?? 0} (نمایش موارد)` }, el('div', { class: 'wk-n' }, String(n ?? 0)), el('div', { class: 'muted small' }, label));
    b.addEventListener('click', () => openWeeklyDetail({ day: shownFrom, ...detail }));
    return b;
  };
  function draw(r) {
    shownFrom = r.from;
    if (!anchor) curFrom = r.from;
    fillWeeks();
    weekSel.value = shownFrom === curFrom ? '' : shownFrom;
    if (weekSel.value !== (shownFrom === curFrom ? '' : shownFrom)) weekSel.append(el('option', { value: shownFrom, selected: true }, `${formatDate(r.from)} تا ${formatDate(r.to)}`));
    // start and end of the shown week, with weekday names
    range.textContent = `از ${weekdayName(r.from)} ${formatDate(r.from)} تا ${weekdayName(r.to)} ${formatDate(r.to)}`;
    const wonTotal = (r.won || []).reduce((s, x) => s + x.n, 0);
    const m = r.meetings || {};
    const names = r.new_accounts || [];
    const more = el('details', { class: 'wk-more' }, el('summary', {}, 'نمایش نام اکانت‌ها'),
      el('div', { class: 'wk-names' }, names.map((a) => el('a', { href: '#/account/' + a.id }, a.name))));
    clear(body);
    body.append(
      el('div', { class: 'wk-grid' },
        el('section', { class: 'wk-box' }, el('h3', {}, 'پیروزی‌های این هفته'),
          el('div', { class: 'wk-nums' }, ...(r.won || []).map((x) => num(x.product, x.n, '', { kind: 'won', product: x.product_id, title: `پیروزی‌های این هفته — ${x.product}` })), num('جمع', wonTotal, 'total', { kind: 'won', title: 'پیروزی‌های این هفته — همهٔ محصولات' }))),
        el('section', { class: 'wk-box' }, el('h3', {}, 'جلسات این هفته'),
          el('div', { class: 'wk-nums' }, num('انجام‌شده', m.done, 'ok', { kind: 'meetings', status: 'done', title: 'جلسات انجام‌شدهٔ این هفته' }), num('کنسل‌شده', m.cancelled, 'bad', { kind: 'meetings', status: 'cancelled', title: 'جلسات کنسل‌شدهٔ این هفته' }), num('هنوز انجام نشده', m.todo, '', { kind: 'meetings', status: 'todo', title: 'جلسات انجام‌نشدهٔ این هفته' }))),
        el('section', { class: 'wk-box' }, el('h3', {}, 'اکانت‌های جدید تاچ‌شده'),
          el('div', { class: 'wk-nums' }, num('اکانتی که قبلاً کاری نداشت', r.new_touched, '', { kind: 'new_touched', title: 'اکانت‌های جدید تاچ‌شدهٔ این هفته' })), names.length ? more : null)),
      el('p', { class: 'muted small' }, 'هفته از شنبه تا جمعه است. پیروزی بر اساس تاریخ تغییر وضعیت به «پیروزی» حساب می‌شود (پیروزی‌های قدیمی بدون تاریخ شمرده نمی‌شوند). جلسه یعنی کاری از نوع «جلسه» با تاریخ همین هفته. اکانت جدید تاچ‌شده یعنی اکانتی که در این هفته (تا امروز) برایش کار غیرکنسل ثبت شده و پیش از این هفته هیچ کاری نداشته است.'));
  }
  async function load() {
    body.replaceChildren(el('p', { class: 'muted' }, 'در حال بارگذاری…'));
    try { draw(await api.weeklyReport(anchor)); }
    catch (e) { toastError(e); body.replaceChildren(el('p', { class: 'error' }, 'بارگذاری گزارش ناموفق بود.')); }
  }
  load();
  return card;
}

export async function renderDashboard(view) {
  const stats = el('div', { class: 'stats' });
  const lists = await loadLists().catch((e) => { toastError(e); return { statuses: [], types: [], users: [] }; });
  // Today's list = today's tasks that are still TO DO. A task that is marked done (or changed in bulk) disappears from it.
  const t = dataTable({ onRefresh: () => load(), 
    id: 'tasks-today', title: 'کارهای امروز', defaultSort: { key: 'time', dir: 'asc' }, emptyText: 'برای امروز کاری برای انجام نیست.', rowClass: taskRowClass(),
    columns: taskColumns({ statuses: lists.statuses, lists, omit: ['date'], onChanged: load, onSaved: load }),
    onBulk: async (rows, patch) => { await api.bulkUpdateTasks(rows.map((r) => r.id), patch); load(); },
  });
  // Future tasks that have the alarm bell on (all users), with a "today" quick filter.
  const rem = dataTable({ onRefresh: () => load(), 
    id: 'reminders-upcoming', title: 'آلارم‌های آینده', defaultSort: { key: 'date', dir: 'asc' }, emptyText: 'آلارم آینده‌ای تنظیم نشده است.', rowClass: taskRowClass(),
    chips: [{ key: 'today', label: 'امروز', cls: 'lg-today', test: (r) => r.due_date === todayDay() }],
    columns: taskColumns({ statuses: lists.statuses, lists, omit: ['person', 'mobile', 'district', 'type'], onChanged: load, onSaved: load }),
    onBulk: async (rows, patch) => { await api.bulkUpdateTasks(rows.map((r) => r.id), patch); load(); },
  });
  const today = todayTehran();
  view.append(el('div', { class: 'page-head' }, el('h1', {}, 'داشبورد'), el('span', { class: 'muted' }, `${weekdayName(today)} ${formatDate(today)}`)), stats,
    weeklyReportCard(),
    logCard(),
    el('div', { class: 'card flush' }, el('h2', { class: 'card-title' }, 'آلارم‌های آینده'), rem.root),
    el('div', { class: 'card flush' }, el('h2', { class: 'card-title' }, 'کارهای امروز (برای انجام)'), t.root));
  function drawStats(d) {
    const x = d || {};
    stats.replaceChildren(
      stat('tasks', 's-blue', x.todo_count, 'کارهای برای انجام', () => openTodoList()),
      stat('check', 's-green', x.won_count, 'پیروزی‌ها', () => openWonList()),
      stat('calendar', 's-amber', x.meetings_week, 'جلسات هفتهٔ جاری', () => openWeeklyDetail({ day: null, kind: 'meetings', title: 'جلسات هفتهٔ جاری' })));
  }
  async function loadStats() { try { drawStats(await api.dashboard()); } catch (e) { toastError(e); } }
  async function load() {
    try {
      const day = todayTehran();
      const [d, tasks, alarms] = await Promise.all([api.dashboard(), api.tasksOnDate(day), api.upcomingReminders(day)]);
      drawStats(d);
      t.setRows(tasks.filter((x) => x.status_kind === 'todo'));
      rem.setRows(alarms.filter((x) => x.status_kind === 'todo' && !isPastTask(x)));
    } catch (e) { toastError(e); }
  }
  await load();
}
