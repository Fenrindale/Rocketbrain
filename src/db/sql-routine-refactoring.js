'use strict';

const { sourceTokens, sourceLayout } = require('./sql-analysis');
const { compoundCreation, splitFormatScript } = require('./sql-format-script');
const { standaloneProcedureCall } = require('./sql-routine-references');

const word = token => token?.kind === 'word' ? token.upper : '';
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const identifier = token => token && ['identifier', 'word'].includes(token.kind);
const normalized = token => token.value.toLowerCase();
const integers = new Set(['TINYINT', 'SMALLINT', 'MEDIUMINT', 'INT', 'INTEGER', 'BIGINT']);
const maximum = 9223372036854775807n;
const minimum = -9223372036854775808n;

function split(tokens, start, end, separator) {
  const groups = [];
  let first = start;
  for (let index = start; index < end; index++) {
    if (symbol(tokens[index], '(')) { index = tokens[index].close; continue; }
    if (symbol(tokens[index], separator)) {
      groups.push(tokens.slice(first, index));
      first = index + 1;
    }
  }
  if (first < end) groups.push(tokens.slice(first, end));
  else if (separator === ',' && first > start) groups.push([]);
  return groups;
}

function routine(source, part, options) {
  if (part.delimiter === ';') throw Error('Use a DELIMITER block for the stored routine source.');
  const text = source.slice(part.start, part.end);
  const parsed = compoundCreation(text, options);
  if (!parsed || !['PROCEDURE', 'FUNCTION'].includes(parsed.type)) throw Error('Use a standalone CREATE PROCEDURE or CREATE FUNCTION draft.');
  const { type, tokens } = parsed;
  let name = tokens[2], schema, opening = 3;
  if (symbol(tokens[3], '.')) { schema = name; name = tokens[4]; opening = 5; }
  const open = tokens[opening];
  if (!identifier(name) || schema && !identifier(schema) || !symbol(open, '(')) throw Error('The routine name or parameter list is incomplete.');
  const groups = split(tokens, opening + 1, open.close, ',');
  const argumentsByName = new Map();
  const parameters = groups.map(original => {
    const explicit = ['IN', 'OUT', 'INOUT'].includes(word(original[0]));
    const param = explicit ? original.slice(1) : original;
    if (param.length !== 2 || !identifier(param[0]) || !integers.has(word(param[1])) || argumentsByName.has(normalized(param[0]))) {
      throw Error('This refactoring supports parameters declared with signed integer types.');
    }
    argumentsByName.set(normalized(param[0]), word(param[1]));
    return { name: param[0].value, mode: explicit ? word(original[0]) : 'IN', start: part.start + original[0].start, end: part.start + original.at(-1).end };
  });
  const header = open.close + 1;
  const start = tokens.findIndex((token, index) => index >= header && word(token) === 'BEGIN');
  const end = tokens.length - (symbol(tokens.at(-1), ';') ? 2 : 1);
  if (word(tokens[end]) !== 'END' || symbol(tokens[start - 1], ':') || !symbol(tokens[end - 1], ';')) {
    throw Error('Use a complete, unlabelled BEGIN … END routine body.');
  }
  const returnType = type === 'FUNCTION' && word(tokens[header]) === 'RETURNS' ? word(tokens[header + 1]) : '';
  if (type === 'FUNCTION' && (!integers.has(returnType) || symbol(tokens[header + 2], '(') || ['UNSIGNED', 'ZEROFILL'].includes(word(tokens[header + 2])))) {
    throw Error('Use a routine whose function return type is a signed integer.');
  }
  return { name: name.value, schema: schema?.value, tokens, type, part, parameters,
    nameStart: part.start + (schema ?? name).start, parameterClose: part.start + tokens[open.close].start,
    argumentsByName, body: split(tokens, start + 1, end, ';') };
}

function selectedExpression(program, selection) {
  const { body, argumentsByName, tokens, part } = program;
  const fields = new Map(argumentsByName);
  let compatible;
  let found;
  let declarationsOpen = true;
  for (const statement of body) {
    const [command, target, type] = statement;
    if (!command) throw Error('Complete each routine statement before refactoring.');
    if (declarationsOpen && word(command) === 'DECLARE' && identifier(target) && integers.has(word(type)) &&
        (statement.length === 3 || word(statement[3]) === 'DEFAULT') && !fields.has(normalized(target))) {
      fields.set(normalized(target), word(type));
      continue;
    }
    declarationsOpen = false;
    const assignment = word(command) === 'SET' && identifier(target) && fields.has(normalized(target)) && symbol(type, '=');
    const returned = word(command) === 'RETURN' && program.type === 'FUNCTION';
    if (!assignment && !returned) throw Error('Use a straight-line routine with local declarations, SET assignments, and a function RETURN.');
    const expression = statement.slice(assignment ? 3 : 1);
    if (!expression.length) throw Error('Complete each routine assignment or return expression.');
    const start = part.start + expression[0].start, end = part.start + expression.at(-1).end;
    if (selection.start === start && selection.end === end) {
      compatible = new Set(fields.keys());
      found = { start, end, statementAt: part.start + command.start, declarationAt: part.start + body[0][0].start, expression };
    }
  }
  if (!found) throw Error('Select the entire right-hand expression of a routine SET or RETURN.');
  if (tokens.some(token => token.kind === 'parameter')) throw Error('Use formal parameters and local variables in the routine body.');
  return { ...found, compatible };
}

function integerExpression(tokens, fields) {
  let cursor = 0;
  const within = value => {
    if (value !== undefined && (value < minimum || value > maximum)) throw Error('The signed integer expression can overflow BIGINT.');
    return value;
  };
  const combine = (left, token, right) => {
    if (left === undefined || right === undefined) return undefined;
    return within(token === '+' ? left + right : token === '-' ? left - right : left * right);
  };
  function primary() {
    const token = tokens[cursor++];
    if (symbol(token, '(')) {
      const value = binary(1);
      if (!symbol(tokens[cursor++], ')')) throw Error('Complete the integer expression before refactoring.');
      return value;
    }
    if (symbol(token, '+') || symbol(token, '-')) {
      const value = primary();
      return within(value === undefined || token.value === '+' ? value : -value);
    }
    if (token?.kind === 'number' && /^\d{1,19}$/.test(token.value)) return within(BigInt(token.value));
    if (identifier(token) && fields.has(normalized(token))) return undefined;
    throw Error('Use signed integer literals or known routine variables with +, - or *.');
  }
  function binary(precedence) {
    let value = primary();
    while (true) {
      const next = tokens[cursor];
      const strength = symbol(next, '*') ? 2 : symbol(next, '+') || symbol(next, '-') ? 1 : 0;
      if (strength < precedence) return value;
      cursor++;
      value = combine(value, next.value, binary(strength + 1));
    }
  }
  if (tokens.length > 64) throw Error('Select a signed integer expression with at most 64 tokens.');
  const value = binary(1);
  if (cursor !== tokens.length) throw Error('Use signed integer literals or known routine variables with +, - or *.');
  return value;
}

function matchingCalls(source, parts, program, options) {
  const calls = [];
  const defaultSchema = options.database;
  const schema = program.schema ?? defaultSchema;
  for (const part of parts) {
    if (part === program.part) continue;
    const tokens = sourceTokens(source.slice(part.start, part.end), options);
    const call = standaloneProcedureCall(tokens, defaultSchema);
    if (call?.schema !== schema || call?.name.toLowerCase() !== program.name.toLowerCase() || part.start < program.part.start) {
      throw Error('Use a script with the routine definition followed only by direct CALLs to that routine.');
    }
    const close = tokens.at(-1);
    if (!symbol(close, ')')) throw Error('Use explicit parentheses in every matching CALL.');
    const groups = split(tokens, close.open + 1, tokens.length - 1, ',');
    if (groups.length !== program.parameters.length || groups.some(group => !group.length)) {
      throw Error('Use explicit parentheses and the current argument count in every CALL.');
    }
    calls.push({ start: part.start, arguments: groups, close: part.start + close.start });
  }
  if (!calls.length) throw Error('Include a matching direct CALL after the procedure definition.');
  return calls;
}

function routineOptions(options) {
  if (!['mysql', 'mariadb'].includes(options.dialect) || options.sqlMode?.includes('ORACLE')) throw Error('Open a MySQL or MariaDB routine draft.');
}

function prepareRoutineRefactor(source, { start, end }, options, mode) {
  routineOptions(options);
  if (!['variable', 'parameter'].includes(mode)) throw Error('Choose a routine refactoring.');
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end > source.length || start >= end) {
    throw Error('Select a complete integer expression in a stored routine.');
  }
  const text = source.slice(start, end);
  const first = start + text.length - text.trimStart().length, last = start + text.trimEnd().length;
  const { statements } = splitFormatScript(source, options);
  const part = statements.find(item => item.start <= first && last <= item.end);
  if (!part) throw Error('Select one expression in a stored routine.');
  const program = routine(source, part, options);
  const selected = selectedExpression(program, { start: first, end: last });
  const expression = source.slice(first, last);
  if (sourceLayout(expression, options).nonCode.length) throw Error('Select an integer expression without comments.');
  const constant = integerExpression(selected.expression, mode === 'variable' ? selected.compatible : new Set());
  let calls;
  if (mode === 'parameter') {
    if (program.type !== 'PROCEDURE') throw Error('Parameter introduction supports standalone procedure drafts with direct CALLs.');
    calls = matchingCalls(source, statements, program, options);
  }
  return {
    mode, name: program.name, callCount: calls?.length ?? 0, suggested: mode === 'variable' ? 'extracted_value' : 'input_value',
    plan(name) {
      if (typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name) ||
          program.tokens.some(token => identifier(token) && normalized(token) === name.toLowerCase())) {
        throw Error('Enter an unused routine identifier of up to 64 letters, digits, or underscores.');
      }
      const quoted = '`' + name + '`';
      const changes = [{ start: first, end: last, text: quoted }];
      const eol = source.includes('\r\n') ? '\r\n' : '\n';
      const padding = at => {
        const prefix = source.slice(source.lastIndexOf('\n', at - 1) + 1, at);
        return /^[ \t]*$/.test(prefix) ? eol + prefix : ' ';
      };
      const insert = (at, text) => {
        const existing = changes.find(change => change.start === at && change.end === at);
        if (existing) existing.text += text;
        else changes.push({ start: at, end: at, text });
      };
      if (mode === 'parameter') {
        const separator = program.parameters.length ? ', ' : '';
        insert(program.parameterClose, separator + 'IN ' + quoted + ' BIGINT');
        for (const call of calls) insert(call.close, separator + constant);
      } else {
        insert(selected.declarationAt, 'DECLARE ' + quoted + ' BIGINT;' + padding(selected.declarationAt));
        insert(selected.statementAt, 'SET ' + quoted + ' = ' + expression + ';' + padding(selected.statementAt));
      }
      return changes;
    }
  };
}

function prepareRoutineSignature(source, offset, options) {
  routineOptions(options);
  const { statements } = splitFormatScript(source, options);
  const part = statements.find(item => item.start <= offset && offset < item.end);
  if (!part) throw Error('Place the caret on a stored procedure declaration.');
  const program = routine(source, part, options);
  if (program.type !== 'PROCEDURE' || offset < program.nameStart || offset > program.parameterClose ||
      program.body.flat().some(token => ['CALL', 'PREPARE', 'EXECUTE'].includes(word(token)))) {
    throw Error('Place the caret on a standalone procedure signature without indirect callers in its body.');
  }
  const inputs = program.parameters.flatMap((parameter, index) => parameter.mode === 'IN' ? [index] : []);
  if (inputs.length < 2) throw Error('Use a procedure with at least two signed integer IN parameters.');
  const parameterText = source.slice(program.parameters[0].start, program.parameterClose);
  if (sourceLayout(parameterText, options).nonCode.length) throw Error('Move signature comments out of parameter ranges before reordering.');
  const calls = matchingCalls(source, statements, program, options);
  const locations = calls.map(call => {
    const spans = call.arguments.map(tokens => ({ start: call.start + tokens[0].start, end: call.start + tokens.at(-1).end }));
    if (sourceLayout(source.slice(spans[0].start, call.close), options).nonCode.length) throw Error('Move argument comments outside the matching CALL before reordering.');
    for (const slot of inputs) {
      const tokens = call.arguments[slot];
      if (tokens.length !== 1 || word(tokens[0]) !== 'NULL') integerExpression(tokens, new Set());
    }
    return spans;
  });
  return { name: program.name, inputs: inputs.map(slot => program.parameters[slot].name), callCount: calls.length,
    plan(from, to) {
      if (![from, to].every(index => Number.isInteger(index) && index >= 0 && index < inputs.length)) throw Error('Choose two valid input positions.');
      const order = [...inputs];
      order.splice(to, 0, ...order.splice(from, 1));
      return [program.parameters, ...locations].flatMap(spans => inputs.flatMap((slot, index) => {
        const move = order[index];
        if (slot === move) return [];
        return [{ start: spans[slot].start, end: spans[slot].end, text: source.slice(spans[move].start, spans[move].end) }];
      }));
    } };
}

module.exports = { prepareRoutineRefactor, prepareRoutineSignature };
