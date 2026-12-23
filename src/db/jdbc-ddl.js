'use strict';

// The definition of a table of any other engine, from what its JDBC driver says of it. DataGrip's own text for these engines was not
// observed; this writes the layout it has for the observed ones, with the parts the driver names. A driver gives no text of a view.

const { HEADER, constraint, addColumn, addConstraint, createTable, createIndex } = require('./table-ddl');
const { quoteName } = require('./grid-statements');

const fold = name => String(name).toLowerCase(), same = (one, other) => one.map(fold).join('\n') === other.map(fold).join('\n');

/** `detail` is what Database Explorer shows of the table, `only` the same as for the other writers. */
function jdbcTable({ name, detail, dialect, schema, qualified = false, heading = true, only }) {
  // Without its columns a table was not read at all, and brackets with nothing in them would pass for its definition.
  if (!detail?.columns) throw Error(`Database Explorer has not read the table ${name}. Refresh Database Explorer.`);
  const label = text => quoteName(text, dialect), prefix = qualified && schema ? `${label(schema)}.` : '', title = prefix + label(name);
  const list = names => `(${names.map(label).join(', ')})`, keys = detail.keys ?? [], links = detail.foreignKeys ?? [], indexes = detail.indexes ?? [], made = new Map();
  const rows = (detail.columns ?? []).map(column => ({ name: column.name, label: label(column.name), type: column.type ?? '', initial: column.defaultValue == null || column.defaultValue === '' || column.autoIncrement ? undefined : String(column.defaultValue).trim(),
    mark: column.nullable === false ? 'not null' : undefined, below: [] }));
  const rowOf = columns => columns.length === 1 ? rows.find(row => row.name === columns[0]) : undefined, ends = [];
  const add = (kind, item, inline, whole) => {
    const own = item.name == null ? undefined : label(item.name), row = rowOf(item.columns), lines = constraint(own, whole, 4);
    made.set(`${kind} ${item.name ?? item.number}`, lines);
    if (row) row.below.push(...constraint(own, inline, 8)); else ends.push(lines);
  };
  for (const key of [...keys].sort((one, other) => Number(other.primary) - Number(one.primary))) add('key', key, [key.primary ? 'primary key' : 'unique'], [`${key.primary ? 'primary key' : 'unique'} ${list(key.columns)}`]);
  for (const link of links) {
    const target = `references ${link.schema && link.schema !== schema ? `${label(link.schema)}.` : prefix}${label(link.table)} ${list(link.referenced)}`;
    add('foreignKey', link, [target], [`foreign key ${list(link.columns)} ${target}`]);
  }
  for (const check of detail.checks ?? []) { const lines = constraint(check.name == null ? undefined : label(check.name), [`check ${check.text}`], 4); made.set(`check ${check.name ?? check.number}`, lines); ends.push(lines); }
  const indexText = index => {
    // A driver names the direction behind the column.
    const columns = index.columns.map(text => { const [, column, down] = /^(.*?)( desc)?$/isu.exec(text); return { text: label(column), order: down ? 'desc' : '' }; });
    return createIndex(label(index.name), title, { kind: index.unique ? 'unique' : '', columns, more: index.where ? [`where ${index.where}`] : [] });
  };
  if (only?.kind === 'column') {
    const row = rows.find(item => item.name === only.name); if (!row) throw Error(`${only.name} is no longer in the table. Refresh Database Explorer.`);
    return addColumn(label(name), row);
  }
  if (only) {
    const index = only.kind === 'index' && indexes.find(item => item.name === only.name), lines = made.get(`${only.kind} ${only.name ?? only.number}`);
    if (index) return indexText(index);
    if (!lines) throw Error(`${only.name ?? 'This part'} is no longer in the table. Refresh Database Explorer.`);
    return addConstraint(title, lines);
  }
  // An engine makes the index of a key itself.
  const own = index => keys.some(key => key.name === index.name || (index.unique || key.primary) && same(key.columns, index.columns)) || links.some(link => link.name === index.name);
  return (heading ? HEADER : '') + createTable(title, { rows, list: ends }) + indexes.filter(index => index.name != null && !own(index)).sort((one, other) => one.name < other.name ? -1 : 1).map(indexText).join('');
}

module.exports = { jdbcTable };
