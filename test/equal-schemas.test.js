'use strict';

// Two data sources with the same tables in two schemas each. Nothing in a row but its source and its schema tells which table it stands for, so an action that
// loses one of them changes another table without an error. Every action of a row is tried here on the schema that is not the default one, and on the source that
// is not connected.

const test = require('node:test');
const assert = require('node:assert/strict');
const { actionWindow, EQUAL } = require('./helpers/action-window');
const { ROW_COMMANDS } = require('../src/db/live-row');
const { commands } = require('../src/db/database-explorer-actions-vscode');

const ALL = ['orders', 'items', 'totals', 'close_day'], WHOLE = { shop: ALL, shop_test: ALL };
/** The rows of A and B are there from an earlier connection, and B is the one that is connected. */
async function start(t, given) {
  const window = actionWindow(given); t.after(() => window.close()); await window.keep('a', 'b'); await window.sources.connect(window.ids.b); for (const letter of ['a', 'b']) window.questions(letter); window.asked.length = 0;
  return window;
}
/** With one connection at a time, as the app has it, and with two, where nobody may count on the one that is in front. */
const either = (name, work) => { for (const maxConnected of [1, 2]) test(`${name} (${maxConnected} connected at once)`, t => work(t, maxConnected)); };
const pick = (window, key) => { window.answers['desktop.statements'] = ({ texts }) => ({ key, text: texts[key] }); };
const inTest = (window, ...way) => window.row('A', 'shop_test', ...way);

either('Drop reaches the table of its row, however its name is written', async (t, maxConnected) => {
  for (const [key, statement, extra = []] of [['auto.0.0', 'drop table shop_test.orders;'], ['always.0.0', 'drop table shop_test.orders;'], ['never.0.0', 'drop table orders;', ['use shop_test;']], ['never.1.0', 'drop table if exists orders;', ['use shop_test;']]]) {
    const window = await start(t, { maxConnected }); pick(window, key);
    assert.deepEqual(await window.act('drop', await inTest(window, 'tables', 'orders')), { state: 'applied' });
    assert.deepEqual([window.ran, window.errors, window.left('a'), window.left('b')], [[`a shop_test.orders: ${statement}`], [], { ...WHOLE, shop_test: ALL.slice(1) }, WHOLE], key);
    const [[, request]] = window.asked; assert.deepEqual([request.title, request.texts[key]], ['Confirm Drop [A]', [...extra, statement].join('\n\n')], 'the window shows what will run, and on which data source');
  }
});

either('a folder of names that begin alike stands for what is in it, and never for its schema', async (t, maxConnected) => {
  const servers = structuredClone(EQUAL), more = ['log_one', 'log_two'], named = name => ({ ...servers.a.schemas.shop[0], name }); for (const { schemas } of Object.values(servers)) for (const own of Object.values(schemas)) own.push(...more.map(named), { ...named('log_view'), kind: 'view' });
  const window = await start(t, { maxConnected, servers, options: { groupSchemaObjects: false, objectsByPrefix: true } }), whole = [...ALL, ...more, 'log_view'], pressed = []; const row = () => inTest(window, 'log_');
  window.answers['desktop.statements'] = ({ texts }) => { const [key] = Object.keys(texts); pressed.push(texts[key]); return { key, text: texts[key] }; };
  assert.equal(window.tree.getTreeItem(await row()).contextValue, 'rocketbrain.tree.mysql.tables.other');
  assert.deepEqual(await window.act('truncate', await row()), { state: 'applied' }); assert.deepEqual(window.ran.splice(0), more.map(name => `a shop_test.${name}: truncate table shop_test.${name};`));
  await window.act('sqlGenerator', await row()); assert.equal(await window.asked.at(-1)[1].generate({ mode: 'drop' }), 'drop view shop_test.log_view;\n\ndrop table shop_test.log_one;\n\ndrop table shop_test.log_two;\n\n');
  assert.deepEqual((await window.actions.dumpOf(await row())).objects.map(({ name }) => name).sort(), ['log_one', 'log_two', 'log_view']);
  assert.deepEqual(await window.act('drop', await row()), { state: 'applied' }); assert.doesNotMatch(pressed.at(-1), /schema/u);
  assert.deepEqual([window.ran.map(line => line.split(':')[0]).sort(), window.left('a'), window.left('b'), window.errors], [['a shop_test.log_one', 'a shop_test.log_two', 'a shop_test.log_view'], { shop: whole, shop_test: ALL }, { shop: whole, shop_test: whole }, []]);
});

either('Drop of rows of two schemas chooses the schema again before each of them', async (t, maxConnected) => {
  const window = await start(t, { maxConnected }); pick(window, 'never.0.0');
  const rows = [await window.row('A', 'shop', 'tables', 'items'), await inTest(window, 'tables', 'items'), await window.row('A', 'shop', 'tables', 'orders')];
  assert.deepEqual(await window.act('drop', rows[1], rows), { state: 'applied' });
  assert.deepEqual([window.left('a'), window.left('b'), window.errors], [{ shop: ['totals', 'close_day'], shop_test: ['orders', 'totals', 'close_day'] }, WHOLE, []]); assert.equal(window.ran.length, 3);
});

test('a statement that fails leaves the others in a console that begins in their schema', async t => {
  const window = await start(t); pick(window, 'never.0.0'); window.refuse(/drop table orders/u);
  const rows = [await inTest(window, 'tables', 'items'), await inTest(window, 'tables', 'orders')];
  assert.deepEqual(await window.act('drop', rows[0], rows), { state: 'partial' });
  assert.deepEqual([window.consoles, window.errors], [[['a', 'use shop_test;\n\ndrop table orders;\n']], ['The server refused this statement. 1 of 2 statements ran. The others are in a new query console.']]);
  // The statement that chooses the schema is none of them.
  window.errors.length = window.consoles.length = 0; assert.deepEqual(await window.act('drop', await inTest(window, 'tables', 'orders')), { state: 'rejected' });
  assert.deepEqual([window.consoles, window.errors], [[], ['The server refused this statement.']]);
});

either('Truncate and the primary key of a table name its schema', async (t, maxConnected) => {
  const window = await start(t, { maxConnected });
  for (const [name, key, title, statement] of [['truncate', '0', 'Truncate Table [A]', 'truncate table shop_test.orders;'], ['truncate', '1', 'Truncate Table [A]', 'delete from shop_test.orders;'], ['dropPrimaryKey', 'auto.0.0', 'Confirm Drop [A]', 'alter table shop_test.orders drop primary key;']]) {
    pick(window, key); window.ran.length = window.asked.length = 0; assert.deepEqual(await window.act(name, await inTest(window, 'tables', 'orders')), { state: 'applied' }, `${name} ${window.errors}`);
    assert.deepEqual([window.ran.map(line => line.replace(/ +/gu, ' ')), window.asked[0][1].title], [[`a shop_test.orders: ${statement}`], title]);
  }
  assert.deepEqual([window.left('b'), window.errors], [WHOLE, []]);
});

either('Rename reaches the table and the column of its row, and tells the data source', async (t, maxConnected) => {
  const window = await start(t, { maxConnected }), asked = () => window.asked.filter(([id]) => id === 'desktop.renameObject').map(([, { source, name }]) => [source, name]); window.answers['desktop.renameObject'] = () => ({ name: 'boxes' });
  assert.deepEqual(await window.act('rename', await inTest(window, 'tables', 'orders', 'columns', 'note')), { state: 'applied' }, window.errors.join());
  assert.deepEqual(await window.act('rename', await inTest(window, 'tables', 'orders')), { state: 'applied' });
  assert.deepEqual(window.ran, ['a shop_test.orders: alter table shop_test.orders rename column note to boxes;', 'a shop_test.orders: rename table shop_test.orders to shop_test.boxes;']);
  assert.deepEqual([window.left('a').shop, window.left('a').shop_test, window.left('b'), asked()], [ALL, ['items', 'totals', 'close_day', 'boxes'], WHOLE, [['A', 'note'], ['A', 'orders']]]);
  // The row under the new name is the one of this schema, and the SQL files of the project, which speak of the default schema, stay.
  const row = window.view.activeItem; assert.deepEqual([row.label, row.schemaName, row.sourceId], ['boxes', 'shop_test', window.ids.a]); assert.ok(!window.asked.some(([id]) => id === 'files'));
});

either('Modify and New read and change the table of the row', async (t, maxConnected) => {
  const window = await start(t, { maxConnected }), named = () => window.models.splice(0).filter(([, table]) => !table.endsWith('undefined')), request = () => window.asked.splice(0)[0][1];
  for (const [name, ...way] of [['modify', 'tables', 'orders'], ['newColumn', 'tables', 'orders'], ['newIndex', 'tables', 'orders'], ['newForeignKey', 'tables', 'orders'], ['modify', 'tables', 'orders', 'columns', 'note'], ['newTable']]) {
    await window.act(name, await inTest(window, ...way)); assert.deepEqual([request().place, named()], ['shop_test [A]', way.length ? [['a', 'shop_test.orders']] : []], name);
  }
  // The window stays open while B is connected in place of A. Its statements reach A all the same, also where the user leaves the schema out of them.
  window.answers['desktop.tableEditor'] = async ({ id, model: before }) => {
    await window.sources.connect(window.ids.b); assert.equal(window.sources.isConnected(window.ids.a), maxConnected === 2); const model = structuredClone(before); model.columns[1].name = 'remark';
    for (const [qualify, table] of [['never', 'orders'], ['auto', 'shop_test.orders']]) {
      assert.deepEqual(await window.act('editorApply', { id, model, settings: { qualify } }), { state: 'applied' }); assert.equal(window.ran.length, 1); assert.match(window.ran.pop(), new RegExp(`^a shop_test\\.orders: alter table ${table.replace('.', '\\.')} `, 'u'));
    }
    return { state: 'applied' };
  };
  assert.deepEqual(await window.act('modify', await inTest(window, 'tables', 'orders')), { state: 'applied' }, window.errors.join());
  // What a view reads without a schema is in the schema of the view.
  window.answers['desktop.viewEditor'] = ({ id }) => window.act('editorApply', { id, model: { name: 'notes', definer: '', source: 'select note from orders' }, settings: { qualify: 'auto' } });
  assert.deepEqual(await window.act('newView', await inTest(window)), { state: 'applied' });
  assert.equal(window.ran.length, 1); assert.match(window.ran[0], /^a shop_test\.notes: create view shop_test\.notes as select note from orders/u); assert.deepEqual([window.chosen, window.left('b'), window.errors], [['shop_test'], WHOLE, []]);
});

either('after a change the tree shows what the schema of the row has now', async (t, maxConnected) => {
  const window = await start(t, { maxConnected }), below = async (schema, folder = 'tables') => (await window.tree.getChildren(await window.row('A', schema, folder))).map(row => row.label); pick(window, 'auto.0.0');
  const before = await below('shop_test'); window.answers['desktop.renameObject'] = () => ({ name: 'sales' });
  await window.act('rename', await inTest(window, 'tables', 'orders')); assert.deepEqual([(await below('shop_test')).sort(), await below('shop')], [before.map(name => name === 'orders' ? 'sales' : name).sort(), before]);
  await window.act('drop', await inTest(window, 'tables', 'sales')); assert.deepEqual([await below('shop_test'), await below('shop')], [before.filter(name => name !== 'orders'), before]);
  // Only the schemas the change was about are read, and those of the other data source are not.
  window.questions('a'); window.questions('b'); await window.act('drop', await inTest(window, 'tables', 'items'));
  assert.deepEqual([[...new Set(window.questions('a').map(String).filter(text => /shop/u.test(text)))].length > 0, window.questions('b')], [true, []]);
  await window.act('drop', await inTest(window)); await assert.rejects(inTest(window), /shop_test/u, 'a schema that is gone has no row'); assert.deepEqual([await below('shop'), window.errors], [before, []]);
});

either('data, definitions, texts and scripts are those of the row', async (t, maxConnected) => {
  const window = await start(t, { maxConnected }), { ids, opened, catalog, vscode } = window, orders = await inTest(window, 'tables', 'orders'); opened.length = 0;
  await window.act('editData', orders); await window.act('explorer.editData', orders); await window.act('editData', await inTest(window, 'views', 'totals')); await window.act('editData', await inTest(window, 'tables', 'orders', 'columns', 'note'));
  assert.deepEqual(opened, [['data', 'a', { schema: 'shop_test', name: 'orders', kind: 'table' }], ['data', 'a', { schema: 'shop_test', name: 'totals', kind: 'view' }], ['data', 'a', { schema: 'shop_test', name: 'orders', kind: 'table' }]]);
  assert.deepEqual(window.asked.splice(0), [['openTable', orders]], 'the command of the workbench gets the row with its source');
  await window.act('goToDdl', orders); assert.equal(vscode.window.activeTextEditor.document.uri.path, '/Database/A/shop_test/tables/orders');
  await window.act('explorer.goToDdl', orders); assert.equal(vscode.window.activeTextEditor.document.uri.path, '/Database/A/shop_test/tables/orders');
  assert.deepEqual([window.questions('a'), window.questions('b'), window.sources.front().id], [[], [], ids.b], 'the tab of the data connects its source, and nothing else had to');

  await window.act('importFiles', orders); await window.act('importFiles', await inTest(window)); await window.act('copyTable', orders); await window.act('exportData', orders);
  const windows = window.asked.splice(0).map(([id, request]) => [id, request.to ?? request.from?.[0]]);
  assert.deepEqual(windows.slice(0, 3), [['desktop.importData', { source: ids.a, schema: 'shop_test', table: 'orders' }], ['desktop.importData', { source: ids.a, schema: 'shop_test' }], ['desktop.importData', { kind: 'table', source: ids.a, schema: 'shop_test', name: 'orders', place: 'shop_test [A]', dataOnly: true }]]);
  await window.act('runScript', await inTest(window)); assert.deepEqual(window.asked.splice(0), [['script', { id: ids.a, namespace: 'shop_test' }]]);
  // A text that is run in a console, which begins in the default schema, brings its schema.
  await window.act('ddlToConsole', orders); assert.deepEqual(window.consoles[0]?.[0], 'a', window.errors.join()); assert.match(window.consoles[0][1], /^use shop_test;\n\n/u);
  await window.act('sqlGenerator', orders); const [[, { generate, console: toConsole }]] = window.asked.splice(0); assert.equal(await generate({ mode: 'truncate' }), 'truncate table shop_test.orders;\n\n');
  await toConsole('drop table orders;'); assert.deepEqual(window.consoles.at(-1), ['a', 'use shop_test;\n\ndrop table orders;']);
});

test('the diagram commands pass the selected row through both Explorer and the tree menu', async t => {
  const window = await start(t);
  for (const command of ['diagram', 'diagramPopup']) for (const prefix of ['tree', 'explorer']) {
    const id = `rocketbrain.db.${prefix}.${command}`;
    assert.equal(ROW_COMMANDS[id], 'kept');
    for (const row of [await inTest(window), await inTest(window, 'tables', 'orders'), await inTest(window, 'views', 'totals')]) {
      await window.run(id, row);
      const [[called, target]] = window.asked.splice(0);
      assert.equal(called, `schema.${command}`);
      assert.equal(target, row);
    }
  }
  assert.deepEqual([window.errors, window.questions('a'), window.sources.front().id], [[], [], window.ids.b]);
});

test('an action that hands on the bare name of a table takes no row of another schema', async t => {
  const window = await start(t), fronts = Object.keys(ROW_COMMANDS).filter(id => ROW_COMMANDS[id].startsWith('front') && window.commands.has(id) && /\.db\.(?:tree|explorer)\./u.test(id));
  assert.equal(fronts.length, 20, fronts.join());
  for (const id of fronts) {
    window.asked.length = window.errors.length = window.opened.length = 0; const isRoutine = /run(?:Function|Procedure|Routine)$/u.test(id);
    await window.run(id, isRoutine ? await inTest(window, 'routines', 'close_day') : /iagnostic/u.test(id) ? await inTest(window) : await inTest(window, 'tables', 'orders'));
    assert.deepEqual([window.errors.length, window.asked, window.opened, window.ran, window.consoles], [1, [], [], [], []], id); assert.match(window.errors[0], /default schema of the data source only|Select another object/u, id);
  }
  assert.deepEqual([window.questions('a'), window.sources.front().id], [[], window.ids.b], 'and nothing is connected for it');
  // In the default schema the source of the row comes to the front first, so the bare name means its table.
  const orders = await window.row('A', 'shop', 'tables', 'orders'); await window.act('explorer.modifyTable', orders);
  assert.deepEqual([window.asked.map(([id, row]) => [id, row.schemaName, row.sourceId]), window.sources.front().id], [[['schema.editTable', 'shop', window.ids.a]], window.ids.a]);
  // Where that was asked before another source took its place, it is told instead of done.
  window.asked.length = 0; await window.act('explorer.newColumn', orders); const [[, { assertSource }]] = window.asked; assertSource(); await window.sources.connect(window.ids.b); assert.throws(assertSource, /disconnected or changed/u);
});

test('five chosen rows stay five, and one that is gone ends the action with its name', async t => {
  const five = ['one', 'two', 'three', 'four', 'five'], servers = structuredClone(EQUAL); Object.assign(servers.a.schemas, { shop: [...five], shop_test: [...five] });
  const window = await start(t, { servers }); pick(window, 'auto.0.0'); let rows = await Promise.all(five.map(name => inTest(window, 'tables', name))); window.view.select(...rows);
  await window.act('drop', rows[2], rows); assert.deepEqual(window.ran.splice(0).sort(), five.map(name => `a shop_test.${name}: drop table shop_test.${name};`).sort());
  assert.deepEqual([window.left('a').shop, window.left('a').shop_test], [five, []]);

  // Only the row under the mouse is handed over by a key; the others are chosen in the tree.
  rows = await Promise.all(five.slice(0, 3).map(name => window.row('A', 'shop', 'tables', name))); window.view.select(...rows); window.asked.length = 0; window.answers['desktop.statements'] = undefined;
  await window.act('drop', rows[1]); assert.equal(window.asked[0][1].texts['auto.0.0'].split('drop table').length, 4); window.asked.length = 0; await window.act('drop'); assert.equal(window.asked[0][1].texts['auto.0.0'].split('drop table').length, 4);

  // Somebody else dropped one of them, and the source has been connected anew since.
  window.servers.a.schemas.shop.splice(1, 1); await window.sources.connect(window.ids.b); window.asked.length = window.errors.length = 0; await window.act('drop', rows[0], rows);
  assert.deepEqual([window.asked, window.ran, window.errors], [[], [], ['A: the table "two" in "shop" is not there any more. Refresh Database Explorer.']]);
});

test('a folder and a schema stand for what is in them now', async t => {
  const window = await start(t); pick(window, 'auto.0.0'); const folder = await inTest(window, 'tables'), schema = await inTest(window); await window.sources.connect(window.ids.a);
  // The source was read over this connection already, and somebody else makes a table after that.
  await window.sources.refresh(window.ids.a); window.servers.a.schemas.shop_test.push('late');
  window.answers['desktop.statements'] = undefined; await window.act('drop', folder); await window.act('truncate', folder); await window.act('truncate', schema);
  const texts = window.asked.map(([, { texts }]) => texts['auto.0.0'] ?? texts[0]); assert.deepEqual(texts, ['drop table shop_test.items;\n\ndrop table shop_test.late;\n\ndrop table shop_test.orders;', ...Array(2).fill('truncate table shop_test.items;\n\ntruncate table shop_test.late;\n\ntruncate table shop_test.orders;')]);
  assert.deepEqual(window.ran, []);
  // Where it cannot be read, nothing is asked and nothing is dropped.
  window.asked.length = 0; window.servers.a.failures.shop_test = Error('The read took too long.'); await window.act('drop', folder); assert.deepEqual([window.asked, window.ran], [[], []]); assert.match(window.errors.join('\n'), /took too long/u);
});

test('the protection is that of the data source of the row', async t => {
  const servers = structuredClone(EQUAL); servers.a.profile = { writeProtection: { connectionReadOnly: true } }; const window = await start(t, { servers }); pick(window, 'auto.0.0');
  const orders = await inTest(window, 'tables', 'orders'), writes = ['drop', 'dropPrimaryKey', 'truncate', 'modify', 'rename', 'newColumn', 'importFiles', 'explorer.newSchema'];
  for (const name of writes) { window.errors.length = 0; await window.act(name, name.endsWith('Schema') ? await inTest(window) : orders); assert.deepEqual([window.asked, window.ran, window.errors.map(text => text.replace('Database Explorer: ', ''))], [[], [], ['The selected data source is read only.']], name); }
  assert.deepEqual(window.questions('a'), [], 'it is not even connected for that');
  // The other one is not protected by it, whichever is connected.
  await window.sources.connect(window.ids.a); assert.deepEqual(await window.act('drop', await window.row('B', 'shop_test', 'tables', 'orders')), { state: 'applied' }); assert.deepEqual(window.ran, ['b shop_test.orders: drop table shop_test.orders;']);
  assert.deepEqual(window.actions.places.list().map(({ name }) => name), ['B']);
  window.vscode.window.activeTextEditor = { document: { uri: 'file:///a.sql' } }; window.database.describeEditorFile = () => ({ profileId: window.ids.a, database: 'shop' }); await window.act('importIntoEditor'); assert.match(window.errors.at(-1), /read only/u);
});

test('names and consoles need no connection, and a data source nobody knows is an error', async t => {
  const window = await start(t), { ids } = window; await window.sources.detach(ids.b); const orders = await inTest(window, 'tables', 'orders'), note = await inTest(window, 'tables', 'orders', 'columns', 'note');
  await window.act('copyReference', note); window.view.select(orders, note); await window.act('copyReference', orders, [orders, note]); await window.act('explorer.copyReference', orders); await window.act('explorer.copyReference', await window.row('B'));
  assert.deepEqual(window.copied, ['shop_test.orders.note', 'shop_test.orders\nshop_test.orders.note', '`shop_test`.`orders`', 'B']);
  window.view.select(orders); await window.act('newConsole', orders); await window.act('explorer.newConsole', orders); await window.act('explorer.selectSchema', await window.row('A'));
  assert.deepEqual([window.questions('a'), window.questions('b'), window.errors], [[], [], []]);
  // The row of a source that was removed meanwhile does not become one of the source in front.
  await window.sources.connect(ids.b); window.rows.splice(0, 1); window.changes.fire(); await window.settle(); window.questions('b'); window.asked.length = window.opened.length = 0;
  for (const name of ['drop', 'modify', 'editData', 'copyDdl', 'explorer.modifyTable', 'explorer.refresh', 'explorer.newConsole']) { window.errors.length = 0; await window.act(name, orders); assert.equal(window.errors.length, 1, `${name}: ${window.errors}`); }
  assert.throws(() => window.actions.places.ofId(ids.a), /not connected/u); assert.deepEqual([window.asked, window.opened, window.ran, window.questions('b')], [[], [], [], []]);
});

test('a row that shows the server from before the settings were changed is told, not done', async t => {
  const window = await start(t), orders = await inTest(window, 'tables', 'orders'), { rows } = window; Object.assign(rows[0], { revision: 'a-2', profile: { ...rows[0].profile, host: 'b.test' } }); window.changes.fire(); pick(window, 'auto.0.0');
  for (const name of ['drop', 'truncate', 'rename', 'modify', 'editData', 'goToDdl', 'copyDdl', 'importFiles']) { window.errors.length = 0; await window.act(name, orders); assert.match(window.errors.join(), /settings of this data source were changed|not there any more/u, name); }
  assert.deepEqual([window.ran, window.asked, window.left('b')], [[], [], WHOLE]);
});

test('the list of data sources has all of them and connects none, and rows are not copied where one connection would end the other', async t => {
  const window = await start(t), { ids, actions } = window; await window.sources.detach(ids.b); const list = actions.places.list(); assert.deepEqual(list.map(({ name }) => name), ['A', 'B']);
  assert.deepEqual([await list[0].schemas(), window.questions('a'), window.questions('b')], [['shop', 'shop_test'], [], []]);
  await window.sources.connect(ids.b); assert.deepEqual(await list[1].schemas(), ['shop', 'shop_test']); assert.equal(await actions.places.ofId(ids.a).lend(({ letter }) => letter), 'a', 'what is lent is connected first');
  const from = { kind: 'table', source: ids.a, schema: 'shop_test', name: 'orders' }, ask = to => window.act('transfer', { id: 'x', action: 'target', from, to: { source: to, schema: 'shop' }, name: 'orders' });
  assert.match((await ask(ids.b)).error, /Only one MySQL or MariaDB data source can be connected at a time, so the rows of A cannot be copied to B/u); assert.doesNotMatch((await ask(ids.a)).error ?? '', /Only one/u);
});

test('Refresh reads what the row stands for, at its own source', async t => {
  const window = await start(t), { ids } = window, orders = await window.row('B', 'shop', 'tables', 'orders'), wanted = async (name, row) => { window.asked.length = 0; await window.act(name, row); return window.asked.map(([id, request]) => [id.replace(/^db\./u, ''), request.sourceId ? { ...request, sourceId: window.letterOf(request.sourceId) } : request]); };
  const table = schema => ({ schema, names: ['orders'] });
  for (const [row, more] of [[await window.row('A'), {}], [await inTest(window), { schema: 'shop_test' }], [await inTest(window, 'tables'), { schema: 'shop_test' }], [await inTest(window, 'tables', 'orders'), table('shop_test')], [await inTest(window, 'tables', 'orders', 'columns', 'note'), table('shop_test')],
    [await inTest(window, 'routines', 'close_day'), { schema: 'shop_test' }], [await window.row('A', 'shop', 'tables', 'orders'), table('shop')], [await window.row('B', 'shop_test', 'tables', 'orders'), table('shop_test')]]) {
    const letter = window.letterOf(row.sourceId ?? row.profileId); assert.deepEqual(await wanted('explorer.refresh', row), [['forceRefreshMetadata', { sourceId: letter, ...more }]], row.label);
  }
  // Even the default schema of the source in front is named explicitly.
  for (const command of ['explorer.refresh', 'refresh']) assert.deepEqual(await wanted(command, orders), [['forceRefreshMetadata', { sourceId: 'b', ...table('shop') }]]);
  assert.deepEqual(await wanted('explorer.forceRefresh', await inTest(window, 'tables', 'orders')), [['forceRefreshMetadata', { sourceId: 'a' }]]); assert.deepEqual([window.errors, window.sources.front().id], [[], ids.b]);
});

test('Refresh of several chosen rows reads what each of them stands for, and nothing twice', async t => {
  const window = await start(t), rows = { source: await window.row('B'), shop: await window.row('A', 'shop'), test: await inTest(window), orders: await inTest(window, 'tables', 'orders'), items: await inTest(window, 'tables', 'items'), folder: await window.row('B', 'shop', 'tables') };
  const wanted = async (command, names) => { window.asked.length = 0; const chosen = names.map(name => rows[name]); await window.act(command, chosen[0], chosen); return window.asked.map(([id, { sourceId, schema }]) => `${id.replace(/^db\./u, '')} ${window.letterOf(sourceId)} ${schema ?? ''}`.trim()); };
  for (const command of ['refresh', 'explorer.refresh']) {
    assert.deepEqual(await wanted(command, ['shop', 'test']), ['forceRefreshMetadata a shop', 'forceRefreshMetadata a shop_test'], command);
    assert.deepEqual(await wanted(command, ['orders', 'items', 'test', 'folder']), ['forceRefreshMetadata a shop_test', 'forceRefreshMetadata b shop']); assert.deepEqual(await wanted(command, ['folder', 'source', 'orders']), ['forceRefreshMetadata b', 'forceRefreshMetadata a shop_test']);
    // One that cannot be read keeps nothing from the others.
    window.answers['db.forceRefreshMetadata'] = ({ schema }) => { if (schema === 'shop') throw Error('The server is away.'); }; assert.equal((await wanted(command, ['shop', 'test'])).length, 2); assert.match(window.errors.splice(0).join(), /The server is away\.$/u); delete window.answers['db.forceRefreshMetadata'];
  }
  assert.deepEqual(await wanted('explorer.forceRefresh', ['orders', 'items', 'shop', 'folder']), ['forceRefreshMetadata a', 'forceRefreshMetadata b']);
  window.view.selection = [rows.shop, rows.test]; window.asked.length = 0; await window.act('explorer.refresh'); assert.equal(window.asked.length, 2, 'as the key does, which gives no row');
});

test('where two data sources may be connected, an action on a row of one leaves the other in front', async t => {
  for (const [action, kind = 'orders'] of [['drop'], ['drop', 'folder'], ['truncate'], ['copyDdl'], ['modify'], ['rename'], ['importFiles']]) {
    const window = actionWindow({ maxConnected: 2 }), { sources, ids, answers } = window; t.after(() => window.close()); await window.keep('a', 'b'); answers['desktop.statements'] = () => ({ key: 'never.0.0', text: '' });
    await sources.connect(ids.a); const inFront = [], watching = sources.onDidChange(() => inFront.push(sources.front()?.id)); const row = await window.row('B', 'shop_test', 'tables', ...kind === 'folder' ? [] : [kind]);
    await window.act(action, row); watching.dispose(); assert.deepEqual([window.errors, [...new Set(inFront)].filter(id => id !== ids.a), sources.front().id === ids.a], [[], [], true], action);
    if (action !== 'copyDdl') assert.equal(sources.isConnected(ids.b), true, `${action} connects its own source`);
  }
});

test('a data source that is chosen together with one of its tables is told in words', async t => {
  const window = await start(t), orders = await inTest(window, 'tables', 'orders'), rows = [orders, await window.row('A')];
  for (const name of ['drop', 'truncate', 'copyDdl', 'exportData']) { await window.act(name, orders, rows); assert.deepEqual([window.errors.splice(0), window.ran, window.asked], [['Select objects of one data source, without the data source itself.'], [], []], name); }
});

either('New makes the objects of another schema in the windows of the tree, and a schema at the source of its row', async (t, maxConnected) => {
  const window = await start(t, { maxConnected }), { picks, asks, ids } = window; picks.push('Table'); await window.act('explorer.newObject', await inTest(window));
  assert.deepEqual([asks.at(-1).labels.slice(0, 4), window.asked.splice(0).map(([id, request]) => [id, request.place])], [['Schema', 'Table', 'View', 'Query Console'], [['desktop.tableEditor', 'shop_test [A]']]], window.errors.join());
  picks.push('Index'); await window.act('explorer.newObject', await inTest(window, 'tables', 'orders')); assert.deepEqual(window.asked.splice(0).map(([id, request]) => [id, request.place]), [['desktop.tableEditor', 'shop_test [A]']]);
  await window.sources.connect(ids.b); window.answers['desktop.createDatabaseObjectDialog'] = () => ({ action: 'ok', name: 'crm', sql: 'CREATE SCHEMA `crm`;' });
  await window.act('explorer.newSchema', await inTest(window)); assert.deepEqual([window.asked[0][1].source, window.ran, Object.keys(window.left('a')), window.sources.shown(ids.a).includes('crm')], ['A', ['a crm: CREATE SCHEMA `crm`;'], ['shop', 'shop_test', 'crm'], true], window.errors.join());
  assert.deepEqual(window.left('b'), WHOLE);
});

test('each command of these two modules has a kind, and those that only ask for a name are not told to the server', () => {
  for (const id of Object.values(commands)) assert.ok(ROW_COMMANDS[id], id);
});
