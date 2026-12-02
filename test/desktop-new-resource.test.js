'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { newInDirectory, validResourceName } = require('../src/desktop-new-resource');

const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => fsPath });

test('new-in-directory names are single safe Windows path segments', () => {
  for (const name of ['', '..', 'a/b', 'a\\b', 'file.', 'file ', 'nUl.txt', 'COM¹.sql', 'LPT2', 'c:d']) {
    assert.equal(validResourceName(name), false, name);
  }
  for (const name of ['New.java', 'SQL scripts', '.env.example', '프로젝트.sql']) {
    assert.equal(validResourceName(name), true, name);
  }
});

test('directory creation uses the selected workspace root and refuses an existing item', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-new-resource-'));
  const nested = path.join(root, 'Generated');
  const notices = [];
  const vscode = {
    Uri: { file: uri, joinPath: (target, name) => uri(path.join(target.fsPath, name)) },
    workspace: { isTrusted: true, getWorkspaceFolder: () => ({ uri: uri(root) }), asRelativePath: () => '' },
    window: {
      async showQuickPick(items) { return items.find(item => item.kind === 'directory'); },
      async showInputBox() { return 'Generated'; },
      async showErrorMessage(message) { notices.push(message); }
    }
  };
  try {
    let refreshed = false;
    const created = await newInDirectory(vscode, uri(root), () => true, () => { refreshed = true; });
    assert.ok(created);
    assert.equal((await fs.stat(nested)).isDirectory(), true);
    assert.equal(refreshed, true);
    assert.equal(await newInDirectory(vscode, uri(root), () => true), undefined);
    assert.deepEqual(notices, ['An item with that name already exists.']);
  } finally {
    await fs.rmdir(nested).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await fs.rmdir(root);
  }
});

test('Project New selection passes a concrete resource kind without a second type picker', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-new-resource-')));
  const vscode = {
    Uri: { file: uri, joinPath: (target, name) => uri(path.join(target.fsPath, name)) },
    workspace: { isTrusted: true, getWorkspaceFolder: () => ({ uri: uri(root) }) },
    window: {
      async showQuickPick() { throw Error('The New type must not be picked twice.'); },
      async showInputBox() { return 'Chosen'; },
      async showErrorMessage(error) { throw Error(error); }
    }
  };
  try {
    const created = await newInDirectory(vscode, uri(root), () => true, undefined, { kind: 'directory' });
    assert.equal(created.fsPath, path.join(root, 'Chosen'));
  } finally {
    await fs.rmdir(path.join(root, 'Chosen'));
    await fs.rmdir(root);
  }
});

test('query file creation enforces the SQL suffix and never replaces an owned existing file', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-query-resource-')));
  const file = path.join(root, 'readings.sql');
  let opened, duplicate = false;
  const vscode = {
    Uri: { file: uri, joinPath: (target, name) => uri(path.join(target.fsPath, name)) },
    WorkspaceEdit: class {
      createFile(target, options) { this.target = target; assert.deepEqual(options, { overwrite: false, ignoreIfExists: false }); }
    },
    workspace: {
      isTrusted: true, getWorkspaceFolder: () => ({ uri: uri(root) }),
      async applyEdit(edit) {
        try { await fs.writeFile(edit.target.fsPath, '', { flag: 'wx' }); return true; }
        catch (error) { if (error.code !== 'EEXIST') throw error; duplicate = true; return false; }
      }
    },
    window: {
      async showInputBox(options) {
        assert.equal(options.value, 'query.sql');
        for (const rejected of ['readings.txt', '../wrong.sql', 'COM1.sql']) assert.match(options.validateInput(rejected), /\.sql/);
        assert.equal(options.validateInput('readings.sql'), undefined);
        return 'readings.sql';
      },
      async showTextDocument(target) { opened = target.fsPath; }
    }
  };
  try {
    const create = () => newInDirectory(vscode, uri(root), () => true, undefined, { queryFile: true });
    assert.equal((await create()).fsPath, file);
    assert.equal(opened, file);
    await fs.writeFile(file, 'SELECT 1;', 'utf8');
    assert.equal(await create(), undefined);
    assert(duplicate);
    assert.equal(await fs.readFile(file, 'utf8'), 'SELECT 1;');
  } finally {
    await fs.unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await fs.rmdir(root);
  }
});
