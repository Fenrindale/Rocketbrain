'use strict';

// The statements that a data source keeps for its objects, for Find Usages (docs/desktop-05480-object-usages.md): the views, routines and triggers that may
// name what is looked for, and the tables whose foreign keys refer to it. Only definitions are read.

const { contextOf, loadSource } = require('./object-source');
const { createSqliteSource } = require('./live/sqlite-source');

// So many definitions are read whole. The names of all objects are compared before.
const MOST = 200, ROWS = 5000;
const UNREADABLE = /^ROCKETBRAIN_OBJECT_SOURCE_/u;

/**
 * Those of a MySQL or MariaDB server. `query(sql, values)` answers { columns, rows }, `mentions(text)` tells whether a text may name the target, `tables` are the
 * tables to read as well: [{ schema, name }]. { found: [{ kind, schema, name, text }], notes }.
 */
async function mysqlDefinitions(query, { schemas, mentions, tables = [] }) {
  const context = await contextOf(query), marks = schemas.map(() => '?').join(', '), notes = [];
  const listed = async (kindOf, sql) => (await query(`${sql} IN (${marks}) ORDER BY 1, 2 LIMIT ${ROWS}`, schemas)).rows.map(([schema, name, body, more]) => ({ kind: kindOf(more), schema, name, body, more }));
  const all = [...await listed(() => 'view', 'SELECT TABLE_SCHEMA, TABLE_NAME, VIEW_DEFINITION FROM information_schema.VIEWS WHERE TABLE_SCHEMA'),
    ...(await listed(type => String(type).toLowerCase(), 'SELECT ROUTINE_SCHEMA, ROUTINE_NAME, ROUTINE_DEFINITION, ROUTINE_TYPE FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA')).filter(item => ['procedure', 'function'].includes(item.kind)),
    ...await listed(() => 'trigger', 'SELECT TRIGGER_SCHEMA, TRIGGER_NAME, ACTION_STATEMENT, EVENT_OBJECT_TABLE FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA')];
  // The server gives no body to an account that may not see it. MySQL leaves the text of a view of another account empty as well where SHOW CREATE VIEW tells it.
  const isOpen = item => item.body || item.kind === 'view'; let hidden = all.filter(item => !isOpen(item)).length;
  // The name of a schema stands before the objects of others only in the text, but a trigger belongs to a table that its body need not name.
  const wanted = [...all.filter(item => isOpen(item) && (!item.body || mentions(`${item.schema}.${item.name} ${item.kind === 'trigger' ? item.more : ''} ${item.body}`))), ...tables.map(item => ({ ...item, kind: 'table' }))];
  if (wanted.length > MOST) notes.push(`Only the first ${MOST} of ${wanted.length} definitions were searched.`);
  const found = [];
  for (const { kind, schema, name, body } of wanted.slice(0, MOST)) {
    // The list has the schema before every name of a view, which SHOW CREATE VIEW leaves out for the schema of the session.
    let text = kind === 'view' && body ? `CREATE VIEW \`${name.replaceAll('`', '``')}\` AS ${body}` : undefined;
    if (text === undefined) try { text = (await loadSource(query, context, { kind, schema, name })).source; } catch (error) {
      if (!UNREADABLE.test(error?.code)) throw error;
      // The body is there all the same, only not the statement around it.
      if (body) text = `create ${kind} ${name}\n${body}`; else hidden++;
    }
    if (text && (body || kind === 'table' || mentions(text))) found.push({ kind, schema, name, text });
  }
  if (hidden) notes.push(`${hidden === 1 ? 'One definition' : `${hidden} definitions`} could not be read with this account.`);
  return { found, notes };
}

/** Those of a SQLite file, where every object keeps the statement that made it. */
async function sqliteDefinitions(file, mentions) {
  const connection = await createSqliteSource({ file, existing: true }).connect({ readOnly: true });
  try {
    const [{ rows }] = (await connection.run("SELECT type, name, sql FROM main.sqlite_schema WHERE sql IS NOT NULL AND type IN ('table', 'view', 'trigger') ORDER BY type, name", { maxRows: ROWS })).results;
    // Of a table only what its foreign keys refer to is a usage.
    return { found: rows.filter(([kind, , text]) => mentions(text) && (kind !== 'table' || /\breferences\b/iu.test(text))).slice(0, MOST).map(([kind, name, text]) => ({ kind, schema: 'main', name, text })), notes: [] };
  } finally { await connection.close(); }
}

module.exports = { mysqlDefinitions, sqliteDefinitions };
