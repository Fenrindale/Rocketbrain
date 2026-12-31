'use strict';

// Introspection Level of MySQL and MariaDB (docs/desktop-05640-introspection-level.md): what is asked of the server at each level, what is kept of it, which level a schema gets,
// and how a table is read in full where only names are there. The servers exist in memory only (helpers/mysql-sources-fake.js); introspection-levels.integration.test.js has a real one.

const test = require('node:test'), assert = require('node:assert/strict');
const { autoLevel, createIntrospectionLevels, roleOf, setLevels } = require('../src/db/introspection-levels');
const { readMetadata } = require('../src/db/metadata');
const { withColumns } = require('../src/db/named-columns');
const { patchLevelRows, anchors } = require('../desktop/introspection-level-rows.cjs');
const { keptExplorer } = require('./helpers/kept-explorer');

const newMemento = () => { const kept = new Map(); return { kept, get: key => structuredClone(kept.get(key)), async update(key, value) { if (value === undefined) kept.delete(key); else kept.set(key, structuredClone(value)); } }; };

test('Auto select goes by the number of objects and by what the schema is to the connection', () => {
  for (const [role, count, level] of [['current', 1000, 3], ['current', 1001, 2], ['current', 3000, 2], ['current', 3001, 1], ['other', 0, 2], ['other', 3000, 2], ['other', 3001, 1], ['system', 100, 2], ['system', 101, 1]]) assert.equal(autoLevel(role, count), level, `${role} ${count}`);
  assert.deepEqual([roleOf('shop', true), roleOf('shop', false), roleOf('MySQL', true), roleOf('information_schema', false)], ['current', 'other', 'system', 'system']);
});

test('a level is kept for a saved source, goes away with Auto select, and is never taken out of something else', async () => {
  const memento = newMemento(), levels = createIntrospectionLevels({ memento, keyOf: id => id === 'passing' ? undefined : id });
  assert.deepEqual(levels.read('a'), { source: undefined, schemas: {} });
  assert.equal(await levels.set('a', undefined, 1), true); assert.equal(await levels.set('a', undefined, 1), false); assert.equal(await levels.set('a', 'shop', 3), true);
  assert.deepEqual(memento.get('rocketbrain.introspectionLevel.source.a'), { source: 1, schemas: { shop: 3 } });
  await levels.set('a', 'shop', undefined); await levels.set('a', undefined, undefined); assert.equal(memento.kept.size, 0);
  await levels.set('passing', 'shop', 2); assert.equal(memento.kept.size, 0); assert.deepEqual(levels.read('passing').schemas, { shop: 2 });
  await assert.rejects(levels.set('a', undefined, 4), /level 1, 2 or 3/u);
  memento.kept.set('rocketbrain.introspectionLevel.source.a', { source: '3', schemas: { shop: 9, crm: 1, '': 2 } }); assert.deepEqual(levels.read('a'), { source: undefined, schemas: { crm: 1 } });
});

test('Names only asks for no types, keys or indexes, and the other levels ask as before', async () => {
  const asked = [], answer = sql => /information_schema\.TABLES/u.test(sql) ? [['orders', 'BASE TABLE', 'InnoDB', 'utf8mb4_bin', ''], ['shown', 'VIEW', null, null, '']]
    : /COLUMN_TYPE/u.test(sql) ? [['orders', 'id', 'int', 'NO', null, 'PRI', '', 1, '', null, null]] : /information_schema\.COLUMNS/u.test(sql) ? [['orders', 'id', 1], ['orders', 'total', 2], ['shown', 'id', 1]]
      : /information_schema\.ROUTINES/u.test(sql) ? [['total', 'FUNCTION', 'int', 'YES', 'NO SQL', 'DEFINER', '']] : [];
  const read = async level => { asked.length = 0; return readMetadata(async sql => { asked.push(/information_schema\.(\w+)/u.exec(sql)?.[1]); return { rows: answer(sql) }; }, 'shop', 1, undefined, { exactScope: true, definitions: true, level }); };
  const names = await read(1);
  assert.deepEqual(asked.filter(area => /STATISTICS|KEY_COLUMN_USAGE|REFERENTIAL_CONSTRAINTS/u.test(area)), []);
  assert.deepEqual(names.tables, [{ name: 'orders', kind: 'table', engine: 'InnoDB', unread: true, columns: [{ name: 'id', ordinal: 1 }, { name: 'total', ordinal: 2 }], indexes: [], foreignKeys: [] }]);
  assert.deepEqual([names.level, names.views[0].name, names.routines[0].name, names.complete], [1, 'shown', 'total', false]);
  assert.deepEqual([names.coverage.tables, names.coverage.columns, names.coverage.indexes, names.coverage.foreignKeys, names.coverage.routines], ['loaded', 'partial', 'partial', 'partial', 'loaded']);
  const skipped = await read(2), kept = asked.length, all = await read(3); assert.equal(kept, asked.length); assert.deepEqual([skipped.level, all.level, skipped.complete, all.tables[0].columns[0].type, all.tables[0].unread], [2, undefined, true, 'int', undefined]);
});

test('a table that was read by itself takes the place of its names', () => {
  const names = name => ({ name, kind: 'table', unread: true, columns: [{ name: 'id' }], indexes: [], foreignKeys: [] }), whole = { name: 'b', kind: 'table', columns: [{ name: 'id', type: 'int' }], indexes: [{ name: 'PRIMARY' }], foreignKeys: [] };
  const before = { level: 1, coverage: { tables: 'loaded', columns: 'partial' }, tables: [names('a'), names('b')], views: [] }, after = withColumns(before, new Map([['b', whole]]));
  assert.deepEqual(after.tables, [names('a'), whole]); assert.equal(after.coverage.columns, 'partial'); assert.equal(before.tables[1].unread, true);
});

const orders = { name: 'orders', columns: [{ name: 'id', type: 'int', primaryKey: true, ordinal: 1 }, { name: 'total', type: 'decimal(9,2)', ordinal: 2 }], indexes: [{ name: 'PRIMARY', unique: true, primaryKey: true, columns: [{ name: 'id', ordinal: 1 }] }] };
async function explorer(t, more) {
  const memento = newMemento(), levelStore = createIntrospectionLevels({ memento });
  const w = keptExplorer({ servers: { a: { schemas: { shop: [orders, 'people', { name: 'v_orders', kind: 'view' }], crm: ['people'] }, shown: ['shop', 'crm'] } }, levelStore, ...more }); t.after(() => w.close());
  const levelsRead = () => w.servers.a.levels.splice(0).map(([schema, level]) => `${schema} ${level}`), menuOf = async (...way) => w.tree.getTreeItem(await w.row(...way)).contextValue.split('#')[1];
  return { w, levelStore, levelsRead, menuOf, id: w.ids.a };
}

test('a new level reads at once what it is for, and a schema keeps its own', async t => {
  const { w, levelsRead, menuOf, id } = await explorer(t); await w.sources.connect(id); await w.sources.refresh(id); await w.settle(); levelsRead();
  assert.deepEqual([await menuOf('A'), await menuOf('A', 'shop'), await menuOf('A', 'crm'), await menuOf('A', 'shop', 'tables')], ['0.0.3', '0.0.3', '0.0.2', '0.0.0']);
  const choose = async (level, ...rows) => { const again = await setLevels(w.sources, rows, level); for (const { sourceId, schema } of again) await w.sources.refresh(sourceId, { schemas: [schema], force: true }); await w.settle(); return again.map(({ schema }) => schema); };
  assert.deepEqual(await choose(1, await w.row('A')), ['shop', 'crm']); assert.deepEqual(levelsRead().sort(), ['crm 1', 'shop 1']);
  assert.deepEqual([await menuOf('A'), await menuOf('A', 'shop'), await menuOf('A', 'shop', 'tables', 'orders')], ['1.0.1', '0.1.1', '0.1.0']);
  assert.deepEqual(await choose(3, await w.row('A', 'crm')), ['crm']); assert.equal(await menuOf('A', 'crm'), '3.1.3'); levelsRead();
  assert.deepEqual(await choose(2, await w.row('A')), ['shop'], 'the schema with a level of its own is left as it is'); assert.deepEqual(await choose(2, await w.row('A')), [], 'nothing is new');
  assert.deepEqual(await choose(0, await w.row('A', 'crm')), ['crm']); assert.equal(await menuOf('A', 'crm'), '0.2.2'); assert.deepEqual(levelsRead(), ['shop 2', 'crm 2']);
  // The source shows its own level, whatever its default schema has.
  await choose(3, await w.row('A', 'shop')); assert.deepEqual([await menuOf('A'), await menuOf('A', 'shop')], ['2.0.2', '3.2.3']); await choose(0, await w.row('A', 'shop'));
  // A source and a schema of it together: one read for each schema.
  assert.deepEqual((await choose(1, await w.row('A', 'crm'), await w.row('A'))).sort(), ['crm', 'shop']);
  await assert.rejects(setLevels(w.sources, [await w.row('A', 'shop', 'tables')], 1), /Choose a data source or a schema/u); await assert.rejects(setLevels(w.sources, [], 1), /Choose a data source/u);
});

test('at level 1 a table has its columns without types, and is read in full for what works on it', async t => {
  const { w, levelStore, levelsRead, id } = await explorer(t); await levelStore.set(id, undefined, 1); await w.sources.connect(id); await w.sources.refresh(id); await w.settle(); levelsRead();
  const way = ['A', 'shop', 'tables', 'orders'];
  assert.deepEqual(await w.labels(...way), ['columns 2']); assert.deepEqual(await w.labels(...way, 'columns'), ['id', 'total']); w.servers.a.refreshed.length = 0;
  const calls = [], kept = w.live.command('rocketbrain.db.tree.goToDdl', async item => { calls.push(item); });
  await kept(await w.row(...way)); await w.settle();
  assert.deepEqual([calls[0].label, calls[0].table.columns[1].type, calls[0].table.unread], ['orders', 'decimal(9,2)', undefined]); assert.deepEqual(w.servers.a.refreshed, [['orders']]);
  assert.match((await w.labels(...way)).join('; '), /keys 1/u); assert.deepEqual(await w.labels('A', 'shop', 'tables', 'people', 'columns'), ['id'], 'the other table stays as it was');
  await kept(await w.row(...way)); assert.equal(w.servers.a.refreshed.length, 1, 'a table is read once'); assert.deepEqual(levelsRead(), []);
});

test('nothing is connected for the details of a kept table', async t => {
  const { w, levelStore, id } = await explorer(t); await levelStore.set(id, undefined, 1); await w.keep('a'); const { logins } = w.servers.a;
  assert.equal(await w.sources.fill(id, 'shop', ['orders']), false); assert.equal(w.servers.a.logins, logins);
});

test('a refresh of a schema at level 1 keeps to it, and one of a table reads that table', async t => {
  const { w, levelStore, levelsRead, id } = await explorer(t); await levelStore.set(id, 'shop', 1); await w.sources.connect(id); await w.sources.refresh(id); await w.settle(); levelsRead();
  await w.sources.refresh(id, { schemas: ['shop'], names: ['orders'] }); assert.deepEqual(w.sources.peek(id, 'shop').tables.map(({ name, unread }) => [name, unread === true]).sort(), [['orders', false], ['people', true]]);
  await w.sources.refresh(id, { schemas: ['shop'], force: true }); assert.deepEqual(levelsRead(), ['shop 1']); assert.equal(w.sources.levelOf(id, 'shop').used, 1);
});

test('the level stands before the name where View Options has it', async t => {
  const { w, menuOf, id } = await explorer(t, { options: { levelIcons: true } });
  await w.sources.connect(id); await w.sources.refresh(id); await w.settle();
  assert.deepEqual([await menuOf('A'), await menuOf('A', 'crm'), await menuOf('A', 'shop', 'tables')], ['0.0.3!', '0.0.2!', '0.0.0']); assert.equal((await w.row('A')).contextValue.includes('#'), false, 'the row itself keeps its context value');
});

test('the rows of the tree take the level off again before the menus see them', () => {
  const patched = patchLevelRows([...anchors, "a = /ProfileActive$/.test(node.contextValue ?? '')"].join('\n'));
  const body = patched.slice(patched.indexOf("\t\tconst [row, level]"), patched.indexOf('\t\t]);') + 6).replace('<string, unknown>', '').replace(' as [string, unknown]', ''), overlay = contextValue => [...new Function('element', body).call({ id: 'rocketbrain.databases' }, { contextValue })];
  assert.deepEqual(overlay('rocketbrain.tree.mysql.schema#2.0.2!'), [['view', 'rocketbrain.databases'], ['viewItem', 'rocketbrain.tree.mysql.schema'], ['rocketbrain.introspectionLevel', '2.0.2']]);
  assert.deepEqual(overlay('rocketbrain.sqliteProfile'), [['view', 'rocketbrain.databases'], ['viewItem', 'rocketbrain.sqliteProfile']]); assert.deepEqual(overlay(undefined)[1], ['viewItem', undefined]);
  assert.match(patched, /ProfileActive\$\/\.test\(\(node\.contextValue \?\? ''\)\.split\('#'\)\[0\]\)/u);
  const drawn = patched.slice(patched.indexOf('\t\tconst rowLevel ='), patched.indexOf(anchors.at(-1))), draw = (contextValue, treeViewId = 'rocketbrain.databases') => { const introspectionLevel = {}; new Function('node', 'templateData', drawn).call({ treeViewId }, { contextValue }, { introspectionLevel }); return introspectionLevel; };
  assert.deepEqual(draw('rocketbrain.connectionProfileActive#1.0.1!'), { hidden: false, className: 'rb-introspection-level rb-level-1 rb-level-own', title: 'Introspection Level 1, set here' });
  assert.deepEqual(draw('rocketbrain.tree.mysql.schema#0.0.3!'), { hidden: false, className: 'rb-introspection-level rb-level-3', title: 'Introspection Level 3' });
  for (const row of [draw('rocketbrain.tree.mysql.schema#0.0.3'), draw(undefined), draw('x#1.0.1!', 'other')]) assert.equal(row.hidden, true);
  assert.throws(() => patchLevelRows(patched), /not unique/u);
});
