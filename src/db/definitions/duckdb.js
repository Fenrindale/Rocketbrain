'use strict';

// Macros, sequences and types of DuckDB. Its catalog has their parts; what a type is made of and the default values of a macro are asked for in other ways. Not observed in the original.

const { commentOn, lines, literal, named, rowsOf, sequenceLines, whole, limitsOf } = require('./shared');

const HERE = 'database_name = current_database()';
const quoted = name => `"${name.replaceAll('"', '""')}"`;
/** A list of texts as JSON, so that no letter in them ends one. */
const listOf = text => text === null ? [] : JSON.parse(text);

/** What stands between the brackets of a macro, out of what DuckDB offers for a call that does not fit: b := 5. `names` and `types` are those of its parameters. */
function defaultsOf(offered, names, types) {
  const plain = text => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const pattern = names.map((name, at) => `${plain(name)}${types[at] ? `(?: ${plain(types[at])})?` : ''}(?: := ([^]+?))?`).join(', '), found = new RegExp(`^${pattern}$`, 'u').exec(offered);
  return found && names.map((_name, at) => found[at + 1]);
}
/** The macros that DuckDB names in its message, in the order in which the forms of a macro were written: the text between the brackets of each. */
async function offersOf(query, { schema, name, isTable }) {
  // The call names a parameter that no macro has. DuckDB refuses it before anything runs, and tells the forms that there are.
  const call = `${quoted(schema)}.${quoted(name)}(rocketbrain_no_parameter := 1)`;
  try { await query(isTable ? `select * from ${call}` : `select ${call}`); return undefined; }
  catch (error) {
    const [, listed] = /Candidate macros?:\s*([^]*)$/u.exec(String(error.message)) ?? []; if (!listed) return undefined;
    return listed.split(/\r?\n/u).map(line => line.trim()).filter(line => /^(?:"(?:[^"]|"")*"|[^\s(]+)\([^]*\)$/u.test(line)).map(line => line.replace(/^(?:"(?:[^"]|"")*"|[^\s(]+)\(/u, '').slice(0, -1));
  }
}

const read = {
  async sequences(query, schema, what) {
    return (await rowsOf(query, `select sequence_name, start_value, min_value, max_value, increment_by, cycle, comment from duckdb_sequences() where ${HERE} and schema_name = ${literal(schema)}${named('sequence_name', what)} order by sequence_name`))
      .map(([name, start, min, max, step, cycled, comment]) => ({ schema, name, start, min, max, step, cycled: cycled === 'true', comment }));
  },
  async types(query, schema, what) {
    const rows = await rowsOf(query, `select type_name, comment from duckdb_types() where ${HERE} and schema_name = ${literal(schema)} and not internal${named('type_name', what)} order by type_oid`); if (!rows.length) return [];
    const [texts] = await rowsOf(query, `select ${rows.map(([name]) => `typeof(null::${quoted(schema)}.${quoted(name)})`).join(', ')}`);
    return rows.map(([name, comment], at) => ({ schema, name, type: texts[at], comment }));
  },
  async routines(query, schema, what) {
    const kinds = what?.isTable === undefined ? "'macro', 'table_macro'" : what.isTable ? "'table_macro'" : "'macro'", found = new Map();
    const rows = await rowsOf(query, `select function_name, function_type, to_json(parameters)::varchar, to_json(parameter_types)::varchar, macro_definition, comment from duckdb_functions() where ${HERE} and schema_name = ${literal(schema)} and not internal and function_type in (${kinds})${named('function_name', what)} order by function_oid`);
    // A macro with several forms has a row for each of them.
    for (const [name, kind, given, types, text, comment] of rows) {
      const key = JSON.stringify([name, kind]); if (!found.has(key)) found.set(key, { schema, name, isTable: kind === 'table_macro', comment, forms: [] });
      found.get(key).forms.push({ given: listOf(given), types: listOf(types), text });
    }
    for (const item of found.values()) {
      if (item.forms.every(form => !form.given.length)) continue;
      const offers = await offersOf(query, item);
      for (const [at, form] of item.forms.entries()) { form.initial = offers?.[at] === undefined ? undefined : defaultsOf(offers[at], form.given, form.types); if (!form.initial && form.given.length) item.isUnsure = true; }
    }
    return [...found.values()];
  }
};

const write = {
  sequences(item, names) {
    const isDown = whole(item.step) < 0n, [low, high] = limitsOf('BIGINT'), title = names.title(item);
    return [`create sequence ${title}${lines(sequenceLines(item, { min: isDown ? low : 1n, max: isDown ? -1n : high, start: whole(isDown ? item.max : item.min) }))};`, ...commentOn('sequence', title, item.comment)];
  },
  types: (item, names) => [`create type ${names.title(item)} as ${item.type.replace(/^ENUM\(/u, 'ENUM (')};`, ...commentOn('type', names.title(item), item.comment)],
  routines(item, names) {
    const title = names.title(item), given = form => form.given.map((name, at) => `${names.label(name)}${form.types[at] ? ` ${form.types[at]}` : ''}${form.initial?.[at] === undefined ? '' : ` := ${form.initial[at]}`}`).join(', ');
    return [`${item.isUnsure ? '-- DuckDB did not tell whether the parameters have default values.\n' : ''}create macro ${title}${item.forms.map((form, at) => `${at ? ',\n    ' : ''}(${given(form)}) as${item.isTable ? ' table' : ''}${item.forms.length > 1 ? ' ' : `\n    `}${form.text}`).join('')};`, ...commentOn(item.isTable ? 'macro table' : 'macro', title, item.comment)];
  }
};

const drop = { routines: item => ({ word: item.isTable ? 'macro table' : 'macro', exists: true }), sequences: () => ({ word: 'sequence', exists: true, cascade: 'cascade' }), types: () => ({ word: 'type', exists: true, cascade: 'cascade' }) };
// DuckDB gives none of these another name.
const rename = { routines: (item, names, to) => [`drop ${drop.routines(item).word} ${names.title(item)};`, ...write.routines({ ...item, name: to }, names)] };

/** The names and the queries of the views of a schema, for Find Usages. */
const views = (query, schema) => rowsOf(query, `select view_name, sql from duckdb_views() where ${HERE} and schema_name = ${literal(schema)} and not internal order by view_name`);

module.exports = { dialect: 'duckdb', views, read, write, drop, rename, script: { before: ['sequences', 'types'], among: ['routines'], after: [] }, isWritten: () => false };
