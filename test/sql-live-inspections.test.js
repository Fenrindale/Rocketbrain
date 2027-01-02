'use strict';

// The SQL inspections in consoles and SQL files (src/inspections/sql-live.js), all the way from a text in src/db/sql-vscode.js to the marks, the fixes and the profile.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { COMMANDS, registerInspectCode } = require('../src/inspections/inspect-code');
const { INSPECTIONS, inspectSql, inspectSteps } = require('../src/inspections/sql');
const { catalogFor, createSqlLive } = require('../src/inspections/sql-live');
const { suppressEdit } = require('../src/inspections/sql/suppress');
const { SQL_CHECKS } = require('../src/inspections/sql-checks');
const { shop, sqlDesk, until, wait } = require('./helpers/sql-desk');

const INSPECTION_PROFILES = '/project/.idea/inspectionProfiles/Project_Default.xml', profileOf = (...tools) => ({ [INSPECTION_PROFILES]: `<component name="InspectionProjectProfileManager">\n  <profile version="1.0">\n    <option name="myName" value="Project Default" />\n${tools.join('\n')}\n  </profile>\n</component>` });
const mappings = (...files) => `<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n  <component name="SqlDialectMappings">\n${files.map(([name, dialect]) => `    <file url="file://$PROJECT_DIR$/${name}" dialect="${dialect}" />`).join('\n')}\n  </component>\n</project>`;
const SCRIPT = `select nme, city from customer where id = 1;
select * from missing;
delete from invoice;
update customer set city = case when id = 1 then 'a' else null end where id = 2;
with unused as (select 1 as one) select id from customer;
select id from customer order by id asc;
insert into invoice (id, customer_id, total) values (1, null, 2);
select city from customer c join invoice i on c.id = i.customer_id where id = 3;
`;
const EVERYWHERE = ['1:8 SqlResolveInspection 8', '2:15 SqlResolveInspection 8', '3:1 SqlWithoutWhereInspection 4', '4:54 SqlRedundantElseNullInspection:unused 4 grey', '5:6 SqlUnusedCteInspection:unused 4 grey', '6:37 SqlRedundantOrderingDirectionInspection 4'];
const has = (marks, wanted) => { for (const mark of wanted) assert.ok(marks.includes(mark), `${mark} is not among\n${marks.join('\n')}`); };

test('a whole console of each engine has the marks of the inspections, each of them once', async t => {
  for (const [dialect, live] of [['mysql'], ['mariadb'], ['postgresql', 'postgresql'], ['sqlite', 'sqlite'], ['h2', 'h2'], ['sqlserver', 'sqlserver'], ['oracle', 'oracle']]) {
    const desk = await sqlDesk(t, { mode: 'datagrip', consoles: { 'console.sql': { dialect: live, catalog: shop(dialect) } } }), document = desk.open('/project/console.sql', SCRIPT), marks = await desk.settled(document);
    // The catalogs of Oracle and SQL Server do not tell the synonyms, so a table that they lack may still be there.
    const isOpen = dialect === 'oracle' || dialect === 'sqlserver'; has(marks, EVERYWHERE.filter(mark => (dialect !== 'oracle' || !mark.startsWith('5:')) && !(isOpen && mark.startsWith('2:')))); assert.equal(marks.some(mark => mark.startsWith('2:15 SqlResolve')), !isOpen, dialect);
    assert.deepEqual(marks.filter(mark => / sql\.(?!syntax)/u.test(mark)), [], `${dialect}: no older check says it again`); const places = desk.shown(document).map(item => `${item.startLineNumber}:${item.startColumn} ${item.code}`); assert.equal(new Set(places).size, places.length, dialect); assert.deepEqual(desk.said, []);
    // What the runner says about the same text and the same catalog is what stands there.
    const found = inspectSql(SCRIPT, { dialect, catalog: catalogFor(shop(dialect), dialect) }).filter(item => item.shown !== 'offered'); assert.equal(marks.filter(mark => !/ sql\./u.test(mark)).length, found.length, dialect);
  }
});

test('names are only missing once the catalog of the console was read, and when it has all of them', async t => {
  const reading = Promise.withResolvers(), consoles = { 'console.sql': { dialect: 'postgresql', catalog: undefined }, 'part.sql': { dialect: 'postgresql', catalog: shop('postgresql', { coverage: { tables: 'partial', columns: 'loaded' }, complete: false }) } };
  const desk = await sqlDesk(t, { mode: 'datagrip', consoles, profileCatalog: { key: document => document.uri.path, read: async document => { if (document.uri.path.endsWith('part.sql')) return consoles['part.sql'].catalog; await reading.promise; return shop('postgresql'); } } });
  const document = desk.open('/project/console.sql', 'select * from missing;\ndelete from invoice;\n'); desk.sql.analyzeDocument(document); await wait(700); assert.deepEqual(desk.marks(document), ['2:1 SqlWithoutWhereInspection 4']);
  reading.resolve(); await until(() => desk.marks(document).length === 2); assert.deepEqual(desk.marks(document), ['1:15 SqlResolveInspection 8', '2:1 SqlWithoutWhereInspection 4']);
  const part = desk.open('/project/part.sql', 'select * from missing;\nselect nope from customer;\n'); await wait(900); assert.deepEqual(desk.marks(part), ['2:8 SqlResolveInspection 8'], 'the columns of a table that was read are known');
});

test('with very many tables the names are all known, and the columns of those that were not read are not judged', () => {
  const { tables, ...rest } = shop('postgresql'), catalog = catalogFor({ ...rest, tables: [...tables, { name: 'far', unread: true }], coverage: { tables: 'loaded', columns: 'partial' }, complete: false }, 'postgresql');
  assert.deepEqual(inspectSql('select anything from far; select nope from customer; select 1 from missing;', { dialect: 'postgresql', catalog }).filter(item => item.id === 'SqlResolveInspection').map(item => item.message.split(' ').at(-1)), ['nope.', 'missing.']);
  assert.equal(catalogFor(catalog, 'postgresql'), catalogFor(catalog, 'postgresql'), 'the same object, as what is read of it is kept by it'); assert.equal(catalog.schema, 'public'); assert.equal(catalogFor(shop('mysql'), 'mysql').schema, undefined);
});

test('while somebody types nothing is inspected, and a key ends a run that has begun', async t => {
  const long = Array.from({ length: 1500 }, (_, at) => `select nope_${at} from customer where id = ${at} and name = 'n' order by city;`).join('\n'), desk = await sqlDesk(t, { mode: 'datagrip', consoles: { 'console.sql': { dialect: 'postgresql', catalog: shop('postgresql') } } });
  const document = desk.open('/project/console.sql', long); await desk.settled(document); assert.equal(desk.marks(document).length, 1000, 'no more than the editor can show');
  document.set('delete from customer;'); await wait(100); assert.equal(desk.marks(document).length, 1000, 'the marks stay until the typing pauses'); document.set(long); document.set('delete from customer; '); await until(() => desk.marks(document).length === 1);
  assert.deepEqual(desk.marks(document), ['1:1 SqlWithoutWhereInspection 4']);
  // One that runs is left in the middle: its answer would be that of an older text.
  document.set(long); await wait(330); document.set('select id from customer;'); await wait(900); assert.deepEqual(desk.marks(document), []);
});

test('the pieces of a run say what a whole one says', () => {
  const options = { dialect: 'mysql', catalog: catalogFor(shop('mysql'), 'mysql') }, steps = inspectSteps(SCRIPT, options); let count = 0, step; do { step = steps.next(); count++; } while (!step.done);
  assert.deepEqual(step.value, inspectSql(SCRIPT, options)); assert.ok(count > 40, `a pause behind each statement and each inspection, not ${count}`);
});

test('the profile decides which inspections there are, how they look and what they look at', async t => {
  const files = profileOf('    <inspection_tool class="SqlRedundantOrderingDirectionInspection" enabled="false" level="WARNING" enabled_by_default="false" />', '    <inspection_tool class="SqlWithoutWhereInspection" enabled="true" level="ERROR" enabled_by_default="true" />',
    '    <inspection_tool class="SqlRedundantElseNullInspection" enabled="true" level="INFORMATION" enabled_by_default="true" />');
  for (const mode of ['datagrip', 'intellij']) {
    const desk = await sqlDesk(t, { mode, files, consoles: { 'console.sql': { catalog: shop('mysql') } } }), document = desk.open('/project/console.sql', SCRIPT), marks = await desk.settled(document);
    has(marks, ['3:1 SqlWithoutWhereInspection 8', '5:6 SqlUnusedCteInspection:unused 4 grey']); assert.ok(!marks.some(mark => /OrderingDirection|ElseNull/u.test(mark)), mode); const told = await desk.stateNow(document);
    assert.ok(told.problems.some(item => item.id === 'SqlRedundantElseNullInspection' && item.level === 'INFORMATION'), 'it shows nothing, and Alt+Enter still knows it'); assert.ok(!told.problems.some(item => item.id === 'SqlRedundantOrderingDirectionInspection'), 'it is not looked for');
    // Disable inspection and Disable highlighting, keep fix.
    await desk.act({ do: 'disable', uri: document.uri.toString(), id: 'SqlUnusedCteInspection:unused' }); await desk.act({ do: 'quiet', uri: document.uri.toString(), id: 'SqlWithoutWhereInspection' });
    const after = await desk.settled(document); assert.ok(!after.some(mark => /UnusedCte|WithoutWhere/u.test(mark)), after.join('\n')); has(after, ['2:15 SqlResolveInspection 8']); assert.match(desk.disk.get(INSPECTION_PROFILES), /class="SqlUnusedCteInspection" enabled="false"/u);
  }
});

test('an inspection can have another state in a scope', async t => {
  const files = profileOf('    <inspection_tool class="SqlWithoutWhereInspection" enabled="true" level="WARNING" enabled_by_default="true">', '      <scope name="scripts" level="ERROR" enabled="true" />', '      <scope name="old" level="WARNING" enabled="false" />', '    </inspection_tool>');
  const desk = await sqlDesk(t, { files, metadata: shop('mysql'), inScopes: { 'a.sql': ['scripts'], 'b.sql': ['old'], 'c.sql': [] } }), marks = {};
  for (const name of ['a', 'b', 'c']) { const document = desk.open(`/project/${name}.sql`, 'delete from invoice;\nselect id from customer order by id asc;\n'); desk.sql.analyzeDocument(document); marks[name] = (await desk.settled(document)).map(mark => mark.replace(/Inspection/u, '')); }
  assert.deepEqual(marks, { a: ['1:1 SqlWithoutWhere 8', '2:37 SqlRedundantOrderingDirection 4'], b: ['2:37 SqlRedundantOrderingDirection 4'], c: ['1:1 SqlWithoutWhere 4', '2:37 SqlRedundantOrderingDirection 4'] });
});

test('Alt+Enter has the fixes in the order of the inspection, and where there is none the row of the inspection itself', async t => {
  const desk = await sqlDesk(t, { mode: 'datagrip', consoles: { 'console.sql': { catalog: shop('mysql') } } }), document = desk.open('/project/console.sql', SCRIPT); await desk.settled(document); const titles = async (words, by) => (await desk.actions(document, words, by)).map(item => item.title);
  assert.deepEqual(await titles('missing'), ['Choose schema', 'Refresh schema', 'Add table to data source', 'Create table definition', 'Go to SQL Resolution Scopes']); assert.deepEqual(await titles('nme'), ['Choose schema', 'Refresh schema', "Add column 'nme' to 'customer' table"]); assert.deepEqual(await titles('delete'), ["Inspection 'Delete or update statement without where clauses' options"]); assert.deepEqual(await titles('from customer where'), []);
  const [row] = await desk.actions(document, 'delete'); await desk.take(document, row); assert.equal(document.getText(), SCRIPT); assert.equal(row.diagnostics[0].code, 'SqlWithoutWhereInspection');
  const [fix] = await desk.actions(document, 'asc;'); assert.equal(fix.title, inspectSql(SCRIPT, { dialect: 'mysql' }).find(item => item.id === 'SqlRedundantOrderingDirectionInspection').fixes[0].name); await desk.take(document, fix); assert.match(document.getText(), /order by id;/u);
  assert.deepEqual(await desk.actions(document, 'nme', 0, 2), [], 'the light bulb does not wait for the new text');
  // A console has another schema chosen from the list of its toolbar.
  desk.answers.set('rocketbrain.consoleToolbar.schemaState', () => ({ id: 'x', database: 'shop', introspected: 'shop', available: ['shop', 'other'] })); desk.answers.set('rocketbrain.desktop.newListPopup', ({ rows }) => rows[1].id);
  const [choose] = await desk.actions(document, 'missing'); await desk.take(document, choose); const asked = desk.ran.find(([id]) => id === 'rocketbrain.consoleToolbar.setSchema')[1]; assert.equal(asked.schema, 'other'); assert.equal(asked.resource, document.uri); assert.equal(asked.observed.id, 'x');
});

test('a fix can choose a word of the new text, and one can change an option of its inspection', async t => {
  const desk = await sqlDesk(t, { mode: 'datagrip', consoles: { 'pg.sql': { dialect: 'postgresql', catalog: shop('postgresql') }, 'lite.sql': { dialect: 'sqlite', catalog: shop('sqlite') } } });
  { const document = desk.open('/project/pg.sql', 'alter table customer add column age int not null;\n'); await desk.settled(document);
    const own = (await desk.actions(document, 'age')).find(item => item.title === 'Add default value'); await desk.take(document, own); const { selection } = desk.state.editor, text = document.getText(); assert.match(text, /not null default /iu); assert.equal(text.slice(document.offsetAt(selection.start), document.offsetAt(selection.end)), '0'); }
  const document = desk.open('/project/lite.sql', 'select 1 from customer;\nselect "nobody" from customer;\n');
  assert.ok((await desk.settled(document)).some(mark => mark.startsWith('2:8 SqlResolve'))); const option = (await desk.actions(document, '"nobody"')).find(item => item.title === 'Set inspection option'); await desk.take(document, option);
  assert.ok(!(await desk.settled(document)).some(mark => mark.startsWith('2:8 SqlResolve'))); assert.match(desk.disk.get(INSPECTION_PROFILES), /<option name="suppressForPossibleStringLiterals" value="true" \/>/u); assert.deepEqual(desk.said, []);
});

test('the rows beneath a fix: fix all, keep it quiet in the statement or in the file', async t => {
  const text = "select id from customer order by id asc;\nselect id from customer order by name asc, id asc;\nselect nope from customer;\nselect nope from customer;\n", desk = await sqlDesk(t, { mode: 'datagrip', consoles: { 'console.sql': { dialect: 'postgresql', catalog: shop('postgresql') } } });
  const document = desk.open('/project/console.sql', text), uri = document.uri.toString(); await desk.settled(document); const about = (id, line, column) => desk.act({ do: 'about', uri, id, line, column }), places = [['file', 'Suppress for file'], ['statement', 'Suppress for statement']];
  const own = await about('SqlRedundantOrderingDirectionInspection', 0, 36); assert.deepEqual(own, { start: 36, all: true, places }); await desk.act({ do: 'fixAll', uri, id: 'SqlRedundantOrderingDirectionInspection' }); assert.equal(document.getText(), text.replaceAll(' asc', ''));
  assert.equal((await about('SqlResolveInspection', 2, 7)).all, false, 'none of its fixes is an edit'); const { start } = await about('SqlResolveInspection', 2, 7); await desk.act({ do: 'suppress', uri, id: 'SqlResolveInspection', start, where: 'statement' });
  assert.match(document.getText(), /name, id;\n-- noinspection SqlResolve\nselect nope/u); assert.deepEqual(await desk.settled(document), ['5:8 SqlResolveInspection 8']);
  await desk.act({ do: 'suppress', uri, id: 'SqlResolveInspection', start: document.getText().lastIndexOf('nope'), where: 'file' }); assert.ok(document.getText().startsWith('-- noinspection SqlResolveForFile\n\nselect id')); assert.deepEqual(await desk.settled(document), []); assert.deepEqual(desk.said, []);
});

test('the comment that keeps an inspection quiet stands right above the statement, wherever that is', () => {
  const read = { dialect: 'mysql' }, id = 'SqlResolveInspection', quieted = (text, where = 'statement') => { const problem = inspectSql(text, read).find(item => item.id === id), [from, to, words] = suppressEdit(text, read, problem, where); return text.slice(0, from) + words + text.slice(to); }, table = 'create table t (a int);\n';
  const inner = `${table}create procedure p() begin\n  if 1 = 2 then\n    select nope from t;\n  end if;\nend;\n`; assert.equal(quieted(inner), inner.replace('    select nope', '    -- noinspection SqlResolve\n    select nope'));
  assert.equal(quieted(`${table}select a from t; select nope from t;\n`), `${table}select a from t; \n-- noinspection SqlResolve\nselect nope from t;\n`); assert.equal(quieted(`${table}-- noinspection SqlUnusedCte\nselect nope from t;\n`), `${table}-- noinspection SqlUnusedCte,SqlResolve\nselect nope from t;\n`);
  assert.equal(quieted(`${table}select nope from t;\n`.replaceAll('\n', '\r\n'), 'file').slice(0, 40), '-- noinspection SqlResolveForFile\r\n\r\ncre'); for (const text of [inner, `${table}select a from t; select nope from t;\n`]) assert.deepEqual(inspectSql(quieted(text), read).filter(item => item.id === id), []);
});

for (const name of ['a.sql', 'a.pkb']) test(`${name} without a data source can get one from Alt+Enter, and the page of the scopes opens`, async t => {
  const desk = await sqlDesk(t, { mode: 'datagrip', dialects: mappings([name, 'PostgreSQL']) }), document = desk.open(`/project/${name}`, 'create table t (a int);\nselect x.a from t;\n'); desk.show(document); await desk.settled(document);
  const actions = await desk.actions(document, 'x.a'); assert.deepEqual(actions.map(item => item.title), ['Go to SQL Resolution Scopes', 'Attach data source']); desk.answers.set('rocketbrain.db.files.attachDataSource', () => {}); desk.answers.set('rocketbrain.desktop.settingsDialog', () => {}); for (const action of actions) await desk.take(document, action);
  assert.deepEqual(desk.ran.filter(([id]) => /attachDataSource|settingsDialog/u.test(id)), [['rocketbrain.desktop.settingsDialog', { page: 'database-sql-resolution-scopes' }], ['rocketbrain.db.files.attachDataSource', { resourceUri: document.uri }]]); assert.deepEqual(desk.said, []);
});

test('a file has its marks as soon as it is shown', async t => {
  const desk = await sqlDesk(t, { mode: 'datagrip', dialects: mappings(['a.sql', 'PostgreSQL']) }), document = desk.open('/project/a.sql', 'delete from invoice;\n'); await wait(400); assert.deepEqual(desk.marks(document), []); desk.show(document); await until(() => desk.marks(document).length); assert.deepEqual(desk.marks(document), ['1:1 SqlWithoutWhereInspection 4']);
});

test('a file of the Java mode is read as the connected database, and a cached schema only gives hints', async t => {
  const desk = await sqlDesk(t, { metadata: shop('mysql') }), document = desk.open('/project/a.sql', SCRIPT); desk.sql.analyzeDocument(document); const marks = await desk.settled(document); has(marks, EVERYWHERE); assert.ok(!marks.some(mark => / sql\./u.test(mark)), marks.join('\n'));
  assert.deepEqual((await desk.actions(document, 'missing')).map(item => item.title), ['Create table definition'], 'neither a schema can be chosen here nor is there a page of resolution scopes');
  const kept = await sqlDesk(t, { metadata: shop('mysql', { cachedMetadata: { database: 'shop', capturedAt: 'yesterday' } }) }), other = kept.open('/project/a.sql', SCRIPT); kept.sql.analyzeDocument(other); has(await kept.settled(other), ['1:8 SqlResolveInspection 2', '2:15 SqlResolveInspection 2', '3:1 SqlWithoutWhereInspection 4']);
  const none = await sqlDesk(t), alone = none.open('/project/a.sql', 'delete from invoice;'); none.sql.analyzeDocument(alone); assert.deepEqual(none.marks(alone), ['1:1 sql.dml.noWhere 4'], 'without a connection and a dialect the older check tells what it can');
});

test('a file without a data source is read by its own dialect, and one without a dialect not at all', async t => {
  const dialects = mappings(['pg.sql', 'PostgreSQL'], ['my.sql', 'MySQL'], ['snow.sql', 'Snowflake'], ['duck.sql', 'DuckDB']), text = "select id from customer order by id asc;\nselect id from other;\nselect (1;\n", desk = await sqlDesk(t, { mode: 'datagrip', metadata: shop('mysql'), dialects }), marks = {};
  for (const name of ['pg', 'my', 'snow', 'duck', 'none']) { const document = desk.open(`/project/${name}.sql`, text); desk.sql.analyzeDocument(document); await wait(900); marks[name] = desk.marks(document); }
  assert.deepEqual(marks.pg.filter(mark => !mark.includes('sql.syntax')), ['1:37 SqlRedundantOrderingDirectionInspection 4'], 'other names may be those of another data source'); assert.equal(marks.pg.filter(mark => mark.includes('sql.syntax')).length, 1, 'only the parenthesis'); assert.ok(marks.pg.at(-1).startsWith('3:'));
  assert.deepEqual(marks.my.map(mark => mark.split(' ')[1]), ['SqlRedundantOrderingDirectionInspection', 'sql.syntax'], 'each once, and no missing table'); assert.deepEqual(marks.snow, []); assert.deepEqual(marks.none, []); assert.ok(marks.duck.every(mark => mark.startsWith('3:') && mark.includes('sql.syntax')), marks.duck.join('\n'));
});

test('the language makes a file SQL, not the end of its name', async t => {
  const desk = await sqlDesk(t, { mode: 'datagrip', dialects: mappings(['shop.pkb', 'Oracle'], ['notes', 'PostgreSQL'], ['old.sql', 'PostgreSQL']) }), text = 'delete from invoice;\n', marks = {};
  for (const [name, language] of [['shop.pkb', 'sql'], ['notes', 'sql'], ['none.pks', 'sql'], ['old.sql', 'plaintext']]) { const document = desk.open(`/project/${name}`, text); document.languageId = language; desk.sql.analyzeDocument(document); await wait(900); marks[name] = desk.marks(document); }
  assert.deepEqual(marks, { 'shop.pkb': ['1:1 SqlWithoutWhereInspection 4'], notes: ['1:1 SqlWithoutWhereInspection 4'], 'none.pks': [], 'old.sql': [] });
});

test('a table of a DDL data source is not missing, and its columns are not judged', async t => {
  const desk = await sqlDesk(t, { mode: 'datagrip', consoles: { 'console.sql': { catalog: shop('mysql') } }, knownTable: (document, name) => name === 'elsewhere' }), document = desk.open('/project/console.sql', 'select anything from elsewhere;\nselect 1 from missing;\n');
  assert.deepEqual(await desk.settled(document), ['2:15 SqlResolveInspection 8']);
});

test('statements that write are told in a console that only reads', async t => {
  const desk = await sqlDesk(t, { mode: 'datagrip', consoles: { 'console.sql': { catalog: shop('mysql') } }, readOnlyOf: () => true, files: profileOf('    <inspection_tool class="SqlSideEffectsInspection" enabled="true" level="WARNING" enabled_by_default="true" />') });
  const document = desk.open('/project/console.sql', 'update customer set city = null where id = 1;\n'); assert.ok((await desk.settled(document)).some(mark => mark.includes('SqlSideEffectsInspection')));
});

test('SQL that is switched off, excluded or closed has no marks', async t => {
  let isExcluded = false; const exclusions = new Set(), desk = await sqlDesk(t, { metadata: shop('mysql'), isProjectExcluded: () => isExcluded, onProjectExclusionsChanged: listener => { exclusions.add(listener); return { dispose() {} }; } }), document = desk.open('/project/a.sql', 'delete from invoice;');
  desk.sql.analyzeDocument(document); assert.equal((await desk.settled(document)).length, 1); isExcluded = true; for (const listener of exclusions) listener(); assert.deepEqual(desk.marks(document), []); isExcluded = false; for (const listener of exclusions) listener(); assert.equal((await desk.settled(document)).length, 1);
  document.isClosed = true; desk.events.close.fire(document); assert.deepEqual(desk.marks(document), []);
});

test('the banner about a missing dialect follows its inspection and its comment', async t => {
  const banner = desk => desk.ran.filter(([id, key]) => id === 'setContext' && key === 'rocketbrain.db.dialectBannerFiles').at(-1)?.[2], desk = await sqlDesk(t, { mode: 'datagrip' }), document = desk.open('/project/a.sql', 'select 1;\n'), uri = document.uri.toString();
  desk.show(document); await until(() => banner(desk)?.length === 1); assert.deepEqual(await desk.act({ do: 'about', uri, id: 'SqlDialectInspection', line: 0, column: 0 }), { start: 0, all: false, places: [['file', 'Suppress for file']] });
  await desk.act({ do: 'suppress', uri, id: 'SqlDialectInspection', where: 'file' }); assert.equal(document.getText(), '-- noinspection SqlDialectInspectionForFile\n\nselect 1;\n'); await until(() => banner(desk).length === 0); document.set('select 1;\n'); await until(() => banner(desk).length === 1);
  await desk.act({ do: 'disable', uri, id: 'SqlDialectInspection' }); await until(() => banner(desk).length === 0); assert.deepEqual(desk.said, []);
});

test('Inspect Code finds the same in the SQL files of a scope, with its own profile and its fixes', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sql-inspect-'))), at = name => path.join(root, name), files = { 'a.sql': SCRIPT, 'b.sql': 'select id from customer order by id asc;\nselect (1;\n', 'c.sql': '-- noinspection SqlWithoutWhereForFile\n\ndelete from invoice;\n' };
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 })); for (const [name, text] of Object.entries(files)) fs.writeFileSync(at(name), text);
  const desk = await sqlDesk(t, { root, metadata: shop('mysql') }), shown = [], answer = {}; for (const [id, run] of [['rocketbrain.project.findModules', () => [{ name: 'shop', folder: root }]], ['rocketbrain.project.findScopes', () => []], ['rocketbrain.project.findScope', () => ({})], ['rocketbrain.desktop.inspections.ask', () => ({ scope: { kind: 'project' }, ...answer })], ['rocketbrain.desktop.inspections.show', value => { shown.push(value); }]]) desk.answers.set(id, run);
  Object.assign(desk.vscode, { ProgressLocation: { Notification: 15 } }); Object.assign(desk.vscode.window, { withProgress: (_options, run) => run({ report() {} }, {}), showInformationMessage: text => { desk.said.push(text); } }); desk.vscode.workspace.findFiles = async () => fs.readdirSync(root).map(name => desk.vscode.Uri.file(at(name)));
  const marks = new Map(); desk.vscode.languages.getDiagnostics = uri => marks.get(uri.toString()) ?? []; const code = registerInspectCode(desk.context, desk.vscode, { java: desk.java, inspections: desk.api, read: async () => ({ files: new Map(), owners: new Map() }), engine: () => undefined, settle: 5, git: { inspectRepository: async () => undefined }, output: { appendLine: text => desk.said.push(text) } }); t.after(() => code.dispose());
  // What the marks of an open file say of the same inspections is not told twice; what cannot be read is told by them.
  const broken = desk.open(at('b.sql')), range = (from, to) => new desk.vscode.Range(broken.positionAt(from), broken.positionAt(to)); marks.set(broken.uri.toString(), [{ range: range(36, 39), message: 'x', severity: 1, source: 'Rocketbrain SQL', code: 'SqlRedundantOrderingDirectionInspection' }, { range: range(48, 49), message: 'This parenthesis is not closed.', severity: 0, source: 'Rocketbrain SQL (source model)', code: 'sql.syntax' }]);
  const run = async (name, more) => { Object.assign(answer, more); await desk.commands.get(COMMANDS[name])(more?.id && { inspection: more.id }); return shown.at(-1); }, told = (report, name) => (report.files.find(file => file.name === name)?.problems ?? []).map(item => `${item.line}:${item.column} ${item.id} ${item.level}`);
  const report = await run('inspect'); assert.deepEqual(desk.said, []); has(told(report, 'a.sql'), ['1:8 SqlResolveInspection ERROR', '2:15 SqlResolveInspection ERROR', '3:1 SqlWithoutWhereInspection WARNING', '4:28 SqlCaseVsIfInspection WEAK WARNING', '4:54 SqlRedundantElseNullInspection WARNING', '5:6 SqlUnusedCteInspection WARNING']);
  assert.deepEqual(told(report, 'b.sql'), ['1:37 SqlRedundantOrderingDirectionInspection WARNING', '2:8 Annotator ERROR']); assert.deepEqual(told(report, 'c.sql'), []); assert.equal(report.inspections.SqlResolveInspection.group, 'SQL'); assert.match(report.inspections.SqlResolveInspection.help, /\.$/u);
  // The same problems as those of the open file.
  const document = desk.open(at('a.sql')), live = (await desk.stateNow(document, 10_000)).problems.filter(item => item.level !== 'INFORMATION'); assert.deepEqual(report.files.find(file => file.name === 'a.sql').problems.map(item => [item.id, item.level, item.message]), live.map(item => [item.id, item.level, item.message]));
  const { number, fixes } = report.files.find(file => file.name === 'a.sql').problems.find(item => item.id === 'SqlRedundantOrderingDirectionInspection'); assert.equal(fixes.length, 1); assert.deepEqual(await desk.commands.get(COMMANDS.act)({ do: 'fix', id: report.id, problems: [number], title: fixes[0] }), { done: [number] }); assert.match(document.getText(), /order by id;/u);
  // One inspection alone, although the profile has it switched off.
  const alone = await run('byName', { id: 'SqlMissingColumnAliasesInspection' }); assert.equal(alone, report, 'nothing was found, so no tab'); assert.match(desk.said.at(-1), /found nothing/u); const one = await run('byName', { id: 'SqlWithoutWhereInspection' }); assert.deepEqual(one.files.map(file => [file.name, told(one, file.name)]), [['a.sql', ['3:1 SqlWithoutWhereInspection WARNING']]]);
});

test('Inspect Code tells of a file without a dialect', async t => {
  const desk = await sqlDesk(t, { mode: 'datagrip' }), at = desk.api.active(), said = async text => { const document = desk.open(`/project/${desk.vscode.workspace.textDocuments.length}.sql`, text); return (await desk.api.liveOf(document.uri.toString()).inspect(document, at)).map(item => [item.id, item.start, item.end, item.level]); };
  assert.deepEqual(await said('delete from invoice;\n'), [['SqlDialectInspection', 0, 21, 'WARNING']]); assert.deepEqual(await said('-- noinspection SqlDialectInspectionForFile\n\ndelete from invoice;\n'), []); assert.deepEqual(await said('delete from invoice;\n-- noinspection SqlDialectInspectionForFile\n'), [['SqlDialectInspection', 0, 65, 'WARNING']]);
  const spec = desk.open('/project/shop.pks', 'delete from invoice;\n'); assert.deepEqual((await desk.api.liveOf(spec.uri.toString()).inspect(spec, at)).map(item => item.id), ['SqlDialectInspection'], 'a package is an SQL file, too');
});

test('every inspection has its row in both modes, with a sentence that says what it finds', async t => {
  for (const mode of ['datagrip', 'intellij']) {
    const { run } = await sqlDesk(t, { mode }), { rows, checks, options } = await run('state');
    for (const [id, { options: usual = {} }] of Object.entries(INSPECTIONS)) { const row = rows.find(item => item.id === id); assert.ok(row, `${mode} ${id}`); assert.match(checks[id], /^[A-Z].*\.$/u, id); assert.deepEqual([...options[id]?.usable ?? []].sort(), Object.keys(usual).sort(), id); }
    const groups = [...new Set(rows.map(row => row.group.split(' > ')[0]))]; assert.deepEqual(groups, [...groups].sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1), mode);
  }
  assert.deepEqual(Object.keys(SQL_CHECKS).filter(id => !INSPECTIONS[id]), ['SqlCurrentSchemaInspection', 'SqlDialectInspection']);
});

test('only the desktop app with its profile has the inspections', async t => {
  const desk = await sqlDesk(t, { mode: 'datagrip', consoles: { 'console.sql': { catalog: shop('mysql') } }, desktop: false }), document = desk.open('/project/console.sql', 'delete from invoice;'); desk.sql.analyzeDocument(document); await wait(600); assert.deepEqual(desk.marks(document).map(mark => mark.split(' ')[1]), ['sql.dml.noWhere']);
  assert.throws(() => createSqlLive({ languages: {} }), TypeError);
});

test('Autoreparse delay is how long a console rests, also after it was changed', async t => {
  const settings = { 'rocketbrain.editor.autoreparseDelay': 1500 }, desk = await sqlDesk(t, { mode: 'datagrip', settings, consoles: { 'console.sql': { dialect: 'postgresql', catalog: shop('postgresql') } } }), document = desk.open('/project/console.sql', 'select id from customer;'); await desk.settled(document);
  const rests = async text => { const start = Date.now(); document.set(text); await until(() => desk.marks(document).some(mark => mark.includes('SqlWithoutWhere')) === text.startsWith('delete')); return Date.now() - start; };
  const long = await rests('delete from customer;'); assert.ok(long >= 1450, String(long)); settings['rocketbrain.editor.autoreparseDelay'] = 0; const short = await rests('select id from customer; '); assert.ok(short < 1450, String(short));
});

test('a file without a data source is checked with the names of all the sources of its dialect', async t => {
  const { createFileNames, createKnownNames } = require('../src/db/known-names'), part = (name, ...columns) => ({ name, columns: columns.map(own => ({ name: own, type: 'int', nullable: true })) });
  const held = { here: { shop: shop('mysql') }, there: { stock: { ...shop('mysql'), database: 'stock', tables: [part('boxes', 'width')] } } }, dialects = mappings(['my.sql', 'MySQL'], ['pg.sql', 'PostgreSQL'], ['none.sql', 'GenericSQL']); let isOpen = true, isShort = false;
  const names = createKnownNames({ dataSources: () => [{ id: 'here', name: 'Here', engine: 'mysql' }, { id: 'there', name: 'There', engine: 'mysql' }, { id: 'pg', name: 'Post', engine: 'postgresql' }], kept: async () => shop('postgresql'), sources: { record: () => ({ db: isOpen ? {} : undefined }), shown: id => [...Object.keys(held[id]), ...isShort ? ['unread'] : []], load: async (id, schema) => held[id][schema] } });
  const at = {}, fileNames = createFileNames({ names, dialectIdFor: uri => at.desk.dialects.dialectIdFor(uri), hasSource: () => false, isDatabaseMode: () => true, pause: 0 }), desk = at.desk = await sqlDesk(t, { mode: 'datagrip', metadata: shop('mysql', { tables: [] }), dialects, fileNames });
  const text = 'select id, nope from customer;\nselect width, depth from boxes;\nselect c.city, b.width from customer c join stock.boxes b on b.width = c.id;\nselect 1 from missing;\nselect 1 from elsewhere.boxes;\n', marks = async name => { const document = desk.open(`/project/${name}.sql`, text); desk.sql.analyzeDocument(document); await wait(900); return desk.marks(document); };
  assert.deepEqual(await marks('my'), ['1:12 SqlResolveInspection 8', '2:15 SqlResolveInspection 8', '4:15 SqlResolveInspection 8']);
  // Kept names are hints, and while a schema is not read yet no table is missing.
  isOpen = false; assert.deepEqual(await marks('my'), ['1:12 SqlResolveInspection 2', '2:15 SqlResolveInspection 2', '4:15 SqlResolveInspection 2']); isShort = true; assert.deepEqual(await marks('my'), ['1:12 SqlResolveInspection 2', '2:15 SqlResolveInspection 2']);
  // Only the schema in which its consoles begin is read of the others.
  assert.deepEqual(await marks('pg'), ['1:12 SqlResolveInspection 2']); assert.deepEqual(await marks('none'), []);
});
