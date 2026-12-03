'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { sourceText, testSource, mountOwnedSpringUrl } = require('./ssh-maven-fixture');
const { artifacts: pins } = require('../fixtures/gradle-offline-mirror/artifacts.json');

const virtualBuild = '/gradle with space/build.gradle';
const settings = "rootProject.name = 'reviewed-gradle'\n";
const build = [
  "plugins { id 'java' }",
  "group = 'fixture.rocketbrain'",
  "version = '1.0'",
  "repositories { mavenCentral() }",
  "dependencies { testImplementation 'junit:junit:4.13.2' }",
  "java { toolchain { languageVersion = JavaLanguageVersion.of(25) } }",
  "test { useJUnit() }", ''
].join('\n');

const bundledMirror = path.resolve(__dirname, '../fixtures/gradle-offline-mirror');
function retryDelay(reply, attempt) {
  const header = reply.headers?.get('retry-after');
  const seconds = /^\d{1,5}$/.test(header || '') ? Number(header) * 1000 : NaN;
  const date = header && !Number.isFinite(seconds) ? Date.parse(header) - Date.now() : NaN;
  const requested = Number.isFinite(seconds) ? seconds : Number.isFinite(date) ? date : 4000 * (2 ** attempt);
  return Math.min(20000, Math.max(1000, requested));
}

async function loadFixtureArtifact(relative, cache, { request = fetch, sleep = delay } = {}) {
  if (cache) {
    const file = path.join(cache, relative);
    assert.ok((await fs.stat(file)).size <= 1024 * 1024, `Fixture artifact exceeds 1 MiB: ${relative}`);
    const bytes = await fs.readFile(file);
    assert.ok(bytes.length <= 1024 * 1024, `Fixture artifact exceeds 1 MiB: ${relative}`);
    return bytes;
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const reply = await request('https://repo.maven.apache.org/maven2/' + relative,
      { redirect: 'error', signal: AbortSignal.timeout(20000) });
    if (reply.status === 200) {
      const chunks = [];
      let size = 0;
      for await (const part of reply.body) {
        size += part.length;
        assert.ok(size <= 1024 * 1024);
        chunks.push(part);
      }
      return Buffer.concat(chunks);
    }
    const wait = retryDelay(reply, attempt);
    try { await reply.body?.cancel(); } catch { /* Preserve the HTTP status failure. */ }
    if (![429, 503].includes(reply.status) || attempt === 4) assert.equal(reply.status, 200);
    await sleep(wait);
  }
  throw Error('The reviewed Gradle fixture could not fetch its pinned artifact.');
}

async function stageGradle(fixture, configuration, cache, artifactOptions = {}) {
  const module = path.join(fixture.profile.root, 'gradle with space');
  const mainDir = path.join(module, 'src/main/java/fixture'), testDir = path.join(module, 'src/test/java/fixture');
  await fs.mkdir(mainDir, { recursive: true });
  await fs.mkdir(testDir, { recursive: true });
  const sourceFile = path.join(mainDir, 'Counter.java'), testFile = path.join(testDir, 'CounterTest.java');
  const buildFile = path.join(module, 'build.gradle'), settingsFile = path.join(module, 'settings.gradle');
  await fs.writeFile(buildFile, build);
  await fs.writeFile(settingsFile, settings);
  await fs.writeFile(sourceFile, sourceText);
  await fs.writeFile(testFile, testSource);
  const database = await mountOwnedSpringUrl(module, configuration);
  const repository = path.join(path.dirname(fixture.profile.root), 'reviewed-offline-mirror');
  for (const [relative, pin] of Object.entries(pins)) {
    const contents = await loadFixtureArtifact(relative, cache || bundledMirror, artifactOptions);
    assert.equal(createHash('sha256').update(contents).digest('hex'), pin);
    const endpoint = path.join(repository, relative);
    await fs.mkdir(path.dirname(endpoint), { recursive: true });
    await fs.writeFile(endpoint, contents, { flag: 'wx' });
  }
  return { virtualBuild, module, repository, buildFile, settingsFile, sourceFile, testFile, database };
}

module.exports = { stageGradle, loadFixtureArtifact, settings, build, virtualBuild };
