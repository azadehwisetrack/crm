// Guidance texts (small grey explanations under titles and inside forms) are hidden and replaced by an (i) icon in a circle.
// The text appears while the mouse is over the icon, or after a click / tap (click again, press Esc or click elsewhere to close).
// Rules: every <p class="muted small"> and <ul class="muted small"> is turned into an icon, plus long plain <p class="muted"> paragraphs (70+ letters).
// Add the attribute data-keep to a paragraph that must stay visible (for example a result message that changes).
const NS = 'http://www.w3.org/2000/svg';
const GUIDE = 'p.muted, ul.muted, ol.muted';
const SKIP = '.info-tip, .toasts, td, th, .dt-foot, [data-keep]';

function iconSvg() {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, String(v));
  const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '10');
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M12 7.5v5.5M12 16.5h.01');
  svg.append(c, p);
  return svg;
}

export function installInfoTips() {
  let pop = null, owner = null, pinned = false;
  const hide = () => { if (pop) pop.remove(); pop = null; owner = null; pinned = false; };
  function show(tip) {
    hide();
    pop = document.createElement('div');
    pop.className = 'info-pop'; pop.setAttribute('role', 'tooltip');
    pop.textContent = tip.dataset.tip || '';
    owner = tip;
    (tip.closest('dialog[open]') || document.body).append(pop);
    const r = tip.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px';
    pop.style.top = (r.bottom + 6 + h > innerHeight - 8 && r.top - h - 6 > 8 ? r.top - h - 6 : r.bottom + 6) + 'px';
  }
  const tipOf = (e) => (e.target.closest ? e.target.closest('.info-tip') : null);
  document.addEventListener('mouseover', (e) => { const t = tipOf(e); if (t && !pinned) show(t); });
  document.addEventListener('mouseout', (e) => { const t = tipOf(e); if (t && !pinned && !(e.relatedTarget && t.contains(e.relatedTarget))) hide(); });
  document.addEventListener('click', (e) => {
    const t = tipOf(e);
    if (t) { e.preventDefault(); if (pinned && owner === t) hide(); else { show(t); pinned = true; } return; }
    if (pop && !pop.contains(e.target)) hide();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pop) hide();
    else if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('info-tip')) { e.preventDefault(); e.target.click(); }
  }, true);
  window.addEventListener('hashchange', hide);

  function makeTip(text) {
    const tip = document.createElement('span');
    tip.className = 'info-tip'; tip.tabIndex = 0; tip.setAttribute('role', 'button');
    tip.setAttribute('aria-label', 'راهنما: ' + text); tip.dataset.tip = text;
    tip.append(iconSvg());
    return tip;
  }
  function convert(root) {
    if (!root || root.nodeType !== 1) return;
    const list = [...(root.matches && root.matches(GUIDE) ? [root] : []), ...root.querySelectorAll(GUIDE)];
    for (const e of list) {
      if (!e.isConnected || e.closest(SKIP)) continue;
      const small = e.classList.contains('small');
      const isList = e.tagName === 'UL' || e.tagName === 'OL';
      const text = (isList ? [...e.querySelectorAll('li')].map((li) => '• ' + li.textContent.replace(/\s+/g, ' ').trim()).join('\n') : e.textContent.replace(/\s+/g, ' ').trim());
      if (!text) continue;
      if (!small && (e.tagName !== 'P' || text.length < 70)) continue;       // short status lines stay; long plain paragraphs are guidance
      e.replaceWith(makeTip(text));
    }
  }
  let queued = false; const pending = new Set();
  const flush = () => { queued = false; for (const n of pending) convert(n); pending.clear(); };
  new MutationObserver((muts) => {
    for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) pending.add(n);
    if (pending.size && !queued) { queued = true; requestAnimationFrame(flush); }
  }).observe(document.body, { childList: true, subtree: true });
  convert(document.body);
}
