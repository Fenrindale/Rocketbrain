'use strict';

// The rows of the saved MySQL and MariaDB data sources in Database Explorer: they come from what was read last, with and without a connection.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { test } = require('node:test');
const { bookmarkOf } = require('../src/db/tree-keys-vscode');
const { ROW_STORAGE_KEY, createRowColors } = require('../src/db/data-source-colors');
const { rowSource } = require('../src/db/row-source');
const { upwards } = require('../src/db/tree-place');
const { keptExplorer } = require('./helpers/kept-explorer');

const column = (name, more) => ({ name, type: 'int', nullable: true, ...more });
const orders = { name: 'orders', columns: [column('id', { primaryKey: true, nullable: false }), column('note', { type: 'varchar(40)' }), column('person')],
  indexes: [{ name: 'PRIMARY', unique: true, primaryKey: true, columns: [{ name: 'id' }] }, { name: 'by_note', unique: false, columns: [{ name: 'note' }] }],
  foreignKeys: [{ name: 'orders_person', referencedTable: 'people', columns: [{ name: 'person', referencedColumn: 'id' }] }], checks: [{ name: 'note', expression: "note <> ''" }] };
const shop = [orders, 'people', { name: 'v_orders', kind: 'view' }, { name: 'total', kind: 'function' }, { name: 'tidy', kind: 'procedure' }, { name: 'before_order', kind: 'trigger', table: 'orders' }];
const two = () => ({ a: { schemas: { shop, crm: ['orders', { name: 'total', kind: 'function' }], old: ['x'] }, shown: ['shop', 'crm'] }, b: { schemas: { shop: ['parts'] } } });
async function explorer(t, options) { const window = keptExplorer({ servers: two(), ...options }); t.after(() => window.close()); return window; }
async function diskOf(t) { const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-kept-explorer-')); t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })); return root; }
/** The ids in what shapeOf() gives, from the top to the bottom. */
const idsIn = shape => shape.flatMap(([, , id, , , below]) => [id, ...idsIn(below)]);

test('after a start nothing connects, and a source that was never read opens to nothing and says nothing', async t => {
  const w = await explorer(t), a = await w.row('A'), item = w.tree.getTreeItem(a);
  assert.deepEqual([item.label, item.description, item.command, item.connectCommand, a.contextValue, item.collapsibleState], ['A', undefined, undefined, undefined, 'rocketbrain.connectionProfile', 1]);
  assert.deepEqual(await w.labels('A'), []); await w.settle();
  assert.deepEqual([w.questions('a'), w.questions('b'), w.asked], [[], [], []]);
});

test('the rows, their ids, counts and places are the same with a connection, without one, and in the next window with all servers stopped', async t => {
  const root = await diskOf(t); let w = keptExplorer({ servers: two(), root }); t.after(() => w.close());
  await w.sources.refresh(w.ids.a); const a = await w.row('A'), connected = await w.shapeOf(a);
  assert.deepEqual(await w.labels('A'), ['shop', 'crm']);
  assert.deepEqual(await w.labels('A', 'shop'), ['tables 2', 'views 1', 'routines 2']); assert.deepEqual(await w.labels('A', 'shop', 'routines'), ['tidy', 'total']);
  assert.deepEqual(await w.labels('A', 'shop', 'tables', 'orders'), ['columns 3', 'keys 1', 'foreign keys 1', 'indexes 2', 'checks 1', 'triggers 1']);
  assert.deepEqual(await w.labels('A', 'crm', 'tables', 'orders', 'columns'), ['id int']);
  assert.equal(new Set(idsIn(connected)).size, idsIn(connected).length, 'an id twice breaks the view');

  await w.sources.detach(w.ids.a); await w.settle(); w.questions('a');
  assert.deepEqual(await w.shapeOf(a), connected); assert.equal(await w.row('A'), a, 'the view draws a row again only when it is the same object');
  assert.deepEqual([a.description, a.contextValue], ['2 of 3', 'rocketbrain.connectionProfileActive']);

  w.stop('a'); w = await w.restart();
  assert.deepEqual(await w.shapeOf(await w.row('A')), connected); assert.equal((await w.row('A')).description, '2 of 3');
  await w.settle(); assert.deepEqual([w.questions('a'), w.questions('b')], [[], []]);
});

test('a table, a folder and a schema keep the ids they had up to 0.498.0', async t => {
  const w = await explorer(t); await w.sources.refresh(w.ids.a); await w.settle();
  const ways = [['A', 'shop'], ['A', 'shop', 'tables'], ['A', 'shop', 'tables', 'orders'], ['A', 'shop', 'tables', 'orders', 'columns'], ['A', 'shop', 'routines'], ['A', 'shop', 'routines', 'total']];
  const idsOf = async () => { const ids = []; for (const way of ways) ids.push((await w.row(...way)).id); return ids; }, now = await idsOf();
  w.tree.attachSources(undefined); await w.row('A', 'shop'); await w.settle();
  assert.deepEqual(await idsOf(), now);
});

test('a part of a table goes by its name: a new column before it changes no id', async t => {
  const w = await explorer(t); await w.keep('a'); const way = ['A', 'shop', 'tables', 'orders'];
  const before = await w.row(...way, 'columns', 'note'), check = await w.row(...way, 'checks', 'note');
  w.servers.a.schemas.shop[0].columns.unshift(column('added')); await w.sources.refresh(w.ids.a);
  assert.deepEqual(await w.labels(...way, 'columns'), ['added int', 'id int', 'note varchar(40)', 'person int']);
  assert.deepEqual([(await w.row(...way, 'columns', 'note')).id, (await w.row(...way, 'checks', 'note')).id], [before.id, check.id]); assert.notEqual(before.id, check.id);
});

test('a color that was given to a column when ids went by places goes over to its name once', async t => {
  const w = await explorer(t); await w.keep('a'); const columns = await w.row('A', 'shop', 'tables', 'orders', 'columns');
  await w.memento.update(ROW_STORAGE_KEY, { [`${columns.id}/column:1`]: { color: 'blue', above: [columns.id] } });
  const next = await w.restart(), colors = createRowColors(w.memento); t.after(() => next.close()); let told = 0; colors.onDidChange(() => { told++; });
  const note = await next.row('A', 'shop', 'tables', 'orders', 'columns', 'note'); await next.row('A', 'shop', 'tables', 'orders', 'columns', 'note');
  assert.deepEqual([Object.keys(colors.shown()), colors.get(note.id), told], [[`1/${note.id}`], 'blue', 1]);
});

test('a bookmark means the same row as before', async t => {
  const w = await explorer(t); await w.sources.refresh(w.ids.a); await w.settle();
  const ways = [['A'], ['A', 'shop'], ['A', 'shop', 'tables', 'orders'], ['A', 'shop', 'tables', 'orders', 'columns', 'note']];
  const marks = async () => { const found = []; for (const way of ways) { const row = await w.row(...way); found.push(bookmarkOf(row, rowSource(row))); } return found; }, now = await marks();
  assert.ok(now.every(Boolean));
  await w.sources.detach(w.ids.a); assert.deepEqual(await marks(), now);
  await w.sources.connect(w.ids.a); w.tree.attachSources(undefined); await w.row('A', 'shop'); await w.settle(); assert.deepEqual(await marks(), now);
});

test('3,000 tables open without the text of each table, and a row makes its own only when it is asked', async t => {
  const many = Array.from({ length: 3000 }, (_, at) => ({ ...orders, name: `t${String(at).padStart(4, '0')}` }));
  const w = await explorer(t, { servers: { a: { schemas: { shop: many } } } }); await w.keep('a'); const tables = await w.row('A', 'shop', 'tables');
  const { stringify } = JSON; let texts = 0, items; t.after(() => { JSON.stringify = stringify; });
  JSON.stringify = (value, ...rest) => { if (value?.columns || Array.isArray(value) && value.some(one => one?.columns)) texts++; return stringify(value, ...rest); };
  const started = performance.now(), rows = await w.tree.getChildren(tables); items = rows.map(row => w.tree.getTreeItem(row)); const took = performance.now() - started;
  assert.deepEqual([rows.length, items.at(-1).label, texts], [3000, 't2999', 0]); assert.ok(took < 1500, `${Math.round(took)} ms`);
  assert.equal(rows[7].catalogTableFingerprint, stringify(rows[7].table)); assert.equal(texts, 1); assert.ok(!Object.keys(rows[7]).includes('catalogTableFingerprint'));
});

test('a Refresh asks only its own server, for the list of its schemas once, and draws only its own rows', async t => {
  const w = await explorer(t, { maxConnected: 2 }); await w.keep('a', 'b'); await w.sources.connect(w.ids.a, { front: false }); await w.row('A', 'shop'); await w.row('B', 'shop'); await w.settle(); w.questions('a'); w.questions('b'); w.drawn.length = 0;
  let lists = 0; const { _metadataQuery } = w.services.at(-1); w.services.at(-1)._metadataQuery = (sql, ...more) => { if (/SCHEMATA/u.test(sql)) lists++; return _metadataQuery(sql, ...more); };
  await w.sources.refresh(w.ids.a); await w.row('A', 'shop'); await w.row('A', 'crm', 'tables'); await w.settle();
  assert.deepEqual([w.questions('a').filter(asked => !asked.startsWith('list')), w.questions('b'), lists], [['read shop', 'read crm'], [], 1]); assert.ok(w.drawn.length); assert.deepEqual([...new Set(w.drawn)], ['A']);
});

test('a schema whose file is broken says that nothing is known of it, and shows no empty schema', async t => {
  const root = await diskOf(t); let w = keptExplorer({ servers: two(), root }); t.after(() => w.close()); await w.keep('a'); await w.contents.dispose();
  const files = (await fs.readdir(root, { recursive: true })).filter(name => name.endsWith('.json.gz')); assert.equal(files.length, 2);
  for (const file of files) await fs.writeFile(path.join(root, file), 'broken');
  w = await w.restart(); await w.labels('A');
  assert.deepEqual(await w.labels('A'), ['shop Not introspected', 'crm Not introspected']); const row = await w.row('A', 'shop');
  assert.deepEqual([row.collapsibleState, await w.tree.getChildren(row)], [0, []]); assert.deepEqual(w.questions('a'), []);
  await w.sources.refresh(w.ids.a); assert.deepEqual(await w.labels('A', 'shop'), ['tables 2', 'views 1', 'routines 2']);
});

test('a schema that is gone from the server has no row and is not counted', async t => {
  const w = await explorer(t); await w.keep('a'); assert.equal((await w.row('A')).description, '2 of 3');
  delete w.servers.a.schemas.crm; await w.sources.refresh(w.ids.a);
  assert.deepEqual([await w.labels('A'), (await w.row('A')).description], [['shop'], '1 of 2']);
});

test('a source whose schemas were all hidden says so, and a press on that row asks which ones to show', async t => {
  const w = await explorer(t); await w.keep('a'); await w.catalog.select(['shop'], w.ids.a); await w.settle(); assert.deepEqual(await w.labels('A'), ['shop']);
  await w.catalog.select([], w.ids.a); await w.settle(); const source = await w.row('A'), [row] = await w.tree.getChildren(source);
  assert.deepEqual([await w.labels('A'), source.description, row.command.command, row.command.arguments], [['No schemas selected …'], '0 of 3', 'rocketbrain.db.explorer.selectSchema', [source]]);
  const next = await w.restart(); t.after(() => next.close()); assert.deepEqual(await next.labels('A'), ['No schemas selected …'], 'and after a restart');
  await next.catalog.select(['crm'], next.ids.a); await next.settle(); assert.deepEqual(await next.labels('A'), ['crm']);
});

test('Deactivate leaves the rows as they are, and what was open or closed is so again after a restart', async t => {
  const w = await explorer(t); await w.keep('a'); const isOpen = async (window, ...way) => window.tree.getTreeItem(await window.row(...way)).collapsibleState === 2;
  for (const way of [['A'], ['A', 'shop'], ['A', 'shop', 'tables'], ['A', 'shop', 'tables', 'orders'], ['A', 'crm']]) w.view.expand(await w.row(...way));
  w.view.collapse(await w.row('A', 'crm')); w.view.select(await w.row('A', 'shop', 'tables', 'orders', 'columns'));
  await w.sources.connect(w.ids.a); await w.sources.detach(w.ids.a); await w.settle();
  assert.deepEqual([await isOpen(w, 'A', 'shop', 'tables'), await isOpen(w, 'A', 'crm')], [true, false]);
  w.stop('a'); const next = await w.restart(); t.after(() => next.close());
  assert.deepEqual([await isOpen(next, 'A'), await isOpen(next, 'A', 'shop'), await isOpen(next, 'A', 'shop', 'tables'), await isOpen(next, 'A', 'shop', 'tables', 'orders'), await isOpen(next, 'A', 'shop', 'tables', 'people'), await isOpen(next, 'A', 'crm')], [true, true, true, true, false, false]);
  await next.settle(); assert.deepEqual(next.view.revealed.map(row => [...upwards(row)].map(({ label }) => label)), [['columns', 'orders', 'tables', 'shop', 'A']]); assert.deepEqual(next.questions('a'), []);
});

test('the row that was chosen last is not chosen again where the user chose another one, or closed a row above it', async t => {
  const w = await explorer(t); await w.keep('a'); for (const way of [['A'], ['A', 'shop'], ['A', 'shop', 'tables']]) w.view.expand(await w.row(...way));
  w.view.select(await w.row('A', 'shop', 'tables', 'orders')); w.view.collapse(await w.row('A', 'shop'));
  const next = await w.restart(); t.after(() => next.close()); await next.settle(); assert.deepEqual(next.view.revealed, []);
});

test('of more open rows than are kept those above the last ones stay', async t => {
  const names = Array.from({ length: 1005 }, (_, at) => `t${at}`); let w = keptExplorer({ servers: { a: { schemas: { shop: names } } } }); t.after(() => w.close()); await w.keep('a');
  const above = [['A'], ['A', 'shop'], ['A', 'shop', 'tables']]; for (const way of above) w.view.expand(await w.row(...way)); for (const row of await w.tree.getChildren(await w.row('A', 'shop', 'tables'))) w.view.expand(row);
  w = await w.restart(); for (const way of [...above, ['A', 'shop', 'tables', 't1004']]) assert.equal(w.tree.getTreeItem(await w.row(...way)).collapsibleState, 2, way.join()); assert.equal(w.tree.getTreeItem(await w.row('A', 'shop', 'tables', 't0')).collapsibleState, 1);
});

test('the number of schemas a connection told stays after Deactivate, also where nobody pressed Refresh', async t => {
  const w = await explorer(t); await w.sources.connect(w.ids.a); await w.row('A'); await w.settle(); assert.equal((await w.row('A')).description, '2 of 3');
  await w.sources.disconnect(w.ids.a, { confirm: async () => true }); await w.settle(); assert.equal((await w.row('A')).description, '2 of 3');
  // The next connection is asked again.
  w.servers.a.schemas.fresh = ['y']; await w.sources.connect(w.ids.a); await w.row('A'); await w.settle(); assert.equal((await w.row('A')).description, '2 of 4');
});

test('a schema called schema has rows of its own', async t => {
  const names = ['schema', 'uninspected-schema', 'more-namespaces'], w = await explorer(t, { servers: { a: { schemas: Object.fromEntries(['shop', ...names].map(name => [name, ['shop', 'orders', ...names]])), shown: ['shop', ...names] } } }); await w.keep('a');
  const ids = idsIn(await w.shapeOf(await w.row('A'))); assert.equal(new Set(ids).size, ids.length); assert.equal(JSON.parse((await w.row('A', 'shop', 'tables', 'orders')).id).length, 3, 'the others keep their ids');
});

test('Use Natural Order orders routines and the list without folders as it orders tables', async t => {
  const numbered = ['t10', 't2', 't1', ...['p10', 'p2'].map(name => ({ name, kind: 'procedure' }))], w = await explorer(t, { servers: { a: { schemas: { shop: numbered } } } }); await w.keep('a');
  const seen = async () => { w.options.groupSchemaObjects = true; const grouped = [await w.labels('A', 'shop', 'tables'), await w.labels('A', 'shop', 'routines')]; w.options.groupSchemaObjects = false; return [...grouped, await w.labels('A', 'shop')].map(String); };
  w.options.naturalOrder = true; assert.deepEqual(await seen(), ['t1,t2,t10', 'p2,p10', 'p2,p10,t1,t2,t10']); w.options.naturalOrder = false; assert.deepEqual(await seen(), ['t1,t10,t2', 'p10,p2', 'p10,p2,t1,t10,t2']);
});

test('drawing many routines looks up their schema once', async t => {
  const w = await explorer(t, { servers: { a: { schemas: { shop: Array.from({ length: 500 }, (_, at) => ({ name: `p${at}`, kind: 'procedure' })) } } } }); await w.keep('a'); const folder = await w.row('A', 'shop', 'routines');
  const peek = t.mock.method(w.sources, 'peek'), reason = t.mock.method(w.sources, 'staleReason'); assert.equal((await w.tree.getChildren(folder)).length, 500); assert.ok(peek.mock.callCount() + reason.mock.callCount() < 20, String(peek.mock.callCount()));
});

test('SQL files stand below a source that is not connected and was never read', async t => {
  const files = ['file:///home/one.sql'], w = await explorer(t, { queryFiles: () => files });
  assert.deepEqual(await w.labels('A'), ['Query Files 1']); assert.deepEqual(await w.labels('A', 'Query Files'), ['one.sql']);
  await w.keep('a'); assert.deepEqual(await w.labels('A'), ['shop', 'crm', 'Query Files 1']); assert.deepEqual(w.questions('b'), []);
});

test('a source whose settings lead to another server shows the rows of that one, or none', async t => {
  const w = await explorer(t); await w.keep('a'); const before = await w.row('A', 'shop', 'tables', 'orders'), row = w.rows[0];
  w.rows[0] = { ...row, revision: 'a-2', profile: { ...row.profile, port: 3307 } }; w.changes.fire(); await w.labels('A'); await w.settle();
  assert.deepEqual([(await w.row('A')).description, await w.labels('A')], [undefined, []]); assert.deepEqual(await w.tree.getChildren(before), [], 'a row of the server before shows nothing more');
});

test('while a connection leads to the old address its rows say so', async t => {
  const w = await explorer(t); await w.sources.refresh(w.ids.a); await w.settle(); const row = w.rows[0];
  w.rows[0] = { ...row, revision: 'a-2', profile: { ...row.profile, port: 3307 } }; w.changes.fire(); await w.settle();
  assert.deepEqual(await w.labels('A'), ['shop last known', 'crm last known']); assert.match((await w.row('A', 'shop')).tooltip, /settings of this data source were changed/u);
});

test('View Options change the kept rows as they changed those of a connection', async t => {
  const w = await explorer(t); await w.keep('a');
  w.options.databasesAndSchemas = true; assert.deepEqual([await w.labels('A'), await w.labels('A', 'schemas')], [['schemas 2'], ['shop', 'crm']]); w.options.databasesAndSchemas = false;
  w.options.separateRoutines = true; assert.deepEqual(await w.labels('A', 'shop'), ['tables 2', 'views 1', 'procedures 1', 'functions 1']); w.options.separateRoutines = false;
  w.options.groupSchemaObjects = false; assert.deepEqual(await w.labels('A', 'shop'), ['orders', 'people', 'tidy', 'total', 'v_orders']); w.options.groupSchemaObjects = true;
  w.options.elementsUnderSchema = true; assert.deepEqual(await w.labels('A', 'shop', 'tables', 'orders'), ['columns 3']); assert.ok((await w.labels('A', 'shop')).some(label => label.startsWith('foreign keys')));
  assert.deepEqual(w.questions('b'), []);
});

test('tables and views that begin alike share one folder where nothing else tells them apart', async t => {
  const w = await explorer(t, { servers: { a: { schemas: { shop: ['app_one', 'app_two', { name: 'app_three', kind: 'view' }, { name: 'app_four', kind: 'view' }] } } } }); await w.keep('a'); w.options.objectsByPrefix = true;
  assert.deepEqual([await w.labels('A', 'shop', 'tables'), await w.labels('A', 'shop', 'views')], [['app_ 2'], ['app_ 2']]);
  w.options.groupSchemaObjects = false; assert.deepEqual([await w.labels('A', 'shop'), await w.labels('A', 'shop', 'app_')], [['app_ 4'], ['app_four', 'app_one', 'app_three', 'app_two']]);
});

test('the events of another schema are asked from its own server once it is connected, and stay when it is not any more', async t => {
  const servers = two(); servers.a.schemas.crm.push({ name: 'nightly', kind: 'event' }); const w = await explorer(t, { servers }); await w.keep('a');
  assert.deepEqual(await w.labels('A', 'crm'), ['tables 1', 'routines 1']); assert.deepEqual(w.questions('a').filter(asked => asked.startsWith('list')), []);
  await w.sources.connect(w.ids.a); await w.labels('A', 'crm'); await w.settle(); assert.deepEqual(await w.labels('A', 'crm'), ['tables 1', 'routines 1', 'events 1']); assert.deepEqual(await w.labels('A', 'crm', 'events'), ['nightly']);
  await w.labels('A', 'crm'); assert.deepEqual(w.questions('a').filter(asked => /event/u.test(asked)), ['list crm event']);
  await w.sources.detach(w.ids.a); assert.deepEqual(await w.labels('A', 'crm'), ['tables 1', 'routines 1', 'events 1']); assert.deepEqual(w.questions('b'), []);
});

test('Schemas… works on a source without a connection, and its count follows the choice', async t => {
  const w = await explorer(t); await w.keep('a'); await w.memento.update(`rocketbrain.schemaCatalog.source.${w.ids.a}`, { schemas: ['shop', 'crm', 'old'], excluded: [], database: 'shop' });
  assert.deepEqual([(await w.row('A')).description, await w.labels('A')], ['3 of 3', ['shop', 'crm', 'old Not introspected']]);
});

test('an untrusted folder shows no rows of a source and reads no file', async t => {
  const root = await diskOf(t); let w = keptExplorer({ servers: two(), root }); t.after(() => w.close()); await w.keep('a'); w = await w.restart(); w.vscode.workspace.isTrusted = false;
  assert.deepEqual([(await w.row('A')).description, await w.labels('A')], [undefined, []]); await w.settle(); assert.deepEqual(w.events, []); w.drawn.length = 0;
  w.trust(); assert.deepEqual([w.drawn[0], await w.labels('A')], ['*', ['shop', 'crm']]);
});
