'use strict';

// What the definitions of all engines are written with. A file beside this one reads the catalog of one engine and writes what it found; src/db/engine-definitions.js is the door to them.
//
// Such a file gives { read, write, drop, rename, script }:
//   read[kind](query, schema, what)   the objects of a kind in a schema, or those that `what` names: { name, specific, table, isTable }. An object has `name`, and `schema` where the engine has schemas.
//                                     One that the server does not tell enough of has `untold`, a sentence that says why.
//   write[kind](item, names)          its statements, each one with its end
//   drop[kind](item)                  what its DROP is made of: { word, exists, cascade, given, behind, on, name }. `exists`: it can stand with IF EXISTS; `cascade`: the word that drops what needs it as well;
//                                     `given`: the arguments behind the name, `behind`: a word at the end, `on`: the table it stands on, `name`: another name than that of the row
//   rename[kind](item, names, to)     the statements that give it another name; a kind that is missing cannot be renamed
//   script                            what stands before and behind the tables and views in the script of a schema, and what stands among them where it is needed: { before, among, after }
//   views(query, schema)              the names and the texts of the views, as rows: the whole statement or the query alone

const { quoteName } = require('../grid-statements');

const DEFINITION = '    ';
/** A text for SQL. These engines read a backslash as it stands. */
const literal = value => `'${String(value).replaceAll("'", "''")}'`;
/** The end of a condition for the name that is asked for, or nothing for all of them. */
const named = (column, what) => what?.name === undefined ? '' : ` and ${column} = ${literal(what.name)}`;
const rowsOf = async (query, sql) => (await query(sql)).rows;

/** How a text writes names: `title` for the object itself, `other` for one that may stand in another schema than `own`. */
function writerOf(dialect, naming, qualified = false) {
  const label = name => quoteName(name, dialect, naming), before = schema => schema ? `${label(schema)}.` : '';
  return { label, qualified, title: ({ schema, name }) => (qualified ? before(schema) : '') + label(name), other: (own, schema, name) => (qualified || schema !== own ? before(schema) : '') + label(name) };
}
const lines = list => list.filter(Boolean).map(line => `\n${DEFINITION}${line}`).join('');
const commentOn = (what, title, comment) => comment ? [`comment on ${what} ${title} is ${literal(comment)};`] : [];

const LIMITS = { TINYINT: [-128n, 127n], SMALLINT: [-32768n, 32767n], INTEGER: [-2147483648n, 2147483647n], INT: [-2147483648n, 2147483647n], BIGINT: [-9223372036854775808n, 9223372036854775807n] };
/** The first and the last number of a type, or nothing for one without a limit that is known here. */
const limitsOf = type => LIMITS[String(type).toUpperCase()];
const whole = value => { try { return value === null || value === undefined || value === '' ? undefined : BigInt(String(value).trim()); } catch { return undefined; } };

/**
 * The lines of a sequence, without what is there anyway. `usual`: the type, the bounds [min, max] and the start that a sequence has without a word about them.
 */
function sequenceLines({ type, start, min, max, step, cycled }, usual) {
  const is = (value, expected) => value === undefined || value === null || expected !== undefined && whole(value) === expected;
  return [type && type !== usual.type && `as ${type}`, !is(start, usual.start) && `start with ${start}`, !is(max, usual.max) && `maxvalue ${max}`, !is(step, 1n) && `increment by ${step}`, !is(min, usual.min) && `minvalue ${min}`, cycled && 'cycle'];
}

/** A source between dollar signs, or as a text where it has such signs itself. */
const dollars = source => source.includes('$$') || source.endsWith('$') ? literal(source) : `$$${source}$$`;

/** Objects in an order in which each stands behind those it needs: `needs(item)` gives their names. */
function inNeed(items, needs) {
  const byName = new Map(items.map(item => [item.name, item])), done = new Set(), found = [];
  const add = item => { if (done.has(item)) return; done.add(item); for (const name of needs(item)) if (byName.has(name)) add(byName.get(name)); found.push(item); };
  items.forEach(add); return found;
}

/** The names in a text such as "APP"."SHELF". */
const namesIn = text => [...String(text ?? '').matchAll(/"((?:[^"]|"")*)"|\[((?:[^\]]|\]\])*)\]|([^".[\]\s]+)/gu)].map(([, quoted, bracketed, plain]) => quoted?.replaceAll('""', '"') ?? bracketed?.replaceAll(']]', ']') ?? plain);

module.exports = { DEFINITION, commentOn, dollars, inNeed, limitsOf, lines, literal, named, namesIn, rowsOf, sequenceLines, whole, writerOf };
