'use strict';

// Opt-in installed Desktop check. The disposable server wrapper owns the only writable DB.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const mysql = require('mysql2/promise');
const { browserRuntime } = require('./helpers/browser-runtime');

const [engine, installed, outputParent, expectedVersion] = process.argv.slice(2);
assert.ok(['mysql', 'mariadb'].includes(engine) && installed && outputParent,
  'Usage: node test/db-central-table-installed-042.cjs <mysql|mariadb> <isolated Rocketbrain.exe> <ignored evidence dir> [version]');
assert.equal(process.env.RB_CENTRAL_TABLE_QA, '1', 'Set RB_CENTRAL_TABLE_QA=1 for the owned server test.');
const exe = fs.realpathSync(installed);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const installation = path.dirname(exe);
assert.ok(fs.statSync(path.join(installation, '.rocketbrain-isolated')).isFile());
const product = JSON.parse(fs.readFileSync(path.join(installation, 'resources/app/product.json'), 'utf8'));
assert.equal(product.nameShort, 'Rocketbrain');
assert.match(product.rocketbrainDesktop?.version || '', /^\d+\.\d+\.\d+$/);
if (expectedVersion) assert.equal(product.rocketbrainDesktop.version, expectedVersion);
const configPath = fs.realpathSync(process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG ||
  process.env.ROCKETBRAIN_MYSQL_TEST_CONFIG || '');
const owner = JSON.parse(fs.readFileSync(path.join(path.dirname(configPath), 'owner.json'), 'utf8'));
assert.equal(owner.kind, engine === 'mysql' ? 'RocketbrainDisposableOracleMysqlFixture-v1' :
  'RocketbrainDisposableMariaDbFixture-v1');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
assert.equal(config.host, '127.0.0.1');
assert.equal(config.database, 'rocketbrain_fixture');
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');
fs.mkdirSync(outputParent, { recursive: true });
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(outputParent), 'central-table-' + engine + '-'));
const profile = path.join(evidence, 'profile');
const driver = path.join(evidence, 'driver');
const readyFile = path.join(evidence, 'ready.json');
const consoleFile = path.join(evidence, 'open-console');
const consoleReadyFile = path.join(evidence, 'console-ready');
const quitFile = path.join(evidence, 'quit');
const table = 'rb_central_042_' + randomBytes(4).toString('hex');
const source = 'Central Table 042 ' + randomBytes(4).toString('hex');
const after = 'After-' + randomBytes(3).toString('hex');
for (const folder of [path.join(profile, 'User'), driver]) fs.mkdirSync(folder, { recursive: true });
fs.writeFileSync(path.join(profile, 'User/settings.json'), JSON.stringify({
  'security.workspace.trust.enabled': false, 'telemetry.telemetryLevel': 'off',
  'update.mode': 'none', 'workbench.startupEditor': 'none'
}));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'central-table-driver-042', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs',
  activationEvents: ['onStartupFinished'], extensionDependencies: ['rocketbrain-local.rocketbrain']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), `
const fs = require('node:fs');
const vscode = require('vscode');
exports.activate = async context => {
  try {
    const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');
    const api = await extension.activate();
    await vscode.commands.executeCommand('rocketbrain.mode.datagrip');
    const config = JSON.parse(fs.readFileSync(process.env.RB_CENTRAL_CONFIG, 'utf8'));
    const saved = await api.dbConnections.save({
      profile: { name: process.env.RB_CENTRAL_SOURCE, group: 'Owned central table fixture',
        host: config.host, port: config.port, user: config.user, database: config.database,
        tls: { mode: 'disabled' }, ssh: null },
      password: config.password, rememberPassword: true, connectAfterSave: true
    });
    await api.dbConnections.revealSource(saved.id, undefined, () => {});
    fs.writeFileSync(process.env.RB_CENTRAL_READY, JSON.stringify({
      extensionVersion: extension.packageJSON.version, sourceId: saved.id
    }));
    let busy = false;
    const timer = setInterval(async () => {
      if (fs.existsSync(process.env.RB_CENTRAL_QUIT)) {
        clearInterval(timer); await vscode.commands.executeCommand('workbench.action.quit'); return;
      }
      if (busy || !fs.existsSync(process.env.RB_CENTRAL_OPEN_CONSOLE)) return;
      busy = true;
      try {
        fs.unlinkSync(process.env.RB_CENTRAL_OPEN_CONSOLE);
        await vscode.commands.executeCommand('rocketbrain.openConsole');
        fs.writeFileSync(process.env.RB_CENTRAL_CONSOLE_READY, 'ready');
      } catch (error) {
        fs.writeFileSync(process.env.RB_CENTRAL_CONSOLE_READY, String(error.stack || error));
      } finally { busy = false; }
    }, 150);
    context.subscriptions.push({ dispose: () => clearInterval(timer) });
  } catch (error) {
    fs.writeFileSync(process.env.RB_CENTRAL_READY + '.error', String(error.stack || error));
  }
};
`);
const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'PATH', 'PATHEXT', 'COMSPEC',
  'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES',
  'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS']);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.has(key.toUpperCase())));
Object.assign(env, { RB_CENTRAL_CONFIG: configPath, RB_CENTRAL_SOURCE: source,
  RB_CENTRAL_READY: readyFile, RB_CENTRAL_OPEN_CONSOLE: consoleFile,
  RB_CENTRAL_CONSOLE_READY: consoleReadyFile, RB_CENTRAL_QUIT: quitFile,
  GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
async function waitFor(probe, timeout, message) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    const value = await probe();
    if (value) return value;
    await delay(200);
  }
  throw Error(message);
}
function installedWindows(pid, started) {
  const raw = execFileSync('pwsh', ['-NoProfile', '-File', path.join(__dirname, 'helpers/desktop-native-windows.ps1'),
    '-ExpectedPid', String(pid), '-ExpectedProcessPath', exe, '-NotBeforeUtc', started.toISOString()],
  { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  const data = JSON.parse(raw);
  return Array.isArray(data) ? data : data ? [data] : [];
}
async function surfaceFrame(browser, surface) {
  return waitFor(async () => {
    for (const context of browser.contexts()) for (const page of context.pages())
      for (const frame of page.frames())
        if (await frame.locator(`body[data-result-surface="${surface}"]`).count()) return frame;
  }, 30000, `The ${surface} webview did not render.`);
}
async function main() {
  let actor, child, browser, page, stopped;
  let nativeWindow;
  let created = false;
  try {
    actor = await mysql.createConnection(config);
    await actor.query('CREATE TABLE `' + table + '` (id INT PRIMARY KEY, title VARCHAR(60) NOT NULL)');
    created = true;
    await actor.query('INSERT INTO `' + table + '` (id,title) VALUES (1,?)', ['Before']);
    const owned = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir', 'agents-extensions-dir',
      'agent-plugins-dir', 'extensions-download-dir'].map(name => `--${name}=${path.join(evidence, name)}`);
    const started = new Date();
    child = spawn(exe, ['--new-window', `--user-data-dir=${profile}`, ...owned,
      `--extensionDevelopmentPath=${driver}`, '--disable-workspace-trust', '--skip-welcome',
      '--skip-release-notes', '--disable-telemetry', '--disable-gpu',
      '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'],
    { windowsHide: false, env });
    let endpoint, output = '';
    const capture = chunk => {
      output = (output + chunk.toString()).slice(-12000);
      endpoint ||= output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
    };
    child.stdout.on('data', capture); child.stderr.on('data', capture);
    child.on('error', error => { stopped = { error }; });
    child.on('exit', code => { stopped = { code }; });
    await waitFor(() => endpoint || stopped, 90000, 'The installed app did not expose DevTools.');
    assert.ifError(stopped?.error);
    assert.ok(endpoint, 'The installed app exited before rendering.');
    browser = await chromium.connectOverCDP(endpoint);
    page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages())
        if (await candidate.locator('.rb-workbench-tool-rail:visible').count()) return candidate;
    }, 90000, 'The main workbench did not render.');
    const importDialog = page.getByRole('dialog', { name: 'Import Settings' });
    if (await importDialog.count()) await importDialog.getByRole('button', { name: 'Skip Import' }).click();
    else {
      const overlay = page.locator('.rb-first-run-backdrop:visible');
      if (await overlay.count()) await overlay.getByRole('button', { name: /Skip Import/i }).click();
    }
    const ready = await waitFor(() => {
      if (fs.existsSync(readyFile + '.error')) throw Error(fs.readFileSync(readyFile + '.error', 'utf8'));
      return fs.existsSync(readyFile) && JSON.parse(fs.readFileSync(readyFile, 'utf8'));
    }, 120000, 'The bundled extension did not connect to the owned database.');
    assert.equal(ready.extensionVersion, product.rocketbrainDesktop.extensionVersion);
    nativeWindow = await waitFor(() => {
      const visible = installedWindows(child.pid, started)
        .filter(item => item.class === 'Chrome_WidgetWin_1' && item.clientWidth >= 800);
      return visible.length === 1 && visible[0];
    }, 30000, 'The verified installed Rocketbrain OS window did not appear.');
    fs.writeFileSync(path.join(evidence, 'installed-window.json'), JSON.stringify(nativeWindow, null, 2));
    const tree = page.getByRole('tree', { name: 'Database Explorer' });
    const sourceRow = tree.getByRole('treeitem', { name: new RegExp(source) });
    await sourceRow.waitFor({ state: 'visible', timeout: 30000 });
    if (await sourceRow.getAttribute('aria-expanded') === 'false')
      await sourceRow.locator('.monaco-tl-twistie').click();
    const schema = tree.getByRole('treeitem', { name: new RegExp('^' + config.database) });
    await schema.waitFor({ state: 'visible', timeout: 30000 });
    if (await schema.getAttribute('aria-expanded') === 'false')
      await schema.locator('.monaco-tl-twistie').click();
    const row = tree.getByRole('treeitem', { name: new RegExp('^' + table + '(?: |$)') });
    await row.waitFor({ state: 'visible', timeout: 30000 });
    const tabs = page.locator('[id="workbench.parts.editor"] .tabs-container .tab');
    const originalTabs = await tabs.count();
    await row.click();
    await delay(600);
    assert.equal(await tabs.count(), originalTabs, 'Single click opened an editor tab.');
    await row.dblclick();
    const central = await surfaceFrame(browser, 'table');
    await central.getByText('Before', { exact: true }).waitFor({ timeout: 30000 });
    assert.equal(await central.locator('#edit-tools').isVisible(), true);
    assert.equal(await central.locator('#database-output-tabs').isVisible(), false);
    const tableTab = tabs.filter({ hasText: table });
    await tableTab.waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await tabs.count(), originalTabs + 1, 'Double click opened more than one editor tab.');
    await page.screenshot({ path: path.join(evidence, 'central-table.png') });
    await row.click(); await tree.focus(); await page.keyboard.press('F4');
    await delay(500);
    assert.equal(await tabs.count(), originalTabs + 1, 'F4 did not reuse the table data editor.');
    assert.equal(await central.locator('body[data-result-surface="table"]').isVisible(), true);
    await central.locator('#enable-edit').click();
    await waitFor(() => central.locator('#enable-edit').isHidden(), 10000, 'Editing did not enable.');
    assert.equal(await central.locator('#transaction-mode').inputValue(), 'manual',
      'Enable Editing did not enter manual transaction mode.');
    await central.locator('#submit-commit').waitFor({ state: 'visible', timeout: 10000 });
    const cell = central.locator('td[role="button"][aria-label$="column title"]');
    await cell.first().dblclick();
    await central.locator('#cell-value').fill(after);
    await central.getByRole('button', { name: 'Stage Cell', exact: true }).click();
    await waitFor(async () => /1 staged/.test(await central.locator('#draft-count').textContent() || ''), 10000,
      'The central data editor did not stage a cell.');
    await tableTab.hover();
    await tableTab.locator('.tab-actions .action-label[aria-label*="Close"]').first().click();
    await tableTab.waitFor({ state: 'hidden', timeout: 10000 });
    await row.click(); await tree.focus(); await page.keyboard.press('F4');
    const reopened = await surfaceFrame(browser, 'table');
    await reopened.locator('#resume-draft').waitFor({ state: 'visible', timeout: 30000 });
    await waitFor(async () => /Previous tab draft pending/.test(await reopened.locator('#draft-count').textContent() || ''),
      30000, 'The reopened tab did not hold the recovered draft for review.');
    assert.equal(await reopened.locator('#submit-commit').isEnabled(), false,
      'The reopened tab allowed a commit before the recovered draft was accepted.');
    await reopened.getByText(after, { exact: true }).waitFor({ timeout: 30000 });
    await page.screenshot({ path: path.join(evidence, 'recovered-draft-review.png') });
    await reopened.locator('#resume-draft').click();
    await waitFor(async () => /1 staged/.test(await reopened.locator('#draft-count').textContent() || '') &&
      await reopened.locator('#submit-commit').isEnabled(), 30000,
    'Resume Recovered Draft did not unlock the restored edit.');
    await reopened.locator('#submit-commit').click();
    await waitFor(async () => /committed/i.test(await reopened.locator('#edit-status').textContent() || ''), 30000,
      'Submit and Commit did not complete.');
    const [rows] = await actor.query('SELECT title FROM `' + table + '` WHERE id=1');
    assert.equal(rows[0]?.title, after, 'The database did not contain the edited value.');
    await page.screenshot({ path: path.join(evidence, 'committed-table.png') });

    fs.writeFileSync(consoleFile, 'open');
    await waitFor(() => fs.existsSync(consoleReadyFile), 30000, 'The SQL console did not open.');
    assert.equal(fs.readFileSync(consoleReadyFile, 'utf8'), 'ready');
    const resultOutput = await surfaceFrame(browser, 'output');
    await resultOutput.locator('#database-output-tabs').waitFor({ state: 'visible', timeout: 30000 });
    const resultsBefore = await resultOutput.locator('#tabs [role="tab"]').count();
    const sqlEditor = page.locator('[id="workbench.parts.editor"] .monaco-editor:visible .view-line')
      .filter({ hasText: /SELECT\s+\*/i }).first();
    await sqlEditor.waitFor({ timeout: 15000 });
    await sqlEditor.click();
    await page.keyboard.press('Control+Enter');
    await waitFor(async () => await resultOutput.locator('#tabs [role="tab"]').count() > resultsBefore,
      30000, 'Ctrl+Enter did not create a SQL result tab.');
    const editorRect = await page.locator('[id="workbench.parts.editor"]').boundingBox();
    const panelRect = await page.locator('[id="workbench.parts.panel"]').boundingBox();
    assert.ok(editorRect && panelRect && panelRect.y >= editorRect.y + editorRect.height - 3,
      'SQL Result did not appear in the bottom panel.');
    assert.ok(installedWindows(child.pid, started).some(item => item.hwnd === nativeWindow.hwnd),
      'The installed native main window closed during the table edit flow.');
    fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({
      engine, version: product.rocketbrainDesktop.version, extensionVersion: ready.extensionVersion,
      table, nativeWindowHwnd: nativeWindow.hwnd, singleClickSelectionOnly: true, centralDataTab: true,
      f4ReusedTab: true, stagedDraftRestoredAfterClose: true, recoveredDraftRequiredResume: true,
      committedValueVerifiedIndependently: true,
      sqlCtrlEnterResultBelowEditor: true
    }, null, 2));
    console.log(`PASS ${path.join(evidence, 'assertions.json')}`);
  } catch (error) {
    await page?.screenshot({ path: path.join(evidence, 'failed.png') }).catch(() => {});
    fs.writeFileSync(path.join(evidence, 'failure.txt'), error.stack || String(error));
    throw error;
  } finally {
    await browser?.close().catch(() => {});
    fs.writeFileSync(quitFile, '');
    if (child) {
      try { await waitFor(() => stopped, 30000, 'The isolated app did not exit.'); }
      catch { if (!stopped) child.kill(); }
    }
    if (created && actor) await actor.query('DROP TABLE IF EXISTS `' + table + '`').catch(() => {});
    await actor?.end().catch(() => {});
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
