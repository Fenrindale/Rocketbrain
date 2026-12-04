'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { reviewBuildImportSettings } = require('../src/java/build-import-settings');
const { serverSettings } = require('../src/java/runtime');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-build-import-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  // Windows runners may expose the temp directory through an 8.3 alias while
  // reviewed import paths are resolved to their physical long form.
  return fs.realpathSync.native(root);
}

test('Maven user settings are validated and projected into the JDT importer', async t => {
  const root = fixture(t), settingsFile = path.join(root, 'settings.xml');
  fs.writeFileSync(settingsFile, '<settings/>');
  const values = await reviewBuildImportSettings('maven',
    { status: 'continue', userSettings: settingsFile });
  assert.deepEqual(values, { 'maven.userSettings': settingsFile });
  assert.equal(serverSettings([], { mavenUserSettings: values['maven.userSettings'] })
    .java.configuration.maven.userSettings, settingsFile);
  await assert.rejects(reviewBuildImportSettings('maven',
    { status: 'continue', userSettings: path.join(root, 'missing.xml') }), /ENOENT/);
  assert.equal(serverSettings().java.configuration.maven, undefined);
});

test('Gradle local distribution and JVM select the JDT importer paths', async t => {
  const root = fixture(t), gradleHome = path.join(root, 'gradle'), javaHome = path.join(root, 'jdk');
  fs.mkdirSync(path.join(gradleHome, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(gradleHome, 'lib', 'gradle-launcher-8.14.jar'), 'fixture');
  fs.mkdirSync(path.join(javaHome, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'), 'fixture');
  fs.writeFileSync(path.join(javaHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac'), 'fixture');
  fs.writeFileSync(path.join(javaHome, 'release'), 'JAVA_VERSION="21.0.5"\n');
  const values = await reviewBuildImportSettings('gradle',
    { status: 'continue', distribution: 'local', gradleHome, javaHome });
  assert.deepEqual(values, { gradleDistribution: 'local', gradleImportHome: gradleHome, gradleJavaHome: javaHome });
  const importer = serverSettings([], values).java.import.gradle;
  assert.deepEqual(importer.wrapper, { enabled: false });
  assert.equal(importer.home, gradleHome);
  assert.equal(importer.java.home, javaHome);
  await assert.rejects(reviewBuildImportSettings('gradle',
    { status: 'continue', distribution: 'local', gradleHome: path.join(root, 'missing'), javaHome }), /ENOENT/);
  assert.throws(() => serverSettings([], { gradleDistribution: 'local' }), /Gradle home/);
});

test('Gradle wrapper choice clears a saved local path and keeps automatic JVM selection', async t => {
  const root = fixture(t);
  const values = await reviewBuildImportSettings('gradle',
    { status: 'continue', distribution: 'wrapper', gradleHome: root, javaHome: '' });
  assert.deepEqual(values, { gradleDistribution: 'wrapper', gradleImportHome: '', gradleJavaHome: '' });
  const importer = serverSettings([], values).java.import.gradle;
  assert.deepEqual(importer.wrapper, { enabled: true });
  assert.equal(importer.home, undefined);
  assert.equal(importer.java, undefined);
});
