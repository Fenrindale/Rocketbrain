'use strict';

// A data source made of SQL files (docs/desktop-04820-ddl-data-source.md).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { readDdl } = require('../src/db/ddl-files');
const { createDdlStore, createDdlTree, readSource, registerDdlSources, withDdlSources } = require('../src/db/ddl-sources');

const read = (text, dialect) => readDdl([{ file: 'a.sql', text }], { dialect }).schemas;
const columns = object => object.columns.map(column => [column.name, column.type, ...['primaryKey', 'foreignKey', 'autoIncrement'].filter(flag => column[flag]), ...column.nullable === false ? ['not null'] : [], ...column.defaultValue ? [`= ${column.defaultValue}`] : []]);
const plain = parts => parts.map(({ at, ...part }) => part);

test('a dump of mysqldump: its versioned comments, enums, keys, checks, triggers behind DELIMITER and views', () => {
  const [schema] = read("/*!40101 SET NAMES utf8 */;\nDROP TABLE IF EXISTS `orders`;\nCREATE TABLE `orders` (\n  `id` int(11) unsigned NOT NULL AUTO_INCREMENT,\n  `kind` enum('a;b','c''d') NOT NULL DEFAULT 'a;b',\n  `total` decimal(10,2) DEFAULT 0.00 COMMENT 'sum; of',\n"
    + "  `made` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),\n  `who` int(11) DEFAULT NULL,\n  PRIMARY KEY (`id`),\n  UNIQUE KEY `by_kind` (`kind`,`who`),\n  KEY `who_ix` (`who`),\n  KEY `part` (`kind`(10)),\n  CONSTRAINT `orders_fk` FOREIGN KEY (`who`) REFERENCES `people` (`id`) ON DELETE CASCADE,\n  CONSTRAINT `pos` CHECK (`total` >= 0)\n) ENGINE=InnoDB;\n"
    + "DELIMITER ;;\n/*!50003 CREATE*/ /*!50017 DEFINER=`root`@`localhost`*/ /*!50003 TRIGGER `t1` BEFORE INSERT ON `orders` FOR EACH ROW BEGIN SET NEW.total = 1; IF 1 THEN SET @a = 1; END IF; END */;;\nDELIMITER ;\n/*!50001 CREATE VIEW `v` AS select `orders`.`id` AS `id`, total from `orders` */;\n", 'mysql');
  const [orders, view] = schema.objects;
  assert.equal(schema.name, 'default');
  assert.deepEqual(columns(orders), [['id', 'int(11) unsigned', 'primaryKey', 'autoIncrement', 'not null'], ['kind', "enum('a;b','c''d')", 'not null', "= 'a;b'"], ['total', 'decimal(10,2)', '= 0.00'], ['made', 'timestamp', '= current_timestamp()'], ['who', 'int(11)', 'foreignKey', '= NULL']]);
  assert.deepEqual(plain(orders.keys), [{ name: undefined, columns: ['id'], primary: true, number: 1 }, { name: 'by_kind', columns: ['kind', 'who'] }]);
  assert.deepEqual([orders.foreignKeys, orders.checks], [[{ name: 'orders_fk', columns: ['who'], table: 'people', referenced: ['id'] }], [{ name: 'pos', text: '`total` >= 0' }]]);
  assert.deepEqual(orders.indexes, [{ name: 'who_ix', columns: ['who'], unique: false }, { name: 'part', columns: ['kind'], unique: false }]);
  assert.deepEqual(plain(orders.triggers), [{ name: 't1', event: 'INSERT', when: 'BEFORE' }]);
  assert.deepEqual([view.name, view.kind, view.columns], ['v', 'view', [{ name: 'id' }, { name: 'total' }]]);
});

test('a dump of pg_dump: search_path, keys added later, casts, $$ bodies, indexes on expressions and other schemas', () => {
  const schemas = read("SET search_path = shop, pg_catalog;\nCREATE TABLE people (\n id integer NOT NULL,\n name character varying(40) DEFAULT 'x'::character varying,\n at timestamp with time zone DEFAULT now() NOT NULL,\n tags text[]\n);\nALTER TABLE ONLY people ADD CONSTRAINT people_pkey PRIMARY KEY (id);\nCREATE UNIQUE INDEX people_name ON people USING btree (lower(name), at);\n"
    + "CREATE FUNCTION f() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN CREATE TABLE no (a int); RETURN NEW; END; $$;\nCREATE TRIGGER tr AFTER INSERT OR UPDATE ON people FOR EACH ROW EXECUTE FUNCTION f();\nCREATE MATERIALIZED VIEW mv AS SELECT name, count(*) AS n FROM people GROUP BY name;\nCREATE TABLE audit.log (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, who int REFERENCES shop.people(id));\n", 'postgresql');
  assert.deepEqual(schemas.map(schema => [schema.name, schema.objects.map(object => `${object.kind} ${object.name}`)]), [['shop', ['table people', 'materialized view mv']], ['audit', ['table log']]]);
  const [people] = schemas[0].objects, [log] = schemas[1].objects;
  assert.deepEqual(columns(people), [['id', 'integer', 'primaryKey', 'not null'], ['name', 'character varying(40)', "= 'x'::character varying"], ['at', 'timestamp with time zone', 'not null', '= now()'], ['tags', 'text[]']]);
  assert.deepEqual([people.keys, people.indexes, plain(people.triggers)], [[{ name: 'people_pkey', columns: ['id'], primary: true }], [{ name: 'people_name', columns: ['lower(name)', 'at'], unique: true }], [{ name: 'tr', event: 'INSERT OR UPDATE', when: 'AFTER' }]]);
  assert.deepEqual([columns(log), log.foreignKeys[0].table], [[['id', 'bigint', 'primaryKey', 'autoIncrement'], ['who', 'int', 'foreignKey']], 'people']);
});

test('a script of SQL Server: brackets, GO and dbo', () => {
  const [schema] = read('CREATE TABLE [dbo].[Items](\n\t[Id] [int] IDENTITY(1,1) NOT NULL,\n\t[Name] [nvarchar](50) NULL,\n CONSTRAINT [PK_Items] PRIMARY KEY CLUSTERED ([Id] ASC)\n) ON [PRIMARY]\nGO\nCREATE NONCLUSTERED INDEX [IX] ON [dbo].[Items] ([Name] ASC)\nGO\n', 'mssql');
  assert.equal(schema.name, 'dbo');
  assert.deepEqual([columns(schema.objects[0]), schema.objects[0].keys, schema.objects[0].indexes], [[['Id', 'int', 'primaryKey', 'autoIncrement', 'not null'], ['Name', 'nvarchar(50)']], [{ name: 'PK_Items', columns: ['Id'], primary: true }], [{ name: 'IX', columns: ['Name'], unique: false }]]);
});

test('what the files of SQLite make is what SQLite itself makes of them', () => {
  const sql = `create table crate(id integer primary key, label text not null default 'a;b', key text, "check" int);
create table if not exists "odd name" (key text, "primary" int, weight real default (1.5 + 2), unique (key), foreign key ("primary") references crate(id));
alter table crate add column size varchar(20) default -1;
alter table crate rename to box; -- a comment; with a semicolon
create view labels as select label, id * 2 as twice from box;
create trigger seen after update on box begin insert into box(id) values (1); update box set label = case when 1 then 'a' else 'b' end; end;
create table after_it (a, b numeric);
create table gone (a); drop table gone;
create temp table passing (a);
create unique index by_label on box (label, size);`;
  const [schema] = read(sql, 'sqlite'), db = new DatabaseSync(':memory:');
  db.exec(sql);
  const rows = query => db.prepare(query).all().map(row => ({ ...row }));
  const tables = rows("select name from sqlite_master where type = 'table' order by name").map(row => row.name);
  assert.deepEqual(schema.objects.filter(object => object.kind === 'table' && object.name !== 'passing').map(object => object.name).sort(), tables);
  for (const name of tables) {
    const own = schema.objects.find(object => object.name === name);
    assert.deepEqual(own.columns.map(column => [column.name, column.type.toLowerCase(), column.defaultValue?.replace(/^\((.*)\)$/u, '$1') ?? null, Boolean(column.primaryKey), column.nullable === false]),
      rows(`select * from pragma_table_info('${name}')`).map(row => [row.name, row.type.toLowerCase(), row.dflt_value === null ? null : row.dflt_value, row.pk > 0, row.notnull === 1]), name);
  }
  const box = schema.objects.find(object => object.name === 'box');
  assert.deepEqual([box.indexes, plain(box.triggers)], [[{ name: 'by_label', columns: ['label', 'size'], unique: true }], [{ name: 'seen', event: 'UPDATE', when: 'AFTER' }]]);
  assert.deepEqual(schema.objects.find(object => object.name === 'labels').columns, rows("select name from pragma_table_info('labels')"));
});

test('objects know their file and place, later files see earlier ones, and what cannot be read is passed over', () => {
  const files = [{ file: 'one.sql', text: 'create table a (id int);' }, { file: 'two.sql', text: 'nonsense here; create table (; create index by_id on a (id);\ncreate or replace view v as select id from a;' }];
  const [{ objects }] = readDdl(files, {}).schemas;
  assert.deepEqual(objects.map(object => [object.name, object.at.file, files.find(item => item.file === object.at.file).text.slice(object.at.offset, object.at.offset + object.name.length)]), [['a', 'one.sql', 'a'], ['v', 'two.sql', 'v']]);
  assert.deepEqual(objects[0].indexes, [{ name: 'by_id', columns: ['id'], unique: false }]);
  assert.deepEqual(read('', 'mysql'), []);
  // A part in a file before the one of its table finds it all the same, in the schema that was chosen there.
  const [late] = readDdl([{ file: '1.sql', text: 'use shop; create index ix on t (a); alter table t add column b int; create index nowhere on gone (a);' }, { file: '2.sql', text: 'use shop; create table t (a int);' }], { dialect: 'mysql' }).schemas;
  assert.deepEqual([late.name, late.objects[0].columns.map(column => column.name), late.objects[0].indexes.map(index => index.name)], ['shop', ['a', 'b'], ['ix']]);
});

const memory = () => { const values = new Map(); return { get: key => values.get(key), update: async (key, value) => { values.set(key, structuredClone(value)); } }; };
function editor() {
  const shown = [], handlers = new Map(), watched = [];
  class TreeItem { constructor(label, collapsibleState) { Object.assign(this, { label, collapsibleState }); } }
  return { shown, handlers, watched, TreeItem, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, ThemeIcon: class { constructor(id) { this.id = id; } }, Uri: { file: fsPath => ({ scheme: 'file', fsPath }) }, Range: class { constructor(start) { this.start = start; } },
    RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base: base.fsPath, pattern }); } },
    workspace: { isTrusted: true, openTextDocument: async uri => ({ uri, positionAt: offset => offset }), createFileSystemWatcher: pattern => { const watcher = { pattern, dispose() { watcher.gone = true; } }; for (const name of ['onDidCreate', 'onDidChange', 'onDidDelete']) watcher[name] = run => { watcher.run = run; }; watched.push(watcher); return watcher; } },
    CompletionItem: class { constructor(label, kind) { Object.assign(this, { label, kind }); } }, CompletionItemKind: { Struct: 'table', Field: 'column', Reference: 'alias' }, Location: class { constructor(uri, range) { Object.assign(this, { uri, range }); } },
    languages: { registerCompletionItemProvider: (_, provider) => { handlers.set('complete', provider); return { dispose() {} }; }, registerDefinitionProvider: (_, provider) => { handlers.set('define', provider); return { dispose() {} }; } },
    window: { showErrorMessage: async text => { shown.push(['error', text]); }, showWarningMessage: async text => { shown.push(['ask', text]); return 'Remove'; }, showTextDocument: async (document, options) => { shown.push([document.uri.fsPath, options.selection.start]); } }, commands: { registerCommand: (id, run) => { handlers.set(id, run); return { dispose: () => handlers.delete(id) }; }, executeCommand: async (id, value) => { shown.push([id, value]); } } };
}

test('Database Explorer shows the schemas, tables and columns of the files, and a row goes to its definition', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-ddl-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  await fs.mkdir(path.join(folder, 'more')); await fs.writeFile(path.join(folder, 'a.sql'), '\uFEFFcreate table crate (id integer primary key, label text);\n'); await fs.writeFile(path.join(folder, 'more', 'b.ddl'), 'create view labels as select label from crate;'); await fs.writeFile(path.join(folder, 'readme.md'), 'create table no (a);');
  const vscode = editor(), state = memory(), refreshed = [];
  await createDdlStore(state).save([{ id: 'one', name: 'shop', files: [folder, path.join(folder, 'gone.sql')], dialect: 'SQLite', autoSync: true }, { id: 'two', name: 'empty', files: [], dialect: '', autoSync: true }]);
  const made = registerDdlSources(vscode, { state, refresh: () => refreshed.push(1) });
  t.after(() => made.dispose());
  const [shop, empty] = made.tree.getChildren(), labels = async row => (await row.children()).map(item => [item.label, item.description].filter(Boolean).join(' '));
  assert.deepEqual([shop.label, empty.label, await labels(empty)], ['shop', 'empty', ['No DDL files specified']]);
  const [main, missing] = await shop.children();
  assert.deepEqual([main.label, missing.label], ['main', 'gone.sql is missing']);
  const [tables, views] = await main.children();
  assert.deepEqual([tables.label, await labels(tables), await labels(views)], ['tables', ['crate'], ['labels']]);
  const [crate] = await tables.children(), [columnsRow] = await crate.children();
  assert.deepEqual(await labels(columnsRow), ['id integer', 'label text']);
  await vscode.handlers.get(crate.command.command)(...crate.command.arguments);
  assert.deepEqual(vscode.shown, [[path.join(folder, 'a.sql'), 13]]);
  // Auto sync: a change of a file reads the source again.
  assert.ok(vscode.watched.some(watcher => watcher.pattern.base === folder));
  await fs.writeFile(path.join(folder, 'a.sql'), 'create table box (id int);');
  vscode.watched[0].run();
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.deepEqual([refreshed.length, await labels((await (await made.tree.getChildren()[0].children())[0].children())[0])], [1, ['box']]);
});

const sqlFile = (fsPath, text) => ({ uri: { scheme: 'file', fsPath }, languageId: 'sql', version: 1, isClosed: false, getText: () => text, offsetAt: offset => offset });

test('a SQL file completes and finds the names of the DDL data source it belongs to, else those of all of them', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-ddl-names-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const shop = 'create table crate (id integer primary key, label text);\ncreate table item (id integer, crate_id integer references crate (id));\n', store = 'create table shelf (id int, label text);', view = 'create view labels as select c.label from crate c;';
  for (const [file, text] of [['shop/a.sql', shop], ['shop/v.sql', view], ['store/b.sql', store]]) { await fs.mkdir(path.dirname(path.join(folder, file)), { recursive: true }); await fs.writeFile(path.join(folder, file), text); }
  const vscode = editor(), state = memory(), own = new Set();
  await createDdlStore(state).save([{ id: 'one', name: 'shop', files: [path.join(folder, 'shop')], dialect: 'SQLite' }, { id: 'two', name: 'store', files: [path.join(folder, 'store', 'b.sql')], dialect: 'MySQL' }]);
  const made = registerDdlSources(vscode, { state, refresh() {}, ownSource: document => own.has(document.uri.fsPath) });
  t.after(() => made.dispose());
  const at = (text, mark) => text.indexOf(mark) + mark.length;
  const complete = async (file, text, offset) => (await vscode.handlers.get('complete').provideCompletionItems(sqlFile(path.join(folder, file), text), offset, {}))?.map(item => `${item.kind} ${item.label}`).sort();
  const define = async (file, text, offset) => (await vscode.handlers.get('define').provideDefinition(sqlFile(path.join(folder, file), text), offset, {}))?.map(place => [path.relative(folder, place.uri.fsPath).replaceAll('\\', '/'), place.range]);
  // A file of the shop knows the shop alone, any other file both.
  assert.deepEqual(await complete('shop/v.sql', 'select * from ', 14), ['table crate', 'table item', 'table labels']);
  assert.deepEqual(await complete('else.sql', 'select * from ', 14), ['table crate', 'table item', 'table labels', 'table shelf']);
  assert.deepEqual(await complete('shop/v.sql', 'select c. from crate c', 9), ['column id', 'column label']);
  assert.deepEqual(await define('shop/v.sql', view, at(view, 'from cr')), [['shop/a.sql', 13]]);
  assert.deepEqual(await define('shop/v.sql', 'select c.label from crate c;', 12), [['shop/a.sql', at(shop, 'primary key, ')]]);
  assert.deepEqual(await define('shop/a.sql', shop, at(shop, 'references cr')), [['shop/a.sql', 13]]);
  assert.deepEqual(await define('shop/v.sql', view, at(view, 'select c.la')), [['shop/a.sql', at(shop, 'primary key, ')]], 'a column in the query of a view');
  assert.deepEqual(await define('shop/a.sql', shop, at(shop, 'item (i')), [], 'a column where it is made names nothing else');
  assert.deepEqual(await define('else.sql', 'insert into shelf values (1, 2)', 14), [['store/b.sql', 13]]);
  // What the other checks ask: is a table that the connected database lacks made by a DDL data source?
  let told = 0; const listening = made.onDidChange(() => told++), other = sqlFile(path.join(folder, 'else.sql'), '');
  assert.deepEqual(['shelf', '"Crate"', '`labels`', 'nowhere'].map(name => made.knows(other, name)), [true, true, true, false]);
  made.tree.forget();
  assert.equal(made.knows(other, 'shelf'), false, 'not read yet');
  for (let turn = 0; turn < 100 && told < 2; turn++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual([told, made.knows(other, 'shelf')], [2, true], 'one call for each source that was read');
  listening.dispose();
  // A file or console with a data source of its own is left to that one.
  own.add(path.join(folder, 'else.sql'));
  assert.deepEqual([await complete('else.sql', 'select * from ', 14), await define('else.sql', 'select * from shelf', 16)], [undefined, undefined]);
  assert.equal(made.knows(other, 'shelf'), false);
  vscode.workspace.isTrusted = false;
  assert.equal(await complete('shop/v.sql', 'select * from ', 14), undefined);
});

test('Refresh reads the files again when Auto sync is off; Properties, Duplicate, Go to DDL and Remove work on the chosen row', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-ddl-rows-')), file = path.join(folder, 'a.sql');
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  await fs.writeFile(file, 'create table crate (id integer, label text);');
  const vscode = editor(), state = memory(), refreshed = [];
  await createDdlStore(state).save([{ id: 'one', name: 'shop', files: [file], dialect: 'SQLite', autoSync: false }]);
  const made = registerDdlSources(vscode, { state, refresh: () => refreshed.push(1) });
  t.after(() => made.dispose());
  assert.equal(vscode.watched.length, 0);
  const tables = async () => { const [source] = made.tree.getChildren(), [main] = await source.children(), [folderRow] = await main.children(); return { source, folderRow, rows: await folderRow.children() }; };
  const first = await tables(), [crate] = first.rows, [columnRows] = await crate.children(), [, label] = await columnRows.children();
  assert.deepEqual([first.source, first.folderRow, crate, label, { kind: 'profile' }, undefined].map(made.placeOf), ['source', 'other', 'object', 'object', '', '']);
  assert.deepEqual([made.of(label), made.of({ kind: 'profile' })], ['one', undefined]);
  await vscode.handlers.get('rocketbrain.db.ddl.open')(label);
  assert.deepEqual(vscode.shown.pop(), [file, 32]);
  // Generate DDL to Clipboard takes the statement of the file; a column has none of its own. The clipboard here is a stand-in.
  const copied = []; vscode.env = { clipboard: { writeText: async text => { copied.push(text); } } };
  await vscode.handlers.get('rocketbrain.db.ddl.copyDdl')(crate); assert.deepEqual(copied, ['create table crate (id integer, label text);']);
  await vscode.handlers.get('rocketbrain.db.ddl.copyDdl')(label); assert.deepEqual([copied.length, vscode.shown.pop()], [1, ['error', 'Choose an object of a DDL data source.']]);
  assert.deepEqual([crate.contextValue, label.contextValue], ['rocketbrain.ddlObject.table', 'rocketbrain.ddlColumn']);
  await fs.writeFile(file, 'create table box (id integer);');
  assert.deepEqual((await tables()).rows.map(row => row.label), ['crate']);
  assert.deepEqual(await made.refresh(label), { state: 'refreshed' });
  assert.deepEqual([(await tables()).rows.map(row => row.label), refreshed.length], [['box'], 1]);
  await vscode.handlers.get('rocketbrain.db.ddl.properties')(first.source); await vscode.handlers.get('rocketbrain.db.ddl.duplicate')(first.source);
  assert.deepEqual(vscode.shown.splice(0), [['rocketbrain.desktop.dataSourcesDialog', { ddlId: 'one' }], ['rocketbrain.desktop.dataSourcesDialog', { ddlId: 'one', startDuplicate: true }]]);
  await vscode.handlers.get('rocketbrain.db.ddl.remove')({ kind: 'profile' });
  assert.deepEqual(vscode.shown.splice(0), [['error', 'Select a DDL data source in Database Explorer.']]);
  await vscode.handlers.get('rocketbrain.db.ddl.remove')(first.source);
  assert.deepEqual([vscode.shown, made.store.list(), await fs.readFile(file, 'utf8')], [[['ask', 'Remove shop? Its SQL files stay.']], [], 'create table box (id integer);']);
});

test('Data Sources and Drivers sets one up: a draft until Apply, with its files, dialect and what is missing', async () => {
  const state = memory(), store = createDdlStore(state), asked = [], changes = [];
  const base = { sessionId: 's', section: 'Data Sources', selectedId: 'maria', selected: { engine: 'mariadb' }, dataSources: [], actions: { test: true, apply: false, ok: true, cancel: true } };
  const inner = { snapshot: () => base, dispatch: async request => { asked.push(request.action); return request.action === 'ok' ? { closed: true } : base; }, dispose() {} };
  const session = withDdlSources(inner, { store, pick: async folders => folders ? ['C:\\ddl'] : ['C:\\ddl\\a.sql', 'C:\\ddl\\b.sql'], changed: () => changes.push(store.list().length) });
  assert.deepEqual([session.snapshot().selectedId, session.snapshot().ddlSources], ['maria', []]);
  let now = await session.dispatch({ action: 'ddlAdd' });
  assert.deepEqual([now.selectedId, now.selected, now.selectedDdl.name, now.selectedDdl.problem, now.selectedDdl.autoSync, now.actions.apply, now.actions.test], [null, null, 'DDL data source', 'No DDL files specified', true, true, false]);
  now = await session.dispatch({ action: 'ddlPick', folders: false });
  assert.deepEqual([now.selectedDdl.files.length, now.selectedDdl.problem], [2, null]);
  now = await session.dispatch({ action: 'ddlEdit', values: { name: 'shop', dialect: 'PostgreSQL' } });
  assert.deepEqual([now.selectedDdl.name, now.selectedDdl.dialect, now.ddlSources], ['shop', 'PostgreSQL', [{ id: now.selectedDdl.id, name: 'shop', dirty: true }]]);
  assert.match((await session.dispatch({ action: 'ddlEdit', values: { name: '  ' } })).problem.message, /Enter a name/u);
  assert.deepEqual(store.list(), [], 'nothing is kept before Apply');
  now = await session.dispatch({ action: 'apply' });
  assert.deepEqual([store.list().map(item => item.name), now.ddlSources[0].dirty, now.actions.apply, changes], [['shop'], false, false, [1]]);
  now = await session.dispatch({ action: 'duplicate' });
  assert.deepEqual(now.ddlSources.map(item => item.name), ['shop', 'shop [2]']);
  assert.match((await session.dispatch({ action: 'ddlEdit', values: { name: 'SHOP' } })).problem.message, /already used/u);
  await session.dispatch({ action: 'remove' });
  now = await session.dispatch({ action: 'select', id: 'maria' });
  assert.deepEqual([now.selectedDdl, now.selectedId], [undefined, 'maria']);
  await session.dispatch({ action: 'ddlSelect', id: store.list()[0].id });
  await session.dispatch({ action: 'remove' });
  assert.deepEqual(await session.dispatch({ action: 'ok' }), { closed: true });
  assert.deepEqual([store.list(), asked], [[], ['apply', 'select', 'ok']], 'Remove and Duplicate of a DDL data source never reach the connections');
});

test('the page of a DDL data source has the parts of DataGrip in its order, and hands every change on', async t => {
  const { readFileSync } = require('node:fs'), { buildSync } = require('esbuild'), { browserRuntime } = require('./helpers/browser-runtime');
  const folder = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime();
  if (runtime.skip) return t.skip(runtime.skip);
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 700, height: 640 } });
  const script = buildSync({ stdin: { contents: `export { ddlSourcePage } from './rocketbrainDatabaseDialogs';`, resolveDir: folder, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  await tab.setContent(`<style>body{margin:0;font:13px "Segoe UI"}${readFileSync(path.join(folder, 'rocketbrainWorkbench.css'), 'utf8')}</style><div class="monaco-workbench rb-workbench" style="height:600px"></div>`);
  await tab.addScriptTag({ content: script });
  const show = source => tab.evaluate(source => { window.asked = []; const root = document.querySelector('.rb-workbench'); root.replaceChildren(made.ddlSourcePage(document, { id: 'one', name: 'shop', files: [], dialect: '', autoSync: true, problem: null, dialects: ['MySQL', 'SQLite'], layout: { files: 'schema', root: '', qualify: 'auto', place: 'column' }, ...source }, (action, details) => { window.asked.push([action, details]); }, false));
    return { text: [...root.querySelector('.rb-dds').children].filter(part => !part.hidden).map(part => part.textContent), tabs: [...root.querySelectorAll('[role=tab]')].map(item => [item.textContent, item.disabled]), tools: [...root.querySelectorAll('.rb-dds-tool')].map(item => [item.title, item.disabled]), dialect: root.querySelector('select').selectedOptions[0].textContent }; }, source);
  const asked = () => tab.evaluate(() => window.asked.splice(0));
  assert.deepEqual(await show({ problem: 'No DDL files specified' }), { text: ['Name:', 'SourcesNew File Layout', '', 'Add directories or DDL files', 'Auto sync', 'Incomplete configuration: No DDL files specified', 'Dialect:UNKNOWNMySQLSQLite'],
    tabs: [['Sources', false], ['New File Layout', false]], tools: [['Add', false], ['Remove', true], ['Up', true], ['Down', true], ['Configure SQL Dialect', false]], dialect: 'UNKNOWN' });
  await tab.click('text=Add directories or DDL files');
  assert.deepEqual(await tab.evaluate(() => [...document.querySelectorAll('.rb-dds-menu-row')].map(row => [row.textContent, row.disabled])), [['DDL Files', false], ['Directories', false], ['Files Scope', true]]);
  await tab.click('.rb-dds-menu-row:nth-child(2)');
  assert.deepEqual(await asked(), [['ddlPick', { folders: true }]]);
  await show({ files: ['C:\\a.sql', 'C:\\b.sql'], dialect: 'SQLite' });
  await tab.click('text=C:\\b.sql');
  await tab.click('[title=Up]');
  assert.deepEqual(await asked(), [['ddlEdit', { values: { files: ['C:\\b.sql', 'C:\\a.sql'] } }]]);
  await tab.click('[title=Remove]');
  assert.deepEqual(await asked(), [['ddlEdit', { values: { files: ['C:\\a.sql'] } }]]);
  await tab.selectOption('select', 'MySQL'); await tab.click('text=Auto sync'); await tab.fill('input:not([type=checkbox])', 'store'); await tab.keyboard.press('Tab');
  assert.deepEqual(await asked(), [['ddlEdit', { values: { dialect: 'MySQL' } }], ['ddlEdit', { values: { autoSync: false } }], ['ddlEdit', { values: { name: 'store' } }]]);
  // New File Layout, read in DataGrip 2026.3 on 2026-12-23 for a source of SQLite.
  await show({ files: ['C:\\ddl'], dialect: 'SQLite' });
  await tab.click('text=New File Layout');
  assert.deepEqual(await tab.evaluate(() => [...document.querySelectorAll('.rb-dds-layout select')].map(field => [field.getAttribute('aria-label'), [...field.options].map(option => option.textContent), field.selectedOptions[0].textContent, field.disabled])), [
    ['Layout', ['File per object by schema and database', 'File per object by schema and type', 'File per object by schema', 'File per object with order', 'File per object'], 'File per object by schema', false], ['Code style', ['Default'], 'Default', true],
    ['Qualify objects with schema names', ['Auto', 'Never', 'Always'], 'Auto', false], ['Place constraints', ['Inside column', 'Inside table', 'After table'], 'Inside column', false]]);
  assert.deepEqual(await tab.evaluate(() => [...document.querySelectorAll('.rb-dds-layout input[type=checkbox]')].map(box => [box.closest('label, div').textContent, box.checked, box.disabled])),
    [['Use surrogate (auto-generated) names', false, true], ['Regenerate database-provided code', false, true], ['Reformat generated code', true, true]]);
  await tab.selectOption('[aria-label=Layout]', 'order'); await tab.fill('[aria-label="Root path"]', 'C:\\out'); await tab.keyboard.press('Tab'); await tab.click('[title=Browse]');
  assert.deepEqual(await asked(), [['ddlEdit', { values: { layout: { files: 'order' } } }], ['ddlEdit', { values: { layout: { root: 'C:\\out' } } }], ['ddlRoot', undefined]]);
  if (process.env.ROCKETBRAIN_DDL_PICTURE) await tab.screenshot({ path: process.env.ROCKETBRAIN_DDL_PICTURE.replace('.png', '-layout.png') });
  await tab.click('text=Sources');
  if (process.env.ROCKETBRAIN_DDL_PICTURE) { await show({ files: ['C:\\a.sql', 'C:\\b.sql'], problem: 'No DDL files specified' }); await tab.screenshot({ path: process.env.ROCKETBRAIN_DDL_PICTURE }); }
});

test('routines, sequences, types, packages and synonyms of the files', () => {
  const lists = schema => Object.fromEntries(['routines', 'sequences', 'types', 'packages', 'synonyms'].filter(key => schema[key]).map(key => [key, schema[key].map(item => [item.name, item.detail ?? item.type].filter(Boolean).join(' '))]));
  const [pub, shop] = read("CREATE TYPE mood AS ENUM ('sad', 'ok');\nCREATE DOMAIN amount AS numeric(10,2) CHECK (value > 0);\nCREATE SEQUENCE book_id_seq START WITH 1;\nCREATE FUNCTION add(a integer, b integer DEFAULT 1) RETURNS integer LANGUAGE sql AS $$ select a + b; $$;\nCREATE OR REPLACE FUNCTION add(a text) RETURNS TABLE (id int, word text) AS $$ select 1, a; $$ LANGUAGE sql;\nCREATE PROCEDURE shop.tidy() LANGUAGE plpgsql AS $$ begin end; $$;\nCREATE FUNCTION gone() RETURNS void AS 'x';\nDROP FUNCTION gone();\nDROP FUNCTION IF EXISTS add(a text);\nDROP SEQUENCE nowhere;\n", 'postgresql');
  assert.deepEqual([lists(pub), lists(shop), pub.objects], [{ routines: ['add (a integer, b integer DEFAULT 1): integer'], sequences: ['book_id_seq'], types: ['mood enum', 'amount domain'] }, { routines: ['tidy ()'] }, []]);
  const [mine] = read('DELIMITER //\nCREATE DEFINER=`root`@`localhost` FUNCTION `twice`(n INT) RETURNS int(11) DETERMINISTIC BEGIN IF n > 1 THEN RETURN n * 2; END IF; RETURN 2; END//\nCREATE PROCEDURE p(IN a INT, OUT b VARCHAR(10)) BEGIN SELECT 1; END//\nCREATE PROCEDURE p(IN a INT) SELECT 1//\nDELIMITER ;\ncreate table t (a int);', 'mysql');
  // A function and a procedure can have one name there, and DROP means one of them.
  const pair = 'create function f(a int) returns int return a; create procedure f() select 1;', kinds = (text, dialect) => read(text, dialect)[0].routines.map(item => item.type); assert.deepEqual([kinds(pair, 'mysql'), kinds(`${pair} drop function f;`, 'mariadb')], [['FUNCTION', 'PROCEDURE'], ['PROCEDURE']]);
  assert.deepEqual([lists(mine), mine.objects.map(object => object.name)], [{ routines: ['twice (n INT): int(11)', 'p (IN a INT)'] }, ['t']]);
  const [ora] = read('CREATE OR REPLACE PACKAGE tools AS FUNCTION f RETURN NUMBER; END;\n/\nCREATE OR REPLACE PACKAGE BODY tools AS FUNCTION f RETURN NUMBER IS BEGIN RETURN 1; END; END;\n/\nCREATE SYNONYM near FOR far;\nCREATE FUNCTION one RETURN NUMBER IS BEGIN RETURN 1; END;\n/\n', 'oracle'); assert.deepEqual(lists(ora), { routines: ['one (): NUMBER'], packages: ['tools'], synonyms: ['near'] });
});

test('the columns of a view with a star come from its tables, also when they are made later or changed', () => {
  const sql = 'create view v as select * from crate;\ncreate view w as select c.*, v.label as other, 1 + 1 as two from crate c join v on v.id = c.id;\ncreate view deep as select * from w;\ncreate view lost as select * from nowhere;\ncreate view twice as select * from crate join item using (id);\ncreate table crate (id integer primary key, label text);\ncreate table item (id integer, note text);\nalter table crate add column size int;\n', [schema] = read(sql, 'sqlite'), of = name => { const view = schema.objects.find(object => object.name === name); return [view.columns.map(column => column.name).join(' '), Boolean(view.unread)]; };
  assert.deepEqual(['v', 'w', 'deep', 'lost', 'twice'].map(of), [['id label size', false], ['id label size other two', false], ['id label size other two', false], ['', true], ['id label size note', false]]);
  const db = new DatabaseSync(':memory:'); db.exec('create table crate (id integer primary key, label text, size int); create table item (id integer, note text); create view v as select * from crate; create view w as select c.*, v.label as other, 1 + 1 as two from crate c join v on v.id = c.id; create view twice as select * from crate join item using (id)');
  for (const name of ['v', 'w', 'twice']) assert.equal(of(name)[0], db.prepare(`select name from pragma_table_info('${name}')`).all().map(row => row.name).join(' '), name);
});

test('Database Explorer shows the routines and the like of the files in folders, and each goes to its definition', async t => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-ddl-')), 'a.sql'); t.after(() => fs.rm(path.dirname(file), { recursive: true, force: true })); const sql = 'create function f(a int) returns int as $$ select 1 $$ language sql;\ncreate sequence s;\n'; await fs.writeFile(file, sql);
  const vscode = editor(), state = memory(); await createDdlStore(state).save([{ id: 'one', name: 'shop', files: [file], dialect: 'PostgreSQL' }]); const made = registerDdlSources(vscode, { state, refresh() {} }); t.after(() => made.dispose());
  const [schema] = await made.tree.getChildren()[0].children(), folders = await schema.children(), rows = {}; for (const folder of folders) rows[folder.label] = (await folder.children()).map(row => [row.label, row.description, made.placeOf(row)]);
  assert.deepEqual([rows.routines, rows.sequences], [[['f', '(a int): int', 'object']], [['s', undefined, 'object']]]); const [row] = await folders.find(folder => folder.label === 'routines').children(); await vscode.handlers.get(row.command.command)(...row.command.arguments); assert.deepEqual(vscode.shown, [[file, sql.indexOf('f(a')]]);
});
