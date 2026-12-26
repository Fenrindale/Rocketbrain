'use strict';

// File Colors paints editor tabs and rows of the Project and Files trees, and Set Color the rows of Database Explorer. Only the pinned
// renderers know which editor a tab and which item a row shows, so they note it on the element and hand the element to the workbench
// (rocketbrainFileColors.ts). A row also notes its view, the handle of its parent row and its kind (contextValue).
// Both patches run after the other patches of the same files.
const hookName = 'rocketbrainFileColors';
const treeViews = ['rocketbrain.project', 'rocketbrain.dbFiles', 'rocketbrain.databases'];

function insertAfter(source, anchor, addition) {
  const start = source.indexOf(anchor);
  if (start < 0 || source.indexOf(anchor, start + anchor.length) >= 0) {
    throw new Error('The pinned file color insertion point was not unique.');
  }
  return source.slice(0, start + anchor.length) + addition + source.slice(start + anchor.length);
}

const callHook = element => `(globalThis as unknown as { ${hookName}?: (element: HTMLElement) => void }).${hookName}?.(${element});`;

function patchTreeRows(source) {
  return insertAfter(source,
    '\t\ttemplateData.actionBar.context = { $treeViewId: this.treeViewId, $treeItemHandle: node.handle } satisfies TreeViewItemHandleArg;',
    `\n\t\tif (${JSON.stringify(treeViews).replaceAll('"', "'").replaceAll(',', ', ')}.includes(this.treeViewId)) {\n` +
    `\t\t\tconst rocketbrainRow = templateData.container.closest<HTMLElement>('.monaco-list-row');\n` +
    `\t\t\tif (rocketbrainRow) {\n\t\t\t\trocketbrainRow.dataset.rocketbrainItem = node.handle;\n` +
    `\t\t\t\trocketbrainRow.dataset.rocketbrainView = this.treeViewId;\n\t\t\t\trocketbrainRow.dataset.rocketbrainParent = node.parentHandle ?? '';\n` +
    `\t\t\t\trocketbrainRow.dataset.rocketbrainContext = node.contextValue ?? '';\n` +
    `\t\t\t\t${callHook('rocketbrainRow')}\n\t\t\t}\n\t\t}`);
}

function patchEditorTabs(source) {
  const named = insertAfter(source,
    "\t\t\ttabContainer.setAttribute('data-resource-name', basenameOrAuthority(resource));",
    "\n\t\t\ttabContainer.dataset.rocketbrainResource = resource.toString();");
  return insertAfter(named,
    "\t\t\ttabContainer.removeAttribute('data-resource-name');",
    `\n\t\t\ttabContainer.dataset.rocketbrainResource = '';`).replace(
    `\n\t\t\ttabContainer.dataset.rocketbrainResource = '';\n\t\t}\n`,
    `\n\t\t\ttabContainer.dataset.rocketbrainResource = '';\n\t\t}\n\t\t${callHook('tabContainer')}\n`);
}

module.exports = { hookName, treeViews, patchTreeRows, patchEditorTabs };
