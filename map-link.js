import { el } from './ui.js';

// Map button of an account: valid latitude + longitude -> opens the place in a map (new window / the map app of the phone).
const NS = 'http://www.w3.org/2000/svg';
function pinIcon() {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, String(v));
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z');
  const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', '12'); c.setAttribute('cy', '10'); c.setAttribute('r', '3');
  svg.append(p, c);
  return svg;
}

export const toCoord = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
export function validCoords(lat, lon) {
  const a = toCoord(lat), b = toCoord(lon);
  return a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b) && a >= -90 && a <= 90 && b >= -180 && b <= 180;
}

// Android: geo: link (the phone offers its installed map apps); iPhone/iPad: Apple Maps; computer: Google Maps in a new tab.
export function mapUrl(lat, lon, name = '') {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '', q = `${lat},${lon}`;
  if (/Android/i.test(ua)) return { url: `geo:${q}?q=${q}(${encodeURIComponent(name)})`, sameWindow: true };
  if (/iPhone|iPad|iPod/i.test(ua)) return { url: `https://maps.apple.com/?ll=${q}&q=${encodeURIComponent(name || 'مقصد')}`, sameWindow: false };
  return { url: `https://www.google.com/maps/search/?api=1&query=${q}`, sameWindow: false };
}

// getAccount() returns the account object (it is read when you click and when sync() is called).
export function mapButton(getAccount) {
  const b = el('button', { type: 'button', class: 'btn map-btn' });
  b.append(pinIcon());
  b.sync = () => {
    const a = getAccount(), ok = validCoords(a.latitude, a.longitude);
    b.disabled = !ok;
    b.title = ok ? 'نمایش روی نقشه' : 'برای نقشه، عرض و طول جغرافیایی معتبر وارد کنید';
    b.setAttribute('aria-label', b.title);
  };
  b.addEventListener('click', () => {
    const a = getAccount();
    if (!validCoords(a.latitude, a.longitude)) return;
    const { url, sameWindow } = mapUrl(Number(a.latitude), Number(a.longitude), a.name || '');
    if (sameWindow) location.href = url; else window.open(url, '_blank', 'noopener');
  });
  b.sync();
  return b;
}
