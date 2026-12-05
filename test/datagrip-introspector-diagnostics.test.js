'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { diagnosticFiles, writeIntrospectorFiles } = require('../src/db/introspector-diagnostics');
const { commands, createDatabaseExplorerActions } = require('../src/db/database-explorer-actions-vscode');
const { normalizeProfile } = require('../src/db/connection-profiles');
const manifest = require('../package.json');

const profile = { id: 'saved', name: 'Review DB', provider: 'mariadb', database: 'app',
  host: 'secret-host.example', user: 'secret-user', password: 'secret-password',
  url: 'jdbc:mariadb://secret-host.example/app' };

test('Introspector files serialize a bounded live model and omit connection secrets', async () => {
  const files = diagnosticFiles({ profile, database: 'app',
    capturedAt: new Date('2026-12-05T01:02:03Z'), refresh: { staleObjects: [{ name: 'old' }] },
    schema: [{ kind: 'table', name: 'a<&"b', columns: [{ name: 'id', type: 'INT', nullable: false }] },
      { kind: 'view', name: 'v', columns: [{ name: 'caption', type: 'VARCHAR(255)', nullable: true }] }] });
  assert.deepEqual(Object.keys(files), ['dataSource.txt', 'introspector.txt', 'model.xml']);
  assert.match(files['dataSource.txt'], /provider=mariadb/u);
  assert.match(files['introspector.txt'], /tables=1\nviews=1\ncolumns=2\nstaleObjects=1/u);
  assert.match(files['model.xml'], /<table name="a&lt;&amp;&quot;b">/u);
  assert.match(files['model.xml'], /<column name="id" type="INT" nullable="false"\/>/u);
  for (const content of Object.values(files)) {
    assert.doesNotMatch(content, /secret-host|secret-user|secret-password|jdbc:mariadb/u);
  }
  assert.throws(() => diagnosticFiles({ profile: { ...profile, provider: 'oracle' }, database: 'app', schema: [] }),
    /MySQL or MariaDB/u);
  const legacy = diagnosticFiles({ profile: { ...profile, provider: undefined }, dialect: 'mariadb',
    database: 'app', schema: [] });
  assert.match(legacy['dataSource.txt'], /provider=mariadb/u);
  const persisted = normalizeProfile({ name: 'Saved MariaDB', provider: 'mariadb', host: '127.0.0.1',
    port: 3306, user: 'reader', database: 'app', tls: { mode: 'disabled' } });
  assert.equal(persisted.engine, undefined);
  assert.match(diagnosticFiles({ profile: persisted, database: 'app', schema: [] })['model.xml'],
    /provider="mariadb"/u);
});

test('large catalogs record the output cap instead of expanding every column', () => {
  const columns = Array.from({ length: 1000 }, (_, index) => ({ name: `column_${index}`, type: 'VARCHAR(255)' }));
  const schema = Array.from({ length: 21 }, (_, index) =>
    ({ kind: 'table', name: `table_${index}`, columns }));
  const files = diagnosticFiles({ profile, database: 'app', schema });
  assert.match(files['introspector.txt'], /columns=20000/u);
  assert.match(files['introspector.txt'], /truncatedColumns=true/u);
  assert.equal(files['model.xml'].match(/<column /gu)?.length, 20000);
});

test('Introspector diagnostics use the selected active source, clean stale output, and offer the folder', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-introspector-test-'));
  const storage = path.join(root, 'storage');
  const row = { id: profile.id, revision: 2, profile };
  const item = { kind: 'profile', profileId: profile.id, profileRevision: 2, profileDatabase: 'app' };
  const state = { epoch: 4, answer: 'Open Directory', catalog: true };
  const calls = [];
  const vscode = { workspace: { isTrusted: true }, Uri: { file: file => ({ fsPath: file }) },
    commands: { async executeCommand(command, ...args) { calls.push([command, ...args]); } },
    window: { async showInformationMessage(message, action) {
      calls.push(['notice', message, action]); return state.answer;
    } } };
  const database = { liveCatalogIdentity: () => state.catalog ?
    { connection: 'same-session', epoch: state.epoch, database: 'app' } : null,
  liveCatalogSnapshot: () => state.catalog ? { refresh: { staleObjects: [] } } : null,
  activeConnectionProfile: () => state.catalog ? profile : null,
  schema: () => {
    if (state.shiftOnSchema) state.epoch++;
    return [{ kind: 'table', name: 'orders', columns: [{ name: 'id', type: 'INT' }] }];
  } };
  const actions = createDatabaseExplorerActions(vscode,
    { database, dbConnections: { list: () => [row] }, diagnosticsStorage: storage });
  try {
    assert.ok(manifest.contributes.commands.some(entry => entry.command === commands.generateIntrospectorDiagnostics));
    assert.ok(manifest.contributes.menus['rocketbrain.db.explorer.diagnosticsMenu'].some(entry =>
      entry.command === commands.generateIntrospectorDiagnostics));
    const created = await actions.generateIntrospectorDiagnostics(item);
    assert.equal(created.state, 'created');
    assert.deepEqual((await fs.readdir(created.directory)).sort(),
      ['dataSource.txt', 'introspector.txt', 'model.xml']);
    assert.match(await fs.readFile(path.join(created.directory, 'model.xml'), 'utf8'), /provider="mariadb"/u);
    assert.deepEqual(calls.map(entry => entry[0]), ['notice', 'revealFileInOS']);
    assert.equal(calls[1][1].fsPath, created.directory);
    state.shiftOnSchema = true;
    await assert.rejects(actions.generateIntrospectorDiagnostics(item), /data source changed/u);
    state.shiftOnSchema = false;
    assert.equal((await fs.readdir(storage)).length, 1);
    state.catalog = false;
    await assert.rejects(actions.generateIntrospectorDiagnostics(item), /disconnected/u);
    assert.equal((await fs.readdir(storage)).length, 1);
    let checked = 0;
    await assert.rejects(writeIntrospectorFiles(storage,
      diagnosticFiles({ profile, database: 'app', schema: [] }), () => {
        if (++checked > 3) throw Error('Changed while writing');
      }), /Changed while writing/u);
    assert.equal((await fs.readdir(storage)).length, 1);
  } finally {
    if (path.dirname(root) !== path.resolve(os.tmpdir()) ||
        !path.basename(root).startsWith('rocketbrain-introspector-test-')) {
      throw Error('Unexpected test output directory.');
    }
    await fs.rm(root, { recursive: true, force: true });
  }
});
