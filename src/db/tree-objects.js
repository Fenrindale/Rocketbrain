'use strict';

// The objects behind the rows of Database Explorer and the statements its context menu writes for them. The layout of the statements and
// their order were observed in DataGrip 2026.3 with SQLite and MariaDB (_local/qa-0313/observed.md). For the other engines the same
// statements are written with the words of the engine.

const { treePlace, upwards } = require('./tree-place');
const { mysqlName } = require('./mysql-ddl');
const { sqliteName } = require('./live/sqlite-definition');
const { quoteName } = require('./grid-statements');
const { inOrder } = require('./table-ddl');

const isFolder = place => place.endsWith('s');
const SCHEMAS = new Set(['schema', 'catalogSchema', 'source-schema']);
const labelOf = row => typeof row?.label === 'string' ? row.label : row?.label?.label;

/** The object or the part of an object a row stands for: { kind, schema, name, table, columns, primary, text, unique, number, type }. */
function targetOf(node) {
  const found = treePlace(node);
  if (!found || isFolder(found.place)) return undefined;
  const rows = [...upwards(node)], schemaRow = rows.find(row => SCHEMAS.has(row.kind)), at = rows.find(row => row.table || row.objectTarget || row.kind === 'catalogObject');
  const own = at?.objectTarget?.object ?? at?.object ?? at?.table, schema = at?.object?.schema ?? (at?.objectTarget && (own.schema || own.catalog)) ?? schemaRow?.schemaName ?? (labelOf(schemaRow) || node.catalogDatabase);
  const target = { family: found.family, kind: found.place, schema, other: found.other, node };
  if (found.place === 'schema') return { ...target, name: schema };
  if (['table', 'view', 'routine'].includes(found.place)) {
    const type = String(own.kind ?? '').toLowerCase();
    return { ...target, kind: found.place === 'routine' ? type : found.place, name: own.name, ...(/materialized/u.test(type) && { type: 'materialized view' }) };
  }
  const part = node.element ?? node.column;
  return { ...target, name: part.name, number: part.number, table: node.owner ?? own?.name, tableKind: /view/iu.test(own?.kind ?? '') ? 'view' : 'table', columns: part.columns, primary: part.primary, unique: part.unique, text: part.text };
}

/** Everything a row stands for. A folder stands for what is in it, where `children(row)` gives the rows below a row. */
async function targetsOf(node, children) {
  const found = treePlace(node);
  if (!found) return [];
  if (!isFolder(found.place)) return [targetOf(node)];
  return (await Promise.all((await children(node)).map(row => targetsOf(row, children)))).flat();
}

/** The tables of a schema, of a folder of tables, or the table itself. */
async function tablesOf(node, children) {
  const place = treePlace(node)?.place;
  if (place === 'table') return [targetOf(node)];
  if (place !== 'schema' && place !== 'tables') return [];
  const inside = (await children(node)).filter(row => ['table', 'tables'].includes(treePlace(row)?.place));
  return (await Promise.all(inside.map(row => tablesOf(row, children)))).flat();
}

/** Tables in the order they can be emptied or dropped in: one that refers to others stands before them. */
async function dependentsFirst(targets) {
  if (targets.length < 2 || !targets.every(target => ['table', 'view'].includes(target.kind))) return targets;
  const fold = name => String(name).toLowerCase();
  const refs = new Map(await Promise.all(targets.map(async ({ name, node }) => {
    const links = node.table?.foreignKeys?.map(link => link.referencedTable) ?? (await node.details?.())?.foreignKeys?.map(link => link.table) ?? [];
    return [name, links.map(fold)];
  })));
  return inOrder(targets, target => targets.filter(other => refs.get(other.name).includes(fold(target.name))).map(other => other.name));
}

/** How a source writes names. `current` is the schema it works in, whose name is not needed. */
function namesOf({ family, dialect, current }) {
  const label = family === 'mysql' ? name => mysqlName(name, dialect, 'IGNORE_SPACE') : family === 'sqlite' ? sqliteName : name => quoteName(name, dialect);
  const prefix = (target, qualify = 'auto') => target.schema && (qualify === 'always' || qualify === 'auto' && target.schema !== current) ? `${label(target.schema)}.` : '';
  return { family, dialect, label, prefix };
}

const alter = (table, change) => `alter table ${table}\n    ${change};`;

function dropSql(target, names, { qualify = 'auto', ifExists = false, cascade = false } = {}) {
  const { label } = names, before = names.prefix(target, qualify), exists = ifExists ? 'if exists ' : '', table = target.table && before + label(target.table);
  switch (target.kind) {
    case 'table': case 'view': return `drop ${target.type ?? target.kind} ${exists}${before}${label(target.name)}${cascade && names.family !== 'sqlite' ? ' cascade' : ''};`;
    case 'procedure': case 'function': case 'trigger': return `drop ${target.kind} ${exists}${before}${label(target.name)};`;
    case 'index': return names.family === 'mysql' || names.dialect === 'sqlserver' ? `drop index ${target.name === 'PRIMARY' ? '`PRIMARY`' : label(target.name)} on ${table};` : `drop index ${exists}${before}${label(target.name)};`;
    case 'schema': return `drop schema ${exists}${label(target.name)};`;
    case 'column': return alter(table, `drop column ${label(target.name)}`);
    case 'key': return alter(table, target.primary ? 'drop primary key' : `drop key ${label(target.name)}`);
    case 'foreignKey': return alter(table, `drop foreign key ${label(target.name)}`);
    case 'check': return alter(table, `drop constraint ${label(target.name)}`);
    default: throw Error(`Rocketbrain has no statement to drop a ${target.kind}.`);
  }
}

/** SQLite has no TRUNCATE. */
const truncateSql = (target, names, { useDelete = false } = {}) => {
  const table = names.prefix(target) + names.label(target.name);
  return useDelete || names.family === 'sqlite' ? `delete\nfrom ${table};` : `truncate table ${table};`;
};

const statements = list => list.map(sql => sql.trim()).join('\n\n');

// The engines do not share these statements.
const RENAME = {
  table: {
    mysql: (table, name) => `rename table ${table} to ${name};`, mariadb: (table, name) => `rename table ${table} to ${name};`, clickhouse: (table, name) => `rename table ${table} to ${name};`, derby: (table, name) => `rename table ${table} to ${name};`,
    sqlserver: (table, _name, plain) => `exec sp_rename '${table.replaceAll("'", "''")}', '${plain.replaceAll("'", "''")}';`, firebird: undefined
  },
  column: {
    h2: (table, from, name) => alter(table, `alter column ${from} rename to ${name}`), hsqldb: (table, from, name) => alter(table, `alter column ${from} rename to ${name}`), firebird: (table, from, name) => alter(table, `alter column ${from} to ${name}`),
    derby: (table, from, name) => `rename column ${table}.${from} to ${name};`, sqlserver: (table, from, _name, plain) => `exec sp_rename '${`${table}.${from}`.replaceAll("'", "''")}', '${plain.replaceAll("'", "''")}', 'COLUMN';`
  }
};

/** A name no object has. Statements written with it get the real one in its place. */
const PLACEHOLDER = 'rocketbrain\u0001name';

/**
 * Gives a function that lists the statements for a new name. `script(target, { renamed })` writes the statement that makes the object
 * again under another name; it is asked once, for the parts an engine cannot rename.
 */
async function renamer(target, names, script) {
  const { label, dialect } = names, before = names.prefix(target);
  if (target.kind === 'table' || target.kind === 'view' && names.family === 'mysql') {
    const own = before + label(target.name), to = Object.hasOwn(RENAME.table, dialect) ? RENAME.table[dialect] : (table, name) => alter(table, `rename to ${name}`);
    if (!to) throw Error('This engine cannot rename a table.');
    // These move the table into the schema of its new name, and without one into the schema the connection works in.
    const into = names.family === 'mysql' || dialect === 'clickhouse' ? before : '';
    return name => [to(own, into + label(name), name)];
  }
  if (target.kind === 'column') {
    const table = before + label(target.table), to = RENAME.column[dialect] ?? ((own, from, name) => alter(own, `rename column ${from} to ${name}`));
    return name => [to(table, label(target.name), label(name), name)];
  }
  if (names.family === 'jdbc') throw Error(`Rocketbrain cannot rename a ${target.kind} of this engine.`);
  const made = (await script(target, { renamed: PLACEHOLDER, qualified: before !== '' })).trim(), held = label(PLACEHOLDER);
  if (!made.includes(held)) throw Error(`${target.name} cannot be renamed.`);
  return name => [dropSql(target, names), made.replaceAll(held, () => label(name))];
}

const snippet = text => text.replace(/[\\$}]/gu, '\\$&');
/** The templates of SQL Scripts. The name of the table is the first field, then the gaps follow. */
function template(kind, target, names, columns = []) {
  const name = snippet(names.prefix(target) + names.label(target.name)), table = `\${1:${name}}`, list = snippet(columns.map(names.label).join(', '));
  switch (kind) {
    case 'selectAll': return `select *\nfrom ${table};`;
    case 'selectFirst': return names.dialect === 'sqlserver' ? `select top \${2} *\nfrom ${table};` : `select *\nfrom ${table}\n${['oracle', 'derby', 'firebird'].includes(names.dialect) ? 'fetch first $2 rows only' : 'limit $2'};`;
    case 'insertRows': return `insert into ${table} (${list})\nvalues ($2);`;
    case 'updateRows': return `update ${table}\nset $2 = $3\nwhere$4;`;
    case 'deleteRows': return `delete\nfrom ${table}\nwhere$2;`;
    case 'viewDefinition': return `create view \${2:new_view} as\nselect *\nfrom ${table};`;
    default: throw Error(`There is no template ${kind}.`);
  }
}

module.exports = { targetOf, targetsOf, tablesOf, dependentsFirst, namesOf, dropSql, truncateSql, renamer, template, statements, isFolder };
