'use strict';

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { browserRuntime } = require('./helpers/browser-runtime');
const { compiledRegistration } = require('../desktop/patch-workbench.cjs');

const first = '11111111-1111-4111-8111-111111111111';
const second = '22222222-2222-4222-8222-222222222222';
const secret = 'test-only-password';
const descendants = node => node.children.flatMap(child => [child, ...descendants(child)]);
const withClass = (node, name) => descendants(node).find(el =>
  el.className.split(/\s+/).includes(name) || el.classList.contains(name));
const button = (node, label) => descendants(node).find(el => el.tag === 'button' &&
  (el.textContent === label || el.getAttribute('aria-label') === label));
const texts = node => [node, ...descendants(node)].map(el => el.textContent || '').join('\n');

function createSession(firstFailure = { code: 'ER_ACCESS_DENIED_ERROR', sqlState: '28000' }) {
  const profiles = [[first, 'Reporting'], [second, 'Inventory']].map(([id, name]) => ({
    id, revision: 1, hasSavedPassword: false, profile: { id, name, group: '', color: 'none',
      provider: 'mysql', host: 'localhost', port: 3306, database: 'app', user: 'dev',
      tls: { mode: 'disabled' }, ssh: null }
  }));
  let attempts = 0;
  return createDataSourceDialogSession({
    list: () => structuredClone(profiles),
    async test() {
      attempts++;
      if (attempts === 1) throw Object.assign(Error('Server diagnostic containing ' + secret), firstFailure);
      if (attempts === 2) throw Object.assign(Error('Internal transport details'), { code: 'ECONNREFUSED' });
      return { database: 'app', serverVersion: '8.4.13' };
    },
    async save() { assert.fail('Testing a connection must leave the profile unsaved.'); },
    async remove() { assert.fail('Testing a connection must keep both profiles.'); }
  }, { selectedId: first, isTrusted: () => true });
}

async function openDialog(t) {
  const session = createSession(), copies = [], openedUrls = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    nativeHostService: { windowId: 1, async writeClipboardText(value) { copies.push(value); } },
    externalCommands: {
      'rocketbrain.connections.dialogOpen': () => ({ sessionId: 'feedback-test', ...session.snapshot() }),
      'rocketbrain.connections.dialogAction': req => session.dispatch(req),
      'vscode.open': uri => openedUrls.push(uri.toString())
    }
  });
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: first });
  const auxiliary = workbench.auxiliaryWindows.at(-1);
  const backdrop = () => auxiliary.container.querySelector('.rb-datasources-backdrop');
  const dialog = backdrop().children[0];
  const popup = () => withClass(dialog, 'rb-datasources-test-popup');
  const click = async el => { assert.ok(el, 'missing dialog control'); el.click(); await flush(); await flush(); };
  const run = () => click(button(dialog, 'Test Connection'));
  t.after(() => workbench.dispose());
  return { session, copies, openedUrls, auxiliary, backdrop, dialog, popup, click, run };
}

test('Data Sources and Drivers shows and copies only the selected test failure and keeps the draft on dismiss', async t => {
  const { session, copies, auxiliary, backdrop, dialog, popup, click, run } = await openDialog(t);
  const password = descendants(dialog).find(el => el.getAttribute('aria-label') === 'Password');
  password.value = secret;
  password.listeners.get('input')();
  await run();
  const snapshot = session.snapshot();
  assert.equal(snapshot.selectedId, first);
  assert.equal(snapshot.selected.test.ok, false);
  const safeMessage = snapshot.selected.test.diagnostics?.message ?? snapshot.selected.problems[0].message;
  assert.ok(popup(), 'failed Test Connection did not open the feedback popup');
  assert.equal(popup().getAttribute('role'), 'dialog');
  assert.equal(popup().getAttribute('aria-label'), 'Connection test failed');
  assert.ok(descendants(popup()).some(el => el.textContent === 'Failed'));
  assert.ok(texts(popup()).includes(safeMessage));
  assert.doesNotMatch(JSON.stringify(snapshot) + texts(popup()), new RegExp(secret));
  for (const action of ['Copy', 'Search Error', 'Troubleshooting', 'Specify Version']) {
    assert.ok(button(popup(), action), 'missing failure action ' + action);
  }
  const indicator = () => button(dialog, 'Show connection test result');
  assert.ok(indicator() && withClass(dialog, 'rb-datasources-test-indicator') === indicator());
  await click(button(popup(), 'Copy'));
  assert.equal(copies.length, 1);
  assert.ok(copies[0].includes(safeMessage));
  assert.doesNotMatch(copies[0], new RegExp(secret));
  if (!popup()) await click(indicator());
  auxiliary.window.sendKey({ key: 'Escape', target: popup(), preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.ok(!popup());
  assert.ok(backdrop()?.children[0] === dialog);
  await click(indicator());
  assert.ok(popup());
  const outside = button(dialog, 'Cancel');
  dialog.listeners.get('pointerdown')({ target: outside, preventDefault() {}, stopPropagation() {} });
  assert.ok(!popup());
  assert.ok(backdrop()?.children[0] === dialog);
  assert.deepEqual(session.snapshot(), snapshot);

  await run();
  const secondMessage = session.snapshot().selected.test.diagnostics?.message ?? session.snapshot().selected.problems[0].message;
  assert.notEqual(secondMessage, safeMessage);
  assert.ok(texts(popup()).includes(secondMessage));
  assert.ok(!texts(popup()).includes(safeMessage));
  await run();
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.ok(!popup());
  assert.ok(!texts(dialog).includes(secondMessage), 'a successful retry must clear the previous failure');
});

test('a different settings tab or source cannot retain the previous connection failure popup', async t => {
  const { session, dialog, click, popup, run } = await openDialog(t);
  await run();
  assert.ok(popup());
  await click(button(dialog, 'SSH/SSL'));
  assert.ok(!popup());
  await click(button(dialog, 'General'));
  assert.ok(!popup());
  await run();
  assert.ok(popup());
  await click(descendants(dialog).find(el => el.dataset.sourceId === second));
  assert.equal(session.snapshot().selectedId, second);
  assert.ok(!popup());
  assert.ok(!button(dialog, 'Show connection test result'));
});

test('failure links only send safe search fields and version editing preserves the draft until confirmed', async t => {
  const { session, copies, openedUrls, auxiliary, dialog, click, popup, run } = await openDialog(t);
  await run();
  const error = session.snapshot().selected.test.diagnostics;
  assert.equal(error.code, 'ER_ACCESS_DENIED_ERROR');
  assert.equal(error.sqlState, '28000');
  await click(button(popup(), 'Search Error'));
  const query = new URL(openedUrls[0]);
  assert.equal(query.origin + query.pathname, 'https://www.google.com/search');
  assert.deepEqual([...query.searchParams], [['q', 'MySQL 28000 ER_ACCESS_DENIED_ERROR']]);
  await click(button(popup(), 'Troubleshooting'));
  assert.equal(openedUrls[1], 'https://www.jetbrains.com/help/datagrip/connectivity-problems.html');
  const versionDialog = () => withClass(auxiliary.container, 'rb-datasources-version-dialog');
  const versionInput = () => versionDialog() && descendants(versionDialog()).find(el => el.tag === 'input');
  const typeVersion = text => { versionInput().value = text; versionInput().listeners.get('input')(); };
  const editVersion = () => click(button(popup(), 'Specify Version'));
  const sendKey = key => auxiliary.window.sendKey({ key, target: versionInput(), preventDefault() {}, stopPropagation() {} });
  await editVersion();
  assert.ok(!popup().contains(versionDialog()));
  assert.equal(dialog.inert, true);
  assert.equal(versionDialog().getAttribute('aria-modal'), 'true');
  assert.ok(texts(versionDialog()).includes('Enter database version'));
  assert.equal(auxiliary.window.document.activeElement, versionInput());
  assert.equal(button(versionDialog(), 'OK').disabled, true);
  sendKey('Enter');
  assert.ok(versionDialog());
  typeVersion('invalid');
  await click(button(versionDialog(), 'OK'));
  assert.equal(versionInput().value, 'invalid');
  assert.match(texts(versionDialog()), /Enter a version/);
  await click(button(versionDialog(), 'Cancel'));
  assert.ok(!versionInput());
  assert.ok(!dialog.inert);
  assert.equal(auxiliary.window.document.activeElement, button(popup(), 'Specify Version'));
  assert.equal(session.snapshot().selected.profile.declaredServerVersion, undefined);
  await click(button(popup(), 'Edit DBMS version'));
  typeVersion('10.6');
  sendKey('Escape');
  await flush();
  assert.ok(popup() && !versionInput());
  assert.equal(auxiliary.window.document.activeElement, button(popup(), 'Edit DBMS version'));
  assert.equal(session.snapshot().selected.profile.declaredServerVersion, undefined);
  await editVersion();
  typeVersion('8.4.13');
  sendKey('Enter');
  await flush(); await flush();
  assert.ok(!versionDialog() && !dialog.inert);
  assert.equal(session.snapshot().selected.profile.declaredServerVersion, '8.4.13');
  if (!popup()) await click(button(dialog, 'Show connection test result'));
  await click(button(popup(), 'Copy'));
  assert.match(copies.at(-1), /DBMS: MySQL \(8\.4\.13\)/);
  assert.doesNotMatch(copies.at(-1), new RegExp(secret));
  await editVersion();
  assert.equal(versionInput().value, '8.4.13');
  typeVersion(''); await click(button(versionDialog(), 'Close Database Version'));
  assert.equal(session.snapshot().selected.profile.declaredServerVersion, '8.4.13');
  await editVersion(); typeVersion('');
  await click(button(versionDialog(), 'OK'));
  assert.ok(!session.snapshot().selected.profile.declaredServerVersion);
  await run();
  assert.equal(session.snapshot().selected.test.diagnostics.code, 'ECONNREFUSED');
  await click(button(popup(), 'Copy'));
  assert.match(copies.at(-1), /ECONNREFUSED/);
  assert.doesNotMatch(copies.at(-1), /ER_ACCESS_DENIED_ERROR/);
});

const runtime = browserRuntime();
// This uses a headless renderer with actual pointer/keyboard events. Native
// installed-window and original DataGrip observations are recorded separately.
test('headless Chromium places the rendered failure balloon above Test Connection in the settings pane', {
  skip: runtime.skip, timeout: 60000
}, async t => {
  const session = createSession({ code: 'ECONNREFUSED' });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 996, height: 757 } });
  await page.evaluate(colors => {
    const style = document.documentElement.style;
    for (const [name, color] of Object.entries(colors)) style.setProperty('--vscode-' + name.replaceAll('.', '-'), color);
    style.colorScheme = 'dark';
    document.body.style.font = '13px "Segoe UI", sans-serif';
  }, require('../themes/rocketbrain-dark.json').colors);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.exposeFunction('dialogService', (id, request) => {
    if (id === 'rocketbrain.connections.dialogOpen') return { sessionId: 'feedback-test', ...session.snapshot() };
    assert.equal(id, 'rocketbrain.connections.dialogAction');
    return session.dispatch(request);
  });
  // Use the shipping contribution factory, replacing the platform's minified
  // service bindings with browser test services before it registers the class.
  const bundle = compiledRegistration();
  const head = /^;\(\(([^()]+)\)=>\{/.exec(bundle);
  const end = bundle.lastIndexOf('})(');
  assert.ok(head && end > head[0].length, 'expected the compiled Workbench contribution factory');
  await page.evaluate(() => {
    const noop = () => {};
    window.stub = new Proxy(noop, { get: () => noop });
    // createDecorator, by its name in the bundle of the workbench.
    window.pe = () => noop;
    window.services = {
      Registry: { as: () => ({ getQuickAccessProvider: noop, getQuickAccessProviders: () => [], registerDefaultConfigurations: noop }) },
      registerWorkbenchContribution2(_id, Type) { window.Contribution = Type; },
      DisposableStore: class {
        constructor() { this.items = []; }
        add(item) { this.items.push(item); return item; }
        dispose() { for (const item of this.items) item.dispose(); }
      }
    };
  });
  await page.addScriptTag({ content: '(' + bundle.slice(2, end + 1) + ')(...' +
    JSON.stringify(head[1].split(',')) + '.map(name => window.services[name] || window.stub));' });
  assert.deepEqual(pageErrors, []);
  await page.evaluate(async selectedId => {
    const root = document.createElement('main'), container = document.createElement('div');
    document.body.style.margin = '0';
    container.style.cssText = 'width:100vw;height:100vh;position:relative';
    document.body.append(root, container);
    const disposable = () => ({ dispose() {} });
    const contribution = Object.assign(Object.create(window.Contribution.prototype), {
      root, layout: {}, workspace: { getWorkspace: () => ({ folders: [] }) }, hostService: {}, commands: { executeCommand: window.dialogService }, notifications: { error(e) { throw e; } },
      nativeHost: { async writeClipboardText(text) { window.copiedText = text; } },
      auxiliaryWindows: { async open() { return { container, window, onUnload: disposable,
        onBeforeUnload: disposable, onDidLayout: disposable, whenStylesHaveLoaded: Promise.resolve(),
        dispose() { container.remove(); } }; } }
    });
    await contribution.openDataSourcesAndDrivers({ selectedId });
  }, first);
  await page.getByRole('button', { name: 'Test Connection', exact: true }).click({ timeout: 4000 });
  const balloon = page.getByRole('dialog', { name: 'Connection test failed' });
  await balloon.waitFor({ timeout: 4000 });
  const geometry = await page.evaluate(() => {
    const rect = el => el.getBoundingClientRect().toJSON();
    const popup = document.querySelector('.rb-datasources-test-popup');
    const testButton = [...document.querySelectorAll('button')].find(el => el.textContent === 'Test Connection');
    const box = rect(popup);
    const indicator = rect(document.querySelector('.rb-datasources-test-indicator'));
    return { box, trigger: rect(testButton), indicator, footer: rect(document.querySelector('.rb-datasources-footer')),
      arrow: box.left + parseFloat(getComputedStyle(popup).getPropertyValue('--rb-test-arrow-x')),
      front: popup.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) };
  });
  assert.ok(geometry.front, 'the balloon must remain visible above the form content');
  assert.ok(Math.abs(geometry.box.width - 316) <= 1, JSON.stringify(geometry));
  assert.ok(Math.abs(geometry.box.height - 166) <= 1, JSON.stringify(geometry));
  assert.ok(geometry.box.bottom <= geometry.trigger.top + 1 && geometry.trigger.top - geometry.box.bottom < 28, JSON.stringify(geometry));
  assert.ok(geometry.box.left <= geometry.trigger.right && geometry.box.right >= geometry.trigger.left, JSON.stringify(geometry));
  assert.ok(geometry.trigger.bottom <= geometry.footer.top + 1, JSON.stringify(geometry));
  assert.ok(Math.abs(geometry.arrow - geometry.indicator.left - geometry.indicator.width / 2) <= 1, JSON.stringify(geometry));
  t.diagnostic('996×757 viewport: ' + JSON.stringify(geometry));
  if (process.env.ROCKETBRAIN_TEST_POPUP_SCREENSHOT) {
    await page.screenshot({ path: process.env.ROCKETBRAIN_TEST_POPUP_SCREENSHOT });
  }
  await balloon.getByRole('button', { name: 'Copy' }).click();
  assert.ok(await page.evaluate(() => window.copiedText));
  const specify = balloon.getByRole('button', { name: 'Specify Version' });
  await specify.click();
  const modal = page.getByRole('dialog', { name: 'Database Version', exact: true });
  const input = modal.getByRole('textbox', { name: 'Enter database version' });
  const ok = modal.getByRole('button', { name: 'OK' });
  const cancel = modal.getByRole('button', { name: 'Cancel' });
  const close = modal.getByRole('button', { name: 'Close Database Version' });
  const bounds = await modal.boundingBox();
  assert.equal(bounds.width, 376); assert.equal(bounds.height, 162);
  assert.ok(Math.abs(bounds.x + bounds.width / 2 - 996 / 2) < 1 && Math.abs(bounds.y + bounds.height / 2 - 757 / 2) < 1);
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  assert.ok((await input.boundingBox()).width >= 330);
  assert.equal(await ok.isDisabled(), true);
  assert.equal(await balloon.count(), 0, 'inert parent must leave the accessibility tree');
  await page.keyboard.press('Alt+Insert');
  await page.keyboard.press('Tab');
  assert.equal(await cancel.evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Tab');
  assert.equal(await close.evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Shift+Tab');
  assert.equal(await cancel.evaluate(el => el === document.activeElement), true);
  await page.mouse.click(100, 120);
  assert.equal(await modal.count(), 1);
  await input.fill('8.4'); await page.keyboard.press('Escape');
  assert.equal(await modal.count(), 0);
  assert.equal(await specify.evaluate(el => el === document.activeElement), true);
  await specify.click(); await input.fill('8.4.13'); await page.keyboard.press('Enter');
  await modal.waitFor({ state: 'detached', timeout: 4000 });
  assert.match(await balloon.innerText(), /MySQL \(8\.4\.13\)/);
  await page.keyboard.press('Escape');
  assert.equal(await balloon.count(), 0);
  assert.equal(await page.getByRole('dialog', { name: 'Data Sources and Drivers' }).count(), 1);
  await page.getByRole('button', { name: 'Show connection test result' }).click();
  await page.getByRole('textbox', { name: 'Host', exact: true }).click();
  assert.equal(await balloon.count(), 0);
  assert.equal(await page.getByRole('dialog', { name: 'Data Sources and Drivers' }).count(), 1);
  assert.deepEqual(pageErrors, []);
});
