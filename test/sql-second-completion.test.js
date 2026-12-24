'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { analyzeSql, completionsAt } = require('../src/db/sql-analysis');
const { completionRelations, registerSqlSecondCompletion, relationCompletion } = require('../src/db/sql-second-completion');

function capture(source, options = { sqlMode: [] }) {
  const offset = source.indexOf('|');
  const text = source.replace('|', '');
  return relationCompletion(text, offset, options);
}

test('identifies table or view positions independently of the ordinary SQL popup', () => {
  const source = 'WITH recent AS (SELECT * FROM active) SELECT a.id FROM active a LEFT JOIN au|x ax ON ax.id=a.id';
  const target = capture(source);
  assert.deepEqual(target.request, { schema: undefined, prefix: 'au', views: true, foldSchema: false });
  assert.equal(source.replace('|', '').slice(target.start, target.end), 'aux');
  const text = source.replace('|', '');
  const ordinary = completionsAt(analyzeSql(text, { tables: [{ name: 'active', columns: [{ name: 'id', type: 'INT' }] }] },
    { sqlMode: [] }), source.indexOf('|'));
  assert.equal(ordinary.some(item => item.label === 'audit_events'), false);
  assert.equal(capture('SELECT * FROM (SELECT * FROM au|x) derived').request.views, true);
  assert.deepEqual(capture('SELECT * FROM `Sales`.`au|x` s').request,
    { schema: 'Sales', prefix: 'au', views: true, foldSchema: false });
  assert.deepEqual(capture('SELECT * FROM "Sales".|;', { sqlMode: ['ANSI_QUOTES'], tableNameCaseSensitive: false }).request,
    { schema: 'Sales', prefix: '', views: true, foldSchema: true });
});

test('only proposes physical target tables in supported DML and ignores unrelated lexical contexts', () => {
  const mutations = ['UPDATE LOW_PRIORITY IGNORE Sales.au|x SET x = 1', 'INSERT IGNORE INTO au|x (x) VALUES (1)',
    'REPLACE INTO au|x (x) VALUES (1)', 'DELETE LOW_PRIORITY FROM au|x WHERE id = 1'];
  for (const sql of mutations) assert.equal(capture(sql).request.views, false, sql);
  const unsupported = ["SELECT ' FROM aux|'", 'SELECT * FROM active -- FROM aux|', 'SELECT /* FROM aux| */ 1',
    'SELECT EXTRACT(YEAR FROM au|x) FROM active', 'SELECT * FROM active WHERE id=au|x', 'SELECT * FROM au|x + 1',
    'SELECT * FROM (au|x)', 'SELECT * FROM Sales|.aux', 'SELECT * FROM |active', 'SELECT * FROM a WHERE b LIKE x.aux|'];
  for (const sql of unsupported) assert.equal(capture(sql), undefined, sql);
});

test('uses bound literals, exact schema matching, a hard result cap and physical table/view types', async () => {
  const query = async (sql, values) => {
    assert.match(sql, /^SELECT TABLE_SCHEMA,TABLE_NAME,TABLE_TYPE FROM information_schema\.TABLES /);
    assert.match(sql, /TABLE_NAME LIKE \? ESCAPE '='/);
    assert.match(sql, /CAST\(TABLE_SCHEMA AS BINARY\) = CAST\(\? AS BINARY\)/);
    assert.match(sql, /'BASE TABLE','SYSTEM VERSIONED','VIEW'/);
    assert.match(sql, /ORDER BY .* LIMIT 101$/);
    assert.deepEqual(values, ['a=_=%==%', 'quoted`schema', 'local']);
    return { rows: Array.from({ length: 101 }, (_, i) => ['quoted`schema', 'audit_' + i, i === 0 ? 'VIEW' : 'BASE TABLE']) };
  };
  const result = await completionRelations(query, { database: 'local' }, { schema: 'quoted`schema', prefix: 'a_%=', views: true });
  assert.equal(result.items.length, 100);
  assert.equal(result.truncated, true);
  assert.deepEqual(result.items[0], { schema: 'quoted`schema', name: 'audit_0', kind: 'View' });
  await assert.rejects(completionRelations(assert.fail, { database: 'local' }, { prefix: '' }), /prefix or a schema/);
});

test('expands into cross-schema qualified insertions and rejects stale editor or connection state', async () => {
  const point = { isEqual: other => other === point };
  const document = { languageId: 'sql', positionAt: position => position };
  const selection = { isEmpty: true, active: point };
  const editor = { document, selection, selections: [selection], edit(write) {
    write({ replace: (...args) => { change = args; } });
    return true;
  } };
  let source = 'SELECT * FROM au|x a;', command, change, reads = 0, pickers = 0;
  let current = true, staleOnRead = false, staleOnPick = false;
  let closing = 'hideSuggestWidget';
  const vscode = { Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    commands: { registerCommand(id, run) { assert.equal(id, 'rocketbrain.sql.secondBasicCompletion'); command = run; },
      async executeCommand(id) { assert.equal(id, closing); } },
    window: { activeTextEditor: editor, async showQuickPick(items, options) {
      pickers++;
      assert.equal(options.title, 'SQL Second Basic Completion');
      assert.equal(items[0].description, 'cross`schema · View');
      if (staleOnPick) editor.selection = { ...selection, active: {} };
      return items[0];
    } } };
  registerSqlSecondCompletion(vscode, () => ({ model: { text: source.replace('|', '') }, start: 30,
    offset: source.indexOf('|'), options: { sqlMode: [] }, isCurrent: () => current }), async (request, assertCurrent) => {
    reads++;
    assert.equal(request.prefix, 'au');
    assertCurrent();
    if (staleOnRead) current = false;
    return { items: [{ schema: 'cross`schema', name: 'audit`events', kind: 'View' }] };
  });
  assert.equal(await command(), true);
  assert.deepEqual({ ...change[0] }, { start: 44, end: 47 });
  assert.equal(change[1], '`cross``schema`.`audit``events`');
  // The desktop app takes back a list as well that was asked for and is not there yet.
  vscode.env = { appName: 'Rocketbrain' };
  closing = 'rocketbrain.desktop.closeSuggestions';
  source = 'SELECT * FROM `cross``schema`.au|x a;';
  assert.equal(await command(), true);
  assert.equal(change[1], '`audit``events`');
  change = undefined;
  staleOnRead = true;
  await command();
  assert.equal(change, undefined);
  assert.equal(pickers, 2);
  current = true; staleOnRead = false; staleOnPick = true;
  await command();
  assert.equal(change, undefined);
  assert.equal(reads, 4);
});
