'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { workbook } = require('./helpers/xlsx-fixture');
const { openDelimited, openXlsx, editCell, saveDelimited, serializeDelimited, limits } = require('../src/db/tabular-file');

async function temporary(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-tabular-'));
  t.after(async () => {
    for (const name of await fs.readdir(folder)) await fs.unlink(path.join(folder, name));
    await fs.rmdir(folder);
  });
  return folder;
}

test('CSV table edit preserves UTF-8 BOM, CRLF, multiline fields and quotes when saving', async t => {
  const file = path.join(await temporary(t), 'people.csv');
  await fs.writeFile(file, '\uFEFFname,note\r\nAda,"first\r\nsecond"\r\nLin,plain\r\n');
  const model = await openDelimited(file, { delimiter: ',', hasHeader: true });
  assert.deepEqual(model.headers, ['name', 'note']);
  assert.deepEqual(model.rows, [['Ada', 'first\r\nsecond'], ['Lin', 'plain']]);
  assert.equal(model.bom, true);
  editCell(model, 1, 1, 'quoted "hello", again');
  const result = await saveDelimited(model);
  assert.equal(result.state, 'saved');
  assert.equal(model.dirty, false);
  assert.equal(await fs.readFile(file, 'utf8'), '\uFEFFname,note\r\nAda,"first\r\nsecond"\r\nLin,"quoted ""hello"", again"\r\n');
  assert.deepEqual((await openDelimited(file, { delimiter: ',', hasHeader: true })).rows[1], ['Lin', 'quoted "hello", again']);
});

test('TSV supports headerless editing and unchanged files are not rewritten', async t => {
  const file = path.join(await temporary(t), 'data.tsv');
  await fs.writeFile(file, 'one\ttwo\nthree\tfour');
  const model = await openDelimited(file, { delimiter: '\t', hasHeader: false });
  assert.deepEqual(model.headers, ['Column 1', 'Column 2']);
  assert.equal((await saveDelimited(model)).state, 'unchanged');
  assert.equal(await fs.readFile(file, 'utf8'), 'one\ttwo\nthree\tfour');
  editCell(model, 1, 1, 'new\tvalue');
  await saveDelimited(model);
  assert.equal(await fs.readFile(file, 'utf8'), 'one\ttwo\nthree\t"new\tvalue"');
});

test('save refuses external edits, including same-size replacement, and leaves them intact', async t => {
  const file = path.join(await temporary(t), 'stale.csv');
  await fs.writeFile(file, 'id,value\n1,original\n');
  const model = await openDelimited(file, { delimiter: ',' });
  editCell(model, 0, 1, 'local');
  await fs.writeFile(file, 'id,value\n1,external\n');
  await assert.rejects(saveDelimited(model), /changed outside this table view/);
  assert.equal(await fs.readFile(file, 'utf8'), 'id,value\n1,external\n');
  assert.equal(model.dirty, true);
});

test('invalid edits, oversized files and invalid UTF-8 fail before writing', async t => {
  const folder = await temporary(t), file = path.join(folder, 'safe.csv');
  await fs.writeFile(file, 'a,b\n1,2\n');
  const model = await openDelimited(file, { delimiter: ',' });
  assert.throws(() => editCell(model, 5, 0, 'x'), /visible table cell/);
  assert.throws(() => editCell(model, 0, 1, 'x'.repeat(limits.dsvBytes)), /128 KiB/);
  assert.throws(() => editCell(model, 0, 1, 'x\0y'), /without NUL/);
  assert.throws(() => editCell(model, 0, 1, '\ud800'), /valid Unicode/);
  assert.equal(serializeDelimited(model).toString(), 'a,b\n1,2\n');
  await fs.writeFile(path.join(folder, 'too-big.csv'), Buffer.alloc(limits.dsvBytes + 1, 65));
  await assert.rejects(openDelimited(path.join(folder, 'too-big.csv'), { delimiter: ',' }), /exceeds the 1 MiB/);
  await fs.writeFile(path.join(folder, 'bad.csv'), Buffer.from([0x61, 0x2c, 0xc3, 0x28]));
  await assert.rejects(openDelimited(path.join(folder, 'bad.csv'), { delimiter: ',' }), /valid UTF-8/);
});

test('second stale check catches a concurrent edit during temporary-file write and removes the temporary file', async t => {
  const folder = await temporary(t), file = path.join(folder, 'racing.csv');
  await fs.writeFile(file, 'id,value\n1,original\n');
  const model = await openDelimited(file, { delimiter: ',' });
  editCell(model, 0, 1, 'local');
  model.fileSystem = new Proxy(fs, { get(target, key) {
    if (key === 'open') return async (filename, flags, mode) => {
      const handle = await target.open(filename, flags, mode);
      if (flags === 'wx') await target.writeFile(file, 'id,value\n1,external\n');
      return handle;
    };
    return target[key];
  } });
  await assert.rejects(saveDelimited(model), /changed before saving/);
  assert.equal(await fs.readFile(file, 'utf8'), 'id,value\n1,external\n');
  assert.deepEqual(await fs.readdir(folder), ['racing.csv']);
});

test('XLSX uses the existing bounded parser and is read-only', async t => {
  const file = path.join(await temporary(t), 'book.xlsx');
  await fs.writeFile(file, workbook({ rows: [['name', 'score'], ['Ada', { value: '42' }]] }));
  const listing = await openXlsx(file);
  assert.deepEqual(listing.sheets.map(sheet => sheet.name), ['Import data', 'Other sheet']);
  const model = await openXlsx(file, { sheetId: '1' });
  assert.deepEqual(model.headers, ['name', 'score']);
  assert.deepEqual(model.rows, [['Ada', '42']]);
  assert.equal(model.readOnly, true);
  assert.throws(() => editCell(model, 0, 0, 'Grace'), /read-only/);
  await assert.rejects(saveDelimited(model), /Only editable CSV and TSV/);
});
