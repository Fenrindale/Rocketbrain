'use strict';

// Git works with the files on the disk, so what is typed is saved first (docs/desktop-04980-corrections.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { repository } = require('./helpers/git-repository');
const { fakeVscode } = require('./helpers/git-window-page');
const { registerGitWindow, REQUEST } = require('../src/vcs/git-window-vscode');
const { registerGitToolWindows } = require('../src/vcs/git-tool-windows-vscode');
const { git } = require('../src/vcs/git-log-data');

test('what is typed is saved before a commit, and a file that cannot be saved stops it', async t => {
  const repo = await repository(t); await repo.commit('Start', { 'a.txt': 'one\n', 'b.txt': 'one\n' }); fs.writeFileSync(path.join(repo.root, 'a.txt'), 'two\n');
  const vscode = fakeVscode(repo.root, []), document = (name, text, canSave) => ({ isDirty: true, uri: { scheme: 'file', fsPath: path.join(repo.root, name) }, save() { if (canSave()) { fs.writeFileSync(this.uri.fsPath, text); this.isDirty = false; } } });
  let isLocked = true, saves = 0; const documents = [document('a.txt', 'typed\n', () => !isLocked), document('b.txt', 'typed\n', () => false)];
  Object.assign(vscode.workspace, { textDocuments: documents, saveAll: async untitled => { saves++; assert.equal(untitled, false); for (const item of documents) if (item.isDirty) item.save(); return true; } });
  const window = registerGitWindow({ workspaceState: { get: () => undefined, update: async () => {} } }, vscode, { getMode: () => 'intellij', gitApi: async () => ({ repositories: [], onDidOpenRepository: () => ({ dispose() {} }), onDidCloseRepository: () => ({ dispose() {} }) }) }); t.after(() => window?.dispose?.());
  const ask = (op, details = {}) => vscode.commands.executeCommand(REQUEST, { op, ...details }), { value } = await ask('open'), { key } = value.repositories[0], args = { paths: ['a.txt'], message: 'Typed' };
  assert.match((await ask('action', { key, name: 'commitFiles', args })).error, /a\.txt has text that could not be saved/u);
  isLocked = false; const made = await ask('action', { key, name: 'commitFiles', args }); assert.equal(made.error, undefined); assert.equal(await git(repo.root, ['show', 'HEAD:a.txt']), 'typed\n');
  saves = 0; await ask('changes', { key }); assert.equal(saves, 0, 'reading the changes saves nothing'); documents[0].isDirty = true; await ask('applyPatch', { key }); assert.equal(saves, 1);
  const views = registerGitToolWindows({}, vscode); t.after(() => views.dispose()); await vscode.commands.executeCommand('rocketbrain.vcs.commit.show'); assert.equal(saves, 2, 'the window lists what is on the screen');
});
