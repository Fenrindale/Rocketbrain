'use strict';

// Several MySQL and MariaDB data sources of one window on real servers that are equal but for their rows (test/several-sources-host.js): what
// the tree shows of each, which server a console, a window or a row asks, and what is left on the disk. Runs with
// ROCKETBRAIN_SEVERAL_SOURCES_LIVE=1.
//
// The expectations hold what the app does now. Where the next step of the work on several data sources is to change one, the line begins its
// comment with 4, so that the step changes that line and nothing else: several connected sources. "Since 0.496" marks what the first step
// changed, "since 0.498" the third one: rows that stay in the tree and actions that connect by themselves, and "since 0.500" the fourth.
const assert = require('node:assert/strict'), fs = require('node:fs/promises'), path = require('node:path'), { test } = require('node:test'), { setTimeout: delay } = require('node:timers/promises');
const { SCHEMAS, createPlace, startServers } = require('./several-sources-host');

// A source that was read shows its schemas and their count, connected or not. One that was never read has nothing to show.
const READ = { count: '1 of 4', active: true, icon: 'database' }, SOURCE = { connected: READ, kept: READ, plain: { count: undefined, active: false, icon: 'database' } };
const ROWS = ['shop', 'shop / tables (3)', 'shop / tables / customers', 'shop / tables / notes', 'shop / tables / orders', 'shop / views (1)', 'shop / views / order_labels'];
const PARTS = ['columns (3)', 'columns / id (int(11))', 'columns / label (varchar(40) = NULL)', 'columns / customer_id (int(11) = NULL)', 'keys (1)', 'keys / PRIMARY ((id))',
  'foreign keys (1)', 'foreign keys / fk_orders_customer ((customer_id) → customers (id))', 'indexes (3)', 'indexes / PRIMARY ((id) UNIQUE)', 'indexes / fk_orders_customer ((customer_id))', 'indexes / ix_orders_label ((label))'];
const PROFILES = 'workspace state: rocketbrain.database.profiles.v1';

test('Several data sources in one window', { skip: process.env.ROCKETBRAIN_SEVERAL_SOURCES_LIVE !== '1', timeout: 900000 }, async t => {
  const servers = await startServers(t), { A, B } = servers;
  const each = async ask => Object.fromEntries(await Promise.all(Object.entries(servers).map(async ([name, server]) => [name, await ask(server)])));
  const mark = () => each(server => server.mark()), sent = wanted => each(server => server.sent(wanted)), connections = () => each(server => server.connections());
  /** A window with the data sources A and B, neither of them connected. */
  const start = async (t, more) => { const place = await createPlace(t), window = await place.open(); await window.addSource(A, more); await window.addSource(B, more); await mark(); return { place, window }; };

  const connect = async (window, name) => assert.deepEqual(await window.refresh(name), []);

  await t.test('Database Explorer shows what was read of a source, connected or not', async t => {
    const { window } = await start(t), isConnected = name => window.database.sources.isConnected(window.idOf(name));
    assert.deepEqual([await window.source('A'), await window.source('B')], [SOURCE.plain, SOURCE.plain]);
    assert.deepEqual([await window.drawn('A'), await window.drawn('B')], [[], []]);
    assert.deepEqual([await sent(), await connections()], [{ A: [], B: [] }, { A: 0, B: 0 }], 'opening a source connects nothing');

    await connect(window, 'A');
    assert.deepEqual([await window.source('A'), await window.source('B')], [SOURCE.connected, SOURCE.plain]);
    assert.deepEqual([await window.drawn('A'), await window.drawn('B')], [ROWS, []]);
    const orders = 'shop / tables / orders / ';
    assert.deepEqual((await window.drawn('A', 5)).filter(line => line.startsWith(orders)).map(line => line.slice(orders.length)), PARTS);
    assert.deepEqual([await connections(), await B.sent()], [{ A: 1, B: 0 }, []]);

    await mark();
    await connect(window, 'B');
    assert.deepEqual([await window.source('B'), await window.drawn('B')], [SOURCE.connected, ROWS]);
    assert.deepEqual([await window.source('A'), isConnected('A')], [SOURCE.connected, true], 'since 0.500 connected still');
    assert.deepEqual(await window.drawn('A'), ROWS, 'since 0.498 its rows stay');
    assert.deepEqual(await connections(), { A: 1, B: 1 });
    assert.deepEqual(await A.sent(), [], 'B is read from its own server');

    assert.deepEqual(await window.deactivate('B'), []);
    assert.deepEqual([await window.source('B'), isConnected('B'), isConnected('A'), await connections()], [SOURCE.kept, false, true, { A: 1, B: 0 }]);
    assert.deepEqual(await window.drawn('B'), ROWS, 'since 0.498 also after Deactivate');
    // One that is fired before the tree has drawn anything stands in `lost` too, and is the row it draws then.
    const now = await window.view.children(); assert.deepEqual(window.view.lost.filter(row => !now.includes(row)), [], 'every row that was fired is one the tree draws');
  });

  await t.test('Consoles of two sources work on their own servers, whatever the tree is connected to', async t => {
    const { window } = await start(t);
    await connect(window, 'A'); await mark();
    const consoles = { A: await window.console('A', 'select label from orders;\n'), B: await window.console('B', 'select id, label from orders;\n') };
    assert.deepEqual([await window.execute(consoles.A), await window.execute(consoles.B)], [{ rows: [['A shop']] }, { rows: [[1, 'B shop']] }]);
    assert.deepEqual(await sent(/from orders/u), { A: ['select label from orders'], B: ['select id, label from orders'] });
    assert.deepEqual([await window.source('A'), await window.source('B')], [SOURCE.connected, SOURCE.plain], 'a console reads nothing for the tree, as in the original');

    // A transaction of a console outlives the way of the tree to another source.
    const { vscode, database } = window; await vscode.window.showTextDocument(consoles.A);
    await window.run('rocketbrain.beginTransaction', consoles.A.uri);
    window.editor.change(consoles.A, "update orders set label = 'pending' where id = 1;\n");
    assert.equal((await window.execute(consoles.A)).error, undefined);
    await connect(window, 'B');
    assert.deepEqual([await window.source('B'), database.managedConsoleSession(consoles.A.uri).inTransaction], [SOURCE.connected, true]);
    window.editor.change(consoles.A, 'select label from orders;\n');
    assert.deepEqual([await window.execute(consoles.B), await window.execute(consoles.A)], [{ rows: [[1, 'B shop']] }, { rows: [['pending']] }]);
    await window.run('rocketbrain.rollback', consoles.A.uri);
    assert.deepEqual([await window.execute(consoles.A), window.editor.messages], [{ rows: [['A shop']] }, []]);
  });

  await t.test('A row of B is answered while A is connected', async t => {
    const { window } = await start(t), { answers } = window.editor;
    answers.set('rocketbrain.desktop.fullTextSearchWindow', shown => ({ ...shown, text: 'shop', picked: shown.chosen }));
    await window.console('A', 'select label from orders;\n'); await window.console('B', 'select id from orders;\n');
    // These rows are there from an earlier connection of B.
    await connect(window, 'B');
    const table = await window.row('B', 'shop', 'tables', 'orders'), { asked: [marked] } = await window.watch(() => window.onRow('rocketbrain.db.tree.key.bookmark', table));
    assert.deepEqual([marked.id, marked.args[0].databaseRow], ['rocketbrain.bookmarks.toggleResource', { source: window.idOf('B'), sourceName: 'B', kind: 'table', schema: 'shop', name: 'orders' }]);
    await connect(window, 'A'); await mark();

    // Since 0.496 none of them is answered from A, which has a table of the same name, and since 0.498 B answers.
    const usages = await window.watch(() => window.run('rocketbrain.sql.findUsages', table));
    assert.deepEqual([usages.said, usages.asked.map(({ args: [{ detail, places }] }) => [detail, places.map(({ unit }) => unit.title)])], [[], [['shop [B]', ['select id from orders', 'order_labels', 'order_labels']]]], 'the console of B and the view there');
    for (const row of [table, await window.row('B')]) {
      const search = await window.watch(() => window.run('rocketbrain.db.searchRows', row));
      const found = search.asked.filter(({ id }) => id === 'rocketbrain.desktop.findUsagesWindow').flatMap(({ args: [{ places }] }) => places.map(({ table: { source, schema, name } }) => `${source} / ${schema} / ${name}`));
      assert.deepEqual([search.said, found.includes('B / shop / orders'), found.filter(name => !name.startsWith('B / '))], [[], true, []]);
    }
    const searched = await sent(/like '%shop%'/iu); assert.deepEqual([searched.A, searched.B.length > 0], [[], true]);
    await connect(window, 'A');
    const bookmark = await window.table(() => window.run('rocketbrain.db.tree.key.openBookmark', marked.args[0].databaseRow));
    assert.deepEqual(bookmark, { at: 'B / shop / orders', rows: [['1', 'B shop', '1']] }); await connect(window, 'A'); await mark();
    const data = await window.table(() => window.run('rocketbrain.db.tree.editData', table));
    assert.deepEqual(data, { at: 'B / shop / orders', rows: [['1', 'B shop', '1']] }, 'since 0.498 the tab connects its source');
    assert.deepEqual([await sent(/orders/u).then(all => all.A), await window.source('A')], [[], SOURCE.kept]);
  });

  await t.test('Two schemas of the same structure on one server', async t => {
    const { window } = await start(t), { answers } = window.editor;
    await window.console('A', 'select label from orders;\n'); await connect(window, 'A');
    answers.set('quickPick', items => items.filter(item => SCHEMAS.includes(item.label)));
    await window.onRow('rocketbrain.db.explorer.selectSchema', await window.row('A')); await window.settled();
    assert.equal((await window.source('A')).count, '2 of 4');
    assert.deepEqual(await window.drawn('A'), [...ROWS, ...ROWS.map(line => line.replace('shop', 'shop_test'))]);
    const [shop, twin] = await Promise.all(SCHEMAS.map(schema => window.row('A', schema, 'tables', 'orders')));
    assert.deepEqual([(await window.view.children(shop)).length > 0, (await window.view.children(twin)).length > 0], [true, true], 'since 0.498 both have columns and keys');
    await mark();
    assert.deepEqual([await window.table(() => window.onRow('rocketbrain.db.tree.editData', shop)), await window.table(() => window.onRow('rocketbrain.db.tree.editData', twin))],
      [{ at: 'A / shop / orders', rows: [['1', 'A shop', '1']] }, { at: 'A / shop_test / orders', rows: [['1', 'A shop_test', '1']] }]);
    const usages = await window.watch(() => window.run('rocketbrain.sql.findUsages', twin));
    // The console works in shop. Since 0.496 its statement is not shown as a usage of the table in the other schema.
    assert.deepEqual([usages.said, usages.asked.map(({ id, args: [{ detail, places }] }) => [id, detail, places.map(({ unit }) => unit.title)])], [[], [['rocketbrain.desktop.findUsagesWindow', 'shop_test [A]', ['order_labels', 'order_labels']]]], 'only the view of its own schema');

    // The table stays in its schema. A new name without one would move it into the schema the connection works in.
    t.after(async () => { await A.ask('CREATE TABLE IF NOT EXISTS shop_test.notes LIKE shop.notes'); await A.ask('DROP TABLE IF EXISTS shop.remarks, shop_test.remarks'); });
    answers.set('rocketbrain.desktop.renameObject', () => ({ name: 'remarks' }));
    const renamed = await window.watch(async () => window.onRow('rocketbrain.db.tree.rename', await window.row('A', 'shop_test', 'tables', 'notes')));
    assert.deepEqual(renamed.said, []);
    assert.deepEqual((await A.objects()).filter(name => /notes|remarks/u.test(name)), ['shop.notes', 'shop_test.remarks']);
    assert.deepEqual([await B.sent(), (await B.objects()).length], [[], 8]);
  });

  await t.test('A console that is not connected yet, after a restart', async t => {
    const { place, window: before } = await start(t);
    await before.console('B', 'select label from orders;\n'); await connect(before, 'B'); await before.close(); await mark();
    const window = await place.open(), document = await window.consoleFile('B');
    assert.equal(document.getText(), 'select label from orders;\n');
    assert.deepEqual(await window.namesOf(document), { names: ['customers', 'notes', 'orders', 'order_labels'] }, 'since 0.496 it is completed with what was read last');
    assert.deepEqual([await window.drawn('A'), await window.drawn('B')], [[], ROWS], 'since 0.498 the tree has what was read last');
    assert.deepEqual([await sent(), await connections()], [{ A: [], B: [] }, { A: 0, B: 0 }], 'a start connects nothing');
    assert.deepEqual(await window.execute(document), { rows: [['B shop']] });
  });

  await t.test('The disk keeps the settings of the sources, and nothing that identifies a server elsewhere', async t => {
    const { place, window } = await start(t);
    await connect(window, 'A'); await connect(window, 'B'); await window.execute(await window.console('A', 'select label from orders;\n')); await window.close();
    // Since 0.496 a folder for each source, with its head and the schema that was read. The names are hashes.
    const contents = (await place.disk()).filter(file => file.name.startsWith('storage/source-contents/'));
    assert.deepEqual(contents.map(file => file.name.replace(/\b[0-9a-f]{32}\b/gu, '#')), ['A', 'B'].flatMap(() => ['storage/source-contents/v1/#/#.json.gz', 'storage/source-contents/v1/#/source.json']));
    assert.equal(new Set(contents.map(file => file.name.split('/')[3])).size, 2);
    for (const file of contents.filter(file => file.name.endsWith('.gz'))) assert.deepEqual([JSON.parse(file.text).catalog.tables.map(table => table.name), /A shop|B shop/u.test(file.text)], [['customers', 'notes', 'orders'], false], 'names of tables and no rows');
    for (const server of [A, B]) assert.deepEqual(await place.traces(server), { password: [], user: [PROFILES], host: [PROFILES] });
  });

  await t.test('What reads or changes one source stops no console of the other', async t => {
    const { window } = await start(t), { database, editor } = window, SLOW = /sleep/u, isThere = async name => (await A.objects()).includes(name);
    const drop = () => database.runCatalogStatements({ statements: ['DROP TABLE shop.old_orders'], assertSource() {} });
    await A.ask('CREATE TABLE shop.old_orders LIKE shop.orders'); t.after(() => A.ask('DROP TABLE IF EXISTS shop.old_orders'));
    await connect(window, 'A'); const consoles = { A: await window.console('A', 'select count(*) from old_orders;\n'), B: await window.console('B', 'select label from orders;\n') };
    assert.deepEqual([await window.execute(consoles.A), await window.execute(consoles.B)], [{ rows: [['0']] }, { rows: [['B shop']] }]); await mark();
    editor.change(consoles.B, 'select label from orders where sleep(3) = 0;\n'); let isOver = false; const running = window.execute(consoles.B).finally(() => { isOver = true; });
    while (!(await B.sent(SLOW)).length) await delay(20);
    await window.run('rocketbrain.db.forceRefreshMetadata');
    // A transaction that used the table refuses the statement before the server gets it, and the end of the transaction lets it through.
    await window.vscode.window.showTextDocument(consoles.A); await window.run('rocketbrain.beginTransaction', consoles.A.uri); assert.deepEqual(await window.execute(consoles.A), { rows: [['0']] });
    await assert.rejects(drop(), /^Error: Commit or roll back the transaction of .+ before changing database objects\.$/u); assert.deepEqual([await isThere('shop.old_orders'), await sent(/DROP/u)], [true, { A: [], B: [] }]);
    await window.run('rocketbrain.rollback', consoles.A.uri); assert.equal((await drop()).completed, 1); assert.deepEqual([await isThere('shop.old_orders'), isOver], [false, false], 'B still runs its statement');
    assert.deepEqual(await running, { rows: [['B shop']] }); assert.deepEqual([editor.messages, (await sent(/DROP/u)).B, (await B.objects()).length], [[], [], 8]);
    assert.ok(!(await window.drawn('A')).some(row => row.includes('old_orders')), 'the schema was read again');
  });

  for (const sessionControl of ['shared-introspection', 'single-shared']) await t.test(`A transaction refuses a Drop where the clients of a source share a session (${sessionControl})`, async t => {
    const { window } = await start(t, { sessionControl }), drop = () => window.database.runCatalogStatements({ statements: ['DROP TABLE shop.old_orders'], assertSource() {}, sourceId: window.idOf('A') });
    await A.ask('CREATE TABLE shop.old_orders LIKE shop.orders'); t.after(() => A.ask('DROP TABLE IF EXISTS shop.old_orders'));
    await connect(window, 'A'); const own = await window.console('A', 'select count(*) from old_orders;\n'), other = await window.console('B', 'select label from orders;\n');
    await window.vscode.window.showTextDocument(own); await window.run('rocketbrain.beginTransaction', own.uri); assert.deepEqual([await window.execute(own), await window.execute(other)], [{ rows: [['0']] }, { rows: [['B shop']] }]);
    await assert.rejects(drop(), /^Error: Commit or roll back the transaction of .+ before changing database objects\.$/u); assert.deepEqual(await sent(/DROP/u), { A: [], B: [] });
    await window.vscode.window.showTextDocument(own); await window.run('rocketbrain.rollback', own.uri); assert.equal((await drop()).completed, 1); assert.deepEqual([(await sent(/DROP/u)).B, window.editor.messages], [[], []]);
  });

  for (const sessionControl of ['single-shared', undefined]) await t.test(`After the settings of a source lead to another server nothing new goes to the one before (sessions: ${sessionControl ?? 'as by default'})`, async t => {
    const { window } = await start(t, sessionControl && { sessionControl }), { editor, database, dbConnections } = window, id = window.idOf('A'), labels = () => each(async server => (await server.ask('SELECT label FROM shop.orders WHERE id = 1'))[0].label);
    t.after(() => each(server => server.ask('UPDATE shop.orders SET label = ? WHERE id = 1', [`${server.name} shop`])));
    const orders = async () => (await window.table(async () => window.onRow('rocketbrain.db.tree.editData', await window.row('A', 'shop', 'tables', 'orders')))).rows, tab = name => database.results().find(item => item.surface === 'table' && item.tableName === name && !item.closing);
    // The grid that shows the customer of the order in front.
    const related = async () => { const { id: result, result: { edit } } = tab('orders'); return (await window.table(async () => { editor.press({ type: 'openRelatedRows', id: result, modelId: edit.modelId, column: 2, rowIds: [edit.rowIds[0]] }); for (let turn = 0; turn < 100 && !editor.contexts.get('rocketbrain.navigationPath')?.includes('customers'); turn++) await delay(50); })).at; };
    await connect(window, 'A'); assert.deepEqual(await orders(), [['1', 'A shop', '1']]);
    const { revision, profile } = dbConnections.list().find(row => row.id === id), { host, port, user } = B.profile();
    await dbConnections.save({ profile: { ...profile, host, port, user }, expectedRevision: revision, password: B.password, rememberPassword: true }); await window.settled(); await mark();

    // The rows that are open are those of the server before, and so are the rows they lead to. A console that is opened now is on the new one.
    assert.equal(await related(), 'A / shop / customers'); assert.deepEqual([(await sent(/customers/u)).A.length > 0, (await sent(/customers/u)).B], [true, []]);
    const document = await window.console('A', "update orders set label = 'of the console' where id = 1;\n"); assert.equal((await window.execute(document)).error, undefined);
    assert.deepEqual(await labels(), { A: 'A shop', B: 'of the console' }); await mark();

    await connect(window, 'A'); assert.deepEqual(await orders(), [['1', 'of the console', '1']]); assert.equal(await related(), 'A / shop / customers');
    assert.deepEqual([(await sent(/orders|customers/u)).A, (await sent(/^SELECT t\.\*\s+FROM (?:shop\.)?(?:orders|customers)/u)).B.length], [[], 2]); assert.deepEqual(editor.messages, []);
  });

  /** Shows both schemas of a source and reads them. */
  const showBoth = async (window, name) => {
    await connect(window, name); window.editor.answers.set('quickPick', items => items.filter(item => SCHEMAS.includes(item.label)));
    await window.onRow('rocketbrain.db.explorer.selectSchema', await window.row(name)); await window.settled(); window.editor.answers.delete('quickPick');
  };

  await t.test('Every command of a row works at its own source and in its own schema, while the other source is connected', async t => {
    const { place, window } = await start(t), { answers, vscode } = window.editor, tree = 'rocketbrain.db.tree.', explorer = 'rocketbrain.db.explorer.', { clipboard } = vscode.env;
    const inB = (...way) => window.row('B', 'shop_test', ...way), orders = () => inB('tables', 'orders'), notes = () => inB('tables', 'notes'), about = /orders|notes|customers|made|shop_test/iu, own = async sql => (await B.ask(sql)).map(row => Object.values(row));
    await showBoth(window, 'B'); await showBoth(window, 'A'); const before = await A.objects(), sibling = async () => own("SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = 'shop' ORDER BY 1, ORDINAL_POSITION"), shop = await sibling();
    const pick = key => answers.set('rocketbrain.desktop.statements', ({ title, texts }) => { titles.push(title); return { key, text: texts[key] }; }), titles = [];
    /** Runs a command on a row of B while A is connected. A hears nothing of it, and the table of the same name in the other schema of B stays. */
    const atB = async (command, row, wanted = undefined) => {
      await connect(window, 'A'); const chosen = await row(); await mark(); const outcome = await (wanted === 'table' ? window.table(() => window.onRow(command, chosen)) : window.watch(() => window.onRow(command, chosen))); await window.settled();
      assert.deepEqual(outcome.said ?? [], [], command); assert.deepEqual([(await A.sent(about)), await sibling()], [[], shop], command); return outcome;
    };
    const text = () => vscode.window.activeTextEditor.document.getText();

    // What reads.
    for (const command of [tree + 'editData', explorer + 'editData']) assert.deepEqual(await atB(command, orders, 'table'), { at: 'B / shop_test / orders', rows: [['1', 'B shop_test', '1']] }, command);
    assert.deepEqual(await atB(tree + 'editData', () => inB('views', 'order_labels'), 'table'), { at: 'B / shop_test / order_labels', rows: [['B shop_test']] });
    for (const command of [tree + 'goToDdl', explorer + 'goToDdl']) { await atB(command, orders); assert.equal(decodeURIComponent(vscode.window.activeTextEditor.document.uri.path), '/Database/B/shop_test/tables/orders', command); assert.match(text(), /create table orders/u); }
    await atB(tree + 'copyDdl', orders); assert.match(clipboard.text, /create table shop_test\.orders/u); assert.ok((await B.sent(/SHOW CREATE TABLE `shop_test`\.`orders`/u)).length);
    await atB(tree + 'copyOriginalDdl', orders); assert.match(clipboard.text, /CREATE TABLE `orders`/u);
    await atB(tree + 'ddlToConsole', () => inB()); assert.match(text(), /^use shop_test;\n/u); assert.match(text(), /create table orders/u);
    await atB(tree + 'copyReference', () => inB('tables', 'orders', 'columns', 'label')); assert.equal(clipboard.text, 'shop_test.orders.label'); assert.deepEqual(await B.sent(), [], 'a name needs no server');
    await connect(window, 'A'); const row = await orders(); await mark(); const dump = await window.treeObjects.dumpOf(row); assert.deepEqual([dump.name, dump.objects.map(({ schema, name }) => `${schema}.${name}`)], ['B', ['shop_test.orders']]); assert.match(await dump.objects[0].write({}), /create table/u); assert.deepEqual(await A.sent(about), []);
    const file = path.join(place.root, 'orders.csv'); answers.set('rocketbrain.desktop.exportData', ({ id }) => window.run('rocketbrain.db.tree.transfer', { id, action: 'export', extractor: 'csv', options: {}, place: file }));
    const exported = await atB(tree + 'exportData', orders); assert.deepEqual(exported.asked.filter(({ id }) => id === 'rocketbrain.desktop.exportData').map(({ args: [{ sources }] }) => sources), [['shop_test.orders']]);
    for (const command of [explorer + 'refresh', tree + 'refresh']) { await atB(command, orders); assert.ok((await B.sent(/information_schema/u)).length, command); }

    // What writes.
    pick('auto.0.0'); answers.set('rocketbrain.desktop.renameObject', ({ source }) => { titles.push(`Rename [${source}]`); return { name: 'remarks' }; });
    await atB(tree + 'rename', () => inB('tables', 'notes', 'columns', 'text')); await atB(tree + 'rename', notes); assert.deepEqual(await own("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = 'shop_test' AND TABLE_NAME = 'remarks' ORDER BY ORDINAL_POSITION"), [['id'], ['remarks']]);
    let model; answers.set('rocketbrain.desktop.tableEditor', async request => {
      if (request.model) { model = structuredClone(request.model); model.columns[1].name = 'body'; } else { model.table.name = 'made'; model.columns[1].name = 'title'; }
      const answer = await window.run('rocketbrain.db.tree.editorApply', { id: request.id, model, settings: { qualify: 'never' } }); titles.push(request.place); assert.deepEqual(answer, { state: 'applied' }); return answer;
    });
    await atB(tree + 'modify', () => inB('tables', 'remarks')); await atB(tree + 'newTable', () => inB());
    assert.deepEqual(await own("SELECT TABLE_NAME, GROUP_CONCAT(COLUMN_NAME ORDER BY ORDINAL_POSITION) AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = 'shop_test' AND TABLE_NAME IN ('remarks', 'made') GROUP BY TABLE_NAME ORDER BY TABLE_NAME"), [['made', 'id,title'], ['remarks', 'id,body']]);
    answers.set('rocketbrain.desktop.tableEditor', ({ place, model: { table } }) => { titles.push(`${place} ${table.name}`); });
    for (const part of ['newColumn', 'newKey', 'newIndex', 'newForeignKey', 'newCheck']) await atB(tree + part, () => inB('tables', 'orders'));
    assert.deepEqual(titles.splice(-5), Array(5).fill('shop_test [B] orders'));
    answers.set('rocketbrain.desktop.viewEditor', ({ id }) => window.run('rocketbrain.db.tree.editorApply', { id, model: { name: 'made_view', definer: '', source: 'select label from orders' }, settings: { qualify: 'auto' } }));
    await atB(tree + 'newView', () => inB()); assert.deepEqual(await own('SELECT label FROM shop_test.made_view'), [['B shop_test']], 'a table without a schema is that of the schema of the view');
    const csv = path.join(place.root, 'customers.csv'); await fs.writeFile(csv, 'id,name\n2,second\n'); vscode.window.showOpenDialog = async () => [vscode.Uri.file(csv)];
    answers.set('rocketbrain.desktop.importData', async ({ id, from: [from], to = { source: window.idOf('B'), schema: 'shop_test' } }) => {
      const ask = (action, more) => window.run('rocketbrain.db.tree.transfer', { id, action, ...more }), made = await ask('target', { from, to, name: 'arrivals' }); assert.equal(made.error, undefined);
      return { list: [{ from: { ...from, header: true }, to: { ...to, table: made.table, existing: made.existing, columns: made.columns.map(column => ({ ...column, from: column.name })) } }] };
    });
    const imported = await window.watch(async () => { await connect(window, 'A'); const chosen = await inB('tables', 'customers'); await mark(); await window.onRow(tree + 'importFiles', chosen); }); assert.deepEqual([imported.said, await A.sent(about)], [['information: 1 row was copied to customers.'], []]);
    pick('auto.0.0');
    for (const [command, row, rows] of [['importFiles', () => inB('tables'), [['2', 'second']]], ['copyTable', orders, [[1, 'B shop_test', 1]]]]) {
      const arrived = await window.watch(async () => { await connect(window, 'A'); const chosen = await row(); await mark(); await window.onRow(tree + command, chosen); });
      assert.deepEqual([arrived.said, await A.sent(about), (await inB('tables', 'arrivals')).label], [['information: 1 row was copied to arrivals.'], [], 'arrivals'], command);
      assert.deepEqual((await own('SELECT * FROM shop_test.arrivals')).map(row => row.map(String)), rows.map(row => row.map(String)), command); await atB(tree + 'drop', () => inB('tables', 'arrivals'));
    }
    // Since 0.500 the rows go from one server to the other one, and both stay connected.
    const within = answers.get('rocketbrain.desktop.importData'); answers.set('rocketbrain.desktop.importData', request => within({ ...request, to: { source: window.idOf('B'), schema: 'shop_test' } }));
    const across = await window.watch(async () => window.onRow(tree + 'copyTable', await window.row('A', 'shop', 'tables', 'orders'))); answers.set('rocketbrain.desktop.importData', within);
    assert.deepEqual([across.said, await own('SELECT * FROM shop_test.arrivals'), ['A', 'B'].map(name => window.database.sources.isConnected(window.idOf(name)))], [['information: 1 row was copied to arrivals.'], [[1, 'A shop', 1]], [true, true]]);
    await atB(tree + 'drop', () => inB('tables', 'arrivals'));
    // The same table let go on the schema: the place is that of the row, also while only the other source is connected.
    answers.set('rocketbrain.desktop.importData', ({ to, ...request }) => { assert.deepEqual(to, { source: window.idOf('B'), schema: 'shop_test' }); return within({ ...request, to }); });
    const given = await window.row('A', 'shop', 'tables', 'orders'), target = await inB(), letGo = await window.watch(() => window.run(tree + 'dropInto', target, [target], { rows: [given] })); answers.set('rocketbrain.desktop.importData', within);
    assert.deepEqual([letGo.said, await own('SELECT * FROM shop_test.arrivals')], [['information: 1 row was copied to arrivals.'], [[1, 'A shop', 1]]]);
    await atB(tree + 'drop', () => inB('tables', 'arrivals'));
    assert.deepEqual([await own('SELECT * FROM shop_test.customers ORDER BY id'), await own('SELECT * FROM shop.customers')], [[[1, 'first'], [2, 'second']], [[1, 'first']]]);
    pick('0'); await atB(tree + 'truncate', () => inB('tables', 'orders')); assert.deepEqual([await own('SELECT COUNT(*) FROM shop_test.orders'), await own('SELECT label FROM shop.orders')], [[[0]], [['B shop']]]);
    pick('auto.0.0'); await atB(tree + 'dropPrimaryKey', () => inB('tables', 'made')); pick('never.0.0'); await atB(tree + 'drop', () => inB('tables', 'made')); pick('auto.0.0'); await atB(tree + 'drop', () => inB('views', 'made_view'));
    await atB(tree + 'drop', () => inB('tables', 'orders', 'indexes', 'ix_orders_label')); assert.deepEqual(await own("SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = 'shop_test' AND INDEX_NAME = 'ix_orders_label'"), [[0]]);
    assert.deepEqual((await B.objects()).filter(name => name.startsWith('shop_test.')).sort(), ['shop_test.customers', 'shop_test.order_labels', 'shop_test.orders', 'shop_test.remarks']);
    assert.deepEqual([...new Set(titles)].sort(), ['Confirm Drop [B]', 'Rename [B]', 'Truncate Table [B]', 'shop_test [B]']);
    assert.deepEqual((await window.drawn('B')).filter(line => /^shop_test \/ \w+ \/ /u.test(line)), ['customers', 'orders', 'remarks'].map(name => `shop_test / tables / ${name}`).concat('shop_test / views / order_labels'), 'the tree shows what is there now');
    // An action that hands on the bare name of a table brings its source to the front, and takes no table of another schema.
    const windows = asked => asked.filter(({ id }) => id !== 'rocketbrain.desktop.dataSourceStates'), { asked: designed } = await atB(explorer + 'modifyTable', () => window.row('B', 'shop', 'tables', 'orders')); assert.deepEqual([windows(designed).map(({ id }) => id), window.database.sources.front().id], [['rocketbrain.schema.editTable'], window.idOf('B')]);
    await connect(window, 'A'); const refused = await window.watch(async () => window.onRow(explorer + 'modifyTable', await orders())); assert.deepEqual([windows(refused.asked), refused.said, window.database.sources.front().id], [[], ['error: Database Explorer: This works in the default schema of the data source only. That is "shop" of B.'], window.idOf('A')]);
    assert.deepEqual([await A.objects(), window.trouble], [before, []]);
    t.after(async () => { for (const sql of ['DROP TABLE IF EXISTS shop_test.made', 'DROP VIEW IF EXISTS shop_test.made_view', 'RENAME TABLE shop_test.remarks TO shop_test.notes', "INSERT INTO shop_test.orders VALUES (1, 'B shop_test', 1)"]) await B.ask(sql).catch(() => {}); });
  });

  await t.test('Drop of a folder and of a schema is for what is there now, also what another client made', async t => {
    const { window } = await start(t), { answers } = window.editor, { user, host } = B.identity, lists = []; await B.ask('GRANT ALL PRIVILEGES ON crm.* TO ?@?', [user, host]); t.after(() => B.ask('DROP DATABASE IF EXISTS crm'));
    await connect(window, 'B'); await connect(window, 'A'); await mark();
    answers.set('rocketbrain.desktop.createDatabaseObjectDialog', () => ({ action: 'ok', name: 'crm', sql: 'CREATE SCHEMA `crm`;' }));
    const made = await window.watch(async () => window.onRow('rocketbrain.db.explorer.newSchema', await window.row('B'))); await window.settled(); assert.deepEqual(made.said, []); assert.deepEqual(await A.sent(/crm/u), []);
    await B.ask('CREATE TABLE crm.first (id INT PRIMARY KEY)'); assert.deepEqual((await window.watch(async () => window.onRow('rocketbrain.db.explorer.refresh', await window.row('B', 'crm')))).said, []); await window.settled();
    const folder = await window.row('B', 'crm', 'tables'); await B.ask('CREATE TABLE crm.second (id INT PRIMARY KEY, first_id INT, FOREIGN KEY (first_id) REFERENCES crm.first (id))');
    answers.set('rocketbrain.desktop.statements', ({ texts }) => { lists.push(texts['never.0.0']); return { key: 'never.0.0', text: texts['never.0.0'] }; });
    assert.deepEqual((await window.watch(() => window.onRow('rocketbrain.db.tree.drop', folder))).said, []); await window.settled();
    assert.deepEqual([lists.splice(0), await B.ask("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = 'crm'")], [['use crm;\n\ndrop table second;\n\ndrop table first;'], []]);
    assert.deepEqual((await window.watch(async () => window.onRow('rocketbrain.db.tree.drop', await window.row('B', 'crm')))).said, []); assert.deepEqual([lists, await B.ask("SHOW DATABASES LIKE 'crm'")], [['drop schema crm;'], []]);
    assert.deepEqual([(await A.objects()).length, (await B.objects()).length], [8, 8]);
  });

  await t.test('A console that shares the connection of Database Explorer takes no data tab to another schema, and keeps its transaction while B is connected', async t => {
    const { window } = await start(t, { sessionControl: 'single-shared' }), { editor, database } = window, before = await A.ask('SELECT id, text FROM shop.notes'); await connect(window, 'A');
    const document = await window.console('A', 'select 1;\n'), run = async text => { editor.change(document, text); await document.save(); return window.execute(document); }, press = async command => { await window.vscode.window.showTextDocument(document); await window.run(command, document.uri); await window.settled(); };
    assert.deepEqual(await window.table(async () => window.onRow('rocketbrain.db.tree.editData', await window.row('A', 'shop', 'tables', 'orders'))), { at: 'A / shop / orders', rows: [['1', 'A shop', '1']] });
    await window.execute(document); const observed = await window.run('rocketbrain.consoleToolbar.schemaState', document.uri); await window.run('rocketbrain.consoleToolbar.setSchema', { resource: document.uri, observed, schema: 'shop_test' });
    assert.deepEqual((await run('select database(), label from orders;\n')).rows, [['shop_test', 'A shop_test']], 'the console works in the other schema now');
    // The row has a new label, so that one can see when the tab was read again.
    const tab = () => database.results().find(item => item.surface === 'table' && !item.closing), label = value => A.ask('UPDATE shop.orders SET label = ? WHERE id = 1', [value]), shown = () => tab().result?.rows[0][1]; t.after(() => label('A shop')); await label('A shop, later');
    editor.press({ type: 'reloadTable', id: tab().id }); for (let turn = 0; shown() === 'A shop' && turn < 200; turn++) await delay(50); assert.deepEqual([tab().error, shown()], [undefined, 'A shop, later']);

    await press('rocketbrain.beginTransaction'); assert.equal((await run("insert into shop.notes values (9, 'not committed');\n")).error, undefined); await connect(window, 'B'); assert.equal(database.sources.front().id, window.idOf('B'));
    assert.deepEqual((await run('select text from shop.notes where id = 9;\n')).rows, [['not committed']], 'it is the same session'); assert.deepEqual(await A.ask('SELECT id, text FROM shop.notes'), before, 'nobody else sees it');
    await press('rocketbrain.rollback'); assert.deepEqual([(await run('select text from shop.notes where id = 9;\n')).rows, await B.sent(/not committed|shop\.notes where/u)], [[], []]); assert.deepEqual(await window.deactivate('A'), []); assert.equal(await A.connections(), 0);
  });

  // The last one: B does not come back.
  await t.test('A Refresh that fails leaves the rows, and says why', async t => {
    const { window } = await start(t);
    await connect(window, 'B'); await B.stop();
    assert.deepEqual(await window.refresh('B'), ['error: B: Connection refused: connect.'], 'a balloon with the name of the source, and nothing twice');
    assert.deepEqual(await window.drawn('B'), ROWS.map(line => /(?:tables|views) \/ /u.test(line) ? `${line} (last known)` : line)); // Since 0.496
    assert.deepEqual([await window.source('B'), window.database.sources.errorOf(window.idOf('B')).kind], [SOURCE.connected, 'refused']);
    await connect(window, 'A');
    assert.deepEqual([await window.source('A'), await window.drawn('A')], [SOURCE.connected, ROWS]);
  });
});
