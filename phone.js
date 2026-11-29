import { el } from './ui.js';
import { icon } from './icons.js';
import { normMobile, isMobile } from './normalize.js';

export const intl = (m) => '98' + normMobile(m).slice(1);          // 09123456789 -> 989123456789
export const telUrl = (m) => 'tel:+' + intl(m);
// Phone: the app opens a chat directly (no need to save the number). Desktop: WhatsApp Web; phone: the WhatsApp app.
export const waUrl = (m, mobileDevice) => (mobileDevice ? `whatsapp://send?phone=${intl(m)}` : `https://web.whatsapp.com/send?phone=${intl(m)}`);
const isMobileDevice = () => /Android|iPhone|iPad|iPod/i.test((typeof navigator !== 'undefined' && navigator.userAgent) || '');

let openPop = null;
function closePop(refocus) { if (!openPop) return; const { pop, btn, off } = openPop; pop.remove(); document.removeEventListener('mousedown', off, true); openPop = null; if (refocus) btn.focus(); }

// A mobile number that opens a small menu: call / WhatsApp message.
export function phoneCell(mobile) {
  if (!mobile) return '—';
  const m = normMobile(mobile);
  const btn = el('button', { type: 'button', class: 'phone-btn ltr', 'aria-haspopup': 'menu', title: 'تماس یا پیام واتساپ' }, mobile);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (openPop && openPop.btn === btn) { closePop(); return; }
    closePop();
    const call = el('a', { class: 'pop-item', role: 'menuitem', href: isMobile(m) ? telUrl(m) : 'tel:' + m }, icon('phone'), 'تماس');
    const wa = el('button', { type: 'button', class: 'pop-item wa', role: 'menuitem' }, icon('whatsapp'), 'پیام واتساپ');
    wa.addEventListener('click', () => {
      const url = waUrl(m, isMobileDevice());
      closePop();
      if (isMobileDevice()) location.href = url; else window.open(url, '_blank', 'noopener');
    });
    const pop = el('div', { class: 'pop-menu', role: 'menu' }, call, wa);
    pop.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closePop(true); } });
    call.addEventListener('click', () => closePop());
    (btn.closest && btn.closest('dialog') || document.body).append(pop);
    const r = btn.getBoundingClientRect ? btn.getBoundingClientRect() : { left: 0, bottom: 0 };
    pop.style.top = (r.bottom + 4) + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, (typeof innerWidth === 'number' ? innerWidth : 600) - 190)) + 'px';
    const off = (ev) => { if (!pop.contains?.(ev.target) && ev.target !== btn) closePop(); };
    document.addEventListener('mousedown', off, true);
    openPop = { pop, btn, off };
    call.focus();
  });
  return btn;
}
