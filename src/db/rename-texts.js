'use strict';

// The texts that name a table, a view, a column or a routine of a PostgreSQL, MySQL or MariaDB server which gets another name (docs/desktop-05800-rename-usages.md): what is changed in them, and how
// the change of a definition is carried over to what the server keeps of it after the rename. Nothing is run here.

const { parseSql } = require('./sql-tree');
const { sqlReferences, usagesIn } = require('./sql-usages');
const { objectScript } = require('./sql-object-scope');
const { sameName } = require('./sql-names');
const { textUsages, UnreadSql } = require('./sqlite-rename-usages');

const ROUTINES = ['procedure', 'function'];

function replaced(text, edits) {
  let result = '', at = 0;
  for (const { start, end, replacement } of [...edits].sort((a, b) => a.start - b.start)) { result += text.slice(at, start) + replacement; at = end; }
  return result + text.slice(at);
}

/** The same object under its new name, as src/db/sql-usages.js names it. */
function renamedTarget(target, name) {
  const { kind, schema, table } = target;
  const key = kind === 'column' ? `column:${schema}\0${table}\0${name}` : ROUTINES.includes(kind) ? `${kind}:${schema}\0${name}` : `table:${schema}\0${name}`;
  return { ...target, name, key: key.toLowerCase() };
}

/** How the names of a text are read once the object has its new name. */
function afterwards(options, target, name) {
  const { lookup, objects } = options, isRoutine = ROUTINES.includes(target.kind), isColumn = target.kind === 'column', made = new Map();
  const under = (parts, value) => [...parts.slice(0, -1), { ...parts.at(-1), value }];
  if (isRoutine) return !objects ? options : { ...options, objects: { ...objects, routine(parts, kind) {
    const own = sameName(parts.at(-1).value, name) && objects.routine(under(parts, target.name), kind); if (own?.key === target.key) return renamedTarget(target, name);
    const found = objects.routine(parts, kind); return found?.key === target.key ? undefined : found;
  } } };
  const isOwn = table => Boolean(table) && sameName(table.schema, target.schema) && sameName(table.name, isColumn ? target.table : target.name);
  // One table is one object: the readers compare them.
  const changed = table => {
    if (!isOwn(table)) return table;
    if (!made.has(table)) made.set(table, isColumn ? { ...table, columns: table.columns.map(column => sameName(column, target.name) ? name : column) } : { ...table, name });
    return made.get(table);
  };
  return !lookup ? options : { ...options, lookup: Object.assign(parts => {
    if (isColumn) return changed(lookup(parts));
    const own = sameName(parts.at(-1).value, name) && lookup(under(parts, target.name)); if (own && isOwn(own)) return changed(own);
    const found = lookup(parts); return isOwn(found) ? undefined : found;
  }, { has: own => sameName(own, name) || lookup.has?.(own) === true }) };
}

/** NEW and OLD of a trigger are rows of its table. */
function rowNames(text, target, { options, table }) {
  if (target.kind !== 'column' || !table || !sameName(table.name, target.table) || !sameName(table.schema, target.schema)) return [];
  const tokens = objectScript(text, options)?.tokens ?? [], found = [];
  for (const [at, token] of tokens.entries()) {
    const owner = tokens[at - 2], dot = tokens[at - 1];
    if (['word', 'name'].includes(token.kind) && sameName(token.value, target.name) && dot?.kind === 'symbol' && dot.value === '.' && ['NEW', 'OLD'].includes(String(owner?.value).toUpperCase()) &&
        !(tokens[at - 3]?.kind === 'symbol' && tokens[at - 3].value === '.')) found.push({ start: token.start, end: token.end });
  }
  return found;
}
function codeOf(text, target, { options, table, parsed = parseSql(text, options) }) {
  // A star stands for the columns, but there is no name in it.
  const found = new Map(usagesIn(text, target, { references: sqlReferences(text, { ...options, parsed }) }).filter(({ start }) => text[start] !== '*').map(hit => [hit.start, hit]));
  for (const hit of rowNames(text, target, { options, table })) if (!found.has(hit.start)) found.set(hit.start, hit);
  return [...found.values()].sort((a, b) => a.start - b.start);
}

/** The words of comments and strings that are the name, also inside the text of a routine between dollar signs: { start, end, type }. */
function wordsOf(text, name, dialect, depth = 0) {
  const parsed = objectScript(text, { dialect }); if (!parsed) throw new UnreadSql('The SQL text exceeds the rename limit.');
  const hits = textUsages(text, name, parsed);
  if (depth < 3) for (const { kind, quote, inside } of parsed.tokens) if (kind === 'string' && quote === '$' && inside) {
    try { hits.push(...wordsOf(text.slice(...inside), name, dialect, depth + 1).map(hit => ({ ...hit, start: hit.start + inside[0], end: hit.end + inside[0] }))); }
    catch (error) { if (!(error instanceof UnreadSql)) throw error; }
  }
  // The comments between dollar signs are among those of the whole text already.
  return [...new Map(hits.map(hit => [hit.start, hit])).values()];
}

/**
 * The places of a text for a new name, in their order: { start, end, type, replacement?, note?, unit? }. `code` with a replacement is what is changed. `kept` is code where the new name already stands for something
 * else, so that nothing of the text is changed. The words of comments and strings are only listed.
 * `options`: how the names of the text are read (src/db/sql-usages-vscode.js), `label(name)`: a name as a statement has it, `table`: { schema, name } of the table of a trigger.
 */
function renameHits(text, target, name, { options, label, table, code = true, comments = false }) {
  const parsed = parseSql(text, options); if (parsed.open) throw new UnreadSql('Incomplete SQL. Review the text before renaming.');
  const own = codeOf(text, target, { options, table, parsed }), hits = [];
  if (code && own.length) {
    const replacement = label(name), edits = own.map(({ start, end, statement }) => ({ start, end, type: 'code', replacement, ...statement && { unit: { id: String(statement.start), title: statement.title, icon: statement.icon } } }));
    // Read again with the new name: every place has to mean the object, and no other one may.
    const next = replaced(text, edits), again = new Set(codeOf(next, renamedTarget(target, name), { options: afterwards(options, target, name), table }).map(({ start }) => start)); let moved = 0;
    const isSame = again.size === edits.length && edits.every(({ start, end }) => { const at = start + moved; moved += replacement.length - (end - start); return again.has(at); });
    hits.push(...isSame ? edits : edits.map(({ replacement: _, ...edit }) => ({ ...edit, type: 'kept', note: `'${name}' already stands for something else here. Change this text by hand.` })));
  }
  if (comments) { const starts = new Set(own.map(({ start }) => start)); hits.push(...wordsOf(text, target.name, options.dialect).filter(({ start }) => !starts.has(start))); }
  return hits.sort((a, b) => a.start - b.start);
}

/**
 * The text `now` that a server gives for a definition, with the edits that were found in the text `before`. The server may have written the new name in some or all of the places itself. Undefined where the two are
 * not the same statement but for the name.
 */
function carried(before, edits, now, { dialect, from, to }) {
  if (before === now) return replaced(before, edits);
  const a = objectScript(before, { dialect })?.tokens, b = objectScript(now, { dialect })?.tokens, next = [];
  if (!a || !b || a.length !== b.length) return undefined;
  for (const [at, token] of a.entries()) {
    const other = b[at];
    if (before.slice(token.start, token.end) === now.slice(other.start, other.end)) {
      for (const edit of edits) if (edit.start >= token.start && edit.end <= token.end) next.push({ ...edit, start: edit.start - token.start + other.start, end: edit.end - token.start + other.start });
    } else if (!sameName(token.value, from) || !sameName(other.value, to)) return undefined;
  }
  return replaced(now, next);
}

module.exports = { renameHits, wordsOf, carried, replaced, renamedTarget, afterwards, UnreadSql };
