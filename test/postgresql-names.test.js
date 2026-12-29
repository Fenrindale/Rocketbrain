'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { isName, quoted, shown, folded, isWord } = require('../src/db/postgresql-names');
const { gridNames, wireGridEdit } = require('../src/db/postgresql-grid');
const { openPostgreSqlGrid } = require('../src/db/postgresql-grid-vscode');
const { parsePostgreSqlPlanQuery, wirePostgreSqlPlan, normalizePostgreSqlPlan, comparePostgreSqlPlans, renderPostgreSqlPlan, renderPostgreSqlPlanReview } =
  require('../src/db/postgresql-plan');
const { postgresqlRoute, postgresJdbcUrl } = require('../src/db/postgresql-jdbc');
const { reportQuery, readReport } = require('../src/db/jdbc');
const { registerJdbc } = require('../src/db/jdbc-vscode');
const { cockroachJdbcUrl } = require('../src/db/cockroach-jdbc-route');
const { createJdbcProfiles } = require('../src/db/jdbc-profiles');
const { verifyPostgreSqlNames, strange } = require('./postgresql-names-host');

const none = ['', undefined, null, 7, 'a\0b', '\ud800', 'x'.repeat(64)];

test('a PostgreSQL name is anything of 1 to 63 characters, and stays inside its quotation marks', () => {
  for (const name of strange) {
    assert.equal(isName(name), true, name);
    const text = quoted(name);
    assert.match(text, /^"(?:[^"]|"")+"$/u);
    assert.equal(text.slice(1, -1).replaceAll('""', '"'), name);
  }
  for (const name of none) {
    assert.equal(isName(name), false);
    assert.throws(() => quoted(name), /1 to 63 characters/);
  }
  assert.equal(quoted('x"; DROP TABLE t; --'), '"x""; DROP TABLE t; --"');
  assert.equal(folded('ÜBER_Größe$1'), 'Über_größe$1');
  assert.equal(isWord('user') && isWord('left') && !isWord('value') && !isWord('date'), true);
  // For a window: no line break and no turned writing of a name looks like a part of the sentence around it.
  assert.deepEqual(['people', 'My Shop', 'a"b', 'a\nid = 1', 'a\u202eb', 'a\u200f\u061cb'].map(shown), ['people', '"My Shop"', '"a""b"', '"a\\u000aid = 1"', '"a\\u202eb"', '"a\\u200f\\u061cb"']);
});

test('a reviewed cell edit takes each name as the server gave it', () => {
  const profile = schema => ({ postgresql: { schema }, postgresqlGridEditing: true });
  for (const name of strange) {
    assert.deepEqual(gridNames(profile(name), name), { schema: name, table: name });
    const edit = { relation: '5', rowVersion: '8', identity: { column: name, type: 'int8', number: 1, value: '123' },
      column: { name, type: 'text', nullable: true, number: 2, typeModifier: -1 }, original: null, replacement: '' };
    assert.equal(wireGridEdit(edit).split('\0')[2], name);
    assert.equal(wireGridEdit(edit).split('\0').length, 14);
    for (const wrong of none) {
      assert.throws(() => wireGridEdit({ ...edit, column: { ...edit.column, name: wrong } }), /Reload the observed/);
      assert.throws(() => wireGridEdit({ ...edit, identity: { ...edit.identity, column: wrong } }), /Reload the observed/);
    }
  }
  for (const wrong of [...none, 'pg_catalog', 'pg_toast', 'information_schema']) assert.throws(() => gridNames(profile(wrong), 't'), /ordinary table/);
  for (const wrong of none) assert.throws(() => gridNames(profile('s'), wrong), /ordinary table/);
});

test('the question before a cell edit shows a name in one line', async () => {
  const table = 'Orders\nid = 9', field = 'Note\nafter  "nothing"', asked = [];
  const grid = { id: 'preview', schema: 'My-Shop 2', table, columns: [{ name: 'Id', type: 'int8' }, { name: field, type: 'text', nullable: false }], rows: [{ values: ['1', 'old'] }] };
  let receive;
  const none = { dispose() {} };
  const vscode = { ViewColumn: { Active: 1 }, window: { async showInputBox() { return 'new'; }, async showWarningMessage(text, { detail }) { asked.push(detail); },
    createWebviewPanel: () => ({ webview: { onDidReceiveMessage(fn) { receive = fn; return none; } }, onDidDispose: () => none }) } };
  await openPostgreSqlGrid({ vscode, table, progress: async (_title, action) => action(), api: { supportsPostgreSqlGrid: () => true, previewPostgreSqlGrid: async () => grid,
    preparePostgreSqlGridEdit: () => ({ id: 'edit', database: 'App', schema: grid.schema, table, identity: { column: 'Id', value: '1' }, column: { name: field }, original: 'old', replacement: 'new' }) } });
  await receive({ type: 'edit', row: 0, field: 1 });
  assert.deepEqual(asked[0].split('\n'), ['"App"."My-Shop 2"."Orders\\u000aid = 9"', '"Id" = 1', '"Note\\u000aafter  ""nothing""" before  "old"', '"Note\\u000aafter  ""nothing""" after  "new"']);
});

test('the statement of an estimate names things as the server reads them', () => {
  const read = (sql, schema = 'pilot') => parsePostgreSqlPlanQuery(sql, schema);
  assert.deepEqual(read('SELECT "Ünï.ID", "a""b", 이름, X$1 FROM "My-Shop 2"."T; --"\n\tWHERE "Ünï.ID"=-5;', 'My-Shop 2'), { schema: 'My-Shop 2', table: 'T; --',
    columns: ['Ünï.ID', 'a"b', '이름', 'x$1'], predicate: '"Ünï.ID"=-5', filter: { column: 'Ünï.ID', value: '-5' },
    canonicalSql: 'SELECT "Ünï.ID", "a""b", "이름", "x$1" FROM ONLY "My-Shop 2"."T; --" WHERE "Ünï.ID" = -5' });
  for (const name of strange) {
    const asked = read(`select ${quoted(name)} from ${quoted(name)}.${quoted(name)} where ${quoted(name)} = 1`, name);
    assert.deepEqual([asked.schema, asked.table, ...asked.columns, asked.filter.column], [name, name, name, name]);
  }
  // Without quotation marks a name is one of small letters, and a schema of the same letters in another case is another one.
  assert.equal(read('SELECT ID FROM Events').canonicalSql, read('select "id" from pilot."events"').canonicalSql);
  assert.notEqual(read('SELECT ID FROM Events').canonicalSql, read('SELECT "ID" FROM Events').canonicalSql);
  assert.equal(read('select id from "Sales".t', 'Sales').schema, 'Sales');
  assert.equal(read('select id from SALES.t', 'sales').schema, 'sales');
  for (const [sql, schema] of [['select id from Sales.t', 'Sales'], ['select id from "Sales".t', 'sales'], ['select id from "sales ".t', 'sales']]) {
    assert.throws(() => read(sql, schema), /approved PostgreSQL schema/);
  }
  // What is no name of a column and means something else to the server.
  assert.throws(() => read('select user from t'), /Put user in quotation marks/);
  assert.deepEqual(read('select "user", value from "select"').columns, ['user', 'value']);
  // Behind a dot the server takes each of these words for a name.
  assert.equal(read('select id from public.User where id = 1', 'public').canonicalSql, 'SELECT "id" FROM ONLY "public"."user" WHERE "id" = 1');
  for (const [sql, word] of [['select id from order', 'order'], ['select id from USER.t', 'USER'], ['select id from public.t where end = 1', 'end']]) assert.throws(() => read(sql, 'public'), new RegExp(`Put ${word} in quotation marks`));
  assert.throws(() => read('select "" from t'), /1 to 63 characters/);
  assert.throws(() => read(`select "${'x'.repeat(64)}" from t`), /1 to 63 characters/);
  for (const sql of ['select "id from t', 'select id"x" from t"', 'select U&"id" from t', 'select "id"."x" from t', 'select id from t where "id" = "id"', 'select id from t where id = 1 or "a" = 1',
    'select id from a.b.c', 'select id from "t"; select 1', 'select id from "t" t', 'select "id" as x from t', 'select nextval(1) from t', 'select "nextval"(1) from t', "select 'id' from t",
    'select id\u00a0from t', 'select id from t where id = 1x', 'select id from t where id = 1.5', 'select id from t\0', 'select , from t', 'select id, from t', 'select *, id from t']) {
    assert.throws(() => read(sql), { code: 'ROCKETBRAIN_JDBC_PLAN_QUERY', message: /single PostgreSQL SELECT/ }, sql);
  }
});

test('the worker learns every column by itself, all of them only for the star, and which names the server has to read', () => {
  const wire = (sql, approval) => wirePostgreSqlPlan(parsePostgreSqlPlanQuery(sql, 'pilot'), approval);
  assert.deepEqual(wire('select "a,b", "c=1" from t where "a,b" = 2'), { columns: 'a,b\0c=1', payload: '\0\0a,b\x002' });
  assert.equal(wire('select * from t').columns, '');
  assert.equal(wire('select "*" from t').columns, '*');
  assert.equal(wire('select id from t', { scopeFingerprint: 'f', relation: '5' }).payload, 'f\x005\0\0');
  // A database of one byte for each letter reads these two as über and größe. The server is asked, and nobody guesses.
  assert.deepEqual(wire('select "ÄÖ", ÜBER, größe from GRÖßE').payload.split('\0').slice(4), ['Über', 'grÖße']);
});

test('a plan and its review show names in one line, and two captures belong together by what the statement means', () => {
  const request = parsePostgreSqlPlanQuery('select "Id" from "Big\nTable" where "Id" = 4', 'My Shop');
  const fields = { request, database: 'App', relation: '7', version: '18', scopeFingerprint: 'a'.repeat(64), executionSql: 'SELECT "Id" FROM ONLY t' };
  const raw = '[{"Plan":{"Node Type":"Seq Scan","Relation Name":"Big\\nTable","Schema":"My Shop","Plan Rows":2}}]';
  const plan = normalizePostgreSqlPlan({ ...fields, raw });
  assert.equal(plan.nodes[0].name, 'Seq Scan · "Big\\u000aTable"');
  assert.match(renderPostgreSqlPlan(plan), /"App"\."My Shop" · 18\n/);
  assert.match(renderPostgreSqlPlan(plan), /Relation Name {2}Big\\u000aTable\n/);
  assert.match(renderPostgreSqlPlanReview({ estimate: plan }), /Review\n"App"\."My Shop"\."Big\\u000aTable"\n[\s\S]*Bound integer "Id"=4\n/);
  const again = normalizePostgreSqlPlan({ ...fields, raw, request: parsePostgreSqlPlanQuery('SELECT "Id" FROM "My Shop"."Big\nTable" WHERE "Id"=4;', 'My Shop') });
  assert.equal(comparePostgreSqlPlans(plan, again).counts.changed, 0);
  const small = normalizePostgreSqlPlan({ ...fields, raw, request: parsePostgreSqlPlanQuery('select Id from "Big\nTable" where "Id" = 4', 'My Shop') });
  assert.throws(() => comparePostgreSqlPlans(plan, small), /same PostgreSQL statement/);
});

test('the rows of a cell edit come with columns of every name, and with none that is no name', () => {
  const answer = (...names) => readReport([['G', '7'], ...names.map((name, index) => ['F', name, index ? 'text' : 'int8', 'false', String(index + 1), '-1']), ['R', '9', '1', 'old'], ['D', 'false']], 'grid-read');
  for (const name of strange) assert.deepEqual(answer(name, 'note').columns.map(column => column.name), [name, 'note']);
  for (const wrong of ['', 'a\0b', 'x'.repeat(64)]) assert.throws(() => answer('id', wrong), /grid metadata is invalid/);
});

/** The commands of a window whose editor has this text. */
function windowWith(getText) {
  const said = [], commands = new Map(), none = { dispose() {} };
  const document = { languageId: 'rocketbrain-jdbc', getText, version: 1 };
  const vscode = { env: {}, ProgressLocation: {}, workspace: { isTrusted: true, getConfiguration: () => ({ get: () => null }), registerTextDocumentContentProvider: () => none },
    commands: { registerCommand(name, run) { commands.set(name, run); return none; }, executeCommand: async () => undefined },
    window: { activeTextEditor: { document, selection: { isEmpty: true } }, async showErrorMessage(text) { said.push(text); },
      withProgress: (_options, work) => work({}, { isCancellationRequested: false, onCancellationRequested: () => none }) } };
  const api = registerJdbc(vscode,
  { workspaceState: { get: (_name, fallback) => fallback, async update() {} }, secrets: { async get() {}, async store() {}, async delete() {} }, subscriptions: [] }, undefined, { getJavaHome: () => null });
  api.sourceId = () => 'pilot';
  api.connectionId = id => id === 'pilot' ? 'connection-1' : null;
  return { api, vscode, said, run: name => commands.get('rocketbrain.jdbc.' + name)() };
}

test('a measurement review follows its PostgreSQL source when another opens and expires on reconnect during approval', async t => {
  const sql = 'select id from events', { api, run, vscode, said } = windowWith(() => sql);
  t.after(() => api.dispose());
  const request = parsePostgreSqlPlanQuery(sql, 'pilot');
  const estimate = normalizePostgreSqlPlan({ request, database: 'fixture', relation: '123', version: '17',
    scopeFingerprint: 'a'.repeat(64), executionSql: request.canonicalSql, raw: '[{"Plan":{"Node Type":"Seq Scan","Relation Name":"events"}}]' });
  const original = vscode.window.activeTextEditor;
  let selected = 'first', number = 1, reconnect = false;
  const measured = [], contexts = new Map();
  vscode.commands.executeCommand = (_command, name, value) => contexts.set(name, value);
  vscode.Uri = { from: parts => ({ ...parts, toString: () => parts.path }) };
  vscode.ViewColumn = { Beside: 2 };
  vscode.workspace.openTextDocument = async uri => ({ uri, getText: () => renderPostgreSqlPlanReview({ estimate }) });
  vscode.window.showTextDocument = async document => { vscode.window.activeTextEditor = { document }; };
  vscode.window.showWarningMessage = async (_message, _options, button) => { if (reconnect) number++; return button; };
  api.sourceId = () => selected;
  api.connectionId = id => id === 'first' ? `first-${number}` : 'second';
  api.supportsPostgreSqlMeasurements = id => id === 'first';
  api.reviewPostgreSqlMeasurement = async (_sql, { sourceId }) => {
    assert.equal(sourceId, 'first');
    selected = 'second';
    return { id: 'review', expiresAt: Date.now() + 30000, estimate };
  };
  api.measurePostgreSqlPlan = async (id, confirmed, { sourceId }) => { measured.push([id, confirmed, sourceId]); return estimate; };
  for (reconnect of [false, true]) {
    selected = 'first';
    vscode.window.activeTextEditor = original;
    await run('reviewPostgreSqlMeasurement');
    assert.equal(contexts.get('rocketbrain.postgreSqlMeasurements'), true);
    await run('measurePostgreSqlPlan');
    assert.deepEqual(measured, [['review', true, 'first']]);
  }
  assert.equal(said.length, 1);
});

test('a name with a line break is the same one in a file whose lines end with two signs', async () => {
  const asked = [], { api, run } = windowWith(selection => selection ? assert.fail() : 'select "Id"\r\nfrom "two\r\nlines"\r\n');
  const stop = async text => { asked.push(parsePostgreSqlPlanQuery(text, 'pilot').table); throw Error('No server.'); };
  Object.assign(api, { estimatePostgreSqlPlan: stop, reviewPostgreSqlMeasurement: stop });
  await run('estimatePostgreSqlPlan');
  await run('reviewPostgreSqlMeasurement');
  assert.deepEqual(asked, ['two\nlines', 'two\nlines']);
  api.dispose();
});

test('the window says why a statement is not estimated, and what to write in its place', async () => {
  let sql = 'select user from t', refusal;
  const { api, said, run: command } = windowWith(() => sql), run = () => command('estimatePostgreSqlPlan');
  api.estimatePostgreSqlPlan = async text => { if (refusal) throw refusal; return parsePostgreSqlPlanQuery(text, 'pilot'); };
  await run();
  sql = 'select * from Sales.orders'; await run();
  refusal = Object.assign(Error('Put the names in quotation marks.'), { code: 'ROCKETBRAIN_JDBC_PLAN_NAME' }); await run();
  // What an unknown error says may hold a file or a host.
  refusal = Error('D:\\private\\somebody'); await run();
  assert.deepEqual(said.map(text => text.replace('Rocketbrain JDBC: ', '')), ['Put user in quotation marks. Without them it is a word of PostgreSQL and no name.', 'Use a table in the approved PostgreSQL schema.',
    'Put the names in quotation marks.', 'The JDBC operation did not complete. Review the driver and connection settings.']);
  api.dispose();
});

test('a data source takes every schema the server can hold, and the driver gets it as one name', () => {
  const route = { host: '127.0.0.1', port: 5432, database: 'catalog', tls: 'loopback' };
  const schemaOf = url => new URLSearchParams(url.split('?')[1]).get('currentSchema');
  const other = { id: '00000000-0000-4000-a000-000000000001', name: 'Cluster', user: 'reader', jar: require('node:path').resolve('postgresql.jar'), host: '127.0.0.1', port: 26257, database: 'catalog',
    connectionType: 'default', authMode: 'no-auth', tlsMode: 'loopback' };
  for (const schema of [...strange, 'analytics,private']) {
    assert.equal(postgresqlRoute({ ...route, schema }).schema, schema);
    assert.equal(schemaOf(postgresJdbcUrl({ ...route, schema })), quoted(schema));
    assert.equal(schemaOf(cockroachJdbcUrl({ ...other, schema })), quoted(schema));
  }
  assert.equal(schemaOf(postgresJdbcUrl({ ...route, schema: 'pilot' })), 'pilot');
  for (const schema of none) {
    assert.throws(() => postgresqlRoute({ ...route, schema }), /schema name/);
    assert.throws(() => cockroachJdbcUrl({ ...other, schema }), /schema/);
  }
});

test('the row of a table opens also when a function has its name, and no other statement gets past the check that way', () => {
  const check = sql => reportQuery('jdbc:postgresql://127.0.0.1:5432/catalog', sql);
  for (const sql of ['SELECT * FROM "public"."nextval" LIMIT 500', 'SELECT * FROM "My ""Shop"""."dblink_log"']) check(sql);
  // The server calls the function in each of these, most of them without a parenthesis behind the name.
  for (const sql of ['SELECT * FROM "public"."nextval"(\'s\')', 'SELECT * FROM "public"."nextval" (\'s\')', 'SELECT (\'s\'::regclass)."nextval"', 'SELECT f."nextval" FROM regclass(\'s\') f',
    'SELECT * FROM "public"."a", LATERAL "nextval"(\'s\')', 'SELECT * FROM "public"."t" LIMIT (\'s\'::regclass)."nextval"', 'SELECT * FROM "a"."b" LIMIT 5; DROP TABLE t']) {
    assert.throws(() => check(sql), { code: 'ROCKETBRAIN_POSTGRESQL' }, sql);
  }
});

const { ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: jar, ROCKETBRAIN_POSTGRES_JAVA_HOME: javaHome } = process.env;
test('PostgreSQL estimates, measures and edits tables of every name', { skip: !bin || !jar || !javaHome, timeout: 400000 }, async t => {
  let saved;
  const api = createJdbcProfiles({ state: { get: () => saved, async update(_, value) { saved = value; } }, getJavaHome: () => javaHome, isTrusted: () => true });
  try { t.diagnostic(JSON.stringify(await verifyPostgreSqlNames(api, { bin, jar }))); }
  finally { api.dispose(); }
});
