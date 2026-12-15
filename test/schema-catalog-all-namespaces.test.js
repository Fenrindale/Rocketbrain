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
    picks: ['All Namespaces'] };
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
  assert.equal(f.storage.get('rocketbrain.databaseExplorer.viewOptions.v1').allNamespaces, true);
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

test('View Options are one list for the whole project, whatever source is connected', async () => {
  const f = fixture();
  const options = operation => f.handlers.get('rocketbrain.schemaCatalog.viewOptions')(operation);
  const value = async id => (await options({ operation: 'snapshot' })).groups.flatMap(group => group.rows).find(row => row?.id === id).value;
  const { groups, kinds } = await options({ operation: 'snapshot' });
  assert.deepEqual(groups.map(group => group.title), ['View in Groups', 'Show Elements', 'Node Details']);
  assert.equal(kinds.every(kind => kind.shown), true);
  assert.deepEqual([await value('groupSchemaObjects'), await value('showEmptyGroups'), await value('naturalOrder')], [true, false, true]);
  await options({ operation: 'set', id: 'groupSchemaObjects', value: false });
  await options({ operation: 'set', id: 'hiddenKinds', value: ['view', 'trigger'] });
  f.state.connection = 'connection-2';
  f.changes.fire();
  assert.equal(await value('groupSchemaObjects'), false);
  assert.deepEqual((await options({ operation: 'snapshot' })).kinds.filter(kind => !kind.shown).map(kind => kind.kind), ['trigger', 'view']);
  for (const [id, wrong] of [['hiddenKinds', ['nothing']], ['notImplemented', true], ['showEmptyGroups', 'yes']]) await assert.rejects(f.catalog.setViewOption({ id, value: wrong }), /no option of Database Explorer/);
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
