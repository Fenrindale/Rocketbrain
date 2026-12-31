'use strict';

// What is dragged out of Database Explorer and what can be let go there. An editor gets the names of the rows; a schema gets a copy of the tables, or the
// files that are let go on it, for which the Import window opens. Nothing is read and no data source is connected before something is let go.

const { treePlace, upwards } = require('./tree-place');
const { isFolder, targetOf } = require('./tree-objects');

const VIEW = 'rocketbrain.databases', DRAGGED = `application/vnd.code.tree.${VIEW}`, TEXT = 'text/plain', URIS = 'text/uri-list';
const DATA = new Set(['table', 'view', 'tables', 'views']);
const placeOf = row => row && treePlace(row)?.place;

/** The object a row is about: its own, or the one that a folder belongs to. */
function named(row) {
  const place = placeOf(row); if (!place) return undefined;
  return isFolder(place) ? [...upwards(row.parent)].find(at => { const own = placeOf(at); return own && !isFolder(own); }) : row;
}
/** The names of the rows, one below the other, as they are and without the schema or the table before them. */
const textOf = rows => rows.map(row => { const own = named(row); return own && targetOf(own)?.name; }).filter(name => name !== undefined && name !== '').join('\n');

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
      const text = textOf(rows);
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
