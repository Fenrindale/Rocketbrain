'use strict';

// The definition of a table of any other engine, from what its JDBC driver says of it. DataGrip's own text for these engines was not
// observed; this writes the layout it has for the observed ones, with the parts the driver names.

const { HEADER, brackets, constraint, addColumn, addConstraint, createTable, createIndex, inOrder } = require('./table-ddl');
const { quoteName } = require('./grid-statements');
const { quoteText } = require('./engine-values');
const { parseSql, walk } = require('./sql-tree');
const { serialName } = require('./postgresql-definitions');
const { isGeneratedName } = require('./generated-names');

// The names these engines give to the index of a key. The key makes it again, and nobody else calls one so.
const MADE = { h2: /^PRIMARY_KEY_[0-9A-F]+$|_INDEX_[0-9A-F]+$/iu, hsqldb: /^SYS_IDX_/u, derby: /^SQL\d{10,}-[0-9a-f-]{36}$/iu, firebird: /^RDB\$/u };
// Here the index of a foreign key has the name of the key.
const NAMED = new Set(['firebird', 'hsqldb', 'mysql', 'mariadb']);
const fold = name => String(name).toLowerCase(), same = (one, other) => one.map(fold).join('\n') === other.map(fold).join('\n');
const bare = text => text.replace(/[\s()]/gu, '').toLowerCase();

/** What stands behind the type of a computed column, or undefined where the driver does not tell how it is computed. */
function computed({ defaultValue, generation }, dialect) {
  // Derby gives the words with it.
  const text = String(defaultValue ?? '').trim().replace(/^generated\s+always\s+as\s*/iu, '');
  if (generation === 'unknown') return undefined;
  const storage = generation === 'virtual' ? ' virtual' : ' stored';
  return text && `generated always as ${brackets(text)}${dialect === 'postgresql' ? storage : ''}`;
}

// PostgreSQL's driver calls every number serial that takes its default from a sequence. Only that of a sequence with the usual name is one: any other sequence was made by somebody.
const NUMBERS = { smallserial: 'smallint', serial: 'integer', bigserial: 'bigint' };
function countedElsewhere({ name, type, defaultValue }, table, dialect) {
  const usual = dialect === 'postgresql' && Object.hasOwn(NUMBERS, type) ? /^nextval\('((?:[^']|'')+)'::regclass\)$/u.exec(String(defaultValue ?? '').trim())?.[1].replaceAll("''", "'") : undefined;
  const own = usual && /(?:^|\.)(?:"((?:[^"]|"")+)"|([^".]+))$/u.exec(usual); if (!own) return undefined;
  return (own[1]?.replaceAll('""', '"') ?? own[2]) === serialName(table, name) ? undefined : { type: NUMBERS[type], initial: String(defaultValue).trim() };
}

// These are the initial options, not the current state of a running counter.
const IDENTITIES = new Set(['h2', 'hsqldb', 'derby', 'postgresql', 'firebird']);
function identityClause({ identity }, dialect) {
  if (!identity) return undefined;
  const { mode, start, increment, min, max, cycle } = identity;
  const options = [`start with ${start}`, `increment by ${increment}`];
  if (min != null) options.push(`minvalue ${min}`, `maxvalue ${max}`);
  if (cycle) options.push('cycle');
  return `generated ${mode.toLowerCase()} as identity (${options.join(dialect === 'derby' ? ', ' : ' ')})`;
}

const COMMENTED = new Set(['h2', 'hsqldb', 'postgresql', 'firebird', 'duckdb']);
function commentsOf(detail, dialect, title, label, only, kind = 'table') {
  if (!COMMENTED.has(dialect)) return [];
  if (detail.commentsTruncated) throw Error(`The JDBC driver could not return the complete comments of ${title}.`);
  const quote = text => dialect === 'postgresql' && text.includes('\\') ? `E${quoteText(text.replaceAll('\\', '\\\\'), dialect)}` : quoteText(text, dialect);
  const list = !only && detail.comment ? [`comment on ${kind} ${title} is ${quote(detail.comment)};\n\n`] : [];
  if (dialect === 'h2' && kind === 'view') return list;
  for (const column of detail.columns ?? []) if (column.comment && (!only || only.name === column.name)) {
    list.push(`comment on column ${title}.${label(column.name)} is ${quote(column.comment)};\n\n`);
  }
  return list;
}

/** What the indexes of a table are, whose names `label` writes: { partsOf, beside, indexOf(key), own() }. */
function indexesOf({ columns: rows, keys = [], foreignKeys: links = [], indexes = [] }, dialect, label) {
  /** The columns of an index: a driver writes the direction behind the name, and PostgreSQL and Firebird have expressions among them. */
  const partsOf = index => index.columns.map(text => {
    const [, plain, down] = /^(.*?)( desc)?$/isu.exec(text), known = rows.some(row => row.name === text), name = known ? text : plain;
    return { name, down: !known && Boolean(down), isExpression: /[()]/u.test(name) && !rows.some(row => row.name === name) };
  });
  /** What an index of PostgreSQL has beside columns, directions and a condition, in the words of its server: its method, its operators, more columns. */
  const beside = index => {
    const [, method, rest] = dialect === 'postgresql' && / USING (\w+) (.*)$/su.exec(index.definition ?? '') || [];
    if (!method || method === 'btree' && bare(rest) === bare(partsOf(index).map(part => (part.isExpression ? part.name : label(part.name)) + (part.down ? ' desc' : '')).join(',') + (index.where ? `where${index.where}` : ''))) return undefined;
    return (method === 'btree' ? '' : `using ${method} `) + rest;
  };
  // Database Explorer shows a unique index among the keys, but a constraint has no direction, no expression and no condition.
  const isIndexOnly = index => Boolean(index.where) || partsOf(index).some(part => part.down || part.isExpression) || beside(index) !== undefined;
  const indexOf = key => key.primary ? undefined : indexes.find(index => index.name != null && index.name === key.name && isIndexOnly(index));
  return { partsOf, beside, indexOf,
    /** An engine makes the index of a key itself: those are in this set. Any other one over the same columns was made by somebody. */
    own() {
      const own = new Set(), isMade = (index, { columns }) => MADE[dialect]?.test(index.name) && same(columns, index.columns);
      for (const key of keys) {
        const can = indexes.filter(index => key.primary || !isIndexOnly(index)), found = can.filter(index => index.name === key.name || index.name === key.index || isMade(index, key));
        for (const index of found.length ? found : can.filter(item => item.unique && same(key.columns, item.columns)).slice(0, 1)) own.add(index);
      }
      for (const link of links) for (const index of indexes) if (NAMED.has(dialect) && index.name === link.name || isMade(index, link)) own.add(index);
      return own;
    } };
}

/**
 * `detail` is what Database Explorer shows of the table, `only` the same as for the other writers, `naming` that of quoteName. With `asList` the statements
 * come one by one. `explicit` says that the keys are constraints and all of the indexes were made by somebody. `place` is where the constraints go: those of one column below that `column`,
 * all in the `table`, or `after` it and its indexes as statements of their own. Without `surrogate` the names that the server made itself are left out.
 */
function jdbcTable({ name, detail, dialect, naming, schema, qualified = false, heading = true, only, asList = false, explicit = false, place = 'column', surrogate = true }) {
  if (!detail?.columns) throw Error(`Database Explorer has not read the table ${name}. Refresh Database Explorer.`);
  if (detail.truncated) throw Error(`The table ${name} has more columns than Database Explorer reads, so its definition would not be whole.`);
  if (detail.checksTruncated && (!only || only.kind === 'check')) throw Error(`Database Explorer could not read all check constraints of ${name}. Refresh Database Explorer before generating the definition.`);
  const label = text => quoteName(text, dialect, naming), prefix = qualified && schema ? `${label(schema)}.` : '', title = prefix + label(name);
  const list = names => `(${names.map(label).join(', ')})`, keys = detail.keys ?? [], links = detail.foreignKeys ?? [], indexes = detail.indexes ?? [], made = new Map();
  const rows = detail.columns.map(column => ({ name: column.name, label: label(column.name), type: column.type ?? '', initial: column.defaultValue == null || column.defaultValue === '' || column.autoIncrement || column.generated ? undefined : String(column.defaultValue).trim(),
    ...(column.generated && { generated: true, more: computed(column, dialect) }),
    ...(column.autoIncrement && IDENTITIES.has(dialect) && !(dialect === 'postgresql' && /^(?:small|big)?serial$/iu.test(column.type)) &&
      { automatic: true, more: identityClause(column, dialect) }), ...countedElsewhere(column, name, dialect), mark: column.nullable === false ? 'not null' : undefined, below: [] }));
  const assertTold = row => {
    if (row.generated && row.automatic) throw Error(`The JDBC driver gave conflicting generation options for ${row.name}.`);
    if (row.generated && !row.more) throw Error(`The JDBC driver does not tell how the column ${row.name} is computed, so this definition cannot be written.`);
    if (row.automatic && !row.more) throw Error(`The JDBC driver did not return the identity options of ${row.name}. Refresh Database Explorer before generating the definition.`);
    return row;
  };
  const rowOf = columns => place === 'column' && columns.length === 1 ? rows.find(row => row.name === columns[0]) : undefined, ends = [], known = indexesOf({ ...detail, keys, foreignKeys: links, indexes }, dialect, label), { partsOf, beside } = known;
  const indexOf = key => explicit ? undefined : known.indexOf(key);
  const nameOf = (kind, item, columns) => item.name == null || !surrogate && !only && isGeneratedName(dialect, name, kind, item.name, columns) ? undefined : label(item.name);
  const add = (kind, item, inline, whole) => {
    const own = nameOf(kind === 'key' ? item.primary ? 'primary' : 'unique' : kind, item, item.columns), row = rowOf(item.columns), lines = constraint(own, whole, 4);
    made.set(`${kind} ${item.name ?? item.number}`, lines);
    if (row) row.below.push(...constraint(own, inline, 8)); else ends.push(lines);
  };
  for (const key of [...keys].sort((one, other) => Number(other.primary) - Number(one.primary))) if (!indexOf(key)) add('key', key, [key.primary ? 'primary key' : 'unique'], [`${key.primary ? 'primary key' : 'unique'} ${list(key.columns)}`]);
  for (const link of links) {
    const target = `references ${link.schema && link.schema !== schema ? `${label(link.schema)}.` : prefix}${label(link.table)} ${list(link.referenced)}`;
    const rules = [link.onUpdate && `on update ${link.onUpdate}`, link.onDelete && `on delete ${link.onDelete}`].filter(Boolean).join(' '), below = rules ? [`    ${rules}`] : [];
    add('foreignKey', link, [target, ...below], [`foreign key ${list(link.columns)} ${target}`, ...below]);
  }
  // HSQLDB reports its generated NOT NULL constraints again as checks. Only omit
  // an exact duplicate of a column mark, and keep the individual constraint addressable.
  const marks = new Set();
  if (dialect === 'hsqldb') for (const row of rows) if (row.mark) {
    for (const owner of ['', `${label(name)}.`, ...(schema ? [`${label(schema)}.${label(name)}.`] : [])]) {
      marks.add(`(${owner}${row.label} IS NOT NULL)`);
    }
  }
  for (const check of detail.checks ?? []) {
    const lines = constraint(nameOf('check', check, detail.columns.map(column => column.name)), [`check ${check.text}`], 4);
    made.set(`check ${check.name ?? check.number}`, lines);
    if (!/^SYS_CT_\d+$/u.test(check.name) || !marks.has(check.text)) ends.push(lines);
  }
  const indexText = index => {
    // The driver of Firebird gives the condition with its word.
    const parts = partsOf(index), unique = index.unique ? 'unique' : '', more = index.where ? [`where ${index.where.replace(/^\s*where\s+/iu, '')}`] : [], other = beside(index);
    if (other !== undefined) return `create ${unique && `${unique} `}index ${label(index.name)}\n    on ${title} ${other};\n\n`;
    const columns = parts.map(({ name: column, down, isExpression }) => ({ text: isExpression ? column : label(column), order: down ? 'desc' : '' }));
    if (dialect !== 'firebird') return createIndex(label(index.name), title, { kind: unique, columns, more });
    // In Firebird the whole index has a direction, and it is over columns or over one expression, which its driver gives with the brackets around it.
    const kind = [unique, parts.some(part => part.down) && 'descending'].filter(Boolean).join(' '), expression = parts.find(part => part.isExpression)?.name;
    if (expression) return createIndex(label(index.name), `${title} computed by`, { kind, columns: [{ text: expression.replace(/^\(([^]*)\)$/u, '$1') }], more });
    return createIndex(label(index.name), title, { kind, columns: columns.map(({ text }) => ({ text })), more });
  };
  if (only?.kind === 'column') {
    const row = rows.find(item => item.name === only.name); if (!row) throw Error(`${only.name} is no longer in the table. Refresh Database Explorer.`);
    return addColumn(label(name), assertTold(row)) + commentsOf(detail, dialect, label(name), label, only).join('');
  }
  if (only) {
    const index = only.kind === 'index' ? indexes.find(item => item.name === only.name) : only.kind === 'key' ? indexOf(only) : undefined, lines = made.get(`${only.kind} ${only.name ?? only.number}`);
    if (index) return indexText(index);
    if (!lines) throw Error(`${only.name ?? 'This part'} is no longer in the table. Refresh Database Explorer.`);
    return addConstraint(title, lines);
  }
  const own = explicit ? new Set() : known.own();
  rows.forEach(assertTold);
  const isAfter = place === 'after', statements = [createTable(title, { rows, list: isAfter ? [] : ends }), ...commentsOf(detail, dialect, title, label),
    ...indexes.filter(index => index.name != null && !own.has(index)).sort((one, other) => one.name < other.name ? -1 : 1).map(indexText),
    ...isAfter ? ends.map(lines => addConstraint(title, lines)) : []];
  return asList ? statements.map(text => text.trimEnd()) : (heading ? HEADER : '') + statements.join('');
}

/** Derby and DuckDB return CREATE VIEW. The other engines return its query, which
 * can omit the aliases declared on the view itself. Preserve their spelling and order. */
function jdbcView({ name, detail, dialect, naming, schema, qualified = false, heading = true, type }) {
  const source = detail?.viewDefinition?.trim();
  if (!source || detail.gone) throw Error('The JDBC driver gives no definition of a view.');
  const label = text => quoteName(text, dialect, naming), title = (qualified && schema ? `${label(schema)}.` : '') + label(name);
  const prefix = type === 'materialized view' ? 'create materialized view' : 'create view';
  let text;
  if (dialect === 'derby' || dialect === 'duckdb') {
    // Keep the server's column list, comments and body. Only change the name in the header.
    const head = /^create\s+view\s+(?:(?:"(?:[^"]|"")*"|[\p{L}\p{N}_$]+)\s*\.\s*)?(?:"(?:[^"]|"")*"|[\p{L}\p{N}_$]+)(?=\s|\(|\/\*|--)/iu;
    if (!head.test(source)) throw Error(`Could not read the header of view ${name}.`);
    text = source.replace(head, () => `${prefix} ${title}`);
  } else {
    if (detail.truncated || !detail.columns?.length) throw Error(`Database Explorer could not read all columns of view ${name}.`);
    const columns = detail.columns.map(column => label(column.name));
    text = `${prefix} ${title} (${columns.join(', ')}) as\n${source}`;
  }
  return (heading ? HEADER : '') + text + (text.endsWith(';') ? '' : '\n;') + '\n\n' +
    commentsOf(detail, dialect, title, label, undefined, type === 'materialized view' ? type : 'view').join('');
}

// Resolve simple dependencies between views when the query is understood. Keep
// the server's text even when the parser does not know some of its syntax.
function viewReferences(source, dialect) {
  const query = parseSql(source, { dialect }), names = [];
  const as = query.tokens[0]?.upper === 'CREATE' ? query.tokens.find(token => token.kind === 'word' && token.upper === 'AS') : undefined;
  const { statements } = as ? parseSql(source.slice(as.end), { dialect }) : query;
  if (statements[0]?.tree) walk(statements[0].tree, node => { if (node.kind === 'table') names.push(node.parts.at(-1).value); });
  return names;
}

/**
 * Tables, routines and views in one order: each behind what its text names, as a default value or a view can call a function and a function can read both. All are { name, text }, and
 * `among` has the routines and what else stands with them. Those that need each other stand in the order of the lists. The texts are only searched for words, so one can stand behind more than it needs.
 */
function scriptOrder(tables, among, views) {
  const key = name => String(name).toLowerCase(), byName = list => { const found = new Map(); for (const item of list) found.set(key(item.name), [...found.get(key(item.name)) ?? [], item]); return found; };
  const rows = byName([...tables, ...views]), routines = byName(among), isRoutine = new Set(among), done = new Set(), found = [];
  const spaced = [...rows.keys(), ...routines.keys()].filter(name => !/^[\p{L}\p{N}_$#]+$/u.test(name));
  const wordsOf = text => { const all = key(text); return [...new Set(all.match(/[\p{L}\p{N}_$#]+/gu) ?? []), ...spaced.filter(name => all.includes(name))]; };
  const needs = item => [...(item.refs ?? []).flatMap(name => rows.get(key(name)) ?? []), ...wordsOf(item.text).flatMap(name => [...routines.get(name) ?? [], ...isRoutine.has(item) ? rows.get(name) ?? [] : []])];
  const add = item => { if (done.has(item)) return; done.add(item); for (const other of needs(item)) add(other); found.push(item); };
  [...tables, ...views, ...among].forEach(add); return found;
}

/** Write tables first, then the views that read them. The caller reports missing
 * definitions for a whole schema; an explicitly requested view must be complete.
 * behind(name): what comes right after a table. among: the routines of the schema. */
function jdbcScriptText(targets, details, { dialect, naming, qualified, omit, behind = () => '', among = [], place, surrogate }) {
  const tables = [], views = [];
  for (const [at, target] of targets.entries()) {
    const { name, type, schema, kind } = target, detail = details[at];
    const options = { name, type, schema, detail, dialect, naming, qualified, heading: false };
    if (kind === 'table') tables.push({ name, text: jdbcTable({ ...options, place, surrogate }) + behind(name), refs: (detail.foreignKeys ?? []).map(link => link.table) });
    else if (omit && !detail.viewDefinition && detail.columns) omit();
    else views.push({ name, text: jdbcView(options), refs: viewReferences(detail.viewDefinition, dialect) });
  }
  const ordered = list => inOrder(list, object => object.refs), textOf = list => list.map(object => object.text).join('');
  return textOf(among.length ? scriptOrder(ordered(tables), among, ordered(views)) : [...ordered(tables), ...ordered(views)]);
}

module.exports = { indexesOf, jdbcTable, jdbcView, jdbcScriptText, scriptOrder, viewReferences };
