'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const validResourceName = name => typeof name === 'string' && name.length > 0 && name.length <= 120 &&
  !/[<>:"/\\|?*\x00-\x1f]|[ .]$/u.test(name) &&
  !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(name);

async function newInDirectory(vscode, folder, isCurrent, refresh, { queryFile = false, kind } = {}) {
  const workspace = folder?.scheme === 'file' && !folder.authority && vscode.workspace.getWorkspaceFolder(folder);
  const current = () => workspace && vscode.workspace.isTrusted && isCurrent() &&
    vscode.workspace.getWorkspaceFolder(folder)?.uri.toString() === workspace.uri.toString();
  if (!current()) return;
  const types = [
    { label: 'File', kind: 'file' },
    { label: 'Directory', kind: 'directory' },
    { label: 'Java File from Template', kind: 'template' }
  ];
  const type = queryFile ? types[0] : kind ? types.find(item => item.kind === kind) :
    await vscode.window.showQuickPick(types,
      { title: 'New in This Directory', placeHolder: vscode.workspace.asRelativePath(folder, true) || folder.fsPath });
  if (!type || !current()) return;
  try {
    const [root, directory] = await Promise.all([fs.realpath(workspace.uri.fsPath), fs.realpath(folder.fsPath)]);
    const relative = path.relative(root, directory);
    if (!current() || path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) return;
    if (type.kind === 'template') {
      return await vscode.commands.executeCommand('rocketbrain.java.newFileFromTemplate',
        { resourceUri: folder, contextValue: 'rocketbrain.project.directory' });
    }
    const validName = value => validResourceName(value) && (!queryFile || /\.sql$/iu.test(value));
    const name = await vscode.window.showInputBox({
      title: queryFile ? 'New SQL Query File' : type.kind === 'file' ? 'New File' : 'New Directory',
      ...(queryFile && { value: 'query.sql' }),
      prompt: 'Enter a name in the selected directory',
      validateInput: value => validName(value) ? undefined : queryFile ? 'Enter a valid file name ending in .sql.' :
        'Enter a valid name for this directory.'
    });
    if (!validName(name) || !current() || await fs.realpath(folder.fsPath) !== directory || !current()) return;
    const parent = vscode.Uri.file(directory);
    const uri = vscode.Uri.joinPath(parent, name);
    if (type.kind === 'directory') {
      await fs.mkdir(uri.fsPath);
      refresh?.();
      return uri;
    }
    const edit = new vscode.WorkspaceEdit();
    edit.createFile(uri, { overwrite: false, ignoreIfExists: false });
    if (await vscode.workspace.applyEdit(edit)) {
      refresh?.();
      await vscode.window.showTextDocument(uri, { preview: false });
      return uri;
    }
  } catch (error) {
    await vscode.window.showErrorMessage(error.code === 'EEXIST' ? 'An item with that name already exists.' : error.message);
  }
}

module.exports = { newInDirectory, validResourceName };
