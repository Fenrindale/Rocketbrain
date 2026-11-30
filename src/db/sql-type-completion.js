'use strict';

const { scopeAt, sourceLayout } = require('./sql-analysis');

const COMMAND = 'rocketbrain.sql.completeMatchingType';
const comparison = new Set(['=', '<=>', '<>', '!=', '>', '<', '>=', '<=']);
const clauseStart = new Set(['WHERE', 'ON', 'AND', 'OR', 'HAVING', '(']);
const clauseEnd = new Set([';', ')', 'AND', 'OR', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'UNION', 'WINDOW', 'FOR', 'JOIN']);
const names = token => token?.kind === 'word' || token?.kind === 'identifier';
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const word = (token, value) => token?.kind === 'word' && token.upper === value;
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

function predicateOperator(tokens, index, next) {
  const separator = tokens[index];
  if (!separator) return;
  const end = !next || clauseEnd.has(next.upper);
  if (separator.kind === 'symbol' && comparison.has(separator.value) && end) return { index };
  if (word(separator, 'BETWEEN') && (!next || word(next, 'AND'))) return { index, negative: true };
  if (word(separator, 'AND') && end) {
    const last = tokens[index - 1];
    const qualified = names(last) && symbol(tokens[index - 2], '.') && names(tokens[index - 3]);
    const simple = names(last) || ['number', 'parameter', 'string'].includes(last?.kind);
    const between = index - (qualified ? 4 : 2);
    if (simple && word(tokens[between], 'BETWEEN')) return { index: between, negative: true };
  }
  if (symbol(separator, '(') && word(tokens[index - 1], 'IN') && (!next || symbol(next, ',') || symbol(next, ')'))) {
    return { index: index - 1, negative: true };
  }
}

function comparisonCompletion(model, offset, options) {
  if (!Number.isInteger(offset) || offset < 0 || offset > model.text.length) return;
  let layout;
  try { layout = sourceLayout(model.text, options, { allowIncompleteParentheses: true }); }
  catch { return; }
  const { tokens, nonCode } = layout;
  if (nonCode.some(span => offset >= span.start && (offset < span.end || offset === span.end &&
    (model.text[span.start] === '#' || model.text.startsWith('--', span.start))))) return;
  let index = tokens.findIndex(token => token.end > offset || token.kind === 'word' && token.end === offset);
  if (index < 0) index = tokens.length;
  const right = tokens[index];
  const occupied = right?.kind === 'word' && offset > right.start && !clauseEnd.has(right.upper);
  if (right && offset > right.start && !occupied) return;
  const qualified = symbol(tokens[index - 1], '.') && names(tokens[index - 2]);
  const separatorIndex = index - (qualified ? 3 : 1);
  const operator = predicateOperator(tokens, separatorIndex, tokens[index + Number(occupied)]);
  if (!operator) return;
  const leftIndex = operator.index - (operator.negative && word(tokens[operator.index - 1], 'NOT') ? 2 : 1);
  const left = tokens[leftIndex];
  if (!names(left)) return;
  const leftQualified = symbol(tokens[leftIndex - 1], '.') && names(tokens[leftIndex - 2]);
  const predicate = tokens[leftIndex - (leftQualified ? 3 : 1)];
  if (!predicate || !clauseStart.has(predicate.upper || predicate.value)) return;
  const start = occupied ? right.start : offset;
  const end = occupied ? right.end : offset;
  const scope = scopeAt(model, start) || scopeAt(model, tokens[separatorIndex].end);
  if (!scope || scope.partial || scope.relations.some(relation => !relation.complete)) return;
  const matches = model.references.filter(reference => reference.kind === 'column' && reference.scopeId === scope.id &&
    reference.start === left.start && reference.end === left.end && !reference.correlated);
  if (matches.length !== 1 || !matches[0].type || !families.has(matches[0].type.family)) return;
  const expected = matches[0].type;
  const qualifier = qualified && tokens[index - 2].value;
  const prefix = model.text.slice(start, offset).toLowerCase();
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
  return { start, end, expected: expected.dbType || expected.family,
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
