'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const proofLabels = { I004: 'Java Maven rebuild → Ctrl+Shift+F9', I019: 'Java Maven build → Ctrl+F9' };
const picker = page => page.locator('.quick-input-widget:visible').first();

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

async function exerciseMavenBuild(page, step, project) {
  await openSqlFixture(page, 'App.java');
  await placeCursor(page, 'greeter.greet', 1);
  const output = path.join(project, 'target', 'classes', 'dev', 'rocketbrain', 'App.class');
  const stale = path.join(project, 'target', 'rocketbrain-owned-stale-output.txt');
  const compilerInputs = path.join(project, 'target', 'maven-status', 'maven-compiler-plugin', 'compile', 'default-compile', 'inputFiles.lst');
  const hasSource = bytes => /[\\/]App[.]java(?:\r?\n|$)/u.test(bytes.toString('utf8'));
  const classFile = bytes => bytes.length > 16 && bytes.readUInt32BE(0) === 0xcafebabe;
  assert.equal(fs.existsSync(compilerInputs), false, 'The project must start without a Maven compiler stamp.');
  async function chooseProject(shortcut) {
    await placeCursor(page, 'greeter.greet', 1);
    await page.keyboard.press(shortcut);
    await picker(page).getByText('Java Projects · Select project', { exact: true }).first().waitFor({ timeout: 15000 });
    await picker(page).locator('.monaco-list-row:visible').filter({ hasText: /maven/i }).first().click({ timeout: 15000 });
    await picker(page).waitFor({ state: 'hidden', timeout: 10000 });
  }
  await chooseProject('Control+F9');
  await waitForFile(compilerInputs, hasSource);
  await waitForFile(output, classFile);
  step(proofLabels.I019, 'Compiled the selected owned Maven project and verified the fresh JVM bytecode.');
  await delay(850);
  fs.writeFileSync(stale, 'owned output for the clean proof', { flag: 'wx' });
  await chooseProject('Control+Shift+F9');
  await waitForFile(compilerInputs, bytes => !fs.existsSync(stale) && hasSource(bytes));
  await waitForFile(output, classFile);
  step(proofLabels.I004, 'Removed an owned target artifact with Maven clean and rebuilt valid Java bytecode from source.');
}

module.exports = { seedMavenBuild, exerciseMavenBuild, proofLabels };
