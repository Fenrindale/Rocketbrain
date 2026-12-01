'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { parseSourceSettings, createSettingsImport } = require('../src/desktop-settings-import');

function fakeVSCode(values = new Map(), failKey) {
  const updates = [];
  return { values, updates, ConfigurationTarget: { Global: 1 }, workspace: {
    getConfiguration() { return {
      inspect(key) { return { globalValue: values.get(key) }; },
      async update(key, value, target) {
        assert.equal(target, 1);
        if (key === failKey) throw Error('simulated settings failure');
        updates.push([key, value]);
        if (value === undefined) values.delete(key); else values.set(key, value);
      },
    }; },
  } };
}

async function fixture(t, source = '{ "editor.fontSize": 15 }') {
  const appdata = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-settings-import-'));
  t.after(() => fs.rm(appdata, { recursive: true, force: true }));
  const file = path.join(appdata, 'Code', 'User', 'settings.json');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, source);
  return { appdata, file };
}

test('VS Code JSONC editor preferences are filtered without importing keybindings or product layout', () => {
  const entries = parseSourceSettings(`{
    // source comments and trailing commas
    "editor.fontFamily": "Fira // Code,/*literal*/",
    "editor.fontSize": 15,
    "editor.tabSize": 4,
    "editor.rulers": [80, 120,],
    "editor.wordWrap": "off",
    "editor.insertSpaces": true,
    "workbench.activityBar.location": "top",
    "keybindings": ["ctrl+k"],
  }`);
  assert.deepEqual(entries.map(item => item.key), [
    'editor.fontFamily', 'editor.fontSize', 'editor.tabSize', 'editor.insertSpaces',
    'editor.wordWrap', 'editor.rulers',
  ]);
  assert.equal(entries[0].value, 'Fira // Code,/*literal*/');
  assert.throws(() => parseSourceSettings('{ "editor.fontSize": 15, /* open'), /unclosed/);
  assert.throws(() => parseSourceSettings('[]'), /must contain an object/);
  assert.deepEqual(parseSourceSettings('{"editor.fontSize":999,"editor.tabSize":0}'), []);
});

test('first-run preview makes no changes and applies only reviewed editor preferences', async t => {
  const { appdata } = await fixture(t, `{
    "editor.fontSize": 15,
    "editor.tabSize": 4,
    "workbench.activityBar.location": "top"
  }`);
  const vscode = fakeVSCode(new Map([['editor.fontSize', 13]]));
  const importer = createSettingsImport(vscode, { env: { APPDATA: appdata }, platform: 'win32' });
  assert.deepEqual(await importer.sources(), [{ id: 'code', label: 'Visual Studio Code' }]);
  const preview = await importer.preview('code');
  assert.equal(preview.source, 'Visual Studio Code');
  assert.deepEqual(preview.entries.map(item => [item.key, item.previous, item.value]), [
    ['editor.fontSize', 13, 15], ['editor.tabSize', undefined, 4],
  ]);
  assert.equal(vscode.updates.length, 0);
  assert.ok(preview.excluded.includes('Keybindings'));
  assert.deepEqual(await importer.apply(preview.token), {
    count: 2, keys: ['editor.fontSize', 'editor.tabSize'],
  });
  assert.deepEqual(vscode.updates, [['editor.fontSize', 15], ['editor.tabSize', 4]]);
  await assert.rejects(importer.apply(preview.token), /expired/);
});

test('changed source or changed Rocketbrain settings invalidate the preview', async t => {
  const { appdata, file } = await fixture(t);
  const vscode = fakeVSCode();
  const importer = createSettingsImport(vscode, { env: { APPDATA: appdata }, platform: 'win32' });
  const original = await importer.preview('code');
  await fs.writeFile(file, '{"editor.fontSize":16}');
  await assert.rejects(importer.apply(original.token), /source settings changed/);
  const updated = await importer.preview('code');
  vscode.values.set('editor.fontSize', 18);
  await assert.rejects(importer.apply(updated.token), /Rocketbrain settings changed/);
  assert.equal(vscode.updates.length, 0);
});

test('failed write restores previous settings and leaves first-run application incomplete', async t => {
  const { appdata } = await fixture(t, '{"editor.fontSize":15,"editor.tabSize":4}');
  const vscode = fakeVSCode(new Map([['editor.fontSize', 13]]), 'editor.tabSize');
  const importer = createSettingsImport(vscode, { env: { APPDATA: appdata }, platform: 'win32' });
  const preview = await importer.preview('code');
  await assert.rejects(importer.apply(preview.token), /earlier changes were restored/);
  assert.equal(vscode.values.get('editor.fontSize'), 13);
  assert.equal(vscode.values.has('editor.tabSize'), false);
  assert.deepEqual(vscode.updates, [['editor.fontSize', 15], ['editor.fontSize', 13]]);
});

test('non-Windows environment has no automatic profile path', async () => {
  const importer = createSettingsImport(fakeVSCode(), { env: { APPDATA: 'test' }, platform: 'linux' });
  assert.deepEqual(await importer.sources(), []);
  await assert.rejects(importer.preview('code'), /Choose an available/);
});
