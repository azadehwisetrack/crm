import { el, clear, openDialog, toast, friendlyError, pager } from './ui.js';
import { icon } from './icons.js';
import { normFa } from './normalize.js';
import { getPref, setPref } from './prefs.js';
import { makeXlsx } from './xlsx-write.js';
import { downloadBlob } from './export.js';
import { todayTehran, formatDate, parseDateInput, parseTimeInput } from './jalali.js';
import { attachDatePicker } from './calendar.js';

// Shared table used everywhere. Features:
//  - row numbers (numbered after filtering, so the count of the current view is always visible)
//  - click a header to sort; Excel-style checklist filter per column (funnel icon in the header)
//  - clickable "chips" above the table (quick filters), quick search box
//  - click a cell to edit it in place (like Excel / Google Sheets): Enter saves and moves down, Tab moves sideways, Esc cancels
//  - sort, filters, search, chip, column widths/order are saved per user in the database and survive page changes and logout
// column: { key, title, value(row), text?(row), render?(row, ctx), width?, cls?, noSort?, noFilter?, noExport?, hiddenByDefault?,
//           edit?: { type: 'text'|'textarea'|'date'|'time'|'select', getValue?(row), options?(row), required?, num?, canEdit?(row), save(row, value) -> patch } }
// chip: { key, label, cls?, test(row) }
const NUM_W = 52;
const EMPTY = '(خالی)';
const COLL = new Intl.Collator('fa');
const COLL_NUM = new Intl.Collator('fa', { numeric: true });
const cmpText = (a, b) => (a === '' ? 1 : b === '' ? -1 : COLL_NUM.compare(String(a), String(b)));

export function dataTable({ id, title = '', columns, rows = [], actions = [], onImport = null, onRowClick = null, rowClass = null, chips = [], emptyText = 'موردی وجود ندارد.', defaultSort = null, exportName = null }) {
  let data = rows, page = 0;
  const prefKey = 'table:' + id;
  const P = () => getPref(prefKey, {}) || {};
  const save = (patch) => setPref(prefKey, { ...P(), ...patch });
  const byKey = new Map(columns.map((c) => [c.key, c]));
  let sort = P().sort || defaultSort;
  let quick = P().quick || '';
  let chipKey = chips.some((c) => c.key === P().chip) ? P().chip : null;
  const colSel = {};                                   // column key -> Set of allowed values (Excel-style filter)
  for (const [k, v] of Object.entries(P().filters || {})) if (byKey.has(k) && Array.isArray(v)) colSel[k] = new Set(v);
  const saveFilters = () => save({ filters: Object.fromEntries(Object.entries(colSel).map(([k, s]) => [k, [...s]])), quick, chip: chipKey });
  const hasFilters = () => !!(normFa(quick) || chipKey || Object.keys(colSel).length);

  const size = () => P().pageSize || 50;
  const val = (c, r) => (c.value ? c.value(r) : '');
  const txt = (c, r) => (c.text ? c.text(r) : (val(c, r) == null ? '' : String(val(c, r))));
  const defaultHidden = () => columns.filter((c) => c.hiddenByDefault).map((c) => c.key);
  const orderedKeys = () => { const o = (P().order || []).filter((k) => byKey.has(k)); return [...o, ...columns.map((c) => c.key).filter((k) => !o.includes(k))]; };
  const visible = () => { const h = new Set(P().hidden ?? defaultHidden()); return orderedKeys().filter((k) => !h.has(k)).map((k) => byKey.get(k)); };
  const widthOf = (c) => (P().widths || {})[c.key] || c.width || 150;

  // Normalised text of a whole row, computed once per row (quick search just does includes() on it).
  const rowText = new WeakMap();
  const searchKey = (r) => { let k = rowText.get(r); if (k === undefined) { k = normFa(columns.map((c) => txt(c, r)).join(' ')); rowText.set(r, k); } return k; };
  let memo = null;                                   // filtered + sorted rows, reused when only the page changes
  const dirty = () => { memo = null; };

  // Does a row pass the quick search, the chip and every column filter (except the column `skipKey`)?
  function passes(r, skipKey = null, qn = normFa(quick)) {
    if (qn && !searchKey(r).includes(qn)) return false;
    for (const k of Object.keys(colSel)) if (k !== skipKey && !colSel[k].has(txt(byKey.get(k), r))) return false;
    if (chipKey) { const ch = chips.find((x) => x.key === chipKey); if (ch && !ch.test(r)) return false; }
    return true;
  }

  function processed() {
    if (memo) return memo;
    const qn = normFa(quick);
    let out = data.filter((r) => passes(r, null, qn));
    if (sort && byKey.has(sort.key)) {
      const c = byKey.get(sort.key), dir = sort.dir === 'desc' ? -1 : 1;
      const keyed = out.map((r) => ({ r, v: val(c, r) }));      // value computed once per row, not once per comparison
      keyed.sort((a, b) => {
        const x = a.v, y = b.v, nx = x == null || x === '', ny = y == null || y === '';
        if (nx || ny) return nx && ny ? 0 : nx ? 1 : -1;
        if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
        return COLL.compare(String(x), String(y)) * dir;
      });
      out = keyed.map((k) => k.r);
    }
    memo = out;
    return out;
  }

  const thead = el('thead'), tbody = el('tbody');
  const table = el('table', { class: 'dt' }, thead, tbody);
  const foot = el('div', { class: 'dt-foot' });
  const trOf = new Map();          // row object -> <tr>
  const rowOf = new WeakMap();     // <tr> -> row object

  // ---------- header + Excel-style filter popup
  let pop = null, popOff = null;
  function closePop() { if (!pop) return; pop.remove(); pop = null; document.removeEventListener('mousedown', popOff, true); }

  function openFilter(c, btn) {
    if (pop && pop.dataset.col === c.key) { closePop(); return; }
    closePop();
    const counts = new Map();
    const qn = normFa(quick);
    for (const r of data) if (passes(r, c.key, qn)) { const v = txt(c, r); counts.set(v, (counts.get(v) || 0) + 1); }
    const values = [...counts.keys()].sort(cmpText);
    const cur = colSel[c.key];
    const checked = new Set(cur ? values.filter((v) => cur.has(v)) : values);
    let term = '';
    const sIn = el('input', { type: 'search', placeholder: 'جستجو در مقادیر…', 'aria-label': 'جستجو در مقادیر' });
    const allCb = el('input', { type: 'checkbox', id: 'ff-all-' + c.key });
    const list = el('div', { class: 'ff-list' });
    const okBtn = el('button', { type: 'button', class: 'primary' }, 'تأیید');
    const shown = () => values.filter((v) => !term || normFa(v === '' ? EMPTY : v).includes(term));
    function syncAll() {
      const vs = shown();
      allCb.checked = vs.length > 0 && vs.every((v) => checked.has(v));
      allCb.indeterminate = !allCb.checked && vs.some((v) => checked.has(v));
      okBtn.disabled = checked.size === 0;
    }
    function drawList() {
      clear(list);
      const vs = shown();
      if (!vs.length) list.append(el('div', { class: 'muted small ff-empty' }, 'مقداری پیدا نشد.'));
      for (const v of vs) {
        const cb = el('input', { type: 'checkbox', checked: checked.has(v) });
        cb.addEventListener('change', () => { if (cb.checked) checked.add(v); else checked.delete(v); syncAll(); });
        list.append(el('label', { class: 'ff-item' }, cb, el('span', { class: 'grow' }, v === '' ? EMPTY : v), el('span', { class: 'muted small' }, String(counts.get(v)))));
      }
      syncAll();
    }
    sIn.addEventListener('input', () => { term = normFa(sIn.value); drawList(); });
    allCb.addEventListener('change', () => { for (const v of shown()) { if (allCb.checked) checked.add(v); else checked.delete(v); } drawList(); });
    const apply = (clearIt) => {
      if (clearIt || checked.size === values.length) delete colSel[c.key]; else colSel[c.key] = new Set(checked);
      saveFilters(); page = 0; dirty(); closePop(); drawHead(); drawBody();
    };
    okBtn.addEventListener('click', () => apply(false));
    const clr = el('button', { type: 'button' }, 'پاک کردن فیلتر');
    clr.addEventListener('click', () => apply(true));
    const cancel = el('button', { type: 'button', class: 'ghost' }, 'انصراف');
    cancel.addEventListener('click', closePop);
    pop = el('div', { class: 'ff-pop', role: 'dialog', 'aria-label': 'فیلتر ' + c.title, 'data-col': c.key },
      el('div', { class: 'ff-title' }, c.title), sIn,
      el('label', { class: 'ff-item ff-all' }, allCb, el('span', {}, 'انتخاب همه')), list,
      el('div', { class: 'ff-actions' }, okBtn, clr, cancel));
    pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(); btn.focus(); } });
    (btn.closest('dialog') || document.body).append(pop);
    const r = btn.getBoundingClientRect();
    pop.style.top = Math.min(r.bottom + 4, Math.max(8, innerHeight - 400)) + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - 290)) + 'px';
    popOff = (e) => { if (pop && !pop.contains(e.target) && !btn.contains(e.target)) closePop(); };
    document.addEventListener('mousedown', popOff, true);
    drawList();
    sIn.focus();
  }

  function drawHead() {
    const cols = visible();
    clear(thead);
    table.className = 'dt' + (P().density === 'compact' ? ' dense' : '');
    const live = {}; cols.forEach((c) => { live[c.key] = widthOf(c); });
    const setTotal = () => { table.style.width = NUM_W + cols.reduce((n, c) => n + live[c.key], 0) + 'px'; };
    setTotal();
    const tr = el('tr');
    const nth = el('th', { class: 'num-th', title: 'شمارهٔ ردیف' }, el('span', { class: 'th-label' }, '#'));
    nth.style.width = NUM_W + 'px';
    tr.append(nth);
    for (const c of cols) {
      const th = el('th', { 'aria-sort': sort && sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none' });
      th.style.width = live[c.key] + 'px';
      if (c.noSort) th.append(el('span', { class: 'th-label' }, c.title));
      else {
        const b = el('button', { type: 'button', class: 'th-btn', title: 'مرتب‌سازی' }, el('span', {}, c.title),
          icon(sort && sort.key === c.key ? (sort.dir === 'asc' ? 'up' : 'down') : 'sort', 14));
        b.addEventListener('click', () => { sort = sort && sort.key === c.key ? { key: c.key, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: 'asc' }; save({ sort }); page = 0; dirty(); drawHead(); drawBody(); });
        th.append(b);
      }
      if (!c.noFilter) {
        const fb = el('button', { type: 'button', class: 'th-filter' + (colSel[c.key] ? ' on' : ''), title: colSel[c.key] ? 'فیلتر فعال' : 'فیلتر', 'aria-label': 'فیلتر ' + c.title, 'aria-haspopup': 'dialog' }, icon('filter', 13));
        fb.addEventListener('click', (e) => { e.stopPropagation(); openFilter(c, fb); });
        th.append(fb);
      }
      const h = el('div', { class: 'col-resizer', role: 'separator', 'aria-label': 'تغییر عرض ستون', title: 'بکشید تا عرض ستون عوض شود (دوبار کلیک: بازنشانی)' });
      h.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        const x0 = e.clientX, w0 = th.offsetWidth || live[c.key];
        const move = (ev) => { live[c.key] = Math.max(60, Math.round(w0 + (x0 - ev.clientX))); th.style.width = live[c.key] + 'px'; setTotal(); };
        const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); save({ widths: { ...(P().widths || {}), [c.key]: live[c.key] } }); };
        document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
      });
      h.addEventListener('dblclick', () => { const w = { ...(P().widths || {}) }; delete w[c.key]; save({ widths: w }); drawHead(); });
      th.append(h); tr.append(th);
    }
    thead.append(tr);
  }

  // ---------- body
  const rowCtx = (r) => ({ update(patch) { Object.assign(r, patch); refreshRow(r); } });
  function fillCell(td, c, r) {
    clear(td);
    const content = c.render ? c.render(r, rowCtx(r)) : txt(c, r);
    const parts = [content].flat(Infinity).filter((x) => x !== '' && x != null && x !== false);
    td.append(...(parts.length ? parts : ['—']));
  }
  function applyRowClass(tr, r) {
    tr.className = [rowClass ? rowClass(r) : '', onRowClick ? 'clickable' : ''].filter(Boolean).join(' ');
  }
  // Re-renders one row in place after an edit (cells that are currently being edited are left alone).
  function refreshRow(r) {
    rowText.delete(r);
    const tr = trOf.get(r);
    if (!tr) return;
    const cols = visible();
    [...tr.children].slice(1).forEach((td, i) => { if (!td.dataset.editing && cols[i]) fillCell(td, cols[i], r); });
    applyRowClass(tr, r);
    drawChips();
  }

  function drawBody() {
    const cols = visible(), rowsAll = processed();
    const pages = Math.max(1, Math.ceil(rowsAll.length / size()));
    if (page > pages - 1) page = pages - 1;
    clear(tbody); trOf.clear();
    const start = page * size();
    const slice = rowsAll.slice(start, start + size());
    if (!rowsAll.length) tbody.append(el('tr', {}, el('td', { colspan: cols.length + 1, class: 'dt-empty' }, data.length ? 'موردی با این فیلتر پیدا نشد.' : emptyText)));
    slice.forEach((r, i) => {
      const tr = el('tr');
      rowOf.set(tr, r); trOf.set(r, tr);
      tr.append(el('td', { class: 'num-cell' }, String(start + i + 1)));
      for (const c of cols) {
        const td = el('td', { class: [c.cls, c.edit ? 'editable' : ''].filter(Boolean).join(' ') || null, 'data-col': c.key, tabindex: c.edit ? '0' : null });
        fillCell(td, c, r);
        tr.append(td);
      }
      applyRowClass(tr, r);
      tbody.append(tr);
    });
    clear(foot);
    foot.append(el('span', { class: 'muted small' }, rowsAll.length === data.length ? `${rowsAll.length} مورد` : `${rowsAll.length} از ${data.length} مورد`));
    const pg = pager(rowsAll.length, page, size(), (n) => { page = n; drawBody(); });
    if (pg) foot.append(pg);
    countEl.textContent = rowsAll.length === data.length ? `${rowsAll.length} ردیف` : `${rowsAll.length} ردیف از ${data.length}`;
    countEl.classList.toggle('filtered', rowsAll.length !== data.length);
    clearBtn.hidden = !hasFilters();
    drawChips();
  }

  // ---------- chips (clickable quick filters above the table)
  const chipBar = el('div', { class: 'dt-chips' });
  function drawChips() {
    if (!chips.length) { chipBar.hidden = true; return; }
    clear(chipBar);
    for (const ch of chips) {
      const n = data.reduce((s, r) => s + (ch.test(r) ? 1 : 0), 0);
      const on = chipKey === ch.key;
      const b = el('button', { type: 'button', class: ['lg', 'lg-btn', ch.cls, on ? 'on' : ''].filter(Boolean).join(' '), 'aria-pressed': String(on), title: on ? 'برای نمایش همه دوباره کلیک کنید' : 'فقط همین‌ها را نشان بده' }, ch.label, el('b', { class: 'chip-n' }, String(n)));
      b.addEventListener('click', () => { chipKey = on ? null : ch.key; page = 0; saveFilters(); dirty(); drawBody(); });
      chipBar.append(b);
    }
  }

  // ---------- in-place cell editing
  function editable(td) {
    const c = byKey.get(td.dataset.col), r = rowOf.get(td.parentElement);
    return !!(c && c.edit && r && (!c.edit.canEdit || c.edit.canEdit(r)));
  }
  function moveFrom(td, dir) {
    const tr = td.parentElement;
    if (!tr) return;
    const cells = [...tr.children], idx = cells.indexOf(td);
    let target = null;
    if (dir === 'down') {
      const next = tr.nextElementSibling;
      if (next && next.children[idx] && editable(next.children[idx])) target = next.children[idx];
    } else {
      const step = dir === 'prev' ? -1 : 1;
      for (let i = idx + step; i >= 0 && i < cells.length; i += step) if (editable(cells[i])) { target = cells[i]; break; }
      if (!target) {
        const sib = dir === 'prev' ? tr.previousElementSibling : tr.nextElementSibling;
        if (sib) { const cs = [...sib.children].filter(editable); target = dir === 'prev' ? cs[cs.length - 1] : cs[0]; }
      }
    }
    if (target) startEdit(target);
  }

  async function startEdit(td) {
    if (!td || td.dataset.editing || !editable(td)) return;
    const c = byKey.get(td.dataset.col), r = rowOf.get(td.parentElement), ed = c.edit, type = ed.type || 'text';
    td.dataset.editing = '1'; td.classList.add('editing');
    const orig = ed.getValue ? ed.getValue(r) : val(c, r);
    let input, done = false, busy = false, picker = null;
    const end = (refocus = false) => {
      done = true; delete td.dataset.editing; td.classList.remove('editing');
      if (picker) picker.close();
      fillCell(td, c, r);
      if (refocus) td.focus();
    };

    if (type === 'select') {
      td.replaceChildren(el('span', { class: 'muted small' }, '…'));
      let opts = [];
      try { opts = typeof ed.options === 'function' ? await ed.options(r) : (ed.options || []); } catch (e) { toast(friendlyError(e), 'error'); end(); return; }
      if (done) return;
      input = el('select', { class: 'cell-input', 'aria-label': c.title }, opts.map((o) => el('option', { value: o.value, selected: String(o.value) === String(orig ?? '') }, o.label)));
      input.value = String(orig ?? '');
    } else if (type === 'textarea') {
      input = el('textarea', { class: 'cell-input', rows: 2, 'aria-label': c.title });
      input.value = orig ?? '';
      const fit = () => { input.style.height = 'auto'; input.style.height = Math.min(220, input.scrollHeight + 2) + 'px'; };
      input.addEventListener('input', fit);
      setTimeout(fit, 0);
    } else {
      input = el('input', { type: 'text', class: 'cell-input' + (type === 'text' ? '' : ' ltr'), autocomplete: 'off', 'aria-label': c.title });
      if (type === 'date' || type === 'time' || ed.num) input.setAttribute('data-kind', 'num');
      input.value = type === 'date' ? (orig ? formatDate(orig) : '') : (orig ?? '');
    }
    td.replaceChildren(input);
    input.focus();
    if (input.select && type !== 'select') input.select();
    if (type === 'select') { try { input.showPicker?.(); } catch { /* not supported */ } }
    if (type === 'date') { picker = attachDatePicker(input); input.dispatchEvent(new MouseEvent('click', { bubbles: true })); }

    function parse() {
      const raw = input.value;
      if (type === 'select') return { ok: true, value: raw };
      if (type === 'date') {
        if (!raw.trim()) return ed.required ? { ok: false, error: 'تاریخ را وارد کنید.' } : { ok: true, value: null };
        const p = parseDateInput(raw);
        return p.ok ? { ok: true, value: p.iso } : { ok: false, error: p.error };
      }
      if (type === 'time') { const p = parseTimeInput(raw); return p.ok ? { ok: true, value: p.text } : { ok: false, error: p.error }; }
      const v = raw.trim();
      if (!v && ed.required) return { ok: false, error: 'این مقدار نمی‌تواند خالی باشد.' };
      return { ok: true, value: v };
    }
    const same = (v) => (type === 'date' ? v === (orig || null) : String(v ?? '') === String(orig ?? '').trim());

    async function commit(dir, lenient = false) {
      if (done || busy) return;
      const p = parse();
      if (!p.ok) {
        toast(p.error, 'error', 3500);
        if (lenient) { end(); return; }          // leaving the cell with an invalid value: restore the old one
        input.classList.add('invalid'); input.focus(); return;
      }
      if (same(p.value)) { end(true); if (dir) moveFrom(td, dir); return; }
      busy = true; input.disabled = true;
      try {
        const patch = await ed.save(r, p.value);
        Object.assign(r, patch || {});
        end(true); refreshRow(r);
        toast('ذخیره شد.', 'ok', 1500);
      } catch (e) {
        console.error(e);
        toast(e.userMessage || friendlyError(e), 'error', 6000);
        end(true);                               // old value is restored
      }
      if (dir) moveFrom(td, dir);
    }

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!done) end(true); }
      else if (e.key === 'Enter' && !(type === 'textarea' && e.shiftKey)) { e.preventDefault(); commit('down'); }
      else if (e.key === 'Tab') { e.preventDefault(); commit(e.shiftKey ? 'prev' : 'next'); }
    });
    if (type === 'select') input.addEventListener('change', () => commit(null));
    if (type === 'date') input.addEventListener('change', () => commit(null, true));   // picked from the calendar
    input.addEventListener('blur', () => setTimeout(() => {
      if (done || busy) return;
      if (type === 'date' && document.querySelector('.cal-pop')) return;              // calendar is open: wait for the pick
      if (document.activeElement === input) return;
      commit(null, true);
    }, 120));
  }

  tbody.addEventListener('click', (e) => {
    const td = e.target.closest && e.target.closest('td');
    if (!td || !tbody.contains(td) || (e.target.closest('a,button,select,input,textarea,label'))) return;
    const r = rowOf.get(td.parentElement);
    if (!r) return;
    if (editable(td)) { startEdit(td); return; }
    if (onRowClick) onRowClick(r);
  });
  tbody.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'TD' && (e.key === 'Enter' || e.key === 'F2') && editable(e.target)) { e.preventDefault(); startEdit(e.target); }
  });

  // ---------- toolbar, export, settings dialog
  function exportXlsx() {
    const cols = visible().filter((c) => !c.noExport);
    const out = [cols.map((c) => c.title), ...processed().map((r) => cols.map((c) => (c.exportValue ? c.exportValue(r) : txt(c, r))))];
    downloadBlob(makeXlsx([{ name: title || id, rows: out, widths: cols.map((c) => Math.max(10, Math.round(widthOf(c) / 7))) }]), `${exportName || id}-${todayTehran()}.xlsx`);
    toast(`فایل اکسل (${out.length - 1} ردیف) دانلود شد.`, 'ok');
  }

  function clearAllFilters() {
    for (const k of Object.keys(colSel)) delete colSel[k];
    quick = ''; chipKey = null; search.value = ''; page = 0;
    saveFilters(); dirty(); drawHead(); drawBody();
  }

  function openGear() {
    const list = el('div', { class: 'gear-list' });
    const ib = (name, label, fn, dis) => { const b = el('button', { type: 'button', class: 'icon-btn', 'aria-label': label, disabled: dis }, icon(name, 16)); b.addEventListener('click', fn); return b; };
    function drawList() {
      clear(list);
      const hidden = new Set(P().hidden ?? defaultHidden()), keys = orderedKeys();
      keys.forEach((k, i) => {
        const c = byKey.get(k);
        const cb = el('input', { type: 'checkbox', checked: !hidden.has(k), 'aria-label': 'نمایش ستون ' + c.title });
        cb.addEventListener('change', () => { const h = new Set(P().hidden ?? defaultHidden()); if (cb.checked) h.delete(k); else h.add(k); save({ hidden: [...h] }); drawHead(); drawBody(); });
        const mv = (d) => () => { const ks = orderedKeys(); [ks[i], ks[i + d]] = [ks[i + d], ks[i]]; save({ order: ks }); drawList(); drawHead(); drawBody(); };
        list.append(el('label', { class: 'gear-row' }, cb, el('span', { class: 'grow' }, c.title), ib('up', 'انتقال به بالا', mv(-1), i === 0), ib('down', 'انتقال به پایین', mv(1), i === keys.length - 1)));
      });
    }
    drawList();
    const mkSel = (opts, cur, fn) => { const s = el('select', {}, opts.map(([v, l]) => el('option', { value: v, selected: String(v) === String(cur) }, l))); s.addEventListener('change', () => fn(s.value)); return s; };
    const sizeSel = mkSel([[25, '۲۵'], [50, '۵۰'], [100, '۱۰۰'], [200, '۲۰۰']], size(), (v) => { save({ pageSize: Number(v) }); page = 0; drawBody(); });
    const denSel = mkSel([['comfortable', 'راحت'], ['compact', 'فشرده']], P().density || 'comfortable', (v) => { save({ density: v }); drawHead(); });
    const reset = el('button', { type: 'button' }, 'بازنشانی به حالت پیش‌فرض');
    reset.addEventListener('click', () => {
      setPref(prefKey, {}); sort = defaultSort; quick = ''; chipKey = null; search.value = '';
      for (const k of Object.keys(colSel)) delete colSel[k];
      page = 0; dirty(); drawList(); drawHead(); drawBody(); toast('تنظیمات جدول بازنشانی شد.', 'ok');
    });
    const body = el('div', { class: 'dform' },
      el('p', { class: 'muted small' }, 'این تنظیمات (و مرتب‌سازی و فیلترها) فقط برای شما ذخیره می‌شود و روی بقیه کاربران اثری ندارد. عرض ستون‌ها را با کشیدن لبهٔ سرستون عوض کنید.'),
      el('h3', {}, 'ستون‌ها'), list,
      el('div', { class: 'grid2' }, el('div', { class: 'field' }, el('label', {}, 'تعداد ردیف در هر صفحه'), sizeSel), el('div', { class: 'field' }, el('label', {}, 'تراکم ردیف‌ها'), denSel)),
      el('div', { class: 'actions top-gap' }, reset));
    openDialog('تنظیمات جدول' + (title ? ' — ' + title : ''), body);
  }

  const tbtn = (name, label, fn, cls = 'btn ghost') => { const b = el('button', { type: 'button', class: cls, title: label, 'aria-label': label }, icon(name, 17), el('span', { class: 'btn-label' }, label)); b.addEventListener('click', fn); return b; };
  const search = el('input', { type: 'search', placeholder: 'جستجو در جدول…', 'aria-label': 'جستجو در جدول' });
  search.value = quick;
  let searchTimer = null;
  search.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { quick = search.value; page = 0; saveFilters(); dirty(); drawBody(); }, 180); });
  const countEl = el('span', { class: 'dt-count' });
  const clearBtn = el('button', { type: 'button', class: 'btn ghost dt-clear', title: 'برداشتن همهٔ فیلترها و جستجو' }, icon('x', 15), el('span', { class: 'btn-label' }, 'پاک کردن فیلترها'));
  clearBtn.addEventListener('click', clearAllFilters);
  const toolbar = el('div', { class: 'dt-toolbar' },
    el('div', { class: 'dt-search' }, icon('search', 16), search), countEl, clearBtn,
    el('div', { class: 'dt-tools' }, ...actions, onImport ? tbtn('upload', 'ورود از اکسل', onImport) : null, tbtn('download', 'خروجی اکسل', exportXlsx), tbtn('gear', 'تنظیمات جدول', openGear)));
  const root = el('div', { class: 'dt-root' }, chipBar, toolbar, el('div', { class: 'table-wrap' }, table), foot);
  drawHead(); drawBody();
  return { root, setRows(r) { data = r; dirty(); drawBody(); }, refresh() { dirty(); drawHead(); drawBody(); }, getRows: processed };
}
