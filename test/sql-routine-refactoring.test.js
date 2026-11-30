'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { prepareRoutineRefactor, prepareRoutineSignature } = require('../src/db/sql-routine-refactoring');
const { splitFormatScript } = require('../src/db/sql-format-script');
const { registerSqlRefactorings } = require('../src/db/sql-refactoring-vscode');

const options = { dialect: 'mysql', database: 'rocketbrain_fixture', sqlMode: [] };
const constant = '-(4 + 6) * 2';
const expression = 'local_value + (4 + 6)';
const selection = (source, selected) => ({ start: source.indexOf(selected), end: source.indexOf(selected) + selected.length });
const edits = (source, changes) => [...changes].sort((left, right) => right.start - left.start).reduce((result, edit) =>
  result.slice(0, edit.start) + edit.text + result.slice(edit.end), source);
const procedureSource = (name, selected, calls = []) => [
  'DELIMITER //', `CREATE PROCEDURE ${name}(IN factor BIGINT, OUT answer BIGINT)`, 'BEGIN',
  '  DECLARE local_value BIGINT DEFAULT 5;', '  SET local_value = factor * 2;', `  SET answer = ${selected};`, 'END//',
  'DELIMITER ;', ...calls, ''
].join('\n');
const functionSource = (name, selected) => [
  'DELIMITER //', `CREATE FUNCTION ${name}(factor BIGINT) RETURNS BIGINT DETERMINISTIC NO SQL`, 'BEGIN',
  `  RETURN ${selected};`, 'END//', 'DELIMITER ;', ''
].join('\n');
const signatureSource = (name, call = `CALL ${name}(8, @reordered, 15);`) => [
  'DELIMITER //', `CREATE PROCEDURE ${name}(IN units INT, OUT answer BIGINT, IN price BIGINT)`, 'BEGIN',
  '  SET answer = units * 100 + price;', 'END//', 'DELIMITER ;', call, ''
].join('\n');

test('Introduce Variable keeps the initializer at its original evaluation point and preserves existing declarations', () => {
  const source = procedureSource('calculate', expression).replaceAll('\n', '\r\n');
  const plan = prepareRoutineRefactor(source, selection(source, expression), options, 'variable');
  const after = edits(source, plan.plan('calculated'));
  assert.match(after, /BEGIN\r\n  DECLARE `calculated` BIGINT;\r\n  DECLARE local_value BIGINT DEFAULT 5;/);
  assert.match(after, /SET local_value = factor \* 2;\r\n  SET `calculated` = local_value \+ \(4 \+ 6\);\r\n  SET answer = `calculated`;/);
  assert.throws(() => plan.plan('LOCAL_VALUE'), /unused routine identifier/);
  const fn = functionSource('f_scope', '(factor + 2) * 3');
  const changed = edits(fn, prepareRoutineRefactor(fn, selection(fn, '(factor + 2) * 3'), options, 'variable').plan('value1'));
  assert.match(changed, /DECLARE `value1` BIGINT;\n  SET `value1` = \(factor \+ 2\) \* 3;\n  RETURN `value1`;/);
});

test('Introduce Parameter updates the exact procedure declaration and all proven same-file CALLs', () => {
  const source = procedureSource('calculate', constant, ['CALL calculate(2, @first);', 'CALL rocketbrain_fixture.calculate(3, @second);']);
  const plan = prepareRoutineRefactor(source, selection(source, constant), options, 'parameter');
  assert.equal(plan.callCount, 2);
  const after = edits(source, plan.plan('new_input'));
  assert.match(after, /\(IN factor BIGINT, OUT answer BIGINT, IN `new_input` BIGINT\)/);
  assert.match(after, /  SET answer = `new_input`;/);
  assert.match(after, /CALL calculate\(2, @first, -20\);\nCALL rocketbrain_fixture.calculate\(3, @second, -20\);/);
});

test('SQL routine extraction rejects invalid selections, side effects, unresolved callers and unsupported compound scopes', () => {
  for (const selected of ['RAND()', 'external_value + 2', '32 / 2', '9223372036854775807 + 1', '4 /* keep */ + 6']) {
    const source = procedureSource('calculate', selected);
    assert.throws(() => prepareRoutineRefactor(source, selection(source, selected), options, 'variable'));
  }
  const source = procedureSource('calculate', expression);
  assert.throws(() => prepareRoutineRefactor(source, selection(source, '(4 + 6)'), options, 'variable'), /entire right-hand expression/);
  const nested = source.replace('  SET answer', '  IF factor > 0 THEN\n    SET answer').replace('END//', '  END IF;\nEND//');
  assert.throws(() => prepareRoutineRefactor(nested, selection(nested, expression), options, 'variable'), /straight-line/);
  for (const calls of [[], ['CALL other(2, @first);'], ['CALL alternate.calculate(2, @first);'], ['CALL calculate(2);'],
    ['CALL calculate(2, @first);', "EXECUTE IMMEDIATE 'CALL calculate(3, @other)';"]]) {
    const input = procedureSource('calculate', constant, calls);
    assert.throws(() => prepareRoutineRefactor(input, selection(input, constant), options, 'parameter'), /direct CALL|argument count/);
  }
  const dependencies = procedureSource('calculate', expression, ['CALL calculate(2, @first);']);
  assert.throws(() => prepareRoutineRefactor(dependencies, selection(dependencies, expression), options, 'parameter'), /integer literals/);
});

test('Change Signature permutes signed IN declarations and caller inputs while leaving OUT positions fixed', () => {
  const source = signatureSource('reorder_proc');
  const prepared = prepareRoutineSignature(source, source.indexOf('reorder_proc'), options);
  assert.deepEqual(prepared.inputs, ['units', 'price']);
  assert.deepEqual(prepared.plan(1, 1), []);
  const result = edits(source, prepared.plan(0, 1));
  assert.match(result, /reorder_proc\(IN price BIGINT, OUT answer BIGINT, IN units INT\)/);
  assert.match(result, /CALL reorder_proc\(15, @reordered, 8\);/);
  assert.match(result, /SET answer = units \* 100 \+ price;/);
  const dependent = signatureSource('reorder_proc', 'CALL reorder_proc(@other, @reordered, 15);');
  assert.throws(() => prepareRoutineSignature(dependent, dependent.indexOf('reorder_proc'), options), /integer literals/);
  const comment = signatureSource('reorder_proc', 'CALL reorder_proc(8, @reordered, /* annotation */ 15);');
  assert.throws(() => prepareRoutineSignature(comment, comment.indexOf('reorder_proc'), options), /comments/);
});

function editorHarness(text, selected) {
  const commands = new Map(), notes = [], forwarded = [], document = {
    languageId: 'sql', isClosed: false, uri: { scheme: 'file' }, version: 1,
    getText: () => text, offsetAt: point => point, positionAt: offset => offset
  };
  const range = selection(text, selected);
  const select = { ...range, active: range.end, isEqual: other => other === select };
  const editor = { document, selection: select, selections: [select], async edit(build) {
    const changes = [];
    build({ replace(area, replacement) { changes.push({ ...area, text: replacement }); } });
    text = edits(text, changes);
    document.version++;
    return true;
  } };
  const app = { document, notes, forwarded, choose: list => list[0], input: () => 'checked' };
  const vscode = {
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, workspace: { isTrusted: true },
    window: { activeTextEditor: editor, showInputBox: options => app.input(options), showQuickPick: (list, options) => app.choose(list, options),
      showInformationMessage: message => notes.push(message), showErrorMessage: message => notes.push(message) },
    commands: {
      registerCommand(command, fn) { commands.set(command, fn); return { dispose() { commands.delete(command); } }; },
      executeCommand: (...args) => forwarded.push(args)
    }
  };
  const database = { liveCatalogIdentity: () => ({ connection: 'test', epoch: 1 }) };
  const sqlAnalysis = { virtualActive: () => false, snapshot: () => options,
    prepareRename: () => undefined, catalogTargetAt: () => undefined };
  const registered = registerSqlRefactorings(vscode, { database, sqlAnalysis });
  return { ...app, app, sqlAnalysis, run: command => commands.get(command)(), close: () => registered.dispose() };
}

test('Refactor This offers only current contextual edits and sends exact existing catalog rename targets to review', async () => {
  const draft = procedureSource('calculate', constant, ['CALL calculate(2, @answer);']);
  const host = editorHarness(draft, constant);
  try {
    host.app.choose = (items, options) => {
      assert.equal(options.title, 'Refactor This');
      assert.deepEqual(items.map(item => item.label), ['Introduce Variable…', 'Introduce Parameter…']);
      return items[1];
    };
    assert.equal(await host.run('rocketbrain.sql.refactorThis'), true);
    assert.match(host.document.getText(), /CALL calculate\(2, @answer, -20\)/);
    assert.deepEqual(host.forwarded, []);
  } finally { host.close(); }
  const query = editorHarness('SELECT value_text FROM transaction_probe;', 'value_text');
  try {
    query.sqlAnalysis.catalogTargetAt = () => ({ kind: 'column', database: 'rocketbrain_fixture', table: 'transaction_probe', column: 'value_text' });
    await query.run('rocketbrain.sql.refactorThis');
    const [[command, target]] = query.forwarded;
    assert.equal(command, 'rocketbrain.schema.renameColumn');
    assert.deepEqual(target.table, { name: 'transaction_probe' });
    assert.equal(target.column, 'value_text');
    assert.equal(target.database, 'rocketbrain_fixture');
    target.assertSource();
  } finally { query.close(); }
});

test('local rename route and pending source edits are rechecked before any change', async () => {
  const query = editorHarness('SELECT 1 AS observed;', 'observed');
  try {
    query.sqlAnalysis.prepareRename = () => ({ placeholder: 'observed' });
    await query.run('rocketbrain.sql.refactorThis');
    assert.deepEqual(query.forwarded, [['editor.action.rename']]);
    query.app.choose = items => { query.document.version++; return items[0]; };
    await query.run('rocketbrain.sql.refactorThis');
    assert.match(query.notes[0], /source or database connection changed/);
    assert.equal(query.forwarded.length, 1);
  } finally { query.close(); }
});

test('Change Signature command picks a named input and a new position before applying', async () => {
  const source = signatureSource('reorder_proc');
  const host = editorHarness(source, 'reorder_proc');
  try {
    host.app.choose = (items, options) => {
      if (options.title === 'Change Signature · reorder_proc') return items.find(item => item.label === 'price');
      assert.equal(options.title, 'Move price');
      return items.find(item => item.label === 'Input position 1');
    };
    assert.equal(await host.run('rocketbrain.sql.changeRoutineSignature'), true);
    assert.match(host.document.getText(), /CALL reorder_proc\(15, @reordered, 8\);/);
  } finally { host.close(); }
});

const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG;
test('owned engine runs the original and rewritten procedure/function drafts with equivalent results', { skip: !configPath, timeout: 30000 }, async () => {
  const owner = JSON.parse(fs.readFileSync(path.join(path.dirname(configPath), 'owner.json'), 'utf8'));
  assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(owner.kind));
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.database, 'rocketbrain_fixture');
  const mysql = require('mysql2/promise');
  const db = await mysql.createConnection({ ...config, supportBigNumbers: true, bigNumberStrings: true });
  const id = randomBytes(5).toString('hex');
  const observedOptions = { ...options, dialect: owner.kind.includes('MariaDb') ? 'mariadb' : 'mysql' };
  const runScript = async source => {
    for (const part of splitFormatScript(source, observedOptions).statements) await db.query(source.slice(part.start, part.end));
  };
  const evaluate = async expression => {
    const [[row]] = await db.query('SELECT ' + expression + ' AS answer');
    return row.answer === null ? null : String(row.answer);
  };
  try {
    const procedure = 'rb_ref_proc_' + id;
    const source = procedureSource(procedure, expression, [`CALL ${procedure}(6, @baseline);`]);
    await runScript(source);
    const local = edits(source, prepareRoutineRefactor(source, selection(source, expression), observedOptions, 'variable').plan('calculated'))
      .replaceAll(procedure, procedure + '_local').replace('@baseline', '@rewritten');
    await runScript(local);
    assert.equal(await evaluate('@baseline'), '22');
    assert.equal(await evaluate('@rewritten'), '22');

    const fn = 'rb_ref_fn_' + id;
    const selected = '(factor + 2) * 3';
    const stored = functionSource(fn, selected);
    await runScript(stored);
    const changed = edits(stored, prepareRoutineRefactor(stored, selection(stored, selected), observedOptions, 'variable').plan('calculated'))
      .replaceAll(fn, fn + '_local');
    await runScript(changed);
    for (const [input, value] of [['7', '27'], ['-5', '-9'], ['NULL', null]]) {
      assert.equal(await evaluate(`${fn}(${input})`), value);
      assert.equal(await evaluate(`${fn}_local(${input})`), value);
    }

    const parameter = 'rb_ref_arg_' + id;
    const base = procedureSource(parameter, constant, [`CALL ${parameter}(2, @first);`, `CALL ${parameter}(3, @second);`]);
    await runScript(base);
    const adjusted = edits(base, prepareRoutineRefactor(base, selection(base, constant), observedOptions, 'parameter').plan('input_value'))
      .replaceAll(parameter, parameter + '_changed').replaceAll('@first', '@changed_first').replaceAll('@second', '@changed_second');
    await runScript(adjusted);
    for (const output of ['@first', '@second', '@changed_first', '@changed_second']) assert.equal(await evaluate(output), '-20');
    await db.query(`CALL ${parameter}_changed(2, @different, 41)`);
    assert.equal(await evaluate('@different'), '41');

    const signature = 'rb_ref_order_' + id;
    const ordered = signatureSource(signature);
    await runScript(ordered);
    const matched = prepareRoutineSignature(ordered, ordered.indexOf(signature), observedOptions);
    const rearranged = edits(ordered, matched.plan(1, 0)).replaceAll(signature, signature + '_changed').replace('@reordered', '@changed_order');
    await runScript(rearranged);
    assert.equal(await evaluate('@reordered'), '815');
    assert.equal(await evaluate('@changed_order'), '815');
  } finally { await db.end(); }
});
