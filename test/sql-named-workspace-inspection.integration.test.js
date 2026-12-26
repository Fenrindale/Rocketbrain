'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { registerSQLAnalysis } = require('../src/db/sql-vscode');
const { analyzeSql } = require('../src/db/sql-analysis');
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
    const migrations = path.join(root, 'migrations'), maskTarget = path.join(migrations, 'Audit.sql');
    const source = 'SELECT fixture_missing_alias.id, p.fixture_missing_column\nFROM transaction_probe AS p;';
    await fs.writeFile(regular, 'SELECT id FROM transaction_probe;', { flag: 'wx' });
    await fs.writeFile(unopened, source, { flag: 'wx' });
    await fs.mkdir(migrations);
    const invalidValues = "INSERT INTO transaction_probe (id, value_text) VALUES (801, CONCAT('good', ' row')), (802);";
    await fs.writeFile(maskTarget, invalidValues, { flag: 'wx' });
    let analysis, revealed, cancelled, staleAtSelection, maskRun;
    t.after(async () => {
      analysis?.dispose();
      await db.dispose();
      for (const file of [regular, unopened, maskTarget]) await fs.unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
      await fs.rmdir(migrations);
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
          assert.match(exclude, /node_modules/);
          if (maskRun) {
            assert.ok(['migrations/**/*.sql', '**/Audit.sql'].includes(pattern.pattern));
            assert.equal(limit, 1025);
            return [uriFor(maskTarget)];
          }
          assert.match(pattern.pattern, /^\*\*\/\*\.\{sql,SQL,.*,pks,PKS,/u);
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
        async showInputBox({ title, validateInput }) {
          assert.equal(title, 'SQL Inspection File Masks');
          assert.match(validateInput('../outside/*.sql'), /workspace-relative masks/);
          assert.match(validateInput('C:/tmp/*.sql'), /workspace-relative masks/);
          assert.match(validateInput('***.sql'), /workspace-relative masks/);
          assert.equal(validateInput('migrations\\**\\*.sql, Audit.sql'), undefined);
          return 'migrations\\**\\*.sql, Audit.sql';
        },
        async showQuickPick(items, { title }) {
          if (title === 'Run SQL Inspection by Name') return items.find(item => item.label ===
            (maskRun ? 'VALUES clause cardinality' : 'Unknown relation alias'));
          if (title === 'SQL Inspection Scope') return items.find(item => item.label ===
            (maskRun ? 'Workspace Folder with File Masks · owned-sql-inspection' : 'Workspace Folder · owned-sql-inspection'));
          if (maskRun) {
            assert.equal(title, 'VALUES clause cardinality · 1 findings in 1 SQL files');
            assert.deepEqual(items.map(item => [item.label, item.description]), [[
              'VALUES row has 1 values for 2 target columns.', 'migrations/Audit.sql:1'
            ]]);
            return items[0];
          }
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
    cancelled = false;
    staleAtSelection = undefined;
    maskRun = true;
    await command();
    assert.equal(documents.length, 3);
    assert.equal(revealed.document.uri.fsPath, maskTarget);
    assert.equal(invalidValues.slice(revealed.options.selection.start.character, revealed.options.selection.end.character), '(802)');
    assert.deepEqual(shownErrors, []);
    t.diagnostic('Observed real ' + catalog.dialect + ' ' + catalog.serverVersion + ' schema metadata, with no SQL source execution.');
  });

test('named SQL findings match exact supported SQL syntax and live column contracts', {
  skip: !configPath && 'Use the owned disposable MySQL or MariaDB fixture.', timeout: 60000
}, async t => {
  const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
  const directory = path.dirname(configPath);
  const marker = JSON.parse(await fs.readFile(path.join(directory, 'owner.json'), 'utf8'));
  assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(marker.kind));
  assert.equal(marker.id, path.basename(directory));
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.database, 'rocketbrain_fixture');
  const connection = await require('mysql2/promise').createConnection(config);
  const db = new MysqlService(config);
  t.after(async () => { await db.dispose(); await connection.end(); });
  const [[{ datadir, port }]] = await connection.query('SELECT @@datadir AS datadir, @@port AS port');
  assert.equal((await fs.realpath(datadir)).toLowerCase(), (await fs.realpath(path.join(directory, 'data'))).toLowerCase());
  assert.equal(Number(port), config.port);
  await connection.query('CREATE TABLE rb_named_inspection_values (id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,' +
    ' label VARCHAR(24) NOT NULL, calc INT AS (LENGTH(label) + 1) STORED, hidden_note INT INVISIBLE DEFAULT 3)');
  try {
    const catalog = await db.metadata();
    const options = { dialect: catalog.dialect, sqlMode: catalog.sqlMode, serverVersion: catalog.serverVersion,
      tableNameCaseSensitive: catalog.tableNameCaseSensitive };
    function find(sql, code) {
      return (analyzeSql(sql, catalog, options).inspections || []).filter(item => item.code === code)
        .map(item => sql.slice(item.start, item.end));
    }
    const count = 'sql.insert.values.cardinality', nulls = 'sql.insert.null.notNull', generated = 'sql.insert.generated';
    const wrongCount = "INSERT INTO rb_named_inspection_values (id, label) VALUES (10, CONCAT('ok', '!')), (11)";
    assert.deepEqual(find(wrongCount, count), ['(11)']);
    await assert.rejects(connection.query(wrongCount), { code: 'ER_WRONG_VALUE_COUNT_ON_ROW' });
    const wrongImplicitCount = "INSERT INTO rb_named_inspection_values VALUES (1, 'wrong', DEFAULT, 4)";
    assert.deepEqual(find(wrongImplicitCount, count), ["(1, 'wrong', DEFAULT, 4)"]);
    await assert.rejects(connection.query(wrongImplicitCount), { code: 'ER_WRONG_VALUE_COUNT_ON_ROW' });
    const illegalNull = 'INSERT INTO rb_named_inspection_values (id, label, calc) VALUES (NULL, (NULL), DEFAULT)';
    assert.deepEqual(find(illegalNull, nulls), ['(NULL)']);
    await assert.rejects(connection.query(illegalNull), { code: 'ER_BAD_NULL_ERROR' });
    const illegalGenerated = "INSERT INTO rb_named_inspection_values (id, label, calc) VALUES (1, 'abc', 17)";
    assert.deepEqual(find(illegalGenerated, generated), ['17']);
    const ignored = await connection.query(illegalGenerated).then(([result]) => result, error => error);
    if (ignored instanceof Error) assert.match(ignored.message, /generated column/i);
    else assert.ok(ignored.warningStatus > 0 && catalog.dialect === 'mariadb');
    const validDefault = "INSERT INTO rb_named_inspection_values VALUES (NULL, 'valid', DEFAULT)";
    assert.deepEqual(find(validDefault, count), []);
    assert.deepEqual(find(validDefault, nulls), []);
    assert.deepEqual(find(validDefault, generated), []);
    await connection.query(validDefault);
    const [[validRow]] = await connection.query('SELECT label, calc, hidden_note FROM rb_named_inspection_values WHERE label = ?', ['valid']);
    assert.deepEqual([validRow.label, validRow.calc, validRow.hidden_note], ['valid', 6, 3]);
    const generatedNull = "INSERT INTO rb_named_inspection_values (label, calc) VALUES ('generated-null', NULL)";
    if (catalog.dialect === 'mariadb') {
      assert.deepEqual(find(generatedNull, generated), []);
      await connection.query(generatedNull);
    } else {
      assert.deepEqual(find(generatedNull, generated), ['NULL']);
      await assert.rejects(connection.query(generatedNull), /generated column/i);
      const rows = "INSERT INTO rb_named_inspection_values (id, label) VALUES ROW(21, 'row syntax'), ROW(22)";
      assert.deepEqual(find(rows, count), ['(22)']);
      await assert.rejects(connection.query(rows), { code: 'ER_WRONG_VALUE_COUNT_ON_ROW' });
    }

    const duplicate = "SELECT id AS item, label AS 'ITEM' FROM rb_named_inspection_values";
    assert.deepEqual(find(duplicate, 'sql.projection.alias.duplicate'), ["'ITEM'"]);
    await assert.rejects(connection.query('SELECT x.* FROM (' + duplicate + ') x'), { code: 'ER_DUP_FIELDNAME' });
    const missingAlias = 'SELECT * FROM (SELECT id FROM rb_named_inspection_values)';
    assert.deepEqual(find(missingAlias, 'sql.derived.alias.required'), [')']);
    const missingAliasError = catalog.dialect === 'mariadb' ? 'ER_PARSE_ERROR' : 'ER_DERIVED_MUST_HAVE_ALIAS';
    await assert.rejects(connection.query(missingAlias), { code: missingAliasError });
    await connection.query(missingAlias + ' x');
    if (catalog.dialect === 'mariadb') {
      const [[{ mode }]] = await connection.query('SELECT @@SESSION.sql_mode AS mode');
      try {
        await connection.query("SET SESSION sql_mode = 'ORACLE'");
        const [[{ oracleMode }]] = await connection.query('SELECT @@SESSION.sql_mode AS oracleMode');
        const inspected = analyzeSql(missingAlias, catalog, { ...options, sqlMode: oracleMode.split(',') });
        assert.ok(!inspected.inspections.some(item => item.code === 'sql.derived.alias.required'));
        await connection.query(missingAlias);
      } finally {
        await connection.query('SET SESSION sql_mode = ?', [mode]);
      }
    }
    const missingOutputLabel = 'SELECT id, LENGTH(label) + 1, label AS displayed FROM rb_named_inspection_values';
    assert.deepEqual(find(missingOutputLabel, 'sql.projection.alias.missing'), ['LENGTH(label) + 1']);
    await connection.query(missingOutputLabel);
    const explicitOrder = 'SELECT id FROM rb_named_inspection_values UNION ALL ' +
      'SELECT id FROM rb_named_inspection_values ORDER BY id ASC';
    assert.deepEqual(find(explicitOrder, 'sql.order.asc.redundant'), ['ASC']);
    const [ordered] = await connection.query(explicitOrder);
    const [implicit] = await connection.query(explicitOrder.replace(/ ASC$/, ''));
    assert.deepEqual(ordered, implicit);
    const invalidFunction = 'SELECT IFNULL(label) FROM rb_named_inspection_values';
    assert.ok(analyzeSql(invalidFunction, catalog, options).diagnostics.some(item => item.code === 'sql.function.arity'));
    await assert.rejects(connection.query(invalidFunction));
    const distinctCount = 'SELECT COUNT(DISTINCT id, label) FROM rb_named_inspection_values';
    assert.ok(!analyzeSql(distinctCount, catalog, options).diagnostics.some(item => item.code === 'sql.function.arity'));
    await connection.query(distinctCount);
    t.diagnostic(catalog.dialect + ' ' + catalog.serverVersion + ' verified returned rows, compiler errors and dialect-specific generated NULL.');
  } finally {
    await connection.query('DROP TABLE rb_named_inspection_values');
  }
});
