'use strict';

const { validateQuery } = require('./sql-policy');

const identifier = '[A-Za-z][A-Za-z0-9_$#]{0,127}';
const projection = `(?:\\*|${identifier}(?:\\s*,\\s*${identifier})*)`;
const simpleSelect = new RegExp(`^\\s*SELECT\\s+(${projection})\\s+FROM\\s+(${identifier})\\.(${identifier})\\s*;?\\s*$`, 'iu');
const fail = () => Object.assign(Error('This Oracle console accepts one simple SELECT of columns from an observed ordinary table.'),
  { code: 'ROCKETBRAIN_ORACLE_QUERY_SCOPE' });

function validateOracleSelect(sql, objects) {
  validateQuery(sql, { readOnly: true, allowOptimizerHints: false });
  const match = simpleSelect.exec(sql);
  if (!match) throw fail();
  const [, , schema, table] = match;
  const observed = Array.isArray(objects) && objects.find(object =>
    typeof object?.kind === 'string' && object.kind.toUpperCase() === 'TABLE' &&
    object.schema === schema.toUpperCase() &&
    object.name === table.toUpperCase());
  if (!observed) throw fail();
  // The console accepts a statement terminator, but Oracle JDBC receives SQL
  // without it. Only this single validated trailing terminator is stripped.
  return { sql: sql.trim().replace(/;$/u, '').trimEnd(), object: observed };
}

module.exports = { validateOracleSelect };
