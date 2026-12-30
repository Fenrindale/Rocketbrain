'use strict';

// The documentation comments drawn in place of their text (desktop/workbench/rocketbrainRenderedComments.ts), in the real editor of Code OSS
// with the comments that the extension reads. Needs a checkout of the pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { missingCheckout, workbenchBundle } = require('./helpers/code-oss-bundle');
const { editorScript, editorStyles } = require('./helpers/code-oss-editor');
const { renderedComments } = require('../src/java/rendered-comments');

const runtime = browserRuntime(), skip = missingCheckout ?? (runtime.skip || false), shots = process.env.RB_PD_SHOTS;
const SHELF = `package shop;

import java.util.List;

/**
 * A shelf with <b>boxes</b> on it. The second sentence is <i>longer</i> than the first one, so that the line has to wrap somewhere in the window.
 * <p>
 * Another paragraph with <code>code</code> and a link to {@link List#size()}.
 *
 * @author someone
 * @since 1.2
 */
public class Shelf<T> {
    /** The number of boxes. */
    private int size;

    /**
     * Takes a box off the shelf.
     *
     * @param count how many
     * @return what is left
     * @throws IllegalStateException when the shelf is empty
     */
    public int take(int count) {
        return size - count;
    }

    // no documentation
    public void put(T what) {
        size++;
    }

    /**
     *
     */
    void empty() { }
}
`;
const LOOSE = "EditorOption: code.EditorOption, TokenizationRegistry: code.TokenizationRegistry, Registry: { as: () => undefined }, MenuRegistry: { addCommand: () => ({ dispose() {} }) }, ContextKeyExpr: { deserialize: () => undefined }";

let browser, scripts;
test.before(async () => { if (skip) return; browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); scripts = [await editorScript(), await workbenchBundle("export { createRenderedComments, firstRenderedLink, renderedCommentAt } from './rocketbrainRenderedComments';", 'made', { loose: LOOSE })]; });
test.after(() => browser?.close());
/** A window with one editor. isUsual: whether comments are drawn from the start. */
async function open(t, { text = SHELF, isUsual = false, width = 900, height = 700, at } = {}) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 1040 } }), errors = []; page.on('pageerror', error => errors.push(error.stack)); t.after(() => page.close());
  await page.setContent(`<!DOCTYPE html><div class="monaco-workbench rb-workbench vs-dark" style="position:absolute;inset:0;background:#191a1c;font:13px 'Segoe UI'"><div id="box" style="position:absolute;left:20px;top:20px;width:${width}px;height:${height}px"></div></div>`);
  await page.addStyleTag({ content: `${editorStyles}\n${fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8')}` });
  for (const content of scripts) await page.addScriptTag({ content });
  await page.exposeFunction('readComments', value => renderedComments(value, 'file:///shop/Shelf.java').comments);
  await page.evaluate(([value, usual, size, caret]) => {
    code.languageOf('java'); const box = document.getElementById('box'), editor = window.editor = code.editorIn(box); editor.layout(size); window.seen = []; window.usual = usual; window.isReady = true; window.reads = 0;
    window.modelOf = (content, name = 'Shelf') => code.textModel(content, 'java', `file:///shop/${name}.java`); editor.setModel(window.first = window.modelOf(value)); if (caret) editor.setPosition(caret);
    window.look = { width: 680, size: 13 };
    window.comments = made.createRenderedComments({ editors: () => [editor], usual: () => window.usual, look: () => window.look, title: () => 'Toggle Rendered View (Ctrl+Alt+Q)', wait: { edit: 30, again: 30 },
      read: async uri => { window.reads++; const model = editor.getModel(), version = model.getVersionId(); return !window.isReady || model.uri.toString() !== uri ? undefined : { version, comments: await window.readComments(model.getValue()) }; },
      follow: async (link, anchor) => { window.seen.push(['follow', link.link, link.version, Math.round(anchor.bottom - anchor.top) > 8]); return link.version === editor.getModel().getVersionId(); }, outside: address => window.seen.push(['outside', address]), menu: (point, toggle) => { window.seen.push(['menu']); window.fromMenu = toggle; } });
    /** The hidden lines, what is drawn from top to bottom, the caret and the lines on screen. */
    window.state = () => ({ hidden: editor._getViewModel().getHiddenAreas().map(area => `${area.startLineNumber}-${area.endLineNumber}`), caret: editor.getPosition().toString(),
      drawn: [...document.querySelectorAll('.view-zones > .rb-rendered-zone')].filter(zone => zone.style.display === 'block').sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top)).map(zone => zone.textContent.replace(/\s+/gu, ' ').trim().slice(0, 24)) });
  }, [text, isUsual, { width, height }, at]);
  // The editor paints in the next frame, which comes late in a browser without a window.
  const settle = async (time = 120) => { await page.waitForTimeout(time); await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))); };
  await page.waitForFunction(() => window.reads > 0); await settle(80);
  return { page, errors, state: () => page.evaluate(() => window.state()), at: (line, column = 1) => page.evaluate(([lineNumber, place]) => window.editor.setPosition({ lineNumber, column: place }), [line, column]),
    toggle: () => page.evaluate(() => window.comments.toggle(window.editor)), settle, shot: async name => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `rendered-${name}.png`) }); } } };
}

test('which comment the key is for, and the first link of a comment', { skip }, async t => {
  const { page } = await open(t);
  assert.deepEqual(await page.evaluate(() => { const items = [[4, 30], [6, 7], [9, 14], [20, 22]].map(([first, until]) => ({ comment: { first, until } })); return [3, 4, 7, 8, 14, 18, 22, 30, 31].map(line => made.renderedCommentAt(items, line)?.comment.first ?? null); }), [null, 4, 6, 4, 9, 4, 20, 4, null]);
  assert.deepEqual(await page.evaluate(() => [made.firstRenderedLink({ content: ['a', { t: 'b', c: ['c', { t: 'a', to: 7, c: [] }] }], sections: [] }), made.firstRenderedLink({ content: [], sections: [{ label: '', items: [[{ t: 'a', to: 3, c: [] }]] }] }), made.firstRenderedLink({ content: ['a'], sections: [] })]), [7, 3, 0]);
});

test('the comment of the declaration around the caret is drawn and becomes text again', { skip }, async t => {
  const { state, at, toggle, errors, settle } = await open(t);
  assert.deepEqual(await state(), { hidden: [], caret: '(1,1)', drawn: [] });
  // A line of an import belongs to no comment.
  await at(3); await toggle(); assert.deepEqual((await state()).hidden, []);
  await at(24, 9); await toggle(); await settle(50); assert.deepEqual(await state(), { hidden: ['17-23'], caret: '(24,9)', drawn: ['Takes a box off the shel'] });
  // A method without documentation is a part of its class.
  await at(30, 9); await toggle(); await settle(50); assert.deepEqual(await state(), { hidden: ['5-12', '17-23'], caret: '(30,9)', drawn: ['A shelf with boxes on it', 'Takes a box off the shel'] });
  await at(25, 9); await toggle(); await settle(50); assert.deepEqual((await state()).hidden, ['5-12']);
  // From inside a comment the caret goes to the declaration.
  await at(19, 5); await toggle(); await settle(50); assert.deepEqual([(await state()).hidden, (await state()).caret], [['5-12', '17-23'], '(24,5)']);
  assert.deepEqual(errors, []);
});

test('a file whose comments are drawn from the start: where they stand and how they look', { skip }, async t => {
  const { state, errors, page, shot, settle } = await open(t, { isUsual: true, height: 1000 });
  await page.evaluate(() => window.editor.setScrollTop(0)); await settle(50); await shot('all');
  const now = await state(); assert.deepEqual(now.hidden, ['5-12', '14-14', '17-23', '33-35']); assert.deepEqual(now.drawn.length, 4); assert.equal(now.caret, '(1,1)');
  const found = await page.evaluate(() => {
    const editor = window.editor, space = editor.getOption(code.EditorOption.fontInfo).spaceWidth, left = document.querySelector('.view-lines').getBoundingClientRect().left, lineTop = line => editor.getTopForLineNumber(line);
    return [...document.querySelectorAll('.view-zones > .rb-rendered-zone')].sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top)).map((zone, index) => {
      const drawn = zone.firstElementChild, box = drawn.getBoundingClientRect(), line = [13, 15, 24, 36][index];
      // The text of the declaration begins right below its comment.
      return { left: Math.round((box.left - left) / space), width: Math.round(box.width), isAbove: Math.round(parseFloat(zone.style.top) + parseFloat(zone.style.height)) === Math.round(lineTop(line)), isWhole: drawn.offsetHeight + 8 === parseFloat(zone.style.height), height: Math.round(box.height), font: getComputedStyle(drawn).fontFamily.includes('Segoe'), rows: [...drawn.querySelectorAll('.rb-java-doc-label')].map(item => item.textContent) };
    });
  });
  assert.deepEqual(found.map(({ left, width, isAbove, isWhole, font }) => ({ left, width, isAbove, isWhole, font })), [0, 4, 4, 4].map(left => ({ left, width: 680, isAbove: true, isWhole: true, font: true })));
  assert.deepEqual(found.map(({ rows }) => rows), [['Since:', 'Author:'], [], ['Params:', 'Returns:', 'Throws:'], []]);
  // One line of text, and nothing at all: a short stroke.
  assert.ok(found[1].height >= 33 && found[1].height <= 38, `${found[1].height}`); assert.equal(found[3].height, 18); assert.deepEqual(errors, []);
});

test('the mouse reaches a link, the icon in the gutter and the menu; a press beside them moves the caret to the declaration', { skip }, async t => {
  const { state, errors, page, shot, settle } = await open(t, { isUsual: true }); await page.evaluate(() => window.editor.setScrollTop(0)); await settle(50);
  const link = page.locator('.rb-rendered-zone a').first(); await link.click(); assert.deepEqual(await page.evaluate(() => window.seen.splice(0)), [['follow', 0, 1, true]]);
  await page.locator('.rb-rendered-zone a', { hasText: 'IllegalStateException' }).click(); assert.deepEqual(await page.evaluate(() => window.seen.splice(0)), [['follow', 1, 1, true]]);
  await page.locator('.rb-rendered-zone', { hasText: 'Takes a box' }).locator('.rb-java-doc-content').click({ position: { x: 5, y: 5 } }); assert.equal((await state()).caret, '(24,5)');
  // The pencil comes with the mouse.
  const pencils = () => page.evaluate(() => [...document.querySelectorAll('.rb-rendered-margin > .rb-rendered-mark')].filter(mark => !mark.hidden).length);
  assert.equal(await pencils(), 1); await page.mouse.move(400, 30); await settle(30); assert.equal(await pencils(), 0);
  await page.locator('.rb-rendered-zone', { hasText: 'number of boxes' }).hover(); assert.equal(await pencils(), 1); await shot('pencil');
  await page.locator('.rb-rendered-margin > .rb-rendered-mark:visible').click(); await settle(50); assert.deepEqual([(await state()).hidden, (await state()).caret], [['5-12', '17-23', '33-35'], '(14,5)']);
  // Beside the text the icon is another one, and draws the comment again.
  const top = await page.evaluate(() => window.editor.getTopForLineNumber(14)); await page.mouse.move(400, 20 + top + 11); await settle(50); await shot('page-icon');
  const mark = page.locator('.glyph-margin-widgets .rb-rendered-mark'); assert.equal(await mark.count(), 1); await mark.click(); await settle(50); assert.deepEqual([(await state()).hidden, (await state()).caret], [['5-12', '14-14', '17-23', '33-35'], '(15,5)']);
  await page.locator('.rb-rendered-zone', { hasText: 'number of boxes' }).click({ button: 'right' }); assert.deepEqual(await page.evaluate(() => window.seen.splice(0)), [['menu']]); await page.evaluate(() => window.fromMenu()); await settle(50);
  assert.deepEqual((await state()).hidden, ['5-12', '17-23', '33-35']); assert.deepEqual(errors, []);
});

test('edits move the drawn comments with their lines, change what is in them, and leave a new comment as text', { skip }, async t => {
  const { state, errors, page, settle } = await open(t, { isUsual: true, height: 1000 });
  const edit = (range, text) => page.evaluate(([place, value]) => { const [startLineNumber, startColumn, endLineNumber, endColumn] = place; window.editor.executeEdits('test', [{ range: { startLineNumber, startColumn, endLineNumber, endColumn }, text: value }]); return window.state().hidden; }, [range, text]);
  // At once, before the file has been read again.
  assert.deepEqual(await edit([4, 1, 4, 1], '\n\n'), ['7-14', '16-16', '19-25', '35-37']); await settle();
  const places = () => page.evaluate(() => [...document.querySelectorAll('.view-zones > .rb-rendered-zone')].map(zone => Math.round(parseFloat(zone.style.top) + parseFloat(zone.style.height))).sort((a, b) => a - b).every((bottom, index) => bottom === Math.round(window.editor.getTopForLineNumber([15, 17, 26, 38][index]))));
  assert.equal(await places(), true); assert.deepEqual((await state()).hidden, ['7-14', '16-16', '19-25', '35-37']);
  // Another program or a refactoring changes the text of a comment.
  await edit([16, 5, 16, 33], '/** How many boxes stand there. */'); await settle(200); assert.deepEqual((await state()).drawn.slice(0, 2), ['A shelf with boxes on it', 'How many boxes stand the']);
  // A comment that has been written just now stays text, and the others keep their state.
  await edit([31, 1, 31, 1], '    /** Puts a box there. */\n'); await settle(200); assert.deepEqual((await state()).hidden, ['7-14', '16-16', '19-25', '36-38']);
  // The class cannot be read for a moment.
  await edit([15, 1, 15, 1], '}}} class '); await settle(200); assert.deepEqual((await state()).hidden, ['7-14', '16-16', '19-25', '36-38']);
  // The text around a comment goes: with other text on its line it cannot be hidden.
  await edit([26, 1, 26, 1], ''); await edit([25, 8, 26, 5], ' '); assert.deepEqual((await state()).hidden, ['7-14', '16-16', '35-37']);
  await page.evaluate(() => window.editor.getModel().setValue('class A { }')); await settle(); assert.deepEqual(await state(), { hidden: [], caret: '(1,1)', drawn: [] }); assert.deepEqual(errors, []);
});

test('a place inside a drawn comment is shown as text, and what is on screen stays where it is', { skip }, async t => {
  const long = SHELF + Array.from({ length: 40 }, (_, index) => `/** The class number ${index}, with a comment that is drawn. */\nclass C${index} {\n    int a;\n}\n`).join('');
  const { state, errors, page, settle } = await open(t, { text: long, isUsual: true, height: 500 });
  await page.evaluate(() => { window.editor.setPosition({ lineNumber: 100, column: 3 }); window.editor.revealLineInCenter(100); }); await settle(50);
  const top = () => page.evaluate(() => Math.round(window.editor.getTopForLineNumber(100) - window.editor.getScrollTop())), before = await top();
  await page.evaluate(() => { window.usual = false; window.comments.reset(window.editor); }); await settle(50); assert.deepEqual([(await state()).hidden, await top()], [[], before]);
  await page.evaluate(() => { window.usual = true; window.comments.reset(window.editor); }); await settle(50); assert.equal((await state()).hidden.length, 44); assert.equal(await top(), before);
  // Finding a word in a comment.
  await page.evaluate(() => { window.editor.setSelection({ startLineNumber: 18, startColumn: 8, endLineNumber: 18, endColumn: 12 }); window.editor.revealLineInCenterIfOutsideViewport(18); }); await settle(50);
  assert.deepEqual([(await state()).caret, (await state()).hidden.slice(0, 3)], ['(18,12)', ['5-12', '14-14', '33-35']]); assert.equal(await page.evaluate(() => window.editor.getVisibleRanges().some(range => range.startLineNumber <= 18 && 18 <= range.endLineNumber)), true); assert.deepEqual(errors, []);
});

test('a file opened at a place inside a comment shows its text; one opened at its start does not', { skip }, async t => {
  const first = SHELF.slice(SHELF.indexOf('/**')), inside = await open(t, { isUsual: true, at: { lineNumber: 18, column: 8 } }), start = await open(t, { text: first, isUsual: true });
  assert.deepEqual([(await inside.state()).hidden, (await inside.state()).caret], [['5-12', '14-14', '33-35'], '(18,8)']);
  assert.deepEqual([(await start.state()).hidden, (await start.state()).caret], [['1-8', '10-10', '13-19', '29-31'], '(9,1)']);
});

test('a narrow editor wraps the text earlier, and another size or width draws it anew', { skip }, async t => {
  const { errors, page, settle, shot } = await open(t, { isUsual: true, height: 1000 }); await page.evaluate(() => window.editor.setScrollTop(0)); await settle(50);
  const first = () => page.evaluate(() => { const drawn = document.querySelector('.rb-rendered-comment'); return [Math.round(drawn.getBoundingClientRect().width), drawn.offsetHeight, parseFloat(drawn.parentElement.style.height) - drawn.offsetHeight]; }), [, height] = await first();
  await page.evaluate(() => window.editor.layout({ width: 420, height: 1000 })); await settle(); const [width, narrow, rest] = await first(); assert.ok(width < 400 && width > 280, `${width}`); assert.ok(narrow > height, `${narrow} ${height}`); assert.equal(rest, 8); await shot('narrow');
  await page.evaluate(() => { window.editor.layout({ width: 900, height: 1000 }); window.look = { width: 400, size: 18 }; window.comments.refresh(); }); await settle(); const [own, large, left] = await first(); assert.equal(own, 400); assert.ok(large > height); assert.equal(left, 8); assert.deepEqual(errors, []);
});

test('a file that is left and comes back has its comments as they were, before it is read again', { skip }, async t => {
  const { state, at, toggle, errors, page, settle } = await open(t); await at(24, 9); await toggle(); assert.deepEqual((await state()).hidden, ['17-23']);
  await page.evaluate(() => { window.second = window.modelOf('/** Another. */\nclass B {\n}\n', 'B'); window.editor.setModel(window.second); }); await settle(); assert.deepEqual((await state()).hidden, []);
  assert.deepEqual(await page.evaluate(() => { window.editor.setModel(window.first); return window.state().hidden; }), ['17-23']);
  // The extension comes later than the file.
  await page.evaluate(() => { window.isReady = false; window.usual = true; window.editor.setModel(window.modelOf('/** Late. */\nclass C {\n}\n', 'C')); }); await settle(400); assert.deepEqual((await state()).hidden, []);
  await page.evaluate(() => { window.isReady = true; window.comments.again(); }); await settle(); assert.deepEqual((await state()).hidden, ['1-1']);
  await page.evaluate(() => window.comments.dispose()); await settle(50); assert.deepEqual(await state(), { hidden: [], caret: '(2,1)', drawn: [] }); assert.deepEqual(errors, []);
});

test('seven hundred comments are drawn within a moment', { skip }, async t => {
  const many = `public class Big {\n${Array.from({ length: 700 }, (_, index) => `    /**\n     * The method number ${index}, see {@link #m${index}(int)}.\n     *\n     * @param a the first\n     * @return a number\n     */\n    public int m${index}(int a) {\n        return a;\n    }\n`).join('\n')}}\n`;
  const { page, errors, settle } = await open(t, { text: many }); await settle(500);
  const time = await page.evaluate(() => { const start = performance.now(); window.usual = true; window.comments.reset(window.editor); return performance.now() - start; }); t.diagnostic(`${Math.round(time)} ms`);
  assert.equal(await page.evaluate(() => window.state().hidden.length), 700); assert.ok(time < 4000, `${time}`); assert.deepEqual(errors, []);
});
