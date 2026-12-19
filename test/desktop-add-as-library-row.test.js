'use strict';

// Add as Library… in the Project view menus of a JAR file and of a folder of JAR files, and the Create Library dialog it opens
// (docs/desktop-03960-add-as-library.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { ProjectTree } = require('../src/project-tree');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const runtime = browserRuntime();

test('a JAR file and a folder of JAR files have Add as Library… where IntelliJ IDEA 2026.3 has it', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.java.addAsLibrary': () => undefined } }), registry = workbench.menuRegistry;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const context = viewItem => ({ getValue: key => ({ view: 'rocketbrain.project', viewItem })[key] ?? workbench.contextValue(key) });
  const shown = viewItem => registry.getMenuItems('view-item-context').filter(item => !item.when || item.when.evaluate(context(viewItem)))
    .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
  const names = viewItem => shown(viewItem).map(item => `${title(item)}${item.submenu || !item.command?.precondition || item.command.precondition.evaluate(context(viewItem)) ? '' : ' (off)'}`);
  const around = (viewItem, row) => { const list = names(viewItem), at = list.indexOf(row); return list.slice(at, at + 3); };
  // probe.jar of ps-observe: Mark File As, Add as Library…, Diagrams. tools.jar, which a library has, has no such row.
  assert.deepEqual(around('rocketbrain.project.file.jar.iml', 'Mark File As'), ['Mark File As', 'Add as Library…', 'Diagrams']);
  assert.deepEqual(around('rocketbrain.project.file.jar.iml.source', 'Mark File As'), ['Mark File As', 'Add as Library…', 'Diagrams']);
  assert.deepEqual(around('rocketbrain.project.file.jar', 'Mark File As'), ['Mark File As', 'Add as Library… (off)', 'Diagrams']);
  assert.deepEqual(around('rocketbrain.project.file', 'Mark File As').slice(0, 2), ['Mark File As', 'Diagrams']);
  // lib and zz-b/deep: Mark Directory As, Add as Library…, Diagrams. A folder with JAR files only deeper has no such row.
  assert.deepEqual(around('rocketbrain.project.directory.mark-plain.marks.jars.iml', 'Mark Directory As'), ['Mark Directory As', 'Add as Library…', 'Diagrams']);
  assert.deepEqual(around('rocketbrain.project.directory.jars', 'Mark Directory As'), ['Mark Directory As', 'Add as Library… (off)', 'Diagrams']);
  assert.deepEqual(around('rocketbrain.project.directory.mark-plain.marks', 'Mark Directory As').slice(0, 2), ['Mark Directory As', 'Diagrams']);
  // A root of a module that holds JAR files keeps Rebuild.
  assert.ok(names('rocketbrain.project.directory.mark-source.marks.jars.iml.source').includes('Rebuild'));
  const row = shown('rocketbrain.project.file.jar.iml').find(item => title(item) === 'Add as Library…');
  const handle = { $treeViewId: 'rocketbrain.project', $treeItemHandle: '0/4' };
  await workbench.commands.executeCommand(row.command.id, handle);
  assert.deepEqual(workbench.events.filter(event => event[0] === 'command' && event[1] === 'rocketbrain.java.addAsLibrary').at(-1), ['command', 'rocketbrain.java.addAsLibrary', handle]);
  workbench.dispose();
});

test('the Project view marks JAR files no library has and folders that hold JAR files', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-add-library-tree-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (name, text) => { const file = path.join(root, ...name.split('/')); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  write('.idea/libraries/tools.xml', '<component name="libraryTable">\n  <library name="tools">\n    <CLASSES>\n      <root url="jar://$PROJECT_DIR$/lib/tools.jar!/" />\n    </CLASSES>\n  </library>\n</component>\n');
  write('shop.iml', '<module type="JAVA_MODULE" version="4">\n  <component name="NewModuleRootManager">\n    <content url="file://$MODULE_DIR$" />\n    <orderEntry type="library" name="tools" level="project" />\n  </component>\n</module>\n');
  for (const name of ['lib/tools.jar', 'lib/probe.jar', 'drop/deeper/x.jar']) write(name, 'jar');
  const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => pathToFileURL(fsPath).href });
  const vscode = { EventEmitter: class { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }, Uri: { file: uri }, FileType: { File: 1, Directory: 2 },
    workspace: { workspaceFolders: [{ uri: uri(root), name: 'shop' }], fs: { stat: async () => { throw Error('none'); } } } };
  const tree = new ProjectTree(vscode, { importedProjects: () => [], sourceRoots: () => [] });
  const kind = async (name, contextValue = 'rocketbrain.project.file') => (await tree.getTreeItem({ contextValue, resourceUri: uri(path.join(root, ...name.split('/'))) })).contextValue;
  assert.deepEqual([await kind('lib/tools.jar'), await kind('lib/probe.jar'), await kind('lib', 'rocketbrain.project.directory'), await kind('drop', 'rocketbrain.project.directory'),
    await kind('drop/deeper', 'rocketbrain.project.directory')], ['rocketbrain.project.file', 'rocketbrain.project.file.jar.iml', 'rocketbrain.project.directory.jars.iml',
    'rocketbrain.project.directory', 'rocketbrain.project.directory.jars.iml']);
  // Without a module file the rows are there, unavailable.
  fs.rmSync(path.join(root, 'shop.iml'));
  tree.refresh();
  assert.deepEqual([await kind('lib/probe.jar'), await kind('lib', 'rocketbrain.project.directory')], ['rocketbrain.project.file.jar', 'rocketbrain.project.directory.jars']);
});

test('Create Library asks for the name, the level and the module, and refuses a name the level has', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>body{margin:0;font:13px "Segoe UI",sans-serif}${css}</style><div class="monaco-workbench rb-workbench" style="height:700px"><div class="monaco-list" tabindex="0"></div></div>`);
  const code = buildSync({ stdin: { contents: "export * from './rocketbrainProjectDialogs';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  await page.addScriptTag({ content: code });
  await page.evaluate(() => {
    const commands = {};
    window.dialogs = { root: document.querySelector('.monaco-workbench'), closeDialog: undefined }; window.results = [];
    made.connectProjectDialogs({ dialogs, run: async () => undefined, command: (id, run) => { commands[id] = run; } });
    window.ask = request => { void Promise.resolve(commands['rocketbrain.desktop.createLibraryDialog'](request)).then(answer => results.push(answer ?? null)); };
    document.querySelector('.monaco-list').focus();
  });
  const request = { name: 'tools (2)', module: 'ps-observe', modules: [{ name: 'ps-observe', names: [] }, { name: 'web', names: ['kit'] }], project: ['tools', 'checks'] };
  await page.evaluate(value => ask(value), request);
  const dialog = page.locator('.rb-gitd');
  assert.equal(await dialog.locator('.rb-dialog-title').textContent(), 'Create Library');
  assert.equal(Math.round((await dialog.boundingBox()).width), 416);
  assert.deepEqual(await dialog.locator('.rb-gitd-label').allTextContents(), ['Name:', 'Level:', 'Add to module:']);
  assert.deepEqual(await dialog.locator('select').first().locator('option').evaluateAll(list => list.map(item => item.textContent + (item.disabled ? ' (off)' : ''))),
    ['Global Library (off)', 'Project Library', 'Module Library']);
  assert.deepEqual(await dialog.locator('select').evaluateAll(list => list.map(item => item.value)), ['project', 'ps-observe']);
  assert.deepEqual(await dialog.locator('.rb-dialog-actions button').allTextContents(), ['OK', 'Cancel']);
  assert.equal(await page.evaluate(() => document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd)), 'tools (2)');
  // The name the project has is refused under the fields; the dialog stays.
  await page.keyboard.type('tools');
  await page.keyboard.press('Enter');
  assert.equal(await dialog.locator('.rb-gitd-error').textContent(), 'A library named tools is already in the project.');
  assert.deepEqual(await page.evaluate(() => results), []);
  // A module library of web: the names web has count, not the project's.
  await dialog.locator('select').first().selectOption('module');
  await dialog.locator('select').nth(1).selectOption('web');
  assert.equal(await dialog.locator('.rb-gitd-error').isHidden(), true);
  await dialog.locator('input').fill('kit');
  await dialog.locator('.rb-dialog-primary').click();
  assert.equal(await dialog.locator('.rb-gitd-error').textContent(), 'A library named kit is already in web.');
  await dialog.locator('input').fill('');
  assert.equal(await dialog.locator('.rb-dialog-primary').isDisabled(), true);
  await dialog.locator('input').fill(' tools ');
  await dialog.locator('.rb-dialog-primary').click();
  assert.deepEqual(await page.evaluate(() => results), [{ name: 'tools', level: 'module', module: 'web' }]);
  assert.equal(await page.evaluate(() => document.activeElement.className), 'monaco-list', 'the tree gets the focus back');
  // Escape closes it without an answer.
  await page.evaluate(value => ask(value), request);
  await page.keyboard.press('Escape');
  assert.deepEqual(await page.evaluate(() => results.at(-1)), null);
});
