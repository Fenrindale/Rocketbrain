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
