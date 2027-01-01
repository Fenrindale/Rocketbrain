'use strict';

// External Diff Tools in the workbench (desktop/workbench/rocketbrainExternalDiff.ts; docs/desktop-05900-external-diff-tools.md): the page, the window
// of a tool over the real part of the extension, and what goes to a program.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { REQUEST, registerExternalDiff } = require('../src/external-diff-vscode');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');

const runtime = browserRuntime(), workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench'), ENABLED = 'rocketbrain.externalDiff.enabled', TOOLS = 'rocketbrain.externalDiff.tools', PLACES = 'rocketbrain.externalDiff.associations';
const module_ = { exports: {} };
new Function('module', 'exports', buildSync({ stdin: { contents: "export { recordedFileTypeOf } from './rocketbrainFileTypes';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports);
const { recordedFileTypeOf } = module_.exports;

test('the type of a file: a whole name before an ending, a long ending before a short one, and what the user chose first', () => {
  const of = (file, entries = [], mode = 'java') => recordedFileTypeOf(file, mode, entries);
  assert.deepEqual([of('/src/A.java'), of('C:\\a\\B.JAVA'), of('Dockerfile'), of('/x/notes.txt'), of('no-ending'), of('/x/q.sql', [], 'database')], ['Java', 'Java', 'Dockerfile', 'Text', undefined, 'SQL']);
  const entries = [{ pattern: '*.txt', mode: 'ide', language: 'markdown' }, { pattern: 'notes.txt', mode: 'ide', language: 'java' }, { pattern: '*.odd', mode: 'ide', language: 'rust' }, { pattern: '*.java', mode: 'external' }];
  assert.deepEqual([of('/x/notes.txt', entries), of('/x/other.txt', entries), of('/x/a.odd', entries), of('/x/A.java', entries)], ['Java', 'Markdown', undefined, 'Files opened in associated applications']);
});

async function open(t, { settings = {}, mode = 'java' } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-external-page-'))), at = name => path.join(root, name), commands = new Map(), picks = [], errors = []; t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  fs.writeFileSync(at('tool.js'), `const fs = require('node:fs'), [how, ...files] = process.argv.slice(2); console.log(how + ' ' + files.length); if (how === 'merge') { fs.writeFileSync(files.at(-1), 'merged'); fs.writeFileSync(${JSON.stringify(at('wrote'))}, ''); const timer = setInterval(() => { if (fs.existsSync(${JSON.stringify(at('go'))})) { clearInterval(timer); } }, 20); }`);
  const part = registerExternalDiff({ Uri: class {}, workspace: { isTrusted: true, textDocuments: [], getConfiguration: () => ({ get: () => undefined, inspect: () => undefined }) }, window: { showErrorMessage: async message => { errors.push(message); } }, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; } } }, { sweep: async () => {} }); t.after(() => part.dispose());
  commands.set('rocketbrain.desktop.pickPath', async () => picks.shift());
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 760, height: 1000 } }), failures = []; page.on('pageerror', error => failures.push(String(error))); t.after(() => assert.deepEqual(failures, []));
  const styles = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8'), colors = '--vscode-foreground:#dfe1e5;--vscode-panel-border:#393b40;--vscode-input-border:#4e5157;--vscode-list-activeSelectionBackground:#2e436e;--vscode-list-inactiveSelectionBackground:#393b40;--vscode-input-background:#1e1f22;--vscode-input-foreground:#dfe1e5;--vscode-dropdown-background:#1e1f22;--vscode-dropdown-foreground:#dfe1e5;--vscode-focusBorder:#3574f0;--vscode-descriptionForeground:#868a91;--vscode-button-background:#3574f0;--vscode-button-foreground:#fff;--vscode-editor-background:#1e1f22;--vscode-menu-background:#2b2d30;--vscode-errorForeground:#f75464';
  await page.setContent(`<!DOCTYPE html><style>:root{${colors}}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI";color-scheme:dark}.codicon{display:inline-block;width:16px;height:16px}${styles}</style><div class="monaco-workbench rb-workbench vs-dark" style="height:980px"><div class="rb-clone-backdrop rb-settings-backdrop" style="display:block;padding:0"><div class="rb-settings-dialog" style="display:flex;width:700px;height:960px"><div class="rb-settings-content" style="flex:1;min-width:0"></div></div></div></div>`);
  await page.exposeFunction('runCommand', async (id, request) => { try { return { value: await commands.get(id)(request) }; } catch (error) { return { error: error.message }; } });
  await page.evaluate(() => { window.registered = new Map([['_workbench.diff', { handler: (accessor, ...args) => { window.own.push(args); return 'own'; } }]]); window.own = []; window.rbRegistry = { getCommand: id => registered.get(id), registerCommand: (id, handler) => { registered.set(id, { handler }); return { dispose() { registered.delete(id); } }; } }; });
  await page.addScriptTag({ content: await workbenchBundle("export * from './rocketbrainExternalDiff';", 'made', { loose: "CommandsRegistry: globalThis.rbRegistry, IInstantiationService: 'instantiation'" }) });
  await page.evaluate(({ settings, mode }) => {
    window.settings = { [made.externalDiffKeys.enabled]: false, [made.externalDiffKeys.tools]: [], [made.externalDiffKeys.places]: [], ...settings }; window.asked = []; window.answers = {}; window.staged = 0;
    const root = document.querySelector('.monaco-workbench'), content = document.querySelector('.rb-settings-content');
    const run = async (id, request) => { if (id in answers) { asked.push([id, request]); return answers[id](request); } const answer = await runCommand(id, JSON.parse(JSON.stringify(request))); if (answer.error) throw Error(answer.error); return answer.value; };
    window.host = { dialogs: () => ({ root, closeDialog: undefined, menu() {}, pickFile: async () => undefined, pickFolder: async () => undefined }), configuration: { inspect: key => ({ userValue: window.settings[key], workspaceValue: key.endsWith('enabled') ? true : undefined }) }, mode: () => mode, run };
    window.shown = made.createExternalDiffPage(host, { content, openPage() {}, saved: key => window.settings[key], settings: { content, layer: () => root, value: key => window.settings[key], stage: (key, value) => { window.settings[key] = value; staged++; }, redraw: () => shown.render(), state: { classRow: -1, customBrowser: false } } });
    shown.render(); window.connected = made.connectExternalDiff(host); window.call = (id, ...args) => registered.get(id).handler({ get: () => ({ invokeFunction: (run, ...more) => run({}, ...more) }) }, ...args);
  }, { settings, mode });
  const table = page.getByRole('table', { name: 'Tools of file types', exact: true }), dialog = name => page.getByRole('dialog', { name, exact: true }), asks = name => page.getByRole('alertdialog', { name, exact: true });
  return { page, at, picks, dialog, asks, table, value: key => page.evaluate(key => window.settings[key], key), tool: name => page.locator('.rb-extdiff-tools .rb-dbmisc-tool').and(page.getByLabel(name, { exact: true })), below: name => page.locator('.rb-dbmisc-frame:not(.rb-extdiff-tools) .rb-dbmisc-tool').and(page.getByLabel(name, { exact: true })),
    tree: () => page.locator('.rb-extdiff-tools .rb-gitw-row').evaluateAll(all => all.map(row => `${'  '.repeat(row.getAttribute('aria-level') - 1)}${row.querySelector('.rb-gitw-text').textContent}${row.getAttribute('aria-selected') === 'true' ? ' <' : ''}`)), row: name => page.locator('.rb-extdiff-tools .rb-gitw-row').filter({ hasText: name }),
    places: () => table.locator('.rb-dbmisc-row').evaluateAll(all => all.map(row => [...row.children].map(cell => { const select = cell.matches('select') ? cell : cell.querySelector('select'); return select ? select.selectedOptions[0].textContent : cell.textContent; }).join(' | '))),
    shot: async name => { if (process.env.RB_PD_SHOTS) { fs.mkdirSync(process.env.RB_PD_SHOTS, { recursive: true }); await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `external-${name}.png`) }); } } };
}
const MELD = { name: 'Meld', kind: 'diff', program: 'C:\\meld.exe', arguments: '%1 %2 %3' }, KDIFF = { name: 'KDiff', kind: 'merge', program: 'C:\\kdiff.exe', arguments: '%3 %1 %2 -o %4', trustExitCode: true };

test('the page: nothing before the box is ticked, then tools with a window, and their file types', { skip: runtime.skip }, async t => {
  const view = await open(t), { page, dialog, tool, below, table } = view; await view.shot('off');
  assert.deepEqual([await tool('Add').isDisabled(), await tool('Edit').isDisabled(), await below('Add').isDisabled(), await page.locator('.rb-dbmisc-row').evaluateAll(all => all.map(row => [...row.children].map(cell => cell.textContent).join(' | ')))], [true, true, true, ['Default | Built-in | Built-in']]);
  await page.getByLabel('Enable external tools').check(); assert.equal(await view.value(ENABLED), true); assert.deepEqual([await tool('Add').isDisabled(), await tool('Remove').isDisabled(), await tool('Edit').isDisabled()], [false, true, true]);
  // The window: the name follows the program until somebody writes one, and the pattern follows the group.
  await tool('Add').click(); const add = dialog('Add An External Tool'), field = name => add.getByLabel(name, { exact: true }); await view.shot('add'); assert.equal(await field('Argument pattern').inputValue(), '%1 %2 %3'); assert.equal(await add.getByText('Trust process exit code').isVisible(), false);
  await add.getByRole('button', { name: 'OK' }).click(); assert.match(await add.locator('.rb-gitd-error').textContent(), /Choose the program/); assert.equal(await field('Program path').evaluate(one => document.activeElement === one), true);
  view.picks.push('C:\\Tools\\meld.exe'); await field('Browse…').click(); await page.waitForFunction(() => document.querySelector('[aria-label="Tool name"]').value === 'Meld.exe'); await field('Program path').fill('"C:/x/kdiff3.exe"'); assert.equal(await field('Tool name').inputValue(), 'Kdiff3.exe');
  await field('Tool group').selectOption('merge'); assert.deepEqual([await field('Argument pattern').inputValue(), await add.getByText('Trust process exit code').isVisible(), await add.locator('.rb-extdiff-tests button').allTextContents()], ['%1 %2 %3 %4', true, ['Test Merge']]); assert.match(await add.locator('.rb-extdiff-about').textContent(), /%4 - output/); await view.shot('add-merge');
  await field('Argument pattern').fill('%3 -o %4'); await field('Tool group').selectOption('diff'); assert.equal(await field('Argument pattern').inputValue(), '%3 -o %4', 'what somebody wrote stays'); await field('Argument pattern').fill('%1 %2'); await field('Tool name').fill('Built-in'); await add.getByRole('button', { name: 'OK' }).click(); assert.match(await add.locator('.rb-gitd-error').textContent(), /Rocketbrain's own window/);
  await field('Tool name').fill('Mine'); await field('Program path').fill('C:/x/mine.exe'); assert.equal(await field('Tool name').inputValue(), 'Mine'); await page.keyboard.press('Enter'); await add.waitFor({ state: 'detached' });
  assert.deepEqual(await view.value(TOOLS), [{ name: 'Mine', kind: 'diff', program: 'C:/x/mine.exe', arguments: '%1 %2' }]); assert.deepEqual(await view.tree(), ['Diff tool', '  Mine <']); assert.equal(await tool('Edit').isDisabled(), false);
  // The groups have nothing to edit or remove.
  await view.row('Diff tool').click(); assert.deepEqual([await tool('Remove').isDisabled(), await tool('Edit').isDisabled()], [true, true]);
  // File types: a new row comes without a question, and every cell of it is a list.
  assert.equal(await below('Remove').isDisabled(), true); await below('Add').click(); const [first, second] = await view.places(); assert.equal(first, 'Default | Built-in | Built-in'); assert.match(second, / \| Built-in \| Built-in$/);
  const type = table.locator('.rb-dbmisc-row').nth(1).locator('select').first(); await type.selectOption('Java'); await page.getByLabel('Diff tool of Java', { exact: true }).selectOption('Mine'); await page.getByLabel('Merge tool of Default', { exact: true }).focus(); assert.equal(await below('Remove').isDisabled(), true, 'Default stays');
  assert.deepEqual(await view.places(), ['Default | Built-in | Built-in', 'Java | Mine | Built-in']); assert.deepEqual(await view.value(PLACES), [{ type: 'Java', diff: 'Mine' }]); await below('Add').click(); assert.equal(await table.locator('.rb-dbmisc-row').nth(2).locator('select').first().locator('option', { hasText: /^Java$/ }).count(), 0, 'a type stands there once'); await below('Remove').click(); assert.deepEqual(await view.value(PLACES), [{ type: 'Java', diff: 'Mine' }], 'what was chosen before stays'); await view.shot('on');
  // A tool that is used cannot go, and takes its file types with it under a new name.
  await view.row('Mine').click(); await tool('Remove').click(); const blocked = view.asks('Unable to Delete Selected Tool'); assert.match(await blocked.textContent(), /Mine is the tool of a file type/); await blocked.getByRole('button', { name: 'OK' }).click();
  await view.row('Mine').dblclick(); const edit = dialog('Edit An External Tool'); assert.equal(await edit.getByLabel('Tool group').count(), 0); await view.shot('edit'); await edit.getByLabel('Tool name').fill('Other'); await edit.getByRole('button', { name: 'OK' }).click(); await edit.waitFor({ state: 'detached' });
  assert.deepEqual([await view.value(PLACES), (await view.value(TOOLS)).map(one => one.name), await view.places()], [[{ type: 'Java', diff: 'Other' }], ['Other'], ['Default | Built-in | Built-in', 'Java | Other | Built-in']]);
  await page.getByLabel('Diff tool of Java', { exact: true }).selectOption(''); await view.row('Other').click(); await page.keyboard.press('Delete'); assert.deepEqual([await view.value(TOOLS), await view.tree(), await view.value(PLACES)], [[], [], [{ type: 'Java' }]]);
  await page.getByLabel('Diff tool of Java', { exact: true }).focus(); await below('Remove').click(); assert.deepEqual(await view.value(PLACES), []);
});

test('the page of a user with tools: closed groups, the keys, and both windows of the same name', { skip: runtime.skip }, async t => {
  const view = await open(t, { settings: { [ENABLED]: true, [TOOLS]: [MELD, KDIFF], [PLACES]: [{ type: 'Default', diff: 'Meld', merge: 'gone' }] }, mode: 'database' }), { page, dialog } = view;
  assert.deepEqual([await view.tree(), await view.places()], [['Diff tool', 'Merge tool'], ['Default | Meld | Built-in']]);
  await view.row('Merge tool').dblclick(); assert.deepEqual(await view.tree(), ['Diff tool', 'Merge tool <', '  KDiff']); await view.row('KDiff').click(); await page.keyboard.press('Enter'); const edit = dialog('Edit An External Tool'); assert.equal(await edit.getByLabel('Trust process exit code').isChecked(), true); await page.keyboard.press('Escape'); await edit.waitFor({ state: 'detached' });
  await page.locator('.rb-extdiff-tools .rb-gitw-tree').focus(); await page.keyboard.press('Alt+Insert'); const add = dialog('Add An External Tool'); await add.getByLabel('Program path').fill('meld'); await add.getByLabel('Tool name').fill('Meld'); await add.getByRole('button', { name: 'OK' }).click(); assert.match(await add.locator('.rb-gitd-error').textContent(), /another diff tool Meld/);
  await add.getByLabel('Tool group').selectOption('merge'); await add.getByRole('button', { name: 'OK' }).click(); await add.waitFor({ state: 'detached' }); assert.deepEqual(await view.value(TOOLS), [MELD, KDIFF, { name: 'Meld', kind: 'merge', program: 'meld', arguments: '%1 %2 %3 %4' }]);
});

test('Test Diff and Test Merge start the program, show what it wrote and ask how the merge went', { skip: runtime.skip }, async t => {
  const view = await open(t, { settings: { [ENABLED]: true } }), { page, dialog, asks } = view; await view.tool('Add').click(); const add = dialog('Add An External Tool'), output = add.locator('.rb-extdiff-output');
  await add.getByRole('button', { name: 'Test Diff' }).click(); await page.waitForFunction(() => document.querySelector('.rb-gitd-error').textContent); assert.match(await add.locator('.rb-gitd-error').textContent(), /names no program/);
  await add.getByLabel('Program path').fill(process.execPath); await add.getByLabel('Argument pattern').fill(`"${view.at('tool.js')}" look %1 %2 %3`); await add.getByRole('button', { name: 'Test Diff' }).click(); await output.getByText('stdout: look 2').waitFor(); assert.match(await output.textContent(), /^command: [^]*exit code 0\.$/);
  await add.getByRole('button', { name: 'Test Three-Side Diff' }).click(); await output.getByText('stdout: look 3').waitFor();
  await add.getByLabel('Tool group').selectOption('merge'); await add.getByLabel('Argument pattern').fill(`"${view.at('tool.js')}" merge %1 %2 %3 %4`); await add.getByRole('button', { name: 'Test Merge' }).click(); const ask = asks('Merge In External Tool'); await ask.waitFor(); assert.deepEqual(await ask.locator('.rb-dialog-actions button').allTextContents(), ['Mark as Resolved', 'Revert']); await view.shot('ask');
  // The program has started when the window asks; on a busy computer its text takes a while.
  for (let turn = 0; turn < 600 && !fs.existsSync(view.at('wrote')); turn++) await page.waitForTimeout(100);
  fs.writeFileSync(view.at('go'), '');
  await ask.getByRole('button', { name: 'Mark as Resolved' }).click(); const done = asks('Test Complete'); await done.waitFor(); assert.match(await done.textContent(), /The merge is resolved\. The file holds:\nmerged/); await done.getByRole('button', { name: 'OK' }).click(); await output.getByText('stdout: merge 4').waitFor(); assert.equal(await add.getByRole('button', { name: 'Test Merge' }).isDisabled(), false);
});

test('a comparison goes to the tool of its file type, and to the window of Rocketbrain in all other cases', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  const compare = (left, right, change = {}) => page.evaluate(async ({ left, right, change }) => { Object.assign(settings, change); answers['rocketbrain.externalDiff.request'] ??= () => true; answers['rocketbrain.project.fileTypesState'] ??= () => ({ entries: [{ pattern: '*.odd', mode: 'ide', language: 'java' }] }); asked = []; own = []; const answer = await call('_workbench.diff', left, right, 'Title', [1, {}]); return [asked.filter(([id]) => id.endsWith('request')).map(([, { op, tool }]) => `${op} ${tool}`)[0] ?? 'own', own.length, answer]; }, { left, right, change });
  const git = { scheme: 'git', path: '/a/A.java' }, file = { scheme: 'file', path: '/a/A.java' }, tools = [MELD, { ...MELD, name: 'Other' }, KDIFF];
  assert.deepEqual(await compare(git, file), ['own', 1, 'own'], 'the box is not ticked'); assert.deepEqual(await compare(git, file, { [ENABLED]: true }), ['own', 1, 'own'], 'no tool'); assert.deepEqual(await compare(git, file, { [TOOLS]: tools }), ['own', 1, 'own'], 'the tool of no type');
  assert.deepEqual(await compare(git, file, { [PLACES]: [{ type: 'Default', diff: 'Meld' }] }), ['diff Meld', 0, undefined]); assert.deepEqual(await page.evaluate(() => asked.map(([id]) => id)), ['rocketbrain.externalDiff.request'], 'the types are not read for nothing');
  const places = { [PLACES]: [{ type: 'Default', diff: 'Meld' }, { type: 'Java', diff: 'Other' }, { type: 'Text' }] }; assert.equal((await compare(git, file, places))[0], 'diff Other'); assert.equal((await compare(git, { scheme: 'file', path: '/a/b.md' }))[0], 'diff Meld');
  assert.equal((await compare({ scheme: 'git', path: '/a/x.txt' }, { scheme: 'file', path: '/a/x.txt' }))[0], 'own', 'a type with Built-in'); assert.equal((await compare({ scheme: 'git', path: '/a/x.odd' }, { scheme: 'file', path: '/a/x.odd' }))[0], 'diff Other', 'a pattern of the File Types page');
  // The reviews of Rocketbrain stay, and so does what the extension leaves to the tab.
  assert.equal((await compare({ scheme: 'rocketbrain-refactoring-preview', path: '/a/A.java' }, file))[0], 'own'); assert.equal((await compare(undefined, file))[0], 'own'); await page.evaluate(() => { answers['rocketbrain.externalDiff.request'] = () => false; }); assert.deepEqual(await compare(git, file), ['diff Other', 1, 'own']);
  assert.deepEqual(await page.evaluate(() => own[0]), [git, file, 'Title', [1, {}]]);
  // Without an answer about the types the file goes to the tool of the others, and only the settings of the user count.
  await page.evaluate(() => { answers['rocketbrain.externalDiff.request'] = () => true; answers['rocketbrain.project.fileTypesState'] = () => { throw Error('not ready'); }; }); assert.equal((await compare({ scheme: 'git', path: '/a/x.odd' }, { scheme: 'file', path: '/a/x.odd' }))[0], 'diff Meld');
  assert.deepEqual(await page.evaluate(async key => { const some = [await call('rocketbrain.desktop.externalDiffTool', 'diff', '/a/A.java'), await call('rocketbrain.desktop.externalDiffTool', 'merge', '/a/A.java'), await call('rocketbrain.desktop.externalDiffTool', 'x', 1)]; settings[key] = undefined; return [...some, await call('rocketbrain.desktop.externalDiffTool', 'diff', '/a/A.java')]; }, ENABLED), ['Other', undefined, undefined, undefined]);
});

test('a merge ends by the exit code of a trusted tool, or by the answer of the user', { skip: runtime.skip }, async t => {
  const view = await open(t, { settings: { [ENABLED]: true, [TOOLS]: [KDIFF], [PLACES]: [{ type: 'Default', merge: 'KDiff' }] } }), { page, asks } = view;
  const begin = (trust, ended) => page.evaluate(({ trust, ended }) => { asked = []; window.outcome = undefined; answers['rocketbrain.externalDiff.request'] = request => request.op === 'merge' ? { id: 7, trust } : request.op === 'wait' ? ended : true; void call('rocketbrain.desktop.externalMerge', { path: 'src/A.java', files: async () => ({ files: ['l', 'r', 'b', 'o'], folder: 'f' }) }).then(value => { outcome = [value]; }, error => { outcome = [error.message]; }); }, { trust, ended });
  const outcome = async () => { await page.waitForFunction(() => window.outcome); return page.evaluate(() => [outcome[0], ...asked.map(([, { op, revert }]) => op + (revert === undefined ? '' : revert ? ' back' : ' kept'))]); };
  await begin(true, { code: 0, isLeft: false }); assert.deepEqual(await outcome(), [true, 'merge', 'wait', 'end kept']); assert.deepEqual(await page.evaluate(() => asked[0][1]), { op: 'merge', tool: 'KDiff', files: ['l', 'r', 'b', 'o'], folder: 'f' });
  await begin(true, { code: 1, isLeft: false }); assert.deepEqual(await outcome(), [false, 'merge', 'wait', 'end back']);
  // A program that hands the files over to a window that is open already ends at once.
  await begin(true, { code: 0, isLeft: true }); await asks('Merge In External Tool').getByRole('button', { name: 'Mark as Resolved' }).click(); assert.deepEqual(await outcome(), [true, 'merge', 'wait', 'end kept']);
  await begin(false); await asks('Merge In External Tool').getByRole('button', { name: 'Revert' }).click(); assert.deepEqual(await outcome(), [false, 'merge', 'end back']); await begin(false); await asks('Merge In External Tool').waitFor(); await page.keyboard.press('Escape'); assert.deepEqual(await outcome(), [false, 'merge', 'end back']);
  // Without a tool the merge window shows the file, and nothing is written for a program.
  assert.equal(await page.evaluate(async key => { settings[key] = false; return await call('rocketbrain.desktop.externalMerge', { path: 'src/A.java', files: () => { throw Error('asked'); } }); }, ENABLED), undefined);
});

test('the page in the Settings window writes its three settings on Apply', async () => {
  const { createWorkbench } = require('./support/desktop-workbench-harness.js'), flush = async () => { for (let index = 0; index < 8; index++) await new Promise(resolve => setImmediate(resolve)); }, written = [];
  const usual = { [ENABLED]: false, [TOOLS]: [], [PLACES]: [] }, workbench = createWorkbench('intellij', false, 1, [], { configurationService: { keys: () => ({ default: Object.keys(usual) }), inspect: key => ({ defaultValue: usual[key] }), async updateValue(key, value) { written.push([key, value]); } } });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'recorded:Tools > Diff & Merge > External Diff Tools' }); await flush();
  const within = element => element.children.flatMap(child => [child, ...within(child)]), all = () => within(workbench.root.querySelector('.rb-settings-backdrop')), button = text => all().find(element => element.tag === 'button' && element.textContent === text), box = () => all().find(element => element.tag === 'span' && element.textContent === 'Enable external tools').parentElement.children.find(element => element.tag === 'input');
  assert.equal(button('Apply').disabled, true); const field = box(); field.checked = true; field.listeners.get('change')(); await flush(); assert.equal(button('Apply').disabled, false); button('Apply').click(); await flush(); assert.deepEqual(written.map(entry => entry.slice(0, 2)), [[ENABLED, true]]); workbench.dispose();
});
