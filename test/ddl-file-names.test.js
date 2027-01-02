'use strict';

// The SQL files of a DDL data source in Database mode: what is reported in them, where their names lead, what completes them and what Quick Documentation says (docs/desktop-06000-sql-editor.md).

const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const test = require('node:test');
const { createDdlStore, registerDdlSources } = require('../src/db/ddl-sources');
const { createFileNames, createKnownNames, knownOfFiles } = require('../src/db/known-names');
const { sqlDesk, wait } = require('./helpers/sql-desk');

const mappings = (...files) => `<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n  <component name="SqlDialectMappings">\n${files.map(([name, dialect]) => `    <file url="file://$PROJECT_DIR$/${name}" dialect="${dialect}" />`).join('\n')}\n  </component>\n</project>`;
const none = () => ({ dispose() {} });
/** DDL data sources with real files below one folder: { name: { dialect, files: { file: text } } }, and `file(name)` as the editor gives it. */
async function sources(t, given, { dialectOf = () => undefined } = {}) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-ddl-file-')), state = new Map(), handlers = {}, list = []; t.after(() => fs.rm(folder, { recursive: true, force: true }));
  for (const [name, { dialect, files }] of Object.entries(given)) { for (const [file, text] of Object.entries(files)) { const place = path.join(folder, name, file); await fs.mkdir(path.dirname(place), { recursive: true }); await fs.writeFile(place, text); } list.push({ id: name, name, files: [path.join(folder, name)], dialect }); }
  const vscode = { TreeItem: class {}, TreeItemCollapsibleState: {}, ThemeIcon: class {}, Uri: { file: fsPath => ({ scheme: 'file', fsPath }) }, RelativePattern: class {}, Location: class { constructor(uri, range) { Object.assign(this, { uri, range }); } }, CompletionItem: class { constructor(label) { this.label = label; } }, CompletionItemKind: {}, window: {},
    workspace: { isTrusted: true, createFileSystemWatcher: () => ({ onDidCreate() {}, onDidChange() {}, onDidDelete() {}, dispose() {} }), openTextDocument: async uri => ({ uri, positionAt: offset => offset }) }, commands: { registerCommand: none }, languages: { registerCompletionItemProvider: (_, provider) => { handlers.complete = provider; return none(); }, registerDefinitionProvider: (_, provider) => { handlers.define = provider; return none(); } } };
  const keep = { get: key => state.get(key), update: async (key, value) => { state.set(key, structuredClone(value)); } }; await createDdlStore(keep).save(list);
  const ddl = registerDdlSources(vscode, { state: keep, refresh() {}, fileDialect: dialectOf }); t.after(() => ddl.dispose());
  const document = (name, text) => ({ uri: { scheme: 'file', fsPath: path.join(folder, name) }, languageId: 'sql', version: 1, isClosed: false, getText: () => text, offsetAt: offset => offset });
  return { ddl, folder, handlers, document, file: name => path.join(folder, name), define: async (name, text, offset) => (await handlers.define.provideDefinition(document(name, text), offset, {})).map(place => `${path.relative(folder, place.uri.fsPath).replaceAll('\\', '/')}:${place.range}`) };
}
const SHOP = 'create table crate (id integer primary key, label text);\ncreate table item (id integer, crate_id integer references crate (id));\ncreate view labels as select * from crate;\n';
const at = (text, words, by = 0) => text.indexOf(words) + by;

test('names of INSERT, UPDATE and DELETE lead to the files, and so do routines, sequences and types', async t => {
  const extra = "create type mood as enum ('ok');\ncreate sequence tickets;\ncreate function twice(n int) returns int as $$ select n * 2 $$ language sql;\ncreate procedure tidy() language sql as $$ select 1 $$;\n", { define } = await sources(t, { shop: { dialect: 'PostgreSQL', files: { 'a.sql': SHOP, 'b.sql': extra } } }), crate = at(SHOP, 'crate'), label = at(SHOP, 'label text');
  for (const [text, words, by, place] of [["update crate set label = 'x' where id = 1;", 'label', 2, `a.sql:${label}`], ["update crate set label = 'x' where id = 1;", 'crate', 2, `a.sql:${crate}`], ['insert into crate (id, label) values (1, null);', 'label', 2, `a.sql:${label}`], ['delete from crate where label is null;', 'label', 2, `a.sql:${label}`], ['select 1;\nwith x as (select id from crate) update item set id = x.id from x;', 'id from', 1, `a.sql:${at(SHOP, 'id integer primary')}`],
    ['select twice(2);', 'twice', 2, `b.sql:${at(extra, 'twice')}`], ['call tidy();', 'tidy', 2, `b.sql:${at(extra, 'tidy')}`], ['select next value for tickets;', 'tickets', 3, `b.sql:${at(extra, 'tickets')}`], ['create table m (a mood);', 'mood', 2, `b.sql:${at(extra, 'mood')}`]]) assert.deepEqual(await define('shop/c.sql', text, at(text, words, by)), [`shop/${place}`], `${words} in ${text}`);
  for (const [text, words] of [["update crate set nope = 'x';", 'nope'], ['select twice from crate;', 'twice'], ['update crate c set label = 1;', 'set']]) assert.deepEqual(await define('shop/c.sql', text, at(text, words, 1)), [], words);
  assert.deepEqual(await define('shop/b.sql', extra, at(extra, 'twice', 2)), [], 'a routine where it is made');
});

test('a file of a DDL data source is checked with the names of its files alone, and in their dialect', async t => {
  const dialects = mappings(['pg.sql', 'PostgreSQL']), at = {}, { ddl, file, folder } = await sources(t, { shop: { dialect: 'SQLite', files: { 'a.sql': SHOP, 'c.sql': '' } }, store: { dialect: 'MySQL', files: { 'd.sql': 'create table shelf (id int, label text);', 'e.sql': '' } } }, { dialectOf: uri => at.desk?.dialects.dialectIdFor(uri) });
  const names = createKnownNames({ dataSources: () => [], sources: { shown: () => [] } }), fileNames = createFileNames({ names, dialectIdFor: uri => at.desk.dialects.dialectIdFor(uri), hasSource: () => false, isDatabaseMode: () => true, ownFiles: document => ddl.filesOf(document), pause: 0 }), desk = at.desk = await sqlDesk(t, { mode: 'datagrip', dialects, fileNames, root: folder });
  const marks = async (name, text) => { const document = desk.open(file(name), text); document.set(text); await fileNames.read(document); desk.sql.analyzeDocument(document); await wait(900); return desk.marks(document); };
  assert.deepEqual(await marks('shop/c.sql', "select id, nope from crate;\nselect 1 from missing;\nupdate crate set wrong = 1 where id = 1;\ninsert into item (id, other) values (1, 2);\nselect label from labels;\n"), ['1:12 SqlResolveInspection 8', '2:15 SqlResolveInspection 8', '3:18 SqlResolveInspection 8', '4:23 SqlResolveInspection 8']);
  assert.deepEqual(await marks('store/e.sql', 'select id, nope from shelf;\nselect 1 from crate;\nselect 1 from any_schema.shelf;\n'), ['1:12 SqlResolveInspection 8', '2:15 SqlResolveInspection 8']);
  // Another file without a dialect stays unread.
  assert.deepEqual(await marks('other.sql', 'select nope from crate;'), []);
});

test('the dumps of the servers themselves have no name that is missing', async t => {
  const mysql = "DROP TABLE IF EXISTS `orders`;\n/*!50503 SET character_set_client = utf8mb4 */;\nCREATE TABLE `orders` (\n  `id` int NOT NULL AUTO_INCREMENT,\n  `who` int DEFAULT NULL,\n  PRIMARY KEY (`id`),\n  KEY `who_ix` (`who`),\n  CONSTRAINT `orders_fk` FOREIGN KEY (`who`) REFERENCES `people` (`id`)\n) ENGINE=InnoDB;\nLOCK TABLES `orders` WRITE;\nINSERT INTO `orders` VALUES (1,2);\nUNLOCK TABLES;\nDROP TABLE IF EXISTS `people`;\nCREATE TABLE `people` (\n  `id` int NOT NULL,\n  PRIMARY KEY (`id`)\n) ENGINE=InnoDB;\n";
  const postgres = 'CREATE TABLE public.people (\n    id integer NOT NULL,\n    name text\n);\nCREATE SEQUENCE public.people_id_seq AS integer START WITH 1;\nALTER SEQUENCE public.people_id_seq OWNED BY public.people.id;\nALTER TABLE ONLY public.people ADD CONSTRAINT people_pkey PRIMARY KEY (id);\nCREATE INDEX people_name ON public.people USING btree (name);\nCREATE VIEW public.names AS SELECT people.name FROM public.people;\nCOMMENT ON COLUMN public.people.name IS \'who\';\n';
  const at = {}, { ddl, file, folder } = await sources(t, { my: { dialect: 'MySQL', files: { 'a.sql': mysql } }, pg: { dialect: 'PostgreSQL', files: { 'a.sql': postgres } } }), fileNames = createFileNames({ names: createKnownNames({ dataSources: () => [], sources: { shown: () => [] } }), dialectIdFor: () => undefined, hasSource: () => false, isDatabaseMode: () => true, ownFiles: document => ddl.filesOf(document), pause: 0 });
  const desk = at.desk = await sqlDesk(t, { mode: 'datagrip', fileNames, root: folder }); for (const [name, text] of [['my/a.sql', mysql], ['pg/a.sql', postgres]]) { const document = desk.open(file(name), text); await fileNames.read(document); desk.sql.analyzeDocument(document); await wait(900); assert.deepEqual(desk.marks(document).filter(mark => /SqlResolve/u.test(mark)), [], name); }
});

test('such a file is completed with the names of its files, and not a second time by its data source', async t => {
  const { ddl, document, handlers } = await sources(t, { shop: { dialect: 'SQLite', files: { 'a.sql': SHOP } } }), own = document('shop/c.sql', 'select * from '); let isDatabase = true;
  const known = knownOfFiles({ dataSources: () => [], sources: { shown: () => [] }, live: () => undefined, dialectIdFor: () => undefined, hasSource: () => false, isDatabaseMode: () => isDatabase, ownFiles: one => ddl.filesOf(one) }), found = await known(own); assert.equal(found.dialect, 'sqlite'); assert.deepEqual(found.known.map(({ source, catalog }) => [source, ...catalog.tables.map(table => table.name), ...catalog.views.map(table => table.name)]), [['shop', 'crate', 'item', 'labels']]);
  assert.equal((await handlers.complete.provideCompletionItems(own, 14, {})).length, 3); ddl.attachCompletion(one => Boolean(ddl.filesOf(one)?.id)); assert.equal(await handlers.complete.provideCompletionItems(own, 14, {}), undefined); assert.equal((await handlers.complete.provideCompletionItems(document('else.sql', 'select * from '), 14, {})).length, 3);
  assert.equal(ddl.filesOf(document('else.sql', '')), undefined); assert.equal(ddl.filesOf(document('shop/note.txt', '')), undefined);
  const about = async (text, words) => { const told = await ddl.about(document('shop/c.sql', text), text.indexOf(words) + 1); return told && [told.source, told.target, told.code]; };
  assert.deepEqual(await about('update crate set label = 1;', 'label'), ['shop', { kind: 'column', schema: 'main', table: 'crate', tableKind: 'table', name: 'label' }, 'create table crate (id integer primary key, label text);']); assert.deepEqual((await about('select * from labels;', 'labels'))[1], { kind: 'view', schema: 'main', name: 'labels' }); assert.equal(await about('select 1;', 'select'), undefined);
});
