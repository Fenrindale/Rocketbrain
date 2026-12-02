'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const { reviewNewProject, createNewProject, normalizeNewProject } = require('./new-project-core');

async function sandbox(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-new-project-test-'));
  t.after(async () => {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^rocketbrain-new-project-test-/);
    await fs.rm(root, { recursive: true, force: true });
  });
  const jdkHome = path.join(root, 'fake-jdk');
  await fs.mkdir(path.join(jdkHome, 'bin'), { recursive: true });
  const suffix = process.platform === 'win32' ? '.exe' : '';
  await Promise.all(['java', 'javac'].map(name => fs.writeFile(path.join(jdkHome, 'bin', name + suffix), 'test')));
  await fs.writeFile(path.join(jdkHome, 'release'), 'JAVA_VERSION="25.0.5"\n');
  return { root, jdkHome };
}

function request(root, jdkHome, overrides = {}) {
  return { kind: 'language', language: 'java', buildSystem: 'maven', name: 'Demo',
    location: path.join(root, 'Demo'), groupId: 'org.example', artifactId: 'demo',
    jdkHome, javaVersion: 25, addSampleCode: true, createGitRepository: false, ...overrides };
}

test('a reviewed Java Maven project is created with matching source package and Git repository', async t => {
  const { root, jdkHome } = await sandbox(t);
  const input = request(root, jdkHome, { createGitRepository: true });
  const review = await reviewNewProject(input);
  assert.equal(review.status, 'ready');
  assert.equal(review.model, 'maven');
  assert.deepEqual(review.files.map(file => file.path).sort(),
    ['.gitignore', 'pom.xml', 'src/main/java/org/example/Main.java']);
  const result = await createNewProject(input, { reviewId: review.reviewId });
  assert.equal(result.status, 'created');
  assert.equal(result.gitInitialized, true);
  const pom = await fs.readFile(path.join(result.location, 'pom.xml'), 'utf8');
  assert.match(pom, /<groupId>org\.example<\/groupId>/);
  assert.match(pom, /<maven\.compiler\.release>25<\/maven\.compiler\.release>/);
  const main = await fs.readFile(path.join(result.location, 'src/main/java/org/example/Main.java'), 'utf8');
  assert.match(main, /package org\.example;/);
  assert.match(main, /public static void main/);
  const git = spawnSync('git', ['-C', result.location, 'rev-parse', '--is-inside-work-tree'],
    { encoding: 'utf8', windowsHide: true });
  assert.equal(git.status, 0);
  assert.equal(git.stdout.trim(), 'true');
  assert.deepEqual((await fs.readdir(root)).filter(name => name.includes('.rocketbrain-new-')), []);
});

test('the empty project has no SDK or build model and always includes gitignore', async t => {
  const { root } = await sandbox(t);
  const input = { kind: 'empty', name: 'Scratch', location: path.join(root, 'Scratch'),
    createGitRepository: false };
  const review = await reviewNewProject(input);
  assert.equal(review.status, 'ready');
  assert.equal(review.model, 'empty');
  const result = await createNewProject(input, { reviewId: review.reviewId });
  assert.equal(result.status, 'created');
  assert.deepEqual(await fs.readdir(result.location), ['.gitignore']);
});

test('Kotlin Maven and both Gradle build scripts use the selected language and JDK', async t => {
  const { root, jdkHome } = await sandbox(t);
  for (const [system, dsl] of [['maven', undefined], ['gradle', 'groovy'], ['gradle', 'kotlin']]) {
    const name = `${system}-${dsl || 'kotlin'}`;
    const input = request(root, jdkHome, { name, location: path.join(root, name), language: 'kotlin',
      buildSystem: system, gradleDsl: dsl, kotlinVersion: '2.4.21' });
    const review = await reviewNewProject(input);
    assert.equal(review.status, 'ready');
    assert.equal((await createNewProject(input, { reviewId: review.reviewId })).status, 'created');
    const source = await fs.readFile(path.join(root, name, 'src/main/kotlin/org/example/Main.kt'), 'utf8');
    assert.match(source, /package org\.example/);
    assert.match(source, /fun main\(\)/);
    const build = await fs.readFile(path.join(root, name, system === 'maven' ? 'pom.xml' :
      dsl === 'groovy' ? 'build.gradle' : 'build.gradle.kts'), 'utf8');
    assert.match(build, /2\.4\.21/);
    assert.match(build, system === 'maven' ? /<kotlin\.compiler\.jvmTarget>25/ : /jvmToolchain\(25\)/);
    if (system === 'gradle') assert.equal(review.requiresGradleWrapper, true);
  }
});

test('native Java source project can omit sample code without creating a build script', async t => {
  const { root, jdkHome } = await sandbox(t);
  const input = request(root, jdkHome, { buildSystem: 'intellij', addSampleCode: false });
  const review = await reviewNewProject(input);
  assert.equal(review.model, 'sources');
  const result = await createNewProject(input, { reviewId: review.reviewId });
  assert.equal(result.status, 'created');
  assert.deepEqual((await fs.readdir(result.location)).sort(), ['.gitignore', 'src']);
});

test('review changes, target collisions, and invalid JDK are rejected without changing existing files', async t => {
  const { root, jdkHome } = await sandbox(t);
  const input = request(root, jdkHome);
  const review = await reviewNewProject(input);
  assert.equal((await createNewProject({ ...input, artifactId: 'changed' }, { reviewId: review.reviewId })).code,
    'review-required');
  const target = path.join(root, 'Demo');
  await fs.mkdir(target);
  await fs.writeFile(path.join(target, 'sentinel'), 'keep');
  assert.equal((await createNewProject(input, { reviewId: review.reviewId })).code, 'destination-exists');
  assert.equal(await fs.readFile(path.join(target, 'sentinel'), 'utf8'), 'keep');
  assert.deepEqual((await fs.readdir(root)).filter(name => name.includes('.rocketbrain-new-')), []);
  assert.equal((await reviewNewProject({ ...input, location: path.join(root, 'Another'),
    jdkHome: path.join(root, 'missing') })).code, 'invalid-request');
});

test('cancellation during writes and Git failure remove staging without publishing target', async t => {
  const { root, jdkHome } = await sandbox(t);
  const input = request(root, jdkHome);
  const review = await reviewNewProject(input);
  const controller = new AbortController();
  const cancelled = await createNewProject(input, { reviewId: review.reviewId, signal: controller.signal,
    onProgress: () => controller.abort() });
  assert.equal(cancelled.status, 'cancelled');
  await assert.rejects(fs.stat(input.location), { code: 'ENOENT' });
  assert.deepEqual((await fs.readdir(root)).filter(name => name.includes('.rocketbrain-new-')), []);
  const gitInput = { ...input, createGitRepository: true };
  const gitReview = await reviewNewProject(gitInput);
  const failed = await createNewProject(gitInput, { reviewId: gitReview.reviewId,
    gitPath: path.join(root, 'missing-git') });
  assert.equal(failed.code, 'git-failed');
  await assert.rejects(fs.stat(input.location), { code: 'ENOENT' });
  assert.deepEqual((await fs.readdir(root)).filter(name => name.includes('.rocketbrain-new-')), []);
});

test('names, paths and unsafe build coordinates are rejected before file creation', async t => {
  const { root, jdkHome } = await sandbox(t);
  const invalid = [
    request(root, jdkHome, { name: 'CON' }),
    request(root, jdkHome, { location: path.parse(root).root }),
    request(root, jdkHome, { groupId: 'org.example; rm -rf' }),
    request(root, jdkHome, { artifactId: '../escape' }),
    request(root, jdkHome, { javaVersion: 21 }),
    request(root, jdkHome, { jdkHome: path.join(root, 'missing') })
  ];
  for (const item of invalid) assert.equal((await reviewNewProject(item)).status, 'failed');
  assert.throws(() => normalizeNewProject(request(root, jdkHome, { name: '..' })));
});
