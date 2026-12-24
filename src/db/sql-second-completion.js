'use strict';

const { sourceLayout } = require('./sql-analysis');
const { identifier } = require('./schema-rename');
const { closeSuggestions } = require('../close-suggestions');

const command = 'rocketbrain.sql.secondBasicCompletion';
const limit = 100;
const terminators = new Set(['AS', 'JOIN', 'STRAIGHT_JOIN', 'LEFT', 'RIGHT', 'INNER', 'CROSS', 'NATURAL',
  'ON', 'USING', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'FOR', 'LOCK', 'UNION', 'INTERSECT',
  'EXCEPT', 'WINDOW', 'PARTITION', 'USE', 'FORCE', 'IGNORE', 'SET', 'VALUES', 'VALUE', 'SELECT', 'RETURNING']);
const relationEnd = new Set(['WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'WINDOW', 'FOR', 'LOCK', 'SET', 'RETURNING']);
const modifiers = new Set(['LOW_PRIORITY', 'HIGH_PRIORITY', 'DELAYED', 'IGNORE']);
const name = token => token?.kind === 'word' || token?.kind === 'identifier';
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const word = (token, value) => token?.kind === 'word' && token.upper === value;
const backtick = String.fromCharCode(96);
const quote = value => backtick + value.replaceAll(backtick, backtick.repeat(2)) + backtick;

function startsRelation(tokens, index) {
  while (modifiers.has(tokens[index]?.upper) && tokens[index].kind === 'word') index--;
  const intro = tokens[index];
  if (!intro || intro.kind !== 'word') return;
  const preceding = [];
  for (let i = index - 1; i >= 0; i--) {
    const token = tokens[i];
    if (symbol(token, '(') || symbol(token, ';')) break;
    if (symbol(token, ')')) { i = token.open; continue; }
    preceding.push(token);
  }
  preceding.reverse();
  const [head, ...rest] = preceding;
  if (intro.upper === 'UPDATE' || intro.upper === 'REPLACE') return index === 0 ? 'write' : undefined;
  if (intro.upper === 'INTO') {
    if ((word(head, 'INSERT') || word(head, 'REPLACE')) && rest.every(token => modifiers.has(token.upper))) return 'write';
    return;
  }
  if (intro.upper !== 'FROM' && intro.upper !== 'JOIN' && intro.upper !== 'STRAIGHT_JOIN') return;
  const select = preceding.findLastIndex(token => word(token, 'SELECT'));
  const deleteFrom = word(head, 'DELETE') && intro.upper === 'FROM' &&
    rest.every(token => ['LOW_PRIORITY', 'QUICK', 'IGNORE'].includes(token.upper));
  if (select < 0) return deleteFrom ? 'write' : undefined;
  if (!['SELECT', 'WITH', 'INSERT', 'REPLACE', 'EXPLAIN'].includes(head?.upper)) return;
  const query = preceding.slice(select + 1);
  if (query.some(token => token.kind === 'word' && relationEnd.has(token.upper))) return;
  const hasFrom = query.some(token => word(token, 'FROM'));
  if (intro.upper === 'FROM' ? !hasFrom : hasFrom) return 'read';
}

function relationCompletion(text, offset, options) {
  if (!Number.isInteger(offset) || offset < 0 || offset > text.length) return;
  let layout;
  try { layout = sourceLayout(text, options, { allowIncompleteParentheses: true }); }
  catch { return; }
  const { tokens, nonCode } = layout;
  if (nonCode.some(span => offset >= span.start && (offset < span.end || offset === span.end &&
    (text[span.start] === '#' || text.startsWith('--', span.start))))) return;

  let index = tokens.findIndex(token => token.end > offset || name(token) && token.end === offset);
  if (index < 0) index = tokens.length;
  const token = tokens[index];
  if (token && offset > token.start && !name(token)) return;
  const occupied = name(token) && offset >= token.start && !(offset === token.start && terminators.has(token.upper));
  const qualified = symbol(tokens[index - 1], '.') && name(tokens[index - 2]);
  const access = startsRelation(tokens, index - (qualified ? 3 : 1));
  if (!access || occupied && terminators.has(token.upper)) return;

  const next = tokens[index + Number(occupied)];
  const legalTail = !next || next.kind === 'word' || next.kind === 'identifier' ||
    [')', ';', ','].some(value => symbol(next, value)) || access === 'write' && symbol(next, '(');
  if (!legalTail || !occupied && name(next) && !terminators.has(next.upper)) return;
  const start = occupied ? token.start : offset;
  const end = occupied ? token.end : offset;
  const raw = text.slice(start, offset);
  const delimiter = token?.kind === 'identifier' && text[start];
  const prefix = delimiter && occupied ? text.slice(start + 1, Math.min(offset, end - 1))
    .replaceAll(delimiter.repeat(2), delimiter) : raw;
  const schema = qualified ? tokens[index - 2].value : undefined;
  if (!prefix && !schema || prefix.length > 64 || /[\u0000-\u001f\u007f\ud800-\udfff]/.test(prefix)) return;
  return { start, end, request: { schema, prefix, views: access === 'read',
    foldSchema: options?.tableNameCaseSensitive === false } };
}

async function completionRelations(query, context, { schema, prefix, views, foldSchema }) {
  if (typeof prefix !== 'string' || prefix.length > 64 || /[\u0000-\u001f\u007f\ud800-\udfff]/.test(prefix) ||
      !prefix && schema === undefined) throw Error('Enter a table name prefix or a schema qualifier.');
  const like = prefix.replace(/[=%_]/g, character => '=' + character) + '%';
  const types = views ? "('BASE TABLE','SYSTEM VERSIONED','VIEW')" : "('BASE TABLE','SYSTEM VERSIONED')";
  let schemaClause = "TABLE_SCHEMA NOT IN ('information_schema','mysql','performance_schema','sys')";
  if (schema !== undefined) schemaClause = foldSchema ? 'CAST(LOWER(TABLE_SCHEMA) AS BINARY) = CAST(LOWER(?) AS BINARY)' :
    'CAST(TABLE_SCHEMA AS BINARY) = CAST(? AS BINARY)';
  const values = [like, ...(schema === undefined ? [] : [identifier(schema, { table: true })]), context.database];
  const { rows } = await query('SELECT TABLE_SCHEMA,TABLE_NAME,TABLE_TYPE FROM information_schema.TABLES ' +
    "WHERE TABLE_NAME LIKE ? ESCAPE '=' AND " + schemaClause + ' AND TABLE_TYPE IN ' + types + ' ' +
    'ORDER BY CAST(TABLE_SCHEMA AS BINARY) <> CAST(? AS BINARY), CAST(TABLE_SCHEMA AS BINARY), CAST(TABLE_NAME AS BINARY) ' +
    'LIMIT ' + (limit + 1), values);
  const items = rows.slice(0, limit).map(([schema, table, type]) => ({
    schema: identifier(schema, { table: true }), name: identifier(table, { table: true }), kind: type === 'VIEW' ? 'View' : 'Table'
  }));
  return { items, truncated: rows.length > limit };
}

function registerSqlSecondCompletion(vscode, capture, readRelations) {
  let generation = 0;
  return vscode.commands.registerCommand(command, async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== 'sql' || editor.selections.length !== 1 || !editor.selection.isEmpty) return;
    const { document } = editor;
    const point = editor.selection.active;
    const frame = capture(document, point);
    if (!frame) return;
    const context = relationCompletion(frame.model.text, frame.offset, frame.options);
    if (!context) return;
    const request = ++generation;
    const isCurrent = () => request === generation && frame.isCurrent() && vscode.window.activeTextEditor === editor &&
      editor.selections.length === 1 && editor.selection.isEmpty && point.isEqual(editor.selection.active);
    const assertCurrent = () => { if (!isCurrent()) throw Error('The SQL completion location changed.'); };
    await closeSuggestions(vscode);
    if (!isCurrent()) return;
    let response;
    try { response = await readRelations(context.request, assertCurrent, frame.options); }
    catch {
      if (isCurrent()) void vscode.window.showWarningMessage('Could not read table and view names from the current database.');
      return;
    }
    if (!isCurrent()) return;
    const choices = response.items.map(item => ({ label: item.name, description: item.schema + ' · ' + item.kind,
      insert: (context.request.schema === undefined ? quote(item.schema) + '.' : '') + quote(item.name) }));
    if (!choices.length) {
      void vscode.window.showInformationMessage('No visible table or view matches this SQL prefix.');
      return;
    }
    const selected = await vscode.window.showQuickPick(choices, {
      title: 'SQL Second Basic Completion', matchOnDescription: true,
      placeHolder: response.truncated ? 'First 100 results. Type a longer prefix in the editor to narrow the search.' :
        'Choose a table or view visible to the current connection.'
    });
    if (!choices.includes(selected) || !isCurrent()) return;
    const start = document.positionAt(frame.start + context.start);
    const end = document.positionAt(frame.start + context.end);
    return editor.edit(edit => edit.replace(new vscode.Range(start, end), selected.insert));
  });
}

module.exports = { completionRelations, registerSqlSecondCompletion, relationCompletion };
