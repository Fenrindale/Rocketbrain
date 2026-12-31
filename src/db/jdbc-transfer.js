'use strict';

// Import uses a new connection, independent of the console and its open transaction.
// Choose only schemas already shown by Database Explorer. A live connection must
// still see the same catalog and the same kind of object when it starts the work.
const ENGINES = new Set(['postgresql', 'h2', 'hsqldb', 'derby', 'firebird']);
// DuckDB has no driver of its own in the window for data sources: one is a custom JDBC source with its URL.
const supported = item => item?.engine === 'custom-jdbc' ? item.dialect === 'duckdb' : ENGINES.has(item?.engine) && item.engine === item.dialect &&
  (item.engine !== 'postgresql' || item.importAllowed === true);
// What Database Explorer calls the only place of an engine without schemas. A statement must not hold the word.
const NAMELESS = 'default';
const userSchema = name => typeof name === 'string' && name.length > 0 && !/^(?:information_schema|pg_.*|sys(?:cat|cs_diag|cs_util|fun|ibm|proc|stat)?|sqlj|system_lobs)$/iu.test(name);
const baseTable = kind => /^(?:BASE )?TABLE$/iu.test(kind);
const changed = () => Error('The connection or table changed. Refresh Database Explorer and open Import again.');

/** Firebird names neither a schema nor a catalog. */
const isNameless = (snapshot, dialect) => dialect === 'firebird' && !snapshot.connection?.schema && !snapshot.others?.length && snapshot.objects.every(object => !object.schema);

function schemaNames(snapshot, dialect) {
  return [...catalogsOf(snapshot, dialect)].filter(([, catalogs]) => catalogs.size <= 1).map(([name]) => name).sort();
}

function catalogsOf(snapshot, dialect) {
  const all = new Map();
  if (!Array.isArray(snapshot?.objects)) return all;
  if (isNameless(snapshot, dialect)) return all.set(NAMELESS, new Set());
  const add = (schema, catalog) => {
    if (!userSchema(schema)) return;
    if (!all.has(schema)) all.set(schema, new Set());
    if (catalog) all.get(schema).add(catalog);
  };
  const current = snapshot.connection?.catalog;
  add(snapshot.connection?.schema, current);
  for (const { name } of snapshot.others ?? []) add(name, current);
  for (const object of snapshot.objects) {
    add(object.schema, current);
    add(object.schema, object.catalog);
  }
  return all;
}

function importPlace(places, schema) {
  if (places.has(NAMELESS) && places.size === 1 && (schema === '' || schema === NAMELESS) && !places.get(NAMELESS).size) return { schema: '', catalog: '', isNameless: true };
  const catalogs = places.get(schema);
  if (!catalogs) throw Error('Choose a user schema shown by Database Explorer.');
  if (catalogs.size > 1) throw Error('Choose a schema in just one catalog.');
  return { schema, catalog: [...catalogs][0] ?? '' };
}

function tableList(rows, { schema, catalog }) {
  const names = new Set(), tables = [];
  for (const row of rows) {
    if ((row.schema || '') !== schema || (row.catalog || '') !== catalog || !row.name || names.has(row.name)) throw changed();
    names.add(row.name);
    if (baseTable(row.kind)) tables.push({ name: row.name });
  }
  return { tables, names: [...names] };
}

function requireTable(info, { schema, catalog, name }) {
  if (!info || info.table !== name || (info.schema || '') !== schema || (info.catalog || '') !== catalog ||
      !info.columns?.length || new Set(info.columns.map(column => column.name)).size !== info.columns.length) throw changed();
  return info.columns;
}

function identifier(name, dialect) {
  if (typeof name !== 'string' || !name.trim() || /[\x00-\x1f]/u.test(name)) throw Error('Enter a valid table or column name.');
  if (dialect === 'firebird' && [...name].length > 63) throw Error('Choose a Firebird name of at most 63 characters.');
  if (dialect === 'postgresql' && Buffer.byteLength(name) > 63) throw Error('Choose a PostgreSQL name of at most 63 bytes to avoid truncation.');
  return name;
}

async function describe(service, session, { isNameless: _none, ...place }, name) {
  const info = await service.gridTable({ ...place, table: name, transfer: true }, session);
  const columns = requireTable(info, { ...place, name }), computed = await service.computedColumns?.({ ...place, name }, session) ?? [];
  return { columns: columns.map(({ name, type, nullable, primaryKey, generated, autoIncrement }) => ({
    name, type, notNull: !nullable, key: primaryKey, generated: generated || computed.includes(name), identity: autoIncrement
  })), key: info.key };
}

async function inspect(service, session, place, to) {
  const rows = await service.transferTables(place, session);
  const list = tableList(rows, place);
  if (to.table === undefined) return list;
  const table = list.tables.find(item => item.name === to.table);
  if (!table) {
    if (list.names.includes(to.table)) throw Error('Import requires a base table. Choose another name.');
    if (to.existing) throw changed();
    return list;
  }
  if (to.existing === false) throw changed();
  const { columns, key } = await describe(service, session.sessionId, place, to.table);
  if (to.existing && (columns.length !== to.columns.length || columns.some((column, index) => {
    const shown = to.columns[index];
    return column.name !== shown.name || column.type !== shown.type ||
      (column.generated || column.identity) && shown.from != null;
  }))) throw changed();
  return { ...list, shape: JSON.stringify([columns, key]), columns: columns.map(({ name, type, generated, identity }) => ({ name, type, ...(generated || identity ? { generated: true } : {}) })) };
}

// A driver can report a type alias, including a user-defined type. Only simple
// built-in types with numeric sizes may become part of an editable CREATE.
const SIMPLE = /^(?:smallint|integer|int|bigint|int128|u?hugeint|u(?:tiny|small|big)?int(?:eger)?|tinyint|real|double(?: precision)?|float|boolean|date|text|bytea|uuid|jsonb?|xml|long varchar(?: for bit data)?|longvarbinary|blob sub_type (?:text|binary|\d))$/iu;
const SIZED = /^(?:numeric|decimal|decfloat|(?:var)?char(?:acter)?(?: varying)?|(?:var)?binary(?: varying)?|(?:binary|character) large object|blob|clob|bit(?: varying)?)(?:\(\d+(?:,\s*-?\d+)?\))?(?: for bit data| character set [a-z][a-z0-9_]*)?$/iu;
const CLOCK = /^(?:time(?:stamp)?(?:tz|_ns|_ms|_s)?)(?:\(\d+\))?(?: (?:with|without) time zone)?$/iu;
function columnType(type) {
  const one = String(type).replace(/(?:\[\d*\])+$| array(?:\[\d+\])?$/iu, '');
  if (typeof type !== 'string' || type.length > 128 || !(SIMPLE.test(one) || SIZED.test(one) || CLOCK.test(one))) {
    throw Error('Enter a built-in column type, with an optional size or precision.');
  }
  return type;
}

// A refresh after CREATE updates the catalog id. Keep the login for the
// entire dialog, including the second and subsequent files of an import.
function destination(live, item) {
  const login = live.loginId?.(item);
  const { id, engine, revision, server } = item;
  const connected = () => {
    const now = live.find(id);
    if (!supported(now) || now.engine !== engine || now.revision !== revision || now.server !== server ||
        !now.active() || now.readOnly || live.loginId?.(now) !== login) throw changed();
    return now;
  };
  const check = () => {
    const snapshot = live.jdbcCatalog(connected());
    if (!snapshot?.connectionId) throw changed();
    return snapshot;
  };
  const first = check(), key = first.connectionId;
  const places = catalogsOf(first, item.dialect);
  const destination = schema => {
    const next = check();
    if (login == null && next.connectionId !== key) throw changed();
    const place = importPlace(places, schema);
    if (place.catalog !== importPlace(catalogsOf(next, item.dialect), schema).catalog) throw changed();
    return place;
  };
  destination.current = () => {
    if (login == null) {
      if (check().connectionId !== key) throw changed();
    } else connected();
  };
  destination.isNameless = isNameless(first, item.dialect);
  destination.schema = destination.isNameless ? NAMELESS : first.connection?.schema;
  return destination;
}

module.exports = { NAMELESS, supported, schemaNames, tableList, columnType, identifier, changed, destination, describe, inspect };
