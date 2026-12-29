'use strict';

// Connect of a saved data source from Database Explorer: what it asks, what it keeps, and what its approval says.

const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { registerJdbc } = require('../src/db/jdbc-vscode');
const { createSourceContents } = require('../src/db/source-contents');
const { postgresqlRoute } = require('../src/db/postgresql-jdbc');
const h2 = require('../src/db/h2-dialog-adapter');
const cockroach = require('../src/db/cockroach-dialog-adapter');

const jar = path.resolve('approved.jar'), approved = driverClass => ({ jar, sha256: 'a'.repeat(64), size: 1200, driverClass, libraries: [], classpathFingerprint: 'b'.repeat(64) });

/** The commands of the extension over saved sources. `server(password)` answers a connection, `type` is what the user types into each question. */
function extension({ state = [], server = () => {}, type = [], jdbc, report, contents } = {}) {
  const values = new Map(state), kept = new Map(), commands = new Map(), asked = [], approvals = [], said = [], none = () => ({ dispose() {} });
  const vscode = { env: { sessionId: 'run' }, workspace: { isTrusted: true, onDidCloseTextDocument: none, getConfiguration: () => ({ get() {} }) },
    EventEmitter: class { listeners = new Set(); event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
      fire(value) { for (const listener of this.listeners) listener(value); } dispose() { this.listeners.clear(); } },
    TreeItem: class { constructor(label) { this.label = label; } }, ThemeIcon: class {}, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    commands: { registerCommand(name, run) { commands.set(name, run); return none(); }, executeCommand: async (name, ...args) => commands.get(name)?.(...args) },
    window: { registerTreeDataProvider: none, createTreeView: () => ({ visible: true, onDidChangeActiveItem: none, onDidChangeSelection: none, onDidChangeVisibility: none, dispose() {} }),
      async showInputBox({ title, prompt }) { asked.push([title, prompt]); return type.shift(); }, async showWarningMessage(_text, { detail }, answer) { approvals.push(detail); return answer; }, async showErrorMessage(text) { said.push(text); } } };
  const connect = async ({ credential }) => { server(credential); return { connection: credential.url.startsWith('jdbc:h2:') ? { product: 'H2', catalog: 'BOOKS' } : { product: 'PostgreSQL', catalog: 'shop', schema: 'public', version: 'CockroachDB CCL v25' }, objects: [] }; };
  const sources = { run: report ?? connect, async openSession(request) { const catalog = await connect(request); return { catalog, alive: () => true, run: async () => ({ rows: [['CockroachDB CCL v25']] }), close() {} }; }, dispose() {} };
  const context = { subscriptions: [], workspaceState: { get: (key, fallback) => values.get(key) ?? fallback, async update(key, value) { values.set(key, structuredClone(value)); } },
    secrets: { get: async key => kept.get(key), async store(key, value) { kept.set(key, value); }, async delete(key) { kept.delete(key); } } };
  const database = { connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: none, refreshDatabaseExplorer() {} };
  const providers = new Map(), opened = [];
  vscode.workspace.registerTextDocumentContentProvider = (name, provider) => { providers.set(name, provider); return none(); };
  database.openLiveTable = async ({ table, schema }) => opened.push([schema, table]);
  let tree;
  database.attachH2Source = source => { tree = source; };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true, sources, jdbc, contents, getMode: () => 'datagrip', getJavaHome: () => path.resolve('jdk') });
  return { api, asked, approvals, said, kept, values, providers, opened, tree, run: (name, ...args) => commands.get(name)(...args) };
}

test('H2: the saved names survive Disconnect, and a changed source cannot be opened from them', async t => {
  const contents = createSourceContents(), id = randomUUID(), revision = randomUUID(), target = { profileId: id, revision };
  const profile = { id, revision, name: 'Shop', user: 'sa', jar, connectionType: 'remote', host: 'db.example.org', port: 9092,
    database: 'books', approved: approved(h2.driverClass) };
  const own = extension({ contents, type: ['example', 'again'], state: [[h2.storageKey, { version: 1, profiles: [profile] }]],
    report: async () => ({ connection: { product: 'H2', schema: 'PUBLIC' }, objects: [{ name: 'BOOKS', kind: 'BASE TABLE', schema: 'PUBLIC' }] }) });
  t.after(async () => { await own.api.dispose(); await contents.dispose(); });
  const find = () => own.run('rocketbrain.db.searchSavedObjects', { term: 'books' });
  await own.run('rocketbrain.h2.openSaved', target);
  await own.run('rocketbrain.h2.disconnect');
  const [source] = own.tree.getChildren(), [schema] = await own.tree.getChildren(source);
  assert.equal(schema.label, 'PUBLIC');
  const [tables] = schema.children(), [book] = tables.children();
  assert.equal(book.label, 'BOOKS');
  assert.equal(book.description, 'last known');
  const [hit] = await find();
  assert.equal(hit.target.ticket, book.command.arguments[0].ticket);
  const query = decodeURIComponent(hit.preview.split('?')[1]);
  assert.match(await own.providers.get('rocketbrain-search-definition').provideTextDocumentContent({ query }), /Connect/u);
  assert.equal(own.asked.length, 1);
  await own.run(book.command.command, ...book.command.arguments);
  assert.deepEqual(own.opened, [['PUBLIC', 'BOOKS']]);
  await own.run('rocketbrain.h2.disconnect');
  own.values.set(h2.storageKey, { version: 1, profiles: [{ ...profile, revision: randomUUID() }] });
  assert.deepEqual(await find(), []);
  assert.deepEqual(await own.tree.getChildren(source), []);
  await own.run('rocketbrain.db.openJdbcSearchResult', hit.target);
  assert.match(own.said.at(-1), /changed/u);
  assert.equal(own.opened.length, 1);
  assert.equal(own.asked.length, 2);
});

test('a connected H2 profile supports Search Everywhere even with no SQLite provider', async t => {
  const id = randomUUID(), revision = randomUUID(), target = { profileId: id, revision }, requests = [];
  const object = { schema: 'PUBLIC', name: 'ORDERS', kind: 'BASE TABLE', comment: 'private remark' };
  const own = extension({ type: ['example'], state: [[h2.storageKey, { version: 1, profiles: [{ id, revision, name: 'Shop', user: 'sa', jar,
    connectionType: 'remote', host: 'db.example.org', port: 9092, database: 'books', approved: approved(h2.driverClass) }] }]],
    report: async ({ operation }) => {
      requests.push(operation);
      return operation === 'catalog' ? { connection: { product: 'H2', catalog: 'BOOKS', schema: 'PUBLIC' },
        objects: [...Array.from({ length: 4999 }, (_, i) => ({ ...object, name: `PREORDERS_${i}` })), object] } :
        { columns: [{ name: 'ID', typeName: 'INTEGER' }] };
    } });
  t.after(() => own.api.dispose());
  const find = () => own.run('rocketbrain.db.searchSavedObjects', { term: 'orders' });
  assert.deepEqual(await find(), []);
  assert.deepEqual(own.asked, []);
  await own.run('rocketbrain.h2.openSaved', target);
  const hits = await find(), [item] = hits;
  assert.equal(hits.length, 120);
  assert.equal(item.target.objectIndex, 4999);
  assert.deepEqual([item.name, item.kind, item.schema, item.source], ['ORDERS', 'table', 'PUBLIC', 'Shop']);
  assert.doesNotMatch(decodeURIComponent(item.preview), /db\.example|private remark|approved\.jar/u);
  assert.deepEqual(requests, ['catalog']);
  const query = decodeURIComponent(item.preview.split('?')[1]);
  const preview = token => own.providers.get('rocketbrain-search-definition').provideTextDocumentContent({ query }, token);
  await preview({ isCancellationRequested: true });
  assert.match(await preview(), /create table PUBLIC\.ORDERS\s+\(\s+ID INTEGER/u);
  assert.deepEqual(requests, ['catalog', 'describe']);
  await own.run('rocketbrain.db.openJdbcSearchResult', item.target);
  assert.deepEqual(own.opened, [['PUBLIC', 'ORDERS']]);
  await own.run('rocketbrain.h2.disconnect');
  assert.deepEqual(await find(), []);
  assert.match(await preview(), /changed/u);
  await own.run('rocketbrain.db.openJdbcSearchResult', item.target);
  assert.match(own.said.at(-1), /changed/u);
  assert.equal(own.opened.length, 1);
  assert.equal(own.asked.length, 1);
});

test('a kept password connects without a question, and one that the server refuses is asked for again', async () => {
  const id = randomUUID(), revision = randomUUID(), passwords = [], target = { profileId: id, revision };
  let right = 'first';
  const own = extension({ type: ['first', 'wrong', 'second'], state: [
    [h2.storageKey, { version: 1, profiles: [{ id, revision, name: 'Shop', user: 'sa', jar, connectionType: 'remote', host: 'db.example.org', port: 9092, database: 'books', approved: approved(h2.driverClass) }] }],
    ['rocketbrain.h2.passwords.v1', { version: 1, scope: randomUUID(), saved: [], policies: { [id]: 'forever' } }]],
  server({ password }) { passwords.push(password); if (password !== right) throw Object.assign(Error('[28000] Wrong user name or password'), { sqlState: '28000' }); } });
  try {
    assert.ok(await own.run('rocketbrain.h2.openSaved', target));
    assert.match(own.asked[0][0], /^H2 Password · Shop$/u); assert.match(own.asked[0][1], /saved in the secret storage/u);
    assert.match(own.approvals[0], /db\.example\.org/u); assert.match(own.approvals[0], /not encrypted/u);
    await own.run('rocketbrain.h2.disconnect');
    assert.ok(await own.run('rocketbrain.h2.openSaved', target));
    assert.equal(own.asked.length, 1, 'the kept password was taken');
    await own.run('rocketbrain.h2.disconnect'); right = 'second';
    assert.ok(await own.run('rocketbrain.h2.openSaved', target));
    assert.deepEqual(passwords, ['first', 'first', 'first', 'wrong', 'second']);
    assert.match(own.asked[1][1], /did not take/u);
    assert.deepEqual([...own.kept.values()].map(value => JSON.parse(value)[1]), ['second']);
    assert.equal(JSON.stringify([...own.values]).includes('second'), false, 'no password beside the profile');
    assert.deepEqual(own.said, []);
  } finally { await own.api.dispose(); }
});

test('a PostgreSQL source keeps its password over a new name, another database and a copy, also while the server refuses it', async () => {
  const id = randomUUID(), values = new Map([['rocketbrain.jdbc.profiles.v1', { version: 2, profiles: [{ id, name: 'Shop', user: 'reader', selectedVersion: id,
    versions: [{ id, name: 'Driver', jar, driverClass: 'org.postgresql.Driver', sha256: 'b'.repeat(64), size: 1024, libraries: [] }],
    postgresql: { host: '127.0.0.1', port: 5432, database: 'shop', schema: 'public', tls: 'loopback' } }] }]]);
  const kept = new Map(), sent = [], none = { dispose() {} }, plans = new Map();
  let right = 'first';
  const check = password => { sent.push(password); if (password !== right) throw Object.assign(Error('[28P01] FATAL: password authentication failed'), { sqlState: '28P01' }); };
  const api = registerJdbc({ env: { sessionId: 'run' }, workspace: { isTrusted: true, getConfiguration: () => ({ get: () => null }), registerTextDocumentContentProvider: () => none },
    commands: { registerCommand: () => none, executeCommand: async () => undefined }, window: { showWarningMessage: async () => 'Approve Exact JARs' }, ProgressLocation: {}, TreeItemCollapsibleState: {}, ThemeIcon: class {}, TreeItem: class {} },
  { workspaceState: { get: (key, fallback) => structuredClone(values.get(key)) ?? fallback, async update(key, value) { values.set(key, structuredClone(value)); } },
    secrets: { get: async key => kept.get(key), async store(key, value) { kept.set(key, value); }, async delete(key) { kept.delete(key); } }, subscriptions: [] },
  { attachJdbcSource() {}, refreshDatabaseExplorer() {} });
  Object.assign(api, {
    async prepare(plan) { const made = randomUUID(); plans.set(made, plan); return { ...plan, id: made, classpathFingerprint: 'a'.repeat(64), sha256: 'b'.repeat(64), libraries: [] }; },
    async testPrepared(_id, { password }) { check(password); return { connection: { catalog: 'shop', version: '17' } }; },
    async save(made) { const plan = plans.get(made), row = structuredClone(values.get('rocketbrain.jdbc.profiles.v1').profiles[0]), stored = { ...row, id: made, name: plan.name, postgresql: plan.postgresql };
      values.get('rocketbrain.jdbc.profiles.v1').profiles.push(stored); return stored; },
    async open(_id, { password }) { check(password); return { connection: { product: 'PostgreSQL' } }; } });
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} }, row = () => api.dialogAdapter.list().find(item => item.id === id);
  const apply = async (edit, more) => { const dialog = createDataSourceDialogSession(manager, { jdbcAdapter: api.dialogAdapter, selectedId: id });
    await edit(dialog); return dialog.dispatch({ action: 'apply', ...more }); };
  const open = () => api.dialogAdapter.openSaved({ id, revision: row().revision });
  let state = await apply(dialog => dialog.dispatch({ action: 'passwordPolicy', value: 'forever' }));
  assert.deepEqual([state.problem, row().passwordPolicy, row().hasSavedPassword], [null, 'forever', false], 'Apply works before there is a password');
  await assert.rejects(open(), { passwordNeeded: true });
  await api.dialogAdapter.openSaved({ id, revision: row().revision, password: 'first' });
  const original = [...kept.values()];
  assert.equal(original.length, 1);
  assert.deepEqual(sent, ['first']);
  right = 'second';
  await assert.rejects(open(), { sqlState: '28P01' });
  sent.length = 0;
  state = await apply(dialog => dialog.dispatch({ action: 'edit', values: { name: 'Library', database: 'My-Library', schema: 'Big Books' } }));
  assert.deepEqual([state.problem, row().profile.name, row().hasSavedPassword, [...kept.values()], sent], [null, 'Library', true, original, []]);
  await assert.rejects(open(), { passwordNeeded: true });
  assert.deepEqual(sent, [], 'a refused password is not sent again');
  right = 'first';
  await api.dialogAdapter.test({ profile: row().profile });
  assert.ok(await open(), 'the server took it in a test');
  state = await apply(dialog => dialog.dispatch({ action: 'duplicate' }));
  assert.equal(state.problem, null);
  assert.deepEqual([...kept.values()], [...original, ...original]);
  assert.equal(state.selected.passwordPolicy, 'forever');
  state = await apply(dialog => dialog.dispatch({ action: 'edit', values: { port: 5433 } }));
  assert.deepEqual([state.problem, row().passwordPolicy, row().hasSavedPassword, kept.size], [null, 'forever', false, 1], 'another server never gets it');
  api.dispose();
});

test('the approval of a CockroachDB cluster says what its TLS mode protects', async () => {
  for (const [mode, ca, words] of [['disable', undefined, /not encrypted.*db\.example\.org/su], ['require', undefined, /not checked/u], ['verify-full', path.resolve('missing-root.pem')]]) {
    const id = randomUUID(), revision = randomUUID();
    const own = extension({ state: [[cockroach.storageKey, { version: 1, profiles: [{ id, revision, name: 'Shop', user: 'root', jar, connectionType: 'default', host: 'db.example.org', port: 26257, database: 'shop', schema: 'public',
      tlsMode: mode, ...ca && { ca, caSha256: 'c'.repeat(64) }, authMode: 'no-auth', approved: approved('org.postgresql.Driver') }] }]] });
    try {
      await own.run('rocketbrain.cockroach.openSaved', { profileId: id, revision });
      // The CA file is read before the question, and there is none here.
      if (ca) assert.match(own.said[0], /CA/u); else { assert.match(own.approvals[0], words, mode); assert.doesNotMatch(own.approvals[0], /loopback/u, mode); assert.deepEqual(own.said, []); }
      assert.deepEqual(own.asked, []);
    } finally { await own.api.dispose(); }
  }
});

test('New Data Source from URL keeps the options of a PostgreSQL address', async () => {
  const dialogAdapter = { list: () => [], normalize: profile => postgresqlRoute({ ...profile, tls: profile.postgresqlTls, jdbcUrl: profile.connectionType === 'url-only' ? profile.jdbcUrl : undefined }), async test() {}, async save() {}, async remove() {} };
  const own = extension({ jdbc: { dialogAdapter } }), open = url => own.run('rocketbrain.connections.dialogOpen', { engine: 'PostgreSQL', url });
  try {
    const { selected } = await open('postgres://sam@db.example.org/My%20Shop?sslmode=require&ApplicationName=Shop');
    assert.deepEqual([selected.profile.connectionType, selected.profile.host, selected.profile.port, selected.profile.database, selected.profile.user, selected.profile.postgresqlTls, selected.profile.name],
      ['url-only', 'db.example.org', 5432, 'My Shop', 'sam', 'require', 'My Shop@db.example.org']);
    assert.match(selected.profile.jdbcUrl, /ApplicationName=Shop/u);
    assert.equal(await open('postgres://db.example.org/shop?loggerFile=x'), undefined);
    assert.match(own.said[0], /loggerFile/u);
  } finally { await own.api.dispose(); }
});
