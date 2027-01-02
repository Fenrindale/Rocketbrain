'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { workbook } = require('./helpers/xlsx-fixture');
const { readBounded, openDelimited, openXlsx, editCell, saveDelimited, serializeDelimited, limits } = require('../src/db/tabular-file');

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

test('post-rename timestamp settling retries once for the same CSV file object', async t => {
  const file = path.join(await temporary(t), 'settling.csv');
  await fs.writeFile(file, 'id,value\n1,original\n');
  const model = await openDelimited(file, { delimiter: ',' });
  editCell(model, 0, 1, 'local');
  let renamed = false, injected = 0;
  model.fileSystem = new Proxy(fs, { get(target, key) {
    if (key === 'rename') return async (from, to) => {
      await target.rename(from, to);
      renamed = true;
    };
    if (key === 'lstat') return async filename => {
      const stat = await target.lstat(filename);
      if (renamed && filename === file && injected++ === 0) {
        return new Proxy(stat, { get(value, field) {
          if (field === 'ctimeMs') return value.ctimeMs - 1;
          const item = value[field];
          return typeof item === 'function' ? item.bind(value) : item;
        } });
      }
      return stat;
    };
    return target[key];
  } });
  assert.equal((await saveDelimited(model)).state, 'saved');
  assert.equal(injected, 2, 'the first post-rename read must retry once');
  assert.equal(await fs.readFile(file, 'utf8'), 'id,value\n1,local\n');
});

// A virus scanner or an indexer writes its own mark to a file: the time of that change is another one, the text and its time are not.
const touched = (file, when) => new Proxy(fs, { get(target, key) {
  const look = async stat => when() ? new Proxy(stat, { get(value, field) {
    if (field === 'ctimeMs') return value.ctimeMs + when();
    const item = value[field]; return typeof item === 'function' ? item.bind(value) : item;
  } }) : stat;
  if (key === 'lstat') return async name => name === file ? look(await target.lstat(name)) : target.lstat(name);
  if (key === 'open') return async (name, ...rest) => {
    const handle = await target.open(name, ...rest); if (name !== file) return handle;
    return new Proxy(handle, { get(own, field) {
      if (field === 'stat') return async () => look(await own.stat());
      const item = own[field]; return typeof item === 'function' ? item.bind(own) : item;
    } });
  };
  return target[key];
} });

test('a mark that another program puts on the file while it is read or edited keeps nobody from saving', async t => {
  const file = path.join(await temporary(t), 'marked.csv');
  // Each reading looks three times. The mark comes before saving, while the file is opened, while it is read, and while the text is read again before the file is replaced.
  for (const before of [0, 1, 2, 5]) {
    await fs.writeFile(file, 'id,value\n1,original\n');
    const model = await openDelimited(file, { delimiter: ',' });
    editCell(model, 0, 1, 'local');
    let looks = 0;
    model.fileSystem = touched(file, () => ++looks > before ? 7 : 0);
    assert.equal((await saveDelimited(model)).state, 'saved', `after ${before} looks`);
    assert.equal(await fs.readFile(file, 'utf8'), 'id,value\n1,local\n');
  }
});

test('a file that changes at every look is not read, and other text is never written over', async t => {
  const file = path.join(await temporary(t), 'busy.csv');
  await fs.writeFile(file, 'id,value\n1,original\n');
  let looks = 0;
  await assert.rejects(readBounded(file, limits.dsvBytes, touched(file, () => ++looks)), /changed while (?:opening|reading)/);
  const model = await openDelimited(file, { delimiter: ',' });
  editCell(model, 0, 1, 'local');
  const { atime, mtime } = await fs.stat(file);
  await fs.writeFile(file, 'id,value\n1,external\n'); await fs.utimes(file, atime, mtime);
  await assert.rejects(saveDelimited(model), /changed outside this table view/);
  assert.equal(await fs.readFile(file, 'utf8'), 'id,value\n1,external\n');
});

test('bounded read refuses a different file object between lstat and open', async t => {
  const folder = await temporary(t), file = path.join(folder, 'original.csv');
  const replacement = path.join(folder, 'replacement.csv');
  await fs.writeFile(file, 'id,value\n1,original\n');
  await fs.writeFile(replacement, 'id,value\n1,replaced\n');
  let replaced = false;
  const fileSystem = new Proxy(fs, { get(target, key) {
    if (key === 'open') return async (filename, flags, mode) => {
      if (filename === file && flags === 'r' && !replaced) {
        replaced = true;
        await target.rename(replacement, file);
      }
      return target.open(filename, flags, mode);
    };
    return target[key];
  } });
  await assert.rejects(readBounded(file, limits.dsvBytes, fileSystem), /changed while opening/);
  assert.equal(replaced, true);
});

test('save refuses an external same-content replacement after its own rename', async t => {
  const folder = await temporary(t), file = path.join(folder, 'replaced.csv');
  const replacement = path.join(folder, 'external.csv');
  await fs.writeFile(file, 'id,value\n1,original\n');
  await fs.writeFile(replacement, 'id,value\n1,local\n');
  const model = await openDelimited(file, { delimiter: ',' });
  editCell(model, 0, 1, 'local');
  model.fileSystem = new Proxy(fs, { get(target, key) {
    if (key === 'rename') return async (from, to) => {
      await target.rename(from, to);
      await target.rename(replacement, file);
    };
    return target[key];
  } });
  await assert.rejects(saveDelimited(model), /changed immediately after saving/);
  assert.equal(model.dirty, true);
  assert.equal(await fs.readFile(file, 'utf8'), 'id,value\n1,local\n');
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
