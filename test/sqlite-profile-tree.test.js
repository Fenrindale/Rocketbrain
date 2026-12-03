'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');
const { SchemaTree } = require('../src/db/database-explorer-tree');

class EventEmitter { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }
class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
class ThemeIcon { constructor(id) { this.id = id; } }
const vscode = { EventEmitter, TreeItem, ThemeIcon, workspace: { isTrusted: true },
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 } };

test('saved SQLite source appears in Database Explorer and exposes only the active snapshot objects', async () => {
  const profile = { id: 'saved-sqlite', revision: 'revision-1', profile: {
    id: 'saved-sqlite', name: 'Owned SQLite', file: 'C:\\owned\\probe.sqlite', connectionType: 'default' } };
  let activeFile = null, currentRevision = profile.revision;
  const adapter = { list: () => [{ ...profile, revision: currentRevision }] };
  const sqlite = { file: () => activeFile, source: () => activeFile && { name: 'probe.sqlite', snapshotSha256: 'snapshot-sha' },
    async catalog() { return { objects: [{ name: 'probe', kind: 'table', columns: 2 },
      { name: 'view_probe', kind: 'view', columns: 1 }] }; } };
  const source = createSqliteProfileTree(vscode, { adapter, sqlite });
  const tree = new SchemaTree({ desktop: true, mysql: false, sampleData: false }, vscode);
  tree.attachSqliteSource(source);
  const root = tree.getChildren();
  assert.equal(root.length, 1);
  assert.equal(root[0].kind, 'sqlite-profile');
  assert.equal(root[0].command.command, 'rocketbrain.sqlite.openSaved');
  assert.deepEqual(root[0].command.arguments, [{ profileId: profile.id, revision: profile.revision }]);
  activeFile = profile.profile.file;
  const connected = tree.getChildren()[0];
  assert.equal(connected.collapsibleState, vscode.TreeItemCollapsibleState.Collapsed);
  const children = await tree.getChildren(connected);
  assert.deepEqual(children.map(item => item.label), ['New Query Console', 'probe', 'view_probe']);
  assert.equal(children[1].command.command, 'rocketbrain.sqlite.openSavedObject');
  assert.deepEqual(children[1].command.arguments, [{ profileId: profile.id, revision: profile.revision,
    objectIndex: 0, object: { name: 'probe', kind: 'table' }, snapshotSha256: 'snapshot-sha' }]);
  assert.equal(children[1].contextValue, 'rocketbrain.sqliteObject');
  assert.deepEqual(children[1].objectTarget, children[1].command.arguments[0]);
  currentRevision = 'revision-2';
  assert.deepEqual(await tree.getChildren(connected), []);
  vscode.workspace.isTrusted = false;
  assert.deepEqual(source.getChildren(), []);
  assert.equal(tree.getChildren().some(item => item.kind === 'sqlite-profile'), false);
  vscode.workspace.isTrusted = true;
  tree.dispose();
});
