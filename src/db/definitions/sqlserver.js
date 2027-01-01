'use strict';

// Routines, sequences, types, synonyms and triggers of SQL Server, out of the sys views. sys.sql_modules keeps the whole statement of a routine and of a trigger.
// No SQL Server was here: the queries are from its documentation, and the tests give them the rows that such a server tells.

const { limitsOf, lines, literal, named, namesIn, rowsOf, sequenceLines, whole } = require('./shared');

const national = value => `N${literal(value)}`;
const ROUTINES = { P: 'procedure', PC: 'procedure', FN: 'function', FS: 'function', IF: 'function', TF: 'function', FT: 'function' };
const described = (id, minor = '0', of = 1) => `(select cast(e.value as nvarchar(4000)) from sys.extended_properties e where e.class = ${of} and e.major_id = ${id} and e.minor_id = ${minor} and e.name = 'MS_Description')`;
const SCHEMA = (alias, schema) => ` join sys.schemas s on s.schema_id = ${alias}.schema_id where s.name = ${national(schema)}`;
const wanted = (column, what) => named(column, what).replace(/ = '/u, " = N'");

/** A type with its length, as sys.columns and sys.types tell them. The length counts bytes. */
function typeText(name, length, precision, scale) {
  if (/^n(?:var)?char$/u.test(name)) return `${name}(${length === '-1' ? 'max' : Number(length) / 2})`;
  if (/^(?:var)?(?:char|binary)$/u.test(name)) return `${name}(${length === '-1' ? 'max' : length})`;
  if (/^(?:decimal|numeric)$/u.test(name)) return `${name}(${precision}, ${scale})`;
  if (/^(?:datetime2|datetimeoffset|time)$/u.test(name)) return scale === '7' ? name : `${name}(${scale})`;
  return name === 'float' && precision !== '53' ? `float(${precision})` : name;
}

const read = {
  async routines(query, schema, what) {
    return (await rowsOf(query, `select o.name, rtrim(o.type), m.definition, ${described('o.object_id')} from sys.objects o left join sys.sql_modules m on m.object_id = o.object_id${SCHEMA('o', schema)} and o.type in (${Object.keys(ROUTINES).map(literal).join(', ')}) and o.is_ms_shipped = 0${wanted('o.name', what)} order by o.object_id`))
      .map(([name, type, source, comment]) => ({ schema, name, kind: ROUTINES[type], source, comment, ...(!source && { untold: `The source of ${name} is encrypted, stands in an assembly, or is not shown to this user.` }) }));
  },
  async triggers(query, schema, what) {
    const table = what?.table === undefined ? '' : ` and p.name = ${national(what.table)}`;
    return (await rowsOf(query, `select t.name, p.name, m.definition, cast(t.is_disabled as int), ${described('t.object_id')} from sys.triggers t join sys.objects p on p.object_id = t.parent_id left join sys.sql_modules m on m.object_id = t.object_id${SCHEMA('p', schema)}${wanted('t.name', what)}${table} order by p.name, t.name`))
      .map(([name, owner, source, isOff, comment]) => ({ schema, name, table: owner, source, isOff: isOff === '1', comment, ...(!source && { untold: `The source of ${name} is encrypted, stands in an assembly, or is not shown to this user.` }) }));
  },
  async sequences(query, schema, what) {
    return (await rowsOf(query, `select q.name, type_name(q.user_type_id), q.precision, cast(q.start_value as varchar(40)), cast(q.minimum_value as varchar(40)), cast(q.maximum_value as varchar(40)), cast(q.increment as varchar(40)), cast(q.is_cycling as int), cast(q.is_cached as int), q.cache_size, ${described('q.object_id')} from sys.sequences q${SCHEMA('q', schema)}${wanted('q.name', what)} order by q.name`))
      .map(([name, type, precision, start, min, max, step, cycled, isCached, cache, comment]) => ({ schema, name, type: /^(?:decimal|numeric)$/u.test(type) ? `${type}(${precision})` : type, start, min, max, step, cycled: cycled === '1', cache: isCached === '1' ? cache ?? undefined : '0', comment }));
  },
  async types(query, schema, what) {
    const rows = await rowsOf(query, `select t.name, b.name, t.max_length, t.precision, t.scale, cast(t.is_nullable as int), cast(t.is_table_type as int), cast(t.is_assembly_type as int), t.user_type_id, ${described('t.user_type_id', '0', 6)} from sys.types t left join sys.types b on b.user_type_id = t.system_type_id${SCHEMA('t', schema)} and t.is_user_defined = 1${wanted('t.name', what)} order by t.user_type_id`);
    const tables = rows.some(row => row[6] === '1') ? await rowsOf(query, `select t.user_type_id, c.name, type_name(c.user_type_id), c.max_length, c.precision, c.scale, cast(c.is_nullable as int), cast(c.is_identity as int), d.definition, k.definition, ty.is_user_defined, ts.name from sys.table_types t join sys.columns c on c.object_id = t.type_table_object_id join sys.types ty on ty.user_type_id = c.user_type_id join sys.schemas ts on ts.schema_id = ty.schema_id left join sys.default_constraints d on d.object_id = c.default_object_id left join sys.computed_columns k on k.object_id = c.object_id and k.column_id = c.column_id order by t.user_type_id, c.column_id`) : [];
    const keys = tables.length ? await rowsOf(query, `select t.user_type_id, i.index_id, cast(i.is_primary_key as int), i.type_desc, c.name, cast(x.is_descending_key as int) from sys.table_types t join sys.indexes i on i.object_id = t.type_table_object_id and (i.is_primary_key = 1 or i.is_unique_constraint = 1) join sys.index_columns x on x.object_id = i.object_id and x.index_id = i.index_id join sys.columns c on c.object_id = x.object_id and c.column_id = x.column_id order by t.user_type_id, i.index_id, x.key_ordinal`) : [];
    return rows.map(([name, base, length, precision, scale, isNullable, isTable, isAssembly, id, comment]) => ({ schema, name, comment, isNullable: isNullable === '1', type: base && typeText(base, length, precision, scale),
      ...(isTable === '1' && { columns: tables.filter(row => row[0] === id).map(([, column, type, own, digits, after, allows, isIdentity, initial, computed, isOwn, typeSchema]) => ({ name: column, type: /^(?:true|1)$/iu.test(isOwn) ? { schema: typeSchema, name: type } : typeText(type, own, digits, after), isNullable: allows === '1', isIdentity: isIdentity === '1', initial, computed })),
        keys: [...Map.groupBy(keys.filter(row => row[0] === id), row => row[1]).values()].map(parts => ({ isPrimary: parts[0][2] === '1', isClustered: parts[0][3] === 'CLUSTERED', columns: parts.map(([, , , , column, isDown]) => ({ name: column, isDown: isDown === '1' })) })) }),
      ...(isAssembly === '1' && { untold: `The type ${name} stands in an assembly.` }) }));
  },
  async synonyms(query, schema, what) {
    return (await rowsOf(query, `select y.name, y.base_object_name, ${described('y.object_id')} from sys.synonyms y${SCHEMA('y', schema)}${wanted('y.name', what)} order by y.name`)).map(([name, target, comment]) => ({ schema, name, target: namesIn(target), comment }));
  }
};

/** A comment is a property that a procedure of the server adds. `owner`: the table of a trigger. */
const commentOf = (item, word, owner) => item.comment ? [`exec sp_addextendedproperty 'MS_Description', ${national(item.comment)}, 'SCHEMA', ${national(item.schema)}, ${owner ? `'TABLE', ${national(owner)}, ` : ''}'${word}', ${national(item.name)};\ngo`] : [];
// Each statement is a batch of its own: that of a routine has to be, as it goes on to the end of its batch.
const batch = text => `${text.trim()}\ngo`;
const columnText = (column, names, widest) => `    ${names.label(column.name).padEnd(widest)} ${column.computed ? `as ${column.computed}` : `${typeof column.type === 'string' ? column.type : `${names.label(column.type.schema)}.${names.label(column.type.name)}`}${column.isIdentity ? ' identity' : ''}${column.initial ? ` default ${column.initial}` : ''}${column.isNullable ? '' : ' not null'}`}`;
const write = {
  routines: item => [batch(item.source), ...commentOf(item, item.kind.toUpperCase())],
  triggers: (item, names) => [batch(item.source), ...(item.isOff ? [batch(`disable trigger ${names.title(item)} on ${names.other(item.schema, item.schema, item.table)};`)] : []), ...commentOf(item, 'TRIGGER', item.table)],
  sequences(item, names) {
    const [min, max] = limitsOf(item.type) ?? (item.type === 'tinyint' ? [0n, 255n] : []), start = whole(whole(item.step) < 0n ? item.max : item.min);
    const own = item.type === 'tinyint' ? { min: 0n, max: 255n } : { min, max };
    return [batch(`create sequence ${names.title(item)}${lines([...sequenceLines(item, { type: 'bigint', ...own, start }), item.cache === undefined ? undefined : item.cache === '0' ? 'no cache' : `cache ${item.cache}`])};`), ...commentOf(item, 'SEQUENCE')];
  },
  types(item, names) {
    const title = names.title(item); if (!item.columns) return [batch(`create type ${title} from ${item.type}${item.isNullable ? '' : ' not null'};`), ...commentOf(item, 'TYPE')];
    const widest = Math.max(...item.columns.map(column => names.label(column.name).length)), keys = item.keys.map(key => `    ${key.isPrimary ? 'primary key' : 'unique'} ${key.isClustered ? 'clustered' : 'nonclustered'} (${key.columns.map(column => names.label(column.name) + (column.isDown ? ' desc' : '')).join(', ')})`);
    return [batch(`create type ${title} as table\n(\n${[...item.columns.map(column => columnText(column, names, widest)), ...keys].join(',\n')}\n);`), ...commentOf(item, 'TYPE')];
  },
  synonyms: (item, names) => [batch(`create synonym ${names.title(item)} for ${item.target.map(names.label).join('.')};`), ...commentOf(item, 'SYNONYM')]
};

const drop = { routines: item => ({ word: item.kind, exists: true }), triggers: () => ({ word: 'trigger', exists: true }), sequences: () => ({ word: 'sequence', exists: true }), types: () => ({ word: 'type', exists: true }), synonyms: () => ({ word: 'synonym', exists: true }) };
/** The text of a routine keeps its old name after sp_rename, so routines are left out. */
const renamed = kind => (item, names, to) => [`exec sp_rename ${literal(names.title(item))}, ${literal(to)}${kind ? `, '${kind}'` : ''};`];
const rename = { sequences: renamed(), synonyms: renamed(), types: renamed('USERDATATYPE') };

/** The names and the queries of the views of a schema, for Find Usages. */
const views = (query, schema) => rowsOf(query, `select v.name, m.definition from sys.views v join sys.sql_modules m on m.object_id = v.object_id${SCHEMA('v', schema)} and v.is_ms_shipped = 0 and m.definition is not null order by v.name`);

module.exports = { dialect: 'sqlserver', views, read, write, drop, rename, script: { before: ['sequences', 'types'], among: ['synonyms', 'routines'], after: ['triggers'] }, isWritten: kind => kind === 'routines' || kind === 'triggers' };
