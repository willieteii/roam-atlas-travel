export const travelStyles = {independent:'自由行',package:'機加酒',group:'跟團',private:'包車／小團',other:'其他'};
const lengths = {short:['5 天以內',1,5],medium:['6–9 天',6,9],long:['10 天以上',10,Infinity]};
const sorts = {recent:'最近發布',cheap:'金額低到高',days:'天數少到多'};
const isText = v => typeof v === 'string' && v.trim().length > 0;
const isLink = v => { try { return new URL(v).protocol === 'https:'; } catch { return false; } };

// 回傳資料問題清單，空陣列代表可以使用。
export function checkTrip(t, countries) {
  const errors = [];
  for (const key of ['id','community','title','country','summary']) if (!isText(t?.[key])) errors.push(key);
  if (errors.length) return errors;
  if (!isLink(t.url)) errors.push('url');
  if (!/^2026-(0[1-9]|1[0-2])$/.test(t.published)) errors.push('published');
  if (t.countryId !== null && !countries.some(c => c.id === t.countryId && c.name === t.country)) errors.push('countryId');
  for (const key of ['cities','route']) if (!Array.isArray(t[key]) || !t[key].every(isText)) errors.push(key);
  if (!Number.isInteger(t.days) || t.days < 1 || t.days > 120) errors.push('days');
  if (!Object.hasOwn(travelStyles,t.travelStyle)) errors.push('travelStyle');
  if (!['page','snippet'].includes(t.verified)) errors.push('verified');
  const c = t.cost;
  if (!c || !Number.isInteger(c.min) || !Number.isInteger(c.max) || c.min <= 0 || c.max < c.min) errors.push('cost');
  else {
    if (!['reported','estimated'].includes(c.basis)) errors.push('cost.basis');
    if (!isText(c.includes) || !isText(c.note)) errors.push('cost.note');
    if (c.sources !== undefined && !(Array.isArray(c.sources) && c.sources.every(isLink))) errors.push('cost.sources');
  }
  return errors;
}

export function filterTrips(trips, {community = '',country = '',style = '',length = '',budget = '',sort = 'recent'}) {
  const [,low,high] = lengths[length] || ['',0,Infinity];
  return trips.filter(t => (!community || t.community === community) && (!country || t.country === country) &&
    (!style || t.travelStyle === style) && t.days >= low && t.days <= high && (!budget || t.cost.min <= Number(budget)))
    .sort((a,b) => sort === 'cheap' ? a.cost.min - b.cost.min : sort === 'days' ? a.days - b.days : b.published.localeCompare(a.published));
}

export const costLabel = ({min,max}) => {
  const n = v => v.toLocaleString('en-US');
  return min === max ? `NT$${n(min)}` : `NT$${n(min)}–${n(max)}`;
};

export function createCommunity({ escape, icon, art, isWished, getTrips }) {
  let filters = {community:'',country:'',style:'',length:'',budget:'',sort:'recent'};
  const count = (key,value) => getTrips().filter(t => t[key] === value).length;
  const unique = key => [...new Set(getTrips().map(t => t[key]))].sort((a,b) => count(key,b) - count(key,a));
  const select = (key,label,options) => `<label class="trip-filter"><span>${label}</span><select data-trip-filter="${key}">${options.map(([value,name]) => `<option value="${escape(value)}" ${filters[key] === String(value) ? 'selected' : ''}>${escape(name)}</option>`).join('')}</select></label>`;
  function card(t) {
    const wished = isWished(t);
    return `<article class="trip-card">
      ${t.countryId ? `<a class="trip-art" href="#/country/${escape(t.countryId)}" aria-label="查看${escape(t.country)}旅遊指南">${art(t.countryId)}</a>` : ''}
      <div class="trip-body">
        <div class="journal-card-top"><span class="journal-badge">${escape(t.community)}</span><span class="journal-date">${t.publishedApprox ? '約 ' : ''}${escape(t.published.replace('-',' 年 ').replace(/ 0?(\d+)$/,' $1 月'))}</span></div>
        <h3>${escape(t.title)}</h3>
        <p class="journal-places">${icon('pin',16)} <span>${escape([t.country,...t.cities].join(' · '))}</span></p>
        <div class="highlights"><span>${t.days} 天</span><span>${travelStyles[t.travelStyle]}</span></div>
        <p class="trip-summary">${escape(t.summary)}</p>
        <div class="trip-cost"><div><strong>${costLabel(t.cost)}</strong><span>每人 · ${escape(t.cost.includes)}</span></div><em class="${t.cost.basis}">${t.cost.basis === 'reported' ? '原文金額' : '估算'}</em></div>
        <details><summary>行程與金額說明</summary>
          ${t.route.length ? `<ol class="trip-route">${t.route.map(r => `<li>${escape(r)}</li>`).join('')}</ol>` : ''}
          <p>${escape(t.cost.note)}</p>
          ${t.cost.sources?.length ? `<p>金額參考 ${t.cost.sources.map((s,i) => `<a href="${escape(s)}" target="_blank" rel="noopener noreferrer">來源 ${i+1} ↗</a>`).join(' ')}</p>` : ''}
          ${t.verified === 'snippet' ? '<p>無法直接開啟原文，內容依搜尋結果摘要整理，請以原文為準。</p>' : ''}
        </details>
        <div class="trip-actions"><a href="${escape(t.url)}" target="_blank" rel="noopener noreferrer">查看原文 ↗</a>
        <button class="text-button" data-trip-wish="${escape(t.id)}" ${wished ? 'disabled' : ''}>${wished ? '已加入想去清單' : `${icon('plus',15)} 加入想去清單`}</button></div>
      </div></article>`;
  }
  function results() {
    const list = filterTrips(getTrips(),filters);
    return `<p class="result-count" role="status">${list.length} 個行程</p>${list.length ? `<div class="trip-grid">${list.map(card).join('')}</div>` : '<div class="empty">沒有符合條件的行程，試試放寬篩選。</div>'}`;
  }
  function view() {
    const options = key => unique(key).map(v => [v,`${v}（${count(key,v)}）`]);
    return `<main class="page trips-page"><div class="section-kicker">COMMUNITY PICKS 2026</div><h1>社群推薦行程</h1>
      <p class="muted">整理 2026 年各社群分享的行程，金額為台灣出發的每人概算。實際價格請依出發日期重新確認。</p>
      <div class="trip-filters">
        ${select('community','社群',[['','全部社群'],...options('community')])}
        ${select('country','目的地',[['','全部目的地'],...options('country')])}
        ${select('style','旅遊方式',[['','全部方式'],...Object.entries(travelStyles).filter(([k]) => count('travelStyle',k))])}
        ${select('length','天數',[['','不限天數'],...Object.entries(lengths).map(([k,v]) => [k,v[0]])])}
        ${select('budget','每人預算',[['','不限預算'],['30000','3 萬以內'],['50000','5 萬以內'],['100000','10 萬以內'],['150000','15 萬以內']])}
        ${select('sort','排序',Object.entries(sorts))}
      </div><div id="trip-results">${results()}</div></main>`;
  }
  function refresh() {
    const target = document.querySelector('#trip-results');
    if (target) target.innerHTML = results();
  }
  function change(e) {
    const key = e.target.dataset?.tripFilter;
    if (!key) return false;
    filters = {...filters,[key]:e.target.value};
    refresh();
    return true;
  }
  return {view,change,refresh};
}
