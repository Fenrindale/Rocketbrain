'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createShownSchemas } = require('../src/db/shown-schemas');
const { tableLayoutConnectionKey } = require('../src/db/result-layouts');
const { newMemento } = require('./helpers/catalog-window');
const { fakeSources, idOf } = require('./helpers/mysql-sources-fake');

const OLD = 'rocketbrain.schemaCatalog.', NEW = `${OLD}source.`;
/** The store over the real sources, on servers in memory. */
function start(memento = newMemento(), given = {}) {
  let store; const fake = fakeSources({ servers: { a: { schemas: { shop: ['orders'], stock: ['boxes'], audit: [] } }, b: {} }, ...given, shownStore: { get: id => store.get(id), set: (id, names) => store.set(id, names) } });
  store = createShownSchemas({ memento, recordOf: id => fake.sources.record(id) });
  return { ...fake, store, memento };
}

test('a source shows its default schema until something is chosen, and each source has its own choice', async () => {
  const { store, sources, ids, memento } = start();
  assert.deepEqual([store.read(ids.a), store.get(ids.a), memento.writes], [{ schemas: ['shop'], excluded: [] }, undefined, []]);
  await sources.setShown(ids.a, ['shop', 'stock']);
  assert.deepEqual([sources.shown(ids.a), sources.shown(ids.b)], [['shop', 'stock'], ['shop']]);
  assert.deepEqual([...memento.kept], [[NEW + ids.a, { schemas: ['shop', 'stock'], excluded: [], database: 'shop' }]]);
  // An id is the same in small and in capital letters.
  assert.deepEqual(store.read(ids.a.toUpperCase()).schemas, ['shop', 'stock']);
  // Showing nothing is a choice as well.
  await store.write(ids.a, { schemas: [], excluded: [] }); assert.deepEqual([store.read(ids.a).schemas, store.get(ids.a)], [[], []]);
});

test('an id nobody knows is an error and gets the choice of no other source', async () => {
  const { store, ids } = start(); await store.write(ids.a, { schemas: ['stock'], excluded: [] });
  for (const id of [idOf('c'), undefined, '']) { assert.throws(() => store.read(id), /was removed/u); assert.throws(() => store.get(id), /was removed/u); await assert.rejects(store.write(id, { schemas: ['shop'], excluded: [] }), /was removed/u); }
  assert.deepEqual(store.read(ids.a).schemas, ['stock']);
});

test('the choice an earlier version kept under the connection is taken over once', async () => {
  const fake = start(), { profile } = fake.rows[0], old = OLD + tableLayoutConnectionKey(undefined, profile), hidden = { schema: 'stock', kind: 'table', name: 'boxes' };
  fake.memento.kept.set(old, { schemas: ['shop', 'stock'], excluded: [hidden] });
  assert.deepEqual(fake.store.read(fake.ids.a), { schemas: ['shop', 'stock'], excluded: [hidden] });
  assert.deepEqual(fake.memento.kept.get(NEW + fake.ids.a), { schemas: ['shop', 'stock'], excluded: [hidden], database: 'shop' });
  assert.deepEqual(fake.store.read(fake.ids.b).schemas, ['shop'], 'it belongs to this source only');
  // From now on the old key says nothing, whatever stands there.
  fake.memento.kept.set(old, { schemas: ['audit'], excluded: [] }); await fake.store.set(fake.ids.a, ['stock']);
  assert.deepEqual([fake.store.read(fake.ids.a), fake.memento.writes.filter(key => key === NEW + fake.ids.a).length], [{ schemas: ['stock'], excluded: [hidden] }, 2]);
  // Another address of the source makes nobody forget the choice.
  Object.assign(profile, { host: 'b.test' }); fake.rows[0].revision = 'a-2'; assert.deepEqual(fake.store.read(fake.ids.a).schemas, ['stock']);
});

test('another default schema is shown too where the one before was', async () => {
  const { store, rows, ids } = start(), changeTo = database => { rows[0].profile.database = database; rows[0].revision = `a-${database}`; };
  await store.write(ids.a, { schemas: ['shop', 'stock'], excluded: [] });
  changeTo('audit'); assert.deepEqual(store.read(ids.a).schemas, ['audit', 'shop', 'stock']);
  changeTo('stock'); assert.deepEqual(store.read(ids.a).schemas, ['stock', 'shop']);
  changeTo('shop'); assert.deepEqual(store.read(ids.a).schemas, ['shop', 'stock']);
  // Who does not show the default schema does not get the next one either.
  await store.write(ids.a, { schemas: ['stock'], excluded: [] }); changeTo('audit'); assert.deepEqual(store.read(ids.a).schemas, ['stock']);
});

test('a connection without a saved source finds its choice again under its address, not under its number', async () => {
  const { store, sources, rows, configOf, memento } = start(), config = () => { const { rocketbrainProfile, ...plain } = configOf(rows[0], 'right'); return JSON.parse(JSON.stringify(plain)); };
  const first = await sources.attach(config()); assert.match(first.id, /^unsaved:/u); await store.write(first.id, { schemas: ['shop', 'audit'], excluded: [] });
  assert.deepEqual([...memento.kept.keys()], [OLD + first.tableLayoutConnection]);
  await sources.detach(first.id); const second = await sources.attach(config());
  assert.notEqual(second.id, first.id); assert.deepEqual(store.read(second.id).schemas, ['shop', 'audit']);
});
