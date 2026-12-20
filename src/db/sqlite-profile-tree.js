'use strict';

const { createTreeRows } = require('./source-tree');
const { createSqliteSource } = require('./live/sqlite-source');
const { sourceDocumentation } = require('./source-documentation');

/** Reads the structure of a SQLite file in a process of its own. */
async function readOutline(file) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try { return await connection.outline(); } finally { await connection.close(); }
}

/** Reads the definition of one table, view or trigger the same way. */
async function readDefinition(file, name, options) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try { return await connection.definition(name, options); } finally { await connection.close(); }
}

/** Reads statements that make the objects of the file, see sqliteScript. */
async function readScript(file, what, options) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try { return await connection.script(what, options); } finally { await connection.close(); }
}

/** Reads the SQLite version and the Node.js version of node:sqlite the same way. */
async function readAbout(file) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try { return await connection.about(); } finally { await connection.close(); }
}

/** Reads a table for the Create and Modify window, see sqliteTable. */
async function readTable(file, name, options) {
  const connection = await createSqliteSource({ file }).connect({ readOnly: true });
  try { return await connection.table(name, options); } finally { await connection.close(); }
}

/** The rows of the saved SQLite files. Each file is read when its row is opened for the first time, and again after `forget`. */
function createSqliteProfileTree(vscode, { adapter, options, read = readOutline, about = readAbout }) {
  const rows = createTreeRows(vscode, options), { Collapsed } = vscode.TreeItemCollapsibleState, kept = new Map();
  const saved = (id, revision) => adapter.list().find(item => item.id === id && item.revision === revision);
  function outline(row) {
    const before = kept.get(row.id);
    if (before?.revision === row.revision) return before.outline;
    const reading = { revision: row.revision, outline: read(row.profile.file).then(found => ({ ...found, loadedAt: new Date().toISOString() })) };
    kept.set(row.id, reading);
    return reading.outline;
  }
  function objectRow(row, object) {
    const objectTarget = { profileId: row.id, revision: row.revision, object: { name: object.name, kind: object.kind } };
    return { kind: 'sqlite-object', contextValue: 'rocketbrain.sqliteObject', objectTarget, command: { command: 'rocketbrain.sqlite.openSavedObject', title: 'Open Data', arguments: [objectTarget] } };
  }
  async function children(node) {
    const row = saved(node.profileId, node.profileRevision);
    if (!row) return [];
    try {
      const found = await outline(row);
      return rows.outlineRows(node, { ...found, schemas: found.schemas.map(schema => ({ ...schema,
        objects: schema.objects.map(object => ({ name: object.name, kind: object.kind, details: () => object, row: objectRow(row, object) })) })) });
    } catch (error) { return [rows.row(node, error.message, { id: 'problem', kind: 'source-problem', icon: 'error' })]; }
  }
  return {
    /** Quick Documentation of a saved file (docs/desktop-04380-data-source-documentation.md). DataGrip 2026.3 named the case
     *  sensitivity of a SQLite file so; the driver is node:sqlite, which Rocketbrain uses in place of a JDBC driver. */
    async documentation(id) {
      const row = adapter.list().find(item => item.id === id);
      if (!row) return undefined;
      const [found, told] = await Promise.all([outline(row), about(row.profile.file)]);
      return sourceDocumentation({ title: row.profile.name, dialect: 'SQLite', product: 'SQLite', version: told?.version,
        caseSensitivity: 'plain=mixed, delimited=mixed', driver: told?.node ? `node:sqlite (Node.js ${told.node})` : 'node:sqlite', outline: found });
    },
    /** Reads a file anew: at once for `refresh`, else when its row is opened. */
    forget(id) { kept.delete(id); },
    async refresh(id, revision) {
      const row = saved(id, revision);
      if (!row) throw Error('The SQLite data source changed. Reopen Database Explorer.');
      kept.delete(id);
      await outline(row);
    },
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (parent) return parent.children?.() ?? [];
      return adapter.list().map(row => {
        const node = new vscode.TreeItem(row.profile.name, Collapsed);
        return Object.assign(node, { id: 'sqlite-profile:' + row.id, kind: 'sqlite-profile', profileId: row.id, profileRevision: row.revision, contextValue: 'rocketbrain.sqliteProfileActive',
          iconPath: new vscode.ThemeIcon('database'), tooltip: row.profile.name + '\n' + row.profile.file, description: '1', children: () => children(node) });
      });
    }
  };
}

module.exports = { createSqliteProfileTree, readDefinition, readScript, readTable };
