'use strict';

const { isBuiltIn, takes } = require('./types-arguments');
const { unwrapped } = require('./types-insert');

// Inspections of calls: whether a function or procedure takes the arguments it is given, and how they are written.

const isNamed = item => item.kind === 'argument' && Boolean(item.name), placeOf = item => item.kind === 'argument' && !item.isOutput ? item.value : item;
/** The calls of a text: { node, name: token, parts, items }, with EXEC of SQL Server. What a trigger of PostgreSQL gives its function goes into TG_ARGV, not into parameters. */
function* callsOf(model) {
  for (const node of model.all('call', 'execute')) {
    if (node.kind === 'execute') { if (node.target?.parts) yield { node, parts: node.target.parts, name: node.target.parts.at(-1), items: node.arguments ?? [] }; continue; }
    if (node.parts && !node.of && !node.opaque && node.parent?.kind !== 'create-trigger') yield { node, parts: node.parts, name: node.parts.at(-1), items: node.items ?? [] };
  }
}
/** The routines that a call can mean, all forms of them: those that the text makes and those of the catalog, whose parameters nobody knows. */
function routinesFor(model, { node, parts, name }) {
  // What another database or server has under the same name is not known: other.dbo.p. In Oracle three names are those of a schema, a package and a routine.
  if (parts.length > 2 && model.dialect !== 'oracle') return []; const before = parts.length > 1 ? model.key(parts.at(-2)) : undefined, usual = model.schema.defaultSchema;
  return model.schema.routinesNamed(name).filter(({ origin, node: made, schemaKey }) => {
    if (origin !== 'file') return before === undefined || schemaKey === undefined || schemaKey === before;
    if (!made.isLocal) { const { parts: own } = made.target, schema = own.length > 1 ? model.key(own.at(-2)) : usual; return schema === (before ?? usual); }
    // One of a package is called by its name alone only inside; one of a block is not known outside.
    if (made.parent?.kind !== 'package') return before === undefined && made.parent.start <= node.start && node.end <= made.parent.end;
    const key = around => model.key(around.target.parts.at(-1)), own = key(made.parent); if (parts.length > 2 && (made.parent.target.parts.length < 2 || model.key(made.parent.target.parts.at(-2)) !== model.key(parts[0]))) return false; if (before !== undefined) return before === own; const around = model.ancestor(node, 'package'); return Boolean(around) && key(around) === own;
  });
}
/** Whether a call can also mean a function of PostgreSQL itself: a routine with the same name stands beside it, lpad(text, int) beside lpad(text, int, text). */
const isAlsoBuiltIn = (model, { parts, name }, count) => model.isPostgres && parts.length === 1 && isBuiltIn(model.dialect, name.value.toUpperCase()) && takes(model.dialect, name.value.toUpperCase(), count);
/** Whether a routine takes these arguments. */
function fits(model, { node: made, what }, items) {
  if (!made.parameters) return true; const all = made.parameters.filter(item => !(model.isPostgres && item.mode === 'OUT' && what === 'FUNCTION')), isOpen = all.at(-1)?.mode === 'VARIADIC', given = new Set(); let isAfterName = false;
  for (const [index, item] of items.entries()) {
    if (!isNamed(item)) { if (isAfterName) return false; const at = isOpen ? Math.min(index, all.length - 1) : index; if (at >= all.length) return false; given.add(all[at]); continue; }
    isAfterName = true; const found = all.find(one => one.name && model.same(one.name, item.name)); if (!found || given.has(found)) return false; given.add(found);
  }
  return all.every(item => item.value || given.has(item));
}

// ---- The arguments themselves

const SqlSignatureInspection = {
  check({ model, dialect, report }) {
    for (const call of callsOf(model)) {
      const { node, name, parts, items } = call, routines = routinesFor(model, call);
      if (routines.length) {
        if (dialect === 'sqlite' || dialect === 'h2') continue; if (routines.some(item => item.origin !== 'file' || fits(model, item, items)) || isAlsoBuiltIn(model, call, items.length)) continue;
        report(name, `${name.value} does not take ${items.length === 1 ? 'this argument' : items.length ? 'these arguments' : 'a call without arguments'}.`, { shown: 'unknown' }); continue;
      }
      if (node.kind === 'execute' || parts.length > 1 && !(model.isPostgres && parts.length === 2 && parts[0].value.toLowerCase() === 'pg_catalog') || model.isPostgres && name.quoted && name.value !== name.value.toLowerCase() || node.star || node.within || items.some(isNamed)) continue;
      if (dialect === 'oracle' && model.variable(node, model.key(name))) continue; const isRead = isPlain(model, node, items); if (!isRead && !(model.isMysql && name.upper === 'EXTRACT')) continue; const isWrong = isRead && !takes(dialect, name.value.toUpperCase(), items.length);
      if (isWrong || isWrongUnit(model, name.value.toUpperCase(), items)) report(name, isWrong ? `${name.value} does not take ${items.length || 'a call without'} argument${items.length === 1 ? '' : 's'}.` : `${name.value} does not take ${['unit', 'name', 'string', 'variable'].includes(items[0].kind) && model.dialect === 'sqlserver' || items[0].kind === 'unit' ? model.textOf(items[0]) : 'arguments of this kind'}.`, { shown: 'unknown' });
    }
  }
};
/** Whether there is nothing but commas between the arguments. TRIM (BOTH 'x' FROM y) and others have a form of their own, which the reader knows. */
function isPlain(model, node, items) {
  if (!items.length) return true; const between = (from, to) => { let words = ''; for (let at = from; at < to;) { const comment = model.comments.find(item => item.start <= at && at < item.end); if (comment) { at = comment.end; continue; } words += model.text[at++]; } return words.trim(); };
  if (!/^\((?:\s*(?:DISTINCT|ALL|UNIQUE))?$/iu.test(between(node.parts.at(-1).end, items[0].start))) return false; for (let at = 1; at < items.length; at++) if (between(items[at - 1].end, items[at].start) !== ',') return false;
  return Boolean(node.order || node.separator) || between(items.at(-1).end, Math.min(items.at(-1).end + 200, node.end)).startsWith(')');
}
const PARTS_OF_SERVER = new Set(('YEAR YY YYYY QUARTER QQ Q MONTH MM M DAYOFYEAR DY Y DAY DD D WEEK WK WW WEEKDAY DW W HOUR HH MINUTE MI N SECOND SS S MILLISECOND MS MICROSECOND MCS NANOSECOND NS TZOFFSET TZ ISO_WEEK ISOWK ISOWW').split(' '));
const UNITS_OF_MYSQL = /^(?:SQL_TSI_)?(?:MICROSECOND|SECOND|MINUTE|HOUR|DAY|WEEK|MONTH|QUARTER|YEAR)$/u, PAIRS_OF_MYSQL = /^(?:SECOND_MICROSECOND|MINUTE_(?:MICROSECOND|SECOND)|HOUR_(?:MICROSECOND|SECOND|MINUTE)|DAY_(?:MICROSECOND|SECOND|MINUTE|HOUR)|YEAR_MONTH)$/u;
/** Whether the word for days, hours and so on is none, INTERVAL is missing, or a value stands where MySQL wants a column or a word. */
function isWrongUnit(model, name, items) {
  const word = items[0]?.kind === 'unit' ? items[0].token.upper : items[0]?.kind === 'name' && items[0].parts.length === 1 ? items[0].parts[0].upper : ''; if (model.dialect === 'sqlserver') return /^DATE(?:ADD|DIFF|DIFF_BIG|PART|NAME|TRUNC|_BUCKET)$/u.test(name) && !PARTS_OF_SERVER.has(word);
  return model.isMysql && (/^TIMESTAMP(?:ADD|DIFF)$/u.test(name) && !UNITS_OF_MYSQL.test(word) || name === 'EXTRACT' && !UNITS_OF_MYSQL.test(word) && !PAIRS_OF_MYSQL.test(word) || /^DATE_(?:ADD|SUB)$/u.test(name) && unwrapped(items[1]).kind !== 'interval' ||
    (name === 'DEFAULT' || name === 'VALUES') && items[0].kind !== 'name' || name === 'GET_FORMAT' && !/^(?:DATE|TIME|DATETIME|TIMESTAMP)$/u.test(word));
}

const SqlCallNotationInspection = {
  dialects: ['postgresql', 'oracle'],
  check({ model, report }) {
    for (const { items } of callsOf(model)) { let isAfterName = false; for (const item of items) if (isNamed(item)) isAfterName = true; else if (isAfterName) report(placeOf(item), 'Behind an argument with a name each other one needs its name, too.'); }
  }
};

const SqlNamedArgumentsInspection = {
  dialects: ['postgresql', 'oracle', 'sqlserver'],
  check({ model, report }) {
    // The functions of the database itself have no names for their parameters, or none that anybody uses. Inside a call of one of those, or of an unknown one, the original says nothing.
    // Those of the catalog are without their parameters. Only in PostgreSQL these may have no names.
    const isNameable = item => item.parameters ? item.parameters.every(one => one.name) : !model.isPostgres; const found = new Map(); for (const call of callsOf(model)) { const routines = routinesFor(model, call); found.set(call.node, routines.some(isNameable) && !(isAlsoBuiltIn(model, call, call.items.length) && !routines.some(item => fits(model, item, call.items)))); } const isOwn = node => found.get(node) === true;
    for (const { node, name, items } of callsOf(model)) {
      if (!isOwn(node) || items.every(isNamed)) continue; let around = node.parent; while (around && (around.kind !== 'call' && around.kind !== 'execute' || isOwn(around))) around = around.parent; if (around) continue;
      for (const item of items) if (!isNamed(item)) report(placeOf(item), `Write the name of the parameter of ${name.value} before this argument.`);
    }
  }
};

// ---- ISNULL

const MsBuiltinInspection = {
  dialects: ['sqlserver'],
  check({ model, report }) {
    for (const node of model.all('call')) {
      if (node.of || node.parts?.length !== 1 || node.parts[0].upper !== 'ISNULL' && node.parts[0].value.toUpperCase() !== 'ISNULL' || node.items.length !== 2) continue; const [most, given] = [mostOf(model, node.items[0]), mostOf(model, node.items[1], true)];
      if (most !== undefined && given > most) report(node, `ISNULL gives what its first argument is, a text of up to ${most} character${most === 1 ? '' : 's'}. What is longer in the second argument is cut off.`);
    }
  }
};
/** How many characters a text can have, undefined where nothing tells it. isSecond: of the second argument the original looks only at columns, variables, casts and a few functions of them. */
function mostOf(model, given, isSecond) {
  const node = unwrapped(given), all = items => { const found = items.map(item => unwrapped(item).kind === 'null' ? 0 : mostOf(model, item)); return found.includes(undefined) ? undefined : found; }, longest = items => { const found = all(items); return found && Math.max(...found); };
  switch (node.kind) {
    case 'name': case 'variable': case 'cast': return mostOfNamed(model, node, isSecond); case 'string': return isSecond ? undefined : node.token.value.length; case 'collate': return isSecond ? undefined : mostOf(model, node.value);
    case 'binary': return isSecond || node.operator !== '+' ? undefined : all([node.left, node.right])?.reduce((sum, count) => sum + count, 0); case 'case': return isSecond ? undefined : longest([...node.branches.map(branch => branch.then), ...node.otherwise ? [node.otherwise] : []]);
    case 'subquery': { const { columns, isOpen } = model.columnsOf(node.query), { expression } = columns[0] ?? {}; return isSecond || isOpen || columns.length !== 1 || !expression ? undefined : mostOf(model, expression); }
    case 'call': break; default: return undefined;
  }
  if (node.of || node.parts.length !== 1 || !node.items.length) return undefined; const { items } = node, { upper } = node.parts[0], first = () => mostOf(model, items[0], isSecond); if (upper === 'ISNULL' || upper === 'NULLIF') return first(); if (upper === 'COALESCE') return isSecond ? first() : longest(items);
  if (isSecond) return undefined; if (/^(?:UPPER|LOWER|LTRIM|RTRIM|TRIM|REVERSE|MIN|MAX)$/u.test(upper) && items.length === 1) return first(); if (upper === 'IIF') return longest(items.slice(1)); if (upper === 'CONCAT') return all(items)?.reduce((sum, count) => sum + count, 0);
  const last = items.at(-1); if (!((upper === 'LEFT' || upper === 'RIGHT') && items.length === 2 || upper === 'SUBSTRING' && items.length === 3) || last.kind !== 'number') return undefined; const count = Number(last.token.value); return Math.min(count, first() ?? count);
}
const busy = new Set();
function mostOfNamed(model, node, isSecond) {
  // A query can name itself.
  const { column } = node.kind === 'name' ? model.resolve(node) : {}; if (column?.expression) { if (busy.has(column)) return undefined; busy.add(column); try { return mostOf(model, column.expression, isSecond); } finally { busy.delete(column); } }
  // SYSNAME is nvarchar(128). Without a number a column and a variable have one character, a cast has thirty.
  const type = model.typeOf(node); if (!type?.isText) return undefined; if (type.name === 'SYSNAME') return isSecond ? undefined : 128; return type.length === 'max' ? Infinity : type.length ?? (/^N?(?:VAR)?CHAR$/u.test(type.name) ? node.kind === 'cast' ? 30 : 1 : undefined);
}

module.exports = { MsBuiltinInspection, SqlCallNotationInspection, SqlNamedArgumentsInspection, SqlSignatureInspection };
