import { api } from './api.js';

// Per-user preferences (table layouts, shortcuts...). Stored in the database per login, so they follow the user
// to any device and never affect other users.
let cache = {};
const timers = {};

export async function loadPrefs() {
  cache = {};
  try { for (const r of await api.getPrefs()) cache[r.key] = r.value; } catch (e) { console.error(e); }
}
export const clearPrefs = () => { cache = {}; };
export const getPref = (key, fallback = null) => (cache[key] !== undefined ? cache[key] : fallback);
export function setPref(key, value) {
  cache[key] = value;
  clearTimeout(timers[key]);
  timers[key] = setTimeout(() => api.savePref(key, value).catch((e) => console.error(e)), 500);
}
