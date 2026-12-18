import { el, clear, toast, toastError, copyText } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { loadLists } from './lists.js';
import { attachDatePicker } from './calendar.js';
import { todayTehran, addDays, toJalali, formatDate, parseDateInput, weekdayName, MONTHS } from './jalali.js';

// "9 آذر" for an ISO date.
const dayLabel = (iso) => { const j = toJalali(new Date(iso + 'T12:00:00Z')); return `${j.d} ${MONTHS[j.m - 1]}`; };
const oneLine = (s) => String(s || '').replace(/\s*[\r\n]+\s*/g, ' ').trim();

// Message for one user and one day, ready to paste into Telegram. Empty fields are left out (no double separators):
//   📅 9 آذر — امین
//
//   14:00 | account | person | mobile | address | description
export function buildPlanText(iso, userName, tasks) {
  const line = (t) => [String(t.due_time).slice(0, 5), t.account_name, t.person_name, t.person_mobile, t.account_address, t.description]
    .map(oneLine).filter(Boolean).join(' | ');
  const head = `📅 ${dayLabel(iso)} — ${userName}`;
  return tasks.length ? head + '\n\n' + tasks.map(line).join('\n\n') : head;
}

export async function renderPlan(view) {
  const lists = await loadLists().catch((e) => { toastError(e); return { users: [] }; });
  let iso = todayTehran(), user = null, typeId = null, seq = 0, count = 0;    // typeId null = every type

  const dateIn = el('input', { type: 'text', class: 'ltr plan-date', readonly: true, 'aria-label': 'روز انتخاب‌شده' });
  attachDatePicker(dateIn);                                   // clicking the field (or the button) opens the calendar
  const dayName = el('span', { class: 'plan-day muted' });
  const pickBtn = el('button', { type: 'button', class: 'btn' }, icon('calendar', 17), el('span', { class: 'btn-label' }, 'انتخاب روز'));
  const todayBtn = el('button', { type: 'button', class: 'btn ghost' }, 'امروز');
  const prevBtn = el('button', { type: 'button', class: 'btn ghost', 'aria-label': 'روز قبل' }, icon('right', 16), el('span', { class: 'btn-label' }, 'روز قبل'));
  const nextBtn = el('button', { type: 'button', class: 'btn ghost', 'aria-label': 'روز بعد' }, el('span', { class: 'btn-label' }, 'روز بعد'), icon('left', 16));

  const usersBar = el('div', { class: 'plan-users', role: 'group', 'aria-label': 'کاربران' });
  const typesBar = el('div', { class: 'plan-users', role: 'group', 'aria-label': 'نوع کار' });
  const text = el('textarea', { class: 'plan-text', rows: 14, readonly: false, 'aria-label': 'متن برنامهٔ روز', dir: 'rtl' });
  const info = el('p', { class: 'muted', 'data-keep': '' });        // a result message (changes with every choice): stays visible, not turned into an (i) icon
  const copyBtn = el('button', { type: 'button', class: 'btn primary' }, icon('copy', 17), 'کپی متن');
  const result = el('div', { class: 'card' });

  function drawUsers() {
    clear(usersBar);
    for (const u of lists.users || []) {
      const on = user && user.id === u.id;
      const b = el('button', { type: 'button', class: 'plan-user' + (on ? ' on' : ''), 'aria-pressed': String(!!on) }, u.name);
      b.addEventListener('click', () => { user = u; drawUsers(); refresh(); });
      usersBar.append(b);
    }
    if (!(lists.users || []).length) usersBar.append(el('span', { class: 'muted' }, 'هنوز کاربری تعریف نشده است (تنظیمات ← کاربران).'));
  }

  function drawTypes() {
    clear(typesBar);
    const opts = [{ id: null, name: 'همه' }, ...(lists.types || [])];
    for (const ty of opts) {
      const on = typeId === ty.id;
      const b = el('button', { type: 'button', class: 'plan-user' + (on ? ' on' : ''), 'aria-pressed': String(on) }, ty.name);
      b.addEventListener('click', () => { typeId = ty.id; drawTypes(); refresh(); });
      typesBar.append(b);
    }
  }

  function setDay(newIso) {
    iso = newIso;
    dateIn.value = formatDate(iso);
    dayName.textContent = weekdayName(iso);
    refresh();
  }

  async function refresh() {
    clear(result);
    if (!user) { result.append(el('p', { class: 'muted', 'data-keep': '' }, 'یکی از کاربران بالا را انتخاب کنید تا برنامهٔ این روز ساخته شود.')); return; }
    const my = ++seq;
    result.append(el('p', { class: 'muted', 'data-keep': '' }, 'در حال ساخت برنامه…'));
    let rows;
    try { rows = await api.userTasksOnDate(user.id, iso); } catch (e) { if (my === seq) { clear(result); result.append(el('p', { class: 'error' }, 'بارگذاری برنامه ناموفق بود.')); toastError(e); } return; }
    if (my !== seq) return;
    rows = rows.filter((t) => t.status_kind === 'todo' && (typeId == null || t.type_id === typeId));   // only tasks still TO DO (not done, not cancelled)
    count = rows.length;
    text.value = buildPlanText(iso, user.name, rows);
    copyBtn.disabled = false;
    const typeName = typeId == null ? '' : ` از نوع «${(lists.types || []).find((x) => x.id === typeId)?.name || ''}»`;
    info.textContent = count ? `${count} کار${typeName} برای ${user.name} در ${weekdayName(iso)} ${formatDate(iso)} (فقط کارهای «برای انجام» در متن می‌آیند؛ انجام‌شده‌ها و کنسل‌شده‌ها نه). می‌توانید متن را قبل از کپی ویرایش کنید.` : `برای ${user.name} در این روز کاریِ «برای انجام»${typeName} ثبت نشده است.`;
    clear(result);
    result.append(el('div', { class: 'plan-head' }, el('h2', { class: 'card-title' }, `برنامهٔ ${user.name}`), copyBtn), info, text);
  }

  copyBtn.addEventListener('click', async () => {
    if (await copyText(text.value)) toast('متن برنامه کپی شد؛ حالا در تلگرام paste کنید.', 'ok'); else toast('کپی انجام نشد. اجازهٔ مرورگر را بررسی کنید.', 'error');
  });
  pickBtn.addEventListener('click', () => dateIn.click());
  todayBtn.addEventListener('click', () => setDay(todayTehran()));
  prevBtn.addEventListener('click', () => setDay(addDays(iso, -1)));
  nextBtn.addEventListener('click', () => setDay(addDays(iso, 1)));
  dateIn.addEventListener('change', () => { const p = parseDateInput(dateIn.value); if (p.ok) setDay(p.iso); });

  view.append(el('div', { class: 'page-head' }, el('h1', {}, 'برنامهٔ روز')),
    el('div', { class: 'card' }, el('h2', { class: 'card-title' }, 'کاربر'), usersBar, el('h2', { class: 'card-title top-gap' }, 'نوع کار'), typesBar),
    el('div', { class: 'card' }, el('div', { class: 'plan-bar' }, el('span', { class: 'plan-date-wrap' }, icon('calendar', 16), dateIn), dayName, pickBtn, todayBtn, prevBtn, nextBtn)),
    result);
  drawUsers();
  drawTypes();
  setDay(iso);
}
