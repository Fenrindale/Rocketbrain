'use strict';

// Project only the names and structure used by Database Explorer. A saved row
// cannot supply a command, a query, or the text of an object's definition.
const { createHash } = require('node:crypto');
const { NAME_KEYS } = require('./jdbc-schema-names');

function sqliteTarget(id, revision, file) {
  return { id: `sqlite:${id}`, target: createHash('sha256').update(JSON.stringify(['sqlite', revision, file])).digest('hex') };
}

function jdbcTarget(row) {
  return { id: `jdbc:${row.id}`, target: createHash('sha256').update(JSON.stringify([row.engine, row.revision, row.server])).digest('hex') };
}

const name = value => typeof value === 'string' && value.length > 0;
const named = item => name(item?.name);
const list = (values, test) => Array.isArray(values) && values.every(test);
const numbered = item => named(item) || item?.name === null && Number.isSafeInteger(item.number) && item.number > 0;
const part = item => ({ name: item.name, ...(Number.isSafeInteger(item.number) && { number: item.number }) });
const key = item => numbered(item) && list(item.columns, name);
// A type can be a slice of CREATE TABLE or even contain SQL literals (ENUM).
// Keep simple type names, sizes and array brackets only.
const typeName = value => typeof value === 'string' && value.length <= 4096 &&
  /^[\p{L}\p{N}_$ .,[\]()]+$/u.test(value) && !/\b(?:DEFAULT|CHECK|COMMENT|SELECT|GENERATED|AS)\b/iu.test(value) ? value : '';
const sameJdbcObject = (a, b) => a && b && a.catalog === b.catalog && a.schema === b.schema && a.name === b.name && a.kind === b.kind;

// A JDBC catalog contains a numbered table list, plus names from the schemas
// that were read and the list of all schemas. No connection id, profile, server metadata, comment or SQL is kept.
function keepJdbc(value, loadedAt) {
  const identifier = text => typeof text === 'string' && text.length <= 4096 && !text.includes('\0');
  const location = item => identifier(item?.catalog ?? '') && identifier(item?.schema ?? '');
  const place = item => ({ catalog: item?.catalog, schema: item?.schema });
  const names = (items, test) => items?.length <= 5000 && list(items, item => named(item) && identifier(item.name) && test(item));
  if (!location(value.connection) || !names(value.objects, item => location(item) && name(item.kind) && identifier(item.kind))) return;
  const result = { jdbc: true, loadedAt, connection: place(value.connection), truncated: value.truncated === true,
    objects: value.objects.map(item => {
      const detail = keepJdbcDetail(item.detail);
      return { ...place(item), name: item.name, kind: item.kind, ...(detail && { detail }) };
    }) };
  const namesIn = from => {
    const found = {};
    for (const key of NAME_KEYS) {
      if (from[key] === undefined) continue;
      if (!names(from[key], item => key !== 'routines' || ['FUNCTION', 'PROCEDURE'].includes(item.type))) return;
      found[key] = from[key].map(item => ({ name: item.name, ...(key === 'routines' && { type: item.type, ...(item.table === true && { table: true }) }) }));
      found[`${key}Truncated`] = from[`${key}Truncated`] === true;
    }
    return found;
  };
  const own = namesIn(value), isSchema = text => name(text) && identifier(text);
  if (!own) return;
  Object.assign(result, own);
  if (value.schemas !== undefined) {
    if (!list(value.schemas, isSchema) || value.schemas.length > 2000) return;
    Object.assign(result, { schemas: [...value.schemas], schemasTruncated: value.schemasTruncated === true });
  }
  if (value.withoutCurrent === true) result.withoutCurrent = true;
  if (value.others !== undefined) {
    if (!list(value.others, one => isSchema(one?.name)) || value.others.length > 200) return;
    result.others = [];
    for (const one of value.others) { const found = namesIn(one); if (!found) return; result.others.push({ name: one.name, ...found }); }
  }
  return result;
}

/** Only a table actually read in Explorer has parts. Never infer a table with
 * zero columns from a dropped table or a read overtaken by Disconnect. */
function keepJdbcDetail(detail) {
  if (!detail?.columns?.length || detail.gone || detail.truncated) return;
  const saved = keepObject({ name: 'object', kind: 'table', columns: detail.columns, keys: detail.keys ?? [],
    foreignKeys: detail.foreignKeys ?? [], indexes: detail.indexes ?? [], checks: detail.checks ?? [], triggers: detail.triggers ?? [] });
  if (!saved) return;
  const { columns, keys, foreignKeys, indexes, checks, triggers } = saved;
  // An index can stand in for a unique key. Keep only named columns, never an expression.
  const fields = new Set(columns.map(column => column.name));
  const simple = keys.filter(item => item.columns.every(column => fields.has(column)));
  return { columns, keys: simple, foreignKeys, indexes, checks, triggers,
    ...((detail.keysTruncated || simple.length !== keys.length) && { keysTruncated: true }),
    ...((detail.indexesTruncated || saved.indexesTruncated) && { indexesTruncated: true }),
    ...(detail.checksTruncated && { checksTruncated: true }), ...(detail.triggersTruncated && { triggersTruncated: true }) };
}

function keepObject(item) {
  if (!named(item) || !['table', 'virtual table', 'view'].includes(item.kind) ||
      !list(item.columns, named) || !list(item.keys, key) ||
      !list(item.foreignKeys, link => key(link) && name(link.table) && list(link.referenced, name)) ||
      !list(item.indexes, index => named(index) && list(index.columns, column => typeof column === 'string')) ||
      !list(item.checks, numbered) || !list(item.triggers, named)) return;
  const fields = new Set(item.columns.map(column => column.name));
  // SQLite reports expressions as index parts, too. Do not write those expressions to disk.
  const indexes = item.indexes.filter(index => index.columns.every(column => fields.has(column)));
  return {
    name: item.name, kind: item.kind, system: item.system === true,
    columns: item.columns.map(column => ({ name: column.name, type: typeName(column.type),
      nullable: column.nullable !== false, primaryKey: column.primaryKey === true, indexed: column.indexed === true,
      foreignKey: column.foreignKey === true, autoIncrement: column.autoIncrement === true })),
    keys: item.keys.map(entry => ({ ...part(entry), primary: entry.primary === true, columns: entry.columns.slice() })),
    foreignKeys: item.foreignKeys.map(link => ({ ...part(link), table: link.table,
      ...(name(link.schema) && { schema: link.schema }), columns: link.columns.slice(), referenced: link.referenced.slice() })),
    indexes: indexes.map(index => ({ name: index.name, unique: index.unique === true, automatic: index.automatic === true, columns: index.columns.slice() })),
    checks: item.checks.map(part), triggers: item.triggers.map(part),
    ...(item.columnsTruncated === true && { columnsTruncated: true }),
    ...((item.indexesTruncated === true || indexes.length !== item.indexes.length) && { indexesTruncated: true })
  };
}

/** An outline read from a file is subject to the same checks as one about to be written. */
function keepOutline(value) {
  if (typeof value?.loadedAt !== 'string' || !Number.isFinite(Date.parse(value.loadedAt))) return;
  const loadedAt = new Date(value.loadedAt).toISOString();
  if (value.jdbc === true) return keepJdbc(value, loadedAt);
  if (!Array.isArray(value.schemas) || value.schemas.length !== 1 || value.schemas[0]?.name !== 'main' || !Array.isArray(value.schemas[0].objects)) return;
  const objects = value.schemas[0].objects.map(keepObject);
  if (objects.some(item => !item)) return;
  const server = {};
  for (const key of ['collations', 'modules', 'routines']) {
    const rows = value.server?.[key] ?? [];
    if (!list(rows, named)) return;
    server[key] = rows.map(row => ({ name: row.name,
      ...(key === 'routines' && Number.isInteger(row.arguments) && row.arguments >= -1 && row.arguments <= 32767 && { arguments: row.arguments }) }));
  }
  return { loadedAt, schemas: [{ name: 'main', objects }], server };
}

module.exports = { keepOutline, keepJdbcDetail, sqliteTarget, jdbcTarget, sameJdbcObject };
