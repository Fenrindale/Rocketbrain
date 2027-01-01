'use strict';

// What src/db/postgresql-definitions.js does not have: the rules of tables and views, and how the objects of PostgreSQL are dropped and get another name.

const { commentOn, literal, named, rowsOf } = require('./shared');

const P = 'pg_catalog.';
const read = {
  async rules(query, schema, what) {
    const table = what?.table === undefined ? '' : ` and c.relname = ${literal(what.table)}`;
    return (await rowsOf(query, `select r.rulename, c.relname, ${P}pg_get_ruledef(r.oid, true), r.ev_enabled, ${P}obj_description(r.oid, 'pg_rewrite') from ${P}pg_rewrite r join ${P}pg_class c on c.oid = r.ev_class join ${P}pg_namespace n on n.oid = c.relnamespace where n.nspname = ${literal(schema)} and r.rulename <> '_RETURN'${named('r.rulename', what)}${table} order by c.relname, r.rulename`))
      .map(([name, owner, source, state, comment]) => ({ schema, name, table: owner, source, state, comment }));
  }
};
const write = {
  rules(item, names) {
    const table = names.other(item.schema, item.schema, item.table), own = names.label(item.name), state = { D: 'disable', R: 'enable replica', A: 'enable always' }[item.state];
    return [`${item.source.trim().replace(/;$/u, '')};`, ...commentOn('rule', `${own} on ${table}`, item.comment), ...(state ? [`alter table ${table} ${state} rule ${own};`] : [])];
  }
};

/** The arguments that tell a routine from others of its name. */
const argumentsOf = item => item.kind === 'a' ? `(${item.own || '*'})` : `(${(item.types ?? []).filter(([mode]) => mode !== 't').map(([mode, type]) => ({ o: 'out ', b: 'inout ' }[mode] ?? '') + type).join(', ')})`;
const wordOf = item => ({ a: 'aggregate', p: 'procedure' })[item.kind] ?? 'function', typeWord = item => item.kind === 'd' ? 'domain' : 'type';
const drop = {
  routines: item => ({ word: wordOf(item), exists: true, cascade: 'cascade', given: argumentsOf(item) }), sequences: () => ({ word: 'sequence', exists: true, cascade: 'cascade' }), types: item => ({ word: typeWord(item), exists: true, cascade: 'cascade' }),
  rules: item => ({ word: 'rule', exists: true, cascade: 'cascade', on: item.table }), triggers: item => ({ word: 'trigger', exists: true, cascade: 'cascade', on: item.table })
};
const renamed = (word, more = () => '') => (item, names, to) => [`alter ${word(item)} ${names.title(item)}${more(item)} rename to ${names.label(to)};`];
const rename = { routines: renamed(wordOf, argumentsOf), sequences: renamed(() => 'sequence'), types: renamed(typeWord), rules: (item, names, to) => [`alter rule ${names.label(item.name)} on ${names.title({ schema: item.schema, name: item.table })} rename to ${names.label(to)};`] };

/** The names and the queries of the views of a schema. Find Usages has a question of its own for them (src/db/stored-definitions.js). */
const views = (query, schema) => rowsOf(query, `select c.relname, ${P}pg_get_viewdef(c.oid) from ${P}pg_class c join ${P}pg_namespace n on n.oid = c.relnamespace where n.nspname = ${literal(schema)} and c.relkind in ('v', 'm') order by c.relname`);

module.exports = { dialect: 'postgresql', views, read, write, drop, rename, isWritten: () => true };
