'use strict';

const { analyzeSql, dbType, scopeAt, sourceLayout } = require('./sql-analysis');
const { joinedCompletionContext } = require('./sql-dml-usages');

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

function insertTarget(tokens, catalog, options) {
  if (!catalog || !(options.catalogComplete || catalog.coverage?.columns === 'loaded' && catalog.coverage?.tables === 'loaded')) return;
  let at = 1;
  const modifiers = new Set();
  while (['IGNORE', 'LOW_PRIORITY', 'HIGH_PRIORITY', 'DELAYED'].includes(tokens[at]?.upper)) {
    if (modifiers.has(tokens[at].upper)) return;
    modifiers.add(tokens[at++].upper);
  }
  if (word(tokens[at], 'INTO')) at++;
  const first = tokens[at++];
  if (!names(first)) return;
  let table = first.value;
  const equals = options.tableNameCaseSensitive === false ? sameName : (a, b) => a === b;
  if (symbol(tokens[at], '.')) {
    if (!names(tokens[at + 1]) || !equals(first.value, options.database || catalog.database)) return;
    table = tokens[at + 1].value;
    at += 2;
  }
  const [owner, duplicate] = (catalog.tables || []).filter(item => equals(item.name, table));
  if (duplicate || !owner || !owner.columns?.length || owner.columns.length > 2048) return;
  let columns;
  if (symbol(tokens[at], '(')) {
    const close = tokens[at].close;
    if (!Number.isInteger(close)) return;
    const cuts = [at, ...topIndexes(tokens, at + 1, close, token => symbol(token, ',')), close];
    columns = cuts.slice(1).map((end, index) => {
      const start = cuts[index] + 1;
      if (start + 1 !== end || !names(tokens[start])) return;
      const matches = owner.columns.filter(column => sameName(column.name, tokens[start].value));
      if (matches.length === 1) return matches[0];
    });
    if (columns.some(column => !column) || new Set(columns).size !== columns.length) return;
    at = close + 1;
  } else {
    const ordered = [...owner.columns].sort((a, b) => a.ordinal - b.ordinal);
    if (!ordered.every((column, index) => column.ordinal === index + 1 && typeof column.extra === 'string')) return;
    columns = ordered.filter(column => !/\bINVISIBLE\b/i.test(column.extra));
  }
  if (word(tokens[at], 'VALUES') || word(tokens[at], 'VALUE')) return { table, columns, rows: at + 1 };
}

const generated = column => /\b(?:VIRTUAL|STORED|PERSISTENT)\s+GENERATED\b/i.test(column.extra || '');
const automatic = column => /\bauto_increment\b/i.test(column.extra || '');

function insertValue(slot, catalog, options) {
  const { tokens, operand, after, qualifier } = slot;
  if (qualifier) return;
  const target = insertTarget(tokens, catalog, options);
  if (!target || operand < target.rows) return;
  const open = enclosingGroup(tokens, operand);
  const index = argument(slot, open);
  if (!Number.isInteger(index) || index >= target.columns.length ||
      tokens[after] && !symbol(tokens[after], ',') && !symbol(tokens[after], ')')) return;
  let at = target.rows;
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

function insertLiterals(expected, target, prefix) {
  const values = [];
  if (generated(target) || automatic(target) || target.defaultValue != null || target.nullable) values.push('DEFAULT');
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
  if (word(tokens[0], 'INSERT')) {
    const value = insertValue(slot, catalog, options);
    if (!value || !families.has(value.expected.family)) return;
    expected = value.expected;
    const columns = generated(value.target) ? [] : value.prior.map(column => ({ name: column.name, type: dbType(column.type) }));
    choices = [...columnChoices([{ alias: value.alias, columns }], expected, slot, true), ...insertLiterals(expected, value.target, slot.prefix)];
  } else {
    const update = word(tokens[0], 'UPDATE') ? updateScope(model.text, slot, options, catalog) : undefined;
    const scope = update?.scope || scopeAt(model, start) || scopeAt(model, tokens[operand - 1]?.end);
    if (!scope || scope.partial || scope.relations.some(relation => !relation.complete || typeof relation.alias !== 'string') ||
        new Set(scope.relations.map(relation => relation.alias.toLowerCase())).size !== scope.relations.length) return;
    const write = update?.assignment;
    expected = functionInput(slot) || predicateType(slot, scope) ||
      (write && boundColumn(scope, write.column.value, write.qualifier?.value));
    if (!expected || !expected.families && !families.has(expected.family)) return;
    choices = columnChoices(scope.relations, expected, slot);
  }
  if (choices.length > 160) return;
  return { start, end, expected: expected.dbType || expected.family, choices };
}

function registerSqlTypeCompletion(vscode, capture) {
  return vscode.commands.registerCommand(COMMAND, async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== 'sql' || editor.selections.length !== 1 || !editor.selection.isEmpty) return;
    const point = editor.selection.active;
    const frame = capture(editor.document, point);
    if (!frame) return;
    const picked = comparisonCompletion(frame.model, frame.offset, frame.options, frame.catalog);
    if (!picked?.choices.length) {
      void vscode.window.showInformationMessage('No type-matching value at this SQL location.');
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
