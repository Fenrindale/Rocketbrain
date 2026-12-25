'use strict';

// The definition of a table of any other engine, from what its JDBC driver says of it. DataGrip's own text for these engines was not
// observed; this writes the layout it has for the observed ones, with the parts the driver names. A driver gives no text of a view.

const { HEADER, brackets, constraint, addColumn, addConstraint, createTable, createIndex } = require('./table-ddl');
const { quoteName } = require('./grid-statements');

// The names these engines give to the index of a key. The key makes it again, and nobody else calls one so.
const MADE = { h2: /^PRIMARY_KEY_[0-9A-F]+$|_INDEX_[0-9A-F]+$/iu, hsqldb: /^SYS_IDX_/u, derby: /^SQL\d{10,}-[0-9a-f-]{36}$/iu, firebird: /^RDB\$/u };
// Here the index of a foreign key has the name of the key.
const NAMED = new Set(['firebird', 'hsqldb', 'mysql', 'mariadb']);
const fold = name => String(name).toLowerCase(), same = (one, other) => one.map(fold).join('\n') === other.map(fold).join('\n');
const bare = text => text.replace(/[\s()]/gu, '').toLowerCase();

/** What stands behind the type of a computed column, or undefined where the driver does not tell how it is computed. */
function computed({ defaultValue }, dialect) {
  // Derby gives the words with it.
  const text = String(defaultValue ?? '').trim().replace(/^generated\s+always\s+as\s*/iu, '');
  // PostgreSQL before 18 knows no other way, and later ones take the word as well.
  return text && `generated always as ${brackets(text)}${dialect === 'postgresql' ? ' stored' : ''}`;
}

/** `detail` is what Database Explorer shows of the table, `only` the same as for the other writers, `naming` that of quoteName. */
function jdbcTable({ name, detail, dialect, naming, schema, qualified = false, heading = true, only }) {
  if (!detail?.columns) throw Error(`Database Explorer has not read the table ${name}. Refresh Database Explorer.`);
  if (detail.truncated) throw Error(`The table ${name} has more columns than Database Explorer reads, so its definition would not be whole.`);
  const label = text => quoteName(text, dialect, naming), prefix = qualified && schema ? `${label(schema)}.` : '', title = prefix + label(name);
  const list = names => `(${names.map(label).join(', ')})`, keys = detail.keys ?? [], links = detail.foreignKeys ?? [], indexes = detail.indexes ?? [], made = new Map();
  const rows = detail.columns.map(column => ({ name: column.name, label: label(column.name), type: column.type ?? '', initial: column.defaultValue == null || column.defaultValue === '' || column.autoIncrement || column.generated ? undefined : String(column.defaultValue).trim(),
    ...(column.generated && { generated: true, more: computed(column, dialect) }), mark: column.nullable === false ? 'not null' : undefined, below: [] }));
  const assertTold = row => { if (row.generated && !row.more) throw Error(`The JDBC driver does not tell how the column ${row.name} is computed, so this definition cannot be written.`); return row; };
  const rowOf = columns => columns.length === 1 ? rows.find(row => row.name === columns[0]) : undefined, ends = [];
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
  const add = (kind, item, inline, whole) => {
    const own = item.name == null ? undefined : label(item.name), row = rowOf(item.columns), lines = constraint(own, whole, 4);
    made.set(`${kind} ${item.name ?? item.number}`, lines);
    if (row) row.below.push(...constraint(own, inline, 8)); else ends.push(lines);
  };
  for (const key of [...keys].sort((one, other) => Number(other.primary) - Number(one.primary))) if (!indexOf(key)) add('key', key, [key.primary ? 'primary key' : 'unique'], [`${key.primary ? 'primary key' : 'unique'} ${list(key.columns)}`]);
  for (const link of links) {
    const target = `references ${link.schema && link.schema !== schema ? `${label(link.schema)}.` : prefix}${label(link.table)} ${list(link.referenced)}`;
    const rules = [link.onUpdate && `on update ${link.onUpdate}`, link.onDelete && `on delete ${link.onDelete}`].filter(Boolean).join(' '), below = rules ? [`    ${rules}`] : [];
    add('foreignKey', link, [target, ...below], [`foreign key ${list(link.columns)} ${target}`, ...below]);
  }
  for (const check of detail.checks ?? []) { const lines = constraint(check.name == null ? undefined : label(check.name), [`check ${check.text}`], 4); made.set(`check ${check.name ?? check.number}`, lines); ends.push(lines); }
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
    return addColumn(label(name), assertTold(row));
  }
  if (only) {
    const index = only.kind === 'index' ? indexes.find(item => item.name === only.name) : only.kind === 'key' ? indexOf(only) : undefined, lines = made.get(`${only.kind} ${only.name ?? only.number}`);
    if (index) return indexText(index);
    if (!lines) throw Error(`${only.name ?? 'This part'} is no longer in the table. Refresh Database Explorer.`);
    return addConstraint(title, lines);
  }
  // An engine makes the index of a key itself. Any other one over the same columns was made by somebody.
  const own = new Set(), isMade = (index, { columns }) => MADE[dialect]?.test(index.name) && same(columns, index.columns);
  for (const key of keys) {
    const can = indexes.filter(index => key.primary || !isIndexOnly(index)), found = can.filter(index => index.name === key.name || index.name === key.index || isMade(index, key));
    for (const index of found.length ? found : can.filter(item => item.unique && same(key.columns, item.columns)).slice(0, 1)) own.add(index);
  }
  for (const link of links) for (const index of indexes) if (NAMED.has(dialect) && index.name === link.name || isMade(index, link)) own.add(index);
  rows.forEach(assertTold);
  return (heading ? HEADER : '') + createTable(title, { rows, list: ends }) + indexes.filter(index => index.name != null && !own.has(index)).sort((one, other) => one.name < other.name ? -1 : 1).map(indexText).join('');
}

module.exports = { jdbcTable };
