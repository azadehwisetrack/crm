import { el, clear, openDialog, toast, friendlyError } from './ui.js';
import { api } from './api.js';
import { comboField } from './combobox.js';
import { openPersonDialog } from './dlg-person.js';

const fullName = (p) => [p.first_name, p.last_name].filter(Boolean).join(' ');

// "+ شخص" on an account page: search the existing persons live (name / mobile / account), or create a new one.
// A person who already belongs to another account triggers a question: move here, or keep in both?
export async function openAddPersonDialog({ account, onSaved }) {
  const persons = await api.persons();
  const activeLinks = (p) => (p.account_contacts || []).filter((l) => l.status === 'active' && l.accounts).map((l) => l.accounts);
  const items = persons.map((p) => ({ id: p.id, text: fullName(p), sub: [p.mobile, activeLinks(p).map((a) => a.name).join('، ')].filter(Boolean).join(' · '), person: p }));
  const f = comboField('جستجوی شخص موجود', items, { placeholder: 'نام، نام خانوادگی یا شماره موبایل…' });
  const panel = el('div', { class: 'link-panel', 'aria-live': 'polite' });
  const err = el('div', { class: 'form-error error', role: 'alert' });
  const newBtn = el('button', { type: 'button' }, '+ شخص جدید (در فهرست نیست)');
  const body = el('div', { class: 'dform' }, f.root, panel, err, el('div', { class: 'actions top-gap' }, newBtn));
  const { close } = openDialog(`افزودن شخص به «${account.name}»`, body);
  f.focus();
  newBtn.addEventListener('click', () => { close(); openPersonDialog({ account, onSaved }); });

  async function run(label, fn) {
    err.textContent = '';
    try { await fn(); close(); toast(label, 'ok'); if (onSaved) onSaved(); } catch (e) { console.error(e); err.textContent = e.userMessage || friendlyError(e); }
  }
  f.onChange((it) => {
    clear(panel); err.textContent = '';
    if (!it) return;
    const p = it.person, name = fullName(p), links = activeLinks(p), others = links.filter((a) => a.id !== account.id);
    const mk = (text, cls, fn) => { const b = el('button', { type: 'button', class: cls }, text); b.addEventListener('click', fn); return b; };
    if (links.some((a) => a.id === account.id)) { panel.append(el('p', { class: 'warn-text' }, `«${name}» از قبل عضو همین اکانت است.`)); return; }
    if (!others.length) {
      panel.append(mk(`افزودن «${name}» به این اکانت`, 'primary', () => run('شخص به اکانت اضافه شد.', () => api.linkPerson(account.id, p.id))));
      return;
    }
    const names = others.map((a) => `«${a.name}»`).join('، ');
    panel.append(el('p', { class: 'warn-text' }, `«${name}» هم‌اکنون عضو اکانت ${names} است. می‌خواهید چه کار کنیم؟`),
      el('div', { class: 'actions' },
        mk('انتقال به این اکانت (از اکانت قبلی جدا شود)', 'primary', () => run('شخص به این اکانت منتقل شد.', async () => { for (const a of others) await api.unlinkPerson(a.id, p.id); await api.linkPerson(account.id, p.id); })),
        mk('در هر دو اکانت باشد', '', () => run('شخص به این اکانت هم اضافه شد.', () => api.linkPerson(account.id, p.id))),
        mk('انصراف', 'btn-link', () => { clear(panel); f.setItem(null); f.focus(); })));
  });
}
