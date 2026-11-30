'use strict';

const { sourceTokens, sourceLayout } = require('./sql-analysis');
const { compoundCreation, splitFormatScript } = require('./sql-format-script');
const { standaloneProcedureCall } = require('./sql-routine-references');
const { integerFits, routineScalarType, supportedScalarLiteral } = require('./sql-routine-scalar-types');
const { integerExpression, decimalExpression } = require('./sql-routine-arithmetic');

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
    const explicit = modes.has(word(original[0]));
    const param = explicit ? original.slice(1) : original;
    const declared = routineScalarType(param.slice(1));
    if (!identifier(param[0]) || !declared || argumentsByName.has(normalized(param[0])) || type === 'FUNCTION' && explicit) {
      throw Error('Use distinct parameters with supported MySQL and MariaDB scalar types.');
    }
    argumentsByName.set(normalized(param[0]), declared);
    return { name: param[0].value, mode: explicit ? word(original[0]) : 'IN', type: declared,
      start: part.start + original[0].start, end: part.start + original.at(-1).end };
  });
  const header = open.close + 1;
  const start = tokens.findIndex((token, index) => index >= header && word(token) === 'BEGIN');
  const end = tokens.length - (symbol(tokens.at(-1), ';') ? 2 : 1);
  if (word(tokens[end]) !== 'END' || symbol(tokens[start - 1], ':') || !symbol(tokens[end - 1], ';')) {
    throw Error('Use a complete, unlabelled BEGIN … END routine body.');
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
    argumentsByName, body: split(tokens, start + 1, end, ';') };
}

function selectedExpression(program, selection) {
  const { body, argumentsByName, tokens, part } = program;
  const fields = new Map(argumentsByName);
  let found;
  let declarationsOpen = true;
  for (const statement of body) {
    const [command, target, type] = statement;
    if (!command) throw Error('Complete each routine statement before refactoring.');
    if (declarationsOpen && word(command) === 'DECLARE' && identifier(target) && !fields.has(normalized(target))) {
      const defaultAt = statement.findIndex((token, index) => index > 1 && word(token) === 'DEFAULT');
      const declaration = routineScalarType(statement.slice(2, defaultAt < 0 ? undefined : defaultAt));
      if (declaration) {
        fields.set(normalized(target), declaration);
        continue;
      }
    }
    declarationsOpen = false;
    const assignment = word(command) === 'SET' && identifier(target) && fields.has(normalized(target)) && symbol(type, '=');
    const returned = word(command) === 'RETURN' && program.type === 'FUNCTION';
    if (!assignment && !returned) throw Error('Use a straight-line routine with local declarations, SET assignments, and a function RETURN.');
    const expression = statement.slice(assignment ? 3 : 1);
    if (!expression.length) throw Error('Complete each routine assignment or return expression.');
    const start = part.start + expression[0].start, end = part.start + expression.at(-1).end;
    if (selection.start === start && selection.end === end) {
      found = { start, end, statementAt: part.start + command.start, declarationAt: part.start + body[0][0].start, expression,
        type: assignment ? fields.get(normalized(target)) : program.returnType, fields: new Map(fields) };
    }
  }
  if (!found) throw Error('Select the entire right-hand expression of a routine SET or RETURN.');
  if (tokens.some(token => token.kind === 'parameter')) throw Error('Use formal parameters and local variables in the routine body.');
  return found;
}

function readCall(tokens, part, program) {
  const close = tokens.at(-1);
  if (!symbol(close, ')')) throw Error('Use explicit parentheses in every matching CALL.');
  const groups = split(tokens, close.open + 1, tokens.length - 1, ',');
  if (groups.length !== program.parameters.length || groups.some(group => !group.length)) {
    throw Error('Use explicit parentheses and the current argument count in every CALL.');
  }
  return { start: part.start, arguments: groups, open: part.start + tokens[close.open].end, close: part.start + close.start };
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
  const selected = selectedExpression(program, { start: first, end: last });
  const expression = source.slice(first, last);
  if (hasComments(expression, options)) throw Error('Select a routine expression without comments.');
  const extracted = extractionType(selected, expression, mode, options);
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
    calls = matchingCalls(source, statements, program, options);
  }
  return {
    mode, name: program.name, schema: program.schema, type: extracted.type, callCount: calls?.length ?? 0,
    suggested: mode === 'variable' ? 'extracted_value' : 'input_value',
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
        for (const call of calls) insert(call.close, separator + extracted.argument);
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
  if (!part) throw Error('Place the caret on a stored procedure declaration.');
  const program = routine(source, part, options);
  if (program.type !== 'PROCEDURE' || offset < program.nameStart || offset > program.parameterClose ||
      program.body.flat().some(token => ['CALL', 'PREPARE', 'EXECUTE'].includes(word(token)))) {
    throw Error('Place the caret on a standalone procedure signature without indirect callers in its body.');
  }
  const parameterText = source.slice(program.parameterOpen, program.parameterClose);
  if (hasComments(parameterText, options)) throw Error('Move signature comments out of the parameter list before refactoring.');
  return { program, statements };
}

function describeRoutineSignature(source, offset, options) {
  const { program } = signatureDeclaration(source, offset, options);
  return { name: program.name, schema: program.schema };
}

function signatureChanges(program, declaration, calls, options) {
  const checked = calls.map(({ call, source, key }) => {
    if (hasComments(source.slice(call.open, call.close), options)) throw Error('Move argument comments outside the matching CALL before refactoring.');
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
    return { ...callSlots(call), writable, source, key };
  });
  const slots = [{ ...declaration, open: program.parameterOpen, spans: program.parameters }, ...checked];
  const count = program.parameters.length;
  const workspace = declaration.key !== undefined;
  const parameters = program.parameters.map(parameter => ({ name: parameter.name, mode: parameter.mode, type: parameter.type.sql,
    unused: (!workspace || parameter.mode === 'IN') &&
      !program.body.some(statement => statement.some(token => identifier(token) && normalized(token) === parameter.name.toLowerCase())) }));
  const validSlot = index => Number.isInteger(index) && index >= 0 && index < count;
  return { name: program.name, schema: program.schema, parameters, callCount: calls.length,
    checkName: name => requireNewName(program, name),
    checkType: value => validateType(value, options),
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
      if (!validSlot(index) || !parameters[index].unused) throw Error('Choose a parameter with no references in the procedure body.');
      return slots.map(location => ({ key: location.key, ...removeSlot(location, index) }));
    },
    add({ name, mode, type, value }) {
      if (!modes.has(mode)) throw Error('Choose IN, OUT or INOUT.');
      const quoted = requireNewName(program, name);
      const declared = validateType(type, options);
      const tokens = parseInputText(value, options, 'a CALL argument');
      if (mode === 'IN') validateInputArgument(tokens, { name, type: declared });
      else {
        const variable = outputVariable(tokens);
        if (checked.some(location => location.writable.has(variable))) {
          throw Error('Use a new writable @variable for the added OUT or INOUT argument.');
        }
      }
      return [{ key: declaration.key, ...appendSlot(slots[0], mode + ' ' + quoted + ' ' + declared.sql) },
        ...checked.map(location => ({ key: location.key, ...appendSlot(location, value.trim()) }))];
    }
  };
}

function prepareRoutineSignature(source, offset, options) {
  const { program, statements } = signatureDeclaration(source, offset, options);
  const calls = matchingCalls(source, statements, program, options).map(call => ({ call, source }));
  const changes = signatureChanges(program, { source }, calls, options);
  const local = edits => edits.map(({ key, ...edit }) => edit);
  return { ...changes, plan: (...args) => local(changes.plan(...args)),
    add: args => local(changes.add(args)), remove: index => local(changes.remove(index)) };
}

function workspaceCallSources(document, declaration, program, options) {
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
    if (first === 'EXECUTE' || first === 'SOURCE' ||
      first === 'SET' && tokens.some(token => ['SQL_MODE', '@@SQL_MODE', '@@SESSION.SQL_MODE', '@@LOCAL.SQL_MODE']
      .includes(token.value?.toUpperCase())) ||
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

function workspaceSignatureChanges(declaration, program, options, documents) {
  if (!program.schema || !/^[A-Za-z0-9_$]+$/u.test(program.name)) {
    throw Error('Use an explicitly schema-qualified procedure declaration with a simple procedure name.');
  }
  const calls = [], unresolved = [];
  for (const document of [declaration, ...documents]) {
    const observed = workspaceCallSources(document, declaration, program, options);
    calls.push(...observed.calls);
    unresolved.push(...observed.unresolved);
  }
  if (!calls.length) throw Error('No exact schema-qualified direct CALLs were found in the workspace folder.');
  return { ...signatureChanges(program, declaration, calls, options), unresolved };
}

function prepareWorkspaceRoutineSignature(declaration, offset, options, documents) {
  const { program } = signatureDeclaration(declaration.source, offset, options);
  return workspaceSignatureChanges(declaration, program, options, documents);
}

function prepareWorkspaceRoutineParameter(declaration, range, options, documents) {
  const { program, extracted, first, last } = extractionSelection(declaration.source, range, options, 'parameter');
  const signature = workspaceSignatureChanges(declaration, program, options, documents);
  const { name, schema, callCount, unresolved } = signature;
  return { mode: 'parameter', name, schema, callCount, unresolved, type: extracted.type, suggested: 'input_value',
    plan(parameterName) {
      const quoted = requireNewName(program, parameterName);
      return [{ key: declaration.key, start: first, end: last, text: quoted },
        ...signature.add({ name: parameterName, mode: 'IN', type: extracted.type, value: extracted.argument })];
    } };
}

module.exports = { prepareRoutineRefactor, prepareRoutineSignature, describeRoutineSignature, describeRoutineParameter,
  prepareWorkspaceRoutineSignature, prepareWorkspaceRoutineParameter };
