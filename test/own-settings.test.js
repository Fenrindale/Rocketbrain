'use strict';

// File > Manage IDE Settings (src/own-settings.js): what an exported ZIP holds, that it can be imported again, and that Restore Default
// Settings moves the files instead of deleting them. All in temporary folders.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createOwnSettings, groupOf } = require('../src/own-settings');
const { createJetBrainsCodeStyleImport } = require('../src/jetbrains-code-style-import');

async function home(t, files = {}) {
  const data = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-own-settings-')), user = path.join(data, 'User');
  t.after(() => fs.rm(data, { recursive: true, force: true }));
  await fs.mkdir(user);
  for (const [name, text] of Object.entries(files)) await fs.writeFile(path.join(user, name), text);
  return { data, user };
}
const sources = { format: 'RocketbrainConnectionProfiles', version: 1, credentialsIncluded: false, profiles: [{ name: 'orders', group: '' }] };
const settingsText = `{
  // A comment and a comma at the end are fine.
  "editor.fontSize": 14, "editor.tabSize": 2, "workbench.colorTheme": "Dark",
  "rocketbrain.java.javaHome": "D:/jdk", "rocketbrain.liveTemplates": { "expandWith": "space" },
  "http.proxyAuthorization": "Basic abc", "example.accessToken": "t0p", "[java]": { "editor.tabSize": 4 },
}`;
const keysText = '[{ "key": "ctrl+1", "command": "one" }, { "key": "ctrl+2", "command": "two" }]';

function editor(user) {
  const stored = new Map(), unknown = new Set();
  const vscode = { ConfigurationTarget: { Global: 1 }, window: {}, workspace: { getConfiguration: () => ({ inspect: key => ({ globalValue: stored.get(key) }),
    async update(key, value, target) { if (unknown.has(key)) throw Error('not a registered configuration'); assert.equal(target, 1); stored.set(key, value); } }) } };
  return { vscode, stored, unknown, own: options => createOwnSettings(vscode, { userFolder: () => user, ...options }) };
}

test('the list shows the groups there is something of, and never a secret', async t => {
  const { user } = await home(t, { 'settings.json': settingsText, 'keybindings.json': keysText });
  const { components, file } = await editor(user).own({ getGlobalProfiles: () => ({ exportGlobalProfiles: () => sources }) }).components();
  assert.equal(file, path.join(user, 'settings.zip'));
  assert.deepEqual(components.map(item => [item.label, item.note]), [['Appearance', '1 setting'], ['Code Style', '1 setting'], ['Editor', '2 settings'],
    ['Global Data Sources', '1 source, without passwords'], ['Java and Build Tools', '1 setting'], ['Keymap', '2 keys'], ['Live Templates', '1 setting']]);
});

test('every setting belongs to one group', () => {
  assert.deepEqual(['editor.tabSize', 'editor.fontSize', '[sql]', 'git.path', 'rocketbrain.vcs.commit', 'rocketbrain.database.console.x', 'rocketbrain.fileTemplates', 'window.zoomLevel', 'telemetry.level'].map(groupOf),
    ['code-style', 'editor', 'editor', 'vcs', 'vcs', 'database', 'file-templates', 'appearance', 'other']);
});

test('what was exported can be reviewed and imported in another place', async t => {
  const from = await home(t, { 'settings.json': settingsText, 'keybindings.json': keysText }), to = await home(t, { 'keybindings.json': '[{ "key": "ctrl+1", "command": "one" }] // mine' });
  const file = path.join(from.data, 'out', 'settings.zip'), exporter = editor(from.user).own({ getGlobalProfiles: () => ({ exportGlobalProfiles: () => sources }) });
  assert.equal(await exporter.exists({ file }), false);
  await exporter.export({ ids: (await exporter.components()).components.map(item => item.id), file });
  assert.equal(await exporter.exists({ file }), true);
  assert.equal((await fs.readFile(file)).includes('t0p'), false);

  const target = editor(to.user), imported = [];
  target.unknown.add('workbench.colorTheme');
  const own = target.own({ getGlobalProfiles: () => ({ reviewGlobalProfileImport: payload => ({ payload }), async importGlobalProfiles(payload, options) { imported.push([payload, options.strategy]); return { imported: 1 }; } }) });
  target.vscode.window.showOpenDialog = async () => [{ fsPath: file }];
  const importer = createJetBrainsCodeStyleImport(target.vscode, { own }), preview = await importer.chooseArchiveComponentsAndPreview();
  assert.equal(preview.own, true);
  assert.ok(preview.components.every(item => item.supported));
  assert.deepEqual(preview.components.map(item => item.id), ['appearance', 'code-style', 'editor', 'data-sources', 'java', 'keymap', 'live-templates']);
  // Only what is chosen is applied. A key that is there already is not written twice.
  const result = await importer.applyArchiveComponents(preview.token, ['appearance', 'editor', 'keymap', 'data-sources', 'live-templates']);
  assert.deepEqual([result.count, result.skipped, result.sources, result.own], [4, 1, 1, true]);
  assert.deepEqual([...target.stored], [['rocketbrain.liveTemplates', { expandWith: 'space' }], ['editor.fontSize', 14], ['[java]', { 'editor.tabSize': 4 }]]);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(to.user, 'keybindings.json'), 'utf8')), JSON.parse(keysText));
  assert.deepEqual(imported, [[sources, 'skip']]);
  await assert.rejects(importer.applyArchiveComponents(preview.token, ['editor']), /expired/u);
});

test('an export needs a ZIP file with a full path and something to write', async t => {
  const { user } = await home(t, { 'settings.json': '{}' }), own = editor(user).own();
  assert.deepEqual((await own.components()).components, []);
  await assert.rejects(own.export({ ids: [], file: path.join(user, 'a.zip') }), /Choose what/u);
  await assert.rejects(own.export({ ids: ['editor'], file: 'a.zip' }), /full path/u);
  await assert.rejects(own.export({ ids: ['editor'], file: path.join(user, 'settings.json') }), /ZIP file/u);
});

test('Restore Default Settings moves the files to the backup folder', async t => {
  const { data, user } = await home(t, { 'settings.json': settingsText, 'keybindings.json': keysText });
  await fs.mkdir(path.join(user, 'snippets')); await fs.writeFile(path.join(user, 'snippets', 'java.json'), '{}');
  const own = editor(user).own({ now: () => new Date(2026, 11, 17, 4, 7) }), folder = own.backupFolder();
  assert.equal(folder, path.join(data, 'config-backup', '2026-12-17-04-07'));
  assert.deepEqual(await own.restore({ folder }), { folder, moved: ['settings.json', 'keybindings.json', 'snippets'] });
  assert.deepEqual(await fs.readdir(user), []);
  assert.equal(await fs.readFile(path.join(folder, 'settings.json'), 'utf8'), settingsText);
  // A second time in the same minute gets a folder of its own.
  await fs.writeFile(path.join(user, 'settings.json'), '{}');
  assert.deepEqual(await own.restore({ folder }), { folder: `${folder}-2`, moved: ['settings.json'] });
  await assert.rejects(own.restore({ folder: path.join(data, 'elsewhere') }), /backup folder/u);
});
