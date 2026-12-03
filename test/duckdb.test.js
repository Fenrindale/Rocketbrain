'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { openDuckDb } = require('../src/db/duckdb-cli');
const { registerDuckDb, render } = require('../src/db/duckdb-vscode');
const { fixture, verifyDuckDb, verifyFilePreviews, verifyExtensionCycle } = require('./duckdb-fixture');

test('DuckDB local files require an explicit absolute native client path', async () => {
  await assert.rejects(openDuckDb('duckdb', 'not-used.duckdb'), { code: 'ROCKETBRAIN_DUCKDB_PATH' });
});

test('DuckDB result HTML escapes catalog and data content in the script-free VS Code preview', () => {
  const html = render('DuckDB <script> test', 'Sample > 1', [{ name: '<data>', type: 'INT' }], [['<iframe>'], [null]]);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;data&gt;<small>INT/);
  assert.match(html, /&lt;iframe&gt;/);
  assert.match(html, /class="null">NULL/);
  assert.doesNotMatch(html, /<script>|<iframe>/);
});

test('saved DuckDB queries use shared results and old editors cannot switch data sources', async () => {
  const commands = new Map(), editors = new Map(), executed = [], errors = [], published = [];
  let closeDocument, completionProvider, hoverProvider, nextDocument = 0;
  const disposable = () => ({ dispose() {} });
  const vscode = {
    workspace: {
      isTrusted: true,
      onDidCloseTextDocument(handler) { closeDocument = handler; return disposable(); },
      async openTextDocument({ language, content }) {
        const id = ++nextDocument;
        const uri = { toString: () => 'untitled:duckdb-' + id };
        return { uri, languageId: language, getText: () => content };
      }
    },
    window: {
      activeTextEditor: null,
      async showTextDocument(document) {
        const editor = { document, selection: { isEmpty: true } };
        editors.set(document.uri.toString(), editor);
        this.activeTextEditor = editor;
        return editor;
      },
      async showErrorMessage(message) { errors.push(message); },
      withProgress(_options, action) {
        return action({}, { isCancellationRequested: false, onCancellationRequested: disposable });
      },
      createWebviewPanel() {
        const panel = { webview: {}, onDidDispose(handler) { this.onDispose = handler; return disposable(); },
          reveal() {}, dispose() { this.onDispose?.(); } };
        return panel;
      }
    },
    commands: {
      registerCommand(id, action) { commands.set(id, action); return disposable(); },
      executeCommand(id, ...args) { return id === 'setContext' ? undefined : commands.get(id)?.(...args); }
    },
    languages: {
      registerCompletionItemProvider(_selector, provider) { completionProvider = provider; return disposable(); },
      registerHoverProvider(_selector, provider) { hoverProvider = provider; return disposable(); }
    },
    ProgressLocation: { Notification: 1 }, ViewColumn: { Beside: 2 }
  };
  const context = { subscriptions: [] };
  const api = registerDuckDb(context, vscode, { openDatabase: async (client, file) => ({
    source: { name: file, version: '1.5.6', client, path: file },
    async query(sql) {
      executed.push([file, sql]);
      return { columns: [{ name: 'source' }], rows: [[file]], clippedCells: 0, truncated: false };
    }
  }), publishResult: async report => published.push(report) });
  try {
    const opened = await api.open('duckdb.exe', 'source-A.duckdb');
    api.bindSavedProfile({ profileId: 'source-A', revision: 'revision-A', name: 'Saved A',
      profileClient: 'duckdb.exe', profileFile: 'source-A.duckdb' }, opened);
    const first = await vscode.commands.executeCommand('rocketbrain.duckdb.newQuery');
    assert.deepEqual((await vscode.commands.executeCommand('rocketbrain.duckdb.run')).rows,
      [['source-A.duckdb']]);
    assert.equal(published.length, 1);
    assert.equal(published[0].source, 'Saved A');
    assert.deepEqual(published[0].report.rows, [['source-A.duckdb']]);
    const secondOpened = await api.open('duckdb.exe', 'source-B.duckdb');
    assert.equal(api.savedSession(), null);
    assert.equal(api.closeIfSession(opened.sessionToken), false);
    assert.equal(api.source()?.name, 'source-B.duckdb');
    const second = await vscode.commands.executeCommand('rocketbrain.duckdb.newQuery');
    assert.deepEqual((await vscode.commands.executeCommand('rocketbrain.duckdb.run')).rows,
      [['source-B.duckdb']]);
    vscode.window.activeTextEditor = editors.get(first);
    assert.equal(await vscode.commands.executeCommand('rocketbrain.duckdb.run'), undefined);
    assert.match(errors.at(-1), /different data source/);
    assert.deepEqual(await completionProvider.provideCompletionItems(editors.get(first).document,
      { line: 0, character: 6 }, {}), []);
    assert.equal(await hoverProvider.provideHover(editors.get(first).document,
      { line: 0, character: 6 }, {}), undefined);
    assert.deepEqual(executed.map(([file]) => file), ['source-A.duckdb', 'source-B.duckdb']);
    assert.equal(published.length, 1);
    assert.equal(api.closeIfSession(secondOpened.sessionToken), true);
    assert.equal(api.source(), null);
    closeDocument(editors.get(second).document);
    vscode.window.activeTextEditor = editors.get(second);
    assert.equal(await vscode.commands.executeCommand('rocketbrain.duckdb.run'), undefined);
    assert.deepEqual(executed.map(([file]) => file), ['source-A.duckdb', 'source-B.duckdb']);
  } finally {
    for (const item of context.subscriptions) item.dispose();
  }
});

test('real DuckDB local database exposes dialect, function overloads, scoped metadata and exact read-only results',
  { skip: !process.env.ROCKETBRAIN_DUCKDB_TEST_BIN && 'Provide the official installed DuckDB CLI to test a real database.' }, async () => {
    let selected;
    const api = { async open(bin, file) { selected = await openDuckDb(bin, file); return selected.source; },
      close() { selected = undefined; }, catalog: () => selected.catalog(), describe: value => selected.describe(value),
      functions: search => selected.functions(search), query: (sql, options) => selected.query(sql, options) };
    const result = await fixture(process.env.ROCKETBRAIN_DUCKDB_TEST_BIN, file => verifyDuckDb(api, file));
    assert.equal(result.fileUnchanged, true);
  });

test('native DuckDB previews a selected external CSV and typed Parquet without widening ordinary SQL access',
  { skip: !process.env.ROCKETBRAIN_DUCKDB_TEST_BIN }, async () => {
    const result = await fixture(process.env.ROCKETBRAIN_DUCKDB_TEST_BIN, async file => {
      const local = await openDuckDb(file.binary,file.database,{extensionDirectory:file.extensionDirectory});
      return verifyFilePreviews(local,file);
    });
    assert.equal(result.fileUnchanged,true);
  });

test('native DuckDB verifies a signed extension through installation, loading, update, disable and removal',
  { skip: !process.env.ROCKETBRAIN_DUCKDB_TEST_BIN || process.env.ROCKETBRAIN_DUCKDB_EXTENSION_TEST !== '1' }, async () => {
    const result = await fixture(process.env.ROCKETBRAIN_DUCKDB_TEST_BIN, async file => {
      const extensionDirectory=process.platform==='win32' && file.extensionDirectory.length < 214 ?
        path.join(file.extensionDirectory,'nested-storage-'.padEnd(217-file.extensionDirectory.length,'x')) : file.extensionDirectory;
      const local=await openDuckDb(file.binary,file.database,{extensionDirectory});
      return verifyExtensionCycle(local,file);
    });
    assert.equal(result.fileUnchanged,true);
  });
