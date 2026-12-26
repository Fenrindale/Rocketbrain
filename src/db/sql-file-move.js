'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isSqlUri } = require('../inspections/sql-files');

const moveSqlFileCommand = 'rocketbrain.sql.moveFile';
const localFile = uri => uri?.scheme === 'file' && !uri.authority && typeof uri.fsPath === 'string' && path.isAbsolute(uri.fsPath);
const isSqlFile = (vscode, uri) => localFile(uri) && isSqlUri(vscode, uri);

function stat(file) {
  try { return fs.lstatSync(file, { bigint: true }); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

function inside(parent, file) {
  const relative = path.relative(parent, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function physical(file, root, directory) {
  const info = stat(file);
  if (!info || (directory ? !info.isDirectory() : !info.isFile()) || info.isSymbolicLink()) {
    throw Error(directory ? 'Choose a regular local directory.' : 'Choose a saved, regular local file.');
  }
  const real = fs.realpathSync.native(file);
  // A workspace can have a local alias. Paths below it cannot traverse a separate junction or symlink.
  const expected = path.resolve(root.real, path.relative(root.path, file));
  if (!inside(root.path, file) || !inside(root.real, real) || path.relative(expected, real) !== '') {
    throw Error('Choose a path inside this workspace without an intermediate file-system link.');
  }
  const identity = [info.dev, info.ino].join(':');
  return { real, device: info.dev, identity, revision: [identity, info.size, info.mtimeNs].join(':') };
}

function registerSqlFileMove(vscode, { database, configurations, getMode }) {
  let busy = false;
  let disposed = false;

  function guard() {
    if (disposed || !vscode.workspace.isTrusted || getMode() !== 'datagrip') {
      throw Error('Use file move inside a trusted Database workspace.');
    }
  }

  function rootFor(uri) {
    const folder = vscode.workspace.getWorkspaceFolder(uri)?.uri;
    if (folder?.scheme !== 'file' || folder.authority || !inside(folder.fsPath, uri.fsPath)) {
      throw Error('Choose a local file in this workspace.');
    }
    return { key: folder.toString(), path: folder.fsPath, real: fs.realpathSync.native(folder.fsPath) };
  }

  async function rename(from, to) {
    const edit = new vscode.WorkspaceEdit();
    edit.renameFile(from, to, { overwrite: false, ignoreIfExists: false });
    return vscode.workspace.applyEdit(edit);
  }

  async function move(resource) {
    guard();
    const activeEditor = vscode.window.activeTextEditor;
    const source = resource ?? activeEditor?.document.uri;
    if (!localFile(source)) throw Error('Select one saved file in the editor or Files tool window.');
    const movingSql = isSqlFile(vscode, source);
    const title = movingSql ? 'Move SQL File' : 'Move File';
    const root = rootFor(source), before = physical(source.fsPath, root, false);
    const original = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === source.toString());
    const originalVersion = original?.version;
    if (original?.isDirty) throw Error('Save this file before moving it.');
    const chosen = await vscode.window.showOpenDialog({
      title, openLabel: 'Choose Destination', defaultUri: vscode.Uri.file(path.dirname(source.fsPath)),
      canSelectFiles: false, canSelectFolders: true, canSelectMany: false
    });
    if (!chosen?.length) return;
    const folder = chosen[0];
    const destination = vscode.Uri.joinPath(folder, path.basename(source.fsPath));
    if (!localFile(destination) || rootFor(destination).key !== root.key) {
      throw Error('Choose a destination directory inside the same workspace folder.');
    }
    const location = physical(folder.fsPath, root, true);
    if (location.device !== before.device) throw Error('Choose a directory on the same drive as the file.');
    if (path.relative(location.real, path.dirname(before.real)) === '') return;
    const proposal = movingSql ? configurations.planFileMove(source, destination) : undefined;

    function validate() {
      guard();
      if (rootFor(source).key !== root.key || rootFor(source).real !== root.real ||
          physical(source.fsPath, root, false).revision !== before.revision || physical(folder.fsPath, root, true).identity !== location.identity ||
          original && (original.isClosed || original.isDirty || original.version !== originalVersion) ||
          !resource && vscode.window.activeTextEditor !== activeEditor ||
          vscode.workspace.textDocuments.some(doc => doc.uri.toString() === destination.toString() ||
            doc.uri.toString() === source.toString() && doc.isDirty)) throw Error('The source or destination changed. Review the move again.');
      if (stat(destination.fsPath)) throw Error('A file or directory already exists at the destination.');
    }

    validate();
    const detail = [`From ${vscode.workspace.asRelativePath(source)}`, `To ${vscode.workspace.asRelativePath(destination)}`];
    if (proposal) detail.push(`Database script configurations to update: ${proposal.names.join(', ') || 'none'}.`);
    if (await vscode.window.showInformationMessage(`Move ${path.basename(source.fsPath)}?`, { modal: true,
      detail: detail.join('\n') }, title) !== title) return;

    validate();
    const sessionLease = proposal ? database.reserveSqlFileMove(source, destination) : undefined;
    let configurationLease;
    let attemptedRename = false;
    let moved = false;
    try {
      if (proposal) {
        configurationLease = configurations.reserveFileMove(proposal);
        await configurationLease.commit();
      }
      validate();
      attemptedRename = true;
      await rename(source, destination);
      moved = !stat(source.fsPath) && physical(destination.fsPath, root, false).identity === before.identity;
      if (!moved) throw Error('The editor could not move the reviewed file.');
    } catch (error) {
      // Some file-system providers can report failure after committing the on-disk rename.
      if (attemptedRename && !moved && !stat(source.fsPath)) {
        try { moved = physical(destination.fsPath, root, false).identity === before.identity; }
        catch { /* The reviewed file is not at this destination. */ }
      }
      if (!moved) {
        await configurationLease?.rollback();
        throw error;
      }
    } finally {
      configurationLease?.dispose();
      sessionLease?.dispose();
    }

    if (movingSql || original) {
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(destination), { preview: false });
    }
    return { state: 'moved', destination: destination.toString(), configurations: proposal?.names.length ?? 0 };
  }

  const command = vscode.commands.registerCommand(moveSqlFileCommand, async resource => {
    if (busy) return;
    busy = true;
    try { return await move(resource); }
    catch (error) { if (!disposed) await vscode.window.showErrorMessage('Move File: ' + error.message); }
    finally { busy = false; }
  });
  return { dispose() { disposed = true; command.dispose(); } };
}

module.exports = { registerSqlFileMove, moveSqlFileCommand, isSqlFile };
