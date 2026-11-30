'use strict';

const { sourceLayout, sourceTokens } = require('./sql-analysis');
const { formatProgram, splitFormatScript } = require('./sql-format-script');
const { formatSql } = require('./sql-format');

const word = token => token?.kind === 'word' ? token.upper : '';
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const statementEnd = span => span.end + (span.terminated ? span.delimiter.length : 0);
const movableHeads = new Set([
  'SELECT', 'WITH', 'INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'CREATE', 'ALTER', 'DROP', 'RENAME',
  'TRUNCATE', 'CALL', 'SET', 'USE', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'GRANT', 'REVOKE',
  'START', 'BEGIN', 'COMMIT', 'ROLLBACK', 'SAVEPOINT', 'RELEASE', 'LOCK', 'UNLOCK'
]);
const unfinishedWords = new Set([
  ...movableHeads, 'FROM', 'WHERE', 'AS', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'CROSS', 'ON', 'AND',
  'OR', 'NOT', 'XOR', 'IS', 'IN', 'BETWEEN', 'LIKE', 'REGEXP', 'GROUP', 'ORDER', 'BY', 'HAVING', 'LIMIT',
  'OFFSET', 'INTO', 'VALUES', 'VALUE', 'RETURNING', 'UNION', 'INTERSECT', 'EXCEPT', 'CASE', 'WHEN', 'THEN',
  'ELSE', 'DISTINCT', 'DISTINCTROW', 'ALL', 'RECURSIVE'
]);
const listBoundary = new Set([
  'SELECT', 'FROM', 'INTO', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'OFFSET', 'WINDOW', 'QUALIFY',
  'UNION', 'INTERSECT', 'EXCEPT', 'FOR', 'LOCK', 'PROCEDURE', 'RETURNING', 'ON'
]);
const selectModifiers = new Set([
  'ALL', 'DISTINCT', 'DISTINCTROW', 'HIGH_PRIORITY', 'STRAIGHT_JOIN', 'SQL_SMALL_RESULT', 'SQL_BIG_RESULT',
  'SQL_BUFFER_RESULT', 'SQL_CACHE', 'SQL_NO_CACHE', 'SQL_CALC_FOUND_ROWS'
]);
const notACall = new Set([
  ...unfinishedWords, ...listBoundary, 'TABLE', 'INDEX', 'KEY', 'CHECK', 'CONSTRAINT', 'DEFAULT', 'OVER', 'USING',
  'EXISTS', 'ANY', 'SOME', 'WITHIN', 'CHAR', 'NCHAR', 'BINARY', 'VARCHAR', 'VARBINARY', 'DECIMAL', 'NUMERIC',
  'DOUBLE', 'FLOAT', 'TIME', 'DATE', 'DATETIME', 'TIMESTAMP', 'CAST', 'CONVERT', 'EXTRACT', 'TRIM'
]);
const storedPrograms = new Set(['PROCEDURE', 'FUNCTION', 'TRIGGER', 'EVENT', 'PACKAGE']);

function scriptStatements(source, options, allowIncompleteParentheses = false) {
  const { statements } = splitFormatScript(source, options, { allowIncompleteParentheses });
  return statements.map(span => {
    const text = source.slice(span.start, span.end);
    const { tokens, nonCode } = sourceLayout(text, options, { allowIncompleteParentheses });
    if (!tokens.length) throw Error('A SQL statement has no source tokens.');
    if (symbol(tokens[0], '(') || (!movableHeads.has(word(tokens[0])) && span.delimiter === ';')) {
      throw Error('An independent SQL statement boundary could not be established.');
    }
    // Client delimiters protect compound bodies. Without them, the first inner semicolon otherwise looks final.
    if ((word(tokens[0]) === 'CREATE' && tokens.some(token => storedPrograms.has(word(token)))) ||
        (word(tokens[0]) === 'BEGIN' && word(tokens[1]) === 'NOT' && word(tokens[2]) === 'ATOMIC')) {
      formatProgram(text, { ...options, keywordCase: 'preserve', indent: ' ', eol: '\n' });
    }
    return { ...span, text, tokens, nonCode, codeStart: span.start + tokens[0].start,
      codeEnd: span.start + tokens.at(-1).end };
  });
}

function selectedSpan(statements, selection, end = statementEnd) {
  const first = Math.min(selection.anchor, selection.active);
  const last = Math.max(selection.anchor, selection.active);
  return statements.findLastIndex(span => first >= span.codeStart && last <= end(span));
}

function planSwap(source, left, right, selection, moving) {
  const leftText = source.slice(left.codeStart, left.codeEnd);
  const rightText = source.slice(right.codeStart, right.codeEnd);
  const middle = source.slice(left.codeEnd, right.codeStart);
  const start = moving === left ? left.codeStart + rightText.length + middle.length : left.codeStart;
  const original = moving.codeStart;
  return {
    edits: [{ start: left.codeStart, end: right.codeEnd, text: rightText + middle + leftText }],
    anchor: start + Math.min(selection.anchor, moving.codeEnd) - original,
    active: start + Math.min(selection.active, moving.codeEnd) - original
  };
}

function moveStatement(source, selection, direction, options) {
  try {
    const statements = scriptStatements(source, options);
    const index = selectedSpan(statements, selection);
    const neighbor = statements[index + direction];
    if (index < 0 || !neighbor) return;
    const selected = statements[index];
    const [left, right] = direction < 0 ? [neighbor, selected] : [selected, neighbor];
    const formerEnd = statementEnd(left);
    const rightEnd = statementEnd(right);
    const onRightLine = source.slice(rightEnd).split(/\r?\n/, 1)[0];
    // Refuse to cross a delimiter directive or comments with uncertain ownership.
    if (left.delimiter !== right.delimiter || !left.terminated ||
        [left, right].some(span => /\S/.test(source.slice(span.start, span.codeStart)) ||
          /\S/.test(source.slice(span.codeEnd, span.end))) ||
        /\S/.test(source.slice(formerEnd, right.codeStart)) || /^\s*(?:--|#|\/\*)/.test(onRightLine)) return;
    return planSwap(source, left, right, selection, selected);
  } catch { return undefined; }
}

function completeStatement(source, selection, options) {
  if (selection.anchor !== selection.active) return;
  try {
    const statements = scriptStatements(source, options, true);
    const index = selectedSpan(statements, selection);
    const span = statements[index];
    if (!span || span.delimiter !== ';') return;
    const last = span.tokens.at(-1), before = span.tokens.at(-2);
    const missing = span.tokens.filter(token => symbol(token, '(') && token.close === undefined).length;
    if (missing && (span.terminated || selection.active < span.codeEnd)) return;
    if (!span.terminated && (span.tokens.length < 2 || unfinishedWords.has(word(last)) ||
        last.kind === 'symbol' && !symbol(last, ')') &&
        !(symbol(last, '*') && (word(before) === 'SELECT' || symbol(before, '.'))))) return;

    const punctuation = span.terminated ? '' : ')'.repeat(missing) + span.delimiter;
    if (punctuation) {
      // Verify the inserted parentheses and terminator reach the lexer as code.
      const completed = sourceTokens(source.slice(span.codeStart, span.codeEnd) + punctuation, options);
      if (!symbol(completed.at(-1), ';') || completed.slice(0, -1).some(token => symbol(token, ';'))) return;
      if (word(completed[0]) === 'SELECT') {
        for (let i = 1; i < completed.length; i++) {
          if (symbol(completed[i], '(')) i = completed[i].close;
          else if (word(completed[i]) === 'SELECT' && !completed.slice(Math.max(0, i - 2), i)
            .some(token => ['UNION', 'INTERSECT', 'EXCEPT'].includes(word(token)))) return;
        }
      }
    }
    const end = span.terminated ? statementEnd(span) : span.codeEnd;
    const newline = source.indexOf('\n', end);
    const following = statements[index + 1];
    const sameLineCode = following && (newline < 0 || following.codeStart < newline);
    const firstLineStart = source.lastIndexOf('\n', span.codeStart - 1) + 1;
    const indent = /^[ \t]*/.exec(source.slice(firstLineStart, span.codeStart))[0];
    const lineEnding = options.eol ?? (source.includes('\r\n') ? '\r\n' : '\n');
    const oldText = source.slice(span.codeStart, end);
    let completed = oldText + punctuation;
    try {
      completed = formatSql(completed, { ...options, eol: lineEnding });
    } catch { /* Completion may still add syntax when the formatter cannot preserve this statement. */ }
    const edits = [];
    let caret;
    if (sameLineCode) {
      if (/\S/.test(source.slice(end, following.codeStart))) return;
      const text = completed + lineEnding + indent;
      edits.push({ start: span.codeStart, end: following.codeStart, text });
      caret = span.codeStart + text.length;
    } else if (newline < 0 && end === source.length) {
      const text = completed + lineEnding + indent;
      edits.push({ start: span.codeStart, end, text });
      caret = span.codeStart + text.length;
    } else {
      if (completed !== oldText) edits.push({ start: span.codeStart, end, text: completed });
      const delta = completed.length - oldText.length;
      if (newline < 0) {
        edits.push({ start: source.length, end: source.length, text: lineEnding + indent });
        caret = source.length + delta + lineEnding.length + indent.length;
      } else {
        caret = newline + 1 + delta;
      }
    }
    return { edits, anchor: caret, active: caret };
  } catch { return undefined; }
}

function commaLists(tokens) {
  const lists = [];
  function append(first, limit, endsList) {
    const elements = [];
    let start = first;
    function item(end) {
      if (start < end) elements.push({ start: tokens[start].start, end: tokens[end - 1].end });
    }
    for (let i = first; i < limit; i++) {
      const token = tokens[i];
      if (endsList?.(token)) {
        if (i === start) return;
        item(i);
        break;
      }
      if (symbol(token, ',') || symbol(token, ')')) {
        if (start === i) return;
        item(i);
        start = i + 1;
        if (symbol(token, ')')) break;
      } else if (symbol(token, '(')) {
        if (token.close >= limit) return;
        i = token.close;
      }
      if (i + 1 === limit) {
        if (start >= limit) return;
        item(limit);
      }
    }
    if (elements.length > 1) lists.push(elements);
  }
  for (const [index, token] of tokens.entries()) {
    const head = word(token);
    if (head === 'SELECT') {
      let first = index + 1;
      while (selectModifiers.has(word(tokens[first]))) first++;
      append(first, tokens.length, item => listBoundary.has(word(item)));
    } else if ((head === 'ORDER' || head === 'GROUP') && word(tokens[index + 1]) === 'BY') {
      append(index + 2, tokens.length, item => listBoundary.has(word(item)));
    } else if (symbol(token, '(') && Number.isInteger(token.close)) {
      const preceding = tokens[index - 1];
      if ((preceding?.kind === 'identifier' || preceding?.kind === 'word' && !notACall.has(word(preceding))) &&
          ['SELECT', 'WITH', 'CALL'].includes(word(tokens[0]))) append(index + 1, token.close);
    }
  }
  return lists;
}

function moveElement(source, selection, direction, options) {
  try {
    const statements = scriptStatements(source, options);
    const span = statements[selectedSpan(statements, selection, statement => statement.codeEnd)];
    if (!span || !['SELECT', 'WITH', 'CALL'].includes(word(span.tokens[0]))) return;
    const lists = commaLists(span.tokens).map(elements => elements.map(item => ({
      codeStart: span.start + item.start, codeEnd: span.start + item.end
    })));
    const candidates = lists.flatMap(elements => {
      const index = selectedSpan(elements, selection, item => item.codeEnd);
      return index < 0 ? [] : [{ elements, index, width: elements.at(-1).codeEnd - elements[0].codeStart }];
    }).sort((a, b) => a.width - b.width);
    const match = candidates[0];
    if (!match) return;
    const { elements, index } = match;
    const neighbor = elements[index + direction];
    if (!neighbor) return;
    const selected = elements[index];
    const [left, right] = direction < 0 ? [neighbor, selected] : [selected, neighbor];
    if (!/^\s*,\s*$/.test(source.slice(left.codeEnd, right.codeStart))) return;
    return planSwap(source, left, right, selection, selected);
  } catch { return undefined; }
}

module.exports = { completeStatement, moveStatement, moveElement };
