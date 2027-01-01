'use strict';

// The toolbar above a project SQL file with a data source in DataGrip mode: the console bar with a button that names the data source
// at its right end, and the list that button opens (docs/desktop-04150-attached-file-toolbar.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { registerAttachDataSource, toolbarRows, TOOLBAR_COMMAND, DETACH, ALL } = require('../src/db/attach-data-source-vscode');
const { workstation } = require('./sql-file-profiles-host');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const colors = { foreground: '#dfe1e5', 'menu-background': '#2b2d30', 'panel-border': '#43454a', descriptionForeground: '#868a91',
  disabledForeground: '#6f737a', 'editor-background': '#1e1f22', 'widget-border': '#43454a' };

const runtime = browserRuntime();
async function toolbarPage(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const script = buildSync({ stdin: { contents: `export * from './rocketbrainSqlConsoleToolbar';`, resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false,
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
  await tab.evaluate(() => {
    const root = document.querySelector('.monaco-workbench');
    window.state = { mode: 'database', context: { isWorkspaceTrusted: true, 'rocketbrain.sqlToolbarRunnable': true, 'rocketbrain.sqlToolbarAutocommit': true },
      resource: undefined, runs: [], errors: [] };
    window.file = path => ({ scheme: 'file', path, toString: () => `file://${path}` });
    window.bar = made.createSqlConsoleToolbar({
      root, window, styles: '', openParametersWindow: async () => { throw Error('not here'); },
      editorPart: document.querySelector('.part.editor'), mode: () => state.mode, context: key => state.context[key],
      activeResource: () => state.resource, globalExecute: () => document.getElementById('global-execute'),
      onEditorChange: () => ({ dispose() {} }), execute: async (command, ...args) => { state.runs.push([command, ...args]); return undefined; },
      error: error => state.errors.push(String(error)),
    });
    window.read = () => {
      const toolbar = document.querySelector('.rb-sql-console-toolbar');
      if (!toolbar) return { shown: false };
      const visible = [...toolbar.children].filter(part => !part.hidden);
      return { shown: true, file: toolbar.classList.contains('rb-sql-file-toolbar'),
        parts: visible.map(part => part.classList.contains('rb-sql-console-separator') ? '|' : part.classList.contains('rb-sql-console-spacer') ? '<->'
          : `${part.getAttribute('aria-label')}${part.disabled ? ' (off)' : ''}`),
        last: (() => { const button = visible.at(-1), box = button.getBoundingClientRect(); return { text: button.textContent, left: Math.round(box.left), bottom: Math.round(box.bottom), right: Math.round(box.right) }; })(),
        right: Math.round(toolbar.getBoundingClientRect().right) };
    };
  });
  return tab;
}

test('a project SQL file with a data source gets the console bar with the data source at its right end; a console and IntelliJ IDEA mode do not', { skip: runtime.skip }, async t => {
  const tab = await toolbarPage(t);
  const shown = await tab.evaluate(() => {
    state.resource = file('/d:/w/intent.sql'); state.context['rocketbrain.sqlToolbarDataSource'] = 'observe.sqlite'; state.context['rocketbrain.sqlToolbarSchema'] = 'main';
    bar.refresh(); return read();
  });
  assert.equal(shown.shown, true);
  assert.equal(shown.file, false, 'the console bar, not the bar of a file without a data source');
  assert.deepEqual(shown.parts, ['Execute Ctrl+Enter', 'Explain', '|', 'Browse Query History Ctrl+Alt+E', 'View Parameters', 'Query Execution Settings', '|',
    'In-Editor Results', '|', 'Tx: Auto', '|', 'Cancel Running Statements Ctrl+F2 (off)', '|', 'Playground (off)',
    'Write, Explain, or Improve SQL with AI (Double Ctrl) (off)', '<->', 'main', 'observe.sqlite']);
  assert.equal(shown.last.text, 'observe.sqlite');
  assert.ok(shown.right - shown.last.right <= 12, 'the data source button ends the row');
  // A console keeps its bar without the button; so does a file once it has no data source left.
  const console = await tab.evaluate(() => {
    delete state.context['rocketbrain.sqlToolbarDataSource']; state.context['rocketbrain.sqlToolbarResolveMode'] = 'Script'; state.resource = file('/c/consoles/console.sql');
    bar.refresh(); return read();
  });
  assert.deepEqual(console.parts.slice(-4), ['Script', 'Write, Explain, or Improve SQL with AI (Double Ctrl) (off)', '<->', 'main']);
  assert.equal(await tab.evaluate(() => { delete state.context['rocketbrain.sqlToolbarResolveMode']; bar.refresh(); return read().shown; }), false);
  assert.equal(await tab.evaluate(() => { state.mode = 'java'; state.context['rocketbrain.sqlToolbarDataSource'] = 'observe.sqlite'; state.resource = file('/d:/w/intent.sql');
    bar.refresh(); return read().shown; }), false, 'not in IntelliJ IDEA mode');
  assert.equal(await tab.evaluate(() => { state.mode = 'database'; state.context.isWorkspaceTrusted = false; bar.refresh(); return read().parts.at(-1); }), 'observe.sqlite (off)');
});

test('the data source button asks the extension for its list under its left edge', { skip: runtime.skip }, async t => {
  const tab = await toolbarPage(t);
  const shown = await tab.evaluate(() => {
    state.resource = file('/d:/w/intent.sql'); state.context['rocketbrain.sqlToolbarDataSource'] = 'observe.sqlite'; bar.refresh(); return read();
  });
  await tab.click('.rb-sql-console-source');
  await tab.waitForFunction(() => state.runs.length === 1);
  assert.deepEqual(await tab.evaluate(() => state.runs), [[TOOLBAR_COMMAND, { resource: 'file:///d:/w/intent.sql', at: { x: shown.last.left, y: shown.last.bottom } }]]);
  assert.equal(await tab.evaluate(() => document.querySelector('.rb-sql-console-source').getAttribute('aria-expanded')), 'false');
  assert.deepEqual(await tab.evaluate(() => state.errors), []);
});

test('the list above a file with a data source starts with Detach, then the other data sources of its dialect, then All under a line', async t => {
  const routes = new Map(), errors = [], asked = [], attached = [], changed = [];
  let answer, refreshed = 0;
  const folder = { uri: { scheme: 'file', path: '/d:/work' } };
  const Uri = { parse: text => { const path = text.replace(/^[a-z]+:\/\//u, ''); return { scheme: text.split(':')[0], path, fsPath: path, toString: () => text }; } };
  const documents = [{ uri: Uri.parse('file:///d:/work/intent.sql') }];
  const vscode = { Uri, workspace: { isTrusted: true, textDocuments: documents, getWorkspaceFolder: uri => uri.path.startsWith('/d:/work/') ? folder : undefined },
    window: { showErrorMessage: async message => { errors.push(message); } },
    commands: { registerCommand: (id, run) => { routes.set(id, run); return { dispose() {} }; }, executeCommand: async (id, request) => { asked.push([id, request]); return answer; } } };
  const sources = [{ id: 'A', name: 'observe.sqlite', engine: 'sqlite' }, { id: 'b', name: 'second.sqlite', engine: 'sqlite' }, { id: 'c', name: 'maria', engine: 'mariadb' }];
  const on = { '/d:/work/intent.sql': 'a', '/d:/work/shop.sql': 'c' }, dialects = { '/d:/work/mixed.sql': 'MySQL' };
  const made = registerAttachDataSource(vscode, { getMode: () => 'datagrip', sources: () => sources, fileDialect: uri => dialects[uri.path],
    database: {
      describeEditorFile: uri => on[uri.path] ? { kind: 'query', profileId: on[uri.path], label: 'x' } : undefined,
      attachSqlFile: async (uri, source) => { attached.push([uri.path, source.name]); return { state: 'attached' }; },
      changeSqlFileProfile: async (document, selection, confirm) => { changed.push([document.uri.path, selection, await confirm({})]); return { state: 'forgotten' }; }
    }, refresh: () => refreshed++ });
  t.after(() => made.dispose());
  const run = resource => routes.get(TOOLBAR_COMMAND)({ resource, at: { x: 816, y: 113 } });
  const shown = rows => rows.map(row => `${row.separator ? '| ' : ''}${row.label}${row.rows ? ' ›' : ''}`);
  answer = 'source:b';
  assert.deepEqual(await run('file:///d:/work/intent.sql'), { state: 'attached' });
  assert.deepEqual(asked[0][1].at, { x: 816, y: 113 });
  assert.equal(asked[0][1].title, 'Data Sources');
  assert.deepEqual(shown(asked[0][1].rows), ['Detach Data Source', 'second.sqlite', '| All ›'], 'its own data source is left out; the MariaDB one does not fit SQLite');
  assert.deepEqual(asked[0][1].rows.at(-1).rows.map(row => row.label), ['observe.sqlite', 'second.sqlite', 'maria']);
  assert.deepEqual(attached, [['/d:/work/intent.sql', 'second.sqlite']]);
  answer = DETACH;
  assert.deepEqual(await run('file:///d:/work/intent.sql'), { state: 'forgotten' });
  assert.deepEqual(changed, [['/d:/work/intent.sql', undefined, true]], 'Detach leaves the file without a data source and asks nothing more');
  assert.equal(refreshed, 2);
  answer = undefined;
  await run('file:///d:/work/shop.sql');
  assert.deepEqual(shown(asked[2][1].rows), ['Detach Data Source', '| All ›'], 'no other data source speaks MariaDB');
  on['/d:/work/mixed.sql'] = 'a';
  await run('file:///d:/work/mixed.sql');
  assert.deepEqual(shown(asked[3][1].rows), ['Detach Data Source', 'maria', '| All ›'], 'a dialect of its own wins over the data source');
  // Detach is a row of files with a data source only.
  answer = DETACH;
  assert.equal(await run('file:///d:/work/cte.sql'), undefined);
  assert.equal(changed.length, 1);
  assert.deepEqual(shown(asked[4][1].rows), ['observe.sqlite', 'second.sqlite', 'maria']);
  assert.deepEqual(errors, []);
  assert.deepEqual(toolbarRows(sources, [], true).map(row => row.id), [DETACH, ALL]);
});

for (const name of ['intent.sql', '장바구니 v2.PKB']) test(`the database workbench names the data source of ${name} in front for the toolbar, and nothing once it is detached`, async t => {
  const folder = await fsp.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-attached-bar-'));
  t.after(() => fsp.rm(folder, { recursive: true, force: true }));
  const file = path.join(folder, name);
  await fsp.writeFile(file, 'select 1;\n');
  const shell = workstation(folder, new Map()), contexts = new Map();
  shell.vscode.commands.registerCommand('setContext', (key, value) => { contexts.set(key, value); });
  shell.vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  class Tree { refresh() {} dispose() {} }
  const api = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree, undefined, undefined, { sampleData: false });
  t.after(() => api.dispose());
  const id = randomUUID();
  api.attachConsoleConnector({ available: candidate => candidate === id, dialect: () => 'sqlite', catalogKey: () => undefined, catalog: async () => ({}), connect: async () => undefined });
  const uri = shell.vscode.Uri.file(file), document = await shell.vscode.workspace.openTextDocument(uri);
  await shell.vscode.window.showTextDocument(document);
  await flush();
  assert.equal(contexts.get('rocketbrain.sqlToolbarDataSource'), undefined);
  await assert.rejects(api.attachSqlFile(shell.vscode.Uri.file(path.join(folder, 'notes.txt')), { id, name: 'observe.sqlite' }), /Choose a SQL file/u);
  await api.attachSqlFile(uri, { id, name: 'observe.sqlite' });
  await flush();
  assert.equal(contexts.get('rocketbrain.sqlToolbarDataSource'), 'observe.sqlite');
  assert.deepEqual([api.isProfileSql(document), api.isAttachedSql(document), contexts.get('rocketbrain.sqlToolbarRunnable')], [true, true, true], 'its plan and its run configuration are there');
  assert.equal(contexts.get('rocketbrain.sqlToolbarResolveMode'), undefined, 'the resolve mode stays a console\'s');
  assert.deepEqual(await api.changeSqlFileProfile(document, undefined, async () => true), { state: 'forgotten', uri: uri.toString() });
  await flush();
  assert.equal(contexts.get('rocketbrain.sqlToolbarDataSource'), undefined);
  assert.deepEqual(shell.errors, []);
});
