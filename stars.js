import { el, toast, friendlyError } from './ui.js';

// Five stars = how important an account is (0..5). Same value for everybody; whoever may edit the account may change it.
// Click star n to set n stars; click the star that is already the last lit one to switch all off.
// save(n) must store the value (throws on error); the stars update at once and go back if saving fails.
export function starsEl(value, save, { readonly = false } = {}) {
  let cur = Number(value) || 0;
  const wrap = el('span', { class: 'stars', role: 'group', 'aria-label': 'اهمیت اکانت (ستاره)' });
  function draw() {
    wrap.replaceChildren(...[1, 2, 3, 4, 5].map((n) => {
      const b = el('button', { type: 'button', class: 'star' + (n <= cur ? ' on' : ''), title: `${n} ستاره`, 'aria-label': `${n} ستاره`, 'aria-pressed': String(n <= cur), disabled: readonly }, '★');
      b.addEventListener('click', async () => {
        const next = cur === n ? 0 : n, prev = cur;
        cur = next; draw();
        try { await save(next); } catch (e) { console.error(e); cur = prev; draw(); toast(e.userMessage || friendlyError(e), 'error'); }
      });
      return b;
    }));
  }
  draw();
  return wrap;
}
export const starsText = (n) => (n ? `${n} ستاره` : 'بدون ستاره');
