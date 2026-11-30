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
