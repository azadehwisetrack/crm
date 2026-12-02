import { el, openDialog, toast, friendlyError } from './ui.js';
import { api } from './api.js';
import { resetAccounts } from './lists.js';

// Confirmation dialog for deletions. `load` (optional) fetches numbers to show; `run` does the delete.
function confirmDialog({ title, lines, danger, load, run, onDone, doneMessage }) {
  const info = el('div', { class: 'dform' });
  const err = el('div', { class: 'form-error error', role: 'alert' });
  const go = el('button', { type: 'button', class: 'primary danger-btn' }, danger);
  const cancel = el('button', { type: 'button', class: 'btn ghost' }, 'انصراف');
  info.append(...lines.map((l) => el('p', {}, l)), err, el('div', { class: 'actions' }, go, cancel));
  const { close } = openDialog(title, info);
  cancel.addEventListener('click', close);
  cancel.focus();
  if (load) {
    go.disabled = true;
    load().then((extra) => { if (extra) info.insertBefore(el('p', { class: 'warn-text' }, extra), err); go.disabled = false; })
      .catch((e) => { err.textContent = e.userMessage || friendlyError(e); });
  }
  go.addEventListener('click', async () => {
    err.textContent = ''; go.disabled = true;
    try { await run(); close(); toast(doneMessage, 'ok'); if (onDone) onDone(); }
    catch (e) { console.error(e); err.textContent = e.userMessage || friendlyError(e); go.disabled = false; }
  });
}

export function deleteTask(task, onDone) {
  confirmDialog({
    title: 'حذف کار', danger: 'حذف کار', doneMessage: 'کار حذف شد.', onDone,
    lines: [`این کار حذف شود؟`, `${task.account_name || ''}${task.description ? ' — ' + String(task.description).replace(/\s+/g, ' ').slice(0, 80) : ''}`],
    run: () => api.deleteTask(task.id),
  });
}

export function deleteAccount(account, onDone) {
  confirmDialog({
    title: 'حذف اکانت', danger: 'حذف اکانت و کارهایش', doneMessage: 'اکانت حذف شد.', onDone,
    lines: [`اکانت «${account.name}» حذف شود؟`],
    load: async () => {
      const u = await api.accountUsage(account.id);
      return u ? `همراه آن ${u.tasks} کار و ${u.opportunities} وضعیت فروش حذف می‌شود. ${u.persons} شخص فقط از این اکانت جدا می‌شوند و حذف نمی‌شوند.` : null;
    },
    run: async () => { await api.deleteAccount(account.id); resetAccounts(); },
  });
}

export function deletePerson(person, onDone) {
  const name = [person.first_name, person.last_name].filter(Boolean).join(' ') || '(بدون نام)';
  confirmDialog({
    title: 'حذف شخص', danger: 'حذف شخص', doneMessage: 'شخص حذف شد.', onDone,
    lines: [`«${name}»${person.mobile ? ' (' + person.mobile + ')' : ''} حذف شود؟`, 'کارهایی که به این شخص مربوط بودند می‌مانند ولی بدون شخص می‌شوند.'],
    run: () => api.deletePerson(person.id),
  });
}
