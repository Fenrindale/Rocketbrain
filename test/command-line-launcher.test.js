'use strict';

// Tools > Create Command Line Launcher… of IntelliJ IDEA mode: a message naming the bin folder of the installed command-line script
// (docs/desktop-04200-command-line-launcher.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { COMMAND, TITLE, launcherOf, registerCommandLineLauncher } = require('../src/command-line-launcher-vscode');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime();

function install(t, { script = true, name = 'rocketbrain-desktop' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-launcher-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const app = path.join(root, 'Rocketbrain', 'resources', 'app');
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, 'product.json'), JSON.stringify({ applicationName: name }));
  fs.mkdirSync(path.join(root, 'Rocketbrain', 'bin'));
  if (script) fs.writeFileSync(path.join(root, 'Rocketbrain', 'bin', `${name}.cmd`), '@echo off\r\n');
  return { root, app, bin: path.join(fs.realpathSync.native(root), 'Rocketbrain', 'bin') };
}

test('the script is the bin folder\'s file named as the application, beside resources\\app', async t => {
  const made = install(t);
  assert.deepEqual(await launcherOf(made.app, 'win32'), { bin: made.bin, name: 'rocketbrain-desktop', script: path.join(made.bin, 'rocketbrain-desktop.cmd') });
  assert.equal(await launcherOf(made.app, 'linux'), undefined, 'elsewhere the script has no .cmd');
  assert.equal(await launcherOf(path.dirname(made.app), 'win32'), undefined, 'the app root is resources\\app');
  assert.equal(await launcherOf(undefined, 'win32'), undefined);
  assert.equal(await launcherOf(install(t, { script: false }).app, 'win32'), undefined);
  assert.equal(await launcherOf(install(t, { name: '..\\evil' }).app, 'win32'), undefined, 'an odd application name is not a file name');
});

test('the row shows the message, or says that this copy has no script', async t => {
  const run = async appRoot => {
    const routes = new Map(), asked = [], errors = [];
    const vscode = { env: { appRoot }, window: { showErrorMessage: async message => { errors.push(message); } },
      commands: { registerCommand: (id, fn) => { routes.set(id, fn); return { dispose() {} }; }, executeCommand: async (...args) => { asked.push(args); return true; } } };
    registerCommandLineLauncher(vscode, { platform: 'win32' });
    const result = await routes.get(COMMAND)();
    return { result, asked, errors };
  };
  const made = install(t);
  const shown = await run(made.app);
  assert.equal(shown.asked.length, 1);
  const [id, request] = shown.asked[0];
  assert.equal(id, 'rocketbrain.desktop.messageAlert');
  assert.equal(request.title, TITLE);
  assert.ok(request.text.includes(`'${made.bin}'`) && request.text.includes("'rocketbrain-desktop'"), request.text);
  assert.deepEqual(shown.errors, []);
  const missing = await run(install(t, { script: false }).app);
  assert.deepEqual([missing.result, missing.asked], [undefined, []]);
  assert.match(missing.errors[0], /^Configuring Command-Line Launcher: This copy of Rocketbrain has no command-line script/);
});

test('the message has an information mark, the text and OK alone', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const script = buildSync({ stdin: { contents: `export * from './rocketbrainGitDialogs';`, resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false,
    format: 'iife', globalName: 'made' }).outputFiles[0].text;
  await tab.setContent(`<div class="monaco-workbench rb-workbench" style="position:relative;height:700px"></div>`);
  await tab.addScriptTag({ content: script });
  const shown = await tab.evaluate(() => {
    const root = document.querySelector('.monaco-workbench');
    window.answers = [];
    void made.gitDialog({ root, closeDialog: undefined, menu() {}, pickFile: async () => undefined, pickFolder: async () => undefined },
      { title: 'Configuring Command-Line Launcher', width: 440, mark: 'info', text: 'Some words.', cancel: null }, () => ({ read: () => true }))
      .then(value => answers.push(value ?? null));
    const dialog = root.querySelector('[role=alertdialog]');
    return { mark: Boolean(dialog.querySelector('.rb-gitd-mark.codicon-info')), title: dialog.querySelector('.rb-dialog-title').textContent,
      text: dialog.querySelector('.rb-gitd-text').textContent, buttons: [...dialog.querySelectorAll('.rb-dialog-actions button')].map(button => button.textContent) };
  });
  assert.deepEqual(shown, { mark: true, title: 'Configuring Command-Line Launcher', text: 'Some words.', buttons: ['OK'] });
  await tab.evaluate(() => [...document.querySelectorAll('.rb-dialog-actions button')].find(button => button.textContent === 'OK').click());
  await tab.waitForFunction(() => answers.length === 1);
  assert.deepEqual(await tab.evaluate(() => answers), [true]);
});

test('the Tools row runs the command, the workbench shows the message, and the extension starts the module', () => {
  const menu = fs.readFileSync(path.join(workbenchDir, 'rocketbrainTitlebarMenu.ts'), 'utf8');
  assert.equal((menu.match(/\{"t":"Create Command Line Launcher…","c":"rocketbrain\.tools\.createCommandLineLauncher"\}/gu) ?? []).length, 1);
  const titlebar = fs.readFileSync(path.join(workbenchDir, 'rocketbrainTitlebar.ts'), 'utf8');
  assert.match(titlebar, /registerCommand\('rocketbrain\.desktop\.messageAlert'[\s\S]{0,900}mark: 'info'[\s\S]{0,80}cancel: null/u);
  const command = require('../package.json').contributes.commands.find(item => item.command === COMMAND);
  assert.equal(command?.title, 'Create Command Line Launcher…');
  const extension = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');
  assert.match(extension, /require\('\.\/command-line-launcher-vscode'\)\.registerCommandLineLauncher\(vscode\)/u);
});
