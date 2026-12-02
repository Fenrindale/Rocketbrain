'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { maxJavaForGradle, resolveGradleImportJdk } = require('../src/java/gradle-runtime-compat');

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-gradle-jvm-'));
  t.after(() => {
    assert.ok(base.startsWith(path.join(os.tmpdir(), 'rocketbrain-gradle-jvm-')));
    fs.rmSync(base, { recursive: true, force: true });
  });
  const jdk = major => {
    const home = path.join(base, `jdk-${major}`);
    fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'), 'fixture');
    fs.writeFileSync(path.join(home, 'release'), `JAVA_VERSION="${major}.0.0"\n`);
    return home;
  };
  const gradle = (name, version) => {
    const root = path.join(base, name);
    fs.mkdirSync(path.join(root, 'gradle', 'wrapper'), { recursive: true });
    fs.writeFileSync(path.join(root, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew'), 'fixture');
    fs.writeFileSync(path.join(root, 'gradle', 'wrapper', 'gradle-wrapper.properties'),
      `distributionUrl=https\\://services.gradle.org/distributions/gradle-${version}-bin.zip\n`);
    return root;
  };
  return { base, jdk, gradle };
}

test('Gradle 8.4 can run on Java 20; Java 25 requires Gradle 9.1', () => {
  assert.equal(maxJavaForGradle('8.4'), 20);
  assert.equal(maxJavaForGradle('8.5'), 21);
  assert.equal(maxJavaForGradle('9.1'), 25);
  assert.equal(maxJavaForGradle('unknown'), undefined);
});

test('selects a compatible Gradle JVM without changing the JDT engine JDK', t => {
  const f = fixture(t), engine = f.jdk(25), compatible = f.jdk(20), project = f.gradle('project', '8.4');
  const choice = resolveGradleImportJdk({ workspaceFolders: [{ uri: { fsPath: project } }],
    engineJavaHome: engine, candidateHomes: [compatible] });
  assert.equal(choice.javaHome, compatible);
  assert.equal(choice.selectedAutomatically, true);
  assert.equal(choice.findings[0].gradleVersion, '8.4');
  assert.equal(choice.findings[0].maxJava, 20);
});

test('honors an explicit Gradle JVM and project daemon setting', t => {
  const f = fixture(t), engine = f.jdk(25), compatible = f.jdk(20), project = f.gradle('project', '8.4');
  assert.equal(resolveGradleImportJdk({ workspaceFolders: [project], engineJavaHome: engine,
    configuredGradleJavaHome: compatible }).javaHome, compatible);
  assert.match(resolveGradleImportJdk({ workspaceFolders: [project], engineJavaHome: engine,
    configuredGradleJavaHome: engine }).issue, /cannot run on the configured Java 25/);
  fs.writeFileSync(path.join(project, 'gradle.properties'), `org.gradle.java.home=${compatible}\n`);
  const choice = resolveGradleImportJdk({ workspaceFolders: [project], engineJavaHome: engine,
    candidateHomes: [compatible] });
  assert.equal(choice.javaHome, undefined);
  assert.equal(choice.findings[0].projectJvmOverride, 'gradle.properties');
});

test('explains when no installed JVM can run an older Gradle wrapper', t => {
  const f = fixture(t), engine = f.jdk(25), project = f.gradle('project', '8.4');
  const choice = resolveGradleImportJdk({ workspaceFolders: [project], engineJavaHome: engine,
    candidateHomes: [] });
  assert.equal(choice.javaHome, undefined);
  assert.match(choice.issue, /Java 17–20/);
});
