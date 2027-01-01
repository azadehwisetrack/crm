import { el, clear, toast, toastError, friendlyError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { loadLists } from './lists.js';
import { STAGE_LABELS, STAGE_CHOICES } from './i18n.js';
import { dataTable } from './datatable.js';
import { phoneCell, phonesCell, allMobiles } from './phone.js';
import { taskColumns, taskRowClass } from './tasks-ui.js';
import { personEdit, clean, fail, DUP_ACCOUNT } from './edits.js';
import { openAccountDialog } from './dlg-account.js';
import { openPersonDialog } from './dlg-person.js';
import { openAddPersonDialog } from './dlg-account-person.js';
import { openTaskDialog } from './dlg-task.js';
import { deleteAccount } from './delete-dialogs.js';
import { state } from './auth.js';
import { accessCard } from './account-access.js';
import { openMergeDialog } from './merge-accounts.js';
import { quickTagBar } from './tags-ui.js';
import { inlineEdit } from './inline-field.js';
import { starsEl } from './stars.js';
import { resetAccounts } from './lists.js';
import { mapButton, toCoord } from './map-link.js';

const ibtn = (name, label, fn, cls = 'icon-btn') => { const b = el('button', { type: 'button', class: cls, title: label, 'aria-label': label }, icon(name, 16)); b.addEventListener('click', fn); return b; };

export async function renderAccount(view, { params }) {
  const id = params.id;
  let d = null;
  let showAllTasks = false;                       // the tasks table shows the latest 3 tasks until you ask for all
  async function load() {
    if (!d) view.append(el('div', { class: 'card muted' }, 'در حال بارگذاری…'));
    try {
      const [account, persons, products, opps, tasks, lists, prim, allTags, tagIds, topTags] = await Promise.all([api.account(id), api.accountPersons(id), api.activeProducts(), api.accountOpps(id), api.accountTasks(id), loadLists(), api.accountPrimary(id), api.tags(), api.accountTagIds(id), api.myTopTags(5)]);
      d = { account, persons, products, opps, tasks, lists, primaryId: prim?.contact_id ?? null, allTags, tagIds, topTags };
    } catch (e) { if (!d) { clear(view); view.append(el('div', { class: 'card error' }, 'بارگذاری اکانت ناموفق بود.')); } toastError(e); return; }
    build();
  }

  function build() {
    clear(view);
    const { account, persons, products, opps, tasks, lists, primaryId, allTags, tagIds, topTags } = d;
    if (!account) { view.append(el('div', { class: 'card' }, 'اکانت پیدا نشد. ', el('a', { href: '#/accounts' }, 'بازگشت به اکانت‌ها'))); return; }
    // Click a value to edit it right here (the "ویرایش" button still opens the whole form).
    const upd = async (patch) => { try { await api.updateAccount(account.id, patch); } catch (e) { if (e.code === '23505') e.userMessage = DUP_ACCOUNT; throw e; } Object.assign(account, patch); };
    const field = (key, opts = {}) => inlineEdit({ get: () => account[key] || '', render: opts.render || ((v) => v), type: opts.type || 'text', num: opts.num, required: opts.required, save: (v) => upd({ [key]: clean(v) }) });
    const fieldOpts = [{ value: '', label: '— انتخاب نشده —' }, ...(lists.fields || []).map((f) => ({ value: f.id, label: f.name }))];
    const fieldSel = inlineEdit({
      get: () => account.field_id ?? '', type: 'select', options: fieldOpts,
      render: () => account.activity_fields?.name || '',
      save: async (v) => { const idv = v ? Number(v) : null; await upd({ field_id: idv }); account.activity_fields = idv ? { name: (lists.fields || []).find((f) => f.id === idv)?.name } : null; },
    });
    // Location: latitude + longitude (numbers) and a map button that opens the place in a map app / new window
    const coord = (key, label, limit) => inlineEdit({
      get: () => (account[key] ?? ''), render: (v) => (v === '' || v === null ? '' : String(v)), num: true, hint: 'برای ویرایش کلیک کنید',
      save: async (v) => {
        const txt = String(v ?? '').trim().replace(/[۰-۹٠-٩]/g, (c) => c.charCodeAt(0) & 15).replace(/[,٫]/, '.');
        const n = txt === '' ? null : Number(txt);
        if (n !== null && (!Number.isFinite(n) || Math.abs(n) > limit)) throw Object.assign(new Error('x'), { userMessage: `${label} باید عددی بین ${-limit} و ${limit} باشد.` });
        await upd({ [key]: n }); map.sync();
      },
    });
    const map = mapButton(() => account);
    const geoRow = el('span', { class: 'geo-row' }, el('span', { class: 'geo-lab' }, 'عرض'), coord('latitude', 'عرض جغرافیایی', 90), el('span', { class: 'geo-lab' }, 'طول'), coord('longitude', 'طول جغرافیایی', 180), map);
    // Picture: only the link is saved; the picture is shown straight from that address (not stored in our database)
    const preview = el('div', { class: 'img-wrap' });
    const drawPreview = () => {
      preview.replaceChildren();
      const u = account.image_url;
      if (!u) return;
      const img = el('img', { class: 'img-preview', src: u, alt: 'پیش‌نمایش تصویر', loading: 'lazy', referrerpolicy: 'no-referrer' });
      img.addEventListener('error', () => preview.replaceChildren(el('div', { class: 'img-bad' }, 'تصویر بارگذاری نشد؛ لینک را بررسی کنید.')));
      preview.append(img);
    };
    const imgLink = inlineEdit({
      get: () => account.image_url || '', num: true, hint: 'لینک تصویر را اینجا بچسبانید',
      render: (v) => (v ? (v.length > 48 ? v.slice(0, 45) + '…' : v) : ''),
      save: async (v) => {
        const u = String(v || '').trim();
        if (u && !/^https:\/\//i.test(u)) throw Object.assign(new Error('x'), { userMessage: 'لینک تصویر باید با https:// شروع شود.' });
        await upd({ image_url: u || null }); drawPreview();
      },
    });
    drawPreview();
    const imageBox = el('div', {}, imgLink, preview);
    const info = [['تلفن', field('landline', { num: true, render: (v) => (v ? phoneCell(v) : '') })], ['شهر', field('city')], ['منطقه', field('district')],
      ['آدرس', field('address', { type: 'textarea' })], ['موقعیت روی نقشه', geoRow]];
    // desktop (RTL): tags, activity field and notes in the right column; everything else in the left one
    const main = [['تگ‌ها', quickTagBar({ account, tags: allTags, current: tagIds, top: topTags || [], onChange: (ids) => { d.tagIds = ids; } })], ['حوزه فعالیت', fieldSel]];
    const infoList = (rows) => el('dl', { class: 'info' }, rows.map(([k, v]) => [el('dt', {}, k), el('dd', {}, v || '—')]));
    const editBtn = el('button', { type: 'button', class: 'btn' }, icon('edit', 16), 'ویرایش');
    editBtn.addEventListener('click', () => openAccountDialog({ account, onSaved: load }));
    const delBtn = state.profile?.is_admin ? el('button', { type: 'button', class: 'btn ghost danger' }, icon('trash', 16), 'حذف اکانت') : null;
    if (delBtn) delBtn.addEventListener('click', () => deleteAccount(account, () => { location.hash = '#/accounts'; }));
    // Merge (admin): this account + others you search for; you choose which one stays
    const mergeBtn = state.profile?.is_admin ? el('button', { type: 'button', class: 'btn ghost', title: 'ادغام این اکانت با اکانت‌های دیگر' }, icon('copy', 16), 'ادغام…') : null;
    if (mergeBtn) mergeBtn.addEventListener('click', () => openMergeDialog({ accounts: [{ id: account.id, name: account.name }], onDone: (mainId) => { if (mainId === account.id) load(); else location.hash = '#/account/' + mainId; } }));
    const title = el('h1', { class: 'acc-title' }, inlineEdit({ get: () => account.name, render: (v) => v, required: true, hint: 'برای ویرایش نام کلیک کنید', save: async (v) => { const name = clean(v); if (!name) throw fail('عنوان اکانت را وارد کنید.'); await upd({ name }); resetAccounts(); } }));
    const stars = starsEl(account.importance, async (n) => { await api.updateAccount(account.id, { importance: n }); account.importance = n; });
    view.append(el('div', { class: 'page-head' }, el('div', { class: 'acc-head' }, title, stars), el('div', { class: 'actions' }, editBtn, mergeBtn, delBtn)),
      el('div', { class: 'card info-grid' },
        el('div', { class: 'acc-main' }, infoList(main), el('div', { class: 'notes-box' }, el('h3', {}, 'توضیحات'), field('notes', { type: 'textarea' }))),
        el('div', { class: 'acc-rest' }, infoList(info)),
        el('div', { class: 'acc-img' }, el('h3', {}, 'تصویر'), imageBox)));

    const addP = el('button', { type: 'button', class: 'btn primary' }, icon('plus', 17), el('span', { class: 'btn-label' }, 'شخص'));
    addP.addEventListener('click', () => openAddPersonDialog({ account, onSaved: load }));
    const pt = dataTable({ onRefresh: () => load(),
      id: 'account-persons', title: 'اشخاص ' + account.name, rows: persons, actions: [addP], emptyText: 'شخصی برای این اکانت ثبت نشده است.',
      columns: [
        // "اصلی": exactly one person is primary; every login user can pick a different one for himself/herself
        { key: 'primary', title: 'اصلی', width: 70, value: (p) => (p.id === primaryId ? 'اصلی' : ''),
          render: (p) => {
            const cb = el('input', { type: 'checkbox', class: 'prim-cb', checked: p.id === primaryId, title: 'شخص اصلی این اکانت (برای شما)', 'aria-label': 'شخص اصلی' });
            cb.addEventListener('change', async () => {
              if (!cb.checked) { cb.checked = true; toast('یک شخص باید اصلی باشد؛ برای تغییر، شخص دیگری را تیک بزنید.', 'info', 4500); return; }
              cb.disabled = true;
              try { await api.setPrimaryPerson(account.id, p.id); toast('شخص اصلی تغییر کرد.', 'ok', 1800); await load(); }
              catch (e) { toast(friendlyError(e), 'error'); cb.checked = false; cb.disabled = false; }
            });
            return cb;
          } },
        { key: 'first', title: 'نام', width: 130, value: (p) => p.first_name, edit: personEdit('first_name') }, { key: 'last', title: 'نام خانوادگی', width: 160, value: (p) => p.last_name, edit: personEdit('last_name', { required: true }) },
        { key: 'mobile', title: 'موبایل', width: 150, value: (p) => allMobiles(p).join('، '), render: (p) => phonesCell(p), edit: personEdit('mobile') }, { key: 'job', title: 'عنوان شغلی', width: 150, value: (p) => p.job_title, edit: personEdit('job_title') },
        { key: 'notes', title: 'توضیحات', width: 240, cls: 'note', value: (p) => p.notes, edit: personEdit('notes', { type: 'textarea' }) },
        { key: 'page', title: 'صفحه', width: 70, noSort: true, noFilter: true, noExport: true, value: () => '', render: (p) => el('a', { href: '#/person/' + p.id }, 'باز کردن') },
        { key: 'act', title: '', width: 90, noSort: true, noFilter: true, noExport: true, value: () => '',
          render: (p) => el('span', { class: 'row-actions' }, ibtn('edit', 'ویرایش', () => openPersonDialog({ person: p, account, onSaved: load })),
            ibtn('x', 'جدا کردن از این اکانت', async () => { if (!window.confirm('این شخص از اکانت جدا شود؟ (خود شخص حذف نمی‌شود.)')) return; try { await api.unlinkPerson(account.id, p.id); toast('شخص از اکانت جدا شد.', 'ok'); load(); } catch (e) { toast(friendlyError(e), 'error'); } })) },
      ],
    });
    const personsCard = el('div', { class: 'card flush' }, el('h2', { class: 'card-title' }, 'اشخاص'), pt.root);

    const stageOf = (p) => opps.find((o) => o.product_id === p.id)?.stage || '';
    const prt = dataTable({ onRefresh: () => load(),
      id: 'account-products', title: 'محصولات ' + account.name, rows: products, emptyText: 'هنوز محصولی تعریف نشده است (تنظیمات ← محصولات).',
      columns: [
        { key: 'product', title: 'محصول', width: 220, value: (p) => p.name },
        { key: 'status', title: 'وضعیت فروش', width: 200, value: (p) => STAGE_LABELS[stageOf(p)] || '',
          render: (p) => {
            const cur = stageOf(p);
            const sel = el('select', { class: 'stage-sel s-' + (cur || 'none').replace(' ', '-'), 'aria-label': 'وضعیت فروش ' + p.name },
              el('option', { value: '', selected: !cur, disabled: !!cur }, '— انتخاب کنید —'), ...STAGE_CHOICES.map((s) => el('option', { value: s, selected: cur === s }, STAGE_LABELS[s])));
            sel.addEventListener('change', async () => {
              sel.disabled = true;
              try {
                await api.setProductStatus(account.id, p.id, sel.value);
                const o = opps.find((x) => x.product_id === p.id); if (o) o.stage = sel.value; else opps.push({ product_id: p.id, stage: sel.value });
                sel.className = 'stage-sel s-' + sel.value.replace(' ', '-'); toast('وضعیت فروش ذخیره شد.', 'ok');
              } catch (e) { toast(friendlyError(e), 'error'); sel.value = stageOf(p); } finally { sel.disabled = false; }
            });
            return sel;
          } },
      ],
    });
    const productsCard = el('div', { class: 'card flush' }, el('h2', { class: 'card-title' }, 'محصولات و وضعیت فروش'), prt.root);

    const addT = el('button', { type: 'button', class: 'btn primary' }, icon('plus', 17), el('span', { class: 'btn-label' }, 'کار جدید'));
    addT.addEventListener('click', () => openTaskDialog({ account, onSaved: load }));
    let allTasks = tasks;                                   // newest first (the data comes ordered by date, latest first)
    const visibleTasks = () => (showAllTasks ? allTasks : allTasks.slice(0, 3));
    const tt = dataTable({ onRefresh: async () => { allTasks = await api.accountTasks(id); d.tasks = allTasks; tt.setRows(visibleTasks()); drawToggle(); },
      id: 'account-tasks', title: 'کارهای ' + account.name, rows: visibleTasks(), actions: [addT], emptyText: 'کاری برای این اکانت ثبت نشده است.', defaultSort: { key: 'date', dir: 'desc' }, rowClass: taskRowClass(),
      columns: taskColumns({ statuses: lists.statuses, lists, omit: ['account', 'district'], onSaved: load }),
      onBulk: (rows, patch) => api.bulkUpdateTasks(rows.map((r) => r.id), patch),
    });
    // more than 3 tasks: an icon button shows all of them / hides them again
    const toggle = el('button', { type: 'button', class: 'btn ghost more-toggle' });
    function drawToggle() {
      toggle.hidden = allTasks.length <= 3;
      toggle.replaceChildren(icon(showAllTasks ? 'up' : 'down', 16), el('span', {}, showAllTasks ? 'نمایش ۳ کار آخر' : `نمایش همهٔ ${allTasks.length} کار`));
      toggle.setAttribute('aria-expanded', String(showAllTasks));
    }
    toggle.addEventListener('click', () => { showAllTasks = !showAllTasks; tt.setRows(visibleTasks()); drawToggle(); });
    drawToggle();
    const tasksCard = el('div', { class: 'card flush' }, el('h2', { class: 'card-title' }, 'کارها'), tt.root, el('div', { class: 'more-foot' }, toggle));
    view.append(personsCard, tasksCard, productsCard);
    if (state.profile?.is_admin) view.append(accessCard(account));
  }
  await load();
}
