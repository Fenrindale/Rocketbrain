'use strict';

const path = require('node:path');

const fold = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);

/**
 * Keeps the rows of a file tree as the disk is: what Git, a build or another program makes or deletes shows without a Refresh.
 * `add(folder)` says that the rows of a folder were read. Only a file that comes or goes in such a folder calls `refresh`, once it is quiet
 * for `quiet` ms, and every `longest` ms while a build goes on writing.
 */
function followDisk(vscode, refresh, { quiet = 300, longest = 2000 } = {}) {
  const listed = new Set(), watcher = vscode.workspace.createFileSystemWatcher?.('**/*', false, true, false);
  let timer, since = 0, over = false;
  const hear = uri => {
    if (over || uri.scheme !== 'file' || !listed.has(fold(path.dirname(uri.fsPath)))) return;
    since ||= Date.now(); clearTimeout(timer);
    timer = setTimeout(() => { since = 0; timer = undefined; listed.clear(); refresh(); }, Math.max(0, Math.min(quiet, since + longest - Date.now())));
    timer.unref?.();
  };
  watcher?.onDidCreate(hear); watcher?.onDidDelete(hear);
  return {
    add(uri) { if (!over && uri.scheme === 'file') listed.add(fold(uri.fsPath)); },
    dispose() { over = true; clearTimeout(timer); listed.clear(); watcher?.dispose(); }
  };
}

module.exports = { followDisk };
