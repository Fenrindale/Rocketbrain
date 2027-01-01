'use strict';

// The objects behind the rows of Database Explorer and the statements its context menu writes for them. The layout of the statements and
// their order were observed in DataGrip 2026.3 with SQLite and MariaDB (_local/qa-0313/observed.md). For the other engines the same
// statements are written with the words of the engine.

const { randomUUID } = require('node:crypto');
const { treePlace, upwards } = require('./tree-place');
const { mysqlName } = require('./mysql-ddl');
const { sqliteName } = require('./live/sqlite-definition');
const { quoteName } = require('./grid-statements');
const { inOrder } = require('./table-ddl');

const isFolder = place => place.endsWith('s');
const SCHEMAS = new Set(['schema', 'catalogSchema', 'source-schema']);
const labelOf = row => typeof row?.label === 'string' ? row.label : row?.label?.label;
/** The kind of a target as a message says it. */
const said = ({ kind, type, words }) => { const word = words?.word ?? (kind === 'foreignKey' ? 'foreign key' : type ?? kind); return `${/^[aeio]/u.test(word) ? 'an' : 'a'} ${word}`; };

/** The object or the part of an object a row stands for: { kind, schema, name, table, columns, primary, text, unique, number, type }. */
function targetOf(node) {
  const found = treePlace(node);
  if (!found || isFolder(found.place)) return undefined;
  const rows = [...upwards(node)], schemaRow = rows.find(row => SCHEMAS.has(row.kind)), at = rows.find(row => row.table || row.objectTarget || row.kind === 'catalogObject');
  const listed = at?.objectTarget?.object ?? at?.object, own = listed ?? at?.table;
  // The row of the schema has an empty name where the engine has no schemas (src/db/engine-tree.js). No statement may hold its label then.
  const schema = listed?.schema || listed?.catalog || (schemaRow?.schemaName ?? (labelOf(schemaRow) || node.catalogDatabase)) || undefined;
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

const fold = name => String(name).toLowerCase();
/** The rows without those that stand below another one of them: what is done to a table is done to its columns. */
const outermost = rows => {
  // A row that was read again is another object with the same id.
  const ids = new Set(rows.map(row => row.id).filter(Boolean));
  return rows.filter(row => ![...upwards(row)].some(at => at !== row && (rows.includes(at) || ids.has(at.id))));
};

/** What a table is linked to: { schema, table } of each foreign key. The row of the table reads it, one after the other. */
async function linksOfRows(tables) {
  const found = [];
  for (const { node } of tables) found.push(node.table?.foreignKeys?.map(link => ({ table: link.referencedTable })) ?? (await node.details?.())?.foreignKeys ?? []);
  return found;
}
/**
 * Targets in the order they can be emptied or dropped in. Before tables go the parts of others and the views, and one that refers to others stands
 * before them. `read(tables)` gives the foreign keys of each table. A table that another one of these refers to gets `isReferred`.
 */
async function dependentsFirst(targets, read = linksOfRows) {
  if (targets.length < 2) return targets;
  const isOrdered = target => ['table', 'view'].includes(target.kind), objects = targets.filter(isOrdered), tables = objects.filter(target => target.kind === 'table');
  if (!tables.length) return targets;
  const links = new Map(tables.length < 2 ? [] : (await read(tables)).map((found, at) => [tables[at], found]));
  const refersTo = (one, other) => links.get(one)?.some(link => fold(link.table) === fold(other.name) && (!link.schema || !other.schema || fold(link.schema) === fold(other.schema))) === true;
  const marked = objects.map(target => objects.some(other => other !== target && refersTo(other, target)) ? { ...target, isReferred: true } : target);
  // `refersTo` knows the objects as they came.
  const own = new Map(marked.map((target, at) => [target, objects[at]]));
  return [...targets.filter(target => !isOrdered(target)), ...inOrder(marked, target => target.kind === 'view' ? [] : marked.filter(other => other.kind === 'view' || refersTo(own.get(other), own.get(target))).map(other => other.name))];
}

/** How a source writes names. `current` is the schema it works in, whose name is not needed, `naming` what its driver said of names (quoteName). */
function namesOf({ family, dialect, current, naming }) {
  const label = family === 'mysql' ? name => mysqlName(name, dialect, 'IGNORE_SPACE') : family === 'sqlite' ? sqliteName : name => quoteName(name, dialect, naming);
  const prefix = (target, qualify = 'auto') => target.schema && (qualify === 'always' || qualify === 'auto' && target.schema !== current) ? `${label(target.schema)}.` : '';
  return { family, dialect, label, prefix, ...(naming && { naming }) };
}

/** The table a part is in. A statement for a part must never be written without it. */
function tableOf(target) {
  if (!target.table) throw Error(`Database Explorer does not know the table of ${target.name ?? 'this part'}. Refresh Database Explorer.`);
  return target.table;
}
const alter = (table, change) => `alter table ${table}\n    ${change};`;

/** The engine whose words a source takes. MySQL, MariaDB and SQLite are the same behind a JDBC driver, and CockroachDB speaks as PostgreSQL. */
const engineOf = ({ family, dialect }) => family === 'jdbc' ? { mariadb: 'mysql', cockroach: 'postgresql' }[dialect] ?? dialect : family;
const OBJECTS = ['table', 'view', 'index', 'trigger', 'procedure', 'function', 'schema'];
/**
 * What each engine takes in DROP. `exists` and `cascade`: the kinds that can stand with IF EXISTS and CASCADE; for the others the choice changes
 * nothing. `unnamed`: a primary key can be dropped without its name. `never`: what stays in a table as long as the table. MySQL, MariaDB and SQLite
 * are written as the original was seen to do, H2, HSQLDB, Derby, PostgreSQL, Firebird and DuckDB took these forms, the rest is from the manuals.
 */
const DROPS = {
  mysql: { exists: OBJECTS.filter(kind => kind !== 'index'), cascade: ['table', 'view'] },
  sqlite: { exists: OBJECTS, cascade: [], never: ['key'], name: 'SQLite' },
  h2: { exists: OBJECTS, cascade: ['table', 'view', 'constraint'], unnamed: true },
  hsqldb: { exists: OBJECTS, cascade: ['table', 'view', 'column', 'constraint'], unnamed: true },
  derby: { exists: [], cascade: ['column'], unnamed: true },
  postgresql: { exists: OBJECTS, cascade: ['table', 'view', 'index', 'trigger', 'column', 'constraint'] },
  firebird: { exists: [], cascade: [] },
  duckdb: { exists: OBJECTS, cascade: [], never: ['key', 'foreignKey', 'check'], name: 'DuckDB' },
  sqlserver: { exists: OBJECTS, cascade: [] },
  oracle: { exists: [], cascade: ['table', 'view', 'column', 'constraint'], unnamed: true },
  clickhouse: { exists: OBJECTS, cascade: [], never: ['key'], name: 'ClickHouse' }
};
const OTHER_DROPS = { exists: OBJECTS, cascade: ['table', 'view'], unnamed: true };

/** ALTER TABLE of SQLite takes a foreign key out of a table since 3.54.0. Before that it took a check only. `version`: that of the SQLite that comes with this Node.js. */
const dropsForeignKeys = version => { const [major, minor] = String(version ?? '').split('.').map(Number); return !(major < 3 || major === 3 && minor < 54); };

function dropSql(target, names, { qualify = 'auto', ifExists = false, cascade = false, sqlite = process.versions.sqlite } = {}) {
  const { label } = names, { kind, name } = target, engine = engineOf(names), form = Object.hasOwn(DROPS, engine) ? DROPS[engine] : OTHER_DROPS;
  const before = names.prefix(target, qualify), exists = ifExists && form.exists.includes(kind) ? 'if exists ' : '';
  const others = of => !cascade || !form.cascade.includes(of) ? '' : engine === 'oracle' && of !== 'constraint' ? ' cascade constraints' : ' cascade';
  const table = () => before + label(tableOf(target));
  switch (kind) {
    // ClickHouse has one word for its views.
    case 'table': case 'view': return `drop ${engine === 'clickhouse' ? kind : target.type ?? kind} ${exists}${before}${label(name)}${others(kind)};`;
    case 'procedure': case 'function': return `drop ${kind} ${exists}${before}${label(name)};`;
    case 'trigger': return engine === 'postgresql' ? `drop trigger ${exists}${label(name)} on ${table()}${others(kind)};` : `drop trigger ${exists}${before}${label(name)};`;
    case 'index':
      if (engine === 'clickhouse') return alter(table(), `drop index ${label(name)}`);
      if (engine === 'mysql' || engine === 'sqlserver') return `drop index ${exists}${name === 'PRIMARY' ? '`PRIMARY`' : label(name)} on ${table()};`;
      return `drop index ${exists}${before}${label(name)}${others(kind)};`;
    case 'schema': return `drop schema ${exists}${label(name)};`;
    // A routine, a sequence, a type and the like: src/db/engine-definitions.js says what its DROP is made of.
    case 'named': {
      const { word, exists: takesExists, cascade: also, given = '', behind, on, name: own = name } = target.words, title = on ? `${label(own)} on ${before}${label(on)}` : `${before}${label(own)}${given}`;
      return `drop ${word} ${ifExists && takesExists ? 'if exists ' : ''}${title}${cascade && also ? ` ${also}` : ''}${behind ? ` ${behind}` : ''};`;
    }
    // Derby would drop the views and constraints that need the column with it and not say so.
    case 'column': return alter(table(), (engine === 'firebird' ? `drop ${label(name)}` : `drop column ${label(name)}`) + (engine === 'derby' && !cascade ? ' restrict' : others(kind)));
    case 'key': case 'foreignKey': case 'check': {
      if (form.never?.includes(kind)) throw Error(`${form.name} cannot drop ${said(target)} from a table.`);
      if (names.family === 'sqlite' && kind === 'foreignKey' && !dropsForeignKeys(sqlite)) throw Error(`SQLite ${sqlite} cannot drop a foreign key from a table. Take it out in Modify Table…, which makes the table again.`);
      if (engine === 'mysql' && kind !== 'check') return alter(table(), kind === 'foreignKey' ? `drop foreign key ${label(name)}` : target.primary ? 'drop primary key' : `drop key ${label(name)}`);
      if (name) return alter(table(), `drop constraint ${label(name)}${others('constraint')}`);
      if (target.primary && form.unnamed) return alter(table(), 'drop primary key');
      throw Error(`The name of this ${target.primary ? 'primary key' : said(target).replace(/^an? /u, '')} is not known, and it can only be dropped by its name.`);
    }
    default: throw Error(`Rocketbrain has no statement to drop ${said(target)}.`);
  }
}

/** The statement that reads a materialized view of PostgreSQL again. `noData` leaves it empty. */
const refreshSql = (target, names, { qualify = 'auto', noData = false } = {}) => `refresh materialized view ${names.prefix(target, qualify)}${names.label(target.name)}${noData ? ' with no data' : ''};`;

// SQLite and Firebird have no TRUNCATE.
const NO_TRUNCATE = new Set(['sqlite', 'firebird']);
const truncateSql = (target, names, { useDelete = false } = {}) => {
  const table = names.prefix(target) + names.label(target.name), engine = engineOf(names);
  // The manual of ClickHouse knows no DELETE without a WHERE.
  return useDelete || NO_TRUNCATE.has(engine) ? `delete\nfrom ${table}${engine === 'clickhouse' ? '\nwhere true' : ''};` : `truncate table ${table};`;
};

// These refuse TRUNCATE for a table that another one refers to, also when that one is empty.
const REFERRED = new Set(['h2', 'derby', 'sqlserver', 'oracle']);
/** The statements that empty the tables dependentsFirst gave. Tables of PostgreSQL that refer to each other can only be named together. */
function truncateAll(targets, names, { useDelete = false } = {}) {
  const engine = engineOf(names), isLinked = targets.some(target => target.isReferred);
  if (isLinked && !useDelete && engine === 'postgresql') return [`truncate table ${targets.map(target => names.prefix(target) + names.label(target.name)).join(', ')};`];
  return targets.map(target => truncateSql(target, names, { useDelete: useDelete || Boolean(target.isReferred) && REFERRED.has(engine) }));
}

/** The choices of Confirm Drop and Truncate Table that change a statement for one of these objects: { ifExists, cascade, useDelete }. */
function choicesFor(targets, names) {
  const changes = (write, choice) => targets.some(target => write(target, names) !== write(target, names, { [choice]: true }));
  return { ifExists: changes(dropSql, 'ifExists'), cascade: changes(dropSql, 'cascade'), useDelete: targets.every(({ kind }) => kind === 'table') && changes(truncateSql, 'useDelete') };
}

const quoted = text => `'${String(text).replaceAll("'", "''")}'`, inSchema = (column, schema) => schema ? ` and ${column} = ${quoted(schema)}` : '';
const keysBy = index => (table, schema) => `select ${index}, CONSTRAINT_NAME from INFORMATION_SCHEMA.TABLE_CONSTRAINTS where CONSTRAINT_TYPE = 'UNIQUE' and TABLE_NAME = ${quoted(table)}${inSchema('TABLE_SCHEMA', schema)}`;
/** Asks for the unique constraints of a table: the name of the index, then that of the constraint. H2, Derby and Firebird do not make them alike. */
const UNIQUE_KEYS = {
  h2: keysBy('INDEX_NAME'), hsqldb: keysBy('CONSTRAINT_NAME'), postgresql: keysBy('CONSTRAINT_NAME'), duckdb: keysBy('CONSTRAINT_NAME'),
  derby: (table, schema) => `select g.CONGLOMERATENAME, c.CONSTRAINTNAME from SYS.SYSCONSTRAINTS c join SYS.SYSKEYS k on k.CONSTRAINTID = c.CONSTRAINTID join SYS.SYSCONGLOMERATES g on g.CONGLOMERATEID = k.CONGLOMERATEID ` +
    `join SYS.SYSTABLES t on t.TABLEID = c.TABLEID join SYS.SYSSCHEMAS s on s.SCHEMAID = t.SCHEMAID where c.TYPE = 'U' and t.TABLENAME = ${quoted(table)}${inSchema('s.SCHEMANAME', schema)}`,
  firebird: table => `select trim(RDB$INDEX_NAME), trim(RDB$CONSTRAINT_NAME) from RDB$RELATION_CONSTRAINTS where RDB$CONSTRAINT_TYPE = 'UNIQUE' and RDB$RELATION_NAME = ${quoted(table)}`
};
/**
 * The targets with their unique keys as DROP needs them. A driver tells of a unique key only by its index, so the engine is asked for the
 * constraint behind it. An index without a constraint is dropped as an index. `source`: { names, lend } of src/db/tree-objects-vscode.js.
 */
async function withConstraints(targets, { names, lend }) {
  const ask = UNIQUE_KEYS[engineOf(names)], isAsked = target => target.kind === 'key' && !target.primary && Boolean(target.name);
  if (names.family !== 'jdbc' || !ask || !targets.some(isAsked)) return targets;
  return lend(async service => {
    const sessionId = 'keys-' + randomUUID(), found = [];
    await service.openSession(sessionId, { readOnly: true });
    try {
      for (const target of targets) {
        if (!isAsked(target)) { found.push(target); continue; }
        const { rows } = await service.query(ask(tableOf(target), target.schema), { ...service.consoleQueryLimits, sessionId, maxRows: 1000 });
        // Of Derby the row has the name of the constraint already.
        const [, constraint] = rows.find(([, name]) => name === target.name) ?? rows.find(([index]) => index === target.name) ?? [];
        found.push(constraint === undefined ? { ...target, kind: 'index' } : { ...target, name: constraint });
      }
    } finally { await Promise.resolve(service.closeSession(sessionId)).catch(() => {}); }
    return found;
  });
}

const statements = list => list.map(sql => sql.trim()).join('\n\n');

const text = value => `'${value.replaceAll("'", "''")}'`, spRename = (path, name, kind) => `exec sp_rename ${text(path)}, ${text(name)}${kind ? `, '${kind}'` : ''};`;
/**
 * How the engines rename what is no table and no column: { view, index, trigger, constraint }, each of (own, name, plain, { table, from }). `own` is the object as a
 * statement names it, `table` its table and `from` its name without its schema. PostgreSQL and H2 took these, those of Oracle and SQL Server are from the manuals.
 */
const constraint = (_own, name, _plain, { table, from }) => alter(table, `rename constraint ${from} to ${name}`), renameOf = word => (own, name) => `alter ${word} ${own} rename to ${name};`;
const RENAME_MORE = {
  // DataGrip writes the views of PostgreSQL as tables here.
  postgresql: { view: (own, name) => alter(own, `rename to ${name}`), index: renameOf('index'), trigger: (_own, name, _plain, { table, from }) => `alter trigger ${from} on ${table} rename to ${name};`, constraint },
  h2: { view: renameOf('view'), index: renameOf('index'), constraint },
  oracle: { index: renameOf('index'), trigger: renameOf('trigger'), constraint },
  sqlserver: { view: (own, _name, plain) => spRename(own, plain), index: (_own, _name, plain, { table, from }) => spRename(`${table}.${from}`, plain, 'INDEX'), trigger: (own, _name, plain) => spRename(own, plain), constraint: (own, _name, plain) => spRename(own, plain) }
};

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
    const into = ['mysql', 'clickhouse'].includes(engineOf(names)) ? before : '';
    return name => [to(own, into + label(name), name)];
  }
  if (target.kind === 'column') {
    const table = before + label(tableOf(target)), to = RENAME.column[dialect] ?? ((own, from, name) => alter(own, `rename column ${from} to ${name}`));
    return name => [to(table, label(target.name), label(name), name)];
  }
  if (names.family === 'jdbc') {
    const isConstraint = ['key', 'foreignKey', 'check'].includes(target.kind), to = RENAME_MORE[engineOf(names)]?.[isConstraint ? 'constraint' : target.kind];
    if (!to) throw Error(`Rocketbrain cannot rename ${said(target)} of this engine.`);
    if (!target.name) throw Error(`The name of this ${target.primary ? 'primary key' : said(target).replace(/^an? /u, '')} is not known, so it cannot be renamed.`);
    const from = label(target.name), more = { from, table: target.table && before + label(tableOf(target)) };
    if (!more.table && (isConstraint || ['index', 'trigger'].includes(target.kind))) tableOf(target);
    return name => [to(before + from, label(name), name, more)];
  }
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

module.exports = { targetOf, targetsOf, tablesOf, outermost, dependentsFirst, namesOf, dropSql, refreshSql, truncateSql, truncateAll, choicesFor, withConstraints, renamer, template, statements, isFolder };
