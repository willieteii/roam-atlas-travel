import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildItinerary, getTripOptions } from '../src/itinerary.js';
const countries = JSON.parse(await readFile(new URL('../data/destinations.json',import.meta.url),'utf8'));
test('all trip options produce the requested number of days', () => {
  for (const country of countries) {
    for (const option of getTripOptions(country)) {
      assert.equal(buildItinerary(country,option.days).days.length,option.days,country.name);
    }
  }
});
test('long-distance trips reserve a travel day', () => {
  const country = countries.find(c=>c.id==='usa');
  const plan = buildItinerary(country,getTripOptions(country)[1].days);
  assert.ok(plan.days.some(d=>d.title.startsWith('移動至')));
});
test('Austria prioritizes Hallstatt on a six-day trip', () => {
  const country = countries.find(c=>c.id==='austria');
  const plan = buildItinerary(country,6);
  assert.ok(plan.days.some(d=>d.title==='哈修塔特'));
  assert.ok(plan.excluded.some(d=>d.name==='貝西特斯加登與國王湖'));
});
