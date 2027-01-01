'use strict';

// What the rows of the Files window (src/db/datagrip-files-vscode.js) stand for on the disk. The rows of Scratches and Consoles name their folder in `folder`: only the
// others have the address of a file, which Code OSS draws an icon and colours for.

const path = require('node:path');

const DIRECTORIES = /^rocketbrain\.dbFiles\.(?:directory|excludedDirectory|projectRoot|attachedRoot|defaultAttachedRoot|scratches|consoles|consoleSource(?:Orphan)?|consoleDirectory)$/u;
const FILES = /^rocketbrain\.dbFiles\.(?:file(?:\.typed)?|excludedFile|console)$/u, ROOTS = /^rocketbrain\.dbFiles\.(?:projectRoot|attachedRoot|defaultAttachedRoot)$/u;
const localUri = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment && typeof uri.fsPath === 'string' && path.isAbsolute(uri.fsPath);

/** { uri, directory } of a row of Files; nothing for one that stands for no file, such as "Scratches and Consoles" itself. */
function placeOfRow(row) {
  const uri = row?.resourceUri ?? row?.folder, kind = row?.contextValue ?? '', directory = DIRECTORIES.test(kind);
  return localUri(uri) && (directory || FILES.test(kind)) ? { uri, directory } : undefined;
}
/** Whether a row is a folder of the project: the project itself, or a directory attached to it. */
const isRootRow = row => ROOTS.test(row?.contextValue ?? '');

module.exports = { isRootRow, placeOfRow };
