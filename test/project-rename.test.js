'use strict';

// File > Rename Project… of DataGrip mode: "Enter new project name:" with the current name chosen, the name kept in .idea/.name and
// shown in the title bar (docs/desktop-04170-rename-project.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { registerProjectName, projectNameOf, COMMAND, NAME_KEY } = require('../src/project-name-vscode');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');

function host(t, { mode = 'datagrip', trusted = true, name } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-rename-project-'));
  const project = path.join(root, 'shop-work');
  fs.mkdirSync(project);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  if (name !== undefined) { fs.mkdirSync(path.join(project, '.idea')); fs.writeFileSync(path.join(project, '.idea', '.name'), name); }
  const routes = new Map(), errors = [], asked = [], sent = [], state = { answer: undefined };
  const vscode = {
    workspace: { isTrusted: trusted, workspaceFolders: [{ name: 'shop-work', uri: { scheme: 'file', fsPath: project } }] },
    window: { showErrorMessage: async message => { errors.push(message); } },
    commands: {
      registerCommand: (id, run) => { routes.set(id, run); return { dispose() {} }; },
      executeCommand: async (id, ...args) => {
        if (id === 'setContext') { sent.push(args); return undefined; }
        asked.push([id, ...args]); return state.answer;
      }
    }
  };
  const made = registerProjectName(vscode, { getMode: () => mode });
  t.after(() => made.dispose());
  const settled = async () => { for (let tries = 0; tries < 100 && !sent.length; tries++) await new Promise(resolve => setTimeout(resolve, 10)); };
  return { project, made, settled, run: () => routes.get(COMMAND)(), errors, asked, sent, state,
    stored: () => { try { return fs.readFileSync(path.join(project, '.idea', '.name'), 'utf8'); } catch { return undefined; } } };
}

test('a project name is the first line of .idea/.name, of one line and not too long', () => {
  assert.equal(projectNameOf('Shop\n'), 'Shop');
  assert.equal(projectNameOf('﻿  Shop Admin  \r\nsecond'), 'Shop Admin');
  assert.equal(projectNameOf(''), undefined);
  assert.equal(projectNameOf('   '), undefined);
  assert.equal(projectNameOf('a\tb'), undefined, 'no control characters');
  assert.equal(projectNameOf('x'.repeat(256)), undefined);
  assert.equal(projectNameOf('x'.repeat(255)), 'x'.repeat(255));
});

test('the title bar is told the name in .idea/.name, or nothing so that it keeps the folder name', async t => {
  const named = host(t, { name: 'Shop Admin\n' });
  await named.settled();
  assert.deepEqual(named.sent.at(-1), [NAME_KEY, 'Shop Admin']);
  const plain = host(t);
  await plain.settled();
  assert.deepEqual(plain.sent.at(-1), [NAME_KEY, '']);
  const count = plain.sent.length;
  await plain.made.publish();
  assert.equal(plain.sent.length, count, 'the same name is not sent again');
});

test('Rename Project asks with the current name and writes the new one to .idea/.name', async t => {
  const h = host(t);
  await h.settled();
  h.state.answer = '  Shop Admin  ';
  assert.deepEqual(await h.run(), { name: 'Shop Admin', changed: true });
  assert.deepEqual(h.asked[0], ['rocketbrain.desktop.askText', { title: 'Rename Project', caption: 'Enter new project name:', width: 419, mark: true, needed: true, value: 'shop-work' }],
    'the folder name is the name of a project without .idea/.name');
  assert.equal(h.stored(), 'Shop Admin');
  assert.deepEqual(h.sent.at(-1), [NAME_KEY, 'Shop Admin']);
  h.state.answer = 'Shop Admin';
  assert.deepEqual(await h.run(), { name: 'Shop Admin', changed: false });
  assert.equal(h.asked[1][1].value, 'Shop Admin', 'a renamed project is asked with its name');
  h.state.answer = undefined;
  assert.equal(await h.run(), undefined, 'Cancel writes nothing');
  assert.equal(h.stored(), 'Shop Admin');
  h.state.answer = 'x'.repeat(256);
  await h.run();
  assert.match(h.errors[0], /^Rename Project: A project name is one line/);
  assert.equal(h.stored(), 'Shop Admin');
});

test('Rename Project asks nothing outside DataGrip mode or in a folder that is not trusted', async t => {
  for (const [options, message] of [[{ mode: 'intellij' }, /DataGrip mode/], [{ trusted: false }, /Trust this project/]]) {
    const h = host(t, options);
    h.state.answer = 'Other';
    await h.run();
    assert.equal(h.asked.length, 0);
    assert.match(h.errors[0], message);
    assert.equal(h.stored(), undefined);
  }
});

test('the question shows the current name chosen, and OK is off while the field is empty', async t => {
  const runtime = browserRuntime();
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const script = buildSync({ stdin: { contents: `export * from './rocketbrainGitDialogs';`, resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false,
    format: 'iife', globalName: 'made' }).outputFiles[0].text;
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await tab.setContent(`<style>body{margin:0;background:#1e1f22;font:13px "Segoe UI"}${css}</style><div class="monaco-workbench rb-workbench" style="position:relative;height:700px"></div>`);
  await tab.addScriptTag({ content: script });
  await tab.evaluate(() => {
    const root = document.querySelector('.monaco-workbench');
    window.host = { root, closeDialog: undefined, menu() {}, pickFile: async () => undefined, pickFolder: async () => undefined };
    window.results = [];
    void made.showGitAsk(host, { title: 'Rename Project', caption: 'Enter new project name:', width: 419, mark: true, needed: true, value: 'grid-work' })
      .then(answer => results.push(answer ?? null));
  });
  const shown = await tab.evaluate(() => {
    const input = document.activeElement, dialog = input.closest('[role=dialog]');
    return { title: dialog?.getAttribute('aria-label') ?? dialog?.querySelector('.rb-gitd-title, .rb-dialog-title')?.textContent, value: input.value,
      chosen: [input.selectionStart, input.selectionEnd], caption: dialog.textContent.includes('Enter new project name:'), mark: Boolean(dialog.querySelector('.codicon-question')) };
  });
  assert.equal(shown.value, 'grid-work');
  assert.deepEqual(shown.chosen, [0, 'grid-work'.length], 'the name is chosen, so typing replaces it');
  assert.equal(shown.caption, true);
  assert.equal(shown.mark, true);
  await tab.keyboard.press('Delete');
  assert.equal(await tab.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent === 'OK').disabled), true);
  await tab.keyboard.type('Shop');
  await tab.keyboard.press('Enter');
  await tab.waitForFunction(() => results.length === 1);
  assert.deepEqual(await tab.evaluate(() => results), ['Shop']);
});

test('the title bar shows the project name, the menu row runs Rename Project, and the extension starts the module', () => {
  const titlebar = fs.readFileSync(path.join(workbenchDir, 'rocketbrainTitlebar.ts'), 'utf8');
  assert.match(titlebar, /const projectName = this\.context\.getContextKeyValue<string>\('rocketbrain\.projectName'\);\s+this\.setHeaderLabel\(this\.projectWidget, workspaceName && projectName \|\| workspaceName/u);
  assert.match(titlebar, /const stateKeys = new Set\(\[[^\]]*'rocketbrain\.projectName'/u);
  assert.match(titlebar, /registerCommand\('rocketbrain\.desktop\.askText'/u);
  const menu = fs.readFileSync(path.join(workbenchDir, 'rocketbrainTitlebarMenu.ts'), 'utf8');
  assert.equal((menu.match(/\{"t":"Rename Project…","c":"rocketbrain\.project\.renameProject"\}/gu) ?? []).length, 1);
  // The id is its own: rocketbrain.project.rename is the Rename… of a file or folder (src/project-files-vscode.js).
  assert.equal(COMMAND, 'rocketbrain.project.renameProject');
  const sources = fs.readdirSync(path.join(__dirname, '..', 'src'), { recursive: true }).filter(name => String(name).endsWith('.js'))
    .map(name => fs.readFileSync(path.join(__dirname, '..', 'src', String(name)), 'utf8'));
  assert.equal(sources.filter(text => text.includes(`'${COMMAND}'`)).length, 1, 'only src/project-name-vscode.js names the command');
  const manifest = require('../package.json');
  const command = manifest.contributes.commands.find(item => item.command === COMMAND);
  assert.equal(command?.title, 'Rename Project…');
  assert.match(command.enablement, /rocketbrain\.workspaceMode == datagrip/u);
  const extension = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');
  assert.match(extension, /require\('\.\/project-name-vscode'\)\.registerProjectName\(vscode, \{ getMode: \(\) => workspaceMode \}\)/u);
});
