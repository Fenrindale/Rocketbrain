'use strict';

// The question before the IDE ends (desktop/workbench/rocketbrainExitQuestion.ts, desktop/exit-question.cjs, docs/desktop-04970-exit-question.md).
// Its words, buttons and check box are those of DataGrip 2026.3. With a checkout of the pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE the
// patched places are read as well.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const exitPatch = require('../desktop/exit-question.cjs');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const colors = { foreground: '#dfe1e5', 'widget-border': '#43454a', 'editorWidget-background': '#2b2d30', 'input-background': '#1e1f22', 'button-background': '#3574f0', 'button-foreground': '#fff', focusBorder: '#3574f0', 'checkbox-border': '#6f737a' };
const CLOSE = 1, QUIT = 2, RELOAD = 3, LOAD = 4;

async function open(t, state = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px "Segoe UI"}</style><div class="monaco-workbench rb-workbench" style="height:700px"><button id="before">before</button></div>`);
  await page.addScriptTag({ content: (await esbuild.build({ entryPoints: [path.join(workbench, 'rocketbrainExitQuestion.ts')], bundle: true, write: false, format: 'iife', globalName: 'made', logLevel: 'silent' })).outputFiles[0].text });
  await page.evaluate(state => {
    window.done = []; window.state = { asks: true, project: true, busy: false, programs: [], kept: {}, windows: 1, ...state };
    window.connect = (id, own) => { const commands = {}; const question = made.connectExitQuestion({ root: document.querySelector('.monaco-workbench'), id, asks: () => own.asks, dontAsk: async () => { if (own.locked) throw Error('Settings cannot be written.'); own.asks = false; done.push('never'); },
      hasProject: () => own.project, isBusy: () => own.busy, programs: () => own.programs, read: key => own.kept[key] ?? null, write: (key, value) => { own.kept[key] = value; },
      opensBeside: () => own.beside === true, openFolders: async () => own.folders ?? [], windowCount: async () => { if (own.windows === 'broken') throw Error('no answer'); return own.windows; }, bringToFront: async () => { done.push('front'); }, quit: async () => { done.push('quit'); }, command: (name, run) => { commands[name] = run; } });
      return { ...question, exit: () => commands['rocketbrain.desktop.exit'](), endPrograms: () => commands['rocketbrain.desktop.endPrograms']() }; };
    window.own = connect(1, window.state); document.querySelector('#before').focus();
    // The answer to Code OSS: 'none' when nothing is asked, else whether the window stays.
    window.end = reason => { window.answer = 'waiting'; const asked = made.askBeforeShutdown(reason); if (!asked) window.answer = 'none'; else void asked.then(stays => { window.answer = stays ? 'stays' : 'ends'; }); };
  }, state);
  const settled = () => page.evaluate(() => new Promise(resolve => setTimeout(() => resolve(window.answer), 30)));
  const seen = () => page.evaluate(() => { const box = [...document.querySelectorAll('.rb-dialog')].at(-1); return box && { title: box.querySelector('.rb-dialog-title').textContent, text: box.querySelector('.rb-gitd-text').textContent, role: box.getAttribute('role'),
    buttons: [...box.querySelectorAll('.rb-dialog-actions button')].map(item => item.textContent), boxes: [...box.querySelectorAll('label')].map(item => item.textContent), focused: document.activeElement?.textContent }; });
  return { page, settled, seen, end: async reason => { await page.evaluate(reason => end(reason), reason); return settled(); }, set: values => page.evaluate(values => { Object.assign(state, values); }, values), done: () => page.evaluate(() => done.splice(0)), count: () => page.locator('.rb-dialog').count() };
}
const confirm = { title: 'Confirm Exit', text: 'Are you sure you want to exit?', role: 'alertdialog', buttons: ['Exit', 'Cancel'], boxes: ["Don't ask again"], focused: 'Exit' };

test('closing the last window asks, Enter exits and Escape stays', options, async t => {
  const exit = await open(t); assert.equal(await exit.end(CLOSE), 'waiting'); assert.deepEqual(await exit.seen(), confirm);
  if (process.env.RB_PD_SHOTS) await exit.page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'exit.png') });
  await exit.page.keyboard.press('Escape'); assert.equal(await exit.settled(), 'stays'); assert.equal(await exit.count(), 0); assert.equal(await exit.page.evaluate(() => document.activeElement.id), 'before');
  await exit.end(CLOSE); await exit.page.getByText('Cancel', { exact: true }).click(); assert.equal(await exit.settled(), 'stays');
  await exit.end(CLOSE); await exit.page.keyboard.press('Enter'); assert.equal(await exit.settled(), 'ends'); assert.deepEqual(await exit.done(), [], 'nobody ticked the box');
});

test('the check box turns the question off, with Exit only', options, async t => {
  const exit = await open(t); await exit.end(CLOSE); await exit.page.getByText("Don't ask again").click(); await exit.page.keyboard.press('Escape'); assert.equal(await exit.settled(), 'stays'); assert.deepEqual(await exit.done(), []);
  await exit.end(CLOSE); await exit.page.getByText("Don't ask again").click(); await exit.page.keyboard.press('Enter'); assert.equal(await exit.settled(), 'ends'); assert.deepEqual(await exit.done(), ['never']);
  assert.equal(await exit.end(CLOSE), 'none', 'the window ends at once from now on');
});

test('while a statement or a task runs the words are others, and it is asked with the setting off as well', options, async t => {
  const busy = { ...confirm, text: 'Background tasks are running. Are you sure you want to stop them and exit?', boxes: [] };
  const exit = await open(t, { busy: true }); await exit.end(CLOSE); assert.deepEqual(await exit.seen(), busy); if (process.env.RB_PD_SHOTS) await exit.page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'exit-busy.png') });
  await exit.page.keyboard.press('Enter'); assert.equal(await exit.settled(), 'ends'); assert.deepEqual(await exit.done(), []);
  await exit.set({ asks: false }); await exit.end(CLOSE); assert.deepEqual(await exit.seen(), busy); await exit.page.keyboard.press('Escape'); assert.equal(await exit.settled(), 'stays');
});

test('one of several windows, a restart and another project ask nothing, and neither does a window without a project', options, async t => {
  const exit = await open(t, { windows: 2 }); assert.equal(await exit.end(CLOSE), 'ends'); await exit.set({ busy: true }); assert.equal(await exit.end(CLOSE), 'ends');
  await exit.set({ windows: 1, busy: false }); for (const reason of [QUIT, RELOAD, LOAD]) assert.equal(await exit.end(reason), 'none', String(reason));
  await exit.set({ project: false }); assert.equal(await exit.end(CLOSE), 'none'); assert.equal(await exit.count(), 0);
  await exit.set({ project: true, windows: 'broken' }); assert.equal(await exit.end(CLOSE), 'ends', 'a question that fails does not hold the window');
  await exit.page.evaluate(() => own.dispose()); assert.equal(await exit.end(CLOSE), 'none');
});

test('each running program is asked about before the window ends', options, async t => {
  const process = name => ({ title: `Process '${name}' Is Running`, text: `Do you want to terminate the process '${name}'?`, role: 'alertdialog', buttons: ['Terminate', 'Cancel'], boxes: ["Don't ask again"], focused: 'Terminate' });
  const exit = await open(t, { programs: ['Shop', 'Store', 'Till'] }); await exit.end(CLOSE); assert.deepEqual(await exit.seen(), confirm); await exit.page.keyboard.press('Enter'); await exit.settled(); assert.deepEqual(await exit.seen(), process('Shop'));
  if (globalThis.process.env.RB_PD_SHOTS) await exit.page.screenshot({ path: path.join(globalThis.process.env.RB_PD_SHOTS, 'exit-program.png') });
  // The second one ends by itself in the meantime.
  await exit.set({ programs: ['Shop', 'Till'] }); await exit.page.keyboard.press('Enter'); await exit.settled(); assert.deepEqual(await exit.seen(), process('Till')); await exit.page.keyboard.press('Escape'); assert.equal(await exit.settled(), 'stays', 'one Cancel keeps all of them');
  for (const reason of [QUIT, LOAD]) { await exit.end(reason); assert.deepEqual(await exit.seen(), process('Shop')); await exit.page.keyboard.press('Escape'); assert.equal(await exit.settled(), 'stays'); }
  assert.equal(await exit.end(RELOAD), 'none'); await exit.set({ windows: 2 }); await exit.end(CLOSE); assert.deepEqual(await exit.seen(), process('Shop'), 'a program ends with the window of its project');
  await exit.page.getByText("Don't ask again").click(); await exit.page.keyboard.press('Enter'); assert.equal(await exit.settled(), 'ends'); assert.equal(await exit.end(QUIT), 'none', 'programs end without a word from now on');
  // The tabs of the Run window have the same answer, and keep their own beside it.
  const { exitProgramsKey } = await exit.page.evaluate(() => ({ exitProgramsKey: made.exitProgramsKey })), keys = fs.readFileSync(path.join(workbench, 'rocketbrainDebugConnect.ts'), 'utf8'); assert.ok(keys.includes(`debugAskStorageKey = '${exitProgramsKey}'`));
  assert.deepEqual(await exit.page.evaluate(key => state.kept[key], exitProgramsKey), '{"terminate":false}'); await exit.set({ kept: { [exitProgramsKey]: '{"parallel":false}' } }); await exit.end(QUIT); await exit.page.getByText("Don't ask again").click(); await exit.page.keyboard.press('Enter'); await exit.settled();
  assert.deepEqual(await exit.page.evaluate(key => state.kept[key], exitProgramsKey), '{"parallel":false,"terminate":false}');
});

test('the programs are asked about before another project or an update is prepared, and only once', options, async t => {
  const exit = await open(t, { programs: ['Shop', 'Till'] }), { page } = exit, ask = async what => { await page.evaluate(what => { window.before = 'waiting'; const asked = what === 'update' ? own.endPrograms() : made.askBeforeOpening('file:///d%3A/work/till', what); if (!asked) window.before = 'none'; else void asked.then(answer => { window.before = answer; }); }, what); await exit.settled(); }, told = async () => { await exit.settled(); return page.evaluate(() => before); };
  await ask({ forceNewWindow: false }); assert.equal((await exit.seen()).title, "Process 'Shop' Is Running"); await page.keyboard.press('Enter'); await exit.settled(); await page.keyboard.press('Escape'); assert.equal(await told(), true, 'the window stays');
  await exit.end(LOAD); assert.equal((await exit.seen()).title, "Process 'Shop' Is Running", 'after Cancel it is asked again'); await page.keyboard.press('Escape'); await exit.settled();
  await ask({}); await page.keyboard.press('Enter'); await exit.settled(); await page.keyboard.press('Enter'); assert.equal(await told(), false); assert.equal(await exit.end(LOAD), 'ends'); assert.equal(await exit.count(), 0, 'what was answered is not asked twice');
  await exit.set({ programs: ['Shop', 'Mill'] }); await exit.end(QUIT); assert.equal((await exit.seen()).title, "Process 'Mill' Is Running", 'another one is'); await page.keyboard.press('Escape'); await exit.settled(); await exit.set({ programs: ['Shop'] });
  await ask('update'); await page.keyboard.press('Escape'); assert.equal(await told(), false); await ask('update'); await page.keyboard.press('Enter'); assert.equal(await told(), true); assert.equal(await exit.end(QUIT), 'ends');
  // A window of its own ends nothing here.
  await ask({ forceNewWindow: true }); assert.equal(await told(), 'none'); await exit.set({ beside: true }); await ask({}); assert.equal(await told(), 'none'); await ask({ forceReuseWindow: true }); assert.equal((await exit.seen()).title, "Process 'Shop' Is Running"); await page.keyboard.press('Escape'); await exit.set({ beside: false, programs: [] }); await ask({}); assert.equal(await told(), 'none');
  // Nor does a folder that has a window already: that one only comes forward.
  await exit.set({ programs: ['Shop'], folders: ['file:///d%3A/Work/Till/'] }); await ask({}); assert.equal(await told(), false); assert.equal(await exit.count(), 0);
});

test('File > Exit asks once and ends all windows, also when Alt+F4 comes in between', options, async t => {
  const exit = await open(t); await exit.page.evaluate(() => { void own.exit(); void own.exit(); }); await exit.settled(); assert.equal(await exit.count(), 1); assert.deepEqual(await exit.seen(), confirm);
  await exit.end(CLOSE); assert.equal(await exit.count(), 1); await exit.page.keyboard.press('Escape'); assert.equal(await exit.settled(), 'stays'); assert.deepEqual(await exit.done(), []);
  await exit.page.evaluate(() => { void own.exit(); }); await exit.settled(); await exit.page.keyboard.press('Enter'); await exit.settled(); assert.deepEqual(await exit.done(), ['quit']);
  await exit.set({ asks: false }); await exit.page.evaluate(() => own.exit()); assert.equal(await exit.count(), 0); assert.deepEqual(await exit.done(), ['quit']);
});

test('settings that cannot be written do not end a program without its question', options, async t => {
  const exit = await open(t, { locked: true, programs: ['Shop'] }); await exit.end(CLOSE); await exit.page.getByText("Don't ask again").click(); await exit.page.keyboard.press('Enter'); await exit.settled();
  assert.equal((await exit.seen()).title, "Process 'Shop' Is Running"); await exit.page.keyboard.press('Escape'); assert.equal(await exit.settled(), 'stays');
  await exit.set({ programs: [] }); await exit.end(CLOSE); assert.deepEqual(await exit.seen(), confirm, 'the setting is still on'); await exit.page.getByText("Don't ask again").click(); await exit.page.keyboard.press('Enter'); assert.equal(await exit.settled(), 'ends');
});

test('Exit on the screen without a project asks for the project of another window', options, async t => {
  const exit = await open(t, { project: false, windows: 2 }); await exit.page.evaluate(() => { window.second = { ...state, project: true }; connect(2, second); void own.exit(); });
  await exit.page.waitForSelector('.rb-dialog'); assert.deepEqual(await exit.seen(), confirm); await exit.page.keyboard.press('Escape'); assert.deepEqual(await exit.done(), []);
  await exit.page.evaluate(() => { second.project = false; void own.exit(); }); await exit.page.waitForFunction(() => done.length); assert.deepEqual(await exit.done(), ['quit']); assert.equal(await exit.count(), 0);
  // It may be busy opening its project.
  await exit.set({ windows: 3 }); await exit.page.evaluate(() => { void own.exit(); }); await exit.page.waitForSelector('.rb-dialog', { timeout: 2000 }); assert.deepEqual(await exit.seen(), confirm);
});

test('Exit names what runs in another window', options, async t => {
  const exit = await open(t, { windows: 3 }); await exit.page.evaluate(() => { window.second = { ...state }; window.third = { ...state, busy: true }; connect(2, second); connect(3, third); void own.exit(); });
  await exit.page.waitForSelector('.rb-dialog'); assert.match((await exit.seen()).text, /^Background tasks are running/); await exit.page.keyboard.press('Escape');
  await exit.page.evaluate(() => { third.busy = false; void own.exit(); }); await exit.page.waitForSelector('.rb-dialog'); assert.deepEqual(await exit.seen(), confirm); await exit.page.keyboard.press('Escape');
  // A window that does not answer is not waited for.
  await exit.set({ windows: 5 }); await exit.page.evaluate(() => { void own.exit(); }); await exit.page.waitForSelector('.rb-dialog', { timeout: 2000 }); assert.deepEqual(await exit.seen(), confirm);
});

test('a window that was open stays as it was when the answer is Cancel', options, async t => {
  const exit = await open(t); await exit.page.evaluate(() => { const under = document.createElement('div'); under.className = 'rb-dialog-backdrop'; under.innerHTML = '<div class="rb-dialog" aria-modal="true"><input id="typed"></div>'; document.querySelector('.monaco-workbench').append(under); document.querySelector('#typed').focus(); });
  await exit.page.keyboard.type('orders'); await exit.end(CLOSE); assert.equal((await exit.seen()).title, 'Confirm Exit'); await exit.page.keyboard.press('Escape'); assert.equal(await exit.settled(), 'stays'); await exit.page.keyboard.type('_2');
  assert.equal(await exit.page.locator('#typed').inputValue(), 'orders_2');
});

test('the window of the workbench connects the question to Exit, the setting and what runs', async () => {
  const events = [], values = new Map([['window.confirmBeforeClose', 'keyboardOnly']]);
  const configurationService = { keys: () => ({ default: [] }), inspect: () => ({}), getValue: key => values.get(key), async updateValue(key, value, target) { events.push([key, value, target]); values.set(key, value); } };
  const nativeHostService = { windowId: 1, async getWindows() { return []; }, async getWindowCount() { return 1; }, async focusWindow() {}, async quit() { events.push('quit'); } };
  const made = createWorkbench('datagrip', false, 0, [], { configurationService, nativeHostService }), wait = () => new Promise(resolve => setImmediate(resolve)); made.root.ownerDocument.hasFocus = () => true; made.root.ownerDocument.defaultView.HTMLInputElement = class {};
  const all = element => element.children.flatMap(child => [child, ...all(child)]), dialog = () => all(made.root).find(item => item.attributes?.get('aria-label') === 'Confirm Exit'), text = () => all(dialog()).map(item => item.textContent).filter(Boolean);
  assert.ok(made.menuRegistry.getMenuItems('file').some(item => item.command?.id === 'rocketbrain.desktop.exit' && item.command.title === 'Exit'));
  let running = made.commands.executeCommand('rocketbrain.desktop.exit'); await wait(); assert.ok(text().includes('Are you sure you want to exit?'));
  all(dialog()).find(item => item.tag === 'button' && item.textContent === 'Cancel').click(); await running; assert.deepEqual(events, []);
  made.updateContext('rocketbrain.sqlRunning', true); running = made.commands.executeCommand('rocketbrain.desktop.exit'); await wait(); assert.ok(text().some(item => item.startsWith('Background tasks are running.')));
  all(dialog()).find(item => item.tag === 'button' && item.textContent === 'Exit').click(); await running; assert.deepEqual(events, ['quit']);
  made.updateContext('rocketbrain.sqlRunning', false); running = made.commands.executeCommand('rocketbrain.desktop.exit'); await wait();
  all(dialog()).find(item => item.type === 'checkbox').checked = true; all(dialog()).find(item => item.tag === 'button' && item.textContent === 'Exit').click(); await running;
  assert.deepEqual(events.splice(0), ['quit', ['window.confirmBeforeClose', 'never', 2], 'quit']); await made.commands.executeCommand('rocketbrain.desktop.exit'); assert.deepEqual(events, ['quit']); assert.equal(dialog(), undefined);
});

test('Settings shows what the question about a program keeps, and asks again', async () => {
  const made = createWorkbench('intellij', false, 1, []), store = made.root.ownerDocument.defaultView.localStorage, [, exitProgramsKey] = /exitProgramsKey = '([^']+)'/.exec(fs.readFileSync(path.join(workbench, 'rocketbrainExitQuestion.ts'), 'utf8')), kept = () => JSON.parse(store.getItem(exitProgramsKey));
  const all = element => element.children.flatMap(child => [child, ...all(child)]), page = () => all(made.root.querySelector('.rb-settings-backdrop').children[0]), named = label => page().find(item => item.attributes?.get('aria-label') === label), press = text => page().find(item => item.tag === 'button' && item.textContent === text).click();
  const show = () => made.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-java' }), wait = () => new Promise(resolve => setImmediate(resolve));
  store.setItem(exitProgramsKey, '{"parallel":false,"terminate":false}'); await show(); assert.deepEqual(['Terminate process', 'Disconnect', 'Ask'].map(label => [named(label).checked, named(label).disabled]), [[true, false], [false, true], [false, false]]);
  named('Ask').checked = true; named('Ask').listeners.get('change')(); press('OK'); await wait(); assert.deepEqual(kept(), { parallel: false, terminate: true });
  await show(); assert.equal(named('Ask').checked, true); named('Terminate process').checked = true; named('Terminate process').listeners.get('change')(); press('OK'); await wait(); assert.deepEqual(kept(), { parallel: false, terminate: false });
});

test('Code OSS asks nothing of its own any more', () => {
  for (const [patch, name] of [[exitPatch.patchWindow, 'electron-browser/window'], [exitPatch.patchCommand, 'electron-browser/desktop.contribution'], [exitPatch.patchDetached, 'browser/auxiliaryWindowService'], [exitPatch.patchTerminal, 'browser/terminalService'], [exitPatch.patchOpening, 'browser/actions/workspaceCommands']]) assert.throws(() => patch('export class Another {}'), error => error.message.includes(`Unexpected original src/vs/workbench/`) && error.message.includes(name));
  assert.throws(() => exitPatch.patchText('export class Another {}', exitPatch.windowEdits), /missing or repeated/);
  assert.throws(() => exitPatch.patchInstance('export class Another {}'), /Unexpected original .*terminalInstance\.ts/);
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8'); assert.match(patcher, /\[exitWindowPath, patchExitWindow\], \[exitCommandPath, patchExitCommand\], \[exitDetachedPath, patchExitDetached\], \[exitTerminalPath, patchExitTerminal\], \[exitOpeningPath, patchExitOpening\], \[exitInstancePath, patchExitInstance\]/); assert.match(patcher, /for \(const \[file, text\] of exitPatched\) fs\.writeFileSync\(file, text\);/);
});

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, pinned = checkout && fs.existsSync(path.join(checkout, exitPatch.windowPath)) ? false : 'no checkout of the pinned Code OSS';
test('the patched window waits for the answer, and Exit of the File menu is the one that asks', { skip: pinned }, () => {
  const read = name => fs.readFileSync(path.join(checkout, name), 'utf8'), window = exitPatch.patchWindow(read(exitPatch.windowPath)), command = exitPatch.patchCommand(read(exitPatch.commandPath)), detached = exitPatch.patchDetached(read(exitPatch.detachedPath)), terminal = exitPatch.patchTerminal(read(exitPatch.terminalPath));
  assert.match(terminal, /'veto\.terminal'\)\)\);\n\t\tthis\._register\(_lifecycleService\.onShutdownVeto\(\(\) => \{ this\._isShuttingDown = false; \}\)\);\n/); esbuild.transformSync(terminal, { loader: 'ts', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } });
  for (const source of [window, command, detached]) { esbuild.transformSync(source, { loader: 'ts', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } }); assert.doesNotMatch(source, /ModifierKeyEmitter/); }
  assert.doesNotMatch(window, /confirmOnShutdown|window\.confirmBeforeClose/); assert.match(window, /import \{ askBeforeShutdown \} from '\.\.\/browser\/rocketbrainExitQuestion\.js';/);
  assert.doesNotMatch(command, /confirmOnShutdown|NativeWindow|IConfigurationService/); assert.match(command, /id: 'rocketbrain\.desktop\.exit',\n\t\t\ttitle: localize\(\{ key: 'miExit'/); assert.match(command, /async handler\(accessor: ServicesAccessor\) \{\n\t\t\tconst nativeHostService = accessor\.get\(INativeHostService\);\n\n\t\t\tnativeHostService\.quit\(\);/);
  // An element of a detached window comes from the main one, so nothing refuses to be shown there and instanceof is right.
  assert.doesNotMatch(detached, /Not allowed to create elements/); const [making] = /auxiliaryWindow\.document\.createElement = [^\n]*;/.exec(detached), auxiliaryWindow = { document: {} }, mainWindow = { document: { own: 'main', createElement(tag) { return `${this.own} ${tag}`; } } };
  new Function('auxiliaryWindow', 'mainWindow', making)(auxiliaryWindow, mainWindow); assert.equal(auxiliaryWindow.document.createElement('div'), 'main div');
  // The method of the window alone: it holds the end until the answer, and shows its progress only when the window ends.
  const method = /private onBeforeShutdown\(\{ veto, reason \}: BeforeShutdownEvent\): void \{([\s\S]*?)\n\t\}/.exec(window)[1], ran = new Function('askBeforeShutdown', 'veto', 'reason', method), shown = [], own = { progressOnBeforeShutdown: reason => shown.push(reason) };
  ran.call(own, () => undefined, () => assert.fail('nothing to wait for'), CLOSE); assert.deepEqual(shown.splice(0), [CLOSE]);
  return Promise.all([true, false].map(async stays => { let held; ran.call(own, async reason => { assert.equal(reason, CLOSE); return stays; }, (answer, id) => { held = answer; assert.equal(id, 'veto.confirmBeforeClose'); }, CLOSE); assert.equal(await held, stays); })).then(() => assert.deepEqual(shown, [CLOSE]));
});

test('a folder that is opened in this window waits for the answer about its programs, and Cancel is told to who opens it', { skip: pinned }, async () => {
  const opening = exitPatch.patchOpening(fs.readFileSync(path.join(checkout, exitPatch.openingPath), 'utf8')); esbuild.transformSync(opening, { loader: 'ts' }); assert.match(opening, /^import \{ askBeforeOpening \} from '\.\.\/rocketbrainExitQuestion\.js';$/mu);
  const [, body] = /id: 'vscode\.openFolder',\n\thandler: \(accessor[^\n]*=> (\{\n[\s\S]*?\n\t\}),\n/u.exec(opening), run = new Function('askBeforeOpening', 'ICommandService', 'URI', 'hasWorkspaceFileExtension', 'Schemas', 'accessor', 'uriComponents', 'arg', esbuild.transformSync(`function handler() ${body}`, { loader: 'ts' }).code + 'return handler();');
  const opened = [], commands = { executeCommand: async (id, [folder], options) => { opened.push([id, folder.folderUri, options.forceNewWindow]); return undefined; } }, open = (answer, arg) => run((folder, options) => { assert.deepEqual([folder, options.forceNewWindow], ['the folder', arg?.forceNewWindow]); return answer && Promise.resolve(answer === 'stays'); }, 0, { from: value => value }, () => false, { untitled: 'untitled' }, { get: () => commands }, 'the folder', arg);
  assert.equal(await open('stays', { forceNewWindow: false }), false); assert.deepEqual(opened.splice(0), []);
  for (const answer of ['ends', undefined]) { assert.equal(await open(answer, { forceNewWindow: false }), undefined); assert.deepEqual(opened.splice(0), [['_files.windowOpen', 'the folder', false]]); }
});
