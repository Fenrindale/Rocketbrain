'use strict';

// Exercise the installed Desktop UI, not the Settings source or command registry.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');

const [executable, evidenceParent, expectedVersion] = process.argv.slice(2);
assert.ok(executable && evidenceParent,
  'Usage: node test/settings-view-installed-041.cjs <installed Rocketbrain.exe> <evidence directory> [expected desktop version]');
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
const evidence = fs.mkdtempSync(path.join(fs.realpathSync(evidenceParent), 'settings-view-'));
const profile = path.join(evidence, 'profile');
const driver = path.join(evidence, 'driver');
const samples = path.join(evidence, 'samples');
const monitor = path.join(evidence, 'monitor.json');
const command = path.join(evidence, 'command.txt');
const quit = path.join(evidence, 'quit');
for (const folder of [path.join(profile, 'User'), driver, samples]) fs.mkdirSync(folder, { recursive: true });
fs.writeFileSync(path.join(profile, 'User', 'settings.json'), JSON.stringify({
  'security.workspace.trust.enabled': false,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none'
}, null, 2));
for (let index = 1; index <= 14; index++) {
  const name = `settings-example-${String(index).padStart(2, '0')}-with-a-long-tab-name.txt`;
  fs.writeFileSync(path.join(samples, name), `first line ${index}\n  second line\n    third line\nfourth line\n`);
}
fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
  publisher: 'rocketbrain-smoke', name: 'settings-view-driver', version: '1.0.0',
  engines: { vscode: '^1.100.0' }, main: './driver.cjs',
  activationEvents: ['onStartupFinished'], extensionDependencies: ['rocketbrain-local.rocketbrain']
}));
fs.writeFileSync(path.join(driver, 'driver.cjs'), [
  "const fs = require('node:fs');",
  "const path = require('node:path');",
  "const vscode = require('vscode');",
  "exports.activate = async context => {",
  "  let openedTabs = 0, error = '', busy = false;",
  "  const extension = vscode.extensions.getExtension('rocketbrain-local.rocketbrain');",
  "  await extension.activate();",
  "  const writeMonitor = () => {",
  "    const editor = vscode.workspace.getConfiguration('editor');",
  "    const tabs = vscode.workspace.getConfiguration('workbench.editor');",
  "    const data = { extensionVersion: extension.packageJSON.version, openedTabs, error,",
  "      lineNumbers: editor.get('lineNumbers'), indentation: editor.get('guides.indentation'),",
  "      wrapTabs: tabs.get('wrapTabs'), showIcons: tabs.get('showIcons'),",
  "      enablePreview: tabs.get('enablePreview') };",
  "    fs.writeFileSync(process.env.RB_SETTINGS_MONITOR + '.tmp', JSON.stringify(data));",
  "    fs.renameSync(process.env.RB_SETTINGS_MONITOR + '.tmp', process.env.RB_SETTINGS_MONITOR);",
  "  };",
  "  const timer = setInterval(async () => {",
  "    if (busy) return;",
  "    if (fs.existsSync(process.env.RB_SETTINGS_QUIT)) {",
  "      clearInterval(timer); await vscode.commands.executeCommand('workbench.action.quit'); return;",
  "    }",
  "    if (fs.existsSync(process.env.RB_SETTINGS_COMMAND)) {",
  "      busy = true;",
  "      try {",
  "        const next = fs.readFileSync(process.env.RB_SETTINGS_COMMAND, 'utf8').trim();",
  "        fs.unlinkSync(process.env.RB_SETTINGS_COMMAND);",
  "        if (next === 'open-tabs') {",
  "          for (const name of fs.readdirSync(process.env.RB_SETTINGS_SAMPLES).sort()) {",
  "            const doc = await vscode.workspace.openTextDocument(path.join(process.env.RB_SETTINGS_SAMPLES, name));",
  "            await vscode.window.showTextDocument(doc, { preview: false });",
  "            openedTabs++;",
  "          }",
  "        } else throw Error('Unknown driver command: ' + next);",
  "      } catch (cause) { error = String(cause.stack || cause); }",
  "      busy = false;",
  "    }",
  "    writeMonitor();",
  "  }, 350);",
  "  context.subscriptions.push({ dispose: () => clearInterval(timer) });",
  "  writeMonitor();",
  "};"
].join('\n'));

// Pass only OS variables needed by Electron. Credentials in the caller's environment stay out.
const requiredEnvironment = new Set(['SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'PATH', 'PATHEXT',
  'COMSPEC', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA',
  'PROGRAMFILES', 'PROGRAMFILES(X86)', 'COMMONPROGRAMFILES', 'OS',
  'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS']);
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  requiredEnvironment.has(name.toUpperCase())));
Object.assign(env, { RB_SETTINGS_MONITOR: monitor, RB_SETTINGS_COMMAND: command,
  RB_SETTINGS_SAMPLES: samples, RB_SETTINGS_QUIT: quit,
  GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
const readJson = file => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
};
async function waitFor(probe, milliseconds, message) {
  const deadline = Date.now() + milliseconds;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value) return value;
    await delay(250);
  }
  throw Error(message);
}

const rendererErrors = [];
let active;
async function launch() {
  fs.rmSync(quit, { force: true });
  fs.rmSync(monitor, { force: true });
  const isolated = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir',
    'agents-extensions-dir', 'agent-plugins-dir', 'extensions-download-dir']
    .map(name => '--' + name + '=' + path.join(evidence, name));
  const child = spawn(exe, ['--new-window', '--user-data-dir=' + profile, ...isolated,
    '--extensionDevelopmentPath=' + driver, '--disable-updates', '--disable-telemetry',
    '--disable-gpu', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'],
  { windowsHide: true, env });
  const session = { child, browser: undefined, page: undefined, output: '' };
  active = session;
  let endpoint, exit;
  const onData = data => {
    session.output = (session.output + data).slice(-16000);
    endpoint ||= session.output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
  };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', onData);
  child.on('error', error => { exit = { error: error.message }; });
  child.on('exit', code => { exit = { code }; });
  await waitFor(() => endpoint || exit, 90000, 'Desktop did not expose DevTools.');
  if (exit) throw Error('Desktop exited during startup: ' + JSON.stringify(exit));
  session.browser = await chromium.connectOverCDP(endpoint);
  session.page = await waitFor(async () => {
    for (const context of session.browser.contexts()) for (const candidate of context.pages()) {
      if (await candidate.locator('.rb-workbench-modes button[aria-label="Java Mode"]:visible').count()) return candidate;
    }
  }, 90000, 'Desktop workbench did not appear.');
  session.page.on('pageerror', error => rendererErrors.push(String(error.stack || error)));
  const importSettings = session.page.getByRole('dialog', { name: 'Import Settings' });
  if (await importSettings.count()) {
    await importSettings.getByRole('button', { name: 'Skip Import' }).click();
    await importSettings.waitFor({ state: 'hidden' });
  }
  await waitFor(() => readJson(monitor), 30000, 'The isolated extension did not activate.');
  return session.page;
}
async function shutdown() {
  if (!active) return;
  const { child, browser } = active;
  fs.writeFileSync(quit, '');
  if (child.exitCode === null) {
    await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(15000)]);
  }
  if (child.exitCode === null) child.kill();
  if (browser) await browser.close().catch(() => {});
  active = undefined;
}
const dialog = page => page.getByRole('dialog', { name: 'Settings', exact: true });
async function openSettings(page) {
  await page.keyboard.press('Control+Alt+s');
  await dialog(page).waitFor({ state: 'visible', timeout: 15000 });
  return dialog(page);
}
async function selectPage(settings, name) {
  await settings.getByRole('treeitem', { name, exact: true }).click();
  assert.equal(await settings.getByRole('treeitem', { name, exact: true }).getAttribute('aria-selected'), 'true');
}
async function apply(settings) {
  await settings.getByRole('button', { name: 'Apply', exact: true }).click();
  await waitFor(async () => await settings.getByRole('button', { name: 'Apply', exact: true }).isDisabled(),
    15000, 'Settings Apply did not complete.');
  assert.equal(await settings.isVisible(), true, 'Apply must keep Settings open.');
}
async function cancel(settings) {
  await settings.getByRole('button', { name: 'Cancel', exact: true }).click();
  await settings.waitFor({ state: 'hidden', timeout: 15000 });
}
const workbenchState = page => page.locator('.monaco-workbench.rb-workbench').evaluate(root => ({
  compact: root.classList.contains('rb-compact-mode'),
  activityVisible: !!document.querySelector('[id="workbench.parts.activitybar"]')?.getClientRects().length
}));
const gutterVisible = page => page.locator('.monaco-editor:visible .margin .line-numbers:visible').count();
async function tabRows(page) {
  return page.locator('.part.editor .tabs-container .tab').evaluateAll(tabs => [...new Set(tabs
    .filter(tab => tab.getClientRects().length)
    .map(tab => Math.round(tab.getBoundingClientRect().top)))].length);
}
async function viewAppearance(page, item) {
  const view = page.locator('[id="workbench.parts.titlebar"] .menubar-menu-button[aria-label="View"]:visible');
  const separateMenuBar = await view.count() > 0;
  if (separateMenuBar) {
    await view.focus();
    await page.keyboard.press('Enter');
  } else {
    // The installed IntelliJ-style titlebar collapses the main menu to its top-left button.
    await page.mouse.click(20, 20);
    const topLevel = page.locator('.monaco-menu-container:visible').getByText('View', { exact: true }).last();
    await topLevel.waitFor({ state: 'visible', timeout: 15000 });
    await topLevel.hover();
  }
  // In the compact menu, moving to this coordinate would hover Edit instead of View.
  if (separateMenuBar) await page.mouse.move(160, 70);
  const menu = page.locator('.monaco-menu-container:visible');
  const appearance = menu.getByText('Appearance', { exact: true }).last();
  await appearance.waitFor({ state: 'visible', timeout: 15000 });
  await delay(500);
  await appearance.hover();
  const choice = menu.getByText(item, { exact: false }).last();
  await choice.waitFor({ state: 'visible', timeout: 15000 });
  await delay(500);
  await choice.click();
}

async function main() {
  console.log('Evidence: ' + evidence);
  let page;
  try {
    page = await launch();
    fs.writeFileSync(command, 'open-tabs');
    await waitFor(() => readJson(monitor)?.openedTabs === 14, 30000, 'The fixture tabs did not open.');
    assert.equal(readJson(monitor).error, '');
    await waitFor(async () => await page.locator('.part.editor .tabs-container .tab').count() >= 14,
      15000, 'The tab strip did not show the fixture editors.');
    await waitFor(async () => await gutterVisible(page) > 0, 15000, 'Default editor line numbers were not visible.');
    const initial = { ...await workbenchState(page), config: readJson(monitor), tabRows: await tabRows(page) };
    await page.screenshot({ path: path.join(evidence, 'initial-workbench.png') });

    let settings = await openSettings(page);
    await selectPage(settings, 'Appearance & Behavior > Appearance');
    const compact = settings.getByRole('checkbox', { name: 'Compact mode' });
    const bars = settings.getByRole('checkbox', { name: 'Show tool window bars' });
    assert.equal(await compact.isChecked(), initial.compact);
    assert.equal(await bars.isChecked(), initial.activityVisible);
    await compact.setChecked(!initial.compact);
    await bars.setChecked(!initial.activityVisible);
    assert.equal(await settings.getByRole('button', { name: 'Apply' }).isEnabled(), true);
    await page.screenshot({ path: path.join(evidence, 'appearance-pending-cancel.png') });
    await cancel(settings);
    assert.deepEqual(await workbenchState(page), { compact: initial.compact, activityVisible: initial.activityVisible });
    settings = await openSettings(page);
    await selectPage(settings, 'Appearance & Behavior > Appearance');
    assert.equal(await settings.getByRole('checkbox', { name: 'Compact mode' }).isChecked(), initial.compact);
    assert.equal(await settings.getByRole('checkbox', { name: 'Show tool window bars' }).isChecked(), initial.activityVisible);
    await settings.getByRole('checkbox', { name: 'Compact mode' }).setChecked(!initial.compact);
    await settings.getByRole('checkbox', { name: 'Show tool window bars' }).setChecked(!initial.activityVisible);
    await apply(settings);
    await waitFor(async () => {
      const value = await workbenchState(page);
      return value.compact === !initial.compact && value.activityVisible === !initial.activityVisible;
    }, 15000, 'Appearance Apply did not change the visible Workbench.');
    await page.screenshot({ path: path.join(evidence, 'appearance-applied-workbench.png') });
    await cancel(settings);

    settings = await openSettings(page);
    await selectPage(settings, 'Editor > General > Appearance');
    const numberSelect = settings.getByRole('combobox', { name: 'Show line numbers' });
    const originalNumbers = await numberSelect.inputValue();
    const nextNumbers = originalNumbers === 'off' ? 'on' : 'off';
    await numberSelect.selectOption(nextNumbers);
    await cancel(settings);
    settings = await openSettings(page);
    await selectPage(settings, 'Editor > General > Appearance');
    assert.equal(await settings.getByRole('combobox', { name: 'Show line numbers' }).inputValue(), originalNumbers);
    await settings.getByRole('combobox', { name: 'Show line numbers' }).selectOption(nextNumbers);
    await apply(settings);
    await waitFor(() => readJson(monitor)?.lineNumbers === nextNumbers, 15000,
      'Editor line-number configuration did not apply.');
    await cancel(settings);
    await waitFor(async () => (await gutterVisible(page) > 0) === (nextNumbers !== 'off'),
      15000, 'Editor gutter did not reflect the line-number setting.');
    await page.screenshot({ path: path.join(evidence, 'editor-appearance-applied.png') });

    settings = await openSettings(page);
    await selectPage(settings, 'Editor > General > Editor Tabs');
    const originalWrap = await settings.getByRole('combobox', { name: 'Show tabs in' }).inputValue();
    const originalIcons = await settings.getByRole('checkbox', { name: 'Show file icon' }).isChecked();
    const nextWrap = originalWrap === 'true' ? 'false' : 'true';
    await settings.getByRole('combobox', { name: 'Show tabs in' }).selectOption(nextWrap);
    await settings.getByRole('checkbox', { name: 'Show file icon' }).setChecked(!originalIcons);
    await settings.getByRole('button', { name: 'OK', exact: true }).click();
    await settings.waitFor({ state: 'hidden', timeout: 15000 });
    await waitFor(() => {
      const value = readJson(monitor);
      return value?.wrapTabs === (nextWrap === 'true') && value.showIcons === !originalIcons;
    }, 15000, 'Editor Tabs configuration did not apply.');
    await waitFor(async () => (await tabRows(page) > 1) === (nextWrap === 'true'),
      15000, 'Editor tab rows did not reflect the selected layout.');
    await page.screenshot({ path: path.join(evidence, 'editor-tabs-applied.png') });

    await viewAppearance(page, 'Appearance Settings');
    settings = dialog(page);
    await settings.waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await settings.getByRole('treeitem', { name: 'Appearance & Behavior > Appearance' })
      .getAttribute('aria-selected'), 'true');
    assert.equal(await settings.getByRole('checkbox', { name: 'Compact mode' }).isChecked(), !initial.compact);
    await page.screenshot({ path: path.join(evidence, 'view-appearance-settings.png') });
    await cancel(settings);
    await viewAppearance(page, 'Tool Window Bars');
    await waitFor(async () => (await workbenchState(page)).activityVisible === initial.activityVisible,
      15000, 'View > Appearance did not toggle the tool window bars.');
    settings = await openSettings(page);
    await selectPage(settings, 'Appearance & Behavior > Appearance');
    assert.equal(await settings.getByRole('checkbox', { name: 'Show tool window bars' }).isChecked(), initial.activityVisible);
    await cancel(settings);

    await shutdown();
    page = await launch();
    const persisted = readJson(monitor);
    await waitFor(async () => (await workbenchState(page)).compact === !initial.compact,
      15000, 'Compact mode did not persist across restart.');
    const restartState = await workbenchState(page);
    assert.equal(restartState.activityVisible, initial.activityVisible,
      'View > Appearance tool window change did not persist across restart.');
    assert.equal(persisted.lineNumbers, nextNumbers);
    assert.equal(persisted.wrapTabs, nextWrap === 'true');
    assert.equal(persisted.showIcons, !originalIcons);
    settings = await openSettings(page);
    await selectPage(settings, 'Editor > General > Appearance');
    assert.equal(await settings.getByRole('combobox', { name: 'Show line numbers' }).inputValue(), nextNumbers);
    await selectPage(settings, 'Editor > General > Editor Tabs');
    assert.equal(await settings.getByRole('combobox', { name: 'Show tabs in' }).inputValue(), nextWrap);
    await cancel(settings);
    await page.screenshot({ path: path.join(evidence, 'after-restart.png') });
    assert.deepEqual(rendererErrors, [], 'Renderer errors occurred during Settings verification.');
    fs.writeFileSync(path.join(evidence, 'assertions.json'), JSON.stringify({
      desktopVersion, initial, applied: { compact: !initial.compact, activityVisible: !initial.activityVisible,
        lineNumbers: nextNumbers, wrapTabs: nextWrap === 'true', showIcons: !originalIcons },
      restartState, cancelledDrafts: true, appliedVisibleWorkbench: true, appliedEditorGutter: true,
      appliedTabRows: true, viewMenuRoute: true, persistedAcrossRestart: true,
      rendererErrors
    }, null, 2));
    console.log('PASS installed Settings, View > Appearance, Cancel, Apply, and restart persistence');
  } catch (error) {
    fs.writeFileSync(path.join(evidence, 'failure.json'), JSON.stringify({
      desktopVersion, message: error.stack || String(error), monitor: readJson(monitor),
      output: active?.output, rendererErrors
    }, null, 2));
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(evidence, 'failure.png') }).catch(() => {});
    throw error;
  } finally {
    await shutdown();
  }
}

main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
