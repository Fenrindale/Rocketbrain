'use strict';

// Several MySQL and MariaDB data sources of one window on real servers that are equal but for their rows (test/several-sources-host.js): what
// the tree shows of each, which server a console, a window or a row asks, and what is left on the disk. Runs with
// ROCKETBRAIN_SEVERAL_SOURCES_LIVE=1.
//
// The expectations hold what the app does now. Where a step of the work on several data sources is to change one, the line begins its comment
// with the number of that step, so that the step changes that line and nothing else: 2 the state of a source in the tree, 3 rows that stay there
// and actions that connect by themselves, 4 several connected sources. "Since 0.496" marks what the first step changed.
const assert = require('node:assert/strict'), { test } = require('node:test'), { setTimeout: delay } = require('node:timers/promises');
const { SCHEMAS, createPlace, startServers } = require('./several-sources-host');

const SOURCE = { connected: { count: '1 of 4', active: true, icon: 'database' }, plain: { count: undefined, active: false, icon: 'database' } };
const ROWS = ['shop', 'shop / tables (3)', 'shop / tables / customers', 'shop / tables / notes', 'shop / tables / orders', 'shop / views (1)', 'shop / views / order_labels'];
const PARTS = ['columns (3)', 'columns / id (int(11))', 'columns / label (varchar(40) = NULL)', 'columns / customer_id (int(11) = NULL)', 'keys (1)', 'keys / PRIMARY ((id))',
  'foreign keys (1)', 'foreign keys / fk_orders_customer ((customer_id) → customers (id))', 'indexes (3)', 'indexes / PRIMARY ((id) UNIQUE)', 'indexes / fk_orders_customer ((customer_id))', 'indexes / ix_orders_label ((label))'];
const NOT_CONNECTED = 'B is not connected in Database Explorer. Connect it there first.', PROFILES = 'workspace state: rocketbrain.database.profiles.v1';

test('Several data sources in one window', { skip: process.env.ROCKETBRAIN_SEVERAL_SOURCES_LIVE !== '1', timeout: 900000 }, async t => {
  const servers = await startServers(t), { A, B } = servers;
  const each = async ask => Object.fromEntries(await Promise.all(Object.entries(servers).map(async ([name, server]) => [name, await ask(server)])));
  const mark = () => each(server => server.mark()), sent = wanted => each(server => server.sent(wanted)), connections = () => each(server => server.connections());
  /** A window with the data sources A and B, neither of them connected. */
  const start = async (t, more) => { const place = await createPlace(t), window = await place.open(); await window.addSource(A, more); await window.addSource(B, more); await mark(); return { place, window }; };

  const connect = async (window, name) => assert.deepEqual(await window.refresh(name), []);

  await t.test('Database Explorer shows the source that is connected, and the other one goes', async t => {
    const { window } = await start(t);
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
    assert.deepEqual(await window.source('A'), SOURCE.plain); // 4: connected still
    assert.deepEqual(await window.drawn('A'), []); // 3: ROWS
    assert.deepEqual(await connections(), { A: 0, B: 1 }); // 4: { A: 1, B: 1 }
    assert.deepEqual(await A.sent(), [], 'B is read from its own server');

    assert.deepEqual(await window.deactivate('B'), []);
    assert.deepEqual([await window.source('B'), await connections()], [SOURCE.plain, { A: 0, B: 0 }]);
    assert.deepEqual(await window.drawn('B'), []); // 3: ROWS
    assert.deepEqual(window.view.lost, [], 'every row that was fired is one the tree has drawn');
  });

  await t.test('Consoles of two sources work on their own servers, whatever the tree is connected to', async t => {
    const { window } = await start(t);
    await connect(window, 'A'); await mark();
    const consoles = { A: await window.console('A', 'select label from orders;\n'), B: await window.console('B', 'select id, label from orders;\n') };
    assert.deepEqual([await window.execute(consoles.A), await window.execute(consoles.B)], [{ rows: [['A shop']] }, { rows: [[1, 'B shop']] }]);
    assert.deepEqual(await sent(/from orders/u), { A: ['select label from orders'], B: ['select id, label from orders'] });
    assert.deepEqual([await window.source('A'), await window.source('B')], [SOURCE.connected, SOURCE.plain]); // 4: a console connects its source in the tree too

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
    // These rows were drawn while B was connected. From step 3 on they stay in the tree; until then a row of the source itself, a bookmark or a result tab does.
    await connect(window, 'B');
    const table = await window.row('B', 'shop', 'tables', 'orders'), { asked: [marked] } = await window.watch(() => window.onRow('rocketbrain.db.tree.key.bookmark', table));
    assert.deepEqual([marked.id, marked.args[0].databaseRow], ['rocketbrain.bookmarks.toggleResource', { source: window.idOf('B'), sourceName: 'B', kind: 'table', schema: 'shop', name: 'orders' }]);
    await connect(window, 'A'); await mark();

    // Since 0.496 none of them is answered from A, which has a table of the same name.
    const usages = await window.watch(() => window.run('rocketbrain.sql.findUsages', table));
    assert.deepEqual(usages, { said: [`error: Find Usages: ${NOT_CONNECTED}`], asked: [] }); // 3: the console of B
    for (const row of [table, await window.row('B')]) {
      const search = await window.watch(() => window.run('rocketbrain.db.searchRows', row));
      assert.deepEqual(search, { said: [`error: ${NOT_CONNECTED}`], asked: [] }); // 3: the window of the search, with B
    }
    assert.deepEqual(await sent(/like '%shop%'/iu), { A: [], B: [] }); // 3: B is asked
    const bookmark = await window.table(() => window.run('rocketbrain.db.tree.key.openBookmark', marked.args[0].databaseRow));
    assert.deepEqual(bookmark, { error: `error: ${NOT_CONNECTED}` }); // 3: { at: 'B / shop / orders', rows }
    const data = await window.table(() => window.run('rocketbrain.db.tree.editData', table));
    assert.deepEqual(data, { error: 'error: The selected database catalog is disconnected or changed. Refresh and select it again.' }); // 3: { at: 'B / shop / orders', rows }
    assert.deepEqual([await sent(/orders/u).then(all => all.B), await window.source('A')], [[], SOURCE.connected]);
  });

  await t.test('Two schemas of the same structure on one server', async t => {
    const { window } = await start(t), { answers } = window.editor;
    await window.console('A', 'select label from orders;\n'); await connect(window, 'A');
    answers.set('quickPick', items => items.filter(item => SCHEMAS.includes(item.label)));
    await window.onRow('rocketbrain.db.explorer.selectSchema', await window.row('A')); await window.settled();
    assert.equal((await window.source('A')).count, '2 of 4');
    assert.deepEqual(await window.drawn('A'), [...ROWS, ...ROWS.map(line => line.replace('shop', 'shop_test'))]);
    const [shop, twin] = await Promise.all(SCHEMAS.map(schema => window.row('A', schema, 'tables', 'orders')));
    assert.deepEqual([(await window.view.children(shop)).length > 0, (await window.view.children(twin)).length > 0], [true, false]); // 3: both have columns and keys
    await mark();
    assert.deepEqual([await window.table(() => window.onRow('rocketbrain.db.tree.editData', shop)), await window.table(() => window.onRow('rocketbrain.db.tree.editData', twin))],
      [{ at: 'A / shop / orders', rows: [['1', 'A shop', '1']] }, { at: 'A / shop_test / orders', rows: [['1', 'A shop_test', '1']] }]);
    const usages = await window.watch(() => window.run('rocketbrain.sql.findUsages', twin));
    // The console works in shop. Since 0.496 its statement is not shown as a usage of the table in the other schema.
    assert.deepEqual(usages.asked.map(({ args: [{ lines }] }) => lines?.[0]), ['Cannot search for usages from this location.']); // 2: that schema is read too, and nothing is found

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
    assert.deepEqual([await window.drawn('A'), await window.drawn('B')], [[], []]); // 3: [[], ROWS]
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
    assert.deepEqual([(await sent(/orders|customers/u)).A, (await sent(/^SELECT t\.\*\s+FROM (?:orders|customers)/u)).B.length], [[], 2]); assert.deepEqual(editor.messages, []);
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
