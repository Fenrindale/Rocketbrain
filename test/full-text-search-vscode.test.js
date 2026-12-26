'use strict';

// Full-text Search from the extension's side: what the window starts with, the statements of its preview, the search over a live data
// source and what goes to the Find tool window. The data source here is a stand-in that answers like LiveConsoleService.

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerFullTextSearch, plainDefinition } = require('../src/db/full-text-search-vscode');

function setup({ rows = {}, selected } = {}) {
  const commands = new Map(), ran = [], stored = new Map(), providers = new Map(), opened = [];
  const vscode = {
    commands: {
      registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      executeCommand: async (id, ...args) => { ran.push([id, ...args]); return commands.get(id)?.(...args) ?? answers[id]?.(...args); },
    },
    window: { activeTextEditor: undefined, withProgress: (_options, work) => work({ report() {} }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }) },
    workspace: { isTrusted: true, registerTextDocumentContentProvider: (scheme, provider) => { providers.set(scheme, provider); return { dispose() {} }; } },
    ProgressLocation: { Notification: 15 },
    Uri: { parse: text => ({ toString: () => text, path: text.replace(/^[a-z-]+:/u, '') }) },
  };
  const answers = {};
  const queries = [], definitions = [];
  const service = {
    metadata: async () => ({ tables: [
      { name: 'shelf', kind: 'table', columns: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'code', type: 'TEXT' }, { name: 'who', type: 'INT' }] },
      { name: 'notes', kind: 'table', columns: [{ name: 'title', type: '' }, { name: 'body', type: '' }] },
    ], views: [{ name: 'shown', kind: 'view', columns: [{ name: 'a', type: 'TEXT' }] }] }),
    openSession: async () => {},
    query: async (sql, options) => {
      queries.push([sql, options.maxRows]);
      if (/sqlite_master WHERE type = 'table'/u.test(sql)) return { rows: [['notes']], rowCount: 1 };
      const table = /FROM (\w+) t/u.exec(sql)?.[1];
      const count = rows[table] ?? 0;
      return { rows: Array.from({ length: count }, () => []), rowCount: count, truncated: false };
    },
  };
  const source = { id: 'file-1', name: 'kept.sqlite', engine: 'sqlite', dialect: 'sqlite', kind: 'sqlite-profile', active: () => true, route: () => ({ file: 'kept.sqlite' }) };
  const live = {
    rows: () => [source], find: id => id === source.id ? source : undefined, ofNode: () => source,
    lend: async (_item, work) => work(service),
    openTable: async (item, object, where) => { opened.push([item.id, object, where]); },
  };
  const root = { kind: 'sqlite-profile', label: 'kept.sqlite', profileId: 'file-1' };
  const database = { selectedDatabaseExplorerItems: () => selected ? [selected(root)] : [root], describeEditorFile: () => undefined };
  const context = { globalState: { get: key => stored.get(key), update: async (key, value) => { stored.set(key, value); } } };
  const made = registerFullTextSearch(vscode, { context, database, live: () => live, definition: async about => { definitions.push(about); return undefined; } });
  return { vscode, commands, ran, stored, providers, opened, answers, queries, definitions, made };
}

test('the window starts with the source chosen in Database Explorer and its tables', async () => {
  const { made } = setup();
  const facts = await made.start();
  assert.equal(facts.text, ''); assert.equal(facts.mode, 'contains'); assert.equal(facts.columns, 'all'); assert.equal(facts.limit, 10);
  assert.deepEqual(facts.chosen, [{ source: 'file-1' }]);
  assert.deepEqual(facts.sources.map(item => [item.name, item.schemas.map(schema => [schema.name, schema.tables.map(table => table.name)])]),
    [['kept.sqlite', [['main', ['sqlite_master', 'shelf']]]]]);
});

test('a table chosen in Database Explorer is all the window shows of its source', async () => {
  const { made } = setup({ selected: root => ({ kind: 'sqlite-object', parent: root, objectTarget: { object: { name: 'shelf', kind: 'table' } } }) });
  const facts = await made.start();
  assert.deepEqual(facts.sources[0].schemas, [{ name: 'main', tables: [{ name: 'shelf', kind: 'table' }] }]);
});

test('the preview holds one statement for each table that is chosen', async () => {
  const { made, commands } = setup();
  const facts = await made.start();
  const shown = await commands.get('rocketbrain.db.fullText.preview')({ token: facts.token, picked: [{ source: 'file-1' }], text: '12', mode: 'contains', columns: 'all', limit: 10 });
  assert.equal(shown.title, 'Preview (kept.sqlite)');
  assert.equal(shown.text.split('\n\n')[0], "SELECT t.*\nFROM sqlite_master t\nWHERE type LIKE '%12%'\nOR name LIKE '%12%'\nOR tbl_name LIKE '%12%'\nOR rootpage = 12\nOR sql LIKE '%12%'\nLIMIT 10;");
  assert.equal(shown.text.split('\n\n')[1], "SELECT t.*\nFROM shelf t\nWHERE id = 12\nOR code LIKE '%12%'\nOR who = 12\nLIMIT 10;");
  assert.equal(shown.text.split('\n\n').length, 3);
  const index = await commands.get('rocketbrain.db.fullText.preview')({ token: facts.token, picked: [{ source: 'file-1' }], text: 'ab', mode: 'contains', columns: 'index', limit: 10 });
  assert.equal(index.text, "SELECT t.*\nFROM notes t\nWHERE title MATCH 'ab'\nOR body MATCH 'ab'\nLIMIT 10;");
});

test('the tables with matches go to the Find tool window, and one of them opens with the search as its filter', async () => {
  const { made, commands, ran, stored, providers, opened, queries, definitions } = setup({ rows: { shelf: 10, notes: 2 } });
  const facts = await made.start();
  const answer = await made.search({ token: facts.token, picked: [{ source: 'file-1' }], text: '12', mode: 'contains', columns: 'all', limit: 10 });
  assert.deepEqual(answer, { found: 2 });
  assert.ok(queries.filter(([sql]) => sql.startsWith('SELECT t.*')).every(([sql, max]) => !sql.endsWith(';') && max === 10));
  assert.deepEqual(stored.get('rocketbrain.db.fullText.last'), { text: '12', mode: 'contains', columns: 'all', limit: 10 });
  const [, usages, newTab] = ran.find(([id]) => id === 'rocketbrain.desktop.findUsagesWindow');
  assert.equal(newTab, false);
  assert.equal(usages.title, "Occurrences of '12'"); assert.equal(usages.name, "Occurrences of '12' in database"); assert.equal(usages.heading, 'Usage in Database Schema');
  assert.equal(usages.again, 'rocketbrain.db.fullText.again'); assert.equal(usages.closed, 'rocketbrain.db.fullText.closed');
  assert.deepEqual(usages.places.map(place => [place.table.source, place.table.schema, place.table.name, place.table.count]), [['kept.sqlite', 'main', 'shelf', '10+'], ['kept.sqlite', 'main', 'notes', '2']]);
  assert.ok(queries.some(([sql]) => sql.startsWith('SELECT t.*\nFROM sqlite_master t')));
  assert.deepEqual(definitions.map(({ id, schema, name }) => [id, schema, name]), [['file-1', 'main', 'shelf'], ['file-1', 'main', 'notes']], 'asked of the source that was searched, whichever is connected by now');
  const text = providers.get('rocketbrain-fulltext').provideTextDocumentContent({ toString: () => usages.places[0].uri });
  assert.match(text, /^-- auto-generated definition\ncreate table shelf\n/u);
  assert.equal(text.split('\n')[usages.places[0].line - 1].slice(usages.places[0].column - 1, usages.places[0].endColumn - 1), 'shelf');
  await commands.get(usages.places[0].table.command)(...usages.places[0].table.args);
  assert.deepEqual(opened, [['file-1', { name: 'shelf', schema: 'main', kind: 'table' }, "id = 12 OR code LIKE '%12%' OR who = 12"]]);
  // Closing the tab forgets the definitions.
  await commands.get('rocketbrain.db.fullText.closed')({ id: usages.id });
  assert.equal(providers.get('rocketbrain-fulltext').provideTextDocumentContent({ toString: () => usages.places[0].uri }), '');
});

test('nothing found shows the hint of the Find tool window, and an empty text is refused', async () => {
  const { made, ran } = setup();
  const facts = await made.start();
  assert.deepEqual(await made.search({ token: facts.token, picked: [{ source: 'file-1' }], text: 'zz', mode: 'contains', columns: 'all', limit: 10 }), { found: 0 });
  const [, hint] = ran.find(([id]) => id === 'rocketbrain.desktop.findNothing');
  assert.deepEqual(hint, { heading: "Occurrences of 'zz'", where: 'Project', options: { command: 'rocketbrain.db.searchRows', args: [{ again: true }] } });
  await assert.rejects(made.search({ token: facts.token, picked: [{ source: 'file-1' }], text: '', mode: 'contains', columns: 'all', limit: 10 }), /Enter the text/u);
  await assert.rejects(made.search({ token: 'old', picked: [], text: 'a', mode: 'contains', columns: 'all', limit: 10 }), /Open Full-text Search again/u);
});

test('the command asks the window and searches what it answers, or nothing after Cancel', async () => {
  const { commands, answers, ran } = setup({ rows: { notes: 1 } });
  answers['rocketbrain.desktop.fullTextSearchWindow'] = facts => ({ token: facts.token, picked: [{ source: 'file-1', schema: 'main', table: 'notes' }], text: 'x', mode: 'startsWith', columns: 'text', limit: 5 });
  assert.deepEqual(await commands.get('rocketbrain.db.searchRows')(), { found: 1 });
  answers['rocketbrain.desktop.fullTextSearchWindow'] = () => undefined;
  assert.equal(await commands.get('rocketbrain.db.searchRows')(), undefined);
  assert.equal(ran.filter(([id]) => id === 'rocketbrain.desktop.fullTextSearchWindow').at(-1)[1].text, 'x');
});

test('a definition from the columns alone, for engines without one of their own', () => {
  assert.equal(plainDefinition({ name: 'items', columns: [{ name: 'id', type: 'integer', primaryKey: true }, { name: 'label', type: 'varchar(20)', nullable: false }] }),
    '-- auto-generated definition\ncreate table items\n(\n    id    integer\n        primary key,\n    label varchar(20) not null\n);\n');
});

test('every Full-Text Search… row of the recorded DataGrip menus opens the window', () => {
  // The installed 0.338.0 showed the row of the data source menu (Tools) dimmed: it had no command.
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../desktop/workbench/rocketbrainTitlebarMenu.ts'), 'utf8'), found = [];
  for (const name of ['datagripMainMenuSpec', 'datagripContextMenuSpec']) {
    const start = source.indexOf(`export const ${name}`), at = source.indexOf('= [', start);
    const walk = (items, where) => { for (const item of items ?? []) if (item && typeof item === 'object') {
      if (item.t === 'Full-Text Search…') found.push([`${where} > ${item.t}`, item.c]);
      walk(item.s, `${where} > ${item.t}`);
    } };
    for (const top of JSON.parse(source.slice(at + 2, source.indexOf('];\n', at) + 1))) walk(top.items, top.title ?? top.place);
  }
  assert.deepEqual(found, [['Run > Full-Text Search…', 'rocketbrain.db.searchRows'], ['database-data-source > Tools > Full-Text Search…', 'rocketbrain.db.searchRows']]);
});
