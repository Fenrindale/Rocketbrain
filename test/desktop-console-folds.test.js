'use strict';

// Folded lines in the console of a program (desktop/workbench/rocketbrainDebugConsole.ts), on a page of its own.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 60000 };
const workbench = path.join(__dirname, '..', 'desktop', 'workbench');
let started, bundle;
test.after(() => started?.then(item => item.close()));

const withConsole = async (rules, run) => {
  started ??= runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  bundle ??= (await esbuild.build({ stdin: { contents: "export * from './rocketbrainDebugConsole'; export * from './rocketbrainConsoleFolds'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'dbg', platform: 'browser', logLevel: 'silent' })).outputFiles[0].text;
  const page = await (await started).newPage({ viewport: { width: 900, height: 400 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  try {
    const css = fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8');
    await page.setContent(`<!doctype html><style>${css}\nbody{margin:0}.codicon{display:inline-block;width:16px;height:16px}</style><div class="monaco-workbench rb-workbench" style="position:relative;width:900px;height:400px"><div class="rb-dbg" style="display:flex;height:100%"></div></div>`);
    await page.addScriptTag({ content: bundle });
    await page.evaluate(rules => {
      window.calls = []; window.rules = { fold: ['at lib.'], except: [], trace: 8, buffer: 1024 * 1024, ...rules }; window.pieces = []; const tell = name => (...args) => { calls.push([name, ...args]); };
      dbg.consoleFolding.connect({ rules: () => window.rules, ask: tell('ask') });
      const root = document.querySelector('.monaco-workbench'); let wrap = false;
      window.says = dbg.createDebugConsole({ document, copy: tell('copy'), running: () => true, input: tell('input'), open: link => calls.push(['open', link.type, link.line]), breakpoint: tell('breakpoint'), scratch: tell('scratch'), search: tell('search'), compare: tell('compare'), clear() {}, softWrap: value => value === undefined ? wrap : wrap = value,
        menu(point, label, entries) { window.closeMenu?.(); window.closeMenu = dbg.showRecordedMenu(root, point, label, entries); } }, { fold: true, label: 'Console' });
      document.querySelector('.rb-dbg').append(says.node); says.node.style.cssText = 'flex:1;min-width:0;min-height:0';
      window.print = value => { const id = String(pieces.length); pieces.push({ getId: () => id, value, severity: 1 }); says.sync(pieces); };
      window.select = (from, to) => { const [start, a] = from, [end, b] = to, range = document.createRange(); range.setStart(start, a); range.setEnd(end, b); const now = getSelection(); now.removeAllRanges(); now.addRange(range); };
      window.lineOf = value => [...document.querySelectorAll('.rb-dbg-line')].find(node => node.textContent.includes(value));
    }, rules);
    // What can be seen, line by line; a tab is written as `>`.
    const seen = () => page.$$eval('.rb-dbg-text .rb-dbg-line', nodes => nodes.filter(node => node.offsetParent).map(node => node.textContent.replace('\u200b', '').replaceAll('\t', '>')));
    const copied = () => page.evaluate(() => { const data = new DataTransfer(); document.querySelector('.rb-dbg-text').dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true })); return data.getData('text/plain'); });
    await run({ page, seen, copied, print: text => page.evaluate(text => window.print(text), text), calls: () => page.evaluate(() => calls) });
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
};
const own = (count, from = 1) => Array.from({ length: count }, (_, index) => `\tat shop.Pump.step${from + index}(Pump.java:${from + index})\n`).join('');
const seenOwn = (count, from = 1) => own(count, from).replaceAll('\t', '>').trimEnd().split('\n'), lib = '\tat lib.Run.go(Run.java:5)\n', seenLib = '>at lib.Run.go(Run.java:5)';

test('internal lines stand folded behind the line before them until they are clicked', browser, () => withConsole({}, async ({ page, seen, print, calls }) => {
  await print(`dry\n${own(1)}${lib}${lib}${own(1, 2)}`); assert.deepEqual(await seen(), ['dry', `${seenOwn(1)[0]} <2 internal lines>`, seenOwn(1, 2)[0], '']);
  // The unfinished line at the end is seen until it ends.
  await print('\tat lib.Run'); assert.deepEqual((await seen()).slice(2), [seenOwn(1, 2)[0], '>at lib.Run']);
  await print('.stop(Run.java:6)\n'); assert.deepEqual((await seen()).slice(2), [`${seenOwn(1, 2)[0]} <1 internal line>`, '']);
  await page.click('.rb-dbg-folded >> nth=0'); assert.deepEqual((await seen()).slice(1, 5), [seenOwn(1)[0], seenLib, seenLib, `${seenOwn(1, 2)[0]} <1 internal line>`]);
  // Its links are there and are passed over while they are folded.
  await page.keyboard.press('Control+Alt+ArrowDown'); await page.keyboard.press('Control+Alt+ArrowDown'); assert.deepEqual((await calls()).filter(call => call[0] === 'open'), [['open', 'shop.Pump', 1], ['open', 'lib.Run', 5]]);
  await page.evaluate(() => { calls.length = 0; }); for (let step = 0; step < 4; step++) await page.keyboard.press('Control+Alt+ArrowDown');
  assert.deepEqual((await calls()).map(call => call[2]), [5, 2, 2, 2]);
}));

test('the rest of a long trace is folded on a line of its own, with the internal lines in it', browser, () => withConsole({ trace: 2 }, async ({ page, seen, print }) => {
  await print(`dry\n${own(2)}${lib}`); assert.deepEqual(await seen(), ['dry', ...seenOwn(2), '><1 folded frame>', '']);
  // More of it comes: the number grows, and the internal lines get a fold of their own.
  await print(`${lib}${own(1, 3)}${lib}${own(1, 4)}\t... 7 more\nend\n`); assert.deepEqual(await seen(), ['dry', ...seenOwn(2), '><6 folded frames>', 'end', '']);
  await page.click('.rb-dbg-folded:has-text("folded")'); assert.deepEqual(await seen(), ['dry', ...seenOwn(2), ' <2 internal lines>', `${seenOwn(1, 3)[0]} <1 internal line>`, seenOwn(1, 4)[0], '>... 7 more', 'end', '']);
  await page.click('.rb-dbg-folded:has-text("2 internal")'); assert.deepEqual((await seen()).slice(3, 6), [seenLib, seenLib, `${seenOwn(1, 3)[0]} <1 internal line>`]);
}));

test('the arrow left of a line opens and closes a fold', browser, () => withConsole({ trace: 2 }, async ({ page, seen, print }) => {
  await print(`dry\n${lib}${own(2)}${own(1, 3)}${lib}end\n`);
  const arrow = async text => { const at = await page.evaluate(text => { const box = [...document.querySelectorAll('.rb-dbg-line')].find(node => node.offsetParent && node.textContent.includes(text)).getBoundingClientRect(); return [box.left - 6, box.top + 11]; }, text); await page.evaluate(([x, y, text]) => { const node = lineOf(text); node.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, bubbles: true, cancelable: true })); }, [...at, text]); };
  const shut = ['dry <1 internal line>', seenOwn(2)[0], '><3 folded frames>', 'end', '']; assert.deepEqual(await seen(), shut);
  await arrow('dry'); assert.deepEqual((await seen()).slice(0, 3), ['dry', seenLib, seenOwn(2)[0]]); await arrow('dry'); assert.deepEqual(await seen(), shut);
  // Behind the first line of the rest stand internal lines of their own: once they are open, too, the arrow closes both.
  await arrow('folded frames'); assert.deepEqual((await seen()).slice(1, 5), [seenOwn(2)[0], seenOwn(1, 2)[0], `${seenOwn(1, 3)[0]} <1 internal line>`, 'end']);
  await arrow('step2'); assert.deepEqual(await seen(), shut);
  // More of an open trace leaves the arrow of the fold in it.
  await print(`${own(3)}${lib}${own(1)}`); await page.click('.rb-dbg-folded:has-text("folded") >> nth=-1'); await print(own(1)); assert.ok(await page.evaluate(() => [...document.querySelectorAll('.rb-dbg-line.rb-dbg-opened.rb-dbg-closed')].some(node => node.offsetParent && node.textContent.includes('step3'))));
}));

test('a copy takes the folded lines and the whole command, and leaves out what stands for them', browser, () => withConsole({}, async ({ page, print, copied, calls }) => {
  await print(`\u001b]7749;command\u0007C:\\jdk\\bin\\java.exe -cp out shop.Pump\u001b]7749;\u0007\njava.lang.IllegalStateException: dry\n${own(1)}${lib}${lib}end\n`);
  const all = `C:\\jdk\\bin\\java.exe -cp out shop.Pump\njava.lang.IllegalStateException: dry\n${own(1)}${lib}${lib}end\n`;
  assert.equal(await page.evaluate(() => says.text), all);
  await page.evaluate(() => getSelection().selectAllChildren(document.querySelector('.rb-dbg-text'))); assert.equal(await copied(), all);
  const select = (from, to) => page.evaluate(([from, to]) => { const place = ([line, part, at]) => { const node = lineOf(line); return part === 'line' ? [node, at < 0 ? node.childNodes.length : at] : [node.querySelector(part).firstChild, at]; }; window.select(place(from), place(to)); }, [from, to]);
  // Up to the end of the line, without and with what stands for the lines behind it.
  await select(['step1', 'line', 0], ['step1', '.rb-dbg-link', 4]); assert.equal(await copied(), '\tat shop.Pump.step1(Pump'); await select(['step1', '.rb-dbg-folded', 0], ['step1', 'line', -1]); assert.equal(await copied(), `\n${lib}${lib}`.trimEnd());
  await select(['step1', 'line', 0], ['end', 'line', 1]); assert.equal(await copied(), `${own(1)}${lib}${lib}end`); await select(['step1', 'line', -1], ['end', 'line', 1]); assert.equal(await copied(), '\nend');
  // The menu takes the same text.
  await page.evaluate(() => { calls.length = 0; }); await select(['step1', 'line', 0], ['end', 'line', 1]); await page.click('.rb-dbg-line:has-text("end")', { button: 'right' }); await page.click('[role="menuitem"]:has-text("Copy") >> nth=0'); assert.deepEqual((await calls()).at(-1), ['copy', `${own(1)}${lib}${lib}end`]);
}));

test('Fold Lines Like This asks with the selection or the line below the pointer', browser, () => withConsole({}, async ({ page, print, calls }) => {
  await print(`   water flows  \n${own(2)}\nend\n`); const row = '[role="menuitem"]:has-text("Fold Lines Like This")', open = text => page.click(`.rb-dbg-line:has-text("${text}")`, { button: 'right' });
  await open('water'); await page.click(row); assert.deepEqual((await calls()).at(-1), ['ask', 'water flows']);
  await page.evaluate(() => { const node = lineOf('step1').firstChild; window.select([node, 1], [node, 8]); });
  const at = await page.evaluate(() => { const box = getSelection().getRangeAt(0).getBoundingClientRect(); return [box.left + 4, box.top + 6]; }); await page.mouse.click(...at, { button: 'right' }); await page.click(row); assert.deepEqual((await calls()).at(-1), ['ask', 'at shop']);
  // Several lines and an empty one are no text to look for.
  await page.evaluate(() => { calls.length = 0; window.select([lineOf('water'), 0], [lineOf('step2'), 1]); }); await open('step1'); assert.equal(await page.getAttribute(row, 'aria-disabled') ?? String(await page.isDisabled(row)), 'true'); assert.deepEqual(await calls(), []);
}));

test('new rules fold the text that is there already', browser, () => withConsole({ fold: [] }, async ({ page, seen, print }) => {
  await print(`dry\n${own(9)}${lib}end\nunfinished lib`); assert.equal((await seen()).length, 12);
  await page.evaluate(() => { rules = { ...rules, fold: ['step3', 'unfinished'], trace: undefined }; dbg.consoleFolding.changed(); });
  assert.deepEqual(await seen(), ['dry', seenOwn(1)[0], `${seenOwn(1, 2)[0]} <1 internal line>`, ...seenOwn(6, 4), seenLib, 'end', 'unfinished lib']);
  await page.evaluate(() => { rules = { ...rules, fold: [] }; dbg.consoleFolding.changed(); }); assert.deepEqual(await seen(), ['dry', ...seenOwn(9), seenLib, 'end', 'unfinished lib']); assert.equal(await page.$('.rb-dbg-folded, .rb-dbg-closed, .rb-dbg-opened'), null);
}));

test('an open trace of which only internal lines are left hides none of them', browser, () => withConsole({ trace: 1, buffer: 3000 }, async ({ page, seen, print }) => {
  await print(`${own(12)}${lib}`); await page.click('.rb-dbg-folded:has-text("folded")'); assert.equal((await seen()).at(-2), `${seenOwn(1, 12)[0]} <1 internal line>`);
  // Line by line, so that the lines are there that were hidden before the last frame of the program went.
  const lost = await page.evaluate(lib => { for (let count = 1; count < 200; count++) { print(lib); const hidden = document.querySelectorAll('.rb-dbg-line[hidden]').length, told = [...document.querySelectorAll('.rb-dbg-folded')].filter(node => node.offsetParent).reduce((sum, node) => sum + Number(/\d+/u.exec(node.textContent)[0]), 0); if (hidden !== told) return { count, hidden, told }; } }, lib);
  assert.equal(lost, undefined, JSON.stringify(lost)); assert.deepEqual([...new Set((await seen()).slice(0, -1))], [seenLib]);
}));

test('the oldest lines leave the console when it is full, also out of a fold', browser, () => withConsole({ buffer: 3000 }, async ({ page, seen, print }) => {
  const lib = 'copied at lib.Run.go(Run.java:5)\n', seenLib = lib.trimEnd(); await print(`dry\n${own(3)}`); for (let piece = 0; piece < 8; piece++) await print(lib.repeat(50)); let rows = await seen(); const [, count] = /^ <(\d+) internal lines>$/u.exec(rows[0]) ?? [], text = await page.evaluate(() => says.text);
  assert.ok(Number(count) > 80 && Number(count) < 120, rows[0]); assert.equal(rows.length, 2); assert.equal(text, lib.repeat(Number(count)));
  await print(`${lib}end\n`); rows = await seen(); assert.match(rows[0], /^ <\d+ internal lines>$/u); assert.deepEqual(rows.slice(1), ['end', '']);
  await page.click('.rb-dbg-folded'); assert.equal((await seen()).filter(row => row === seenLib).length, Number(/\d+/u.exec(rows[0])[0]));
  // A console without folds keeps its newest lines, too.
  await print(Array.from({ length: 1000 }, (_, index) => `row ${index}\n`).join('')); rows = await seen(); assert.equal(rows.at(-2), 'row 999'); assert.ok(rows.length > 280 && rows.length < 380, String(rows.length));
}));

test('a text that is longer than the console keeps its end, and folds as if nothing had stood before it', browser, () => withConsole({ buffer: 3000 }, async ({ page, seen, print }) => {
  const text = `java.lang.IllegalStateException: closed\n${own(200)}`; await print(text); assert.equal(await page.evaluate(() => says.text), text.slice(-3000));
  const rows = await seen(), cut = text.slice(-3000).split('\n'); assert.deepEqual(rows.slice(0, 9), cut.slice(0, 9).map(line => line.replace('\t', '>'))); assert.deepEqual(rows.slice(9), [`><${cut.length - 10} folded frames>`, '']);
}));

test('a line whose end comes in two pieces stays, and one that is written again shows the last text', browser, () => withConsole({}, async ({ seen, print }) => {
  await print('one\r'); assert.deepEqual(await seen(), ['one']); await print('\ntwo\r'); await print('\n'); assert.deepEqual(await seen(), ['one', 'two', '']);
  await print('10%\r'); assert.deepEqual((await seen()).slice(2), ['10%']); await print('20%\r'); assert.deepEqual((await seen()).slice(2), ['20%']); await print('\u001b[K'); await print('30%'); await print(' done\r\r\nend'); assert.deepEqual((await seen()).slice(2), ['30% done', 'end']);
}));

test('a color that is cut between two pieces is a color, and leaves no signs in the text', browser, () => withConsole({}, async ({ page, seen, print }) => {
  for (const piece of ['a \u001b', '[3', '1mred\u001b[0', 'm plain \u001b[32mgreen\u001b[0m\u001b]0;title', '\u0007.\n']) await print(piece);
  assert.deepEqual(await seen(), ['a red plain green.', '']); assert.deepEqual(await page.$$eval('.rb-dbg-fg-red, .rb-dbg-fg-green', items => items.map(item => item.textContent)), ['red', 'green']);
}));

test('lines that were opened are closed by the arrow of the first one that can be seen', browser, () => withConsole({}, async ({ page, seen, print }) => {
  const arrows = () => page.$$eval('.rb-dbg-opened', items => items.map(item => [item.textContent, !!item.offsetParent])), arrow = async () => { const { x, y } = await page.$eval('.rb-dbg-opened', item => { const box = item.getBoundingClientRect(); return { x: box.left, y: box.top }; }); await page.mouse.click(x - 5, y + 5); };
  await print(`X: a\n${own(8)}${lib}${own(2, 9)}end\n`); const closed = [...['X: a', ...seenOwn(8)], '><3 folded frames>', 'end', '']; assert.deepEqual(await seen(), closed);
  // The first of the folded frames is an internal line, which stays in its own fold.
  await page.click('.rb-dbg-folded:visible'); assert.deepEqual((await seen()).slice(9, 12), [' <1 internal line>', ...seenOwn(2, 9)]); assert.deepEqual(await arrows(), [[own(1, 9).trimEnd(), true]]);
  await arrow(); assert.deepEqual(await seen(), closed); assert.deepEqual(await arrows(), []);
  // When that one is open as well, one arrow closes both.
  await page.click('.rb-dbg-folded:visible'); await page.click('.rb-dbg-folded:visible:has-text("internal")'); assert.deepEqual([(await seen()).slice(9, 12), await arrows()], [[seenLib, ...seenOwn(2, 9)], [[lib.trimEnd(), true]]]);
  await arrow(); assert.deepEqual([await seen(), await arrows()], [closed, []]);
}));

test('the way through the frames goes on where it was when their fold is closed', browser, () => withConsole({ fold: [] }, async ({ page, print, calls }) => {
  await print(`X: a\n${own(12)}end\n${own(2, 30)}`); const press = async name => { await page.click(`[aria-label="${name} the Stack Trace"]`); return (await calls()).at(-1)[2]; };
  await page.click('.rb-dbg-folded:visible'); await page.click('.rb-dbg-link:has-text("Pump.java:11")'); const close = async () => { const { x, y } = await page.$eval('.rb-dbg-opened', item => { const box = item.getBoundingClientRect(); return { x: box.left, y: box.top }; }); await page.mouse.click(x - 5, y + 5); };
  await close(); assert.equal(await press('Down'), 30); await page.click('.rb-dbg-folded:visible'); await page.click('.rb-dbg-link:has-text("Pump.java:11")'); await close(); assert.equal(await press('Up'), 8);
}));

test('typing, soft wraps and the end of the text are what they were beside folds', browser, () => withConsole({}, async ({ page, seen, print, calls }) => {
  await print(Array.from({ length: 60 }, (_, index) => `row ${index}\n${lib}`).join('')); const bottom = () => page.$eval('.rb-dbg-scroll', box => box.scrollTop + box.clientHeight >= box.scrollHeight - 4); assert.equal(await bottom(), true);
  await page.evaluate(() => says.focus()); await page.keyboard.type('kim'); await page.keyboard.press('Enter'); assert.deepEqual((await calls()).at(-1), ['input', 'kim\n']);
  // Lines that were opened stay in sight while the program goes on.
  await page.click('.rb-dbg-folded >> nth=-4'); await print('row 60\n'); assert.equal((await seen()).at(-2), 'row 60'); assert.equal(await bottom(), false); await page.click('[aria-label="Soft-Wrap"]'); assert.ok(await page.$('.rb-dbg-text.rb-dbg-wrap')); assert.equal((await seen()).at(-6), seenLib);
  await page.evaluate(() => { document.querySelector('.rb-dbg-scroll').scrollTop = 0; }); await page.click('[aria-label="Scroll to End"]'); assert.equal(await bottom(), true);
}));

test('the Run window folds by the settings and follows them when they change', browser, async () => {
  const { connectBundle, openDebugWindows } = require('./helpers/debug-window-page'); started ??= runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  const page = await (await started).newPage();
  try {
    await openDebugWindows(page, { kind: 'run' }); await page.addScriptTag({ content: await connectBundle() });
    await page.evaluate(() => {
      const quiet = target => new Proxy(target, { get: (object, key) => key in object ? object[key] : () => ({ dispose() { } }) }), given = { IDebugService: quiet(maker.debug), ICodeEditorService: quiet({ listCodeEditors: () => [] }) }, body = document.createElement('div'), button = document.createElement('button');
      body.className = 'pane'; body.style.cssText = 'position:absolute;inset:0;z-index:9'; body.append(Object.assign(document.createElement('div'), { className: 'pane-body', id: 'connected' })); body.firstChild.style.height = '100%'; host.root.append(body); body.append(button);
      window.stored = {}; window.connected = connecting.connectDebug({ root: host.root, dialogs: host, run: async () => undefined, menu: host.menu, closeMenu() { }, prompt() { }, copy() { }, mode: () => 'java', show() { }, pane: () => body, changed() { }, setting: key => stored[key], change(key, value) { stored[key] = value; connected.settings(); }, read: () => null, write() { } });
      rbCommands['rocketbrain.desktop.debug.connect']({ get: id => given[id] ?? quiet({}) }); window.program = maker.start('One', { run: true }); connected.update('run', button, true);
      program.print('dry\n\tat shop.garden.Pump.start(Pump.java:3)\n\tat java.base/java.lang.Thread.run(Thread.java:9)\nend\n');
    });
    const seen = () => page.$$eval('#connected .rb-dbg-line', nodes => nodes.filter(node => node.offsetParent).map(node => node.textContent.replace('\u200b', '').trim())), frame = 'at shop.garden.Pump.start(Pump.java:3)';
    await page.waitForFunction(() => document.querySelector('#connected .rb-dbg-folded')); assert.deepEqual(await seen(), ['dry', `${frame} <1 internal line>`, 'end', '']);
    await page.dispatchEvent('#connected .rb-dbg-line:has-text("end")', 'contextmenu', { clientX: 60, clientY: 90, bubbles: true }); await page.click('[role="menuitem"]:has-text("Fold Lines Like This")'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => Object.keys(stored).length); assert.deepEqual(await seen(), ['dry', `${frame} <2 internal lines>`, '']);
    assert.deepEqual(await page.evaluate(() => Object.entries(stored).map(([key, value]) => [key, value.at(-1)])), [['rocketbrain.editor.consoleFoldLines', 'end']]);
  } finally { await page.close(); }
});

test('the window of Fold Lines Like This adds its text to the list of the mode', browser, () => withConsole({ fold: [] }, async ({ page, seen, print }) => {
  await page.evaluate(() => {
    window.stored = { 'rocketbrain.editor.consoleFoldLines': ['at lib.'], 'rocketbrain.editor.outputConsoleFoldLines': [] }; window.changes = []; window.mode = 'java';
    dbg.connectConsoleFolds({ root: document.querySelector('.monaco-workbench'), closeDialog: undefined, menu() {}, pickFile: async () => undefined, pickFolder: async () => undefined },
      { mode: () => mode, setting: key => stored[key], change(key, value) { changes.push([key, value]); stored[key] = value; dbg.consoleFolding.changed(); } });
  });
  await print(`dry\nwater 1\nwater 2\n${lib}end\n`); assert.deepEqual(await seen(), ['dry', 'water 1', 'water 2 <1 internal line>', 'end', '']);
  const ask = async line => { await page.click(`.rb-dbg-line:has-text("${line}")`, { button: 'right', position: { x: 20, y: 11 } }); await page.click('[role="menuitem"]:has-text("Fold Lines Like This")'); };
  await ask('water 1'); assert.deepEqual([await page.innerText('.rb-dialog-title'), await page.innerText('.rb-gitd-caption'), await page.inputValue('.rb-dialog input')], ['Fold Lines Like This', 'Fold console lines that contain:', 'water 1']);
  await page.keyboard.press('Escape'); assert.deepEqual(await page.evaluate(() => changes), []);
  await ask('water 1'); await page.fill('.rb-dialog input', 'water'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => changes.length); assert.deepEqual(await page.evaluate(() => changes), [['rocketbrain.editor.consoleFoldLines', ['at lib.', 'water']]]); assert.deepEqual(await seen(), ['dry <3 internal lines>', 'end', '']);
  // What is in the list already changes nothing, and DataGrip has a list of its own.
  await ask('end'); await page.fill('.rb-dialog input', 'water'); await page.keyboard.press('Enter'); await page.waitForSelector('.rb-dialog', { state: 'detached' }); assert.equal(await page.evaluate(() => changes.length), 1);
  await page.evaluate(() => { mode = 'database'; }); await ask('end'); await page.keyboard.press('Enter'); await page.waitForFunction(() => changes.length > 1); assert.deepEqual(await page.evaluate(() => changes[1]), ['rocketbrain.editor.outputConsoleFoldLines', ['end']]);
}));
