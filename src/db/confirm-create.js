'use strict';

const { identifier } = require('./schema-rename');
const { tokenize, validateQuery } = require('./sql-policy');

function targetName(target) {
  if (!['database', 'schema', 'view'].includes(target?.kind)) {
    throw Error('Choose a database, schema, or view to create.');
  }
  const name = identifier(target.name, { table: true });
  const schema = target.kind === 'view' ? identifier(target.schema, { table: true }) : undefined;
  return { kind: target.kind, name, schema };
}

function quoted(name) { return '`' + name.replaceAll('`', '``') + '`'; }

function generatedCreateSql(target, sourceText = '') {
  const { kind, name, schema } = targetName(target);
  if (kind !== 'view') return `CREATE ${kind.toUpperCase()} ${quoted(name)};`;
  if (typeof sourceText !== 'string' || Buffer.byteLength(sourceText, 'utf8') > 120 * 1024) {
    throw Error('Enter a view source query of at most 120 KiB.');
  }
  return `CREATE VIEW ${quoted(schema)}.${quoted(name)} AS\n${sourceText.trim()}`;
}

function validateCreateSql(sql, target) {
  const { kind, name, schema } = targetName(target);
  if (typeof sql !== 'string' || Buffer.byteLength(sql, 'utf8') > 128 * 1024) {
    throw Error('The Create preview must contain one SQL statement of at most 128 KiB.');
  }
  const tokens = tokenize(sql, false, { allowOptimizerHints: false });
  const word = (index, expected) => tokens[index]?.kind === 'word' && tokens[index].upper === expected;
  const named = (index, expected) => tokens[index]?.kind === 'identifier' && tokens[index].value === expected;
  if (!word(0, 'CREATE') || !word(1, kind.toUpperCase())) {
    throw Error('The Create preview must keep the selected object type.');
  }
  const prefixLength = kind === 'view' ? 7 : 3;
  if (!named(2, kind === 'view' ? schema : name) ||
      (kind === 'view' && (tokens[3]?.value !== '.' || !named(4, name) || !word(5, 'AS')))) {
    throw Error('The Create preview must keep the selected name and schema.');
  }
  // A view's AS token is index 5; its source begins with token 6.
  const prefixTokens = tokens.slice(0, kind === 'view' ? 6 : prefixLength);
  let cursor = 0;
  for (const token of prefixTokens) {
    if (!/^\s*$/.test(sql.slice(cursor, token.start))) {
      throw Error('Remove comments and extra clauses from the Create preview header.');
    }
    cursor = token.end;
  }
  if (kind !== 'view') {
    if (tokens.length !== 3 || !/^\s*;?\s*$/.test(sql.slice(cursor))) {
      throw Error('Create Database and Create Schema support one named object without extra clauses.');
    }
    return { sql, kind, name };
  }
  const body = sql.slice(cursor).trim();
  const bodyTokens = tokenize(body, true, { allowOptimizerHints: false });
  if (!['SELECT', 'WITH'].includes(bodyTokens[0]?.upper) || bodyTokens[0]?.kind !== 'word') {
    throw Error('A view source must begin with SELECT or WITH.');
  }
  validateQuery(body, { readOnly: true, allowOptimizerHints: false });
  return { sql, kind, name, schema, sourceText: body };
}

module.exports = { generatedCreateSql, validateCreateSql };
