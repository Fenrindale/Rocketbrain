'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { answerId, commandId, entryId, matchesPatterns, registerJsonSchemaWidget } = require('../src/json-schema-widget-vscode');

const folder = 'D:\\work\\shop';
const extensions = [
  { extensionUri: { path: '/app/extensions/json-language-features' }, packageJSON: { contributes: { jsonValidation: [
    { fileMatch: '*.schema.json', url: 'http://json-schema.org/draft-07/schema#' },
  ] } } },
  { extensionUri: { path: '/app/extensions/typescript-language-features' }, packageJSON: { contributes: { jsonValidation: [
    { fileMatch: 'tsconfig.json', url: 'https://www.schemastore.org/tsconfig' },
    { fileMatch: 'tsconfig.json', url: './schemas/tsconfig.schema.json' },
    { fileMatch: '.babelrc', url: 'https://www.schemastore.org/babelrc' },
  ] } } },
  { extensionUri: { path: '/app/extensions/configuration-editing' }, packageJSON: { contributes: { jsonValidation: [
    { fileMatch: '%APP_SETTINGS_HOME%/settings.json', url: 'vscode://schemas/settings/user' },
    { fileMatch: '/.vscode/launch.json', url: 'vscode://schemas/launch' },
    { fileMatch: 'devcontainer.json', url: 'https://example.invalid/devContainer.schema.json' },
    { fileMatch: '.devcontainer.json', url: 'https://example.invalid/devContainer.schema.json' },
  ] } } },
];

function harness({ mode = 'java' } = {}) {
  const commands = new Map(), executed = [], listeners = { editor: [], config: [] };
  const item = { shown: false, show() { this.shown = true; }, hide() { this.shown = false; }, dispose() {} };
  const settings = { globalValue: undefined, workspaceValue: undefined };
  let created;
  const vscode = {
    StatusBarAlignment: { Left: 1, Right: 2 },
    ConfigurationTarget: { Global: 1, Workspace: 2 },
    Uri: { joinPath: (base, ...parts) => ({ toString: () => `file://${base.path}/${parts.join('/').replace(/^\.\//u, '')}` }) },
    extensions: { all: extensions },
    window: {
      activeTextEditor: undefined,
      createStatusBarItem(id, alignment, priority) { created = { id, alignment, priority }; return item; },
      onDidChangeActiveTextEditor(listener) { listeners.editor.push(listener); return { dispose() {} }; },
    },
    workspace: {
      workspaceFolders: [{ uri: { fsPath: folder } }],
      onDidOpenTextDocument() { return { dispose() {} }; },
      onDidChangeConfiguration(listener) { listeners.config.push(listener); return { dispose() {} }; },
      getConfiguration(section) {
        assert.equal(section, 'json');
        return {
          inspect: key => (key === 'schemas' ? { ...settings } : undefined),
          async update(key, value, target) {
            assert.equal(key, 'schemas'); assert.equal(target, 2);
            settings.workspaceValue = value;
            for (const listener of listeners.config) listener({ affectsConfiguration: name => name === 'json.schemas' });
          },
        };
      },
    },
    commands: {
      registerCommand(id, run) { commands.set(id, run); return { dispose() {} }; },
      async executeCommand(id, ...args) { executed.push([id, ...args]); },
    },
  };
  const open = (fsPath, languageId = 'json', scheme = 'file') => {
    vscode.window.activeTextEditor = fsPath ? { document: { uri: { fsPath, scheme }, languageId } } : undefined;
    for (const listener of listeners.editor) listener();
  };
  const widget = registerJsonSchemaWidget(vscode, { mode: () => mode });
  const menu = async () => {
    executed.length = 0;
    assert.equal(await commands.get(commandId)(), true);
    const [[id, request]] = executed;
    assert.equal(id, 'rocketbrain.desktop.statusWidget.menu');
    assert.equal(request.entry, entryId); assert.equal(request.answer, answerId); assert.equal(request.label, 'JSON Schema');
    return request.rows;
  };
  const pick = id => commands.get(answerId)(id);
  return { vscode, item, settings, executed, open, menu, pick, widget, created: () => created };
}

test('fileMatch patterns are read as Code OSS reads them', () => {
  assert.equal(matchesPatterns(['tsconfig.json'], 'd:/work/shop/web/tsconfig.json'), true);
  assert.equal(matchesPatterns(['/tsconfig.json'], 'd:/work/shop/tsconfig.json'), true);
  assert.equal(matchesPatterns(['tsconfig.*.json'], 'd:/work/shop/tsconfig.base.json'), true);
  assert.equal(matchesPatterns(['tsconfig.json'], 'd:/work/shop/my-tsconfig.json'), false);
  assert.equal(matchesPatterns(['**/conf/*.json', '!**/conf/skip.json'], 'd:/work/shop/conf/a.json'), true);
  assert.equal(matchesPatterns(['**/conf/*.json', '!**/conf/skip.json'], 'd:/work/shop/conf/skip.json'), false);
  assert.equal(matchesPatterns(['{a,b}.json'], 'd:/work/b.json'), true);
  assert.equal(matchesPatterns(['${workspaceFolder}/data.json'], 'd:/work/shop/data.json', ['D:\\work\\shop']), true);
  assert.equal(matchesPatterns(['${workspaceFolder}/data.json'], 'd:/work/shop/sub/data.json', ['D:\\work\\shop']), false);
});

test('the widget names the schema of the JSON file in front, as IntelliJ IDEA does', () => {
  const h = harness();
  assert.deepEqual(h.created(), { id: 'jsonSchema', alignment: 2, priority: 100.06 });
  assert.equal(h.item.name, 'JSON Schema');
  assert.equal(h.item.command, commandId);
  assert.equal(h.item.shown, false);
  h.open(`${folder}\\data.json`);
  assert.equal(h.item.shown, true);
  assert.equal(h.item.text, 'No JSON schema');
  assert.equal(h.item.tooltip, 'No JSON Schema defined');
  h.open(`${folder}\\web\\tsconfig.json`, 'jsonc');
  assert.equal(h.item.text, 'JSON: TSConfig');
  assert.equal(h.item.tooltip, 'JSON Schema: TSConfig(bundled)');
  h.open(`${folder}\\order.schema.json`);
  assert.equal(h.item.text, 'JSON: JSON Schema 7');
  // A schema given to two names of files keeps one name.
  h.open(`${folder}\\.devcontainer.json`);
  assert.equal(h.item.text, 'JSON: devcontainer.json');
  // Other files, and files that are not on the disk, have no widget.
  h.open(`${folder}\\src\\App.java`, 'java');
  assert.equal(h.item.shown, false);
  h.open('/untitled-1', 'json', 'untitled');
  assert.equal(h.item.shown, false);
  h.open(undefined);
  assert.equal(h.item.shown, false);
});

test('the popup maps the file to a registered schema, ignores it and opens the mappings', async () => {
  const h = harness();
  h.open(`${folder}\\data.json`);
  const rows = await h.menu();
  assert.deepEqual(rows.slice(0, 4), [{ id: 'ignore', title: 'Ignore JSON schema for file' }, { id: 'mappings', title: 'New Schema Mapping…' }, '-', { caption: 'Registered schemas' }]);
  // The schemas Rocketbrain brings, by name and once each; those of Code OSS's own settings files stay out.
  assert.deepEqual(rows.slice(4).map(row => row.title), ['Babelrc', 'devcontainer.json', 'JSON Schema 7', 'TSConfig']);
  assert.equal(rows.some(row => /launch|settings/u.test(row.title ?? '')), false);

  assert.equal(await h.pick('schema:JSON Schema 7'), true);
  assert.deepEqual(h.settings.workspaceValue, [{ fileMatch: ['${workspaceFolder}/data.json'], url: 'http://json-schema.org/draft-07/schema#' }]);
  assert.equal(h.item.text, 'JSON Schema 7');
  assert.equal(h.item.tooltip, 'JSON Schema: JSON Schema 7');
  assert.deepEqual((await h.menu()).slice(0, 2), [{ id: 'ignore', title: 'Ignore JSON schema for file' }, { id: 'mappings', title: 'Edit Schema Mappings…' }]);

  // A schema of two addresses is mapped by its web address; another file joins the mapping of the same schema.
  assert.equal(await h.pick('schema:TSConfig'), true);
  assert.deepEqual(h.settings.workspaceValue, [{ fileMatch: ['${workspaceFolder}/data.json'], url: 'https://www.schemastore.org/tsconfig' }]);
  assert.equal(h.item.text, 'TSConfig');
  h.open(`${folder}\\conf\\other.json`);
  await h.menu();
  await h.pick('schema:TSConfig');
  assert.deepEqual(h.settings.workspaceValue, [{ fileMatch: ['${workspaceFolder}/data.json', '${workspaceFolder}/conf/other.json'], url: 'https://www.schemastore.org/tsconfig' }]);

  // Ignoring takes the file out of its mapping and leaves it without a schema; stopping takes the entry away again.
  h.open(`${folder}\\data.json`);
  await h.menu();
  assert.equal(await h.pick('ignore'), true);
  assert.deepEqual(h.settings.workspaceValue, [{ fileMatch: ['${workspaceFolder}/conf/other.json'], url: 'https://www.schemastore.org/tsconfig' },
    { fileMatch: ['${workspaceFolder}/data.json'], schema: {} }]);
  assert.equal(h.item.text, 'No JSON schema');
  assert.deepEqual((await h.menu()).slice(0, 2), [{ id: 'stop', title: 'Stop Ignoring JSON Schema for file' }, { id: 'mappings', title: 'Edit Schema Mappings…' }]);
  assert.equal(await h.pick('stop'), true);
  assert.deepEqual(h.settings.workspaceValue, [{ fileMatch: ['${workspaceFolder}/conf/other.json'], url: 'https://www.schemastore.org/tsconfig' }]);
  assert.equal(h.item.text, 'No JSON schema');
  h.open(`${folder}\\conf\\other.json`);
  await h.menu();
  await h.pick('stop');
  assert.equal(h.settings.workspaceValue, undefined);

  // The mappings open in Settings on the page of the mode.
  h.executed.length = 0;
  assert.equal(await h.pick('mappings'), true);
  assert.deepEqual(h.executed, [['rocketbrain.desktop.settingsDialog', { page: 'recorded:Languages & Frameworks > Schemas and DTDs > JSON Schema Mappings' }]]);
  assert.equal(await h.pick('schema:Nothing'), false);
  assert.equal(await h.pick('other'), false);
});

test('a schema Rocketbrain brings cannot be ignored, and mappings of the user count too', async () => {
  const h = harness({ mode: 'database' });
  h.open(`${folder}\\tsconfig.json`);
  const rows = await h.menu();
  assert.deepEqual(rows.slice(0, 2), [{ id: 'ignore', title: 'Ignore JSON schema for file', disabled: true }, { id: 'mappings', title: 'New Schema Mapping…' }]);
  assert.equal(await h.pick('ignore'), false);
  assert.equal(h.settings.workspaceValue, undefined);
  h.executed.length = 0;
  await h.pick('mappings');
  assert.deepEqual(h.executed, [['rocketbrain.desktop.settingsDialog', { page: 'recorded:database:Languages > Schemas and DTDs > JSON Schema Mappings' }]]);

  h.settings.globalValue = [{ fileMatch: ['*.shop.json'], url: 'https://example.invalid/shop.json' }];
  h.open(`${folder}\\cart.shop.json`);
  assert.equal(h.item.text, 'shop.json');
  assert.equal(h.item.tooltip, 'JSON Schema: shop.json');
  // A wildcard mapping of the user stays when this file is mapped to another schema.
  await h.menu();
  await h.pick('schema:JSON Schema 7');
  assert.deepEqual(h.settings.globalValue, [{ fileMatch: ['*.shop.json'], url: 'https://example.invalid/shop.json' }]);
  assert.deepEqual(h.settings.workspaceValue, [{ fileMatch: ['${workspaceFolder}/cart.shop.json'], url: 'http://json-schema.org/draft-07/schema#' }]);
  h.widget.dispose();
});
