'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { openSqlFixture, placeCursor } = require('./desktop-native-declaration-usage.cjs');

const probeName = 'BackgroundTaskCancellationProbe';
const startedFile = 'spring-context-ready.txt';
const proofLabels = {
  I156: 'Java background Java test → Ctrl+Shift+F2',
  D148: 'Database background streaming import → Ctrl+Shift+F2'
};

function seedSpringBackgroundProbe(workspace, { springProject, runtimePath }) {
  const probe = path.join(fs.realpathSync(workspace), 'background-cancellation-probe');
  fs.mkdirSync(probe);
  const source = path.join(probe, 'source', 'fixture', 'boot');
  const classes = path.join(probe, 'classes');
  fs.mkdirSync(source, { recursive: true });
  fs.mkdirSync(classes);
  const java = JSON.parse(fs.readFileSync(runtimePath, 'utf8'));
  const classPath = fs.readFileSync(path.join(springProject, 'build', 'test-runtime-classpath.txt'), 'utf8').trim()
    .split(path.delimiter).filter(file => /^(?:spring-(?:beans|context|core|jcl|aop|expression)|micrometer-(?:observation|commons)|commons-logging)-\d.*\.jar$/i.test(path.basename(file)));
  assert.ok(classPath.some(file => /^spring-context-/.test(path.basename(file))), 'Build the Spring fixture to obtain its dependency classpath.');
  classPath.forEach(file => assert.ok(fs.statSync(file).isFile()));
  const javaSource = path.join(source, probeName + '.java');
  const policySource = path.join(source, 'RiskPolicy.java');
  fs.copyFileSync(path.join(springProject, 'src', 'main', 'java', 'fixture', 'boot', 'RiskPolicy.java'), policySource, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(javaSource, [
    'package fixture.boot;',
    'import java.nio.file.Files;',
    'import java.nio.file.Path;',
    'import java.nio.file.StandardOpenOption;',
    'import org.junit.jupiter.api.Test;',
    'import org.springframework.context.annotation.AnnotationConfigApplicationContext;',
    'class ' + probeName + ' {',
    '    @Test void startsOwnedSpringContext() throws Exception {',
    '        try (var spring = new AnnotationConfigApplicationContext()) {',
    '            spring.registerBean(RiskPolicy.class);',
    '            spring.refresh();',
    '            var status = spring.getBean(RiskPolicy.class).category(200);',
    '            Files.writeString(Path.of(System.getenv("RB_BACKGROUND_STARTED")), status, StandardOpenOption.CREATE_NEW);',
    '            Thread.sleep(45000);',
    '        }',
    '    }',
    '}'
  ].join('\n') + '\n', { flag: 'wx' });
  execFileSync(path.join(java.javaHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac'), [
    '--release', '25', '-encoding', 'UTF-8', '-classpath', [java.junitJar, ...classPath].join(path.delimiter),
    '-d', classes, policySource, javaSource
  ], { cwd: probe, windowsHide: true, timeout: 20000, stdio: 'pipe' });
  const project = {
    id: 'spring-background-cancellation-probe', label: 'Spring background cancellation probe',
    workspace: probe, javaHome: java.javaHome, runtimePath, framework: 'junit', classPath: [classes, ...classPath],
    sourceRoots: [path.join(probe, 'source')], testClassPaths: [classes], classDirectories: [classes],
    outputRoot: path.join(probe, 'runs'), timeoutMs: 60000,
    env: { RB_BACKGROUND_STARTED: path.join(probe, startedFile) }
  };
  return { project, settings: { 'rocketbrain.java.testing.projects': [project] } };
}

async function waitForEvidence(probe, predicate, timeout, message) {
  const deadline = Date.now() + timeout;
  do {
    const result = await predicate(probe);
    if (result) return result;
    await delay(100);
  } while (Date.now() < deadline);
  throw Error(message);
}

function waitForSpringReady(project) {
  return waitForEvidence(project, ({ env }) => fs.existsSync(env.RB_BACKGROUND_STARTED) &&
    fs.readFileSync(env.RB_BACKGROUND_STARTED, 'utf8') === 'review', 25000, 'The owned Spring component did not start.');
}

function waitForCancelledRun(project) {
  return waitForEvidence(project, ({ outputRoot }) => {
    if (!fs.existsSync(outputRoot)) return undefined;
    for (const directory of fs.readdirSync(outputRoot, { withFileTypes: true })) {
      if (!directory.isDirectory()) continue;
      const file = path.join(outputRoot, directory.name, 'result.json');
      if (!fs.existsSync(file)) continue;
      let report;
      try { report = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) {
        if (error instanceof SyntaxError) continue;
        throw error;
      }
      if (report.mode !== 'run') continue;
      assert.equal(report.state, 'cancelled');
      assert.equal(report.timedOut, false);
      return report;
    }
  }, 15000, 'The owned Java runner did not report cancellation.');
}

async function chooseNativeBackgroundTask(page, label, description) {
  await page.keyboard.press('Control+Shift+F2');
  const picker = page.locator('.quick-input-widget:visible').first();
  await picker.getByText('Stop Background Processes', { exact: true }).waitFor({ timeout: 10000 });
  const task = picker.getByText(label, { exact: true });
  if (description) {
    const row = picker.locator('.monaco-list-row:visible').filter({ has: page.getByText(label, { exact: true }) });
    await row.getByText(description, { exact: true }).waitFor({ timeout: 10000 });
  }
  await task.click({ timeout: 10000 });
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
}

async function activateAction(page, name) {
  const actions = page.locator('.quick-input-widget:visible').first();
  const entry = actions.getByText(name, { exact: false }).first();
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.keyboard.press('Control+Shift+a');
    const input = actions.locator('input:visible').first();
    await input.fill(name, { timeout: 10000 });
    try {
      await entry.click({ timeout: 6000 });
      return;
    } catch (error) {
      if (error.name !== 'TimeoutError' || attempt) throw error;
      await page.keyboard.press('Escape');
      await actions.waitFor({ state: 'hidden', timeout: 5000 });
    }
  }
}

async function exerciseNativeSpringBackgroundPicker(page, step, { project }) {
  await activateAction(page, 'Run Java Tests');
  await waitForSpringReady(project);
  await chooseNativeBackgroundTask(page, 'Java tests');
  await waitForCancelledRun(project);
  step(proofLabels.I156, 'Started an owned JUnit JVM with a Spring application context, selected it with the shortcut and confirmed its cancellation in the runner report.');
}

function readOwnedDatabase(configPath) {
  const marker = JSON.parse(fs.readFileSync(path.join(path.dirname(configPath), 'owner.json'), 'utf8'));
  assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(marker.kind));
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.database, 'rocketbrain_fixture');
  return config;
}

async function seedNativeBackgroundImportDatabase(configPath) {
  const config = readOwnedDatabase(configPath);
  const table = 'rb_native_background_import_' + randomBytes(5).toString('hex');
  const connection = await require('mysql2/promise').createConnection(config);
  try {
    await connection.query('CREATE TABLE ' + table + ' (id INT PRIMARY KEY, title VARCHAR(80) NOT NULL) ENGINE=InnoDB');
    await connection.query('INSERT INTO ' + table + ' VALUES (0, \'keep committed\')');
  } finally { await connection.end(); }
  return { configPath, table };
}

function seedNativeBackgroundImportProject(workspace, fixture) {
  const file = path.join(fs.realpathSync(workspace), 'BackgroundPickerImport.csv');
  const csv = ['id,title', ...Array.from({ length: 401 }, (_, index) => (index + 1) + ',pending ' + (index + 1))];
  fs.writeFileSync(file, csv.join('\n') + '\n', { flag: 'wx' });
  return { ...fixture, file, settings: { 'files.simpleDialog.enable': true } };
}

async function pickItem(page, title, name) {
  const picker = page.locator('.quick-input-widget:visible').first();
  await picker.getByText(title, { exact: true }).first().waitFor({ timeout: 10000 });
  await picker.getByText(name, { exact: true }).first().click({ timeout: 10000 });
}

async function exerciseNativeImportBackgroundPicker(page, step, { configPath, file, table }) {
  const config = readOwnedDatabase(configPath);
  assert.match(table, /^rb_native_background_import_[a-f0-9]{10}$/);
  assert.ok(fs.statSync(file).isFile() && path.basename(file) === 'BackgroundPickerImport.csv');
  const actor = await require('mysql2/promise').createConnection(config);
  try {
    // Own the key temporarily so the second imported batch waits after the first 100 rows were inserted.
    await actor.beginTransaction();
    await actor.query('INSERT INTO ' + table + ' VALUES (101, \'test gate\')');
    await openSqlFixture(page, path.basename(file));
    await placeCursor(page, 'id,title', 1);
    await activateAction(page, 'Review and Stream a Large Data Import');
    const quickInput = page.locator('.quick-input-widget:visible').first();
    const fileDialog = quickInput.getByText('Choose a CSV, TSV or XLSX file for streaming import', { exact: true });
    await fileDialog.waitFor({ timeout: 10000 });
    await quickInput.getByText(path.basename(file), { exact: true }).first().click({ timeout: 10000 });
    const targetPrompt = quickInput.getByText('Target InnoDB table', { exact: true });
    try {
      await targetPrompt.waitFor({ timeout: 2000 });
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      await quickInput.getByRole('button', { name: 'OK', exact: true }).first().click({ timeout: 4000 });
    }
    await pickItem(page, 'Target InnoDB table', table);
    await pickItem(page, 'Source header', 'First row contains headers');
    await quickInput.getByText('Unquoted SQL NULL token', { exact: true }).waitFor({ timeout: 10000 });
    await page.keyboard.press('Enter');
    await pickItem(page, 'Map id to target column', 'id');
    await pickItem(page, 'Map title to target column', 'title');
    await pickItem(page, 'Primary or unique key conflict', 'Abort on duplicate key');
    await page.locator('.monaco-dialog-box:visible').getByRole('button', { name: 'Run Reviewed Import', exact: true }).click({ timeout: 15000 });
    const lines = page.locator('[id="workbench.parts.editor"] .view-line:visible');
    await lines.first().click({ timeout: 5000 });
    await waitForEvidence(actor, async connection => {
      const [rows] = await connection.query('SHOW FULL PROCESSLIST');
      return rows.some(row => /^INSERT INTO /i.test(row.Info || '') && row.Info.includes(table));
    }, 10000, 'There is no running staging query for the owned import.');
    await chooseNativeBackgroundTask(page, 'Streaming reviewed rows into an uncommitted transaction', config.database + '.' + table);
    await actor.rollback();
    await lines.filter({ hasText: /Streaming\s+import\s+cancelled/ }).first().waitFor({ timeout: 15000 });
    await lines.filter({ hasText: /rolled\s+back:\s+true/ }).first().waitFor({ timeout: 12000 });
    assert.deepEqual((await actor.query('SELECT id, title FROM ' + table))[0], [{ id: 0, title: 'keep committed' }]);
    step(proofLabels.D148, 'Selected the running import after its first batch and confirmed transaction rollback from a separate SQL connection.');
  } finally {
    await actor.rollback();
    await actor.end();
  }
}

module.exports = { seedSpringBackgroundProbe, waitForSpringReady, waitForCancelledRun,
  exerciseNativeSpringBackgroundPicker, seedNativeBackgroundImportDatabase, seedNativeBackgroundImportProject,
  exerciseNativeImportBackgroundPicker, proofLabels };
