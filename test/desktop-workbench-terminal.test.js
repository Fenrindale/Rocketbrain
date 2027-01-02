'use strict';

// Tools > Terminal as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-terminal-0263.json with the rows under the
// dialog's height in -lower-0263.json, orig-dg/settings-terminal-0263.json; the engine and cursor lists in
// orig-idea/settings-terminal-engine-0263.png and -cursor-0263.png).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
// The editor's terminal settings with their Code OSS defaults, and the name of a new session.
const defaults = () => new Map([['terminal.integrated.cwd', undefined], ['terminal.integrated.fontSize', 14],
  ['terminal.integrated.fontFamily', ''], ['editor.fontFamily', 'Consolas, "Courier New", monospace'],
  ['accessibility.signals.terminalBell', { sound: 'on', announcement: 'auto' }], ['rocketbrain.terminal.closeSessionWhenItEnds', true],
  ['terminal.integrated.lineHeight', 1], ['terminal.integrated.defaultProfile.windows', null], ['rocketbrain.terminal.defaultTabName', 'Local'],
  ['terminal.integrated.minimumContrastRatio', 4.5], ['terminal.integrated.copyOnSelection', false],
  ['terminal.integrated.middleClickBehavior', 'default'], ['terminal.integrated.sendKeybindingsToShell', false],
  ['terminal.integrated.shellIntegration.enabled', true], ['terminal.integrated.cursorStyle', 'block']]);

const open = async (mode, stored = {}, settings = {}) => {
  const writes = [], values = new Map(Object.entries(stored)), known = defaults();
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: key => ({ defaultValue: known.get(key), userValue: values.get(key), value: values.has(key) ? values.get(key) : known.get(key) }),
    getValue: key => values.has(key) ? values.get(key) : known.get(key),
    async updateValue(key, value, ...rest) { writes.push([key, value, ...rest]); if (value === undefined) values.delete(key); else values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService, ...settings });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'tools-terminal' });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const controls = label => all().filter(element => element.attributes?.get('aria-label') === label && ['input', 'select'].includes(element.tag));
  const control = label => controls(label)[0];
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const headings = () => all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent);
  const names = () => all().filter(element => element.className === 'rb-settings-field-name').map(element => element.textContent);
  const change = (element, value) => {
    if (element.type === 'checkbox') element.checked = value; else element.value = value;
    element.listeners.get(element.type === 'checkbox' || element.tag === 'select' ? 'change' : 'input')();
  };
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  return { workbench, all, control, controls, button, headings, names, change, apply, writes };
};

test('Tools > Terminal has the originals\' groups and rows, with the rows Rocketbrain has no behavior for disabled', async () => {
  const java = await open('intellij');
  assert.deepEqual(java.headings(), ['Command Completion', 'Project Settings', 'Font Settings', 'Application Settings']);
  assert.equal(java.control('Terminal engine:').value, 'reworked');
  assert.deepEqual(java.control('Terminal engine:').children.map(option => option.textContent), ['Reworked', 'Classic']);
  for (const label of ['Terminal engine:', 'Show a completion popup as you type:', 'Show completion popup with:', 'Insert suggestion with:',
    'Environment variables:', 'Column width:', 'Use application title as tab name:', 'Show separators between executed commands',
    'Mouse reporting', 'Move focus to the Editor with:', 'Highlight hyperlinks',
    'Add project JDK to PATH', "Add 'node_modules/.bin' from the project root to %PATH%"]) assert.equal(java.control(label).disabled, true, label);
  for (const label of ['Start directory:', 'Font:', 'Fallback:', 'Size:', 'Line height:', 'Shell path:', 'Default tab name:', 'Enforce minimum contrast ratio:',
    'Audible bell', 'Close session when it ends',
    'Minimum contrast ratio', 'Copy to clipboard on selection', 'Paste on middle mouse button click', 'Override IDE shortcuts',
    'Shell integration', 'Cursor shape:']) assert.equal(java.control(label).disabled, false, label);
  assert.equal(java.control('Size:').value, '14');
  assert.equal(java.control('Shell path:').value, '');
  assert.equal(java.control('Shell path:').children[java.control('Shell path:').selectedIndex ?? 0]?.textContent ?? 'PowerShell', 'PowerShell');
  assert.equal(java.control('Default tab name:').value, 'Local');
  assert.equal(java.control('Enforce minimum contrast ratio:').checked, true);
  assert.equal(java.control('Minimum contrast ratio').value, '4.5');
  assert.deepEqual(java.control('Cursor shape:').children.map(option => [option.value, option.textContent]),
    [['block', 'Block'], ['underline', 'Underline'], ['line', 'Vertical']]);
  assert.ok(java.all().some(element => element.className === 'rb-settings-link' && element.textContent === 'Configure colors…'));
  assert.ok(java.all().some(element => element.className === 'rb-settings-link' && element.textContent === 'Configure terminal keybindings'));

  // DataGrip has neither the JDK nor the node_modules row.
  const database = await open('datagrip');
  assert.equal(database.control('Add project JDK to PATH'), undefined);
  assert.equal(database.control("Add 'node_modules/.bin' from the project root to %PATH%"), undefined);
  assert.equal(database.control('Cursor shape:').disabled, false);
  for (const page of [database, java]) {
    assert.equal(page.control('Font:').value, 'Consolas');
    assert.equal(page.control('Fallback:').value, 'Courier New');
    assert.equal(page.control('Audible bell').checked, true);
    assert.equal(page.control('Close session when it ends').checked, true);
  }
});

test('Tools > Terminal edits both families together, leaves later choices alone and restores inheritance on undo', async () => {
  const key = 'terminal.integrated.fontFamily';
  const page = await open('datagrip', { [key]: "'My Font', Fallback, 'Backup', monospace" });
  assert.equal(page.control('Font:').value, 'My Font');
  assert.equal(page.control('Fallback:').value, 'Fallback');
  page.change(page.control('Font:'), 'Consolas');
  page.change(page.control('Fallback:'), 'Courier New');
  assert.equal(page.writes.length, 0);
  await page.apply();
  assert.deepEqual(page.writes, [[key, '"Consolas", "Courier New", \'Backup\', monospace', 2]]);
  const inherited = await open('intellij');
  inherited.change(inherited.control('Fallback:'), 'Consolas');
  inherited.change(inherited.control('Fallback:'), 'Courier New');
  assert.equal(inherited.button('Apply').disabled, true);
  inherited.change(inherited.control('Fallback:'), 'Consolas');
  await inherited.apply();
  assert.deepEqual(inherited.writes, [[key, 'Consolas, "Consolas", monospace', 2]]);
  const custom = await open('intellij', { [key]: '"Family, With Comma", monospace' });
  assert.equal(custom.control('Font:').disabled, true);
  assert.equal(custom.control('Fallback:').disabled, true);
});

test('Audible bell changes sound alone and Close session uses the application setting in both modes', async () => {
  const bell = 'accessibility.signals.terminalBell', close = 'rocketbrain.terminal.closeSessionWhenItEnds';
  for (const mode of ['intellij', 'datagrip']) {
    const stored = { [bell]: { sound: 'auto', announcement: 'off' }, [close]: false };
    const page = await open(mode, stored);
    assert.equal(page.control('Audible bell').checked, false);
    page.change(page.control('Close session when it ends'), true);
    page.change(page.control('Audible bell'), true);
    assert.deepEqual(page.writes, []);
    await page.apply();
    assert.deepEqual(JSON.parse(JSON.stringify(page.writes)), [[close, true, 2], [bell, { sound: 'on', announcement: 'off' }, 2]]);
    page.change(page.control('Audible bell'), false);
    await page.apply();
    assert.deepEqual(JSON.parse(JSON.stringify(page.writes.at(-1))), [bell, { sound: 'off', announcement: 'off' }, 2]);
    const cancel = await open(mode, stored);
    cancel.change(cancel.control('Audible bell'), true);
    cancel.change(cancel.control('Close session when it ends'), true);
    cancel.button('Cancel').click();
    assert.deepEqual(cancel.writes, []);
  }
});

const projectId = '0123456789abcdef0123456789abcdef';
const folder = { uri: { scheme: 'file', fsPath: 'C:\\Sample', path: '/C:/Sample', toString: () => 'file:///C:/Sample' } };
const environmentKey = 'rocketbrain.terminal.variables.v1.' + projectId;
async function terminalPage(mode, data, trusted = true) {
  let changed;
  const trustService = { isWorkspaceTrusted: () => trusted, onDidChangeTrust(fn) { changed = fn; return { dispose() {} }; } };
  const secretStorageService = {
    type: 'persisted', async get(key) { return data.get(key); },
    async set(key, value) { data.set(key, value); }, async delete(key) { data.delete(key); },
  };
  const page = await open(mode, {}, { workspaceId: projectId, workspaceFolders: [folder], trustService, secretStorageService });
  const child = () => page.workbench.root.querySelector('.rb-runc-child-backdrop');
  const find = (text, elem = child()) => elem.getAttribute('aria-label') === text || elem.textContent === text
    ? elem : elem.children.map(n => find(text, n)).find(Boolean);
  const toggle = () => page.control('Environment variables:').listeners.get('keydown')({
    key: 'Enter', shiftKey: true, preventDefault() {}, stopPropagation() {},
  });
  return { ...page, child, toggle, find, revoke() { trusted = false; changed(false); } };
}
test('Tools > Terminal stages masked project variables independently of user and workspace settings', async () => {
  const data = new Map();
  const page = await terminalPage('intellij', data);
  const field = () => page.control('Environment variables:');
  assert.equal(field().disabled, false);
  assert.equal(field().readOnly, true);
  page.toggle();
  page.find('Add').click();
  assert.equal(page.find('OK').disabled, true);
  assert.equal(page.find('Value 1').type, 'password');
  assert.equal(page.find('Copy').disabled, true);
  assert.equal(page.find('Paste').disabled, true);
  page.change(page.find('Name 1'), 'RB_EXAMPLE');
  page.change(page.find('Value 1'), 'one;two=3');
  assert.equal(page.find('OK').disabled, false);
  page.find('Add').click();
  page.change(page.find('Name 2'), 'rb_example');
  assert.equal(page.find('OK').disabled, true);
  page.find('Remove').click();
  page.find('OK').click(); await flush();
  assert.equal(field().value, 'RB_EXAMPLE=••••');
  assert.equal(data.size, 0);
  await page.apply();
  assert.deepEqual(page.writes, []);
  assert.equal(data.size, 1);
  assert.deepEqual(JSON.parse(data.get(environmentKey)), {
    folder: folder.uri.toString(), include: true, rows: [{ name: 'RB_EXAMPLE', value: 'one;two=3' }],
  });
  const database = await terminalPage('datagrip', data);
  assert.equal(database.control('Environment variables:').value, 'RB_EXAMPLE=••••');
  database.all().find(n => n.getAttribute('aria-label') === 'Edit environment variables').click();
  database.change(database.find('Value 1'), 'temporary');
  database.find('Cancel').click(); await flush();
  assert.equal(database.button('Apply').disabled, true);
  database.toggle();
  assert.equal(database.find('Value 1').value, 'one;two=3');
  database.find('Name 1').listeners.get('focus')();
  database.find('Remove').click(); database.find('OK').click(); await flush();
  assert.equal(data.size, 1);
  await database.apply();
  assert.equal(data.size, 0);
  assert.deepEqual(database.writes, []);
});
test('terminal variables reject stale saves, cancel with Settings and discard the editor on loss of trust', async () => {
  const data = new Map(), key = 'Environment variables:';
  const page = await terminalPage('datagrip', data);
  page.toggle(); page.find('Add').click(); page.change(page.find('Name 1'), 'EXAMPLE');
  page.find('OK').click(); await flush();
  page.button('Cancel').click(); await flush();
  assert.equal(data.size, 0);
  const other = await terminalPage('intellij', data);
  other.toggle(); other.find('Add').click(); other.change(other.find('Name 1'), 'LOCAL');
  other.find('OK').click(); await flush();
  const updated = JSON.stringify({ folder: folder.uri.toString(), include: false, rows: [] });
  data.set(environmentKey, updated);
  await other.apply();
  assert.equal(other.button('Apply').disabled, false);
  assert.equal(data.get(environmentKey), updated);
  other.toggle(); other.revoke(); await flush();
  assert.ok(!other.child());
  assert.equal(other.control(key).disabled, true);
  assert.equal(other.control(key).value, '');
  assert.equal(other.button('Apply').disabled, true);
  assert.equal((await terminalPage('intellij', data, false)).control(key).disabled, true);
});

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE;
test('the pinned terminal keeps finished interactive sessions, including after a late view attachment', { skip: !checkout }, () => {
  const patch = require('../desktop/exit-question.cjs'), esbuild = require('esbuild');
  const src = patch.patchInstance(require('node:fs').readFileSync(require('node:path').join(checkout, patch.instancePath), 'utf8'));
  esbuild.transformSync(src, { loader: 'ts', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } });
  const body = src.match(/const config = this\.shellLaunchConfig;\n\t\tthis\._keepFinishedSession = [\s\S]*?const waitOnExit = [^\n]+/)[0];
  const exit = new Function('TerminalLocation', 'ProcessState', esbuild.transformSync(body, { loader: 'ts' }).code + '\nreturn waitOnExit;');
  const states = { KilledByUser: 2, KilledDuringLaunch: 3 };
  const run = (shellLaunchConfig, waitOnExit, target = 1, processState = 1, close = false) => {
    const instance = { target, shellLaunchConfig, waitOnExit, _processManager: { processState },
      _configurationService: { getValue(key) { assert.equal(key, 'rocketbrain.terminal.closeSessionWhenItEnds'); return close; } } };
    const value = exit.call(instance, { Panel: 1 }, states);
    assert.equal(instance._keepFinishedSession, value === 'Session finished.');
    assert.equal(instance.waitOnExit, waitOnExit);
    return value;
  };
  assert.equal(run({}, undefined, 1, 1, true), undefined);
  assert.equal(run({}, undefined, 2), undefined);
  for (const state of Object.values(states)) assert.equal(run({}, undefined, 1, state), undefined);
  assert.equal(run({}), 'Session finished.');
  assert.equal(run({ type: 'Local' }), 'Session finished.');
  for (const flag of [false, true, 'custom', () => 'custom']) assert.equal(run({}, flag), flag);
  for (const config of [{ type: 'Task' }, { hideFromUser: true }, { isFeatureTerminal: true }, { isExtensionOwnedTerminal: true },
    { extHostTerminalId: 'test' }, { customPtyImplementation: () => {} }, { attachPersistentProcess: {} }]) {
    assert.equal(run(config), undefined);
  }
  const attach = src.match(/private _attachPressAnyKeyToCloseListener[^{]+\{([\s\S]*?)\n\t\}/)[1];
  const bind = new Function('dom', 'xterm', esbuild.transformSync(attach, { loader: 'ts' }).code);
  let registered = 0;
  for (const keep of [true, false]) {
    bind.call({ _keepFinishedSession: keep }, { addDisposableListener() { registered++; } }, { textarea: {} });
    assert.equal(registered, keep ? 0 : 1);
  }
  const reset = src.match(/\/\/ Clean up waitOnExit state\n([\s\S]*?)\n\t\t\tif \(reset\)/)[1];
  const session = { _isExiting: true, _keepFinishedSession: true, _shellLaunchConfig: {} }, xterm = { raw: { options: { disableStdin: true } } };
  new Function('xterm', reset).call(session, xterm);
  assert.deepEqual([session._isExiting, session._keepFinishedSession, xterm.raw.options.disableStdin], [false, false, false]);
});

test('Tools > Terminal stages the editor\'s terminal settings and the session name until Apply', async () => {
  const page = await open('intellij');
  page.change(page.control('Start directory:'), 'D:\\work');
  page.change(page.control('Size:'), '16');
  page.change(page.control('Shell path:'), 'Command Prompt');
  page.change(page.control('Default tab name:'), 'Shell');
  page.change(page.control('Copy to clipboard on selection'), true);
  page.change(page.control('Paste on middle mouse button click'), true);
  page.change(page.control('Override IDE shortcuts'), true);
  page.change(page.control('Shell integration'), false);
  page.change(page.control('Cursor shape:'), 'line');
  page.change(page.control('Minimum contrast ratio'), '7');
  assert.equal(page.writes.length, 0, 'the rows are staged');
  await page.apply();
  const written = Object.fromEntries(page.writes.map(([key, value]) => [key, value]));
  assert.deepEqual(written, {
    'terminal.integrated.cwd': 'D:\\work', 'terminal.integrated.fontSize': 16, 'terminal.integrated.defaultProfile.windows': 'Command Prompt',
    'rocketbrain.terminal.defaultTabName': 'Shell', 'terminal.integrated.copyOnSelection': true, 'terminal.integrated.middleClickBehavior': 'paste',
    'terminal.integrated.sendKeybindingsToShell': true, 'terminal.integrated.shellIntegration.enabled': false,
    'terminal.integrated.cursorStyle': 'line', 'terminal.integrated.minimumContrastRatio': 7,
  });
});

test('Enforce minimum contrast ratio turns the ratio off with 1 and back on with the ratio after it', async () => {
  const page = await open('datagrip');
  page.change(page.control('Enforce minimum contrast ratio:'), false);
  assert.equal(page.control('Minimum contrast ratio').disabled, true);
  await page.apply();
  assert.deepEqual(page.writes.map(([key, value]) => [key, value]), [['terminal.integrated.minimumContrastRatio', 1]]);

  const off = await open('intellij', { 'terminal.integrated.minimumContrastRatio': 1 });
  assert.equal(off.control('Enforce minimum contrast ratio:').checked, false);
  assert.equal(off.control('Minimum contrast ratio').value, '4.5', 'a clear box shows the ratio checking it gives');
  assert.equal(off.control('Minimum contrast ratio').disabled, true);
  off.change(off.control('Enforce minimum contrast ratio:'), true);
  assert.equal(off.control('Minimum contrast ratio').disabled, false);
  await off.apply();
  assert.deepEqual(off.writes.map(([key, value]) => [key, value]), [['terminal.integrated.minimumContrastRatio', 4.5]]);
});

test('Start directory and Shell path left empty remove the setting, so the project folder and PowerShell apply', async () => {
  const page = await open('intellij', { 'terminal.integrated.cwd': 'D:\\old', 'terminal.integrated.defaultProfile.windows': 'Git Bash' });
  assert.equal(page.control('Start directory:').value, 'D:\\old');
  assert.equal(page.control('Shell path:').value, 'Git Bash');
  page.change(page.control('Start directory:'), '');
  page.change(page.control('Shell path:'), '');
  await page.apply();
  assert.deepEqual(page.writes.map(([key, value]) => [key, value]),
    [['terminal.integrated.cwd', undefined], ['terminal.integrated.defaultProfile.windows', undefined]]);
});

test('a new terminal session takes Default tab name, numbered when it repeats, while a named shell keeps its own name', () => {
  const path = require('node:path');
  const esbuild = require('esbuild');
  const code = esbuild.buildSync({ entryPoints: [path.resolve(__dirname, '../desktop/workbench/rocketbrainFilesHeader.ts')], bundle: true,
    format: 'cjs', platform: 'node', write: false }).outputFiles[0].text;
  const header = { exports: {} };
  new Function('module', 'exports', code)(header, header.exports);
  const instance = (title, staticTitle) => ({ title, staticTitle, shellLaunchConfig: {} });
  const groups = [{ terminalInstances: [instance('powershell')] }, { terminalInstances: [instance('Build', 'Build')] },
    { terminalInstances: [instance('powershell')] }];
  assert.deepEqual(header.exports.terminalSessionLabels(groups), ['Local', 'Build', 'Local (2)']);
  assert.deepEqual(header.exports.terminalSessionLabels(groups, 'Shell'), ['Shell', 'Build', 'Shell (2)']);
});
