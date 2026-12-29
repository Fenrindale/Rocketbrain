'use strict';

const { lexemeAt } = require('../sql-lexis');
const { splitVisibleStatements } = require('../query-execution-settings');
const { sameName, writeName } = require('../sql-names');
const { analysisOf } = require('../sql-vscode');

// What most of the engines share. The words of one engine alone are left out.
const KEYWORDS = ('SELECT FROM WHERE GROUP BY ORDER BY HAVING JOIN LEFT JOIN RIGHT JOIN INNER JOIN CROSS JOIN ON AS AND OR NOT IN EXISTS BETWEEN LIKE IS NULL DISTINCT ALL UNION INTERSECT EXCEPT ' +
  'INSERT INTO VALUES UPDATE SET DELETE FROM CREATE TABLE ALTER TABLE DROP TABLE CREATE VIEW DROP VIEW CREATE INDEX DROP INDEX PRIMARY KEY FOREIGN KEY REFERENCES UNIQUE CHECK DEFAULT CONSTRAINT ' +
  'CASE WHEN THEN ELSE END CAST COUNT SUM AVG MIN MAX COALESCE ASC DESC WITH OVER PARTITION BY BEGIN COMMIT ROLLBACK GRANT REVOKE')
  .match(/(?:GROUP|ORDER|PARTITION) BY|(?:LEFT|RIGHT|INNER|CROSS) JOIN|INSERT INTO|DELETE FROM|(?:CREATE|ALTER|DROP) (?:TABLE|VIEW|INDEX)|(?:PRIMARY|FOREIGN) KEY|\w+/gu);
const RELATION = new Set(['FROM', 'JOIN', 'INTO', 'UPDATE', 'TABLE']);
const AFTER_RELATION = new Set(['WHERE', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'CROSS', 'FULL', 'NATURAL', 'ON', 'USING', 'SET', 'VALUES', 'SELECT', 'UNION',
  'INTERSECT', 'EXCEPT', 'OFFSET', 'FETCH', 'FOR', 'WINDOW', 'RETURNING', 'WHEN', 'AND', 'OR', 'ADD', 'DROP', 'ALTER', 'RENAME']);

// So many suggestions are given at once.
const MOST = 500;

/** Names, words and signs of a statement, with the text of quoted names taken out of their quotes. */
function tokens(sql, dialect) {
  const found = [];
  for (let i = 0; i < sql.length;) {
    const skip = lexemeAt(sql, i, dialect), c = sql[i];
    if (skip) {
      if (skip.kind === 'quote' && '"`['.includes(c)) { const close = c === '[' ? ']' : c; found.push({ name: sql.slice(i + 1, skip.closed === false ? skip.end : skip.end - 1).replaceAll(close + close, close), quoted: true, start: i, end: skip.end }); }
      else if (skip.kind === 'quote') found.push({ text: true, start: i, end: skip.end });
      i = skip.end; continue;
    }
    if (/[\p{L}_]/u.test(c)) { let end = i + 1; while (end < sql.length && /[\p{L}\p{N}_$]/u.test(sql[end])) end++; found.push({ name: sql.slice(i, end), word: sql.slice(i, end).toUpperCase(), start: i, end }); i = end; continue; }
    if (/\S/u.test(c)) found.push({ sign: c, start: i, end: i + 1 });
    i++;
  }
  return found;
}

/** The tables a statement names after FROM, JOIN, INTO and UPDATE, with their aliases. */
function relations(list) {
  const found = [];
  const name = at => list[at]?.name !== undefined && (list[at].quoted || !AFTER_RELATION.has(list[at].word)) ? list[at].name : undefined;
  for (let i = 0; i < list.length; i++) {
    if (!RELATION.has(list[i].word) || list[i].word === 'TABLE') continue;
    for (let at = i + 1; name(at) !== undefined;) {
      let table = name(at), schema, catalog, tableAt = at; at++;
      while (list[at]?.sign === '.' && list[at + 1]?.name !== undefined) { catalog = schema; schema = table; tableAt = at + 1; table = list[tableAt].name; at += 2; }
      if (list[at]?.word === 'AS') at++;
      const alias = name(at); if (alias !== undefined) at++;
      found.push({ table, schema, catalog, alias: alias ?? table, tableAt });
      if (list[at]?.sign !== ',' || list[i].word !== 'FROM') break;
      at++;
    }
  }
  return found;
}

/** The statement at the caret. While its text is not complete (an open quote), the part between the semicolons around it. */
function statementAt(text, offset, dialect) {
  try { return splitVisibleStatements(text, { dialect }).find(item => offset >= item.start && offset <= item.end) ?? { start: offset, end: offset }; }
  catch {
    let start = 0;
    for (let i = 0; i < text.length;) {
      const skip = lexemeAt(text, i, dialect);
      if (!skip && text[i] === ';') { if (i >= offset) return { start, end: i }; start = i + 1; }
      i = skip ? skip.end : i + 1;
    }
    return { start, end: text.length };
  }
}

/** The name at the offset, or the table that the alias at the offset stands for in its statement. */
function diagramSubject(text, offset, dialect) {
  const { start, end } = statementAt(text, offset, dialect), list = tokens(text.slice(start, end), dialect), at = offset - start;
  const word = list.find(item => item.name !== undefined && item.start <= at && at <= item.end);
  if (!word) return undefined;
  const tables = relations(list);
  const named = tables.find(item => list[item.tableAt] === word) ?? tables.find(item => item.alias.toLowerCase() === word.name.toLowerCase());
  return named ? { name: named.table, schema: named.schema, ...(named.catalog && { catalog: named.catalog }) } : { name: word.name };
}
const subjectAt = (...args) => diagramSubject(...args)?.name;

/**
 * What can stand at the caret of a console of any engine: the columns of the tables the statement names, tables, views, aliases
 * and words. `catalog` is the one the console read.
 */
function liveCompletions(text, offset, { dialect, catalog }) {
  if (Buffer.byteLength(text) > 128 * 1024) return [];
  const statement = statementAt(text, offset, dialect);
  const sql = text.slice(statement.start, statement.end), caret = offset - statement.start, list = tokens(sql, dialect);
  // Nothing is offered inside a string or a comment.
  for (let i = 0; i < caret;) {
    const skip = lexemeAt(sql, i, dialect), openEnded = skip && (skip.closed === false || skip.kind === 'comment' && sql[i + 1] !== '*');
    if (skip && (skip.end > caret || openEnded && skip.end === caret) && !'"`['.includes(sql[i])) return [];
    i = skip ? skip.end : i + 1;
  }
  const typed = /[\p{L}\p{N}_$]*$/u.exec(sql.slice(0, caret))[0], start = caret - typed.length, before = list.filter(item => item.end <= start), last = before.at(-1);
  const fits = value => value.toLowerCase().startsWith(typed.toLowerCase()), objects = [...(catalog?.tables ?? []), ...(catalog?.views ?? [])];
  const write = name => writeName(name, dialect), used = relations(list);
  const objectItem = item => ({ label: item.name, kind: 'table', detail: item.kind === 'view' ? 'view' : 'table', insertText: write(item.name), ...(item.system && { system: true }) });
  const columnItems = entry => (objects.find(item => sameName(item.name, entry.table))?.columns ?? []).map(column => ({ label: column.name, kind: 'column', detail: `${entry.alias} · ${column.type}`, insertText: write(column.name) }));
  let offered;
  if (last?.sign === '.') {
    const owner = before.at(-2)?.name; if (owner === undefined) return [];
    const entry = used.find(item => sameName(item.alias, owner)) ?? used.find(item => sameName(item.table, owner));
    offered = entry ? columnItems(entry) : sameName(owner, catalog?.database ?? '') ? objects.map(objectItem) : [];
  } else if (RELATION.has(last?.word) || last?.sign === ',' && (() => { const word = before.findLast(item => RELATION.has(item.word) || AFTER_RELATION.has(item.word) || item.word === 'BY')?.word; return word === 'FROM'; })()) offered = objects.map(objectItem);
  else offered = [...used.flatMap(columnItems), ...used.filter(item => item.alias !== item.table).map(item => ({ label: item.alias, kind: 'alias', detail: item.table, insertText: write(item.alias) })),
    ...objects.map(objectItem), ...KEYWORDS.map(word => ({ label: word, kind: 'keyword', detail: '', insertText: word }))];
  const seen = new Set();
  return offered.filter(item => fits(item.label) && !seen.has(item.kind + item.label) && seen.add(item.kind + item.label)).slice(0, MOST);
}

/** Completion of the query consoles whose engine is neither MySQL nor MariaDB. */
function registerLiveCompletion(vscode, { dialectOf, catalogOf }) {
  const kinds = { table: 'Struct', column: 'Field', alias: 'Reference', keyword: 'Keyword' }, order = ['column', 'alias', 'table', 'keyword'];
  return vscode.languages.registerCompletionItemProvider({ language: 'sql', scheme: 'file' }, {
    async provideCompletionItems(document, position) {
      const dialect = dialectOf(document); if (!dialect) return undefined;
      const text = document.getText(), offset = document.offsetAt(position); let isLate = false;
      // Of a very large data source the columns of a table are read when a statement names it.
      if (catalogOf(document)?.coverage?.columns === 'partial') { const own = statementAt(text, offset, dialect); isLate = (await analysisOf(vscode)?.columnsNamed(document, text.slice(own.start, own.end)))?.isLate === true; }
      const found = liveCompletions(text, offset, { dialect, catalog: catalogOf(document) }), items = found.map(value => {
        const item = new vscode.CompletionItem(value.label, vscode.CompletionItemKind[kinds[value.kind]]);
        item.detail = value.detail; item.insertText = value.insertText;
        // The tables an engine keeps for itself stand behind those of the user.
        item.sortText = order.indexOf(value.kind) + (value.system ? '~' : '') + value.label.toLowerCase();
        return item;
      });
      // Of more than this the next letter brings others, and the columns that are still to come.
      return new vscode.CompletionList(items, found.length >= MOST || isLate);
    }
  }, '.');
}

module.exports = { liveCompletions, registerLiveCompletion, subjectAt, diagramSubject, KEYWORDS };
