'use strict';

const { randomUUID } = require('node:crypto');
const { tableLayoutConnectionKey } = require('./result-layouts');
const { isSqlFile } = require('./sql-file-move');

const storageKey = 'rocketbrain.databaseScriptConfigurations.v1';
// The SQL typed in a Database Script is read from here; an untitled document would open as an editor tab.
const scriptScheme = 'rocketbrain-database-script';
const commands = {
  runContext: 'rocketbrain.sql.runContextConfiguration',
  pick: 'rocketbrain.sql.pickRunConfiguration',
  runPickedFile: 'rocketbrain.sql.runPickedFile'
};

function registerSqlRunConfigurations(context, vscode, { database, dbConnections, sqlScripts }) {
  let disposed = false;
  let active;
  let handling = false;
  let moving;
  let updatingMoves = false;
  const renames = [];
  const trusted = () => {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust the workspace to run a database script configuration.');
  };
  function capture(document) {
    if (document?.languageId !== 'sql' || document.isClosed || !['file', 'untitled', scriptScheme].includes(document.uri.scheme) ||
        database.isProfileSql(document)) throw Error('Open SQL in a file or scratch editor that uses the active data source.');
    const { version } = document;
    return { document, assertCurrent() {
      if (document.isClosed || document.version !== version || database.isProfileSql(document)) {
        throw Error('A configured SQL document changed. Start the run again.');
      }
    } };
  }

  function configurations() {
    const rows = context.workspaceState.get(storageKey, []);
    return Array.isArray(rows) ? rows.filter(row => row?.id && typeof row.name === 'string' && Array.isArray(row.files) && row.target?.schema) : [];
  }

  function planFileMove(source, destination) {
    const raw = context.workspaceState.get(storageKey, []);
    if (!Array.isArray(raw)) throw Error('The saved script configuration store is unavailable.');
    const from = source.toString(), to = destination.toString(), names = [];
    const rows = raw.map(row => {
      if (!Array.isArray(row?.files) || !row.files.includes(from)) return row;
      if (typeof row.name === 'string') names.push(row.name);
      return { ...row, files: [...new Set(row.files.map(file => file === from ? to : file))] };
    });
    return { from, to, names, before: JSON.stringify(raw), after: JSON.stringify(rows), rows };
  }

  function reserveFileMove(plan) {
    trusted();
    const current = () => JSON.stringify(context.workspaceState.get(storageKey, []));
    if (handling || moving || updatingMoves || plan.before !== current()) {
      throw Error('A database script configuration is being edited, running or changed. Review the move again.');
    }
    moving = plan;
    return {
      async commit() {
        trusted();
        if (moving !== plan || plan.before !== current()) throw Error('The saved script configurations changed.');
        if (plan.before !== plan.after) await context.workspaceState.update(storageKey, plan.rows);
      },
      async rollback() {
        if (moving === plan && plan.before !== plan.after && current() === plan.after) {
          await context.workspaceState.update(storageKey, JSON.parse(plan.before));
        }
      },
      dispose() { if (moving === plan) moving = undefined; void updateRenamedFiles(); }
    };
  }

  async function updateRenamedFiles() {
    if (disposed || handling || moving || updatingMoves || !renames.length) return;
    updatingMoves = true;
    try {
      while (!disposed && renames.length) {
        const { oldUri, newUri } = renames.shift();
        const plan = planFileMove(oldUri, newUri);
        if (plan.before !== plan.after) await context.workspaceState.update(storageKey, plan.rows);
      }
    } catch (error) { await vscode.window.showErrorMessage('Could not update SQL script configuration paths: ' + error.message); }
    finally { updatingMoves = false; }
  }

  function profiles() {
    return dbConnections.list().map(row => ({
      label: row.profile.name, description: row.profile.database,
      target: { profileId: row.id, revision: row.revision, schema: row.profile.database,
        connection: tableLayoutConnectionKey(row.profile, row.profile) }
    })).filter(({ target }) => target.schema && target.connection);
  }

  function liveTarget() {
    const live = database.liveCatalogIdentity();
    if (!live) return;
    const metadata = database.savedQueryTarget();
    return { ...live, profileId: metadata.profile?.id, label: metadata.label };
  }

  function matches(target, live) {
    return live?.database === target.schema && live.connection === target.connection && (!target.profileId || live.profileId === target.profileId);
  }

  function assertProfile(target) {
    if (target.profileId && !profiles().some(({ target: profile }) => profile.profileId === target.profileId &&
        profile.revision === target.revision && profile.schema === target.schema && profile.connection === target.connection)) {
      throw Error('The configured data source changed. Choose its current profile in Edit Configurations.');
    }
  }

  async function ensureTarget(target) {
    assertProfile(target);
    let live = liveTarget();
    if (!matches(target, live) && target.profileId) {
      await vscode.commands.executeCommand('rocketbrain.connections.connect', target.profileId);
      trusted();
      assertProfile(target);
      live = liveTarget();
    }
    if (!matches(target, live)) throw Error('Connect to the configured data source and schema before running this script.');
    return live;
  }

  function validateFiles(uris) {
    const files = [...new Set(uris.map(uri => uri.toString()))];
    if (!files.length || files.length > 16 || uris.some(uri => uri.scheme !== 'file' || !/\.sql$/i.test(uri.path) ||
        !vscode.workspace.getWorkspaceFolder(uri))) throw Error('Choose one to sixteen .sql files in this workspace.');
    return files;
  }

  function chooseTarget(previous) {
    const selectedProfiles = profiles();
    const live = liveTarget();
    if (live && !selectedProfiles.some(({ target }) => matches(target, live))) {
      selectedProfiles.unshift({ label: live.label, description: live.database,
        target: { schema: live.database, connection: live.connection } });
    }
    if (!selectedProfiles.length) throw Error('Add or connect a MySQL or MariaDB data source first.');
    const preferred = selectedProfiles.findIndex(({ target }) => previous && target.profileId === previous.profileId &&
      target.schema === previous.schema && target.connection === previous.connection);
    if (preferred > 0) selectedProfiles.unshift(...selectedProfiles.splice(preferred, 1));
    return vscode.window.showQuickPick(selectedProfiles, { title: 'Target Data Source / Schema' });
  }

  async function saveConfiguration(previous) {
    const editor = vscode.window.activeTextEditor?.document;
    const name = await vscode.window.showInputBox({ title: previous ? 'Edit Database Script Configuration' : 'New Database Script Configuration',
      value: previous?.name ?? (editor?.languageId === 'sql' && editor.uri.scheme === 'file' ? editor.uri.path.split('/').at(-1) : ''),
      validateInput: value => /^[^\x00-\x1f\x7f]{1,100}$/.test(value.trim()) ? undefined : 'Enter a name of up to 100 characters.' });
    if (!name?.trim()) return;
    const destination = await chooseTarget(previous?.target);
    if (!destination) return;
    const actions = [{ label: 'Choose SQL Files' }];
    if (previous) actions.unshift({ label: 'Keep Existing Script Files', files: previous.files });
    if (editor?.languageId === 'sql' && editor.uri.scheme === 'file' && vscode.workspace.getWorkspaceFolder(editor.uri)) {
      actions.push({ label: 'Use Current SQL File', files: [editor.uri.toString()] });
    }
    const filesAction = await vscode.window.showQuickPick(actions, { title: 'Script Files' });
    if (!filesAction) return;
    let files = filesAction.files;
    if (!files) {
      const uris = await vscode.window.showOpenDialog({ title: 'Choose SQL Script Files', canSelectMany: true, filters: { SQL: ['sql'] } });
      if (!uris?.length) return;
      files = validateFiles(uris);
    } else validateFiles(files.map(uri => vscode.Uri.parse(uri)));
    trusted();
    assertProfile(destination.target);
    const rows = configurations();
    if (!previous && rows.length >= 64) throw Error('Remove a run configuration before saving more than 64.');
    if (rows.some(row => row.id !== previous?.id && row.name.toLowerCase() === name.trim().toLowerCase())) {
      throw Error('This workspace already has a run configuration with that name.');
    }
    const configuration = { id: previous?.id ?? randomUUID(), name: name.trim(), target: destination.target, files };
    await context.workspaceState.update(storageKey, [...rows.filter(row => row.id !== configuration.id), configuration]);
    return configuration;
  }

  async function edit() {
    const options = [{ label: 'New Database Script Configuration' }];
    for (const row of configurations()) options.push({ label: row.name, description: row.target.schema, configuration: row });
    const chosen = await vscode.window.showQuickPick(options, { title: 'Edit Database Script Configurations' });
    if (!chosen) return;
    const previous = chosen.configuration;
    if (!previous) return saveConfiguration();
    const action = await vscode.window.showQuickPick(['Edit Configuration', 'Remove Configuration'], { title: previous.name });
    if (action === 'Edit Configuration') return saveConfiguration(previous);
    if (action === 'Remove Configuration') {
      trusted();
      await context.workspaceState.update(storageKey, configurations().filter(row => row.id !== previous.id));
    }
  }

  async function run(title, documents, origin, expectedTarget) {
    const controller = new AbortController();
    active = controller;
    const assertCurrent = () => {
      trusted();
      controller.signal.throwIfAborted();
      const live = liveTarget();
      if (!live || live.epoch !== origin.epoch || live.connection !== origin.connection || live.database !== origin.database) {
        throw Error('The database connection changed. Start the run again.');
      }
      if (expectedTarget) assertProfile(expectedTarget);
      for (const frame of documents) frame.assertCurrent();
    };
    try {
      return await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true }, async (progress, token) => {
        const cancel = () => controller.abort();
        if (token.isCancellationRequested) cancel();
        const listener = token.onCancellationRequested(cancel);
        const results = [];
        try {
          for (const [index, frame] of documents.entries()) {
            assertCurrent();
            progress.report({ message: `${index + 1} / ${documents.length} · ${frame.document.uri.path.split('/').at(-1)}` });
            const result = await sqlScripts.runDocument(frame.document, assertCurrent, controller.signal);
            if (result) results.push(result);
            if (!result || result.state !== 'completed') break;
          }
          return results;
        } finally { listener.dispose(); }
      });
    } finally { active = undefined; }
  }

  async function runSaved(configuration) {
    const uris = configuration.files.map(file => vscode.Uri.parse(file));
    const documents = [];
    for (const file of validateFiles(uris)) documents.push(capture(await vscode.workspace.openTextDocument(vscode.Uri.parse(file))));
    trusted();
    const origin = await ensureTarget(configuration.target);
    return run(configuration.name, documents, origin, configuration.target);
  }

  async function runCurrent(frame, title = 'Run Current SQL File') {
    let origin = liveTarget();
    if (origin) return run(title, [frame], origin);
    const selected = await chooseTarget();
    if (!selected) return;
    trusted();
    frame.assertCurrent();
    origin = await ensureTarget(selected.target);
    return run(title, [frame], origin, selected.target);
  }

  async function runPickedFile(contextUri) {
    const uris = contextUri?.scheme === 'file' ? [contextUri] : await vscode.window.showOpenDialog({
      title: 'Run SQL Script', canSelectMany: false,
      canSelectFiles: true, canSelectFolders: false, filters: { SQL: ['sql'] }, openLabel: 'Run' });
    if (!uris?.length) return;
    if (uris.length !== 1) throw Error('Choose one SQL script file.');
    const [file] = validateFiles(uris);
    const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(file));
    return runCurrent(capture(document), 'Run SQL Script · ' + document.uri.path.split('/').at(-1));
  }

  async function runContext() {
    const document = vscode.window.activeTextEditor?.document;
    if (!document || document.languageId !== 'sql') return;
    const uri = document.uri.toString();
    const saved = configurations().filter(item => item.files.includes(uri));
    if (saved.length === 1) return runSaved(saved[0]);
    if (saved.length > 1) return pick(saved, false);
    return runCurrent(capture(document));
  }

  async function pick(rows = configurations(), includeActions = true) {
    const choices = rows.map(configuration => ({ label: configuration.name, description: configuration.target.schema, configuration }));
    if (includeActions) {
      const document = vscode.window.activeTextEditor?.document;
      if (document?.languageId === 'sql' && ['file', 'untitled'].includes(document.uri.scheme) && !database.isProfileSql(document)) {
        choices.push({ label: 'Current SQL File', frame: capture(document) });
      }
      choices.push({ label: 'Run SQL Script…', runFile: true });
      choices.push({ label: '0. Edit Configurations…' });
    }
    const selected = await vscode.window.showQuickPick(choices, { title: 'Run', matchOnDescription: true });
    if (!selected) return;
    trusted();
    if (selected.configuration) return runSaved(selected.configuration);
    if (selected.frame) return runCurrent(selected.frame);
    if (selected.runFile) return runPickedFile();
    return edit();
  }

  // A Database Script of Run/Debug Configurations: the data sources it may name, and its run, which writes its lines to the Run tool
  // window. Each target runs the SQL in turn; the review of a script that changes data still asks first.
  const scriptRuns = {
    dataSources: () => profiles().map(({ label, target }) => ({ id: target.profileId, name: label, namespace: target.schema })),
    async run({ targets = [], scriptMode = 'text', scriptText = '', files = [], write = () => {}, signal } = {}) {
      trusted();
      if (handling || moving || updatingMoves) throw Error('Another database script is running. Start this one when it has finished.');
      handling = true;
      const typed = [];
      const when = () => { const now = new Date(), two = value => String(value).padStart(2, '0');
        return `[${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}:${String(now.getMilliseconds()).padStart(3, '0')}]`; };
      const say = (text, category) => write(`${when()} ${text}\n`, category);
      try {
        const sources = [];
        for (const wanted of targets) {
          const found = profiles().find(({ target }) => target.profileId === wanted.id);
          if (!found) throw Error('A target data source of this configuration no longer exists. Choose it again.');
          if (wanted.namespace && wanted.namespace !== found.target.schema) throw Error(`${found.label} works on ${found.target.schema} only; choose that schema.`);
          sources.push(found);
        }
        if (!sources.length) throw Error('Choose a data source to run the SQL on.');
        const scripts = [];
        if (scriptMode === 'files') {
          for (const file of files) {
            const uri = vscode.Uri.file(file);
            validateFiles([uri]);
            scripts.push({ name: file, frame: capture(await vscode.workspace.openTextDocument(uri)) });
          }
        } else {
          const key = randomUUID(); scriptTexts.set(key, scriptText); typed.push(key);
          scripts.push({ name: 'the SQL of this configuration', frame: capture(await vscode.workspace.openTextDocument(vscode.Uri.from({ scheme: scriptScheme, path: `/${key}/script.sql` }))) });
        }
        let failed = false;
        for (const source of sources) {
          say(`Connecting to ${source.label} (${source.target.schema})`);
          const origin = await ensureTarget(source.target);
          const assertCurrent = () => {
            trusted(); signal?.throwIfAborted();
            const live = liveTarget();
            if (!live || live.epoch !== origin.epoch || live.connection !== origin.connection || live.database !== origin.database) throw Error('The database connection changed. Start the run again.');
            assertProfile(source.target);
          };
          for (const { name, frame } of scripts) {
            say(`Running ${name}`);
            const started = Date.now(), result = await sqlScripts.runDocument(frame.document, () => { assertCurrent(); frame.assertCurrent(); }, signal, { quiet: true });
            if (!result) { say('Not run: the review was closed.', 'stderr'); failed = true; break; }
            for (const statement of result.statements ?? []) {
              const line = statement.sql.replace(/\s+/g, ' ').trim();
              say(line.length > 200 ? line.slice(0, 199) + '…' : line);
              if (statement.status === 'failed') say(statement.error || 'The statement failed.', 'stderr');
              else if (statement.status === 'completed') say(`  done in ${Math.round(statement.durationMs)} ms${statement.affectedRows ? `, ${count(statement.affectedRows, 'row')} changed` : statement.rowCount ? `, ${count(statement.rowCount, 'row')}` : ''}`);
            }
            const all = result.completed + result.failed + result.notRun;
            say(`${result.completed} of ${count(all, 'statement')} ran in ${Math.round(result.durationMs ?? Date.now() - started)} ms${result.failed ? `, ${result.failed} failed` : ''}${result.notRun ? `, ${result.notRun} not run` : ''}`);
            if (result.state !== 'completed') { failed = true; break; }
          }
          if (failed) break;
        }
        return failed ? 1 : 0;
      } finally { handling = false; for (const key of typed) scriptTexts.delete(key); void updateRenamedFiles(); }
    }
  };
  const scriptTexts = new Map(), count = (value, word) => `${value} ${word}${value === 1 ? '' : 's'}`;
  const subscriptions = Object.entries({ runContext, pick, runPickedFile }).map(([id, action]) => vscode.commands.registerCommand(commands[id], async argument => {
    if (handling || moving || updatingMoves) return;
    handling = true;
    try { trusted(); return await (id === 'runPickedFile' ? action(argument) : action()); }
    catch (error) { if (!disposed && error.name !== 'AbortError') await vscode.window.showErrorMessage('Database Script: ' + error.message); }
    finally { handling = false; void updateRenamedFiles(); }
  }));
  if (vscode.workspace.onDidRenameFiles) subscriptions.push(vscode.workspace.onDidRenameFiles(event => {
    if (!vscode.workspace.isTrusted) return;
    for (const file of event.files) {
      if (isSqlFile(file.oldUri) && isSqlFile(file.newUri) && vscode.workspace.getWorkspaceFolder(file.newUri) &&
          !(moving?.from === file.oldUri.toString() && moving?.to === file.newUri.toString())) renames.push(file);
    }
    void updateRenamedFiles();
  }));
  if (vscode.workspace.registerTextDocumentContentProvider) subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(scriptScheme, { provideTextDocumentContent: uri => scriptTexts.get(uri.path.split('/')[1]) ?? '' }));
  return { planFileMove, reserveFileMove, scriptRuns, dispose() {
    disposed = true; active?.abort(); renames.length = 0;
    for (const subscription of subscriptions) subscription.dispose();
  } };
}

module.exports = { registerSqlRunConfigurations };
