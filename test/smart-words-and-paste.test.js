'use strict';

// "CamelHumps" words, the click on a part of a name and Reformat on paste in the real editor of Code OSS, as the build patches it
// (docs/desktop-05980-typing-and-saving.md). Where the caret stops was read in IntelliJ IDEA 2026.3. Needs ROCKETBRAIN_CODEOSS_SOURCE.

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { missingCheckout } = require('./helpers/code-oss-bundle');
const { openPage } = require('./helpers/editor-settings-page');

const runtime = browserRuntime(), skip = missingCheckout ?? (runtime.skip || false), KEY = name => `rocketbrain.editor.smartKeys.${name}`;
let browser;
test.before(async () => { if (!skip) browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); });
test.after(() => browser?.close());

/** The stops of a key in a line, as the line with a mark at each of them. */
async function stops({ open, press, text }, line, key, from = key.includes('Right') ? 0 : line.length) {
  await open(`${line}.${key}.java`, `${line.slice(0, from)}|${line.slice(from)}`, 'java'); const found = [];
  for (let step = 0; step < 20; step++) { await press(key); const at = (await text()).indexOf('|'); if (at === found.at(-1)) break; found.push(at); if (at === 0 || at === line.length) break; }
  return [...line].map((sign, at) => (found.includes(at) ? '|' : '') + sign).join('') + (found.includes(line.length) ? '|' : '');
}

test('"CamelHumps" words: Ctrl with the arrows stops at the parts of a name', { skip }, async () => {
  const page = await openPage(browser); assert.equal(await stops(page, 'totalOfHTTPRequests', 'Control+ArrowRight'), 'totalOfHTTPRequests|', 'not without the setting');
  await page.change(KEY('camelHumps'), true);
  for (const [line, right, left] of [
    ['totalOfHTTPRequests', 'total|Of|HTTP|Requests|', '|total|Of|HTTP|Requests'], ['MAX_ROW_COUNT', 'MAX|_ROW|_COUNT|', '|MAX_|ROW_|COUNT'],
    ['$tmp$Value', '$tmp|$Value|', '|$|tmp$|Value'], ['__init__', '__init|__|', '|__|init__'], ['_lead__twice', '_lead|__twice|', '|_|lead__|twice'], ['row2col', 'row2col|', '|row2col']]) {
    assert.equal(await stops(page, line, 'Control+ArrowRight'), right, line); assert.equal(await stops(page, line, 'Control+ArrowLeft'), left, line);
  }
  assert.deepEqual(page.errors, []); await page.page.close();
});

test('"CamelHumps" words: what is deleted and selected', { skip }, async () => {
  const page = await openPage(browser), { open, press, text, change } = page; await change(KEY('camelHumps'), true);
  await open('a.java', 'int |MAX_ROW = 1;', 'java'); const gone = []; for (let step = 0; step < 3; step++) { await press('Control+Delete'); gone.push(await text()); } assert.deepEqual(gone, ['int |_ROW = 1;', 'int |ROW = 1;', 'int | = 1;']);
  await open('b.java', 'int maxRowCount| = 1;', 'java'); await press('Control+Backspace'); assert.equal(await text(), 'int maxRow| = 1;');
  // Ctrl+W takes the part first and then the name.
  await open('c.java', 'int totalOf|Rows = 1;', 'java'); await press('Control+w'); assert.equal(await text(), 'int totalOf[Rows| = 1;'); await press('Control+w'); assert.equal(await text(), 'int [totalOfRows| = 1;');
  await open('d.java', 'int to|talOfRows = 1;', 'java'); await press('Control+w'); assert.equal(await text(), 'int [total|OfRows = 1;');
  await change(KEY('camelHumps'), false); await open('e.java', 'int to|talOfRows = 1;', 'java'); await press('Control+w'); assert.equal(await text(), 'int [totalOfRows| = 1;', 'the whole name at once');
  assert.deepEqual(page.errors, []); await page.page.close();
});

test('two clicks take the part of a name, or the name with the rows of Smart Keys off', { skip }, async () => {
  const page = await openPage(browser), { open, text, change, of } = page; await open('a.java', '|int totalOfRows = 1;', 'java'); await page.page.evaluate(() => code.smartKeys([]));
  const click = async column => { await of(editor => editor.setPosition({ lineNumber: 1, column: 1 })); const at = await of((editor, column) => { const place = editor.getScrolledVisiblePosition({ lineNumber: 1, column }), box = editor.getDomNode().getBoundingClientRect(); return [box.left + place.left + 2, box.top + place.top + 8]; }, column); await page.page.mouse.dblclick(...at); await page.settle(); return text(); };
  assert.equal(await click(11), 'int [totalOfRows| = 1;'); await change(KEY('camelHumps'), true); assert.equal(await click(11), 'int total[Of|Rows = 1;'); assert.equal(await click(6), 'int [total|OfRows = 1;'); assert.equal(await click(2), '[int| totalOfRows = 1;');
  // A hand that moves a little between press and release.
  await of(editor => editor.setPosition({ lineNumber: 1, column: 1 })); const at = await of(editor => { const place = editor.getScrolledVisiblePosition({ lineNumber: 1, column: 13 }), box = editor.getDomNode().getBoundingClientRect(); return [box.left + place.left + 2, box.top + place.top + 8]; });
  await page.page.waitForTimeout(600); await page.page.mouse.click(...at); await page.page.mouse.move(...at); await page.page.mouse.down({ clickCount: 2 }); await page.page.mouse.move(at[0] + 2, at[1]); await page.page.mouse.up({ clickCount: 2 }); await page.settle(); assert.equal(await text(), 'int totalOf[Rows| = 1;');
  await page.page.waitForTimeout(600); await change(KEY('camelHumpsDoubleClick'), false); assert.equal(await click(11), 'int [totalOfRows| = 1;'); assert.deepEqual(page.errors, []); await page.page.close();
});

/** What a paste makes of a text, what was asked of the extension, and the text after one Undo. */
async function pasted(page, marked, clip, { mode, language = 'java', answer, name = `${Math.random()}.${language}` } = {}) {
  const { open, text, change, press } = page; if (mode) await change(KEY('reformatOnPaste'), mode); await open(name, marked, language);
  await page.page.evaluate(([clip, answer]) => { if (!window.asked) code.smartKeys(window.asked = [], (...args) => window.answer?.(...args)); window.asked.length = 0; window.answer = answer && (() => answer); Object.values(window.editors)[0].trigger('keyboard', 'paste', { text: clip }); }, [clip, answer]); await page.settle();
  const after = await text(), asked = await page.page.evaluate(() => window.asked.map(([id, request]) => [id.split('.').at(-1), request.from, request.to, request.start, request.end, request.isWhole])); await press('Control+z'); return { after, asked, before: await text() };
}

test('Indent block moves pasted code as a whole to where it belongs, as one step with the paste', { skip }, async () => {
  const page = await openPage(browser), method = 'class A {\n    void go() {\n|\n    }\n}', loop = 'for (;;) {\n    run();\n}';
  let made = await pasted(page, method, loop, { mode: 'indentBlock' });
  assert.deepEqual(made, { after: 'class A {\n    void go() {\n        for (;;) {\n            run();\n        }|\n    }\n}', asked: [], before: method });
  // Code from deeper inside goes back, and a line that ends the clip leaves the one behind it.
  made = await pasted(page, 'class A {\n|    int b;\n}', '            int a = 1;\n            int c = 2;\n', { mode: 'indentBlock' }); assert.equal(made.after, 'class A {\n    int a = 1;\n    int c = 2;\n|    int b;\n}');
  // What stands behind code stays, and so does what goes into a comment or a text.
  for (const [marked, clip, after] of [['class A {\n    int a = |;\n}', 'call(\n1)', 'class A {\n    int a = call(\n1)|;\n}'], ['class A {\n    /*\n|\n     */\n}', 'one\n  two', 'class A {\n    /*\none\n  two|\n     */\n}']]) assert.equal((await pasted(page, marked, clip, { mode: 'indentBlock' })).after, after);
  const sql = await pasted(page, 'select id,\n|\nfrom a', 'name,\nkind', { mode: 'indentBlock', language: 'sql' }); assert.equal(sql.after, 'select id,\n    name,\n    kind|\nfrom a');
  assert.deepEqual(page.errors, []); await page.page.close();
});

test('Indent each line and Reformat block ask the extension, and its answer is one step with the paste; None does nothing', { skip }, async () => {
  const page = await openPage(browser), method = 'class A {\n    void go() {\n|\n    }\n}', clip = 'if (a)\nrun();';
  const row = [{ line: 4, column: 1, endLine: 4, endColumn: 9, text: '            ' }], all = 'class A {\n    void go() {\n        if (a)\n            run();|\n    }\n}';
  assert.deepEqual(await pasted(page, method, clip, { answer: row }), { after: all, asked: [['layPaste', 3, 4, 1, 15, false]], before: method }, 'Indent each line is the usual choice');
  assert.deepEqual(await pasted(page, method, clip, { mode: 'reformatBlock', answer: row }), { after: all, asked: [['layPaste', 3, 4, 1, 15, true]], before: method });
  assert.deepEqual(await pasted(page, 'class A { int a = |; }', '1+2', { answer: [{ line: 1, column: 20, endLine: 1, endColumn: 21, text: ' + ' }] }), { after: 'class A { int a = 1 + 2|; }', asked: [['layPaste', 1, 1, 19, 22, true]], before: 'class A { int a = |; }' });
  assert.deepEqual((await pasted(page, '{|}', '"a":1', { language: 'json' })).asked, [['layPaste', 1, 1, 2, 7, true]], 'other languages have Reformat block alone');
  assert.deepEqual((await pasted(page, '{|}', '"a":\n1', { language: 'json', mode: 'indentEachLine' })).asked, []); assert.deepEqual((await pasted(page, 'class A { int a = |; }', '1+2')).asked, [], 'one piece of a line has no indentation');
  const none = await pasted(page, method, clip, { mode: 'none' }); assert.deepEqual([none.after, none.asked], ['class A {\n    void go() {\nif (a)\nrun();|\n    }\n}', []]); assert.deepEqual(page.errors, []); await page.page.close();
});
