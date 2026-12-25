'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { createResultExtract } = require('../src/db/result-extract');
const { LiveGrid } = require('../src/live-grid');
const { LiveTables, selectList, tableStatement } = require('../src/live-table');
const { ResultsView } = require('../src/results');

const refused = (message, sqlState) => Object.assign(Error(message), { code: 'ROCKETBRAIN_DATABASE', sqlState });
// The part of a statement that holds the page, as each engine reads it: [the rows before it, the rows in it]. Any other form is an error there.
const LIMIT = /\nLIMIT (\d+)(?:\nOFFSET (\d+))?$/u, PAGES = { duckdb: sql => { const [, rows, skip = 0] = LIMIT.exec(sql) ?? []; return rows && [+skip, +rows]; },
  derby: sql => { const [, skip = 0, rows] = /(?:\nOFFSET (\d+) ROWS)?\nFETCH NEXT (\d+) ROWS ONLY$/u.exec(sql) ?? []; return rows && [+skip, +rows]; },
  firebird: sql => { const [, from, to] = /\nROWS (\d+) TO (\d+)$/u.exec(sql) ?? []; return from && [from - 1, to - from + 1]; } };

/**
 * The tab of a table T behind a stand-in for the driver process; the source, the console service, the grid, the tab and the results are the real ones.
 * `columns`: [{ name, typeName, jdbcType, ... }], `rows`: what the engine holds. `asked` has every statement with the rows the driver was told to skip.
 */
async function tableOf(t, dialect, { columns, rows, size = 2, refuse = () => {} }) {
  const asked = [];
  const connection = () => { let auto = true, last;
    const shown = sql => /XMLSERIALIZE/u.test(sql) ? columns.map(column => column.typeName === 'XML' ? { ...column, typeName: 'CLOB', jdbcType: 2005 } : column)
      : /AS VARCHAR\) AS/u.test(sql) ? columns.map(column => column.typeName === 'TIMESTAMP_S' ? { ...column, typeName: 'VARCHAR', jdbcType: 12 } : column) : columns;
    return { server: { product: dialect, version: '1' }, state: () => ({ open: true, autocommit: auto, inTransaction: false, schema: 'S', isolation: 2 }), closed: () => false, onLost() {}, close: async () => {}, commit: async () => {}, rollback: async () => {},
      setAutocommit: async on => { auto = on; }, columns: async () => ({ columns: columns.map(column => ({ schema: 'S', table: 'T', nullable: true, ...column })) }), keys: async () => columns.filter(column => column.primaryKey).map(column => column.name), links: async () => [],
      async run(sql, { skipRows = 0, maxRows }) {
        asked.push([sql, skipRows]); refuse(sql);
        if (!/^SELECT/u.test(sql)) return { results: [{ updated: 1 }] };
        if (/^SELECT COUNT/u.test(sql)) return { results: [{ columns: [{ name: 'C', typeName: 'BIGINT', jdbcType: -5 }], rows: [[String(rows.length)]] }] };
        const [skip, count] = PAGES[dialect]?.(sql) ?? [0, Infinity], page = rows.slice(skip, skip + count).slice(skipRows);
        return { results: [{ columns: shown(sql), rows: page.slice(0, maxRows), truncated: page.length > maxRows }] };
      },
      cursor: async sql => { asked.push([sql, 0]); refuse(sql); last = 0; return { results: [{ columns: shown(sql), rows: [] }] }; }, next: async ({ maxRows }) => { const part = rows.slice(last, last += maxRows); return { results: [{ rows: part, truncated: last < rows.length }] }; }, leave: async () => {} }; };
  const source = createJdbcSource({ engine: 'custom-jdbc', dialect, profile: {}, credential: { url: `jdbc:${dialect}:test`, user: '' }, database: 'S', getJavaHome: () => 'jdk', start: async () => ({ closed: () => false, close: async () => {}, connect: async () => connection() }) });
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: value => value }, env: {}, ViewColumn: { Active: -1 }, commands: { executeCommand: async () => {} }, workspace: { isTrusted: true },
    window: { showErrorMessage: message => { throw Error(message); }, createWebviewPanel: title => ({ title, reveal() {}, dispose() {}, onDidDispose: () => ({ dispose() {} }), onDidChangeViewState: () => ({ dispose() {} }), webview: { html: '', asWebviewUri: uri => uri, onDidReceiveMessage: () => ({ dispose() {} }), postMessage: async () => true } }) } };
  let grid, tables;
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: { get: () => undefined, update: async () => {} } }, { resultPaged: id => tables.paged(id), resultClosed: id => tables.closed(id), leaveGridChanges: id => grid.leaveChanges(id) });
  grid = new LiveGrid({ results: host, ask: async () => false }); tables = new LiveTables({ results: host, grid, pageSize: () => size });
  t.after(() => tables.dispose());
  const id = await tables.open({ key: 'T', source: { id: 's', name: 'engine' }, table: 'T', schema: 'S', kind: 'table', dialect, createService: () => new LiveConsoleService(source) }), record = host.history.find(item => item.id === id);
  const submit = async changes => { const before = asked.length; await tables.handle(id, { type: 'submitChanges', requestId: 'r', changes: { updates: [], inserts: [], deletes: [], ...changes } }); return record.gridError?.message ?? asked.slice(before).map(([sql]) => sql).filter(sql => !/^SELECT/u.test(sql)); };
  const output = () => host.databaseOutput.snapshot().map(entry => /starting from -?\d+/u.exec(entry.message)?.[0]).filter(Boolean);
  return { host, record, asked, output, submit };
}
const NUMBERS = { columns: [{ name: 'ID', typeName: 'INTEGER', jdbcType: 4 }], rows: ['1', '2', '3', '4', '5'].map(value => [value]) };

test('Derby, Firebird and DuckDB take the page of a table into the statement, each in its own words', async t => {
  for (const [dialect, first, second, last] of [['derby', 'FETCH NEXT 3 ROWS ONLY', 'OFFSET 2 ROWS\nFETCH NEXT 3 ROWS ONLY', 'OFFSET 3 ROWS\nFETCH NEXT 3 ROWS ONLY'], ['firebird', 'ROWS 1 TO 3', 'ROWS 3 TO 5', 'ROWS 4 TO 6'], ['duckdb', 'LIMIT 3', 'LIMIT 3\nOFFSET 2', 'LIMIT 3\nOFFSET 3']]) {
    const { host, record, asked, output } = await tableOf(t, dialect, NUMBERS), values = () => record.result.rows.flat().join();
    assert.deepEqual([record.error, values(), record.result.truncated], [undefined, '1,2', true], dialect);
    await host.fetchResultPage(record, 2, 2); assert.deepEqual([values(), record.result.startRow, record.result.truncated], ['3,4', 3, true]);
    await host.fetchResultPage(record, -2, 2); assert.deepEqual([values(), record.result.startRow, record.result.truncated], ['4,5', 4, false]);
    const from = `SELECT t.*\nFROM T t\n`; assert.deepEqual(asked.filter(([sql]) => !/COUNT/u.test(sql)), [[from + first, 0], [from + second, 0], [from + last, 0]], 'and the driver skips no row');
    assert.deepEqual(output(), Array(3).fill('starting from 1'), 'each page is a result of its own');
  }
  assert.equal(tableStatement({ name: 'T', dialect: 'derby' }, { where: 'A > 1', order: 'A desc', limit: 500, skip: 500 }), 'SELECT t.*\nFROM T t\nWHERE A > 1\nORDER BY A desc\nOFFSET 500 ROWS\nFETCH NEXT 501 ROWS ONLY');
  assert.equal(tableStatement({ name: 'T', dialect: 'firebird' }, { where: '', order: 'A' }), 'SELECT t.*\nFROM T t\nORDER BY A', 'every row, for an export');
});

test('where the driver skips the rows, Output says at which row the page begins', async t => {
  const { host, record, asked, output } = await tableOf(t, 'oracle', NUMBERS);
  await host.fetchResultPage(record, 2, 2); await host.fetchResultPage(record, 4, 2);
  assert.deepEqual([record.result.rows, record.result.startRow, asked.map(([, skip]) => skip), output()], [[['5']], 5, [0, 2, 4], ['starting from 1', 'starting from 3', 'starting from 5']]);
});

test('the heads of a grid have the digits of a time the engine keeps', async t => {
  const columns = [{ name: 'AT', typeName: 'TIMESTAMP', jdbcType: 93, precision: 29, scale: 9 }];
  for (const [dialect, type] of [['h2', 'TIMESTAMP(9)'], ['derby', 'TIMESTAMP']]) {
    const { record } = await tableOf(t, dialect, { columns, rows: [['2026-12-25 10:00:00.0']] });
    assert.deepEqual([record.result.fields[0].type, record.result.edit.columns[0].type], [type, type]);
  }
});

test('DuckDB: a moment in whole seconds that never ends is read as the engine writes it, changed and exported', async t => {
  // The driver of DuckDB fails at the whole row when it has to make such a value itself.
  const refuse = sql => { if (/^SELECT t\.\*/u.test(sql) || /^SELECT.*t\.ENDS(?! AS VARCHAR\))/u.test(sql)) throw refused('Instant exceeds minimum or maximum instant'); };
  const columns = [{ name: 'ID', typeName: 'INTEGER', jdbcType: 4, primaryKey: true }, { name: 'ENDS', typeName: 'TIMESTAMP_S', jdbcType: 93 }];
  const { record, submit } = await tableOf(t, 'duckdb', { columns, refuse, rows: [['1', 'infinity'], ['2', '2026-12-25 10:00:00']] });
  assert.deepEqual([record.error, record.sql.split('\n')[0], record.result.rows], [undefined, 'SELECT t.ID, CAST(t.ENDS AS VARCHAR) AS ENDS', [['1', 'infinity'], ['2', '2026-12-25 10:00:00']]]);
  assert.deepEqual(record.result.edit.columns.map(column => column.type), ['INTEGER', 'TIMESTAMP_S']);
  assert.equal(createResultExtract(record.result, 'insert', { table: 'T', dialect: 'duckdb' }).split('\n')[0], "INSERT INTO T (ID, ENDS) VALUES (1, 'infinity');");
  assert.deepEqual(await submit({ updates: [{ rowId: record.result.edit.rowIds[1], values: { ENDS: { kind: 'value', text: '-infinity' } } }] }), ["UPDATE T SET ENDS = '-infinity' WHERE ID = 2"]);
});

test('a table of Derby with an XML column is read, changed and exported', async t => {
  // What the engine says to every statement that would show such a value as it is.
  const refuse = sql => { if (/^SELECT t\.\*/u.test(sql) || /t\."Doc"(?! AS CLOB\))/u.test(sql)) throw refused("Selecting XML values is not allowed. Use XMLSERIALIZE.", '42Z71'); };
  const columns = [{ name: 'ID', typeName: 'INTEGER', jdbcType: 4 }, { name: 'Doc', typeName: 'XML', jdbcType: 2009 }, { name: 'FIRST', typeName: 'REAL', jdbcType: 7 }];
  const { host, record, asked, submit } = await tableOf(t, 'derby', { columns, refuse, rows: [['1', '<a/>', '1.1'], ['2', "<b>it's</b>", null], ['3', null, null]] });
  const read = 'SELECT t.ID, XMLSERIALIZE(t."Doc" AS CLOB) AS "Doc", t."FIRST"\nFROM T t';
  assert.deepEqual([record.error, record.sql, record.result.rows], [undefined, read + '\nFETCH NEXT 3 ROWS ONLY', [['1', '<a/>', '1.1'], ['2', "<b>it's</b>", null]]]);
  assert.deepEqual([record.result.edit.canEdit, record.result.edit.columns.map(column => column.type)], [true, ['INTEGER', 'XML', 'REAL']]);
  assert.equal(createResultExtract(record.result, 'insert', { table: 'T', dialect: 'derby' }).split('\n')[0], `INSERT INTO T (ID, "Doc", "FIRST") VALUES (1, XMLPARSE(DOCUMENT CAST('<a/>' AS CLOB) PRESERVE WHITESPACE), 1.1);`);
  assert.deepEqual(await submit({ updates: [{ rowId: record.result.edit.rowIds[0], values: { Doc: { kind: 'value', text: '<c/>' } } }] }),
    [`UPDATE T SET "Doc" = XMLPARSE(DOCUMENT CAST('<c/>' AS CLOB) PRESERVE WHITESPACE) WHERE ID = 1 AND CAST(XMLSERIALIZE("Doc" AS CLOB) AS VARCHAR(32672)) = '<a/>' AND "FIRST" = CAST(1.1 AS REAL)`]);
  await host.fetchResultPage(record, 2, 2); assert.deepEqual([record.result.rows, record.sql], [[['3', null, null]], read + '\nOFFSET 2 ROWS\nFETCH NEXT 3 ROWS ONLY']);
  const rows = []; await host.pageFetchers.get(record).read(undefined, part => { rows.push(...part.rows); }); assert.deepEqual([rows.length, asked.at(-1)[0]], [3, read], 'every row of the table, for a file');
  assert.equal(selectList('derby', columns.slice(0, 1).map(({ name, typeName }) => ({ name, type: typeName }))), 't.*'); assert.equal(selectList('postgresql', [{ name: 'x', type: 'xml' }]), 't.*');
});

test('a grid of a driver knows a list of numbers as a text and sends it in the form of its engine', async t => {
  const { record, submit } = await tableOf(t, 'h2', { columns: [{ name: 'A', typeName: 'INTEGER ARRAY', jdbcType: 2003 }, { name: 'J', typeName: 'JSON', jdbcType: 1111 }, { name: 'V', typeName: 'CHARACTER VARYING ARRAY', jdbcType: 2003 }, { name: 'U', typeName: 'UUID', jdbcType: -2 }],
    rows: [['[1, null]', '{"a":1}', '[x, y]', '0x123e4567e89b12d3a456426614174000']] }), [rowId] = record.result.edit.rowIds;
  assert.deepEqual(record.result.edit.columns.map(column => column.kind), ['text', 'json', 'text', 'text']);
  assert.deepEqual(await submit({ updates: [{ rowId, values: { A: '[2, 3]', J: '[]' } }] }), [`UPDATE T SET A = ARRAY[2, 3], J = JSON '[]' WHERE CAST(A AS VARCHAR) = '[1, null]' AND J = JSON '{"a":1}' AND CAST(V AS VARCHAR) = '[x, y]' AND U = '123e4567-e89b-12d3-a456-426614174000'`]);
  assert.match(await submit({ updates: [{ rowId: record.result.edit.rowIds[0], values: { V: '[x, z]' } }] }), /^The elements of V cannot be told apart/u, 'and nothing is sent');
});
