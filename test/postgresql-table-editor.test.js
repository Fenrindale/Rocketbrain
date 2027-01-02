'use strict';

// The Create and Modify windows with the fields of PostgreSQL (docs/desktop-05680-postgresql-tables.md) in a browser, and the way to them from a row and from a console.
const assert = require('node:assert/strict');
const test = require('node:test');
const { openTableEditor: open, runtime } = require('./helpers/table-editor-page');
const { namesOf } = require('../src/db/tree-objects');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');

const COLUMN = { comment: '', type: 'integer', notNull: false, expression: '', generated: '', storage: '', collation: '', counted: false, start: '', min: '', max: '', step: '', cache: '', cycled: false };
const PART = { comment: '', deferrable: false, deferred: false, notEnforced: false, notValidated: false }, lists = { type: ['size_kind'], role: ['me', 'reader'], space: ['pg_default', 'fast'], method: ['btree', 'gin'], access: ['heap'] };
const book = () => ({ family: 'postgresql', dialect: 'postgresql', table: { name: 'book', comment: '', persistence: 'permanent', partitionExpression: '', partitionKey: '', options: '', access: 'heap', tablespace: '', owner: 'me' }, triggers: [],
  columns: [{ ...COLUMN, id: 'c1', name: 'id', type: 'bigint', notNull: true, counted: true, generated: 'always', sequence: 'public.book_id_seq', start: '1', min: '1', max: '9223372036854775807', step: '1', cache: '1' }, { ...COLUMN, id: 'c2', name: 'shelf_id' }, { ...COLUMN, id: 'c3', name: 'title', type: 'text' }],
  keys: [{ ...PART, id: 'k0', name: 'book_pkey', primary: true, columns: [{ column: 'c1', order: '' }], include: [], period: false, nullsNotDistinct: false, options: '', tablespace: '', index: 'book_pkey' }, { ...PART, id: 'k1', name: 'apart', primary: false, columns: [{ column: 'c2', order: '' }], include: [], period: false, nullsNotDistinct: false, options: '', tablespace: '', index: 'apart', exclusion: 'EXCLUDE USING gist (shelf_id WITH =)' }],
  foreignKeys: [{ ...PART, id: 'f0', name: 'book_shelf', schema: 'public', table: 'shelf', columns: [{ column: 'c2', target: 'id' }], onDelete: 'no action', onUpdate: 'no action', match: 'simple', period: false, setColumns: [] }],
  indexes: [{ id: 'i0', name: 'book_title', comment: '', unique: false, nullsNotDistinct: false, columns: [{ column: 'c3', order: '' }], include: [{ column: 'c2' }], where: '', method: 'btree', tablespace: '', options: '' }], checks: [{ ...PART, id: 'h0', name: 'book_ck', predicate: 'id > 0', noInherit: false, uses: ['c1'] }] });
const tables = [{ name: 'book', key: ['id'], columns: ['id', 'shelf_id', 'title'] }, { name: 'shelf', key: ['id'], columns: ['id', 'label'] }];
const pg = more => ({ family: 'jdbc', id: 'pg', name: 'Library', names: namesOf({ family: 'jdbc', dialect: 'postgresql', current: 'public' }), assertCurrent() {}, tableModel: async ({ name }) => ({ tables, lists, dialect: 'postgresql', facts: {}, model: name && book() }), ...more });
const labels = dialog => dialog.locator('.rb-te-page :is(.rb-te-label, .rb-dialog-choice-label)').allTextContents();

test('Modify has the fields of PostgreSQL and writes what changes them', { skip: runtime.skip }, async t => {
  const { page, dialog, editor, source, row, field, shows, shot, ran } = await open(t);
  const done = editor.open(source(pg()), { schema: 'public', name: 'book', target: { kind: 'column', name: 'title', table: 'book' } });
  await dialog.waitFor();
  assert.equal(await dialog.locator('.rb-te-chip').textContent(), 'title');
  const press = name => dialog.locator('.rb-te-left').getByRole('button', { name, exact: true }).click();
  await row('book').click();
  assert.deepEqual(await labels(dialog), ['Name', 'Comment', 'Persistence', 'With OIDs', 'Partition Expression', 'Partition Key', 'Options', 'Access Method', 'Tablespace', 'Owner']);
  assert.deepEqual([await field('Partition Key').isDisabled(), await field('With OIDs').isDisabled(), await field('Persistence').locator('option').allTextContents()], [true, true, ['PERSISTENT', 'UNLOGGED', 'TEMPORARY']]);
  assert.equal(await dialog.locator('.rb-te-left .rb-gitw-row', { hasText: 'triggers' }).count(), 0); await shot('pg-table');

  // A column that counts shows how it does, any other one has these fields off.
  await row('idbigint').click();
  assert.deepEqual(await labels(dialog), ['Name', 'Comment', 'Data Type', 'Not Null', 'Default Expression', 'Generated Always As', 'Storage', 'Identity', 'Min', 'Max', 'Step', 'Cache Size', 'Cycled']);
  assert.deepEqual([await field('Generated Always As').inputValue(), await field('Identity').isChecked(), await field('Step').inputValue()], ['always', true, '1']); await shot('pg-column');
  await field('Step').fill('5'); await shows('alter table book\n    alter column id set increment by 5;');
  await field('Step').fill('1'); await shows('');
  await row('shelf_id').click(); assert.deepEqual([await field('Min').isDisabled(), await field('Cycled').isDisabled()], [true, true]);
  await field('Generated Always As').selectOption('by default'); assert.deepEqual([await field('Identity').isChecked(), await field('Not Null').isChecked(), await field('Min').isDisabled()], [true, true, false]);
  await shows('alter table book\n    alter column shelf_id set not null;\n\nalter table book\n    alter column shelf_id add generated by default as identity;');
  await field('Identity').uncheck(); assert.equal(await field('Generated Always As').inputValue(), ''); await field('Not Null').uncheck(); await shows('');
  // Its name goes with it into what is included in an index.
  await field('Name').fill('Shelf'); await row('indexes').dblclick(); await row('book_title').click(); assert.equal(await field('Include Columns').inputValue(), 'Shelf');
  assert.deepEqual(await labels(dialog), ['Name', 'Comment', 'Unique', 'Nulls Not Distinct', 'Columns', 'Column Name', 'Order', 'Collation', 'Operator Class', 'Condition', 'Include Columns', 'Access Method', 'Tablespace', 'Options']);
  await field('Include Columns').fill('Shelf, "id"'); await field('Condition').fill('id > 5'); await shot('pg-index');
  await shows('drop index book_title;\n\nalter table book\n    rename column shelf_id to "Shelf";\n\ncreate index book_title\n    on book (title)\n    include ("Shelf", id)\n    where id > 5;'.replace(/^(drop[^]*?;)\n\n(alter[^]*?;)/u, '$2\n\n$1'));
  await field('Include Columns').fill('Shelf'); await field('Condition').fill('');

  // The index of a key can only be read, and an exclusion keeps all but its name and its comment.
  await dialog.locator('.rb-te-left .rb-gitw-row', { hasText: 'book_pkey(id) UNIQUE' }).click(); assert.deepEqual([await field('Name').isDisabled(), await field('Access Method').inputValue(), await field('Condition').isDisabled()], [true, 'btree', true]);
  await row('keys').dblclick(); await row('apart').click(); assert.deepEqual([await field('Primary').isDisabled(), await field('Name').isDisabled(), await field('Comment').isDisabled(), await field('Exclude').inputValue()], [true, false, false, 'EXCLUDE USING gist (shelf_id WITH =)']);
  await row('book_pkey').click(); assert.deepEqual(await labels(dialog), ['Name', 'Comment', 'Primary', 'Deferrable', 'Defined With Period', 'Initially Deferred', 'Not Enforced', 'Not Validated', 'Columns', 'Column Name', 'Exclude operator']);
  await field('Initially Deferred').check(); assert.equal(await field('Deferrable').isChecked(), true); await shot('pg-key');
  await shows('alter table book\n    rename column shelf_id to "Shelf";\n\nalter table book\n    drop constraint book_pkey;\n\nalter table book\n    add constraint book_pkey\n        primary key (id) deferrable initially deferred;');
  await field('Deferrable').uncheck(); assert.equal(await field('Initially Deferred').isChecked(), false);
  await row('foreign keys').dblclick(); await row('book_shelf').click();
  assert.deepEqual(await labels(dialog), ['Name', 'Comment', 'Target Table', 'Columns', 'Column Name', 'Target Name', 'Deferrable', 'Defined With Period', 'Initially Deferred', 'Not Enforced', 'Not Validated', 'On Delete', 'On Update', 'Match Type']); await shot('pg-foreign-key');
  await row('checks').dblclick(); await row('book_ck').click(); assert.deepEqual(await labels(dialog), ['Name', 'Comment', 'Deferrable', 'Initially Deferred', 'No Inherit', 'Not Enforced', 'Not Validated', 'Predicate']); await shot('pg-check');

  // New parts, with the names DataGrip gives them.
  await row('keys').click(); await press('New'); assert.equal(await field('Name').inputValue(), 'book_pk');
  await dialog.locator('.rb-te-columns').getByRole('button', { name: 'Add' }).click(); await field('Column Name').selectOption({ label: 'title' });
  await row('columns').click(); await press('New'); assert.deepEqual([await field('Name').inputValue(), await field('Data Type').inputValue()], ['column_name', 'integer']);
  await shows('alter table book\n    rename column shelf_id to "Shelf";\n\nalter table book\n    add column_name integer;\n\nalter table book\n    add constraint book_pk\n        unique (title);');
  await dialog.getByRole('button', { name: 'OK' }).click(); assert.deepEqual(await done, { state: 'applied' });
  assert.deepEqual([ran[0].length, ran[0][0], ran[0].at(-1)], [5, 'begin;', 'commit;']); await dialog.waitFor({ state: 'detached' });
  assert.equal(await page.locator('.rb-te-window').count(), 0);
});

test('Create writes a table of PostgreSQL, and a statement that fails leaves the window open with nothing done', { skip: runtime.skip }, async t => {
  let fails = true;
  const { dialog, editor, source, field, shows, shot, consoles } = await open(t, { run: async list => fails ? { completed: 1, attempted: true, failure: Error('ERROR: type "nothing" does not exist') } : { completed: list.length, attempted: true } });
  const done = editor.open(source(pg()), { schema: 'depot' });
  await dialog.waitFor(); assert.deepEqual([await dialog.locator('.rb-dialog-title').textContent(), await field('Partition Key').isDisabled(), await field('Partition Expression').isDisabled()], ['Create', false, true]);
  await shows('create table depot.table_name\n(\n);'); await field('Name').fill('pen'); await field('Comment').fill('to write with'); await field('Owner').fill('reader');
  await dialog.locator('.rb-te-left').getByRole('button', { name: 'New', exact: true }).click(); await dialog.page().getByRole('menuitem', { name: 'Column', exact: true }).click();
  await field('Name').fill('id'); await field('Identity').check(); assert.equal(await field('Not Null').isChecked(), true); await shot('pg-create');
  await shows("create table depot.pen\n(\n    id serial\n);\n\ncomment on table depot.pen is 'to write with';\n\nalter table depot.pen\n    owner to reader;");
  await dialog.getByRole('button', { name: 'OK' }).click(); await dialog.getByText('type "nothing" does not exist').waitFor();
  assert.deepEqual(consoles, []); fails = false; await dialog.getByRole('button', { name: 'OK' }).click(); assert.deepEqual(await done, { state: 'applied' });
});

test('the window of a view has a check option, that of a materialized view options and a tablespace', { skip: runtime.skip }, async t => {
  const { dialog, editor, source, field, shows, shot } = await open(t), columns = [{ id: 'c1', name: 'id' }];
  const base = { comment: '', owner: 'me', options: '', checkOption: '', columns }, models = { cheap: { ...base, name: 'cheap', materialized: false, source: 'SELECT id FROM book' }, counts: { ...base, name: 'counts', materialized: true, filled: true, tablespace: '', access: 'heap', source: 'SELECT id FROM book', indexes: [], rights: [['SELECT', 'reader', false]] } };
  const from = source(pg({ viewModel: async ({ name }) => ({ lists, model: name && structuredClone(models[name]) }) })), captions = () => dialog.locator('.rb-te-view .rb-te-label').allTextContents(), leave = async () => { await dialog.getByRole('button', { name: 'Cancel' }).click(); const lose = dialog.page().getByRole('alertdialog'); if (await lose.count()) await lose.getByRole('button', { name: 'OK' }).click(); await dialog.waitFor({ state: 'detached' }); };
  let done = editor.openView(from, { schema: 'public', name: 'cheap' }); await dialog.waitFor();
  assert.deepEqual([await dialog.locator('.rb-dialog-title').textContent(), await captions()], ['Modify public [Library]', ['Name', 'Comment', 'Check Option', 'Owner', 'Source Text']]);
  await field('Check Option').selectOption('local'); await field('Name').fill('low'); await shows('alter table cheap\n    rename to low;\n\nalter view low\n    set (check_option = local);'); await shot('pg-view');
  await dialog.getByRole('button', { name: 'OK' }).click(); assert.deepEqual(await done, { state: 'applied' }); await dialog.waitFor({ state: 'detached' });

  done = editor.openView(from, { schema: 'public', name: 'counts' }); await dialog.waitFor(); assert.deepEqual(await captions(), ['Name', 'Comment', 'Options', 'Tablespace', 'Owner', 'Source Text']);
  await field('Source Text').fill('select 1 as id'); await shows('drop materialized view counts;\n\ncreate materialized view counts as\nselect 1 as id;\n\ngrant select on counts to reader;'); await leave(); await done;
  done = editor.openView(from, { schema: 'public', materialized: true }); await dialog.waitFor(); assert.equal(await field('Name').inputValue(), 'materialized_view_name'); await shows('create materialized view materialized_view_name as\nselect * from my_table;'); await leave(); await done;
});

test('a row and a console of PostgreSQL lead to the windows, those of another engine tell that they do not', async () => {
  const ran = [], asked = [], item = { id: 'pg', name: 'Library', engine: 'postgresql', dialect: 'postgresql', database: 'public', readOnly: false }, other = { ...item, id: 'fb', name: 'Bird', engine: 'firebird', dialect: 'firebird' }, locked = { ...item, id: 'ro', readOnly: true }, all = [item, other, locked];
  const vscode = { workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, usual) => usual }) }, window: { showErrorMessage: async () => undefined }, commands: { executeCommand: async (command, request) => { ran.push([command, request]); return undefined; } } };
  // The server knows no object: what is looked at here is which one it is asked for.
  const service = { consoleQueryLimits: {}, openSession: async (_id, options) => { asked.push(options); }, closeSession: async () => {}, query: async sql => { asked.push(sql); return { rows: /server_version_num/u.test(sql) ? [['180000']] : [] }; } };
  const files = { 'file:///pg.sql': item, 'file:///fb.sql': other, 'file:///ro.sql': locked };
  const liveConsoles = { ofNode: row => all.find(({ id }) => id === row.source), find: id => all.find(one => one.id === id), ofFile: uri => files[uri], lend: async (_item, work) => work(service) };
  const actions = createTreeObjects(vscode, { database: { databaseExplorerChildren: async () => [], describeEditorFile: () => undefined }, objectSources: {}, dbConnections: { liveConsoles } });
  const rows = source => { const top = { kind: 'postgresql-profile', source }, schema = { kind: 'source-schema', label: 'depot', schemaName: 'depot', parent: top, source }; return { schema, table: { kind: 'postgresql-object', source, objectTarget: { object: { name: 'pen', kind: 'TABLE', schema: 'depot' } }, parent: { kind: 'source-folder', objectKind: 'table', parent: schema, source } }, view: { kind: 'postgresql-object', source, objectTarget: { object: { name: 'inks', kind: 'MATERIALIZED VIEW', schema: 'depot' } }, parent: { kind: 'source-folder', objectKind: 'view', parent: schema, source } } }; };
  const { schema, table, view } = rows('pg');
  assert.deepEqual(await actions.newTable(schema), { state: 'cancelled' });
  let [command, request] = ran.at(-1); assert.deepEqual([command, request.title, request.family, request.place, request.model], ['rocketbrain.desktop.tableEditor', 'Create', 'postgresql', 'depot [Library]', undefined]);
  assert.deepEqual(asked.filter(one => typeof one === 'object'), [{ readOnly: true }]); assert.ok(asked.some(sql => typeof sql === 'string' && sql.includes("n.nspname::text = 'depot'")));
  await actions.newMaterializedView(schema); [command, request] = ran.at(-1); assert.deepEqual([command, request.family, request.materialized, request.name], ['rocketbrain.desktop.viewEditor', 'postgresql', true, 'materialized_view_name']);
  await actions.newView(table); assert.deepEqual([ran.at(-1)[1].materialized, ran.at(-1)[1].name], [false, 'view_name']);
  await assert.rejects(actions.modify(table), /pen is no longer there/u); await assert.rejects(actions.modify(view), /inks is no longer there/u); await assert.rejects(actions.newIndex(view), /Select a table/u);
  await assert.rejects(actions.newTable(rows('fb').schema), /MySQL, MariaDB, PostgreSQL and SQLite/u);

  // The same from a console, where a name without a schema is one of the schema the source works in.
  const read = []; liveConsoles.refresh = async one => { read.push(one.id); }; await actions.refreshNamed({ uri: 'file:///pg.sql' }); assert.deepEqual(read, ['pg'], 'Refresh schema reads the source of the console again'); await actions.newNamed({ uri: 'file:///pg.sql', kind: 'table', name: 'nib' }); assert.equal(ran.at(-1)[1].newName, 'nib');
  assert.deepEqual(await actions.newNamed({ uri: 'file:///pg.sql', kind: 'table' }), { state: 'cancelled' }); assert.equal(ran.at(-1)[1].place, 'public [Library]');
  await assert.rejects(actions.modifyNamed({ uri: 'file:///pg.sql', table: 'pen', column: 'id' }), /pen is no longer there/u); await assert.rejects(actions.newNamed({ uri: 'file:///pg.sql', table: 'pen', kind: 'index' }), /pen is no longer there/u);
  await assert.rejects(actions.modifyNamed({ uri: 'file:///fb.sql', table: 'pen' }), /MySQL, MariaDB, PostgreSQL and SQLite/u); await assert.rejects(actions.modifyNamed({ uri: 'file:///ro.sql', table: 'pen' }), /read only/u);
  // A new name is a word of every engine that has one.
  const preview = async (uri, target) => { let text; vscode.commands.executeCommand = async (id, { preview: _preview, ...shown }) => { if (id === 'rocketbrain.desktop.renameObject') text = [shown.kind, shown.name, actions.renamePreview('other')]; return undefined; }; await actions.renameNamed({ uri, ...target }); return text; };
  assert.deepEqual(await preview('file:///pg.sql', { table: 'pen', column: 'ink' }), ['column', 'ink', { text: 'alter table pen\n    rename column ink to other;' }]);
  assert.deepEqual(await preview('file:///pg.sql', { schema: 'depot', table: 'inks', view: true }), ['view', 'inks', { text: 'alter table depot.inks\n    rename to other;' }]);
  assert.deepEqual(await preview('file:///fb.sql', { table: 'pen', column: 'ink' }), ['column', 'ink', { text: 'alter table "pen"\n    alter column "ink" to "other";' }]);
  await assert.rejects(actions.renameNamed({ uri: 'file:///fb.sql', table: 'pen' }), /cannot rename a table/u); await assert.rejects(actions.renameNamed({ uri: 'file:///ro.sql', table: 'pen' }), /read only/u);
});
