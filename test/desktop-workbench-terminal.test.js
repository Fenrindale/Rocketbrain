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
  ['terminal.integrated.lineHeight', 1], ['terminal.integrated.defaultProfile.windows', null], ['rocketbrain.terminal.defaultTabName', 'Local'],
  ['terminal.integrated.minimumContrastRatio', 4.5], ['terminal.integrated.copyOnSelection', false],
  ['terminal.integrated.middleClickBehavior', 'default'], ['terminal.integrated.sendKeybindingsToShell', false],
  ['terminal.integrated.shellIntegration.enabled', true], ['terminal.integrated.cursorStyle', 'block']]);

const open = async (mode, stored = {}) => {
  const writes = [], values = new Map(Object.entries(stored)), known = defaults();
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: key => ({ defaultValue: known.get(key), userValue: values.get(key), value: values.has(key) ? values.get(key) : known.get(key) }),
    getValue: key => values.has(key) ? values.get(key) : known.get(key),
    async updateValue(key, value, ...rest) { writes.push([key, value, ...rest]); if (value === undefined) values.delete(key); else values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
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
    'Environment variables:', 'Font:', 'Fallback:', 'Column width:', 'Use application title as tab name:', 'Show separators between executed commands',
    'Audible bell', 'Close session when it ends', 'Mouse reporting', 'Move focus to the Editor with:', 'Highlight hyperlinks',
    'Add project JDK to PATH', "Add 'node_modules/.bin' from the project root to %PATH%"]) assert.equal(java.control(label).disabled, true, label);
  for (const label of ['Start directory:', 'Size:', 'Line height:', 'Shell path:', 'Default tab name:', 'Enforce minimum contrast ratio:',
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
  const instance = (title, titleSource = 1) => ({ title, titleSource, shellLaunchConfig: {} });
  const groups = [{ terminalInstances: [instance('powershell')] }, { terminalInstances: [instance('Build', 0)] },
    { terminalInstances: [instance('powershell')] }];
  assert.deepEqual(header.exports.terminalSessionLabels(groups), ['Local', 'Build', 'Local (2)']);
  assert.deepEqual(header.exports.terminalSessionLabels(groups, 'Shell'), ['Shell', 'Build', 'Shell (2)']);
});
