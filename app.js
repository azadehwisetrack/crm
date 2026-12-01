import { el, clear, initNetworkBanner, installInputNormalizer } from './ui.js';
import { icon } from './icons.js';
import { t, NAV } from './i18n.js';
import * as auth from './auth.js';
import { route, dispatch, currentPath } from './router.js';
import { setActions, installShortcuts } from './shortcuts.js';
import { renderLogin } from './page-login.js';
import { renderDashboard } from './page-dashboard.js';
import { renderAccounts } from './page-accounts.js';
import { renderAccount } from './page-account.js';
import { renderPersons } from './page-persons.js';
import { renderTasks } from './page-tasks.js';
import { renderSettings } from './page-settings.js';
import { renderProfile, avatarNode } from './page-profile.js';
import { openTaskDialog } from './dlg-task.js';
import { openAccountDialog } from './dlg-account.js';
import { openPersonDialog } from './dlg-person.js';

const root = document.getElementById('app');
const ALL = ['admin', 'user'];
route('/dashboard', { roles: ALL, render: renderDashboard });
route('/accounts', { roles: ALL, render: renderAccounts });
route('/account/:id', { roles: ALL, render: renderAccount });
route('/persons', { roles: ALL, render: renderPersons });
route('/tasks', { roles: ALL, render: renderTasks });
route('/profile', { roles: ALL, render: renderProfile });
route('/settings', { roles: ['admin'], render: renderSettings });       // settings: admin only
route('/settings/:tab', { roles: ['admin'], render: renderSettings });

let view = null, nav = null, shell = null, menuBtn = null;
const roleKey = () => (auth.state.profile?.is_admin ? 'admin' : 'user');

function markNav() {
  if (!nav) return;
  const p = currentPath();
  nav.querySelectorAll('a').forEach((a) => {
    const href = a.getAttribute('href').slice(1);
    const on = p === href || p.startsWith(href + '/') || (href === '/accounts' && p.startsWith('/account/'));
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}
function setNavOpen(open) {
  if (!shell) return;
  shell.classList.toggle('nav-open', open);
  if (menuBtn) menuBtn.setAttribute('aria-expanded', String(open));
}

function renderShell() {
  const p = auth.state.profile, admin = !!p.is_admin;
  const go = (path) => () => { location.hash = '#' + path; };
  setActions([
    { id: 'new-task', label: 'ایجاد کار جدید', run: () => openTaskDialog({ onSaved: show }) },
    { id: 'new-account', label: 'ایجاد اکانت جدید', run: () => openAccountDialog({ onSaved: (a) => { location.hash = '#/account/' + a.id; } }) },
    { id: 'new-person', label: 'ایجاد شخص جدید', run: () => openPersonDialog({ onSaved: show }) },
    { id: 'go-dashboard', label: 'رفتن به داشبورد', run: go('/dashboard') }, { id: 'go-accounts', label: 'رفتن به اکانت‌ها', run: go('/accounts') },
    { id: 'go-persons', label: 'رفتن به اشخاص', run: go('/persons') }, { id: 'go-tasks', label: 'رفتن به کارها', run: go('/tasks') },
    ...(admin ? [{ id: 'go-settings', label: 'رفتن به تنظیمات', run: go('/settings') }] : []),
    { id: 'go-profile', label: 'رفتن به پروفایل', run: go('/profile') },
    { id: 'focus-search', label: 'رفتن به جستجوی جدول', run: () => { const i = document.querySelector('.dt-search input'); if (i) i.focus(); } },
  ]);
  nav = el('nav', { class: 'side-nav', 'aria-label': 'منوی اصلی' }, NAV.filter((n) => !n[3] || admin).map(([path, label, ic]) => el('a', { href: '#' + path }, icon(ic, 19), el('span', {}, label))));
  const logoutBtn = el('button', { type: 'button', class: 'side-link', title: 'خروج' }, icon('logout', 19), el('span', {}, t.logout));
  logoutBtn.addEventListener('click', () => auth.logout());
  const me = el('a', { class: 'side-me', href: '#/profile', title: 'پروفایل' }, avatarNode(p, 36), el('span', { class: 'me-text' }, el('b', {}, p.display_name), el('small', { class: 'muted' }, admin ? 'مدیر سیستم' : 'کاربر')));
  const brand = () => el('div', { class: 'brand' }, el('span', { class: 'brand-mark sm' }, 'N'), el('span', {}, t.appName));
  const sidebar = el('aside', { class: 'sidebar', id: 'sidebar' }, brand(), nav, el('div', { class: 'side-foot' }, me, logoutBtn));
  menuBtn = el('button', { type: 'button', class: 'icon-btn menu-btn', 'aria-label': 'باز و بسته کردن منو', 'aria-expanded': 'false', 'aria-controls': 'sidebar' }, icon('menu', 22));
  menuBtn.addEventListener('click', () => setNavOpen(!shell.classList.contains('nav-open')));
  const topbar = el('header', { class: 'topbar' }, menuBtn, brand(), el('a', { class: 'top-me', href: '#/profile', 'aria-label': 'پروفایل' }, avatarNode(p, 32)));
  const overlay = el('div', { class: 'overlay' });
  overlay.addEventListener('click', () => setNavOpen(false));
  view = el('main', { id: 'view', tabindex: '-1' });
  const skip = el('button', { type: 'button', class: 'skip' }, 'رفتن به محتوای صفحه');
  skip.addEventListener('click', () => view.focus());
  shell = el('div', { class: 'shell' }, sidebar, overlay, el('div', { class: 'main-col' }, topbar, view));
  clear(root);
  root.append(skip, shell);
  show();
}

async function show() {
  if (!auth.state.profile || !view) return;
  setNavOpen(false);
  await dispatch(view, roleKey());
  markNav();
}

function render() {
  if (!auth.state.profile) { view = null; nav = null; shell = null; setActions([]); renderLogin(root, { onLogin: auth.login }); } else renderShell();
}

async function boot() {
  initNetworkBanner();
  installInputNormalizer();
  installShortcuts();
  auth.onChange(render);
  window.addEventListener('hashchange', show);
  await auth.init();
  render();
}
boot().catch((e) => { console.error(e); root.append(el('div', { class: 'card error' }, 'برنامه راه‌اندازی نشد. صفحه را دوباره بارگذاری کنید.')); });
