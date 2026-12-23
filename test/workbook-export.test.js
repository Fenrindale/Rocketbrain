'use strict';

// An Excel file is written while its rows are read, so the size of the sheet is that of Excel and not of the memory.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { scanSource } = require('../src/db/import-stream-source');
const { inspectXlsx, sheetToImport } = require('../src/db/grid-xlsx');
const { workbook, workbookWriter } = require('../src/db/result-xlsx');
const { setting } = require('./helpers/transfer-setting');

/** The export window with one answer: an Excel file called sheet.xlsx. `run(open)` gives the message at the end. */
async function excel(t, options = {}) {
  const found = await setting(t, async (_command, _request, ask) => {
    assert.deepEqual(await ask('exportRun', { extractor: 'xlsx', options, place: file }), { state: 'started' });
    while (!found.told.some(([kind]) => kind !== 'warning')) await found.once();
  });
  const file = path.join(found.folder, 'sheet.xlsx');
  return { ...found, file, left: () => fs.readdirSync(found.folder).filter(name => /\.(?:part|xlsx)$/u.test(name)), async run(open) { found.told.length = 0; await open(found.transfer); return found.told.at(-1); } };
}
const cells = async parts => { const book = await inspectXlsx(Buffer.concat(parts)); return sheetToImport(book, { sheetId: book.sheets[0].id, blankPolicy: 'null' }); };

test('a table whose sheet is larger than 20 MiB goes into an Excel file with all of its rows', async t => {
  const { run, sql, source, file, left } = await excel(t);
  sql('shop', `create table visit(id integer primary key, name text, note text);
    with recursive n(i) as (select 1 union all select i + 1 from n where i < 70000) insert into visit select i, 'name ' || i, case when i % 2 then 'a & b <c> ' || printf('%.*c', 200, 'z') end from n`);
  assert.deepEqual(await run(transfer => transfer.exportData(source('shop'), [{ schema: 'main', name: 'visit' }])), ['info', '70,000 rows were exported to sheet.xlsx.']);
  assert.deepEqual(left(), ['sheet.xlsx']);
  const seen = [];
  const { headers, rowCount } = await scanSource({ file, format: 'xlsx', sheetId: '1', blankPolicy: 'null' }, { onRow(row) { if (['1', '2', '70000'].includes(row.values[0])) seen.push(row.values.map((value, at) => row.nulls[at] ? null : value)); } });
  assert.deepEqual([headers, rowCount], [['id', 'name', 'note'], 70000]);
  assert.deepEqual(seen, [['1', 'name 1', `a & b <c> ${'z'.repeat(200)}`], ['2', 'name 2', null], ['70000', 'name 70000', null]]);
});

test('the parts make the same workbook as the whole, and a slow file holds the rows back', async () => {
  const columns = ['id', 'text', 'Übersicht'], rows = Array.from({ length: 450 }, (_, at) => [String(at), at % 3 ? `line\n${at} <&> 가나다` : null, '\u0001']), parts = [];
  let writing = 0, most = 0;
  const book = workbookWriter(async bytes => { most = Math.max(most, ++writing); await new Promise(resolve => setImmediate(resolve)); parts.push(bytes); writing--; });
  for (let at = 0; at < rows.length; at += 200) await book.push(columns, rows.slice(at, at + 200));
  await book.end();
  assert.equal(most, 1);
  const made = await cells(parts);
  assert.deepEqual(made, await cells([workbook(columns, rows)]));
  assert.deepEqual([made.headers, made.rows.length, made.rows[1][1]], [columns, 450, 'line\n1 <&> 가나다']);
  // A query without rows still names its columns.
  const empty = [], none = workbookWriter(async bytes => { empty.push(bytes); });
  await none.push(columns, []); await none.end();
  assert.deepEqual((await inspectXlsx(Buffer.concat(empty))).sheets.length, 1);
});

test('reading ends as soon as a worksheet is full, and names the limit of Excel', async t => {
  const { run, left } = await excel(t);
  let read = 0, sizes;
  const grid = { name: 'many', dialect: 'sqlite', table: 'many', read: async (_signal, each) => { for (const size of sizes) { await each({ columns: ['n'], fields: [], rows: Array.from({ length: size }, () => [null]) }); read += size; } } };
  sizes = [...Array(20).fill(100000)];
  assert.deepEqual(await run(transfer => transfer.exportGrid(grid)), ['error', 'Export failed: An Excel worksheet has 1,048,576 rows at most, with the one for the names of the columns. Export fewer rows or choose another format.']);
  assert.deepEqual([read, left()], [1000000, []]);
  sizes = [...Array(10).fill(100000), 48575]; read = 0;
  assert.deepEqual(await run(transfer => transfer.exportGrid(grid)), ['info', '1,048,575 rows were exported to sheet.xlsx.']);
});

test('transposed rows are columns: as many as a worksheet has', async t => {
  const { run, file, left } = await excel(t, { transpose: true }), grid = count => ({ name: 'wide', dialect: 'sqlite', table: 'wide', columns: ['id', 'name'].map(name => ({ name, kind: 'text' })), rows: Array.from({ length: count }, (_, at) => [String(at + 1), `n${at + 1}`]) });
  assert.deepEqual(await run(transfer => transfer.exportGrid(grid(16384))), ['error', 'Export failed: An Excel worksheet has 16,384 columns at most, so no more than 16,383 rows can be transposed.']);
  assert.deepEqual(left(), []);
  assert.deepEqual(await run(transfer => transfer.exportGrid(grid(3))), ['info', '3 rows were exported to sheet.xlsx.']);
  const { headers, rows } = await cells([fs.readFileSync(file)]);
  assert.deepEqual([headers, rows], [['Column', 'Value (1)', 'Value (2)', 'Value (3)'], [['id', '1', '2', '3'], ['name', 'n1', 'n2', 'n3']]]);
  assert.equal((await run(transfer => transfer.exportGrid(grid(16383))))[0], 'info');
});

test('an Excel export that breaks off leaves the earlier file as it was', async t => {
  const { run, file, left } = await excel(t);
  fs.writeFileSync(file, 'before');
  const grid = { name: 'broken', dialect: 'sqlite', table: 'broken', read: async (_signal, each) => { await each({ columns: ['n'], fields: [], rows: [['1']] }); throw Error('The connection was lost.'); } };
  assert.deepEqual(await run(transfer => transfer.exportGrid(grid)), ['error', 'Export failed: The connection was lost.']);
  assert.deepEqual([left(), fs.readFileSync(file, 'utf8')], [['sheet.xlsx'], 'before']);
});
