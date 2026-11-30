'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { completeStatement, moveStatement, moveElement } = require('../../src/db/sql-shortcut-edit');
const { splitFormatScript } = require('../../src/db/sql-format-script');

function apply(source, result) {
  assert.ok(result);
  return result.edits.reduceRight((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), source);
}

const configFile = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG;
async function openOwnedFixture(t) {
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  const folder = path.dirname(configFile);
  const owner = JSON.parse(fs.readFileSync(path.join(folder, 'owner.json'), 'utf8'));
  assert.equal(owner.id, path.basename(folder));
  assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(owner.kind));
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.database, 'rocketbrain_fixture');
  const connection = await require('mysql2/promise').createConnection(config);
  t.after(() => connection.end());
  const [[{ datadir, port, mode, version }]] = await connection.query('SELECT @@datadir AS datadir, @@port AS port, ' +
    '@@SESSION.sql_mode AS mode, VERSION() AS version');
  assert.equal(fs.realpathSync(datadir).toLowerCase(), fs.realpathSync(path.join(folder, 'data')).toLowerCase());
  assert.equal(Number(port), config.port);
  const options = { dialect: version.includes('MariaDB') ? 'mariadb' : 'mysql', sqlMode: String(mode).split(',').filter(Boolean) };
  return { connection, options, version };
}

test('live stored procedure accepts completed syntax and runs its moved statements in the new order', {
  skip: !configFile, timeout: 15000
}, async t => {
  const { connection, options, version } = await openOwnedFixture(t);
  const source = ['DELIMITER $$', 'CREATE PROCEDURE rb_statement_keys(IN ready INT)', 'BEGIN', '  IF ready = 1 THEN',
    '    SELECT 11 AS marker; -- first marker', '    SELECT 22 AS marker; # second marker',
    '  ELSE', '    SELECT 33 AS marker;', '  END IF;', '  SELECT ABS(17 -- last marker', 'END$$', 'DELIMITER ;'
  ].join('\n');
  const offset = source.indexOf('17') + 2;
  const completed = apply(source, completeStatement(source, { anchor: offset, active: offset }, options));
  const initial = completed.indexOf('22');
  const swap = moveStatement(completed, { anchor: initial, active: initial }, -1, options);
  const moved = apply(completed, swap);
  assert.match(moved, /SELECT 22 AS marker; # second marker\n\s*SELECT 11 AS marker; -- first marker/);
  const restored = apply(moved, moveStatement(moved, swap, 1, options));
  assert.equal(restored, completed);
  async function execute(script, expected) {
    const [span] = splitFormatScript(script, options).statements;
    assert.equal(span.delimiter, '$$');
    await connection.query(script.slice(span.start, span.end));
    try {
      const [then] = await connection.query('CALL rb_statement_keys(1)');
      assert.deepEqual(then.slice(0, -1).map(result => Number(Object.values(result[0])[0])), expected);
      const [otherwise] = await connection.query('CALL rb_statement_keys(0)');
      assert.deepEqual(otherwise.slice(0, -1).map(result => Number(Object.values(result[0])[0])), [33, 17]);
    } finally { await connection.query('DROP PROCEDURE rb_statement_keys'); }
  }
  await execute(moved, [22, 11, 17]);
  await execute(restored, [11, 22, 17]);
  t.diagnostic(version + ' compiled the repaired routine and returned both verified branch orders.');
});

test('live INSERT and REPLACE keep column bindings when SQL elements move in either direction', {
  skip: !configFile, timeout: 15000
}, async t => {
  const { connection, options, version } = await openOwnedFixture(t);
  await connection.query('CREATE TEMPORARY TABLE rb_move_keys (id INT PRIMARY KEY, label VARCHAR(30), mark INT)');

  function reorder(source, fragment, direction) {
    const at = source.indexOf(fragment);
    assert.notEqual(at, -1);
    return apply(source, moveElement(source, { anchor: at, active: at }, direction, options));
  }

  const insert = "INSERT IGNORE INTO rb_move_keys (label, id, mark) VALUES ('first', 1, 10), (CONCAT('second', '!'), 2, 20);";
  const replace = "REPLACE INTO rb_move_keys (id, label, mark) VALUES (2, 'replaced', 22), (3, 'third', 30);";
  const update = "UPDATE rb_move_keys SET label = CONCAT('updated', '!'), mark = 33 WHERE id = 3;";
  const changed = [reorder(insert, 'label', 1), reorder(replace, "'third'", -1), reorder(update, 'label', 1)];
  assert.match(changed[0], /\(id, label, mark\) VALUES \(1, 'first', 10\), \(2, CONCAT\('second', '!'\), 20\)/);
  assert.match(changed[1], /\(label, id, mark\) VALUES \('replaced', 2, 22\), \('third', 3, 30\)/);
  assert.match(changed[2], /SET mark = 33, label = CONCAT\('updated', '!'\) WHERE id = 3/);

  async function snapshot(queries) {
    for (const query of queries) await connection.query(query);
    const [rows] = await connection.query('SELECT id, label, mark FROM rb_move_keys ORDER BY id');
    return rows.map(row => [row.id, row.label, row.mark]);
  }

  const baseline = await snapshot([insert, replace, update]);
  await connection.query('DELETE FROM rb_move_keys');
  assert.deepEqual(await snapshot(changed), baseline);
  assert.deepEqual(baseline, [[1, 'first', 10], [2, 'replaced', 22], [3, 'updated!', 33]]);
  t.diagnostic(version + ' returned identical values after the multi-row column swaps and independent UPDATE reordering.');
});
