import { el, toast, friendlyError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { formatDate, todayTehran, tehranToIso } from './jalali.js';
import { phoneCell } from './phone.js';
import { faText } from './normalize.js';
import { openTaskDialog } from './dlg-task.js';
import { deleteTask } from './delete-dialogs.js';
import { ensureNotificationPermission } from './reminders.js';

// Today's Tehran date, cached for a minute (it is asked for once per row).
let _day = null, _at = 0;
export function today() { const n = Date.now(); if (!_day || n - _at > 60000) { _day = todayTehran(); _at = n; } return _day; }

// Alarm rules: an alarm cannot be set for a time that has already passed, nor for a done / cancelled task.
export const isPastTask = (r) => new Date(tehranToIso(r.due_date, String(r.due_time).slice(0, 5))).getTime() <= Date.now();
export const isClosedKind = (k) => k === 'done' || k === 'cancelled';
export const PAST_ALARM_MSG = 'امکان تنظیم آلارم برای زمان گذشته وجود ندارد.';
export const CLOSED_ALARM_MSG = 'برای کار انجام‌شده یا کنسل‌شده آلارم تنظیم نمی‌شود.';

const personName = (p) => [p.first_name, p.last_name].filter(Boolean).join(' ') || null;
const personLabel = (p) => [personName(p), p.mobile].filter(Boolean).join(' · ');

// Column definitions for the tasks table (tasks page, dashboard and account page). Cells are editable in place.
// lists: { statuses, types, users }.  onSaved: reload after a dialog saved.  onChanged: extra callback after a status change.
export function taskColumns({ statuses = [], lists = {}, omit = [], onChanged, onSaved, onEdit, onCopy } = {}) {
  const sts = statuses.length ? statuses : (lists.statuses || []);
  const types = lists.types || [], users = lists.users || [], products = lists.products || [];
  const upd = (r, patch) => api.updateTask(r.id, patch);
  const listEdit = (items, idKey, nameKey, kindKey) => ({
    type: 'select',
    options: () => [{ value: '', label: '—' }, ...items.map((x) => ({ value: x.id, label: x.name }))],
    getValue: (r) => r[idKey] ?? '',
    save: async (r, v) => {
      const id = v ? Number(v) : null;
      await upd(r, { [idKey]: id });
      const it = items.find((x) => x.id === id);
      return { [idKey]: id, [nameKey]: it?.name ?? null, ...(kindKey ? { [kindKey]: it?.kind ?? null } : {}) };
    },
  });
  const listBulk = (items, idKey, nameKey, kindKey) => ({
    type: 'select',
    options: () => [{ value: '', label: '— خالی (پاک کردن) —' }, ...items.map((x) => ({ value: x.id, label: x.name }))],
    apply: (v) => {
      const id = v ? Number(v) : null, it = items.find((x) => x.id === id);
      return { db: { [idKey]: id }, local: (r) => ({ [idKey]: id, [nameKey]: it?.name ?? null, ...(kindKey ? { [kindKey]: it?.kind ?? null } : {}), ...(idKey === 'status_id' && isClosedKind(it?.kind) ? { reminder: false } : {}) }) };
    },
  });
  const edit = onEdit || ((r) => openTaskDialog({ task: r, onSaved }));
  const copy = onCopy || ((r) => openTaskDialog({ copyFrom: r, onSaved }));

  const cols = [
    { key: 'account', title: 'اکانت', width: 190, value: (r) => r.account_name, render: (r) => el('a', { href: '#/account/' + r.account_id }, r.account_name) },
    { key: 'person', title: 'شخص', width: 150, value: (r) => r.person_name,
      edit: {
        type: 'select',
        options: async (r) => { const ps = await api.accountPersons(r.account_id); return [{ value: '', label: '— بدون شخص —' }, ...ps.map((p) => ({ value: p.id, label: personLabel(p) }))]; },
        getValue: (r) => r.person_id ?? '',
        save: async (r, v) => {
          await upd(r, { person_id: v || null });
          if (!v) return { person_id: null, person_name: null, person_mobile: null };
          const p = (await api.accountPersons(r.account_id)).find((x) => x.id === v);
          return { person_id: v, person_name: p ? personName(p) : null, person_mobile: p?.mobile ?? null };
        },
      } },
    { key: 'mobile', title: 'موبایل شخص', width: 150, value: (r) => r.person_mobile, render: (r) => phoneCell(r.person_mobile) },
    { key: 'district', title: 'منطقه', width: 110, value: (r) => r.account_district },
    { key: 'description', title: 'شرح', width: 260, cls: 'note', value: (r) => r.description,
      bulk: { type: 'textarea', hint: 'اگر خالی بگذارید، شرح ردیف‌های انتخاب‌شده پاک می‌شود.', apply: (v) => { const d = faText(v) || null; return { db: { description: d }, local: { description: d } }; } },
      edit: { type: 'textarea', getValue: (r) => r.description || '', save: async (r, v) => { const d = faText(v) || null; await upd(r, { description: d }); return { description: d }; } } },
    { key: 'date', title: 'تاریخ', width: 110, cls: 'nowrap', filterSort: 'desc', value: (r) => r.due_date, text: (r) => formatDate(r.due_date),
      bulk: { type: 'date', apply: (iso) => ({ db: { due_date: iso }, local: { due_date: iso } }) },
      edit: { type: 'date', required: true, getValue: (r) => r.due_date, save: async (r, iso) => { await upd(r, { due_date: iso }); return { due_date: iso }; } } },
    { key: 'time', title: 'ساعت', width: 80, cls: 'nowrap', value: (r) => String(r.due_time).slice(0, 5),
      bulk: { type: 'time', apply: (tm) => ({ db: { due_time: tm }, local: { due_time: tm } }) },
      edit: { type: 'time', getValue: (r) => String(r.due_time).slice(0, 5), save: async (r, tm) => { await upd(r, { due_time: tm }); return { due_time: tm }; } } },
    { key: 'product', title: 'محصول', width: 120, value: (r) => r.product_name, edit: listEdit(products, 'product_id', 'product_name'), bulk: listBulk(products, 'product_id', 'product_name') },
    { key: 'type', title: 'نوع', width: 100, value: (r) => r.type_name, edit: listEdit(types, 'type_id', 'type_name', 'type_kind'), bulk: listBulk(types, 'type_id', 'type_name', 'type_kind') },
    { key: 'user', title: 'کاربر', width: 120, value: (r) => r.user_name, edit: listEdit(users, 'user_id', 'user_name'), bulk: listBulk(users, 'user_id', 'user_name') },
    { key: 'status', title: 'وضعیت', width: 150, value: (r) => r.status_name, render: (r, ctx) => statusCell(r, ctx), bulk: listBulk(sts, 'status_id', 'status_name', 'status_kind') },
    { key: 'bell', title: 'یادآوری', width: 90, noExport: false, value: (r) => (r.reminder ? 'روشن' : 'خاموش'), render: (r, ctx) => bellCell(r, ctx),
      bulk: {
        type: 'select', options: [{ value: '1', label: 'روشن' }, { value: '0', label: 'خاموش' }],
        // switching ON only works for tasks that are still in the future and not done / cancelled (the database applies the same rule)
        apply: (v) => ({ db: { reminder: v === '1' }, local: (r) => (v !== '1' ? { reminder: false } : (isPastTask(r) || isClosedKind(r.status_kind) ? {} : { reminder: true })) }),
        note: (rows, v) => { const n = v === '1' ? rows.filter((r) => !r.reminder && (isPastTask(r) || isClosedKind(r.status_kind))).length : 0; return n ? `${n} ردیف آلارم نگرفت، چون زمانشان گذشته یا انجام‌شده/کنسل‌شده‌اند.` : ''; },
      } },
    { key: 'edit', title: '', width: 120, noSort: true, noFilter: true, noExport: true, value: () => '',
      render: (r) => {
        const b = (name, label, fn) => { const x = el('button', { type: 'button', class: 'icon-btn', title: label, 'aria-label': label }, icon(name, 16)); x.addEventListener('click', () => fn(r)); return x; };
        return el('span', { class: 'row-actions' }, b('edit', 'ویرایش کار', edit), b('copy', 'ایجاد کار جدید از روی این کار', copy),
          b('trash', 'حذف کار', (row) => deleteTask(row, onSaved)));
      } },
  ].filter((c) => !omit.includes(c.key));

  // Alarm bell: when on, the responsible user is reminded at the task's date and time (see reminders.js).
  function bellCell(r, ctx) {
    const on = !!r.reminder;
    const b = el('button', { type: 'button', class: 'bell-btn' + (on ? ' on' : ''), 'aria-pressed': String(on), title: on ? 'یادآوری روشن است' : 'یادآوری خاموش است', 'aria-label': 'یادآوری' }, icon('bell', 17));
    b.addEventListener('click', async () => {
      if (!on) {
        if (isClosedKind(r.status_kind)) { toast(CLOSED_ALARM_MSG, 'error', 5000); return; }
        if (isPastTask(r)) { toast(PAST_ALARM_MSG, 'error', 5000); return; }
      }
      b.disabled = true;
      try {
        await upd(r, { reminder: !on });
        if (!on) await ensureNotificationPermission();
        ctx.update({ reminder: !on });
        toast(!on ? 'یادآوری روشن شد.' : 'یادآوری خاموش شد.', 'ok', 1800);
      } catch (e) { toast(friendlyError(e), 'error'); b.disabled = false; }
    });
    return b;
  }

  function statusCell(r, ctx) {
    if (!sts.length) return r.status_name || '—';
    // Every <option> has its own colour class, so the opened list shows the same colours as the selected state.
    const sel = el('select', { class: 'status-select st-' + (r.status_kind || 'none'), 'aria-label': 'وضعیت کار' },
      el('option', { value: '', class: 'st-none', selected: !r.status_id }, '—'),
      ...sts.map((s) => el('option', { value: s.id, class: 'st-' + (s.kind || 'none'), selected: s.id === r.status_id }, s.name)));
    sel.addEventListener('change', async () => {
      sel.disabled = true;
      const id = sel.value ? Number(sel.value) : null;
      try {
        await upd(r, { status_id: id });
        const s = sts.find((x) => x.id === id);
        toast('وضعیت ذخیره شد.', 'ok', 1500);
        ctx.update({ status_id: id, status_name: s?.name ?? null, status_kind: s?.kind ?? null, ...(isClosedKind(s?.kind) ? { reminder: false } : {}) });
        if (onChanged) onChanged();
      } catch (e) { toast(friendlyError(e), 'error'); sel.value = r.status_id ?? ''; sel.disabled = false; }
    });
    return sel;
  }
  return cols;
}

// done / cancelled = faded, to-do in the past = red, to-do today = yellow
export function taskRowClass() {
  return (r) => {
    if (r.status_kind === 'done' || r.status_kind === 'cancelled') return 'row-muted';
    if (r.status_kind === 'todo') { const d = today(); return r.due_date < d ? 'row-overdue' : r.due_date === d ? 'row-today' : ''; }
    return '';
  };
}

// The three clickable labels above the tasks table.
export const taskChips = () => [
  { key: 'past', label: 'گذشته (برای انجام)', cls: 'lg-over', test: (r) => r.status_kind === 'todo' && r.due_date < today() },
  { key: 'today', label: 'امروز', cls: 'lg-today', test: (r) => r.due_date === today() && r.status_kind === 'todo' },    // today's tasks that are still TO DO
  { key: 'cancelled', label: 'کنسل شده', cls: 'lg-done', test: (r) => r.status_kind === 'cancelled' },
];
