'use strict';

// Conflicts Detected before a rename in a project with Lombok: the places that are not changed, or that won't work with the new name.

const path = require('node:path');
const { conflictRow, sourceOf } = require('../project-files');

/** So many rows the window takes, and so many levels above one. */
const MOST = 500, LEVELS = 8;

/** Shows what stands in the part "lombok" of the engine's answer (rename-guard.js) and answers whether to go on. `read(uri)` answers the text of a file. */
async function acceptConflicts(vscode, unsure, read) {
  if (!unsure?.length) return true;
  const sources = new Map(), rows = [];
  if (unsure.length > MOST) void vscode.window.showInformationMessage(`Conflicts Detected shows the first ${MOST} of ${unsure.length} places.`);
  for (const { uri: id, range, text: type } of unsure.slice(0, MOST)) {
    const uri = vscode.Uri.parse(id), key = uri.toString(), file = uri.fsPath;
    if (!sources.has(key)) { const text = await read(uri); sources.set(key, { text, source: sourceOf(text, file) }); }
    const { text, source } = sources.get(key), row = conflictRow(text, { file, range, project: vscode.workspace.getWorkspaceFolder(uri)?.uri?.fsPath ?? path.dirname(file), type, source });
    rows.push({ ...row, at: row.at.slice(0, LEVELS) });
  }
  const answer = await vscode.commands.executeCommand('rocketbrain.desktop.projectItemDialog', { kind: 'conflicts', title: 'Conflicts Detected', ok: 'Refactor Anyway', conflicts: rows });
  return answer?.action === 'ok';
}

module.exports = { acceptConflicts };
