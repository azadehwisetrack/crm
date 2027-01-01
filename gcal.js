import { getPref, setPref } from './prefs.js';
import { tehranToIso } from './jalali.js';
import { downloadBlob } from './export.js';

// Google Calendar helpers (per user, optional). Each user switches it on in their profile and may enter ANY e-mail
// address (it does not have to be the login e-mail). Settings are saved per user: { enabled, email }.
// A reminder task is added to the calendar with one click ("افزودن به گوگل کلندر") or as a .ics file with an alarm at the task time.
export const getGcal = () => ({ enabled: false, email: '', ...(getPref('gcal', {}) || {}) });
export const saveGcal = (v) => setPref('gcal', { enabled: !!v.enabled, email: String(v.email || '').trim() });
export const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());

const LEN_MIN = 30;                                    // length of the calendar event (the alarm rings at its start)
const utc = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
function times(task) {
  const start = new Date(tehranToIso(task.due_date, String(task.due_time).slice(0, 5)));
  return { start, end: new Date(start.getTime() + LEN_MIN * 60000) };
}
const title = (t) => `⏰ ${t.account_name || 'کار'}${t.description ? ' — ' + String(t.description).replace(/\s+/g, ' ').slice(0, 60) : ''}`;
const details = (t) => [t.description, t.person_name ? 'شخص: ' + t.person_name : '', 'CRM: ' + location.origin + location.pathname + (t.account_id ? '#/account/' + t.account_id : '#/tasks')].filter(Boolean).join('\n');

// Opens Google Calendar's "new event" form already filled in, in the Google account of `email`.
export function gcalUrl(task, email) {
  const { start, end } = times(task);
  const p = new URLSearchParams({ action: 'TEMPLATE', text: title(task), details: details(task), dates: `${utc(start)}/${utc(end)}` });
  if (email) p.set('authuser', email);
  return 'https://calendar.google.com/calendar/render?' + p.toString();
}

const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// A .ics file (opens in Google Calendar, Apple Calendar, Outlook...) with an alarm exactly at the task time.
export function downloadIcs(task) {
  const { start, end } = times(task);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CRM//FA//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${(task.id || Math.random().toString(36).slice(2))}-${utc(start)}@crm`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(start)}`, `DTEND:${utc(end)}`,
    `SUMMARY:${esc(title(task))}`, `DESCRIPTION:${esc(details(task))}`,
    'BEGIN:VALARM', 'TRIGGER:PT0S', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title(task))}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  downloadBlob(new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' }), 'task-reminder.ics');
}
