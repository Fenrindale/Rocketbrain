'use strict';

// The Commit, Changes and Repositories tool windows. The workbench draws them over these views, which hold nothing
// (desktop/workbench/rocketbrainGitBranches.ts and rocketbrainGitChanges.ts); the Git tool window with the log is in git-window-vscode.js.
const VIEW = 'rocketbrain.gitCommit';
const CHANGES_VIEW = 'rocketbrain.gitChanges', REPOSITORIES_VIEW = 'rocketbrain.gitRepositories';
const COMMANDS = Object.freeze({ showCommit: 'rocketbrain.vcs.commit.show', refreshCommit: 'rocketbrain.vcs.commit.refresh' });

// onMappingsChanged: the Git tool window reads the folders of Directory Mappings again.
function registerGitToolWindows(context, vscode, { onMappingsChanged = () => {} } = {}) {
  const subscriptions = [];
  if (vscode.window.registerTreeDataProvider) for (const view of [VIEW, CHANGES_VIEW, REPOSITORIES_VIEW]) subscriptions.push(vscode.window.registerTreeDataProvider(view, { getTreeItem: item => item, getChildren: () => [] }));
  // Commit… checks every change. A message becomes the draft: Undo Commit, Fixup and Squash Into of the Git window.
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.showCommit, async ({ message, rebase } = {}) => {
    // As in the originals, what is typed is on the disk before the window lists the changes. A file that cannot be saved is told when it is committed.
    if (vscode.workspace?.isTrusted) await Promise.resolve(vscode.workspace.saveAll?.(false)).catch(() => false);
    await vscode.commands.executeCommand(VIEW + '.focus');
    await vscode.commands.executeCommand('rocketbrain.desktop.git', 'commitWindow', typeof message === 'string' ? { message: message.slice(0, 10000), ...typeof rebase === 'string' ? { rebase } : {} } : undefined);
  }));
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.refreshCommit, () => vscode.commands.executeCommand('rocketbrain.desktop.git', 'commitRefresh')));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.vcs.mappingsChanged', () => onMappingsChanged()));
  return { VIEW, COMMANDS, dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { VIEW, CHANGES_VIEW, REPOSITORIES_VIEW, COMMANDS, registerGitToolWindows };
