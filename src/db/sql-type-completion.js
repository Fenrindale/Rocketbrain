'use strict';

const { analyzeSql, dbType, scopeAt, sourceLayout } = require('./sql-analysis');
const { joinedCompletionContext } = require('./sql-dml-usages');
const { insertTarget, generated, automatic } = require('./sql-insert-target');
const { closeSuggestions } = require('../close-suggestions');

const COMMAND = 'rocketbrain.sql.completeMatchingType';
const comparison = new Set(['=', '<=>', '<>', '!=', '>', '<', '>=', '<=']);
const clauseStart = new Set(['WHERE', 'ON', 'AND', 'OR', 'HAVING', '(']);
const clauseEnd = new Set([';', ')', 'AND', 'OR', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'UNION', 'WINDOW', 'FOR', 'JOIN']);
const names = token => token?.kind === 'word' || token?.kind === 'identifier';
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const word = (token, value) => token?.kind === 'word' && token.upper === value;
const families = new Set(['integer', 'decimal', 'floating', 'string', 'binary', 'temporal', 'json']);
const sameName = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const backtick = String.fromCharCode(96);
const quoteIdentifier = value => backtick + value.replaceAll(backtick, backtick.repeat(2)) + backtick;
const scalar = (family, dbType) => ({ family, dbType });
const numeric = { families: ['integer', 'decimal', 'floating'], dbType: 'numeric' };
const string = scalar('string', 'character');
const integer = scalar('integer', 'integer');
const stringFunctions = new Set(['LOWER', 'UPPER', 'LCASE', 'UCASE', 'CHAR_LENGTH', 'CHARACTER_LENGTH', 'LENGTH']);
const numericFunctions = new Set(['ABS', 'SUM', 'AVG']);
const castAliases = new Map([
  ['SIGNED', 'bigint'], ['UNSIGNED', 'bigint'], ['DECIMAL', 'decimal'], ['CHAR', 'char'], ['NCHAR', 'char'],
  ['BINARY', 'binary'], ['DATE', 'date'], ['DATETIME', 'datetime'], ['TIME', 'time']
]);
const selectModifiers = new Set(['ALL', 'DISTINCT', 'DISTINCTROW', 'HIGH_PRIORITY', 'STRAIGHT_JOIN',
  'SQL_SMALL_RESULT', 'SQL_BIG_RESULT', 'SQL_BUFFER_RESULT', 'SQL_CACHE', 'SQL_NO_CACHE', 'SQL_CALC_FOUND_ROWS']);
const projectionEnd = new Set(['FROM', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'WINDOW', 'INTO', 'FOR', 'LOCK', 'PROCEDURE', 'QUALIFY']);
const setOperators = new Set(['UNION', 'INTERSECT', 'EXCEPT']);

function compatible(expected, candidate) {
  if (!expected || !candidate) return false;
  if (expected.families) return expected.families.includes(candidate.family);
  if (!families.has(expected.family) || candidate.family !== expected.family) return false;
  if (expected.family !== 'temporal') return true;
  return typeof expected.dbType === 'string' && typeof candidate.dbType === 'string' &&
    expected.dbType.split('(')[0].toLowerCase() === candidate.dbType.split('(')[0].toLowerCase();
}

function completionSlot(text, offset, options) {
  if (!Number.isInteger(offset) || offset < 0 || offset > text.length) return;
  let layout;
  try { layout = sourceLayout(text, options, { allowIncompleteParentheses: true }); }
  catch { return; }
  const { tokens, nonCode } = layout;
  if (nonCode.some(span => offset >= span.start && (offset < span.end || offset === span.end &&
      (text[span.start] === '#' || text.startsWith('--', span.start))))) return;
  let index = tokens.findIndex(token => token.end > offset || token.kind === 'word' && token.end === offset);
  if (index < 0) index = tokens.length;
  const right = tokens[index];
  const occupied = right?.kind === 'word' && offset > right.start && !clauseEnd.has(right.upper);
  if (right && offset > right.start && !occupied) return;
  const explicit = symbol(tokens[index - 1], '.') && names(tokens[index - 2]);
  const operand = index - (explicit ? 2 : 0);
  const start = occupied ? right.start : offset;
  return { tokens, operand, after: index + Number(occupied), start, end: occupied ? right.end : offset,
    expressionStart: tokens[operand]?.start < offset && explicit ? tokens[operand].start : start,
    qualifier: explicit ? tokens[index - 2].value : undefined, prefix: text.slice(start, offset).toLowerCase() };
}

function topIndexes(tokens, start, end, predicate) {
  const result = [];
  for (let i = start; i < end; i++) {
    if (symbol(tokens[i], '(') && Number.isInteger(tokens[i].close) && tokens[i].close < end) i = tokens[i].close;
    else if (predicate(tokens[i])) result.push(i);
  }
  return result;
}

function enclosingGroup(tokens, at) {
  for (let i = at - 1; i >= 0; i--) {
    if (symbol(tokens[i], '(') && (!Number.isInteger(tokens[i].close) || tokens[i].close >= at)) return i;
  }
  return -1;
}

function argument(slot, open) {
  const { tokens, operand, after } = slot;
  if (open < 0 || operand <= open) return;
  const commas = topIndexes(tokens, open + 1, operand, token => symbol(token, ','));
  const boundary = commas.at(-1) ?? open;
  if (boundary !== operand - 1 || tokens[open].close < after) return;
  return commas.length;
}

function builtin(tokens, open) {
  const name = tokens[open - 1];
  if (name?.kind !== 'word' || !symbol(tokens[open], '(') || name.end !== tokens[open].start ||
      symbol(tokens[open - 2], '.')) return;
  return name.upper;
}

function castType(tokens, open) {
  const close = tokens[open].close;
  if (!Number.isInteger(close)) return;
  const [as, extra] = topIndexes(tokens, open + 1, close, token => word(token, 'AS'));
  if (!Number.isInteger(as) || extra !== undefined) return;
  const target = tokens[as + 1];
  if (target?.kind !== 'word') return;
  const type = castAliases.get(target.upper);
  if (!type) return;
  const tail = as + 2;
  const integerWord = ['SIGNED', 'UNSIGNED'].includes(target.upper) && tail + 1 === close && word(tokens[tail], 'INTEGER');
  if (tail !== close && !integerWord) {
    const length = tokens[tail];
    if (!['DECIMAL', 'CHAR', 'NCHAR', 'BINARY', 'DATETIME', 'TIME'].includes(target.upper) ||
        !symbol(length, '(') || length.close !== close - 1 || tokens[tail + 1]?.kind !== 'number') return;
    const single = length.close === tail + 2;
    const scale = target.upper === 'DECIMAL' && length.close === tail + 4 &&
      symbol(tokens[tail + 2], ',') && tokens[tail + 3]?.kind === 'number';
    if (!single && !scale) return;
  }
  return { as, type: dbType(type) };
}

function functionInput(slot) {
  const { tokens, operand, after } = slot;
  const open = enclosingGroup(tokens, operand);
  const index = argument(slot, open);
  if (!Number.isInteger(index)) return;
  const name = builtin(tokens, open);
  const next = tokens[after];
  if (name === 'CAST' && index === 0) {
    const cast = castType(tokens, open);
    if (cast?.as === after) return cast.type;
  }
  if (next && !symbol(next, ',') && !symbol(next, ')')) return;
  if (index === 0 && stringFunctions.has(name)) return string;
  if (index === 0 && numericFunctions.has(name)) return numeric;
  if (['SUBSTRING', 'SUBSTR'].includes(name) && index < 3) return index === 0 ? string : integer;
  if (name === 'REPLACE' && index < 3 || ['CONCAT', 'CONCAT_WS'].includes(name)) return string;
}

function boundColumn(scope, name, qualifier) {
  const matches = scope.relations
    .filter(relation => !qualifier || sameName(qualifier, relation.alias))
    .flatMap(relation => relation.columns.filter(column => sameName(name, column.name)));
  if (matches.length === 1) return matches[0].type;
}

function operandEndingAt(tokens, end) {
  if (symbol(tokens[end - 1], ')') && Number.isInteger(tokens[end - 1].open)) {
    const open = tokens[end - 1].open;
    return builtin(tokens, open) ? open - 1 : open;
  }
  if (names(tokens[end - 1]) && symbol(tokens[end - 2], '.') && names(tokens[end - 3])) return end - 3;
  if (tokens[end - 1]?.kind === 'string' && ['DATE', 'TIME', 'TIMESTAMP'].includes(tokens[end - 2]?.upper)) return end - 2;
  return end - 1;
}

function operandStartingAt(tokens, start) {
  if (builtin(tokens, start + 1) && Number.isInteger(tokens[start + 1]?.close)) return tokens[start + 1].close + 1;
  if (symbol(tokens[start], '(') && Number.isInteger(tokens[start].close)) return tokens[start].close + 1;
  if (names(tokens[start]) && symbol(tokens[start + 1], '.') && names(tokens[start + 2])) return start + 3;
  if (['DATE', 'TIME', 'TIMESTAMP'].includes(tokens[start]?.upper) && tokens[start + 1]?.kind === 'string') return start + 2;
  return start + 1;
}

function operandType(tokens, start, end, scope) {
  while (symbol(tokens[start], '(') && tokens[start].close === end - 1) {
    start++;
    end--;
  }
  if (start < 0 || end <= start) return;
  const first = tokens[start];
  if (tokens[start + 1]?.close === end - 1) {
    const name = builtin(tokens, start + 1);
    if (name === 'CAST') return castType(tokens, start + 1)?.type;
    if (['LOWER', 'UPPER', 'LCASE', 'UCASE', 'CONCAT', 'CONCAT_WS', 'REPLACE', 'SUBSTRING', 'SUBSTR'].includes(name)) return string;
    if (['CHAR_LENGTH', 'CHARACTER_LENGTH', 'LENGTH', 'COUNT'].includes(name)) return integer;
  }
  if (end === start + 3 && names(first) && symbol(tokens[start + 1], '.') && names(tokens[start + 2])) {
    return boundColumn(scope, tokens[start + 2].value, first.value);
  }
  if (end === start + 2 && ['DATE', 'TIME', 'TIMESTAMP'].includes(first?.upper) && tokens[start + 1].kind === 'string') {
    return dbType(first.upper.toLowerCase());
  }
  if (end === start + 1) {
    if (first?.kind === 'number') return /[.eE]/.test(first.value) ? dbType('decimal') : integer;
    if (first?.kind === 'string') return string;
    if (names(first)) return boundColumn(scope, first.value);
  }
}

const endOfPredicate = token => !token || clauseEnd.has(token.upper);
const compareSymbol = token => token?.kind === 'symbol' && comparison.has(token.value);
const startsPredicate = token => Boolean(token && clauseStart.has(token.upper || token.value));

function leftPredicateType(tokens, operator, scope, negative) {
  const end = operator - Number(negative && word(tokens[operator - 1], 'NOT'));
  const start = operandEndingAt(tokens, end);
  if (startsPredicate(tokens[start - 1])) return operandType(tokens, start, end, scope);
}

function predicateType(slot, scope) {
  const { tokens, operand, after } = slot;
  const previous = tokens[operand - 1], next = tokens[after];
  if (compareSymbol(previous) && endOfPredicate(next)) return leftPredicateType(tokens, operand - 1, scope, false);
  if (word(previous, 'BETWEEN') && (!next || word(next, 'AND'))) return leftPredicateType(tokens, operand - 1, scope, true);
  if (word(previous, 'AND') && endOfPredicate(next)) {
    const start = operandEndingAt(tokens, operand - 1);
    if (word(tokens[start - 1], 'BETWEEN') && (operandType(tokens, start, operand - 1, scope) ||
        ['number', 'string', 'parameter'].includes(tokens[start]?.kind))) {
      return leftPredicateType(tokens, start - 1, scope, true);
    }
  }
  if (symbol(previous, '(') || symbol(previous, ',')) {
    const open = enclosingGroup(tokens, operand);
    const direct = Number.isInteger(argument(slot, open));
    if (direct && word(tokens[open - 1], 'IN') && !['SELECT', 'WITH'].some(key => word(tokens[open + 1], key)) &&
        (!next || symbol(next, ',') || symbol(next, ')'))) return leftPredicateType(tokens, open - 1, scope, true);
  }
  if (!startsPredicate(previous)) return;
  if (compareSymbol(next)) {
    const end = operandStartingAt(tokens, after + 1);
    if (endOfPredicate(tokens[end])) return operandType(tokens, after + 1, end, scope);
  }
  const between = word(next, 'NOT') ? after + 1 : after;
  if (word(tokens[between], 'BETWEEN')) {
    const lower = between + 1, lowEnd = operandStartingAt(tokens, lower);
    if (!word(tokens[lowEnd], 'AND')) return;
    const upper = lowEnd + 1, highEnd = operandStartingAt(tokens, upper);
    if (!endOfPredicate(tokens[highEnd])) return;
    const low = operandType(tokens, lower, lowEnd, scope), high = operandType(tokens, upper, highEnd, scope);
    if (compatible(low, high)) return low;
  }
}

function insertValue(slot, target, options) {
  const { tokens, operand, after, qualifier } = slot;
  const rows = target.source + 1;
  if (qualifier || operand < rows) return;
  const open = enclosingGroup(tokens, operand);
  const index = argument(slot, open);
  if (!Number.isInteger(index) || index >= target.columns.length ||
      tokens[after] && !symbol(tokens[after], ',') && !symbol(tokens[after], ')')) return;
  let at = rows;
  while (at <= open) {
    if (word(tokens[at], 'ROW') && options.dialect !== 'mariadb') at++;
    if (!symbol(tokens[at], '(')) return;
    if (at === open) {
      if (['SELECT', 'WITH'].some(key => word(tokens[open + 1], key))) return;
      const offsets = [open, ...topIndexes(tokens, open + 1, operand, token => symbol(token, ','))];
      const prior = target.columns.slice(0, index).filter((column, i) =>
        offsets[i] + 1 < offsets[i + 1] && !automatic(column) && !generated(column));
      return { expected: dbType(target.columns[index].type), target: target.columns[index], alias: target.table, prior };
    }
    const close = tokens[at].close;
    if (!Number.isInteger(close) || !symbol(tokens[close + 1], ',')) return;
    at = close + 2;
  }
}

function projectionRanges(tokens, select, end) {
  if (!word(tokens[select], 'SELECT')) return;
  let first = select + 1;
  while (selectModifiers.has(tokens[first]?.upper)) first++;
  const limit = topIndexes(tokens, first, end, token => projectionEnd.has(token.upper))[0] ?? end;
  const cuts = [first - 1, ...topIndexes(tokens, first, limit, token => symbol(token, ',')), limit];
  const parts = cuts.slice(1).map((stop, index) => [cuts[index] + 1, stop]);
  if (parts.some(([start, stop]) => start + 1 === stop && symbol(tokens[start], '*') ||
    stop > start + 2 && symbol(tokens[stop - 2], '.') && symbol(tokens[stop - 1], '*'))) return;
  return parts;
}

function selectProjection(slot, from, end, columns, scope, startOffset) {
  const { tokens, operand, after } = slot;
  const first = topIndexes(tokens, from, end, token => word(token, 'SELECT'))[0];
  if (first === undefined) return;
  const sets = topIndexes(tokens, first, end, token => setOperators.has(token.upper));
  if (sets.some(index => !word(tokens[index], 'UNION'))) return;
  const starts = [first, ...sets.map(index => index + (
    ['ALL', 'DISTINCT'].some(keyword => word(tokens[index + 1], keyword)) ? 2 : 1))];
  const arms = starts.map((start, index) => projectionRanges(tokens, start, sets[index] ?? end));
  if (arms.some(parts => !parts || parts.length > columns.length)) return;
  const active = starts.findIndex(index => tokens[index].start - startOffset === scope.start);
  if (active < 0) return;
  const column = arms[active].findIndex(([start, stop]) => start === operand &&
    (after === stop || after + 2 === stop && word(tokens[after], 'AS') && names(tokens[after + 1])));
  if (column < 0) return;
  if (sets.length && arms.some((parts, arm) => parts.length !== columns.length ||
    parts.some(([start, stop], position) => start === stop && !(arm === active && position === column)))) return;
  return columns[column];
}

function insertSelect(text, slot, target, options, catalog) {
  const { tokens, operand, expressionStart, end: expressionEnd } = slot;
  const from = target.source;
  if (!word(tokens[from], 'SELECT') && !word(tokens[from], 'WITH')) return;
  const boundaries = topIndexes(tokens, from, tokens.length, token => symbol(token, ';') ||
    word(token, 'RETURNING') || word(token, 'ON'));
  const end = boundaries.find(at => !word(tokens[at], 'ON') ||
    ['DUPLICATE', 'KEY', 'UPDATE'].every((key, index) => word(tokens[at + index + 1], key))) ?? tokens.length;
  const endOffset = tokens[end]?.start ?? text.length;
  if (operand < from || operand > end || expressionEnd > endOffset) return;
  const startOffset = tokens[from].start;
  // Bind the actual SELECT sources while the current expression is still an incomplete identifier.
  const query = text.slice(startOffset, expressionStart) + ' NULL ' + text.slice(expressionEnd, endOffset);
  const model = analyzeSql(query, catalog, options);
  if (model.state === 'invalid') return;
  const scope = scopeAt(model, expressionStart - startOffset + 1);
  if (!scope) return;
  const column = selectProjection(slot, from, end, target.columns, scope, startOffset);
  return { scope, column };
}

function updateScope(text, slot, options, catalog) {
  if (!catalog) return;
  const context = joinedCompletionContext(text, options, { kind: 'read' }, slot);
  if (!context) return;
  const scope = scopeAt(analyzeSql(context.query, catalog, options), 0);
  if (scope) return { scope, assignment: context.assignment };
}

function columnChoices(relations, expected, slot, unqualified = false) {
  const { qualifier, prefix } = slot;
  const choices = [], counts = new Map();
  for (const relation of relations) {
    if (typeof relation.alias !== 'string' || !relation.alias || qualifier && !sameName(qualifier, relation.alias)) continue;
    for (const column of relation.columns) {
      if (typeof column.name !== 'string' || !column.name.toLowerCase().startsWith(prefix)) continue;
      const qualifiedName = relation.alias.toLowerCase() + '\0' + column.name.toLowerCase();
      counts.set(qualifiedName, (counts.get(qualifiedName) || 0) + 1);
      if (!compatible(expected, column.type)) continue;
      choices.push({
        label: column.name, description: relation.alias + ' · ' + (column.type.dbType || column.type.family),
        qualifiedName, insert: (qualifier || unqualified ? '' : quoteIdentifier(relation.alias) + '.') + quoteIdentifier(column.name)
      });
    }
  }
  return choices.filter(choice => counts.get(choice.qualifiedName) === 1);
}

function insertLiterals(expected, target, prefix, defaults = true) {
  const values = [];
  if (defaults && (generated(target) || automatic(target) || target.defaultValue != null || target.nullable)) values.push('DEFAULT');
  if (!generated(target)) {
    if (target.nullable) values.push('NULL');
    const literal = { integer: '0', decimal: '0.0', floating: '0e0', string: "''", binary: "X''", json: 'JSON_OBJECT()' }[expected.family];
    if (literal) values.push(literal);
    const temporal = { date: 'CURRENT_DATE', datetime: 'CURRENT_TIMESTAMP', timestamp: 'CURRENT_TIMESTAMP', time: 'CURRENT_TIME' };
    if (expected.family === 'temporal' && temporal[expected.dbType.split('(')[0].toLowerCase()]) {
      values.push(temporal[expected.dbType.split('(')[0].toLowerCase()]);
    }
  }
  return values.filter(value => value.toLowerCase().startsWith(prefix)).map(value =>
    ({ label: value, description: target.name + ' · ' + expected.dbType, insert: value }));
}

function comparisonCompletion(model, offset, options = {}, catalog) {
  const slot = completionSlot(model.text, offset, options);
  if (!slot) return;
  const { tokens, operand, start, end } = slot;
  let choices, expected;
  const target = word(tokens[0], 'INSERT') ? insertTarget(tokens, catalog, options) : undefined;
  if (word(tokens[0], 'INSERT') && !target) return;
  if (target && ['VALUES', 'VALUE'].some(key => word(tokens[target.source], key))) {
    const value = insertValue(slot, target, options);
    if (!value || !families.has(value.expected.family)) return;
    expected = value.expected;
    const columns = generated(value.target) ? [] : value.prior.map(column => ({ name: column.name, type: dbType(column.type) }));
    choices = [...columnChoices([{ alias: value.alias, columns }], expected, slot, true), ...insertLiterals(expected, value.target, slot.prefix)];
  } else {
    const update = word(tokens[0], 'UPDATE') ? updateScope(model.text, slot, options, catalog) : undefined;
    const select = target && insertSelect(model.text, slot, target, options, catalog);
    const scope = select?.scope || update?.scope || scopeAt(model, start) || scopeAt(model, tokens[operand - 1]?.end);
    if (!scope || scope.partial || scope.relations.some(relation => !relation.complete || typeof relation.alias !== 'string') ||
        new Set(scope.relations.map(relation => relation.alias.toLowerCase())).size !== scope.relations.length) return;
    const write = update?.assignment;
    const destination = select?.column;
    const writable = destination && !generated(destination);
    expected = functionInput(slot) || predicateType(slot, scope) ||
      (write && boundColumn(scope, write.column.value, write.qualifier?.value)) || (writable && dbType(destination.type));
    if (!expected || !expected.families && !families.has(expected.family)) return;
    choices = columnChoices(scope.relations, expected, slot);
    if (writable && !slot.qualifier) choices.push(...insertLiterals(expected, destination, slot.prefix, false));
  }
  if (choices.length > 160) return;
  return { start, end, expected: expected.dbType || expected.family, choices };
}

function routineArgument(slot, options, catalog) {
  if (catalog?.coverage?.routines !== 'loaded' || !Array.isArray(catalog.routines) ||
      typeof catalog.database !== 'string' || !Array.isArray(options.sqlMode) || options.sqlMode.includes('ORACLE')) return;
  const { tokens, operand, after } = slot;
  const open = enclosingGroup(tokens, operand);
  const position = argument(slot, open);
  if (!Number.isInteger(position) || position >= 32 ||
      tokens[after] && !symbol(tokens[after], ',') && !symbol(tokens[after], ')')) return;
  const name = tokens[open - 1], qualified = symbol(tokens[open - 2], '.');
  const first = open - (qualified ? 3 : 1);
  if (!names(name) || symbol(tokens[first - 1], '.')) return;
  const call = word(tokens[0], 'CALL');
  if (call && (first !== 1 || options.dialect === 'mariadb' && qualified)) return;
  if (!call && (!qualified || !['SELECT', 'WITH'].some(key => word(tokens[0], key)))) return;
  if (qualified) {
    const schema = tokens[first];
    if (!names(schema) || !(options.tableNameCaseSensitive === false
      ? sameName(schema.value, catalog.database) : schema.value === catalog.database)) return;
    // MariaDB can resolve the first component as a package in the current database.
    if (options.dialect === 'mariadb' && catalog.routines.some(item =>
      ['PACKAGE', 'PACKAGE BODY'].includes(item.type) && sameName(item.name, schema.value))) return;
  }
  const kind = call ? 'PROCEDURE' : 'FUNCTION';
  const [routine, duplicate] = catalog.routines.filter(item => item.type === kind && sameName(item.name, name.value));
  if (routine && !duplicate) return { target: { schema: catalog.database, name: routine.name, kind }, position };
}

async function routineArgumentCompletion(model, offset, options, catalog, read) {
  const slot = completionSlot(model.text, offset, options);
  const request = slot && routineArgument(slot, options, catalog);
  if (!request) return;
  const procedure = request.target.kind === 'PROCEDURE';
  const scope = procedure ? undefined : scopeAt(model, slot.start) || scopeAt(model, slot.tokens[slot.operand - 1]?.end);
  if (!procedure && (!scope || scope.partial || scope.relations.some(relation => !relation.complete))) return;
  const declared = await read(request.target);
  const parameter = declared?.[request.position];
  if (parameter?.mode !== 'IN' || parameter.ordinal !== request.position + 1 || typeof parameter.type !== 'string') return;
  const expected = dbType(parameter.type.toLowerCase());
  if (!families.has(expected.family)) return;
  const choices = scope ? columnChoices(scope.relations, expected, slot) : [];
  if (!slot.qualifier) choices.push(...insertLiterals(expected, parameter, slot.prefix, false));
  if (choices.length > 160) return;
  return { start: slot.start, end: slot.end, expected: expected.dbType, choices };
}

function registerSqlTypeCompletion(vscode, capture, readRoutineArguments) {
  return vscode.commands.registerCommand(COMMAND, async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== 'sql' || editor.selections.length !== 1 || !editor.selection.isEmpty) return;
    const point = editor.selection.active;
    let frame;
    try {
      frame = capture(editor.document, point, { allowDirectRoutine:true });
      if (typeof frame?.then === 'function') frame = await frame;
    } catch { return; }
    if (!frame) return;
    const isCurrent = () => frame.isCurrent() && vscode.window.activeTextEditor === editor &&
      editor.selections.length === 1 && editor.selection.isEmpty && point.isEqual(editor.selection.active);
    if (!isCurrent()) return;
    // Before the server may be asked: the list of the editor would take the Enter in the meantime.
    const closed = closeSuggestions(vscode);
    let picked = comparisonCompletion(frame.model, frame.offset, frame.options, frame.catalog);
    const read = Object.hasOwn(frame, 'readRoutineArguments') ? frame.readRoutineArguments : readRoutineArguments;
    if (!picked?.choices.length && read) {
      try {
        picked = await routineArgumentCompletion(frame.model, frame.offset, frame.options, frame.catalog, read);
      } catch { /* Unavailable metadata leaves the argument untyped. */ }
    }
    await closed;
    if (!isCurrent()) return;
    if (!picked?.choices.length) {
      void vscode.window.showInformationMessage('No type-matching value at this SQL location.');
      return;
    }
    const selected = await vscode.window.showQuickPick(picked.choices, {
      title: 'SQL Type-Matching Completion', placeHolder: 'Expected type ' + picked.expected,
      matchOnDescription: true
    });
    if (!picked.choices.includes(selected) || !isCurrent()) return;
    if (frame.revalidate) {
      try { if (!await frame.revalidate() || !isCurrent()) return; } catch { return; }
    }
    const start = editor.document.positionAt(frame.start + picked.start);
    const end = editor.document.positionAt(frame.start + picked.end);
    return editor.edit(edit => edit.replace(new vscode.Range(start, end), selected.insert));
  });
}

module.exports = { comparisonCompletion, routineArgumentCompletion, registerSqlTypeCompletion, SQL_TYPE_COMPLETION_COMMAND: COMMAND };
