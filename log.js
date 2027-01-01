// Activity log, Trello-like: who did what and when, unread dot, "only unread", "mark all as read".
import { el, toastError, openDialog } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { openTaskDialog } from './dlg-task.js';

const TABLES = { accounts: 'اکانت', contacts: 'شخص', account_contacts: 'ارتباط شخص', opportunities: 'وضعیت فروش', tasks: 'کار', account_tags: 'تگ اکانت', account_access: 'دسترسی اکانت', activities: 'اقدام', support_results: 'نتیجهٔ پشتیبانی', tags: 'تگ', products: 'محصول', settings: 'تنظیم', lookups: 'مقدار فهرست', task_users: 'کاربر کار', task_types: 'نوع کار', task_statuses: 'وضعیت کار', activity_fields: 'حوزه فعالیت', profiles: 'حساب کاربری' };
const VERBS = { insert: 'ایجاد کرد', update: 'ویرایش کرد', delete: 'حذف کرد' };
const FIELDS = { name: 'عنوان', description: 'شرح', status_id: 'وضعیت', type_id: 'نوع', user_id: 'کاربر', due_date: 'تاریخ', due_time: 'ساعت', reminder: 'یادآوری', person_id: 'شخص', account_id: 'اکانت', contact_id: 'شخص', first_name: 'نام', last_name: 'نام خانوادگی', mobile: 'موبایل', extra_mobiles: 'موبایل‌های دیگر', job_title: 'عنوان شغلی', notes: 'توضیحات', note: 'یادداشت', city: 'شهر', district: 'منطقه', address: 'آدرس', landline: 'تلفن', latitude: 'عرض جغرافیایی', longitude: 'طول جغرافیایی', image_url: 'لینک تصویر', field_id: 'حوزه فعالیت', importance: 'امتیاز', stage: 'مرحله', status: 'وضعیت', product_id: 'محصول', tag_id: 'تگ', is_primary: 'اصلی', role: 'نقش' };
const dt = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const val = (v) => (v === null || v === '' ? '—' : v === 'true' ? 'بله' : v === 'false' ? 'خیر' : v);

// One short sentence for the list.
function summary(e) {
  const c = e.changes || {}, keys = Object.keys(c);
  const what = `${TABLES[e.tbl] || e.tbl} «${e.label || '—'}»`;
  const at = e.account_name && e.tbl !== 'accounts' ? ` در اکانت «${e.account_name}»` : '';
  if (e.action === 'update' && keys.length === 1) return `${FIELDS[keys[0]] || keys[0]} ${what}${at} را از «${val(c[keys[0]][0])}» به «${val(c[keys[0]][1])}» تغییر داد`.replace(/«([^»]{40})[^»]+»/g, '«$1…»');
  return `${what}${at} را ${VERBS[e.action]}`;
}

const listeners = new Set();
const changed = () => listeners.forEach((f) => f());

async function openSubject(e) {
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  if (e.tbl === 'tasks') {
    const task = await api.task(e.row_id);
    if (task) { openTaskDialog({ task, onSaved: () => window.dispatchEvent(new HashChangeEvent('hashchange')) }); return; }
  }
  location.hash = '#/account/' + e.account_id;
}

function entry(e, redraw) {
  const detail = el('div', { class: 'log-detail', hidden: true },
    Object.entries(e.changes || {}).map(([k, [a, b]]) => el('div', {}, el('b', {}, (FIELDS[k] || k) + ': '), e.action === 'update' ? `${val(a)} ← ${val(b)}` : val(e.action === 'delete' ? a : b))));
  if (e.account_id && !(e.tbl === 'accounts' && e.action === 'delete')) {
    const go = el('button', { type: 'button', class: 'btn' }, 'باز کردن');
    go.addEventListener('click', () => openSubject(e).catch(toastError));
    detail.append(go);
  }
  const main = el('button', { type: 'button', class: 'log-main', 'aria-expanded': 'false' },
    el('span', {}, el('b', {}, e.actor_name), ' ', summary(e)), el('small', { class: 'muted' }, dt.format(new Date(e.at))));
  const dot = el('button', { type: 'button', class: 'log-dot' });
  const paint = () => { row.classList.toggle('unread', e.unread); dot.title = e.unread ? 'خوانده شد' : 'علامت نخوانده'; dot.setAttribute('aria-label', dot.title); };
  const mark = async (read) => { try { await api.auditMark(e.id, read); e.unread = !read; paint(); changed(); } catch (x) { toastError(x); } };
  main.addEventListener('click', () => { detail.hidden = !detail.hidden; main.setAttribute('aria-expanded', String(!detail.hidden)); if (e.unread) mark(true); });
  dot.addEventListener('click', () => mark(e.unread));
  const row = el('li', { class: 'log-item' }, el('span', { class: 'log-av', 'aria-hidden': 'true' }, (e.actor_name || '?').trim().slice(0, 2)), el('div', { class: 'log-body' }, main, detail), dot);
  paint();
  return row;
}

export function logFeed() {
  const list = el('ul', { class: 'log-list' });
  const only = el('input', { type: 'checkbox', checked: true });
  const all = el('button', { type: 'button', class: 'btn ghost' }, icon('check', 16), 'همه خوانده شد');
  const more = el('button', { type: 'button', class: 'btn ghost', hidden: true }, 'موارد بیشتر');
  let last = null, seq = 0;
  async function load(reset) {
    const mine = ++seq;
    try {
      const rows = await api.auditList(reset ? null : last, only.checked);
      if (mine !== seq) return;
      if (reset) list.replaceChildren();
      list.append(...rows.map((e) => entry(e)));
      if (rows.length) last = rows[rows.length - 1].id;
      more.hidden = rows.length < 20;
      if (!list.children.length) list.append(el('li', { class: 'muted log-empty' }, 'موردی برای نمایش نیست.'));
    } catch (x) { toastError(x); }
  }
  only.addEventListener('change', () => load(true));
  more.addEventListener('click', () => load(false));
  all.addEventListener('click', async () => { try { await api.auditMark(null, true); changed(); await load(true); } catch (x) { toastError(x); } });
  load(true);
  return el('div', { class: 'log-feed' }, el('div', { class: 'log-bar' }, el('label', {}, only, ' فقط نخوانده‌ها'), all), list, more);
}

export const logCard = () => el('div', { class: 'card flush' }, el('h2', { class: 'card-title' }, 'گزارش لاگ'), logFeed());

// Bell buttons with a red unread counter (side menu, and the top bar on phones).
let timer = null;
export function logBell(cls) {
  const badge = el('b', { class: 'log-badge', hidden: true });
  const b = el('button', { type: 'button', class: cls, title: 'گزارش لاگ', 'aria-label': 'گزارش لاگ' }, icon('bell', 19), el('span', {}, 'گزارش لاگ'), badge);
  const refresh = async () => {
    if (!b.isConnected) { listeners.delete(refresh); return; }
    try { const n = await api.auditUnread(); badge.textContent = n > 99 ? '99+' : String(n); badge.hidden = !n; } catch { /* next poll retries */ }
  };
  listeners.add(refresh);
  setTimeout(refresh, 0);
  if (!timer) timer = setInterval(() => { if (!document.hidden) changed(); }, 60000);
  b.addEventListener('click', () => openDialog('گزارش لاگ', logFeed()));
  return b;
}
