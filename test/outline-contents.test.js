'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { gunzipSync, gzipSync } = require('node:zlib');
const test = require('node:test');
const { createSourceContents } = require('../src/db/source-contents');
const { sqliteTarget, jdbcTarget } = require('../src/db/kept-outline');
const { outlineDiagram } = require('../src/db/outline-diagram');
const { buildDiagram } = require('../src/db/schema-erd');
const { registerSchemaDiagrams } = require('../src/db/schema-erd-vscode');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { rowsBelow } = require('./helpers/tree-rows');

const vscode = { workspace: { isTrusted: true }, TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
  TreeItem: class { constructor(label) { this.label = label; } }, ThemeIcon: class {} };
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-outline-')), stores = [];
  const file = path.join(root, 'private #1 100% 한글.sqlite'), base = path.join(root, 'source-contents', 'v1');
  const row = { id: 'private-id', revision: 'private-revision', profile: { name: 'private-label', file } };
  const source = sqliteTarget(row.id, row.revision, file), adapter = { list: () => [row] };
  const start = () => {
    const contents = createSourceContents({ root });
    stores.push(contents);
    const tree = createSqliteProfileTree(vscode, { adapter, contents });
    return { contents, tree, rows: async () => (await rowsBelow(tree, tree.getChildren()[0])).filter(row => row.kind === 'sqlite-object') };
  };
  t.after(async () => {
    for (const store of stores) await store.dispose();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const db = new DatabaseSync(file);
  try {
    db.exec(`create table books (id integer primary key, title text default 'private-default',
      price double /* private-comment */ precision, constraint title_length check(title <> 'private-check'));
      create table loans(id integer references books);
      create view titles as select title from books where title <> 'private-view';
      create index title_index on books(title);
      create index title_expression on books(title || 'private-expression');
      create trigger stamp after insert on books when new.title <> 'private-when' begin select 'private-body'; end;
       insert into books(id,title) values(1,'private-row');`);
  } finally { db.close(); }
  const disk = async () => path.join(base, (await fs.readdir(base))[0], 'outline.json.gz');
  return { start, file, row, source, adapter, disk };
}

test('focus refreshes a missing SQLite file from another window without opening the file or replacing a live read', async t => {
  const { start, file, row, source } = await fixture(t);
  const { tree, contents, rows } = start(), other = start();
  const { watchSourceContents } = require('../src/db/contents-focus');
  let focus, paints = 0;
  const view = { window: { onDidChangeWindowState(fn) { focus = fn; return { dispose() {} }; } } };
  const watcher = watchSourceContents(view, { contents, sqliteTree: tree, trusted: () => true,
    database: { refreshDatabaseExplorer: () => ++paints }, live: { find: () => ({ id: row.id, revision: row.revision, engine: 'sqlite', endpoint: file }) } });
  t.after(() => watcher.dispose());
  await tree.refresh(row.id, row.revision);
  const original = (await rows()).map(item => [item.label, item.description]);
  const saved = await contents.outline(source);
  const objects = saved.schemas[0].objects.filter(item => item.name === 'books');
  const updated = { ...saved, schemas: [{ name: 'main', objects }] };
  await other.contents.putOutline(source, updated, contents.begin() + 10);
  await focus({ focused: true });
  assert.equal(await contents.outline(source), saved);
  await fs.rename(file, file + '.away');
  await assert.rejects(tree.refresh(row.id, row.revision));
  await focus({ focused: true });
  assert.equal(paints, 1);
  assert.deepEqual((await rows()).map(item => [item.label, item.description]), [['books', 'last known']]);
  await fs.rename(file + '.away', file);
  await tree.refresh(row.id, row.revision);
  assert.deepEqual((await rows()).map(item => [item.label, item.description]), original);
});

test('Forget All Cached Schemas survives restart and cannot be reversed by a late read in either window', async t => {
  const { start, row, adapter, disk, file, source } = await fixture(t);
  const first = start(), other = start();
  const read = Promise.withResolvers(), started = Promise.withResolvers();
  const tree = createSqliteProfileTree(vscode, { adapter, contents: first.contents,
    read: () => { started.resolve(); return read.promise; } });
  await other.tree.refresh(row.id, row.revision);
  const old = await other.contents.outline(source), mark = other.contents.begin();
  const [node] = tree.getChildren();
  const pending = node.children();
  await started.promise;
  await tree.clearCached([node], true);
  read.resolve(old);
  assert.deepEqual((await pending).map(item => item.label), ['No schemas selected']);
  await other.contents.putOutline(source, old, mark);
  const marker = JSON.parse(gunzipSync(await fs.readFile(await disk())));
  assert.deepEqual(marker.catalog, { forgotten: true });
  // Two windows can start in the same millisecond.
  await other.contents.putOutline(source, old, marker.started);
  await other.contents.check();
  assert.equal((await other.contents.outline(source)).forgotten, true);
  assert.equal(tree.getChildren()[0].description, '…');
  const next = start();
  assert.deepEqual(await next.tree.search('books'), []);
  assert.deepEqual(await next.rows(), []);
  assert.equal(await next.tree.schemaDocumentation(row.id, 'main'), undefined);
  assert.equal(outlineDiagram({ dialect: 'sqlite' }, await next.tree.diagramOutline(row.id, row.revision)), undefined);
  await fs.rename(file, file + '.away');
  await assert.rejects(next.tree.refresh(row.id, row.revision));
  assert.deepEqual(await next.rows(), []);
  await fs.rename(file + '.away', file);
  await next.tree.refresh(row.id, row.revision);
  assert.equal((await next.tree.search('books')).length, 1);
  await next.contents.dispose();
  assert.ok((await start().contents.outline(source)).schemas);
});

test('forgetting validates all selected SQLite sources first and leaves unselected revisions alone', async () => {
  const profiles = ['a', 'b', 'c'].map(id => ({ id, revision: 1, profile: { file: id, name: id } }));
  const reads = [];
  const tree = createSqliteProfileTree(vscode, { adapter: { list: () => profiles }, read: async file => {
    reads.push(file);
    return { schemas: [{ name: 'main', objects: [{ name: 'books', kind: 'table' }] }] };
  } });
  const [a, b] = tree.getChildren();
  const search = async () => (await tree.search('books')).map(item => item.source);
  assert.deepEqual(await search(), ['a', 'b', 'c']);
  await assert.rejects(tree.clearCached([a, { ...b, profileRevision: 2 }], true));
  await assert.rejects(tree.clearCached([a, { kind: 'profile' }], true));
  assert.deepEqual(await search(), ['a', 'b', 'c']);
  await tree.clearCached([a], true);
  assert.deepEqual(await search(), ['b', 'c']);
  await tree.clearCached([a, b], true);
  tree.forget('a');
  assert.deepEqual(await search(), ['c']);
  assert.deepEqual(reads, ['a', 'b', 'c']);
  profiles[0].revision++;
  assert.deepEqual(await search(), ['a', 'c']);
});

test('a missing saved SQLite file leaves its outline after restart, but opening it cannot recreate it', async t => {
  const { start, file, row, source, adapter, disk } = await fixture(t);
  const first = start();
  await first.tree.refresh(row.id, row.revision);
  const at = await first.tree.schemaDocumentation(row.id, 'main');
  await first.contents.dispose();
  const saved = gunzipSync(await fs.readFile(await disk())).toString();
  assert.equal(JSON.parse(saved).format, 'rocketbrain-outline');
  assert.doesNotMatch(saved, /private|\\.sqlite|CREATE TABLE|CREATE VIEW|CREATE TRIGGER/iu);
  await fs.rename(file, file + '.away');
  const second = start();
  const found = await second.rows();
  assert.equal(found.find(item => item.label === 'books').description, 'last known');
  const last = await second.tree.diagramOutline(row.id, row.revision);
  assert.equal(last.lastKnown, true);
  const { catalog } = outlineDiagram({ dialect: 'sqlite' }, last);
  assert.deepEqual(buildDiagram(catalog).nodes.map(node => node.name), ['books', 'loans', 'titles']);
  assert.equal(await second.tree.diagramOutline(row.id, 'other'), undefined);
  assert.deepEqual(await second.tree.schemaDocumentation(row.id, 'main'), at);
  assert.deepEqual((await second.tree.search('title', ['column'])).map(hit => hit.schema), ['main.books', 'main.titles']);
  assert.deepEqual((await second.tree.search('title', ['index', 'constraint'])).map(hit => hit.name), ['title_index', 'title_length']);
  assert.equal((await second.tree.search('stamp', ['trigger']))[0].name, 'stamp');
  assert.equal(await second.contents.outline(sqliteTarget(row.id, row.revision, file + '.other')), undefined);
  assert.equal(await second.contents.outline(sqliteTarget(row.id, 'different', file)), undefined);
  let opened = 0, refreshed = 0;
  const live = createLiveConsoles({ sqliteAdapter: adapter, sqliteTree: second.tree,
    database: { openLiveTable: () => ++opened, refreshDatabaseExplorer: () => ++refreshed } });
  const open = () => live.openTable(live.find(row.id), { schema: 'main', name: 'books' });
  await assert.rejects(open());
  const writable = createSqliteSource({ file, existing: true });
  await assert.rejects(writable.connect());
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
  assert.equal(opened, 0);
  await fs.rename(file + '.away', file);
  const connection = await writable.connect();
  try { await connection.run('create table returned(id int)'); } finally { await connection.close(); }
  await open();
  assert.deepEqual([opened, refreshed], [1, 1]);
  const current = await second.rows();
  assert.ok(current.some(item => item.label === 'returned'));
  assert.ok(current.every(item => item.description !== 'last known'));
  second.tree.discard(row.id);
  await second.contents.dispose();
  assert.equal(await start().contents.outline(source), undefined);
});

test('a SQLite diagram survives a file disappearing after the tree was read and checks what came back before opening data', async t => {
  const { start, file, adapter, row } = await fixture(t);
  const { tree, rows } = start(), opened = [], sent = [], errors = [], commands = new Map();
  const quiet = () => ({ dispose() {} });
  let send;
  const editor = { ...vscode, ViewColumn: { One: 1 }, commands: { registerCommand(id, fn) { commands.set(id, fn); return quiet(); } },
    window: { showErrorMessage: error => errors.push(error), createWebviewPanel: () => ({
      webview: { onDidReceiveMessage(fn) { send = fn; return quiet(); }, postMessage(message) { sent.push(message); } },
      onDidDispose: quiet, dispose() {} }) } };
  const database = { onDidChangeDatabase: quiet, openLiveTable: ({ table }) => opened.push(table) };
  const live = createLiveConsoles({ sqliteAdapter: adapter, sqliteTree: tree, database });
  live.diagramOutline = item => tree.diagramOutline(item.id, item.revision);
  const tools = registerSchemaDiagrams({ workspaceState: { get: (_key, fallback) => fallback } }, editor, { database, live: () => live });
  t.after(() => tools.dispose());
  const books = (await rows()).find(object => object.label === 'books');
  const diagram = () => commands.get('rocketbrain.schema.diagram')(books);
  await fs.rename(file, file + '.away');
  const saved = await diagram();
  assert.deepEqual(errors, []);
  assert.equal(saved.diagram.lastKnown, true);
  assert.deepEqual(saved.diagram.nodes.map(node => node.name), ['books', 'loans']);
  await send({ type: 'refresh', token: saved.token });
  assert.equal(sent.at(-1).type, 'error');
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
  await fs.rename(file + '.away', file);
  await send({ type: 'openTable', token: saved.token, name: 'books' });
  assert.equal(sent.at(-1).type, 'diagram');
  assert.equal(sent.at(-1).diagram.lastKnown, undefined);
  assert.deepEqual(opened, ['books']);
  await fs.rename(file, file + '.away');
  const next = await diagram();
  assert.equal(next.diagram.lastKnown, true);
  await fs.rename(file + '.away', file);
  const db = new DatabaseSync(file);
  try { db.exec('drop table loans; drop table books; create view books as select 1 as id'); } finally { db.close(); }
  await send({ type: 'openTable', token: next.token, name: 'books' });
  assert.equal(sent.at(-1).type, 'stale');
  assert.deepEqual(opened, ['books']);
  assert.equal(live.find(row.id).active(), true);
});

test('a JDBC outline keeps identifiers across restarts but no settings, comments or object definitions', async t => {
  const { start, disk } = await fixture(t);
  const row = { id: 'private-id', engine: 'postgresql', server: 'private-url', revision: 'private-login' };
  const source = jdbcTarget(row), catalog = { jdbc: true, connection: { schema: 'public', catalog: 'shop', product: 'private-product' },
    connectionId: 'private-connection', loadedAt: new Date().toISOString(), credential: 'private-password',
    objects: [{ name: 'books', kind: 'TABLE', schema: 'public', catalog: null, comment: 'private-comment', columns: ['private-column'] }],
    routines: [{ name: 'send', type: 'PROCEDURE', specific: 'private-args', sql: 'private-body' }], routinesTruncated: true,
    types: [{ name: 'kind', body: 'private-type' }], sequences: [{ name: 'numbers' }] };
  const first = start().contents;
  const started = first.begin();
  await first.putOutline(source, catalog, started);
  const target = { objectIndex: 0, object: catalog.objects[0] };
  await first.putJdbcDetail(source, started, target, { columns: [{ name: 'num', type: 'integer', comment: 'private-comment', defaultValue: 'private-default' },
    { name: 'price', type: 'DECIMAL(10, 2)' }, { name: 'state', type: "ENUM('private-state')" }],
    keys: [{ primary: true, name: 'pk', columns: ['num'] }, { name: 'expression', columns: ['private-expression'] }],
    foreignKeys: [{ name: 'outside', schema: 'archive', table: 'books', columns: ['num'], referenced: ['num'], extra: 'private-extra' },
      { name: 'unknown', table: 'books', columns: ['num'], referenced: ['num'] }],
    indexes: [{ name: 'expression', columns: ['private-expression'] }], checks: [{ name: 'positive', text: 'private-check' }],
    triggers: [{ name: 'charge', event: 'private-trigger' }], viewDefinition: 'private-view' });
  await first.putJdbcDetail(source, started, target, { columns: [] });
  await first.putJdbcDetail(source, started - 1, target, { columns: [{ name: 'late' }] });
  await first.putJdbcDetail(source, started, { ...target, object: { ...target.object, schema: 'other' } }, { columns: [{ name: 'wrong' }] });
  await first.dispose();
  assert.doesNotMatch(gunzipSync(await fs.readFile(await disk())).toString(), /private/iu);
  const second = start().contents, saved = await second.outline(source);
  const [{ detail, ...item }] = saved.objects;
  assert.deepEqual(item, { name: 'books', kind: 'TABLE', schema: 'public', catalog: null });
  assert.deepEqual(detail.columns.map(column => [column.name, column.type]), [['num', 'integer'], ['price', 'DECIMAL(10, 2)'], ['state', '']]);
  assert.deepEqual(detail.keys.map(key => key.name), ['pk']);
  const picture = outlineDiagram({ id: row.id, dialect: 'postgresql' }, { ...saved, ticket: 'only-in-this-window' });
  assert.equal(picture.partial, true);
  assert.deepEqual(buildDiagram(picture.catalog).edges.map(edge => [edge.name, edge.parentSchema, edge.parentVisible]), [['outside', 'archive', false]]);
  assert.equal(detail.keysTruncated, true);
  assert.equal(detail.indexesTruncated, true);
  assert.deepEqual(detail.checks, [{ name: 'positive' }]);
  assert.deepEqual(detail.triggers, [{ name: 'charge' }]);
  assert.deepEqual(saved.routines, [{ name: 'send', type: 'PROCEDURE' }]);
  assert.deepEqual(saved.types, [{ name: 'kind' }]);
  assert.equal(saved.routinesTruncated, true);
  assert.equal(await second.outline(jdbcTarget({ ...row, server: 'other' })), undefined);
  assert.equal(await second.outline(jdbcTarget({ ...row, revision: 'other' })), undefined);
  await second.putOutline(source, { ...catalog, objects: [{ name: 'x' }] });
  assert.equal(await second.outline(source), saved);
  await second.forget(source.id);
  assert.equal(await start().contents.outline(source), undefined);
});

test('a corrupt or foreign outline cannot become the tree of a saved SQLite source', async t => {
  const { start, row, source, disk } = await fixture(t);
  const first = start();
  await first.tree.refresh(row.id, row.revision);
  await first.contents.dispose();
  const place = await disk(), frame = JSON.parse(gunzipSync(await fs.readFile(place)));
  for (const change of [{ format: 'rocketbrain-schema' }, { target: 'wrong' }, { source: 'wrong' },
    { catalog: { ...frame.catalog, schemas: [{ name: 'main', objects: [{ name: 'books', kind: 'table' }] }] } }]) {
    await fs.writeFile(place, gzipSync(JSON.stringify({ ...frame, ...change })));
    assert.equal(await start().contents.outline(source), undefined);
  }
  frame.catalog.schemas[0].objects[0].row = { command: 'should not be restored' };
  await fs.writeFile(place, gzipSync(JSON.stringify(frame)));
  const clean = await start().contents.outline(source);
  assert.ok(clean.schemas[0].objects.length);
  assert.doesNotMatch(JSON.stringify(clean), /should not be restored/u);
});
