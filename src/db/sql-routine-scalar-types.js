'use strict';

const integerBits = new Map([['TINYINT', 8], ['SMALLINT', 16], ['MEDIUMINT', 24], ['INT', 32], ['INTEGER', 32], ['BIGINT', 64]]);
const strings = new Map([['CHAR', 255], ['VARCHAR', 16383]]);
const texts = new Map([['TINYTEXT', 255], ['TEXT', 65535], ['MEDIUMTEXT', 16777215], ['LONGTEXT', 4294967295]]);
const word = token => token?.kind === 'word' ? token.upper : '';
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;

function typeDimensions(tokens) {
  if (!symbol(tokens[0], '(') || !symbol(tokens.at(-1), ')')) return;
  const tail = tokens.slice(1, -1);
  if (tail.length !== 1 && tail.length !== 3) return;
  if (tail.length === 3 && !symbol(tail[1], ',')) return;
  const values = tail.filter((_, index) => index !== 1);
  if (!values.every(token => token.kind === 'number' && /^\d{1,5}$/.test(token.value))) return;
  return values.map(token => Number(token.value));
}

function routineScalarType(tokens) {
  const name = word(tokens[0]);
  const tail = tokens.slice(1);
  const sql = name + tail.map(token => token.kind === 'word' ? ' ' + token.upper : token.value).join('');
  if (integerBits.has(name)) {
    const unsigned = word(tail[0]) === 'UNSIGNED';
    if (!tail.length || tail.length === 1 && unsigned) return { family: 'integer', sql, bits: integerBits.get(name), unsigned };
    return;
  }
  if ((name === 'BOOL' || name === 'BOOLEAN') && !tail.length) return { family: 'boolean', sql };
  const dimensions = tail.length ? typeDimensions(tail) : [];
  if (!dimensions) return;
  if (name === 'DECIMAL' || name === 'NUMERIC') {
    const [precision = 10, scale = 0] = dimensions;
    if (precision >= 1 && precision <= 65 && scale <= Math.min(precision, 30)) return { family: 'decimal', sql, precision, scale };
  }
  if (strings.has(name)) {
    const length = dimensions[0] ?? (name === 'CHAR' ? 1 : 0);
    if (dimensions.length <= 1 && length >= 1 && length <= strings.get(name)) return { family: 'string', sql, length };
  }
  if (texts.has(name) && !tail.length) return { family: 'text', sql, length: texts.get(name) };
  if (name === 'DATE' && !tail.length) return { family: 'date', sql };
  if ((name === 'DATETIME' || name === 'TIME') && dimensions.length <= 1 && (dimensions[0] ?? 0) <= 6) {
    return { family: name.toLowerCase(), sql, scale: dimensions[0] ?? 0 };
  }
}

function integerFits(value, type) {
  const bits = BigInt(type.bits);
  return type.unsigned ? value >= 0n && value < (1n << bits) :
    value >= -(1n << (bits - 1n)) && value < (1n << (bits - 1n));
}

function numericSpelling(tokens) {
  const number = tokens.at(-1);
  if (number?.kind !== 'number' || !/^(?:\d{1,65}(?:\.\d{0,30})?|\.\d{1,30})$/.test(number.value)) return;
  if (tokens.length === 1) return number.value;
  if (tokens.length === 2 && (symbol(tokens[0], '+') || symbol(tokens[0], '-'))) return tokens[0].value + number.value;
}

function validDate(text) {
  const parts = /^([1-9][0-9]{3})-(\d{2})-(\d{2})$/.exec(text);
  if (!parts) return false;
  const value = new Date(text + 'T00:00:00Z');
  return !Number.isNaN(value.getTime()) && value.toISOString().startsWith(text + 'T');
}

function supportedScalarLiteral(tokens, type) {
  if (tokens.length === 1 && word(tokens[0]) === 'NULL') return true;
  const literal = tokens.length === 1 && tokens[0].kind === 'string' ? tokens[0].value : undefined;
  if (type.family === 'string') return literal !== undefined && Array.from(literal).length <= type.length;
  if (type.family === 'text') return literal !== undefined && Buffer.byteLength(literal) <= type.length;
  if (type.family === 'date') return literal !== undefined && validDate(literal);
  if (type.family === 'datetime') {
    const match = literal && /^(\d{4}-\d{2}-\d{2}) ([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?$/.exec(literal);
    return Boolean(match && validDate(match[1]) && (match[3]?.length ?? 0) <= type.scale);
  }
  if (type.family === 'time') {
    const match = literal && /^-?(\d{2,3}):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?$/.exec(literal);
    return Boolean(match && Number(match[1]) <= 838 && (match[2]?.length ?? 0) <= type.scale);
  }
  if (type.family === 'boolean') return tokens.length === 1 && ['TRUE', 'FALSE', '0', '1'].includes(tokens[0].upper ?? tokens[0].value);
  const numeric = numericSpelling(tokens);
  if (!numeric) return false;
  if (type.family === 'integer') return /^[+-]?\d+$/.test(numeric) && integerFits(BigInt(numeric), type);
  if (type.family !== 'decimal') return false;
  const [whole, fraction = ''] = numeric.replace(/^[+-]/, '').split('.');
  return whole.replace(/^0+/, '').length <= type.precision - type.scale && fraction.length <= type.scale;
}

module.exports = { integerFits, routineScalarType, supportedScalarLiteral, validDate };
