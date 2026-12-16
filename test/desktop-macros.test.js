'use strict';

// Edit > Macros (desktop/workbench/rocketbrainMacros.ts), on a page with small stand-ins for the services of Code OSS.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const contents = `${['ICommandService', 'IContextKeyService', 'IKeybindingService'].map(name => `export const ${name} = '${name}';`).join('\n')}
export class StandardKeyboardEvent { constructor(event) { this.target = event.target; this.event = event; } }
export const ContextKeyExpr = { deserialize: text => text };
export const MenuRegistry = { own: new Map(), addCommand(item) { this.own.set(item.id, item); return { dispose: () => this.own.delete(item.id) }; }, getCommand(id) { return this.own.get(id); } };
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; }, getCommand: () => undefined };`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };
const build = async more => (await esbuild.build({ stdin: { contents: "export * from './rocketbrainMacros'; export { MenuRegistry } from '../../platform/actions/common/actions.js'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbench, loader: 'ts' },
  plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', ...more })).outputFiles[0].text;
const colors = { foreground: '#dfe1e5', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#fff', 'list-inactiveSelectionBackground': '#393b40', 'editor-background': '#191a1c', 'panel-border': '#2b2d30', 'button-background': '#3574f0', 'button-foreground': '#fff', 'input-background': '#26282b' };

// The page has an editor whose typing goes through commands, as in Code OSS, a field and a menu row.
async function open(t, saved) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0}.codicon{display:inline-block;width:16px;height:16px}</style>
    <div class="monaco-workbench rb-workbench" style="position:relative;width:100vw;height:100vh;background:#191a1c;color:#dfe1e5;font:13px 'Segoe UI'"><div class="part editor"><div class="monaco-editor"><textarea class="inputarea"></textarea></div></div><input id="field"><button role="menuitem" id="row">Join Lines</button><span class="rb-home-title-controls" style="display:inline!important"><button class="rb-workbench-button" id="menu">Main Menu</button></span></div>`);
  await page.addScriptTag({ content: await build({ format: 'iife', globalName: 'made', platform: 'browser' }) });
  await page.evaluate(saved => {
    const root = document.querySelector('.monaco-workbench'), area = document.querySelector('.inputarea'), field = document.querySelector('#field'), before = new Set(); window.keys = {}; window.ran = []; window.said = []; window.sign = []; window.text = ''; window.store = new Map(saved ? [['rocketbrain.workbench.macros.v1', saved]] : []);
    const bound = { ArrowDown: ['cursorDown'], Delete: ['deleteRight'], 'Control+f': ['actions.find', { seed: 'word' }], 'Control+m': ['rocketbrain.desktop.macro.record'] };
    const services = { IContextKeyService: { createKey: (name, value) => { keys[name] = value; return { set: next => { keys[name] = next; } }; } },
      IKeybindingService: { softDispatch: own => { const event = own.event, found = event.target === field && event.key !== 'Escape' && !event.ctrlKey ? undefined : bound[(event.ctrlKey ? 'Control+' : '') + event.key]; return found ? { kind: 2, commandId: found[0], commandArgs: found[1] ?? null } : { kind: event.key === 'k' && event.ctrlKey ? 1 : 0 }; } },
      ICommandService: { onWillExecuteCommand: run => { before.add(run); return { dispose: () => before.delete(run) }; } } };
    window.run = async (id, ...args) => { for (const listener of before) listener({ commandId: id, args }); if (rbCommands[id]) return rbCommands[id]({ get: name => services[name] }, ...args); ran.push([id, ...args]); if (id === 'type') text += args[0].text; if (id === 'actions.find') field.focus(); if (id === 'broken') throw Error('no such thing'); };
    area.addEventListener('beforeinput', event => { event.preventDefault(); if (event.data) void run('type', { text: event.data }); });
    area.addEventListener('keydown', event => { if (event.key === 'ArrowDown') void run('cursorDown'); if (event.key === 'f' && event.ctrlKey) { event.preventDefault(); void run('actions.find', { seed: 'word' }); } });
    document.querySelector('#row').addEventListener('click', () => { void run('setContext', 'x', 1); void run('editor.action.joinLines', {}); void run('inner.step'); area.focus(); });
    document.querySelector('#menu').addEventListener('click', () => void run('not.recorded'));
    field.addEventListener('keydown', event => { if (event.key === 'Enter') ran.push(['entered', field.value]); });
    window.macros = made.connectMacros({ root, dialogs: { root, closeDialog: undefined, menu() {} }, run, say: (severity, message) => said.push([severity, message]), menu: (point, label, entries) => made.showRecordedMenu(root, point, label, entries), sign: shown => sign.push(shown), read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value) });
  }, saved);
  return { page, command: name => page.evaluate(name => void run(`rocketbrain.desktop.macro.${name}`), name), kept: () => page.evaluate(() => JSON.parse(store.get('rocketbrain.workbench.macros.v1'))), keys: () => page.evaluate(() => [keys['rocketbrain.macro.state'], keys['rocketbrain.macro.saved'], keys['rocketbrain.macro.last']]),
    list: name => page.getByRole('listbox', { name }).getByRole('option').allTextContents(), shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('typed text, names and what is kept', async () => {
  const module_ = { exports: {} }; new Function('module', 'exports', await build({ format: 'cjs', platform: 'node' }))(module_, module_.exports);
  const { addTyped, stepText, readMacros, macroCommand } = module_.exports, steps = [];
  // A Korean syllable is typed letter by letter, each time in the place of its earlier shape.
  for (const [text, replaced] of [['a', 0], ['ㅎ', 0], ['하', 1], ['한', 1], ['그', 0], ['글', 1]]) addTyped(steps, text, replaced);
  assert.deepEqual(steps, [{ text: 'a한글' }]); addTyped(steps, '', 3); assert.deepEqual(steps, []);
  const title = command => command === 'cursorDown' ? 'Down' : undefined;
  assert.deepEqual([{ command: 'cursorDown' }, { command: 'x.y' }, { text: 'a\n\tb' }, { key: 'Enter', ctrl: true }].map(step => stepText(step, title)), ['Action: Down', 'Action: x.y', 'Type: a↵⇥b', 'Key: Ctrl+Enter']);
  assert.deepEqual(readMacros('{"saved":[{"name":"a","steps":[{"command":"x","args":1},{"text":""},7]},{"name":"a","steps":[]},{"name":" "},3],"last":[{"text":"b"}]}'), { saved: [{ name: 'a', steps: [{ command: 'x', args: 1 }] }], last: [{ text: 'b' }] });
  assert.deepEqual([readMacros('{'), readMacros(null), readMacros('null')], [{ saved: [] }, { saved: [] }, { saved: [] }]);
  assert.notEqual(macroCommand('a b'), macroCommand('a_20_b')); assert.match(macroCommand('두 줄'), /^rocketbrain\.desktop\.macro\.saved\.[A-Za-z0-9_-]+$/u);
});

test('a macro is recorded from keys, typing, menus and fields, and played back', options, async t => {
  const { page, command, kept, keys, list, shot } = await open(t); assert.deepEqual(await keys(), ['idle', 0, false]);
  await page.locator('.inputarea').focus(); await command('record'); assert.deepEqual(await keys(), ['recording', 0, false]); assert.deepEqual(await page.evaluate(() => sign), [true]);
  await page.keyboard.press('ArrowDown'); await page.keyboard.type('hi'); await page.locator('#menu').click(); await page.locator('#row').click(); await page.keyboard.press('Control+f'); await page.keyboard.type('abc'); await page.keyboard.press('Backspace'); await page.keyboard.press('Enter');
  await command('record'); assert.deepEqual(await keys(), ['idle', 0, false], 'nothing is kept before the name is given'); await page.getByRole('dialog', { name: 'Enter Macro Name' }).waitFor(); await shot('macro-name');
  await page.keyboard.type('hop'); await page.keyboard.press('Enter'); assert.deepEqual(await keys(), ['idle', 1, true]);
  const steps = [{ command: 'cursorDown' }, { text: 'hi' }, { command: 'editor.action.joinLines' }, { command: 'actions.find', args: { seed: 'word' } }, { text: 'abc' }, { key: 'Backspace', code: 'Backspace', keyCode: 8 }, { key: 'Enter', code: 'Enter', keyCode: 13 }];
  assert.deepEqual(await kept(), { saved: [{ name: 'hop', steps }], last: steps });
  // Played back, it does the same again, in the field as well.
  await page.evaluate(() => { ran.length = 0; text = ''; document.querySelector('#field').value = ''; document.querySelector('.inputarea').focus(); }); await command('playLast'); await page.waitForFunction(() => ran.at(-1)?.[0] === 'entered');
  assert.deepEqual(await page.evaluate(() => ran), [['cursorDown'], ['type', { text: 'h' }], ['type', { text: 'i' }], ['editor.action.joinLines'], ['actions.find', { seed: 'word' }], ['entered', 'ab']]);
  // A saved macro is an action with its name, and stands in the list.
  assert.equal(await page.evaluate(() => made.MenuRegistry.getCommand('rocketbrain.desktop.macro.saved.hop').title), 'hop');
  await page.evaluate(() => { ran.length = 0; document.querySelector('.inputarea').focus(); }); await command('play'); await shot('macro-play'); await page.getByRole('menuitem', { name: 'hop' }).click(); await page.waitForFunction(() => ran.at(-1)?.[0] === 'entered');
  // Without a name it is only the last one. Nothing recorded asks nothing.
  await page.locator('.inputarea').focus(); await command('record'); await command('record'); assert.equal(await page.getByRole('dialog').count(), 0);
  await command('record'); await page.keyboard.type('x'); await command('record'); await page.keyboard.press('Enter'); const now = await kept(); assert.deepEqual([now.last, now.saved.length], [[{ text: 'x' }], 1]);
  // The name of another macro is asked about.
  await page.locator('.inputarea').focus(); await command('record'); await page.keyboard.type('y'); await command('record'); await page.keyboard.type('hop'); await page.keyboard.press('Enter'); await page.getByRole('button', { name: 'Replace' }).click(); assert.deepEqual((await kept()).saved, [{ name: 'hop', steps: [{ text: 'y' }] }]);
  await command('edit'); assert.deepEqual(await list('Macros'), ['hop']);
});

test('Edit Macros renames and removes macros and steps, and a broken macro says so', options, async t => {
  const saved = JSON.stringify({ saved: [{ name: 'one', steps: [{ command: 'cursorDown' }, { text: 'a' }, { command: 'cursorDown' }] }, { name: 'two', steps: [{ command: 'broken' }, { text: 'b' }] }, { name: 'three', steps: [{ text: 'c' }] }] });
  const { page, command, kept, list, shot } = await open(t, saved); await command('edit'); await shot('macro-edit');
  assert.deepEqual([await list('Macros'), await list('Steps of the macro')], [['one', 'two', 'three'], ['Action: cursorDown', 'Type: a', 'Action: cursorDown']]);
  const remove = page.getByRole('button', { name: 'Remove' }); await page.getByRole('option', { name: 'Type: a' }).click(); await remove.nth(1).click(); assert.deepEqual(await list('Steps of the macro'), ['Action: cursorDown', 'Action: cursorDown']);
  await page.getByRole('option', { name: 'three' }).click(); await remove.first().click(); assert.deepEqual(await list('Macros'), ['one', 'two']);
  // F2 changes the name in its row. A name that is taken stays in the field.
  await page.keyboard.press('F2'); await page.keyboard.type('one'); await page.keyboard.press('Enter'); assert.match(await page.locator('.rb-dialog').textContent(), /already a macro 'one'/u); await page.keyboard.press('Control+a'); await page.keyboard.type('last'); await page.keyboard.press('Enter');
  assert.deepEqual(await list('Macros'), ['one', 'last']); await page.getByRole('button', { name: 'OK' }).click();
  assert.deepEqual((await kept()).saved.map(macro => [macro.name, macro.steps.length]), [['one', 2], ['last', 2]]);
  await page.evaluate(() => run('rocketbrain.desktop.macro.saved.last')); assert.deepEqual(await page.evaluate(() => [said, text]), [[[3, 'The macro stopped: no such thing']], '']);
  assert.equal(await page.evaluate(() => rbCommands['rocketbrain.desktop.macro.saved.three']), undefined); await page.evaluate(() => macros.dispose()); assert.deepEqual(await page.evaluate(() => Object.keys(rbCommands)), []);
});
