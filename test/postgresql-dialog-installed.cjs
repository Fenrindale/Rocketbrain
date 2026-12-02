'use strict';

// Click the installed Desktop's central data-source flow in an isolated profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');

const [executable, evidenceParent, expectedVersion] = process.argv.slice(2);
assert.ok(executable && evidenceParent,
  'Usage: node test/postgresql-dialog-installed.cjs <installed Rocketbrain.exe> <evidence directory> [expected desktop version]');
const exe = fs.realpathSync(executable);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const productPath = path.join(path.dirname(exe), 'resources', 'app', 'product.json');
const product = JSON.parse(fs.readFileSync(productPath, 'utf8'));
assert.equal(product.nameShort, 'Rocketbrain');
const desktopVersion = product.rocketbrainDesktop?.version;
assert.match(desktopVersion || '', /^\d+\.\d+\.\d+$/);
if (expectedVersion) assert.equal(desktopVersion, expectedVersion);
const observedMenu = JSON.parse(fs.readFileSync(path.join(__dirname,
  '../docs/datagrip-provider-menu-overlay-20261203.json'), 'utf8'));
const observedCompleteMenu = observedMenu.entries.map(entry => entry.menuLabel);
const observedOtherMenu = observedMenu.otherEntries.map(entry => entry.menuLabel);
assert.equal(observedCompleteMenu.length, 31);
assert.equal(observedOtherMenu.length, 23);
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');

fs.mkdirSync(evidenceParent, { recursive: true });
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(evidenceParent), 'postgresql-dialog-'));
const profile = path.join(evidence, 'profile');
const driver = path.join(evidence, 'driver');
const monitor = path.join(evidence, 'monitor.json');
const quit = path.join(evidence, 'quit');
for (const folder of [path.join(profile, 'User'), driver]) fs.mkdirSync(folder, { recursive: true });
fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
  'security.workspace.trust.enabled': false,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none'
}, null, 2));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'postgresql-dialog-driver', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs',
  activationEvents: ['onStartupFinished'], extensionDependencies: ['rocketbrain-local.rocketbrain']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), [
  "const fs = require('node:fs');",
  "const vscode = require('vscode');",
  "exports.activate = async context => {",
  "  const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');",
  "  await extension.activate();",
  "  await vscode.commands.executeCommand('workbench.action.closeAllEditors');",
  "  fs.writeFileSync(process.env.RB_PG_DIALOG_MONITOR, JSON.stringify({",
  "    extensionVersion: extension.packageJSON.version, isTrusted: vscode.workspace.isTrusted,",
  "    folders: (vscode.workspace.workspaceFolders || []).map(item => item.uri.fsPath)",
  "  }));",
  "  const timer = setInterval(async () => {",
  "    if (!fs.existsSync(process.env.RB_PG_DIALOG_QUIT)) return;",
  "    clearInterval(timer);",
  "    await vscode.commands.executeCommand('workbench.action.quit');",
  "  }, 400);",
  "  context.subscriptions.push({ dispose: () => clearInterval(timer) });",
  "};"
].join('\n'));
// Keep database, cloud, and Git credentials out of the launched Desktop process.
const requiredEnvironment = new Set(['SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'PATH', 'PATHEXT',
  'COMSPEC', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA',
  'PROGRAMFILES', 'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'OS',
  'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS']);
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  requiredEnvironment.has(name.toUpperCase())));
Object.assign(env, { RB_PG_DIALOG_MONITOR: monitor, RB_PG_DIALOG_QUIT: quit,
  GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
const readJson = file => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
async function waitFor(probe, milliseconds, message) {
  const deadline = Date.now() + milliseconds;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value) return value;
    await delay(250);
  }
  throw Error(message);
}

async function main() {
  console.log('Evidence: ' + evidence);
  const isolated = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir',
    'agents-extensions-dir', 'agent-plugins-dir', 'extensions-download-dir']
    .map(name => '--' + name + '=' + path.join(evidence, name));
  const child = spawn(exe, ['--new-window', '--user-data-dir=' + profile, ...isolated,
    '--extensionDevelopmentPath=' + driver, '--disable-updates', '--disable-telemetry',
    '--disable-gpu', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'],
  { windowsHide: true, env });
  let endpoint, exit, browser, page, output = '';
  const rendererErrors = [];
  const liveSecrets = new Set();
  const onData = data => {
    output = (output + data).slice(-16000);
    endpoint ||= output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', onData);
  child.on('error', error => { exit = { error: error.message }; });
  child.on('exit', code => { exit = { code }; });
  try {
    await waitFor(() => endpoint || exit, 90000, 'Desktop did not expose DevTools.');
    if (exit) throw Error('Desktop exited during startup: ' + JSON.stringify(exit));
    browser = await chromium.connectOverCDP(endpoint);
    page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages()) {
        if (await candidate.locator('.rb-workbench-modes button[aria-label="Database Mode"]:visible').count()) return candidate;
      }
    }, 90000, 'Desktop workbench did not appear.');
    page.on('pageerror', error => rendererErrors.push(String(error.stack || error)));
    const importSettings = page.getByRole('dialog', { name: 'Import Settings' });
    if (await importSettings.count()) {
      await importSettings.getByRole('button', { name: 'Skip Import' }).click();
      await importSettings.waitFor({ state: 'hidden' });
    } else {
      const overlay = page.locator('.rb-first-run-backdrop:visible');
      if (await overlay.count()) await overlay.getByRole('button', { name: /Skip Import/i }).click();
    }
    const activated = await waitFor(() => readJson(monitor), 30000,
      'The isolated extension did not activate.');
    assert.deepEqual(activated.folders, []);
    assert.equal(activated.isTrusted, true);
    await page.locator('.rb-workbench-modes button[aria-label="Database Mode"]').click();
    const databaseHome = page.locator('.rb-database-home-editor:visible');
    await databaseHome.waitFor({ state: 'visible', timeout: 30000 });
    const sidebar = page.locator('.part.sidebar');
    const explorerTree = sidebar.getByRole('tree', { name: 'Database Explorer' });
    const quickPostgreSql = sidebar.getByRole('treeitem', { name: /PostgreSQL/ });
    const allSources = sidebar.getByRole('treeitem', { name: /All Data Sources/ });
    await quickPostgreSql.waitFor({ state: 'visible', timeout: 30000 });
    await allSources.waitFor({ state: 'visible', timeout: 30000 });
    // VS Code keeps keyboard focus on the tree container, not on its treeitem rows.
    await explorerTree.focus();
    await explorerTree.press('End');
    await explorerTree.press('Enter');
    const providerMenu = page.getByRole('menu', { name: 'All Data Sources' });
    await providerMenu.waitFor({ state: 'visible', timeout: 15000 });
    const installedCompleteMenu = await providerMenu.locator(
      '.rb-datasources-provider-group > [role="menuitem"]').evaluateAll(items =>
      items.map(item => item.dataset.menuLabel));
    assert.deepEqual(installedCompleteMenu, observedCompleteMenu,
      'The installed Complete Support menu differs from the 31 captured DataGrip entries.');
    assert.equal(await providerMenu.getByRole('menuitem', { name: 'Oracle', exact: true }).isDisabled(), true);
    for (const label of ['Amazon Aurora MySQL', 'Azure Synapse Analytics', 'Couchbase Server']) {
      assert.equal(await providerMenu.getByRole('menuitem', { name: label, exact: true }).isDisabled(), true);
    }
    assert.equal(await providerMenu.getByRole('menuitem', { name: 'PostgreSQL', exact: true }).isEnabled(), true);
    await page.screenshot({ path: path.join(evidence, 'all-data-sources-menu.png') });
    const otherEntry = providerMenu.getByRole('menuitem', { name: 'Other', exact: true });
    assert.equal(await otherEntry.getAttribute('aria-haspopup'), 'menu');
    assert.equal(await providerMenu.getByText('Basic Support').count(), 0,
      'Basic suppliers must not appear in the top-level menu.');
    await otherEntry.focus();
    await otherEntry.press('ArrowRight');
    const otherMenu = page.getByRole('menu', { name: 'Other', exact: true });
    await otherMenu.waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await otherEntry.getAttribute('aria-expanded'), 'true');
    assert.equal(await otherMenu.getByText('Basic Support').count(), 1);
    const installedOtherMenu = await otherMenu.getByRole('menuitem').evaluateAll(items =>
      items.map(item => item.dataset.menuLabel));
    assert.deepEqual(installedOtherMenu, observedOtherMenu,
      'The installed Other submenu differs from the 23 captured DataGrip entries.');
    assert.equal(await otherMenu.getByRole('menuitem', { name: 'InfluxDB', exact: true }).isDisabled(), true);
    const otherBounds = await otherMenu.boundingBox();
    assert.ok(otherBounds && Math.abs(otherBounds.width - 174) <= 1,
      'The Other submenu width differs from the observed original menu.');
    const viewportHeight = await page.evaluate(() => window.innerHeight);
    assert.ok(otherBounds.height >= 500 && otherBounds.y >= 0 &&
      otherBounds.y + otherBounds.height <= viewportHeight,
    'The Other submenu should stay visible at the observed height.');
    await page.screenshot({ path: path.join(evidence, 'other-submenu.png') });
    await otherMenu.press('ArrowLeft');
    await otherMenu.waitFor({ state: 'hidden', timeout: 15000 });
    assert.equal(await providerMenu.isVisible(), true);
    assert.equal(await otherEntry.getAttribute('aria-expanded'), 'false');
    await otherEntry.press('ArrowRight');
    await otherMenu.waitFor({ state: 'visible', timeout: 15000 });
    await otherMenu.press('Escape');
    await otherMenu.waitFor({ state: 'hidden', timeout: 15000 });
    assert.equal(await providerMenu.isVisible(), true);
    await providerMenu.press('Escape');
    await providerMenu.waitFor({ state: 'hidden', timeout: 15000 });
    await explorerTree.focus();
    await explorerTree.press('Home');
    await explorerTree.press('Enter');
    const quickDialog = page.getByRole('dialog', { name: 'Data Sources and Drivers' });
    await quickDialog.waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await quickDialog.getByRole('textbox', { name: 'Name' }).inputValue(), 'New PostgreSQL');
    await page.screenshot({ path: path.join(evidence, 'postgresql-quick-entry.png') });
    await quickDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await quickDialog.waitFor({ state: 'hidden', timeout: 15000 });
    const newSource = databaseHome.getByRole('button', { name: 'New Data Source' });
    await newSource.click();
    const dialog = page.getByRole('dialog', { name: 'Data Sources and Drivers' });
    await dialog.waitFor({ state: 'visible', timeout: 30000 });
    const provider = dialog.getByRole('button', { name: 'PostgreSQL driver' });
    await provider.click();
    const name = dialog.getByRole('textbox', { name: 'Name' });
    await name.waitFor({ state: 'visible', timeout: 30000 });
    assert.equal(await dialog.count(), 1, 'Provider selection closed the central dialog.');
    assert.equal(await dialog.getByRole('button', { name: 'Open PostgreSQL setup' }).count(), 0,
      'PostgreSQL was delegated to the separate setup.');
    const initial = {
      name: await name.inputValue(),
      host: await dialog.getByRole('textbox', { name: 'Host' }).inputValue(),
      port: await dialog.getByRole('spinbutton', { name: 'Port' }).inputValue(),
      database: await dialog.getByRole('textbox', { name: 'Database' }).inputValue(),
      tabs: [], actions: []
    };
    assert.equal(initial.name, 'New PostgreSQL');
    assert.equal(initial.host, '127.0.0.1');
    assert.equal(initial.port, '5432');
    assert.equal(initial.database, 'postgres');
    for (const label of ['General', 'Options', 'SSH/SSL', 'Schemas', 'Advanced']) {
      assert.equal(await dialog.getByRole('button', { name: label, exact: true }).count(), 1);
      initial.tabs.push(label);
    }
    for (const label of ['Test Connection', 'Apply', 'Cancel']) {
      const button = dialog.getByRole('button', { name: label, exact: true });
      assert.equal(await button.count(), 1);
      assert.equal(await button.isEnabled(), true);
      initial.actions.push(label);
    }
    await page.screenshot({ path: path.join(evidence, 'postgresql-general.png') });
    await dialog.getByRole('button', { name: 'URL only', exact: true }).click();
    const urlOnly = dialog.getByRole('button', { name: 'URL only', exact: true });
    await waitFor(async () => await urlOnly.getAttribute('aria-pressed') === 'true', 10000,
      'PostgreSQL URL only mode did not activate.');
    assert.equal(await dialog.getByRole('textbox', { name: 'Host' }).isDisabled(), true);
    assert.equal(await dialog.getByRole('spinbutton', { name: 'Port' }).isDisabled(), true);
    assert.equal(await dialog.getByRole('textbox', { name: 'Database' }).isDisabled(), true);
    const jdbcUrl = dialog.getByRole('textbox', { name: 'URL', exact: true });
    assert.equal(await jdbcUrl.getAttribute('readonly'), null);
    await jdbcUrl.fill('jdbc:postgresql://127.0.0.1:5433/reports');
    await dialog.getByRole('button', { name: 'Options', exact: true }).click();
    await dialog.getByRole('button', { name: 'General', exact: true }).click();
    assert.equal(await dialog.getByRole('spinbutton', { name: 'Port' }).inputValue(), '5433');
    assert.equal(await dialog.getByRole('textbox', { name: 'Database' }).inputValue(), 'reports');
    assert.equal(await dialog.getByRole('textbox', { name: 'URL', exact: true }).inputValue(),
      'jdbc:postgresql://127.0.0.1:5433/reports');
    await page.screenshot({ path: path.join(evidence, 'postgresql-url-only.png') });
    await dialog.getByRole('button', { name: 'default', exact: true }).click();
    await waitFor(async () => await dialog.getByRole('textbox', { name: 'Host' }).isEnabled(), 10000,
      'PostgreSQL default mode did not restore editable endpoint fields.');
    assert.equal(await dialog.getByRole('textbox', { name: 'URL', exact: true }).getAttribute('readonly'), '');
    await dialog.getByRole('button', { name: 'SSH/SSL', exact: true }).click();
    const tls = dialog.getByRole('combobox', { name: 'TLS' });
    assert.equal(await tls.inputValue(), 'loopback');
    assert.deepEqual(await tls.locator('option').evaluateAll(options => options.map(option => option.value)),
      ['loopback', 'verify-full']);
    await dialog.getByRole('button', { name: 'Schemas', exact: true }).click();
    assert.equal(await dialog.getByRole('textbox', { name: 'Schema', exact: true }).inputValue(), 'public');
    await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
    await dialog.getByRole('textbox', { name: 'Driver JAR' }).waitFor({ state: 'visible' });
    assert.equal(await dialog.getByRole('textbox', { name: 'Driver JAR' }).count(), 1);
    await dialog.getByRole('button', { name: 'Choose local JAR...' }).waitFor({ state: 'visible' });
    assert.equal(await dialog.getByRole('button', { name: 'Choose local JAR...' }).count(), 1);
    await page.screenshot({ path: path.join(evidence, 'postgresql-advanced.png') });
    await dialog.getByRole('button', { name: 'General', exact: true }).click();
    await dialog.getByRole('textbox', { name: 'Name' }).fill('Disposable PostgreSQL draft');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.waitFor({ state: 'hidden', timeout: 15000 });
    await newSource.click();
    const reopened = page.getByRole('dialog', { name: 'Data Sources and Drivers' });
    await reopened.waitFor({ state: 'visible', timeout: 30000 });
    // New Data Source opens the provider list, so inspect the saved data-source list explicitly.
    await reopened.getByRole('button', { name: 'Data Sources', exact: true }).click();
    await reopened.getByRole('button', { name: 'PostgreSQL driver' }).waitFor({ state: 'hidden' });
    assert.equal(await reopened.getByRole('button', { name: 'Disposable PostgreSQL draft data source' }).count(), 0,
      'Cancel persisted the unsaved PostgreSQL draft.');
    assert.equal(await reopened.getByRole('button', { name: 'New PostgreSQL data source' }).count(), 0,
      'Cancel persisted the default unsaved PostgreSQL draft.');
    await reopened.getByRole('button', { name: 'Add data source' }).click();
    await reopened.getByRole('button', { name: 'PostgreSQL driver' }).waitFor({ state: 'visible' });
    assert.equal(await reopened.getByRole('button', { name: 'PostgreSQL driver' }).count(), 1);
    await page.screenshot({ path: path.join(evidence, 'after-cancel-reopen.png') });
    await reopened.getByRole('button', { name: 'Cancel', exact: true }).click();
    await reopened.waitFor({ state: 'hidden', timeout: 15000 });
    await explorerTree.focus();
    await explorerTree.press('Home');
    await explorerTree.press('ArrowDown');
    await explorerTree.press('Enter');
    const mysqlDialog = page.getByRole('dialog', { name: 'Data Sources and Drivers' });
    await mysqlDialog.waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await mysqlDialog.getByRole('textbox', { name: 'Name' }).inputValue(), '@localhost');
    assert.equal(await mysqlDialog.getByRole('textbox', { name: 'Host' }).inputValue(), 'localhost');
    assert.equal(await mysqlDialog.getByRole('spinbutton', { name: 'Port' }).inputValue(), '3306');
    const mysqlDriver = mysqlDialog.getByRole('combobox', { name: 'Driver' });
    assert.equal(await mysqlDriver.inputValue(), 'mysql');
    assert.equal(await mysqlDriver.locator('option:checked').textContent(), 'MySQL');
    assert.equal(await mysqlDialog.getByRole('combobox', { name: 'Authentication' }).inputValue(), 'user-password');
    assert.equal(await mysqlDialog.getByRole('combobox', { name: 'Save' }).inputValue(), 'forever');
    assert.equal(await mysqlDialog.getByRole('textbox', { name: 'URL' }).inputValue(),
      'jdbc:mysql://localhost:3306');
    for (const type of ['default', 'Unix Socket', 'URL only']) {
      assert.equal(await mysqlDialog.getByRole('button', { name: type, exact: true }).isEnabled(), true);
    }
    await page.screenshot({ path: path.join(evidence, 'mysql-general.png') });
    await mysqlDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await mysqlDialog.waitFor({ state: 'hidden', timeout: 15000 });
    await explorerTree.focus();
    await explorerTree.press('End');
    await explorerTree.press('Enter');
    await providerMenu.waitFor({ state: 'visible', timeout: 15000 });
    await providerMenu.getByRole('menuitem', { name: 'MariaDB', exact: true }).click();
    const mariaDialog = page.getByRole('dialog', { name: 'Data Sources and Drivers' });
    await mariaDialog.waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await mariaDialog.getByRole('textbox', { name: 'Name' }).inputValue(), '@localhost');
    const mariaDriver = mariaDialog.getByRole('combobox', { name: 'Driver' });
    assert.equal(await mariaDriver.inputValue(), 'mariadb');
    assert.equal(await mariaDriver.locator('option:checked').textContent(), 'MariaDB');
    assert.equal(await mariaDialog.getByRole('combobox', { name: 'Save' }).inputValue(), 'forever');
    assert.equal(await mariaDialog.getByRole('textbox', { name: 'URL' }).inputValue(),
      'jdbc:mariadb://localhost:3306');
    await page.screenshot({ path: path.join(evidence, 'mariadb-general.png') });
    await mariaDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await mariaDialog.waitFor({ state: 'hidden', timeout: 15000 });
    const liveResults = [];
    if (process.env.RB_DIALOG_LIVE === '1') {
      const fixtures = {
        MySQL: require('../scripts/integration-mysql').startMysqlFixture,
        MariaDB: require('../scripts/integration-db').startFixture
      };
      for (const [engine, startFixture] of Object.entries(fixtures)) {
        const fixture = await startFixture();
        if (fixture.config.password) liveSecrets.add(fixture.config.password);
        try {
          await newSource.click();
          const liveDialog = page.getByRole('dialog', { name: 'Data Sources and Drivers' });
          await liveDialog.waitFor({ state: 'visible', timeout: 15000 });
          await liveDialog.getByRole('button', { name: engine + ' driver' }).click();
          await waitFor(async () => await liveDialog.getByRole('combobox', { name: 'Driver' }).inputValue()
            .catch(() => null) === engine.toLowerCase(), 15000,
          engine + ' data-source draft did not become selected.');
          const liveName = engine + ' installed live check';
          await liveDialog.getByRole('textbox', { name: 'Name' }).fill(liveName);
          await liveDialog.getByRole('textbox', { name: 'Host' }).fill(fixture.config.host);
          await liveDialog.getByRole('spinbutton', { name: 'Port' }).fill(String(fixture.config.port));
          await liveDialog.getByRole('textbox', { name: 'User' }).fill(fixture.config.user);
          await liveDialog.getByRole('textbox', { name: 'Database' }).fill(fixture.config.database);
          await liveDialog.getByLabel('Password', { exact: true }).fill(fixture.config.password);
          await liveDialog.getByRole('button', { name: 'Test Connection' }).click();
          await waitFor(async () => {
            if (await liveDialog.locator('.rb-datasources-status.rb-datasources-error').count())
              throw Error(engine + ' installed Test Connection reported a problem.');
            return (await liveDialog.locator('.rb-datasources-status').textContent())
              ?.includes('Verified ' + fixture.config.database);
          }, 90000,
          engine + ' installed Test Connection did not verify the owned server.');
          assert.equal(await liveDialog.getByRole('textbox', { name: 'Name' }).inputValue(), liveName,
            engine + ' name edit was lost before Apply.');
          await liveDialog.getByRole('button', { name: 'Apply' }).click();
          await waitFor(async () => {
            const row = liveDialog.getByRole('button', { name: liveName + ' data source' });
            return await row.count() === 1 && (await row.textContent())?.trim() === liveName &&
              await liveDialog.getByRole('button', { name: 'Apply' }).isDisabled() &&
              await liveDialog.locator('.rb-datasources-status.rb-datasources-error').count() === 0;
          },
            30000, engine + ' Apply did not retain its data source.');
          await liveDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
          await liveDialog.waitFor({ state: 'hidden', timeout: 15000 });
          await newSource.click();
          const reopenedLive = page.getByRole('dialog', { name: 'Data Sources and Drivers' });
          await reopenedLive.waitFor({ state: 'visible', timeout: 15000 });
          await reopenedLive.getByRole('button', { name: 'Data Sources', exact: true }).click();
          await reopenedLive.getByRole('button', { name: liveName + ' data source' }).click();
          assert.equal(await reopenedLive.getByRole('textbox', { name: 'Name' }).inputValue(), liveName);
          await reopenedLive.getByRole('button', { name: 'Test Connection' }).click();
          await waitFor(async () => {
            if (await reopenedLive.locator('.rb-datasources-status.rb-datasources-error').count())
              throw Error(engine + ' reopened installed source reported a problem.');
            return (await reopenedLive.locator('.rb-datasources-status').textContent())
              ?.includes('Verified ' + fixture.config.database);
          }, 90000,
          engine + ' reopened installed source did not retest with its saved credential.');
          await reopenedLive.getByRole('button', { name: 'Cancel', exact: true }).click();
          await reopenedLive.waitFor({ state: 'hidden', timeout: 15000 });
          liveResults.push({ engine, test: true, apply: true, reopenAndRetest: true });
        } finally { await fixture.stop(); }
      }
    }
    fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({
      desktopVersion, extensionVersion: activated.extensionVersion, initial,
      providerStayedCentral: true, cancelDiscardedDraft: true, quickEntryKeyboard: true,
      allDataSourcesKeyboardAndEscape: true, observedCompleteMenuEntriesInOrder: installedCompleteMenu.length,
      otherSubmenuKeyboardAndEscape: true, observedOtherMenuEntriesInOrder: installedOtherMenu.length,
      originalOtherContentsCompared: true,
      mysqlMariaDbDefaultGeneralAndCancel: true,
      urlOnlyModeAndEndpointProjection: true,
      noServerConnectionAttempted: liveResults.length === 0,
      ownedServerChecks: liveResults
    }, null, 2));
    console.log('PASS PostgreSQL central dialog, tabs, actions, and Cancel discard');
  } catch (error) {
    const redact = value => {
      let result = String(value);
      for (const secret of liveSecrets) result = result.split(secret).join('[redacted]');
      return result;
    };
    fs.writeFileSync(path.join(evidence, 'failure.json'), JSON.stringify({
      desktopVersion, message: redact(error.stack || error), monitor: readJson(monitor),
      ...(process.env.RB_DIALOG_LIVE === '1'
        ? { rendererErrorCount: rendererErrors.length }
        : { output, rendererErrors })
    }, null, 2));
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(evidence, 'failure.png') }).catch(() => {});
    throw error;
  } finally {
    fs.writeFileSync(quit, '');
    await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(15000)]);
    if (child.exitCode === null) child.kill();
    if (browser) await browser.close().catch(() => {});
  }
}

main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
