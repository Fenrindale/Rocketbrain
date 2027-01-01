'use strict';

const { pendingKey, stageCacheInvalidation, cancelStagedCacheInvalidation } = require('./cache-invalidation');

function registerCacheRecovery(context, vscode, { java, getMode, refreshFiles = () => undefined }) {
  const subscriptions = [];
  let busy = false;
  const ready = (retry = false) => {
    if (getMode() !== 'intellij') throw Error('Switch to IntelliJ IDEA mode to repair a Java project.');
    if (!vscode.workspace.isTrusted) throw Error('Trust the project before repairing its Java index.');
    if (!vscode.workspace.workspaceFolders?.length) throw Error('Open a project before starting Repair IDE.');
    if (busy && !retry) throw Error('A Repair IDE step is already running.');
  };
  const progress = (title, action) => vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification, title, cancellable: true
  }, (_, cancellation) => action(cancellation));
  const withRetry = async (label, action) => {
    for (;;) {
      try { return await action(); }
      catch (error) {
        const choice = await vscode.window.showErrorMessage(
          `Repair IDE: ${label} failed. ${error.message}`, 'Retry', 'Close');
        if (choice !== 'Retry') return { status: 'failed', message: error.message };
        ready(true);
      }
    }
  };
  const rescan = async () => {
    const plan = await progress('Review Java project indexes', token => java.workspaceIndex.review(token));
    const approval = await vscode.window.showWarningMessage(
      `Rebuild the Java index for this workspace? ${plan.projects.length} project(s) and ${plan.inputFiles} saved input(s) were reviewed. The previous index is retained.`,
      { modal: true }, 'Rebuild Index');
    if (approval !== 'Rebuild Index') return { status: 'cancelled' };
    await progress('Rebuild Java project indexes', token => java.workspaceIndex.apply(plan.id,
      { approved: true, cancellation: token }));
    return { status: 'completed' };
  };
  const resync = async () => {
    const projects = java.workbench.getSnapshot().projects.filter(project =>
      ['maven', 'gradle', 'eclipse'].includes(project.tool));
    if (!projects.length) throw Error('No imported Maven, Gradle, or Eclipse project is available to re-sync.');
    const chosen = await vscode.window.showQuickPick(projects.map(project => ({
      label: project.name || project.root, description: project.tool, detail: project.root, project
    })), { title: 'Re-sync Project', placeHolder: 'Choose the current project to re-sync' });
    if (!chosen) return { status: 'cancelled' };
    await progress('Re-sync Java project', cancellation => java.workbench.resyncProject({
      projectUri: chosen.project.uri, allowProjectExecution: true, cancellation
    }));
    return { status: 'completed' };
  };
  const showNext = async (message, next) => vscode.window.showInformationMessage(message,
    'Everything Works Now', next, 'More');
  const more = async () => {
    const choice = await vscode.window.showInformationMessage(
      'Rocketbrain does not use IntelliJ shared indexes or expose an all-project cache purge. The remaining recovery path can review a fresh Java workspace index and restart the app.',
      'Invalidate Caches…', 'Close');
    if (choice === 'Invalidate Caches…') return vscode.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  };
  // The first step: the files of the project are read again, and the Java engine reads its project model again.
  const refresh = label => withRetry(label, async () => {
    await vscode.commands.executeCommand('workbench.files.action.refreshFilesExplorer');
    if (java.getState().state === 'running') await progress('Refresh Java project model', token =>
      java.workbench.refresh({ cancellation: token }));
    return { status: 'completed' };
  });
  const repair = async () => {
    ready(); busy = true;
    try {
      const status = await refresh('Refresh project');
      if (status.status !== 'completed') return status;
      const choice = await showNext('Repair IDE: project files were refreshed. Check whether navigation works.',
        'Rescan Project Indexes');
      if (choice === 'More') return more();
      if (choice !== 'Rescan Project Indexes') return { status: choice ? 'completed' : 'dismissed' };
      return await afterRefresh();
    } finally { busy = false; }
  };
  // The steps after the first one, which Repair IDE and Repair IDE on File share.
  const afterRefresh = async () => {
    let choice;
    const indexed = await withRetry('Rescan Project Indexes', rescan);
    if (indexed.status !== 'completed') return indexed;
    choice = await showNext('Repair IDE: a fresh Java workspace index is active. Check the problem again.',
      'Re-sync Project');
    if (choice === 'More') return more();
    if (choice !== 'Re-sync Project') return { status: choice ? 'completed' : 'dismissed' };
    const synced = await withRetry('Re-sync Project', resync);
    if (synced.status !== 'completed') return synced;
    choice = await vscode.window.showInformationMessage(
      'Repair IDE: the selected build model was re-synced. Rocketbrain does not reopen the project at this step.',
      'Everything Works Now', 'More');
    if (choice === 'More') return more();
    return { status: choice ? 'completed' : 'dismissed' };
  };
  const run = (id, action) => subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    try { return await action(...args); }
    catch (error) {
      const title = id.includes('invalidate') ? 'Invalidate Caches'
        : id.endsWith('justRestart') ? 'Restart IDE' : 'Repair IDE';
      await vscode.window.showErrorMessage(`${title}: ${error.message}`);
      return { status: 'failed', message: error.message };
    }
  }));
  run('rocketbrain.recovery.repairIde', repair);
  // Repair IDE on File in the Files window of DataGrip mode (docs/desktop-04050-files-repair-file.md): DataGrip 2026.3 showed the same
  // balloon as IntelliJ IDEA. The Files window reads the file again; Rescan Project Indexes reads the SQL files of the project again.
  const repairDatabaseFile = async item => {
    if (!vscode.workspace.isTrusted) throw Error('Trust the project before repairing it.');
    if (busy) throw Error('A Repair IDE step is already running.');
    // Scratches and Consoles and the folders below it are no files of the project. Their rows are read again too.
    if (item?.resourceUri?.scheme !== 'file' && !/^rocketbrain\.dbFiles\.(?:special|scratches|consoles)$/u.test(item?.contextValue ?? '')) throw Error('Select a local file in the Files window.');
    busy = true;
    try {
      const status = await withRetry('Refresh the file', async () => { await refreshFiles(); return { status: 'completed' }; });
      if (status.status !== 'completed') return status;
      let choice = await vscode.window.showInformationMessage('Repair IDE: step 1 is done. The chosen file was read again.',
        'Everything Works Now', 'Rescan Project Indexes');
      if (choice !== 'Rescan Project Indexes') return { status: choice ? 'completed' : 'dismissed' };
      const indexed = await withRetry('Rescan Project Indexes', async () => {
        await progress('Rescan the SQL files of the project', () => vscode.commands.executeCommand('rocketbrain.db.projectAnalysis.restart'));
        return { status: 'completed' };
      });
      if (indexed.status !== 'completed') return indexed;
      choice = await vscode.window.showInformationMessage('Repair IDE: the SQL files of the project were read again. Check the problem again.',
        'Everything Works Now');
      return { status: choice ? 'completed' : 'dismissed' };
    } finally { busy = false; }
  };
  // Repair IDE on File (docs/desktop-04000-repair-file.md): IntelliJ IDEA 2026.3 read the chosen file or folder again at once and said
  // the first step was done, with Everything Works Now and Rescan Project Indexes, the second step of Repair IDE.
  run('rocketbrain.recovery.repairFile', async item => {
    if (getMode() === 'datagrip') return repairDatabaseFile(item);
    ready();
    const uri = item?.resourceUri;
    if (uri?.scheme !== 'file' || !vscode.workspace.getWorkspaceFolder(uri)) {
      throw Error('Select a local file in the current Java project.');
    }
    busy = true;
    try {
      const status = await refresh('Refresh the file');
      if (status.status !== 'completed') return status;
      const choice = await vscode.window.showInformationMessage(
        'Repair IDE: step 1 is done. The chosen file and the project model were read again.',
        'Everything Works Now', 'Rescan Project Indexes');
      if (choice !== 'Rescan Project Indexes') return { status: choice ? 'completed' : 'dismissed' };
      return await afterRefresh();
    } finally { busy = false; }
  });
  run('rocketbrain.recovery.invalidateCaches', () =>
    vscode.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog'));
  run('rocketbrain.recovery.justRestart', async () => {
    if (context.workspaceState?.get?.(pendingKey)) {
      await context.workspaceState.update(pendingKey, undefined);
    }
    await vscode.commands.executeCommand('workbench.action.reloadWindow');
    return { status: 'scheduled' };
  });
  run('rocketbrain.recovery.invalidateAndRestart', async options => {
    ready();
    if (options && Object.values(options).some(Boolean)) {
      throw Error('Optional Local History, VCS Log, and embedded browser cache deletion is not available.');
    }
    busy = true;
    let request;
    try {
      request = await stageCacheInvalidation(context, vscode);
      try { await vscode.commands.executeCommand('workbench.action.reloadWindow'); }
      catch (error) {
        try { await cancelStagedCacheInvalidation(context, request.id); }
        catch { throw Error('Restart failed and the pending Java cache request could not be cleared. Check the profile before restarting.'); }
        throw error;
      }
      return { status: 'scheduled', scope: 'current-java-workspace' };
    } finally { busy = false; }
  });
  run('rocketbrain.recovery.rebuildAndRestart', async () => {
    ready(); busy = true;
    try {
      const result = await withRetry('Rebuild Java Workspace Index', rescan);
      if (result.status !== 'completed') return result;
      await vscode.commands.executeCommand('workbench.action.reloadWindow');
      return result;
    } finally { busy = false; }
  });
  return { dispose() { for (const subscription of subscriptions) subscription.dispose(); } };
}

module.exports = { registerCacheRecovery };
