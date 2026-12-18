'use strict';

// The Commit tool window. The workbench draws it over this view, which holds nothing (desktop/workbench/rocketbrainGitBranches.ts);
// the Git tool window with the log is in git-window-vscode.js.
const VIEW = 'rocketbrain.gitCommit';
const COMMANDS = Object.freeze({ showCommit: 'rocketbrain.vcs.commit.show', refreshCommit: 'rocketbrain.vcs.commit.refresh' });

// onMappingsChanged: the Git tool window reads the folders of Directory Mappings again.
function registerGitToolWindows(context, vscode, { onMappingsChanged = () => {} } = {}) {
  const subscriptions = [];
  if (vscode.window.registerTreeDataProvider) subscriptions.push(vscode.window.registerTreeDataProvider(VIEW, { getTreeItem: item => item, getChildren: () => [] }));
  // Commit… checks every change. A message becomes the draft: Undo Commit, Fixup and Squash Into of the Git window.
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.showCommit, async ({ message } = {}) => {
    await vscode.commands.executeCommand(VIEW + '.focus');
    await vscode.commands.executeCommand('rocketbrain.desktop.git', 'commitWindow', typeof message === 'string' ? { message: message.slice(0, 10000) } : undefined);
  }));
  subscriptions.push(vscode.commands.registerCommand(COMMANDS.refreshCommit, () => vscode.commands.executeCommand('rocketbrain.desktop.git', 'commitRefresh')));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.vcs.mappingsChanged', () => onMappingsChanged()));
  return { VIEW, COMMANDS, dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { VIEW, COMMANDS, registerGitToolWindows };
