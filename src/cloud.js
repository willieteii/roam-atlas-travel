import { normalizeRecord, isBareWish } from './journal.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

// 雲端同步：localStorage 是工作副本，雲端（Supabase）保存每一筆資料的最新版本。
// 修改時間、待上傳與刪除標記存在獨立的中繼資料，不改變原有資料格式。
export const RECORDS_KEY = 'roam-travel-journal-v1';
export const PLANS_KEY = 'roam-plans';
export const META_KEY = 'roam-cloud-meta-v1';
export const SESSION_KEY = 'roam-cloud-session-v1';

const TABLE = 'travel_items';
const PAGE_SIZE = 500, BATCH_SIZE = 100, MAX_ROUNDS = 4;
// 啟用同步前就存在、沒有修改時間的資料。與雲端內容衝突時一律以雲端為準。
const LEGACY = 1;

const planId = /^[a-z0-9-]{1,100}$/i;
const keyOf = (kind, id) => kind + ':' + id;
const splitKey = key => [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];

export function normalizePlan(input) {
  const source = input !== null && typeof input === 'object' ? input : {days: input};
  const days = Number(source.days);
  if (!['number','string'].includes(typeof source.days) || !Number.isInteger(days) || days < 1 || days > 30) return null;
  return {days, direction: source.direction === 'reverse' ? 'reverse' : 'forward'};
}

// 內容指紋，用來判斷資料是否有變更（cyrb53，非安全用途）。
function fingerprint(data) {
  const text = JSON.stringify(Object.keys(data).sort().map(k => [k, data[k]]));
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// 本機資料轉為以 key 索引的項目。records／plans 為 null 代表讀不到。
function localEntries({records, plans}) {
  const entries = new Map();
  for (const raw of records || []) {
    const data = normalizeRecord(raw);
    if (data && !entries.has(keyOf('record', data.id))) entries.set(keyOf('record', data.id), data);
  }
  for (const [id, raw] of Object.entries(plans || {})) {
    const days = Number(raw?.days ?? raw);
    // 舊版行程天數超出範圍時，與畫面顯示相同，限制在 1–30 天。
    const data = normalizePlan(raw) || (days ? normalizePlan({days: Math.max(1, Math.min(30, Math.round(days))), direction: raw?.direction}) : null);
    if (data && planId.test(id)) entries.set(keyOf('plan', id), data);
  }
  return entries;
}

// 比對本機資料與中繼資料，為新增、修改與刪除的項目標上時間。
// items：{[key]: {t: 修改時間, h: 內容指紋, p?: 待上傳, d?: 已刪除}}；null 代表首次啟用。
export function scanChanges(items, local, {now, imported = false}) {
  const next = {}, entries = localEntries(local);
  for (const [key, data] of entries) {
    const old = items?.[key], h = fingerprint(data);
    if (!old) next[key] = {t: !items || imported ? LEGACY : now, h, p: true};
    else if (old.d || old.h !== h) next[key] = {t: Math.max(now, old.t + 1), h, p: true};
    else next[key] = old;
  }
  for (const [key, old] of Object.entries(items || {})) {
    if (entries.has(key)) continue;
    const readable = splitKey(key)[0] === 'record' ? local.records : local.plans;
    if (old.d) next[key] = old;
    // 整份資料遺失或損毀不等於使用者刪除：移除中繼資料，之後由雲端補回。
    else if (readable) next[key] = {t: Math.max(now, old.t + 1), h: '', p: true, d: true};
  }
  return next;
}

// 逐筆合併雲端資料，較新的修改優先。不修改傳入的物件。
export function mergeCloud({items, records, plans}, rows) {
  const next = {...items}, recordMap = new Map((records || []).map(r => [r.id, r])), nextPlans = {...plans};
  const seen = new Set(), conflicts = [];
  let ignored = 0, recordsChanged = false, plansChanged = false;
  const put = (kind, id, data) => {
    if (kind === 'record') { recordsChanged = true; if (data) recordMap.set(id, data); else recordMap.delete(id); }
    else { plansChanged = true; if (data) nextPlans[id] = data; else delete nextPlans[id]; }
  };
  for (const row of Array.isArray(rows) ? rows : []) {
    const kind = row?.kind, id = row?.id, t = Date.parse(row?.updated_at);
    const validId = typeof id === 'string' && (kind === 'plan' ? planId.test(id) : kind === 'record' && id.length > 0 && id.length <= 100);
    if (!validId || !Number.isFinite(t)) { ignored++; continue; }
    const key = keyOf(kind, id), local = next[key], deleted = row.deleted === true;
    seen.add(key);
    let data = null;
    if (!deleted) {
      if (row.data && typeof row.data === 'object') data = kind === 'plan' ? normalizePlan(row.data) : normalizeRecord({...row.data, id});
      if (!data || (kind === 'record' && data.id !== id)) {
        // 看不懂的雲端資料不套用；只有本機有尚未上傳的修改時才取代它。
        ignored++;
        if (local?.p) next[key] = {...local, t: Math.max(local.t, t + 1)};
        continue;
      }
    }
    const h = deleted ? '' : fingerprint(data);
    const remote = deleted ? {t, h, d: true} : {t, h};
    if (local && Boolean(local.d) === deleted && local.h === h) { next[key] = remote; continue; }
    const legacy = local?.p && local.t === LEGACY;
    if (local && !legacy && (local.t > t || (local.p && local.t === t))) { next[key] = {...local, p: true}; continue; }
    if (legacy && !local.d && kind === 'record') conflicts.push(recordMap.get(id));
    next[key] = remote;
    put(kind, id, data);
  }
  // 雲端沒有的項目重新上傳（例如雲端資料表被重建）。
  for (const [key, item] of Object.entries(next)) {
    if (seen.has(key) || item.p) continue;
    if (item.d) delete next[key]; else next[key] = {...item, p: true};
  }
  // 沒有修改時間的舊紀錄與雲端不同時，無法判斷新舊：保留雲端版本，另存本機版本為副本。
  let copies = 0;
  for (const record of conflicts) {
    if (!record || isBareWish(record)) continue;
    const id = `${record.id.slice(0, 70)}-copy-${fingerprint(record)}`, key = keyOf('record', id);
    if (next[key] || seen.has(key)) continue;
    const copy = normalizeRecord({...record, id});
    next[key] = {t: LEGACY, h: fingerprint(copy), p: true};
    put('record', id, copy); copies++;
  }
  return {items: next, records: [...recordMap.values()], plans: nextPlans, recordsChanged, plansChanged, copies, ignored};
}

// 上傳完成後更新狀態；上傳期間又被修改的項目維持待上傳。
export function acknowledge(items, sent, returned) {
  const next = {...items}, saved = new Map(returned.map(r => [keyOf(r.kind, r.id), Date.parse(r.updated_at)]));
  for (const [key, before] of Object.entries(sent)) {
    const item = next[key], t = saved.get(key);
    if (!item || !Number.isFinite(t) || item.t !== before.t || item.h !== before.h || item.d !== before.d) continue;
    const {p, ...rest} = item;
    next[key] = {...rest, t};
  }
  return next;
}

class CloudError extends Error {
  constructor(message, {status = 0, code = '', revoked = false} = {}) { super(message); Object.assign(this, {status, code, revoked}); }
}
class StaleError extends Error {} // 同步期間登出或切換帳號，放棄這次結果。

const revokedCodes = ['refresh_token_not_found','refresh_token_already_used','session_not_found','session_expired','user_not_found','user_banned','validation_failed','invalid_grant'];

function checkConfig(url, key) {
  if (!url && !key) return {problem: 'unconfigured'};
  if (!url || !key) return {problem: 'src/config.js 需要同時填入 Project URL 與 publishable key。'};
  let role = '';
  try { role = JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role; } catch {}
  if (key.startsWith('sb_secret_') || role === 'service_role') return {problem: 'src/config.js 填入了 secret／service_role key，這會讓任何人都能存取資料庫。請立即移除並在 Supabase 停用該金鑰，改用 publishable key。'};
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(parsed.hostname)) throw Error();
    return {base: parsed.origin};
  } catch { return {problem: 'src/config.js 的 Project URL 格式不正確，應類似 https://xxxx.supabase.co。'}; }
}

// 瀏覽器封鎖網站資料時，讀取 localStorage 本身就會丟出例外。
function defaultStorage() { try { return globalThis.localStorage; } catch { return null; } }

// onData：雲端資料已寫入 localStorage，請重新讀取並更新畫面。
// onStatus：同步狀態改變（選用），傳入 {phase, label, pending, lastSync, email}。
export function createCloud({
  escape, icon, onData, onStatus,
  config = {url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY},
  storage = defaultStorage(),
  fetch: request = (...args) => globalThis.fetch(...args),
  now: clock = () => Date.now(),
  locks = globalThis.navigator?.locks,
  debounceMs = 800
}) {
  const url = String(config.url || '').trim(), apiKey = String(config.key || '').trim();
  let {base, problem} = checkConfig(url, apiKey);
  if (base && !storage) { base = ''; problem = '瀏覽器不允許這個網站儲存資料，無法使用雲端同步。'; }
  const enabled = Boolean(base);
  let running = null, again = false, refreshing = null, timer = null, started = false;
  let busy = false, error = '', notice = '', expired = false, email = '', dialog = null, switching = null, shown = '';

  // ---- 本機儲存 ----
  const readJson = key => { try { return JSON.parse(storage.getItem(key)); } catch { return null; } };
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  function writeJson(key, value) {
    try { storage.setItem(key, JSON.stringify(value)); }
    catch { throw new CloudError('無法寫入瀏覽器儲存空間，請檢查可用空間或隱私設定。'); }
  }
  function readMeta() {
    const meta = readJson(META_KEY);
    if (!isObject(meta)) return {userId: null, lastSync: 0, offset: 0, items: null};
    const items = isObject(meta.items) ? Object.fromEntries(Object.entries(meta.items).filter(([,i]) => isObject(i) && Number.isFinite(i.t))) : null;
    return {userId: meta.userId || null, lastSync: Number(meta.lastSync) || 0, offset: Number(meta.offset) || 0, items};
  }
  function readLocal() {
    const records = readJson(RECORDS_KEY), plans = readJson(PLANS_KEY);
    return {records: Array.isArray(records) ? records.map(normalizeRecord).filter(Boolean) : null, plans: isObject(plans) ? plans : null};
  }
  // 讀取中繼資料並納入本機最新修改。全程同步執行，不會與使用者操作交錯。
  function capture(options = {}) {
    const meta = readMeta(), local = readLocal();
    meta.items = scanChanges(meta.items, local, {now: clock() + meta.offset, ...options});
    return {meta, local};
  }
  const pendingCount = meta => Object.values(meta.items || {}).filter(i => i.p).length;
  function readSession() {
    const s = readJson(SESSION_KEY);
    return isObject(s) && s.access_token && s.refresh_token && s.user?.id ? s : null;
  }
  function requireUser(userId) {
    const session = readSession();
    if (session?.user.id !== userId) throw new StaleError();
    return session;
  }

  // ---- HTTP ----
  async function http(path, {method = 'GET', body, token, headers = {}} = {}) {
    let response, text;
    try {
      response = await request(base + path, {
        method, cache: 'no-store',
        headers: {apikey: apiKey, ...(token ? {Authorization: 'Bearer ' + token} : {}), ...(body === undefined ? {} : {'Content-Type': 'application/json'}), ...headers},
        ...(body === undefined ? {} : {body: JSON.stringify(body)}),
        ...(globalThis.AbortSignal?.timeout ? {signal: AbortSignal.timeout(20000)} : {})
      });
      text = await response.text();
    } catch { throw new CloudError('連不上雲端，資料已保留在本機，恢復連線後會再同步。', {code: 'network'}); }
    let result = null;
    try { result = text ? JSON.parse(text) : null; } catch {}
    if (response.ok) return result;
    const code = String(result?.error_code || (typeof result?.code === 'string' ? result.code : '') || (typeof result?.error === 'string' ? result.error : ''));
    throw new CloudError(explain(response.status, code), {status: response.status, code});
  }
  function explain(status, code) {
    if (code === 'invalid_credentials' || code === 'invalid_grant') return '電子郵件或密碼不正確。';
    if (code === 'email_not_confirmed') return '這個帳號尚未完成電子郵件確認，請在 Supabase 重新建立並勾選自動確認。';
    if (status === 429) return '嘗試次數過多，請稍後再試。';
    if (status === 404 || code === 'PGRST205' || code === '42P01') return '找不到雲端資料表，請確認已執行 supabase/schema.sql。';
    if (code === '42501' || status === 403) return '沒有存取雲端資料的權限，請重新執行 supabase/schema.sql。';
    if (status === 401) return '雲端拒絕存取，請確認 src/config.js 的金鑰是否正確。';
    if (status === 540) return '雲端專案已暫停，請到 Supabase 恢復專案。';
    return `雲端暫時無法使用（${code || status}），稍後會再試。`;
  }

  // ---- 登入狀態 ----
  function toSession(result) {
    if (typeof result?.access_token !== 'string' || typeof result.refresh_token !== 'string' || typeof result.user?.id !== 'string') throw new CloudError('雲端回傳的登入資料不完整，請稍後再試。');
    const lifetime = Number(result.expires_in) || 3600;
    const session = {
      access_token: result.access_token, refresh_token: result.refresh_token,
      expiresAt: clock() + lifetime * 1000,
      user: {id: result.user.id, email: String(result.user.email || '')}
    };
    // 伺服器核發時間與本機時鐘的差距；幾秒內視為正常誤差。
    const drift = Number(result.expires_at) ? (Number(result.expires_at) - lifetime) * 1000 - clock() : null;
    return {session, offset: drift === null ? null : Math.abs(drift) < 5000 ? 0 : Math.round(drift)};
  }
  // 得知時鐘誤差後，一併修正尚未上傳的修改時間。
  function correctClock(meta, offset) {
    if (offset === null || offset === meta.offset) return;
    const shift = offset - meta.offset, limit = clock() + offset;
    for (const [key, item] of Object.entries(meta.items || {})) {
      if (item.p && item.t !== LEGACY) meta.items[key] = {...item, t: Math.max(LEGACY + 1, Math.min(limit, item.t + shift))};
    }
    meta.offset = offset;
  }
  const withLock = (name, task) => locks?.request ? locks.request(name, task) : task();

  // 同一分頁共用一次更新；不同分頁以 Web Locks 排隊，後到者直接使用新的登入資料。
  function refresh(used) {
    refreshing ||= withLock('roam-cloud-refresh', async () => {
      const current = requireUser(used.user.id);
      if (current.access_token !== used.access_token) return current;
      let result;
      try {
        result = await http('/auth/v1/token?grant_type=refresh_token', {method: 'POST', body: {refresh_token: current.refresh_token}});
      } catch (e) {
        const latest = requireUser(used.user.id);
        if (latest.refresh_token !== current.refresh_token) return latest;
        if ([400,401,403].includes(e.status) && revokedCodes.includes(e.code)) {
          storage.removeItem(SESSION_KEY);
          expired = true; email = current.user.email;
          throw new CloudError('登入已失效，請重新登入。本機資料都還在。', {revoked: true});
        }
        throw e;
      }
      const {session, offset} = toSession(result);
      // 等待期間若已登出或切換帳號，不可把登入資料寫回。
      const latest = requireUser(used.user.id);
      if (latest.refresh_token !== current.refresh_token) return latest;
      if (session.user.id !== used.user.id) throw new StaleError();
      writeJson(SESSION_KEY, session);
      const {meta} = capture();
      correctClock(meta, offset); writeJson(META_KEY, meta);
      return session;
    }).finally(() => { refreshing = null; });
    return refreshing;
  }
  async function authorized(userId, path, options) {
    let session = requireUser(userId);
    if (session.expiresAt - clock() < 60000) session = await refresh(session);
    try { return await http(path, {...options, token: session.access_token}); }
    catch (e) {
      if (e.status !== 401) throw e;
      session = await refresh(session);
      return http(path, {...options, token: session.access_token});
    }
  }

  // ---- 同步 ----
  async function pull(userId) {
    const rows = [];
    // 讀到空白頁為止：專案可能設定比 PAGE_SIZE 更小的單次上限。
    for (;;) {
      const page = await authorized(userId, `/rest/v1/${TABLE}?select=kind,id,data,updated_at,deleted&user_id=eq.${encodeURIComponent(userId)}&order=kind.asc,id.asc&limit=${PAGE_SIZE}&offset=${rows.length}`);
      if (!Array.isArray(page)) throw new CloudError('雲端回傳的資料格式不正確，稍後會再試。');
      if (!page.length) return rows;
      rows.push(...page);
    }
  }
  async function push(userId, rows, rejected) {
    try {
      const saved = await authorized(userId, `/rest/v1/${TABLE}?on_conflict=user_id,kind,id&select=kind,id,updated_at`, {
        method: 'POST', body: rows, headers: {Prefer: 'resolution=merge-duplicates,return=representation'}
      });
      return Array.isArray(saved) ? saved : [];
    } catch (e) {
      // 單筆資料不被接受時，不讓它擋住其他資料。
      if (e.status !== 413 && !(/^2[23]/.test(e.code) && e.code !== '23503')) throw e;
      if (rows.length === 1) { rejected.push(rows[0]); return []; }
      const half = Math.ceil(rows.length / 2);
      return [...await push(userId, rows.slice(0, half), rejected), ...await push(userId, rows.slice(half), rejected)];
    }
  }
  function applyRows(userId, rows) {
    requireUser(userId);
    const {meta, local} = capture();
    if (meta.userId && meta.userId !== userId) { storage.removeItem(SESSION_KEY); throw new StaleError(); }
    const merged = mergeCloud({items: meta.items, ...local}, rows);
    if (merged.recordsChanged) writeJson(RECORDS_KEY, merged.records);
    if (merged.plansChanged) writeJson(PLANS_KEY, merged.plans);
    writeJson(META_KEY, {...meta, userId, items: merged.items});
    const notes = [];
    if (merged.copies) notes.push(`有 ${merged.copies} 筆本機紀錄與雲端版本不同，已另存為副本，請確認後刪除不需要的。`);
    if (merged.ignored) notes.push(`已略過 ${merged.ignored} 筆格式不正確的雲端資料。`);
    if (notes.length) notice = notes.join('');
    if (merged.recordsChanged || merged.plansChanged) notifyData();
    return merged;
  }
  async function syncOnce(userId) {
    const rejected = [];
    for (let round = 0; round < MAX_ROUNDS && !rejected.length; round++) {
      const {items, records, plans} = applyRows(userId, await pull(userId));
      const entries = localEntries({records, plans});
      const waiting = Object.entries(items).filter(([,item]) => item.p);
      for (let i = 0; i < waiting.length; i += BATCH_SIZE) {
        const batch = waiting.slice(i, i + BATCH_SIZE);
        const saved = await push(userId, batch.map(([key, item]) => {
          const [kind, id] = splitKey(key);
          return {user_id: userId, kind, id, data: item.d ? {} : entries.get(key), updated_at: new Date(item.t).toISOString(), deleted: Boolean(item.d)};
        }), rejected);
        requireUser(userId);
        const {meta} = capture();
        meta.items = acknowledge(meta.items, Object.fromEntries(batch), saved);
        writeJson(META_KEY, meta);
      }
      if (!pendingCount(capture().meta)) break;
    }
    requireUser(userId);
    const {meta} = capture();
    meta.lastSync = clock();
    writeJson(META_KEY, meta);
    if (rejected.length) throw new CloudError(`有 ${rejected.length} 筆資料無法上傳，仍保留在本機。可先匯出備份，再檢查內容是否過長。`);
    if (pendingCount(meta)) schedule();
  }
  function sync() {
    if (!enabled) return Promise.resolve();
    if (running) { again = true; return running; }
    if (!readSession()) { update(); return Promise.resolve(); }
    if (globalThis.navigator?.onLine === false) { update(); return Promise.resolve(); }
    clearTimeout(timer);
    running = (async () => {
      update();
      do {
        again = false;
        const session = readSession();
        if (!session) break;
        try {
          await withLock('roam-cloud-sync', () => syncOnce(session.user.id));
          error = '';
        } catch (e) {
          if (e instanceof StaleError) continue;
          if (!(e instanceof CloudError)) console.error(e);
          error = e.revoked ? '' : e instanceof CloudError ? e.message : '同步時發生未預期的錯誤，本機資料未受影響。';
          break;
        }
      } while (again);
      running = null;
      update();
    })();
    return running;
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(sync, debounceMs);
    timer.unref?.();
  }
  // 紀錄或行程儲存後呼叫：立即記下修改時間，稍後同步。
  function notifyChanged(options = {}) {
    if (!enabled) return;
    try { writeJson(META_KEY, capture({imported: options.imported === true}).meta); }
    catch (e) { error = e.message; }
    update();
    if (readSession()) schedule();
  }

  // ---- 登入與登出 ----
  const revokeSession = async session => {
    const logout = token => http('/auth/v1/logout?scope=local', {method: 'POST', token});
    try { await logout(session.access_token); }
    catch (e) {
      if (![401,403].includes(e.status)) return;
      try { await logout((await http('/auth/v1/token?grant_type=refresh_token', {method: 'POST', body: {refresh_token: session.refresh_token}})).access_token); } catch {}
    }
  };
  async function signIn(address, password) {
    if (!enabled || busy) return;
    busy = true; error = ''; notice = ''; email = String(address).trim(); update();
    try {
      const result = toSession(await http('/auth/v1/token?grant_type=password', {method: 'POST', body: {email, password}}));
      const {meta, local} = capture();
      if (meta.userId && meta.userId !== result.session.user.id && (pendingCount(meta) || localEntries(local).size)) switching = result;
      else {
        if (meta.userId && meta.userId !== result.session.user.id) meta.items = null;
        finishSignIn(result, meta);
      }
    } catch (e) { error = e instanceof CloudError ? e.message : '登入時發生未預期的錯誤。'; }
    busy = false; update();
    if (readSession()) await sync();
  }
  function finishSignIn({session, offset}, meta) {
    if (meta.userId !== session.user.id) meta.lastSync = 0;
    meta.userId = session.user.id;
    correctClock(meta, offset);
    writeJson(META_KEY, meta);
    writeJson(SESSION_KEY, session);
    expired = false; dialog = null; switching = null;
  }
  function clearLocal() {
    for (const key of [RECORDS_KEY, PLANS_KEY]) storage.removeItem(key);
    writeJson(META_KEY, {items: {}}); // 之後新增的資料都有可信的修改時間
  }
  // 登入的帳號與本機資料的帳號不同時，由使用者決定如何處理本機資料。
  async function resolveSwitch(choice) {
    if (!switching) return;
    const result = switching;
    if (choice === 'cancel') { switching = null; update(); await revokeSession(result.session); return; }
    if (!['clear','merge'].includes(choice)) return;
    try {
      let {meta} = capture();
      if (choice === 'clear') { clearLocal(); meta = readMeta(); }
      // 併入新帳號：視為沒有修改時間的資料，不會覆蓋新帳號既有內容。
      else meta.items = scanChanges(null, readLocal(), {now: clock()});
      finishSignIn(result, meta);
      if (choice === 'clear') notifyData();
    } catch (e) { error = e.message; }
    update();
    await sync();
  }
  async function signOut({clear = false} = {}) {
    const session = readSession();
    clearTimeout(timer);
    storage.removeItem(SESSION_KEY); // 先移除，進行中的同步會自行放棄
    if (clear) clearLocal();
    dialog = null; error = ''; expired = false; email = '';
    notice = clear ? '已登出，並清除這台裝置上的資料。' : '已登出，資料仍保留在這台裝置。';
    if (clear) notifyData();
    update();
    if (session) await revokeSession(session);
  }

  // ---- 畫面 ----
  function status() {
    const session = readSession(), meta = enabled ? readMeta() : {items: null, lastSync: 0};
    const pending = pendingCount(meta);
    const phase = problem === 'unconfigured' ? 'unconfigured' : problem ? 'misconfigured'
      : !session ? (expired ? 'expired' : 'signed-out') : running ? 'syncing'
      : globalThis.navigator?.onLine === false ? 'offline' : error ? 'error' : pending || !meta.lastSync ? 'pending' : 'synced';
    const label = {unconfigured:'尚未設定',misconfigured:'設定有誤','signed-out':'未登入',expired:'登入已失效',syncing:'同步中',offline:'離線',error:'同步失敗',pending:'等待同步',synced:'已同步'}[phase];
    return {phase, label, pending, lastSync: meta.lastSync, email: session?.user.email || ''};
  }
  function details(s) {
    const time = s.lastSync ? new Date(s.lastSync).toLocaleString('zh-TW', {hour12: false}) : '尚未同步';
    const text = {
      unconfigured: '雲端同步尚未設定，資料只儲存在目前的瀏覽器。',
      misconfigured: problem,
      'signed-out': '登入後，紀錄與行程會存到雲端，在其他裝置也能看到。',
      expired: '登入已失效，請重新登入。這台裝置上的資料都還在。'
    }[s.phase] || `上次同步：${time}`;
    const waiting = s.pending && !['unconfigured','misconfigured','signed-out','syncing'].includes(s.phase) ? `有 ${s.pending} 筆變更尚未上傳。` : '';
    const alert = error && s.phase !== 'syncing' ? `<p class="cloud-error" role="alert">${escape(error)}</p>` : '';
    return `<div class="cloud-heading"><h2>雲端同步</h2><span class="cloud-status" data-phase="${s.phase}" role="status">${s.label}</span></div>
      <p class="muted">${escape(text)}${waiting ? ' ' + waiting : ''}</p>${alert}${notice ? `<p class="cloud-notice" role="status">${escape(notice)}</p>` : ''}`;
  }
  function controls(s) {
    if (['unconfigured','misconfigured'].includes(s.phase)) return '';
    if (switching) return `<div class="cloud-dialog" role="group" aria-label="切換帳號">
        <p>這台裝置上的資料屬於另一個帳號${s.pending ? `，其中 ${s.pending} 筆變更尚未上傳` : ''}。要以 ${escape(switching.session.user.email)} 登入，請選擇如何處理這些資料。需要保留時，可先取消並匯出備份。</p>
        <div class="cloud-actions"><button class="text-button danger" type="button" data-cloud="switch-clear">清除本機資料後登入</button><button class="text-button" type="button" data-cloud="switch-merge">併入這個帳號</button><button class="text-button" type="button" data-cloud="switch-cancel">取消登入</button></div></div>`;
    if (!s.email && !readSession()) return `<form id="cloud-form" class="cloud-form" method="post">
        <label class="journal-field"><span>電子郵件</span><input name="email" type="email" autocomplete="username" required value="${escape(email)}"></label>
        <label class="journal-field"><span>密碼</span><input name="password" type="password" autocomplete="current-password" required></label>
        <button class="primary-button" type="submit" ${busy ? 'disabled' : ''}>${icon('check',17)} 登入</button></form>`;
    if (dialog === 'sign-out') return `<div class="cloud-dialog" role="group" aria-label="登出選項">
        <p>登出後，要保留這台裝置上的資料嗎？使用公用電腦時建議清除。</p>
        <div class="cloud-actions"><button class="text-button" type="button" data-cloud="sign-out-keep">保留並登出</button><button class="text-button danger" type="button" data-cloud="sign-out-clear">清除並登出</button><button class="text-button" type="button" data-cloud="dismiss">取消</button></div></div>`;
    if (dialog === 'confirm-clear') return `<div class="cloud-dialog" role="alert">
        <p>還有 ${s.pending} 筆變更尚未上傳，清除後無法復原。建議先同步或匯出備份。</p>
        <div class="cloud-actions"><button class="text-button danger" type="button" data-cloud="sign-out-force">仍要清除並登出</button><button class="text-button" type="button" data-cloud="dismiss">取消</button></div></div>`;
    return `<p class="muted cloud-account">已登入：${escape(s.email)}</p><div class="cloud-actions"><button class="text-button" type="button" data-cloud="sync">立即同步</button><button class="text-button" type="button" data-cloud="sign-out">登出</button></div>`;
  }
  function view() {
    const s = status(), html = shown = controls(s);
    return `<section class="cloud-panel" id="cloud-panel" aria-label="雲端同步"><div class="cloud-live">${details(s)}</div><div class="cloud-controls">${html}</div></section>`;
  }
  // 就地更新面板；登入表單仍在畫面上時保留使用者輸入的內容。
  function update() {
    const s = status(), panel = globalThis.document?.querySelector('#cloud-panel');
    if (panel) {
      panel.querySelector('.cloud-live').innerHTML = details(s);
      const form = panel.querySelector('#cloud-form'), html = controls(s);
      if (form && html.includes('id="cloud-form"')) form.querySelector('[type="submit"]').disabled = busy;
      // 內容相同就不重繪，避免鍵盤焦點消失。
      else if (html !== shown) panel.querySelector('.cloud-controls').innerHTML = html;
      shown = html;
    }
    try { onStatus?.(s); } catch (e) { console.error(e); }
  }
  function notifyData() { try { onData?.(); } catch (e) { console.error(e); } }

  function click(e) {
    const button = e.target.closest?.('[data-cloud]');
    if (!button) return false;
    const action = button.dataset.cloud;
    if (action === 'sync') { notice = ''; sync(); }
    if (action === 'sign-out') { dialog = 'sign-out'; update(); }
    if (action === 'dismiss') { dialog = null; update(); }
    if (action === 'sign-out-keep') signOut();
    if (action === 'sign-out-clear') {
      if (pendingCount(capture().meta)) { dialog = 'confirm-clear'; update(); } else signOut({clear: true});
    }
    if (action === 'sign-out-force') signOut({clear: true});
    if (action.startsWith('switch-')) resolveSwitch(action.slice(7));
    return true;
  }
  function submit(e) {
    if (e.target.id !== 'cloud-form') return false;
    e.preventDefault();
    const form = new FormData(e.target);
    signIn(form.get('email'), form.get('password'));
    return true;
  }
  function start() {
    if (!enabled || started) return Promise.resolve();
    started = true;
    try { writeJson(META_KEY, capture().meta); } catch (e) { error = e.message; }
    globalThis.addEventListener?.('online', sync);
    globalThis.addEventListener?.('offline', update);
    globalThis.addEventListener?.('storage', e => { if ([META_KEY, SESSION_KEY, null].includes(e.key)) update(); });
    globalThis.document?.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      const {meta} = capture();
      if (pendingCount(meta) || Math.abs(clock() - meta.lastSync) > 30000) sync();
    });
    return sync();
  }
  return {view, click, submit, start, sync, notifyChanged, signIn, signOut, resolveSwitch, status};
}
