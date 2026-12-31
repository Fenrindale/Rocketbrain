'use strict';

// Full-text Search of rows below a MySQL or MariaDB source (src/db/full-text-search-vscode.js): the window comes from what was read last, and the
// search connects each source by itself. Two sources have the same tables in the same schemas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerFullTextSearch } = require('../src/db/full-text-search-vscode');
const { rowWindow } = require('./helpers/row-window');

const FIND = 'rocketbrain.desktop.findUsagesWindow', NOTHING = 'rocketbrain.desktop.findNothing', WINDOW = 'rocketbrain.desktop.fullTextSearchWindow';

/** `answered`: what the window gives back for what it is shown. `searched`: the statements each server got. */
async function start(t, { answered = shown => ({ picked: shown.chosen }), keep = ['a', 'b'], ...given } = {}) {
  const searched = [], shown = [], state = new Map(); let search;
  const window = rowWindow({ ...given, database: {
    async lendCatalogService(work, { sourceId, assertSource }) {
      const { db } = window.sources.record(sourceId), letter = window.letterOf(sourceId); assert.ok(db, 'the source is connected'); assertSource();
      return work({ async searchRows(statements, { each }) {
        for (const [at, sql] of statements.entries()) {
          searched.push(`${letter} ${/FROM (\S+)/u.exec(sql)[1]}`); const [schema, name] = /FROM (\S+)/u.exec(sql)[1].split('.');
          if (window.servers[letter].schemas[schema]?.some(item => item.name === name)) each(at, { rows: [[1]], truncated: false }); else each(at, undefined, Object.assign(Error('no table'), { code: 'ER_NO_SUCH_TABLE', errno: 1146 }));
        }
      } });
    } }, register(vscode, own) {
    vscode.Uri.parse = value => { const [, scheme, path] = /^([\w-]+):(.*)$/u.exec(value); return vscode.Uri.from({ scheme, path }); };
    vscode.window.withProgress = (_, work) => work({ report() {} }, { isCancellationRequested: false });
    vscode.commands.executeCommand = async (id, ...values) => { shown.push([id, ...values]); return id === WINDOW ? { ...values[0], ...await answered(values[0], window), text: '7', mode: 'contains', columns: 'all', limit: 10 } : undefined; };
    search = registerFullTextSearch(vscode, { context: { globalState: { get: key => state.get(key), update: async (key, value) => { state.set(key, value); } } }, database: { ...own.database, selectedDatabaseExplorerItems: () => own.view.selection }, live: () => undefined, definition: async () => undefined });
  } });
  t.after(async () => { search.dispose(); await window.close(); }); await window.keep(...keep); window.questions('a'); window.questions('b');
  return Object.assign(window, { searched, seen: id => { const found = shown.filter(([own]) => own === id).map(([, value]) => value); for (let at = shown.length; at--;) if (shown[at][0] === id) shown.splice(at, 1); return found; } });
}
const treeOf = ({ sources }) => sources.map(({ name, schemas }) => [name, ...schemas.map(schema => `${schema.name}: ${schema.tables.map(table => table.name).join(' ')}`)]);

const find = async (window, ...rows) => { window.view.selection = rows; await window.run('rocketbrain.db.searchRows', undefined); return Object.fromEntries([WINDOW, FIND, NOTHING].map(id => [id, window.seen(id)])); };

test('the window shows the kept tables of every shown schema without a connection, and the search connects each source by itself', async t => {
  let quiet; const window = await start(t, { answered(shown, own) { quiet = [own.questions('a'), own.questions('b')]; return { picked: shown.chosen }; } }), { row, searched, opened } = window;
  const { [WINDOW]: [shown], [FIND]: [found] } = await find(window, await row('A'), await row('B', 'crm', 'tables', 'orders'));
  assert.deepEqual([treeOf(shown), quiet], [[['A', 'shop: orders', 'crm: orders'], ['B', 'crm: orders']], [[], []]]);
  assert.deepEqual(searched, ['a shop.orders', 'a crm.orders', 'b crm.orders']);
  assert.deepEqual(found.places.map(({ table }) => [table.source, table.schema, table.name]), [['A', 'shop', 'orders'], ['A', 'crm', 'orders'], ['B', 'crm', 'orders']]);
  // The definition beside the matches is that of the schema, also for a source that made room for the next one.
  assert.deepEqual(found.places.map(({ uri }) => /\b[ab]_(?:shop|crm)\b/u.exec(window.text(window.vscode.Uri.parse(uri)))[0]), ['a_shop', 'a_crm', 'b_crm']);
  const { command, args } = found.places[1].table; await window.run(command, ...args); assert.deepEqual(opened, [['data', 'a', { name: 'orders', schema: 'crm', kind: 'table' }, 'a_crm = 7 OR note = 7']]);
  assert.deepEqual(window.errors, []);
});

test('two rows of one source in different schemas are both in the window, and nothing else of it', async t => {
  const window = await start(t), { row, searched } = window;
  const { [WINDOW]: [shown] } = await find(window, await row('A', 'crm', 'tables', 'orders'), await row('A', 'shop'));
  assert.deepEqual([treeOf(shown), searched], [[['A', 'crm: orders', 'shop: orders']], ['a crm.orders', 'a shop.orders']]);
});

test('a table that is gone from the server is told by its name beside the others', async t => {
  const window = await start(t), { row, searched, servers } = window; servers.a.schemas.crm = [];
  const { [FIND]: [found] } = await find(window, await row('A')); assert.deepEqual([searched, found.places.length, found.notes], [['a shop.orders', 'a crm.orders'], 1, ['A: the table "orders" in "crm" is not on the server any more. Refresh the data source.']]);
  const { [NOTHING]: [nothing] } = await find(window, await row('A', 'crm', 'tables', 'orders')); assert.equal(nothing.notes.length, 1);
});

test('where Introspection Level keeps names only, the types are read for the window and what is kept stays as it is', async t => {
  const levels = { source: 1, schemas: {} }, window = await start(t, { levelStore: { read: id => id.startsWith('a') ? levels : { schemas: {} } } }), { row, searched, sources, ids } = window;
  assert.equal(sources.peek(ids.a, 'crm').tables[0].columns[0].type, undefined);
  const { [WINDOW]: [shown], [FIND]: [found] } = await find(window, await row('A', 'crm')); assert.deepEqual([treeOf(shown), searched, found.places.length], [[['A', 'crm: orders']], ['a crm.orders'], 1]);
  // The condition of the search goes by the types: a number is compared as one.
  const { command, args } = found.places[0].table; await window.run(command, ...args); assert.equal(window.opened[0].at(-1), 'a_crm = 7 OR note = 7'); assert.equal(sources.peek(ids.a, 'crm').level, 1);
});

test('a stopped server says so after the window, and no other server is asked instead', async t => {
  const window = await start(t), { row, searched, sources, ids } = window; await sources.connect(ids.b); window.stop('a');
  await assert.rejects(find(window, await row('A', 'shop')), /ECONNREFUSED|refused/u); assert.deepEqual([searched, sources.front().id], [[], ids.b]);
  // A source that was never read is connected before its window.
  window.start('a'); const never = await start(t, { keep: ['b'] }); never.stop('a'); await assert.rejects(find(never, await never.row('A')), /ECONNREFUSED|refused/u); assert.deepEqual(never.seen(WINDOW), []);
});
