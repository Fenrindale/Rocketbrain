'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { moveEarlierConsoles } = require('../src/db/earlier-console-files');

const first = '4cd0c83a-629e-4870-852b-98a12f8ca589', second = 'a1e0b951-2515-4f48-9fea-894f97e15f23';

const Uri = { file: file => ({ scheme: 'file', fsPath: file }) };

test('console files of earlier versions move beside the others and keep their SQL', async t => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-earlier-consoles-')));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const old = path.join(root, 'provider-query-consoles');
  const write = async (file, text) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, text); };
  await write(path.join(old, 'oracle', first, 'console.sql'), "SELECT 'oracle';\n");
  await write(path.join(old, 'oracle', first, 'report.sql'), 'SELECT 2;\n');
  await write(path.join(old, 'jdbc', second, 'console.sql'), 'SELECT 3;\n');
  await write(path.join(old, 'jdbc', second, 'notes.txt'), 'kept');
  await write(path.join(old, 'jdbc', 'not-a-source', 'console.sql'), 'SELECT 4;\n');
  const managed = createManagedConsoleFiles(Uri.file(root));
  const directory = await managed.ensureProfileDirectory(first);
  await fs.writeFile(path.join(directory, 'console.sql'), 'SELECT 1;\n');
  assert.equal(await moveEarlierConsoles(root, managed), 3);
  const read = (id, name) => fs.readFile(path.join(managed.profileDirectory(id), name), 'utf8');
  // The file that was there stays, the moved one gets a number.
  assert.equal(await read(first, 'console.sql'), 'SELECT 1;\n');
  assert.equal(await read(first, 'console_1.sql'), "SELECT 'oracle';\n");
  assert.equal(await read(first, 'report.sql'), 'SELECT 2;\n');
  assert.equal(await read(second, 'console.sql'), 'SELECT 3;\n');
  // Anything else is left where it was, and so are the directories that hold it.
  assert.equal(await fs.readFile(path.join(old, 'jdbc', second, 'notes.txt'), 'utf8'), 'kept');
  assert.equal(await fs.readFile(path.join(old, 'jdbc', 'not-a-source', 'console.sql'), 'utf8'), 'SELECT 4;\n');
  await assert.rejects(fs.stat(path.join(old, 'oracle')), { code: 'ENOENT' });
  assert.equal(await moveEarlierConsoles(root, managed), 0);
});

test('nothing happens without files of earlier versions', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-earlier-consoles-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  assert.equal(await moveEarlierConsoles(root, createManagedConsoleFiles(Uri.file(root))), 0);
  assert.deepEqual(await fs.readdir(root), []);
});
