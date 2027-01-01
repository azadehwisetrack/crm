import { el, toast, toastError } from './ui.js';
import { api } from './api.js';
import { todayTehran, addDays, tehranToIso, formatDate } from './jalali.js';
import { openTaskDialog } from './dlg-task.js';

// Task reminders (alarm bell). While the app is open (a browser tab is enough, it may be in the background) the
// logged-in user is reminded of the tasks that are assigned to the task user linked to their login and have the bell on:
//  - a browser notification (once the user allowed notifications) and
//  - a message inside the app that stays until it is closed.
// Reminders that were missed while the app was closed (up to 12 hours back) are shown as soon as the app is opened.
// Checked every 30 seconds. Each reminder is shown once per device (remembered by task + date/time).
const SEEN_KEY = 'crm_reminded_v1';
const MAX_AGE_MS = 12 * 3600 * 1000;
let timer = null, taskUserId = null, swReg = null;

const loadSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); } catch { return {}; } };
const saveSeen = (m) => { try { localStorage.setItem(SEEN_KEY, JSON.stringify(m)); } catch { /* storage unavailable */ } };

export const notificationsSupported = () => typeof Notification !== 'undefined';

// Ask for notification permission (must be called from a click). Returns true when allowed.
export async function ensureNotificationPermission() {
  if (!notificationsSupported()) { toast('این مرورگر از اعلان پشتیبانی نمی‌کند؛ یادآوری فقط داخل برنامه نمایش داده می‌شود.', 'info', 7000); return false; }
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') { toast('اعلان‌ها در مرورگر مسدود است؛ یادآوری فقط داخل برنامه نمایش داده می‌شود. برای فعال‌سازی، اجازهٔ اعلان این سایت را در تنظیمات مرورگر بدهید.', 'info', 9000); return false; }
  try { return (await Notification.requestPermission()) === 'granted'; } catch { return false; }
}

async function showSystemNotification(title, body, id, accountId) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const opts = { body, tag: 'task-' + id, lang: 'fa', dir: 'rtl', requireInteraction: true, data: { url: accountId ? '#/account/' + accountId : '#/tasks' } };
  try {
    if (swReg) { await swReg.showNotification(title, opts); return; }
    const n = new Notification(title, opts);
    n.onclick = () => { window.focus(); location.hash = opts.data.url; n.close(); };
  } catch (e) { console.error(e); }
}

function showInApp(t, hhmm) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const n = el('div', { class: 'toast reminder', role: 'alert' });
  const text = el('div', { class: 'reminder-text' }, el('b', {}, `⏰ یادآوری کار — ساعت ${hhmm}`), el('div', {}, [t.account_name, t.person_name].filter(Boolean).join(' — ')), t.description ? el('div', { class: 'small' }, String(t.description).replace(/\s+/g, ' ').slice(0, 140)) : null);
  const open = el('button', { type: 'button', class: 'btn' }, 'باز کردن');
  const x = el('button', { type: 'button', class: 'btn ghost' }, 'بستن');
  x.addEventListener('click', () => n.remove());
  open.addEventListener('click', async () => {
    n.remove();
    try { const row = await api.task(t.id); if (row) openTaskDialog({ task: row, onSaved: () => window.dispatchEvent(new HashChangeEvent('hashchange')) }); } catch (e) { toastError(e); }
  });
  const acc = el('button', { type: 'button', class: 'btn primary' }, 'صفحهٔ اکانت');
  acc.addEventListener('click', () => { n.remove(); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); location.hash = '#/account/' + t.account_id; });
  n.append(text, el('div', { class: 'actions' }, acc, open, x));
  box.append(n);
  setTimeout(() => n.remove(), 10 * 60 * 1000);
}

async function check() {
  if (!taskUserId) return;
  const today = todayTehran();
  let rows;
  try { rows = await api.myReminders(taskUserId, addDays(today, -1), today); } catch { return; }   // offline / error: try again next time
  const seen = loadSeen(), now = Date.now();
  for (const k of Object.keys(seen)) if (now - seen[k] > 3 * 864e5) delete seen[k];                 // forget old entries
  let changed = false;
  for (const t of rows) {
    if (t.status_kind !== 'todo') continue;                                                          // done / cancelled tasks are not reminded
    const hhmm = String(t.due_time).slice(0, 5), due = new Date(tehranToIso(t.due_date, hhmm)).getTime(), key = `${t.id}|${t.due_date}|${hhmm}`;
    if (due > now || now - due > MAX_AGE_MS || seen[key]) continue;
    seen[key] = now; changed = true;
    showInApp(t, hhmm);
    showSystemNotification(`⏰ یادآوری کار — ${hhmm}`, [t.account_name, t.person_name, t.description ? String(t.description).replace(/\s+/g, ' ').slice(0, 120) : ''].filter(Boolean).join(' — '), t.id, t.account_id);
  }
  if (changed) saveSeen(seen);
}

export async function startReminders(profile) {
  stopReminders();
  taskUserId = profile?.task_user_id ?? null;
  if (!taskUserId) return;
  if ('serviceWorker' in navigator) { try { swReg = await navigator.serviceWorker.register('sw.js'); } catch { swReg = null; } }
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.type === 'open') location.hash = e.data.url; });
  navigator.serviceWorker?.startMessages?.();
  check();
  timer = setInterval(check, 30000);
  document.addEventListener('visibilitychange', onVisible);
}
const onVisible = () => { if (!document.hidden) check(); };
export function stopReminders() { if (timer) clearInterval(timer); timer = null; taskUserId = null; document.removeEventListener('visibilitychange', onVisible); }
