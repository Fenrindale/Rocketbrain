'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

test('DataGrip Explorer shows one title and keeps its view toolbar available',
  { skip: runtime.skip }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.setContent(`
      <main class="monaco-workbench rb-workbench">
        <aside class="pane-composite-part rb-single-database-explorer">
          <div class="composite title"><div class="title-label"><h2>Database Explorer</h2></div></div>
          <div class="monaco-pane-view">
            <div class="pane">
              <div class="pane-header rb-database-explorer-header expanded">
                <div class="twisty-container"></div><h3 class="title">Database Explorer</h3>
                <div class="actions"><div class="actions-container"><button id="new-source">+</button></div></div>
              </div>
            </div>
            <div class="pane"><div class="pane-header"><h3 class="title" id="catalog">Schema Catalog</h3></div></div>
          </div>
        </aside>
      </main>
    `);
    await page.addStyleTag({ content: fs.readFileSync(path.join(__dirname,
      '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
    const styles = await page.evaluate(() => {
      const style = selector => getComputedStyle(document.querySelector(selector));
      return {
        title: style('.composite.title h2').textTransform,
        duplicate: style('.rb-database-explorer-header h3.title').display,
        twisty: style('.rb-database-explorer-header .twisty-container').display,
        toolbar: style('.rb-database-explorer-header .actions').display,
        otherTitle: style('#catalog').display,
      };
    });
    assert.deepEqual(styles, { title: 'none', duplicate: 'none', twisty: 'none',
      toolbar: 'flex', otherTitle: 'block' });
    await page.locator('#new-source').click();
    assert.equal(await page.locator('#new-source').isVisible(), true);
    await page.locator('.rb-database-explorer-header').evaluate(header => header.classList.remove('expanded'));
    assert.equal(await page.locator('.rb-database-explorer-header h3.title').evaluate(title =>
      getComputedStyle(title).display), 'block', 'the collapsed view retains its restore label');
  });

test('empty DataGrip Explorer quick actions occupy wide rows below the native toolbar',
  { skip: runtime.skip }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.setContent(`
      <main class="monaco-workbench rb-workbench">
        <div id="tree" class="rb-database-quick-start-host" style="width:455px;height:620px">
          <div id="native-tree">Native tree rows</div>
          <section class="rb-database-quick-start" aria-label="Create a data source">
            <section class="rb-database-quick-start-group">
              <h3 class="rb-database-quick-start-heading">Create Data Source</h3>
              <button class="rb-workbench-button rb-database-quick-start-button">PostgreSQL</button>
              <button class="rb-workbench-button rb-database-quick-start-button">MySQL</button>
              <button class="rb-workbench-button rb-database-quick-start-button">Microsoft SQL Server</button>
              <button class="rb-workbench-button rb-database-quick-start-button">All Data Sources</button>
            </section>
            <section class="rb-database-quick-start-group">
              <h3 class="rb-database-quick-start-heading">Connect to Cloud Provider</h3>
              <button class="rb-workbench-button rb-database-quick-start-button" disabled>Google Cloud</button>
            </section>
          </section>
        </div>
      </main>
    `);
    await page.addStyleTag({ content: fs.readFileSync(path.join(__dirname,
      '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
    const layout = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const overlay = rect('.rb-database-quick-start');
      const buttons = [...document.querySelectorAll('.rb-database-quick-start-group:first-child button')]
        .map(button => button.getBoundingClientRect());
      const heading = rect('.rb-database-quick-start-group:nth-child(2) h3');
      return { left: buttons[0].left - overlay.left, width: buttons[0].width, height: buttons[0].height,
        rowStep: buttons[1].top - buttons[0].top, groupGap: heading.top - buttons.at(-1).bottom,
        // The tree behind can still take the focus, but is not seen and takes no click.
        native: [getComputedStyle(document.querySelector('#native-tree')).opacity, getComputedStyle(document.querySelector('#native-tree')).pointerEvents],
        disabled: getComputedStyle(document.querySelector('button:disabled')).opacity };
    });
    assert.deepEqual(layout, { left: 15, width: 425, height: 34, rowStep: 42,
      groupGap: 39, native: ['0', 'none'], disabled: '0.72' });
    await page.locator('#tree').evaluate(tree => tree.classList.remove('rb-database-quick-start-host'));
    assert.equal(await page.locator('#native-tree').evaluate(tree => getComputedStyle(tree).opacity), '1');
  });
