'use strict';

const { quoted } = require('./postgresql-names');
const { postgreSqlRead } = require('./postgresql-read');
const { quoteText } = require('./engine-values');

const literal = value => quoteText(value, 'postgresql');
const kinds = new Map([['TABLE', ['r', 'p']], ['BASE TABLE', ['r', 'p']], ['VIEW', ['v']], ['MATERIALIZED VIEW', ['m']]]);
const canPreview = (object, connection) => kinds.has(object.kind) && object.schema && connection?.schema &&
  connection.catalog && object.catalog === connection.catalog;

// Only use the login already held by the dedicated PostgreSQL profile.
// Keep the connection settings and credential in the extension host.
async function read(sources, scope, work) {
  const { item, catalog: { connection }, check } = scope;
  check();
  if (item.engine !== 'postgresql' || !item.active() || !connection.catalog || !connection.schema) return;
  const { profile, credential, database } = item.route();
  const source = sources.source({ engine: item.engine, dialect: item.dialect, profile, credential, database });
  return postgreSqlRead(source, { check, database: connection.schema, catalog: connection.catalog,
    maxBytes: 256 * 1024, signal: AbortSignal.timeout(15000) }, async run => {
    await run('SET LOCAL search_path = pg_catalog');
    return work(async (sql, limit) => {
      const results = await run(sql, limit), first = results?.[0];
      if (results?.length !== 1 || !first.columns?.length || first.cut?.length || first.truncated ||
          !first.rows || first.rows.length > limit || first.rows.some(row => row.length !== first.columns.length))
        throw Error('Incomplete documentation result.');
      return first;
    });
  });
}

// The driver distinguishes overloads by specific name. Never fetch a body
// hidden from this user in information_schema or guess by routine name.
async function routineDefinition(sources, scope, routine, schema = scope.catalog.connection.schema) {
  if (!routine.specific || !['FUNCTION', 'PROCEDURE'].includes(routine.type)) return;
  return read(sources, scope, async query => {
    const { rows } = await query(`select pg_catalog.pg_get_functiondef(p.oid)
from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on p.pronamespace = n.oid
join information_schema.routines r on r.specific_schema = n.nspname
and r.specific_name = p.proname::text || '_' || p.oid::text
where n.nspname::text = ${literal(schema)} and p.proname::text = ${literal(routine.name)}
and r.specific_name::text = ${literal(routine.specific)} and r.routine_type = ${literal(routine.type)}
and r.routine_definition is not null and p.prokind in ('f', 'p')`, 2);
    return rows.length === 1 ? rows[0][0]?.trimEnd() : undefined;
  });
}

const { previewRows } = require('./grid-reads');
// Preview and count are two separate, explicit actions. No table data goes
// into the page sent for Ctrl+Q or into the saved outline.
async function tablePreview(sources, scope, object, count) {
  if (!canPreview(object, scope.catalog.connection)) return;
  return read(sources, scope, async query => {
    const { schema, name } = object, table = `${quoted(schema)}.${quoted(name)}`;
    const { rows } = await query(`select c.relkind from pg_catalog.pg_class c join pg_catalog.pg_namespace n on c.relnamespace = n.oid
where n.nspname::text = ${literal(schema)} and c.relname::text = ${literal(name)}`, 2);
    if (rows.length !== 1 || !kinds.get(object.kind).includes(rows[0][0])) return;
    if (count) {
      const result = await query(`select count(*) from ${table}`, 1);
      const n = Number(result.rows[0]?.[0]);
      if (Number.isSafeInteger(n) && n >= 0 && result.rows[0][0] != null) return { count: n };
      return;
    }
    const most = previewRows() || 10, result = await query(`select * from ${table} limit ${most}`, most);
    return { columns: result.columns.map(column => column.name), rows: result.rows };
  });
}

module.exports = { routineDefinition, canPreview, tablePreview };
