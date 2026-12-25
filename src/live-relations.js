'use strict';

const { literal, quoteName } = require('./db/grid-statements');

const same = (one, other) => one === other || String(one).toLowerCase() === String(other).toLowerCase();

/**
 * The foreign keys a column takes part in. `links` are those of the table: { columns, catalog, schema, table, referenced, incoming },
 * where `columns` belong to the table of the grid. A key with a column the grid does not show leads nowhere.
 */
function relationsOf(links, column, shown) {
  return links.filter(link => link.columns.some(name => same(name, column)) && link.columns.every(name => shown.some(item => same(item.name, name))));
}

/** The condition that finds the related rows of `rows` in the other table, as DataGrip writes it into the WHERE field. */
function relationWhere({ columns, referenced }, { shown, rows, dialect, naming }) {
  const at = columns.map(name => shown.findIndex(item => same(item.name, name))), names = referenced.map(name => quoteName(name, dialect, naming));
  const found = new Map(rows.map(row => at.map(index => row[index])).map(values => [JSON.stringify(values), values]));
  const value = (values, part) => literal(values[part], shown[at[part]], dialect);
  const equal = (values, part) => names[part] + (values[part] === null ? ' IS NULL' : ' = ' + value(values, part));
  const all = [...found.values()];
  if (names.length > 1) return all.map(values => names.map((_, part) => equal(values, part)).join(' AND ')).join(' OR ');
  const filled = all.filter(([first]) => first !== null), empty = all.filter(([first]) => first === null);
  return [...(filled.length > 1 ? [`${names[0]} IN (${filled.map(values => value(values, 0)).join(', ')})`] : filled.map(values => equal(values, 0))), ...empty.map(values => equal(values, 0))].join(' OR ');
}

module.exports = { relationsOf, relationWhere, same };
