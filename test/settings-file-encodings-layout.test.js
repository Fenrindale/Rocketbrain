'use strict';

// Editor > File Encodings drawn by rocketbrainFileEncodingsPage.ts with the workbench styles in a browser, measured against
// orig-dg/settings-file-encodings-0250.json from the top of the page area (y 40 there): the Global and Project Encoding buttons
// at 43 and 72, the path table from 105 to 378 across the page, its note at 384, the properties button at 462, the check box
// row at 491 indented 20 px, the Create UTF-8 files list centred at 546 and its note at 566. The encoding list opens under its
// button, 6 px further left (settings-file-encodings-global-popup-0250.png: the list at 356,107 for the button at 362,83).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
const moduleScript = () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainFileEncodingsPage.ts'), 'utf8');
  const body = /^\/\/ BEGIN ROCKETBRAIN FILE ENCODINGS PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FILE ENCODINGS PAGE\r?$/m.exec(source)[1];
  return transformSync(`${body.replace(/^export /gm, '')}\nwindow.createFileEncodingsPage = createFileEncodingsPage;`,
    { loader: 'ts', target: 'es2022' }).code;
};

test('Editor > File Encodings puts its rows and its encoding list where the original does', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  await page.setContent(`<div class="monaco-workbench rb-workbench" style="font: 13px/1.4 'Segoe UI', sans-serif; display: flex; height: 860px">
    <div class="rb-settings-dialog" style="display: flex; flex: 1"><div class="rb-settings-content-pane" style="width: 649px">
    <div class="rb-settings-content"></div></div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  await page.addScriptTag({ content: moduleScript() });
  const measured = await page.evaluate(() => {
    const host = { element(tag, className) { const element = document.createElement(tag); if (className) element.className = className; return element; } };
    const content = document.querySelector('.rb-settings-content');
    window.createFileEncodingsPage(host, { content, windows: true, locale: () => 'ko-kr', project: () => true,
      configuration: { inspect: () => ({ defaultValue: 'utf8', default: { value: 'utf8', override: 'utf8' } }) },
      staged: () => undefined, stage() {} }).render();
    const pane = document.querySelector('.rb-settings-content-pane').getBoundingClientRect();
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const top = selector => Math.round((box(selector).top - pane.top) * 10) / 10;
    const middle = selector => Math.round(((box(selector).top + box(selector).bottom) / 2 - pane.top) * 10) / 10;
    const page = box('.rb-encodings-table');
    const button = box('[aria-label="Global Encoding"]');
    document.querySelector('[aria-label="Global Encoding"]').click();
    const list = box('.rb-encoding-list');
    return { global: top('[aria-label="Global Encoding"]'), project: top('[aria-label="Project Encoding"]'),
      table: [top('.rb-encodings-table'), Math.round(page.bottom - pane.top)], note: top('.rb-encodings-note'),
      properties: top('[aria-label="Default encoding for properties files"]'), check: top('.rb-encodings-check'),
      indent: Math.round(box('.rb-encodings-check').left - page.left), bom: middle('.rb-encodings-bom'), bomNote: top('.rb-encodings-bom-note'),
      columns: Math.abs(box('[aria-label="Global Encoding"]').left - box('[aria-label="Project Encoding"]').left),
      heights: [button.height, box('.rb-encodings-tools').height, box('.rb-encodings-header').height],
      list: [Math.round(list.left - button.left), Math.round(list.top - button.bottom)], rows: list.height };
  });
  const near = (actual, expected) => Math.abs(actual - expected) <= 2.5 ? 'ok' : `${actual} for ${expected}`;
  assert.deepEqual({ global: near(measured.global, 43), project: near(measured.project, 72),
    table: [near(measured.table[0], 105), near(measured.table[1], 378)], note: near(measured.note, 384),
    properties: near(measured.properties, 462), check: near(measured.check, 491), bom: near(measured.bom, 546),
    bomNote: near(measured.bomNote, 566) }, { global: 'ok', project: 'ok', table: ['ok', 'ok'], note: 'ok', properties: 'ok',
    check: 'ok', bom: 'ok', bomNote: 'ok' });
  assert.equal(measured.indent, 20, 'the check box row is indented 20 px');
  assert.equal(measured.columns, 0, 'the two encoding buttons share a column');
  assert.deepEqual(measured.heights, [24, 25, 25]);
  assert.deepEqual(measured.list, [-6, 0], 'the list opens under its button, 6 px further left');
  assert.equal(measured.rows, 7 * 24 + 16 + 2, 'seven 24 px rows in 8 px of space and a 1 px border');
});
