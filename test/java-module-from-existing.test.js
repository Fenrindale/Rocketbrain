'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { reviewImlModule, readRecordedModules, recordImlModule,
  displayedRecordedModules } = require('../src/java/existing-iml-module');
const { registerModuleFromExisting, COMMAND } = require('../src/java/module-from-existing-vscode');

function fixture(t) {
  const workspace = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-existing-iml-')));
  t.after(() => {
    assert.ok(path.resolve(workspace).startsWith(path.resolve(os.tmpdir()) + path.sep));
    fs.rmSync(workspace, { recursive: true, force: true });
  });
  const root = path.join(workspace, 'current-project');
  const module = path.join(workspace, 'external-module');
  const source = path.join(module, 'src', 'main', 'java');
  fs.mkdirSync(root); fs.mkdirSync(source, { recursive: true });
  const file = path.join(module, 'external-module.iml');
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<module type="JAVA_MODULE" version="4"><component name="NewModuleRootManager">' +
    '<content url="file://$MODULE_DIR$"><sourceFolder url="file://$MODULE_DIR$/src/main/java" ' +
    'isTestSource="false"/></content></component></module>';
  fs.writeFileSync(file, xml);
  const project = { id: 'current', uri: pathToFileURL(root).href, root, name: 'current-project',
    tool: 'java', buildFingerprint: 'one', natures: [], sourceRoots: [] };
  return { workspace, root, module, source, file, xml, project };
}

function host(f, options = {}) {
  const commands = new Map(), notices = [];
  let refreshes = 0;
  const vscode = {
    workspace: { isTrusted: true },
    window: {
      async showOpenDialog() { return options.pick === false ? undefined : [{ scheme: 'file', fsPath: f.file }]; },
      async showWarningMessage(message, _config, action) {
        notices.push(message);
        options.onReview?.();
        return options.accept === false ? undefined : action;
      },
      async showInformationMessage(message) { notices.push(message); },
      async showErrorMessage(message) { notices.push(message); }
    },
    commands: { registerCommand(name, handler) { commands.set(name, handler);
      return { dispose() { commands.delete(name); } }; } }
  };
  const registration = registerModuleFromExisting(vscode, {
    workspaceRoots: () => [f.workspace], chooseProject: async () => options.projectChoice === false ? null : f.project,
    refresh: async () => { refreshes++; return { projects: [{ ...f.project,
      buildFingerprint: options.staleAfterReview && refreshes > 1 ? 'two' : f.project.buildFingerprint }] }; }
  });
  return { registration, commands, vscode, notices };
}

test('bounded .iml review records only physical local source paths', t => {
  const f = fixture(t);
  const review = reviewImlModule(f.file);
  assert.equal(review.name, 'external-module');
  assert.deepEqual(review.contentRoots, [f.module]);
  assert.deepEqual(review.sourceRoots, [{ path: f.source, scope: 'main' }]);
  fs.writeFileSync(f.file, f.xml.replace('src/main/java', '../outside'));
  assert.throws(() => reviewImlModule(f.file), /unsupported content path/);
  fs.writeFileSync(f.file, f.xml.replace('<module ', '<!DOCTYPE module [<!ENTITY x "file:///secret">]><module '));
  assert.throws(() => reviewImlModule(f.file), /XML entities/);
});

test('File > New .iml review keeps cancellation local and records a durable descriptor without moving files', async t => {
  const f = fixture(t), cancelledSelection = host(f, { pick: false });
  assert.deepEqual(await cancelledSelection.registration.attach(), { status: 'cancelled', step: 'selection' });
  cancelledSelection.registration.dispose();
  const cancelledReview = host(f, { accept: false });
  assert.deepEqual(await cancelledReview.registration.attach(), { status: 'cancelled', step: 'review' });
  assert.equal(fs.existsSync(path.join(f.root, '.rocketbrain')), false);
  cancelledReview.registration.dispose();

  const app = host(f);
  assert.ok(app.commands.has(COMMAND));
  const result = await app.commands.get(COMMAND)();
  assert.deepEqual({ status: result.status, indexedByJavaEngine: result.indexedByJavaEngine },
    { status: 'recorded', indexedByJavaEngine: false });
  assert.equal(fs.readFileSync(f.file, 'utf8'), f.xml);
  assert.equal(fs.existsSync(f.source), true);
  assert.equal(readRecordedModules(f.root).rows[0].file, f.file);
  assert.equal(displayedRecordedModules(f.root)[0].state, 'descriptor-current');
  await assert.rejects(app.registration.attach(), /already recorded/);
  fs.writeFileSync(f.file, f.xml.replace('isTestSource="false"', 'isTestSource="true"'));
  assert.equal(displayedRecordedModules(f.root)[0].state, 'descriptor-changed');
  app.registration.dispose();
  assert.equal(app.commands.size, 0);
});

test('module model or descriptor changes during confirmation leave no recorded module', async t => {
  const f = fixture(t), changedModel = host(f, { staleAfterReview: true });
  await assert.rejects(changedModel.registration.attach(), /model changed during review/);
  assert.deepEqual(readRecordedModules(f.root).rows, []);
  assert.equal(fs.existsSync(path.join(f.root, '.rocketbrain')), false);
  changedModel.registration.dispose();

  const changedFile = host(f, { onReview: () => fs.writeFileSync(f.file,
    f.xml.replace('isTestSource="false"', 'isTestSource="true"')) });
  await assert.rejects(changedFile.registration.attach(), /module changed after review/);
  assert.deepEqual(readRecordedModules(f.root).rows, []);
  assert.equal(fs.existsSync(path.join(f.root, '.rocketbrain')), false);
  changedFile.registration.dispose();
});

test('recording refuses a stale module list and an already indexed Java module name', t => {
  const f = fixture(t), descriptor = reviewImlModule(f.file);
  const before = readRecordedModules(f.root);
  recordImlModule(f.project, descriptor, before.revision, [f.project]);
  assert.throws(() => recordImlModule(f.project, descriptor, before.revision, [f.project]),
    /module list changed after review/);
  const another = path.join(f.module, 'other.iml');
  fs.writeFileSync(another, f.xml);
  const candidate = reviewImlModule(another);
  assert.throws(() => recordImlModule(f.project, candidate, readRecordedModules(f.root).revision,
    [f.project, { name: 'other', root: path.join(f.workspace, 'different') }]), /already reports/);
  recordImlModule(f.project, candidate, readRecordedModules(f.root).revision, [f.project]);
  assert.deepEqual(readRecordedModules(f.root).rows.map(row => row.name), ['external-module', 'other']);
});
