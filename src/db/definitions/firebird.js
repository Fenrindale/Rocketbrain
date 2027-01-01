'use strict';

// Routines, sequences, domains, packages and triggers of Firebird, and the exceptions that its routines raise. The system tables have the body of a routine and the parts of its head.
// The database is one place without schemas. Not observed in the original.

const { commentOn, lines, literal, named, rowsOf } = require('./shared');

const trimmed = column => `trim(trailing from ${column})`, OWN = 'coalesce(RDB$SYSTEM_FLAG, 0) = 0';
const INTEGERS = { 7: ['smallint', 4], 8: ['integer', 9], 16: ['bigint', 18], 26: ['int128', 38] };
const SIMPLE = { 10: 'float', 11: 'double precision', 12: 'date', 13: 'time', 23: 'boolean', 24: 'decfloat(16)', 25: 'decfloat(34)', 27: 'double precision', 28: 'time with time zone', 29: 'timestamp with time zone', 35: 'timestamp' };

const FIELD = `${trimmed('f.RDB$FIELD_NAME')}, f.RDB$FIELD_TYPE, f.RDB$FIELD_SUB_TYPE, f.RDB$FIELD_LENGTH, f.RDB$FIELD_PRECISION, f.RDB$FIELD_SCALE, f.RDB$CHARACTER_LENGTH, ${trimmed('c.RDB$CHARACTER_SET_NAME')}, ${trimmed('l.RDB$COLLATION_NAME')}, ${trimmed('c.RDB$DEFAULT_COLLATE_NAME')},
  f.RDB$NULL_FLAG, f.RDB$DEFAULT_SOURCE, f.RDB$VALIDATION_SOURCE, f.RDB$DIMENSIONS, f.RDB$SEGMENT_LENGTH, f.RDB$DESCRIPTION`;
const FIELDS = 'RDB$FIELDS f left join RDB$CHARACTER_SETS c on c.RDB$CHARACTER_SET_ID = f.RDB$CHARACTER_SET_ID left join RDB$COLLATIONS l on l.RDB$CHARACTER_SET_ID = f.RDB$CHARACTER_SET_ID and l.RDB$COLLATION_ID = f.RDB$COLLATION_ID';
const fieldRow = ([name, type, kind, length, precision, scale, letters, charset, collation, usual, required, initial, check, dimensions, segment, comment]) =>
  ({ name, type: Number(type), kind: Number(kind ?? 0), length, precision: Number(precision ?? 0), scale: Number(scale ?? 0), letters, charset, collation: collation && collation !== usual ? collation : undefined, required: required === '1', initial, check, dimensions: Number(dimensions ?? 0), segment, comment });

/** What every read here needs: the character set that a text has without a word about it, and the fields that `where` chooses, by their names. */
async function fieldsOf(query, where) {
  const [[charset] = []] = await rowsOf(query, `select ${trimmed('RDB$CHARACTER_SET_NAME')} from RDB$DATABASE`), found = new Map();
  for (const row of await rowsOf(query, `select ${FIELD} from ${FIELDS} where ${where} order by f.RDB$FIELD_NAME`)) { const field = fieldRow(row); found.set(field.name, { ...field, charset: field.charset && field.charset !== (charset ?? 'NONE') ? field.charset : undefined, bounds: [] }); }
  if ([...found.values()].some(field => field.dimensions)) for (const [name, low, high] of await rowsOf(query, `select ${trimmed('RDB$FIELD_NAME')}, RDB$LOWER_BOUND, RDB$UPPER_BOUND from RDB$FIELD_DIMENSIONS order by RDB$FIELD_NAME, RDB$DIMENSION`)) found.get(name)?.bounds.push(low === '1' ? high : `${low}:${high}`);
  return found;
}
/** The data type of a field, with its character set. */
function typeText(field) {
  const { type, kind, precision, scale } = field, own = INTEGERS[type], more = `${field.bounds?.length ? ` [${field.bounds.join(', ')}]` : ''}${field.charset && field.charset !== 'OCTETS' || field.charset === 'OCTETS' && kind !== 1 ? ` character set ${field.charset}` : ''}`;
  if (own) return (kind || scale ? `${kind === 2 ? 'decimal' : 'numeric'}(${precision || own[1]}, ${-scale})` : own[0]) + more;
  if (type === 14 || type === 37) return `${kind === 1 && field.charset === 'OCTETS' ? type === 14 ? 'binary' : 'varbinary' : type === 14 ? 'char' : 'varchar'}(${field.letters ?? field.length})${more}`;
  if (type === 261) return `blob sub_type ${{ 0: 'binary', 1: 'text' }[kind] ?? kind}${field.segment && field.segment !== '80' ? ` segment size ${field.segment}` : ''}${kind === 1 ? more : ''}`;
  if (SIMPLE[type]) return SIMPLE[type] + more;
  throw Error(`Rocketbrain does not know the Firebird type ${type} of ${field.name}.`);
}

/** The parameters of routines, by the name of the routine. `args`: rows of [routine, name, source, initial, collation, required, mechanism, column, table, comment, isResult]. */
function parameters(args, fields) {
  const found = new Map();
  for (const [routine, name, source, initial, collation, required, mechanism, column, table, comment, result] of args) {
    if (!found.has(routine)) found.set(routine, { given: [], returned: [] });
    found.get(routine)[result === '1' ? 'returned' : 'given'].push({ name, field: fields.get(source), source, isMade: /^RDB\$\d+$/u.test(source), initial, collation, required: required === '1', isTypeOf: mechanism === '1', column, table, comment });
  }
  return found;
}
function parameterText(item, names) {
  const type = item.column && item.table ? `type of column ${names.label(item.table)}.${names.label(item.column)}` : !item.isMade ? `${item.isTypeOf ? 'type of ' : ''}${names.label(item.source)}` : typeText(item.field);
  const collation = item.collation ?? (item.isMade ? item.field.collation : undefined), initial = item.initial?.trim().replace(/^(?:=|default\b)\s*/iu, '');
  return `${item.name ? `${names.label(item.name)} ` : ''}${type}${item.required ? ' not null' : ''}${collation ? ` collate ${collation}` : ''}${initial === undefined ? '' : ` = ${initial}`}`;
}
/** A collation of a parameter by its number, which says something only beside its character set. */
const COLLATION = `(select ${trimmed('l.RDB$COLLATION_NAME')} from RDB$COLLATIONS l join RDB$FIELDS f on f.RDB$CHARACTER_SET_ID = l.RDB$CHARACTER_SET_ID where f.RDB$FIELD_NAME = a.RDB$FIELD_SOURCE and l.RDB$COLLATION_ID = a.RDB$COLLATION_ID)`;

const TABLE_EVENTS = ['', 'insert', 'update', 'delete'], DATABASE_EVENTS = ['on connect', 'on disconnect', 'on transaction start', 'on transaction commit', 'on transaction rollback'];
// The number of a bit in the type of a trigger, and the statement that it stands for. Three words count up where none is written.
const DDL_EVENTS = Object.fromEntries([[1, 'table'], [4, 'procedure'], [7, 'function'], [10, 'trigger'], [16, 'exception'], [19, 'view'], [22, 'domain'], [25, 'role'], [28, 'index'], [31, 'sequence'], [34, 'user'], [40, 'package'], [45, 'mapping']]
  .flatMap(([from, word]) => ['create', 'alter', 'drop'].map((change, at) => [from + at, `${change} ${word}`])).concat([[37, 'create collation'], [38, 'drop collation'], [39, 'alter character set'], [43, 'create package body'], [44, 'drop package body']]));
/** When a trigger runs: { isBefore, events } out of its number, or undefined for one that is not known here. */
function timesOf(number, isOfTable) {
  const type = BigInt(number);
  if (isOfTable) { const events = []; for (let slots = Number(type + 1n) >> 1; slots > 0; slots >>= 2) if (slots & 3) events.push(TABLE_EVENTS[slots & 3]); return { when: `${type & 1n ? 'before' : 'after'} ${events.join(' or ')}` }; }
  if (type >= 8192n && type <= 8196n) return { when: DATABASE_EVENTS[Number(type - 8192n)] };
  if (!(type & 16384n)) return undefined;
  const all = Object.entries(DDL_EVENTS), chosen = all.filter(([bit]) => type >> BigInt(bit) & 1n), time = type & 1n ? 'after' : 'before';
  return chosen.length ? { when: `${time} ${chosen.length === all.length ? 'any ddl statement' : chosen.map(([, word]) => word).join(' or ')}` } : undefined;
}

const read = {
  async sequences(query, _schema, what) {
    return (await rowsOf(query, `select ${trimmed('RDB$GENERATOR_NAME')}, RDB$INITIAL_VALUE, RDB$GENERATOR_INCREMENT, RDB$DESCRIPTION from RDB$GENERATORS where ${OWN}${named('RDB$GENERATOR_NAME', what)} order by RDB$GENERATOR_NAME`)).map(([name, start, step, comment]) => ({ name, start, step, comment }));
  },
  async types(query, _schema, what) {
    return [...(await fieldsOf(query, `coalesce(f.RDB$SYSTEM_FLAG, 0) = 0 and f.RDB$FIELD_NAME not starting with 'RDB$'${named('f.RDB$FIELD_NAME', what)}`)).values()];
  },
  async exceptions(query) { return (await rowsOf(query, `select ${trimmed('RDB$EXCEPTION_NAME')}, RDB$MESSAGE, RDB$DESCRIPTION from RDB$EXCEPTIONS where ${OWN} order by RDB$EXCEPTION_NAME`)).map(([name, message, comment]) => ({ name, message, comment })); },
  async routines(query, _schema, what) {
    const isOne = (column, alias = '') => `${alias}RDB$PACKAGE_NAME is null and coalesce(${alias}RDB$SYSTEM_FLAG, 0) = 0${named(alias + column, what)}`;
    const functions = await rowsOf(query, `select ${trimmed('RDB$FUNCTION_NAME')}, RDB$FUNCTION_SOURCE, ${trimmed('RDB$ENGINE_NAME')}, ${trimmed('RDB$ENTRYPOINT')}, RDB$SQL_SECURITY, RDB$DESCRIPTION, RDB$FUNCTION_ID, RDB$DETERMINISTIC_FLAG, RDB$LEGACY_FLAG from RDB$FUNCTIONS where ${isOne('RDB$FUNCTION_NAME')} order by RDB$FUNCTION_ID`);
    const procedures = await rowsOf(query, `select ${trimmed('RDB$PROCEDURE_NAME')}, RDB$PROCEDURE_SOURCE, ${trimmed('RDB$ENGINE_NAME')}, ${trimmed('RDB$ENTRYPOINT')}, RDB$SQL_SECURITY, RDB$DESCRIPTION, RDB$PROCEDURE_ID, null, null from RDB$PROCEDURES where ${isOne('RDB$PROCEDURE_NAME')} order by RDB$PROCEDURE_ID`);
    const ask = (table, routine, prefix, result, order) => rowsOf(query, `select ${trimmed(`a.${routine}`)}, ${trimmed(`a.${prefix}_NAME`)}, ${trimmed('a.RDB$FIELD_SOURCE')}, a.RDB$DEFAULT_SOURCE, ${COLLATION}, a.RDB$NULL_FLAG, a.${prefix}_MECHANISM, ${trimmed('a.RDB$FIELD_NAME')}, ${trimmed('a.RDB$RELATION_NAME')}, a.RDB$DESCRIPTION, ${result} from ${table} a where ${isOne(routine, 'a.')} order by ${order}`);
    const given = functions.length ? await ask('RDB$FUNCTION_ARGUMENTS', 'RDB$FUNCTION_NAME', 'RDB$ARGUMENT', 'case when a.RDB$ARGUMENT_POSITION = (select o.RDB$RETURN_ARGUMENT from RDB$FUNCTIONS o where o.RDB$FUNCTION_NAME = a.RDB$FUNCTION_NAME and o.RDB$PACKAGE_NAME is null) then 1 else 0 end', 'a.RDB$FUNCTION_NAME, a.RDB$ARGUMENT_POSITION') : [];
    const taken = procedures.length ? await ask('RDB$PROCEDURE_PARAMETERS', 'RDB$PROCEDURE_NAME', 'RDB$PARAMETER', 'a.RDB$PARAMETER_TYPE', 'a.RDB$PROCEDURE_NAME, a.RDB$PARAMETER_TYPE, a.RDB$PARAMETER_NUMBER') : [];
    const fields = given.length || taken.length ? await fieldsOf(query, `f.RDB$FIELD_NAME starting with 'RDB$' and coalesce(f.RDB$SYSTEM_FLAG, 0) = 0`) : new Map(), ofFunctions = parameters(given, fields), ofProcedures = parameters(taken, fields);
    // A function and a procedure can have one name.
    const made = (rows, own, isProcedure) => rows.map(([name, source, engine, entry, security, comment, , fixed, legacy]) => ({ name, isProcedure, source, engine, entry, security: security === null ? undefined : /^(?:true|1)$/iu.test(security), comment, isFixed: fixed === '1', ...(own.get(name) ?? { given: [], returned: [] }),
      ...(legacy === '1' ? { untold: `${name} is a function of a library that was declared for an older Firebird, which Rocketbrain does not write.` } : source === null && !engine && { untold: `The source of ${name} was taken out of the database.` }) }));
    return [...made(functions, ofFunctions, false), ...made(procedures, ofProcedures, true)].filter(item => !/^(?:function|procedure)$/iu.test(what?.type ?? '') || item.isProcedure === /^procedure$/iu.test(what.type));
  },
  async packages(query, _schema, what) {
    return (await rowsOf(query, `select ${trimmed('RDB$PACKAGE_NAME')}, RDB$PACKAGE_HEADER_SOURCE, RDB$PACKAGE_BODY_SOURCE, RDB$SQL_SECURITY, RDB$DESCRIPTION from RDB$PACKAGES where ${OWN}${named('RDB$PACKAGE_NAME', what)} order by RDB$PACKAGE_NAME`))
      .map(([name, source, body, security, comment]) => ({ name, source, body, security: security === null ? undefined : /^(?:true|1)$/iu.test(security), comment, ...(source === null && { untold: `The source of ${name} was taken out of the database.` }) }));
  },
  async triggers(query, _schema, what) {
    const table = what?.table === undefined ? '' : ` and RDB$RELATION_NAME = ${literal(what.table)}`;
    return (await rowsOf(query, `select ${trimmed('RDB$TRIGGER_NAME')}, ${trimmed('RDB$RELATION_NAME')}, RDB$TRIGGER_SEQUENCE, RDB$TRIGGER_TYPE, RDB$TRIGGER_INACTIVE, RDB$TRIGGER_SOURCE, ${trimmed('RDB$ENGINE_NAME')}, ${trimmed('RDB$ENTRYPOINT')}, RDB$SQL_SECURITY, RDB$DESCRIPTION from RDB$TRIGGERS where ${OWN}${named('RDB$TRIGGER_NAME', what)}${table} order by RDB$RELATION_NAME, RDB$TRIGGER_SEQUENCE, RDB$TRIGGER_NAME`))
      .map(([name, owner, place, type, isOff, source, engine, entry, security, comment]) => { const times = timesOf(type, owner !== null); return { name, table: owner ?? undefined, place, when: times?.when, isOff: isOff === '1', source, engine, entry, security: security === null ? undefined : /^(?:true|1)$/iu.test(security), comment,
        ...(!times ? { untold: `Rocketbrain does not know when the trigger ${name} runs.` } : source === null && !engine && { untold: `The source of ${name} was taken out of the database.` }) }; });
  }
};

const rights = item => item.security === undefined ? undefined : `sql security ${item.security ? 'definer' : 'invoker'}`;
/** The body behind the head, or what a routine outside of the database is called by. */
const bodyOf = item => item.engine ? `\nexternal name ${literal(item.entry ?? '')} engine ${item.engine}${item.source ? `\nas ${literal(item.source)}` : ''};` : `\nas\n${item.source.trim().replace(/^as\b\s*/iu, '').replace(/;$/u, '')};`;
const write = {
  sequences: (item, names) => [`create sequence ${names.title(item)}${lines([item.start !== '1' && item.start !== null && `start with ${item.start}`, item.step !== '1' && item.step !== null && `increment by ${item.step}`])};`, ...commentOn('sequence', names.title(item), item.comment)],
  types: (item, names) => [`create domain ${names.title(item)} as ${typeText(item)}${lines([item.initial?.trim(), item.required && 'not null', item.check?.trim(), item.collation && `collate ${item.collation}`])};`, ...commentOn('domain', names.title(item), item.comment)],
  exceptions: (item, names) => [`create exception ${names.title(item)} ${literal(item.message ?? '')};`, ...commentOn('exception', names.title(item), item.comment)],
  routines(item, names) {
    const title = names.title(item), word = item.isProcedure ? 'procedure' : 'function', listed = list => list.map(one => parameterText(one, names)).join(', '), returned = item.isProcedure ? item.returned.length ? `\nreturns (${listed(item.returned)})` : '' : ` returns ${listed(item.returned)}`;
    const more = [item.isFixed && 'deterministic', rights(item)].filter(Boolean).map(line => `\n${line}`).join('');
    return [`create ${word} ${title}${item.given.length || !item.isProcedure ? ` (${listed(item.given)})` : ''}${returned}${more}${bodyOf(item)}`, ...commentOn(word, title, item.comment),
      ...[...item.given, ...item.returned].filter(({ name }) => name).flatMap(one => commentOn(`${word} parameter`, `${title}.${names.label(one.name)}`, one.comment))];
  },
  packages(item, names, { part } = {}) {
    const title = names.title(item), head = [`create package ${title}${rights(item) ? `\n${rights(item)}` : ''}\nas\n${item.source.trim().replace(/;$/u, '')};`], body = item.body ? [`create package body ${title}\nas\n${item.body.trim().replace(/;$/u, '')};`] : [], comment = commentOn('package', title, item.comment);
    return part === 'head' ? [...head, ...comment] : part === 'body' ? body : [...head, ...body, ...comment];
  },
  triggers(item, names) {
    const title = names.title(item);
    // The table stands behind ON as in the standard, not behind FOR in front of it, so Find Usages sees it as in the triggers of the other engines.
    return [`create trigger ${title}${lines([`${item.isOff ? 'inactive' : 'active'} ${item.when}`, item.place !== '0' && item.place !== null && `position ${item.place}`, item.table !== undefined && `on ${names.label(item.table)}`, rights(item)])}${bodyOf(item)}`, ...commentOn('trigger', title, item.comment)];
  }
};

// Firebird 5 has no IF EXISTS here.
const drop = { routines: item => ({ word: item.isProcedure ? 'procedure' : 'function' }), sequences: () => ({ word: 'sequence' }), types: () => ({ word: 'domain' }), packages: () => ({ word: 'package' }), triggers: () => ({ word: 'trigger' }) };
const rename = { types: (item, names, to) => [`alter domain ${names.title(item)} to ${names.label(to)};`] };

/** The names and the queries of the views, for Find Usages. */
const views = query => rowsOf(query, `select ${trimmed('RDB$RELATION_NAME')}, RDB$VIEW_SOURCE from RDB$RELATIONS where ${OWN} and RDB$VIEW_SOURCE is not null order by RDB$RELATION_NAME`);

module.exports = { dialect: 'firebird', views, read, write, drop, rename,
  // A routine may call what only the head of a package tells, and the body of a package may call any routine.
  script: { before: ['sequences', 'types', 'exceptions'], among: [['packages', { part: 'head' }], 'routines'], after: [['packages', { part: 'body' }], 'triggers'] }, isWritten: () => false, timesOf, typeText };
