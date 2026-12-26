'use strict';

// Override File Type and Revert File Type Override of a file (IntelliJ IDEA 2026.3; docs/desktop-03980-override-file-type.md).
// Override File Type lists the file types of the editor by name; the chosen one is the file's type until Revert File Type Override,
// which then takes the place of the row. Rocketbrain keeps the overrides of a project in its workspace state and gives an open file
// the language of its override; after Revert the file gets back the language the editor gives it by its name and first line.
const path = require('node:path');

const KEY = 'rocketbrain.fileTypeOverrides.v1';
// The files with an override, as resources, for the rows of the editor tab menu.
const CONTEXT = 'rocketbrain.fileTypeOverrides';
// The same files with their languages, for what the window has to know of a file that is not open.
const LANGUAGES = 'rocketbrain.fileTypeOverrides.languages';
const OVERRIDE = 'rocketbrain.project.overrideFileType';
const REVERT = 'rocketbrain.project.revertFileTypeOverride';
const MAX = 2000;

const validLanguage = value => typeof value === 'string' && /^[A-Za-z0-9][\w.+#-]{0,79}$/u.test(value);
const keyOf = file => process.platform === 'win32' ? path.normalize(file).toLowerCase() : path.normalize(file);

// The saved overrides: [path, language] pairs, the first of each path kept.
function readOverrides(saved) {
  const overrides = new Map();
  for (const entry of Array.isArray(saved) ? saved.slice(0, MAX) : []) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !path.isAbsolute(entry[0]) || entry[0].length > 4096 || !validLanguage(entry[1])) continue;
    if (!overrides.has(keyOf(entry[0]))) overrides.set(keyOf(entry[0]), { file: path.normalize(entry[0]), language: entry[1] });
  }
  return overrides;
}

// The local file a row of the Project view or a tab of the editor stands for.
function fileOf(target) {
  const uri = target?.resourceUri ?? target;
  return uri?.scheme === 'file' && typeof uri.fsPath === 'string' && path.isAbsolute(uri.fsPath) ? uri.fsPath : undefined;
}

function registerFileTypeOverrides(vscode, { state, changed = () => {} }) {
  let overrides = readOverrides(state.get(KEY, [])), disposed = false;
  const publish = () => {
    const files = [...overrides.values()].map(entry => [vscode.Uri.file(entry.file).toString(), entry.language]);
    return Promise.all([[LANGUAGES, Object.fromEntries(files)], [CONTEXT, files.map(([uri]) => uri)]].map(([key, value]) => vscode.commands.executeCommand('setContext', key, value))).catch(() => {});
  };
  const save = async () => {
    await state.update(KEY, [...overrides.values()].map(entry => [entry.file, entry.language]));
    void publish(); changed();
  };
  const languageOf = file => overrides.get(keyOf(file))?.language;
  // An open file takes the language of its override, or the language it would have without one.
  const give = async (document, language) => {
    if (!language || document.languageId === language || document.isClosed) return;
    try { await vscode.languages.setTextDocumentLanguage(document, language); } catch { /* The editor no longer has that language. */ }
  };
  const openDocuments = file => (vscode.workspace.textDocuments || []).filter(document => document.uri?.scheme === 'file' && keyOf(document.uri.fsPath) === keyOf(file));
  const opened = vscode.workspace.onDidOpenTextDocument?.(document => {
    if (!disposed && document.uri?.scheme === 'file') void give(document, languageOf(document.uri.fsPath));
  });
  for (const document of vscode.workspace.textDocuments || []) if (document.uri?.scheme === 'file') void give(document, languageOf(document.uri.fsPath));

  async function override(target) {
    const file = fileOf(target);
    if (!file) throw Error('Choose a local file.');
    if (overrides.has(keyOf(file))) throw Error('The file type of this file is already overridden. Revert the override first.');
    const language = await vscode.commands.executeCommand('rocketbrain.desktop.chooseFileType');
    if (disposed || !validLanguage(language)) return undefined;
    if (overrides.size >= MAX) throw Error('Revert some file type overrides first.');
    overrides.set(keyOf(file), { file: path.normalize(file), language });
    await save();
    for (const document of openDocuments(file)) await give(document, language);
    return { status: 'overridden', file, language };
  }

  async function revert(target) {
    const file = fileOf(target);
    if (!file || !overrides.delete(keyOf(file))) return undefined;
    await save();
    for (const document of openDocuments(file)) {
      const usual = await vscode.commands.executeCommand('rocketbrain.desktop.usualFileType', document.uri.toString(), document.lineAt?.(0)?.text ?? '');
      await give(document, validLanguage(usual) ? usual : 'plaintext');
    }
    return { status: 'reverted', file };
  }

  const shown = (handler) => async target => {
    try { return await handler(target); }
    catch (error) { void vscode.window.showErrorMessage(error.message); return undefined; }
  };
  const registrations = [vscode.commands.registerCommand(OVERRIDE, shown(override)), vscode.commands.registerCommand(REVERT, shown(revert))];
  void publish();
  return {
    overridden: file => typeof file === 'string' && overrides.has(keyOf(file)),
    languageOf,
    dispose() { disposed = true; opened?.dispose?.(); for (const item of registrations) item.dispose(); }
  };
}

module.exports = { KEY, CONTEXT, LANGUAGES, OVERRIDE, REVERT, readOverrides, registerFileTypeOverrides };
