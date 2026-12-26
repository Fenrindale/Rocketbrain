'use strict';

const { validateQuery } = require('./sql-policy');
const { quoteName } = require('./grid-statements');

// A name in quotation marks may hold everything but such a mark, and Oracle knows no way to write one into it.
const inQuotes = '"[^"\\0]{1,128}"';
const identifier = `(?:[A-Za-z][A-Za-z0-9_$#]{0,127}|${inQuotes})`;
const projection = `(?:\\*|${identifier}(?:\\s*,\\s*${identifier})*)`;
const simpleSelect = new RegExp(`^\\s*SELECT\\s+(${projection})\\s+FROM\\s+(${identifier})\\.(${identifier})\\s*;?\\s*$`, 'iu');
const fail = () => Object.assign(Error('This Oracle console accepts one simple SELECT of columns from an observed ordinary table.'),
  { code: 'ROCKETBRAIN_ORACLE_QUERY_SCOPE' });

/** The name as the server keeps it. Without quotation marks it is one of capital letters. */
const nameOf = text => text.startsWith('"') ? text.slice(1, -1) : text.toUpperCase();
/** The statement that opens this table. */
const oracleTableSelect = ({ schema, name }) => `SELECT * FROM ${quoteName(schema, 'oracle')}.${quoteName(name, 'oracle')}`;

function validateOracleSelect(sql, objects) {
  const match = simpleSelect.exec(sql);
  // A statement of names alone has no text and no comment, so neither its table nor what stands in quotation marks says anything to this check.
  validateQuery(match ? `SELECT ${match[1].replace(new RegExp(inQuotes, 'gu'), 'NAME')} FROM NAME` : sql, { readOnly: true, allowOptimizerHints: false });
  if (!match) throw fail();
  const [, , schema, table] = match;
  const observed = Array.isArray(objects) && objects.find(object =>
    typeof object?.kind === 'string' && object.kind.toUpperCase() === 'TABLE' &&
    object.schema === nameOf(schema) &&
    object.name === nameOf(table));
  if (!observed) throw fail();
  // The console accepts a statement terminator, but Oracle JDBC receives SQL
  // without it. Only this single validated trailing terminator is stripped.
  return { sql: sql.trim().replace(/;$/u, '').trimEnd(), object: observed };
}

module.exports = { validateOracleSelect, oracleTableSelect };
