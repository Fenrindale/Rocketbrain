'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createDatabaseJavaHome } = require('../src/db/java-home');
const { discoverDesktopJdk } = require('../src/java/desktop-runtime');
const { javaExecutable } = require('../src/db/jdbc');

function jdk(home) {
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(home, 'release'), 'JAVA_VERSION="25.0.5"\nIMPLEMENTOR="Eclipse Adoptium"\n');
  for (const tool of ['java', 'javac', 'jar']) {
    fs.writeFileSync(path.join(home, 'bin', tool + (process.platform === 'win32' ? '.exe' : '')), 'fixture');
  }
  return fs.realpathSync(home);
}

function assertSameDirectory(actual, expected, message) {
  assert.ok(actual, message);
  const selected = fs.statSync(actual, { bigint: true });
  const intended = fs.statSync(expected, { bigint: true });
  assert.ok(selected.isDirectory(), message);
  assert.equal(selected.dev, intended.dev, message);
  assert.equal(selected.ino, intended.ino, message);
}

test('first-run database JDBC resolves the same completed managed JDK as Java and follows reinstall', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-db-jdk-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const engine = path.join(root, 'java-engine');
  const values = new Map();
  const vscode = {
    env: { appName: 'Rocketbrain' },
    workspace: { getConfiguration: () => ({ get: key => values.get(key) }) },
  };
  const context = { globalStorageUri: { scheme: 'file', authority: '', fsPath: root } };
  const getJavaHome = createDatabaseJavaHome(context, vscode, {
    discoverJdk: target => discoverDesktopJdk(target, { env: { PATH: '' }, home: root })
  });

  assert.equal(getJavaHome(), undefined);
  await assert.rejects(javaExecutable(getJavaHome()), { code: 'ROCKETBRAIN_JDBC_JAVA' });

  const managedFolder = path.join(engine, 'temurin-25.0.5');
  const first = jdk(path.join(managedFolder, 'jdk-25.0.5'));
  assert.equal(getJavaHome(), undefined, 'unfinished managed extraction must be ignored');
  fs.writeFileSync(path.join(managedFolder, '.rocketbrain-install-complete'), 'complete\n');
  assertSameDirectory(getJavaHome(), first, 'completed managed JDK is selected');
  assertSameDirectory((await javaExecutable(getJavaHome())).root, first, 'JDBC accepts the managed JDK');

  const newerFolder = path.join(engine, 'temurin-25.0.6');
  const newer = jdk(path.join(newerFolder, 'jdk-25.0.6'));
  fs.writeFileSync(path.join(newerFolder, '.rocketbrain-install-complete'), 'complete\n');
  assertSameDirectory(getJavaHome(), newer, 'an existing resolver must observe a later managed install');

  const explicit = jdk(path.join(root, 'selected'));
  values.set('javaHome', explicit);
  assertSameDirectory(getJavaHome(), explicit, 'the explicit JDK remains authoritative');
  assertSameDirectory((await javaExecutable(getJavaHome())).root, explicit, 'JDBC accepts the explicit JDK');
  values.set('javaHome', path.join(root, 'missing'));
  assert.equal(getJavaHome(), undefined, 'an invalid explicit JDK must not silently select managed Java');
  values.delete('javaHome');
  assertSameDirectory(getJavaHome(), newer, 'removing an explicit setting restores the managed JDK');
});

test('non-desktop and remote hosts retain the existing explicit JDBC JDK setting', () => {
  let selected = '/java/configured';
  const vscode = { env: { appName: 'Visual Studio Code' },
    workspace: { getConfiguration: () => ({ get: () => selected }) } };
  const context = {};
  const getJavaHome = createDatabaseJavaHome(context, vscode);
  assert.equal(getJavaHome(), selected);
  selected = '/java/changed';
  assert.equal(getJavaHome(), selected);
  vscode.env.appName = 'Rocketbrain';
  vscode.env.remoteName = 'ssh-remote';
  assert.equal(createDatabaseJavaHome(context, vscode)(), selected);
});
