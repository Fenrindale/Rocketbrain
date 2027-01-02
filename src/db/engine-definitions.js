'use strict';

// The definitions of what a schema has beside its tables and views, for every engine whose catalog Rocketbrain reads: the door to src/db/postgresql-definitions.js and to the files of
// src/db/definitions/, one for each of the other engines. A kind is 'routines', 'sequences', 'types', 'triggers', 'synonyms', 'constants', 'packages' or 'rules'.

const { HEADER } = require('./table-ddl');
const postgresql = require('./postgresql-definitions');
const { writerOf } = require('./definitions/shared');

const ENGINES = { postgresql: require('./definitions/postgresql'), h2: require('./definitions/h2'), hsqldb: require('./definitions/hsqldb'), derby: require('./definitions/derby'), firebird: require('./definitions/firebird'), duckdb: require('./definitions/duckdb'),
  oracle: require('./definitions/oracle'), sqlserver: require('./definitions/sqlserver') };
// These are read and written by the file of their own.
const OF_POSTGRESQL = new Set(['routines', 'sequences', 'types', 'triggers']);
const isOlder = (dialect, kind) => dialect === 'postgresql' && OF_POSTGRESQL.has(kind);

/** Whether Rocketbrain reads and writes the definitions of a kind for an engine. */
const isDefined = (dialect, kind) => Object.hasOwn(ENGINES, dialect ?? '') && (isOlder(dialect, kind) || Object.hasOwn(ENGINES[dialect].read, kind));
const engineOf = (dialect, kind) => { if (!isDefined(dialect, kind)) throw Error('Rocketbrain does not write the definitions of these objects for this engine.'); return ENGINES[dialect]; };

/** The objects of a kind in a schema, or those that `what` names: { name, specific, table, isTable, type }. `query(sql)` answers { rows }. */
async function readObjects(dialect, query, kind, schema, what) {
  const engine = engineOf(dialect, kind); return isOlder(dialect, kind) ? postgresql.readObjects(query, kind, schema, what) : engine.read[kind](query, schema, what);
}

/** The place of the name of an object in its text: behind CREATE and the words of its kind. */
function placeOfName(text, { name }, label) {
  const from = /\bcreate\b/iu.exec(text)?.index ?? 0, places = [label(name), `"${name.replaceAll('"', '""')}"`, name].map(form => text.indexOf(form, from)).filter(at => at >= 0);
  if (places.length) return Math.min(...places);
  const at = text.toLowerCase().indexOf(name.toLowerCase(), from); return at < 0 ? 0 : at;
}
/** The text of an object and where its name stands in it: { text, at }. An object that the server does not tell enough of is an error that says so. */
function definitionOf(dialect, kind, item, { naming, qualified = false, heading = false, ...options } = {}) {
  const engine = engineOf(dialect, kind); if (isOlder(dialect, kind)) return postgresql.definitionOf(kind, item, { naming, qualified, heading, ...options });
  if (item.untold) throw Error(item.untold);
  const names = writerOf(dialect, naming, qualified), body = `${engine.write[kind](item, names, options).join('\n\n')}\n\n`, head = heading && !engine.isWritten(kind, item) ? HEADER : '';
  return { text: head + body, at: head.length + placeOfName(body, item, names.label) };
}

/** The objects of a folder for a script, in the order in which they can be made. `left` gets the names of those that the server does not tell enough of, `extensions` those of the extensions that made some. */
function scriptObjects(dialect, kind, objects, { extensions = new Set(), left = new Set() } = {}) {
  if (isOlder(dialect, kind) && kind !== 'triggers') return postgresql.scriptObjects(kind, objects, extensions);
  const told = objects.filter(item => { if (item.untold) left.add(item.name); return !item.untold; });
  return ENGINES[dialect].inOrder?.(kind, told) ?? told;
}

/** What the script of a schema has beside its tables and views: { before, among: [{ name, text }], behind(table), after }, or undefined where the catalog of the server is not read. */
async function readSchemaParts(dialect, query, schema, { extensions = new Set(), left = new Set(), ...options } = {}) {
  if (dialect === 'postgresql') return postgresql.readSchemaParts(query, schema, { extensions, ...options });
  const engine = ENGINES[dialect]; if (!engine) return undefined;
  const read = new Map(), written = async (parts = []) => {
    const found = [];
    for (const part of parts) {
      const [kind, how] = Array.isArray(part) ? part : [part]; if (!read.has(kind)) read.set(kind, scriptObjects(dialect, kind, await engine.read[kind](query, schema), { extensions, left }));
      for (const item of read.get(kind)) found.push({ name: item.name, text: engine.write[kind](item, writerOf(dialect, options.naming, options.qualified), how).map(text => `${text}\n\n`).join('') });
    }
    return found;
  }, textOf = async parts => (await written(parts)).map(({ text }) => text).join('');
  const { script } = engine, before = await textOf(script.before), among = await written(script.among); return { before, among, after: await textOf(script.after), behind: () => '' };
}

/**
 * The same as objects of their own, for files that hold one each: [{ kind, item, turn, write({ naming, qualified }) }] in the order in which they can be made. `turn` says where they go: -1 before the
 * tables, 0 between the tables and the views, 1 behind them, as triggers and rules, whose functions have to be there. What goes into the file of a table has its name as `table`.
 */
async function readSchemaObjects(dialect, query, schema, { extensions = new Set(), left = new Set() } = {}) {
  const found = [], { script } = ENGINES[dialect], listed = script ? [script.before, script.among ?? [], script.after] : [['sequences', 'types'], ['routines'], ['triggers', 'rules']], done = new Set();
  for (const [at, parts] of listed.entries()) for (const part of parts) {
    const kind = [part].flat()[0]; if (done.has(kind) || !isDefined(dialect, kind)) continue; done.add(kind);
    for (const item of scriptObjects(dialect, kind, await readObjects(dialect, query, kind, schema), { extensions, left })) {
      found.push({ kind, item, turn: at - 1, write: ({ naming, qualified }) => definitionOf(dialect, kind, item, { naming, qualified, isAlone: false }).text });
      if (dialect === 'postgresql' && kind === 'sequences' && item.column?.[1]) found.push({ kind, item, turn: 1, table: item.column[1], write: options => postgresql.sequenceOwner(item, options) });
    }
  }
  return found;
}

/** Whether the texts of the views, routines and triggers of an engine can be searched. PostgreSQL is asked by src/db/stored-definitions.js itself. */
const readsTexts = dialect => dialect !== 'postgresql' && Object.hasOwn(ENGINES[dialect] ?? {}, 'views');
/** The views of a schema with their statements: [{ schema, name, text }]. */
async function readViews(dialect, query, schema, { naming, qualified = false } = {}) {
  const names = writerOf(dialect, naming, qualified);
  return (await ENGINES[dialect].views(query, schema)).map(([name, text]) => ({ schema, name, text: /^\s*create\b/iu.test(text) ? text : `create view ${names.title({ schema, name })} as\n${text}` }));
}

/** Where the objects of a kind stand in the script of a schema: below 0 before its tables, above 0 behind them. What is dropped goes the other way. */
function placeInScript(dialect, kind) {
  const { before, among = [], after } = ENGINES[dialect].script ?? { before: ['sequences', 'types'], after: ['routines', 'triggers', 'rules'] }, at = list => list.map(part => [part].flat()[0]).lastIndexOf(kind);
  return at(before) >= 0 ? at(before) - before.length : Math.max(0, at([...among, ...after])) + 1;
}

/** The object as Confirm Drop takes it (dropSql of src/db/tree-objects.js): `words` holds what its DROP is made of. */
const dropTarget = (dialect, kind, item) => ({ family: 'jdbc', kind: 'named', name: item.name, schema: item.schema, table: item.table, words: engineOf(dialect, kind).drop[kind](item) });
/** The statements that give an object another name, or undefined where its engine has none. The names stand with their schema where `current` is another one. */
function renameStatements(dialect, kind, item, to, { naming, current } = {}) {
  const own = engineOf(dialect, kind).rename[kind]; if (item.untold && own) throw Error(item.untold);
  return own?.(item, writerOf(dialect, naming, item.schema !== undefined && item.schema !== current), to)?.map(text => text.replace(/\n(?:\/|go)$/u, ''));
}
/** Whether an engine has a statement for another name of a kind at all, which the menu asks. */
const canRename = (dialect, kind) => Object.hasOwn(ENGINES[dialect]?.rename ?? {}, kind);

module.exports = { readSchemaObjects, canRename, definitionOf, dropTarget, isDefined, kindsOf: dialect => Object.hasOwn(ENGINES, dialect ?? '') ? [...(dialect === 'postgresql' ? OF_POSTGRESQL : []), ...Object.keys(ENGINES[dialect].read)] : [], placeInScript, readObjects, readSchemaParts, readViews, readsTexts, renameStatements, scriptObjects };
