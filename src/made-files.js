'use strict';

/**
 * Gives files that were written without the editor their row in Local History. The editor tells of its own ones only, and what is heard from the
 * disk alone is named "External change". Where there is no Local History nothing happens.
 */
function tellCreated(vscode, uris) {
  void (async () => vscode.commands.executeCommand('rocketbrain.localHistory.created', uris))().catch(() => {});
}

module.exports = { tellCreated };
