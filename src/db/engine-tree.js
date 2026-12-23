'use strict';

const { createTreeRows, kindOf } = require('./source-tree');
const { typeText } = require('./column-type');

/** What a driver told about a table, as the folders of Database Explorer need it. */
function driverDetail(detail) {
  const keys = detail.keys ?? [], foreignKeys = detail.foreignKeys ?? [], indexes = detail.indexes ?? [];
  const fold = name => String(name).toLowerCase(), keyed = new Set(keys.filter(key => key.primary).flatMap(key => key.columns).map(fold));
  const linked = new Set(foreignKeys.flatMap(key => key.columns).map(fold)), indexed = new Set(indexes.flatMap(index => index.columns).map(name => fold(name).replace(/ desc$/u, '')));
  const unique = indexes.filter(index => index.unique && !keys.some(key => key.columns.map(fold).join() === index.columns.map(fold).join()));
  return { ...detail,
    columns: detail.columns.map(column => ({ name: column.name, type: typeText(column), nullable: column.nullable !== false, comment: column.comment, defaultValue: column.defaultValue,
      autoIncrement: column.autoIncrement === true, primaryKey: keyed.has(fold(column.name)), foreignKey: linked.has(fold(column.name)), indexed: indexed.has(fold(column.name)) })),
    keys: [...keys, ...unique.map(index => ({ name: index.name, primary: false, columns: index.columns }))].map((key, at) => ({ ...key, number: at + 1 })),
    foreignKeys: foreignKeys.map((key, at) => ({ ...key, number: at + 1 })), indexes };
}

/**
 * What a row tells once its data source has another connection than the one the row was read with: nothing. It names no columns, so
 * that the writer of a definition (src/db/jdbc-ddl.js) does not take it for a table that has none. Database Explorer shows no rows below it either way.
 */
const unread = () => ({});

/**
 * The rows of the saved data sources of one engine. Kinds, context values and commands start with `name`.
 *
 * `tooltip` gets the profile. `opened(row)` is the open catalog of a source: { revision, connectionId, connection, objects }, or nothing.
 * `describe(target)` reads a table. `openable(object, opened)` says whether the engine can open its data.
 */
function createEngineTree(vscode, { name, context = name, adapter, options, tooltip, opened, describe = target => adapter.describeObject(target), openable = () => true, more }) {
  const rows = createTreeRows(vscode, options), { Collapsed, None } = vscode.TreeItemCollapsibleState;
  let seen;
  const session = row => {
    const now = opened ? opened(row) : adapter.session?.();
    if (!now || !opened && (now.profileId !== row.id || now.revision !== row.revision)) return undefined;
    if (seen?.connectionId !== now.connectionId) seen = { connectionId: now.connectionId, at: new Date().toISOString() };
    return { ...now, loadedAt: seen.at };
  };
  function outline(row, now) {
    const current = () => session(row)?.connectionId === now.connectionId;
    const schemas = schemasOf(now.objects, now.connection, (object, index) => {
      const target = { profileId: row.id, revision: row.revision, connectionId: now.connectionId, objectIndex: index, object: { ...object } }, data = openable(object, now);
      return { row: { kind: `${name}-object`, objectTarget: target, contextValue: `rocketbrain.${context}Object${data ? '' : 'ReadOnly'}`,
          ...(data && { command: { command: `rocketbrain.${context}.openObject`, title: 'Open Data', arguments: [target] } }) },
        details: async () => {
          if (!current()) return unread();
          const [detail, extra] = await Promise.all([describe(target), more?.(target)]);
          return current() ? { ...driverDetail(detail), ...extra } : unread();
        } };
    });
    return { schemas, loadedAt: now.loadedAt };
  }
  return {
    getChildren(parent) {
      if (!vscode.workspace.isTrusted) return [];
      if (parent) return parent.children?.() ?? [];
      return adapter.list().map(row => {
        const now = session(row), node = new vscode.TreeItem(row.profile.name, now ? Collapsed : None);
        Object.assign(node, { id: `${name}-profile:${row.id}`, kind: `${name}-profile`, profileId: row.id, profileRevision: row.revision,
          contextValue: `rocketbrain.${context}Profile${now ? 'Active' : ''}`, iconPath: new vscode.ThemeIcon('database'), tooltip: [row.profile.name, tooltip(row.profile)].filter(Boolean).join('\n') });
        if (now) {
          node.description = String(outline(row, now).schemas.length);
          // The row may be older than the connection its source has now.
          node.children = () => { const next = session(row); return next ? rows.outlineRows(node, outline(row, next)) : []; };
        } else node.command = { command: `rocketbrain.${context}.openSaved`, title: 'Connect', arguments: [{ profileId: row.id, revision: row.revision }] };
        return node;
      });
    }
  };
}

/** The schemas of the objects a driver listed. `read(object, index)` gives the rest of an object's row. */
function schemasOf(objects, connection, read) {
  const schemas = new Map(), current = connection?.schema || connection?.catalog || 'default';
  objects.forEach((object, index) => {
    if (typeof object?.name !== 'string' || !object.name) return;
    const name = object.schema || object.catalog || current;
    if (!schemas.has(name)) schemas.set(name, []);
    schemas.get(name).push({ name: object.name, kind: kindOf(object.kind), comment: object.comment, ...read(object, index) });
  });
  if (!schemas.size) schemas.set(current, []);
  return [...schemas].sort(([one], [other]) => one < other ? -1 : 1).map(([name, found]) => ({ name, objects: found }));
}

module.exports = { createEngineTree, driverDetail, schemasOf, unread };
