'use strict';

// Opt-in private Enterprise check. The existing checkout supplies only an
// authenticated remote. No URL, credential, path or private source is printed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { runGitClone } = require('../src/git/clone-core');
const { reviewProjectSelection } = require('../src/java/project-import');
const { discoverDesktopJdk, inspectDesktopRuntime } = require('../src/java/desktop-runtime');

const sourcePointer = process.env.RB_ENTERPRISE_LIVE_CLONE_SOURCE;
const fixtureRootPointer = process.env.RB_ENTERPRISE_PRIVATE_FIXTURES_ROOT;

function git(args) {
  const result = spawnSync('git', args, { encoding: 'utf8', windowsHide: true,
    timeout: 30000, maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } });
  if (result.status !== 0) throw Error('git-metadata-unavailable');
  return result.stdout.trim();
}

function runVerifiedTest(file, addedEnv, timeout) {
  const env = { ...process.env, ...addedEnv };
  for (const key of Object.keys(env)) {
    if (key.startsWith('NODE_TEST_')) delete env[key];
  }
  const result = spawnSync(process.execPath,
    ['--test', '--test-reporter=tap', path.join(__dirname, file)], {
      cwd: path.join(__dirname, '..'), encoding: 'utf8', windowsHide: true,
      timeout, maxBuffer: 4 * 1024 * 1024, env
    });
  if (result.status !== 0) throw Error('child-test-failed');
  const output = `${result.stdout}\n${result.stderr}`;
  const pass = /^# pass (\d+)\s*$/m.exec(output);
  const skipped = /^# skipped? (\d+)\s*$/m.exec(output);
  if (Number(pass?.[1]) !== 1 || Number(skipped?.[1]) !== 0) {
    throw Error('child-test-not-run');
  }
  return output;
}

test('private Enterprise remote clones and keeps Java import continuation observable', {
  skip: (!sourcePointer || !fixtureRootPointer) &&
    'Set the existing checkout and its private fixture root.',
  timeout: 420000
}, async t => {
  let stage = 'fixture';
  let destination;
  try {
    const root = fs.realpathSync.native(fixtureRootPointer);
    const source = fs.realpathSync.native(sourcePointer);
    assert.ok(path.dirname(source).toLowerCase() === root.toLowerCase(), 'fixture-boundary');
    assert.ok(fs.statSync(source).isDirectory() && fs.existsSync(path.join(source, '.git')),
      'fixture-checkout-required');
    const remote = git(['-C', source, 'remote', 'get-url', 'origin']);
    const parsed = new URL(remote);
    assert.ok(parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
      /(?:^|\.)ghe\.com$/i.test(parsed.hostname), 'ghe-cloud-remote-required');
    const server = parsed.origin;
    assert.ok(git(['-C', source, 'ls-remote', '--exit-code', 'origin', 'HEAD']),
      'remote-head-required');
    const free = fs.statfsSync(root);
    assert.ok(free.bavail * free.bsize > 10 * 1024 ** 3, 'insufficient-free-space');
    const name = 'rb134-ghe-headless-' + randomBytes(5).toString('hex');
    destination = path.join(root, name);
    t.after(() => {
      if (!destination || !fs.existsSync(destination)) return;
      const resolved = fs.realpathSync.native(destination);
      const parent = fs.realpathSync.native(path.dirname(resolved));
      if (parent.toLowerCase() !== root.toLowerCase() ||
          !/^rb134-ghe-headless-[a-f0-9]{10}$/.test(path.basename(resolved)) ||
          fs.lstatSync(destination).isSymbolicLink()) throw Error('cleanup-boundary');
      fs.rmSync(destination, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
    });
    stage = 'clone';
    const cloned = await runGitClone({ provider: 'githubEnterprise', server, url: remote,
      destination, shallow: true, depth: 1, recurseSubmodules: false }, {
      signal: AbortSignal.timeout(90000),
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never',
        GIT_HTTP_LOW_SPEED_LIMIT: '1', GIT_HTTP_LOW_SPEED_TIME: '20' }
    });
    if (cloned.status !== 'cloned') {
      const code = /^[a-z-]{1,64}$/.test(cloned.code || '') ? cloned.code : 'unknown';
      throw Error(`clone-${code}`);
    }
    assert.ok(fs.existsSync(path.join(destination, '.git')), 'clone-git-required');
    const remoteHead = git(['-C', source, 'ls-remote', '--exit-code', 'origin', 'HEAD']).split(/\s+/)[0];
    assert.equal(git(['-C', destination, 'rev-parse', 'HEAD']), remoteHead,
      'remote-head-mismatch');
    stage = 'java-review';
    const review = reviewProjectSelection(destination);
    const gradle = review.available.find(model => model.model === 'gradle');
    assert.ok(gradle, 'gradle-model-required');
    const trackedJava = git(['-C', destination, 'ls-files', '*.java'])
      .split(/\r?\n/).filter(Boolean).length;
    assert.ok(trackedJava > 100, 'large-java-project-required');
    const reviewedMembers = gradle.moduleReview?.members.length || 0;
    assert.ok(reviewedMembers > 1, 'multi-module-review-required');
    stage = 'java-continuation';
    runVerifiedTest('enterprise-clone-import-existing-fixture.integration.test.js',
      { RB_ENTERPRISE_GRADLE_FIXTURE: destination }, 60000);
    let jdtSourceIndex = 'not-run';
    if (process.env.RB_ENTERPRISE_LIVE_JDT === '1') {
      stage = 'jdt-source-index';
      const engine = path.join(process.env.APPDATA || '', 'Rocketbrain', 'User',
        'globalStorage', 'rocketbrain-local.rocketbrain', 'java-engine');
      const jdk = discoverDesktopJdk(engine);
      const runtime = inspectDesktopRuntime({ get: () => '' }, engine, () => jdk);
      assert.ok(jdk && runtime.serverPath, 'managed-jdt-required');
      const temp = fs.realpathSync.native(os.tmpdir());
      const config = path.join(temp, 'rb134-jdt-config-' + randomBytes(5).toString('hex') + '.json');
      fs.writeFileSync(config, JSON.stringify({ javaHome: jdk.path,
        serverPath: runtime.serverPath }), { mode: 0o600 });
      t.after(() => {
        if (path.dirname(config) !== temp ||
            !/^rb134-jdt-config-[a-f0-9]{10}\.json$/.test(path.basename(config))) {
          throw Error('config-cleanup-boundary');
        }
        if (fs.existsSync(config)) fs.unlinkSync(config);
      });
      runVerifiedTest('enterprise-gradle-shadow-jdt.integration.test.js',
        { RB_ENTERPRISE_GRADLE_FIXTURE: destination,
          RB_EXISTING_SOURCES_JDT_CONFIG: config }, 180000);
      jdtSourceIndex = 'passed';
    }
    let fullGradleImport = 'not-run';
    let observedProjects = null, observedSourceRoots = null, jdtDefinitions = null;
    if (process.env.RB_ENTERPRISE_LIVE_FULL_GRADLE === '1') {
      stage = 'full-gradle-jdt';
      const temp = fs.realpathSync.native(os.tmpdir());
      const free = fs.statfsSync(temp);
      assert.ok(free.bavail * free.bsize > 3 * 1024 ** 3, 'insufficient-temp-space');
      const pointer = path.join(temp, 'rb134-private-pointer-' + randomBytes(5).toString('hex') + '.txt');
      fs.writeFileSync(pointer, destination, { mode: 0o600 });
      t.after(() => {
        if (path.dirname(pointer) !== temp ||
            !/^rb134-private-pointer-[a-f0-9]{10}\.txt$/.test(path.basename(pointer))) {
          throw Error('pointer-cleanup-boundary');
        }
        if (fs.existsSync(pointer)) fs.unlinkSync(pointer);
      });
      const output = runVerifiedTest('java-enterprise-project.manual.integration.test.js',
        { ROCKETBRAIN_PRIVATE_JAVA_FIXTURE_POINTER: pointer }, 300000);
      const match = output.replaceAll('\\"', '"')
        .match(/\{"model":"gradle","observedProjects":\d+[^\r\n]*\}/);
      if (match) {
        const observed = JSON.parse(match[0]);
        observedProjects = observed.observedProjects;
        observedSourceRoots = observed.observedSourceRoots;
        jdtDefinitions = observed.jdtMethodDefinitions;
      }
      fullGradleImport = 'passed';
    }
    console.log(JSON.stringify({ clone: 'completed', shallow: true, submodules: false,
      remoteHeadMatched: true, trackedJava, reviewedMembers,
      javaContinuation: 'passed-with-mocked-JDT', jdtSourceIndex, fullGradleImport,
      observedProjects, observedSourceRoots, jdtDefinitions,
      temporaryCloneRemovedAfterTest: true }));
  } catch (error) {
    const code = /^[a-z-]{1,64}$/.test(String(error?.message || '')) ? error.message : 'check-failed';
    throw Error(`Enterprise headless check failed at ${stage} (${code}).`);
  }
});
