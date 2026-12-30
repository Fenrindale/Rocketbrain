'use strict';

// Settings > Tools > External Tools (desktop/workbench/rocketbrainExternalTools.ts): what the setting holds, the page with its windows,
// the tools as actions, and the links that their output filters make.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { readTools, toolAction } = require('../src/java/external-tools');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const contents = `export const ConfigurationTarget = { USER: 2 };
export const ContextKeyExpr = { false: () => 'never', deserialize: text => text };
export const MenuRegistry = { own: new Map(), addCommand(item) { this.own.set(item.id, item); return { dispose: () => this.own.delete(item.id) }; }, getCommand(id) { return this.own.get(id); } };
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; }, getCommand: () => undefined };`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };
const build = async more => (await esbuild.build({ stdin: { contents: "export * from './rocketbrainExternalTools'; export { debugFilters, debugFilteredLinks } from './rocketbrainDebugText'; export { MenuRegistry } from '../../platform/actions/common/actions.js'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbench, loader: 'ts' },
  plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', ...more })).outputFiles[0].text;
let made; const pure = async () => { if (!made) { made = { exports: {} }; new Function('module', 'exports', await build({ format: 'cjs', platform: 'node' }))(made, made.exports); } return made.exports; };
const colors = { foreground: '#dfe1e5', 'panel-border': '#393b40', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5', 'list-inactiveSelectionBackground': '#393b40', 'editor-background': '#1e1f22', 'editorWidget-background': '#2b2d30', 'editorWidget-border': '#43454a',
  'button-background': '#3574f0', 'button-foreground': '#fff', 'button-secondaryBackground': '#2b2d30', 'button-secondaryForeground': '#dfe1e5', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', 'input-border': '#4e5157', focusBorder: '#3574f0', descriptionForeground: '#868a91', 'menu-background': '#2b2d30' };
const say = { id: 'say1', name: 'Say', group: 'Mine', program: 'node' }, two = { id: 'two2', name: 'Two', group: 'Mine', program: 'two', enabled: false }, other = { id: 'else', name: 'Else', group: 'Other', program: 'else' };

test('the workbench reads the setting as the extension does, and writes only what is not usual', async () => {
  const { readExternalTools, writeExternalTools, externalToolAction } = await pure();
  for (const value of [undefined, 'x', {}, [say, two, other], [{ id: 'abcd', name: ' A ', program: 'p' }, { id: 'abcd', name: 'B' }, { id: 'A!', name: 'C' }, { id: 'efgh', name: ' ' }, null, 7, { id: 'ijkl', name: 'D', group: ' ', program: 'a\0b', filters: ['x', 7, ''], enabled: 'no', synchronize: false, console: false, stdout: true, stderr: 1 }]])
    assert.deepEqual(readExternalTools(value), readTools(value));
  assert.deepEqual(writeExternalTools(readExternalTools([say, two, other])), [say, two, other]);
  const all = { id: 'full', name: 'Full', group: 'G', program: 'p', description: 'd', arguments: 'a', workingDirectory: 'w', filters: ['f'], enabled: false, synchronize: false, console: false, stdout: true, stderr: true };
  assert.deepEqual(writeExternalTools(readExternalTools([all])), [all]); assert.equal(externalToolAction(all), toolAction(all));
  // The tools of a group stand together.
  assert.deepEqual(writeExternalTools(readExternalTools([say, other, two])).map(tool => tool.id), ['say1', 'two2', 'else']);
});

test('a tool moves in its group and a group with its tools', async () => {
  const { readExternalTools, movedExternalTools, placedExternalTool } = await pure(), tools = readExternalTools([say, two, other]), ids = list => list?.map(tool => tool.id).join(' ');
  assert.deepEqual([ids(movedExternalTools(tools, { id: 'say1' }, 1)), ids(movedExternalTools(tools, { id: 'say1' }, -1)), ids(movedExternalTools(tools, { id: 'two2' }, 1)), ids(movedExternalTools(tools, { id: 'gone' }, 1))], ['two2 say1 else', undefined, undefined, undefined]);
  assert.deepEqual([ids(movedExternalTools(tools, { group: 'Mine' }, 1)), ids(movedExternalTools(tools, { group: 'Mine' }, -1)), ids(movedExternalTools(tools, { group: 'Other' }, -1))], ['else say1 two2', undefined, 'else say1 two2']);
  assert.equal(ids(placedExternalTool(tools, { ...tools[0], name: 'New' })), 'say1 two2 else'); assert.equal(ids(placedExternalTool(tools, { ...tools[0], group: 'Other' })), 'two2 else say1');
});

test('an output filter makes a link of the path, with its line and column', async () => {
  const { debugFilters, debugFilteredLinks } = await pure(), links = (line, ...filters) => debugFilteredLinks(line, debugFilters(filters)).filter(link => link.kind === 'file' && link.line).map(({ from, to, file, line, column }) => [from, to, file, line, column]);
  const line = 'warn C:\\a b\\One.txt:12:7 bad';
  assert.deepEqual(links(line, '$FILE_PATH$:$LINE$:$COLUMN$'), [[5, 19, 'C:\\a b\\One.txt', 12, 7]]); assert.deepEqual(links('/a/One.txt|3', '$FILE_PATH$\\|$LINE$'), [[0, 10, '/a/One.txt', 3, undefined]]);
  // Not a whole path, no column where the filter wants one, a broken filter and one without a path.
  assert.deepEqual([links('One.txt|3', '$FILE_PATH$\\|$LINE$'), links('/a/One.txt|3', '$FILE_PATH$\\|$LINE$\\|$COLUMN$'), links('/a/One.txt|3', '($FILE_PATH$', 'x$LINE$')], [[], [], []]);
  assert.equal(debugFilters([7, '(', '$LINE$', '$FILE_PATH$']).length, 1);
});

/** saved: the setting. usable: false when a policy holds it. */
async function open(t, { saved, page: isPage = true, usable = true } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI"}.codicon{display:inline-block;min-width:16px;min-height:16px}</style>
    <div class="monaco-workbench rb-workbench" style="height:800px"><button id="before">before</button><div class="rb-clone-backdrop rb-settings-backdrop"><div class="rb-settings-dialog" style="display:flex;width:800px;height:640px"><div class="rb-settings-content" style="flex:1;min-width:0"></div></div></div></div>`);
  await page.addScriptTag({ content: await build({ format: 'iife', globalName: 'made' }) });
  await page.evaluate(([saved, isPage, usable]) => {
    const root = document.querySelector('.monaco-workbench'), listeners = new Set(); window.saved = saved; window.staged = undefined; window.ran = []; window.picks = []; window.changes = 0;
    const dialogs = { root, closeDialog: undefined, pickFile: async () => undefined, pickFolder: async () => undefined, menu: (point, label, entries) => { made.showRecordedMenu(root, point, label, entries); } };
    window.save = value => { window.saved = value; for (const run of listeners) run({ affectsConfiguration: key => key === 'rocketbrain.externalTools' }); };
    window.tools = made.connectExternalTools({ dialogs: () => dialogs, changed: () => { changes++; }, configuration: { inspect: () => ({ userValue: window.saved, policyValue: usable ? undefined : [] }), updateValue: async (_key, value) => { if (window.refuse) throw Error('The settings file is read-only.'); save(value); }, onDidChangeConfiguration: run => { listeners.add(run); return { dispose: () => listeners.delete(run) }; } },
      run: async (id, ...args) => { ran.push([id, ...args]); if (id === 'rocketbrain.desktop.pickPath') return picks.shift(); if (id === 'rocketbrain.externalTools.macros') return [{ name: 'FileDir', about: 'Folder of the file', preview: 'C:\\a b' }, { name: 'FileName', about: 'Name of the file', preview: '' }]; } });
    if (!isPage) { document.querySelector('.rb-settings-backdrop').remove(); document.querySelector('#before').focus(); return; }
    const row = document.createElement('div'); row.className = 'rb-settings-field'; row.dataset.kind = 'templates'; row.append(window.tools.page({ value: () => window.staged ?? window.saved, stage: next => { window.staged = next; } })); document.querySelector('.rb-settings-content').append(row);
  }, [saved, isPage, usable]);
  const over = name => page.locator(`[role$="dialog"][aria-label="${name}"]`), row = name => page.locator('.rb-gitw-row').filter({ has: page.locator(`.rb-gitw-text > span:text-is(${JSON.stringify(name)})`) }).first();
  return { page, over, row, box: name => row(name).getByRole('checkbox').first(), staged: () => page.evaluate(() => window.staged), ran: () => page.evaluate(() => ran), tool: name => page.getByRole('toolbar', { name: 'External Tools' }).getByRole('button', { name, exact: true }),
    field: (label, name = 'Create Tool') => over(name).getByLabel(label, { exact: true }).first(), press: (label, name) => over(name).getByRole('button', { name: label, exact: true }),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}
const enabled = async f => { const on = []; for (const name of ['Add', 'Remove', 'Edit', 'Up', 'Down', 'Copy']) if (await f.tool(name).isEnabled()) on.push(name); return on.join(' '); };

test('a tool is made on the empty page with its macros, folder and options', options, async t => {
  const f = await open(t), { page } = f; await f.shot('external-empty');
  assert.equal(await enabled(f), 'Add'); assert.ok(await page.getByText('No external tools configured').isVisible());
  await f.tool('Add').click(); const dialog = f.over('Create Tool'); await dialog.waitFor(); assert.equal(await f.field('Group').inputValue(), 'External Tools');
  // OK is there at first; without a name it marks the field and goes off.
  const ok = f.press('OK', 'Create Tool'); assert.ok(await ok.isEnabled()); await ok.click(); assert.ok(await dialog.isVisible()); assert.ok(!await ok.isEnabled()); assert.ok(await dialog.getByText('Enter a name for the tool.').isVisible());
  await f.field('Name').fill('Say it'); assert.ok(await ok.isEnabled()); await f.field('Description').fill('Says it');
  await page.evaluate(() => picks.push('C:\\bin\\say.exe', undefined, 'C:\\work')); const field = key => dialog.locator(`.rb-runc-field[data-key="${key}"]`);
  await field('program').getByRole('button', { name: 'Browse…' }).click(); await page.waitForFunction(() => document.querySelector('[data-key="program"] input').value === 'C:\\bin\\say.exe');
  // The macro goes to where the caret was.
  await f.field('Arguments').fill('-x ""'); await f.field('Arguments').evaluate(input => input.setSelectionRange(4, 4)); await field('arguments').getByRole('button', { name: 'Insert Macros' }).click();
  const macros = f.over('Macros'); await macros.waitFor(); await macros.getByText('FileDir - Folder of the file').waitFor(); assert.equal(await macros.locator('.rb-runc-macro-preview').textContent(), 'C:\\a b'); await f.shot('external-macros');
  await macros.getByRole('button', { name: 'Insert' }).click(); await macros.waitFor({ state: 'detached' }); assert.equal(await f.field('Arguments').inputValue(), '-x "$FileDir$"');
  await field('workingDirectory').getByRole('button', { name: 'Browse…' }).click(); await field('workingDirectory').getByRole('button', { name: 'Browse…' }).click(); await page.waitForFunction(() => document.querySelector('[data-key="workingDirectory"] input').value === 'C:\\work');
  // The options are folded at first. A filter that is no regular expression is refused.
  assert.ok(!await f.field('Output filters').isVisible()); await dialog.getByRole('button', { name: 'Advanced Options' }).click(); const boxes = async () => Promise.all((await dialog.getByRole('checkbox').all()).map(async item => [await item.isChecked(), await item.isEnabled()].map(Number).join('')));
  assert.deepEqual(await boxes(), ['11', '11', '01', '01']); await dialog.getByLabel('Open console for tool output').uncheck(); assert.deepEqual(await boxes(), ['11', '01', '00', '00']); await dialog.getByLabel('Open console for tool output').check(); await dialog.getByLabel('Make console active on message in stderr').check();
  await f.field('Output filters').fill('($FILE_PATH$\n'); await ok.click(); assert.ok(await dialog.getByText('This output filter is no regular expression').isVisible()); await f.field('Output filters').fill('$FILE_PATH$:$LINE$\n\n x '); await f.shot('external-create');
  await ok.click(); await dialog.waitFor({ state: 'detached' }); const [tool] = await f.staged(); assert.match(tool.id, /^[a-z0-9]{6,}$/u);
  assert.deepEqual({ ...tool, id: '' }, { id: '', name: 'Say it', group: 'External Tools', program: 'C:\\bin\\say.exe', description: 'Says it', arguments: '-x "$FileDir$"', workingDirectory: 'C:\\work', filters: ['$FILE_PATH$:$LINE$', 'x'], stderr: true });
  assert.ok(await f.row('Say it').isVisible()); assert.equal(await enabled(f), 'Add Remove Edit Copy'); await f.shot('external-one');
  assert.deepEqual((await f.ran()).filter(call => call[0].endsWith('pickPath')).map(call => Object.keys(call[1])[0]), ['open', 'folder', 'folder']);
});

test('the tree turns tools on and off, moves, copies, edits and removes them', options, async t => {
  const f = await open(t, { saved: [say, two, other] }), { page } = f, order = async () => (await f.staged()).map(tool => tool.name).join(' ');
  assert.equal(await enabled(f), 'Add'); assert.equal(await f.box('Mine').evaluate(box => box.indeterminate), true); assert.equal(await f.box('Two').isChecked(), false);
  // The box of a group turns all on, and all off when they are.
  await f.box('Mine').click(); assert.deepEqual((await f.staged()).map(tool => tool.enabled), [undefined, undefined, undefined]); assert.equal(await f.box('Mine').isChecked(), true); await f.box('Mine').click(); assert.deepEqual((await f.staged()).map(tool => tool.enabled), [false, false, undefined]); await f.box('Say').click(); assert.equal(await f.box('Mine').evaluate(box => box.indeterminate), true);
  await f.row('Mine').click(); assert.equal(await enabled(f), 'Add Remove Down'); await f.tool('Down').click(); assert.equal(await order(), 'Else Say Two'); assert.equal(await enabled(f), 'Add Remove Up'); await f.shot('external-group');
  await f.row('Say').click(); assert.equal(await enabled(f), 'Add Remove Edit Down Copy'); await page.keyboard.press('Alt+ArrowDown'); assert.equal(await order(), 'Else Two Say'); await page.keyboard.press('Alt+ArrowUp'); assert.equal(await order(), 'Else Say Two');
  // Copy keeps the values and gets a name of its own; two of one name may stand in a group.
  await f.tool('Copy').click(); await f.over('Copy Tool').waitFor(); assert.equal(await f.field('Name', 'Copy Tool').inputValue(), 'Say'); assert.equal(await page.evaluate(() => { const input = document.activeElement; return input.value.slice(input.selectionStart, input.selectionEnd); }), 'Say');
  await f.press('OK', 'Copy Tool').click(); await f.over('Copy Tool').waitFor({ state: 'detached' }); assert.equal(await order(), 'Else Say Two Say'); assert.equal(new Set((await f.staged()).map(tool => tool.id)).size, 4);
  // A tool that gets another group goes there.
  await f.row('Two').dblclick(); await f.over('Edit Tool').waitFor(); await f.press('Groups', 'Edit Tool').click(); await page.locator('.rb-tool-window-context-menu button').filter({ hasText: 'Other' }).click(); assert.equal(await f.field('Group', 'Edit Tool').inputValue(), 'Other'); await f.press('OK', 'Edit Tool').click(); await f.over('Edit Tool').waitFor({ state: 'detached' });
  assert.equal(await order(), 'Else Two Say Say'); assert.equal(await f.row('Two').getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Delete'); await f.over('Delete Tool').waitFor(); assert.ok(await f.over('Delete Tool').getByText("Remove the tool 'Two'?").isVisible()); await f.press('No', 'Delete Tool').click(); assert.equal(await order(), 'Else Two Say Say'); await f.tool('Remove').click(); await f.press('Yes', 'Delete Tool').click(); await f.over('Delete Tool').waitFor({ state: 'detached' });
  assert.equal(await order(), 'Else Say Say'); assert.equal(await enabled(f), 'Add'); await f.row('Mine').click(); await f.tool('Remove').click(); assert.ok(await f.over('Delete Tool').getByText("Remove the group 'Mine' with its 2 tools?").isVisible()); await f.press('Yes', 'Delete Tool').click(); await f.over('Delete Tool').waitFor({ state: 'detached' }); assert.equal(await order(), 'Else');
});

test('a setting that is held by a policy is shown and stays', options, async t => {
  const f = await open(t, { saved: [say, two], usable: false }); await f.row('Say').click(); assert.equal(await enabled(f), ''); await f.box('Say').click(); assert.equal(await f.box('Say').isChecked(), true); assert.equal(await f.staged(), undefined);
  await f.row('Say').dblclick(); assert.equal(await f.over('Edit Tool').count(), 0);
});

test('every tool is an action that passes the place of its menu on; one that is off is not one to press', options, async t => {
  const f = await open(t, { saved: [say, two, other], page: false }), { page } = f, actions = () => page.evaluate(() => [...made.MenuRegistry.own.values()].map(item => [item.id, item.title, item.precondition ?? '']));
  assert.deepEqual(await actions(), [['externalTool.say1', 'Say', ''], ['externalTool.two2', 'Two', 'never'], ['externalTool.else', 'Else', '']]);
  await page.evaluate(async () => { await rbCommands['externalTool.say1']({}, { path: '/a' }, [1]); await rbCommands['externalTool.two2']({}); }); assert.deepEqual((await f.ran()).filter(call => call[0] === 'rocketbrain.externalTools.run'), [['rocketbrain.externalTools.run', 'say1', { path: '/a' }, [1]]]);
  const before = await page.evaluate(() => changes); await page.evaluate(tool => save([tool]), { ...other, name: 'New' }); assert.deepEqual(await actions(), [['externalTool.else', 'New', '']]); assert.deepEqual(await page.evaluate(() => [Object.keys(rbCommands).filter(id => id.startsWith('externalTool.')), changes]), [['externalTool.else'], before + 1]);
  await page.evaluate(() => tools.dispose()); assert.deepEqual(await actions(), []);
});

test('the window before a launch gives the name of the chosen tool and keeps what was changed there', options, async t => {
  const f = await open(t, { saved: [say, two, other], page: false }), { page } = f, dialog = f.over('External Tools'), choose = action => page.evaluate(action => { window.answer = 'open'; void tools.choose(action).then(value => { window.answer = value ?? 'none'; }); }, action), answer = () => page.waitForFunction(() => window.answer !== 'open' && window.answer).then(value => value.jsonValue()), ok = f.press('OK', 'External Tools');
  assert.deepEqual(await page.evaluate(() => [tools.name('Tool_Mine_Say'), tools.name('Tool_Gone_a_b')]), ['Mine/Say', 'Gone_a_b']);
  await choose(); await dialog.waitFor(); assert.ok(!await ok.isEnabled()); await f.row('Mine').click(); assert.ok(!await ok.isEnabled()); await f.row('Else').click(); await ok.click(); assert.equal(await answer(), 'Tool_Other_Else'); assert.deepEqual(await page.evaluate(() => window.saved.length), 3);
  await choose('Tool_Mine_Say'); await dialog.waitFor(); assert.equal(await f.row('Say').getAttribute('aria-selected'), 'true'); await f.shot('external-window'); await page.keyboard.press('Escape'); assert.equal(await answer(), 'none');
  // A tool made there is kept with OK, and not with Cancel. What keeps it from being written is said.
  const add = async name => { await f.tool('Add').click(); await f.field('Name').fill(name); await f.press('OK', 'Create Tool').click(); await f.over('Create Tool').waitFor({ state: 'detached' }); };
  await choose(); await add('Lost'); await f.press('Cancel', 'External Tools').click(); assert.equal(await answer(), 'none'); assert.equal(await page.evaluate(() => window.saved.length), 3);
  await choose('Tool_Mine_Say'); await add('Kept'); await page.evaluate(() => { window.refuse = true; }); await ok.click(); await dialog.getByText('The settings file is read-only.').waitFor(); await page.evaluate(() => { window.refuse = false; }); await ok.click(); assert.equal(await answer(), 'Tool_Mine_Kept'); assert.deepEqual(await page.evaluate(() => window.saved.map(tool => tool.name)), ['Say', 'Two', 'Kept', 'Else']);
});
