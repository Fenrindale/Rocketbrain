'use strict';

// What the file operations of the Project tool window ask and change, without the editor: the words and forms of their dialogs
// (docs/desktop-03060-project-files.md), the edits of the Java engine, and the usages a safe delete shows.
const path = require('node:path');
const { describeJavaSource, javaIdentifier } = require('./java/copy-class');
const { validateCopyName } = require('./db/project-file-copy');

const same = (a, b) => !path.relative(a, b);
const contained = (root, file) => { const relative = path.relative(root, file); return relative === '' || relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative); };
// Windows and the originals write the drive in upper case; Code OSS gives paths a lower-case one.
const shownPath = file => file.replace(/^[a-z]:/u, drive => drive.toUpperCase());
// The originals shorten a directory to the part under the module.
const shortPath = (root, file) => `..${path.sep}${path.relative(root, file)}`;
const COMMENTS = { id: 'comments', label: 'Search in comments and strings', off: true }, OCCURRENCES = { id: 'occurrences', label: 'Search for text occurrences', off: true };
const REFERENCES = { id: 'references', label: 'Search for references', off: true };
const qualified = target => target.packageName ? `${target.packageName}.${target.name}` : target.name;

/** Nothing inside a selected directory is taken a second time. */
const topMost = entries => entries.filter(entry => !entries.some(other => other !== entry && (other.directory && !same(other.file, entry.file) && contained(other.file, entry.file) ||
  same(other.file, entry.file) && entries.indexOf(other) < entries.indexOf(entry))));

/** What a row is: a type with the name of its file, another file, a package or another directory. */
function describeTarget(entry, { text, sourceRoot } = {}) {
  const base = path.basename(entry.file);
  if (!entry.directory) {
    const name = path.parse(base).name, info = /\.java$/iu.test(base) && typeof text === 'string' ? describeJavaSource(text, name) : undefined;
    return info?.type ? { ...entry, kind: 'type', word: info.type.kind, name, packageName: info.packageName, at: info.type.start, text, sourceRoot, test: /@(?:Test|ParameterizedTest|RepeatedTest)\b/u.test(text) } : { ...entry, kind: 'file', word: 'file', name: base };
  }
  const parts = sourceRoot && !same(sourceRoot, entry.file) ? path.relative(sourceRoot, entry.file).split(path.sep) : [];
  return parts.length && parts.every(javaIdentifier) ? { ...entry, kind: 'package', word: 'package', name: base, packageName: parts.join('.'), sourceRoot } : { ...entry, kind: 'directory', word: 'directory', name: base };
}

function renameForm(target, value) {
  const type = target.kind === 'type', shown = type ? qualified(target) : target.kind === 'package' ? target.packageName : target.name;
  const stem = target.kind === 'file' ? path.parse(value).name.length : undefined;
  return { kind: 'form', title: 'Rename', ok: 'Refactor', width: 427, label: `Rename ${target.word} '${shown}' and its usages to:`, name: { value, ...stem !== undefined && { stem } }, scope: true, preview: 'off',
    checks: type ? [COMMENTS, OCCURRENCES, ...target.test ? [] : [{ id: 'tests', label: 'Rename tests', off: true }], { id: 'inheritors', label: 'Rename inheritors', off: true }, { id: 'variables', label: 'Rename variables', off: true }]
      : target.kind === 'package' ? [COMMENTS, OCCURRENCES] : [REFERENCES, COMMENTS],
    ...type && { columns: 2 } };
}
/** Rename File: the file by its whole name, whatever stands in it. */
const renameFileForm = (target, value) => ({ ...renameForm({ ...target, kind: 'file', word: 'file', name: path.basename(target.file) }, value), width: 374 });
const packageQuestion = (packageName, places, selected) => ({ kind: 'question', title: 'Rename Package Directories', width: 483,
  text: `The package '${packageName}' is made of these directories:\n\n${places.map(place => shownPath(place) + (same(place, selected) ? ' (selected)' : '')).join('\n')}\n\nRename it in all of them, or in the selected one only?`,
  buttons: [{ id: 'all', label: 'All Directories' }, { id: 'one', label: 'Selected Directory Only' }] });

/** Why a name cannot be given; nothing when it can. */
function nameProblem(target, name) {
  if (target.kind === 'type' || target.kind === 'package') return javaIdentifier(name) ? undefined : `Java cannot use '${name}' as a name.`;
  try { validateCopyName(name); return undefined; } catch { return `'${name}' cannot be a file name.`; }
}

const counted = (count, word, plural = word === 'class' ? 'classes' : word + 's') => `${count} ${count === 1 ? word : plural}`;
function deleteForm(targets) {
  const folders = targets.filter(target => target.directory);
  // A selection with a directory asks about the directories only, as the original does.
  if (folders.length) {
    const one = folders.length === 1 ? folders[0] : undefined;
    return { kind: 'question', title: 'Delete', width: 440, buttons: [{ id: 'ok', label: 'Delete' }],
      text: `${one ? `Delete directory "${one.name}"?` : `Delete ${counted(folders.length, 'directory', 'directories')}?`}\n${one ? `Everything in "${one.name}" is deleted with it.` : 'Everything in them is deleted too.'}\nUndo may not bring all of it back.` };
  }
  const words = [...new Set(targets.map(target => target.word))].sort((a, b) => (a === 'file') - (b === 'file')), types = targets.some(target => target.kind === 'type');
  const label = targets.length === 1 ? `Delete ${targets[0].word} "${targets[0].name}"?` : `Delete ${words.map(word => counted(targets.filter(target => target.word === word).length, word)).join(' and ')}?`;
  // A usage search needs the Java engine, which knows types and not other files.
  return { kind: 'form', title: 'Delete', width: 400, ok: 'OK', label, checks: [{ id: 'safe', label: 'Safe delete (with usage search)', checked: types, off: !types, wide: true }, COMMENTS, ...types ? [OCCURRENCES] : []], columns: 2 };
}

/** Asked when the Find tool window runs a safe delete once more. */
function safeDeleteForm(targets) {
  return { ...deleteForm(targets), title: 'Safe Delete', label: deleteForm(targets).label.replace(/\?$/u, ' if nothing uses it?'), checks: [COMMENTS, OCCURRENCES] };
}

function moveForm(targets, { packages, roots, folder, project }) {
  const [first] = targets;
  if (targets.every(target => target.kind === 'type')) {
    const choices = roots.map(shownPath), root = shownPath(first.sourceRoot ?? folder);
    return { kind: 'form', title: 'Move', ok: 'Refactor', width: 440, heading: targets.length === 1 ? `Move ${first.word} ${qualified(first)}` : 'Move specified classes', package: { value: first.packageName, names: packages },
      checks: [COMMENTS, OCCURRENCES], columns: 2, folder: { value: root, choices, caption: 'Target destination directory:', under: true }, open: false, preview: 'off' };
  }
  if (targets.length === 1 && first.kind === 'package') return { kind: 'form', title: 'Move', ok: 'Refactor', width: 516, label: `Move:   ${shortPath(project, first.file)}`,
    folder: { value: shownPath(first.file), choices: [], caption: 'To directory:', hint: true }, checks: [COMMENTS, OCCURRENCES], preview: 'off' };
  return { kind: 'form', title: 'Move', ok: 'Refactor', width: 516, heading: targets.length === 1 ? `Move ${first.directory ? 'directory' : 'file'} ${shownPath(first.file)}` : 'Move specified elements',
    folder: { value: shownPath(folder), choices: [], caption: 'To directory:', hint: true }, checks: [REFERENCES], open: false };
}
const moveQuestion = (target, project) => ({ kind: 'question', title: 'Move Directory', width: 432, text: `${shortPath(project, target.file)}\n\nMove it to another source root, or to another directory?`,
  buttons: [{ id: 'directory', label: 'To Directory' }, { id: 'root', label: 'To Source Root' }] });
/** Copy Class: the new name, the package and the source root of the copy. */
const copyClassForm = (target, { name, packageName, packages, root, roots }) => ({ kind: 'form', title: 'Copy Class', ok: 'OK', width: 460, heading: `Copy ${target.word} ${qualified(target)}`,
  name: { value: name, caption: 'New name:' }, package: { value: packageName, names: packages, caption: 'Destination package:' },
  folder: { value: shownPath(root), choices: roots.map(shownPath), caption: 'Target destination directory:', pick: true }, open: true });
const copyForm = (targets, { name, folder }) => ({ kind: 'form', title: 'Copy', ok: 'OK', width: 516,
  heading: targets.length === 1 ? `Copy ${targets[0].directory ? 'directory' : 'file'} ${shownPath(targets[0].file)}` : targets.some(target => target.directory) ? 'Copy specified files and directories' : 'Copy specified files',
  ...targets.length === 1 && { name: { value: name, stem: targets[0].directory ? undefined : path.parse(name).name.length, caption: 'New name:' } },
  folder: { value: shownPath(folder), choices: [], caption: 'To directory:', hint: true }, open: !targets.some(target => target.directory) });

/** The rows of the Copy window; line is that of the caret when an editor asks, repository the folder of the Git repository. */
function pathRows(target, { folder, line, repository, sourceRoot } = {}) {
  const relative = (root, file) => path.relative(root, file).split(path.sep).join('/') || '.';
  const root = target.sourceRoot ?? sourceRoot, content = folder && relative(folder, target.file), source = root && contained(root, target.file) && !same(root, target.file) ? relative(root, target.file) : undefined;
  const places = [...line ? [{ id: 'line', label: 'Path with Line Number', detail: `${source ?? content ?? [path.basename(path.dirname(target.file)), path.basename(target.file)].join('/')}:${line}` }] : [],
    ...content ? [{ id: 'content', label: 'Path from Content Root', detail: content }] : [], ...source ? [{ id: 'source', label: 'Path from Source Root', detail: source }] : [],
    ...repository && contained(repository, target.file) ? [{ id: 'repository', label: 'Path From Repository Root', detail: relative(repository, target.file) }] : []];
  if (places.length) places[0].separator = true;
  return [{ id: 'absolute', label: 'Absolute Path', shortcut: 'Ctrl+Shift+C', detail: shownPath(target.file) }, { id: 'name', label: 'File Name', detail: path.basename(target.file) },
    ...places, { id: 'reference', label: 'Copy Reference', detail: line ? '' : target.kind === 'type' ? qualified(target) : target.kind === 'package' ? target.packageName : content, separator: true }];
}

// ---- Edits of the Java engine ----
/** The text edits of a workspace edit by file, each once, and the files it renames. */
function engineEdits(edit) {
  const texts = new Map(), renames = [];
  const add = (uri, edits) => {
    const list = texts.get(uri) ?? []; texts.set(uri, list);
    for (const item of edits ?? []) {
      const key = JSON.stringify([item.range, item.newText]);
      if (!list.some(other => JSON.stringify([other.range, other.newText]) === key)) list.push(item);
    }
  };
  for (const change of edit?.documentChanges ?? []) {
    if (change.kind === 'rename') renames.push({ oldUri: change.oldUri, newUri: change.newUri });
    else if (!change.kind) add(change.textDocument.uri, change.edits);
  }
  if (!edit?.documentChanges) for (const [uri, edits] of Object.entries(edit?.changes ?? {})) add(uri, edits);
  return { texts, renames };
}

const positionAt = (text, offset) => { const before = text.slice(0, offset), line = before.split('\n').length - 1; return { line, character: offset - (before.lastIndexOf('\n') + 1) }; };
/** The edit that gives a moved source its new package; undefined when the engine already has one for it. */
function packageEdit(text, name, newPackage, edits = []) {
  const { packageName, packageRange } = describeJavaSource(text, name);
  if (packageName === newPackage) return undefined;
  if (!packageRange) return newPackage && !edits.length ? { range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, newText: `package ${newPackage};\n\n` } : undefined;
  const start = positionAt(text, newPackage ? packageRange.start : packageRange.declarationStart), end = positionAt(text, newPackage ? packageRange.end : packageRange.declarationEnd);
  const before = (a, b) => a.line < b.line || a.line === b.line && a.character < b.character;
  if (edits.some(edit => !before(edit.range.end, positionAt(text, packageRange.declarationStart)) && !before(positionAt(text, packageRange.declarationEnd), edit.range.start))) return undefined;
  return { range: { start, end }, newText: newPackage };
}

/** The method a position stands in, of the symbols of its file. */
function methodAt(symbols, position) {
  const inside = range => range && (range.start.line < position.line || range.start.line === position.line && range.start.character <= position.character) &&
    (position.line < range.end.line || position.line === range.end.line && position.character <= range.end.character);
  for (const symbol of symbols ?? []) {
    if (!inside(symbol.range)) continue;
    // 6 and 9: a method and a constructor.
    return methodAt(symbol.children, position) ?? ([6, 9].includes(symbol.kind) ? symbol.name.replace(/\(.*$/u, '') + '()' : undefined);
  }
  return undefined;
}

/** One usage as a row of Conflicts Detected: where it stands, its line and the lines around it. */
function conflictRow(text, { file, range, project, symbols }) {
  const lines = text.split(/\r\n|\r|\n/u), { line } = range.start, first = Math.max(0, line - 40), code = lines[line] ?? '', method = methodAt(symbols, range.start);
  const name = path.parse(file).name, { packageName } = describeJavaSource(text, name);
  return { at: [{ text: path.basename(project), icon: 'root-folder' }, ...packageName ? [{ text: packageName, icon: 'package' }] : [], { text: name, icon: 'symbol-class' }, ...method ? [{ text: method, icon: 'symbol-method' }] : []],
    detail: String(line + 1), file: shownPath(file), text: code.trim().slice(0, 300), line, from: range.start.character, to: range.end.line === line ? range.end.character : code.length, source: lines.slice(first, line + 41).map(row => row.slice(0, 2000)), first };
}

module.exports = { conflictRow, methodAt, contained, copyClassForm, copyForm, deleteForm, describeTarget, engineEdits, moveForm, moveQuestion, nameProblem, packageEdit, packageQuestion, pathRows, renameFileForm, renameForm, safeDeleteForm, same, shownPath, topMost };
