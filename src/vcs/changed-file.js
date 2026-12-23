'use strict';

/** Whether Git shows a change in the file: in the folder, in the index, as a new file or in a merge. */
function isChangedFile(vscode, uri) {
  const git = vscode.extensions?.getExtension?.('vscode.git'), repository = git?.isActive ? git.exports?.getAPI?.(1)?.getRepository?.(uri) : undefined, state = repository?.state; if (!state) return false;
  return [state.workingTreeChanges, state.untrackedChanges, state.indexChanges, state.mergeChanges].flat().some(change => change?.uri?.toString() === uri.toString());
}

module.exports = { isChangedFile };
