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
const { createTreeObjects } = require('../src/db/tree-objects-vscode');
const { createDatabaseExplorerActions } = require('../src/db/database-explorer-actions-vscode');
const { rowWindow } = require('./helpers/row-window');

const start = (t, given) => { const window = rowWindow(given); t.after(() => window.close()); return window; };
const quiet = () => ({ dispose() {} });

test('diagrams of kept tables and schemas neither connect nor change the front source', async t => {
  const panels = [], database = { onDidChangeDatabase: quiet, liveCatalogIdentity: () => window.sources.front() && window.sources.identity(window.sources.front().id) }; let tools;
  const window = start(t, { database, register(vscode, own) {
    vscode.ViewColumn = { One: 1, Beside: 2 }; vscode.window.createWebviewPanel = (type, title) => {
      const panel = { type, title, sent: [], webview: { onDidReceiveMessage(fn) { panel.send = fn; return quiet(); }, postMessage(message) { panel.sent.push(message); } },
        onDidDispose: quiet, reveal() {}, dispose() {} }; panels.push(panel); return panel;
    };
    tools = registerSchemaDiagrams({ workspaceState: own.memento }, vscode, { database: own.database });
  } }), { ids, sources } = window; t.after(() => tools.dispose());
  await window.keep('a', 'b'); await sources.connect(ids.b); window.stop('a'); window.questions('a');
  const columnsOf = opened => opened.diagram.nodes.map(node => node.columns[0].name);
  const shop = await window.run('rocketbrain.schema.diagram', await window.row('A', 'shop', 'tables', 'orders'));
  assert.deepEqual([columnsOf(shop), sources.front().id], [['a_shop'], ids.b]);
  assert.equal(shop.diagram.lastKnown, true);
  assert.deepEqual([columnsOf(await window.run('rocketbrain.schema.diagramPopup', await window.row('B', 'shop', 'tables', 'orders', 'columns', 'note'))), sources.front().id], [['b_shop'], ids.b]);
  assert.deepEqual([...new Set(columnsOf(await window.run('rocketbrain.schema.diagram', await window.row('A'))))], ['a_shop']); assert.deepEqual(window.errors, []);
  // The table of the same name in another schema is not taken for it.
  const crm = await window.run('rocketbrain.schema.diagram', await window.row('A', 'crm', 'tables', 'orders'));
  assert.deepEqual(columnsOf(crm), ['a_crm']);
  const deps = { database: window.database, dbConnections: { list: () => window.rows }, objectSources: window.objects };
  window.vscode.commands.executeCommand = window.run;
  const commands = createTreeObjects(window.vscode, deps), explorer = createDatabaseExplorerActions(window.vscode, deps);
  for (const name of ['diagram', 'diagramPopup']) window.commands.set(`rocketbrain.db.explorer.${name}`, explorer[name]);
  const parent = { ...await window.row('A', 'crm'), kind: 'catalogSchema' };
  const order = { ...await window.row('A', 'crm', 'tables', 'orders'), kind: 'catalogObject', object: { name: 'orders', kind: 'table', schema: 'crm' }, parent };
  assert.equal((await commands.diagram(order)).token, crm.token);
  window.database.describeEditorFile = () => ({ profileId: ids.a, database: 'shop' });
  window.vscode.window.activeTextEditor = { document: { uri: {}, getText: () => 'select o.note from `crm`.`orders` as o', offsetAt: () => 7 }, selection: {} };
  assert.equal((await window.run('rocketbrain.schema.editorDiagram')).token, crm.token);
  assert.notEqual(shop.token, crm.token);
  assert.equal((await window.run('rocketbrain.schema.diagram', await window.row('A', 'crm', 'tables', 'orders'))).token, crm.token);
  assert.deepEqual(window.questions('a'), []);
  assert.equal(sources.isConnected(ids.a), false);
  await panels[3].send({ type: 'openTable', token: crm.token, name: 'orders' });
  assert.deepEqual(window.opened, [['data', 'a', { name: 'orders', kind: 'table', schema: 'crm' }]]);
  window.servers.b.schemas.shop.splice(0, 1); const row = await window.row('B', 'shop', 'tables', 'orders'); await sources.refresh(ids.b);
  assert.equal(await window.run('rocketbrain.schema.diagram', row), undefined); assert.match(window.errors.pop(), /B: the table "orders" in "shop" is not there any more/u); assert.equal(panels.length, 4);
  assert.doesNotThrow(() => tools.layoutDocument(crm.token, crm.layout));
  window.start('a');
  await panels[3].send({ type: 'refresh', token: crm.token });
  assert.equal(panels[3].sent.at(-1).diagram.database, 'crm');
  assert.throws(() => tools.layoutDocument(crm.token, crm.layout), /catalog changed/u);
  const fresh = panels[3].sent.at(-1);
  assert.equal(fresh.diagram.lastKnown, undefined);
  assert.deepEqual([...new Set(columnsOf(await commands.diagramPopup(parent)))], ['a_crm']);
  window.rows[0].profile.host = 'moved.test'; window.rows[0].revision = 'a-2';
  await panels[3].send({ type: 'openTable', token: fresh.token, name: 'orders' });
  assert.equal(window.opened.length, 1);
  assert.throws(() => tools.layoutDocument(fresh.token, fresh.layout), /changed/u);
});

test('positions and logical relationships survive refresh only on diagrams of the same source and schema', async t => {
  let tools;
  const window = start(t, { maxConnected: 2, database: { onDidChangeDatabase: quiet }, register(vscode, own) {
    vscode.workspace.workspaceFolders = [{}];
    vscode.ViewColumn = { One: 1 };
    vscode.window.createWebviewPanel = () => ({ onDidDispose: quiet, dispose() {}, webview: { onDidReceiveMessage: quiet, postMessage() {} } });
    tools = registerSchemaDiagrams({ workspaceState: own.memento }, vscode, { database: own.database });
  } });
  t.after(() => tools.dispose());
  await window.keep('a', 'b'); await window.sources.connect(window.ids.b);
  const open = async (letter, schema) => window.run('rocketbrain.schema.diagram', await window.row(letter, schema, 'tables', 'orders'));
  const a = await open('A', 'shop'), b = await open('B', 'shop'), crm = await open('A', 'crm');
  a.layout.positions[0].x += 60;
  await tools.saveLayout(a.token, a.layout);
  await tools.addRelation(a.token, { name: 'prior order', child: 'orders', parent: 'orders', pairs: [{ child: 'note', parent: 'a_shop' }] });
  await window.sources.refresh(window.ids.a, { front: false });
  const reopened = await open('A', 'shop');
  assert.deepEqual(reopened.layout, a.layout);
  assert.deepEqual(reopened.diagram.edges.map(edge => edge.name), ['prior order']);
  for (const other of [await open('B', 'shop'), await open('A', 'crm')]) {
    assert.equal(other.diagram.edges.length, 0);
    assert.notEqual(other.layout.positions[0].x, a.layout.positions[0].x);
  }
  assert.equal((await open('B', 'shop')).token, b.token);
  assert.equal(crm.diagram.database, 'crm');
  assert.equal(window.sources.front().id, window.ids.b);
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
