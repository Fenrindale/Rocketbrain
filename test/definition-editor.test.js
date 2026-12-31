'use strict';

// The tab of a definition of PostgreSQL, MySQL or MariaDB that is changed and submitted (docs/desktop-05700-edit-definitions.md). The server is a stand-in; the integration tests of definition-editing ask real ones.
const test = require('node:test');
const assert = require('node:assert/strict');
const { definitionHost } = require('./helpers/definition-host');
const { dialectOf } = require('../src/db/definition-editor-vscode');
const { postgresqlEditing, mysqlBase, mysqlEditing } = require('../src/db/definition-editing');
const { namesOf } = require('../src/db/tree-objects');
const { answerQuestions } = require('./helpers/catalog-window');
const { fakeSources } = require('./helpers/mysql-sources-fake');

const { label } = namesOf({ family: 'jdbc', dialect: 'postgresql', current: 'public' });
const routine = more => ({ oid: '20', schema: 'public', name: 'twice', kind: 'f', given: 'n integer', own: 'n integer', result: 'integer', types: [['i', 'integer']], language: 'sql', source: 'select n', library: null, body: null, change: 'v', strict: false, definer: false, leakproof: false, parallel: 'u',
  cost: 100, rows: 0, many: false, support: '-', settings: null, transforms: null, owner: 'clerk', comment: null, extension: null, made: false, aggregate: null, ...more });

/** A tab of the function `twice`. `apply(statements, server)` is what the server does with them; without it they fail. */
async function functionTab(t, { apply } = {}) {
  const host = definitionHost(t), server = { items: [routine()], ran: [] }, consoles = [], opened = [];
  const query = async sql => {
    if (/server_version_num/u.test(sql)) return { rows: [['160004']] }; if (/aclexplode/u.test(sql)) return { rows: [['{}']] };
    const [, name] = /proname::text = '(\w+)'/u.exec(sql) ?? [], [, oid] = /p\.oid = (\d+)/u.exec(sql) ?? []; return { rows: server.items.filter(item => item.name === name && (!oid || item.oid === oid)).map(item => [JSON.stringify(item)]) };
  };
  const source = { id: 'p', ask: work => work(query), assertCurrent() {}, async run(statements) { server.ran.push(statements); try { if (!apply) throw Error('syntax error'); await apply(statements, server); return { completed: statements.length }; } catch (failure) { return { completed: 1, failure }; } } };
  const { readPostgresql } = require('../src/db/definition-editing'), options = { label, prefix: '' };
  const open = async start => {
    let now = start; const migration = { ...postgresqlEditing({ source, kind: 'routines', schema: 'public', options, moved: ({ name, oid }) => { now = { name, specific: `${name}_${oid}` }; }, toConsole: async text => { consoles.push(text); } }), open: ({ name, oid }) => { opened.push(name); return open({ name, specific: `${name}_${oid}` }); } };
    return host.app.openSourceDefinition({ key: `jdbc:p:${start.specific}`, source: 'books', object: { schema: 'public', name: start.name, kind: 'function' }, migration, alive: () => true, openData() {}, async read() { const { text, at, base } = await readPostgresql(query, 'routines', 'public', now, options); return { text, at, base, dialect: 'postgresql' }; } });
  };
  await open({ name: 'twice', specific: 'twice_20' });
  return { ...host, server, consoles, opened, document: () => host.vscode.window.activeTextEditor.document, change: (from, to) => { const document = host.vscode.window.activeTextEditor.document; assert.ok(document.getText().includes(from), from); document.change(document.getText().replace(from, () => to)); } };
}

test('a function is submitted after the window showed its statements, and the tab has the new text', async t => {
  const at = await functionTab(t, { apply: (_, server) => { server.items[0].source = 'select n * 2'; } }), document = at.document(); assert.equal(document.uri.scheme, 'rocketbrain-object-edit'); assert.equal(dialectOf(document.uri), 'postgresql'); assert.equal(at.state.enabled, undefined);
  at.change('select n', 'select n * 2'); assert.equal(at.state.enabled, true); const shown = []; at.state.review = ({ preview }) => { shown.push(preview); return undefined; }; await at.run('submit'); assert.deepEqual([shown.length, at.server.ran], [1, []], 'Cancel sends nothing');
  at.state.review = ({ preview }) => ({ text: preview }); await at.run('submit'); assert.deepEqual(at.errors, []);
  assert.deepEqual(at.server.ran, [['begin;', 'create or replace function twice(n integer) returns integer\n    language sql\nas\n$$select n * 2$$;', 'commit;']]); assert.equal(at.state.enabled, false); assert.equal(document.isDirty, false); assert.match(document.getText(), /select n \* 2/u);
  at.change('select n * 2', 'select n * 3'); await at.run('rollback'); assert.match(document.getText(), /select n \* 2/u); assert.equal(at.state.enabled, false);
});

test('a failure keeps the draft, and what the server does not keep is not sent', async t => {
  const at = await functionTab(t); at.change('select n', 'select n from'); at.state.review = ({ preview }) => ({ text: preview }); await at.run('submit'); assert.match(at.errors.pop(), /syntax error/u); assert.match(at.document().getText(), /select n from/u); assert.equal(at.state.enabled, true);
  await at.run('rollback'); at.change('    language sql', '  language   sql'); at.state.review = () => assert.fail('no window'); await at.run('submit'); assert.deepEqual([at.told, at.errors, at.server.ran.length], [['The database keeps nothing of these changes.'], [], 1]);
  at.change('create function', 'create nothing'); await at.run('submit'); assert.match(at.errors.pop(), /Keep one CREATE FUNCTION/u);
});

test('the window opens its statements in a console of the data source', async t => {
  const at = await functionTab(t); at.change('select n', 'select 7'); at.state.review = ({ preview }) => ({ text: preview, console: true }); await at.run('submit'); assert.deepEqual([at.consoles.length, at.server.ran, at.errors], [1, [], []]); assert.match(at.consoles[0], /^create or replace function/u); assert.match(at.document().getText(), /select 7/u);
});

test('a function that is made again keeps its tab, and Refresh reads the new one', async t => {
  const at = await functionTab(t, { apply: (statements, server) => { assert.equal(statements[1], 'drop function twice(integer);'); server.items = [routine({ oid: '31', result: 'bigint' })]; } }), document = at.document();
  at.change('returns integer', 'returns bigint'); at.state.review = ({ preview }) => ({ text: preview }); await at.run('submit'); assert.deepEqual(at.errors, []); assert.match(document.getText(), /returns bigint/u);
  at.server.items[0].source = 'select 9'; await at.app.refresh(document.uri); assert.match(document.getText(), /select 9/u); assert.equal(at.tabs.length, 1);
});

test('a function with another name gets another tab', async t => {
  const at = await functionTab(t, { apply: (statements, server) => { assert.deepEqual(statements.slice(1, -1), ['alter function twice(integer) rename to double_of;']); server.items[0].name = 'double_of'; } }), old = at.document();
  at.change('twice(n', 'double_of(n'); at.state.review = ({ preview }) => ({ text: preview }); await at.run('submit'); assert.deepEqual([at.errors, at.opened, old.isClosed], [[], ['double_of'], true]);
  assert.deepEqual(at.tabs.map(tab => tab.input.uri.path), ['/Database/books/public/routines/double_of']); assert.equal(at.document().isDirty, false); assert.match(at.document().getText(), /^create function double_of\(/u);
});

test('statements that ran before the new text could not be read are told', async t => {
  const at = await functionTab(t, { apply: (_, server) => { server.items = []; } }); at.state.warnings = []; at.change('select n', 'select 1'); at.state.review = ({ preview }) => ({ text: preview }); await at.run('submit');
  assert.deepEqual(at.errors, []); assert.match(at.state.warnings[0], /^The database applied the migration\. Refresh the definition before submitting again\. twice is no longer there/u);
  const late = await functionTab(t, { apply() {} }); late.change('select n', 'select 1'); late.server.items[0].source = 'select 5'; late.state.review = ({ preview }) => ({ text: preview }); await late.run('submit'); assert.match(late.errors[0], /changed on the server/u); assert.deepEqual(late.server.ran, []);
});

/** The function `half` of a MySQL server, with what its account may read of the rights of others. `fails(sql, server)` is the error of a statement. */
function mysqlFunction({ fails = () => undefined, rights } = {}) {
  const server = { create: 'CREATE DEFINER=`me`@`%` FUNCTION `half`(n int) RETURNS int\n    DETERMINISTIC\nreturn n / 2', name: 'half', ran: [] }, names = namesOf({ family: 'mysql', dialect: 'mysql', current: 'shop' }), consoles = [];
  const gone = () => Object.assign(Error('gone'), { code: 'ROCKETBRAIN_OBJECT_SOURCE_UNAVAILABLE' }), textOf = create => create.replace(/^CREATE DEFINER=`me`@`%` FUNCTION/u, 'create definer = me@`%` function').replaceAll('`', name => name).replace('`half`', 'half') + ';\n\n';
  const read = async name => { if (!server.create || server.name !== name) throw gone(); const loaded = { object: { schema: 'shop', name, kind: 'function' }, dialect: 'mysql', source: server.create, settings: { sql_mode: "ANSI,IT'S", collation_connection: 'utf8mb4_bin' } }; const text = textOf(server.create); return { text, base: await mysqlBase(async sql => { assert.match(sql, /procs_priv/u); if (!rights) throw Error('denied'); return { rows: rights }; }, loaded, text, names.label) }; };
  const run = async statements => { let completed = 0; for (const sql of statements) { server.ran.push(sql); const failure = fails(sql, server); if (failure) return { completed, failure }; if (/^drop/u.test(sql)) server.create = undefined; if (/^create/iu.test(sql)) server.create = sql.replace(/;$/u, '').replace(/^create definer = me@`%` function half/u, 'CREATE DEFINER=`me`@`%` FUNCTION `half`'); completed++; } return { completed }; };
  return { server, consoles, read, migration: mysqlEditing({ id: 'm', source: () => ({ run }), read, toConsole: async text => { consoles.push(text); } }) };
}
const submit = async ({ read, migration }, from, to) => { const { base } = await read('half'), draft = base.text.replace(from, to); return migration.submit(base, draft, migration.plan(base, draft).preview, () => {}, new AbortController().signal); };

test('a routine of MySQL is made again in the mode of the session that made it, with the rights of others', async () => {
  const at = mysqlFunction({ rights: [['clerk', '%', 'Execute,Alter Routine,Grant'], ['reader', '', 'Execute'], ['none', '%', '']] }), saved = await submit(at, 'n / 2', 'n / 3'); assert.match(saved.text, /n \/ 3/u);
  assert.deepEqual(at.server.ran.map(sql => sql.split('\n')[0]), ["set session sql_mode = 'ANSI,IT''S';", 'set session collation_connection = utf8mb4_bin;', 'drop function half;', 'create definer = me@`%` function half(n int) RETURNS int', 'grant execute, alter routine on function half to clerk@`%` with grant option;', 'grant execute on function half to reader;']);
});

test('MySQL does not take a dropped routine back, and so it is made again as it was', async () => {
  const wrong = sql => /n \/ 0/u.test(sql) ? Error('no such thing') : undefined, at = mysqlFunction({ fails: wrong }), before = (await at.read('half')).text;
  await assert.rejects(submit(at, 'n / 2', 'n / 0'), /^Error: no such thing The definition from before was put back\.$/u); assert.equal((await at.read('half')).text, before);
  const never = mysqlFunction({ fails: sql => /^create/iu.test(sql) ? Error('read only') : undefined }), error = await submit(never, 'n / 2', 'n / 4').then(() => undefined, error => error);
  assert.match(error.message, /half was dropped and could not be made again: read only Its statements are in a new query console\./u); assert.equal(error.rescue, 'CREATE DEFINER=`me`@`%` FUNCTION `half`(n int) RETURNS int\n    DETERMINISTIC\nreturn n / 2;');
  const first = mysqlFunction({ fails: sql => /^drop/u.test(sql) ? Error('denied') : undefined }); await assert.rejects(submit(first, 'n / 2', 'n / 4'), /^Error: denied$/u, 'nothing ran'); assert.equal(first.server.ran.filter(sql => /^create/iu.test(sql)).length, 0);
  const last = mysqlFunction({ rights: [['clerk', '%', 'Execute']], fails: sql => /^grant/u.test(sql) ? Error('no grant') : undefined }), { saved, warning } = await submit(last, 'n / 2', 'n / 4'); assert.match(saved.text, /n \/ 4/u); assert.equal(warning, 'no grant 2 of 3 statements ran.');
});

test('a view of a MySQL source can be changed where the source takes changes, and a table is only shown', async t => {
  const { sources, ids } = fakeSources({ servers: { a: { schemas: { shop: ['orders', { name: 'cheap', kind: 'view' }] } } } }); t.after(() => sources.dispose()); sources.onDidChange(({ sourceId, kind }) => { if (kind === 'connected') answerQuestions(sources.record(sourceId).db); });
  const host = definitionHost(t, { database: { sources } }), { app, state, errors, vscode } = host, cheap = { schema: 'shop', name: 'cheap', kind: 'view' }, open = async object => { await app.openTableDefinition(object, undefined, undefined, { sourceId: ids.a }); return vscode.window.activeTextEditor.document; };
  assert.equal((await open(cheap)).uri.scheme, 'rocketbrain-object-source', 'nothing runs statements here'); let isReadOnly = true; const asked = [], ran = [];
  app.attachChanges((id, schema) => { asked.push([id, schema]); return { isReadOnly, names: namesOf({ family: 'mysql', dialect: 'mariadb', current: 'shop' }), run: async list => { ran.push(...list); return { completed: list.length }; } }; });
  assert.equal((await open(cheap)).uri.scheme, 'rocketbrain-object-source'); isReadOnly = false; assert.equal((await open({ schema: 'shop', name: 'orders', kind: 'table' })).uri.scheme, 'rocketbrain-object-source'); assert.deepEqual(asked, [[ids.a, 'shop']]);
  const document = await open(cheap); assert.deepEqual([document.uri.scheme, document.uri.path, dialectOf(document.uri)], ['rocketbrain-object-edit', '/Database/A/shop/views/cheap', 'mariadb']);
  document.change(document.getText().replace('select 1', 'select 2')); state.review = ({ preview }) => ({ text: preview }); await host.run('submit'); assert.deepEqual(errors, []); assert.match(ran[0], /^create or replace [^]*cheap[^]*\bas\s+select 2 [^]*;$/iu); assert.equal(ran.length, 1);
});
