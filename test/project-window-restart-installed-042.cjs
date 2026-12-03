'use strict';

// Opt-in restart check. Reuses only a successful disposable Project View Mode profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');

const [installed, previousEvidenceArg, outputParent] = process.argv.slice(2);
assert.ok(installed && previousEvidenceArg && outputParent,
  'Usage: node test/project-window-restart-installed-042.cjs <isolated Rocketbrain.exe> <successful project-modes-042 evidence dir> <ignored new evidence dir>');
assert.equal(process.env.RB_PROJECT_RESTART_QA, '1', 'Set RB_PROJECT_RESTART_QA=1 for this opt-in restart check.');
const exe = fs.realpathSync(installed);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const installation = path.dirname(exe);
assert.ok(fs.statSync(path.join(installation, '.rocketbrain-isolated')).isFile(),
  'The executable must come from an isolated Rocketbrain installation.');
const product = JSON.parse(fs.readFileSync(path.join(installation, 'resources/app/product.json'), 'utf8'));
assert.equal(product.nameShort, 'Rocketbrain');
assert.match(product.rocketbrainDesktop?.version || '', /^\d+\.\d+\.\d+$/);

const previous = fs.realpathSync(previousEvidenceArg);
assert.match(path.basename(previous), /^project-modes-042-[\w-]+$/,
  'Use a disposable Project View Mode QA evidence directory.');
function ownedDirectory(name) {
  const candidate = path.join(previous, name);
  assert.ok(fs.lstatSync(candidate).isDirectory(), `Missing disposable ${name} directory.`);
  assert.equal(fs.realpathSync(candidate).toLowerCase(), candidate.toLowerCase(),
    `The disposable ${name} directory must not be a link.`);
  return candidate;
}
const profile = ownedDirectory('profile');
const project = ownedDirectory('project');
for (const name of ['extensions-dir', 'shared-data-dir']) ownedDirectory(name);
const earlier = JSON.parse(fs.readFileSync(path.join(previous, 'assertions.json'), 'utf8'));
assert.equal(earlier.version, product.rocketbrainDesktop.version);
assert.equal(earlier.extensionVersion, product.rocketbrainDesktop.extensionVersion);
assert.equal(earlier.windowNativeCaption, true);
assert.equal(earlier.windowAltF4AndRailRestore, true);
const priorState = JSON.parse(fs.readFileSync(path.join(previous, 'window-restore-state.json'), 'utf8'));
assert.equal(priorState.afterRestore?.mode, 'window');
assert.equal(priorState.afterRestore?.open, 'true');
assert.equal(JSON.parse(fs.readFileSync(path.join(previous, 'ready.json'), 'utf8')).project, 'project');
const settings = JSON.parse(fs.readFileSync(path.join(profile, 'User/settings.json'), 'utf8'));
assert.equal(settings['security.workspace.trust.enabled'], false);
assert.equal(settings['telemetry.telemetryLevel'], 'off');
assert.match(fs.readFileSync(path.join(project, 'pom.xml'), 'utf8'),
  /^<project xmlns="http:\/\/maven\.apache\.org\/POM\/4\.0\.0">.*<artifactId>project-modes-042<\/artifactId>.*<\/project>$/);
const processCheck = path.join(__dirname, 'helpers/desktop-profile-processes.ps1');
function activeProfileProcesses() {
  return JSON.parse(execFileSync('pwsh', ['-NoProfile', '-File', processCheck,
    '-ExpectedProcessPath', exe, '-ExpectedProfilePath', profile],
  { encoding: 'utf8', windowsHide: true, timeout: 15000 }));
}
assert.deepEqual(activeProfileProcesses(), [], 'The previous isolated profile still has a running Rocketbrain process.');

const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');
fs.mkdirSync(outputParent, { recursive: true });
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(outputParent), 'project-restart-042-'));
const driver = path.join(evidence, 'driver');
const readyFile = path.join(evidence, 'driver-ready.json');
const quitFile = path.join(evidence, 'quit');
fs.mkdirSync(driver);
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'project-restart-driver-042', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs', activationEvents: ['onStartupFinished']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), `
const fs = require('node:fs');
const vscode = require('vscode');
exports.activate = context => {
  fs.writeFileSync(process.env.RB_PROJECT_RESTART_READY, JSON.stringify({
    project: vscode.workspace.workspaceFolders?.[0]?.name || null,
    extensionVersion: vscode.extensions.getExtension('rocketbrain-local.rocketbrain')?.packageJSON.version || null
  }));
  const timer = setInterval(() => {
    if (!fs.existsSync(process.env.RB_PROJECT_RESTART_QUIT)) return;
    clearInterval(timer);
    vscode.commands.executeCommand('workbench.action.quit');
  }, 150);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
};
`);
const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'PATH', 'PATHEXT', 'COMSPEC',
  'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES',
  'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS']);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.has(key.toUpperCase())));
Object.assign(env, { RB_PROJECT_RESTART_READY: readyFile, RB_PROJECT_RESTART_QUIT: quitFile,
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
async function main() {
  const started = new Date();
  const reuse = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir', 'agents-extensions-dir',
    'agent-plugins-dir', 'extensions-download-dir'].map(name => {
    const earlierDirectory = path.join(previous, name);
    return `--${name}=${fs.existsSync(earlierDirectory) ? ownedDirectory(name) : path.join(evidence, name)}`;
  });
  const child = spawn(exe, [project, '--new-window', `--user-data-dir=${profile}`, ...reuse,
    `--extensionDevelopmentPath=${driver}`, '--disable-workspace-trust', '--skip-welcome',
    '--skip-release-notes', '--disable-telemetry', '--disable-gpu',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'],
  { windowsHide: false, env });
  let endpoint, stopped, output = '', browser, mainPage, projectPage;
  const capture = chunk => {
    output = (output + chunk.toString()).slice(-12000);
    endpoint ||= output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  child.stdout.on('data', capture); child.stderr.on('data', capture);
  child.on('error', error => { stopped = { error }; });
  child.on('exit', code => { stopped = { code }; });
  try {
    await waitFor(() => endpoint || stopped, 90000, 'The restarted app did not expose DevTools.');
    assert.ifError(stopped?.error);
    assert.ok(endpoint, 'The restarted app exited before rendering.');
    browser = await chromium.connectOverCDP(endpoint);
    mainPage = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages())
        if (await candidate.locator('.rb-workbench-tool-rail:visible').count()) return candidate;
    }, 90000, 'The restarted main workbench did not render.');
    assert.equal(await mainPage.locator('.rb-first-run-backdrop:visible').count(), 0,
      'The reused profile showed first-run setup again.');
    const ready = await waitFor(() => fs.existsSync(readyFile) &&
      JSON.parse(fs.readFileSync(readyFile, 'utf8')), 90000, 'The isolated restart driver did not activate.');
    assert.equal(ready.project, 'project');
    assert.equal(ready.extensionVersion, earlier.extensionVersion);
    projectPage = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages()) {
        if (candidate === mainPage) continue;
        if (await candidate.locator('.rb-project-detached.rb-project-window:visible').count()) return candidate;
      }
    }, 45000, 'Window mode did not auto-restore an independent Project page.');
    await projectPage.getByRole('treeitem', { name: /pom\.xml/ }).waitFor({ timeout: 15000 });
    const savedState = await mainPage.evaluate(() => ({
      mode: localStorage.getItem('rocketbrain.workbench.projectToolWindowViewMode.v1'),
      open: localStorage.getItem('rocketbrain.workbench.projectDetachedOpen.v1')
    }));
    assert.deepEqual(savedState, { mode: 'window', open: 'true' });
    const projectRail = mainPage.locator('.rb-workbench-tool-rail button[aria-label="Project"]');
    assert.equal(await projectRail.getAttribute('aria-pressed'), 'true');
    assert.equal(await mainPage.locator('.rb-project-detached').count(), 0,
      'The Project tree duplicated in the main workbench.');
    const editorTab = mainPage.locator('[id="workbench.parts.editor"] .tabs-container .tab').filter({ hasText: 'pom.xml' });
    await editorTab.waitFor({ state: 'visible', timeout: 30000 });
    const activeEditorAtRestart = (await mainPage.locator('[id="workbench.parts.editor"] .tabs-container .tab.active')
      .allTextContents()).map(text => text.trim());
    assert.ok(activeEditorAtRestart.some(text => text.includes('pom.xml')),
      `Restart replaced the active POM editor: ${JSON.stringify(activeEditorAtRestart)}`);
    await mainPage.screenshot({ path: path.join(evidence, 'main-immediate-restore.png') });
    await projectPage.screenshot({ path: path.join(evidence, 'project-immediate-restore.png') });
    await editorTab.click();
    const editor = mainPage.locator('[id="workbench.parts.editor"] .monaco-editor:visible').first();
    await editor.waitFor({ timeout: 30000 });
    assert.match(await editor.textContent() || '', /project-modes-042/,
      'The POM editor content did not survive restart.');
    const osWindows = windows(child.pid, started);
    assert.equal(osWindows.length, 2, `Restart should show exactly main and Project OS windows: ${JSON.stringify(osWindows)}`);
    const mainWindows = osWindows.filter(item => item.clientTopInset <= 2 && item.title.includes('pom.xml'));
    const projectWindows = osWindows.filter(item => item.clientTopInset >= 20 && item.title === 'Rocketbrain');
    assert.equal(mainWindows.length, 1, 'The main editor OS window was not identified.');
    assert.equal(projectWindows.length, 1, 'The Project native OS window was not identified.');
    await mainPage.screenshot({ path: path.join(evidence, 'main-after-restart.png') });
    await projectPage.screenshot({ path: path.join(evidence, 'project-window-after-restart.png') });
    fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({
      version: product.rocketbrainDesktop.version, extensionVersion: ready.extensionVersion,
      priorEvidence: previous, project, mode: savedState.mode, open: savedState.open,
      activeEditorAtRestart,
      automaticProjectWindowRestored: true, projectTreeRestored: true,
      mainPomTabRestored: true, mainPomTabActiveAtRestart: true, pomContentVerifiedAfterSelectingTab: true,
      isolatedProcessVerified: true,
      windows: { main: mainWindows[0], project: projectWindows[0] }
    }, null, 2));
    console.log(`PASS ${path.join(evidence, 'assertions.json')}`);
  } catch (error) {
    await mainPage?.screenshot({ path: path.join(evidence, 'failed-main.png') }).catch(() => {});
    await projectPage?.screenshot({ path: path.join(evidence, 'failed-project.png') }).catch(() => {});
    fs.writeFileSync(path.join(evidence, 'failure.txt'), error.stack || String(error));
    throw error;
  } finally {
    await browser?.close().catch(() => {});
    fs.writeFileSync(quitFile, '');
    try { await waitFor(() => stopped, 30000, 'The isolated restarted app did not exit.'); }
    catch { if (!stopped) child.kill(); }
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
