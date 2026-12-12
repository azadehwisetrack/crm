import { el, toast, friendlyError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { dataTable } from './datatable.js';
import { TAG_COLORS, tagBadge } from './tags-ui.js';

// Settings > تگ‌ها: create, rename / recolor and delete tags. Tags are unlimited.
export async function renderTagsSettings(host) {
  const err = el('div', { class: 'form-error error', role: 'alert' });
  const guard = async (btn, okMsg, fn) => { err.textContent = ''; btn.disabled = true; try { await fn(); if (okMsg) toast(okMsg, 'ok'); } catch (e) { console.error(e); err.textContent = e.userMessage || friendlyError(e); } finally { btn.disabled = false; } };
  const colorSel = (cur) => el('select', { 'aria-label': 'رنگ' }, TAG_COLORS.map(([v, l]) => el('option', { value: v, selected: v === cur }, l)));
  let rows = [];

  const t = dataTable({ onRefresh: () => draw(), 
    id: 'settings-tags', title: 'تگ‌ها', defaultSort: { key: 'name', dir: 'asc' }, exportName: 'tags',
    columns: [
      { key: 'name', title: 'نام تگ', width: 280, value: (r) => r.name, render: (r) => { const i = el('input', { type: 'text', value: r.name, 'aria-label': 'نام تگ' }); r._input = i; return i; } },
      { key: 'color', title: 'رنگ', width: 150, value: (r) => (TAG_COLORS.find(([v]) => v === r.color) || [])[1], render: (r) => { const s = colorSel(r.color); r._color = s; return s; } },
      { key: 'preview', title: 'نمایش', width: 140, noSort: true, noFilter: true, noExport: true, value: () => '', render: (r) => tagBadge(r) },
      { key: 'count', title: 'تعداد اکانت', width: 110, value: (r) => r.count },
      { key: 'act', title: '', width: 100, noSort: true, noFilter: true, noExport: true, value: () => '',
        render: (r) => {
          const sv = el('button', { type: 'button', class: 'icon-btn', title: 'ذخیره', 'aria-label': 'ذخیره' }, icon('check', 16));
          const del = el('button', { type: 'button', class: 'icon-btn danger', title: 'حذف', 'aria-label': 'حذف' }, icon('trash', 16));
          sv.addEventListener('click', () => guard(sv, 'ذخیره شد.', async () => {
            const name = (r._input.value || '').replace(/\s+/g, ' ').trim();
            if (!name) throw Object.assign(new Error('x'), { userMessage: 'نام تگ نباید خالی باشد.' });
            try { await api.updateTag(r.id, { name, color: r._color.value }); } catch (e) { if (e.code === '23505') e.userMessage = 'تگی با این نام وجود دارد.'; throw e; }
            r.name = name; r.color = r._color.value; await draw();
          }));
          del.addEventListener('click', () => guard(del, 'تگ حذف شد.', async () => {
            if (!window.confirm(`تگ «${r.name}» حذف شود؟${r.count ? `\nاز ${r.count} اکانت هم برداشته می‌شود.` : ''}`)) return;
            await api.deleteTag(r.id); await draw();
          }));
          return el('span', { class: 'row-actions' }, sv, del);
        } },
    ],
  });

  const name = el('input', { type: 'text', placeholder: 'تگ جدید…', 'aria-label': 'تگ جدید' });
  const color = colorSel('blue');
  const add = el('button', { type: 'button', class: 'btn primary' }, icon('plus', 17), 'افزودن');
  const addRow = () => guard(add, 'تگ اضافه شد.', async () => {
    const n = name.value.replace(/\s+/g, ' ').trim();
    if (!n) throw Object.assign(new Error('x'), { userMessage: 'نام تگ را وارد کنید.' });
    try { await api.createTag({ name: n, color: color.value }); } catch (e) { if (e.code === '23505') e.userMessage = 'تگی با این نام وجود دارد.'; throw e; }
    name.value = ''; await draw();
  });
  add.addEventListener('click', addRow);
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addRow(); } });

  host.append(el('p', { class: 'muted' }, 'هر تعداد تگ بسازید و به هر تعداد اکانت بچسبانید. چسباندن تگ در جدول اکانت‌ها (ستون «تگ‌ها»، یا انتخاب چند اکانت و «تگ‌گذاری گروهی») و در صفحهٔ اکانت انجام می‌شود.'),
    el('div', { class: 'add-row' }, name, color, add), err, el('div', { class: 'card flush' }, t.root));

  async function draw() {
    const [tags, links] = await Promise.all([api.tags(), api.accountTags()]);
    const cnt = new Map();
    for (const l of links) cnt.set(l.tag_id, (cnt.get(l.tag_id) || 0) + 1);
    rows = tags.map((x) => ({ ...x, count: cnt.get(x.id) || 0 }));
    t.setRows(rows);
  }
  await draw();
}
