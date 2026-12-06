'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');

test('direct database disconnect expires the previous MySQL source session password', async () => {
  const stateValues = new Map(), secretValues = new Map();
  const disposable = { dispose() {} };
  let activeId = null, changed, profileSessionsChanged;
  let sessions = [];
  const vscode = {
    env: { sessionId: 'disconnect-event-run' },
    workspace: { isTrusted: true },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    EventEmitter: class { event = () => disposable; fire() {} dispose() {} },
    commands: { registerCommand() { return disposable; }, executeCommand() {} },
    window: { registerTreeDataProvider() { return disposable; } }
  };
  const context = { subscriptions: [], workspaceState: {
    get(key, fallback) { return stateValues.get(key) ?? fallback; },
    async update(key, value) { stateValues.set(key, structuredClone(value)); }
  }, secrets: {
    async get(key) { return secretValues.get(key); },
    async store(key, value) { secretValues.set(key, value); },
    async delete(key) { secretValues.delete(key); }
  } };
  const database = {
    connectMysql() {}, disconnectMysql() {},
    activeConnectionProfile: () => activeId ? { id: activeId } : null,
    onDidChangeDatabase(listener) { changed = listener; return disposable; },
    profileSessionList: () => sessions,
    onDidChangeProfileSessions(listener) { profileSessionsChanged = listener; return disposable; }
  };
  const api = registerConnectionProfiles(context, vscode, { database });
  try {
    const profile = { name: 'Direct disconnect', group: '', color: 'none', host: '127.0.0.1',
      port: 3306, user: 'dev', database: 'app', tls: { mode: 'disabled' } };
    const saved = await api.save({ profile, password: 'temporary', passwordPolicy: 'forSession',
      rememberPassword: false, verify: false });
    assert.equal(await api.availablePassword(saved.id), true);
    activeId = saved.id;
    changed();
    assert.equal(await api.availablePassword(saved.id), true);
    activeId = null;
    changed();
    assert.equal(await api.availablePassword(saved.id), false);
    await assert.rejects(api.connect({ id: saved.id }), /Enter the database password/);

    const dedicated = await api.save({ profile: { ...profile, name: 'Dedicated source' },
      password: 'other-temporary', passwordPolicy: 'forSession', rememberPassword: false, verify: false });
    activeId = dedicated.id;
    changed();
    sessions = [{ profileId: dedicated.id }];
    profileSessionsChanged();
    activeId = null;
    changed();
    assert.equal(await api.availablePassword(dedicated.id), true);
    sessions = [];
    profileSessionsChanged();
    assert.equal(await api.availablePassword(dedicated.id), false);
  } finally { await api.dispose(); }
});
