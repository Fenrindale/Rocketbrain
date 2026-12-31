'use strict';

// What the Create and Modify window of a PostgreSQL table works on, and the statements that lead from one state of it to another.
// Every part has an id, and a key, an index or a foreign key names its columns by id, as in mysql-table-model.js. The fields, the statements
// and their order were observed in DataGrip 2026.3 on 2026-12-31; docs/desktop-05680-postgresql-tables.md tells what is Rocketbrain's own.

const { constraint, addColumn, addConstraint, createTable, brackets } = require('./table-ddl');
const { quoteName } = require('./grid-statements');
const { quoteText } = require('./engine-values');

const literal = value => quoteText(value, 'postgresql');
const text = value => String(value ?? '').trim(), same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
const KINDS = ['columns', 'keys', 'foreignKeys', 'indexes', 'checks'];
const ACTIONS = { a: 'no action', r: 'restrict', c: 'cascade', n: 'set null', d: 'set default' }, MATCHES = { s: 'simple', f: 'full', p: 'partial' };
const STORAGES = { p: 'plain', e: 'external', x: 'extended', m: 'main' }, KEPT = { p: 'permanent', u: 'unlogged', t: 'temporary' };

/** The type in the short words DataGrip has for it. */
function shortType(type) {
  // Between quotation marks these words are the name of somebody's own type.
  return type.split(/("(?:[^"]|"")*")/u).map((piece, at) => at % 2 ? piece : piece.replace(/\bcharacter varying\b/gu, 'varchar').replace(/\bcharacter(?=\()/gu, 'char').replace(/ without time zone\b/gu, '')).join('');
}
/** A text without the brackets around the whole of it. */
const inner = value => { const whole = text(value); return whole.startsWith('(') && brackets(whole) === whole ? whole.slice(1, -1).trim() : whole; };

// Reading.

/** The columns of an index, with what differs from the usual: { num, text, include, option, collate, opclass }. `i` is a row of pg_index. */
const INDEX_COLUMNS = `(select pg_catalog.json_agg(pg_catalog.json_build_object('num', k.num, 'text', pg_catalog.pg_get_indexdef(i.indexrelid, k.place::int, true), 'include', k.place > i.indnkeyatts,
  'option', (i.indoption::int2[])[k.place - 1],
  'collate', case when k.place <= i.indnkeyatts and co.oid is not null and co.oid <> coalesce(a.attcollation, 0) and co.collname <> 'default' then pg_catalog.format('%I.%I', cn.nspname, co.collname) end,
  'opclass', case when k.place <= i.indnkeyatts and not oc.opcdefault then case when onn.nspname = 'pg_catalog' then pg_catalog.quote_ident(oc.opcname) else pg_catalog.format('%I.%I', onn.nspname, oc.opcname) end end,
  'options', pg_catalog.array_to_string(ia.attoptions, ', ')) order by k.place)::text
  from pg_catalog.unnest(i.indkey) with ordinality k(num, place)
  left join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.num and k.num > 0
  left join pg_catalog.pg_attribute ia on ia.attrelid = i.indexrelid and ia.attnum = k.place
  left join pg_catalog.pg_collation co on co.oid = (i.indcollation::oid[])[k.place - 1] left join pg_catalog.pg_namespace cn on cn.oid = co.collnamespace
  left join pg_catalog.pg_opclass oc on oc.oid = (i.indclass::oid[])[k.place - 1] left join pg_catalog.pg_namespace onn on onn.oid = oc.opcnamespace)`;
const described = (id, catalog) => `pg_catalog.obj_description(${id}, '${catalog}')`;

const SQL = {
  table: (schema, name) => `select c.oid::text, c.relkind::text, c.relpersistence::text, ${described('c.oid', 'pg_class')}, am.amname::text, ts.spcname::text, pg_catalog.pg_get_userbyid(c.relowner)::text,
  pg_catalog.array_to_string(c.reloptions, ', '), case when c.relkind = 'p' then pg_catalog.pg_get_partkeydef(c.oid) end, case when c.relispartition then pg_catalog.pg_get_expr(c.relpartbound, c.oid) end
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace left join pg_catalog.pg_am am on am.oid = c.relam left join pg_catalog.pg_tablespace ts on ts.oid = c.reltablespace
where n.nspname::text = ${literal(schema)} and c.relname::text = ${literal(name)} and c.relkind in ('r', 'p', 'v', 'm')`,
  columns: oid => `select a.attnum::text, a.attname::text, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull::text, pg_catalog.col_description(a.attrelid, a.attnum), pg_catalog.pg_get_expr(d.adbin, d.adrelid),
  a.attidentity::text, a.attgenerated::text, case when a.attstorage <> t.typstorage then a.attstorage::text end,
  case when a.attcollation <> 0 and a.attcollation <> t.typcollation then pg_catalog.format('%I.%I', cn.nspname, co.collname) end,
  s.name, s.seqstart::text, s.seqmin::text, s.seqmax::text, s.seqincrement::text, s.seqcache::text, s.seqcycle::text
from pg_catalog.pg_attribute a join pg_catalog.pg_type t on t.oid = a.atttypid left join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  left join pg_catalog.pg_collation co on co.oid = a.attcollation left join pg_catalog.pg_namespace cn on cn.oid = co.collnamespace
  left join lateral (select pg_catalog.format('%I.%I', sn.nspname, sc.relname) as name, q.* from pg_catalog.pg_depend dep join pg_catalog.pg_sequence q on q.seqrelid = dep.objid
    join pg_catalog.pg_class sc on sc.oid = dep.objid join pg_catalog.pg_namespace sn on sn.oid = sc.relnamespace
    where dep.classid = 'pg_catalog.pg_class'::regclass and dep.refclassid = 'pg_catalog.pg_class'::regclass and dep.refobjid = a.attrelid and dep.refobjsubid = a.attnum and dep.deptype in ('a', 'i')
    order by dep.deptype desc, sc.relname limit 1) s on true
where a.attrelid = ${oid} and a.attnum > 0 and not a.attisdropped order by a.attnum`,
  // What later servers added is read as JSON, so that the statement stands for the others too.
  constraints: oid => `select c.conname::text, c.contype::text, pg_catalog.array_to_string(c.conkey, ' '), c.condeferrable::text, c.condeferred::text, c.convalidated::text, c.connoinherit::text,
  pg_catalog.to_jsonb(c) ->> 'conenforced', pg_catalog.to_jsonb(c) ->> 'conperiod', ${described('c.oid', 'pg_constraint')}, pg_catalog.pg_get_expr(c.conbin, c.conrelid), pg_catalog.pg_get_constraintdef(c.oid, true),
  case when i.indexrelid is not null then ${INDEX_COLUMNS} end, ic.relname::text, its.spcname::text, pg_catalog.array_to_string(ic.reloptions, ', '), pg_catalog.to_jsonb(i) ->> 'indnullsnotdistinct',
  fn.nspname::text, fc.relname::text, case when c.contype = 'f' then (select pg_catalog.json_agg(fa.attname order by k.place)::text from pg_catalog.unnest(c.confkey) with ordinality k(num, place) join pg_catalog.pg_attribute fa on fa.attrelid = c.confrelid and fa.attnum = k.num) end,
  c.confdeltype::text, c.confupdtype::text, c.confmatchtype::text, pg_catalog.translate(pg_catalog.to_jsonb(c) ->> 'confdelsetcols', '[],', '')
from pg_catalog.pg_constraint c left join pg_catalog.pg_index i on i.indexrelid = c.conindid and c.contype in ('p', 'u', 'x') left join pg_catalog.pg_class ic on ic.oid = i.indexrelid left join pg_catalog.pg_tablespace its on its.oid = ic.reltablespace
  left join pg_catalog.pg_class fc on fc.oid = c.confrelid left join pg_catalog.pg_namespace fn on fn.oid = fc.relnamespace
where c.conrelid = ${oid} and c.contype in ('p', 'u', 'f', 'c', 'x') order by c.contype <> 'p', c.conname`,
  indexes: oid => `select ic.relname::text, i.indisunique::text, ${described('ic.oid', 'pg_class')}, am.amname::text, ts.spcname::text, pg_catalog.array_to_string(ic.reloptions, ', '), pg_catalog.pg_get_expr(i.indpred, i.indrelid, true),
  pg_catalog.to_jsonb(i) ->> 'indnullsnotdistinct', ${INDEX_COLUMNS}
from pg_catalog.pg_index i join pg_catalog.pg_class ic on ic.oid = i.indexrelid join pg_catalog.pg_am am on am.oid = ic.relam left join pg_catalog.pg_tablespace ts on ts.oid = ic.reltablespace
where i.indrelid = ${oid} and not exists (select 1 from pg_catalog.pg_constraint c where c.conindid = i.indexrelid and c.conrelid = i.indrelid and c.contype in ('p', 'u', 'x')) order by ic.relname`,
  tables: schema => `select c.relname::text, (select pg_catalog.json_agg(a.attname order by a.attnum)::text from pg_catalog.pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
  (select pg_catalog.json_agg(a.attname order by k.place)::text from pg_catalog.pg_index i cross join lateral pg_catalog.unnest(i.indkey) with ordinality k(num, place) join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum = k.num where i.indrelid = c.oid and i.indisprimary)
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname::text = ${literal(schema)} and c.relkind in ('r', 'p') order by c.relname`,
  lists: `select 'type', pg_catalog.format_type(t.oid, null) from pg_catalog.pg_type t join pg_catalog.pg_namespace n on n.oid = t.typnamespace left join pg_catalog.pg_class c on c.oid = t.typrelid
where n.nspname <> 'information_schema' and n.nspname !~ '^pg_' and (t.typtype in ('e', 'd', 'r') or t.typtype = 'b' and t.typelem = 0 or t.typtype = 'c' and c.relkind = 'c')
union all select 'role', rolname::text from pg_catalog.pg_roles where rolname !~ '^pg_' union all select 'space', spcname::text from pg_catalog.pg_tablespace where spcname <> 'pg_global'
union all select case amtype when 'i' then 'method' else 'access' end, amname::text from pg_catalog.pg_am order by 1, 2`,
  /** The query of a view, what it is called with, and the rights others have: they go with a materialized view that has to be made again. */
  view: oid => `select pg_catalog.pg_get_viewdef(${oid}, true), (select pg_catalog.json_agg(pg_catalog.json_build_array(x.privilege_type, case when x.grantee = 0 then null else pg_catalog.pg_get_userbyid(x.grantee) end, x.is_grantable) order by x.grantee, x.privilege_type)::text
from pg_catalog.pg_class c cross join lateral pg_catalog.aclexplode(c.relacl) x where c.oid = ${oid} and x.grantee <> c.relowner), (select c.relispopulated::text from pg_catalog.pg_class c where c.oid = ${oid})`
};
const yes = value => value === 'true' || value === 't';

/** The columns of an index as the window has them, and those that are only included. `ids` has the id of each column by its number. */
function indexColumns(value, ids) {
  const list = JSON.parse(value ?? '[]');
  const one = ({ num, text: word, option, collate, opclass, options }) => {
    const down = (option & 1) === 1, first = (option & 2) === 2;
    // The usual place of the nulls is behind the others, and before them in an index that goes down.
    const order = [down && 'desc', first !== down && `nulls ${first ? 'first' : 'last'}`].filter(Boolean).join(' ');
    return { ...(ids.has(num) ? { column: ids.get(num) } : { text: word }), order, ...(collate && { collate: collate.replace(/^pg_catalog\./u, '') }), ...((opclass || options) && { opclass: `${opclass ?? ''}${options ? `(${options})` : ''}` }) };
  };
  return { columns: list.filter(item => !item.include).map(one), include: list.filter(item => item.include).map(({ num }) => ({ column: ids.get(num) })) };
}

/** The columns of a table out of the rows of SQL.columns, and their ids by number. */
function columnsOf(rows) {
  const ids = new Map(rows.map(([num]) => [Number(num), `c${num}`]));
  const columns = rows.map(([num, name, type, notNull, comment, expression, identity, generated, storage, collation, sequence, start, min, max, step, cache, cycled]) => {
    const counted = Boolean(identity) || Boolean(sequence) && /^nextval\(/iu.test(expression ?? '');
    return { id: `c${num}`, name, comment: comment ?? '', type: shortType(type), notNull: yes(notNull), expression: expression ?? '',
      generated: identity ? { a: 'always', d: 'by default' }[identity] : generated ? { s: 'stored', v: 'virtual' }[generated] : '', storage: STORAGES[storage] ?? '', collation: (collation ?? '').replace(/^pg_catalog\./u, ''),
      counted, start: '', min: '', max: '', step: '', cache: '', cycled: false, ...(counted && { sequence, start, min, max, step, cache, cycled: yes(cycled) }) };
  });
  return { ids, columns };
}
const indexesOf = (rows, ids) => rows.map(([name, unique, comment, method, tablespace, options, where, joined, columns], at) => ({ id: `i${at}`, name, comment: comment ?? '', unique: yes(unique), nullsNotDistinct: yes(joined),
  ...indexColumns(columns, ids), where: inner(where), method, tablespace: tablespace ?? '', options: options ?? '' }));

/** A table out of the rows its statements gave. */
function postgresqlModel({ table: [, , kept, comment, access, space, owner, options, partitionKey, partition], name, columns: columnRows, constraints, indexes }) {
  const { ids, columns } = columnsOf(columnRows), nums = value => String(value ?? '').split(' ').filter(Boolean).map(Number);
  const keys = [], foreignKeys = [], checks = [];
  for (const [title, kind, conkey, deferrable, deferred, validated, noInherit, enforced, period, about, predicate, definition, parts, index, keySpace, keyOptions, joined, schema, target, targets, onDelete, onUpdate, match, setColumns] of constraints) {
    const both = { name: title, comment: about ?? '', deferrable: yes(deferrable), deferred: yes(deferred), notEnforced: enforced === 'false', notValidated: !yes(validated) && enforced !== 'false' };
    if (kind === 'c') checks.push({ id: `h${checks.length}`, ...both, predicate: inner(predicate), noInherit: yes(noInherit), uses: nums(conkey).map(num => ids.get(num)).filter(Boolean) });
    else if (kind === 'f') {
      const names = JSON.parse(targets ?? '[]');
      foreignKeys.push({ id: `f${foreignKeys.length}`, ...both, schema, table: target, columns: nums(conkey).map((num, at) => ({ column: ids.get(num), target: names[at] })), onDelete: ACTIONS[onDelete], onUpdate: ACTIONS[onUpdate],
        match: MATCHES[match] ?? 'simple', period: yes(period), setColumns: nums(setColumns).map(num => ids.get(num)) });
    } else keys.push({ id: `k${keys.length}`, ...both, primary: kind === 'p', ...indexColumns(parts, ids), period: yes(period), nullsNotDistinct: yes(joined), options: keyOptions ?? '', tablespace: keySpace ?? '', index, ...(kind === 'x' && { exclusion: definition }) });
  }
  return { family: 'postgresql', dialect: 'postgresql',
    table: { name, comment: comment ?? '', persistence: KEPT[kept] ?? 'permanent', partitionExpression: partition ?? '', partitionKey: partitionKey ?? '', options: options ?? '', access: access ?? '', tablespace: space ?? '', owner },
    columns, keys, foreignKeys, indexes: indexesOf(indexes, ids), checks, triggers: [] };
}

const gone = name => Error(`${name} is no longer there. Refresh Database Explorer.`);
/** What both windows need of the server: the first row of the object, unless it is a new one. */
async function objectOf(query, { schema, name }, kinds) {
  const version = Number((await query('select pg_catalog.current_setting(\'server_version_num\')')).rows[0]?.[0]);
  // The columns of the catalog that are read here are those of PostgreSQL 12.
  if (!(version >= 120000)) throw Error('This window needs PostgreSQL 12 or later.');
  const lists = { type: [], role: [], space: [], method: [], access: [] };
  for (const [kind, item] of (await query(SQL.lists)).rows) lists[kind]?.push(kind === 'type' ? shortType(item) : item);
  if (name === undefined) return { lists, version };
  const { rows: [found] } = await query(SQL.table(schema, name));
  if (!found || !kinds.includes(found[1])) throw gone(name);
  return { lists, version, found };
}
/**
 * What the window needs of a schema: its tables with their columns and primary keys, the types, roles and tablespaces of the server, and the
 * model of the table `name` when there is one to change. `query(sql)` gives { rows }.
 */
async function readPostgresqlTable(query, { schema, name }) {
  const { lists, version, found } = await objectOf(query, { schema, name }, ['r', 'p']);
  const tables = (await query(SQL.tables(schema))).rows.map(([table, columns, key]) => ({ name: table, columns: JSON.parse(columns ?? '[]'), key: JSON.parse(key ?? '[]') }));
  const shared = { tables, lists, dialect: 'postgresql', facts: { version } };
  if (!found) return shared;
  const [oid] = found, read = async write => (await query(write(oid))).rows;
  return { ...shared, model: postgresqlModel({ table: found, name, columns: await read(SQL.columns), constraints: await read(SQL.constraints), indexes: await read(SQL.indexes) }) };
}

/** The view `name` for the window, or only what a new one needs. */
async function readPostgresqlView(query, { schema, name }) {
  const { lists, found } = await objectOf(query, { schema, name }, ['v', 'm']);
  if (!found) return { lists };
  const [oid, kind, , comment, access, space, owner, options] = found, materialized = kind === 'm', { rows: [[source, rights, filled]] } = await query(SQL.view(oid));
  if (source == null) throw gone(name);
  const { ids, columns } = columnsOf((await query(SQL.columns(oid))).rows), all = optionsOf(options), { check_option: check = '', ...rest } = all;
  return { lists, model: { name, materialized, comment: comment ?? '', owner, source: text(source).replace(/;$/u, ''), columns, checkOption: check, options: written(rest),
    ...(materialized && { access: access ?? '', tablespace: space ?? '', filled: yes(filled), indexes: indexesOf((await query(SQL.indexes(oid))).rows, ids), rights: JSON.parse(rights ?? '[]') }) } };
}

// Writing.

/** `a=1, b='x'` by name. */
function optionsOf(value) {
  const found = {};
  for (const [, name, what] of text(value).matchAll(/([\p{L}_][\p{L}\p{N}_.]*)\s*(?:=\s*('(?:[^']|'')*'|[^\s,]+))?/gu)) found[name.toLowerCase()] = what ?? 'true';
  return found;
}
const written = options => Object.entries(options).map(([name, value]) => `${name}=${value}`).join(', ');
/** The value as WITH takes it: what is no word and no number stands between quotation marks. */
const optionList = options => Object.entries(options).map(([name, value]) => `${name} = ${/^(?:'.*'|[\w.+-]+)$/su.test(value) ? value : literal(value)}`).join(', ');
const withOptions = value => { const list = optionList(optionsOf(value)); return list && `with (${list})`; };
/** What sets the changed options of an object, and what gives the others their usual value again. */
function optionChanges(before, after) {
  const was = optionsOf(before), is = optionsOf(after), changed = Object.fromEntries(Object.entries(is).filter(([name, value]) => was[name] !== value)), left = Object.keys(was).filter(name => !Object.hasOwn(is, name));
  return [...(Object.keys(changed).length ? [`set (${optionList(changed)})`] : []), ...(left.length ? [`reset (${left.join(', ')})`] : [])];
}

const SERIAL = { smallint: 'smallserial', int2: 'smallserial', integer: 'serial', int: 'serial', int4: 'serial', bigint: 'bigserial', int8: 'bigserial' };
const COUNTS = ['start', 'min', 'max', 'step', 'cache'], WORDS = { start: 'start with', min: 'minvalue', max: 'maxvalue', step: 'increment by', cache: 'cache' };
/** What a counter does that differs from `was`, in the words of a sequence. Without `was` everything that was entered. */
const counting = (column, was = {}) => [...COUNTS.filter(name => text(column[name]) && text(column[name]) !== text(was[name])).map(name => `${WORDS[name]} ${text(column[name])}`), ...(Boolean(column.cycled) !== Boolean(was.cycled) ? [column.cycled ? 'cycle' : 'no cycle'] : [])];
const isIdentity = column => column.counted && ['always', 'by default'].includes(column.generated), isComputed = column => ['stored', 'virtual'].includes(column.generated);

/** Writes names and parts of one table. `named` has the name of each column by its id. */
function writer(model, { label }) {
  const named = new Map(model.columns.map(column => [column.id, column.name])), own = id => label(named.get(id) ?? '');
  const list = columns => columns.map(({ column, text: word }) => column === undefined ? word ?? '' : own(column)).join(', ');
  const deferral = item => [item.deferrable && 'deferrable', item.deferred && 'initially deferred', item.notEnforced && 'not enforced', item.notValidated && 'not valid'].filter(Boolean).join(' ');
  /** The words of an index behind the name of its table. */
  const indexParts = index => {
    const down = index.columns.some(({ order }) => /^desc\b/u.test(order ?? ''));
    const columns = index.columns.map(({ column, text: word, order, collate, opclass }) => [column === undefined ? /^[\w".]+\s*\(.*\)$|^\(.*\)$/su.test(text(word)) ? text(word) : brackets(word) : own(column), collate && `collate ${collate}`, opclass, order ? down && !/^(?:asc|desc)\b/u.test(order) ? `asc ${order}` : order : down && 'asc'].filter(Boolean).join(' '));
    return { head: `${text(index.method) && index.method !== 'btree' ? `using ${text(index.method)} ` : ''}(${columns.join(', ')})`,
      more: [index.include?.length && `include (${list(index.include)})`, index.nullsNotDistinct && 'nulls not distinct', withOptions(index.options), text(index.tablespace) && `tablespace ${label(text(index.tablespace))}`, text(index.where) && `where ${text(index.where)}`].filter(Boolean) };
  };
  const createIndex = (index, table) => { const { head, more } = indexParts(index); return `create ${index.unique ? 'unique ' : ''}index ${label(index.name)}\n    on ${table} ${head}${more.map(line => `\n    ${line}`).join('')};`; };
  const keyWords = key => {
    if (key.exclusion) return key.exclusion;
    const columns = list(key.columns) + (key.period ? ' without overlaps' : '');
    return { head: `${key.primary ? 'primary key' : 'unique'}${key.nullsNotDistinct && !key.primary ? ' nulls not distinct' : ''}`, columns: `(${columns})`,
      tail: [key.include?.length && `include (${list(key.include)})`, withOptions(key.options), text(key.tablespace) && `using index tablespace ${label(text(key.tablespace))}`, deferral(key)].filter(Boolean).join(' ') };
  };
  const keyLines = key => { const words = keyWords(key); return [typeof words === 'string' ? words : [words.head, words.columns, words.tail].filter(Boolean).join(' ')]; };
  const linkLines = (link, before, inline) => {
    const over = (names, end) => `(${names.map((name, at) => (end && at === names.length - 1 ? 'period ' : '') + name).join(', ')})`;
    const target = `references ${link.table ? before(link) + label(link.table) : '???'} ${over(link.columns.map(({ target: name }) => label(name ?? '')), link.period)}`;
    const rules = [link.match && link.match !== 'simple' && `match ${link.match}`, ...[['update', link.onUpdate], ['delete', link.onDelete]].map(([event, action]) => action && action !== 'no action' && `on ${event} ${action}${event === 'delete' && /^set/u.test(action) && link.setColumns?.length ? ` (${link.setColumns.map(own).join(', ')})` : ''}`)].filter(Boolean).join(' ');
    return [inline ? target : `foreign key ${over(link.columns.map(({ column }) => own(column)), link.period)} ${target}`, ...[rules, deferral(link)].filter(Boolean).map(line => `    ${line}`)];
  };
  const checkLines = check => [[`check ${brackets(check.predicate)}`, check.noInherit && 'no inherit', deferral({ ...check, deferrable: false, deferred: false })].filter(Boolean).join(' ')];
  const row = column => {
    const value = text(column.expression), type = text(column.type), options = counting(column, column.sequence === undefined ? {} : usual(column));
    const serial = column.counted && !column.generated && !options.length && SERIAL[type.toLowerCase()], identity = column.counted && !serial;
    return { name: column.name, label: label(column.name), type: (serial || type) + (text(column.collation) ? ` collate ${text(column.collation)}` : ''), initial: !column.counted && !isComputed(column) && value ? value : undefined, mark: column.notNull && !column.counted ? 'not null' : undefined, below: [],
      more: [isComputed(column) && `generated always as ${brackets(value)} ${column.generated}`,
        identity && `generated ${column.generated === 'always' ? 'always' : 'by default'} as identity${options.length ? ` (${options.join(' ')})` : ''}`].filter(Boolean).join(' ') || undefined };
  };
  return { own, createIndex, keyWords, keyLines, linkLines, checkLines, row };
}
/** What the counter of a new column of this type does by itself. A table made from its own model does not tell it again. */
function usual({ type, step }) {
  const down = text(step).startsWith('-'), [least, most] = { smallint: ['-32768', '32767'], integer: ['-2147483648', '2147483647'] }[text(type).toLowerCase()] ?? ['-9223372036854775808', '9223372036854775807'];
  const [min, max] = down ? [least, '-1'] : ['1', most];
  return { start: down ? max : min, min, max, step: '1', cache: '1', cycled: false };
}

const alter = (table, change) => `alter table ${table}\n    ${change};`;
/** The first of `list` whose new name nobody has any more comes first, so that names can move from one part to the next. */
function inTurn(list, taken) {
  const waiting = [...list], found = [], names = new Set(taken);
  while (waiting.length) {
    const at = Math.max(0, waiting.findIndex(({ to }) => !names.has(to))), [item] = waiting.splice(at, 1);
    names.delete(item.from); names.add(item.to); found.push(item);
  }
  return found;
}

/**
 * The statements that make `after` out of `before`, or the whole table when there is no `before`. `options`: { label, prefix, schema, run }, where `label`
 * writes a name, `prefix` is the schema in front of one with its dot, and `schema` the name of it. With `run` they stand in one transaction.
 */
function postgresqlChanges(before, after, { label = name => quoteName(name, 'postgresql'), prefix = '', schema, run = false } = {}) {
  const list = before ? changed(before, after, { label, prefix, schema }) : created(after, { label, prefix, schema });
  return run && list.length ? ['begin;', ...list, 'commit;'] : list;
}
const beforeOf = ({ label, prefix, schema }) => link => link.schema && link.schema !== schema ? `${label(link.schema)}.` : prefix;

function created(model, names) {
  const { label } = names, { table } = model, temporary = table.persistence === 'temporary';
  // A temporary table lives in a schema of its own.
  const prefix = temporary ? '' : names.prefix, title = prefix + label(table.name), write = writer(model, names), rows = model.columns.map(write.row), ends = [], list = [];
  const rowOf = columns => columns.length === 1 ? rows[model.columns.findIndex(column => column.id === columns[0].column)] : undefined;
  const add = (part, inline, whole) => { const own = part.name ? label(part.name) : undefined, row = inline && rowOf(part.columns); if (row) row.below.push(...constraint(own, inline, 8)); else ends.push(constraint(own, whole, 4)); };
  for (const key of [...model.keys].sort((one, other) => Number(other.primary) - Number(one.primary))) {
    const words = write.keyWords(key), inline = typeof words !== 'string' && !key.include?.length && !key.period && [[words.head, words.tail].filter(Boolean).join(' ')]; add(key, inline, write.keyLines(key));
  }
  for (const link of model.foreignKeys) add(link, link.columns.length === 1 && !link.period && write.linkLines(link, beforeOf({ ...names, prefix }), true), write.linkLines(link, beforeOf({ ...names, prefix })));
  for (const check of model.checks) add(check, undefined, write.checkLines(check));
  const options = [text(table.partitionKey) && `partition by ${text(table.partitionKey)}`, text(table.access) && table.access !== 'heap' && `using ${label(text(table.access))}`, withOptions(table.options), text(table.tablespace) && `tablespace ${label(text(table.tablespace))}`].filter(Boolean);
  list.push(createTable(title, { rows, list: ends, options, what: temporary ? 'temporary table' : table.persistence === 'unlogged' ? 'unlogged table' : 'table' }).replace('\n(\n\n)', '\n(\n)'));
  if (text(table.comment)) list.push(`comment on table ${title} is ${literal(table.comment)};`);
  for (const column of model.columns) if (text(column.comment)) list.push(`comment on column ${title}.${label(column.name)} is ${literal(column.comment)};`);
  for (const column of model.columns) if (text(column.storage)) list.push(alter(title, `alter column ${label(column.name)} set storage ${text(column.storage)}`));
  if (text(table.owner)) list.push(alter(title, `owner to ${label(text(table.owner))}`));
  for (const part of [...model.keys, ...model.foreignKeys, ...model.checks]) if (text(part.comment)) list.push(commentOn(part, title, label));
  for (const index of model.indexes) list.push(write.createIndex(index, title), ...(text(index.comment) ? [`comment on index ${prefix}${label(index.name)} is ${literal(index.comment)};`] : []));
  return list.map(sql => sql.trim()).filter(Boolean);
}
const said = value => text(value) ? literal(value) : 'null', commentOn = (part, title, label) => `comment on constraint ${label(part.name)} on ${title} is ${said(part.comment)};`;

function changed(before, after, names) {
  const { label, prefix } = names, list = [], add = sql => { list.push(sql.trim()); }, write = writer(after, names);
  let title = prefix + label(before.table.name);
  const alters = change => add(alter(title, change)), byId = model => new Map(KINDS.flatMap(kind => model[kind].map(part => [part.id, part]))), was = byId(before), is = byId(after);
  // What makes a key, an index or a check another one. A name and a comment can be changed as it stands, and names of columns follow by themselves.
  const shape = ({ id: _id, name: _name, comment: _comment, index: _index, uses: _uses, ...rest }) => rest, loose = part => ({ ...shape(part), notValidated: false });
  const isValidated = (old, now) => old.notValidated && !now.notValidated && same(loose(old), loose(now));
  const remade = (old, now) => !same(shape(old), shape(now)) && !isValidated(old, now);
  const parts = ['keys', 'foreignKeys', 'checks', 'indexes'], leaving = parts.flatMap(kind => before[kind].filter(old => { const now = is.get(old.id); return !now || remade(old, now); }).map(part => ({ kind, part })));
  const coming = kind => after[kind].filter(now => { const old = was.get(now.id); return !old || remade(old, now); });
  const dropped = before.columns.filter(column => !is.has(column.id)), isDropped = new Set(dropped.map(column => column.id));
  const held = part => [...part.columns ?? [], ...part.include ?? []], mentions = part => held(part).some(({ column }) => column === undefined || isDropped.has(column)) || Boolean(part.where) || part.uses?.some(id => isDropped.has(id));
  /** A column takes the keys and indexes with it that have no other one, and the checks of it alone. */
  const goes = part => !is.has(part.id) && (part.uses ? part.uses.length > 0 && part.uses.every(id => isDropped.has(id)) : held(part).length > 0 && held(part).every(({ column }) => isDropped.has(column)));
  const done = new Set(), drop = ({ kind, part }) => { if (done.has(part)) return; done.add(part); if (kind === 'indexes') add(`drop index ${prefix}${label(part.name)};`); else alters(`drop constraint ${label(part.name)}`); };

  if (after.table.name !== before.table.name) { alters(`rename to ${label(after.table.name)}`); title = prefix + label(after.table.name); }
  const has = name => text(after.table[name]) !== text(before.table[name]);
  if (has('comment')) add(`comment on table ${title} is ${said(after.table.comment)};`);
  if (has('persistence')) {
    if ([before, after].some(({ table }) => table.persistence === 'temporary')) throw Error('PostgreSQL cannot make a table that is there temporary or permanent.');
    alters(after.table.persistence === 'unlogged' ? 'set unlogged' : 'set logged');
  }
  for (const change of optionChanges(before.table.options, after.table.options)) alters(change);
  if (has('access') && text(after.table.access)) alters(`set access method ${label(text(after.table.access))}`);
  if (has('tablespace')) alters(`set tablespace ${label(text(after.table.tablespace) || 'pg_default')}`);
  if (has('owner') && text(after.table.owner)) alters(`owner to ${label(text(after.table.owner))}`);

  // A name that is given away has to be free: a column or a constraint that has it and goes, goes first.
  const renames = (kinds, own) => inTurn(kinds.flatMap(kind => before[kind]).flatMap(old => { const now = is.get(old.id); return now && now.name !== old.name && (own || !remade(old, now)) ? [{ from: old.name, to: now.name, old, now }] : []; }), kinds.flatMap(kind => before[kind]).filter(part => is.has(part.id)).map(part => part.name));
  const dropColumn = column => { if (done.has(column)) return; done.add(column); for (const item of leaving) if (mentions(item.part) && !goes(item.part)) drop(item); alters(`drop column ${label(column.name)}`); };
  const columnNames = renames(['columns'], true), constraintNames = renames(['keys', 'foreignKeys', 'checks']), indexNames = renames(['indexes']);
  const others = before.columns.map(old => [old, is.get(old.id)]).filter(([old, now]) => now && !same({ ...old, name: '', comment: '' }, { ...now, name: '', comment: '' }));
  for (const [old, now] of others) {
    if (isComputed(old) !== isComputed(now) && isComputed(now) || isComputed(old) && isComputed(now) && old.generated !== now.generated) throw Error(`PostgreSQL cannot make ${now.name} ${now.generated === 'virtual' ? 'a virtual' : 'a stored'} column out of what it is. Delete the column and add a new one.`);
    if (old.generated === 'virtual' && !isComputed(now)) throw Error(`PostgreSQL cannot keep the values of the virtual column ${now.name}. Delete the column and add a new one.`);
  }
  // A computed column lets go of the columns it reads before one of these is dropped.
  for (const [old, now] of others) if (isComputed(old) && !isComputed(now)) alters(`alter column ${label(old.name)} drop expression`);
  for (const { to, from, now } of columnNames) { const holder = dropped.find(column => column.name === to); if (holder) dropColumn(holder); alters(`rename column ${label(from)} to ${label(to)}`); if (now.comment !== was.get(now.id).comment) add(`comment on column ${title}.${label(now.name)} is ${said(now.comment)};`); }
  for (const now of after.columns) { const old = was.get(now.id); if (old && old.name === now.name && old.comment !== now.comment) add(`comment on column ${title}.${label(now.name)} is ${said(now.comment)};`); }
  for (const column of [...dropped].sort((one, other) => Number(isComputed(other)) - Number(isComputed(one)))) dropColumn(column);
  // A key that another one of this table refers to can only go behind it.
  const order = ({ kind, part }) => kind === 'indexes' ? 1 : kind === 'foreignKeys' && fold(part.table) === fold(before.table.name) ? 0 : kind === 'keys' ? 2 : 3;
  for (const item of [...leaving].sort((one, other) => order(one) - order(other))) if (!goes(item.part)) drop(item);

  for (const { from, to } of constraintNames) alters(`rename constraint ${label(from)} to ${label(to)}`);
  for (const { from, to } of indexNames) add(`alter index ${prefix}${label(from)} rename to ${label(to)};`);
  for (const [old, now] of others) for (const change of columnChanges(old, now, { ...names, title, table: after.table.name })) if (change.whole) add(change.whole); else alters(change);

  for (const column of after.columns) if (!was.has(column.id)) {
    add(addColumn(title, write.row(column)));
    // CREATE TABLE and ADD COLUMN know it since PostgreSQL 16 only.
    if (text(column.storage)) alters(`alter column ${label(column.name)} set storage ${text(column.storage)}`);
    if (text(column.comment)) add(`comment on column ${title}.${label(column.name)} is ${said(column.comment)};`);
  }
  const remarks = kind => part => { const old = was.get(part.id), fresh = !old || remade(old, part); return (fresh ? text(part.comment) !== '' : old.comment !== part.comment) && (kind === 'indexes' ? `comment on index ${prefix}${label(part.name)} is ${said(part.comment)};` : commentOn(part, title, label)); };
  for (const index of coming('indexes')) add(write.createIndex(index, title));
  const lines = { keys: write.keyLines, foreignKeys: link => write.linkLines(link, beforeOf(names)), checks: write.checkLines };
  for (const kind of ['keys', 'foreignKeys', 'checks']) {
    for (const part of coming(kind)) add(addConstraint(title, constraint(part.name ? label(part.name) : undefined, lines[kind](part), 4)));
    for (const now of after[kind]) { const old = was.get(now.id); if (old && isValidated(old, now)) alters(`validate constraint ${label(now.name)}`); }
  }
  for (const kind of ['indexes', 'keys', 'foreignKeys', 'checks']) for (const part of after[kind]) { const sql = remarks(kind)(part); if (sql) add(sql); }
  return list;
}
const fold = value => String(value ?? '').toLowerCase();

/** What changes one column besides its name and its comment: the lines behind ALTER TABLE, or { whole } for a statement of another kind. */
function columnChanges(old, now, { label, prefix, title, table }) {
  const list = [], name = label(now.name), column = change => list.push(`alter column ${name} ${change}`), value = text(now.expression), type = text(now.type);
  const wasIdentity = isIdentity(old), willBe = isIdentity(now), wasSerial = old.counted && !wasIdentity, serial = now.counted && !willBe;
  if (wasIdentity && !willBe) column('drop identity');
  // The default of a counter goes with it, unless another one was written.
  const isLeft = wasSerial && !serial && now.expression === old.expression;
  if (type !== text(old.type) || text(now.collation) !== text(old.collation)) column(`type ${type}${text(now.collation) ? ` collate ${text(now.collation)}` : ''} using ${name}::${type}`);
  if (now.notNull !== old.notNull && !(willBe && !wasIdentity)) column(now.notNull ? 'set not null' : 'drop not null');
  if (text(now.storage) !== text(old.storage)) column(`set storage ${text(now.storage) || 'default'}`);
  if (isComputed(old) && !isComputed(now)) { if (value && value !== text(old.expression)) column(`set default ${value}`); }
  else if (isComputed(now)) { if (value !== text(old.expression)) column(`set expression as ${brackets(value)}`); }
  else if (isLeft || wasSerial && willBe) column('drop default');
  else if (value !== text(old.expression) && !willBe && !(serial && !wasSerial)) column(value ? `set default ${value}` : 'drop default');
  else if (value !== text(old.expression) && willBe && text(old.expression)) column('drop default');
  const options = counting(now, old.counted ? old : {});
  if (willBe && !wasIdentity) { if (!old.notNull) column('set not null'); column(`add generated ${now.generated} as identity${options.length ? ` (${options.join(' ')})` : ''}`); }
  else if (willBe) {
    if (now.generated !== old.generated) column(`set generated ${now.generated}`);
    if (options.length) column(options.map(option => `set ${option}`).join(' '));
  } else if (serial && wasSerial) { if (options.length) list.push({ whole: `alter sequence ${ownSequence(old.sequence, prefix)} ${options.join(' ')};` }); }
  else if (serial) {
    // The statements PostgreSQL writes itself for a new column of the type serial.
    const sequence = prefix + label(`${table}_${now.name}_seq`), whole = SERIAL[type.toLowerCase()];
    if (!whole) throw Error(`A column that counts needs the type smallint, integer or bigint, and ${now.name} has ${type || 'none'}.`);
    list.push({ whole: `create sequence ${sequence} as ${{ smallserial: 'smallint', serial: 'integer', bigserial: 'bigint' }[whole]}${options.length ? ` ${options.join(' ')}` : ''};` });
    column(`set default nextval(${literal(sequence)})`); if (!old.notNull && !now.notNull) column('set not null');
    list.push({ whole: `alter sequence ${sequence} owned by ${title}.${name};` });
  }
  return list;
}
/** The server tells the sequence with its schema. It stands without it where the table does. */
const ownSequence = (name, prefix) => prefix ? name : name.replace(/^(?:"(?:[^"]|"")*"|[^".]+)\./u, '');

/** The statements for a view of the window. A materialized view with another query is made again, with its indexes and the rights others have. */
function postgresqlViewChanges(before, after, { label = name => quoteName(name, 'postgresql'), prefix = '', run = false } = {}) {
  const list = [], add = sql => { list.push(sql.trim()); }, kind = after.materialized ? 'materialized view' : 'view', title = name => prefix + label(name), source = text(after.source).replace(/;$/u, '').trimEnd();
  let now = title(before && before.name !== after.name ? before.name : after.name);
  const alters = change => add(`alter ${kind} ${now}\n    ${change};`);
  const own = title(after.name), columns = before?.columns.length ? `(${before.columns.map(({ name }) => label(name)).join(', ')})` : '', options = withOptions(after.options), check = text(after.checkOption);
  const isNew = !before || after.materialized && source !== text(before.source);
  const has = name => text(after[name]) !== text(before?.[name]);
  if (after.materialized && isNew) {
    if (before) add(`drop materialized view ${now};`);
    add([`create materialized view ${own}`, text(after.access) && after.access !== 'heap' && `    using ${label(text(after.access))}`, options && `    ${options}`, text(after.tablespace) && `    tablespace ${label(text(after.tablespace))}`].filter(Boolean).join('\n') + ` as\n${source}${before && !before.filled ? '\nwith no data' : ''};`);
  } else if (!before || source !== text(before.source)) {
    if (before && before.name !== after.name) { add(`alter table ${now}\n    rename to ${label(after.name)};`); now = own; }
    add(`create ${before ? 'or replace ' : ''}view ${own}${columns}${options ? ` ${options}` : ''} as\n${source}${check ? `\nwith ${check} check option` : ''};`);
  } else {
    if (before.name !== after.name) { add(`alter table ${now}\n    rename to ${label(after.name)};`); now = own; }
    for (const change of optionChanges(before.options, after.options)) alters(change);
    if (has('checkOption')) alters(check ? `set (check_option = ${check})` : 'reset (check_option)');
    if (after.materialized && has('tablespace')) alters(`set tablespace ${label(text(after.tablespace) || 'pg_default')}`);
  }
  now = own;
  if (isNew ? text(after.comment) : has('comment')) add(`comment on ${kind} ${own} is ${said(after.comment)};`);
  if (after.materialized && isNew && before) {
    const write = writer({ columns: before.columns }, { label });
    for (const index of before.indexes ?? []) { add(write.createIndex(index, own)); if (text(index.comment)) add(`comment on index ${prefix}${label(index.name)} is ${literal(index.comment)};`); }
    for (const [right, role, grantable] of before.rights ?? []) add(`grant ${right.toLowerCase()} on ${own} to ${role === null ? 'public' : label(role)}${grantable ? ' with grant option' : ''};`);
  }
  // The rights are given by the one who owns the view now, so another owner comes last.
  if (text(after.owner) && (before ? has('owner') : true)) alters(`owner to ${label(text(after.owner))}`);
  return run && list.length ? ['begin;', ...list, 'commit;'] : list;
}

module.exports = { postgresqlModel, postgresqlChanges, readPostgresqlTable, readPostgresqlView, postgresqlViewChanges, SQL };
