'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');
const { WORKSPACE } = require('../scripts/integration-db-runtime');
const { contextOf, listNames } = require('../src/db/object-source');
const { registerSchemaCatalog } = require('../src/db/schema-catalog-vscode');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');

class EventEmitter {
  constructor() { this.handlers = new Set(); this.event = handler => {
    this.handlers.add(handler); return { dispose: () => this.handlers.delete(handler) };
  }; }
  fire() { for (const handler of this.handlers) handler(); }
  dispose() { this.handlers.clear(); }
}

async function main() {
  const config = JSON.parse(process.env.ROCKETBRAIN_TEST_MYSQL_JSON || 'null');
  const configPath = path.resolve(process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG || '.');
  const ownerDir = path.dirname(configPath);
  const ownerRoot = path.join(WORKSPACE, 'research', 'implementation', 'db-instances');
  if (!config || config.host !== '127.0.0.1' || config.database !== 'rocketbrain_fixture' ||
      !Number.isInteger(config.port) || path.dirname(ownerDir) !== ownerRoot ||
      path.basename(configPath) !== 'connection.json') {
    throw Error('Use a disposable Rocketbrain MySQL or MariaDB fixture.');
  }
  const owner = JSON.parse(fs.readFileSync(path.join(ownerDir, 'owner.json'), 'utf8'));
  const savedConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.ok(['RocketbrainDisposableOracleMysqlFixture-v1',
    'RocketbrainDisposableMariaDbFixture-v1'].includes(owner.kind));
  assert.equal(owner.id, path.basename(ownerDir));
  assert.deepEqual(savedConfig, config);
  const connection = await mysql.createConnection({ ...config, rowsAsArray: true });
  const storage = new Map(), commands = new Map();
  const context = { workspaceState: {
    get: key => storage.get(key), async update(key, value) { storage.set(key, structuredClone(value)); }
  } };
  const vscode = { EventEmitter, TreeItem: class {}, TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    workspace: { isTrusted: true }, window: {
      registerTreeDataProvider() { return { dispose() {} }; },
      async showErrorMessage(message) { throw Error(message); }
    }, commands: { registerCommand(name, action) { commands.set(name, action);
      return { dispose() { commands.delete(name); } }; } } };
  const query = async (sql, params = []) => {
    const [rows, fields] = await connection.query(sql, params);
    return { rows, columns: fields.map(field => field.name) };
  };
  const observed = await contextOf(query);
  const profile = { id: '11111111-1111-4111-8111-111111111111', name: 'Disposable source',
    provider: observed.dialect, host: config.host, port: config.port, user: config.user,
    database: config.database, group: '', color: 'none', tls: { mode: 'disabled' }, ssh: null };
  const saved = { id: profile.id, profile, revision: 1, hasSavedPassword: false };
  const database = { liveCatalogIdentity: () => ({ connection: 'owned-fixture', epoch: 1,
    database: config.database }), activeConnectionProfile: () => profile,
  onDidChangeDatabase: () => ({ dispose() {} }) };
  let listedObjects = 0;
  const objectSources = { async listSchemas({ after = '' } = {}) {
    return { ...observed, ...await listNames(query, observed, { kind: 'schema', after }) };
  }, async listObjects() { listedObjects++; return { items: [], next: null }; } };
  const catalog = registerSchemaCatalog(context, vscode, { database, objectSources });
  const manager = { list: () => [structuredClone(saved)], async test() {
    return { database: config.database, serverVersion: observed.version };
  }, async save() { throw Error('Schema selection must not save the connection profile.'); },
  async remove() { throw Error('Schema selection must not remove the connection profile.'); } };
  const peer = 'rocketbrain_related';
  try {
    let dialog = createDataSourceDialogSession(manager, { selectedId: profile.id, schemaCatalog: catalog, database });
    let state = await dialog.dispatch({ action: 'tab', value: 'Schemas' });
    assert.equal(state.schemaSelection.available, true);
    assert.ok(state.schemaSelection.names.includes(config.database));
    assert.ok(state.schemaSelection.names.includes(peer));
    assert.deepEqual(state.schemaSelection.selected, [config.database]);
    state = await dialog.dispatch({ action: 'schemaSelect', name: peer, checked: true });
    assert.equal(state.schemaSelection.dirty, true);
    assert.deepEqual(catalog.selection().schemas, [config.database]);
    await dialog.dispatch({ action: 'test' });
    assert.deepEqual(catalog.selection().schemas, [config.database]);
    await dialog.dispatch({ action: 'cancel' });
    assert.deepEqual(catalog.selection().schemas, [config.database]);

    dialog = createDataSourceDialogSession(manager, { selectedId: profile.id, schemaCatalog: catalog, database });
    await dialog.dispatch({ action: 'tab', value: 'Schemas' });
    await dialog.dispatch({ action: 'schemaSelect', name: peer, checked: true });
    state = await dialog.dispatch({ action: 'apply' });
    assert.equal(state.problem, null);
    assert.deepEqual(catalog.selection().schemas, [config.database, peer]);
    assert.equal(listedObjects, 0);
    await dialog.dispatch({ action: 'cancel' });
    console.log(JSON.stringify({ engine: observed.dialect, source: config.database,
      selectedSchemas: catalog.selection().schemas, serverVisible: true, profileSaved: false }));
  } finally {
    catalog.dispose();
    await connection.end();
  }
}

main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
