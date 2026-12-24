'use strict';

const { isRocketbrainDesktop } = require('./workspace-mode');

/**
 * Closes the list of the editor before a completion of ours shows its own. In the desktop app that takes back a list as well that was asked
 * for and is not there yet, as behind the blank after `new` (desktop/workbench/rocketbrainCompletionKeys.ts): `hideSuggestWidget` does
 * nothing until the list stands, which would then open over the search and take the Enter.
 */
const closeSuggestions = vscode => vscode.commands.executeCommand(isRocketbrainDesktop(vscode) ? 'rocketbrain.desktop.closeSuggestions' : 'hideSuggestWidget');

module.exports = { closeSuggestions };
