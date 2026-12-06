'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');

const keys = {
  postgresql: 'jdbcAdapter', sqlserver: 'sqlServerAdapter',
  oracle: 'oracleAdapter', clickhouse: 'clickhouseAdapter'
};

function fixture(engine, { replaceId = false } = {}) {
  const saved = new Map(), operations = [];
  const manager = {
    list: () => [], async test() { throw Error('Unexpected MySQL test'); },
    async save() { throw Error('Unexpected MySQL save'); },
    async remove() { throw Error('Unexpected MySQL remove'); }
  };
  const adapter = {
    list: () => [...saved.values()].map(row => structuredClone(row)),
    normalize: profile => structuredClone(profile),
    async test({ profile, password }) {
      operations.push({ action: 'test', id: profile.id, password });
      return { database: 'catalog', serverVersion: '1' };
    },
    async save({ profile, password }) {
      operations.push({ action: 'save', id: profile.id, password });
      const id = replaceId ? '00000000-0000-4000-a000-000000000158' : profile.id;
      const row = { id, engine, profile: { ...structuredClone(profile), id }, revision: 'saved-revision' };
      saved.set(id, row);
      return structuredClone(row);
    },
    async remove() { throw Error('Unexpected remove'); }
  };
  const options = { engine, [keys[engine]]: adapter };
  return { manager, adapter, saved, operations, options };
}

test('Test and Cancel leave the four provider drafts unsaved and disconnected', async () => {
  for (const engine of Object.keys(keys)) {
    const f = fixture(engine), calls = [];
    const dialog = createDataSourceDialogSession(f.manager, { ...f.options,
      connectSaved: async target => calls.push(target) });
    const id = dialog.snapshot().selectedId;
    const checked = await dialog.dispatch({ action: 'test', password: 'test-only-secret' });
    assert.equal(checked.selected.test.ok, true, engine);
    assert.equal(f.saved.size, 0, engine);
    assert.deepEqual(calls, [], engine);
    assert.deepEqual(await dialog.dispatch({ action: 'cancel' }), { closed: true, applied: false });
    assert.equal(f.saved.size, 0, engine);
    assert.equal(f.operations[0].id, id);
  }
});

test('Apply saves then connects and loads the selected provider catalog', async () => {
  for (const engine of Object.keys(keys)) {
    const f = fixture(engine), calls = [];
    const dialog = createDataSourceDialogSession(f.manager, { ...f.options,
      async connectSaved(target) {
        assert.equal(f.saved.has(target.id), true, engine);
        calls.push(target);
        return { objects: [{ name: 'orders' }] };
      } });
    const id = dialog.snapshot().selectedId;
    const result = await dialog.dispatch({ action: 'apply',
      credentialsById: { [id]: { password: 'temporary-secret' } } });
    assert.equal(result.problem, null, engine);
    assert.equal(result.lastApply.applied, 1, engine);
    assert.equal(result.lastApply.connected, true, engine);
    assert.equal(result.pendingConnection, null, engine);
    assert.equal(result.actions.apply, false, engine);
    assert.equal(calls.length, 1, engine);
    assert.equal(calls[0].credential.password, 'temporary-secret', engine);
    assert.equal(JSON.stringify(result).includes('temporary-secret'), false, engine);
    await dialog.dispatch({ action: 'ok' });
    assert.equal(calls.length, 1, 'unchanged OK does not connect again');
  }
});

test('connection failure keeps a saved PostgreSQL source open for credential retry', async () => {
  const f = fixture('postgresql', { replaceId: true });
  let attempts = 0;
  const dialog = createDataSourceDialogSession(f.manager, { ...f.options,
    async connectSaved({ id, revision, credential }) {
      attempts++;
      assert.equal(id, '00000000-0000-4000-a000-000000000158');
      assert.equal(revision, 'saved-revision');
      assert.equal(credential.password, attempts === 1 ? 'expired' : 'replacement');
      if (attempts === 1) throw Object.assign(Error('Connection failed; check the password.'),
        { code: 'ROCKETBRAIN_DIALOG' });
    } });
  const draftId = dialog.snapshot().selectedId;
  const failed = await dialog.dispatch({ action: 'ok',
    credentialsById: { [draftId]: { password: 'expired' } } });
  assert.equal(failed.lastApply.applied, 1);
  assert.equal(failed.lastApply.connectionFailed, true);
  assert.equal(failed.pendingConnection.draftId, draftId);
  assert.equal(failed.pendingConnection.id, '00000000-0000-4000-a000-000000000158');
  assert.equal(failed.actions.apply, true);
  assert.match(failed.problem.message, /check the password/);
  assert.equal(JSON.stringify(failed).includes('expired'), false);
  assert.equal(f.operations.filter(row => row.action === 'save').length, 1);
  const recovered = await dialog.dispatch({ action: 'ok', credentialsById: {
    [failed.pendingConnection.id]: { password: 'replacement' }
  } });
  assert.deepEqual(recovered, { closed: true, applied: true });
  assert.equal(attempts, 2);
  assert.equal(f.operations.filter(row => row.action === 'save').length, 1);
});

test('a changed saved revision blocks automatic connection retry', async () => {
  const f = fixture('oracle');
  let calls = 0;
  const dialog = createDataSourceDialogSession(f.manager, { ...f.options,
    async connectSaved() { calls++; throw Object.assign(Error('Temporary connection failure.'),
      { code: 'ROCKETBRAIN_DIALOG' }); } });
  const id = dialog.snapshot().selectedId;
  const first = await dialog.dispatch({ action: 'apply', credentialsById: { [id]: { password: 'secret' } } });
  assert.equal(first.pendingConnection.id, id);
  f.saved.get(id).revision = 'changed-revision';
  const stale = await dialog.dispatch({ action: 'apply', credentialsById: { [id]: { password: 'secret' } } });
  assert.match(stale.problem.message, /changed before connecting/);
  assert.equal(calls, 1);
  assert.equal(stale.pendingConnection.id, id);
  assert.equal(JSON.stringify(stale).includes('secret'), false);
});

test('central command bridge connects a saved PostgreSQL source after Apply', async () => {
  const f = fixture('postgresql'), commands = new Map(), state = new Map(), calls = [];
  const noOp = () => ({ dispose() {} });
  let current = null;
  const vscode = {
    workspace: { isTrusted: true }, env: { clipboard: { readText: async () => '' } },
    EventEmitter: class { event = noOp; fire() {} dispose() {} },
    TreeItemCollapsibleState: { Expanded: 2, Collapsed: 1, None: 0 },
    commands: { registerCommand(id, handler) { commands.set(id, handler); return noOp(); },
      executeCommand(id, ...args) { return commands.get(id)?.(...args); } },
    window: { registerTreeDataProvider: noOp,
      showErrorMessage(message) { assert.fail(message); } }
  };
  const context = { subscriptions: [], workspaceState: {
    get: (key, fallback) => state.get(key) ?? fallback,
    async update(key, value) { state.set(key, structuredClone(value)); }
  }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() { assert.fail('MySQL should not connect'); },
    disconnectMysql() {}, activeConnectionProfile: () => null,
    onDidChangeDatabase: noOp, refreshDatabaseExplorer() { calls.push('refresh'); } };
  const jdbc = { dialogAdapter: { ...f.adapter, async openSaved(target) {
    assert.equal(f.saved.has(target.id), true);
    assert.equal(target.revision, 'saved-revision');
    assert.equal(target.password, 'one-use-password');
    calls.push('open'); current = { id: target.id };
    return { objects: [{ name: 'orders' }] };
  } }, active: () => current, supportsPostgreSqlPlans: () => false,
    supportsPostgreSqlMeasurements: () => false, supportsPostgreSqlGrid: () => false };
  const api = registerConnectionProfiles(context, vscode, { database, jdbc });
  try {
    const dialog = await vscode.commands.executeCommand('rocketbrain.connections.dialogOpen',
      { engine: 'postgresql' });
    const result = await vscode.commands.executeCommand('rocketbrain.connections.dialogAction', {
      sessionId: dialog.sessionId, action: 'apply',
      credentialsById: { [dialog.selectedId]: { password: 'one-use-password' } }
    });
    assert.equal(result.lastApply.connected, true);
    assert.equal(result.pendingConnection, null);
    assert.equal(calls.includes('open'), true);
    assert.equal(JSON.stringify(result).includes('one-use-password'), false);
  } finally { await api.dispose(); }
});
