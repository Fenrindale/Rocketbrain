'use strict';

// A tool window that draws its title itself, such as Database Output, and the one after it (setTitleInView and
// keepClearOfRightToolWindowBar in desktop/workbench/rocketbrainToolWindowLayouts.ts). With a checkout of the pinned Code OSS in
// ROCKETBRAIN_CODEOSS_SOURCE its real grid and its real parts lay the window out in a browser: the grid passes over a part whose place
// and size are what they were.

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { codeOssBundle, missingCheckout, workbenchBundle } = require('./helpers/code-oss-bundle');

const runtime = browserRuntime(), skip = missingCheckout ?? (runtime.skip || false);

async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<!doctype html><style>body { margin: 0; } main { position: relative; width: 800px; height: 600px; } .split-view-container, .split-view-view, .monaco-split-view2 { position: absolute; width: 100%; height: 100%; overflow: hidden; } .part { width: 100%; height: 100%; overflow: hidden; box-sizing: border-box; }
    .title { height: 35px; } .rb-title-in-view > .title { display: none; } .tall { height: 2000px; } .content { overflow: hidden; } #bar { position: absolute; right: 0; top: 0; width: 42px; height: 600px; } #bar[hidden] { display: none; }</style><main></main><div id="bar" hidden></div>`);
  await page.addScriptTag({ content: await codeOssBundle(`export { GridView } from './base/browser/ui/grid/gridview.js'; export { Part } from './workbench/browser/part.js'; export { Event } from './base/common/event.js';`,
    { own: /^(?:workbench\/browser\/part|workbench\/common\/(?:component|memento)|platform\/theme\/common\/themeService)\.ts$/u }) });
  await page.addScriptTag({ content: await workbenchBundle("export { focusDrawnWindow, keepClearOfRightToolWindowBar, setTitleInView } from './rocketbrainToolWindowLayouts';") });
  await page.evaluate(() => {
    const none = code.Event.None, services = [{ onDidColorThemeChange: none, getColorTheme: () => ({}) }, { onWillSaveState: none }, { registerPart: () => ({ dispose() {} }), isFloatingPanelsEnabled: () => false }];
    // What the parts of the workbench add: the body takes what the title leaves.
    class Tool extends code.Part {
      constructor(id, options) { super(id, options, ...services); this.minimumWidth = this.minimumHeight = 50; this.maximumWidth = this.maximumHeight = Infinity; this.times = 0; this.element = document.createElement('div'); this.element.className = 'part'; this.create(this.element); }
      createTitleArea(parent) { const title = document.createElement('div'); title.className = 'title'; parent.append(title); return title; }
      createContentArea(parent) { const content = document.createElement('div'); content.className = 'content'; content.innerHTML = '<div class="pane"><div class="rb-gitw"><div role="tree" tabindex="0" class="tall"></div></div></div>'; parent.append(content); return content; }
      layout(width, height, top, left) { super.layout(width, height, top, left); this.layoutContents(width, height); this.times++; }
      toJSON() { return {}; }
    }
    const grid = new code.GridView(), panel = window.panel = new Tool('panel', { hasTitle: true }), editor = new Tool('editor', { hasTitle: false }); document.querySelector('main').append(grid.element);
    const host = { parts: new Map([['workbench.parts.panel', panel], ['workbench.parts.editor', editor]]), mainContainerDimension: { width: 800 }, layout: () => grid.layout(800, 600) };
    made.keepClearOfRightToolWindowBar(host, document.getElementById('bar'));
    grid.addView(editor, 300, [0]); grid.addView(panel, 300, [1]); grid.layout(800, 600);
    window.inView = isInView => made.setTitleInView(host, 'workbench.parts.panel', panel.element, isInView);
    window.drag = height => { grid.resizeView([1], { height }); };
    window.look = () => { const box = panel.element.getBoundingClientRect(), title = panel.element.querySelector('.title').getBoundingClientRect(), body = panel.element.querySelector('.content').getBoundingClientRect(); return { part: box.height, title: title.height, body: body.height, over: Math.round(title.height + body.height - box.height), scrolled: panel.element.scrollTop }; };
    window.focusTree = () => { made.focusDrawnWindow(panel.element.querySelector('.pane')); return document.activeElement.getAttribute('role'); };
    window.editor = editor;
  });
  return { page, errors };
}

test('a part that hides its title or shows it again gives its body the height at once', { skip }, async t => {
  const { page, errors } = await open(t), look = () => page.evaluate(() => window.look());
  assert.deepEqual(await look(), { part: 300, title: 35, body: 265, over: 0, scrolled: 0 });
  await page.evaluate(() => window.inView(true)); assert.deepEqual(await look(), { part: 300, title: 0, body: 300, over: 0, scrolled: 0 }, 'no empty strip below Database Output');
  await page.evaluate(() => window.inView(false)); assert.deepEqual(await look(), { part: 300, title: 35, body: 265, over: 0, scrolled: 0 });
  // The reported way: the edge is dragged while Database Output is in front, then Find comes and takes the focus.
  await page.evaluate(() => { window.inView(true); window.drag(340); }); assert.equal((await look()).body, 340);
  await page.evaluate(() => window.inView(false)); assert.equal(await page.evaluate(() => window.focusTree()), 'tree'); assert.deepEqual(await look(), { part: 340, title: 35, body: 305, over: 0, scrolled: 0 });
  assert.deepEqual(errors, []);
});

test('the focus does not scroll a part that is still too tall over its title', { skip }, async t => {
  const { page } = await open(t);
  await page.evaluate(() => { document.querySelector('.content').style.overflow = 'visible'; window.panel.element.querySelector('.content').style.height = '335px'; });
  assert.equal(await page.evaluate(() => window.focusTree()), 'tree'); assert.equal((await page.evaluate(() => window.look())).scrolled, 0);
});

test('the parts keep clear of the right tool window bar as soon as it is shown, and take its place when it goes', { skip }, async t => {
  const { page } = await open(t), widths = () => page.evaluate(() => new Promise(done => setTimeout(() => done([window.panel, window.editor].map(part => [part.element.style.paddingRight, part.element.querySelector('.content').offsetWidth])), 50)));
  assert.deepEqual(await widths(), [['', 800], ['', 800]]);
  await page.evaluate(() => { document.getElementById('bar').hidden = false; }); assert.deepEqual(await widths(), [['42px', 758], ['42px', 758]]);
  // The title of a part beside the bar stays padded clear when it is shown again.
  await page.evaluate(() => { window.inView(true); window.inView(false); }); assert.deepEqual(await widths(), [['42px', 758], ['42px', 758]]);
  await page.evaluate(() => { document.getElementById('bar').hidden = true; }); assert.deepEqual(await widths(), [['', 800], ['', 800]]);
});
