'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createDefaultProject, parseProject, validAttachment } = require('../src/db/datagrip-default-project');

async function fixture(action) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-dg-default-'));
  try { return await action(root); }
  finally {
    const base = await fs.realpath(os.tmpdir());
    assert.equal(await fs.realpath(path.dirname(root)), base);
    assert.ok(path.basename(root).startsWith('rb-dg-default-'));
    await fs.rm(root, { recursive: true, force: true });
  }
}

test('default project record survives restart with attached directories and keeps their files on detach', () =>
  fixture(async root => {
    const storage = path.join(root, 'storage');
    const firstDir = path.join(root, 'source-one');
    const secondDir = path.join(root, 'source-two');
    await Promise.all([fs.mkdir(firstDir), fs.mkdir(secondDir)]);
    const first = createDefaultProject(storage);
    const realFirst = await fs.realpath(firstDir);
    const realSecond = await fs.realpath(secondDir);
    assert.deepEqual((await first.read()).attachedDirectories, []);
    assert.equal((await first.attach(firstDir)).state, 'attached-default');
    assert.equal((await first.attach(firstDir)).state, 'already-attached');
    assert.equal((await first.attach(secondDir)).state, 'attached-default');
    assert.deepEqual((await createDefaultProject(storage).read()).attachedDirectories, [realFirst, realSecond]);
    const payload = path.join(firstDir, 'example.sql');
    await fs.writeFile(payload, 'SELECT 1;\n');
    assert.equal((await first.detach(firstDir)).state, 'detached-default');
    assert.deepEqual((await first.read()).attachedDirectories, [realSecond]);
    assert.equal(await fs.readFile(payload, 'utf8'), 'SELECT 1;\n');
    await fs.rmdir(secondDir);
    assert.equal((await first.detach(realSecond)).state, 'detached-default');
    assert.deepEqual((await first.read()).attachedDirectories, []);
  }));

test('concurrent attachments serialize in one project manager', () => fixture(async root => {
  const storage = path.join(root, 'storage');
  const directories = ['a', 'b', 'c'].map(name => path.join(root, name));
  await Promise.all(directories.map(directory => fs.mkdir(directory)));
  const project = createDefaultProject(storage);
  const result = await Promise.all(directories.map(directory => project.attach(directory)));
  assert.deepEqual(result.map(item => item.state), ['attached-default', 'attached-default', 'attached-default']);
  assert.deepEqual((await project.read()).attachedDirectories,
    await Promise.all(directories.map(directory => fs.realpath(directory))));
}));

test('an 8.3-style alias resolves to its real directory without being mistaken for a link', () =>
  fixture(async root => {
    const storage = path.join(root, 'storage');
    const actual = path.join(root, 'long-directory-name');
    const alias = path.join(root, 'LONGDI~1');
    const storageAlias = path.join(root, 'STORAG~1');
    await fs.mkdir(actual);
    const fileSystem = {
      ...fs,
      lstat: value => fs.lstat(value === alias ? actual : value === storageAlias ? storage : value),
      realpath: value => fs.realpath(value === alias ? actual : value === storageAlias ? storage : value)
    };
    const project = createDefaultProject(storage, { fileSystem });
    assert.equal((await project.attach(alias)).state, 'attached-default');
    assert.deepEqual((await project.read()).attachedDirectories, [await fs.realpath(actual)]);
    assert.equal((await project.attach(actual)).state, 'already-attached');
    await assert.rejects(project.attach(storageAlias), /Application storage cannot/);
    assert.equal((await project.detach(alias)).state, 'detached-default');
    assert.deepEqual((await project.read()).attachedDirectories, []);
  }));

test('a final or ancestor symlink or junction cannot be attached', () => fixture(async root => {
  const storage = path.join(root, 'storage');
  const target = path.join(root, 'target');
  const child = path.join(target, 'child');
  const linked = path.join(root, 'linked');
  await fs.mkdir(child, { recursive: true });
  await fs.symlink(target, linked, process.platform === 'win32' ? 'junction' : 'dir');
  const project = createDefaultProject(storage);
  await assert.rejects(project.attach(linked), /link or junction/);
  await assert.rejects(project.attach(path.join(linked, 'child')), /link or junction/);
  assert.deepEqual((await project.read()).attachedDirectories, []);
}));

test('invalid or tampered project records fail instead of being reset', () => fixture(async root => {
  const storage = path.join(root, 'storage');
  const project = createDefaultProject(storage);
  await project.read();
  await fs.writeFile(project.recordPath, '{ broken');
  await assert.rejects(project.read(), /invalid/);
  assert.equal(await fs.readFile(project.recordPath, 'utf8'), '{ broken');
  await fs.writeFile(project.recordPath, JSON.stringify({ schemaVersion: 1, name: 'default',
    attachedDirectories: ['relative/path'] }));
  await assert.rejects(project.read(), /invalid/);
  const internal = path.join(storage, 'private');
  await fs.mkdir(internal);
  await fs.writeFile(project.recordPath, JSON.stringify({ schemaVersion: 1, name: 'default',
    attachedDirectories: [internal] }));
  await assert.rejects(project.read(), /Application storage cannot/);
  assert.equal(validAttachment(path.parse(root).root), false);
  assert.throws(() => parseProject('{}'), /invalid/);
}));

test('failed record replacement leaves the last committed attachment list intact', () => fixture(async root => {
  const storage = path.join(root, 'storage');
  const directory = path.join(root, 'source');
  await fs.mkdir(directory);
  const project = createDefaultProject(storage);
  await project.read();
  const fileSystem = { ...fs, async rename() { throw Error('rename failed'); } };
  const failing = createDefaultProject(storage, { fileSystem });
  await assert.rejects(failing.attach(directory), /rename failed/);
  assert.deepEqual((await project.read()).attachedDirectories, []);
  assert.deepEqual((await fs.readdir(storage)).sort(), ['datagrip-default-project.json']);
}));
