import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRecord } from '../src/journal.js';

test('normalizes visited and wishlist records with optional dates', () => {
  const record = normalizeRecord({id:'one',status:'wishlist',city:' 京都 ',places:'清水寺'});
  assert.equal(record.city,'京都');
  assert.equal(record.start,'');
  assert.equal(record.status,'wishlist');
});
test('rejects invalid status, missing places and reversed dates', () => {
  assert.equal(normalizeRecord({id:'one',status:'other',city:'東京'}),null);
  assert.equal(normalizeRecord({id:'one',status:'visited'}),null);
  assert.equal(normalizeRecord({id:'one',status:'visited',city:'東京',start:'2025-05-03',end:'2025-05-01'}),null);
});
