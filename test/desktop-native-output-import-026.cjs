'use strict';

// Focused installed-app check for the Database Output console selector and
// editable-grid large-import entry point. Uses a disposable profile and DB.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');
const { startFixture } = require('../scripts/integration-db');
const { startMysqlFixture } = require('../scripts/integration-mysql');
const mysql = require('mysql2/promise');

const [executable, outputParent, engine = 'mariadb'] = process.argv.slice(2);
assert.ok(executable && outputParent && ['mariadb', 'mysql'].includes(engine),
  'Usage: node test/desktop-native-output-import-026.cjs <installed Rocketbrain.exe> <output directory> [mariadb|mysql]');
const exe = fs.realpathSync(executable);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(outputParent, { recursive: true });
const output = fs.mkdtempSync(path.join(fs.realpathSync(outputParent), engine + '-'));
const sourceName = 'Owned Output Source';
const firstSql = 'SELECT 31026 AS rb_output_console_a;';
const secondSql = 'SELECT 32026 AS rb_output_console_b;';
const fileName = 'LargeImportProbe.csv';
const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const steps = [];
const record = (action, result) => {
  steps.push({ action, result });
  fs.writeFileSync(path.join(output, 'completed-steps.json'), JSON.stringify(steps, null, 2));
};

async function waitFor(action, milliseconds, message) {
  const deadline = Date.now() + milliseconds;
  for (;;) {
    const result = await action();
    if (result) return result;
    if (Date.now() >= deadline) throw Error(message);
    await delay(100);
  }
}

const titlebar = page => page.locator('[id="workbench.parts.titlebar"] .rb-workbench-header');
const sidebar = page => page.locator('[id="workbench.parts.sidebar"]');
const editor = page => page.locator('[id="workbench.parts.editor"]');
const lines = page => editor(page).locator('.monaco-editor .view-lines .view-line:visible');
const action = (element, name) => element.locator(`[aria-label="${name}" i], [aria-label^="${name} (" i]`).first();
const treeRow = label => label.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " monaco-list-row ")][1]');
const quickPicker = page => page.locator('.quick-input-widget:visible').first();

async function resultFrame(page, marker) {
  return waitFor(async () => {
    for (const frame of page.frames()) {
      if (!frame.url().startsWith('vscode-webview://')) continue;
      const grid = frame.locator('#grid');
      if (await grid.isVisible().catch(() => false) && (await grid.textContent().catch(() => '') || '').includes(marker)) return frame;
    }
  }, 20000, `Database Output did not show result marker ${marker}.`);
}

async function runSql(page, sql, marker) {
  const active = editor(page).locator('.monaco-editor:visible').first();
  await active.locator('.view-line:visible').first().click({ timeout: 10000 });
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(sql);
  await page.keyboard.press('Control+Enter');
  return resultFrame(page, marker);
}

function launch(db) {
  const { chromium } = browserRuntime();
  assert.ok(chromium, 'The local Playwright Chromium runtime is required.');
  const app = path.join(path.dirname(exe), 'resources', 'app');
  const product = JSON.parse(fs.readFileSync(path.join(app, 'product.json'), 'utf8'));
  assert.equal(product.nameShort, 'Rocketbrain');
  assert.equal(product.rocketbrainDesktop.version, '0.26.0');
  const bundled = fs.readdirSync(path.join(app, 'extensions')).flatMap(name => {
    const file = path.join(app, 'extensions', name, 'package.json');
    return fs.existsSync(file) ? [{ name, manifest: JSON.parse(fs.readFileSync(file, 'utf8')) }] : [];
  }).find(x => x.manifest.publisher + '.' + x.manifest.name === 'rocketbrain-local.rocketbrain');
  assert.ok(bundled, 'Installed Rocketbrain extension is missing.');
  assert.equal(product.rocketbrainDesktop.extensionVersion, bundled.manifest.version);
  const profile = path.join(output, 'profile');
  const extensions = path.join(output, 'extensions');
  const driver = path.join(output, 'driver');
  const project = path.join(output, 'project');
  for (const folder of [path.join(profile, 'User'), extensions, driver, project]) fs.mkdirSync(folder, { recursive: true });
  const csv = path.join(project, fileName);
  fs.writeFileSync(csv, 'id,value_text\n' + '1,' + 'x'.repeat(2 * 1024 * 1024) + '\n');
  assert.ok(fs.statSync(csv).size > 1024 * 1024);
  fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
    'rocketbrain.java.enabled': false,
    'files.simpleDialog.enable': true,
    'workbench.startupEditor': 'none',
    'window.dialogStyle': 'custom',
    'security.workspace.trust.enabled': false,
    'telemetry.telemetryLevel': 'off',
    'update.mode': 'none',
    'extensions.autoCheckUpdates': false,
    'extensions.ignoreRecommendations': true,
    'git.autofetch': false,
    'http.proxy': 'http://127.0.0.1:9',
    'http.proxySupport': 'override'
  }));
  fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
    publisher: 'rocketbrain-smoke', name: 'desktop-native-driver', version: '1.0.0',
    engines: { vscode: '^1.100.0' }, main: './driver.cjs',
    activationEvents: ['onStartupFinished'], extensionDependencies: ['rocketbrain-local.rocketbrain']
  }));
  fs.copyFileSync(path.join(__dirname, 'desktop-native-driver.cjs'), path.join(driver, 'driver.cjs'));
  fs.writeFileSync(path.join(output, 'db-connection.json'), JSON.stringify(db.config), { flag: 'wx', mode: 0o600 });
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !key.startsWith('ROCKETBRAIN_') && key !== 'ELECTRON_RUN_AS_NODE' &&
    !/^GIT_CONFIG_(COUNT|(?:KEY|VALUE)_\d+)$/i.test(key)));
  for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY']) env[key] = 'http://127.0.0.1:9';
  env.NO_PROXY = 'localhost,127.0.0.1';
  env.RB_DESKTOP_SMOKE_ROOT = output;
  env.RB_DESKTOP_SMOKE_DB_ONLY = '1';
  env.RB_DESKTOP_SMOKE_IDE_SOURCE = sourceName;
  const owned = ['shared-data-dir', 'agents-user-data-dir', 'agents-extensions-dir', 'agent-plugins-dir',
    'extensions-download-dir'].map(name => '--' + name + '=' + path.join(output, name));
  const child = spawn(exe, [project, '--new-window', '--user-data-dir=' + profile, '--extensions-dir=' + extensions,
    ...owned, '--extensionDevelopmentPath=' + driver, '--disable-workspace-trust', '--skip-welcome',
    '--skip-release-notes', '--disable-updates', '--disable-telemetry', '--disable-gpu',
    '--proxy-server=http://127.0.0.1:9', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'],
  { windowsHide: true, env });
  return { child, chromium, product, manifest: bundled.manifest, csv,
    hashes: { executable: sha256(exe), workbench: sha256(path.join(app, 'out/vs/workbench/workbench.desktop.main.js')),
      extension: sha256(path.join(app, 'extensions', bundled.name, 'dist/extension.js')) } };
}

async function exercise(page, config, csv) {
  await action(titlebar(page), 'Database Mode').click({ timeout: 12000 });
  await sidebar(page).getByText('Database', { exact: true }).first().waitFor({ timeout: 15000 });
  const top = titlebar(page);
  await action(top, 'More Database Actions').click({ timeout: 12000 });
  await quickPicker(page).getByText('Open SQL Console', { exact: true }).first().click({ timeout: 10000 });
  await lines(page).filter({ hasText: 'This editor owns an independent read-only session.' }).first()
    .waitFor({ timeout: 15000 });
  let frame = await runSql(page, firstSql, '31026');
  record('Main SQL console → Ctrl+Enter', 'Live result 31026 appeared in the bottom Database Output grid.');

  await action(top, 'More Database Actions').click({ timeout: 12000 });
  await quickPicker(page).getByText('Open SQL Console', { exact: true }).first().click({ timeout: 10000 });
  await lines(page).filter({ hasText: 'This editor owns an independent read-only session.' }).first()
    .waitFor({ timeout: 15000 });
  frame = await runSql(page, secondSql, '32026');
  record('Second SQL console → Ctrl+Enter', 'A second live console produced result 32026.');

  const selector = frame.locator('#database-output-client');
  await selector.waitFor({ timeout: 10000 });
  const options = await selector.locator('option').evaluateAll(items => items.map(item =>
    ({ value: item.value, label: item.textContent })));
  const clients = options.filter(item => !['active', 'all'].includes(item.value));
  assert.equal(clients.length, 2, `Expected two console choices, saw ${JSON.stringify(options)}.`);
  await frame.locator('#database-output-show-output').click({ timeout: 10000 });
  await selector.selectOption('all');
  let log = await frame.locator('#database-output-log').textContent();
  assert.match(log, /rb_output_console_a/);
  assert.match(log, /rb_output_console_b/);
  await page.screenshot({ path: path.join(output, 'database-output-all.png') });
  const observed = [];
  for (const client of clients) {
    await selector.selectOption(client.value);
    log = await frame.locator('#database-output-log').textContent();
    const first = /rb_output_console_a/.test(log), second = /rb_output_console_b/.test(log);
    assert.ok(first !== second, `Console ${client.label} did not isolate one query: ${log}`);
    observed.push(first ? 'a' : 'b');
    await frame.locator('#database-output-show-results').click();
    await resultFrame(page, first ? '31026' : '32026');
    await frame.locator('#database-output-show-output').click();
  }
  assert.deepEqual(observed.sort(), ['a', 'b']);
  record('Database Output → Console selector', 'All showed both SQL runs; each console filtered its own log and selected its corresponding result grid.');
  await frame.locator('#database-output-show-results').click();

  const tableLabel = sidebar(page).getByText('transaction_probe', { exact: true }).first();
  if (!await tableLabel.count()) {
    await sidebar(page).locator('.monaco-list-rows').first().hover();
    await page.mouse.wheel(0, 260);
  }
  await tableLabel.hover({ timeout: 12000 });
  await action(treeRow(tableLabel), 'Preview Table').click({ timeout: 10000 });
  frame = await resultFrame(page, 'original');
  await frame.getByRole('button', { name: 'Enable Editing', exact: true }).click({ timeout: 10000 });
  await frame.locator('#edit-status').filter({ hasText: /Editing enabled/ }).waitFor({ timeout: 12000 });
  await frame.getByRole('button', { name: 'Import Large File…', exact: true }).click({ timeout: 10000 });
  const picker = quickPicker(page);
  await picker.getByText('Choose a CSV, TSV or XLSX file for streaming import', { exact: true })
    .waitFor({ timeout: 10000 });
  await picker.getByText(path.basename(csv), { exact: true }).first().click({ timeout: 10000 });
  await picker.getByText('First row contains headers', { exact: true }).waitFor({ timeout: 10000 });
  await page.screenshot({ path: path.join(output, 'large-import-header.png') });
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden', timeout: 10000 });
  const connection = await mysql.createConnection(config);
  try {
    const [rows] = await connection.query('SELECT value_text FROM transaction_probe WHERE id = 1');
    assert.equal(rows[0].value_text, 'original');
  } finally { await connection.end(); }
  record('Editable grid → Import Large File…', 'Clicked the installed grid button, selected a >1 MiB CSV for the current table, reached the source header choice, cancelled, and confirmed no database write.');
}

async function run(db) {
  const { child, chromium, product, manifest, csv, hashes } = launch(db);
  let endpoint, browser, page, stopped, failure, tail = '';
  const capture = data => {
    tail = (tail + data.toString()).slice(-16000);
    endpoint ||= tail.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', capture);
  child.on('error', error => { stopped = { error }; });
  child.on('exit', code => { stopped = { code }; });
  try {
    await waitFor(() => endpoint || stopped, 25000, 'Installed desktop did not start DevTools.');
    if (stopped) throw Error('Installed desktop aborted startup.', { cause: stopped.error });
    browser = await chromium.connectOverCDP(endpoint);
    page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages()) {
        if (await titlebar(candidate).count()) return candidate;
      }
    }, 16000, 'Desktop Workbench did not render.');
    const ready = await waitFor(() => {
      const errorFile = path.join(output, 'driver-error.json');
      if (fs.existsSync(errorFile)) throw Error(JSON.parse(fs.readFileSync(errorFile, 'utf8')).message);
      const file = path.join(output, 'ready.json');
      return fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8'));
    }, 100000, 'Bundled extension did not activate.');
    assert.equal(ready.bundled, true);
    assert.equal(ready.extension, manifest.version);
    await exercise(page, db.config, csv);
    await page.screenshot({ path: path.join(output, 'database-output-import.png') });
  } catch (error) {
    failure = error;
    try { if (page) await page.screenshot({ path: path.join(output, 'failure.png') }); } catch {}
  } finally {
    fs.writeFileSync(path.join(output, 'quit'), '');
    try { await waitFor(() => stopped, 12000, 'Desktop did not quit cleanly.'); }
    catch { if (!stopped) child.kill(); }
    await browser?.close().catch(() => {});
  }
  const evidence = { status: failure ? 'failed' : 'passed', scope: 'database-output-console-and-grid-large-import',
    build: product.rocketbrainDesktop.version, extension: manifest.version, engine: db.server.version,
    hashes, steps, ...(failure && { error: failure.message }), ownedFixtureStopped: false };
  fs.writeFileSync(path.join(output, 'desktop-native-receipt.json'), JSON.stringify(evidence, null, 2), { flag: 'wx' });
  if (failure) throw failure;
  assert.equal(stopped?.code, 0, 'Desktop process did not exit successfully.');
  console.log('PASS ' + path.join(output, 'desktop-native-receipt.json'));
}

async function main() {
  console.log('Owned desktop output: ' + output);
  const db = await (engine === 'mysql' ? startMysqlFixture() : startFixture());
  try { await run(db); }
  finally {
    await db.stop();
    const receipt = path.join(output, 'desktop-native-receipt.json');
    if (fs.existsSync(receipt)) {
      const evidence = JSON.parse(fs.readFileSync(receipt, 'utf8'));
      evidence.ownedFixtureStopped = true;
      fs.writeFileSync(receipt, JSON.stringify(evidence, null, 2));
    }
  }
}
main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
