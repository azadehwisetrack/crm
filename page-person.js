import { el, clear, toastError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { inlineEdit } from './inline-field.js';
import { clean } from './edits.js';
import { phonesCell } from './phone.js';
import { openPersonDialog } from './dlg-person.js';

export async function renderPerson(view, { params }) {
  async function load() {
    try {
      const [p, links] = await Promise.all([api.person(params.id), api.personLinks(params.id)]);
      clear(view);
      if (!p) { view.append(el('div', { class: 'card' }, 'شخص پیدا نشد.')); return; }
      const field = (key, type = 'text') => inlineEdit({ get: () => p[key] || '', render: (v) => v, type, save: async (v) => { await api.updatePerson(p.id, { [key]: clean(v) }); p[key] = clean(v); } });
      const edit = el('button', { type: 'button', class: 'btn' }, icon('edit', 16), 'ویرایش');
      edit.addEventListener('click', () => openPersonDialog({ person: p, onSaved: load }));
      const info = [['موبایل', phonesCell(p)], ['عنوان شغلی', field('job_title')],
        ['اکانت‌ها', links.length ? el('span', {}, links.map((a, i) => [i ? '، ' : '', el('a', { href: '#/account/' + a.id }, a.name)])) : '—']];
      view.append(el('div', { class: 'page-head' }, el('h1', {}, [p.first_name, p.last_name].filter(Boolean).join(' ')), el('div', { class: 'actions' }, edit)),
        el('div', { class: 'card' }, el('dl', { class: 'info' }, info.map(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])),
          el('div', { class: 'notes-box' }, el('h3', {}, 'توضیحات'), field('notes', 'textarea'))));
    } catch (e) { toastError(e); }
  }
  await load();
}
