'use strict';

// The banner "SQL dialect is not configured." above an SQL file of a DataGrip mode project with neither a dialect nor a data source,
// its SQL Dialects dialog and the list behind its gear (docs/desktop-04130-sql-dialect-banner.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { browserRuntime } = require('./helpers/browser-runtime');
const { registerSqlDialects, shownPath, DIALOG, BANNER_KEY } = require('../src/db/sql-dialects-vscode');
const runtime = browserRuntime(), browserOnly = { skip: runtime.skip || false };

const listen = () => ({ dispose() {} });
function editorIn(workbench, file) {
  const container = workbench.root.ownerDocument.createElement('div'), view = workbench.root.ownerDocument.createElement('div');
  view.className = 'monaco-editor'; container.append(view);
  let size = { width: 800, height: 600 };
  const uri = { scheme: 'file', path: file, toString: () => `file://${file}` };
  const editor = { getModel: () => ({ uri, getLanguageId: () => 'sql' }), onDidChangeModelLanguage: listen, onDidChangeModelContent: listen, onMouseDown: listen,
    getContainerDomNode: () => container, getLayoutInfo: () => size, layout(dimension) { if (dimension) size = dimension; }, focus() {},
    onDidChangeModel: listen, onDidDispose: listen };
  return { editor, container, size: () => size };
}
const bannerOf = item => item.container.children.find(child => child.className.split(' ').includes('rb-editor-banner'));

test('a DataGrip mode SQL file the extension names gets the banner with its two links and the gear; Cancel keeps it away', async () => {
  const controls = [], calls = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { visibleTextEditorControls: controls, externalCommands: { [DIALOG]: (...args) => { calls.push(args); } } });
  await flush();
  const cte = editorIn(workbench, '/D:/work/cte.sql'), notes = editorIn(workbench, '/D:/work/notes.sql');
  controls.push(cte.editor, notes.editor);
  workbench.updateContext(BANNER_KEY, ['/d:/work/cte.sql']);
  const banner = bannerOf(cte);
  assert.ok(banner, 'the file without a dialect and a data source has the banner');
  assert.equal(bannerOf(notes), undefined, 'a file with a dialect has none');
  assert.equal(banner.attributes.get('data-state'), 'dialect');
  assert.deepEqual(banner.children.map(child => child.textContent || child.className),
    ['codicon codicon-warning rb-editor-banner-icon', 'SQL dialect is not configured.', 'Change dialect to…', 'Cancel', 'rb-editor-banner-gear codicon codicon-gear']);
  assert.deepEqual({ ...cte.size() }, { width: 800, height: 568 }, 'the editor makes room for it');
  banner.children[2].click();
  await flush(); await flush();
  assert.deepEqual(calls, [['file:///D:/work/cte.sql']], 'Change dialect to… opens SQL Dialects for the file');
  bannerOf(cte).children[3].click();
  await flush();
  assert.equal(bannerOf(cte), undefined, 'Cancel takes the banner away');
  assert.deepEqual({ ...cte.size() }, { width: 800, height: 600 });
  workbench.updateContext(BANNER_KEY, ['/d:/work/cte.sql', '/d:/work/notes.sql']);
  assert.equal(bannerOf(cte), undefined, 'and it stays away while the window is open');
  assert.ok(bannerOf(notes), 'another file still gets it');
  workbench.dispose();
});

test('IntelliJ IDEA mode shows no SQL dialect banner', async () => {
  const controls = [];
  const workbench = createWorkbench('intellij', false, 1, [], { visibleTextEditorControls: controls });
  await flush();
  const cte = editorIn(workbench, '/D:/work/cte.sql');
  controls.push(cte.editor);
  workbench.updateContext(BANNER_KEY, ['/d:/work/cte.sql']);
  assert.equal(bannerOf(cte), undefined);
  workbench.dispose();
});

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const colors = { foreground: '#dfe1e5', 'menu-background': '#2b2d30', 'panel-border': '#43454a', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5',
  descriptionForeground: '#868a91', disabledForeground: '#6f737a', 'editor-background': '#1e1f22', 'button-background': '#3574f0', 'button-foreground': '#fff', 'textLink-foreground': '#548af7',
  'editorWarning-foreground': '#f2c55c', 'dropdown-background': '#2b2d30', 'dropdown-border': '#4e5157' };

async function page(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const script = buildSync({ stdin: { contents: "export * from './rocketbrainEditorBanner';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await tab.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;font:13px "Segoe UI"}${css}</style>
    <div class="monaco-workbench rb-workbench" style="position:relative;height:700px"><div class="editor" tabindex="0" style="position:absolute;left:100px;top:40px;width:460px;height:300px"></div></div>`);
  await tab.addScriptTag({ content: script });
  await tab.evaluate(() => {
    const root = document.querySelector('.monaco-workbench');
    window.host = { root, closeDialog: undefined, element: (tag, name) => { const item = document.createElement(tag); item.className = name; return item; },
      menu() {}, pickFile: async () => undefined, pickFolder: async () => undefined };
    window.results = [];
  });
  return tab;
}

test('the banner puts the links after the text and the gear at the right end; the gear lists the options of the inspection', browserOnly, async t => {
  const tab = await page(t);
  const places = await tab.evaluate(() => {
    const clicks = [];
    const banner = made.createEditorBanner(host, made.sqlDialectBanner, (_, index) => clicks.push(index));
    document.querySelector('.editor').append(banner);
    const box = node => { const rect = node.getBoundingClientRect(); return { left: Math.round(rect.left), right: Math.round(rect.right) }; };
    const [, text, change, cancel, gear] = banner.children;
    change.click(); cancel.click(); gear.click();
    return { text: box(text), change: box(change), cancel: box(cancel), gear: box(gear), banner: box(banner), clicks, label: gear.getAttribute('aria-label') };
  });
  assert.deepEqual(places.clicks, [0, 1, -1]);
  assert.ok(places.text.right <= places.change.left && places.change.right <= places.cancel.left && places.cancel.right <= places.gear.left, JSON.stringify(places));
  assert.ok(places.banner.right - places.gear.right <= 20, 'the gear stands at the right end');
  assert.equal(places.label, 'Options');
  await tab.evaluate(() => { void made.showBannerOptions(host, made.sqlDialectOptionRows, { right: 540, y: 80 }).then(row => results.push(row?.act ?? 'closed')); });
  const list = await tab.evaluate(() => {
    const popup = document.querySelector('.rb-banner-options'), rect = popup.getBoundingClientRect();
    return { rows: [...popup.querySelectorAll('[role=option]')].map(row => `${row.textContent}${row.getAttribute('aria-disabled') === 'true' ? ' (off)' : ''}${row.getAttribute('aria-selected') === 'true' ? ' *' : ''}`),
      right: Math.round(rect.right), top: Math.round(rect.top), focused: document.activeElement === popup };
  });
  assert.deepEqual(list.rows, ['Edit inspection profile setting *', 'Run inspection on…', 'Disable highlighting, keep fix', 'Disable inspection', 'Suppress for file', 'Suppress for statement (off)']);
  assert.equal(list.right, 540); assert.equal(list.top, 80); assert.equal(list.focused, true);
  await tab.keyboard.press('ArrowUp'); await tab.keyboard.press('Enter'); await tab.locator('.rb-banner-option', { hasText: 'statement' }).click({ force: true });
  assert.equal(await tab.evaluate(() => document.querySelector('.rb-banner-options [aria-selected=true]').textContent), 'Suppress for statement');
  assert.deepEqual(await tab.evaluate(() => results), [], 'neither Enter nor a click does anything on a row that is off');
  await tab.keyboard.press('Escape');
  assert.deepEqual(await tab.evaluate(() => [results, !!document.querySelector('.rb-banner-options')]), [['closed'], false]);
  const again = () => tab.evaluate(() => { void made.showBannerOptions(host, made.sqlDialectOptionRows, { right: 540, y: 80 }).then(row => results.push(row?.act ?? 'closed')); });
  await again(); await tab.keyboard.press('ArrowDown'); await tab.keyboard.press('Enter'); await again(); await tab.locator('.rb-banner-option', { hasText: 'Disable inspection' }).click();
  assert.deepEqual(await tab.evaluate(() => [results, !!document.querySelector('.rb-banner-options')]), [['closed', 'run', 'disable'], false]);
  assert.deepEqual(await tab.evaluate(async () => { const ran = [], isAway = await made.runSqlDialectOption('settings', 'file:///w/cte.sql', async (...args) => { ran.push(args); }); return [isAway, ran]; }), [true, [['rocketbrain.desktop.settingsDialog', { page: 'Editor > Inspections', inspection: 'SqlDialectInspection' }]]]);
});

test('a row behind the gear is about the file of the banner, and the editor has the focus unless a window came', async () => {
  const controls = [], calls = [], keep = (id, answer) => [id, (...args) => { calls.push([id, ...args]); return answer; }];
  const workbench = createWorkbench('datagrip', false, 1, [], { visibleTextEditorControls: controls, externalCommands: Object.fromEntries([keep('rocketbrain.java.inspections.live'), keep('rocketbrain.java.runInspection')]) });
  await flush(); const cte = editorIn(workbench, '/D:/work/cte.sql'); let focused = 0; cte.editor.focus = () => { focused++; }; controls.push(cte.editor); workbench.updateContext(BANNER_KEY, ['/d:/work/cte.sql']);
  const choose = async label => { calls.length = focused = 0; bannerOf(cte).children[4].click(); await flush(); const list = workbench.root.querySelector('.rb-banner-options'), row = list.children.find(item => item.children[1].textContent === label); row.click(); for (let turn = 0; turn < 5; turn++) await flush(); return JSON.parse(JSON.stringify(calls)); };
  const live = 'rocketbrain.java.inspections.live', uri = 'file:///D:/work/cte.sql', id = 'SqlDialectInspection';
  assert.deepEqual(await choose('Disable highlighting, keep fix'), [[live, { do: 'quiet', uri, id }]]); assert.equal(focused, 2); assert.deepEqual(await choose('Disable inspection'), [[live, { do: 'disable', uri, id }]]); assert.deepEqual(await choose('Suppress for file'), [[live, { do: 'suppress', uri, id, start: 0, where: 'file' }]]);
  assert.deepEqual(await choose('Run inspection on…'), [['rocketbrain.java.runInspection', { inspection: id }]]); assert.equal(focused, 1, 'not again after the window came');
  workbench.dispose();
});

test('SQL Dialects shows the two dialects at <None> off, the rows, and gives back only the rows whose dialect was picked again', browserOnly, async t => {
  const tab = await page(t);
  const dialects = ['Generic SQL', 'MySQL', 'PostgreSQL', 'SQLite'];
  const rows = [{ key: 'file:///w/cte.sql', path: '...\\cte.sql', dialect: 'Generic SQL' }, { key: 'file:///w/notes.sql', path: '...\\notes.sql', dialect: 'MySQL' }];
  assert.equal(await tab.evaluate(([rows, dialects]) => made.validSqlDialects({ rows, dialects }), [rows, dialects]), true);
  assert.equal(await tab.evaluate(([rows]) => made.validSqlDialects({ rows, dialects: ['MySQL'] }), [rows]), false, 'a row names a dialect of the list');
  assert.equal(await tab.evaluate(([rows, dialects]) => made.validSqlDialects({ rows: [rows[0], rows[0]], dialects }), [rows, dialects]), false, 'a file once');
  const run = () => tab.evaluate(([rows, dialects]) => { void made.showSqlDialectsDialog(host, { rows, dialects }).then(answer => results.push(answer ?? null)); }, [rows, dialects]);
  await run();
  const shown = await tab.evaluate(() => {
    const dialog = document.querySelector('.rb-dialog');
    return { title: dialog.querySelector('.rb-dialog-title').textContent, width: Math.round(dialog.getBoundingClientRect().width),
      combos: [...dialog.querySelectorAll('.rb-sqld-line')].map(line => `${line.querySelector('.rb-sqld-label').textContent} ${line.querySelector('.rb-sqld-combo').textContent}${line.querySelector('.rb-sqld-combo').disabled ? ' (off)' : ''}`),
      tools: [...dialog.querySelectorAll('.rb-sqld-tools button')].map(button => `${button.getAttribute('aria-label')}${button.disabled ? ' (off)' : ''}`),
      head: [...dialog.querySelectorAll('.rb-sqld-head .rb-sqld-cell')].map(cell => cell.textContent),
      rows: [...dialog.querySelectorAll('.rb-sqld-rows .rb-sqld-row')].map(row => [...row.children].map(cell => cell.textContent).join(' | ')),
      buttons: [...dialog.querySelectorAll('.rb-dialog-actions button')].map(button => `${button.textContent}${button.disabled ? ' (off)' : ''}`),
      comment: !!dialog.querySelector('.rb-sqld-comment').textContent, focused: document.activeElement === dialog.querySelector('.rb-sqld-table') };
  });
  assert.deepEqual(shown, { title: 'SQL Dialects', width: 468, combos: ['Global SQL Dialect: <None> (off)', 'Project SQL Dialect: <None> (off)'],
    tools: ['Add (off)', 'Remove (off)', 'Edit (off)'], head: ['Path', 'SQL Dialect'], rows: ['...\\cte.sql | Generic SQL', '...\\notes.sql | MySQL'],
    buttons: ['? (off)', 'OK', 'Cancel'], comment: true, focused: true });
  // Down selects the first row; Space opens the list of the dialects under its dialect, with that one chosen.
  await tab.keyboard.press('ArrowDown');
  assert.equal(await tab.evaluate(() => document.querySelector('.rb-sqld-tools button[aria-label=Edit]').disabled), false);
  await tab.keyboard.press(' ');
  const pick = await tab.evaluate(() => {
    const popup = document.querySelector('.rb-sqld-pick'), cell = document.querySelector('.rb-sqld-rows .rb-sqld-dialect');
    return { chosen: popup.querySelector('[aria-selected=true]').textContent, under: Math.round(popup.getBoundingClientRect().top) === Math.round(cell.getBoundingClientRect().bottom),
      left: Math.round(popup.getBoundingClientRect().left) === Math.round(cell.getBoundingClientRect().left), focused: document.activeElement === popup };
  });
  assert.deepEqual(pick, { chosen: 'Generic SQL', under: true, left: true, focused: true });
  await tab.keyboard.press('Escape');
  assert.deepEqual(await tab.evaluate(() => [!!document.querySelector('.rb-sqld-pick'), !!document.querySelector('.rb-dialog'), results.length]), [false, true, 0], 'Escape closes the list only');
  await tab.keyboard.press(' '); await tab.keyboard.press('ArrowDown'); await tab.keyboard.press('ArrowDown'); await tab.keyboard.press('Enter');
  assert.equal(await tab.evaluate(() => document.querySelector('.rb-sqld-rows .rb-sqld-dialect').textContent), 'PostgreSQL');
  // The second row's dialect is picked again as it was, by a click on it.
  await tab.click('.rb-sqld-rows .rb-sqld-row:nth-child(2) .rb-sqld-path');
  await tab.click('.rb-sqld-rows .rb-sqld-row:nth-child(2) .rb-sqld-dialect');
  await tab.keyboard.press('Enter');
  await tab.click('.rb-dialog-primary');
  assert.deepEqual(await tab.evaluate(() => results), [[{ key: 'file:///w/cte.sql', dialect: 'PostgreSQL' }]]);
  await run();
  await tab.click('.rb-dialog-actions button:last-child');
  assert.deepEqual(await tab.evaluate(() => results.at(-1)), null, 'Cancel gives nothing back');
});

function host(t, { mode = 'datagrip', trusted = true, sources = [] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-dialect-banner-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'reports'));
  for (const name of ['cte.sql', 'notes.sql', 'attached.sql', 'notes.txt', path.join('reports', 'week.sql')]) fs.writeFileSync(path.join(root, name), 'select 1;\n');
  const contexts = [], errors = [], state = { answer: undefined, asked: [] }, handlers = new Map(), shown = [];
  class Uri { constructor(fsPath) { this.scheme = 'file'; this.fsPath = fsPath; this.path = `/${fsPath.replace(/\\/g, '/')}`.replace(/^\/\//, '/'); }
    static file(fsPath) { return new Uri(fsPath); } static parse(text) { return new Uri(decodeURIComponent(text.replace(/^file:\/\/\/?/u, '')).replace(/\//g, path.sep)); }
    toString() { return `file://${this.path}`; } }
  const folder = { uri: Uri.file(root) }, editors = [];
  const vscode = {
    Uri,
    workspace: { isTrusted: trusted, workspaceFolders: [folder], getWorkspaceFolder: uri => path.relative(root, uri.fsPath).startsWith('..') ? undefined : folder },
    window: { visibleTextEditors: editors, onDidChangeVisibleTextEditors: listener => { shown.push(listener); return { dispose() {} }; }, showErrorMessage: async message => { errors.push(message); } },
    commands: {
      registerCommand: (id, handler) => { handlers.set(id, handler); return { dispose() {} }; },
      executeCommand: async (id, ...args) => {
        if (id === 'setContext' && args[0] === BANNER_KEY) contexts.push(args[1]);
        if (id === 'rocketbrain.desktop.sqlDialectsDialog') { state.asked.push(args[0]); return state.answer; }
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
  return { root, uri, open, contexts, errors, state, dialects, sources, profileChanged: async () => { for (const listener of profileListeners) await listener(); await flush(); },
    dialog: target => handlers.get(DIALOG)(target), lower: name => uri(name).path.toLowerCase() };
}

test('the banner is asked for the open SQL files of the project with neither a dialect nor a data source', async t => {
  const h = host(t, { sources: ['attached.sql'] });
  fs.mkdirSync(path.join(h.root, '.idea'));
  fs.writeFileSync(path.join(h.root, '.idea', 'sqldialects.xml'), ['<?xml version="1.0" encoding="UTF-8"?>', '<project version="4">', '  <component name="SqlDialectMappings">',
    '    <file url="file://$PROJECT_DIR$/notes.sql" dialect="MySQL" />', '    <file url="file://$PROJECT_DIR$/reports" dialect="SQLite" />', '  </component>', '</project>', ''].join('\n'));
  await h.dialects.reload();
  await h.open('cte.sql', 'notes.sql', 'attached.sql', 'notes.txt', path.join('reports', 'week.sql'));
  assert.deepEqual(h.contexts.at(-1), [h.lower('cte.sql')], 'a dialect of the file or its folder, a data source and another kind of file keep it away');
  h.sources.push('cte.sql');
  await h.profileChanged();
  assert.deepEqual(h.contexts.at(-1), [], 'attaching a data source takes it away');
  fs.writeFileSync(path.join(h.root, '.idea', 'sqldialects.xml'), ['<?xml version="1.0" encoding="UTF-8"?>', '<project version="4">', '  <component name="SqlDialectMappings">',
    '    <file url="PROJECT" dialect="PostgreSQL" />', '  </component>', '</project>', ''].join('\n'));
  h.sources.splice(0);
  await h.dialects.reload();
  assert.deepEqual(h.contexts.at(-1), [], 'a dialect of the whole project holds for every file');
  assert.deepEqual(h.errors, []);
});

test('Change dialect to… opens SQL Dialects with the file first and writes the dialects picked there', async t => {
  const h = host(t);
  fs.mkdirSync(path.join(h.root, '.idea'));
  fs.writeFileSync(path.join(h.root, '.idea', 'sqldialects.xml'), ['<?xml version="1.0" encoding="UTF-8"?>', '<project version="4">', '  <component name="SqlDialectMappings">',
    '    <file url="file://$PROJECT_DIR$/reports/week.sql" dialect="SQLite" />', '    <file url="file://$PROJECT_DIR$/notes.sql" dialect="MySQL" />', '  </component>', '</project>', ''].join('\n'));
  await h.dialects.reload();
  await h.open('cte.sql');
  assert.deepEqual(h.contexts.at(-1), [h.lower('cte.sql')]);
  h.state.answer = [{ key: h.uri('cte.sql').toString(), dialect: 'PostgreSQL' }];
  assert.equal(await h.dialog(h.uri('cte.sql').toString()), 1);
  const asked = h.state.asked[0];
  assert.deepEqual(asked.rows, [{ key: h.uri('cte.sql').toString(), path: shownPath('cte.sql'), dialect: 'Generic SQL' },
    { key: h.uri('notes.sql').toString(), path: shownPath('notes.sql'), dialect: 'MySQL' }, { key: h.uri(path.join('reports', 'week.sql')).toString(), path: shownPath('reports/week.sql'), dialect: 'SQLite' }]);
  assert.equal(asked.dialects.length, 35); assert.ok(asked.dialects.includes('Generic SQL'));
  const written = fs.readFileSync(path.join(h.root, '.idea', 'sqldialects.xml'), 'utf8');
  assert.match(written, /<file url="file:\/\/\$PROJECT_DIR\$\/cte\.sql" dialect="PostgreSQL" \/>/u);
  assert.match(written, /notes\.sql" dialect="MySQL"/u);
  assert.deepEqual(h.contexts.at(-1), [], 'the file has a dialect now');
  // Nothing picked writes nothing.
  const before = fs.readFileSync(path.join(h.root, '.idea', 'sqldialects.xml'), 'utf8');
  h.state.answer = [];
  assert.equal(await h.dialog(h.uri('notes.sql').toString()), undefined);
  assert.equal(h.state.asked[1].rows[0].key, h.uri('cte.sql').toString(), 'a file with a dialect is not put first');
  assert.equal(fs.readFileSync(path.join(h.root, '.idea', 'sqldialects.xml'), 'utf8'), before);
  assert.deepEqual(h.errors, []);
});

test('SQL Dialects is refused outside DataGrip mode, in an untrusted folder and for a file that is not an SQL file of the project', async t => {
  const java = host(t, { mode: 'java' }), untrusted = host(t, { trusted: false }), h = host(t);
  await java.dialog(java.uri('cte.sql').toString());
  await untrusted.dialog(untrusted.uri('cte.sql').toString());
  await h.dialog(h.uri('notes.txt').toString());
  assert.match(java.errors[0], /^SQL Dialects: .*DataGrip mode/u);
  assert.match(untrusted.errors[0], /^SQL Dialects: Trust this workspace/u);
  assert.match(h.errors[0], /^SQL Dialects: Select an SQL file/u);
  for (const item of [java, untrusted, h]) assert.deepEqual(item.state.asked, []);
});
