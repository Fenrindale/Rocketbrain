'use strict';

// Find Usages of SQL (src/db/sql-usages.js, docs/desktop-04580-sql-find-usages.md): what a name stands for and its other places,
// as DataGrip 2026.3 listed them for a console of a SQLite file.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { catalogLookup, usageTarget, usagesIn, statementTitle } = require('../src/db/sql-usages');
const { parseSql } = require('../src/db/sql-tree');

const catalog = { dialect: 'sqlite', tables: [{ name: 'crate', columns: [{ name: 'id' }, { name: 'label' }] }, { name: 'shelf', columns: [{ name: 'id' }, { name: 'crate_id' }, { name: 'size' }] }],
  views: [{ name: 'labels', columns: [{ name: 'label' }] }] };
const options = { dialect: 'sqlite', lookup: catalogLookup(catalog) };
const script = [
  'with pick as (select id as number from crate)',
  'select p.number, c.label',
  'from pick p join crate c on c.id = p.number',
  'order by number;',
  "insert into crate (id, label) values (1, 'a');",
  "update crate c set label = 'b' where c.id = 1;",
  'delete from crate where id = 2;',
  'create view boxes as select label from crate;',
  'alter table crate add column size int;',
  'select crate.id, main.crate.label from main.crate;',
  'select * from crate;',
  'drop table crate;',
].join('\n');
const at = (text, needle, offset = 0, occurrence = 1) => { let index = -1; for (let n = occurrence; n > 0; n--) index = text.indexOf(needle, index + 1); assert.ok(index >= 0, needle); return index + offset; };
// Each usage as "line access text | statement".
const listed = (text, target) => usagesIn(text, target, options).map(item => `${text.slice(0, item.start).split('\n').length} ${item.access} ${text.slice(item.start, item.end)} | ${item.statement.icon ? item.statement.icon + ' ' : ''}${item.statement.title}`);

test('a table is read and written in every kind of statement, also where the tree of the statement is not known', () => {
  const target = usageTarget(script, at(script, 'crate)', 2), options);
  assert.deepEqual([target.kind, target.schema, target.name], ['table', 'main', 'crate']);
  assert.deepEqual(listed(script, target), [
    '1 read crate | with pick as (select id as number...umber', '3 read crate | with pick as (select id as number...umber',
    "5 write crate | insert into crate (id, label) values (1, 'a')", "6 write crate | update crate c set label = 'b' where c.id = 1",
    '7 read crate | delete from crate where id = 2', '8 read crate | view boxes', '9 read crate | alter table crate add column size int',
    '10 read crate | select crate.id, main.crate.label...crate', '10 read crate | select crate.id, main.crate.label...crate', '10 read crate | select crate.id, main.crate.label...crate',
    '11 read crate | select * from crate', '12 read crate | drop table crate']);
  // The same from another place of it.
  assert.equal(usageTarget(script, at(script, 'drop table crate', 12), options).key, target.key);
});

test('a column is found through aliases, the list of an INSERT, SET and a star', () => {
  const id = usageTarget(script, at(script, 'id as number', 1), options);
  assert.deepEqual([id.kind, id.table, id.name], ['column', 'crate', 'id']);
  assert.deepEqual(listed(script, id).map(line => line.split(' |')[0]), ['1 read id', '3 read id', '5 write id', '6 read id', '7 read id', '10 read id', '11 read *']);
  const label = usageTarget(script, at(script, 'c.label', 3), options);
  assert.deepEqual(listed(script, label).map(line => line.split(' |')[0]), ['2 read label', '5 write label', '6 write label', '8 read label', '10 read label', '11 read *']);
});

test('the names a statement gives stay in it: a query of WITH, a result column and an alias, without the place that gives them', () => {
  const pick = usageTarget(script, at(script, 'pick p', 1), options), number = usageTarget(script, at(script, 'number;', 1), options), alias = usageTarget(script, at(script, 'c.label', 0), options);
  assert.deepEqual([pick.kind, number.kind, alias.kind], ['query', 'output', 'alias']);
  assert.deepEqual(listed(script, pick).map(line => line.split(' |')[0]), ['3 read pick']);
  assert.deepEqual(listed(script, number).map(line => line.split(' |')[0]), ['2 read number', '3 read number', '4 read number']);
  assert.deepEqual(listed(script, alias).map(line => line.split(' |')[0]), ['2 read c', '3 read c']);
  // From the place that gives the name, too.
  assert.equal(usageTarget(script, at(script, 'pick as', 1), options).key, pick.key);
});

test('a keyword, a new name and a name the data source lacks give nothing to look for', () => {
  assert.equal(usageTarget(script, at(script, 'select', 2), options), undefined);
  assert.equal(usageTarget(script, at(script, 'size int', 1), options), undefined);
  const made = usageTarget(script, at(script, 'boxes', 2), options);
  assert.equal(made.kind, 'new'); assert.deepEqual(usagesIn(script, made, options), []);
  assert.equal(usageTarget('select lot.name from lot;', 13, options), undefined);
});

test('the parts the tree skips, USING, a view, quoted names and a schema are read too', () => {
  const text = [
    'select id, row_number() over (partition by crate_id order by size) from shelf;',
    'select label from crate join shelf using (id);',
    'select "label" from labels;',
    'select [size] from main.shelf;',
    'create index shelf_size on shelf (size);',
    'insert into shelf (id, size) values (1, 2) returning size;',
  ].join('\n');
  const size = usageTarget(text, at(text, 'size)', 1), options);
  assert.deepEqual([size.kind, size.table, size.name], ['column', 'shelf', 'size']);
  assert.deepEqual(listed(text, size).map(line => line.split(' |')[0]), ['1 read size', '4 read [size]', '5 read size', '6 write size', '6 read size']);
  // USING names the column of both tables: it is a usage of each, and from there the one of the first table is looked for.
  const id = usageTarget(text, at(text, 'id)', 0), options), other = usagesIn(text, { key: 'column:main\0shelf\0id' }, options);
  assert.deepEqual([id.table, id.name], ['crate', 'id']);
  assert.deepEqual(usagesIn(text, id, options).map(item => text.slice(item.start, item.end)), ['id']);
  assert.deepEqual(other.map(item => text.slice(0, item.start).split('\n').length), [1, 2, 6]);
  const view = usageTarget(text, at(text, 'labels', 1), options);
  assert.deepEqual([view.kind, view.name], ['view', 'labels']);
  assert.deepEqual(usagesIn(text, usageTarget(text, at(text, '"label"', 1), options), options).map(item => text.slice(item.start, item.end)), ['"label"']);
});

test('a name with a schema of another data source, and two tables of one name, are not taken for each other', () => {
  const lookup = catalogLookup({ dialect: 'mysql', database: 'shop', tables: [{ name: 'crate', schema: 'shop', columns: [] }, { name: 'crate', schema: 'old', columns: [] }] });
  assert.equal(lookup([{ value: 'crate' }]).schema, 'shop');
  assert.equal(lookup([{ value: 'old' }, { value: 'crate' }]).schema, 'old');
  assert.equal(lookup([{ value: 'other' }, { value: 'crate' }]), undefined);
});

test('a statement is called by the view or table it makes, or by its text, which is shortened in the middle', () => {
  const titles = text => parseSql(text, { dialect: 'sqlite' }).statements.map(statement => statementTitle(text, statement));
  assert.deepEqual(titles('create table lamp (id int);\ncreate view lamps as select * from lamp;\nselect id\n  from lamp;\nselect id from crate where id in (1, 2, 3, 4567890);'), [
    { title: 'lamp', icon: 'table' }, { title: 'lamps', icon: 'view' }, { title: 'select id from lamp' }, { title: 'select id from crate where id in...7890)' }]);
});

// The extension side (src/db/sql-usages-vscode.js) with stand-ins: a console and a file of one data source, and one file of nobody.
function usagesHost({ caretText, caretAt, answers = {}, files = [], isLoose = false }) {
  const { registerSqlUsages } = require('../src/db/sql-usages-vscode');
  const uriOf = path => ({ scheme: 'file', fsPath: path, path, toString: () => `file://${path}` });
  const texts = { '/c/console_1.sql': caretText, '/w/report.sql': 'select label from crate;\n-- crate in a comment\n', '/w/loose.sql': 'select * from crate;\n' };
  const documents = Object.entries(texts).map(([path, text]) => {
    const uri = uriOf(path), offsetAt = position => text.split('\n').slice(0, position.line).reduce((sum, line) => sum + line.length + 1, 0) + position.character;
    return { uri, languageId: 'sql', isClosed: false, version: 1, getText: () => text, offsetAt };
  });
  const lines = caretText.slice(0, caretAt).split('\n'), caret = { line: lines.length - 1, character: lines.at(-1).length };
  const calls = [], commands = {}, state = new Map(), ends = pattern => /\{(.+)\}$/u.exec(pattern)[1].split(',').map(end => `.${end}`);
  const vscode = {
    Uri: { parse: value => uriOf(value.replace(/^file:\/\//u, '')), file: uriOf }, Range: class { constructor(...values) { this.values = values; } }, ProgressLocation: { Window: 10 },
    window: { activeTextEditor: { document: documents[0], selection: { active: caret } }, withProgress: (_, run) => run(), showTextDocument: async (uri, options) => { calls.push(['show', uri.toString(), options.selection.values]); },
      showErrorMessage: async message => { calls.push(['error', message]); } },
    workspace: { isTrusted: true, textDocuments: documents, findFiles: async pattern => files.filter(file => ends(pattern).some(end => file.endsWith(end))).map(uriOf) },
    commands: { registerCommand: (id, run) => { commands[id] = run; return { dispose() {} }; }, executeCommand: async (id, ...values) => { calls.push([id, ...values]); return answers[id]?.(...values); } },
  };
  const database = {
    describeEditorFile: uri => isLoose ? undefined : ({ '/c/console_1.sql': { profileId: 'p1', label: 'second.sqlite' }, '/w/report.sql': { profileId: 'p1', label: 'second.sqlite' } })[uri.path],
    consoleSourceOf: uri => !isLoose && uri.path.startsWith('/c/') ? 'p1' : undefined, attachedSqlFiles: () => [['file:///w/report.sql', 'p1']],
    catalogSnapshot: () => isLoose ? catalog : undefined, profileCatalog: { key: () => 'k1', read: async () => catalog }, consoleFilesOf: async () => ['/c/console_1.sql'], activeConnectionProfile: () => ({ id: 'p1', name: 'second.sqlite' }),
  };
  registerSqlUsages(vscode, { context: { globalState: { get: key => state.get(key), update: async (key, value) => { state.set(key, value); } } }, database, live: () => undefined });
  return { calls, commands, state };
}

test('Find Usages from the caret reads the consoles and the files of the data source, and the options window narrows it', async () => {
  const text = 'select id, label from crate;\nupdate crate set label = 2;\n';
  const host = usagesHost({ caretText: text, caretAt: text.indexOf('crate') + 1 });
  await host.commands['rocketbrain.sql.findUsages']();
  const [[id, request]] = host.calls.filter(call => call[0] === 'rocketbrain.desktop.findUsagesWindow');
  assert.equal(id, 'rocketbrain.desktop.findUsagesWindow');
  assert.deepEqual({ ...request, places: undefined, id: undefined }, { id: undefined, title: 'main.crate in Project Files', caption: 'Table', name: 'crate', detail: 'main [second.sqlite]', icon: 'table', where: 'Project Files', access: true,
    places: undefined, notes: [], again: 'rocketbrain.sql.findUsages.again', settings: 'rocketbrain.sql.findUsages.settings', closed: 'rocketbrain.sql.findUsages.closed' });
  assert.deepEqual(request.places.map(place => `${place.uri} ${place.line}:${place.column} ${place.type} ${place.access} ${place.unit.title}`), [
    'file:///c/console_1.sql 1:23 Usage in Database Consoles read select id, label from crate', 'file:///c/console_1.sql 2:8 Usage in Database Consoles write update crate set label = 2',
    'file:///w/report.sql 1:19 Value read read select label from crate']);

  // Text occurrences adds the word in the comment; Skip results tab with one usage is kept for the next time.
  host.calls.length = 0;
  const dialog = async () => ({ action: 'ok', checks: ['text', 'single'], scope: 'project', tab: false });
  const other = usagesHost({ caretText: text, caretAt: text.indexOf('crate') + 1, answers: { 'rocketbrain.desktop.projectItemDialog': dialog, 'rocketbrain.project.findScopes': () => [{ id: 'project', label: 'Project Files' }] } });
  await other.commands['rocketbrain.sql.findUsages.settings']();
  const form = other.calls.find(call => call[0] === 'rocketbrain.desktop.projectItemDialog')[1];
  assert.deepEqual([form.title, form.ok, form.width, form.subject, form.checks.map(check => check.label), form.scopes.value], ['Find Usages', 'Find', 374, { kind: 'Table', name: 'crate' }, ['Text occurrences', 'Skip results tab with one usage'], 'project']);
  const found = other.calls.find(call => call[0] === 'rocketbrain.desktop.findUsagesWindow')[1];
  assert.deepEqual(found.places.filter(place => place.nonCode).map(place => `${place.line}:${place.column} ${place.type}`), ['2:4 Usage in comments']);
  assert.deepEqual(other.state.get('rocketbrain.sql.findUsagesOptions'), { single: true, within: undefined });
});

test('a scope of changes finds only in the changed lines', async () => {
  const text = 'select id, label from crate;\nupdate crate set label = 2;\n', scopes = [{ id: 'project', label: 'Project Files' }, { id: 'changes', label: 'Only changes uncommitted to VCS in all files' }];
  const host = usagesHost({ caretText: text, caretAt: text.indexOf('crate') + 1, answers: { 'rocketbrain.desktop.projectItemDialog': async () => ({ action: 'ok', checks: [], scope: 'changes', tab: false }), 'rocketbrain.project.findScopes': () => scopes,
    'rocketbrain.project.findScope': () => ({ files: ['/c/console_1.sql', '/w/report.sql'], lines: { '/c/console_1.sql': [[2, 2]], '/w/report.sql': [[2, 2]] } }) } });
  await host.commands['rocketbrain.sql.findUsages.settings'](); const [, found] = host.calls.find(call => call[0] === 'rocketbrain.desktop.findUsagesWindow');
  assert.equal(found.where, scopes[1].label); assert.deepEqual(found.places.map(place => `${place.uri} ${place.line}`), ['file:///c/console_1.sql 2']);
});

test('without a data source Find Usages reads the files of the project that the editor opens as SQL', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sql-usages-')), names = ['a.pks', 'B.PKB', 'c.vw', 'd.txt', 'e.sql'], text = 'select id from crate;\n'; t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const name of names) fs.writeFileSync(path.join(root, name), text);
  const host = usagesHost({ caretText: text, caretAt: text.indexOf('crate') + 1, isLoose: true, files: names.map(name => path.join(root, name)) }); await host.commands['rocketbrain.sql.findUsages']();
  const { places } = host.calls.find(call => call[0] === 'rocketbrain.desktop.findUsagesWindow')[1]; assert.deepEqual(places.map(place => path.basename(place.uri)).sort(), ['B.PKB', 'a.pks', 'c.vw', 'console_1.sql', 'e.sql', 'loose.sql']);
});

test('Show Usages answers open, the window and the settings, and a place without a name gives the red hint', async () => {
  const text = 'select id, label from crate;\nupdate crate set label = 2;\n';
  let answer = { action: 'open', index: 2 };
  const host = usagesHost({ caretText: text, caretAt: text.indexOf('crate', 30) + 2, answers: { 'rocketbrain.desktop.usagesPopup': () => answer } });
  await host.commands['rocketbrain.sql.showUsages']();
  const request = host.calls.find(call => call[0] === 'rocketbrain.desktop.usagesPopup')[1];
  assert.deepEqual([request.caption, request.name, request.where, request.places.length, request.from.line, request.from.column], ['Table', 'crate', 'Project Files', 3, 2, 10]);
  assert.deepEqual(host.calls.at(-1), ['show', 'file:///w/report.sql', [0, 18, 0, 23]]);
  answer = { action: 'window' }; await host.commands['rocketbrain.sql.showUsages']();
  assert.equal(host.calls.at(-1)[0], 'rocketbrain.desktop.findUsagesWindow');
  assert.equal(await host.commands['rocketbrain.desktop.usagesPopup.text']('file:///w/report.sql'), 'select label from crate;\n-- crate in a comment\n');

  const keyword = usagesHost({ caretText: text, caretAt: 2 });
  await keyword.commands['rocketbrain.sql.findUsages']();
  assert.deepEqual(keyword.calls, [['rocketbrain.desktop.editorHint', { lines: ['Cannot search for usages from this location.', 'Place the caret on the element to find usages for and try again.'] }]]);
});
