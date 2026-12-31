'use strict';

// The Create and Modify window of tables and views (desktop/workbench/rocketbrainTableEditor.ts) in a browser, with the statements the extension writes for it.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./browser-runtime');
const { createTableEditor } = require('../../src/db/table-editor-vscode');

const workbenchDir = path.join(__dirname, '..', '..', 'desktop', 'workbench');
const runtime = browserRuntime();
const colors = { foreground: '#dfe1e5', 'panel-border': '#43454a', descriptionForeground: '#868a91', disabledForeground: '#6f737a', 'button-background': '#3574f0', 'button-foreground': '#fff', 'button-secondaryBackground': '#2b2d30', 'button-secondaryForeground': '#dfe1e5',
  'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', 'input-border': '#4e5157', 'editor-background': '#1a1b1d', 'editor-foreground': '#dfe1e5', 'editorWidget-background': '#2b2d30', focusBorder: '#3574f0', errorForeground: '#f2777a', 'list-activeSelectionBackground': '#2e436e',
  'list-activeSelectionForeground': '#fff', 'gitDecoration-addedResourceForeground': '#73bd79', 'gitDecoration-modifiedResourceForeground': '#70aeff', 'toolbar-activeBackground': '#4e5157', 'menu-background': '#2b2d30', 'menu-foreground': '#dfe1e5' };

async function openTableEditor(t, { run = async list => ({ completed: list.length, attempted: true }), templates } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 820 } }), css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px Segoe UI}${css}</style>
    <div class="monaco-workbench rb-workbench" style="height:820px"><button class="before">x</button></div>`);
  await page.addScriptTag({ content: buildSync({ stdin: { contents: "export * from './rocketbrainTableEditor'; export { keepDialogFocus } from './rocketbrainGitDialogs'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text });
  const consoles = [], said = [], ran = [];
  const editor = createTableEditor({ newConsole: async (_source, text) => { consoles.push(text); }, withProgress: (_title, work) => work(new AbortController().signal), say: text => said.push(text), templates,
    execute: (command, request) => page.evaluate(([id, value]) => commands[id](value), [command, request]) });
  await page.exposeFunction('extension', (command, request) => command.endsWith('.editorPreview') ? editor.preview(request) : editor.apply(request));
  await page.evaluate(() => {
    window.commands = {};
    const root = document.querySelector('.monaco-workbench'), dialogs = { root, closeDialog: undefined, menu: (point, label, entries) => { made.showRecordedMenu(root, point, label, entries); } };
    made.keepDialogFocus(root);
    made.connectTableEditor({ dialogs, run: extension, command: (id, run) => { commands[id] = run; }, store: { read: key => window.stored?.[key] ?? null, write: (key, value) => { (window.stored ??= {})[key] = value; } } });
  });
  const dialog = page.locator('.rb-te-window'), source = base => ({ ...base, run: async list => { ran.push(list); return run(list); } });
  return { page, dialog, editor, consoles, said, ran, source, row: text => dialog.locator('.rb-te-left .rb-gitw-row', { hasText: text }).first(),
    field: label => dialog.getByLabel(label, { exact: true }),
    shows: async expected => { try { await page.waitForFunction(wanted => document.querySelector('.rb-te-window .rb-dbd-preview').value === wanted, expected, { timeout: 4000 }); } catch { assert.equal(await dialog.locator('.rb-dbd-preview').inputValue(), expected); } },
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

module.exports = { openTableEditor, runtime };
