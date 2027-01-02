'use strict';

// What is dragged out of Database Explorer and what can be let go there. An editor gets the names of the rows; a schema gets a copy of the tables, or the
// files that are let go on it, for which the Import window opens. Nothing is read and no data source is connected before something is let go.

const { treePlace, upwards } = require('./tree-place');
const { isFolder, targetOf } = require('./tree-objects');
const { STYLE, levelOf } = require('./sql-suggest');

const VIEW = 'rocketbrain.databases', DRAGGED = `application/vnd.code.tree.${VIEW}`, TEXT = 'text/plain', URIS = 'text/uri-list';
const DATA = new Set(['table', 'view', 'tables', 'views']);
const placeOf = row => row && treePlace(row)?.place;

/** The object a row is about: its own, or the one that a folder belongs to. */
function named(row) {
  const place = placeOf(row); if (!place) return undefined;
  return isFolder(place) ? [...upwards(row.parent)].find(at => { const own = placeOf(at); return own && !isFolder(own); }) : row;
}
const same = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();
/**
 * The names of the rows, one below the other, as they are. With a `style` (STYLE of sql-suggest.js and dragDrop, all of them always, collisions or never) a table can have its
 * schema before it and a column its table; "collisions" is for those of the rows that share a name.
 */
function textOf(rows, style) {
  const targets = rows.map(row => { const own = named(row); return own && targetOf(own); }).filter(target => target?.name !== undefined && target.name !== '');
  return targets.map(target => {
    const isColumn = target.kind === 'column', owner = isColumn ? target.table : ['table', 'view', 'function', 'procedure', 'routine'].includes(target.kind) ? target.schema : undefined, level = style && owner ? levelOf(style, isColumn ? 'table' : 'schema', 'dragDrop') : 'never';
    const isShared = () => targets.some(other => other !== target && other.kind === target.kind && same(other.name, target.name) && !same(isColumn ? other.table : other.schema, owner));
    return level === 'always' || level === 'collisions' && isShared() ? `${owner}.${target.name}` : target.name;
  }).join('\n');
}

/** Where something that is let go on a row can go: 'schema', 'table' for files only, or nothing. */
function takes(row) {
  const place = placeOf(row); if (!place) return undefined;
  if (place === 'table') return 'table';
  return placeOf(named(row)) === 'schema' ? 'schema' : undefined;
}
/** The files of a list of addresses. A tab or a row of another view can have an address that is no file. */
const filesOf = (vscode, text) => text.split(/\r?\n/u).filter(line => line && !line.startsWith('#')).map(line => { try { return vscode.Uri.parse(line, true); } catch { return undefined; } }).filter(uri => uri?.scheme === 'file').slice(0, 100);

function createExplorerDrag(vscode) {
  return {
    dragMimeTypes: [TEXT], dropMimeTypes: [DRAGGED, URIS, 'files'],
    handleDrag(rows, data) {
      const read = vscode.workspace?.getConfiguration?.('rocketbrain.sql.completion'), text = textOf(rows, { schema: read?.get('schema') ?? STYLE.schema, table: read?.get('table') ?? STYLE.table, dragDrop: read?.get('dragDrop') ?? 'collisions' });
      if (text) data.set(TEXT, new vscode.DataTransferItem(text));
      // The editor makes a text of an array, for which the rows with their parents are not made.
      data.set(DRAGGED, new vscode.DataTransferItem({ rows: [...rows], toJSON: () => '' }));
    },
    async handleDrop(target, data) {
      const place = takes(target), rows = data.get(DRAGGED)?.value?.rows; if (!place) return;
      if (Array.isArray(rows)) {
        const tables = rows.filter(row => DATA.has(placeOf(row)));
        if (place === 'schema' && tables.length) await vscode.commands.executeCommand('rocketbrain.db.tree.dropInto', target, [target], { rows: tables });
        return;
      }
      const files = filesOf(vscode, String(await data.get(URIS)?.asString() ?? ''));
      if (files.length) await vscode.commands.executeCommand('rocketbrain.db.tree.dropInto', target, [target], { files: files.map(uri => uri.fsPath) });
    }
  };
}

module.exports = { createExplorerDrag, textOf };
