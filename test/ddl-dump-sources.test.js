'use strict';

// Dump to DDL Data Source for a MySQL or MariaDB source that is not connected and for schemas that Database Explorer does not show, and the files of an earlier dump whose objects are gone
// (docs/desktop-06000-sql-editor.md).

const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const test = require('node:test');
const { createDdlStore, registerDdlSources } = require('../src/db/ddl-sources');
const { EQUAL, actionWindow } = require('./helpers/action-window');

test('a source that is not connected is connected for its dump, and its other schemas are asked for', async t => {
  const servers = structuredClone(EQUAL); servers.a.schemas.archive = servers.a.schemas.shop.slice(0, 1); servers.a.schemas.sys = []; const window = actionWindow({ servers }); t.after(() => window.close());
  // The server of the test answers each question for names with one row, so what counts is which schemas were asked.
  const told = made => made && [made.name, made.schemas, [...new Set(made.objects.map(({ schema }) => schema))]], shown = ['shop', 'shop_test'];
  assert.equal(window.sources.record(window.ids.a).db, undefined);
  window.picks.push('Schemas Shown in Database Explorer'); assert.deepEqual(told(await window.actions.dumpOf(await window.row('A'))), ['A', shown, shown]);
  assert.deepEqual([window.asks.splice(0), Boolean(window.sources.record(window.ids.a).db)], [[{ title: 'Dump to DDL Data Source · Schemas', placeHolder: undefined, labels: ['Schemas Shown in Database Explorer', 'All Schemas'], picked: [] }], true]);
  window.picks.push('All Schemas'); assert.deepEqual(told(await window.actions.dumpOf(await window.row('A'))), ['A', [...shown, 'archive'], [...shown, 'archive']]);
  assert.equal(await window.actions.dumpOf(await window.row('A')), undefined, 'the list was closed');
  // The other source has no more than it shows, so nothing is asked.
  window.asks.length = 0; assert.deepEqual([told(await window.actions.dumpOf(await window.row('B')))[1], window.asks], [['shop', 'shop_test'], []]);
  assert.deepEqual(told(await window.actions.dumpOf(await window.row('B', 'shop_test')))[1], ['shop_test']);
});

/** A DDL data source over one folder, and what its dumps are made of. */
async function desk(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-dump-')), values = new Map(), handlers = new Map(), asked = [], told = [], answers = []; t.after(() => fs.rm(root, { recursive: true, force: true })); let made;
  const vscode = { ProgressLocation: {}, Uri: { file: fsPath => ({ fsPath }) }, RelativePattern: class {}, TreeItem: class {}, TreeItemCollapsibleState: {}, ThemeIcon: class {},
    workspace: { isTrusted: true, createFileSystemWatcher: () => ({ onDidCreate() {}, onDidChange() {}, onDidDelete() {}, dispose() {} }), fs: { delete: async (uri, options) => { assert.deepEqual(options, { useTrash: true }); await fs.rm(uri.fsPath); } } },
    window: { withProgress: (_, run) => run({ report() {} }, {}), showQuickPick: async items => items[0], showInformationMessage: async text => { told.push(text); }, showErrorMessage: async text => { told.push(`! ${text}`); }, showWarningMessage: async (text, { detail }, ...buttons) => { asked.push([text.replace(root, 'ROOT'), detail, buttons]); return answers.shift(); } },
    commands: { registerCommand: (id, run) => { handlers.set(id, run); return { dispose() {} }; } } };
  const state = { get: key => values.get(key), update: async (key, value) => { values.set(key, structuredClone(value)); } }; await createDdlStore(state).save([{ id: 'made', name: 'saved', files: [root], dialect: 'SQLite', origin: 'db' }]);
  const ddl = registerDdlSources(vscode, { state, refresh() {} }); t.after(() => ddl.dispose()); ddl.attachObjects(async () => made);
  const files = async () => (await fs.readdir(root, { recursive: true })).filter(name => name.endsWith('.sql')).map(name => name.replaceAll('\\', '/')).sort();
  return { root, asked, told, answers, files, ddl, values,
    /** objects: 'schema.name' of the tables, or [schema.name, text] of the views, whose text can be null. */
    dump: async (objects, more = { schemas: ['main'] }) => { made = { id: 'db', name: 'books', ...more, objects: objects.map(one => { const [name, text] = [one].flat(), [schema, own] = name.split('.'); return { schema, name: own, kind: text === undefined ? 'table' : 'view', write: () => text === null ? undefined : text ?? `create table ${own} (id int);` }; }) }; return (await handlers.get('rocketbrain.db.ddl.dump')({})).state; } };
}

test('a dump offers to remove the files of what is gone, which an earlier one wrote', async t => {
  const { root, asked, told, answers, files, dump } = await desk(t), gone = (count, detail) => [`${count} file${count === 1 ? '' : 's'} in ROOT ${count === 1 ? 'belongs' : 'belong'} to nothing that this dump writes.`, detail, ['Move to Recycle Bin', 'Keep']];
  await fs.mkdir(path.join(root, 'main')); await fs.writeFile(path.join(root, 'main', 'mine.sql'), 'create table mine (id int);\n');
  assert.equal(await dump(['main.a', 'main.b', 'main.c', 'main.d', 'other.e'], { schemas: ['main', 'other'] }), 'written'); assert.deepEqual(asked, []);
  // c was changed by the user since, and other is not part of this dump.
  await fs.writeFile(path.join(root, 'main', 'c.sql'), 'create table c (id int, mine int);\n'); told.length = 0;
  assert.equal(await dump(['main.a']), 'cancelled'); assert.deepEqual(asked.splice(0), [gone(2, 'main/b.sql\nmain/d.sql')]); assert.deepEqual(await files(), ['main/a.sql', 'main/b.sql', 'main/c.sql', 'main/d.sql', 'main/mine.sql', 'other/e.sql']);
  answers.push('Move to Recycle Bin'); assert.equal(await dump(['main.a']), 'written'); assert.deepEqual([asked.splice(0).length, await files()], [1, ['main/a.sql', 'main/c.sql', 'main/mine.sql', 'other/e.sql']]); assert.match(told.at(-1), /^1 file of books is in .*\. 2 files went to the recycle bin\.$/u);
  // The files of the other schema are still known.
  answers.push('Keep'); assert.equal(await dump([['main.a']], { schemas: ['main', 'other'] }), 'written'); assert.deepEqual([asked.splice(0), await files()], [[gone(1, 'other/e.sql')], ['main/a.sql', 'main/c.sql', 'main/mine.sql', 'other/e.sql']]);
  assert.equal(await dump(['main.a'], { schemas: ['main', 'other'] }), 'written'); assert.deepEqual(asked, [], 'a file that was kept is not asked for again');
});

test('a dump of one table, and one in which a view has no text, leave the other files alone', async t => {
  const { asked, files, dump } = await desk(t); await dump(['main.a', ['main.v', 'create view v as select 1;']]);
  await dump(['main.a'], {}); await dump(['main.a', ['main.v', null]]); assert.deepEqual([asked, await files()], [[], ['main/a.sql', 'main/v.sql']]);
});

test('another layout offers to remove the files of the one before', async t => {
  const { asked, answers, files, ddl, dump } = await desk(t); await dump(['main.a', 'main.b']); const [source] = ddl.store.list(); await ddl.store.save([{ ...source, layout: { ...source.layout, files: 'order' } }]);
  answers.push('Move to Recycle Bin'); await dump(['main.a', 'main.b']); assert.deepEqual([asked.length, asked[0]?.[1], await files()], [1, 'main/a.sql\nmain/b.sql', ['001-a.sql', '002-b.sql']]);
});
