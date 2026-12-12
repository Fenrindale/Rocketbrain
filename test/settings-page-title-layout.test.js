'use strict';

// The Settings page title row stays at the very top of the page area, before and after scrolling, and the Advanced
// Settings search row sits right under it. 0.239.0 left the title 18px low over the top of the page.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
test('the Settings page title row sticks at the top of the page area', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(`<div class="monaco-workbench rb-workbench"><div class="rb-settings-body" style="height: 600px">
    <div class="rb-settings-content-pane"><div class="rb-settings-content">
      <h3 class="rb-settings-heading">Advanced Settings</h3>
      <div class="rb-advanced-settings-bar"><div class="rb-advanced-settings-search"><input class="rb-settings-input"></div></div>
      <div id="first" style="height: 2000px">first row</div>
    </div><div class="rb-settings-page-tools"><button class="rb-settings-page-tool">B</button></div></div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const measure = () => page.evaluate(() => {
    const top = selector => document.querySelector(selector).getBoundingClientRect().top;
    const heading = document.querySelector('.rb-settings-heading').getBoundingClientRect();
    return { content: top('.rb-settings-content'), heading: heading.top, headingBottom: heading.bottom,
      bar: top('.rb-advanced-settings-bar'), tools: top('.rb-settings-page-tools'), first: top('#first') };
  });
  const start = await measure();
  assert.equal(start.heading, start.content, 'the title row starts at the top of the page area');
  assert.ok(start.bar >= start.headingBottom - 0.5, 'nothing is covered by the title row');
  assert.ok(start.tools > start.heading && start.tools < start.headingBottom, 'the buttons sit in the title row');
  await page.evaluate(() => { document.querySelector('.rb-settings-content').scrollTop = 400; });
  const scrolled = await measure();
  assert.equal(scrolled.heading, scrolled.content, 'the title row stays at the top while the page scrolls');
  assert.ok(Math.abs(scrolled.bar - scrolled.headingBottom) <= 0.5, 'the search row stays right under the title row');
});

// orig-dg/settings-tree-group-expanded-0241.png: 25px rows across the tree, the arrow at 20px and the name at 34px from the
// tree's left edge for top rows, and 16px more for each level.
test('the Settings tree rows have the size and indents of the original tree', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const row = (label, depth, children) => `<button class="rb-settings-page${depth === 1 ? ' rb-settings-page-top' : ''}"
    style="padding-left: ${12 + (depth - 1) * 16}px"><span class="rb-settings-twisty${children ? ' codicon codicon-chevron-right' : ''}">${
    children ? '›' : ''}</span>${label}</button>`;
  await page.setContent(`<div class="monaco-workbench rb-workbench"><div class="rb-settings-sidebar" style="width: 200px">
    <div class="rb-settings-tree">${row('Database', 1, true)}${row('Query Execution', 2, true)}${row('Keymap', 1, false)}</div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const rows = await page.evaluate(() => {
    const left = document.querySelector('.rb-settings-tree').getBoundingClientRect().left;
    return [...document.querySelectorAll('.rb-settings-page')].map(element => {
      const box = element.getBoundingClientRect(), twisty = element.firstElementChild.getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(element.lastChild);
      return { height: box.height, rowLeft: box.left - left, width: box.width, twisty: twisty.left + twisty.width / 2 - left,
        text: range.getBoundingClientRect().left - left, weight: getComputedStyle(element).fontWeight };
    });
  });
  assert.deepEqual(rows.map(item => item.height), [25, 25, 25]);
  assert.deepEqual(rows.map(item => item.rowLeft), [0, 0, 0], 'the selection spans the whole tree');
  assert.deepEqual(rows.map(item => Math.round(item.twisty)), [20, 36, 20]);
  assert.deepEqual(rows.map(item => Math.round(item.text)), [34, 50, 34]);
  assert.deepEqual(rows.map(item => item.weight), ['600', '400', '600']);
});

// orig-dg/settings-sql-general-case-0242.png: under the tabs, the option table (276 of 584px) and the preview reach both edges of
// the page and fill it down to the buttons; option rows are 24px, names start 41px and values 161px from the table's edge.
test('Code Style > SQL > General lays out its table and preview like the original page', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(`<div class="monaco-workbench rb-workbench"><div class="rb-settings-body" style="display: flex; height: 600px">
    <div class="rb-settings-content-pane" style="display: flex; width: 800px"><div class="rb-settings-content">
      <h3 class="rb-settings-heading">Editor › Code Style › SQL › General</h3>
      <div class="rb-sql-code-style">
        <div class="rb-sql-scheme-row"><span class="rb-sql-scheme-label">Scheme:</span><button class="rb-sql-scheme">Default</button></div>
        <div class="rb-sql-tab-row"><div class="rb-sql-tabs"><button class="rb-sql-tab rb-sql-tab-selected">Case</button>
          <button class="rb-sql-tab">Queries</button></div><button class="rb-sql-hidden-tabs"></button></div>
        <div class="rb-sql-tab-body"><div class="rb-sql-options">
          <div class="rb-sql-option-row rb-sql-option-group"><span class="rb-sql-option-twisty"></span><span class="rb-sql-option-name">Word Case</span></div>
          <div class="rb-sql-option-row"><span class="rb-sql-option-name">Keywords</span><select class="rb-sql-option-select"><option>Do not change</option></select></div>
          <div class="rb-sql-option-row"><span class="rb-sql-option-name">Identifiers</span><span class="rb-sql-option-value">Do not change</span></div>
        </div><div class="rb-sql-preview"><div>select 1;</div></div></div>
      </div>
    </div></div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const box = await page.evaluate(() => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect();
    const content = rect('.rb-settings-content'), body = rect('.rb-sql-tab-body'), table = rect('.rb-sql-options'),
      preview = rect('.rb-sql-preview');
    const rows = [...document.querySelectorAll('.rb-sql-option-row')].map(row => row.getBoundingClientRect().height);
    const second = document.querySelectorAll('.rb-sql-option-row')[2];
    const range = document.createRange(); range.selectNodeContents(second.firstElementChild);
    return { content: [content.left, content.right, content.bottom], body: [body.left, body.right, body.bottom],
      table: table.width / body.width, previewLeft: preview.left - table.right, rows,
      name: range.getBoundingClientRect().left - table.left, value: second.lastElementChild.getBoundingClientRect().left - table.left };
  });
  assert.deepEqual(box.body, box.content, 'the table and preview reach the edges and the bottom of the page');
  assert.ok(Math.abs(box.table - 0.47) < 0.01, `the table takes 47% of the width (${box.table})`);
  assert.ok(Math.abs(box.previewLeft) <= 0.5, 'the preview starts where the table ends');
  assert.deepEqual(box.rows, [24, 24, 24]);
  assert.equal(Math.round(box.name), 41);
  assert.equal(Math.round(box.value), 161);
});
