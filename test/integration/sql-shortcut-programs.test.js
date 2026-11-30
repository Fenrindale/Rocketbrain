'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { completeStatement, moveStatement, moveElement } = require('../../src/db/sql-shortcut-edit');
const { sourceLayout } = require('../../src/db/sql-analysis');
const { splitFormatScript } = require('../../src/db/sql-format-script');
const { queryRangeAtCaret, sqlChoices } = require('../../src/db/sql-surround-selection');
const { renderSurroundChoice } = require('../../src/desktop-surround-selection');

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

test('live paired INSERT SELECT projections keep typed rows through CTEs, UNION arms and write tails', {
  skip: !configFile, timeout: 15000
}, async t => {
  const { connection, options, version } = await openOwnedFixture(t);
  await connection.query('CREATE TABLE rb_projection_origin (id INT PRIMARY KEY, label VARCHAR(30), amount DECIMAL(8,2), scheduled DATE)');
  await connection.query('CREATE TABLE rb_projection_target LIKE rb_projection_origin');
  await connection.query("INSERT INTO rb_projection_origin VALUES (1,'alpha',5.25,'2026-01-02'),(2,'beta',6.75,'2026-06-07')");
  const insert = [
    'INSERT INTO rb_projection_target (label, id, amount, scheduled)',
    'WITH incoming AS (SELECT id,label,amount,scheduled FROM rb_projection_origin)',
    "SELECT CONCAT(a.label, '!') AS chosen_label, a.id AS chosen_id, a.amount, a.scheduled FROM incoming a WHERE a.id = 1",
    "UNION ALL SELECT CONCAT('second,', b.label), b.id, b.amount, b.scheduled FROM incoming b WHERE b.id = 2",
    'ORDER BY chosen_id;'
  ].join('\r\n');
  const replace = "REPLACE INTO rb_projection_target (label, id, amount, scheduled) " +
    "SELECT CONCAT('replacement,', s.label), s.id, s.amount + 2.00, s.scheduled FROM rb_projection_origin s WHERE s.id = 2" +
    (options.dialect === 'mariadb' ? ' RETURNING id, label;' : ';');
  const row = options.dialect === 'mysql' ? 'ROW' : '';
  const upsert = "INSERT INTO rb_projection_target (label, id, amount, scheduled) VALUES " +
    row + "('upsert', 1, 9.50, '2026-07-01') ON DUPLICATE KEY UPDATE label = VALUES(label), amount = VALUES(amount);";
  const move = (source, fragment, direction) => {
    const at = source.indexOf(fragment);
    assert.ok(at >= 0);
    return moveElement(source, { anchor: at, active: at }, direction, options);
  };

  const moved = apply(insert, move(insert, 'label, id', 1));
  assert.match(moved, /\(id, label, amount, scheduled\)/u);
  assert.match(moved, /SELECT a\.id AS chosen_id, CONCAT\(a\.label, '!'\) AS chosen_label/u);
  assert.match(moved, /UNION ALL SELECT b\.id, CONCAT\('second,', b\.label\)/u);
  assert.equal(apply(moved, move(moved, "CONCAT('second,'", -1)), insert);
  const movedReplace = apply(replace, move(replace, 's.id', -1));
  const movedUpsert = apply(upsert, move(upsert, "'upsert'", 1));
  assert.match(movedReplace, /SELECT s\.id, CONCAT\('replacement,', s\.label\)/u);
  assert.equal(movedUpsert.split('ON DUPLICATE')[1], upsert.split('ON DUPLICATE')[1]);

  async function snapshot(commands) {
    for (const command of commands) {
      const [result] = await connection.query(command);
      if (command.includes('RETURNING')) assert.deepEqual(result, [{ id: 2, label: 'replacement,beta' }]);
    }
    const [rows] = await connection.query('SELECT id,label,CAST(amount AS CHAR) AS amount,' +
      "DATE_FORMAT(scheduled,'%Y-%m-%d') AS scheduled FROM rb_projection_target ORDER BY id");
    return rows;
  }
  const baseline = await snapshot([insert, replace, upsert]);
  await connection.query('DELETE FROM rb_projection_target');
  assert.deepEqual(await snapshot([moved, movedReplace, movedUpsert]), baseline);
  assert.deepEqual(baseline, [
    { id: 1, label: 'upsert', amount: '9.50', scheduled: '2026-01-02' },
    { id: 2, label: 'replacement,beta', amount: '8.75', scheduled: '2026-06-07' }
  ]);
  t.diagnostic(version + ' preserved VARCHAR, DECIMAL and DATE values through reordered projections and native write tails.');
});

test('live SQL surrounds keep derived results and execute the selected scalar function and compound blocks', {
  skip: !configFile, timeout: 15000
}, async t => {
  const { connection, options, version } = await openOwnedFixture(t);
  await connection.query('CREATE TEMPORARY TABLE cte (amount INT NOT NULL)');
  await connection.query('INSERT INTO cte VALUES (-17)');
  const [scalar] = await connection.query('SELECT -17 AS amount');
  function surround(source, from, to, id, updateParts = parts => parts) {
    const text = source.slice(from, to);
    const choice = sqlChoices(text, '', '  ', source, from, options, sourceLayout(source, options).tokens)
      .find(choice => choice.id === id);
    assert.ok(choice, id);
    return source.slice(0, from) + renderSurroundChoice(updateParts(choice.parts)) + source.slice(to);
  }

  const before = 'SELECT 9 AS earlier; -- outside the query\r\n';
  const query = 'WITH seed AS (SELECT amount FROM cte)\r\nSELECT amount FROM seed; -- stays outside';
  const script = before + query;
  const range = queryRangeAtCaret(script, script.lastIndexOf('amount'), options);
  assert.deepEqual(range, { from: before.length, to: script.lastIndexOf(';') + 1 });
  for (const id of ['subquery', 'cte']) {
    const edited = surround(script, range.from, range.to, id);
    assert.ok(edited.startsWith(before));
    assert.ok(edited.endsWith('; -- stays outside'));
    if (id === 'cte') assert.match(edited, /WITH cte_2 AS \([\s\S]*SELECT \* FROM cte_2;/u);
    const [actual] = await connection.query(edited.slice(before.length));
    assert.deepEqual(actual, scalar);
  }

  const expression = 'COALESCE(amount, -31) # keep this comment';
  const original = 'SELECT ' + expression + '\n AS amount FROM cte;';
  const start = original.indexOf(expression);
  const [grouped] = await connection.query(surround(original, start, start + expression.length, 'parentheses'));
  assert.deepEqual(grouped, scalar);
  const [functionRows] = await connection.query(surround(original, start, start + expression.length, 'function', parts => {
    assert.deepEqual(parts[0], { index: 1 });
    return [{ index: 1, text: 'ABS' }, ...parts.slice(1)];
  }));
  assert.deepEqual(functionRows, [{ amount: 17 }]);

  const body = 'SET @rb_surround_result = 17;';
  const definition = 'CREATE PROCEDURE rb_surrounded_probe() BEGIN\n  ' + body + '\nEND';
  const offset = definition.indexOf(body);
  await connection.query(surround(definition, offset, offset + body.length, 'begin'));
  try {
    await connection.query('CALL rb_surrounded_probe()');
    assert.deepEqual((await connection.query('SELECT @rb_surround_result AS amount'))[0], [{ amount: 17 }]);
  } finally { await connection.query('DROP PROCEDURE rb_surrounded_probe'); }
  if (options.dialect === 'mariadb') {
    const statements = 'SET @rb_surround_result = 20;\nSET @rb_surround_result = @rb_surround_result + 3;';
    const block = surround(statements, 0, statements.length, 'begin');
    assert.match(block, /^BEGIN NOT ATOMIC\b/u);
    await connection.query(block);
    assert.deepEqual((await connection.query('SELECT @rb_surround_result AS amount'))[0], [{ amount: 23 }]);
  }
  t.diagnostic(version + ' executed both query surrounds, scalar surrounds and the scoped compound wrapper.');
});
