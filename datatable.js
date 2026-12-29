import { el, clear, openDialog, toast, friendlyError, pager } from './ui.js';
import { icon } from './icons.js';
import { normFa } from './normalize.js';
import { getPref, setPref } from './prefs.js';
import { api } from './api.js';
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
// column: { key, title, value(row), text?(row), render?(row, ctx), width?, cls?, noSort?, noFilter?, noExport?, hiddenByDefault?, alwaysExport?,
//           edit?: { type: 'text'|'textarea'|'date'|'time'|'select', getValue?(row), options?(row), required?, num?, canEdit?(row), save(row, value) -> patch } }
// chip: { key, label, cls?, test(row) }
const NUM_W = 52, SEL_W = 42;
const EMPTY = '(خالی)';
const COLL = new Intl.Collator('fa');
const COLL_NUM = new Intl.Collator('fa', { numeric: true });
const cmpText = (a, b) => (a === '' ? 1 : b === '' ? -1 : COLL_NUM.compare(String(a), String(b)));

export function dataTable({ id, title = '', columns, rows = [], actions = [], onImport = null, importItems = [], onRefresh = null, onBulk = null, bulkActions = [], onRowClick = null, rowClass = null, chips = [], emptyText = 'موردی وجود ندارد.', defaultSort = null, exportName = null }) {
  let data = rows, page = 0;
  const prefKey = 'table:' + id;
  const P = () => getPref(prefKey, {}) || {};
  const save = (patch) => setPref(prefKey, { ...P(), ...patch });
  const byKey = new Map(columns.map((c) => [c.key, c]));
  // Bulk edit: tick rows (one by one, shift+click for a range, or the header box = every row of the current filter, all pages),
  // then "ویرایش گروهی" sets one column to one value on all ticked rows. Needs column.bulk and the table option onBulk(rows, dbPatch).
  const canBulkEdit = !!onBulk && columns.some((c) => c.bulk);
  const bulkOn = canBulkEdit || bulkActions.length > 0;     // bulkActions: [{ label, icon?, run(rows) }] extra buttons for the ticked rows
  const sel = new Set();                              // ids of ticked rows (always a subset of the rows that pass the filter)
  let headCb = null, lastIdx = -1, curSlice = [];
  const leadCells = bulkOn ? 2 : 1, leadW = () => NUM_W + (bulkOn ? SEL_W : 0);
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
    for (const k of Object.keys(colSel)) {
      if (k === skipKey) continue;
      const c = byKey.get(k), set = colSel[k];
      if (c.values) { const vs = c.values(r); if (!(vs.length ? vs.some((v) => set.has(v)) : set.has(''))) return false; }   // multi-value column: any of its values may match
      else if (!set.has(txt(c, r))) return false;
    }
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
    for (const r of data) {
      if (!passes(r, c.key, qn)) continue;
      const vs = c.values ? (c.values(r).length ? c.values(r) : ['']) : [txt(c, r)];
      for (const v of vs) counts.set(v, (counts.get(v) || 0) + 1);
    }
    // c.filterSort === 'desc' lists the values from big to small (e.g. newest dates first); empty values stay last
    const values = [...counts.keys()].sort(c.filterSort === 'desc' ? (a, b) => (a === '' ? 1 : b === '' ? -1 : cmpText(b, a)) : cmpText);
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
    const setTotal = () => { table.style.width = leadW() + cols.reduce((n, c) => n + live[c.key], 0) + 'px'; };
    setTotal();
    const tr = el('tr');
    if (bulkOn) {
      const sth = el('th', { class: 'sel-th' });
      sth.style.width = SEL_W + 'px';
      headCb = el('input', { type: 'checkbox', 'aria-label': 'انتخاب همهٔ ردیف‌های نتیجه (همهٔ صفحه‌ها)', title: 'انتخاب همهٔ ردیف‌های نتیجه (همهٔ صفحه‌ها)' });
      headCb.addEventListener('click', () => toggleAll(headCb.checked));
      sth.append(headCb); tr.append(sth);
    }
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
    tr.className = [rowClass ? rowClass(r) : '', onRowClick ? 'clickable' : '', sel.has(r.id) ? 'selected' : ''].filter(Boolean).join(' ');
  }
  // Re-renders one row in place after an edit (cells that are currently being edited are left alone).
  function refreshRow(r) {
    rowText.delete(r);
    const tr = trOf.get(r);
    if (!tr) return;
    const cols = visible();
    [...tr.children].slice(leadCells).forEach((td, i) => { if (!td.dataset.editing && cols[i]) fillCell(td, cols[i], r); });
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
    curSlice = slice; lastIdx = -1;
    if (sel.size) { const ids = new Set(rowsAll.map((r) => r.id)); for (const id of [...sel]) if (!ids.has(id)) sel.delete(id); }   // rows hidden by a filter lose their tick
    if (!rowsAll.length) tbody.append(el('tr', {}, el('td', { colspan: cols.length + leadCells, class: 'dt-empty' }, data.length ? 'موردی با این فیلتر پیدا نشد.' : emptyText)));
    slice.forEach((r, i) => {
      const tr = el('tr');
      rowOf.set(tr, r); trOf.set(r, tr);
      if (bulkOn) {
        const cb = el('input', { type: 'checkbox', class: 'sel-cb', 'aria-label': 'انتخاب ردیف', checked: sel.has(r.id) });
        cb.addEventListener('click', (e) => {
          e.stopPropagation();
          const set = (row) => { if (cb.checked) sel.add(row.id); else sel.delete(row.id); };
          if (e.shiftKey && lastIdx >= 0 && lastIdx !== i) { for (let k = Math.min(lastIdx, i); k <= Math.max(lastIdx, i); k++) set(curSlice[k]); } else set(r);
          lastIdx = i; paintSel(); drawSelBar();
        });
        tr.append(el('td', { class: 'sel-cell' }, cb));
      }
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
    paintSel(); drawSelBar();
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

  tbody.addEventListener('dblclick', (e) => {
    const td = e.target.closest?.('.phone-btn')?.closest('td');
    if (td && editable(td)) startEdit(td);
  });
  tbody.addEventListener('click', (e) => {
    const td = e.target.closest && e.target.closest('td');
    if (!td || !tbody.contains(td) || (e.target.closest('a,button,select,input,textarea,label'))) return;
    if (td.classList.contains('sel-cell')) { td.querySelector('input')?.click(); return; }
    const r = rowOf.get(td.parentElement);
    if (!r) return;
    if (editable(td)) { startEdit(td); return; }
    if (onRowClick) onRowClick(r);
  });
  tbody.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'TD' && (e.key === 'Enter' || e.key === 'F2') && editable(e.target)) { e.preventDefault(); startEdit(e.target); }
  });

  // ---------- bulk selection + bulk edit
  function paintSel() {
    if (!bulkOn) return;
    for (const [r, tr] of trOf) {
      const on = sel.has(r.id), cb = tr.querySelector('.sel-cb');
      if (cb) cb.checked = on;
      tr.classList.toggle('selected', on);
    }
    if (headCb) { const total = processed().length; headCb.checked = total > 0 && sel.size === total; headCb.indeterminate = sel.size > 0 && sel.size < total; }
  }
  function toggleAll(on) {
    for (const r of processed()) { if (on) sel.add(r.id); else sel.delete(r.id); }
    paintSel(); drawSelBar();
  }
  const selBar = el('div', { class: 'dt-selbar', hidden: true, role: 'region', 'aria-label': 'ردیف‌های انتخاب‌شده' });
  function drawSelBar() {
    if (!bulkOn) return;
    selBar.hidden = sel.size === 0;
    if (!sel.size) return;
    clear(selBar);
    const total = processed().length;
    const btn = (cls, ic, label, fn) => { const b = el('button', { type: 'button', class: 'btn ' + cls }, ic ? icon(ic, 16) : null, label); b.addEventListener('click', fn); return b; };
    selBar.append(el('b', {}, `${sel.size} ردیف انتخاب شده`));
    if (sel.size < total) selBar.append(btn('ghost', null, `انتخاب همهٔ ${total} ردیف نتیجه`, () => toggleAll(true)));
    if (canBulkEdit) selBar.append(btn('primary', 'edit', 'ویرایش گروهی', openBulk));
    for (const a of bulkActions) selBar.append(btn('', a.icon || null, a.label, () => a.run(processed().filter((r) => sel.has(r.id)))));
    selBar.append(btn('ghost', 'x', 'لغو انتخاب', () => { sel.clear(); paintSel(); drawSelBar(); }));
  }

  function openBulk() {
    const fields = columns.filter((c) => c.bulk);
    const targets = processed().filter((r) => sel.has(r.id));
    if (!targets.length) return;
    const fieldSel = el('select', { 'aria-label': 'ستونی که ویرایش می‌شود' }, fields.map((c) => el('option', { value: c.key }, c.title)));
    const host = el('div', { class: 'field' });
    const err = el('div', { class: 'form-error error', role: 'alert' });
    const ok = el('button', { type: 'submit', class: 'primary' }, `اعمال روی ${targets.length} ردیف`);
    let read = () => ({ ok: true, value: '' }), picker = null;
    function drawValue() {
      const b = byKey.get(fieldSel.value).bulk, type = b.type || 'text';
      if (picker) { picker.close(); picker = null; }
      clear(host); err.textContent = '';
      let input;
      if (type === 'select') {
        const opts = typeof b.options === 'function' ? b.options() : (b.options || []);
        input = el('select', { 'aria-label': 'مقدار جدید' }, opts.map((o) => el('option', { value: o.value }, o.label)));
        read = () => ({ ok: true, value: input.value });
      } else if (type === 'date') {
        input = el('input', { type: 'text', class: 'ltr', autocomplete: 'off', 'data-kind': 'num', placeholder: 'مثلاً 1405/09/10', 'aria-label': 'مقدار جدید' });
        picker = attachDatePicker(input);
        read = () => { if (!input.value.trim()) return { ok: false, error: 'تاریخ را وارد کنید.' }; const p = parseDateInput(input.value); return p.ok && p.iso ? { ok: true, value: p.iso } : { ok: false, error: p.error || 'تاریخ معتبر نیست.' }; };
      } else if (type === 'time') {
        input = el('input', { type: 'text', class: 'ltr', autocomplete: 'off', 'data-kind': 'num', placeholder: 'مثلاً 10:30', 'aria-label': 'مقدار جدید' });
        read = () => { const p = parseTimeInput(input.value); return p.ok ? { ok: true, value: p.text } : { ok: false, error: p.error || 'ساعت معتبر نیست.' }; };
      } else {
        input = type === 'textarea' ? el('textarea', { rows: 3, 'aria-label': 'مقدار جدید' }) : el('input', { type: 'text', autocomplete: 'off', 'aria-label': 'مقدار جدید' });
        read = () => ({ ok: true, value: input.value.trim() });
      }
      host.append(el('label', {}, 'مقدار جدید'), input, b.hint ? el('div', { class: 'muted small' }, b.hint) : null);
      input.focus();
    }
    fieldSel.addEventListener('change', drawValue);
    const form = el('form', { class: 'dform', novalidate: true },
      el('p', { class: 'muted' }, `ستون و مقدار جدید را انتخاب کنید؛ روی ${targets.length} ردیف انتخاب‌شده اعمال می‌شود.`),
      el('div', { class: 'field' }, el('label', {}, 'ستون'), fieldSel), host, err, el('div', { class: 'actions' }, ok));
    const { close } = openDialog(`ویرایش گروهی — ${targets.length} ردیف`, form);
    drawValue();
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.textContent = '';
      const p = read();
      if (!p.ok) { err.textContent = p.error; return; }
      const { db, local } = byKey.get(fieldSel.value).bulk.apply(p.value);
      ok.disabled = true;
      try {
        await onBulk(targets, db);
        const b = byKey.get(fieldSel.value).bulk;
        const note = b.note ? b.note(targets, p.value) : '';                       // computed before the rows change
        for (const r of targets) { Object.assign(r, typeof local === 'function' ? local(r) : local); rowText.delete(r); refreshRow(r); }
        if (picker) picker.close();
        close();
        toast(`${targets.length} ردیف ویرایش شد.`, 'ok');
        if (note) toast(note, 'info', 8000);
      } catch (ex) { console.error(ex); err.textContent = ex.userMessage || friendlyError(ex); ok.disabled = false; }
    });
  }

  // ---------- toolbar, export, settings dialog
  function exportXlsx() {
    const shown = visible();
    const cols = [...shown, ...columns.filter((c) => c.alwaysExport && !shown.includes(c))].filter((c) => !c.noExport);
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

  // Refresh icon: re-reads the data of THIS table only (the page, your filters, sort and selection stay as they are).
  async function doRefresh() {
    refreshBtn.disabled = true; refreshBtn.classList.add('spinning');
    try { api.clearCache(); await onRefresh(); toast('اطلاعات جدول بروز شد.', 'ok', 1500); }
    catch (e) { console.error(e); toast(friendlyError(e), 'error'); }
    finally { refreshBtn.disabled = false; refreshBtn.classList.remove('spinning'); }
  }
  const tbtn = (name, label, fn, cls = 'btn ghost') => { const b = el('button', { type: 'button', class: cls, title: label, 'aria-label': label }, icon(name, 17), el('span', { class: 'btn-label' }, label)); b.addEventListener('click', fn); return b; };
  const refreshBtn = onRefresh ? tbtn('refresh', 'بروزرسانی اطلاعات جدول', doRefresh) : null;
  if (refreshBtn) refreshBtn.classList.add('icon-only');

  // Import / export: ONE icon; its menu lists every import and export option.
  let ioPop = null, ioOff = null;
  function closeIo() { if (!ioPop) return; ioPop.remove(); ioPop = null; document.removeEventListener('mousedown', ioOff, true); }
  function openIo(btn) {
    if (ioPop) { closeIo(); return; }
    const items = [];
    if (onImport) items.push({ ic: 'upload', label: 'ورود از اکسل', run: onImport });
    for (const it of importItems) items.push({ ic: it.icon || 'upload', label: it.label, run: it.run });
    items.push({ ic: 'download', label: 'خروجی اکسل', run: exportXlsx });
    ioPop = el('div', { class: 'pop-menu', role: 'menu' }, ...items.map((it) => {
      const b = el('button', { type: 'button', class: 'pop-item', role: 'menuitem' }, icon(it.ic, 18), el('span', {}, it.label));
      b.addEventListener('click', () => { closeIo(); it.run(); });
      return b;
    }));
    ioPop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeIo(); btn.focus(); } });
    (btn.closest('dialog') || document.body).append(ioPop);
    const r = btn.getBoundingClientRect(), w = ioPop.offsetWidth || 190, h = ioPop.offsetHeight || 120;
    ioPop.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    ioPop.style.top = (r.bottom + 4 + h > innerHeight - 8 && r.top - h - 4 > 8 ? r.top - h - 4 : r.bottom + 4) + 'px';
    ioOff = (e) => { if (ioPop && !ioPop.contains(e.target) && !btn.contains(e.target)) closeIo(); };
    document.addEventListener('mousedown', ioOff, true);
    ioPop.firstChild && ioPop.firstChild.focus();
  }
  const ioBtn = tbtn('updown', 'ورود و خروج اطلاعات (اکسل)', () => openIo(ioBtn));
  ioBtn.classList.add('icon-only'); ioBtn.setAttribute('aria-haspopup', 'menu');
  const gearBtn = tbtn('gear', 'تنظیمات جدول', openGear);
  gearBtn.classList.add('icon-only');
  const search = el('input', { type: 'search', placeholder: 'جستجو در جدول…', 'aria-label': 'جستجو در جدول' });
  search.value = quick;
  let searchTimer = null;
  search.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { quick = search.value; page = 0; saveFilters(); dirty(); drawBody(); }, 180); });
  const countEl = el('span', { class: 'dt-count' });
  const clearBtn = el('button', { type: 'button', class: 'btn ghost dt-clear', title: 'برداشتن همهٔ فیلترها و جستجو' }, icon('x', 15), el('span', { class: 'btn-label' }, 'پاک کردن فیلترها'));
  clearBtn.addEventListener('click', clearAllFilters);
  const toolbar = el('div', { class: 'dt-toolbar' },
    el('div', { class: 'dt-search' }, icon('search', 16), search), countEl, clearBtn,
    el('div', { class: 'dt-tools' }, ...actions, refreshBtn, ioBtn, gearBtn));
  const root = el('div', { class: 'dt-root' }, chipBar, toolbar, selBar, el('div', { class: 'table-wrap' }, table), foot);
  drawHead(); drawBody();
  return { root, setRows(r) { data = r; dirty(); drawBody(); }, refresh() { dirty(); drawHead(); drawBody(); }, getRows: processed };
}
