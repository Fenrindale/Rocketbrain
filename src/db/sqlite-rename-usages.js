'use strict';

const { objectScript, objectNames, referenceAt } = require('./sql-object-scope');
const { catalogObjectAt } = require('./sql-catalog-object');
const { writeName, quoteName } = require('./sql-names');
const { walk } = require('./syntax');
const { statementTitle } = require('./sql-usages');

const { stored: fold } = objectNames('sqlite');
const MAX_HITS = 1000;

function identifier(text, token, name) {
  if (token.kind === 'word') return writeName(name, 'sqlite');
  if (text[token.start] === '[' && !name.includes(']')) return `[${name}]`;
  if (text[token.start] === '`') return '`' + name.replaceAll('`', '``') + '`';
  return quoteName(name, 'sqlite');
}

// Read the edited references against the projected schema too. For example,
// changing the name of a table can make a WITH name hide it in one query.
function projected(catalog, target, name) {
  if (typeof name !== 'string' || !name.trim() || /[\u0000-\u001f]/u.test(name)) throw Error('Enter a valid name.');
  const column = target.kind === 'column', table = column ? target.table : target.name;
  if (catalog.dialect !== 'sqlite' || catalog.database !== 'main' || target.schema !== 'main' ||
      !(target.kind === 'table' || column && target.tableKind === 'table')) throw Error('Choose a table or column of main.');
  const found = catalog.tables.filter(row => row.name === table);
  if (found.length !== 1 || found[0].system || found[0].columnsTruncated || column && !found[0].columns.some(item => item.name === target.name))
    throw Error('The table or column changed. Refresh Database Explorer.');
  const siblings = column ? found[0].columns : [...catalog.tables, ...catalog.views];
  if (siblings.some(item => item.name !== target.name && fold(item.name) === fold(name))) throw Error(`There is already a ${target.kind} named '${name}'.`);
  const change = item => item.name === target.name ? { ...item, name } : item;
  const tables = catalog.tables.map(row => row !== found[0] ? row : column ? { ...row, columns: row.columns.map(change) } : change(row));
  return { ...catalog, tables };
}

class UnreadSql extends Error {}

function script(text) {
  const parsed = objectScript(text, { dialect: 'sqlite' });
  if (!parsed) throw new UnreadSql('The SQL file exceeds the rename limit.');
  if (parsed.open || parsed.statements.some(item => !['query', 'insert', 'update', 'delete'].includes(item.tree?.kind)))
    throw new UnreadSql('Incomplete or unsupported SQL. Review the SQL file before renaming.');
  return parsed;
}

// A word in a string, comment or ordinary project file is shown for review.
// Only an identifier that resolves against both catalogs gets a replacement.
function textUsages(text, name, parsed) {
  const hits = [], literal = name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const words = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_$])${literal}(?![\\p{L}\\p{M}\\p{N}_$])`, 'giu');
  function inText(start, end, type) {
    for (const hit of text.slice(start, end).matchAll(words)) {
      const at = start + hit.index;
      hits.push({ start: at, end: at + hit[0].length, type });
      if (hits.length > MAX_HITS) throw Error('The file exceeds the rename limit.');
    }
  }
  if (parsed) {
    for (const token of parsed.tokens) if (token.kind === 'string' && token.quote === "'" && !token.prefix) inText(...token.inside, 'string');
    for (const comment of parsed.comments) inText(comment.start, comment.end, 'comment');
  } else inText(0, text.length, 'text');
  return hits;
}

// ORDER BY resolves an output alias before a column of the same name.
function outputAlias(parsed, token) {
  const node = referenceAt(parsed, token.start)?.node;
  if (node?.kind !== 'name' || node.parts.length !== 1) return false;
  for (let up = node.parent; up; up = up.parent) {
    if (up.kind === 'select' || up.kind === 'query') return false;
    if (up.kind === 'order-by') return up.parent?.body?.items?.some(item => item.alias && fold(item.alias.value) === fold(token.value));
  }
  return false;
}

const matches = (object, target, wanted) => object?.kind === target.kind && (target.kind === 'column'
  ? object.table === target.table && object.column === wanted : object.table === wanted);

// SQLite maintains these dependencies itself. Only report references in the
// definition, never write the SQL of a view or trigger back to sqlite_schema.
function definitionUsages(text, catalog, target, kind, comments) {
  const parsed = objectScript(text, catalog), tree = parsed?.statements[0]?.tree;
  if (!tree || parsed.open || parsed.statements.length !== 1 || tree.kind !== `create-${kind}`)
    throw new UnreadSql('Review the SQLite definition before renaming.');
  const statements = [], own = new Set(), hits = [];
  const table = tree.table?.parts.at(-1), column = target.kind === 'column';
  const trigger = table && fold(table.value) === fold(column ? target.table : target.name);
  if (trigger) {
    if (!column) own.add(table);
    else for (const item of tree.columns ?? []) own.add(item.parts.at(-1));
  }
  walk(tree, node => {
    if (['query', 'insert', 'delete', 'update'].includes(node.kind) && !['query', 'select'].includes(node.parent?.kind))
      statements.push({ start: node.start, end: node.end, tree: node });
    if (trigger && column && node.kind === 'name' && node.parts.length === 2 && ['new', 'old'].includes(fold(node.parts[0].value)))
      own.add(node.parts[1]);
  });
  const body = { ...parsed, statements }, wanted = fold(target.name);
  let checks = 0;
  for (const token of parsed.tokens) {
    if (!['word', 'name'].includes(token.kind) || fold(token.value) !== wanted) continue;
    if (++checks > MAX_HITS) throw new UnreadSql('The definition exceeds the rename limit.');
    if (own.has(token) || !outputAlias(body, token) && matches(catalogObjectAt(text, token.start, catalog, body), target, target.name))
      hits.push({ start: token.start, end: token.end, type: kind });
  }
  if (comments) hits.push(...textUsages(text, target.name, parsed));
  return hits.sort((a, b) => a.start - b.start);
}

/** Edits of one SQL text known to belong to this SQLite source. No SQL is run. */
function renameUsages(text, catalog, target, name, comments = false) {
  const after = projected(catalog, target, name), parsed = script(text), edits = [], verify = [];
  const oldKey = fold(target.name), newKey = fold(name);
  let checks = 0;
  for (const [index, token] of parsed.tokens.entries()) {
    if (!['word', 'name'].includes(token.kind)) continue;
    const key = fold(token.value);
    if (key !== oldKey && key !== newKey) continue;
    if (++checks > MAX_HITS) throw Error('The SQL file exceeds the rename limit.');
    if (outputAlias(parsed, token)) continue;
    const before = catalogObjectAt(text, token.start, catalog, parsed);
    if (key === oldKey && matches(before, target, target.name)) {
      const statement = parsed.statements.find(item => item.start <= token.start && item.end >= token.end);
      edits.push({ start: token.start, end: token.end, type: 'code', replacement: identifier(text, token, name),
        unit: { id: String(statement.start), ...statementTitle(text, statement) } });
      verify.push({ index });
    } else if (key === newKey && before) verify.push({ index, before });
  }
  const words = comments ? textUsages(text, target.name, parsed) : [];
  if (!edits.length) return words.sort((a, b) => a.start - b.start);
  let cursor = 0, result = '';
  for (const edit of edits) {
    result += text.slice(cursor, edit.start) + edit.replacement;
    cursor = edit.end;
  }
  result += text.slice(cursor);
  const reparsed = script(result);
  if (reparsed.tokens.length !== parsed.tokens.length || reparsed.comments.length !== parsed.comments.length)
    throw Error('The new name changes the structure of this SQL file.');
  for (const { index, before } of verify) {
    const token = reparsed.tokens[index], object = catalogObjectAt(result, token.start, after, reparsed);
    if (outputAlias(reparsed, token) || (before ? object?.kind !== before.kind || object.table !== before.table || object.column !== before.column : !matches(object, target, name)))
      throw Error(`The new name '${name}' is ambiguous or changes the meaning of a reference.`);
  }
  return [...edits, ...words].sort((a, b) => a.start - b.start);
}

module.exports = { renameUsages, definitionUsages, textUsages, projected, UnreadSql };
