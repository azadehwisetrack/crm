import { el } from './ui.js';
import { icon } from './icons.js';
import { normMobile, isMobile } from './normalize.js';

export const intl = (m) => '98' + normMobile(m).slice(1);          // 09123456789 -> 989123456789
export const telUrl = (m) => 'tel:+' + intl(m);
export const smsUrl = (m) => 'sms:+' + intl(m);
// WhatsApp opens a chat directly (no need to save the number). Desktop: WhatsApp Web; phone: the WhatsApp app.
export const waUrl = (m, mobileDevice) => (mobileDevice ? `whatsapp://send?phone=${intl(m)}` : `https://web.whatsapp.com/send?phone=${intl(m)}`);
// Bale: chat link by phone number (same style as Telegram's t.me/+number). If Bale changes its link format, change only this line.
export const baleUrl = (m) => `https://ble.ir/+${intl(m)}`;
const isMobileDevice = () => /Android|iPhone|iPad|iPod/i.test((typeof navigator !== 'undefined' && navigator.userAgent) || '');

let openPop = null;
function closePop(refocus) { if (!openPop) return; const { pop, btn, off } = openPop; pop.remove(); document.removeEventListener('mousedown', off, true); openPop = null; if (refocus) btn.focus(); }

export const allMobiles = (p) => [p.mobile, ...(p.extra_mobiles || [])].filter(Boolean);
// The number this login user chose as default (else the stored first number).
export const defMobile = (p) => { const c = p.contact_phone_choice?.[0]?.mobile; return allMobiles(p).includes(c) ? c : p.mobile || ''; };
export function phonesCell(p) {
  const d = defMobile(p);
  if (!d) return '—';
  return el('span', { class: 'phones' }, [d, ...allMobiles(p).filter((m) => m !== d)].map((m) => phoneCell(m)));
}

// A mobile number that opens a small menu: call / SMS / WhatsApp / Bale.
// Every item is centered; the menu is exactly as wide as its widest item (see .pop-menu in app-extra.css).
export function phoneCell(mobile) {
  if (!mobile) return '—';
  const m = normMobile(mobile);
  const btn = el('button', { type: 'button', class: 'phone-btn ltr', 'aria-haspopup': 'menu', title: 'تماس، پیامک، واتساپ یا بله' }, mobile);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (openPop && openPop.btn === btn) { closePop(); return; }
    closePop();
    const valid = isMobile(m);
    const item = (tag, props, ic, label) => el(tag, { class: 'pop-item', role: 'menuitem', ...props }, icon(ic, 18), el('span', {}, label));
    const call = item('a', { href: valid ? telUrl(m) : 'tel:' + m }, 'phone', 'تماس');
    const sms = item('a', { href: valid ? smsUrl(m) : 'sms:' + m }, 'sms', 'پیامک');
    const wa = item('button', { type: 'button' }, 'whatsapp', 'پیام واتساپ');
    const bale = item('button', { type: 'button' }, 'send', 'پیام بله');
    const openExternal = (url) => { closePop(); if (isMobileDevice()) location.href = url; else window.open(url, '_blank', 'noopener'); };
    wa.addEventListener('click', () => openExternal(waUrl(m, isMobileDevice())));
    bale.addEventListener('click', () => openExternal(baleUrl(m)));
    call.addEventListener('click', () => closePop());
    sms.addEventListener('click', () => closePop());
    const pop = el('div', { class: 'pop-menu', role: 'menu' }, call, sms, wa, bale);
    pop.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closePop(true); } });
    (btn.closest && btn.closest('dialog') || document.body).append(pop);
    // Place it under the number; keep it inside the window (measured after it is in the page, so any width works).
    const r = btn.getBoundingClientRect ? btn.getBoundingClientRect() : { left: 0, bottom: 0, top: 0 };
    const w = pop.offsetWidth || 160, h = pop.offsetHeight || 160, vw = typeof innerWidth === 'number' ? innerWidth : 600, vh = typeof innerHeight === 'number' ? innerHeight : 800;
    pop.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + 'px';
    pop.style.top = (r.bottom + 4 + h > vh - 8 && r.top - h - 4 > 8 ? r.top - h - 4 : r.bottom + 4) + 'px';
    const off = (ev) => { if (!pop.contains?.(ev.target) && ev.target !== btn) closePop(); };
    document.addEventListener('mousedown', off, true);
    openPop = { pop, btn, off };
    call.focus();
  });
  return btn;
}
