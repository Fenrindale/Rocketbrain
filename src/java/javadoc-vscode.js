'use strict';

const path = require('node:path');
const { createHash } = require('node:crypto');
const { declarationAt, javadocStub } = require('./javadoc-stub');

const ADD_JAVADOC = 'rocketbrain.java.javadoc.addAtDeclaration';
const documentSelector = { scheme: 'file', language: 'java' };
const digest = text => createHash('sha256').update(text).digest('hex');

function inside(root, file) {
  if (!root || !file || !path.isAbsolute(root) || !path.isAbsolute(file)) return false;
  const relative = path.relative(root, file);
  return relative === '' || relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function projectRelease(java, file) {
  const projects = java?.workbench?.getSnapshot?.()?.projects || [];
  const project = projects.filter(item => (item.sourceRoots || []).some(root =>
    !root.unavailable && inside(root.path, file))).sort((a, b) =>
    Math.max(...(b.sourceRoots || []).map(root => root.path?.length || 0)) -
    Math.max(...(a.sourceRoots || []).map(root => root.path?.length || 0)))[0];
  const release = /^(?:1\.)?(\d+)$/u.exec(String(project?.compliance || ''))?.[1];
  return release ? Number(release) : null;
}

function registerJavadocActions(vscode, { java } = {}) {
  let disposed = false;
  const eligible = document => !disposed && vscode.workspace.isTrusted && document?.languageId === 'java' &&
    !document.isClosed && document.uri?.scheme === 'file' && !document.uri.authority &&
    !document.uri.query && !document.uri.fragment &&
    Boolean(vscode.workspace.getWorkspaceFolder(document.uri));

  const command = vscode.commands.registerCommand(ADD_JAVADOC,
    async ({ uri, version, hash, offset, style }) => {
      const editor = vscode.window.activeTextEditor;
      const document = editor?.document;
      if (!eligible(document) || document.uri.toString() !== uri || document.version !== version ||
          digest(document.getText()) !== hash) {
        await vscode.window.showInformationMessage('The Java source changed. Open Add Javadoc again.');
        return false;
      }
      const declaration = declarationAt(document.getText(), offset);
      if (!declaration) {
        await vscode.window.showInformationMessage('Place the caret on an undocumented Java declaration name.');
        return false;
      }
      const text = document.getText();
      const stub = javadocStub(declaration, { lineEnding: text.includes('\r\n') ? '\r\n' : '\n', style });
      if (!stub) return false;
      return editor.edit(edit => edit.insert(document.positionAt(declaration.insertion), stub),
        { undoStopBefore: true, undoStopAfter: true });
    });

  const provider = vscode.languages.registerCodeActionsProvider(documentSelector, {
    provideCodeActions(document, range) {
      if (!eligible(document)) return [];
      const source = document.getText();
      const offset = document.offsetAt(range.start);
      const declaration = declarationAt(source, offset);
      if (!declaration) return [];
      const release = projectRelease(java, document.uri.fsPath);
      const style = release !== null && release >= 23 ? 'markdown' : 'traditional';
      const action = new vscode.CodeAction('Add Javadoc', vscode.CodeActionKind.RefactorRewrite);
      action.isPreferred = true;
      action.command = { command: ADD_JAVADOC, title: 'Add Javadoc',
        arguments: [{ uri: document.uri.toString(), version: document.version,
          hash: digest(source), offset, style }] };
      return [action];
    }
  }, { providedCodeActionKinds: [vscode.CodeActionKind.RefactorRewrite] });
  return { dispose() { disposed = true; provider.dispose(); command.dispose(); } };
}

module.exports = { registerJavadocActions, ADD_JAVADOC, projectRelease };
