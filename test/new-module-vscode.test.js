'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { runNewModuleFlow } = require('../src/java/new-module-vscode');

const maven = '<?xml version="1.0"?>\n<project xmlns="http://maven.apache.org/POM/4.0.0">' +
  '<modelVersion>4.0.0</modelVersion><groupId>dev.example</groupId>' +
  '<artifactId>parent</artifactId><version>1.0.0</version><packaging>pom</packaging></project>\n';

async function fixture(t, files) {
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent, 'rb-new-module-ui-'));
  t.after(async () => {
    const resolved = await fs.realpath(root);
    if (path.dirname(resolved) !== parent || !path.basename(resolved).startsWith('rb-new-module-ui-') ||
        (await fs.lstat(resolved)).isSymbolicLink()) throw Error('Unsafe fixture cleanup.');
    await fs.rm(resolved, { recursive: true, force: true });
  });
  for (const [file, content] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), content);
  }
  return root;
}

function host({ name = 'orders', confirm = true, workbench, warningChoice } = {}) {
  const events = { input: [], review: [], progress: [], info: [], warnings: [], commands: [], refresh: 0 };
  const vscode = { workspace: { isTrusted: true }, ProgressLocation: { Notification: 15 },
    Uri: { file: fsPath => ({ fsPath }) },
    commands: { async executeCommand(...args) { events.commands.push(args); } },
    window: {
      async showInputBox(options) { events.input.push(options); return name; },
      async showInformationMessage(message, options, button) {
        if (button === 'Create Module') {
          events.review.push({ message, options });
          return confirm ? button : undefined;
        }
        events.info.push(message);
      },
      async showWarningMessage(message) { events.warnings.push(message); return warningChoice; },
      async withProgress(options, callback) {
        events.progress.push(options);
        return callback({}, { isCancellationRequested: false,
          onCancellationRequested: () => ({ dispose() {} }) });
      }
    } };
  return { vscode, events, getJavaWorkbench: () => workbench,
    refreshProjectTree: () => { events.refresh++; } };
}

test('Project New Module reviews files, confirms, creates, and checks Maven JDT observation', async t => {
  const root = await fixture(t, { 'pom.xml': maven });
  const calls = [], h = host({ workbench: { async resyncProject(options) {
    calls.push(options);
    return { projects: [{ root: path.join(root, 'orders'), tool: 'maven', buildOnly: false }] };
  } } });
  const result = await runNewModuleFlow(h.vscode, { root, isCurrent: () => true,
    getJavaWorkbench: h.getJavaWorkbench, refreshProjectTree: h.refreshProjectTree });
  assert.equal(result.status, 'created');
  assert.equal(result.refreshStatus, 'completed');
  assert.equal(h.events.review.length, 1);
  assert.match(h.events.review[0].options.detail, /<module>orders<\/module>/u);
  assert.equal(h.events.progress[0].cancellable, true);
  assert.equal(calls[0].expectedModel, 'maven');
  assert.equal(calls[0].configurationFile, path.join(root, 'pom.xml'));
  assert.equal(typeof calls[0].expectedModuleFingerprint, 'string');
  assert.equal(calls[0].allowProjectExecution, true);
  assert.equal(h.events.refresh, 1);
  assert.ok((await fs.stat(path.join(root, 'orders', 'pom.xml'))).isFile());
});

test('Project New Module accepts the same physical JDT child with Windows path casing', async t => {
  const root = await fixture(t, { 'pom.xml': maven });
  const child = path.join(root, 'orders');
  const reportedRoot = process.platform === 'win32' ? child.toUpperCase() : child;
  const h = host({ workbench: { async resyncProject() {
    return { projects: [{ root: reportedRoot, tool: 'maven', buildOnly: false }] };
  } } });
  const result = await runNewModuleFlow(h.vscode, { root, isCurrent: () => true,
    getJavaWorkbench: h.getJavaWorkbench, refreshProjectTree: h.refreshProjectTree });
  assert.equal(result.status, 'created');
  assert.equal(result.refreshStatus, 'completed');
  assert.equal(h.events.warnings.length, 0);
});

test('Project New Module does not accept a different imported project as the child', async t => {
  const root = await fixture(t, { 'pom.xml': maven });
  const h = host({ workbench: { async resyncProject() {
    return { projects: [{ root, tool: 'maven', buildOnly: false }] };
  } } });
  const result = await runNewModuleFlow(h.vscode, { root, isCurrent: () => true,
    getJavaWorkbench: h.getJavaWorkbench, refreshProjectTree: h.refreshProjectTree });
  assert.equal(result.status, 'created-refresh-required');
  assert.equal(result.refreshStatus, 'failed');
  assert.equal(h.events.warnings.length, 1);
  assert.ok((await fs.stat(path.join(root, 'orders', 'pom.xml'))).isFile());
});

test('Project New Module cancellation and unsupported parent create no files', async t => {
  const root = await fixture(t, { 'pom.xml': maven });
  const h = host({ confirm: false, workbench: { resyncProject() {} } });
  assert.equal((await runNewModuleFlow(h.vscode, { root, isCurrent: () => true,
    getJavaWorkbench: h.getJavaWorkbench, refreshProjectTree: h.refreshProjectTree })).status, 'cancelled');
  assert.deepEqual(await fs.readdir(root), ['pom.xml']);
  const unsupported = await fixture(t, { 'build.gradle': 'plugins { id "java" }\n' });
  const other = host({ workbench: { resyncProject() {} } });
  await assert.rejects(runNewModuleFlow(other.vscode, { root: unsupported, isCurrent: () => true,
    getJavaWorkbench: other.getJavaWorkbench, refreshProjectTree: other.refreshProjectTree }),
  /Maven aggregator|Gradle root/u);
  assert.deepEqual(await fs.readdir(unsupported), ['build.gradle']);
});

test('Project New Module keeps generated files and offers import when JDT resync fails', async t => {
  const root = await fixture(t, { 'settings.gradle.kts': 'rootProject.name = "parent"\n',
    'build.gradle.kts': 'plugins { java }\n' });
  const calls = [], h = host({ workbench: { async resyncProject(options) {
    calls.push(options);
    throw Error('Java engine unavailable');
  } } });
  const result = await runNewModuleFlow(h.vscode, { root, isCurrent: () => true,
    getJavaWorkbench: h.getJavaWorkbench, refreshProjectTree: h.refreshProjectTree });
  assert.equal(result.status, 'created-refresh-required');
  assert.equal(calls[0].configurationFile, path.join(root, 'build.gradle.kts'));
  assert.equal(calls[0].expectedModel, 'gradle');
  assert.equal(h.events.refresh, 1);
  assert.equal(h.events.warnings.length, 1);
  assert.ok((await fs.stat(path.join(root, 'orders', 'build.gradle.kts'))).isFile());
});

test('Project New Module requires a Java importer before applying reviewed files', async t => {
  const root = await fixture(t, { 'pom.xml': maven });
  const h = host();
  await assert.rejects(runNewModuleFlow(h.vscode, { root, isCurrent: () => true,
    getJavaWorkbench: h.getJavaWorkbench, refreshProjectTree: h.refreshProjectTree }),
  /Java project import is unavailable/u);
  assert.deepEqual(await fs.readdir(root), ['pom.xml']);
});
