'use strict';

// Opt-in installed Windows UI check. The chooser path entry needs an unlocked interactive desktop.
// This test uses only synthetic local folders and a fresh isolated Rocketbrain profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');

const [installed, outputParent, requestedVersion = '0.43.0'] = process.argv.slice(2);
assert.ok(installed && outputParent,
  'Usage: RB_IMPORT_FIRST_PAGES_QA=1 node test/idea-import-first-pages-installed-043.cjs ' +
  '<isolated Rocketbrain.exe> <ignored research/captures directory> [version]');
assert.equal(process.env.RB_IMPORT_FIRST_PAGES_QA, '1', 'Set RB_IMPORT_FIRST_PAGES_QA=1 explicitly.');
assert.equal(process.platform, 'win32', 'The installed chooser check runs only on Windows.');
const exe = fs.realpathSync(installed);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const installation = path.dirname(exe);
assert.ok(fs.statSync(path.join(installation, '.rocketbrain-isolated')).isFile(),
  'An installer-created isolated Rocketbrain installation is required.');
const product = JSON.parse(fs.readFileSync(path.join(installation, 'resources/app/product.json'), 'utf8'));
assert.equal(product.nameShort, 'Rocketbrain');
assert.equal(product.rocketbrainDesktop?.version, requestedVersion,
  'The installed Desktop build must be the explicitly targeted 0.43.0 build.');
assert.match(product.rocketbrainDesktop?.extensionVersion || '', /^\d+\.\d+\.\d+$/);
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');

const captures = path.resolve(__dirname, '..', 'research', 'captures');
const requestedEvidence = path.resolve(outputParent);
assert.ok(requestedEvidence === captures || requestedEvidence.startsWith(captures + path.sep),
  'Evidence must stay under this checkout\'s ignored research/captures directory.');
fs.mkdirSync(requestedEvidence, { recursive: true });
const physicalCaptures = fs.realpathSync(captures);
const physicalEvidenceParent = fs.realpathSync(requestedEvidence);
assert.ok(physicalEvidenceParent === physicalCaptures ||
  physicalEvidenceParent.startsWith(physicalCaptures + path.sep),
  'Evidence must not escape ignored research/captures through a symlink.');
execFileSync('git', ['check-ignore', '-q', '--no-index', requestedEvidence], {
  cwd: path.resolve(__dirname, '..'), windowsHide: true, stdio: 'ignore', timeout: 10000
});
const evidence = fs.mkdtempSync(path.join(physicalEvidenceParent, 'idea-import-first-pages-043-'));
const maven = path.join(evidence, 'maven-project');
const plain = path.join(evidence, 'plain-source');
const profile = path.join(evidence, 'profile');
const driver = path.join(evidence, 'driver');
const commandsDir = path.join(evidence, 'commands');
const responsesDir = path.join(evidence, 'responses');
const readyFile = path.join(evidence, 'ready.json');
const monitorFile = path.join(evidence, 'monitor.json');
const quitFile = path.join(evidence, 'quit');
for (const folder of [path.join(profile, 'User'), driver, commandsDir, responsesDir,
  path.join(maven, 'src/main/java/fixture'), path.join(maven, 'src/test/java/fixture'),
  path.join(plain, 'src/main/java/fixture'), path.join(plain, 'src/test/java/fixture')]) {
  fs.mkdirSync(folder, { recursive: true });
}
fs.writeFileSync(path.join(maven, 'pom.xml'), [
  '<project xmlns="http://maven.apache.org/POM/4.0.0">',
  '<modelVersion>4.0.0</modelVersion><groupId>fixture</groupId>',
  '<artifactId>import-first-pages</artifactId><version>1.0.0</version></project>'
].join(''));
for (const root of [maven, plain]) {
  fs.writeFileSync(path.join(root, 'src/main/java/fixture/App.java'),
    'package fixture; public class App { public static void main(String[] args) {} }\n');
  fs.writeFileSync(path.join(root, 'src/test/java/fixture/AppTest.java'),
    'package fixture; public class AppTest { }\n');
}
function manifest(root) {
  const entries = [];
  function visit(folder) {
    for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
      const file = path.join(folder, item.name);
      if (item.isDirectory()) {
        entries.push([path.relative(root, file).replaceAll('\\', '/') + '/', '<directory>']);
        visit(file);
      }
      else {
        assert.equal(item.isFile(), true, 'Fixture gained a non-file entry.');
        entries.push([path.relative(root, file).replaceAll('\\', '/'),
          crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]);
      }
    }
  }
  visit(root);
  return entries.sort(([a], [b]) => a.localeCompare(b));
}
const initialMaven = manifest(maven);
const initialPlain = manifest(plain);
fs.writeFileSync(path.join(profile, 'User/settings.json'), JSON.stringify({
  'security.workspace.trust.enabled': false,
  'telemetry.telemetryLevel': 'off', 'update.mode': 'none',
  'workbench.startupEditor': 'none', 'git.openRepositoryInParentFolders': 'never'
}));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'idea-import-first-pages-driver-043', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs',
  activationEvents: ['onStartupFinished'], extensionDependencies: ['rocketbrain-local.rocketbrain']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), `
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
exports.activate = async context => {
  try {
    const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');
    await extension.activate();
    await vscode.commands.executeCommand('rocketbrain.mode.intellij');
    fs.writeFileSync(process.env.RB_IMPORT_READY, JSON.stringify({
      extensionVersion: extension.packageJSON.version
    }));
    let busy = false;
    const timer = setInterval(async () => {
      if (fs.existsSync(process.env.RB_IMPORT_QUIT)) {
        clearInterval(timer);
        await vscode.commands.executeCommand('workbench.action.quit');
        return;
      }
      const folders = (vscode.workspace.workspaceFolders || []).map(folder => folder.uri.fsPath);
      fs.writeFileSync(process.env.RB_IMPORT_MONITOR, JSON.stringify({ at: Date.now(), folders }));
      if (busy) return;
      const requestName = fs.readdirSync(process.env.RB_IMPORT_COMMANDS).find(name => /^request-[a-z0-9-]+\\.json$/.test(name));
      if (!requestName) return;
      busy = true;
      const requestPath = path.join(process.env.RB_IMPORT_COMMANDS, requestName);
      const request = JSON.parse(fs.readFileSync(requestPath, 'utf8'));
      fs.unlinkSync(requestPath);
      try {
        if (request.kind !== 'existing' || ![process.env.RB_IMPORT_MAVEN, process.env.RB_IMPORT_PLAIN].includes(request.path))
          throw Error('The driver accepts only its two synthetic fixture directories.');
        const result = await vscode.commands.executeCommand('rocketbrain.java.projectFromExistingSources',
          { uri: vscode.Uri.file(request.path) });
        fs.writeFileSync(path.join(process.env.RB_IMPORT_RESPONSES, 'result-' + request.id + '.json'),
          JSON.stringify({ result, folders: (vscode.workspace.workspaceFolders || []).map(folder => folder.uri.fsPath) }));
      } catch (error) {
        fs.writeFileSync(path.join(process.env.RB_IMPORT_RESPONSES, 'result-' + request.id + '.json'),
          JSON.stringify({ error: String(error.stack || error) }));
      } finally { busy = false; }
    }, 150);
    context.subscriptions.push({ dispose: () => clearInterval(timer) });
  } catch (error) {
    fs.writeFileSync(process.env.RB_IMPORT_READY + '.error', String(error.stack || error));
  }
};
`);

const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'PATH', 'PATHEXT', 'COMSPEC',
  'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES',
  'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS']);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.has(key.toUpperCase())));
Object.assign(env, { RB_IMPORT_READY: readyFile, RB_IMPORT_MONITOR: monitorFile, RB_IMPORT_QUIT: quitFile,
  RB_IMPORT_COMMANDS: commandsDir, RB_IMPORT_RESPONSES: responsesDir,
  RB_IMPORT_MAVEN: maven, RB_IMPORT_PLAIN: plain,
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
function jsonFile(file) {
  if (!fs.existsSync(file)) return null;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
function nativeWindows(pid, started) {
  const output = execFileSync('pwsh', ['-NoProfile', '-File', path.join(__dirname, 'helpers/desktop-native-windows.ps1'),
    '-ExpectedPid', String(pid), '-ExpectedProcessPath', exe, '-NotBeforeUtc', started.toISOString()],
  { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  const data = JSON.parse(output);
  return Array.isArray(data) ? data : data ? [data] : [];
}
function nativeChooser(pid, started, title, action, hwnd = 0, selectedPath = '') {
  const output = execFileSync('pwsh', ['-NoProfile', '-File',
    path.join(__dirname, '../scripts/desktop-import-native-dialog.ps1'),
    '-ExpectedPid', String(pid), '-ExpectedProcessPath', exe,
    '-NotBeforeUtc', started.toISOString(), '-ExpectedTitle', title,
    '-Action', action, '-WindowHandle', String(hwnd), '-SelectedPath', selectedPath],
  { encoding: 'utf8', windowsHide: true, timeout: 20000 });
  return JSON.parse(output);
}
function requireMainWindow(pid, started, baselineHwnd) {
  const windows = nativeWindows(pid, started).filter(item => item.class === 'Chrome_WidgetWin_1' && item.clientWidth >= 800);
  assert.equal(windows.length, 1, 'Expected one new installed Rocketbrain workbench window.');
  if (baselineHwnd) assert.equal(windows[0].hwnd, baselineHwnd, 'The installed workbench HWND changed.');
  return windows[0];
}
async function noWorkspaceMutation(page, label) {
  await delay(300);
  const monitor = jsonFile(monitorFile);
  assert.ok(monitor?.at, 'The installed driver did not report workspace state.');
  assert.deepEqual(monitor.folders, [], `${label}: a workspace folder was opened.`);
  assert.deepEqual(manifest(maven), initialMaven, `${label}: the Maven fixture changed.`);
  assert.deepEqual(manifest(plain), initialPlain, `${label}: the plain fixture changed.`);
  const recent = await page.locator('.rb-home-recent-list').textContent();
  assert.ok(!recent?.includes(path.basename(maven)) && !recent?.includes(path.basename(plain)),
    `${label}: a cancelled fixture appeared in Recent Projects.`);
}
async function chooserAfterClick(pid, started, title) {
  const found = await waitFor(() => nativeChooser(pid, started, title, 'Inspect').dialog,
    15000, `The native ${title} chooser did not appear.`);
  assert.ok(found.hwnd > 0, 'The native chooser has no HWND.');
  return found;
}

async function main() {
  console.log('Evidence: ' + evidence);
  const started = new Date();
  const owned = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir', 'agents-extensions-dir',
    'agent-plugins-dir', 'extensions-download-dir'].map(name => `--${name}=${path.join(evidence, name)}`);
  const child = spawn(exe, ['--new-window', `--user-data-dir=${profile}`, ...owned,
    `--extensionDevelopmentPath=${driver}`, '--disable-workspace-trust', '--skip-welcome',
    '--skip-release-notes', '--disable-updates', '--disable-telemetry', '--disable-gpu',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'],
  { windowsHide: false, env });
  let endpoint, stopped, browser, page, output = '';
  const capture = chunk => {
    output = (output + chunk.toString()).slice(-12000);
    endpoint ||= output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  child.stdout.on('data', capture); child.stderr.on('data', capture);
  child.on('error', error => { stopped = { error }; });
  child.on('exit', code => { stopped = { code }; });
  try {
    await waitFor(() => endpoint || stopped, 90000, 'The installed app did not expose DevTools.');
    assert.ifError(stopped?.error);
    assert.ok(endpoint, 'The installed app exited before rendering.');
    browser = await chromium.connectOverCDP(endpoint);
    page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages())
        if (await candidate.locator('.rb-home-project-actions:visible').count()) return candidate;
    }, 90000, 'The installed IntelliJ Home did not render.');
    const importSettings = page.getByRole('dialog', { name: 'Import Settings' });
    if (await importSettings.count()) await importSettings.getByRole('button', { name: 'Skip Import' }).click();
    const ready = await waitFor(() => {
      if (fs.existsSync(readyFile + '.error')) throw Error(fs.readFileSync(readyFile + '.error', 'utf8'));
      return jsonFile(readyFile);
    }, 30000, 'The installed fixture driver did not activate.');
    assert.equal(ready.extensionVersion, product.rocketbrainDesktop.extensionVersion);
    const mainWindow = requireMainWindow(child.pid, started);
    fs.writeFileSync(path.join(evidence, 'installed-window.json'), JSON.stringify(mainWindow, null, 2));
    await noWorkspaceMutation(page, 'startup');

    // Home Open must be in the left Projects and Files action group, not just in the palette.
    const home = page.locator('.rb-home-sidebar:visible');
    const open = home.locator('.rb-home-project-actions').getByRole('button', { name: 'Open', exact: true });
    const homeRect = await home.boundingBox(), openRect = await open.boundingBox();
    assert.ok(homeRect && openRect && openRect.x >= homeRect.x &&
      openRect.x + openRect.width <= homeRect.x + homeRect.width &&
      openRect.y >= homeRect.y && openRect.y < homeRect.y + Math.min(280, homeRect.height),
    'Home Open was not in the upper left project action group.');
    requireMainWindow(child.pid, started, mainWindow.hwnd);
    await open.click();
    const openChooser = await chooserAfterClick(child.pid, started, 'Open File or Project');
    assert.ok(openChooser.buttons.some(button => /select folder/i.test(button.text.replaceAll('&', ''))),
      'Home Open chooser lacks Select Folder.');
    fs.writeFileSync(path.join(evidence, 'home-open-chooser.json'), JSON.stringify(openChooser, null, 2));
    nativeChooser(child.pid, started, 'Open File or Project', 'Cancel', openChooser.hwnd);
    await waitFor(() => !nativeChooser(child.pid, started, 'Open File or Project', 'Inspect').found,
      10000, 'Home Open chooser did not close on Cancel.');
    await noWorkspaceMutation(page, 'Home Open Cancel');
    await page.screenshot({ path: path.join(evidence, 'home-after-open-cancel.png') });

    // Click File > New > Project from Existing Sources in the actual menubar.
    requireMainWindow(child.pid, started, mainWindow.hwnd);
    const file = page.locator('[id="workbench.parts.titlebar"] .menubar-menu-button[aria-label="File"]:visible');
    await file.click();
    const newItem = page.getByRole('menuitem', { name: 'New', exact: true });
    await newItem.hover();
    const existingItem = page.getByRole('menuitem', { name: /Project from Existing Sources/ });
    await existingItem.waitFor({ state: 'visible', timeout: 10000 });
    await page.screenshot({ path: path.join(evidence, 'file-new-menu.png') });
    await existingItem.click();
    const importChooser = await chooserAfterClick(child.pid, started, 'Select Directory to Import');
    fs.writeFileSync(path.join(evidence, 'existing-sources-chooser.json'), JSON.stringify(importChooser, null, 2));
    nativeChooser(child.pid, started, 'Select Directory to Import', 'Select', importChooser.hwnd, maven);
    const method = page.locator('.rb-existing-sources-dialog:not(.rb-existing-sources-config-dialog):visible');
    await method.waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await method.getByRole('radio', { name: 'Import project from external model' }).isChecked(), true);
    assert.equal(await method.getByRole('radio', { name: 'Create project from existing sources' }).isEnabled(), true);
    assert.match(await method.textContent(), /Maven/);
    await page.screenshot({ path: path.join(evidence, 'maven-method.png') });
    await method.getByRole('button', { name: 'Cancel' }).click();
    await method.waitFor({ state: 'hidden' });
    await noWorkspaceMutation(page, 'Maven method Cancel');

    // The same installed command accepts a fixture URI so later pages can be checked
    // without repeating the OS picker. The first Maven path above still uses the real menu and chooser.
    fs.writeFileSync(path.join(commandsDir, 'request-plain.json'), JSON.stringify({
      id: 'plain', kind: 'existing', path: plain
    }));
    await method.waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await method.getByRole('radio', { name: 'Import project from external model' }).isDisabled(), true);
    assert.equal(await method.getByRole('radio', { name: 'Create project from existing sources' }).isChecked(), true);
    await method.getByRole('button', { name: 'Next' }).click();
    const config = page.locator('.rb-existing-sources-config-dialog:visible');
    await config.waitFor({ state: 'visible', timeout: 15000 });
    const name = config.getByRole('textbox', { name: 'Name' });
    const location = config.getByRole('textbox', { name: 'Location' });
    const format = config.getByRole('combobox', { name: 'Format' });
    assert.equal(await name.inputValue(), path.basename(plain));
    assert.equal(path.resolve(await location.inputValue()), plain);
    assert.equal(await format.inputValue(), 'directory');
    await name.fill('renamed-fixture');
    await format.selectOption('file');
    await config.getByRole('button', { name: 'Next' }).click();
    const roots = config.locator('section[aria-label="Source roots"]:visible');
    await roots.waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await roots.getByRole('checkbox', { name: 'src/main/java' }).isChecked(), true);
    assert.equal(await roots.getByRole('checkbox', { name: 'src/test/java' }).isChecked(), true);
    await page.screenshot({ path: path.join(evidence, 'plain-source-roots.png') });
    await config.getByRole('button', { name: 'Back' }).click();
    assert.equal(await name.inputValue(), 'renamed-fixture');
    assert.equal(await format.inputValue(), 'file');
    await noWorkspaceMutation(page, 'source roots Back');
    await config.getByRole('button', { name: 'Back' }).click();
    await method.waitFor({ state: 'visible', timeout: 15000 });
    await noWorkspaceMutation(page, 'configuration Back');
    await method.getByRole('radio', { name: 'Create project from existing sources' }).check();
    await method.getByRole('button', { name: 'Next' }).click();
    await config.waitFor({ state: 'visible', timeout: 15000 });
    await config.getByRole('button', { name: 'Cancel' }).click();
    const plainResult = await waitFor(() => jsonFile(path.join(responsesDir, 'result-plain.json')),
      30000, 'The plain source Cancel did not return.');
    assert.ifError(plainResult.error && new Error(plainResult.error));
    assert.deepEqual(plainResult.result && { status: plainResult.result.status, step: plainResult.result.step },
      { status: 'cancelled', step: 'configuration' });
    assert.deepEqual(plainResult.folders, []);
    await noWorkspaceMutation(page, 'plain source Cancel');

    fs.writeFileSync(path.join(commandsDir, 'request-external.json'), JSON.stringify({
      id: 'external', kind: 'existing', path: maven
    }));
    await method.waitFor({ state: 'visible', timeout: 15000 });
    await method.getByRole('radio', { name: 'Import project from external model' }).check();
    assert.match(await method.textContent(), /Maven/);
    await method.getByRole('button', { name: 'Next' }).click();
    const external = await waitFor(() => jsonFile(path.join(responsesDir, 'result-external.json')),
      30000, 'The Maven external-model branch did not return.');
    assert.ifError(external.error && new Error(external.error));
    assert.equal(external.result?.status, 'awaiting-configuration');
    assert.equal(external.result?.branch, 'external');
    assert.equal(external.result?.model?.model, 'maven');
    assert.deepEqual(external.folders, []);
    await noWorkspaceMutation(page, 'Maven external review');
    fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({
      installedVersion: product.rocketbrainDesktop.version,
      extensionVersion: ready.extensionVersion, mainWindow,
      homeOpenLocation: { homeRect, openRect },
      homeOpenChooser: openChooser, existingSourcesChooser: importChooser,
      menuToMavenMethod: true, plainSourceBackAndCancel: true,
      mavenExternalReview: { status: external.result.status, branch: external.result.branch,
        model: external.result.model.model }, workspaceUnchanged: true
    }, null, 2));
    console.log('PASS ' + path.join(evidence, 'assertions.json'));
  } catch (error) {
    await page?.screenshot({ path: path.join(evidence, 'failed.png') }).catch(() => {});
    try {
      fs.writeFileSync(path.join(evidence, 'failure-native-windows.json'),
        JSON.stringify(nativeWindows(child.pid, started), null, 2));
    } catch { /* The verified process may have already exited. */ }
    fs.writeFileSync(path.join(evidence, 'failure.txt'), error.stack || String(error));
    throw error;
  } finally {
    await browser?.close().catch(() => {});
    fs.writeFileSync(quitFile, '');
    try { await waitFor(() => stopped, 30000, 'The isolated app did not exit.'); }
    catch { if (!stopped) child.kill(); }
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
