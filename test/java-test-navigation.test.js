'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createTestNavigation } = require('../src/java/test-navigation');

async function fixture(t, descriptors) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-test-navigation-'));
  const root = await fs.realpath(folder);
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  for (const [relative, contents] of Object.entries(descriptors)) {
    const file = path.join(root, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, contents);
  }
  const documents = new Map();
  const uri = fsPath => ({ scheme: 'file', fsPath });
  const vscode = {
    Uri: { file: uri },
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    workspace: {
      isTrusted: true,
      getWorkspaceFolder: () => ({ uri: uri(root) }),
      async openTextDocument(source) {
        if (documents.has(source.fsPath)) return documents.get(source.fsPath);
        const text = await fs.readFile(source.fsPath, 'utf8');
        const document = { uri: source, languageId: 'java', version: 1, getText: () => text,
          offsetAt: n => n, positionAt: n => n };
        documents.set(source.fsPath, document);
        return document;
      }
    },
    window: {
      showTextDocument: async (document, options) => ({ document, ...options }),
      showInformationMessage: message => { vscode.window.message = message; },
      showQuickPick: items => { assert.fail('Unexpected ambiguous targets: ' + items.map(item => item.label)); }
    }
  };
  async function select(relative, token) {
    const document = await vscode.workspace.openTextDocument(uri(path.join(root, relative)));
    vscode.window.activeTextEditor = { document, selection: { active: document.getText().indexOf(token) } };
    return document;
  }
  return { root, vscode, select, go: createTestNavigation(vscode, {}) };
}

test('Go to Test navigates in both directions within the exact Maven module and package', async t => {
  const main = 'app/src/main/java/demo/App.java', testFile = 'app/src/test/java/demo/AppTest.java';
  const env = await fixture(t, {
    'app/pom.xml': '<project/>',
    [main]: 'package demo; public class App { public int value() { return 3; } }',
    [testFile]: 'package demo; class AppTest { void shouldReadValue() {} }',
    'other/pom.xml': '<project/>',
    'other/src/test/java/demo/AppTests.java': 'package demo; class AppTests {}',
    'app/src/test/java/demo/AppTests.java': 'package different; class AppTests {}',
    'app/src/test/java/demo/AppIT.java': 'package demo; class Unrelated {}'
  });
  await env.select(main, 'return');
  const testEditor = await env.go();
  assert.equal(testEditor.document.uri.fsPath, path.join(env.root, testFile));
  assert.equal(testEditor.document.getText().slice(testEditor.selection.start, testEditor.selection.end), 'AppTest');
  await env.select(testFile, 'shouldReadValue');
  const source = await env.go();
  assert.equal(source.document.uri.fsPath, path.join(env.root, main));
  assert.equal(source.document.getText().slice(source.selection.start, source.selection.end), 'App');
});

test('Go to Test offers distinct conventional Gradle matches', async t => {
  const main = 'src/main/java/Device.java';
  const env = await fixture(t, {
    'build.gradle.kts': 'plugins { java }',
    [main]: 'class Device {}',
    'src/test/java/DeviceTest.java': 'class DeviceTest {}',
    'src/test/java/TestDevice.java': 'class TestDevice {}'
  });
  await env.select(main, 'Device');
  env.vscode.window.showQuickPick = (items, { title }) => {
    assert.equal(title, 'Go to Test');
    assert.deepEqual(items.map(item => item.label), ['DeviceTest', 'TestDevice']);
    return items[1];
  };
  assert.equal(path.basename((await env.go()).document.uri.fsPath), 'TestDevice.java');
});

test('Go to Test uses a typed imported source layout, rechecks the selected document, and rejects drift', async t => {
  const main = 'production/Greeter.java';
  const env = await fixture(t, {
    [main]: 'class Greeter {}',
    'qa/GreeterTest.java': 'class GreeterTest {}',
    'qa/GreeterIT.java': 'class GreeterIT {}'
  });
  const java = { workbench: { getSnapshot: () => ({ projects: [{ root: env.root, sourceRoots: [
    { path: path.join(env.root, 'production'), scope: 'main' }, { path: path.join(env.root, 'qa'), scope: 'test' }
  ] }] }) } };
  const go = createTestNavigation(env.vscode, java);
  await env.select(main, 'Greeter');
  env.vscode.window.showQuickPick = items => {
    items[0].target.document.version++;
    return items[0];
  };
  await assert.rejects(go(), /target changed/i);
});

test('Go to Test offers Create New Test only for a main source without a counterpart', async t => {
  const env = await fixture(t, {
    'pom.xml': '<project/>',
    'src/main/java/demo/Worker.java': 'package demo; public class Worker { public void work() {} }'
  });
  const called = [];
  env.vscode.window.showInformationMessage = (_message, action) => action;
  env.vscode.commands = { executeCommand: command => { called.push(command); } };
  await env.select('src/main/java/demo/Worker.java', 'Worker');
  const go = createTestNavigation(env.vscode, {}, { canCreateTest: true });
  await go();
  assert.deepEqual(called, ['rocketbrain.java.createTest']);
});

test('dismissing a missing counterpart notice never dispatches Create Test', async t => {
  const env = await fixture(t, {
    'pom.xml': '<project/>',
    'src/main/java/demo/Worker.java': 'package demo; public class Worker {}',
    'src/test/java/demo/LoneTest.java': 'package demo; public class LoneTest {}'
  });
  const actions = [];
  env.vscode.window.showInformationMessage = (_message, ...offered) => {
    actions.push(offered);
    return undefined;
  };
  env.vscode.commands = { executeCommand: () => assert.fail('Dismiss must not create a test') };
  await env.select('src/main/java/demo/Worker.java', 'Worker');
  await createTestNavigation(env.vscode, {}, { canCreateTest: true })();
  await env.go();
  await env.select('src/test/java/demo/LoneTest.java', 'LoneTest');
  await createTestNavigation(env.vscode, {}, { canCreateTest: true })();
  assert.deepEqual(actions, [['Create New Test'], [], []]);
});
