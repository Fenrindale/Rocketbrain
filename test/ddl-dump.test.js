'use strict';

// Dump to DDL Data Source (docs/desktop-04840-dump-to-ddl.md).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { DEFAULT_LAYOUT, compare, fileName, filesOf, normalLayout, write } = require('../src/db/ddl-dump');
const { createDdlStore, readSource, registerDdlSources } = require('../src/db/ddl-sources');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');
const { readDdl } = require('../src/db/ddl-files');
const { jdbcTable } = require('../src/db/jdbc-ddl');

const object = (schema, kind, name, text = `create ${kind} ${name} (id int);`) => ({ schema, kind, name, text });

test('the files of each layout, tables after those they refer to in the numbered one', () => {
  const objects = [object('shop', 'view', 'labels'), object('shop', 'table', 'item', 'create table item (crate_id int references crate (id));'), object('shop', 'table', 'crate'), object('shop', 'procedure', 'fill'), object('old', 'table', 'crate')], more = [object('shop', 'trigger', 'a_seen'), object('shop', 'event', 'a_night'), object('shop', 'sequence', 'z_next')];
  const paths = files => filesOf(objects, { ...DEFAULT_LAYOUT, files }, { dialect: 'mysql' }).map(file => file.path);
  assert.deepEqual(paths('schema').sort(), ['old/crate.sql', 'shop/crate.sql', 'shop/fill.sql', 'shop/item.sql', 'shop/labels.sql']);
  assert.deepEqual(paths('type').sort(), ['old/table/crate.sql', 'shop/routine/fill.sql', 'shop/table/crate.sql', 'shop/table/item.sql', 'shop/view/labels.sql']);
  assert.deepEqual(paths('database').sort(), ['anonymous/old/crate.sql', 'anonymous/shop/crate.sql', 'anonymous/shop/fill.sql', 'anonymous/shop/item.sql', 'anonymous/shop/labels.sql']);
  assert.deepEqual(paths('order'), ['001-crate.sql', '002-crate.sql', '003-item.sql', '004-labels.sql', '005-fill.sql']);
  assert.deepEqual(filesOf([...objects, ...more], { ...DEFAULT_LAYOUT, files: 'order' }, { dialect: 'mysql' }).map(file => file.path), ['001-z_next.sql', '002-crate.sql', '003-crate.sql', '004-item.sql', '005-labels.sql', '006-fill.sql', '007-a_seen.sql', '008-a_night.sql']);
  assert.deepEqual(paths('object').sort(), ['crate (2).sql', 'crate.sql', 'fill.sql', 'item.sql', 'labels.sql'], 'two of one name keep a file each');
});

test('a numbered dump puts the routines of a driver engine where what they name is there, and its triggers last', () => {
  const at = (kind, name, text, turn) => ({ ...object('public', kind, name, text), ...turn !== undefined && { turn } });
  const all = [at('trigger', 'a_call', 'create trigger a_call before insert on book for each row execute function noted();', 1), at('view', 'thick', 'create view thick as select * from book where doubled(pages) > 1;'), at('table', 'book'), at('function', 'a_most', 'create function a_most() returns setof thick as $$ select * from thick $$;', 0), at('function', 'doubled', 'create function doubled(n int) returns int;', 0), at('function', 'noted', 'create function noted() returns trigger;', 0), at('type', 'mood', "create type mood as enum ('ok');", -1), at('sequence', 'book_no', 'create sequence book_no;', -1)];
  assert.deepEqual(filesOf(all, { ...DEFAULT_LAYOUT, files: 'order' }, { dialect: 'postgresql' }).map(file => file.path.slice(4, -4)), ['mood', 'book_no', 'book', 'doubled', 'thick', 'a_most', 'noted', 'a_call']);
  assert.deepEqual(filesOf(all, { ...DEFAULT_LAYOUT, files: 'type' }, { dialect: 'postgresql' }).map(file => file.path).sort(), ['public/routine/a_most.sql', 'public/routine/doubled.sql', 'public/routine/noted.sql', 'public/sequence/book_no.sql', 'public/table/book.sql', 'public/trigger/a_call.sql', 'public/type/mood.sql', 'public/view/thick.sql']);
});

test('a numbered dump puts a referenced view before the one that reads it', () => {
  const views = [object('public', 'view', 'a', 'create view public.a (n) as select n from public.z;'),
    object('public', 'view', 'z', 'create view public.z as select 1 as n;')];
  assert.deepEqual(filesOf(views, { ...DEFAULT_LAYOUT, files: 'order' }, { dialect: 'postgresql' }).map(file => file.path), ['001-z.sql', '002-a.sql']);
});

test('a JDBC dump keeps comments and does not read BY DEFAULT as the default value of an identity column', () => {
  const comment = "Owner's\\team;  day\n2", identity = { mode: 'BY DEFAULT', start: '3', increment: '2' };
  const text = jdbcTable({ dialect: 'postgresql', schema: 'public', name: 'orders', qualified: true,
    detail: { comment, columns: [{ name: 'order.no', type: 'int4', nullable: false, autoIncrement: true, identity, comment: 'number' }] } });
  const table = readDdl([{ file: 'orders.sql', text }], { dialect: 'postgresql' }).schemas[0].objects[0];
  assert.equal(table.comment, comment);
  const [id] = table.columns;
  assert.deepEqual([id.name, id.autoIncrement, id.defaultValue, id.nullable, id.comment], ['order.no', true, undefined, false, 'number']);
  const file = { file: 'unqualified.sql', text: "comment on column t.id is 'label'; create table t (id int default 7);" };
  const [column] = readDdl([file], { dialect: 'h2' }).schemas[0].objects[0].columns;
  assert.deepEqual([column.defaultValue, column.comment], ['7', 'label']);
});

test('names of objects are safe names of files, and a wrong layout falls back', () => {
  assert.deepEqual(['a/b', '..\\x', 'con', 'NUL.a', 'end.', 'a:b*?', '한글', 'plain name'].map(fileName), ['a_b', '.._x', '_con', '_NUL.a', 'end_', 'a_b__', '한글', 'plain name']);
  for (const { path: file } of filesOf([object('..', 'table', '../../out'), object('a/b', 'table', 'x')], DEFAULT_LAYOUT)) assert.ok(!file.split('/').includes('..'), file);
  assert.deepEqual(normalLayout({ files: 'groovy', root: 'relative', qualify: 1 }), { files: 'schema', root: '', qualify: 'auto', place: 'column' });
});

test('comparing tells new files, changed ones and those that are there already', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-dump-')); t.after(() => fs.rm(root, { recursive: true, force: true }));
  const files = [{ path: 'main/a.sql', text: 'a\n' }, { path: 'main/b.sql', text: 'b\n' }], names = found => Object.fromEntries(Object.entries(found).map(([key, list]) => [key, list.map(file => file.path)]));
  assert.deepEqual(names(await compare(root, files)), { made: ['main/a.sql', 'main/b.sql'], replaced: [], same: [] });
  await write(root, files); await fs.writeFile(path.join(root, 'main', 'b.sql'), 'mine\n');
  assert.deepEqual(names(await compare(root, files)), { made: [], replaced: ['main/b.sql'], same: ['main/a.sql'] });
});

/** Database Explorer with one SQLite file, and the DDL data sources beside it. */
async function setup(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-dump-')), file = path.join(folder, 'shop.sqlite'), target = path.join(folder, 'ddl');
  t.after(() => fs.rm(folder, { recursive: true, force: true })); await fs.mkdir(target);
  const db = new DatabaseSync(file);
  db.exec(`create table crate (id integer primary key, label text not null default 'none', weight decimal(8, 2)); create unique index by_label on crate (label);
    create table item (id integer, crate_id integer references crate (id), name text, unique (crate_id, name), check (name <> '')); create view labels as select label, id from crate;
    create trigger seen after update on crate begin update crate set label = 'x'; end; create table "odd name" ("a b" int);`);
  db.close();
  const asked = [], told = [], values = new Map(), handlers = new Map(), row = { id: 'lite', revision: 'r1', profile: { name: 'shop.sqlite', file } };
  class TreeItem { constructor(label, collapsibleState) { Object.assign(this, { label, collapsibleState }); } }
  const vscode = { TreeItem, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, ThemeIcon: class {}, ProgressLocation: { Notification: 15 }, Uri: { file: fsPath => ({ scheme: 'file', fsPath }) }, RelativePattern: class {},
    workspace: { isTrusted: true, createFileSystemWatcher: () => ({ onDidCreate() {}, onDidChange() {}, onDidDelete() {}, dispose() {} }) },
    window: { withProgress: (_, run) => run({ report() {} }, { isCancellationRequested: false }), showInformationMessage: async text => { told.push(text); }, showErrorMessage: async text => { told.push(`! ${text}`); },
      showWarningMessage: async (text, options) => { asked.push([text, options.detail]); return answers.shift(); }, showQuickPick: async items => { asked.push(items.map(item => item.label)); return items[answers.shift()]; }, showOpenDialog: async () => [{ scheme: 'file', fsPath: target }] },
    commands: { registerCommand: (id, run) => { handlers.set(id, run); return { dispose() {} }; }, executeCommand: async (id, ...given) => { asked.push([id, ...given]); return handlers.get(id)?.(...given); } } }, answers = [];
  const item = { ...row, engine: 'sqlite', name: row.profile.name, route: () => ({ file }) };
  const live = { ofNode: node => { for (let at = node; at; at = at.parent) if (at.kind === 'sqlite-profile') return item; return undefined; }, find: id => id === 'lite' ? item : undefined, rows: () => [item] };
  const tree = createSqliteProfileTree(vscode, { adapter: { list: () => [row] } }), [source] = tree.getChildren();
  const objects = createTreeObjects(vscode, { database: { databaseExplorerChildren: node => node ? tree.getChildren(node) : tree.getChildren() }, dbConnections: { liveConsoles: live }, objectSources: {} });
  const ddl = registerDdlSources(vscode, { state: { get: key => values.get(key), update: async (key, value) => { values.set(key, structuredClone(value)); } }, refresh() {} });
  ddl.attachObjects(objects.dumpOf); t.after(() => ddl.dispose());
  const session = () => ddl.wrap({ snapshot: () => ({ section: 'Data Sources', selectedId: null, selected: null, dataSources: [], actions: {} }), dispatch: async request => request.action === 'ok' ? { closed: true } : { section: 'Data Sources', actions: {} }, dispose() {} });
  const settled = async () => { for (let turn = 0; turn < 1200 && !told.length; turn++) await new Promise(resolve => setTimeout(resolve, 25)); return told.splice(0); };
  return { file, target, asked, told, answers, source, tree, objects, ddl, session, settled, dump: handlers.get('rocketbrain.db.ddl.dump') };
}

test('a missing view definition leaves the other files intact and is counted for each dump', async t => {
  const { target, answers, source, ddl, dump, told } = await setup(t);
  await ddl.store.save([{ id: 'made', name: 'saved', files: [target], dialect: 'PostgreSQL', origin: 'db' }]);
  ddl.attachObjects(async () => ({ id: 'db', name: 'books', skipped: new Set(['routines', 'triggers']), objects: [
    { schema: 'public', kind: 'table', name: 'titles', write: () => 'create table titles (id int);' },
    { schema: 'public', kind: 'view', name: 'missing', write: () => undefined }
  ] }));
  for (let i = 0; i < 2; i++) {
    answers.push(0);
    assert.deepEqual(await dump(source), { state: 'written', files: 1 });
    assert.match(told.pop(), /One view has no text to write\. The files do not include definitions for: routines, triggers\./u);
    assert.deepEqual(await fs.readdir(path.join(target, 'public')), ['titles.sql']);
  }
});

test('a SQLite file is written into SQL files, and what they make is what the database has', async t => {
  const { file, target, asked, source, ddl, session, settled, dump } = await setup(t);
  await dump(source);
  const [[command, options]] = asked.splice(0);
  assert.equal(command, 'rocketbrain.desktop.dataSourcesDialog');
  const window = session();
  let now = await window.dispatch({ action: 'ddlFrom', request: options.ddlFrom });
  assert.deepEqual([now.selectedDdl.name, now.selectedDdl.dialect, now.selectedDdl.problem, now.selectedDdl.layout], ['shop.sqlite (DDL)', 'SQLite', 'No DDL files specified', { files: 'schema', root: '', qualify: 'auto', place: 'column' }]);
  now = await window.dispatch({ action: 'ddlPick', folders: true });
  now = await window.dispatch({ action: 'ddlEdit', values: { layout: { files: 'type' } } });
  assert.deepEqual([now.selectedDdl.files, now.selectedDdl.layout.files, now.selectedDdl.layout.place], [[target], 'type', 'column']);
  await window.dispatch({ action: 'ok' });
  assert.deepEqual(await settled(), [`4 files of shop.sqlite are in ${target}.`]);
  assert.deepEqual((await fs.readdir(target, { recursive: true })).filter(name => name.endsWith('.sql')).map(name => name.replaceAll('\\', '/')).sort(), ['main/table/crate.sql', 'main/table/item.sql', 'main/table/odd name.sql', 'main/view/labels.sql']);
  const [made] = ddl.store.list(), { schemas: [main], problems } = await readSource(made), db = new DatabaseSync(file, { readOnly: true }), rows = sql => db.prepare(sql).all().map(row => ({ ...row }));
  assert.deepEqual([made.origin, problems, main.name], ['lite', [], 'main']);
  assert.deepEqual(main.objects.map(object => `${object.kind} ${object.name}`).sort(), ['table crate', 'table item', 'table odd name', 'view labels']);
  for (const object of main.objects.filter(object => object.kind === 'table')) {
    assert.deepEqual(object.columns.map(column => [column.name, column.type.replaceAll(' ', '').toLowerCase(), column.defaultValue ?? null, column.primaryKey === true, column.nullable === false]),
      rows(`select * from pragma_table_info('${object.name}')`).map(row => [row.name, row.type.replaceAll(' ', '').toLowerCase(), row.dflt_value, row.pk > 0, row.notnull === 1]), object.name);
  }
  const of = name => main.objects.find(object => object.name === name);
  assert.deepEqual([of('crate').indexes.map(index => [index.name, index.columns, index.unique]), of('crate').triggers.map(trigger => trigger.name)], [[['by_label', ['label'], true]], ['seen']]);
  assert.deepEqual([of('item').foreignKeys.map(key => [key.columns, key.table]), of('item').keys.map(key => key.columns), of('item').checks.length, of('labels').columns.map(column => column.name)], [[[['crate_id'], 'crate']], [['crate_id', 'name']], 1, ['label', 'id']]);
  db.close();
});

test('a second dump offers the source made before, asks before it replaces a file, and a row writes only its own table', async t => {
  const { target, asked, answers, source, objects, ddl, dump, told } = await setup(t);
  await ddl.store.save([{ id: 'made', name: 'shop.sqlite (DDL)', files: [target], dialect: 'SQLite', origin: 'lite' }]);
  answers.push(0);
  assert.deepEqual(await dump(source), { state: 'written', files: 4 });
  assert.deepEqual(asked.splice(0), [['shop.sqlite (DDL)', 'New DDL Data Source…']]);
  const crate = path.join(target, 'main', 'crate.sql'), text = await fs.readFile(crate, 'utf8');
  assert.match(text, /^create table crate\n/u);
  answers.push(0);
  await dump(source);
  assert.equal(asked.splice(0).length, 1, 'files with the same text are left alone');
  await fs.writeFile(crate, '-- mine\n');
  answers.push(0, undefined);
  assert.deepEqual(await dump(source), { state: 'cancelled' });
  assert.deepEqual([asked.splice(0)[1], await fs.readFile(crate, 'utf8')], [[`1 file in ${target} will be replaced.`, 'main/crate.sql'], '-- mine\n']);
  answers.push(0, 'Replace');
  await dump(source);
  assert.equal(await fs.readFile(crate, 'utf8'), text);
  const [main] = await source.children(), [folder] = await main.children(), item = (await folder.children()).find(row => row.label === 'item');
  assert.deepEqual((await objects.dumpOf(item)).objects.map(object => object.name), ['item']);
  assert.deepEqual((await objects.dumpOf(main)).objects.map(object => object.name).sort(), ['crate', 'item', 'labels', 'odd name']);
  // Without a directory there is no place for the files.
  await ddl.store.save([{ id: 'made', name: 'no place', files: [crate], dialect: 'SQLite', origin: 'lite' }]);
  answers.push(0); told.length = 0; await dump(source);
  assert.match(told[0], /^! Add a directory to no place/u);
  // A root path beside the files becomes one of the places the source reads.
  const other = path.join(path.dirname(target), 'other');
  await ddl.store.save([{ id: 'made', name: 'other place', files: [crate], dialect: 'SQLite', origin: 'lite', layout: { files: 'order', root: other } }]);
  answers.push(0); await dump(source);
  assert.deepEqual([ddl.store.list()[0].files, (await fs.readdir(other)).sort()], [[crate, other], ['001-crate.sql', '002-item.sql', '003-odd name.sql', '004-labels.sql']]);
});
