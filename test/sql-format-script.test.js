'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { isProgram, splitFormatScript } = require('../src/db/sql-format-script');
const { layout } = require('../src/db/sql-layout');

const laid = (text, dialect = 'mysql', given = {}) => { const { text: out, skipped } = layout(text, { dialect, ...given }); assert.deepEqual(skipped, []); return out; };

test('scripts with DELIMITER lines keep them, their line ends and what stands in quotes', () => {
  const source = ['DELIMITER $$', "CREATE PROCEDURE f() lab:BEGIN DECLARE n INT DEFAULT 0; IF n < 1 THEN SELECT CASE n WHEN 0 THEN 'a;$$' ELSE 'b' END; END IF; END lab$$",
    'DELIMITER ~rb~', 'CREATE TRIGGER t BEFORE INSERT ON journal FOR EACH ROW BEGIN SET NEW.value = `NEW`.`value`; END~rb~', 'DELIMITER ;', "SELECT 'single; quoted' FROM dual;"].join('\r\n');
  const output = laid(source), rows = output.split('\r\n');
  assert.doesNotMatch(output, /(?<!\r)\n/u);
  assert.deepEqual(rows.filter(row => row.startsWith('DELIMITER')), ['DELIMITER $$', 'DELIMITER ~rb~', 'DELIMITER ;']);
  assert.ok(output.includes("WHEN 0 THEN 'a;$$'") && output.includes('END lab$$\r\n') && output.includes('`NEW`.`value`;\r\nEND~rb~\r\n') && output.endsWith("SELECT 'single; quoted'\r\nFROM dual;"));
  assert.equal(laid(output), output);
});

test('comments that look like directives are none, and the modes of the server say what a quote is', () => {
  const source = '/* First comment\nDELIMITER nope\n*/\nDELIMITER //\nCREATE PROCEDURE f() BEGIN SELECT "quoted\nDELIMITER nope\n//" FROM `t//`; # //\n END//\nDELIMITER ;\n';
  const output = laid(source, 'mysql', { modes: { ansiQuotes: true, plainBackslash: true } });
  assert.ok(output.startsWith('/* First comment\nDELIMITER nope\n*/\nDELIMITER //\n') && output.includes('"quoted\nDELIMITER nope\n//"\n') && output.endsWith('FROM `t//`; # //\nEND//\nDELIMITER ;\n'), output);
  assert.equal(laid(output, 'mysql', { modes: { ansiQuotes: true, plainBackslash: true } }), output);
  assert.equal(laid(String.raw`SELECT  'C:\'  FROM dual;`, 'mysql', { modes: { plainBackslash: true } }), String.raw`SELECT 'C:\'` + '\nFROM dual;');
});

test('a block of MariaDB outside of a routine is laid out as the original does it, which does not know NOT ATOMIC', () => {
  assert.equal(laid('DELIMITER //\nBEGIN NOT ATOMIC IF 1 THEN SELECT 1; END IF; END//\nDELIMITER ;', 'mariadb'), 'DELIMITER //\nBEGIN\n    NOT ATOMIC IF 1 THEN SELECT 1; END IF;\nEND//\nDELIMITER ;');
});

test('the split of a script refuses unclear directives, executable comments and blocks that do not end', () => {
  for (const source of ['DELIMITER qq\nSELECT 1 qq', 'DELIMITER /*\nSELECT 1;', 'SELECT 1\nDELIMITER $$\nSELECT 2$$', 'DELIMITER $$\nSELECT 1', 'SELECT 1 /*!80100 + 2 */;']) assert.throws(() => splitFormatScript(source, { dialect: 'mysql' }), source);
  const options = { dialect: 'mysql' };
  assert.equal(isProgram('CREATE PROCEDURE f() BEGIN IF 1 THEN SELECT 1; END IF; END', options), true); assert.equal(isProgram('SELECT 1', options), false); assert.equal(isProgram('CREATE VIEW v AS SELECT 1', options), false);
  assert.equal(isProgram('CREATE PROCEDURE f() SELECT 1', options), true); assert.equal(isProgram('BEGIN NOT ATOMIC SELECT 1; END', { dialect: 'mariadb' }), true);
  for (const source of ['CREATE PROCEDURE f() BEGIN IF 1 THEN SELECT 1; END LOOP; END', 'CREATE PROCEDURE f() BEGIN SELECT 1;', 'CREATE PACKAGE f AS BEGIN x; END', 'BEGIN NOT ATOMIC SELECT 1; END', 'CREATE PROCEDURE f() SELECT 1; SELECT 2']) assert.throws(() => isProgram(source, options), source);
});
