'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeSql } = require('../src/db/sql-analysis');
const { comparisonCompletion, routineArgumentCompletion, registerSqlTypeCompletion } = require('../src/db/sql-type-completion');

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
const markedCompletion = (marked, supplied = catalog, options = settings) => {
  const offset = marked.indexOf('|');
  const text = marked.replace('|', '');
  return comparisonCompletion(analyzeSql(text, supplied, options), offset, options, supplied);
};
const insertion = marked => markedCompletion(marked)?.choices.map(item => item.insert);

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

test('assignment completion binds single and joined UPDATE targets with the original alias and type', () => {
  assert.deepEqual(insertion('UPDATE people p SET p.dept_id = p.de|;'), ['`dept_id`']);
  assert.deepEqual(insertion('UPDATE people SET dept_id = |, event_date = CURRENT_DATE;'), ['`people`.`id`', '`people`.`dept_id`']);
  assert.deepEqual(insertion('UPDATE people p JOIN departments d ON p.dept_id=d.id SET p.event_date=d.|;'), ['`event_day`']);
  assert.equal(insertion('UPDATE people p JOIN departments d ON p.dept_id=d.id SET id=p.|;'), undefined);
  assert.equal(insertion('UPDATE people p JOIN departments p ON p.dept_id=p.id SET p.dept_id = |;'), undefined);
  assert.equal(insertion('UPDATE inaccessible.people p SET p.dept_id = p.|;'), undefined);
});

test('INSERT completion follows each row and offers only earlier values or typed literals', () => {
  const target = 'INSERT INTO people (id, event_date, dept_id) VALUES ';
  assert.deepEqual(insertion(target + '(7, CURRENT_DATE, i|), (8, CURRENT_DATE, 9);'), ['`id`']);
  assert.deepEqual(insertion(target + '(7, CURRENT_DATE, 9), (8, CURRENT_DATE, |);'), ['`id`', '0']);
  assert.deepEqual(insertion(target + '(|, CURRENT_DATE, 9);'), ['0']);
  assert.deepEqual(insertion(target + '(7, e|, 9);'), []);
  assert.equal(insertion('INSERT INTO people (id, id) VALUES (7, |);'), undefined);
  assert.equal(insertion('INSERT INTO people VALUES (7, |, CURRENT_DATE);'), undefined);
  const implicit = { ...catalog, tables: [{ name: 'people', columns: [
    { name: 'id', type: 'int', extra: 'auto_increment', ordinal: 1 },
    { name: 'secret', type: 'varchar(30)', extra: 'INVISIBLE', ordinal: 2 },
    { name: 'dept_id', type: 'int', extra: '', ordinal: 3 },
    { name: 'event_date', type: 'date', extra: '', ordinal: 4 }
  ] }] };
  const complete = markedCompletion('INSERT INTO people VALUES (DEFAULT, 7, |);', implicit);
  assert.equal(complete.expected, 'date');
  assert.deepEqual(complete.choices.map(item => item.insert), ['CURRENT_DATE']);
  assert.deepEqual(markedCompletion('INSERT INTO people VALUES (DEFAULT, |, CURRENT_DATE);', implicit).choices.map(item => item.insert), ['0']);
});

test('INSERT SELECT uses the target projection order and the actual SELECT source aliases', () => {
  for (const dialect of ['mysql', 'mariadb']) {
    const mode = { ...settings, dialect };
    const target = 'INSERT IGNORE INTO fixture.people (event_date, id) ';
    const tail = ' FROM departments d;';
    const prefixed = target + 'SELECT d.ev| AS selected_date, d.id' + tail;
    const complete = markedCompletion(prefixed, catalog, mode);
    assert.equal(complete.expected, 'date');
    assert.deepEqual(complete.choices.map(item => item.insert), ['`event_day`']);
    assert.equal(prefixed.replace('|', '').slice(complete.start, complete.end), 'ev');
    assert.deepEqual(markedCompletion(target + 'SELECT DISTINCT |, d.id' + tail, catalog, mode).choices.map(item => item.insert),
      ['`d`.`event_day`', 'CURRENT_DATE']);
    const cte = target + 'WITH source_cte AS (SELECT event_day, id, event_time FROM departments) ' +
      'SELECT s.|, s.id FROM source_cte s;';
    assert.deepEqual(markedCompletion(cte, catalog, mode).choices.map(item => item.insert), ['`event_day`']);
    const predicate = target + 'SELECT d.event_day, d.id FROM departments d WHERE d.id = d.|;';
    assert.deepEqual(markedCompletion(predicate, catalog, mode).choices.map(item => item.insert), ['`id`']);
    const input = target + 'SELECT CAST(d.| AS DATE), d.id' + tail;
    assert.deepEqual(markedCompletion(input, catalog, mode).choices.map(item => item.insert), ['`event_day`']);
  }
});

test('INSERT SELECT retains visible destination order and keeps uncertain slots out of completion', () => {
  const target = 'INSERT INTO people (id, event_date) ';
  for (const fragment of [
    'SELECT d.*, d.| FROM departments d;', 'SELECT *, d.| FROM departments d;',
    'SELECT d.id, d.event_day, d.| FROM departments d;',
    'SELECT d.id, d.| FROM departments d UNION ALL SELECT id FROM departments;',
    'SELECT d.id, d.| FROM departments d UNION SELECT * FROM departments;',
    'SELECT d.id, d.| FROM departments d UNION ALL SELECT d.id, departments.* FROM departments d;',
    'SELECT d.id, d.| FROM departments d UNION ALL (SELECT id, event_day FROM departments);',
    'SELECT d.id, d.event_day AS ali| FROM departments d;',
    'SELECT d.id, d.| FROM hidden d;', 'SELECT d.id, d.event_day FROM departments d ORDER BY d.|;',
    'SELECT d.id, d.event_day FROM departments d ON DUPLICATE KEY UPDATE event_date=d.|;',
    'SELECT d.id, d.event_day FROM departments d RETURNING d.|;'
  ]) assert.equal(insertion(target + fragment), undefined, fragment);
  assert.equal(insertion('INSERT INTO other.people (event_date) SELECT d.| FROM departments d;'), undefined);

  const implicit = { ...catalog, tables: [catalog.tables[1], { name: 'people', columns: [
    { name: 'id', type: 'int', extra: 'auto_increment', ordinal: 1 },
    { name: 'secret', type: 'varchar(30)', extra: 'INVISIBLE', ordinal: 2 },
    { name: 'event_date', type: 'date', extra: '', ordinal: 3 }
  ] }] };
  const result = markedCompletion('INSERT INTO people SELECT d.id, | FROM departments d;', implicit);
  assert.equal(result.expected, 'date');
  assert.deepEqual(result.choices.map(item => item.insert), ['`d`.`event_day`', 'CURRENT_DATE']);
  assert.deepEqual(markedCompletion('INSERT INTO people (event_date) SELECT |;', implicit).choices.map(item => item.insert),
    ['CURRENT_DATE']);
  implicit.tables[1].columns[2].extra = 'VIRTUAL GENERATED';
  assert.equal(markedCompletion('INSERT INTO people SELECT d.id, d.| FROM departments d;', implicit), undefined);
});

test('INSERT SELECT types an explicit projection in each directly bound UNION arm', () => {
  const target = 'INSERT INTO people (id, event_date) ';
  assert.deepEqual(insertion(target +
    'SELECT d.id, d.| FROM departments d UNION ALL SELECT id, event_day FROM departments;'), ['`event_day`']);
  assert.deepEqual(insertion(target + 'WITH q AS (SELECT id, event_day, event_time FROM departments) ' +
    'SELECT p.id, p.event_date FROM people p UNION SELECT d.id, d.ev| AS day_value FROM q d ORDER BY 1;'),
    ['`event_day`']);
  assert.deepEqual(insertion(target +
    'SELECT d.id, d.event_day FROM departments d UNION ALL SELECT p.id, | FROM people p;'),
    ['`p`.`event_date`', 'CURRENT_DATE']);
  assert.equal(insertion(target +
    'SELECT d.id, d.| FROM departments d UNION ALL SELECT id, FROM departments;'), undefined);
  assert.equal(insertion(target +
    'SELECT d.id, d.event_day FROM departments d UNION ALL SELECT p.id, p.event_date FROM people p ORDER BY |;'), undefined);
});

test('later IN operands, either comparison side and BETWEEN endpoints use the same local types', () => {
  assert.deepEqual(insertion(query + 'p.id NOT IN (1, ABS(2), p.|, 3);'), ['`id`', '`dept_id`']);
  assert.equal(insertion(query + 'p.id IN (SELECT id FROM departments WHERE |);'), undefined);
  assert.deepEqual(insertion(query + 'p.| = d.id;'), ['`id`', '`dept_id`']);
  assert.deepEqual(insertion(query + '| BETWEEN p.event_date AND d.event_day;'), ['`p`.`event_date`', '`d`.`event_day`']);
  assert.deepEqual(insertion(query + "p.event_date BETWEEN CAST('2026-01-01' AS DATE) AND d.|;"), ['`event_day`']);
  assert.equal(insertion(query + '| BETWEEN p.event_date AND d.event_time;'), undefined);
});

test('CAST and known built-in argument and result positions filter by the supported type', () => {
  assert.deepEqual(insertion('SELECT CAST(p.| AS SIGNED INTEGER) FROM people p;'), ['`id`', '`dept_id`']);
  assert.deepEqual(insertion(query + 'CAST(p.id AS CHAR(5)) = d.|;'), ['`description`']);
  assert.deepEqual(insertion('SELECT LOWER(d.|) FROM departments d;'), ['`description`']);
  assert.deepEqual(insertion('SELECT ABS(p.|) FROM people p;'), ['`id`', '`dept_id`']);
  assert.deepEqual(insertion('SELECT SUBSTRING(d.description, p.|, 2) FROM people p JOIN departments d ON p.dept_id=d.id;'), ['`id`', '`dept_id`']);
  assert.equal(insertion('SELECT app.LOWER(d.|) FROM departments d;'), undefined);
  assert.equal(insertion('SELECT CAST(p.| AS DATE BAD) FROM people p;'), undefined);
});

test('declared routine completion discriminates direct IN positions, routine kind and database identity', async () => {
  const routines = { ...catalog, coverage: { ...catalog.coverage, routines: 'loaded' },
    routines: [{ name: 'selected', type: 'PROCEDURE' }, { name: 'selected', type: 'FUNCTION' }] };
  const requests = [];
  const read = target => {
    requests.push(target);
    return target.kind === 'PROCEDURE'
      ? [{ ordinal: 1, mode: 'IN', type: 'DATE', name: 'day' }, { ordinal: 2, mode: 'OUT', type: 'DATE', name: 'result' }]
      : [{ ordinal: 1, mode: 'IN', type: 'varchar(40)', name: 'value' }];
  };
  function prepared(marked, options = settings, observed = routines) {
    const offset = marked.indexOf('|'), text = marked.replace('|', '');
    return routineArgumentCompletion(analyzeSql(text, observed, options), offset, options, observed, read);
  }
  const procedure = await prepared('CALL selected(CUR|, @value);');
  assert.equal(procedure.expected, 'date');
  assert.deepEqual(procedure.choices.map(item => item.insert), ['CURRENT_DATE']);
  assert.deepEqual(requests.at(-1), { schema: 'fixture', name: 'selected', kind: 'PROCEDURE' });
  const fn = await prepared('SELECT fixture.selected(d.|) FROM departments d;');
  assert.equal(fn.expected, 'varchar(40)');
  assert.deepEqual(fn.choices.map(item => item.insert), ['`description`']);
  assert.deepEqual(requests.at(-1), { schema: 'fixture', name: 'selected', kind: 'FUNCTION' });
  assert.equal(await prepared('CALL selected(CURRENT_DATE, |);'), undefined);
  assert.equal(requests.length, 3);
  assert.equal(await prepared('CALL another.selected(CUR|, @value);'), undefined);
  assert.equal(await prepared('CALL fixture.selected(CUR|, @value);', { ...settings, dialect: 'mariadb' }), undefined);
  assert.equal(await prepared('SELECT selected(d.|) FROM departments d;'), undefined);
  assert.equal(await prepared('SELECT fixture.selected(d.|+1) FROM departments d;'), undefined);
  assert.equal(await prepared('SELECT fixture.selected(d.|) FROM departments d;', { ...settings, dialect: 'mariadb' },
    { ...routines, routines: [...routines.routines, { name: 'fixture', type: 'PACKAGE' }] }), undefined);
  assert.equal(requests.length, 3);
});

test('routine metadata arriving after the caret moves does not open a stale completion picker', async () => {
  const text = 'CALL ready(CUR);', offset = text.indexOf('CUR') + 3;
  const options = { ...settings, dialect: 'mysql' };
  const observed = { ...catalog, coverage: { ...catalog.coverage, routines: 'loaded' },
    routines: [{ name: 'ready', type: 'PROCEDURE' }] };
  const point = { isEqual: value => value === point };
  const editor = { document: { languageId: 'sql' }, selection: { isEmpty: true, active: point }, selections: [point] };
  let run, requested; const ran = [];
  const vscode = {
    commands: { registerCommand(_id, handler) { run = handler; return { dispose() {} }; }, async executeCommand(id) { ran.push(id); } },
    window: { activeTextEditor: editor, showQuickPick() { assert.fail('Opened a stale SQL completion picker'); } }
  };
  const parameters = Promise.withResolvers();
  registerSqlTypeCompletion(vscode, () => ({
    model: analyzeSql(text, observed, options), options, offset, catalog: observed, isCurrent: () => true
  }), target => { requested = target; return parameters.promise; });
  const pending = run();
  assert.equal(requested.name, 'ready');
  assert.deepEqual(ran, ['hideSuggestWidget'], 'the list of the editor is closed before the server answers');
  editor.selection.active = {};
  parameters.resolve([{ ordinal: 1, mode: 'IN', name: 'day', type: 'date' }]);
  await pending;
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
