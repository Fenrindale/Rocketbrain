'use strict';

// Find Usages of a row below a MySQL or MariaDB source without a connection (src/db/sql-usages-vscode.js). Two sources have the same tables in the same
// schemas, and what a console means with a name alone depends on the schema its session is in.

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerSqlUsages } = require('../src/db/sql-usages-vscode');
const { rowWindow } = require('./helpers/row-window');

const FIND = 'rocketbrain.desktop.findUsagesWindow', NOTHING = 'rocketbrain.desktop.findNothing';

/** `consoles`: { name: [letter of the source, text, schema its session is in] }. */
async function start(t, consoles) {
  const shown = [], homes = new Map(); let usages;
  const homeOf = uri => homes.get(uri.toString()), window = rowWindow({ database: {
    consoleSourceOf: uri => homeOf(uri)?.id, describeEditorFile: uri => homeOf(uri) && { profileId: homeOf(uri).id, label: homeOf(uri).id },
    editorSource: uri => homeOf(uri) && { profileId: homeOf(uri).id, ...homeOf(uri).schema && { database: homeOf(uri).schema } } }, register(vscode, own) {
    const textDocuments = Object.entries(consoles).map(([name, [letter, text, schema]]) => {
      const at = `untitled:/${name}`, uri = { scheme: 'untitled', path: `/${name}`, toString: () => at }; homes.set(at, { id: own.ids[letter], schema }); return { uri, languageId: 'sql', isClosed: false, version: 1, getText: () => text };
    });
    Object.assign(vscode.workspace, { textDocuments }); vscode.window.withProgress = (_, work) => work();
    vscode.commands.executeCommand = async (id, ...values) => { shown.push([id, ...values]); };
    usages = registerSqlUsages(vscode, { context: { globalState: { get: () => undefined, update: async () => {} } }, database: own.database, live: () => undefined, sources: own.sources });
  } });
  t.after(async () => { usages.dispose(); await window.close(); }); await window.keep('a', 'b'); window.questions('a'); window.questions('b');
  /** What Find Usages of a row shows: [title, detail, ...'console line'], or the name of the hint. */
  const find = async (...way) => {
    await window.run('rocketbrain.sql.findUsages', await window.row(...way)); const found = shown.splice(0);
    const places = found.find(([id]) => id === FIND)?.[1]; return places ? [places.title, places.detail, ...places.places.map(({ uri, line }) => `${uri.slice(uri.lastIndexOf('/') + 1)} ${line}`)] : found.map(([id]) => id);
  };
  return Object.assign(window, { find });
}

test('a table of each shown schema has the usages of its own source and schema, and nothing is connected for them', async t => {
  const window = await start(t, { a: ['a', 'select * from orders;\nselect * from crm.orders;\nselect * from shop.orders;\n'], inCrm: ['a', 'select * from orders;\nselect * from shop.orders;\n', 'crm'], b: ['b', 'select * from crm.orders;\n'] });
  assert.deepEqual(await window.find('A', 'shop', 'tables', 'orders'), ['shop.orders in Project Files', 'shop [A]', 'a 1', 'a 3', 'inCrm 2']);
  assert.deepEqual(await window.find('A', 'crm', 'tables', 'orders'), ['crm.orders in Project Files', 'crm [A]', 'a 2', 'inCrm 1']);
  assert.deepEqual(await window.find('B', 'crm', 'tables', 'orders'), ['crm.orders in Project Files', 'crm [B]', 'b 1']);
  assert.deepEqual(await window.find('B', 'shop', 'tables', 'orders'), [NOTHING]);
  assert.deepEqual([window.questions('a'), window.questions('b'), window.sources.front(), window.errors], [[], [], undefined, []]);
});

test('a column is looked for in its own table only', async t => {
  const window = await start(t, { a: ['a', 'select note from orders;\nselect note from crm.orders;\nselect a_shop from orders;\n'] });
  assert.deepEqual(await window.find('A', 'crm', 'tables', 'orders', 'columns', 'note'), ['crm.orders.note in Project Files', 'crm.orders [A]', 'a 2']);
  assert.deepEqual(await window.find('A', 'shop', 'tables', 'orders', 'columns', 'note'), ['shop.orders.note in Project Files', 'shop.orders [A]', 'a 1']);
});

test('a source that is connected in front changes nothing for the rows of the other one', async t => {
  const window = await start(t, { a: ['a', 'select * from orders;\n'], b: ['b', 'select * from orders;\nselect 1;\nselect * from orders;\n'] }); await window.sources.connect(window.ids.b);
  assert.deepEqual(await window.find('A', 'shop', 'tables', 'orders'), ['shop.orders in Project Files', 'shop [A]', 'a 1']);
  assert.deepEqual(await window.find('B', 'shop', 'tables', 'orders'), ['shop.orders in Project Files', 'shop [B]', 'b 1', 'b 3']); assert.equal(window.sources.front().id, window.ids.b);
});
