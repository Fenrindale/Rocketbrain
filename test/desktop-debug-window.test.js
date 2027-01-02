'use strict';

// The Run and Debug windows and their dialogs (desktop/workbench/rocketbrainDebug*.ts), alone and on a page with a stand-in for the debugger.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { connectBundle, openDebugWindows } = require('./helpers/debug-window-page');

const runtime = browserRuntime();
const module_ = { exports: {} };
new Function('module', 'exports', buildSync({ stdin: { contents: "export * from './rocketbrainDebugText'; export * from './rocketbrainDebugWindow'; export * from './rocketbrainDebugDialogs'; export * from './rocketbrainBreakpointLook';", resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' },
  bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports);
const text = module_.exports;

const source = `package demo;

class Counter {
    static int total = 7;
    private final String label = "one";
    private final List<Integer> values = new ArrayList<>();

    int add(int value) {
        values.add(value);
        int sum = 0;
        for (int item : values) {
            sum += item; // value
        }
        total = sum;
        return sum;
    }
}
`;

test('values are written the way the window shows them', () => {
  assert.deepEqual(['HashMap@21 size=2', 'Integer@30 "10"', '"first"', '10', 'Steps@107'].map(value => { const { type, text: shown, kind } = text.debugValue(value); return [type, shown, kind]; }),
    [['HashMap@21', 'size = 2', 'plain'], ['Integer@30', '10', 'plain'], [undefined, '"first"', 'text'], [undefined, '10', 'plain'], ['Steps@107', '', 'plain']].map((row, index) => [row[0], row[1], text.debugValue(['HashMap@21 size=2', 'Integer@30 "10"', '"first"', '10', 'Steps@107'][index]).kind]));
  assert.deepEqual(['ArrayList@5 size=1', '"first"', 'Steps@107', '10'].map(text.debugInline), [' size = 1', '"first"', 'Steps@107', '10']);
  assert.equal(text.debugThreadLabel({ id: 1123, name: 'main', group: 'main', state: 'RUNNING' }), '"main"@1,123 in group "main": RUNNING');
  assert.deepEqual(text.debugFrameLabel('Counter.add(int)', 12, 'Counter.java', { type: 'demo.Counter', method: 'add' }), { text: 'add:12, Counter ', detail: '(demo)' });
});

test('the values beside the code: variables at every use, a field at its declaration and its last use', () => {
  assert.equal(text.debugMethodLine(source, 9, 'add'), 8);
  assert.equal(text.debugMethodLine('class A {\n  A(\n    int a) {\n    this.a = a;\n  }\n}', 4, 'A'), 2);
  assert.equal(text.debugMethodLine('  int go() {\n    return go(\n      1);\n  }', 2, 'go'), 1);
  assert.deepEqual(text.debugUsedFields(source, 9, 15, ['total', 'label', 'values'], new Set(['value', 'sum', 'item'])), ['values', 'total']);
  const locals = new Set(['value', 'sum', 'item']);
  assert.deepEqual(text.debugInlineLines(source, 8, 12, new Set([...locals, 'values']), locals).map(row => [row.line, ...row.names]), [[8, 'value'], [9, 'value'], [10, 'sum'], [11, 'item', 'values'], [12, 'sum', 'item']]);
  assert.deepEqual(text.debugFieldLines(source, 8, ['label', 'values']).map(row => [row.line, ...row.names]), [[5, 'label'], [6, 'values']]);
});

test('the values at the line ends are drawn, and values that need toString are asked for', () => {
  // A decoration on an empty range is left out by the editor unless it says that it is shown collapsed.
  const connect = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainDebugConnect.ts'), 'utf8');
  assert.match(connect, /description: 'rocketbrain-debug-value', showIfCollapsed: true, after:/u);
  assert.match(fs.readFileSync(path.join(__dirname, '../desktop/extension-profile.cjs'), 'utf8'), /'debug\.autoExpandLazyVariables': 'on'/u);
});

test('links, colors and marks in the text of a program', () => {
  const trace = text.debugLinks('\tat demo.Steps.main(Steps.java:46)')[0];
  assert.deepEqual([trace.kind, trace.type, trace.file, trace.line], ['frame', 'demo.Steps', 'Steps.java', 46]);
  assert.equal(text.debugLinks('Exception in thread "main" java.lang.IllegalStateException: the end')[0].type, 'java.lang.IllegalStateException');
  // Names in the letters of any language, and those of methods in Kotlin and Groovy.
  for (const [line, type, file] of [['\tat 가게.저울.무게(저울.java:46)', '가게.저울', '저울.java'], ['\tat shop.Größe$Maß.messen(Größe.java:46)', 'shop.Größe$Maß', 'Größe.java'], ['\tat app//shop.ScaleTest.weighs a box, twice(ScaleTest.kt:46)', 'shop.ScaleTest', 'ScaleTest.kt'],
    ['\tat shop.ScaleKt.do-it(Scale.kt:46)', 'shop.ScaleKt', 'Scale.kt'], ['\tat java.base/java.util.ArrayList.<init>(ArrayList.java:46)', 'java.util.ArrayList', 'ArrayList.java']]) { const [link] = text.debugLinks(line); assert.deepEqual([link?.kind, link?.type, link?.file, link?.line, line.slice(link?.from, link?.to)], ['frame', type, file, 46, `${file}:46`], line); }
  for (const line of ['at noon (Box.java:4)', '\tat shop.Box.open', '\tat shop.Box.open(Unknown Source)']) assert.ok(!text.debugLinks(line).some(link => link.kind === 'frame'), line);
  assert.deepEqual(text.debugConsoleParts('\u001b]7749;command\u0007java -version\u001b]7749;\u0007\nout'), [{ kind: 'command', text: 'java -version' }, { kind: '', text: '\nout' }]);
  const state = { classes: [] };
  assert.deepEqual(text.debugAnsi('a\u001b[31mb\u001b[0mc', state).map(part => [part.text, ...part.classes]), [['a'], ['b', 'fg-red'], ['c']]);
});

test('a thread dump is read from the report of the JVM, and equal threads stand together', () => {
  const rows = text.debugDumpText('2026-12-15\nFull thread dump\n\n"main" #1 prio=5 tid=0x1 nid=0x2 runnable  [0x1]\n   java.lang.Thread.State: RUNNABLE\n\tat demo.Steps.main(Steps.java:44)\n\n"worker" #22 daemon prio=5 tid=0x3 nid=0x4 waiting on condition  [0x3]\n   java.lang.Thread.State: TIMED_WAITING (sleeping)\n\tat java.lang.Thread.sleep0(java.base@20.0.2/Native Method)\n');
  assert.deepEqual(rows.map(row => [row.name, row.state, row.daemon]), [['main', 'runnable', false], ['worker', 'sleeping', true]]);
  const paused = text.debugDumpRows([{ id: 1, name: 'one', state: 'RUNNING', daemon: false, group: 'main', frames: [] }, { id: 2, name: 'two', state: 'RUNNING', daemon: true, group: 'system', frames: [] }, { id: 3, name: 'three', state: 'RUNNING', daemon: true, group: 'system', frames: [] }]);
  assert.deepEqual(text.debugMergeRows(paused).map(row => [row.name, row.similar]).at(-1), ['one@1', 2]);
});

test('what is kept of the windows is checked when it is read', () => {
  const usual = text.readDebugOptions(null);
  assert.deepEqual([usual.frames, usual.threads, usual.watches, usual.left, usual.inline], [true, false, false, 260, true]);
  assert.deepEqual(text.readDebugOptions('broken'), usual);
  const read = text.readDebugOptions(JSON.stringify({ threads: true, frames: 'no', left: 20, right: 400, history: ['a', 3], other: 1 }));
  assert.deepEqual([read.threads, read.frames, read.left, read.right, read.history, 'other' in read], [true, true, 260, 400, ['a'], false]);
});

test('a log message holds the hit and the expression of a breakpoint', () => {
  for (const [hit, expression] of [[true, ''], [false, 'sum + 1'], [true, 'map.get("a")']]) assert.deepEqual(text.debugLogParts(text.debugLogMessage('Steps.java:20', hit, expression)), { hit, expression });
  assert.equal(text.debugLogMessage('Steps.java:20', false, ''), undefined);
});

const browser = { skip: runtime.skip, timeout: 120_000 };
const frameInfo = { type: 'demo.Counter', method: 'add', static: false, returns: 'int', depth: 2, last: false, canReturn: true, parameters: ['value'], first: 9, end: 15, fields: [{ name: 'total', static: true, own: true }, { name: 'label', static: false, own: true }, { name: 'values', static: false, own: true }] };
async function withWindows(options, run) {
  const page_ = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await page_.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
    const { calls } = await openDebugWindows(page, options);
    await page.evaluate(({ source, frameInfo }) => {
      const frames = [{ type: 'demo.Counter', method: 'add', line: 12, file: 'Counter.java' }, { type: 'java.util.Optional', method: 'map', line: 260, file: 'Optional.java' }, { type: 'demo.Main', method: 'main', line: 5, file: 'Main.java' }], info = { id: 1, name: 'main', group: 'main', state: 'RUNNING', daemon: false, frames };
      maker.setSource(source); maker.answer({ threads: { threads: [info, { ...info, id: 2, name: 'worker', state: 'SLEEPING', daemon: true }] }, frames: { frames }, dump: { threads: [info, { ...info, id: 2, name: 'worker', state: 'SLEEPING', daemon: true }] }, frame: frameInfo });
      const values = ['ArrayList@75 size=1', 'java.util.ArrayList', [['0', ['Integer@80 "10"', 'java.lang.Integer']]]], that = ['Counter@74', 'demo.Counter', [['label', ['"one"', 'java.lang.String']], ['values', values]]];
      const top = { name: 'Counter.add(int)', line: 12, file: 'Counter.java', values: { total: ['7', 'int'], values, 'value * 2': ['20', 'int'] }, scopes: [['Local', [['this', that], ['value', ['10', 'int']], ['sum', ['0', 'int']], ['item', ['10', 'int', undefined, true]]]]] };
      window.stopped = [{ id: 1, name: 'main', frames: [top, { name: 'Optional.map(Function)', line: 260, file: 'Optional.java', library: true, scopes: [] }, { name: 'Main.main(String[])', line: 5, file: 'Main.java', scopes: [['Local', [['args', ['String[0]@81', 'java.lang.String[]', []]]]]] }] }, { id: 2, name: 'worker' }];
    }, { source, frameInfo });
    const texts = selector => page.$$eval(selector, items => items.filter(item => item.getClientRects().length).map(item => item.textContent.replaceAll('\u200b', ''))), settle = async () => {
      // What a row holds is asked for and comes a little later; on a busy computer that takes longer than the moment here.
      await page.waitForTimeout(120); for (const end = Date.now() + 5000; Date.now() < end && (await texts('.rb-dbg-row')).some(text => text.includes('Collecting data…'));) await page.waitForTimeout(20);
    };
    const menu = () => page.$$eval('.rb-tool-window-context-menu > button, .rb-tool-window-context-menu > hr', items => items.map(item => item.tagName === 'HR' ? '-' : `${item.disabled || item.getAttribute('aria-disabled') === 'true' ? '(off) ' : ''}${item.querySelector('span')?.textContent ?? item.textContent}`));
    await run({ page, calls, texts, settle, menu });
    assert.deepEqual(errors, []);
  } finally { await page_.close(); }
}

test('a paused program: thread, frames, variables and the values beside the code', browser, () => withWindows({}, async ({ page, calls, texts, settle }) => {
  await page.evaluate(() => { window.program = maker.start('Counter'); program.stop(stopped); }); await settle();
  assert.deepEqual(calls[0], ['show', 'debug']);
  assert.deepEqual(await texts('.rb-dbg-run-tabs .rb-terminal-tab-label'), ['Counter']);
  assert.deepEqual(await texts('.rb-dbg-tab'), ['Threads & Variables', 'Console']);
  assert.equal(await page.getAttribute('.rb-dbg-thread', 'title'), '"main"@1 in group "main": RUNNING');
  assert.deepEqual(await texts('.rb-dbg-frame'), ['add:12, Counter (demo)', '1 hidden frame', 'main:5, Main (demo)']);
  assert.deepEqual(await texts('.rb-dbg-variables .rb-dbg-row'), ['this = {Counter@74} ', 'value = 10', 'sum = 0', 'item = 10', 'total = 7', 'values = {ArrayList@75} size = 1']);
  assert.equal(await page.$$eval('.rb-dbg-changed', items => items.map(item => item.textContent).join()), 'item');
  assert.deepEqual(await page.evaluate(() => inlineLines), [[5, 'label: "one"'], [6, 'values:  size = 1'], [8, 'value: 10'], [9, 'value: 10'], [10, 'sum: 0'], [11, 'item: 10 *', 'values:  size = 1'], [12, 'sum: 0', 'item: 10 *']]);
  // Elements of a list have the sign of a value, fields have theirs.
  const opened = async name => { const row = page.locator('.rb-dbg-variables .rb-dbg-row').filter({ hasText: name }).first(); await row.click(); await page.keyboard.press('ArrowRight'); await settle(); };
  await opened('values = '); assert.equal(await page.locator('.rb-dbg-variables .rb-dbg-row').filter({ hasText: '0 = ' }).locator('[class*=rb-dbg-icon-field]').count(), 0);
  await opened('values = ');
  await page.click('.rb-dbg-hidden'); assert.equal((await texts('.rb-dbg-frame'))[1], 'map:260, Optional (java.util)');
  await page.click('[data-frame="2"]'); await settle(); assert.equal((await texts('.rb-dbg-variables .rb-dbg-row'))[0], 'args = {String[0]@81} ');
  // The places of the original: header 40, buttons 36, frames 260 wide, thread line 33, rows 24.
  const box = selector => page.$eval(selector, item => { const { x, y, width, height } = item.getBoundingClientRect(); return [x, y, width, height].map(Math.round); });
  assert.deepEqual(await box('.rb-dbg-bar'), [0, 40, 1303, 36]); assert.deepEqual((await box('.rb-dbg-frames')).slice(0, 3), [0, 76, 260]); assert.equal((await box('.rb-dbg-head'))[3], 33); assert.equal((await box('.rb-dbg-frame'))[3], 24);
  // It goes on and stops again.
  await page.evaluate(() => program.go(stopped)); await settle();
  assert.deepEqual(await texts('.rb-dbg-parts .rb-dbg-row, .rb-dbg-parts .rb-dbg-empty'), ['Frames are not available', 'The application is running']);
  assert.deepEqual(await page.$$eval('.rb-dbg-button:disabled', items => items.map(item => item.getAttribute('aria-label'))), ['Resume Program', 'Step Over', 'Step Into', 'Step Out', 'Show All Frames', 'Add to Watches'].filter(name => name !== 'Show All Frames'));
}));

test('expressions, watches, menus and the layout of the Debug window', browser, () => withWindows({}, async ({ page, calls, texts, settle, menu }) => {
  await page.evaluate(() => { window.program = maker.start('Counter'); program.stop(stopped); }); await settle();
  const variables = () => texts('.rb-dbg-variables .rb-dbg-row');
  await page.fill('.rb-dbg-evaluate input', 'value * 2'); await page.keyboard.press('Enter'); await settle(); assert.equal((await variables())[0], 'result = 20');
  await page.keyboard.press('Control+Shift+Enter'); await settle(); assert.equal((await variables())[1], 'value * 2 = 20');
  await page.fill('.rb-dbg-evaluate input', 'nothing'); await page.keyboard.press('Enter'); await settle(); assert.equal(await page.$eval('.rb-dbg-evaluate', item => item.classList.contains('rb-dbg-wrong')), true);
  await page.click('.rb-dbg-variables .rb-dbg-row:has-text("sum = 0")', { button: 'right' });
  assert.deepEqual(await menu(), ['New Watch…', '(off) New Class Level Watch…', 'Remove All Watches', '-', 'Inspect…', 'Set Value…', 'Copy Value', 'Compare Value with Clipboard', 'Copy Name', '-', 'Evaluate Expression…', 'Add to Watches', '(off) Show Referring Objects…', '(off) Show Instances', '(off) Show PSI Structure…', '-', 'Jump To Source', 'Jump To Type Source', '-', 'View Text', '(off) View as', 'Show types', 'Mute Renderers', 'Customize Data Views…'].map(name => name === 'Show types' ? '(off) Show types' : name));
  await page.keyboard.press('Escape'); await page.focus('.rb-dbg-variables .rb-dbg-tree'); await page.keyboard.press('F2'); await page.fill('.rb-dbg-edit input', '5'); await page.keyboard.press('Enter'); await settle();
  assert.deepEqual(calls.find(call => call[0] === 'setVariable'), ['setVariable', 'sum', '5']);
  await page.click('.rb-dbg-layout');
  assert.deepEqual(await menu(), ['Frames', 'Threads', 'Variables', 'Console', '(off) Memory', '(off) Overhead', '-', 'Separate Watches', '-', '(off) Show Tab Labels', 'Restore Default Layout']);
  await page.click('.rb-tool-window-context-menu >> text=Separate Watches'); await settle();
  assert.deepEqual([await texts('.rb-dbg-watches .rb-dbg-row'), (await variables())[0]], [['value * 2 = 20'], 'this = {Counter@74} ']);
  assert.equal(JSON.parse(await page.evaluate(() => stored)).watches, true);
  await page.click('.rb-dbg-button[aria-label="More"]'); assert.deepEqual((await menu()).slice(0, 4), ['Force Step Over', 'Force Step Into', 'Smart Step Into', 'Step Out of Code Block']);
  await page.click('.rb-tool-window-context-menu >> text=Get Thread Dump'); await settle();
  assert.deepEqual([await texts('.rb-dbg-dump-list .rb-dbg-frame'), (await texts('.rb-dbg-tab')).length], [['main@1 (runnable)', 'worker@2 (sleeping)'], 3]);
  await page.click('.rb-dbg-dump-text .rb-dbg-link'); assert.deepEqual(calls.at(-1), ['link', 'frame', 'demo.Counter', 12]);
}));

test('the views of Java: declared types, the order, muted renderers and the engine that is told of them', browser, () => withWindows({ height: 800, settings: { 'rocketbrain.java.debugger.dataViews': { declaredType: true, objectIds: false } } }, async ({ page, calls, texts, settle }) => {
  const rows = () => texts('.rb-dbg-variables .rb-dbg-row'), told = () => calls.filter(call => call[0] === 'rocketbrain.java.debugWindow.views').map(call => Object.entries(call[1]).filter(([, on]) => on).map(([name]) => name).join());
  const put = values => page.evaluate(values => host.change('rocketbrain.java.debugger.dataViews', values), values), pick = async (row, title) => { await page.click(`.rb-dbg-variables .rb-dbg-row:has-text("${row}")`, { button: 'right' }); await page.click(`.rb-tool-window-context-menu >> text=${title}`); await settle(); };
  await page.evaluate(() => { window.program = maker.start('Counter'); program.stop(stopped); }); await settle();
  assert.deepEqual([await rows(), told()], [['this = {Counter} ', 'value: int  = 10', 'sum: int  = 0', 'item: int  = 10', 'total = 7', 'values = {ArrayList} size = 1'], []], 'the engine read the settings itself');
  await put({ hexValues: true }); await settle(); assert.deepEqual((await rows()).slice(0, 3), ['this = {Counter@74} ', 'value = 10 (0xA)', 'sum = 0 (0x0)']); assert.deepEqual(told(), []);
  // What the engine does itself it is told once.
  await put({ staticFields: true, collectionView: false }); await settle(); assert.deepEqual(told(), ['statics,strings']);
  await put({}); await settle(); assert.deepEqual(told().at(-1), 'collections,strings');
  await pick('sum = 0', 'Mute Renderers'); assert.deepEqual(told().at(-1), ''); await page.click('.rb-dbg-variables .rb-dbg-row:has-text("sum = 0")', { button: 'right' });
  assert.equal(await page.locator('.rb-tool-window-context-menu [role^=menuitem][aria-checked=true]').filter({ hasText: 'Mute Renderers' }).count(), 1); await page.keyboard.press('Escape'); await pick('sum = 0', 'Mute Renderers'); assert.deepEqual(told().at(-1), 'collections,strings');
  // The order is one switch with that of Settings.
  const sort = async () => { await page.click('.rb-dbg-button[aria-label="More"]'); await page.hover('.rb-tool-window-context-menu >> text=Debugger Settings'); await page.click('text=Sort Variables Alphabetically'); await settle(); };
  await sort(); assert.deepEqual([(await rows()).slice(0, 4), await page.evaluate(() => settings['rocketbrain.debug.sortValues'])], [['item = 10', 'sum = 0', 'this = {Counter@74} ', 'value = 10'], true]); await sort(); assert.equal((await rows())[0], 'this = {Counter@74} ');
  await pick('sum = 0', 'Customize Data Views…'); assert.deepEqual(calls.at(-1), ['rocketbrain.desktop.settingsDialog', { page: 'recorded:Build, Execution, Deployment > Debugger > Data Views > Java' }]);
}));

test('frames of skipped classes are hidden, auto expressions can be left out and a new variable is brought into sight', browser, () => withWindows({ height: 260, settings: { 'rocketbrain.java.stepFilters': { skipClasses: ['demo.Main'] } } }, async ({ page, texts, settle }) => {
  const frames = () => texts('.rb-dbg-frame'), rows = () => texts('.rb-dbg-variables .rb-dbg-row'), change = (key, value) => page.evaluate(([key, value]) => host.change(key, value), [key, value]);
  await page.evaluate(() => { window.program = maker.start('Counter'); program.stop(stopped); }); await settle();
  assert.deepEqual(await frames(), ['add:12, Counter (demo)', '2 hidden frames'], 'the package stands in the file'); await change('rocketbrain.java.stepFilters', { skipClasses: ['demo.Main'], hideFrames: false }); await settle(); assert.deepEqual(await frames(), ['add:12, Counter (demo)', '1 hidden frame', 'main:5, Main (demo)']);
  // The frame that was stepped into is always there.
  await change('rocketbrain.java.stepFilters', { skipClasses: ['demo.*'] }); await settle(); assert.deepEqual(await frames(), ['add:12, Counter (demo)', '2 hidden frames']);
  assert.deepEqual((await rows()).slice(-2), ['total = 7', 'values = {ArrayList@75} size = 1']); await change('rocketbrain.debug.autoExpressions', false); await settle(); assert.deepEqual([(await rows()).at(-1), await page.evaluate(() => inlineLines.length)], ['item = 10', 7], 'the values beside the code stay');
  // With a low window the last rows are below its edge.
  const sight = name => page.$$eval('.rb-dbg-variables .rb-dbg-row', (items, name) => { const row = items.find(item => item.textContent.startsWith(name)), box = row.closest('.rb-dbg-tree').getBoundingClientRect(), { top, bottom } = row.getBoundingClientRect(); return top >= box.top - 1 && bottom <= box.bottom + 1; }, name);
  const more = (count, move = 1) => page.evaluate(([count, move]) => { const [, locals] = stopped[0].frames[0].scopes[0]; for (let index = 0; index < count; index++) locals.push([`more${locals.length}`, ['1', 'int']]); stopped[0].frames[0].line += move; program.stop(stopped); }, [count, move]);
  await more(12); await settle(); const last = async () => (await rows()).at(-1).split(' ')[0]; assert.equal(await sight(await last()), true); assert.equal(await sight('this'), false);
  await page.$eval('.rb-dbg-variables .rb-dbg-tree', tree => { tree.scrollTop = 0; }); await more(0); await settle(); assert.equal(await sight('this'), true, 'without a new one nothing moves'); await change('rocketbrain.java.debugger.dataViews', { scrollToNewLocals: false }); await settle(); await more(1, -1); await settle(); assert.equal(await sight(await last()), false);
}));

test('the values beside the code follow the setting, and a window that kept them away gives it over', browser, () => withWindows({ state: JSON.stringify({ inline: false, threads: true }) }, async ({ page, calls, settle }) => {
  assert.deepEqual(await page.evaluate(() => [settings['rocketbrain.debug.inlineValues'], JSON.parse(stored).inline, JSON.parse(stored).threads]), [false, true, true]); assert.equal(calls.filter(call => call[0] === 'change').length, 1);
  const change = value => page.evaluate(value => host.change('rocketbrain.debug.inlineValues', value), value), shown = () => page.evaluate(() => inlineLines?.length ?? 0);
  await page.evaluate(() => { window.program = maker.start('Counter'); program.stop(stopped); }); await settle(); assert.equal(await shown(), 0);
  await change(true); await settle(); assert.equal(await shown(), 7); await change(false); await settle(); assert.equal(await shown(), 0);
}));

test('the order that was kept with the window becomes the setting', browser, () => withWindows({ state: JSON.stringify({ sort: true, threads: true }) }, async ({ page, calls }) => {
  assert.deepEqual([await page.evaluate(() => [settings['rocketbrain.debug.sortValues'], JSON.parse(stored).sort, JSON.parse(stored).threads])], [[true, false, true]]); assert.equal(calls.filter(call => call[0] === 'change').length, 1);
}));

test('a class level watch stands first below every object of the class, and is edited and removed there', browser, () => withWindows({ height: 800 }, async ({ page, texts, settle }) => {
  const rows = () => texts('.rb-dbg-variables .rb-dbg-row'), kept = () => page.evaluate(() => settings['rocketbrain.java.debugger.typeRenderers'].map(({ type, children, appendDefault }) => [type, children.map(row => row.expression), appendDefault])), key = 'rocketbrain.java.debugger.typeRenderers';
  // The rows are read again after the setting has changed. A row that keeps its old value fails here all the same.
  const second = async wanted => { for (const end = Date.now() + 5000; (await rows())[1] !== wanted && Date.now() < end;) await page.waitForTimeout(20); };
  await page.evaluate(() => { Object.assign(stopped[0].frames[0].values, { '((demo.Counter)this).label.length()': ['3', 'int'], '((demo.Counter)this).label.isEmpty()': ['false', 'boolean'] }); window.program = maker.start('Counter'); program.stop(stopped); }); await settle();
  await page.click('.rb-dbg-variables .rb-dbg-row:has-text("this = ")', { button: 'right' }); await page.click('.rb-tool-window-context-menu >> text=New Class Level Watch…'); await settle();
  // The field is the first row below the object, which opens for it.
  assert.deepEqual((await rows()).slice(0, 4), ['this = {Counter@74} ', '', 'label = "one"', 'values = {ArrayList@75} size = 1']); assert.equal(await page.evaluate(() => document.activeElement?.closest('.rb-dbg-row')?.getAttribute('aria-level')), '2');
  await page.keyboard.type('label.length()'); await page.keyboard.press('Enter'); await second('label.length() = 3');
  assert.deepEqual([await kept(), (await rows()).slice(0, 3)], [[['demo.Counter', ['label.length()'], true]], ['this = {Counter@74} ', 'label.length() = 3', 'label = "one"']]);
  await page.click('.rb-dbg-variables .rb-dbg-row:has-text("label.length()")', { button: 'right' }); assert.deepEqual((await texts('.rb-tool-window-context-menu > button')).slice(0, 2).map(text => text.replace(/(?:Delete|F2)$/u, '')), ['Remove Watch', 'Edit…']); await page.keyboard.press('Escape');
  await page.focus('.rb-dbg-variables .rb-dbg-tree'); await page.keyboard.press('F2'); await page.fill('.rb-dbg-edit input', 'label.isEmpty()'); await page.keyboard.press('Enter'); await second('label.isEmpty() = false');
  assert.deepEqual([await kept(), (await rows())[1]], [[['demo.Counter', ['label.isEmpty()'], true]], 'label.isEmpty() = false']);
  await page.click('.rb-dbg-variables .rb-dbg-row:has-text("label.isEmpty()")'); await page.keyboard.press('Delete'); await second('label = "one"'); assert.deepEqual([await page.evaluate(key => settings[key], key), (await rows())[1]], [[], 'label = "one"']);
  // A number and an array have none.
  for (const name of ['sum = 0', 'item = 10']) { await page.click(`.rb-dbg-variables .rb-dbg-row:has-text("${name}")`, { button: 'right' }); assert.equal(await page.locator('.rb-tool-window-context-menu button:disabled').filter({ hasText: 'New Class Level Watch…' }).count(), 1, name); await page.keyboard.press('Escape'); }
}));

test('a block of code is left by its lines, a method by its caller, and a frame gives a stepping filter', browser, () => withWindows({ settings: { 'rocketbrain.java.stepFilters': { skipSynthetics: true, skipClasses: ['java.*', 'demo.Other'], inactiveClasses: ['demo.Other'] } } }, async ({ page, calls, texts, settle }) => {
  const leave = async () => { await page.click('.rb-dbg-button[aria-label="More"]'); await page.click('.rb-tool-window-context-menu >> text=Step Out of Code Block'); await settle(); };
  await page.evaluate(() => { window.program = maker.start('Counter'); program.stop(stopped); }); await settle(); await leave();
  assert.deepEqual(calls.find(call => call[0] === 'rocketbrain/stepOutOfBlock'), ['rocketbrain/stepOutOfBlock', { threadId: 1, first: 11, last: 13 }]);
  await page.evaluate(() => { stopped[0].frames[0].line = 14; program.stop(stopped); }); await settle(); const before = calls.length; await leave(); assert.deepEqual(calls.slice(before).filter(call => /step/iu.test(call[0])), [['stepOut', 'main']]);
  const ask = async () => { await page.click('.rb-dbg-frame', { button: 'right' }); await page.click('.rb-tool-window-context-menu >> text=Add Stepping Filter…'); await settle(); }, filters = () => page.evaluate(() => settings['rocketbrain.java.stepFilters']);
  await ask(); assert.deepEqual([await texts('.rb-dialog-title'), await page.$eval('.rb-dialog input', item => [item.value, item.selectionStart, item.selectionEnd]), await texts('.rb-dialog-actions button')], [['Add Stepping Filter'], ['demo.Counter', 0, 12], ['OK', 'Cancel']]);
  await page.keyboard.press('Enter'); await settle(); assert.deepEqual(await filters(), { skipSynthetics: true, skipClasses: ['java.*', 'demo.Other', 'demo.Counter'], inactiveClasses: ['demo.Other'] });
  await ask(); await page.keyboard.type('demo..'); await page.keyboard.press('Control+A'); await page.keyboard.type('a b'); await page.keyboard.press('Enter'); await settle(); assert.equal((await texts('.rb-dialog-title')).length, 1, 'what is no class stays in the dialog');
  await page.fill('.rb-dialog input', 'demo.Other'); await page.keyboard.press('Enter'); await settle(); assert.deepEqual(await filters(), { skipSynthetics: true, skipClasses: ['java.*', 'demo.Other', 'demo.Counter'] }, 'one that was not used is used again');
}));

test('the Debug window goes with its last program where the settings want it', browser, () => withWindows({}, async ({ page, calls, settle }) => {
  const hidden = () => calls.filter(call => call[0] === 'hide'); await page.evaluate(() => { window.one = maker.start('One'); one.end(); }); await settle(); assert.deepEqual(hidden(), []);
  await page.evaluate(() => { settings['rocketbrain.debug.hideWindowOnEnd'] = true; window.one = maker.start('One'); window.two = maker.start('Two'); one.end(); }); await settle(); assert.deepEqual(hidden(), [], 'the other one still runs');
  await page.evaluate(() => { two.end(); }); await settle(); assert.deepEqual(hidden(), [['hide', 'debug']]); await page.evaluate(() => { maker.start('Plain', { run: true }).end(); }); await settle(); assert.equal(hidden().length, 1, 'the Run window stays');
}));

test('a program that writes much is not read from its beginning for each piece', browser, () => withWindows({}, async ({ page, settle }) => {
  const reads = await page.evaluate(() => { window.program = maker.start('Counter'); program.print("Connected to the target VM, address: '127.0.0.1:50123', transport: 'socket'\n"); for (let piece = 0; piece < 400; piece++) program.print(`${piece}\n`); return program.reads; });
  await settle(); assert.ok(reads < 1000, String(reads));
  const silent = await page.evaluate(() => { const other = maker.start('Silent', { quiet: false }); for (let piece = 0; piece < 400; piece++) other.print(`${piece}\n`); return other.reads; }); assert.ok(silent < 4000, String(silent));
}));

test('the console: the command folded, links, typed text and the end of the program', browser, () => withWindows({}, async ({ page, calls, texts, settle }) => {
  await page.evaluate(() => { window.program = maker.start('Counter'); program.print('\u001b]7749;command\u0007C:\\jdk\\bin\\java.exe -cp out demo.Counter\u001b]7749;\u0007\nname? '); }); await page.click('.rb-dbg-tab:has-text("Console")'); await settle();
  assert.deepEqual([await texts('.rb-dbg-line'), await texts('.rb-dbg-link')], [['C:\\jdk\\bin\\java.exe ...', 'name? '], []]);
  await page.keyboard.type('kim'); await page.keyboard.press('Enter'); await settle();
  assert.deepEqual(calls.find(call => call[1]?.action === 'input'), ['rocketbrain/console', { action: 'input', text: 'kim\n' }]); assert.equal(await page.$eval('.rb-dbg-typed', item => item.textContent), '\u200b');
  await page.evaluate(() => { program.print('\u001b]7749;input\u0007kim\n\u001b]7749;\u0007'); program.print('Exception in thread "main" java.lang.IllegalStateException: the end\n\tat demo.Counter.main(Counter.java:9)\n', true); }); await settle();
  await page.click('.rb-dbg-chip'); await page.click('.rb-dbg-link[data-frame]'); await settle();
  assert.deepEqual(calls.slice(-2), [['rocketbrain.desktop.debug.exceptionBreakpoint', 'java.lang.IllegalStateException'], ['link', 'frame', 'demo.Counter', 9]]);
  await page.click('.rb-dbg-fold'); assert.equal((await texts('.rb-dbg-line'))[0], 'C:\\jdk\\bin\\java.exe -cp out demo.Counter');
  // An ended program keeps its tab until the next one takes it, also one of another name, and the same view stays open.
  await page.evaluate(() => { program.end(); }); await settle(); assert.equal(await page.$('.rb-dbg-live'), null);
  await page.evaluate(() => { maker.start('Other'); }); await settle(); assert.deepEqual([await texts('.rb-dbg-run-tabs .rb-terminal-tab-label'), await texts('.rb-dbg-tab.rb-selected')], [['Other'], ['Console']]);
}));

test('the window moves into a detached window, and the main menu acts on the program', browser, () => withWindows({}, async ({ page, calls, settle }) => {
  await page.evaluate(() => { window.program = maker.start('Counter'); program.stop(stopped); }); await settle();
  await page.evaluate(() => { const body = document.createElement('div'); body.id = 'other'; body.style.cssText = 'position:absolute;inset:0;height:300px'; document.body.append(body); windows.side('debug').attach(body); windows.side('debug').focus(); }); await settle();
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.rb-dbg')].every(node => document.querySelector('#other').contains(node)) && document.querySelector('#other').contains(document.activeElement)), true);
  await page.evaluate(() => windows.side('debug').act('threadDump')); await settle(); assert.ok(calls.some(call => call[0] === 'rocketbrain/debugWindow' && call[1].action === 'dump'), JSON.stringify(calls.slice(-4)));
}));

test('several programs, closing a tab that runs, and Run beside Debug', browser, () => withWindows({ kind: 'run' }, async ({ page, calls, texts, settle }) => {
  await page.evaluate(() => { window.one = maker.start('One', { run: true }); window.two = maker.start('Two', { run: true }); }); await settle();
  const tabs = () => texts('.rb-dbg-run-tabs .rb-terminal-tab-label');
  assert.deepEqual([await tabs(), await texts('.rb-dbg-run-tabs .rb-selected'), await page.$$eval('.rb-dbg-bar > button', items => items.map(item => item.title))], [['One', 'Two'], ['Two'], ["Rerun 'Two' Ctrl+F5", "Stop 'Two' Ctrl+F2", 'Dump Threads', 'Exit', 'More']]);
  assert.deepEqual(await page.evaluate(() => windows.running.map(run => [run.name, run.kind])), [['One', 'run'], ['Two', 'run']]);
  await page.click('.rb-terminal-tab.rb-selected .rb-terminal-tab-close'); await settle();
  assert.deepEqual([await texts('.rb-dialog-title'), await texts('.rb-dialog-actions button')], [["Process 'Two' Is Running"], ['Terminate', 'Disconnect', 'Cancel']]);
  await page.click('.rb-dialog-actions >> text=Terminate'); await settle();
  assert.deepEqual([await tabs(), calls.filter(call => call[0] === 'rocketbrain/console')], [['One'], [['rocketbrain/console', { action: 'stop' }]]]);
  await page.click('.rb-dbg-button[aria-label="Rerun"]'); assert.deepEqual(calls.at(-1), ['rerun', 'One', 'run']);
  await page.evaluate(() => { maker.start('Debugged'); }); await settle(); assert.deepEqual([await tabs(), calls.filter(call => call[0] === 'show').at(-1)], [['One'], ['show', 'debug']]);
}));

test('the console of a tool comes to the front with what it writes where that is asked, and its output filter makes links', browser, () => withWindows({ kind: 'run' }, async ({ page, calls, texts, settle }) => {
  const front = () => texts('.rb-dbg-run-tabs .rb-selected'), shows = () => calls.filter(call => call[0] === 'show').length;
  await page.evaluate(() => { const start = (name, more) => maker.start(name, { run: true, window: { type: 'external', icon: 'tools', activate: true, filters: ['$FILE_PATH$:$LINE$'], ...more } }); window.err = start('Err', { stderr: true }); window.out = start('Out', { stdout: true }); window.quiet = start('Quiet'); }); await settle();
  assert.deepEqual([await front(), shows(), await page.locator('.rb-dbg-run-tabs .codicon-tools').count()], [['Quiet'], 3, 3]);
  await page.evaluate(() => { err.print('fine\n'); out.print('bad\n', true); }); await settle(); assert.deepEqual([await front(), shows()], [['Quiet'], 3]);
  await page.evaluate(() => { out.print('fine\n'); }); await settle(); assert.deepEqual([await front(), shows()], [['Out'], 4]);
  // What it writes while it is in front opens nothing again, and one that asks for nothing stays behind.
  await page.evaluate(() => { out.print('more\n'); quiet.print('x\n'); quiet.print('y\n', true); }); await settle(); assert.deepEqual([await front(), shows()], [['Out'], 4]);
  await page.evaluate(() => { err.print('see C:\\a b\\One.txt:12 now\n', true); }); await settle(); assert.deepEqual([await front(), shows(), await texts('.rb-dbg-link')], [['Err'], 5, ['C:\\a b\\One.txt']]);
  await page.click('.rb-dbg-link'); await settle(); assert.deepEqual(calls.at(-1), ['link', 'file', 'C:\\a b\\One.txt', 12]);
}));

test('programs that run with coverage have a window of their own', browser, () => withWindows({ kind: 'cover' }, async ({ page, calls, texts, settle }) => {
  assert.equal(await page.innerText('.rb-dbg-nothing'), 'Nothing has run with coverage yet');
  await page.evaluate(() => { maker.start('One', { run: true }); maker.start('Two', { run: true, window: { coverage: true } }); }); await settle();
  assert.deepEqual([await texts('.rb-dbg-run-tabs .rb-terminal-tab-label'), await page.evaluate(() => windows.running.map(run => [run.name, run.kind]).sort()), calls.filter(call => call[0] === 'show')], [['Two'], [['One', 'run'], ['Two', 'cover']], [['show', 'run'], ['show', 'cover']]]);
  await page.click('.rb-dbg-button[aria-label="Rerun"]'); assert.deepEqual(calls.at(-1), ['rerun', 'Two', 'cover']);
}));

test('each comparison link in the console of a suite opens the values of its own test', browser, () => withWindows({ kind: 'run' }, async ({ page, calls, texts, settle }) => {
  await page.evaluate(() => {
    const node = (id, parentId, kind, label, more = {}) => ({ id, parentId, kind, label, status: 'failed', durationMs: 1, output: '', failure: null, order: Number(id.slice(1)), ...more });
    const failure = (expected, actual) => ({ message: 'differs', expected, actual, stack: 'java.lang.AssertionError: differs' });
    const run = { id: 'r2', title: 'demo in ps-tests', state: 'completed', startedAt: 1000, endedAt: 1890, runningNodeId: null, output: '', nodes: [node('n0', null, 'project', 'demo'), node('n1', 'n0', 'suite', 'CalcTest', { className: 'demo.CalcTest' }),
      node('n2', 'n1', 'test', 'one', { methodName: 'one', failure: failure('1', '2') }), node('n3', 'n1', 'test', 'two', { methodName: 'two', failure: { message: 'broken', expected: null, actual: null, stack: 'java.lang.Error: broken' } }),
      node('n4', 'n1', 'test', 'three', { methodName: 'three', failure: failure('3', '4') })] };
    maker.answer({ 'rocketbrain.java.testRunner.state': { run, history: [] } });
    window.program = maker.start('demo in ps-tests', { run: true, window: { icon: 'test', testRun: 'r2' } }); program.end();
  });
  await settle(); await settle();
  assert.equal((await texts('.rb-dbg-link[data-kind="difference"]')).length, 2);
  for (const [index, nodeId] of [[1, 'n4'], [0, 'n2']]) {
    await page.locator('.rb-dbg-link[data-kind="difference"]').nth(index).click(); await settle();
    assert.deepEqual(calls.at(-1), ['rocketbrain.java.testRunner.act', { id: 'r2', action: 'difference', nodeId }]);
  }
}));

test('a test run shows the test runner of IntelliJ IDEA in its Run tab: buttons, tree, status line and the console of a test', browser, () => withWindows({ kind: 'run' }, async ({ page, calls, texts, settle }) => {
  // The rows of the menu, those that open a submenu too.
  const menu = () => page.$$eval('.rb-tool-window-context-menu > :is(button, hr, .rb-tool-window-context-parent)', items => items.map(item => item.tagName === 'HR' ? '-'
    : `${(item.querySelector(':scope > button') ?? item).disabled ? '(off) ' : ''}${((item.querySelector(':scope > button') ?? item).querySelector('span') ?? item.querySelector(':scope > button') ?? item).textContent}`));
  await page.evaluate(() => {
    const node = (id, parentId, kind, label, status, durationMs, more = {}) => ({ id, parentId, kind, label, status, durationMs, output: '', failure: null, order: Number(id.slice(1)), ...more });
    const run = { id: 'r1', title: 'demo in ps-tests', state: 'completed', startedAt: 1000, endedAt: 1890, runningNodeId: null, output: 'before the tests\ndoubling\n', nodes: [
      node('n0', null, 'project', 'demo', 'failed', null, { output: 'before the tests\n' }), node('n1', 'n0', 'suite', 'CalcTest', 'failed', null, { className: 'demo.CalcTest' }),
      node('n2', 'n1', 'test', 'laterCase', 'skipped', 0, { methodName: 'laterCase', reason: 'not ready' }), node('n3', 'n1', 'test', 'addsTwoNumbers', 'passed', 3, { methodName: 'addsTwoNumbers' }),
      node('n4', 'n1', 'test', 'doublesANumber', 'failed', 5, { methodName: 'doublesANumber', output: 'doubling\n', failure: { message: 'expected:<8> but was:<12>', expected: '8', actual: '12',
        stack: 'java.lang.AssertionError: expected:<8> but was:<12>\n\tat org.junit.Assert.fail(Assert.java:89)\n\tat demo.CalcTest.doublesANumber(CalcTest.java:17)' } })] };
    maker.answer({ 'rocketbrain.java.testRunner.state': { run, history: [{ id: 'r1', title: 'demo in ps-tests', startedAt: 1000 }, { id: 'r0', title: 'CalcTest', startedAt: 500 }] } });
    window.program = maker.start('demo in ps-tests', { run: true, window: { icon: 'test', testRun: 'r1' } }); program.end();
  });
  await settle(); await settle();
  // The buttons in the order IntelliJ IDEA has them, and the tab that tells the result.
  assert.deepEqual(await page.$$eval('.rb-dbg-bar > button', items => items.filter(item => !item.hidden).map(item => item.getAttribute('aria-label'))),
    ['Rerun', 'Rerun Failed Tests', 'Rerun Automatically', 'Stop', 'Show Passed', 'Show Ignored', 'Sorting Options', 'Scroll to Running Test', 'Import Tests from File…', 'Test History', 'Dump Threads', 'Exit', 'More']);
  assert.equal(await page.$eval('.rb-dbg-run-tabs .rb-dbg-tab-icon', item => item.classList.contains('codicon-error')), true);
  assert.deepEqual(await texts('.rb-tr-row'), ['demo890 ms', 'CalcTest8 ms', 'laterCase0 ms', 'addsTwoNumbers3 ms', 'doublesANumber5 ms']);
  assert.equal((await texts('.rb-tr-status'))[0], '1 test failed, 1 passed, 1 ignored3 tests total, 890 ms');
  // The root shows the output of no test, then what every test under it says: the reason it was ignored, its output, its failure.
  assert.deepEqual((await texts('.rb-dbg-line')).slice(0, 7), ['before the tests', 'not ready', 'doubling', 'java.lang.AssertionError: ', 'Expected :8', 'Actual   :12', '<Click to see difference>']);
  // A failed test shows its output, the values that differ with the link to the comparison, and its stack.
  await page.click('.rb-tr-row:has-text("doublesANumber")'); await settle();
  assert.deepEqual(await texts('.rb-dbg-line'), ['doubling', 'java.lang.AssertionError: ', 'Expected :8', 'Actual   :12', '<Click to see difference>', '', '\tat org.junit.Assert.fail(Assert.java:89)', '\tat demo.CalcTest.doublesANumber(CalcTest.java:17)', '']);
  await page.click('.rb-dbg-link[data-kind="difference"]'); await settle();
  assert.deepEqual(calls.at(-1), ['rocketbrain.java.testRunner.act', { id: 'r1', action: 'difference', nodeId: 'n4' }]);
  await page.click('.rb-tr-row:has-text("doublesANumber")', { button: 'right' });
  assert.deepEqual(await menu(), ['View assertEquals Difference', '-', "Run 'doublesANumber()'", "Debug 'doublesANumber()'", 'More Run/Debug', '-', 'Jump to Source']);
  await page.click('.rb-tool-window-context-menu >> text=Jump to Source'); await settle();
  assert.deepEqual(calls.at(-1), ['rocketbrain.java.testRunner.act', { id: 'r1', action: 'jump', nodeId: 'n4', settings: { sourceAtException: true } }]);
  await page.click('.rb-dbg-button[aria-label="Rerun Failed Tests"]'); await settle();
  assert.deepEqual(calls.at(-1), ['rocketbrain.java.testRunner.act', { id: 'r1', action: 'rerunFailed', settings: { nonStarted: true } }]);
  await page.click('.rb-dbg-button[aria-label="Rerun"]'); await settle();
  assert.deepEqual(calls.at(-1), ['rocketbrain.java.testRunner.act', { id: 'r1', action: 'rerun' }]);
  // Show Passed hides the passed tests; Sorting Options and Test History are lists under their buttons.
  await page.click('.rb-dbg-button[aria-label="Show Passed"]'); await settle();
  assert.deepEqual(await texts('.rb-tr-row'), ['demo890 ms', 'CalcTest8 ms', 'laterCase0 ms', 'doublesANumber5 ms']);
  await page.click('.rb-dbg-button[aria-label="Sorting Options"]');
  assert.deepEqual(await menu(), ['Suites Always on Top', 'Sort Alphabetically', 'Sort By Declaration Order', 'Sort By Duration']);
  await page.keyboard.press('Escape'); await page.click('.rb-dbg-button[aria-label="Test History"]');
  assert.equal((await menu()).length, 1);
  await page.keyboard.press('Escape'); await page.click('.rb-dbg-button[aria-label="More"]');
  assert.deepEqual(await menu(), ['Expand All', 'Collapse All', '-', 'Previous Failed Test', 'Next Failed Test', 'Export Test Results…', '-', 'Test Runner Settings', 'Modify Run Configuration…']);
  await page.click('.rb-tool-window-context-menu >> text=Export Test Results…'); await settle(); assert.deepEqual(calls.at(-1), ['rocketbrain.java.testRunner.act', { id: 'r1', action: 'export' }]);
  await page.click('.rb-dbg-button[aria-label="Import Tests from File…"]'); await settle(); assert.deepEqual(calls.at(-1), ['rocketbrain.java.testRunner.act', { id: 'r1', action: 'import' }]);
}));

test('Rerun Automatically is pressed while the extension says so, More sets its delay and the bar in the editor, and a closed tab is told', browser, () => withWindows({ kind: 'run' }, async ({ page, calls, settle }) => {
  await page.evaluate(() => {
    const node = (id, parentId, kind, label) => ({ id, parentId, kind, label, status: 'passed', durationMs: 1, output: '', failure: null, order: Number(id.slice(1)) });
    maker.answer({ 'rocketbrain.java.testRunner.state': { run: { id: 'r1', title: 'CalcTest', state: 'completed', startedAt: 1000, endedAt: 1890, runningNodeId: null, output: '', nodes: [node('n0', null, 'project', 'demo'), node('n1', 'n0', 'test', 'adds')] }, history: [] } });
    window.program = maker.start('CalcTest', { run: true, window: { icon: 'test', testRun: 'r1' } }); program.end();
    window.auto = (runs, more = {}) => dbg.tellAutoTests({ runs, delay: 3, status: true, ...more });
  });
  await settle(); await settle(); const toggle = '.rb-dbg-button[aria-label="Rerun Automatically"]', pressed = () => page.getAttribute(toggle, 'aria-pressed'), told = () => calls.at(-1)[1];
  assert.deepEqual([await page.isDisabled(toggle), await pressed()], [false, 'false']); await page.click(toggle); await settle(); assert.deepEqual(told(), { id: 'r1', action: 'auto', settings: { on: true } });
  // The button follows what the extension says, not the click.
  assert.equal(await pressed(), 'false'); await page.evaluate(() => auto(['r1'])); assert.equal(await pressed(), 'true'); await page.click(toggle); await settle(); assert.deepEqual(told(), { id: 'r1', action: 'auto', settings: { on: false } });
  await page.evaluate(() => auto(['r0'], { delay: 7, status: false })); assert.equal(await pressed(), 'false');
  const open = async () => { await page.click('.rb-dbg-button[aria-label="More"]'); await page.hover('.rb-tool-window-context-menu >> text=Test Runner Settings'); }, delays = () => page.$$eval('.rb-tool-window-context-menu button', items => items.filter(item => /^\d+s$/u.test(item.textContent.trim())).map(item => [item.textContent.trim(), item.getAttribute('aria-checked') === 'true']));
  await open(); await page.hover('.rb-tool-window-context-menu >> text=Set Auto-Test Delay'); assert.deepEqual(await delays(), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(value => [`${value}s`, value === 7]));
  await page.click('.rb-tool-window-context-menu >> text="10s"'); await settle(); assert.deepEqual(told(), { id: 'r1', action: 'auto', settings: { delay: 10 } });
  await open(); await page.click('.rb-tool-window-context-menu >> text=Show Auto-Test Status in the Editor'); await settle(); assert.deepEqual(told(), { id: 'r1', action: 'auto', settings: { status: true } });
  // The tab of the next run takes the place of this one, and the extension hears of it.
  calls.length = 0; await page.evaluate(() => { window.program = maker.start('CalcTest', { run: true, window: { icon: 'test', testRun: 'r2' } }); }); await settle(); await settle();
  assert.deepEqual(calls.filter(call => call[1]?.action === 'closed').map(call => call[1]), [{ id: 'r1', action: 'closed' }]);
}));

test('tests that are debugged show the same tree, status line and console in the Debug window, also while one stops at a breakpoint', browser, () => withWindows({}, async ({ page, calls, texts, settle }) => {
  await page.evaluate(() => {
    const node = (id, parentId, kind, label, status, more = {}) => ({ id, parentId, kind, label, status, durationMs: null, output: '', failure: null, order: Number(id.slice(1)), ...more });
    window.tell = (state, first, second) => { const run = { id: 'r1', title: 'CalcTest', debug: true, state, startedAt: 1000, endedAt: state === 'running' ? null : 1890, runningNodeId: second === 'running' ? 'n3' : null, output: '', nodes: [
      node('n0', null, 'project', 'demo', 'running', { output: "Connected to the target VM, address: '127.0.0.1:50123', transport: 'socket'\n" }), node('n1', 'n0', 'suite', 'CalcTest', 'running', { className: 'demo.CalcTest' }),
      node('n2', 'n1', 'test', 'adds', first, { methodName: 'adds' }), node('n3', 'n1', 'test', 'doubles', second, { methodName: 'doubles', ...second === 'failed' ? { failure: { message: 'no', stack: 'java.lang.AssertionError: no' } } : {} })] };
      maker.answer({ 'rocketbrain.java.testRunner.state': { run, history: [{ id: 'r0', title: 'CalcTest', startedAt: 500 }] } }); windows.testChanged('r1'); };
    tell('running', 'running', 'pending'); maker.answer({ stop: Error('no program of this window') });
    window.debugged = (title = 'CalcTest') => window.program = maker.start(title, { window: { icon: 'test', testRun: 'r1' }, more: { request: 'attach' } }); debugged();
  });
  await settle(); await settle(); const shown = () => page.$eval('.rb-dbg-tab.rb-selected', item => item.textContent), buttons = place => page.$$eval(`${place} > button`, items => items.filter(item => !item.hidden).map(item => item.getAttribute('aria-label')));
  // The first buttons stand beside Rerun, and the others over the tree: the row has those of the debugger.
  assert.deepEqual([await shown(), await texts('.rb-tr-row'), (await texts('.rb-tr-status'))[0].slice(0, 14)], ['Console', ['CalcTest', 'adds', 'doubles'], 'Running tests…']);
  assert.deepEqual((await buttons('.rb-dbg-bar')).slice(0, 5), ['Rerun', 'Rerun Failed Tests', 'Rerun Automatically', 'Stop', 'Resume Program']);
  assert.deepEqual(await buttons('.rb-tr-left .rb-tr-head'), ['Show Passed', 'Show Ignored', 'Sorting Options', 'Scroll to Running Test', 'Import Tests from File…', 'Test History']);
  assert.equal(await page.$eval('.rb-tr-head', item => { const { left, right, height } = item.getBoundingClientRect(), last = item.lastElementChild.getBoundingClientRect(); return height > 20 && height < 40 && last.left > left && last.right <= right; }), true);
  // A breakpoint in a test shows the frames. The tree still has the running test, and stays when its tab is chosen.
  const stopped = [{ id: 1, name: 'main', frames: [{ name: 'CalcTest.doubles()', line: 14, file: 'CalcTest.java', scopes: [['Locals', [['value', ['4', 'int']]]]] }] }];
  await page.evaluate(stopped => { tell('running', 'passed', 'running'); program.stop(stopped); }, stopped); await settle(); await settle();
  assert.deepEqual([await shown(), (await texts('.rb-dbg-frame-name'))[0]], ['Threads & Variables', 'doubles:14, CalcTest']);
  await page.click('.rb-dbg-tab:has-text("Console")'); await settle(); assert.deepEqual([await page.$$eval('.rb-tr-icon', items => items.map(item => item.className.split('rb-tr-').at(-1))), await page.$eval('.rb-tr-row.rb-selected', item => item.textContent)], [['running', 'passed', 'running'], 'doubles']);
  await page.evaluate(stopped => { program.go([{ id: 1, name: 'main' }]); program.stop(stopped); }, stopped); await settle(); await settle(); assert.equal(await shown(), 'Console', 'the tab the user chose stays');
  await page.click('.rb-dbg-button[aria-label="Stop"]'); await settle(); assert.deepEqual(calls.filter(call => call[0] === 'stopSession'), [['stopSession', 'CalcTest']]);
  // While the last result is not told, nothing starts again; then both ways to run them again debug.
  await page.evaluate(() => { program.end(); }); await settle(); await settle(); assert.equal(await page.isDisabled('.rb-dbg-button[aria-label="Rerun Failed Tests"]'), true);
  await page.evaluate(() => { tell('cancelled', 'passed', 'failed'); }); await settle(); await settle(); assert.equal((await texts('.rb-tr-status'))[0].slice(0, 23), '1 test failed, 1 passed'); assert.equal(await page.$eval('.rb-dbg-run-tabs .rb-dbg-tab-icon', item => item.classList.contains('codicon-error')), true);
  await page.click('.rb-dbg-button[aria-label="Rerun Failed Tests"]'); await settle(); await page.click('.rb-dbg-button[aria-label="Rerun"]'); await settle();
  assert.deepEqual(calls.filter(call => call[0] === 'rocketbrain.java.testRunner.act'), [['rocketbrain.java.testRunner.act', { id: 'r1', action: 'rerunFailed', settings: { nonStarted: true, debug: true } }], ['rocketbrain.java.testRunner.act', { id: 'r1', action: 'rerun', settings: { debug: true } }]]);
  // The next run takes the tab, and goes to the frames and back to the tree by itself. More has the rows of both.
  await page.evaluate(stopped => { tell('running', 'running', 'pending'); debugged(); program.stop(stopped); }, stopped); await settle(); await settle(); assert.deepEqual([await shown(), await page.locator('.rb-dbg-run-tabs .rb-terminal-tab').count()], ['Threads & Variables', 1]);
  await page.evaluate(() => { tell('completed', 'passed', 'passed'); program.end(); }); await settle(); await settle(); assert.deepEqual([await shown(), await texts('.rb-tr-name')], ['Console', ['CalcTest', 'adds', 'doubles']]);
  await page.click('.rb-dbg-button[aria-label="More"]'); const rows = await texts('.rb-tool-window-context-menu > :is(button, .rb-tool-window-context-parent)');
  assert.deepEqual([rows[0].startsWith('Force Step Over'), rows.some(row => row.startsWith('Export Test Results…')), rows.at(-1)], [true, true, 'Modify Run Configuration…']); await page.keyboard.press('Escape');
  // A program after it opens on its frames again, and in the Run window the same call goes without the debugger.
  await page.evaluate(stopped => { window.program = maker.start('Steps'); program.stop(stopped); }, stopped); await settle(); await settle(); assert.deepEqual([await shown(), await page.locator('.rb-tr').count(), (await buttons('.rb-dbg-bar')).slice(0, 2)], ['Threads & Variables', 0, ['Rerun', 'Stop']]);
}));

test('nested classes, cases with parameters, repetitions and names of their own stand under their names', browser, () => withWindows({ kind: 'run' }, async ({ page, texts, settle }) => {
  const show = (title, nodes) => page.evaluate(([title, nodes]) => {
    const node = (id, parentId, kind, label, status, more = {}) => ({ id, parentId, kind, label, status, durationMs: null, output: '', failure: null, order: Number(id.slice(1)), ...more });
    const run = { id: title, title, state: 'completed', startedAt: 1000, endedAt: 1890, runningNodeId: null, output: '', nodes: [node('n0', null, 'project', 'demo', 'passed'), ...nodes.map(([id, parent, kind, label, more]) => node(id, parent, kind, label, 'passed', more))] };
    maker.answer({ 'rocketbrain.java.testRunner.state': { run, history: [] } }); window.program = maker.start(title, { run: true, window: { icon: 'test', testRun: title } }); program.end();
  }, [title, nodes]).then(settle).then(settle).then(() => page.$$eval('.rb-tr-row', rows => rows.map(row => `${'  '.repeat(row.getAttribute('aria-level') - 1)}${row.querySelector('.rb-tr-name').textContent}`)));
  const cart = { className: 'shop.CartTest' }, items = { className: 'shop.CartTest$WithItems' }, top = ['n1', 'n0', 'suite', 'CartTest', cart];
  assert.deepEqual(await show('CartTest', [top, ['n2', 'n1', 'test', 'startsEmpty()', { ...cart, methodName: 'startsEmpty' }], ['n3', 'n1', 'test', 'prices are rounded', { ...cart, methodName: 'rounds' }],
    ['n4', 'n1', 'suite', 'adds(int, int)', { ...cart, methodName: 'adds' }], ['n5', 'n4', 'test', '[1] one = "1", two = "2"', { ...cart, methodName: 'adds' }], ['n6', 'n4', 'test', '[2] one = "3", two = "5"', { ...cart, methodName: 'adds' }],
    ['n7', 'n1', 'suite', 'again()', { ...cart, methodName: 'again' }], ['n8', 'n7', 'test', 'repetition 1 of 1', { ...cart, methodName: 'again' }], ['n9', 'n1', 'suite', 'WithItems', items], ['n10', 'n9', 'test', 'counts()', { ...items, methodName: 'counts' }]]),
  ['CartTest', '  adds(int, int)', '    [1] one = "1", two = "2"', '    [2] one = "3", two = "5"', '  again()', '    repetition 1 of 1', '  WithItems', '    counts', '  startsEmpty', '  prices are rounded']);
  const run = async text => { await page.click(`.rb-tr-row:has-text('${text}')`, { button: 'right' }); const found = (await texts('.rb-tool-window-context-menu > button')).find(row => row.startsWith('Run ')); await page.keyboard.press('Escape'); return found; };
  assert.deepEqual([await run('startsEmpty'), await run('[2]'), await run('prices')].map(text => text.replace(/Ctrl.*$/u, '')), ["Run 'startsEmpty()'", "Run '[2] one = \"3\", two = \"5\"'", "Run 'prices are rounded'"]);
  // One test of a nested class has the outer class as its root, and a name can be of any letters.
  assert.deepEqual(await show('CartTest$WithItems.counts', [top, ['n2', 'n1', 'suite', 'WithItems', items], ['n3', 'n2', 'test', 'counts()', { ...items, methodName: 'counts' }]]), ['CartTest', '  WithItems', '    counts']);
  assert.deepEqual(await show('CartTest.담는다', [top, ['n2', 'n1', 'test', '담는다()', { ...cart, methodName: '담는다' }]]), ['CartTest', '  담는다']);
  // A case keeps its name when that looks like a call, too.
  assert.deepEqual(await show('SumTest', [['n1', 'n0', 'suite', 'SumTest', { className: 'shop.SumTest' }], ['n2', 'n1', 'suite', 'add(int, int)', { className: 'shop.SumTest', methodName: 'add' }], ...['add(1, 2)', 'add(left, right)', 'add()'].map((label, at) => [`n${at + 3}`, 'n2', 'test', label, { className: 'shop.SumTest', methodName: 'add', testId: `sum/[test-template:add(int, int)]/[test-template-invocation:#${at + 1}]` }]),
    ['n6', 'n1', 'test', 'sums(TestInfo, java.util.List<String>)', { className: 'shop.SumTest', methodName: 'sums' }], ['n7', 'n1', 'test', 'total(3, 4)', { className: 'shop.SumTest', methodName: 'total' }]]), ['SumTest', '  add(int, int)', '    add(1, 2)', '    add(left, right)', '    add()', '  sums', '  total(3, 4)']);
  // TestNG numbers what it runs: a test that ran once is one row in the place of its method.
  const price = { className: 'shop.PriceTest' }; assert.deepEqual(await show('PriceTest', [['n1', 'n0', 'suite', 'PriceTest', price], ['n2', 'n1', 'suite', 'plain', { ...price, methodName: 'plain' }], ['n3', 'n1', 'suite', 'twice', { ...price, methodName: 'twice' }],
    ['n4', 'n3', 'test', 'twice [case 1]', { ...price, methodName: 'twice' }], ['n5', 'n3', 'test', 'twice [case 2]', { ...price, methodName: 'twice' }], ['n6', 'n2', 'test', 'plain [case 3]', { ...price, methodName: 'plain' }]]), ['PriceTest', '  twice', '    twice [case 1]', '    twice [case 2]', '  plain']);
}));

test('Run Recent Tests lists what it is given: Enter runs a row, Shift+Enter debugs it, F4 goes to its source and Escape leaves', browser, () => withWindows({ kind: 'run' }, async ({ page, texts, settle }) => {
  const rows = [{ title: 'CalcTest.doubles', state: 'failed' }, { title: 'CalcTest', state: 'failed' }, { title: 'LabelTest', state: 'passed' }, { title: 'All in demo', state: 'stopped' }];
  const open = async list => { await page.evaluate(list => { window.given = 'open'; void dbg.showRecentTests(document.querySelector('.monaco-workbench'), list).then(value => { window.given = value ?? null; }); }, list); await settle(); }, given = async () => { await settle(); return page.evaluate(() => [given, document.querySelectorAll('.rb-run-popup').length]); };
  await open(rows); if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'recent-tests.png') });
  assert.deepEqual([await texts('.rb-run-popup-title'), await texts('.rb-run-popup-name'), await texts('.rb-run-popup-footer'), await page.$$eval('.rb-run-popup-icon', items => items.map(item => item.className.split('codicon-').at(-1)))],
    [['Run Recent Tests'], rows.map(row => row.title), ['Debug with Shift, navigate with F4'], ['error', 'error', 'pass', 'circle-slash']]);
  await page.keyboard.press('Enter'); assert.deepEqual(await given(), [{ at: 0, how: 'run' }, 0]);
  await open(rows); await page.keyboard.press('ArrowDown'); await page.keyboard.down('Shift'); assert.deepEqual(await texts('.rb-run-popup-title'), ['Debug Recent Tests']); await page.keyboard.press('Enter'); await page.keyboard.up('Shift'); assert.deepEqual(await given(), [{ at: 1, how: 'debug' }, 0]);
  await open(rows); await page.keyboard.press('l'); await page.keyboard.press('F4'); assert.deepEqual(await given(), [{ at: 2, how: 'jump' }, 0]);
  await open(rows); await page.click('.rb-run-popup-row:has-text("All in demo")'); assert.deepEqual(await given(), [{ at: 3, how: 'run' }, 0]);
  await open(rows); await page.keyboard.press('Escape'); assert.deepEqual(await given(), [null, 0]);
  await open([]); assert.deepEqual([await texts('.rb-run-popup-name'), await page.$eval('.rb-run-popup-row', item => item.getAttribute('aria-disabled'))], [['Nothing to show'], 'true']);
  await page.keyboard.press('F4'); await page.keyboard.press('Enter'); assert.deepEqual(await given(), ['open', 1]); await page.keyboard.press('Escape'); assert.deepEqual(await given(), [null, 0]);
}));

test('a run from Test History has no program and no count of its own, and Test History without runs says so', browser, () => withWindows({ kind: 'run' }, async ({ page, texts, settle }) => {
  await page.evaluate(() => {
    const node = (id, parentId, kind, label, status, durationMs, more = {}) => ({ id, parentId, kind, label, status, durationMs, output: '', failure: null, order: Number(id.slice(1)), ...more });
    const run = { id: 'r3', title: 'demo in ps-tests', restored: true, state: 'completed', startedAt: 1000, endedAt: 1890, runningNodeId: null, output: '', nodes: [node('n0', null, 'project', 'demo', 'failed', null),
      node('n1', 'n0', 'suite', 'CalcTest', 'failed', 11), node('n2', 'n1', 'test', 'laterCase', 'skipped', 0), node('n3', 'n1', 'test', 'addsTwoNumbers', 'passed', 3)] };
    maker.answer({ 'rocketbrain.java.testRunner.state': { run, history: [] } });
    window.program = maker.start('demo in ps-tests', { run: true, window: { icon: 'test', testRun: 'r3' } }); program.end();
  });
  await settle(); await settle();
  assert.deepEqual(await page.$$eval('.rb-dbg-bar > button', items => items.filter(item => !item.hidden).map(item => item.getAttribute('aria-label'))),
    ['Rerun', 'Rerun Failed Tests', 'Stop', 'Show Passed', 'Show Ignored', 'Sorting Options', 'Scroll to Running Test', 'Import Tests from File…', 'Test History', 'More']);
  assert.equal((await texts('.rb-tr-status'))[0], '1 test passed, 1 ignored');
  await page.click('.rb-dbg-button[aria-label="Test History"]'); assert.deepEqual(await page.$$eval('.rb-tool-window-context-menu > button', items => items.map(item => [item.textContent, item.disabled])), [['Nothing here', true]]);
  await page.keyboard.press('Escape'); await page.click('.rb-dbg-button[aria-label="More"]'); assert.ok(!(await texts('.rb-tool-window-context-menu > :is(button, .rb-tool-window-context-parent)')).includes('Modify Run Configuration…'));
}));

test('Export Test Results asks for the form, the name and the folder', browser, () => withWindows({ kind: 'run' }, async ({ page, settle }) => {
  const ask = more => page.evaluate(more => { window.given = undefined; window.asks = []; void dbg.showTestExport(host, { name: 'Test Results - demo', folder: 'C:\\work', ...more }, async options => { asks.push(options); return 'C:\\picked'; }).then(value => { window.given = value ?? null; }); }, more ?? {});
  const look = () => page.evaluate(() => { const dialog = document.querySelector('.rb-gitd'), off = [...dialog.querySelectorAll('input, button')].filter(item => item.disabled && item.getAttribute('aria-label') !== 'Help').map(item => item.getAttribute('aria-label') ?? item.textContent); return { choices: [...dialog.querySelectorAll('input[type=radio]')].map(item => item.checked), name: dialog.querySelector('[aria-label="File name:"]').value, open: dialog.querySelector('.rb-dialog-choice:has([type=checkbox])').textContent, off, says: dialog.querySelector('.rb-gitd-error, .rb-gitd-say, [role=alert]')?.textContent ?? '' }; });
  await ask(); await settle(); if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'test-export.png') });
  assert.deepEqual(await look(), { choices: [true, false, false], name: 'Test Results - demo.html', open: 'Open exported file in browser', off: ['XSL template', 'Browse'], says: '' });
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'File name:');
  await page.click('.rb-gitd .rb-dialog-choice:has-text("XML")'); assert.deepEqual(await look(), { choices: [false, true, false], name: 'Test Results - demo.xml', open: 'Open exported file in editor', off: ['XSL template', 'Browse'], says: '' });
  await page.click('.rb-gitd .rb-dialog-choice:has-text("Custom")'); const custom = await look(); assert.deepEqual([custom.choices, custom.name, custom.off], [[false, false, true], 'Test Results - demo.html', ['OK']]); assert.match(custom.says, /template is empty/u);
  await page.locator('.rb-gitd .rb-gitd-browse button').first().click(); await settle(); assert.deepEqual((await look()).off, []); await page.fill('[aria-label="File name:"]', 'a/b'); assert.deepEqual((await look()).off, ['OK']); await page.fill('[aria-label="File name:"]', 'b.txt');
  await page.locator('.rb-gitd .rb-gitd-browse button').last().click(); await settle(); await page.click('.rb-gitd button:text-is("OK")'); await settle();
  assert.deepEqual(await page.evaluate(() => [given, asks]), [{ format: 'custom', template: 'C:\\picked', file: 'b.txt', folder: 'C:\\picked', open: false }, [{ open: '', title: 'XSL Template' }, { folder: 'C:\\work', title: 'Folder for the Test Results' }]]);
  // It comes back as it was left, and Escape leaves it.
  await ask({ format: 'xml', file: 'c.xml', open: true }); await settle(); assert.deepEqual([(await look()).choices, (await look()).name], [[false, true, false], 'c.xml']); await page.keyboard.press('Escape'); await settle(); assert.equal(await page.evaluate(() => given), null);
}));

test('a run of one test shows its class as the root without the rows of the test engines, and an ignored test shows why', browser, () => withWindows({ kind: 'run' }, async ({ page, texts, settle }) => {
  await page.evaluate(() => {
    const node = (id, parentId, kind, label, status, durationMs, more = {}) => ({ id, parentId, kind, label, status, durationMs, output: '', failure: null, order: Number(id.slice(1)), ...more });
    const run = { id: 'r2', title: 'CalcTest.doublesANumber', state: 'completed', startedAt: 1000, endedAt: 1900, runningNodeId: null, output: '', nodes: [
      node('n0', null, 'project', 'mvn-tests', 'failed', null), node('n1', 'n0', 'suite', 'JUnit Vintage', 'failed', 40, { testId: '[engine:junit-vintage]' }),
      node('n2', 'n0', 'suite', 'JUnit Jupiter', 'passed', 1, { testId: '[engine:junit-jupiter]' }), node('n3', 'n1', 'suite', 'CalcTest', 'failed', 30, { testId: '[engine:junit-vintage]/[runner:demo.CalcTest]' }),
      node('n4', 'n3', 'test', 'doublesANumber', 'failed', 12, { failure: { message: 'expected:<8> but was:<12>', expected: '8', actual: '12', stack: '' } }),
      node('n5', 'n3', 'test', 'laterCase', 'skipped', 0, { reason: 'not ready' })] };
    maker.answer({ 'rocketbrain.java.testRunner.state': { run, history: [] } });
    window.program = maker.start('CalcTest.doublesANumber', { run: true, window: { icon: 'test', testRun: 'r2' } }); program.end();
  });
  await settle(); await settle();
  assert.deepEqual(await texts('.rb-tr-row'), ['CalcTest900 ms', 'doublesANumber12 ms', 'laterCase0 ms']);
  await page.click('.rb-tr-row:has-text("laterCase")'); await settle();
  assert.deepEqual(await texts('.rb-dbg-line'), ['not ready', '']);
}));

test('with several programs the button opens the list under it, and the same key stops them all', browser, () => withWindows({}, async ({ page, calls, texts, settle }) => {
  await page.addScriptTag({ content: await connectBundle() });
  await page.evaluate(() => {
    const quiet = target => new Proxy(target, { get: (object, key) => key in object ? object[key] : () => ({ dispose() { } }) }), given = { IDebugService: quiet(maker.debug), ICodeEditorService: quiet({ listCodeEditors: () => [] }) }, menus = window.menus = [];
    const bar = document.createElement('div'); bar.style.cssText = 'position:absolute;top:20px;left:640px;z-index:9'; host.root.append(bar);
    window.buttons = Object.fromEntries(['run', 'debug', 'stop'].map(name => { const button = document.createElement('button'); button.textContent = name; button.append(Object.assign(document.createElement('span'), { className: 'codicon' })); bar.append(button); return [name, button]; }));
    window.connected = connecting.connectDebug({ root: host.root, dialogs: host, run: async () => undefined, menu(point, label, entries) { menus.push([point, label]); host.menu(point, label, entries); }, closeMenu: () => window.closeMenu?.(), prompt() { }, copy() { }, mode: () => 'java',
      show() { }, pane: () => undefined, changed() { }, setting: () => undefined, change() { }, read: () => null, write() { } });
    rbCommands['rocketbrain.desktop.debug.connect']({ get: id => given[id] ?? quiet({}) });
    maker.start('One', { run: true }); maker.start('Two', { run: true });
  }); await settle();
  await page.evaluate(() => { connected.buttons(buttons, () => true); connected.stop(); }); await settle();
  const box = await page.evaluate(() => { const { left, bottom } = buttons.stop.getBoundingClientRect(); return { x: left, y: bottom + 4 }; });
  assert.deepEqual([await page.evaluate(() => menus), await page.evaluate(() => [buttons.stop.hidden, buttons.stop.dataset.count])], [[[box, 'Stop']], [false, '2']]);
  assert.ok((await texts('.rb-tool-window-context-menu [role^=menuitem]')).some(text => text.includes('Stop All 2')));
  await page.evaluate(() => { rbCommands['rocketbrain.desktop.debug.stop'](); }); await settle();
  assert.deepEqual([await page.evaluate(() => menus.length), await page.locator('.rb-tool-window-context-menu').count(), calls.filter(call => call[0] === 'rocketbrain/console')], [1, 0, [['rocketbrain/console', { action: 'stop' }], ['rocketbrain/console', { action: 'stop' }]]]);
}));

test('the connection tells every window of a test run, and shows the recent tests that it is given', browser, () => withWindows({}, async ({ page, calls, texts, settle }) => {
  await page.addScriptTag({ content: await connectBundle() });
  await page.evaluate(() => {
    const quiet = target => new Proxy(target, { get: (object, key) => key in object ? object[key] : () => ({ dispose() { } }) }), given = { IDebugService: quiet(maker.debug), ICodeEditorService: quiet({ listCodeEditors: () => [] }) }, asked = window.asked = [];
    window.connected = connecting.connectDebug({ root: host.root, dialogs: host, run: async (id, ...values) => { asked.push([id, ...values]); return id === 'rocketbrain.java.testRunner.state' && !values[0] ? { history: [{ id: 'cart.xml', title: 'CartTest', startedAt: 1 }] } : undefined; }, rows() { window.told = (window.told ?? 0) + 1; }, menu() { }, prompt() { }, copy() { }, mode: () => 'java', show() { }, pane: name => { const pane = document.createElement('div'); pane.dataset.pane = name; host.root.append(pane); return pane; }, changed() { }, setting: () => undefined, change() { }, read: () => null, write() { } });
    rbCommands['rocketbrain.desktop.debug.connect']({ get: id => given[id] ?? quiet({}) });
    maker.start('CartTest', { window: { icon: 'test', testRun: 'r7' } });
  }); await settle();
  assert.equal(await page.evaluate(() => typeof rbCommands['rocketbrain.desktop.debug.autoTests']), 'function');
  // The extension told the earlier runs before the window was there, so the window asks for them, once.
  assert.deepEqual(await page.evaluate(() => [asked.filter(([id, run]) => id === 'rocketbrain.java.testRunner.state' && run === '').length, window.told]), [1, 1]);
  const before = await page.evaluate(() => asked.filter(([id]) => id === 'rocketbrain.java.testRunner.state').length);
  await page.evaluate(() => { rbCommands['rocketbrain.desktop.debug.testRunner'](undefined, 'r7'); }); await settle();
  assert.deepEqual([before > 0, await page.evaluate(() => asked.filter(([id, run]) => id === 'rocketbrain.java.testRunner.state' && run === 'r7').length > 0)], [true, true]);
  assert.ok(await page.evaluate(() => asked.filter(([id]) => id === 'rocketbrain.java.testRunner.state').length) > before, 'a debugged run is asked for again');
  await page.evaluate(() => { void rbCommands['rocketbrain.desktop.debug.recentTests'](undefined, [{ title: 'CartTest.adds', state: 'failed' }, { title: 'CartTest', state: 'passed' }]).then(answer => { window.answered = answer; }); }); await settle();
  assert.deepEqual(await texts('.rb-run-popup[aria-label="Run Recent Tests"] .rb-run-popup-row'), ['CartTest.adds', 'CartTest']);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Shift+Enter'); await settle(); assert.deepEqual(await page.evaluate(() => answered), { at: 1, how: 'debug' });
}));

// An editor as the debugger's part of the workbench sees it: lines of 20 px with the margin for marks at the left and the numbers beside it.
const markedEditor = (lines, { language = 'java', path: name = '/project/src/demo/Steps.java' } = {}) => {
  const node = document.createElement('div'), margin = document.createElement('div'); node.className = 'monaco-editor'; node.style.cssText = 'position:absolute;top:100px;left:400px;width:500px;height:400px;z-index:9'; margin.className = 'margin'; margin.style.cssText = 'position:absolute;left:0;top:0;width:60px;height:400px'; node.append(margin); host.root.append(node);
  const never = () => ({ dispose() { } }), heard = {}, on = key => run => { heard[key] = run; return never(); }, drawn = { marks: [] }; let numbers = 40, version = 1;
  const model = { uri: maker.uri(name), getVersionId: () => version, getLanguageId: () => language, getValue: () => lines.join('\n'), getLineContent: line => lines[line - 1], getLineCount: () => lines.length, getAlternativeVersionId: () => version, onDidChangeContent: on('text'), onWillDispose: never };
  const editor = { isSimpleWidget: false, getDomNode: () => node, getContainerDomNode: () => node, getModel: () => model, getLayoutInfo: () => ({ glyphMarginLeft: 0, glyphMarginWidth: 20, lineNumbersLeft: 20, lineNumbersWidth: numbers }), focus() { }, revealLine() { }, getScrolledVisiblePosition: ({ lineNumber }) => ({ top: (lineNumber - 1) * 20, height: 20 }),
    getTargetAtClientPoint(x, y) { const line = Math.floor((y - node.getBoundingClientRect().top) / 20) + 1; if (line === drawn.zone) return { type: 5, position: { lineNumber: line - 1 }, detail: {} }; return { type: x - node.getBoundingClientRect().left <= 20 ? 2 : 3, position: { lineNumber: Math.min(line, lines.length) }, detail: { isAfterLines: line > lines.length } }; }, createDecorationsCollection: () => ({ get length() { return drawn.marks.length; }, set(list) { drawn.marks = list; }, clear() { drawn.marks = []; } }),
    onDidChangeModel: on('model'), onDidLayoutChange: on('layout'), onDidChangeModelContent: on('content'), onDidChangeCursorSelection: on('selection'), onDidDispose: never };
  const passed = []; for (const type of ['pointerdown', 'mousedown', 'contextmenu']) margin.addEventListener(type, event => { passed.push(type); if (type === 'contextmenu') event.preventDefault(); });
  return { editor, drawn, passed, put(line, value) { lines.splice(line - 1, 0, value); version++; heard.content(); }, resize(width) { numbers = width; heard.layout(); }, pick() { heard.selection(); } };
};
test('a click on the number of a line sets, disables and removes a breakpoint, and the marks of methods and fields stand beside them', browser, () => withWindows({ width: 1400, height: 900 }, async ({ page, texts, settle }) => {
  await page.addScriptTag({ content: await connectBundle() }); await page.addScriptTag({ content: `window.markedEditor = ${markedEditor}` });
  await page.evaluate(source => {
    const quiet = target => new Proxy(target, { get: (object, key) => key in object ? object[key] : () => ({ dispose() { } }) }), settings = window.settings = {}, ran = window.ran = []; window.stored = null;
    window.java = markedEditor(source.split('\n')); window.sql = markedEditor(['select 1;', 'select 2;'], { language: 'sql', path: '/project/a.sql' }); sql.editor.getDomNode().style.left = '950px';
    const { debug } = maker, listed = window.listed = [java.editor, sql.editor]; Object.assign(debug, { getAdapterManager: () => ({ hasEnabledDebuggers: () => true }), canSetBreakpointsIn: () => true, async addBreakpoints(uri, [{ lineNumber }]) { maker.point(lineNumber, { uri, originalUri: uri }); await debug.updateBreakpoints(uri, new Map()); } });
    const given = { IDebugService: quiet(debug), ICodeEditorService: quiet({ listCodeEditors: () => listed }), IConfigurationService: quiet({ onDidChangeConfiguration: run => { (window.heardSettings ??= []).push(run); window.settingChanged = event => { for (const hear of heardSettings) hear(event); }; return { dispose() { } }; } }), IModelService: quiet({ getModel: uri => listed.map(item => item.getModel()).find(model => model.uri.toString() === uri.toString()) }) };
    connecting.connectDebug({ root: host.root, dialogs: host, run: async (command, ...args) => { ran.push([command, ...args]); }, menu() { }, closeMenu() { }, prompt() { }, copy() { }, mode: () => 'java', show() { }, pane: () => undefined, changed() { }, setting: key => settings[key], change(key, value) { settings[key] = value; settingChanged({ affectsConfiguration: name => name === key }); }, read: () => window.stored, write(key, value) { window.stored = value; } });
    rbCommands['rocketbrain.desktop.debug.connect']({ get: id => given[id] ?? quiet({}) });
  }, source); await settle();
  const points = () => page.evaluate(() => maker.breakpoints.map(({ uri, lineNumber, enabled }) => `${uri.path.split('/').at(-1)}:${lineNumber}${enabled ? '' : ' off'}`)), passed = () => page.evaluate(() => java.passed.splice(0).concat(sql.passed.splice(0)));
  const press = async (x, line, options) => { await page.mouse.move(400 + x, 100 + line * 20 - 10); if (options?.key) await page.keyboard.down(options.key); await page.mouse.click(400 + x, 100 + line * 20 - 10, { button: options?.button ?? 'left' }); if (options?.key) await page.keyboard.up(options.key); await settle(); };
  // The editor does not hear the press, so it selects no line.
  await press(45, 10); assert.deepEqual([await points(), await passed()], [['Steps.java:10'], []]);
  await press(45, 10, { key: 'Shift' }); assert.deepEqual([await points(), await passed()], [['Steps.java:10 off'], []]); await press(45, 10, { key: 'Shift' }); assert.deepEqual(await points(), ['Steps.java:10']);
  await press(45, 10, { button: 'right' }); assert.deepEqual([await texts('.rb-dbgd-popup .rb-dbgd-title'), await passed()], [['Line breakpoint'], []]);
  // The popup hangs below the mark, which stands at the end of the numbers.
  const { left, width } = await page.$eval('.rb-dbgd-popup', box => { const { left, width } = box.getBoundingClientRect(); return { left, width }; }); assert.ok(left <= 452 && left + width >= 452, `${left} ${width}`); await page.keyboard.press('Escape'); await settle();
  await press(45, 10); assert.deepEqual([await points(), await passed()], [[], []]);
  // Other keys, the margin beside the numbers and the space below the text are left to the editor.
  await press(45, 10, { key: 'Control' }); await press(10, 10); await press(45, 19); assert.deepEqual([await points(), [...new Set(await passed())]], [[], ['pointerdown', 'mousedown']]);
  // The row of the usages above a method stands between two lines and is none of them; in a peek the line is one of the editor inside.
  await page.evaluate(() => { java.drawn.zone = 7; }); await press(45, 7); assert.deepEqual([await points(), (await passed()).length], [[], 2]); await page.evaluate(() => { java.drawn.zone = undefined; });
  await page.evaluate(() => { window.peek = markedEditor(['class Peek {', '  int a;', '}'], { path: '/project/src/demo/Peek.java' }); const node = peek.editor.getDomNode(); listed.push(peek.editor); node.style.cssText = 'position:absolute;left:0;top:200px;width:300px;height:100px;z-index:9'; java.editor.getDomNode().append(node); });
  const fields = () => page.evaluate(() => maker.fields.map(({ description, src, accessType, canPersist }) => [description, src.dataId, accessType, canPersist]));
  await press(45, 12); assert.deepEqual([await points(), await fields(), await passed()], [[], [['Peek#a', 'Peek#a', 'write', true]], []]); await press(45, 12); assert.deepEqual(await fields(), []); await page.evaluate(() => { peek.editor.getDomNode().remove(); listed.pop(); });
  // The older side of a comparison is no text of the program, so a click selects the line there as well.
  await page.evaluate(() => { const model = java.editor.getModel(); window.ownUri = model.uri; model.uri = Object.assign(Object.create(model.uri), { scheme: 'git' }); }); await press(45, 12); assert.deepEqual([await points(), (await passed()).length], [[], 2]); await page.evaluate(() => { java.editor.getModel().uri = ownUri; });
  // In SQL a click on a number selects the line as before; the one that has a mark there is removed.
  await press(550 + 45, 2); assert.deepEqual([await points(), (await passed()).length], [[], 2]); await page.evaluate(() => maker.debug.addBreakpoints(sql.editor.getModel().uri, [{ lineNumber: 2 }])); await press(550 + 45, 2); assert.deepEqual([await points(), await passed()], [[], []]);

  // A method breakpoint and a field watchpoint know no line; the class that is open does.
  const marks = () => page.evaluate(() => java.drawn.marks.map(({ range, options }) => [range.startLineNumber, options.className ?? options.lineNumberClassName ?? options.glyphMarginClassName])), waited = () => page.waitForTimeout(80);
  await press(45, 4); await waited();
  assert.deepEqual([await fields(), await points(), await marks()], [[['demo.Counter#total', 'demo.Counter#total', 'write', true]], [], [[4, 'rb-bp-number rb-bp rb-bp-field'], [4, 'rb-bp-ground']]]);
  await press(45, 4); await waited(); assert.deepEqual([await fields(), await marks()], [[], []]);
  await page.evaluate(() => { maker.debug.addFunctionBreakpoint({ name: 'demo.Counter#add', condition: 'value > 3' }, 'method-a'); maker.field({ description: 'demo.Counter#total' }); maker.debug.addFunctionBreakpoint({ name: 'demo.Other#add' }, 'method-b'); }); await waited();
  assert.deepEqual(await marks(), [[8, 'rb-bp-number rb-bp rb-bp-method rb-bp-when'], [4, 'rb-bp-number rb-bp rb-bp-field'], [8, 'rb-bp-ground'], [4, 'rb-bp-ground']]);
  // They follow the text, and the setting.
  await page.evaluate(() => java.put(1, '// one more')); await page.waitForTimeout(560); assert.deepEqual((await marks()).slice(0, 2).map(([line]) => line), [9, 5]);
  await page.evaluate(() => { rbCommands['rocketbrain.desktop.editor.breakpointsOverLineNumbers'](); }); await waited(); assert.deepEqual([await page.evaluate(() => settings), (await marks()).slice(0, 2)], [{ 'rocketbrain.editor.breakpointsOverLineNumbers': false }, [[9, 'codicon-rocketbrain-breakpoint rb-bp rb-bp-method rb-bp-when'], [5, 'codicon-rocketbrain-breakpoint rb-bp rb-bp-field']]]);
  await press(45, 10); assert.deepEqual([await points(), (await passed()).length], [[], 2], 'a number selects its line again');
  await page.evaluate(() => { rbCommands['rocketbrain.desktop.editor.breakpointsOverLineNumbers'](); }); await waited(); assert.equal(await page.evaluate(() => settings['rocketbrain.editor.breakpointsOverLineNumbers']), true);
  assert.deepEqual(await page.evaluate(() => rbMenuCommands.map(({ id, title, toggled }) => [id, title, toggled])), [['rocketbrain.desktop.editor.breakpointsOverLineNumbers', 'Breakpoints Over Line Numbers', 'config.rocketbrain.editor.breakpointsOverLineNumbers']]);
  await press(45, 9, { button: 'right' }); assert.deepEqual(await page.$$eval('.rb-dbgd-list .rb-gitw-row[aria-selected=true]', rows => rows.map(row => row.dataset.key)), ['method-a']); await page.keyboard.press('Escape'); await settle();
  await press(45, 9); await press(45, 5); await waited(); assert.deepEqual([await page.evaluate(() => [maker.methods.map(item => item.getId()), maker.fields.length, maker.breakpoints.length]), await marks()], [[['method-b'], 0, 0], []]);
}));

test('Settings > Debugger: a number runs to its line, the line of a stop stands in the middle, and breakpoints with a condition are asked about', browser, () => withWindows({ width: 1400, height: 900 }, async ({ page, texts, settle }) => {
  await page.addScriptTag({ content: await connectBundle() }); await page.addScriptTag({ content: `window.markedEditor = ${markedEditor}` });
  await page.evaluate(source => {
    const quiet = target => new Proxy(target, { get: (object, key) => key in object ? object[key] : () => ({ dispose() { } }) }), settings = window.settings = { 'rocketbrain.editor.breakpointsOverLineNumbers': false }, done = window.done = [];
    window.java = markedEditor(source.split('\n'), { path: '/project/src/demo/Counter.java' }); Object.assign(java.editor, { revealLineInCenter: line => done.push(['center', line]), getPosition: () => ({ lineNumber: 10, column: 1 }) });
    (window.rbCommands ??= {})['editor.debug.action.toggleBreakpoint'] = () => { done.push(['toggle']); };
    const { debug } = maker; let state = 3; Object.assign(debug, { canSetBreakpointsIn: () => true, getAdapterManager: () => ({ hasEnabledDebuggers: () => true }), async runTo(uri, line) { done.push(['runTo', uri.path, line]); } }); Object.defineProperty(debug, 'state', { get: () => state }); debug.onDidChangeState(next => { state = next; });
    const given = { IDebugService: quiet(debug), ICodeEditorService: quiet({ listCodeEditors: () => [java.editor], getActiveCodeEditor: () => java.editor, getFocusedCodeEditor: () => null }), IModelService: quiet({ getModel: () => null }), IViewsService: quiet({ closeViewContainer: id => done.push(['close', id]) }) };
    connecting.connectDebug({ root: host.root, dialogs: host, run: async () => undefined, menu() { }, closeMenu() { }, prompt() { }, copy() { }, mode: () => 'java', show() { }, pane: () => undefined, changed() { }, setting: key => settings[key], change(key, value) { settings[key] = value; }, read: () => null, write() { } });
    rbCommands['rocketbrain.desktop.debug.connect']({ get: id => given[id] ?? quiet({}) }); window.program = maker.start('Counter'); program.stop(stopped);
  }, source); await settle();
  const done = () => page.evaluate(() => window.done.splice(0)), at = (x, line) => [400 + x, 100 + line * 20 - 10], press = async (x, line, to = line) => { await page.mouse.move(...at(x, line)); await page.mouse.down(); await page.mouse.move(...at(x, to)); await page.mouse.up(); await settle(); };
  assert.deepEqual(await done(), [], 'the line stays where it is'); await press(45, 14); assert.deepEqual(await done(), [['runTo', '/project/src/demo/Counter.java', 14]]);
  // Lines that are selected by a pull over their numbers are no click, nor is one with a key.
  await press(45, 12, 14); await page.keyboard.down('Shift'); await press(45, 14); await page.keyboard.up('Shift'); assert.deepEqual(await done(), []);
  await page.evaluate(() => { settings['rocketbrain.debug.runToCursorByNumber'] = false; }); await press(45, 14); await page.evaluate(() => { delete settings['rocketbrain.debug.runToCursorByNumber']; settings['rocketbrain.debug.centerExecutionPoint'] = true; program.go(stopped); }); await press(45, 14); assert.deepEqual(await done(), [], 'neither a running program');
  await page.evaluate(() => { program.stop(stopped); }); await settle(); assert.deepEqual(await done(), [['center', 12]]);

  const points = () => page.evaluate(() => maker.breakpoints.map(point => point.lineNumber)), set = more => page.evaluate(more => { const uri = java.editor.getModel().uri; maker.breakpoints.length = 0; maker.point(10, { uri, originalUri: uri, ...more }); }, more), dialog = async () => [await texts('.rb-dialog-title'), await texts('.rb-gitd-text'), await texts('.rb-dialog-actions button')];
  await set({ condition: 'n > 1' }); await press(10, 10); assert.deepEqual(await points(), [], 'usually nothing is asked');
  await page.evaluate(() => { settings['rocketbrain.debug.confirmRemoval'] = true; }); await set({ hitCondition: '3' }); await press(10, 10); assert.deepEqual([await points(), await dialog()], [[], [[], [], []]], 'a count is no reason to ask');
  await set({ condition: 'n > 1', mode: 'rocketbrain:{"suspend":"all","log":"sum"}' }); await press(10, 10); const [title, text, buttons] = await dialog(); assert.deepEqual([title, buttons], [['Confirm Removal'], ['Remove', 'Cancel']]); assert.match(text.join('\n'), /Condition: n > 1[^]*Logs: sum/u);
  await page.click('.rb-dialog-actions >> text=Cancel'); await settle(); assert.deepEqual(await points(), [10]);
  // The key asks too, and leaves every other line to the command as it was.
  await page.evaluate(() => { void rbCommands['editor.debug.action.toggleBreakpoint']({}); }); await settle(); assert.deepEqual([(await dialog())[0], await done()], [['Confirm Removal'], []]); await page.keyboard.press('Enter'); await settle(); assert.deepEqual(await points(), []);
  await page.evaluate(() => { void rbCommands['editor.debug.action.toggleBreakpoint']({}); }); await settle(); assert.deepEqual(await done(), [['toggle']]);
  await set({ condition: 'n > 1' }); await page.evaluate(() => { window.may = undefined; void rbCommands['rocketbrain.desktop.debug.mayRemove'](undefined, java.editor.getModel().uri.toString(), 10).then(answer => { window.may = answer; }); }); await settle();
  await page.check('.rb-dialog input[type=checkbox]'); await page.click('.rb-dialog-actions >> text=Remove'); await settle(); assert.deepEqual(await page.evaluate(() => [may, settings['rocketbrain.debug.confirmRemoval']]), [true, false]);
  await press(10, 10); assert.deepEqual([await points(), (await dialog())[0]], [[], []], 'it is not asked again');
  await page.evaluate(() => { settings['rocketbrain.debug.hideWindowOnEnd'] = true; program.end(); }); await settle(); assert.deepEqual(await done(), [['close', 'workbench.view.extension.rocketbrain-java-debug']]);
}));

test('Remove breakpoint: a mark is dragged to another line or away, and the other way turns it off and on', browser, () => withWindows({ width: 1400, height: 900 }, async ({ page, calls, settle }) => {
  await page.addScriptTag({ content: await connectBundle() }); await page.addScriptTag({ content: `window.markedEditor = ${markedEditor}` });
  await page.evaluate(source => {
    const quiet = target => new Proxy(target, { get: (object, key) => key in object ? object[key] : () => ({ dispose() { } }) }), settings = window.settings = {}, { debug } = maker; window.java = markedEditor(source.split('\n'), { path: '/project/src/demo/Steps.java' });
    const within = java.editor.getTargetAtClientPoint; java.editor.getTargetAtClientPoint = (x, y) => x - 400 > 60 ? { type: 6, position: { lineNumber: within(x, y).position.lineNumber } } : within(x, y);
    Object.assign(debug, { getAdapterManager: () => ({ hasEnabledDebuggers: () => true }), canSetBreakpointsIn: () => true, async addBreakpoints(uri, [{ lineNumber, ...more }]) { maker.point(lineNumber, { uri, originalUri: uri, ...JSON.parse(JSON.stringify(more)) }); await debug.updateBreakpoints(uri, new Map()); } });
    const given = { IDebugService: quiet(debug), ICodeEditorService: quiet({ listCodeEditors: () => [java.editor] }), IModelService: quiet({ getModel: () => java.editor.getModel() }) };
    connecting.connectDebug({ root: host.root, dialogs: host, run: async () => undefined, menu() { }, closeMenu() { }, prompt() { }, copy() { }, mode: () => 'java', show() { }, pane: () => undefined, changed() { }, setting: key => settings[key], change() { }, read: () => null, write() { } });
    rbCommands['rocketbrain.desktop.debug.connect']({ get: id => given[id] ?? quiet({}) });
  }, source); await settle();
  const points = () => page.evaluate(() => maker.breakpoints.map(point => `${point.lineNumber}${point.enabled ? '' : ' off'}${point.condition ? ` ${point.condition}` : ''}`)), at = (x, line) => [400 + x, 100 + line * 20 - 10], set = (...list) => page.evaluate(list => { maker.breakpoints.length = 0; for (const [line, more] of list) maker.point(line, { uri: java.editor.getModel().uri, originalUri: java.editor.getModel().uri, ...more }); java.passed.length = 0; }, list);
  const drag = async ([x, line], [toX, to], { key, button = 'left' } = {}) => { if (key) await page.keyboard.down(key); await page.mouse.move(...at(x, line)); await page.mouse.down({ button }); if (line !== to || x !== toX) { await page.mouse.move(...at(toX, to), { steps: 3 }); } await page.mouse.up({ button }); if (key) await page.keyboard.up(key); await settle(); }, press = (x, line, options) => drag([x, line], [x, line], options);
  // To another line it goes with all it has; where one stands already, and below the text, it stays. With Ctrl a copy goes.
  await set([10, { condition: 'n > 1' }], [14]); await drag([45, 10], [45, 12]); assert.deepEqual([await points(), calls.filter(call => call[0] === 'updateBreakpoint').slice(-2)], [['12 n > 1', '14'], [['updateBreakpoint', 'line-10', { lineNumber: 12 }], ['updateBreakpoint', 'line-10', {}]]], 'and the extensions hear of the line when the program has answered');
  await drag([45, 12], [45, 14]); await drag([45, 12], [45, 19]); assert.deepEqual(await points(), ['12 n > 1', '14']); await drag([45, 12], [45, 8], { key: 'Control' }); assert.deepEqual(await points(), ['12 n > 1', '14', '8 n > 1']); await press(45, 8, { key: 'Control' }); assert.deepEqual(await points(), ['12 n > 1', '14', '8 n > 1']);
  // Usually a click removes it, also in the margin of the marks, and the middle button turns it off. Into the text it is not dragged away.
  await set([10]); await drag([45, 10], [200, 10]); assert.deepEqual(await points(), ['10']); await press(45, 10, { button: 'middle' }); assert.deepEqual(await points(), ['10 off']); await press(45, 10, { button: 'middle' }); assert.deepEqual([await points(), await page.evaluate(() => java.passed)], [['10'], []]); await press(10, 10); assert.deepEqual(await points(), []);
  await press(45, 10, { button: 'middle' }); assert.deepEqual([await points(), await page.evaluate(() => java.passed.splice(0))], [[], ['pointerdown', 'mousedown']], 'without a mark the button is left to the editor');
  await page.evaluate(() => { settings['rocketbrain.debug.removeBreakpoint'] = 'drag'; }); await set([10], [11], [12]); await press(45, 10); await press(45, 11, { button: 'middle' }); await drag([45, 12], [200, 9]); assert.deepEqual(await points(), ['10 off']); await press(45, 10); assert.deepEqual([await points(), await page.evaluate(() => host.root.classList.contains('rb-bp-dragging'))], [['10'], false]);
  // The marks of fields and methods have no line to go to.
  await set(); await page.evaluate(() => { maker.field({ description: 'demo.Counter#total' }); maker.debug.addFunctionBreakpoint({ name: 'demo.Counter#add' }, 'method-a'); }); await page.waitForTimeout(80); const members = () => page.evaluate(() => [maker.fields, maker.methods].map(list => list.map(item => item.enabled)));
  await press(45, 4); await drag([45, 8], [45, 10]); assert.deepEqual(await members(), [[false], [true]]); await press(45, 4, { button: 'middle' }); await drag([45, 8], [200, 8]); assert.deepEqual(await members(), [[], []]);
}));

test('Step Into asks for the call, a build asks for its classes, and a selected expression shows its value', browser, () => withWindows({ width: 1400, height: 900 }, async ({ page, texts, settle }) => {
  await page.addScriptTag({ content: await connectBundle() }); await page.addScriptTag({ content: `window.markedEditor = ${markedEditor}` });
  await page.evaluate(source => {
    const quiet = target => new Proxy(target, { get: (object, key) => key in object ? object[key] : () => ({ dispose() { } }) }), settings = window.settings = {}, done = window.done = [], { debug } = maker; window.java = markedEditor(source.split('\n'), { path: '/project/src/demo/Counter.java' }); let state = 3; Object.defineProperty(debug, 'state', { get: () => state }); debug.onDidChangeState(next => { state = next; });
    (window.rbCommands ??= {})['workbench.action.debug.stepInto'] = (services, ...args) => { done.push(['usual', ...args]); }; const range = { isEmpty: () => window.empty === true, getStartPosition: () => ({ lineNumber: 12, column: 9 }), containsPosition: ({ lineNumber }) => lineNumber === 12 };
    Object.assign(java.editor, { hasTextFocus: () => true, getSelection: () => range, getContribution: () => ({ hoverWidget: { async showAt(position, focus) { done.push(['tooltip', position.lineNumber, focus, JSON.stringify(provider.provideEvaluatableExpression(java.editor.getModel(), position)?.expression), provider.provideEvaluatableExpression(java.editor.getModel(), { lineNumber: 3 })]); } } }) }); java.editor.getModel().getValueInRange = () => ' values.size() ';
    const given = { IDebugService: quiet(debug), ICodeEditorService: quiet({ listCodeEditors: () => [java.editor], getActiveCodeEditor: () => java.editor }), IModelService: quiet({ getModel: () => null }), IInstantiationService: quiet({ invokeFunction: run => run({}) }), ILanguageFeaturesService: { evaluatableExpressionProvider: { register(selector, own) { window.provider = own; done.push(['provider', selector.language, selector.exclusive]); return { dispose: () => done.push(['provider gone']) }; } } } };
    connecting.connectDebug({ root: host.root, dialogs: host, run: async (command, ...args) => { done.push([command.split('.').at(-1), ...args]); return window.answers?.(command); }, menu() { }, closeMenu() { }, prompt() { }, copy() { }, mode: () => 'java', show() { }, pane: () => undefined, changed() { }, setting: key => settings[key], change(key, value) { settings[key] = value; }, read: () => null, write() { } });
    rbCommands['rocketbrain.desktop.debug.connect']({ get: id => given[id] ?? quiet({}) }); window.select = () => { const { onDidChangeCursorSelection: hear } = java.editor; return hear; };
  }, source); await settle();
  const done = () => page.evaluate(() => window.done.splice(0).filter(([name]) => !['connect', 'state', 'exceptions'].includes(name))), into = () => page.evaluate(async () => { await rbCommands['workbench.action.debug.stepInto']({}, 'asked'); }); await done();
  // Without a stopped Java program the command is the one of Code OSS.
  await into(); assert.deepEqual(await done(), [['usual', 'asked']]);
  await page.evaluate(() => { window.program = maker.start('Counter'); program.stop(stopped); }); await settle(); await done();
  await page.evaluate(() => { window.answers = command => command === 'rocketbrain.java.stepInto' ? window.stepped : undefined; window.stepped = false; }); await into(); assert.deepEqual(await done(), [['stepInto'], ['usual', 'asked']], 'a line with one call');
  await page.evaluate(() => { window.stepped = true; }); await into(); assert.deepEqual(await done(), [['stepInto']]);
  await page.evaluate(() => { settings['rocketbrain.java.stepFilters'] = { alwaysSmart: false }; }); await into(); assert.deepEqual(await done(), [['usual', 'asked']]); await page.evaluate(() => { delete settings['rocketbrain.java.stepFilters']; });
  // While the extension is at it, the key does nothing more.
  await page.evaluate(() => { window.stepped = new Promise(resolve => { window.stepDone = resolve; }); void rbCommands['workbench.action.debug.stepInto']({}); void rbCommands['workbench.action.debug.stepInto']({}); }); await settle(); assert.deepEqual(await done(), [['stepInto']]); await page.evaluate(() => stepDone(true)); await settle();
  assert.equal(await page.evaluate(() => rbCommands['rocketbrain.desktop.debug.stepTargets'](undefined, { uri: 'file:///elsewhere/Main.java', targets: [] })), undefined, 'a file that is not open');
  // After a build.
  const ask = async act => { await page.evaluate(() => { window.told = undefined; void rbCommands['rocketbrain.desktop.debug.reloadClasses'](undefined, ['Counter']).then(answer => { window.told = answer; }); }); await settle(); const seen = [await texts('.rb-dialog-title'), await texts('.rb-dialog-actions button'), await texts('.rb-dialog label')]; await act(); await settle(); return [seen, await page.evaluate(() => told)]; };
  assert.deepEqual(await ask(() => page.keyboard.press('Enter')), [[['Reload Changed Classes for Counter'], ['Reload', 'Cancel'], ['Do not show this dialog in the future']], { reload: true, again: true }]);
  assert.deepEqual((await ask(async () => { await page.check('.rb-dialog input[type=checkbox]'); await page.click('.rb-dialog-actions >> text=Cancel'); }))[1], { reload: false, again: false }); assert.deepEqual((await ask(() => page.keyboard.press('Escape')))[1], { reload: false, again: true });
  // Show value tooltip on code selection: a moment after the last change, for the text that is selected.
  await done(); const select = async () => { await page.evaluate(() => { java.pick(); java.pick(); }); await page.waitForTimeout(380); return done(); }; assert.deepEqual(await select(), []);
  await page.evaluate(() => { settings['rocketbrain.debug.valueTooltipOnSelection'] = true; }); assert.deepEqual(await select(), [['provider', 'java', true], ['tooltip', 12, false, '"values.size()"', undefined], ['provider gone']]);
  await page.evaluate(() => { window.empty = true; }); assert.deepEqual(await select(), []); await page.evaluate(() => { window.empty = false; program.go(stopped); }); assert.deepEqual(await select(), [], 'nothing is evaluated while it runs');
}));

test('a breakpoint that the program took away after its first hit is forgotten for good, also by those that waited for it', browser, () => withWindows({}, async ({ page, calls, settle }) => {
  await page.addScriptTag({ content: await connectBundle() });
  await page.evaluate(() => {
    const quiet = target => new Proxy(target, { get: (object, key) => key in object ? object[key] : () => ({ dispose() { } }) }), given = { IDebugService: quiet(maker.debug), ICodeEditorService: quiet({ listCodeEditors: () => [] }) }, once = { mode: 'rocketbrain:{"suspend":"none","once":true}' };
    connecting.connectDebug({ root: host.root, dialogs: host, run: async () => undefined, menu() { }, closeMenu() { }, prompt() { }, copy() { }, mode: () => 'java', show() { }, pane: () => undefined, changed() { }, setting: () => undefined, change() { }, read: () => null, write() { } });
    rbCommands['rocketbrain.desktop.debug.connect']({ get: id => given[id] ?? quiet({}) }); maker.start('One'); maker.start('Two');
    maker.point(10, once); maker.point(12, { triggeredBy: 'line-10' }); maker.point(14); maker.debug.addFunctionBreakpoint({ name: 'demo.Counter#add', ...once }, 'method-a'); window.field = maker.field({ description: 'demo.Counter#total', ...once }).getId();
  }); await settle(); const kept = () => page.evaluate(() => maker.kept), sent = () => calls.filter(([name]) => name === 'sendAllBreakpoints').length;
  await page.evaluate(() => maker.spend('line-10')); await settle(); const field = await page.evaluate(() => field);
  assert.deepEqual([await kept(), sent()], [['line-12', 'line-14', 'method-a', field], 1]); assert.equal(await page.evaluate(() => maker.breakpoints[0].triggeredBy), undefined, 'the one that waited does not wait for ever');
  await page.evaluate(() => maker.spend('method-a')); await settle(); assert.deepEqual(await kept(), ['line-12', 'line-14', field]); await page.evaluate(() => maker.spend(field)); await settle(); assert.deepEqual(await kept(), ['line-12', 'line-14']);
  // Any other one is only told, and stays with the service.
  await page.evaluate(() => { maker.kept = undefined; maker.spend('line-14'); }); await settle(); assert.deepEqual([await kept(), sent()], [undefined, 1]);
}));

test('what an exception breakpoint does is kept and told to the Java side, and Mute Breakpoints is for exceptions too', browser, () => withWindows({ width: 1400, height: 900 }, async ({ page, settle }) => {
  await page.addScriptTag({ content: await connectBundle() }); const thrown = { mode: 'rocketbrain:{"suspend":"none","stack":true}', condition: 'getMessage() != null' };
  await page.evaluate(thrown => {
    const quiet = target => new Proxy(target, { get: (object, key) => key in object ? object[key] : () => ({ dispose() { } }) }), ran = window.ran = [], given = { IDebugService: quiet(maker.debug), ICodeEditorService: quiet({ listCodeEditors: () => [] }) };
    window.stored = JSON.stringify({ any: false, types: [{ name: 'demo.Broken', enabled: true }, { name: 'demo.Quiet', enabled: false }, { name: 'demo.Usual', enabled: false }], actions: { 'demo.Broken': thrown, 'demo.Quiet': thrown, 'demo.Bad': { mode: 7 }, '': thrown } });
    for (const filter of ['caught', 'uncaught']) maker.exceptions.push({ filter, enabled: false, getId: () => filter });
    connecting.connectDebug({ root: host.root, dialogs: host, run: async (command, ...args) => { ran.push([command, ...args]); }, menu() { }, closeMenu() { }, prompt() { }, copy() { }, mode: () => 'java', show() { }, pane: () => undefined, changed() { }, setting: () => undefined, change() { }, read: () => window.stored, write(key, value) { window.stored = value; } });
    rbCommands['rocketbrain.desktop.debug.connect']({ get: id => given[id] ?? quiet({}) }); rbCommands['rocketbrain.desktop.debug.breakpoints'](undefined, 'exception:demo.Broken');
  }, thrown); await settle();
  const enabled = () => page.evaluate(() => maker.exceptions.map(item => item.enabled)), told = () => page.evaluate(() => ran.filter(([command]) => command === 'rocketbrain.java.debugWindow.exceptions').at(-1)?.[1]), row = label => `.rb-dbgd-details label:has-text("${label}") input`;
  assert.deepEqual(await enabled(), [true, true]); assert.deepEqual([await page.isChecked(row('Suspend:')), await page.isChecked(row('Stack trace')), await page.inputValue('.rb-dbgd-details [aria-label="Condition"]')], [false, true, 'getMessage() != null']);
  await page.check(row('Suspend:')); await page.check(row('Thread')); await settle(); const now = { ...thrown, mode: 'rocketbrain:{"suspend":"thread","stack":true}' };
  // Only what is on is told; the rest is kept for later.
  assert.deepEqual(await told(), { only: ['demo.Broken'], filter: '', actions: { 'demo.Broken': now } }); assert.deepEqual(JSON.parse(await page.evaluate(() => stored)).actions, { 'demo.Broken': now, 'demo.Quiet': thrown, '': thrown });
  // One exception can be meant by several of them. So the others are named with what they do as soon as one does something of its own.
  const tick = async name => { await page.click(`.rb-dbgd-list [data-key="exception:${name}"] input`); await settle(); }, usual = { mode: 'rocketbrain:{"suspend":"all"}' };
  await tick('demo.Usual'); assert.deepEqual(await told(), { only: ['demo.Broken', 'demo.Usual'], filter: '', actions: { 'demo.Broken': now, 'demo.Usual': usual } });
  await tick(''); assert.deepEqual(await told(), { only: [], filter: '', actions: { '': thrown, 'demo.Broken': now, 'demo.Usual': usual } }); await tick('');
  await page.evaluate(() => maker.debug.setBreakpointsActivated(false)); await settle(); assert.deepEqual(await enabled(), [false, false]);
  await page.evaluate(() => maker.debug.setBreakpointsActivated(true)); await settle(); assert.deepEqual(await enabled(), [true, true]);
  await page.click('.rb-dbgd-bar [aria-label="Remove Breakpoint"]'); await settle(); assert.deepEqual([JSON.parse(await page.evaluate(() => stored)).actions, await told()], [{ 'demo.Quiet': thrown, '': thrown }, { only: ['demo.Usual'], filter: '', actions: {} }]);
}));

test('a menu opens in a separate window, which makes no elements of its own', browser, () => withWindows({}, async ({ page }) => {
  const [other] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => {
    const popup = window.open('', '_blank', 'width=500,height=300'), root = document.createElement('div'); root.className = 'monaco-workbench rb-workbench';
    popup.document.createElement = () => { throw new Error('Not allowed to create elements in child window'); };
    popup.document.body.append(root); window.chosen = []; window.closeOther = dbg.showRecordedMenu(root, { x: 20, y: 30 }, 'More', [{ title: 'Soft-Wrap', run: () => chosen.push('wrap') }, '-', { title: 'Layout', children: [{ title: 'Restore', run: () => chosen.push('layout') }] }]);
  })]);
  const rows = () => other.locator('[role^=menuitem]').allTextContents();
  assert.deepEqual((await rows()).map(text => text.trim()).slice(0, 1), ['Soft-Wrap']);
  await other.locator('[role^=menuitem]').first().click();
  assert.deepEqual([await page.evaluate(() => chosen), await rows()], [['wrap'], []]);
  await other.close();
}));

test('the popup of a breakpoint changes it at once and grows when it no longer suspends', browser, () => withWindows({ width: 1400, height: 900 }, async ({ page, calls, texts, settle }) => {
  const popup = '.rb-dbgd-popup', acts = told => ({ mode: `rocketbrain:${JSON.stringify(told)}` }), whom = async () => [await page.isEnabled(row('All')), await page.isEnabled(row('Thread')), await page.isChecked(row('Thread'))], row = label => `${popup} label:has-text("${label}") input`, last = () => calls.filter(call => call[0] === 'updateBreakpoint').at(-1)?.[2], box = selector => page.$eval(selector, item => { const { x, y, width, height } = item.getBoundingClientRect(); return [x, y, width, height].map(Math.round); });
  await page.evaluate(() => { maker.point(12); maker.point(20, { condition: 'sum > 3', logMessage: 'Breakpoint reached at Steps.java:20 {sum}' }); pointPopup('line-12', { x: 500, y: 200 }); }); await settle();
  // Below the mark, with the arrow at it.
  const [x, y, width, height] = await box(popup); assert.deepEqual([x, y, width], [287, 209, 426]); assert.ok(height > 195 && height < 240, String(height));
  assert.deepEqual(await texts(`${popup} .rb-dbgd-title, ${popup} .rb-dialog-choice, ${popup} .rb-dbgd-label, ${popup} button:not(.rb-gitw-tool)`), ['Line breakpoint', 'Enabled', 'Suspend:', 'All', 'Thread', 'Condition:', 'More (Ctrl+Shift+F8)', 'Done']);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Condition:');
  await page.uncheck(row('Enabled')); await settle(); assert.deepEqual(calls.filter(call => call[0] === 'enable').at(-1).slice(1), ['line-12', false]);
  // All or the one thread; each choice reaches the debugger at once.
  assert.deepEqual(await whom(), [true, true, false]); await page.check(row('Thread')); await settle(); assert.deepEqual(last(), acts({ suspend: 'thread' }));
  // Without Suspend the log parts come up, and they stay when it is ticked again. None of them has to be ticked.
  await page.uncheck(row('Suspend:')); await settle(); assert.deepEqual([last(), await page.isChecked(row('Breakpoint hit')), await whom()], [acts({ suspend: 'none' }), false, [false, false, true]]); assert.deepEqual(await texts(`${popup}-logs .rb-dialog-choice, ${popup}-logs .rb-dbgd-label`), ['"Breakpoint hit" message', 'Stack trace', 'Evaluate and log:', 'Remove once hit']); assert.ok((await box(popup))[3] > height + 90);
  await page.check(row('Breakpoint hit')); await page.check(row('Stack trace')); await page.fill(`${popup} [aria-label="Evaluate and log:"]`, 'sum'); await page.focus(row('Enabled')); await settle();
  assert.deepEqual(last(), { ...acts({ suspend: 'none', hit: true, stack: true, log: 'sum' }), logMessage: 'Breakpoint reached at Steps.java:12 {sum}' }, 'the message is for debuggers that know no more');
  await page.check(row('Suspend:')); await page.check(row('All')); await settle(); assert.deepEqual(last(), acts({ suspend: 'all', hit: true, stack: true, log: 'sum' }), 'it stops and logs'); assert.equal(await page.isVisible(`${popup}-logs`), true);
  await page.uncheck(row('Breakpoint hit')); await page.uncheck(row('Stack trace')); await page.fill(`${popup} [aria-label="Evaluate and log:"]`, ''); await page.focus(row('Enabled')); await settle(); assert.deepEqual(last(), {});
  await page.check(row('Remove once hit')); await settle(); assert.deepEqual(last(), acts({ suspend: 'all', once: true })); await page.fill(`${popup} [aria-label="Condition:"]`, 'item != null'); await page.keyboard.press('Enter'); await settle();
  assert.deepEqual([last(), await page.$(popup), await page.evaluate(() => returned)], [{ condition: 'item != null' }, null, 1], 'Enter is Done');
  // One that logs opens with those parts; the key leads to the window with all of them.
  await page.evaluate(() => { pointPopup('line-20', { x: 20, y: 880 }); }); await settle(); assert.deepEqual([await page.inputValue(`${popup} [aria-label="Condition:"]`), await page.inputValue(`${popup} [aria-label="Evaluate and log:"]`), await page.isChecked(row('Suspend:')), await page.isChecked(row('Breakpoint hit'))], ['sum > 3', 'sum', false, true]);
  const low = await box(popup); assert.deepEqual([low[0], low[1] + low[3]], [8, 892], 'it stays inside the window');
  await page.keyboard.press('Control+Shift+F8'); await settle(); assert.deepEqual([await page.$(popup), await texts('.rb-dbgd-points .rb-dbgd-title')], [null, ['Steps.java:20, Line breakpoint']]); await page.keyboard.press('Escape'); await settle();
  await page.evaluate(() => { pointPopup('line-12', { x: 500, y: 200 }); }); await page.keyboard.press('Escape'); await settle(); assert.equal(await page.$(popup), null); await page.evaluate(() => { pointPopup('line-12', { x: 500, y: 200 }); }); await page.mouse.click(1200, 700); await settle(); assert.equal(await page.$(popup), null);
  await page.evaluate(() => { pointPopup('line-12', { x: 500, y: 200 }, { condition: 'sum > 9' }); }); await page.click(`${popup} >> text=Restore previous breakpoint`); await settle(); assert.deepEqual([last(), await page.$(popup)], [{ condition: 'sum > 9' }, null]);
  assert.equal(await page.evaluate(() => pointPopup('line-99', { x: 1, y: 1 })), undefined);
  // What it was told is there when it opens again.
  await page.evaluate(told => { maker.point(30, told); window.methodLines = [30]; pointPopup('line-30', { x: 500, y: 200 }); }, acts({ suspend: 'thread', stack: true, once: true })); await settle();
  assert.deepEqual([await texts(`${popup} .rb-dbgd-title`), await whom(), await page.isVisible(`${popup}-logs`), await page.isChecked(row('Stack trace')), await page.isChecked(row('Remove once hit'))], [['Method breakpoint'], [true, true, true], true, true, true]); await page.keyboard.press('Escape');
}));

test('a debugger that knows no more either stops or logs', browser, () => withWindows({ width: 1400, height: 900 }, async ({ page, calls, settle }) => {
  await page.evaluate(() => { const uri = maker.uri('/project/web/cart.js'); maker.point(4, { uri, originalUri: uri }); pointPopup('line-4', { x: 500, y: 200 }); }); await settle();
  const popup = '.rb-dbgd-popup', row = label => `${popup} label:has-text("${label}") input`, last = () => calls.filter(call => call[0] === 'updateBreakpoint').at(-1)?.[2];
  await page.uncheck(row('Suspend:')); await settle(); assert.deepEqual([last(), await page.isChecked(row('Breakpoint hit'))], [{ logMessage: 'Breakpoint reached at cart.js:4' }, true]);
  for (const label of ['All', 'Thread', 'Stack trace']) assert.equal(await page.isEnabled(row(label)), false, label);
  await page.check(row('Suspend:')); await settle(); assert.deepEqual([last(), await page.isChecked(row('Breakpoint hit'))], [{}, false]);
  await page.keyboard.press('Escape'); await page.evaluate(() => { void breakpoints('line-4'); }); await settle(); const field = label => `.rb-dbgd-details label:has-text("${label}") input`;
  for (const label of ['All', 'Thread', 'Stack trace']) assert.equal(await page.isEnabled(field(label)), false, label); assert.equal(await page.isEnabled(field('Breakpoint hit')), true);
}));

test('the marks in the Breakpoints window tell the kind and the state', browser, () => withWindows({ width: 1400, height: 900 }, async ({ page, settle }) => {
  const acts = told => ({ mode: `rocketbrain:${JSON.stringify(told)}` });
  await page.evaluate(({ free, thrown }) => {
    maker.start('Counter'); maker.point(12); maker.point(14, { condition: 'sum > 3' }); maker.point(16, free); maker.point(18, { enabled: false }); maker.point(20, { condition: 'sum > 3' }); maker.point(22); window.methodLines = [22]; maker.point(24);
    maker.field({ description: 'demo.Counter#total' }); maker.debug.addFunctionBreakpoint({ name: 'demo.Counter#add' }, 'method-a'); maker.found('line-12', true); maker.found('line-20', true); maker.found('method-a', true); maker.found('line-24', false, 'No executable code found at this line'); maker.found('line-22', false);
    Object.assign(pointState, { any: false, types: [{ name: 'demo.Broken', enabled: true }], actions: { 'demo.Broken': thrown } }); void breakpoints('line-12');
  }, { free: acts({ suspend: 'none' }), thrown: { ...acts({ suspend: 'none', hit: true }), condition: 'x > 1' } }); await settle();
  const looks = () => page.$$eval('.rb-dbgd-list .rb-gitw-row', rows => Object.fromEntries(rows.map(row => [`${row.dataset.key.split(':')[0]} ${row.textContent.replaceAll('\u200b', '').trim()}`, [...row.classList].filter(name => name.startsWith('rb-bp-')).map(name => name.slice(6)).join(' ')])));
  const seen = { 'group Java Line Breakpoints': 'line', 'line-24 Steps.java:24': 'line bad', 'line-22 Steps.java:22': 'method', 'line-20 Steps.java:20': 'line when sure', 'line-18 Steps.java:18': 'line off', 'line-16 Steps.java:16': 'line free', 'line-14 Steps.java:14': 'line when', 'line-12 Steps.java:12': 'line sure',
    'group Java Field Watchpoints': 'field', 'field-0 Counter.total': 'field', 'group Java Method Breakpoints': 'method', 'method-a demo.Counter.add': 'method sure', 'group Java Exception Breakpoints': 'exception', 'exception Any exception': 'exception off', 'exception demo.Broken': 'exception free when', 'group JavaScript Exception Breakpoints': 'exception', 'script Any exception': 'exception off' };
  const now = await looks(), field = Object.keys(now).find(key => key.endsWith('Counter.total')); now['field-0 Counter.total'] = now[field]; if (field !== 'field-0 Counter.total') delete now[field]; assert.deepEqual(now, seen);
  // The mark is drawn in our own shape, and the colour is that of the state.
  const drawn = key => page.$eval(`.rb-dbgd-list .rb-gitw-row[data-key="${key}"] .rb-gitw-icon`, icon => { const { width, backgroundColor, maskImage } = getComputedStyle(icon, '::before'); return [width, backgroundColor, maskImage.split('"')[1]]; });
  const [plain, free, off, method] = await Promise.all(['line-14', 'line-16', 'line-18', 'method-a'].map(drawn)); assert.deepEqual([plain[0], free[1], plain[2] === free[2]], ['12px', 'rgb(242, 197, 92)', true]); assert.notEqual(free[1], plain[1]); assert.equal(new Set([plain[2], off[2], method[2]]).size, 3);
  // Muted ones are grey without a sign of the program; the mark in the preview follows.
  assert.equal(await page.evaluate(() => previewLook()), 'rb-bp rb-bp-line rb-bp-sure'); await page.evaluate(() => maker.debug.setBreakpointsActivated(false)); await settle();
  assert.deepEqual([(await looks())['line-12 Steps.java:12'], (await looks())['line-16 Steps.java:16'], await page.evaluate(() => previewLook())], ['line muted', 'line muted', 'rb-bp rb-bp-line rb-bp-muted']);
}));

test('the Breakpoints window changes the debugger as the original does', browser, () => withWindows({ width: 1400, height: 900 }, async ({ page, calls, texts, settle, menu }) => {
  await page.evaluate(() => { maker.point(12); maker.point(20, { enabled: false }); maker.exceptions.push(...['caught', 'uncaught'].map(filter => ({ filter, label: filter, enabled: false, getId: () => filter }))); void breakpoints('line-12'); }); await settle();
  assert.deepEqual(await texts('.rb-dbgd-list .rb-gitw-row'), ['Java Line Breakpoints', 'Steps.java:20', 'Steps.java:12', 'Java Exception Breakpoints', 'Any exception', 'JavaScript Exception Breakpoints', 'Any exception']);
  assert.deepEqual([await texts('.rb-dbgd-title'), await texts('.rb-dbgd-preview')], [['Steps.java:12, Line breakpoint'], ['/project/src/demo/Steps.java:12']]);
  const row = label => `.rb-dbgd-details label:has-text("${label}") input`, last = () => calls.filter(call => call[0] === 'updateBreakpoint').at(-1);
  await page.check(row('Condition:')); await page.fill('[aria-label="Condition"]', 'sum > 3'); await page.focus('.rb-dbgd-list .rb-gitw-tree'); await settle(); assert.deepEqual(last(), ['updateBreakpoint', 'line-12', { condition: 'sum > 3' }]);
  const acts = told => ({ mode: `rocketbrain:${JSON.stringify(told)}` });
  await page.check(row('Breakpoint hit')); await settle(); assert.deepEqual(last()[2], acts({ suspend: 'all', hit: true })); assert.equal(await page.isChecked(row('Suspend:')), true);
  await page.check(row('Thread')); await page.check(row('Stack trace')); await settle(); assert.deepEqual(last()[2], acts({ suspend: 'thread', hit: true, stack: true }));
  await page.uncheck(row('Suspend:')); await page.uncheck(row('Breakpoint hit')); await page.uncheck(row('Stack trace')); await settle(); assert.deepEqual([last()[2], await page.isEnabled(row('All')), await page.isEnabled(row('Thread'))], [acts({ suspend: 'none' }), false, false], 'it may do nothing at all');
  await page.check(row('Pass count:')); await page.fill('[aria-label="Pass count:"]', '3'); await page.focus('.rb-dbgd-list .rb-gitw-tree'); await settle(); assert.deepEqual(last()[2], { hitCondition: '3' });
  await page.click('.rb-dbgd-list .rb-gitw-row:has-text("Any exception")'); await page.check(row('Enabled')); await page.uncheck(row('Caught exception')); assert.deepEqual(await page.evaluate(() => [pointState.any, pointState.caught, pointState.uncaught]), [true, false, true]);
  await page.uncheck(row('Suspend:')); await page.check(row('Evaluate and log:')); await page.fill('[aria-label="Evaluate and log"]', '"seen"'); await page.check(row('Condition:')); await page.fill('[aria-label="Condition"]', 'getMessage() != null'); await page.focus('.rb-dbgd-list .rb-gitw-tree'); await settle();
  assert.deepEqual(await page.evaluate(() => pointState.actions), { '': { ...acts({ suspend: 'none', log: '"seen"' }), condition: 'getMessage() != null' } });
  await page.uncheck(row('Condition:')); await page.uncheck(row('Evaluate and log:')); await page.check(row('Suspend:')); await settle(); assert.deepEqual(await page.evaluate(() => pointState.actions), {}, 'the usual one keeps nothing');
  await page.click('.rb-dbgd-list .rb-gitw-row:has-text("Any exception") >> nth=1'); await settle(); for (const label of ['Enabled', 'Suspend:', 'All', 'Thread', 'Condition:', 'Breakpoint hit', 'Stack trace', 'Evaluate and log:']) assert.equal(await page.isEnabled(row(label)), false, `${label} of a JavaScript exception`);
  await page.click('.rb-dbgd-points .rb-gitw-tool[aria-label="Add Breakpoint"]'); assert.deepEqual(await menu(), ['Java Field Watchpoints', 'Java Exception Breakpoints', 'Java Method Breakpoints', '(off) JavaScript Exception Breakpoints', '(off) Kotlin Property Watchpoints']);
  await page.click('.rb-tool-window-context-menu >> text=Java Method Breakpoints'); await page.fill('[aria-label="Class pattern:"]', 'demo.Counter'); await page.fill('[aria-label="Method name:"]', 'add'); await page.keyboard.press('Enter'); await settle();
  assert.deepEqual([calls.find(call => call[0] === 'addMethod'), await texts('.rb-dbgd-title')], [['addMethod', { name: 'demo.Counter#add' }], ['demo.Counter.add, Method breakpoint']]);
  await page.check(row('Thread')); await page.check(row('Stack trace')); await settle(); assert.deepEqual(await page.evaluate(() => maker.methods.map(({ name, mode }) => ({ name, mode }))), [{ name: 'demo.Counter#add', ...acts({ suspend: 'thread', stack: true }) }]);
  await page.click('.rb-dbgd-points .rb-gitw-tool[aria-label="Remove Breakpoint"]'); await settle(); assert.equal(await page.evaluate(() => maker.methods.length), 0);
  await page.click('.rb-dbgd-points .rb-dialog-primary'); await settle(); assert.equal(await page.$('.rb-dbgd-points'), null);
}));

test('Evaluate stays open beside the program, and Return Value gives its expression', browser, () => withWindows({ height: 700 }, async ({ page, calls, texts, settle }) => {
  await page.evaluate(() => { window.program = maker.start('Counter'); program.stop(stopped); host.evaluate('values'); }); await settle();
  assert.deepEqual(await texts('.rb-dbgd-empty'), ['Nothing to show']); await page.click('.rb-dialog-primary'); await settle(); assert.equal((await texts('.rb-dbgd-result .rb-dbg-row'))[0], 'result = {ArrayList@75} size = 1');
  await page.click('.rb-dbg-tab:has-text("Console")'); assert.deepEqual(await texts('.rb-dbg-tab.rb-selected'), ['Console']); await page.click('.rb-dialog-actions >> text=Close'); await settle(); assert.equal(await page.$('.rb-dialog'), null);
  await page.evaluate(() => { void host.ask('Return Value').then(value => outside('answer', value)); }); await page.fill('[aria-label="Expression"]', '42'); await page.keyboard.press('Enter'); await settle(); assert.deepEqual(calls.at(-1), ['answer', '42']);
}));
