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
