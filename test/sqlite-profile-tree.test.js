'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { rowsBelow } = require('./helpers/tree-rows');

class EventEmitter { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }
class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
class ThemeIcon { constructor(id) { this.id = id; } }
const vscode = { EventEmitter, TreeItem, ThemeIcon, workspace: { isTrusted: true },
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 } };

test('a saved SQLite source connects from its row and opens the tables of its own file alone', async t => {
  const saved = { id: 'saved-sqlite', profile: { id: 'saved-sqlite', name: 'Owned SQLite', file: 'C:\\owned\\probe.sqlite', connectionType: 'default' } };
  let file = null, revision = 'revision-1';
  const reads = [];
  const object = (name, kind) => ({ name, kind, columns: [], keys: [], indexes: [], foreignKeys: [], checks: [], triggers: [] });
  const sqlite = { file: () => file, source: () => file && { name: 'probe.sqlite', snapshotSha256: 'snapshot-sha' },
    catalog: async () => ({ objects: [{ name: 'probe', kind: 'table' }, { name: 'view_probe', kind: 'view' }] }) };
  const source = createSqliteProfileTree(vscode, { adapter: { list: () => [{ ...saved, revision }] }, sqlite,
    read: async name => { reads.push(name); return { schemas: [{ name: 'main', objects: [object('probe', 'table'), object('view_probe', 'view')] }], server: {} }; } });
  const tree = new SchemaTree({ desktop: true, mysql: false, sampleData: false }, vscode);
  t.after(() => { tree.dispose(); vscode.workspace.isTrusted = true; });
  tree.attachSqliteSource(source);
  const [closed] = await tree.getChildren();
  assert.equal(closed.kind, 'sqlite-profile');
  assert.deepEqual([closed.command.command, closed.command.arguments], ['rocketbrain.sqlite.openSaved', [{ profileId: saved.id, revision }]]);
  file = saved.profile.file;
  const [connected] = await tree.getChildren();
  assert.equal(connected.collapsibleState, vscode.TreeItemCollapsibleState.Collapsed);
  const objects = (await rowsBelow(tree, connected)).filter(row => row.kind === 'sqlite-object');
  assert.deepEqual(objects.map(row => row.label), ['probe', 'view_probe']);
  assert.deepEqual(reads, [saved.profile.file]);
  assert.equal(objects[0].contextValue, 'rocketbrain.sqliteObject');
  assert.equal(objects[0].command.command, 'rocketbrain.sqlite.openSavedObject');
  assert.deepEqual(objects[0].command.arguments, [{ profileId: saved.id, revision, objectIndex: 0, object: { name: 'probe', kind: 'table' }, snapshotSha256: 'snapshot-sha' }]);
  assert.deepEqual(objects[0].objectTarget, objects[0].command.arguments[0]);
  revision = 'revision-2';
  assert.deepEqual(await tree.getChildren(connected), []);
  vscode.workspace.isTrusted = false;
  assert.deepEqual(source.getChildren(), []);
});
