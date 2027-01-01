'use strict';

const { joinPath, pathMeans, problemOf, splitPath } = require('./virtual-objects');

// The virtual columns and foreign keys of a table in its Modify window (src/db/table-editor-vscode.js): what the window shows of the external objects
// file, and what its changes mean for that file. They never go into the model of the table, which is what statements are written from.

const fold = name => String(name).toLowerCase(), same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
/** The part of an address above the name of the table: its catalog and its schema, where the engine has them. */
const above = ({ catalog, schema }) => [catalog, schema].filter(part => part !== undefined && part !== '');

/** A path as the window writes it: the name alone for a table of the same schema. */
function targetText(target, address) {
  if (!target?.length) return '';
  const name = target.at(-1); return !name.includes('.') && pathMeans(target, { ...address, name }, true) ? name : joinPath(target);
}
/** The path that a text in the window means. What is left out is that of the table itself. */
function targetPath(text, address) {
  const word = String(text ?? '').trim(); if (!word) return undefined;
  const parts = splitPath(word); if (!parts) throw Error(`${word} is not the name of a table.`);
  const own = above(address), missing = own.length + 1 - parts.length; return missing > 0 ? [...own.slice(0, missing), ...parts] : parts;
}

/** What the window gets: { virtualColumns, virtualKeys, targets }. Columns of a key go by their ids, so that they follow a column that gets another name. */
function windowParts({ address, columns = [], keys = [], tables = [] }, model) {
  const idOf = name => (model.columns.find(column => column.name === name) ?? model.columns.find(column => fold(column.name) === fold(name)))?.id;
  return { virtualColumns: columns.map(({ name, expression }, at) => ({ id: `vc${at + 1}`, name, expression })), targets: tables,
    virtualKeys: keys.map(({ name, target, from, to }, at) => ({ id: `vk${at + 1}`, name: name ?? '', table: targetText(target, address), columns: from.map((column, index) => { const id = idOf(column); return { ...(id === undefined ? { text: column } : { column: id }), target: to[index] ?? '' }; }) })) };
}

/** The names that changed with the table: as renameExternal of virtual-objects.js takes them, the columns first. */
function renamesOf({ address }, before, model) {
  const columns = before.columns.flatMap(({ id, name }) => { const now = model.columns.find(column => column.id === id)?.name; return now === undefined || now === name ? [] : [[name, now]]; });
  return [...columns.length ? [{ rename: { kind: 'column', address, columns } }] : [], ...model.table.name === before.table.name ? [] : [{ rename: { kind: 'table', address, name: model.table.name } }]];
}
/** A key or a column of the file as it stands there after these renames. */
function afterRenames(kind, part, { address }, before, model) {
  if (kind !== 'key' || !part.target) return part;
  const renamed = new Map(before.columns.map(({ id, name }) => [fold(name), model.columns.find(column => column.id === id)?.name ?? name])), to = list => list.map(name => renamed.get(fold(name)) ?? name), isOwn = pathMeans(part.target, address);
  return { ...part, from: to(part.from), ...(isOwn && { to: to(part.to), target: [...part.target.slice(0, -1), model.table.name] }) };
}

/**
 * The changes of the file for what the window holds now, each as changeExternal takes it. Dropped parts come first, so that a new one can have the name of an old one. Throws
 * with a sentence when a part makes no sense, before anything was changed.
 */
function changesOf(virtual, before, model, now) {
  const { parts, columns = [], keys = [] } = virtual, address = { ...virtual.address, name: model.table.name }, dropped = [], changed = [], added = [];
  const nameOf = ({ column, text }) => (column === undefined ? text : model.columns.find(item => item.id === column)?.name) ?? '';
  const partOf = { column: ({ name, expression }) => ({ name: String(name ?? '').trim(), expression: String(expression ?? '') }),
    key: ({ name, table, columns: list = [] }) => ({ ...(String(name ?? '').trim() && { name: String(name).trim() }), target: targetPath(table, address), from: list.map(nameOf), to: list.map(column => String(column.target ?? '').trim()) }) };
  for (const [kind, given, first, list] of [['column', columns, parts.virtualColumns, now.virtualColumns ?? []], ['key', keys, parts.virtualKeys, now.virtualKeys ?? []]]) {
    const names = [];
    for (const [at, { id }] of first.entries()) if (!list.some(part => part.id === id)) dropped.push({ kind, address, before: afterRenames(kind, given[at], virtual, before, model) });
    for (const part of list) {
      const at = first.findIndex(item => item.id === part.id), old = at < 0 ? undefined : given[at];
      // A key that was not touched stays as it is, also one that leads nowhere any more.
      if (old && same(part, first[at])) { names.push(old.name); continue; }
      const after = partOf[kind](part), problem = problemOf(kind, after, names); if (problem) throw Error(problem);
      names.push(after.name); (old ? changed : added).push({ kind, address, ...(old && { before: afterRenames(kind, old, virtual, before, model) }), after });
    }
  }
  return [...dropped, ...changed, ...added];
}

module.exports = { changesOf, renamesOf, targetPath, targetText, windowParts };
