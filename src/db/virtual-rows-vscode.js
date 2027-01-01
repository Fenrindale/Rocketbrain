'use strict';

const { treePlace, upwards } = require('./tree-place');
const { targetOf } = require('./tree-objects');

// What can be done with the virtual rows of Database Explorer, and New > Virtual Column, Virtual Foreign Key and Virtual View of the rows around them
// (docs/desktop-05920-virtual-objects.md). All of it changes the external objects file of the source (src/db/virtual-objects-vscode.js) and no server.

const PARTS = { column: 'virtualColumns', key: 'virtualKeys' }, NOUNS = { column: 'virtual column', key: 'virtual foreign key', view: 'virtual view' };
const TREE = 'rocketbrain.db.tree.', NOT_THERE = 'This virtual object is no longer in the file. Refresh Database Explorer.';
const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
/** The row of the server a virtual one stands below: that of its table, its view or its schema. */
const ownerOf = row => [...upwards(row)].find(at => !at.virtualKind);

/**
 * sourceOf, inSchema, several and copy are those of tree-objects-vscode.js. editors: the windows of table-editor-vscode.js. isWritten(source, row): whether the window can write the
 * table of a row. Without that only its virtual parts can be changed there.
 */
function createVirtualRows(vscode, { virtualObjects, execute, editors, sourceOf, inSchema, several, isWritten, copy }) {
  const store = () => { if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using virtual objects.'); if (!virtualObjects) throw Error('Virtual objects are not available here.'); return virtualObjects; };
  const placeOf = row => { const place = store().placeOf(ownerOf(row) ?? row); if (!place) throw Error('Select a table, a view or a schema in Database Explorer.'); return place; };
  const virtual = item => { if (!item?.virtualKind) throw Error('Select a virtual object in Database Explorer.'); return item; };

  /** Opens the window of the table of a row, at a part of it or with a new one: `how` is that of windowOf in virtual-objects-vscode.js. */
  async function openVirtual(row, _items, how = {}) {
    if (row?.virtualKind) return execute(`${TREE}openVirtual`, ownerOf(row), undefined, how);
    const place = placeOf(row); if (place.kind === 'schema') throw Error('Select a table or a view in Database Explorer.');
    const source = inSchema(sourceOf(row), place.schema), own = await store().windowOf(place.id, place, { ...how, isOnly: place.kind !== 'table' || !isWritten(source, row) });
    return editors.open(source, { schema: place.schema, name: place.name, virtual: own });
  }
  function newPart(kind) {
    const name = kind === 'key' ? 'newVirtualForeignKey' : 'newVirtualColumn';
    return (item, items) => {
      if (item?.virtualKind) return execute(TREE + name, ownerOf(item));
      const rows = several(item, items), place = placeOf(rows[0]), columns = [];
      // A key begins with the chosen columns of its table.
      if (kind === 'key') for (const row of rows) if (treePlace(row)?.place === 'column') { const at = placeOf(row); if (at.id === place.id && at.schema === place.schema && at.name === place.name) columns.push(targetOf(row).name); }
      return openVirtual(rows[0], undefined, { add: { kind: PARTS[kind], columns } });
    };
  }
  async function viewWindow(row, view) {
    const { id, catalog, schema } = placeOf(row), objects = store(), address = objects.addressOf({ catalog, schema });
    // An engine without schemas has nothing its virtual views could stand below.
    if (schema === undefined) throw Error('Select a schema in Database Explorer.');
    await objects.ready(id); const { views } = objects.partsAt({ id, kind: 'schema', catalog, schema });
    if (view && !views.some(item => same(item, view))) throw Error(NOT_THERE);
    return editors.openVirtualView({ id, name: objects.sourceOf(id).name }, { schema, address, view, taken: views.filter(item => !view || item.name !== view.name).map(item => item.name), place: () => objects.placeFor(id), store: changes => objects.change(id, changes) });
  }
  const newVirtualView = item => { if (item?.virtualKind) return execute(`${TREE}newVirtualView`, ownerOf(item)); return viewWindow(several(item)[0]); };

  /** The parts a virtual row stands for: itself, or all of its folder. */
  function partsOf(row) {
    const place = placeOf(row), kind = row.virtualKind, all = store().partsAt(place)[{ column: 'columns', key: 'keys', view: 'views' }[kind]] ?? [];
    return { place, kind, all, parts: row.kind === 'virtual-object' ? [row.virtual] : all };
  }
  async function modify(item) {
    const { kind, all, parts } = partsOf(virtual(item)), at = all.findIndex(part => same(part, parts[0])); if (at < 0) throw Error(NOT_THERE);
    return kind === 'view' ? viewWindow(ownerOf(item), all[at]) : openVirtual(ownerOf(item), undefined, { chosen: { kind: PARTS[kind], at } });
  }
  /** Takes the chosen virtual objects out of their files at once, as the original does. The message can bring them back. */
  async function drop(item, items) {
    const rows = items?.length > 1 && items.includes(item) ? items.filter(row => row.virtualKind) : [virtual(item)], bySource = new Map(), seen = new Set(); let count = 0;
    for (const row of rows) { const { place, kind, parts } = partsOf(row); for (const part of parts) {
      const key = JSON.stringify([place.id, place.schema, place.name, kind, part]); if (seen.has(key)) continue; seen.add(key); count++;
      if (!bySource.has(place.id)) bySource.set(place.id, []); bySource.get(place.id).push({ kind, address: store().addressOf(place), before: part });
    } }
    if (!count) throw Error(NOT_THERE);
    for (const [id, changes] of bySource) await store().change(id, changes, { quiet: true });
    const [[, [first]]] = bySource, said = count > 1 ? `${count} virtual objects were` : `The ${NOUNS[first.kind]}${first.before.name ? ` ${first.before.name}` : ''} was`;
    void Promise.resolve(vscode.window.showInformationMessage(`${said} dropped. The server was not changed.`, 'Undo')).then(async answer => {
      if (answer === 'Undo') for (const [id, changes] of bySource) await store().change(id, changes.map(({ before, ...change }) => ({ ...change, after: before })), { quiet: true });
    }).catch(error => { void vscode.window.showErrorMessage(error.message); });
    return { state: 'dropped' };
  }
  /** The rows of the table, or those of the query of a virtual view. */
  async function editData(item) {
    if (virtual(item).virtualKind !== 'view') return execute(`${TREE}editData`, ownerOf(item));
    if (item.kind !== 'virtual-object') throw Error('Select a virtual view in Database Explorer.');
    const { id, schema } = placeOf(item); return store().openView(id, { schema, view: item.virtual });
  }
  const goToDdl = item => { if (virtual(item).virtualKind === 'view') throw Error('A virtual view has no DDL: the server does not know of it.'); return execute(`${TREE}goToDdl`, ownerOf(item)); };
  function copyReference(item, items) {
    const rows = items?.length > 1 && items.includes(item) ? items.filter(row => row.kind === 'virtual-object') : [virtual(item)];
    return copy(rows.map(row => { const { schema, name } = placeOf(row), { label } = sourceOf(ownerOf(row)).names; return [schema, name, row.virtual?.name].filter(part => part !== undefined && part !== '').map(label).join('.'); }).join('\n'));
  }
  /** Tools > Edit External Objects File, of any row of a source that has such a file. */
  async function externalFile(item) {
    const id = store().idOf(item), file = id === undefined ? undefined : await store().fileOf(id); if (!file) throw Error('This data source has no file of external objects yet. It gets one with its first virtual object.');
    return vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(file)), { preview: false });
  }
  const refresh = item => execute(`${TREE}refresh`, ownerOf(virtual(item))), newConsole = item => execute(`${TREE}newConsole`, ownerOf(virtual(item)));
  return { tree: { newVirtualColumn: newPart('column'), newVirtualForeignKey: newPart('key'), newVirtualView, openVirtual, externalFile }, rows: { modify, drop, editData, goToDdl, copyReference, refresh, newConsole } };
}

module.exports = { createVirtualRows, ownerOf };
