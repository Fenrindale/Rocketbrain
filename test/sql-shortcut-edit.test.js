'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { completeStatement, moveStatement, moveElement } = require('../src/db/sql-shortcut-edit');
const { adjacentRoutine, sqlStructure } = require('../src/db/sql-structure-vscode');

const options = { dialect: 'mysql', sqlMode: [] };
const cursor = (source, part, inside = 0) => {
  const offset = source.indexOf(part) + inside;
  assert.ok(offset >= inside);
  return { anchor: offset, active: offset };
};
function apply(source, result) {
  assert.ok(result);
  for (const edit of [...result.edits].reverse()) source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
  return source;
}

test('SQL statement completion closes unfinished trailing expression parentheses and preserves comments and CRLF', () => {
  const source = "SELECT 1;\r\n  SELECT CONCAT('a;b', ABS(2 -- keep comment";
  const selected = cursor(source, '2');
  const plan = completeStatement(source, { anchor: selected.anchor + 1, active: selected.active + 1 }, options);
  const result = apply(source, plan);
  assert.equal(result, "SELECT 1;\r\n  SELECT CONCAT('a;b', ABS(2)); -- keep comment\r\n  ");
  assert.equal(plan.active, result.length);
  assert.equal(plan.anchor, result.length);
});

test('SQL statement completion moves past an existing terminator without adding another', () => {
  const source = '    SELECT 1; SELECT 2;';
  const plan = completeStatement(source, cursor(source, '1'), options);
  const result = apply(source, plan);
  assert.equal(result, '    SELECT 1;\n    SELECT 2;');
  assert.equal(plan.active, result.indexOf('SELECT 2'));
  const lines = 'SELECT 1; -- note\nSELECT 2;';
  const visit = completeStatement(lines, cursor(lines, '1'), options);
  assert.equal(apply(lines, visit), lines);
  assert.equal(visit.active, lines.indexOf('SELECT 2'));
});

test('SQL completion uses the editor line ending for one-line source and places the cursor after it', () => {
  const source = 'SELECT ABS(17';
  const active = { anchor: source.length, active: source.length };
  for (const eol of ['\n', '\r\n']) {
    const plan = completeStatement(source, active, { ...options, eol });
    const result = apply(source, plan);
    assert.equal(result, 'SELECT ABS(17);' + eol);
    assert.equal(plan.anchor, result.length);
    assert.equal(plan.active, result.length);
  }
});

test('SQL completion closes CREATE TABLE and formats only the active statement with the document line endings', () => {
  const table = 'create table audit_example(id INT, label VARCHAR(40)';
  const selected = { anchor: table.length, active: table.length };
  const plan = completeStatement(table, selected, { ...options, keywordCase: 'upper' });
  assert.equal(apply(table, plan), 'CREATE table audit_example(id INT, label VARCHAR(40));\n');
  const source = 'SELECT     1;\r\nselect  id from audit_example';
  const active = { anchor: source.length, active: source.length };
  const formatted = completeStatement(source, active, { ...options, keywordCase: 'upper' });
  const result = apply(source, formatted);
  assert.equal(result, 'SELECT     1;\r\nSELECT id\r\nFROM audit_example;\r\n');
  assert.equal(formatted.active, result.length);
});

test('SQL statement completion leaves ambiguous or incomplete SQL untouched', () => {
  for (const source of ['SELECT 1 WHERE', 'SELECT 1 +', 'SELECT 1 AS', 'SELECT ABS(', 'SELECT \'a', 'SELECT 1\nSELECT 2']) {
    const select = { anchor: source.length, active: source.length };
    assert.equal(completeStatement(source, select, options), undefined, source);
  }
  const terminated = 'SELECT ABS(1;';
  assert.equal(completeStatement(terminated, cursor(terminated, '1'), options), undefined);
  assert.equal(completeStatement('SELECT 1', { anchor: 0, active: 2 }, options), undefined);
});

test('SQL statement movement swaps multi-line atomic statements and preserves the selected SQL tokens', () => {
  const source = "SELECT 'a;b',\r\n  12 AS second;\r\n\r\nSELECT 90 AS last\r\n";
  const anchor = source.indexOf('AS second') + 3;
  const moving = moveStatement(source, { anchor: anchor + 6, active: anchor }, 1, options);
  const result = apply(source, moving);
  assert.equal(result, "SELECT 90 AS last;\r\n\r\nSELECT 'a;b',\r\n  12 AS second\r\n");
  assert.equal(result.slice(moving.active, moving.anchor), 'second');
  assert.equal(apply(result, moveStatement(result, moving, -1, options)), source);
});

test('SQL statement movement preserves custom delimiters and rejects split bodies, directives and detached comments', () => {
  const first = 'CREATE PROCEDURE first() BEGIN SELECT 1; END';
  const second = 'CREATE PROCEDURE second() BEGIN SELECT 2; END';
  const custom = `DELIMITER $$\n${first}$$\n${second}$$\nDELIMITER ;\nSELECT 3;`;
  const plan = moveStatement(custom, cursor(custom, 'first()'), 1, options);
  assert.equal(apply(custom, plan), `DELIMITER $$\n${second}$$\n${first}$$\nDELIMITER ;\nSELECT 3;`);
  assert.equal(moveStatement(custom, cursor(custom, 'second()'), 1, options), undefined);
  for (const source of [
    `${first};\nSELECT 2;`, 'SELECT 1; -- owner\nSELECT 2;', '-- owner\nSELECT 1;\nSELECT 2;',
    'SELECT 1;\nSELECT 2; -- owner'
  ]) assert.equal(moveStatement(source, cursor(source, '1'), 1, options), undefined);
});

test('SQL element movement preserves wrapper and list boundaries across projections, sort keys and nested arguments', () => {
  const source = "SELECT DISTINCT CONCAT('first,a', 'second') AS first_value, 2 AS second_value FROM records ORDER BY name, id;";
  const argument = moveElement(source, cursor(source, "'second'", 1), -1, options);
  assert.equal(apply(source, argument), source.replace("'first,a', 'second'", "'second', 'first,a'"));
  const projection = moveElement(source, cursor(source, '2 AS second_value'), -1, options);
  assert.equal(apply(source, projection), source.replace("CONCAT('first,a', 'second') AS first_value, 2 AS second_value",
    "2 AS second_value, CONCAT('first,a', 'second') AS first_value"));
  const sort = moveElement(source, cursor(source, 'name, id'), 1, options);
  assert.equal(apply(source, sort), source.replace('name, id', 'id, name'));
  const comment = 'SELECT id, /* association is ambiguous */ label FROM records;';
  assert.equal(moveElement(comment, cursor(comment, 'label'), -1, options), undefined);
  const insert = 'INSERT INTO records (name, id) VALUES (\'A\', 1);';
  assert.equal(moveElement(insert, cursor(insert, 'name'), 1, options), undefined);
});

test('adjacent routine navigation skips executable calls and declaration-shaped text', () => {
  const source = [
    "SELECT 'CREATE PROCEDURE fake() SELECT 0';",
    'CREATE PROCEDURE first() SELECT 1;',
    'CALL first();',
    'CREATE FUNCTION second() RETURNS INT RETURN 2;'
  ].join('\n');
  const entries = sqlStructure(source, options);
  const first = source.indexOf('first()'), second = source.indexOf('second()');
  assert.equal(adjacentRoutine(entries, 0, 1).selection.start, first);
  assert.equal(adjacentRoutine(entries, first, 1).selection.start, second);
  assert.equal(adjacentRoutine(entries, second, -1).selection.start, first);
  assert.equal(adjacentRoutine(entries, second, 1), undefined);
  assert.equal(adjacentRoutine(entries, first, -1), undefined);
});
