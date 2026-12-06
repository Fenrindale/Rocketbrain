'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { generatedDropSql, validateDropSql, generatedDropBatchSql,
  validateDropBatchSql, executeDropBatch } = require('../src/db/confirm-drop');

test('Confirm Drop generates one MySQL or MariaDB statement for the selected object', () => {
  const target = { schema: 'app', name: 'orders', kind: 'table' };
  assert.equal(generatedDropSql(target), 'DROP TABLE `orders`;');
  assert.equal(generatedDropSql(target, { qualify: 'always', ifExists: true }),
    'DROP TABLE IF EXISTS `app`.`orders`;');
  assert.deepEqual(validateDropSql('DROP TABLE IF EXISTS `app`.`orders`;', target), {
    sql: 'DROP TABLE IF EXISTS `app`.`orders`;', qualified: true, ifExists: true
  });
  assert.equal(generatedDropSql({ schema: 'app', name: 'a`b', kind: 'view' }, { qualify: 'always' }),
    'DROP VIEW `app`.`a``b`;');
});

test('edited SQL cannot change the selected Drop target or add another statement', () => {
  const target = { schema: 'app', name: 'orders', kind: 'table' };
  for (const sql of [
    'DROP VIEW `orders`;', 'DROP TABLE `customers`;', 'DROP TABLE `other`.`orders`;',
    'DROP TABLE `orders`; DROP TABLE `customers`;', 'DROP TABLE `orders`, `customers`;',
    'DROP DATABASE app;', 'DELETE FROM `orders`;', 'DROP TABLE /* ! */ `orders`, `other`;',
    'DROP TABLE IF EXISTS `orders` CASCADE;',
    '/* comment */ DROP TABLE `orders`;', 'DROP TABLE `orders`; -- comment'
  ]) assert.throws(() => validateDropSql(sql, target));
  assert.equal(validateDropSql('DROP TABLE `orders`;', target).qualified, false);
});

test('batch Confirm Drop keeps one exact statement per selected table or view', () => {
  const targets = [
    { schema: 'app', name: 'orders', kind: 'table' },
    { schema: 'app', name: 'daily;`view', kind: 'view' }
  ];
  const sql = generatedDropBatchSql(targets, { qualify: 'always', ifExists: true });
  assert.equal(sql, 'DROP TABLE IF EXISTS `app`.`orders`;\n' +
    'DROP VIEW IF EXISTS `app`.`daily;``view`;');
  assert.deepEqual(validateDropBatchSql(sql, targets).map(plan => plan.name),
    ['orders', 'daily;`view']);
  for (const edited of [
    'DROP TABLE `orders`;',
    'DROP TABLE `orders`;\nDROP VIEW `other`;',
    'DROP VIEW `daily;``view`;\nDROP TABLE `orders`;',
    'DROP TABLE `orders`;\nDROP VIEW `daily;``view`;\nDROP TABLE `extra`;',
    'DROP TABLE `orders`, `extra`;\nDROP VIEW `daily;``view`;',
    'DROP TABLE `orders`;\nDROP VIEW `daily;``view` CASCADE;',
    'DROP TABLE `orders`;\n/* hidden */ DROP VIEW `daily;``view`;'
  ]) assert.throws(() => validateDropBatchSql(edited, targets), edited);
  assert.throws(() => generatedDropBatchSql([targets[0], targets[0]]), /once/);
  assert.throws(() => generatedDropBatchSql([targets[0], { ...targets[0], kind: 'view' }]), /once/);
  assert.throws(() => generatedDropBatchSql([targets[0], { ...targets[1], schema: 'other' }]), /one current schema/);
});

test('batch execution stops before another DDL when the source or selection changes', async () => {
  const plans = [{ name: 'one' }, { name: 'two' }, { name: 'three' }];
  const executed = [];
  const outcome = await executeDropBatch(plans, async plan => { executed.push(plan.name); },
    () => { if (executed.length === 1) throw Error('selection changed'); });
  assert.deepEqual(executed, ['one']);
  assert.equal(outcome.completed, 1);
  assert.equal(outcome.attempted, 1);
  assert.match(outcome.failure.message, /selection changed/);
  const uncertain = await executeDropBatch(plans, async () => {
    const error = Error('timeout'); error.ddlAttempted = true; throw error;
  }, () => {});
  assert.equal(uncertain.completed, 0);
  assert.equal(uncertain.attempted, 1);
});
