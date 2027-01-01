'use strict';

// Routines, aggregates, sequences, types, synonyms and triggers of Derby. Its system tables have the parts of them, and no comments. Not observed in the original.

const { limitsOf, lines, literal, named, namesIn, rowsOf, sequenceLines, whole } = require('./shared');

const inSchema = (alias, schema) => ` join SYS.SYSSCHEMAS s on s.SCHEMAID = ${alias}.SCHEMAID where s.SCHEMANAME = ${literal(schema)}`;
/** The aliases of a kind: routines, aggregates, types and synonyms all stand in one table. */
const aliases = (query, schema, kinds, what) => rowsOf(query, `select a.ALIAS, a.ALIASTYPE, a.JAVACLASSNAME, cast(a.ALIASINFO as varchar(32672)) from SYS.SYSALIASES a${inSchema('a', schema)} and a.ALIASTYPE in (${kinds.map(literal).join(', ')})${named('a.ALIAS', what)} order by a.ALIAS`);

/** What Derby tells of a routine: the method, with the types of its arguments where it was written with them, then the parameters and all else. */
function routineParts(info) {
  // The parameters begin at the bracket that a name in quotation marks, a mode or the closing bracket follows.
  const at = /\((?=\)|"|(?:IN|OUT|INOUT) ")(?![^"]*\)\()/u.exec(info)?.index; if (at === undefined) return undefined;
  let depth = 0, end = at; for (let isQuoted = false; end < info.length; end++) { const sign = info[end]; if (sign === '"') isQuoted = !isQuoted; else if (!isQuoted && sign === '(') depth++; else if (!isQuoted && sign === ')' && --depth === 0) break; }
  return { method: info.slice(0, at), given: info.slice(at + 1, end), rest: info.slice(end + 1).trim().replace(/ {2,}/gu, ' ') };
}
/** The words of a statement with the names in it as this data source writes them. */
const plainNames = (text, names, own) => text.replace(/(?:("(?:[^"]|"")*")\.)?("(?:[^"]|"")*")/gu, (_all, schema, name) => { const [plain] = namesIn(name), [other] = namesIn(schema); return other === undefined ? names.label(plain) : names.other(own, other, plain); });

const EVENTS = { I: 'insert', U: 'update', D: 'delete' };
const read = {
  async sequences(query, schema, what) {
    return (await rowsOf(query, `select q.SEQUENCENAME, cast(q.SEQUENCEDATATYPE as varchar(100)), q.STARTVALUE, q.MINIMUMVALUE, q.MAXIMUMVALUE, q.INCREMENT, q.CYCLEOPTION from SYS.SYSSEQUENCES q${inSchema('q', schema)}${named('q.SEQUENCENAME', what)} order by q.SEQUENCENAME`))
      .map(([name, type, start, min, max, step, cycled]) => ({ schema, name, type: type.replace(/ NOT NULL$/u, ''), start, min, max, step, cycled: cycled === 'Y' }));
  },
  async types(query, schema, what) { return (await aliases(query, schema, ['A'], what)).map(([name, , source]) => ({ schema, name, source })); },
  async synonyms(query, schema, what) { return (await aliases(query, schema, ['S'], what)).map(([name, , , info]) => { const [targetSchema, target] = namesIn(info); return { schema, name, target: { schema: targetSchema, name: target } }; }); },
  async routines(query, schema, what) {
    return (await aliases(query, schema, ['F', 'P', 'G'], what)).map(([name, kind, source, info]) => {
      const parts = kind === 'G' ? { rest: info } : routineParts(info);
      return { schema, name, kind: { F: 'function', P: 'procedure', G: 'derby aggregate' }[kind], source, ...parts, ...(!parts && { untold: `Rocketbrain does not know the form of the routine ${name}.` }) };
    });
  },
  async triggers(query, schema, what) {
    const table = what?.table === undefined ? '' : ` and t.TABLENAME = ${literal(what.table)}`, ask = condition => rowsOf(query, `select g.TRIGGERNAME, g.EVENT, g.FIRINGTIME, g.TYPE, g.STATE, cast(g.REFERENCEDCOLUMNS as varchar(1000)), g.TRIGGERDEFINITION, g.REFERENCINGOLD, g.REFERENCINGNEW, g.OLDREFERENCINGNAME, g.NEWREFERENCINGNAME, t.TABLENAME, ts.SCHEMANAME, g.TABLEID, ${condition}` +
      ` from SYS.SYSTRIGGERS g join SYS.SYSTABLES t on t.TABLEID = g.TABLEID join SYS.SYSSCHEMAS ts on ts.SCHEMAID = t.SCHEMAID${inSchema('g', schema)}${named('g.TRIGGERNAME', what)}${table} order by g.CREATIONTIMESTAMP`);
    // The conditions came with 10.11.
    const rows = await ask('g.WHENCLAUSETEXT').catch(() => ask('cast(null as varchar(1))')), numbers = new Map();
    for (const id of new Set(rows.filter(row => /\d/u.test(row[5] ?? '')).map(row => row[13]))) numbers.set(id, new Map((await rowsOf(query, `select c.COLUMNNUMBER, c.COLUMNNAME from SYS.SYSCOLUMNS c where c.REFERENCEID = ${literal(id)}`)).map(([number, column]) => [String(number), column])));
    return rows.map(([name, event, time, kind, state, columns, statement, hasOld, hasNew, old, now, owner, ownerSchema, id, condition]) => ({ schema, name, table: owner, tableSchema: ownerSchema, event: EVENTS[event], isBefore: time === 'B', isEach: kind === 'R', isOff: state === 'D', statement, condition,
      columns: event === 'U' ? [...(columns ?? '').matchAll(/\d+/gu)].map(([number]) => numbers.get(id)?.get(number)).filter(Boolean) : [], old: /^true$/iu.test(hasOld) ? old : undefined, now: /^true$/iu.test(hasNew) ? now : undefined }));
  }
};

const write = {
  sequences(item, names) {
    const [min, max] = limitsOf(item.type) ?? [];
    return [`create sequence ${names.title(item)}${lines(sequenceLines(item, { type: 'INTEGER', min, max, start: whole(whole(item.step) < 0n ? item.max : item.min) }))};`];
  },
  types: (item, names) => [`create type ${names.title(item)} external name ${literal(item.source)} language java;`],
  synonyms: (item, names) => [`create synonym ${names.title(item)} for ${names.other(item.schema, item.target.schema, item.target.name)};`],
  routines(item, names) {
    const title = names.title(item), rest = plainNames(item.rest, names, item.schema); if (item.kind === 'derby aggregate') return [`create derby aggregate ${title} ${rest}\n    external name ${literal(item.source)};`];
    const [, returned, more] = /^(RETURNS [^]*? )?(LANGUAGE JAVA\b[^]*)$/u.exec(rest) ?? [undefined, undefined, rest];
    return [`create ${item.kind} ${title}(${plainNames(item.given, names, item.schema).trim().replace(/,(?=\S)/gu, ', ')})${lines([returned?.trim(), more, `external name ${literal(`${item.source}.${item.method}`)}`])};`];
  },
  triggers(item, names) {
    const word = item.isEach ? '' : ' table', seen = [item.old && `old${word} as ${names.label(item.old)}`, item.now && `new${word} as ${names.label(item.now)}`].filter(Boolean).join(' ');
    return [`create trigger ${names.title(item)}${lines([`${item.isBefore ? 'no cascade before' : 'after'} ${item.event}${item.columns.length ? ` of ${item.columns.map(names.label).join(', ')}` : ''}`, `on ${names.other(item.schema, item.tableSchema, item.table)}`, seen && `referencing ${seen}`, `for each ${item.isEach ? 'row' : 'statement'}`,
      item.condition && `when (${item.condition})`])}\n${item.statement.trim()};`];
  }
};

// Derby has no IF EXISTS, and takes these only with RESTRICT.
const drop = { routines: item => ({ word: item.kind, ...(item.kind === 'derby aggregate' && { behind: 'restrict' }) }), sequences: () => ({ word: 'sequence', behind: 'restrict' }), types: () => ({ word: 'type', behind: 'restrict' }), synonyms: () => ({ word: 'synonym' }), triggers: () => ({ word: 'trigger' }) };
const rename = { synonyms: (item, names, to) => [`drop synonym ${names.title(item)};`, ...write.synonyms({ ...item, name: to }, names)] };

/** The names and the queries of the views of a schema, for Find Usages. */
const views = (query, schema) => rowsOf(query, `select t.TABLENAME, cast(v.VIEWDEFINITION as varchar(32672)) from SYS.SYSVIEWS v join SYS.SYSTABLES t on t.TABLEID = v.TABLEID${inSchema('t', schema)} order by t.TABLENAME`);

module.exports = { dialect: 'derby', views, read, write, drop, rename, script: { before: ['sequences', 'types', 'routines'], after: ['triggers', 'synonyms'] }, isWritten: () => false };
