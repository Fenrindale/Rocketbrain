'use strict';

// Exercise the installed Desktop with real pointer and key input. DB setup uses
// only an explicitly owned local fixture; the commands under test are never invoked here.
// Set RB_TABLE_CLICK_QA=1 and run through scripts/integration-mysql.js run.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const mysql = require('mysql2/promise');
const { browserRuntime } = require('./helpers/browser-runtime');

const [mode, executable, evidenceParent, expectedVersion] = process.argv.slice(2);
assert.ok(['java', 'mysql', 'mariadb'].includes(mode) && executable && evidenceParent,
  'Usage: node test/db-table-click-installed-041.cjs <java|mysql|mariadb> <Rocketbrain.exe> <private evidence dir> [version]');
const exe = fs.realpathSync(executable);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const product = JSON.parse(fs.readFileSync(path.join(path.dirname(exe), 'resources', 'app', 'product.json'), 'utf8'));
assert.equal(product.nameShort, 'Rocketbrain');
const desktopVersion = product.rocketbrainDesktop?.version;
assert.match(desktopVersion || '', /^\d+\.\d+\.\d+$/);
if (expectedVersion) assert.equal(desktopVersion, expectedVersion);
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');
fs.mkdirSync(evidenceParent, { recursive: true });
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(evidenceParent), 'keymap-041-' + mode + '-'));
const profile = path.join(evidence, 'profile');
const driver = path.join(evidence, 'driver');
const monitor = path.join(evidence, 'monitor.json');
const quit = path.join(evidence, 'quit');
fs.mkdirSync(path.join(profile, 'User'), { recursive: true });
fs.mkdirSync(driver);
let latestMonitorFile, latestMonitor;
const readMonitor = ({ allowError = false } = {}) => {
  const fatal = monitor + '.fatal.txt';
  if (fs.existsSync(fatal)) {
    const error = fs.readFileSync(fatal, 'utf8');
    if (!allowError) throw Error(error);
    return { error };
  }
  // The extension writes each state to a new name, so a Windows reader never holds
  // open the destination of its next rename or observes a partially written JSON file.
  const prefix = path.basename(monitor) + '.';
  const files = fs.readdirSync(evidence).filter(name =>
    name.startsWith(prefix) && /^\d{8}\.json$/.test(name.slice(prefix.length))).sort();
  const current = files.at(-1);
  if (!current) return null;
  if (current !== latestMonitorFile) {
    latestMonitor = JSON.parse(fs.readFileSync(path.join(evidence, current), 'utf8'));
    latestMonitorFile = current;
  }
  if (latestMonitor?.error && !allowError) throw Error(latestMonitor.error);
  return latestMonitor;
};
const waitFor = async (probe, timeout, message) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value) return value;
    await delay(250);
  }
  throw Error(message + '\nLast monitor: ' + JSON.stringify(readMonitor({ allowError: true })));
};

let dbConfig, sourceName, tableName, javaFile, engineSettings;
if (mode === 'java') {
  const project = path.join(evidence, 'java-project');
  const testDir = path.join(project, 'src', 'test', 'java', 'fixture');
  fs.mkdirSync(testDir, { recursive: true });
  fs.writeFileSync(path.join(project, 'pom.xml'), [
    '<project xmlns="http://maven.apache.org/POM/4.0.0">',
    '  <modelVersion>4.0.0</modelVersion>',
    '  <groupId>fixture</groupId><artifactId>keymap-041</artifactId><version>1.0.0</version>',
    '  <properties><maven.compiler.release>17</maven.compiler.release></properties>',
    '  <dependencies><dependency><groupId>junit</groupId><artifactId>junit</artifactId>',
    '    <version>4.13.2</version><scope>test</scope></dependency></dependencies>',
    '</project>'
  ].join('\n'));
  javaFile = path.join(testDir, 'ShortcutProbeTest.java');
  fs.writeFileSync(javaFile, [
    'package fixture;',
    'import org.junit.Test;',
    'import static org.junit.Assert.assertEquals;',
    'public class ShortcutProbeTest {',
    '  @Test public void passesAtCaret() {',
    '    assertEquals(42, 6 * 7);',
    '  }',
    '}'
  ].join('\n') + '\n');
  const settingsPath = process.env.RB_KEYMAP_JAVA_ENGINE_SETTINGS || path.join(
    process.env.APPDATA || path.join(process.env.USERPROFILE, 'AppData', 'Roaming'),
    'Rocketbrain', 'User', 'globalStorage', 'rocketbrain-local.rocketbrain',
    'java-engine', 'rocketbrain-java-settings.json');
  engineSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  engineSettings = {
    javaHome: engineSettings.javaHome || engineSettings['rocketbrain.java.javaHome'] ||
      engineSettings.settings?.['rocketbrain.java.javaHome'],
    serverPath: engineSettings.serverPath || engineSettings['rocketbrain.java.serverPath'] ||
      engineSettings.settings?.['rocketbrain.java.serverPath']
  };
  assert.ok(typeof engineSettings.javaHome === 'string' && engineSettings.javaHome,
    'Managed Java home is missing.');
  assert.ok(typeof engineSettings.serverPath === 'string' && engineSettings.serverPath,
    'Managed Java server path is missing.');
  assert.ok(fs.existsSync(path.join(engineSettings.javaHome, 'bin', 'java.exe')),
    'Managed Java executable is missing.');
  assert.ok(fs.existsSync(engineSettings.serverPath), 'Managed Java server path does not exist.');
} else {
  const configPath = fs.realpathSync(process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG ||
    process.env.ROCKETBRAIN_MYSQL_TEST_CONFIG || '');
  const owner = JSON.parse(fs.readFileSync(path.join(path.dirname(configPath), 'owner.json'), 'utf8'));
  assert.equal(owner.kind, mode === 'mysql' ? 'RocketbrainDisposableOracleMysqlFixture-v1' :
    'RocketbrainDisposableMariaDbFixture-v1');
  dbConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.equal(dbConfig.host, '127.0.0.1');
  assert.equal(dbConfig.database, 'rocketbrain_fixture');
  sourceName = 'Keymap 041 ' + randomBytes(4).toString('hex');
  tableName = 'rb_keymap_041_' + randomBytes(4).toString('hex');
}
fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
  ...(engineSettings && {
    'rocketbrain.java.enabled': true,
    'rocketbrain.java.javaHome': engineSettings.javaHome,
    'rocketbrain.java.serverPath': engineSettings.serverPath
  }),
  'security.workspace.trust.enabled': false,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none'
}, null, 2));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'keymap-priority-driver-041', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs', activationEvents: ['onStartupFinished'],
  extensionDependencies: ['rocketbrain-local.rocketbrain']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), `
const fs = require('node:fs');
const vscode = require('vscode');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
exports.activate = async context => {
  const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');
  const api = await extension.activate();
  const mode = process.env.RB_KEYMAP_MODE;
  let sourceId;
  if (mode === 'java') {
    await vscode.commands.executeCommand('rocketbrain.mode.intellij');
    const uri = vscode.Uri.file(process.env.RB_KEYMAP_JAVA_FILE);
    const document = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(document);
    const line = document.getText().split(/\\r?\\n/).findIndex(value => value.includes('passesAtCaret'));
    editor.selection = new vscode.Selection(line, 29, line, 29);
    await api.java.start();
    // First use requires the separately provisioned Java test launcher in this fresh profile.
    // Prepare that prerequisite explicitly; the shortcut under test is pressed later by the UI driver.
    const runtime = await vscode.commands.executeCommand('rocketbrain.java.testing.install');
    if (!runtime?.runtimePath || !fs.existsSync(runtime.runtimePath)) {
      throw new Error('Independent Java testing runtime was not prepared.');
    }
    await api.javaTesting.discover();
  } else {
    await vscode.commands.executeCommand('rocketbrain.mode.datagrip');
    const config = read(process.env.RB_KEYMAP_DB_CONFIG);
    const saved = await api.dbConnections.save({
      profile: { name: process.env.RB_KEYMAP_SOURCE_NAME, group: 'Owned keymap fixture', color: 'blue',
        host: config.host, port: config.port, user: config.user, database: config.database,
        tls: { mode: 'disabled' }, ssh: null },
      password: config.password, rememberPassword: true, connectAfterSave: true
    });
    sourceId = saved.id;
    await api.dbConnections.revealSource(sourceId, undefined, () => {});
  }
  let busy = false, monitorSequence = 0, lastMonitorText;
  const publishMonitor = async report => {
    const text = JSON.stringify(report);
    if (text === lastMonitorText) return;
    const destination = process.env.RB_KEYMAP_MONITOR + '.' +
      String(++monitorSequence).padStart(8, '0') + '.json';
    const temporary = destination + '.tmp';
    fs.writeFileSync(temporary, text, { flag: 'wx' });
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        fs.renameSync(temporary, destination);
        lastMonitorText = text;
        return;
      } catch (error) {
        if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt === 4) throw error;
        await new Promise(resolve => setTimeout(resolve, 40 * (2 ** attempt)));
      }
    }
  };
  const timer = setInterval(async () => {
    if (fs.existsSync(process.env.RB_KEYMAP_QUIT)) {
      clearInterval(timer);
      await vscode.commands.executeCommand('workbench.action.quit');
      return;
    }
    if (busy) return;
    busy = true;
    try {
      const snapshot = mode === 'java' ? api.javaTesting.snapshot() : null;
      const selectedExplorerNode = mode === 'java' ? null : api.selectedDatabaseExplorerItem?.();
      const report = { extensionVersion: extension.packageJSON.version, mode,
        activeUri: vscode.window.activeTextEditor?.document.uri.toString(),
        activeLanguage: vscode.window.activeTextEditor?.document.languageId,
        ...(mode === 'java' ? {
          javaReady: api.java.getState().ready,
          workspaceTrusted: vscode.workspace.isTrusted,
          activeRunsOrTasks: api.java.workbench.hasActiveRunsOrTasks(),
          caret: vscode.window.activeTextEditor?.selection.active && {
            line: vscode.window.activeTextEditor.selection.active.line,
            character: vscode.window.activeTextEditor.selection.active.character
          },
          testState: snapshot.state,
          tests: snapshot.tests.map(item => ({ className: item.className, methodName: item.methodName,
            nativeId: item.nativeId, uri: item.uri })),
          lastReport: snapshot.lastReport
        } : {
          sourceId,
          activeSourceId: api.activeConnectionProfile()?.id,
          selectedExplorerKind: selectedExplorerNode?.kind,
          selectedExplorerTable: selectedExplorerNode?.table?.name,
          tables: api.schema().map(item => item.name),
          sources: api.dbConnections.list().map(item => ({ id: item.id, name: item.profile.name,
            hasSavedPassword: item.hasSavedPassword })),
          clipboard: await vscode.env.clipboard.readText(),
          editorText: vscode.window.activeTextEditor?.document.getText() || ''
        }) };
      await publishMonitor(report);
    } catch (error) {
      try {
        await publishMonitor({ error: error.stack || String(error) });
      } catch (publishError) {
        // Preserve the actual failure in the extension-host log if even a unique
        // snapshot cannot be published, and fail the outer wait with that cause.
        console.error('Keymap QA monitor publication failed:', publishError);
        fs.writeFileSync(process.env.RB_KEYMAP_MONITOR + '.fatal.txt',
          String(publishError.stack || publishError), { flag: 'wx' });
        clearInterval(timer);
      }
    } finally { busy = false; }
  }, 450);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
};
`);
const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'PATH', 'PATHEXT', 'COMSPEC',
  'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES',
  'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS']);
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.has(name.toUpperCase())));
Object.assign(env, { RB_KEYMAP_MODE: mode, RB_KEYMAP_MONITOR: monitor, RB_KEYMAP_QUIT: quit,
  ...(dbConfig ? { RB_KEYMAP_DB_CONFIG: fs.realpathSync(process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG ||
    process.env.ROCKETBRAIN_MYSQL_TEST_CONFIG), RB_KEYMAP_SOURCE_NAME: sourceName } :
    { RB_KEYMAP_JAVA_FILE: javaFile }),
  GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });

async function startKeyProbe(page) {
  await page.evaluate(() => {
    const probe = { keydowns: [], alerts: [], focusBeforeKeys: [], activeBefore: {
      tag: document.activeElement?.tagName,
      className: String(document.activeElement?.className || '')
    } };
    window.__rocketbrainKeyProbe = probe;
    document.addEventListener('keydown', event => {
      if (!['F10', 'F5', 'F4', 'KeyG', 'KeyB', 'KeyD'].includes(event.code)) return;
      setTimeout(() => probe.keydowns.push({ key: event.key, code: event.code,
        ctrl: event.ctrlKey, shift: event.shiftKey, alt: event.altKey,
        defaultPrevented: event.defaultPrevented,
        target: event.target?.tagName, targetClass: String(event.target?.className || '')
      }), 0);
    }, true);
    const captureAlerts = () => {
      for (const element of document.querySelectorAll('[role="alert"], .notifications-toasts')) {
        const text = element.textContent?.trim().slice(0, 500);
        if (text && !probe.alerts.includes(text) && probe.alerts.length < 20) probe.alerts.push(text);
      }
    };
    new MutationObserver(captureAlerts).observe(document.body, { childList: true, subtree: true, characterData: true });
    captureAlerts();
  });
}

async function main() {
  console.log('Private evidence: ' + evidence);
  const isolated = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir', 'agents-extensions-dir',
    'agent-plugins-dir', 'extensions-download-dir'].map(name => '--' + name + '=' + path.join(evidence, name));
  const args = [...(mode === 'java' ? [path.dirname(path.dirname(path.dirname(path.dirname(path.dirname(javaFile)))))] : []),
    '--new-window', '--user-data-dir=' + profile, ...isolated,
    '--extensionDevelopmentPath=' + driver, '--disable-workspace-trust', '--disable-updates',
    '--disable-telemetry', '--disable-gpu', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0'];
  const child = spawn(exe, args, { windowsHide: true, env });
  let endpoint, exit, browser, page, output = '';
  const rendererErrors = [];
  const onData = data => {
    output = (output + data).slice(-16000);
    endpoint ||= output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', onData);
  child.on('error', error => { exit = { error: error.message }; });
  child.on('exit', code => { exit = { code }; });
  let actor, tableCreated = false;
  try {
    await waitFor(() => endpoint || exit, 90000, 'Desktop did not expose DevTools.');
    if (exit) throw Error('Desktop exited during startup: ' + JSON.stringify(exit));
    browser = await chromium.connectOverCDP(endpoint);
    page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages()) {
        if (await candidate.locator('.rb-workbench-tool-rail:visible').count()) return candidate;
      }
    }, 90000, 'Desktop workbench did not appear.');
    page.on('pageerror', error => rendererErrors.push(String(error.stack || error)));
    const importDialog = page.getByRole('dialog', { name: 'Import Settings' });
    if (await importDialog.count()) {
      await importDialog.getByRole('button', { name: 'Skip Import' }).click();
      await importDialog.waitFor({ state: 'hidden' });
    } else {
      const overlay = page.locator('.rb-first-run-backdrop:visible');
      if (await overlay.count()) await overlay.getByRole('button', { name: /Skip Import/i }).click();
    }
    const ready = await waitFor(() => {
      const current = readMonitor();
      if (current?.error) throw Error(current.error);
      return mode === 'java' ? current?.javaReady && current.testState === 'ready' &&
        current.tests?.some(item => item.methodName === 'passesAtCaret') && current :
        current?.activeSourceId === current?.sourceId && current?.sources?.some(item => item.id === current.sourceId) && current;
    }, mode === 'java' ? 300000 : 180000, 'Installed extension did not prepare the owned fixture.');
    assert.equal(ready.extensionVersion, product.rocketbrainDesktop?.extensionVersion);
    await page.screenshot({ path: path.join(evidence, 'before.png') });
    if (mode === 'java') {
      // Click the visible source so Code OSS focuses its active edit context.
      // The nested ime-text-area is readonly and is not the keyboard target.
      const methodLine = page.locator('.editor-instance:visible .view-line')
        .filter({ hasText: 'passesAtCaret' }).first();
      await methodLine.click();
      await startKeyProbe(page);
      await page.keyboard.press('Control+Shift+F10');
      const result = await waitFor(() => {
        const current = readMonitor();
        return current?.lastReport?.state === 'completed' && current;
      }, 180000, 'Ctrl+Shift+F10 did not complete a Java test run.');
      assert.ok(result.lastReport.projects?.some(item => item.summary?.testsSucceeded >= 1 &&
        item.summary?.testsFailed === 0),
      'The completed Java run did not pass the selected test.');
      fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({
        mode, desktopVersion, extensionVersion: ready.extensionVersion,
        javaTestShortcutPressed: true, testClass: 'ShortcutProbeTest',
        selectedMethod: 'passesAtCaret', report: result.lastReport
      }, null, 2));
    } else {
      if (process.env.RB_TABLE_CLICK_QA === '1') {
        const tree = page.getByRole('tree', { name: 'Database Explorer' });
        const source = tree.getByRole('treeitem', { name: new RegExp(sourceName) });
        await source.waitFor({ state: 'visible', timeout: 30000 });
        if (await source.getAttribute('aria-expanded') === 'false') await source.locator('.monaco-tl-twistie').click();
        const schema = tree.getByRole('treeitem', { name: new RegExp('^' + dbConfig.database) });
        await schema.waitFor({ state: 'visible', timeout: 30000 });
        if (await schema.getAttribute('aria-expanded') === 'false') await schema.locator('.monaco-tl-twistie').click();
        const table = tree.getByRole('treeitem', { name: /^people(?: |$)/ });
        await table.waitFor({ state: 'visible', timeout: 30000 });
        await startKeyProbe(page);
        const originalTabs = await page.locator('.tabs-container .tab').count();
        const originalUri = readMonitor()?.activeUri || null;
        await table.click();
        await waitFor(() => readMonitor()?.selectedExplorerKind === 'table' &&
          readMonitor()?.selectedExplorerTable === 'people', 10000, 'The table was not selected.');
        await delay(1200);
        assert.equal(readMonitor()?.activeUri || null, originalUri, 'Single click opened an editor.');
        assert.equal(await page.locator('.tabs-container .tab').count(), originalTabs,
          'Single click added an editor tab.');
        await page.screenshot({ path: path.join(evidence, 'after-single-click.png') });
        fs.writeFileSync(path.join(evidence, 'table-row-dom.json'), JSON.stringify(await table.evaluate(row => ({
          outerHtml: row.outerHTML.slice(0, 2500),
          ariaSelected: row.getAttribute('aria-selected'),
          className: row.className,
        })), null, 2));
        await schema.dblclick();
        await delay(500);
        assert.equal(await page.locator('.tabs-container .tab').count(), originalTabs,
          'Double clicking a schema opened the previously selected table.');
        if (await schema.getAttribute('aria-expanded') === 'false') await schema.locator('.monaco-tl-twistie').click();
        await table.waitFor({ state: 'visible', timeout: 30000 });
        await table.locator('.monaco-tl-twistie').dblclick();
        await delay(500);
        assert.equal(await page.locator('.tabs-container .tab').count(), originalTabs,
          'Double clicking a table disclosure opened table data.');
        await table.dblclick();
        const openedByMouse = await waitFor(() => {
          const state = readMonitor();
          return state?.activeLanguage === 'sql' && state?.editorText?.includes('SELECT * FROM `people`') && state;
        }, 30000, 'Table double click did not open data.');
        const doubleClickTabs = await page.locator('.tabs-container .tab').count();
        assert.equal(doubleClickTabs, originalTabs + 1, 'Double click opened more than one editor.');
        await page.screenshot({ path: path.join(evidence, 'after-double-click.png') });
        await table.click();
        await tree.focus();
        await page.keyboard.press('F4');
        await waitFor(async () => await page.locator('.tabs-container .tab').count() === doubleClickTabs + 1,
          30000, 'F4 did not open the selected table.');
        await page.screenshot({ path: path.join(evidence, 'after-f4.png') });
        fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({
          mode, desktopVersion, extensionVersion: ready.extensionVersion,
          sourceName, selectedTable: 'people', originalTabs,
          singleClickSelectedWithoutNewTab: true,
          schemaAndDisclosureDoubleClickIgnored: true,
          tableDoubleClickOpenedOneTab: true,
          f4OpenedTable: true,
          doubleClickUri: openedByMouse.activeUri,
        }, null, 2));
        return;
      }
      actor = await mysql.createConnection(dbConfig);
      assert.equal(ready.tables.includes(tableName), false);
      await actor.query('CREATE TABLE `' + tableName + '` (id INT PRIMARY KEY, label VARCHAR(32))');
      tableCreated = true;
      const tree = page.getByRole('tree', { name: 'Database Explorer' });
      const source = tree.locator('[role="treeitem"][aria-level="2"]').filter({ hasText: sourceName });
      await source.waitFor({ state: 'visible', timeout: 30000 });
      const press = async (key, item = source, selectedTable) => {
        const selected = readMonitor();
        const sameSelection = selectedTable ? selected?.selectedExplorerTable === selectedTable :
          selected?.selectedExplorerKind === 'profile';
        const treeFocused = await page.evaluate(() => document.activeElement?.getAttribute('role') === 'tree');
        const clicked = !sameSelection || !treeFocused;
        if (clicked) await item.click();
        await waitFor(() => {
          const current = readMonitor();
          return selectedTable ? current?.selectedExplorerTable === selectedTable && current :
            current?.selectedExplorerKind === 'profile' && current;
        }, 10000, 'Database Explorer did not select the expected source or table.');
        if (selectedTable && clicked) {
          // A table click opens its preview asynchronously. Return focus to the
          // selected tree row after that editor has finished taking focus.
          await waitFor(() => readMonitor()?.editorText?.includes('SELECT * FROM `'+ selectedTable + '`') && readMonitor(),
            20000, 'The selected table preview did not open.');
          await delay(750);
          await item.locator('.monaco-tl-twistie').click();
          await waitFor(() => page.evaluate(() => document.activeElement?.getAttribute('role') === 'tree'),
            10000, 'Database Explorer did not regain keyboard focus after table preview.');
        }
        await page.evaluate(key => {
          const focused = document.activeElement;
          window.__rocketbrainKeyProbe.focusBeforeKeys.push({ key, tag: focused?.tagName,
            className: String(focused?.className || ''), role: focused?.getAttribute('role') });
        }, key);
        await page.keyboard.press(key);
      };
      await startKeyProbe(page);
      await press('Control+Shift+F5');
      const refreshed = await waitFor(() => readMonitor()?.tables?.includes(tableName) && readMonitor(),
        30000, 'Ctrl+Shift+F5 did not load newly created table metadata.');
      await page.screenshot({ path: path.join(evidence, 'after-force-refresh.png') });
      await press('Control+Alt+Shift+G');
      const copied = await waitFor(() => {
        const current = readMonitor();
        return current?.clipboard?.includes(tableName) && current.clipboard.includes('CREATE TABLE') && current;
      }, 30000, 'Ctrl+Alt+Shift+G did not copy source schema DDL.');
      if (await source.getAttribute('aria-expanded') === 'false') {
        await source.locator('.monaco-tl-twistie').click();
      }
      const schema = tree.getByRole('treeitem', { name: new RegExp('^' + dbConfig.database) });
      await schema.waitFor({ state: 'visible', timeout: 30000 });
      if (await schema.getAttribute('aria-expanded') === 'false') {
        await schema.locator('.monaco-tl-twistie').click();
      }
      const table = tree.getByRole('treeitem', { name: /^people(?: |$)/ });
      await table.waitFor({ state: 'visible', timeout: 30000 });
      await press('Control+Alt+Shift+G', table, 'people');
      const copiedTable = await waitFor(() => {
        const current = readMonitor();
        return current?.clipboard?.includes('CREATE TABLE') && current.clipboard.includes('people') &&
          current.clipboard.includes('ix_people_status_name') && !current.clipboard.includes(tableName) &&
          !/CREATE TRIGGER/i.test(current.clipboard) && current;
      }, 30000, 'Ctrl+Alt+Shift+G did not copy only the selected people table DDL.');
      assert.equal((copiedTable.clipboard.match(/CREATE TABLE/gi) || []).length, 1);
      await page.screenshot({ path: path.join(evidence, 'after-table-ddl-copy.png') });
      await press('Control+Alt+Shift+B', table, 'people');
      const inserted = await waitFor(() => {
        const current = readMonitor();
        return current?.activeLanguage === 'sql' && current.editorText?.includes('people') &&
          current.editorText.includes('ix_people_status_name') && !current.editorText.includes(tableName) &&
          !/CREATE TRIGGER/i.test(current.editorText) && current;
      }, 30000, 'Ctrl+Alt+Shift+B did not open a query console with selected table DDL.');
      assert.equal(inserted.editorText.replace(/\r\n/g, '\n').trim(),
        copiedTable.clipboard.replace(/\r\n/g, '\n').trim());
      await page.screenshot({ path: path.join(evidence, 'after-ddl-console.png') });
      await press('Control+D');
      const dialog = page.getByRole('dialog', { name: 'Data Sources and Drivers' });
      await dialog.waitFor({ state: 'visible', timeout: 30000 });
      const name = dialog.getByRole('textbox', { name: 'Name' });
      assert.equal(await name.inputValue(), sourceName + ' [2]');
      assert.equal(readMonitor()?.sources?.length, 1, 'The duplicate was saved before Apply.');
      await page.screenshot({ path: path.join(evidence, 'after-duplicate-draft.png') });
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await dialog.waitFor({ state: 'hidden', timeout: 30000 });
      assert.equal(readMonitor()?.sources?.length, 1, 'Cancel persisted a duplicate.');
      await page.screenshot({ path: path.join(evidence, 'after-duplicate-cancel.png') });
      await press('Control+D');
      await dialog.waitFor({ state: 'visible', timeout: 30000 });
      assert.equal(await name.inputValue(), sourceName + ' [2]');
      const reviewedName = sourceName + ' reviewed';
      await name.fill(reviewedName);
      await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
      const duplicated = await waitFor(() => {
        const current = readMonitor();
        return current?.sources?.find(item => item.name === reviewedName) && current;
      }, 30000, 'Apply did not persist the renamed duplicate data source.');
      assert.equal(duplicated.sources.find(item => item.name === reviewedName).hasSavedPassword, false);
      assert.equal(await dialog.getByRole('button', { name: 'Apply', exact: true }).isDisabled(), true);
      await dialog.locator('.rb-clone-actions').getByRole('button', { name: 'Close', exact: true }).click();
      await dialog.waitFor({ state: 'hidden', timeout: 30000 });
      assert.ok(readMonitor()?.sources?.some(item => item.name === reviewedName));
      await page.screenshot({ path: path.join(evidence, 'after-duplicate.png') });
      fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({
        mode, desktopVersion, extensionVersion: ready.extensionVersion, sourceName, tableName,
        forceRefreshLoadedNewTable: refreshed.tables.includes(tableName),
        sourceSchemaDdlCopied: copied.clipboard.includes(tableName),
        selectedTableDdlCopied: copiedTable.clipboard.includes('ix_people_status_name'),
        selectedTableDdlInsertedInNewConsole: inserted.editorText.includes('ix_people_status_name'),
        duplicateCancelDiscardedDraft: true,
        duplicateAppliedWithoutPassword: true,
        keysPressed: ['Control+Shift+F5', 'Control+Alt+Shift+G (source)',
          'Control+Alt+Shift+G (table)', 'Control+Alt+Shift+B (table)', 'Control+D (cancel)',
          'Control+D (apply)']
      }, null, 2));
    }
    fs.writeFileSync(path.join(evidence, 'keypress-diagnostics.json'), JSON.stringify(
      await page.evaluate(() => window.__rocketbrainKeyProbe), null, 2));
    console.log('PASS installed ' + mode + ' keymap shortcuts');
  } catch (error) {
    fs.writeFileSync(path.join(evidence, 'failure.json'), JSON.stringify({
      mode, desktopVersion, message: error.stack || String(error),
      monitor: readMonitor({ allowError: true }), rendererErrors, output,
      keypressDiagnostics: page && !page.isClosed()
        ? await page.evaluate(() => window.__rocketbrainKeyProbe).catch(() => null) : null
    }, null, 2));
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(evidence, 'failure.png') }).catch(() => {});
    throw error;
  } finally {
    if (tableCreated && actor) await actor.query('DROP TABLE IF EXISTS `' + tableName + '`').catch(() => {});
    if (actor) await actor.end().catch(() => {});
    fs.writeFileSync(quit, '');
    await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(15000)]);
    if (child.exitCode === null) child.kill();
    if (browser) await browser.close().catch(() => {});
  }
}
main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
