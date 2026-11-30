'use strict';

const { analyzeSql, sourceRange, sourceTokens, statementRanges } = require('./sql-analysis');

const nameToken = token => token?.kind === 'word' || token?.kind === 'identifier';
const word = (token, value) => token?.kind === 'word' && token.upper === value;
const routineKinds = new Set(['procedure', 'function']);

function standaloneProcedureCall(tokens, defaultSchema) {
  if (!word(tokens[0], 'CALL') || !nameToken(tokens[1])) return undefined;
  let name = tokens[1], schema = defaultSchema, tail = 2;
  if (tokens[2]?.kind === 'symbol' && tokens[2].value === '.') {
    if (!nameToken(tokens[3])) return undefined;
    schema = name.value;
    name = tokens[3];
    tail = 4;
  }
  const last = tokens.at(-1);
  const end = last?.kind === 'symbol' && last.value === ';' ? tokens.length - 1 : tokens.length;
  if (tail !== end && (tokens[tail]?.value !== '(' || tokens[tail].close !== end - 1)) return undefined;
  return { kind: 'procedure', schema, name: name.value, start: name.start, end: name.end };
}

function routineMatches(reference, target, options) {
  if (reference.kind !== target.routineKind || reference.name.toLowerCase() !== target.routine.toLowerCase()) return false;
  return options.tableNameCaseSensitive === false
    ? reference.schema?.toLowerCase() === target.database.toLowerCase()
    : reference.schema === target.database;
}

function routineProjectReferences(text, catalog, options, target) {
  const split = statementRanges(text, options);
  const references = [], unknown = [...split.unknown];
  let contextChanged = false;
  if (split.statements.length > 100) unknown.push({ reason: 'SQL routine references are limited to 100 statements per file.' });
  for (const part of split.statements.slice(0, 100)) {
    const source = text.slice(part.start, part.end);
    let tokens;
    try { tokens = sourceTokens(source, options); }
    catch (error) {
      unknown.push({ start: part.start, reason: error.message });
      contextChanged = true;
      continue;
    }
    if (!tokens.length) continue;
    if (contextChanged) {
      unknown.push({ start: part.start, reason: 'An earlier statement may change schema or session resolution.' });
      continue;
    }
    let observed = [];
    if (word(tokens[0], 'CALL')) {
      const call = standaloneProcedureCall(tokens, catalog.database);
      observed = call ? [call] : [];
      if (!call || target.routineKind === 'function') unknown.push({ start: part.start, reason: 'Only a direct CALL target is bound in CALL statements.' });
    } else if (word(tokens[0], 'SELECT') || word(tokens[0], 'WITH')) {
      const model = analyzeSql(source, catalog, { ...options, sourceNavigation: true });
      observed = model.state === 'invalid' ? [] : model.references.flatMap(ref =>
        ref.physicalRoutine && model.scopes.some(scope => scope.id === ref.scopeId && !scope.partial)
          ? [{ ...ref.physicalRoutine, start: ref.start, end: ref.end }] : []);
      if (model.state !== 'known') {
        unknown.push({ start: part.start, reason: 'Some SQL expressions or reference bindings could not be proven.' });
      }
    } else {
      unknown.push({ start: part.start, reason: 'Only direct CALL and qualified function calls in SELECT/WITH are checked for routine usages.' });
    }
    for (const reference of observed.filter(ref => routineMatches(ref, target, options))) {
      const start = part.start + reference.start, end = part.start + reference.end;
      references.push({ start, end, range: sourceRange(text, start, end), kind: 'stored-' + reference.kind,
        name: reference.name, editEligible: false, target });
    }
    if ((tokens[0].kind === 'word' && /^(?:CREATE|ALTER|DROP|RENAME|TRUNCATE|USE|SET|PREPARE|EXECUTE|DEALLOCATE|DELIMITER)$/.test(tokens[0].upper)) ||
        /\/\*!|\/\*M!/.test(source)) contextChanged = true;
  }
  return { references, unknown };
}

module.exports = { routineKinds, standaloneProcedureCall, routineProjectReferences };
