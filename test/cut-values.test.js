'use strict';

// A grid takes 512 Ki characters of a value. Whatever is longer is shown by its beginning, and that beginning must not go back into the
// table, find a row or pass for the whole value in a copy.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { read } = require('../src/db/live/jdbc-process');
const { LiveGrid } = require('../src/live-grid');
const { sqliteConsole } = require('./helpers/result-console');
const { consoleOf } = require('./helpers/live-console');
const { setting } = require('./helpers/transfer-setting');
const { page: pageWith } = require('./helpers/results-page');
const { ResultsView } = require('../src/results');
const { duckDbObjectTableRequest } = require('../src/db/duckdb-object-data');
const { registerDataExtractors } = require('../src/db/data-extractor-vscode');
const { registerResultSnapshots } = require('../src/db/result-snapshots');
const { createDataCompare } = require('../src/data-compare-vscode');

const MOST = 512 * 1024, PART = 'Only the beginning of this value was read.';
const DOC = `create table doc(id integer primary key, body text, raw blob);
  insert into doc values (1, printf('%.*c', ${MOST}, 'a'), zeroblob(${MOST / 2})), (2, printf('%.*c', ${MOST + 1}, 'b') || 'END', x'0102'), (3, 'short', zeroblob(${MOST / 2 + 1}))`;

test('a result names the values of which it has only the beginning, on every page', async t => {
  const { service, sessionId } = await sqliteConsole(t, DOC), ask = (sql, options) => service.query(sql, { sessionId, maxRows: 500, maxBytes: 64 * 1024 * 1024, ...options });
  const all = await ask('select * from doc order by id');
  assert.deepEqual([all.cut, all.rows[0][1].length, all.rows[1][1].length], [[[1, 1], [2, 2]], MOST, MOST]);
  // The last rows of a query are found from its end.
  assert.deepEqual((await ask('select * from doc order by id', { skipRows: -2, maxRows: 2 })).cut, [[0, 1], [1, 2]]);
  assert.equal((await ask('select * from doc where id = 1')).cut, undefined, 'a value that just fits is whole');
  let whole;
  await service.readRows('select body from doc where id = 2', { sessionId }, ({ rows }) => { whole = rows[0][0]; });
  assert.deepEqual([whole.length, whole.slice(-3)], [MOST + 4, 'END'], 'an export reads all of it');
});

test('the process of a JDBC driver names them behind the row', () => {
  const answer = {}, say = (tag, ...fields) => { const [, fill] = read(['RBLIVE1', 4, tag, ...fields.map(field => Buffer.from(field).toString('base64'))].join('\t')); fill(answer); };
  for (const [tag, ...fields] of [['C', 'a', '12'], ['C', 'b', '12'], ['R', 'one', 'two'], ['R', 'x', 'y'], ['K', '0 1'], ['R', 'z', 'z'], ['K', '1'], ['Z', 'false']]) say(tag, ...fields);
  assert.deepEqual([answer.results.length, answer.results[0].rows.length, answer.results[0].cut], [1, 3, [[1, 0], [1, 1], [2, 1]]]);
});

test('the grid keeps such a cell closed and says why, and leaves the others open', async t => {
  const { run, page } = await sqliteConsole(t, DOC), record = await run('select * from doc order by id;');
  // Three rows with a number and three values, as they were drawn last.
  const drawn = () => page.made.filter(node => node.tagName === 'TD').slice(-12), closed = () => drawn().filter(cell => cell.title === PART), message = page.button('grid-error-text');
  assert.equal(record.result.edit.canEdit, true);
  assert.deepEqual(drawn().map(cell => cell.title === PART ? 'cut' : cell.classList.contains('editable')), [false, true, true, true, false, true, 'cut', true, false, true, true, 'cut']);
  assert.ok(!closed().some(cell => cell.classList.contains('editable')));
  closed()[0].ondblclick();
  assert.equal(message.textContent, 'Only the beginning of body was read, so it cannot be changed here.');
  const raw = closed()[1];
  raw.onkeydown({ key: 'Enter', target: raw, preventDefault() {}, stopPropagation() {} });
  assert.equal(message.textContent, 'Only the beginning of raw was read, so it cannot be changed here.');
});

test('Submit refuses to write the beginning of a value back or to find a row by it', async t => {
  const { run, read: rows, send } = await consoleOf(t);
  for (const sql of [...DOC.split(';\n'), 'create table bare(body text, n int)', 'insert into bare select body, id from doc']) await run(sql);
  const kept = async () => [await rows('select id, length(body), substr(body, -3), length(raw) from doc order by id'), await rows('select length(body), n from bare order by n')];
  let before = await kept();
  const doc = await run('select * from doc order by id'), [one, two, three] = doc.result.edit.rowIds, part = doc.result.rows[1][1];
  const refused = async (record, changes, message) => {
    for (const type of ['reviewChanges', 'submitChanges']) { await send(record, type, changes); assert.match(record.gridError?.message ?? '', message); assert.equal(record.review, undefined); }
    assert.deepEqual(await kept(), before);
  };
  await refused(doc, { updates: [{ rowId: two, values: { body: { kind: 'value', text: 'B' + part.slice(1, 400000) } } }] }, /^Only the beginning of body was read, so it cannot be changed here\./u);
  // Clone Row and a copied cell bring the beginning into another place.
  await refused(doc, { inserts: [{ values: { body: { kind: 'value', text: part } } }] }, /^The value for body was copied from a cell of which only the beginning was read\./u);
  await refused(doc, { updates: [{ rowId: three, values: { body: { kind: 'value', text: part } } }] }, /^The value for body was copied/u);
  // The other cells of the row, and its deletion, need nothing of the long value.
  await send(doc, 'submitChanges', { updates: [{ rowId: two, values: { raw: { kind: 'value', text: '0x03' } } }], deletes: [one] });
  assert.equal(doc.gridError, undefined);
  assert.deepEqual(await rows('select id, length(body), substr(body, -3), length(raw) from doc order by id'), [`2|${MOST + 4}|END|1`, `3|5|ort|${MOST / 2 + 1}`]);
  assert.deepEqual(doc.result.cut, [[0, 1], [1, 2]], 'the rows that are read again name their own');
  // Without a key a row is found by all of its values.
  const bare = await run('select * from bare order by n');
  before = await kept();
  await refused(bare, { deletes: [bare.result.edit.rowIds[1]] }, /^This row cannot be found by body, of which only the beginning was read\./u);
  await refused(bare, { updates: [{ rowId: bare.result.edit.rowIds[1], values: { n: { kind: 'value', text: '7' } } }] }, /^This row cannot be found by body/u);
});

test('Related Rows does not look for the beginning of a key', async () => {
  const opened = [], edit = { direct: true, modelId: 'm', table: 'a', columns: [{ name: 'id', kind: 'integer' }, { name: 'Code', kind: 'text' }], rowIds: ['r', 's'] };
  const grid = new LiveGrid({ results: { history: [{ id: 1, result: { edit, rows: [[1, 'x'], [2, 'long']], cut: [[1, 1]] } }], editState() {} }, withSession() {}, ask() {} });
  grid.grids.set(1, { dialect: 'sqlite', service: { gridLinks: async () => [{ columns: ['code'], table: 'b', referenced: ['code'] }] }, openRelated: async (target, where) => { opened.push(where); } });
  await grid.related(1, { modelId: 'm', column: 1, rowIds: ['r'] });
  await assert.rejects(grid.related(1, { modelId: 'm', column: 1, rowIds: ['r', 's'] }), /^Error: Only the beginning of Code was read, so its related rows cannot be found\.$/u);
  assert.deepEqual(opened, ["code = 'x'"]);
});

/** Functions of the page by their names, with what they use from around them. */
const source = fs.readFileSync(path.join(__dirname, '../src/ui/results.js'), 'utf8');
const fromPage = (name, end, around) => {
  const from = source.indexOf(`  function ${name}(`), shared = source.indexOf('  const isCut = ');
  assert.ok(from > 0 && shared > 0);
  return new Function(...Object.keys(around), `'use strict';\n${source.slice(shared, source.indexOf('\n  function', shared))}\n${source.slice(from, source.indexOf(end, from))}\nreturn ${name};`)(...Object.values(around));
};

test('pasting over such a cell and cloning its row change nothing, and Filter by offers no condition with it', () => {
  const columns = ['id', 'body', 'note'].map(name => ({ name, kind: 'text', editable: true, insertable: true })), item = { updates: new Map(), inserts: [], deletes: new Set(), next: 0 }, shown = [];
  const record = { id: 1, tableQuery: { where: '' }, result: { columns: columns.map(({ name }) => name), rows: [['1', 'whole', 'n'], ['2', 'part', 'n']], cut: [[1, 1]], edit: { columns, rowIds: ['a', 'b'] } } };
  const cells = ['a', 'b'].map(rowId => ({ cells: [{}, { rowId }], hidden: false })), cellPositions = new Map(cells.map(row => [row.cells[1], { rowId: row.cells[1].rowId, result: 1, column: 0 }]));
  for (const row of cells) row.cells[1].parentElement = row;
  const around = { $: () => ({ hidden: false, disabled: false, querySelectorAll: () => cells, querySelector: () => undefined }), draft: () => item, render: () => shown.push(record.gridError.message), changed: () => shown.push('changed'), cellPositions,
    findDataCell: () => cells[0].cells[1], columnOrder: () => [0, 1, 2], resultLayout: () => ({ hidden: new Set() }), validateCellText: text => ({ kind: 'value', text }), focusGridCell() {},
    stageCell: (_record, { rowId, column }, cell) => { item.updates = new Map(item.updates).set(rowId, { ...item.updates.get(rowId), [column.name]: cell }); } };
  const paste = fromPage('pasteIntoGrid', '\n  function pasteDraft(', around), clone = fromPage('cloneGridRow', '\n  function copyAggregationResult(', around);
  paste(record, { rowId: 'a', column: 0 }, '7\tseven\n8\teight');
  assert.deepEqual([item.updates.size, shown], [0, ['Only the beginning of body was read, so it cannot be changed here.']], 'not even the row above it');
  paste(record, { rowId: 'a', column: 0 }, '7\tseven');
  assert.deepEqual([[...item.updates.keys()], shown.at(-1)], [['a'], 'changed']);
  clone(record, cells[1].cells[1]);
  assert.deepEqual([item.inserts.length, shown.at(-1)], [0, 'Only the beginning of body was read, so this row cannot be cloned.']);
  clone(record, cells[0].cells[1]);
  assert.deepEqual([item.inserts.length, shown.at(-1)], [1, 'changed']);
  const filters = row => { const rows = []; fromPage('tableFilterItems', '\n  function openTableTransactionMenu(', { cellPositions: { get: () => ({ column: 1 }) }, sourceRowIndex: () => row, columnSql: (_record, name) => name, barLiteral: value => `'${value}'` })(record, {}, {}, text => rows.push(text), () => {}); return rows; };
  assert.ok(filters(0).includes("body = 'whole'"));
  assert.deepEqual(filters(1), ['body IS NULL', 'body IS NOT NULL', ...['=', '<>', '>', '<', 'LIKE', 'NOT LIKE'].map(operator => `body ${operator} ...`)]);
});

test('a copy says that it has only the beginning of a value, and only when it has', async t => {
  const { run, results, shell, api } = await sqliteConsole(t, DOC), record = await run('select * from doc order by id;'), revision = record.chart.revision, whole = ' Export Data to File writes whole values.';
  shell.vscode.env = { clipboard: { writeText: async () => {} } };
  const told = async copy => { shell.warnings.length = 0; await copy(); return shell.warnings.map(({ message }) => message); }, one = 'Only the beginning of one of the copied values was read from the database.' + whole, two = 'Only the beginning of 2 of the copied values was read from the database.' + whole;
  assert.deepEqual(await told(() => results.copyResult(record)), [two]);
  assert.deepEqual(await told(() => results.copyResult(record, 'csv')), [two]);
  for (const [chosen, message] of [[{ row: 1, column: 1 }, one], [{ row: 1 }, one], [{ rows: [0, 1, 2], column: 1 }, one], [{ rows: [1, 2], columns: [1, 2] }, two], [{ rows: [0, 1], columns: [0, 1] }, one],
    [{ row: 0 }], [{ row: 1, column: 2 }], [{ rows: [0, 2], column: 1 }], [{ rows: [0, 1, 2], columns: [0] }]]) assert.deepEqual(await told(() => results.copySelection(record, { revision, ...chosen })), message ? [message] : [], JSON.stringify(chosen));
  // DuckDB reads fewer characters of a value still, and its query is not run again.
  const id = await api.publishJdbcResult({ sql: 'select 1', source: 'a.duckdb', report: { columns: [{ name: 'a' }, { name: 'b' }], rows: [['1', 'long…']], cut: [[0, 1]] } }), report = results.history.find(item => item.id === id);
  assert.deepEqual(await told(() => results.copyResult(report)), [one.replace(whole, '')]);
  assert.deepEqual([results.exportedGrid(report).cut, results.exportedGrid(record).cut], [[[0, 1]], undefined]);
});

/** The reader of a DuckDB file, which takes four characters of a value here, and a client that answers `rows`. */
function duckReader() {
  const text = fs.readFileSync(path.join(__dirname, '../src/db/duckdb-cli.js'), 'utf8'), from = text.indexOf('async function sampleRelation(');
  const sample = new Function('resultLimitFor', 'maxColumns', 'maxCellCharacters', 'fail', `${text.slice(from, text.indexOf('\nasync function openDuckDb('))}\nreturn sampleRelation;`)(() => 2, 80, 4, (_code, message) => Error(message));
  const engine = rows => async sql => sql.startsWith('DESCRIBE') ? [{ column_name: 'n', column_type: 'INTEGER' }, { column_name: 'text', column_type: 'VARCHAR' }] : rows;
  return { sample, engine };
}

test('the reader of a DuckDB file names the values it shortened', async () => {
  const { sample, engine } = duckReader(), { rows, cut, clippedCells, truncated } = await sample(engine([{ c0: '1', c1: 'four' }, { c0: '2', c1: 'fives' }, { c0: '3', c1: 'fives' }]), 'x', {});
  assert.deepEqual([rows, cut, clippedCells, truncated], [[['1', 'four'], ['2', 'five…']], [[1, 1]], 1, true]);
  assert.equal((await sample(engine([{ c0: '1', c1: null }]), 'x', {})).cut, undefined);
});

test('an export of rows that cannot be read again says that a value is not whole', async t => {
  let chosen;
  const { transfer, told, folder, once } = await setting(t, async (_command, _request, ask) => { const done = once(); await ask('exportRun', { extractor: 'csv', options: {}, place: path.join(folder, chosen) }); await done; });
  const grid = { name: 'part', dialect: 'sqlite', table: 'doc', columns: [{ name: 'body', kind: 'text' }], rows: [['long']] }, last = () => told.filter(([kind]) => ['info', 'warning', 'error'].includes(kind)).at(-1);
  chosen = 'part.csv';
  await transfer.exportGrid({ ...grid, cut: [[0, 0]] });
  assert.deepEqual(last(), ['warning', '1 row was exported to part.csv. Only the beginning of one value was read from the database.']);
  chosen = 'whole.csv';
  await transfer.exportGrid(grid);
  assert.deepEqual(last(), ['info', '1 row was exported to whole.csv.']);
});

test('the tab of a DuckDB table marks what was shortened, keeps it closed and says so of its copies', async () => {
  const { sample, engine } = duckReader(), row = { id: 'one', revision: 'first', profile: { name: 'box', client: 'duckdb.exe', file: 'box.duckdb' } };
  const session = { profileId: row.id, revision: row.revision, sessionToken: 3, profileClient: row.profile.client, profileFile: row.profile.file }, object = { schema: 'main', name: 'doc', kind: 'table' };
  const request = await duckDbObjectTableRequest({ adapter: { list: () => [row] }, duckdb: { savedSession: () => session, catalog: async () => ({ objects: [object] }), query: sql => sample(engine([{ c0: '1', c1: 'four' }, { c0: '2', c1: 'fives' }]), sql, {}) },
    target: { ...session, objectIndex: 0, object } });
  const warnings = [], posted = []; let hear;
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts) }, ViewColumn: { Active: 1 }, workspace: { isTrusted: true, getConfiguration: () => ({ get: (_name, fallback) => fallback }) }, env: { clipboard: { writeText: async () => {} } },
    window: { showErrorMessage: message => { throw Error(message); }, showWarningMessage: async message => { warnings.push(message); }, createWebviewPanel: () => ({ onDidDispose() {}, webview: { cspSource: 'x', asWebviewUri: uri => uri, onDidReceiveMessage: run => { hear = run; return { dispose() {} }; }, postMessage: async message => { posted.push(message); return true; } } }) } };
  const results = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] }), id = await results.openReadOnlyTable(request), record = results.history.find(item => item.id === id);
  assert.deepEqual([record.state, record.result.rows, record.result.cut], ['done', [['1', 'four'], ['2', 'five…']], [[1, 1]]]);
  await hear({ type: 'ready' });
  // The stand-in moves no nodes, which the bars of a table tab need; the cells are drawn alike in a tab of a query.
  const tab = pageWith({ resultSurface: 'query-tab' }); for (const message of posted) tab.receive(structuredClone(message));
  assert.deepEqual(tab.made.filter(node => node.tagName === 'TD' && node.title === PART).map(node => [node.textContent, node.classList.contains('editable')]), [['five…', false]]);
  await results.copyResult(record);
  assert.deepEqual(warnings, ['Only the beginning of one of the copied values was read from the database.']);
  assert.deepEqual(results.exportedGrid(record).cut, [[1, 1]], 'Export Data and Copy to Database say it too');
});

/** A result of a DuckDB file as its console publishes it: two rows, and of the text of the second one only the beginning. */
const DUCK = { columns: [{ name: 'id' }, { name: 'body' }], rows: [['1', 'whole'], ['2', 'part…']], cut: [[1, 1]] };

test('Export with Data Extractor says in its preview and before it saves that a value is not whole', async t => {
  const { results, api } = await sqliteConsole(t, DOC), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-cut-')), commands = new Map(), told = []; let provider, shown, files = 0;
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const script = path.join(folder, 'lines.rbextract.json'); fs.writeFileSync(script, JSON.stringify({ version: 1, name: 'Lines', extension: 'txt', header: [], row: [{ cell: 1 }, '\n'], footer: [] }));
  const file = name => ({ scheme: 'file', fsPath: name }), say = kind => async (message, action) => { told.push([kind, message]); return action; };
  registerDataExtractors({ subscriptions: [] }, { Uri: { from: uri => uri }, ProgressLocation: { Notification: 1 }, workspace: { isTrusted: true, registerTextDocumentContentProvider: (_scheme, own) => { provider = own; return { dispose() {} }; }, openTextDocument: async uri => { shown = provider.provideTextDocumentContent(uri); return {}; } },
    window: { showOpenDialog: async () => [file(script)], showSaveDialog: async () => file(path.join(folder, `${++files}.txt`)), showTextDocument: async () => {}, showInformationMessage: say('info'), showWarningMessage: say('warning'),
      withProgress: (_options, action) => action({}, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }) } }, (id, action) => commands.set(id, action), results);
  const take = async id => { told.length = 0; await commands.get('rocketbrain.db.exportWithExtractor')(id); return told[0]; }, note = 'Only the beginning of one of the captured values was read from the database.';
  const [kind, message] = await take(await api.publishJdbcResult({ sql: 'select 1', source: 'a.duckdb', report: DUCK }));
  assert.deepEqual([kind, message.endsWith(` 2 captured rows. ${note}`), shown.split('\n')[2]], ['warning', true, note]);
  const whole = await take(await api.publishJdbcResult({ sql: 'select 1', source: 'a.duckdb', report: { ...DUCK, cut: undefined } }));
  assert.deepEqual([whole[0], whole[1].endsWith('2 captured rows.'), shown.includes('Only the beginning')], ['info', true, false]);
});

test('a saved result keeps the mark, says so when it is saved and is not compared as a whole one', async t => {
  const { results, api } = await sqliteConsole(t, DOC), kept = new Map(), warnings = [], commands = new Map(); let choices;
  const state = { keys: () => [...kept.keys()], get: key => kept.get(key), async update(key, value) { if (value === undefined) kept.delete(key); else kept.set(key, JSON.parse(JSON.stringify(value))); } };
  const snapshots = registerResultSnapshots({ workspaceState: state, subscriptions: [] }, { workspace: { isTrusted: true, workspaceFolders: [{}], registerTextDocumentContentProvider: () => ({ dispose() {} }), onDidCloseTextDocument: () => ({ dispose() {} }) },
    window: { showWarningMessage: async message => { warnings.push(message); }, showQuickPick: async (items, { title }) => { choices.push(title); return items.find(item => item.label === 'part'); } } }, results, (id, action) => commands.set(id, action));
  const save = async (name, report) => { const id = await api.publishJdbcResult({ sql: 'select 1', source: 'a.duckdb', report }), record = results.history.find(item => item.id === id); return snapshots.save(id, name, record.chart?.revision ?? 0); };
  const whole = await save('whole', { ...DUCK, cut: undefined });
  assert.deepEqual(warnings, []);
  const part = await save('part', DUCK);
  assert.deepEqual(warnings, ['Only the beginning of one of the saved values was read from the database.']);
  await snapshots.open(part.id);
  const opened = results.history.find(record => record.id === results.selectedResultId);
  assert.deepEqual([opened.result.rows, opened.result.cut], [DUCK.rows, [[1, 1]]]);
  assert.equal(results.cutNote(opened, 'copied'), 'Only the beginning of one of the copied values was read from the database.');
  const refusal = /^Error: Only the beginning of body was read for part, so this saved result cannot be compared\.$/u, keys = [{ target: 0, source: 0 }];
  for (const pair of [[whole.id, part.id], [part.id, whole.id]]) assert.throws(() => snapshots.comparison.compare(...pair, keys), refusal);
  choices = []; await assert.rejects(commands.get('rocketbrain.results.compareSnapshots')(), refusal);
  assert.deepEqual(choices, ['Choose Baseline Query Result'], 'nothing more is asked for it');
});

test('Compare Data says of each grid that what follows the beginning of a value is not compared', async t => {
  const { results, api, shell, run } = await sqliteConsole(t, DOC), publish = report => api.publishJdbcResult({ sql: 'select 1', source: 'a.duckdb', report }), panel = { onDidDispose() {}, reveal() {}, webview: { asWebviewUri: uri => uri, onDidReceiveMessage() {}, postMessage: async () => {} } }; let name;
  const compare = createDataCompare({ Uri: { joinPath: (...parts) => parts.join('/') }, ViewColumn: { Active: -1 }, ThemeIcon: class {}, window: { createWebviewPanel: () => panel, showQuickPick: async items => items.find(item => item.label.replace('*', '') === name) } }, { extensionUri: 'x', grids: () => results.comparableGrids() });
  const nameOf = id => results.comparableGrids().find(grid => grid.id === id).name, against = async (id, other) => { shell.warnings.length = 0; name = nameOf(other); await compare.compare(id); return shell.warnings.map(({ message }) => message); };
  const part = await publish(DUCK), whole = await publish({ ...DUCK, cut: undefined }), more = (await run('select * from doc order by id;')).id, note = (what, id) => `Only the beginning of ${what} of ${nameOf(id)} was read from the database. What follows it is not compared.`;
  assert.deepEqual(await against(whole, part), [note('one value', part)]);
  assert.deepEqual(await against(part, more), [note('one value', part), note('2 values', more)]);
  assert.deepEqual(await against(part, part), [note('one value', part)], 'a grid beside itself is told once');
  assert.deepEqual(await against(whole, whole), []);
});

test('the beginning of a value is not staged as the new value of another table', () => {
  const field = type => ({ type }), edit = { table: 'doc', canEdit: true, rowIds: ['r1', 'r2'], columns: [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true }, { name: 'body', kind: 'text', type: 'text', editable: true }] };
  const results = new ResultsView({ workspace: { isTrusted: true }, window: {} }, { extensionUri: '/x', subscriptions: [] }, { datasetAction: async () => {} }), add = result => { const id = results.begin('select 1', 'x', {}); results.finish(id, { columns: ['id', 'body'], durationMs: 0, affectedRows: 0, ...result }); return id; };
  const target = add({ rows: [['1', 'whole'], ['2', 'partly read']], fields: [field(3), field(253)], edit }), source = cut => add({ rows: DUCK.rows, fields: [field(3), field(253)], ...(cut && { cut }) }), mapping = [{ target: 0, source: 0, key: true }, { target: 1, source: 1, key: false }];
  assert.equal(results.compareDatasets(target, source(), mapping).summary.changed, 1);
  assert.throws(() => results.compareDatasets(target, source(DUCK.cut), mapping), /^Error: Only the beginning of body was read, so it cannot be compared\.$/u);
  assert.equal(results.compareDatasets(target, source(DUCK.cut), mapping.slice(0, 1)).summary.equal, 2, 'the columns that are whole');
});
