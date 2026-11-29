import { el, toast, friendlyError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { formatDate, todayTehran } from './jalali.js';
import { phoneCell } from './phone.js';

// Column definitions for the tasks table (used on the tasks page, dashboard and account page).
export function taskColumns({ statuses = [], omit = [], onChanged, onEdit } = {}) {
  const cols = [
    { key: 'account', title: 'اکانت', width: 190, value: (r) => r.account_name, render: (r) => el('a', { href: '#/account/' + r.account_id }, r.account_name) },
    { key: 'person', title: 'شخص', width: 150, value: (r) => r.person_name },
    { key: 'mobile', title: 'موبایل شخص', width: 150, value: (r) => r.person_mobile, render: (r) => phoneCell(r.person_mobile) },
    { key: 'district', title: 'منطقه', width: 110, value: (r) => r.account_district },
    { key: 'description', title: 'شرح', width: 260, cls: 'note', value: (r) => r.description },
    { key: 'date', title: 'تاریخ', width: 110, cls: 'nowrap', value: (r) => r.due_date, text: (r) => formatDate(r.due_date) },
    { key: 'time', title: 'ساعت', width: 80, cls: 'nowrap', value: (r) => String(r.due_time).slice(0, 5) },
    { key: 'type', title: 'نوع', width: 100, value: (r) => r.type_name },
    { key: 'user', title: 'کاربر', width: 120, value: (r) => r.user_name },
    { key: 'status', title: 'وضعیت', width: 150, value: (r) => r.status_name, render: (r) => statusCell(r) },
    { key: 'edit', title: '', width: 70, noSort: true, noFilter: true, noExport: true, value: () => '', render: (r) => { const b = el('button', { type: 'button', class: 'icon-btn', title: 'ویرایش', 'aria-label': 'ویرایش کار' }, icon('edit', 16)); b.addEventListener('click', () => onEdit && onEdit(r)); return b; } },
  ].filter((c) => !omit.includes(c.key));

  function statusCell(r) {
    if (!statuses.length) return r.status_name || '—';
    const sel = el('select', { class: 'status-select st-' + (r.status_kind || 'none'), 'aria-label': 'وضعیت کار' },
      el('option', { value: '', selected: !r.status_id }, '—'),
      ...statuses.map((s) => el('option', { value: s.id, selected: s.id === r.status_id }, s.name)));
    sel.addEventListener('change', async () => {
      sel.disabled = true;
      try { await api.updateTask(r.id, { status_id: sel.value ? Number(sel.value) : null }); toast('وضعیت ذخیره شد.', 'ok'); if (onChanged) onChanged(); }
      catch (e) { toast(friendlyError(e), 'error'); sel.value = r.status_id ?? ''; } finally { sel.disabled = false; }
    });
    return sel;
  }
  return cols;
}

// done / cancelled = faded, to-do in the past = red, to-do today = yellow
export function taskRowClass() {
  const today = todayTehran();
  return (r) => {
    if (r.status_kind === 'done' || r.status_kind === 'cancelled') return 'row-muted';
    if (r.status_kind === 'todo') return r.due_date < today ? 'row-overdue' : r.due_date === today ? 'row-today' : '';
    return '';
  };
}
