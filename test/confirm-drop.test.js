'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { generatedDropSql, validateDropSql } = require('../src/db/confirm-drop');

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
