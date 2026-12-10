import { formatDate } from './jalali.js';

// Six read-only columns about the LAST task of an account / person (latest date, then time; a task planned for the future counts too).
// Rows get the lt_* fields from withLastTask(); the columns can be filtered, sorted and exported to Excel like any other.
export const withLastTask = (row, lt) => ({
  ...row,
  lt_desc: lt?.description || null, lt_status: lt?.status_name || null, lt_user: lt?.user_name || null,
  lt_date: lt?.due_date || null, lt_time: lt ? String(lt.due_time).slice(0, 5) : null, lt_type: lt?.type_name || null,
});

export const lastTaskColumns = () => [
  { key: 'lt_desc', title: 'شرح آخرین کار', width: 260, cls: 'note', value: (r) => r.lt_desc },
  { key: 'lt_status', title: 'وضعیت آخرین کار', width: 130, value: (r) => r.lt_status },
  { key: 'lt_user', title: 'کاربر آخرین کار', width: 120, value: (r) => r.lt_user },
  { key: 'lt_date', title: 'تاریخ آخرین کار', width: 120, cls: 'nowrap', filterSort: 'desc', value: (r) => r.lt_date, text: (r) => (r.lt_date ? formatDate(r.lt_date) : '') },
  { key: 'lt_time', title: 'ساعت آخرین کار', width: 100, cls: 'nowrap', value: (r) => r.lt_time },
  { key: 'lt_type', title: 'نوع آخرین کار', width: 120, value: (r) => r.lt_type },
];
