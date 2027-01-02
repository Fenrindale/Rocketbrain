'use strict';

// The window Create Bookmark List in a browser (desktop/workbench/rocketbrainTreeKeys.ts, docs/desktop-05980-typing-and-saving.md).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');

const runtime = browserRuntime();

test('Create Bookmark List offers a free name that is chosen, and refuses one that is taken', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close()); const page = await browser.newPage({ viewport: { width: 640, height: 400 } }), failures = []; page.on('pageerror', error => failures.push(String(error)));
  const styles = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8'), colors = '--vscode-foreground:#dfe1e5;--vscode-panel-border:#393b40;--vscode-input-background:#1e1f22;--vscode-input-foreground:#dfe1e5;--vscode-focusBorder:#3574f0;--vscode-button-background:#3574f0;--vscode-button-foreground:#fff;--vscode-descriptionForeground:#9da0a8;--vscode-errorForeground:#db5c5c';
  await page.setContent(`<!DOCTYPE html><style>:root{${colors}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px "Segoe UI";color-scheme:dark}.codicon{display:inline-block;width:16px;height:16px}${styles}</style><div class="monaco-workbench rb-workbench vs-dark" style="height:400px"><button id="before">before</button></div>`);
  await page.addScriptTag({ content: await workbenchBundle("export { showBookmarkList } from './rocketbrainTreeKeys';", 'made') });
  const open = names => page.evaluate(names => { document.querySelector('#before').focus(); window.answer = undefined; void made.showBookmarkList({ root: document.querySelector('.monaco-workbench'), closeDialog: undefined }, { names }).then(value => { window.answer = value ?? 'nothing'; }); }, names), answer = () => page.waitForFunction(() => answer).then(() => page.evaluate(() => answer));
  const dialog = page.getByRole('dialog', { name: 'Create Bookmark List' }), field = page.getByLabel('Bookmark list', { exact: true }), create = dialog.getByRole('button', { name: 'Create' });
  await open(['shop']); assert.equal(await field.inputValue(), 'New List'); assert.deepEqual(await field.evaluate(one => [document.activeElement === one, one.selectionStart, one.selectionEnd]), [true, 0, 8]); if (process.env.RB_PD_SHOTS) { fs.mkdirSync(process.env.RB_PD_SHOTS, { recursive: true }); await dialog.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'bookmark-list.png') }); }
  await page.keyboard.type('shop'); assert.equal(await create.isDisabled(), true); assert.match(await dialog.textContent(), /There is a list with this name/u); await page.keyboard.press('Enter'); assert.equal(await dialog.count(), 1); await field.fill(' Review '); await dialog.getByLabel('Use as default list').check(); await create.click(); assert.deepEqual(await answer(), { name: 'Review', isDefault: true });
  await open(['New List', 'New List (1)']); assert.equal(await field.inputValue(), 'New List (2)'); await page.keyboard.press('Enter'); assert.deepEqual(await answer(), { name: 'New List (2)', isDefault: false });
  await open([]); await page.keyboard.press('Escape'); assert.equal(await answer(), 'nothing'); assert.equal(await page.evaluate(() => document.activeElement.id), 'before'); assert.deepEqual(failures, []);
});
