'use strict';

const fs = require('node:fs');
const path = require('node:path');

function configuredProjectParent(vscode) {
  const value = vscode.workspace?.getConfiguration?.('rocketbrain.java.newProject')?.get?.('defaultParent', '');
  return typeof value === 'string' && path.isAbsolute(value.trim())
    ? path.resolve(value.trim()) : undefined;
}

function existingProjectDirectoryUri(vscode, candidate = configuredProjectParent(vscode)) {
  if (typeof candidate !== 'string' || !path.isAbsolute(candidate.trim()) ||
      typeof vscode.Uri?.file !== 'function') return undefined;
  const directory = path.resolve(candidate.trim());
  try { if (fs.statSync(directory).isDirectory()) return vscode.Uri.file(directory); }
  catch { /* A stale or not-yet-created default cannot initialize a folder picker. */ }
  return undefined;
}

module.exports = { configuredProjectParent, existingProjectDirectoryUri };
