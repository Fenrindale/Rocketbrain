'use strict';

// Settings > Version Control > Git (desktop/workbench/rocketbrainGitPage.ts, docs/desktop-05810-git-settings.md): in the Settings window, and in a browser.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');

const runtime = browserRuntime(), workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench'), flush = async () => { for (let index = 0; index < 6; index++) await new Promise(resolve => setImmediate(resolve)); };
const contributed = Object.assign({}, ...[require('../package.json').contributes.configuration].flat().map(part => part.properties));
const defaults = { ...Object.fromEntries(Object.entries(contributed).filter(([key]) => /^rocketbrain\.(?:git|vcs)\./.test(key)).map(([key, { default: usual }]) => [key, usual])), 'git.autofetch': false };
const ownPaths = 'rocketbrain.git.projectExecutablePaths', allPath = 'rocketbrain.git.executablePath', about = { detected: 'C:\\Program Files\\Git\\cmd\\git.exe', signing: { on: false, key: '' } };

async function settings(mode, page, stored = {}) {
  const writes = [], values = new Map(Object.entries(stored));
  const configurationService = { keys: () => ({ default: Object.keys(defaults) }), inspect: key => ({ defaultValue: defaults[key], userValue: values.get(key), value: values.get(key) ?? defaults[key] }), getValue: key => values.get(key) ?? defaults[key],
    async updateValue(key, value) { writes.push([key, value === undefined ? undefined : JSON.parse(JSON.stringify(value))]); values.set(key, value); } };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService, externalCommands: { 'rocketbrain.gitWindow.request': request => ({ value: request.op === 'gitAbout' ? about : null }) } });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page }); await flush();
  const within = element => element.children.flatMap(child => [child, ...within(child)]), all = () => within(workbench.root.querySelector('.rb-settings-backdrop')), button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const labelled = name => all().find(element => ['input', 'select'].includes(element.tag) && element.attributes.get('aria-label') === name), boxed = name => all().find(element => element.tag === 'label' && element.children.at(-1)?.textContent === name)?.children[0];
  const tick = (name, on) => { const item = boxed(name); assert.equal(item.disabled, false, name); item.checked = on; item.listeners.get('change')({}); }, type = (name, text) => { const item = labelled(name); item.value = text; item.listeners.get('input')?.({}); item.listeners.get('change')?.({}); };
  return { writes, all, button, labelled, boxed, tick, type, apply: async () => { button('Apply').click(); await flush(); await flush(); } };
}

test('the page writes the settings that the Git windows read, in both modes', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const view = await settings(mode, 'git'); assert.equal(view.button('Apply').disabled, true, mode);
    const live = view.all().filter(element => element.tag === 'label').map(element => [element.children.at(-1).textContent, element.children[0]]).filter(([, input]) => input.tag === 'input' && ['checkbox', 'radio'].includes(input.type)).map(([text, input]) => [text, input.checked, input.disabled]);
    assert.deepEqual(live.filter(([, , isOff]) => isOff).map(([text]) => text).filter(text => text !== 'Set this path only for the current project'), ['Automatically exclude ignored directories from the analysis', 'Enable staging area', 'Load branch protection rules from GitHub', 'Check remote for incoming changes', 'Use credential helper', 'Combine stashes and shelves in one tab']);
    assert.deepEqual(live.filter(([, isOn]) => isOn).map(([text]) => text), ['Warn if CRLF line separators are about to be committed', 'Warn when committing in detached HEAD or during rebase', 'Warn when committing files larger than', 'Warn when committing files with names that might cause issues on other systems', "Add the 'cherry-picked from <hash>' suffix when picking commits pushed to protected branches", 'Show Push dialog for Commit and Push', 'Merge', 'Shelve', 'With the local version of a file']);
    view.tick('Warn if CRLF line separators are about to be committed', false); view.type('Size of a large file in MB', '120'); view.type('Protected branches:', 'main; release/.*;;main'); view.tick('Rebase', true); view.tick('Stash', true); view.tick('With the parent commit', true); view.tick('Fetch remote changes automatically', true); view.type('Fetch tags:', 'Never');
    await view.apply(); assert.deepEqual(Object.fromEntries(view.writes), { 'rocketbrain.git.warnCrlf': false, 'rocketbrain.git.largeFileSize': 120, 'rocketbrain.git.protectedBranches': ['main', 'release/.*'], 'rocketbrain.git.updateMethod': 'rebase', 'rocketbrain.git.cleanWorkingTree': 'stash', 'rocketbrain.git.stashDiff': 'parent', 'git.autofetch': true, 'rocketbrain.git.fetchTags': 'never' }, mode);
  }
});

test('Confirmation writes the questions of the Git windows and the limit of History', async () => {
  const view = await settings('intellij', 'vcs-confirmation-java');
  for (const name of ['Update', 'Ask for confirmation to drop commits', 'Limit history to']) { const item = view.labelled(name); assert.deepEqual([item.checked, item.disabled], [true, false], name); item.checked = false; item.listeners.get('change')({}); } await view.apply();
  assert.deepEqual(Object.fromEntries(view.writes), { 'rocketbrain.vcs.confirm.update': false, 'rocketbrain.vcs.confirm.dropCommits': false, 'rocketbrain.vcs.history.limit': false });
});

async function open(t, { values = {}, java = true, folder = 'C:\\Work\\App', keys = [], signing = about.signing, file = 'D:\\Tools\\git.exe' } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 760, height: 1180 } }), failures = []; page.on('pageerror', error => failures.push(String(error)));
  const styles = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8'), colors = '--vscode-foreground:#dfe1e5;--vscode-panel-border:#393b40;--vscode-input-background:#1e1f22;--vscode-input-foreground:#dfe1e5;--vscode-input-border:#4e5157;--vscode-dropdown-background:#1e1f22;--vscode-dropdown-foreground:#dfe1e5;--vscode-dropdown-border:#4e5157;--vscode-focusBorder:#3574f0;--vscode-button-secondaryBackground:#2b2d30;--vscode-button-secondaryForeground:#dfe1e5;--vscode-descriptionForeground:#868a91;--vscode-disabledForeground:#6f737a;--vscode-editorWidget-background:#2b2d30;--vscode-icon-foreground:#ced0d6';
  await page.setContent(`<!DOCTYPE html><style>:root{${colors}}body{margin:0;background:#2b2d30;color:#dfe1e5;font:13px "Segoe UI";color-scheme:dark}.codicon{display:inline-block;width:16px;height:16px}${styles}</style><div class="monaco-workbench rb-workbench vs-dark" style="height:1160px"><div class="rb-clone-backdrop rb-settings-backdrop" style="display:block;padding:0"><div class="rb-settings-dialog" style="display:flex;width:700px;height:1140px"><main class="rb-settings-content" style="width:${java ? 611 : 625}px"></main></div></div></div>`);
  await page.addScriptTag({ content: await workbenchBundle("export * from './rocketbrainGitPage';", 'made') });
  await page.evaluate(({ defaults, values, java, folder, keys, signing, file, detected }) => {
    window.values = { ...defaults, ...values }; window.base = { ...window.values }; window.asked = []; window.told = []; window.tests = []; window.detected = detected;
    const root = document.querySelector('.monaco-workbench'), host = { root, element: (tag, name) => { const item = document.createElement(tag); if (name) item.className = name; return item; }, closeDialog: () => { document.querySelector('.rb-gitd')?.closest('.rb-clone-backdrop')?.remove(); return true; } };
    window.git = made.createGitPage(host, { content: document.querySelector('.rb-settings-content'), dialogs: host, java, folder, value: key => window.values[key], saved: key => window.base[key], stage: (key, value) => { window.values[key] = value; }, active: () => true, tell: text => window.told.push(text), pickFile: async () => file,
      run: async (command, request) => { window.asked.push([command, request]); if (command === 'rocketbrain.git.testExecutable') return new Promise(resolve => window.tests.push(resolve)); return { value: request.op === 'gitAbout' ? { detected: window.detected, signing } : request.op === 'signingKeys' ? { ...signing, keys } : request.op === 'setSigning' ? { on: request.on, key: request.key } : null }; } });
    window.git.render();
  }, { defaults, values, java, folder, keys, signing, file, detected: about.detected });
  const field = page.getByLabel('Path to Git executable', { exact: true }), own = page.getByLabel('Set this path only for the current project', { exact: true }), value = key => page.evaluate(key => window.values[key], key), signed = () => page.locator('.rb-gitpage .rb-dbmisc-comment').allTextContents();
  return { page, failures, field, own, value, signed, shot: async name => { if (process.env.RB_PD_SHOTS) { fs.mkdirSync(process.env.RB_PD_SHOTS, { recursive: true }); await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `git-${name}.png`) }); } } };
}

test('the rows stand where the original has them, and none lies over another', { skip: runtime.skip }, async t => {
  for (const java of [true, false]) {
    const { page, failures, shot } = await open(t, { java }); await page.waitForFunction(() => /^Auto-detected: C:/.test(document.querySelector('.rb-gitpage-path input').placeholder)); await shot(java ? 'java' : 'database');
    const { rows, room } = await page.evaluate(() => { const area = document.querySelector('.rb-gitpage').getBoundingClientRect(); return { room: area.width, rows: [...document.querySelectorAll('.rb-gitpage > *')].filter(node => node.getBoundingClientRect().width && !node.matches('.rb-gitpage-status,.rb-dbmisc-spinner,.rb-dbmisc-field-icon')).map(node => { const box = node.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(node); const text = node.matches('.rb-dbmisc-text,.rb-dbmisc-comment,.rb-dbmisc-name') ? range.getBoundingClientRect() : box; return { name: (node.textContent || node.getAttribute('aria-label') || node.tagName).slice(0, 50), left: Math.max(box.left, text.left) - area.left, right: Math.min(box.right, Math.max(text.right, text.left)) - area.left, top: box.top - area.top, bottom: box.bottom - area.top }; }) }; });
    const clashes = []; rows.forEach((one, at) => { for (const other of rows.slice(at + 1)) if (one.left < other.right - 4 && other.left < one.right - 4 && one.top < other.bottom - 5 && other.top < one.bottom - 5) clashes.push([one, other]); });
    assert.deepEqual(clashes, []); assert.deepEqual(rows.filter(row => row.right > room + 1), []); assert.deepEqual(failures, []);
  }
});

test('a path for this project only leaves the one of all projects as it was', { skip: runtime.skip }, async t => {
  const { page, failures, field, own, value } = await open(t, { values: { [allPath]: 'C:\\Git\\git.exe', [ownPaths]: { 'c:/work/other': 'E:\\git.exe' } } });
  assert.equal(await field.inputValue(), 'C:\\Git\\git.exe'); assert.equal(await own.isChecked(), false); await field.fill('D:\\Mine\\git.exe'); await own.check();
  assert.equal(await field.inputValue(), 'D:\\Mine\\git.exe'); assert.equal(await value(allPath), 'C:\\Git\\git.exe'); assert.deepEqual(await value(ownPaths), { 'c:/work/other': 'E:\\git.exe', 'c:/work/app': 'D:\\Mine\\git.exe' }); assert.equal(await own.evaluate(node => document.activeElement === node), true);
  await field.fill(''); assert.equal((await value(ownPaths))['c:/work/app'], ''); await page.getByRole('button', { name: 'Browse Git executable' }).click(); await page.waitForFunction(() => window.values['rocketbrain.git.projectExecutablePaths']['c:/work/app'] === 'D:\\Tools\\git.exe'); assert.equal(await field.inputValue(), 'D:\\Tools\\git.exe');
  await own.uncheck(); assert.equal(await field.inputValue(), 'C:\\Git\\git.exe'); assert.deepEqual(await value(ownPaths), { 'c:/work/other': 'E:\\git.exe' }); assert.deepEqual(failures, []);
  const none = await open(t, { folder: null }); assert.equal(await none.own.isDisabled(), true);
});

test('Test starts the Git that is typed, and an answer that comes too late is not shown', { skip: runtime.skip }, async t => {
  const { page, failures, field, shot } = await open(t), said = () => page.locator('.rb-gitpage-status').textContent(), button = page.getByRole('button', { name: 'Test', exact: true }), below = () => page.getByText('Enable staging area').evaluate(node => node.getBoundingClientRect().top), before = await below();
  await field.fill('D:\\one\\git.exe'); await button.click(); assert.equal(await said(), 'Starting Git…'); assert.equal(await below(), before + 24); await field.press('End'); await field.pressSequentially('2'); assert.equal(await said(), ''); await page.evaluate(() => window.tests.shift()({ status: 'available', version: 'git version 1.0' })); await page.waitForTimeout(50); assert.equal(await said(), '');
  assert.equal(await field.evaluate(node => document.activeElement === node), true); await button.click(); await page.evaluate(() => window.tests.shift()({ status: 'available', version: 'git version 2.51.0.windows.1' })); await page.waitForFunction(() => /2\.51/.test(document.querySelector('.rb-gitpage-status').textContent)); assert.equal(await said(), 'Git version is 2.51.0.windows.1'); await shot('tested');
  await button.click(); await page.evaluate(() => window.tests.shift()({ status: 'missing', message: 'This file does not exist.' })); await page.waitForFunction(() => /exist/.test(document.querySelector('.rb-gitpage-status').textContent)); assert.deepEqual((await page.evaluate(() => window.asked)).filter(([command]) => command.endsWith('testExecutable')).map(([, request]) => request.path), ['D:\\one\\git.exe', 'D:\\one\\git.exe2', 'D:\\one\\git.exe2']); assert.deepEqual(failures, []);
});

test('Configure GPG Key… sets the key of the project at once', { skip: runtime.skip }, async t => {
  const keys = [{ id: 'AAAABBBBCCCCDDDD', name: 'Ada <ada@example.com>' }, { id: '1111222233334444', name: 'Ada at work' }];
  const { page, failures, signed, shot } = await open(t, { keys }), configure = page.getByRole('button', { name: 'Configure GPG Key…' }), dialog = page.getByRole('dialog', { name: 'Configure GPG Key' }); await page.waitForFunction(() => [...document.querySelectorAll('.rb-gitpage .rb-dbmisc-comment')].some(node => node.textContent === 'Commits are not signed'));
  await configure.click(); await dialog.waitFor(); assert.equal(await dialog.getByLabel('GPG keys').isDisabled(), true); await dialog.getByRole('checkbox').check(); assert.deepEqual(await dialog.getByRole('option').allTextContents(), ['Ada <ada@example.com> (AAAABBBBCCCCDDDD)', 'Ada at work (1111222233334444)']); await shot('gpg'); await dialog.getByLabel('GPG keys').selectOption('1111222233334444'); await dialog.getByRole('button', { name: 'OK' }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('.rb-gitpage .rb-dbmisc-comment')].some(node => node.textContent === 'Commits are signed with 1111222233334444')); assert.deepEqual((await page.evaluate(() => window.asked)).at(-1), ['rocketbrain.gitWindow.request', { op: 'setSigning', on: true, key: '1111222233334444' }]); assert.ok((await signed()).length); assert.deepEqual(failures, []);
  const none = await open(t, { signing: null }); await none.page.waitForFunction(() => [...document.querySelectorAll('.rb-gitpage .rb-dbmisc-comment')].some(node => node.textContent === 'The project has no Git repository')); assert.equal(await none.page.getByRole('button', { name: 'Configure GPG Key…' }).isDisabled(), true);
  const ssh = await open(t, { signing: { on: true, key: 'ssh-ed25519 AAAA', format: 'ssh' }, keys }); await ssh.page.waitForFunction(() => [...document.querySelectorAll('.rb-gitpage .rb-dbmisc-comment')].some(node => /^Commits are signed/.test(node.textContent))); await ssh.page.getByRole('button', { name: 'Configure GPG Key…' }).click(); const window = ssh.page.getByRole('dialog', { name: 'Configure GPG Key' }); await window.waitFor(); assert.match(await window.textContent(), /Git signs with ssh here/); assert.equal(await window.getByRole('button', { name: 'OK' }).isDisabled(), true);
});