'use strict';

const path = require('node:path');
const { analyzeJavaSources } = require('./signature-compiler');
const { writeStep } = require('../one-step-edit');

const actions = Object.freeze({
  complete: { command: 'rocketbrain.java.completeStatement', title: 'Complete Java Statement' },
  up: { command: 'rocketbrain.java.moveStatementUp', title: 'Move Java Statement Up' },
  down: { command: 'rocketbrain.java.moveStatementDown', title: 'Move Java Statement Down' },
  left: { command: 'rocketbrain.java.moveElementLeft', title: 'Move Java Element Left' },
  right: { command: 'rocketbrain.java.moveElementRight', title: 'Move Java Element Right' }
});

function safePatch(source, patch) {
  if (!patch || !Object.keys(patch).length) return undefined;
  const { start, end, text, anchor, active } = patch;
  if (![start, end, anchor, active].every(Number.isSafeInteger) ||
      start < 0 || start > end || end > source.length ||
      typeof text !== 'string' || text.length > source.length + 256) {
    throw Error('The Java compiler returned an invalid statement edit.');
  }
  const next = source.slice(0, start) + text + source.slice(end);
  if (anchor < 0 || active < 0 || anchor > next.length || active > next.length || next === source) {
    throw Error('The Java compiler returned an invalid statement or caret position.');
  }
  return { start, end, text, anchor, active, next };
}

function languageRelease(java, file) {
  const pathDepth = root => root.split(path.sep).length;
  const projects = java.workbench?.getSnapshot()?.projects || [];
  const project = projects.filter(item => item.sourceRoots?.some(root => {
    if (!root.path || root.unavailable) return false;
    const relative = path.relative(root.path, file);
    return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
  })).sort((a, b) => pathDepth(b.root || '') - pathDepth(a.root || ''))[0];
  const compliance = /^\s*(?:1\.)?(\d+)\s*$/u.exec(String(project?.compliance || ''));
  return Number(compliance?.[1] || 25);
}

function createJavaStatementCommands(vscode, { java, assertReady, operation, storagePath }) {
  async function apply(action, cancellation) {
    assertReady(cancellation);
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    const uri = document?.uri;
    if (document?.languageId !== 'java' || document.isClosed || uri?.scheme !== 'file' || uri.authority ||
        uri.query || uri.fragment || !path.isAbsolute(uri.fsPath) || !vscode.workspace.getWorkspaceFolder(uri) ||
        editor.selections.length !== 1 || action === 'complete' && !editor.selection.isEmpty) {
      return undefined;
    }
    const { version } = document;
    const source = document.getText();
    if (source.length > 524288) throw Error('Use this action on Java source up to 524,288 characters.');
    const { selection } = editor;
    const anchor = document.offsetAt(selection.anchor);
    const active = document.offsetAt(selection.active);
    const state = await java.start();
    assertReady(cancellation);
    if (state.state !== 'running' || !state.javaHome) throw Error('Start the configured Java language engine.');
    const release = languageRelease(java, uri.fsPath);
    const tabSize = Number(editor.options.indentSize) || Number(editor.options.tabSize);
    const indent = editor.options.insertSpaces === false ? '\t' :
      ' '.repeat(Number.isInteger(tabSize) && tabSize >= 1 && tabSize <= 16 ? tabSize : 4);
    const sourceUri = uri.toString();
    const { editorStatement, validateClasspath } = await analyzeJavaSources({ javaHome: state.javaHome,
      storagePath, cancellation, release, namedModule: path.basename(uri.fsPath).toLowerCase() === 'module-info.java',
      sources: [{ uri: sourceUri, text: source }],
      inspection: { kind: 'editorStatements', action, uri: sourceUri, anchor, active, indent }
    });
    assertReady(cancellation);
    if (vscode.window.activeTextEditor !== editor || document.isClosed || document.version !== version ||
        !editor.selection.isEqual(selection) || editor.selections.length !== 1 ||
        java.getState().runtimeIdentity !== state.runtimeIdentity) {
      return undefined;
    }
    const patch = safePatch(source, editorStatement);
    if (!patch) return undefined;
    validateClasspath();
    // The code is made as the usual settings want it.
    const { changes, placeOf } = await java.layout?.withLayout(document, [patch], { isOwn: true, caret: patch.active }) ?? { changes: [patch], placeOf: offset => offset };
    if (!await writeStep(vscode, editor, changes, [placeOf(patch.anchor), placeOf(patch.active)], { text: source, version, within: [active, active] })) {
      return undefined;
    }
    editor.revealRange(editor.selection);
    return { state: 'applied' };
  }

  function register() {
    return Object.entries(actions).map(([action, { command, title }]) =>
      vscode.commands.registerCommand(command, async () => {
        try {
          return await operation(title, cancellation => apply(action, cancellation));
        } catch (error) {
          void vscode.window.showErrorMessage('Rocketbrain Java: ' + error.message);
          return null;
        }
      }));
  }

  return { register };
}

module.exports = { actions, createJavaStatementCommands, languageRelease, safePatch };
