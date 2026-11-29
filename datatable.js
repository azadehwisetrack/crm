import { el, clear, openDialog, toast, pager } from './ui.js';
import { icon } from './icons.js';
import { normFa } from './normalize.js';
import { getPref, setPref } from './prefs.js';
import { makeXlsx } from './xlsx-write.js';
import { downloadBlob } from './export.js';
import { todayTehran } from './jalali.js';

// Shared table used everywhere: click a header to sort (click again to reverse), per-column filters, quick search,
// Excel export, optional Excel import, and a gear dialog (visible columns, order, page size, density, saved per user).
// Column widths are dragged on the header edge and saved per user too.
// column: { key, title, value(row), text?(row), render?(row), width?, cls?, noSort?, noFilter?, noExport?, hiddenByDefault? }
export function dataTable({ id, title = '', columns, rows = [], actions = [], onImport = null, onRowClick = null, rowClass = null, emptyText = 'موردی وجود ندارد.', defaultSort = null, exportName = null }) {
  let data = rows, page = 0, quick = '', filters = {}, showFilters = false;
  const prefKey = 'table:' + id;
  const P = () => getPref(prefKey, {}) || {};
  const save = (patch) => setPref(prefKey, { ...P(), ...patch });
  const byKey = new Map(columns.map((c) => [c.key, c]));
  let sort = P().sort || defaultSort;
  const size = () => P().pageSize || 50;
  const val = (c, r) => (c.value ? c.value(r) : '');
  const txt = (c, r) => (c.text ? c.text(r) : (val(c, r) == null ? '' : String(val(c, r))));
  const defaultHidden = () => columns.filter((c) => c.hiddenByDefault).map((c) => c.key);
  const orderedKeys = () => { const o = (P().order || []).filter((k) => byKey.has(k)); return [...o, ...columns.map((c) => c.key).filter((k) => !o.includes(k))]; };
  const visible = () => { const h = new Set(P().hidden ?? defaultHidden()); return orderedKeys().filter((k) => !h.has(k)).map((k) => byKey.get(k)); };
  const widthOf = (c) => (P().widths || {})[c.key] || c.width || 150;

  function processed() {
    const q = normFa(quick);
    let out = data.filter((r) => {
      if (q && !columns.some((c) => normFa(txt(c, r)).includes(q))) return false;
      return Object.entries(filters).every(([k, v]) => !v || normFa(txt(byKey.get(k), r)).includes(normFa(v)));
    });
    if (sort && byKey.has(sort.key)) {
      const c = byKey.get(sort.key), dir = sort.dir === 'desc' ? -1 : 1;
      out = [...out].sort((a, b) => {
        const x = val(c, a), y = val(c, b), nx = x == null || x === '', ny = y == null || y === '';
        if (nx || ny) return nx && ny ? 0 : nx ? 1 : -1;
        if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
        return String(x).localeCompare(String(y), 'fa') * dir;
      });
    }
    return out;
  }

  const thead = el('thead'), tbody = el('tbody');
  const table = el('table', { class: 'dt' }, thead, tbody);
  const foot = el('div', { class: 'dt-foot' });

  function drawHead() {
    const cols = visible();
    clear(thead);
    table.className = 'dt' + (P().density === 'compact' ? ' dense' : '');
    const live = {}; cols.forEach((c) => { live[c.key] = widthOf(c); });
    const setTotal = () => { table.style.width = cols.reduce((n, c) => n + live[c.key], 0) + 'px'; };
    setTotal();
    const tr = el('tr');
    for (const c of cols) {
      const th = el('th', { 'aria-sort': sort && sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none' });
      th.style.width = live[c.key] + 'px';
      if (c.noSort) th.append(el('span', { class: 'th-label' }, c.title));
      else {
        const b = el('button', { type: 'button', class: 'th-btn', title: 'مرتب‌سازی' }, el('span', {}, c.title),
          icon(sort && sort.key === c.key ? (sort.dir === 'asc' ? 'up' : 'down') : 'sort', 14));
        b.addEventListener('click', () => { sort = sort && sort.key === c.key ? { key: c.key, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: 'asc' }; save({ sort }); page = 0; drawHead(); drawBody(); });
        th.append(b);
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
    if (showFilters) {
      const fr = el('tr', { class: 'filter-row' });
      for (const c of cols) {
        const th = el('th');
        if (!c.noFilter) {
          const i = el('input', { type: 'search', placeholder: 'فیلتر…', 'aria-label': 'فیلتر ' + c.title, value: filters[c.key] || '' });
          i.addEventListener('input', () => { filters[c.key] = i.value; page = 0; drawBody(); });
          th.append(i);
        }
        fr.append(th);
      }
      thead.append(fr);
    }
  }

  function drawBody() {
    const cols = visible(), rowsAll = processed();
    clear(tbody);
    const slice = rowsAll.slice(page * size(), (page + 1) * size());
    if (!rowsAll.length) tbody.append(el('tr', {}, el('td', { colspan: cols.length || 1, class: 'dt-empty' }, data.length ? 'موردی با این فیلتر پیدا نشد.' : emptyText)));
    for (const r of slice) {
      const cls = [rowClass ? rowClass(r) : '', onRowClick ? 'clickable' : ''].filter(Boolean).join(' ');
      const tr = el('tr', { class: cls || null });
      for (const c of cols) { const content = c.render ? c.render(r) : txt(c, r); tr.append(el('td', { class: c.cls || null }, content === '' || content == null ? '—' : content)); }
      if (onRowClick) tr.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('a,button,select,input,textarea,label')) return; onRowClick(r); });
      tbody.append(tr);
    }
    clear(foot);
    foot.append(el('span', { class: 'muted small' }, rowsAll.length === data.length ? `${rowsAll.length} مورد` : `${rowsAll.length} از ${data.length} مورد`));
    const pg = pager(rowsAll.length, page, size(), (n) => { page = n; drawBody(); });
    if (pg) foot.append(pg);
  }

  function exportXlsx() {
    const cols = visible().filter((c) => !c.noExport);
    const out = [cols.map((c) => c.title), ...processed().map((r) => cols.map((c) => (c.exportValue ? c.exportValue(r) : txt(c, r))))];
    downloadBlob(makeXlsx([{ name: title || id, rows: out, widths: cols.map((c) => Math.max(10, Math.round(widthOf(c) / 7))) }]), `${exportName || id}-${todayTehran()}.xlsx`);
    toast(`فایل اکسل (${out.length - 1} ردیف) دانلود شد.`, 'ok');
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
    reset.addEventListener('click', () => { setPref(prefKey, {}); sort = defaultSort; page = 0; drawList(); drawHead(); drawBody(); toast('تنظیمات جدول بازنشانی شد.', 'ok'); });
    const body = el('div', { class: 'dform' },
      el('p', { class: 'muted small' }, 'این تنظیمات فقط برای شما ذخیره می‌شود و روی بقیه کاربران اثری ندارد. عرض ستون‌ها را با کشیدن لبهٔ سرستون عوض کنید.'),
      el('h3', {}, 'ستون‌ها'), list,
      el('div', { class: 'grid2' }, el('div', { class: 'field' }, el('label', {}, 'تعداد ردیف در هر صفحه'), sizeSel), el('div', { class: 'field' }, el('label', {}, 'تراکم ردیف‌ها'), denSel)),
      el('div', { class: 'actions top-gap' }, reset));
    openDialog('تنظیمات جدول' + (title ? ' — ' + title : ''), body);
  }

  const tbtn = (name, label, fn, cls = 'btn ghost') => { const b = el('button', { type: 'button', class: cls, title: label, 'aria-label': label }, icon(name, 17), el('span', { class: 'btn-label' }, label)); b.addEventListener('click', fn); return b; };
  const search = el('input', { type: 'search', placeholder: 'جستجو در جدول…', 'aria-label': 'جستجو در جدول' });
  search.addEventListener('input', () => { quick = search.value; page = 0; drawBody(); });
  const filterBtn = tbtn('filter', 'فیلتر ستون‌ها', () => { showFilters = !showFilters; filterBtn.classList.toggle('on', showFilters); drawHead(); });
  const toolbar = el('div', { class: 'dt-toolbar' },
    el('div', { class: 'dt-search' }, icon('search', 16), search),
    el('div', { class: 'dt-tools' }, ...actions, onImport ? tbtn('upload', 'ورود از اکسل', onImport) : null, tbtn('download', 'خروجی اکسل', exportXlsx), filterBtn, tbtn('gear', 'تنظیمات جدول', openGear)));
  const root = el('div', { class: 'dt-root' }, toolbar, el('div', { class: 'table-wrap' }, table), foot);
  drawHead(); drawBody();
  return { root, setRows(r) { data = r; page = 0; drawBody(); }, refresh() { drawHead(); drawBody(); }, getRows: processed };
}
