'use strict';

const { sourceTokens } = require('./sql-analysis');
const { supportedScalarLiteral, validDate } = require('./sql-routine-scalar-types');

const word = token => token?.kind === 'word' ? token.upper : '';
const symbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const string = token => token?.kind === 'string' ? token.value : undefined;

function asciiConcat(tokens) {
  const args = tokens.slice(2, -1);
  if (args.length < 3 || args.length % 2 !== 1 ||
      !args.every((token, index) => index % 2 ? symbol(token, ',') : /^[\x20-\x7e]+$/u.test(string(token) ?? ''))) return;
  return args.filter((_, index) => index % 2 === 0).map(token => token.value).join('');
}

function dateOffset(tokens) {
  const args = tokens.slice(2, -1);
  const text = string(args[1]);
  if (word(args[0]) !== 'DATE' || !validDate(text) || !symbol(args[2], ',') || word(args[3]) !== 'INTERVAL') return;
  const negative = symbol(args[4], '-'), signed = negative || symbol(args[4], '+');
  const quantity = args[4 + Number(signed)];
  if (args.length !== 6 + Number(signed) || quantity?.kind !== 'number' ||
      !/^\d{1,7}$/u.test(quantity.value) || word(args.at(-1)) !== 'DAY') return;
  const delta = Number(quantity.value) * (negative ? -1 : 1) * (word(tokens[0]) === 'DATE_SUB' ? -1 : 1);
  const date = new Date(text + 'T00:00:00.000Z');
  date.setUTCDate(date.getUTCDate() + delta);
  if (date.getUTCFullYear() >= 1000 && date.getUTCFullYear() <= 9999) return date.toISOString().slice(0, 10);
}

function portableScalarConstant(source, type, options) {
  if (!['date', 'string', 'text'].includes(type.family) || source.includes('\\')) return;
  const tokens = sourceTokens(source, options);
  let value;
  if (type.family === 'date' && tokens.length === 2 && word(tokens[0]) === 'DATE') {
    value = string(tokens[1]);
  } else if (symbol(tokens[1], '(') && tokens[0].end === tokens[1].start && tokens[1].close === tokens.length - 1) {
    if (type.family === 'date' && ['DATE_ADD', 'DATE_SUB'].includes(word(tokens[0]))) value = dateOffset(tokens);
    if (['string', 'text'].includes(type.family) && word(tokens[0]) === 'CONCAT') value = asciiConcat(tokens);
  }
  if (value === undefined) return;
  const literal = "'" + value.replaceAll("'", "''") + "'";
  if (!supportedScalarLiteral(sourceTokens(literal, options), type)) throw Error('The exact result does not fit ' + type.sql + '.');
  return literal;
}

module.exports = { portableScalarConstant };
