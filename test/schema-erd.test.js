'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDiagram, defaultLayout, parseLayout, normalizeLayout, logicalEdges, logicalRelation, scopeKey, linkedCatalog } = require('../src/db/schema-erd');
const { registerSchemaDiagrams, parseDiagramPng } = require('../src/db/schema-erd-vscode');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { diagramSubject } = require('../src/db/live/console-completion');
const { outlineDiagram } = require('../src/db/outline-diagram');

const column = (name, primaryKey = false) => ({ name, type: 'int', primaryKey, nullable: false, defaultValue: 'excluded default' });
const parent = { name: 'parent', kind: 'table', columns: [column('pk1', true), column('pk2', true)] };
const child = { name: 'child', kind: 'table', columns: [column('left'), column('right'), column('other')], foreignKeys: [
  { name: 'parent_fk', referencedSchema: 'example', referencedTable: 'parent', onDelete: 'CASCADE', columns: [
    { name: 'right', referencedColumn: 'pk2', ordinal: 2 }, { name: 'left', referencedColumn: 'pk1', ordinal: 1 }
  ] },
  { name: 'outside_fk', referencedSchema: 'outside', referencedTable: 'parent', columns: [
    { name: 'left', referencedColumn: 'pk1', ordinal: 1 }
  ] }
] };
const unrelated = { name: 'other', kind: 'table', columns: [column('id')] };
const diagramCatalog = { database: 'example', tableNameCaseSensitive: true, coverage: { foreignKeys: 'loaded' },
  tables: [unrelated, child, parent, { ...parent, name: '__rb_hidden' }], views: [{ ...parent, name: 'snapshot_view', kind: 'view' }] };

test('visible diagram keeps ordered composite foreign keys and reports outside targets explicitly', () => {
  const model = buildDiagram(diagramCatalog);
  assert.deepEqual(model.nodes.map(node => node.name), ['child', 'other', 'parent', 'snapshot_view']);
  assert.equal(model.accountLimited, true);
  assert.equal(model.foreignKeysLoaded, true);
  assert.equal(JSON.stringify(model).includes('excluded default'), false);
  const inner = model.edges.find(edge => edge.name === 'parent_fk');
  assert.deepEqual(inner.pairs, [{ child: 'left', parent: 'pk1' }, { child: 'right', parent: 'pk2' }]);
  assert.equal(inner.parentInDiagram, true);
  assert.equal(inner.onDelete, 'CASCADE');
  const boundary = model.edges.find(edge => edge.name === 'outside_fk');
  assert.equal(boundary.parentInDiagram, false);
  assert.equal(boundary.parentSchema, 'outside');
  assert.deepEqual(buildDiagram(diagramCatalog, { focus: 'parent' }).nodes.map(node => node.name), ['child', 'parent']);
  assert.equal(buildDiagram({ ...diagramCatalog, coverage: { foreignKeys: 'unavailable' } }).edges.length, 0);
});

test('diagram bounds permit focused neighborhoods when the full visible schema exceeds the entity limit', () => {
  const catalog = { ...diagramCatalog, tables: [...diagramCatalog.tables,
    ...Array.from({ length: 65 }, (_, index) => ({ ...unrelated, name: 'unrelated_' + index }))] };
  assert.throws(() => buildDiagram(catalog), { code: 'ROCKETBRAIN_DIAGRAM_SIZE' });
  assert.deepEqual(buildDiagram(catalog, { focus: 'parent' }).nodes.map(node => node.name), ['child', 'parent']);
});

test('diagram placement and strict layout exchange are deterministic and profile keys omit endpoints', () => {
  const model = buildDiagram(diagramCatalog), layout = defaultLayout(model);
  assert.deepEqual(defaultLayout(buildDiagram({ ...diagramCatalog, tables: [...diagramCatalog.tables].reverse() })), layout);
  const alternative = { ...structuredClone(layout), positions: [...layout.positions].reverse() };
  assert.deepEqual(parseLayout(model, Buffer.from(JSON.stringify(alternative))), layout);
  assert.throws(() => parseLayout(model, Buffer.from([255, 255])), /UTF-8 JSON/);
  assert.throws(() => normalizeLayout(model, { ...layout, diagram: 'other' }), /same visible diagram/);
  assert.throws(() => normalizeLayout(model, { ...layout, positions: layout.positions.map(item => ({ ...item, x: -5 })) }), /invalid entity position/);
  assert.throws(() => normalizeLayout(model, { ...layout, positions: [...layout.positions.slice(0, -1), layout.positions[0]] }), /invalid entity position/);
  const profile = { id: 'profile-1', host: 'private.example', database: 'example', port: 3306 };
  const key = scopeKey(diagramCatalog, profile);
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.notEqual(scopeKey(diagramCatalog, { ...profile, port: 4306 }), key);
  assert.equal(scopeKey(diagramCatalog, { ...profile, database: 'elsewhere' }), null);
});

test('logical edges keep workspace mapping and skip missing and physical duplicates', () => {
  const logical = { id: 'logical-1', name: 'User mapped', child: 'child', parent: 'parent', pairs: [{ child: 'other', parent: 'pk2' }] };
  assert.deepEqual(logicalRelation(diagramCatalog, logical), logical);
  const duplicate = { ...logical, id: 'duplicate', pairs: [{ child: 'right', parent: 'pk2' }, { child: 'left', parent: 'pk1' }] };
  const stale = { ...logical, id: 'stale', pairs: [{ child: 'gone', parent: 'pk1' }] };
  const values = logicalEdges(diagramCatalog, [duplicate, stale, logical]);
  assert.deepEqual(values.map(edge => [edge.id, edge.kind]), [['logical-1', 'logical']]);
  assert.equal(buildDiagram(diagramCatalog, { logical: values }).edges.filter(edge => edge.kind === 'physical').length, 2);
  assert.throws(() => logicalRelation(diagramCatalog, { ...logical, pairs: [...logical.pairs, ...logical.pairs] }), /distinct visible columns/);
});

test('diagram API persists layout and logical profile scope while rejecting stale diagram actions', async () => {
  const stored = new Map(), messages = [];
  let onCatalog, receive, profile = { id: 'profile-1', host: 'private.example', database: 'example', port: 3306 };
  function stubDisposable() { return { dispose() {} }; }
  const database = {
    catalogSnapshot: () => diagramCatalog, activeConnectionProfile: () => profile,
    onDidChangeDatabase(callback) { onCatalog = callback; return stubDisposable(); },
    async refreshSchema() { onCatalog({ epoch: 1 }); }
  };
  const vscode = {
    workspace: { isTrusted: true, workspaceFolders: [{}] },
    commands: { registerCommand: stubDisposable }, ViewColumn: { One: 1 },
    window: { createWebviewPanel(type) {
      assert.equal(type, 'rocketbrain.schemaDiagram');
      return {
        webview: {
          onDidReceiveMessage(callback) { receive = callback; return stubDisposable(); },
          postMessage(message) { messages.push(message); }
        },
        onDidDispose: stubDisposable, dispose() {}
      };
    } }
  };
  const tools = registerSchemaDiagrams({
    workspaceState: { get: (key, fallback) => stored.get(key) ?? fallback, async update(key, value) { stored.set(key, structuredClone(value)); } }
  }, vscode, { database });
  onCatalog({ epoch: 1 });
  const opened = await tools.openDiagram();
  await receive({ type: 'ready' });
  assert.equal(messages[0].diagram.identity, opened.diagram.identity);
  opened.layout.positions[0].x += 44;
  await tools.saveLayout(opened.token, opened.layout);
  assert.deepEqual(tools.importLayout(opened.token, tools.layoutDocument(opened.token, opened.layout)), opened.layout);
  const withRelation = await tools.addRelation(opened.token, { name: 'Local relation', child: 'child', parent: 'parent',
    pairs: [{ child: 'other', parent: 'pk2' }] });
  const local = withRelation.diagram.edges.find(edge => edge.kind === 'logical');
  assert.ok(local);
  const reopened = await tools.openDiagram();
  assert.deepEqual(reopened.layout, opened.layout);
  assert.ok(reopened.diagram.edges.some(edge => edge.id === local.id));
  await receive({ type: 'refresh', token: reopened.token });
  const refreshed = messages.at(-1);
  assert.equal(refreshed.type, 'diagram');
  assert.notEqual(refreshed.token, reopened.token);
  assert.equal(refreshed.keepPositions, true);
  assert.deepEqual(refreshed.layout, opened.layout);
  const persisted = JSON.stringify([...stored]);
  assert.equal(persisted.includes(profile.host), false);
  assert.equal(persisted.includes(profile.id), false);
  onCatalog({ epoch: 2 });
  assert.equal(messages.at(-1).type, 'stale');
  await assert.rejects(tools.saveLayout(refreshed.token, reopened.layout), /catalog changed/i);
  profile = { ...profile, port: 3307 };
  const another = await tools.openDiagram();
  assert.notDeepEqual(another.layout, opened.layout);
  assert.equal(another.diagram.edges.some(edge => edge.kind === 'logical'), false);
  await tools.dispose();
});

test('Explorer diagram opens exact table scope, reuses it, and keeps popup separate from saved editor layout', async () => {
  const stored = new Map(), panels = [], commands = new Map(), errors = [];
  const profile = { id: 'profile-1', host: 'private.example', database: 'example', port: 3306 };
  let onCatalog, liveMetadata = true;
  const database = { catalogSnapshot: () => diagramCatalog, activeConnectionProfile: () => profile,
    liveCatalogIdentity: () => ({ connection: 'connection-1', epoch: 4, database: 'example' }),
    liveCatalogSnapshot: () => liveMetadata ? diagramCatalog : null,
    onDidChangeDatabase(callback) { onCatalog = callback; return { dispose() {} }; } };
  const vscode = { workspace: { isTrusted: true, workspaceFolders: [{}] },
    ViewColumn: { One: 1, Beside: 2 },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return { dispose() {} }; } },
    window: { async showErrorMessage(message) { errors.push(message); }, createWebviewPanel(type, title, column) {
      const panel = { type, title, column, revealed: 0, disposed: false, sent: [],
        webview: { html: '', onDidReceiveMessage(callback) { panel.receive = callback; return { dispose() {} }; },
          postMessage(message) { panel.sent.push(message); } },
        onDidDispose(callback) { panel.onDispose = callback; return { dispose() {} }; },
        reveal() { this.revealed++; },
        dispose() { if (this.disposed) return; this.disposed = true; this.onDispose?.(); } };
      panels.push(panel);
      return panel;
    } } };
  const tools = registerSchemaDiagrams({ workspaceState: {
    get: (key, fallback) => stored.get(key) ?? fallback,
    async update(key, value) { stored.set(key, structuredClone(value)); }
  } }, vscode, { database });
  onCatalog({ epoch: 4 });
  const node = { kind: 'table', table: child, catalogConnection: 'connection-1', catalogEpoch: 4,
    catalogDatabase: 'example', catalogProfileId: 'profile-1', catalogTableFingerprint: JSON.stringify(child) };
  const opened = await commands.get('rocketbrain.schema.diagram')(node);
  assert.deepEqual(opened.diagram.nodes.map(item => item.name), ['child', 'parent']);
  assert.match(panels[0].title, /child/);
  const reused = await commands.get('rocketbrain.schema.diagram')(node);
  assert.equal(reused.token, opened.token);
  assert.equal(panels.length, 1);
  assert.equal(panels[0].revealed, 1);
  const popup = await commands.get('rocketbrain.schema.diagramPopup')(node);
  assert.equal(popup.diagram.focus, 'child');
  assert.equal(panels[1].type, 'rocketbrain.schemaDiagramPopup');
  assert.equal(panels[1].column.viewColumn, 2);
  await panels[1].receive({ type: 'ready' });
  assert.equal(panels[1].sent[0].popup, true);
  await panels[1].receive({ type: 'closePopup', token: popup.token });
  assert.equal(panels[1].disposed, true);
  assert.equal(panels[0].disposed, false);
  const custom = structuredClone(opened.layout);
  custom.positions.find(item => item.name === 'child').x += 33;
  await tools.saveLayout(opened.token, custom);
  panels[0].dispose();
  const reopened = await tools.openDiagram({ focus: 'child' });
  assert.notEqual(reopened.token, opened.token);
  assert.deepEqual(reopened.layout, custom);
  assert.equal(panels.length, 3);
  await commands.get('rocketbrain.schema.diagram')({ ...node, catalogEpoch: 3 });
  assert.match(errors.at(-1), /selected database object changed/);
  await commands.get('rocketbrain.schema.diagram')({ ...node, table: { ...child, columns: [] } });
  assert.match(errors.at(-1), /selected table or view changed/);
  liveMetadata = false;
  await commands.get('rocketbrain.schema.diagram')(node);
  assert.match(errors.at(-1), /selected database object changed/);
  await commands.get('rocketbrain.schema.diagram')({ kind: 'profile', profileId: 'another' });
  assert.match(errors.at(-1), /selected data source/);
  await commands.get('rocketbrain.schema.diagram')({ kind: 'catalogObject', object: { schema: 'audit', name: 'events' } });
  assert.match(errors.at(-1), /active schema/);
  await tools.dispose();
});

// ----- Data sources with a connection of their own
const crate = { name: 'crate', kind: 'table', columns: [column('id', true), column('label')] };
const shelf = { name: 'shelf', kind: 'table', columns: [column('id', true), column('crate_id'), column('row'), column('col')] };
const spot = { name: 'spot', kind: 'table', columns: [column('row', true), column('col', true)] };
const sqliteMetadata = { database: 'main', dialect: 'sqlite', tables: [crate, shelf, spot], views: [], coverage: { tables: 'loaded', columns: 'loaded' } };
const sqliteLinks = { shelf: [{ catalog: null, schema: 'main', table: 'crate', columns: ['crate_id'], referenced: ['id'], incoming: false },
  { name: 'shelf_spot', catalog: null, schema: 'main', table: 'spot', columns: ['row', 'col'], referenced: ['row', 'col'], incoming: false },
  { catalog: null, schema: 'main', table: 'crate', columns: ['id'], referenced: ['crate_id'], incoming: true }] };

test('a data source read through a connection of its own gets its foreign keys, a key without a name is called after its tables', () => {
  const catalog = linkedCatalog(sqliteMetadata, sqliteLinks), diagram = buildDiagram(catalog);
  assert.equal(catalog.coverage.foreignKeys, 'loaded');
  assert.deepEqual(diagram.edges.map(edge => [edge.name, edge.child, edge.parent, edge.pairs.map(pair => `${pair.child}>${pair.parent}`).join(' ')]),
    [['shelf_crate_1', 'shelf', 'crate', 'crate_id>id'], ['shelf_spot', 'shelf', 'spot', 'row>row col>col']]);
  assert.deepEqual(buildDiagram(catalog, { focus: 'crate' }).nodes.map(node => node.name), ['crate', 'shelf']);
});

test('Show Diagram reads another data source, and the SQL editor shows the table at the caret or the whole source', async () => {
  const stored = new Map(), panels = [], commands = new Map(), errors = [], opened = [];
  let onCatalog;
  const source = { id: 'lite-1', name: 'second.sqlite', dialect: 'sqlite', active: () => true };
  const service = { metadata: async () => structuredClone(sqliteMetadata), foreignKeys: async names => Object.fromEntries(names.map(name => [name, sqliteLinks[name] ?? []])) };
  const live = { ofNode: node => node?.sourceId === 'lite-1' || node?.parent?.sourceId === 'lite-1' ? source : undefined, ofFile: uri => uri.path === '/c/console.sql' ? source : undefined,
    lend: (item, work) => work(service), openTable: (item, object) => { opened.push([item.id, object.name, object.schema]); } };
  const editor = { document: { uri: { path: '/c/console.sql' }, getText: () => 'select s.id from shelf s;\nselect 1;', offsetAt: at => at.offset }, selection: { active: { offset: 7 } } };
  const database = { catalogSnapshot: () => diagramCatalog, activeConnectionProfile: () => ({ id: 'profile-1', name: 'MariaDB', host: 'private.example', database: 'example', port: 3306 }),
    describeEditorFile: uri => uri.path === '/c/central.sql' ? { profileId: 'profile-1' } : undefined, onDidChangeDatabase(callback) { onCatalog = callback; return { dispose() {} }; } };
  const vscode = { workspace: { isTrusted: true, workspaceFolders: [{}] }, ViewColumn: { One: 1, Beside: 2 },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return { dispose() {} }; }, executeCommand: async (...args) => { opened.push(args); } },
    window: { activeTextEditor: editor, async showErrorMessage(message) { errors.push(message); }, createWebviewPanel(type, title, column) {
      const panel = { type, title, column, revealed: 0, disposed: false, sent: [], webview: { html: '', onDidReceiveMessage(callback) { panel.receive = callback; return { dispose() {} }; }, postMessage(message) { panel.sent.push(message); } },
        onDidDispose(callback) { panel.onDispose = callback; return { dispose() {} }; }, reveal() { this.revealed++; }, dispose() { if (this.disposed) return; this.disposed = true; this.onDispose?.(); } };
      panels.push(panel); return panel;
    } } };
  const tools = registerSchemaDiagrams({ workspaceState: { get: (key, fallback) => stored.get(key) ?? fallback, async update(key, value) { stored.set(key, structuredClone(value)); } } }, vscode, { database, live: () => live });
  onCatalog({ epoch: 1 });

  // From Database Explorer: the data source, then a table in it.
  const whole = await commands.get('rocketbrain.schema.diagram')({ kind: 'sqlite-profile', sourceId: 'lite-1' });
  assert.deepEqual([whole.diagram.focus, whole.diagram.nodes.map(node => node.name), panels[0].title], [null, ['crate', 'shelf', 'spot'], 'second.sqlite']);
  const table = await commands.get('rocketbrain.schema.diagram')({ kind: 'sqlite-object', objectTarget: { object: { name: 'CRATE', kind: 'table' } }, parent: { sourceId: 'lite-1' } });
  // DataGrip opens a tab for each subject; showing a subject again brings its tab forward.
  assert.deepEqual([table.diagram.focus, panels.map(panel => panel.title)], ['crate', ['second.sqlite', 'crate']]);
  assert.equal((await commands.get('rocketbrain.schema.diagram')({ kind: 'sqlite-object', objectTarget: { object: { name: 'crate', kind: 'table' } }, parent: { sourceId: 'lite-1' } })).token, table.token);
  assert.deepEqual([panels.length, panels[1].revealed], [2, 1]);
  // A schema row shows the same diagram as its data source, in the tab named after the schema (docs/desktop-04310-diagram-editor.md).
  const schema = await commands.get('rocketbrain.schema.diagram')({ kind: 'source-schema', label: 'main', parent: { sourceId: 'lite-1' } });
  assert.deepEqual([schema.diagram.focus, panels.length, panels[0].title], [null, 2, 'main']);
  // An engine without schemas has one such row all the same: it is named only for the eye.
  await commands.get('rocketbrain.schema.diagram')({ kind: 'source-schema', schemaName: '', label: 'default', parent: { sourceId: 'lite-1' } });
  assert.equal(panels[0].title, 'default');
  await commands.get('rocketbrain.schema.diagram')({ kind: 'sqlite-profile', sourceId: 'lite-1' });
  assert.equal(panels[0].title, 'second.sqlite');
  // A change of the connected MySQL or MariaDB catalog leaves it alone; its table opens in the data source.
  onCatalog({ epoch: 2 });
  await panels[1].receive({ type: 'openTable', token: table.token, name: 'shelf' });
  assert.deepEqual(opened.at(-1), ['lite-1', 'shelf', 'main']);
  await tools.saveLayout(table.token, table.layout);

  // From the SQL editor: the alias at the caret stands for its table; a keyword shows the whole source.
  editor.selection.active.offset = 7;
  const aliased = await commands.get('rocketbrain.schema.editorDiagram')();
  assert.equal(aliased.diagram.focus, 'shelf');
  editor.selection.active.offset = 2;
  const keyword = await commands.get('rocketbrain.schema.editorDiagramPopup')();
  assert.deepEqual([keyword.diagram.focus, panels.at(-1).title], [null, 'Visualization for second.sqlite']);
  // A file of the connected catalog, and one with no data source.
  editor.document.uri = { path: '/c/central.sql' }; editor.document.getText = () => 'select * from child'; editor.selection.active.offset = 16;
  assert.equal((await commands.get('rocketbrain.schema.editorDiagram')()).diagram.focus, 'child');
  editor.document.uri = { path: '/c/loose.sql' };
  await commands.get('rocketbrain.schema.editorDiagram')();
  assert.match(errors.at(-1), /Choose a data source/);
  source.active = () => false;
  await commands.get('rocketbrain.schema.diagram')({ kind: 'sqlite-profile', sourceId: 'lite-1' });
  assert.match(errors.at(-1), /Connect second.sqlite in Database Explorer/);
  await tools.dispose();
});

test('SQL Server diagrams keep the catalog and schema distinct in the editor, the driver and the saved outline', async t => {
  assert.deepEqual(diagramSubject('select b.id from [shop].[archive].[books] b', 7, 'sqlserver'), { name: 'books', schema: 'archive', catalog: 'shop' });
  const at = { catalog: 'shop', schema: 'archive' }, current = { ...at, schema: 'dbo' };
  const table = { ...at, name: 'books', kind: 'TABLE' }, detail = { columns: [column('id')], foreignKeys: [] };
  const calls = [], reader = {
    state: () => current, server: {}, closed: () => false, close() {},
    async tables(where) { calls.push(where); return { tables: [table] }; },
    async columns(where) { calls.push(where); return { columns: [{ ...at, table: 'books', name: 'id', typeName: 'int' }] }; },
    async links(where) { calls.push(where); return []; }
  };
  const service = new LiveConsoleService({ dialect: 'sqlserver', switches: 'catalog', connect: async () => reader });
  t.after(() => service.dispose());
  const live = await service.metadata('archive', { all: true, diagram: at });
  await service.foreignKeys(['books'], live.database, at);
  assert.deepEqual(calls.map(({ catalog, schema }) => ({ catalog, schema })), [at, at, at]);
  assert.deepEqual([live.catalog, live.database, live.tables[0].columns[0].name], ['shop', 'archive', 'id']);
  const item = { id: 'server', dialect: 'sqlserver' }, outline = { jdbc: true, ticket: 'one', connection: current,
    objects: [{ ...table, ...current }, { ...table, detail }] };
  const saved = outlineDiagram(item, outline, 'archive', 'shop');
  assert.equal(saved.targets.get('books').objectIndex, 1);
  assert.equal(saved.partial, false);
  assert.throws(() => outlineDiagram(item, outline, 'archive', 'other'), /SQL Server/);
  await assert.rejects(service.metadata('archive', { diagram: { catalog: 'other' } }), /SQL Server/);
  table.schema = 'dbo';
  await assert.rejects(service.metadata('archive', { diagram: at }), /outside/);
});

test('a JDBC diagram stays in its schema and refuses an old connection or a changed table', async t => {
  const panels = [], commands = new Map(), calls = [], errors = [];
  let key = 1, kind = 'table', item = { id: 'jdbc', engine: 'postgresql', dialect: 'postgresql', name: 'db', revision: 'one', active: () => true };
  let afterRead;
  const live = { ofNode: () => item, ofFile: () => item, find: () => item, catalogKey: () => key,
    lend: async (_row, work) => work({
      async metadata(schema) {
        calls.push(['read', schema]);
        const node = { name: 'books', kind, columns: [{ name: schema, type: 'int' }] };
        return { database: schema, tables: kind === 'table' ? [node] : [], views: kind === 'view' ? [node] : [] };
      },
      foreignKeys: async () => { await afterRead?.(); return {}; }
    }),
    openTable: (_source, object) => calls.push(['open', object.schema]) };
  const quiet = () => ({ dispose() {} });
  const vscode = { workspace: { isTrusted: true }, ViewColumn: { One: 1 }, commands: { registerCommand(id, fn) { commands.set(id, fn); return quiet(); } },
    window: { showErrorMessage: text => errors.push(text), createWebviewPanel() {
      const panel = { sent: [], dispose() {}, onDidDispose: quiet, webview: { postMessage(message) { panel.sent.push(message); }, onDidReceiveMessage(fn) { panel.send = fn; return quiet(); } } };
      panels.push(panel); return panel;
    } } };
  const tools = registerSchemaDiagrams({ workspaceState: { get: (_key, fallback) => fallback } }, vscode, { live: () => live, database: { onDidChangeDatabase: quiet } });
  t.after(() => tools.dispose());
  const open = schema => commands.get('rocketbrain.schema.diagram')({ kind: 'jdbc-object', parent: { kind: 'source-schema', label: schema, profileRevision: 'one' },
    objectTarget: { object: { name: 'books', kind: 'TABLE', schema } } });
  const orders = await open('orders'), archive = await open('archive');
  vscode.window.activeTextEditor = { document: { uri: {}, getText: () => 'select b.id from "archive"."books" b', offsetAt: () => 7 }, selection: {} };
  assert.equal((await commands.get('rocketbrain.schema.editorDiagram')()).token, archive.token);
  assert.equal(panels.length, 2);
  assert.deepEqual(calls.splice(0), [['read', 'orders'], ['read', 'archive'], ['read', 'archive']]);
  key++;
  await panels[0].send({ type: 'openTable', token: orders.token, name: 'books' });
  assert.deepEqual(calls, []);
  assert.match(panels[0].sent.at(-1).text, /catalog changed/);
  await panels[0].send({ type: 'refresh', token: orders.token });
  const refreshed = panels[0].sent.at(-1);
  assert.notEqual(refreshed.token, orders.token);
  await panels[0].send({ type: 'openTable', token: refreshed.token, name: 'books' });
  assert.deepEqual(calls.splice(0), [['read', 'orders'], ['open', 'orders']]);
  afterRead = () => key++;
  await panels[0].send({ type: 'refresh', token: refreshed.token });
  assert.match(panels[0].sent.at(-1).text, /catalog changed/);
  assert.deepEqual(calls.splice(0), [['read', 'orders']]);
  afterRead = undefined;
  kind = 'view';
  await panels[0].send({ type: 'refresh', token: refreshed.token });
  assert.equal(panels[0].sent.at(-1).type, 'stale');
  assert.throws(() => tools.layoutDocument(refreshed.token, refreshed.layout), /catalog changed/);
  item = { ...item, revision: 'two' };
  await panels[1].send({ type: 'refresh', token: archive.token });
  assert.match(panels[1].sent.at(-1).text, /data source changed/);
  assert.deepEqual(calls, [['read', 'orders']]);
  assert.equal(await open('archive'), undefined);
  assert.match(errors.pop(), /object changed/);
  item = undefined;
  await panels[1].send({ type: 'openTable', token: archive.token, name: 'books' });
  assert.match(panels[1].sent.at(-1).text, /data source changed/);
  assert.deepEqual(calls, [['read', 'orders']]);
});

test('each diagram of the connected catalog keeps its own tab, goes stale with the catalog and comes back when it is refreshed', async () => {
  const panels = [], stored = new Map();
  let onCatalog;
  const database = { catalogSnapshot: () => diagramCatalog, activeConnectionProfile: () => ({ id: 'profile-1', host: 'private.example', database: 'example', port: 3306 }),
    onDidChangeDatabase(callback) { onCatalog = callback; return { dispose() {} }; }, async refreshSchema() { onCatalog({ epoch: 3 }); } };
  const vscode = { workspace: { isTrusted: true, workspaceFolders: [{}] }, ViewColumn: { One: 1 }, commands: { registerCommand: () => ({ dispose() {} }) },
    window: { createWebviewPanel(type, title) {
      const panel = { title, sent: [], webview: { onDidReceiveMessage(callback) { panel.receive = callback; return { dispose() {} }; }, postMessage(message) { panel.sent.push(message); } },
        onDidDispose(callback) { panel.onDispose = callback; return { dispose() {} }; }, reveal() {}, dispose() { panel.onDispose?.(); } };
      panels.push(panel); return panel;
    } } };
  const tools = registerSchemaDiagrams({ workspaceState: { get: (key, fallback) => stored.get(key) ?? fallback, async update(key, value) { stored.set(key, value); } } }, vscode, { database });
  onCatalog({ epoch: 2 });
  const whole = await tools.openDiagram(), table = await tools.openDiagram({ focus: 'parent' });
  assert.deepEqual(panels.map(panel => panel.title), ['example', 'parent']);
  assert.notEqual(whole.token, table.token);
  await panels[0].receive({ type: 'ready' }); await panels[1].receive({ type: 'ready' });
  assert.deepEqual(panels.map(panel => panel.sent.at(-1).diagram.focus), [null, 'parent']);
  onCatalog({ epoch: 3 });
  assert.deepEqual(panels.map(panel => panel.sent.at(-1).type), ['stale', 'stale']);
  await assert.rejects(tools.saveLayout(table.token, table.layout), /catalog changed/);
  // Refresh in one tab reads the catalog again for both, each with its own subject.
  await panels[0].receive({ type: 'refresh', token: whole.token });
  assert.equal(panels[0].sent.at(-1).type, 'stale');
  const again = await tools.openDiagram();
  await panels[0].receive({ type: 'refresh', token: again.token });
  assert.deepEqual(panels.map(panel => [panel.sent.at(-1).type, panel.sent.at(-1).diagram?.focus]), [['diagram', null], ['diagram', 'parent']]);
  assert.equal(panels.length, 2);
  panels[1].dispose();
  await tools.openDiagram({ focus: 'parent' });
  assert.deepEqual([panels.length, panels[2].title], [3, 'parent']);
  await tools.dispose();
});

test('PNG payload validator rejects unframed or malformed messages', () => {
  for (const bad of ['', 'not%base64', Buffer.alloc(64).toString('base64')]) {
    assert.throws(() => parseDiagramPng(bad), /PNG/);
  }
});
