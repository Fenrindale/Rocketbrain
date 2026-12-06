'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { registerSchemaCatalog } = require('../src/db/schema-catalog-vscode');

class EventEmitter {
  constructor() { this.handlers = new Set(); this.event = handler => {
    this.handlers.add(handler);
    return { dispose: () => this.handlers.delete(handler) };
  }; }
  fire() { for (const handler of this.handlers) handler(); }
  dispose() { this.handlers.clear(); }
}

function fixture(total = 3) {
  const names = ['app', 'audit', 'reporting',
    ...Array.from({ length: Math.max(0, total - 3) }, (_, index) => 'tenant_' + index)];
  const storage = new Map(), handlers = new Map(), errors = [], calls = [];
  const changes = new EventEmitter();
  const state = { connection: 'connection-1', epoch: 7, database: 'app', trusted: true,
    picks: ['Show Elements', 'All Namespaces'] };
  const context = { workspaceState: {
    get: key => storage.get(key), async update(key, value) { storage.set(key, structuredClone(value)); }
  } };
  const vscode = { EventEmitter, TreeItem: class {}, TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    workspace: { get isTrusted() { return state.trusted; } },
    window: {
      registerTreeDataProvider() { return { dispose() {} }; },
      async showQuickPick(items) {
        const chosen = state.picks.shift();
        return items.find(item => item.label.replace(/^\$\(check\) /, '') === chosen);
      },
      async showErrorMessage(message) { errors.push(message); }
    },
    commands: { registerCommand(name, handler) { handlers.set(name, handler); return { dispose() { handlers.delete(name); } }; } }
  };
  const database = { liveCatalogIdentity: () => ({ connection: state.connection, epoch: state.epoch,
    database: state.database }), onDidChangeDatabase: changes.event };
  const objectSources = {
    async listSchemas({ after = '' } = {}) {
      const start = Number(after || 0);
      calls.push(['listSchemas', start]);
      return { items: names.slice(start, start + 100).map(name => ({ name })),
        kinds: [{ kind: 'schema', label: 'Schemas' }, { kind: 'table', label: 'Tables' }],
        next: start + 100 < names.length ? String(start + 100) : '' };
    },
    async listObjects(request) { calls.push(['listObjects', request]); return { items: [], next: '' }; }
  };
  const catalog = registerSchemaCatalog(context, vscode, { database, objectSources });
  return { catalog, calls, context, changes, errors, handlers, names, state, storage };
}

test('All Namespaces is persisted and a gray-node Refresh explicitly selects its schema', async () => {
  const f = fixture();
  assert.equal(f.catalog.allNamespacesEnabled(), false);
  assert.deepEqual(f.catalog.selection(), { schemas: ['app'], excluded: [] });
  await f.handlers.get('rocketbrain.schemaCatalog.viewOptions')();
  assert.equal(f.catalog.allNamespacesEnabled(), true);
  assert.equal(f.storage.get('rocketbrain.schemaCatalog.allNamespaces.v1'), true);
  assert.deepEqual((await f.catalog.visibleSchemas()).names, ['app', 'audit', 'reporting']);
  assert.deepEqual(f.catalog.selection(), { schemas: ['app'], excluded: [] });
  assert.ok(!f.calls.some(call => call[0] === 'listObjects'), 'listing a gray name must not introspect it');
  const gray = { kind: 'uninspectedSchema', schemaName: 'audit', schemaCatalogOffer: f.catalog.currentOffer() };
  assert.deepEqual(await f.catalog.introspectSchema(gray), ['app', 'audit']);
  assert.deepEqual(f.catalog.selection(), { schemas: ['app', 'audit'], excluded: [] });
  assert.ok(!f.calls.some(call => call[0] === 'listObjects'), 'object enumeration remains lazy until expansion');
  await f.handlers.get('rocketbrain.schemaCatalog.toggleAllNamespaces')(false);
  assert.equal(f.catalog.allNamespacesEnabled(), false);
  assert.deepEqual(f.catalog.selection(), { schemas: ['app', 'audit'], excluded: [] });
  f.catalog.dispose();
});

test('View Options exposes supported kinds and persists checked tree settings for one connection', async () => {
  const f = fixture();
  const initial = await f.catalog.viewOptionsSnapshot();
  assert.deepEqual(initial.kinds.map(item => item.kind), ['table']);
  assert.equal(initial.options.groupSchemaObjects, true);
  await f.catalog.setViewOption({ offer: initial.offer, id: 'filterKind', kind: 'table', value: false });
  let current = await f.catalog.viewOptionsSnapshot();
  assert.deepEqual(current.options.hiddenKinds, ['table']);
  await f.catalog.setViewOption({ offer: current.offer, id: 'groupSchemaObjects', value: false });
  current = await f.catalog.viewOptionsSnapshot();
  assert.equal(current.options.groupSchemaObjects, false);
  await f.catalog.setViewOption({ offer: current.offer, id: 'schemaRefreshTime', value: true });
  assert.equal(f.catalog.treeViewOptions().schemaRefreshTime, true);
  current = await f.catalog.viewOptionsSnapshot();
  await f.catalog.setViewOption({ offer: current.offer, id: 'filterKinds', hiddenKinds: [] });
  assert.deepEqual(f.catalog.treeViewOptions().hiddenKinds, []);
  f.state.connection = 'connection-2';
  f.changes.fire();
  assert.deepEqual(f.catalog.treeViewOptions().hiddenKinds, []);
  assert.equal(f.catalog.treeViewOptions().groupSchemaObjects, true);
  await assert.rejects(f.catalog.setViewOption({ offer: initial.offer, id: 'showEmptyGroups', value: false }),
    /catalog changed/);
  f.catalog.dispose();
});

test('View Options rejects unknown database kinds and untrusted changes', async () => {
  const f = fixture();
  const snapshot = await f.catalog.viewOptionsSnapshot();
  await assert.rejects(f.catalog.setViewOption({ offer: snapshot.offer, id: 'filterKind', kind: 'trigger', value: false }),
    /supported by this database/);
  await assert.rejects(f.catalog.setViewOption({ offer: snapshot.offer, id: 'filterKinds', hiddenKinds: ['trigger'] }),
    /supported by this database/);
  await assert.rejects(f.catalog.setViewOption({ offer: snapshot.offer, id: 'notImplemented', value: true }),
    /supported Database Explorer/);
  f.state.trusted = false;
  await assert.rejects(f.catalog.setViewOption({ offer: snapshot.offer, id: 'allNamespaces', value: true }),
    /catalog changed/);
  assert.equal(f.catalog.allNamespacesEnabled(), false);
  f.catalog.dispose();
});

test('a stale or untrusted gray schema cannot change the current connection selection', async () => {
  const f = fixture();
  await f.catalog.setAllNamespaces(true);
  const gray = { kind: 'uninspectedSchema', schemaName: 'audit', schemaCatalogOffer: f.catalog.currentOffer() };
  f.state.epoch++;
  f.changes.fire();
  await assert.rejects(f.catalog.introspectSchema(gray), /catalog changed/);
  assert.deepEqual(f.catalog.selection(), { schemas: ['app'], excluded: [] });
  const current = { ...gray, schemaCatalogOffer: f.catalog.currentOffer() };
  f.state.trusted = false;
  await assert.rejects(f.catalog.introspectSchema(current), /catalog changed/);
  f.state.trusted = true;
  assert.deepEqual(f.catalog.selection(), { schemas: ['app'], excluded: [] });
  f.catalog.dispose();
});

test('All Namespaces expands a large account-visible inventory only on explicit More', async () => {
  const f = fixture(503);
  await f.catalog.setAllNamespaces(true);
  const offer = f.catalog.currentOffer();
  const first = await f.catalog.visibleSchemas();
  assert.equal(first.names.length, 500);
  assert.equal(first.truncated, true);
  assert.equal(await f.catalog.loadMoreNamespaces(offer), true);
  const second = await f.catalog.visibleSchemas();
  assert.equal(second.names.length, 503);
  assert.equal(second.truncated, false);
  assert.deepEqual(f.catalog.selection(), { schemas: ['app'], excluded: [] });
  await f.catalog.setAllNamespaces(false);
  const reset = await f.catalog.visibleSchemas();
  assert.equal(reset.names.length, 500);
  assert.equal(reset.truncated, true);
  f.catalog.dispose();
});
