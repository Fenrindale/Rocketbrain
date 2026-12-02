'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createManagedConsoleFiles, validateName } = require('../src/db/managed-console-files');

const owner = '21a79717-53b0-4d7b-8671-13530594ab25';
const other = 'f4f4a334-3e6b-47c3-982f-cd993b12b960';
const uri = fsPath => ({ scheme: 'file', fsPath, query: '', fragment: '' });

test('Managed consoles persist inside app storage with exclusive copy and same-source moves', async () => {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-managed-console-'));
  try {
    const files = createManagedConsoleFiles(uri(storage));
    const first = await files.createConsole(owner);
    const second = await files.createConsole(owner);
    assert.equal(path.basename(first), 'console.sql');
    assert.equal(path.basename(second), 'console_1.sql');
    await fs.writeFile(first, 'SELECT 17;\n');
    const directory = await files.createDirectory(owner, files.profileDirectory(owner), 'Reports');
    const copy = await files.copyConsole(uri(first), directory, 'report.sql');
    assert.equal(await fs.readFile(copy, 'utf8'), 'SELECT 17;\n');
    await assert.rejects(files.copyConsole(uri(first), directory, 'report.sql'), { code: 'EEXIST' });
    const moved = await files.moveConsole(uri(first), directory, 'source.sql');
    assert.equal(await fs.readFile(moved, 'utf8'), 'SELECT 17;\n');
    await assert.rejects(fs.stat(first), { code: 'ENOENT' });
    assert.equal((await files.listSources()).length, 1);
    assert.deepEqual((await files.listDirectory(directory, owner)).map(row => row.name), ['report.sql', 'source.sql']);
    await files.deleteConsole(uri(copy));
    assert.equal(await fs.readFile(moved, 'utf8'), 'SELECT 17;\n');
  } finally { await fs.rm(storage, { recursive: true, force: true }); }
});

test('Managed consoles reject traversal, source changes, non-SQL names and linked paths', async t => {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-managed-console-'));
  try {
    const files = createManagedConsoleFiles(uri(storage));
    const original = await files.createConsole(owner);
    assert.throws(() => files.inspectFile(uri(path.join(storage, 'outside.sql'))), /outside application storage/);
    assert.throws(() => files.inspectFile(uri(original), other), /different data source/);
    assert.throws(() => validateName('../escape.sql', { sql: true }), /without path separators/);
    await assert.rejects(files.copyConsole(uri(original), files.profileDirectory(other), 'copy.sql'),
      /different data source|ENOENT/);
    const linked = path.join(files.profileDirectory(owner), 'linked.sql');
    try { await fs.symlink(original, linked, 'file'); }
    catch (error) {
      if (['EPERM', 'EACCES', 'ENOSYS'].includes(error.code)) { t.diagnostic('Symlink creation unavailable on this Windows account.'); return; }
      throw error;
    }
    await assert.rejects(files.assertFile(uri(linked), owner), /links or non-file entries/);
  } finally { await fs.rm(storage, { recursive: true, force: true }); }
});
