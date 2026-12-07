import { el, toast, friendlyError } from './ui.js';
import { icon } from './icons.js';
import { api } from './api.js';
import * as auth from './auth.js';
import { field, wireForm } from './fields.js';
import { faText } from './normalize.js';
import { shortcutEditor } from './shortcuts.js';
import { getGcal, saveGcal, isEmail } from './gcal.js';
import { flushPrefs } from './prefs.js';
import { BUILD } from './i18n.js';

// Reads a picture, crops it to a centered square and shrinks it (small data URL, saved in the user's profile).
function toAvatar(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type)) { reject(new Error('فقط فایل تصویر انتخاب کنید.')); return; }
    const rd = new FileReader();
    rd.onerror = () => reject(new Error('تصویر خوانده نشد.'));
    rd.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('تصویر معتبر نیست.'));
      img.onload = () => {
        const s = Math.min(img.width, img.height), c = document.createElement('canvas');
        c.width = c.height = 200;
        c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 200, 200);
        resolve(c.toDataURL('image/jpeg', 0.85));
      };
      img.src = rd.result;
    };
    rd.readAsDataURL(file);
  });
}

export const avatarNode = (profile, size = 40) => {
  const n = el('span', { class: 'avatar', 'aria-hidden': 'true' });
  n.style.width = n.style.height = size + 'px';
  if (profile.avatar) n.append(el('img', { src: profile.avatar, alt: '' })); else n.append(document.createTextNode((profile.display_name || '؟').trim().slice(0, 1)));
  return n;
};

// Optional Google Calendar link of THIS user: off by default; when on, any e-mail may be entered (not only the login e-mail).
function gcalCard() {
  const g = getGcal();
  const on = el('input', { type: 'checkbox', checked: g.enabled, id: 'gcal-on' });
  const email = el('input', { type: 'email', class: 'ltr', value: g.email, placeholder: 'example@gmail.com', autocomplete: 'off', 'aria-label': 'ایمیل گوگل' });
  const err = el('div', { class: 'form-error error', role: 'alert' });
  const btn = el('button', { type: 'submit', class: 'btn primary' }, 'ذخیره');
  const form = el('form', { novalidate: true },
    el('label', { class: 'gear-row', for: 'gcal-on' }, on, el('span', { class: 'grow' }, 'اتصال کارهای دارای زنگوله به گوگل کلندر من')),
    field('ایمیل حساب گوگل (هر ایمیلی که می‌خواهید؛ لازم نیست همان ایمیل ورود باشد)', email).root,
    el('p', { class: 'muted small' }, 'وقتی فعال باشد، در پنجرهٔ هر کارِ دارای زنگوله دکمهٔ «افزودن به گوگل کلندر» و «دانلود فایل تقویم» دیده می‌شود. آلارم در ساعت کار در گوگل کلندر زنگ می‌خورد. اگر فعالش نکنید، چیزی به گوگل فرستاده نمی‌شود.'),
    err, el('div', { class: 'actions' }, btn));
  wireForm(form, btn, err, async () => {
    if (on.checked && !isEmail(email.value)) { err.textContent = 'ایمیل معتبر وارد کنید.'; email.focus(); return; }
    saveGcal({ enabled: on.checked, email: email.value });
    await flushPrefs();
    toast(on.checked ? 'اتصال گوگل کلندر فعال شد.' : 'اتصال گوگل کلندر غیرفعال شد.', 'ok');
  });
  return el('div', { class: 'card' }, el('h2', { class: 'card-title' }, icon('calendar', 18), ' گوگل کلندر (اختیاری)'), form);
}

export async function renderProfile(view) {
  const p = auth.state.profile;
  const file = el('input', { type: 'file', accept: 'image/*', 'aria-label': 'انتخاب عکس پروفایل', class: 'sr-only' });
  const pick = el('button', { type: 'button', class: 'btn' }, icon('camera', 16), 'آپلود عکس');
  const del = el('button', { type: 'button', class: 'btn ghost', disabled: !p.avatar }, icon('trash', 16), 'حذف عکس');
  const aErr = el('div', { class: 'form-error error', role: 'alert' });
  pick.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0]; if (!f) return; aErr.textContent = '';
    try { await api.updateMyProfile({ avatar: await toAvatar(f) }); await auth.refreshProfile(); toast('عکس پروفایل ذخیره شد.', 'ok'); } catch (e) { aErr.textContent = e.userMessage || e.message || friendlyError(e); }
  });
  del.addEventListener('click', async () => { try { await api.updateMyProfile({ clearAvatar: true }); await auth.refreshProfile(); toast('عکس حذف شد.', 'ok'); } catch (e) { aErr.textContent = friendlyError(e); } });

  const name = el('input', { type: 'text', value: p.display_name, autocomplete: 'name' });
  const nErr = el('div', { class: 'form-error error', role: 'alert' }), nBtn = el('button', { type: 'submit', class: 'btn primary' }, 'ذخیره نام');
  const nForm = el('form', { novalidate: true }, field('نام نمایشی', name).root, nErr, el('div', { class: 'actions' }, nBtn));
  wireForm(nForm, nBtn, nErr, async () => {
    const v = faText(name.value); if (!v) { nErr.textContent = 'نام نمایشی را وارد کنید.'; return; }
    await api.updateMyProfile({ name: v }); await auth.refreshProfile(); toast('نام ذخیره شد.', 'ok');
  });

  const cur = el('input', { type: 'password', autocomplete: 'current-password', class: 'ltr' }), nw = el('input', { type: 'password', autocomplete: 'new-password', class: 'ltr' }), nw2 = el('input', { type: 'password', autocomplete: 'new-password', class: 'ltr' });
  const pErr = el('div', { class: 'form-error error', role: 'alert' }), pBtn = el('button', { type: 'submit', class: 'btn primary' }, icon('key', 16), 'تغییر رمز');
  const pForm = el('form', { novalidate: true }, field('رمز فعلی', cur).root, field('رمز جدید (حداقل ۸ کاراکتر)', nw).root, field('تکرار رمز جدید', nw2).root, pErr, el('div', { class: 'actions' }, pBtn));
  wireForm(pForm, pBtn, pErr, async () => {
    if (!cur.value) { pErr.textContent = 'رمز فعلی را وارد کنید.'; cur.focus(); return; }
    if (nw.value.length < 8) { pErr.textContent = 'رمز جدید باید حداقل ۸ کاراکتر باشد.'; nw.focus(); return; }
    if (nw.value !== nw2.value) { pErr.textContent = 'تکرار رمز جدید با رمز جدید یکی نیست.'; nw2.focus(); return; }
    await auth.changePassword(cur.value, nw.value); cur.value = nw.value = nw2.value = ''; toast('رمز عبور تغییر کرد.', 'ok');
  });

  view.append(el('div', { class: 'page-head' }, el('h1', {}, 'پروفایل')),
    el('div', { class: 'card profile-head' }, avatarNode(p, 88), el('div', {}, el('h2', { class: 'card-title' }, p.display_name), el('div', { class: 'muted small' }, auth.state.session?.user?.email || '', p.is_admin ? ' · مدیر سیستم' : ''),
      el('div', { class: 'muted small' }, 'نسخهٔ برنامه: ' + BUILD),
      el('div', { class: 'actions top-gap' }, pick, del, file), aErr)),
    el('div', { class: 'grid-cards' }, el('div', { class: 'card' }, el('h2', { class: 'card-title' }, 'نام نمایشی'), nForm), el('div', { class: 'card' }, el('h2', { class: 'card-title' }, 'تغییر رمز عبور'), pForm)),
    gcalCard(),
    el('div', { class: 'card' }, el('h2', { class: 'card-title' }, icon('keyboard', 18), ' میانبرهای صفحه‌کلید'), shortcutEditor()),
    el('div', { class: 'card' }, el('h2', { class: 'card-title' }, icon('phone', 18), ' راهنمای تماس از رایانه'),
      el('p', { class: 'muted' }, 'دکمهٔ «تماس» کنار شمارهٔ موبایل، شماره را به برنامهٔ تماس دستگاه شما می‌دهد. برای اینکه از روی رایانه شماره روی گوشی شما بیفتد، یک‌بار گوشی را به رایانه وصل کنید: در ویندوز برنامهٔ «Phone Link» (Link to Windows) را روی رایانه و گوشی نصب و وارد کنید؛ در مک و آیفون، تماس iPhone Cellular Calls را در تنظیمات FaceTime فعال کنید. بعد از این اتصال یک‌بارهٔ سیستم‌عامل، کلیک روی «تماس» شماره را روی گوشی شما می‌اندازد. «پیام واتساپ» بدون ذخیره‌کردن شماره، گفتگو را باز می‌کند (واتساپ وب روی رایانه و برنامهٔ واتساپ روی موبایل).')));
}
