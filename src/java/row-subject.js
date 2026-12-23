'use strict';

// What a row of the Project view stands for, for the keys that work on it (docs/desktop-04910-project-row-keys.md).

const path = require('node:path');
const { javaFile } = require('./java-syntax');
const { packageOf } = require('./usage-target');

const inside = (folder, file) => { const way = path.relative(folder, file); return way === '' || way !== '..' && !way.startsWith('..' + path.sep) && !path.isAbsolute(way); };
const pad = value => String(value).padStart(2, '0');

/** The type a Java file is about: its only top-level type, named like the file. Undefined for a file with several types or another name. */
function onlyType(text, file) {
  const types = javaFile(text).parts.filter(node => node.type === 'type' && !node.parent); if (types.length !== 1) return undefined;
  const [start, end] = types[0].name, name = text.slice(start, end); return path.basename(file).toLowerCase() === `${name.toLowerCase()}.java` && path.basename(file).startsWith(name) ? { name, offset: start } : undefined;
}
/** The folders with sources of the imported projects; those of resources hold no packages. */
const sourceFolders = java => (java.workbench?.getSnapshot?.()?.projects ?? []).flatMap(project => project.sourceRoots ?? []).filter(root => typeof root?.path === 'string' && !/[\\/]resources$/iu.test(root.path)).map(root => root.path);

/** The address of the row a command is for: the row it was given, or the one with the focus. */
async function rowUri(vscode, item) {
  const given = item?.resourceUri ?? item; if (given?.scheme) return given;
  const value = await Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.projectFocus')).catch(() => undefined);
  return typeof value === 'string' && value ? vscode.Uri.parse(value) : undefined;
}
/** kind: 'class' for a file that is about one type, 'java' for another Java file, 'file', 'package' for a folder of sources, 'folder'. */
async function subjectOf(vscode, java, item) {
  const uri = await rowUri(vscode, item); if (uri?.scheme !== 'file' || typeof uri.fsPath !== 'string') return undefined;
  const status = await Promise.resolve(vscode.workspace.fs.stat(uri)).catch(() => undefined); if (!status) return undefined;
  const base = { uri, name: path.basename(uri.fsPath), status };
  if (status.type & vscode.FileType.Directory) {
    // The folder of the sources itself is the package without a name.
    const root = sourceFolders(java).filter(item => inside(item, uri.fsPath)).sort((a, b) => b.length - a.length)[0];
    return root === undefined ? { ...base, kind: 'folder' } : { ...base, kind: 'package', packageName: path.relative(root, uri.fsPath).split(path.sep).join('.') };
  }
  if (!/\.java$/iu.test(uri.fsPath)) return { ...base, kind: 'file' };
  const document = await vscode.workspace.openTextDocument(uri), text = document.getText(), own = onlyType(text, uri.fsPath);
  return { ...base, kind: own ? 'class' : 'java', document, text, packageName: packageOf(text), ...own ? { typeName: own.name, offset: own.offset } : {} };
}

/** The name of the language a file is written in, as its extension gives it. Undefined for a file that is no text. */
async function languageName(vscode, uri) {
  const id = await Promise.resolve(vscode.workspace.openTextDocument(uri)).then(document => document.languageId, () => undefined); if (!id) return undefined;
  const known = (vscode.extensions?.all ?? []).flatMap(item => item.packageJSON?.contributes?.languages ?? []).find(item => item?.id === id && item.aliases?.length); return known?.aliases[0] ?? id;
}

/** A size as the documentation of a file tells it. */
function sizeText(bytes) {
  let value = bytes, step = 0; const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  while (value >= 1000 && step < units.length - 1) { value /= 1000; step++; }
  return `${step ? Number(value.toFixed(2)) : value} ${units[step]}`;
}
const timeText = time => { const at = new Date(time); return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`; };
/** The documentation page of a file that has no class of its own: its path, then what is known about it. */
function filePage({ uri, name, status }, { type, where } = {}) {
  const line = (label, value) => ({ t: 'p', c: [{ t: 'span', k: 'label', c: [`${label}: `] }, value] });
  return { kind: 'file', name, label: name, definition: [uri.fsPath], sections: [], links: [], content: [line('Size', sizeText(status.size ?? 0)), ...type ? [line('Type', type)] : [],
    ...status.mtime ? [line('Modified', timeText(status.mtime))] : [], ...status.ctime ? [line('Created', timeText(status.ctime))] : []], ...where ? { place: { icon: 'module', text: where } } : {} };
}

module.exports = { filePage, inside, languageName, onlyType, rowUri, sizeText, subjectOf, timeText };
