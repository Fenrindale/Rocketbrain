'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { resolveJavaStorage } = require('../src/java/local-storage');
const { indexScope } = require('../src/java/workspace-index');

const vscode = { Uri: { file: fsPath => ({ scheme: 'file', fsPath }) } };

test('Java definition startup uses physical local storage when Code OSS exposes non-file URIs', t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-java-storage-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const globalPath = path.join(root, 'global');
  const workspacePath = path.join(root, 'workspace-storage');
  const projectPath = path.join(root, 'project');
  for (const folder of [globalPath, workspacePath, projectPath]) fs.mkdirSync(folder);
  const inaccessible = { scheme: 'vscode-userdata', fsPath: path.join(root, 'wrong') };
  const storage = resolveJavaStorage({
    globalStorageUri: inaccessible, globalStoragePath: globalPath,
    storageUri: inaccessible, storagePath: workspacePath
  }, vscode);
  assert.equal(storage.globalPath, globalPath);
  assert.equal(storage.workspacePath, workspacePath);
  assert.equal(storage.hasWorkspaceStorage, true);
  const scope = indexScope([{ uri: vscode.Uri.file(projectPath) }], storage.workspaceUri);
  assert.equal(scope.storage, path.join(workspacePath, 'java'));
  assert.ok(!scope.storage.includes('wrong'));
});

test('Java engine falls back to global local storage and rejects missing local paths', () => {
  const globalPath = path.join(os.tmpdir(), 'rb-java-global-storage');
  const globalStorageUri = vscode.Uri.file(globalPath);
  const storage = resolveJavaStorage({ globalStorageUri,
    storageUri: { scheme: 'vscode-userdata', fsPath: path.join(os.tmpdir(), 'wrong') }
  }, vscode);
  assert.equal(storage.globalPath, globalPath);
  assert.equal(storage.workspacePath, globalPath);
  assert.equal(storage.hasWorkspaceStorage, false);
  assert.throws(() => resolveJavaStorage({ globalStorageUri: { scheme: 'vscode-userdata', fsPath: globalPath } }, vscode),
    /Local application storage is required for the Java engine/);
});
