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
