import { sb, api } from './api.js';
import { loadPrefs, clearPrefs, flushPrefs } from './prefs.js';
import { t } from './i18n.js';

export const state = { session: null, profile: null };
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const notify = () => listeners.forEach((fn) => fn());
const persian = (msg) => Object.assign(new Error(msg), { isPersian: true });

// Throws when the profile cannot be read (offline, server error): that is not the same as "no access".
async function loadProfile() {
  if (!state.session) { state.profile = null; return; }
  const p = await api.getMyProfile(state.session.user.id, { quiet: true });
  state.profile = p && p.active ? p : null;
}

export async function init() {
  const { data } = await sb.auth.getSession();
  state.session = data.session;
  await loadProfile();
  if (state.session && !state.profile) { await sb.auth.signOut(); state.session = null; }
  if (state.profile) await loadPrefs();
  // Do not call supabase APIs inside this callback (can deadlock); only record the sign-out.
  sb.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && state.session) {
      state.session = null; state.profile = null;
      setTimeout(notify, 0);
    }
  });
}

export async function login(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) {
    if (/invalid login/i.test(error.message)) throw persian(t.loginFailed);
    throw error;
  }
  state.session = data.session;
  try { await loadProfile(); } catch (e) { await sb.auth.signOut(); state.session = null; throw e; }
  if (!state.profile) {
    await sb.auth.signOut();
    state.session = null;
    throw persian(t.noProfile);
  }
  api.clearCache();
  await loadPrefs();
  notify();
}

export async function logout() {
  try { await flushPrefs(); } catch { /* best effort: never block logout */ }
  await sb.auth.signOut();
  state.session = null; state.profile = null; clearPrefs(); api.clearCache();
  notify();
}

export async function refreshProfile() { await loadProfile(); notify(); }

// Verifies the current password first, then sets the new one.
export async function changePassword(current, next) {
  const email = state.session?.user?.email;
  const chk = await sb.auth.signInWithPassword({ email, password: current });
  if (chk.error) throw persian('رمز فعلی درست نیست.');
  const r = await sb.auth.updatePassword(next);
  if (r.error) throw persian('رمز جدید پذیرفته نشد: ' + (r.error.message || ''));
}
