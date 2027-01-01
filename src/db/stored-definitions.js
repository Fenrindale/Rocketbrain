'use strict';

// The statements that a data source keeps for its objects, for Find Usages (docs/desktop-05480-object-usages.md): the views, routines and triggers that may
// name what is looked for, and the tables whose foreign keys refer to it. Only definitions are read.

const { contextOf, loadSource } = require('./object-source');
const { createSqliteSource } = require('./live/sqlite-source');
const { quoteText } = require('./engine-values');
const { definitionOf, readWhere, writerOf } = require('./postgresql-definitions');
const engines = require('./engine-definitions');

// So many definitions are read whole. The names of all objects are compared before.
const MOST = 200, ROWS = 5000;
const UNREADABLE = /^ROCKETBRAIN_OBJECT_SOURCE_/u;

/**
 * Those of a MySQL or MariaDB server. `query(sql, values)` answers { columns, rows }, `mentions(text)` tells whether a text may name the target, `tables` are the
 * tables to read as well: [{ schema, name }]. { found: [{ kind, schema, name, text, table }], notes }: `table` is that of a trigger.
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
  for (const { kind, schema, name, body, more } of wanted.slice(0, MOST)) {
    // The list has the schema before every name of a view, which SHOW CREATE VIEW leaves out for the schema of the session.
    let text = kind === 'view' && body ? `CREATE VIEW \`${name.replaceAll('`', '``')}\` AS ${body}` : undefined;
    if (text === undefined) try { text = (await loadSource(query, context, { kind, schema, name })).source; } catch (error) {
      if (!UNREADABLE.test(error?.code)) throw error;
      // The body is there all the same, only not the statement around it.
      if (body) text = `create ${kind} ${name}\n${body}`; else hidden++;
    }
    if (text && (body || kind === 'table' || mentions(text))) found.push({ kind, schema, name, text, ...kind === 'trigger' && { table: more } });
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

const P = 'pg_catalog.', OWN = `n.nspname <> 'information_schema' and n.nspname !~ '^pg_'`;
/** Whether an object belongs to an extension, whose definitions nobody here has written. */
const notOf = (oid, catalog) => `not exists (select 1 from ${P}pg_depend d where d.classid = '${P}${catalog}'::regclass and d.objid = ${oid} and d.deptype = 'e')`;
/**
 * Those of a PostgreSQL database, in all of its schemas. The server compares the texts itself. `query(sql)` answers { rows }, `home` is the schema that a name alone belongs to in the session: the
 * names of others are written with theirs. `target`: { kind, name, schema, table }. { found: [{ kind, schema, name, text, home, oid, table }], notes }: `oid` tells the routines of one name apart, `table` is that of a trigger.
 */
async function postgresqlDefinitions(query, { target, home, naming }) {
  const literal = value => quoteText(value, 'postgresql'), has = (text, name) => `${P}strpos(${P}lower(${text}), ${P}lower(${literal(name)})) > 0`;
  // A routine that reads * of a table reads every column of it.
  const mentions = text => target.kind === 'column' ? `(${has(text, target.name)} or ${P}strpos(${text}, '*') > 0 and ${has(text, target.table)})` : has(text, target.name);
  const names = schema => writerOf(naming, schema !== home), written = (kind, item) => definitionOf(kind, { ...item, owner: undefined, comment: null, enabled: 'O' }, { naming, qualified: item.schema !== home }).text, found = [];
  const { rows: views } = await query(`select n.nspname, c.relname, c.relkind, ${P}pg_get_viewdef(c.oid, true) from ${P}pg_class c join ${P}pg_namespace n on n.oid = c.relnamespace where c.relkind in ('v', 'm') and ${OWN} and ${notOf('c.oid', 'pg_class')} and ${mentions(`${P}pg_get_viewdef(c.oid, true)`)} order by 1, 2`);
  for (const [schema, name, kind, text] of views) found.push({ kind: 'view', schema, name, text: `create ${kind === 'm' ? 'materialized ' : ''}view ${names(schema).title({ schema, name })} as\n${text}\n` });
  const parts = version => `${P}concat_ws(' ', ${P}pg_get_function_arguments(p.oid), ${P}pg_get_function_result(p.oid), p.prosrc${version >= 140000 ? `, ${P}pg_get_function_sqlbody(p.oid)` : ''})`;
  // The text of a routine stands as it was written. A name alone in it means what the schema of the routine has, where that has the same.
  const isCalled = ['procedure', 'function'].includes(target.kind), owned = target.kind === 'column' || target.kind === 'index' ? target.table : target.name;
  const { rows: twins } = await query(`select distinct n.nspname from ${P}pg_namespace n join ${isCalled ? `${P}pg_proc o on o.pronamespace = n.oid and o.proname` : `${P}pg_class o on o.relnamespace = n.oid and o.relname`} = ${literal(owned)} where n.nspname <> ${literal(home)}`), own = new Set(twins.map(([schema]) => schema));
  const routines = await readWhere(query, 'routines', version => `${OWN} and l.lanname not in ('internal', 'c') and not exists (select 1 from ${P}pg_aggregate a where a.aggfnoid = p.oid) and ${notOf('p.oid', 'pg_proc')} and ${mentions(parts(version))}`);
  for (const item of routines) found.push({ kind: item.kind === 'p' ? 'procedure' : 'function', schema: item.schema, name: item.name, oid: item.oid, text: written('routines', item), ...own.has(item.schema) && { home: item.schema } });
  for (const item of await readWhere(query, 'triggers', () => `${OWN} and ${mentions(`${P}pg_get_triggerdef(g.oid)`)}`)) found.push({ kind: 'trigger', schema: item.schema, name: item.name, table: item.table, text: written('triggers', item) });
  const table = target.kind === 'column' ? target.table : target.kind === 'table' ? target.name : undefined;
  if (table !== undefined) {
    const { rows } = await query(`select n.nspname, c.relname, k.conname, ${P}pg_get_constraintdef(k.oid) from ${P}pg_constraint k join ${P}pg_class c on c.oid = k.conrelid join ${P}pg_namespace n on n.oid = c.relnamespace join ${P}pg_class o on o.oid = k.confrelid join ${P}pg_namespace s on s.oid = o.relnamespace where k.contype = 'f' and o.relname = ${literal(table)} and s.nspname = ${literal(target.schema ?? home)} order by 1, 2, 3`), tables = new Map();
    for (const [schema, name, constraint, text] of rows) { const own = names(schema), key = JSON.stringify([schema, name]); if (!tables.has(key)) tables.set(key, { kind: 'table', schema, name, text: '' }); tables.get(key).text += `alter table ${own.title({ schema, name })}\n    add constraint ${own.label(constraint)} ${text};\n`; }
    found.push(...tables.values());
  }
  return { found: found.slice(0, MOST).map(item => ({ home, ...item })), notes: found.length > MOST ? [`Only the first ${MOST} of ${found.length} definitions were searched.`] : [] };
}

const LISTS = { views: 'view', routines: 'routine', packages: 'package', triggers: 'trigger' };
/**
 * Those of the other engines behind a driver, in these schemas. Their catalogs keep the texts in different ways, so all of them are read and compared here. `query(sql)` answers { rows }, `home` is the schema that
 * a name alone belongs to in the session, and `mentions(text)` tells whether a text may name the target. { found: [{ kind, schema, name, text, home, table }], notes } as above.
 */
async function engineDefinitions(query, { dialect, schemas, home, mentions, naming }) {
  const found = [], notes = []; let untold = 0;
  for (const schema of schemas) for (const [list, kind] of Object.entries(LISTS)) {
    if (list !== 'views' && !engines.isDefined(dialect, list)) continue;
    const isAway = schema !== home; let items;
    // One list that a user may not read, or that an older server does not have, is no reason to leave out the others.
    try { items = list === 'views' ? await engines.readViews(dialect, query, schema, { naming, qualified: isAway }) : await engines.readObjects(dialect, query, list, schema); }
    catch (error) { if (/_CANCELLED$/u.test(error.code ?? '')) throw error; notes.push(`The ${list}${schema ? ` of ${schema}` : ''} could not be read: ${error.message}`); continue; }
    for (const item of items) {
      if (item.untold) { untold++; continue; }
      const text = item.text !== undefined && list === 'views' ? item.text : engines.definitionOf(dialect, list, item, { naming, qualified: isAway }).text; if (!mentions(text)) continue;
      const isProcedure = kind === 'routine' && /procedure/iu.test(engines.dropTarget(dialect, list, item).words.word);
      found.push({ kind: kind === 'routine' ? isProcedure ? 'procedure' : 'function' : kind, schema: schema ?? '', name: item.name, text, home: schema ?? '', ...(item.table && { table: item.table }) });
    }
  }
  if (untold) notes.push(`${untold === 1 ? 'One definition' : `${untold} definitions`} could not be read with this account.`);
  if (found.length > MOST) notes.push(`Only the first ${MOST} of ${found.length} definitions were searched.`);
  return { found: found.slice(0, MOST), notes };
}

module.exports = { engineDefinitions, mysqlDefinitions, postgresqlDefinitions, sqliteDefinitions };
