'use strict';

const path = require('node:path');

function localFileUri(uri, legacyPath, vscode) {
  if (uri?.scheme === 'file' && !uri.authority && typeof uri.fsPath === 'string' &&
      path.isAbsolute(uri.fsPath)) return uri;
  if (typeof legacyPath === 'string' && path.isAbsolute(legacyPath)) return vscode.Uri.file(legacyPath);
  return undefined;
}

function resolveJavaStorage(context, vscode) {
  const globalUri = localFileUri(context?.globalStorageUri, context?.globalStoragePath, vscode);
  if (!globalUri) throw Error('Local application storage is required for the Java engine.');
  const workspaceUri = localFileUri(context?.storageUri, context?.storagePath, vscode) || globalUri;
  return { globalPath: globalUri.fsPath, workspaceUri, workspacePath: workspaceUri.fsPath,
    hasWorkspaceStorage: workspaceUri !== globalUri };
}

module.exports = { resolveJavaStorage };
