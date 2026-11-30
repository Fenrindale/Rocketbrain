'use strict';

const { randomUUID } = require('node:crypto');
const { tableLayoutConnectionKey } = require('./result-layouts');

const storageKey = 'rocketbrain.databaseScriptConfigurations.v1';
const commands = {
  runContext: 'rocketbrain.sql.runContextConfiguration',
  pick: 'rocketbrain.sql.pickRunConfiguration'
};

function registerSqlRunConfigurations(context, vscode, { database, dbConnections, sqlScripts }) {
  let disposed = false;
  let active;
  let handling = false;
  const trusted = () => {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust the workspace to run a database script configuration.');
  };
  function capture(document) {
    if (document?.languageId !== 'sql' || document.isClosed || !['file', 'untitled'].includes(document.uri.scheme) ||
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

  async function runCurrent(frame) {
    let origin = liveTarget();
    if (origin) return run('Run Current SQL File', [frame], origin);
    const selected = await chooseTarget();
    if (!selected) return;
    trusted();
    frame.assertCurrent();
    origin = await ensureTarget(selected.target);
    return run('Run Current SQL File', [frame], origin, selected.target);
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
      choices.push({ label: '0. Edit Configurations…' });
    }
    const selected = await vscode.window.showQuickPick(choices, { title: 'Run', matchOnDescription: true });
    if (!selected) return;
    trusted();
    if (selected.configuration) return runSaved(selected.configuration);
    if (selected.frame) return runCurrent(selected.frame);
    return edit();
  }

  const subscriptions = Object.entries({ runContext, pick }).map(([id, action]) => vscode.commands.registerCommand(commands[id], async () => {
    if (handling) return;
    handling = true;
    try { trusted(); return await action(); }
    catch (error) { if (!disposed && error.name !== 'AbortError') await vscode.window.showErrorMessage('Database Script: ' + error.message); }
    finally { handling = false; }
  }));
  return { dispose() { disposed = true; active?.abort(); for (const subscription of subscriptions) subscription.dispose(); } };
}

module.exports = { registerSqlRunConfigurations };
