'use strict';

// CLI Playwright/CDP input proof for the installed Desktop's Java Quick Definition.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');

const [executable, evidenceParent] = process.argv.slice(2);
assert.ok(executable && evidenceParent,
  'Usage: node test/java-quick-definition-installed.cjs <Rocketbrain.exe> <evidence directory>');
const exe = fs.realpathSync(executable);
assert.equal(path.basename(exe).toLowerCase(), 'rocketbrain.exe');
const { chromium } = browserRuntime();
assert.ok(chromium, 'A local Playwright runtime is required.');
fs.mkdirSync(evidenceParent, { recursive: true });
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(evidenceParent), 'quick-definition-'));
const profile = path.join(evidence, 'profile');
const project = path.join(evidence, 'project');
const driver = path.join(evidence, 'driver');
const monitor = path.join(evidence, 'monitor.json');
const quit = path.join(evidence, 'quit');
const appFile = path.join(project, 'src/main/java/dev/rocketbrain/App.java');
const sourceFile = path.join(project, 'src/main/java/dev/rocketbrain/Greeter.java');
for (const directory of [path.join(profile, 'User'), driver]) fs.mkdirSync(directory, { recursive: true });
fs.cpSync(path.join(__dirname, 'fixtures/java/maven'), project,
  { recursive: true, filter: file => path.basename(file) !== 'target' });
const originalHash = crypto.createHash('sha256').update(fs.readFileSync(appFile)).digest('hex');
const product = JSON.parse(fs.readFileSync(path.join(path.dirname(exe), 'resources/app/product.json'), 'utf8'));
assert.equal(product.nameShort, 'Rocketbrain');
const appData = process.env.APPDATA || path.join(process.env.USERPROFILE, 'AppData', 'Roaming');
const engineConfig = JSON.parse(fs.readFileSync(path.join(appData, 'Rocketbrain', 'User',
  'globalStorage', 'rocketbrain-local.rocketbrain', 'java-engine', 'rocketbrain-java-settings.json'), 'utf8'));
const javaHome = engineConfig.javaHome || engineConfig.settings?.['rocketbrain.java.javaHome'] ||
  engineConfig['rocketbrain.java.javaHome'];
const serverPath = engineConfig.serverPath || engineConfig.settings?.['rocketbrain.java.serverPath'] ||
  engineConfig['rocketbrain.java.serverPath'];
assert.ok(fs.existsSync(path.join(javaHome, 'bin', 'java.exe')));
assert.ok(fs.existsSync(serverPath));
fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
  'rocketbrain.java.enabled': true,
  'rocketbrain.java.javaHome': javaHome,
  'rocketbrain.java.serverPath': serverPath,
  'security.workspace.trust.enabled': false,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none'
}, null, 2));
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'quick-definition-driver', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs', activationEvents: ['onStartupFinished'],
  extensionDependencies: ['rocketbrain-local.rocketbrain']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), `
const fs = require('node:fs');
const vscode = require('vscode');
exports.activate = async context => {
  const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');
  const api = await extension.activate();
  const caller = vscode.Uri.file(process.env.RB_QUICK_DEFINITION_CALLER);
  const document = await vscode.workspace.openTextDocument(caller);
  await vscode.window.showTextDocument(document);
  let busy = false;
  const timer = setInterval(async () => {
    if (fs.existsSync(process.env.RB_QUICK_DEFINITION_QUIT)) {
      clearInterval(timer);
      await vscode.commands.executeCommand('workbench.action.quit');
      return;
    }
    if (busy) return;
    busy = true;
    try {
      const editor = vscode.window.activeTextEditor;
      const offset = document.getText().indexOf('greeter.greet') + 'greeter.'.length + 1;
      const targets = await vscode.commands.executeCommand('vscode.executeDefinitionProvider',
        caller, document.positionAt(offset));
      const report = { at: Date.now(), extensionPath: extension.extensionPath,
        java: api.java.getState(), active: editor?.document.uri.toString(),
        selection: editor?.selection.active,
        definitions: targets?.map(item => (item.targetUri || item.uri).toString()) || [] };
      fs.writeFileSync(process.env.RB_QUICK_DEFINITION_MONITOR + '.tmp', JSON.stringify(report));
      fs.renameSync(process.env.RB_QUICK_DEFINITION_MONITOR + '.tmp', process.env.RB_QUICK_DEFINITION_MONITOR);
    } catch (error) {
      fs.writeFileSync(process.env.RB_QUICK_DEFINITION_MONITOR,
        JSON.stringify({ error: error.stack || String(error) }));
    } finally { busy = false; }
  }, 750);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
};
`);
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  name !== 'ELECTRON_RUN_AS_NODE' && !/^(GIT_|ROCKETBRAIN_)/i.test(name)));
Object.assign(env, {
  RB_QUICK_DEFINITION_CALLER: appFile,
  RB_QUICK_DEFINITION_MONITOR: monitor,
  RB_QUICK_DEFINITION_QUIT: quit,
  GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0'
});
const readMonitor = () => fs.existsSync(monitor) ? JSON.parse(fs.readFileSync(monitor, 'utf8')) : null;
async function waitFor(probe, milliseconds, message) {
  const deadline = Date.now() + milliseconds;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value) return value;
    await delay(250);
  }
  throw Error(message);
}
async function callPoint(page) {
  const line = page.locator('.editor-instance:visible .view-line')
    .filter({ hasText: 'greeter.greet' }).first();
  await line.waitFor({ timeout: 20000 });
  return line.evaluate(element => {
    let offset = element.textContent.indexOf('greeter.greet') + 'greeter.'.length + 1;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (offset < node.textContent.length) {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        const rectangle = range.getBoundingClientRect();
        return { x: rectangle.x + rectangle.width / 2, y: rectangle.y + rectangle.height / 2 };
      }
      offset -= node.textContent.length;
    }
    throw Error('Method call is not rendered.');
  });
}
async function main() {
  console.log('Evidence: ' + evidence);
  const isolated = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir',
    'agents-extensions-dir', 'agent-plugins-dir', 'extensions-download-dir']
    .map(name => '--' + name + '=' + path.join(evidence, name));
  const child = spawn(exe, [project, '--new-window', '--user-data-dir=' + profile, ...isolated,
    '--extensionDevelopmentPath=' + driver, '--disable-workspace-trust', '--disable-updates',
    '--disable-telemetry', '--disable-gpu', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0'], { windowsHide: true, env });
  let endpoint, exit, browser, page, output = '';
  const capture = data => {
    output = (output + data).slice(-16000);
    endpoint ||= output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', capture);
  child.on('error', error => { exit = { error: error.message }; });
  child.on('exit', code => { exit = { code }; });
  try {
    await waitFor(() => endpoint || exit, 90000, 'Desktop did not expose DevTools.');
    if (exit) throw Error('Desktop exited during startup: ' + JSON.stringify(exit));
    browser = await chromium.connectOverCDP(endpoint);
    page = await waitFor(async () => {
      for (const context of browser.contexts()) for (const candidate of context.pages()) {
        if (await candidate.locator('.rb-workbench-tool-rail:visible').count()) return candidate;
      }
    }, 90000, 'Desktop workbench did not appear.');
    const importSettings = page.getByRole('dialog', { name: 'Import Settings' });
    if (await importSettings.count()) {
      await importSettings.getByRole('button', { name: 'Skip Import' }).click();
      await importSettings.waitFor({ state: 'hidden' });
    } else {
      const overlay = page.locator('.rb-first-run-backdrop:visible');
      if (await overlay.count()) await overlay.getByRole('button', { name: /Skip Import/i }).click();
    }
    const ready = await waitFor(() => {
      const report = readMonitor();
      return report?.java?.ready && report.definitions?.some(uri => uri.includes('Greeter.java')) && report;
    }, 180000, 'Java definition provider did not resolve the synthetic method.');
    assert.ok(ready.active.endsWith('/App.java'));
    const point = await callPoint(page);
    await page.mouse.click(point.x, point.y);
    const callerTab = page.locator('.tabs-container .tab.active').filter({ hasText: 'App.java' });
    await callerTab.waitFor({ state: 'visible', timeout: 10000 });
    await page.keyboard.press('Control+Shift+i');
    const peek = page.locator('[id="workbench.parts.editor"] .reference-zone-widget:visible').first();
    await peek.waitFor({ state: 'visible', timeout: 25000 });
    const peekText = await waitFor(async () => {
      const value = await peek.innerText();
      return /Greeter|greet/.test(value) && value;
    }, 10000, 'Quick Definition peek did not show the target declaration.');
    assert.match(peekText, /Greeter|greet/);
    assert.ok(await callerTab.isVisible(), 'Quick Definition unexpectedly switched the caller tab.');
    await page.screenshot({ path: path.join(evidence, 'peek.png') });
    await page.keyboard.press('Escape');
    await peek.waitFor({ state: 'hidden', timeout: 10000 });
    await callerTab.waitFor({ state: 'visible', timeout: 10000 });
    const focusedCaller = await waitFor(async () => page
      .locator('[id="workbench.parts.editor"] .monaco-editor.focused:visible')
      .filter({ has: page.locator('.view-line').filter({ hasText: 'greeter.greet' }) }).count(),
    10000, 'Escape did not restore focus to the caller editor.');
    assert.ok(focusedCaller > 0, 'Escape did not restore focus to the caller editor.');
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(appFile)).digest('hex'), originalHash,
      'Quick Definition or Escape changed the caller file.');
    const after = readMonitor();
    const result = { installedVersion: product.rocketbrainDesktop?.version,
      extensionVersion: product.rocketbrainDesktop?.extensionVersion,
      definitionTargets: ready.definitions.length,
      peekVisibleBeforeEscape: true, peekHiddenAfterEscape: true,
      callerTabPreserved: true, callerEditorFocusRestored: true,
      callerFileUnchanged: true, activeAfterEscape: after?.active };
    fs.writeFileSync(path.join(evidence, 'result.json'), JSON.stringify(result, null, 2));
    await page.screenshot({ path: path.join(evidence, 'after-escape.png') });
    console.log('PASS Quick Definition: ' + JSON.stringify(result));
  } catch (error) {
    fs.writeFileSync(path.join(evidence, 'failure.json'), JSON.stringify({
      error: error.stack || String(error), monitor: readMonitor(), processOutput: output
    }, null, 2));
    if (page && !page.isClosed()) await page.screenshot({
      path: path.join(evidence, 'failure.png'), timeout: 5000
    }).catch(() => {});
    throw error;
  } finally {
    fs.writeFileSync(quit, 'quit');
    await waitFor(() => exit, 20000, 'Test Desktop did not quit cleanly.').catch(() => child.kill());
    await browser?.close().catch(() => {});
  }
}

main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
