'use strict';

// IntelliJ IDEA's F5 (Copy) for the Java mode: a Java file whose top-level type is named after the file opens
// Copy Class, any other file opens the Copy dialog that DataGrip mode already uses.
const fs = require('node:fs');
const path = require('node:path');
const { copyProjectFile, validateCopyName } = require('../db/project-file-copy');
const { tellCreated } = require('../made-files');

const KEYWORDS = new Set(('abstract assert boolean break byte case catch char class const continue default do double else ' +
  'enum extends final finally float for goto if implements import instanceof int interface long native new package ' +
  'private protected public return short static strictfp super switch synchronized this throw throws transient try ' +
  'void volatile while true false null _').split(' '));

function javaIdentifier(name) {
  return typeof name === 'string' && name.length <= 255 && /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(name) && !KEYWORDS.has(name);
}

function javaPackageName(name) {
  return name === '' || typeof name === 'string' && name.length <= 1024 && name.split('.').every(javaIdentifier);
}

// The code of a Java source as tokens: identifiers and everything else, with comments, strings, text blocks and
// character literals kept whole so that nothing inside them is mistaken for a name.
function* javaTokens(text) {
  let index = 0;
  while (index < text.length) {
    const start = index, char = text[index], next = text[index + 1];
    if (char === '/' && next === '/') {
      const end = text.indexOf('\n', index);
      index = end < 0 ? text.length : end;
      yield { kind: 'comment', start, end: index };
    } else if (char === '/' && next === '*') {
      const end = text.indexOf('*/', index + 2);
      index = end < 0 ? text.length : end + 2;
      yield { kind: 'comment', start, end: index };
    } else if (text.startsWith('"""', index)) {
      index += 3;
      while (index < text.length && !text.startsWith('"""', index)) index += text[index] === '\\' ? 2 : 1;
      index = Math.min(text.length, index + 3);
      yield { kind: 'string', start, end: index };
    } else if (char === '"' || char === '\'') {
      index++;
      while (index < text.length && text[index] !== char && text[index] !== '\n') index += text[index] === '\\' ? 2 : 1;
      index = Math.min(text.length, index + 1);
      yield { kind: 'string', start, end: index };
    } else if (/[\p{L}_$]/u.test(char)) {
      index++;
      while (index < text.length && /[\p{L}\p{N}_$]/u.test(text[index])) index++;
      yield { kind: 'name', start, end: index, text: text.slice(start, index) };
    } else {
      index++;
      yield { kind: 'other', start, end: index, text: char };
    }
  }
}

// The package declaration (its name and where the name is written) and whether a top-level class, interface,
// enum or record has the given name, with its kind and where the name is written.
function describeJavaSource(text, typeName) {
  const tokens = [...javaTokens(text)].filter(token => token.kind === 'name' || token.kind === 'other' && /\S/.test(token.text));
  let packageName = '', packageRange, depth = 0, hasType = false, type;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.kind === 'other') {
      if (token.text === '{') depth++;
      else if (token.text === '}') depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0 && token.text === 'package' && !packageRange && !hasType) {
      const parts = [];
      let cursor = index + 1;
      while (tokens[cursor]?.kind === 'name') {
        parts.push(tokens[cursor].text);
        if (tokens[cursor + 1]?.text !== '.') break;
        cursor += 2;
      }
      if (parts.length && tokens[cursor + 1]?.text === ';') {
        packageName = parts.join('.');
        packageRange = { start: tokens[index + 1].start, end: tokens[cursor].end, declarationStart: token.start, declarationEnd: tokens[cursor + 1].end };
      }
    }
    const previous = tokens[index - 1];
    if (depth === 0 && token.text === typeName && previous?.kind === 'name' &&
      ['class', 'interface', 'enum', 'record'].includes(previous.text)) {
      hasType = true;
      type ??= { kind: previous.text === 'interface' && tokens[index - 2]?.text === '@' ? 'annotation' : previous.text, start: token.start, end: token.end };
    }
  }
  return { packageName, packageRange, hasType, ...(type && { type }) };
}

// The copy's text: the type and every use of its simple name renamed, and the package declaration changed.
function copiedJavaSource(text, { oldName, newName, newPackage }) {
  const { packageRange } = describeJavaSource(text, oldName);
  let output = '', position = 0;
  const replace = (start, end, value) => { output += text.slice(position, start) + value; position = end; };
  if (packageRange && newPackage) replace(packageRange.start, packageRange.end, newPackage);
  else if (packageRange) {
    let end = packageRange.declarationEnd;
    while (/[ \t]/.test(text[end] ?? '')) end++;
    if (text[end] === '\r') end++;
    if (text[end] === '\n') end++;
    while (/^\r?\n/.test(text.slice(end, end + 2))) end += text[end] === '\r' ? 2 : 1;
    replace(packageRange.declarationStart, end, '');
  }
  const prefix = !packageRange && newPackage ? `package ${newPackage};\n\n` : '';
  for (const token of javaTokens(text)) {
    if (token.kind !== 'name' || token.text !== oldName || token.start < position) continue;
    replace(token.start, token.end, newName);
  }
  return prefix + output + text.slice(position);
}

/**
 * The text of a copy in another package with an import for each class of the old one that it names. siblings: the classes of the old package,
 * which needed none there.
 */
function withSiblingImports(text, { oldPackage, newPackage, newName, siblings }) {
  if (!oldPackage || oldPackage === newPackage) return text;
  const tokens = [...javaTokens(text)].filter(token => token.kind === 'name' || token.kind === 'other' && /\S/.test(token.text)), known = new Set(siblings), used = new Set(), own = new Set([newName]);
  const { packageRange } = describeJavaSource(text, newName); let end = packageRange?.declarationEnd ?? 0, last = 0, depth = 0;
  for (let at = 0; at < tokens.length; at++) {
    const { kind, text: word } = tokens[at];
    if (kind === 'other') { if (word === '{') depth++; else if (word === '}') depth--; continue; }
    if (depth === 0 && word === 'import') {
      const isStatic = tokens[at + 1]?.text === 'static', parts = []; for (at += isStatic ? 2 : 1; at < tokens.length && tokens[at].text !== ';'; at++) if (tokens[at].text !== '.') parts.push(tokens[at].text);
      if (!isStatic) { if (parts.at(-1) !== '*') own.add(parts.at(-1)); else if (parts.slice(0, -1).join('.') === oldPackage) return text; }
      last = tokens[at]?.end ?? last; continue;
    }
    if (depth === 0 && word === 'package') { while (at < tokens.length && tokens[at].text !== ';') at++; continue; }
    if (['class', 'interface', 'enum', 'record'].includes(tokens[at - 1]?.text)) own.add(word);
    // What stands behind a dot belongs to what stands before it.
    else if (known.has(word) && tokens[at - 1]?.text !== '.') used.add(word);
  }
  const added = [...used].filter(name => !own.has(name)).sort(), eol = text.includes('\r\n') ? '\r\n' : '\n'; if (!added.length) return text;
  const lines = added.map(name => `import ${oldPackage}.${name};`).join(eol); end = Math.max(end, last);
  return last ? text.slice(0, end) + eol + lines + text.slice(end) : end ? text.slice(0, end) + eol + eol + lines + text.slice(end) : lines + eol + eol + text;
}
/** The classes of a package in the source roots, by the names of their files. */
async function classesOf(packageName, roots) {
  const lists = await Promise.all(roots.map(root => fs.promises.readdir(path.join(root, ...packageName.split('.'))).catch(() => [])));
  return [...new Set(lists.flat().filter(name => /\.java$/iu.test(name)).map(name => path.parse(name).name).filter(javaIdentifier))];
}

// The source root that holds a package: the file's folder without the package's folders.
function javaSourceRoot(file, packageName) {
  const folder = path.dirname(file);
  if (!packageName) return folder;
  const segments = packageName.split('.');
  const tail = folder.split(/[\\/]/).slice(-segments.length);
  const same = process.platform === 'win32' ? (a, b) => a.toLowerCase() === b.toLowerCase() : (a, b) => a === b;
  if (tail.length !== segments.length || !tail.every((part, index) => same(part, segments[index]))) return undefined;
  return path.resolve(folder, ...segments.map(() => '..'));
}

// The packages under a source root, the copied class's own first, for the Destination package list.
async function javaPackages(root, current, { limit = 100, readdir = fs.promises.readdir } = {}) {
  const found = [current], queue = [[root, '']];
  while (queue.length && found.length < limit) {
    const [folder, name] = queue.shift();
    let entries;
    try { entries = await readdir(folder, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (!entry.isDirectory() || !javaIdentifier(entry.name)) continue;
      const child = name ? name + '.' + entry.name : entry.name;
      if (!found.includes(child)) found.push(child);
      if (found.length >= limit) break;
      queue.push([path.join(folder, entry.name), child]);
    }
  }
  return found;
}

function registerJavaCopy(vscode, { mode, roots = () => (vscode.workspace.workspaceFolders || []).map(folder => folder.uri.fsPath) }) {
  const trusted = () => { if (!vscode.workspace.isTrusted) throw Error('Trust the project before copying its files.'); };
  async function sourceText(uri) {
    const open = (vscode.workspace.textDocuments || []).find(document => !document.isClosed && document.uri?.toString() === uri.toString());
    return open ? open.getText() : fs.promises.readFile(uri.fsPath, 'utf8');
  }
  async function openCopy(file) {
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
    await vscode.window.showTextDocument(document, { preview: false });
  }
  async function copyClass(uri, text, info, name) {
    const root = javaSourceRoot(uri.fsPath, info.packageName);
    const packages = root ? await javaPackages(root, info.packageName) : [info.packageName];
    const { contained, copyClassForm } = require('../project-files');
    const found = await Promise.resolve(vscode.commands.executeCommand('rocketbrain.project.sourceRoots')).catch(() => undefined);
    const ownRoot = root ?? path.dirname(uri.fsPath), places = [ownRoot, ...(Array.isArray(found) ? found : []).filter(place => path.relative(ownRoot, place))];
    let newName = name, newPackage = info.packageName, newRoot = ownRoot;
    for (;;) {
      const response = await vscode.commands.executeCommand('rocketbrain.desktop.projectItemDialog',
        copyClassForm({ word: info.type?.kind ?? 'class', name, packageName: info.packageName }, { name: newName, packageName: newPackage, packages, root: newRoot, roots: places }));
      if (!response || response.action !== 'ok') return;
      newName = String(response.name ?? '').trim();
      newPackage = String(response.package ?? '').trim();
      newRoot = path.resolve(String(response.folder || ownRoot).trim());
      let target;
      try {
        trusted();
        if (!javaIdentifier(newName)) throw Error(`${newName || 'The name'} is not a valid Java class name.`);
        if (!javaPackageName(newPackage)) throw Error(`${newPackage} is not a valid package name.`);
        if (!root && newPackage !== info.packageName) throw Error('The class is not in a folder that matches its package.');
        if (path.relative(ownRoot, newRoot) && !roots().filter(Boolean).some(folder => contained(folder, newRoot))) throw Error('The directory is outside the project.');
        const folder = root ? path.join(newRoot, ...newPackage.split('.').filter(Boolean)) : newRoot;
        target = path.join(folder, newName + '.java');
        await fs.promises.mkdir(folder, { recursive: true });
        const copied = copiedJavaSource(await sourceText(uri), { oldName: name, newName, newPackage });
        const siblings = root && info.packageName && newPackage !== info.packageName ? (await classesOf(info.packageName, places)).filter(other => other !== name) : [];
        await fs.promises.writeFile(target, withSiblingImports(copied, { oldPackage: info.packageName, newPackage, newName, siblings }), { flag: 'wx' });
      } catch (error) {
        const message = error.code === 'EEXIST' ? `${newName}.java already exists in ${newPackage || 'the default package'}.` : error.message;
        const retry = await vscode.window.showErrorMessage('Copy Class: ' + message, 'Reopen Copy Class');
        if (retry !== 'Reopen Copy Class') return;
        continue;
      }
      tellCreated(vscode, [vscode.Uri.file(target)]);
      if (response.open === true) await openCopy(target);
      return vscode.Uri.file(target);
    }
  }
  async function copyFile(uri) {
    const projectRoots = roots().filter(Boolean);
    const source = uri.fsPath, sourceDirectory = path.dirname(source);
    const same = process.platform === 'win32' ? (a, b) => a.toLowerCase() === b.toLowerCase() : (a, b) => a === b;
    const inside = (root, folder) => same(folder, root) || same(folder.slice(0, root.length + 1), root + path.sep);
    if (!projectRoots.some(root => inside(root, sourceDirectory))) throw Error('The file is outside the open project.');
    const destinations = [], queue = [sourceDirectory, ...projectRoots], seen = new Set();
    while (queue.length && destinations.length < 100) {
      const folder = queue.shift();
      if (seen.has(folder.toLowerCase())) continue;
      seen.add(folder.toLowerCase());
      const root = projectRoots.find(candidate => inside(candidate, folder));
      if (!root) continue;
      destinations.push({ label: path.relative(root, folder) || path.basename(root), path: folder });
      let entries;
      try { entries = await fs.promises.readdir(folder, { withFileTypes: true }); } catch { continue; }
      for (const entry of entries) if (entry.isDirectory() && !entry.name.startsWith('.')) queue.push(path.join(folder, entry.name));
    }
    let name = path.basename(source), directory = sourceDirectory;
    for (;;) {
      const response = await vscode.commands.executeCommand('rocketbrain.desktop.copyProjectFileDialog', { name, directory, destinations });
      if (!response || response.action !== 'copy') return;
      name = response.values?.newName;
      directory = response.values?.directory;
      let copied;
      try {
        trusted();
        validateCopyName(name);
        const open = (vscode.workspace.textDocuments || []).find(document => !document.isClosed && document.uri?.toString() === uri.toString());
        if (open?.isDirty && !await open.save()) throw Error('Save the file before copying it.');
        copied = await copyProjectFile({ source, directory, name, roots: projectRoots,
          allowExternalDirectory: !destinations.some(choice => choice.path === directory) });
      } catch (error) {
        const retry = await vscode.window.showErrorMessage('Copy: ' + error.message, 'Reopen Copy');
        if (retry !== 'Reopen Copy') return;
        if (typeof directory === 'string' && !destinations.some(choice => choice.path === directory)) destinations.unshift({ label: directory, path: directory });
        continue;
      }
      tellCreated(vscode, [vscode.Uri.file(copied)]);
      if (response.values?.openInEditor === true) await openCopy(copied);
      return vscode.Uri.file(copied);
    }
  }
  // F5 in the editor copies its file, F5 in the Project tool window the selected file.
  async function copy(target) {
    trusted();
    if (mode() !== 'intellij') throw Error('Switch to IntelliJ IDEA mode before copying a class.');
    const uri = target?.scheme === 'file' && typeof target.fsPath === 'string' ? target : vscode.window.activeTextEditor?.document.uri;
    if (uri?.scheme !== 'file') throw Error('Open or select a project file to copy.');
    if ((await fs.promises.stat(uri.fsPath)).isDirectory()) throw Error('Choose a file to copy.');
    if (uri.fsPath.toLowerCase().endsWith('.java')) {
      const name = path.basename(uri.fsPath).slice(0, -'.java'.length);
      const text = await sourceText(uri);
      const info = describeJavaSource(text, name);
      if (javaIdentifier(name) && info.hasType) return copyClass(uri, text, info, name);
    }
    return copyFile(uri);
  }
  return vscode.commands.registerCommand('rocketbrain.java.copy', target =>
    copy(target).catch(error => vscode.window.showErrorMessage('Copy: ' + error.message)));
}

module.exports = { copiedJavaSource, describeJavaSource, javaIdentifier, javaPackageName, javaPackages, javaSourceRoot, registerJavaCopy, withSiblingImports };
