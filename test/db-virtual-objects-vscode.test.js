'use strict';

// Virtual foreign keys, columns and views in Database Explorer and its windows (src/db/virtual-objects-vscode.js, virtual-rows-vscode.js, virtual-table-parts.js), with the
// sources of two servers that hold the same names. The file is a real one in a folder of its own.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { mysqlModel } = require('../src/db/mysql-table-model');
const { registerTreeObjects } = require('../src/db/tree-objects-vscode');
const { createVirtualObjects, namedFile, RULES } = require('../src/db/virtual-objects-vscode');
const { parseExternal, contentsOf } = require('../src/db/virtual-objects');
const { placeValue, treePlace, virtualValue } = require('../src/db/tree-place');
const { rowWindow, wholeTable } = require('./helpers/row-window');

const shop = letter => [wholeTable('shelf', 'id', 'label'), wholeTable('book', 'id', 'title'), wholeTable('loan', 'nr', 'book_id', 'shelf_id', `days_${letter}`)];
const servers = () => Object.fromEntries(['a', 'b'].map(letter => [letter, { shown: ['shop', 'crm'], schemas: { shop: shop(letter), crm: [wholeTable('note', 'id')] } }]));
/** What SHOW CREATE TABLE says of a table of these servers, as the Modify window reads it. */
const modelOf = table => ({ dialect: 'mysql', facts: {}, tables: [], model: mysqlModel(`CREATE TABLE \`${table.name}\` (${table.columns.map(({ name, primaryKey }) => `\`${name}\` int(11) ${primaryKey ? 'NOT NULL' : 'DEFAULT NULL'}`).join(', ')}, PRIMARY KEY (\`${table.columns[0].name}\`)) ENGINE=InnoDB`) });
const labels = rows => rows.map(row => `${row.label}${row.description ? ` ${row.description}` : ''}`);

/** The window with the store in it. `answers` are what the user picks in the file window and in messages. */
async function start(t, { files = {} } = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-virtual-')), said = [], asked = [], answers = [], configuration = {}, changedSettings = [];
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true }); fs.writeFileSync(path.join(folder, name), text); }
  const memory = new Map(), windows = []; let tools, objects;
  const window = rowWindow({ servers: servers(), register(vscode, own) {
    vscode.workspace.isTrusted = true; vscode.Uri = { ...vscode.Uri, file: fsPath => ({ scheme: 'file', fsPath, path: `/${fsPath.replaceAll('\\', '/')}`, toString: () => `file:///${fsPath}` }) };
    vscode.workspace.getConfiguration = () => ({ get: (key, usual) => configuration[key] ?? usual });
    vscode.workspace.onDidChangeConfiguration = listener => { changedSettings.push(listener); return { dispose() {} }; };
    vscode.window.showSaveDialog = async options => { asked.push(options); return answers.shift(); };
    vscode.window.showInformationMessage = async (text, ...actions) => { said.push(text); return answers.shift(); };
    vscode.window.showWarningMessage = vscode.window.showErrorMessage = async text => { said.push(text); };
    objects = createVirtualObjects(vscode, { sources: own.sources, memento: { get: key => memory.get(key), update: async (key, value) => { memory.set(key, value); } }, folder: () => folder,
      openQuery: async (id, view) => { own.opened.push(['view', id, view]); } });
    own.tree.attachVirtualObjects(objects); own.database.databaseExplorerChildren = row => own.tree.getChildren(row);
    const dependencies = { database: own.database, dbConnections: { list: () => own.rows, liveConsoles: { find: () => undefined, ofNode: () => undefined } }, objectSources: { ...own.objects, sourceReaders: id => ({ ...own.objects.sourceReaders(id), tableModel: async ({ schema, name }) => modelOf(own.servers[own.letterOf(id)].schemas[schema].find(table => table.name === name)) }) }, virtualObjects: objects };
    tools = registerTreeObjects({ subscriptions: [] }, vscode, { ...dependencies, generator: {} });
  } });
  t.after(() => { objects.dispose(); window.close(); fs.rmSync(folder, { recursive: true, force: true }); });
  // The windows of the workbench: each is told as it is opened, and answered by the test.
  const execute = window.vscode.commands.executeCommand;
  window.vscode.commands.executeCommand = async (id, ...values) => /^rocketbrain\.desktop\.(?:tableEditor|viewEditor|renameObject)$/u.test(id) ? windows.shift()?.(values[0]) : window.commands?.has(id) ? window.run(id, ...values) : execute(id, ...values);
  await window.keep('a', 'b');
  const file = path.join(folder, 'external-data-A.xml'), read = () => contentsOf(parseExternal(fs.readFileSync(file, 'utf8')));
  return { window, objects, tools, folder, file, read, said, asked, answers, windows, configuration, changedSettings, memory, uri: name => window.vscode.Uri.file(path.join(folder, name)) };
}
const children = async (window, row) => window.tree.getChildren(row);

test('New > Virtual Foreign Key asks for the file once, and the folder and its key stand below the table', async t => {
  const { window, objects, file, read, said, asked, answers, windows, uri } = await start(t);
  const column = await window.row('A', 'shop', 'tables', 'loan', 'columns', 'book_id'); let request;
  // Without an answer to the question for the file the window stays, and nothing was written.
  windows.push(async given => {
    request = given; const key = { id: 'n1', name: 'loan_book', table: 'book', columns: [{ column: given.model.columns[1].id, target: 'id' }] };
    const apply = virtualKeys => window.run('rocketbrain.db.tree.editorApply', { id: given.id, model: given.model, settings: {}, virtual: { virtualColumns: [], virtualKeys } });
    assert.match((await apply([{ ...key, table: '' }])).error, /Choose a target table/u); assert.match((await apply([{ ...key, columns: [] }])).error, /at least one column/u);
    answers.push(undefined); assert.deepEqual(await apply([key]), { stays: true }); assert.equal(fs.existsSync(file), false);
    answers.push(uri('external-data-A.xml')); return apply([key]);
  });
  const outcome = await window.run('rocketbrain.db.tree.newVirtualForeignKey', column); assert.deepEqual([outcome, said], [{ state: 'applied' }, []]);
  assert.deepEqual([request.title, request.virtual.add, request.virtual.isOnly, request.virtual.targets.map(table => table.name)], ['Modify', { kind: 'virtualKeys', columns: ['book_id'] }, false, ['shelf', 'book', 'loan']]);
  assert.deepEqual(asked.map(({ title }) => title), ['Save external data for A', 'Save external data for A']); assert.equal(path.basename(asked[0].defaultUri.fsPath), 'external-data-A.xml');
  assert.deepEqual(read().tables.map(({ path: at, keys }) => [at, keys.map(({ name, target, from, to }) => [name, target, from, to])]), [[['shop', 'loan'], [['loan_book', ['shop', 'book'], ['book_id'], ['id']]]]]);
  const table = await window.row('A', 'shop', 'tables', 'loan'), below = await children(window, table), folder = below.at(-1);
  assert.deepEqual([folder.label, folder.description, virtualValue(folder), treePlace(folder)], ['virtual foreign keys', '1', 'rocketbrain.virtual.keys.one', undefined]);
  const [key] = await folder.children(); assert.deepEqual([key.label, virtualValue(key), key.tooltip], ['loan_book', 'rocketbrain.virtual.key', '(book_id) → book (id)']);
  assert.equal(window.tree.getTreeItem(folder).contextValue.split('#')[0], 'rocketbrain.virtual.keys.one.external'); assert.match(window.tree.getTreeItem(table).contextValue, /^rocketbrain\.tree\.mysql\.table\.external(?:#|$)/u);
  // The same table of the other source has none.
  assert.equal((await children(window, await window.row('B', 'shop', 'tables', 'loan'))).some(row => row.virtualKind), false);
  assert.deepEqual(said, []); assert.equal(placeValue(treePlace(table)), 'rocketbrain.tree.mysql.table'); assert.deepEqual(objects.edgesOf('nobody', {}), []);
});

const FILE = `<?xml version="1.0" encoding="UTF-8"?>
<data>
  <object-set>
    <schema path="shop"><view name="late" query="select nr from loan where nr &gt; 4"/></schema>
    <table path="shop.loan">
      <column name="weeks" expr="nr / 7"/>
      <table path="shop.book" name="loan_book" from="book_id" to="id"/>
      <table path="shop.gone" name="lost" from="shelf_id" to="id"/>
      <table path="shop.book" from="nr" to="id"/>
    </table>
  </object-set>
</data>
`;

test('a file that came after the first look is used without a question, and keeps what it has', async t => {
  for (const isOpen of [false, true]) {
    const { window, objects, file, read, said, asked, windows } = await start(t), column = await window.row('A', 'shop', 'tables', 'loan', 'columns', 'book_id'), names = () => read().tables.flatMap(({ keys }) => keys.map(({ name }) => name ?? ''));
    await objects.ready(window.ids.a); const come = () => fs.writeFileSync(file, FILE); if (!isOpen) come(); let had;
    windows.push(given => {
      had = given.virtual.virtualKeys.length; if (isOpen) come(); const { virtualColumns, virtualKeys } = structuredClone(given.virtual);
      return window.run('rocketbrain.db.tree.editorApply', { id: given.id, model: given.model, settings: {}, virtual: { virtualColumns, virtualKeys: [...virtualKeys, { id: 'n1', name: 'second_book', table: 'book', columns: [{ column: given.model.columns[1].id, target: 'id' }] }] } });
    });
    const outcome = await window.run('rocketbrain.db.tree.newVirtualForeignKey', column); assert.deepEqual([outcome, said, asked, had], [{ state: 'applied' }, [], [], isOpen ? 0 : 3]);
    assert.deepEqual(names().sort(), ['', 'loan_book', 'lost', 'second_book']);
  }
});

test('Drop and Modify change the file only, and Undo brings a key back', async t => {
  const { window, read, said, answers, windows, file } = await start(t, { files: { 'external-data-A.xml': FILE } });
  const table = await window.row('A', 'shop', 'tables', 'loan'), schema = await window.row('A', 'shop');
  await window.tree.virtualObjects.ready(window.ids.a);
  const below = async () => (await children(window, table)).filter(row => row.virtualKind);
  assert.deepEqual(labels(await below()), ['virtual columns 1', 'virtual foreign keys 3']);
  const views = (await children(window, schema)).find(row => row.virtualKind === 'view'); assert.deepEqual([views.label, (await views.children()).map(row => row.label)], ['virtual views', ['late']]);
  const keys = await (await below())[1].children();
  // A key without a name shows what it says, and one whose table is gone says so.
  assert.deepEqual(labels(keys), ['loan_book', 'lost There is no table gone.', '(nr) → book (id)']); assert.equal(keys[1].iconPath.id, 'warning');
  assert.deepEqual(window.tree.virtualObjects.documentationOf(keys[1]).lines, ['(shelf_id) → gone (id)', 'There is no table gone.']);
  assert.deepEqual(window.tree.virtualObjects.documentationOf(keys[0]).rows, [['Data Source', 'A'], ['Schema', 'shop'], ['Table', 'loan'], ['Virtual Foreign Key', 'loan_book']]);

  windows.push(async request => {
    assert.deepEqual([request.virtual.chosen, request.virtual.virtualKeys.map(key => key.table)], [{ kind: 'virtualKeys', id: 'vk1' }, ['book', 'gone', 'book']]);
    const { virtualColumns, virtualKeys } = structuredClone(request.virtual); virtualKeys[0].name = 'renamed_key'; virtualColumns[0].expression = 'nr / 14';
    return window.run('rocketbrain.db.tree.editorApply', { id: request.id, model: request.model, settings: {}, virtual: { virtualColumns, virtualKeys } });
  });
  assert.deepEqual(await window.run('rocketbrain.db.virtual.modify', keys[0]), { state: 'applied' });
  const now = () => read().tables[0]; assert.deepEqual([now().columns[0].expression, now().keys.map(key => key.name)], ['nr / 14', ['renamed_key', 'lost', undefined]]);
  assert.equal(window.servers.a.changed?.length ?? 0, 0);

  const again = await (await below())[1].children(); answers.push('Undo');
  assert.deepEqual(await window.run('rocketbrain.db.virtual.drop', again[2]), { state: 'dropped' }); await new Promise(resolve => setTimeout(resolve, 60));
  assert.match(said.pop(), /The virtual foreign key was dropped\. The server was not changed\./u); assert.equal(now().keys.length, 3);
  await window.run('rocketbrain.db.virtual.drop', (await below())[1]); assert.match(said.pop(), /3 virtual objects were dropped/u); assert.deepEqual(now().keys, []);
  assert.deepEqual(labels(await below()), ['virtual columns 1']);
  // A row that is still on the screen while its part is gone is told, and the file stays as it is.
  const text = fs.readFileSync(file, 'utf8'); await window.run('rocketbrain.db.virtual.drop', again[0]); assert.match(said.pop(), /no longer in the file/u); assert.equal(fs.readFileSync(file, 'utf8'), text);
});

test('a virtual view has a window of its own and opens as rows', async t => {
  const { window, read, windows, said } = await start(t, { files: { 'external-data-A.xml': FILE } });
  const schema = await window.row('A', 'shop'); await window.tree.virtualObjects.ready(window.ids.a);
  const apply = (request, name, source) => window.run('rocketbrain.db.tree.editorApply', { id: request.id, model: { name, source }, settings: {} });
  windows.push(async request => {
    assert.deepEqual([request.title, request.family, request.name, request.source], ['Create', 'virtual', 'virtual_view_name', '']); assert.deepEqual(await window.run('rocketbrain.db.tree.editorPreview', { id: request.id, model: { name: 'x', source: 'y' } }), { text: '' });
    assert.match((await apply(request, 'late', 'select 1')).error, /already a virtual view named late/u); assert.match((await apply(request, 'soon', ' ')).error, /Enter a query/u); return apply(request, 'soon', 'select nr from loan');
  });
  assert.deepEqual(await window.run('rocketbrain.db.tree.newVirtualView', schema), { state: 'applied' }); assert.deepEqual(read().schemas[0].views.map(view => view.name), ['late', 'soon']);
  const folder = (await children(window, schema)).find(row => row.virtualKind === 'view'), [late] = await folder.children();
  windows.push(async request => { assert.deepEqual([request.title, request.name, request.source], ['Modify', 'late', 'select nr from loan where nr > 4']); return apply(request, 'later', request.source); });
  assert.deepEqual(await window.run('rocketbrain.db.virtual.modify', late), { state: 'applied' }); assert.deepEqual(read().schemas[0].views.map(view => view.name), ['later', 'soon']);
  await window.run('rocketbrain.db.virtual.editData', (await folder.children())[0]); assert.deepEqual(window.opened.at(-1), ['view', window.ids.a, { schema: 'shop', name: 'late', query: 'select nr from loan where nr > 4' }]);
  await window.run('rocketbrain.db.virtual.goToDdl', late); assert.match(said.pop(), /has no DDL/u);
});

test('completion, the grid and the diagram get the keys of the file and of the rule, and the catalog stays as the server gave it', async t => {
  const { window, objects, configuration, changedSettings } = await start(t, { files: { 'external-data-A.xml': FILE } }), { a, b } = window.ids;
  await objects.ready(a); const catalog = window.sources.peek(a, 'shop') ?? await window.sources.load(a, 'shop'), before = JSON.stringify(catalog), said = [];
  const loan = given => given.tables.find(table => table.name === 'loan'), links = given => loan(given).foreignKeys.map(key => [key.name, key.columns, key.referencedTable, key.referencedColumns]);
  const seen = objects.withKeys(catalog, a); assert.deepEqual(links(seen), [['loan_book', ['book_id'], 'book', ['id']], [undefined, ['nr'], 'book', ['id']], [undefined, ['shelf_id'], 'shelf', ['id']]]);
  // The same catalog gives the same copy, as completion compares them.
  assert.equal(objects.withKeys(catalog, a), seen); assert.equal(JSON.stringify(catalog), before); assert.equal(loan(catalog).foreignKeys.length, 0);
  assert.deepEqual((await objects.linksOf(a, { schema: 'shop', table: 'loan' })).map(({ table, columns, referenced, incoming }) => [table, columns, referenced, incoming]), [['book', ['book_id'], ['id'], false], ['book', ['nr'], ['id'], false], ['shelf', ['shelf_id'], ['id'], false]]);
  assert.deepEqual((await objects.linksOf(a, { schema: 'shop', table: 'shelf' })).map(({ table, columns, referenced, incoming, isByName }) => [table, columns, referenced, incoming, isByName]), [['loan', ['id'], ['shelf_id'], true, true]]);
  assert.deepEqual(objects.edgesOf(a, catalog).map(({ kind, child, parent, pairs, key }) => [kind, child, parent, pairs, key]), [['virtual', 'loan', 'book', [{ child: 'book_id', parent: 'id' }], 'loan_book'], ['virtual', 'loan', 'book', [{ child: 'nr', parent: 'id' }], undefined], ['rule', 'loan', 'shelf', [{ child: 'shelf_id', parent: 'id' }], undefined]]);
  // The other source has only what the rule says.
  const other = await window.sources.load(b, 'shop'); await objects.ready(b); assert.deepEqual(links(objects.withKeys(other, b)).map(key => key[2]), ['book', 'shelf']);
  // Without rules only the file counts. Whoever shows them is told.
  const listening = objects.onDidChange(event => said.push(event)); configuration[RULES] = []; for (const tell of changedSettings) tell({ affectsConfiguration: key => key === RULES }); listening.dispose();
  assert.deepEqual([said, links(objects.withKeys(catalog, a)).map(key => key[2]), objects.withKeys(other, b) === other], [[{}], ['book', 'book'], true]);
});

test('a table and a column that get another name in Rocketbrain get it in the file as well', async t => {
  const { objects, read, window, said } = await start(t, { files: { 'external-data-A.xml': FILE } }), { a } = window.ids;
  await objects.renamed(a, { kind: 'column', schema: 'shop', table: 'book', name: 'id' }, 'nr'); await objects.renamed(a, { kind: 'table', schema: 'shop', name: 'loan' }, 'lending'); await objects.renamed(a, { kind: 'table', schema: 'crm', name: 'book' }, 'other');
  const [table] = read().tables; assert.deepEqual([table.path, table.keys.map(key => [key.target.join('.'), key.to])], [['shop', 'lending'], [['shop.book', ['nr']], ['shop.gone', ['id']], ['shop.book', ['nr']]]]);
  // Another kind of object is none of the file, and a source without a file has nothing to do.
  await objects.renamed(a, { kind: 'index', schema: 'shop', table: 'book', name: 'id' }, 'x'); await objects.renamed(window.ids.b, { kind: 'table', schema: 'shop', name: 'loan' }, 'x'); assert.deepEqual(said, []);
});

test('Store table relation gives a key a name that is free, and the tree has it at once', async t => {
  const { window, objects, read, said, tools } = await start(t, { files: { 'external-data-A.xml': FILE } }), { a } = window.ids, relation = { schema: 'shop', table: 'loan', from: ['shelf_id'], targetSchema: 'shop', target: 'shelf', to: ['id'] }; void tools; let refreshed = 0;
  window.tree.onDidChangeTreeData(() => { refreshed++; });
  assert.equal(await objects.storeRelation(a, relation), true); assert.equal(await objects.storeRelation(a, { ...relation, target: 'book', from: ['nr'] }), true); assert.equal(await objects.storeRelation(a, relation), true);
  assert.deepEqual(read().tables[0].keys.slice(3).map(({ name, target, from, to }) => [name, target.join('.'), from, to]), [['loan_shelf_fk', 'shop.shelf', ['shelf_id'], ['id']], ['loan_book_fk', 'shop.book', ['nr'], ['id']], ['loan_shelf_fk2', 'shop.shelf', ['shelf_id'], ['id']]]);
  assert.match(said[0], /relation of loan and shelf is stored as the virtual foreign key loan_shelf_fk in external-data-A\.xml/u); assert.ok(refreshed >= 3);
});

test('a file that is wrong is told once, is not written over, and .idea names where DataGrip keeps its own', async t => {
  const { window, objects, file, said } = await start(t, { files: { 'external-data-A.xml': '<data><object-set>' } }), { a } = window.ids;
  await objects.ready(a); await objects.refresh(a); assert.equal(said.length, 1); assert.match(said[0], /^A: .*\(external-data-A\.xml\)$/u);
  await assert.rejects(objects.change(a, [{ kind: 'view', address: { schema: 'shop' }, after: { name: 'v', query: 'select 1' } }]), /external-data-A\.xml/u); assert.equal(fs.readFileSync(file, 'utf8'), '<data><object-set>');
  const names = `<?xml version="1.0"?><project><component><data-source name="B"><jdbc-additional-properties><property name="EXTERNAL_DATA_PATH" value="$PROJECT_DIR$/kept/b.xml"/></jdbc-additional-properties></data-source><data-source name="A"/></component></project>`;
  assert.equal(namedFile(names, 'B', path.resolve('X')), path.resolve('X', 'kept', 'b.xml')); assert.equal(namedFile(names, 'A', 'X'), undefined); assert.equal(namedFile('<project', 'B', 'X'), undefined);
  const other = await start(t, { files: { '.idea/dataSources.xml': names, 'kept/b.xml': FILE } }); await other.objects.ready(other.window.ids.b);
  assert.equal(await other.objects.fileOf(other.window.ids.b), path.join(other.folder, 'kept', 'b.xml')); assert.equal(await other.objects.fileOf(other.window.ids.a), undefined);
});
