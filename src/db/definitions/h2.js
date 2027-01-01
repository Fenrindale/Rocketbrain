'use strict';

// Aliases, sequences, domains, constants, synonyms and triggers of H2. The layout is the one that was observed in DataGrip 2026.3; docs/desktop-05830-engine-definitions.md tells where the texts differ from it.

const { commentOn, dollars, inNeed, limitsOf, lines, literal, named, rowsOf, sequenceLines, whole } = require('./shared');

const I = 'INFORMATION_SCHEMA.';
/** H2 names a constraint without a name of its own like this. */
const isMade = name => /^CONSTRAINT_[0-9A-F]+(?:_\d+)?$/u.test(name);

async function assertVersion(query) {
  const [[version]] = await rowsOf(query, 'select H2VERSION()');
  if (!(Number(/^\d+/u.exec(version ?? '')?.[0]) >= 2)) throw Error('These definitions need H2 2.0 or later.');
}

// Types. A domain, the elements of an array and the fields of a row are told alike, each with an identifier under which its parts are found.

const TYPE = ['DATA_TYPE', 'CHARACTER_MAXIMUM_LENGTH', 'NUMERIC_PRECISION', 'NUMERIC_SCALE', 'DATETIME_PRECISION', 'INTERVAL_TYPE', 'INTERVAL_PRECISION', 'MAXIMUM_CARDINALITY', 'DTD_IDENTIFIER', 'DECLARED_DATA_TYPE',
  'DECLARED_NUMERIC_PRECISION', 'DECLARED_NUMERIC_SCALE', 'GEOMETRY_TYPE', 'GEOMETRY_SRID'].join(', ');
const typeRow = ([data, length, precision, scale, time, interval, lead, most, id, declared, declaredPrecision, declaredScale, shape, reference]) => ({ data, length, precision, scale, time, interval, lead, most, id, declared, declaredPrecision, declaredScale, shape, reference });
// A type without a length has this one, or a longer one where the version allows it.
const LONGEST = 1000000n, NO_LENGTH = new Set(['JSON', 'JAVA_OBJECT', 'UUID']);

/** The text of a type. `parts`: { elements, fields, labels } of its object, each by the identifier. */
function typeText(row, parts, names) {
  const { data } = row, own = whole(row.length);
  if (data === 'ENUM') return `ENUM (${(parts.labels.get(row.id) ?? []).map(literal).join(', ')})`;
  if (data === 'ARRAY') return `${typeText(parts.elements.get(row.id), parts, names)} ARRAY${row.most && row.most !== '65536' ? `[${row.most}]` : ''}`;
  if (data === 'ROW') return `ROW (${(parts.fields.get(row.id) ?? []).map(field => `${names.label(field.name)} ${typeText(field, parts, names)}`).join(', ')})`;
  if (data === 'GEOMETRY') return row.shape || row.reference ? `GEOMETRY (${[row.shape || 'GEOMETRY', row.reference].filter(Boolean).join(', ')})` : data;
  if (data === 'INTERVAL') {
    const [first, last] = row.interval.split(' TO '), lead = row.lead && row.lead !== '2' ? row.lead : '', fraction = /SECOND$/u.test(row.interval) && row.time !== '6' ? row.time : '';
    if (!last) return `INTERVAL ${first}${lead || fraction ? `(${[lead || '2', fraction].filter(Boolean).join(', ')})` : ''}`;
    return `INTERVAL ${first}${lead ? `(${lead})` : ''} TO ${last}${fraction ? `(${fraction})` : ''}`;
  }
  if (/^(?:TIME|TIMESTAMP)\b/u.test(data)) return row.time === null || row.time === (data.startsWith('TIMESTAMP') ? '6' : '0') ? data : data.replace(/^\w+/u, word => `${word}(${row.time})`);
  if (row.declared) return `${row.declared}${row.declaredPrecision ? `(${[row.declaredPrecision, row.declaredScale].filter(Boolean).join(', ')})` : ''}`;
  if (/^(?:NUMERIC|DECFLOAT)$/u.test(data) && whole(row.precision) < 100000n) return `${data}(${[row.precision, data === 'NUMERIC' && row.scale !== '0' && row.scale].filter(Boolean).join(', ')})`;
  return own !== undefined && own < LONGEST && !NO_LENGTH.has(data) ? `${data}(${own})` : data;
}

const read = {
  async sequences(query, schema, what) {
    await assertVersion(query);
    const rows = await rowsOf(query, `select SEQUENCE_NAME, DATA_TYPE, NUMERIC_PRECISION, START_VALUE, MINIMUM_VALUE, MAXIMUM_VALUE, INCREMENT, CYCLE_OPTION, CACHE, REMARKS from ${I}SEQUENCES where SEQUENCE_SCHEMA = ${literal(schema)}${named('SEQUENCE_NAME', what)} order by SEQUENCE_NAME`);
    return rows.map(([name, type, precision, start, min, max, step, cycled, cache, comment]) => ({ schema, name, type: type === 'NUMERIC' ? `NUMERIC(${precision})` : type, start, min, max, step, cycled: cycled === 'YES', cache, comment }));
  },
  async types(query, schema, what) {
    await assertVersion(query);
    const own = literal(schema), of = `OBJECT_SCHEMA = ${own} and OBJECT_TYPE = 'DOMAIN'${named('OBJECT_NAME', what)}`;
    const rows = await rowsOf(query, `select DOMAIN_NAME, DOMAIN_DEFAULT, DOMAIN_ON_UPDATE, PARENT_DOMAIN_SCHEMA, PARENT_DOMAIN_NAME, REMARKS, ${TYPE} from ${I}DOMAINS where DOMAIN_SCHEMA = ${own}${named('DOMAIN_NAME', what)} order by DOMAIN_NAME`);
    const checks = rows.length ? await rowsOf(query, `select c.DOMAIN_NAME, c.CONSTRAINT_NAME, k.CHECK_CLAUSE, c.REMARKS from ${I}DOMAIN_CONSTRAINTS c join ${I}CHECK_CONSTRAINTS k on k.CONSTRAINT_SCHEMA = c.CONSTRAINT_SCHEMA and k.CONSTRAINT_NAME = c.CONSTRAINT_NAME where c.DOMAIN_SCHEMA = ${own}${named('c.DOMAIN_NAME', what)} order by c.CONSTRAINT_NAME`) : [];
    // Only an array, a row and an enumeration have parts.
    const isMadeOfParts = rows.some(row => /^(?:ARRAY|ROW|ENUM)$/u.test(row[6]));
    const elements = isMadeOfParts ? await rowsOf(query, `select OBJECT_NAME, COLLECTION_TYPE_IDENTIFIER, ${TYPE} from ${I}ELEMENT_TYPES where ${of}`) : [];
    const fields = isMadeOfParts ? await rowsOf(query, `select OBJECT_NAME, ROW_IDENTIFIER, FIELD_NAME, ${TYPE} from ${I}FIELDS where ${of} order by OBJECT_NAME, ROW_IDENTIFIER, ORDINAL_POSITION`) : [];
    const labels = isMadeOfParts ? await rowsOf(query, `select OBJECT_NAME, ENUM_IDENTIFIER, VALUE_NAME from ${I}ENUM_VALUES where ${of} order by OBJECT_NAME, ENUM_IDENTIFIER, VALUE_ORDINAL`) : [];
    const listed = (list, name, value) => { const found = new Map(); for (const row of list) if (row[0] === name) { if (!found.has(row[1])) found.set(row[1], []); found.get(row[1]).push(value(row)); } return found; };
    return rows.map(([name, initial, changed, parentSchema, parent, comment, ...type]) => ({ schema, name, initial, changed, comment, parent: parent && { schema: parentSchema, name: parent }, type: typeRow(type),
      checks: checks.filter(([domain]) => domain === name).map(([, constraint, text, remark]) => ({ name: isMade(constraint) ? undefined : constraint, text, comment: remark })),
      parts: { elements: new Map(elements.filter(row => row[0] === name).map(([, id, ...element]) => [id, typeRow(element)])), fields: listed(fields, name, ([, , field, ...own]) => ({ name: field, ...typeRow(own) })), labels: listed(labels, name, ([, , label]) => label) } }));
  },
  async routines(query, schema, what) {
    await assertVersion(query);
    const rows = await rowsOf(query, `select distinct ROUTINE_NAME, ROUTINE_TYPE, ROUTINE_DEFINITION, EXTERNAL_NAME, IS_DETERMINISTIC, REMARKS from ${I}ROUTINES where ROUTINE_SCHEMA = ${literal(schema)}${named('ROUTINE_NAME', what)} order by ROUTINE_NAME`), seen = new Set();
    // An alias of a method that Java has several times has a row for each of them.
    return rows.map(([name, kind, source, method, fixed, comment]) => ({ schema, name, isAggregate: kind === 'AGGREGATE', source, method, isFixed: fixed === 'YES', comment,
      ...(source === null && method === null && { untold: 'H2 shows the source of this alias to an administrator only.' }) })).filter(({ name }) => !seen.has(name) && seen.add(name));
  },
  async constants(query, schema, what) {
    await assertVersion(query);
    return (await rowsOf(query, `select CONSTANT_NAME, VALUE_DEFINITION, REMARKS from ${I}CONSTANTS where CONSTANT_SCHEMA = ${literal(schema)}${named('CONSTANT_NAME', what)} order by CONSTANT_NAME`)).map(([name, value, comment]) => ({ schema, name, value, comment }));
  },
  async synonyms(query, schema, what) {
    await assertVersion(query);
    return (await rowsOf(query, `select SYNONYM_NAME, SYNONYM_FOR_SCHEMA, SYNONYM_FOR from ${I}SYNONYMS where SYNONYM_SCHEMA = ${literal(schema)}${named('SYNONYM_NAME', what)} order by SYNONYM_NAME`)).map(([name, targetSchema, target]) => ({ schema, name, target: { schema: targetSchema, name: target } }));
  },
  async triggers(query, schema, what) {
    await assertVersion(query);
    const table = what?.table === undefined ? '' : ` and EVENT_OBJECT_TABLE = ${literal(what.table)}`, found = new Map();
    // One with several events has a row for each of them, or all of them in one.
    for (const [name, event, owner, orientation, timing, isRollback, method, queue, noWait, comment] of await rowsOf(query, `select TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE, ACTION_ORIENTATION, ACTION_TIMING, IS_ROLLBACK, JAVA_CLASS, QUEUE_SIZE, NO_WAIT, REMARKS from ${I}TRIGGERS where TRIGGER_SCHEMA = ${literal(schema)}${named('TRIGGER_NAME', what)}${table} order by TRIGGER_NAME`)) {
      const events = event.toLowerCase().split(/\s*,\s*/u).concat(/^true$/iu.test(isRollback) ? ['rollback'] : []), known = found.get(name);
      if (known) known.events = [...new Set([...known.events, ...events])];
      else found.set(name, { schema, name, table: owner, events, timing: timing.toLowerCase(), isEach: orientation === 'ROW', method, queue, isQuick: /^true$/iu.test(noWait), comment });
    }
    const items = [...found.values()];
    // The catalog has the class of a trigger. All else, such as its source, is in the script that H2 writes.
    for (const own of new Set(items.map(item => item.table))) {
      const script = await rowsOf(query, `script nodata nopasswords nosettings table "${schema.replaceAll('"', '""')}"."${own.replaceAll('"', '""')}"`).catch(() => undefined);
      for (const item of items.filter(one => one.table === own)) {
        const text = script?.map(([line]) => String(line)).find(line => line.startsWith(`CREATE FORCE TRIGGER "${schema.replaceAll('"', '""')}"."${item.name.replaceAll('"', '""')}" `)), [, events, action, isCoded, source] = /^CREATE FORCE TRIGGER (?:"(?:[^"]|"")*"\.?)+ (?:BEFORE|AFTER|INSTEAD OF) ([A-Z, ]+?) ON [^]*? (AS|CALL) (U&)?'([^]*)';?$/u.exec(text ?? '') ?? [];
        if (events) item.events = events.toLowerCase().split(', ');
        if (action === 'AS') item.source = isCoded ? decoded(source) : source.replaceAll("''", "'");
        else if (action === 'CALL') item.method = isCoded ? decoded(source) : source.replaceAll("''", "'");
        if (!item.method && item.source === undefined) item.untold = `H2 shows the source of the trigger ${item.name} to an administrator only.`;
      }
    }
    return items;
  }
};
/** The text of a literal such as U&'\000a', where a backslash and four digits stand for a letter. */
const decoded = text => text.replaceAll("''", "'").replace(/\\(?:\\|\+([0-9a-f]{6})|([0-9a-f]{4}))/giu, (_all, long, short) => long || short ? String.fromCodePoint(parseInt(long ?? short, 16)) : '\\');

const write = {
  sequences(item, names) {
    const isDown = whole(item.step) < 0n, limits = limitsOf(item.type), min = isDown ? limits?.[0] : 1n, max = isDown ? -1n : limits?.[1], title = names.title(item), cache = whole(item.cache);
    const all = (whole(item.max) - whole(item.min)) / (isDown ? -whole(item.step) : whole(item.step)) + 1n, usual = all < 32n ? all : 32n;
    return [`create sequence ${title}${lines([...sequenceLines(item, { type: 'BIGINT', min, max, start: whole(isDown ? item.max : item.min) }), cache === undefined || cache < 0n || cache === usual ? undefined : cache <= 1n ? 'no cache' : `cache ${cache}`])};`, ...commentOn('sequence', title, item.comment)];
  },
  types(item, names) {
    const title = names.title(item), type = item.parent ? names.other(item.schema, item.parent.schema, item.parent.name) : typeText(item.type, item.parts, names);
    return [`create domain ${title} as ${type}${lines([item.initial !== null && `default ${item.initial}`, item.changed !== null && `on update ${item.changed}`, ...item.checks.map(({ name, text }) => `${name === undefined ? '' : `constraint ${names.label(name)} `}check (${text})`)])};`,
      ...commentOn('domain', title, item.comment), ...item.checks.flatMap(({ name, comment }) => name === undefined ? [] : commentOn('constraint', names.title({ schema: item.schema, name }), comment))];
  },
  routines(item, names) {
    const title = names.title(item); if (item.isAggregate) return [`create force aggregate ${title} for "${item.method.replaceAll('"', '""')}";`];
    return [`create force alias ${title}${item.isFixed ? ' deterministic' : ''} ${item.source === null ? `for "${item.method.replaceAll('"', '""')}"` : `as\n${dollars(item.source)}`};`, ...commentOn('alias', title, item.comment)];
  },
  constants: (item, names) => [`create constant ${names.title(item)} value ${item.value};`, ...commentOn('constant', names.title(item), item.comment)],
  synonyms: (item, names) => [`create synonym ${names.title(item)} for ${names.other(item.schema, item.target.schema, item.target.name)};`],
  triggers(item, names) {
    const title = names.title(item), more = [item.queue && item.queue !== '1024' && `queue ${item.queue}`, item.isQuick && 'nowait'].filter(Boolean).join(' ');
    return [`create force trigger ${title}${lines([`${item.timing} ${item.events.join(', ')}`, `on ${names.other(item.schema, item.schema, item.table)}`, item.isEach && 'for each row', more])}${lines([item.source === undefined ? `call "${item.method.replaceAll('"', '""')}"` : `as ${dollars(item.source)}`])};`, ...commentOn('trigger', title, item.comment)];
  }
};

const drop = {
  routines: item => ({ word: item.isAggregate ? 'aggregate' : 'alias', exists: true }), sequences: () => ({ word: 'sequence', exists: true }), types: () => ({ word: 'domain', exists: true, cascade: 'cascade' }),
  constants: () => ({ word: 'constant', exists: true }), synonyms: () => ({ word: 'synonym', exists: true }), triggers: () => ({ word: 'trigger', exists: true })
};
/** H2 has no word for these. DataGrip makes them again as well. */
const again = (kind, word) => (item, names, to) => [`drop ${word(item)} ${names.title(item)};`, ...write[kind]({ ...item, name: to }, names)];
const rename = {
  types: (item, names, to) => [`alter domain ${names.title(item)} rename to ${names.title({ ...item, name: to })};`],
  routines: again('routines', item => item.isAggregate ? 'aggregate' : 'alias'), synonyms: again('synonyms', () => 'synonym')
};

/** The names and the queries of the views of a schema, for Find Usages. */
const views = (query, schema) => rowsOf(query, `select TABLE_NAME, VIEW_DEFINITION from ${I}VIEWS where TABLE_SCHEMA = ${literal(schema)} and VIEW_DEFINITION is not null order by TABLE_NAME`);

module.exports = { dialect: 'h2', views, read, write, drop, rename, script: { before: ['constants', 'sequences', 'types', 'routines'], after: ['triggers', 'synonyms'] },
  /** A domain stands behind the one it is made of. */
  inOrder: (kind, items) => kind === 'types' ? inNeed(items, item => item.parent && item.parent.schema === item.schema ? [item.parent.name] : []) : items,
  /** Whether the server has the text itself: its text gets no heading, as in the original. */
  isWritten: (kind, item) => kind === 'routines' && item.source !== null || kind === 'triggers' && item.source !== undefined };
