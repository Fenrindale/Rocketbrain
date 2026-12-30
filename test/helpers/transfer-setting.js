'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { LiveConsoleService } = require('../../src/db/live/console-service');
const { createSqliteSource } = require('../../src/db/live/sqlite-source');
const { createDataTransfer } = require('../../src/db/data-transfer-vscode');
const { sqliteTableModel } = require('../../src/db/table-editor-vscode');
const { readTable, readScript } = require('../../src/db/sqlite-profile-tree');
const { namesOf } = require('../../src/db/tree-objects');

/** The windows on two SQLite files. `window(command, request, ask)` plays the user of a window and gives its answer. */
async function setting(t, window) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-transfer-host-')), files = { shop: path.join(folder, 'shop.sqlite'), other: path.join(folder, 'other.sqlite') };
  t.after(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const sql = (file, text) => { const db = new DatabaseSync(files[file]); try { return /^\s*select/iu.test(text) ? db.prepare(text).all().map(row => Object.values(row)) : db.exec(text); } finally { db.close(); } };
  sql('shop', `create table box (id integer primary key, size numeric);
    create table item (id integer primary key, box_id int not null references box(id) on delete cascade, label varchar(20) unique, data blob, half real generated always as (id / 2.0) virtual);
    insert into box values (1, 10), (2, 2.5);
    with recursive n(i) as (select 1 union all select i + 1 from n where i < 1200) insert into item (id, box_id, label, data) select i, 1 + i % 2, case when i = 3 then null else 'no ' || i end, x'0aff' from n`);
  sql('other', 'create table item (n int); create index box_at on item (n)');
  const source = id => ({ family: 'sqlite', id, name: `${id}.sqlite`, names: namesOf({ family: 'sqlite', dialect: 'sqlite', current: 'main' }), script: target => readScript(files[id], target, {}), tableModel: async ({ name }) => sqliteTableModel(await readTable(files[id], name)),
    item: { route: () => ({ file: files[id] }) },
    async lend(work) { const service = new LiveConsoleService(createSqliteSource({ file: files[id], existing: true })); try { return await work(service); } finally { await service.dispose(); } } });
  const told = [], memory = new Map(); let transfer, answer = 'Replace', finished;
  const note = kind => async (text, ...rest) => { told.push([kind, text]); finished?.(); return rest[0]?.modal ? answer : undefined; };
  const vscode = { Uri: { file: fsPath => ({ fsPath }) }, env: { clipboard: { writeText: async text => { told.push(['clipboard', text]); } } },
    window: { showInformationMessage: note('info'), showWarningMessage: note('warning'), showErrorMessage: note('error'), showSaveDialog: async () => ({ fsPath: path.join(folder, 'picked.csv') }) } };
  const ask = (id, action, more) => transfer.answer({ id, action, ...more });
  transfer = createDataTransfer(vscode, { execute: async (command, request) => command.startsWith('rocketbrain.desktop.') ? window(command, request, (action, more) => ask(request.id, action, more)) : told.push([command]),
    sources: { ofId: source, list: () => ['shop', 'other'].map(id => ({ id, name: `${id}.sqlite`, schemas: async () => ['main'] })) }, withProgress: (_title, work) => work(undefined, () => {}), memory: { get: (key, other) => memory.get(key) ?? other, update: async (key, value) => { memory.set(key, value); } } });
  return { folder, files, sql, source, transfer, told, memory, answers: value => { answer = value; }, once: () => new Promise(resolve => { finished = resolve; }) };
}

module.exports = { setting };
