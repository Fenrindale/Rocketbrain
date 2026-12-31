'use strict';

const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { createScriptRuns } = require('./script-runs-vscode');
const { tableLayoutConnectionKey } = require('./result-layouts');
const { NAMES, sqlFilesOf } = require('../inspections/sql-files');
const { isSqlFile } = require('./sql-file-move');

const storageKey = 'rocketbrain.databaseScriptConfigurations.v1';
const commands = {
  runContext: 'rocketbrain.sql.runContextConfiguration',
  modifyContext: 'rocketbrain.sql.modifyContextConfiguration',
  pick: 'rocketbrain.sql.pickRunConfiguration',
  runPickedFile: 'rocketbrain.sql.runPickedFile',
  runOnSource: 'rocketbrain.sql.runScriptOnSource'
};

function registerSqlRunConfigurations(context, vscode, { database, dbConnections, places, runTask, runs = () => undefined, filesSelection = () => undefined }) {
  let disposed = false;
  let handling = false;
  let moving;
  let updatingMoves = false;
  const renames = [];
  const trusted = () => {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust the workspace to run a database script configuration.');
  };
  // A file with a data source runs like one without: its configuration asks for the data source (docs/desktop-04550-documentation-under-mouse.md).
  const runnable = document => document?.languageId === 'sql' && !document.isClosed && ['file', 'untitled'].includes(document.uri.scheme) && (!database.isProfileSql(document) || database.isAttachedSql?.(document) === true);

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

  function validateFiles(uris) {
    const files = [...new Set(uris.map(uri => uri.toString()))], { isSqlFile: isSql } = sqlFilesOf(vscode);
    if (!files.length || files.length > 16 || uris.some(uri => uri.scheme !== 'file' || !isSql(uri.fsPath) ||
        !vscode.workspace.getWorkspaceFolder(uri))) throw Error('Choose one to sixteen SQL files in this workspace.');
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
      const uris = await vscode.window.showOpenDialog({ title: 'Choose SQL Script Files', canSelectMany: true, filters: { SQL: [...NAMES] } });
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

  async function runSaved({ name, target, files }) {
    const paths = validateFiles(files.map(file => vscode.Uri.parse(file))).map(file => vscode.Uri.parse(file).fsPath);
    assertProfile(target);
    if (!target.profileId) throw Error('The configured data source changed. Choose its current profile in Edit Configurations.');
    return scriptRuns.runFiles({ id: target.profileId, namespace: target.schema }, paths, name);
  }

  function runCurrent(document) {
    if (!runnable(document)) throw Error('Open SQL in a file or scratch editor that is not a console.');
    return document.uri.scheme === 'file' ? scriptRuns.runPicked(document.uri) : scriptRuns.runText(document.getText(), document.uri.path.split('/').at(-1) || 'SQL');
  }

  // Run Current File works on the editor, or on the file of a tab or of a Files row it was chosen from; the key of Files gives { files: true }.
  async function contextDocument(argument) {
    if (argument?.files === true && filesSelection()?.kind !== 'file') return;
    const chosen = argument?.files === true ? filesSelection()?.resourceUri : argument?.resourceUri ?? argument, given = typeof chosen?.scheme === 'string' && typeof chosen.fsPath === 'string' ? chosen : undefined;
    const document = given ? await vscode.workspace.openTextDocument(given) : vscode.window.activeTextEditor?.document;
    return document?.languageId === 'sql' ? document : undefined;
  }

  async function runContext(argument) {
    const document = await contextDocument(argument);
    if (!document) return;
    const uri = document.uri.toString();
    const saved = configurations().filter(item => item.files.includes(uri));
    if (saved.length === 1) return runSaved(saved[0]);
    if (saved.length > 1) return pick(saved, false);
    return document.uri.scheme === 'file' && runnable(document) ? runFile(document.uri) : runCurrent(document);
  }

  // A SQL file runs as a temporary Database Script configuration named by the file, as in DataGrip 2026.3. It is made with
  // "Show this page" on, so each run shows Edit Configuration first, as the original's did (docs/desktop-03500-run-current-sql-file.md);
  // with no data source to run on it opens there in any case (docs/desktop-03500-run-current-sql-file.md).
  function temporaryOf(uri) {
    const made = runs(), name = path.basename(uri.fsPath);
    if (!made) throw Error('The run configurations have not started.');
    return { made, row: made.temporary.record({ type: 'database-script', name, values: { scriptMode: 'files', files: [uri.fsPath], targets: [], showSettings: true } }) };
  }

  async function runFile(uri) {
    const { made, row } = temporaryOf(uri);
    await made.selection?.used(row.id);
    if (!row.values?.targets?.length) return vscode.commands.executeCommand('rocketbrain.desktop.runConfigurationsDialog', { selectedId: row.id, run: true });
    return made.run(row.id);
  }

  // More Run/Debug > Modify Run Configuration… opens that configuration in Edit Run Configuration without running it. It is made
  // if it was not there and stays after Cancel, and the configuration chosen in the run widget stays as it was.
  async function modifyContext(argument) {
    const document = await contextDocument(argument);
    if (!document) return;
    if (document.uri.scheme !== 'file' || !runnable(document)) throw Error('Open a SQL file that is not a console to modify its run configuration.');
    const { row } = temporaryOf(document.uri);
    return vscode.commands.executeCommand('rocketbrain.desktop.runConfigurationsDialog', { selectedId: row.id, modify: true });
  }

  async function pick(rows = configurations(), includeActions = true) {
    const choices = rows.map(configuration => ({ label: configuration.name, description: configuration.target.schema, configuration }));
    if (includeActions) {
      const document = vscode.window.activeTextEditor?.document;
      if (runnable(document)) choices.push({ label: 'Current SQL File', document });
      choices.push({ label: 'Run SQL Script…', runFile: true });
      choices.push({ label: '0. Edit Configurations…' });
    }
    const selected = await vscode.window.showQuickPick(choices, { title: 'Run', matchOnDescription: true });
    if (!selected) return;
    trusted();
    if (selected.configuration) return runSaved(selected.configuration);
    if (selected.document) return runCurrent(selected.document);
    if (selected.runFile) return scriptRuns.runPicked();
    return edit();
  }

  // Run SQL Script… and the Database Script of Run/Debug Configurations.
  const scriptRuns = createScriptRuns(vscode, { places, runTask, isReadOnly: id => database.isReadOnlySource?.(id) === true, async connect(id) {
    // The script goes to its source by the id, so the one in front stays there.
    if (database.sources?.has(id)) { await database.sources.connect(id, { front: false }); return; }
    const saved = dbConnections.list().some(row => row.id === id);
    if (saved && !(database.liveCatalogIdentity() && database.activeConnectionProfile?.()?.id === id)) await vscode.commands.executeCommand('rocketbrain.connections.connect', id);
  } });
  // SQL Scripts > Run SQL Script… of a data source in Database Explorer: DataGrip 2026.3 asked for the file with "Select Path"; the
  // files run on that data source, in the schema it works in.
  const runOnSource = item => {
    const found = item?.profileId && places.runnable().find(row => row.id === item.profileId);
    if (!found) throw Error('Select a data source in Database Explorer.');
    return scriptRuns.runOn({ id: found.id, namespace: found.schema });
  };
  const subscriptions = Object.entries({ runContext, modifyContext, pick, runPickedFile: scriptRuns.runPicked, runOnSource }).map(([id, action]) => vscode.commands.registerCommand(commands[id], async argument => {
    if (handling || moving || updatingMoves) return;
    handling = true;
    try { trusted(); return await (id === 'pick' ? action() : action(argument)); }
    catch (error) { if (!disposed && error.name !== 'AbortError') void vscode.window.showErrorMessage('Database Script: ' + error.message); }
    finally { handling = false; void updateRenamedFiles(); }
  }));
  if (vscode.workspace.onDidRenameFiles) subscriptions.push(vscode.workspace.onDidRenameFiles(event => {
    if (!vscode.workspace.isTrusted) return;
    for (const file of event.files) {
      if (isSqlFile(vscode, file.oldUri) && isSqlFile(vscode, file.newUri) && vscode.workspace.getWorkspaceFolder(file.newUri) &&
          !(moving?.from === file.oldUri.toString() && moving?.to === file.newUri.toString())) renames.push(file);
    }
    void updateRenamedFiles();
  }));
  return { planFileMove, reserveFileMove, scriptRuns, dispose() {
    disposed = true; renames.length = 0;
    for (const subscription of subscriptions) subscription.dispose();
  } };
}

module.exports = { registerSqlRunConfigurations };
