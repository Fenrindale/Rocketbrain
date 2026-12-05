'use strict';

const { qualifiedSqlName } = require('./object-reference');
const { validName } = require('./join-catalog');
const { tokenize } = require('./sql-policy');

function assertTarget({ schema, name, kind } = {}) {
  if (!validName(schema) || !validName(name) || !['table', 'view'].includes(kind)) {
    throw Error('Choose a current table or view before opening Confirm Drop.');
  }
}

function generatedDropSql(target, { qualify = 'auto', ifExists = false } = {}) {
  assertTarget(target);
  if (!['auto', 'never', 'always'].includes(qualify) || typeof ifExists !== 'boolean') {
    throw Error('Choose supported Confirm Drop options.');
  }
  // The MySQL/MariaDB explorer owns one active schema. Auto can use the
  // current schema; Always includes it in the statement explicitly.
  const name = qualify === 'always'
    ? qualifiedSqlName('mysql', target.schema, target.name)
    : qualifiedSqlName('mysql', target.name);
  return `DROP ${target.kind.toUpperCase()}${ifExists ? ' IF EXISTS' : ''} ${name};`;
}

function validateDropSql(sql, target) {
  assertTarget(target);
  if (typeof sql !== 'string' || Buffer.byteLength(sql, 'utf8') > 4096) {
    throw Error('The Confirm Drop preview must contain one short SQL statement.');
  }
  const tokens = tokenize(sql, false, { allowOptimizerHints: false });
  let cursor = 0;
  for (const token of tokens) {
    if (!/^\s*$/.test(sql.slice(cursor, token.start))) {
      throw Error('Confirm Drop preview cannot contain comments or extra statements.');
    }
    cursor = token.end;
  }
  if (!/^\s*;?\s*$/.test(sql.slice(cursor))) {
    throw Error('Confirm Drop preview cannot contain comments or extra statements.');
  }
  let index = 0;
  const keyword = value => tokens[index]?.kind === 'word' && tokens[index++].upper === value;
  if (!keyword('DROP') || !keyword(target.kind.toUpperCase())) {
    throw Error('Confirm Drop can only remove the selected table or view.');
  }
  let ifExists = false;
  if (tokens[index]?.kind === 'word' && tokens[index].upper === 'IF') {
    ifExists = true;
    if (!keyword('IF') || !keyword('EXISTS')) throw Error('Use a valid IF EXISTS clause.');
  }
  const identifier = token => token && ['word', 'identifier'].includes(token.kind) && validName(token.value);
  const first = tokens[index++];
  if (!identifier(first)) throw Error('Confirm Drop requires a table or view name.');
  let schema, name = first.value;
  if (tokens[index]?.value === '.') {
    index++;
    const second = tokens[index++];
    if (!identifier(second)) throw Error('Confirm Drop requires one object name after the schema.');
    schema = first.value;
    name = second.value;
  }
  if (index !== tokens.length || name !== target.name || schema && schema !== target.schema) {
    throw Error('The edited SQL must still drop only the selected table or view.');
  }
  return { sql, qualified: Boolean(schema), ifExists };
}

module.exports = { generatedDropSql, validateDropSql };
