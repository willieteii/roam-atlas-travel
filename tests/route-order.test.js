import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { orderCities } from '../src/route-order.js';
import { buildItinerary } from '../src/itinerary.js';
const countries=JSON.parse(await readFile(new URL('../data/destinations.json',import.meta.url),'utf8'));
test('suggested routes retain selected cities and reverse without changing trip length', () => {
  for(const country of countries) {
    const forward=buildItinerary(country,20);
    const reverse=buildItinerary(country,20,'reverse');
    assert.equal(forward.days.length,reverse.days.length,country.name);
    assert.deepEqual(reverse.route.filter(x=>x.kind==='city').map(x=>x.name),
      forward.route.filter(x=>x.kind==='city').map(x=>x.name).reverse(),country.name);
  }
});
test('Spain uses the recommended route and preserves travel days when reversed', () => {
  const spain=countries.find(c=>c.id==='spain');
  assert.deepEqual(orderCities(spain).cities.map(x=>x.city.id),['madrid','seville','barcelona']);
  assert.deepEqual(orderCities(spain,undefined,'reverse').cities.map(x=>x.travel),[0,1,0]);
  assert.deepEqual(orderCities(spain,['madrid','barcelona']).cities.map(x=>x.travel),[0,0]);
});
