'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const patch = require('../desktop/terminal-environment.cjs');
const ts = text => esbuild.transformSync(text, {
  loader: 'ts', format: 'cjs', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
}).code;
const api = {};
new Function('module', ts(fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainTerminalEnvironment.ts'), 'utf8')))(api);
const { terminalProject, validTerminalVariables, readTerminalVariables, mergeTerminalVariables } = api.exports;
const uri = { scheme: 'file', toString: () => 'file:///C:/Sample' };
const workspace = { id: '0123456789abcdef0123456789abcdef', folders: [{ uri }] };
const project = terminalProject(workspace, true);
const store = () => {
  const data = new Map();
  return { data, type: 'persisted', async get(key) { return data.get(key); }, async set(key, raw) { data.set(key, raw); }, async delete(key) { data.delete(key); } };
};
const config = { include: false, rows: [{ name: 'RB_Test', value: 'literal;=\\${env:OTHER}' }, { name: 'Empty', value: '' }] };
test('only a single trusted local folder can own a terminal environment', () => {
  assert.equal(project.folder, uri.toString());
  assert.equal(project.key.includes('Sample'), false);
  assert.equal(terminalProject(workspace, false), undefined);
  for (const other of [{ id: '' }, { folders: [] }, { folders: [...workspace.folders, ...workspace.folders] },
    { configuration: uri }, { folders: [{ uri: { ...uri, scheme: 'vscode-remote' } }] }, { folders: [{ uri: { ...uri, authority: 'other' } }] }]) {
    assert.equal(terminalProject({ ...workspace, ...other }, true), undefined);
  }
});
test('terminal values are literal, preserve unrelated settings and replace all Windows case variants', () => {
  const original = Object.freeze({ RB_TEST: 'before', rb_test: 'also before', KEEP: 'kept' });
  assert.ok(validTerminalVariables(config));
  assert.deepEqual(mergeTerminalVariables(original, config), { RB_Test: config.rows[0].value, KEEP: 'kept', Empty: '' });
  for (const [name, value] of [['rb_test', 'duplicate'], ['', ''], ['A=B', ''], ['__proto__', ''], ['VSCODE_TEST', ''],
    ['ELECTRON_RUN_AS_NODE', ''], ['OK', 'a\0b'], ['OK', 'line\nbreak'], ['OK', 2], ['OK', 'a'.repeat(8193)]]) {
    assert.equal(validTerminalVariables({ include: true, rows: [...config.rows, { name, value }] }), false);
  }
  assert.equal(validTerminalVariables({ include: true, rows: Array.from({ length: 129 }, (_, i) => ({ name: 'A' + i, value: '' })) }), false);
  assert.equal(validTerminalVariables({ include: false, rows: [{ name: 'A', value: '0'.repeat(8192) }, { name: 'B', value: '0'.repeat(8192) }] }), false);
});
test('storage rejects a different project, concurrent changes, corruption and untrusted or memory-only writes', async () => {
  const s = store();
  let current = project;
  const read = () => readTerminalVariables(s, project, () => current);
  const a = await read(), b = await read();
  await a.save(config);
  assert.deepEqual((await read()).saved, config);
  await assert.rejects(b.save(config), /Cannot read/);
  current = undefined;
  await assert.rejects(a.save(config), /Cannot read/);
  current = { ...project, folder: 'other' };
  await assert.rejects(read(), /Cannot read/);
  current = project;
  await a.save({ include: true, rows: [] });
  assert.equal(s.data.size, 0);
  s.type = 'in-memory';
  await assert.rejects(a.save(config), /Cannot read/);
  s.type = 'persisted';
  for (const raw of ['broken', JSON.stringify({ ...config, folder: 'other' }), JSON.stringify({ folder: project.folder, rows: [], include: 1 })]) {
    s.data.set(project.key, raw); await assert.rejects(read(), /Cannot read/);
  }
  s.get = async () => { throw Error('private storage details'); };
  await assert.rejects(read(), error => !error.message.includes('private'));
  s.get = async () => { current = undefined; return undefined; };
  await assert.rejects(read(), /Cannot read/);
});
test('terminal environment patch rejects other revisions', () => {
  assert.throws(() => patch.patchTerminalEnvironment(''), /Unexpected original .*terminalProcessManager/);
});
const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE;
test('Windows shell receives the explicit variables without modifying its parent', { skip: process.platform !== 'win32' }, () => {
  const { spawnSync } = require('node:child_process');
  const shell = path.join(process.env.SystemRoot, 'System32', 'cmd.exe');
  const parent = Object.freeze({ RB_FIXTURE_PARENT: 'present' });
  for (const include of [true, false]) {
    const variables = { include, rows: [{ name: 'RB_FIXTURE_CHILD', value: 'present' }] };
    const env = mergeTerminalVariables(include ? parent : {}, variables);
    const script = `if not defined RB_FIXTURE_CHILD exit /b 1\nif ${include ? 'not ' : ''}defined RB_FIXTURE_PARENT exit /b 2\nexit /b 0\n`;
    const result = spawnSync(shell, ['/d', '/q'], { env, input: script.replaceAll('\n', '\r\n'), timeout: 6000, windowsHide: true });
    assert.equal(result.status, 0);
  }
  assert.deepEqual(Object.keys(parent), ['RB_FIXTURE_PARENT']);
});
const runtime = require('./helpers/browser-runtime').browserRuntime();
test('the Environment Variables child masks input and keeps Cancel and Escape local', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
  const folder = path.resolve(__dirname, '../desktop/workbench');
  await page.setContent(`<main class="monaco-workbench rb-workbench">
    <div class="rb-clone-backdrop rb-settings-backdrop"><button id="edit">Edit</button></div>
  </main>`);
  await page.addStyleTag({ path: path.join(folder, 'rocketbrainWorkbench.css') });
  const body = name => fs.readFileSync(path.join(folder, 'rocketbrain' + name + '.ts'), 'utf8').split('// BEGIN ROCKETBRAIN ')[1].split('\n').slice(1).join('\n');
  await page.addScriptTag({ content: esbuild.transformSync(body('TerminalEnvironment') + '\n' + body('RunConfigurations'), {
    loader: 'ts', format: 'iife', globalName: 'rb',
  }).code });
  await page.evaluate(() => {
    const host = { root: document.querySelector('main'), element(tag, className) {
      const node = document.createElement(tag); node.className = className; return node;
    } };
    document.querySelector('#edit').onclick = async () => {
      window.result = 'open';
      const value = await window.rb.editTerminalVariables(host, { include: true, rows: [] }, window.rb.validTerminalVariables);
      window.result = value ? [value.rows.length, value.include] : 'cancelled';
    };
  });
  const dialog = page.getByRole('dialog', { name: 'Environment Variables' }), edit = page.locator('#edit');
  const button = name => dialog.getByRole('button', { name, exact: true });
  for (const action of ['Escape', 'Cancel', 'OK']) {
    await edit.click();
    assert.ok(await dialog.getByRole('checkbox').isChecked());
    assert.ok(await button('Add').evaluate(node => {
      const rect = node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }), 'Settings must not cover the Environment Variables window');
    await button('Add').click();
    assert.ok(await button('OK').isDisabled());
    await dialog.getByLabel('Name 1').fill('RB_FIXTURE');
    await dialog.getByLabel('Value 1').fill('isolated-test');
    assert.equal(await dialog.getByLabel('Value 1').getAttribute('type'), 'password');
    assert.ok(!await dialog.evaluate(node => node.outerHTML.includes('isolated-test')));
    if (action === 'Escape') await dialog.getByLabel('Value 1').press('Escape');
    else {
      await dialog.getByRole('checkbox').uncheck();
      await button(action).click();
    }
    assert.deepEqual(await page.evaluate(() => window.result), action === 'OK' ? [1, false] : 'cancelled');
    assert.ok(await edit.evaluate(node => document.activeElement === node));
  }
});
test('pinned launch path reads fresh overrides for new panel shells only and checks trust again after resolution', { skip: !checkout }, async () => {
  const source = patch.patchTerminalEnvironment(fs.readFileSync(path.join(checkout, patch.processPath), 'utf8'));
  ts(source);
  const block = source.match(/const localPanel = [\s\S]*?const env = variables && custom [^\n]+/)[0];
  const create = new Function('TerminalLocation', 'isWindows', 'terminalProject', 'readTerminalVariables', 'mergeTerminalVariables',
    'IWorkspaceTrustManagementService', 'ISecretStorageService', 'variableResolver', 'backend', ts(`async function launch(shellLaunchConfig) {
      ${block}
      return { env, custom: !!custom };
    }`) + '\nreturn launch;');
  const launch = create({ Panel: 1 }, true, terminalProject, readTerminalVariables, mergeTerminalVariables, 'trust', 'secrets');
  const s = store(), record = await readTerminalVariables(s, project, () => project);
  await record.save(config);
  let trusted = true, change = false, target = 1;
  const services = { trust: { isWorkspaceTrusted: () => trusted }, secrets: s };
  const run = (options = {}) => launch.call({
    _terminalService: { getInstanceFromId: () => ({ target }) }, _workspaceContextService: { getWorkspace: () => workspace },
    _instantiationService: { invokeFunction: fn => fn({ get: id => services[id] }) },
    _resolveEnvironment: async (_backend, _resolver, _profile, include = true) => {
      if (change) trusted = false;
      return { PROFILE: 'keep', ...include && { PARENT: 'yes' } };
    },
  }, Object.freeze(options));
  assert.deepEqual(await run(), { custom: true, env: { PROFILE: 'keep', RB_Test: config.rows[0].value, Empty: '' } });
  await record.save({ ...config, include: true });
  assert.equal((await run()).env.PARENT, 'yes');
  for (const options of [{ type: 'Task' }, { hideFromUser: true }, { isFeatureTerminal: true }, { customPtyImplementation() {} },
    { extHostTerminalId: 'id' }, { isExtensionOwnedTerminal: true }, { strictEnv: true }, { attachPersistentProcess: {} }, { reconnectionProperties: {} }]) {
    assert.deepEqual(await run(options), { custom: false, env: { PROFILE: 'keep', PARENT: 'yes' } });
  }
  target = 2;
  assert.equal((await run()).custom, false);
  target = 1; change = true;
  await assert.rejects(run(), /Cannot read/);
  assert.equal((await run()).custom, false);
  assert.match(source, /env, options, shouldPersist && !custom\)/);
  assert.match(source, /if \(!includeParent\) \{\s*baseEnv = \{\};\s*\} else if \(shellLaunchConfig\.useShellEnvironment\)/);
});
