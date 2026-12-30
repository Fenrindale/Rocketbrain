'use strict';

// Execute on a project SQL file without a data source in DataGrip mode: "Data Sources" under the caret, whose rows open
// Use Default Schema and Choose Schema, then the statement runs on the chosen data source
// (docs/desktop-04160-execute-asks-data-source.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { newBindings } = require('../desktop/keyboard-defaults.cjs');
const { registerAttachDataSource, executeRows, EXECUTE_COMMAND, ALL } = require('../src/db/attach-data-source-vscode');
const { registerSqlDialects, TOOLBAR_KEY, TOOLBAR_ACTIVE_KEY } = require('../src/db/sql-dialects-vscode');
const runtime = browserRuntime(), browserOnly = { skip: runtime.skip || false };

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const colors = { foreground: '#dfe1e5', 'menu-background': '#2b2d30', 'panel-border': '#43454a', descriptionForeground: '#868a91',
  disabledForeground: '#6f737a', 'editor-background': '#1e1f22', 'widget-border': '#43454a' };

async function page(t, entry) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const script = buildSync({ stdin: { contents: `export * from './${entry}';`, resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false,
    format: 'iife', globalName: 'made' }).outputFiles[0].text;
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await tab.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;font:13px "Segoe UI"}${css}</style>
    <div class="monaco-workbench rb-workbench" style="position:relative;height:700px">
      <div class="part editor" style="position:absolute;left:100px;top:40px;width:800px;height:400px"><div class="content">
        <div class="editor-group-container active"><div class="breadcrumbs-below-tabs" style="display:flex;height:28px"><div class="breadcrumbs-control">crumbs</div></div>
        <div class="editor-container"></div></div></div></div>
      <button id="global-execute">Run SQL</button>
    </div>`);
  await tab.addScriptTag({ content: script });
  return tab;
}

test('Execute on the toolbar of a file without a data source asks the extension, and is off in a folder that is not trusted', browserOnly, async t => {
  const tab = await page(t, 'rocketbrainSqlConsoleToolbar');
  const parts = await tab.evaluate(() => {
    const root = document.querySelector('.monaco-workbench');
    window.state = { mode: 'database', context: { isWorkspaceTrusted: true, 'rocketbrain.db.sqlFileToolbar': { '/d:/w/cte.sql': 'Generic SQL' } },
      resource: { scheme: 'file', path: '/d:/w/cte.sql', toString: () => 'file:///d:/w/cte.sql' }, runs: [], errors: [] };
    window.bar = made.createSqlConsoleToolbar({
      root, window, styles: '', openParametersWindow: async () => { throw Error('not here'); },
      editorPart: document.querySelector('.part.editor'), mode: () => state.mode, context: key => state.context[key],
      activeResource: () => state.resource, globalExecute: () => document.getElementById('global-execute'),
      onEditorChange: () => ({ dispose() {} }), execute: async (command, ...args) => { state.runs.push([command, ...args]); return undefined; },
      error: error => state.errors.push(String(error)),
    });
    bar.refresh();
    return [...document.querySelectorAll('.rb-sql-file-toolbar > button')].map(button => `${button.getAttribute('aria-label')}${button.disabled ? ' (off)' : ''}`);
  });
  assert.deepEqual(parts.slice(0, 2), ['Execute Ctrl+Enter', 'Query Execution Settings']);
  assert.equal(parts[2], 'Script', 'a project SQL file starts in Script mode');
  await tab.click('.rb-sql-file-toolbar > button[aria-label="Execute Ctrl+Enter"]');
  await tab.waitForFunction(() => state.runs.length === 1);
  assert.deepEqual(await tab.evaluate(() => state.runs), [[EXECUTE_COMMAND, { resource: 'file:///d:/w/cte.sql' }]]);
  assert.equal(await tab.evaluate(() => { state.context.isWorkspaceTrusted = false; bar.refresh();
    return document.querySelector('.rb-sql-file-toolbar > button[aria-label="Execute Ctrl+Enter"]').disabled; }), true);
  assert.deepEqual(await tab.evaluate(() => state.errors), []);
});

test('a MariaDB row offers both schema actions and opens the second list at the caret', browserOnly, async t => {
  const tab = await page(t, 'rocketbrainNewElement');
  const sources = [{ id: 'c', name: 'maria', engine: 'mariadb' }, { id: 'a', name: 'observe.sqlite', engine: 'sqlite' }];
  await tab.evaluate(rows => {
    const root = document.querySelector('.monaco-workbench');
    window.host = { root, closeDialog: undefined, element: (tag, name) => { const item = document.createElement(tag); item.className = name; return item; } };
    window.results = [];
    window.request = { title: 'Data Sources', width: 160, rows, caret: true, at: { x: 300, y: 120 } };
    void made.showNewListPopup(host, request).then(answer => results.push(answer ?? null));
  }, executeRows(sources, [sources[0]]));
  assert.equal(await tab.evaluate(() => made.validNewList(request)), true);
  assert.equal(await tab.evaluate(() => made.validNewList({ ...request, caret: 'yes' })), false, 'caret is true or false');
  const shown = await tab.evaluate(() => {
    const popup = document.querySelector('.rb-new-popup'), rect = popup.getBoundingClientRect();
    return { left: Math.round(rect.left), top: Math.round(rect.top), title: popup.querySelector('.rb-new-title').textContent,
      rows: [...popup.querySelectorAll('.rb-new-list > *')].map(item => item.classList.contains('rb-new-separator') ? '-' : item.textContent) };
  });
  assert.deepEqual([shown.left, shown.top], [300, 120]);
  assert.equal(shown.title, 'Data Sources');
  assert.deepEqual(shown.rows.filter(row => row !== '-').length, 2);
  await tab.keyboard.press('ArrowRight');
  const options = await tab.evaluate(() => [...[...document.querySelectorAll('.rb-new-popup')].at(-1).querySelectorAll('[role=option]')]
    .map(item => `${item.textContent}${item.getAttribute('aria-disabled') === 'true' ? ' (off)' : ''}`));
  assert.deepEqual(options, ['Use Default Schema', 'Choose Schema']);
  await tab.keyboard.press('ArrowDown');
  await tab.keyboard.press('Enter');
  await tab.waitForFunction(() => results.length === 1);
  assert.deepEqual(await tab.evaluate(() => results), ['schema:c']);
  await tab.evaluate(() => {
    window.schemas = { title: 'Choose Schema', width: 146, plain: true, caret: true, untitled: true, speedSearch: true,
      rows: [{ id: 's0', label: 'inventory' }, { id: 's1', label: 'information_schema', group: 'Non-Introspected' },
        { id: 's2', label: 'other', group: 'Non-Introspected' }] };
    void made.showNewListPopup(host, schemas).then(answer => results.push(answer ?? null));
  });
  assert.ok(await tab.evaluate(() => made.validNewList(schemas)));
  assert.equal(await tab.evaluate(() => made.validNewList({ ...schemas, rows: [{ id: '0', label: 't', group: {} }] })), false);
  const popup = tab.getByRole('dialog', { name: 'Choose Schema' });
  assert.equal(await popup.locator('.rb-new-title').isVisible(), false);
  assert.equal(await popup.locator('.rb-new-icon').count(), 0);
  assert.deepEqual(await popup.locator('.rb-new-heading').allTextContents(), ['Non-Introspected']);
  const picked = () => popup.locator('[aria-selected=true]').textContent();
  assert.equal(await picked(), 'inventory');
  await tab.keyboard.press('ArrowDown');
  assert.equal(await picked(), 'information_schema');
  await tab.keyboard.type('oth');
  assert.equal(await picked(), 'other');
  assert.deepEqual(await popup.locator('.rb-new-heading').allTextContents(), ['Non-Introspected']);
  await tab.keyboard.press('Escape');
  assert.equal(await picked(), 'inventory');
  await tab.keyboard.press('ArrowUp');
  await tab.keyboard.press('Enter');
  assert.deepEqual(await tab.evaluate(() => results), ['schema:c', 's2']);
  // The workbench puts a list that asks for the caret under the caret of the editor in front.
  const titlebar = fs.readFileSync(path.join(workbenchDir, 'rocketbrainTitlebar.ts'), 'utf8');
  assert.match(titlebar, /const caret = request\.caret \? this\.caretPoint\(\) : undefined;\s+return showNewListPopup\(this\.fileActionsHost\(\), caret \? \{ \.\.\.request, at: \{ x: caret\.x, y: caret\.y \} \} : request\);/u);
});

function extension(t, { mode = 'datagrip', trusted = true, active = 'file:///d:/work/notes.sql' } = {}) {
  const routes = new Map(), errors = [], asked = [], attached = [], ran = [];
  const folder = { uri: { scheme: 'file', path: '/d:/work' } };
  const Uri = { parse: text => ({ scheme: text.split(':')[0], path: text.replace(/^[a-z]+:\/\//u, ''), fsPath: text.replace(/^[a-z]+:\/\/\/?/u, ''), toString: () => text }) };
  const window = { activeTextEditor: active && { document: { uri: Uri.parse(active) } }, showErrorMessage: async message => { errors.push(message); } };
  const state = { answer: undefined };
  const vscode = { Uri, window, workspace: { isTrusted: trusted, textDocuments: [], getWorkspaceFolder: uri => uri.path.startsWith('/d:/work/') ? folder : undefined },
    commands: { registerCommand: (id, run) => { routes.set(id, run); return { dispose() {} }; },
      executeCommand: async (id, request) => {
        if (id === 'rocketbrain.runQuery') { ran.push(request.toString()); return 'ran'; }
        asked.push([id, request]); return state.answer;
      } } };
  const sources = [{ id: 'S', name: 'second.sqlite', engine: 'sqlite' }, { id: 'f', name: 'fixture.maria', engine: 'mariadb' },
    { id: 'o', name: 'observe.sqlite', engine: 'sqlite' }];
  const on = {}, dialects = { '/d:/work/notes.sql': 'MySQL', '/d:/work/intent.sql': 'SQLite' };
  const made = registerAttachDataSource(vscode, { getMode: () => mode, sources: () => sources, fileDialect: uri => dialects[uri.path],
    database: { describeEditorFile: uri => on[uri.path] ? { kind: 'query', profileId: on[uri.path] } : undefined,
      attachSqlFile: async (uri, source) => { attached.push([uri.path, source.name]); on[uri.path] = source.id; return { state: 'attached' }; } } });
  t.after(() => made.dispose());
  const execute = resource => routes.get(EXECUTE_COMMAND)(resource === undefined ? {} : { resource });
  const shown = rows => rows.map(row => `${row.separator ? '| ' : ''}${row.label}${row.rows ? ' ›' : ''}`);
  return { execute, shown, state, asked, attached, ran, errors, on, window, Uri };
}

test('Execute lists the data sources of the file\'s dialect by name with All, or every data source when none fits, under the caret', async t => {
  const h = extension(t);
  await h.execute('file:///d:/work/notes.sql');
  assert.equal(h.asked[0][0], 'rocketbrain.desktop.newListPopup');
  assert.equal(h.asked[0][1].title, 'Data Sources');
  assert.equal(h.asked[0][1].caret, true, 'under the caret');
  assert.deepEqual(h.shown(h.asked[0][1].rows), ['fixture.maria ›', '| All ›']);
  assert.deepEqual(h.asked[0][1].rows[0].rows.map(row => `${row.label}${row.disabled ? ' (off)' : ''}`), ['Use Default Schema', 'Choose Schema']);
  assert.deepEqual(h.asked[0][1].rows.at(-1).rows.map(row => row.label), ['fixture.maria', 'observe.sqlite', 'second.sqlite'], 'All by name');
  assert.equal(h.asked[0][1].rows.at(-1).id, ALL);
  h.window.activeTextEditor = { document: { uri: h.Uri.parse('file:///d:/work/cte.sql') } };
  await h.execute('file:///d:/work/cte.sql');
  assert.deepEqual(h.shown(h.asked[1][1].rows), ['fixture.maria ›', 'observe.sqlite ›', 'second.sqlite ›'], 'Generic SQL: every data source by name');
  h.window.activeTextEditor = { document: { uri: h.Uri.parse('file:///d:/work/intent.sql') } };
  await h.execute();
  assert.deepEqual(h.shown(h.asked[2][1].rows), ['observe.sqlite ›', 'second.sqlite ›', '| All ›'], 'Ctrl+Enter names no file: the one in front');
  assert.deepEqual(h.attached, [], 'Escape attaches nothing');
  assert.deepEqual(h.ran, [], 'and runs nothing');
  assert.deepEqual(h.errors, []);
});

test('the chosen data source is attached and the statement runs on it; a file that has one runs at once', async t => {
  const h = extension(t);
  h.state.answer = 'run:f';
  assert.equal(await h.execute('file:///d:/work/notes.sql'), 'ran');
  assert.deepEqual(h.attached, [['/d:/work/notes.sql', 'fixture.maria']]);
  assert.deepEqual(h.ran, ['file:///d:/work/notes.sql']);
  assert.equal(await h.execute('file:///d:/work/notes.sql'), 'ran', 'now it has one: no list');
  assert.equal(h.asked.length, 1);
  h.window.activeTextEditor = { document: { uri: h.Uri.parse('file:///d:/work/cte.sql') } };
  h.state.answer = 'source:o';
  await h.execute('file:///d:/work/cte.sql');
  assert.deepEqual(h.attached.at(-1), ['/d:/work/cte.sql', 'observe.sqlite'], 'a row of All is taken with its default schema');
  h.window.activeTextEditor = { document: { uri: h.Uri.parse('file:///d:/work/a.sql') } };
  h.state.answer = 'schema:S';
  await h.execute('file:///d:/work/a.sql');
  assert.equal(h.attached.length, 3, 'SQLite stays attached when its empty schema list closes');
  assert.equal(h.asked.at(-1)[1].title, 'Choose Schema');
  assert.deepEqual(h.asked.at(-1)[1].rows.map(row => [row.label, row.disabled]), [['Nothing to show', true]]);
  assert.deepEqual(h.ran, ['file:///d:/work/notes.sql', 'file:///d:/work/notes.sql', 'file:///d:/work/cte.sql']);
  assert.deepEqual(h.errors, []);
});

test('Execute asks nothing outside DataGrip mode, in a folder that is not trusted, for a file in the back or outside the project', async t => {
  for (const [options, resource, message] of [[{ mode: 'intellij' }, 'file:///d:/work/notes.sql', /DataGrip mode/],
    [{ trusted: false }, 'file:///d:/work/notes.sql', /Trust this workspace/], [{}, 'file:///d:/work/cte.sql', /Activate this SQL editor/],
    [{ active: 'file:///d:/elsewhere/x.sql' }, 'file:///d:/elsewhere/x.sql', /SQL file of the project/]]) {
    const h = extension(t, options);
    await h.execute(resource);
    assert.equal(h.asked.length, 0);
    assert.match(h.errors[0], message);
    assert.match(h.errors[0], /^Execute: /);
  }
});

test('the extension says when the editor in front is a file without a data source, for Ctrl+Enter', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-execute-asks-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const name of ['cte.sql', 'attached.sql', 'notes.txt']) fs.writeFileSync(path.join(root, name), 'select 1;\n');
  const sent = [], visible = [], active = [];
  class Uri { constructor(fsPath) { this.scheme = 'file'; this.fsPath = fsPath; this.path = `/${fsPath.replace(/\\/g, '/')}`.replace(/^\/\//, '/'); }
    static file(fsPath) { return new Uri(fsPath); } toString() { return `file://${this.path}`; } }
  const folder = { uri: Uri.file(root) }, editors = [];
  const window = { visibleTextEditors: editors, activeTextEditor: undefined, onDidChangeVisibleTextEditors: listener => { visible.push(listener); return { dispose() {} }; },
    onDidChangeActiveTextEditor: listener => { active.push(listener); return { dispose() {} }; }, showErrorMessage: async () => {} };
  const vscode = { Uri, window, workspace: { isTrusted: true, workspaceFolders: [folder], getWorkspaceFolder: uri => path.relative(root, uri.fsPath).startsWith('..') ? undefined : folder },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async (id, key, value) => { if (id === 'setContext' && (key === TOOLBAR_ACTIVE_KEY || key === TOOLBAR_KEY)) sent.push([key, value]); } } };
  const dialects = registerSqlDialects(vscode, { getMode: () => 'datagrip', database: { describeEditorFile: uri => uri.fsPath.endsWith('attached.sql') ? { kind: 'query' } : undefined } });
  t.after(() => dialects.dispose());
  await dialects.reload();
  const show = async (names, front) => {
    editors.splice(0, editors.length, ...names.map(name => ({ document: { uri: Uri.file(path.join(root, name)) } })));
    window.activeTextEditor = editors.find(editor => editor.document.uri.fsPath.endsWith(front));
    for (const listener of [...visible, ...active]) await listener();
    await flush();
  };
  const last = () => sent.filter(([key]) => key === TOOLBAR_ACTIVE_KEY).at(-1)?.[1];
  await show(['cte.sql', 'attached.sql'], 'cte.sql');
  assert.equal(last(), true);
  await show(['cte.sql', 'attached.sql'], 'attached.sql');
  assert.equal(last(), false, 'a file with a data source runs as it is');
  await show(['cte.sql', 'notes.txt'], 'notes.txt');
  assert.equal(last(), false);
  await show(['cte.sql'], 'cte.sql');
  assert.equal(last(), true);
  const count = sent.filter(([key]) => key === TOOLBAR_ACTIVE_KEY).length;
  await show(['cte.sql'], 'cte.sql');
  assert.equal(sent.filter(([key]) => key === TOOLBAR_ACTIVE_KEY).length, count, 'the same answer is not sent again');
});

test('Ctrl+Enter asks for a data source in such a file and runs at once elsewhere', () => {
  const enter = newBindings.filter(([key]) => key === 'ctrl+enter');
  const run = enter.find(([, command]) => command === 'rocketbrain.runQuery'), ask = enter.find(([, command]) => command === EXECUTE_COMMAND);
  assert.ok(run && ask, enter.map(row => row[1]).join(', '));
  assert.ok(run[2].split(' && ').includes('!rocketbrain.db.sqlFileToolbarActive'));
  for (const part of ['rocketbrain.db.sqlFileToolbarActive', 'rocketbrain.workspaceMode == datagrip', 'editorLangId == sql', 'isWorkspaceTrusted']) {
    assert.ok(ask[2].split(' && ').includes(part), part);
  }
});
