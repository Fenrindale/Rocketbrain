'use strict';

// Editor > File and Code Templates (desktop/workbench/rocketbrainFileTemplatesPage.ts): what it stores, the page in a browser, and its
// place in the Settings dialog.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { browserRuntime } = require('./helpers/browser-runtime');
const { BUILTIN, listTemplates, predefinedVariables } = require('../src/file-code-templates');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const bundle = options => buildSync({ stdin: { contents: "export * from './rocketbrainFileTemplatesPage';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, ...options }).outputFiles[0].text;
const module_ = { exports: {} };
new Function('module', 'exports', bundle({ format: 'cjs', platform: 'node' }))(module_, module_.exports);
const { fileTemplateRows, storedFileTemplates, fileTemplatesProblem, fileTemplateVariables } = module_.exports;
const runtime = browserRuntime();
const colors = { foreground: '#dfe1e5', 'panel-border': '#393b40', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5', 'list-inactiveSelectionBackground': '#393b40',
  'textLink-foreground': '#6b9bfa', 'editor-background': '#1e1f22', 'editor-foreground': '#bcbec4', 'button-background': '#3574f0', 'button-foreground': '#fff', 'button-secondaryBackground': '#2b2d30',
  'button-secondaryForeground': '#dfe1e5', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', focusBorder: '#3574f0', 'dropdown-background': '#2b2d30', 'dropdown-foreground': '#dfe1e5' };

test('the rows are the built-in templates with what the user changed, and go back to the same setting', () => {
  const stored = [{ name: 'Class', extension: 'java', text: 'mine' }, { name: 'Zed', extension: 'txt', text: 'z', fileName: '${NAME}Z', reformat: false },
    { name: 'Zed.child.0', extension: 'md', text: 'c', fileName: 'docs/${NAME}', parent: 'Zed.txt', liveTemplates: true }, { name: 'Top', extension: 'java', text: 't', group: 'includes' }];
  const java = fileTemplateRows(BUILTIN, stored, true), names = java.rows.filter(row => row.group === 'files').map(row => row.name);
  assert.equal(names.length, 59);
  assert.deepEqual(names.slice(-2), ['Zed', 'Zed.child.0']);
  assert.equal(java.rows.find(row => row.name === 'Class').text, 'mine');
  const back = storedFileTemplates(java.rows, java.hidden);
  assert.deepEqual([...back].sort((a, b) => a.name.localeCompare(b.name)), [...stored].sort((a, b) => a.name.localeCompare(b.name)));
  // The extension reads the entries the page writes.
  assert.deepEqual(listTemplates(back).filter(row => row.changed || !row.builtin).map(row => [row.name, row.fileName ?? '', row.parent ?? '']),
    [['Class', '', ''], ['Zed', '${NAME}Z', ''], ['Zed.child.0', 'docs/${NAME}', 'Zed.txt'], ['Top', '', '']]);
  // DataGrip has no Class template; saving there keeps the change.
  const database = fileTemplateRows(BUILTIN, stored, false);
  assert.equal(database.rows.some(row => row.name === 'Class'), false);
  assert.deepEqual(database.rows.filter(row => row.builtin && row.group === 'files').map(row => row.name), ['AGENTS', 'Air Workflow', 'Generic Empty File', 'Markdown File', 'README', 'SKILL']);
  assert.equal(storedFileTemplates(database.rows, database.hidden).some(row => row.name === 'Class'), true);
  assert.deepEqual(storedFileTemplates(fileTemplateRows(BUILTIN, [], true).rows, []), []);
});

test('bad names, extensions and doubled templates keep the settings from being saved', () => {
  const row = values => ({ name: 'One', extension: 'txt', fileName: '', text: '', live: false, reformat: true, group: 'files', ...values }), parent = row({});
  assert.equal(fileTemplatesProblem([row({}), row({ name: 'Two' })]), undefined);
  assert.match(fileTemplatesProblem([row({ name: '' })]), /Give every template a name/);
  assert.match(fileTemplatesProblem([row({ name: 'a/b' })]), /cannot be the name/);
  assert.match(fileTemplatesProblem([row({ extension: 'a b' })]), /cannot be the extension/);
  assert.match(fileTemplatesProblem([row({}), row({})]), /two templates named 'One\.txt'/);
  assert.match(fileTemplatesProblem([parent, row({ parent, name: '' })]), /child file of 'One'/);
  assert.match(fileTemplatesProblem([row({ text: '가'.repeat(30000) })]), /too long/);
});

test('the description names every variable New fills in', () => {
  assert.deepEqual(fileTemplateVariables.map(([name]) => name).sort(), Object.keys(predefinedVariables()).sort());
});

async function open(t, { java = true, project = true, saved = {} } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 760, height: 700 } });
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI"}${css}</style>
    <div class="monaco-workbench rb-workbench" style="height:700px"><div class="rb-settings-dialog" style="display:flex;width:700px;height:620px"><div class="rb-settings-content" style="flex:1;min-width:0"></div></div></div>`);
  await page.addScriptTag({ content: bundle({ format: 'iife', globalName: 'made' }) });
  await page.evaluate(([builtin, java, project, saved]) => {
    const element = (tag, name) => { const item = document.createElement(tag); item.className = name; return item; };
    window.staged = {};
    const values = { ...saved };
    window.templates = made.createFileTemplatesPage({ element }, { content: document.querySelector('.rb-settings-content'), layer: () => document.querySelector('.monaco-workbench'), java, project,
      load: async () => builtin, shown: () => true, value: (key, project) => values[`${project ? 'project' : 'user'}:${key}`],
      stage: (key, project, value) => { const name = `${project ? 'project' : 'user'}:${key}`; values[name] = value; staged[name] = value; } });
    templates.render();
  }, [BUILTIN, java, project, saved]);
  await page.locator('.rb-ft-row').first().waitFor();
  const button = name => page.getByRole('button', { name, exact: true });
  return { page, button, staged: () => page.evaluate(() => staged), problem: () => page.evaluate(() => templates.problem()),
    tools: async () => Object.fromEntries(await Promise.all(['Create Template', 'Create Child Template File', 'Remove Template', 'Copy Template', 'Revert to Original Template'].map(async name => [name, await button(name).isEnabled()]))),
    selected: () => page.locator('.rb-ft-row[aria-selected=true]').innerText(), list: () => page.locator('.rb-ft-name').allTextContents(),
    tab: name => page.getByRole('tab', { name, exact: true }).click(),
    shot: async name => { if (process.env.RB_FT_SHOTS) await page.screenshot({ path: path.join(process.env.RB_FT_SHOTS, `${name}.png`) }); } };
}

test('Files: the recorded rows and buttons, and a changed text can go back to the original', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view, text = page.getByLabel('Template text');
  await view.shot('files');
  assert.deepEqual(await page.getByRole('tab').allTextContents(), ['Files', 'Includes', 'Code', 'Other']);
  assert.equal((await view.list()).length, 57);
  assert.equal(await view.selected(), 'AGENTS');
  assert.deepEqual(await view.tools(), { 'Create Template': true, 'Create Child Template File': false, 'Remove Template': false, 'Copy Template': true, 'Revert to Original Template': false });
  assert.equal(await page.getByLabel('Name:', { exact: true }).count(), 0, 'a built-in template keeps its name');
  assert.equal(await page.getByLabel('Enable Live Templates').isChecked(), true);
  await page.getByText('Class', { exact: true }).click();
  await text.fill('class ${NAME} {}\n');
  assert.deepEqual(await view.staged(), { 'user:rocketbrain.fileTemplates': [{ name: 'Class', extension: 'java', text: 'class ${NAME} {}\n' }] });
  assert.equal((await view.tools())['Revert to Original Template'], true);
  await page.getByText('Enum', { exact: true }).click();
  assert.equal(await page.locator('.rb-ft-changed').innerText(), 'Class');
  await page.getByText('Class', { exact: true }).click();
  assert.equal(await text.inputValue(), 'class ${NAME} {}\n');
  await view.button('Revert to Original Template').click();
  await view.shot('reset');
  const dialog = page.getByRole('alertdialog', { name: 'Reset Template' });
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Reset');
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(), 0);
  assert.equal(await text.inputValue(), 'class ${NAME} {}\n', 'Escape keeps the change');
  await view.button('Revert to Original Template').click();
  await dialog.getByRole('button', { name: 'Reset' }).click();
  assert.match(await text.inputValue(), /#parse/);
  assert.equal((await view.staged())['user:rocketbrain.fileTemplates'], undefined);
});

test('Create, Create Child, Copy and Remove work on the rows of the user', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  await view.button('Create Template').click();
  await view.shot('create');
  assert.equal(await view.selected(), 'Unnamed');
  assert.equal(await page.evaluate(() => `${document.activeElement.getAttribute('aria-label')} ${document.activeElement.selectionEnd}`), 'Name: 7', 'the name is selected');
  assert.equal(await page.getByLabel('Extension:').inputValue(), 'java');
  await page.keyboard.type('Feature');
  assert.equal(await view.selected(), 'Feature');
  await page.getByLabel('File name:').fill('${NAME}Model');
  await view.button('Create Child Template File').click();
  assert.equal(await view.selected(), '<empty file name>');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'File name:');
  assert.equal(await page.getByLabel('Name:', { exact: true }).count(), 0);
  assert.match(await view.problem(), /child file of 'Feature'/);
  await page.keyboard.type('web/${NAME}View');
  await page.getByLabel('Extension:').fill('jsp');
  await view.shot('child');
  assert.equal(await view.problem(), undefined);
  assert.equal((await view.tools())['Create Child Template File'], false);
  assert.deepEqual((await view.list()).slice(-2), ['Feature', 'web/${NAME}View.jsp']);
  assert.deepEqual((await view.staged())['user:rocketbrain.fileTemplates'], [{ name: 'Feature', extension: 'java', text: '', fileName: '${NAME}Model' },
    { name: 'Feature.child.0', extension: 'jsp', text: '', fileName: 'web/${NAME}View', parent: 'Feature.java' }]);
  await page.getByText('Class', { exact: true }).click();
  await view.button('Copy Template').click();
  assert.equal(await view.selected(), 'Copy of Class');
  await view.button('Create Template').click(); await view.button('Create Template').click();
  assert.equal(await view.selected(), 'Unnamed (1)');
  await view.button('Remove Template').click();
  assert.equal(await view.selected(), 'Unnamed');
  await page.getByText('Feature', { exact: true }).click();
  await view.button('Remove Template').click();
  assert.deepEqual((await view.list()).slice(-3), ['XML Properties File', 'Copy of Class', 'Unnamed'], 'the child file goes with its template');
});

test('Includes, Code and Other: what can be changed there, and the folders of Other', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  await view.tab('Includes');
  await view.shot('includes');
  assert.deepEqual(await view.list(), ['File Header']);
  assert.equal(await page.getByLabel('Reformat according to style').isEnabled(), false);
  await page.getByLabel('Template text').fill('// ours\n');
  assert.deepEqual(await view.staged(), { 'user:rocketbrain.fileTemplates': [{ name: 'File Header', extension: 'java', text: '// ours\n', group: 'includes' }] });
  await view.tab('Code');
  await view.shot('code');
  assert.deepEqual(Object.values(await view.tools()), [false, false, false, false, false]);
  assert.equal(await page.getByLabel('Template text').getAttribute('readonly'), '');
  await view.tab('Other');
  await view.shot('other');
  assert.equal(await view.selected(), 'JavaFX');
  assert.equal(await page.getByLabel('Name:', { exact: true }).isEnabled(), false);
  assert.equal((await view.list()).length, 17);
  await page.keyboard.press('ArrowLeft');
  assert.deepEqual(await view.list(), ['JavaFX', 'Maven']);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  assert.equal(await view.selected(), 'Maven Project.xml');
  assert.equal(await page.getByLabel('Name:', { exact: true }).count(), 0);
});

test('Scheme keeps the templates of the project apart', { skip: runtime.skip }, async t => {
  const view = await open(t, { saved: { 'user:rocketbrain.fileTemplates': [{ name: 'Class', extension: 'java', text: 'user' }], 'project:rocketbrain.fileTemplates': [{ name: 'Class', extension: 'java', text: 'project' }] } }), { page } = view;
  await page.getByText('Class', { exact: true }).click();
  assert.equal(await page.getByLabel('Template text').inputValue(), 'user');
  await page.getByLabel('Scheme:').selectOption('Project');
  assert.equal(await view.selected(), 'Class', 'the same template stays chosen');
  assert.equal(await page.getByLabel('Template text').inputValue(), 'project');
  await page.getByLabel('Template text').fill('changed');
  assert.deepEqual(await view.staged(), { 'project:rocketbrain.fileTemplateScheme': 'Project', 'project:rocketbrain.fileTemplates': [{ name: 'Class', extension: 'java', text: 'changed' }] });
  await page.getByLabel('Scheme:').selectOption('Default');
  assert.equal(await page.getByLabel('Template text').inputValue(), 'user');
  assert.equal((await view.staged())['project:rocketbrain.fileTemplateScheme'], undefined);
  const alone = await open(t, { project: false });
  assert.deepEqual(await alone.page.getByLabel('Scheme:').locator('option').allTextContents(), ['Default']);
});

test('DataGrip: six files, SQL as the first extension, and Code is disabled', { skip: runtime.skip }, async t => {
  const view = await open(t, { java: false }), { page } = view;
  await view.shot('database');
  assert.deepEqual(await page.getByRole('tab').allTextContents(), ['Files', 'Includes', 'Code']);
  assert.equal(await page.getByRole('tab', { name: 'Code' }).isEnabled(), false);
  assert.deepEqual(await view.list(), ['AGENTS', 'Air Workflow', 'Generic Empty File', 'Markdown File', 'README', 'SKILL']);
  await view.button('Create Template').click();
  assert.equal(await page.getByLabel('Extension:').inputValue(), 'sql');
  const cut = await page.locator('.rb-ft-label, .rb-ft-check > span, .rb-sql-tab').evaluateAll(items => items.filter(item => item.scrollWidth > item.clientWidth + 1).map(item => item.textContent));
  assert.deepEqual(cut, []);
});

test('the page sits after Inspections, saves with Apply, and Revert changes drops its changes', async () => {
  const flush = () => new Promise(resolve => setImmediate(resolve)), writes = [];
  const configurationService = { keys: () => ({ default: ['rocketbrain.fileTemplates', 'rocketbrain.fileTemplateScheme'] }), getValue: () => undefined,
    inspect: key => ({ defaultValue: key.endsWith('Scheme') ? 'Default' : [], userValue: undefined, workspaceValue: undefined }),
    async updateValue(key, value, target) { writes.push([key, value, target]); } };
  for (const mode of ['java', 'database']) {
    const workbench = createWorkbench(mode, false, 1, [], { configurationService });
    const execute = workbench.commands.executeCommand.bind(workbench.commands);
    workbench.commands.executeCommand = (id, ...args) => id === 'rocketbrain.project.builtinTemplates' ? Promise.resolve(BUILTIN) : execute(id, ...args);
    await execute('rocketbrain.desktop.settingsDialog', { page: 'file-templates' });
    await flush(); await flush();
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
    const button = name => all().find(element => element.tag === 'button' && (element.textContent === name || element.attributes.get('aria-label') === name));
    assert.equal(all().find(element => element.className.includes('rb-settings-heading')).textContent, 'Editor › File and Code Templates');
    const text = () => all().find(element => element.tag === 'textarea'), type = item => item.listeners.get('input')({ target: item });
    text().value = 'changed'; type(text());
    assert.equal(button('Apply').disabled, false);
    button('Revert changes').click(); await flush();
    assert.notEqual(text().value, 'changed');
    assert.equal(button('Apply').disabled, true);
    text().value = 'kept'; type(text());
    button('Apply').click(); await flush(); await flush();
    assert.deepEqual(JSON.parse(JSON.stringify(writes.pop())), ['rocketbrain.fileTemplates', [{ name: 'AGENTS', extension: 'md', text: 'kept', liveTemplates: true }], 2]);
    button('Create Template').click();
    const name = all().find(element => element.attributes.get('aria-label') === 'Name:'); name.value = ''; type(name);
    button('Apply').click(); await flush();
    assert.equal(writes.length, 0, 'a template without a name is not saved');
    assert.equal(all().some(element => element.textContent === 'Give every template a name.'), true);
  }
});
