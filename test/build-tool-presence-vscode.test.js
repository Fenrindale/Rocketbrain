'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerBuildToolPresence } = require('../src/build-tool-presence-vscode');

function fakeVscode(files) {
  const contexts = [], watchers = [];
  let folderChange;
  const vscode = {
    workspace: {
      async findFiles(pattern, exclude, max) {
        assert.equal(max, 1);
        assert.ok(exclude.includes('node_modules'));
        return files.filter(file => pattern.includes('pom.xml') ? file.endsWith('pom.xml') : /(build|settings)\.gradle(\.kts)?$/.test(file));
      },
      createFileSystemWatcher(pattern) {
        const watcher = { pattern, disposed: false, dispose() { this.disposed = true; },
          onDidCreate(listener) { watcher.create = listener; return { dispose() {} }; },
          onDidDelete(listener) { watcher.remove = listener; return { dispose() {} }; } };
        watchers.push(watcher);
        return watcher;
      },
      onDidChangeWorkspaceFolders(listener) { folderChange = listener; return { dispose() {} }; },
    },
    commands: { async executeCommand(id, key, value) { assert.equal(id, 'setContext'); contexts.push([key, value]); } },
  };
  return { vscode, contexts, watchers, changeFolders: () => folderChange() };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('Maven and Gradle project context keys follow the build files in the open folders', async () => {
  const files = ['/p/pom.xml'];
  const { vscode, contexts, watchers } = fakeVscode(files);
  const registration = registerBuildToolPresence(vscode);
  await settle();
  assert.deepEqual(contexts.sort(), [['rocketbrain.gradleProject', false], ['rocketbrain.mavenProject', true]]);
  contexts.length = 0;
  files.push('/p/app/build.gradle.kts');
  watchers.find(watcher => watcher.pattern.includes('gradle')).create();
  await settle();
  assert.deepEqual(contexts, [['rocketbrain.gradleProject', true]]);
  contexts.length = 0;
  files.splice(0, 1);
  watchers.find(watcher => watcher.pattern.includes('pom.xml')).remove();
  await settle();
  assert.deepEqual(contexts, [['rocketbrain.mavenProject', false]]);
  registration.dispose();
  assert.ok(watchers.every(watcher => watcher.disposed));
  contexts.length = 0;
  watchers[0].create();
  await settle();
  assert.deepEqual(contexts, [], 'nothing is set after dispose');
});
