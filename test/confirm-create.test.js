'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { generatedCreateSql, validateCreateSql } = require('../src/db/confirm-create');

test('Create Database and Schema keep the chosen identifier and refuse extra administration', () => {
  for (const kind of ['database', 'schema']) {
    const target = { kind, name: 'new`data' };
    const sql = generatedCreateSql(target);
    assert.equal(sql, `CREATE ${kind.toUpperCase()} \`new\`\`data\`;`);
    assert.equal(validateCreateSql(sql, target).name, target.name);
    assert.throws(() => validateCreateSql(`CREATE ${kind.toUpperCase()} \`other\`;`, target), /selected name/);
    assert.throws(() => validateCreateSql(`CREATE ${kind.toUpperCase()} \`new\`\`data\`; DROP TABLE x`, target));
    assert.throws(() => validateCreateSql(`CREATE ${kind.toUpperCase()} IF NOT EXISTS \`new\`\`data\`;`, target));
  }
  assert.throws(() => generatedCreateSql({ kind: 'database', name: '../escape' }), /identifier/);
});

test('Create View requires its selected qualified target and a read-only SELECT source', () => {
  const target = { kind: 'view', schema: 'app', name: 'active_orders' };
  const sql = generatedCreateSql(target, 'SELECT id, total FROM orders WHERE total > 0');
  assert.equal(validateCreateSql(sql, target).sourceText, 'SELECT id, total FROM orders WHERE total > 0');
  assert.throws(() => validateCreateSql(sql.replace('`app`', '`other`'), target), /selected name and schema/);
  assert.throws(() => validateCreateSql(sql.replace('SELECT id, total FROM orders WHERE total > 0',
    'SELECT id INTO OUTFILE \'server-file\' FROM orders'), target));
  assert.throws(() => validateCreateSql(generatedCreateSql(target, 'DELETE FROM orders'), target), /SELECT or WITH/);
  assert.throws(() => validateCreateSql(sql + '; DROP TABLE orders;', target));
  assert.throws(() => validateCreateSql(sql.replace('CREATE VIEW', 'CREATE /* concealed */ VIEW'), target),
    /comments and extra clauses/);
});
