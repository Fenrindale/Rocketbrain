'use strict';

const { identifier, OracleProbeError } = require('./probe-transport');
const { oracleSourceTokens } = require('./probe-step-targets');

const lexical = /\s+|'(?:[^']|'')*'|(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:e[+-]?[0-9]{1,3})?|[a-z][a-z0-9_$#]*|\|\||<=|>=|<>|!=|[().,+*/=<>-]/iy;
const numeric = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:e[+-]?[0-9]{1,3})?$/i;
const binary = new Map([
  ['OR', [1, 'OR']], ['AND', [2, 'AND']], ['IS', [4, 'IS']],
  ['=', [4, 'EQ']], ['!=', [4, 'NE']], ['<>', [4, 'NE']], ['<', [4, 'LT']],
  ['<=', [4, 'LE']], ['>', [4, 'GT']], ['>=', [4, 'GE']],
  ['+', [5, 'ADD']], ['-', [5, 'SUB']], ['||', [5, 'CONCAT']], ['*', [6, 'MUL']], ['/', [6, 'DIV']]
]);
const reserved = new Set(['CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'IS', 'NOT', 'AND', 'OR', 'NULL', 'TRUE', 'FALSE']);
const declarationKeywords = new Set(['TYPE', 'SUBTYPE', 'CURSOR', 'PRAGMA', 'FUNCTION', 'PROCEDURE', 'BEGIN']);
const declaredScalarTypes = new Set(['NUMBER', 'VARCHAR2', 'BOOLEAN', 'DATE']);
const editorReference = /[A-Za-z][A-Za-z0-9_$#]*(?:[ \t]*\.[ \t]*[A-Za-z][A-Za-z0-9_$#]*)*/u;
const dateOnly = /^(?!0000)\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/u;
const dateTime = /^(?!0000)\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/u;
const builtinArity = new Map([
  ['ABS', [1]], ['CEIL', [1]], ['FLOOR', [1]], ['MOD', [2]], ['ROUND', [1, 2]], ['SIGN', [1]], ['TRUNC', [1, 2]],
  ['LENGTH', [1]], ['LOWER', [1]], ['UPPER', [1]], ['TRIM', [1]], ['REPLACE', [2, 3]], ['SUBSTR', [2, 3]],
  ['NVL', [2]], ['COALESCE', [2, 3]]
]);

const invalid = (message = 'Choose a bounded Oracle scalar expression with literals, declared variables and supported operators.') =>
  new OracleProbeError('invalid-expression', message);

function parseExpression(text) {
  if (typeof text !== 'string' || !text.trim() || Buffer.byteLength(text, 'utf8') > 1024 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) {
    throw invalid();
  }
  const scanner = new RegExp(lexical);
  const tokens = [];
  while (scanner.lastIndex < text.length) {
    const next = scanner.exec(text)?.[0];
    if (!next) throw invalid();
    if (!/^\s/.test(next)) tokens.push(next[0] === "'" ? next : next.toUpperCase());
    if (tokens.length > 98) throw invalid();
  }
  let at = 0;
  const operations = [];
  const take = token => {
    if (tokens[at] !== token) return false;
    at++;
    return true;
  };
  const expect = token => { if (!take(token)) throw invalid(); };
  const emit = (opcode, value = null) => {
    if (operations.length >= 48) throw invalid();
    operations.push([opcode, value]);
  };

  function prefix(depth) {
    const token = tokens[at++];
    if (token === '(') {
      expression(1, depth + 1);
      expect(')');
    } else if (token === '+' || token === '-' || token === 'NOT') {
      expression(token === 'NOT' ? 3 : 7, depth + 1);
      emit(token === '+' ? 'POS' : token === '-' ? 'NEG' : 'NOT');
    } else if (token === 'CASE') {
      let branches = 0;
      do {
        expect('WHEN');
        expression(1, depth + 1);
        expect('THEN');
        expression(1, depth + 1);
        branches++;
      } while (tokens[at] === 'WHEN');
      if (take('ELSE')) expression(1, depth + 1);
      else emit('NULL');
      expect('END');
      for (let i = 0; i < branches; i++) emit('CASE');
    } else if (['NULL', 'TRUE', 'FALSE'].includes(token)) emit(token);
    else if (token === 'DATE' && tokens[at]?.startsWith("'")) {
      const value = tokens[at++].slice(1, -1);
      if (!dateOnly.test(value)) throw invalid('Use DATE followed by a YYYY-MM-DD date literal.');
      emit('DATE', value + 'T00:00:00');
    }
    else if (token?.startsWith("'")) emit('CHAR', token.slice(1, -1).replaceAll("''", "'"));
    else if (token && token.length <= 128 && numeric.test(token)) emit('NUMBER', token);
    else if (token && identifier.test(token) && !reserved.has(token)) {
      if (take('.')) {
        const field = tokens[at++];
        if (!field || !identifier.test(field) || reserved.has(field)) throw invalid();
        emit('VARIABLE', token + '.' + field);
        return;
      }
      if (!take('(')) { emit('VARIABLE', token); return; }
      const allowed = builtinArity.get(token);
      if (!allowed) throw invalid('Choose a supported Oracle scalar function.');
      let argumentsSeen = 0;
      do {
        if (++argumentsSeen > allowed.at(-1)) throw invalid();
        expression(1, depth + 1);
      } while (take(','));
      expect(')');
      if (!allowed.includes(argumentsSeen)) throw invalid();
      emit(token + '_' + argumentsSeen);
    }
    else throw invalid();
  }

  function expression(minimum, depth) {
    if (depth > 12) throw invalid();
    prefix(depth);
    for (let pair; (pair = binary.get(tokens[at])) && pair[0] >= minimum;) {
      at++;
      const [precedence, operation] = pair;
      if (operation === 'IS') {
        const negate = take('NOT');
        expect('NULL');
        emit(negate ? 'IS_NOT_NULL' : 'IS_NULL');
      } else {
        expression(precedence + 1, depth + 1);
        emit(operation);
      }
    }
  }

  expression(1, 0);
  if (at !== tokens.length) throw invalid();
  return operations;
}

function packageMemberTokens(tokens, activeLine) {
  if (!Number.isSafeInteger(activeLine) || activeLine < 1 || tokens[1]?.text !== 'BODY') return null;
  const members = [];
  for (let i=3;i<tokens.length-2;i++) {
    if (['PROCEDURE','FUNCTION'].includes(tokens[i].text) && identifier.test(tokens[i+1].text)) members.push(i);
  }
  if (members.length>512) return null;
  const choices=[];
  for (let i=0;i<members.length;i++) {
    const start=members[i], limit=members[i+1] ?? tokens.length;
    const name=tokens[start+1].text;
    if (tokens[start].line>activeLine || tokens[limit-1].line<activeLine) continue;
    const member=tokens.slice(start,limit);
    const begin=member.findIndex(token=>token.text==='BEGIN');
    if (begin<0) continue;
    const end=[];
    for (let at=begin+1;at+2<member.length;at++) {
      if (member[at].text==='END' && member[at+1].text===name && member[at+2].text===';' &&
          [undefined,'END','BEGIN','FUNCTION','PROCEDURE'].includes(member[at+3]?.text)) end.push(at+2);
    }
    if (end.length!==1 || member[end[0]].line<activeLine ||
        tokens[start].line===activeLine && tokens[start-1]?.line===activeLine ||
        member[end[0]].line===activeLine && tokens[start+end[0]+1]?.line===activeLine) continue;
    choices.push({tokens:member.slice(0,end[0]+1),parametersOnly:activeLine<member[begin].line});
  }
  return choices.length===1 ? choices[0] : null;
}

function declaredScalars(source, activeLine) {
  const declarations = new Map();
  const all = oracleSourceTokens(source);
  const scope = all[0]?.text === 'PACKAGE' ? packageMemberTokens(all,activeLine) : {tokens:all};
  if (!scope) return declarations;
  const tokens = scope.tokens.map(token => token.text);
  if (!['FUNCTION', 'PROCEDURE'].includes(tokens[0]) || tokens.includes('DECLARE')) return declarations;
  const firstBegin = tokens.indexOf('BEGIN');
  if (firstBegin === -1 || tokens.slice(2, firstBegin).some(token => ['FUNCTION', 'PROCEDURE'].includes(token))) return declarations;

  const recordTypes = new Map();

  function simpleType(at) {
    if (!['%', '.'].includes(tokens[at + 1])) return tokens[at];
  }

  function addDeclaration(start, end, parameter) {
    const name = tokens[start];
    if (start >= end || !identifier.test(name || '') || declarationKeywords.has(name)) return;
    let type = start + 1;
    if (parameter && tokens[type] === 'IN') type++;
    if (parameter && tokens[type] === 'OUT') type++;
    if (!parameter && tokens[type] === 'CONSTANT') type++;
    const typeName = type < end && simpleType(type);
    if (declaredScalarTypes.has(typeName)) declarations.set(name, typeName);
    if (!parameter && recordTypes.has(typeName)) {
      for (const [field, scalar] of recordTypes.get(typeName)) declarations.set(name + '.' + field, scalar);
    }
  }

  function recordDeclaration(start, end) {
    const typeName = tokens[start + 1];
    if (end <= start + 5 || !identifier.test(typeName || '') || declaredScalarTypes.has(typeName) ||
        tokens[start + 2] !== 'IS' || tokens[start + 3] !== 'RECORD' ||
        tokens[start + 4] !== '(' || tokens[end - 1] !== ')') return;
    const fields = new Map(), seen = new Set();
    let depth = 0, fieldStart = start + 5;
    for (let at = fieldStart; at < end; at++) {
      const token = tokens[at];
      if (!depth && (token === ',' || at === end - 1 && token === ')')) {
        const field = tokens[fieldStart];
        if (at <= fieldStart + 1 || !identifier.test(field || '') || seen.has(field)) return;
        seen.add(field);
        const type = simpleType(fieldStart + 1);
        if (declaredScalarTypes.has(type)) fields.set(field, type);
        fieldStart = at + 1;
      } else if (token === '(') depth++;
      else if (token === ')' && --depth < 0) return;
    }
    if (depth === 0 && fieldStart === end) recordTypes.set(typeName, fields);
  }

  let afterHeader = 2;
  if (tokens[2] === '(') {
    let depth = 0, start = 3;
    for (let i = 3; i < firstBegin; i++) {
      if (depth === 0 && [',', ')'].includes(tokens[i])) {
        addDeclaration(start, i, true);
        start = i + 1;
        if (tokens[i] === ')') { afterHeader = start; break; }
      } else if (tokens[i] === '(') depth++;
      else if (tokens[i] === ')') depth--;
    }
  }
  const body = tokens.slice(afterHeader, firstBegin).findIndex(token => token === 'IS' || token === 'AS');
  if (body < 0) return new Map();
  if (scope.parametersOnly) return declarations;
  let start = afterHeader + body + 1;
  for (let i = start; i < firstBegin; i++) {
    if (tokens[i] !== ';') continue;
    if (tokens[start] === 'TYPE') recordDeclaration(start, i);
    else addDeclaration(start, i, false);
    start = i + 1;
  }
  // A numeric/cursor loop may introduce a different declaration with the same name.
  const shadowed = new Set();
  for (let i = firstBegin; i + 2 < tokens.length; i++) {
    if (tokens[i] === 'FOR' && tokens[i + 2] === 'IN') shadowed.add(tokens[i + 1]);
  }
  if (shadowed.size) {
    for (const name of declarations.keys()) if (shadowed.has(name.split('.')[0])) declarations.delete(name);
  }
  return declarations;
}

function scalarOperand(type, value) {
  if (type === 'BOOLEAN') {
    if (value === null) return ['BOOLEAN_NULL', null];
    const truth = value.trim().toUpperCase();
    if (truth === 'TRUE' || truth === 'FALSE') return [truth, null];
    throw invalid('Oracle did not return a valid PL/SQL BOOLEAN value.');
  }
  if (type === 'DATE') {
    const normalized = value === null ? null : value.trim();
    if (normalized !== null && !dateTime.test(normalized)) {
      throw invalid('Oracle did not return a supported DATE with a positive year.');
    }
    return [type, normalized];
  }
  const normalized = type === 'NUMBER' && typeof value === 'string' ? value.trim() : value;
  if (normalized !== null && (type === 'NUMBER'
    ? normalized.length > 128 || !numeric.test(normalized)
    : Buffer.byteLength(normalized, 'utf8') > 4000 || normalized.includes('\0'))) {
    throw invalid('The current Oracle scalar value cannot be represented by a supported typed bind.');
  }
  return [type, normalized];
}

function recordFields(declarations, name) {
  const prefix = name + '.';
  const fields = [];
  for (const [path, type] of declarations) {
    if (path.startsWith(prefix)) fields.push({ name: path.slice(prefix.length), path, type });
    if (fields.length > 64) return [];
  }
  return fields;
}

module.exports = { dateTime, declaredScalars, editorReference, parseExpression, recordFields, scalarOperand };
