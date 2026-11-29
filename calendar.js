import { el, clear } from './ui.js';
import { icon } from './icons.js';
import { MONTHS, WEEK_SHORT, todayJalali, jalaliMonthInfo, parseDateInput, fmtJalali } from './jalali.js';

let current = null;
const pad2 = (n) => String(n).padStart(2, '0');

// Jalali calendar popup for a date input. Opens on click (or Alt+Down / F4), starts on the current value (default: today).
export function attachDatePicker(input) {
  let pop = null, view = null, selected = null, onDoc = null;

  function readValue() {
    const v = parseDateInput(input.value);
    if (v.ok) { const [y, m, d] = v.text.split('/').map(Number); return { y, m, d }; }
    return null;
  }
  function close(refocus = false) {
    if (!pop) return;
    pop.remove(); pop = null;
    document.removeEventListener('mousedown', onDoc, true);
    if (current === api) current = null;
    if (refocus) input.focus();
  }
  function pick(y, m, d) {
    input.value = fmtJalali(y, m, d);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    close(true);
  }
  function focusDay(y, m, d) {
    view = { y, m }; draw();
    const b = pop && pop.querySelector(`[data-day="${d}"]`);
    if (b) b.focus();
  }
  function shift(y, m, d, deltaDays) {
    const info = jalaliMonthInfo(y, m);
    let nd = d + deltaDays, nm = m, ny = y;
    while (nd < 1) { nm--; if (nm < 1) { nm = 12; ny--; } nd += jalaliMonthInfo(ny, nm).days; }
    while (nd > jalaliMonthInfo(ny, nm).days) { nd -= jalaliMonthInfo(ny, nm).days; nm++; if (nm > 12) { nm = 1; ny++; } }
    void info;
    return [ny, nm, nd];
  }
  function draw() {
    clear(pop);
    const today = todayJalali();
    const monthSel = el('select', { 'aria-label': 'ماه' }, MONTHS.map((n, i) => el('option', { value: i + 1, selected: i + 1 === view.m }, n)));
    const yearIn = el('input', { type: 'text', 'data-kind': 'num', value: String(view.y), 'aria-label': 'سال', class: 'cal-year' });
    const go = (dm) => { let m = view.m + dm, y = view.y; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } view = { y, m }; draw(); };
    const prev = el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'ماه قبل' }, icon('right'));
    const next = el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'ماه بعد' }, icon('left'));
    prev.addEventListener('click', () => go(-1)); next.addEventListener('click', () => go(1));
    monthSel.addEventListener('change', () => { view = { y: view.y, m: Number(monthSel.value) }; draw(); });
    yearIn.addEventListener('change', () => { const y = Number(yearIn.value); if (y >= 1300 && y <= 1600) { view = { y, m: view.m }; } draw(); });
    const info = jalaliMonthInfo(view.y, view.m);
    const cells = [];
    for (let i = 0; i < info.offset; i++) cells.push(el('span', { class: 'cal-blank' }));
    for (let d = 1; d <= info.days; d++) {
      const isSel = selected && selected.y === view.y && selected.m === view.m && selected.d === d;
      const isToday = today.y === view.y && today.m === view.m && today.d === d;
      const friday = (info.offset + d - 1) % 7 === 6;
      const b = el('button', { type: 'button', class: ['cal-day', isSel ? 'sel' : '', isToday ? 'today' : '', friday ? 'fri' : ''].join(' ').trim(), 'data-day': d, 'aria-label': `${d} ${MONTHS[view.m - 1]}`, 'aria-pressed': String(!!isSel) }, String(d));
      b.addEventListener('click', () => pick(view.y, view.m, d));
      cells.push(b);
    }
    const todayBtn = el('button', { type: 'button', class: 'btn-link' }, 'امروز');
    todayBtn.addEventListener('click', () => pick(today.y, today.m, today.d));
    pop.append(el('div', { class: 'cal-head' }, prev, monthSel, yearIn, next),
      el('div', { class: 'cal-grid' }, WEEK_SHORT.map((w, i) => el('span', { class: 'cal-wd' + (i === 6 ? ' fri' : '') }, w)), cells),
      el('div', { class: 'cal-foot' }, todayBtn));
  }
  function place() {
    const r = input.getBoundingClientRect ? input.getBoundingClientRect() : { left: 0, bottom: 0, top: 0, right: 0 };
    const h = 310;
    const below = (typeof innerHeight === 'number' ? innerHeight : 800) - r.bottom;
    pop.style.top = (below < h && r.top > h ? r.top - h - 4 : r.bottom + 4) + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, (typeof innerWidth === 'number' ? innerWidth : 800) - 290)) + 'px';
  }
  function open(focusSelected = false) {
    if (current && current !== api) current.close();
    if (pop) return;
    selected = readValue();
    const t = todayJalali();
    view = selected ? { y: selected.y, m: selected.m } : { y: t.y, m: t.m };
    pop = el('div', { class: 'cal-pop', role: 'dialog', 'aria-label': 'تقویم شمسی' });
    draw();
    (input.closest && input.closest('dialog') || document.body).append(pop);
    place();
    current = api;
    onDoc = (e) => { if (pop && !pop.contains?.(e.target) && e.target !== input) close(); };
    document.addEventListener('mousedown', onDoc, true);
    pop.addEventListener('keydown', (e) => {
      const b = document.activeElement;
      const d = b && b.getAttribute && Number(b.getAttribute('data-day'));
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
      if (!d) return;
      const delta = { ArrowLeft: 1, ArrowRight: -1, ArrowDown: 7, ArrowUp: -7 }[e.key];
      if (delta) { e.preventDefault(); const [y, m, nd] = shift(view.y, view.m, d, delta); focusDay(y, m, nd); }
      else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); const dm = e.key === 'PageDown' ? 1 : -1; let m = view.m + dm, y = view.y; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } focusDay(y, m, Math.min(d, jalaliMonthInfo(y, m).days)); }
    });
    if (focusSelected) { const b = pop.querySelector(`[data-day="${(selected || t).d}"]`) || pop.querySelector('.cal-day'); if (b) b.focus(); }
  }
  const api = { close };
  input.addEventListener('click', () => open());
  input.addEventListener('keydown', (e) => {
    if ((e.key === 'ArrowDown' && e.altKey) || e.key === 'F4') { e.preventDefault(); open(true); }
    else if (e.key === 'Escape' && pop) { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') close();
  });
  return api;
}
