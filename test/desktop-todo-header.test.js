'use strict';

// TODO's header: the title, then the Project, Current File and Scope Based tabs (orig-idea/todo-toolwindow-0281.png and
// orig-dg/todo-toolwindow-0282.png). The selected tab comes from the rocketbrain.todo.tab context key; a click runs rocketbrain.todo.tab.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
test('TODO puts its three tabs after its title and switches them through the extension', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
  const workbench = path.resolve(__dirname, '../desktop/workbench');
  await page.setContent(`<style>.part { position: absolute; left: 49px; right: 49px; top: 633px; }
    .part > .title { display: flex; align-items: center; height: 41px; }</style>
    <main class="monaco-workbench rb-workbench"><section class="part panel pane-composite-part">
      <header class="composite title"><div class="title-label"><h2>TODO</h2></div>
        <button class="rb-tool-header-options" aria-label="Options"></button><button class="rb-tool-header-hide" aria-label="Hide"></button>
      </header></section></main>`);
  await page.addStyleTag({ content: fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8') });
  const bundle = esbuild.buildSync({ entryPoints: [path.join(workbench, 'rocketbrainFilesHeader.ts')],
    bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text;
  await page.addScriptTag({ content: bundle });
  const update = (shown, tab) => page.evaluate(([shown, tab]) => {
    window.ran = window.ran || [];
    window.rb.updateTodoHeader(document.querySelector('.rb-tool-header-options'), shown, tab, (...args) => window.ran.push(args));
  }, [shown, tab]);
  const header = () => page.evaluate(() => [...document.querySelector('.composite.title').children].flatMap(element =>
    element.classList.contains('rb-todo-tabs') ? [...element.children].map(tab => `${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}${tab.textContent}`)
      : [element.getAttribute('aria-label') ?? element.textContent]));
  await update(true, undefined);
  assert.deepEqual(await header(), ['TODO', '*Project', 'Current File', 'Scope Based', 'Options', 'Hide'], 'Project at first, as in the originals');
  // Each tab's box is 8 px from the next and its name starts 9 px inside it (orig-idea: boxes 115-168 and from 176, names at 124 and 185).
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.rb-todo-tabs > .rb-problems-tab')].map(tab => {
    const box = tab.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(tab.querySelector('span'));
    return { left: box.left, right: box.right, height: box.height, text: range.getBoundingClientRect().left };
  }));
  assert.deepEqual(boxes.map(box => Math.round(box.text - box.left)), [9, 9, 9]);
  // The first box starts 21 px after the title's text, as in the originals (TODO ends at 94, Project's box starts at 115); the installed
  // 0.283.0 started it 13 px early.
  const titleEnd = await page.evaluate(() => { const range = document.createRange(); range.selectNodeContents(document.querySelector('.title-label h2'));
    return range.getBoundingClientRect().right; });
  assert.equal(Math.round(boxes[0].left - titleEnd), 21);
  assert.deepEqual(boxes.slice(1).map((box, index) => Math.round(box.left - boxes[index].right)), [8, 8]);
  await page.getByRole('tab', { name: 'Current File' }).click();
  assert.deepEqual(await page.evaluate(() => window.ran), [['rocketbrain.todo.tab', 'current']]);
  await update(true, 'current');
  assert.deepEqual(await header(), ['TODO', 'Project', '*Current File', 'Scope Based', 'Options', 'Hide']);
  await page.getByRole('tab', { name: 'Current File' }).click();
  assert.equal((await page.evaluate(() => window.ran)).length, 1, 'the selected tab does nothing');
  // A project with Git has the tab of its active changelist (docs/desktop-05630-todo-changelist.md).
  const named = (tab, changes) => page.evaluate(([tab, changes]) => window.rb.updateTodoHeader(document.querySelector('.rb-tool-header-options'), true, tab, (...args) => window.ran.push(args), changes), [tab, changes]);
  await named('changes', 'Changes Changelist');
  assert.deepEqual(await header(), ['TODO', 'Project', 'Current File', 'Scope Based', '*Changes Changelist', 'Options', 'Hide']);
  await named('project', 'New changelist'); await page.getByRole('tab', { name: 'New changelist' }).click();
  assert.deepEqual((await page.evaluate(() => window.ran)).at(-1), ['rocketbrain.todo.tab', 'changes']);
  await named('changes', ''); assert.deepEqual(await header(), ['TODO', '*Project', 'Current File', 'Scope Based', 'Options', 'Hide'], 'without Git the tab is gone');
  await update(false, 'current');
  assert.deepEqual(await header(), ['TODO', 'Options', 'Hide'], 'another tool window has no TODO tabs');
});
