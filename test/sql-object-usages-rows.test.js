'use strict';

// Find Usages of the other rows of Database Explorer: schemas, routines, indexes, triggers, foreign keys and data sources, in the consoles and in what the server keeps
// (src/db/sql-usages-vscode.js, src/db/stored-definitions.js, docs/desktop-05480-object-usages.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerSqlUsages } = require('../src/db/sql-usages-vscode');
const { rowWindow, wholeTable } = require('./helpers/row-window');

const FIND = 'rocketbrain.desktop.findUsagesWindow', NOTHING = 'rocketbrain.desktop.findNothing', FORM = 'rocketbrain.desktop.projectItemDialog';
const index = (name, column) => ({ name, unique: false, primaryKey: false, type: 'BTREE', columns: [{ name: column, ordinal: 1, prefixLength: null, collation: 'A' }] });
const entries = () => ({ ...wholeTable('entries', 'id', 'author_id', 'note'), indexes: [index('by_note', 'note')], foreignKeys: [{ name: 'entries_author', referencedSchema: 'shop', referencedTable: 'authors', columns: [{ name: 'author_id', referencedColumn: 'id', ordinal: 1 }] }] });
const schemas = () => ({ shop: [wholeTable('authors', 'id', 'name'), entries(), { name: 'titled', kind: 'view', columns: [{ name: 'id', type: 'int', ordinal: 1 }] }, { name: 'author_name', kind: 'function' }, { name: 'add_entry', kind: 'procedure' }, { name: 'add_two', kind: 'procedure' }, { name: 'entries_bi', kind: 'trigger', table: 'entries' }],
  crm: [wholeTable('authors', 'id'), { name: 'add_entry', kind: 'procedure' }] });
/** What the server keeps: the statement of each object, and the body that information_schema shows. */
const KEPT = {
  'view shop.titled': ['CREATE VIEW `shop`.`titled` AS select `shop`.`author_name`(`shop`.`entries`.`author_id`) AS `id` from `shop`.`entries`', 'select `shop`.`author_name`(`shop`.`entries`.`author_id`) AS `id` from `shop`.`entries`'],
  'function shop.author_name': ['CREATE FUNCTION `author_name`(which int) RETURNS text\nreturn (select name from authors where id = which)', 'return (select name from authors where id = which)'],
  'procedure shop.add_entry': ['CREATE PROCEDURE `add_entry`(a int)\nbegin\n  insert into entries (author_id) values (a);\nend', 'begin\n  insert into entries (author_id) values (a);\nend'],
  'procedure shop.add_two': ['CREATE PROCEDURE `add_two`()\nbegin\n  call add_entry(1); call add_entry(2);\n  select author_name(1);\nend', 'begin\n  call add_entry(1); call add_entry(2);\n  select author_name(1);\nend'],
  'procedure crm.add_entry': ['CREATE PROCEDURE `add_entry`()\nselect 1 from authors', 'select 1 from authors'],
  'trigger shop.entries_bi': ['CREATE TRIGGER `entries_bi` BEFORE INSERT ON `entries` FOR EACH ROW set new.note = author_name(new.author_id)', 'set new.note = author_name(new.author_id)'],
  'table shop.entries': ['CREATE TABLE `entries` (\n  `id` int NOT NULL,\n  `author_id` int,\n  KEY `by_note` (`note`),\n  CONSTRAINT `entries_author` FOREIGN KEY (`author_id`) REFERENCES `authors` (`id`)\n)', '']
};
const FIELDS = { view: ['View', 'Create View'], function: ['Function', 'Create Function'], procedure: ['Procedure', 'Create Procedure'], trigger: ['Trigger', 'SQL Original Statement'], table: ['Table', 'Create Table'] };
/** Answers the questions of stored-definitions.js. `hidden`: objects whose text this account may not see. */
function answerDefinitions(db, asked, hidden) {
  const plain = db._metadataQuery, all = Object.entries(KEPT).map(([key, [text, body]]) => { const [kind, name] = key.split(' '), [schema, own] = name.split('.'); return { key, kind, schema, name: own, text, body }; });
  const kindsIn = sql => /\.VIEWS/u.test(sql) || /TABLE_TYPE = 'VIEW'/u.test(sql) ? ['view'] : /ROUTINE_TYPE = '(\w+)'/u.test(sql) ? [/ROUTINE_TYPE = '(\w+)'/u.exec(sql)[1].toLowerCase()] : /\.ROUTINES/u.test(sql) ? ['procedure', 'function'] : /\.TRIGGERS/u.test(sql) ? ['trigger'] : ['table'];
  db._metadataQuery = async (sql, values) => {
    const show = /^SHOW CREATE (\w+) `(.+)`\.`(.+)`$/u.exec(sql);
    if (show) { const [, kind, schema, name] = show, found = all.find(item => item.key === `${kind.toLowerCase()} ${schema}.${name}`); asked.push(`show ${found.key}`); return { columns: FIELDS[found.kind], rows: [[name, hidden.has(found.key) ? null : found.text]] }; }
    if (/ IN \(\?/u.test(sql)) { const kinds = kindsIn(sql); asked.push(`definitions ${kinds.join(' ')}`); return { rows: all.filter(item => kinds.includes(item.kind) && values.includes(item.schema)).map(item => [item.schema, item.name, hidden.has(item.key) ? null : item.body, item.kind === 'trigger' ? 'entries' : item.kind.toUpperCase()]) }; }
    if (/ LIMIT 2$/u.test(sql)) { const kinds = kindsIn(sql); return { rows: all.filter(item => kinds.includes(item.kind) && item.schema === values[0] && item.name === values[1]).map(item => [item.name]) }; }
    return plain(sql, values);
  };
}

/** `consoles`: { name: [letter of the source, text, schema its session is in] }. */
async function start(t, consoles, { connect = false, hidden = [], scopes } = {}) {
  const shown = [], homes = new Map(), asked = []; let usages, editor;
  const homeOf = uri => homes.get(uri.toString()), window = rowWindow({ servers: Object.fromEntries(['a', 'b'].map(letter => [letter, { shown: ['shop', 'crm'], schemas: schemas() }])), database: {
    consoleSourceOf: uri => homeOf(uri)?.id, describeEditorFile: uri => homeOf(uri) && { profileId: homeOf(uri).id, label: homeOf(uri).id },
    editorSource: uri => homeOf(uri) && { profileId: homeOf(uri).id, ...homeOf(uri).schema && { database: homeOf(uri).schema } } }, register(vscode, own) {
    const textDocuments = Object.entries(consoles).map(([name, [letter, text, schema]]) => {
      const at = `untitled:/${name}`, uri = { scheme: 'untitled', path: `/${name}`, toString: () => at }; homes.set(at, { id: own.ids[letter], schema }); return { uri, languageId: 'sql', isClosed: false, version: 1, getText: () => text };
    });
    Object.assign(vscode.workspace, { textDocuments }); vscode.window.withProgress = (_, work) => work(); editor = vscode; vscode.Uri.parse = text => ({ scheme: text.slice(0, text.indexOf(':')), path: decodeURIComponent(text.slice(text.indexOf(':') + 1).split('?')[0]), toString: () => text });
    const { registerTextDocumentContentProvider } = vscode.workspace; vscode.workspace.registerTextDocumentContentProvider = (scheme, provider) => { if (scheme === 'rocketbrain-usage-source') own.definition = uri => provider.provideTextDocumentContent(uri); return registerTextDocumentContentProvider(scheme, provider); };
    vscode.commands.executeCommand = async (id, ...values) => { shown.push([id, ...values]); return id === 'rocketbrain.project.findScopes' ? scopes : undefined; };
    usages = registerSqlUsages(vscode, { context: { globalState: { get: () => undefined, update: async () => {} } }, database: own.database, live: () => undefined, sources: own.sources });
  } });
  t.after(async () => { usages.dispose(); await window.close(); }); await window.keep('a', 'b');
  if (connect) { await window.sources.connect(window.ids.a); answerDefinitions(window.sources.record(window.ids.a).db, asked, new Set(hidden)); } window.questions('a'); window.questions('b');
  const run = async (command, ...way) => { const row = await window.row(...way); await window.run(command, row); return shown.splice(0); };
  /** What Find Usages of a row shows: the window, or the id of what was shown instead. */
  const search = async (...way) => { const found = await run('rocketbrain.sql.findUsages', ...way); return found.find(([id]) => id === FIND)?.[1] ?? found.find(([id]) => id === NOTHING)?.[1]; };
  /** [title, caption, detail, ...'type: file line'], or the heading of the hint. */
  const find = async (...way) => { const found = await search(...way); return !found?.places ? [found?.heading, ...found?.notes ?? []] : [found.title, found.caption, found.detail, ...found.places.map(({ uri, line, type }) => `${type}: ${decodeURIComponent(uri.split('?')[0]).split('/').slice(-2).join('/').replace(/^untitled:\//u, '')} ${line}`), ...found.notes]; };
  return Object.assign(window, { asked, editor, find, ask: run, search });
}
const text = 'select author_name(1);\ncall add_entry(1); call crm.add_entry();\nselect * from shop.entries force index (by_note);\ndrop trigger entries_bi;\nselect name from authors;\n';

test('a routine, a trigger and an index are found in the consoles of their own source and schema, and nothing connects', async t => {
  const window = await start(t, { a: ['a', text], inCrm: ['a', 'call add_entry();\nselect shop.author_name(1);\n', 'crm'], b: ['b', text] }), off = 'A is not connected, so its views, routines and triggers were not searched.';
  assert.deepEqual(await window.find('A', 'shop', 'routines', 'author_name'), ['shop.author_name in Project Files', 'Routine', 'shop [A]', 'Usage in Database Consoles: a 1', 'Usage in Database Consoles: inCrm 2', off]);
  assert.deepEqual(await window.find('A', 'shop', 'routines', 'add_entry'), ['shop.add_entry in Project Files', 'Routine', 'shop [A]', 'Usage in Database Consoles: a 2', off]);
  assert.deepEqual(await window.find('A', 'crm', 'routines', 'add_entry'), ['crm.add_entry in Project Files', 'Routine', 'crm [A]', 'Usage in Database Consoles: a 2', 'Usage in Database Consoles: inCrm 1', off]);
  assert.deepEqual(await window.find('A', 'shop', 'tables', 'entries', 'triggers', 'entries_bi'), ['shop.entries_bi in Project Files', 'Trigger', 'shop.entries [A]', 'Usage in Database Consoles: a 4', off]);
  assert.deepEqual(await window.find('A', 'shop', 'tables', 'entries', 'indexes', 'by_note'), ['shop.entries.by_note in Project Files', 'Index', 'shop.entries [A]', 'Usage in Database Consoles: a 3', off]);
  assert.deepEqual([window.questions('a'), window.questions('b'), window.sources.front(), window.errors], [[], [], undefined, []]);
});

test('a schema is found where it stands before a name, and a foreign key gives the table it refers to', async t => {
  const window = await start(t, { a: ['a', text] }), off = 'A is not connected, so its views, routines and triggers were not searched.';
  assert.deepEqual(await window.find('A', 'shop'), ['shop in Project Files', 'Schema', 'A [A]', 'Usage in Database Consoles: a 3', off]);
  assert.deepEqual(await window.find('A', 'crm'), ['crm in Project Files', 'Schema', 'A [A]', 'Usage in Database Consoles: a 2', off]);
  assert.deepEqual(await window.find('A', 'shop', 'tables', 'entries', 'foreign keys', 'entries_author'), ['shop.authors in Project Files', 'Table', 'shop [A]', 'Usage in Database Consoles: a 5', off]);
  assert.deepEqual(await window.find('B', 'shop'), ['Usages of shop', off.replace('A', 'B')]);
});

test('a data source has no usages, and its row still has the window of the settings', async t => {
  const window = await start(t, { a: ['a', text] }, { scopes: [{ id: 'project', label: 'Project Files' }] });
  assert.deepEqual(await window.find('A'), ['Usages of A']);
  const form = async (...way) => (await window.ask('rocketbrain.sql.findUsages.settings', ...way)).find(([id]) => id === FORM)?.[1].subject;
  assert.deepEqual([await form('A'), await form('A', 'shop'), await form('A', 'shop', 'routines', 'add_entry')], [{ kind: 'Data source', name: 'A' }, { kind: 'Schema', name: 'shop' }, { kind: 'Routine', name: 'add_entry' }]);
});

test('a connected source is searched too: its routines, triggers and views, and the foreign keys of its tables', async t => {
  const window = await start(t, { a: ['a', text] }, { connect: true });
  assert.deepEqual(await window.find('A', 'shop', 'routines', 'author_name'), ['shop.author_name in Project Files', 'Routine', 'shop [A]', 'Usage in Database Consoles: a 1', 'Usage in Views: view/titled.sql 1', 'Usage in Routines: routine/add_two.sql 4', 'Usage in Triggers: trigger/entries_bi.sql 1']);
  assert.deepEqual(await window.find('A', 'shop', 'routines', 'add_entry'), ['shop.add_entry in Project Files', 'Routine', 'shop [A]', 'Usage in Database Consoles: a 2', 'Usage in Routines: routine/add_two.sql 3', 'Usage in Routines: routine/add_two.sql 3']);
  assert.deepEqual(await window.find('A', 'shop', 'tables', 'entries', 'foreign keys', 'entries_author'), ['shop.authors in Project Files', 'Table', 'shop [A]', 'Usage in Database Consoles: a 5', 'Usage in Routines: routine/author_name.sql 2', 'Usage in Database Schema: table/entries.sql 5']);
  assert.deepEqual((await window.find('A', 'crm', 'tables', 'authors')).slice(3), ['Usage in Routines: routine/add_entry.sql 2'], 'a name alone belongs to the schema of the definition');
  assert.deepEqual((await window.find('A', 'shop')).slice(3), ['Usage in Database Consoles: a 3', ...Array(3).fill('Usage in Views: view/titled.sql 1')]);
});

test('only the definitions that name the target are read whole, and a result opens the definition', async t => {
  const window = await start(t, {}, { connect: true }), found = await window.search('A', 'shop', 'routines', 'add_entry');
  assert.deepEqual(window.asked, ['definitions view', 'definitions procedure function', 'definitions trigger', 'show procedure shop.add_entry', 'show procedure shop.add_two', 'show procedure crm.add_entry']);
  const [{ uri, unit, line, column, endColumn }] = found.places, definition = window.definition({ toString: () => uri });
  assert.equal(decodeURIComponent(uri.split('?')[0]), 'rocketbrain-usage-source:/A/schema/shop/routine/add_two.sql'); assert.deepEqual(unit, { id: 'add_two', title: 'add_two', icon: 'symbol-function' });
  assert.equal(definition.split('\n')[line - 1].slice(column - 1, endColumn - 1), 'add_entry');
});

test('a definition this account may not see is told, and a chosen scope of files does not ask the server', async t => {
  const window = await start(t, { a: ['a', text] }, { connect: true, hidden: ['procedure shop.add_two', 'trigger shop.entries_bi'] });
  assert.deepEqual((await window.find('A', 'shop', 'routines', 'author_name')).slice(3), ['Usage in Database Consoles: a 1', 'Usage in Views: view/titled.sql 1', '2 definitions could not be read with this account.']);
  window.sources.record(window.ids.a).db._metadataQuery = async () => { throw Error('The server went away.'); };
  assert.deepEqual((await window.find('A', 'shop', 'routines', 'author_name')).slice(3), ['Usage in Database Consoles: a 1', 'The views, routines and triggers of A could not be read: The server went away.']);
});
