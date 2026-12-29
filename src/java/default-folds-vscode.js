'use strict';
const { defaultFolds, DEFAULT_FOLD_KINDS } = require('./default-folds');
const { xmlFolds } = require('./xml-folds');
const { sqlNumberFolds } = require('../db/sql-number-folds');

// The rows of Settings | Editor | General | Code Folding that have a setting of their own; Imports is the setting of Code OSS.
const FOLD_SETTING = 'rocketbrain.editor.folding';

// The workbench asks once per file and session which places are folded on opening and folds them itself: an extension can
// neither fold a place that is no folding range of a provider nor draw a folded line.
function registerDefaultFolds(context, vscode) {
  let sqlContext = {};
  const options = () => {
    const settings = vscode.workspace.getConfiguration(), own = vscode.workspace.getConfiguration(FOLD_SETTING), read = {};
    for (const kind of DEFAULT_FOLD_KINDS) if (typeof own.get(kind) === 'boolean') read[kind] = own.get(kind);
    read.imports = settings.get('editor.foldingImportsByDefault') !== false;
    read.rightMargin = Number(settings.get('editor.wordWrapColumn')) || 120;
    return read;
  };
  // The command and the language provider usually see the same document in succession.
  const cache = new WeakMap();
  const java = (document, settings) => {
    const read = options(), editor = vscode.window.visibleTextEditors.find(item => item.document === document);
    if (typeof settings?.suppressWarnings === 'boolean') read.suppressWarnings = settings.suppressWarnings;
    if (Number(editor?.options.tabSize) > 0) read.tabSize = Number(editor.options.tabSize);
    const key = JSON.stringify(read), previous = cache.get(document);
    if (previous?.key === key && previous.result.version === document.version) return previous.result;
    const javaLabels = [];
    const folds = defaultFolds(document.getText(), read, javaLabels);
    const result = { version: document.version, folds, javaLabels };
    cache.set(document, { key, result });
    return result;
  };
  // The answer names the version it was read from, so that the workbench never folds a text that has changed meanwhile.
  const answer = (uri, settings) => {
    const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri);
    if (!document) return undefined;
    const option = key => settings?.[key] ?? vscode.workspace.getConfiguration(FOLD_SETTING).get(key);
    if (document.languageId === 'xml') {
      const xmlEntities = option('xmlEntities') !== false, xmlTags = option('xmlTags') === true;
      return { version: document.version, folds: xmlEntities || xmlTags ? xmlFolds(document.getText(), { xmlEntities, xmlTags }) : [] };
    }
    if (['sql', 'duckdb-sql', 'rocketbrain-sqlite', 'rocketbrain-jdbc'].includes(document.languageId)) {
      if (option('numericUnderscores') !== true) return { version: document.version, folds: [] };
      const dialect = sqlContext.dialectOf?.(document);
      const modes = ['mysql', 'mariadb'].includes(dialect) ? sqlContext.modesOf?.(document) : undefined;
      return { version: document.version, folds: sqlNumberFolds(document.getText(), dialect, modes) };
    }
    if (document.languageId === 'java') return java(document, settings);
  };
  context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.defaultFolds', answer));
  if (vscode.languages?.registerFoldingRangeProvider) context.subscriptions.push(vscode.languages.registerFoldingRangeProvider('java', {
    provideFoldingRanges(document, _context, token) {
      if (token?.isCancellationRequested || document.lineCount > 50000) return;
      const { javaLabels } = java(document);
      if (javaLabels.length) return javaLabels.map(({ startLine, endLine }) => new vscode.FoldingRange(startLine, endLine));
    }
  }));
  if (vscode.languages?.registerFoldingRangeProvider) context.subscriptions.push(vscode.languages.registerFoldingRangeProvider('xml', {
    provideFoldingRanges(document) {
      const tags = xmlFolds(document.getText(), { xmlTags: true, xmlEntities: false });
      return tags.length ? tags.map(tag => new vscode.FoldingRange(tag.startLine, tag.endLine)) : undefined;
    }
  }));
  return { answer, setSqlContext(value) { sqlContext = value; } };
}

module.exports = { registerDefaultFolds, FOLD_SETTING };
