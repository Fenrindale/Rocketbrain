'use strict';

// https://clickhouse.com/docs/reference/system-tables/projections
const maxProjections = 64;
const limit = maxProjections + 1;
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_CLICKHOUSE_PROJECTION' });

// A backslash escapes the next character in texts and in quoted names.
const escaped = value => value.replaceAll('\\', '\\\\'), text = value => "'" + escaped(value).replaceAll("'", "''") + "'";

function scope(database, table) {
  if ([database, table].some(name => typeof name !== 'string' || !name || name.length > 128 || /[\x00-\x1f\x7f]/u.test(name)))
    throw fail('Projection lookup requires an observed database and table name.');
  return ` WHERE database = ${text(database)} AND table = ${text(table)} ORDER BY name LIMIT ${limit}`;
}

const listingSql = (database, table) =>
  'SELECT database, table, name, type FROM system.projections' + scope(database, table);
const definitionSql = (database, table) =>
  'SELECT database, table, name, query FROM system.projections' + scope(database, table);

function rows(report, names, database, table) {
  if (!Array.isArray(report?.columns) || !Array.isArray(report.rows) ||
      report.rows.length >= limit || report.truncated === true ||
      names.some((name, index) => String(report.columns[index]?.name || '').toLowerCase() !== name))
    throw fail('ClickHouse projection metadata is missing or exceeds the 64-projection table limit.');
  return report.rows.map(row => {
    if (!Array.isArray(row) || row.length < names.length || row[0] !== database || row[1] !== table)
      throw fail('ClickHouse returned projections outside the selected table.');
    return row;
  });
}

function projectionName(value) {
  if (typeof value !== 'string' || !value || value.length > 128 ||
      /[\x00-\x1f\x7f]/u.test(value)) throw fail('ClickHouse returned an invalid projection name.');
  return value;
}

function list(report, database, table) {
  return rows(report, ['database', 'table', 'name', 'type'], database, table).map(row => {
    const name = projectionName(row[2]);
    if (typeof row[3] !== 'string' || row[3].length > 40 || /[\x00-\x1f\x7f]/u.test(row[3]))
      throw fail('ClickHouse returned an invalid projection type.');
    return { name, type: row[3] };
  });
}

function definition(report, database, table, name) {
  projectionName(name);
  const matching = rows(report, ['database', 'table', 'name', 'query'], database, table)
    .filter(row => row[2] === name);
  if (matching.length !== 1) throw fail('The projection changed. Refresh Database Explorer.');
  const query = matching[0][3];
  if (typeof query !== 'string' || !/^\s*SELECT\b/iu.test(query) ||
      Buffer.byteLength(query, 'utf8') > 32768 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(query))
    throw fail('ClickHouse did not provide a bounded projection definition query.');
  const quoted = value => '"' + escaped(value).replaceAll('"', '""') + '"';
  return '-- Read-only projection definition from system.projections.query\n' +
    '-- Table: ' + quoted(database) + '.' + quoted(table) + '\n' +
    '-- The full CREATE TABLE statement may include additional projection settings.\n' +
    'PROJECTION ' + quoted(name) + ' (\n' + query.trim().replace(/;\s*$/u, '') + '\n)\n';
}

module.exports = { listingSql, definitionSql, list, definition, projectionName, maxProjections };
