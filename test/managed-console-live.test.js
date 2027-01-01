'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { registerExplainPlans } = require('../src/db/explain-plan-vscode');
const { identifyConnection } = require('../src/db/connection-security');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { workstation } = require('./sql-file-profiles-host');

class Tree { refresh() {} dispose() {} }

const engines = [
  ['mariadb', () => require('../scripts/integration-db').startFixture()],
  ['mysql', () => require('../scripts/integration-mysql').startMysqlFixture()]
];
async function trace(engine, stage) {
  if (process.env.ROCKETBRAIN_MANAGED_TRACE_PATH) await fs.appendFile(
    process.env.ROCKETBRAIN_MANAGED_TRACE_PATH,
    `${new Date().toISOString()} ${engine} ${stage}\n`);
}

for (const [engine, start] of engines) test(`managed SQL file opens in ${engine} and survives a workbench restart`, {
  skip: process.env.ROCKETBRAIN_MANAGED_CONSOLE_LIVE !== '1', timeout: 360000
}, async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-managed-console-live-'));
  try {
      await trace(engine, 'fixture-start');
      const fixture = await start();
      await trace(engine, 'fixture-ready');
       const auxiliarySchema = 'rocketbrain_console_aux';
       const hiddenSchema = 'rocketbrain_console_hidden';
       await fixture.withAdmin(async admin => {
         await admin.query('CREATE DATABASE `rocketbrain_console_aux`');
         await admin.query('CREATE DATABASE `rocketbrain_console_hidden`');
         await admin.query('GRANT SELECT ON `rocketbrain_console_aux`.* TO ?@?',
           [fixture.config.user, fixture.config.host]);
       });
      const values = new Map();
      let first, second;
      try {
        const profileId = randomUUID();
        const config = identifyConnection(fixture.config,
          { ...fixture.config, password: undefined, id: profileId, name: 'Owned ' + engine });
        const storage = { scheme: 'file', fsPath: path.join(folder, 'global-storage') };
        const files = createManagedConsoleFiles(storage);
        const file = await files.createConsole(profileId);
        await fs.writeFile(file, 'SELECT DATABASE() AS current_schema;\n');
        async function open() {
          const shell = workstation(folder, values);
          const api = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree);
          return { ...shell, api };
        }
        async function run(shell) {
          const address = shell.vscode.Uri.file(file);
          await trace(engine, 'console-open-start');
          const opened = await shell.api.openProfileConsole(config,
            { fileUri: address.toString(), right: true, preview: true });
          await trace(engine, 'console-opened');
          assert.equal(shell.shownOptions.at(-1).viewColumn, shell.vscode.ViewColumn.Beside);
          assert.equal(shell.shownOptions.at(-1).preview, true);
          await shell.api.revealProfileSession({ sessionId: opened.sessionId, profileId, right: true });
          assert.equal(shell.shownOptions.at(-1).viewColumn, shell.vscode.ViewColumn.Beside);
          const document = await shell.vscode.workspace.openTextDocument(address);
          assert.equal(shell.api.isProfileSql(document), true);
          assert.equal(shell.api.managedConsoleSession(address).sessionId, opened.sessionId);
          const connectionId = shell.api.sessions().find(row => row.id === opened.sessionId)?.connectionId;
          assert.ok(connectionId);
          await shell.vscode.window.showTextDocument(document);
          const planTarget = shell.api.captureExplainTarget(document);
          const plan = await shell.api.explainQueryPlan('SELECT DATABASE() AS current_schema',
            { sourceDocument: document, target: planTarget });
          assert.equal(plan.engine, engine);
          assert.equal(plan.database, fixture.config.database);
          shell.vscode.workspace.isTrusted = false;
          await assert.rejects(shell.api.explainQueryPlan('SELECT 1',
            { sourceDocument: document, target: planTarget }), /trusted/);
          shell.vscode.workspace.isTrusted = true;
          document.version++;
          await assert.rejects(shell.api.explainQueryPlan('SELECT 1',
            { sourceDocument: document, target: planTarget }), /dedicated profile connection changed/);
          const resultId = await shell.run('rocketbrain.runQuery');
          await trace(engine, 'query-returned');
          const result = shell.api.results().find(row => row.id === resultId);
          assert.ok(result?.result, result?.error || 'Expected a result from the owned database.');
          assert.equal(result.sessionId, opened.sessionId);
          assert.deepEqual(result.result.rows, [[fixture.config.database]]);
          document.text = 'SELECT SLEEP(1) AS wait_done;';
          document.version++;
          const runningQuery = shell.run('rocketbrain.runQuery');
          for (let attempt = 0; attempt < 20 && !shell.api.sessions().find(row => row.id === opened.sessionId)?.busy; attempt++) {
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          assert.equal(shell.api.sessions().find(row => row.id === opened.sessionId)?.busy, true);
          const pendingCatalog = shell.api.captureProfileSqlTypeCatalog(document);
          await runningQuery;
          assert.equal((await pendingCatalog).catalog.database, fixture.config.database,
            'a provider catalog read must wait for the user query instead of failing at the workbench lock');
          document.text = 'SELECT DATABASE() AS current_schema;\n';
          document.version++;
          assert.equal(shell.api.managedResolveMode(document), 'Playground');
          assert.deepEqual(await shell.run('rocketbrain.consoleToolbar.setResolveMode', {
            resource: address, mode: 'Script', expectedMode: 'Playground'
          }), { mode: 'Script' });
          assert.equal(shell.api.managedResolveMode(document), 'Script');
          assert.equal(await shell.run('rocketbrain.consoleToolbar.setResolveMode', {
            resource: address, mode: 'Playground', expectedMode: 'Playground'
          }), undefined);
          assert.equal(shell.api.managedResolveMode(document), 'Script');
          await shell.run('rocketbrain.consoleToolbar.setResolveMode', {
            resource: address, mode: 'Playground', expectedMode: 'Script'
          });
          const [baseResolve, duplicateBase, scriptResolve] = await Promise.all([
            shell.api.captureProfileSqlTypeCatalog(document),
            shell.api.captureProfileSqlTypeCatalog(document),
            shell.api.captureManagedSqlResolveCatalog(document, 'information_schema')
          ]);
          assert.equal(baseResolve.catalog.database, fixture.config.database);
          assert.equal(duplicateBase.catalog.database, fixture.config.database,
            'overlapping hover and definition catalog requests share one profile read');
          assert.equal(scriptResolve.catalog.database, 'information_schema');
          const overlappingHover = shell.api.captureProfileSqlTypeCatalog(document);
          const sourceReadPromise = shell.api.withManagedSqlObjectSource(document, async ({ query, assertActive }) => {
            const { contextOf, loadSource } = require('../src/db/object-source');
            const context = await contextOf(query);
            assertActive();
            return loadSource(query, context,
              { schema: fixture.config.database, name: 'people', kind: 'table' });
          });
          const [hoverRead, sourceRead] = await Promise.all([overlappingHover, sourceReadPromise]);
          assert.equal(hoverRead.catalog.database, fixture.config.database);
          assert.equal(sourceRead.result.object.schema, fixture.config.database);
          assert.match(sourceRead.result.source, /CREATE TABLE.*people/is);
          assert.equal(sourceRead.sourceLabel, 'Owned ' + engine);
          assert.equal(sourceRead.sourceAlive(), true);
          assert.ok([...scriptResolve.catalog.tables, ...scriptResolve.catalog.views]
            .some(table => table.name === 'SCHEMATA'));
          const documentSource = 'USE information_schema;\nSELECT s.SCHEMA_NAME FROM SCHEMATA s;';
          const resolveAt = documentSource.indexOf('SCHEMA_NAME') + 2;
          const resolve = require('../src/db/sql-console-resolve-mode').resolveManagedConsoleStatement;
          const resolveOptions = { startSchema: fixture.config.database, dialect: scriptResolve.catalog.dialect,
            sqlMode: scriptResolve.catalog.sqlMode };
          const playground = resolve(documentSource, resolveAt, { ...resolveOptions, mode: 'Playground' });
          const script = resolve(documentSource, resolveAt, { ...resolveOptions, mode: 'Script' });
          assert.equal(playground.schema, fixture.config.database);
          assert.equal(script.schema, 'information_schema');
          const source = documentSource.slice(script.statement.start, script.statement.end);
          const baseModel = require('../src/db/sql-analysis').analyzeSql(source, baseResolve.catalog,
            { database: baseResolve.catalog.database, dialect: baseResolve.catalog.dialect,
              sqlMode: baseResolve.catalog.sqlMode, catalogComplete: true });
          assert.ok(baseModel.relations.every(relation => !relation.catalog));
          const model = require('../src/db/sql-analysis').analyzeSql(source, scriptResolve.catalog,
            { database: scriptResolve.catalog.database, dialect: scriptResolve.catalog.dialect,
              sqlMode: scriptResolve.catalog.sqlMode, catalogComplete: true });
          assert.ok(model.relations.some(relation => relation.catalog?.database === 'information_schema'));
          const initialSchema = await shell.run('rocketbrain.consoleToolbar.schemaState', address);
          assert.equal(initialSchema.database, fixture.config.database);
          assert.ok(initialSchema.available.includes('information_schema'));
          assert.ok(initialSchema.available.includes(auxiliarySchema));
          assert.ok(!initialSchema.available.includes(hiddenSchema),
            'the selector must omit schemas that this profile cannot see');
          const originalPlan = shell.api.captureExplainTarget(document);
          const auxiliary = await shell.run('rocketbrain.consoleToolbar.setSchema', {
            resource: address, observed: initialSchema, schema: auxiliarySchema
          });
          assert.equal(auxiliary.database, auxiliarySchema);
          const moved = shell.api.captureExplainTarget(document);
          const inAuxiliary = await shell.api.explainQueryPlan('SELECT 1',
            { sourceDocument: document, target: moved, operationsTree: true });
          assert.equal(inAuxiliary.database, auxiliarySchema);
          const measuredInAuxiliary = await shell.api.measureQueryPlan('SELECT 1',
            { sourceDocument: document, target: moved, confirmed: true });
          assert.equal(measuredInAuxiliary.database, auxiliarySchema);
          const auxiliaryResultId = await shell.run('rocketbrain.runQuery');
          assert.deepEqual(shell.api.results().find(row => row.id === auxiliaryResultId)?.result?.rows,
            [[auxiliarySchema]]);
          const auxiliaryObserved = await shell.run('rocketbrain.consoleToolbar.schemaState', address);
          assert.equal(auxiliaryObserved.database, auxiliarySchema);
          const backToProfile = await shell.run('rocketbrain.consoleToolbar.setSchema', {
            resource: address, observed: auxiliaryObserved, schema: fixture.config.database
          });
          assert.equal(backToProfile.database, fixture.config.database);
          await assert.rejects(shell.api.explainQueryPlan('SELECT 1',
            { sourceDocument: document, target: originalPlan }), /dedicated profile connection changed/,
            'returning to the original schema must not revive a previously selected plan');
          await assert.rejects(shell.api.explainQueryPlan('SELECT 1',
            { sourceDocument: document, target: moved }), /dedicated profile connection changed/);
          assert.throws(baseResolve.assertCurrent, /bound database session changed/,
            'returning to the same schema must not revive a catalog frame captured before the switch');
          assert.throws(duplicateBase.assertCurrent, /bound database session changed/,
            'the overlapping catalog frame must also remain stale after an A-B-A schema switch');
          const [roundTripResolve, duplicateRoundTripResolve] = await Promise.all([
            shell.api.captureProfileSqlTypeCatalog(document),
            shell.api.captureProfileSqlTypeCatalog(document)
          ]);
          assert.equal(roundTripResolve.catalog.database, fixture.config.database);
          assert.equal(duplicateRoundTripResolve.catalog.database, fixture.config.database);
          roundTripResolve.assertCurrent();
          duplicateRoundTripResolve.assertCurrent();
          assert.equal(sourceRead.sourceAlive(), false,
            'a round-trip schema switch must not revive the earlier DDL source');
          const transactionSource = await shell.api.withManagedSqlObjectSource(document,
            async ({ query }) => {
              const { contextOf, loadSource } = require('../src/db/object-source');
              return loadSource(query, await contextOf(query),
                { schema: fixture.config.database, name: 'people', kind: 'table' });
            });
          assert.equal(transactionSource.sourceAlive(), true);
          await shell.run('rocketbrain.beginTransaction', address);
          assert.equal(transactionSource.sourceAlive(), false,
            'an active console transaction invalidates a previously read DDL source');
          await shell.run('rocketbrain.rollback', address);
          assert.equal(transactionSource.sourceAlive(), false,
            'ending a transaction cannot revive an invalidated DDL source');
          const beforeInformation = await shell.run('rocketbrain.consoleToolbar.schemaState', address);
          const information = await shell.run('rocketbrain.consoleToolbar.setSchema', {
            resource: address, observed: beforeInformation, schema: 'information_schema'
          });
          assert.equal(information.database, 'information_schema');
          assert.throws(baseResolve.assertCurrent, /bound database session changed/);
          assert.throws(scriptResolve.assertCurrent, /bound database session changed/);
          const informationResultId = await shell.run('rocketbrain.runQuery');
          const informationResult = shell.api.results().find(row => row.id === informationResultId);
          assert.deepEqual(informationResult?.result?.rows, [['information_schema']]);
          const informationSchema = await shell.run('rocketbrain.consoleToolbar.schemaState', address);
          const restoredSchema = await shell.run('rocketbrain.consoleToolbar.setSchema', {
            resource: address, observed: informationSchema, schema: fixture.config.database
          });
          assert.equal(restoredSchema.database, fixture.config.database);
          const restoredId = await shell.run('rocketbrain.runQuery');
          assert.deepEqual(shell.api.results().find(row => row.id === restoredId)?.result?.rows,
            [[fixture.config.database]]);
          document.text = 'SELECT :rb_probe_param AS bound_value;';
          document.version++;
          const parameterReview = await shell.run('rocketbrain.sql.inspectParameters', address);
          assert.deepEqual(parameterReview.rows.map(row => [row.name, row.context, row.displayValue]),
            [['rb_probe_param', '_ AS bound_value', '<null>']]);
          assert.equal(await shell.run('rocketbrain.sql.setParameterValue',
            { reviewId: parameterReview.reviewId, key: 'rb_probe_param', value: "'bound-" + engine + "'" }), true);
          assert.equal(await shell.run('rocketbrain.sql.confirmParameters',
            { reviewId: parameterReview.reviewId }), true);
          const boundId = await shell.run('rocketbrain.runQuery');
          const boundResult = shell.api.results().find(row => row.id === boundId);
          assert.deepEqual(boundResult?.result?.rows, [['bound-' + engine]],
            boundResult?.error || 'The reviewed parameter value was not bound to the owned server.');
          const retainedReview = await shell.run('rocketbrain.sql.inspectParameters', address);
          assert.deepEqual(retainedReview.rows.map(row => row.displayValue), ["'bound-" + engine + "'"],
            'the next execution review must show the last confirmed value');
          await shell.run('rocketbrain.sql.cancelParameters', { reviewId: retainedReview.reviewId });
          document.text = 'SELECT DATABASE() AS current_schema;\n';
          document.version++;
          const auto = await shell.run('rocketbrain.consoleToolbar.transactionState');
          assert.equal(auto.id, opened.sessionId);
          assert.equal(auto.autocommit, true);
          assert.equal(auto.transactionIsolationSelection, 'database-default');
          const manual = await shell.run('rocketbrain.consoleToolbar.setAutocommit',
            { observed: auto, enabled: false });
          assert.equal(manual.autocommit, false);
          const manualObserved = await shell.run('rocketbrain.consoleToolbar.transactionState');
          const restored = await shell.run('rocketbrain.consoleToolbar.setAutocommit',
            { observed: manualObserved, enabled: true });
          assert.equal(restored.autocommit, true);
          const beforeIsolation = await shell.run('rocketbrain.consoleToolbar.transactionState');
          const committed = await shell.run('rocketbrain.consoleToolbar.setIsolation',
            { observed: beforeIsolation, level: 'READ COMMITTED' });
          assert.equal(committed.transactionIsolation, 'READ COMMITTED');
          assert.equal(committed.transactionIsolationSelection, 'explicit');
          const beforeDefault = await shell.run('rocketbrain.consoleToolbar.transactionState');
          const defaulted = await shell.run('rocketbrain.consoleToolbar.setIsolation',
            { observed: beforeDefault, level: 'DATABASE DEFAULT' });
          assert.ok(['READ UNCOMMITTED', 'READ COMMITTED', 'REPEATABLE READ', 'SERIALIZABLE']
            .includes(defaulted.transactionIsolation));
          assert.equal(defaulted.transactionIsolationSelection, 'database-default');
          const staleMenu = await shell.run('rocketbrain.consoleToolbar.transactionState');
          const stalePlan = shell.api.captureExplainTarget(document);
          const schemaBeforeReconnect = await shell.run('rocketbrain.consoleToolbar.schemaState', address);
          await shell.run('rocketbrain.consoleToolbar.setSchema', {
            resource: address, observed: schemaBeforeReconnect, schema: 'information_schema'
          });
          await shell.run('rocketbrain.reconnectSession');
          const reconnected = await shell.run('rocketbrain.consoleToolbar.transactionState');
          assert.notEqual(reconnected.connectionId, staleMenu.connectionId);
          assert.equal(reconnected.database, fixture.config.database);
          await assert.rejects(shell.api.explainQueryPlan('SELECT 1',
            { sourceDocument: document, target: stalePlan }), /dedicated profile connection changed/);
          assert.equal(reconnected.transactionIsolationSelection, 'database-default');
          assert.equal(await shell.run('rocketbrain.consoleToolbar.setAutocommit',
            { observed: staleMenu, enabled: false }), undefined);
          assert.equal((await shell.run('rocketbrain.consoleToolbar.transactionState')).autocommit, true,
            'a menu opened on the old connection cannot change the replacement');
          shell.close(document);
          assert.equal((await shell.api.releaseManagedConsoleFile(address)).state, 'released');
          assert.equal(await fs.readFile(file, 'utf8'), 'SELECT DATABASE() AS current_schema;\n');
          return connectionId;
        }
        first = await open();
        const oldId = await run(first);
        await first.api.dispose();
        await trace(engine, 'first-disposed');
        second = await open();
        const newId = await run(second);
        assert.notEqual(newId, oldId);
        await trace(engine, 'second-verified');
      } finally {
        await second?.api.dispose();
        await first?.api.dispose();
        await fixture.stop();
        await trace(engine, 'fixture-stopped');
      }
  } finally {
    const actual = await fs.realpath(folder);
    assert.equal(path.dirname(actual), await fs.realpath(os.tmpdir()));
    assert.match(path.basename(actual), /^rocketbrain-managed-console-live-/);
    await fs.rm(actual, { recursive: true, force: true });
  }
});

test('two managed consoles explain only their own MySQL and MariaDB profiles', {
  skip: process.env.ROCKETBRAIN_MANAGED_CONSOLE_LIVE !== '1', timeout: 360000
}, async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-managed-console-plan-'));
  let mysqlFixture, mariaFixture, shell, api;
  try {
    mysqlFixture = await engines[1][1]();
    mariaFixture = await engines[0][1]();
    shell = workstation(folder, new Map());
    api = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree);
    const storage = { scheme: 'file', fsPath: path.join(folder, 'global-storage') };
    const files = createManagedConsoleFiles(storage);
    const profiles = [mysqlFixture, mariaFixture].map((fixture, index) =>
      ({ ...fixture.config, password: undefined, id: randomUUID(), name: index ? 'Maria plan' : 'MySQL plan' }));
    const configs = [mysqlFixture, mariaFixture].map((fixture, index) => identifyConnection(fixture.config, profiles[index]));
    await api.connectMysql(configs[0]);
    const entries = [];
    for (const [index, config] of configs.entries()) {
      const file = await files.createConsole(profiles[index].id);
      await fs.writeFile(file, 'SELECT DATABASE() AS current_schema;\n');
      const address = shell.vscode.Uri.file(file);
      const opened = await api.openProfileConsole(config, { fileUri: address.toString() });
      const document = await shell.vscode.workspace.openTextDocument(address);
      entries.push({ document, opened, target: api.captureExplainTarget(document) });
      assert.equal(api.managedConsoleSession(address).sessionId, opened.sessionId);
    }
    assert.notEqual(entries[0].target.sessionId, entries[1].target.sessionId);
    for (const [index, entry] of entries.entries()) {
      const plan = await api.explainQueryPlan('SELECT DATABASE() AS current_schema',
        { sourceDocument: entry.document, target: entry.target });
      assert.equal(plan.engine, index ? 'mariadb' : 'mysql');
      assert.equal(plan.database, configs[index].database);
      const measured = await api.measureQueryPlan('SELECT 1', {
        confirmed: true, sourceDocument: entry.document, target: entry.target
      });
      assert.equal(measured.engine, index ? 'mariadb' : 'mysql');
      assert.equal(measured.database, configs[index].database);
      assert.equal(measured.measured, true);
      // A separate connection cannot see the temporary table. Give the
      // same name a different column on each console.
      const field = index ? 'maria_id' : 'mysql_id';
      const editor = await shell.vscode.window.showTextDocument(entry.document);
      entry.document.text = `CREATE TEMPORARY TABLE plan_local AS SELECT 1 AS ${field} UNION ALL SELECT 2;`;
      entry.document.version++;
      editor.selection = { isEmpty: true, active: 0, start: 0, end: 0 };
      const created = await shell.run('rocketbrain.runQuery');
      const creation = api.results().find(row => row.id === created);
      assert.ok(creation?.result, creation?.error || 'Temporary table creation failed');
      entry.document.text = `SELECT ${field} FROM plan_local ORDER BY ${field};`;
      entry.document.version++;
      entry.target = api.captureExplainTarget(entry.document);
      const options = { sourceDocument: entry.document, target: entry.target, operationsTree: true };
      const local = await api.explainQueryPlan(entry.document.text, options);
      const actual = await api.measureQueryPlan(entry.document.text, { ...options, confirmed: true });
      for (const report of [local, actual]) {
        assert.equal(report.engine, index ? 'mariadb' : 'mysql');
        assert.match(report.raw, /plan_local/i);
        if (!index) {
          assert.equal(report.nodes[0].name, 'Select');
          assert.ok(report.nodes.some(n => n.params?.includes('plan_local')));
        }
      }
      const after = api.captureExplainTarget(entry.document);
      assert.equal(after.connectionId, entry.target.connectionId);
      assert.equal(api.sessions().find(row => row.id === after.sessionId).inTransaction, false);
      const listed = await shell.run('rocketbrain.runQuery');
      const listedRows = api.results().find(row => row.id === listed)?.result?.rows;
      // A UNION of integer constants can produce BIGINT, read losslessly as text.
      assert.deepEqual(listedRows?.map(row => row.map(String)), [['1'], ['2']]);
      entry.document.text = 'SELECT DATABASE() AS current_schema;\n';
      entry.document.version++;
      entry.target = api.captureExplainTarget(entry.document);
    }
    shell.vscode.window.withProgress = async (_options, run) => run({}, { isCancellationRequested: false });
    let webviewOpened = 0;
    shell.vscode.window.createWebviewPanel = () => {
      webviewOpened++;
      return ({
      webview: { html: '', onDidReceiveMessage: () => ({ dispose() {} }) },
      onDidDispose: () => ({ dispose() {} }), dispose() {}
      });
    };
    registerExplainPlans(shell.context, shell.vscode, { database: api });
    const editor = await shell.vscode.window.showTextDocument(entries[1].document);
    editor.selection = { isEmpty: true, active: 0, start: 0, end: 0 };
    const commandPlan = await shell.run('rocketbrain.sql.explainVisual', entries[1].document.uri);
    assert.equal(commandPlan?.engine, 'mariadb', shell.errors.at(-1) || 'The SQL console Explain Plan command failed.');
    assert.equal(commandPlan.database, configs[1].database);
    assert.equal(api.activeConnectionProfile().id, profiles[0].id);
    const warningsBefore = shell.warnings.length;
    const commandMeasured = await shell.run('rocketbrain.sql.measurePlan', entries[1].document.uri);
    assert.equal(commandMeasured?.engine, 'mariadb', shell.errors.at(-1) || 'The SQL console Explain Analyse command failed.');
    assert.equal(commandMeasured.measured, true);
    assert.equal(commandMeasured.database, configs[1].database);
    assert.equal(shell.warnings.length, warningsBefore,
      'the observed managed-console Analyse action runs without an extra approval popup');
    assert.equal(webviewOpened, 1,
      'managed Explain Analyse publishes only the lower Query Plan, not an extra side panel');
    assert.equal(api.activeConnectionProfile().id, profiles[0].id);
    await assert.rejects(api.explainQueryPlan('SELECT 1', { sourceDocument: entries[1].document }),
      /dedicated profile target is missing/);
    await assert.rejects(api.measureQueryPlan('SELECT 1', { confirmed: true, sourceDocument: entries[1].document }),
      /dedicated profile target is missing/);
    await assert.rejects(api.measureQueryPlan('SELECT 1', {
      confirmed: true, sourceDocument: entries[1].document, target: entries[0].target
    }), /dedicated profile connection changed/);
    await assert.rejects(api.explainQueryPlan('SELECT 1',
      { sourceDocument: entries[1].document, target: entries[0].target }), /dedicated profile connection changed/);
    let checks = 0;
    await assert.rejects(api.explainQueryPlan('SELECT 1', {
      sourceDocument: entries[1].document, target: entries[1].target,
      beforeDispatch: () => { if (++checks === 2) entries[1].document.version++; }
    }), /dedicated profile connection changed/);
    assert.equal(checks, 2, 'the changed document is rejected before EXPLAIN dispatch');
    let measureChecks = 0;
    const refreshedTarget = api.captureExplainTarget(entries[1].document);
    await assert.rejects(api.measureQueryPlan('SELECT 1', {
      confirmed: true, sourceDocument: entries[1].document, target: refreshedTarget,
      beforeDispatch: () => { if (++measureChecks === 2) entries[1].document.version++; }
    }), /dedicated profile connection changed/);
    assert.equal(measureChecks, 2, 'a changed document is rejected before measurement dispatch');
  } finally {
    await api?.dispose();
    await mariaFixture?.stop();
    await mysqlFixture?.stop();
    const actual = await fs.realpath(folder);
    assert.equal(path.dirname(actual), await fs.realpath(os.tmpdir()));
    assert.match(path.basename(actual), /^rocketbrain-managed-console-plan-/);
    await fs.rm(actual, { recursive: true, force: true });
  }
});
