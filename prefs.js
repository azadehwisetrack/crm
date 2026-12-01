import { api } from './api.js';

// Per-user preferences (table layouts, sort, filters, shortcuts, menu state...). Stored in the database per login,
// so they follow the user to any device and survive logout. They never affect other users.
let cache = {};
const timers = {};
const pending = new Set();

export async function loadPrefs() {
  cache = {};
  try { for (const r of await api.getPrefs()) cache[r.key] = r.value; } catch (e) { console.error(e); }
}
export const clearPrefs = () => { cache = {}; };
export const getPref = (key, fallback = null) => (cache[key] !== undefined ? cache[key] : fallback);

function push(key) {
  clearTimeout(timers[key]); delete timers[key]; pending.delete(key);
  return api.savePref(key, cache[key]).catch((e) => console.error(e));
}
export function setPref(key, value) {
  cache[key] = value;
  pending.add(key);
  clearTimeout(timers[key]);
  timers[key] = setTimeout(() => push(key), 500);
}
// Saves everything that is still waiting (called before logout so no change is lost).
export const flushPrefs = () => Promise.all([...pending].map(push));
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { [...pending].forEach(push); });
