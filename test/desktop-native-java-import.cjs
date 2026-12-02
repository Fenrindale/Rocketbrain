'use strict';

// Exercise the installed Desktop Java import route through its visible Project tree.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');

const [executable, evidenceParent] = process.argv.slice(2);
const homeOnly = process.env.RB_IMPORT_HOME_ONLY === '1';
const useUia = process.env.RB_IMPORT_UIA === '1';
const fixtureName = process.env.RB_IMPORT_FIXTURE || 'maven-spring';
assert.ok(['maven-spring', 'gradle-spring'].includes(fixtureName), 'Choose a supported import fixture.');
assert.ok(executable && evidenceParent,
  'Usage: node test/desktop-native-java-import.cjs <isolated Rocketbrain.exe> <evidence directory>');
const exe = fs.realpathSync(executable);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
assert.ok(fs.existsSync(path.join(path.dirname(exe), '.rocketbrain-isolated')),
  'Use an isolated Desktop installation; regular user installs are not test targets.');
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');
fs.mkdirSync(evidenceParent, { recursive: true });
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(evidenceParent), 'java-import-'));
const project = path.join(evidence, 'workspace');
const profile = path.join(evidence, 'profile');
const driver = path.join(evidence, 'driver');
const monitor = path.join(evidence, 'java-monitor.json');
const nativeApproved = path.join(evidence, 'native-review-approved');
const homeObserved = path.join(evidence, 'home-picker-observed');
const quit = path.join(evidence, 'quit');
for (const directory of [project, path.join(profile, 'User'), driver]) fs.mkdirSync(directory, { recursive: true });

const fixtureSource = name => path.join(__dirname, 'fixtures', name);
const copyFixture = (name, target) => fs.cpSync(fixtureSource(name), path.join(project, target), {
  recursive: true,
  filter: source => !['.gradle', '.settings', 'build', 'target', 'node_modules', '.project', '.classpath']
    .includes(path.basename(source))
});
copyFixture('refactoring-v24-maven', 'maven-spring');
copyFixture('refactoring-multi', 'gradle-spring');

const appData = process.env.APPDATA || path.join(process.env.USERPROFILE, 'AppData', 'Roaming');
const regularStorage = path.join(appData, 'Rocketbrain', 'User', 'globalStorage',
  'rocketbrain-local.rocketbrain', 'java-engine');
const engineConfigPath = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG || path.join(regularStorage,
  'rocketbrain-java-settings.json');
const engineConfig = JSON.parse(fs.readFileSync(engineConfigPath, 'utf8'));
const javaHome = engineConfig.javaHome || engineConfig.settings?.['rocketbrain.java.javaHome'] ||
  engineConfig['rocketbrain.java.javaHome'];
const serverPath = engineConfig.serverPath || engineConfig.settings?.['rocketbrain.java.serverPath'] ||
  engineConfig['rocketbrain.java.serverPath'];
assert.ok(fs.existsSync(path.join(javaHome, 'bin', 'java.exe')), 'Managed JDK is unavailable.');
assert.ok(fs.existsSync(serverPath), 'Managed JDT LS is unavailable.');
const gradleHome = process.env.ROCKETBRAIN_GRADLE_HOME || path.join(__dirname, '..', 'research', 'implementation', 'runtimes',
  'gradle-9.1.0', 'extracted', 'gradle-9.1.0');
assert.ok(fs.existsSync(path.join(gradleHome, 'bin', 'gradle.bat')), 'Gradle runtime is unavailable.');
fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
  'rocketbrain.java.enabled': true,
  'rocketbrain.java.javaHome': javaHome,
  'rocketbrain.java.serverPath': serverPath,
  'rocketbrain.java.gradleHome': gradleHome,
  'rocketbrain.java.gradleJavaHome': javaHome,
  'security.workspace.trust.enabled': false,
  'git.autofetch': false,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none'
}, null, 2));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'java-import-driver', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs', activationEvents: ['onStartupFinished'],
  extensionDependencies: ['rocketbrain-local.rocketbrain']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), `
const fs = require('node:fs');
const vscode = require('vscode');
exports.activate = async context => {
  const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');
  const api = await extension.activate();
  let busy = false;
  const timer = setInterval(async () => {
    if (fs.existsSync(process.env.RB_IMPORT_QUIT)) {
      clearInterval(timer);
      await vscode.commands.executeCommand('workbench.action.quit');
      return;
    }
    if (busy) return;
    busy = true;
    try {
      const report = { time: new Date().toISOString(), state: api.java.getState(),
        snapshot: api.java.workbench.getSnapshot() };
      fs.writeFileSync(process.env.RB_IMPORT_MONITOR + '.tmp', JSON.stringify(report));
      fs.renameSync(process.env.RB_IMPORT_MONITOR + '.tmp', process.env.RB_IMPORT_MONITOR);
    } catch (error) {
      fs.writeFileSync(process.env.RB_IMPORT_MONITOR, JSON.stringify({ error: error.message }));
    } finally { busy = false; }
  }, 1000);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
};
`);

const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  name !== 'ELECTRON_RUN_AS_NODE' && !/^(GIT_|ROCKETBRAIN_)/i.test(name)));
Object.assign(env, {
  GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
  RB_IMPORT_MONITOR: monitor, RB_IMPORT_QUIT: quit
});
const readMonitor = () => fs.existsSync(monitor) ? JSON.parse(fs.readFileSync(monitor, 'utf8')) : null;
const waitFor = async (probe, timeout, message) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await probe();
    if (result) return result;
    await delay(250);
  }
  throw Error(message);
};

function invokeOwnedNativeDialog(pid, receipt, flow) {
  if (!useUia) return;
  const result = spawnSync('pwsh', ['-NoProfile', '-File',
    path.join(__dirname, 'helpers', 'desktop-java-import-uia.ps1'),
    '-TargetProcessId', String(pid), '-ExpectedExe', exe,
    '-ReceiptPath', receipt, '-FixtureName', fixtureName, '-Flow', flow], {
    windowsHide: true, encoding: 'utf8', timeout: 60000
  });
  if (result.error || result.status !== 0) {
    throw Error('Exact owner-scoped native dialog action failed: ' +
      (result.error?.message || result.stderr || result.stdout || `exit ${result.status}`));
  }
}

async function main() {
  console.log('Evidence: ' + evidence);
  const isolated = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir', 'agents-extensions-dir',
    'agent-plugins-dir', 'extensions-download-dir'].map(name => `--${name}=${path.join(evidence, name)}`);
  const child = spawn(exe, [...(homeOnly ? [] : [project]), '--new-window', `--user-data-dir=${profile}`, ...isolated,
    `--extensionDevelopmentPath=${driver}`, '--disable-workspace-trust', '--disable-updates',
    '--disable-telemetry', '--disable-gpu', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0'], {
    windowsHide: !(useUia || process.env.RB_IMPORT_VISIBLE === '1'), env
  });
  console.log('Installed Rocketbrain PID: ' + child.pid);
  console.log('Native review approval receipt: ' + nativeApproved);
  if (homeOnly) console.log('Home picker observation receipt: ' + homeObserved);
  let endpoint, exit, browser, lastPage, tail = '';
  const capture = data => {
    tail = (tail + data).slice(-16000);
    endpoint ||= tail.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', capture);
  child.on('error', error => { exit = { error: error.message }; });
  child.on('exit', code => { exit = { code }; });
  try {
    await waitFor(() => endpoint || exit, 90000, 'Installed app did not expose DevTools.');
    if (exit) throw Error('Installed app exited during startup: ' + JSON.stringify(exit));
    browser = await chromium.connectOverCDP(endpoint);
    const page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages()) {
        lastPage = candidate;
        if (await candidate.locator('.rb-workbench-tool-rail:visible').count()) return candidate;
      }
    }, 90000, 'Installed Project tool rail did not appear.');
    const overlay = page.locator('.rb-first-run-backdrop:visible');
    if (await overlay.count()) {
      await overlay.getByRole('button', { name: /Skip Import/i }).click();
      console.log('Dismissed first-run import overlay.');
    }
    if (homeOnly) {
      const home = page.locator('.rb-home-sidebar:visible');
      await home.getByRole('button', { name: 'Import', exact: true }).waitFor({ timeout: 20000 });
      await page.screenshot({ path: path.join(evidence, 'home-import-before.png') });
      await home.getByRole('button', { name: 'Import', exact: true }).click();
      console.log('Clicked Home → Import in the installed app.');
      invokeOwnedNativeDialog(child.pid, homeObserved, 'home');
      await waitFor(() => fs.existsSync(homeObserved), 90000,
        'Native project chooser was not observed and dismissed by exact owner-scoped UIA.');
      fs.writeFileSync(quit, '');
      await waitFor(() => exit, 20000, 'Home test app did not quit cleanly.');
      assert.equal(exit.code, 0);
      console.log('PASS home import entry ' + evidence);
      return;
    }
    await waitFor(() => readMonitor()?.state, 120000, 'Java monitor did not activate.');
    await waitFor(() => readMonitor()?.state?.ready === true, 180000,
      'Java language engine did not finish startup and indexing.');
    const sidebar = page.locator('[id="workbench.parts.sidebar"]');
    await sidebar.getByText(fixtureName, { exact: true }).first()
      .waitFor({ state: 'visible', timeout: 30000 });
    await page.screenshot({ path: path.join(evidence, 'before-import.png') });
    console.log('Initial engine: ' + JSON.stringify(readMonitor()?.state));
    console.log('Project tree text: ' + (await sidebar.innerText()).slice(0, 4000));
    const row = sidebar.getByText(fixtureName, { exact: true }).first();
    await row.waitFor({ state: 'visible', timeout: 30000 });
    await row.click({ button: 'right' });
    await page.screenshot({ path: path.join(evidence, fixtureName + '-context-menu.png') });
    console.log('Context menu: ' + (await page.locator('.monaco-menu:visible').allInnerTexts()).join(' | '));
    const importAction = page.getByRole('menuitem', { name: /Open an Existing Java Project/i }).first();
    await importAction.click();
    await delay(1000);
    const cdp = await browser.newBrowserCDPSession();
    const targets = (await cdp.send('Target.getTargets')).targetInfos
      .map(item => ({ type: item.type, title: item.title, url: item.url }));
    fs.writeFileSync(path.join(evidence, 'after-import-targets.json'), JSON.stringify({ targets,
      pages: await Promise.all(browser.contexts().flatMap(context => context.pages()).map(async candidate => ({
        url: candidate.url(), frames: await Promise.all(candidate.frames().map(async frame => ({
          url: frame.url(), text: (await frame.locator('body').innerText().catch(() => '')).slice(-1500)
        })))
      })))
    }, null, 2));
    console.log('CDP targets after import command: ' + JSON.stringify(targets));
    invokeOwnedNativeDialog(child.pid, nativeApproved, 'review');
    await waitFor(() => fs.existsSync(nativeApproved), 120000,
      'Native import review was not approved by the exact owner-scoped UIA check.');
    console.log('Native import review was approved by owner-scoped UIA.');
    await page.getByText(new RegExp(fixtureName + ' imported\\.', 'i')).first()
      .waitFor({ state: 'visible', timeout: 120000 });
    const final = await waitFor(async () => {
      const state = readMonitor();
      const projects = state?.snapshot?.projects || [];
      const members = projects.filter(item => item.root.toLowerCase().includes(fixtureName));
      if (members.length >= (fixtureName === 'maven-spring' ? 3 : 2)) return { state, members };
      if (await page.getByText(/Project import:/i).count()) return { error: await page.getByText(/Project import:/i).first().innerText(), state };
      return null;
    }, 180000, fixtureName + ' modules were not observed by the installed Java engine.');
    if (final.error) throw Error(final.error);
    assert.ok(final.members.some(item => item.sourceRoots?.some(root => !root.unavailable)),
      'Imported project components have no observed Java source roots.');
    await page.screenshot({ path: path.join(evidence, fixtureName + '-imported.png') });
    console.log(fixtureName + ' imported: ' + final.members.map(item => item.name).join(', '));
    fs.writeFileSync(path.join(evidence, fixtureName + '-result.json'), JSON.stringify(final, null, 2));
    fs.writeFileSync(quit, '');
    await waitFor(() => exit, 20000, 'Installed app did not quit cleanly.');
    assert.equal(exit.code, 0);
    console.log('PASS ' + evidence);
  } catch (error) {
    if (lastPage && !exit) await lastPage.screenshot({ path: path.join(evidence, 'failed.png'), timeout: 5000 }).catch(() => {});
    fs.writeFileSync(path.join(evidence, 'diagnostics.json'), JSON.stringify({ error: error.message,
      processOutput: tail, monitor: readMonitor() }, null, 2));
    throw error;
  } finally {
    if (!exit) child.kill();
    await browser?.close().catch(() => {});
  }
}

main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
