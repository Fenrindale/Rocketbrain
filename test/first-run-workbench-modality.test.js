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

test('a click beside the page of the import keeps the keys away from the editor behind it', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<main class="monaco-workbench rb-workbench"><textarea id="editor">int limit = 4;</textarea></main>');
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  await page.addScriptTag({ content: esbuild.buildSync({ entryPoints: [path.resolve(__dirname, '../desktop/workbench/rocketbrainFirstRunFocus.ts')],
    bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text });
  await page.evaluate(() => {
    const root = document.querySelector('main'), next = document.createElement('button');
    next.textContent = 'Skip Import'; window.reached = [];
    // The keys of the workbench are read on the window; Undo and Select All act on the active editor without the focus.
    window.addEventListener('keydown', event => reached.push(event.key));
    const guard = window.rb.mountFirstRun(root, (tag, classes) => Object.assign(document.createElement(tag), { className: classes }), () => [next], () => {});
    guard.panel.append(next); next.focus();
  });
  await page.mouse.click(20, 20);
  const overlay = page.getByRole('dialog', { name: 'Import Settings' });
  assert.equal(await overlay.evaluate(node => node === document.activeElement), true);
  assert.equal(await overlay.evaluate(node => getComputedStyle(node).outlineStyle), 'none');
  for (const key of ['a', 'z', 'y']) await page.keyboard.press('Control+' + key);
  assert.deepEqual(await page.evaluate(() => reached.filter(key => key !== 'Control')), []);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Skip Import');
});

test('project trust opened over first-run import takes pointer and keyboard input', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent('<main class="monaco-workbench rb-workbench"><button id="project">Project</button></main>');
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const bundle = esbuild.buildSync({ entryPoints: [path.resolve(__dirname, '../desktop/workbench/rocketbrainFirstRunFocus.ts')],
    bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text;
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
    const root = document.querySelector('main');
    const element = (tag, classes) => { const el = document.createElement(tag); el.className = classes; return el; };
    const skip = element('button', 'rb-first-run-skip');
    skip.textContent = 'Skip Import';
    window.choices = [];
    skip.onclick = () => window.choices.push('skip');
    const guard = window.rb.mountFirstRun(root, element, () => [skip], () => skip.focus());
    guard.panel.style.cssText = 'position:absolute;inset:150px 280px;display:flex;align-items:center;justify-content:center';
    guard.panel.append(skip);
    // Same shape as the installed project trust dialog: a backdrop appended to the workbench root.
    const backdrop = element('div', 'rb-clone-backdrop rb-project-trust-backdrop');
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:10001;display:flex;align-items:center;justify-content:center';
    const dialog = element('div', 'rb-project-trust-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-label', "Trust and Open Project 'project'?");
    const trust = element('button', '');
    trust.textContent = 'Trust Project';
    trust.style.cssText = 'width:400px;height:200px';
    trust.onclick = () => { window.choices.push('trust'); backdrop.remove(); };
    dialog.append(trust); backdrop.append(dialog); root.append(backdrop); trust.focus();
  });
  const trust = page.getByRole('dialog', { name: "Trust and Open Project 'project'?" });
  const importing = page.getByRole('dialog', { name: 'Import Settings' });
  assert.equal(await trust.evaluate(el => el.closest('[inert]') === null), true, 'the trust dialog is not inert');
  assert.equal(await importing.count(), 0, 'the import waits behind the trust dialog');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Trust Project');
  const box = await trust.getByRole('button').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  assert.deepEqual(await page.evaluate(() => window.choices), ['trust'], 'the click reaches the trust dialog, not hidden import buttons');
  await importing.waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Skip Import');
  assert.equal(await page.locator('#project').evaluate(el => el.inert), true);
});

test('IDE shortcuts do not run under the first-run Import screen', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<main class="monaco-workbench rb-workbench"><button id="project">Project</button></main>');
  await page.addStyleTag({ content: fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8') });
  const bundle = esbuild.buildSync({ entryPoints: [path.resolve(__dirname, '../desktop/workbench/rocketbrainFirstRunFocus.ts')],
    bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text;
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
    const root = document.querySelector('main');
    // Code OSS dispatches keybindings from a window keydown listener.
    window.dispatched = [];
    window.addEventListener('keydown', event => window.dispatched.push(event.key));
    const skip = document.createElement('button'); skip.textContent = 'Skip Import';
    const other = document.createElement('button'); other.textContent = 'Other Options';
    const element = (tag, classes) => { const el = document.createElement(tag); el.className = classes; return el; };
    const guard = window.rb.mountFirstRun(root, element, () => [skip, other], () => skip.focus());
    guard.panel.append(skip, other); skip.focus();
  });
  await page.keyboard.press('Control+Alt+S');
  await page.keyboard.press('F4');
  await page.keyboard.press('Alt+1');
  assert.deepEqual(await page.evaluate(() => window.dispatched), [], 'Settings, Edit Source and tool windows stay closed');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Other Options');
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.dispatched), ['Enter'], 'plain keys still reach the focused button');
});
