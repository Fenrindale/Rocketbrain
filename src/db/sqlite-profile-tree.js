'use strict';

const path = require('node:path');
const { createTreeRows } = require('./source-tree');
const { createSqliteSource } = require('./live/sqlite-source');

const sameFile = (first, second) => process.platform === 'win32'
  ? path.normalize(first || '').toLowerCase() === path.normalize(second || '').toLowerCase()
  : path.normalize(first || '') === path.normalize(second || '');

/** Reads the structure of a SQLite file in a process of its own. */
async function readOutline(file) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try { return await connection.outline(); } finally { await connection.close(); }
}

function createSqliteProfileTree(vscode, { adapter, sqlite, options, read = readOutline }) {
  const rows = createTreeRows(vscode, options), { Collapsed, None } = vscode.TreeItemCollapsibleState;
  let kept;
  // The structure belongs to the state of the file the source was read with, so both always show the same tables.
  function outline(row, snapshotSha256) {
    const key = JSON.stringify([row.id, row.revision, snapshotSha256]);
    if (kept?.key !== key) {
      const reading = kept = { key, outline: read(row.profile.file).then(found => ({ ...found, loadedAt: new Date().toISOString() })) };
      reading.outline.catch(() => { if (kept === reading) kept = undefined; });
    }
    return kept.outline;
  }
  /** The table as the editor opens it. The snapshot leaves out SQLite's own tables. */
  function objectRow(row, catalog, snapshotSha256, object) {
    const index = catalog.objects.findIndex(item => item.name === object.name), found = catalog.objects[index];
    if (!found) return { kind: 'sqlite-object', contextValue: 'rocketbrain.sqliteObjectReadOnly' };
    const objectTarget = { profileId: row.id, revision: row.revision, objectIndex: index, object: { name: found.name, kind: found.kind }, snapshotSha256 };
    return { kind: 'sqlite-object', contextValue: 'rocketbrain.sqliteObject', objectTarget, command: { command: 'rocketbrain.sqlite.openSavedObject', title: 'Open Data', arguments: [objectTarget] } };
  }
  async function children(node) {
    const row = adapter.list().find(item => item.id === node.profileId && item.revision === node.profileRevision), snapshot = sqlite.source();
    if (!row || !snapshot || !sameFile(sqlite.file(), row.profile.file)) return [];
    const { snapshotSha256 } = snapshot;
    try {
      const [found, catalog] = await Promise.all([outline(row, snapshotSha256), sqlite.catalog()]);
      return rows.outlineRows(node, { ...found, schemas: found.schemas.map(schema => ({ ...schema,
        objects: schema.objects.map(object => ({ name: object.name, kind: object.kind, details: () => object, row: objectRow(row, catalog, snapshotSha256, object) })) })) });
    } catch (error) { return [rows.row(node, error.message, { id: 'problem', kind: 'source-problem', icon: 'error' })]; }
  }
  return {
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (parent) return parent.children?.() ?? [];
      return adapter.list().map(row => {
        const active = sameFile(sqlite.file(), row.profile.file) && Boolean(sqlite.source()), node = new vscode.TreeItem(row.profile.name, active ? Collapsed : None);
        Object.assign(node, { id: 'sqlite-profile:' + row.id, kind: 'sqlite-profile', profileId: row.id, profileRevision: row.revision, contextValue: `rocketbrain.sqliteProfile${active ? 'Active' : ''}`,
          iconPath: new vscode.ThemeIcon('database'), tooltip: row.profile.name + '\n' + row.profile.file });
        if (active) { node.description = '1'; node.children = () => children(node); }
        else node.command = { command: 'rocketbrain.sqlite.openSaved', title: 'Connect', arguments: [{ profileId: row.id, revision: row.revision }] };
        return node;
      });
    }
  };
}

module.exports = { createSqliteProfileTree };
