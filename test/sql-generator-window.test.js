'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const { readScript } = require('../src/db/sqlite-profile-tree');
const { registerSqlGeneratorWindow, readOptions, usableOptions, VIEW_ID, MEMORY_KEY } = require('../src/db/sql-generator-window-vscode');
const { webviewHtml } = require('../src/db/sql-generator-webview');
const { browserRuntime } = require('./helpers/browser-runtime');
const runtime = browserRuntime();

// The objects DataGrip 2026.3 showed SQL Generator for, in a file of their own (orig-dg/pages-0462, 2026-12-22).
async function file(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-sql-generator-')), name = path.join(folder, 'second.sqlite');
  const db = new DatabaseSync(name);
  db.exec(`create table shelf(id integer primary key, room text);
    create table box(id integer not null, part integer not null, shelf_id integer references shelf on delete cascade, label varchar(40) collate NOCASE,
      price decimal(10, 2) default 0 not null, constraint box_pk primary key (id, part), constraint box_label unique (label, shelf_id));
    create index box_price on box(price desc) where price > 1;
    create index box_shelf on box(shelf_id);
    CREATE TRIGGER box_touch after insert on box begin update shelf set room = 'B' where id = new.shelf_id; end;
    create table crate(id integer primary key, label text);
    CREATE VIEW wide_shelf as select id, room from shelf;
    CREATE TRIGGER wide_in instead of insert on wide_shelf begin insert into shelf(room) values (new.room); end;`);
  db.close();
  t.after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return (what, generator) => readScript(name, what, { generator });
}

test('SQL Generator writes what DataGrip wrote for a SQLite table, with each option', async t => {
  const generate = await file(t);
  assert.equal(await generate({ kind: 'table', name: 'crate' }, {}), 'create table crate\n(\n    id    integer\n        primary key,\n    label text\n);\n\n', 'no heading and no schema');
  const table = `create table box
(
    id       integer                  not null,
    part     integer                  not null,
    shelf_id integer
        references shelf
            on delete cascade,
    label    varchar(40) collate NOCASE,
    price    decimal(10, 2) default 0 not null,
    constraint box_pk
        primary key (id, part),
    constraint box_label
        unique (label, shelf_id)
);

create index box_price
    on box (price desc)
    where price > 1;

create index box_shelf
    on box (shelf_id);

`, trigger = "CREATE TRIGGER box_touch after insert on box begin update shelf set room = 'B' where id = new.shelf_id; end;\n\n";
  assert.equal(await generate({ kind: 'table', name: 'box' }, { mode: 'create' }), table + trigger, 'Creation script completely ends with the triggers');
  assert.equal(await generate({ kind: 'table', name: 'box' }, { mode: 'asIs' }), table, "Definitions 'as is' leaves the triggers out");
  assert.equal(await generate({ kind: 'table', name: 'box' }, { mode: 'truncate' }), 'delete\nfrom box;\n\n');
  assert.equal(await generate({ kind: 'table', name: 'box' }, { mode: 'drop' }), 'drop table box;\n\n');
  assert.equal(await generate({ kind: 'table', name: 'box' }, { mode: 'drop', ifExists: true, qualify: 'always' }), 'drop table if exists main.box;\n\n');
  const always = await generate({ kind: 'table', name: 'box' }, { qualify: 'always' });
  for (const line of ['create table main.box', '        references main.shelf', 'create index main.box_price\n    on main.box (price desc)', trigger]) assert.ok(always.includes(line), line);
  assert.equal(await generate({ kind: 'table', name: 'box' }, { qualify: 'never' }), table + trigger);

  const inside = await generate({ kind: 'table', name: 'box' }, { place: 'table', mode: 'asIs' });
  assert.ok(inside.startsWith(`create table box
(
    id       integer                  not null,
    part     integer                  not null,
    shelf_id integer,
    label    varchar(40) collate NOCASE,
    price    decimal(10, 2) default 0 not null,
    constraint box_pk
        primary key (id, part),
    constraint box_label
        unique (label, shelf_id),
    foreign key (shelf_id) references shelf
        on delete cascade
);
`), inside);
  const after = await generate({ kind: 'table', name: 'box' }, { place: 'after', mode: 'asIs' });
  assert.ok(after.startsWith('create table box\n(\n    id       integer                  not null,\n    part     integer                  not null,\n    shelf_id integer,\n'), after);
  assert.ok(after.endsWith(`create index box_shelf
    on box (shelf_id);

-- SQLite cannot add constraint box_pk primary key (id, part) after the table

-- SQLite cannot add constraint box_label unique (label, shelf_id) after the table

alter table box
    add foreign key (shelf_id) references shelf
        on delete cascade;

`), after);
});

test('SQL Generator writes a view, a folder and a schema with their triggers last', async t => {
  const generate = await file(t);
  const view = 'CREATE VIEW wide_shelf as select id, room from shelf;\n\n', insteadOf = 'CREATE TRIGGER wide_in instead of insert on wide_shelf begin insert into shelf(room) values (new.room); end;\n\n';
  assert.equal(await generate({ kind: 'view', name: 'wide_shelf' }, {}), view + insteadOf);
  assert.equal(await generate({ kind: 'views' }, {}), view + insteadOf);
  assert.equal(await generate({ kind: 'views' }, { mode: 'truncate' }), '', 'a view has no rows of its own');
  const tables = await generate({ kind: 'tables' }, { mode: 'create' });
  assert.deepEqual(tables.match(/^create table \w+/gmu), ['create table crate', 'create table shelf', 'create table box'], 'a table comes after the one it refers to');
  assert.ok(tables.endsWith("CREATE TRIGGER box_touch after insert on box begin update shelf set room = 'B' where id = new.shelf_id; end;\n\n"), 'the triggers come last');
  const schema = await generate({ kind: 'schema', schema: 'main' }, {});
  assert.ok(schema.indexOf('CREATE VIEW wide_shelf') < schema.indexOf('CREATE TRIGGER box_touch'));
  assert.ok(schema.endsWith(insteadOf));
  assert.equal(await generate({ kind: 'schema', schema: 'main' }, { mode: 'drop' }), 'drop view wide_shelf;\n\ndrop table box;\n\ndrop table shelf;\n\ndrop table crate;\n\n', 'views first, then a table before the one it refers to');
  await assert.rejects(generate({ kind: 'table', name: 'gone' }, {}), /gone is no longer in the file/u);
});

function fakeVscode() {
  const ran = [], posted = [], clipboard = [], written = [], errors = [], saves = [];
  let provider, receive;
  const webview = { options: {}, html: '', cspSource: 'csp', postMessage: async message => { posted.push(message); return true; }, onDidReceiveMessage: listener => { receive = listener; return { dispose() {} }; } };
  const vscode = {
    window: { registerWebviewViewProvider: (id, given) => { provider = [id, given]; return { dispose() {} }; }, showSaveDialog: async options => { saves.push(options); return { fsPath: 'saved.sql' }; }, showErrorMessage: async text => { errors.push(text); } },
    workspace: { fs: { writeFile: async (uri, bytes) => { written.push([uri.fsPath, Buffer.from(bytes).toString('utf8')]); } } },
    env: { clipboard: { writeText: async text => { clipboard.push(text); } } },
    commands: { executeCommand: async (...values) => { ran.push(values); if (values[0] === `${VIEW_ID}.focus` && provider) provider[1].resolveWebviewView({ webview, onDidDispose: () => ({ dispose() {} }) }); } }
  };
  return { vscode, ran, posted, clipboard, written, errors, saves, webview, provider: () => provider, receive: message => receive(message) };
}

test('the SQL Generator window shows the text of the chosen object and remembers its options', async () => {
  const fake = fakeVscode(), stored = new Map(), memory = { get: key => stored.get(key), update: async (key, value) => { stored.set(key, value); } };
  const asked = [], consoles = [];
  const window = registerSqlGeneratorWindow({ subscriptions: [] }, fake.vscode, { memory });
  assert.equal(fake.provider()[0], 'rocketbrain.db.sqlGeneratorView');
  await window.show({ generate: async options => { asked.push(options); return `-- ${options.mode} ${options.qualify}\n`; }, console: async text => { consoles.push(text); return 'console'; } });
  assert.deepEqual(fake.ran[0], ['rocketbrain.db.sqlGeneratorView.focus'], 'the window opens and takes the focus');
  assert.match(fake.webview.html, /Generate:/u);
  assert.deepEqual(fake.posted.at(-2), { type: 'state', options: { mode: 'create', qualify: 'auto', place: 'column', ifExists: false, cascade: false, surrogate: false, reformat: false },
    can: { modes: ['create', 'asIs', 'truncate', 'drop'], place: true, cascade: false, surrogate: false, reformat: false }, text: '-- create auto\n', problem: undefined, ready: true, dump: { path: '', layout: '', ready: false } });
  assert.deepEqual(fake.posted.at(-1), { type: 'focusText' });

  await window.handle({ type: 'option', key: 'mode', value: 'drop' });
  await window.handle({ type: 'option', key: 'qualify', value: 'always' });
  await window.handle({ type: 'option', key: 'qualify', value: 'sometimes' });
  await window.handle({ type: 'option', key: 'ifExists', value: 'yes' });
  assert.equal(window.state().text, '-- drop always\n');
  assert.deepEqual(stored.get(MEMORY_KEY), { mode: 'drop', qualify: 'always', place: 'column', ifExists: false, cascade: false, surrogate: false, reformat: false }, 'a choice that is not in the list changes nothing');
  assert.equal(asked.length, 3);

  await window.handle({ type: 'copy' });
  assert.deepEqual(await window.handle({ type: 'save' }), { fsPath: 'saved.sql' });
  assert.deepEqual([fake.saves[0].filters['SQL script'][0], fake.saves[0].filters['SQL script'].includes('vw')], ['sql', true], 'a view can be saved as .vw, too');
  assert.equal(await window.handle({ type: 'console' }), 'console');
  assert.deepEqual([fake.clipboard, fake.written, consoles], [['-- drop always\n'], [['saved.sql', '-- drop always\n']], ['-- drop always\n']]);

  // Another object replaces the text; one that cannot be read says why.
  await window.show({ generate: async () => { throw Error('crate is no longer in the file. Refresh Database Explorer.'); }, console: async () => undefined });
  assert.deepEqual([window.state().text, window.state().problem], ['', 'crate is no longer in the file. Refresh Database Explorer.']);
  await window.handle({ type: 'copy' });
  assert.equal(fake.clipboard.length, 1, 'there is nothing to copy');

  // A window opened later starts with the remembered options.
  const again = registerSqlGeneratorWindow({ subscriptions: [] }, fakeVscode().vscode, { memory });
  assert.deepEqual(again.state().options, { mode: 'drop', qualify: 'always', place: 'column', ifExists: false, cascade: false, surrogate: false, reformat: false });
  assert.deepEqual(readOptions({ mode: 'other', place: 'after', ifExists: true, cascade: 'yes' }), { mode: 'create', qualify: 'auto', place: 'after', ifExists: true, cascade: false, surrogate: false, reformat: false });
});

test('the tab Dump writes a file for each object in the chosen folder, and asks before another text is replaced', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-sql-dump-')), deep = path.join(root, 'made', 'here'), fake = fakeVscode(), told = [], asked = [], opened = [], wanted = [];
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const { window: shown, env } = fake.vscode; let answer, picked = [];
  Object.assign(shown, { withProgress: (_options, run) => run({ report() {} }, { isCancellationRequested: false }), showOpenDialog: async options => { asked.push(options); return picked; },
    showWarningMessage: async (text, options) => { asked.push([text, options.detail]); return answer; }, showInformationMessage: async (...values) => { told.push(values); return values[1]; } });
  env.openExternal = async uri => { opened.push(uri.fsPath); }; fake.vscode.Uri = { file: fsPath => ({ scheme: 'file', fsPath }) };
  const window = registerSqlGeneratorWindow({ subscriptions: [] }, fake.vscode, { memory: undefined }), state = () => fake.posted.findLast(message => message.type === 'state').dump;
  const object = (name, text, kind = 'table') => ({ schema: 'main', kind, name, write: async choice => { wanted.push(choice); return text; } }), objects = [object('mood', 'create table mood (id int);\n\n'), object('gone', undefined, 'view'), object('crate', 'create table crate (id int);')];
  await window.show({ generate: async () => '-- the text\n', console: async () => undefined, reads: 'sqlite', dump: async () => ({ name: 'shop', left: 0, objects }) });
  assert.equal(await window.handle({ type: 'dump' }), undefined, 'without a folder and a layout nothing is written');
  await window.handle({ type: 'dumpLayout', value: 'other' }); await window.handle({ type: 'dumpPath', value: 'relative' }); await window.handle({ type: 'dumpLayout', value: 'order' });
  assert.deepEqual(state(), { path: 'relative', layout: 'order', ready: false });
  picked = [{ scheme: 'file', fsPath: deep }]; await window.handle({ type: 'dumpFolder' }); assert.deepEqual([asked.pop().canSelectFolders, state()], [true, { path: deep, layout: 'order', ready: true }]);
  await window.handle({ type: 'option', key: 'qualify', value: 'always' });
  assert.deepEqual(await window.handle({ type: 'dump' }), { state: 'written', files: 2 });
  assert.deepEqual([(await fs.readdir(deep)).sort(), await fs.readFile(path.join(deep, '001-mood.sql'), 'utf8'), wanted[0]], [['000-crate.sql', '001-mood.sql'], 'create table mood (id int);\n', { files: 'order', qualify: 'always', place: 'column' }]);
  assert.deepEqual([told.pop(), opened, asked, state().ready, window.state().text], [[`2 files of shop are in ${deep}. One view has no text to write.`, 'Open Folder'], [deep], [], true, '-- the text\n']);
  // The same again replaces nothing and asks nothing; a file that somebody changed is asked for.
  assert.equal((await window.handle({ type: 'dump' })).state, 'written'); assert.deepEqual(asked, []);
  await fs.writeFile(path.join(deep, '000-crate.sql'), '-- mine'); assert.deepEqual([await window.handle({ type: 'dump' }), asked.pop(), await fs.readFile(path.join(deep, '000-crate.sql'), 'utf8')], [{ state: 'cancelled' }, [`1 file in ${deep} will be replaced.`, '000-crate.sql'], '-- mine']);
  answer = 'Replace'; await window.handle({ type: 'dump' }); assert.equal(await fs.readFile(path.join(deep, '000-crate.sql'), 'utf8'), 'create table crate (id int);\n');
  // A dump that fails says so and can be tried again, and nothing is written in a workspace that is not trusted.
  await window.show({ generate: async () => '', console: async () => undefined, dump: async () => { throw Error('The source is closed.'); } }); await assert.rejects(window.handle({ type: 'dump' }), /The source is closed/u); assert.equal(state().ready, true);
  fake.vscode.workspace.isTrusted = false; await assert.rejects(window.handle({ type: 'dump' }), /Trust this workspace/u);
  await window.show({ generate: async () => '', console: async () => undefined }); assert.equal(state().ready, false, 'an object that cannot be dumped');
});

test('the tab Dump in a browser: the folder and the layout are chosen, and the button writes the files', { skip: runtime.skip || false }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-sql-dump-ui-')), fake = fakeVscode(), browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(async () => { await browser.close(); await fs.rm(root, { recursive: true, force: true }); });
  Object.assign(fake.vscode.window, { withProgress: (_options, run) => run({ report() {} }, {}), showOpenDialog: async () => [{ scheme: 'file', fsPath: root }], showInformationMessage: async () => undefined });
  fake.vscode.Uri = { file: fsPath => ({ scheme: 'file', fsPath }) };
  const window = registerSqlGeneratorWindow({ subscriptions: [] }, fake.vscode, { memory: undefined });
  await window.show({ generate: async () => 'create table mood\n(\n    id int\n);\n', console: async () => undefined, dump: async () => ({ name: 'shop', objects: [{ schema: 'main', kind: 'table', name: 'mood', write: async () => 'create table mood (id int);' }] }) });
  const page = await browser.newPage({ viewport: { width: 1000, height: 320 } });
  await page.exposeFunction('sent', message => fake.receive(message)); await page.addInitScript(() => { window.acquireVsCodeApi = () => ({ postMessage: message => { void window.sent(message); } }); });
  fake.webview.postMessage = message => page.evaluate(data => window.postMessage(data, '*'), message).then(() => true);
  const colors = { foreground: '#dfe1e5', 'panel-background': '#2b2d30', 'panel-border': '#43454a', 'widget-border': '#4e5157', 'editor-background': '#1e1f22', 'dropdown-background': '#2b2d30', 'dropdown-foreground': '#dfe1e5', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', 'button-secondaryForeground': '#dfe1e5', 'font-family': 'Segoe UI', 'font-size': '13px', 'editor-font-family': 'Consolas', 'editor-font-size': '13px' };
  await page.route('http://127.0.0.1/**', route => route.fulfill({ contentType: 'text/html', body: fake.webview.html })); await page.goto('http://127.0.0.1/window');
  await page.evaluate(given => { for (const [name, value] of Object.entries(given)) document.documentElement.style.setProperty(`--vscode-${name}`, value); }, colors);
  await page.getByRole('tab', { name: 'Dump' }).click(); const run = page.getByRole('button', { name: 'Dump', exact: true }), layout = page.getByLabel('Layout:'), field = page.getByLabel('Path:');
  assert.deepEqual([await layout.evaluate(list => list.selectedOptions[0].textContent), await run.isDisabled()], ['<unknown>', true]);
  await layout.selectOption({ label: 'File per object with order' }); await field.pressSequentially('abc'); await page.waitForTimeout(150); assert.deepEqual([await field.inputValue(), await run.isDisabled()], ['abc', true], 'no folder of this computer');
  await page.getByTitle('Choose a folder').click(); await page.waitForFunction(() => !document.getElementById('dump-run').disabled); assert.equal(await field.inputValue(), root);
  if (process.env.RB_SHOT) await page.screenshot({ path: process.env.RB_SHOT });
  await run.click(); let files = []; for (let at = 0; at < 50 && !files.length; at++) { await page.waitForTimeout(100); files = await fs.readdir(root); }
  assert.deepEqual([files, fake.errors, await page.locator('#code').innerText()], [['000-mood.sql'], [], 'create table mood\n(\n    id int\n);\n']);
  const inside = await page.evaluate(() => { const pane = document.getElementById('dump').getBoundingClientRect(); return [...document.querySelectorAll('#dump input, #dump select, #dump button')].every(part => { const box = part.getBoundingClientRect(); return box.left >= pane.left && box.right <= pane.right; }); });
  assert.ok(inside, 'the rows stay within their column');
});

test('an engine gets only the choices it has, and the kept options come back for the next object', async () => {
  const fake = fakeVscode(), stored = new Map(), memory = { get: key => stored.get(key), update: async (key, value) => { stored.set(key, value); } };
  const asked = [], window = registerSqlGeneratorWindow({ subscriptions: [] }, fake.vscode, { memory });
  const generate = async options => { asked.push(options); return `-- ${options.mode}\n`; };
  await window.show({ generate, console: async () => undefined });
  for (const [key, value] of [['mode', 'asIs'], ['place', 'after'], ['cascade', true]]) await window.handle({ type: 'option', key, value });
  assert.deepEqual(asked.at(-1), { mode: 'asIs', qualify: 'auto', place: 'after', ifExists: false, cascade: false, surrogate: false, reformat: false }, 'SQLite has no CASCADE');
  // A JDBC driver gives no text of its own and has its own way of placing keys: the window asks for what it can and shows that.
  await window.show({ generate, console: async () => undefined, can: { modes: ['create', 'truncate', 'drop'], place: false, cascade: true } });
  assert.deepEqual(asked.at(-1), { mode: 'create', qualify: 'auto', place: 'column', ifExists: false, cascade: true, surrogate: false, reformat: false });
  const state = fake.posted.findLast(message => message.type === 'state');
  assert.deepEqual([state.options.mode, state.options.place, state.can.place, state.can.cascade], ['create', 'column', false, true]);
  assert.deepEqual(stored.get(MEMORY_KEY), { mode: 'asIs', qualify: 'auto', place: 'after', ifExists: false, cascade: true, surrogate: false, reformat: false }, 'what was chosen stays for the next object');
  assert.deepEqual(usableOptions(stored.get(MEMORY_KEY)), { mode: 'asIs', qualify: 'auto', place: 'after', ifExists: false, cascade: false, surrogate: false, reformat: false });
  await window.handle({ type: 'option', key: 'mode', value: 'drop' });
  assert.deepEqual(asked.at(-1), { mode: 'drop', qualify: 'auto', place: 'column', ifExists: false, cascade: true, surrogate: false, reformat: false });
  // Truncate table hides Qualify, and the names come as Auto writes them; Drop objects has Always back.
  await window.handle({ type: 'option', key: 'qualify', value: 'always' });
  await window.handle({ type: 'option', key: 'mode', value: 'truncate' });
  assert.deepEqual([asked.at(-1).mode, asked.at(-1).qualify], ['truncate', 'auto']);
  await window.handle({ type: 'option', key: 'mode', value: 'drop' });
  assert.deepEqual([asked.at(-1).mode, asked.at(-1).qualify], ['drop', 'always']);
  // Derby and Firebird have no IF EXISTS. What was chosen for the others is kept for them.
  await window.handle({ type: 'option', key: 'ifExists', value: true });
  assert.equal(asked.at(-1).ifExists, true);
  await window.show({ generate, console: async () => undefined, can: { modes: ['create', 'truncate', 'drop'], place: false, cascade: false, exists: false } });
  assert.deepEqual([asked.at(-1).ifExists, fake.posted.findLast(message => message.type === 'state').can.exists, stored.get(MEMORY_KEY).ifExists], [false, false, true]);
});

test('the SQL Generator window has the rows of DataGrip in their order, and those Rocketbrain cannot do stay off', () => {
  const html = webviewHtml({ cspSource: 'csp' });
  const labels = [...html.matchAll(/<label(?: [^>]*)?>(?:<input [^>]*>)?(?:<span>)?([^<]+)/gu)].map(match => match[1]);
  assert.deepEqual(labels, ['Generate:', 'Qualify objects with schema names:', 'Place constraints:', 'Use surrogate (auto-generated) names', 'Regenerate database-provided code',
    'Use IF EXISTS syntax', 'Use DROP CASCADE syntax', 'Reformat generated code', 'Path:', 'Layout:']);
  const options = [...html.matchAll(/<option value="[^"]+">([^<]+)/gu)].map(match => match[1]);
  assert.deepEqual(options, ['Creation script completely', 'Definitions &#39;as is&#39;', 'Truncate table', 'Drop objects', 'Auto', 'Never', 'Always', 'Inside column', 'Inside table', 'After table',
    'File per object by schema and database', 'File per object by schema and type', 'File per object by schema', 'File per object with order', 'File per object']);
  assert.match(html, /<option value="" hidden>&lt;unknown&gt;/u, 'no layout is chosen at first');
  for (const id of ['regenerate', 'cascade', 'dump-run']) assert.match(html, new RegExp(`id="${id}"[^>]*disabled`, 'u'), id);
  assert.deepEqual([...html.matchAll(/class="tool" id="(\w+)" title="([^"]+)"/gu)].map(match => [match[1], match[2]]), [['copy', 'Copy to Clipboard'], ['save', 'Save into File'], ['console', 'Open in Console']]);
  const script = html.match(/<script nonce="[^"]+">([\s\S]*)<\/script>/u)[1];
  assert.doesNotThrow(() => new vm.Script(script), 'the script of the window parses');
  // The window as it draws what an engine can do.
  const parts = new Map(), part = id => { if (!parts.has(id)) parts.set(id, { options: [], addEventListener() {}, classList: { toggle() {} }, setAttribute() {}, focus() {} }); return parts.get(id); };
  let receive; vm.runInNewContext(script, { acquireVsCodeApi: () => ({ postMessage() {} }), document: { getElementById: part, addEventListener() {} }, window: { addEventListener: (_type, listener) => { receive = listener; } } });
  const dumped = dump => { receive({ data: { type: 'state', options: {}, text: '', ready: true, dump } }); return [part('path').value, part('layout').value, part('dump-run').disabled]; };
  assert.deepEqual([dumped(undefined), dumped({ path: 'X:\\out', layout: 'order', ready: true })], [['', '', true], ['X:\\out', 'order', false]]);
  const drawn = can => { receive({ data: { type: 'state', options: { mode: 'drop' }, can, text: '', ready: true } }); return [part('exists').disabled, part('cascade').disabled, part('surrogate').disabled, part('reformat').disabled]; };
  assert.deepEqual([drawn({ cascade: true }), drawn({ cascade: false, exists: false })], [[false, false, true, true], [true, true, true, true]]);
  assert.deepEqual(drawn({ surrogate: true, reformat: true }).slice(2), [false, false]);
  part('place').options = [{ value: 'column' }, { value: 'after' }]; drawn({ after: false }); assert.deepEqual(part('place').options.map(choice => choice.disabled), [false, true]); drawn({}); assert.deepEqual(part('place').options.map(choice => choice.disabled), [false, false]);
});
