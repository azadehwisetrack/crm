import { el, toast, toastError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { loadLists } from './lists.js';
import { dataTable } from './datatable.js';
import { phoneCell } from './phone.js';
import { accountEdit, accountFieldEdit, textBulk, accountFieldBulk } from './edits.js';
import { openAccountDialog } from './dlg-account.js';
import { openImportDialog } from './import-dialog.js';
import { deleteAccount } from './delete-dialogs.js';
import { state } from './auth.js';
import { openGrantDialog } from './account-access.js';
import { openMergeDialog } from './merge-accounts.js';
import { tagsView, openAccountTagsDialog, openBulkTagsDialog } from './tags-ui.js';
import { lastTaskColumns, withLastTask } from './last-task-cols.js';
import { starsEl, starsText } from './stars.js';
import { STAGE_LABELS, STAGE_CHOICES } from './i18n.js';

export async function renderAccounts(view) {
  const add = el('button', { type: 'button', class: 'btn primary' }, icon('plus', 17), el('span', { class: 'btn-label' }, 'اکانت جدید'));
  const lists = await loadLists().catch((e) => { toastError(e); return { fields: [] }; });
  const products = await api.activeProducts().catch(() => []);
  const stageLabel = (s) => STAGE_LABELS[s] || '';
  let tagList = [];                                   // all tags (refreshed by load())
  const tagById = () => new Map(tagList.map((t) => [t.id, t]));
  const noStatus = (m) => Object.assign(new Error(m), { userMessage: m });
  // One column per product with the account's sales status (filter it like any column; it is also in the Excel export; click a cell to change it)
  const productCols = products.map((p) => ({
    key: 'prod_' + p.id, title: p.name, width: 125, value: (a) => stageLabel(a.stages?.[p.id]),
    render: (a) => { const s = a.stages?.[p.id]; return s ? el('span', { class: 'stage-badge stg-' + s.replace(' ', '-') }, stageLabel(s)) : '—'; },
    edit: {
      type: 'select', options: () => STAGE_CHOICES.map((s) => ({ value: s, label: stageLabel(s) })),
      getValue: (a) => (STAGE_CHOICES.includes(a.stages?.[p.id]) ? a.stages[p.id] : ''),
      save: async (a, v) => { if (!v) throw noStatus('وضعیت را انتخاب کنید.'); await api.setProductStatus(a.id, p.id, v); return { stages: { ...(a.stages || {}), [p.id]: v } }; },
    },
  }));
  // Cells are edited in place (click a cell); the arrow button on each row opens the account page.
  const t = dataTable({ onRefresh: () => load(),
    id: 'accounts', title: 'اکانت‌ها', defaultSort: { key: 'name', dir: 'asc' }, emptyText: 'هنوز اکانتی تعریف نشده است.', actions: [add], importItems: [{ label: 'ورود وضعیت محصولات (اکسل)', run: () => openImportDialog('productstatus', { onDone: () => {} }) }],
    onImport: () => openImportDialog('accounts', { onDone: load }),
    onBulk: (rows, patch) => api.bulkUpdateAccounts(rows.map((r) => r.id), patch),
    bulkActions: [{ label: 'تگ‌گذاری گروهی…', icon: 'tag', run: (rows) => openBulkTagsDialog(rows, load) },
      ...(state.profile?.is_admin ? [
        { label: 'سپردن به کاربر…', icon: 'users', run: (rows) => openGrantDialog(rows) },
        // Merge: tick two or more accounts, pick the main one; persons, tasks and tags of the others move to it (admin only)
        { label: 'ادغام اکانت‌ها…', icon: 'copy', run: (rows) => {
          if (rows.length < 2) { toast('برای ادغام حداقل دو اکانت را تیک بزنید.', 'info', 4500); return; }
          openMergeDialog({ accounts: rows.map((r) => ({ id: r.id, name: r.name })), onDone: () => load() });
        } }] : [])],
    columns: [
      { key: 'importance', title: 'ستاره', width: 130, value: (a) => a.importance || 0, text: (a) => starsText(a.importance || 0), filterSort: 'desc',
        render: (a, ctx) => starsEl(a.importance, async (n) => { await api.updateAccount(a.id, { importance: n }); ctx.update({ importance: n }); }),
        bulk: { type: 'select', options: [0, 1, 2, 3, 4, 5].map((n) => ({ value: n, label: starsText(n) })), apply: (v) => ({ db: { importance: Number(v) }, local: { importance: Number(v) } }) } },
      { key: 'name', title: 'عنوان', width: 240, value: (a) => a.name, render: (a) => el('a', { href: '#/account/' + a.id }, a.name), edit: accountEdit('name', { required: true }) },
      { key: 'phone', title: 'تلفن', width: 140, value: (a) => a.landline, render: (a) => (a.landline ? phoneCell(a.landline) : '—'), edit: accountEdit('landline', { num: true }), bulk: textBulk('landline') },
      { key: 'city', title: 'شهر', width: 120, value: (a) => a.city, edit: accountEdit('city'), bulk: textBulk('city') },
      { key: 'district', title: 'منطقه', width: 120, value: (a) => a.district, edit: accountEdit('district'), bulk: textBulk('district') },
      { key: 'address', title: 'آدرس', width: 280, value: (a) => a.address, edit: accountEdit('address', { type: 'textarea' }), bulk: textBulk('address', { type: 'textarea' }) },
      { key: 'field', title: 'حوزه فعالیت', width: 150, value: (a) => a.activity_fields?.name, edit: accountFieldEdit(lists.fields || []), bulk: accountFieldBulk(lists.fields || []) },
      // Hidden by default on screen (show them from the column settings), but always written to the Excel export.
      ...[['latitude', 'عرض جغرافیایی', 130], ['longitude', 'طول جغرافیایی', 130], ['gln', 'کد GLN', 150], ['software', 'نرم‌افزار', 140], ['image_url', 'لینک تصویر', 220], ['notes', 'توضیحات', 260], ['code', 'کد اکانت', 110]]
        .map(([key, title, width]) => ({ key, title, width, value: (a) => a[key], hiddenByDefault: true, alwaysExport: true })),
      // Tags: several per account. The filter lists every tag separately (a row matches when it has ANY ticked tag); the cell has a button to edit them.
      { key: 'tags', title: 'تگ‌ها', width: 230, value: (a) => (a.tag_names || []).join('، '), values: (a) => a.tag_names || [],
        render: (a, ctx) => { const m = tagById(); return tagsView((a.tag_ids || []).map((id) => m.get(id)).filter(Boolean), () => openAccountTagsDialog({ account: a, current: a.tag_ids || [], onSaved: (ids) => { const mm = tagById(); ctx.update({ tag_ids: ids, tag_names: ids.map((i) => mm.get(i)?.name).filter(Boolean) }); } })); } },
      ...productCols,
      { key: 'p_name', title: 'نام شخص', width: 160, value: (a) => a.p_name },
      { key: 'p_job', title: 'سمت شخص', width: 140, value: (a) => a.p_job },
      { key: 'p_mobile', title: 'موبایل شخص', width: 140, value: (a) => a.p_mobile, render: (a) => (a.p_mobile ? phoneCell(a.p_mobile) : '—') },
      ...lastTaskColumns(),
      { key: 'open', title: '', width: 90, noSort: true, noFilter: true, noExport: true, value: () => '',
        render: (a) => {
          const open = el('a', { class: 'icon-btn', href: '#/account/' + a.id, title: 'باز کردن صفحهٔ اکانت', 'aria-label': 'باز کردن صفحهٔ اکانت' }, icon('left', 16));
          if (!state.profile?.is_admin) return open;
          const del = el('button', { type: 'button', class: 'icon-btn danger', title: 'حذف اکانت', 'aria-label': 'حذف اکانت' }, icon('trash', 16));
          del.addEventListener('click', () => deleteAccount(a, load));
          return el('span', { class: 'row-actions' }, open, del);
        } },
    ],
  });
  view.append(el('div', { class: 'page-head' }, el('h1', {}, 'اکانت‌ها')), el('div', { class: 'card flush' }, t.root));
  add.addEventListener('click', () => openAccountDialog({ onSaved: (a) => { location.hash = '#/account/' + a.id; } }));
  async function load() {
    try {
      const [accs, prims, opps, tags, links, lasts] = await Promise.all([api.accounts(), api.accountPrimaries(), api.allOpps(), api.tags(), api.accountTags(), api.accountLastTasks()]);
      const lastOf = new Map(lasts.map((x) => [x.account_id, x]));
      tagList = tags;
      const tm = tagById(), tagsOf = new Map();
      for (const l of links) { if (!tagsOf.has(l.account_id)) tagsOf.set(l.account_id, []); tagsOf.get(l.account_id).push(l.tag_id); }
      const byAcc = new Map(prims.map((x) => [x.account_id, x]));
      const stagesOf = new Map();
      for (const o of opps) { if (!stagesOf.has(o.account_id)) stagesOf.set(o.account_id, {}); stagesOf.get(o.account_id)[o.product_id] = o.stage; }
      // the primary person is the one THIS user chose (or the account's default one)
      t.setRows(accs.filter((a) => a.status === 'active').map((a) => { const p = byAcc.get(a.id); const ids = (tagsOf.get(a.id) || []).filter((i) => tm.has(i)).sort((x, y) => tm.get(x).name.localeCompare(tm.get(y).name, 'fa'));
        return withLastTask({ ...a, tag_ids: ids, tag_names: ids.map((i) => tm.get(i).name), stages: stagesOf.get(a.id) || {}, p_name: p?.person_name || null, p_job: p?.job_title || null, p_mobile: p?.mobile || null }, lastOf.get(a.id)); }));
    } catch (e) { toastError(e); }
  }
  await load();
}
