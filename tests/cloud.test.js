import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloud, mergeCloud, scanChanges, normalizePlan, RECORDS_KEY, PLANS_KEY, META_KEY, SESSION_KEY } from '../src/cloud.js';
import { normalizeRecord } from '../src/journal.js';

const URL_BASE = 'https://demo.supabase.co', KEY = 'sb_publishable_test';
const escape = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const trip = (id, extra) => normalizeRecord({id, status:'visited', city:'京都', ...extra});

// 模擬 Supabase：Auth、RLS（只看得到自己的列）、資料表觸發器與單次讀取上限。
function createServer(clock) {
  const server = {
    rows: new Map(), users: {'a@test.tw': {id:'user-a',password:'pw-a'}, 'b@test.tw': {id:'user-b',password:'pw-b'}},
    access: new Map(), refresh: new Map(), offline: false, before: null, after: null, log: [], count: 0, maxRows: 1000, reject: null, skew: 0,
    now: () => clock.now + server.skew
  };
  const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), {status});
  const issue = user => {
    const n = ++server.count, access = 'access-' + n, refresh = 'refresh-' + n;
    server.access.set(access, {user, exp: server.now() + 3600000}); server.refresh.set(refresh, user);
    return {access_token: access, refresh_token: refresh, expires_in: 3600, expires_at: Math.floor(server.now() / 1000) + 3600, user: {id: user.id, email: Object.keys(server.users).find(k => server.users[k] === user)}};
  };
  server.item = (user, kind, id) => server.rows.get([user,kind,id].join('|'));
  server.write = row => {
    const key = [row.user_id,row.kind,row.id].join('|'), old = server.rows.get(key), t = Math.min(Date.parse(row.updated_at), server.now());
    if (old && t < Date.parse(old.updated_at)) return null;
    const saved = {...row, data: row.deleted ? {} : row.data, updated_at: new Date(t).toISOString()};
    server.rows.set(key, saved); return saved;
  };
  server.fetch = async (url, options) => {
    const u = new URL(url), method = options.method, body = options.body && JSON.parse(options.body);
    const call = {method, path: u.pathname, grant: u.searchParams.get('grant_type'), body, headers: options.headers};
    server.log.push(call);
    if (server.offline) throw new TypeError('fetch failed');
    await server.before?.(call);
    assert.equal(options.headers.apikey, KEY);
    let response;
    const token = options.headers.Authorization?.replace('Bearer ', '');
    if (call.grant === 'password') {
      const user = server.users[body.email];
      response = user?.password === body.password ? json(200, issue(user)) : json(400, {code:400,error_code:'invalid_credentials',msg:'Invalid login credentials'});
    } else if (call.grant === 'refresh_token') {
      const user = server.refresh.get(body.refresh_token); server.refresh.delete(body.refresh_token);
      response = user ? json(200, issue(user)) : json(400, {code:400,error_code:'refresh_token_not_found',msg:'Invalid Refresh Token'});
    } else {
      const auth = server.access.get(token);
      if (!auth || auth.exp <= server.now()) response = json(401, {code:'PGRST303',message:'JWT expired'});
      else if (u.pathname.endsWith('/logout')) { server.access.delete(token); response = json(204); }
      else if (method === 'GET') {
        const own = [...server.rows.values()].filter(r => r.user_id === auth.user.id).sort((a,b) => (a.kind + a.id).localeCompare(b.kind + b.id));
        const offset = Number(u.searchParams.get('offset')), limit = Math.min(server.maxRows, Number(u.searchParams.get('limit')));
        response = json(200, own.slice(offset, offset + limit).map(({user_id,...r}) => r));
      } else if (body.some(r => r.user_id !== auth.user.id)) response = json(403, {code:'42501',message:'row-level security'});
      else if (body.some(r => server.reject?.(r))) response = json(400, {code:'23514',message:'check constraint'});
      else response = json(201, body.map(server.write).filter(Boolean).map(({kind,id,updated_at}) => ({kind,id,updated_at})));
    }
    await server.after?.(call);
    return response;
  };
  return server;
}
function createLocks() { // 同名工作依序執行，與 Web Locks 相同
  const tails = new Map();
  return {request(name, task) { const run = (tails.get(name) || Promise.resolve()).then(task); tails.set(name, run.catch(() => {})); return run; }};
}
function setup() {
  const clock = {now: Date.parse('2026-06-01T00:00:00Z')}, server = createServer(clock);
  function device({storage, records, plans, skew = 0, locks} = {}) {
    const data = new Map();
    storage ||= {getItem: k => data.has(k) ? data.get(k) : null, setItem: (k,v) => data.set(k,String(v)), removeItem: k => data.delete(k)};
    const get = k => JSON.parse(storage.getItem(k));
    if (records) storage.setItem(RECORDS_KEY, JSON.stringify(records));
    if (plans) storage.setItem(PLANS_KEY, JSON.stringify(plans));
    const d = {storage, applied: 0, records: () => get(RECORDS_KEY) || [], plans: () => get(PLANS_KEY) || {}, meta: () => get(META_KEY), session: () => get(SESSION_KEY)};
    d.cloud = createCloud({escape, icon: () => '', config: {url:URL_BASE,key:KEY}, storage, fetch: server.fetch, now: () => clock.now + skew, locks, debounceMs: 1e6, onData: () => d.applied++});
    d.setRecords = (list, options) => { clock.now += 1000; storage.setItem(RECORDS_KEY, JSON.stringify(list)); d.cloud.notifyChanged(options); };
    d.setPlans = value => { clock.now += 1000; storage.setItem(PLANS_KEY, JSON.stringify(value)); d.cloud.notifyChanged(); };
    d.login = async (name = 'a') => { await d.cloud.start(); await d.cloud.signIn(`${name}@test.tw`, 'pw-' + name); };
    return d;
  }
  return {clock, server, device};
}
const ids = d => d.records().map(r => r.id).sort();

test('unconfigured or unsafe settings never contact a server', async () => {
  const calls = [], storage = {getItem: () => null, setItem: () => calls.push('write'), removeItem: () => calls.push('remove')};
  const make = config => createCloud({escape, icon: () => '', config, storage, fetch: () => calls.push('fetch')});
  const local = make({url:'',key:''});
  await local.start(); local.notifyChanged(); await local.sync(); await local.signIn('a','b');
  assert.equal(local.status().label, '尚未設定');
  assert.match(local.view(), /雲端同步尚未設定/); assert.doesNotMatch(local.view(), /<form/);
  const jwt = 'x.' + btoa(JSON.stringify({role:'service_role'})) + '.y';
  for (const key of ['sb_secret_abc', jwt]) assert.match(make({url:URL_BASE,key}).view(), /設定有誤[\s\S]*secret/);
  assert.equal(make({url:'http://demo.example',key:KEY}).status().phase, 'misconfigured');
  assert.deepEqual(calls, []);
});
test('first sign-in uploads untimed records and legacy plans, second device downloads them', async () => {
  const {server, device} = setup();
  const one = device({records:[trip('r1',{notes:'紅葉'}),trip('r2')], plans:{japan:5,italy:{days:7,direction:'reverse'}}});
  await one.login();
  assert.equal(one.cloud.status().label, '已同步');
  assert.equal(server.rows.size, 4);
  assert.deepEqual(one.plans().japan, 5); // 本機舊格式不變
  const two = device();
  await two.login();
  assert.deepEqual(ids(two), ['r1','r2']);
  assert.equal(two.records()[0].notes, '紅葉');
  assert.deepEqual(two.plans(), {japan:{days:5,direction:'forward'},italy:{days:7,direction:'reverse'}});
  assert.ok(two.applied > 0);
  assert.doesNotMatch(JSON.stringify([two.meta(),two.session()]), /pw-a/);
});
test('pages through every row even when the server caps results below the requested size', async () => {
  const {server, device} = setup(); server.maxRows = 7;
  await device({records:Array.from({length:230},(_,i) => trip('r' + i))}).login();
  const two = device(); await two.login();
  assert.equal(two.records().length, 230);
});
test('untimed local data never overwrites the cloud and differing content is kept as a copy', async () => {
  const {server, device} = setup();
  const one = device({records:[trip('same',{notes:'雲端'}),trip('gone')], plans:{japan:5}}); await one.login();
  one.setRecords([trip('same',{notes:'雲端新版'})]); await one.cloud.sync();
  const two = device({records:[trip('same',{notes:'舊裝置'}),trip('gone',{notes:'舊裝置'}),trip('only')], plans:{japan:9,korea:4}}); await two.login();
  assert.equal(server.item('user-a','record','same').data.notes, '雲端新版');
  assert.deepEqual(two.plans(), {japan:{days:5,direction:'forward'},korea:4});
  const copies = two.records().filter(r => r.id.includes('-copy-'));
  assert.deepEqual(copies.map(r => r.notes), ['舊裝置','舊裝置']);
  assert.ok(two.records().some(r => r.id === 'only'));
  assert.match(two.cloud.view(), /另存為副本/);
  const total = server.rows.size; await two.cloud.sync(); assert.equal(server.rows.size, total);
});
test('newest edit wins regardless of sync order', async () => {
  const {device} = setup();
  const one = device({records:[trip('r')]}); await one.login();
  const two = device(); await two.login();
  one.setRecords([trip('r',{notes:'較舊'})]);
  two.setRecords([trip('r',{notes:'較新'})]);
  await two.cloud.sync(); await one.cloud.sync(); await two.cloud.sync();
  assert.equal(one.records()[0].notes, '較新'); assert.equal(two.records()[0].notes, '較新');
});
test('deletions propagate, are not resurrected, and a later edit restores the item', async () => {
  const {server, device} = setup();
  const one = device({records:[trip('a'),trip('b')], plans:{japan:5}}); await one.login();
  const two = device(); await two.login();
  one.setRecords([trip('b')]); one.setPlans({}); await one.cloud.sync();
  assert.deepEqual(server.item('user-a','record','a').data, {});
  await two.cloud.sync();
  assert.deepEqual(ids(two), ['b']); assert.deepEqual(two.plans(), {});
  await one.cloud.sync(); assert.deepEqual(ids(one), ['b']);
  two.setRecords([...two.records(),trip('a',{notes:'復原'})]); await two.cloud.sync(); await one.cloud.sync();
  assert.deepEqual(ids(one), ['a','b']);
});
test('missing or corrupt local storage is restored instead of deleting cloud data', async () => {
  const {server, device} = setup();
  const one = device({records:[trip('a')], plans:{japan:5}}); await one.login();
  one.storage.removeItem(RECORDS_KEY); one.storage.setItem(PLANS_KEY, '{broken'); await one.cloud.sync();
  assert.deepEqual(ids(one), ['a']); assert.equal(one.plans().japan.days, 5);
  assert.ok([...server.rows.values()].every(r => !r.deleted));
});
test('offline changes stay pending and upload on retry', async () => {
  const {server, device} = setup();
  const one = device(); await one.login();
  server.offline = true; one.setRecords([trip('x')]); await one.cloud.sync();
  assert.equal(one.cloud.status().pending, 1); assert.equal(one.cloud.status().phase, 'error');
  assert.match(one.cloud.view(), /連不上雲端/);
  server.offline = false; await one.cloud.sync();
  assert.equal(one.cloud.status().phase, 'synced'); assert.ok(server.item('user-a','record','x'));
});
test('a lost upload response is retried without duplicates', async () => {
  const {server, device} = setup();
  const one = device({records:[trip('x')]});
  server.after = call => { if (call.method === 'POST' && call.path.includes('/rest/')) { server.after = null; throw new TypeError('reset'); } };
  await one.login(); assert.equal(one.cloud.status().pending, 1);
  await one.cloud.sync(); assert.equal(one.cloud.status().pending, 0); assert.equal(server.rows.size, 1);
});
for (const stage of ['GET','POST']) test(`edits and deletions made during an in-flight ${stage} are kept`, async () => {
  const {server, device} = setup();
  const one = device({records:[trip('x'),trip('y')]}); await one.cloud.start();
  server.after = call => {
    if (!call.path.includes('/rest/') || call.method !== stage) return;
    server.after = null; one.setRecords([trip('x',{notes:'同步中修改'}),trip('z')]);
  };
  await one.cloud.signIn('a@test.tw','pw-a'); await one.cloud.sync();
  assert.deepEqual(ids(one), ['x','z']);
  assert.equal(server.item('user-a','record','x').data.notes, '同步中修改');
  assert.ok(server.item('user-a','record','z')); assert.equal(one.cloud.status().pending, 0);
  const two = device(); await two.login(); assert.deepEqual(ids(two), ['x','z']);
});
test('server keeps the newer row when another device writes between pull and push', async () => {
  const {clock, server, device} = setup();
  const one = device({records:[trip('x')]}); await one.login();
  one.setRecords([trip('x',{notes:'較舊'})]); clock.now += 5000;
  server.before = call => {
    if (call.method !== 'POST' || !call.path.includes('/rest/')) return;
    server.before = null; server.write({user_id:'user-a',kind:'record',id:'x',data:trip('x',{notes:'較新'}),updated_at:new Date(clock.now).toISOString(),deleted:false});
  };
  await one.cloud.sync();
  assert.equal(one.records()[0].notes, '較新'); assert.equal(one.cloud.status().pending, 0);
});
test('wrong device clocks neither win forever nor lose fresh edits', async () => {
  for (const skew of [86400000,-86400000]) {
    const {clock, server, device} = setup();
    const wrong = device({records:[trip('x')], skew}); await wrong.login();
    const right = device(); await right.login();
    wrong.setRecords([trip('x',{notes:'一'})]); await wrong.cloud.sync();
    assert.ok(Date.parse(server.item('user-a','record','x').updated_at) <= clock.now);
    right.setRecords([trip('x',{notes:'二'})]); await right.cloud.sync(); await wrong.cloud.sync();
    assert.equal(wrong.records()[0].notes, '二');
    wrong.setRecords([trip('x',{notes:'三'})]); await wrong.cloud.sync(); await right.cloud.sync();
    assert.equal(right.records()[0].notes, '三');
  }
});
test('edits stamped before the clock error is known are corrected at sign-in', async () => {
  const {clock, server, device} = setup();
  const seed = device({records:[trip('x')]}); await seed.login();
  const fast = device({records:[trip('x')], skew: 86400000}); await fast.cloud.start();
  fast.setRecords([trip('x',{notes:'較舊'})]); clock.now += 60000;
  seed.setRecords([trip('x',{notes:'較新'})]); await seed.cloud.sync();
  await fast.cloud.signIn('a@test.tw','pw-a');
  assert.equal(server.item('user-a','record','x').data.notes, '較新');
});
test('expired access tokens refresh once and are shared between tabs', async () => {
  const {clock, server, device} = setup(), locks = createLocks();
  const one = device({records:[trip('x')], locks}); await one.login();
  const tab = device({storage: one.storage, locks});
  clock.now += 2 * 3600000; server.log.length = 0;
  await Promise.all([one.cloud.sync(), tab.cloud.sync()]);
  assert.equal(server.log.filter(c => c.grant === 'refresh_token').length, 1);
  assert.equal(one.cloud.status().phase, 'synced'); assert.equal(tab.cloud.status().phase, 'synced');
  server.access.clear(); await one.cloud.sync(); // 尚未到期但遭拒，也會更新後重試
  assert.equal(one.cloud.status().phase, 'synced');
});
test('a revoked session signs out clearly without losing local data', async () => {
  const {clock, server, device} = setup();
  const one = device({records:[trip('x')]}); await one.login();
  one.setRecords([trip('x'),trip('y')]);
  server.refresh.clear(); clock.now += 2 * 3600000; await one.cloud.sync();
  assert.equal(one.cloud.status().phase, 'expired'); assert.equal(one.session(), null);
  assert.deepEqual(ids(one), ['x','y']); assert.match(one.cloud.view(), /登入已失效/);
  await one.cloud.signIn('a@test.tw','pw-a'); assert.ok(server.item('user-a','record','y'));
});
test('temporary refresh failures keep the session', async () => {
  const {clock, server, device} = setup();
  const one = device({records:[trip('x')]}); await one.login();
  clock.now += 2 * 3600000; server.offline = true; await one.cloud.sync();
  assert.ok(one.session()); assert.equal(one.cloud.status().phase, 'error');
});
test('wrong passwords are reported and never stored', async () => {
  const {device} = setup(), one = device();
  await one.cloud.start(); await one.cloud.signIn('a@test.tw','<錯誤>');
  assert.match(one.cloud.view(), /電子郵件或密碼不正確/); assert.doesNotMatch(one.cloud.view(), /錯誤>/);
  assert.equal(one.session(), null);
});
test('switching accounts asks first and never silently uploads the former data', async () => {
  for (const choice of ['cancel','clear','merge']) {
    const {server, device} = setup();
    server.write({user_id:'user-b',kind:'record',id:'b1',data:trip('b1'),updated_at:'2026-01-01T00:00:00Z',deleted:false});
    const one = device({records:[trip('a1')]}); await one.login(); await one.cloud.signOut();
    assert.deepEqual(ids(one), ['a1']);
    await one.cloud.signIn('b@test.tw','pw-b');
    assert.equal(one.session(), null); assert.match(one.cloud.view(), /屬於另一個帳號/);
    assert.equal(server.item('user-b','record','a1'), undefined);
    await one.cloud.resolveSwitch(choice);
    assert.deepEqual(ids(one), {cancel:['a1'],clear:['b1'],merge:['a1','b1']}[choice]);
    assert.equal(Boolean(server.item('user-b','record','a1')), choice === 'merge');
    assert.equal(server.item('user-a','record','a1').deleted, false);
  }
});
test('signing out during a sync discards its result and does not restore the session', async () => {
  const {clock, server, device} = setup();
  const one = device({records:[trip('x')]}); await one.login(); clock.now += 2 * 3600000;
  server.after = async call => { if (call.grant === 'refresh_token') { server.after = null; one.cloud.signOut({clear:true}); } };
  await one.cloud.sync();
  assert.equal(one.session(), null); assert.deepEqual(one.records(), []);
  assert.equal(server.item('user-a','record','x').deleted, false);
});
test('clearing on sign-out warns about unsynced changes first', async () => {
  const {server, device} = setup();
  const one = device(); await one.login();
  const press = action => one.cloud.click({target:{closest:() => ({dataset:{cloud:action}})}});
  server.offline = true; one.setRecords([trip('x')]);
  press('sign-out'); assert.match(one.cloud.view(), /保留並登出/);
  press('sign-out-clear'); assert.match(one.cloud.view(), /還有 1 筆變更尚未上傳/); assert.ok(one.session());
  press('sign-out-force'); assert.equal(one.session(), null); assert.deepEqual(one.records(), []);
});
test('ignores malformed cloud rows without losing local edits', async () => {
  const {server, device} = setup(), t = '2026-01-01T00:00:00Z';
  const put = (kind,id,data) => server.write({user_id:'user-a',kind,id,data,updated_at:t,deleted:false});
  put('record','bad',{status:'visited'}); put('record','ok',{...trip('other'),notes:'<img onerror=1>',evil:1}); put('other','z',{});
  put('plan','japan',{days:99}); put('plan','__proto__',{days:3}); put('plan','italy',{days:'4',direction:'sideways'}); put('record','mine','文字');
  const one = device({records:[trip('mine')]}); await one.login();
  assert.deepEqual(ids(one), ['mine','ok']); assert.equal(one.records().find(r => r.id === 'ok').evil, undefined);
  assert.deepEqual(one.plans(), {italy:{days:4,direction:'forward'}});
  assert.equal(server.item('user-a','record','mine').data.city, '京都');
  assert.match(one.cloud.view(), /已略過 5 筆/);
});
test('one rejected item does not block the others', async () => {
  const {server, device} = setup(); server.reject = r => r.id === 'big';
  const one = device({records:[trip('a'),trip('big'),trip('c')]}); await one.login();
  assert.ok(server.item('user-a','record','a') && server.item('user-a','record','c'));
  assert.equal(one.cloud.status().pending, 1); assert.match(one.cloud.view(), /有 1 筆資料無法上傳/);
});
test('imports sync, but an old backup does not overwrite newer cloud data', async () => {
  const {server, device} = setup();
  const one = device({records:[trip('x',{notes:'新版'})]}); await one.login();
  const two = device(); await two.cloud.start();
  two.setRecords([trip('x',{notes:'舊備份'}),trip('imported')], {imported:true});
  await two.cloud.signIn('a@test.tw','pw-a');
  assert.equal(server.item('user-a','record','x').data.notes, '新版'); assert.ok(server.item('user-a','record','imported'));
});
test('merge and scan are pure and plan validation is strict', () => {
  const items = Object.freeze({'record:x':Object.freeze({t:5,h:'old',p:true})}), records = Object.freeze([trip('x')]), plans = Object.freeze({});
  mergeCloud({items,records,plans}, [{kind:'record',id:'x',updated_at:'2026-01-01T00:00:00Z',deleted:true,data:{}}]);
  scanChanges(items, {records:[],plans:{}}, {now:10});
  assert.deepEqual(normalizePlan(5), {days:5,direction:'forward'});
  for (const bad of [null,0,31,1.5,'x',[],{days:true},{days:[5]}]) assert.equal(normalizePlan(bad), null);
});
