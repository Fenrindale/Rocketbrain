'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { copyProjectFile } = require('../src/db/project-file-copy');

test('copyProjectFile copies a directory to another project location without altering its source', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-copy-'));
  try {
    const source = path.join(root, 'queries'), target = path.join(root, 'archive');
    await fs.mkdir(source); await fs.mkdir(target);
    await fs.writeFile(path.join(source, 'report.sql'), 'SELECT 8;');
    const copied = await copyProjectFile({ source, directory: target, name: 'queries-backup', roots: [root] });
    assert.equal(await fs.readFile(path.join(copied, 'report.sql'), 'utf8'), 'SELECT 8;');
    assert.equal(await fs.readFile(path.join(source, 'report.sql'), 'utf8'), 'SELECT 8;');
    assert.deepEqual(await fs.readdir(target), ['queries-backup']);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('copyProjectFile refuses collisions, traversal, nested destination, and out-of-project target', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-copy-'));
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-outside-'));
  try {
    const source = path.join(root, 'source');
    await fs.mkdir(source); await fs.mkdir(path.join(source, 'child'));
    await fs.writeFile(path.join(source, 'query.sql'), 'SELECT 1;');
    await fs.writeFile(path.join(root, 'existing.sql'), 'ORIGINAL');
    await assert.rejects(copyProjectFile({ source: path.join(source, 'query.sql'), directory: root,
      name: 'existing.sql', roots: [root] }), /already exists/);
    assert.equal(await fs.readFile(path.join(root, 'existing.sql'), 'utf8'), 'ORIGINAL');
    for (const name of ['../escape.sql', 'CON.sql', 'bad?.sql']) await assert.rejects(
      copyProjectFile({ source: path.join(source, 'query.sql'), directory: root, name, roots: [root] }),
      /valid file or directory name/);
    await assert.rejects(copyProjectFile({ source, directory: path.join(source, 'child'),
      name: 'inside', roots: [root] }), /cannot be copied into itself/);
    await assert.rejects(copyProjectFile({ source, directory: outside, name: 'outside', roots: [root] }),
      /open or attached project directory/);
    assert.deepEqual(await fs.readdir(outside), []);
    const external = await copyProjectFile({ source: path.join(source, 'query.sql'), directory: outside,
      name: 'external.sql', roots: [root], allowExternalDirectory: true });
    assert.equal(await fs.readFile(external, 'utf8'), 'SELECT 1;');
  } finally { await fs.rm(root, { recursive: true, force: true });
    await fs.rm(outside, { recursive: true, force: true }); }
});

test('copyProjectFile never replaces a file created while staging the copy', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-copy-')));
  const originalLink = fs.link;
  try {
    const source = path.join(root, 'source.sql'), destination = path.join(root, 'copy.sql');
    await fs.writeFile(source, 'SELECT source;');
    fs.link = async (staging, target) => {
      assert.equal(target, destination);
      await fs.writeFile(destination, 'SELECT concurrent;');
      return originalLink(staging, target);
    };
    await assert.rejects(copyProjectFile({ source, directory: root, name: 'copy.sql', roots: [root] }),
      /already exists/);
    assert.equal(await fs.readFile(destination, 'utf8'), 'SELECT concurrent;');
    assert.equal(await fs.readFile(source, 'utf8'), 'SELECT source;');
    assert.deepEqual((await fs.readdir(root)).sort(), ['copy.sql', 'source.sql']);
  } finally { fs.link = originalLink; await fs.rm(root, { recursive: true, force: true }); }
});

test('copyProjectFile reserves a directory name before writing and leaves an incomplete copy visible on failure', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-copy-')));
  const originalMkdir = fs.mkdir, originalCp = fs.cp;
  try {
    const source = path.join(root, 'source'), destination = path.join(root, 'copy');
    await fs.mkdir(source);
    await fs.writeFile(path.join(source, 'a.sql'), 'SELECT a;');
    await fs.writeFile(path.join(source, 'b.sql'), 'SELECT b;');
    fs.mkdir = async (target, ...args) => {
      if (target === destination) {
        await originalMkdir(destination);
        await fs.writeFile(path.join(destination, 'concurrent.sql'), 'SELECT concurrent;');
      }
      return originalMkdir(target, ...args);
    };
    await assert.rejects(copyProjectFile({ source, directory: root, name: 'copy', roots: [root] }),
      /already exists/);
    assert.deepEqual(await fs.readdir(destination), ['concurrent.sql']);
    fs.mkdir = originalMkdir;
    await fs.rm(destination, { recursive: true, force: true });
    fs.cp = async (from, to, options) => {
      if (path.basename(from) === 'b.sql') throw Error('disk error');
      return originalCp(from, to, options);
    };
    await assert.rejects(copyProjectFile({ source, directory: root, name: 'copy', roots: [root] }),
      /incomplete destination/);
    assert.deepEqual(await fs.readdir(destination), ['a.sql']);
    assert.equal(await fs.readFile(path.join(source, 'b.sql'), 'utf8'), 'SELECT b;');
  } finally { fs.mkdir = originalMkdir; fs.cp = originalCp;
    await fs.rm(root, { recursive: true, force: true }); }
});

test('copyProjectFile rejects a nested symbolic link before creating a destination', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-copy-'));
  try {
    const source = path.join(root, 'source');
    await fs.mkdir(source);
    try { await fs.symlink(root, path.join(source, 'link'), 'dir'); }
    catch (error) { if (error.code === 'EPERM') return t.skip('symbolic links require privilege'); throw error; }
    await assert.rejects(copyProjectFile({ source, directory: root, name: 'copy', roots: [root] }),
      /symbolic links/);
    await assert.rejects(fs.stat(path.join(root, 'copy')), { code: 'ENOENT' });
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
