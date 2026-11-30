'use strict';

const maximum = 9223372036854775807n;
const minimum = -9223372036854775808n;
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const identifier = token => token && ['identifier', 'word'].includes(token.kind);
const integerSyntax = 'Use signed integer literals or known routine variables with +, - or *.';
const decimalSyntax = 'Use exact decimal literals or known numeric routine variables with +, - or *.';

function arithmetic(tokens, atom, combine, negate, syntax) {
  if (!tokens.length || tokens.length > 64) throw Error('Select an arithmetic expression with at most 64 tokens.');
  let cursor = 0;
  function primary() {
    const token = tokens[cursor++];
    if (symbol(token, '(')) {
      const value = binary(1);
      if (!symbol(tokens[cursor++], ')')) throw Error('Complete the arithmetic expression before refactoring.');
      return value;
    }
    if (symbol(token, '+')) return primary();
    if (symbol(token, '-')) return negate(primary());
    return atom(token);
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
  if (result.units === undefined) return;
  const sign = result.units < 0n ? '-' : '';
  const digits = result.units.toString().replace(/^-/, '').padStart(result.scale + 1, '0');
  if (!result.scale) return sign + digits;
  return sign + digits.slice(0, -result.scale) + '.' + digits.slice(-result.scale);
}

module.exports = { integerExpression, decimalExpression };
