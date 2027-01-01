import { api } from './api.js';
import { toCsv } from './csv.js';
import { makeZip } from './zip.js';
import { todayTehran } from './jalali.js';

export const BACKUP_KEY = 'crm_last_backup_at';

// Every column of every business table is exported (select *), so a column added later is never silently left out.
// `order` must be the primary key, to keep paging stable.
const table = (name, ...order) => ({ name, order: order.length ? order : ['id'] });
export const TABLES = [
  table('accounts'), table('contacts'), table('account_contacts', 'account_id', 'contact_id'), table('opportunities'), table('stage_history'),
  table('activities'), table('support_results'), table('tasks'), table('tags'), table('account_tags', 'account_id', 'tag_id'),
  table('account_access', 'account_id', 'user_id'), table('account_primary_choice', 'account_id', 'user_id'), table('products'), table('contact_phone_choice', 'contact_id', 'user_id'), table('task_users'), table('task_types'), table('task_statuses'),
  table('activity_fields'), table('lookups', 'kind', 'key'), table('settings', 'key'), table('audit_log'), table('audit_viewers', 'viewer', 'target'),
];
const GENERATED = ['name_norm', 'full_norm', 'desc_norm'];   // computed by the database from other columns

async function fetchAll(t) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = await api.exportPage(t.name, ['*'], t.order, from);
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

// One CSV per table inside one ZIP (avoids the browser's "multiple downloads" prompt).
export async function buildBackup(onProgress = () => {}) {
  const enc = new TextEncoder();
  const files = [], counts = {};
  for (const t of TABLES) {
    onProgress(`دریافت ${t.name}…`);
    const rows = await fetchAll(t);
    counts[t.name] = rows.length;
    files.push({ name: `${t.name}.csv`, data: enc.encode(toCsv(rows, rows.length ? Object.keys(rows[0]).filter((c) => !GENERATED.includes(c)) : t.order)) });
  }
  return { blob: makeZip(files), filename: `crm-backup-${todayTehran()}.zip`, counts };
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const markBackupDone = () => { try { localStorage.setItem(BACKUP_KEY, new Date().toISOString()); } catch { /* storage may be blocked */ } };
export function lastBackup() { try { return localStorage.getItem(BACKUP_KEY); } catch { return null; } }
