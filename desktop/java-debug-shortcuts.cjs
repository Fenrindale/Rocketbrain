'use strict';

const debugEditorActionsPath = 'src/vs/workbench/contrib/debug/browser/debugEditorActions.ts';
const debugEditorActionsSha256 = '53802339522a416c6d6f9bd40b35ae61265dce51a05e66c94aa9391ef1e1a61d';

function replaceUnique(source, anchor, replacement) {
  const position = source.indexOf(anchor);
  if (position < 0 || source.lastIndexOf(anchor) !== position) {
    throw Error('The pinned Java breakpoint editor action did not have a unique insertion point.');
  }
  return source.slice(0, position) + replacement + source.slice(position + anchor.length);
}

function patchDebugEditorActions(source, compiled = false) {
  // Select the breakpoint in this buffer before applying native nearest-column selection.
  if (compiled) {
    const anchor = 'let r=n.getBreakpoints({lineNumber:i.lineNumber});if(r.length===0)return;';
    const patched = 'let r=n.getBreakpoints({uri:e.getModel().uri,lineNumber:i.lineNumber});' +
      'if(r.length===0){await o.get(ye).executeCommand("workbench.debug.action.focusBreakpointsView");return;}';
    return replaceUnique(source, anchor, patched);
  }
  const importAnchor = "import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';";
  const withImport = replaceUnique(source, importAnchor,
    "import { ICommandService } from '../../../../platform/commands/common/commands.js';\n" + importAnchor);
  const anchor = 'const lineBreakpoints = debugModel.getBreakpoints({ lineNumber: position.lineNumber });\n' +
    '\t\tif (lineBreakpoints.length === 0) {\n\t\t\treturn;\n\t\t}';
  return replaceUnique(withImport, anchor,
    'const lineBreakpoints = debugModel.getBreakpoints({ uri: editor.getModel().uri, lineNumber: position.lineNumber });\n' +
    '\t\tif (lineBreakpoints.length === 0) {\n' +
    "\t\t\tawait accessor.get(ICommandService).executeCommand('workbench.debug.action.focusBreakpointsView');\n" +
    '\t\t\treturn;\n\t\t}');
}

module.exports = { debugEditorActionsPath, debugEditorActionsSha256, patchDebugEditorActions };
