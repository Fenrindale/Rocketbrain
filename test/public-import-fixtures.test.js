'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { test } = require('node:test');
const { createFixtureSet, verifyFixtureSet, expectedManifest, scenarios } =
  require('../scripts/create-public-import-fixtures');
const { reviewProjectSelection, reviewEclipseWorkspace } = require('../src/java/project-import');
const { pomFacts, gradleSettings, gradleDependencies } = require('../src/java/dependency-builds');

function fixture(t) {
  const root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-import-fixtures-')), 'inputs');
  t.after(() => {
    const parent = path.dirname(root);
    if (path.basename(parent).startsWith('rb-import-fixtures-') &&
        path.dirname(parent) === os.tmpdir()) fs.rmSync(parent, { recursive: true, force: true });
  });
  const result = createFixtureSet(root);
  return { root, result, file: (...parts) => path.join(root, ...parts) };
}

function descriptor(file) { return { path: file, text: fs.readFileSync(file, 'utf8') }; }

test('public import input has five byte-identical reference and Rocketbrain pairs', t => {
  const f = fixture(t);
  assert.equal(f.result.scenarios, 5);
  assert.equal(f.result.filesPerSide, 54);
  assert.equal(f.result.totalFiles, 109);
  assert.deepEqual(expectedManifest().scenarios.map(item => item.id), scenarios);
  for (const scenario of expectedManifest().scenarios) {
    for (const file of scenario.files) {
      const reference = fs.readFileSync(f.file(scenario.id, 'reference', ...file.path.split('/')));
      const rocketbrain = fs.readFileSync(f.file(scenario.id, 'rocketbrain', ...file.path.split('/')));
      assert.deepEqual(rocketbrain, reference, `${scenario.id}/${file.path}`);
    }
  }
  assert.deepEqual(verifyFixtureSet(f.root), f.result);
  assert.throws(() => createFixtureSet(f.root), /new public import fixture directory/);
});

test('Eclipse pair is a reviewed two-project Java workspace with linked project, test root and local JAR', t => {
  const f = fixture(t);
  const workspace = f.file('eclipse-workspace', 'reference', 'workspace');
  const review = reviewEclipseWorkspace(workspace);
  assert.deepEqual(review.projects.map(project => project.name), ['EclipseApp', 'EclipseCore']);
  const app = review.projects.find(project => project.name === 'EclipseApp');
  assert.deepEqual(app.projectReferences, ['EclipseCore']);
  assert.equal(app.sourceRoots.find(source => source.relative === 'testCustom').role, 'test source');
  assert.deepEqual(app.libraries.map(library => library.relative), ['lib/local.jar']);
  assert.deepEqual(review.projects.find(project => project.name === 'EclipseCore').sourceRoots
    .map(source => source.relative), ['src']);
  assert.equal(fs.readFileSync(f.file('eclipse-workspace', 'reference', 'workspace',
    'EclipseApp', 'lib', 'local.jar')).readUInt32LE(0), 0x04034b50);
});

test('Maven pair has five local reactor modules, four dependency scopes and generated source', t => {
  const f = fixture(t);
  const reactor = f.file('maven-reactor', 'reference', 'reactor');
  const root = pomFacts(descriptor(path.join(reactor, 'pom.xml')));
  assert.deepEqual(root.modules, ['compile-lib', 'runtime-lib', 'provided-lib', 'test-lib', 'app']);
  assert.equal(root.packaging, 'pom');
  const app = pomFacts(descriptor(path.join(reactor, 'app', 'pom.xml')));
  assert.deepEqual(app.dependencies.map(item => [item.artifact, item.scope]), [
    ['compile-lib', 'compile'], ['runtime-lib', 'runtime'],
    ['provided-lib', 'provided'], ['test-lib', 'test']
  ]);
  assert.equal(fs.existsSync(path.join(reactor, 'app', 'target', 'generated-sources',
    'annotations', 'fixture', 'imports', 'GeneratedFlag.java')), true);
});

test('Gradle pair declares two independent roots, source-set files, language levels and a project edge', t => {
  const f = fixture(t);
  const primary = f.file('gradle-linked-roots', 'reference', 'primary');
  const secondary = f.file('gradle-linked-roots', 'reference', 'secondary');
  const parsed = gradleSettings(descriptor(path.join(primary, 'settings.gradle')));
  assert.equal(parsed.limitation, undefined);
  assert.deepEqual([...parsed.projects.keys()], [':', ':core', ':app']);
  const edge = gradleDependencies(descriptor(path.join(primary, 'app', 'build.gradle')));
  assert.deepEqual(edge.dependencies.map(item => [item.target, item.scope]), [[':core', 'implementation']]);
  assert.equal(edge.limitation, null);
  assert.deepEqual([...gradleSettings(descriptor(path.join(secondary, 'settings.gradle'))).projects.keys()], [':']);
  assert.match(fs.readFileSync(path.join(primary, 'core', 'build.gradle'), 'utf8'), /VERSION_17/);
  assert.match(fs.readFileSync(path.join(primary, 'app', 'build.gradle'), 'utf8'), /VERSION_21/);
  assert.equal(fs.existsSync(path.join(primary, 'app', 'src', 'integrationTest', 'java',
    'fixture', 'imports', 'IntegrationCheck.java')), true);
});

test('existing-source collision is distinguishable from plain source and verification rejects mutation', t => {
  const f = fixture(t);
  const collision = f.file('existing-source-collision', 'reference', 'project');
  const plain = f.file('existing-source-plain', 'reference', 'project');
  const collided = reviewProjectSelection(collision);
  const uncollided = reviewProjectSelection(plain);
  assert.equal(collided.existingSources.javaFiles, uncollided.existingSources.javaFiles);
  assert.equal(fs.existsSync(path.join(collision, '.idea', 'misc.xml')), true);
  assert.equal(fs.existsSync(path.join(plain, '.idea')), false);
  const source = path.join(plain, 'src', 'main', 'java', 'fixture', 'imports', 'Hello.java');
  const original = fs.readFileSync(source);
  fs.writeFileSync(source, Buffer.concat([original, Buffer.from('// changed\n')]));
  assert.throws(() => verifyFixtureSet(f.root), /Fixture file differs/);
  assert.equal(fs.readFileSync(source).length, original.length + '// changed\n'.length,
    'read-only verification leaves the changed sample untouched');
});

test('the public Java sources compile with the selected local JDK without altering fixture inputs',
  { skip: !process.env.ROCKETBRAIN_TEST_JDK }, t => {
    const f = fixture(t);
    const javac = path.join(process.env.ROCKETBRAIN_TEST_JDK, 'bin',
      'javac' + (process.platform === 'win32' ? '.exe' : ''));
    const outputs = path.join(path.dirname(f.root), 'compiled');
    fs.mkdirSync(outputs);
    for (const scenario of expectedManifest().scenarios) {
      const sources = scenario.files.filter(file => file.path.endsWith('.java'))
        .map(file => f.file(scenario.id, 'reference', ...file.path.split('/')));
      const output = path.join(outputs, scenario.id);
      fs.mkdirSync(output);
      execFileSync(javac, ['-d', output, ...sources], { windowsHide: true });
      assert.ok(fs.readdirSync(path.join(output, 'fixture', 'imports')).some(name => name.endsWith('.class')));
    }
    assert.equal(verifyFixtureSet(f.root).totalFiles, 109);
  });
