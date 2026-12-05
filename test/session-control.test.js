'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { servicesSnapshot } = require('../src/db/services-model');
const { normalizeProfile, createConnectionProfiles } = require('../src/db/connection-profiles');
const { MODES, sessionControl, sessionOwner, sessionModeChange } = require('../src/db/session-control');

const base = () => ({ name: 'Session source', host: '127.0.0.1', port: 3306,
  user: 'dev', database: 'app', group: '', color: 'none', tls: { mode: 'disabled' } });

test('unspecified profiles retain legacy ownership; only three explicit modes are accepted', () => {
  assert.equal(sessionControl(), MODES.LEGACY);
  assert.equal(normalizeProfile(base()).sessionControl, undefined);
  assert.throws(() => normalizeProfile({ ...base(), sessionControl: 'legacy' }), /supported session control/);
  assert.throws(() => normalizeProfile({ ...base(), sessionControl: 'unknown' }), /supported session control/);
  for (const mode of [MODES.SINGLE_SHARED, MODES.SHARED_INTROSPECTION, MODES.DEDICATED]) {
    assert.equal(normalizeProfile({ ...base(), sessionControl: mode }).sessionControl, mode);
  }
  assert.equal(sessionOwner(MODES.LEGACY, 'console', 'console-1'), 'console-1');
  assert.equal(sessionOwner(MODES.LEGACY, 'table', 'table-1'), 'table-1');
  assert.equal(sessionOwner(MODES.LEGACY, 'introspection', 'ignored'), '__rocketbrain_metadata__');
});

test('one central owner chooses console, table, and introspection connections', () => {
  for (const kind of ['console', 'table']) {
    assert.equal(sessionOwner(MODES.SINGLE_SHARED, kind, kind + '-1'), 'default');
    assert.equal(sessionOwner(MODES.SHARED_INTROSPECTION, kind, kind + '-1'), 'default');
    assert.equal(sessionOwner(MODES.DEDICATED, kind, kind + '-1'), kind + '-1');
  }
  assert.equal(sessionOwner(MODES.SINGLE_SHARED, 'introspection', 'ignored'), 'default');
  assert.equal(sessionOwner(MODES.SHARED_INTROSPECTION, 'introspection', 'ignored'), '__rocketbrain_metadata__');
  assert.equal(sessionOwner(MODES.DEDICATED, 'introspection', 'ignored'), '__rocketbrain_metadata__');
  assert.deepEqual(sessionModeChange(undefined, MODES.SINGLE_SHARED, 'keep'), {
    current: MODES.LEGACY, next: MODES.SINGLE_SHARED, disconnect: false, changed: true
  });
  assert.equal(sessionModeChange(MODES.DEDICATED, MODES.SINGLE_SHARED, 'disconnect').disconnect, true);
  assert.throws(() => sessionModeChange(MODES.DEDICATED, MODES.SINGLE_SHARED), /keep or disconnect/);
});

test('Services labels the actual shared default as a client session', () => {
  const profile = { id: 'source', name: 'Source', database: 'app', sessionControl: MODES.SINGLE_SHARED };
  const snapshot = servicesSnapshot({ trusted: true, showInternalSessions: true,
    profiles: [{ profile }], activeProfile: profile,
    activeCatalog: { database: 'app' },
    activeSessionMode: { mode: MODES.DEDICATED, pending: MODES.SINGLE_SHARED },
    defaultSession: { id: 'default', connected: true, connectionId: 17, readOnly: true },
    introspectionSession: { id: 'default', connected: true, connectionId: 17, readOnly: true } });
  assert.equal(snapshot.sources[0].sessionControl, MODES.DEDICATED);
  assert.equal(snapshot.sources[0].pendingSessionControl, MODES.SINGLE_SHARED);
  assert.equal(snapshot.sources[0].sessions[0].kind, 'admin');
  const shared = servicesSnapshot({ trusted: true, profiles: [{ profile }], activeProfile: profile,
    activeCatalog: { database: 'app' },
    defaultSession: { id: 'default', connected: true, connectionId: 17, readOnly: true },
    introspectionSession: { id: 'default', connected: true, connectionId: 17, readOnly: true } });
  assert.equal(shared.sources[0].sessions.length, 1);
  assert.equal(shared.sources[0].sessions[0].kind, 'shared');
  assert.equal(shared.sources[0].sessions[0].transactionCapable, true);
});

test('engine reserves the same metadata owner only in single shared mode', async () => {
  for (const mode of [undefined, MODES.SINGLE_SHARED, MODES.SHARED_INTROSPECTION, MODES.DEDICATED]) {
    const service = new MysqlService({ host: '127.0.0.1', user: 'dev', database: 'app', sessionControl: mode });
    try {
      assert.equal(service.getSessionControl(), mode || MODES.LEGACY);
      assert.equal(service.getMetadataSessionState().id === 'default', mode === MODES.SINGLE_SHARED);
      assert.equal(service.clientSessionId('console', 'console-1'),
        [MODES.SINGLE_SHARED, MODES.SHARED_INTROSPECTION].includes(mode) ? 'default' : 'console-1');
    } finally { await service.dispose(); }
  }
});

test('session control persists and requires profile export format 11', async () => {
  const values = new Map();
  const state = { get: (key, fallback) => values.get(key) ?? fallback,
    update: async (key, value) => values.set(key, structuredClone(value)) };
  const api = createConnectionProfiles({ state, secrets: { get: async () => undefined,
    store: async () => {}, delete: async () => {} }, isTrusted: () => true,
    getActiveProfile: () => null,
    createService: () => { throw Error('Verification should not start.'); } });
  try {
    const saved = await api.save({ profile: { ...base(), sessionControl: MODES.SHARED_INTROSPECTION }, verify: false });
    assert.equal(saved.profile.sessionControl, MODES.SHARED_INTROSPECTION);
    assert.equal(api.exportProfiles().version, 11);
    assert.equal(api.exportProfiles().profiles[0].sessionControl, MODES.SHARED_INTROSPECTION);
    await assert.rejects(api.importProfiles({ ...api.exportProfiles(), version: 10 }), /format 11/);
  } finally { await api.dispose(); }
});

test('connected source mode edits require an explicit keep or disconnect decision', async () => {
  const values = new Map(), actions = [];
  let activeId, failStore = false;
  const api = createConnectionProfiles({
    state: { get: (key, fallback) => values.get(key) ?? fallback,
      update: async (key, value) => {
        if (failStore && key.endsWith('profiles.v1')) throw Error('storage failed');
        values.set(key, structuredClone(value));
      } },
    secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} },
    isTrusted: () => true, getActiveProfile: () => activeId ? { id: activeId } : null,
    hasProfileConsole: () => Boolean(activeId),
    applySessionMode: async (...args) => {
      actions.push(args);
      return { state: args[2] === 'disconnect' ? 'disconnected' : 'retained' };
    },
    createService: () => { throw Error('Verification should not start.'); }
  });
  try {
    const saved = await api.save({ profile: { ...base(), sessionControl: MODES.DEDICATED }, verify: false });
    activeId = saved.id;
    const next = { ...saved.profile, sessionControl: MODES.SHARED_INTROSPECTION };
    await assert.rejects(api.save({ profile: next, expectedRevision: saved.revision, verify: false }), /keep or disconnect/);
    assert.deepEqual(actions, []);
    const retained = await api.save({ profile: next, expectedRevision: saved.revision,
      verify: false, sessionModeApply: 'keep' });
    assert.deepEqual(actions, [[activeId, MODES.SHARED_INTROSPECTION, 'keep']]);
    const disconnected = await api.save({ profile: { ...retained.profile, sessionControl: MODES.SINGLE_SHARED },
      expectedRevision: retained.revision, verify: false, sessionModeApply: 'disconnect' });
    assert.equal(disconnected.profile.sessionControl, MODES.SINGLE_SHARED);
    assert.deepEqual(actions[1], [activeId, MODES.SINGLE_SHARED, 'disconnect']);
    failStore = true;
    await assert.rejects(api.save({ profile: { ...disconnected.profile, sessionControl: MODES.DEDICATED },
      expectedRevision: disconnected.revision, verify: false, sessionModeApply: 'disconnect' }),
    /sessions were disconnected before the profile save failed/i);
    assert.equal(api.list()[0].profile.sessionControl, MODES.SINGLE_SHARED);
  } finally { await api.dispose(); }
});

test('new MySQL/MariaDB editor defaults to single shared and preserves that value on save', async () => {
  const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
  const values = new Map(), messages = [];
  class Emitter { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }
  class TreeItem { constructor(label) { this.label = label; } }
  class ThemeIcon { constructor(id) { this.id = id; } }
  const vscode = { workspace: { isTrusted: true }, EventEmitter: Emitter, TreeItem, ThemeIcon,
    ThemeColor: class {}, TreeItemCollapsibleState: { Expanded: 2, None: 0 },
    ViewColumn: { Active: 1 }, commands: { registerCommand: () => ({ dispose() {} }) },
    window: { registerTreeDataProvider: () => ({ dispose() {} }),
      createWebviewPanel: () => ({ webview: { html: '',
        onDidReceiveMessage: () => ({ dispose() {} }),
        postMessage: async value => { messages.push(value); } },
      onDidDispose: () => ({ dispose() {} }), dispose() {} }) } };
  const controller = registerConnectionProfiles({ subscriptions: [],
    workspaceState: { get: (key, fallback) => values.get(key) ?? fallback,
      update: async (key, value) => values.set(key, structuredClone(value)) },
    secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} } },
  vscode, { database: { connectMysql: async () => {}, disconnectMysql: async () => {},
    activeConnectionProfile: () => null, onDidChangeDatabase: () => ({ dispose() {} }) } });
  try {
    const editor = await controller.openEditor();
    assert.equal(editor.profile.sessionControl, MODES.SINGLE_SHARED);
    await controller.handle(editor.editorId, { type: 'ready' });
    assert.equal(messages.at(-1).profile.sessionControl, MODES.SINGLE_SHARED);
    const saved = await controller.save({ profile: { ...editor.profile, ...base() }, verify: false });
    assert.equal(saved.profile.sessionControl, MODES.SINGLE_SHARED);
    const old = await controller.save({ profile: { ...base(), name: 'Older source' }, verify: false });
    const existing = await controller.openEditor(old.id);
    assert.equal(existing.profile.sessionControl, undefined);
  } finally { await controller.dispose(); }
});

const browser = require('./helpers/browser-runtime').browserRuntime();
test('Data Sources Options exposes Session control and posts the selected mode', {
  skip: browser.skip, timeout: 30000
}, async t => {
  const { connectionHtml } = require('../src/db/connection-profiles-vscode');
  const chromium = await browser.chromium.launch({ executablePath: browser.executablePath, headless: true });
  t.after(() => chromium.close());
  const page = await chromium.newPage(), requests = [];
  await page.exposeFunction('submitProfile', value => requests.push(value));
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: value => window.submitProfile(value) }); });
  await page.setContent(connectionHtml('session-control-test'));
  await page.evaluate(profile => window.dispatchEvent(new MessageEvent('message', { data: {
    type: 'model', editorId: 'source', profile, hasSavedPassword: false
  } })), { ...base(), sessionControl: MODES.SINGLE_SHARED });
  assert.equal(await page.locator('#sessionControl').inputValue(), MODES.SINGLE_SHARED);
  await page.locator('#optionsTab').click();
  assert.equal(await page.locator('#optionsFields').isVisible(), true);
  assert.equal(await page.locator('#generalFields').isVisible(), false);
  await page.locator('#sessionControl').selectOption(MODES.SHARED_INTROSPECTION);
  await page.locator('[data-action=save]').click();
  assert.equal(requests.at(-1).profile.sessionControl, MODES.SHARED_INTROSPECTION);
  assert.equal(await page.locator('fieldset').filter({ hasText: 'Connection settings' }).count(), 1);
});
