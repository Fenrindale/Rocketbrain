'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { browserRuntime } = require('./helpers/browser-runtime');
const { runToolFrame } = require('./desktop-native-java-run-tools-012.cjs');

const [executable, evidenceParent, initialDbOutput] = process.argv.slice(2);
const injectTitlebarStack = process.argv.includes('--inject-titlebar-stack');
const probeDbMenu = process.argv.includes('--probe-db-menu');
const diagnoseInitialDb = process.argv.includes('--diagnose-initial-db');
const diagnoseTitlebar = process.argv.includes('--diagnose-titlebar');
const diagnoseDbTitlebar = process.argv.includes('--diagnose-db-titlebar');
const injectCurrentCss = process.argv.includes('--inject-current-css');
const contextOnly = process.argv.includes('--context-only');
const probeLayout = process.argv.includes('--probe-layout');
const layoutMenuOnly = process.argv.includes('--layout-menu-only');
const traceTransition = process.argv.includes('--trace-transition');
const probeSidebarMenu = process.argv.includes('--probe-sidebar-menu');
const withNamedLayouts = process.argv.includes('--with-named-layouts');
const namedOnly = process.argv.includes('--named-only');
const quickKeyOnly = process.argv.includes('--quick-key-only');
const probeQuickSwitch = process.argv.includes('--probe-quick-switch');
const probeDbTopBar = process.argv.includes('--probe-db-top-bar');
const probeUnsavedLayout = process.argv.includes('--probe-unsaved-layout');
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
fs.writeFileSync(path.join(project, 'tracked.txt'), 'Git branch fixture\n');
execFileSync('git', ['add', 'tracked.txt'], { cwd: project, windowsHide: true, env });
execFileSync('git', ['-c', 'user.name=Rocketbrain QA', '-c', 'user.email=qa@example.invalid',
  '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'QA branch baseline'],
{ cwd: project, windowsHide: true, env });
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
const databaseButtons = ['Database Explorer', 'Database Output', 'Files', 'More Tools'];
const part = (page, name) => page.locator(`[id="workbench.parts.${name}"]`);
const rail = page => page.locator('.rb-workbench-tool-rail:visible');
const button = (page, name) => page.getByRole('button', { name, exact: true }).first();
const toolHeader = (page, name) => part(page, 'sidebar').locator('.composite.title h2:visible')
  .filter({ hasText: new RegExp(`^${name}(?::|$)`, 'i') });
const shown = element => element.first().waitFor({ state: 'visible', timeout: 12000 });
const hidden = element => element.first().waitFor({ state: 'hidden', timeout: 12000 });
const click = (page, name) => button(page, name).click({ timeout: 12000 });
async function clickDatabaseAction(page, name) {
  const direct = part(page, 'titlebar').getByRole('button', { name, exact: true });
  if (await direct.count()) {
    await direct.click({ timeout: 12000 });
    return;
  }
  await part(page, 'titlebar').getByRole('button', { name: 'More Database Actions', exact: true }).click();
  const picker = page.locator('.quick-input-widget:visible');
  await shown(picker.getByText(name, { exact: true }));
  const choice = picker.getByText(name, { exact: true }).first();
  const bounds = await choice.boundingBox();
  assert.ok(bounds, `More Database Actions did not show ${name}.`);
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await hidden(picker);
}
const steps = [];
const menuReadiness = [];

async function logLayout(page, label) {
  if (!probeLayout) return;
  const snapshot = await page.evaluate(() => {
    const region = name => {
      const element = document.getElementById(`workbench.parts.${name}`);
      const heading = element?.querySelector('.composite.title h2');
      const ancestry = [];
      for (let node = heading; node && node !== element && ancestry.length < 7; node = node.parentElement) {
        ancestry.push({ tag: node.tagName, id: node.id, className: node.className,
          ariaLabel: node.getAttribute('aria-label'), dataViewId: node.getAttribute('data-view-id'),
          dataId: node.getAttribute('data-id') });
      }
      return { visible: Boolean(element && getComputedStyle(element).display !== 'none'),
        heading: heading?.textContent?.trim(),
        ancestry,
        ids: [...(element?.querySelectorAll('[id], [data-view-id], [data-id]') ?? [])]
          .filter(node => node.getClientRects().length && /rocketbrain|workbench\.view|pane-composite/i.test(
            `${node.id} ${node.className} ${node.getAttribute('data-view-id')} ${node.getAttribute('data-id')}`))
          .slice(0, 40).map(node => ({ tag: node.tagName, id: node.id, className: node.className,
            ariaHidden: node.getAttribute('aria-hidden'), visibility: getComputedStyle(node).visibility,
            dataViewId: node.getAttribute('data-view-id'), dataId: node.getAttribute('data-id') })),
        excerpt: element?.innerText?.slice(0, 80) };
    };
    return { mode: document.querySelector('.monaco-workbench')?.getAttribute('data-rocketbrain-mode'),
      preferenceJava: localStorage.getItem('rocketbrain.workbench.layout.java'),
      preferenceDatabase: localStorage.getItem('rocketbrain.workbench.layout.database'),
      stateJava: localStorage.getItem('rocketbrain.workbench.layoutState.java'),
      stateDatabase: localStorage.getItem('rocketbrain.workbench.layoutState.database'),
      sidebar: region('sidebar'), auxiliary: region('auxiliarybar') };
  });
  console.log(`LAYOUT ${label}: ${JSON.stringify(snapshot)}`);
}

async function assertSingleHeaderRow(page, actionName) {
  const title = part(page, 'titlebar');
  const [titleBounds, headerBounds, menuBounds, modeBounds, actionBounds] = await Promise.all([
    title.boundingBox(), title.locator('.rb-workbench-header').boundingBox(),
    title.locator('.titlebar-left').boundingBox(),
    title.getByRole('button', { name: `${['New Connection', 'Run SQL'].includes(actionName) ? 'Database' : 'Java'} Mode`, exact: true }).boundingBox(),
    title.getByRole('button', { name: actionName, exact: true }).boundingBox(),
  ]);
  assert.ok(titleBounds && headerBounds && menuBounds && modeBounds && actionBounds,
    'The application menu, mode switch and workbench actions must be visible in the title row.');
  assert.ok(titleBounds.height >= 40 && titleBounds.height <= 46,
    `The title row is ${titleBounds.height}px high instead of the intended 42px.`);
  for (const [name, bounds] of [['menu', menuBounds], ['mode switch', modeBounds], ['action', actionBounds]]) {
    const centerY = bounds.y + bounds.height / 2;
    assert.ok(centerY >= titleBounds.y && centerY <= titleBounds.y + titleBounds.height,
      `The ${name} is outside the title row.`);
    assert.ok(Math.abs(centerY - (headerBounds.y + headerBounds.height / 2)) <= 8,
      `The ${name} and mode controls are on separate rows.`);
  }
}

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
  const outputInitiallyOpen = initialDbOutput === 'open';
  const sidebar = part(page, 'sidebar');
  const right = part(page, 'auxiliarybar');
  const editor = part(page, 'editor');
  const panel = part(page, 'panel');
  const toolbar = part(page, 'titlebar');
  const compactRail = Boolean(await toolbar.locator('.rb-database-top-tools').count());
  await shown(toolHeader(page, 'Project'));
  await hidden(toolHeader(page, 'Database Explorer'));
  await hidden(toolHeader(page, 'Database Connections'));
  await hidden(toolHeader(page, 'SSH Workspace'));
  await shown(editor.getByRole('tab', { name: /fixture\.txt/ }));
  for (const name of compactRail
    ? ['Project', 'Structure', 'Build', 'Run', 'Terminal', 'Problems', 'Version Control', 'More Tools']
    : javaButtons) await shown(button(page, name));
  if (compactRail) for (const name of ['Output', 'Debug', 'Services', 'Bookmarks']) {
    assert.equal(await rail(page).getByRole('button', { name, exact: true }).count(), 0,
      `${name} still occupies a default Java rail position.`);
  }
  await assertSingleHeaderRow(page, 'Run Java');
  const [railBounds, sidebarBounds, titleBounds] = await Promise.all([rail(page).boundingBox(), sidebar.boundingBox(), toolbar.boundingBox()]);
  assert.ok(railBounds && sidebarBounds && titleBounds && railBounds.x + railBounds.width <= sidebarBounds.x + 3 &&
    railBounds.y >= titleBounds.y + titleBounds.height - 3, 'Tool window buttons are not on the left edge below the toolbar.');
  assert.equal(await part(page, 'statusbar').locator('.rb-workbench-dock:visible').count(), 0);
  record('Java mode', 'Java tools use the left rail and the menu, mode switch and Run Java occupy one 42px title row');
  for (const label of ['Customize Layout...', 'Toggle Primary Side Bar', 'Toggle Panel', 'Toggle Secondary Side Bar']) {
    assert.equal(await toolbar.locator(`[role="button"][aria-label="${label}"]:visible`).count(), 0,
      `The Code OSS ${label} control is still visible in the title row.`);
  }
  record('Titlebar controls', 'The four Code OSS layout icons are hidden from the top row while View and Window remain available');

  await toolbar.getByRole('button', { name: 'Database Mode', exact: true }).click();
  await shown(toolHeader(page, 'Database Explorer'));
  if (compactRail) {
    const filesTree = right.getByText('Scratches and Consoles', { exact: true });
    await shown(filesTree);
    const [databaseWidth, filesWidth, windowWidth] = await Promise.all([
      sidebar.boundingBox(), right.boundingBox(), page.evaluate(() => document.documentElement.clientWidth),
    ]);
    assert.ok(databaseWidth && Math.abs(databaseWidth.width / windowWidth - 1 / 3) < 0.08,
      `Fresh Database Explorer width is ${databaseWidth?.width}px of ${windowWidth}px instead of about one third.`);
    assert.ok(filesWidth && Math.abs(filesWidth.width / windowWidth - 1 / 3) < 0.08);
    await click(page, 'Files');
    await hidden(right);
    await click(page, 'Files');
    await shown(filesTree);
  } else {
    await shown(right.getByText('Explorer', { exact: true }));
  }
  await toolbar.getByRole('button', { name: 'Java Mode', exact: true }).click();
  await shown(toolHeader(page, 'Project'));
  await hidden(right);
  record('Fresh mode defaults', compactRail
    ? 'The project opened with Database Explorer and Files on opposite sides. The Files button hid and restored the project tree.'
    : 'First Database mode opened Database Explorer on the left and Files on the right');

  const headerPicker = page.locator('.quick-input-widget:visible');
  await toolbar.locator('.rb-header-project button').click();
  await shown(headerPicker);
  await shown(headerPicker.getByText('Recent Projects', { exact: true }));
  await shown(headerPicker.getByText('Open Project…', { exact: true }));
  await page.keyboard.press('Escape');
  await hidden(headerPicker);
  record('Project selector', 'The top project button opened Recent Projects and Open Project choices');

  const branchButton = toolbar.locator('.rb-header-branch button');
  const branchReady = await waitFor(async () =>
    (await branchButton.isEnabled()) && (await branchButton.getAttribute('aria-label')) === 'main',
  5000, 'The committed Git branch was not shown.').catch(() => false);
  if (branchReady) {
    await branchButton.click();
    await shown(headerPicker);
    record('Branch selector', 'The top branch button opened native Git branch selection');
    await page.keyboard.press('Escape');
    await hidden(headerPicker);
  } else {
    record('Branch selector', `UNVERIFIED: the committed Git fixture showed "${await branchButton.getAttribute('aria-label')}" instead of main`);
  }

  await toolbar.locator('.rb-header-run-configuration button').click();
  await shown(headerPicker);
  await shown(headerPicker.getByText('Current File', { exact: true }));
  await shown(headerPicker.getByText('Edit Configurations…', { exact: true }));
  await page.keyboard.press('Escape');
  await hidden(headerPicker);
  record('Run configuration selector', 'The top run configuration button opened Current File and Edit Configurations choices');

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

  for (const [name, selector] of Object.entries(compactRail
    ? { Run: placements.Run, Problems: placements.Problems, Terminal: placements.Terminal } : placements)) {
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
  await shown(picker.getByText('Java Tools', { exact: true }));
  await shown(picker.getByText('Infrastructure', { exact: true }));
  await picker.getByText('Terminal', { exact: true }).first().click({ timeout: 12000 });
  await hidden(picker);
  await shown(panel.locator(placements.Terminal));
  await click(page, 'Terminal');
  await hidden(panel);
  await shown(editor.getByRole('tab', { name: /fixture\.txt/ }));
  record('More Tools', 'Selecting Terminal in the native view picker opened it and left the fixture editor open');
  if (compactRail) {
    for (const [name, selector] of [
      ['Output', '.output-view'], ['Debug', '.debug-viewlet'], ['Services', null], ['Bookmarks', null],
    ]) {
      await click(page, 'More Tools');
      await shown(picker);
      const choice = picker.getByText(name, { exact: true }).first();
      await shown(choice);
      const bounds = await choice.boundingBox();
      assert.ok(bounds, `More Tools did not show ${name}.`);
      await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await hidden(picker);
      if (name === 'Bookmarks') await shown(toolHeader(page, 'Bookmarks'));
      else if (selector) await shown(panel.locator(selector));
      else await runToolFrame(page, name.toLowerCase());
      await clickMenuItem(page, 'View', ['Tool Windows'], name);
      if (name === 'Bookmarks') await hidden(toolHeader(page, 'Bookmarks'));
      else await hidden(panel);
      record(`More Tools ${name}`, `The omitted ${name} rail tool opened through More Tools and closed through View > Tool Windows`);
    }
    await click(page, 'Project');
    await shown(toolHeader(page, 'Project'));
  }
  await page.screenshot({ path: path.join(evidence, 'java-left-tools.png') });
  await logLayout(page, 'before-custom-java-to-database');
  if (traceTransition) await page.evaluate(() => {
    const win = window;
    const sidebar = document.getElementById('workbench.parts.sidebar');
    const visibleId = () => [...sidebar.querySelectorAll('.composite.viewlet[id]')]
      .find(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden')?.id;
    win.__rbLayoutTrace = [{ event: 'before-click', at: performance.now(), dom: visibleId() }];
    let previous = visibleId();
    new MutationObserver(() => {
      const next = visibleId();
      if (next !== previous) {
        win.__rbLayoutTrace.push({ event: 'dom-change', at: performance.now(), dom: next });
        previous = next;
      }
    }).observe(sidebar, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('rocketbrain.workbench.layoutState')) {
        win.__rbLayoutTrace.push({ event: 'storage-write', at: performance.now(), key, dom: visibleId(), value });
      }
      return original.call(this, key, value);
    };
  });

  await toolbar.getByRole('button', { name: 'Database Mode', exact: true }).click({ timeout: 12000 });
  for (const name of compactRail
    ? ['Database Explorer', 'Database Output', 'Files', 'More Database Tool Windows']
    : databaseButtons) await shown(button(page, name));
  if (compactRail) await hidden(rail(page));
  await hidden(button(page, 'Project'));
  await shown(toolHeader(page, 'Database Explorer'));
  await logLayout(page, 'after-custom-java-to-database');
  if (traceTransition) {
    const transition = await page.evaluate(() => window.__rbLayoutTrace);
    fs.writeFileSync(path.join(evidence, 'layout-transition-trace.json'), JSON.stringify(transition, null, 2));
    console.log('Transition timing: ' + JSON.stringify(transition));
  }
  await hidden(toolHeader(page, 'Project'));
  await hidden(toolHeader(page, 'Java Projects'));
  await hidden(toolHeader(page, 'SSH Workspace'));
  if (outputInitiallyOpen) await shown(panel.getByText('Database Output', { exact: true }));
  else await hidden(panel);
  await assertSingleHeaderRow(page, compactRail ? 'Run SQL' : 'New Connection');
  const editorTabsBeforeConnection = await editor.getByRole('tab').count();
  await clickDatabaseAction(page, 'New Connection');
  const engineDialog = page.getByRole('dialog', { name: 'Add Data Source' });
  await shown(engineDialog);
  assert.equal(await engineDialog.getAttribute('aria-modal'), 'true');
  const engineChoices = engineDialog.getByLabel('Database');
  for (const engine of ['mysql', 'mariadb', 'postgresql', 'sqlite', 'duckdb', 'mongodb', 'jdbc']) {
    assert.equal(await engineChoices.locator(`option[value="${engine}"]`).count(), 1, engine);
  }
  const [overlayBounds, editorBoundsBeforeConnection] = await Promise.all([
    page.locator('.rb-dialog-backdrop').boundingBox(), editor.boundingBox(),
  ]);
  assert.ok(overlayBounds && editorBoundsBeforeConnection && overlayBounds.x <= editorBoundsBeforeConnection.x &&
    overlayBounds.y <= editorBoundsBeforeConnection.y &&
    overlayBounds.x + overlayBounds.width >= editorBoundsBeforeConnection.x + editorBoundsBeforeConnection.width &&
    overlayBounds.y + overlayBounds.height >= editorBoundsBeforeConnection.y + editorBoundsBeforeConnection.height,
    'The Data Source form is not an overlay over the workbench.');
  await engineChoices.selectOption('mariadb');
  await engineDialog.getByRole('button', { name: 'Continue' }).click();
  const connectionDialog = page.getByRole('dialog', { name: 'MariaDB Data Source' });
  await shown(connectionDialog);
  for (const field of ['Name', 'Host', 'Port', 'User', 'Database / Schema', 'Password']) {
    await shown(connectionDialog.getByLabel(field, { exact: true }));
  }
  await shown(connectionDialog.getByText('TLS', { exact: true }));
  assert.equal(await editor.getByRole('tab').count(), editorTabsBeforeConnection);
  await page.keyboard.press('Escape');
  await hidden(connectionDialog);
  await clickDatabaseAction(page, 'New Connection');
  await shown(engineDialog);
  await engineDialog.getByRole('button', { name: 'Cancel' }).click();
  await hidden(engineDialog);
  assert.equal(await editor.getByRole('tab').count(), editorTabsBeforeConnection);
  record('Add Data Source', 'Engine selection and MariaDB connection form appeared as cancelable workbench dialogs without opening an editor tab');
  await click(page, 'Database Explorer');
  await hidden(sidebar);
  await click(page, 'Database Explorer');
  await shown(toolHeader(page, 'Database Explorer'));
  if (outputInitiallyOpen) {
    await click(page, 'Database Output');
    await hidden(panel);
  }
  await click(page, 'Database Output');
  await shown(panel.getByText('Database Output', { exact: true }));
  await click(page, 'Database Output');
  await hidden(panel);
  const filesPart = compactRail ? right
    : await right.getByText('Explorer', { exact: true }).first().isVisible() ? right : sidebar;
  const filesContent = filesPart.getByText(compactRail ? 'Scratches and Consoles' : 'Explorer', { exact: true });
  if (await filesContent.first().isVisible()) {
    await click(page, 'Files');
    await hidden(filesPart);
  }
  await click(page, 'Files');
  await shown(filesContent);
  await click(page, 'Files');
  await hidden(filesPart);
  if (filesPart === sidebar) {
    await click(page, 'Database Explorer');
    await shown(toolHeader(page, 'Database Explorer'));
  }
  await click(page, compactRail ? 'More Database Tool Windows' : 'More Tools');
  await shown(picker.getByText(compactRail ? 'Documentation' : 'Infrastructure', { exact: true }));
  await page.keyboard.press('Escape');
  await hidden(picker);
  await page.screenshot({ path: path.join(evidence, 'database-left-tools.png') });
  record('Database mode', compactRail
    ? 'The top Database buttons toggle their native tool windows; the side rail is hidden by default'
    : 'The three Database buttons toggle their native tool windows from the left rail');
  await logLayout(page, 'after-database-files-toggle');

  await toolbar.getByRole('button', { name: 'Java Mode', exact: true }).click({ timeout: 12000 });
  await delay(500);
  await logLayout(page, 'after-database-to-java');
  await shown(toolHeader(page, 'Project'));
  await hidden(toolHeader(page, 'Database Explorer'));
  await shown(button(page, 'Structure'));
  await hidden(right);
  await hidden(panel);
  await click(page, 'Structure');
  await shown(right.locator('.outline-pane'));
  await logLayout(page, 'after-java-structure-open');
  await toolbar.getByRole('button', { name: 'Database Mode', exact: true }).click({ timeout: 12000 });
  await shown(toolHeader(page, 'Database Explorer'));
  await logLayout(page, 'after-java-structure-to-database');
  await hidden(right);
  await hidden(panel);
  await toolbar.getByRole('button', { name: 'Java Mode', exact: true }).click({ timeout: 12000 });
  await shown(toolHeader(page, 'Project'));
  await shown(right.locator('.outline-pane'));
  record('Custom tool placement', 'Database mode kept its own hidden right pane and Java restored the user-opened Structure pane');
}

async function sidebarIsRight(page) {
  const [sidebar, editor] = await Promise.all([
    part(page, 'sidebar').boundingBox(), part(page, 'editor').boundingBox(),
  ]);
  return Boolean(sidebar && editor && sidebar.x >= editor.x + editor.width - 2);
}

async function sidebarIsLeft(page) {
  const [sidebar, editor] = await Promise.all([
    part(page, 'sidebar').boundingBox(), part(page, 'editor').boundingBox(),
  ]);
  return Boolean(sidebar && editor && sidebar.x + sidebar.width <= editor.x + 2);
}

async function menuItem(page, topLevel, submenus, label) {
  const toolbar = part(page, 'titlebar');
  const direct = toolbar.locator(`.menubar-menu-button[aria-label="${topLevel}"]:visible`);
  const menu = page.locator('.monaco-menu-container:visible');
  if (await direct.count()) {
    await direct.focus();
    await page.keyboard.press('Enter');
    if (topLevel === 'View') await page.mouse.move(160, 70);
  } else {
    const moreMenu = toolbar.locator('.menubar-menu-button[aria-label="More"]:visible');
    await shown(moreMenu);
    await moreMenu.focus();
    await page.keyboard.press('Enter');
    const topItem = menu.getByText(topLevel, { exact: true }).last();
    await shown(topItem);
    await delay(500);
    const hit = await topItem.evaluate(element => {
      const box = element.getBoundingClientRect();
      const target = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      const describe = node => node && {
        className: node.className, zIndex: getComputedStyle(node).zIndex,
        position: getComputedStyle(node).position, pointerEvents: getComputedStyle(node).pointerEvents,
      };
      return { target: describe(target), menu: describe(element.closest('.monaco-menu-container')),
        titlebar: describe(document.getElementById('workbench.parts.titlebar')),
        sidebar: describe(document.getElementById('workbench.parts.sidebar')),
        sash: describe(document.querySelector('.primary-sidebar-sash')),
        menuHasPointer: Boolean(target?.closest('.monaco-menu-container')) };
    });
    if (!hit.menuHasPointer) throw Error(`${topLevel} menu item is obscured: ${JSON.stringify(hit)}`);
    await topItem.hover();
  }
  for (const submenu of submenus) {
    const parent = menu.getByText(submenu, { exact: true }).last();
    await shown(parent);
    await delay(500);
    await parent.hover();
  }
  if (label === undefined) return menu;
  const action = menu.getByText(label, { exact: true }).last();
  await shown(action);
  // Code OSS attaches submenu mouse handlers shortly after each submenu appears.
  await delay(500);
  return action;
}

async function clickMenuItem(page, topLevel, submenus, label) {
  const action = await menuItem(page, topLevel, submenus, label);
  const bounds = await action.boundingBox();
  assert.ok(bounds, `The ${topLevel} menu did not show ${label}.`);
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
}

async function waitForMenuChoice(page, topLevel, submenus, label, timeout = 9000) {
  const started = Date.now();
  let attempts = 0;
  while (Date.now() - started < Math.max(timeout, 24000)) {
    attempts++;
    try {
      const menu = await menuItem(page, topLevel, submenus);
      await delay(300);
      const entries = (await menu.first().innerText()).split(/\r?\n/).map(value => value.trim());
      await page.mouse.click(900, 400);
      await hidden(menu);
      if (entries.includes(label)) {
        menuReadiness.push({ path: [topLevel, ...submenus, label].join(' > '), elapsedMs: Date.now() - started, attempts });
        return;
      }
    } catch (error) {
      await page.keyboard.press('Escape');
      await page.mouse.click(900, 400);
      if (Date.now() - started >= Math.max(timeout, 24000)) throw error;
    }
    await delay(250);
  }
  throw Error(`${topLevel} > ${submenus.join(' > ')} did not show ${label} within ${timeout}ms.`);
}

async function waitForMenuChoiceGone(page, topLevel, submenus, label, timeout = 9000) {
  const started = Date.now();
  let attempts = 0;
  while (Date.now() - started < Math.max(timeout, 24000)) {
    attempts++;
    try {
      const menu = await menuItem(page, topLevel, submenus);
      await delay(300);
      const entries = (await menu.first().innerText()).split(/\r?\n/).map(value => value.trim());
      await page.mouse.click(900, 400);
      await hidden(menu);
      if (!entries.includes(label)) {
        menuReadiness.push({ path: [topLevel, ...submenus, `!${label}`].join(' > '), elapsedMs: Date.now() - started, attempts });
        return;
      }
    } catch (error) {
      await page.keyboard.press('Escape');
      await page.mouse.click(900, 400);
      if (Date.now() - started >= Math.max(timeout, 24000)) throw error;
    }
    await delay(250);
  }
  throw Error(`${topLevel} > ${submenus.join(' > ')} still showed ${label} after ${timeout}ms.`);
}

async function exerciseToolWindowMenus(page) {
  const toolbar = part(page, 'titlebar');
  const sidebar = part(page, 'sidebar');
  await clickMenuItem(page, 'View', ['Tool Windows'], 'Project');
  await hidden(sidebar);
  await clickMenuItem(page, 'View', ['Tool Windows'], 'Project');
  await shown(toolHeader(page, 'Project'));
  record('View Tool Windows Java', 'The hamburger View > Tool Windows > Project entry closed and reopened the Project pane');

  await toolbar.getByRole('button', { name: 'Database Mode', exact: true }).click();
  await shown(toolHeader(page, 'Database Explorer'));
  await waitForMenuChoice(page, 'View', ['Tool Windows'], 'Database Explorer');
  if (probeDbMenu) {
    const started = Date.now();
    for (const index of [0, 1, 2]) {
      if (index === 1) await delay(1000);
      if (index === 2) await delay(2000);
      const menu = await menuItem(page, 'View', ['Tool Windows']);
      await delay(300);
      const labels = await menu.evaluateAll(elements => elements.map(element => ({
        text: element.innerText, visible: Boolean(element.getClientRects().length),
      })).filter(element => element.visible));
      console.log(`DB menu ${index}: ${((Date.now() - started) / 1000).toFixed(1)}s ${JSON.stringify(labels)}`);
      await page.mouse.click(900, 400);
      await hidden(menu);
    }
  }
  if (injectTitlebarStack) await delay(3000);
  await clickMenuItem(page, 'View', ['Tool Windows'], 'Database Explorer');
  await hidden(sidebar);
  await clickMenuItem(page, 'View', ['Tool Windows'], 'Database Explorer');
  await shown(toolHeader(page, 'Database Explorer'));
  record('View Tool Windows database', 'The hamburger View > Tool Windows > Database Explorer entry closed and reopened the database pane');

  const dbRailInitiallyVisible = await rail(page).isVisible();
  await clickMenuItem(page, 'View', ['Appearance'], 'Tool Window Bars');
  if (dbRailInitiallyVisible) await hidden(rail(page));
  else await shown(rail(page));
  await clickMenuItem(page, 'View', ['Appearance'], 'Tool Window Bars');
  if (dbRailInitiallyVisible) await shown(rail(page));
  else await hidden(rail(page));
  record('View Appearance', 'The hamburger View > Appearance > Tool Window Bars entry toggled and restored the mode-specific rail state');

  await toolbar.getByRole('button', { name: 'Java Mode', exact: true }).click();
  await shown(toolHeader(page, 'Project'));
}

async function moveSidebarThroughView(page) {
  const toolbar = part(page, 'titlebar');
  await waitForMenuChoice(page, 'View', ['Appearance'], 'Move Primary Side Bar Right');
  await clickMenuItem(page, 'View', ['Appearance'], 'Move Primary Side Bar Right');
  await waitFor(() => sidebarIsRight(page), 5000, 'View > Appearance did not move the Primary Side Bar right.');
  await page.screenshot({ path: path.join(evidence, 'view-sidebar-right.png') });
  record('View layout', 'Clicked View > Appearance > Move Primary Side Bar Right; the primary tool window dock moved right');

  await toolbar.getByRole('button', { name: 'Database Mode', exact: true }).click();
  await shown(toolHeader(page, 'Database Explorer'));
  await waitFor(() => sidebarIsLeft(page), 5000, 'Database did not restore its own left side bar after Java moved right.');
  await toolbar.getByRole('button', { name: 'Java Mode', exact: true }).click();
  await shown(toolHeader(page, 'Project'));
  await waitFor(() => sidebarIsRight(page), 5000, 'Java did not restore its user-selected right side bar.');
  record('View layout mode switches', 'Database restored its own left dock and Java restored the user-selected right dock');
}

async function resetLayoutThroughWindow(page) {
  await clickMenuItem(page, 'Window', ['Layouts'], 'Default');
  await waitFor(() => sidebarIsLeft(page), 5000,
    'Window > Layouts > Default did not restore the left side bar.');
  record('Window default layout', 'The hamburger Window > Layouts > Default entry restored the Primary Side Bar to the left');
}

async function inspectSidebarMenu(page, label) {
  const menu = await menuItem(page, 'View', ['Appearance']);
  await delay(300);
  const text = await menu.first().innerText();
  console.log(`SIDEBAR MENU ${label}: ${JSON.stringify({
    left: await sidebarIsLeft(page), right: await sidebarIsRight(page),
    moveLeft: text.includes('Move Primary Side Bar Left'),
    moveRight: text.includes('Move Primary Side Bar Right') })}`);
  await page.mouse.click(900, 400);
  await hidden(menu);
}

async function layoutMenuText(page) {
  const menu = await menuItem(page, 'Window', ['Layouts']);
  await delay(300);
  const content = await menu.first().innerText();
  await page.mouse.click(900, 400);
  await hidden(menu);
  return content;
}

async function layoutDialog(page, title, name, action) {
  await clickMenuItem(page, 'Window', ['Layouts'], 'Save Current Layout as New');
  const dialog = page.getByRole('dialog', { name: title });
  await shown(dialog);
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: action, exact: true }).click();
  await hidden(dialog);
}

async function moveSidebarRightOnly(page) {
  await waitForMenuChoice(page, 'View', ['Appearance'], 'Move Primary Side Bar Right');
  await clickMenuItem(page, 'View', ['Appearance'], 'Move Primary Side Bar Right');
  await waitFor(() => sidebarIsRight(page), 5000, 'The Primary Side Bar did not move right.');
}

async function exerciseNamedLayouts(page) {
  const toolbar = part(page, 'titlebar');
  const sidebar = part(page, 'sidebar');
  const temporary = 'QA Java Temporary';
  const renamed = 'QA Java Renamed';
  const javaName = 'QA Java Right';
  const databaseName = 'QA Database Left';
  await shown(toolHeader(page, 'Project'));
  await waitFor(() => sidebarIsLeft(page), 5000, 'Named layout test did not start with the Java default layout.');
  const defaultItem = await menuItem(page, 'Window', ['Layouts'], 'Default');
  assert.equal(await defaultItem.evaluate(element => {
    const item = element.closest('.action-item');
    return Boolean(item?.querySelector('[aria-haspopup="true"]'));
  }), false, 'Default exposed a Rename/Delete submenu.');
  await page.mouse.click(900, 400);
  await hidden(page.locator('.monaco-menu-container:visible'));

  await layoutDialog(page, 'Save Current Layout as New', temporary, 'Cancel');
  assert.equal((await layoutMenuText(page)).includes(temporary), false);
  record('Named layout cancel', 'Cancel discarded the entered layout name');
  await layoutDialog(page, 'Save Current Layout as New', temporary, 'Save');
  await waitForMenuChoice(page, 'Window', ['Layouts'], temporary);
  const activeMenu = await menuItem(page, 'Window', ['Layouts', temporary]);
  await delay(300);
  assert.equal((await activeMenu.first().innerText()).split(/\r?\n/).map(text => text.trim()).includes('Delete'), false,
    'The active named layout exposed Delete.');
  await page.mouse.click(900, 400);
  await hidden(activeMenu);
  record('Named layout save', 'Save added a Java layout and the active layout cannot be deleted');

  await moveSidebarRightOnly(page);
  await clickMenuItem(page, 'Window', ['Layouts'], 'Save Changes in Current Layout');
  await clickMenuItem(page, 'Window', ['Layouts'], 'Default');
  await waitFor(() => sidebarIsLeft(page), 5000, 'Default did not restore left before Apply.');
  await clickMenuItem(page, 'Window', ['Layouts', temporary], 'Apply');
  await waitFor(() => sidebarIsRight(page), 5000, 'Apply did not restore the saved right position.');
  record('Named layout apply and save changes', 'Save Changes updated the layout and Apply restored its saved right position');

  await clickMenuItem(page, 'Window', ['Layouts', temporary], 'Rename');
  const renameDialog = page.getByRole('dialog', { name: 'Rename Layout' });
  await shown(renameDialog);
  await renameDialog.getByLabel('Name').fill(renamed);
  await renameDialog.getByRole('button', { name: 'Rename' }).click();
  await hidden(renameDialog);
  await waitForMenuChoice(page, 'Window', ['Layouts'], renamed);
  assert.equal((await layoutMenuText(page)).includes(temporary), false);
  await clickMenuItem(page, 'Window', ['Layouts'], 'Default');
  await waitFor(() => sidebarIsLeft(page), 5000, 'Default did not restore left before Delete.');
  await waitForMenuChoice(page, 'Window', ['Layouts', renamed], 'Delete');
  await clickMenuItem(page, 'Window', ['Layouts', renamed], 'Delete');
  const deleteDialog = page.getByRole('dialog', { name: 'Delete Layout' });
  await shown(deleteDialog);
  await deleteDialog.getByRole('button', { name: 'Cancel' }).click();
  await hidden(deleteDialog);
  assert.equal((await layoutMenuText(page)).includes(renamed), true);
  await clickMenuItem(page, 'Window', ['Layouts', renamed], 'Delete');
  await shown(deleteDialog);
  await deleteDialog.getByRole('button', { name: 'Delete' }).click();
  await hidden(deleteDialog);
  await waitForMenuChoiceGone(page, 'Window', ['Layouts'], renamed);
  assert.equal((await layoutMenuText(page)).includes(renamed), false);
  record('Named layout rename and delete', 'Rename updated the menu; Delete supported Cancel and confirmed removal of an inactive layout');

  await moveSidebarRightOnly(page);
  await layoutDialog(page, 'Save Current Layout as New', javaName, 'Save');
  await waitForMenuChoice(page, 'Window', ['Layouts'], javaName);
  const savedWidth = (await sidebar.boundingBox()).width;
  const sash = page.locator('.primary-sidebar-sash:visible').first();
  const sashBounds = await sash.boundingBox();
  assert.ok(sashBounds, 'The right dock did not expose a resize handle.');
  await page.mouse.move(sashBounds.x + sashBounds.width / 2, sashBounds.y + sashBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(sashBounds.x + sashBounds.width / 2 - 90, sashBounds.y + sashBounds.height / 2, { steps: 8 });
  await page.mouse.up();
  await waitFor(async () => (await sidebar.boundingBox()).width >= savedWidth + 35, 5000,
    'Dragging the right sidebar edge did not resize it.');
  await clickMenuItem(page, 'Window', ['Layouts', javaName], 'Apply');
  await waitFor(async () => Math.abs((await sidebar.boundingBox()).width - savedWidth) <= 15, 5000,
    'Applying a named layout did not restore the saved sidebar width.');
  record('Named layout size', 'Applying the named Java layout restored its saved sidebar width');

  await toolbar.getByRole('button', { name: 'Database Mode', exact: true }).click();
  await shown(toolHeader(page, 'Database Explorer'));
  await clickMenuItem(page, 'Window', ['Layouts'], 'Default');
  await waitFor(() => sidebarIsLeft(page), 5000, 'Database Default did not put the sidebar on the left.');
  await waitForMenuChoiceGone(page, 'Window', ['Layouts'], javaName);
  assert.equal((await layoutMenuText(page)).includes(javaName), false,
    'The Java layout appeared in the Database mode menu.');
  await layoutDialog(page, 'Save Current Layout as New', databaseName, 'Save');
  await waitForMenuChoice(page, 'Window', ['Layouts'], databaseName);
  await toolbar.getByRole('button', { name: 'Java Mode', exact: true }).click();
  await shown(toolHeader(page, 'Project'));
  await waitFor(() => sidebarIsRight(page), 5000, 'Java did not restore its named right-side layout.');
  await waitForMenuChoice(page, 'Window', ['Layouts'], javaName);
  const javaMenu = await layoutMenuText(page);
  assert.equal(javaMenu.includes(javaName), true);
  assert.equal(javaMenu.includes(databaseName), false);
  await toolbar.getByRole('button', { name: 'Database Mode', exact: true }).click();
  await shown(toolHeader(page, 'Database Explorer'));
  await waitFor(() => sidebarIsLeft(page), 5000, 'Database did not restore its named left-side layout.');
  await waitForMenuChoice(page, 'Window', ['Layouts'], databaseName);
  const dbMenu = await layoutMenuText(page);
  assert.equal(dbMenu.includes(databaseName), true);
  assert.equal(dbMenu.includes(javaName), false);
  record('Named layout modes', 'Java and Database retained separate named layouts and side positions');

  await toolbar.getByRole('button', { name: 'Java Mode', exact: true }).click();
  await shown(toolHeader(page, 'Project'));
  await exerciseQuickSwitchScheme(page, javaName, databaseName);
  await clickMenuItem(page, 'Window', ['Layouts'], 'Default');
  await waitFor(() => sidebarIsLeft(page), 5000, 'Java Default did not restore the left side.');
  return { javaName, databaseName };
}

async function exerciseQuickSwitchScheme(page, javaName, databaseName) {
  const picker = page.locator('.quick-input-widget:visible');
  const clickChoice = async label => {
    const target = picker.getByText(label, { exact: true }).first();
    await shown(target);
    const bounds = await target.boundingBox();
    assert.ok(bounds, `${label} was missing from the Quick Switch picker.`);
    await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  };
  const openScheme = async (expectedName, otherName) => {
    await page.keyboard.down('Control');
    await page.keyboard.press('Backquote');
    await page.keyboard.up('Control');
    await shown(picker);
    await shown(picker.getByText('Layout', { exact: true }));
    await clickChoice('Layout');
    await shown(picker.getByText('Default', { exact: true }));
    await shown(picker.getByText(expectedName, { exact: true }));
    assert.equal(await picker.getByText(otherName, { exact: true }).count(), 0,
      `The ${otherName} layout appeared in the other mode's Quick Switch picker.`);
  };
  await part(page, 'editor').getByRole('tab', { name: /fixture\.txt/ }).click();
  await openScheme(javaName, databaseName);
  await clickChoice(javaName);
  await hidden(picker);
  await waitFor(() => sidebarIsRight(page), 5000, 'Ctrl+Backtick did not apply the Java layout.');
  record('Quick Switch Scheme key', 'Ctrl+Backtick opened Scheme > Layout > Java layout and applied the selected layout');

  await click(page, 'Terminal');
  await shown(part(page, 'panel').locator('.integrated-terminal .xterm'));
  await part(page, 'panel').locator('.integrated-terminal .xterm-helper-textarea').first().focus();
  await openScheme(javaName, databaseName);
  await page.keyboard.press('Escape');
  await hidden(picker);
  await click(page, 'Terminal');
  await hidden(part(page, 'panel'));
  record('Quick Switch Scheme terminal', 'Ctrl+Backtick opened Scheme > Layout while the terminal held keyboard focus');

  await part(page, 'titlebar').getByRole('button', { name: 'Database Mode', exact: true }).click();
  await shown(toolHeader(page, 'Database Explorer'));
  await moveSidebarRightOnly(page);
  await part(page, 'editor').getByRole('tab', { name: /fixture\.txt/ }).click();
  await openScheme(databaseName, javaName);
  await clickChoice(databaseName);
  await hidden(picker);
  await waitFor(() => sidebarIsLeft(page), 5000, 'Ctrl+Backtick did not apply the Database layout.');
  record('Quick Switch Scheme Database key', 'Ctrl+Backtick opened Scheme > Layout > Database layout and restored its saved left dock');
  await part(page, 'titlebar').getByRole('button', { name: 'Java Mode', exact: true }).click();
  await shown(toolHeader(page, 'Project'));
}

async function exerciseToolWindowContextMenu(page) {
  const project = button(page, 'Project');
  const contextMenu = page.getByRole('menu', { name: 'Project tool window' });
  const right = part(page, 'auxiliarybar');
  await project.click({ button: 'right' });
  await shown(contextMenu);
  await shown(contextMenu.getByRole('menuitem', { name: 'Move to' }));
  await page.keyboard.press('Escape');
  await hidden(contextMenu);
  await shown(toolHeader(page, 'Project'));
  record('Tool window context Escape', 'Right-click opened the Project tool window menu and Escape dismissed it without moving the pane');

  await project.click({ button: 'right' });
  await shown(contextMenu);
  await contextMenu.getByRole('menuitem', { name: 'Move to' }).hover();
  const destination = contextMenu.getByRole('menu', { name: 'Move to' });
  await shown(destination);
  await destination.getByRole('menuitem', { name: 'Right' }).click();
  await waitFor(async () => (await right.isVisible()) && /PROJECT/i.test(await right.innerText()), 12000,
    'Project did not move to the right tool window area.');
  record('Tool window context Move', 'Right-click Project > Move to > Right moved the pane to the right side');

  await project.click({ button: 'right' });
  await shown(contextMenu);
  await contextMenu.getByRole('menuitem', { name: 'Hide' }).click();
  await hidden(right);
  record('Tool window context Hide', 'Right-click Project > Hide closed the moved pane');
  await page.keyboard.press('Shift+F12');
  await shown(toolHeader(page, 'Project'));
}

async function main() {
  console.log('Owned left tool window evidence: ' + evidence);
  const isolated = ['extensions-dir', 'shared-data-dir', 'agents-user-data-dir', 'agents-extensions-dir',
    'agent-plugins-dir', 'extensions-download-dir'].map(name => `--${name}=${path.join(evidence, name)}`);
  const launchArgs = [project, fixture, '--new-window', `--user-data-dir=${profile}`, ...isolated,
    `--extensionDevelopmentPath=${driver}`, '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes',
    '--disable-updates', '--disable-telemetry', '--disable-gpu', '--proxy-server=http://127.0.0.1:9',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'];
  const child = spawn(exe, launchArgs, { windowsHide: true, env });
  let endpoint, browser, page, exit, tail = '', restarted, restartBrowser, restartExit;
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
    if (injectTitlebarStack) await page.addStyleTag({ content:
      '.monaco-workbench.rb-workbench .part.titlebar:has(.menubar-menu-button.open) { position: relative; z-index: 50; }' });
    if (injectCurrentCss) await page.evaluate(css => {
      const style = document.createElement('style');
      style.textContent = css;
      document.body.append(style);
    }, fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8'));
    if (diagnoseTitlebar || diagnoseDbTitlebar) {
      if (diagnoseDbTitlebar) {
        await part(page, 'titlebar').getByRole('button', { name: 'Database Mode', exact: true }).click();
        await shown(toolHeader(page, 'Database Explorer'));
      }
      const titlebarItems = await part(page, 'titlebar').locator('button, [role="button"], .action-item').evaluateAll(elements =>
        elements.map(element => ({ tag: element.tagName, className: element.className,
          aria: element.getAttribute('aria-label'), title: element.getAttribute('title'),
          text: element.textContent?.trim().slice(0, 60),
          rect: (() => { const r = element.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })(),
          html: element.outerHTML.slice(0, 260) })).filter(item => item.rect[2] && item.rect[3]));
      fs.writeFileSync(path.join(evidence, 'titlebar-items.json'), JSON.stringify(titlebarItems, null, 2));
      const groups = await part(page, 'titlebar').evaluate(element => {
        const selectors = ['.rb-workbench-header', '.rb-header-project', '.rb-header-branch',
          '.rb-header-run-configuration', '.rb-database-top-tools',
          '[role="group"][aria-label="Java actions"]', '[role="group"][aria-label="Database actions"]',
          '.rb-workbench-modes', '.rb-workbench-utilities'];
        return selectors.map(selector => {
          const node = element.querySelector(selector);
          if (!node) return { selector, present: false };
          const rect = node.getBoundingClientRect(), style = getComputedStyle(node);
          return { selector, className: node.className, visible: Boolean(node.getClientRects().length),
            rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
            position: style.position, zIndex: style.zIndex, gridColumn: style.gridColumn };
        });
      });
      fs.writeFileSync(path.join(evidence, 'titlebar-groups.json'), JSON.stringify(groups, null, 2));
      if (diagnoseDbTitlebar && injectCurrentCss) {
        await part(page, 'titlebar').getByRole('button', { name: 'Java Mode', exact: true }).click({ timeout: 5000 });
        await shown(toolHeader(page, 'Project'));
        const javaGroups = await part(page, 'titlebar').evaluate(element =>
          ['.rb-header-run-configuration', '.rb-database-top-tools',
            '[role="group"][aria-label="Java actions"]', '.rb-workbench-modes']
            .map(selector => {
              const node = element.querySelector(selector), r = node?.getBoundingClientRect();
              return { selector, visible: Boolean(node?.getClientRects().length),
                rect: r && { x: r.x, y: r.y, width: r.width, height: r.height } };
            }));
        fs.writeFileSync(path.join(evidence, 'titlebar-java-groups.json'), JSON.stringify(javaGroups, null, 2));
        console.log('Injected CSS allowed the actual Database > Java mode button click.');
      }
      console.log('Titlebar DOM: ' + path.join(evidence, 'titlebar-items.json'));
      await page.screenshot({ path: path.join(evidence, 'titlebar.png') });
      return;
    }
    if (contextOnly) {
      await shown(toolHeader(page, 'Project'));
      await exerciseToolWindowContextMenu(page);
      return;
    }
    if (probeUnsavedLayout) {
      const sidebar = part(page, 'sidebar');
      const toolbar = part(page, 'titlebar');
      const currentWidth = async () => (await sidebar.boundingBox()).width;
      const resize = async (delta, label) => {
        const before = await currentWidth();
        const sash = page.locator('.primary-sidebar-sash:visible').first();
        const box = await sash.boundingBox();
        assert.ok(box, `${label} did not expose a side bar resize handle.`);
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + delta, y, { steps: 8 });
        await page.mouse.up();
        await waitFor(async () => Math.abs((await currentWidth()) - before) >= 40, 5000,
          `${label} resize did not change the side bar width.`);
        return await currentWidth();
      };
      const near = async (width, label) => {
        await waitFor(async () => Math.abs((await currentWidth()) - width) <= 18, 8000,
          `${label} width ${await currentWidth()}px did not restore ${width}px.`);
      };
      await shown(toolHeader(page, 'Project'));
      await moveSidebarRightOnly(page);
      const javaWidth = await resize(-90, 'Java Project');
      record('Unsaved Java layout', `Java Project was moved right and resized to ${javaWidth}px without saving a named layout`);
      await toolbar.getByRole('button', { name: 'Database Mode', exact: true }).click();
      await shown(toolHeader(page, 'Database Explorer'));
      await waitFor(() => sidebarIsLeft(page), 5000, 'Fresh Database default did not place Explorer left.');
      const databaseWidth = await resize(90, 'Database Explorer');
      record('Unsaved Database layout', `Database Explorer stayed left and was resized to ${databaseWidth}px without saving a named layout`);
      await toolbar.getByRole('button', { name: 'Java Mode', exact: true }).click();
      await shown(toolHeader(page, 'Project'));
      await waitFor(() => sidebarIsRight(page), 5000, 'Java did not restore its unsaved right dock.');
      await near(javaWidth, 'Java Project');
      await toolbar.getByRole('button', { name: 'Database Mode', exact: true }).click();
      await shown(toolHeader(page, 'Database Explorer'));
      await waitFor(() => sidebarIsLeft(page), 5000, 'Database did not restore its unsaved left dock.');
      await near(databaseWidth, 'Database Explorer');
      record('Unsaved mode switches', 'Java and Database preserved separate unsaved side bar positions and widths');
      fs.writeFileSync(quit, '');
      await waitFor(() => exit, 16000, 'Unsaved layout probe did not quit cleanly.');
      assert.equal(exit.code, 0);
      await browser.close();
      browser = undefined;
      const restartQuit = path.join(evidence, 'unsaved-layout-restart-quit');
      restarted = spawn(exe, launchArgs, { windowsHide: true, env: { ...env, RB_NATIVE_TOOLS_QUIT: restartQuit } });
      let restartEndpoint, restartTail = '';
      for (const stream of [restarted.stdout, restarted.stderr]) stream.on('data', data => {
        restartTail = (restartTail + data).slice(-12000);
        restartEndpoint ||= restartTail.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
      });
      restarted.on('error', error => { restartExit = { error }; });
      restarted.on('exit', code => { restartExit = { code }; });
      await waitFor(() => restartEndpoint || restartExit, 90000, 'Unsaved layout restart did not expose DevTools.');
      if (restartExit) throw Error('Unsaved layout probe exited during restart.', { cause: restartExit.error });
      restartBrowser = await chromium.connectOverCDP(restartEndpoint);
      const restartPage = await waitFor(async () => {
        for (const context of restartBrowser.contexts()) for (const candidate of context.pages()) {
          if (await candidate.locator('.monaco-workbench').count()) return candidate;
        }
      }, 90000, 'Unsaved layout restart did not show a workbench.');
      await shown(toolHeader(restartPage, 'Database Explorer'));
      await waitFor(() => sidebarIsLeft(restartPage), 8000, 'Database unsaved left dock did not survive restart.');
      await waitFor(async () => Math.abs((await part(restartPage, 'sidebar').boundingBox()).width - databaseWidth) <= 18,
        8000, 'Database unsaved width did not survive restart.');
      await part(restartPage, 'titlebar').getByRole('button', { name: 'Java Mode', exact: true }).click();
      await shown(toolHeader(restartPage, 'Project'));
      await waitFor(() => sidebarIsRight(restartPage), 8000, 'Java unsaved right dock did not survive restart.');
      await waitFor(async () => Math.abs((await part(restartPage, 'sidebar').boundingBox()).width - javaWidth) <= 18,
        8000, 'Java unsaved width did not survive restart.');
      record('Unsaved layout restart', 'Both modes restored their unsaved dock positions and widths after a full process restart');
      fs.writeFileSync(restartQuit, '');
      await waitFor(() => restartExit, 16000, 'Restarted unsaved layout probe did not quit cleanly.');
      assert.equal(restartExit.code, 0);
      fs.writeFileSync(path.join(evidence, 'unsaved-layout-receipt.json'), JSON.stringify({
        build: product.rocketbrainDesktop.version, javaWidth, databaseWidth, steps,
      }, null, 2));
      return;
    }
    if (probeQuickSwitch) {
      await page.evaluate(() => {
        window.__rbQuickTrace = [];
        let last = '';
        const capture = () => {
          const visible = [...document.querySelectorAll('.quick-input-widget')]
            .filter(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden');
          const state = JSON.stringify(visible.map(node => ({ text: node.innerText?.slice(0, 120),
            className: node.className, active: document.activeElement?.className })));
          if (state !== last) { window.__rbQuickTrace.push({ at: performance.now(), state }); last = state; }
        };
        new MutationObserver(capture).observe(document.body,
          { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
        capture();
      });
      const picker = page.locator('.quick-input-widget:visible');
      const clickChoice = async label => {
        const target = picker.getByText(label, { exact: true }).first();
        await shown(target);
        const box = await target.boundingBox();
        assert.ok(box, `Quick Switch omitted ${label}.`);
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      };
      await shown(toolHeader(page, 'Project'));
      await part(page, 'editor').getByRole('tab', { name: /fixture\.txt/ }).click();
      await page.keyboard.down('Control');
      await page.keyboard.press('Backquote');
      await page.keyboard.up('Control');
      await shown(picker.getByText('Layout', { exact: true }));
      await clickChoice('Layout');
      await shown(picker.getByText('Default', { exact: true }));
      await page.keyboard.press('Escape');
      await hidden(picker);
      record('Quick Switch Java key', 'Ctrl+Backtick opened Scheme > Layout > Default from Java editor focus');
      await clickMenuItem(page, 'View', ['Quick Switch Scheme'], 'Layout');
      await shown(picker.getByText('Default', { exact: true }));
      await page.keyboard.press('Escape');
      await hidden(picker);
      record('Quick Switch View menu', 'View > Quick Switch Scheme > Layout opened the second picker');
      await part(page, 'titlebar').getByRole('button', { name: 'Database Mode', exact: true }).click();
      await shown(toolHeader(page, 'Database Explorer'));
      await delay(1500);
      await part(page, 'editor').getByRole('tab', { name: /fixture\.txt/ }).click();
      await page.keyboard.down('Control');
      await page.keyboard.press('Backquote');
      await page.keyboard.up('Control');
      await shown(picker.getByText('Layout', { exact: true }));
      await clickChoice('Layout');
      await shown(picker.getByText('Default', { exact: true }));
      await clickChoice('Default');
      await hidden(picker);
      await shown(toolHeader(page, 'Database Explorer'));
      record('Quick Switch Database key', 'Ctrl+Backtick opened Scheme > Layout > Default and applied it in Database mode');
      fs.writeFileSync(path.join(evidence, 'quick-switch-trace.json'), JSON.stringify(
        await page.evaluate(() => window.__rbQuickTrace), null, 2));
      return;
    }
    if (probeDbTopBar) {
      const toggleSingleBar = async currentPage => {
        await currentPage.keyboard.press('Control+Shift+a');
        const actionPicker = currentPage.locator('.quick-input-widget:visible');
        await shown(actionPicker);
        await actionPicker.locator('input').first().fill('Use Single Tool Window Bar');
        await shown(actionPicker.getByText('Use Single Tool Window Bar', { exact: true }));
        await currentPage.keyboard.press('Enter');
        await hidden(actionPicker);
      };
      await part(page, 'titlebar').getByRole('button', { name: 'Database Mode', exact: true }).click();
      await shown(toolHeader(page, 'Database Explorer'));
      const title = part(page, 'titlebar');
      const top = title.locator('.rb-database-top-tools:visible');
      const picker = page.locator('.quick-input-widget:visible');
      for (const name of ['Database Explorer', 'Database Output', 'Files']) {
        await shown(top.getByRole('button', { name, exact: true }));
      }
      await hidden(rail(page));
      await top.getByRole('button', { name: 'More Database Tool Windows' }).click();
      await shown(picker.getByText('Files', { exact: true }));
      const row = picker.locator('.monaco-list-row').filter({ hasText: 'Files' }).first();
      await shown(row);
      fs.writeFileSync(path.join(evidence, 'database-more-files-row.html'), await row.evaluate(element => element.outerHTML));
      const unpin = row.locator('[title="Unpin Files"], [aria-label="Unpin Files"]');
      await shown(unpin);
      await unpin.click();
      await page.keyboard.press('Escape');
      await hidden(picker);
      await hidden(top.getByRole('button', { name: 'Files', exact: true }));
      record('Database More Unpin', 'More Database Tool Windows > Unpin Files removed Files from the top bar');
      await top.getByRole('button', { name: 'More Database Tool Windows' }).click();
      const pinRow = picker.locator('.monaco-list-row').filter({ hasText: 'Files' }).first();
      await shown(pinRow);
      await pinRow.locator('[title="Pin Files"], [aria-label="Pin Files"]').click();
      await page.keyboard.press('Escape');
      await hidden(picker);
      await shown(top.getByRole('button', { name: 'Files', exact: true }));
      record('Database More Pin', 'More Database Tool Windows > Pin Files restored Files to the top bar');
      await top.getByRole('button', { name: 'Files', exact: true }).click({ button: 'right' });
      const context = page.getByRole('menu', { name: 'Files tool window' });
      await shown(context);
      await context.getByRole('menuitem', { name: 'Unpin', exact: true }).click();
      await hidden(top.getByRole('button', { name: 'Files', exact: true }));
      record('Database context Unpin', 'Right-click Files > Unpin removed its top button');
      await page.keyboard.press('Control+Shift+a');
      await shown(picker);
      await picker.locator('input').first().fill('Use Single Tool Window Bar');
      await shown(picker.getByText('Use Single Tool Window Bar', { exact: true }));
      await page.keyboard.press('Enter');
      await hidden(picker);
      await hidden(top);
      await shown(rail(page));
      record('Single Tool Window Bar off', 'Ctrl+Shift+A moved Database tool buttons from the top bar to the side rail');
      await page.keyboard.press('Control+Shift+a');
      await shown(picker);
      await picker.locator('input').first().fill('Use Single Tool Window Bar');
      await shown(picker.getByText('Use Single Tool Window Bar', { exact: true }));
      await page.keyboard.press('Enter');
      await hidden(picker);
      await shown(top);
      await hidden(rail(page));
      record('Single Tool Window Bar on', 'Ctrl+Shift+A restored the Database top tool window bar and its default hidden side rail');
      await page.keyboard.press('Control+Shift+a');
      await shown(picker);
      await picker.locator('input').first().fill('Use Single Tool Window Bar');
      await shown(picker.getByText('Use Single Tool Window Bar', { exact: true }));
      await page.keyboard.press('Enter');
      await hidden(picker);
      await hidden(top);
      await shown(rail(page));
      fs.writeFileSync(quit, '');
      await waitFor(() => exit, 16000, 'The Database top bar probe did not quit cleanly.');
      assert.equal(exit.code, 0);
      await browser.close();
      browser = undefined;
      const restartQuit = path.join(evidence, 'db-top-restart-quit');
      restarted = spawn(exe, launchArgs, { windowsHide: true, env: { ...env, RB_NATIVE_TOOLS_QUIT: restartQuit } });
      let restartEndpoint, restartTail = '';
      for (const stream of [restarted.stdout, restarted.stderr]) stream.on('data', data => {
        restartTail = (restartTail + data).slice(-12000);
        restartEndpoint ||= restartTail.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
      });
      restarted.on('error', error => { restartExit = { error }; });
      restarted.on('exit', code => { restartExit = { code }; });
      await waitFor(() => restartEndpoint || restartExit, 90000, 'Restarted Database probe did not expose DevTools.');
      if (restartExit) throw Error('Database probe exited during restart.', { cause: restartExit.error });
      restartBrowser = await chromium.connectOverCDP(restartEndpoint);
      const restartPage = await waitFor(async () => {
        for (const context of restartBrowser.contexts()) for (const candidate of context.pages()) {
          if (await candidate.locator('.monaco-workbench').count()) return candidate;
        }
      }, 90000, 'Restarted Database workbench did not appear.');
      page = restartPage;
      await shown(toolHeader(restartPage, 'Database Explorer'));
      const restartedTop = part(restartPage, 'titlebar').locator('.rb-database-top-tools:visible');
      await hidden(restartedTop);
      await shown(rail(restartPage));
      await delay(2000);
      await restartPage.keyboard.press('Control+Shift+a');
      const restartPicker = restartPage.locator('.quick-input-widget:visible');
      await shown(restartPicker);
      await restartPicker.locator('input').first().fill('Use Single Tool Window Bar');
      await shown(restartPicker.getByText('Use Single Tool Window Bar', { exact: true }));
      await restartPage.keyboard.press('Enter');
      await hidden(restartPicker);
      await shown(restartedTop);
      await hidden(rail(restartPage));
      await hidden(restartedTop.getByRole('button', { name: 'Files', exact: true }));
      record('Database top bar restart Off', 'The hidden top bar, visible side rail and unpinned Files choice persisted across a full process restart');
      fs.writeFileSync(restartQuit, '');
      await waitFor(() => restartExit, 16000, 'The restarted Database probe did not quit cleanly.');
      assert.equal(restartExit.code, 0);
      await restartBrowser.close();
      restartBrowser = undefined;
      const secondQuit = path.join(evidence, 'db-top-second-restart-quit');
      restarted = spawn(exe, launchArgs, { windowsHide: true, env: { ...env, RB_NATIVE_TOOLS_QUIT: secondQuit } });
      restartExit = undefined;
      let secondEndpoint, secondTail = '';
      for (const stream of [restarted.stdout, restarted.stderr]) stream.on('data', data => {
        secondTail = (secondTail + data).slice(-12000);
        secondEndpoint ||= secondTail.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
      });
      restarted.on('error', error => { restartExit = { error }; });
      restarted.on('exit', code => { restartExit = { code }; });
      await waitFor(() => secondEndpoint || restartExit, 90000, 'Second Database restart did not expose DevTools.');
      if (restartExit) throw Error('Database probe exited during its second restart.', { cause: restartExit.error });
      restartBrowser = await chromium.connectOverCDP(secondEndpoint);
      const secondPage = await waitFor(async () => {
        for (const context of restartBrowser.contexts()) for (const candidate of context.pages()) {
          if (await candidate.locator('.monaco-workbench').count()) return candidate;
        }
      }, 90000, 'Second Database restart did not show a workbench.');
      page = secondPage;
      await shown(toolHeader(secondPage, 'Database Explorer'));
      await delay(2000);
      const secondTop = part(secondPage, 'titlebar').locator('.rb-database-top-tools:visible');
      await shown(secondTop);
      await hidden(rail(secondPage));
      await hidden(secondTop.getByRole('button', { name: 'Files', exact: true }));
      record('Database top bar restart On', 'The restored top bar, hidden default side rail and unpinned Files choice persisted across another process restart');
      await toggleSingleBar(secondPage);
      await hidden(secondTop);
      await shown(rail(secondPage));
      await waitForMenuChoice(secondPage, 'View', ['Appearance'], 'Tool Window Bars');
      await clickMenuItem(secondPage, 'View', ['Appearance'], 'Tool Window Bars');
      await hidden(rail(secondPage));
      await toggleSingleBar(secondPage);
      await shown(secondTop);
      await hidden(rail(secondPage));
      await toggleSingleBar(secondPage);
      await hidden(secondTop);
      await hidden(rail(secondPage));
      record('Database explicit rail hide', 'A side rail hidden through View stayed hidden across top bar On and Off switches');
      fs.writeFileSync(secondQuit, '');
      await waitFor(() => restartExit, 16000, 'The second restarted Database probe did not quit cleanly.');
      assert.equal(restartExit.code, 0);
      return;
    }
    if (quickKeyOnly) {
      await shown(toolHeader(page, 'Project'));
      await delay(2000);
      await part(page, 'editor').getByRole('tab', { name: /fixture\.txt/ }).click();
      await page.evaluate(() => {
        window.__rbKeyTrace = [];
        for (const kind of ['keydown', 'keyup']) document.addEventListener(kind, event => {
          window.__rbKeyTrace.push({ at: performance.now(), kind, key: event.key, code: event.code,
            ctrl: event.ctrlKey, target: event.target?.className });
        }, true);
        let visible = false;
        new MutationObserver(() => {
          const picker = document.querySelector('.quick-input-widget:not(.hidden)');
          const next = Boolean(picker && picker.getClientRects().length);
          if (next !== visible) {
            window.__rbKeyTrace.push({ at: performance.now(), kind: 'picker', visible: next,
              text: picker?.innerText?.slice(0, 120) });
            visible = next;
          }
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
      });
      await page.keyboard.down('Control');
      await page.keyboard.press('Backquote');
      await delay(200);
      const picker = page.locator('.quick-input-widget:visible');
      console.log('Held Ctrl: ' + JSON.stringify({ count: await picker.count(),
        text: await picker.count() ? await picker.first().innerText() : null }));
      await page.screenshot({ path: path.join(evidence, 'quick-key-held.png') });
      await page.keyboard.up('Control');
      await delay(300);
      console.log('Released Ctrl: ' + JSON.stringify({ count: await picker.count(),
        text: await picker.count() ? await picker.first().innerText() : null }));
      await page.screenshot({ path: path.join(evidence, 'quick-key-released.png') });
      await page.keyboard.press('Control+Backquote');
      await delay(300);
      console.log('Combined press: ' + JSON.stringify({ count: await picker.count(),
        text: await picker.count() ? await picker.first().innerText() : null }));
      fs.writeFileSync(path.join(evidence, 'quick-key-trace.json'), JSON.stringify(
        await page.evaluate(() => window.__rbKeyTrace), null, 2));
      return;
    }
    if (namedOnly) {
      await shown(toolHeader(page, 'Project'));
      await delay(3000);
      await exerciseNamedLayouts(page);
      return;
    }
    if (layoutMenuOnly) {
      await shown(toolHeader(page, 'Project'));
      await clickMenuItem(page, 'View', ['Appearance'], 'Move Primary Side Bar Right');
      await waitFor(() => sidebarIsRight(page), 5000, 'View did not move the side bar right.');
      await resetLayoutThroughWindow(page);
      await clickMenuItem(page, 'View', ['Appearance'], 'Move Primary Side Bar Right');
      await waitFor(() => sidebarIsRight(page), 5000, 'View did not move the side bar right again.');
      await page.keyboard.press('Shift+F12');
      await waitFor(() => sidebarIsLeft(page), 5000, 'Shift+F12 did not restore the left side bar.');
      record('Default layout shortcut', 'Shift+F12 restored the default left-side layout');
      await exerciseToolWindowContextMenu(page);
      return;
    }
    if (diagnoseInitialDb) {
      const state = async () => page.evaluate(() => {
        const root = document.querySelector('.monaco-workbench');
        const region = id => {
          const element = document.getElementById(`workbench.parts.${id}`);
          return { visible: Boolean(element && getComputedStyle(element).display !== 'none'),
            text: element?.innerText?.slice(0, 100) ?? '' };
        };
        return { mode: root?.getAttribute('data-rocketbrain-mode'),
          preference: localStorage.getItem('rocketbrain.workbench.layout'),
          sidebar: region('sidebar'), auxiliarybar: region('auxiliarybar') };
      });
      console.log('Fresh Java layout: ' + JSON.stringify(await state()));
      await part(page, 'titlebar').getByRole('button', { name: 'Database Mode', exact: true }).click();
      await shown(toolHeader(page, 'Database Explorer'));
      await delay(3000);
      console.log('Fresh Database layout: ' + JSON.stringify(await state()));
      await page.screenshot({ path: path.join(evidence, 'fresh-database-layout.png') });
      fs.writeFileSync(quit, '');
      await waitFor(() => exit, 16000, 'The fresh Database window did not quit cleanly.');
      assert.equal(exit.code, 0);
      return;
    }
    await exercise(page);
    await exerciseToolWindowMenus(page);
    await moveSidebarThroughView(page);
    await resetLayoutThroughWindow(page);
    if (probeSidebarMenu) {
      await inspectSidebarMenu(page, 'immediate');
      await delay(1500);
      await inspectSidebarMenu(page, 'after-1.5s');
      return;
    }
    await moveSidebarThroughView(page);
    await page.keyboard.press('Shift+F12');
    await waitFor(() => sidebarIsLeft(page), 5000, 'Shift+F12 did not restore the default left side bar.');
    record('Default layout shortcut', 'Shift+F12 restored the default tool window layout in the installed application');
    await exerciseToolWindowContextMenu(page);
    const namedLayouts = withNamedLayouts ? await exerciseNamedLayouts(page) : undefined;
    if (namedLayouts) await moveSidebarRightOnly(page);
    else await moveSidebarThroughView(page);
    fs.writeFileSync(quit, '');
    await waitFor(() => exit, 16000, 'The isolated window did not quit cleanly.');
    assert.equal(exit.code, 0);
    await browser.close();
    browser = undefined;

    const restartQuit = path.join(evidence, 'restart-quit');
    restarted = spawn(exe, launchArgs, { windowsHide: true, env: { ...env, RB_NATIVE_TOOLS_QUIT: restartQuit } });
    let restartEndpoint, restartTail = '';
    const captureRestart = data => {
      restartTail = (restartTail + data).slice(-12000);
      restartEndpoint ||= restartTail.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];
    };
    for (const stream of [restarted.stdout, restarted.stderr]) stream.on('data', captureRestart);
    restarted.on('error', error => { restartExit = { error }; });
    restarted.on('exit', code => { restartExit = { code }; });
    await waitFor(() => restartEndpoint || restartExit, 90000, 'Restarted Electron did not expose loopback DevTools.');
    if (restartExit) throw Error('Rocketbrain exited during restart.', { cause: restartExit.error });
    restartBrowser = await chromium.connectOverCDP(restartEndpoint);
    const restartPage = await waitFor(async () => {
      for (const context of restartBrowser.contexts()) for (const candidate of context.pages()) {
        if (await rail(candidate).count()) return candidate;
      }
    }, 90000, 'The restarted workbench did not show its tool rail.');
    await shown(toolHeader(restartPage, 'Project'));
    await waitFor(() => sidebarIsRight(restartPage), 12000, 'The View side bar position was not restored after restart.');
    await restartPage.screenshot({ path: path.join(evidence, 'view-sidebar-right-restarted.png') });
    record('View layout restart', 'The user-selected right side bar position survived a complete Rocketbrain process restart');
    if (namedLayouts) {
      await waitForMenuChoice(restartPage, 'Window', ['Layouts'], namedLayouts.javaName);
      const javaMenu = await layoutMenuText(restartPage);
      assert.equal(javaMenu.includes(namedLayouts.javaName), true);
      assert.equal(javaMenu.includes(namedLayouts.databaseName), false);
      await part(restartPage, 'titlebar').getByRole('button', { name: 'Database Mode', exact: true }).click();
      await shown(toolHeader(restartPage, 'Database Explorer'));
      await waitForMenuChoice(restartPage, 'Window', ['Layouts'], namedLayouts.databaseName);
      const dbMenu = await layoutMenuText(restartPage);
      assert.equal(dbMenu.includes(namedLayouts.databaseName), true);
      assert.equal(dbMenu.includes(namedLayouts.javaName), false);
      record('Named layout restart', 'Java and Database names persisted in their own menus after a complete process restart');
    }
    fs.writeFileSync(restartQuit, '');
    await waitFor(() => restartExit, 16000, 'The restarted window did not quit cleanly.');
    assert.equal(restartExit.code, 0);
    const receipt = path.join(evidence, 'desktop-native-tools-receipt.json');
    const workbench = fs.readFileSync(path.join(app, 'out/vs/workbench/workbench.desktop.main.js'));
    const verificationStatus = injectTitlebarStack ? 'diagnostic'
      : steps.some(step => step.result.startsWith('UNVERIFIED:')) ? 'partial' : 'pass';
    fs.writeFileSync(receipt, JSON.stringify({ build: product.rocketbrainDesktop.version,
      installedWorkbenchSha256: crypto.createHash('sha256').update(workbench).digest('hex'),
      scope: 'left-tool-windows-and-view-layout', verificationStatus, menuReadiness, steps }, null, 2));
    console.log(verificationStatus.toUpperCase() + ' ' + receipt);
  } catch (error) {
    if (probeQuickSwitch && page && !exit) {
      fs.writeFileSync(path.join(evidence, 'quick-switch-trace.json'), JSON.stringify(
        await page.evaluate(() => window.__rbQuickTrace ?? []).catch(() => []), null, 2));
    }
    if (page && (!exit || (restarted && !restartExit))) {
      await page.screenshot({ path: path.join(evidence, 'failed.png'), timeout: 5000 }).catch(() => {});
    }
    throw error;
  } finally {
    if (!exit) child.kill();
    await browser?.close().catch(() => {});
    if (restarted && !restartExit) restarted.kill();
    await restartBrowser?.close().catch(() => {});
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
