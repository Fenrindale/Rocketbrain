'use strict';

const { analyzeSql, sourceTokens, sourceLayout } = require('./sql-analysis');
const { compoundCreation, splitFormatScript, programStatementGroups } = require('./sql-format-script');
const { standaloneProcedureCall } = require('./sql-routine-references');
const { integerFits, routineScalarType, supportedScalarLiteral } = require('./sql-routine-scalar-types');
const { integerExpression, decimalExpression, exactSubexpression, routineInputArithmetic } = require('./sql-routine-arithmetic');
const { portableScalarConstant } = require('./sql-routine-constant');

const word = token => token?.kind === 'word' ? token.upper : '';
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const identifier = token => token && ['identifier', 'word'].includes(token.kind);
const normalized = token => token.value.toLowerCase();
const modes = new Set(['IN', 'OUT', 'INOUT']);
const compoundHeads = new Set(['BEGIN', 'IF', 'LOOP', 'WHILE', 'REPEAT', 'CASE']);
const storedKinds = new Set(['PROCEDURE', 'FUNCTION', 'TRIGGER', 'EVENT']);
const characteristics = new Set(['DETERMINISTIC', 'NOT', 'LANGUAGE', 'CONTAINS', 'NO', 'READS', 'MODIFIES', 'SQL', 'COMMENT']);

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

function routine(source, part, options, allowFunctionReturn = false) {
  if (part.delimiter === ';' && !allowFunctionReturn) throw Error('Use a DELIMITER block for the stored routine source.');
  const text = source.slice(part.start, part.end);
  const compound = part.delimiter !== ';' ? compoundCreation(text, options) : undefined;
  const flat = allowFunctionReturn && !compound ? sourceTokens(text, options) : [];
  const simple = word(flat[0]) === 'CREATE' && word(flat[1]) === 'FUNCTION';
  if (part.delimiter === ';' && !simple) throw Error('Use a DELIMITER block for the stored routine source.');
  const parsed = compound || (simple && { type: 'FUNCTION', tokens: flat });
  if (!parsed || !['PROCEDURE', 'FUNCTION'].includes(parsed.type)) throw Error('Use a standalone CREATE PROCEDURE or CREATE FUNCTION draft.');
  const { type, tokens } = parsed;
  let name = tokens[2], schema, opening = 3;
  if (symbol(tokens[3], '.')) { schema = name; name = tokens[4]; opening = 5; }
  const open = tokens[opening];
  if (!identifier(name) || schema && !identifier(schema) || !symbol(open, '(')) throw Error('The routine name or parameter list is incomplete.');
  const groups = split(tokens, opening + 1, open.close, ',');
  const argumentsByName = new Map();
  const parameters = groups.map(original => {
    const explicit = modes.has(word(original[0]));
    const param = explicit ? original.slice(1) : original;
    const declared = routineScalarType(param.slice(1));
    if (!identifier(param[0]) || !declared || argumentsByName.has(normalized(param[0])) || type === 'FUNCTION' && explicit) {
      throw Error('Use distinct parameters with supported MySQL and MariaDB scalar types.');
    }
    argumentsByName.set(normalized(param[0]), declared);
    return { name: param[0].value, mode: explicit ? word(original[0]) : 'IN', type: declared,
      start: part.start + original[0].start, end: part.start + original.at(-1).end,
      nameStart: part.start + param[0].start, nameEnd: part.start + param[0].end };
  });
  const header = open.close + 1;
  const bodyHead = simple ? 'RETURN' : 'BEGIN';
  const start = tokens.findIndex((token, index) => index >= header && word(token) === bodyHead);
  const end = tokens.length - (symbol(tokens.at(-1), ';') ? 2 : 1);
  if (start < 0 || !simple && (word(tokens[end]) !== 'END' ||
      symbol(tokens[start - 1], ':') || !symbol(tokens[end - 1], ';'))) {
    throw Error('Use a complete, unlabelled BEGIN … END routine body.');
  }
  if (simple && (start >= end || tokens.slice(header, start).some(token => word(token) === 'BEGIN'))) {
    throw Error('Use a complete scalar RETURN expression or an explicit DELIMITER block.');
  }
  let returnType;
  if (type === 'FUNCTION') {
    const tail = tokens.slice(header + 1, start);
    const last = tail.findIndex(token => characteristics.has(word(token)));
    if (word(tokens[header]) === 'RETURNS') returnType = routineScalarType(last < 0 ? tail : tail.slice(0, last));
    if (!returnType) throw Error('Use a function with a supported scalar return type.');
  }
  return { name: name.value, schema: schema?.value, tokens, type, part, parameters, returnType,
    nameStart: part.start + (schema ?? name).start, parameterOpen: part.start + open.end, parameterClose: part.start + tokens[open.close].start,
    argumentsByName, body: simple ? [tokens.slice(start, end + 1)] : split(tokens, start + 1, end, ';') };
}

function selectedExpression(program, selection) {
  const { body, argumentsByName, tokens, part } = program;
  const fields = new Map(argumentsByName);
  let found;
  let declarationsOpen = true;
  let literalDeclarations = true;
  for (const statement of body) {
    const [command, target, type] = statement;
    if (!command) throw Error('Complete each routine statement before refactoring.');
    if (declarationsOpen && word(command) === 'DECLARE' && identifier(target) && !fields.has(normalized(target))) {
      const defaultAt = statement.findIndex((token, index) => index > 1 && word(token) === 'DEFAULT');
      const declaration = routineScalarType(statement.slice(2, defaultAt < 0 ? undefined : defaultAt));
      if (declaration) {
        fields.set(normalized(target), declaration);
        if (defaultAt >= 0 && !supportedScalarLiteral(statement.slice(defaultAt + 1), declaration)) literalDeclarations = false;
        continue;
      }
    }
    const assignment = word(command) === 'SET' && identifier(target) && fields.has(normalized(target)) && symbol(type, '=');
    const returned = word(command) === 'RETURN' && program.type === 'FUNCTION';
    if (!assignment && !returned) throw Error('Use a straight-line routine with local declarations, SET assignments, and a function RETURN.');
    const expression = statement.slice(assignment ? 3 : 1);
    if (!expression.length) throw Error('Complete each routine assignment or return expression.');
    const start = part.start + expression[0].start, end = part.start + expression.at(-1).end;
    if (selection.start === start && selection.end === end) {
      found = { start, end, statementAt: part.start + command.start, declarationAt: part.start + body[0][0].start, expression,
        type: assignment ? fields.get(normalized(target)) : program.returnType, fields: new Map(fields),
        atEntry: assignment && declarationsOpen && literalDeclarations };
    }
    declarationsOpen = false;
  }
  if (!found) throw Error('Select the entire right-hand expression of a routine SET or RETURN.');
  if (tokens.some(token => token.kind === 'parameter')) throw Error('Use formal parameters and local variables in the routine body.');
  return found;
}

function boundNullPredicate(expression, fields, type) {
  if (!['integer', 'boolean'].includes(type.family)) return;
  const [operand, operator, ...rest] = expression;
  if (!identifier(operand) || !fields.has(normalized(operand)) || word(operator) !== 'IS') return;
  const not = rest.length === 2 && word(rest[0]) === 'NOT';
  if ((rest.length === 1 || not) && word(rest.at(-1)) === 'NULL') return { type: 'TINYINT' };
}

function scopedVariableSelection(program, selection, source, options) {
  const { part, tokens } = program;
  const { groups, branches } = programStatementGroups(source.slice(part.start, part.end), options) || {};
  if (!groups?.[0]?.length || tokens.some(token => token.kind === 'parameter')) return;
  const local = { start: selection.start - part.start, end: selection.end - part.start };
  const containing = groups.flat().filter(statement => statement.codeStart <= local.start && local.end <= statement.codeEnd);
  const target = containing.find(statement => ['SET', 'RETURN'].includes(statement.kind));
  if (!target) return;
  if (containing.some(statement => statement !== target && !compoundHeads.has(statement.kind))) {
    throw Error('Select a SET or RETURN expression inside a routine block, branch, or loop.');
  }
  const branchPath = [];
  for (let index = groups.findIndex(group => group.includes(target)); index !== undefined; index = branches[index].parent) {
    branchPath.unshift(index);
  }
  const fields = new Map(program.argumentsByName);
  const starts = new Map(tokens.map((token, index) => [token.start, index]));
  const ends = new Map(tokens.map((token, index) => [token.end, index]));
  const statementTokens = statement => tokens.slice(starts.get(statement.codeStart), ends.get(statement.codeEnd) + 1);
  let declarationAt;
  for (const index of branchPath) {
    const statements = groups[index];
    if (branches[index].kind !== 'BEGIN') {
      if (statements.some(statement => statement.kind === 'DECLARE')) {
        throw Error('Declare local variables inside a BEGIN block.');
      }
      continue;
    }
    declarationAt = statements[0].codeStart;
    const declaredHere = new Set(index === 0 ? fields.keys() : []);
    for (const statement of statements) {
      if (statement.kind !== 'DECLARE') break;
      const declared = statementTokens(statement);
      const name = declared[1];
      const defaultAt = declared.findIndex((token, index) => index > 1 && word(token) === 'DEFAULT');
      const type = routineScalarType(declared.slice(2, defaultAt < 0 ? undefined : defaultAt));
      if (!identifier(name) || !type || declaredHere.has(normalized(name))) {
        throw Error('Use distinct local variables with supported scalar types inside each BEGIN block.');
      }
      declaredHere.add(normalized(name));
      fields.set(normalized(name), type);
    }
  }
  const statement = statementTokens(target);
  const assignment = target.kind === 'SET' && identifier(statement[1]) && symbol(statement[2], '=');
  const returned = target.kind === 'RETURN' && program.type === 'FUNCTION';
  const type = assignment ? fields.get(normalized(statement[1])) : returned ? program.returnType : undefined;
  if (!type) return;
  const expression = statement.slice(assignment ? 3 : 1);
  if (!expression.length || expression[0].start > local.start || expression.at(-1).end < local.end) return;
  const placements = { statementAt: part.start + target.codeStart, declarationAt: part.start + declarationAt };
  if (expression[0].start === local.start && expression.at(-1).end === local.end) {
    const predicate = boundNullPredicate(expression, fields, type);
    if (predicate) return { ...placements, extracted: predicate };
  }
  if (!['integer', 'decimal'].includes(type.family) || type.unsigned) return;
  return { ...placements, extracted: exactSubexpression(expression, fields, local) };
}

function readCall(tokens, part, program) {
  const close = tokens.at(-1);
  if (!symbol(close, ')')) throw Error('Use explicit parentheses in every matching CALL.');
  return readInvocation(tokens, part, program, close.open);
}

function readInvocation(tokens, part, program, opening) {
  const close = tokens[opening].close;
  const groups = split(tokens, opening + 1, close, ',');
  if (groups.length !== program.parameters.length || groups.some(group => !group.length)) {
    const invocation = program.type === 'FUNCTION' ? 'function invocation' : 'CALL';
    throw Error('Use explicit parentheses and the current argument count in every ' + invocation + '.');
  }
  return { start: part.start, arguments: groups, open: part.start + tokens[opening].end, close: part.start + tokens[close].start };
}

function matchingCalls(source, parts, program, options, explicit = false) {
  const calls = [];
  const defaultSchema = options.database;
  const schema = program.schema ?? defaultSchema;
  for (const part of parts) {
    if (part === program.part) continue;
    const tokens = sourceTokens(source.slice(part.start, part.end), options);
    const call = standaloneProcedureCall(tokens, explicit ? undefined : defaultSchema);
    if (call?.schema !== schema || call?.name.toLowerCase() !== program.name.toLowerCase() || part.start < program.part.start) {
      throw Error('Use a script with the routine definition followed only by direct CALLs to that routine.');
    }
    calls.push(readCall(tokens, part, program));
  }
  if (!calls.length) throw Error('Include a matching direct CALL after the procedure definition.');
  return calls;
}

function routineOptions(options) {
  if (!['mysql', 'mariadb'].includes(options.dialect) || options.sqlMode?.includes('ORACLE')) throw Error('Open a MySQL or MariaDB routine draft.');
}

function hasComments(text, options) {
  return sourceLayout(text, options).nonCode.some(({ start }) =>
    text[start] === '#' || text.startsWith('--', start) || text.startsWith('/*', start));
}

function requireNewName(program, name) {
  if (typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name) ||
      program.tokens.some(token => identifier(token) && normalized(token) === name.toLowerCase())) {
    throw Error('Enter an unused routine identifier of up to 64 letters, digits, or underscores.');
  }
  return '`' + name + '`';
}

function extractionType(selected, expression, mode, options) {
  const { type, fields } = selected;
  if (mode === 'variable') {
    const predicate = boundNullPredicate(selected.expression, fields, type);
    if (predicate) return predicate;
  }
  let numericError;
  if (type.family === 'integer' && !type.unsigned) {
    const numeric = mode === 'variable'
      ? new Set([...fields].filter(([, type]) => type.family === 'integer' && !type.unsigned).map(([name]) => name))
      : new Set();
    try {
      const constant = integerExpression(selected.expression, numeric);
      return { type: 'BIGINT', argument: constant?.toString() };
    } catch (error) { numericError = error; }
  }
  if (supportedScalarLiteral(selected.expression, type)) return { type: type.sql, argument: expression };
  if (mode === 'parameter') {
    const constant = portableScalarConstant(expression, type, options);
    if (constant !== undefined) return { type: type.sql, argument: constant };
  }
  if (type.family === 'decimal') {
    const constant = decimalExpression(selected.expression, mode === 'variable' ? fields : new Map());
    if (constant !== undefined) {
      const exact = constant.includes('.') ? constant.replace(/0+$/u, '').replace(/\.$/u, '') : constant;
      if (!supportedScalarLiteral(sourceTokens(exact, options), type)) {
        throw Error('The exact result does not fit ' + type.sql + '.');
      }
      return { type: type.sql, argument: exact };
    }
    return { type: type.sql };
  }
  const [field] = selected.expression;
  if (mode === 'variable' && selected.expression.length === 1 && identifier(field) && fields.get(normalized(field))?.sql === type.sql) {
    return { type: type.sql };
  }
  throw numericError ?? Error('Select a literal that fits the target type or a same-type local value.');
}

function callerValue(program, selected, options) {
  const { type } = selected;
  if (!selected.atEntry || program.type !== 'PROCEDURE' || !['integer', 'decimal'].includes(type.family) || type.unsigned) return;
  const evaluate = routineInputArithmetic(selected.expression, program.parameters);
  if (!evaluate) return;
  if (!program.schema) throw Error('Qualify the procedure and its matching CALLs with their schema.');
  return { type: type.sql, callerSpecific: true, argumentAt(actuals) {
    const literal = evaluate(actuals);
    if (!supportedScalarLiteral(sourceTokens(literal, options), type)) {
      throw Error('The computed CALL value cannot be represented exactly as ' + type.sql + '.');
    }
    return literal;
  } };
}

function extractionSelection(source, { start, end }, options, mode) {
  routineOptions(options);
  if (!['variable', 'parameter'].includes(mode)) throw Error('Choose a routine refactoring.');
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end > source.length || start >= end) {
    throw Error('Select a complete scalar expression in a stored routine.');
  }
  const text = source.slice(start, end);
  const first = start + text.length - text.trimStart().length, last = start + text.trimEnd().length;
  const { statements } = splitFormatScript(source, options);
  const part = statements.find(item => item.start <= first && last <= item.end);
  if (!part) throw Error('Select one expression in a stored routine.');
  const program = routine(source, part, options);
  const expression = source.slice(first, last);
  if (hasComments(expression, options)) throw Error('Select a routine expression without comments.');
  const selection = { start: first, end: last };
  let selected;
  try { selected = selectedExpression(program, selection); }
  catch (error) {
    if (mode === 'variable') selected = scopedVariableSelection(program, selection, source, options);
    if (!selected) throw error;
  }
  let extracted = selected.extracted;
  if (!extracted) {
    try { extracted = extractionType(selected, expression, mode, options); }
    catch (error) {
      if (mode === 'parameter') extracted = callerValue(program, selected, options);
      if (!extracted) throw error;
    }
  }
  if (mode === 'parameter' && program.type !== 'PROCEDURE') {
    throw Error('Parameter introduction supports standalone procedure drafts with direct CALLs.');
  }
  return { program, statements, selected, expression, extracted, first, last };
}

function describeRoutineParameter(source, range, options) {
  const { program } = extractionSelection(source, range, options, 'parameter');
  return { name: program.name, schema: program.schema };
}

function prepareRoutineRefactor(source, range, options, mode) {
  const { program, statements, selected, expression, extracted, first, last } = extractionSelection(source, range, options, mode);
  let calls;
  if (mode === 'parameter') {
    if (extracted.callerSpecific) verifyRoutineNamespace(program, options);
    calls = matchingCalls(source, statements, program, options, extracted.callerSpecific).map(call => ({
      ...call, input: extracted.argumentAt ? extracted.argumentAt(call.arguments) : extracted.argument
    }));
  }
  return {
    mode, name: program.name, schema: program.schema, type: extracted.type, callCount: calls?.length ?? 0,
    suggested: mode === 'variable' ? 'extracted_value' : 'input_value',
    callerSpecific: extracted.callerSpecific === true,
    plan(name) {
      const quoted = requireNewName(program, name);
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
        insert(program.parameterClose, separator + 'IN ' + quoted + ' ' + extracted.type);
        for (const call of calls) insert(call.close, separator + call.input);
      } else {
        insert(selected.declarationAt, 'DECLARE ' + quoted + ' ' + extracted.type + ';' + padding(selected.declarationAt));
        insert(selected.statementAt, 'SET ' + quoted + ' = ' + expression + ';' + padding(selected.statementAt));
      }
      return changes;
    }
  };
}

function callSlots(call) {
  return { open: call.open, spans: call.arguments.map(tokens => ({
    start: call.start + tokens[0].start, end: call.start + tokens.at(-1).end
  })) };
}

function appendSlot({ open, spans }, text) {
  const at = spans.at(-1)?.end ?? open;
  return { start: at, end: at, text: (spans.length ? ', ' : '') + text };
}

function removeSlot({ spans }, slot) {
  const current = spans[slot];
  const previous = spans[slot - 1], following = spans[slot + 1];
  return { start: previous?.end ?? current.start, end: previous ? current.end : following?.start ?? current.end, text: '' };
}

function validateInputArgument(tokens, parameter) {
  if (supportedScalarLiteral(tokens, parameter.type)) return;
  if (parameter.type.family === 'integer' && !parameter.type.unsigned &&
      integerFits(integerExpression(tokens, new Set()), parameter.type)) return;
  throw Error('Choose a side-effect-free literal that fits ' + parameter.type.sql + ' for ' + parameter.name + '.');
}

function outputVariable(tokens) {
  if (tokens.length === 1 && tokens[0].kind === 'parameter' && /^@[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(tokens[0].value)) {
    return tokens[0].value.toLowerCase();
  }
  throw Error('Use an explicit writable @variable for every OUT or INOUT argument.');
}

function parseInputText(value, options, description) {
  if (typeof value !== 'string' || !value.trim() || Buffer.byteLength(value) > 4096 || hasComments(value, options)) {
    throw Error('Enter ' + description + ' without comments.');
  }
  return sourceTokens(value, options);
}

function validateType(value, options) {
  const type = routineScalarType(parseInputText(value, options, 'a supported scalar data type'));
  if (!type) throw Error('Use a supported type such as BIGINT, DECIMAL(12,2), VARCHAR(80), or DATE.');
  return type;
}

function signatureDeclaration(source, offset, options) {
  routineOptions(options);
  const { statements } = splitFormatScript(source, options);
  const part = statements.find(item => item.start <= offset && offset < item.end);
  if (!part) throw Error('Place the caret on a stored routine declaration.');
  const program = routine(source, part, options, true);
  const recursive = program.type === 'FUNCTION' && program.body.some(statement =>
    statement.some((token, index) => identifier(token) && normalized(token) === program.name.toLowerCase() &&
      symbol(statement[index + 1], '(') && (!symbol(statement[index - 1], '.') ||
        statement[index - 2]?.value === program.schema)));
  if (offset < program.nameStart || offset > program.parameterClose ||
      recursive || program.body.flat().some(token => ['CALL', 'PREPARE', 'EXECUTE'].includes(word(token)))) {
    throw Error('Place the caret on a standalone routine signature without indirect invocations in its body.');
  }
  const parameterText = source.slice(program.parameterOpen, program.parameterClose);
  if (hasComments(parameterText, options)) throw Error('Move signature comments out of the parameter list before refactoring.');
  return { program, statements };
}

function describeRoutineSignature(source, offset, options) {
  const { program } = signatureDeclaration(source, offset, options);
  return { name: program.name, schema: program.schema, type: program.type };
}

function queryRoutineReferences(source, options) {
  const model = analyzeSql(source, options.catalog, { ...options, sourceNavigation: true });
  const scopes = new Set(model.scopes.filter(scope => !scope.partial).map(scope => scope.id));
  const functions = model.state === 'invalid' ? [] : model.references.filter(ref =>
    ref.physicalRoutine?.kind === 'function' && scopes.has(ref.scopeId));
  return { functions, cteNames: new Set(model.references.filter(ref => ref.kind === 'cte-definition').map(ref => ref.start)) };
}

function describeRoutineInvocation(source, offset, options) {
  routineOptions(options);
  const { statements } = splitFormatScript(source, options);
  const part = statements.find(item => item.delimiter === ';' && item.start <= offset && offset < item.end);
  if (!part) return;
  const statement = source.slice(part.start, part.end), tokens = sourceTokens(statement, options);
  const at = offset - part.start;
  const selected = token => token && token.start <= at && at <= token.end;
  let kind, schema, name, start;
  const call = standaloneProcedureCall(tokens);
  if (call?.schema && (selected(tokens[1]) || call.start <= at && at <= call.end)) {
    ({ schema, name, start } = call);
    kind = 'PROCEDURE';
  } else if (['SELECT', 'WITH'].includes(word(tokens[0]))) {
    const { functions } = queryRoutineReferences(statement, options);
    const reference = functions.find(ref => {
      const index = tokens.findIndex(token => token.start === ref.start);
      return symbol(tokens[index - 1], '.') && !symbol(tokens[index - 3], '.') &&
        (selected(tokens[index]) || selected(tokens[index - 2]));
    });
    if (reference) {
      ({ schema, name } = reference.physicalRoutine);
      start = reference.start;
      kind = 'FUNCTION';
    }
  }
  if (!kind || !/^[A-Za-z0-9_$]+$/u.test(name)) return;
  const opening = tokens.findIndex(token => token.start === start) + 1, open = tokens[opening];
  if (!symbol(open, '(') || !Number.isInteger(open.close)) return;
  return { kind, schema, name, open: part.start + open.end, close: part.start + tokens[open.close].start };
}

function scalarRoutineBindings(program) {
  const keywords = new Set(['NULL', 'TRUE', 'FALSE', 'DEFAULT', 'CURRENT_USER', 'CURRENT_ROLE', 'CURRENT_DATE',
    'CURRENT_TIME', 'CURRENT_TIMESTAMP', 'LOCALTIME', 'LOCALTIMESTAMP', 'UTC_DATE', 'UTC_TIME', 'UTC_TIMESTAMP']);
  const fields = new Map(program.argumentsByName);
  const refs = new Map(program.parameters.map(parameter => [parameter.name.toLowerCase(), []]));
  const bind = token => refs.get(normalized(token))?.push(token);
  let declarations = true;
  for (const statement of program.body) {
    const [command, target] = statement;
    let expression;
    if (declarations && word(command) === 'DECLARE') {
      const at = statement.findIndex((token, index) => index > 1 && word(token) === 'DEFAULT');
      const type = routineScalarType(statement.slice(2, at < 0 ? undefined : at));
      if (!identifier(target) || !type || fields.has(normalized(target))) return;
      expression = at < 0 ? [] : statement.slice(at + 1);
      if (expression.some(token => identifier(token) && normalized(token) === normalized(target))) return;
      fields.set(normalized(target), type);
    } else {
      declarations = false;
      if (word(command) === 'SET' && identifier(target) && fields.has(normalized(target)) && symbol(statement[2], '=')) {
        bind(target);
        expression = statement.slice(3);
      } else if (word(command) === 'RETURN' && program.type === 'FUNCTION') {
        expression = statement.slice(1);
      } else return;
      if (!expression.length) return;
    }
    const known = expression.filter(token => identifier(token) && !keywords.has(word(token)) && fields.has(normalized(token)));
    if (!known.length) continue;
    if (expression.length !== 1) {
      try { decimalExpression(expression, fields); } catch { return; }
    }
    for (const token of known) bind(token);
  }
  return refs;
}

function signatureChanges(program, declaration, calls, options, inputFor) {
  const fn = program.type === 'FUNCTION';
  const invocation = fn ? 'function invocation' : 'CALL';
  const checked = calls.map(({ call, source, key }) => {
    if (hasComments(source.slice(call.open, call.close), options)) {
      throw Error('Move argument comments outside the matching ' + invocation + ' before refactoring.');
    }
    const writable = new Set();
    for (const [index, parameter] of program.parameters.entries()) {
      const tokens = call.arguments[index];
      if (parameter.mode === 'IN') validateInputArgument(tokens, parameter);
      else {
        const variable = outputVariable(tokens);
        if (writable.has(variable)) throw Error('Use distinct OUT and INOUT variables in each matching CALL.');
        writable.add(variable);
      }
    }
    return { ...callSlots(call), writable, source, key, input: inputFor?.(call.arguments) };
  });
  const slots = [{ ...declaration, open: program.parameterOpen, spans: program.parameters }, ...checked];
  const count = program.parameters.length;
  const workspace = declaration.key !== undefined;
  const references = scalarRoutineBindings(program);
  const parameters = program.parameters.map(parameter => ({ name: parameter.name, mode: parameter.mode, type: parameter.type.sql,
    unused: (!workspace || parameter.mode === 'IN') &&
      !program.body.some(statement => statement.some(token => identifier(token) && normalized(token) === parameter.name.toLowerCase())) }));
  const validSlot = index => Number.isInteger(index) && index >= 0 && index < count;
  return { name: program.name, schema: program.schema, type: program.type, parameters, callCount: calls.length,
    renameable: references ? parameters.flatMap((parameter, index) => parameter.mode === 'IN' ? [index] : []) : [],
    checkName: name => requireNewName(program, name),
    checkType: value => validateType(value, options),
    rename(index, name) {
      if (!references || !validSlot(index) || parameters[index].mode !== 'IN') {
        throw Error('Choose an IN parameter with known scalar routine references.');
      }
      const parameter = program.parameters[index];
      const replacement = requireNewName(program, name);
      return [{ key: declaration.key, start: parameter.nameStart, end: parameter.nameEnd, text: replacement },
        ...references.get(parameter.name.toLowerCase()).map(token => ({
          key: declaration.key, start: program.part.start + token.start, end: program.part.start + token.end, text: replacement
        }))];
    },
    plan(from, to) {
      if (![from, to].every(validSlot)) throw Error('Choose two valid parameter positions.');
      const order = parameters.map((_, index) => index);
      order.splice(to, 0, ...order.splice(from, 1));
      return slots.flatMap(({ source, spans, key }) => order.flatMap((moved, index) => {
        if (index === moved) return [];
        return [{ key, start: spans[index].start, end: spans[index].end, text: source.slice(spans[moved].start, spans[moved].end) }];
      }));
    },
    remove(index) {
      if (workspace && validSlot(index) && parameters[index].mode !== 'IN') {
        throw Error('Only unused IN parameters can be removed across workspace files.');
      }
      if (!validSlot(index) || !parameters[index].unused) throw Error('Choose a parameter with no references in the routine body.');
      return slots.map(location => ({ key: location.key, ...removeSlot(location, index) }));
    },
    add({ name, mode, type, value }) {
      if (fn && mode !== 'IN') throw Error('Choose an IN parameter for a standalone function.');
      if (!modes.has(mode)) throw Error('Choose IN, OUT or INOUT.');
      const quoted = requireNewName(program, name);
      const declared = validateType(type, options);
      if (mode === 'IN') {
        const inputs = inputFor ? checked.map(location => location.input) : [value];
        for (const input of inputs) validateInputArgument(parseInputText(input, options, 'a ' + invocation + ' argument'), { name, type: declared });
      } else {
        const tokens = parseInputText(value, options, 'a ' + invocation + ' argument');
        const variable = outputVariable(tokens);
        if (checked.some(location => location.writable.has(variable))) {
          throw Error('Use a new writable @variable for the added OUT or INOUT argument.');
        }
      }
      const parameter = (fn ? '' : mode + ' ') + quoted + ' ' + declared.sql;
      return [{ key: declaration.key, ...appendSlot(slots[0], parameter) },
        ...checked.map(location => ({ key: location.key, ...appendSlot(location, (location.input ?? value).trim()) }))];
    }
  };
}

function prepareRoutineSignature(source, offset, options) {
  const { program, statements } = signatureDeclaration(source, offset, options);
  if (program.type === 'FUNCTION') throw Error('Review an explicitly schema-qualified function in a local workspace folder.');
  const calls = matchingCalls(source, statements, program, options).map(call => ({ call, source }));
  const changes = signatureChanges(program, { source }, calls, options);
  const local = edits => edits.map(({ key, ...edit }) => edit);
  return { ...changes, plan: (...args) => local(changes.plan(...args)),
    add: args => local(changes.add(args)), remove: index => local(changes.remove(index)),
    rename: (index, name) => local(changes.rename(index, name)) };
}

function workspaceCallSources(document, declaration, program, options, callerSpecific) {
  const { source, key } = document;
  const { statements } = splitFormatScript(source, options);
  const calls = [], unresolved = [];
  const routineName = program.name.toLowerCase();
  let contextKnown = true;
  for (const part of statements) {
    if (key === declaration.key && part.start === program.part.start) continue;
    const tokens = sourceTokens(source.slice(part.start, part.end), options);
    const first = word(tokens[0]);
    const mention = tokens.some(token => identifier(token) && normalized(token) === routineName);
    if (callerSpecific && options.dialect === 'mariadb' && first === 'CREATE' && workspacePackageName(tokens, program.schema)) {
      throw Error('A workspace package makes the qualified MariaDB CALL ambiguous.');
    }
    if (first === 'CREATE' && mention && tokens.some(token => word(token) === 'PROCEDURE')) {
      const index = tokens.findIndex(token => word(token) === 'PROCEDURE');
      const qualified = symbol(tokens[index + 2], '.');
      const schema = qualified ? tokens[index + 1] : undefined;
      const target = tokens[index + (qualified ? 3 : 1)];
      if (identifier(target) && normalized(target) === routineName &&
          (!schema || normalized(schema) === program.schema.toLowerCase())) {
        throw Error('Multiple workspace definitions may declare ' + program.schema + '.' + program.name + '.');
      }
    }
    const dynamic = tokens.some(token => ['PREPARE', 'EXECUTE', 'SOURCE'].includes(word(token)));
    if (dynamic || first !== 'CALL' && mention && tokens.some(token => word(token) === 'CALL')) {
      unresolved.push({ key, start: part.start, reason: 'Dynamic or nested invocation requires separate review.' });
    }
    const transaction = first === 'BEGIN' && (tokens.length === 1 || tokens.length === 2 && word(tokens[1]) === 'WORK');
    if (first === 'EXECUTE' || first === 'SOURCE' || callerSpecific && options.dialect === 'mariadb' && first === 'USE' ||
      first === 'SET' && tokens.some(token => ['SQL_MODE', '@@SQL_MODE', '@@SESSION.SQL_MODE', '@@LOCAL.SQL_MODE']
      .includes(token.value?.toUpperCase()) || callerSpecific && word(token) === 'PATH') ||
      part.delimiter === ';' && (compoundHeads.has(first) && !transaction ||
        first === 'CREATE' && tokens.some(token => storedKinds.has(word(token))))) contextKnown = false;
    if (first !== 'CALL' || !mention) continue;
    const target = standaloneProcedureCall(tokens);
    if (target && target.name.toLowerCase() !== routineName ||
        target?.schema && target.schema.toLowerCase() !== program.schema.toLowerCase()) continue;
    if (!target || !target.schema || target.schema !== program.schema || !contextKnown) {
      unresolved.push({ key, start: part.start, reason: 'The CALL target or statement context is ambiguous.' });
      continue;
    }
    if (part.delimiter !== ';') {
      unresolved.push({ key, start: part.start, reason: 'Use standalone CALL statements outside a routine DELIMITER block.' });
      continue;
    }
    calls.push({ key, source, call: readCall(tokens, part, program) });
  }
  return { calls, unresolved };
}

function workspacePackageName(tokens, expected) {
  const kind = tokens.findIndex(token => storedKinds.has(word(token)) || word(token) === 'PACKAGE');
  if (word(tokens[kind]) !== 'PACKAGE') return false;
  let at = kind + 1;
  if (word(tokens[at]) === 'BODY') at++;
  if (['IF', 'NOT', 'EXISTS'].every((value, index) => word(tokens[at + index]) === value)) at += 3;
  if (symbol(tokens[at + 1], '.')) at += 2;
  return identifier(tokens[at]) && normalized(tokens[at]) === expected.toLowerCase();
}

function verifyRoutineNamespace(program, options) {
  if (options.dialect !== 'mariadb') return;
  const catalog = options.catalog;
  if (catalog?.database !== program.schema || catalog.coverage?.routines !== 'loaded' ||
      !Array.isArray(catalog.routines)) throw Error('Inspect the current MariaDB routine catalog to review this routine.');
  if (catalog.routines.some(item => ['PACKAGE', 'PACKAGE BODY'].includes(item.type) &&
      item.name.toLowerCase() === program.schema.toLowerCase())) {
    throw Error('A MariaDB package makes the qualified routine reference ambiguous.');
  }
}

function workspaceFunctionSources(document, declaration, program, options) {
  const { source, key } = document;
  const { statements } = splitFormatScript(source, options);
  const calls = [], unresolved = [];
  const routineName = program.name.toLowerCase(), schemaName = program.schema.toLowerCase();
  let contextKnown = true;
  for (const part of statements) {
    if (key === declaration.key && part.start === program.part.start) continue;
    const statement = source.slice(part.start, part.end), tokens = sourceTokens(statement, options);
    const first = word(tokens[0]);
    const createKind = first === 'CREATE' ? tokens.findIndex(token => storedKinds.has(word(token)) || word(token) === 'PACKAGE') : -1;
    let createName;
    if (createKind >= 0) {
      let head = createKind + 1;
      if (word(tokens[createKind]) === 'PACKAGE' && word(tokens[head]) === 'BODY') head++;
      if (['IF', 'NOT', 'EXISTS'].every((value, index) => word(tokens[head + index]) === value)) head += 3;
      createName = symbol(tokens[head + 1], '.') ? head + 2 : head;
      const namespace = createName === head ? undefined : tokens[head].value;
      const name = tokens[createName]?.value.toLowerCase();
      if (word(tokens[createKind]) === 'FUNCTION' && name === routineName &&
          (!namespace || namespace.toLowerCase() === schemaName)) {
        throw Error('Multiple workspace definitions may declare ' + program.schema + '.' + program.name + '.');
      }
      if (options.dialect === 'mariadb' && word(tokens[createKind]) === 'PACKAGE' && name === schemaName) {
        throw Error('A workspace package makes the qualified MariaDB function reference ambiguous.');
      }
    }
    const directProcedure = first === 'CALL' ? standaloneProcedureCall(tokens) : undefined;
    const query = ['SELECT', 'WITH'].includes(first);
    const dynamic = tokens.some(token => ['PREPARE', 'EXECUTE', 'SOURCE'].includes(word(token)));
    if (dynamic) unresolved.push({ key, start: part.start, reason: 'Dynamic invocations require separate review.' });
    const transaction = first === 'BEGIN' && (tokens.length === 1 || tokens.length === 2 && word(tokens[1]) === 'WORK');
    if (['EXECUTE', 'SOURCE'].includes(first) || options.dialect === 'mariadb' && first === 'USE' ||
        first === 'SET' && tokens.some(token => ['SQL_MODE', '@@SQL_MODE', '@@SESSION.SQL_MODE', '@@LOCAL.SQL_MODE', 'PATH']
          .includes(token.value?.toUpperCase())) ||
        part.delimiter === ';' && (createKind >= 0 || compoundHeads.has(first) && !transaction)) contextKnown = false;
    const candidates = [];
    for (const [index, token] of tokens.entries()) {
      if (index === createName || token.start === directProcedure?.start || !identifier(token) ||
          normalized(token) !== routineName || !symbol(tokens[index + 1], '(')) continue;
      const qualifier = symbol(tokens[index - 1], '.') ? tokens[index - 2] : undefined;
      const nestedPath = qualifier && symbol(tokens[index - 3], '.');
      if (identifier(qualifier) && !nestedPath && normalized(qualifier) !== schemaName) continue;
      candidates.push({ token, opening: index + 1,
        exact: identifier(qualifier) && qualifier.value === program.schema && !nestedPath });
    }
    if (!candidates.length) continue;
    const bound = query && contextKnown && part.delimiter === ';' ? queryRoutineReferences(statement, options) : undefined;
    const proven = new Set(bound?.functions.filter(ref => ref.physicalRoutine.schema === program.schema).map(ref => ref.start));
    for (const { token, opening, exact } of candidates) {
      if (bound?.cteNames.has(token.start)) continue;
      if (!exact || !proven.has(token.start)) {
        unresolved.push({ key, start: part.start + token.start, reason: 'The function target or expression scope could not be proven.' });
        continue;
      }
      calls.push({ key, source, call: readInvocation(tokens, part, program, opening) });
    }
  }
  return { calls, unresolved };
}

function workspaceSignatureChanges(declaration, program, options, documents, inputFor, selected) {
  if (!program.schema || !/^[A-Za-z0-9_$]+$/u.test(program.name)) {
    throw Error('Use an explicitly schema-qualified routine declaration with a simple routine name.');
  }
  const fn = program.type === 'FUNCTION';
  if (fn || inputFor || selected) verifyRoutineNamespace(program, options);
  const calls = [], unresolved = [];
  const review = fn ? workspaceFunctionSources : workspaceCallSources;
  for (const document of [declaration, ...documents]) {
    const observed = review(document, declaration, program, options, Boolean(inputFor || selected));
    calls.push(...observed.calls);
    unresolved.push(...observed.unresolved);
  }
  if (selected && !calls.some(({ key, call }) => key === selected.key && call.open === selected.open && call.close === selected.close)) {
    throw Error('The selected invocation is ambiguous in its current SQL script context.');
  }
  if (!calls.length) throw Error(fn
    ? 'No exact schema-qualified function invocations were found in workspace SELECT statements.'
    : 'No exact schema-qualified direct CALLs were found in the workspace folder.');
  if (inputFor && unresolved.length) throw Error('Resolve all possible matching calls before calculating caller-specific values.');
  return { ...signatureChanges(program, declaration, calls, options, inputFor), unresolved };
}

function prepareWorkspaceRoutineSignature(declaration, offset, options, documents) {
  const { program } = signatureDeclaration(declaration.source, offset, options);
  return workspaceSignatureChanges(declaration, program, options, documents);
}

function prepareWorkspaceRoutineSignatureFromInvocation(caller, offset, options, documents) {
  const invocation = describeRoutineInvocation(caller.source, offset, options);
  if (!invocation) throw Error('Place the caret on a schema-qualified procedure or function invocation.');
  const inventory = [caller, ...documents];
  const definitions = [];
  for (const file of inventory) {
    for (const part of splitFormatScript(file.source, options).statements) {
      const tokens = sourceTokens(file.source.slice(part.start, part.end), options);
      const [create, kind, schema, separator, name] = tokens;
      if (word(create) === 'CREATE' && word(kind) === invocation.kind && identifier(schema) && schema.value === invocation.schema &&
          symbol(separator, '.') && identifier(name) && normalized(name) === invocation.name.toLowerCase()) {
        definitions.push({ file, offset: part.start + name.start });
      }
    }
  }
  if (definitions.length > 1) throw Error('Multiple workspace definitions may declare ' + invocation.schema + '.' + invocation.name + '.');
  if (!definitions.length) throw Error('Open the matching editable routine declaration in this workspace.');
  const [{ file, offset: declarationOffset }] = definitions;
  const { program } = signatureDeclaration(file.source, declarationOffset, options);
  return workspaceSignatureChanges(file, program, options, inventory.filter(doc => doc !== file), undefined,
    { key: caller.key, open: invocation.open, close: invocation.close });
}

function prepareWorkspaceRoutineParameter(declaration, range, options, documents) {
  const { program, extracted, first, last } = extractionSelection(declaration.source, range, options, 'parameter');
  const signature = workspaceSignatureChanges(declaration, program, options, documents, extracted.argumentAt);
  const { name, schema, callCount, unresolved } = signature;
  return { mode: 'parameter', name, schema, callCount, unresolved, type: extracted.type, suggested: 'input_value',
    callerSpecific: extracted.callerSpecific === true,
    plan(parameterName) {
      const quoted = requireNewName(program, parameterName);
      return [{ key: declaration.key, start: first, end: last, text: quoted },
        ...signature.add({ name: parameterName, mode: 'IN', type: extracted.type, value: extracted.argument })];
    } };
}

module.exports = { prepareRoutineRefactor, prepareRoutineSignature, describeRoutineSignature, describeRoutineInvocation, describeRoutineParameter,
  prepareWorkspaceRoutineSignature, prepareWorkspaceRoutineSignatureFromInvocation, prepareWorkspaceRoutineParameter };
