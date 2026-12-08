'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
test('native modal mouse and keyboard input remain available across first-run import', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<main class="monaco-workbench rb-workbench"><button id="project">Project</button><section id="old" inert></section></main>');
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const bundle = esbuild.buildSync({ entryPoints: [path.resolve(__dirname, '../desktop/workbench/rocketbrainFirstRunFocus.ts')],
    bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text;
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
    const root = document.querySelector('main');
    window.addNative = () => {
      const native = document.createElement('div');
      native.className = 'monaco-modal-editor-block';
      native.setAttribute('role', 'dialog');
      native.setAttribute('aria-label', 'Workspace Trust');
      const close = document.createElement('button');
      close.textContent = 'Close Workspace Trust';
      close.onclick = () => native.remove();
      native.addEventListener('keydown', event => { if (event.key === 'Escape') native.remove(); });
      native.append(close); root.append(native); close.focus();
    };
    window.addNative();
    const skip = document.createElement('button');
    skip.textContent = 'Skip Import';
    const element = (tag, classes) => { const el = document.createElement(tag); el.className = classes; return el; };
    const guard = window.rb.mountFirstRun(root, element, () => [skip], () => skip.focus());
    guard.panel.append(skip);
    skip.onclick = () => { guard.dispose(); guard.overlay.remove(); };
  });
  const trust = page.getByRole('dialog', { name: 'Workspace Trust' });
  const importing = page.getByRole('dialog', { name: 'Import Settings' });
  assert.equal(await trust.isVisible(), true);
  assert.equal(await importing.count(), 0);
  await trust.getByRole('button').click({ timeout: 3000 });
  await importing.waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Skip Import');
  assert.equal(await page.locator('#project').evaluate(el => el.inert), true);

  await page.evaluate(() => window.addNative());
  await trust.waitFor();
  assert.equal(await importing.count(), 0);
  await page.keyboard.press('Escape');
  await importing.waitFor();
  await importing.getByRole('button').click({ timeout: 3000 });
  assert.equal(await page.locator('#project').evaluate(el => el.inert), false);
  assert.equal(await page.locator('#old').evaluate(el => el.inert), true);
});
