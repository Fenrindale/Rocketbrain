'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const vscode = require('vscode');

const root = process.env.RB_DESKTOP_SMOKE_ROOT;
const databaseOnly = process.env.RB_DESKTOP_SMOKE_DB_ONLY === '1';
const ideSource = process.env.RB_DESKTOP_SMOKE_IDE_SOURCE;
const siblingSource = process.env.RB_DESKTOP_SMOKE_SIBLING_SOURCE;
const extensionId = 'rocketbrain-local.rocketbrain';
const configurationName = 'Desktop smoke · Java App';
const write = (name, value) => fs.writeFileSync(path.join(root, name), JSON.stringify(value), { flag: 'wx' });

async function waitFor(action, milliseconds, message) {
  const deadline = Date.now() + milliseconds;
  for (;;) {
    const result = await action();
    if (result) return result;
    if (Date.now() >= deadline) throw Error(message);
    await delay(100);
  }
}

async function connectFixture(api) {
  const active = await fs.promises.readFile(path.join(root, 'db-connection.json'), 'utf8');
  const sql = JSON.parse(active);
  assert.equal(sql.host, '127.0.0.1');
  assert.equal(sql.database, 'rocketbrain_fixture');
  const siblingDatabase=process.env.RB_DESKTOP_SMOKE_SQL_PROFILE_SCHEMA;
  if (siblingDatabase) assert.equal(siblingDatabase,'rocketbrain_related');
  await api.connectMysql(sql);
  if (ideSource) {
    for (const name of [ideSource, siblingSource].filter(Boolean)) {
      await api.dbConnections.save({
        profile: { id: randomUUID(), name, group: '', color: 'none', host: sql.host,
          port: sql.port, user: sql.user, database: name===siblingSource && siblingDatabase ? siblingDatabase : sql.database, tls: { mode: 'disabled' } },
        password: sql.password, rememberPassword: true,
      });
    }
    await api.dbSessionTools.setQueryHistoryEnabled(true);
  }
}

function writeReady(extension, relative, api) {
  write('ready.json', { vscode: vscode.version, extension: extension.packageJSON.version,
    bundled: true, extensionPath: relative, jdt: api.java.getState().state });
}

function awaitQuitSignal() {
  return waitFor(() => fs.existsSync(path.join(root, 'quit')), 180000, 'The owned desktop test did not finish.');
}

function observeMavenBuildTasks(context, workbench, project) {
  const file = path.join(root, 'java-build-events.jsonl');
  const tasks = new Map([
    [project.name + ' · compile', 'compile'],
    [project.name + ' · clean test-compile', 'rebuild']
  ]);
  function record(event, stage) {
    const task = event.execution?.task, id = task?.definition?.id;
    const target = tasks.get(task?.name);
    if (!target || task.source !== 'Rocketbrain' || task.definition?.type !== 'rocketbrain-java-workbench' ||
        task.definition.tool !== 'maven' || typeof id !== 'string' ||
        !/^[a-f0-9-]{36}$/i.test(id) || task.scope?.uri?.scheme !== 'file' ||
        path.relative(project.root, task.scope.uri.fsPath)) return;
    fs.appendFileSync(file, JSON.stringify({id,target,stage, ...(stage === 'process-end' && {
      exitCode: event.exitCode ?? null
    })}) + '\n');
    if (stage === 'end') {
      void waitFor(() => !workbench.getSnapshot().taskRunning, 8000,
        'The Java workbench did not become idle after the Maven task ended.')
        .then(() => fs.appendFileSync(file, JSON.stringify({id,target,stage:'workbench-idle'}) + '\n'))
        .catch(() => fs.appendFileSync(file, JSON.stringify({id,target,stage:'workbench-busy'}) + '\n'));
    }
  }
  context.subscriptions.push(
    vscode.tasks.onDidStartTaskProcess(event => record(event, 'start')),
    vscode.tasks.onDidEndTaskProcess(event => record(event, 'process-end')),
    vscode.tasks.onDidEndTask(event => record(event, 'end'))
  );
}

async function prepareOracleDriver(context, api) {
  const source = process.env.RB_DESKTOP_ORACLE_FIXTURE_DIR;
  const draft = await api.jdbc.prepare({ name: 'Owned Oracle Probe JDBC',
    jar: path.join(source, 'ojdbc17-23.26.4.0.0.jar'), driverClass: 'oracle.jdbc.OracleDriver', libraries: [] });
  assert.equal(draft.sha256, '2ba32dbf0a3a51f5690416c1225f26a5f9c190589bf9a23c8c1b54b9aaef167e');
  await api.jdbc.save(draft.id, true);
  const record = value => fs.appendFileSync(path.join(root, 'oracle-debug-events.jsonl'), JSON.stringify(value) + '\n');
  const oracleSelection = process.env.RB_DESKTOP_SMOKE_ORACLE_FOCUS === 'selection' ?
    'v_total * 3' : undefined;
  if (oracleSelection) context.subscriptions.push(vscode.window.onDidChangeTextEditorSelection(event => {
    if (path.basename(event.textEditor.document.uri.fsPath) === 'RB_PROBE_CALCULATE.sql' &&
        event.selections.length === 1 && event.textEditor.document.getText(event.selections[0]) === oracleSelection) {
      record({ oracleSelectedExpression: true });
    }
  }));
  context.subscriptions.push(vscode.debug.registerDebugAdapterTrackerFactory('rocketbrain-oracle-probe', {
    createDebugAdapterTracker() {
      const selections = new Set();
      return { onWillReceiveMessage(message) {
        if (oracleSelection && message.type === 'request' && message.command === 'evaluate' &&
            message.arguments?.context === 'hover' && message.arguments?.expression === oracleSelection) selections.add(message.seq);
      }, onDidSendMessage(message) {
        if (message.type === 'response' && selections.delete(message.request_seq)) {
          record({ oracleQuickEvaluate: message.success === true && message.body?.result === '21' });
        }
        if (message.type === 'response' && message.command === 'stackTrace' && message.success) {
          const frame = message.body?.stackFrames?.[0];
          if (frame) record({ frame: frame.name.split('.').at(-1), line: frame.line });
        } else if (message.type === 'event' && message.event === 'stopped') record({ stop: message.body.reason });
        else if (process.env.RB_DESKTOP_SMOKE_ORACLE_PROPERTIES === '1' && message.type === 'event' &&
            message.event === 'output' && message.body?.category === 'console' &&
            /^rb_property_probe_total=[0-9]+\n$/u.test(message.body.output)) {
          record({ oracleBreakpointLog: message.body.output.trimEnd() });
        }
      } };
    }
  }), vscode.debug.onDidTerminateDebugSession(session => {
    if (session.type === 'rocketbrain-oracle-probe') record({ terminated: true });
  }));
}

exports.activate = async context => {
  try {
    await exercise(context);
  } catch (error) {
    write('driver-error.json', { message: error.message });
    throw error;
  }
};

async function exercise(context) {
  const extension = vscode.extensions.getExtension(extensionId);
  const api = await extension.activate();
  const appRoot = fs.realpathSync(vscode.env.appRoot);
  const extensionRoot = fs.realpathSync(extension.extensionPath);
  const relative = path.relative(path.join(appRoot, 'extensions'), extensionRoot);
  assert.ok(relative && !relative.startsWith('..') && !path.isAbsolute(relative),
    'Rocketbrain must be bundled in the installed desktop application.');

  if (databaseOnly) {
    if (process.env.RB_DESKTOP_SMOKE_UI_DB_CONNECT !== '1') await connectFixture(api);
    if (process.env.RB_DESKTOP_SMOKE_TARGET_014 === 'oracle-debug') await prepareOracleDriver(context, api);
    writeReady(extension, relative, api);
    await awaitQuitSignal();
    await vscode.commands.executeCommand('workbench.action.quit');
    return;
  }

  const workspace = vscode.workspace.workspaceFolders[0].uri;
  const app = vscode.Uri.joinPath(workspace, 'src/main/java/dev/rocketbrain/App.java');
  const document = await vscode.workspace.openTextDocument(app);
  await vscode.window.showTextDocument(document, { preview: false });
  const call = document.getText().indexOf('greeter.greet') + 'greeter.gr'.length;
  assert.ok(call > 'greeter.gr'.length);
  await waitFor(async () => {
    const definitions = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', app, document.positionAt(call));
    return definitions?.some(hit => (hit.targetUri || hit.uri).path.endsWith('/Greeter.java'));
  }, 75000, 'JDT did not resolve the owned Java fixture.');

  const project = await waitFor(async () => {
    try {
      const snapshot = await api.java.workbench.refresh();
      return snapshot.projects.find(item => item.tool === 'maven');
    } catch (error) {
      if (!String(error.message).startsWith('Java project metadata timed out.')) throw error;
      return undefined;
    }
  }, 90000, 'The Maven fixture metadata was not imported.');
  if (process.env.RB_DESKTOP_SMOKE_TARGET_018 === 'java-build') observeMavenBuildTasks(context, api.java.workbench, project);
  await api.java.workbench.saveRunConfiguration({
    projectUri: project.uri, mainClass: 'dev.rocketbrain.App', name: configurationName
  });

  const sessionModes = new Map();
  const ended = new Set();
  if (process.env.RB_DESKTOP_SMOKE_TARGET_018 === 'java-launch-debug') {
    const greeter = vscode.Uri.joinPath(workspace, 'src/main/java/dev/rocketbrain/Greeter.java');
    const source = await vscode.workspace.openTextDocument(greeter);
    const offset = source.getText().indexOf('return "Hello " + name');
    assert.ok(offset >= 0, 'The owned Java breakpoint fixture is missing its executable return.');
    const line = source.positionAt(offset).line;
    const atReturn = item => item instanceof vscode.SourceBreakpoint &&
      item.location.uri.toString() === greeter.toString() && item.location.range.start.line === line;
    context.subscriptions.push(vscode.debug.onDidChangeBreakpoints(event => {
      if (event.added.some(atReturn)) write('greeter-breakpoint-added.json', { line, enabled: true });
      if (event.removed.some(atReturn)) write('greeter-breakpoint-removed.json', { line, enabled: false });
    }));
  }
  context.subscriptions.push(vscode.debug.onDidStartDebugSession(session => {
    if (session.type === 'rocketbrain-java' && session.name === configurationName) {
      sessionModes.set(session.id, session.configuration.noDebug ? 'run' : 'debug');
    }
  }), vscode.debug.registerDebugAdapterTrackerFactory('rocketbrain-java', {
    createDebugAdapterTracker(session) {
      if (session.name !== configurationName) return;
      return {
        onDidSendMessage(message) {
          if (process.env.RB_DESKTOP_SMOKE_TARGET_012 === 'java-force' && message.type === 'response' &&
              message.command === 'rocketbrain/forceRunToCursor' && message.success) {
            const pending = message.body?.pendingClassPreparation;
            if (typeof pending === 'boolean') write('force-cursor-' + (pending ? 'pending' : 'loaded') + '.json', { pending });
          }
          if (message.type !== 'event') return;
          const mode = session.configuration.noDebug ? 'run' : 'debug';
          if (mode === 'run' && message.event === 'output' && /Hello Rocketbrain/.test(message.body?.output || '')) {
            if (!fs.existsSync(path.join(root, 'run-output.json'))) write('run-output.json', { mode, greeting: true });
          }
          if (mode === 'debug' && message.event === 'stopped' && message.body?.reason === 'breakpoint') {
            if (!fs.existsSync(path.join(root, 'debug-stopped.json'))) write('debug-stopped.json', { mode, reason: 'breakpoint' });
          }
        }
      };
    }
  }), vscode.debug.onDidTerminateDebugSession(session => {
    const mode = sessionModes.get(session.id);
    if (!mode || ended.has(mode)) return;
    ended.add(mode);
    write(mode + '-ended.json', { mode, requested: true, terminated: true });
  }));

  const forceExecution = process.env.RB_DESKTOP_SMOKE_TARGET_012 === 'java-force';
  const offsets = forceExecution ? ['FORCE_STEP_ORIGIN','FORCE_METHOD_BREAKPOINT','FORCE_CURSOR_DESTINATION','FORCE_COLD_ORIGIN']
    .map(marker => document.getText().indexOf(marker)) : [call];
  assert(offsets.every(offset => offset >= 0), 'The owned Java breakpoint fixture is missing a marker.');
  const breakpoints = offsets.map(offset => new vscode.SourceBreakpoint(new vscode.Location(app,
    new vscode.Position(document.positionAt(offset).line, 0)), true));
  if (process.env.RB_DESKTOP_SMOKE_TARGET_013 === 'java-context') {
    const target = vscode.Uri.joinPath(workspace, 'src/main/java/dev/rocketbrain/ContextRun.java');
    const source = await vscode.workspace.openTextDocument(target);
    const offset = source.getText().indexOf('System.out.println(message)');
    assert.ok(offset >= 0, 'The owned Java context fixture is missing its breakpoint line.');
    breakpoints.push(new vscode.SourceBreakpoint(new vscode.Location(target,
      new vscode.Position(source.positionAt(offset).line, 0)), true));
  }
  vscode.debug.addBreakpoints(breakpoints);
  await connectFixture(api);
  await vscode.window.showTextDocument(document, { preview: false });
  writeReady(extension, relative, api);
  await awaitQuitSignal();
  vscode.debug.removeBreakpoints(breakpoints);
  await vscode.commands.executeCommand('workbench.action.quit');
}
