'use strict';

// What an SQL text consists of, for the File Structure popup, the Structure window and the way from routine to routine. The rows are those
// of DataGrip 2026.3 as far as they were seen there; docs/desktop-04970-sql-structure.md names what was seen and what is our own choice.

const { dialectOf, parseScript, parseSteps } = require('./syntax');

/**
 * An entry: { name, type, icon, group, start, end, at, until, children }. type is the gray text behind the name; group is that of its statement:
 * ddl, dml, select or other; start and end enclose all of it, at and until its name. icon is one of
 * package, package-body, function, procedure, variable, return, type, cursor, exception, table, view, column, key, index, trigger, event, schema, sql-object, statement.
 */
const entry = (icon, name, span, named, type = '', children = []) => ({ name, type, icon, group: 'ddl', start: span.start, end: span.end, at: named.start, until: named.end, children });

const NAMED = new Set(['word', 'name', 'variable', 'parameter', 'string']);
const upperAt = (tokens, at) => tokens[at]?.kind === 'word' ? tokens[at].upper : '';
const isSign = (token, value) => token?.kind === 'symbol' && token.value === value;
const oneLine = text => text.replace(/\s+/gu, ' ').trim();
/** A piece of the source as it stands there, on one line and without its comments. */
function written(read, start, end) {
  const { comments } = read; let text = '', at = start, low = 0, high = comments.length; while (low < high) { const middle = low + high >> 1; if (comments[middle].start < start) low = middle + 1; else high = middle; }
  for (; low < comments.length && comments[low].start < end; low++) { const comment = comments[low]; if (comment.start < at) continue; text += `${read.text.slice(at, comment.start)} `; at = comment.end; }
  return oneLine(text + read.text.slice(at, end));
}

/**
 * The text of a statement as its row shows it: on one line, and a long one with ... before its last three letters. The three long
 * statements of several lines that were seen in full ended after 40, 38 and 38 letters: 42 fit, and a line break takes the place of three.
 * Of one on a single line 45 letters were seen and it went on behind the edge of the window, so there 47 stand before the dots.
 */
function shortened(text) {
  const parts = text.trim().split(/(\s+)/u), pieces = [];
  for (const part of parts) { if (/^\s/u.test(part)) pieces.push([' ', /[\r\n]/u.test(part) ? 3 : 1]); else for (const letter of part) pieces.push([letter, 1]); if (pieces.length > 400) break; }
  const room = pieces.slice(0, 47).some(([, width]) => width === 3) ? 42 : 47;
  if (pieces.reduce((sum, [, width]) => sum + width, 0) <= room + 6) return pieces.map(([letter]) => letter).join('');
  let width = 0, head = ''; for (const [letter, own] of pieces) { if ((width += own) > room) break; head += letter; }
  return `${head}...${[...text.trim().slice(-12).replace(/\s+/gu, ' ')].slice(-3).join('')}`;
}

// ---- From the trees of the reader

const pathOf = target => target.parts.filter(part => NAMED.has(part.kind)).map(part => part.value).join('.');
const lastOf = target => target.parts?.findLast(part => NAMED.has(part.kind)) ?? target;
const nameOf = node => node.value ?? node.name?.value ?? '';

class Builder {
  constructor(read) { this.read = read; }
  typeOf(type) { return type ? written(this.read, type.start, type.end) : ''; }
  named(icon, node, type = '', children = []) { return entry(icon, nameOf(node.name), node, node.name, type, children); }
  target(icon, node, children = [], name = pathOf(node.target)) { return entry(icon, name, node, lastOf(node.target), '', children); }

  columns(node) {
    const keys = new Set(node.constraints?.filter(item => item.word === 'PRIMARY KEY').flatMap(item => item.columns ?? []).map(column => lastOf(column).value?.toLowerCase()));
    return node.columns.map(column => this.named(keys.has(nameOf(column.name).toLowerCase()) || column.constraints?.some(item => item.word === 'PRIMARY KEY') ? 'key' : 'column', column, this.typeOf(column.type)));
  }
  /** price_of(number): number, and below a function what it returns. */
  routine(node) {
    if (node.what === 'EVENT') return this.target('event', node);
    const isFunction = node.what === 'FUNCTION', list = node.parameters.filter(item => item.kind === 'parameter-definition').map(item => this.typeOf(item.type) || nameOf(item.name));
    const { returns, returnsTable } = node, type = returns ? this.typeOf(returns) : returnsTable ? 'table' : '', children = [];
    if (isFunction && returns) { const word = this.wordBefore(returns); children.push(entry('return', `${word ? word.value : 'return'} ${type}`, { start: word?.start ?? returns.start, end: returns.end }, word ?? returns, type)); }
    return this.target(isFunction ? 'function' : 'procedure', node, children, `${pathOf(node.target)}(${list.join(', ')})${isFunction && type ? `: ${type}` : ''}`);
  }
  /** The number of the first token that starts at a place of the text or behind it. */
  tokenAt(offset) { const { tokens } = this.read; let low = 0, high = tokens.length; while (low < high) { const middle = low + high >> 1; if (tokens[middle].start < offset) low = middle + 1; else high = middle; } return low; }
  /** The RETURN or RETURNS that stands before a type. */
  wordBefore(node) {
    const found = this.read.tokens[this.tokenAt(node.start) - 1]; return found?.kind === 'word' && found.upper.startsWith('RETURN') ? found : undefined;
  }
  fields(list = []) { return list.map(field => this.named('column', field, this.typeOf(field.type))); }
  declaration(node) {
    switch (node.kind) {
      case 'variable-definition': return this.named('variable', node, this.typeOf(node.type));
      // A collection was shown with "unknown" for its type.
      case 'type-definition': return this.named('type', node, node.what === 'SUBTYPE' ? this.typeOf(node.base) : ['TABLE', 'VARRAY'].includes(node.what) ? 'unknown' : '', this.fields(node.fields));
      case 'cursor-definition': return this.named('cursor', node);
      case 'exception-definition': return this.named('exception', node);
      case 'create-routine': return this.routine(node);
      default: return undefined;
    }
  }
  /** rest: from and to of the tokens that belong to a package although its tree ends before them. */
  definition(node, rest) {
    switch (node.kind) {
      case 'package': return this.target(node.isBody ? 'package-body' : 'package', node, [...node.declarations.flatMap(item => item.kind === 'unknown' ? membersIn(this.read, this.tokenAt(item.start), this.tokenAt(item.end)) : this.declaration(item) ?? []),
        ...rest ? membersIn(this.read, ...rest) : []]);
      case 'create-table': return this.target('table', node, this.columns(node));
      case 'create-view': return this.target('view', node, (node.columns ?? []).filter(column => NAMED.has(column.kind)).map(column => entry('column', column.value, column, column)));
      case 'create-index': return node.name ? this.target('index', { ...node, target: node.name }) : undefined;
      case 'create-trigger': return this.target('trigger', node);
      case 'create-routine': return this.routine(node);
      case 'create-type': return this.target('type', node, [...this.fields(node.fields), ...node.table ? this.columns(node.table) : [], ...(node.members ?? []).map(item => this.declaration(item)).filter(Boolean)].sort((a, b) => a.start - b.start));
      default: return undefined;
    }
  }
}

const GROUP_OF = { query: 'select', insert: 'dml', 'insert-all': 'dml', update: 'dml', delete: 'dml', merge: 'dml', 'load-data': 'dml', 'alter-table': 'ddl', drop: 'ddl', truncate: 'ddl', rename: 'ddl' };

// ---- From the words, where a statement is not finished or not known

const GROUP_BY_WORD = { SELECT: 'select', WITH: 'select', VALUES: 'select', TABLE: 'select', FROM: 'select', INSERT: 'dml', UPDATE: 'dml', DELETE: 'dml', MERGE: 'dml', REPLACE: 'dml', UPSERT: 'dml', LOAD: 'dml',
  CREATE: 'ddl', RECREATE: 'ddl', ALTER: 'ddl', DROP: 'ddl', TRUNCATE: 'ddl', RENAME: 'ddl', COMMENT: 'ddl' };
/** The group of a statement by its first word: ALTER SESSION changes no definition, and LOAD is a word for data only before DATA and XML. */
const groupAt = (tokens, at) => {
  const word = upperAt(tokens, at), next = upperAt(tokens, at + 1);
  return word === 'ALTER' && ['SESSION', 'SYSTEM'].includes(next) || word === 'LOAD' && !['DATA', 'XML'].includes(next) ? 'other' : GROUP_BY_WORD[word] ?? 'other';
};
const OBJECT_ICONS = { TABLE: 'table', VIEW: 'view', INDEX: 'index', PROCEDURE: 'procedure', PROC: 'procedure', FUNCTION: 'function', TRIGGER: 'trigger', EVENT: 'event', PACKAGE: 'package', TYPE: 'type', SCHEMA: 'schema', DATABASE: 'schema',
  SEQUENCE: 'sql-object', SYNONYM: 'sql-object', DOMAIN: 'type', MACRO: 'function', DICTIONARY: 'table' };
// What may stand between CREATE and the kind of an object. Behind any other word another thing is made, whatever follows: CREATE EXTENSION a SCHEMA b makes no schema.
const BEFORE_KIND = new Set(('OR REPLACE ALTER REFRESH GLOBAL LOCAL PUBLIC PRIVATE SHARED TEMP TEMPORARY UNLOGGED VOLATILE TRANSIENT PERSISTENT MEMORY CACHED LINKED TEXT COLUMN ROW SET MULTISET UNIQUE FULLTEXT SPATIAL BITMAP MULTIVALUE CLUSTERED ' +
  'NONCLUSTERED COLUMNSTORE PRIMARY XML JSON VECTOR HYBRID ASC ASCENDING DESC DESCENDING MATERIALIZED RECURSIVE LIVE WINDOW SECURE EDITIONABLE NONEDITIONABLE EDITIONING NO FORCE NOFORCE EXTERNAL WEB READABLE WRITABLE VIRTUAL FOREIGN DEFINER INVOKER ' +
  'ALGORITHM SQL SECURITY CONSTRAINT AGGREGATE SHARDED DUPLICATED IMMUTABLE BLOCKCHAIN DYNAMIC ICEBERG STREAMING SNAPSHOT').split(' '));
// In SQL Server these words after the kind make another thing of it: CREATE XML SCHEMA COLLECTION, CREATE EVENT SESSION.
const PARTS_OF_SERVER = { SCHEMA: ['COLLECTION'], DATABASE: ['AUDIT', 'SCOPED', 'ENCRYPTION'], EVENT: ['SESSION', 'NOTIFICATION'] };
// Where no reader of a dialect knows packages, CREATE PACKAGE is no definition, as in the original under a dialect without them.
const PACKAGE_DIALECTS = new Set(['oracle', 'mysql', 'mariadb']);
const NOT_COLUMN = new Set(['PRIMARY', 'KEY', 'UNIQUE', 'INDEX', 'FOREIGN', 'CONSTRAINT', 'CHECK', 'FULLTEXT', 'SPATIAL', 'PERIOD', 'LIKE', 'EXCLUDE']);
const AFTER_TYPE = new Set(['NOT', 'NULL', 'DEFAULT', 'PRIMARY', 'UNIQUE', 'KEY', 'CONSTRAINT', 'CHECK', 'REFERENCES', 'COLLATE', 'GENERATED', 'AS', 'COMMENT', 'AUTO_INCREMENT', 'AUTOINCREMENT', 'IDENTITY', 'ON']);
const AFTER_PARAMETER = new Set([...AFTER_TYPE, 'RETURN', 'RETURNS', 'IS']);
const HEAD_ENDS = new Set(['IS', 'AS', 'BEGIN', 'LANGUAGE', 'DETERMINISTIC', 'RETURN', 'RETURNS', 'NOT', 'READS', 'MODIFIES', 'CONTAINS', 'SQL', 'PIPELINED', 'WITH', 'IMMUTABLE', 'STABLE', 'VOLATILE', 'STRICT', 'COMMENT', 'PARALLEL_ENABLE', 'RESULT_CACHE']);

/** The kind and the name behind CREATE: { icon, name, at, until, next }, next being the token behind the name. Nothing where another word stands in the way. */
function headOf(tokens, dialect) {
  let at = 1; for (let depth = 0; at < tokens.length && at < 40; at++) {
    const token = tokens[at], isNamedBehind = word => upperAt(tokens, at + 1) === word && NAMED.has(tokens[at + 2]?.kind); if (isSign(token, '(')) depth++; else if (isSign(token, ')')) depth--; if (isSign(token, ';')) return undefined;
    if (depth || token.kind !== 'word' || isSign(tokens[at - 1], '=') || isSign(tokens[at + 1], '=')) continue;
    if (!Object.hasOwn(OBJECT_ICONS, token.upper)) { if (BEFORE_KIND.has(token.upper)) continue; return undefined; }
    // An event trigger of PostgreSQL and a table function of BigQuery are named behind the second word, and a link of Oracle is no database.
    if (token.upper === 'EVENT' && isNamedBehind('TRIGGER') || token.upper === 'TABLE' && isNamedBehind('FUNCTION')) continue;
    if (token.upper === 'VIEW' && upperAt(tokens, at + 1) === 'LOG' && upperAt(tokens, at + 2) === 'ON' || dialect === 'sqlserver' && PARTS_OF_SERVER[token.upper]?.some(isNamedBehind)) return undefined;
    let icon = OBJECT_ICONS[token.upper]; if (dialect === 'oracle' && token.upper === 'DATABASE' && isNamedBehind('LINK')) { icon = 'sql-object'; at++; }
    at++; if (upperAt(tokens, at) === 'BODY' && ['PACKAGE', 'TYPE'].includes(token.upper)) { if (icon === 'package') icon = 'package-body'; at++; }
    if (upperAt(tokens, at) === 'CONCURRENTLY') at++;
    if (upperAt(tokens, at) === 'IF') { at++; if (upperAt(tokens, at) === 'NOT') at++; if (upperAt(tokens, at) === 'EXISTS') at++; }
    if (token.upper === 'SCHEMA' && upperAt(tokens, at) === 'AUTHORIZATION' && NAMED.has(tokens[at + 1]?.kind)) at++;
    // PostgreSQL names an index itself: create index on lot (id).
    if (token.upper === 'INDEX' && upperAt(tokens, at) === 'ON') return { icon, name: '', next: at };
    const parts = []; for (; NAMED.has(tokens[at]?.kind); at++) { parts.push(tokens[at]); if (!isSign(tokens[at + 1], '.')) { at++; break; } at++; }
    if (upperAt(tokens, at) === 'ON' && upperAt(tokens, at + 1) === 'CLUSTER' && !isSign(tokens[at + 2], '(')) at += 3;
    return { icon, name: parts.map(part => part.value).join('.'), at: parts.at(-1)?.start, until: parts.at(-1)?.end, next: at };
  }
  return undefined;
}
/** What stands between the commas of a parenthesis: lists of tokens, and the number of the token behind it. One that stays open ends before a semicolon or the next routine. */
function piecesIn(tokens, open) {
  const pieces = []; let own = [], depth = 0, at = open;
  for (; at < tokens.length; at++) {
    const token = tokens[at]; if (isSign(token, ';') || ['PROCEDURE', 'FUNCTION'].includes(upperAt(tokens, at))) break; if (isSign(token, '(') && depth++ === 0) continue; if (isSign(token, ')') && --depth === 0) { at++; break; }
    if (depth === 1 && isSign(token, ',')) { if (own.length) pieces.push(own); own = []; } else own.push(token);
  }
  if (own.length) pieces.push(own); return { pieces, next: at };
}
/** The tokens of a type at the beginning of a list: up to a word that cannot belong to it. */
const typeIn = (tokens, stops) => { let depth = 0; const end = tokens.findIndex((token, at) => { if (isSign(token, '(')) depth++; else if (isSign(token, ')')) depth--; return !depth && at > 0 && (token.kind === 'word' && stops.has(token.upper) || isSign(token, ';') || isSign(token, ':=') || isSign(token, '=')); }); return end < 0 ? tokens : tokens.slice(0, end); };
const spanOf = tokens => ({ start: tokens[0].start, end: tokens.at(-1).end });

/** The row of a routine whose name is the token at `at`; what follows it up to the body is read as far as it can be. */
function routineIn(read, tokens, icon, { name, at, until, next }, start, end) {
  const text = list => list.length ? written(read, list[0].start, list.at(-1).end) : '', list = []; let after = next;
  if (isSign(tokens[after], '(')) {
    const { pieces, next: behind } = piecesIn(tokens, after); after = behind;
    for (let own of pieces) {
      const isMode = token => token?.kind === 'word' && ['IN', 'OUT', 'INOUT', 'VARIADIC'].includes(token.upper);
      while (own.length > 1 && isMode(own[0])) own = own.slice(1); const parameter = own[0]; own = own.slice(1); while (own.length > 1 && (isMode(own[0]) || upperAt(own, 0) === 'NOCOPY')) own = own.slice(1);
      list.push(text(own.length ? typeIn(own, AFTER_PARAMETER) : [parameter]));
    }
  }
  const children = []; let type = '';
  if (icon === 'function') for (let seen = 0; seen < 12 && tokens[after] && !isSign(tokens[after], ';'); seen++, after++) {
    if (!['RETURN', 'RETURNS'].includes(upperAt(tokens, after))) { if (['IS', 'AS', 'BEGIN'].includes(upperAt(tokens, after))) break; continue; }
    const own = typeIn(tokens.slice(after + 1, after + 40), HEAD_ENDS); type = text(own);
    if (type) children.push(entry('return', `${tokens[after].value} ${type}`, { start: tokens[after].start, end: own.at(-1).end }, tokens[after], type)); break;
  }
  return entry(icon, `${name}(${list.join(', ')})${type ? `: ${type}` : ''}`, { start, end }, { start: at, end: until }, '', children);
}
/** What is declared before the first routine: max_rows constant number := 10; */
function valuesIn(read, tokens) {
  const found = []; for (let at = 0, end; at < tokens.length; at = end + 1) {
    end = tokens.findIndex((token, index) => index >= at && isSign(token, ';')); if (end < 0) end = tokens.length;
    const own = tokens.slice(at, end), isType = ['TYPE', 'SUBTYPE'].includes(upperAt(own, 0)), name = own[isType ? 1 : 0]; if (own.length < 2 || !NAMED.has(name?.kind) || !isType && !NAMED.has(own[1].kind)) continue;
    const type = isType ? [] : typeIn(own.slice(upperAt(own, 1) === 'CONSTANT' ? 2 : 1), AFTER_TYPE);
    found.push(entry(isType ? 'type' : 'variable', name.value, spanOf(own), name, type.length ? written(read, type[0].start, type.at(-1).end) : isType && ['TABLE', 'VARRAY', 'VARYING'].includes(upperAt(own, 3)) ? 'unknown' : ''));
  }
  return found;
}
/** What is declared among the tokens from one number to another, in the order of the text: a package, or a part of it, that is not understood. */
function membersIn(read, from, to) {
  const tokens = read.tokens.slice(from, to), found = [], places = [];
  for (let at = 0; at < tokens.length; at++) {
    if (!['PROCEDURE', 'FUNCTION'].includes(upperAt(tokens, at)) || !NAMED.has(tokens[at + 1]?.kind)) continue;
    const name = tokens[at + 1]; places.push(at); found.push(routineIn(read, tokens, tokens[at].upper.toLowerCase(), { name: name.value, at: name.start, until: name.end, next: at + 2 }, tokens[at].start, name.end));
  }
  // Each goes on to the next one, so that the row at the caret is found.
  found.forEach((item, index) => { item.end = tokens[(places[index + 1] ?? tokens.length) - 1].end; }); return [...valuesIn(read, tokens.slice(0, places[0])), ...found];
}

function unfinished(read, statement) {
  const tokens = read.tokens.slice(statement.from, statement.to), first = tokens.find(token => !isSign(token, '(')); if (!first) return undefined;
  let word = first.kind === 'word' ? first.upper : '', group = groupAt(tokens, tokens.indexOf(first));
  if (word === 'WITH') { let depth = 0; const verb = tokens.find(token => { if (isSign(token, '(')) depth++; else if (isSign(token, ')')) depth--; return !depth && token.kind === 'word' && token !== first && ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(token.upper); }); if (verb) group = GROUP_BY_WORD[verb.upper]; }
  const text = shortened(read.text.slice(statement.start, statement.end)), made = entry('statement', text, statement, first); made.group = group;
  if (word === 'RECREATE') word = 'CREATE'; const head = word === 'CREATE' ? headOf(tokens, read.dialect) : undefined; if (!head) return made;
  if (head.icon.startsWith('package') && !PACKAGE_DIALECTS.has(read.dialect)) { made.group = 'other'; return made; }
  // Without a name the row shows the text, with the sign of what is made: create table.
  if (!head.name) { made.icon = head.icon; return made; }
  if (['function', 'procedure'].includes(head.icon)) return routineIn(read, tokens, head.icon, head, statement.start, statement.end);
  let children = []; if (head.icon.startsWith('package')) { const is = tokens.findIndex((token, at) => at >= head.next && ['IS', 'AS'].includes(token.upper)); if (is > 0) children = membersIn(read, statement.from + is + 1, statement.to); }
  else if (head.icon === 'table' && isSign(tokens[head.next], '(')) {
    const { pieces } = piecesIn(tokens, head.next), of = own => own.slice(1);
    children = pieces.filter(own => NAMED.has(own[0].kind) && !NOT_COLUMN.has(upperAt(own, 0))).map(own => {
      const type = own.length > 1 && !AFTER_TYPE.has(upperAt(own, 1)) ? typeIn(of(own), AFTER_TYPE) : [];
      return entry(own.some((token, at) => upperAt(own, at) === 'PRIMARY') ? 'key' : 'column', own[0].value, spanOf(own), own[0], type.length ? written(read, type[0].start, type.at(-1).end) : '');
    });
  }
  return entry(head.icon, head.name, statement, { start: head.at, end: head.until }, '', children);
}

// ---- All of it

const within = (item, start, end) => {
  item.start = Math.max(start, Math.min(item.start, item.at)); item.end = Math.min(end, Math.max(item.end, item.until)); for (const child of item.children) { child.group = item.group; within(child, item.start, item.end); } return item;
};
function entryOf(read, statement, builder) {
  const { tree } = statement; let made;
  if (tree) {
    made = builder.definition(tree, statement.rest);
    if (!made && !(['other', 'create-index'].includes(tree.kind) && upperAt(read.tokens, statement.from).endsWith('CREATE'))) {
      const group = GROUP_OF[tree.kind] ?? (tree.kind === 'other' ? groupAt(read.tokens, statement.from) : 'other');
      // The common table expressions of a statement stand below it, with the columns they name.
      const parts = (tree.with?.items ?? []).filter(item => item.name).map(item => builder.named('view', item, '', (item.columns ?? []).filter(column => NAMED.has((column.name ?? column).kind)).map(column => entry('column', nameOf(column.name ?? column), column, column.name ?? column))));
      made = entry('statement', shortened(read.text.slice(statement.start, statement.end)), statement, read.tokens[statement.from], '', parts); made.group = group;
    }
  }
  made ??= unfinished(read, statement); if (!made) return undefined; made.start = statement.start; made.end = statement.end; return within(made, statement.start, statement.end);
}
/**
 * Where a package is not finished its semicolons seem to end statements. It goes on to the slash behind it, or to the next CREATE.
 * Answers the number of the statement behind it.
 */
function wholePackage(read, index) {
  const { statements, tokens } = read, own = statements[index], { tree } = own; if (tree && !(tree.kind === 'package' && tree.declarations.some(item => item.kind === 'unknown')) || upperAt(tokens, own.from) !== 'CREATE' || !PACKAGE_DIALECTS.has(read.dialect)) return index + 1;
  if (!headOf(tokens.slice(own.from, Math.min(own.to, own.from + 40)), read.dialect)?.icon.startsWith('package')) return index + 1;
  let next = index + 1, last = own; for (; next < statements.length; next++) {
    const { from } = statements[next]; if (upperAt(tokens, from) === 'CREATE') break; let isApart = false; for (let at = last.to; at < from && !isApart; at++) isApart = tokens[at].kind === 'end';
    if (isApart) break; last = statements[next];
  }
  if (last !== own) { own.rest = [own.to, last.to]; own.to = last.to; own.end = last.end; } return next;
}
/** Text behind a quote that nothing closes cannot be told from the quoted text, so only what stands before it is read. */
const beforeOpen = read => { const quoted = read.tokens.at(-1), comment = read.comments.at(-1); return read.text.slice(0, Math.max(comment?.end >= read.text.length ? comment.start : -1, quoted?.end >= read.text.length ? quoted.start : -1, 0)); };

/** The rows of COPY ... FROM STDIN in a dump of PostgreSQL, up to the line \. behind them, are no SQL: blanks stand in their place, so that a quote in them does not take the statements behind it. */
function withoutCopied(text) {
  const starts = /\bfrom\s+stdin\b[^;\n]*;[ \t]*\r?\n/giu, ends = /^\\\.[ \t]*$/gmu; let result = '', at = 0;
  for (let start; (start = starts.exec(text));) {
    ends.lastIndex = starts.lastIndex; const end = ends.exec(text); if (!end) break;
    result += text.slice(at, starts.lastIndex) + text.slice(starts.lastIndex, ends.lastIndex).replace(/[^\r\n]/g, ' '); at = starts.lastIndex = ends.lastIndex;
  }
  return result + text.slice(at);
}

/** SET TERM ^ ; of the scripts of Firebird: the sign that it names ends the statements up to the next one. A semicolon takes its place, and the line itself is no statement of the server. */
function withoutTerms(text) {
  const lines = [...text.matchAll(/^[ \t]*set[ \t]+term[ \t]+([^\s\w]+?)[ \t]*([^\s\w]+)[ \t]*$/gimu)]; let result = '', at = 0, sign = ';';
  const passed = to => { const part = text.slice(at, to); return sign === ';' ? part : part.replaceAll(sign, ';'.padEnd(sign.length)); };
  for (const { 0: line, 1: next, index } of lines) { result += passed(index) + ' '.repeat(line.length); at = index + line.length; sign = next; }
  return result + passed(text.length);
}

/** The statements of a text as entries. options: { dialect, ansiQuotes } of the reader. */
function sqlStructure(text, options) { const steps = structureSteps(text, options); for (;;) { const { done, value } = steps.next(); if (done) return value; } }
/** The same with a pause behind each statement: a generator that gives the entries at its end. */
function* structureSteps(text, options = {}) {
  const dialect = dialectOf(options.dialect); if (['postgresql', 'cockroach', 'generic'].includes(dialect)) text = withoutCopied(text); else if (dialect === 'firebird') text = withoutTerms(text);
  let read = yield* parseSteps(text, options); if (read.open) { read = parseScript(beforeOpen(read), options); if (read.open) return []; }
  const builder = new Builder(read), entries = [];
  for (let at = 0; at < read.statements.length;) {
    const statement = read.statements[at]; at = wholePackage(read, at);
    if (statement.start < statement.end) { const made = entryOf(read, statement, builder); if (made) entries.push(made); } yield;
  }
  return entries;
}

/** The entries of the groups that are shown: { ddl, dml, select, other }. */
const ofGroups = (entries, shown) => entries.filter(item => shown[item.group]);

/**
 * The entry at the caret: the innermost one around it, and in it the part whose text begins last before the caret or first behind it. In the
 * original the caret in the parameters of a function chose the row below it, "return number".
 */
function entryAt(entries, offset) {
  let found, among = entries;
  for (;;) {
    const inside = among.findLast(item => item.start <= offset && offset <= item.end); if (!inside) break;
    found = inside; among = inside.children;
  }
  if (!found) return entries.findLast(item => item.start <= offset) ?? entries[0];
  return ['function', 'procedure'].includes(found.icon) && offset < (found.children[0]?.start ?? -1) && offset > found.until ? found.children[0] : found;
}

/** The routines of all statements and packages, one after the other. */
const routinesOf = entries => entries.flatMap(item => ['function', 'procedure'].includes(item.icon) ? [item] : routinesOf(item.children));
function adjacentRoutine(entries, offset, direction) {
  const routines = routinesOf(entries); return direction < 0 ? routines.findLast(item => item.at < offset) : routines.find(item => item.at > offset);
}

module.exports = { adjacentRoutine, entryAt, ofGroups, routinesOf, shortened, sqlStructure, structureSteps };
