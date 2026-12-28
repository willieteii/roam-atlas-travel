import { orderCities } from './route-order.js';

/** Build a suggested trip using city priorities and the recommended travel order. */
export function buildItinerary(country, requestedDays, direction = 'forward') {
  const count = Math.max(1, Math.min(60, Math.floor(Number(requestedDays) || 1)));
  const cities = Array.isArray(country?.cities) ? country.cities : [];
  const days = [];
  const excluded = [];
  let remaining = count;
  const duration = value => Math.max(1, Math.floor(Number(value) || 1));
  const included = [];
  const route = [];
  const append = (name, length, highlights, reason) => {
    const items = Array.isArray(highlights) ? highlights.filter(x => typeof x === 'string') : [];
    for (let i = 0; i < length; i++) {
      const activity = items.filter((_, index) => index % length === i);
      days.push({
        day: days.length + 1,
        title: name,
        activities: activity.length ? activity : [i === 0 ? '抵達與認識市區' : '自由探索與在地體驗'],
        reason: reason || ''
      });
    }
  };
  for (const city of cities) {
    const stay = duration(city.days);
    const proposed = orderCities(country, [...included.map(x => x.city.id),city.id]);
    const travelTotal = proposed.cities.reduce((n,x) => n + x.travel,0);
    const previousTravel = orderCities(country, included.map(x => x.city.id)).cities.reduce((n,x) => n + x.travel,0);
    const travel = Math.max(0, travelTotal - previousTravel);
    if (remaining >= stay + travel || (included.length === 0 && remaining > 0)) {
      const allocated = Math.min(stay, remaining);
      remaining -= allocated + travel;
      included.push({ city, allocated, excursions: [] });
    } else {
      excluded.push({ name: city.name, reason: '天數不足，含移動建議再預留 ' + (stay + travel) + ' 天。' });
    }
  }
  // Nearby excursions are considered only after the main cities.
  const excursions = included.flatMap(entry => (entry.city.nearby || []).map(place => ({entry, place})))
    .sort((a, b) => (a.place.priority || 1) - (b.place.priority || 1));
  for (const { entry, place } of excursions) {
      const extra = duration(place.days);
      if (remaining >= extra) {
        entry.excursions.push({ place, extra });
        remaining -= extra;
      } else {
        excluded.push({ name: place.name, reason: '需額外 ' + extra + ' 天，天數充足時再加入。' });
      }
  }
  // Keep excursions adjacent to their base city to avoid unnecessary backtracking.
  const ordered = orderCities(country, included.map(x => x.city.id), direction);
  for (const { city, travel } of ordered.cities) {
    const { allocated, excursions } = included.find(x => x.city.id === city.id);
    route.push({name:city.name,kind:'city',days:allocated,reason:city.reason});
    if (travel) append('移動至' + city.name, travel, ['城際交通與入住'], '預留跨城移動時間。');
    append(city.name, allocated, city.highlights, city.reason);
    for (const { place, extra } of excursions) {
      route.push({name:place.name,kind:'nearby',days:extra,reason:place.reason});
      append(place.name, extra, place.highlights?.length ? place.highlights : [place.reason], place.reason);
    }
  }
  while (remaining > 0 && cities.length) {
    days.push({ day: days.length + 1, title: '自由活動', activities: ['補逛景點、購物或安排休息'], reason: '保留彈性時間。' });
    remaining--;
  }
  const recommendation = !cities.length ? '目前沒有城市資料。' :
    excluded.length ? '目前安排優先體驗主要城市。增加天數可納入：' + excluded.map(x => x.name).join('、') + '。' :
    '天數可涵蓋主要城市與周邊景點，並保留自由活動時間。';
  return { days, recommendation, excluded, route, routeReason:ordered.reason };
}

export function getTripOptions(country) {
  const cities = Array.isArray(country?.cities) ? country.cities : [];
  if (!cities.length) return [];
  const duration = value => Math.max(1, Math.floor(Number(value) || 1));
  const core = orderCities(country).cities.reduce((sum, entry) => sum + duration(entry.city.days) + entry.travel, 0);
  const extended = cities.reduce((sum, city) => sum + (city.nearby || []).reduce((n, place) => n + duration(place.days), 0), core);
  return [
    { days: duration(cities[0].days), label: '精華遊' },
    { days: core, label: '城市遊' },
    { days: extended, label: '完整遊' }
  ].filter((option, index, all) => all.findIndex(x => x.days === option.days) === index);
}
