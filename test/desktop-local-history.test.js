'use strict';

// The Local History windows (desktop/workbench/rocketbrainLocalHistory.ts) in a browser, with the extension's side on a real folder.
// The diff editor of Code OSS is replaced by two texts.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { setting } = require('./helpers/history-setting');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const runtime = browserRuntime();
const colors = { foreground: '#dfe1e5', 'panel-border': '#2b2d30', descriptionForeground: '#868a91', disabledForeground: '#6f737a', 'button-background': '#3574f0', 'button-foreground': '#fff', 'editor-background': '#1a1b1d', 'editorWidget-background': '#2b2d30', focusBorder: '#3574f0', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', 'input-border': '#4e5157',
  'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#fff', 'list-inactiveSelectionBackground': '#2b2d30', 'gitDecoration-addedResourceForeground': '#73bd79', 'gitDecoration-modifiedResourceForeground': '#70aeff', 'gitDecoration-deletedResourceForeground': '#6f737a', 'toolbar-activeBackground': '#4e5157', 'toolbar-hoverBackground': '#393b40', 'inputValidation-infoBackground': '#25324d', 'textLink-foreground': '#548af7', 'editor-findMatchHighlightBackground': '#75571b' };

async function open(t, files) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 792 } }), failures = [], css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  page.on('pageerror', error => failures.push(String(error)));
  await page.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px Segoe UI}${css}</style><div class="monaco-workbench rb-workbench" style="height:792px;position:relative"></div>`);
  await page.addScriptTag({ content: buildSync({ stdin: { contents: "export * from './rocketbrainLocalHistory'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text });
  const rig = await setting(t, files);
  await page.exposeFunction('extension', request => rig.call('ask', request));
  await page.evaluate(() => {
    const root = document.querySelector('.monaco-workbench'); window.commands = {}; window.told = { found: [], jumps: [], steps: [], options: [] };
    const dialogs = { root, closeDialog: undefined, menu: (point, label, entries) => { made.showRecordedMenu(root, point, label, entries); }, pickFile: async () => undefined, pickFolder: async () => undefined };
    const host = {
      open: async (title, size) => { let end; const closed = new Promise(resolve => { end = resolve; }), frame = document.createElement('div'); told.window = { title, ...size }; root.append(frame); return { root, focus() {}, close() { for (const part of root.querySelectorAll('.rb-lh')) part.remove(); end(); }, closed }; },
      diff: (container, changed) => {
        const left = document.createElement('pre'), right = document.createElement('pre'); for (const one of [left, right]) { one.style.cssText = 'flex:1;margin:0;padding:8px;overflow:auto'; container.style.display = 'flex'; container.append(one); } left.className = 'old'; right.className = 'now'; let count;
        return { show: async (one, other) => { left.textContent = one.text ?? ''; right.textContent = other.text ?? ''; left.hidden = one.state === 'none'; count = one.text === other.text ? 0 : 1; changed(); }, clear() { left.textContent = right.textContent = ''; count = undefined; }, layout() {}, options(value) { told.options.push(value); },
          step(by) { told.steps.push(by); }, count: () => count, line: () => 3, find(text) { told.found.push(text); }, focus() {}, dispose() { told.disposed = true; } };
      },
      dialogs: () => dialogs, jump: async (uri, line) => { told.jumps.push([uri, line]); }
    };
    made.connectLocalHistory({ dialogs, run: (_command, request) => extension(request), command: (id, run) => { commands[id] = request => run(request, host); } });
  });
  rig.answer((request, id) => page.evaluate(([name, value]) => commands[name](value), [id, request]));
  t.after(() => assert.deepEqual(failures, []));
  const until = async (read, wanted) => { let last; for (let turn = 0; turn < 150; turn++) { last = await read(); try { assert.deepEqual(last, wanted); return; } catch { await new Promise(resolve => setTimeout(resolve, 30)); } } assert.deepEqual(last, wanted); };
  return { ...rig, page, until, told: name => page.evaluate(key => told[key], name), list: page.locator('.rb-lh-row'), names: () => page.locator('.rb-lh-name').allTextContents(), button: name => page.locator('.rb-lh').getByRole('button', { name, exact: true }), menu: async name => page.getByRole('menu').first().locator('[role^=menuitem]', { hasText: name }).first().click(),
    side: name => page.locator(`pre.${name}`).textContent(), shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}
const settled = rig => rig.history.storeOf(rig.at('a.txt')).settled();

test('the history of a file: rows, sides, search and revert', { skip: runtime.skip }, async t => {
  const rig = await open(t, { 'a.txt': 'one\n' }), { page, until, names, side, button, list, shot } = rig, doc = rig.document('a.txt');
  doc.text = 'one\ntwo\n'; await doc.save(); await settled(rig); await rig.history.mark('Build started', { system: true }); await rig.call('putLabel', 'checked');
  rig.put('a.txt', 'one\ntwo\nthree\n'); doc.text = 'one\ntwo\nthree\n'; rig.outside('change', 'a.txt'); await rig.history.flush();
  const done = rig.call('show', rig.uri('a.txt'));
  await until(names, ['External change', 'checked', 'Build started', 'Modify a.txt']); assert.deepEqual(await rig.told('window'), { title: 'Local History: a.txt', width: 1200, height: 792 });
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Activity History'); assert.equal(await list.first().getAttribute('aria-selected'), 'true');
  await until(() => side('old'), 'one\ntwo\n'); assert.equal(await side('now'), 'one\ntwo\nthree\n'); assert.equal(await page.locator('.rb-lh-differences').textContent(), '1 difference');
  assert.match(await page.locator('.rb-lh-title').first().textContent(), /^Before /u); assert.equal(await page.locator('.rb-lh-title').last().textContent(), 'Current'); await shot('lh-file');
  assert.match(await button('Create Patch…').evaluate(node => getComputedStyle(node).fontFamily), /^codicon/u, 'the buttons show icons');
  await page.keyboard.press('End'); await until(() => side('old'), 'one\n');
  // Several rows: from the oldest to the newest of them.
  await page.keyboard.press('Shift+ArrowUp'); await until(() => side('now'), 'one\ntwo\n'); assert.match(await page.locator('.rb-lh-title').last().textContent(), /^After /u);

  await button('View Options').click(); await rig.menu('Show System Events'); await until(names, ['External change', 'checked', 'Modify a.txt']);
  await button('View Options').click(); await rig.menu('Show System Events'); await until(names, ['External change', 'checked', 'Build started', 'Modify a.txt']);
  await page.getByLabel('Search', { exact: true }).fill('TWO'); await until(names, ['External change', 'checked', 'Build started']); await until(() => rig.told('found').then(list => list.at(-1)), 'TWO');
  await button('Clear').click(); await until(async () => (await names()).length, 4);

  await button('Unified viewer').click(); assert.equal((await rig.told('options')).at(-1).columns, 1); await button('Side-by-side viewer').click();
  await button('Settings').click(); assert.deepEqual((await page.getByRole('menu').first().locator('[role^=menuitem]').allTextContents()).map(text => text.trim()).slice(0, 5), ['Align Changes In Side-by-Side Diff', 'Synchronize Scrolling', 'None', 'Trim whitespaces', 'Ignore whitespaces']);
  await rig.menu('Trim whitespaces'); assert.equal((await rig.told('options')).at(-1).ignore, 'trim'); await button('Settings').click(); await rig.menu('Ignore whitespaces and empty lines'); assert.equal((await rig.told('options')).at(-1).ignore, 'lines'); await button('Settings').click(); await rig.menu('Characters'); assert.deepEqual([(await rig.told('options')).at(-1).words, await page.locator('.rb-lh-lines').count()], ['characters', 0]);
  await button('Settings').click(); await rig.menu('Words'); await button('Settings').click(); await rig.menu('None');
  await list.nth(1).click(); await page.keyboard.press('F7'); await page.keyboard.press('F4'); assert.deepEqual([await rig.told('steps'), (await rig.told('jumps')).length], [[1], 1]);

  await list.last().click(); await button('Revert Selected and Later Changes').click(); const ask = page.getByRole('alertdialog'); await ask.waitFor(); assert.match(await ask.locator('.rb-gitd-text').textContent(), /^Put a\.txt back to how it was before "Modify a\.txt" of /u); await shot('lh-ask');
  await page.keyboard.press('Escape'); await until(() => ask.count(), 0); assert.equal(doc.text, 'one\ntwo\nthree\n'); assert.equal(await list.count(), 4, 'Escape in the question leaves the window');
  await button('Revert Selected and Later Changes').click(); await ask.getByRole('button', { name: 'Revert', exact: true }).click(); await until(async () => /^Revert to /u.test((await names())[0]), true); assert.equal(doc.text, 'one\n');
  await page.keyboard.press('Escape'); await done; assert.equal(await rig.told('disposed'), true); assert.deepEqual(rig.errors, []);
});

test('the history of the project: files, both ways to compare, a patch', { skip: runtime.skip }, async t => {
  const rig = await open(t, { 'a.txt': 'one\n', 'src/demo/kit/B.java': 'class B {}\n', 'src/demo/kit/C.java': 'class C {}\n' }), { page, until, names, side, button, list, shot } = rig;
  rig.put('src/demo/kit/B.java', 'class B { int b; }\n'); rig.put('src/demo/New.java', 'class New {}\n'); rig.outside('change', 'src/demo/kit/B.java'); rig.outside('create', 'src/demo/New.java'); await rig.history.flush();
  rig.put('src/demo/kit/B.java', 'class B { int c; }\n'); fs.rmSync(rig.at('src/demo/kit/C.java')); rig.outside('change', 'src/demo/kit/B.java'); rig.outside('remove', 'src/demo/kit/C.java'); await rig.history.flush(); await rig.call('putLabel', 'checked');
  const done = rig.call('showProject'), tree = page.locator('.rb-gitw-row'), rows = async () => (await tree.allTextContents()).map(text => text.trim());
  await until(names, ['checked', 'External change', 'External change']); await until(() => page.locator('.rb-lh-left .rb-gitw-empty').textContent(), 'No changes detected'); assert.equal(await page.locator('.rb-lh-blank').textContent(), 'Nothing to show');
  assert.deepEqual([await button('Revert Selected and Later Changes').isDisabled(), await button('Revert Selection').isDisabled()], [true, true]);
  await list.last().click(); await until(rows, ['shop3 files', 'src\\demo3 files', 'kit2 files', 'B.java', 'C.java', 'New.java']); await until(() => side('old'), 'class B {}\n'); assert.equal(await page.locator('.rb-lh-count').textContent(), '1/3 files');
  await shot('lh-folder');
  await button('Next File').click(); await until(() => side('old'), 'class C {}\n'); await button('Next File').click(); await until(() => side('now'), 'class New {}\n'); assert.equal(await button('Next File').isDisabled(), true);
  await page.getByRole('button', { name: 'Switch to diff with the next revision' }).click(); await until(rows, ['shop2 files', 'src\\demo2 files', 'kit1 file', 'B.java', 'New.java']); await tree.nth(3).click(); await until(() => side('now'), 'class B { int b; }\n');
  await page.getByRole('button', { name: 'Switch to diff with the local directory' }).click(); await until(async () => (await rows()).length, 6);
  await button('Group By').click(); await rig.menu('Directory'); await until(rows, ['shop3 files', 'B.javasrc/demo/kit', 'C.javasrc/demo/kit', 'New.javasrc/demo']); await button('Group By').click(); await rig.menu('Directory');
  await page.getByLabel('Search by file name').fill('new'); await until(names, ['External change']); await until(() => page.locator('.rb-lh-found').textContent(), 'New'); await until(() => side('now'), 'class New {}\n'); await button('Clear').click(); await until(async () => (await names()).length, 3);

  await list.last().click(); await until(async () => (await rows()).length, 6); await tree.nth(4).click(); await button('Revert Selection').click(); await page.getByRole('alertdialog').getByRole('button', { name: 'Revert', exact: true }).click();
  await until(() => fs.existsSync(rig.at('src/demo/kit/C.java')), true); await until(async () => (await names()).length, 4); assert.ok(fs.existsSync(rig.at('src/demo/New.java')), 'only the chosen file went back');
  await list.last().click({ button: 'right' }); await rig.menu('Create Patch'); const patch = page.getByRole('dialog', { name: 'Patch File Settings' }); await patch.waitFor(); const file = path.join(rig.storage, 'out.patch'); await patch.getByLabel('File of the patch').fill(file); await patch.getByRole('button', { name: 'OK' }).click();
  await until(() => fs.existsSync(file), true); await until(() => /int c;/u.test(fs.readFileSync(file, 'utf8')), true);
  await list.first().focus(); await page.locator('.rb-lh-list').focus(); await page.keyboard.press('Escape'); await done; assert.deepEqual(rig.errors, []);
});

test('Put Label asks for a name', { skip: runtime.skip }, async t => {
  const rig = await open(t, { 'a.txt': 'one\n' }), dialog = rig.page.getByRole('dialog', { name: 'Put Label' }), done = rig.call('putLabel');
  await dialog.waitFor(); assert.equal(await dialog.getByRole('button', { name: 'OK' }).isDisabled(), true); await dialog.getByLabel('Label name').fill('before the change'); await rig.shot('lh-label'); await rig.page.keyboard.press('Enter'); await done;
  const { rows } = { rows: await rig.history.storeOf(rig.at('a.txt')).rows('') }; assert.deepEqual(rows.map(({ name, kind }) => [name, kind]), [['before the change', 'label']]);
});
