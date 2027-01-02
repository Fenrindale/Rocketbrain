'use strict';

// The tabs of Documentation in the title of its window, in a page (desktop/workbench/rocketbrainDocumentation.ts connectDocumentationTabs and
// rocketbrainMessagesWindow.ts createHeaderTabs; docs/desktop-06010-tool-windows.md): Show Hidden Tabs, the cross, the middle button, and a menu
// that is about the tab it was opened on.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');

const runtime = browserRuntime(), workbench = path.resolve(__dirname, '../desktop/workbench');

test('tabs without room are behind Show Hidden Tabs, and the menu of a tab is about that tab', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 760, height: 300 } }), errors = []; page.on('pageerror', error => errors.push(String(error)));
  const bundle = await workbenchBundle("export { connectDocumentationTabs } from './rocketbrainDocumentation';");
  await page.setContent(`<!DOCTYPE html><div class="monaco-workbench rb-workbench" style="position:fixed;inset:0;font:13px/1.4 'Segoe UI', sans-serif;--vscode-foreground:#dfe1e5;color:#dfe1e5;background:#1e1f22"><div class="part auxiliarybar rb-tool-window-active" style="position:absolute;left:10px;top:10px;width:560px;height:200px"><div class="composite title" style="display:flex;align-items:center;height:35px"><div class="title-label"><h2 style="font-size:13px">Documentation</h2></div><div class="title-actions"><button>Back</button><button>Forward</button></div><button class="rb-tool-header-options" style="width:26px">…</button><button class="rb-tool-header-hide" style="width:26px">–</button></div></div></div>`);
  await page.addStyleTag({ content: fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8') }); await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
    window.ran = []; window.menus = []; window.commands = {}; const root = document.querySelector('.monaco-workbench');
    window.strip = made.connectDocumentationTabs({ root, mode: () => 'java', run: async (...args) => { ran.push(args); }, say: error => { throw error; }, command: (id, run) => { commands[id] = run; return { dispose() {} }; }, menu: (_point, label, entries) => menus.push({ label, entries }) });
    window.tell = rows => commands['rocketbrain.desktop.documentationTabs']('rocketbrain.java.documentation', rows); window.options = document.querySelector('.rb-tool-header-options'); window.strip.update(options, 'java');
  });
  const tabs = count => [...Array.from({ length: count }, (_, at) => ({ id: at + 1, title: `worth${at + 1}(Box)`, kind: 'method', shown: false })), { title: '* ArrayList()', kind: 'constructor', shown: true }];
  const seen = () => page.$$eval('.rb-terminal-tab', items => items.filter(item => item.offsetWidth).map(item => item.textContent)), more = page.getByRole('button', { name: 'Show Hidden Tabs' }), ran = () => page.evaluate(() => ran.splice(0));
  await page.evaluate(rows => tell(rows), tabs(1)); assert.deepEqual(await seen(), ['worth1(Box)', '* ArrayList()']); assert.equal(await more.isVisible(), false); assert.equal(await page.getByRole('button', { name: 'Forward' }).isVisible(), true, 'Back and Forward stay in the title');
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'documentation-tabs.png') });
  await page.evaluate(rows => tell(rows), tabs(6)); const shown = await seen(); assert.ok(shown.length < 7 && shown.length > 1); assert.equal(shown.at(-1), '* ArrayList()', 'the chosen tab keeps its place'); await more.click();
  const hidden = await page.evaluate(() => menus.at(-1).entries.map(entry => entry.title)); assert.deepEqual([...shown.slice(0, -1), ...hidden], tabs(6).slice(0, -1).map(tab => tab.title)); await page.evaluate(() => menus.at(-1).entries.at(-1).run()); assert.deepEqual(await ran(), [['rocketbrain.java.documentationShowTab', { id: 6 }]]);
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'documentation-tabs-hidden.png') });
  // More room brings them back.
  await page.evaluate(() => { document.querySelector('.part').style.width = '740px'; }); await page.waitForFunction(count => [...document.querySelectorAll('.rb-terminal-tab')].filter(item => item.offsetWidth).length > count, shown.length);
  const first = page.getByRole('tab', { name: 'worth1(Box)' }); await first.click({ button: 'right' }); assert.deepEqual(await ran(), [], 'a right click leaves the chosen tab');
  const option = () => page.evaluate(() => strip.option('following')), row = name => page.evaluate(name => commands[`rocketbrain.desktop.documentationTab.${name}`](), name); assert.equal(await option(), false);
  await row('closeOthers'); assert.deepEqual(await ran(), [['rocketbrain.java.documentationCloseOthers', { id: 1 }]]); assert.equal(await option(), true, 'the next row is about the tab on show'); await row('keep'); assert.deepEqual(await ran(), [['rocketbrain.java.documentationPin', { id: null }]]);
  await first.click({ button: 'middle' }); await first.hover(); await first.getByRole('button').click(); await first.click({ position: { x: 20, y: 8 } }); assert.deepEqual(await ran(), [['rocketbrain.java.documentationCloseTab', { id: 1 }], ['rocketbrain.java.documentationCloseTab', { id: 1 }], ['rocketbrain.java.documentationShowTab', { id: 1 }]]);
  await page.evaluate(() => strip.update(options, undefined)); assert.equal(await page.locator('.rb-terminal-tabs, .rb-header-tabs-more').count(), 0); assert.deepEqual(errors, []);
});
