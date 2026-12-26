'use strict';

// The record of a project with entries of a later version: they take nothing away from the others, and stay in the record.

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createDataGripProjectProfileState } = require('../src/db/datagrip-project-profile-state');
const { reportUnreadableSources } = require('../src/db/project-profile-recovery-vscode');
const { createConnectionProfiles, normalizeProfile } = require('../src/db/connection-profiles');
const { createJdbcProfiles } = require('../src/db/jdbc-profiles');
const { createSqlServerDialogAdapter } = require('../src/db/sqlserver-dialog-adapter');
const { h2Source, h2Sources, jar, memory, postgresSource, secretsOf } = require('./support/source-kit');

const keyOf = engine => `rocketbrain.${engine}.profiles.v1`;
async function project(t) {
  const storageDirectory = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-later-version-'))), workspace = memory();
  t.after(() => fs.rm(storageDirectory, { recursive: true, force: true }));
  const open = () => createDataGripProjectProfileState({ storageDirectory, workspaceState: workspace.state, projectRoot: null });
  const { recordPath } = await open();
  const read = async () => JSON.parse(await fs.readFile(recordPath, 'utf8')).values;
  /** Changes the record the way another version would write it. */
  const write = async change => { const record = JSON.parse(await fs.readFile(recordPath, 'utf8')); change(record.values); await fs.writeFile(recordPath, JSON.stringify(record)); };
  return { open, read, write, recordPath };
}
const approvedBy = (file, driverClass) => ({ jar: file, sha256: 'a'.repeat(64), size: 1000, driverClass, classpathFingerprint: 'b'.repeat(64), libraries: [] });
const mysqlEntry = (name, more) => ({ profile: { ...normalizeProfile({ id: randomUUID(), name, host: '127.0.0.1', port: 3306, user: 'dev', database: 'app', tls: { mode: 'disabled' } }), ...more }, revision: 1, passwordPolicy: 'never', rememberPassword: false, verifiedAt: null, observed: null });

test('a source of a later version closes no other one, and is still there after each change of its list', async t => {
  const at = await project(t), first = h2Sources({ profiles: { state: await at.open(), values: new Map() } });
  await first.adapter.save({ profile: h2Source({ name: 'Ours' }) });
  const server = { id: randomUUID(), revision: randomUUID(), name: 'Later server', host: 'localhost', port: 1433, instance: '', database: 'shop', user: 'sa', jar, connectionType: 'cluster', approved: approvedBy(jar, 'com.microsoft.sqlserver.jdbc.SQLServerDriver') };
  const later = {
    [keyOf('h2')]: { ...h2Source({ name: 'Later H2', connectionType: 'cluster' }), revision: randomUUID(), approved: approvedBy(jar, 'org.h2.Driver') },
    [keyOf('hsqldb')]: { ...h2Source({ name: 'Later HSQLDB' }), jar, connectionType: 'cluster', revision: randomUUID(), approved: approvedBy(jar, 'org.hsqldb.jdbc.JDBCDriver') },
    [keyOf('sqlserver')]: server, [keyOf('jdbc')]: postgresSource({ name: 'Later PostgreSQL', postgresql: { host: '127.0.0.1', port: 5432, database: 'shop', schema: 'public', tls: 'later' } }),
    'rocketbrain.jdbc.sources.v1': { id: randomUUID(), revision: randomUUID(), name: 'Later own', kind: 'later' }
  };
  const near = postgresSource({ name: 'Near' }), log = { key: 'source:' + randomUUID(), scope: 'c'.repeat(64), level: 'LATER', captureSummary: false }, mysql = mysqlEntry('Later MySQL', { port: 'socket' });
  await at.write(values => {
    for (const [key, entry] of Object.entries(later)) {
      const name = key.endsWith('sources.v1') ? 'sources' : 'profiles';
      values[key] = { version: key === keyOf('jdbc') ? 2 : 1, [name]: [entry, ...(values[key]?.[name] ?? [])] };
    }
    values[keyOf('jdbc')].profiles.push(near);
    values[keyOf('database')] = [mysql, mysqlEntry('Our MySQL')];
    values['rocketbrain.jdbc.logSettings.v1'] = { version: 1, entries: [log] };
    values[keyOf('later')] = { version: 4, profiles: [{ id: randomUUID(), name: 'Later engine' }] };
  });
  const state = await at.open(), ours = h2Sources({ profiles: { state, values: new Map() } });
  assert.deepEqual([...state.unreadable].sort(), ['Later H2', 'Later HSQLDB', 'Later MySQL', 'Later PostgreSQL', 'Later engine', 'Later own', 'Later server']);
  assert.deepEqual(ours.adapter.list().map(row => row.profile.name), ['Ours']);
  await ours.adapter.save({ profile: h2Source({ name: 'Another' }) });
  const drivers = createJdbcProfiles({ state, isTrusted: () => true, getJavaHome: () => 'java' }), [item] = drivers.list();
  await drivers.updatePostgreSql(item.id, { name: 'Nearer', user: item.user, postgresql: item.postgresql, expectedRevision: JSON.stringify([item.name, item.user, item.postgresql, item.selectedVersion]) });
  const manager = createConnectionProfiles({ state, secrets: secretsOf(new Map()), isTrusted: () => true, connect: async () => {}, disconnect: async () => {} }), [own] = manager.list();
  assert.deepEqual(manager.list().map(row => row.profile.name), ['Our MySQL']);
  await manager.remove({ id: own.id, expectedRevision: own.revision }); await manager.dispose();
  const values = await at.read(), names = key => (values[key].profiles ?? values[key]).map(entry => entry.name ?? entry.profile.name).sort();
  assert.deepEqual([names(keyOf('h2')), names(keyOf('jdbc')), names(keyOf('database'))], [['Another', 'Later H2', 'Ours'], ['Later PostgreSQL', 'Nearer'], ['Later MySQL']]);
  for (const [key, entry] of Object.entries(later)) assert.deepEqual((values[key].profiles ?? values[key].sources).find(({ id }) => id === entry.id), JSON.parse(JSON.stringify(entry)), key);
  assert.deepEqual([values[keyOf('database')], values['rocketbrain.jdbc.logSettings.v1'].entries, values[keyOf('later')].profiles[0].name], [[mysql], [log], 'Later engine']);
  assert.equal((await at.open()).unreadable.length, 7);
});

test('a source that is made anew under the id of one that cannot be read takes its place', async t => {
  const at = await project(t), id = randomUUID();
  await at.write(values => { values[keyOf('h2')] = { version: 1, profiles: [{ ...h2Source({ id, name: 'Later', connectionType: 'cluster' }), revision: randomUUID() }] }; });
  await h2Sources({ profiles: { state: await at.open(), values: new Map() } }).adapter.save({ profile: h2Source({ id, name: 'Imported' }) });
  assert.deepEqual([(await at.read())[keyOf('h2')].profiles.map(entry => entry.name), (await at.open()).unreadable], [['Imported'], []]);
});

test('a SQL Server source whose driver was chosen through a link counts as readable', async t => {
  const at = await project(t), target = path.resolve('drivers', 'mssql.jar'), id = randomUUID();
  await at.write(values => { values[keyOf('sqlserver')] = { version: 1, profiles: [{ id, revision: randomUUID(), name: 'Shop', host: 'localhost', port: 1433, instance: '', database: 'shop', user: 'sa', jar, connectionType: 'default',
    approved: approvedBy(target, 'com.microsoft.sqlserver.jdbc.SQLServerDriver') }] }; });
  const state = await at.open(), adapter = createSqlServerDialogAdapter({ state, isTrusted: () => true });
  assert.deepEqual([state.unreadable, adapter.list().map(row => row.id)], [[], [id]]);
});

test('the notice names the sources and opens the record', async t => {
  const at = await project(t), said = [], opened = [];
  const vscode = { Uri: { file: fsPath => ({ fsPath }) }, commands: { async executeCommand(id, uri) { opened.push([id, uri.fsPath]); } }, window: { async showWarningMessage(text, ...actions) { said.push([text, ...actions]); return actions[0]; } } };
  const output = { appendLine() {}, show() {} };
  reportUnreadableSources(vscode, output, { unreadable: ['A', 'B', 'C', 'D', 'E'], recordPath: at.recordPath });
  for (let tries = 0; !opened.length && tries < 200; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.match(said[0][0], /A, B, C and 2 more/u);
  assert.deepEqual([said[0].slice(1), opened], [['Review Data Source Record'], [['vscode.open', at.recordPath]]]);
});
