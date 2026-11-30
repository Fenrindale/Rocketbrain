'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const proofLabels = { I004: 'Java Maven rebuild → Ctrl+Shift+F9', I019: 'Java Maven build → Ctrl+F9' };
const picker = page => page.locator('.quick-input-widget:visible').first();
const probeClass = 'NativeRebuildProof';
const probeMarker = 'rocketbrain_i004_owned_test_compilation';
const probeRelativePath = path.join('src', 'test', 'java', 'dev', 'rocketbrain', probeClass + '.java');

function seedRebuildTestSource(project) {
  const file = path.join(project, probeRelativePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, [
    'package dev.rocketbrain;',
    'final class ' + probeClass + ' {',
    '    static String witness() { return "' + probeMarker + '"; }',
    '}', ''
  ].join('\n'), { flag: 'wx' });
}

function seedMavenBuild(project, mavenHome, cacheRoot) {
  const home = fs.realpathSync(mavenHome);
  const cache = fs.realpathSync(cacheRoot);
  assert.ok(fs.statSync(path.join(home, 'bin', 'm2.conf')).isFile());
  assert.ok(fs.statSync(path.join(cache, 'repository')).isDirectory());
  assert.ok(fs.statSync(path.join(cache, 'settings.xml')).isFile());
  assert.ok(!/[\r\n]/u.test(cache));
  const folder = path.join(project, '.mvn');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'maven.config'), ['--offline', '--settings', path.join(cache, 'settings.xml'),
    '-Dmaven.repo.local=' + path.join(cache, 'repository'), ''].join('\n'), { flag: 'wx' });
  seedRebuildTestSource(project);
  return { 'rocketbrain.java.mavenHome': home };
}

async function waitForFile(file, validate, timeout = 45000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { if (validate(fs.readFileSync(file))) return; }
    catch (error) { if (error.code !== 'ENOENT' && error.code !== 'EBUSY') throw error; }
    await delay(150);
  }
  throw Error('Maven did not produce fresh output at ' + path.basename(file) + '.');
}

async function waitForMavenOutcome(witnessRoot, target, timeout = 60000) {
  const end = Date.now() + timeout;
  const file = path.join(witnessRoot, 'java-build-events.jsonl');
  const attempts = new Map();
  while (Date.now() < end) {
    const events = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').slice(0, -1) : [];
    for (const row of events) {
      const event = JSON.parse(row);
      if (event.target !== target) continue;
      const stages = attempts.get(event.id) ?? new Map();
      stages.set(event.stage, event);
      attempts.set(event.id, stages);
    }
    if (attempts.size > 1) throw Error('More than one native Maven ' + target + ' task was observed.');
    const stages = attempts.values().next().value;
    if (stages?.has('process-end') && stages.get('process-end').exitCode !== 0) {
      throw Error('The native Maven ' + target + ' process exited with code ' + stages.get('process-end').exitCode + '.');
    }
    if (stages?.has('workbench-busy')) throw Error('The Java workbench stayed busy after the native Maven task ended.');
    if (['start', 'process-end', 'end', 'workbench-idle'].every(stage => stages?.has(stage))) return;
    await delay(120);
  }
  const stages = [...(attempts.values().next().value?.keys() ?? [])].join(', ');
  throw Error('Maven ' + target + ' did not report a completed native task. Observed ' + (stages || 'no events') + '.');
}

async function chooseProject(page, project, shortcut) {
  await openSqlFixture(page, 'App.java');
  await placeCursor(page, 'greeter.greet', 1);
  await page.keyboard.press(shortcut);
  await picker(page).getByText('Java Projects · Select project', { exact: true }).first().waitFor({ timeout: 15000 });
  const label = path.basename(project).replace(/[.*+?^$\{\}()|[\]\\]/gu, '\\$&');
  const row = picker(page).locator('.monaco-list-row:visible').filter({
    has: page.locator('.label-name').filter({ hasText: new RegExp('^' + label + '$', 'u') })
  });
  await row.click({ timeout: 15000 });
  await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
}

const targetDir = project => path.join(project, 'target');
const compilerInputs = (project, phase) => path.join(targetDir(project), 'maven-status',
  'maven-compiler-plugin', phase, 'default-' + phase, 'inputFiles.lst');
const appOutput = project => path.join(targetDir(project), 'classes', 'dev', 'rocketbrain', 'App.class');
const hasMainSource = bytes => /[\\/]App[.]java(?:\r?\n|$)/u.test(bytes.toString('utf8'));
const classFile = bytes => bytes.length > 16 && bytes.readUInt32BE(0) === 0xcafebabe;

async function exerciseMavenCompile(page, step, project, witnessRoot) {
  assert.equal(fs.existsSync(compilerInputs(project, 'compile')), false, 'The project must start without a Maven compiler stamp.');
  await chooseProject(page, project, 'Control+F9');
  await waitForMavenOutcome(witnessRoot, 'compile');
  await waitForFile(compilerInputs(project, 'compile'), hasMainSource);
  await waitForFile(appOutput(project), classFile);
  step(proofLabels.I019, 'The selected Maven compile task exited successfully, released the Java workbench and produced fresh JVM bytecode.');
}

function seedStaleBuildOutput(project) {
  const target = targetDir(project);
  fs.mkdirSync(target, { recursive: true });
  const stale = path.join(target, 'rocketbrain-owned-stale-output.txt');
  fs.writeFileSync(stale, 'owned output for the clean proof', { flag: 'wx' });
  return stale;
}

async function assertMavenRebuildOutputs(project, stale) {
  assert.equal(fs.existsSync(stale), false, 'Maven clean did not remove the owned stale output marker.');
  await waitForFile(compilerInputs(project, 'compile'), hasMainSource);
  await waitForFile(appOutput(project), classFile);
  await waitForFile(compilerInputs(project, 'testCompile'), bytes =>
    bytes.toString('utf8').split(/\r?\n/u).some(file => path.basename(file) === probeClass + '.java'));
  const probe = path.join(targetDir(project), 'test-classes', 'dev', 'rocketbrain', probeClass + '.class');
  await waitForFile(probe, bytes => classFile(bytes) && bytes.includes(Buffer.from(probeMarker)));
}

async function exerciseMavenRebuild(page, step, project, witnessRoot) {
  assert.equal(fs.existsSync(compilerInputs(project, 'testCompile')), false, 'Start without a Maven test compilation stamp.');
  const stale = seedStaleBuildOutput(project);
  await chooseProject(page, project, 'Control+Shift+F9');
  await waitForMavenOutcome(witnessRoot, 'rebuild');
  await assertMavenRebuildOutputs(project, stale);
  step(proofLabels.I004, 'The native Maven clean test-compile task exited successfully, removed the owned stale artifact and rebuilt production and test JVM bytecode.');
}

async function exerciseMavenBuild(page, step, project, { witnessRoot, selection } = {}) {
  assert.ok(typeof witnessRoot === 'string' && path.isAbsolute(witnessRoot), 'Provide the owned native task event directory.');
  assert.ok(!selection || Object.hasOwn(proofLabels, selection), 'Choose I004 or I019 for an independent build witness.');
  if (!selection || selection === 'I019') await exerciseMavenCompile(page, step, project, witnessRoot);
  if (!selection || selection === 'I004') await exerciseMavenRebuild(page, step, project, witnessRoot);
}

module.exports = { seedMavenBuild, exerciseMavenBuild, proofLabels, seedStaleBuildOutput, assertMavenRebuildOutputs };
