import { comboField } from './combobox.js';

// Searchable account chooser. getId() is the chosen account's id (or null); onPick(cb) fires when it changes; clear() empties it.
export function accountPicker(accounts, initialId = null, labelText = 'اکانت *') {
  const f = comboField(labelText, accounts.map((a) => ({ id: a.id, text: a.name })), { initialId, placeholder: 'عنوان اکانت را بنویسید…' });
  return { root: f.root, input: f.input, hint: f.hint, getId: () => f.getItem()?.id ?? null, onPick: (cb) => f.onChange((it) => cb(it ? it.id : null)), clear: () => { f.setItem(null); f.hint.textContent = ''; } };
}
