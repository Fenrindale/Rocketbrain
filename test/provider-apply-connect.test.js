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

function mysqlFixture(engine) {
  const saved = new Map(), saves = [];
  const manager = {
    list: () => [...saved.values()].map(row => structuredClone(row)),
    async test({ profile }) { return { database: profile.database, serverVersion: 'fixture' }; },
    async save({ profile }) {
      const row = { id: profile.id, engine, profile: structuredClone(profile), revision: 1 };
      saves.push(row);
      saved.set(row.id, row);
      return structuredClone(row);
    },
    async duplicate({ id, revision, profile }) {
      assert.equal(saved.get(id)?.revision, revision);
      const row = { id: profile.id, engine, profile: structuredClone(profile), revision: 1,
        passwordPolicy: saved.get(id).passwordPolicy, hasAvailablePassword: true };
      saves.push(row);
      saved.set(row.id, row);
      return structuredClone(row);
    },
    async remove() { throw Error('Unexpected remove'); }
  };
  return { manager, saved, saves };
}

test('MySQL and MariaDB Test and Cancel do not save or connect', async () => {
  for (const engine of ['mysql', 'mariadb']) {
    const fixture = mysqlFixture(engine), connections = [];
    const dialog = createDataSourceDialogSession(fixture.manager, { engine,
      connectSaved: async target => connections.push(target) });
    await dialog.dispatch({ action: 'edit', values: { user: 'dev', database: 'app' } });
    const tested = await dialog.dispatch({ action: 'test', password: 'test-only-secret' });
    assert.equal(tested.selected.test.ok, true, engine);
    assert.equal(fixture.saved.size, 0, engine);
    assert.deepEqual(connections, [], engine);
    assert.equal(JSON.stringify(tested).includes('test-only-secret'), false, engine);
    assert.deepEqual(await dialog.dispatch({ action: 'cancel' }), { closed: true, applied: false });
    assert.equal(fixture.saved.size, 0, engine);
  }
});

test('MySQL and MariaDB Apply and OK keep a saved source for one-use credential retry', async () => {
  for (const engine of ['mysql', 'mariadb']) {
    const fixture = mysqlFixture(engine), attempts = [];
    const dialog = createDataSourceDialogSession(fixture.manager, { engine,
      async connectSaved(target) {
        attempts.push(target);
        if (attempts.length === 1) throw Object.assign(Error('Connection failed; check the password.'),
          { code: 'ROCKETBRAIN_DIALOG' });
      } });
    const id = dialog.snapshot().selectedId;
    await dialog.dispatch({ action: 'edit', values: { user: 'dev', database: 'app' } });
    await dialog.dispatch({ action: 'passwordPolicy', value: 'never' });
    const failed = await dialog.dispatch({ action: 'ok',
      credentialsById: { [id]: { password: 'expired-secret' } } });
    assert.equal(failed.lastApply.applied, 1, engine);
    assert.equal(failed.lastApply.connectionFailed, true, engine);
    assert.equal(failed.pendingConnection.id, id, engine);
    assert.equal(failed.actions.apply, true, engine);
    assert.equal(fixture.saves.length, 1, engine);
    assert.equal(fixture.saved.get(id).revision, 1, engine);
    assert.match(failed.problem.message, /check the password/);
    assert.equal(JSON.stringify(failed).includes('expired-secret'), false, engine);
    const recovered = await dialog.dispatch({ action: 'ok',
      credentialsById: { [id]: { password: 'replacement-secret' } } });
    assert.deepEqual(recovered, { closed: true, applied: true }, engine);
    assert.equal(fixture.saves.length, 1, engine);
    assert.equal(attempts.length, 2, engine);
    assert.equal(attempts[0].credential.password, 'expired-secret', engine);
    assert.equal(attempts[1].credential.password, 'replacement-secret', engine);
  }
});

test('MySQL saved revision change rejects a pending connection retry', async () => {
  const fixture = mysqlFixture('mysql'), attempts = [];
  const dialog = createDataSourceDialogSession(fixture.manager, { engine: 'mysql',
    async connectSaved(target) { attempts.push(target); throw Error('Temporary connection failure.'); } });
  const id = dialog.snapshot().selectedId;
  await dialog.dispatch({ action: 'edit', values: { user: 'dev', database: 'app' } });
  await dialog.dispatch({ action: 'passwordPolicy', value: 'never' });
  const failed = await dialog.dispatch({ action: 'apply',
    credentialsById: { [id]: { password: 'one-use-secret' } } });
  assert.equal(failed.pendingConnection.id, id);
  fixture.saved.get(id).revision = 2;
  const stale = await dialog.dispatch({ action: 'apply',
    credentialsById: { [id]: { password: 'one-use-secret' } } });
  assert.match(stale.problem.message, /changed before connecting/);
  assert.equal(fixture.saves.length, 1);
  assert.equal(attempts.length, 1);
  assert.equal(JSON.stringify(stale).includes('one-use-secret'), false);
});

test('MariaDB duplicate Apply connects the copied source and marks its new console', async () => {
  const fixture = mysqlFixture('mariadb'), calls = [];
  const original = { id: 'ca981e42-1445-4cc9-8782-caf40dd92e24',
    name: 'Owned MariaDB', host: '127.0.0.1', port: 3306, user: 'dev', database: 'app',
    provider: 'mariadb', tls: { mode: 'disabled' }, ssh: null };
  fixture.saved.set(original.id, { id: original.id, engine: 'mariadb', profile: original,
    revision: 3, passwordPolicy: 'forSession', hasAvailablePassword: true });
  const dialog = createDataSourceDialogSession(fixture.manager, { selectedId: original.id,
    async connectSaved(target) { calls.push(target); } });
  const duplicate = await dialog.dispatch({ action: 'duplicate' });
  const copyId = duplicate.selectedId;
  assert.notEqual(copyId, original.id);
  assert.equal(duplicate.selected.passwordPolicy, 'forSession');
  const applied = await dialog.dispatch({ action: 'apply' });
  assert.equal(applied.lastApply.connected, true);
  assert.equal(fixture.saved.size, 2);
  assert.equal(fixture.saves.length, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].id, copyId);
  assert.equal(calls[0].engine, 'mariadb');
  assert.equal(calls[0].openConsole, true);
});

test('central command bridge connects saved MySQL and MariaDB sources and queues eligible new consoles', async () => {
  for (const engine of ['mysql', 'mariadb']) {
   for (const policy of ['forSession', 'never']) {
    const commands = new Map(), state = new Map(), attempts = [], refreshes = [], consoles = [], warnings = [];
    const noOp = () => ({ dispose() {} });
    const view = { visible: false, activeItem: null, onDidChangeActiveItem: noOp,
      onDidChangeVisibility: noOp, dispose() {} };
    const vscode = {
      workspace: { isTrusted: true }, env: { clipboard: { readText: async () => '' } },
      EventEmitter: class { event = noOp; fire() {} dispose() {} },
      TreeItemCollapsibleState: { Expanded: 2, Collapsed: 1, None: 0 },
      commands: { registerCommand(id, handler) { commands.set(id, handler); return noOp(); },
        executeCommand(id, ...args) {
          if (id === 'rocketbrain.db.files.newConsole') {
            consoles.push(args[0]);
            assert.fail('The auxiliary dialog must close before opening a console.');
          }
          return commands.get(id)?.(...args);
        } },
      window: { registerTreeDataProvider: noOp, createTreeView: () => view,
        showWarningMessage(message) { warnings.push(message); },
        showErrorMessage(message) { assert.fail(message); } }
    };
    const context = { subscriptions: [], workspaceState: {
      get: (key, fallback) => state.get(key) ?? fallback,
      async update(key, value) { state.set(key, structuredClone(value)); }
    }, secrets: { async get() {}, async store() { assert.fail('Never must not save a password.'); },
      async delete() {} } };
    const database = {
      async connectMysql(config) {
        attempts.push(config);
        if (attempts.length === 1) throw Error('Connection refused');
      },
      disconnectMysql() {}, activeConnectionProfile: () => null,
      onDidChangeDatabase: noOp, refreshDatabaseExplorer() { refreshes.push(true); }
    };
    const api = registerConnectionProfiles(context, vscode,
      { database, desktop: true, getMode: () => 'datagrip' });
    try {
      const opened = await vscode.commands.executeCommand('rocketbrain.connections.dialogOpen',
        { engine });
      const id = opened.selectedId;
      await vscode.commands.executeCommand('rocketbrain.connections.dialogAction', {
        sessionId: opened.sessionId, action: 'edit', values: { user: 'dev', database: 'app' }
      });
      await vscode.commands.executeCommand('rocketbrain.connections.dialogAction', {
        sessionId: opened.sessionId, action: 'passwordPolicy', value: policy
      });
      const failed = await vscode.commands.executeCommand('rocketbrain.connections.dialogAction', {
        sessionId: opened.sessionId, action: 'apply',
        credentialsById: { [id]: { password: 'expired-secret' } }
      });
      assert.equal(failed.lastApply.applied, 1, engine);
      assert.equal(failed.lastApply.connectionFailed, true, engine);
      assert.equal(failed.pendingConnection.id, id, engine);
      assert.equal(api.list()[0].revision, 1, engine);
      assert.equal(attempts[0].password, 'expired-secret', engine);
      assert.equal(JSON.stringify(failed).includes('expired-secret'), false, engine);
      const recovered = await vscode.commands.executeCommand('rocketbrain.connections.dialogAction', {
        sessionId: opened.sessionId, action: 'apply',
        credentialsById: { [id]: { password: 'replacement-secret' } }
      });
      assert.equal(recovered.lastApply.connected, true, engine);
      assert.equal(recovered.pendingConnection, null, engine);
      assert.equal(api.list()[0].revision, 1, engine);
      assert.equal(attempts.length, 2, engine);
      assert.equal(attempts[1].password, 'replacement-secret', engine);
      assert.equal(refreshes.length, 1, engine);
      assert.deepEqual(recovered.autoConsoleProfileIds,
        policy === 'forSession' ? [id] : undefined, engine);
      assert.deepEqual(consoles, [], engine);
      assert.deepEqual(warnings, [], engine);
      assert.equal(JSON.stringify(recovered).includes('replacement-secret'), false, engine);
    } finally { await api.dispose(); }
   }
  }
});

// Rename… of Database Explorer saves through OK with connect: false (docs/desktop-03480-rename-data-source.md).
test('OK asked not to connect saves a renamed source and leaves it disconnected', async () => {
  for (const engine of Object.keys(keys)) {
    const f = fixture(engine), calls = [];
    const connectSaved = async target => { calls.push(target); return { objects: [] }; };
    const created = createDataSourceDialogSession(f.manager, { ...f.options, connectSaved });
    assert.equal((await created.dispatch({ action: 'ok', connect: false })).closed, true, engine);
    const [saved] = f.saved.values();
    assert.deepEqual(calls, [], engine);
    const renamed = createDataSourceDialogSession(f.manager, { [keys[engine]]: f.adapter, selectedId: saved.id, connectSaved });
    assert.equal(renamed.snapshot().selectedId, saved.id, engine);
    await renamed.dispatch({ action: 'edit', values: { name: 'Shelf archive' } });
    assert.deepEqual(await renamed.dispatch({ action: 'ok', connect: false }), { closed: true, applied: true }, engine);
    assert.equal(f.saved.get(saved.id).profile.name, 'Shelf archive', engine);
    assert.deepEqual(calls, [], engine);
  }
});
