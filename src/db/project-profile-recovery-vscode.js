'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

async function reviewRecord(vscode, output, recordPath) {
  try {
    const directory = await fs.lstat(path.dirname(recordPath));
    const record = await fs.lstat(recordPath);
    if (!directory.isDirectory() || directory.isSymbolicLink() ||
        !record.isFile() || record.isSymbolicLink()) {
      throw Error('The data source record is not a regular file in a regular directory.');
    }
    await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(recordPath));
  } catch (error) {
    output.appendLine(`Data source record could not be opened for review: ${error?.message || error}`);
    output.show(true);
  }
}

function reportProjectProfileFailure(vscode, output, error) {
  const recordPath = error?.recordPath;
  if (typeof recordPath !== 'string' || !path.isAbsolute(recordPath)) {
    void vscode.window.showErrorMessage(
      'Project data sources could not load. Java tools remain available; see Rocketbrain Startup output.');
    return;
  }
  output.appendLine(`Project data source record: ${recordPath}`);
  const review = 'Review Data Source Record';
  const showLog = 'Show Startup Log';
  void Promise.resolve(vscode.window.showErrorMessage(
    'Project data sources could not load. Java tools remain available.', review, showLog))
    .then(choice => {
      if (choice === review) return reviewRecord(vscode, output, recordPath);
      if (choice === showLog) output.show(true);
    }).catch(reportError => {
      output.appendLine(`Data source recovery action failed: ${reportError?.message || reportError}`);
    });
}

function reportUnreadableSources(vscode, output, { unreadable, recordPath }) {
  const review = 'Review Data Source Record';
  const names = unreadable.slice(0, 3).join(', ') + (unreadable.length > 3 ? ` and ${unreadable.length - 3} more` : '');
  void Promise.resolve(vscode.window.showWarningMessage(
    `This version of Rocketbrain cannot read these data sources: ${names}. They stay in the project as they are, and the others work.`, review))
    .then(choice => choice === review ? reviewRecord(vscode, output, recordPath) : undefined).catch(() => {});
}

module.exports = { reportProjectProfileFailure, reportUnreadableSources, reviewRecord };
