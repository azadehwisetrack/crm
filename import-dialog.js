import { el, clear, openDialog } from './ui.js';
import { icon } from './icons.js';
import { readTable } from './xlsx-read.js';
import { makeXlsx } from './xlsx-write.js';
import { downloadBlob } from './export.js';
import { IMPORT_DEFS, validateRows, insertItems, templateRows } from './import-defs.js';
import { resetLists, resetAccounts } from './lists.js';
import { todayTehran } from './jalali.js';

const MAX_SHOWN = 100;

// "Import from Excel" dialog: pick a file (.xlsx / .xls / .csv) -> every row is checked -> valid rows are imported,
// invalid rows are listed with row number, column and a clear reason (also downloadable as an Excel report).
export function openImportDialog(defKey, { onDone } = {}) {
  const base = IMPORT_DEFS[defKey];
  let def = base;                                   // or base.updateMode when "update existing" is ticked
  const file = el('input', { type: 'file', accept: '.xlsx,.xlsm,.xls,.csv,.txt', 'aria-label': 'انتخاب فایل اکسل' });
  const tpl = el('button', { type: 'button', class: 'btn' }, icon('download', 16), 'دانلود قالب نمونه');
  tpl.addEventListener('click', () => downloadBlob(makeXlsx([{ name: def.title, rows: templateRows(def), widths: def.columns.map(() => 22) }]), `template-${def.key}.xlsx`));
  const info = el('p', { class: 'muted' }, 'فایل اکسل (xlsx، xls، همهٔ نسخه‌های آفیس) یا CSV. ستون‌ها را با «قالب نمونه» هم‌نام کنید. ردیف‌های درست وارد می‌شوند و ردیف‌های دارای خطا با دلیل نمایش داده می‌شوند.');
  const cols = el('p', { class: 'small' });
  const drawCols = () => cols.replaceChildren('ستون‌ها: ', def.columns.map((c) => c.title + (c.required ? ' *' : '')).join('، '));
  drawCols();
  const upd = base.updateMode ? el('input', { type: 'checkbox' }) : null;
  const updBox = upd ? el('div', {}, el('label', {}, upd, ' به‌روزرسانی اکانت‌های موجود'),
    el('p', { class: 'muted small' }, 'اکانت با «کد اکانت» و اگر خالی باشد با «عنوان» پیدا می‌شود. فقط خانه‌های پر جایگزین می‌شوند، تگ‌ها اضافه می‌شوند و اکانت جدیدی ساخته نمی‌شود.')) : null;
  const out = el('div', { 'aria-live': 'polite' });
  const body = el('div', { class: 'dform import' }, info, updBox, cols, el('div', { class: 'actions' }, tpl), el('div', { class: 'field' }, el('label', {}, 'فایل'), file), out);
  openDialog('ورود از اکسل — ' + def.title, body);
  let ctx = null, items = [], errors = [], total = 0;

  const report = (errs) => {
    const b = el('button', { type: 'button', class: 'btn' }, icon('download', 16), 'دانلود گزارش خطاها (اکسل)');
    b.addEventListener('click', () => downloadBlob(makeXlsx([{ name: 'خطاها', rows: [['ردیف در فایل', 'ستون', 'مقدار', 'توضیح'], ...errs.map((e) => [e.row, e.column, e.value, e.message])], widths: [14, 18, 24, 90] }]), `errors-${defKey}-${todayTehran()}.xlsx`));
    return b;
  };
  const errTable = (errs) => (errs.length ? el('div', { class: 'table-wrap' }, el('table', { class: 'err-table' },
    el('thead', {}, el('tr', {}, ['ردیف', 'ستون', 'مقدار', 'توضیح'].map((h) => el('th', {}, h)))),
    el('tbody', {}, errs.slice(0, MAX_SHOWN).map((e) => el('tr', {}, el('td', {}, String(e.row)), el('td', {}, e.column || '—'), el('td', { class: 'note' }, e.value || '—'), el('td', { class: 'note' }, e.message)))))) : null);

  function showPreview() {
    clear(out);
    const bad = new Set(errors.map((e) => e.row)).size;
    out.append(el('div', { class: 'import-summary' }, `${total} ردیف خوانده شد: `, el('b', { class: 'ok-text' }, `${items.length} ردیف درست`), ' و ', el('b', { class: bad ? 'err-text' : '' }, `${bad} ردیف دارای خطا`), '.'));
    if (errors.length) {
      out.append(el('h3', {}, 'خطاها'), errTable(errors));
      if (errors.length > MAX_SHOWN) out.append(el('p', { class: 'muted small' }, `فقط ${MAX_SHOWN} خطای اول نمایش داده شد؛ همه در گزارش اکسل هست.`));
      out.append(el('div', { class: 'actions top-gap' }, report(errors)));
    }
    const go = el('button', { type: 'button', class: 'primary', disabled: !items.length }, icon('upload', 16), def === base ? `ورود ${items.length} ردیف درست` : `به‌روزرسانی ${items.length} اکانت`);
    go.addEventListener('click', async () => {
      go.disabled = true; file.disabled = true; if (upd) upd.disabled = true;
      const prog = el('p', { class: 'muted' }, 'در حال ورود اطلاعات…'); out.append(prog);
      const res = await insertItems(def, items, ctx, (d, t) => { prog.textContent = `در حال ورود اطلاعات… ${d} از ${t}`; });
      resetLists(); resetAccounts();
      const all = [...errors, ...res.errors].sort((a, b) => (Number(a.row) || 0) - (Number(b.row) || 0));
      clear(out);
      out.append(el('div', { class: 'import-summary' }, el('b', { class: 'ok-text' }, def === base ? `${res.inserted} ردیف با موفقیت وارد شد.` : `${res.inserted} اکانت به‌روز شد.`), all.length ? el('span', {}, ` ${new Set(all.map((e) => e.row)).size} ردیف انجام نشد:`) : ''));
      if (all.length) out.append(errTable(all), el('div', { class: 'actions top-gap' }, report(all)));
      if (onDone) onDone();
    });
    out.append(el('div', { class: 'actions top-gap' }, go));
  }

  const readFile = async () => {
    const f = file.files && file.files[0];
    if (!f) return;
    clear(out); out.append(el('p', { class: 'muted' }, 'در حال خواندن فایل…'));
    try {
      const wb = await readTable(await f.arrayBuffer());
      const sheet = wb.sheets.find((s) => s.rows.length > 1) || wb.sheets[0];
      if (!sheet) throw new Error('فایل خالی است.');
      ctx = await def.context();
      ({ items, errors, total } = validateRows(sheet.rows, def, ctx));
      showPreview();
    } catch (e) { console.error(e); clear(out); out.append(el('p', { class: 'error' }, 'فایل خوانده نشد: ' + (e.userMessage || e.message || 'ساختار فایل معتبر نیست.'))); }
  };
  file.addEventListener('change', readFile);
  // switching the mode re-checks the chosen file with the other rules
  if (upd) upd.addEventListener('change', () => { def = upd.checked ? base.updateMode : base; drawCols(); clear(out); items = []; errors = []; readFile(); });
}
