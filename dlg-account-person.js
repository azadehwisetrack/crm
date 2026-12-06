import { el, clear, openDialog, toast, friendlyError } from './ui.js';
import { api } from './api.js';
import { comboField } from './combobox.js';
import { field } from './fields.js';
import { normMobile, isMobile, faText } from './normalize.js';

const fullName = (p) => [p.first_name, p.last_name].filter(Boolean).join(' ');
const clean = (s) => faText(s) || null;

// "+ شخص" on an account page. One dialog with both ways of adding a person, no extra click needed:
//  1) search the existing persons (name / mobile / account) and add the one you find, or
//  2) fill in the new-person fields below and create a new person directly in this account.
// A person who already belongs to another account triggers a question: move here, or keep in both?
export async function openAddPersonDialog({ account, onSaved }) {
  const persons = await api.persons();
  const activeLinks = (p) => (p.account_contacts || []).filter((l) => l.status === 'active' && l.accounts).map((l) => l.accounts);
  // The mobile number is part of the shown text, so two people with the same name can be told apart (also after choosing one).
  const label = (p) => [fullName(p) || '(بدون نام)', p.mobile].filter(Boolean).join(' · ');
  const items = persons.map((p) => ({ id: p.id, name: fullName(p), text: label(p), sub: activeLinks(p).map((a) => a.name).join('، '), person: p }));
  const f = comboField('جستجوی شخص موجود', items, { placeholder: 'نام، نام خانوادگی یا شماره موبایل…' });
  const panel = el('div', { class: 'link-panel', 'aria-live': 'polite' });
  const err = el('div', { class: 'form-error error', role: 'alert' });

  // ---- new person fields (always visible)
  const inp = (cls, num) => { const i = el('input', { type: 'text', autocomplete: 'off', class: cls }); if (num) i.setAttribute('data-kind', 'num'); return i; };
  const first = inp(), last = inp(), mobile = inp('ltr', true), job = inp();
  mobile.setAttribute('inputmode', 'tel');
  const newErr = el('div', { class: 'form-error error', role: 'alert' });
  const newPrimary = el('input', { type: 'checkbox', id: 'new-prim' });
  const createBtn = el('button', { type: 'submit', class: 'primary' }, 'ایجاد شخص جدید');
  const newForm = el('form', { class: 'dform', novalidate: true },
    el('h3', { class: 'dlg-sub' }, 'یا شخص جدید بسازید'),
    el('div', { class: 'grid2' }, field('نام', first).root, field('نام خانوادگی *', last).root),
    el('div', { class: 'grid2' }, field('شماره موبایل', mobile).root, field('عنوان شغلی', job).root),
    el('label', { class: 'gear-row', for: 'new-prim' }, newPrimary, el('span', { class: 'grow' }, 'این شخص، شخص اصلی این اکانت باشد (برای من)')),
    el('p', { class: 'muted small' }, 'اگر تیک نزنید، شخص اصلی قبلی همان می‌ماند.'),
    newErr, el('div', { class: 'actions' }, createBtn));

  const body = el('div', { class: 'dform' }, f.root, panel, err, el('hr', { class: 'dlg-sep' }), newForm);
  const { close } = openDialog(`افزودن شخص به «${account.name}»`, body);
  f.focus();

  async function run(label, fn) {
    err.textContent = '';
    try { await fn(); close(); toast(label, 'ok'); if (onSaved) onSaved(); } catch (e) { console.error(e); err.textContent = e.userMessage || friendlyError(e); }
  }

  newForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    newErr.textContent = '';
    const lastName = clean(last.value);
    if (!lastName) { newErr.textContent = 'نام خانوادگی را وارد کنید.'; last.focus(); return; }
    const mob = normMobile(mobile.value);
    if (mobile.value.trim() && !isMobile(mob)) { newErr.textContent = 'شمارهٔ موبایل معتبر نیست (مثال: 09123456789).'; mobile.focus(); return; }
    createBtn.disabled = true;
    try {
      const created = await api.createPerson({ first_name: clean(first.value), last_name: lastName, mobile: mob || null, job_title: clean(job.value) });
      await api.linkPerson(account.id, created.id);
      if (newPrimary.checked) await api.setPrimaryPerson(account.id, created.id);
      close(); toast('شخص اضافه شد.', 'ok'); if (onSaved) onSaved();
    } catch (ex) {
      console.error(ex);
      const owner = ex.code === '23505' ? persons.find((x) => x.mobile === mob) : null;
      newErr.textContent = ex.code === '23505' ? (owner ? `این شماره موبایل قبلاً برای «${fullName(owner)}» ثبت شده است؛ او را از بخش جستجوی بالا پیدا و اضافه کنید.` : 'این شماره موبایل تکراری است و قبلاً در سیستم ثبت شده است.') : (ex.userMessage || friendlyError(ex));
    } finally { createBtn.disabled = false; }
  });

  f.onChange((it) => {
    clear(panel); err.textContent = '';
    if (!it) return;
    const p = it.person, name = label(p), links = activeLinks(p), others = links.filter((a) => a.id !== account.id);
    // linking an existing person, optionally as the primary one
    const prim = el('input', { type: 'checkbox', id: 'ex-prim' });
    const link = async () => { await api.linkPerson(account.id, p.id); if (prim.checked) await api.setPrimaryPerson(account.id, p.id); };
    const primRow = el('label', { class: 'gear-row', for: 'ex-prim' }, prim, el('span', { class: 'grow' }, 'به‌عنوان شخص اصلی این اکانت (برای من)'));
    const mk = (text, cls, fn) => { const b = el('button', { type: 'button', class: cls }, text); b.addEventListener('click', fn); return b; };
    if (links.some((a) => a.id === account.id)) { panel.append(el('p', { class: 'warn-text' }, `«${name}» از قبل عضو همین اکانت است.`)); return; }
    if (!others.length) {
      panel.append(primRow, mk(`افزودن «${name}» به این اکانت`, 'primary', () => run('شخص به اکانت اضافه شد.', () => link())));
      return;
    }
    const names = others.map((a) => `«${a.name}»`).join('، ');
    panel.append(el('p', { class: 'warn-text' }, `«${name}» هم‌اکنون عضو اکانت ${names} است. می‌خواهید چه کار کنیم؟`), primRow,
      el('div', { class: 'actions' },
        mk('انتقال به این اکانت (از اکانت قبلی جدا شود)', 'primary', () => run('شخص به این اکانت منتقل شد.', async () => { for (const a of others) await api.unlinkPerson(a.id, p.id); await link(); })),
        mk('در هر دو اکانت باشد', '', () => run('شخص به این اکانت هم اضافه شد.', () => link())),
        mk('انصراف', 'btn-link', () => { clear(panel); f.setItem(null); f.focus(); })));
  });
}
