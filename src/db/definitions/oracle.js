'use strict';

// Routines, packages, types, triggers, sequences and synonyms of Oracle, out of the ALL_ views that every user can read. ALL_SOURCE keeps the text of all that is written in PL/SQL.
// No Oracle server was here: the queries are from its documentation, and the tests give them the rows that such a server tells.

const { inNeed, lines, literal, named, namesIn, rowsOf, sequenceLines, whole } = require('./shared');

/** The sources of these kinds: [{ name, type, text }] in the order of their names, a specification before its body. */
async function sourcesOf(query, schema, types, what) {
  const rows = await rowsOf(query, `select NAME, TYPE, TEXT from ALL_SOURCE where OWNER = ${literal(schema)} and TYPE in (${types.map(literal).join(', ')})${named('NAME', what)} order by NAME, TYPE, LINE`), found = [];
  for (const [name, type, text] of rows) { const last = found.at(-1); if (last?.name === name && last.type === type) last.text += text ?? ''; else found.push({ name, type, text: text ?? '' }); }
  return found;
}
/** A wrapped source is no text that a user could read, but Oracle takes it as it is. */
const plain = text => text.replace(/\0/gu, '').trim();
async function withBodies(query, schema, type, what) {
  const sources = await sourcesOf(query, schema, [type, `${type} BODY`], what);
  return sources.filter(source => source.type === type).map(({ name, text }) => ({ schema, name, source: plain(text), body: sources.find(other => other.name === name && other.type === `${type} BODY`)?.text }));
}

const read = {
  async routines(query, schema, what) {
    // A function and a procedure of one schema cannot have the same name.
    return (await sourcesOf(query, schema, ['FUNCTION', 'PROCEDURE'], what)).map(({ name, type, text }) => ({ schema, name, isProcedure: type === 'PROCEDURE', source: plain(text) }));
  },
  packages: (query, schema, what) => withBodies(query, schema, 'PACKAGE', what),
  types: (query, schema, what) => withBodies(query, schema, 'TYPE', what),
  async triggers(query, schema, what) {
    const table = what?.table === undefined ? '' : ` and TABLE_NAME = ${literal(what.table)}`;
    const rows = await rowsOf(query, `select TRIGGER_NAME, TABLE_NAME, STATUS from ALL_TRIGGERS where OWNER = ${literal(schema)}${named('TRIGGER_NAME', what)}${table} order by TABLE_NAME, TRIGGER_NAME`); if (!rows.length) return [];
    const sources = new Map((await sourcesOf(query, schema, ['TRIGGER'], what)).map(({ name, text }) => [name, plain(text)]));
    return rows.map(([name, owner, status]) => ({ schema, name, table: owner ?? undefined, isOff: status === 'DISABLED', source: sources.get(name), ...(!sources.get(name) && { untold: `Oracle does not show the source of the trigger ${name} to this user.` }) }));
  },
  async sequences(query, schema, what) {
    // Oracle makes a sequence of its own for an identity column.
    return (await rowsOf(query, `select SEQUENCE_NAME, to_char(MIN_VALUE), to_char(MAX_VALUE), to_char(INCREMENT_BY), CYCLE_FLAG, ORDER_FLAG, to_char(CACHE_SIZE), to_char(LAST_NUMBER) from ALL_SEQUENCES where SEQUENCE_OWNER = ${literal(schema)} and SEQUENCE_NAME not like 'ISEQ$$\\_%' escape '\\'${named('SEQUENCE_NAME', what)} order by SEQUENCE_NAME`))
      .map(([name, min, max, step, cycled, ordered, cache, next]) => ({ schema, name, min, max, step, cycled: cycled === 'Y', isOrdered: ordered === 'Y', cache, next }));
  },
  async synonyms(query, schema, what) {
    return (await rowsOf(query, `select SYNONYM_NAME, TABLE_OWNER, TABLE_NAME, DB_LINK from ALL_SYNONYMS where OWNER = ${literal(schema)}${named('SYNONYM_NAME', what)} order by SYNONYM_NAME`)).map(([name, targetSchema, target, link]) => ({ schema, name, target: { schema: targetSchema ?? undefined, name: target }, link: link ?? undefined }));
  }
};

/** What is written in PL/SQL ends with a line of its own, as its semicolons end nothing for a script. */
const program = text => `create ${text.replace(/;?$/u, ';')}\n/`;
const ofParts = item => [program(item.source), ...(item.body ? [program(plain(item.body))] : [])];
const LARGEST = 10n ** 28n - 1n, LOWEST = -(10n ** 27n - 1n);
const write = {
  routines: item => [program(item.source)], packages: ofParts, types: ofParts,
  triggers: (item, names) => [program(item.source), ...(item.isOff ? [`alter trigger ${names.title(item)} disable;`] : [])],
  sequences(item, names) {
    const isDown = whole(item.step) < 0n, usual = { min: isDown ? LOWEST : 1n, max: isDown ? -1n : LARGEST, start: whole(isDown ? item.max : item.min) };
    // Oracle does not tell the start. A script that begins behind the numbers that were given makes none of them again.
    return [`create sequence ${names.title(item)}${lines([...sequenceLines({ ...item, start: item.next }, usual), item.cache === '0' ? 'nocache' : item.cache !== '20' && `cache ${item.cache}`, item.isOrdered && 'order'])};`];
  },
  synonyms: (item, names) => [`create synonym ${names.title(item)} for ${names.other(item.schema, item.target.schema, item.target.name)}${item.link === undefined ? '' : `@${item.link}`};`]
};

const drop = { routines: item => ({ word: item.isProcedure ? 'procedure' : 'function' }), packages: () => ({ word: 'package' }), types: () => ({ word: 'type', cascade: 'force' }), triggers: () => ({ word: 'trigger' }), sequences: () => ({ word: 'sequence' }), synonyms: () => ({ word: 'synonym' }) };
/** RENAME takes no schema: it works on the objects of the user alone. */
const renamed = (item, names, to) => names.qualified ? undefined : [`rename ${names.title(item)} to ${names.label(to)};`];
const rename = { sequences: renamed, synonyms: renamed };

/** The names and the queries of the views of a schema, for Find Usages. */
const views = (query, schema) => rowsOf(query, `select VIEW_NAME, TEXT from ALL_VIEWS where OWNER = ${literal(schema)} order by VIEW_NAME`);

module.exports = { dialect: 'oracle', views, read, write, drop, rename, script: { before: ['sequences', 'types'], among: ['synonyms', ['packages', { part: 'head' }], 'routines'], after: [['packages', { part: 'body' }], 'triggers'] },
  /** A type stands behind those it names. */
  inOrder: (kind, items) => { if (kind !== 'types') return items; const known = new Set(items.map(item => item.name)); return inNeed(items, item => namesIn(item.source.replace(/[(),;%]/gu, ' ')).map(name => known.has(name) ? name : name.toUpperCase()).filter(name => name !== item.name)); },
  isWritten: kind => !['sequences', 'synonyms'].includes(kind) };
// The body of a package can name routines that name the package.
write.packages = (item, _names, { part } = {}) => part === 'head' ? [program(item.source)] : part === 'body' ? item.body ? [program(plain(item.body))] : [] : ofParts(item);
