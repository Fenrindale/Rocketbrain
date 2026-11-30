'use strict';

const { supportedScalarLiteral } = require('./sql-routine-scalar-types');

const maximum = 9223372036854775807n;
const minimum = -9223372036854775808n;
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const identifier = token => token && ['identifier', 'word'].includes(token.kind);
const integerSyntax = 'Use signed integer literals or known routine variables with +, - or *.';
const decimalSyntax = 'Use exact decimal literals or known numeric routine variables with +, - or *.';

function arithmetic(tokens, atom, combine, negate, syntax, record = value => value) {
  if (!tokens.length || tokens.length > 64) throw Error('Select an arithmetic expression with at most 64 tokens.');
  let cursor = 0;
  function primary() {
    const first = cursor;
    const token = tokens[cursor++];
    if (symbol(token, '(')) {
      const value = binary(1);
      if (!symbol(tokens[cursor++], ')')) throw Error('Complete the arithmetic expression before refactoring.');
      return record(value, first, cursor);
    }
    if (symbol(token, '+') || symbol(token, '-')) {
      const value = primary();
      return record(token.value === '-' ? negate(value) : value, first, cursor);
    }
    return record(atom(token), first, cursor);
  }
  function binary(precedence) {
    const first = cursor;
    let value = primary();
    while (true) {
      const next = tokens[cursor];
      const strength = symbol(next, '*') ? 2 : symbol(next, '+') || symbol(next, '-') ? 1 : 0;
      if (strength < precedence) return value;
      cursor++;
      value = record(combine(value, next.value, binary(strength + 1)), first, cursor);
    }
  }
  const value = binary(1);
  if (cursor !== tokens.length) throw Error(syntax);
  return value;
}

function signed(value) {
  if (value !== undefined && (value < minimum || value > maximum)) throw Error('The signed integer expression can overflow BIGINT.');
  return value;
}

function integerExpression(tokens, fields) {
  return arithmetic(tokens, token => {
    if (token?.kind === 'number' && /^\d{1,19}$/u.test(token.value)) return signed(BigInt(token.value));
    if (identifier(token) && fields.has(token.value.toLowerCase())) return undefined;
    throw Error(integerSyntax);
  }, (left, operator, right) => {
    if (left === undefined || right === undefined) return undefined;
    return signed(operator === '+' ? left + right : operator === '-' ? left - right : left * right);
  }, value => signed(value === undefined ? value : -value), integerSyntax);
}

function checked(value) {
  if (value.scale > 30 || value.units !== undefined && value.units.toString().replace(/^-/, '').length > 65) {
    throw Error('The intermediate decimal would exceed the supported exact precision.');
  }
  if (!value.decimal) signed(value.units);
  return value;
}

function decimalExpression(tokens, fields) {
  const result = arithmetic(tokens, token => {
    if (token?.kind === 'number' && /^(?:\d{1,65}(?:\.\d{0,30})?|\.\d{1,30})$/u.test(token.value)) {
      const [whole, fraction = ''] = token.value.split('.');
      if (whole.length + fraction.length > 65) throw Error('The decimal literal exceeds the supported exact precision.');
      return checked({ units: BigInt(whole + fraction), scale: fraction.length, decimal: token.value.includes('.') });
    }
    const field = identifier(token) && fields.get(token.value.toLowerCase());
    if (field?.family === 'decimal') return { scale: field.scale, decimal: true };
    if (field?.family === 'integer' && !field.unsigned) return { scale: 0, decimal: false };
    throw Error(decimalSyntax);
  }, (left, operator, right) => {
    const multiply = operator === '*';
    const scale = multiply ? left.scale + right.scale : Math.max(left.scale, right.scale);
    const decimal = left.decimal || right.decimal;
    if (left.units === undefined || right.units === undefined) return checked({ scale, decimal });
    if (multiply) return checked({ units: left.units * right.units, scale, decimal });
    const a = left.units * 10n ** BigInt(scale - left.scale);
    const b = right.units * 10n ** BigInt(scale - right.scale);
    return checked({ units: operator === '+' ? a + b : a - b, scale, decimal });
  }, value => checked({ ...value, units: value.units === undefined ? undefined : -value.units }), decimalSyntax);
  if (result.units !== undefined) return decimalText(result.units, result.scale);
}

function decimalText(units, scale) {
  const sign = units < 0n ? '-' : '';
  const digits = units.toString().replace(/^-/, '').padStart(scale + 1, '0');
  return scale ? sign + digits.slice(0, -scale) + '.' + digits.slice(-scale) : sign + digits;
}

const errorTotal = 'The arithmetic can exceed its exact SQL range or precision.';
const abs = value => value < 0n ? -value : value;

function exactInterval(lower, upper, scale, decimal, precision) {
  const width = (abs(lower) > abs(upper) ? abs(lower) : abs(upper)).toString().length;
  if (decimal ? scale > 30 || precision > 65 || width > precision : lower < minimum || upper > maximum) {
    throw Error(errorTotal);
  }
  return { lower, upper, scale, decimal, precision };
}

function exactAtom(token, fields) {
  if (token?.kind === 'number' && /^(?:\d{1,65}(?:\.\d{0,30})?|\.\d{1,30})$/u.test(token.value)) {
    const [whole, fraction = ''] = token.value.split('.');
    if (!token.value.includes('.') && whole.length > 19) throw Error(errorTotal);
    const units = BigInt(whole + fraction);
    return exactInterval(units, units, fraction.length, token.value.includes('.'), (whole + fraction).length);
  }
  const field = identifier(token) && fields.get(token.value.toLowerCase());
  if (field?.bounds) return field.bounds;
  if (field?.family === 'integer' && !field.unsigned) {
    const magnitude = 1n << BigInt(field.bits - 1);
    return exactInterval(-magnitude, magnitude - 1n, 0, false, magnitude.toString().length + 1);
  }
  if (field?.family === 'decimal') {
    const limit = 10n ** BigInt(field.precision) - 1n;
    return exactInterval(-limit, limit, field.scale, true, field.precision);
  }
  throw Error(decimalSyntax);
}

function exactCombine(left, operator, right) {
  const decimal = left.decimal || right.decimal;
  if (operator === '*') {
    const values = [left.lower * right.lower, left.lower * right.upper, left.upper * right.lower, left.upper * right.upper];
    values.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
    return exactInterval(values[0], values.at(-1), left.scale + right.scale, decimal,
      decimal ? left.precision + right.precision : 20);
  }
  const scale = Math.max(left.scale, right.scale);
  const a = 10n ** BigInt(scale - left.scale), b = 10n ** BigInt(scale - right.scale);
  const lower = operator === '+' ? left.lower * a + right.lower * b : left.lower * a - right.upper * b;
  const upper = operator === '+' ? left.upper * a + right.upper * b : left.upper * a - right.lower * b;
  const precision = decimal ? Math.max(left.precision - left.scale, right.precision - right.scale) + scale + 1 : 20;
  return exactInterval(lower, upper, scale, decimal, precision);
}

function exactArithmetic(tokens, fields, record) {
  return arithmetic(tokens, token => exactAtom(token, fields), exactCombine,
    value => exactInterval(-value.upper, -value.lower, value.scale, value.decimal, value.precision), decimalSyntax, record);
}

function exactSubexpression(tokens, fields, { start, end }) {
  let chosen;
  const original = exactArithmetic(tokens, fields, (bounds, first, last) => {
    if (tokens[first].start === start && tokens[last - 1].end === end) chosen = { bounds, first, last };
    return bounds;
  });
  if (!chosen) throw Error('Select one complete subexpression with its original arithmetic grouping.');
  const { bounds, first, last } = chosen;
  const type = bounds.decimal ? 'DECIMAL(' + bounds.precision + ',' + bounds.scale + ')' : 'BIGINT';
  const synthetic = 'bound local';
  const variables = new Map(fields).set(synthetic, { bounds: bounds.decimal ? bounds : { ...bounds, precision: 20 } });
  const replaced = exactArithmetic(
    [...tokens.slice(0, first), { kind: 'identifier', value: synthetic }, ...tokens.slice(last)], variables);
  if (original.lower !== replaced.lower || original.upper !== replaced.upper ||
      original.scale !== replaced.scale || original.decimal !== replaced.decimal) throw Error(errorTotal);
  return { type };
}

function routineInputArithmetic(tokens, parameters) {
  const inputs = new Map();
  for (const [index, parameter] of parameters.entries()) {
    const { name, mode, type } = parameter;
    if (mode === 'IN' && ['integer', 'decimal'].includes(type.family) && !type.unsigned) {
      inputs.set(name.toLowerCase(), { type, index, name });
    }
  }
  const references = [...new Set(tokens.filter(identifier).map(token => token.value.toLowerCase()))];
  if (!references.length || references.some(name => !inputs.has(name))) return;
  const fields = new Map(references.map(name => [name, inputs.get(name).type]));
  exactArithmetic(tokens, fields);

  return actuals => {
    const bound = new Map();
    let hasNull = false;
    for (const name of references) {
      const { type, index, name: formal } = inputs.get(name);
      const actual = actuals[index];
      if (!actual || !supportedScalarLiteral(actual, type)) {
        throw Error('Use an exact ' + type.sql + ' literal for IN parameter ' + formal + ' in each matching CALL.');
      }
      if (actual[0]?.kind === 'word' && actual[0].upper === 'NULL') {
        hasNull = true;
        continue;
      }
      const range = exactAtom({ kind: 'identifier', value: name }, fields);
      const [whole, fraction = ''] = actual.at(-1).value.split('.');
      const units = BigInt(whole + fraction.padEnd(range.scale, '0')) * (symbol(actual[0], '-') ? -1n : 1n);
      bound.set(name, { bounds: { ...range, lower: units, upper: units } });
    }
    // Each arithmetic operator propagates NULL, and the same expression has passed the total-range proof.
    if (hasNull) return 'NULL';
    const value = exactArithmetic(tokens, bound);
    const literal = decimalText(value.lower, value.scale);
    return value.scale ? literal.replace(/0+$/u, '').replace(/\.$/u, '') : literal;
  };
}

module.exports = { integerExpression, decimalExpression, exactSubexpression, routineInputArithmetic };
