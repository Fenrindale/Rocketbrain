'use strict';

// Opt-in Project Space input check. Never targets the user's regular profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');

const [installed, evidenceParent, expectedVersion] = process.argv.slice(2);
assert.ok(installed && evidenceParent,
  'Usage: RB_PROJECT_PREVIEW_QA=1 node test/project-preview-installed.cjs <isolated Rocketbrain.exe> <research/captures directory> [version]');
assert.equal(process.env.RB_PROJECT_PREVIEW_QA, '1', 'Set RB_PROJECT_PREVIEW_QA=1 for this opt-in UI check.');
const exe = fs.realpathSync(installed);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const installation = path.dirname(exe);
assert.ok(fs.statSync(path.join(installation, '.rocketbrain-isolated')).isFile(),
  'Use an installer-created isolated Rocketbrain installation.');
const product = JSON.parse(fs.readFileSync(path.join(installation, 'resources/app/product.json'), 'utf8'));
assert.equal(product.nameShort, 'Rocketbrain');
assert.match(product.rocketbrainDesktop?.version || '', /^\d+\.\d+\.\d+$/);
assert.match(product.rocketbrainDesktop?.extensionVersion || '', /^\d+\.\d+\.\d+$/);
if (expectedVersion) assert.equal(product.rocketbrainDesktop.version, expectedVersion);
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');

const privateRoot = path.resolve(__dirname, '../research/captures');
fs.mkdirSync(privateRoot, { recursive: true });
assert.ok(fs.statSync(evidenceParent).isDirectory(), 'Create the ignored evidence parent before running this check.');
const privateReal = fs.realpathSync(privateRoot);
const parentReal = fs.realpathSync(evidenceParent);
assert.ok(parentReal.toLowerCase() === privateReal.toLowerCase() ||
  parentReal.toLowerCase().startsWith(privateReal.toLowerCase() + path.sep),
  'Keep installed UI evidence under this worktree\'s ignored research/captures directory.');
const evidence = fs.mkdtempSync(path.join(parentReal, 'project-preview-077-'));
const profile = path.join(evidence, 'profile');
const project = path.join(evidence, 'project');
const driver = path.join(evidence, 'driver');
const readyFile = path.join(evidence, 'ready.json');
const monitorFile = path.join(evidence, 'monitor.json');
const quitFile = path.join(evidence, 'quit');
for (const folder of [project, path.join(profile, 'User'), driver]) fs.mkdirSync(folder, { recursive: true });
const fixtureName = 'PreviewProbe.java';
const source = [
  'public class PreviewProbe {',
  '  public static String message() {',
  '    return "& <b> is text";',
  '  }',
  '  // Last line of the Space preview is visible.',
  '}'
].join('\n');
fs.writeFileSync(path.join(project, fixtureName), source);
fs.writeFileSync(path.join(project, 'pom.xml'), [
  '<project xmlns="http://maven.apache.org/POM/4.0.0">',
  '<modelVersion>4.0.0</modelVersion><groupId>fixture</groupId>',
  '<artifactId>project-preview-077</artifactId><version>1.0.0</version></project>'
].join(''));
fs.writeFileSync(path.join(profile, 'User/settings.json'), JSON.stringify({
  'security.workspace.trust.enabled': false,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none',
  'workbench.startupEditor': 'none',
  'git.openRepositoryInParentFolders': 'never'
}, null, 2));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'project-preview-driver-077', version: '1.0.0',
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
    await vscode.commands.executeCommand('rocketbrain.project.focus');
    fs.writeFileSync(process.env.RB_PREVIEW_READY, JSON.stringify({
      extensionVersion: extension.packageJSON.version,
      project: vscode.workspace.workspaceFolders?.[0]?.name || null,
      trusted: vscode.workspace.isTrusted
    }));
    const timer = setInterval(() => {
      if (fs.existsSync(process.env.RB_PREVIEW_QUIT)) {
        clearInterval(timer);
        void vscode.commands.executeCommand('workbench.action.quit');
        return;
      }
      fs.writeFileSync(process.env.RB_PREVIEW_MONITOR + '.tmp', JSON.stringify({
        activeEditor: vscode.window.activeTextEditor?.document.uri.fsPath || null,
        tabCount: vscode.window.tabGroups.all.reduce((count, group) => count + group.tabs.length, 0)
      }));
      fs.renameSync(process.env.RB_PREVIEW_MONITOR + '.tmp', process.env.RB_PREVIEW_MONITOR);
    }, 300);
    context.subscriptions.push({ dispose: () => clearInterval(timer) });
  } catch (error) {
    fs.writeFileSync(process.env.RB_PREVIEW_READY + '.error', String(error.stack || error));
  }
};
`);
// The isolated app receives only OS variables needed to start, never cloud or DB credentials.
const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'PATH', 'PATHEXT', 'COMSPEC',
  'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES',
  'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS']);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.has(key.toUpperCase())));
Object.assign(env, { RB_PREVIEW_READY: readyFile, RB_PREVIEW_MONITOR: monitorFile, RB_PREVIEW_QUIT: quitFile,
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
function readJson(file) { return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null; }
function windows(pid, started) {
  const raw = execFileSync('pwsh', ['-NoProfile', '-File',
    path.join(__dirname, 'helpers/desktop-native-windows.ps1'), '-ExpectedPid', String(pid),
    '-ExpectedProcessPath', exe, '-NotBeforeUtc', started.toISOString()],
  { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  const data = JSON.parse(raw);
  return Array.isArray(data) ? data : data ? [data] : [];
}
async function ensureProjectFile(page) {
  const sidebar = page.locator('.part.sidebar');
  const file = sidebar.getByRole('treeitem', { name: new RegExp(fixtureName.replace('.', '\\.')) });
  if (!await file.count()) {
    const root = sidebar.getByRole('treeitem', { name: /^project(?:\s|$)/i }).first();
    await root.waitFor({ state: 'visible', timeout: 15000 });
    await root.click();
    await page.keyboard.press('ArrowRight');
  }
  await file.waitFor({ state: 'visible', timeout: 30000 });
  return file;
}
async function openPreview(page, file) {
  // A second click within 600 ms is intentionally treated as a double-click by Project.
  await delay(650);
  await file.click();
  await page.keyboard.press('Space');
  const popup = page.getByRole('dialog', { name: `Preview: ${fixtureName}` });
  await popup.waitFor({ state: 'visible', timeout: 15000 });
  return popup;
}

async function main() {
  console.log('Evidence: ' + evidence);
  const started = new Date();
  const isolated = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir',
    'agents-extensions-dir', 'agent-plugins-dir', 'extensions-download-dir']
    .map(name => `--${name}=${path.join(evidence, name)}`);
  const child = spawn(exe, [project, '--new-window', `--user-data-dir=${profile}`, ...isolated,
    `--extensionDevelopmentPath=${driver}`, '--disable-workspace-trust', '--skip-welcome',
    '--skip-release-notes', '--disable-telemetry', '--disable-gpu',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'],
  { windowsHide: false, env });
  let endpoint, stopped, output = '', browser, page;
  const capture = chunk => {
    output = (output + chunk.toString()).slice(-12000);
    endpoint ||= output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  child.stdout.on('data', capture); child.stderr.on('data', capture);
  child.on('error', error => { stopped = { error: error.message }; });
  child.on('exit', code => { stopped = { code }; });
  try {
    await waitFor(() => endpoint || stopped, 90000, 'The installed app did not expose DevTools.');
    assert.ifError(stopped?.error);
    assert.ok(endpoint, 'The installed app exited before rendering.');
    browser = await chromium.connectOverCDP(endpoint);
    page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages())
        if (await candidate.locator('.rb-workbench-tool-rail:visible').count()) return candidate;
    }, 90000, 'The isolated workbench did not render.');
    const importDialog = page.getByRole('dialog', { name: 'Import Settings' });
    if (await importDialog.count()) await importDialog.getByRole('button', { name: 'Skip Import' }).click();
    else {
      const overlay = page.locator('.rb-first-run-backdrop:visible');
      if (await overlay.count()) await overlay.getByRole('button', { name: /Skip Import/i }).click();
    }
    const ready = await waitFor(() => {
      if (fs.existsSync(readyFile + '.error')) throw Error(fs.readFileSync(readyFile + '.error', 'utf8'));
      return readJson(readyFile);
    }, 90000, 'The bundled extension did not activate.');
    assert.equal(ready.extensionVersion, product.rocketbrainDesktop.extensionVersion);
    assert.equal(ready.project, 'project');
    assert.equal(ready.trusted, true);
    const nativeWindows = windows(child.pid, started);
    assert.ok(nativeWindows.length >= 1, 'The isolated Rocketbrain OS window was not found.');
    const projectButton = page.locator('.rb-workbench-tool-rail button[aria-label="Project"]');
    await projectButton.waitFor({ state: 'visible', timeout: 15000 });
    const projectHeader = page.locator('.rb-tool-header-options[aria-label="Options for Project"]:visible');
    if (!await projectHeader.count())
      await projectButton.click();
    await projectHeader.waitFor({ state: 'visible', timeout: 15000 });
    const file = await ensureProjectFile(page);
    const fileTab = page.locator('[id="workbench.parts.editor"] .tabs-container .tab')
      .filter({ hasText: fixtureName });
    assert.equal(await fileTab.count(), 0, 'Fixture editor was open before Space.');
    let popup = await openPreview(page, file);
    const firstGeometry = { row: await file.boundingBox(), popup: await popup.boundingBox() };
    assert.ok(firstGeometry.row && firstGeometry.popup, 'Project row or preview has no screen bounds.');
    assert.ok(firstGeometry.popup.x >= 0 && firstGeometry.popup.y >= 0,
      'The popup is outside the workbench viewport.');
    const lines = await popup.locator('.rb-project-space-code').allTextContents();
    assert.deepEqual(lines, source.split('\n'), 'Space did not show the complete disposable source.');
    assert.equal(await popup.locator('.rb-project-space-code b').count(), 0,
      'Source text was treated as markup.');
    assert.equal(await fileTab.count(), 0, 'Space opened an editor tab.');
    await page.screenshot({ path: path.join(evidence, 'space-popup.png') });

    await page.keyboard.press('Escape');
    await popup.waitFor({ state: 'hidden', timeout: 10000 });
    assert.equal(await fileTab.count(), 0, 'Escape opened an editor tab.');
    popup = await openPreview(page, file);
    const editorArea = page.locator('[id="workbench.parts.editor"]');
    const editorBounds = await editorArea.boundingBox();
    assert.ok(editorBounds, 'No editor area is available for an outside click.');
    await page.mouse.click(editorBounds.x + editorBounds.width - 20,
      editorBounds.y + Math.min(80, editorBounds.height / 2));
    await popup.waitFor({ state: 'hidden', timeout: 10000 });
    assert.equal(await fileTab.count(), 0, 'Outside click opened an editor tab.');

    popup = await openPreview(page, file);
    await popup.getByRole('button', { name: 'Open in Editor' }).click();
    await popup.waitFor({ state: 'hidden', timeout: 10000 });
    await fileTab.waitFor({ state: 'visible', timeout: 15000 });
    const active = await waitFor(() => readJson(monitorFile)?.activeEditor?.endsWith(fixtureName) &&
      readJson(monitorFile), 10000, 'Open in Editor did not activate the disposable Java file.');
    await page.screenshot({ path: path.join(evidence, 'opened-editor.png') });
    fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({
      desktopVersion: product.rocketbrainDesktop.version,
      extensionVersion: ready.extensionVersion,
      isolatedProcessVerified: true,
      fixture: fixtureName,
      spacePreviewVisibleWithoutTab: true,
      completeSourceAndEscapingVerified: true,
      escapeClosesWithoutTab: true,
      outsideClickClosesWithoutTab: true,
      openInEditorCreatesTab: true,
      activeEditorIsFixture: active.activeEditor.endsWith(fixtureName),
      geometry: firstGeometry,
      nativeWindowCount: nativeWindows.length
    }, null, 2));
    console.log('PASS ' + path.join(evidence, 'assertions.json'));
  } catch (error) {
    await page?.screenshot({ path: path.join(evidence, 'failure.png'), timeout: 5000 }).catch(() => {});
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
