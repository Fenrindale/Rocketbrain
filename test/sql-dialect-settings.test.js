'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { registerSqlDialects, TOOLBAR_KEY, BANNER_KEY, DIALOG, TOOLBAR_DIALECT } = require('../src/db/sql-dialects-vscode');
const { SQL_DIALECTS } = require('../src/db/sql-dialect-mappings');

const command = 'rocketbrain.db.sqlDialects.settings';
const globalKey = 'rocketbrain.sql.globalDialect';
const xml = (...lines) => ['<?xml version="1.0" encoding="UTF-8"?>', '<project version="4">', '  <component name="SqlDialectMappings">',
  ...lines.map(([name, id]) => `    <file url="${name ? 'file://$PROJECT_DIR$/' + name : 'PROJECT'}" dialect="${id}" />`), '  </component>', '</project>', ''].join('\n');
function project(t, content) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-dialect-settings-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = name => path.join(root, name), mapping = file('.idea/sqldialects.xml');
  fs.mkdirSync(file('queries'));
  for (const name of ['top.sql', 'queries/one.sql', 'queries/two.sql', 'queries/a & b.sql']) fs.writeFileSync(file(name), 'select 1;\n');
  if (content !== undefined) { fs.mkdirSync(file('.idea')); fs.writeFileSync(mapping, content); }
  const uri = name => ({ fsPath: name, path: name.replaceAll('\\', '/'), scheme: 'file', toString: () => `file://${name}` });
  const folder = { uri: uri(root) }, handlers = new Map(), context = new Map(), state = { mode: 'datagrip' };
  const workspace = { isTrusted: true, workspaceFolders: [folder], getWorkspaceFolder: () => folder,
    getConfiguration: () => ({
      inspect: key => key === globalKey ? { globalValue: state.global, workspaceValue: 'Oracle' } : undefined,
      update: async (key, value, target) => {
        assert.equal(key, globalKey); assert.equal(target, 1);
        state.global = value;
        await state.updating?.();
      }
    }),
    onDidChangeConfiguration: fn => { state.notify = () => fn({ affectsConfiguration: key => key === globalKey }); return {}; },
    onDidChangeWorkspaceFolders: fn => { state.foldersChanged = fn; return {}; }
  };
  const vscode = { Uri: { file: uri }, ConfigurationTarget: { Global: 1 }, workspace,
    window: { visibleTextEditors: [{ document: { uri: uri(file('top.sql')) } }], showErrorMessage: message => { state.error = message; },
      showOpenDialog: options => { state.picker = options; return state.selected; } },
    commands: { registerCommand: (key, fn) => { handlers.set(key, fn); return {}; },
      executeCommand: async (key, arg, value) => {
        if (key === 'setContext') context.set(arg, value);
        if (key === 'rocketbrain.desktop.newListPopup') return state.pick?.(arg);
        if (key === 'rocketbrain.desktop.sqlDialectsDialog') { state.dialog = arg; return state.answer?.(arg); }
      } }
  };
  const api = registerSqlDialects(vscode, { getMode: () => state.mode });
  t.after(() => api.dispose());
  const run = request => handlers.get(command)(request);
  return { file, mapping, workspace, state, root, context, api, uri, run, read: () => run({ action: 'read' }),
    choose: (draft, name) => run({ action: 'path', token: draft.token, name }),
    save: (draft, edits) => run({ action: 'apply', ...draft, ...edits }),
    dialect: name => api.dialectIdFor(uri(file(name))), dialog: name => handlers.get(DIALOG)(uri(file(name))),
    toolbar: name => handlers.get(TOOLBAR_DIALECT)({ resource: uri(file(name)) }) };
}

test('SQL Dialects reads a folder, a file and PROJECT, then refreshes editors and the inspection banner', async t => {
  const h = project(t, xml(['queries', 'SQLite'], ['queries/two.sql', 'MySQL'], ['', 'H2']));
  await h.api.reload();
  const initial = await h.read();
  assert.deepEqual(initial.dialects, SQL_DIALECTS.map(d => d.name));
  assert.equal(initial.project, 'H2'); assert.equal(initial.global, '<None>');
  assert.deepEqual(initial.rows.map(r => [r.name, r.dialect]), [['queries', 'SQLite'], ['queries/two.sql', 'MySQL']]);
  assert.equal(h.dialect('queries/one.sql'), 'SQLite'); assert.equal(h.dialect('queries/two.sql'), 'MySQL');
  const row = await h.choose(initial, 'queries/a & b.sql');
  const next = await h.save(initial, { global: 'PostgreSQL', project: '<None>', rows: [{ ...row, dialect: 'Generic SQL' }, initial.rows[0]] });
  assert.equal(h.state.global, 'PostgreSQL');
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), xml(['queries', 'SQLite'], ['queries/a &amp; b.sql', 'GenericSQL']));
  assert.equal(h.dialect('queries/two.sql'), 'SQLite'); assert.equal(h.dialect('queries/a & b.sql'), 'GenericSQL');
  assert.equal(h.dialect('top.sql'), 'PostgreSQL');
  assert.equal(h.api.dialectOf(h.uri(h.file('top.sql'))), undefined);
  assert.deepEqual(Object.values(h.context.get(TOOLBAR_KEY)), ['PostgreSQL']);
  const saved = await h.save(next, { rows: [], project: 'Microsoft SQL Server' });
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), xml(['', 'TSQL']));
  assert.equal(h.dialect('top.sql'), 'TSQL');
  await h.save(saved, { global: '<None>', project: '<None>' });
  assert.equal(fs.existsSync(h.mapping), false); assert.equal(h.state.global, undefined);
  assert.equal(h.dialect('top.sql'), undefined); assert.equal(h.context.get(BANNER_KEY).length, 1);
});

test('an application change invalidates SQL analysis even without a mapping file', async t => {
  const h = project(t);
  await h.api.reload(); let changed = 0;
  h.api.onDidChange(() => changed++);
  h.state.global = 'SQLite'; await h.state.notify();
  assert.equal(changed, 1); assert.equal(h.dialect('top.sql'), 'SQLite');
  assert.equal(h.dialect('notes.txt'), undefined);
  assert.equal(fs.existsSync(h.file('.idea')), false);
  h.state.global = 'made up'; await h.state.notify();
  assert.equal(h.dialect('top.sql'), undefined);
});

test('Select Path accepts existing project targets only, detects replacements and rejects unreviewed additions', async t => {
  const h = project(t), initial = await h.read();
  for (const name of ['../missing.sql', 'queries/../top.sql', '.idea', 'a:b', 'missing.sql', 'queries//one.sql', 'queries/one.sql/', '']) {
    await assert.rejects(h.choose(initial, name));
  }
  await assert.rejects(h.save(initial, { rows: [{ name: 'top.sql', dialect: 'SQLite' }] }));
  const picked = await h.choose(initial, 'queries');
  assert.equal(picked.name, 'queries');
  await assert.rejects(h.save(initial, { rows: [{ ...picked, dialect: 'invalid' }] }));
  const row = { ...picked, dialect: 'MySQL' };
  await assert.rejects(h.save(initial, { rows: [row, row] }));
  fs.renameSync(h.file('queries'), h.file('old')); fs.mkdirSync(h.file('queries'));
  await assert.rejects(h.save(initial, { rows: [row] }), /changed/i);
  assert.equal(fs.existsSync(h.mapping), false);
});

test('edits fail closed for changed settings, unsaved XML, invalid scope or loss of trust', async t => {
  const h = project(t, xml(['top.sql', 'SQLite'])), old = await h.read();
  h.state.global = 'H2'; await assert.rejects(h.save(old, { rows: [] }), /changed/i); h.state.global = undefined;
  h.workspace.textDocuments = [{ uri: h.uri(h.mapping), isDirty: true }];
  await assert.rejects(h.save(old, { rows: [] })); h.workspace.textDocuments = [];
  const newer = xml(['top.sql', 'MySQL']); fs.writeFileSync(h.mapping, newer);
  await assert.rejects(h.save(old, { rows: [] }), /changed/i);
  const fresh = await h.read();
  h.workspace.isTrusted = false; await assert.rejects(h.save(fresh, { rows: [] })); await assert.rejects(h.read());
  h.workspace.isTrusted = true; h.workspace.workspaceFolders.push(h.workspace.workspaceFolders[0]); await assert.rejects(h.read());
  h.workspace.workspaceFolders.pop(); h.state.mode = 'java'; await assert.rejects(h.read());
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), newer);
});

test('a project changed during the global write keeps its own data and the original global choice', async t => {
  const h = project(t, xml(['top.sql', 'MySQL'])), start = await h.read(), next = xml(['top.sql', 'SQLite']);
  h.state.updating = () => { h.state.updating = undefined; fs.writeFileSync(h.mapping, next); };
  await assert.rejects(h.save(start, { project: 'H2', global: 'PostgreSQL' }), /changed/i);
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), next); assert.equal(h.state.global, undefined);
});

test('a rejected settings write and a concurrent global edit leave project XML unchanged', async t => {
  const original = xml(['queries', 'MySQL']), h = project(t, original), draft = await h.read();
  h.state.updating = () => { h.state.updating = undefined; throw new Error('Global settings changed'); };
  await assert.rejects(h.save(draft, { rows: [], global: 'SQLite' }));
  assert.equal(h.state.global, undefined); assert.equal(fs.readFileSync(h.mapping, 'utf8'), original);
  h.state.updating = () => { h.state.global = 'H2'; };
  await assert.rejects(h.save(draft, { rows: [], global: 'SQLite' }));
  assert.equal(h.state.global, 'H2'); assert.equal(fs.readFileSync(h.mapping, 'utf8'), original);
});

test('the file toolbar pins both the project and the target before opening the list', async t => {
  const h = project(t, xml(['queries', 'SQLite'], ['', 'PostgreSQL']));
  await h.api.reload();
  h.state.pick = () => 'MySQL';
  assert.equal(await h.toolbar('queries/one.sql'), 'MySQL');
  const written = xml(['queries', 'SQLite'], ['queries/one.sql', 'MySQL'], ['', 'PostgreSQL']);
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), written);
  h.state.pick = () => {
    fs.renameSync(h.file('top.sql'), h.file('old.sql')); fs.writeFileSync(h.file('top.sql'), 'select 2;');
    return 'SQLite';
  };
  assert.equal(await h.toolbar('top.sql'), undefined); assert.match(h.state.error, /changed/i);
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), written);
  const newer = xml(['', 'H2']);
  h.state.pick = () => { fs.writeFileSync(h.mapping, newer); return 'Oracle'; };
  assert.equal(await h.toolbar('top.sql'), undefined); assert.equal(fs.readFileSync(h.mapping, 'utf8'), newer);
  const draft = await h.read(); await h.state.foldersChanged();
  await assert.rejects(h.save(draft, { project: 'SQLite' }), /changed/i);
});

test('removing a mapping checks for path replacement, but a path already missing can be cleared', async t => {
  const before = xml(['top.sql', 'MySQL'], ['missing.sql', 'H2']), h = project(t, before);
  const draft = await h.read();
  fs.renameSync(h.file('top.sql'), h.file('original.sql')); fs.mkdirSync(h.file('top.sql'));
  await assert.rejects(h.save(draft, { rows: [] }), /changed/i);
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), before);
  const next = await h.read();
  await h.save(next, { rows: next.rows.filter(row => row.name !== 'missing.sql') });
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), xml(['top.sql', 'MySQL']));
});

test('unknown, ambiguous and oversized mappings are left alone; unrelated project components and CRLF survive', async t => {
  for (const input of [xml(['top.sql', 'Unknown']), xml(['../two.sql', 'H2']), xml(['top.sql', 'H2'], ['top.sql', 'SQLite']),
    xml(['', 'MySQL'], ['', 'H2']), xml().replace('</component>', '<other/>\n  </component>'), 'not XML', 'x'.repeat(1048577)]) {
    const h = project(t, input);
    await assert.rejects(h.read()); assert.equal(fs.readFileSync(h.mapping, 'utf8'), input);
  }
  const other = '  <component name="Other" />\r\n';
  const h = project(t, xml(['top.sql', 'SQLite']).replace(/\n/g, '\r\n').replace('</project>', other + '</project>'));
  const draft = await h.read(); await h.save(draft, { rows: [] });
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), `<?xml version="1.0" encoding="UTF-8"?>\r\n<project version="4">\r\n${other}</project>\r\n`);
});

test('a linked project settings directory or selected folder cannot redirect the save', async t => {
  const h = project(t), out = project(t, xml(['', 'H2']));
  const link = name => fs.symlinkSync(out.file('.idea'), h.file(name), process.platform === 'win32' ? 'junction' : 'dir');
  const draft = await h.read();
  link('other'); await assert.rejects(h.choose(draft, 'other'));
  link('.idea'); await assert.rejects(h.save(draft, { project: 'MySQL' })); await assert.rejects(h.read());
  assert.equal(fs.readFileSync(out.mapping, 'utf8'), xml(['', 'H2']));
});

test('dialog displays inherited choices and an untouched temporary row creates no explicit override', async t => {
  const h = project(t, xml(['queries', 'SQLite'], ['', 'H2']));
  h.state.global = 'MySQL'; await h.api.reload();
  h.state.answer = () => [];
  await h.dialog('queries/one.sql');
  assert.equal(h.state.dialog.global, 'MySQL'); assert.equal(h.state.dialog.project, 'H2');
  assert.equal(h.state.dialog.rows[0].dialect, 'SQLite');
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), xml(['queries', 'SQLite'], ['', 'H2']));
});

test('the banner returns a single reviewed draft and cannot save against an externally edited XML file', async t => {
  const h = project(t);
  await h.api.reload();
  h.state.answer = ({ draft }) => {
    assert.equal(draft.rows[0].temporary, true);
    return { token: draft.token, global: 'SQLite', project: '<None>', rows: [] };
  };
  assert.equal(await h.dialog('top.sql'), true);
  assert.equal(h.dialect('top.sql'), 'SQLite'); assert.ok(!fs.existsSync(h.mapping));
  const newer = xml(['', 'Oracle']);
  h.state.answer = ({ draft }) => {
    fs.mkdirSync(h.file('.idea')); fs.writeFileSync(h.mapping, newer);
    return { ...draft, rows: [{ name: 'top.sql', dialect: 'MySQL' }] };
  };
  assert.equal(await h.dialog('top.sql'), undefined);
  assert.match(h.state.error, /changed/i);
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), newer);
});

test('a new file with just PROJECT is created, fresh generations reject old tokens and the last row removes only the dialect file', async t => {
  const h = project(t), first = await h.read();
  const saved = await h.save(first, { project: 'MySQL' });
  assert.deepEqual(fs.readdirSync(h.file('.idea')), ['sqldialects.xml']);
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), xml(['', 'MySQL']));
  await assert.rejects(h.save(first, { project: 'SQLite' }), /changed/i);
  const next = await h.save(saved, { project: '<None>' });
  assert.deepEqual(fs.readdirSync(h.file('.idea')), []);
  await h.run({ action: 'close', token: next.token });
  await assert.rejects(h.choose(next, 'top.sql'));
});

test('native file and folder selection do not accept other projects, remote paths or stale replies', async t => {
  const h = project(t), draft = await h.read(), other = project(t);
  const browse = kind => h.run({ action: 'path', token: draft.token, browse: kind });
  assert.equal(await browse('file'), undefined);
  assert.equal(h.state.picker.canSelectFiles, true); assert.equal(h.state.picker.canSelectFolders, false);
  h.state.selected = [h.uri(h.file('queries'))];
  assert.deepEqual(await browse('folder'), { name: 'queries' });
  assert.equal(h.state.picker.canSelectFiles, false); assert.equal(h.state.picker.canSelectFolders, true);
  h.state.selected = [{ ...h.uri(h.file('top.sql')), authority: 'remote' }]; await assert.rejects(browse('file'));
  h.state.selected = [h.uri(other.file('top.sql'))]; await assert.rejects(browse('file'));
  let resolve;
  h.state.selected = new Promise(done => { resolve = done; });
  const flight = browse('file');
  await h.run({ action: 'close', token: draft.token }); resolve([h.uri(h.file('top.sql'))]);
  await assert.rejects(flight);
});

test('the application setting accepts the same dialect IDs as the editor', () => {
  const config = require('../package.json').contributes.configuration;
  const spec = [config].flat().find(group => group.properties[globalKey]).properties[globalKey];
  assert.deepEqual(spec.enum, ['', ...SQL_DIALECTS.map(item => item.id)]);
  assert.equal(spec.scope, 'application'); assert.equal(spec.default, '');
});

test('the actual Settings command keeps changes pending across Apply, then Cancel discards the next changes', async t => {
  const { createWorkbench } = require('./support/desktop-workbench-harness');
  const h = project(t, xml(['queries', 'H2'], ['top.sql', 'SQLite']));
  await h.api.reload();
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const writes = [], requests = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: { [command]: async request => {
    if (request.action === 'apply') writes.push(request);
    const answer = h.run(request); requests.push(answer); return answer;
  } } });
  const settle = async () => { await flush(); await Promise.all(requests); await flush(); };
  const walk = el => el.children.flatMap(child => [child, ...walk(child)]);
  const all = () => walk(workbench.root.querySelector('.rb-settings-backdrop'));
  const tool = name => all().find(el => el.tag === 'button' && (el.textContent === name || el.getAttribute('aria-label') === name));
  const select = name => all().find(el => el.tag === 'select' && el.getAttribute('aria-label') === name);
  const choose = (name, dialect) => { const box = select(name); box.value = dialect; box.listeners.get('change')(); };
  const open = async () => { await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-sql-dialects' }); await settle(); };
  await open();
  assert.equal(select('Global SQL Dialect:').children.length, 36);
  assert.equal(select('SQL Dialect: queries').value, 'H2');
  assert.equal(tool('Add').disabled, false); assert.equal(tool('Remove').disabled, true);
  assert.equal(tool('Apply').disabled, true);
  choose('Project SQL Dialect:', 'PostgreSQL'); choose('Global SQL Dialect:', 'MySQL');
  assert.equal(tool('Apply').disabled, false); assert.equal(writes.length, 0);
  assert.equal(h.state.global, undefined); assert.equal(h.dialect('top.sql'), 'SQLite');
  tool('Apply').click(); await settle();
  assert.equal(writes.length, 1); assert.equal(h.state.global, 'MySQL');
  assert.equal(tool('Apply').disabled, true);
  const written = xml(['queries', 'H2'], ['top.sql', 'SQLite'], ['', 'PostgreSQL']);
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), written);
  choose('SQL Dialect: queries', 'Oracle');
  assert.equal(tool('Apply').disabled, false);
  tool('Cancel').click(); await settle(); await open();
  assert.equal(select('SQL Dialect: queries').value, 'H2');
  assert.equal(select('Project SQL Dialect:').value, 'PostgreSQL');
  const line = () => all().find(el => el.className.split(' ').includes('rb-dbmisc-row'));
  line().listeners.get('click')({ target: line().children[0] });
  assert.equal(tool('Edit').disabled, false);
  tool('Remove').click();
  assert.equal(select('SQL Dialect: queries'), undefined);
  tool('OK').click(); await settle();
  assert.equal(writes.length, 2);
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), xml(['top.sql', 'SQLite'], ['', 'PostgreSQL']));
});

test('the smaller SQL Dialects window shares path selection, Alt+Insert, Alt+Delete and recursive overrides', async t => {
  const { browserRuntime } = require('./helpers/browser-runtime'), runtime = browserRuntime();
  if (runtime.skip) return t.skip(runtime.skip);
  const { buildSync } = require('esbuild'), dir = path.join(__dirname, '../desktop/workbench');
  const script = buildSync({ stdin: { contents: "export * from './rocketbrainEditorBanner';", resolveDir: dir, loader: 'ts' },
    format: 'iife', globalName: 'banner', write: false, bundle: true }).outputFiles[0].text;
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1100, height: 790 } });
  tab.setDefaultTimeout(4500);
  const errors = []; tab.on('pageerror', error => errors.push(error.message));
  await tab.setContent(`<style>body{margin:0;font:13px "Segoe UI"}${fs.readFileSync(path.join(dir, 'rocketbrainWorkbench.css'), 'utf8')}</style>
    <div class="monaco-workbench rb-workbench" style="height:790px"></div>`);
  await tab.addScriptTag({ content: script });
  const h = project(t, xml(['queries', 'SQLite'], ['queries/two.sql', 'MySQL'], ['', 'H2']));
  const draft = await h.read();
  await tab.exposeFunction('pathRequest', (id, message) => { assert.equal(id, command); return h.run(message); });
  await tab.evaluate(data => {
    const host = { root: document.querySelector('.monaco-workbench'), closeDialog: undefined };
    window.answer = banner.showSqlDialectsDialog(host, { rows: [], dialects: data.dialects, draft: data }, window.pathRequest);
  }, draft);
  const button = name => tab.getByRole('button', { name, exact: true }), field = name => tab.getByLabel(name, { exact: true });
  const table = tab.getByRole('table', { name: 'SQL Dialects' });
  await table.waitFor();
  assert.equal(await table.evaluate(t => document.activeElement === t), true);
  await table.press('Alt+Insert');
  const picker = tab.getByRole('dialog', { name: 'Select Path' });
  await picker.getByLabel('Path', { exact: true }).fill('queries\\one.sql');
  await picker.getByRole('button', { name: 'OK', exact: true }).click();
  await picker.waitFor({ state: 'hidden' });
  assert.equal(await field('SQL Dialect: queries/one.sql').inputValue(), 'SQLite');
  await button('Edit').click();
  await picker.getByLabel('Path', { exact: true }).fill('queries/a & b.sql');
  await picker.getByRole('button', { name: 'OK', exact: true }).click();
  await picker.waitFor({ state: 'hidden' });
  assert.equal(await field('SQL Dialect: queries/a & b.sql').inputValue(), 'SQLite');
  await table.press('Alt+Delete');
  assert.equal(await field('SQL Dialect: queries/a & b.sql').count(), 0);
  for (const [label, value, child] of [['Cancel', 'SQLite', true], ['Do Not Override', 'PostgreSQL', true], ['Override', 'H2', false]]) {
    await field('SQL Dialect: queries').selectOption(value === 'H2' ? 'H2' : 'PostgreSQL');
    const prompt = tab.getByRole('alertdialog', { name: 'SQL Dialects' });
    await prompt.getByRole('button', { name: label, exact: true }).click();
    await prompt.waitFor({ state: 'hidden' });
    assert.equal(await field('SQL Dialect: queries').inputValue(), value);
    assert.equal(await field('SQL Dialect: queries/two.sql').count(), Number(child));
  }
  await field('Project SQL Dialect:').selectOption('<None>');
  await button('OK').click();
  const result = await tab.evaluate(() => window.answer);
  assert.deepEqual(result.rows, [{ name: 'queries', dialect: 'H2' }]);
  await h.save(draft, result);
  assert.equal(fs.readFileSync(h.mapping, 'utf8'), xml(['queries', 'H2']));
  assert.deepEqual(errors, []);
});
