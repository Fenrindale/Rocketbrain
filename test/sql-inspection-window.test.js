'use strict';

// Inspect Code… for SQL as Database mode asks for it (src/inspections/inspect-code.js): from a row of the Files window over the scopes of src/find-in-files-vscode.js to the results,
// without the Java engine, and what the results do to a problem. The windows themselves are in desktop-inspection-windows.test.js.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { registerFindInFiles } = require('../src/find-in-files-vscode');
const { COMMANDS, registerInspectCode } = require('../src/inspections/inspect-code');
const { workbenchBundle } = require('./helpers/code-oss-bundle');
const { sqlDesk, until } = require('./helpers/sql-desk');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const DIALECTS = '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n  <component name="SqlDialectMappings">\n    <file url="PROJECT" dialect="MySQL" />\n  </component>\n</project>';
const banner = async () => Function(`${await workbenchBundle("export { sqlDialectOptionRows, runSqlDialectOption } from './rocketbrainEditorBanner';")}; return made;`)();
const told = (report, name) => (report?.files.find(file => file.name === name)?.problems ?? []).map(item => `${item.line}:${item.column} ${item.id}`);
/** A project on the disk with a window of Database mode. files: what stands in it; outside: a console beside it; ask: what the window for the scope answers. */
async function desk(t, files, { outside = {}, dialects = DIALECTS, mode = 'datagrip', consoles } = {}) {
  const folder = name => { const made = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), name))); t.after(() => fs.rmSync(made, { recursive: true, force: true, maxRetries: 5 })); return made; }, root = folder('rb-sql-window-'), beside = folder('rb-sql-consoles-');
  const write = (base, list) => { for (const [name, text] of Object.entries(list)) { fs.mkdirSync(path.dirname(path.join(base, name)), { recursive: true }); fs.writeFileSync(path.join(base, name), text); } }; write(root, files); write(beside, outside);
  const own = await sqlDesk(t, { mode, root, dialects, consoles }), { vscode, answers } = own, asked = [], shown = [], started = [], at = name => path.join(root, name), all = base => fs.readdirSync(base, { recursive: true, withFileTypes: true }).filter(item => item.isFile()).map(item => vscode.Uri.file(path.join(item.parentPath ?? item.path, item.name)));
  const state = { scope: undefined }; answers.set('rocketbrain.desktop.inspections.ask', value => { asked.push(value); const { scope = value.place ?? { kind: 'project' }, ...more } = state; return { scope, tests: true, profile: value.profile, ...more }; }); answers.set('rocketbrain.desktop.inspections.show', value => { shown.push(value); });
  Object.assign(vscode, { ProgressLocation: { Notification: 15 } }); Object.assign(vscode.window, { withProgress: (_options, run) => run({ report() {} }, {}), showInformationMessage: text => { own.said.push(text); }, showWarningMessage: text => { own.said.push(text); }, tabGroups: { all: [] } });
  vscode.languages.getDiagnostics = () => []; vscode.workspace.findFiles = async pattern => typeof pattern === 'string' ? all(root).filter(uri => /pom\.xml$/u.test(uri.path)) : all(pattern.base.path);
  registerFindInFiles(own.context, vscode, { project: { availableSourceRoots: async () => { started.push('sources'); return []; } }, projectView: {}, fileScopes: { snapshot: () => ({ scopes: [] }) }, specialRoots: () => [{ uri: vscode.Uri.file(beside) }], getMode: () => 'database', git: { inspectRepository: async () => undefined } });
  const java = { ...own.java, start: async () => { started.push('start'); }, workbench: { ...own.java.workbench, refresh: async () => { started.push('refresh'); return { projects: [] }; } } };
  const code = registerInspectCode(own.context, vscode, { java, inspections: own.api, read: async () => { started.push('read'); return { files: new Map(), owners: new Map() }; }, engine: () => undefined, settle: 5, git: { inspectRepository: async () => undefined }, output: { appendLine: text => own.said.push(text) } }); t.after(() => code.dispose());
  const run = async (name, value) => { const count = shown.length; await own.commands.get(COMMANDS[name])(value); return shown.length > count ? shown.at(-1) : undefined; };
  return { ...own, asked, started, state, at, root, beside, run, row: name => ({ kind: 'file', resourceUri: vscode.Uri.file(at(name)) }), act: (report, request) => own.commands.get(COMMANDS.act)({ id: report.id, ...request }) };
}
const number = (report, name, id, line) => report.files.find(file => file.name === name).problems.find(item => item.id === id && (line === undefined || item.line === line)).number;
const FILES = { 'reports/pom.xml': '<project/>', 'reports/month.sql': 'delete from invoice;\nselect id from invoice order by id asc;\n', 'other/day.sql': 'update invoice set total = 1;\n', 'top.sql': 'select 1 as one;\n' };

test('a file, a folder and the whole project are inspected in Database mode without the Java engine', async t => {
  const { asked, run, row, started, said } = await desk(t, FILES);
  // The folder has a build file, which makes it no module here.
  const folder = await run('inspect', row('reports')); assert.deepEqual([asked[0].kind, asked[0].isDatabase, asked[0].module, asked[0].place.kind, asked[0].place.label], ['inspect', true, undefined, 'directory', '…\\reports']);
  assert.deepEqual(folder.files.map(file => [file.name, file.module, file.folder]), [['month.sql', 'shop', 'reports']]); assert.deepEqual(told(folder, 'month.sql').filter(item => /Where|Ordering/u.test(item)), ['1:1 SqlWithoutWhereInspection', '2:36 SqlRedundantOrderingDirectionInspection']); assert.equal(folder.title, "Inspections on Directory '…\\reports'");
  const file = await run('inspect', row('other/day.sql')); assert.deepEqual([asked[1].place.kind, asked[1].place.label], ['file', '…\\other\\day.sql']); assert.ok(told(file, 'day.sql').includes('1:1 SqlWithoutWhereInspection'));
  const whole = await run('inspect'); assert.equal(asked[2].place, undefined); assert.ok(['month.sql', 'day.sql'].every(name => whole.files.some(item => item.name === name)), JSON.stringify(whole.files.map(item => item.name))); assert.equal(whole.title, "Inspections on Project 'shop'");
  assert.ok(asked[2].scopes.some(item => item.label === 'Scratches and Consoles') && !asked[2].scopes.some(item => /Module|Production|Test/u.test(item.label)));
  // One inspection, as a fix and the banner ask for it.
  const one = await run('byName', { inspection: 'SqlWithoutWhereInspection' }); assert.deepEqual([asked[3].kind, asked[3].isDatabase, one.only], ['one', true, 'SqlWithoutWhereInspection']); assert.deepEqual(one.files.map(item => item.name).sort(), ['day.sql', 'month.sql']);
  assert.deepEqual([started, said], [[], []]);
});

test('consoles and scratches are inspected as well, although they stand outside of the project', async t => {
  const { run, state, beside, said, vscode } = await desk(t, { 'a.sql': 'select 1 as one;\n' }, { outside: { 'one/console.sql': 'delete from invoice;\n', 'one/console.json': '{}' } });
  state.scope = { kind: 'scope', id: 'scratches', label: 'Scratches and Consoles' }; const found = await run('inspect'); assert.deepEqual(said, []);
  assert.deepEqual(found.files.map(file => [file.name, file.module, file.folder.toLowerCase()]), [['console.sql', 'shop', path.join(beside, 'one').toLowerCase()]]);
  vscode.window.tabGroups.all.push({ tabs: [{ input: { uri: vscode.Uri.file(path.join(beside, 'one', 'console.sql')) } }] }); state.scope = { kind: 'scope', id: 'open', label: 'Open Files' }; assert.deepEqual((await run('inspect')).files.map(file => file.name), ['console.sql']);
});

test('a console, a scratch and their folder can be chosen where the command is used at them', async t => {
  const { run, asked, beside, said, vscode, open } = await desk(t, { 'a.sql': 'delete from invoice;\n' }, { outside: { 'one/console.sql': 'delete from invoice;\n', 'one/readme.txt': 'delete from invoice;\n' }, consoles: { 'console.sql': { dialect: 'mysql' } } }), at = (...names) => path.join(beside, ...names), row = file => ({ kind: 'file', resourceUri: vscode.Uri.file(file) });
  const wrong = report => report?.files.map(file => [file.name, told(report, file.name).filter(item => /Where/u.test(item))]), found = [['console.sql', ['1:1 SqlWithoutWhereInspection']]];
  const file = await run('inspect', row(at('one', 'console.sql'))); assert.deepEqual([asked[0].place.kind, asked[0].place.label, file.title], ['file', 'console.sql', "Inspections on File 'console.sql'"]); assert.deepEqual(wrong(file), found);
  const folder = await run('inspect', row(at('one'))); assert.deepEqual([asked[1].place.kind, asked[1].place.label], ['directory', 'one']); assert.deepEqual(wrong(folder), found);
  // A fix asks for its inspection without a place: that of the editor counts.
  vscode.window.activeTextEditor = { document: open(at('one', 'console.sql')) }; const one = await run('byName', { inspection: 'SqlWithoutWhereInspection' }); assert.equal(asked[2].place.label, 'console.sql'); assert.deepEqual(wrong(one), found);
  assert.equal(asked.length, 3); await run('inspect', row(at('one', 'readme.txt'))); assert.equal(asked[3].place, undefined, 'nothing is read in it'); await run('inspect', row(at('gone.sql'))); assert.equal(asked[4].place, undefined); assert.deepEqual(said, []);
});

test('a problem in SQL is kept quiet for its statement or for the file, and stays so', async t => {
  const text = 'delete from invoice;\nselect 1 as one;\n  delete from customer;\ndelete from invoice; delete from customer;\n', { run, row, open, at, act, said } = await desk(t, { 'a.sql': text }), id = 'SqlWithoutWhereInspection', count = report => told(report, 'a.sql').filter(item => item.endsWith(id)).length;
  const report = await run('inspect', row('a.sql')), document = open(at('a.sql')), quiet = report.files[0].problems.map(item => item.quiet); assert.ok(quiet.length && quiet.every(item => item.join() === 'file,statement'), JSON.stringify(quiet)); assert.equal(count(report), 4);
  // Two of them at once: the places of the second one moved.
  const [first, second] = [number(report, 'a.sql', id, 1), number(report, 'a.sql', id, 3)]; assert.deepEqual(await act(report, { do: 'suppress', problems: [first, second], where: 'statement' }), { done: [first, second] });
  assert.equal(document.getText(), text.replace('delete', '-- noinspection SqlWithoutWhere\ndelete').replace('  delete', '  -- noinspection SqlWithoutWhere\n  delete')); const again = await run('inspect', row('a.sql')); assert.equal(count(again), 2);
  // For the file all problems of this inspection go, the others stay.
  const numbers = again.files[0].problems.filter(item => item.id === id).map(item => item.number), { done } = await act(again, { do: 'suppress', problems: numbers.slice(0, 1), where: 'file' }); assert.deepEqual(done, numbers); assert.match(document.getText(), /^-- noinspection SqlWithoutWhereForFile\n\n/u); assert.equal(count(await run('inspect', row('a.sql')) ?? { files: [] }), 0); assert.deepEqual(said.filter(item => !/^No problems/u.test(item)), []);
});

test('no other statement gets the comment when the one of a problem is gone', async t => {
  const id = 'SqlWithoutWhereInspection', { run, row, open, at, act, said } = await desk(t, { 'a.sql': 'select 1 as one;\ndelete from invoice;\ndelete from customer;\n' }), report = await run('inspect', row('a.sql')), document = open(at('a.sql')), [gone, kept] = [number(report, 'a.sql', id, 2), number(report, 'a.sql', id, 3)];
  const text = 'select 1 as one;\ndelete from customer;\n'; document.set(text, [{ rangeOffset: 17, rangeLength: 21, text: '' }]); assert.deepEqual(await act(report, { do: 'suppress', problems: [gone], where: 'statement' }), { done: [] }); assert.equal(document.getText(), text); assert.deepEqual(said, ['1 place changed since the inspection. Run it again to suppress it.']);
  // The others are kept quiet all the same.
  assert.deepEqual(await act(report, { do: 'suppress', problems: [gone, kept], where: 'statement' }), { done: [kept] }); assert.equal(document.getText(), 'select 1 as one;\n-- noinspection SqlWithoutWhere\ndelete from customer;\n');
});

test('a file without a dialect has that as its only problem, which is kept quiet for the file alone', async t => {
  const { run, row, open, at, act, said } = await desk(t, { 'a.sql': 'delete from invoice;\n' }, { dialects: null }), report = await run('inspect', row('a.sql')); assert.deepEqual(told(report, 'a.sql'), ['1:1 SqlDialectInspection']); assert.deepEqual(report.files[0].problems[0].quiet, ['file']);
  const { done } = await act(report, { do: 'suppress', problems: [report.files[0].problems[0].number], where: 'file' }); assert.equal(done.length, 1); assert.equal(open(at('a.sql')).getText(), '-- noinspection SqlDialectInspectionForFile\n\ndelete from invoice;\n');
  assert.equal(await run('inspect', row('a.sql')), undefined); assert.match(said.at(-1), /^No problems found\. 1 file inspected in File/u);
});

test('each row behind the gear of the banner about a missing dialect takes it away, but for the one that is off', async t => {
  const { sqlDialectOptionRows, runSqlDialectOption } = await banner();
  for (const { label, act } of sqlDialectOptionRows.filter(row => !['settings', 'run'].includes(row.act))) {
    const { open, show, ran, act: live, at } = await sqlDesk(t, { mode: 'datagrip' }).then(own => ({ ...own, at: '/project/a.sql' })), document = open(at, 'select 1;\n'), files = () => ran.filter(([id, key]) => id === 'setContext' && key === 'rocketbrain.db.dialectBannerFiles').at(-1)?.[2];
    show(document); await until(() => files()?.length === 1, 'No banner.'); const isAway = await runSqlDialectOption(act, document.uri.toString(), async (command, request) => { assert.equal(command, 'rocketbrain.java.inspections.live'); await live(request); }); assert.equal(isAway, false);
    if (act) await until(() => files().length === 0, label); else assert.equal(files().length, 1, label);
  }
});

test('Inspect Code… of the Files window is on where a folder is open, on files and folders alike', () => {
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: { [COMMANDS.inspect]: () => undefined } }), title = item => item.command?.title?.value ?? item.command?.title;
  const row = (viewItem, more = {}) => { const context = { getValue: key => ({ view: 'rocketbrain.dbFiles', viewItem: `rocketbrain.dbFiles.${viewItem}`, isWorkspaceTrusted: true, workspaceFolderCount: 1, ...more })[key] ?? workbench.contextValue(key) }, found = workbench.menuRegistry.getMenuItems('view-item-context').filter(item => title(item) === 'Inspect Code…' && (!item.when || item.when.evaluate(context))); return found.map(item => [item.command.id, item.command.precondition.evaluate(context)]); };
  // The project without a folder has attached directories as well, but Inspect Code… does not know them. (The stand-in for conditions compares them as text.)
  for (const kind of ['file', 'file.typed', 'directory']) assert.deepEqual([row(kind), row(kind, { workspaceFolderCount: '0' }), row(kind, { isWorkspaceTrusted: false })], [true, false, false].map(isOn => [[COMMANDS.inspect, isOn]]), kind);
  workbench.dispose();
});

test('Run inspection on… beneath a fix is on where a folder is open, and off in a window without one', async () => {
  const flush = async () => { for (let turn = 0; turn < 6; turn++) await new Promise(resolve => { setImmediate(resolve); }); };
  for (const folders of [1, 0]) {
    const widgets = { isVisible: false, getFocusedElement: () => undefined, show() {} }, asked = [], model = { uri: { path: '/work/a.sql', toString: () => 'file:///work/a.sql' }, getLanguageId: () => 'sql', getValue: () => 'x', getOffsetAt: () => 0 };
    const workbench = createWorkbench('datagrip', false, folders, [], { actionWidgetService: widgets, activeTextEditorControl: { getModel: () => model, getSelection: () => undefined }, externalCommands: { 'rocketbrain.desktop.inspections.of': () => [{ id: 'SqlTypeInspection', name: 'Types' }], 'rocketbrain.java.inspections.live': () => undefined, [COMMANDS.byName]: (...args) => { asked.push(...args); } } }); await flush();
    widgets.show('codeActionWidget', true, [{ item: { action: { title: 'Cast it', kind: 'quickfix', diagnostics: [{ startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 2, severity: 4 }] } } }], { onSelect() {}, onHide() {} }, { x: 1, y: 1, height: 20 }); await flush();
    workbench.root.querySelector('.rb-intents').listeners.get('keydown')({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} }); await flush();
    const row = workbench.root.querySelector('.rb-intents-sub').children.find(item => item.children.at(-1)?.textContent === 'Run inspection on…'); assert.equal(row.classList.contains('rb-intents-off'), folders === 0); row.click(); await flush(); assert.deepEqual(JSON.parse(JSON.stringify(asked)), folders ? [{ inspection: 'SqlTypeInspection' }] : []); workbench.dispose();
  }
});
