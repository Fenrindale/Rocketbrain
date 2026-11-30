'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { registerSQLAnalysis } = require('../src/db/sql-vscode');
const { MysqlService } = require('../src/db/mysql');

const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG || process.env.ROCKETBRAIN_MYSQL_TEST_CONFIG;
const uriFor = file => {
  const url = pathToFileURL(file);
  return { scheme: 'file', path: url.pathname, fsPath: file, toString: () => url.href };
};

test('a named workspace SQL inspection uses the owned server catalog and reveals only its selected finding',
  { skip: !configPath && 'Use the owned disposable MySQL or MariaDB fixture.', timeout: 60000 }, async t => {
    const marker = JSON.parse(await fs.readFile(path.join(path.dirname(configPath), 'owner.json'), 'utf8'));
    assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(marker.kind));
    const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
    assert.equal(config.host, '127.0.0.1');
    assert.equal(config.database, 'rocketbrain_fixture');
    const db = new MysqlService(config);
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-sql-inspection-'));
    const folder = { name: 'owned-sql-inspection', uri: uriFor(root) };
    const regular = path.join(root, 'Current.sql'), unopened = path.join(root, 'Unopened.sql');
    const source = 'SELECT fixture_missing_alias.id, p.fixture_missing_column\nFROM transaction_probe AS p;';
    await fs.writeFile(regular, 'SELECT id FROM transaction_probe;', { flag: 'wx' });
    await fs.writeFile(unopened, source, { flag: 'wx' });
    let analysis, revealed, cancelled, staleAtSelection;
    t.after(async () => {
      analysis?.dispose();
      await db.dispose();
      for (const file of [regular, unopened]) await fs.unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
      await fs.rmdir(root);
    });
    const commands = new Map(), documents = [], diagnostics = new Map(), shownErrors = [];
    const disposable = () => ({ dispose() {} });
    const catalog = await db.metadata();
    assert.equal(catalog.semanticContextObserved, true);
    assert.ok(catalog.tables.some(table => table.name === 'transaction_probe'));
    const vscode = {
      Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
      DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
      Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
      ProgressLocation: { Notification: 15 },
      EventEmitter: class { event() { return disposable(); } fire() {} dispose() {} },
      RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } },
      commands: { registerCommand(id, handler) { commands.set(id, handler); return disposable(); } },
      languages: {
        createDiagnosticCollection: () => ({
          clear: () => diagnostics.clear(), set: (uri, items) => diagnostics.set(uri.toString(), items),
          get: uri => diagnostics.get(uri.toString()), delete: uri => diagnostics.delete(uri.toString()), dispose() {}
        }),
        registerCompletionItemProvider: disposable, registerHoverProvider: disposable, registerDefinitionProvider: disposable
      },
      workspace: {
        workspaceFolders: [folder], textDocuments: documents, isTrusted: true,
        getWorkspaceFolder: () => folder,
        getConfiguration: () => ({ get: (_key, otherwise) => otherwise }),
        onDidChangeTextDocument: disposable, onDidCloseTextDocument: disposable, onDidChangeConfiguration: disposable,
        async findFiles(pattern, exclude, limit) {
          assert.equal(pattern.base, folder);
          assert.equal(pattern.pattern, '**/*.{sql,SQL}');
          assert.match(exclude, /node_modules/);
          assert.equal(limit, 129);
          return [regular, unopened].map(uriFor);
        },
        async openTextDocument(uri) {
          const existing = documents.find(doc => doc.uri.toString() === uri.toString());
          if (existing) return existing;
          const text = await fs.readFile(uri.fsPath, 'utf8');
          const document = {
            uri, version: 1, languageId: 'sql', getText: () => text,
            positionAt(offset) {
              const lines = text.slice(0, offset).split('\n');
              return { line: lines.length - 1, character: lines.at(-1).length };
            }
          };
          documents.push(document);
          return document;
        }
      },
      window: {
        withProgress(_options, run) { return run({}, { isCancellationRequested: Boolean(cancelled) }); },
        async showQuickPick(items, { title }) {
          if (title === 'Run SQL Inspection by Name') return items.find(item => item.label === 'Unknown relation alias');
          if (title === 'SQL Inspection Scope') return items.find(item => item.label === 'Workspace Folder · owned-sql-inspection');
          assert.equal(title, 'Unknown relation alias · 1 findings in 2 SQL files');
          assert.deepEqual(items.map(item => [item.label, item.description]), [
            ['Unknown relation alias fixture_missing_alias.', 'Unopened.sql:1']
          ]);
          if (staleAtSelection === 'editor') items[0].document.version++;
          if (staleAtSelection === 'disk') await fs.appendFile(unopened, '\n-- changed by the isolated source fixture');
          return items[0];
        },
        async showTextDocument(document, options) { revealed = { document, options }; },
        async showErrorMessage(message) { shownErrors.push(message); }
      }
    };
    vscode.window.activeTextEditor = { document: await vscode.workspace.openTextDocument(uriFor(regular)) };
    assert.equal(documents.length, 1);
    analysis = registerSQLAnalysis({}, vscode, { desktop: true, catalogSnapshot: () => catalog });
    const command = commands.get('rocketbrain.sql.runInspectionByName');
    await command();
    assert.deepEqual(shownErrors, []);
    assert.equal(documents.length, 2);
    assert.equal(revealed.document.uri.fsPath, unopened);
    const { start, end } = revealed.options.selection;
    assert.equal(start.line, 0);
    assert.equal(source.slice(start.character, end.character), 'fixture_missing_alias');
    assert.ok(diagnostics.get(revealed.document.uri.toString()).some(item => item.code === 'sql.name.column'));
    staleAtSelection = 'editor';
    revealed = undefined;
    await command();
    assert.equal(revealed, undefined);
    assert.match(shownErrors.pop(), /catalog changed/);
    staleAtSelection = 'disk';
    await command();
    assert.equal(revealed, undefined);
    assert.match(shownErrors.pop(), /catalog changed/);
    cancelled = true;
    await command();
    assert.match(shownErrors.pop(), /inspection cancelled/);
    t.diagnostic('Observed real ' + catalog.dialect + ' ' + catalog.serverVersion + ' schema metadata, with no SQL source execution.');
  });
