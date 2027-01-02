'use strict';

// Import Data from a sheet of an Excel workbook (docs/desktop-05970-data-editor.md). The workbooks are those that Export Data writes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSheet } = require('../src/db/import-stream-source');
const { workbookWriter } = require('../src/db/result-xlsx');
const { setting } = require('./helpers/transfer-setting');

async function bookAt(file, columns, rows, query = 'select 1') {
  const parts = [], book = workbookWriter(async bytes => { parts.push(bytes); }, { query });
  await book.push(columns, rows); await book.end();
  fs.writeFileSync(file, Buffer.concat(parts));
}

test('a sheet is read in parts, and only as far as it is asked for', async t => {
  const found = await setting(t, async () => undefined), file = path.join(found.folder, 'many.xlsx'), sizes = [];
  await bookAt(file, ['id', 'name'], Array.from({ length: 1700 }, (_, at) => [at, at % 2 ? 'name ' + at : null]));
  let last;
  assert.deepEqual(await readSheet(file, {}, async rows => { sizes.push(rows.length); last = rows.at(-1); }), { sheets: [{ id: '1', name: 'Result 1' }, { id: '2', name: 'Query' }], sheet: '1' });
  assert.deepEqual([sizes, last], [[500, 500, 500, 201], ['1699', 'name 1699']]);
  sizes.length = 0;
  await readSheet(file, { most: 3 }, async rows => { sizes.push(rows); });
  assert.deepEqual(sizes, [[['id', 'name'], ['0'], ['1', 'name 1']]]);
  const stop = new AbortController(); stop.abort();
  await assert.rejects(readSheet(file, { signal: stop.signal }, async () => {}));
  fs.writeFileSync(file, 'no workbook');
  await assert.rejects(readSheet(file, {}, async () => {}));
});

test('Import Data takes the rows of the chosen sheet with their names and types, and empty cells are null', async t => {
  let file;
  const found = await setting(t, async (_command, { from: [from], to }, ask) => {
    const read = await ask('read', { from });
    assert.deepEqual([read.format, read.header, read.sheet, read.sheets.map(({ name }) => name), read.note], ['xlsx', true, '1', ['Result 1', 'Query'], 'file: boxes.xlsx  sheet: Result 1']);
    assert.deepEqual([read.columns.map(({ name, type }) => `${name} ${type}`), read.rows[1]], [['id INTEGER', 'size DOUBLE PRECISION', 'note TEXT'], ['8', null, 'two\nlines']]);
    const query = await ask('read', { from: { ...from, sheet: '2' } });
    assert.deepEqual([query.header, query.rows, query.note], [false, [['select 1']], 'file: boxes.xlsx  sheet: Query']);
    assert.deepEqual((await ask('read', { from: { ...from, header: false } })).columns.map(({ name }) => name).length, 3);
    assert.match((await ask('read', { from: { kind: 'file', path: path.join(found.folder, 'none.xlsx') } })).error, /no such file/iu);
    return { list: [{ from, to: { ...to, table: 'taken', existing: false, columns: [{ name: 'id', type: 'integer', from: 'id' }, { name: 'size', type: 'numeric', from: 'size' }, { name: 'note', type: 'text', from: 'note' }] } }] };
  });
  file = path.join(found.folder, 'boxes.xlsx');
  await bookAt(file, ['id', 'size', 'note'], [[7, 1.5, 'a & <b>'], [8, null, 'two\nlines'], [9, 2, null]]);
  assert.deepEqual(await found.transfer.importData({ from: [{ kind: 'file', path: file }], to: { source: 'shop', schema: 'main' } }), { state: 'applied', rows: 3, failed: 0 });
  assert.deepEqual(found.sql('shop', 'select * from taken order by id'), [[7, 1.5, 'a & <b>'], [8, null, 'two\nlines'], [9, 2, null]]);
});