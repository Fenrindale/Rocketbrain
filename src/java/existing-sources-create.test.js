'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { reviewProjectSelection, reviewExistingSourcesConfiguration } = require('./project-import');
const { existingSourceLibraries, prepareExistingSourcesProject,
  inspectExistingIdeaMetadata, createExistingSourcesProject } = require('./existing-sources-create');
const { createFixtureSet } = require('../../scripts/create-public-import-fixtures');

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

test('public IntelliJ collision requires Yes and keeps a recoverable copy of .idea and .iml', async t => {
  const f = fixture(t), inputs = path.join(f.base, 'public-import-inputs');
  createFixtureSet(inputs);
  const root = path.join(inputs, 'existing-source-collision', 'reference', 'project');
  const plain = path.join(inputs, 'existing-source-plain', 'reference', 'project');
  const review = reviewProjectSelection(root);
  const configuration = reviewExistingSourcesConfiguration(review, {
    name: 'PublicSource', location: root, format: 'directory', sourceRoots: ['src/main/java']
  });
  const choices = { moduleName: 'PublicSource', libraries: [], sdk: f.choices.sdk, frameworks: [] };
  const before = Object.fromEntries(['.idea/misc.xml', '.idea/modules.xml', 'legacy.iml',
    'src/main/java/fixture/imports/Hello.java'].map(relative =>
    [relative, fs.readFileSync(path.join(root, relative))]));
  const metadata = inspectExistingIdeaMetadata(root);
  assert.deepEqual(metadata.paths, ['.idea', 'legacy.iml']);
  assert.deepEqual(inspectExistingIdeaMetadata(plain).paths, []);
  await assert.rejects(prepareExistingSourcesProject(review, configuration, choices),
    error => error.code === 'metadata-confirmation-required');
  const declined = await createExistingSourcesProject(review, configuration, choices, 'not-approved');
  assert.equal(declined.code, 'metadata-confirmation-required');
  assert.deepEqual(fs.readFileSync(path.join(root, 'legacy.iml')), before['legacy.iml']);
  assert.equal(fs.existsSync(path.join(root, '.project')), false);
  const accepted = { ...choices, replaceExistingMetadata: true,
    existingMetadataFingerprint: metadata.fingerprint };
  const fileConfiguration = reviewExistingSourcesConfiguration(review, {
    name: 'PublicSource', location: root, format: 'file', sourceRoots: ['src/main/java']
  });
  await assert.rejects(prepareExistingSourcesProject(review, fileConfiguration, accepted),
    error => error.code === 'metadata-format');
  const plan = await prepareExistingSourcesProject(review, configuration, accepted);
  const result = await createExistingSourcesProject(review, configuration, accepted, plan.reviewId);
  assert.equal(result.status, 'created');
  assert.match(fs.readFileSync(path.join(root, '.idea', 'misc.xml'), 'utf8'), /JavaSE-25/);
  assert.match(fs.readFileSync(path.join(root, '.idea', 'modules.xml'), 'utf8'), /PublicSource\.iml/);
  assert.match(fs.readFileSync(path.join(root, 'PublicSource.iml'), 'utf8'), /src\/main\/java/);
  assert.notDeepEqual(fs.readFileSync(path.join(root, '.idea', 'misc.xml')), before['.idea/misc.xml']);
  assert.equal(fs.existsSync(path.join(root, 'legacy.iml')), false);
  assert.ok(result.previousMetadataPath?.startsWith(root + path.sep));
  for (const relative of ['.idea/misc.xml', '.idea/modules.xml', 'legacy.iml']) {
    assert.deepEqual(fs.readFileSync(path.join(result.previousMetadataPath, relative)), before[relative]);
  }
  assert.deepEqual(fs.readFileSync(path.join(root,
    'src/main/java/fixture/imports/Hello.java')),
  before['src/main/java/fixture/imports/Hello.java']);
});

test('changed IntelliJ metadata and partial creation failures restore the original files', async t => {
  const f = fixture(t), inputs = path.join(f.base, 'public-import-inputs');
  createFixtureSet(inputs);
  const root = path.join(inputs, 'existing-source-collision', 'rocketbrain', 'project');
  const review = reviewProjectSelection(root);
  const configuration = reviewExistingSourcesConfiguration(review, {
    name: 'PublicSource', location: root, format: 'directory', sourceRoots: ['src/main/java']
  });
  const choices = { moduleName: 'PublicSource', libraries: [], sdk: f.choices.sdk, frameworks: [] };
  const metadata = inspectExistingIdeaMetadata(root);
  const stale = { ...choices, replaceExistingMetadata: true,
    existingMetadataFingerprint: metadata.fingerprint };
  fs.appendFileSync(path.join(root, '.idea', 'misc.xml'), '<!-- changed -->\n');
  await assert.rejects(prepareExistingSourcesProject(review, configuration, stale),
    error => error.code === 'review-changed');
  let current = { ...stale,
    existingMetadataFingerprint: inspectExistingIdeaMetadata(root).fingerprint };
  const original = fs.readFileSync(path.join(root, '.idea', 'misc.xml'));
  let plan = await prepareExistingSourcesProject(review, configuration, current);
  fs.appendFileSync(path.join(root, '.idea', 'modules.xml'), '<!-- changed after plan -->\n');
  const stalePlan = await createExistingSourcesProject(review, configuration, current, plan.reviewId);
  assert.equal(stalePlan.code, 'review-changed');
  assert.equal(fs.existsSync(path.join(root, '.project')), false);
  current = { ...current, existingMetadataFingerprint: inspectExistingIdeaMetadata(root).fingerprint };
  plan = await prepareExistingSourcesProject(review, configuration, current);
  const link = fs.linkSync;
  try {
    fs.linkSync = (source, target) => {
      if (target.endsWith('.classpath')) throw Object.assign(Error('injected link failure'), { code: 'EIO' });
      return link(source, target);
    };
    const failed = await createExistingSourcesProject(review, configuration, current, plan.reviewId);
    assert.equal(failed.status, 'failed');
    assert.equal(failed.code, 'EIO');
  } finally { fs.linkSync = link; }
  assert.deepEqual(fs.readFileSync(path.join(root, '.idea', 'misc.xml')), original);
  assert.equal(fs.existsSync(path.join(root, 'legacy.iml')), true);
  assert.equal(fs.existsSync(path.join(root, '.project')), false);
  assert.equal(fs.existsSync(path.join(root, '.rocketbrain')), false);
  assert.equal(fs.existsSync(path.join(root, 'PublicSource.iml')), false);
  assert.equal(fs.readdirSync(root).some(name => name.startsWith('.rocketbrain-import-')), false);

  const rename = fs.renameSync;
  try {
    fs.renameSync = (source, target) => {
      if (path.basename(target).startsWith('.rocketbrain-previous-')) {
        throw Object.assign(Error('injected backup commit failure'), { code: 'EIO' });
      }
      return rename(source, target);
    };
    const failed = await createExistingSourcesProject(review, configuration, current, plan.reviewId);
    assert.equal(failed.status, 'failed');
    assert.equal(failed.code, 'EIO');
  } finally { fs.renameSync = rename; }
  assert.deepEqual(fs.readFileSync(path.join(root, '.idea', 'misc.xml')), original);
  assert.equal(fs.existsSync(path.join(root, 'legacy.iml')), true);
  assert.equal(fs.existsSync(path.join(root, '.project')), false);
  assert.equal(fs.existsSync(path.join(root, '.rocketbrain')), false);
  assert.equal(fs.existsSync(path.join(root, 'PublicSource.iml')), false);
});

test('nested module .iml files require review and survive a failed or completed replacement', async t => {
  const f = fixture(t), root = path.join(f.base, 'nested-idea');
  for (const module of ['api', 'worker']) {
    const source = path.join(root, module, 'src', 'main', 'java');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, 'Example.java'), 'class Example {}\n');
  }
  const originals = new Map([
    ['api/legacy.iml', Buffer.from('original api module\n')],
    ['worker/Worker.iml', Buffer.from('original worker module\n')]
  ]);
  for (const [relative, bytes] of originals) fs.writeFileSync(path.join(root, relative), bytes);
  const review = reviewProjectSelection(root);
  const moduleRoots = review.sourceRoots.map(item => item.moduleRoot || '.');
  assert.deepEqual([...new Set(moduleRoots)], ['api', 'worker']);
  const metadata = inspectExistingIdeaMetadata(root, moduleRoots);
  assert.deepEqual(metadata.paths, ['api/legacy.iml', 'worker/Worker.iml']);
  const configuration = reviewExistingSourcesConfiguration(review, { name: 'Nested',
    location: root, format: 'directory', sourceRoots: review.sourceRoots.map(item => item.relative) });
  const choices = { moduleName: 'Unused', libraries: [], sdk: f.choices.sdk, frameworks: [],
    modules: [
      { root: 'api', name: 'Api', sourceRoots: ['api/src/main/java'], output: '.rocketbrain-out' },
      { root: 'worker', name: 'Worker', sourceRoots: ['worker/src/main/java'], output: '.rocketbrain-out' }
    ] };
  await assert.rejects(prepareExistingSourcesProject(review, configuration, choices),
    error => error.code === 'metadata-confirmation-required');
  const approved = { ...choices, replaceExistingMetadata: true,
    existingMetadataFingerprint: metadata.fingerprint };
  const plan = await prepareExistingSourcesProject(review, configuration, approved);
  const link = fs.linkSync;
  try {
    fs.linkSync = (source, target) => {
      if (target.endsWith(path.join('worker', '.classpath'))) {
        throw Object.assign(Error('injected nested metadata failure'), { code: 'EIO' });
      }
      return link(source, target);
    };
    const failed = await createExistingSourcesProject(review, configuration, approved, plan.reviewId);
    assert.equal(failed.code, 'EIO');
  } finally { fs.linkSync = link; }
  for (const [relative, bytes] of originals) {
    assert.deepEqual(fs.readFileSync(path.join(root, relative)), bytes);
  }
  assert.equal(fs.existsSync(path.join(root, '.idea')), false);
  assert.equal(fs.existsSync(path.join(root, 'api', 'Api.iml')), false);
  const created = await createExistingSourcesProject(review, configuration, approved, plan.reviewId);
  assert.equal(created.status, 'created');
  assert.match(fs.readFileSync(path.join(root, 'worker', 'Worker.iml'), 'utf8'), /NewModuleRootManager/);
  assert.equal(fs.existsSync(path.join(root, 'api', 'legacy.iml')), false);
  for (const [relative, bytes] of originals) {
    assert.deepEqual(fs.readFileSync(path.join(created.previousMetadataPath, relative)), bytes);
  }
});

test('unsafe or oversized IntelliJ metadata is rejected before creation', async t => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.root, '.idea'), 'not a directory');
  assert.throws(() => inspectExistingIdeaMetadata(f.root), error => error.code === 'metadata-unsafe');
  fs.unlinkSync(path.join(f.root, '.idea'));
  fs.mkdirSync(path.join(f.root, '.idea'));
  fs.writeFileSync(path.join(f.root, '.idea', 'large.xml'), 'x');
  fs.truncateSync(path.join(f.root, '.idea', 'large.xml'), 64 * 1024 * 1024 + 1);
  assert.throws(() => inspectExistingIdeaMetadata(f.root), error => error.code === 'metadata-limit');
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

test('selected Spring support is committed to the created source project and stale evidence is rejected', async t => {
  const f = fixture(t);
  const spring = path.join(f.root, 'src/main/java/SpringConfig.java');
  fs.writeFileSync(spring, 'import org.springframework.context.annotation.Configuration;\n' +
    '@Configuration public class SpringConfig {}\n');
  const review = reviewProjectSelection(f.root);
  const config = reviewExistingSourcesConfiguration(review, { name: 'Standalone',
    location: f.root, format: 'directory', sourceRoots: ['src/main/java'] });
  const choices = { ...f.choices, frameworks: ['spring'] };
  const plan = await prepareExistingSourcesProject(review, config, choices);
  assert.deepEqual(plan.frameworks, ['spring']);
  fs.appendFileSync(spring, '// changed after review\n');
  const stale = await createExistingSourcesProject(review, config, choices, plan.reviewId);
  assert.equal(stale.status, 'failed');
  assert.equal(stale.code, 'review-changed');
  assert.equal(fs.existsSync(path.join(f.root, '.project')), false);
  const current = await prepareExistingSourcesProject(review, config, choices);
  const created = await createExistingSourcesProject(review, config, choices, current.reviewId);
  assert.equal(created.status, 'created');
  assert.deepEqual(created.frameworks, ['spring']);
  const metadata = JSON.parse(fs.readFileSync(created.metadataPath, 'utf8'));
  assert.deepEqual(metadata.frameworks, ['spring']);
  assert.deepEqual(metadata.frameworkFiles, [
    { relative: 'src/main/java/SpringConfig.java', kind: 'spring-configuration-java' }
  ]);
  assert.equal(metadata.frameworkScanIncomplete, false);
});

test('NetBeans Ant sources can create reviewed Spring metadata without replacing Ant files', async t => {
  const f = fixture(t);
  fs.mkdirSync(path.join(f.root, '.nbproject'));
  const ant = '<project name="Standalone"><target name="compile"/></project>\n';
  fs.writeFileSync(path.join(f.root, 'build.xml'), ant);
  fs.writeFileSync(path.join(f.root, 'src/main/java/SpringConfig.java'),
    'import org.springframework.context.annotation.Configuration;\n' +
    '@Configuration public class SpringConfig {}\n');
  const review = reviewProjectSelection(f.root);
  assert.equal(review.netBeansAnt, true);
  const configuration = reviewExistingSourcesConfiguration(review, {
    name: 'Standalone', location: f.root, format: 'directory', sourceRoots: ['src/main/java']
  });
  const choices = { ...f.choices, frameworks: ['spring'] };
  const plan = await prepareExistingSourcesProject(review, configuration, choices);
  assert.deepEqual(plan.frameworks, ['spring']);
  const result = await createExistingSourcesProject(review, configuration, choices, plan.reviewId);
  assert.equal(result.status, 'created');
  assert.equal(fs.readFileSync(path.join(f.root, 'build.xml'), 'utf8'), ant);
  assert.equal(fs.existsSync(path.join(f.root, '.nbproject')), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(result.metadataPath, 'utf8')).frameworks, ['spring']);
});

test('unrelated Ant build file remains blocked from source project creation', async t => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.root, 'build.xml'), '<project name="Other"/>');
  const review = reviewProjectSelection(f.root);
  assert.equal(review.netBeansAnt, false);
  const configuration = reviewExistingSourcesConfiguration(review, {
    name: 'Standalone', location: f.root, format: 'directory', sourceRoots: ['src/main/java']
  });
  await assert.rejects(prepareExistingSourcesProject(review, configuration, f.choices),
    error => error.code === 'external-model');
  assert.equal(fs.existsSync(path.join(f.root, '.project')), false);
});

test('a plain Java file at the selected root remains a valid one-module source project', async t => {
  const f = fixture(t);
  const root = path.join(f.base, 'root-source');
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, 'Example.java'), 'class Example {}\n');
  const review = reviewProjectSelection(root);
  assert.deepEqual(review.sourceRoots, []);
  const config = reviewExistingSourcesConfiguration(review, { name: 'RootSource',
    location: root, format: 'directory', sourceRoots: ['.'] });
  const choices = { moduleName: 'RootSource', libraries: [], sdk: f.choices.sdk, frameworks: [] };
  const plan = await prepareExistingSourcesProject(review, config, choices);
  const created = await createExistingSourcesProject(review, config, choices, plan.reviewId);
  assert.equal(created.status, 'created');
  assert.match(fs.readFileSync(path.join(root, '.classpath'), 'utf8'), /kind="src" path=""/);
});

test('nested plain-source folders create separate JDT modules with owned roots and reviewed shared JARs', async t => {
  const f = fixture(t);
  const root = path.join(f.base, 'multi');
  for (const name of ['api', 'worker']) {
    const source = path.join(root, name, 'src/main/java');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, 'Example.java'), 'class Example {}\n');
  }
  fs.mkdirSync(path.join(root, 'lib'));
  fs.writeFileSync(path.join(root, 'lib', 'shared.jar'), Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  const review = reviewProjectSelection(root);
  assert.deepEqual(review.sourceRoots.map(item => [item.relative, item.moduleRoot]),
    [['api/src/main/java', 'api'], ['worker/src/main/java', 'worker']]);
  assert.deepEqual(existingSourceLibraries(review).map(item => item.relative), ['lib/shared.jar']);
  const configuration = reviewExistingSourcesConfiguration(review, { name: 'Multi',
    location: root, format: 'directory', sourceRoots: review.sourceRoots.map(item => item.relative) });
  const choices = { moduleName: 'Unused', libraries: ['lib/shared.jar'],
    sdk: f.choices.sdk, frameworks: [], modules: [
      { root: 'api', name: 'Api', sourceRoots: ['api/src/main/java'], output: 'target/classes' },
      { root: 'worker', name: 'Worker', sourceRoots: ['worker/src/main/java'],
        output: '.rocketbrain-out', dependsOn: ['api'] }
    ] };
  const plan = await prepareExistingSourcesProject(review, configuration, choices);
  assert.equal(plan.modules.length, 2);
  const unlinked = await prepareExistingSourcesProject(review, configuration, {
    ...choices, modules: [choices.modules[0], { ...choices.modules[1], dependsOn: [] }]
  });
  assert.notEqual(plan.reviewId, unlinked.reviewId);
  const created = await createExistingSourcesProject(review, configuration, choices, plan.reviewId);
  assert.equal(created.status, 'created');
  assert.equal(fs.existsSync(path.join(root, '.project')), false);
  for (const module of plan.modules) {
    assert.match(fs.readFileSync(path.join(root, module.root, '.project'), 'utf8'),
      new RegExp('<name>' + module.name + '</name>'));
    const classpath = fs.readFileSync(path.join(root, module.root, '.classpath'), 'utf8');
    assert.match(classpath, /kind="src" path="src\/main\/java"/);
    assert.match(classpath, /kind="lib"/);
    assert.ok(classpath.includes('kind="output" path="' + module.output + '"'));
  }
  assert.match(fs.readFileSync(path.join(root, 'worker', '.classpath'), 'utf8'),
    /kind="src" path="\/Api"/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'api', '.classpath'), 'utf8'),
    /kind="src" path="\/Worker"/);
  assert.match(fs.readFileSync(path.join(root, 'worker', '.project'), 'utf8'),
    /<project>Api<\/project>/);
  const metadata = JSON.parse(fs.readFileSync(created.metadataPath, 'utf8'));
  assert.equal(metadata.version, 2);
  assert.deepEqual(metadata.modules.map(item => item.name), ['Api', 'Worker']);
  assert.deepEqual(metadata.modules.map(item => item.dependsOn), [[], ['api']]);
  assert.equal(fs.readdirSync(root).some(name => name.startsWith('.rocketbrain-import-')), false);
});

test('multi-module review rejects duplicated roots and collision without touching other modules', async t => {
  const f = fixture(t);
  const root = path.join(f.base, 'multi-collision');
  for (const name of ['api', 'worker']) {
    const source = path.join(root, name, 'src/main/java');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, 'Example.java'), 'class Example {}\n');
  }
  const review = reviewProjectSelection(root);
  const config = reviewExistingSourcesConfiguration(review, { name: 'Multi',
    location: root, format: 'directory', sourceRoots: review.sourceRoots.map(item => item.relative) });
  const modules = [
    { root: 'api', name: 'Api', sourceRoots: ['api/src/main/java'], output: '.rocketbrain-out' },
    { root: 'worker', name: 'Worker', sourceRoots: ['worker/src/main/java'], output: '.rocketbrain-out' }
  ];
  const choices = { moduleName: 'Unused', libraries: [], sdk: f.choices.sdk, frameworks: [], modules };
  for (const dependsOn of [['api'], ['missing'], ['worker', 'worker']]) {
    await assert.rejects(prepareExistingSourcesProject(review, config,
      { ...choices, modules: [{ ...modules[0], dependsOn }, modules[1]] }), /dependenc|reviewed project/i);
  }
  await assert.rejects(prepareExistingSourcesProject(review, config,
    { ...choices, modules: [{ ...modules[0], dependsOn: ['worker'] },
      { ...modules[1], dependsOn: ['api'] }] }), /cycle/);
  assert.equal(fs.existsSync(path.join(root, 'api', '.classpath')), false);
  await assert.rejects(prepareExistingSourcesProject(review, config,
    { ...choices, modules: [modules[0], { ...modules[1], name: 'Api' }] }), /unique/);
  await assert.rejects(prepareExistingSourcesProject(review, config,
    { ...choices, modules: [modules[0], { ...modules[1], root: '../outside' }] }), /reviewed source tree/);
  const plan = await prepareExistingSourcesProject(review, config, choices);
  fs.writeFileSync(path.join(root, 'worker', '.classpath'), 'original');
  const result = await createExistingSourcesProject(review, config, choices, plan.reviewId);
  assert.equal(result.status, 'failed');
  assert.equal(result.code, 'metadata-exists');
  assert.equal(fs.readFileSync(path.join(root, 'worker', '.classpath'), 'utf8'), 'original');
  assert.equal(fs.existsSync(path.join(root, 'api', '.project')), false);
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

test('creation rejects an unavailable SDK, undetected framework choice and a build model', async t => {
  const f = fixture(t);
  await assert.rejects(prepareExistingSourcesProject(f.review, f.configuration,
    { ...f.choices, frameworks: ['spring'] }), /no longer detected/);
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
