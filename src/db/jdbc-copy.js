'use strict';

// Copy Table with more than the data, where a JDBC driver is on one of its sides: the statements that make the new table with the keys, references, checks,
// indexes, defaults and comments of its source. What an engine takes of them was tried on H2, HSQLDB, Derby, PostgreSQL, Firebird and DuckDB themselves.

const { indexesOf, jdbcTable } = require('./jdbc-ddl');
const { driverDetail } = require('./engine-tree');
const { createStatement, familyOf } = require('./data-transfer');
const { kindOf, literal, quoteName } = require('./grid-statements');
const { brackets, createIndex } = require('./table-ddl');
const { postgresqlChanges, readPostgresqlTable } = require('./postgresql-table-model');
const { isReserved } = require('./reserved-words');
const { tokenize } = require('./syntax/tokens');

const ENGINES = new Set(['postgresql', 'h2', 'hsqldb', 'derby', 'firebird', 'duckdb']);
const FOLDS = { postgresql: name => name.toLowerCase(), h2: name => name.toUpperCase(), hsqldb: name => name.toUpperCase(), derby: name => name.toUpperCase(), firebird: name => name.toUpperCase() };
// The names an engine gives by itself. The new table gets its own ones.
const MADE = { h2: /^CONSTRAINT_[0-9A-F]+$|^PRIMARY_KEY_[0-9A-F]+$|_INDEX_[0-9A-F]+$/iu, hsqldb: /^SYS_/u, derby: /^SQL\d{10,}-[0-9a-f-]{36}$/iu, firebird: /^(?:INTEG_\d+$|RDB\$)/u };
const SEQUENCE = /\bnextval\s*\(|\bnext\s+value\s+for\b|\bgen_id\s*\(/iu;
const text = (value, dialect) => literal(value, { kind: 'text' }, dialect), fold = name => String(name).toLowerCase();
/** An index or a constraint by its name, or by its columns where it has none. */
const called = (what, { name, columns }) => `${what} ${name ?? `(${columns.join(', ')})`}`;
const listed = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

// Reading.

// The driver of DuckDB says nothing of these.
async function duckdbParts(run, { schema, catalog, name }) {
  const at = `schema_name = ${text(schema, 'duckdb')} and table_name = ${text(name, 'duckdb')} and database_name = ${catalog ? text(catalog, 'duckdb') : 'current_database()'}`;
  const { rows: unique } = await run(`select to_json(constraint_column_names)::varchar from duckdb_constraints() where ${at} and constraint_type = 'UNIQUE' order by constraint_index`);
  const { rows: indexes } = await run(`select index_name, is_unique::varchar, sql from duckdb_indexes() where ${at} and sql is not null order by index_name`);
  return { keys: unique.map(([columns]) => ({ name: null, primary: false, columns: JSON.parse(columns) })),
    indexes: indexes.map(([index, isUnique, sql]) => ({ name: index, unique: isUnique === 'true', columns: indexParts(sql) })) };
}
/** What stands between the brackets of CREATE INDEX: the name of a column, or an expression with brackets. */
function indexParts(sql) {
  const { tokens } = tokenize(sql, 'duckdb'), on = tokens.findIndex(token => token.upper === 'ON'), open = tokens.findIndex((token, at) => at > on && token.value === '(' && token.kind === 'symbol'), parts = [];
  let depth = 0, held = [];
  for (const token of tokens.slice(open)) {
    if (token.kind === 'symbol' && token.value === '(' && !depth++) continue;
    if (token.kind === 'symbol' && token.value === ')' && !--depth) { parts.push(held); break; }
    if (token.kind === 'symbol' && token.value === ',' && depth === 1) { parts.push(held); held = []; } else held.push(token);
  }
  return parts.map(part => part.length === 1 ? part[0].value : sql.slice(part[0].start, part.at(-1).end));
}
/** What a copy needs to know of its source: { model } of PostgreSQL, { detail } of the others and, with `isPlain`, of every one. `run(sql)` runs in the session that reads the rows. */
async function readDefinition(service, run, { dialect, schema, catalog, name }, { isPlain = false } = {}) {
  if (dialect === 'postgresql' && !isPlain) {
    try { return await readPostgresqlTable(run, { schema, name }); }
    catch (error) { throw /PostgreSQL 12/u.test(error.message) ? Error('A copy with its structure needs PostgreSQL 12 or later. Use Data Only.') : error; }
  }
  const detail = driverDetail(await service.describe({ name, schema: schema || undefined, catalog: catalog || undefined, kind: 'TABLE' }), dialect);
  if (!detail.columns?.length) throw Error(`${name} was not found. Refresh Database Explorer.`);
  if (detail.truncated || detail.checksTruncated || detail.commentsTruncated) throw Error(`The driver could not tell the whole definition of ${name}. Use Data Only.`);
  if (dialect !== 'duckdb') return { detail };
  const { keys, indexes } = await duckdbParts(run, { schema, catalog, name });
  return { detail: { ...detail, keys: [...detail.keys, ...keys].map((key, at) => ({ ...key, number: at + 1 })), indexes } };
}

const NAMES = {
  postgresql: at => `select c.relname::text from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname::text = ${at}`,
  h2: at => `select INDEX_NAME from INFORMATION_SCHEMA.INDEXES where INDEX_SCHEMA = ${at} union select CONSTRAINT_NAME from INFORMATION_SCHEMA.TABLE_CONSTRAINTS where CONSTRAINT_SCHEMA = ${at}`,
  hsqldb: at => `select INDEX_NAME from INFORMATION_SCHEMA.SYSTEM_INDEXINFO where TABLE_SCHEM = ${at} union select CONSTRAINT_NAME from INFORMATION_SCHEMA.TABLE_CONSTRAINTS where CONSTRAINT_SCHEMA = ${at}`,
  derby: at => `select g.CONGLOMERATENAME from SYS.SYSCONGLOMERATES g join SYS.SYSSCHEMAS s on s.SCHEMAID = g.SCHEMAID where s.SCHEMANAME = ${at} and g.CONGLOMERATENAME is not null union select c.CONSTRAINTNAME from SYS.SYSCONSTRAINTS c join SYS.SYSSCHEMAS s on s.SCHEMAID = c.SCHEMAID where s.SCHEMANAME = ${at}`,
  firebird: () => 'select trim(RDB$INDEX_NAME) from RDB$INDICES where coalesce(RDB$SYSTEM_FLAG, 0) = 0 union select trim(RDB$CONSTRAINT_NAME) from RDB$RELATION_CONSTRAINTS',
  duckdb: at => `select index_name from duckdb_indexes() where schema_name = ${at} and database_name = current_database()`
};
/** The names that the indexes and constraints of a schema have already. */
async function takenNames(run, dialect, schema) {
  const found = await run(NAMES[dialect](text(schema, dialect)));
  if (found.truncated) throw Error('The destination has too many indexes. Use Data Only.');
  return found.rows.map(([name]) => name);
}

// Names.

/** Gives an index or a constraint its own name where that is free. The name of the table in it becomes that of the new one. */
function namer(taken, from, to, dialect) {
  const used = new Set(taken.map(fold)), most = dialect === 'derby' ? 128 : 63, size = name => dialect === 'postgresql' ? Buffer.byteLength(name) : name.length;
  return name => {
    if (name == null || name === '' || MADE[dialect]?.test(name)) return undefined;
    let next = name;
    if (used.has(fold(name))) {
      const stem = fold(name).startsWith(fold(from)) ? to + name.slice(from.length) : `${to}_${name}`;
      for (let number = 1; next === name || used.has(fold(next)); number++) {
        const end = number === 1 ? '' : `_${number}`; let room = stem;
        while (size(room + end) > most) room = [...room].slice(0, -1).join('');
        next = room + end;
      }
    }
    used.add(fold(next)); return next;
  };
}
/**
 * Writes the expressions of a table for its copy. `names` has the new name of each column, or undefined for one that is not copied. Gives { text, missing }. The name of the
 * table before a column goes away: HSQLDB writes it always. What stands before a bracket is a function, and what follows `::` or `as` a type.
 */
function rewriter({ dialect, naming, schema, table, names }) {
  const plain = FOLDS[dialect] ?? fold, isFolded = !FOLDS[dialect], own = new Map([...names.keys()].map(name => [isFolded ? fold(name) : name, name]));
  const meant = ({ kind, value }) => isFolded ? fold(value) : kind === 'name' ? value : plain(value), is = (token, name) => meant(token) === (isFolded ? fold(name) : name);
  return source => {
    const { tokens, open } = tokenize(source, dialect), missing = new Set(); let made = '', at = 0;
    const isDot = token => token?.kind === 'symbol' && token.value === '.', isName = token => token?.kind === 'word' || token?.kind === 'name';
    for (let index = 0; index < tokens.length; index++) {
      if (!isName(tokens[index]) || isDot(tokens[index - 1])) continue;
      let last = index; while (isDot(tokens[last + 1]) && isName(tokens[last + 2])) last += 2;
      const before = tokens[index - 1], chain = []; for (let part = index; part <= last; part += 2) chain.push(tokens[part]);
      const end = chain.at(-1), name = own.get(meant(end)); index = last;
      if (name === undefined || tokens[last + 1]?.value === '(' || before?.value === '::' || before?.upper === 'AS') continue;
      if (chain.length === 1 && end.kind === 'word' && isReserved(end.value, dialect)) continue;
      if (chain.length > 3 || chain.length > 1 && !is(chain.at(-2), table) || chain.length > 2 && !is(chain[0], schema)) continue;
      const next = names.get(name);
      if (next === undefined) { missing.add(name); continue; }
      if (chain.length === 1 && next === name) continue;
      made += source.slice(at, chain[0].start) + quoteName(next, dialect, naming); at = end.end;
    }
    if (open && (made || missing.size)) throw Error('An expression of this table cannot be written for other columns. Keep their names, or use Data Only.');
    return { text: made + source.slice(at), missing: [...missing] };
  };
}

// The statements within one engine.

/**
 * What a copy knows of both sides. `from`: { schema, name }, `to`: { schema, table, columns: [{ name, type, from }] }, `at`: { taken, tables, isSameSource } with the names that
 * are taken in the schema of the new table and its tables. `left` gets a sentence for everything that stays behind.
 */
function sides(columns, from, to, { taken, tables, isSameSource }, dialect, naming) {
  const first = new Map(), left = [];
  for (const column of to.columns) if (column.from != null && !first.has(column.from)) first.set(column.from, column);
  const names = new Map(columns.map(({ name }) => [name, first.get(name)?.name]));
  const write = rewriter({ dialect, naming, schema: from.schema, table: from.name, names });
  /** The expression for the new table, or undefined when it needs a column that is not copied. */
  const written = (what, source) => { const made = write(source); if (made.missing.length) left.push(`${what}: ${listed(made.missing)} ${made.missing.length > 1 ? 'are' : 'is'} not copied`); return made.missing.length ? undefined : made.text; };
  const all = (what, list) => { const missing = list.filter(name => names.get(name) === undefined); if (missing.length) left.push(`${what}: ${listed(missing)} ${missing.length > 1 ? 'are' : 'is'} not copied`); return !missing.length; };
  /** Where a reference of the new table goes to: { schema, table, isSelf }. */
  const target = (what, schema, table) => {
    if (table === from.name && (schema || from.schema) === from.schema) return { schema: to.schema, table: to.table, isSelf: true };
    if (isSameSource) return { schema: schema || from.schema, table };
    if ((schema || from.schema) === from.schema && tables.includes(table)) return { schema: to.schema, table };
    left.push(`${what}: the destination has no table ${table}`); return undefined;
  };
  return { left, names, written, all, target, isFirst: column => first.get(column.from) === column, free: namer(taken, from.name, to.table, dialect), isSameSource,
    initial: (column, value) => { if (isSameSource || !SEQUENCE.test(value ?? '')) return value; left.push(`Default of ${column}: its sequence is in the other data source`); return undefined; } };
}
/** `later` are the statements that run after the rows. */
const answer = (statements, { later = [], ...more } = {}) => ({ statements, later, text: [...statements, ...later].join('\n\n'), ...more });
/**
 * A table by its driver's words. A row can come before the one of the same table that it refers to, so such a reference is made after the rows. DuckDB cannot add one
 * to a table that is there, and gets its rows one by one then.
 */
function driverTable(options, { foreignKeys, ...detail }) {
  const numbered = list => list.map((item, place) => ({ ...item, number: place + 1 })), own = { asList: true, explicit: true, qualified: Boolean(options.schema), ...options };
  const isSelf = link => link.table === options.name && (link.schema ?? '') === (options.schema || ''), late = options.dialect === 'duckdb' ? [] : numbered(foreignKeys.filter(isSelf));
  const whole = { ...detail, keys: numbered(detail.keys), checks: numbered(detail.checks) };
  return { statements: jdbcTable({ ...own, detail: { ...whole, foreignKeys: numbered(foreignKeys.filter(link => !late.length || !isSelf(link))) } }),
    later: late.map(link => jdbcTable({ ...own, heading: false, detail: { ...whole, foreignKeys: [link] }, only: { kind: 'foreignKey', name: link.name, number: link.number } }).trimEnd()), isOneByOne: options.dialect === 'duckdb' && foreignKeys.some(isSelf) };
}

/** DuckDB tells the expression with a cast to the type of its column, and would put another one around it. */
function uncast(expression, type, dialect) {
  const bare = value => value.replace(/\s/gu, '').toLowerCase(), end = ` AS `, at = expression.lastIndexOf(end);
  if (dialect !== 'duckdb' || !/^CAST\(.*\)$/su.test(expression) || at < 0 || bare(expression.slice(at + end.length, -1)) !== bare(type)) return expression;
  const inner = expression.slice(5, at); return brackets(inner) === inner ? inner : expression;
}

/** `detail`: what the driver tells of the source table. */
function driverCopy(detail, from, to, at, { dialect, naming }) {
  const on = sides(detail.columns, from, to, at, dialect, naming), { left, names, written, all, target, free } = on, label = name => quoteName(name, dialect, naming);
  const known = indexesOf(detail, dialect, label), made = known.own(), generated = new Set(), counters = [];
  const columns = to.columns.map(column => {
    const source = detail.columns.find(({ name }) => name === column.from), { name, type } = column;
    if (!source) return { name, type, nullable: true };
    const plain = { name, type, nullable: source.nullable, ...(source.comment && { comment: source.comment }) };
    if (!on.isFirst(column)) return plain;
    if (source.generated) {
      const expression = source.generation === 'unknown' || !source.defaultValue ? undefined : written(`Expression of ${name}`, uncast(String(source.defaultValue).trim().replace(/^generated\s+always\s+as\s*/iu, ''), source.type, dialect));
      if (expression === undefined) { if (source.generation === 'unknown' || !source.defaultValue) left.push(`Expression of ${name}: the driver does not tell it`); return plain; }
      generated.add(name); return { ...plain, generated: true, defaultValue: expression };
    }
    if (source.autoIncrement && source.identity) { counters.push({ name, isDown: String(source.identity.increment).startsWith('-'), step: String(source.identity.increment), isAlways: source.identity.mode === 'ALWAYS' }); return { ...plain, autoIncrement: true, identity: source.identity }; }
    return { ...plain, defaultValue: source.autoIncrement ? undefined : on.initial(name, source.defaultValue) };
  });
  const keys = detail.keys.filter(key => !known.indexOf(key) && all(key.primary ? 'Primary key' : called('Unique key', key), key.columns)).map(key => ({ ...key, name: free(key.name), columns: key.columns.map(name => names.get(name)) }));
  const foreignKeys = detail.foreignKeys.flatMap(link => {
    const what = called('Foreign key', link); if (!all(what, link.columns)) return [];
    const place = target(what, link.schema, link.table); if (!place || place.isSelf && !all(what, link.referenced)) return [];
    // An engine without schemas has none here either.
    return [{ ...link, name: dialect === 'duckdb' ? undefined : free(link.name), schema: place.schema || undefined, table: place.table, columns: link.columns.map(name => names.get(name)), referenced: place.isSelf ? link.referenced.map(name => names.get(name)) : link.referenced }];
  });
  const marks = new Set(columns.filter(column => column.nullable === false).map(({ name }) => `(${label(name)} IS NOT NULL)`)), checks = [];
  for (const check of detail.checks ?? []) {
    const isMade = check.name != null && MADE[dialect]?.test(check.name), predicate = written(`Check ${isMade ? '' : check.name ?? ''}`.trim(), check.text);
    // HSQLDB tells the marks of the columns once more as checks.
    if (predicate !== undefined && !(isMade && marks.has(predicate))) checks.push({ ...check, name: free(check.name), text: predicate });
  }
  const indexes = detail.indexes.filter(index => index.name != null && !made.has(index)).flatMap(index => {
    const what = `Index ${index.name}`, parts = known.partsOf(index); if (!all(what, parts.filter(part => !part.isExpression).map(({ name }) => name))) return [];
    const texts = parts.map(part => { const own = part.isExpression ? written(what, part.name) : names.get(part.name); return own === undefined ? undefined : own + (part.down ? ' desc' : ''); }), where = index.where ? written(what, index.where) : '';
    return texts.includes(undefined) || where === undefined ? [] : [{ ...index, name: free(index.name), columns: texts, where }];
  });
  const { statements, ...more } = driverTable({ name: to.table, dialect, naming, schema: to.schema }, { columns, keys, foreignKeys, checks, indexes, comment: detail.comment });
  return answer(statements, { ...more, generated, counters, left });
}

/** `model`: that of src/db/postgresql-table-model.js. */
function postgresqlCopy(model, from, to, at, { naming } = {}) {
  const on = sides(model.columns, from, to, at, 'postgresql', naming), { left, names, written, all, target, free, isSameSource } = on, nameOf = new Map(model.columns.map(({ id, name }) => [id, name]));
  const label = name => quoteName(name, 'postgresql', naming), generated = new Set(), counters = [];
  const columns = to.columns.map((column, place) => {
    const source = model.columns.find(({ name }) => name === column.from), { name } = column, type = column.isKept && source ? source.type : column.type;
    if (!source || !on.isFirst(column)) return { id: `n${place}`, name, type, comment: source?.comment ?? '', notNull: source?.notNull === true, expression: '', generated: '', storage: '', collation: source?.collation ?? '', counted: false };
    const own = { ...source, name, type };
    if (['stored', 'virtual'].includes(source.generated)) {
      const expression = written(`Expression of ${name}`, source.expression);
      if (expression === undefined) return { ...own, generated: '', expression: '' };
      generated.add(name); return { ...own, expression };
    }
    if (source.counted) { counters.push({ name, isDown: String(source.step).startsWith('-'), isAlways: source.generated === 'always' }); return own; }
    return { ...own, expression: on.initial(name, source.expression) ?? '' };
  });
  /** The columns of an index or a key, or undefined. */
  const listOf = (what, list = []) => {
    if (!all(what, list.filter(({ column }) => column !== undefined).map(({ column }) => nameOf.get(column)))) return undefined;
    const made = list.map(part => part.column === undefined ? { ...part, text: written(what, part.text) } : part);
    return made.some(part => part.column === undefined && part.text === undefined) ? undefined : made;
  };
  const keys = [], foreignKeys = [], checks = [], indexes = [];
  for (const key of model.keys) {
    const what = key.primary ? 'Primary key' : `${key.exclusion ? 'Exclusion constraint' : 'Unique key'} ${key.name}`, list = listOf(what, key.columns), include = list && listOf(what, key.include), exclusion = include && key.exclusion ? written(what, key.exclusion) : undefined;
    if (include && !(key.exclusion && exclusion === undefined)) keys.push({ ...key, name: free(key.name), columns: list, include, tablespace: isSameSource ? key.tablespace : '', ...(exclusion && { exclusion }) });
  }
  // The names of these belong to their table only.
  for (const link of model.foreignKeys) {
    const what = `Foreign key ${link.name}`; if (!all(what, link.columns.map(({ column }) => nameOf.get(column)))) continue;
    const place = target(what, link.schema, link.table); if (!place || place.isSelf && !all(what, link.columns.map(({ target: name }) => name))) continue;
    foreignKeys.push({ ...link, schema: place.schema, table: place.table, columns: link.columns.map(part => ({ ...part, target: place.isSelf ? names.get(part.target) : part.target })) });
  }
  for (const check of model.checks) { const predicate = written(`Check ${check.name}`, check.predicate); if (predicate !== undefined) checks.push({ ...check, predicate }); }
  for (const index of model.indexes) {
    const what = `Index ${index.name}`, list = listOf(what, index.columns), include = list && listOf(what, index.include), where = include && index.where ? written(what, index.where) : '';
    if (include && where !== undefined) indexes.push({ ...index, name: free(index.name), columns: list, include, where, tablespace: isSameSource ? index.tablespace : '' });
  }
  const { table } = model;
  if (table.partitionKey) left.push('Partitions: the new table is an ordinary one');
  const after = { ...model, columns, keys, foreignKeys, checks, indexes, triggers: [],
    table: { ...table, name: to.table, owner: '', partitionKey: '', partitionExpression: '', persistence: table.persistence === 'temporary' ? 'permanent' : table.persistence, access: isSameSource ? table.access : '', tablespace: isSameSource ? table.tablespace : '' } };
  const words = { label, prefix: `${label(to.schema)}.`, schema: to.schema }, first = { ...after, foreignKeys: foreignKeys.filter(link => !(link.schema === to.schema && link.table === to.table)) };
  return answer(postgresqlChanges(undefined, first, words), { later: first.foreignKeys.length < foreignKeys.length ? postgresqlChanges(first, after, words) : [], generated, counters, left });
}

/** The new table in the engine of its source. `definition` is that of readDefinition. */
const tableCopy = ({ model, detail }, from, to, at, { dialect, naming }) => model ? postgresqlCopy(model, from, to, at, { naming }) : driverCopy(detail, from, to, at, { dialect, naming });

// Between two engines.

/** The parts of a table of MySQL, MariaDB or SQLite in the words of a driver. */
function detailOf(model) {
  const nameOf = new Map(model.columns.map(({ id, name }) => [id, name])), isPlain = part => part.columns.every(({ column, length }) => column !== undefined && !length);
  return { comment: model.table.comment ?? '', columns: model.columns.map(column => ({ name: column.name, type: column.type, nullable: !column.notNull, comment: column.comment ?? '', autoIncrement: Boolean(column.counted), generated: !['NORMAL', undefined].includes(column.kind), defaultValue: column.expression || undefined })),
    keys: model.keys.filter(isPlain).map(key => ({ name: key.primary ? undefined : key.name || undefined, primary: key.primary, columns: key.columns.map(({ column }) => nameOf.get(column)) })),
    foreignKeys: model.foreignKeys.map(link => ({ name: link.name || undefined, schema: link.schema || undefined, table: link.table, columns: link.columns.map(({ column }) => nameOf.get(column)), referenced: link.columns.map(({ target }) => target).filter(Boolean), onDelete: link.onDelete, onUpdate: link.onUpdate })),
    indexes: model.indexes.map(index => ({ name: index.name, unique: index.unique === true, where: index.where ?? '', isPlain: isPlain(index) && !/^(?:fulltext|spatial)$/iu.test(index.type ?? ''), columns: index.columns.map(({ column, text: word, order }) => (column === undefined ? word : nameOf.get(column)) + (order === 'desc' ? ' desc' : '')) })),
    checks: model.checks.map(check => ({ name: check.name || undefined, text: check.predicate })) };
}

const NUMBER = /^\(*([+-]?(?:\d+(?:\.\d+)?|\.\d+))\)*$/u, WORDS = /^\(*'((?:[^'\\]|'')*)'\)*(?:::[a-z ]+(?:\(\d+\))?)?$/iu;
/** A default that means the same in every engine: a number, a text without a backslash or, but for SQLite, the time of now. */
function commonDefault(value, type, dialect) {
  const source = String(value ?? '').trim(), kind = kindOf(type);
  const isNow = /^(?:current_timestamp|now)(?:\(\d?\))?$/iu.test(source), parts = familyOf(dialect) === 'mysql' && /^(?:datetime|timestamp)(\(\d\))?$/iu.exec(type);
  if (parts) return isNow ? `current_timestamp${parts[1] ?? ''}` : undefined;
  if (ENGINES.has(dialect) && /^timestamp/iu.test(type)) return isNow ? 'current_timestamp' : undefined;
  const number = NUMBER.exec(source)?.[1], words = WORDS.exec(source)?.[1];
  if (['integer', 'decimal', 'float'].includes(kind)) return number ?? (words !== undefined && NUMBER.test(words) ? words : undefined);
  if (kind !== 'text' || words === undefined && number === undefined || familyOf(dialect) === 'mysql' && !/char/iu.test(type)) return undefined;
  return text((words ?? number).replaceAll("''", "'"), dialect);
}
// The types that no key and no index of the engine takes as they are.
const LONG = { mysql: /text|blob|json/iu, firebird: /^blob/iu, derby: /^(?:blob|clob|long|xml)/iu, h2: /^(?:blob|clob|binary large|character large)/iu, hsqldb: /^(?:blob|clob)/iu, postgresql: /^(?:json|xml)$/iu };
// What a reference may do when its row goes or changes. Firebird has no word for `restrict`, which is what it does.
const ANY = ['restrict', 'cascade', 'set null', 'set default'], ACTIONS = { duckdb: { delete: ['restrict'], update: ['restrict'] }, derby: { delete: ['restrict', 'cascade', 'set null'], update: ['restrict'] },
  firebird: { delete: ANY.slice(1), update: ANY.slice(1) }, mysql: { delete: ANY.slice(0, 3), update: ANY.slice(0, 3) } };
/**
 * The new table in another engine: `detail` of its source, whose engine is `source`. What every engine writes alike goes along: the keys and references, indexes of columns, plain
 * defaults and comments. A computed column brings its values, and a counter its numbers.
 */
function plainCopy(detail, from, to, at, { source, dialect, naming, table }) {
  const on = sides(detail.columns, from, to, at, source), { left, names, all, target, free } = on, isDriver = ENGINES.has(dialect), mysql = familyOf(dialect) === 'mysql', known = ENGINES.has(source) && indexesOf(detail, source, name => quoteName(name, source));
  const columns = to.columns.map(column => {
    const { name, type } = column, own = detail.columns.find(item => item.name === column.from); if (!own) return { name, type, nullable: true };
    const isPlain = !own.generated && !own.autoIncrement && on.isFirst(column) && own.defaultValue != null && !/^null$/iu.test(String(own.defaultValue).trim()), value = isPlain ? commonDefault(own.defaultValue, type, dialect) : undefined;
    if (isPlain && value === undefined) left.push(`Default of ${name}`);
    if (own.generated) left.push(`Expression of ${name}`);
    if (own.autoIncrement) left.push(`Counter of ${name}`);
    return { name, type, nullable: own.nullable, ...(own.comment && { comment: own.comment }), ...(value !== undefined && { defaultValue: value }) };
  });
  const long = LONG[mysql ? 'mysql' : dialect], isLong = name => { const { type } = columns.find(column => column.name === name); return Boolean(long?.test(type)) || mysql && Number(/^varchar\((\d+)\)/iu.exec(type)?.[1]) > 768; };
  const listOf = (what, list) => { if (!all(what, list)) return undefined; const made = list.map(name => names.get(name)), one = made.find(isLong); if (one === undefined) return made; left.push(`${what}: the type of ${one} cannot be in a key or an index there`); return undefined; };
  // The name of a key is one of its engine or that of a table as well, which are other ones here.
  const named = name => name && !Object.values(MADE).some(pattern => pattern.test(name)) && !/^(?:sqlite_autoindex_|PRIMARY$)/u.test(name) ? free(name) : undefined;
  const rule = (what, event, action) => {
    if (!action || action === 'no action') return undefined;
    if ((ACTIONS[mysql ? 'mysql' : dialect]?.[event] ?? ANY).includes(action)) return action;
    if (action !== 'restrict') left.push(`${what}: on ${event} ${action}`);
    return undefined;
  };
  const keys = [], foreignKeys = [], indexes = [];
  for (const key of detail.keys) {
    if (known && known.indexOf(key)) continue;
    const list = listOf(key.primary ? 'Primary key' : called('Unique key', key), key.columns); if (list) keys.push({ primary: key.primary, name: key.primary ? undefined : named(key.name), columns: list });
  }
  for (const link of detail.foreignKeys) {
    const what = called('Foreign key', link), list = listOf(what, link.columns), place = list && (isDriver ? target(what, link.schema, link.table) : link.table === from.name ? { schema: to.schema, table: to.table, isSelf: true } : { schema: to.schema, table: link.table });
    if (!place || place.isSelf && !all(what, link.referenced)) continue;
    foreignKeys.push({ name: named(link.name), schema: place.schema || undefined, table: place.table, columns: list, referenced: place.isSelf ? link.referenced.map(name => names.get(name)) : link.referenced, onDelete: rule(what, 'delete', link.onDelete), onUpdate: rule(what, 'update', link.onUpdate) });
  }
  const own = known ? known.own() : new Set();
  for (const index of detail.indexes) {
    if (index.name == null || own.has(index)) continue;
    const parts = known ? known.partsOf(index) : index.columns.map(name => ({ name: name.replace(/ desc$/u, ''), down: / desc$/u.test(name) })), what = `Index ${index.name}`;
    if (index.where || index.isPlain === false || parts.some(part => part.isExpression) || known && known.beside(index) !== undefined) { left.push(what); continue; }
    const list = listOf(what, parts.map(({ name }) => name)); if (!list) continue;
    // In Firebird the whole index has a direction.
    const down = parts.map(part => part.down); if (dialect === 'firebird' && new Set(down).size > 1) { left.push(what); continue; }
    indexes.push({ name: free(index.name), unique: index.unique, columns: list.map((name, place) => ({ name, down: down[place] })) });
  }
  if (detail.checks?.length) left.push(...detail.checks.filter(check => !(source === 'hsqldb' && /^SYS_CT_/u.test(check.name ?? ''))).map(check => `Check ${check.name && !MADE[source]?.test(check.name) ? check.name : ''}`.trim()));
  if (isDriver) {
    const { statements, ...more } = driverTable({ name: to.table, dialect, naming, schema: to.schema }, { columns, comment: detail.comment, checks: [], keys, foreignKeys, indexes: indexes.map(index => ({ ...index, where: '', columns: index.columns.map(({ name, down }) => name + (down ? ' desc' : '')) })) });
    return answer(statements, { ...more, left });
  }
  const label = name => quoteName(name, dialect, naming);
  // SQLite has the index in the schema of its table, and names the table without it.
  return answer([createStatement({ table, dialect, naming, comment: detail.comment, columns: columns.map(({ name, type, nullable, defaultValue, comment }) => ({ name, type, notNull: nullable === false, initial: defaultValue, comment })), keys,
    foreignKeys: foreignKeys.map(link => ({ ...link, table: label(link.table), targets: link.referenced })) }),
  ...indexes.map(index => createIndex(label(index.name), table, { kind: index.unique ? 'unique' : '', columns: index.columns.map(({ name, down }) => ({ text: label(name), order: down ? 'desc' : '' })) }).trimEnd())], { left });
}

// After the rows.

/** What an engine that does not say `overriding system value` needs before the rows, so that the numbers of the source go into a column that always counts by itself. */
const openCounters = (table, counters, { dialect, naming }) => dialect !== 'derby' ? [] : counters.filter(({ isAlways }) => isAlways).map(({ name }) => `alter table ${table} alter column ${quoteName(name, dialect, naming)} set generated by default`);
/** Lets the counters of the new table go on behind the rows that were copied. */
async function advanceCounters(run, table, counters, { dialect, naming }) {
  for (const { name, isDown, step = '1', isAlways } of counters) {
    const label = quoteName(name, dialect, naming), { rows: [[last] = []] } = await run(`select ${isDown ? 'min' : 'max'}(${label}) from ${table}`);
    if (dialect === 'derby' && isAlways) await run(`alter table ${table} alter column ${label} set generated always`);
    if (last == null) continue;
    if (dialect === 'postgresql') await run(`select pg_catalog.setval(pg_catalog.pg_get_serial_sequence(${text(table, dialect)}, ${text(name, dialect)}), ${BigInt(last)})`);
    else await run(`alter table ${table} alter column ${label} restart with ${BigInt(last) + BigInt(step)}`);
  }
}
/** Whether the rows need the words that let them have their own numbers. */
const isOverriding = (counters, dialect) => dialect !== 'derby' && counters.some(({ isAlways }) => isAlways);

module.exports = { advanceCounters, detailOf, isOverriding, openCounters, plainCopy, readDefinition, takenNames, tableCopy };
