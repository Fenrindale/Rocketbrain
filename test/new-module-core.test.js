'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { reviewNewModule, createNewModule } = require('../src/java/new-module-core');
const { verifiedModuleGraph } = require('../src/java/workbench-model');

async function fixture(t, files) {
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent, 'rb-new-module-'));
  t.after(async () => {
    const resolved = await fs.realpath(root);
    if (path.dirname(resolved) !== parent ||
        !path.basename(resolved).startsWith('rb-new-module-') ||
        (await fs.lstat(resolved)).isSymbolicLink()) throw Error('Unsafe fixture cleanup.');
    await fs.rm(resolved, { recursive: true, force: true });
  });
  for (const [relative, content] of Object.entries(files)) {
    const file = path.join(root, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content);
  }
  return root;
}

const maven = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<project xmlns="http://maven.apache.org/POM/4.0.0">',
  '  <modelVersion>4.0.0</modelVersion>',
  '  <groupId>dev.example</groupId>',
  '  <artifactId>parent</artifactId>',
  '  <version>1.0.0</version>',
  '  <packaging>pom</packaging>',
  '</project>',
  ''
].join('\n');

test('Maven New Module reviews parent change and creates a reactor member only after review', async t => {
  const root = await fixture(t, { 'pom.xml': maven });
  const input = { root, name: 'orders' };
  const review = await reviewNewModule(input);
  assert.equal(review.status, 'ready');
  assert.equal(review.model, 'maven');
  assert.match(review.changePreview, /<module>orders<\/module>/u);
  assert.equal((await createNewModule(input)).code, 'review-required');
  assert.equal(await fs.readFile(path.join(root, 'pom.xml'), 'utf8'), maven);
  const refreshed = [];
  const result = await createNewModule(input, { reviewId: review.reviewId,
    refresh: async plan => refreshed.push(plan) });
  assert.equal(result.status, 'created');
  assert.equal(result.refreshStatus, 'completed');
  assert.equal(refreshed[0].model, 'maven');
  assert.equal(refreshed[0].requiresBuildExecutionReview, true);
  assert.match(await fs.readFile(path.join(root, 'pom.xml'), 'utf8'), /<module>orders<\/module>/u);
  assert.match(await fs.readFile(path.join(root, 'orders', 'pom.xml'), 'utf8'),
    /<relativePath>\.\.\/pom\.xml<\/relativePath>/u);
  assert.ok((await fs.stat(path.join(root, 'orders', 'src', 'main', 'java'))).isDirectory());
  assert.deepEqual(verifiedModuleGraph(root, 'maven', [root])?.members, [path.join(root, 'orders')]);
});

test('Maven existing modules remain intact and a duplicate declaration is refused', async t => {
  const existing = maven.replace('  <packaging>pom</packaging>',
    '  <packaging>pom</packaging>\n  <modules>\n    <module>users</module>\n  </modules>');
  const userPom = maven.replace('  <groupId>dev.example</groupId>',
    '  <parent><groupId>dev.example</groupId><artifactId>parent</artifactId><version>1.0.0</version><relativePath>../pom.xml</relativePath></parent>')
    .replace('  <artifactId>parent</artifactId>\n  <version>1.0.0</version>\n  <packaging>pom</packaging>',
      '  <artifactId>users</artifactId>');
  const root = await fixture(t, { 'pom.xml': existing, 'users/pom.xml': userPom });
  const review = await reviewNewModule({ root, name: 'orders' });
  assert.equal(review.status, 'ready');
  const created = await createNewModule({ root, name: 'orders' }, { reviewId: review.reviewId });
  assert.equal(created.status, 'created');
  const updated = await fs.readFile(path.join(root, 'pom.xml'), 'utf8');
  assert.match(updated, /<module>users<\/module>\s*<module>orders<\/module>/u);
  assert.equal((await reviewNewModule({ root, name: 'orders' })).status, 'failed');
});

test('Maven rejects an incomplete existing reactor and invalidates review on member changes', async t => {
  const existing = maven.replace('  <packaging>pom</packaging>',
    '  <packaging>pom</packaging>\n  <modules>\n    <module>users</module>\n  </modules>');
  const root = await fixture(t, { 'pom.xml': existing });
  const input = { root, name: 'orders' };
  assert.equal((await reviewNewModule(input)).code, 'unsupported-parent');
  const userPom = maven.replace('  <groupId>dev.example</groupId>',
    '  <parent><groupId>dev.example</groupId><artifactId>parent</artifactId><version>1.0.0</version><relativePath>../pom.xml</relativePath></parent>')
    .replace('  <artifactId>parent</artifactId>\n  <version>1.0.0</version>\n  <packaging>pom</packaging>',
      '  <artifactId>users</artifactId>');
  await fs.mkdir(path.join(root, 'users'));
  await fs.writeFile(path.join(root, 'users', 'pom.xml'), userPom);
  const review = await reviewNewModule(input);
  assert.equal(review.status, 'ready');
  await fs.writeFile(path.join(root, 'users', 'pom.xml'), userPom.replace('users', 'accounts'));
  assert.equal((await createNewModule(input, { reviewId: review.reviewId })).code, 'review-required');
});

for (const dsl of ['groovy', 'kotlin']) {
  test('Gradle ' + dsl + ' New Module updates static settings and the observed module graph', async t => {
    const settings = dsl === 'kotlin' ? 'settings.gradle.kts' : 'settings.gradle';
    const build = dsl === 'kotlin' ? 'build.gradle.kts' : 'build.gradle';
    const root = await fixture(t, { [settings]: 'rootProject.name = "parent"\n',
      [build]: dsl === 'kotlin' ? 'plugins { java }\n' : "plugins { id 'java' }\n" });
    const input = { root, name: 'billing' }, review = await reviewNewModule(input);
    assert.equal(review.status, 'ready');
    const result = await createNewModule(input, { reviewId: review.reviewId });
    assert.equal(result.status, 'created');
    const updated = await fs.readFile(path.join(root, settings), 'utf8');
    assert.match(updated, dsl === 'kotlin' ? /include\(":billing"\)/u : /include ':billing'/u);
    assert.ok((await fs.stat(path.join(root, 'billing', build))).isFile());
    assert.deepEqual(verifiedModuleGraph(root, 'gradle', [root])?.members, [path.join(root, 'billing')]);
  });
}

test('a stale review and a precommit cancellation leave parent and target unchanged', async t => {
  const root = await fixture(t, { 'pom.xml': maven });
  const input = { root, name: 'orders' }, review = await reviewNewModule(input);
  await fs.writeFile(path.join(root, 'pom.xml'), maven.replace('1.0.0', '1.0.1'));
  const stale = await createNewModule(input, { reviewId: review.reviewId });
  assert.equal(stale.code, 'review-required');
  const current = await reviewNewModule(input), controller = new AbortController();
  const cancelled = await createNewModule(input, { reviewId: current.reviewId,
    signal: controller.signal, fs: { ...fs, writeFile: async (...args) => {
      await fs.writeFile(...args);
      if (path.basename(String(args[0])) === 'pom.xml' &&
          String(args[0]).includes('.orders.rocketbrain-module-')) controller.abort();
    } } });
  assert.equal(cancelled.status, 'cancelled');
  assert.equal((await fs.readdir(root)).filter(name => name.includes('rocketbrain')).length, 0);
  assert.equal(await fs.readFile(path.join(root, 'pom.xml'), 'utf8'),
    maven.replace('1.0.0', '1.0.1'));
});

test('failed parent replacement rolls back the child folder and preserves original bytes', async t => {
  const root = await fixture(t, { 'pom.xml': maven });
  const input = { root, name: 'orders' }, review = await reviewNewModule(input);
  const failed = await createNewModule(input, { reviewId: review.reviewId,
    fs: { ...fs, rename: async (source, destination) => {
      if (destination === path.join(root, 'pom.xml')) throw Error('injected-parent-rename');
      return fs.rename(source, destination);
    } } });
  assert.equal(failed.status, 'failed');
  assert.equal(await fs.readFile(path.join(root, 'pom.xml'), 'utf8'), maven);
  await assert.rejects(fs.stat(path.join(root, 'orders')), { code: 'ENOENT' });
  assert.deepEqual(await fs.readdir(root), ['pom.xml']);
});

test('cancellation after child staging restores the parent and removes only generated files', async t => {
  const root = await fixture(t, { 'pom.xml': maven });
  const input = { root, name: 'orders' }, review = await reviewNewModule(input);
  const controller = new AbortController();
  const result = await createNewModule(input, { reviewId: review.reviewId,
    signal: controller.signal, fs: { ...fs, rename: async (source, destination) => {
      await fs.rename(source, destination);
      if (destination === path.join(root, 'orders')) controller.abort();
    } } });
  assert.equal(result.status, 'cancelled');
  assert.equal(await fs.readFile(path.join(root, 'pom.xml'), 'utf8'), maven);
  assert.deepEqual(await fs.readdir(root), ['pom.xml']);
});

test('rollback leaves a child folder for manual recovery if another writer changed it', async t => {
  const root = await fixture(t, { 'pom.xml': maven });
  const input = { root, name: 'orders' }, review = await reviewNewModule(input);
  const controller = new AbortController();
  const result = await createNewModule(input, { reviewId: review.reviewId,
    signal: controller.signal, fs: { ...fs, rename: async (source, destination) => {
      await fs.rename(source, destination);
      if (destination === path.join(root, 'orders')) {
        await fs.writeFile(path.join(destination, 'README.md'), 'external file');
        controller.abort();
      }
    } } });
  assert.equal(result.status, 'recovery-required');
  assert.equal(result.code, 'rollback-failed');
  assert.equal(await fs.readFile(path.join(root, 'pom.xml'), 'utf8'), maven);
  assert.equal(await fs.readFile(path.join(root, 'orders', 'README.md'), 'utf8'), 'external file');
});

test('failed Java refresh keeps committed files and reports a retryable state', async t => {
  const root = await fixture(t, { 'pom.xml': maven });
  const input = { root, name: 'orders' }, review = await reviewNewModule(input);
  const result = await createNewModule(input, { reviewId: review.reviewId,
    refresh: async () => { throw Error('JDT unavailable'); } });
  assert.equal(result.status, 'created-refresh-required');
  assert.ok((await fs.stat(path.join(root, 'orders', 'pom.xml'))).isFile());
  assert.match(await fs.readFile(path.join(root, 'pom.xml'), 'utf8'), /<module>orders<\/module>/u);
});

test('changing the root Gradle build invalidates the settings review', async t => {
  const root = await fixture(t, { 'settings.gradle.kts': 'rootProject.name = "parent"\n',
    'build.gradle.kts': 'plugins { java }\n' });
  const input = { root, name: 'orders' }, review = await reviewNewModule(input);
  assert.equal(review.status, 'ready');
  await fs.appendFile(path.join(root, 'build.gradle.kts'), '\nrepositories { mavenCentral() }\n');
  assert.equal((await createNewModule(input, { reviewId: review.reviewId })).code, 'review-required');
  await assert.rejects(fs.stat(path.join(root, 'orders')), { code: 'ENOENT' });
});

test('an existing Maven member changed while staging prevents the parent commit', async t => {
  const parent = maven.replace('  <packaging>pom</packaging>',
    '  <packaging>pom</packaging>\n  <modules><module>users</module></modules>');
  const child = maven.replace('  <groupId>dev.example</groupId>',
    '  <parent><groupId>dev.example</groupId><artifactId>parent</artifactId><version>1.0.0</version><relativePath>../pom.xml</relativePath></parent>')
    .replace('  <artifactId>parent</artifactId>\n  <version>1.0.0</version>\n  <packaging>pom</packaging>',
      '  <artifactId>users</artifactId>');
  const root = await fixture(t, { 'pom.xml': parent, 'users/pom.xml': child });
  const input = { root, name: 'orders' }, review = await reviewNewModule(input);
  assert.equal(review.status, 'ready');
  const changed = child.replace('<artifactId>users</artifactId>',
    '<artifactId>users</artifactId>\n  <!-- concurrent edit -->');
  const result = await createNewModule(input, { reviewId: review.reviewId,
    fs: { ...fs, copyFile: async (...args) => {
      await fs.copyFile(...args);
      await fs.writeFile(path.join(root, 'users', 'pom.xml'), changed);
    } } });
  assert.equal(result.code, 'model-changed');
  assert.equal(await fs.readFile(path.join(root, 'pom.xml'), 'utf8'), parent);
  assert.equal(await fs.readFile(path.join(root, 'users', 'pom.xml'), 'utf8'), changed);
  await assert.rejects(fs.stat(path.join(root, 'orders')), { code: 'ENOENT' });
});

test('a Gradle root build changed while staging prevents the settings commit', async t => {
  const settings = 'rootProject.name = "parent"\n';
  const root = await fixture(t, { 'settings.gradle.kts': settings,
    'build.gradle.kts': 'plugins { java }\n' });
  const input = { root, name: 'orders' }, review = await reviewNewModule(input);
  assert.equal(review.status, 'ready');
  const result = await createNewModule(input, { reviewId: review.reviewId,
    fs: { ...fs, copyFile: async (...args) => {
      await fs.copyFile(...args);
      await fs.appendFile(path.join(root, 'build.gradle.kts'), '// concurrent edit\n');
    } } });
  assert.equal(result.code, 'model-changed');
  assert.equal(await fs.readFile(path.join(root, 'settings.gradle.kts'), 'utf8'), settings);
  await assert.rejects(fs.stat(path.join(root, 'orders')), { code: 'ENOENT' });
});

test('a declared Gradle child changed while staging prevents the settings commit', async t => {
  const settings = 'rootProject.name = "parent"\ninclude(":users")\n';
  const root = await fixture(t, { 'settings.gradle.kts': settings,
    'build.gradle.kts': 'plugins { java }\n', 'users/build.gradle.kts': 'plugins { java }\n' });
  const input = { root, name: 'orders' }, review = await reviewNewModule(input);
  assert.equal(review.status, 'ready');
  const result = await createNewModule(input, { reviewId: review.reviewId,
    fs: { ...fs, copyFile: async (...args) => {
      await fs.copyFile(...args);
      await fs.appendFile(path.join(root, 'users', 'build.gradle.kts'), '// concurrent edit\n');
    } } });
  assert.equal(result.code, 'model-changed');
  assert.equal(await fs.readFile(path.join(root, 'settings.gradle.kts'), 'utf8'), settings);
  await assert.rejects(fs.stat(path.join(root, 'orders')), { code: 'ENOENT' });
});

test('unsupported Maven and dynamic Gradle parents do not expose a creation review', async t => {
  const jar = await fixture(t, { 'pom.xml': maven.replace('<packaging>pom</packaging>',
    '<packaging>jar</packaging>') });
  assert.equal((await reviewNewModule({ root: jar, name: 'orders' })).code, 'unsupported-parent');
  const dynamic = await fixture(t, { 'settings.gradle.kts': 'rootProject.name = "x"\ninclude(findProperty("module"))\n',
    'build.gradle.kts': 'plugins { java }\n' });
  assert.equal((await reviewNewModule({ root: dynamic, name: 'orders' })).code, 'unsupported-parent');
  assert.equal((await reviewNewModule({ root: dynamic, name: '../escape' })).code, 'invalid-request');
});
