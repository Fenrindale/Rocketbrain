'use strict';

const { createTreeRows, kindOf } = require('./source-tree');
const { typeText } = require('./column-type');
const { tellingError } = require('./jdbc-safe-error');
const { NAME_KEYS, schemaNames } = require('./jdbc-schema-names');

/** What the worker of a driver reads of a data source at most (runtime/jdbc/DriverWorker.java, TABLES). */
const CUT = 'Only the first 5,000 tables and views of this data source are shown.';

/** What a driver told about a table, as the folders of Database Explorer need it. */
function driverDetail(detail, dialect) {
  // The table was dropped after it was listed.
  if (detail.gone) return unread();
  const keys = detail.keys ?? [], foreignKeys = detail.foreignKeys ?? [], indexes = detail.indexes ?? [];
  const fold = name => String(name).toLowerCase(), keyed = new Set(keys.filter(key => key.primary).flatMap(key => key.columns).map(fold));
  const linked = new Set(foreignKeys.flatMap(key => key.columns).map(fold)), indexed = new Set(indexes.flatMap(index => index.columns).map(name => fold(name).replace(/ desc$/u, '')));
  const unique = indexes.filter(index => index.unique && !keys.some(key => key.columns.map(fold).join() === index.columns.map(fold).join()));
  return { ...detail,
    columns: detail.columns.map(column => ({ name: column.name, type: typeText(column, dialect), nullable: column.nullable !== false, comment: column.comment, defaultValue: column.defaultValue,
      autoIncrement: column.autoIncrement === true, ...(column.identity && { identity: column.identity }), ...(column.generated && { generated: true }),
      ...(column.generation && { generation: column.generation }),
      primaryKey: keyed.has(fold(column.name)), foreignKey: linked.has(fold(column.name)), indexed: indexed.has(fold(column.name)) })),
    keys: [...keys, ...unique.map(index => ({ name: index.name, primary: false, columns: index.columns }))].map((key, at) => ({ ...key, number: at + 1 })),
    foreignKeys: foreignKeys.map((key, at) => ({ ...key, number: at + 1 })), indexes };
}

/**
 * What a row tells once its data source has another connection than the one the row was read with: nothing. It names no columns, so
 * that the writer of a definition (src/db/jdbc-ddl.js) does not take it for a table that has none. Database Explorer asks the row in its place then (belowNow).
 */
const unread = () => ({});

/**
 * The rows of the saved data sources of one engine. Kinds, context values and commands start with `name`, which is its dialect as well.
 *
 * `tooltip` gets the profile. `opened(row)` is the open catalog of a source: { revision, connectionId, connection, objects }, or nothing.
 * `describe(target)` reads a table. `openable(object, opened)` says whether the engine can open its data.
 */
function createEngineTree(vscode, { name, context = name, adapter, options, kept, tooltip, opened, describe = target => adapter.describeObject(target), openable = () => true, more }) {
  const rows = createTreeRows(vscode, options), { Collapsed, None } = vscode.TreeItemCollapsibleState;
  let seen;
  const session = row => {
    const now = opened ? opened(row) : adapter.session?.(row.id);
    if (!now || !opened && (now.profileId !== row.id || now.revision !== row.revision)) return undefined;
    const status = adapter.status?.(row.id);
    if (status?.connectionId === now.connectionId && status?.loadedAt) return { ...now, loadedAt: status.loadedAt };
    if (seen?.connectionId !== now.connectionId) seen = { connectionId: now.connectionId, at: new Date().toISOString() };
    return { ...now, loadedAt: seen.at };
  };
  function outline(row, now) {
    const current = () => (adapter.status?.(row.id) ?? session(row))?.connectionId === now.connectionId;
    const schemas = schemasOf(now.objects, now.connection, (object, index) => {
      const target = { profileId: row.id, revision: row.revision, connectionId: now.connectionId, objectIndex: index, object: { ...object } }, data = openable(object, now);
      return { row: { kind: `${name}-object`, objectTarget: target, isCurrent: current, contextValue: `rocketbrain.${context}Object${data ? '' : 'ReadOnly'}`,
          ...(data && { command: { command: `rocketbrain.${context}.openObject`, title: 'Open Data', arguments: [target] } }) },
        details: async () => {
          if (!current()) return unread();
          const [detail, extra] = await Promise.all([describe(target), more?.(target)]).catch(error => {
            if (!current()) return [];
            throw tellingError(error);
          });
          if (!current()) return unread();
          const result = { ...driverDetail(detail, name), ...extra };
          kept?.detail(row.id, target, result);
          return result;
        } };
    }, now);
    return { schemas, loadedAt: now.loadedAt, truncated: now.truncated, dialect: name, current };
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
          node.description = schemaCount(outline(row, now).schemas.length, now);
          // The row may be older than the connection its source has now.
          node.children = () => { const next = session(row); return next ? schemaRows(rows, node, outline(row, next)) : []; };
        } else {
          node.command = { command: `rocketbrain.${context}.openSaved`, title: 'Connect', arguments: [{ profileId: row.id, revision: row.revision }] };
          if (kept) node.children = () => kept.children(node, rows);
        }
        return node;
      });
    }
  };
}

/** What stands behind the name of a connected source: how many of its schemas are shown, and of how many. */
function schemaCount(shown, catalog) {
  const { schemas, schemasTruncated } = catalog ?? {}, all = schemas?.length ?? 0;
  return all > shown || schemasTruncated ? `${shown} of ${all}${schemasTruncated ? '+' : ''}` : String(shown);
}

/**
 * The schemas of the objects a driver listed. `read(object, index)` gives the rest of an object's row. One that is `nameless` holds objects of
 * which the driver names neither a schema nor a catalog, as Firebird's does: its name is for the eye only. A schema that was read is there
 * without an object as well.
 */
function schemasOf(objects, connection, read, catalog) {
  const schemas = new Map(), named = new Set([connection?.schema]), current = connection?.schema || connection?.catalog || 'default';
  objects.forEach((object, index) => {
    if (typeof object?.name !== 'string' || !object.name) return;
    const own = object.schema || object.catalog, name = own || current;
    if (own) named.add(own);
    if (!schemas.has(name)) schemas.set(name, []);
    schemas.get(name).push({ name: object.name, kind: kindOf(object.kind), comment: object.comment, ...read(object, index) });
  });
  const others = new Map((catalog?.others ?? []).map(one => [one.name, one]));
  if (!schemas.size && !others.size && !catalog?.withoutCurrent) { schemas.set(current, []); named.add(connection?.catalog); }
  if (!schemas.has(current) && !catalog?.withoutCurrent && (others.size || NAME_KEYS.some(key => catalog?.[key]?.length || catalog?.[`${key}Truncated`]))) schemas.set(current, []);
  for (const name of others.keys()) { named.add(name); if (!schemas.has(name)) schemas.set(name, []); }
  return [...schemas].sort(([one], [other]) => one < other ? -1 : 1).map(([name, found]) => ({ name, objects: found,
    ...(!named.has(name) && { nameless: true }), ...schemaNames(name === current ? catalog : others.get(name)) }));
}

/** The row of a source whose schemas were all hidden. A press on it asks which ones to show. */
const noSchemas = (rows, parent) => rows.row(parent, 'No schemas selected', { id: 'none', kind: 'source-empty', description: '…', command: { command: 'rocketbrain.db.explorer.selectSchema', title: 'Manage Shown Schemas', arguments: [parent] } });

/**
 * The rows below a connected source, made by `rows` (src/db/source-tree.js). The row of a nameless schema gets an empty `schemaName`: that is
 * what the statements written for its objects take (src/db/tree-objects.js), and they must not hold a name the engine does not know. Where the
 * driver had more tables than were read, no folder of them is known to be whole: they say so, and `cutNote` is what a statement for all of them tells.
 */
function schemaRows(rows, parent, outline) {
  if (!outline.schemas.length) return [noSchemas(rows, parent)];
  const nameless = new Set(outline.schemas.filter(schema => schema.nameless).map(schema => schema.name));
  const viewDdl = ['h2', 'hsqldb', 'derby', 'postgresql', 'firebird', 'duckdb'].includes(outline.dialect);
  const marked = found => {
    for (const row of found) {
      const isSchema = row.kind === 'source-schema';
      if (isSchema && row.lastKnown) row.contextValue = 'rocketbrain.jdbcOutline';
      if (isSchema && outline.loadedAt) row.introspectedAt = outline.loadedAt;
      if (isSchema && outline.ticket) row.outlineTicket = outline.ticket;
      if (isSchema && outline.current) row.isCurrent = outline.current;
      if (isSchema && nameless.has(row.label)) row.schemaName = '';
      if (isSchema && viewDdl) row.viewDdl = true;
      if (outline.truncated && (isSchema || row.kind === 'source-folder' && row.objectKind)) {
        Object.assign(row, { cutNote: CUT, tooltip: CUT, ...(!isSchema && { description: `${row.description ?? 0}+` }) });
      }
      if (row.children && row.kind === 'source-folder' && !row.objectKind || isSchema && outline.truncated) { const { children } = row; row.children = () => marked(children()); }
    }
    return found;
  };
  const found = rows.outlineRows(parent, outline);
  return nameless.size || outline.current || outline.truncated || viewDdl || outline.schemas.some(schema => schema.lastKnown) ? marked(found) : found;
}

module.exports = { createEngineTree, driverDetail, noSchemas, schemasOf, schemaCount, schemaRows, unread };
