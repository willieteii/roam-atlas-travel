import { landscape } from './art.js';
import { buildItinerary, getTripOptions } from './itinerary.js';
import { orderCities } from './route-order.js';
import { combos } from './combos.js';
import { createJournal } from './journal.js';
import { createCloud } from './cloud.js';
import { createCommunity } from './community.js';

const app = document.querySelector('#app');
const icons = {
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  pin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4Z"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Zm6-3v15m6-12v15"/>',
  back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  spark: '<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z"/>'
};
const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const readStore = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const writeStore = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
let plans = readStore('roam-plans', {});
let countries = [], region = '全部目的地', query = '', selectedDays = 7, selectedDirection = 'forward';
const byId = id => countries.find(c => c.id === id);
const sumDays = c => orderCities(c).cities.reduce((n, x) => n + x.city.days + x.travel, 0);
const maxDays = c => sumDays(c) + c.cities.reduce((n, x) => n + x.nearby.reduce((m, p) => m + p.days, 0), 0);
const dayRange = c => sumDays(c) === maxDays(c) ? `${sumDays(c)} 天` : `${sumDays(c)}–${maxDays(c)} 天`;
const artCache = new Map();
function cardArt(id) {
  if (!artCache.has(id)) artCache.set(id, 'data:image/svg+xml,' + encodeURIComponent(landscape(id)));
  return `<img class="landscape" src="${artCache.get(id)}" alt="" loading="lazy" decoding="async">`;
}
const route = () => location.hash.slice(2) || 'explore';
const journal = createJournal({escape,icon,art:cardArt,getCountries:() => countries,refresh:renderJournal,onPersist:options => cloud.notifyChanged(options),cloudPanel:() => cloud.view()});
const cloud = createCloud({escape,icon,onData:showStoredData});
let trips = null;
const community = createCommunity({escape,icon,art:cardArt,getTrips:() => trips || [],isWished:t => journal.hasRecord('trip-' + t.id)});
// 雲端同步寫入 localStorage 後，更新目前畫面。
function showStoredData() {
  plans = readStore('roam-plans',{});
  journal.reload();
  const current = route();
  if (current === 'journal' || current === 'wishlist') { if (!journal.isEditing()) renderJournal(); }
  else if (current === 'planner') planner();
  else if (current === 'community') community.refresh();
  else if (current.startsWith('country/')) { const c = byId(current.split('/')[1]); if (c) updateWishButton(c); }
  else renderCards();
}
window.addEventListener('storage', e => { if (e.key === 'roam-plans' || e.key === null) plans = readStore('roam-plans',{}); });
async function renderCommunity() {
  if (!trips) {
    app.innerHTML = header('community') + '<main class="page trips-page"><p class="muted" role="status">載入社群行程中…</p></main>';
    try {
      const response = await fetch(new URL('../data/community.json', import.meta.url));
      if (!response.ok) throw new Error();
      trips = await response.json();
    } catch {
      if (route() === 'community') app.innerHTML = header('community') + '<main class="page trips-page"><h1>無法載入社群行程</h1><p>請檢查網路後重新整理頁面。</p></main>';
      return;
    }
    if (route() !== 'community') return;
  }
  app.innerHTML = header('community') + community.view();
}
function renderJournal() {
  app.innerHTML = header(journal.getTab() === 'wishlist' ? 'wishlist' : 'journal') + journal.view();
}

function header(active) {
  const nav = [['explore','旅遊探索'],['community','社群行程'],['planner','行程規劃'],['wishlist','想去清單'],['journal','旅遊足跡']];
  return `<header class="site-header"><div class="header-inner">
    <a class="brand" href="#/explore" aria-label="漫遊圖集首頁"><span class="brand-mark">${icon('compass', 30)}</span><span class="brand-name">漫遊圖集 <small>ROAM ATLAS</small></span></a>
    <nav aria-label="主選單">${nav.map(([key,label]) => `<a href="#/${key}" class="${active === key ? 'active' : ''}">${label}</a>`).join('')}</nav>
    <span class="header-end">${icon('compass',18)} <span>旅行靈感庫</span></span>
  </div></header>`;
}
function card(c) {
  const saved = journal.isWished(c.name);
  return `<article class="country-card">
    <div class="card-art"><a href="#/country/${c.id}" class="art-link" aria-label="探索${escape(c.name)}">${cardArt(c.id)}</a>
    <span class="region-badge">${escape(c.region)}</span>
    <button class="save-icon ${saved ? 'saved' : ''}" data-favorite="${c.id}" aria-label="${escape(c.name)}：想去清單" aria-pressed="${saved}">${icon('bookmark',19)}</button></div>
    <a class="card-content" href="#/country/${c.id}"><div class="card-heading"><h3>${escape(c.name)}</h3><span class="country-code">${escape(c.id.toUpperCase())}</span></div>
    <p class="city-list">${icon('pin',16)} <span>${c.cities.map(x => escape(x.name)).join(' · ')}</span></p>
    <div class="card-footer"><span>${icon('calendar',16)} 建議 ${dayRange(c)}</span><span class="card-arrow">${icon('arrow',18)}</span></div></a>
  </article>`;
}
function filtered() {
  const q = query.trim().toLowerCase();
  return countries.filter(c => (region === '全部目的地' || c.region === region) &&
    (!q || [c.name,c.id,c.region,...c.cities.flatMap(x => [x.name,...x.highlights,...x.nearby.map(p => p.name)])].join(' ').toLowerCase().includes(q)));
}
function renderCards() {
  const list = filtered();
  const target = document.querySelector('#country-grid');
  if (!target) return;
  target.innerHTML = list.length ? list.map(card).join('') : '<div class="empty">找不到符合條件的目的地，試試其他關鍵字。</div>';
  document.querySelector('#result-count').textContent = `${list.length} 個目的地`;
}
function explore() {
  app.innerHTML = header('explore') + `<main class="page">
    <section class="hero">
      <div class="hero-art">${landscape('austria', true)}</div><div class="hero-shade"></div>
      <div class="hero-copy"><div class="eyebrow"><span></span> TRAVEL INSPIRATION</div>
      <h1>下一站，去你<br>嚮往的地方。</h1>
      <p>探索經典城市與周邊景點，規劃屬於你的旅行。</p>
      <button class="hero-button" data-scroll>探索目的地 ${icon('arrow',17)}</button></div>
      <div class="hero-caption">${icon('pin',15)} 阿爾卑斯湖區 · 風景插畫</div>
    </section>
    <section class="explore-section" id="explore-section">
      <div class="section-heading"><div><div class="section-kicker">DESTINATIONS</div><h2>探索目的地</h2><p>從第一次造訪的經典城市，找出最適合你的旅行組合。</p></div>
      <label class="search-box">${icon('search',19)}<input id="search" type="search" placeholder="搜尋國家或城市" value="${escape(query)}" aria-label="搜尋國家或城市"></label></div>
      <div class="filter-row"><div class="filters">${['全部目的地', ...new Set(countries.map(c => c.region))].map(r => `<button data-region="${escape(r)}" class="${r === region ? 'selected' : ''}" aria-pressed="${r === region}">${escape(r)}</button>`).join('')}</div><span id="result-count" class="result-count"></span></div>
      <div class="country-grid" id="country-grid"></div>
    </section>
  </main>`;
  renderCards();
}
function detail(c) {
  if (!c) { location.hash = '#/explore'; return; }
  const guideCities = orderCities(c).cities;
  const savedPlan = plans[c.id];
  selectedDays = Math.max(1, Math.min(30, Number(savedPlan?.days ?? savedPlan) || maxDays(c)));
  selectedDirection = savedPlan?.direction === 'reverse' ? 'reverse' : 'forward';
  app.innerHTML = header('planner') + `<main class="page detail-page">
    <a class="back-link" href="#/explore">${icon('back',17)} 返回探索</a>
    <section class="detail-banner"><div class="detail-art">${landscape(c.id,true)}</div><div class="detail-banner-shade"></div>
      <div class="detail-banner-copy"><div class="eyebrow">DESTINATION · ${escape(c.region)}</div><h1>${escape(c.name)}</h1><p>${c.cities.map(x => escape(x.name)).join(' · ')}</p></div>
    </section>
    <div class="detail-layout"><section><div class="section-kicker">CITY GUIDE</div><h2>城市與周邊推薦</h2><p class="muted">依首次造訪的體驗與移動便利性整理。</p>
    ${(c.combination || combos[c.id]) ? `<div class="combo-note"><h3>${icon('map',18)} 為什麼安排在一起</h3><p>${escape(c.combination || combos[c.id])}</p></div>` : ''}
    <div class="city-guides">${guideCities.map(({city:x,travel},i) => `<article class="guide-card"><div class="guide-title"><span class="number">${String(i+1).padStart(2,'0')}</span><h3>${escape(x.name)}</h3><span class="duration">${x.days} 天</span></div>
      <p>${escape(x.reason)}</p>${i && travel ? `<p>另預留 ${travel} 天城際移動。</p>` : ''}<div class="highlights">${x.highlights.map(h => `<span>${escape(h)}</span>`).join('')}</div>
      ${x.nearby.length ? `<div class="nearby"><h4>順遊推薦</h4>${x.nearby.map(p => `<div class="nearby-item"><div><strong>${escape(p.name)}</strong><p>${escape(p.reason)}</p></div><span class="duration">+ ${p.days} 天</span></div>`).join('')}</div>` : ''}
      ${x.sources.length ? `<div class="sources">參考來源 ${x.sources.map((s,j) => `<a href="${escape(s)}" target="_blank" rel="noopener noreferrer">旅遊資訊 ${j+1} ↗</a>`).join(' ')}</div>` : ''}
    </article>`).join('')}</div></section>
    <aside class="planner-panel"><div class="panel-icon">${icon('calendar',21)}</div><h2>規劃你的行程</h2><p class="muted">選擇旅行天數，即時查看安排。</p>
      <div class="trip-options">${getTripOptions(c).map(o => `<button data-days="${o.days}"><strong>${o.days} 天</strong><span>${o.label}</span></button>`).join('')}</div>
      <div class="stepper"><span>自訂天數</span><div><button data-step="-1" aria-label="減少一天">${icon('minus',16)}</button><strong id="day-value"></strong><button data-step="1" aria-label="增加一天">${icon('plus',16)}</button></div></div>
      <div id="plan-preview"></div>
      <p class="plan-note">天數為旅遊規劃估算，請另確認航班、城際交通與景點開放時間。</p>
      <button class="primary-button" data-save-plan="${c.id}">${icon('bookmark',17)} 儲存此行程</button>
      <button class="secondary-button" data-favorite="${c.id}"></button>
      <div id="save-status" role="status"></div>
    </aside></div></main>`;
  updateWishButton(c);
  updatePlan(c);
}
function updateWishButton(c) {
  const saved = journal.isWished(c.name), button = document.querySelector('.secondary-button');
  button.innerHTML = saved ? `${icon('check',17)} 已在想去清單` : `${icon('plus',17)} 加入想去清單`;
  button.setAttribute('aria-pressed',String(saved));
}
function updatePlan(c) {
  const plan = buildItinerary(c, selectedDays, selectedDirection);
  document.querySelector('#day-value').textContent = selectedDays + ' 天';
  document.querySelectorAll('[data-days]').forEach(b => b.classList.toggle('chosen', Number(b.dataset.days) === selectedDays));
  document.querySelector('[data-step="-1"]').disabled = selectedDays <= 1;
  document.querySelector('[data-step="1"]').disabled = selectedDays >= 30;
  document.querySelector('#plan-preview').innerHTML = `<section class="route-suggestion">
    <div class="route-suggestion-heading"><h3>${icon('map',18)} 推薦安排順序</h3>
      <select id="route-direction" aria-label="行程方向" ${plan.route.filter(x => x.kind === 'city').length < 2 ? 'disabled' : ''}>
        <option value="forward" ${selectedDirection === 'forward' ? 'selected' : ''}>推薦順序</option>
        <option value="reverse" ${selectedDirection === 'reverse' ? 'selected' : ''}>反向出發</option>
      </select></div>
    <p>${plan.route.filter(x => x.kind === 'city').length < 2 ? '目前天數優先安排一座主要城市，順遊景點會依剩餘天數加入。' : selectedDirection === 'reverse' ? '反向行程依推薦路線由終點往起點安排，適合從另一端入境。' : escape(plan.routeReason || c.combination || combos[c.id] || '依經典城市順序串聯，並將周邊景點安排在所屬城市之後。')}</p>
    <ol class="route-stops">${plan.route.map((stop,i) => `<li><span class="route-number">${i+1}</span><div><strong>${escape(stop.name)}</strong><small>${stop.kind === 'nearby' ? '順遊' : '主要城市／基地'} · ${stop.days} 天</small></div></li>`).join('')}</ol>
    <p class="route-note">若入境城市在另一端，可切換反向順序。順遊會跟隨所屬基地。</p>
    </section><div class="recommendation">${icon('spark',17)} <span>${escape(plan.recommendation)}</span></div>
    <h3 class="preview-title">每日安排</h3><div class="timeline">${plan.days.map(d => `<div class="timeline-day"><span class="day-label">D${d.day}</span><div><strong>${escape(d.title)}</strong><p>${d.activities.map(escape).join('、')}</p></div></div>`).join('')}</div>
    ${plan.excluded.length ? `<div class="excluded"><h4>天數不足，暫不加入</h4>${plan.excluded.map(p => `<p><strong>${escape(p.name)}</strong> · ${escape(p.reason)}</p>`).join('')}</div>` : ''}`;
}
function planner() {
  const list = countries.filter(c => Object.hasOwn(plans,c.id));
  app.innerHTML = header('planner') + `<main class="page collection-page"><div class="section-kicker">MY TRIPS</div>
    <h1>我的行程</h1><p class="muted">查看與調整已儲存的旅行方案。</p>
    ${list.length ? `<div class="country-grid">${list.map(c => `<div class="saved-plan"><a href="#/country/${c.id}">${cardArt(c.id)}<h3>${escape(c.name)}</h3><p>${plans[c.id]?.days ?? plans[c.id]} 天行程 · 調整行程 →</p></a><button data-delete-plan="${c.id}">移除行程</button></div>`).join('')}</div>`
      : `<div class="empty-state">${icon('calendar',32)}<h2>還沒有儲存的行程</h2><p>先探索目的地，找到喜歡的旅行靈感。</p><a class="primary-button" href="#/explore">探索目的地 ${icon('arrow',17)}</a></div>`}</main>`;
}
function render() {
  const current = route();
  if (current.startsWith('country/')) detail(byId(current.split('/')[1]));
  else if (current === 'favorites') { location.replace('#/wishlist'); return; }
  else if (current === 'journal' || current === 'wishlist') { journal.open(current === 'wishlist' ? 'wishlist' : 'visited'); renderJournal(); }
  else if (current === 'planner') planner();
  else if (current === 'community') renderCommunity();
  else explore();
  window.scrollTo(0,0);
}
document.addEventListener('input', e => {
  if (e.target.id === 'search') { query = e.target.value; renderCards(); }
});
document.addEventListener('submit', e => { if (!cloud.submit(e)) journal.submit(e); });
document.addEventListener('change', e => {
  if (community.change(e)) return;
  journal.change(e);
  if (e.target.id === 'route-direction') {
    selectedDirection = e.target.value === 'reverse' ? 'reverse' : 'forward';
    const c = byId(route().split('/')[1]);
    if (c) { updatePlan(c); document.querySelector('#save-status').textContent = ''; }
  }
});
document.addEventListener('click', e => {
  if (cloud.click(e) || journal.click(e)) return;
  const b = e.target.closest('button');
  if (!b) return;
  if (b.hasAttribute('data-scroll')) document.querySelector('#explore-section')?.scrollIntoView({behavior:'smooth'});
  if (b.dataset.region) {
    region = b.dataset.region;
    document.querySelectorAll('[data-region]').forEach(x => { x.classList.toggle('selected',x.dataset.region === region); x.setAttribute('aria-pressed',String(x.dataset.region === region)); });
    renderCards();
  }
  if (b.dataset.tripWish) {
    const t = trips?.find(x => x.id === b.dataset.tripWish);
    if (t && journal.addRecord({id:'trip-' + t.id,status:'wishlist',country:t.country,city:t.cities.join('、'),travelStyle:t.travelStyle,budget:t.cost.max,notes:`${t.title}（${t.days} 天，${t.community}）\n${t.url}`})) { b.disabled = true; b.textContent = '已加入想去清單'; }
    else location.hash = '#/wishlist';
  }
  if (b.dataset.favorite) {
    const country = byId(b.dataset.favorite);
    if (!journal.toggleWish(country.name)) location.hash = '#/wishlist';
    else if (route().startsWith('country/')) {
      updateWishButton(country);
      document.querySelector('#save-status').innerHTML = journal.isWished(country.name) ? '已加入，可到<a href="#/wishlist">想去清單</a>補上預算與時間' : '已從想去清單移除';
    } else renderCards();
  }
  const current = route();
  const c = current.startsWith('country/') ? byId(current.split('/')[1]) : null;
  if (c && (b.dataset.days || b.dataset.step)) {
    selectedDays = Math.max(1,Math.min(30,b.dataset.days ? Number(b.dataset.days) : selectedDays + Number(b.dataset.step)));
    updatePlan(c);
    document.querySelector('#save-status').textContent = '';
  }
  if (b.dataset.savePlan) {
    plans = readStore('roam-plans',{});
    plans[b.dataset.savePlan] = {days:selectedDays,direction:selectedDirection}; writeStore('roam-plans',plans); cloud.notifyChanged();
    document.querySelector('#save-status').textContent = '已儲存至我的行程';
  }
  if (b.dataset.deletePlan) {
    plans = readStore('roam-plans',{});
    delete plans[b.dataset.deletePlan]; writeStore('roam-plans',plans); cloud.notifyChanged(); planner();
  }
});
try {
  const response = await fetch(new URL('../data/destinations.json', import.meta.url));
  if (!response.ok) throw new Error('資料載入失敗');
  countries = await response.json();
  journal.migrateFavorites('roam-favorites');
  window.addEventListener('hashchange',render);
  render();
  cloud.start();
} catch {
  app.innerHTML = '<main class="page"><h1>無法載入目的地資料</h1><p>請重新整理頁面再試一次。</p></main>';
}
