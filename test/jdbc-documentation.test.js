'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createJdbcDocumentation } = require('../src/db/jdbc-documentation');
const { registerSqlDocumentation, COMMANDS } = require('../src/db/sql-documentation-vscode');

const sql = 'select i.title, inventory.label_of(i.id) from inventory.stock_item i where i.id = 517;';
const columns = [{ name: 'id', type: 'integer' }, { name: 'title', type: 'varchar(30)', comment: 'Book title', nullable: false }];
const result = (rows, names = ['value']) => ({ results: [{ columns: names.map(name => ({ name })), rows }] });

function fixture() {
  const connection = { schema: 'inventory', catalog: 'books', names: { fold: 'lower' }, product: 'PostgreSQL', version: '18.7', driver: 'Fixture' };
  const object = { name: 'stock_item', schema: connection.schema, catalog: connection.catalog, kind: 'TABLE' };
  const routine = { name: 'label_of', type: 'FUNCTION', specific: 'label_of_804' };
  const catalog = { connection, connectionId: 'login1', objects: [object], routines: [routine] };
  const model = { dialect: 'postgresql', database: 'inventory', tables: [{ name: object.name, columns }], views: [], routines: [routine] };
  const state = { trusted: true, selected: true, connectionId: catalog.connectionId, readonly: true, kind: 'r', events: [], descriptions: 0 };
  const trusted = () => state.trusted, current = () => state.selected;
  const source = { engine: 'postgresql', dialect: 'postgresql', async connect({ readOnly, autocommit }) {
    assert.equal(readOnly, true);
    assert.equal(autocommit, false);
    return { state: () => ({ ...connection, open: true, readOnly: state.readonly, autocommit: false }), closed: () => false,
      rollback: async () => state.events.push('rollback'), close: async () => state.events.push('close'),
      async run(text, options) {
        state.events.push(text);
        assert.ok(options.timeoutMs && options.maxBytes && options.maxRows <= 10);
        if (text.startsWith('SET ')) return { results: [] };
        if (text === 'SHOW transaction_read_only') return result([['on']]);
        if (text.startsWith('select c.relkind')) return result([[state.kind]]);
        if (text.startsWith('select pg_catalog.pg_get_functiondef')) return result([['CREATE FUNCTION inventory.label_of() ...']]);
        state.afterQuery?.();
        if (state.result) return state.result;
        if (text.startsWith('select count(*)')) return result([['1']]);
        if (text.startsWith('select *')) return result([['517', null]], ['id', 'title']);
        throw Error('Unexpected query.');
      } };
  } };
  const item = { id: 'p', kind: 'jdbc-profile', name: 'pg_books', label: 'PostgreSQL', engine: 'postgresql', dialect: 'postgresql',
    revision: 'private', server: 'private', active: () => true, route: () => ({}) };
  const live = { find: () => item, ofFile: () => item, kinds: new Set([item.kind]) };
  const search = { catalog: () => catalog, connectionId: () => state.connectionId, describe: async () => {
    state.descriptions++;
    await state.beforeReply?.();
    return { detail: { columns, comment: 'Small inventory' } };
  } };
  const docs = createJdbcDocumentation({ live, search, sources: { source: () => source }, trusted });
  const ask = (word, text = sql) => docs.editor(item, model, text, text.indexOf(word) + 1, current);
  const root = { kind: item.kind, profileId: item.id, profileRevision: item.revision };
  const parent = { kind: 'source-schema', label: connection.schema, parent: root };
  const table = { kind: 'jdbc-object', objectTarget: { profileId: item.id, connectionId: catalog.connectionId, objectIndex: 0, object }, parent };
  return { state, item, live, catalog, model, object, docs, ask, root, table, row: node => docs.row(node, current) };
}

test('the table, column and schema at the caret have their own headings; a key and an index need no SQL', async () => {
  const { ask, table, state, row, root } = fixture();
  const where = [['Data Source', 'pg_books'], ['Database', 'books'], ['Schema', 'inventory']];
  assert.deepEqual((await row(root)).rows, [['Dialect', 'PostgreSQL'], null, ['DBMS', 'PostgreSQL (ver. 18.7)'],
    ['Case sensitivity', 'plain=lower, delimited=exact'], ['Driver', 'Fixture']]);
  assert.deepEqual((await ask('inventory')).rows, where);
  const owner = [...where, ['Table', 'stock_item']];
  for (const [elementKind, label] of [['key', 'Key'], ['index', 'Index']]) {
    const page = await row({ kind: 'source-element', elementKind, element: { name: 'by_id' }, parent: table });
    assert.deepEqual(page.rows, [...owner, [label, 'by_id']]);
    assert.equal(page.code, undefined);
  }
  assert.equal(state.descriptions, 0);
  const column = await ask('title');
  assert.deepEqual(column.rows, [...owner, ['Column', 'title']]);
  assert.deepEqual(column.lines, ['Book title']);
  assert.match(column.code, /add title varchar\(30\) not null/);
  assert.equal(column.preview, undefined);
  const page = await ask('stock_item');
  assert.match(page.code, /create table stock_item/);
  assert.deepEqual(page.rows, owner);
  assert.deepEqual(page.lines, ['Small inventory']);
  assert.deepEqual(state.events, []);
  assert.doesNotMatch(JSON.stringify(page), /login1|private/);
});

test('ambiguous names, wrong qualifiers, CTE references, aliases and strings cannot select a table', async () => {
  const { ask, state, catalog, object, model } = fixture();
  for (const [word, text] of [['i.title', sql], ['stock_item', "select 'stock_item'"], ['stock_item', 'select * from archive.stock_item'],
    ['STOCK_ITEM', 'select * from "STOCK_ITEM"'], ['stock_item;', 'with stock_item as (select 1) select * from stock_item;']])
    assert.equal(await ask(word, text), undefined);
  catalog.objects.push({ ...object, catalog: 'other' });
  assert.equal(await ask('stock_item'), undefined);
  model.routines.push({ ...model.routines[0], specific: 'another' });
  assert.equal(await ask('label_of'), undefined);
  assert.equal(state.descriptions, 0);
  assert.deepEqual(state.events, []);
});

test('a PostgreSQL routine uses its driver specific name; no call to a user function is issued', async () => {
  const { ask, state } = fixture();
  const page = await ask('label_of');
  assert.deepEqual(page.rows.at(-1), ['Routine', 'label_of']);
  assert.match(page.code, /^CREATE FUNCTION/);
  assert.match(state.events.at(-3), /r\.specific_name::text = 'label_of_804'/);
  assert.match(state.events.at(-3), /r\.routine_definition is not null/);
  assert.deepEqual(state.events.slice(-2), ['rollback', 'close']);
});

test('only the preview ticket selects the quoted table; count is a separate click on a new read-only transaction', async () => {
  const { docs, row, table, state, object } = fixture();
  object.name = 'stock "item"; --';
  const { preview } = await row(table);
  assert.deepEqual(Object.keys(preview), ['ticket']);
  assert.equal(await docs.preview({ ticket: 'unknown' }), undefined);
  assert.deepEqual(state.events, []);
  assert.deepEqual(await docs.preview({ ...preview, name: 'other' }), { columns: ['id', 'title'], rows: [['517', null]] });
  assert.deepEqual(state.events.slice(-3), ['select * from "inventory"."stock ""item""; --" limit 10', 'rollback', 'close']);
  assert.deepEqual(await docs.preview({ ...preview, count: true }), { count: 1 });
  assert.match(state.events.at(-3), /^select count\(\*\) from /);
  state.kind = 'v';
  assert.equal(await docs.preview(preview), undefined);
  assert.match(state.events.at(-3), /^select c\.relkind/);
  state.readonly = false;
  await assert.rejects(docs.preview(preview), /read-only/);
  assert.deepEqual(state.events.slice(-2), ['rollback', 'close']);
});

test('connection changes, workspace trust and row selection are checked when reads finish', async () => {
  const { ask, state, docs } = fixture();
  const { preview } = await ask('stock_item');
  state.afterQuery = () => { state.trusted = false; };
  await assert.rejects(docs.preview(preview), /changed/);
  assert.deepEqual(state.events.slice(-2), ['rollback', 'close']);
  assert.equal(await docs.preview(preview), undefined);
  state.trusted = true;
  state.beforeReply = () => { state.selected = false; };
  await assert.rejects(ask('title'), /changed/);
  state.selected = true;
  state.beforeReply = () => { state.connectionId = 'login2'; };
  await assert.rejects(ask('stock_item'), /changed/);
});

test('refresh on the same login cannot reuse a description or preview for a different catalog entry', async () => {
  const { ask, state, docs, object, model, catalog } = fixture();
  const { preview } = await ask('stock_item');
  const other = { ...object, name: 'other' };
  state.afterQuery = () => { catalog.objects[0] = other; };
  assert.equal(await docs.preview(preview), undefined);
  assert.deepEqual(state.events.slice(-2), ['rollback', 'close']);
  catalog.objects[0] = object;
  const waiting = Promise.withResolvers(), started = Promise.withResolvers();
  state.beforeReply = () => { started.resolve(); return waiting.promise; };
  const earlier = ask('stock_item');
  await started.promise;
  catalog.objects[0] = other;
  model.tables[0] = { name: 'other', columns };
  state.beforeReply = undefined;
  const later = ask('other', 'select * from inventory.other');
  waiting.resolve();
  assert.equal(await earlier, undefined);
  assert.equal((await later).title, 'other');
  assert.equal(state.descriptions, 3);
});

test('a saved SQL console resolves only the names in the last outline, without a session or a login', async () => {
  const { ask, live, state, item, model, object, docs } = fixture();
  const saved = { ...object, detail: { columns: [{ name: 'id' }] } };
  const outline = { ticket: 'saved', objects: [saved], connection: { schema: 'inventory', catalog: 'books' },
    routines: [{ name: 'label_of', type: 'FUNCTION' }] };
  item.active = () => false;
  live.jdbcOutline = async () => outline;
  const at = word => docs.editor(item, undefined, sql, sql.indexOf(word) + 1, () => true);
  const page = await at('stock_item');
  assert.match(page.lines[0], /Last known/);
  assert.equal(page.preview, undefined);
  assert.equal(page.code, undefined);
  assert.equal((await at('label_of')).code, undefined);
  assert.deepEqual((await at('id)')).rows.at(-1), ['Column', 'id']);
  assert.equal(await ask('title'), undefined);
  assert.equal(await at('title'), undefined);
  outline.routinesTruncated = true;
  assert.equal(await ask('label_of'), undefined);
  model.database = 'elsewhere';
  assert.equal(await ask('stock_item'), undefined);
  assert.equal(state.descriptions, 0);
  assert.deepEqual(state.events, []);
});

test('a preview cannot be replayed for a changed source, run twice concurrently or reused after eviction', async () => {
  const { ask, item, docs, state } = fixture();
  const { preview } = await ask('stock_item');
  item.revision = 'changed';
  assert.equal(await docs.preview(preview), undefined);
  assert.deepEqual(state.events, []);
  item.revision = 'private';
  const first = docs.preview(preview);
  assert.equal(await docs.preview(preview), undefined);
  assert.equal((await first).rows.length, 1);
  for (let i = 0; i < 32; i++) await ask('stock_item');
  assert.equal(await docs.preview(preview), undefined);
  assert.equal(state.events.filter(event => event.startsWith('select *')).length, 1);
});

test('a cancelled or incomplete preview is rolled back and a later click can retry', async () => {
  const { ask, docs, state } = fixture();
  const { preview } = await ask('stock_item');
  state.afterQuery = () => { throw Object.assign(Error('cancelled'), { code: 'ROCKETBRAIN_JDBC_CANCELLED' }); };
  await assert.rejects(docs.preview(preview), /cancelled/);
  assert.deepEqual(state.events.slice(-2), ['rollback', 'close']);
  state.afterQuery = undefined;
  for (const flags of [{ truncated: true }, { cut: [[0, 0]] }, { rows: Array(11).fill(['1']) }, { rows: [['1', '2']] }]) {
    state.result = result([['1']]);
    Object.assign(state.result.results[0], flags);
    await assert.rejects(docs.preview(preview), /Incomplete/);
    assert.deepEqual(state.events.slice(-2), ['rollback', 'close']);
  }
  state.result = undefined;
  assert.deepEqual(await docs.preview({ ...preview, count: true }), { count: 1 });
});

test('Ctrl+Q in a JDBC editor ignores a response overtaken by an edit, dialect switch or catalog replacement', async t => {
  const { live, docs, model, state } = fixture();
  const uri = { toString: () => 'file:///console.sql' }, document = { uri, version: 1, languageId: 'sql', getText: () => sql };
  const commands = new Map(), quiet = () => ({ dispose() {} });
  const vscode = { commands: { registerCommand(id, run) { commands.set(id, run); return quiet(); }, executeCommand: async () => undefined },
    window: { registerWebviewViewProvider: quiet, onDidChangeTextEditorSelection: quiet },
    workspace: { isTrusted: true, textDocuments: [document], getConfiguration: () => ({ get: (_key, fallback) => fallback }), onDidChangeConfiguration: quiet } };
  let dialect = 'postgresql', current = model;
  const controller = registerSqlDocumentation(vscode, { catalogOf: () => current }, {
    database: { liveConsoleDialect: () => dialect }, dbConnections: { jdbcDocumentation: docs, liveConsoles: live }
  });
  t.after(() => controller.dispose());
  const get = () => commands.get(COMMANDS.name)(uri.toString(), sql.indexOf('stock_item') + 1);
  assert.equal((await get()).title, 'stock_item');
  for (const edit of [() => document.version++, () => current = { ...model }, () => dialect = 'h2']) {
    state.beforeReply = edit;
    assert.equal(await get(), undefined);
  }
});
