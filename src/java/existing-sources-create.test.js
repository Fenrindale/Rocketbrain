'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { reviewProjectSelection, reviewExistingSourcesConfiguration } = require('./project-import');
const { existingSourceLibraries, prepareExistingSourcesProject,
  createExistingSourcesProject } = require('./existing-sources-create');

function fixture(t, format = 'directory') {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-existing-create-'));
  t.after(() => {
    assert.ok(path.relative(os.tmpdir(), base).startsWith('rocketbrain-existing-create-'));
    fs.rmSync(base, { recursive: true, force: true });
  });
  const root = path.join(base, 'source'), jdk = path.join(base, 'jdk');
  fs.mkdirSync(path.join(root, 'src', 'main', 'java'), { recursive: true });
  fs.mkdirSync(path.join(root, 'lib'));
  fs.mkdirSync(path.join(jdk, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'main', 'java', 'Example.java'), 'class Example {}\n');
  fs.writeFileSync(path.join(root, 'lib', 'api.jar'), Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  fs.writeFileSync(path.join(jdk, 'release'), 'JAVA_VERSION="25.0.5"\n');
  for (const tool of ['java', 'javac']) {
    fs.writeFileSync(path.join(jdk, 'bin', tool + (process.platform === 'win32' ? '.exe' : '')), 'fixture');
  }
  const review = reviewProjectSelection(root);
  const configuration = reviewExistingSourcesConfiguration(review, {
    name: 'Standalone', location: root, format, sourceRoots: ['src/main/java']
  });
  const choices = { moduleName: 'Standalone', libraries: ['lib/api.jar'],
    sdk: { name: 'JavaSE-25', path: jdk }, frameworks: [] };
  return { base, root, jdk, review, configuration, choices };
}

test('existing Java sources create one real JDT project with reviewed roots, library and SDK', async t => {
  const f = fixture(t);
  const before = fs.readFileSync(path.join(f.root, 'src/main/java/Example.java'), 'utf8');
  assert.deepEqual(existingSourceLibraries(f.review).map(item => item.relative), ['lib/api.jar']);
  const planned = await prepareExistingSourcesProject(f.review, f.configuration, f.choices);
  assert.equal(planned.status, 'ready');
  const created = await createExistingSourcesProject(f.review, f.configuration, f.choices, planned.reviewId);
  assert.equal(created.status, 'created');
  assert.equal(created.metadataPath, path.join(f.root, '.rocketbrain', 'project.json'));
  assert.equal(fs.readFileSync(path.join(f.root, 'src/main/java/Example.java'), 'utf8'), before);
  assert.match(fs.readFileSync(path.join(f.root, '.project'), 'utf8'),
    /org\.eclipse\.jdt\.core\.javanature/);
  const classpath = fs.readFileSync(path.join(f.root, '.classpath'), 'utf8');
  assert.match(classpath, /kind="src" path="src\/main\/java"/);
  assert.match(classpath, /kind="lib" path="lib\/api.jar"/);
  assert.match(classpath, /JavaSE-25/);
  const metadata = JSON.parse(fs.readFileSync(created.metadataPath, 'utf8'));
  assert.equal(metadata.format, 'directory');
  assert.deepEqual(metadata.sourceRoots, ['src/main/java']);
  assert.equal(reviewProjectSelection(f.root).available[0].model, 'eclipse');
  assert.equal(fs.readdirSync(f.root).some(name => name.startsWith('.rocketbrain-import-')), false);
});

test('file-based source import writes its selected format without replacing source files', async t => {
  const f = fixture(t, 'file');
  const plan = await prepareExistingSourcesProject(f.review, f.configuration, f.choices);
  const created = await createExistingSourcesProject(f.review, f.configuration, f.choices, plan.reviewId);
  assert.equal(created.status, 'created');
  assert.equal(created.metadataPath, path.join(f.root, 'Standalone.rbproject'));
  assert.equal(JSON.parse(fs.readFileSync(created.metadataPath, 'utf8')).format, 'file');
  assert.equal(fs.existsSync(path.join(f.root, '.rocketbrain')), false);
});

test('creation refuses changed libraries, metadata collisions and a separate output location', async t => {
  const changed = fixture(t);
  const planned = await prepareExistingSourcesProject(changed.review, changed.configuration, changed.choices);
  fs.writeFileSync(path.join(changed.root, 'lib', 'api.jar'), 'changed');
  const stale = await createExistingSourcesProject(changed.review, changed.configuration,
    changed.choices, planned.reviewId);
  assert.equal(stale.status, 'failed');
  assert.equal(stale.code, 'review-changed');
  assert.equal(fs.existsSync(path.join(changed.root, '.project')), false);

  const colliding = fixture(t);
  fs.writeFileSync(path.join(colliding.root, '.classpath'), 'original');
  const collision = await createExistingSourcesProject(colliding.review, colliding.configuration,
    colliding.choices, (await prepareExistingSourcesProject(colliding.review,
      colliding.configuration, colliding.choices)).reviewId);
  assert.equal(collision.status, 'failed');
  assert.equal(collision.code, 'metadata-exists');
  assert.equal(fs.readFileSync(path.join(colliding.root, '.classpath'), 'utf8'), 'original');
  assert.equal(fs.existsSync(path.join(colliding.root, '.project')), false);

  const other = fixture(t);
  fs.mkdirSync(path.join(other.root, 'elsewhere'));
  const alternate = reviewExistingSourcesConfiguration(other.review, { name: 'Standalone',
    location: path.join(other.root, 'elsewhere'), format: 'directory', sourceRoots: ['src/main/java'] });
  await assert.rejects(prepareExistingSourcesProject(other.review, alternate, other.choices),
    /reviewed source directory/);
  assert.equal(fs.existsSync(path.join(other.root, '.project')), false);
});

test('creation rejects an unavailable SDK, framework choice and a build model', async t => {
  const f = fixture(t);
  await assert.rejects(prepareExistingSourcesProject(f.review, f.configuration,
    { ...f.choices, frameworks: ['spring'] }), /framework support/);
  await assert.rejects(prepareExistingSourcesProject(f.review, f.configuration,
    { ...f.choices, sdk: { name: 'JavaSE-17', path: f.jdk } }), /SDK version changed/);
  const root = path.join(f.base, 'with-build');
  fs.mkdirSync(root);
  fs.mkdirSync(path.join(root, 'src/main/java'), { recursive: true });
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project/>');
  fs.writeFileSync(path.join(root, 'src/main/java/Example.java'), 'class Example {}');
  const review = reviewProjectSelection(root);
  const configuration = reviewExistingSourcesConfiguration(review, { name: 'WithBuild',
    location: root, format: 'directory', sourceRoots: ['src/main/java'] });
  await assert.rejects(prepareExistingSourcesProject(review, configuration,
    { ...f.choices, moduleName: 'WithBuild', libraries: [] }), /without a Maven/);
});
