'use strict';

const { scopeAt, sourceTokens } = require('./sql-analysis');

const COMMAND = 'rocketbrain.sql.completeMatchingType';
const comparison = new Set(['=', '<=>', '<>', '!=', '>', '<', '>=', '<=']);
const clauseStart = new Set(['WHERE', 'ON', 'AND', 'OR', 'HAVING', '(']);
const clauseEnd = new Set([';', ')', 'AND', 'OR', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'UNION', 'WINDOW', 'FOR', 'JOIN']);
const names = token => token?.kind === 'word' || token?.kind === 'identifier';
const families = new Set(['integer', 'decimal', 'floating', 'string', 'binary', 'temporal', 'json']);
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const backtick = String.fromCharCode(96);
const quoteIdentifier = value => backtick + value.replaceAll(backtick, backtick.repeat(2)) + backtick;

function compatible(expected, candidate) {
  if (!families.has(expected.family) || !candidate || candidate.family !== expected.family) return false;
  if (expected.family !== 'temporal') return true;
  return typeof expected.dbType === 'string' && typeof candidate.dbType === 'string' &&
    expected.dbType.split('(')[0].toLowerCase() === candidate.dbType.split('(')[0].toLowerCase();
}

function comparisonCompletion(model, offset, options) {
  let tokens;
  try { tokens = sourceTokens(model.text, options); }
  catch { return; }
  const index = tokens.findIndex(token => token.kind === 'word' && offset > token.start && offset <= token.end);
  const right = tokens[index];
  if (!right || !/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(right.value)) return;
  const qualified = tokens[index - 1]?.value === '.' && names(tokens[index - 2]);
  const operatorIndex = index - (qualified ? 3 : 1);
  const operator = tokens[operatorIndex];
  if (!operator || !comparison.has(operator.value) || tokens[index + 1] && !clauseEnd.has(tokens[index + 1].upper)) return;
  const left = tokens[operatorIndex - 1];
  if (!names(left)) return;
  const leftQualified = tokens[operatorIndex - 2]?.value === '.' && names(tokens[operatorIndex - 3]);
  const predicate = tokens[operatorIndex - (leftQualified ? 4 : 2)];
  if (!predicate || !clauseStart.has(predicate.upper || predicate.value)) return;
  const scope = scopeAt(model, right.start);
  if (!scope || scope.partial || scope.relations.some(relation => !relation.complete)) return;
  const matches = model.references.filter(reference => reference.kind === 'column' && reference.scopeId === scope.id &&
    reference.start === left.start && reference.end === left.end && !reference.correlated);
  if (matches.length !== 1 || !matches[0].type || !families.has(matches[0].type.family)) return;
  const expected = matches[0].type;
  const qualifier = qualified && tokens[index - 2].value;
  const prefix = model.text.slice(right.start, offset).toLowerCase();
  const choices = [];
  const counts = new Map();
  for (const relation of scope.relations) {
    if (typeof relation.alias !== 'string' || !relation.alias || qualifier && !sameName(qualifier, relation.alias)) continue;
    for (const column of relation.columns) {
      if (typeof column.name !== 'string' || !column.name.toLowerCase().startsWith(prefix)) continue;
      const qualifiedName = relation.alias.toLowerCase() + '\0' + column.name.toLowerCase();
      counts.set(qualifiedName, (counts.get(qualifiedName) || 0) + 1);
      if (!compatible(expected, column.type)) continue;
      choices.push({
        label: column.name, description: relation.alias + ' · ' + (column.type.dbType || column.type.family),
        qualifiedName, insert: (qualifier ? '' : quoteIdentifier(relation.alias) + '.') + quoteIdentifier(column.name)
      });
    }
  }
  if (choices.length > 160) return;
  return { start: right.start, end: right.end, expected: expected.dbType || expected.family,
    choices: choices.filter(choice => counts.get(choice.qualifiedName) === 1) };
}

function registerSqlTypeCompletion(vscode, capture) {
  return vscode.commands.registerCommand(COMMAND, async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== 'sql' || editor.selections.length !== 1 || !editor.selection.isEmpty) return;
    const point = editor.selection.active;
    const frame = capture(editor.document, point);
    if (!frame) return;
    const picked = comparisonCompletion(frame.model, frame.offset, frame.options);
    if (!picked?.choices.length) {
      void vscode.window.showInformationMessage('No type-matching column at this SQL location.');
      return;
    }
    await vscode.commands.executeCommand('hideSuggestWidget');
    const selected = await vscode.window.showQuickPick(picked.choices, {
      title: 'SQL Type-Matching Completion', placeHolder: 'Expected type ' + picked.expected,
      matchOnDescription: true
    });
    if (!picked.choices.includes(selected) || !frame.isCurrent() || vscode.window.activeTextEditor !== editor ||
        editor.selections.length !== 1 || !editor.selection.isEmpty || !point.isEqual(editor.selection.active)) return;
    const start = editor.document.positionAt(frame.start + picked.start);
    const end = editor.document.positionAt(frame.start + picked.end);
    return editor.edit(edit => edit.replace(new vscode.Range(start, end), selected.insert));
  });
}

module.exports = { comparisonCompletion, registerSqlTypeCompletion, SQL_TYPE_COMPLETION_COMMAND: COMMAND };
