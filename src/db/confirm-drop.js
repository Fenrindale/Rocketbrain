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

const maxDropTargets = 16;
function assertDropTargets(targets) {
  if (!Array.isArray(targets) || targets.length < 2 || targets.length > maxDropTargets) {
    throw Error('Choose between two and 16 current tables or views for Confirm Drop.');
  }
  const keys = new Set(), schema = targets[0]?.schema;
  for (const target of targets) {
    assertTarget(target);
    if (target.schema !== schema) throw Error('Confirm Drop requires objects from one current schema.');
    const key = JSON.stringify([target.schema, target.name]);
    if (keys.has(key)) throw Error('Select each Confirm Drop object only once.');
    keys.add(key);
  }
}

function generatedDropBatchSql(targets, options = {}) {
  assertDropTargets(targets);
  return targets.map(target => generatedDropSql(target, options)).join('\n');
}

function splitDropStatements(sql) {
  if (typeof sql !== 'string' || Buffer.byteLength(sql, 'utf8') > maxDropTargets * 4096) {
    throw Error('Confirm Drop preview is too large.');
  }
  const statements = [];
  let start = 0, quoted = false;
  for (let at = 0; at < sql.length; at++) {
    if (sql[at] === '`') {
      if (quoted && sql[at + 1] === '`') { at++; continue; }
      quoted = !quoted;
    } else if (sql[at] === ';' && !quoted) {
      const statement = sql.slice(start, at + 1);
      if (!statement.trim()) throw Error('Confirm Drop preview contains an empty statement.');
      statements.push(statement);
      start = at + 1;
    }
  }
  if (quoted) throw Error('The Confirm Drop identifier is not closed.');
  if (sql.slice(start).trim()) statements.push(sql.slice(start));
  return statements;
}

function validateDropBatchSql(sql, targets) {
  assertDropTargets(targets);
  const statements = splitDropStatements(sql);
  if (statements.length !== targets.length) {
    throw Error('Confirm Drop preview must contain one statement per selected object.');
  }
  return statements.map((statement, index) => ({ ...targets[index],
    ...validateDropSql(statement, targets[index]) }));
}

async function executeDropBatch(plans, execute, guard) {
  let completed = 0, attempted = 0, failure;
  for (const plan of plans) {
    try {
      guard();
      await execute(plan);
      completed++;
      attempted++;
    } catch (error) {
      if (error?.ddlAttempted === true) attempted++;
      failure = error;
      break;
    }
  }
  return { completed, attempted, failure };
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

module.exports = { generatedDropSql, validateDropSql, generatedDropBatchSql,
  validateDropBatchSql, executeDropBatch, maxDropTargets };
