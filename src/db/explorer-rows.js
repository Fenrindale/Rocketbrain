'use strict';

// Finds the rows of Database Explorer for what stands elsewhere, and Scroll from Editor of its header (docs/desktop-05790-files-menus.md): the data of a table chooses the row
// of that table, a query console and a SQL file the row of their data source. It reads only what the tree has, and nothing connects for it.

const { contained } = require('../project-files');
const { definitionObject } = require('./object-tab-names');
const { isSourceRow, rowSource } = require('./row-source');
const { targetOf } = require('./tree-objects');
const { treePlace } = require('./tree-place');

const VIEW = 'rocketbrain.databases', SCROLL = 'rocketbrain.database.scrollFromEditor';
const same = (a, b) => a !== undefined && b !== undefined && String(a).toLowerCase() === String(b).toLowerCase();

function createExplorerRows(vscode, { database, dbConnections }) {
  const live = () => dbConnections.liveConsoles, childrenOf = async row => await database.databaseExplorerChildren(row) ?? [];
  const names = () => [...(dbConnections.list?.() ?? []).map(item => ({ id: item.id, name: item.profile.name })), ...live()?.rows?.() ?? []];
  const idOf = row => row.ddlSourceId ?? live()?.ofNode(row)?.id ?? rowSource(row)?.id;
  /** The row of a data source, also in a folder of sources. */
  async function source(id) {
    const look = async rows => {
      for (const row of rows) {
        if (isSourceRow(row) || row.kind === 'ddl-source') { if (same(idOf(row), id)) return row; continue; }
        const inside = (row.kind === 'group' || typeof row.folderPath === 'string') && await look(await childrenOf(row)); if (inside) return inside;
      }
      return undefined;
    };
    return id === undefined ? undefined : look(await childrenOf());
  }
  /** The row of a table or a view; that of its data source where the tree does not show it, as it was not read or a filter hides it. */
  async function object(id, { schema, name, kind }) {
    // MySQL and MariaDB rows have addresses, which are found without opening every row above them.
    const known = database.sources?.has?.(id) ? await database.liveRows?.rowOf({ sourceId: id, schema, kind, name }) : undefined; if (known) return known;
    const top = await source(id); if (!top) return undefined;
    const isOnTheWay = row => {
      const place = treePlace(row)?.place;
      return place === 'schema' ? schema === undefined || targetOf(row)?.name === schema : row.prefixFolder ? ['tables', 'views'].includes(place) : place === `${kind}s`;
    };
    const look = async rows => {
      for (const row of rows) { const found = targetOf(row); if (found?.kind === kind && found.name === name && (schema === undefined || found.schema === undefined || found.schema === schema)) return row; }
      for (const row of rows) if (isOnTheWay(row)) { const inside = await look(await childrenOf(row)); if (inside) return inside; }
      return undefined;
    };
    return await look(await childrenOf(top)) ?? top;
  }
  /** The row of a schema, that of its one schema for an engine without any; undefined where the tree does not show it. */
  async function schema(id, name) {
    if (database.sources?.has?.(id)) return database.liveRows?.rowOf({ sourceId: id, schema: name, kind: 'schema', name });
    const top = await source(id), look = async (rows, depth = 0) => {
      for (const row of rows) if (treePlace(row)?.place === 'schema') { if (row.schemaName === '' || same(targetOf(row)?.name, name)) return row; } else if (depth < 1 && row.kind === 'source-folder' && !row.objectKind) { const inside = await look(await childrenOf(row), depth + 1); if (inside) return inside; }
      return undefined;
    };
    return top && look(await childrenOf(top));
  }
  /** Opens Database Explorer when it is closed, and chooses the row there. */
  async function reveal(row) {
    if (!row || await database.revealDatabaseTreeItem?.(row)) return Boolean(row);
    await vscode.commands.executeCommand(`${VIEW}.focus`);
    return await database.revealDatabaseTreeItem?.(row) === true;
  }
  /** The row of what the editor in front shows. */
  async function ofEditor() {
    const table = database.frontTable?.(); if (table?.sourceId !== undefined) return object(table.sourceId, table);
    const document = vscode.window.activeTextEditor?.document, uri = document?.uri ?? vscode.window.tabGroups?.activeTabGroup?.activeTab?.input?.uri; if (!uri) return undefined;
    // A definition names its data source as the tab does. Two sources with one name can't be told apart by it.
    const made = definitionObject(uri), named = made ? names().filter(item => item.name === made.source) : [];
    if (named.length === 1) {
      const kind = /^\/Database\/[^/]+\/[^/]+\/(table|view)s\//u.exec(uri.path)?.[1];
      return kind ? object(named[0].id, { schema: made.schema, name: made.name, kind }) : source(named[0].id);
    }
    const id = document && database.consoleSourceId?.(document) || live()?.ofFile?.(uri)?.id || database.describeEditorFile?.(uri)?.profileId;
    if (id) return source(id);
    const ddl = uri.scheme === 'file' && dbConnections.ddlSources?.store?.list().find(item => item.files.some(file => contained(file, uri.fsPath)));
    return ddl ? source(ddl.id) : undefined;
  }
  return { idOf, object, schema, ofEditor, reveal, revealSource: async id => reveal(await source(id)), source };
}

function registerScrollFromEditor(vscode, rows) {
  return vscode.commands.registerCommand(SCROLL, async () => {
    if (!vscode.workspace.isTrusted) return false;
    try { return await rows.reveal(await rows.ofEditor()); } catch (error) { void vscode.window.showErrorMessage(`Scroll from Editor: ${error.message}`); return false; }
  });
}

module.exports = { SCROLL, createExplorerRows, registerScrollFromEditor };
