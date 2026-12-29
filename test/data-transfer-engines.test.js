'use strict';

// Export Data and the rows of a copy where the source is behind a JDBC driver. The windows, the console service and the writers are the real ones;
// the driver is a stand-in that answers what H2, Derby and HSQLDB answer for such tables.

const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { test } = require('node:test');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { createDataTransfer } = require('../src/db/data-transfer-vscode');
const { transferRows } = require('../src/db/data-transfer');
const { namesOf } = require('../src/db/tree-objects');

const refused = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DATABASE' });

/** The window Export Data on the tables of one driver: { name: { columns: [{ name, typeName, jdbcType, … }], rows } }. A table without rows is refused by the engine. */
function windowsOf(t, dialect, tables) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-transfer-engines-')), asked = [], told = [];
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const connection = () => { let auto = true, open;
    const answer = sql => {
      asked.push(sql);
      const name = /\nfrom (?:\w+\.)?(\w+)| from (?:\w+\.)?(\w+) t$/u.exec(sql), { columns, rows } = tables[name[1] ?? name[2]];
      if (!rows && /\n/u.test(sql)) throw refused('The file of this table is damaged.');
      const bare = columns.filter(column => column.typeName === 'XML' && !sql.includes(`XMLSERIALIZE(t.${column.name}`));
      if (bare.length) throw refused(`Attempt to select a column of type XML: ${bare[0].name}`);
      const chosen = /^select t\.\*/u.test(sql) || /XMLSERIALIZE/u.test(sql) ? columns : /^select (.*)\n/u.exec(sql)[1].split(', ').map(own => columns.find(column => column.name === own));
      return { columns: chosen.map(column => ({ ...column, ...(column.typeName === 'XML' && { typeName: 'CLOB', jdbcType: 2005 }) })), rows: (rows ?? []).map(row => chosen.map(column => row[columns.indexOf(column)])) };
    };
    return { server: { product: dialect, version: '1' }, state: () => ({ open: true, autocommit: auto, inTransaction: false, schema: 'S', isolation: 2 }), closed: () => false, onLost() {}, close: async () => {}, setReadOnly: async () => {},
      setAutocommit: async on => { auto = on; }, columns: async ({ table }) => ({ columns: tables[table].columns.map(column => ({ schema: 'S', table, nullable: true, ...column })) }),
      keys: async ({ table }) => tables[table].columns.filter(column => column.isKey).map(column => column.name), links: async () => [], run: async sql => ({ results: [{ ...answer(sql), truncated: false }] }),
      cursor: async sql => { open = answer(sql); return { results: [{ ...open, rows: [] }] }; }, next: async () => ({ results: [{ rows: open.rows, truncated: false }] }), leave: async () => {} }; };
  const live = createJdbcSource({ engine: 'custom-jdbc', dialect, profile: {}, credential: { url: `jdbc:${dialect}:test`, user: '' }, database: 'S', getJavaHome: () => 'jdk', start: async () => ({ closed: () => false, close: async () => {}, connect: async () => connection() }) });
  const source = { family: 'jdbc', id: 'one', name: 'engine', names: namesOf({ family: 'jdbc', dialect, current: 'S' }), async lend(work) { const service = new LiveConsoleService(live); try { return await work(service); } finally { await service.dispose(); } } };
  let finished; const note = kind => async (text, options) => { if (options?.modal) return 'Replace'; told.push([kind, text]); finished(); return undefined; };
  const vscode = { Uri: { file: fsPath => ({ fsPath }) }, env: {}, window: { showInformationMessage: note('info'), showWarningMessage: note('warning'), showErrorMessage: note('error') } };
  const transfer = createDataTransfer(vscode, { sources: { ofId: () => source, list: () => [] }, withProgress: (_title, work) => work(undefined, () => {}),
    async execute(command, { id }) {
      if (command !== 'rocketbrain.desktop.exportData') return undefined;
      const answer = await transfer.answer({ id, action: 'exportRun', ...transfer.wanted });
      return answer.state === 'started' ? answer : assert.fail(answer.error);
    } });
  /** Exports the named tables; answers what was told and the files. */
  const exported = async (names, extractor = 'insert') => {
    const done = new Promise(resolve => { finished = resolve; }), place = names.length > 1 ? folder : path.join(folder, 'one.sql');
    transfer.wanted = { extractor, options: {}, place };
    await transfer.exportData(source, names.map(name => ({ name, schema: 'S', kind: 'table' }))); await done;
    return { told: told.splice(0), files: Object.fromEntries(fs.readdirSync(folder).map(file => [file, fs.readFileSync(path.join(folder, file), 'utf8')])) };
  };
  return { exported, asked, transfer, source };
}

test('Export Data writes a table of Derby whose column holds XML so that Derby reads it again', async t => {
  const { exported, asked } = windowsOf(t, 'derby', { PAPERS: { columns: [{ name: 'ID', typeName: 'INTEGER', jdbcType: 4, isKey: true }, { name: 'DOC', typeName: 'XML', jdbcType: 2009 }], rows: [['1', '<a>x</a>'], ['2', null]] } });
  const { told, files } = await exported(['PAPERS']);
  assert.deepEqual(told, [['info', '2 rows were exported to one.sql.']]);
  assert.equal(files['one.sql'], "INSERT INTO PAPERS (ID, DOC) VALUES (1, XMLPARSE(DOCUMENT CAST('<a>x</a>' AS CLOB) PRESERVE WHITESPACE));\nINSERT INTO PAPERS (ID, DOC) VALUES (2, null);\n".replaceAll('INTO PAPERS', 'INTO S.PAPERS'));
  assert.equal(asked.at(-1), 'select t.ID, XMLSERIALIZE(t.DOC AS CLOB) AS DOC\nfrom PAPERS t');
});

test('Export Data says which columns the server numbers and leaves out those it computes', async t => {
  const rows = [['7', 'pen', '14']], columns = [{ name: 'ID', typeName: 'INTEGER', jdbcType: 4, isKey: true, autoIncrement: true }, { name: 'LABEL', typeName: 'CHARACTER VARYING', jdbcType: 12, precision: 20 }, { name: 'TWICE', typeName: 'INTEGER', jdbcType: 4, generated: true }];
  const { exported } = windowsOf(t, 'h2', { ITEMS: { columns, rows } });
  assert.equal((await exported(['ITEMS'])).files['one.sql'], "INSERT INTO S.ITEMS (ID, LABEL) OVERRIDING SYSTEM VALUE VALUES (7, 'pen');\n");
  // The key finds the row, as in the grid of the table. No engine takes a value for a column that it computes.
  assert.equal((await exported(['ITEMS'], 'sql-updates')).files['one.sql'], "UPDATE S.ITEMS SET LABEL = 'pen' WHERE ID = 7;\n");
});

test('an export of several tables that stops says which files are complete', async t => {
  const columns = [{ name: 'N', typeName: 'INTEGER', jdbcType: 4 }], { exported } = windowsOf(t, 'h2', { A: { columns, rows: [['1']] }, B: { columns, rows: [['2']] }, C: { columns }, D: { columns, rows: [['4']] } });
  const { told, files } = await exported(['A', 'B', 'C', 'D']);
  assert.deepEqual(told, [['error', 'Export failed: The file of this table is damaged. The files up to B.sql are complete: 2 of 4.']]);
  assert.deepEqual(Object.keys(files), ['A.sql', 'B.sql'], 'and nothing of the others is left behind');
  assert.deepEqual((await exported(['C', 'D'])).told, [['error', 'Export failed: The file of this table is damaged. No file was written.']]);
  assert.deepEqual((await exported(['C'])).told, [['error', 'Export failed: The file of this table is damaged.']]);
});

test('the file of the refused rows holds the values of a row that cannot be written', async () => {
  const lines = [], sent = [], service = { consoleQueryLimits: {}, query: async sql => { sent.push(sql); }, getSessionState: () => ({ connected: true, inTransaction: true }) };
  const read = async each => { await each([['1', '[a, b]'], ['2', "ARRAY['a', 'b']"]]); };
  const result = await transferRows({ read, target: { service, session: 's', dialect: 'h2', table: 'T' }, columns: [{ name: 'N', type: 'INTEGER', at: 0 }, { name: 'TAGS', type: 'CHARACTER VARYING ARRAY', at: 1 }], errors: { write: async text => { lines.push(text); } } });
  assert.deepEqual(result, { rows: 1, failed: 1 });
  assert.deepEqual(sent, ['savepoint rb_import', "insert into T (N, TAGS)\nvalues (2, ARRAY['a', 'b'])", 'release savepoint rb_import']);
  assert.match(lines.join(''), /^-- The elements of TAGS cannot be told apart\..*\ninsert into T \(N, TAGS\)\nvalues \(1, '\[a, b\]'\);\n$/u);
});
