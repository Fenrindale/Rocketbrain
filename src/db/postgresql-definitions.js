'use strict';

// The definitions of what a PostgreSQL schema has beside its tables: views, routines, aggregates, sequences, types and triggers. The server keeps the parts of them and no
// statement, so it is written here. The layout is the one that was observed in DataGrip 2026.3; docs/desktop-05690-stored-definitions.md tells what is Rocketbrain's own.

const { HEADER, createTable } = require('./table-ddl');
const { quoteName } = require('./grid-statements');
const { quoteText } = require('./engine-values');
const { objectScript } = require('./sql-object-scope');

const literal = value => quoteText(value, 'postgresql'), P = 'pg_catalog.';
const nameOf = oid => `${P}pg_get_userbyid(${oid})`, about = (oid, catalog) => `${P}obj_description(${oid}, '${catalog}')`;
/** A row is one object as JSON: the statements stand for every version of the server, and a column that it does not have is no error. */
const extensionOf = (oid, catalog) => `(select e.extname from ${P}pg_depend d join ${P}pg_extension e on e.oid = d.refobjid where d.classid = '${P}${catalog}'::regclass and d.objid = ${oid} and d.refclassid = '${P}pg_extension'::regclass and d.deptype = 'e' limit 1)`;
/** A right that somebody has: its name, the role, or null for everybody, and whether the role may give it to others. */
const GRANTED = `x.privilege_type, case when x.grantee = 0 then null else ${nameOf('x.grantee')} end, x.is_grantable`;
const one = fields => `${P}json_build_object(${Object.entries(fields).map(([name, value]) => `'${name}', ${value}`).join(', ')})::text`;

const SQL = {
  version: `select ${P}current_setting('server_version_num')`,
  routines: (where, version) => `select ${one({ oid: 'p.oid::text', schema: 'n.nspname', name: 'p.proname', kind: version >= 110000 ? 'p.prokind' : "case when p.proisagg then 'a' when p.proiswindow then 'w' else 'f' end",
    given: `${P}pg_get_function_arguments(p.oid)`, own: `${P}pg_get_function_identity_arguments(p.oid)`, result: `${P}pg_get_function_result(p.oid)`,
    types: `(select ${P}json_agg(${P}json_build_array(coalesce(p.proargmodes[k.place]::text, 'i'), ${P}format_type(k.type, null)) order by k.place) from ${P}unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) with ordinality k(type, place))`,
    language: 'l.lanname', source: 'p.prosrc', library: 'p.probin', body: version >= 140000 ? `${P}pg_get_function_sqlbody(p.oid)` : 'null', change: 'p.provolatile', strict: 'p.proisstrict', definer: 'p.prosecdef', leakproof: 'p.proleakproof',
    parallel: 'p.proparallel', cost: 'p.procost', rows: 'p.prorows', many: 'p.proretset', support: `${P}to_jsonb(p) ->> 'prosupport'`, settings: 'p.proconfig',
    transforms: `(select ${P}json_agg(${P}format_type(k, null)) from ${P}unnest(p.protrftypes) k)`, owner: nameOf('p.proowner'), comment: about('p.oid', 'pg_proc'), extension: extensionOf('p.oid', 'pg_proc'),
    made: `exists (select 1 from ${P}pg_depend d where d.classid = '${P}pg_proc'::regclass and d.objid = p.oid and d.refclassid = '${P}pg_type'::regclass and d.deptype = 'i')`,
    aggregate: `(select ${P}json_build_object('kind', a.aggkind, 'sfunc', a.aggtransfn::regproc::text, 'stype', ${P}format_type(a.aggtranstype, null), 'sspace', a.aggtransspace, 'finalfunc', a.aggfinalfn::regproc::text, 'finalExtra', a.aggfinalextra,
      'finalModify', ${P}to_jsonb(a) ->> 'aggfinalmodify', 'combinefunc', a.aggcombinefn::regproc::text, 'serialfunc', a.aggserialfn::regproc::text, 'deserialfunc', a.aggdeserialfn::regproc::text, 'initcond', a.agginitval,
      'msfunc', a.aggmtransfn::regproc::text, 'minvfunc', a.aggminvtransfn::regproc::text, 'mstype', case when a.aggmtranstype <> 0 then ${P}format_type(a.aggmtranstype, null) end, 'msspace', a.aggmtransspace, 'mfinalfunc', a.aggmfinalfn::regproc::text,
      'mfinalExtra', a.aggmfinalextra, 'mfinalModify', ${P}to_jsonb(a) ->> 'aggmfinalmodify', 'minitcond', a.aggminitval,
      'sortop', case when a.aggsortop <> 0 then (select ${P}format('operator(%I.%s)', sn.nspname, o.oprname) from ${P}pg_operator o join ${P}pg_namespace sn on sn.oid = o.oprnamespace where o.oid = a.aggsortop) end) from ${P}pg_aggregate a where a.aggfnoid = p.oid)` })}
from ${P}pg_proc p join ${P}pg_namespace n on n.oid = p.pronamespace join ${P}pg_language l on l.oid = p.prolang
where ${where} order by p.proname, p.oid`,
  sequences: where => `select ${one({ oid: 'c.oid::text', schema: 'n.nspname', name: 'c.relname', type: `${P}format_type(q.seqtypid, null)`, start: 'q.seqstart::text', min: 'q.seqmin::text', max: 'q.seqmax::text', step: 'q.seqincrement::text', cache: 'q.seqcache::text',
    cycled: 'q.seqcycle', persistence: 'c.relpersistence', owner: nameOf('c.relowner'), comment: about('c.oid', 'pg_class'), extension: extensionOf('c.oid', 'pg_class'),
    column: `(select ${P}json_build_array(tn.nspname, t.relname, a.attname, d.deptype) from ${P}pg_depend d join ${P}pg_class t on t.oid = d.refobjid join ${P}pg_namespace tn on tn.oid = t.relnamespace join ${P}pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid
      where d.classid = '${P}pg_class'::regclass and d.refclassid = '${P}pg_class'::regclass and d.objid = c.oid and d.refobjsubid > 0 and d.deptype in ('a', 'i') limit 1)` })}
from ${P}pg_class c join ${P}pg_namespace n on n.oid = c.relnamespace join ${P}pg_sequence q on q.seqrelid = c.oid
where ${where} order by c.relname`,
  types: (where, version) => `select ${one({ oid: 't.oid::text', schema: 'n.nspname', name: 't.typname', kind: 't.typtype', owner: nameOf('t.typowner'), extension: extensionOf('t.oid', 'pg_type'), comment: `coalesce(${about('t.oid', 'pg_type')}, ${about('t.typrelid', 'pg_class')})`,
    labels: `(select ${P}json_agg(e.enumlabel order by e.enumsortorder) from ${P}pg_enum e where e.enumtypid = t.oid)`,
    fields: `(select ${P}json_agg(${P}json_build_array(a.attname, ${P}format_type(a.atttypid, a.atttypmod), case when a.attcollation <> 0 and a.attcollation <> at.typcollation then ${P}format('%I.%I', cn.nspname, co.collname) end, ${P}col_description(a.attrelid, a.attnum)) order by a.attnum)
      from ${P}pg_attribute a join ${P}pg_type at on at.oid = a.atttypid left join ${P}pg_collation co on co.oid = a.attcollation left join ${P}pg_namespace cn on cn.oid = co.collnamespace where t.typrelid <> 0 and a.attrelid = t.typrelid and a.attnum > 0 and not a.attisdropped)`,
    base: `case when t.typbasetype <> 0 then ${P}format_type(t.typbasetype, t.typtypmod) end`, required: 't.typnotnull', initial: `coalesce(${P}pg_get_expr(t.typdefaultbin, 0), t.typdefault)`,
    collation: `(select ${P}format('%I.%I', cn.nspname, co.collname) from ${P}pg_collation co join ${P}pg_namespace cn on cn.oid = co.collnamespace join ${P}pg_type b on b.oid = t.typbasetype where co.oid = t.typcollation and t.typcollation <> b.typcollation)`,
    checks: `(select ${P}json_agg(${P}json_build_array(c.conname, ${P}pg_get_constraintdef(c.oid, true)) order by c.conname) from ${P}pg_constraint c where c.contypid = t.oid and c.contype = 'c')`,
    range: `(select ${P}json_build_object('subtype', ${P}format_type(r.rngsubtype, null), 'opclass', case when not oc.opcdefault then ${P}format('%I.%I', onn.nspname, oc.opcname) end, 'collation', case when r.rngcollation <> 0 and r.rngcollation <> st.typcollation then ${P}format('%I.%I', cn.nspname, co.collname) end,
      'canonical', r.rngcanonical::regproc::text, 'diff', r.rngsubdiff::regproc::text, 'many', ${version >= 140000 ? `(select m.typname from ${P}pg_type m where m.oid = r.rngmultitypid)` : 'null'})
      from ${P}pg_range r join ${P}pg_type st on st.oid = r.rngsubtype join ${P}pg_opclass oc on oc.oid = r.rngsubopc join ${P}pg_namespace onn on onn.oid = oc.opcnamespace left join ${P}pg_collation co on co.oid = r.rngcollation left join ${P}pg_namespace cn on cn.oid = co.collnamespace where r.rngtypid = t.oid)` })}
from ${P}pg_type t join ${P}pg_namespace n on n.oid = t.typnamespace left join ${P}pg_class tc on tc.oid = t.typrelid
where ${where} order by t.typname`,
  triggers: where => `select ${one({ oid: 'g.oid::text', schema: 'n.nspname', table: 'c.relname', name: 'g.tgname', when: 'g.tgtype', isConstraint: 'g.tgconstraint <> 0', deferrable: 'g.tgdeferrable', deferred: 'g.tginitdeferred', enabled: 'g.tgenabled', old: `${P}to_jsonb(g) ->> 'tgoldtable'`, new: `${P}to_jsonb(g) ->> 'tgnewtable'`,
    text: `${P}pg_get_triggerdef(g.oid, true)`, columns: `(select ${P}json_agg(a.attname order by k.place) from ${P}unnest(g.tgattr::int2[]) with ordinality k(num, place) join ${P}pg_attribute a on a.attrelid = g.tgrelid and a.attnum = k.num)`,
    from: `(select ${P}json_build_array(fn.nspname, f.relname) from ${P}pg_class f join ${P}pg_namespace fn on fn.oid = f.relnamespace where f.oid = g.tgconstrrelid)`,
    call: `(select ${P}json_build_array(pn.nspname, p.proname) from ${P}pg_proc p join ${P}pg_namespace pn on pn.oid = p.pronamespace where p.oid = g.tgfoid)`, comment: about('g.oid', 'pg_trigger') })}
from ${P}pg_trigger g join ${P}pg_class c on c.oid = g.tgrelid join ${P}pg_namespace n on n.oid = c.relnamespace
where not g.tgisinternal and ${where} order by c.relname, g.tgname`,
  views: where => `select ${one({ oid: 'c.oid::text', schema: 'n.nspname', name: 'c.relname', source: `${P}pg_get_viewdef(c.oid, true)`, options: 'c.reloptions', owner: nameOf('c.relowner'), comment: about('c.oid', 'pg_class'),
    columns: `(select ${P}json_agg(${P}json_build_array(a.attname, ${P}col_description(a.attrelid, a.attnum), ${P}pg_get_expr(d.adbin, d.adrelid)) order by a.attnum) from ${P}pg_attribute a left join ${P}pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped)`,
    rights: `(select ${P}json_agg(${P}json_build_array(${GRANTED}) order by x.grantee, x.privilege_type) from ${P}aclexplode(c.relacl) x where x.grantee <> c.relowner)`,
    columnRights: `(select ${P}json_agg(${P}json_build_array(${GRANTED}, a.attname) order by a.attnum, x.grantee, x.privilege_type) from ${P}pg_attribute a cross join lateral ${P}aclexplode(a.attacl) x where a.attrelid = c.oid and a.attnum > 0 and x.grantee <> c.relowner)`,
    rules: `(select ${P}json_agg(${P}pg_get_ruledef(r.oid, true) order by r.rulename) from ${P}pg_rewrite r where r.ev_class = c.oid and r.rulename <> '_RETURN')` })}
from ${P}pg_class c join ${P}pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'v' and ${where} order by c.relname`,
};

// Writing.

const DEFINITION = '    ', LARGEST = { smallint: 32767n, integer: 2147483647n, bigint: 9223372036854775807n };
const isNamed = word => Boolean(word) && word !== '-';
/** A type in the short words that DataGrip has for it. Between quotation marks these words are somebody's own name. */
const shortType = type => type.split(/("(?:[^"]|"")*")/u).map((piece, at) => at % 2 ? piece : piece.replace(/\bcharacter varying\b/gu, 'varchar').replace(/\bcharacter(?=\()/gu, 'char').replace(/ without time zone\b/gu, '').replace(/,(?=\d)/gu, ', ')).join('');
const plainCollation = name => name.replace(/^pg_catalog\./u, '');

/** The text of a routine between dollar signs that it does not have itself. */
function dollars(source) {
  let tag = '$$'; for (let at = 0; source.includes(tag) || source.endsWith('$'.repeat(tag === '$$' ? 1 : 0)) && tag === '$$' && source.endsWith('$'); at++) tag = `$body${at || ''}$`;
  return tag + source + tag;
}
/** A setting that a routine runs with, as the server keeps it: name=value. A list of names is kept with its quotation marks. */
function setting(kept) {
  const at = kept.indexOf('='), name = kept.slice(0, at), value = kept.slice(at + 1);
  const isPlain = /^-?\d+(?:\.\d+)?$/u.test(value) || /^(?:"(?:[^"]|"")+"|[a-z_][\w$]*)(?:, *(?:"(?:[^"]|"")+"|[a-z_][\w$]*))*$/u.test(value) && value !== 'default';
  return `SET ${name} = ${isPlain ? value : literal(value === '""' ? '' : value)}`;
}

/** What writes the names of a schema: `title` one of its objects, `other` one that may stand in another schema. */
function writerOf(naming, qualified) {
  const label = name => quoteName(name, 'postgresql', naming), other = (own, schema, name) => (qualified || schema !== own ? `${label(schema)}.` : '') + label(name);
  return { label, other, title: ({ schema, name }) => (qualified ? `${label(schema)}.` : '') + label(name) };
}
const commentOn = (what, title, comment) => comment ? `\ncomment on ${what} ${title} is ${literal(comment)};\n` : '';
const ownerOf = (what, title, owner, { label }) => owner ? `\nalter ${what} ${title} owner to ${label(owner)};\n` : '';

function aggregate(item, names) {
  const { aggregate: own } = item, title = `${names.title(item)}(${item.own || '*'})`, modify = { r: 'read_only', s: 'shareable', w: 'read_write' }, usual = own.kind === 'n' ? 'r' : 'w', list = [];
  const add = (name, value, is = isNamed(value)) => { if (is) list.push(value === undefined ? name : `${name} = ${value}`); };
  add('sfunc', own.sfunc); add('stype', shortType(own.stype)); add('sspace', own.sspace, own.sspace > 0); add('finalfunc', own.finalfunc); add('finalfunc_extra', undefined, own.finalExtra); add('finalfunc_modify', modify[own.finalModify], Boolean(own.finalModify) && own.finalModify !== usual);
  add('combinefunc', own.combinefunc); add('serialfunc', own.serialfunc); add('deserialfunc', own.deserialfunc); add('initcond', literal(own.initcond ?? ''), own.initcond != null);
  add('msfunc', own.msfunc); add('minvfunc', own.minvfunc); add('mstype', own.mstype && shortType(own.mstype)); add('msspace', own.msspace, own.msspace > 0); add('mfinalfunc', own.mfinalfunc); add('mfinalfunc_extra', undefined, own.mfinalExtra);
  add('mfinalfunc_modify', modify[own.mfinalModify], isNamed(own.msfunc) && Boolean(own.mfinalModify) && own.mfinalModify !== usual); add('minitcond', literal(own.minitcond ?? ''), own.minitcond != null); add('sortop', own.sortop);
  add('parallel', { s: 'safe', r: 'restricted' }[item.parallel]); add('hypothetical', undefined, own.kind === 'h');
  return `create aggregate ${names.title(item)}(${item.given || '*'}) (\n${list.map(line => DEFINITION + line).join(',\n')}\n    );\n` + commentOn('aggregate', title, item.comment) + ownerOf('aggregate', title, item.owner, names);
}

function routine(item, names) {
  if (item.kind === 'a') return aggregate(item, names);
  const word = item.kind === 'p' ? 'procedure' : 'function', isCompiled = ['c', 'internal'].includes(item.language), types = item.types ?? [], title = names.title(item);
  const own = types.filter(([mode]) => mode !== 't').map(([mode, type]) => ({ o: 'out ', b: 'inout ' }[mode] ?? '') + type).join(', '), taken = types.filter(([mode]) => mode !== 't' && mode !== 'o').map(([, type]) => type).join(', ');
  const returned = word === 'procedure' ? '' : /^TABLE\(/u.test(item.result) ? `\n    returns ${item.result}` : ` returns ${item.result}`;
  const lines = [...(word === 'procedure' ? [] : [item.kind === 'w' && 'window', { i: 'immutable', s: 'stable' }[item.change], item.strict && 'strict']), item.definer && 'security definer',
    ...(word === 'procedure' ? [] : [item.leakproof && 'leakproof', { s: 'parallel safe', r: 'parallel restricted' }[item.parallel], (item.cost !== 100 || isCompiled) && `cost ${item.cost}`, item.many && item.rows !== 1000 && `rows ${item.rows}`, isNamed(item.support) && `support ${item.support}`]),
    ...(item.settings ?? []).map(setting), item.transforms?.length && `transform ${item.transforms.map(type => `for type ${type}`).join(', ')}`, `language ${names.label(item.language)}`].filter(Boolean);
  const body = item.body ? `\n${item.body.trim()}` : item.language === 'c' ? `\nas ${literal(item.library ?? '')}, ${literal(item.source)}` : `\nas\n${dollars(item.source)}`;
  return `create ${word} ${title}(${item.given})${returned}\n${lines.map(line => DEFINITION + line).join('\n')}${body};\n` + commentOn(word, `${title}(${taken})`, item.comment) + ownerOf(word, `${title}(${own})`, item.owner, names);
}

/** A sequence follows the column that it counts, and so the table has to be there. */
function ownedText(item, names) {
  const [schema, table, column] = item.column ?? [];
  return column === undefined ? '' : `\nalter sequence ${names.title(item)} owned by ${names.other(item.schema, schema, table)}.${names.label(column)};\n`;
}
function sequence(item, names, { isAlone = true } = {}) {
  const title = names.title(item), isDown = BigInt(item.step) < 0n, most = LARGEST[item.type] ?? LARGEST.bigint, min = isDown ? -most - 1n : 1n, max = isDown ? -1n : most;
  const lines = [item.type !== 'bigint' && `as ${item.type}`, item.start !== (isDown ? item.max : item.min) && `start with ${item.start}`, BigInt(item.min) !== min && `minvalue ${item.min}`, item.step !== '1' && `increment by ${item.step}`,
    BigInt(item.max) !== max && `maxvalue ${item.max}`, item.cache !== '1' && `cache ${item.cache}`, item.cycled && 'cycle'].filter(Boolean);
  return `create ${item.persistence === 'u' ? 'unlogged ' : ''}sequence ${title}${lines.map(line => `\n${DEFINITION}${line}`).join('')};\n` + commentOn('sequence', title, item.comment) + ownerOf('sequence', title, item.owner, names) + (isAlone ? ownedText(item, names) : '');
}

function type(item, names) {
  const title = names.title(item), collate = name => name ? ` collate ${plainCollation(name)}` : '', end = (what = 'type') => commentOn('type', title, item.comment) + ownerOf(what, title, item.owner, names);
  if (item.kind === 'e') return `create type ${title} as enum (${(item.labels ?? []).map(literal).join(', ')});\n` + end();
  if (item.kind === 'd') {
    const below = [item.initial != null && `default ${item.initial}`, ...(item.checks ?? []).map(([name, text]) => `constraint ${names.label(name)} ${text.replace(/^CHECK\b/u, 'check')}`)].filter(Boolean);
    // The first constraint stands beside the default.
    const lines = item.initial != null && below.length > 1 ? [`${below[0]} ${below[1]}`, ...below.slice(2)] : below;
    return `create domain ${title} as ${shortType(item.base)}${collate(item.collation)}${item.required ? ' not null' : ''}${lines.map(line => `\n${DEFINITION}${line}`).join('')};\n` + end('domain');
  }
  if (item.kind === 'c') {
    const fields = item.fields ?? [], widest = Math.max(0, ...fields.map(([name]) => names.label(name).length));
    return `create type ${title} as\n(${fields.map(([name, own, collation]) => `\n${DEFINITION}${names.label(name).padEnd(widest)} ${shortType(own)}${collate(collation)}`).join(',')}\n);\n` + commentOn('type', title, item.comment) +
      fields.map(([name, , , comment]) => commentOn('column', `${title}.${names.label(name)}`, comment)).join('') + ownerOf('type', title, item.owner, names);
  }
  if (item.kind === 'r' && item.range) {
    const { subtype, opclass, collation, canonical, diff, many } = item.range, usual = item.name.includes('range') ? item.name.replace('range', 'multirange') : `${item.name}_multirange`;
    const lines = [`subtype = ${shortType(subtype)}`, opclass && `subtype_opclass = ${plainCollation(opclass)}`, collation && `collation = ${plainCollation(collation)}`, isNamed(canonical) && `canonical = ${canonical}`, isNamed(diff) && `subtype_diff = ${diff}`,
      many && many !== usual && `multirange_type_name = ${names.label(many)}`].filter(Boolean);
    return `create type ${title} as range\n(\n${lines.map(line => DEFINITION + line).join(',\n')}\n);\n` + end();
  }
  throw Error(`Rocketbrain does not write the definition of ${item.name}, which is a base type of an extension.`);
}

const EVENTS = [[4, 'insert'], [8, 'delete'], [16, 'update'], [32, 'truncate']];
function trigger(item, names) {
  const table = names.other(item.schema, item.schema, item.table), own = names.label(item.name), kind = Number(item.when), when = kind & 64 ? 'instead of' : kind & 2 ? 'before' : 'after';
  // The condition names both rows, so that the server tells it only inside of its own statement. It writes the words around it in capitals.
  const [, condition, given] = /^CREATE [^]*? FOR EACH (?:ROW|STATEMENT)(?: WHEN \(([^]*)\))? EXECUTE (?:FUNCTION|PROCEDURE) [^]*?(\([^]*\))$/u.exec(item.text) ?? []; if (given === undefined) throw Error(`The server gives no definition of the trigger ${item.name}.`);
  const seen = [item.old && `old table ${names.label(item.old)}`, item.new && `new table ${names.label(item.new)}`].filter(Boolean).join(' '), [schema, call] = item.call;
  const lines = [`${DEFINITION}${when} ${EVENTS.filter(([bit]) => kind & bit).map(([, word]) => word).join(' or ')}`, item.columns?.length && `${DEFINITION}${DEFINITION}of ${item.columns.map(names.label).join(', ')}`, `${DEFINITION}on ${table}`,
    item.from && `${DEFINITION}from ${names.other(item.schema, ...item.from)}`, item.deferrable && `${DEFINITION}deferrable${item.deferred ? ' initially deferred' : ''}`, seen && `${DEFINITION}referencing ${seen}`, kind & 1 && `${DEFINITION}for each row`,
    condition !== undefined && `${DEFINITION}when (${condition})`, `execute procedure ${names.other(item.schema, schema, call)}${given}`].filter(Boolean);
  const state = { D: 'disable', R: 'enable replica', A: 'enable always' }[item.enabled];
  return `create ${item.isConstraint ? 'constraint ' : ''}trigger ${own}\n${lines.join('\n')};\n` + commentOn('trigger', `${own} on ${table}`, item.comment) + (state ? `\nalter table ${table} ${state} trigger ${own};\n` : '');
}

/**
 * The query of a view with its clauses at the beginning of their lines. Blanks between the words are all that changes; where that is not sure, as in a text that goes over lines, it stays as the server wrote it.
 */
function queryText(source) {
  const own = source.trimEnd().replace(/;$/u, ''), plain = own.replace(/^ /u, ''); if (!/^ SELECT /u.test(own)) return plain;
  const text = own.split('\n').map((line, at) => at === 0 ? line.slice(1) : /^ {4}\S/u.test(line) ? `   ${line}` : line.replace(/^ {1,3}(?=(?:FROM|WHERE|GROUP BY|HAVING|WINDOW|ORDER BY|LIMIT|OFFSET|FETCH|FOR|SELECT|UNION|INTERSECT|EXCEPT)\b)/u, '')).join('\n');
  const written = sql => objectScript(sql, { dialect: 'postgresql' })?.tokens.map(token => sql.slice(token.start, token.end)).join('\n');
  return written(text) === written(own) && written(own) !== undefined ? text : plain;
}
function view(item, names) {
  const title = names.title(item), columns = item.columns ?? [], options = (item.options ?? []).filter(option => !option.startsWith('check_option=')), check = item.options?.find(option => option.startsWith('check_option='))?.slice(13);
  return `create view ${title}${columns.length ? `(${columns.map(([name]) => names.label(name)).join(', ')})` : ''}${options.length ? ` with (${options.join(', ')})` : ''} as\n${queryText(item.source)}${check ? `\nwith ${check} check option` : ''};\n` + commentOn('view', title, item.comment) +
    columns.map(([name, comment, initial]) => commentOn('column', `${title}.${names.label(name)}`, comment) + (initial == null ? '' : `\nalter table ${title}\n${DEFINITION}alter column ${names.label(name)} set default ${initial};\n`)).join('') + (item.owner ? `\nalter table ${title}\n${DEFINITION}owner to ${names.label(item.owner)};\n` : '');
}

const WRITE = { routines: routine, sequences: sequence, types: type, triggers: trigger, views: view };
/** An object that has a text of its own on the server gets no heading, as in the original. */
const isWritten = (kind, item) => kind === 'views' || kind === 'routines' && item.kind !== 'a' && item.language !== 'internal';

/** The text of an object and where its name stands in it: { text, at }. */
function definitionOf(kind, item, { naming, qualified = false, heading = false, ...options } = {}) {
  const names = writerOf(naming, qualified), body = WRITE[kind](item, names, options), head = heading && !isWritten(kind, item) ? HEADER : '', name = names.label(item.name);
  const from = /^create (?:unlogged |constraint )?\w+ /u.exec(body)[0].length;
  return { text: `${head}${body}\n`, at: head.length + body.indexOf(name, from) };
}

// Reading.

const SCHEMA = 'n.nspname::text = ';
const WHERE = {
  // PostgreSQL's driver adds the number of the routine to its name, which tells apart two of one name.
  routines: ({ name, specific }) => { const [, oid] = /_(\d+)$/u.exec(specific ?? '') ?? []; return `p.proname::text = ${literal(name)}${oid ? ` and p.oid = ${oid}` : ''}`; },
  sequences: ({ name }) => `c.relname::text = ${literal(name)}`,
  views: ({ name }) => `c.relname::text = ${literal(name)}`,
  triggers: ({ name, table }) => `c.relname::text = ${literal(table)}${name === undefined ? '' : ` and g.tgname::text = ${literal(name)}`}`,
  // The multirange type is made with its range type and has no definition of its own.
  types: ({ name }, version) => version >= 140000 ? `(t.typname::text = ${literal(name)} or t.oid = (select r.rngtypid from ${P}pg_range r join ${P}pg_type m on m.oid = r.rngmultitypid join ${P}pg_namespace mn on mn.oid = m.typnamespace where m.typname::text = ${literal(name)} and mn.nspname = n.nspname))` : `t.typname::text = ${literal(name)}`,
};
// What the tree lists as types: an extension may bring base types, which only it can make.
const LISTED = { routines: '', sequences: '', triggers: '', views: '', types: " and (t.typtype in ('d', 'e', 'r') or t.typtype = 'c' and tc.relkind = 'c')" };

const versionOf = async query => Number((await query(SQL.version)).rows[0]?.[0]), OLDEST = 100000;
/** The objects of a kind for which `where(version)` holds. `query(sql)` answers { rows }. */
async function readWhere(query, kind, where) {
  const version = await versionOf(query); if (!(version >= OLDEST)) throw Error('These definitions need PostgreSQL 10 or later.');
  const { rows } = await query(SQL[kind](where(version), version));
  return rows.map(([text]) => JSON.parse(text));
}
/** The objects of a kind in a schema, or those that `what` names: { name, specific, table }. */
const readObjects = (query, kind, schema, what) => readWhere(query, kind, version => `${SCHEMA}${literal(schema)}${LISTED[kind]}${what ? ` and ${WHERE[kind](what, version)}` : ''}`);
/** The name that the server gives to the sequence of a serial column. */
const serialName = (table, column) => `${table}_${column}_seq`;
/**
 * The objects of a kind for a script: in the order in which they were made, as one may need another, and the aggregates after the functions that they call. Without those that something else makes: an
 * identity or serial column its sequence, a range type its functions, and an extension, whose names are put into `extensions`.
 */
function scriptObjects(kind, objects, extensions) {
  const isAggregate = item => Number(kind === 'routines' && item.kind === 'a'), before = (one, other) => { const by = BigInt(one.oid) - BigInt(other.oid); return by < 0n ? -1 : Number(by > 0n); };
  return objects.filter(item => {
    if (item.extension) { extensions.add(item.extension); return false; }
    return !(kind === 'routines' && item.made) && !(kind === 'sequences' && item.column && (item.column[3] === 'i' || serialName(item.column[1], item.column[2]) === item.name));
  }).sort((one, other) => isAggregate(one) - isAggregate(other) || before(one, other));
}
/** What a script of a schema has beside its tables and views: { before, among: [{ name, text }], behind(table), after }, or undefined for a server whose catalog is not read here. */
async function readSchemaParts(query, schema, { extensions = new Set(), ...options } = {}) {
  if (!(await versionOf(query) >= OLDEST)) return undefined;
  const lists = {}; for (const kind of ['sequences', 'types', 'routines']) lists[kind] = scriptObjects(kind, await readObjects(query, kind, schema), extensions);
  const written = kind => lists[kind].map(item => ({ name: item.name, text: definitionOf(kind, item, { ...options, isAlone: false }).text })), textOf = kind => written(kind).map(({ text }) => text).join(''), names = writerOf(options.naming, options.qualified);
  return { before: textOf('sequences') + textOf('types'), among: written('routines'), after: '', behind: table => lists.sequences.filter(item => item.column?.[1] === table).map(item => ownedText(item, names).trimStart() + '\n').join('') };
}

/** The statement that gives a sequence to the column it belongs to, which has to be there by then. */
const sequenceOwner = (item, { naming, qualified = false } = {}) => item.column ? `${ownedText(item, writerOf(naming, qualified)).trimStart()}\n` : '';

module.exports = { SQL, definitionOf, sequenceOwner, readObjects, readSchemaParts, readWhere, scriptObjects, serialName, writerOf };
