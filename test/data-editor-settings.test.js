'use strict';

// The rows of Settings | Database | Data Editor and Viewer, each with what it changes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gridReads, previewRows, readPreviewRowsFrom } = require('../src/db/grid-reads');
const { cellLink } = require('../src/cell-link');
const { binaryColumns } = require('../src/db/result-analysis');
const { gridFormats, zonedTime } = require('../src/db/grid-formats');
const { consoleOf } = require('./helpers/live-console');
const { gridOf, runtime } = require('./helpers/grid-page');
const { tablesOf } = require('./helpers/live-table');
const { missing, openDatabase } = require('./helpers/engine-database');

const from = values => (name, usual) => Object.hasOwn(values, name) ? values[name] : usual;
const options = { skip: runtime.skip, timeout: 60000 };
const page = fs.readFileSync(path.join(__dirname, '../src/ui/results.js'), 'utf8');

test('no row of the page is without effect, but for the two that are left off', () => {
  const catalog = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainSettingsCatalog.ts'), 'utf8');
  assert.deepEqual([...catalog.matchAll(/key: '(fixed:dataEditor\.\w+)', label: '[^']*', kind: '(\w+)'/gu)].map(([, key, kind]) => `${key} ${kind}`),
    ['fixed:dataEditor.detectBinary caption', 'fixed:dataEditor.geometryHex checkbox', 'fixed:dataEditor.arrayAsText checkbox', 'fixed:dataEditor.addColumns caption', 'fixed:dataEditor.allowOpening caption']);
  const { properties } = require('../package.json').contributes.configuration;
  for (const [, key] of catalog.matchAll(/'(rocketbrain\.database\.dataEditor\.\w+)'/gu)) assert.ok(properties[key], key);
});

test('a wrong number of the settings counts as the usual one', () => {
  assert.deepEqual(gridReads(from({})), { valueBytes: 204800, prefetch: 100 });
  assert.deepEqual(gridReads(from({ maxBytesPerValue: 10, prefetchSize: 2000 })), { valueBytes: 10, prefetch: 2000 });
  for (const wrong of [0, -1, 1.5, '12', null, 2 ** 31]) assert.deepEqual(gridReads(from({ maxBytesPerValue: wrong, prefetchSize: wrong })), { valueBytes: 204800, prefetch: 100 });
  for (const [values, rows] of [[{}, 10], [{ previewRows: 3 }, 3], [{ previewRows: 0 }, 10], [{ showFirstRows: false, previewRows: 3 }, 0]]) { readPreviewRowsFrom(from(values)); assert.equal(previewRows(), rows); }
  readPreviewRowsFrom(from({}));
});

test('a grid takes as much of a value as the settings say, and a question without them all of it', async t => {
  const { service, run } = await consoleOf(t), sql = "select 'abcdefgh' as words, x'0011223344' as bytes, 'abc' as short, 12345678 as number";
  const { rows, cut, cutSizes } = await service.query(sql, { sessionId: 'a', reads: { valueBytes: 4, prefetch: 10 } });
  assert.deepEqual([rows, cut, cutSizes], [[['abcd', '0x00112233', 'abc', '12345678']], [[0, 0], [0, 1]], [8, 5]]);
  const whole = await service.query(sql, { sessionId: 'a' });
  assert.deepEqual([whole.rows[0].slice(0, 2), whole.cut], [['abcdefgh', '0x0011223344'], undefined]);
  assert.equal((await run('select 1 as one')).result.rows.length, 1);
});

for (const engine of ['h2', 'hsqldb', 'derby', 'duckdb', 'postgresql']) test(`the driver of ${engine} takes the limit of a value and the prefetch`, { skip: missing(engine), timeout: 180000 }, async t => {
  const { query, service, run } = await openDatabase(t, engine), text = engine === 'derby' ? 'clob' : engine === 'hsqldb' ? 'varchar(100)' : 'text', bytes = engine === 'postgresql' ? 'bytea' : engine === 'hsqldb' ? 'varbinary(20)' : 'blob';
  await run(`create table kinds(id bigint not null primary key, words ${text}, bytes ${bytes})`);
  const hex = { derby: "cast(X'0011223344' as blob)", postgresql: "'\\x0011223344'::bytea", duckdb: "'\\x00\\x11\\x223D'::blob" }[engine] ?? "X'0011223344'";
  for (let id = 1234561; id <= 1234567; id++) await query(`insert into kinds values (${id}, 'abcdefgh', ${hex})`);
  const cut = await service.query('select * from kinds order by id', { sessionId: 'a', reads: { valueBytes: 4, prefetch: 2 } });
  assert.equal(cut.rows.length, 7);
  assert.deepEqual([cut.rows[6].map(String), cut.cut.slice(0, 2), cut.cutSizes.slice(0, 2)], [['1234567', 'abcd', '0x00112233'], [[0, 1], [0, 2]], engine === 'derby' ? [null, null] : [8, 5]]);
  const whole = await service.query('select * from kinds order by id', { sessionId: 'a', reads: { valueBytes: 8, prefetch: 100000 } });
  assert.deepEqual([whole.rows[0].map(String), whole.cut], [['1234561', 'abcdefgh', '0x0011223344'], undefined]);
});

test('a table opens sorted by its key where the settings ask for it, and keeps an order of its own', async t => {
  const more = "; create table pair(a integer, b integer, c text, primary key(b, a)); insert into pair values (1,2,'x'),(2,1,'y'); create table named(name text primary key); insert into named values ('b'),('a')";
  const { open, tables, output, send } = await tablesOf(t, { more, memory: { own: { where: '', order: 'c' } } });
  let direction = 'asc'; tables.sortByKey = () => direction;
  const record = await open('big');
  assert.deepEqual([record.tableQuery.order, record.tableQuery.sort], ['n', [{ column: 'n', direction: 'asc' }]]);
  assert.equal(output().at(-1), '(connected) SELECT t.* FROM big t ORDER BY n LIMIT 11');
  assert.deepEqual([(await open('pair')).tableQuery.order, (await open('named')).tableQuery.order, (await open('small', 'view')).tableQuery.order], ['a, b', '', '']);
  // Taken away by hand it stays away in this tab.
  await send(record, 'queryTable', { where: '', order: '' });
  assert.equal(record.tableQuery.order, '');
  await send(record, 'queryTable', { where: '', order: 'label' });
  assert.equal(tables.memory.read('big').order, 'label');
  direction = 'desc';
  const other = await tablesOf(t, { memory: { big: { where: 'n < 9', order: '' } } }); other.tables.sortByKey = () => direction;
  assert.deepEqual([(await other.open('big')).tableQuery.order, other.tables.memory.read('big')], ['n DESC', { where: 'n < 9', order: '' }]);
  const kept = await tablesOf(t, { memory: { big: { where: '', order: 'label' } } }); kept.tables.sortByKey = () => 'asc';
  assert.equal((await kept.open('big')).tableQuery.order, 'label');
  const off = await tablesOf(t);
  assert.equal((await off.open('big')).tableQuery.order, '');
});

test('bytes are texts or UUIDs only when every value of the column is', () => {
  const hex = text => '0x' + Buffer.from(text).toString('hex'), of = (type, values, more = {}) => binaryColumns({ columns: ['c'], fields: [{ type }], rows: values.map(value => [value]), ...more })[0];
  assert.equal(of('BLOB', [hex('hello'), null, hex('한글\n')]), 'text');
  assert.equal(of('bytea', ['0x123e4567e89b42d3a456426614174000', null]), 'uuid');
  assert.equal(of('BINARY(16)', [hex('abcdefghijklmnop')]), 'text');
  assert.equal(of('BLOB', [hex('hello'), '0x00ff']), undefined);
  assert.equal(of('BLOB', ['0x123e4567e89b42d3a456426614174000', '0x00ff']), undefined);
  for (const values of [[null], [], ['0x'], ['0x07'], ['0xefbfbd'], ['0xff']]) assert.equal(of('BLOB', values), undefined, String(values));
  assert.equal(of('TEXT', [hex('hello')]), undefined, 'a text that looks like bytes is a text');
  assert.equal(of('BLOB', [hex('hello')], { cut: [[0, 0]] }), undefined);
});

test('a moment with an offset is shown by the clocks of the chosen zone, and everything else as it comes', () => {
  for (const [value, zone, expected] of [['2026-12-31 23:30:00+00', 'Asia/Seoul', '2027-01-01 08:30:00+09:00'], ['2026-07-01 12:00:00.123456 +00:00', 'America/New_York', '2026-07-01 08:00:00.123456 -04:00'],
    ['2026-01-01 12:00:00Z', 'America/New_York', '2026-01-01 07:00:00-05:00'], ['2026-01-01 00:10:00+05:30', 'UTC', '2025-12-31 18:40:00+00:00'], ['2026-01-01 00:10-03', 'UTC', '2026-01-01 03:10+00:00'],
    ['2026-01-01 12:00:00', 'Asia/Seoul', '2026-01-01 12:00:00'], ['infinity', 'Asia/Seoul', 'infinity'], ['12:00:00+00', 'Asia/Seoul', '12:00:00+00'], ['0001-01-01 00:00:00+00', 'America/New_York', '0001-01-01 00:00:00+00']])
    assert.equal(zonedTime(value, zone), expected, `${value} ${zone}`);
  assert.equal(gridFormats(from({ timeZone: ' asia/seoul ' })).timeZoneName, 'Asia/Seoul');
  for (const zone of ['', 'Nowhere/City', 7]) assert.equal(gridFormats(from({ timeZone: zone })), undefined);
});

test('a text is a link with its protocol, and without one only where the settings say so and it cannot be a file', () => {
  const kinds = (texts, assume) => texts.map(text => cellLink(text, assume)?.kind);
  assert.deepEqual(kinds(['https://example.com/a', ' http://example.com ', 'file:///C:/a/b.txt', 'file://server/share/a', 'ftp://example.com', 'mailto:a@example.com', 'https://user:x@example.com', 'plain', 7]),
    ['https', 'http', 'file', ...Array(6).fill(undefined)]);
  const bare = ['www.example.com', 'example.com/help', 'example.com:8080', 'docs.example.co.kr?q=1', 'readme.md', 'a.txt', 'example.com', 'a@example.com/x', 'two words.com/x', '1.5/2', 'localhost:80'];
  assert.deepEqual(kinds(bare, false), Array(bare.length).fill(undefined));
  assert.deepEqual(kinds(bare, true), ['http', 'http', 'http', 'http', ...Array(7).fill(undefined)]);
  assert.equal(cellLink('example.com/help', true).href, 'http://example.com/help');
  // The page has the same words.
  const inPage = own => own.toString().split('\n').map(line => line && '  ' + line).join('\n');
  for (const own of [cellLink, zonedTime]) assert.ok(page.includes(inPage(own)), own.name + ' of src/ui/results.js differs');
});

/** A grid whose settings a test can change, and the links it opened. */
async function settingsGrid(t, sql, before = []) {
  const made = await gridOf(t, sql, { before }), { vscode, host, settled } = made, opened = [];
  vscode.env.openExternal = async uri => { opened.push(uri); return true; };
  vscode.commands.executeCommand = async (id, uri) => { if (id === 'revealFileInOS') opened.push(uri); };
  vscode.Uri.parse = text => text;
  const set = async values => { vscode.workspace.getConfiguration = () => ({ get: (name, usual) => name.startsWith('dataEditor.') && Object.hasOwn(values, name.slice(11)) ? values[name.slice(11)] : usual }); host.send(); await settled(); };
  return { ...made, opened, set };
}

test('a click opens the kinds of links that the settings name and no others', options, async t => {
  const { cell, page, opened, set, settled, errors } = await settingsGrid(t, "select 'https://example.invalid/a' as s, 'http://example.invalid/b' as h, 'file:///C:/a.txt' as f, 'example.invalid/c' as bare, 'plain' as p");
  const clickAll = async () => { opened.length = 0; for (let column = 1; column <= 5; column++) { await cell(1, column).click(); await settled(); await page.waitForTimeout(60); } return opened.slice(); };
  assert.deepEqual(await clickAll(), []);
  await set({ openHttpsLinks: true });
  assert.deepEqual(await clickAll(), ['https://example.invalid/a']);
  assert.deepEqual(await page.locator('#grid td.opens-link').allTextContents(), ['https://example.invalid/a']);
  await set({ openHttpLinks: true, openFileLinks: true, assumeHttp: true });
  assert.deepEqual(await clickAll(), ['http://example.invalid/b', 'file:///C:/a.txt', 'http://example.invalid/c']);
  // A click that chooses several cells opens nothing.
  opened.length = 0;
  await cell(1, 1).click(); await cell(1, 2).click({ modifiers: ['Shift'] }); await cell(1, 3).click({ modifiers: ['Control'] }); await settled();
  assert.deepEqual([opened, errors], [[], []]);
});

test('the click that adds a column to the sorting is the one of the settings', options, async t => {
  const { page, set, settled, errors, texts } = await settingsGrid(t, "select 1 as a, 'y' as b union all select 1, 'x' union all select 0, 'z'");
  const sign = name => page.getByRole('button', { name: `Sort ${name}`, exact: true }), levels = () => page.locator('.result-sort-indicator').evaluateAll(items => items.map(item => item.dataset.direction + item.dataset.level).join(' '));
  await sign('a').click(); await sign('b').click(); await settled();
  assert.equal(await levels(), 'none asc');
  await set({ addColumnsToSorting: 'click' });
  await sign('a').click(); await settled();
  assert.equal(await levels(), 'asc2 asc1');
  await sign('a').click({ modifiers: ['Alt'] }); await settled();
  assert.equal(await levels(), 'desc none');
  assert.deepEqual([await texts(1), errors], [['1', '1', '0'], []]);
});

test('without immediate completion the values of a column come only with Ctrl+Space', options, async t => {
  const { page, cell, set, state, settled, errors } = await settingsGrid(t, 'select * from crate order by id'), list = page.locator('#cell-choices');
  await set({ immediateCompletion: false });
  await cell(1, 2).click(); await page.keyboard.type('p'); await page.waitForTimeout(250);
  assert.deepEqual([(await state()).isEditing, await list.count()], [true, 0]);
  await page.keyboard.press('Control+Space'); await settled();
  assert.equal(await list.count(), 1);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await set({});
  await cell(1, 2).click(); await page.keyboard.type('p'); await page.waitForTimeout(250);
  assert.deepEqual([await list.count(), errors], [1, []]);
});

test('bytes that are words show them under a marked head, and the value itself stays what it is', options, async t => {
  const before = ['create table kinds(id integer primary key, words blob, ids blob, raw blob)', "insert into kinds values (1, x'68656c6c6f', x'123e4567e89b42d3a456426614174000', x'00ff'), (2, null, x'123e4567e89b42d3a456426614174001', x'01')"];
  const { page, set, texts, errors, record } = await settingsGrid(t, 'select * from kinds order by id', before), heads = async () => (await page.locator('#grid thead th').allTextContents()).slice(1).map(text => text.trim());
  assert.deepEqual(await heads(), ['id', 'words (Text)', 'ids (UUID)', 'raw']);
  assert.deepEqual([await texts(2), await texts(3), await texts(4)], [['hello', '<null>'], ['123e4567-e89b-42d3-a456-426614174000', '123e4567-e89b-42d3-a456-426614174001'], ['0x00ff', '0x01']]);
  assert.equal(record.result.rows[0][1], '0x68656c6c6f');
  await set({ detectBinaryUuid: false });
  assert.deepEqual([await heads(), (await texts(3))[0]], [['id', 'words (Text)', 'ids', 'raw'], '0x123e4567e89b42d3a456426614174000']);
  assert.deepEqual(errors, []);
});

test('the chosen time zone shows a moment by its clocks, with the pattern of the page where there is one', options, async t => {
  const before = ['create table moments(id integer primary key, at timestamptz, plain timestamp)', "insert into moments values (1, '2026-12-31 23:30:00+00', '2026-12-31 23:30:00')"];
  const { set, texts, errors } = await settingsGrid(t, 'select * from moments', before);
  await set({ timeZone: 'Asia/Seoul' });
  assert.deepEqual([await texts(2), await texts(3)], [['2027-01-01 08:30:00+09:00'], ['2026-12-31 23:30:00']]);
  await set({ timeZone: 'Asia/Seoul', dateTimeZonePatternEnabled: true, dateTimeZonePattern: 'dd.MM.yyyy HH:mm XXX' });
  assert.deepEqual([await texts(2), errors], [['01.01.2027 08:30 +09:00'], []]);
});
