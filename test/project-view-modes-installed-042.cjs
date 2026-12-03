'use strict';

// Opt-in installed Windows check. It opens only a disposable project and its own profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');

const [installed, outputParent, expectedVersion] = process.argv.slice(2);
assert.ok(installed && outputParent,
  'Usage: node test/project-view-modes-installed-042.cjs <isolated Rocketbrain.exe> <ignored evidence directory> [version]');
const exe = fs.realpathSync(installed);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const installation = path.dirname(exe);
assert.ok(fs.statSync(path.join(installation, '.rocketbrain-isolated')).isFile(),
  'This check requires an installer-created isolated installation.');
const product = JSON.parse(fs.readFileSync(path.join(installation, 'resources/app/product.json'), 'utf8'));
assert.equal(product.nameShort, 'Rocketbrain');
assert.match(product.rocketbrainDesktop?.version || '', /^\d+\.\d+\.\d+$/);
if (expectedVersion) assert.equal(product.rocketbrainDesktop.version, expectedVersion);
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');
fs.mkdirSync(outputParent, { recursive: true });
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(outputParent), 'project-modes-042-'));
const project = path.join(evidence, 'project');
const profile = path.join(evidence, 'profile');
const driver = path.join(evidence, 'driver');
const readyFile = path.join(evidence, 'ready.json');
const quitFile = path.join(evidence, 'quit');
for (const folder of [project, path.join(profile, 'User'), driver]) fs.mkdirSync(folder, { recursive: true });
fs.writeFileSync(path.join(project, 'pom.xml'), [
  '<project xmlns="http://maven.apache.org/POM/4.0.0">',
  '<modelVersion>4.0.0</modelVersion><groupId>fixture</groupId>',
  '<artifactId>project-modes-042</artifactId><version>1.0.0</version></project>'
].join(''));
fs.writeFileSync(path.join(profile, 'User/settings.json'), JSON.stringify({
  'security.workspace.trust.enabled': false, 'telemetry.telemetryLevel': 'off',
  'update.mode': 'none', 'workbench.startupEditor': 'none',
  'git.openRepositoryInParentFolders': 'never'
}));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'project-modes-driver-042', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs',
  activationEvents: ['onStartupFinished'], extensionDependencies: ['rocketbrain-local.rocketbrain']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), `
const fs = require('node:fs');
const vscode = require('vscode');
exports.activate = async context => {
  try {
    const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');
    await extension.activate();
    await vscode.commands.executeCommand('rocketbrain.mode.intellij');
    const document = await vscode.workspace.openTextDocument(
      vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'pom.xml'));
    await vscode.window.showTextDocument(document);
    fs.writeFileSync(process.env.RB_PROJECT_MODES_READY, JSON.stringify({
      extensionVersion: extension.packageJSON.version,
      project: vscode.workspace.workspaceFolders?.[0]?.name || null
    }));
    const timer = setInterval(() => {
      if (!fs.existsSync(process.env.RB_PROJECT_MODES_QUIT)) return;
      clearInterval(timer);
      vscode.commands.executeCommand('workbench.action.quit');
    }, 150);
    context.subscriptions.push({ dispose: () => clearInterval(timer) });
  } catch (error) {
    fs.writeFileSync(process.env.RB_PROJECT_MODES_READY + '.error', String(error.stack || error));
  }
};
`);
const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'PATH', 'PATHEXT', 'COMSPEC',
  'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES',
  'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS']);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.has(key.toUpperCase())));
Object.assign(env, { RB_PROJECT_MODES_READY: readyFile, RB_PROJECT_MODES_QUIT: quitFile,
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
function windows(pid, started) {
  const raw = execFileSync('pwsh', ['-NoProfile', '-File', path.join(__dirname, 'helpers/desktop-native-windows.ps1'),
    '-ExpectedPid', String(pid), '-ExpectedProcessPath', exe, '-NotBeforeUtc', started.toISOString()],
  { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  const data = JSON.parse(raw);
  return Array.isArray(data) ? data : data ? [data] : [];
}
async function auxiliaryPage(browser, mode) {
  return waitFor(async () => {
    for (const context of browser.contexts()) for (const page of context.pages()) {
      if (await page.locator('.rb-project-detached.rb-project-' + mode).count()) return page;
    }
  }, 20000, `The ${mode} Project window did not render.`);
}
async function chooseMode(page, option, detached = false) {
  const options = detached ? page.locator('.rb-project-detached-options:visible') :
    page.locator('.rb-tool-header-options[aria-label="Options for Project"]:visible');
  await options.waitFor({ timeout: 15000 });
  await options.click();
  const menu = page.getByRole('menu', { name: 'Project tool window' });
  await menu.getByRole('menuitem', { name: 'View Mode' }).click();
  const items = menu.getByRole('menu', { name: 'View Mode' });
  assert.deepEqual(await items.getByRole('menuitemradio').allTextContents(),
    ['Dock Pinned', 'Dock Unpinned', 'Undock', 'Float', 'Window']);
  await items.getByRole('menuitemradio', { name: option, exact: true }).click();
}
async function main() {
  const started = new Date();
  const owned = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir', 'agents-extensions-dir',
    'agent-plugins-dir', 'extensions-download-dir'].map(name => `--${name}=${path.join(evidence, name)}`);
  const child = spawn(exe, [project, '--new-window', `--user-data-dir=${profile}`, ...owned,
    `--extensionDevelopmentPath=${driver}`, '--disable-workspace-trust', '--skip-welcome',
    '--skip-release-notes', '--disable-telemetry', '--disable-gpu',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'],
  { windowsHide: false, env });
  let endpoint, stopped, output = '', browser, page;
  const rendererDiagnostics = [];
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
        if (await candidate.locator('.rb-workbench-tool-rail:visible').count()) return candidate;
    }, 90000, 'The main workbench did not render.');
    page.on('pageerror', error => rendererDiagnostics.push(['pageerror', String(error)]));
    page.on('console', message => {
      if (message.type() === 'error') rendererDiagnostics.push(['console', message.text()]);
    });
    const importDialog = page.getByRole('dialog', { name: 'Import Settings' });
    if (await importDialog.count()) await importDialog.getByRole('button', { name: 'Skip Import' }).click();
    else {
      const overlay = page.locator('.rb-first-run-backdrop:visible');
      if (await overlay.count()) await overlay.getByRole('button', { name: /Skip Import/i }).click();
    }
    const ready = await waitFor(() => {
      if (fs.existsSync(readyFile + '.error')) throw Error(fs.readFileSync(readyFile + '.error', 'utf8'));
      return fs.existsSync(readyFile) && JSON.parse(fs.readFileSync(readyFile, 'utf8'));
    }, 90000, 'The bundled extension did not activate.');
    assert.equal(ready.extensionVersion, product.rocketbrainDesktop.extensionVersion);
    assert.equal(ready.project, 'project');
    const baseline = windows(child.pid, started);
    assert.ok(baseline.length >= 1, 'The main OS window was not found.');
    await page.screenshot({ path: path.join(evidence, 'dock-pinned.png') });

    await chooseMode(page, 'Dock Unpinned');
    const projectHeader = page.locator('.rb-tool-header-options[aria-label="Options for Project"]:visible');
    await projectHeader.waitFor({ timeout: 10000 });
    const editorForUnpinned = page.locator('[id="workbench.parts.editor"] .monaco-editor:visible').first();
    const unpinnedFocusTarget = await editorForUnpinned.boundingBox();
    assert.ok(unpinnedFocusTarget, 'The disposable editor did not render for Dock Unpinned.');
    await page.mouse.click(unpinnedFocusTarget.x + unpinnedFocusTarget.width - 80,
      unpinnedFocusTarget.y + 100);
    await projectHeader.waitFor({ state: 'hidden', timeout: 10000 });
    await page.locator('.rb-workbench-tool-rail button[aria-label="Project"]').click();
    await projectHeader.waitFor({ state: 'visible', timeout: 10000 });
    await chooseMode(page, 'Dock Pinned');
    await projectHeader.waitFor({ state: 'visible', timeout: 10000 });
    await page.screenshot({ path: path.join(evidence, 'dock-unpinned-restored.png') });

    await chooseMode(page, 'Undock');
    const undock = page.locator('.rb-project-detached.rb-project-undock:visible');
    await undock.waitFor({ timeout: 15000 });
    const undockRect = await undock.boundingBox();
    const editorRect = await page.locator('[id="workbench.parts.editor"]').boundingBox();
    fs.writeFileSync(path.join(evidence, 'undock-geometry.json'), JSON.stringify({ undockRect, editorRect }, null, 2));
    assert.ok(undockRect && editorRect && undockRect.x >= editorRect.x - 10 &&
      undockRect.x < editorRect.x + editorRect.width,
    `Undock did not overlay the editor area: ${JSON.stringify({ undockRect, editorRect })}`);
    assert.equal(windows(child.pid, started).length, baseline.length, 'Undock opened an OS window.');
    await page.screenshot({ path: path.join(evidence, 'undock.png') });
    const editor = page.locator('[id="workbench.parts.editor"] .monaco-editor:visible').first();
    const focusTarget = await editor.boundingBox();
    assert.ok(focusTarget && focusTarget.width > undockRect.width + 120,
      'The disposable editor has no uncovered focus target.');
    await page.mouse.click(focusTarget.x + focusTarget.width - 80, focusTarget.y + 100);
    await undock.waitFor({ state: 'hidden', timeout: 10000 });
    await page.locator('.rb-workbench-tool-rail button[aria-label="Project"]').click();
    await undock.waitFor({ state: 'visible', timeout: 10000 });
    await chooseMode(page, 'Dock Pinned', true);
    await page.locator('.rb-tool-header-options[aria-label="Options for Project"]:visible').waitFor();

    await chooseMode(page, 'Float');
    let floatingPage = await auxiliaryPage(browser, 'float');
    const floating = await waitFor(() => {
      const found = windows(child.pid, started).filter(item => !baseline.some(base => base.hwnd === item.hwnd));
      return found.length === 1 && found[0];
    }, 20000, 'Float did not create one OS window.');
    await floatingPage.screenshot({ path: path.join(evidence, 'float.png') });
    fs.writeFileSync(path.join(evidence, 'float-window.json'), JSON.stringify(floating, null, 2));
    assert.ok(floating.clientTopInset <= 2,
      `Float has a visible native titlebar: ${JSON.stringify(floating)}`);
    const floatingHeader = await floatingPage.locator('.rb-project-detached-header').evaluate(element => ({
      height: element.getBoundingClientRect().height,
      buttonWidth: getComputedStyle(element.querySelector('.rb-project-detached-hide')).width
    }));
    assert.ok(floatingHeader.height >= 31 && floatingHeader.height <= 33 && floatingHeader.buttonWidth === '26px',
      `Float Project header is not styled: ${JSON.stringify(floatingHeader)}`);
    await floatingPage.locator('.rb-project-detached-hide:visible').click();
    await waitFor(() => !windows(child.pid, started).some(item => item.hwnd === floating.hwnd),
      10000, 'Hide did not close the Float window.');
    await page.locator('.rb-workbench-tool-rail button[aria-label="Project"]').click();
    floatingPage = await auxiliaryPage(browser, 'float');
    await chooseMode(floatingPage, 'Window', true);
    const separatePage = await auxiliaryPage(browser, 'window');
    const separate = await waitFor(() => {
      const found = windows(child.pid, started).filter(item => !baseline.some(base => base.hwnd === item.hwnd));
      return found.length === 1 && found[0];
    }, 20000, 'Window did not create one OS window.');
    assert.ok(separate.clientTopInset >= 20,
      `Window lacks native OS title controls: ${JSON.stringify(separate)}`);
    const windowHeader = await separatePage.locator('.rb-project-detached-header').evaluate(element => ({
      height: element.getBoundingClientRect().height,
      buttonWidth: getComputedStyle(element.querySelector('.rb-project-detached-hide')).width
    }));
    assert.ok(windowHeader.height >= 31 && windowHeader.height <= 33 && windowHeader.buttonWidth === '26px',
      `Window Project header is not styled: ${JSON.stringify(windowHeader)}`);
    await separatePage.screenshot({ path: path.join(evidence, 'window.png') });
    const nativeKey = execFileSync('pwsh', ['-NoProfile', '-File',
      path.join(__dirname, 'helpers/desktop-native-key.ps1'), '-ExpectedPid', String(child.pid),
      '-ExpectedProcessPath', exe, '-NotBeforeUtc', started.toISOString(),
      '-WindowHandle', String(separate.hwnd), '-Key', 'AltF4'],
    { encoding: 'utf8', windowsHide: true, timeout: 15000 });
    fs.writeFileSync(path.join(evidence, 'window-alt-f4.json'), nativeKey);
    await waitFor(() => !windows(child.pid, started).some(item => item.hwnd === separate.hwnd),
      10000, 'Alt+F4 did not close only the Project Window.');
    assert.ok(windows(child.pid, started).some(item => baseline.some(base => base.hwnd === item.hwnd)),
      'Closing Project Window also closed the main window.');
    const projectState = async () => page.evaluate(() => ({
      mode: localStorage.getItem('rocketbrain.workbench.projectToolWindowViewMode.v1'),
      open: localStorage.getItem('rocketbrain.workbench.projectDetachedOpen.v1'),
      button: document.querySelector('.rb-workbench-tool-rail button[aria-label="Project"]')?.outerHTML
    }));
    const beforeRestore = await projectState();
    await page.locator('.rb-workbench-tool-rail button[aria-label="Project"]').click();
    await delay(500);
    fs.writeFileSync(path.join(evidence, 'window-restore-state.json'), JSON.stringify({
      beforeRestore, afterRestore: await projectState(), windows: windows(child.pid, started),
      pages: await Promise.all(browser.contexts().flatMap(context => context.pages()).map(async candidate => ({
        url: candidate.url(), detached: await candidate.locator('.rb-project-detached').count()
      })))
    }, null, 2));
    await auxiliaryPage(browser, 'window');
    fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({
      version: product.rocketbrainDesktop.version, extensionVersion: ready.extensionVersion,
      dockPinned: true, dockUnpinnedHidesAndRestores: true,
      undockOverlayAndFocusHide: true, floatFrameless: true,
      windowNativeCaption: true, windowAltF4AndRailRestore: true,
      osWindows: { baseline, floating, separate }
    }, null, 2));
    console.log(`PASS ${path.join(evidence, 'assertions.json')}`);
  } catch (error) {
    await page?.screenshot({ path: path.join(evidence, 'failed.png') }).catch(() => {});
    fs.writeFileSync(path.join(evidence, 'renderer-diagnostics.json'), JSON.stringify({
      rendererDiagnostics,
      notices: page ? await page.locator('[role="alert"]').allTextContents().catch(() => []) : [],
      pages: browser ? browser.contexts().flatMap(context => context.pages()).map(candidate => candidate.url()) : []
    }, null, 2));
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
