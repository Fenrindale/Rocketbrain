'use strict';

// What Code | Analyze Stack Trace or Thread Dump… shows in the Run window: a tab without a program (rocketbrainStackTrace.ts, tell() of
// rocketbrainDebugWindow.ts), from the command of the menu to the source of a frame.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { connectBundle, openDebugWindows } = require('./helpers/debug-window-page');

const runtime = browserRuntime(), browser = { skip: runtime.skip };
const TRACE = 'java.lang.IllegalStateException: closed\n\tat demo.box.Box.open(Box.java:12)\n\tat java.base/java.util.ArrayList.forEach(ArrayList.java:1596)\n\tat demo.Main.main(Main.java:5)';
const thread = (name, wants, has) => `"${name}" #${name.length} prio=5 tid=0x1 nid=0x2 waiting for monitor entry [0x3]\n   java.lang.Thread.State: BLOCKED (on object monitor)\n\tat demo.box.Box.${name}(Box.java:${name.length})\n\t- waiting to lock <0x${wants}> (a demo.box.Box)\n\t- locked <0x${has}> (a demo.box.Box)`;
const DUMP = ['"main" #1 prio=5 tid=0x1 nid=0x2 runnable [0x3]\n   java.lang.Thread.State: RUNNABLE\n\tat demo.Main.main(Main.java:5)', thread('lift', 'a', 'b'), thread('open', 'b', 'a')].join('\n\n');

const withWindow = async run => {
  const own = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await own.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); const { calls } = await openDebugWindows(page, { kind: 'run', width: 1303, height: 700 });
    await page.addScriptTag({ content: await connectBundle() });
    // The windows of the connection stand in the page in place of the ones the helper made.
    await page.evaluate(() => {
      const quiet = target => new Proxy(target, { get: (object, key) => key in object ? object[key] : () => ({ dispose() { } }) }), given = { IDebugService: quiet(maker.debug), ICodeEditorService: quiet({ listCodeEditors: () => [] }), IClipboardService: { readText: async () => window.copied }, IEditorService: { openEditor: async input => outside('editor', input) } };
      windows.dispose(); document.querySelector('.pane-body').replaceChildren();
      window.connected = connecting.connectDebug({ root: host.root, dialogs: host, run: async (command, ...args) => { await outside(command, ...args); return window.answers?.[command]; }, menu: host.menu, closeMenu() { }, prompt: (severity, text) => { void outside('prompt', severity, text); }, copy() { }, mode: () => 'java',
        show: (kind, focus) => { void outside('show', kind, !!focus); }, pane: () => document.querySelector('.pane'), changed() { }, setting: () => undefined, change() { }, read: () => null, write() { } });
      rbCommands['rocketbrain.desktop.debug.connect']({ get: id => given[id] ?? quiet({}) }); connected.update('run', document.querySelector('.rb-tool-header-options'), true);
      window.analyze = async text => { window.copied = text; const done = rbCommands['rocketbrain.desktop.debug.stackTrace'](); while (!document.querySelector('.rb-dialog-primary')) await new Promise(resolve => setTimeout(resolve, 5)); document.querySelector('.rb-dialog-primary').click(); await done; };
    });
    const texts = selector => page.$$eval(selector, items => items.map(item => item.textContent)), settle = () => page.waitForTimeout(60);
    await run({ page, calls, texts, settle, analyze: async text => { await page.evaluate(text => analyze(text), text); await settle(); } });
    if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `stack-trace-window-${Date.now()}.png`) }); assert.deepEqual(errors, []);
  } finally { await own.close(); }
};
const buttons = page => page.$$eval('.rb-dbg-bar .rb-dbg-button', items => Object.fromEntries(items.map(item => [item.getAttribute('aria-label'), !item.disabled])));

test('a stack trace has a tab of its own in the Run window, with its links and without a program', browser, () => withWindow(async ({ page, calls, texts, settle, analyze }) => {
  await analyze(TRACE); assert.deepEqual([await texts('.rb-terminal-tab-label'), await texts('.rb-dbg-line')], [['Stack Trace'], ['java.lang.IllegalStateExceptionCreate breakpoint: closed', ...TRACE.split('\n').slice(1), '']]);
  assert.deepEqual([await texts('.rb-dbg-link[data-kind=frame]'), await texts('.rb-dbg-library')], [['Box.java:12', 'ArrayList.java:1596', 'Main.java:5'], ['ArrayList.java:1596']]); assert.deepEqual(calls.filter(call => call[0] === 'show'), [['show', 'run', true]]);
  const { Rerun, Stop, 'Dump Threads': shot, Exit } = await buttons(page); assert.deepEqual([Rerun, Stop, shot, Exit], [false, false, false, false]); assert.equal(await page.$eval('.rb-dbg-err', item => item.textContent), 'java.lang.IllegalStateExceptionCreate breakpoint: closed');
  await page.click('.rb-dbg-bar [aria-label=More]'); assert.equal(await page.$eval('.rb-tool-window-context-menu [role^=menuitem]', item => item.getAttribute('aria-disabled') ?? String(item.disabled)), 'true'); await page.keyboard.press('Escape');
  // Ctrl+F5 has nothing to run again, and nothing here touches the debugger.
  await page.evaluate(() => rbCommands['rocketbrain.desktop.debug.rerun']()); await settle(); assert.deepEqual(calls.filter(([name]) => /rerun|stop|focus|rocketbrain\/|prompt/iu.test(name)), []);
  await page.click('.rb-terminal-tab-close'); await settle(); assert.deepEqual([await texts('.rb-terminal-tab-label'), await texts('.rb-dbg-nothing')], [[], ['Nothing has run yet']]);
}));

test('a long trace folds in this tab as in the console of a program', browser, () => withWindow(async ({ page, texts, settle, analyze }) => {
  const frames = Array.from({ length: 11 }, (_, index) => `\tat demo.box.Box.step${index}(Box.java:${index + 1})`), thread = '\tat java.base/java.lang.Thread.run(Thread.java:1474)', seen = () => page.$$eval('.rb-dbg-line', items => items.filter(item => item.offsetParent).map(item => item.textContent.trim()));
  await analyze(['java.lang.IllegalStateException: closed', ...frames, 'Caused by: java.io.IOException: gone', '\tat demo.Main.main(Main.java:5)', thread].join('\n'));
  assert.deepEqual((await seen()).slice(1), [...frames.slice(0, 8).map(line => line.trim()), '<3 folded frames>', 'Caused by: java.io.IOExceptionCreate breakpoint: gone', 'at demo.Main.main(Main.java:5) <1 internal line>', '']);
  await page.click('.rb-dbg-folded:has-text("3 folded")'); await settle(); assert.deepEqual((await seen()).slice(9, 12), frames.slice(8).map(line => line.trim())); assert.equal((await texts('.rb-dbg-link[data-kind=frame]')).length, 13);
}));

test('programs and texts keep their tabs apart', browser, () => withWindow(async ({ page, texts, settle, analyze }) => {
  await analyze(TRACE); await page.evaluate(() => { window.program = maker.start('Main', { run: true }); }); await settle(); assert.deepEqual(await texts('.rb-terminal-tab-label'), ['Stack Trace', 'Main']);
  await analyze(TRACE); assert.deepEqual(await texts('.rb-terminal-tab-label'), ['Stack Trace', 'Main', 'Stack Trace']);
  // The program that ended gives its tab to the next one, the texts do not.
  await page.evaluate(() => { program.end(); maker.start('Other', { run: true }); }); await settle(); assert.deepEqual(await texts('.rb-terminal-tab-label'), ['Stack Trace', 'Other', 'Stack Trace']);
  assert.deepEqual(await page.evaluate(() => connected.running().map(item => item.name)), ['Other']);
}));

test('a thread dump shows its threads, those that wait for each other first', browser, () => withWindow(async ({ page, calls, texts, settle, analyze }) => {
  await analyze(DUMP); assert.deepEqual([await texts('.rb-terminal-tab-label'), await texts('.rb-dbg-frame')], [['Thread Dump'], ['lift (waiting for monitor entry)', 'open (waiting for monitor entry)', 'main (runnable)']]);
  assert.deepEqual([await texts('.rb-dbg-dump-text .rb-dbg-line'), await page.isVisible('.rb-dbg-tabs')], [thread('lift', 'a', 'b').split('\n'), false]);
  await page.click('.rb-dbg-frame:has-text("main")'); await page.click('.rb-dbg-dump-text .rb-dbg-link'); await settle(); assert.deepEqual(calls.filter(([name]) => name.startsWith('rocketbrain.java.stackTrace')), [['rocketbrain.java.stackTrace.places', { type: 'demo.Main', file: 'Main.java' }]]);
}));

test('a frame opens its source; of several files the reader chooses one, and none is told', browser, () => withWindow(async ({ page, calls, texts, settle, analyze }) => {
  await analyze(TRACE); const place = (where, more) => ({ uri: `file:///shop/${where}`, label: 'Box', detail: '(demo.box)', where, isLibrary: false, ...more }), opened = () => calls.splice(0).filter(([name]) => name === 'editor' || name === 'prompt');
  const answer = rows => page.evaluate(rows => { window.answers = { 'rocketbrain.java.stackTrace.places': rows }; }, rows), press = async () => { await page.click('.rb-dbg-link >> text=Box.java:12'); await settle(); }; opened();
  await answer([place('a/Box.java')]); await press(); const [[, input]] = opened(); assert.deepEqual([input.resource.path, input.options.selection], ['file:///shop/a/Box.java', { startLineNumber: 12, startColumn: 1 }]);
  await answer([place('a/Box.java'), place('b/Box.java'), place('box.jar', { isLibrary: true })]); await press(); assert.deepEqual(opened(), []);
  assert.deepEqual([await texts('.rb-vision-choose-title'), await texts('.rb-vision-choose-row')], [['Choose Target File'], ['Box(demo.box)a/Box.java', 'Box(demo.box)b/Box.java', 'Box(demo.box)box.jar']]);
  // The list hangs below the link.
  const [link, list] = await page.evaluate(() => ['.rb-dbg-link', '.rb-vision-choose'].map(name => { const { left, bottom, top } = document.querySelector(name === '.rb-dbg-link' ? '.rb-dbg-link[data-kind=frame]' : name).getBoundingClientRect(); return { left, bottom, top }; })); assert.deepEqual([Math.round(list.left), Math.round(list.top)], [Math.round(link.left), Math.round(link.bottom)]);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await settle(); assert.deepEqual(opened().map(([, input]) => input.resource.path), ['file:///shop/b/Box.java']);
  await press(); await page.keyboard.press('Escape'); await settle(); assert.deepEqual(opened(), []);
  await answer([]); await press(); assert.deepEqual(opened(), [['prompt', 1, 'No source of demo.box.Box was found in the project or its libraries.']]);
}));

test('Normalize answers at once for a long dump, and Ctrl+Z brings the text back', browser, () => withWindow(async ({ page }) => {
  const frames = count => Array.from({ length: count }, (_, index) => `\tat demo.box.Box.step${index}(Box.java:${index + 1})`).join('\n'), value = () => page.$eval('.rb-dialog textarea', area => area.value);
  for (const count of [40, 4000]) {
    const flat = `java.lang.IllegalStateException: closed\n${frames(count)}`, given = flat.replaceAll('\n\t', ' '); await page.evaluate(text => { window.copied = text; void rbCommands['rocketbrain.desktop.debug.stackTrace'](); }, given); await page.waitForSelector('.rb-dialog textarea'); assert.equal(await value(), given);
    await page.click('.rb-dialog textarea'); await page.keyboard.press('Control+End'); await page.keyboard.type(' '); const typed = await value();
    const took = await page.evaluate(() => { const button = [...document.querySelectorAll('.rb-dialog button')].find(item => item.textContent === 'Normalize'), since = performance.now(); button.click(); return performance.now() - since; }); assert.ok(took < 1500, `${count}: ${took}`);
    assert.equal((await value()).trimEnd(), flat); assert.equal(await page.$eval('.rb-dialog textarea', area => area.selectionStart), 0);
    await page.keyboard.press('Control+z'); assert.equal(await value(), typed); await page.keyboard.press('Control+y'); assert.equal((await value()).trimEnd(), flat); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+Shift+z'); assert.equal((await value()).trimEnd(), flat);
    // What is typed behind it can be taken back as well.
    await page.keyboard.press('Control+Home'); await page.keyboard.type('x'); assert.equal((await value()).trimEnd(), `x${flat}`); await page.keyboard.press('Control+z'); assert.equal((await value()).trimEnd(), flat); await page.keyboard.press('Control+z'); assert.equal(await value(), typed);
    // Nothing older is put into this text.
    if (count > 300) { await page.keyboard.press('Control+z'); assert.equal(await value(), typed); } await page.keyboard.press('Escape'); await page.waitForSelector('.rb-dialog textarea', { state: 'detached' });
  }
}));
