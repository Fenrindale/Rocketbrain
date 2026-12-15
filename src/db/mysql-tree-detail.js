'use strict';

const list = value => Array.isArray(value) ? value : [];
const fold = name => String(name).toLowerCase();

/** What the MySQL or MariaDB catalog tells about a table, as the folders of Database Explorer need it. */
function mysqlDetail(table, triggers = []) {
  const indexes = list(table.indexes), foreignKeys = list(table.foreignKeys), part = column => column.name + (column.prefixLength ? `(${column.prefixLength})` : '') + (column.collation === 'D' ? ' desc' : '');
  const linked = new Set(foreignKeys.flatMap(key => key.columns.map(column => fold(column.name)))), indexed = new Set(indexes.flatMap(index => index.columns.map(column => fold(column.name))));
  const unique = indexes.filter(index => index.unique).sort((one, other) => Number(other.primaryKey === true) - Number(one.primaryKey === true));
  return {
    columns: list(table.columns).map(column => ({ name: column.name, type: column.type, comment: column.comment, nullable: column.nullable !== false, defaultValue: column.defaultValue, primaryKey: column.primaryKey === true,
      autoIncrement: /auto_increment/iu.test(column.extra ?? ''), foreignKey: linked.has(fold(column.name)), indexed: indexed.has(fold(column.name)) })),
    keys: unique.map(index => ({ name: index.name, primary: index.primaryKey === true, columns: index.columns.map(column => column.name) })),
    foreignKeys: foreignKeys.map(key => ({ name: key.name, table: key.referencedTable, columns: key.columns.map(column => column.name), referenced: key.columns.map(column => column.referencedColumn) })),
    indexes: [...indexes].sort((one, other) => Number(other.primaryKey === true) - Number(one.primaryKey === true)).map(index => ({ name: index.name, unique: index.unique, columns: index.columns.map(part) })),
    checks: list(table.checks).map(check => ({ name: check.name, text: /^\(.*\)$/su.test(check.expression ?? '') ? check.expression : `(${check.expression ?? ''})` })),
    triggers: triggers.filter(trigger => trigger.table === table.name).map(trigger => ({ name: trigger.name, event: `${trigger.timing} ${trigger.event}`.toLowerCase() }))
  };
}

module.exports = { mysqlDetail };
