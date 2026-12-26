'use strict';

/**
 * Gives files that were written without the editor their row in Local History. The editor tells of its own ones only, and what is heard from the
 * disk alone is named "External change". Where there is no Local History nothing happens. Git is asked about them as well (src/vcs/file-tracking-vscode.js).
 */
const listeners = new Set();
function tellCreated(vscode, uris) {
  for (const listener of listeners) listener(uris);
  void (async () => vscode.commands.executeCommand('rocketbrain.localHistory.created', uris))().catch(() => {});
}

function onCreated(listener) { listeners.add(listener); return { dispose() { listeners.delete(listener); } }; }

module.exports = { tellCreated, onCreated };
