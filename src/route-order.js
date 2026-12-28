// Suggested geographical sequences where the introductory city list is not a linear route.
const routes = {
  spain: {cities:['madrid','seville','barcelona'], travel:[0,1], direct:{'barcelona|madrid':0}, reason:'先串聯馬德里與塞維亞，再前往巴塞隆納，可將南部與東北部安排為分段移動。'},
  france: {cities:['strasbourg','paris','nice'], travel:[0,1], reason:'從史特拉斯堡經巴黎前往尼斯，讓長途移動集中在最後一段。'},
  belgium: {cities:['brussels','ghent','bruges'], travel:[0,0], reason:'從布魯塞爾經根特到布魯日，可沿鐵路逐站探索。'},
  poland: {cities:['gdansk','warsaw','krakow'], travel:[0,0], reason:'由北部格但斯克經華沙前往克拉科夫，沿南北方向串聯。'},
  thailand: {cities:['chiang-mai','bangkok','phuket'], travel:[1,1], reason:'先走清邁，再經曼谷前往普吉島，將北部文化與南部海島分段安排。'},
  greece: {cities:['thessaloniki','athens','santorini'], travel:[0,1], reason:'先走塞薩洛尼基與雅典，最後安排聖托里尼，島際交通需依班次調整。'},
  australia: {cities:['brisbane','sydney','melbourne'], travel:[1,1], reason:'沿東南方向從布里斯本到雪梨、墨爾本，跨城航程需預留時間。'},
  'new-zealand': {cities:['auckland','christchurch','queenstown'], travel:[1,1], reason:'先探索北島奧克蘭，再到南島基督城與皇后鎮，減少南北島往返。'}
};

export function orderCities(country, selectedIds, direction = 'forward') {
  const cities = Array.isArray(country?.cities) ? country.cities : [];
  const config = routes[country?.id];
  const byId = new Map(cities.map(c => [c.id,c]));
  const configured = (config?.cities || []).filter(id => byId.has(id));
  const ids = [...configured, ...cities.map(c => c.id).filter(id => !configured.includes(id))];
  const edges = ids.slice(1).map((id,i) => {
    if (config && configured.length === ids.length) return config.travel[i] || 0;
    const a = byId.get(ids[i]), b = byId.get(id);
    return Math.max(0, Number(b.travelDays) || 0);
  });
  const chosen = new Set(selectedIds || ids);
  const ordered = ids.filter(id => chosen.has(id));
  if (direction === 'reverse') ordered.reverse();
  return {
    cities: ordered.map((id,i) => {
      let travel = 0;
      if (i) {
        const a = ids.indexOf(ordered[i-1]), b = ids.indexOf(id);
        const pair = [ordered[i-1],id].sort().join('|');
        travel = config?.direct?.[pair] ?? Math.max(0, ...edges.slice(Math.min(a,b),Math.max(a,b)));
      }
      return {city:byId.get(id),travel};
    }),
    reason: config?.reason || ''
  };
}
