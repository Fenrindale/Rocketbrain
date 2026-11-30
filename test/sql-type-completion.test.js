'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeSql } = require('../src/db/sql-analysis');
const { comparisonCompletion, registerSqlTypeCompletion } = require('../src/db/sql-type-completion');

const catalog = {
  database: 'fixture',
  coverage: { tables: 'loaded', columns: 'loaded' },
  tables: [
    { name: 'people', columns: [
      { name: 'id', type: 'bigint' }, { name: 'dept_id', type: 'bigint' }, { name: 'event_date', type: 'date' }
    ] },
    { name: 'departments', columns: [
      { name: 'id', type: 'bigint' }, { name: 'description', type: 'varchar(40)' },
      { name: 'event_time', type: 'time' }, { name: 'event_day', type: 'date' }
    ] }
  ]
};
const query = 'SELECT p.id FROM people p JOIN departments d ON p.dept_id=d.id WHERE ';
const settings = { database: 'fixture', catalogComplete: true, sqlMode: [] };

function inspect(condition, prefix, options = settings) {
  const text = query + condition + ';';
  const position = text.lastIndexOf(prefix) + prefix.length;
  return comparisonCompletion(analyzeSql(text, catalog, options), position, options);
}

for (const dialect of ['mysql', 'mariadb']) test(dialect + ' offers compatible visible columns and retains an explicit qualifier', () => {
  const options = { ...settings, dialect };
  assert.deepEqual(inspect('p.id = de', 'de', options).choices.map(item => item.label), ['dept_id']);
  assert.deepEqual(inspect('d.description = de', 'de', options).choices.map(item => item.label), ['description']);
  assert.equal(inspect('p.id = p.de', 'de', options).choices[0].insert, String.fromCharCode(96) + 'dept_id' + String.fromCharCode(96));
  assert.deepEqual(inspect('p.id = d.de', 'de', options).choices, []);
  assert.deepEqual(inspect('p.event_date < d.event_', 'event_', options).choices.map(item => item.label), ['event_day']);
});

test('unsupported, ambiguous or incomplete predicates do not guess an expected type', () => {
  assert.equal(inspect('id = de', 'de'), undefined);
  assert.equal(inspect('p.id + p.dept_id = de', 'de'), undefined);
  assert.equal(inspect('p.id = de + 1', 'de'), undefined);
  assert.equal(inspect("p.id = 'de'", 'de'), undefined);
  assert.equal(inspect('p.id = de /*', 'de'), undefined);
});

test('suggests expected types with an empty comparison value, a range endpoint or the first list item', () => {
  const at = condition => {
    const marked = query + condition;
    const text = marked.replace('|', '');
    return comparisonCompletion(analyzeSql(text, catalog, settings), marked.indexOf('|'), settings);
  };
  for (const condition of ['p.id = |', 'p.id = | AND d.id > 0', 'p.id BETWEEN | AND 9',
    'p.id NOT BETWEEN d.id AND |;', 'p.id IN (|)', 'p.id NOT IN (|, 3)']) {
    const result = at(condition);
    assert.equal(result.start, result.end, condition);
    assert.deepEqual(result.choices.map(item => item.insert), ['`p`.`id`', '`p`.`dept_id`', '`d`.`id`'], condition);
  }
  assert.deepEqual(at('p.id = d.|;').choices.map(item => item.insert), ['`id`']);
  assert.deepEqual(at('p.event_date BETWEEN d.event_| AND CURRENT_DATE;').choices.map(item => item.insert), ['`event_day`']);
  assert.equal(at('p.id BETWEEN 1+2 AND |'), undefined);
  assert.equal(at('p.id IN (|SELECT d.id FROM departments d)'), undefined);
  assert.equal(at('p.id = -- no completion|'), undefined);
});

test('command replaces only the SQL candidate text and rejects stale catalog or editor selection', async () => {
  const text = query + 'p.id = d.i;';
  const offset = text.length - 1;
  const point = { isEqual: input => input === point };
  const document = { languageId: 'sql', positionAt: i => i };
  let handler, current = true, edit;
  const selection = { isEmpty: true, active: point };
  const editor = { document, selections: [selection], selection, edit(action) {
    action({ replace(range, value) { edit = [range.start, range.end, value]; } });
    return true;
  } };
  const vscode = {
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    commands: { registerCommand(_id, run) { handler = run; return { dispose() {} }; }, async executeCommand() {} },
    window: { activeTextEditor: editor, async showQuickPick(items) { return items[0]; } }
  };
  registerSqlTypeCompletion(vscode, () => ({ model: analyzeSql(text, catalog, settings), start: 0, offset,
    options: settings, isCurrent: () => current }));
  assert.equal(await handler(), true);
  assert.deepEqual(edit, [offset - 1, offset, String.fromCharCode(96) + 'id' + String.fromCharCode(96)]);
  current = false;
  edit = undefined;
  await handler();
  assert.equal(edit, undefined);
});
