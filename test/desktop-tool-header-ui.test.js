'use strict';

// The tool window header row as the stylesheet draws it in a browser: the originals end it with Options and Hide, and
// DataGrip's Database Explorer keeps its buttons in a toolbar row under the header.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
const css = () => fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');

test('a tool window header with Hide leaves out Code OSS close buttons, and one without keeps them',
  { skip: runtime.skip }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.setContent(`
      <main class="monaco-workbench rb-workbench">
        <section class="pane-composite-part" id="terminal">
          <div class="composite title"><div class="title-label"><h2>Terminal</h2></div>
            <div class="title-actions"><a aria-label="New Terminal">+</a></div>
            <div class="global-actions"><a aria-label="Hide Panel">x</a></div>
            <button class="rb-tool-header-options">…</button><button class="rb-tool-header-hide">—</button></div>
        </section>
        <section class="pane-composite-part" id="files">
          <div class="composite title"><div class="title-label"><h2>Files</h2></div>
            <div class="global-actions"><a aria-label="Hide Panel">x</a></div>
            <button class="rb-tool-header-options">…</button><button class="rb-tool-header-hide" hidden>—</button></div>
        </section>
        <section class="pane-composite-part rb-database-explorer-row" id="explorer">
          <div class="composite title"><div class="title-label"><h2>Database Explorer</h2></div>
            <div class="title-actions"><a aria-label="New">+</a></div>
            <button class="rb-tool-header-options">…</button><button class="rb-tool-header-hide">—</button></div>
        </section>
      </main>
    `);
    await page.addStyleTag({ content: css() });
    const shown = selector => page.locator(selector).evaluate(element => getComputedStyle(element).display !== 'none');
    assert.equal(await shown('#terminal .global-actions'), false, 'Hide Panel gives way to Hide');
    assert.equal(await shown('#terminal .title-actions'), true, 'the tool window buttons stay');
    assert.equal(await shown('#terminal .rb-tool-header-hide'), true);
    assert.equal(await shown('#files .global-actions'), true, 'without Hide, the header keeps its close button');
    assert.equal(await shown('#explorer .title-actions'), false, 'Database Explorer buttons are in the row below');
    assert.equal(await shown('#explorer .rb-tool-header-hide'), true);
  });

test('a left or right tool window shows its header buttons while active or under the mouse; a bottom one always',
  { skip: runtime.skip }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    const header = name => `<div class="composite title"><div class="title-label"><h2>${name}</h2></div>
      <div class="title-actions"><a>+</a></div><button class="rb-tool-header-options">…</button>
      <button class="rb-tool-header-hide">—</button></div>`;
    await page.setContent(`
      <style>.part { position: absolute; } .split-view-view { height: 150px; } .pane-header { display: flex; }</style>
      <main class="monaco-workbench rb-workbench">
        <section class="part sidebar" id="left" style="left:0;top:0;width:300px;height:400px">${header('Project')}
          <div class="monaco-pane-view"><div class="split-view-container">
            <div class="split-view-view" id="top"><div class="pane">Project tree</div></div>
            <div class="split-view-view" id="below"><div class="pane" id="structure">
              <div class="pane-header rb-left-bottom-header"><h3 class="title">Structure</h3>
                <button class="rb-left-bottom-options">…</button><button class="rb-left-bottom-hide">—</button></div>
              Structure tree</div></div>
          </div></div>
        </section>
        <section class="part auxiliarybar" id="right" style="left:700px;top:0;width:300px;height:400px">${header('Files')
          .replace('</div>\n      <div class="title-actions">', '</div><div class="rb-files-header-actions"><button>Attach</button></div>\n      <div class="title-actions">')
          .replace(/<\/div>$/, '<button class="rb-files-action" id="hide-files">—</button></div>')}
          <div class="monaco-pane-view"><div class="split-view-container">
            <div class="split-view-view"><div class="pane">Files tree</div></div></div></div>
        </section>
        <section class="part panel" id="bottom" style="left:0;top:450px;width:1000px;height:200px">${header('Terminal')}</section>
        <div id="editor" style="position:absolute;left:350px;top:0;width:300px;height:400px">editor</div>
      </main>
    `);
    await page.addStyleTag({ content: css() });
    const shown = selector => page.locator(selector).evaluate(element => getComputedStyle(element).visibility === 'visible');
    const state = async () => ({ project: await shown('#left > .composite.title > .rb-tool-header-hide'),
      structure: await shown('#structure .rb-left-bottom-hide'),
      files: (await Promise.all(['#right .rb-tool-header-hide', '#right .rb-files-header-actions', '#hide-files'].map(shown)))
        .reduce((all, one) => (all === one ? one : 'mixed')),
      terminal: await shown('#bottom .rb-tool-header-hide') });
    await page.mouse.move(500, 200);
    assert.deepEqual(await state(), { project: false, structure: false, files: false, terminal: true });
    await page.locator('#left').evaluate(element => element.classList.add('rb-tool-window-active'));
    assert.deepEqual(await state(), { project: true, structure: false, files: false, terminal: true });
    await page.locator('#left').evaluate(element => element.classList.remove('rb-tool-window-active'));
    await page.locator('#structure').evaluate(element => element.classList.add('rb-tool-window-active'));
    assert.deepEqual(await state(), { project: false, structure: true, files: false, terminal: true });
    await page.locator('#structure').evaluate(element => element.classList.remove('rb-tool-window-active'));
    await page.hover('#top');
    assert.deepEqual(await state(), { project: true, structure: false, files: false, terminal: true }, 'the mouse over Project');
    await page.hover('#structure');
    assert.deepEqual(await state(), { project: false, structure: true, files: false, terminal: true }, 'the mouse over Structure');
    await page.hover('#right .title-label');
    assert.deepEqual(await state(), { project: false, structure: false, files: true, terminal: true }, 'the mouse over the Files header');
  });
