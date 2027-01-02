'use strict';

/**
 * Changing the result of a query with a JOIN. A table of the join can be changed only when its whole primary key stands in the result, because nothing
 * else says for certain which row a value came from. What is not sure stays as it is and says why. gridSource (grid-source.js) has checked the
 * statement before: every column is a plain one, no table is in it twice, and the driver named the table of each column.
 */
const { gridStatements, quoteName } = require('./grid-statements');

const fail = (message, rowId) => Object.assign(Error(message), { code: 'ROCKETBRAIN_GRID_VALUE', ...(rowId !== undefined && { rowId }) });
const listed = names => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
const MAX_ROWS = 500;

/** What the grid may do with one table of the join: { key: [place in the result], why }. `why` says what keeps its cells from being changed. */
function keyOf({ table, columns }, found, dialect) {
  if (!found) return { why: `The columns of ${table} could not be read.` };
  if (found.readOnly) return { why: `${found.table} cannot be changed here, because this console or its data source is read-only.` };
  const key = found.columns.filter(column => column.primaryKey);
  if (!key.length || key.length !== found.keySize) return { why: `${found.table} has no primary key, so its rows cannot be told apart.` };
  const places = key.map(column => columns.find(item => item.name === column.name)?.at), missing = key.filter((_column, index) => places[index] === undefined).map(column => column.name);
  if (missing.length) return { why: `To change ${found.table} here, the query needs ${missing.length === 1 ? 'its key column' : 'its key columns'} ${listed(missing)}.` };
  // SQLite keeps 1 and '1' apart in a column without a type, and the grid shows both alike.
  if (dialect === 'sqlite' && key.some(column => !column.type)) return { why: `The key of ${found.table} has no type, so its rows cannot be told apart.` };
  return { key: places };
}

/** Which rows of the result come from the same row of the table: one number for each row, and -1 where the key is empty, as on the open side of an outer join, or was read only in part. */
function rowsOfTable(key, { rows, cut = [] }) {
  const numbers = new Map(), parts = new Set(cut.filter(([, at]) => key.includes(at)).map(([row]) => row));
  return rows.map((row, index) => {
    const values = key.map(at => row[at]);
    if (parts.has(index) || values.some(value => value === null || value === undefined)) return -1;
    const text = JSON.stringify(values);
    if (!numbers.has(text)) numbers.set(text, numbers.size);
    return numbers.get(text);
  });
}

/**
 * What the grid has to know of a joined result. `source` is the answer of gridSource with its parts, `tableOf` asks the service for a table, and
 * `nameOf` writes the name of one. The columns keep the names that the result shows, and `own` is the name in the table.
 */
async function joinEdit({ source, result, base, tableOf, nameOf, dialect, naming }) {
  const plain = result.columns.map(name => ({ name, type: '', kind: 'text', nullable: true, editable: false, insertable: false }));
  const closed = (why, columns = plain) => ({ ...base, joined: true, canEdit: false, insertable: false, columns, ...(why && { why }) });
  if (!source.parts) return closed(source.why);
  const ask = place => Promise.resolve(tableOf(place)).catch(() => undefined), tables = [];
  for (const part of source.parts) tables.push(await ask(part));
  // A driver may look through a view to its table. The view would then lend its columns to the same table beside it.
  for (const other of source.others) if (!(await ask(other))?.keySize) return closed(`${other.table} shows none of its columns here and has no primary key, so it is not sure which row a value came from.`);
  const columns = plain, parts = source.parts.map((part, index) => {
    const found = tables[index], { key, why } = keyOf(part, found, dialect), often = new Set(part.columns.filter((item, at) => part.columns.findIndex(other => other.name === item.name) !== at).map(item => item.name));
    for (const { at, name } of part.columns) {
      const column = found?.columns.find(item => item.name === name);
      if (!column) { columns[at] = { ...plain[at], part: index, why: why ?? `${name} was not found in ${part.table}.` }; continue; }
      const reason = why ?? (column.primaryKey ? `${name} is the key of ${found.table}, which finds the row of a change.` : often.has(name) ? `${name} is more than once in this result.` : undefined);
      columns[at] = { ...column, name: result.columns[at], own: name, part: index, sqlName: quoteName(name, dialect, naming), editable: !column.generated && !reason, insertable: false, required: false, ...(reason && { why: reason }) };
    }
    return { table: found?.table ?? part.table, ...(found && { name: nameOf(found) }), ...(key && { key, keySize: found.keySize, rowKeys: rowsOfTable(key, result) }) };
  });
  return { ...closed(undefined, columns), canEdit: columns.some(column => column.editable), parts };
}

/** One statement for each changed row of each table, however many rows of the result show it. */
function joinStatements({ dialect, edit, rows, cut = [] }, { deletes = [], updates = [], inserts = [] }) {
  if (deletes.length || inserts.length) throw fail('Rows cannot be added to or deleted from the result of a query with a JOIN.');
  const named = new Map(edit.columns.map((column, at) => [column.name, { column, at }])), changed = new Map(), begun = new Set(cut.map(([row, at]) => rows[row]?.[at]));
  for (const { rowId, values } of updates) {
    const index = edit.rowIds.indexOf(rowId);
    if (index < 0) throw fail('The rows changed. Reload the page and make the change again.', rowId);
    for (const [name, input] of Object.entries(values)) {
      const { column, at } = named.get(name) ?? {}, part = edit.parts?.[column?.part], number = part?.rowKeys?.[index] ?? -1;
      if (!column || column.editable === false || !part) throw fail(`${name} cannot be changed.`, rowId);
      if (number < 0) throw fail(`This row has no row of ${part.table} that could be changed.`, rowId);
      if (cut.some(place => place[0] === index && place[1] === at)) throw fail(`Only the beginning of ${name} was read, so it cannot be changed here. Use an SQL statement.`, rowId);
      if (begun.size && begun.has(input?.text ?? input)) throw fail(`The value for ${name} was copied from a cell of which only the beginning was read. Use an SQL statement.`, rowId);
      const where = `${column.part} ${number}`, one = changed.get(where) ?? { part, rowId, index, number, values: {} }, before = one.values[column.own];
      if (before !== undefined && JSON.stringify(before) !== JSON.stringify(input)) throw fail(`Two rows of this result are the same row of ${part.table} and have different values for ${name}.`, rowId);
      one.values[column.own] = input;
      changed.set(where, one);
    }
  }
  if (changed.size > MAX_ROWS) throw fail(`Submit at most ${MAX_ROWS} changed rows at a time.`);
  return [...changed.values()].flatMap(({ part, rowId, index, values }) => {
    const places = edit.columns.flatMap((column, at) => edit.parts[column.part] === part && column.own !== undefined ? [at] : []);
    return gridStatements({ dialect, name: part.name, keySize: part.keySize, rowIds: [rowId], rows: [places.map(at => rows[index][at])],
      cut: cut.filter(([row, at]) => row === index && places.includes(at)).map(([, at]) => [0, places.indexOf(at)]),
      columns: places.map(at => ({ ...edit.columns[at], name: edit.columns[at].own })) }, { updates: [{ rowId, values }] });
  });
}

module.exports = { joinEdit, joinStatements };
