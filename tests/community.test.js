import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkTrip, costLabel, filterTrips } from '../src/community.js';
const countries = [{id:'japan',name:'日本'}];
const trip = {id:'a',community:'Dcard',title:'大阪',url:'https://example.com/1',published:'2026-03',countryId:'japan',country:'日本',cities:['大阪'],days:5,travelStyle:'independent',summary:'摘要',route:[],verified:'page',cost:{min:30000,max:40000,basis:'estimated',includes:'機票',note:'說明'}};

test('accepts valid trips and rejects unsafe links, other years and bad costs', () => {
  assert.deepEqual(checkTrip(trip,countries),[]);
  assert.deepEqual(checkTrip({...trip,url:'javascript:alert(1)'},countries),['url']);
  assert.deepEqual(checkTrip({...trip,published:'2025-12'},countries),['published']);
  assert.deepEqual(checkTrip({...trip,country:'韓國'},countries),['countryId']);
  assert.deepEqual(checkTrip({...trip,cost:{...trip.cost,max:1}},countries),['cost']);
});
test('filters by community, length and budget, then sorts', () => {
  const other = {...trip,id:'b',community:'PTT',days:10,published:'2026-08',cost:{...trip.cost,min:90000,max:90000}};
  const ids = f => filterTrips([trip,other],f).map(t => t.id);
  assert.deepEqual(ids({}),['b','a']);
  assert.deepEqual(ids({sort:'cheap'}),['a','b']);
  assert.deepEqual(ids({community:'PTT'}),['b']);
  assert.deepEqual(ids({length:'short'}),['a']);
  assert.deepEqual(ids({budget:'50000'}),['a']);
  assert.equal(costLabel(trip.cost),'NT$30,000–40,000');
  assert.equal(costLabel(other.cost),'NT$90,000');
});
test('published community data is valid and unique', async () => {
  const read = async f => JSON.parse(await readFile(new URL('../data/' + f,import.meta.url),'utf8'));
  const trips = await read('community.json'), destinations = await read('destinations.json');
  assert.ok(trips.length > 0);
  for (const t of trips) assert.deepEqual(checkTrip(t,destinations),[],t.id);
  assert.equal(new Set(trips.map(t => t.id)).size,trips.length);
  assert.equal(new Set(trips.map(t => t.url)).size,trips.length);
});
