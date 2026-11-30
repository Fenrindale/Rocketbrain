'use strict';

const { sourceLayout, sourceTokens } = require('./sql-analysis');
const { delimiterDirective, formatProgram, programStatementGroups, splitFormatScript } = require('./sql-format-script');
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
const insertModifiers = new Set(['LOW_PRIORITY', 'DELAYED', 'HIGH_PRIORITY', 'IGNORE']);
const isName = token => token?.kind === 'identifier' || token?.kind === 'word';
const notACall = new Set([
  ...unfinishedWords, ...listBoundary, 'TABLE', 'INDEX', 'KEY', 'CHECK', 'CONSTRAINT', 'DEFAULT', 'OVER', 'USING',
  'EXISTS', 'ANY', 'SOME', 'WITHIN', 'CHAR', 'NCHAR', 'BINARY', 'VARCHAR', 'VARBINARY', 'DECIMAL', 'NUMERIC',
  'DOUBLE', 'FLOAT', 'TIME', 'DATE', 'DATETIME', 'TIMESTAMP', 'CAST', 'CONVERT', 'EXTRACT', 'TRIM'
]);
const storedPrograms = new Set(['PROCEDURE', 'FUNCTION', 'TRIGGER', 'EVENT', 'PACKAGE']);
const routineHeads = new Set([...movableHeads, 'IF', 'CASE', 'LOOP', 'WHILE', 'REPEAT', 'RETURN', 'LEAVE',
  'ITERATE', 'SIGNAL', 'RESIGNAL', 'OPEN', 'CLOSE', 'FETCH', 'GET', 'DO']);
const compoundHeads = new Set(['BEGIN', 'IF', 'CASE', 'LOOP', 'WHILE', 'REPEAT']);
const bareRoutineHeads = new Set(['COMMIT', 'ROLLBACK', 'RESIGNAL']);

function scriptStatements(source, options, allowIncompleteParentheses = false) {
  const { statements } = splitFormatScript(source, options, { allowIncompleteParentheses,
    allowUnterminatedDelimiter: allowIncompleteParentheses });
  return statements.map(span => {
    const text = source.slice(span.start, span.end);
    const { tokens, nonCode } = sourceLayout(text, options, { allowIncompleteParentheses });
    if (!tokens.length) throw Error('A SQL statement has no source tokens.');
    if (symbol(tokens[0], '(') || (!movableHeads.has(word(tokens[0])) && span.delimiter === ';')) {
      throw Error('An independent SQL statement boundary could not be established.');
    }
    // Client delimiters protect compound bodies. Without them, the first inner semicolon otherwise looks final.
    const program = (word(tokens[0]) === 'CREATE' && tokens.some(token => storedPrograms.has(word(token)))) ||
      (word(tokens[0]) === 'BEGIN' && word(tokens[1]) === 'NOT' && word(tokens[2]) === 'ATOMIC');
    if (program) {
      formatProgram(text, { ...options, keywordCase: 'preserve', indent: ' ', eol: '\n' });
    }
    return { ...span, text, tokens, nonCode, program, codeStart: span.start + tokens[0].start,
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

function programAt(source, selection, options) {
  const first = Math.min(selection.anchor, selection.active), last = Math.max(selection.anchor, selection.active);
  const { statements } = splitFormatScript(source, options);
  const client = statements.find(span => span.delimiter !== ';' && first >= span.start && last <= span.end);
  const base = client?.start ?? 0;
  const layout = programStatementGroups(client ? source.slice(base, client.end) : source, options);
  if (!layout || first < base + layout.start || last > base + layout.end) return;
  const groups = layout.groups.map(group => group.map(span => ({ kind: span.kind, codeStart: base + span.codeStart,
    codeEnd: base + span.codeEnd, before: base + span.before, end: base + span.end, through: base + span.through })));
  let unit;
  for (const group of groups) {
    const index = selectedSpan(group, selection, span => span.through);
    const selected = group[index];
    if (selected && (!unit || selected.codeStart > unit.selected.codeStart)) unit = { group, index, selected };
  }
  return { unit };
}

function ownedLineEnd(source, end) {
  const match = /^[ \t]*(?:--(?=[ \t\r\n]|$)|#)[^\r\n]*/.exec(source.slice(end));
  return end + (match?.[0].length || 0);
}

function moveProgramStatement(source, selection, direction, unit, options) {
  if (!unit) return;
  const { group, index, selected } = unit;
  const neighbor = group[index + direction];
  if (!neighbor || !validProgramUnit(source, selected, options) || !validProgramUnit(source, neighbor, options)) return;
  const [left, right] = direction < 0 ? [neighbor, selected] : [selected, neighbor];
  const leftEnd = ownedLineEnd(source, left.through), rightEnd = ownedLineEnd(source, right.through);
  const gap = source.slice(leftEnd, right.codeStart);
  const rightTail = source.slice(rightEnd).split(/\r?\n/, 1)[0];
  if (/\S/.test(source.slice(ownedLineEnd(source, left.before), left.codeStart)) || /\S/.test(gap) ||
      /^[ \t]*\/\*/.test(rightTail) || rightEnd > right.through && !gap.includes('\n') ||
      leftEnd > left.through && /\S/.test(rightTail)) return;
  const leftUnit = { ...left, codeEnd: leftEnd }, rightUnit = { ...right, codeEnd: rightEnd };
  return planSwap(source, leftUnit, rightUnit, selection, direction < 0 ? rightUnit : leftUnit);
}

function moveStatement(source, selection, direction, options) {
  if (direction !== -1 && direction !== 1) return;
  try {
    const program = programAt(source, selection, options);
    if (program) return moveProgramStatement(source, selection, direction, program.unit, options);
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

function canTerminate(last, before) {
  return Boolean(last && !unfinishedWords.has(word(last)) && (last.kind !== 'symbol' || symbol(last, ')') ||
    symbol(last, '*') && (word(before) === 'SELECT' || symbol(before, '.'))));
}

function validProgramUnit(source, span, options) {
  if (!routineHeads.has(span.kind)) return false;
  if (compoundHeads.has(span.kind)) return true;
  const tokens = sourceTokens(source.slice(span.codeStart, span.through), options);
  return (tokens.length === 2 && bareRoutineHeads.has(span.kind)) || canTerminate(tokens.at(-2), tokens.at(-3));
}

function repairProgramStatement(source, selection, options) {
  const { active } = selection;
  const { tokens } = sourceLayout(source.slice(0, active), options, { allowIncompleteParentheses: true });
  const last = tokens.at(-1);
  if (!canTerminate(last, tokens.at(-2)) || /\S/.test(source.slice(last.end, active))) return;
  const tail = source.slice(active).split(/\r?\n/, 1)[0];
  if (!/^[ \t]*;?[ \t]*(?:(?:--(?=[ \t]|$)|#).*)?$/.test(tail)) return;
  const existing = /^[ \t]*;/.exec(tail);
  const missing = tokens.filter(token => symbol(token, '(') && token.close === undefined).length;
  if (missing > 16 || !missing && existing) return;
  const punctuation = ')'.repeat(missing) + (existing ? '' : ';');
  const proposed = source.slice(0, last.end) + punctuation + source.slice(last.end);
  const point = { anchor: last.end, active: last.end };
  const program = programAt(proposed, point, options);
  const span = program?.unit?.selected;
  const through = (existing ? active + existing[0].length : last.end) + punctuation.length;
  if (!span || span.codeEnd !== last.end + missing || span.through !== through) return;
  return { program, proposed, inserted: punctuation.length };
}

function planProgramCompletion(source, options, unit, proposed, inserted) {
  const { group, index, selected } = unit;
  if (compoundHeads.has(selected.kind) || !validProgramUnit(proposed, selected, options)) return;
  const start = selected.codeStart;
  const through = selected.through - inserted;
  const lineEnding = options.eol ?? (source.includes('\r\n') ? '\r\n' : '\n');
  const old = source.slice(start, through);
  const original = proposed.slice(start, selected.through);
  let formatted = original;
  try { formatted = formatSql(original, { ...options, eol: lineEnding }); }
  catch { /* The verified punctuation can still be added without formatter changes. */ }
  const edits = formatted === old ? [] : [{ start, end: through, text: formatted }];
  const delta = formatted.length - old.length;
  const following = group[index + 1];
  const next = following && following.codeStart - inserted;
  const newline = source.indexOf('\n', through);
  const lineStart = source.lastIndexOf('\n', start - 1) + 1;
  const indent = /^[ \t]*/.exec(source.slice(lineStart, start))[0];
  if (next !== undefined && (newline < 0 || next < newline)) {
    if (/\S/.test(source.slice(through, next))) return;
    const text = formatted + lineEnding + indent;
    const caret = start + text.length;
    return { edits: [{ start, end: next, text }], anchor: caret, active: caret };
  }
  let caret = next === undefined ? through + delta : next + delta;
  if (next === undefined && newline >= 0 && /^\s*$/.test(source.slice(ownedLineEnd(source, through), newline))) {
    const from = newline + 1;
    const blank = /^[ \t]*(?=\r?\n|$)/.exec(source.slice(from));
    if (blank) caret = from + blank[0].length + delta;
    else {
      edits.push({ start: from, end: from, text: indent + lineEnding });
      caret = from + indent.length + delta;
    }
  }
  return { edits, anchor: caret, active: caret };
}

function completeStatement(source, selection, options) {
  if (selection.anchor !== selection.active) return;
  try {
    let program;
    try { program = programAt(source, selection, options); }
    catch { /* An unfinished routine can be verified after adding candidate punctuation. */ }
    if (program) return program.unit && planProgramCompletion(source, options, program.unit, source, 0);
    let repaired;
    try { repaired = repairProgramStatement(source, selection, options); }
    catch { /* Preserve ordinary completion when the prefix is a partial token. */ }
    if (repaired) return planProgramCompletion(source, options, repaired.program.unit, repaired.proposed, repaired.inserted);
    const statements = scriptStatements(source, options, true);
    const index = selectedSpan(statements, selection);
    const span = statements[index];
    if (!span || !movableHeads.has(word(span.tokens[0]))) return;
    const last = span.tokens.at(-1), before = span.tokens.at(-2);
    const missing = span.tokens.filter(token => symbol(token, '(') && token.close === undefined).length;
    if (missing && (span.terminated || selection.active < span.codeEnd)) return;
    if (!span.terminated && (span.tokens.length < 2 || !canTerminate(last, before))) return;

    const closers = ')'.repeat(missing);
    const punctuation = span.terminated ? '' : closers + span.delimiter;
    if (punctuation) {
      // Verify the inserted parentheses and terminator reach the lexer as code.
      const completed = sourceTokens(source.slice(span.codeStart, span.codeEnd) + closers + ';', options);
      if (!symbol(completed.at(-1), ';') || !span.program && completed.slice(0, -1).some(token => symbol(token, ';'))) return;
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
      const formatOptions = { ...options, eol: lineEnding };
      if (span.delimiter === ';') completed = formatSql(completed, formatOptions);
      else {
        const body = completed.slice(0, -span.delimiter.length);
        const formatted = span.program ? formatProgram(body, formatOptions) : formatSql(body + ';', formatOptions).slice(0, -1);
        if (formatted !== undefined) completed = formatted + span.delimiter;
      }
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
        const afterLine = newline + 1;
        const endOfDirective = source.indexOf('\n', afterLine);
        const directive = delimiterDirective(source.slice(afterLine, endOfDirective < 0 ? source.length : endOfDirective));
        if (directive && following) caret = following.codeStart + delta;
        else if (directive) {
          if (endOfDirective >= 0) caret = endOfDirective + 1 + delta;
          else {
            edits.push({ start: source.length, end: source.length, text: lineEnding });
            caret = source.length + delta + lineEnding.length;
          }
        } else caret = afterLine + delta;
      }
    }
    return { edits, anchor: caret, active: caret };
  } catch { return undefined; }
}

function commaList(tokens, first, limit, endsList) {
  const elements = [];
  let start = first;
  function item(end) {
    if (start < end) elements.push({ start: tokens[start].start, end: tokens[end - 1].end });
  }
  for (let index = first; index < limit; index++) {
    const token = tokens[index];
    if (endsList?.(token)) {
      if (index === start) return;
      item(index);
      break;
    }
    if (symbol(token, ',') || symbol(token, ')')) {
      if (start === index) return;
      item(index);
      start = index + 1;
      if (symbol(token, ')')) break;
    } else if (symbol(token, '(')) {
      if (token.close >= limit) return;
      index = token.close;
    }
    if (index + 1 === limit) {
      if (start >= limit) return;
      item(limit);
    }
  }
  return elements;
}

function commaLists(tokens) {
  const lists = [];
  const root = word(tokens[0]);
  let enclosedUntil = -1;
  function append(first, limit, endsList) {
    const elements = commaList(tokens, first, limit, endsList);
    if (elements?.length > 1) lists.push(elements);
  }
  for (const [index, token] of tokens.entries()) {
    const head = word(token);
    if (head === 'SELECT') {
      let first = index + 1;
      while (selectModifiers.has(word(tokens[first]))) first++;
      append(first, tokens.length, item => listBoundary.has(word(item)));
    } else if ((head === 'ORDER' || head === 'GROUP') && word(tokens[index + 1]) === 'BY') {
      append(index + 2, tokens.length, item => listBoundary.has(word(item)));
    } else if (root === 'UPDATE' && head === 'SET' && index > enclosedUntil) {
      append(index + 1, tokens.length, item => listBoundary.has(word(item)));
    } else if (symbol(token, '(') && Number.isInteger(token.close)) {
      enclosedUntil = Math.max(enclosedUntil, token.close);
      const preceding = tokens[index - 1];
      if (preceding?.kind === 'identifier' || preceding?.kind === 'word' && !notACall.has(word(preceding))) {
        append(index + 1, token.close);
      }
    }
  }
  return lists;
}

function insertSourceTokens(tokens, start) {
  const root = [];
  for (let index = start; index < tokens.length; index++) {
    const head = word(tokens[index]);
    const duplicate = head === 'ON' && ['DUPLICATE', 'KEY', 'UPDATE']
      .every((key, offset) => word(tokens[index + offset + 1]) === key);
    if (head === 'RETURNING' || duplicate) {
      if (index + (duplicate ? 4 : 1) >= tokens.length) return;
      return { root, end: index };
    }
    root.push(index);
    if (symbol(tokens[index], '(')) index = tokens[index].close;
  }
  return { root, end: tokens.length };
}

function selectInsertLists(tokens, start, root, end, count) {
  const first = root.find(index => word(tokens[index]) === 'SELECT');
  if (!Number.isInteger(first) || first !== start && word(tokens[start]) !== 'WITH') return;
  const query = root.filter(index => index >= first);
  if (query.some(index => ['INTERSECT', 'EXCEPT', 'INTO'].includes(word(tokens[index])))) return;
  for (const index of query) {
    if (!['ORDER', 'GROUP'].includes(word(tokens[index])) || word(tokens[index + 1]) !== 'BY') continue;
    const limit = query.find(at => at > index + 1 && listBoundary.has(word(tokens[at]))) ?? end;
    // Positional ordering/grouping can bind a different projection after a swap.
    if (tokens.slice(index + 2, limit).some(token => token.kind === 'number')) return;
  }
  const unions = query.filter(index => word(tokens[index]) === 'UNION');
  const arms = [first, ...unions.map(index => index + (['ALL', 'DISTINCT'].includes(word(tokens[index + 1])) ? 2 : 1))];
  const tokenAt = new Map(tokens.map((token, index) => [token.start, index]));
  const result = [];
  for (const [index, select] of arms.entries()) {
    if (word(tokens[select]) !== 'SELECT') return;
    let first = select + 1;
    while (selectModifiers.has(word(tokens[first]))) first++;
    const limit = query.find(at => at >= first && listBoundary.has(word(tokens[at]))) ?? unions[index] ?? end;
    const elements = commaList(tokens, first, limit);
    if (elements?.length !== count) return;
    for (const { start } of elements) {
      const at = tokenAt.get(start);
      if (symbol(tokens[at], '*') || isName(tokens[at]) && symbol(tokens[at + 1], '.') && symbol(tokens[at + 2], '*')) return;
    }
    result.push(elements);
  }
  return result;
}

function pairedInsertLists(tokens, options) {
  let target = 1;
  while (insertModifiers.has(word(tokens[target]))) target++;
  if (word(tokens[target]) === 'INTO') target++;
  if (!isName(tokens[target])) return;
  let open = target + 1;
  if (symbol(tokens[open], '.') && isName(tokens[open + 1])) open += 2;
  if (!symbol(tokens[open], '(') || tokens.some(token => token.kind === 'parameter')) return;
  const close = tokens[open].close;
  const columns = commaList(tokens, open + 1, close);
  if (!columns || columns.length < 2) return;
  const names = tokens.slice(open + 1, close).filter(token => !symbol(token, ','));
  if (names.length !== columns.length || !names.every(isName) ||
      new Set(names.map(token => token.value.toLowerCase())).size !== names.length) return;
  const start = close + 1;
  const body = insertSourceTokens(tokens, start);
  if (!body) return;
  const { root, end } = body;
  if (['SELECT', 'WITH'].includes(word(tokens[start]))) {
    const projections = selectInsertLists(tokens, start, root, end, columns.length);
    if (projections) return [columns, ...projections];
    return;
  }
  if (!['VALUES', 'VALUE'].includes(word(tokens[start]))) return;
  const groups = [columns];
  const qualifiedRows = word(tokens[start + 1]) === 'ROW';
  if (qualifiedRows && (options?.dialect !== 'mysql' || word(tokens[0]) !== 'INSERT')) return;
  for (let index = start + 1; index < end;) {
    if (qualifiedRows) {
      if (word(tokens[index]) !== 'ROW') return;
      index++;
    }
    const tuple = tokens[index];
    if (!symbol(tuple, '(')) return;
    const values = commaList(tokens, index + 1, tuple.close);
    if (values?.length !== columns.length) return;
    groups.push(values);
    index = tuple.close + 1;
    if (index === end) return groups;
    if (!symbol(tokens[index++], ',')) return;
  }
}

function movePair(source, elements, index, direction, selection) {
  const selected = elements[index], neighbor = elements[index + direction];
  if (!neighbor) return;
  const [left, right] = direction < 0 ? [neighbor, selected] : [selected, neighbor];
  if (!/^\s*,\s*$/.test(source.slice(left.codeEnd, right.codeStart))) return;
  return planSwap(source, left, right, selection, selected);
}

function moveElement(source, selection, direction, options) {
  if (direction !== -1 && direction !== 1) return;
  try {
    const statements = scriptStatements(source, options);
    const span = statements[selectedSpan(statements, selection, statement => statement.codeEnd)];
    if (!span) return;
    const head = word(span.tokens[0]);
    const insertion = head === 'INSERT' || head === 'REPLACE';
    if (!insertion && !['SELECT', 'WITH', 'CALL', 'UPDATE', 'DELETE'].includes(head)) return;
    const groups = insertion ? pairedInsertLists(span.tokens, options) : commaLists(span.tokens);
    const lists = groups?.map(elements => elements.map(item => ({
      codeStart: span.start + item.start, codeEnd: span.start + item.end
    })));
    const candidates = lists?.flatMap(elements => {
      const index = selectedSpan(elements, selection, item => item.codeEnd);
      return index < 0 ? [] : [{ elements, index, width: elements.at(-1).codeEnd - elements[0].codeStart }];
    }).sort((a, b) => a.width - b.width);
    const match = candidates?.[0];
    if (!match) return;
    const { elements, index } = match;
    const primary = movePair(source, elements, index, direction, selection);
    if (!primary || !insertion) return primary;
    const edits = [...primary.edits];
    for (const list of lists) {
      if (list === elements) continue;
      const at = list[index].codeStart;
      const other = movePair(source, list, index, direction, { anchor: at, active: at });
      if (!other) return;
      edits.push(...other.edits);
    }
    return { ...primary, edits: edits.sort((a, b) => a.start - b.start) };
  } catch { return undefined; }
}

module.exports = { completeStatement, moveStatement, moveElement };
