'use strict';

// The toolbar above an SQL file of a DataGrip mode project that has no data source: Execute, the execution settings, Script and the
// assistant on the left, the dialect and "<data source>" on the right, and the lists those two open (docs/desktop-04140-sql-file-toolbar.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { registerSqlDialects, toolbarDialectRows, shownPath, SETTINGS_ROW, BANNER_KEY, TOOLBAR_KEY, TOOLBAR_DIALECT } = require('../src/db/sql-dialects-vscode');
const { registerAttachDataSource, TOOLBAR_COMMAND } = require('../src/db/attach-data-source-vscode');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const colors = { foreground: '#dfe1e5', 'menu-background': '#2b2d30', 'panel-border': '#43454a', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5',
  descriptionForeground: '#868a91', disabledForeground: '#6f737a', 'editor-background': '#1e1f22', 'widget-border': '#43454a' };

const runtime = browserRuntime();
async function page(t, entry) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const script = buildSync({ stdin: { contents: `export * from './${entry}';`, resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await tab.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;font:13px "Segoe UI"}${css}</style>
    <div class="monaco-workbench rb-workbench" style="position:relative;height:700px">
      <div class="part editor" style="position:absolute;left:100px;top:40px;width:600px;height:400px"><div class="content">
        <div class="editor-group-container active"><div class="breadcrumbs-below-tabs" style="display:flex;height:28px"><div class="breadcrumbs-control">crumbs</div></div>
        <div class="editor-container"></div></div></div></div>
      <button id="global-execute">Run SQL</button>
    </div>`);
  await tab.addScriptTag({ content: script });
  return tab;
}

// A toolbar of rocketbrainSqlConsoleToolbar.ts with a context and an editor the test sets.
async function toolbarPage(t) {
  const tab = await page(t, 'rocketbrainSqlConsoleToolbar');
  await tab.evaluate(() => {
    const root = document.querySelector('.monaco-workbench');
    window.state = { mode: 'database', context: { isWorkspaceTrusted: true }, resource: undefined, runs: [], errors: [] };
    window.file = (path, scheme = 'file') => ({ scheme, path, toString: () => `${scheme}://${path}` });
    window.bar = made.createSqlConsoleToolbar({
      root, window, styles: '', openParametersWindow: async () => { throw Error('not here'); },
      editorPart: document.querySelector('.part.editor'), mode: () => state.mode, context: key => state.context[key],
      activeResource: () => state.resource, globalExecute: () => document.getElementById('global-execute'),
      onEditorChange: () => ({ dispose() {} }), execute: async (command, ...args) => { state.runs.push([command, ...args]); return undefined; },
      error: error => state.errors.push(String(error)),
    });
    window.read = () => {
      const toolbar = document.querySelector('.rb-sql-file-toolbar'), row = document.querySelector('.breadcrumbs-below-tabs');
      if (!toolbar) return { shown: false, host: row.classList.contains('rb-sql-console-host'), global: document.getElementById('global-execute').hidden };
      return { shown: true, host: row.classList.contains('rb-sql-console-host'), global: document.getElementById('global-execute').hidden, console: !!document.querySelector('.rb-sql-console-toolbar:not(.rb-sql-file-toolbar)'),
        parts: [...toolbar.children].filter(part => !part.hidden).map(part => part.classList.contains('rb-sql-console-separator') ? '|' : part.classList.contains('rb-sql-console-spacer') ? '<->'
          : `${part.getAttribute('aria-label')}${part.textContent ? ` [${part.textContent}]` : ''}${part.disabled ? ' (off)' : ''}`),
        boxes: [...toolbar.querySelectorAll('button')].filter(button => !button.hidden).map(button => { const box = button.getBoundingClientRect(); return [Math.round(box.left), Math.round(box.right), Math.round(box.bottom)]; }),
        right: Math.round(toolbar.getBoundingClientRect().right) };
    };
  });
  return tab;
}

test('a project SQL file without a data source gets the toolbar with its dialect; a console, another file and IntelliJ IDEA mode do not', { skip: runtime.skip }, async t => {
  const tab = await toolbarPage(t);
  assert.deepEqual(await tab.evaluate(() => { state.resource = file('/d:/w/cte.sql'); bar.refresh(); return read(); }), { shown: false, host: false, global: false },
    'nothing before the extension names the file');
  const shown = await tab.evaluate(() => { state.context['rocketbrain.db.sqlFileToolbar'] = { '/d:/w/cte.sql': 'Generic SQL', '/d:/w/notes.sql': 'MySQL' }; bar.refresh(); return read(); });
  assert.equal(shown.shown, true);
  assert.deepEqual(shown.parts, ['Execute Ctrl+Enter', '|', 'Query Execution Settings', '|', 'Script [Script]', 'Write, Explain, or Improve SQL with AI (Double Ctrl) (off)',
    '<->', 'Generic SQL [Generic SQL]', '<data source> [<data source>]']);
  assert.equal(shown.host, true, 'the toolbar takes the row of the breadcrumbs');
  assert.equal(shown.global, true, 'the Run SQL button of the title bar gives way to Execute');
  for (let index = 1; index < shown.boxes.length; index++) assert.ok(shown.boxes[index - 1][1] <= shown.boxes[index][0], JSON.stringify(shown.boxes));
  assert.ok(shown.right - shown.boxes.at(-1)[1] <= 12, 'the data source button ends the row at the right');
  // The dialect follows the file and what the extension says.
  const notes = await tab.evaluate(() => { state.resource = file('/D:/w/notes.sql'); bar.refresh(); return read().parts.at(-2); });
  assert.equal(notes, 'MySQL [MySQL]', 'the path is compared in lower case');
  assert.equal(await tab.evaluate(() => { state.context['rocketbrain.db.sqlFileToolbar'] = { '/d:/w/notes.sql': 'PostgreSQL' }; bar.refresh(); return read().parts.at(-2); }), 'PostgreSQL [PostgreSQL]');
  assert.deepEqual(await tab.evaluate(() => { state.context.isWorkspaceTrusted = false; bar.refresh(); const parts = read().parts; state.context.isWorkspaceTrusted = true; return parts.slice(-2); }),
    ['PostgreSQL [PostgreSQL] (off)', '<data source> [<data source>] (off)'], 'an untrusted folder changes nothing');
  assert.deepEqual(await tab.evaluate(() => { state.resource = file('/d:/w/other.sql'); bar.refresh(); return read(); }), { shown: false, host: false, global: false });
  assert.deepEqual(await tab.evaluate(() => { state.resource = file('/d:/w/notes.sql'); state.mode = 'java'; bar.refresh(); const seen = read(); state.mode = 'database'; return seen; }),
    { shown: false, host: false, global: false });
  // A query console keeps its own toolbar.
  const console = await tab.evaluate(() => { state.context['rocketbrain.dbFiles.managedConsoleActive'] = true; bar.refresh(); const seen = read(); delete state.context['rocketbrain.dbFiles.managedConsoleActive']; return seen; });
  assert.equal(console.shown, false);
  assert.equal(await tab.evaluate(() => !!document.querySelector('.rb-sql-console-toolbar')), true);
  assert.equal(await tab.evaluate(() => { bar.refresh(); return read().shown && !document.querySelector('.rb-sql-console-toolbar:not(.rb-sql-file-toolbar)'); }), true, 'and gives the row back');
  // Show Query Console Toolbar of Database Explorer takes both away, and the breadcrumbs and Run SQL are there again.
  const without = await tab.evaluate(() => { state.context['rocketbrain.database.showsConsoleToolbar'] = false; bar.refresh(); const file = read(); state.context['rocketbrain.dbFiles.managedConsoleActive'] = true; bar.refresh();
    const console = !!document.querySelector('.rb-sql-console-toolbar'); delete state.context['rocketbrain.dbFiles.managedConsoleActive']; state.context['rocketbrain.database.showsConsoleToolbar'] = true; bar.refresh(); return [file, console, read().shown]; });
  assert.deepEqual(without, [{ shown: false, host: false, global: false }, false, true]);
  await tab.evaluate(() => bar.dispose());
  assert.deepEqual(await tab.evaluate(() => { const { shown, host } = read(); return { shown, host }; }), { shown: false, host: false });
  assert.deepEqual(await tab.evaluate(() => state.errors), []);
});

test('File Resolve Mode opens at Script for either check, keeps focus and cannot change the next tab', { skip: runtime.skip }, async t => {
  const tab = await toolbarPage(t);
  tab.setDefaultTimeout(4500);
  await tab.evaluate(() => {
    state.context['rocketbrain.db.sqlFileToolbar'] = { '/d:/w/cte.sql': 'Generic SQL', '/d:/w/notes.sql': 'MySQL' };
    state.resource = file('/d:/w/cte.sql'); bar.refresh();
  });
  const mode = name => tab.getByRole('button', { name, exact: true });
  const list = tab.getByRole('menu', { name: 'File Resolve Mode' });
  const focus = () => tab.evaluate(() => document.activeElement.textContent);
  const checked = () => list.locator('[aria-checked=true]').innerText();
  await mode('Script').click();
  await tab.waitForFunction(() => document.activeElement?.getAttribute('role') === 'menuitemradio');
  assert.equal(await checked(), 'Script');
  assert.equal(await focus(), 'Script');
  assert.deepEqual(await list.getByRole('menuitemradio').allTextContents(), ['Script', 'Playground']);
  const description = list.locator('.rb-sql-console-description'), first = await description.innerText();
  await tab.keyboard.press('ArrowDown'); assert.equal(await focus(), 'Playground');
  assert.notEqual(await description.innerText(), first);
  await tab.keyboard.press('Escape'); assert.equal(await list.count(), 0);
  assert.deepEqual(await tab.evaluate(() => state.runs), []);
  await mode('Script').click();
  await list.getByRole('menuitemradio', { name: 'Playground' }).click();
  assert.deepEqual(await tab.evaluate(() => state.runs), [['rocketbrain.db.sqlFileToolbar.setResolveMode',
    { resource: 'file:///d:/w/cte.sql', expectedMode: 'Script', mode: 'Playground' }]]);
  await tab.evaluate(() => { state.context['rocketbrain.db.sqlFilePlaygrounds'] = ['/d:/w/cte.sql']; bar.refresh(); });
  await mode('Playground').click();
  await tab.waitForFunction(() => document.activeElement?.getAttribute('role') === 'menuitemradio');
  assert.equal(await checked(), 'Playground'); assert.equal(await focus(), 'Script');
  await tab.evaluate(() => { state.resource = file('/d:/w/notes.sql'); bar.refresh(); });
  assert.equal(await list.count(), 0); assert.equal(await mode('Script').isEnabled(), true);
  await mode('Script').click();
  await tab.evaluate(() => { state.context.isWorkspaceTrusted = false; bar.refresh(); });
  assert.equal(await list.count(), 0); assert.equal(await mode('Script').isEnabled(), false);
  assert.equal(await tab.evaluate(() => state.runs.length), 1);
});

test('File Resolve Mode also accepts a keyboard choice in the overflow row of a narrow editor', { skip: runtime.skip }, async t => {
  const tab = await toolbarPage(t); tab.setDefaultTimeout(4500);
  await tab.evaluate(() => {
    document.querySelector('.part.editor').style.width = '290px';
    state.context['rocketbrain.db.sqlFileToolbar'] = { '/d:/w/cte.sql': 'Generic SQL' };
    state.resource = file('/d:/w/cte.sql'); bar.refresh();
  });
  // The row opens over the button as soon as the mouse is there.
  const more = await tab.getByRole('button', { name: 'More', exact: true }).boundingBox(); await tab.mouse.move(more.x + 8, more.y + 8); await tab.waitForTimeout(400);
  await tab.locator('.rb-sql-console-overflow [aria-label="Script"]').click();
  await tab.waitForFunction(() => document.activeElement?.getAttribute('role') === 'menuitemradio');
  await tab.keyboard.press('ArrowDown'); await tab.keyboard.press('Enter');
  assert.equal(await tab.getByRole('menu').count(), 0);
  assert.equal(await tab.locator('.rb-sql-console-overflow').count(), 0);
  assert.deepEqual(await tab.evaluate(() => state.runs), [['rocketbrain.db.sqlFileToolbar.setResolveMode',
    { resource: 'file:///d:/w/cte.sql', expectedMode: 'Script', mode: 'Playground' }]]);
});

test('the dialect and data source buttons ask the extension for their lists under them; the settings button opens Query Execution', { skip: runtime.skip }, async t => {
  const tab = await toolbarPage(t);
  const asked = await tab.evaluate(async () => {
    state.context['rocketbrain.db.sqlFileToolbar'] = { '/d:/w/cte.sql': 'Generic SQL' };
    state.resource = file('/d:/w/cte.sql'); bar.refresh();
    const buttons = [...document.querySelectorAll('.rb-sql-file-toolbar button')];
    const box = button => { const rect = button.getBoundingClientRect(); return { x: Math.round(rect.left), y: Math.round(rect.bottom) }; };
    for (const button of buttons) button.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    return { runs: state.runs, dialect: box(buttons.at(-2)), source: box(buttons.at(-1)), popup: buttons.at(-1).getAttribute('aria-haspopup') };
  });
  assert.deepEqual(asked.runs, [['rocketbrain.db.sqlFileToolbar.execute', { resource: 'file:///d:/w/cte.sql' }],
    ['rocketbrain.desktop.settingsDialog', { page: 'database-query-execute' }],
    [TOOLBAR_DIALECT, { resource: 'file:///d:/w/cte.sql', at: asked.dialect }], [TOOLBAR_COMMAND, { resource: 'file:///d:/w/cte.sql', at: asked.source }]],
    'the buttons that are off run nothing');
  assert.equal(asked.popup, 'listbox');
});

test('the untitled language list opens at the caret and Escape clears the filter before closing', { skip: runtime.skip }, async t => {
  const tab = await page(t, 'rocketbrainNewElement');
  await tab.evaluate(rows => {
    const root = document.querySelector('.monaco-workbench');
    const host = { root, element: (tag, name) => { const item = document.createElement(tag); item.className = name; return item; } };
    window.show = () => { window.answer = 'pending'; void made.showNewListPopup(host, {
      title: 'Inject language or reference', width: 420, caret: true, untitled: true, speedSearch: true, at: { x: 220, y: 140 }, rows
    }).then(answer => { window.answer = answer ?? 'closed'; }); };
    show();
  }, require('../src/injection/java-languages').languages);
  const title = tab.locator('.rb-new-title'), rows = tab.getByRole('option');
  assert.equal(await title.isVisible(), false);
  const { x, y, width } = await tab.locator('.rb-new-popup').boundingBox();
  assert.deepEqual([x, y, width], [220, 140, 420]);
  await tab.keyboard.type('reg');
  assert.equal(await title.innerText(), 'reg');
  assert.deepEqual(await rows.allTextContents(), ['RegExp (Regular expression)']);
  await tab.keyboard.press('Escape');
  assert.equal(await title.isVisible(), false);
  assert.equal(await rows.count(), 3);
  await tab.keyboard.press('Escape');
  assert.equal(await tab.evaluate(() => answer), 'closed');
  await tab.evaluate(() => show());
  await tab.keyboard.type('json');
  await tab.keyboard.press('Enter');
  assert.equal(await tab.evaluate(() => answer), 'JSON');
});

test('the dialect list opens untitled at the point it is given, with a line after its first row and before SQL Dialects…', { skip: runtime.skip }, async t => {
  const tab = await page(t, 'rocketbrainNewElement');
  await tab.evaluate(rows => {
    const root = document.querySelector('.monaco-workbench');
    window.host = { root, closeDialog: undefined, element: (tag, name) => { const item = document.createElement(tag); item.className = name; return item; } };
    window.results = [];
    window.request = { title: 'SQL Dialect', untitled: true, width: 160, height: 332, rows, at: { x: 330, y: 95 } };
    window.valid = made.validNewList(request);
    void made.showNewListPopup(host, request).then(answer => results.push(answer ?? null));
  }, toolbarDialectRows());
  const shown = await tab.evaluate(() => {
    const popup = document.querySelector('.rb-new-popup'), rect = popup.getBoundingClientRect(), list = popup.querySelector('.rb-new-list');
    return { valid, left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height), title: popup.querySelector('.rb-new-title').hidden,
      label: popup.getAttribute('aria-label'), first: list.querySelector('[aria-selected=true]').textContent,
      order: [...list.children].map(item => item.classList.contains('rb-new-separator') ? '-' : item.textContent) };
  });
  assert.equal(shown.valid, true);
  // 160×340 as DataGrip drew it: the rows' 332 and the bottom margin (installed 0.430.0 check: 348 when the rows had 340).
  assert.deepEqual([shown.left, shown.top, shown.width, shown.height], [330, 95, 160, 340]);
  assert.equal(shown.title, true, 'no title line');
  assert.equal(shown.label, 'SQL Dialect');
  assert.equal(shown.first, 'Amazon DynamoDB');
  assert.deepEqual(shown.order.slice(0, 3), ['Amazon DynamoDB', '-', 'Amazon Redshift']);
  assert.deepEqual(shown.order.slice(-3), ['Vertica', '-', 'SQL Dialects…']);
  assert.equal(shown.order.filter(item => item !== '-').length, 36);
  await tab.keyboard.press('ArrowDown'); await tab.keyboard.press('ArrowDown');
  await tab.keyboard.type('mysq'); await tab.keyboard.press('Backspace');
  assert.deepEqual(await tab.evaluate(() => [document.querySelector('.rb-new-title').hidden, document.querySelectorAll('.rb-new-row').length,
    document.querySelector('.rb-new-row[aria-selected=true]').textContent]), [true, 36, 'Apache Cassandra'], 'letters neither narrow the list nor move the choice');
  await tab.keyboard.press('Enter');
  assert.deepEqual(await tab.evaluate(() => results), ['CassandraQL'], 'Enter takes the chosen row');
  await tab.evaluate(() => { void made.showNewListPopup(host, request).then(answer => results.push(answer ?? null)); });
  await tab.keyboard.type('m'); await tab.keyboard.press('Escape');
  assert.deepEqual(await tab.evaluate(() => [results.at(-1), document.querySelector('.rb-new-popup')]), [null, null], 'one Escape closes it');
  assert.equal(await tab.evaluate(() => made.validNewList({ ...request, at: { x: 'left', y: 1 } })), false, 'a point is two numbers');
});

function host(t, { mode = 'datagrip', trusted = true, sources = [] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sql-file-toolbar-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'reports'));
  for (const name of ['cte.sql', 'notes.sql', 'attached.sql', 'notes.txt', path.join('reports', 'week.sql')]) fs.writeFileSync(path.join(root, name), 'select 1;\n');
  const toolbars = [], banners = [], openers = [], errors = [], state = { list: undefined, dialog: undefined, popups: [], dialogs: [] }, handlers = new Map(), shown = [];
  class Uri { constructor(fsPath) { this.scheme = 'file'; this.fsPath = fsPath; this.path = `/${fsPath.replace(/\\/g, '/')}`.replace(/^\/\//, '/'); }
    static file(fsPath) { return new Uri(fsPath); } static parse(text) { return new Uri(decodeURIComponent(text.replace(/^file:\/\/\/?/u, '')).replace(/\//g, path.sep)); }
    toString() { return `file://${this.path}`; } }
  const folder = { uri: Uri.file(root) }, editors = [];
  const vscode = {
    Uri,
    workspace: { isTrusted: trusted, workspaceFolders: [folder], getWorkspaceFolder: uri => path.relative(root, uri.fsPath).startsWith('..') ? undefined : folder,
      get textDocuments() { return editors.map(editor => editor.document).filter(document => document.languageId); }, onDidOpenTextDocument: listener => { openers.push(listener); return { dispose() {} }; } },
    window: { visibleTextEditors: editors, onDidChangeVisibleTextEditors: listener => { shown.push(listener); return { dispose() {} }; }, showErrorMessage: async message => { errors.push(message); } },
    commands: {
      registerCommand: (id, handler) => { handlers.set(id, handler); return { dispose() {} }; },
      executeCommand: async (id, ...args) => {
        if (id === 'setContext' && args[0] === TOOLBAR_KEY) toolbars.push(args[1]);
        if (id === 'setContext' && args[0] === BANNER_KEY) banners.push(args[1]);
        if (id === 'rocketbrain.desktop.newListPopup') { state.popups.push(args[0]); return state.list; }
        if (id === 'rocketbrain.desktop.sqlDialectsDialog') { state.dialogs.push(args[0]); return state.dialog; }
        return undefined;
      }
    }
  };
  const profileListeners = [];
  const database = { describeEditorFile: uri => sources.includes(path.basename(uri.fsPath)) ? { kind: 'query', profileId: 'a' } : undefined,
    onDidChangeSqlFileProfile: listener => { profileListeners.push(listener); return { dispose() {} }; } };
  const dialects = registerSqlDialects(vscode, { getMode: () => mode, database });
  t.after(() => dialects.dispose());
  const uri = name => Uri.file(path.join(root, name));
  const open = async (...names) => { editors.splice(0, editors.length, ...names.map(name => ({ document: { uri: uri(name) } }))); for (const listener of shown) await listener(); await flush(); };
  const write = lines => { fs.mkdirSync(path.join(root, '.idea'), { recursive: true });
    fs.writeFileSync(path.join(root, '.idea', 'sqldialects.xml'), ['<?xml version="1.0" encoding="UTF-8"?>', '<project version="4">', '  <component name="SqlDialectMappings">',
      ...lines, '  </component>', '</project>', ''].join('\n')); };
  // The editor closes and opens a document whose language changes.
  const retype = async (name, languageId) => { const { document } = editors.find(editor => path.basename(editor.document.uri.fsPath) === name); document.languageId = languageId; for (const listener of openers) await listener(document); await flush(); };
  return { root, uri, open, retype, write, banners, toolbars, errors, state, dialects, sources, profileChanged: async () => { for (const listener of profileListeners) await listener(); await flush(); },
    choose: request => handlers.get(TOOLBAR_DIALECT)(request), lower: name => uri(name).path.toLowerCase(), mappings: () => fs.readFileSync(path.join(root, '.idea', 'sqldialects.xml'), 'utf8') };
}

test('the toolbar is asked for the open SQL files of the project without a data source, each with the name of its dialect', async t => {
  const h = host(t, { sources: ['attached.sql'] });
  h.write(['    <file url="file://$PROJECT_DIR$/notes.sql" dialect="MySQL" />', '    <file url="file://$PROJECT_DIR$/reports" dialect="SQLite" />']);
  await h.dialects.reload();
  await h.open('cte.sql', 'notes.sql', 'attached.sql', 'notes.txt', path.join('reports', 'week.sql'));
  assert.deepEqual(h.toolbars.at(-1), { [h.lower('cte.sql')]: 'Generic SQL', [h.lower('notes.sql')]: 'MySQL', [h.lower(path.join('reports', 'week.sql'))]: 'SQLite' },
    'a file runs under its own dialect or its folder\'s; a data source and another kind of file keep the toolbar away');
  h.sources.push('cte.sql');
  await h.profileChanged();
  assert.deepEqual(Object.keys(h.toolbars.at(-1)), [h.lower('notes.sql'), h.lower(path.join('reports', 'week.sql'))], 'attaching a data source takes it away');
  h.write(['    <file url="PROJECT" dialect="PostgreSQL" />']);
  h.sources.splice(h.sources.indexOf('cte.sql'), 1);
  await h.dialects.reload();
  assert.deepEqual(h.toolbars.at(-1), { [h.lower('cte.sql')]: 'PostgreSQL', [h.lower('notes.sql')]: 'PostgreSQL', [h.lower(path.join('reports', 'week.sql'))]: 'PostgreSQL' },
    'a dialect of the whole project names every file');
  const count = h.toolbars.length;
  await h.open('cte.sql', 'notes.sql', path.join('reports', 'week.sql'));
  assert.equal(h.toolbars.length, count, 'the same files are not sent again');
  assert.deepEqual(h.errors, []);
});

test('a file is an SQL file by its language: the packages and views of DataGrip have the toolbar and the banner, and a changed type takes them away or brings them', async t => {
  const h = host(t); await h.dialects.reload(); await h.open('orders.pks', 'Orders.PKB', 'week.vw', 'notes.txt');
  const own = name => ({ [h.lower(name)]: 'Generic SQL' }), three = { ...own('orders.pks'), ...own('orders.pkb'), ...own('week.vw') };
  assert.deepEqual(h.toolbars.at(-1), three); assert.deepEqual(h.banners.at(-1), Object.keys(three).sort());
  await h.retype('notes.txt', 'sql'); assert.deepEqual(h.toolbars.at(-1), { ...three, ...own('notes.txt') }); assert.ok(h.banners.at(-1).includes(h.lower('notes.txt')));
  await h.retype('week.vw', 'plaintext'); await h.retype('notes.txt', 'markdown'); assert.deepEqual(h.toolbars.at(-1), { ...own('orders.pks'), ...own('orders.pkb') }); assert.deepEqual(h.banners.at(-1), Object.keys(h.toolbars.at(-1)).sort());
  h.state.list = 'Oracle'; assert.equal(await h.choose({ resource: h.uri('orders.pks').toString() }), 'Oracle'); assert.match(h.mappings(), /orders\.pks" dialect="Oracle" \/>/u); assert.equal(h.dialects.dialectIdFor(h.uri('orders.pks')), 'Oracle'); assert.deepEqual(h.errors, []);
});

test('the dialect list writes the chosen dialect for the file and SQL Dialects… opens SQL Dialects with the file first', async t => {
  const h = host(t);
  h.write(['    <file url="file://$PROJECT_DIR$/notes.sql" dialect="MySQL" />']);
  await h.dialects.reload();
  await h.open('cte.sql');
  h.state.list = 'PostgreSQL';
  assert.equal(await h.choose({ resource: h.uri('cte.sql').toString(), at: { x: 722, y: 113 } }), 'PostgreSQL');
  const asked = h.state.popups[0];
  assert.deepEqual({ ...asked, rows: undefined }, { title: 'SQL Dialect', untitled: true, width: 160, height: 332, rows: undefined, at: { x: 722, y: 113 } });
  assert.deepEqual(asked.rows, toolbarDialectRows());
  assert.equal(asked.rows.length, 36);
  assert.deepEqual(asked.rows.at(-1), { id: SETTINGS_ROW, label: 'SQL Dialects…', separator: true });
  assert.match(h.mappings(), /<file url="file:\/\/\$PROJECT_DIR\$\/cte\.sql" dialect="PostgreSQL" \/>/u);
  assert.equal(h.toolbars.at(-1)[h.lower('cte.sql')], 'PostgreSQL', 'the button names the new dialect');
  // SQL Dialects…: the dialog with the file, which has no line of its own, first.
  await h.open('reports/week.sql');
  h.state.list = SETTINGS_ROW;
  h.state.dialog = [];
  await h.choose({ resource: h.uri(path.join('reports', 'week.sql')).toString() });
  assert.equal(h.state.popups[1].at, undefined, 'without a point the list opens where the popup puts it');
  assert.deepEqual(h.state.dialogs[0].rows.map(row => [row.path, row.dialect]), [[shownPath('reports/week.sql'), 'Generic SQL'], [shownPath('cte.sql'), 'PostgreSQL'], [shownPath('notes.sql'), 'MySQL']]);
  // Escape writes nothing.
  const before = h.mappings();
  h.state.list = undefined;
  assert.equal(await h.choose({ resource: h.uri('notes.sql').toString() }), undefined);
  assert.equal(h.mappings(), before);
  assert.deepEqual(h.errors, []);
});

test('the dialect list is refused outside DataGrip mode, in an untrusted folder, for a file with a data source and for other files', async t => {
  const java = host(t, { mode: 'java' }), untrusted = host(t, { trusted: false }), h = host(t, { sources: ['attached.sql'] });
  await java.choose({ resource: java.uri('cte.sql').toString() });
  await untrusted.choose({ resource: untrusted.uri('cte.sql').toString() });
  await h.choose({ resource: h.uri('attached.sql').toString() });
  await h.choose({ resource: h.uri('notes.txt').toString() });
  assert.match(java.errors[0], /^SQL Dialect: .*DataGrip mode/u);
  assert.match(untrusted.errors[0], /^SQL Dialect: Trust this workspace/u);
  assert.deepEqual(h.errors.map(error => error.replace(/:.*/su, '')), ['SQL Dialect', 'SQL Dialect']);
  assert.match(h.errors[0], /data source/u);
  assert.match(h.errors[1], /Select an SQL file/u);
  for (const item of [java, untrusted, h]) assert.deepEqual(item.state.popups, []);
});

test('the data source button lists the data sources under it and attaches the chosen one to the file', async t => {
  const routes = new Map(), errors = [], asked = [], attached = [];
  let answer, mode = 'datagrip', refreshed = 0;
  const folder = { uri: { scheme: 'file', path: '/d:/work' } };
  const Uri = { parse: text => { const path = text.replace(/^[a-z]+:\/\//u, ''); return { scheme: text.split(':')[0], path, fsPath: path, toString: () => text }; } };
  const vscode = { Uri, workspace: { isTrusted: true, getWorkspaceFolder: uri => uri.path.startsWith('/d:/work/') ? folder : undefined },
    window: { showErrorMessage: async message => { errors.push(message); } },
    commands: { registerCommand: (id, run) => { routes.set(id, run); return { dispose() {} }; }, executeCommand: async (id, request) => { asked.push([id, request]); return answer; } } };
  const sources = [{ id: 'b', name: 'second.sqlite', engine: 'sqlite' }, { id: 'c', name: 'maria', engine: 'mariadb' }, { id: 'a', name: 'observe.sqlite', engine: 'sqlite' }];
  // Since 0.415.0 the list follows the dialect of the file (docs/desktop-04150-attached-file-toolbar.md).
  const dialects = { '/d:/work/notes.sql': 'MySQL' };
  const made = registerAttachDataSource(vscode, { getMode: () => mode, sources: () => sources, fileDialect: uri => dialects[uri.path],
    database: { attachSqlFile: async (uri, source) => { attached.push([uri.path, source]); return { state: 'attached' }; } }, refresh: () => refreshed++ });
  t.after(() => made.dispose());
  const run = request => routes.get(TOOLBAR_COMMAND)(request);
  answer = 'source:c';
  assert.deepEqual(await run({ resource: 'file:///d:/work/cte.sql', at: { x: 808, y: 113 } }), { state: 'attached' });
  assert.deepEqual(asked[0], ['rocketbrain.desktop.newListPopup', { title: 'Data Sources', width: 160, at: { x: 808, y: 113 },
    rows: [{ id: 'source:b', label: 'second.sqlite', icon: 'database' }, { id: 'source:c', label: 'maria', icon: 'database' }, { id: 'source:a', label: 'observe.sqlite', icon: 'database' }] }],
    'a Generic SQL file: every data source in one list');
  assert.deepEqual(attached, [['/d:/work/cte.sql', { id: 'c', name: 'maria' }]]);
  assert.equal(refreshed, 1);
  answer = 'source:a';
  await run({ resource: 'file:///d:/work/notes.sql', at: { x: 808, y: 113 } });
  assert.deepEqual(asked[1][1].rows.map(row => `${row.separator ? '| ' : ''}${row.label}${row.rows ? ` › ${row.rows.map(inner => inner.label).join(', ')}` : ''}`),
    ['maria', '| All › second.sqlite, maria, observe.sqlite'], 'a MySQL file: the MariaDB data source, then All under a line');
  assert.deepEqual(attached[1], ['/d:/work/notes.sql', { id: 'a', name: 'observe.sqlite' }]);
  answer = undefined;
  assert.equal(await run({ resource: 'file:///d:/work/cte.sql' }), undefined, 'Escape attaches nothing');
  assert.equal(attached.length, 2);
  await run({ resource: 'file:///d:/elsewhere/cte.sql' });
  await run({ resource: 'file:///d:/work/notes.txt' });
  mode = 'intellij';
  await run({ resource: 'file:///d:/work/cte.sql' });
  assert.deepEqual(errors.map(error => error.replace(/:.*/su, '')), ['Data Sources', 'Data Sources', 'Data Sources']);
  assert.match(errors[0], /SQL file of the project/u);
  assert.match(errors[2], /DataGrip mode/u);
  assert.equal(asked.length, 3);
});
