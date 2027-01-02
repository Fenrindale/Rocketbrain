'use strict';

// The rows of Editor > General and Editor > Code Editing that the editor itself follows (desktop/workbench/rocketbrainEditorSettings.ts,
// rocketbrainCaretStops.ts, desktop/editor-settings.cjs): the keys and the wheel in the real editor of Code OSS, as the build patches it.
// What is expected was read in IntelliJ IDEA 2026.3. Needs ROCKETBRAIN_CODEOSS_SOURCE.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { missingCheckout } = require('./helpers/code-oss-bundle');
const { files } = require('../desktop/editor-settings.cjs');
const { patchSource, patchText } = require('../desktop/detected-indent.cjs');
const { openPage } = require('./helpers/editor-settings-page');

const runtime = browserRuntime(), skip = missingCheckout ?? (runtime.skip || false), read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), shots = process.env.RB_EDITOR_SHOTS;
let browser;
test.before(async () => { if (!skip) browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); });
test.after(() => browser?.close());
const start = async options => { const made = await openPage(browser, options); return made; };
const KEY = name => `rocketbrain.editor.${name}`, lines = (count, text = index => `line ${index}`) => Array.from({ length: count }, (_, index) => text(index + 1)).join('\n');

test('each place in Code OSS is there once, and the build knows the files and the modules', () => {
  for (const file of files) {
    const source = file.edits.map(([before]) => before).join('\n// next\n'); assert.equal(patchText(file, source), file.edits.map(([, after]) => after).join('\n// next\n')); assert.throws(() => patchSource(file, source), /Unexpected original/u);
    assert.ok(read('scripts/source-patch-manifest.cjs').includes(`'${file.sourcePath}'`), file.sourcePath);
  }
  assert.match(read('desktop/patch-workbench.cjs'), /\.\.\.editorSettingsFiles, .*\]\.map/u); assert.match(read('desktop/patch-workbench.cjs'), /const debugModules = \[.*'CaretStops', 'EditorSettings'/u);
});

test('Ctrl+Right stops at the ends of words and Ctrl+Left at their starts, in Java and in SQL', { skip }, async () => {
  const { open, press, text, errors } = await start();
  await open('A.java', '|  call(first, "a b");\nnext', 'java');
  const right = []; for (let step = 0; step < 9; step++) { await press('Control+ArrowRight'); right.push(await text()); }
  assert.deepEqual(right.map(item => item.split('\n')[0]), ['  call|(first, "a b");', '  call(|first, "a b");', '  call(first|, "a b");', '  call(first,| "a b");', '  call(first, "|a b");', '  call(first, "a| b");', '  call(first, "a b|");', '  call(first, "a b"|);', '  call(first, "a b")|;']);
  await press('Control+ArrowRight', 'Control+ArrowRight'); assert.equal(await text(), '  call(first, "a b");\n|next');
  await press('Control+ArrowLeft'); assert.equal(await text(), '  call(first, "a b");|\nnext');
  await press('Control+Shift+ArrowLeft', 'Control+Shift+ArrowLeft'); assert.equal(await text(), '  call(first, "a b"|);[\nnext');
  await open('q.sql', "|select id, name from t where a <> 'x';", 'sql');
  const words = []; for (let step = 0; step < 12; step++) { await press('Control+ArrowRight'); words.push((await text()).indexOf('|')); }
  assert.deepEqual(words, [6, 9, 10, 15, 20, 22, 28, 30, 33, 35, 36, 37]); assert.deepEqual(errors, []);
});

test('Ctrl+Backspace and Ctrl+Delete take what the original takes, and one Undo brings it back', { skip }, async () => {
  const { open, press, text, of } = await start();
  await open('A.java', 'int  value| = call();\n    next', 'java');
  await press('Control+Backspace'); assert.equal(await text(), 'int  | = call();\n    next'); await press('Control+z'); assert.equal(await text(), 'int  value| = call();\n    next');
  await press('Control+Delete'); assert.equal(await text(), 'int  value|= call();\n    next');
  await of(editor => editor.setPosition({ lineNumber: 2, column: 5 })); await press('Control+Backspace'); assert.equal(await text(), 'int  value= call();\n|next');
  await press('Control+Backspace'); assert.equal(await text(), 'int  value= call();|next');
  // A selection goes as it is, and every caret takes its own word.
  await of(editor => editor.setSelection({ startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 4 })); await press('Control+Delete'); assert.equal(await text(), '|  value= call();next');
  await open('B.java', 'one two\none two', 'java'); await of(editor => editor.setSelections([1, 2].map(line => ({ selectionStartLineNumber: line, selectionStartColumn: 8, positionLineNumber: line, positionColumn: 8 })))); await press('Control+Backspace'); assert.equal(await text(), 'one |\none |');
});

test('the lists of Caret Movement change the stops of an open editor, also in the second one of the same file', { skip }, async () => {
  const { open, press, text, change, of } = await start(); await open('a.txt', '|one two\nthree'); await open('a.txt', 'one two\nthree', 'plaintext', { group: 'right' });
  const walk = async group => { await of(editor => { editor.setPosition({ lineNumber: 1, column: 1 }); editor.focus(); }, null, group); const made = []; for (let step = 0; step < 6; step++) { await press('Control+ArrowRight'); const at = (await text(group)).indexOf('|'); if (made.at(-1) === at) break; made.push(at); } return made; };
  const both = async wanted => { for (const group of ['left', 'right']) assert.deepEqual(await walk(group), wanted); };
  await both([3, 7, 8, 13]); await change(KEY('caretStopWords'), 'start'); await both([4, 8, 13]); await change(KEY('caretStopWords'), 'both'); await both([3, 4, 7, 8, 13]);
  await change(KEY('caretStopWords'), null); await change(KEY('caretStopLines'), 'none'); await both([3, 7, 13]); await change(KEY('caretStopLines'), 'both'); await both([3, 7, 8, 13]);
});

test('a folded part is passed as a whole and stays closed', { skip }, async () => {
  const { open, press, text, of } = await start(); await open('A.java', 'first|\nhidden one\nhidden two\nlast', 'java'); await of(editor => editor.setHiddenAreas([{ startLineNumber: 2, startColumn: 1, endLineNumber: 3, endColumn: 1 }]));
  await press('Control+ArrowRight'); assert.equal(await text(), 'first\nhidden one\nhidden two\n|last'); await press('Control+ArrowLeft'); assert.equal(await text(), 'first|\nhidden one\nhidden two\nlast');
});

const top = editor => editor.getScrollTop() / 20, place = (editor, line) => { editor.setScrollTop(0); editor.setPosition({ lineNumber: line, column: 1 }); };
test('the canvas keeps the lines of the offset below and above the caret, and jumps further when asked', { skip }, async () => {
  // The view has 20 lines.
  const { open, press, change, of, page } = await start(); await open('a.txt', lines(200)); await of(place, 18); assert.equal(await of(top), 0);
  await press('ArrowDown'); assert.equal(await of(top), 0); await press('ArrowDown'); assert.equal(await of(top), 1);
  await page.evaluate(() => window.editors.left.updateOptions({ cursorSurroundingLines: 0 })); await of(place, 19); await press('ArrowDown'); assert.equal(await of(top), 0); await press('ArrowDown'); assert.equal(await of(top), 1);
  await page.evaluate(() => window.editors.left.updateOptions({ cursorSurroundingLines: 4 })); await of(place, 15); await press('ArrowDown'); assert.equal(await of(top), 0); await press('ArrowDown'); assert.equal(await of(top), 1);
  await change(KEY('verticalScrollJump'), 5); await of(place, 16); await press('ArrowDown'); assert.equal(await of(top), 5);
  // Up: as many lines above, and the same jump.
  await of(editor => { editor.setPosition({ lineNumber: 60, column: 1 }); editor.setScrollTop(55 * 20); }); await press('ArrowUp'); assert.equal(await of(top), 50);
  // More lines than fit leave the caret about in the middle.
  await change(KEY('verticalScrollJump'), 0); await page.evaluate(() => window.editors.left.updateOptions({ cursorSurroundingLines: 100 })); await of(place, 60); await press('ArrowDown'); assert.ok(Math.abs(61 - 1 - 9.5 - await of(top)) <= 1);
});

test('the canvas keeps signs beside the caret and jumps sideways', { skip }, async () => {
  const { open, press, change, of } = await start(); await open('A.java', `${'x'.repeat(400)}`, 'java');
  const state = editor => { const layout = editor.getLayoutInfo(), sign = editor.getOption(code.EditorOption.fontInfo).typicalHalfwidthCharacterWidth, left = editor.getScrolledVisiblePosition(editor.getPosition()).left - layout.contentLeft, width = layout.contentWidth - layout.verticalScrollbarWidth; return { sign, scroll: editor.getScrollLeft(), left: left / sign, right: (width - left) / sign }; };
  await press('End'); let now = await of(state); assert.ok(now.scroll > 0); const near = (value, wanted) => assert.ok(Math.abs(value - wanted) <= 0.5, `${value} for ${wanted}`);
  // The last character of a line has nothing behind it but the room that is asked for.
  for (let step = 0; step < 80; step++) await press('ArrowLeft'); now = await of(state); near(now.left, 3);
  await change(KEY('horizontalScrollOffset'), 8); await press('ArrowLeft'); near((await of(state)).left, 8);
  await change(KEY('horizontalScrollJump'), 20); const before = (await of(state)).scroll; await press('ArrowLeft'); now = await of(state); near((before - now.scroll) / now.sign, 20);
});

test('a place that is gone to stands at a third of the view, or leaves a view that shows it', { skip }, async () => {
  const { open, change, of } = await start(); await open('a.txt', lines(200)); const third = (400 + 2 * 20) / 3;
  const go = (editor, [line, from, name]) => { editor.setScrollTop(from * 20); editor[name]({ startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 }, 1); return editor.getTopForLineNumber(line) - editor.getScrollTop(); };
  const near = (value, wanted) => assert.ok(Math.abs(value - wanted) <= 1, `${value} for ${wanted}`);
  for (const name of ['revealRangeInCenter', 'revealRangeNearTopIfOutsideViewport', 'revealRangeInCenterIfOutsideViewport']) near(await of(go, [150, 0, name]), third);
  // Seen already: brought to the place all the same, but for the next result of a search.
  near(await of(go, [60, 50, 'revealRangeInCenter']), third); near(await of(go, [60, 50, 'revealRangeNearTopIfOutsideViewport']), third); near(await of(go, [60, 50, 'revealRangeInCenterIfOutsideViewport']), 180);
  await change(KEY('caretBehavior'), 'move'); for (const name of ['revealRangeInCenter', 'revealRangeNearTopIfOutsideViewport', 'revealRangeInCenterIfOutsideViewport']) { near(await of(go, [60, 50, name]), 180); near(await of(go, [150, 0, name]), third); }
});

const LONG = `    ${Array.from({ length: 60 }, (_, index) => `word${index}`).join(' ')}`;
const wrapped = editor => editor.getOption(code.EditorOption.wrappingInfo).wrappingColumn !== -1;
const rows = editor => { const view = editor._getViewModel(), made = []; for (let line = 1; line <= view.getLineCount(); line++) made.push(view.getLineContent(line)); return made; };
test('files whose name has a pattern open wrapped, others do not, and a change reaches the open ones', { skip }, async () => {
  const { open, change, of } = await start();
  for (const [name, language, wanted] of [['notes.txt', 'plaintext', true], ['README.MD', 'markdown', true], ['A.java', 'java', false], ['가.adoc', 'plaintext', true], ['ก.rst', 'plaintext', true]]) { await open(name, `|${LONG}`, language); assert.equal(await of(wrapped), wanted, name); }
  await open('notes.txt', LONG); await change(KEY('softWrapFilePatterns'), 'A?.java; ก.*'); assert.equal(await of(wrapped), false); await open('ก.rst', LONG); assert.equal(await of(wrapped), true);
  // Code OSS wraps Markdown by itself; without the pattern it does not, unless the user has set it.
  await open('README.MD', LONG); assert.equal(await of(wrapped), false); await change('editor.wordWrap', 'on'); await of(editor => editor.updateOptions({ wordWrap: 'on' })); assert.equal(await of(wrapped), true);
  await change('editor.wordWrap', null); await of(editor => editor.updateOptions({ wordWrap: 'off' })); await change(KEY('softWrapFilePatterns'), '*.md'); assert.equal(await of(wrapped), true); await change(KEY('softWrapFiles'), false); assert.equal(await of(wrapped), false);
});

test('Soft-Wrap turns one of two editors of a file, stays with the tab and is forgotten when it is closed', { skip }, async () => {
  const { open, press, of, page, change } = await start(); await open('a.txt', `|${LONG}`, 'plaintext', { group: 'right' }); await open('a.txt', `|${LONG}`);
  await press('Alt+z'); assert.deepEqual([await of(wrapped), await of(wrapped, null, 'right')], [false, true]);
  await open('B.java', `|${LONG}`, 'java'); await press('Alt+z'); assert.equal(await of(wrapped), true); await open('a.txt', LONG); assert.equal(await of(wrapped), false);
  // The patterns do not take back what was turned, and the tab in the other group closes for itself.
  await change(KEY('softWrapFilePatterns'), '*.txt; *.log'); assert.equal(await of(wrapped), false); await page.evaluate(() => code.closeTab('right', window.models['a.txt'])); await open('B.java', LONG, 'java'); await open('a.txt', LONG); assert.equal(await of(wrapped), false);
  await page.evaluate(() => code.closeTab('left', window.models['a.txt'])); await open('B.java', LONG, 'java'); await open('a.txt', LONG); assert.equal(await of(wrapped), true);
});

test('a continued row stands under the line, further in when asked, with a column for the sign', { skip }, async () => {
  const { open, change, of } = await start(); await open('a.txt', `|${LONG}`); const indents = async () => [...new Set((await of(rows)).slice(1).map(row => /^ */u.exec(row)[0].length))];
  assert.deepEqual(await indents(), [5]); await change(KEY('softWrapAdditionalIndent'), 6); assert.deepEqual(await indents(), [11]);
  await of(editor => editor.updateOptions({ wrappingIndent: 'none' })); assert.deepEqual(await indents(), [1]); await of(editor => editor.updateOptions({ wrappingIndent: 'same' })); await change(KEY('softWrapAdditionalIndent'), 0); assert.deepEqual(await indents(), [5]);
  assert.equal((await of(rows)).map((row, index) => index ? row.slice(5) : row).join(''), LONG);
});

test('a small field inside another window keeps the wraps of Code OSS', { skip }, async () => {
  const { open, of } = await start(); await open('a.txt', `|${LONG}`, 'plaintext', { isSimple: true, wordWrap: 'on' }); assert.deepEqual([...new Set((await of(rows)).slice(1).map(row => /^ */u.exec(row)[0].length))], [4]);
});

const signs = editor => { const box = editor.getContainerDomNode().getBoundingClientRect(), all = name => [...editor.getContainerDomNode().querySelectorAll('.' + name)].map(node => { const at = node.getBoundingClientRect(); return { line: Math.round((at.top - box.top) / 20), left: at.left, right: at.right }; }); return { on: all('rb-wrap-on'), from: all('rb-wrap-from') }; };
// Code OSS writes the blanks of its hints as U+00A0. In 0.594 before its release such a hint read "2[U+00A0]usages".
test('signs of the code show their names, and the hints of the editor do not', { skip }, async () => {
  const { open, of, settle, errors } = await start();
  const hint = editor => { editor.createDecorationsCollection([['2\u00a0usages', 'hint'], ['\u00a0\u00a0x:\u00a01', undefined], ['a\u202eb', 'other']].map(([content, inlineClassName]) => ({ range: { startLineNumber: 1, startColumn: 5, endLineNumber: 1, endColumn: 5 }, options: { description: 'hint', showIfCollapsed: true, after: { content, inlineClassName } } }))); };
  const shown = editor => { const line = editor.getContainerDomNode().querySelector('.view-line'); return { text: line.textContent.replaceAll('\u00a0', ' '), named: [...line.querySelectorAll('.mtkcontrol')].map(node => node.textContent) }; };
  for (const [name, text, before, after, named] of [['plain.java', 'int a = 1;', 'int ', 'a = 1;', []], ['signs.java', 'int \u200b\u00a0a = 1;', 'int ', 'ZWSPNBSPa = 1;', ['ZWSP', 'NBSP']]]) {
    await open(name, text, 'java'); await of(hint); await settle(); const now = await of(shown);
    for (const own of ['2 usages', '  x: 1']) assert.ok(now.text.includes(own), now.text); assert.ok(now.text.startsWith(before) && now.text.endsWith(after), now.text);
    // A sign that turns the text around is told in a hint too, as Code OSS does.
    assert.doesNotMatch(now.text, /U\+00A0/u); assert.match(now.text, /a(?:RLO|\[U\+202E\])b/u); assert.deepEqual(now.named.filter(one => !/^(?:RLO|\[U\+202E\])$/u.test(one)), named);
  }
  assert.deepEqual(errors, []);
});

test('the signs stand at the ends of the rows of the line with the caret, or of every line', { skip }, async () => {
  const { open, change, of, page, settle, press } = await start(); await open('a.txt', `|${LONG}\n${LONG}\nshort`); const count = (await of(rows)).length, per = (count - 1) / 2; assert.ok(per > 2);
  let now = await of(signs); assert.deepEqual(now.on.map(item => item.line), Array.from({ length: per - 1 }, (_, index) => index)); assert.deepEqual(now.from.map(item => item.line), Array.from({ length: per - 1 }, (_, index) => index + 1));
  // Behind the last character of a row, and before the first one of the next.
  const wide = await of(editor => { const view = editor._getViewModel(), sign = editor.getOption(code.EditorOption.fontInfo).typicalHalfwidthCharacterWidth, left = editor.getContainerDomNode().getBoundingClientRect().left + editor.getLayoutInfo().contentLeft; return { end: left + view.getLineLength(1) * sign, from: left + 5 * sign }; });
  assert.ok(Math.abs(now.on[0].right - wide.end) <= 1.5, `${now.on[0].right} ${wide.end}`); assert.ok(Math.abs(now.from[0].left - wide.from) <= 1.5);
  if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, 'wrap-signs.png') }); }
  await of(editor => { editor.setPosition({ lineNumber: 3, column: 1 }); }); await settle(); assert.deepEqual(await of(signs), { on: [], from: [] });
  await change(KEY('softWrapSignsOnCaretLineOnly'), false); now = await of(signs); assert.equal(now.on.length, 2 * (per - 1)); assert.equal(now.from.length, 2 * (per - 1));
  await press('Alt+z'); assert.deepEqual(await of(signs), { on: [], from: [] });
});

test('the wheel with Ctrl changes the font of one editor and of its tab alone', { skip }, async () => {
  const { open, page, settle, of, change } = await start({ mouseWheelZoom: true }); await open('a.txt', `|${lines(50)}`, 'plaintext', { group: 'right' }); await open('a.txt', `|${lines(50)}`);
  const size = editor => editor.getOption(code.EditorOption.fontInfo).fontSize, turn = async (by, times = 1) => { await page.mouse.move(200, 200); await page.keyboard.down('Control'); for (let step = 0; step < times; step++) await page.mouse.wheel(0, by); await page.waitForTimeout(60); await page.keyboard.up('Control'); await settle(); };
  await turn(-100, 3); assert.deepEqual([await of(size), await of(size, null, 'right')], [16, 13]); assert.equal(await of(editor => editor.getScrollTop()), 0);
  await open('B.java', '|class B { }', 'java'); assert.equal(await of(size), 13); await open('a.txt', ''); assert.equal(await of(size), 16);
  // The size of the settings goes on counting, and Reset Font Size takes the change back.
  await change('editor.fontSize', 20); await of(editor => editor.updateOptions({ fontSize: 20 })); assert.equal(await of(size), 23); await page.evaluate(() => code.command('editor.action.fontZoomReset')); assert.equal(await of(size), 20);
  await turn(100, 30); assert.equal(await of(size), 6); await turn(-100); assert.equal(await of(size), 7);
  await change(KEY('wheelZoomEditors'), 'all'); assert.equal(await of(size), 20); await turn(-100); assert.ok(await of(size) > 20); assert.ok(await of(size, null, 'right') > 13);
});

const scope = editor => { const box = editor.getContainerDomNode().getBoundingClientRect(), made = [...editor.getContainerDomNode().querySelectorAll('.rb-current-scope')].map(node => Math.round((node.getBoundingClientRect().top - box.top) / 20) + 1); return made.length ? [Math.min(...made), Math.max(...made)] : null; };
const at = (editor, [line, column]) => editor.setPosition({ lineNumber: line, column });
test('the block around the caret has its mark beside the line numbers', { skip }, async () => {
  const { open, change, of, settle } = await start(); const found = async (line, column) => { await of(at, [line, column]); await settle(); return of(scope); };
  await open('A.java', '|class A {\n  @Override\n  public void run(\n      int a) {\n    if (a > 0) {\n      call("}");\n    } else {\n      other();\n    }\n    one(() -> { two(); });\n  }\n}', 'java');
  assert.equal(await found(6, 8), null); await change(KEY('currentScope'), true);
  assert.deepEqual(await found(6, 8), [5, 7]); assert.deepEqual(await found(8, 8), [5, 9]); assert.deepEqual(await found(5, 9), [2, 11]); assert.deepEqual(await found(3, 8), [1, 12]);
  // Before the first brace and behind the last one it is the same block; one on a single line has no mark.
  assert.deepEqual(await found(5, 16), [5, 7]); assert.deepEqual(await found(12, 2), [1, 12]); assert.equal(await found(10, 17), null);
  await open('a.json', '|{\n  "a": 1,\n  "b": {\n    "c": [\n      2\n    ]\n  }\n}', 'json'); assert.deepEqual(await found(5, 7), [3, 7]); assert.deepEqual(await found(2, 4), [1, 8]);
  await open('a.xml', '|<a>\n  <b x="1"\n     y="2">\n    <c/>\n    text\n  </b>\n</a>', 'xml'); assert.deepEqual(await found(5, 6), [2, 6]); assert.equal(await found(4, 6), null); assert.deepEqual(await found(1, 2), [1, 7]);
  await open('q.sql', '|select (\n  1\n) from t', 'sql'); assert.equal(await found(2, 3), null); await open('A.java', '', 'java'); await change(KEY('currentScope'), false); assert.equal(await of(scope), null);
});

test('the marks beside the scroll bar have the height of the settings', { skip }, async () => {
  const { open, change, of, settle } = await start(); await open('a.txt', `|${lines(2000)}`);
  await of(editor => editor.createDecorationsCollection([{ range: { startLineNumber: 1000, startColumn: 1, endLineNumber: 1000, endColumn: 2 }, options: { description: 'mark', overviewRuler: { color: '#ff0000', position: 7 } } }])); await settle();
  const height = editor => { const canvas = editor.getContainerDomNode().querySelector('.decorationsOverviewRuler'), data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data; let made = 0; for (let y = 0; y < canvas.height; y++) { let isRed = false; for (let x = 0; x < canvas.width; x++) { const i = 4 * (y * canvas.width + x); if (data[i] > 200 && data[i + 1] < 60 && data[i + 3] > 100) isRed = true; } if (isRed) made++; } return made; };
  assert.equal(await of(height), 2); for (const wanted of [7, 1, 6]) { await change(KEY('errorStripeMarkHeight'), wanted); assert.equal(await of(height), wanted); }
});

test('every setting has the default of the original', { skip }, async () => {
  const { page } = await start(); assert.deepEqual(await page.evaluate(() => code.defaults()), {
    [KEY('softWrapFiles')]: true, [KEY('softWrapFilePatterns')]: '*.md; *.txt; *.rst; *.adoc', [KEY('softWrapAdditionalIndent')]: 0, [KEY('softWrapSignsOnCaretLineOnly')]: true, [KEY('verticalScrollJump')]: 0, [KEY('horizontalScrollOffset')]: 3, [KEY('horizontalScrollJump')]: 0,
    [KEY('caretBehavior')]: 'keep', [KEY('caretStopWords')]: 'current', [KEY('caretStopLines')]: 'neighbor', [KEY('wheelZoomEditors')]: 'active', [KEY('currentScope')]: false, [KEY('errorStripeMarkHeight')]: 2, [KEY('autoreparseDelay')]: 300, [KEY('refactoringOptions')]: 'editor',
    [KEY('preselectRename')]: true, [KEY('inlineDialogForLocals')]: true, 'rocketbrain.java.suppressWithAnnotation': true });
});

test('a comparison keeps its own wraps, and its keys, signs and marks follow the settings', { skip }, async () => {
  const { page, change, of, press, settle, errors } = await start(); await change(KEY('currentScope'), true);
  await page.evaluate(([before, after]) => { const model = (text, name) => code.textModel(text, 'java', 'file:///work/' + name), [left, right] = code.openDiff('left-box', model(before, 'old/notes.txt'), model(after, 'notes.txt')); Object.assign(window.editors, { original: left, modified: right }); right.setPosition({ lineNumber: 1, column: 1 }); right.focus(); }, [`class A {\n  int a;\n}\n// ${LONG}`, `class A {\n  int b;\n}\n// ${LONG}`]); await settle();
  // The names of the files have a pattern. A change of the patterns does not reach them either.
  for (const side of ['original', 'modified']) assert.equal(await of(wrapped, null, side), false, side); await change(KEY('softWrapFilePatterns'), '*.txt'); for (const side of ['original', 'modified']) assert.equal(await of(wrapped, null, side), false, side);
  await press('Control+ArrowRight', 'Control+ArrowRight'); assert.equal(await of(editor => editor.getPosition().column, null, 'modified'), 8);
  // In the head of the class there is no block around the caret yet.
  assert.equal(await of(scope, null, 'modified'), null); await press('Control+ArrowRight'); assert.deepEqual(await of(scope, null, 'modified'), [1, 3]); assert.deepEqual(errors, []);
});

test('the console of a data source is not wrapped by the usual patterns, and is by its own', { skip }, async () => {
  const { page, change, of, press, settle, errors } = await start(), sql = `select 'it''s', name from customer where id >= 1; -- ${LONG}`;
  // Its file stands in the folder of the program, below the name of the data source.
  await page.evaluate(text => { const model = window.models.console = code.textModel(text, 'sql', 'file:///ide/consoles/db/' + encodeURIComponent('ร้าน ก') + '/console.sql'), editor = window.editors.left = code.openEditor('left-box', null); editor.setModel(model); editor.setPosition({ lineNumber: 1, column: 1 }); editor.focus(); }, sql); await settle();
  const before = editor => editor.getModel().getLineContent(1).slice(0, editor.getPosition().column - 1); assert.equal(await of(wrapped), false);
  const stops = []; for (let step = 0; step < 6; step++) { await press('Control+ArrowRight'); stops.push((await of(before)).length); } assert.deepEqual(stops, [6, 8, 10, 11, 12, 13]);
  await change(KEY('softWrapFilePatterns'), '*.txt; console*.sql'); assert.equal(await of(wrapped), true); await press('Alt+z'); assert.equal(await of(wrapped), false); assert.deepEqual(errors, []);
});
