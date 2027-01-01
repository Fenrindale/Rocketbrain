'use strict';

// Routines, sequences, domains, distinct types, synonyms and triggers of HSQLDB. The server keeps the whole statement of a routine; the others are written here. Not observed in the original.

const { commentOn, limitsOf, lines, literal, named, rowsOf, sequenceLines, whole } = require('./shared');

const I = 'INFORMATION_SCHEMA.';
const isMade = name => /^SYS_CT_\d+$/u.test(name);
/** The comments of the objects of one kind, by their names. A domain, a type and a synonym have none. */
const commentsOf = async (query, schema, type) => new Map(await rowsOf(query, `select OBJECT_NAME, COMMENT from ${I}SYSTEM_COMMENTS where OBJECT_SCHEMA = ${literal(schema)} and OBJECT_TYPE = ${literal(type)}`));

const read = {
  async sequences(query, schema, what) {
    const rows = await rowsOf(query, `select SEQUENCE_NAME, DTD_IDENTIFIER, START_VALUE, MINIMUM_VALUE, MAXIMUM_VALUE, INCREMENT, CYCLE_OPTION from ${I}SEQUENCES where SEQUENCE_SCHEMA = ${literal(schema)}${named('SEQUENCE_NAME', what)} order by SEQUENCE_NAME`)
      // An older version has no text of the type.
      .catch(() => rowsOf(query, `select SEQUENCE_NAME, DATA_TYPE, START_VALUE, MINIMUM_VALUE, MAXIMUM_VALUE, INCREMENT, CYCLE_OPTION from ${I}SEQUENCES where SEQUENCE_SCHEMA = ${literal(schema)}${named('SEQUENCE_NAME', what)} order by SEQUENCE_NAME`));
    const comments = rows.length ? await commentsOf(query, schema, 'SEQUENCE') : undefined;
    return rows.map(([name, type, start, min, max, step, cycled]) => ({ schema, name, type, start, min, max, step, cycled: cycled === 'YES', comment: comments.get(name) }));
  },
  async types(query, schema, what) {
    const domains = await rowsOf(query, `select DOMAIN_NAME, DTD_IDENTIFIER, DOMAIN_DEFAULT from ${I}DOMAINS where DOMAIN_SCHEMA = ${literal(schema)}${named('DOMAIN_NAME', what)} order by DOMAIN_NAME`);
    const checks = domains.length ? await rowsOf(query, `select c.DOMAIN_NAME, c.CONSTRAINT_NAME, k.CHECK_CLAUSE from ${I}DOMAIN_CONSTRAINTS c join ${I}CHECK_CONSTRAINTS k on k.CONSTRAINT_SCHEMA = c.CONSTRAINT_SCHEMA and k.CONSTRAINT_NAME = c.CONSTRAINT_NAME where c.DOMAIN_SCHEMA = ${literal(schema)}${named('c.DOMAIN_NAME', what)}`) : [];
    const types = await rowsOf(query, `select USER_DEFINED_TYPE_NAME, SOURCE_DTD_IDENTIFIER from ${I}USER_DEFINED_TYPES where USER_DEFINED_TYPE_SCHEMA = ${literal(schema)}${named('USER_DEFINED_TYPE_NAME', what)} order by USER_DEFINED_TYPE_NAME`);
    return [...domains.map(([name, type, initial]) => ({ schema, name, isDomain: true, type, initial, checks: checks.filter(([domain]) => domain === name).map(([, constraint, text]) => ({ name: isMade(constraint) ? undefined : constraint, text })) })),
      ...types.map(([name, type]) => ({ schema, name, type }))];
  },
  async routines(query, schema, what) {
    const specific = what?.specific ? ` and SPECIFIC_NAME = ${literal(what.specific)}` : '', own = literal(schema);
    const rows = await rowsOf(query, `select ROUTINE_NAME, SPECIFIC_NAME, ROUTINE_TYPE, ROUTINE_DEFINITION, (select count(*) from ${I}ROUTINES o where o.ROUTINE_SCHEMA = r.ROUTINE_SCHEMA and o.ROUTINE_NAME = r.ROUTINE_NAME) from ${I}ROUTINES r where ROUTINE_SCHEMA = ${own}${named('ROUTINE_NAME', what)}${specific} order by SPECIFIC_NAME`);
    const comments = rows.length ? await commentsOf(query, schema, 'ROUTINE') : undefined;
    return rows.map(([name, specificName, kind, text, count]) => ({ schema, name, specific: specificName, isProcedure: kind === 'PROCEDURE', text, isOneOfSeveral: Number(count) > 1, comment: comments.get(name), ...(!text && { untold: `HSQLDB does not show the definition of ${name} to this user.` }) }));
  },
  async synonyms(query, schema, what) {
    return (await rowsOf(query, `select SYNONYM_NAME, OBJECT_SCHEMA, OBJECT_NAME from ${I}SYSTEM_SYNONYMS where SYNONYM_SCHEMA = ${literal(schema)}${named('SYNONYM_NAME', what)} order by SYNONYM_NAME`)).map(([name, targetSchema, target]) => ({ schema, name, target: { schema: targetSchema, name: target } }));
  },
  /** HSQLDB takes a name for the old and the new table as well, but no statement can use it and the catalog tells another word: it is left out. */
  async triggers(query, schema, what) {
    const table = what?.table === undefined ? '' : ` and EVENT_OBJECT_TABLE = ${literal(what.table)}`;
    const rows = await rowsOf(query, `select TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_SCHEMA, EVENT_OBJECT_TABLE, ACTION_CONDITION, ACTION_STATEMENT, ACTION_ORIENTATION, ACTION_TIMING, ACTION_REFERENCE_OLD_ROW, ACTION_REFERENCE_NEW_ROW from ${I}TRIGGERS where TRIGGER_SCHEMA = ${literal(schema)}${named('TRIGGER_NAME', what)}${table} order by EVENT_OBJECT_TABLE, ACTION_ORDER, TRIGGER_NAME`);
    const columns = rows.some(([, event]) => event === 'UPDATE') ? await rowsOf(query, `select TRIGGER_NAME, EVENT_OBJECT_COLUMN from ${I}TRIGGERED_UPDATE_COLUMNS where TRIGGER_SCHEMA = ${literal(schema)}`) : [], comments = rows.length ? await commentsOf(query, schema, 'TRIGGER') : undefined;
    return rows.map(([name, event, tableSchema, owner, condition, statement, orientation, timing, old, now]) => ({ schema, name, table: owner, tableSchema, event: event.toLowerCase(), columns: columns.filter(([trigger]) => trigger === name).map(([, column]) => column), condition, statement, isEach: orientation === 'ROW',
      timing: timing.toLowerCase(), old, now, comment: comments.get(name), ...(!statement && { untold: `The trigger ${name} calls a Java class, and the catalog of HSQLDB does not tell which one.` }) }));
  }
};

const write = {
  sequences(item, names) {
    const [min, max] = limitsOf(item.type) ?? [], title = names.title(item);
    // Without a word a sequence starts with 0, unless its bounds leave that out.
    const start = whole(item.min) === min && whole(item.max) === max ? 0n : undefined;
    return [`create sequence ${title}${lines(sequenceLines(item, { type: 'INTEGER', min, max, start }))};`, ...commentOn('sequence', title, item.comment)];
  },
  types(item, names) {
    const title = names.title(item); if (!item.isDomain) return [`create type ${title} as ${item.type};`];
    return [`create domain ${title} as ${item.type}${lines([item.initial !== null && `default ${item.initial}`, ...item.checks.map(({ name, text }) => `${name === undefined ? '' : `constraint ${names.label(name)} `}check (${text})`)])};`];
  },
  // A specific name that the server made is left to the next server: it can only be there once.
  routines: (item, names) => [`${(/_\d{5,}$/u.test(item.specific) ? item.text.replace(` SPECIFIC ${item.specific} `, ' ') : item.text).trim().replace(/;$/u, '')};`, ...commentOn('routine', names.title(item), item.comment)],
  synonyms: (item, names) => [`create synonym ${names.title(item)} for ${names.other(item.schema, item.target.schema, item.target.name)};`],
  triggers(item, names) {
    const title = names.title(item), seen = [item.old && `old row as ${names.label(item.old)}`, item.now && `new row as ${names.label(item.now)}`].filter(Boolean).join(' ');
    return [`create trigger ${title}${lines([`${item.timing} ${item.event}${item.columns.length ? ` of ${item.columns.map(names.label).join(', ')}` : ''}`, `on ${names.other(item.schema, item.tableSchema, item.table)}`, seen && `referencing ${seen}`, `for each ${item.isEach ? 'row' : 'statement'}`, item.condition && `when (${item.condition})`])}\n${item.statement.trim().replace(/;$/u, '')};`,
      ...commentOn('trigger', title, item.comment)];
  }
};

const drop = {
  // Two routines can have one name; each has a specific one.
  routines: item => ({ word: `${item.isOneOfSeveral ? 'specific ' : ''}${item.isProcedure ? 'procedure' : 'function'}`, exists: true, cascade: 'cascade', ...(item.isOneOfSeveral && { name: item.specific }) }),
  sequences: () => ({ word: 'sequence', exists: true, cascade: 'cascade' }), types: item => ({ word: item.isDomain ? 'domain' : 'type', exists: true, cascade: 'cascade' }), synonyms: () => ({ word: 'synonym', exists: true }), triggers: () => ({ word: 'trigger', exists: true })
};
const renamed = (word, isPossible = () => true) => (item, names, to) => isPossible(item) ? [`alter ${word} ${names.title(item)} rename to ${names.label(to)};`] : undefined;
const rename = {
  sequences: renamed('sequence'), types: renamed('domain', item => item.isDomain), routines: renamed('routine', item => !item.isOneOfSeveral),
  synonyms: (item, names, to) => [`drop synonym ${names.title(item)};`, ...write.synonyms({ ...item, name: to }, names)]
};
/** The names and the queries of the views of a schema, for Find Usages. */
const views = (query, schema) => rowsOf(query, `select TABLE_NAME, VIEW_DEFINITION from ${I}VIEWS where TABLE_SCHEMA = ${literal(schema)} and VIEW_DEFINITION is not null order by TABLE_NAME`);

module.exports = { dialect: 'hsqldb', views, read, write, drop, rename,
  // A routine names the tables that it works on.
  script: { before: ['sequences', 'types'], among: ['routines'], after: ['triggers', 'synonyms'] }, isWritten: kind => kind === 'routines' };
