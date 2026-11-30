'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');

const [executable, evidenceParent] = process.argv.slice(2);
assert.ok(executable && evidenceParent,
  'Usage: node test/desktop-native-profile.cjs <isolated Rocketbrain.exe> <output directory>');
assert.equal(process.platform, 'win32');
const exe = fs.realpathSync(executable);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const app = path.join(path.dirname(exe), 'resources', 'app');
const product = JSON.parse(fs.readFileSync(path.join(app, 'product.json'), 'utf8'));
assert.equal(product.nameShort, 'Rocketbrain');
assert.equal(product.extensionsGallery, undefined, 'Desktop package must omit the host extension gallery.');
const manifestFile = path.join(app, 'extensions', 'rocketbrain', 'package.json');
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
assert.equal(manifest.rocketbrainDesktopProfile?.version, 1, 'Expected a reduced Desktop package.');
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');

fs.mkdirSync(evidenceParent, { recursive: true });
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(evidenceParent), 'desktop-profile-'));
const project = path.join(evidence, 'project');
const profile = path.join(evidence, 'profile');
const driver = path.join(evidence, 'driver');
const quit = path.join(evidence, 'quit');
const probeFile = path.join(evidence, 'commands.json');
const runProbe = path.join(evidence, 'run-probe');
for (const directory of [project, path.join(profile, 'User'), driver]) fs.mkdirSync(directory, { recursive: true });
fs.writeFileSync(path.join(project, 'fixture.txt'), 'Disposable Desktop profile fixture\n');
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  name !== 'ELECTRON_RUN_AS_NODE' && !/^(GIT_|ROCKETBRAIN_)/i.test(name)));
Object.assign(env, {
  GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
  HTTP_PROXY: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', ALL_PROXY: 'http://127.0.0.1:9',
  NO_PROXY: 'localhost,127.0.0.1', NODE_DISABLE_COMPILE_CACHE: '1',
  RB_PROFILE_PROBE: probeFile, RB_PROFILE_ARM: runProbe, RB_PROFILE_QUIT: quit,
});
fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
  'rocketbrain.java.enabled': false, 'git.autofetch': false,
  'security.workspace.trust.enabled': false, 'telemetry.telemetryLevel': 'off', 'update.mode': 'none',
  'terminal.integrated.defaultProfile.windows': 'QA Terminal', 'terminal.integrated.shellIntegration.enabled': false,
  'terminal.integrated.enablePersistentSessions': false, 'terminal.integrated.confirmOnExit': 'never',
  'terminal.integrated.profiles.windows': {
    'QA Terminal': { path: path.join(process.env.SystemRoot, 'System32', 'cmd.exe'), args: ['/d', '/q'] },
  },
}));
const hostCommands = [
  'workbench.action.showCommands', 'workbench.action.openView', 'workbench.view.extensions',
  'workbench.action.chat.open', 'workbench.action.remote.showMenu', 'workbench.userDataSync.actions.turnOn',
];
const deferredCommands = [
  'rocketbrain.useDemo', 'rocketbrain.keyboardProfile', 'rocketbrain.contextActions',
  'rocketbrain.mode.all', 'rocketbrain.localCodeModel.explain', 'rocketbrain.localSqlAssistant.draft',
  'rocketbrain.acp.review', 'rocketbrain.sqlNotebook.create', 'rocketbrain.replayDatasetBatch',
  'rocketbrain.schema.applyDistributed',
];
const retainedCommands = [
  'rocketbrain.mode.intellij', 'rocketbrain.mode.datagrip', 'rocketbrain.showQueryResults',
  'rocketbrain.java.setup', 'rocketbrain.connections.add', 'rocketbrain.runQuery',
  'rocketbrain.desktop.checkForUpdates', 'rocketbrain.desktop.toggleToolWindows',
];
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'desktop-profile-driver', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs', activationEvents: ['onStartupFinished'],
  extensionDependencies: ['rocketbrain-local.rocketbrain'],
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), `
const fs = require('node:fs');
const vscode = require('vscode');
exports.activate = async context => {
  const timer = setInterval(() => {
    if (fs.existsSync(process.env.RB_PROFILE_QUIT)) {
      clearInterval(timer);
      void vscode.commands.executeCommand('workbench.action.quit');
    }
  }, 100);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
  let report;
  try {
    const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');
    await extension.activate();
    const deadline = Date.now() + 90000;
    while (!fs.existsSync(process.env.RB_PROFILE_ARM)) {
      if (Date.now() >= deadline) throw new Error('The reduced workbench did not arm the native command probes.');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const commandNames = new Set(await vscode.commands.getCommands());
    const hostCommands = ${JSON.stringify(hostCommands)};
    const deferredCommands = ${JSON.stringify(deferredCommands)};
    const retainedCommands = ${JSON.stringify(retainedCommands)};
    const check = async id => {
      try {
        let timeout;
        try {
          await Promise.race([
            vscode.commands.executeCommand(id),
            new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Probe timed out')), 3000); }),
          ]);
        } finally { clearTimeout(timeout); }
        return { id, rejected: false };
      } catch (error) {
        return { id, rejected: true, reason: error.message };
      }
    };
    report = {
      manifestProfile: extension.packageJSON.rocketbrainDesktopProfile.version,
      registeredDeferred: deferredCommands.filter(id => commandNames.has(id)),
      missingRetained: retainedCommands.filter(id => !commandNames.has(id)),
      blockedHosts: await Promise.all(hostCommands.map(check)),
      rejectedDeferred: await Promise.all(deferredCommands.filter(id => !commandNames.has(id)).map(check)),
      defaults: Object.fromEntries([
        'workbench.startupEditor', 'window.commandCenter', 'workbench.layoutControl.enabled',
        'chat.disableAIFeatures', 'extensions.ignoreRecommendations', 'terminal.integrated.commandsToSkipShell',
      ].map(id => [id, vscode.workspace.getConfiguration().inspect(id)?.defaultValue])),
    };
  } catch (error) {
    report = { error: error.message };
  }
  const file = process.env.RB_PROFILE_PROBE;
  fs.writeFileSync(file + '.tmp', JSON.stringify(report, null, 2));
  fs.renameSync(file + '.tmp', file);
};
`);

const part = (page, name) => page.locator(`[id="workbench.parts.${name}"]`);
const rail = page => page.locator('.rb-workbench-tool-rail:visible');
const shown = element => element.first().waitFor({ state: 'visible', timeout: 15000 });
const hidden = element => element.first().waitFor({ state: 'hidden', timeout: 15000 });
const button = (container, name) => container.getByRole('button', { name, exact: true });
const header = (container, name) => container.locator('.pane-header').getByText(name, { exact: true });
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
  throw new Error(explanation);
}

async function exercise(page) {
  const toolbar = part(page, 'titlebar').locator('.rb-workbench-header');
  const sidebar = part(page, 'sidebar');
  const files = part(page, 'auxiliarybar');
  const editor = part(page, 'editor');
  const panel = part(page, 'panel');
  await shown(header(sidebar, 'Project'));
  await hidden(page.locator('.rb-workbench-wordmark, .rb-workbench-home'));
  await hidden(editor.getByRole('tab', { name: /Welcome|Get Started|Release Notes/i }));
  await shown(button(rail(page), 'Project'));
  record('Fresh Java workspace', 'Project is visible and the extra branded welcome surface is absent');
  await button(toolbar, 'Java Setup').click({ timeout: 15000 });
  await shown(editor.getByRole('tab', { name: /Java Setup/ }));
  record('Java Setup', 'Existing setup route opens its editor');

  await button(rail(page), 'More Tools').click({ timeout: 15000 });
  const picker = page.locator('.quick-input-widget');
  await shown(picker.getByText('Terminal', { exact: true }));
  await hidden(picker.getByText(/Get Started|Extensions|Copilot|Chat|Remote Explorer/i));
  await picker.getByText('Terminal', { exact: true }).first().click({ timeout: 15000 });
  await shown(panel.locator('.integrated-terminal .xterm'));
  await shown(panel.locator('.xterm-helper-textarea:focus'));
  await page.keyboard.press('Control+Shift+F12');
  await hidden(sidebar);
  await hidden(panel);
  await shown(button(rail(page), 'Terminal'));
  await page.keyboard.press('Control+Shift+F12');
  await shown(header(sidebar, 'Project'));
  await shown(panel.locator('.integrated-terminal .xterm'));
  await hidden(files);
  record('Ctrl+Shift+F12 in Java mode', 'The focused Terminal and Project hide together and reopen with Structure closed');
  await button(rail(page), 'Terminal').click({ timeout: 15000 });
  await hidden(panel);
  record('More Tools', 'The constrained picker still opens Terminal');

  await button(toolbar, 'Database Mode').click({ timeout: 15000 });
  await shown(header(sidebar, 'Database'));
  await shown(button(rail(page), 'Database Explorer'));
  await hidden(button(rail(page), 'Project'));
  await hidden(page.getByText(/Offline demo|SQLite · sample data/i));
  await shown(sidebar.getByText('Connect a data source to browse tables.', { exact: true }));
  await shown(panel.getByText(/^(?:Database Output|Query Results)$/));
  await shown(files);
  await page.keyboard.press('Control+Shift+F12');
  for (const pane of [sidebar, files, panel]) await hidden(pane);
  await shown(button(rail(page), 'Database Explorer'));
  await page.keyboard.press('Control+Shift+F12');
  await shown(header(sidebar, 'Database'));
  await shown(files);
  await shown(panel.getByText(/^(?:Database Output|Query Results)$/));
  record('Ctrl+Shift+F12 in Database mode', 'Database Explorer, Files, and Database Output hide and reopen together');
  await page.screenshot({ path: path.join(evidence, 'disconnected-db.png') });
  record('Disconnected database', 'Database Explorer and Database Output open with no sample database');

  await toolbar.getByRole('button', { name: /^(New Connection|Add Data Source)$/ }).click({ timeout: 15000 });
  await shown(editor.getByRole('tab', { name: /New database connection/i }));
  record('Add Data Source', 'Existing connection form opens from the Database toolbar');
  await button(toolbar, 'Java Mode').click({ timeout: 15000 });
  await shown(header(sidebar, 'Project'));
  await hidden(button(rail(page), 'Database Explorer'));
  record('Return to Java', 'Project and the Java tool rail are available again');
}

async function main() {
  console.log('Owned Desktop profile evidence: ' + evidence);
  const isolated = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir', 'agents-extensions-dir',
    'agent-plugins-dir', 'extensions-download-dir'].map(name => `--${name}=${path.join(evidence, name)}`);
  const child = spawn(exe, [project, '--new-window', `--user-data-dir=${profile}`, ...isolated,
    `--extensionDevelopmentPath=${driver}`, '--disable-workspace-trust',
    '--disable-updates', '--disable-telemetry', '--disable-gpu', '--proxy-server=http://127.0.0.1:9',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'], { windowsHide: true, env });
  let endpoint, browser, page, lastPage, exit, tail = '';
  const guardedPages = new Set();
  const rendererErrors = [];
  const capture = data => {
    tail = (tail + data).slice(-12000);
    endpoint ||= tail.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', capture);
  child.on('error', error => { exit = { error }; });
  child.on('exit', code => { exit = { code }; });
  try {
    await waitFor(() => endpoint || exit, 90000, 'Isolated Electron did not expose loopback DevTools.');
    if (exit) throw new Error('Isolated Electron exited during startup.', { cause: exit.error });
    browser = await chromium.connectOverCDP(endpoint);
    page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages()) {
        lastPage = candidate;
        if (!guardedPages.has(candidate)) {
          guardedPages.add(candidate);
          candidate.on('pageerror', error => rendererErrors.push(error.message));
          const session = await context.newCDPSession(candidate);
          session.on('Log.entryAdded', event => {
            if (event.entry.level === 'error') rendererErrors.push(event.entry.text);
          });
          await session.send('Log.enable');
        }
        if (await rail(candidate).count()) return candidate;
      }
    }, 90000, 'The isolated Desktop tool rail did not appear.');
    fs.writeFileSync(runProbe, '');
    const probe = await waitFor(() => fs.existsSync(probeFile) && JSON.parse(fs.readFileSync(probeFile, 'utf8')),
      90000, 'The native extension driver did not finish its command checks.');
    assert.ifError(probe.error && new Error(probe.error));
    assert.equal(probe.manifestProfile, 1);
    assert.deepEqual(probe.registeredDeferred, []);
    assert.deepEqual(probe.missingRetained, []);
    assert.equal(probe.blockedHosts.length, hostCommands.length);
    for (const command of probe.blockedHosts) {
      assert.ok(command.rejected && /unavailable|not found/i.test(command.reason), JSON.stringify(command));
    }
    assert.equal(probe.rejectedDeferred.length, deferredCommands.length);
    for (const command of probe.rejectedDeferred) {
      assert.ok(command.rejected && /not found/i.test(command.reason), JSON.stringify(command));
    }
    record('Runtime command policy', 'Host-only commands reject direct calls and deferred Rocketbrain commands are absent');
    await exercise(page);
    assert.deepEqual(probe.defaults, {
      'workbench.startupEditor': 'none', 'window.commandCenter': false, 'workbench.layoutControl.enabled': false,
      'chat.disableAIFeatures': true, 'extensions.ignoreRecommendations': true,
      'terminal.integrated.commandsToSkipShell': ['rocketbrain.desktop.toggleToolWindows'],
    });
    fs.writeFileSync(quit, '');
    await waitFor(() => exit, 16000, 'The isolated window did not quit cleanly.');
    assert.equal(exit.code, 0);
    const workbench = fs.readFileSync(path.join(app, 'out/vs/workbench/workbench.desktop.main.js'));
    const receipt = path.join(evidence, 'desktop-native-profile-receipt.json');
    fs.writeFileSync(receipt, JSON.stringify({
      build: product.rocketbrainDesktop.version,
      installedWorkbenchSha256: crypto.createHash('sha256').update(workbench).digest('hex'),
      installedManifestSha256: crypto.createHash('sha256').update(fs.readFileSync(manifestFile)).digest('hex'),
      extensionGalleryPresent: false, commands: probe, steps,
    }, null, 2));
    console.log('PASS ' + receipt);
  } catch (error) {
    if (lastPage && !exit) await lastPage.screenshot({ path: path.join(evidence, 'failed.png'), timeout: 5000 }).catch(() => {});
    fs.writeFileSync(path.join(evidence, 'startup-diagnostics.json'),
      JSON.stringify({ error: error.message, rendererErrors, processOutput: tail }, null, 2));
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
