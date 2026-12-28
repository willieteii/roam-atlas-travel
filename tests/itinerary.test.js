import test from 'node:test';
import assert from 'node:assert/strict';
import { buildItinerary, getTripOptions } from '../src/itinerary.js';

const country = { cities: [
  { id:'vienna', name: '維也納', days: 3, highlights: ['博物館', '宮殿', '咖啡館'], nearby: [{ name: '哈修塔特', days: 1 }] },
  { id:'salzburg', name: '薩爾茲堡', days: 2, highlights: ['城堡', '老城'], nearby: [{ name: '國王湖', days: 1 }] }
] };
test('short trips prioritize the first city and explain omissions', () => {
  const trip = buildItinerary(country, 2);
  assert.equal(trip.days.length, 2);
  assert.equal(trip.days[0].title, '維也納');
  assert.ok(trip.excluded.some(x => x.name === '薩爾茲堡'));
});
test('extended trips include nearby places and preserve day count', () => {
  const trip = buildItinerary(country, 8);
  assert.equal(trip.days.length, 8);
  assert.equal(trip.excluded.length, 0);
  assert.ok(trip.days.some(x => x.title === '國王湖'));
  assert.equal(trip.days[7].day, 8);
});
test('options reflect core and nearby stays', () => {
  assert.deepEqual(getTripOptions(country).map(x => x.days), [3, 5, 7]);
});
test('empty input is safe', () => {
  assert.deepEqual(buildItinerary(null, 3).days, []);
  assert.deepEqual(getTripOptions(null), []);
});
