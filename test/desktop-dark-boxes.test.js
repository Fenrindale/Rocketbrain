'use strict';

// Two looks of the dark window (desktop/workbench/rocketbrainWorkbench.css): a check box is dark wherever it stands, and the words of an
// empty list of the Data Sources window stand in the middle without a scroll bar.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');

const css = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8'), runtime = browserRuntime(), skip = runtime.skip || false;

async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await page.setContent(`<style>body { margin: 0; }${css}</style><div id="root" class="monaco-workbench rb-workbench vs-dark" style="position:relative;width:1000px;height:700px"></div>`); return page;
}

test('Show edited only of Recent Files has a dark box in a dark theme, and so has every other popup', { skip }, async t => {
  const page = await open(t); await page.addScriptTag({ content: await workbenchBundle("export { showRecentFiles } from './rocketbrainRecentFiles';") });
  await page.evaluate(() => { made.showRecentFiles(document.getElementById('root'), { tools: [], files: [{ label: 'console [one.sqlite]', icon: 'file', open() {} }], edited: [], editedOnly: false, locations() {} }); });
  const box = page.locator('.rb-recent-files input[type="checkbox"]'), scheme = () => box.evaluate(input => getComputedStyle(input).colorScheme); assert.equal(await box.count(), 1);
  assert.equal(await scheme(), 'dark'); await page.evaluate(() => { document.getElementById('root').classList.replace('vs-dark', 'vs'); }); assert.equal(await scheme(), 'normal');
  await page.evaluate(() => { const root = document.getElementById('root'); root.classList.replace('vs', 'hc-black'); root.innerHTML = ['rb-home-recent-popup', 'rb-fd', 'rb-settings-dialog', 'rb-gitd', 'rb-any-other'].map(name => `<div class="${name}"><input type="checkbox"><input type="radio"></div>`).join(''); });
  assert.deepEqual(await page.locator('input').evaluateAll(inputs => inputs.map(input => getComputedStyle(input).colorScheme)), Array(10).fill('dark'));
});

test('an empty list of the Data Sources window has its words in the middle and nothing to scroll', { skip }, async t => {
  const page = await open(t);
  for (const height of [900, 665, 400]) {
    await page.evaluate(height => { document.getElementById('root').innerHTML = `<div class="rb-datasources-sidebar" style="height:${height}px;width:249px;display:flex;flex-direction:column"><div class="rb-datasources-list"><div class="rb-datasources-list-empty">No matches found</div></div></div>`; }, height);
    const seen = await page.locator('.rb-datasources-list').evaluate(list => { const range = document.createRange(); range.selectNodeContents(list.firstChild); const words = range.getBoundingClientRect(), box = list.getBoundingClientRect(); return { over: list.scrollHeight - list.clientHeight, bar: list.offsetWidth - list.clientWidth, middle: Math.abs((words.top + words.bottom) / 2 - (box.top + box.bottom) / 2) < 1.5, height: Math.round(box.height) }; });
    assert.deepEqual(seen, { over: 0, bar: 0, middle: true, height: Math.min(350, Math.round(height * 0.52)) }, `${height} px`);
  }
});
