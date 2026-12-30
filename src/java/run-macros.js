'use strict';

const os = require('node:os');
const path = require('node:path');

// The names between two dollar signs that the fields of a run configuration may hold. `$Name$` becomes a value when the
// configuration runs, and `$Name(text)$` gives the name something to work with.

const MACRO = /\$(\/?[A-Za-z_]\w*)(?:\(([^)]*)\))?\$/gu;
const slashes = value => value?.replaceAll('\\', '/');
const without = name => name.slice(0, name.length - path.extname(name).length);
// `isFolder`: the menu of a folder was used, so the folder is what the names are about.
const folderOf = c => c.file && (c.isFolder ? c.file : path.dirname(c.file));
const seen = (root, file) => root && file ? path.relative(root, file) || '.' : undefined;

// name, what the list says about it, how it is found. `c` knows the project, the module and the editor.
const MACROS = [
  ['PROJECT_DIR', 'Folder of the project', c => c.root],
  ['USER_HOME', 'Home folder of the user', () => os.homedir()],
  ['MAVEN_REPOSITORY', 'Local Maven repository', () => path.join(os.homedir(), '.m2', 'repository')],
  ['MODULE_DIR', 'Folder of the module', c => c.moduleRoot || c.root, true],
  ['MODULE_WORKING_DIR', 'Folder the module runs in', c => c.moduleRoot || c.root, true],
  ['ColumnNumber', 'Column of the caret', c => c.caret && String(c.caret.character + 1)],
  ['ContentRoot', 'Folder of the project that holds the file', c => c.root],
  ['FileDir', 'Folder of the file', folderOf],
  ['FileDirName', 'Name of the folder of the file', c => c.file && path.basename(folderOf(c))],
  ['FileDirRelativeToProjectRoot', 'Folder of the file, seen from the project', c => seen(c.root, folderOf(c))],
  ['FileEncoding', 'Encoding of the file', c => c.file && (c.encoding || 'UTF-8')],
  ['FileExt', 'Extension of the file', c => c.file && path.extname(c.file).slice(1)],
  ['FileName', 'Name of the file', c => c.file && path.basename(c.file)],
  ['FileNameWithoutAllExtensions', 'Name of the file up to its first dot', c => c.file && path.basename(c.file).replace(/(?!^)\..*$/u, '')],
  ['FileNameWithoutExtension', 'Name of the file without its extension', c => c.file && without(path.basename(c.file))],
  ['FileParentDir', 'Folder above the file, or the one with the name given', (c, name) => {
    if (!c.file) return undefined;
    let folder = folderOf(c);
    if (!name) return folder;
    while (path.basename(folder) !== name) { const up = path.dirname(folder); if (up === folder) return undefined; folder = up; }
    return path.dirname(folder);
  }],
  ['FilePath', 'Path of the file', c => c.file],
  ['FilePathRelativeToProjectRoot', 'Path of the file, seen from the module', c => seen(c.moduleRoot || c.root, c.file)],
  ['FilePrompt', 'A file chosen when it runs', async c => c.pickFile?.()],
  ['FileRelativeDir', 'Folder of the file, seen from the project folder', c => seen(c.root, folderOf(c))],
  ['FileRelativePath', 'Path of the file, seen from the project folder', c => seen(c.root, c.file)],
  ['JDKPath', 'Folder of the JDK', c => c.jdk],
  ['LineNumber', 'Line of the caret', c => c.caret && String(c.caret.line + 1)],
  ['ModuleName', 'Name of the module', c => c.module],
  ['ModuleSdkPath', 'Folder of the SDK of the module', c => c.jdk],
  ['OSName', 'Name of the operating system', () => ({ win32: 'windows', darwin: 'mac' })[process.platform] || process.platform],
  ['OSUser', 'Name of the user', () => os.userInfo().username],
  ['Password', 'A password asked for when it runs', async c => c.ask?.('Enter password:', '', true)],
  ['ProjectFileDir', 'Folder of the project files', c => c.root],
  ['ProjectName', 'Name of the project', c => c.root && path.basename(c.root)],
  ['Prompt', 'A text asked for when it runs', async (c, title) => c.ask?.(title || 'Enter parameters:', '')],
  ['SelectedText', 'Text selected in the editor', c => c.selected],
  ['SelectionEndColumn', 'Last column of the selection', c => c.selection && String(c.selection.end.character + 1)],
  ['SelectionEndLine', 'Last line of the selection', c => c.selection && String(c.selection.end.line + 1)],
  ['SelectionStartColumn', 'First column of the selection', c => c.selection && String(c.selection.start.character + 1)],
  ['SelectionStartLine', 'First line of the selection', c => c.selection && String(c.selection.start.line + 1)],
  ['TempDir', 'Folder for temporary files', () => os.tmpdir()],
  ['UnixSeparators', 'The text given, with / between its parts', (_c, value) => slashes(value)],
  ['/FileDirRelativeToProjectRoot', 'Folder of the file seen from the project, with /', c => slashes(seen(c.root, folderOf(c)))],
  ['/FilePathRelativeToProjectRoot', 'Path of the file seen from the module, with /', c => slashes(seen(c.moduleRoot || c.root, c.file))],
  ['/FileRelativeDir', 'Folder of the file seen from the project folder, with /', c => slashes(seen(c.root, folderOf(c)))],
  ['/FileRelativePath', 'Path of the file seen from the project folder, with /', c => slashes(seen(c.root, c.file))]
].map(([name, about, read, hidden]) => ({ name, about, read, hidden: hidden === true, asks: ['Prompt', 'FilePrompt', 'Password'].includes(name) }));
const byName = new Map(MACROS.map(macro => [macro.name, macro]));

class Cancelled extends Error {}
// Names that are unknown stay as they are, and so do those that say nothing here, unless `missing` is what stands for them. A
// question answered with Cancel ends the run.
async function expand(value, context, { preview = false, missing } = {}) {
  let result = '', at = 0;
  for (const found of String(value ?? '').matchAll(MACRO)) {
    const macro = byName.get(found[1]);
    let read;
    if (macro && !(preview && macro.asks)) {
      read = await macro.read(context, found[2]);
      if (read === undefined && macro.asks && !preview) throw new Cancelled('The run was cancelled.');
    }
    result += value.slice(at, found.index) + (read ?? (macro && missing) ?? found[0]);
    at = found.index + found[0].length;
  }
  return result + String(value ?? '').slice(at);
}
const catalog = () => MACROS.filter(macro => !macro.hidden).map(({ name, about, asks }) => ({ name, about, asks }));
/** The names for a list, each with what it stands for now. */
const describe = context => Promise.all(catalog().map(async macro => {
  const whole = `$${macro.name}$`, text = macro.asks ? whole : await expand(whole, context, { preview: true });
  return { ...macro, preview: text === whole ? '' : text };
}));

// What the macros see: the project of the workspace, the module of the configuration and the file in front. `file` names another
// file or folder, which has no caret.
function macroContext(vscode, { root, project, jdk, file: given, isFolder = false, title = 'Run Configuration' } = {}) {
  const editor = vscode.window.activeTextEditor, document = editor?.document;
  const front = document?.uri.scheme === 'file' ? document.uri.fsPath : undefined, file = given ?? front, isFront = file !== undefined && file === front;
  return { root, moduleRoot: project?.root, module: project?.name, jdk: jdk || project?.jdk || undefined, file, isFolder,
    caret: isFront ? editor.selection?.active : undefined, selection: isFront ? editor.selection : undefined, selected: isFront && editor.selection ? document.getText(editor.selection) : undefined,
    encoding: isFront || given === undefined ? document?.encoding : undefined,
    ask: (prompt, value, password) => vscode.window.showInputBox({ title, prompt, value, password }),
    pickFile: async () => (await vscode.window.showOpenDialog({ canSelectMany: false }))?.[0]?.fsPath };
}

module.exports = { Cancelled, catalog, describe, expand, macroContext };
