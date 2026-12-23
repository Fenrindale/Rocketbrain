'use strict';
const { defaultFolds, DEFAULT_FOLD_KINDS } = require('./default-folds');

// The rows of Settings | Editor | General | Code Folding that have a setting of their own; Imports is the setting of Code OSS.
const FOLD_SETTING = 'rocketbrain.editor.folding';

// The workbench asks once per file and session which places are folded on opening and folds them itself: an extension can
// neither fold a place that is no folding range of a provider nor draw a folded line.
function registerDefaultFolds(context, vscode) {
  const options = () => {
    const settings = vscode.workspace.getConfiguration(), own = vscode.workspace.getConfiguration(FOLD_SETTING), read = {};
    for (const kind of DEFAULT_FOLD_KINDS) if (typeof own.get(kind) === 'boolean') read[kind] = own.get(kind);
    read.imports = settings.get('editor.foldingImportsByDefault') !== false;
    read.rightMargin = Number(settings.get('editor.wordWrapColumn')) || 120;
    return read;
  };
  // The answer names the version it was read from, so that the workbench never folds a text that has changed meanwhile.
  const answer = uri => {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri);
    if (!document || document.languageId !== 'java') return undefined;
    const read = options(), editor = vscode.window.visibleTextEditors.find(item => item.document === document);
    if (Number(editor?.options.tabSize) > 0) read.tabSize = Number(editor.options.tabSize);
    return { version: document.version, folds: defaultFolds(document.getText(), read) };
  };
  context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.defaultFolds', answer));
  return { answer };
}

module.exports = { registerDefaultFolds, FOLD_SETTING };
