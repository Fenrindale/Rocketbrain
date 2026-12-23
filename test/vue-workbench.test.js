'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { test } = require('node:test');
const { inspectVueProject, selectNode, parseVueDiagnostics } = require('../src/web/vue-tools');
const { registerVueWorkbench } = require('../src/web/vue-vscode');

async function emptyFixture() {
  return fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rb-vue-unit-'));
}

test('selection uses the nearest local Vue manifest and prefers the application tsconfig', async t => {
  const workspace = await emptyFixture();
  const project = path.join(workspace, 'project');
  await fs.mkdir(project);
  const paths = ['package.json', 'App.vue', 'tsconfig.json', 'tsconfig.app.json'].map(name => path.join(project, name));
  await Promise.all(paths.map((file, index) => fs.writeFile(file, index === 0 ? JSON.stringify({ dependencies: { vue: '^3.5' } }) : '{}')));
  t.after(async () => { for (const file of paths) await fs.unlink(file); await fs.rmdir(project); await fs.rmdir(workspace); });
  const result = await inspectVueProject(workspace, paths[1]);
  assert.equal(result.root, project);
  assert.equal(result.config, paths[3]);
  assert.deepEqual(result.installed, {});
  await assert.rejects(inspectVueProject(project, workspace), /inside its VS Code workspace/);
  await assert.rejects(inspectVueProject(workspace, workspace), /No local Vue project/);
});

test('matches the exact compiler coordinates and rejects external links and excess diagnostics', async t => {
  const root = await emptyFixture();
  const outside = await emptyFixture();
  const name = 'App (fixture).vue';
  const file = path.join(root, name);
  await fs.writeFile(file, '');
  const external = path.join(root, 'alias');
  const outFile = path.join(outside, name);
  await fs.writeFile(outFile, '');
  await fs.symlink(outside, external, 'junction');
  t.after(async () => {
    await fs.unlink(external);
    await fs.unlink(file);
    await fs.unlink(outFile);
    await fs.rmdir(root);
    await fs.rmdir(outside);
  });
  const usable = name + '(8,16): error TS2322: Wrong type.\n  Type string is incompatible.\n';
  const externalPath = path.join('alias', name);
  const report = await parseVueDiagnostics({ root }, { code: 2, output:
    usable + `${externalPath}(1,1): error TS9999: Alias.\nerror TS9998: Global.\n` });
  assert.deepEqual(report.diagnostics, [{ file, line: 7, column: 15, severity: 'error', code: 'TS2322',
    message: 'Wrong type.\nType string is incompatible.' }]);
  assert.equal(report.projectDiagnostics.length, 1);
  assert.equal(report.skipped, 1);
  assert.equal(report.clean, false);
  const bounded = await parseVueDiagnostics({ root }, { code: 2,
    output: 'unknown.vue(1,1): error TS1234: Missing.\n'.repeat(250) + usable });
  assert.equal(bounded.diagnostics.length, 0);
  assert.equal(bounded.skipped, 251);
  await assert.rejects(parseVueDiagnostics({ root }, { code: 1, output: 'unstructured Node failure' }), /without recognised diagnostics/);
});

test('the problems of a check go with the next change of a source, also when the project stands in a folder named dist', async t => {
  const workspace = await emptyFixture(), root = path.join(workspace, 'dist', 'shop'), at = name => path.join(root, ...name.split('/')), uri = file => ({ scheme: 'file', fsPath: file });
  t.after(() => fs.rm(workspace, { recursive: true, force: true, maxRetries: 5 }));
  const files = { 'package.json': '{"dependencies":{"vue":"3.5.0"}}', 'tsconfig.json': '{}', 'src/App.vue': '<template />\n', 'node_modules/vue-tsc/bin/vue-tsc.js': "console.log('src/App.vue(1,2): error TS1: wrong'); process.exitCode = 2;" };
  for (const name of ['typescript', 'vue-tsc']) files[`node_modules/${name}/package.json`] = JSON.stringify({ name, version: '1.0.0' });
  for (const [name, text] of Object.entries(files)) { await fs.mkdir(path.dirname(at(name)), { recursive: true }); await fs.writeFile(at(name), text); }
  const commands = new Map(), context = { subscriptions: [] }, plain = { dispose() {} }, none = () => plain, folder = { name: 'shop', uri: uri(root) }, errors = []; let changed, shown = [];
  class Range { constructor(...places) { this.places = places; } }
  registerVueWorkbench(context, { Range, Uri: { file: uri }, DiagnosticSeverity: { Error: 0 }, ProgressLocation: {}, Diagnostic: class { constructor(range, message) { this.message = message; } }, commands: { registerCommand(id, run) { commands.set(id, run); return plain; } },
    languages: { createDiagnosticCollection: () => ({ clear() { shown = []; }, set(rows) { shown = rows; }, dispose() {} }), registerDefinitionProvider: none },
    window: { showInformationMessage: async (...given) => given.at(-1), showWarningMessage: async () => {}, showErrorMessage: async text => { errors.push(text); }, withProgress: (options, run) => run({}, { onCancellationRequested: none }) },
    workspace: { isTrusted: true, workspaceFolders: [folder], textDocuments: [], getWorkspaceFolder: () => folder, getConfiguration: () => ({ get: name => name === 'nodePath' ? process.execPath : undefined }), onDidChangeTextDocument: none, onDidChangeWorkspaceFolders: none, onDidChangeConfiguration: none,
      createFileSystemWatcher: () => ({ onDidCreate: none, onDidDelete: none, onDidChange(run) { changed = run; return plain; }, dispose() {} }) } });
  t.after(() => { for (const item of context.subscriptions) item.dispose(); });
  await commands.get('rocketbrain.vue.checkProject')(); assert.deepEqual([errors, shown.map(([file, entries]) => [path.relative(root, file.fsPath), entries.length])], [[], [[path.join('src', 'App.vue'), 1]]]);
  for (const name of ['dist/assets/index.js', 'node_modules/vue/index.js']) changed(uri(at(name))); assert.equal(shown.length, 1);
  changed(uri(at('src/App.vue'))); assert.equal(shown.length, 0);
});

test('requires a standalone local Node executable rather than a shell command', async () => {
  assert.equal(await selectNode(process.execPath), await fs.realpath(process.execPath));
  await assert.rejects(selectNode('node --require arbitrary'), /absolute path/);
});
