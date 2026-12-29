const KEY = 'roam-travel-journal-v1';
const statuses = ['visited','wishlist'];
const fields = ['country','city','places','start','end','notes'];
const planFields = ['travelStyle','budget','priority','plannedMonth'];
const travelStyles = {independent:'自由行',package:'機加酒',group:'跟團',private:'包車／小團',other:'其他'};
const priorities = {high:'高',medium:'中',low:'低'};
const paths = {visited:'#/journal',wishlist:'#/wishlist'};

// 移除資料庫無法儲存的字元：NUL 與不成對的代理字元（例如被截斷的表情符號）。
const clean = text => text.replace(/\0|\p{Surrogate}/gu,'');

export function normalizeRecord(input) {
  if (!input || !statuses.includes(input.status)) return null;
  const record = { id: clean(String(input.id || '').slice(0,100)), status: input.status };
  for (const field of fields) record[field] = clean(String(input[field] ?? '').trim().slice(0, field === 'notes' ? 2000 : 300));
  if (!record.id || (!record.country && !record.city && !record.places)) return null;
  for (const field of ['start','end']) if (record[field] && !/^\d{4}-\d{2}-\d{2}$/.test(record[field])) return null;
  if (record.start && record.end && record.end < record.start) return null;
  // 規劃欄位為選填，舊紀錄沒有或格式不符時留白，不影響整筆紀錄。
  const text = field => String(input[field] ?? '').trim();
  record.travelStyle = Object.hasOwn(travelStyles,text('travelStyle')) ? text('travelStyle') : '';
  record.budget = /^\d{1,8}$/.test(text('budget')) ? String(Number(text('budget'))) : '';
  record.priority = Object.hasOwn(priorities,text('priority')) ? text('priority') : '';
  record.plannedMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(text('plannedMonth')) ? text('plannedMonth') : '';
  return record;
}

// 只有國家名稱、沒有其他內容的想去紀錄，可由書籤直接移除。
export const isBareWish = r => r.status === 'wishlist' && [...fields,...planFields].every(f => f === 'country' || !r[f]);

export function mergeFavorites(records, favoriteIds, countries) {
  const wished = new Set(records.filter(r => r.status === 'wishlist').map(r => r.country));
  const additions = [];
  for (const id of Array.isArray(favoriteIds) ? favoriteIds : []) {
    const country = countries.find(c => c.id === id);
    if (!country || wished.has(country.name)) continue;
    wished.add(country.name);
    additions.push(normalizeRecord({id:'favorite-' + id,status:'wishlist',country:country.name}));
  }
  return [...records,...additions];
}

export function sortRecords(records, status) {
  const list = records.filter(r => r.status === status);
  if (status === 'visited') return list.sort((a,b) => (b.start || '').localeCompare(a.start || ''));
  const rank = r => ['high','medium','low',''].indexOf(r.priority);
  const when = r => r.start || r.plannedMonth || '9999';
  return list.sort((a,b) => rank(a) - rank(b) || when(a).localeCompare(when(b)));
}

// onPersist：每次成功儲存後通知；{imported:true} 代表匯入或舊資料，沒有可信的修改時間。
// cloudPanel：回傳要顯示在備份區塊上方的雲端同步 HTML。
export function createJournal({ escape, icon, art, getCountries, refresh, onPersist, cloudPanel }) {
  let records = [];
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
      if (Array.isArray(saved)) records = saved.map(normalizeRecord).filter(Boolean);
    } catch {}
  }
  load();
  // 其他分頁更新紀錄時同步，避免用舊資料覆蓋。
  globalThis.addEventListener?.('storage', e => { if (e.key === KEY || e.key === null) load(); });
  let tab = 'visited', editor = null, message = '', notice = '', deleteId = null;
  const makeId = () => globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2);
  const persist = (options = {}) => {
    try { localStorage.setItem(KEY, JSON.stringify(records)); }
    catch { message = '無法儲存至瀏覽器，請檢查儲存空間或隱私設定。'; return false; }
    onPersist?.(options);
    return true;
  };
  const monthLabel = r => r.status === 'wishlist' && r.plannedMonth ? '預計 ' + r.plannedMonth.replace('-',' 年 ').replace(/ 0?(\d+)$/,' $1 月') : '';
  const dateLabel = r => r.start ? r.start + (r.end && r.end !== r.start ? ' 至 ' + r.end : '') : monthLabel(r) || (r.status === 'visited' ? '日期未填' : '時間未定');
  const title = r => [r.country,r.city].filter(Boolean).join(' · ') || r.places;
  const blank = status => ({status,country:'',city:'',places:'',start:'',end:'',notes:'',travelStyle:'',budget:'',priority:'',plannedMonth:''});
  function setTab(next) {
    tab = next;
    if (location.hash !== paths[next]) history.replaceState(null,'',paths[next]);
  }
  function form() {
    if (!editor) return '';
    const r = editor;
    const input = (key,label,placeholder,extra='') => `<label class="journal-field ${key === 'places' ? 'full-field' : ''}"><span>${label}</span><input name="${key}" value="${escape(r[key])}" placeholder="${placeholder}" ${extra}></label>`;
    const select = (key,label,options) => `<label class="journal-field"><span>${label}</span><select name="${key}"><option value="">未決定</option>${Object.entries(options).map(([value,name]) => `<option value="${value}" ${r[key] === value ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`;
    return `<section class="journal-form" id="journal-form">
      <div class="journal-form-heading"><h2>${r.id ? '編輯紀錄' : '新增旅遊紀錄'}</h2><button class="text-button" type="button" data-journal="cancel">取消</button></div>
      <form id="record-form">
        <div class="journal-fields">
          <label class="journal-field"><span>紀錄類型</span><select name="status"><option value="visited" ${r.status === 'visited' ? 'selected' : ''}>已去過</option><option value="wishlist" ${r.status === 'wishlist' ? 'selected' : ''}>想去</option></select></label>
          ${select('travelStyle','旅遊方式',travelStyles)}
          ${input('country','國家／地區','例如：日本','list="journal-countries" maxlength="300"')}
          ${input('city','城市','例如：京都','list="journal-cities" maxlength="300"')}
          ${input('places','景點／行程地點','例如：清水寺、嵐山','maxlength="300"')}
          <div class="journal-fields wish-fields full-field" ${r.status === 'wishlist' ? '' : 'hidden'}>
            ${select('priority','優先度',priorities)}
            ${input('plannedMonth','預計年月','例如：2027-04','type="month" pattern="[0-9]{4}-(0[1-9]|1[0-2])" title="格式為 YYYY-MM，例如 2027-04"')}
            ${input('budget','每人預算（新台幣）','例如：40000','type="number" min="0" max="99999999" step="1" inputmode="numeric"')}
          </div>
          ${input('start','開始日期','', 'type="date"')}
          ${input('end','結束日期','', 'type="date"')}
          <label class="journal-field full-field"><span>備註／心得</span><textarea name="notes" rows="3" maxlength="2000" placeholder="記下喜歡的景點、旅遊心得或下次想做的事">${escape(r.notes)}</textarea></label>
        </div>
        <datalist id="journal-countries">${getCountries().map(c => `<option value="${escape(c.name)}"></option>`).join('')}</datalist>
        <datalist id="journal-cities">${getCountries().flatMap(c => c.cities.map(x => `<option value="${escape(x.name)}"></option>`)).join('')}</datalist>
        <p class="muted">國家、城市或景點至少填一項，其他欄位都可留空。想去的地點等行程確定後再填日期即可。</p>
        <div class="journal-actions"><button class="primary-button" type="submit">${icon('check',17)} 儲存紀錄</button></div>
      </form></section>`;
  }
  function recordCard(r) {
    const country = r.status === 'wishlist' && getCountries().find(c => c.name === r.country);
    const tags = [
      travelStyles[r.travelStyle],
      r.status === 'wishlist' && r.priority && '優先度 ' + priorities[r.priority],
      r.status === 'wishlist' && r.budget && '每人預算 NT$' + Number(r.budget).toLocaleString('en-US')
    ].filter(Boolean);
    return `<article class="journal-card">
      ${country ? `<a class="journal-art" href="#/country/${country.id}" aria-label="查看${escape(country.name)}旅遊指南">${art(country.id)}</a>` : ''}
      <div class="journal-card-top"><span class="journal-badge">${r.status === 'visited' ? '已去過' : '想去'}</span><span class="journal-date">${icon('calendar',16)} ${escape(dateLabel(r))}</span></div>
      <h3>${escape(title(r))}</h3>
      ${r.places && r.places !== title(r) ? `<p class="journal-places">${icon('pin',16)} ${escape(r.places)}</p>` : ''}
      ${tags.length ? `<div class="highlights">${tags.map(t => `<span>${escape(t)}</span>`).join('')}</div>` : ''}
      ${r.notes ? `<p class="journal-notes">${escape(r.notes)}</p>` : ''}
      <div class="journal-card-actions">
        <button class="text-button" data-journal="edit" data-id="${escape(r.id)}">編輯</button>
        ${r.status === 'wishlist' ? `<button class="text-button" data-journal="visit" data-id="${escape(r.id)}">${icon('check',15)} 標記已去過</button>` : ''}
        ${deleteId === r.id ? `<button class="text-button danger" data-journal="delete" data-id="${escape(r.id)}">確認刪除</button><button class="text-button" data-journal="keep">取消</button>` : `<button class="text-button danger" data-journal="ask-delete" data-id="${escape(r.id)}">刪除</button>`}
      </div></article>`;
  }
  function view() {
    const list = sortRecords(records,tab), wish = tab === 'wishlist';
    return `<main class="page journal-page">
      <div class="journal-heading"><div><div class="section-kicker">${wish ? 'WISHLIST' : 'TRAVEL JOURNAL'}</div><h1>${wish ? '想去清單' : '旅遊足跡'}</h1><p class="muted">${wish ? '收藏的目的地都在這裡，可補上旅遊方式、預算、優先度與預計年月。依優先度與時間排列。' : '記錄去過的地方與旅遊心得。'}</p></div>
      <button class="primary-button" data-journal="add">${icon('plus',18)} 新增紀錄</button></div>
      <div class="journal-tabs" role="tablist" aria-label="紀錄類型">
        ${[['visited','已去過'],['wishlist','想去清單']].map(([key,label]) => `<button role="tab" aria-selected="${tab === key}" class="${tab === key ? 'selected' : ''}" data-journal="tab" data-id="${key}">${label} <span>${records.filter(r => r.status === key).length}</span></button>`).join('')}
      </div>
      ${message ? `<p class="journal-message" role="status">${escape(message)}</p>` : ''}
      ${form()}
      ${list.length ? `<div class="journal-grid">${list.map(recordCard).join('')}</div>` : `<div class="empty-state">${icon(tab === 'visited' ? 'map' : 'pin',32)}<h2>${tab === 'visited' ? '還沒有去過的紀錄' : '想去清單還是空的'}</h2><p>${wish ? '在旅遊探索按下書籤，或直接新增想去的地點。' : '新增地點與日期，開始建立你的旅遊足跡。'}</p><button class="primary-button" data-journal="add">${icon('plus',17)} 新增紀錄</button></div>`}
      ${cloudPanel?.() ?? ''}
      <div class="journal-backup"><p>${cloudPanel ? '紀錄會先存在這個瀏覽器，登入雲端同步後也會存到雲端。' : '紀錄只儲存在目前的瀏覽器。'}可匯出備份，或匯入先前的紀錄。</p>
      <button class="text-button" data-journal="export">匯出備份</button><label class="text-button import-label">匯入備份<input id="journal-import" type="file" accept=".json,application/json"></label></div>
    </main>`;
  }
  function showForm() {
    refresh();
    document.querySelector('#journal-form')?.scrollIntoView({behavior:'smooth',block:'start'});
    document.querySelector('#record-form [name="country"]')?.focus({preventScroll:true});
  }
  function click(e) {
    const button = e.target.closest('[data-journal]');
    if (!button) return false;
    const action = button.dataset.journal, id = button.dataset.id;
    message = '';
    if (action === 'tab' && statuses.includes(id)) { setTab(id); editor = null; deleteId = null; refresh(); }
    if (action === 'add') { editor = blank(tab); deleteId = null; showForm(); }
    if (action === 'cancel') { editor = null; refresh(); }
    if (action === 'edit' || action === 'visit') {
      const record = records.find(r => r.id === id);
      if (record) { editor = {...record, ...(action === 'visit' ? {status:'visited'} : {})}; deleteId = null; showForm(); }
    }
    if (action === 'ask-delete') { deleteId = id; refresh(); }
    if (action === 'keep') { deleteId = null; refresh(); }
    if (action === 'delete') {
      load(); // 以最新的儲存內容為準，避免蓋掉其他分頁或雲端剛寫入的紀錄
      const old = records; records = records.filter(r => r.id !== id);
      if (!persist()) records = old;
      else message = '已刪除紀錄。';
      deleteId = null; editor = null; refresh();
    }
    if (action === 'export') {
      const url = URL.createObjectURL(new Blob([JSON.stringify(records,null,2)],{type:'application/json'}));
      const a = document.createElement('a'); a.href = url; a.download = 'roam-atlas-journal.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
    }
    return true;
  }
  function submit(e) {
    if (e.target.id !== 'record-form' || !editor) return false;
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target));
    const record = normalizeRecord({...values,id:editor.id || makeId()});
    if (!record) {
      message = '請至少填寫一個地點，並確認結束日期不早於開始日期。';
      const status = document.querySelector('#journal-form .form-error') || document.createElement('p');
      status.className = 'form-error'; status.setAttribute('role','alert'); status.textContent = message;
      e.target.append(status); return true;
    }
    load();
    const old = records;
    records = records.some(r => r.id === record.id) ? records.map(r => r.id === record.id ? record : r) : [...records,record];
    if (!persist()) { records = old; const p = document.createElement('p'); p.className='form-error'; p.textContent=message; e.target.append(p); return true; }
    setTab(record.status); editor = null; deleteId = null; message = '已儲存紀錄。'; refresh(); return true;
  }
  async function change(e) {
    if (e.target.name === 'status' && e.target.form?.id === 'record-form') {
      e.target.form.querySelector('.wish-fields').hidden = e.target.value !== 'wishlist';
      return;
    }
    if (e.target.id !== 'journal-import' || !e.target.files?.[0]) return;
    try {
      const imported = JSON.parse(await e.target.files[0].text());
      if (!Array.isArray(imported)) throw Error();
      const valid = imported.map(normalizeRecord);
      if (valid.some(r => !r)) throw Error();
      load();
      const ids = new Set(records.map(r => r.id));
      const additions = valid.filter(r => { if (ids.has(r.id)) return false; ids.add(r.id); return true; });
      const old = records; records = [...records,...additions];
      if (!persist({imported:true})) records = old;
      else message = `已匯入 ${additions.length} 筆新紀錄，重複紀錄已略過。`;
    } catch { message = '匯入失敗，請選擇有效的旅遊紀錄 JSON 備份。'; }
    refresh();
  }
  function open(status) {
    tab = status; editor = null; deleteId = null; message = notice; notice = '';
  }
  const wishesFor = name => records.filter(r => r.status === 'wishlist' && r.country === name);
  // 回傳 false 表示未變更，需前往想去清單查看原因。
  function toggleWish(name) {
    load();
    const wishes = wishesFor(name), old = records;
    if (wishes.some(r => !isBareWish(r))) {
      notice = `「${name}」已填寫想去計畫，為避免誤刪，請在這裡編輯或刪除。`;
      return false;
    }
    records = wishes.length ? records.filter(r => !wishes.includes(r)) : [...records,normalizeRecord({...blank('wishlist'),id:makeId(),country:name})];
    if (persist()) return true;
    records = old; notice = message;
    return false;
  }
  // 加入一筆外部來源的紀錄（例如社群行程）；同一 id 已存在時不重複。
  function addRecord(input) {
    load();
    const record = normalizeRecord(input);
    if (!record) return false;
    if (records.some(r => r.id === record.id)) return true;
    const old = records; records = [...records,record];
    if (persist()) return true;
    records = old; notice = message;
    return false;
  }
  // 將舊版「收藏清單」併入想去清單，儲存成功後才移除舊資料。
  function migrateFavorites(key) {
    let ids;
    try { ids = JSON.parse(localStorage.getItem(key)); } catch { return; }
    if (!Array.isArray(ids)) return;
    load();
    const old = records;
    records = mergeFavorites(records,ids,getCountries());
    const added = records.length - old.length;
    if (added && !persist({imported:true})) { records = old; notice = message; return; }
    try { localStorage.removeItem(key); } catch {}
    if (added) notice = `已將 ${added} 個收藏併入想去清單。`;
  }
  // reload：重新讀取 localStorage（雲端同步寫入後呼叫），不影響編輯中的表單。
  return {view,click,submit,change,open,toggleWish,addRecord,hasRecord:id => records.some(r => r.id === id),migrateFavorites,reload:load,isEditing:() => editor !== null,isWished:name => wishesFor(name).length > 0,getTab:() => tab};
}
