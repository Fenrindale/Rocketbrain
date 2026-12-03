'use strict';

const path = require('node:path');

const sameFile = (first, second) => process.platform === 'win32'
  ? path.normalize(first || '').toLowerCase() === path.normalize(second || '').toLowerCase()
  : path.normalize(first || '') === path.normalize(second || '');

function createSqliteProfileTree(vscode, { adapter, sqlite }) {
  const { Collapsed, None } = vscode.TreeItemCollapsibleState;
  const item = (label, id, kind, state) => Object.assign(new vscode.TreeItem(label, state), { id, kind });
  return {
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (!parent) return adapter.list().map(row => {
        const active = sameFile(sqlite.file(), row.profile.file) && Boolean(sqlite.source());
        const node = item(row.profile.name, 'sqlite-profile:' + row.id, 'sqlite-profile', active ? Collapsed : None);
        node.profileId = row.id;
        node.profileRevision = row.revision;
        node.contextValue = active ? 'rocketbrain.sqliteProfileActive' : 'rocketbrain.sqliteProfile';
        node.iconPath = new vscode.ThemeIcon('database');
        node.description = 'SQLite · ' + path.basename(row.profile.file) + (active ? ' · read-only snapshot' : '');
        node.tooltip = row.profile.name + '\n' + row.profile.file + '\n' +
          'Open a bounded read-only snapshot. The file is rechecked on every open.';
        if (!active) node.command = { command: 'rocketbrain.sqlite.openSaved', title: 'Open SQLite Snapshot',
          arguments: [{ profileId: row.id, revision: row.revision }] };
        return node;
      });
      if (parent.kind !== 'sqlite-profile') return [];
      const row = adapter.list().find(item => item.id === parent.profileId && item.revision === parent.profileRevision);
      const snapshot = sqlite.source();
      if (!row || !sameFile(sqlite.file(), row.profile.file) || !snapshot) return [];
      const query = item('New Query Console', 'sqlite-console:' + row.id, 'sqlite-console', None);
      query.parent = parent;
      query.iconPath = new vscode.ThemeIcon('terminal');
      query.command = { command: 'rocketbrain.sqlite.newQuery', title: 'New SQLite Query' };
      const snapshotSha256 = snapshot.snapshotSha256;
      return Promise.resolve(sqlite.catalog()).then(catalog => [query, ...catalog.objects.map((object, index) => {
        const node = item(object.name, 'sqlite-object:' + row.id + ':' + index, 'sqlite-object', None);
        node.parent = parent;
        node.iconPath = new vscode.ThemeIcon(object.kind === 'view' ? 'eye' : 'table');
        node.description = object.kind + ' · ' + object.columns + ' columns';
        node.contextValue = 'rocketbrain.sqliteObject';
        node.objectTarget = { profileId: row.id, revision: row.revision, objectIndex: index,
          object: { name: object.name, kind: object.kind }, snapshotSha256 };
        node.command = { command: 'rocketbrain.sqlite.openSavedObject', title: 'Open SQLite Object',
          arguments: [node.objectTarget] };
        return node;
      })]).catch(() => [query]);
    }
  };
}

module.exports = { createSqliteProfileTree };
