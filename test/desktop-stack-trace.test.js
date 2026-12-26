'use strict';

// Code | Analyze Stack Trace or Thread Dump… (desktop/workbench/rocketbrainStackTrace.ts): how a text is read, and the window it is put into.
// Its tab in the Run window is tested in desktop-stack-trace-window.test.js.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), browser = { skip: runtime.skip };
const built = options => buildSync({ stdin: { contents: "export * from './rocketbrainStackTrace'; export { intellijMainMenuSpec } from './rocketbrainTitlebarMenu';", resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, logLevel: 'silent', ...options }).outputFiles[0].text;
const module_ = { exports: {} }; new Function('module', 'exports', built({ format: 'cjs', platform: 'node' }))(module_, module_.exports);
const { intellijMainMenuSpec, normalizeStackTrace, plainStackTrace, stackTraceThreads } = module_.exports;

const TRACE = `java.lang.IllegalStateException: The box number seven is closed and nobody has the key to it any more
	at demo.box.Box.open(Box.java:12)
	at demo.box.Box$Lid.lambda$lift$0(Box.java:44) ~[box-1.2.jar:1.2]
	at java.base/java.util.ArrayList.forEach(ArrayList.java:1596)
	at java.base/jdk.internal.reflect.NativeMethodAccessorImpl.invoke0(Native Method)
	at demo.box.Box$$Lambda/0x0000021a.run(Unknown Source)
	at demo.Main.<init>(Main.java:5)
Caused by: java.io.IOException: gone
	at demo.box.Disk.read(Disk.java:7)
	... 6 more`;
const DUMP = `Full thread dump OpenJDK 64-Bit Server VM (21.0.1+12-LTS mixed mode, sharing):

"main" #1 [4711] prio=5 os_prio=0 cpu=62.50ms elapsed=12.31s tid=0x000001e2a4b0c000 nid=4711 sleeping [0x000000d1a2bff000]
   java.lang.Thread.State: TIMED_WAITING (sleeping)
	at java.lang.Thread.sleep0(java.base@21.0.1/Native Method)
	at demo.Main.main(Main.java:9)

"lid" #21 [4712] prio=5 os_prio=0 cpu=0.00ms elapsed=12.20s tid=0x000001e2a4b0d000 nid=4712 waiting for monitor entry [0x000000d1a2cff000]
   java.lang.Thread.State: BLOCKED (on object monitor)
	at demo.box.Box.open(Box.java:12)
	- waiting to lock <0x0000000711a0b1c8> (a demo.box.Lid)
	- locked <0x0000000711a0b1d8> (a demo.box.Box)
	at demo.Main.lambda$main$0(Main.java:5)

   Locked ownable synchronizers:
	- None

"reader" #23 [4715] prio=5 os_prio=0 cpu=0.00ms elapsed=12.20s tid=0x000001e2a4b0f100 nid=4715 waiting for monitor entry [0x000000d1a2eff000]
   java.lang.Thread.State: BLOCKED (on object monitor)
	at demo.box.Box.look(Box.java:20)
	- waiting to lock <0x0000000711a0b1d8> (a demo.box.Box)

"box" #22 [4713] daemon prio=5 os_prio=0 cpu=0.00ms elapsed=12.20s tid=0x000001e2a4b0e000 nid=4713 waiting for monitor entry [0x000000d1a2dff000]
   java.lang.Thread.State: BLOCKED (on object monitor)
	at demo.box.Lid.lift(Lid.java:7)
	- waiting to lock <0x0000000711a0b1d8> (a demo.box.Box)
	- locked <0x0000000711a0b1c8> (a demo.box.Lid)

"VM Thread" os_prio=2 cpu=1.00ms elapsed=12.30s tid=0x000001e2a4b0f000 nid=4714 runnable

JNI global refs: 14, weak refs: 0`;
/** As a mail program does it: a line ends at a space, a long word at the width. */
const wrapped = (text, width, before = '') => text.split('\n').flatMap(line => {
  const rows = []; while (line.length > width) { const space = line.lastIndexOf(' ', width), at = space > 1 && line.slice(0, space).trim() ? space : width; rows.push(line.slice(0, at)); line = line.slice(at).replace(/^ /u, ''); } return [...rows, line];
}).map(line => before + line).join('\n');
const sameLines = (actual, expected, what) => assert.deepEqual(actual.split('\n'), expected.split('\n'), what);

test('the row of the Code menu has its command', () => {
  const rows = intellijMainMenuSpec.find(menu => menu.title === 'Code').items; assert.deepEqual(rows.find(row => row.t === 'Analyze Stack Trace or Thread Dump…'), { t: 'Analyze Stack Trace or Thread Dump…', c: 'rocketbrain.desktop.debug.stackTrace' });
});

test('Normalize puts together what a mail program cut, at any width, and leaves a whole text as it is', () => {
  for (const text of [TRACE, DUMP]) {
    sameLines(normalizeStackTrace(text), text); sameLines(normalizeStackTrace(text.replaceAll('\n', '\r\n')), text);
    for (const width of [40, 48, 60, 64, 72, 78, 85, 100, 120]) { const got = normalizeStackTrace(wrapped(text, width, '> ')); sameLines(got, text, `width ${width}`); sameLines(normalizeStackTrace(got), got, `twice, width ${width}`); }
  }
  // An answer to an answer, and empty lines that came with the mail.
  sameLines(normalizeStackTrace(wrapped(TRACE, 72, '> >> ')), TRACE); sameLines(normalizeStackTrace(TRACE.replaceAll('\n', '\n\n')), TRACE);
});

test('Normalize takes apart what stands in one line, and what a tracker cut at a width stays whole inside of its words', () => {
  const single = TRACE.replace(/\s*\n\s*/gu, ' '); sameLines(normalizeStackTrace(single), TRACE);
  for (const width of [50, 72, 90]) sameLines(normalizeStackTrace(wrapped(single, width)), TRACE, `width ${width}`);
  for (const width of [40, 55, 70, 80]) sameLines(normalizeStackTrace(TRACE.split('\n').flatMap(line => line.match(new RegExp(`.{1,${width}}`, 'gu'))).join('\n')), TRACE, `width ${width}`);
  // As a log in JSON has it.
  sameLines(normalizeStackTrace(TRACE.replaceAll('\n', '\\n').replaceAll('\t', '\\t')), TRACE);
  sameLines(normalizeStackTrace('demo.box.Broken\nLid: at last\n\tat demo.Main.main(Main.java:5)'), 'demo.box.BrokenLid: at last\n\tat demo.Main.main(Main.java:5)');
});

test('Normalize leaves the lines of a message and other words alone', () => {
  const text = 'java.lang.IllegalArgumentException: Two things are wrong:\n  - look at demo.Box first\n  the lid\nIt is at\thome\n\tat demo.box.Box.openWithAVeryLongNameOfAMethodThatIsLongerThanEveryLineOfTheMessage(Box.java:12)'; sameLines(normalizeStackTrace(text), text);
  sameLines(normalizeStackTrace(''), ''); sameLines(normalizeStackTrace('\n\n  no trace at all\n'), '  no trace at all');
  // A frame of another program that is not written as one stays in its message.
  const other = 'java.lang.Exception: called at demo.Box.open (somewhere)\n\tat demo.Main.main(Main.java:5)'; sameLines(normalizeStackTrace(other), other);
});

test('a long text is put together in a moment', () => {
  const frames = Array.from({ length: 20000 }, (_, index) => `\tat demo.box.Box${index}.open(Box.java:${index + 1})`), text = `java.lang.StackOverflowError\n${frames.join('\n')}`, since = performance.now();
  sameLines(normalizeStackTrace(wrapped(text.replace(/\s+/gu, ' '), 72)), text); assert.ok(performance.now() - since < 5000);
});

test('a text that stands further in as a whole moves to the left', () => {
  assert.equal(plainStackTrace('\n    java.lang.Error: no\r\n    \tat demo.Main.main(Main.java:5)  \n\n'), 'java.lang.Error: no\n\tat demo.Main.main(Main.java:5)');
  assert.equal(plainStackTrace('  one\n two\n\n   three'), ' one\ntwo\n\n  three'); assert.equal(plainStackTrace(' \n '), '');
});

test('the threads of a dump: those that wait for each other first, the others in their order', () => {
  const told = text => stackTraceThreads(plainStackTrace(text)).map(row => `${row.name} (${row.state})`);
  const all = ['lid (waiting for monitor entry)', 'box (waiting for monitor entry)', 'main (sleeping)', 'reader (waiting for monitor entry)', 'VM Thread (runnable)'];
  assert.deepEqual(told(DUMP), all); assert.deepEqual(told(DUMP.replace(/^/gmu, '    ')), all); assert.deepEqual(told(normalizeStackTrace(wrapped(DUMP, 72, '> '))), all);
  assert.match(stackTraceThreads(DUMP)[0].text, /- None$/u);
  assert.deepEqual(told(TRACE), []); assert.deepEqual(told('He said "no" #1 to me\n"why": because'), []);
});

test('locks that only the program itself knows are told below the threads, and those are not listed twice', () => {
  const thread = (name, more) => `"${name}" #${name.length} prio=5 tid=0x1 nid=0x2 waiting on condition [0x3]\n   java.lang.Thread.State: WAITING (parking)\n\tat jdk.internal.misc.Unsafe.park(Native Method)\n${more}`;
  const dump = ['one', 'three', 'second'].map((name, index) => thread(name, `\t- parking to wait for  <0x${index}1> (a java.util.concurrent.locks.ReentrantLock$NonfairSync)`)).join('\n\n');
  const told = text => stackTraceThreads(text).map(row => row.name); assert.deepEqual(told(dump), ['one', 'three', 'second']);
  assert.deepEqual(told(`${dump}\n\nFound one Java-level deadlock:\n=============================\n"second":\n  waiting for ownable synchronizer 0x21, (a demo.Lock),\n  which is held by "three"\n"three":\n  waiting for ownable synchronizer 0x11, (a demo.Lock),\n  which is held by "second"\n\nJava stack information for the threads listed above:\n===================================================\n"second":\n\tat demo.Main.main(Main.java:5)\n\nFound 1 deadlock.\n`), ['three', 'second', 'one']);
  // Written below a thread as its own, such a lock tells the same.
  const held = (name, wants, has) => thread(name, `\t- parking to wait for  <0x${wants}> (a demo.Lock)\n\n   Locked ownable synchronizers:\n\t- <0x${has}> (a demo.Lock)`); assert.deepEqual(told([thread('x', ''), held('one', 'b', 'a'), held('three', 'a', 'b')].join('\n\n')), ['one', 'three', 'x']);
  // In Object.wait() a thread does not hold what stands below as locked.
  const wait = (name, on, wants) => `"${name}" #1 prio=5 tid=0x1 nid=0x2 in Object.wait() [0x3]\n   java.lang.Thread.State: WAITING (on object monitor)\n\t- waiting on <0x${on}> (a demo.Box)\n\t- locked <0x${on}> (a demo.Box)${wants ? `\n\t- waiting to lock <0x${wants}> (a demo.Box)` : ''}`;
  assert.deepEqual(told([thread('x', ''), wait('one', 'a', 'b'), wait('three', 'b', 'a')].join('\n\n')), ['x', 'one', 'three']);
  // The debugger of an editor names the thread in place of a number.
  const named = (name, other) => `"${name}@1" prio=5 tid=0x1 nid=NA waiting for monitor entry\n  java.lang.Thread.State: BLOCKED\n\t waiting for ${other}@1 to release lock on <0x2a> (a demo.Box)`; assert.deepEqual(told([thread('x', ''), named('one', 'three'), named('three', 'one')].join('\n\n')), ['one@1', 'three@1', 'x']);
});

const withPage = async run => {
  const own = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await own.newPage({ viewport: { width: 1200, height: 800 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
    const styles = ['test/helpers/webview-palette.css', 'desktop/workbench/rocketbrainWorkbench.css'].map(name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8')).join('\n');
    await page.setContent(`<!doctype html><style>${styles}\nbody{margin:0}.monaco-workbench{position:relative;width:100vw;height:100vh;font:13px "Segoe UI",sans-serif;color:var(--vscode-foreground);background:var(--vscode-editor-background)}</style><div class="monaco-workbench rb-workbench vs-dark"></div>`);
    await page.addScriptTag({ content: built({ format: 'iife', globalName: 'made', platform: 'browser' }) });
    await page.evaluate(() => {
      const root = document.querySelector('.monaco-workbench'), host = { root, closeDialog: undefined }; window.told = [];
      window.show = given => { window.done = false; window.shown = made.showStackTrace(host, { clipboard: async () => { if (given === undefined) throw Error('No clipboard'); return given; },
        tell: (session, threads) => told.push([session.getLabel(), session.getReplElements().map(item => item.value).join(''), threads.map(row => row.name)]) }).then(() => { window.done = true; }); return new Promise(resolve => setTimeout(resolve, 50)); };
    });
    await run(page); if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `stack-trace-${Date.now()}.png`) }); assert.deepEqual(errors, []);
  } finally { await own.close(); }
};
const field = page => page.$eval('.rb-dbgd-text', area => area.value), told = page => page.evaluate(() => window.told.splice(0));

test('the window opens with the text of the clipboard, and what has no counterpart is off', browser, () => withPage(async page => {
  await page.evaluate(text => show(text), TRACE); assert.equal(await field(page), TRACE);
  assert.deepEqual(await page.$$eval('.rb-dialog-title, .rb-dbgd-label', items => items.map(item => item.textContent)), ['Analyze Stack Trace', 'Put a stack trace or a complete thread dump here:']);
  assert.deepEqual(await page.$$eval('.rb-dialog :is(input, select, .rb-dialog-choice-label, .rb-gitd-label)', items => items.map(item => item.matches('span') ? item.textContent : [item.getAttribute('aria-label') ?? item.type, item.disabled])),
    [['checkbox', true], 'Unscramble stack trace', ['Unscrambler', true], 'Log file:', ['Log file', true], ['checkbox', true], 'Automatically detect and analyze thread dumps copied to the clipboard outside of IntelliJ IDEA']);
  assert.deepEqual(await page.$$eval('.rb-dialog-actions button', items => items.map(item => [item.textContent, item.disabled])), [['?', true], ['Normalize', false], ['OK', false], ['Cancel', false]]);
  assert.equal(await page.evaluate(() => document.activeElement.className), 'rb-dbgd-text');
  await page.click('.rb-dialog-primary'); await page.evaluate(() => shown); assert.deepEqual(await told(page), [['Stack Trace', `${TRACE}\n`, []]]); assert.equal(await page.locator('.rb-dialog').count(), 0);
}));

test('Normalize changes the field and can be taken back, OK shows what stands there, and Cancel shows nothing', browser, () => withPage(async page => {
  const mail = wrapped(DUMP, 72, '> '); await page.evaluate(text => show(text), mail);
  await page.click('text=Normalize'); assert.equal(await field(page), DUMP); assert.equal(await page.evaluate(() => document.activeElement.className), 'rb-dbgd-text');
  await page.keyboard.press('Control+z'); assert.equal(await field(page), mail); await page.click('text=Normalize'); await page.keyboard.press('Control+Enter'); await page.evaluate(() => shown);
  assert.deepEqual(await told(page), [['Thread Dump', `${DUMP}\n`, ['lid', 'box', 'main', 'reader', 'VM Thread']]]);
  await page.evaluate(text => show(text), TRACE); await page.click('text=Cancel'); await page.evaluate(() => shown); assert.deepEqual(await told(page), []);
  await page.evaluate(text => show(text), TRACE); await page.keyboard.press('Escape'); await page.evaluate(() => shown); assert.deepEqual(await told(page), []);
}));

test('without a text on the clipboard the field is empty, and there is nothing to show until something is written', browser, () => withPage(async page => {
  await page.evaluate(() => show(undefined)); assert.equal(await field(page), ''); const off = () => page.$$eval('.rb-dialog-actions button', items => items.slice(1, 3).map(item => item.disabled)); assert.deepEqual(await off(), [true, true]);
  // Enter makes a new line.
  await page.keyboard.type('java.lang.Error: no'); await page.keyboard.press('Enter'); await page.keyboard.type('at demo.Main.main(Main.java:5)'); assert.deepEqual(await off(), [false, false]);
  await page.click('text=Normalize'); await page.click('.rb-dialog-primary'); await page.evaluate(() => shown); assert.deepEqual(await told(page), [['Stack Trace', 'java.lang.Error: no\n\tat demo.Main.main(Main.java:5)\n', []]]);
}));
