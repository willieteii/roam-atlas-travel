const KEY = 'roam-travel-journal-v1';
const statuses = ['visited','wishlist'];
const fields = ['country','city','places','start','end','notes'];

export function normalizeRecord(input) {
  if (!input || !statuses.includes(input.status)) return null;
  const record = { id: String(input.id || '').slice(0,100), status: input.status };
  for (const field of fields) record[field] = String(input[field] ?? '').trim().slice(0, field === 'notes' ? 2000 : 300);
  if (!record.id || (!record.country && !record.city && !record.places)) return null;
  for (const field of ['start','end']) if (record[field] && !/^\d{4}-\d{2}-\d{2}$/.test(record[field])) return null;
  if (record.start && record.end && record.end < record.start) return null;
  return record;
}

export function createJournal({ escape, icon, getCountries, refresh }) {
  let records = [];
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (Array.isArray(saved)) records = saved.map(normalizeRecord).filter(Boolean);
  } catch {}
  let tab = 'visited', editor = null, message = '', deleteId = null;
  const makeId = () => globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2);
  const persist = () => {
    try { localStorage.setItem(KEY, JSON.stringify(records)); return true; }
    catch { message = '無法儲存至瀏覽器，請檢查儲存空間或隱私設定。'; return false; }
  };
  const dateLabel = r => r.start ? r.start + (r.end && r.end !== r.start ? ' 至 ' + r.end : '') : (r.status === 'visited' ? '日期未填' : '日期未定');
  const title = r => [r.country,r.city].filter(Boolean).join(' · ') || r.places;
  const blank = status => ({status,country:'',city:'',places:'',start:'',end:'',notes:''});
  function form() {
    if (!editor) return '';
    const r = editor;
    const input = (key,label,placeholder,extra='') => `<label class="journal-field"><span>${label}</span><input name="${key}" value="${escape(r[key])}" placeholder="${placeholder}" ${extra}></label>`;
    return `<section class="journal-form" id="journal-form">
      <div class="journal-form-heading"><h2>${r.id ? '編輯紀錄' : '新增旅遊紀錄'}</h2><button class="text-button" type="button" data-journal="cancel">取消</button></div>
      <form id="record-form">
        <div class="journal-fields">
          <label class="journal-field"><span>紀錄類型</span><select name="status"><option value="visited" ${r.status === 'visited' ? 'selected' : ''}>已去過</option><option value="wishlist" ${r.status === 'wishlist' ? 'selected' : ''}>想去</option></select></label>
          ${input('country','國家／地區','例如：日本','list="journal-countries" maxlength="300"')}
          ${input('city','城市','例如：京都','list="journal-cities" maxlength="300"')}
          ${input('places','景點／行程地點','例如：清水寺、嵐山','maxlength="300"')}
          ${input('start','開始日期','', 'type="date"')}
          ${input('end','結束日期','', 'type="date"')}
          <label class="journal-field full-field"><span>備註／心得</span><textarea name="notes" rows="3" maxlength="2000" placeholder="記下喜歡的景點、旅遊心得或下次想做的事">${escape(r.notes)}</textarea></label>
        </div>
        <datalist id="journal-countries">${getCountries().map(c => `<option value="${escape(c.name)}"></option>`).join('')}</datalist>
        <datalist id="journal-cities">${getCountries().flatMap(c => c.cities.map(x => `<option value="${escape(x.name)}"></option>`)).join('')}</datalist>
        <p class="muted">國家、城市或景點至少填一項。日期可留空。</p>
        <div class="journal-actions"><button class="primary-button" type="submit">${icon('check',17)} 儲存紀錄</button></div>
      </form></section>`;
  }
  function recordCard(r) {
    return `<article class="journal-card">
      <div class="journal-card-top"><span class="journal-badge">${r.status === 'visited' ? '已去過' : '想去'}</span><span class="journal-date">${icon('calendar',16)} ${escape(dateLabel(r))}</span></div>
      <h3>${escape(title(r))}</h3>
      ${r.places && r.places !== title(r) ? `<p class="journal-places">${icon('pin',16)} ${escape(r.places)}</p>` : ''}
      ${r.notes ? `<p class="journal-notes">${escape(r.notes)}</p>` : ''}
      <div class="journal-card-actions">
        <button class="text-button" data-journal="edit" data-id="${escape(r.id)}">編輯</button>
        ${r.status === 'wishlist' ? `<button class="text-button" data-journal="visit" data-id="${escape(r.id)}">${icon('check',15)} 標記已去過</button>` : ''}
        ${deleteId === r.id ? `<button class="text-button danger" data-journal="delete" data-id="${escape(r.id)}">確認刪除</button><button class="text-button" data-journal="keep">取消</button>` : `<button class="text-button danger" data-journal="ask-delete" data-id="${escape(r.id)}">刪除</button>`}
      </div></article>`;
  }
  function view() {
    const list = records.filter(r => r.status === tab).sort((a,b) => (b.start || '').localeCompare(a.start || ''));
    return `<main class="page journal-page">
      <div class="journal-heading"><div><div class="section-kicker">TRAVEL JOURNAL</div><h1>旅遊足跡</h1><p class="muted">記錄去過的地方，也收藏下一次想去的目的地。</p></div>
      <button class="primary-button" data-journal="add">${icon('plus',18)} 新增紀錄</button></div>
      <div class="journal-tabs" role="tablist" aria-label="紀錄類型">
        ${[['visited','已去過'],['wishlist','想去清單']].map(([key,label]) => `<button role="tab" aria-selected="${tab === key}" class="${tab === key ? 'selected' : ''}" data-journal="tab" data-id="${key}">${label} <span>${records.filter(r => r.status === key).length}</span></button>`).join('')}
      </div>
      ${message ? `<p class="journal-message" role="status">${escape(message)}</p>` : ''}
      ${form()}
      ${list.length ? `<div class="journal-grid">${list.map(recordCard).join('')}</div>` : `<div class="empty-state">${icon(tab === 'visited' ? 'map' : 'pin',32)}<h2>${tab === 'visited' ? '還沒有去過的紀錄' : '想去清單還是空的'}</h2><p>新增地點與日期，開始建立你的旅遊清單。</p><button class="primary-button" data-journal="add">${icon('plus',17)} 新增紀錄</button></div>`}
      <div class="journal-backup"><p>紀錄只儲存在目前的瀏覽器。可匯出備份，或匯入先前的紀錄。</p>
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
    if (action === 'tab' && statuses.includes(id)) { tab = id; editor = null; deleteId = null; refresh(); }
    if (action === 'add') { editor = blank(tab); deleteId = null; showForm(); }
    if (action === 'cancel') { editor = null; refresh(); }
    if (action === 'edit' || action === 'visit') {
      const record = records.find(r => r.id === id);
      if (record) { editor = {...record, ...(action === 'visit' ? {status:'visited'} : {})}; deleteId = null; showForm(); }
    }
    if (action === 'ask-delete') { deleteId = id; refresh(); }
    if (action === 'keep') { deleteId = null; refresh(); }
    if (action === 'delete') {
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
    const old = records;
    records = records.some(r => r.id === record.id) ? records.map(r => r.id === record.id ? record : r) : [...records,record];
    if (!persist()) { records = old; const p = document.createElement('p'); p.className='form-error'; p.textContent=message; e.target.append(p); return true; }
    tab = record.status; editor = null; deleteId = null; message = '已儲存紀錄。'; refresh(); return true;
  }
  async function change(e) {
    if (e.target.id !== 'journal-import' || !e.target.files?.[0]) return;
    try {
      const imported = JSON.parse(await e.target.files[0].text());
      if (!Array.isArray(imported)) throw Error();
      const valid = imported.map(normalizeRecord);
      if (valid.some(r => !r)) throw Error();
      const ids = new Set(records.map(r => r.id));
      const additions = valid.filter(r => { if (ids.has(r.id)) return false; ids.add(r.id); return true; });
      const old = records; records = [...records,...additions];
      if (!persist()) records = old;
      else message = `已匯入 ${additions.length} 筆新紀錄，重複紀錄已略過。`;
    } catch { message = '匯入失敗，請選擇有效的旅遊紀錄 JSON 備份。'; }
    refresh();
  }
  return {view,click,submit,change};
}
