'use strict';

const path = require('node:path');

function localGlobalStorageUri(context, vscode) {
  const uri = context?.globalStorageUri;
  if (uri?.scheme === 'file' && typeof uri.fsPath === 'string' && path.isAbsolute(uri.fsPath)) return uri;
  const legacyPath = context?.globalStoragePath;
  if (typeof legacyPath === 'string' && path.isAbsolute(legacyPath)) return vscode.Uri.file(legacyPath);
  throw Error('Local application storage is required for query consoles.');
}

module.exports = {localGlobalStorageUri};
