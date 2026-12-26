'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { completeStatement, moveStatement, moveElement } = require('../src/db/sql-shortcut-edit');
const { layout } = require('../src/db/sql-layout');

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

const laidOut = given => (text, from, to) => layout(text, { dialect: 'mysql', options: { KEYWORD_CASE: 2 }, from, to, ...given }).edits;

test('SQL completion closes CREATE TABLE and lays out only the active statement with the document line endings', () => {
  const table = 'create table audit_example(id INT, label VARCHAR(40)';
  const selected = { anchor: table.length, active: table.length };
  const plan = completeStatement(table, selected, { ...options, layout: laidOut() });
  assert.equal(apply(table, plan), 'CREATE TABLE audit_example\n(\n    id    INT,\n    label VARCHAR(40)\n);\n');
  const source = 'SELECT     1;\r\nselect  id from audit_example';
  const active = { anchor: source.length, active: source.length };
  const formatted = completeStatement(source, active, { ...options, layout: laidOut() });
  const result = apply(source, formatted);
  assert.equal(result, 'SELECT     1;\r\nSELECT id\r\nFROM audit_example;\r\n');
  assert.equal(formatted.active, result.length);
  // In a routine the statement has the indent of its block, and a layout that fails leaves the completion alone.
  const routine = 'DELIMITER $$\nCREATE PROCEDURE p()\nBEGIN\n    IF 1 THEN\n        select  id from audit_example where ABS(id\n    END IF;\nEND$$\nDELIMITER ;', inside = cursor(routine, 'ABS(id', 6);
  assert.equal(apply(routine, completeStatement(routine, inside, { ...options, layout: laidOut() })), routine.replace('select  id from audit_example where ABS(id', 'SELECT id FROM audit_example WHERE ABS(id);\n        '));
  assert.equal(apply(source, completeStatement(source, active, { ...options, layout: () => { throw Error('no layout'); } })), source + ';\r\n');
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

test('SQL routine movement swaps complete sibling statements and carries their line comments and selection', () => {
  const script = [
    'DELIMITER $$', 'CREATE PROCEDURE orders() BEGIN', '  DECLARE ready INT DEFAULT 1;', '  IF ready = 1 THEN',
    "    SELECT 'first;value'; -- first comment", '    SELECT 2 AS next_value; # second comment',
    '  ELSE', '    SELECT 3 AS offered;', '  END IF;', '  SELECT 4;', 'END$$', 'DELIMITER ;', 'SELECT 5;'
  ].join('\r\n');
  const first = "    SELECT 'first;value'; -- first comment";
  const second = '    SELECT 2 AS next_value; # second comment';
  const selected = script.indexOf('next_value');
  const moved = moveStatement(script, { anchor: selected + 10, active: selected }, -1, options);
  const result = apply(script, moved);
  assert.equal(result, script.replace(first + '\r\n' + second, second + '\r\n' + first));
  assert.equal(result.slice(moved.active, moved.anchor), 'next_value');
  assert.equal(apply(result, moveStatement(result, moved, 1, options)), script);
  assert.equal(moveStatement(script, cursor(script, 'next_value'), 1, options), undefined);
  assert.equal(moveStatement(script, cursor(script, 'offered'), -1, options), undefined);
  assert.equal(moveStatement(script, cursor(script, 'ready ='), -1, options), undefined);
  const compound = moveStatement(script, cursor(script, 'ready ='), 1, options);
  assert.match(apply(script, compound), /DECLARE ready INT DEFAULT 1;\r\n  SELECT 4;\r\n  IF ready = 1 THEN/);
});

test('SQL routine movement supports distinct CASE/repeat bodies and preserves ambiguous detached comments', () => {
  const raw = ['CREATE PROCEDURE p() BEGIN', '  CASE 1', '  WHEN 1 THEN', '    SELECT 1;', '    SELECT 2;',
    '  WHEN 2 THEN', '    SELECT 3;', '  END CASE;', '  REPEAT', '    SELECT 4;', '    SELECT 5;',
    '  UNTIL 1 END REPEAT;', 'END;'].join('\n');
  assert.match(apply(raw, moveStatement(raw, cursor(raw, 'SELECT 2'), -1, options)), /SELECT 2;\n    SELECT 1;/);
  assert.match(apply(raw, moveStatement(raw, cursor(raw, 'SELECT 4'), 1, options)), /SELECT 5;\n    SELECT 4;/);
  assert.equal(moveStatement(raw, cursor(raw, 'SELECT 3'), -1, options), undefined);
  const detached = raw.replace('    SELECT 2;', '    /* detached */\n    SELECT 2;');
  assert.equal(moveStatement(detached, cursor(detached, 'SELECT 2'), -1, options), undefined);
  const unsafe = 'CREATE PROCEDURE p() BEGIN SELECT 1; SELECT 2; -- next line\nEND;';
  assert.equal(moveStatement(unsafe, cursor(unsafe, 'SELECT 2'), -1, options), undefined);
  const missing = 'CREATE PROCEDURE p() BEGIN SELECT 1; SELECT 2 +; END;';
  assert.equal(moveStatement(missing, cursor(missing, 'SELECT 2'), -1, options), undefined);
  assert.equal(completeStatement(missing, cursor(missing, 'SELECT 2'), options), undefined);
});

test('SQL routine completion repairs a missing inner terminator and parenthesis before a custom client delimiter', () => {
  const script = ['DELIMITER $$', 'CREATE PROCEDURE p()', 'BEGIN', '  SELECT ABS(17 -- keep inline note',
    'END$$', 'DELIMITER ;', 'SELECT 19;'].join('\r\n');
  const plan = completeStatement(script, cursor(script, '17', 2), options);
  const result = apply(script, plan);
  assert.equal(result, script.replace('ABS(17 -- keep inline note\r\n', 'ABS(17); -- keep inline note\r\n  \r\n'));
  assert.equal(plan.active, result.indexOf('  \r\nEND$$') + 2);
  assert.equal(plan.anchor, plan.active);
  const partial = script.replace('ABS(17 --', 'ABS(17; --');
  assert.equal(apply(partial, completeStatement(partial, cursor(partial, '17', 2), options)), result);
  const missingOperand = script.replace('ABS(17 --', 'ABS(17 + --');
  assert.equal(completeStatement(missingOperand, cursor(missingOperand, '+', 1), options), undefined);
});

test('SQL routine completion moves to the next sibling without touching other branches or quoted text', () => {
  const script = ['DELIMITER $$', 'CREATE PROCEDURE p() BEGIN', "  SELECT 'same line'; SELECT 6;",
    'END$$', 'DELIMITER ;'].join('\n');
  const plan = completeStatement(script, cursor(script, 'same line', 2), options);
  const result = apply(script, plan);
  assert.equal(result, script.replace("'same line'; SELECT", "'same line';\n  SELECT"));
  assert.equal(plan.active, result.indexOf('SELECT 6'));
  const ordinary = "SELECT 'quoted';\nSELECT 2;";
  assert.equal(completeStatement(ordinary, cursor(ordinary, 'quoted', 2), options).active, ordinary.indexOf('SELECT 2'));
});

test('SQL completion respects the active client delimiter for a standalone query and a closed routine', () => {
  const ordinary = 'DELIMITER //\nSELECT ABS(17';
  const query = completeStatement(ordinary, cursor(ordinary, '17', 2), options);
  assert.equal(apply(ordinary, query), ordinary + ')//\n');
  const closed = 'DELIMITER $$\nCREATE PROCEDURE p() BEGIN\n  SELECT 17;\nEND\nDELIMITER ;\nSELECT 2;';
  const program = completeStatement(closed, cursor(closed, 'END', 2), options);
  assert.equal(apply(closed, program), closed.replace('END\n', () => 'END$$\n'));
  assert.equal(apply(closed, program).slice(program.active, program.active + 9), 'SELECT 2;');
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
});

test('moves INSERT and REPLACE columns with every matching tuple and preserves the original caret target', () => {
  const source = "INSERT INTO records (name, id) VALUES ('A', 1), (CONCAT('B', ','), 2);";
  const forward = moveElement(source, cursor(source, 'name', 2), 1, options);
  const changed = "INSERT INTO records (id, name) VALUES (1, 'A'), (2, CONCAT('B', ','));";
  assert.equal(apply(source, forward), changed);
  assert.equal(forward.active, changed.indexOf('name') + 2);
  const reverse = moveElement(changed, cursor(changed, "CONCAT('B', ',')", 4), -1, options);
  assert.equal(apply(changed, reverse), source);
  assert.equal(reverse.active, source.indexOf("CONCAT('B', ',')") + 4);
  const replace = source.replace('INSERT', 'REPLACE');
  assert.equal(apply(replace, moveElement(replace, cursor(replace, 'name'), 1, options)), changed.replace('INSERT', 'REPLACE'));
  for (const unsafe of [
    "INSERT INTO records (name, id) VALUES ('A', 1), ('B');",
    "INSERT INTO records (name, id) VALUES ('A', /* related */ 1), ('B', 2);",
    "INSERT INTO records (name, id) VALUES (?, 1);"
  ]) assert.equal(moveElement(unsafe, cursor(unsafe, 'name'), 1, options), undefined);
});

test('moves explicit INSERT and REPLACE destination columns with each SELECT projection across CTEs and UNION arms', () => {
  const prefix = 'INSERT INTO app.records (name, id)\r\n' +
    'WITH input_rows AS (SELECT raw_name, raw_id FROM originals)\r\n';
  const query = "SELECT CONCAT(a.raw_name, '!') AS changed_name, a.raw_id AS changed_id FROM input_rows a\r\n" +
    "UNION ALL SELECT NULL AS missing_name, b.raw_id + 5 FROM input_rows b\r\nORDER BY changed_id;";
  const source = prefix + query;
  const changed = prefix.replace('(name, id)', '(id, name)') + query
    .replace("CONCAT(a.raw_name, '!') AS changed_name, a.raw_id AS changed_id",
      "a.raw_id AS changed_id, CONCAT(a.raw_name, '!') AS changed_name")
    .replace('NULL AS missing_name, b.raw_id + 5', 'b.raw_id + 5, NULL AS missing_name');
  const forward = moveElement(source, cursor(source, 'name, id', 2), 1, options);
  assert.equal(apply(source, forward), changed);
  assert.equal(forward.active, changed.indexOf('name)') + 2);
  const back = moveElement(changed, cursor(changed, 'missing_name', 4), -1, options);
  assert.equal(apply(changed, back), source);
  assert.equal(back.active, source.indexOf('missing_name') + 4);
  const replace = 'REPLACE INTO records (name, id) SELECT label, id FROM source;';
  assert.equal(apply(replace, moveElement(replace, cursor(replace, 'name'), 1, options)),
    'REPLACE INTO records (id, name) SELECT id, label FROM source;');

  for (const unsupported of [
    'SELECT *, id FROM source',
    'SELECT s.*, id FROM source s',
    'SELECT label, id FROM source ORDER BY 1',
    'SELECT col, COUNT(*) FROM source GROUP BY (1)',
    'SELECT label, id FROM source UNION SELECT label FROM other',
    'SELECT label, id FROM source UNION (SELECT label, id FROM other)',
    'SELECT label, /* keep with ID */ id FROM source',
    'SELECT label, id FROM source UNION SELECT label, ? FROM other'
  ]) {
    const statement = 'INSERT INTO records (name, id) ' + unsupported + ';';
    assert.equal(moveElement(statement, cursor(statement, 'name'), 1, options), undefined, statement);
  }
  const duplicate = 'INSERT INTO records (name, NAME) SELECT label, id FROM source;';
  assert.equal(moveElement(duplicate, cursor(duplicate, 'name'), 1, options), undefined);
});

test('moves VALUES ROW pairs and preserves positional-independent duplicate-update or RETURNING tails', () => {
  const row = "INSERT INTO records (name, id) VALUES ROW('A', 1), ROW('B', 2) ON DUPLICATE KEY UPDATE id = VALUES(id);";
  assert.equal(apply(row, moveElement(row, cursor(row, 'name'), 1, options)),
    "INSERT INTO records (id, name) VALUES ROW(1, 'A'), ROW(2, 'B') ON DUPLICATE KEY UPDATE id = VALUES(id);");
  assert.equal(moveElement(row, cursor(row, 'name'), 1, { ...options, dialect: 'mariadb' }), undefined);
  const insert = row.replaceAll('ROW(', '(');
  assert.equal(apply(insert, moveElement(insert, cursor(insert, 'name'), 1, options)),
    "INSERT INTO records (id, name) VALUES (1, 'A'), (2, 'B') ON DUPLICATE KEY UPDATE id = VALUES(id);");
  const returning = 'INSERT INTO records (name, id) SELECT source.label, source.id FROM source RETURNING id, name;';
  assert.equal(apply(returning, moveElement(returning, cursor(returning, 'name'), 1, { ...options, dialect: 'mariadb' })),
    'INSERT INTO records (id, name) SELECT source.id, source.label FROM source RETURNING id, name;');
  assert.equal(moveElement(insert, cursor(insert, 'UPDATE id'), 1, options), undefined);
});

test('moves adjacent UPDATE assignments and nested arguments without moving WHERE or ORDER BY', () => {
  const source = "UPDATE records SET name = CONCAT('A', 'B'), id = 2 WHERE old = 1 ORDER BY start_at, stop_at;";
  const updated = "UPDATE records SET id = 2, name = CONCAT('A', 'B') WHERE old = 1 ORDER BY start_at, stop_at;";
  assert.equal(apply(source, moveElement(source, cursor(source, 'name', 2), 1, options)), updated);
  assert.equal(apply(source, moveElement(source, cursor(source, "'B'", 1), -1, options)), source.replace("'A', 'B'", "'B', 'A'"));
  assert.equal(moveElement(source, cursor(source, 'old ='), -1, options), undefined);
});
