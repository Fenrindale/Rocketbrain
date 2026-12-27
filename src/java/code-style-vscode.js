'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { SECTION, readCodeStyle } = require('./code-style');
const { INDENTS, editorConfigStyle } = require('./code-style-files');
const { editorConfig, realFolder } = require('./editorconfig');

// Which settings of Editor > Code Style > Java count for a file: those of the page, the indents that the editor has for Java, and .editorconfig before both. docs/desktop-05020-java-layout.md

const width = value => Number.isInteger(value) && value > 0 && value <= 100 ? value : undefined;

/** What .editorconfig says about a file: { settings, own, … } of editorconfig.js. One that cannot be read counts as not there, as in IntelliJ IDEA; note hears of it. */
function configOf(vscode, document, note) {
  const { uri } = document ?? {}, folder = uri?.scheme === 'file' ? vscode.workspace.getWorkspaceFolder?.(uri) : undefined; if (!folder?.uri?.fsPath) return undefined;
  // A folder may be opened through a link.
  try { const file = uri.fsPath; return editorConfig(path.join(realFolder(path.dirname(file)), path.basename(file)), fs.realpathSync(folder.uri.fsPath)); }
  catch (error) { note?.(`.editorconfig: ${error.message}`); return undefined; }
}
const fromFiles = (config, tabSize) => config ? editorConfigStyle({ ...config.own, ...config.settings }, { tabSize }) : {};

/** The fields that differ from the usual ones, without the three of the indents: those are settings of the editor. document: the file they are for, when there is one. */
function codeStyleOf(vscode, document, config = configOf(vscode, document)) {
  const style = { ...readCodeStyle(vscode.workspace.getConfiguration(undefined, document)?.get?.(SECTION)), ...fromFiles(config) }; for (const field of INDENTS) delete style[field]; return style;
}

/**
 * All fields that lay out a document. A whole file gets the indents of the settings, as IntelliJ IDEA does it. A part of one gets those that the editor found in the file: they come as
 * options of a formatter, which call the width of an indent tabSize; without them the editor that shows the file is asked. document: one, or { uri, languageId } of a file that isn't open.
 */
function layoutStyleOf(vscode, document, { options, isWhole = true, config = configOf(vscode, document) } = {}) {
  const editor = vscode.workspace.getConfiguration('editor', document), shown = vscode.window?.visibleTextEditors?.find(item => String(item.document.uri) === String(document.uri))?.options, tab = width(editor.get('tabSize')) ?? 4, margin = editor.get('wordWrapColumn');
  const own = options ?? (shown && { tabSize: width(shown.indentSize) ?? shown.tabSize, insertSpaces: shown.insertSpaces });
  const indents = !isWhole && width(own?.tabSize) ? { TAB_SIZE: width(shown?.tabSize) ?? tab, INDENT_SIZE: own.tabSize, USE_TAB_CHARACTER: own.insertSpaces === false }
    : { TAB_SIZE: tab, INDENT_SIZE: width(editor.get('indentSize')) ?? tab, USE_TAB_CHARACTER: editor.get('insertSpaces') === false };
  return { RIGHT_MARGIN: Number.isInteger(margin) && margin > 0 ? Math.min(1000, margin) : 120, ...indents, ...codeStyleOf(vscode, document, config), ...fromFiles(config, indents.TAB_SIZE) };
}

module.exports = { codeStyleOf, configOf, layoutStyleOf };
