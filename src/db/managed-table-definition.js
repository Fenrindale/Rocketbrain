'use strict';

const { HEADER, inOrder } = require('./table-ddl');
const { mysqlName, tableDdl, viewDdl, routineDdl, triggerDdl, ddlFacts } = require('./mysql-ddl');
const { viewQuery } = require('./view-query');

/**
 * The text the DDL editor shows for an object of MySQL or MariaDB. `loaded` is what SHOW CREATE gave.
 *
 * `original` keeps the statement of the server, `renamed` writes it for another name. `qualified` writes the schema in front of the names, `only` asks for one key, index or check of a table. An object with a part
 * this does not know is shown with the statement of the server.
 */
async function renderDefinition(loaded, query, { original = false, qualified = false, heading = true, only, renamed, facts, place, surrogate } = {}) {
  const { object, source, dialect } = loaded, plain = source.replace(/;?\s*$/u, ';\n\n'), options = { dialect, only, heading, renamed, place, surrogate };
  if (original) return plain;
  if (qualified) options.prefix = `${mysqlName(object.schema, dialect)}.`;
  try {
    if (object.kind === 'view') {
      const { rows } = await query('SELECT VIEW_DEFINITION FROM information_schema.VIEWS WHERE BINARY TABLE_SCHEMA=BINARY ? AND BINARY TABLE_NAME=BINARY ?', [object.schema, object.name]);
      return viewDdl(source, { ...options, query: rows[0]?.[0] || undefined, format: viewQuery });
    }
    if (object.kind === 'trigger') return triggerDdl(source, options);
    if (!['table', 'procedure', 'function'].includes(object.kind)) return plain;
    options.facts = facts ?? await ddlFacts(query, object.schema, object.kind === 'table' ? object.name : undefined);
    // Other modes write names the way this does not read them.
    if (/\b(?:ORACLE|ANSI|ANSI_QUOTES)\b/iu.test(options.facts.mode ?? '')) throw Error('The session writes its statements in another way.');
    return object.kind === 'table' ? tableDdl(source, options) : routineDdl(source, options);
  } catch (error) {
    if (only || renamed !== undefined) throw error;
    return object.kind === 'table' && heading ? HEADER + source : plain;
  }
}

const refs = source => [...source.matchAll(/\bREFERENCES `((?:[^`]|``)+)`(?!\.)/gu)].map(([, name]) => name.replaceAll('``', '`'));
/**
 * Statements that make what a row of Database Explorer stands for. `what`: { kind, schema, name, table, text, names } with the kinds schema, tables, views,
 * routines, table, view, procedure, function, trigger, column, key, foreignKey, check and index. `load(object)` gives what SHOW CREATE says of an object.
 * Without `qualified` one object is written with its schema and the objects of a schema or folder without it.
 */
async function mysqlScript(what, query, load, { original = false, qualified, renamed, place, surrogate } = {}) {
  const { kind, schema } = what;
  if (!['schema', 'tables', 'views', 'routines'].includes(kind)) {
    const part = ['column', 'key', 'foreignKey', 'check', 'index'].includes(kind);
    return renderDefinition(await load(part ? { schema, name: what.table, kind: 'table' } : { schema, name: what.name, kind }), query, { original, qualified: qualified ?? true, heading: false, renamed, place, surrogate, ...(part && { only: what }) });
  }
  const facts = original ? undefined : await ddlFacts(query, schema), wanted = object => what.names === undefined || what.names.includes(object.name), found = [];
  const every = kind === 'schema', order = (one, other) => one.name < other.name ? -1 : 1;
  if (every || kind !== 'routines') {
    const { rows } = await query('SELECT TABLE_NAME,TABLE_TYPE,CREATE_OPTIONS FROM information_schema.TABLES WHERE BINARY TABLE_SCHEMA=BINARY ?', [schema]);
    const objects = rows.map(([name, type, options]) => ({ name, kind: /VIEW/u.test(type) ? 'view' : type === 'SEQUENCE' ? undefined : 'table', options })).filter(object => object.kind && wanted(object));
    const tables = every || kind === 'tables' ? await Promise.all(objects.filter(object => object.kind === 'table').map(async object => ({ ...object, loaded: await load({ schema, name: object.name, kind: 'table' }) }))) : [];
    found.push(...inOrder(tables, object => refs(object.loaded.source)), ...every || kind === 'views' ? objects.filter(object => object.kind === 'view').sort(order) : []);
  }
  if (every || kind === 'routines') {
    const { rows } = await query("SELECT ROUTINE_NAME,ROUTINE_TYPE FROM information_schema.ROUTINES WHERE BINARY ROUTINE_SCHEMA=BINARY ? AND ROUTINE_TYPE IN ('PROCEDURE','FUNCTION')", [schema]);
    found.push(...rows.map(([name, type]) => ({ name, kind: type.toLowerCase() })).filter(wanted).sort(order));
  }
  // Nothing is an answer for an empty schema only.
  if (!found.length && !(await query('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE BINARY SCHEMA_NAME=BINARY ?', [schema])).rows.length) throw Error(`The schema ${schema} is not on the server any more. Refresh the data source in Database Explorer.`);
  const texts = [];
  for (const object of found) {
    texts.push(await renderDefinition(object.loaded ?? await load({ schema, name: object.name, kind: object.kind }), query, { original, qualified: qualified ?? !every, heading: false, place, surrogate, facts: facts && { ...facts, options: object.options ?? '' } }));
  }
  return texts.join('');
}

/** The tables, views, sequences, procedures, functions, triggers and events of a schema: [{ name, kind }]. */
async function mysqlObjects(query, schema) {
  const { rows: tables } = await query('SELECT TABLE_NAME,TABLE_TYPE FROM information_schema.TABLES WHERE BINARY TABLE_SCHEMA=BINARY ?', [schema]);
  const { rows: routines } = await query("SELECT ROUTINE_NAME,ROUTINE_TYPE FROM information_schema.ROUTINES WHERE BINARY ROUTINE_SCHEMA=BINARY ? AND ROUTINE_TYPE IN ('PROCEDURE','FUNCTION')", [schema]);
  const { rows: triggers } = await query('SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE BINARY TRIGGER_SCHEMA=BINARY ?', [schema]);
  const { rows: events } = await query('SELECT EVENT_NAME FROM information_schema.EVENTS WHERE BINARY EVENT_SCHEMA=BINARY ?', [schema]);
  return [...tables.map(([name, type]) => ({ name, kind: type === 'SEQUENCE' ? 'sequence' : /VIEW/u.test(type) ? 'view' : 'table' })), ...routines.map(([name, type]) => ({ name, kind: type.toLowerCase() })),
    ...triggers.map(([name]) => ({ name, kind: 'trigger' })), ...events.map(([name]) => ({ name, kind: 'event' }))];
}

module.exports = { renderDefinition, mysqlObjects, mysqlScript };
