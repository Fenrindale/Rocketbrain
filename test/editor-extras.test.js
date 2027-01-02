'use strict';

// Advanced Settings > Editor (desktop/workbench/rocketbrainEditorExtras.ts, docs/desktop-05940-advanced-settings.md) in the real editor of Code OSS, as the
// build patches it. Needs ROCKETBRAIN_CODEOSS_SOURCE.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { missingCheckout } = require('./helpers/code-oss-bundle');
const { openPage } = require('./helpers/editor-settings-page');

const runtime = browserRuntime(), skip = missingCheckout ?? (runtime.skip || false), shots = process.env.RB_PD_SHOTS;
let browser;
test.before(async () => { if (!skip) browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); });
test.after(() => browser?.close());
const KEY = name => `rocketbrain.editor.${name}`;
const paste = (made, text) => made.of((editor, value) => editor.trigger('keyboard', 'paste', { text: value, pasteOnNewLine: true, multicursorText: null }), text);

test('signs that cannot be seen show their short names in a box, and the caret passes each as one sign', { skip }, async () => {
  const { page, open, press, text, of, errors, settle } = await openPage(browser);
  await open('signs.txt', '|a\u0001b\u200bc\u00a0d\u202ee\ufefff\u007fg\u0085h\u200di\nplain');
  const names = () => page.locator('.view-line .mtkcontrol').allTextContents();
  assert.deepEqual(await names(), ['SOH', 'ZWSP', 'NBSP', 'RLO', 'ZWNBSP', 'DEL', 'NEL'], 'a joiner belongs to its word');
  const look = await page.locator('.view-line .mtkcontrol').first().evaluate(node => { const own = getComputedStyle(node); return [own.boxShadow !== 'none', own.color === getComputedStyle(node.parentElement).color, own.backgroundImage, own.backgroundColor]; });
  assert.deepEqual(look, [true, true, 'none', 'rgba(0, 0, 0, 0)']);
  await press('ArrowRight', 'ArrowRight'); assert.equal((await text()).indexOf('|'), 2);
  // The caret stands behind the box.
  const [box, caret] = await page.evaluate(() => [document.querySelector('.view-line .mtkcontrol').getBoundingClientRect().right, document.querySelector('.cursor').getBoundingClientRect().left]); assert.ok(Math.abs(box - caret) < 3, `${box} ${caret}`);
  if (shots) await page.locator('#left').screenshot({ path: path.join(shots, 'signs.png') });
  await of(editor => editor.updateOptions({ renderControlCharacters: false })); await settle(); assert.deepEqual(await names(), []); assert.deepEqual(errors, []);
});

test('a tab is a line, an arrow or a chevron, as wide as the tab, and changes in an open editor', { skip }, async () => {
  const { page, open, change, errors } = await openPage(browser, { renderWhitespace: 'all' });
  await open('tabs.txt', '|\tone\ta b\n\t\ttwo');
  const marks = () => page.locator('.view-overlays svg path').evaluateAll(all => all.map(node => { const { width, height } = node.getBBox(); return { d: node.getAttribute('d'), width: Math.round(width), height: Math.round(height) }; }));
  const line = await marks();
  assert.equal(line.length, 2); assert.equal(line[1].d.split('M').length - 1, 2, 'one box for each of two tabs'); assert.ok(line[1].height <= 2 && line[1].width > 40, JSON.stringify([line[1].width, line[1].height]));
  if (shots) await page.locator('#left').screenshot({ path: path.join(shots, 'tab-line.png') });
  await change(KEY('tabCharacter'), 'arrow'); const arrow = await marks(); assert.equal(arrow[1].d.split('M').length - 1, 4, 'a shaft and a head for each'); assert.ok(arrow[1].height > line[1].height);
  if (shots) await page.locator('#left').screenshot({ path: path.join(shots, 'tab-arrow.png') });
  await change(KEY('tabCharacter'), 'chevron'); const chevron = await marks(); assert.equal(chevron[1].d.split('M').length - 1, 2); assert.ok(chevron[1].width < arrow[1].width);
  if (shots) await page.locator('#left').screenshot({ path: path.join(shots, 'tab-chevron.png') });
  await change(KEY('tabCharacter'), null); assert.deepEqual(await marks(), line); assert.deepEqual(errors, []);
});

test('a line copied without a selection goes above, to the caret, or trimmed into the line', { skip }, async () => {
  const made = await openPage(browser), { open, text, change, errors } = made, line = '    copied();\n';
  await open('a.txt', 'first\nsec|ond\nthird'); await paste(made, line); assert.equal(await text(), 'first\n    copied();\nsec|ond\nthird');
  await change(KEY('pasteCopiedLine'), 'caret'); await open('b.txt', 'first\nsec|ond'); await paste(made, line); assert.equal(await text(), 'first\nsec    copied();\n|ond');
  await change(KEY('pasteCopiedLine'), 'trim'); await open('c.txt', 'first\nsec|ond'); await paste(made, line); assert.equal(await text(), 'first\nseccopied();|ond');
  // Before the first letter the caret is not inside the line.
  await open('d.txt', 'first\n  |  second'); await paste(made, line); assert.equal(await text(), 'first\n    copied();\n  |  second');
  await change(KEY('pasteCopiedLine'), null); await open('e.txt', 'on|e'); await paste(made, line); assert.equal(await text(), '    copied();\non|e'); assert.deepEqual(errors, []);
});

test('after a line comment the caret goes to the next line, but not with a selection, at the end or when it is off', { skip }, async () => {
  const { page, open, text, change, of, settle, errors } = await openPage(browser);
  const comment = async () => { await page.evaluate(() => code.command('editor.action.commentLine')); await settle(); };
  await open('a.txt', 'first li|ne\nsecond line\nthird'); await comment(); assert.equal(await text(), 'first line\nsecond l|ine\nthird');
  await comment(); assert.equal(await text(), 'first line\nsecond line\nthird|'); await comment(); assert.equal(await text(), 'first line\nsecond line\nthird|', 'there is no line below');
  await of(editor => editor.setSelection({ startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 4 })); await comment(); assert.equal(await text(), '[fir|st line\nsecond line\nthird');
  await of(editor => editor.setPosition({ lineNumber: 1, column: 3 })); await change(KEY('moveCaretAfterLineComment'), false); await comment(); assert.equal(await text(), 'fi|rst line\nsecond line\nthird');
  // A wrapped line is left as a whole.
  await change(KEY('moveCaretAfterLineComment'), null); await open('b.md', `${'long words '.repeat(5)}|${'long words '.repeat(40)}\nnext`); await comment(); assert.match(await text(), /\n(?=.*\|)n?/u); assert.equal((await text()).split('\n')[0].includes('|'), false); assert.deepEqual(errors, []);
});

test('the font size shows for a moment, with a way back and to the settings', { skip }, async () => {
  const { page, open, of, change, settle, errors } = await openPage(browser, { mouseWheelZoom: true });
  await open('a.txt', '|text\nmore'); await open('b.txt', 'other', 'plaintext', { group: 'right' });
  const size = () => of(editor => editor.getRawOptions().fontSize), box = page.locator('.rb-zoom-box');
  const wheel = async delta => { await page.mouse.move(200, 120); await page.keyboard.down('Control'); await page.mouse.wheel(0, delta); await page.keyboard.up('Control'); await settle(); };
  await wheel(-100); assert.equal(await size(), 14); assert.equal(await box.count(), 1); assert.equal(await box.locator('.rb-zoom-size').textContent(), 'Font size: 14pt'); assert.equal(await box.locator('.rb-zoom-reset').textContent(), 'Reset to 13pt');
  const [node, editor] = await page.evaluate(() => ['.rb-zoom-box', '#left-box'].map(name => { const { left, right, bottom } = document.querySelector(name).getBoundingClientRect(); return { middle: (left + right) / 2, bottom }; }));
  assert.ok(Math.abs(node.middle - editor.middle) < 2 && editor.bottom - node.bottom > 10 && editor.bottom - node.bottom < 40, JSON.stringify([node, editor]));
  if (shots) await page.locator('#left').screenshot({ path: path.join(shots, 'zoom.png') });
  await wheel(-100); assert.equal(await box.count(), 1, 'one box'); assert.equal(await box.locator('.rb-zoom-size').textContent(), 'Font size: 15pt');
  await box.locator('.rb-zoom-reset').click(); await settle(); assert.equal(await size(), 13); assert.equal(await box.count(), 0);
  await page.evaluate(() => { window.asked = []; code.commands(id => { window.asked.push(id); }); }); await wheel(-100); await box.locator('.rb-zoom-settings').click(); assert.deepEqual(await page.evaluate(() => window.asked), [['rocketbrain.desktop.settingsDialog', { page: 'Editor > General' }]]);
  // It goes by itself, stays under the pointer, and does not come when it is off.
  await wheel(-100); await box.waitFor({ state: 'detached', timeout: 5000 }); await change(KEY('showZoomIndicator'), false); await wheel(-100); assert.equal(await box.count(), 0);
  await change(KEY('showZoomIndicator'), null); await wheel(-100); await box.hover(); await page.waitForTimeout(3000); assert.equal(await box.count(), 1); assert.deepEqual(errors, []);
});

test('a file with a very long line opens wrapped, and the line numbers are smaller than the text by what is set', { skip }, async () => {
  const { page, open, of, change, errors } = await openPage(browser, { lineNumbers: 'on' }); await change(KEY('softWrapLinesLongerThan'), 1000);
  await open('short.log', `|${'x'.repeat(999)}\nend`); const plain = await of(editor => editor._getViewModel().getLineCount()); assert.equal(plain, 2);
  await open('long.log', `|${'word '.repeat(300)}\nend`); assert.ok(await of(editor => editor._getViewModel().getLineCount()) > 10);
  // What is typed later does not change it, and Soft-Wrap still turns it.
  await open('short.log', ''); await of(editor => editor.getModel().setValue('y'.repeat(4000))); assert.equal(await of(editor => editor._getViewModel().getLineCount()), 1);
  const sizes = () => page.evaluate(() => ['.margin-view-overlays .line-numbers', '.view-line'].map(name => parseFloat(getComputedStyle(document.querySelector(name)).fontSize)));
  assert.deepEqual(await sizes(), [12, 13]); await change(KEY('lineNumberFontDelta'), 0); assert.deepEqual(await sizes(), [13, 13]); await change(KEY('lineNumberFontDelta'), -4); assert.deepEqual(await sizes(), [9, 13]); assert.deepEqual(errors, []);
});
