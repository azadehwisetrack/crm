import { renderPerson } from './page-person.js';
import { el, clear, initNetworkBanner, installInputNormalizer } from './ui.js';
import { icon } from './icons.js';
import { t, NAV, menuOfPath } from './i18n.js';
import * as auth from './auth.js';
import { route, dispatch, currentPath } from './router.js';
import { setActions, installShortcuts } from './shortcuts.js';
import { getPref, setPref } from './prefs.js';
import { createGlobalSearch } from './globalsearch.js';
import { startReminders, stopReminders } from './reminders.js';
import { installInfoTips } from './info-tips.js';
import { renderLogin } from './page-login.js';
import { renderDashboard } from './page-dashboard.js';
import { renderAccounts } from './page-accounts.js';
import { renderAccount } from './page-account.js';
import { renderPersons } from './page-persons.js';
import { renderTasks } from './page-tasks.js';
import { renderPlan } from './page-plan.js';
import { logBell } from './log.js';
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
route('/person/:id', { roles: ALL, render: renderPerson });
route('/persons', { roles: ALL, render: renderPersons });
route('/tasks', { roles: ALL, render: renderTasks });
route('/plan', { roles: ALL, render: renderPlan });
route('/profile', { roles: ALL, render: renderProfile });
route('/settings', { roles: ['admin'], render: renderSettings });       // settings: admin only
route('/settings/:tab', { roles: ['admin'], render: renderSettings });

let view = null, nav = null, shell = null, menuBtn = null;
const roleKey = () => (auth.state.profile?.is_admin ? 'admin' : 'user');
// null = every menu. Admins always see everything; others see the menus the admin ticked for them (settings > حساب‌های ورود).
const allowedMenus = () => { const p = auth.state.profile; return !p || p.is_admin || !p.allowed_menus ? null : p.allowed_menus; };
const menuOk = (path) => { const al = allowedMenus(), m = menuOfPath(path); return !al || !m || al.includes(m); };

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
  const search = createGlobalSearch();
  setActions([
    { id: 'new-task', label: 'ایجاد کار جدید', run: () => openTaskDialog({ onSaved: show }) },
    { id: 'new-account', label: 'ایجاد اکانت جدید', run: () => openAccountDialog({ onSaved: (a) => { location.hash = '#/account/' + a.id; } }) },
    { id: 'new-person', label: 'ایجاد شخص جدید', run: () => openPersonDialog({ onSaved: show }) },
    ...[['go-dashboard', 'رفتن به داشبورد', '/dashboard'], ['go-accounts', 'رفتن به اکانت‌ها', '/accounts'], ['go-persons', 'رفتن به اشخاص', '/persons'], ['go-tasks', 'رفتن به کارها', '/tasks'], ['go-plan', 'رفتن به برنامهٔ روز', '/plan']]
      .filter(([, , path]) => menuOk(path)).map(([id, label, path]) => ({ id, label, run: go(path) })),
    ...(admin ? [{ id: 'go-settings', label: 'رفتن به تنظیمات', run: go('/settings') }] : []),
    { id: 'go-profile', label: 'رفتن به پروفایل', run: go('/profile') },
    { id: 'global-search', label: 'رفتن به جستجوی سراسری', run: () => search.focus() },
    { id: 'focus-search', label: 'رفتن به جستجوی جدول', run: () => { const i = document.querySelector('.dt-search input'); if (i) i.focus(); } },
  ]);
  // Menu links keep a title + aria-label so they stay understandable when the menu is collapsed to icons.
  nav = el('nav', { class: 'side-nav', 'aria-label': 'منوی اصلی' }, NAV.filter((n) => (!n[3] || admin) && menuOk(n[0])).map(([path, label, ic]) => el('a', { href: '#' + path, title: label, 'aria-label': label }, icon(ic, 19), el('span', {}, label))));
  nav.insertBefore(logBell('side-link log-bell'), nav.querySelector('a[href="#/settings"]'));   // just above settings
  const logoutBtn = el('button', { type: 'button', class: 'side-link', title: 'خروج' }, icon('logout', 19), el('span', {}, t.logout));
  logoutBtn.addEventListener('click', () => auth.logout());
  const me = el('a', { class: 'side-me', href: '#/profile', title: 'پروفایل' }, avatarNode(p, 36), el('span', { class: 'me-text' }, el('b', {}, p.display_name), el('small', { class: 'muted' }, admin ? 'مدیر سیستم' : 'کاربر')));
  const brand = () => el('div', { class: 'brand' }, el('span', { class: 'brand-mark sm' }, 'N'), el('span', {}, t.appName));

  // Collapsible side menu (desktop): only icons are shown when collapsed. The choice is saved per user.
  const collapseBtn = el('button', { type: 'button', class: 'icon-btn collapse-btn' });
  const setCollapsed = (c, persist) => {
    shell.classList.toggle('collapsed', c);
    collapseBtn.replaceChildren(icon(c ? 'left' : 'right', 18));
    const label = c ? 'باز کردن منو' : 'جمع کردن منو';
    collapseBtn.setAttribute('aria-label', label); collapseBtn.setAttribute('title', label); collapseBtn.setAttribute('aria-expanded', String(!c));
    if (persist) setPref('ui:sidebar-collapsed', c);
  };
  collapseBtn.addEventListener('click', () => setCollapsed(!shell.classList.contains('collapsed'), true));
  const sideBrand = brand(); sideBrand.append(collapseBtn);

  const sidebar = el('aside', { class: 'sidebar', id: 'sidebar' }, sideBrand, nav, el('div', { class: 'side-foot' }, me, logoutBtn));
  menuBtn = el('button', { type: 'button', class: 'icon-btn menu-btn', 'aria-label': 'باز و بسته کردن منو', 'aria-expanded': 'false', 'aria-controls': 'sidebar' }, icon('menu', 22));
  menuBtn.addEventListener('click', () => setNavOpen(!shell.classList.contains('nav-open')));
  // The top bar (with the global search) is on every page; the menu button, brand and avatar only show on small screens.
  const topbar = el('header', { class: 'topbar' }, menuBtn, brand(), search.root, logBell('icon-btn log-bell top-bell'), el('a', { class: 'top-me', href: '#/profile', 'aria-label': 'پروفایل' }, avatarNode(p, 32)));
  const overlay = el('div', { class: 'overlay' });
  overlay.addEventListener('click', () => setNavOpen(false));
  view = el('main', { id: 'view', tabindex: '-1' });
  const skip = el('button', { type: 'button', class: 'skip' }, 'رفتن به محتوای صفحه');
  skip.addEventListener('click', () => view.focus());
  shell = el('div', { class: 'shell' }, sidebar, overlay, el('div', { class: 'main-col' }, topbar, view));
  setCollapsed(!!getPref('ui:sidebar-collapsed', false), false);
  clear(root);
  root.append(skip, shell);
  startReminders(p);
  show();
}

async function show() {
  if (!auth.state.profile || !view) return;
  setNavOpen(false);
  const path = currentPath();
  if (!menuOk(path)) {                                   // this menu is switched off for the user: go to the first allowed one
    const first = NAV.find((n) => !n[3] && menuOk(n[0]));
    if (first && path !== first[0]) { location.hash = '#' + first[0]; return; }
    clear(view); view.append(el('div', { class: 'card' }, t.forbidden)); markNav(); return;
  }
  await dispatch(view, roleKey());
  markNav();
}

function render() {
  if (!auth.state.profile) { stopReminders(); view = null; nav = null; shell = null; setActions([]); renderLogin(root, { onLogin: auth.login }); } else renderShell();
}

async function boot() {
  // the service worker (sw.js) makes the browser re-check every file on each load, so uploaded updates always arrive
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  initNetworkBanner();
  installInputNormalizer();
  installShortcuts();
  installInfoTips();                    // guidance texts become a small (i) icon with the text on hover / click
  auth.onChange(render);
  window.addEventListener('hashchange', show);
  await auth.init();
  render();
}
boot().catch((e) => { console.error(e); root.append(el('div', { class: 'card error' }, 'برنامه راه‌اندازی نشد. صفحه را دوباره بارگذاری کنید.')); });
