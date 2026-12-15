'use strict';

// What the Create and Modify window of a MySQL or MariaDB table works on, and the statements that lead from one state of it to another.
// Every part has an id, and a key, an index or a foreign key names its columns by id. So a column with another name stays in its keys.
// The order of the statements was observed in DataGrip 2026.3 with MariaDB 11.4 (_local/qa-0314/observed.md).

const { reader, definer, parseTable, tableStatements, columnWords, charset, triggerDdl, ddlFacts } = require('./mysql-ddl');
const { createIndex, brackets } = require('./table-ddl');

// The reader writes the names in a key together with their lengths. These signs say where a name begins and ends.
const marked = name => `\u0001${name}\u0002`, MARKED = /\u0001([^\u0002]*)\u0002/gu;
const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
const text = value => String(value ?? '').trim();

const ESCAPES = { 0: '\0', n: '\n', r: '\r', t: '\t', b: '\b', Z: '\x1a' };
const plainMode = mode => /\bNO_BACKSLASH_ESCAPES\b/iu.test(mode ?? '');
function unquoted(literal, mode) {
  const inside = literal.slice(1, -1).replaceAll(literal[0] + literal[0], literal[0]);
  return plainMode(mode) ? inside : inside.replace(/\\(.)/gsu, (_all, sign) => ESCAPES[sign] ?? sign);
}
const quoted = (value, mode) => `'${(plainMode(mode) ? value : value.replaceAll('\\', '\\\\').replaceAll('\0', '\\0').replaceAll('\n', '\\n').replaceAll('\r', '\\r')).replaceAll("'", "''")}'`;

const LITERAL = /^(?:null|true|false|[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?|(?:[bx]|_\w+\s*)?'(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*")$/isu;

/** The options of a table as `name = value`, in the order they were written. */
function optionsOf(value) {
  const found = {};
  for (const [, name, what] of text(value).matchAll(/([\p{L}_][\p{L}\p{N}_ ]*?)\s*(?:=\s*|\s(?=['"\d]))('(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*"|\([^)]*\)|[^\s,]+)/gu)) found[name.toLowerCase()] = what;
  return found;
}
// These have a field of their own, or say nothing about how the table is made.
const OWN = ['engine', 'charset', 'collate', 'auto_increment', 'page_checksum', 'with system versioning'];

/** A table from SHOW CREATE TABLE and the SHOW CREATE TRIGGER statements of its triggers. */
function mysqlModel(sql, triggers = [], { facts = {}, dialect = 'mysql' } = {}) {
  const read = parseTable(sql, marked), { mode } = facts, outer = read.options.collate ?? facts.collations?.[read.options.charset] ?? facts.collation;
  const ids = new Map(read.rows.map((row, at) => [row.name, `c${at}`]));
  const inKey = columns => columns.map(({ text: word, order }) => {
    const found = /^\u0001([^\u0002]*)\u0002(.*)$/su.exec(word);
    return { ...(found && ids.has(found[1]) ? { column: ids.get(found[1]), ...(found[2] && { length: found[2] }) } : { text: word }), order };
  });
  const checks = [];
  const columns = read.rows.map(row => {
    const id = ids.get(row.name), own = charset(facts, row.set, row.collation, outer) && (row.collation ?? facts.collations?.[row.set]);
    for (const predicate of row.checks) checks.push({ name: '', predicate: predicate.slice(1, -1), column: id });
    return { id, name: row.name, comment: row.comment === undefined ? '' : unquoted(row.comment, mode), type: row.type, notNull: Boolean(row.notNull), counted: Boolean(row.counted),
      kind: row.generated ? row.stored ? 'STORED' : 'VIRTUAL' : 'NORMAL', expression: row.generated ? row.generated.slice(1, -1) : row.initial ?? '', hidden: Boolean(row.hidden),
      onUpdate: row.onUpdate ?? '', collation: own ?? '', before: row.before, after: row.after };
  });
  const key = (found, at, primary) => ({ id: `k${at}`, name: primary ? 'PRIMARY' : found.name, primary, columns: inKey(found.columns), using: found.using ?? '', more: found.more, index: primary ? 'PRIMARY' : found.name });
  const rest = Object.entries(read.options).filter(([name]) => !OWN.includes(name));
  for (const { name, text: predicate } of read.keys.checks) {
    const held = /^check (\(.*\))( not enforced)?$/su.exec(predicate);
    checks.push({ name: name ?? '', predicate: held[1].slice(1, -1), ...(held[2] && { loose: true }) });
  }
  return {
    family: 'mysql', dialect,
    table: { name: read.name, comment: read.comment === undefined ? '' : unquoted(read.comment, mode), engine: read.options.engine ?? '', collation: outer ?? '',
      options: rest.map(([name, value]) => `${name}=${value}`).join(' '), versioned: Object.hasOwn(read.options, 'with system versioning'), partition: read.partition ?? [] },
    columns,
    keys: [...(read.primary ? [key(read.primary, 0, true)] : []), ...read.keys.unique.map((found, at) => key(found, at + 1, false))],
    foreignKeys: read.keys.foreign.map((link, at) => ({ id: `f${at}`, name: link.name ?? '', schema: link.schema ?? '', table: link.table,
      columns: link.columns.map((name, place) => ({ column: ids.get(name), target: link.referenced[place] })), onDelete: link.actions.delete ?? 'no action', onUpdate: link.actions.update ?? 'no action' })),
    indexes: read.keys.plain.map((found, at) => {
      const comment = found.more.find(word => word.startsWith('comment '));
      return { id: `i${at}`, name: found.name, comment: comment ? unquoted(comment.slice(8), mode) : '', unique: false, type: found.kind ?? found.using ?? 'btree', columns: inKey(found.columns), more: found.more.filter(word => word !== comment) };
    }),
    checks: checks.map((check, at) => ({ id: `h${at}`, ...check })),
    triggers: triggers.map((statement, at) => ({ id: `t${at}`, ...triggerOf(statement, dialect) }))
  };
}

/** The parts of a CREATE TRIGGER statement. */
function triggerOf(sql) {
  const read = reader(sql);
  read.need('CREATE');
  const by = definer(read, name => `\`${name.replaceAll('`', '``')}\``);
  read.need('TRIGGER');
  let name = read.name();
  if (read.take('.')) name = read.name();
  const turn = read.any().word, events = [read.any().word];
  while (read.take('OR')) events.push(read.any().word);
  read.need('ON'); read.name(); if (read.take('.')) read.name();
  read.need('FOR', 'EACH', 'ROW');
  const other = read.is('FOLLOWS') || read.is('PRECEDES') ? `${read.any().word} ${read.any().text}` : '';
  return { name, definer: by ?? '', events: events.join(' OR '), turn, place: other, source: read.rest().replace(/;?\s*$/u, '') };
}

/** The table as `tableStatements` writes it. */
function parsedOf(model, facts, label) {
  const { mode } = facts, { table } = model, named = new Map(model.columns.map(column => [column.id, column.name])), names = value => value.replace(MARKED, (_all, name) => label(name));
  const inKey = columns => columns.map(({ column, length = '', text: word, order }) => {
    if (column === undefined) return { name: names(word ?? ''), text: names(word ?? ''), order };
    const own = label(named.get(column) ?? '');
    return { name: own, text: own + length, order };
  });
  const key = ({ name, columns, using, more = [] }) => ({ name, columns: inKey(columns), more: [...(using ? [`using ${using}`] : []), ...more.map(names)] });
  const options = { ...(table.engine && { engine: table.engine }), ...(table.collation && { collate: table.collation }), ...(table.versioned && { 'with system versioning': '' }), ...optionsOf(table.options) };
  const primary = model.keys.find(item => item.primary);
  return {
    name: table.name, options, comment: table.comment ? quoted(table.comment, mode) : undefined, partition: partitionOf(table),
    rows: model.columns.map(column => rowOf(column, model, mode)),
    primary: primary && { ...key(primary), name: primary.name === 'PRIMARY' ? undefined : primary.name },
    keys: {
      unique: model.keys.filter(item => !item.primary).map(key), plain: model.indexes.map(item => indexOf(item, inKey, names, mode)),
      foreign: model.foreignKeys.map(link => ({ name: link.name || undefined, columns: link.columns.map(({ column }) => named.get(column) ?? ''), table: link.table, schema: link.schema || undefined,
        referenced: link.columns.map(({ target }) => target), actions: Object.fromEntries([['update', link.onUpdate], ['delete', link.onDelete]].filter(([, action]) => action && action !== 'no action')) })),
      checks: model.checks.filter(check => check.column === undefined).map(check => ({ name: check.name || undefined, text: `check (${check.predicate})${check.loose ? ' not enforced' : ''}` }))
    }
  };
}
const KINDS = new Set(['fulltext', 'spatial']);
function indexOf({ name, comment, unique, type, columns, more = [] }, inKey, names, mode) {
  const kind = KINDS.has(type) ? type : unique ? 'unique' : undefined;
  return { name, kind, columns: inKey(columns), more: [...(type && type !== 'btree' && !KINDS.has(type) ? [`using ${type}`] : []), ...(comment ? [`comment ${quoted(comment, mode)}`] : []), ...more.map(names)] };
}
/** The lines the server gave, or what the fields of a new table say. */
function partitionOf({ partition = [], partitionMethod, partitionExpression, subpartitionMethod, subpartitionExpression }) {
  if (partition.length || !text(partitionMethod)) return partition.length ? partition : undefined;
  const part = (word, method, expression) => `${word} by ${text(method).toLowerCase()} ${brackets(expression)}`;
  return [part('partition', partitionMethod, partitionExpression) + (text(subpartitionMethod) ? ` ${part('subpartition', subpartitionMethod, subpartitionExpression)}` : '')];
}
function rowOf(column, model, mode) {
  const normal = column.kind === 'NORMAL', value = text(column.expression);
  return { name: column.name, type: text(column.type), collation: text(column.collation) || undefined, notNull: column.notNull, counted: column.counted, hidden: column.hidden,
    comment: column.comment ? quoted(column.comment, mode) : undefined, initial: normal && value ? value : undefined, generated: normal ? undefined : brackets(value), stored: column.kind === 'STORED',
    onUpdate: text(column.onUpdate) || undefined, before: column.before ?? [], after: column.after ?? [], checks: model.checks.filter(check => check.column === column.id).map(check => `(${check.predicate})`) };
}

/**
 * The statements that make `after` out of `before`, or the whole table when there is no `before`. `options`: { label, prefix, facts } where
 * `label` writes a name, `prefix` is the schema in front of one with its dot, and `facts` are those of `ddlFacts`.
 */
function mysqlChanges(before, after, { label, prefix = '', facts = {} }) {
  const { mode } = facts, parsed = parsedOf(after, facts, label), write = (made, only) => tableStatements(made, { prefix, facts, heading: false, label, only });
  const title = name => prefix + label(name), list = [], add = sql => { list.push(sql.trim()); };
  const trigger = one => `create ${text(one.definer) ? `definer = ${text(one.definer)} ` : ''}trigger ${title(one.name)} ${one.turn} ${one.events} ON ${title(after.table.name)} FOR EACH ROW ${one.place ?? ''} ${one.source}`;
  const addTrigger = one => add(triggerDdl(trigger(one), { dialect: after.dialect, prefix }));
  if (!before) {
    for (const sql of write(parsed)) add(sql);
    for (const one of after.triggers) addTrigger(one);
    return list;
  }
  let table = title(before.table.name);
  const alter = change => add(`alter table ${table}\n    ${change};`);
  const was = new Map(['columns', 'keys', 'foreignKeys', 'indexes', 'checks', 'triggers'].flatMap(kind => before[kind].map(part => [part.id, part]))), is = new Map(['columns', 'keys', 'foreignKeys', 'indexes', 'checks', 'triggers'].flatMap(kind => after[kind].map(part => [part.id, part])));
  const gone = (kind, meant = () => true) => before[kind].filter(part => meant(part) && !same(is.get(part.id), part)), made = (kind, meant = () => true) => after[kind].filter(part => meant(part) && !same(was.get(part.id), part));
  // A column takes the indexes that have no other one with it.
  const left = part => part.columns.some(({ column }) => column === undefined || is.has(column));
  const shared = check => check.column === undefined;

  for (const one of gone('triggers')) add(`drop trigger ${title(one.name)};`);
  for (const one of gone('checks', shared)) alter(`drop constraint ${label(one.name)}`);
  for (const one of gone('foreignKeys')) alter(`drop foreign key ${label(one.name)}`);
  for (const one of gone('keys', left)) alter(one.primary ? 'drop primary key' : `drop key ${label(one.name)}`);
  for (const one of gone('indexes', left)) add(`drop index ${label(one.name)} on ${table};`);

  // A counter needs a key. A column whose key is only made below gets its counter after it.
  const ready = column => [...after.keys, ...after.indexes].some(part => part.columns[0]?.column === column.id && same(was.get(part.id), part)), keyed = column => [...after.keys, ...after.indexes].some(part => part.columns[0]?.column === column.id);
  const late = after.columns.filter(column => column.counted && !same(was.get(column.id), column) && !ready(column) && keyed(column));
  const outer = after.table.collation;
  const definition = (column, counter = true) => {
    const row = rowOf(column, after, mode), words = columnWords(counter ? row : { ...row, counted: false, notNull: column.counted || row.notNull }, label, facts, outer);
    return [words.label, words.type, words.initial !== undefined && `default ${words.initial}`, row.counted && counter && 'auto_increment', words.more, words.mark, words.tail, ...words.below.map(line => line.trim())].filter(Boolean).join(' ');
  };
  const inColumn = (model, column) => model.checks.filter(check => check.column === column.id);
  for (const old of before.columns) {
    const now = is.get(old.id);
    if (!now) { alter(`drop column ${label(old.name)}`); continue; }
    const changed = Object.keys(now).filter(name => !same(now[name], old[name])), checks = !same(inColumn(before, old), inColumn(after, now));
    if (!changed.length && !checks) continue;
    const value = text(now.expression);
    if (changed.length === 1 && !checks && changed[0] === 'expression' && now.kind === 'NORMAL' && (!value || LITERAL.test(value))) alter(`alter column ${label(old.name)} ${value ? `set default ${value}` : 'drop default'}`);
    else alter(`${now.name === old.name ? 'modify' : `change ${label(old.name)}`} ${definition(now, !late.includes(now))}`);
  }
  if (after.table.name !== before.table.name) { add(`rename table ${table} to ${title(after.table.name)};`); table = title(after.table.name); }
  const has = name => after.table[name] !== before.table[name];
  if (has('comment')) alter(`comment ${quoted(after.table.comment, mode)}`);
  if (has('engine') && text(after.table.engine)) alter(`engine = ${text(after.table.engine)}`);
  if (has('collation') && text(after.table.collation)) alter(`collate = ${text(after.table.collation)}`);
  if (has('options')) {
    const old = optionsOf(before.table.options);
    for (const [name, value] of Object.entries(optionsOf(after.table.options))) if (old[name] !== value) alter(`${name} = ${value}`);
    for (const name of Object.keys(old)) if (!Object.hasOwn(optionsOf(after.table.options), name)) alter(`${name} = default`);
  }
  for (const column of after.columns) if (!was.has(column.id)) alter(`add ${definition(column, !late.includes(column))}`);

  // Each part is written by a table that has nothing else.
  const alone = (kind, at) => ({ ...parsed, rows: [], primary: undefined, keys: { unique: [], plain: [], foreign: [], checks: [], ...(kind && { [kind]: [parsed.keys[kind][at]] }) } });
  const plainKeys = after.keys.filter(key => !key.primary), sharedChecks = after.checks.filter(shared);
  for (const one of made('keys', key => key.primary)) add(write({ ...alone(), primary: parsed.primary }, { kind: 'key', name: 'PRIMARY' })[0]);
  for (const one of made('keys', key => !key.primary)) { const at = plainKeys.indexOf(one); add(write(alone('unique', at), { kind: 'key', name: parsed.keys.unique[at].name })[0]); }
  for (const one of made('foreignKeys')) { const at = after.foreignKeys.indexOf(one); add(write(alone('foreign', at), { kind: 'foreignKey', name: parsed.keys.foreign[at].name })[0]); }
  for (const one of made('indexes')) { const index = parsed.keys.plain[after.indexes.indexOf(one)]; add(createIndex(label(index.name), table, index)); }
  for (const one of made('checks', shared)) { const at = sharedChecks.indexOf(one); add(write(alone('checks', at), { kind: 'check', name: parsed.keys.checks[at].name })[0]); }
  for (const column of late) alter(`modify ${definition(column)}`);
  for (const one of made('triggers')) addTrigger(one);
  return list;
}

/**
 * What the window needs of a schema: its tables with their primary keys, and the model of the table `name` when there is one to change.
 * `load(object)` gives what SHOW CREATE says of an object, `query(sql, values)` gives { rows }.
 */
async function readMysqlTable(query, load, { schema, name, dialect }) {
  const facts = await ddlFacts(query, schema, name);
  // Other modes write names the way the reader does not know.
  if (/\b(?:ORACLE|ANSI|ANSI_QUOTES)\b/iu.test(facts.mode ?? '')) throw Error('This session writes its statements in another way, which this window cannot read.');
  const { rows: names } = await query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE BINARY TABLE_SCHEMA=BINARY ? AND TABLE_TYPE LIKE '%TABLE%' ORDER BY TABLE_NAME", [schema]);
  const { rows: keys } = await query("SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE BINARY TABLE_SCHEMA=BINARY ? AND CONSTRAINT_NAME='PRIMARY' ORDER BY TABLE_NAME,ORDINAL_POSITION", [schema]);
  const { rows: every } = await query('SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.COLUMNS WHERE BINARY TABLE_SCHEMA=BINARY ? ORDER BY TABLE_NAME,ORDINAL_POSITION', [schema]), columns = new Map();
  for (const [owner, column] of every) columns.set(owner, [...columns.get(owner) ?? [], column]);
  const { rows: collations } = await query('SELECT COLLATION_NAME FROM information_schema.COLLATIONS ORDER BY COLLATION_NAME');
  const tables = names.map(([table]) => ({ name: table, columns: columns.get(table) ?? [], key: keys.filter(([owner]) => owner === table).map(([, column]) => column) }));
  const found = { facts, tables, collations: collations.map(([collation]) => collation) };
  if (name === undefined) return found;
  const { source } = await load({ schema, name, kind: 'table' }), triggers = [];
  const { rows } = await query('SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE BINARY TRIGGER_SCHEMA=BINARY ? AND BINARY EVENT_OBJECT_TABLE=BINARY ? ORDER BY ACTION_ORDER,TRIGGER_NAME', [schema, name]);
  for (const [trigger] of rows) triggers.push((await load({ schema, name: trigger, kind: 'trigger' })).source);
  return { ...found, model: mysqlModel(source, triggers, { facts, dialect }) };
}

module.exports = { mysqlModel, mysqlChanges, readMysqlTable };
