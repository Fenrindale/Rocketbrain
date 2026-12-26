'use strict';

// Commands that work on the source in front, or on one they are told, when they come from a row of Database Explorer. Two sources have schemas and tables of the same names here.

const test = require('node:test');
const assert = require('node:assert/strict');
// The copy of a table itself has tests of its own (table-transfer.test.js). Here it tells only which source was in front when it was asked.
const transfer = {}; require('../src/db/table-transfer').createTableTransfer = () => transfer;
const { registerSchemaComparison } = require('../src/db/schema-diff-vscode');
const { registerSchemaDiagrams } = require('../src/db/schema-erd-vscode');
const { registerSqlGenerator } = require('../src/db/sql-generator-vscode');
const { registerSqlRunConfigurations } = require('../src/db/sql-run-configurations-vscode');
const { registerTableTransfer } = require('../src/db/table-transfer-vscode');
const { registerEntityScaffolding } = require('../src/jpa/entity-scaffold-vscode');
const { rowAction } = require('../src/db/row-action');
const { rowWindow } = require('./helpers/row-window');

const start = (t, given) => { const window = rowWindow(given); t.after(() => window.close()); return window; };
const quiet = () => ({ dispose() {} });

test('the diagram of a row is that of its source, which comes to the front', async t => {
  const panels = [], database = { onDidChangeDatabase: quiet, liveCatalogIdentity: () => window.sources.front() && window.sources.identity(window.sources.front().id) }; let tools;
  const window = start(t, { database, register(vscode, own) {
    vscode.ViewColumn = { One: 1, Beside: 2 }; vscode.window.createWebviewPanel = (type, title) => { const panel = { type, title, webview: { onDidReceiveMessage: quiet, postMessage() {} }, onDidDispose: quiet, reveal() {}, dispose() {} }; panels.push(panel); return panel; };
    tools = registerSchemaDiagrams({ workspaceState: own.memento }, vscode, { database: own.database });
  } }), { ids, sources } = window; t.after(() => tools.dispose());
  await window.keep('a', 'b'); await sources.connect(ids.b);
  const columnsOf = opened => opened.diagram.nodes.map(node => node.columns[0].name);
  assert.deepEqual([columnsOf(await window.run('rocketbrain.schema.diagram', await window.row('A', 'shop', 'tables', 'orders'))), sources.front().id], [['a_shop'], ids.a]);
  assert.deepEqual([columnsOf(await window.run('rocketbrain.schema.diagramPopup', await window.row('B', 'shop', 'tables', 'orders', 'columns', 'note'))), sources.front().id], [['b_shop'], ids.b]);
  assert.deepEqual([...new Set(columnsOf(await window.run('rocketbrain.schema.diagram', await window.row('A'))))], ['a_shop']); assert.deepEqual(window.errors, []);
  // The table of the same name in another schema is not taken for it.
  assert.equal(await window.run('rocketbrain.schema.diagram', await window.row('A', 'crm', 'tables', 'orders')), undefined); assert.match(window.errors.pop(), /default schema of the data source only/u);
  window.servers.b.schemas.shop.splice(0, 1); await sources.refresh(ids.a); const row = await window.row('B', 'shop', 'tables', 'orders'); await sources.refresh(ids.b);
  assert.equal(await window.run('rocketbrain.schema.diagram', row), undefined); assert.match(window.errors.pop(), /B: the table "orders" in "shop" is not there any more/u); assert.equal(panels.length, 3);
});

test('a diagram without a row is that of the source in front, and one that is not connected opens nothing', async t => {
  let tools; const window = start(t, { saved: () => false, database: { onDidChangeDatabase: quiet }, register(vscode, own) { tools = registerSchemaDiagrams({ workspaceState: own.memento }, vscode, { database: own.database }); } }); t.after(() => tools.dispose());
  assert.equal(await window.run('rocketbrain.schema.diagram'), undefined); assert.match(window.errors.pop(), /./u);
  // The user gave no password: nothing opens and nothing more is said.
  assert.equal(await window.run('rocketbrain.schema.diagram', await window.row('A')), undefined); assert.deepEqual([window.asked, window.errors], [['a'], []]);
});

test('an entity is made from the table of the row and not from the one of the same name in front', async t => {
  const seen = [], database = { savedQueryTarget: () => ({ key: window.sources.front()?.id, live: true }), async databaseCatalog() { seen.push([window.letterOf(window.sources.front().id), window.sources.front().metadata.database]); throw Error('stopped here'); } };
  const window = start(t, { database, register(vscode, own) { registerEntityScaffolding({ subscriptions: [], storageUri: { fsPath: 'nowhere' } }, vscode, { java: {}, database: own.database }); } });
  await window.keep('a', 'b'); await window.sources.connect(window.ids.b);
  await window.run('rocketbrain.jpa.generateEntity', await window.row('A', 'shop', 'tables', 'orders')); assert.deepEqual([seen, window.errors.splice(0)], [[['a', 'shop']], ['stopped here']]);
  await window.run('rocketbrain.jpa.generateEntity', await window.row('B', 'crm', 'tables', 'orders')); assert.equal(seen.length, 1); assert.match(window.errors[0], /default schema of the data source only/u);
  await window.run('rocketbrain.jpa.generateEntity', 'orders'); assert.deepEqual(seen[1], ['a', 'shop'], 'a name is one of the source in front');
});

test('a script runs on the source it was given, and the one in front stays there', async t => {
  let runs; const window = start(t, { maxConnected: 2, register(vscode, own) {
    const places = { runnable: () => own.rows.map(({ id, profile }) => ({ id, name: profile.name, schema: profile.database })), ofId: id => ({ names: { dialect: 'mariadb' }, async lend() { ran.push(own.letterOf(own.sources.record(id).id), Boolean(own.sources.record(id).db)); return 0; } }) };
    runs = registerSqlRunConfigurations({ workspaceState: own.memento }, vscode, { database: own.database, dbConnections: { list: () => own.rows }, places, runTask: async () => {} });
  } }), ran = [], { ids, sources } = window; t.after(() => runs.dispose()); await window.keep('a', 'b'); await sources.connect(ids.b); window.opened.length = 0;
  const run = () => runs.scriptRuns.run({ targets: [{ id: ids.a }], scriptText: 'SELECT 1' });
  assert.equal(await run(), 0); assert.deepEqual([ran, sources.front().id, window.opened], [['a', true], ids.b, []]);
  await sources.detach(ids.a); window.stop('a'); await assert.rejects(run(), /refused the connection/u); assert.equal(ran.length, 2);
});

/** Which source is in front, as the modules ask for it. */
const frontOf = window => window.sources.front() && window.letterOf(window.sources.front().id), identityOf = window => window.sources.front() ? window.sources.identity(window.sources.front().id) : null;

test('Compare Schema Structure With compares the schema of its row and not the one in front', async t => {
  const seen = [], window = start(t, { register(vscode, own) {
    registerSchemaComparison({ subscriptions: [] }, vscode, { capture: async () => { seen.push([frontOf(window), window.sources.front().metadata.database]); throw Error('stopped here'); }, chooseOrigin: async () => undefined, ofRow: (id, action) => rowAction(own.database, id, action) });
  } }), compare = row => window.run('rocketbrain.schema.compareOriginProfile', row);
  await window.keep('a', 'b'); await window.sources.connect(window.ids.a);
  await compare(await window.row('B', 'shop')); assert.deepEqual([seen.splice(0), window.errors.splice(0)], [[['b', 'shop']], ['Rocketbrain Schema: stopped here']]);
  await compare(await window.row('A', 'crm')); assert.equal(seen.length, 0); assert.match(window.errors.pop(), /default schema of the data source only. That is "shop" of A/u);
  await compare(); assert.deepEqual(seen, [['b', 'shop']], 'without a row it is the one in front');
});

test('SQL Generator writes the table of its row and not the one of the same name in front', async t => {
  const database = { liveCatalogIdentity: () => identityOf(window), schema: () => window.sources.front().metadata.tables }, window = start(t, { database, register(vscode, own) { registerSqlGenerator({}, vscode, { database: own.database, objectSources: { async open(object) { asked.push([frontOf(window), object.schema, object.name]); throw Error('stopped here'); } } }); } }), asked = [];
  window.vscode.window.showQuickPick = async items => items[0]; const generate = row => window.run('rocketbrain.db.sqlGenerator', row);
  await window.keep('a', 'b'); await window.sources.connect(window.ids.b);
  await generate(await window.row('A', 'shop', 'tables', 'orders')); assert.deepEqual([asked.splice(0), window.errors.splice(0)], [[['a', 'shop', 'orders']], ['SQL Generator: stopped here']]);
  await generate(await window.row('A', 'crm', 'tables', 'orders')); assert.equal(asked.length, 0); assert.match(window.errors.pop(), /default schema of the data source only/u);
});

test('rows are copied from and into the table of the row, and a pending copy keeps its connection', async t => {
  const asked = [], capture = { id: 'c', engine: 'mariadb', database: 'shop', table: 'orders', rowCount: 1, columns: [] };
  Object.assign(transfer, { canRecover: false, pending: () => undefined, listSources: () => [capture], dispose: async () => {},
    async capture({ table }) { asked.push(['from', frontOf(window), table]); throw Error('stopped here'); }, async inspectDestination({ table }) { asked.push(['into', frontOf(window), table]); throw Error('stopped here'); } });
  const servers = Object.fromEntries(['a', 'b'].map(letter => [letter, { shown: ['shop', 'crm'], schemas: { shop: ['orders'], crm: ['orders'] } }])); servers.b.profile = { writeProtection: { connectionReadOnly: true } };
  const window = start(t, { servers, database: { liveCatalogIdentity: () => identityOf(window) }, register(vscode, own) {
    vscode.window.withProgress = (_, work) => work({ report() {} }, { onCancellationRequested: quiet }); vscode.ProgressLocation ??= {}; registerTableTransfer({ secrets: {} }, vscode, { database: own.database });
  } }), { ids, sources, vscode } = window, said = () => window.errors.splice(0).map(text => text.replace('Rocketbrain Table Copy: ', '')); let meanwhile = () => {};
  vscode.window.showQuickPick = async items => { await meanwhile(); return items[0]; }; await window.keep('a', 'b'); await sources.connect(ids.b); const own = await window.row('A', 'shop', 'tables', 'orders');
  await window.run('rocketbrain.data.captureTransferSource', own); assert.deepEqual([asked.splice(0), said()], [[['from', 'a', 'orders']], ['stopped here']]);
  await sources.connect(ids.b); await window.run('rocketbrain.data.transfer', own); assert.deepEqual([asked.splice(0), said()], [[['into', 'a', 'orders']], ['stopped here']]);
  // A source that may not be written, and a table outside the default schema.
  await window.run('rocketbrain.data.transfer', await window.row('B', 'shop', 'tables', 'orders')); await window.run('rocketbrain.data.captureTransferSource', await window.row('A', 'crm', 'tables', 'orders'));
  const [locked, other] = said(); assert.match(locked, /read only/u); assert.match(other, /default schema of the data source only/u); assert.deepEqual([asked, frontOf(window)], [[], 'a']);
  // Another source comes to the front while a question is open.
  meanwhile = () => sources.connect(ids.b); for (const id of ['captureTransferSource', 'transfer']) { await sources.connect(ids.a); await window.run(`rocketbrain.data.${id}`, own); assert.match(said()[0], /connection of Database Explorer changed/u, id); } assert.deepEqual(asked, []);
  meanwhile = () => {}; await sources.connect(ids.b); transfer.pending = () => ({ transactionId: 't', rows: 1, database: 'shop', table: 'orders' }); vscode.window.showQuickPick = async () => 'Leave Pending';
  await window.run('rocketbrain.data.transfer', own); assert.deepEqual([frontOf(window), said()], ['b', []]);
});
