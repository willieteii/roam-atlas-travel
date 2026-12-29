import { readFile, readdir, writeFile } from 'node:fs/promises';
import { checkTrip } from '../src/community.js';
const read = async file => JSON.parse(await readFile(new URL('../data/' + file,import.meta.url),'utf8'));
const countries = await read('destinations.json');
const trips = [], ids = new Set(), urls = new Set();
for (const file of (await readdir(new URL('../data/community/',import.meta.url))).filter(f => f.endsWith('.json')).sort()) {
  for (const trip of await read('community/' + file)) {
    const errors = checkTrip(trip,countries);
    if (ids.has(trip.id)) errors.push('id 重複');
    if (urls.has(trip.url)) errors.push('url 重複');
    if (errors.length) throw new Error(`${file} ${trip.id}：${errors.join('、')}`);
    ids.add(trip.id); urls.add(trip.url); trips.push(trip);
  }
}
await writeFile(new URL('../data/community.json',import.meta.url),JSON.stringify(trips,null,1) + '\n');
console.log(`已整理 ${trips.length} 個社群行程`);
