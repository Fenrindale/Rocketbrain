'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
test('right Files header follows the reference order and routes pointer and keyboard actions to Files', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
  const workbench = path.resolve(__dirname, '../desktop/workbench');
  await page.setContent(`<style>
    .part { position: absolute; left: 935px; right: 9px; top: 42px; }
    .part > .title { display: flex; height: 35px; padding-inline: 8px; box-sizing: border-box; }
  </style>
  <main class="monaco-workbench rb-workbench"><section class="part auxiliarybar pane-composite-part rb-tool-window-active">
    <header class="composite title"><div class="title-label">Files</div>
      <div class="title-actions"><button>New Scratch</button></div>
      <div class="global-actions"><button>Maximize</button></div>
      <button class="rb-tool-header-options" aria-haspopup="menu" aria-label="Files options"></button>
    </header></section></main>`);
  await page.addStyleTag({ content: fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8') });
  const bundle = esbuild.buildSync({ entryPoints: [path.join(workbench, 'rocketbrainFilesHeader.ts')],
    bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text;
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
    const options = document.querySelector('.rb-tool-header-options');
    const nodes = {
      root: [{ handle: 'project', collapsibleState: 2 }, { handle: 'scratches', collapsibleState: 1 }],
      project: [{ handle: 'src', collapsibleState: 1 }, { handle: 'file', collapsibleState: 0 }],
      src: [{ handle: 'file', collapsibleState: 0 }], scratches: []
    };
    window.called = [];
    const tree = { visible: true, root: { children: nodes.root },
      dataProvider: { getChildren: async () => { throw Error('A fresh root discards the live tree handles'); } },
      expand: async item => {
        if (!Object.values(nodes).some(items => items.includes(item))) throw Error('Unrendered item');
        item.children = nodes[item.handle];
        window.called.push('expand ' + item.handle);
      } };
    options.onclick = () => window.called.push('Files options');
    window.mount = (active, trusted, selectable) => window.rb.updateFilesHeader(options, active, trusted, selectable, {
      run: async id => { window.called.push(id); }, tree: () => tree, error: err => { throw err; }
    });
    window.mount(true, true, true);
  });
  const buttons = page.getByRole('button');
  const labels = () => buttons.evaluateAll(items => items.map(el => el.getAttribute('aria-label') || el.textContent));
  assert.deepEqual(await labels(), ['Attach Directory to Project', 'Select Opened File', 'Expand All', 'Collapse All', 'Files options', 'Hide Files']);
  assert.deepEqual(await buttons.evaluateAll(items => items.map(el => {
    const rect = el.getBoundingClientRect(); return Math.round(rect.x + rect.width / 2);
  })), [1227, 1260, 1286, 1312, 1338, 1364]);
  const attach = page.getByRole('button', { name: 'Attach Directory to Project' });
  await attach.click();
  await page.keyboard.press('Tab');
  const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label'));
  assert.equal(await focused(), 'Select Opened File');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await page.keyboard.press('End');
  assert.equal(await focused(), 'Hide Files');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Hide Files' }).click();
  assert.deepEqual(await page.evaluate(() => window.called), ['rocketbrain.db.project.attachDirectory',
    'rocketbrain.db.files.selectOpenedFile', 'expand project', 'expand scratches', 'expand src',
    'workbench.actions.treeView.rocketbrain.dbFiles.collapseAll', 'Files options', 'workbench.action.closeAuxiliaryBar']);
  await page.evaluate(() => window.mount(true, false, false));
  assert.equal(await attach.isDisabled(), true);
  await page.keyboard.press('Home');
  assert.equal(await focused(), 'Expand All');
  await page.evaluate(() => window.mount(false, false, false));
  assert.deepEqual(await labels(), ['New Scratch', 'Maximize', 'Files options']);
});
