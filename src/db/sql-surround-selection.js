'use strict';

const { analyzeSql, sourceLayout } = require('./sql-analysis');
const { clientStatementAt, sqlBlockDestination } = require('./sql-format-script');

const statements = new Set([
  'ALTER', 'BEGIN', 'CALL', 'COMMIT', 'CREATE', 'DECLARE', 'DELETE', 'DELIMITER', 'DO', 'DROP', 'EXPLAIN',
  'FETCH', 'GRANT', 'INSERT', 'LEAVE', 'OPEN', 'RENAME', 'REPLACE', 'RETURN', 'REVOKE', 'ROLLBACK',
  'SAVEPOINT', 'SELECT', 'SET', 'SHOW', 'SIGNAL', 'START', 'TRUNCATE', 'UPDATE', 'USE', 'WITH'
]);
const nestedStatements = new Set(['CALL', 'DELETE', 'DO', 'INSERT', 'REPLACE', 'SELECT', 'SET', 'UPDATE', 'WITH']);
const queryHeads = new Set(['SELECT', 'WITH']);
const queryBoundaries = new Set(['BEGIN', 'DO', 'ELSE', 'THEN']);
const unnestable = new Set(['INTO', 'FOR', 'LOCK', 'PROCEDURE', 'SQL_CALC_FOUND_ROWS']);
const expressionBoundaries = new Set([
  'AS', 'BY', 'FROM', 'GROUP', 'HAVING', 'INTO', 'JOIN', 'LIMIT', 'OFFSET', 'ON', 'ORDER',
  'RETURNING', 'TABLE', 'UNION', 'INTERSECT', 'EXCEPT', 'WHERE', 'WINDOW'
]);
const relationBoundaries = new Set(['AS', 'FROM', 'INTO', 'JOIN', 'TABLE', 'UPDATE', 'USE']);
const unfinished = new Set([
  ...expressionBoundaries, 'AND', 'BETWEEN', 'ELSE', 'IN', 'IS', 'LIKE', 'NOT', 'OR', 'REGEXP', 'THEN', 'WHEN', 'XOR'
]);
const word = token => token?.kind === 'word' ? token.upper : '';
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const name = token => token.kind === 'word' || token.kind === 'identifier';
const lineComment = (source, start) => source[start] === '#' || source.startsWith('--', start);
const placeholder = text => ({ text, index: 1 });

function surroundedBody(text, indent, unit) {
  const lines = text.split(/\r?\n/).map((line, index) => index && line.startsWith(indent) ? line.slice(indent.length) : line);
  return '\n' + lines.map(line => line.trim() ? unit + line : '').join('\n') + '\n';
}

function outerTokens(tokens) {
  const result = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    result.push(token);
    if (symbol(token, '(')) index = token.close;
  }
  return result;
}

function queryRangeAtCaret(source, offset, options) {
  try {
    const range = clientStatementAt(source, offset, options);
    if (range.compound) return;
    const { tokens, nonCode } = sourceLayout(range.sql, options);
    if (!queryHeads.has(word(tokens[0]))) return;
    const relative = offset - range.start;
    if (relative < tokens[0].start || relative > tokens.at(-1).end ||
        nonCode.some(span => relative >= span.start && relative < span.end &&
          (range.sql[span.start] === '/' || lineComment(range.sql, span.start)))) return;
    return { from: range.start + tokens[0].start, to: range.start + tokens.at(-1).end };
  } catch { return undefined; }
}

function availableName(tokens, initial) {
  const used = new Set(tokens.filter(name).map(token => token.value.toLowerCase()));
  let candidate = initial;
  for (let suffix = 2; used.has(candidate); suffix++) candidate = initial + '_' + suffix;
  return candidate;
}

function wrappableQuery(text, top, options) {
  if (top.some(token => unnestable.has(word(token)))) return false;
  const model = analyzeSql(text, [], { ...options, dialect: options.dialect === 'mariadb' ? 'mariadb' : 'mysql' });
  if (model.state === 'invalid' || model.coverage.unknown.some(item =>
    ['Incomplete projection.', 'Incomplete CTE declaration.', 'CTE column list is incomplete.', 'FROM relation is incomplete.']
      .includes(item.reason)) || !model.scopes.some(scope => scope.depth === 0 &&
      top.some(token => token.start === scope.start && word(token) === 'SELECT'))) return false;
  const columns = model.projections.map(column => column.name.toLowerCase());
  return columns.length === new Set(columns).size;
}

function sqlChoices(text, indent, unit, source, offset, options = {}, documentTokens) {
  let layout;
  try { layout = sourceLayout(text, options); }
  catch { return []; }
  const { tokens, nonCode } = layout;
  const first = tokens[0], last = tokens.at(-1);
  if (!first || tokens.some(token => ['string', 'identifier'].includes(token.kind) &&
      text.slice(token.start, token.end).includes('\n'))) return [];
  const terminated = symbol(last, ';');
  const final = tokens.at(terminated ? -2 : -1);
  if (!final || queryHeads.has(word(final)) || unfinished.has(word(final)) ||
      final.kind === 'symbol' && ![')', '*'].includes(final.value)) return [];
  const top = outerTokens(tokens);
  const separators = top.filter(token => symbol(token, ';')).length;
  const end = offset + text.length;
  const before = documentTokens?.findLast(token => token.end <= offset);
  const after = documentTokens?.find(token => token.start >= end);
  const choices = [];

  const independentQuery = (!before || symbol(before, ';') || symbol(before, '(') || queryBoundaries.has(word(before))) &&
    (!after || terminated || symbol(after, ';') || symbol(after, ')'));
  if (queryHeads.has(word(first)) && separators === Number(terminated) && independentQuery) {
    const query = terminated ? text.slice(0, last.start) + text.slice(last.end) : text;
    if (wrappableQuery(query, top, options)) {
      const body = surroundedBody(query.trimEnd(), indent, unit);
      const cte = availableName(tokens, 'cte');
      const alias = availableName(tokens, 'subquery');
      const suffix = terminated ? ';' : '';
      choices.push({ id: 'subquery', label: 'SELECT from subquery', parts: ['SELECT * FROM (' + body + ') AS ', placeholder(alias), suffix] },
        { id: 'cte', label: 'Common table expression (CTE)', parts: ['WITH ', placeholder(cte), ' AS (' + body + ')\nSELECT * FROM ', { index: 1 }, suffix] });
    }
  } else if (!separators && !symbol(final, '*') && !relationBoundaries.has(word(before)) &&
      !symbol(before, '.') && !symbol(after, '.') && !symbol(after, '(') &&
      !top.some(token => statements.has(word(token)) || expressionBoundaries.has(word(token)) || symbol(token, ',') || symbol(token, ':='))) {
    const expression = analyzeSql('SELECT ' + text, [], { ...options, dialect: options.dialect === 'mariadb' ? 'mariadb' : 'mysql' });
    if (expression.state !== 'invalid' && expression.projections.length === 1 &&
        !expression.references.some(reference => reference.kind === 'projection-definition' && !reference.implicit)) {
      const tail = nonCode.at(-1);
      const close = tail?.end === text.length && lineComment(text, tail.start) ? '\n)' : ')';
      choices.push({ id: 'parentheses', label: 'Parentheses', parts: ['(' + text + close] },
        { id: 'function', label: 'Function (expression)', parts: [{ index: 1 }, '(' + text + close] });
    }
  }

  if (terminated && nestedStatements.has(word(first)) && top.every((token, index) =>
    !symbol(token, ';') || token === last || nestedStatements.has(word(top[index + 1])))) {
    const inProgram = sqlBlockDestination(source, offset, 'end', options) !== undefined;
    if (inProgram || options.dialect === 'mariadb' && independentQuery) {
      const open = inProgram ? 'BEGIN' : 'BEGIN NOT ATOMIC';
      choices.push({ id: 'begin', label: open + ' … END', parts: [open + surroundedBody(text, indent, unit) + 'END;'] });
    }
  }
  return choices;
}

module.exports = { queryRangeAtCaret, sqlChoices };
