'use strict';

// What a definition that was changed in its tab needs on the server: the statements of the Object Migration window for the views, functions and procedures of PostgreSQL and the views,
// routines and triggers of MySQL and MariaDB. Which change needs which statement was observed in DataGrip 2026.3; docs/desktop-05700-edit-definitions.md tells what is Rocketbrain's own.

const { objectScript } = require('./sql-object-scope');
const { definitionOf } = require('./postgresql-definitions');

const KINDS = { VIEW: 'view', FUNCTION: 'function', PROCEDURE: 'procedure', TRIGGER: 'trigger' };
const CHANGED = 'This object was changed on the server after the definition was read. Refresh the definition and review your changes again.';
const upper = token => token?.kind === 'word' ? token.upper : undefined;
const isSymbol = (token, value) => token?.kind === 'symbol' && token.value === value;

/** The statements of a text: { text, tokens }, with a text for each token as it was written. */
function statementsOf(sql, { dialect, settings }) {
  if (typeof sql !== 'string' || sql.includes('\0') || !sql.isWellFormed()) throw Error('This text cannot be sent to the server.');
  const text = sql.replaceAll('\r\n', '\n'), script = objectScript(text, { dialect, sqlMode: String(settings?.sql_mode ?? '').split(',') });
  if (!script) throw Error('A definition of more than 256 KiB cannot be submitted here.');
  if (script.open) throw Error('A quotation mark, a comment or a block of this text is not closed.');
  return script.statements.filter(({ from, to }) => to > from).map(({ start, end, from, to }) => ({ text: text.slice(start, end), tokens: script.tokens.slice(from, to).map(token => ({ ...token, start: token.start - start, end: token.end - start, text: text.slice(token.start, token.end) })) }));
}
/** What a server reads of some tokens: neither blanks nor comments, and words in any case. */
const wordsOf = tokens => tokens.map(token => token.kind === 'word' ? token.value.toLowerCase() : token.text).join('\n');
const isSame = (one, other) => wordsOf(one.tokens) === wordsOf(other.tokens);

/** The place behind the bracket that opens at `at`. */
function behindBracket(tokens, at) {
  for (let depth = 0, place = at; place < tokens.length; place++) {
    if (isSymbol(tokens[place], '(')) depth++; else if (isSymbol(tokens[place], ')') && --depth === 0) return place + 1;
  }
  throw Error('A bracket of this definition is not closed.');
}
/** Tokens between commas that stand outside of brackets. */
function parted(tokens) {
  const parts = [[]]; let depth = 0;
  for (const token of tokens) {
    if (isSymbol(token, '(') || isSymbol(token, '[')) depth++; else if (isSymbol(token, ')') || isSymbol(token, ']')) depth--;
    if (!depth && isSymbol(token, ',')) parts.push([]); else parts.at(-1).push(token);
  }
  return parts.filter(part => part.length);
}
/** A name that begins at `at`: { name, schema, start, end, own, next }, where start and end are places of the text, `own` is where the last part begins, and `next` the token behind it. */
function nameAt(tokens, at, fold) {
  const valueOf = token => token.kind === 'word' ? fold(token.value) : token.value, isName = token => token?.kind === 'word' || token?.kind === 'name';
  if (!isName(tokens[at])) return undefined;
  let last = at; while (isSymbol(tokens[last + 1], '.') && isName(tokens[last + 2])) last += 2;
  return { name: valueOf(tokens[last]), schema: last > at ? valueOf(tokens[last - 2]) : undefined, parts: (last - at) / 2 + 1, start: tokens[at].start, own: tokens[last].start, end: tokens[last].end, next: last + 1 };
}
const foldOf = ({ dialect }) => dialect === 'postgresql' ? word => word.toLowerCase() : word => word;

/** What a CREATE statement of the text says of its object. */
function creationOf(statement, base) {
  const { tokens, text } = statement, own = `Keep one CREATE ${base.kind.toUpperCase()} statement in this text.`;
  if (upper(tokens[0]) !== 'CREATE') throw Error(own);
  let at = upper(tokens[1]) === 'OR' && upper(tokens[2]) === 'REPLACE' ? 3 : 1; const rest = tokens[at]?.start;
  // Between them MySQL has its algorithm, definer and security. PostgreSQL's TEMPORARY and RECURSIVE would make another object.
  if (base.dialect !== 'postgresql') while (at < tokens.length && !Object.hasOwn(KINDS, upper(tokens[at]) ?? '')) at++;
  const kind = KINDS[upper(tokens[at])], named = kind === base.kind && nameAt(tokens, at + 1, foldOf(base));
  if (!named) throw Error(own);
  if (named.parts > 2 || named.schema !== undefined && named.schema !== base.schema) throw Error(`Keep this ${base.kind} in the schema ${base.schema}.`);
  return { ...named, statement, rest: text.slice(rest), before: text.slice(rest, named.start), title: text.slice(named.start, named.end), body: text.slice(named.end), behind: tokens.slice(named.next) };
}
/** The CREATE of a text and what follows it. */
function read(text, base) {
  const [main, ...others] = statementsOf(text, base), allowed = base.dialect === 'postgresql' ? ['COMMENT', 'ALTER', 'GRANT', 'REVOKE'] : ['GRANT', 'REVOKE'];
  if (!main) throw Error(`Keep one CREATE ${base.kind.toUpperCase()} statement in this text.`);
  for (const { tokens } of others) if (!allowed.includes(upper(tokens[0]))) throw Error(`Only ${allowed.join(', ').replace(/, (?=\w+$)/u, ' and ')} statements can follow the definition here. Run others in a query console.`);
  return { create: creationOf(main, base), others };
}

// PostgreSQL.

const TWO_WORDS = { DOUBLE: ['PRECISION'], CHARACTER: ['VARYING'], CHAR: ['VARYING'], NCHAR: ['VARYING'], BIT: ['VARYING'], NATIONAL: ['CHARACTER', 'CHAR'], TIMESTAMP: ['WITH', 'WITHOUT'], TIME: ['WITH', 'WITHOUT'], INTERVAL: ['YEAR', 'MONTH', 'DAY', 'HOUR', 'MINUTE', 'SECOND'], SETOF: undefined };
const MODES = new Set(['IN', 'OUT', 'INOUT', 'VARIADIC']), CLAUSES = new Set(['LANGUAGE', 'TRANSFORM', 'WINDOW', 'IMMUTABLE', 'STABLE', 'VOLATILE', 'NOT', 'LEAKPROOF', 'CALLED', 'RETURNS', 'STRICT', 'EXTERNAL', 'SECURITY', 'PARALLEL', 'COST', 'ROWS', 'SUPPORT', 'SET', 'AS', 'RETURN', 'BEGIN']);
/** An argument: { mode, type, words, initial }, where `words` is what the server holds an argument to and `type` its text. */
function argument(tokens) {
  const until = tokens.findIndex(token => upper(token) === 'DEFAULT' || token.text === '=' || token.text === ':='), own = until < 0 ? tokens : tokens.slice(0, until);
  let mode = 'in', left = own;
  const take = at => { mode = left[at].value.toLowerCase(); left = left.toSpliced(at, 1); };
  if (MODES.has(upper(left[0])) && left.length > 1) take(0); else if (MODES.has(upper(left[1])) && left.length > 2) take(1);
  // The standard also has IN OUT for INOUT.
  if (mode === 'in' && upper(left[0]) === 'OUT' && left.length > 1) { mode = 'inout'; left = left.slice(1); }
  const [first, second] = left, starts = second && (second.kind === 'word' || second.kind === 'name') && !(first.kind === 'word' && Object.hasOwn(TWO_WORDS, first.upper) && (!TWO_WORDS[first.upper] || TWO_WORDS[first.upper].includes(upper(second))));
  const type = starts ? left.slice(1) : left;
  return { mode, words: `${mode} ${wordsOf(left)}`, type: spaced(type), initial: until < 0 ? undefined : wordsOf(tokens.slice(until + 1)) };
}
/** Tokens with the blanks between them, each of which is one. */
const spaced = tokens => tokens.map((token, at) => (at && token.start > tokens[at - 1].end ? ' ' : '') + token.text).join('');
function routineOf(create) {
  const { behind } = create; if (!isSymbol(behind[0], '(')) throw Error('The brackets for the arguments are missing.');
  const close = behindBracket(behind, 0), list = parted(behind.slice(1, close - 1)).map(argument);
  let returns = '';
  if (upper(behind[close]) === 'RETURNS' && upper(behind[close + 1]) !== 'NULL') {
    let end = close + 1, depth = 0; for (; end < behind.length && (depth || !CLAUSES.has(upper(behind[end]) ?? '')); end++) if (isSymbol(behind[end], '(')) depth++; else if (isSymbol(behind[end], ')')) depth--;
    returns = wordsOf(behind.slice(close + 1, end));
  }
  return { returns, list, own: list.map(({ mode, type }) => (mode === 'out' || mode === 'inout' ? `${mode} ` : '') + type).join(', '), taken: list.filter(({ mode }) => mode !== 'out').map(({ type }) => type).join(', ') };
}
/** Whether CREATE OR REPLACE FUNCTION takes the new one: neither the arguments nor the result differ, and no argument lost its default. */
const isReplaceable = (before, after) => before.returns === after.returns && before.list.length === after.list.length && before.list.every((one, at) => one.words === after.list[at].words && (one.initial === undefined || after.list[at].initial !== undefined));
function viewColumns(create) {
  const { behind } = create; if (!isSymbol(behind[0], '(')) return undefined;
  return parted(behind.slice(1, behindBracket(behind, 0) - 1)).map(([token]) => token.kind === 'word' ? token.value.toLowerCase() : token.value);
}

/** Where the name of the object stands that a statement behind the definition is about, and the column that it names. */
function subjectOf({ tokens }) {
  let at, isColumn = false; const fold = word => word.toLowerCase();
  if (upper(tokens[0]) === 'COMMENT') { at = 3; isColumn = upper(tokens[2]) === 'COLUMN'; }
  else if (upper(tokens[0]) === 'ALTER') { at = 2; if (upper(tokens[at]) === 'IF') at += 2; if (upper(tokens[at]) === 'ONLY') at++; }
  else { at = tokens.findIndex(token => upper(token) === 'ON') + 1; if (!at) return undefined; if (['FUNCTION', 'PROCEDURE', 'ROUTINE', 'TABLE'].includes(upper(tokens[at]))) at++; }
  const named = nameAt(tokens, at, fold); if (!named) return undefined;
  if (!isColumn) {
    const column = upper(tokens[0]) === 'ALTER' && upper(tokens[named.next]) === 'ALTER' ? nameAt(tokens, named.next + (upper(tokens[named.next + 1]) === 'COLUMN' ? 2 : 1), fold)?.name : undefined;
    return { ...named, column };
  }
  // The last part is the column.
  const table = tokens.slice(0, named.next - 2), own = nameAt(table, at, fold); return own && { ...own, column: named.name };
}
const isOwner = ({ tokens }) => upper(tokens[0]) === 'ALTER' && tokens.some((token, at) => upper(token) === 'OWNER' && upper(tokens[at + 1]) === 'TO');

const grantable = is => is ? ' with grant option' : '';
/** The statements that give the rights to a new object that others had on the one before. The server gives everybody the right to call a new routine. */
function postgresqlRights(base, title, columns) {
  const { label } = base.names, who = role => role === null ? 'public' : label(role), list = [];
  if (base.kind !== 'view') {
    if (!base.rights) return [];
    const target = `${base.kind} ${title}`;
    if (!base.rights.some(([, role]) => role === null)) list.push(`revoke all on ${target} from public;`);
    for (const [, role, can] of base.rights) if (role !== null || can) list.push(`grant execute on ${target} to ${who(role)}${grantable(can)};`);
    return list;
  }
  const alike = new Map();
  for (const [right, role, can] of base.rights ?? []) { const key = JSON.stringify([role, can]); alike.set(key, [...alike.get(key) ?? [], right.toLowerCase()]); }
  for (const [key, rights] of alike) { const [role, can] = JSON.parse(key); list.push(`grant ${rights.join(', ')} on ${title} to ${who(role)}${grantable(can)};`); }
  for (const [right, role, can, column] of base.columnRights ?? []) if (!columns || columns.includes(column)) list.push(`grant ${right.toLowerCase()} (${label(column)}) on ${title} to ${who(role)}${grantable(can)};`);
  return list;
}

function postgresqlPlan(base, draft) {
  const old = read(base.text, base), now = read(draft, base), { label } = base.names, isView = base.kind === 'view', prefix = base.prefix ?? '';
  const [before, after] = isView ? [] : [routineOf(old.create), routineOf(now.create)], { name } = now.create, title = prefix + label(name), oldTitle = prefix + label(base.name), renamed = name !== base.name;
  const signed = (own, types) => isView ? own : `${own}(${types})`, list = [], add = (...statements) => { list.push(...statements); };
  const columns = isView ? viewColumns(now.create) : undefined, had = isView ? base.columns : undefined;
  const remade = isView ? Boolean(columns && had.some((column, at) => column !== columns[at])) : !isReplaceable(before, after);
  /** A statement behind the definition for the object as it is then: with its new name and arguments, and with its schema where that has to be told. */
  function pointed(statement) {
    const subject = subjectOf(statement), { tokens, text } = statement; if (!subject || subject.name !== base.name && subject.name !== name || subject.parts > 2 || subject.schema !== undefined && subject.schema !== base.schema) return text;
    const own = subject.schema === undefined ? prefix + label(name) : text.slice(subject.start, subject.own) + label(name); let { end } = subject, types = '';
    if (!isView && isSymbol(tokens[subject.next], '(')) {
      const close = behindBracket(tokens, subject.next), given = wordsOf(tokens.slice(subject.next + 1, close - 1)), known = types => wordsOf(statementsOf(`(${types})`, base)[0].tokens.slice(1, -1));
      if (given === known(before.own) || given === known(before.taken)) { types = `(${upper(tokens[0]) === 'COMMENT' ? after.taken : after.own})`; end = tokens[close - 1].end; }
    }
    return text.slice(0, subject.start) + own + types + text.slice(end);
  }
  const kept = old.others.map(statement => ({ ...statement, now: pointed(statement) })), given = now.others.map(statement => ({ ...statement, now: pointed(statement) }));
  const isKept = (one, among) => among.some(other => isSame(one, other) || one.now === other.now);
  /** The CREATE as it was typed, with the words and the schema that it needs. */
  const created = replaces => `create ${replaces ? 'or replace ' : ''}${now.create.before}${now.create.schema === undefined ? prefix : ''}${now.create.title}${now.create.body};`;
  if (remade) {
    if (renamed && base.rules?.length) throw Error(`Rocketbrain cannot give the rules of ${base.name} to a view of another name. Rename the view first.`);
    add(`drop ${base.kind} ${signed(oldTitle, before?.own)};`, created(false));
    // What the text still tells of a column that the new view does not have.
    const isGone = statement => { const { column } = subjectOf(statement) ?? {}; return Boolean(columns && column) && !columns.includes(column) && old.others.some(other => isSame(other, statement)); };
    const rest = given.filter(statement => !isGone(statement)); add(...rest.filter(statement => !isOwner(statement)).map(statement => `${statement.now};`));
    add(...postgresqlRights(base, signed(title, after?.own), columns));
    for (const item of base.triggers ?? []) add(...statementsOf(definitionOf('triggers', { ...item, table: name }, { naming: base.naming, qualified: Boolean(prefix) }).text, base).map(({ text }) => `${text};`));
    for (const rule of base.rules ?? []) add(rule);
    // Rights are given by the one who owns the object then, so another owner comes last.
    const owner = rest.some(isOwner) ? rest.filter(isOwner) : kept.filter(isOwner); add(...owner.map(statement => `${statement.now};`));
  } else {
    if (renamed) add(isView ? `alter table ${oldTitle}\n    rename to ${label(name)};` : `alter ${base.kind} ${signed(oldTitle, before.own)} rename to ${label(name)};`);
    if (wordsOf(old.create.behind) !== wordsOf(now.create.behind)) add(created(true));
    add(...given.filter(statement => !isKept(statement, kept)).map(statement => `${statement.now};`));
    // A comment that is no longer told is taken away.
    const about = ({ tokens }) => wordsOf(tokens.slice(0, tokens.findLastIndex(token => upper(token) === 'IS')));
    for (const statement of kept) {
      if (upper(statement.tokens[0]) !== 'COMMENT' || isKept(statement, given) || given.some(other => upper(other.tokens[0]) === 'COMMENT' && about(other) === about(statement))) continue;
      add(`${statement.now.slice(0, statement.now.length - statement.text.length + statement.tokens.at(-1).start)}null;`);
    }
  }
  return { statements: list, name };
}

// MySQL and MariaDB.

function mysqlPlan(base, draft) {
  const old = read(base.text, base), now = read(draft, base), { label } = base.names, { name } = now.create, list = [];
  if (base.kind === 'view') {
    if (name !== base.name) list.push(`rename table ${label(base.name)} to ${label(name)};`);
    const about = ({ create }) => wordsOf(create.statement.tokens.filter(token => token.end <= create.start)) + wordsOf(create.behind);
    if (about(old) !== about(now)) list.push(`create or replace ${now.create.rest};`);
  } else {
    // The server keeps the text of a routine and of a trigger as it was typed, with its blanks.
    if (old.create.statement.text !== now.create.statement.text) list.push(`drop ${base.kind} ${label(base.name)};`, made(base, old.create, now.create), ...mysqlRights(base, name));
  }
  list.push(...now.others.filter(statement => !old.others.some(other => isSame(statement, other))).map(({ text }) => `${text};`));
  return { statements: list, name };
}
/** What others may do with a routine goes with it when it is dropped. */
const mysqlRights = ({ kind, names, rights = [] }, name) => rights.map(([what, who, can]) => `grant ${what} on ${kind} ${names.label(name)} to ${who}${grantable(can)};`);
/** The CREATE of a routine or a trigger that was dropped before. A trigger that is made again would run after those that it stood before. */
function made(base, old, now) {
  const text = now.statement.text.replace(/^create\s+or\s+replace\b/iu, 'create'), { behind } = now; if (base.kind !== 'trigger' || base.next === undefined) return `${text};`;
  const eachOf = ({ behind }) => behind.findIndex((token, at) => upper(token) === 'EACH' && upper(behind[at - 1]) === 'FOR' && upper(behind[at + 1]) === 'ROW') + 2, end = eachOf(now), place = behind[end - 1], skipped = now.statement.text.length - text.length;
  if (end < 2 || ['FOLLOWS', 'PRECEDES'].includes(upper(behind[end])) || wordsOf(old.behind.slice(0, eachOf(old))) !== wordsOf(behind.slice(0, end))) return `${text};`;
  return `${text.slice(0, place.end - skipped)}\n    precedes ${base.names.label(base.next)}${text.slice(place.end - skipped)};`;
}
/** The statements that bring back a routine or a trigger of MySQL that was dropped while the new one could not be made. */
function restoring(base) {
  const create = creationOf(statementsOf(base.original, base)[0], base); return [made(base, create, create), ...mysqlRights(base, base.name)];
}

/**
 * The statements that make the object of `base` what `draft` says, and the name that it has then: { statements, preview, name }. `base`: { dialect, kind, schema, name, text, names: { label }, prefix, naming } and,
 * of PostgreSQL, the columns, triggers, rules and rights of the object, or of MySQL its rights and the trigger that runs after it.
 */
function objectMigration(base, draft) {
  const plan = (base.dialect === 'postgresql' ? postgresqlPlan : mysqlPlan)(base, draft);
  return { ...plan, preview: plan.statements.join('\n\n') };
}
/** The statements of the window, which may have been edited there. Those of PostgreSQL are run as one transaction. */
function editedStatements(base, edited) {
  const statements = statementsOf(edited, base); if (!statements.length) throw Error('There is no statement to run.');
  if (base.dialect === 'postgresql' && statements.some(({ tokens }) => ['BEGIN', 'START', 'COMMIT', 'END', 'ROLLBACK', 'ABORT', 'SAVEPOINT', 'RELEASE'].includes(upper(tokens[0])))) throw Error('These statements run in a transaction of their own. Take the transaction statements out.');
  return statements.map(({ text }) => `${text};`);
}
/** The name that the object has behind these statements. */
function nameBehind(base, statements) {
  let { name } = base;
  for (const statement of statements.flatMap(text => statementsOf(text, base))) {
    const { tokens } = statement, first = upper(tokens[0]), to = tokens.findIndex((token, at) => upper(token) === 'TO' && (first === 'RENAME' || upper(tokens[at - 1]) === 'RENAME'));
    if (first === 'CREATE') { try { ({ name } = creationOf(statement, base)); } catch { /* A trigger or a rule of the view. */ } }
    else if (to > 0 && (first === 'RENAME' || subjectOf(statement)?.name === name)) name = nameAt(tokens, to + 1, foldOf(base))?.name ?? name;
  }
  return name;
}

module.exports = { CHANGED, objectMigration, editedStatements, nameBehind, restoring, statementsOf, wordsOf };
