import { el, openDialog, toast } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { loadLists, getAccounts } from './lists.js';
import { field, selectEl, dateField, timeField, wireForm } from './fields.js';
import { accountPicker } from './account-picker.js';
import { todayTehran, formatTime } from './jalali.js';
import { faText } from './normalize.js';
import { defMobile } from './phone.js';
import { deleteTask } from './delete-dialogs.js';
import { state } from './auth.js';
import { getGcal, gcalUrl, downloadIcs, isEmail } from './gcal.js';
import { isPastTask, isClosedKind, PAST_ALARM_MSG, CLOSED_ALARM_MSG } from './tasks-ui.js';
import { ensureNotificationPermission } from './reminders.js';

const personLabel = (p) => [[p.first_name, p.last_name].filter(Boolean).join(' '), defMobile(p)].filter(Boolean).join(' · ');

// Create / edit a task, or create a new one as a copy of another (copyFrom). Date and time default to "now" and can be edited.
// Choosing an account fills the person automatically when that account has exactly one person.
// Layout (little scrolling): account + person on one row, date + time, type + user, status + alarm bell on one row.
export async function openTaskDialog({ task = null, copyFrom = null, account = null, onSaved }) {
  const [lists, accounts] = await Promise.all([loadLists(), getAccounts()]);
  const edit = !!task;
  const isCopy = !edit && !!copyFrom;                 // a copy gets the CURRENT date and time (and starts without an alarm)
  const src = task || copyFrom;                       // where the initial field values come from
  const accountId0 = src?.account_id ?? account?.id ?? null;
  const picker = accountPicker(accounts, accountId0);
  const personSel = selectEl([{ value: '', label: '— بدون شخص —' }], '');

  async function loadPersons(accId, keepId = null) {
    let persons = [];
    if (accId) { try { persons = await api.accountPersons(accId); } catch { persons = []; } }
    const pick = keepId ?? (persons.length === 1 ? persons[0].id : '');
    personSel.replaceChildren(el('option', { value: '', selected: pick === '' }, '— بدون شخص —'),
      ...persons.map((p) => el('option', { value: p.id, selected: p.id === pick }, personLabel(p))));
    personSel.value = pick;
  }
  picker.onPick((id) => loadPersons(id));
  if (accountId0) await loadPersons(accountId0, src?.person_id ?? null);

  const desc = el('textarea', { rows: 3 }); desc.value = src?.description || '';
  const date = dateField('تاریخ', { iso: isCopy ? todayTehran() : (src?.due_date ?? todayTehran()), required: true });
  const time = timeField('ساعت', src && !isCopy ? String(src.due_time).slice(0, 5) : formatTime(new Date()));
  const typeSel = selectEl([{ value: '', label: '—' }, ...lists.types.map((x) => ({ value: x.id, label: x.name }))], src ? (src.type_id ?? '') : (lists.types[0]?.id ?? ''));
  // a NEW task is assigned to the logged-in user by default (the task user linked to his/her login); edits and copies keep the original user
  const userSel = selectEl([{ value: '', label: '—' }, ...lists.users.map((x) => ({ value: x.id, label: x.name }))], src ? (src.user_id ?? '') : (state.profile?.task_user_id ?? ''));
  const todo = lists.statuses.find((s) => s.kind === 'todo') || lists.statuses[0];
  // A copy always starts as "to do", even when the original is done.
  const statusSel = selectEl([{ value: '', label: '—' }, ...lists.statuses.map((x) => ({ value: x.id, label: x.name }))], task ? (task.status_id ?? '') : (todo?.id ?? ''));

  // Product: optional, one at most. An inactive product stays listed only on the task that already has it.
  const productSel = selectEl([{ value: '', label: '— بدون محصول —' }, ...lists.products.filter((p) => p.active !== false || p.id === src?.product_id).map((p) => ({ value: p.id, label: p.name }))], src?.product_id ?? '');

  // Alarm bell: remind the responsible user at the date and time above.
  let reminder = isCopy ? false : !!src?.reminder;
  const bell = el('button', { type: 'button', class: 'bell-toggle', 'aria-pressed': String(reminder) }, icon('bell', 18), el('span', {}, ''));
  const drawBell = () => { drawGcal(); bell.classList.toggle('on', reminder); bell.setAttribute('aria-pressed', String(reminder)); bell.lastChild.textContent = reminder ? 'یادآوری روشن است' : 'یادآوری خاموش است'; };
  // Why the bell cannot be switched on right now ('' = it can): done/cancelled status, or a date/time in the past.
  const bellProblem = () => {
    const kind = lists.statuses.find((s) => String(s.id) === String(statusSel.value))?.kind;
    if (isClosedKind(kind)) return CLOSED_ALARM_MSG;
    const d = date.value(), tm = time.value();
    if (d.ok && d.iso && tm.ok && isPastTask({ due_date: d.iso, due_time: tm.text })) return PAST_ALARM_MSG;
    return '';
  };
  bell.addEventListener('click', async () => {
    if (!reminder) { const m = bellProblem(); if (m) { err.textContent = m; return; } }
    err.textContent = '';
    reminder = !reminder; drawBell(); if (reminder) await ensureNotificationPermission();
  });
  const bellHint = el('p', { class: 'muted small' }, 'با روشن بودن زنگوله، در تاریخ و ساعت بالا به «کاربر» این کار اعلان داده می‌شود (وقتی برنامه در مرورگر باز باشد).');
  // Optional Google Calendar (each user turns it on in their profile and chooses any e-mail).
  const gcalBox = el('div', { class: 'gcal-box' });
  function drawGcal() {
    gcalBox.replaceChildren();
    if (!reminder) return;
    const g = getGcal();
    if (!g.enabled || !isEmail(g.email)) { gcalBox.append(el('p', { class: 'muted small' }, 'برای ساختن آلارم در گوگل کلندر، در «پروفایل ← گوگل کلندر» آن را فعال کنید.')); return; }
    const snap = () => {
      const d = date.value(), tm = time.value();
      if (!d.ok || !d.iso || !tm.ok) return null;
      return { id: task?.id, account_id: picker.getId(), account_name: picker.input.value.trim() || task?.account_name, person_name: personSel.value ? personSel.selectedOptions[0]?.textContent : '', description: desc.value, due_date: d.iso, due_time: tm.text };
    };
    const open = el('button', { type: 'button', class: 'btn' }, icon('calendar', 16), 'افزودن به گوگل کلندر');
    const ics = el('button', { type: 'button', class: 'btn ghost' }, 'دانلود فایل تقویم (ICS)');
    open.addEventListener('click', () => { const s = snap(); if (!s) { err.textContent = 'ابتدا تاریخ و ساعت را درست وارد کنید.'; return; } window.open(gcalUrl(s, g.email), '_blank', 'noopener'); });
    ics.addEventListener('click', () => { const s = snap(); if (!s) { err.textContent = 'ابتدا تاریخ و ساعت را درست وارد کنید.'; return; } downloadIcs(s); });
    gcalBox.append(el('p', { class: 'muted small', 'data-keep': '' }, `تقویم گوگل: ${g.email}`), el('div', { class: 'actions' }, open, ics));
  }
  drawBell();

  const err = el('div', { class: 'form-error error', role: 'alert' });
  const btn = el('button', { type: 'submit', class: 'primary' }, edit ? 'ذخیره' : 'ایجاد کار');
  const copyBtn = edit ? el('button', { type: 'button', class: 'btn ghost', title: 'یک کار جدید با همین مشخصات بسازید' }, icon('copy', 16), 'ایجاد کپی') : null;
  const delBtn = edit ? el('button', { type: 'button', class: 'btn ghost danger', title: 'حذف این کار' }, icon('trash', 16), 'حذف') : null;
  const form = el('form', { class: 'dform', novalidate: true },
    el('div', { class: 'grid2' }, picker.root, field('شخص', personSel).root),
    field('شرح', desc).root,
    field('محصول', productSel).root,
    el('div', { class: 'grid2' }, date.root, time.root),
    el('div', { class: 'grid2' }, field('نوع', typeSel).root, field('کاربر', userSel).root),
    el('div', { class: 'grid2' }, field('وضعیت', statusSel).root, el('div', { class: 'field bell-field' }, el('label', {}, 'یادآوری'), el('div', { class: 'bell-row' }, bell, bellHint))),
    gcalBox,
    err, el('div', { class: 'actions' }, btn, copyBtn, delBtn));
  const { close } = openDialog(edit ? 'ویرایش کار' : copyFrom ? 'کار جدید (کپی)' : 'کار جدید', form);
  if (edit && task.account_id) {
    const go = el('a', { class: 'btn', href: '#/account/' + task.account_id }, 'رفتن به صفحهٔ اکانت «' + (task.account_name || '') + '»');
    go.addEventListener('click', () => close());
    form.prepend(el('div', { class: 'actions' }, go));
  }
  (accountId0 ? desc : picker.input).focus();

  if (copyBtn) {
    // The copy uses what is currently in the form (including unsaved edits), then opens as a new task.
    copyBtn.addEventListener('click', () => {
      const d = date.value(), tm = time.value();
      const snap = { account_id: picker.getId() || task.account_id, person_id: personSel.value || null, description: desc.value,
        due_date: d.ok && d.iso ? d.iso : task.due_date, due_time: tm.ok ? tm.text : String(task.due_time).slice(0, 5),
        type_id: typeSel.value ? Number(typeSel.value) : null, user_id: userSel.value ? Number(userSel.value) : null, product_id: productSel.value ? Number(productSel.value) : null, reminder };
      close();
      openTaskDialog({ copyFrom: snap, onSaved });
    });
  }

  if (delBtn) delBtn.addEventListener('click', () => { close(); deleteTask(task, onSaved); });

  wireForm(form, btn, err, async () => {
    const accId = picker.getId();
    if (!accId) { err.textContent = 'اکانت را از فهرست انتخاب کنید.'; picker.input.focus(); return; }
    const d = date.value(), tm = time.value();
    if (!d.ok) { date.input.focus(); return; }
    if (!tm.ok) { time.input.focus(); return; }
    const num = (v) => (v ? Number(v) : null);
    // an alarm that was already on (same date and time) may stay; a NEW alarm cannot be for the past
    const kept = edit && task.reminder && d.iso === task.due_date && tm.text === String(task.due_time).slice(0, 5);
    if (reminder && !kept) { const m = bellProblem(); if (m && m !== CLOSED_ALARM_MSG) { err.textContent = m; return; } }
    const row = { account_id: accId, person_id: personSel.value || null, description: faText(desc.value) || null, due_date: d.iso, due_time: tm.text,
      type_id: num(typeSel.value), user_id: num(userSel.value), status_id: num(statusSel.value), product_id: num(productSel.value), reminder: reminder && !isClosedKind(lists.statuses.find((s) => String(s.id) === String(statusSel.value))?.kind) };
    if (edit) await api.updateTask(task.id, row); else await api.createTask(row);
    close();
    toast(edit ? 'کار ذخیره شد.' : 'کار ثبت شد.', 'ok');
    if (onSaved) onSaved();
  });
}
