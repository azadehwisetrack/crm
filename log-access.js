// Settings (admin): which other people's log each user may see. Everyone always sees their own.
import { el, toast, toastError } from './ui.js';
import { api } from './api.js';

export async function renderLogAccess(host) {
  const [users, grants] = await Promise.all([api.adminListUsers(), api.auditViewers()]);
  const has = new Set(grants.map((g) => g.viewer + g.target));
  const name = (u) => u.display_name || u.email;
  host.append(el('p', { class: 'muted' }, 'هر کاربر لاگ خودش را می‌بیند و مدیر همه را. برای هر کاربر مشخص کنید لاگ چه کسان دیگری را هم ببیند. کاربر محدود فقط مواردِ اکانت‌های در دسترس خودش را می‌بیند.'),
    ...users.map((v) => el('div', { class: 'card' }, el('h3', {}, name(v)), el('div', { class: 'log-grants' }, users.filter((t) => t.user_id !== v.user_id).map((t) => {
      const cb = el('input', { type: 'checkbox', checked: has.has(v.user_id + t.user_id) });
      cb.addEventListener('change', async () => {
        cb.disabled = true;
        try { await api.setAuditViewer(v.user_id, t.user_id, cb.checked); toast('ذخیره شد.', 'ok', 1500); }
        catch (e) { cb.checked = !cb.checked; toastError(e); }
        cb.disabled = false;
      });
      return el('label', {}, cb, ' ', name(t));
    })))));
}
