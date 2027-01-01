// ALL Supabase calls go through this file. Writes return errors to the dialog (shown inline); reads toast once.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { createClient } from './supabase-lite.js';
import { toastError } from './ui.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export async function run(query, { quiet = false } = {}) {
  try {
    const { data, error } = await query;
    if (error) throw error;
    return data;
  } catch (e) {
    if (!quiet) toastError(e);
    throw e;
  }
}
const q = (query) => run(query, { quiet: true });

// Reads of the big lists (accounts, persons, tasks) are kept in memory for 30 seconds so moving between pages is instant.
// Every write clears the cache, so you always see your own changes immediately.
const CACHE_MS = 30000;
const cache = new Map();
const cached = (key, fn) => {
  const c = cache.get(key);
  if (c && Date.now() - c.t < CACHE_MS) return c.p;
  const p = fn().catch((e) => { cache.delete(key); throw e; });
  cache.set(key, { t: Date.now(), p });
  return p;
};
const bust = (r) => { cache.clear(); return r; };
const w = (query) => q(query).then(bust);   // a write
// A write whose error text was written for the user (raised inside the database function).
const rpcw = async (query) => { try { return await w(query); } catch (e) { if (e && (e.code === 'P0001' || e.code === '42501') && e.message) e.userMessage = e.message; throw e; } };

export const PAGE = 50;
// Editable lists (settings) and how they are ordered.
export const LISTS = { task_users: ['name', 'id'], task_statuses: ['sort', 'id'], task_types: ['sort', 'id'], products: ['id'], activity_fields: ['name', 'id'] };
const ordered = (query, cols) => cols.reduce((x, c) => x.order(c), query);
const assertList = (table) => { if (!LISTS[table]) throw new Error('invalid list ' + table); };

// PostgREST returns at most 1000 rows per request. The first request also returns the total count,
// then all remaining pages are fetched in parallel (much faster than one page after another).
async function pagedAll(table, select, order, refine = (x) => x) {
  const page = (from, opts) => refine(ordered(sb.from(table).select(select, opts), order)).range(from, from + 999);
  const { data, count, error } = await page(0, { count: 'exact' });
  if (error) throw error;
  if (!count || data.length >= count) return data;
  const starts = [];
  for (let from = 1000; from < count; from += 1000) starts.push(from);
  const rest = await Promise.all(starts.map((from) => q(page(from, {}))));
  return data.concat(...rest);
}

export const api = {
  // Forget the cached lists (done when someone logs in or out: the lists differ per user)
  clearCache: () => cache.clear(),
  getMyProfile: (uid, opts) => run(sb.from('profiles').select('user_id,display_name,role,active,is_admin,avatar,task_user_id,allowed_menus').eq('user_id', uid).maybeSingle(), opts),

  // ---- admin: login accounts (e-mail, link to a task user, menu access, password)
  adminListUsers: () => q(sb.rpc('rpc_admin_list_users', {})),
  // ---- admin: which accounts a restricted user may see (profiles.all_accounts = false)
  adminSetUserScope: (user, all) => rpcw(sb.rpc('rpc_admin_set_user_scope', { p_user: user, p_all: all })),
  adminGrantAccounts: (user, ids) => rpcw(sb.rpc('rpc_admin_grant_accounts', { p_user: user, p_accounts: ids })),
  adminRevokeAccounts: (user, ids) => rpcw(sb.rpc('rpc_admin_revoke_accounts', { p_user: user, p_accounts: ids })),
  adminUserBlocks: (user) => q(sb.rpc('rpc_admin_user_blocks', { p_user: user })),
  adminUnblockAccounts: (user, ids) => rpcw(sb.rpc('rpc_admin_unblock_accounts', { p_user: user, p_accounts: ids })),
  adminUserAccounts: (user) => q(sb.rpc('rpc_admin_user_accounts', { p_user: user })),
  accountAccessUsers: (account) => q(sb.rpc('rpc_account_access_users', { p_account: account })),
  adminSetPassword: (user, password) => rpcw(sb.rpc('rpc_admin_set_password', { p_user: user, p_password: password })),
  adminSetUserAccess: (user, taskUser, menus, active) => rpcw(sb.rpc('rpc_admin_set_user_access', { p_user: user, p_task_user: taskUser, p_menus: menus, p_active: active })),

  // ---- editable lists
  listRows: (table) => { assertList(table); return q(ordered(sb.from(table).select('*'), LISTS[table])); },
  addRow: (table, row) => { assertList(table); return w(sb.from(table).insert(row).select().single()); },
  updateRow: (table, id, patch) => { assertList(table); return w(sb.from(table).update(patch).eq('id', id).select().single()); },
  deleteRow: async (table, id) => {
    assertList(table);
    const rows = await w(sb.from(table).delete().eq('id', id).select());
    if (!rows || !rows.length) throw Object.assign(new Error('x'), { userMessage: 'حذف انجام نشد.' });
  },

  // ---- accounts
  accounts: () => cached('accounts', () => pagedAll('accounts', 'id,code,name,landline,city,district,address,field_id,status,importance,latitude,longitude,gln,software,image_url,notes,activity_fields(name)', ['name', 'id'])),
  accountNames: () => cached('accountNames', () => pagedAll('accounts', 'id,name', ['name', 'id'], (x) => x.eq('status', 'active'))),
  account: (id) => q(sb.from('accounts').select('*,activity_fields(name)').eq('id', id).maybeSingle()),
  createAccount: (row) => w(sb.from('accounts').insert(row).select().single()),
  updateAccount: (id, patch) => w(sb.from('accounts').update(patch).eq('id', id).select().single()),

  // ---- persons (contacts)
  persons: () => cached('persons', () => pagedAll('contacts', 'id,first_name,last_name,mobile,extra_mobiles,contact_phone_choice(mobile),job_title,notes,account_contacts(status,accounts(id,name))', ['last_name', 'first_name', 'id'])),
  accountPersons: async (accountId) => {
    const rows = await q(sb.from('account_contacts').select('contacts(id,first_name,last_name,mobile,extra_mobiles,contact_phone_choice(mobile),job_title,notes)').eq('account_id', accountId).eq('status', 'active'));
    return rows.map((r) => r.contacts).filter(Boolean).sort((a, b) => String(a.last_name).localeCompare(String(b.last_name), 'fa'));
  },
  // Who already owns this mobile number (used to explain a duplicate-mobile error).
  personByMobile: async (mobile) => (await q(sb.from('contacts').select('id,first_name,last_name').or(`mobile.eq.${mobile},extra_mobiles.cs.{${mobile}}`).limit(1)))[0] || null,
  person: (id) => q(sb.from('contacts').select('id,first_name,last_name,mobile,extra_mobiles,contact_phone_choice(mobile),job_title,notes').eq('id', id).maybeSingle()),
  setDefaultMobile: (contactId, mobile) => w(sb.from('contact_phone_choice').upsert({ contact_id: contactId, mobile }, { onConflict: 'contact_id,user_id' })),
  // Active accounts a person belongs to: [{ id, name }]
  personLinks: async (personId) => (await q(sb.from('account_contacts').select('accounts(id,name)').eq('contact_id', personId).eq('status', 'active'))).map((r) => r.accounts).filter(Boolean),
  // ---- tags (settings: create / rename / delete; accounts: attach)
  // ids of the tags this user attaches most often (fills up with the most used tags overall)
  myTopTags: async (n = 5) => (await q(sb.rpc('rpc_my_top_tags', { p_limit: n }))).map((r) => r.tag_id),
  tags: () => cached('tags', () => q(sb.from('tags').select('*').order('name'))),
  accountTags: () => cached('accountTags', () => pagedAll('account_tags', 'account_id,tag_id', ['account_id', 'tag_id'])),
  accountTagIds: async (accountId) => (await q(sb.from('account_tags').select('tag_id').eq('account_id', accountId))).map((r) => r.tag_id),
  createTag: (row) => w(sb.from('tags').insert(row).select().single()),
  updateTag: (id, patch) => w(sb.from('tags').update(patch).eq('id', id).select().single()),
  deleteTag: async (id) => { const rows = await w(sb.from('tags').delete().eq('id', id).select()); if (!rows || !rows.length) throw Object.assign(new Error('x'), { userMessage: 'حذف انجام نشد.' }); },
  setAccountTags: (accountId, tagIds) => rpcw(sb.rpc('rpc_set_account_tags', { p_account: accountId, p_tags: tagIds })).then(bust),
  bulkTagAccounts: (ids, tagIds, remove = false) => rpcw(sb.rpc('rpc_bulk_tag_accounts', { p_accounts: ids, p_tags: tagIds, p_remove: remove })).then(bust),

  // Last task of every account / person (views v_account_last_task, v_person_last_task) - cached
  accountLastTasks: () => cached('accLast', () => pagedAll('v_account_last_task', '*', ['account_id'])),
  personLastTasks: () => cached('perLast', () => pagedAll('v_person_last_task', '*', ['person_id'])),

  // Primary person of an account, as the current user sees it (own choice, else the default = first defined person)
  accountPrimary: (accountId) => q(sb.from('v_account_primary').select('contact_id').eq('account_id', accountId).maybeSingle()),
  // Sales status of every account for every product (account_id, product_id, stage) - one request set, cached
  allOpps: () => cached('allOpps', () => pagedAll('opportunities', 'account_id,product_id,stage,closed_at', ['account_id', 'product_id', 'id'])),
  // all tasks whose status kind is todo / done / cancelled (paged, newest data, not cached)
  tasksByKind: (kind) => pagedAll('v_tasks', '*', ['due_date', 'due_time', 'id'], (x) => x.eq('status_kind', kind)),
  accountPrimaries: () => cached('primaries', () => pagedAll('v_account_primary', 'account_id,contact_id,person_name,job_title,mobile', ['account_id'])),
  setPrimaryPerson: (accountId, contactId) => w(sb.from('account_primary_choice').upsert({ account_id: accountId, contact_id: contactId }, { onConflict: 'account_id,user_id' })),
  createPerson: (row) => w(sb.from('contacts').insert(row).select('id').single()),
  updatePerson: (id, patch) => w(sb.from('contacts').update(patch).eq('id', id).select('id').single()),
  // A person belongs to one account in the UI: archive other links, then link (or leave unlinked).
  setPersonAccount: async (personId, accountId) => {
    await w(sb.from('account_contacts').update({ status: 'archived', is_primary: false }).eq('contact_id', personId));
    if (accountId) await w(sb.rpc('rpc_link_contact', { p_account: accountId, p_contact: personId, p_role: null, p_primary: false }));
  },

  // ---- sales status of a product on an account
  activeProducts: () => q(sb.from('products').select('id,name').eq('active', true).order('id')),
  accountOpps: (accountId) => q(sb.from('opportunities').select('id,product_id,stage').eq('account_id', accountId)),
  // closed_at is sent too: when the row is brand new (insert) the database trigger does not run, and the weekly report counts wins by closed_at.
  setProductStatus: (account_id, product_id, stage) => w(sb.from('opportunities').upsert({ account_id, product_id, stage, closed_at: stage === 'Won' || stage === 'Lost' ? new Date().toISOString() : null }, { onConflict: 'account_id,product_id' })),
  // ---- bulk edit: ids + a patch (only the keys present are changed), returns how many rows were updated
  bulkUpdateTasks: (ids, patch) => rpcw(sb.rpc('rpc_bulk_update_tasks', { p_ids: ids, p_patch: patch })),
  bulkUpdateAccounts: (ids, patch) => rpcw(sb.rpc('rpc_bulk_update_accounts', { p_ids: ids, p_patch: patch })),
  bulkUpdatePersons: (ids, patch) => rpcw(sb.rpc('rpc_bulk_update_persons', { p_ids: ids, p_patch: patch })),

  // ---- deletion (database functions keep a recoverable copy in deletion_log)
  deleteTask: (id) => rpcw(sb.rpc('rpc_delete_task', { p_id: id })),
  accountUsage: (id) => q(sb.rpc('rpc_account_usage', { p_id: id })),
  deleteAccount: (id) => rpcw(sb.rpc('rpc_delete_account', { p_id: id })),
  deletePerson: (id) => rpcw(sb.rpc('rpc_delete_person', { p_id: id })),

  // ---- reminders: tasks of one task user with the alarm bell on, dated between two ISO dates (inclusive)
  myReminders: (taskUserId, fromIso, toIso) => q(sb.from('v_tasks').select('id,account_id,account_name,description,due_date,due_time,status_kind,person_name')
    .eq('user_id', taskUserId).eq('reminder', true).or(`and(due_date.gte.${fromIso},due_date.lte.${toIso})`)),

  // Tasks with the alarm bell on, dated today or later (the page keeps only the ones still to do and in the future)
  upcomingReminders: (fromIso) => q(sb.from('v_tasks').select('*').eq('reminder', true).gte('due_date', fromIso).order('due_date').order('due_time')),
  // The rows behind a number of the weekly report. kind: won | meetings | new_touched
  weeklyDetail: (day, kind, product = null, status = null) => q(sb.rpc('rpc_weekly_detail', { p_day: day, p_kind: kind, p_product: product, p_status: status })),
  // Weekly performance (Saturday..Friday) of the week containing `day` (ISO date, default = this week).
  weeklyReport: (day = null) => q(sb.rpc('rpc_weekly_report', day ? { p_day: day } : {})),

  // ---- tasks
  tasksPage: async (statusId, page) => {
    let query = sb.from('v_tasks').select('*', { count: 'exact' });
    if (statusId) query = query.eq('status_id', statusId);
    query = query.order('due_date', { ascending: false }).order('due_time', { ascending: false }).order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    const { data, count, error } = await query;
    if (error) throw error;
    return { rows: data, count };
  },
  auditList: (before, unread) => q(sb.rpc('rpc_audit_list', { p_before: before, p_unread: unread })),
  auditUnread: () => q(sb.rpc('rpc_audit_unread', {})),
  auditMark: (id, read) => q(sb.rpc('rpc_audit_mark', { p_id: id, p_read: read })),
  auditViewers: () => q(sb.from('audit_viewers').select('*')),
  setAuditViewer: (viewer, target, on) => q(on ? sb.from('audit_viewers').insert({ viewer, target }) : sb.from('audit_viewers').delete().eq('viewer', viewer).eq('target', target)),
  task: (id) => q(sb.from('v_tasks').select('*').eq('id', id).maybeSingle()),
  tasksOnDate: (iso) => cached('day:' + iso, () => q(sb.from('v_tasks').select('*').eq('due_date', iso).order('due_time'))),
  // Day plan: one user's tasks on one day, ordered by time.
  userTasksOnDate: (userId, iso) => q(sb.from('v_tasks').select('*').eq('user_id', userId).eq('due_date', iso).order('due_time')),
  accountTasks: (accountId) => q(sb.from('v_tasks').select('*').eq('account_id', accountId).order('due_date', { ascending: false }).order('due_time', { ascending: false }).limit(50)),
  createTask: (row) => w(sb.from('tasks').insert(row).select('id').single()),
  updateTask: (id, patch) => w(sb.from('tasks').update(patch).eq('id', id).select('id').single()),
  dashboard: () => q(sb.from('v_dashboard_simple').select('*').maybeSingle()),

  // ---- global search: accounts + persons + tasks in one call (database function rpc_global_search)
  globalSearch: (text) => q(sb.rpc('rpc_global_search', { q: text })),

  // ---- backup: pages through a table 1000 rows at a time in a stable order
  exportPage: (table, columns, order, from) => q(ordered(sb.from(table).select(columns.join(',')), order).range(from, from + 999)),

  // ---- per-user preferences, profile
  getPrefs: () => q(sb.from('user_prefs').select('key,value')),
  savePref: (key, value) => q(sb.from('user_prefs').upsert({ key, value }, { onConflict: 'user_id,key' })),
  updateMyProfile: ({ name = null, avatar = null, clearAvatar = false }) => q(sb.rpc('rpc_update_my_profile', { p_name: name, p_avatar: avatar, p_clear_avatar: clearAvatar })),

  // ---- person <-> account links (a person may belong to several accounts)
  linkPerson: (accountId, personId) => w(sb.rpc('rpc_link_contact', { p_account: accountId, p_contact: personId, p_role: null, p_primary: false })),
  unlinkPerson: (accountId, personId) => w(sb.from('account_contacts').update({ status: 'archived', is_primary: false }).eq('account_id', accountId).eq('contact_id', personId)),

  // ---- all tasks (the table sorts / filters / pages them in the browser)
  allTasks: () => cached('allTasks', () => pagedAll('v_tasks', '*', ['due_date', 'due_time', 'id'])),

  // ---- bulk writes for Excel import
  bulkInsert: (table, rows, select = 'id') => { if (!BULK.includes(table)) throw new Error('invalid table ' + table); return w(sb.from(table).insert(rows).select(select)); },
  bulkUpsertOpps: (rows) => w(sb.from('opportunities').upsert(rows, { onConflict: 'account_id,product_id' })),
};
const BULK = ['accounts', 'contacts', 'account_contacts', 'tasks', 'products', 'task_users', 'task_statuses', 'task_types', 'activity_fields'];
