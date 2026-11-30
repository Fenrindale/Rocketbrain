'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { sqlStructure } = require('../src/db/sql-structure-vscode');

test('SQL Structure locates declarations, column lists, CTEs and independent statements by exact source spans', () => {
  const source = [
    '-- CREATE TABLE ignored (bogus INT)',
    'CREATE TABLE `actual`.`orders` (`id` INT, price DECIMAL(10,2), PRIMARY KEY (`id`));',
    'CREATE VIEW `order_totals`(total) AS SELECT SUM(price) FROM orders;',
    'WITH totals(amount) AS (SELECT 1), others AS (SELECT 2) SELECT amount FROM totals;',
    'SELECT \'CREATE TABLE misleading\';',
  ].join('\n');
  const entries = sqlStructure(source);
  assert.deepEqual(entries.map(entry => entry.name), ['actual.orders', 'order_totals', 'WITH', 'SELECT']);
  assert.deepEqual(entries[0].children.map(entry => entry.name), ['id', 'price']);
  assert.deepEqual(entries[1].children.map(entry => entry.name), ['total']);
  assert.deepEqual(entries[2].children.map(entry => entry.name), ['totals', 'others']);
  assert.equal(entries[2].children[0].children[0].name, 'amount');
  assert.equal(source.slice(entries[0].selection.start, entries[0].selection.end), '`orders`');
});

test('client delimiter and server DDL routine structure keep internal semicolons inside the declaration', () => {
  const routine = 'CREATE DEFINER=`admin`@`localhost` PROCEDURE `worker`(IN worker_id INT, OUT completed INT)\n' +
    'BEGIN\n SELECT worker_id;\n SET completed = 1;\nEND';
  const full = `DELIMITER $$\n${routine}$$\nDELIMITER ;\nCALL worker(0,@done);`;
  assert.deepEqual(sqlStructure(full).map(entry => [entry.name, entry.children.map(child => child.name)]),
    [['worker', ['worker_id', 'completed']], ['CALL', []]]);
  assert.deepEqual(sqlStructure(routine, {}, true).map(entry => entry.name), ['worker']);
  assert.deepEqual(sqlStructure('SELECT \'unterminated'), []);
});
