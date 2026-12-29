import test from 'node:test';
import assert from 'node:assert/strict';
import { createJournal, normalizeRecord, mergeFavorites, sortRecords, isBareWish } from '../src/journal.js';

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
test('keeps valid planning fields and blanks invalid ones without losing the record', () => {
  const wish = {id:'one',status:'wishlist',country:'日本'};
  const valid = normalizeRecord({...wish,travelStyle:'group',budget:40000,priority:'high',plannedMonth:'2027-04'});
  assert.deepEqual([valid.travelStyle,valid.budget,valid.priority,valid.plannedMonth],['group','40000','high','2027-04']);
  const invalid = normalizeRecord({...wish,travelStyle:'toString',budget:'-5',priority:'urgent',plannedMonth:'2027-13'});
  assert.deepEqual([invalid.travelStyle,invalid.budget,invalid.priority,invalid.plannedMonth],['','','','']);
  assert.equal(normalizeRecord(wish).budget,'');
});
test('merges old favorites without duplicating or changing existing wishes', () => {
  const countries = [{id:'japan',name:'日本'},{id:'korea',name:'韓國'},{id:'france',name:'法國'}];
  const existing = [
    normalizeRecord({id:'a',status:'wishlist',country:'日本',city:'京都'}),
    normalizeRecord({id:'b',status:'visited',country:'韓國'})
  ];
  const merged = mergeFavorites(existing,['japan','korea','france','france','unknown'],countries);
  assert.deepEqual(merged.slice(0,2),existing);
  assert.deepEqual(merged.slice(2).map(r => [r.country,r.status]),[['韓國','wishlist'],['法國','wishlist']]);
  assert.equal(mergeFavorites(merged,['korea'],countries).length,4);
  assert.deepEqual(mergeFavorites(existing,null,countries),existing);
});
test('sorts wishes by priority then time and only treats empty wishes as bare', () => {
  const make = (id,extra) => normalizeRecord({id,status:'wishlist',country:'日本',...extra});
  const list = [make('none'),make('low',{priority:'low'}),make('late',{priority:'high',plannedMonth:'2027-10'}),make('soon',{priority:'high',start:'2027-04-02'})];
  assert.deepEqual(sortRecords(list,'wishlist').map(r => r.id),['soon','late','low','none']);
  assert.equal(isBareWish(list[0]),true);
  assert.equal(isBareWish(list[1]),false);
});
test('removes characters the database cannot store', () => {
  const record = normalizeRecord({id:'one',status:'visited',city:'東\0京',notes:'好'.repeat(1999) + '😀'});
  assert.equal(record.city,'東京');
  assert.equal(record.notes,'好'.repeat(1999));
  assert.equal(normalizeRecord({id:'two',status:'visited',city:'京都 😀'}).city,'京都 😀');
});
test('reports each successful save and mutates the latest stored records', () => {
  const store = new Map([['roam-travel-journal-v1','[]']]), saves = [];
  let fail = false;
  globalThis.localStorage = {getItem:k => store.get(k) ?? null,setItem:(k,v) => { if (fail) throw Error('quota'); store.set(k,v); },removeItem:k => store.delete(k)};
  try {
    const journal = createJournal({escape:String,icon:() => '',art:() => '',getCountries:() => [{id:'japan',name:'日本',cities:[]}],refresh(){},onPersist:o => saves.push(o),cloudPanel:() => '<i id="cloud"></i>'});
    assert.match(journal.view(),/<i id="cloud">/);
    store.set('roam-travel-journal-v1',JSON.stringify([normalizeRecord({id:'cloud',status:'visited',city:'東京'})]));
    assert.equal(journal.toggleWish('韓國'),true);
    assert.deepEqual(JSON.parse(store.get('roam-travel-journal-v1')).map(r => r.country || r.id),['cloud','韓國']);
    store.set('old-favorites','["japan"]'); journal.migrateFavorites('old-favorites');
    assert.deepEqual(saves,[{},{imported:true}]);
    fail = true; assert.equal(journal.toggleWish('法國'),false); assert.equal(saves.length,2);
    store.set('roam-travel-journal-v1','[]'); journal.reload();
    assert.equal(journal.isWished('韓國'),false); assert.equal(journal.isEditing(),false);
  } finally { delete globalThis.localStorage; }
});
