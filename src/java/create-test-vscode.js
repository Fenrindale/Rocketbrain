'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const { parseJavaFile } = require('../spring/java');
const { prepareTestModel, renderTest, publishTest } = require('./create-test');

const COMMAND = 'rocketbrain.java.createTest';
const PREVIEW = 'rocketbrain.java.createTest.preview';
const APPLY = 'rocketbrain.java.createTest.apply';
const CANCEL = 'rocketbrain.java.createTest.cancel';

function registerCreateTest(vscode, java) {
  const sessions = new Map();
  let disposed = false;
  function trusted() {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust this workspace before creating a Java test.');
  }
  function session(id) {
    trusted();
    const value = sessions.get(id);
    if (!value) throw Error('Create Test is no longer open. Open it again.');
    return value;
  }
  async function prepare() {
    trusted();
    const document = vscode.window.activeTextEditor?.document;
    if (document?.languageId !== 'java' || document.uri.scheme !== 'file' || document.isDirty || document.isClosed)
      throw Error('Save a Java class in a local project before creating a test.');
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    if (!folder || folder.uri.scheme !== 'file') throw Error('Open a Java project folder first.');
    const model = await prepareTestModel({
      workspaceRoot: folder.uri.fsPath, sourceFile: document.uri.fsPath,
      sourceText: document.getText(), sourceVersion: document.version,
      projects: java.workbench.getSnapshot().projects
    });
    const id = randomUUID();
    sessions.set(id, { model, document });
    return { session: id, sourceClass: model.sourceClass, sourcePackage: model.sourcePackage,
      className: model.defaultClassName, destinationPackage: model.sourcePackage,
      library: model.testingLibraries[0], libraries: model.testingLibraries, methods: model.methods };
  }
  async function preview(input) {
    const value = session(input?.session);
    const result = renderTest(value.model, input.selection);
    if (await fs.lstat(result.target).then(() => true, error => {
      if (error.code === 'ENOENT') return false;
      throw error;
    })) throw Error('A test class already exists at this destination.');
    return result;
  }
  async function apply(input) {
    const value = session(input?.session);
    const { document, model } = value;
    if (document.isDirty || document.isClosed || vscode.workspace.getWorkspaceFolder(document.uri)?.uri.scheme !== 'file')
      throw Error('The Java source changed. Open Create Test again.');
    const result = await publishTest(model, input.selection, {
      sourceVersion: document.version, sourceText: document.getText(),
      projects: java.workbench.getSnapshot().projects
    });
    sessions.delete(input.session);
    try { await vscode.window.showTextDocument(vscode.Uri.file(result.target), { preview: false }); }
    catch { void vscode.window.showWarningMessage?.(`Test created at ${result.target}, but the editor could not open it.`); }
    return { target: result.target };
  }
  function cancel(input) {
    sessions.delete(input?.session);
    return { status: 'cancelled' };
  }
  async function createTest() {
    let prepared;
    try {
      prepared = await prepare();
      return await vscode.commands.executeCommand('rocketbrain.desktop.createTestDialog', prepared);
    } catch (error) {
      void vscode.window.showErrorMessage('Create Test: ' + error.message);
      return undefined;
    } finally {
      if (prepared) cancel(prepared);
    }
  }
  const codeActions = vscode.languages.registerCodeActionsProvider({ language: 'java', scheme: 'file' }, {
    provideCodeActions(document, range) {
      if (disposed || !vscode.workspace.isTrusted || document.isDirty || document.isClosed ||
          document.uri.scheme !== 'file' || document.getText().length > 1024 * 1024) return [];
      const parsed = parseJavaFile({ text: document.getText() });
      if (parsed.issues.length) return [];
      const cursor = document.offsetAt(range.start);
      // Anywhere from the name of the class to its brace.
      if (!parsed.types.some(type => type.kind === 'class' && cursor >= type.start && cursor <= document.getText().indexOf('{', type.end))) return [];
      const action = new vscode.CodeAction('Create Test', vscode.CodeActionKind.RefactorRewrite);
      action.command = { title: 'Create Test', command: COMMAND };
      return [action];
    }
  }, { providedCodeActionKinds: [vscode.CodeActionKind.RefactorRewrite] });
  const subscriptions = [
    vscode.commands.registerCommand(COMMAND, createTest),
    vscode.commands.registerCommand(PREVIEW, preview),
    vscode.commands.registerCommand(APPLY, apply),
    vscode.commands.registerCommand(CANCEL, cancel), codeActions
  ];
  return { prepare, preview, apply, cancel, dispose() {
    disposed = true;
    sessions.clear();
    for (const item of subscriptions) item.dispose();
  } };
}

module.exports = { registerCreateTest, COMMAND, PREVIEW, APPLY, CANCEL };
