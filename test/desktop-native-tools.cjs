'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');
const { runToolFrame } = require('./desktop-native-java-run-tools-012.cjs');

const [executable, evidenceParent] = process.argv.slice(2);
assert.ok(executable && evidenceParent,
  'Usage: node test/desktop-native-tools.cjs <isolated Rocketbrain.exe> <output directory>');
assert.equal(process.platform, 'win32');
const exe = fs.realpathSync(executable);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const app = path.join(path.dirname(exe), 'resources', 'app');
const product = JSON.parse(fs.readFileSync(path.join(app, 'product.json'), 'utf8'));
assert.equal(product.nameShort, 'Rocketbrain');
const builtInDirectory = path.join(app, 'extensions');
const runTools = fs.readdirSync(builtInDirectory).some(name => {
  const file = path.join(builtInDirectory, name, 'package.json');
  if (!fs.existsSync(file)) return false;
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  return manifest.publisher === 'rocketbrain-local' && manifest.name === 'rocketbrain' &&
    Boolean(manifest.contributes.views?.['rocketbrain-java-run']);
});
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');

fs.mkdirSync(evidenceParent, { recursive: true });
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(evidenceParent), 'left-tools-'));
const project = path.join(evidence, 'project');
const profile = path.join(evidence, 'profile');
const driver = path.join(evidence, 'driver');
const quit = path.join(evidence, 'quit');
for (const directory of [project, path.join(profile, 'User'), driver]) fs.mkdirSync(directory, { recursive: true });
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  name !== 'ELECTRON_RUN_AS_NODE' && !/^(GIT_|ROCKETBRAIN_)/i.test(name)));
Object.assign(env, {
  GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
  HTTP_PROXY: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', ALL_PROXY: 'http://127.0.0.1:9',
  NO_PROXY: 'localhost,127.0.0.1', RB_NATIVE_TOOLS_QUIT: quit,
});
execFileSync('git', ['-c', 'init.defaultBranch=main', 'init', '--quiet', '--template='], {
  cwd: project, windowsHide: true, env,
});
const fixture = path.join(project, 'fixture.txt');
fs.writeFileSync(fixture, 'Native tool window fixture\n');
fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
  'rocketbrain.java.enabled': false,
  'workbench.startupEditor': 'none', 'workbench.secondarySideBar.defaultVisibility': 'hidden',
  'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'extensions.autoCheckUpdates': false,
  'extensions.ignoreRecommendations': true, 'git.autofetch': false, 'security.workspace.trust.enabled': false,
  'terminal.integrated.defaultProfile.windows': 'QA Terminal', 'terminal.integrated.shellIntegration.enabled': false,
  'terminal.integrated.enablePersistentSessions': false, 'terminal.integrated.confirmOnExit': 'never',
  'terminal.integrated.profiles.windows': {
    'QA Terminal': { path: path.join(process.env.SystemRoot, 'System32', 'cmd.exe'), args: ['/d', '/q'] },
  },
}));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'native-tools-driver', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs', activationEvents: ['onStartupFinished'],
  extensionDependencies: ['rocketbrain-local.rocketbrain'],
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), `
const fs = require('node:fs');
const vscode = require('vscode');
exports.activate = context => {
  const timer = setInterval(() => {
    if (fs.existsSync(process.env.RB_NATIVE_TOOLS_QUIT)) {
      clearInterval(timer);
      void vscode.commands.executeCommand('workbench.action.quit');
    }
  }, 100);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
};
`);

const placements = {
  Output: '.output-view', Run: runTools ? null : '.repl', Debug: '.debug-viewlet', Problems: '.markers-panel',
  ...(runTools && { Services: null }), Terminal: '.integrated-terminal .xterm',
};
const javaButtons = ['Project', 'Version Control', 'Structure', ...Object.keys(placements), 'More Tools'];
const databaseButtons = ['Database Explorer', 'Query Results', 'Files', 'More Tools'];
const part = (page, name) => page.locator(`[id="workbench.parts.${name}"]`);
const rail = page => page.locator('.rb-workbench-tool-rail:visible');
const button = (page, name) => rail(page).getByRole('button', { name, exact: true });
const toolHeader = (page, name) => part(page, 'sidebar').locator('.pane-header').getByText(name, { exact: true });
const shown = element => element.first().waitFor({ state: 'visible', timeout: 12000 });
const hidden = element => element.first().waitFor({ state: 'hidden', timeout: 12000 });
const click = (page, name) => button(page, name).click({ timeout: 12000 });
const steps = [];

function record(action, result) {
  steps.push({ action, result });
  fs.writeFileSync(path.join(evidence, 'completed-steps.json'), JSON.stringify(steps, null, 2));
  console.log(`${action}: ${result}`);
}

async function waitFor(read, timeout, explanation) {
  const deadline = Date.now() + timeout;
  do {
    const result = await read();
    if (result) return result;
    await delay(100);
  } while (Date.now() < deadline);
  throw Error(explanation);
}

async function exercise(page) {
  const sidebar = part(page, 'sidebar');
  const right = part(page, 'auxiliarybar');
  const editor = part(page, 'editor');
  const panel = part(page, 'panel');
  const toolbar = part(page, 'titlebar');
  await shown(toolHeader(page, 'Project'));
  await shown(editor.getByRole('tab', { name: /fixture\.txt/ }));
  for (const name of javaButtons) await shown(button(page, name));
  const [railBounds, sidebarBounds, titleBounds] = await Promise.all([rail(page).boundingBox(), sidebar.boundingBox(), toolbar.boundingBox()]);
  assert.ok(railBounds && sidebarBounds && titleBounds && railBounds.x + railBounds.width <= sidebarBounds.x + 3 &&
    railBounds.y >= titleBounds.y + titleBounds.height - 3, 'Tool window buttons are not on the left edge below the toolbar.');
  assert.equal(await part(page, 'statusbar').locator('.rb-workbench-dock:visible').count(), 0);
  record('Java mode', 'Java tools are visible in the left rail without duplicate bottom controls');

  await click(page, 'Project');
  await hidden(sidebar);
  await shown(rail(page));
  await button(page, 'Project').focus();
  await page.keyboard.press('Enter');
  await shown(toolHeader(page, 'Project'));
  record('Project', 'Click closes the left tool window and Enter reopens it from the rail');

  await click(page, 'Version Control');
  await shown(sidebar.getByText('fixture.txt', { exact: true }));
  await click(page, 'Version Control');
  await hidden(sidebar);
  await click(page, 'Project');
  await shown(toolHeader(page, 'Project'));
  record('Version Control', 'Native Source Control found the untracked fixture and closed from the same button');

  await hidden(right);
  await click(page, 'Structure');
  await shown(right.locator('.outline-pane'));
  const [rightBounds, editorBounds] = await Promise.all([right.boundingBox(), editor.boundingBox()]);
  assert.ok(rightBounds && editorBounds && editorBounds.x + editorBounds.width <= rightBounds.x + 3,
    'Outline is not to the right of the editor.');
  await click(page, 'Structure');
  await hidden(right);
  record('Structure', 'Opens native Outline on the right on demand and closes it from the rail');

  for (const [name, selector] of Object.entries(placements)) {
    await click(page, name);
    if (selector) await shown(panel.locator(selector));
    else await runToolFrame(page, name.toLowerCase());
    await waitFor(async () => (await button(page, name).getAttribute('aria-pressed')) === 'true', 4000,
      `${name} did not report the open state.`);
    const [panelBounds, editorBounds] = await Promise.all([panel.boundingBox(), editor.boundingBox()]);
    assert.ok(panelBounds && editorBounds && panelBounds.y >= editorBounds.y + editorBounds.height - 3,
      `${name} is not displayed below the editor.`);
    await click(page, name);
    await hidden(panel);
    await waitFor(async () => (await button(page, name).getAttribute('aria-pressed')) === 'false', 4000,
      `${name} did not report the closed state.`);
    record(name, 'Rail button opened and closed its native bottom tool window');
  }

  await click(page, 'More Tools');
  const picker = page.locator('.quick-input-widget');
  await shown(picker);
  await picker.getByText('Terminal', { exact: true }).first().click({ timeout: 12000 });
  await hidden(picker);
  await shown(panel.locator(placements.Terminal));
  await click(page, 'Terminal');
  await hidden(panel);
  await shown(editor.getByRole('tab', { name: /fixture\.txt/ }));
  record('More Tools', 'Selecting Terminal in the native view picker opened it and left the fixture editor open');
  await page.screenshot({ path: path.join(evidence, 'java-left-tools.png') });

  await click(page, 'Structure');
  await shown(right.locator('.outline-pane'));
  await toolbar.getByRole('button', { name: 'Database Mode', exact: true }).click({ timeout: 12000 });
  for (const name of databaseButtons) await shown(button(page, name));
  await hidden(button(page, 'Project'));
  await shown(toolHeader(page, 'Database'));
  await click(page, 'Database Explorer');
  await hidden(sidebar);
  await click(page, 'Database Explorer');
  await shown(toolHeader(page, 'Database'));
  await shown(panel.getByText('Query Results', { exact: true }));
  await click(page, 'Query Results');
  await hidden(panel);
  await click(page, 'Query Results');
  await shown(panel.getByText('Query Results', { exact: true }));
  await shown(right.getByText('Explorer', { exact: true }));
  await click(page, 'Files');
  await hidden(right);
  await click(page, 'Files');
  await shown(right.getByText('Explorer', { exact: true }));
  await page.screenshot({ path: path.join(evidence, 'database-left-tools.png') });
  record('Database mode', 'The three Database buttons toggle their native tool windows from the left rail');

  await toolbar.getByRole('button', { name: 'Java Mode', exact: true }).click({ timeout: 12000 });
  await shown(toolHeader(page, 'Project'));
  await shown(button(page, 'Structure'));
  await shown(right.locator('.outline-pane'));
  await hidden(panel);
  record('Return to Java mode', 'Restores the open Outline and closes Query Results');
}

async function main() {
  console.log('Owned left tool window evidence: ' + evidence);
  const isolated = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir', 'agents-extensions-dir',
    'agent-plugins-dir', 'extensions-download-dir'].map(name => `--${name}=${path.join(evidence, name)}`);
  const child = spawn(exe, [project, fixture, '--new-window', `--user-data-dir=${profile}`, ...isolated,
    `--extensionDevelopmentPath=${driver}`, '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes',
    '--disable-updates', '--disable-telemetry', '--disable-gpu', '--proxy-server=http://127.0.0.1:9',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'], { windowsHide: true, env });
  let endpoint, browser, page, exit, tail = '';
  const capture = data => {
    tail = (tail + data).slice(-12000);
    endpoint ||= tail.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', capture);
  child.on('error', error => { exit = { error }; });
  child.on('exit', code => { exit = { code }; });
  try {
    await waitFor(() => endpoint || exit, 90000, 'Isolated Electron did not expose loopback DevTools.');
    if (exit) throw Error('Isolated Electron exited during startup.', { cause: exit.error });
    browser = await chromium.connectOverCDP(endpoint);
    page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages()) {
        if (await rail(candidate).count()) return candidate;
      }
    }, 90000, 'The left tool rail did not appear.');
    await exercise(page);
    fs.writeFileSync(quit, '');
    await waitFor(() => exit, 16000, 'The isolated window did not quit cleanly.');
    assert.equal(exit.code, 0);
    const receipt = path.join(evidence, 'desktop-native-tools-receipt.json');
    const workbench = fs.readFileSync(path.join(app, 'out/vs/workbench/workbench.desktop.main.js'));
    fs.writeFileSync(receipt, JSON.stringify({ build: product.rocketbrainDesktop.version,
      installedWorkbenchSha256: crypto.createHash('sha256').update(workbench).digest('hex'),
      scope: 'left-tool-windows', steps }, null, 2));
    console.log('PASS ' + receipt);
  } catch (error) {
    if (page && !exit) await page.screenshot({ path: path.join(evidence, 'failed.png'), timeout: 5000 }).catch(() => {});
    throw error;
  } finally {
    if (!exit) child.kill();
    await browser?.close().catch(() => {});
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
