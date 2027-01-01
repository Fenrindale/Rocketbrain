'use strict';

// The file operations of the Project tool window in the Java mode: Rename (Shift+F6), Delete, Move (F6), Copy (F5), Cut, Copy and
// Paste, Copy Path/Reference… and Reload from Disk. The workbench draws the dialogs (desktop/workbench/rocketbrainProjectDialogs.ts);
// the Java engine finds the usages that change with a type or a package, and every change goes through the editor's own undo.
const fs = require('node:fs/promises');
const path = require('node:path');
const { javaPackageName, javaPackages } = require('./java/copy-class');
const { copyProjectFile } = require('./db/project-file-copy');
const { acceptConflicts } = require('./java/lombok-conflicts');
const { tellCreated } = require('./made-files');
const { contained, copyForm, deleteForm, describeTarget, engineEdits, moveForm, moveQuestion, nameProblem, packageEdit, packageQuestion, pathRows, qualified, renameFileForm, renameForm, renameKind, safeDeleteForm, same, shownPath, topMost } = require('./project-files');
const { overlaps, placeOfName, without } = require('./project-rename');
const { Stopped, createSafeDeleteSearch } = require('./safe-delete-vscode');
const { changed, smallChange } = require('./java/introduce');
const { wordsOf } = require('./java/rename-guard');
const { offsetAt, packageOf, pointAt } = require('./java/usage-target');
const { placeOfRow } = require('./db/files-rows');

const DIALOG = 'rocketbrain.desktop.projectItemDialog', REFUSE = 'rocketbrain.desktop.refusalDialog', CLIPBOARD = 'rocketbrain.desktop.fileClipboard';
const FILE = 'rocketbrain.project.file', DIRECTORY = 'rocketbrain.project.directory';
// A file row of Files says ".typed" when its file type is overridden.
const FILES_ROW = /^rocketbrain\.dbFiles\.(?:file(?:\.typed)?|directory|excludedFile|excludedDirectory)$/u, FILES_ROOT = /^rocketbrain\.dbFiles\.(?:projectRoot|attachedRoot|defaultAttachedRoot)$/u;
const MAX_SOURCES = 5000;
// The searches that were chosen: one class shares them with Safe Delete of the editor (src/java/refactoring-flows.js).
const EDITOR_SEARCHES = 'rocketbrain.java.refactoring', SEARCHES = 'rocketbrain.project.safeDelete', RENAME_SEARCHES = 'rocketbrain.project.rename', FOLLOWERS = ['tests', 'inheritors', 'variables'];
const localUri = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment && path.isAbsolute(uri.fsPath);

/** The moves the Java engine has already given its edits for: the editor asks it again on every rename, and must not. */
function createMoveGuard() {
  const moving = new Set(), key = (from, to) => `${path.normalize(from.fsPath)}\0${path.normalize(to.fsPath)}`.toLowerCase();
  return {
    covers: files => Boolean(files?.length) && files.every(file => localUri(file.oldUri) && localUri(file.newUri) && moving.has(key(file.oldUri, file.newUri))),
    async during(moves, work) {
      const keys = moves.map(([from, to]) => key(from, to));
      keys.forEach(item => moving.add(item));
      try { return await work(); } finally { keys.forEach(item => moving.delete(item)); }
    }
  };
}

/**
 * Rows of the Project view, or of Files, that are dragged onto a folder, or onto a file in it, ask for their new place in the Move window, as with F6.
 * With Ctrl held they are copied, and so is what comes from outside the program.
 */
function createProjectDrag(vscode, viewId = 'rocketbrain.project') {
  // The type the editor gives to what is dragged out of this view.
  const DRAGGED = `application/vnd.code.tree.${viewId.toLowerCase()}`, isFile = row => ([FILE, DIRECTORY].includes(row?.contextValue) || FILES_ROW.test(row?.contextValue ?? '')) && localUri(row.resourceUri);
  const isFolder = row => /irectory$/u.test(row.contextValue) || FILES_ROOT.test(row.contextValue), URIS = 'text/uri-list';
  // Files of the desktop or of Windows Explorer. A tab or a row of another view that is dragged here has addresses, but no files.
  async function fromOutside(data) {
    let isFiles = false; for (const [, item] of data) if (item.asFile?.()) isFiles = true;
    return !isFiles ? [] : String(await data.get(URIS)?.asString() ?? '').split(/\r?\n/u).filter(line => line && !line.startsWith('#')).map(line => vscode.Uri.parse(line)).filter(localUri).slice(0, 1000);
  }
  return {
    dragMimeTypes: [], dropMimeTypes: [DRAGGED, URIS, 'files'],
    // The editor makes a text of what is dragged, which the rows of the tree with their parents and children are not made for.
    handleDrag(rows, data) { const files = rows.filter(isFile).map(({ resourceUri, contextValue }) => ({ resourceUri, contextValue })); if (files.length) data.set(DRAGGED, new vscode.DataTransferItem(files)); },
    async handleDrop(target, data) {
      const dragged = data.get(DRAGGED)?.value; if (!isFile(target) && !(FILES_ROOT.test(target?.contextValue ?? '') && localUri(target.resourceUri))) return;
      const to = isFolder(target) ? target.resourceUri.fsPath : path.dirname(target.resourceUri.fsPath);
      if (!Array.isArray(dragged)) { const files = await fromOutside(data); if (files.length) await vscode.commands.executeCommand('rocketbrain.project.copyFromOutside', files, to); return; }
      if (await vscode.commands.executeCommand('rocketbrain.desktop.dropWithCtrl') === true) { await vscode.commands.executeCommand('rocketbrain.project.copySelected', dragged[0], dragged, to); return; }
      // Nothing is asked for a row that is let go where it is, or in itself.
      const rows = dragged.filter(row => !same(path.dirname(row.resourceUri.fsPath), to) && !contained(row.resourceUri.fsPath, to));
      if (rows.length) await vscode.commands.executeCommand('rocketbrain.project.moveSelected', rows[0], rows, to);
    }
  };
}

// filesSelection: the rows chosen in the Files window of the Database mode, which shows the same files of the project. otherPlaces: the folders it shows beside them, as
// { attached, scratches, consoles } (src/db/datagrip-files-vscode.js).
function registerProjectFiles(context, vscode, { project, projectView, java, getMode, filesSelection = () => undefined, refreshFiles = () => undefined, otherPlaces = () => ({}) }) {
  const execute = (id, ...args) => vscode.commands.executeCommand(id, ...args), subscriptions = [];
  // isSearching: a Safe Delete looks for usages, which is the only long work here that no window stands in front of.
  let disposed = false, busy = false, isSearching = false;
  const ask = request => execute(DIALOG, request), refuse = (title, detail) => execute(REFUSE, title, detail);
  const exists = file => fs.lstat(file).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; });
  const nearest = (folders, file) => folders.filter(folder => folder && contained(folder, file)).sort((a, b) => b.length - a.length)[0];
  const workFolders = () => (vscode.workspace.workspaceFolders || []).filter(folder => localUri(folder.uri)).map(folder => folder.uri.fsPath), places = () => getMode() === 'database' ? otherPlaces() : {};
  /** The folders of the project: those of the workspace, and the directories attached to a project without a folder. */
  const projectFolders = () => [...workFolders(), ...places().attached ?? []], ownFolders = () => [...projectFolders(), places().scratches].filter(Boolean);
  /** The folder a file is in whose files are changed here. Query consoles are not among them: a session may hold one, so they have changes of their own. */
  const folderOf = file => nearest(ownFolders(), file);
  // Their paths and texts are read as those of any other file.
  const readableIn = file => folderOf(file) ?? nearest([places().consoles], file);
  // Usages are looked for in the files of the workspace only.
  const isSearched = targets => targets.every(target => nearest(workFolders(), target.file));
  const textOf = async file => {
    const open = (vscode.workspace.textDocuments || []).find(document => !document.isClosed && localUri(document.uri) && same(document.uri.fsPath, file));
    return open ? open.getText() : fs.readFile(file, 'utf8');
  };
  const allRoots = async () => (await project.availableSourceRoots({ includeFallback: false })).map(uri => uri.fsPath);
  const sourceRoots = async () => (await allRoots()).filter(root => path.basename(root).toLowerCase() !== 'resources');
  const request = (method, params) => java.projectFiles.request(method, params);
  // The next build clears a generated folder, so it is no place for own sources, and its packages get their names from the build.
  const ownRoots = roots => roots.filter(root => !project.folderRole?.(root)?.generated);

  // ---- The selected rows ----
  // A file or a directory of the Project tree, or of the Files window (src/db/datagrip-files-vscode.js).
  const fileRow = row => [FILE, DIRECTORY].includes(row?.contextValue) || FILES_ROW.test(row?.contextValue ?? '');
  /** isRead: also the rows whose files are not changed here, the folders of the project and query consoles. */
  function entriesOf(item, items, { isRead = false } = {}) {
    const shown = getMode() === 'database' ? [filesSelection()].flat() : projectView.selection?.length ? projectView.selection : [projectView.activeItem];
    const rows = Array.isArray(items) && items.length ? items : item?.resourceUri || item?.folder ? [item] : shown, uriOf = row => row?.resourceUri ?? row?.folder;
    return topMost(rows.filter(row => localUri(uriOf(row)) && (fileRow(row) || isRead && placeOfRow(row)) && (isRead ? readableIn : folderOf)(uriOf(row).fsPath))
      .map(row => ({ file: path.normalize(uriOf(row).fsPath), directory: row.contextValue === DIRECTORY || placeOfRow(row)?.directory === true })));
  }
  const rootOf = (file, roots) => roots.filter(root => contained(root, file)).sort((a, b) => b.length - a.length)[0];
  async function targetsOf(entries, roots) {
    return Promise.all(entries.map(async entry => {
      const sourceRoot = rootOf(entry.file, roots);
      const text = !entry.directory && /\.java$/iu.test(entry.file) && getMode() !== 'database' ? await textOf(entry.file).catch(() => undefined) : undefined;
      return describeTarget(entry, { text, sourceRoot });
    }));
  }
  /** What an operation works on; undefined when there is nothing to do, or when the project's own folder is selected. */
  async function chosen(title, item, items) {
    if (disposed) return undefined;
    const entries = entriesOf(item, items);
    if (!entries.length) return undefined;
    if (!vscode.workspace.isTrusted) throw Error('Trust the project before changing its files.');
    if (entries.some(entry => same(entry.file, folderOf(entry.file)))) { await refuse(title, 'This is the folder of the project itself.'); return undefined; }
    // The Database mode has no Java sources: its files are only files.
    const roots = getMode() === 'database' ? [] : await sourceRoots();
    return { roots, targets: await targetsOf(entries, roots), project: folderOf(entries[0].file) };
  }

  // ---- Changing files ----
  async function sourcesUnder(folder, found = []) {
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      if (found.length >= MAX_SOURCES) break;
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) await sourcesUnder(file, found); else if (entry.isFile() && /\.java$/iu.test(entry.name)) found.push(file);
    }
    return found;
  }
  const rangeOf = range => new vscode.Range(range.start.line, range.start.character, range.end.line, range.end.character);
  /** One change of the editor: the texts first, then the files that get another place. Every file is saved. */
  async function change(texts, moves) {
    const edit = new vscode.WorkspaceEdit();
    for (const [uri, edits] of texts) edit.set(vscode.Uri.parse(uri), edits.map(item => new vscode.TextEdit(rangeOf(item.range), item.newText)));
    const uris = moves.map(([from, to]) => [vscode.Uri.file(from), vscode.Uri.file(to)]);
    for (const [from, to] of uris) edit.renameFile(from, to, { overwrite: false, ignoreIfExists: false });
    if (!await java.projectFiles.guard.during(uris, () => vscode.workspace.applyEdit(edit, { isRefactoring: true }))) throw Error('The editor could not change the files.');
    // saveAll leaves out what no editor shows, such as the sources of a moved directory.
    for (const document of vscode.workspace.textDocuments) if (document.isDirty && localUri(document.uri)) await document.save();
    project.refresh();
  }
  const reveal = async file => { await Promise.resolve(execute('rocketbrain.project.revealUri', vscode.Uri.file(file), { focus: false })).catch(() => {}); };
  async function open(files) { for (const file of files) await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(file)), { preview: false }); }

  /** The edits the engine gives for files and directories with another place, with the package lines it leaves out. */
  async function movedTexts(moves, roots) {
    const sources = [];
    for (const [from, to] of moves) for (const file of (await fs.stat(from)).isDirectory() ? await sourcesUnder(from) : /\.java$/iu.test(from) ? [from] : []) sources.push([file, path.join(to, path.relative(from, file))]);
    const rootOf = file => roots.filter(root => contained(root, file)).sort((a, b) => b.length - a.length)[0];
    if (!sources.some(([from]) => rootOf(from))) return new Map();
    const { texts } = engineEdits(await request('workspace/willRenameFiles', { files: moves.map(([from, to]) => ({ oldUri: vscode.Uri.file(from).toString(), newUri: vscode.Uri.file(to).toString() })) }));
    for (const [from, to] of sources) {
      const root = rootOf(to);
      if (!rootOf(from) || !root) continue;
      const uri = vscode.Uri.file(from).toString(), key = [...texts.keys()].find(text => same(vscode.Uri.parse(text).fsPath, from)) ?? uri;
      const own = packageEdit(await textOf(from), path.parse(from).name, path.relative(root, path.dirname(to)).split(path.sep).filter(Boolean).join('.'), texts.get(key));
      if (own) texts.set(key, [...texts.get(key) ?? [], own]);
    }
    return texts;
  }

  // ---- Rename ----
  /** What the window of a rename offers. The searches belong to the desktop build. */
  async function searchesFor(target) {
    const { files } = java.refactoringWindows ?? {}; if (!files) return undefined;
    const shared = target.kind === 'type' ? context.globalState?.get(EDITOR_SEARCHES)?.rename : undefined;
    return { kept: { ...context.globalState?.get(RENAME_SEARCHES)?.[renameKind(target)], ...Object.fromEntries(FOLLOWERS.filter(id => shared?.[id] !== undefined).map(id => [id, shared[id]])) }, scopes: ((await files.scopes().catch(() => undefined)) ?? [{ id: 'project', label: 'Project Files' }]).map(({ id, label, off }) => ({ id, label, ...off && { off } })) };
  }
  async function keepSearches(target, form, { checks = [] }) {
    if (!form.scopes) return;
    const chosen = form.checks.filter(item => !item.off).map(({ id }) => [id, checks.includes(id)]), isShared = ([id]) => FOLLOWERS.includes(id), all = context.globalState?.get(EDITOR_SEARCHES);
    await context.globalState?.update(RENAME_SEARCHES, { ...context.globalState.get(RENAME_SEARCHES), [renameKind(target)]: Object.fromEntries(chosen.filter(item => !isShared(item))) });
    // The names that follow a class are asked about in the editor as well.
    if (chosen.some(isShared)) await context.globalState?.update(EDITOR_SEARCHES, { ...all, rename: { ...all?.rename, ...Object.fromEntries(chosen.filter(isShared)) } });
  }
  /**
   * The places outside of code that change with a name: { uri, range, newText, isWord }. A path that leads to the file is as good as code; a word is not.
   * undefined: the search was stopped, and nothing changes.
   */
  async function namedPlaces(target, name, checks, folder) {
    const { files } = java.refactoringWindows, uri = vscode.Uri.file(target.file), found = [], isStopped = { is: false };
    const look = async (word, newText, options) => { const list = isStopped.is ? undefined : await files.words(`Renaming '${target.name}'`, word, uri, options); if (list) found.push(...list.map(item => ({ ...item, newText, isWord: true }))); else isStopped.is = true; };
    if (renameKind(target) !== 'file') {
      const isType = target.kind === 'type', long = isType ? qualified(target) : target.packageName, next = long.split('.').slice(0, -1).concat(name).join('.');
      // In files of other kinds a class has its whole name; a short one is only a word there.
      if (checks.includes('comments')) await look(isType ? target.name : long, isType ? name : next, { comments: true });
      if (checks.includes('occurrences')) await look(long, next, { texts: true });
      return isStopped.is ? undefined : found;
    }
    const isReferences = checks.includes('references'), isComments = checks.includes('comments');
    if (!isReferences && !isComments) return [];
    await look(target.name, name, { comments: true, texts: true }); if (isStopped.is) return undefined;
    const roots = [folder, ...getMode() === 'database' ? [] : await allRoots()], texts = new Map(), out = [];
    for (const item of found) {
      const from = item.uri.fsPath; if (!texts.has(from)) texts.set(from, (await textOf(from)).replace(/^\ufeff/u, ''));
      const text = texts.get(from), kind = placeOfName(text, { start: offsetAt(text, item.range.start), end: offsetAt(text, item.range.end) }, { from, file: target.file, roots, isJava: /\.java$/iu.test(from), isFolder: target.directory });
      if (kind === 'path' && isReferences) out.push({ ...item, isWord: false }); else if (kind && isComments) out.push(item);
    }
    return out;
  }
  /** The engine gives one large piece from the first change of a file to the last. Word by word, a comment between them can change too, and the preview shows every place. */
  async function inWords(texts) {
    const out = new Map();
    for (const [uri, edits] of texts) {
      const text = (await textOf(vscode.Uri.parse(uri).fsPath)).replace(/^\ufeff/u, ''), eol = text.includes('\r\n') ? '\r\n' : '\n';
      out.set(uri, edits.flatMap(edit => {
        const one = { start: offsetAt(text, edit.range.start), end: offsetAt(text, edit.range.end), text: edit.newText.replace(/\r\n|\r|\n/gu, eol) }; if (!/\s/u.test(text.slice(one.start, one.end))) return [edit];
        return (wordsOf(text, one) ?? smallChange(text, changed(text, [one])).edits).map(part => ({ range: { start: pointAt(text, part.start), end: pointAt(text, part.end) }, newText: part.text }));
      }));
    }
    return out;
  }
  async function rename(item, items) {
    const { targets: [target, ...more] = [], roots, project: folder } = await chosen('Rename', item, items) ?? {};
    if (!target || more.length) return;
    let places = [target.file];
    if (target.kind === 'package') {
      const all = (await Promise.all(ownRoots(roots).map(async root => { const place = path.join(root, ...target.packageName.split('.')); return await exists(place) ? place : undefined; }))).filter(Boolean);
      if (all.length > 1) {
        const answer = await ask(packageQuestion(target.packageName, all, target.file));
        if (!answer) return;
        if (answer.action === 'all') places = [target.file, ...all.filter(place => !same(place, target.file))];
      }
    }
    const offered = isSearched([target]) ? await searchesFor(target) : undefined; let name = target.name, answer;
    for (;;) {
      const form = renameForm(target, name, offered); answer = await ask(form);
      if (!answer || answer.name === target.name) return;
      await keepSearches(target, form, answer);
      name = answer.name;
      const problem = nameProblem(target, name) ?? await taken(target, places, name);
      if (!problem) break;
      await refuse('Cannot Rename', problem);
    }
    return renameTo(target, name, places, roots, folder, answer);
  }
  async function renameTo(target, name, places, roots, folder, { action, checks = [], scope: within } = {}) {
    await vscode.workspace.saveAll(false);
    const ending = target.kind === 'type' ? path.extname(target.file) : '', moves = places.map(place => [place, path.join(path.dirname(place), name + ending)]);
    let texts = new Map();
    if (target.kind === 'type') {
      const before = target.text.slice(0, target.at), uri = vscode.Uri.file(target.file).toString(), line = before.split('\n').length - 1;
      const answer = await request('textDocument/rename', { textDocument: { uri }, position: { line, character: target.at - (before.lastIndexOf('\n') + 1) }, newName: name });
      if (!await acceptConflicts(vscode, answer?.lombok?.unsure, item => textOf(item.fsPath))) return;
      texts = engineEdits(answer).texts;
      if (!texts.size) throw Error(`The Java engine cannot rename ${target.name} now. Wait until it has read the project.`);
    } else if (target.directory) texts = await movedTexts(moves, roots);
    texts = await inWords(texts);
    const { files } = java.refactoringWindows ?? {}, idOf = uri => vscode.Uri.parse(uri).toString(), own = vscode.Uri.file(target.file).toString(), byId = new Map([...texts].map(([uri, edits]) => [idOf(uri), edits]));
    const along = target.kind === 'type' && files?.follow && checks.some(id => FOLLOWERS.includes(id)) ? await files.follow(await classTarget(target, name, byId), checks) : { edits: new Map(), moves: [], declared: new Set(), rows: [] }; if (!along) return;
    for (const [uri, edits] of along.edits) { const id = idOf(uri), had = byId.get(id) ?? []; byId.set(id, [...had, ...edits.filter(edit => !had.some(one => overlaps(one.range, edit.range)))]); }
    const declared = new Set([own, ...[...along.declared].map(idOf)]); moves.push(...along.moves.map(({ oldUri, newUri }) => [vscode.Uri.parse(oldUri).fsPath, vscode.Uri.parse(newUri).fsPath]).filter(([from]) => !moves.some(([other]) => same(other, from))));
    const found = files ? await namedPlaces(target, name, checks, folder) : []; if (!found) return;
    const inScope = files && within && within !== 'project' ? await files.filesOf({ id: within }, vscode.Uri.file(target.file), [...byId.keys(), ...found.map(item => item.uri.toString())].map(uri => vscode.Uri.parse(uri))) : () => true;
    // What the renamed row says about itself changes in every scope, or it would not compile.
    for (const uri of [...byId.keys()]) if (!declared.has(uri) && !target.directory && !inScope(vscode.Uri.parse(uri))) byId.delete(uri);
    const extra = found.filter(item => inScope(item.uri) && !(byId.get(item.uri.toString()) ?? []).some(edit => overlaps(edit.range, item.range)));
    const isOwnName = (uri, { range }) => target.kind === 'type' && (uri === own && offsetAt(target.text, range.start) === target.at || along.rows.some(row => idOf(row.uri) === uri && offsetAt(row.text, range.start) === row.start));
    const finish = async (left = []) => {
      const next = new Map([...byId].map(([uri, edits]) => [uri, [...edits]]));
      for (const { uri, range, newText } of extra) next.set(uri.toString(), [...next.get(uri.toString()) ?? [], { range, newText }]);
      for (const [uri, edits] of next) { const kept = without(edits, left.filter(item => item.uri === uri).map(item => ({ start: { line: item.line - 1, character: item.column - 1 }, end: { line: item.endLine - 1, character: item.endColumn - 1 } }))); if (kept.length) next.set(uri, kept); else next.delete(uri); }
      await change(next, moves); await reveal(moves[0][1]);
      return { renamed: places.length, files: next.size, folder };
    };
    // Words that are no code are shown first, as in the editor.
    if (action !== 'preview' && !extra.some(item => item.isWord)) return finish();
    const code = [...byId].flatMap(([uri, edits]) => edits.filter(edit => !isOwnName(uri, edit)).map(({ range }) => ({ uri: vscode.Uri.parse(uri), range }))), paths = extra.filter(item => !item.isWord), label = `${target.word[0].toUpperCase()}${target.word.slice(1)}`;
    await files.preview({ caption: `${label} to be renamed to ${name}`, name: target.kind === 'package' ? target.packageName : target.name, detail: target.kind === 'type' && target.packageName ? `of ${target.packageName}` : undefined, icon: target.kind === 'type' ? 'symbol-class' : target.directory ? 'folder' : 'file',
      ...along.rows.length && { also: along.rows.map(files.alsoOf) }, heading: `References in code to ${target.word} ${target.name}`, code: [...code, ...paths], what: 'type', words: extra.filter(item => item.isWord) }, async left => {
      if (disposed || !vscode.workspace.isTrusted) throw Error('The project was closed in the meantime, so nothing was renamed.');
      for (const place of places) if (!await exists(place)) throw Error(`'${path.basename(place)}' is not there any more, so nothing was renamed.`);
      const problem = await taken(target, places, name); if (problem) { await refuse('Cannot Rename', problem); return; }
      await finish(left);
    });
  }
  /** What the names that follow a class are found with: where the class is declared, and where code names it. */
  async function classTarget(target, name, byId) {
    const places = []; for (const [uri, edits] of byId) if (/\.java$/iu.test(uri)) { const text = (await textOf(vscode.Uri.parse(uri).fsPath)).replace(/^\ufeff/u, ''); places.push([uri, edits.map(edit => [offsetAt(text, edit.range.start), offsetAt(text, edit.range.end)]).filter(([start, end]) => text.slice(start, end) === target.name).map(([start]) => start)]); }
    return { uri: vscode.Uri.file(target.file).toString(), position: pointAt(target.text, target.at), old: target.name, next: name, packageName: packageOf(target.text), places };
  }
  /** The file of a row or of the editor. A class that is named after its file gets the new name too, or it would no longer compile. */
  async function renameFile(item) {
    const uri = item?.resourceUri ?? (item?.scheme ? item : undefined) ?? vscode.window.activeTextEditor?.document.uri, file = uri && localUri(uri) ? path.normalize(uri.fsPath) : undefined, folder = file && folderOf(file); if (disposed || !folder) return;
    if (!vscode.workspace.isTrusted) throw Error('Trust the project before changing its files.');
    const roots = getMode() === 'database' ? [] : await sourceRoots(), [own] = await targetsOf([{ file, directory: false }], roots), target = { file, directory: false, kind: 'file', word: 'file', name: path.basename(file) }, offered = isSearched([target]) ? await searchesFor(target) : undefined;
    let name = target.name;
    for (;;) {
      const form = renameFileForm(target, name, offered), answer = await ask(form);
      if (!answer || answer.name === target.name) return;
      await keepSearches(target, form, answer);
      name = answer.name;
      const next = path.parse(name), isType = own.kind === 'type' && getMode() !== 'database' && next.ext.toLowerCase() === '.java' && next.name !== own.name, problem = nameProblem(target, name) ?? (isType ? nameProblem(own, next.name) : undefined) ?? await taken(target, [file], name);
      if (!problem) return isType ? renameTo(own, next.name, [file], roots, folder, answer) : renameTo(target, name, [file], roots, folder, answer);
      await refuse('Cannot Rename', problem);
    }
  }
  async function taken(target, places, name) {
    for (const place of places) {
      const file = path.join(path.dirname(place), name + (target.kind === 'type' ? path.extname(place) : ''));
      // A name that differs in its capital letters only is the same file on Windows.
      if (file.toLowerCase() !== place.toLowerCase() && await exists(file)) return `'${path.basename(file)}' is already there.`;
    }
    return undefined;
  }

  // ---- Delete ----
  const usages = createSafeDeleteSearch(vscode, { java, localUri, folderOf });
  // The safe deletes whose usages stand in the Find tool window: { entries, options, seen }.
  const waiting = new Map();
  let lastDelete = 0;
  const isOneType = targets => targets.length === 1 && targets[0].kind === 'type';
  function keptSearches(targets) {
    const kept = isOneType(targets) ? context.globalState?.get(EDITOR_SEARCHES)?.safeDelete : context.globalState?.get(SEARCHES);
    return { ...typeof kept?.comments === 'boolean' && { comments: kept.comments }, ...typeof kept?.texts === 'boolean' && { texts: kept.texts } };
  }
  /** The searches of an answer. A box the window did not have keeps what was chosen for it before. */
  async function searchesOf(targets, form, checks = []) {
    const has = id => form.checks.some(item => item.id === id), options = { comments: checks.includes('comments'), texts: checks.includes('occurrences') };
    const next = { ...keptSearches(targets), comments: options.comments, ...has('occurrences') && { texts: options.texts } };
    if (isOneType(targets)) { const all = context.globalState?.get(EDITOR_SEARCHES) ?? {}; await context.globalState?.update(EDITOR_SEARCHES, { ...all, safeDelete: { ...all.safeDelete, ...next } }); }
    else await context.globalState?.update(SEARCHES, next);
    return options;
  }
  async function remove(item, items) {
    const { targets, project: folder } = await chosen('Delete', item, items) ?? {};
    if (!targets) return;
    const form = deleteForm(targets, keptSearches(targets), { isSearched: isSearched(targets) }), answer = await ask(form);
    if (answer) return answer.checks?.includes('safe') ? removeUnused(targets, folder, await searchesOf(targets, form, answer.checks)) : removeNow(targets);
  }
  async function removeSafely(item, items) {
    const { targets, project: folder } = await chosen('Safe Delete', item, items) ?? {};
    if (targets) return isSearched(targets) ? askSafely(targets, folder) : remove(item, items);
  }
  async function askSafely(targets, folder) {
    const form = safeDeleteForm(targets, keptSearches(targets)), answer = await ask(form);
    if (answer) return removeUnused(targets, folder, await searchesOf(targets, form, answer.checks));
  }
  /** What a search gives; nothing, once that is said, when it did not come to its end. */
  async function finished(work) {
    isSearching = true;
    try { return await work(); } catch (error) {
      isSearching = false;
      await refuse('Safe Delete', error instanceof Stopped ? 'The usage search was stopped, so nothing was deleted.' : `The usage search failed, so nothing was deleted.\n${error?.message ?? error}\nDelete without Safe delete doesn't look for usages.`);
      return undefined;
    } finally { isSearching = false; }
  }
  /** Undo gives back what stands on the disk, so what was typed into the files that go away is saved. */
  async function saveGone(targets) {
    for (const document of [...vscode.workspace.textDocuments || []]) if (document.isDirty && !document.isClosed && localUri(document.uri) && targets.some(target => contained(target.file, document.uri.fsPath)) && !await document.save()) throw Error(`'${path.basename(document.uri.fsPath)}' could not be saved, so nothing was deleted.`);
  }
  async function removeSearched(targets) {
    await saveGone(targets);
    if (disposed || !vscode.workspace.isTrusted || targets.some(target => !folderOf(target.file))) throw Error('The project was closed in the meantime, so nothing was deleted.');
    return removeNow(targets);
  }
  /**
   * Looks for usages and deletes when there are none, or when the user goes on with those that are shown. Nothing goes away after a
   * search that did not come to its end. Files that changed during the search, or while a window was open, are searched once more, and
   * only new usages are asked about then.
   */
  async function removeUnused(targets, folder, options, seen = { usages: new Map(), notes: new Set() }) {
    for (let isAgain = false; ; isAgain = true) {
      await saveGone(targets);
      const isJava = getMode() !== 'database', roots = isJava ? await allRoots() : [], found = await finished(() => usages.run(targets, options, { roots, isJava })); if (!found) return undefined;
      // Files that change in every search would have it repeated for ever, so the user decides after the second one.
      const isRestless = isAgain && !found.isStill, fresh = usages.newOf(found.usages, seen.usages), notes = [...found.notes, ...isRestless ? ['Files of the project changed while they were searched.'] : []].filter(note => !seen.notes.has(note));
      if (!fresh.length && !notes.length) { if (found.isStill || isAgain) return removeSearched(targets); continue; }
      if (fresh.length) {
        const answer = await ask({ kind: 'conflicts', title: 'Conflicts Detected', ok: 'Refactor Anyway', conflicts: usages.rowsOf(fresh, folder), find: true });
        if (answer?.action === 'find') return showConflicts(targets, options, found, seen);
        if (answer?.action !== 'ok') return undefined;
      }
      if (notes.length && (await ask({ kind: 'question', title: 'Safe Delete', width: 449, buttons: [{ id: 'ok', label: 'Delete Anyway' }], text: `Usages may be missing, because not everything was searched:\n\n${notes.join('\n')}` }))?.action !== 'ok') return undefined;
      const isSame = await finished(() => found.isSame()); if (isSame === undefined) return undefined;
      if (isSame) return removeSearched(targets);
      seen = { usages: usages.seenOf(found.usages), notes: new Set([...seen.notes, ...notes]) };
    }
  }
  // Open in Find Window gives the usages two tabs, as the original does. The second one can go on with the delete.
  async function showConflicts(targets, options, found, { notes }) {
    const id = String(++lastDelete), [first] = targets, places = usages.placesOf(found.usages), step = action => ({ command: 'rocketbrain.project.safeDelete', args: [{ id, action }] });
    waiting.set(id, { entries: targets.map(({ file, directory }) => ({ file, directory })), options, seen: { usages: usages.seenOf(found.usages), notes } });
    if (waiting.size > 20) waiting.delete(waiting.keys().next().value);
    const shown = { where: 'Project Files', name: first.kind === 'package' ? first.packageName : first.name, detail: targets.length > 1 ? `and ${targets.length - 1} more` : first.kind === 'type' && first.packageName ? `of ${first.packageName}` : undefined, places };
    await execute('rocketbrain.desktop.findUsagesWindow', { ...shown, id: `conflicts-${id}`, title: 'Conflicts', caption: '', heading: 'Conflicts', actions: [{ label: 'Cancel' }] }, true);
    await execute('rocketbrain.desktop.findUsagesWindow', { ...shown, id: `safe-delete-${id}`, title: 'Safe Delete Conflicts', caption: 'To be deleted', heading: 'Code that still uses it',
      actions: [{ label: 'Rerun Safe Delete', again: true, ...step('rerun') }, { label: 'Refactor', ...step('refactor') }, { label: 'Cancel' }] }, true);
  }
  async function goOn({ id, action } = {}) {
    const held = waiting.get(id);
    waiting.delete(id);
    if (!held) return;
    // The files as they are now: they may have changed since the usages were found.
    const rows = held.entries.map(({ file, directory }) => ({ resourceUri: vscode.Uri.file(file), contextValue: directory ? DIRECTORY : FILE }));
    for (const { file } of held.entries) if (!await exists(file)) throw Error(`'${path.basename(file)}' is not there any more.`);
    const { targets, project: folder } = await chosen('Safe Delete', rows[0], rows) ?? {};
    if (!targets) return;
    if (action === 'refactor') return removeUnused(targets, folder, held.options, held.seen);
    if (action === 'rerun') return askSafely(targets, folder);
  }
  async function removeNow(targets) {
    // folder: without it, Undo of the editor makes an empty file in the place of a folder.
    const edit = new vscode.WorkspaceEdit();
    for (const target of targets) edit.deleteFile(vscode.Uri.file(target.file), { recursive: target.directory, ignoreIfNotExists: false, ...target.directory && { folder: true } });
    if (!await vscode.workspace.applyEdit(edit, { isRefactoring: true })) throw Error('The editor could not delete the files.');
    // Their tabs go with the files.
    const gone = (vscode.window.tabGroups?.all || []).flatMap(group => group.tabs).filter(tab => localUri(tab.input?.uri) && targets.some(target => contained(target.file, tab.input.uri.fsPath)));
    if (gone.length) await vscode.window.tabGroups.close(gone);
    project.refresh();
    return { deleted: targets.length };
  }

  // ---- Move ----
  async function move(item, items, to) {
    let { targets, roots, project: folder } = await chosen('Move', item, items) ?? {};
    if (!targets) return;
    // Outside of the source roots there is no package to choose: a class goes there as a file.
    if (to && !rootOf(to, roots)) targets = targets.map(target => target.kind === 'type' ? { ...target, kind: 'file', word: 'file', name: path.basename(target.file) } : target);
    const [first] = targets, types = targets.every(target => target.kind === 'type');
    if (!to && targets.length === 1 && first.kind === 'package') {
      const answer = await ask(moveQuestion(first, folder));
      if (!answer) return;
      if (answer.action === 'root') return moveToRoot(first, roots);
    }
    const packages = types && first.sourceRoot ? await javaPackages(first.sourceRoot, first.packageName) : [first.packageName ?? ''];
    const available = ownRoots(roots);
    const current = async () => {
      if (disposed || !vscode.workspace.isTrusted || getMode() === 'database' || folderOf(first.file) !== folder) return false;
      const now = await sourceRoots(), root = rootOf(first.file, now);
      return root === first.sourceRoot && ownRoots(now).includes(root);
    };
    // Drag, paste and multi-selection already have a different destination.
    const nest = !to && types && targets.length === 1 && first.word === 'class' && first.sourceRoot && available.includes(first.sourceRoot)
      ? await java.refactoringWindows?.files?.nesting?.(vscode.Uri.file(first.file), first.text, first.sourceRoot, current, () => project.refresh()) : undefined;
    const request = moveForm(targets, { packages, roots: available, folder: to ?? path.dirname(first.file), project: folder, inner: !!nest });
    if (to && types) { const root = roots.filter(place => contained(place, to)).sort((a, b) => b.length - a.length)[0]; if (root) { request.folder.value = shownPath(root); request.package.value = path.relative(root, to).split(path.sep).filter(Boolean).join('.'); } }
    if (to && !types) request.folder.value = shownPath(to);
    for (;;) {
      const answer = await ask(request);
      if (!answer) return;
      if (answer.inner !== undefined) {
        if (!nest || !['ok', 'preview'].includes(answer.action) || !await current()) throw Error('Choose the class in the project again.');
        const { inner, checks, open } = answer;
        return nest({ action: answer.action === 'preview' ? 'preview' : 'refactor',
          values: { inner, comments: checks.includes('comments'), texts: checks.includes('occurrences'), open: open === true } });
      }
      request.folder.value = answer.folder; if (request.package) request.package.value = answer.package ?? '';
      const problem = await moveProblem(targets, answer, folder);
      if (problem) { await refuse('Cannot Move', problem); continue; }
      const directory = path.join(path.resolve(answer.folder), ...types ? answer.package.split('.').filter(Boolean) : []), moves = targets.map(target => [target.file, path.join(directory, path.basename(target.file))]).filter(([from, place]) => !same(from, place));
      if (!moves.length) return;
      const clash = []; for (const [, place] of moves) if (await exists(place)) clash.push(path.basename(place));
      if (clash.length) { await refuse('Cannot Move', `'${clash[0]}' is already there.`); continue; }
      return finishMove(moves, roots, answer.open);
    }
  }
  async function finishMove(moves, roots, opened) {
    await vscode.workspace.saveAll(false);
    for (const [, place] of moves) await fs.mkdir(path.dirname(place), { recursive: true });
    await change(await movedTexts(moves, roots), moves);
    await reveal(moves[0][1]);
    if (opened) await open(moves.map(([, place]) => place));
    return { moved: moves.length };
  }
  async function moveProblem(targets, answer, folder) {
    if (typeof answer.package === 'string' && !javaPackageName(answer.package)) return `Java cannot use '${answer.package}' as a package name.`;
    if (!path.isAbsolute(answer.folder)) return 'Write the whole path of the directory.';
    const directory = path.resolve(answer.folder);
    if (!folderOf(directory)) return `The directory is outside the project ${path.basename(folder)}.`;
    if (targets.some(target => target.directory && contained(target.file, directory) && !same(path.dirname(target.file), directory) && !same(target.file, directory))) return 'A directory cannot go into itself.';
    return undefined;
  }
  async function moveToRoot(target, roots) {
    const own = path.relative(target.sourceRoot, target.file), places = ownRoots(roots).map(root => path.join(root, own)).filter(place => !same(place, target.file));
    if (!places.length) { await refuse('Cannot Move', 'The project has no other source root.'); return; }
    const answer = await ask({ kind: 'form', title: 'Move Directory to Source Root', ok: 'OK', width: 516, label: `Move:   ${shownPath(target.file)}`, folder: { value: shownPath(places[0]), choices: places.map(shownPath), caption: 'Source Roots', under: true } });
    if (!answer) return;
    const place = path.resolve(answer.folder);
    if (!places.some(item => same(item, place))) { await refuse('Cannot Move', 'Choose a source root of the project.'); return; }
    if (await exists(place)) { await refuse('Cannot Move', `'${shownPath(place)}' is already there.`); return; }
    return finishMove([[target.file, place]], roots, false);
  }

  // ---- Copy ----
  /** Files and directories that are not in the project, such as those dropped here from Windows Explorer. Their own place keeps them. */
  async function copyFromOutside(files, to) {
    if (disposed || typeof to !== 'string' || !Array.isArray(files)) return;
    if (!vscode.workspace.isTrusted) throw Error('Trust the project before changing its files.');
    const entries = [];
    for (const uri of files.filter(localUri)) { const stat = await fs.stat(uri.fsPath).catch(() => undefined); if (stat) entries.push({ file: path.normalize(uri.fsPath), directory: stat.isDirectory() }); }
    if (!entries.length) return;
    return copyTargets(await targetsOf(topMost(entries), []), getMode() === 'database' ? [] : await sourceRoots(), to, true);
  }
  async function copy(item, items, to) {
    // What is not changed here can be copied from: a console, and a whole folder of the project.
    const read = getMode() === 'database' ? entriesOf(item, items, { isRead: true }) : [];
    if (read.some(entry => !folderOf(entry.file) || same(entry.file, folderOf(entry.file)))) {
      if (!vscode.workspace.isTrusted) throw Error('Trust the project before changing its files.');
      return copyTargets(await targetsOf(read, []), [], to, true);
    }
    const { targets, roots } = await chosen('Copy', item, items) ?? {};
    return targets && copyTargets(targets, roots, to);
  }
  async function copyTargets(targets, sources, to, allowExternalSource = false) {
    const [first] = targets;
    // One class has a dialog of its own (src/java/copy-class.js).
    if (targets.length === 1 && first.kind === 'type' && !to) return execute('rocketbrain.java.copy', vscode.Uri.file(first.file));
    const beside = path.dirname(first.file), name = path.basename(first.file), form = copyForm(targets, { name, folder: to ?? (folderOf(beside) ? beside : projectFolders()[0] ?? beside) });
    for (;;) {
      const answer = await ask(form);
      if (!answer) return;
      form.folder.value = answer.folder; if (form.name) form.name.value = answer.name;
      try {
        if (!path.isAbsolute(answer.folder)) throw Error('Write the whole path of the directory.');
        const directory = path.resolve(answer.folder), made = [];
        if (!folderOf(directory)) throw Error('The directory is outside the project.');
        const names = targets.map(target => targets.length === 1 ? answer.name : path.basename(target.file));
        for (const each of names) if (await exists(path.join(directory, each))) throw Error(`'${each}' is already there.`);
        await vscode.workspace.saveAll(false);
        await fs.mkdir(directory, { recursive: true });
        const roots = []; for (const folder of ownFolders()) if (await exists(folder)) roots.push(folder);
        for (const [index, target] of targets.entries()) made.push(await copyProjectFile({ source: target.file, directory, name: names[index], allowExternalSource, roots }));
        await packagesOfCopies(made, sources);
        project.refresh();
        tellCreated(vscode, made.map(file => vscode.Uri.file(file)));
        await reveal(made[0]);
        if (answer.open) await open(made.filter((_file, index) => !targets[index].directory));
        return { copied: made.length };
      } catch (error) { await refuse('Cannot Copy', error.message); }
    }
  }
  /** Copied sources get the package of the directory they are in now. */
  async function packagesOfCopies(files, roots) {
    for (const file of files) for (const source of (await fs.stat(file)).isDirectory() ? await sourcesUnder(file) : /\.java$/iu.test(file) ? [file] : []) {
      const root = roots.filter(place => contained(place, source)).sort((a, b) => b.length - a.length)[0];
      if (!root) continue;
      const text = await fs.readFile(source, 'utf8'), edit = packageEdit(text, path.parse(source).name, path.relative(root, path.dirname(source)).split(path.sep).filter(Boolean).join('.'));
      if (!edit) continue;
      const lines = text.split('\n'), offset = ({ line, character }) => lines.slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character;
      await fs.writeFile(source, text.slice(0, offset(edit.range.start)) + edit.newText + text.slice(offset(edit.range.end)));
    }
  }

  // ---- Cut, Copy, Paste and the paths ----
  const take = cut => async (item, items) => {
    if (disposed) return;
    const isDatabaseCopy = !cut && getMode() === 'database', files = entriesOf(item, items, { isRead: isDatabaseCopy }).filter(entry => isDatabaseCopy || !same(entry.file, folderOf(entry.file))).map(entry => vscode.Uri.file(entry.file));
    if (files.length) await execute(CLIPBOARD, { action: 'write', files, cut });
    return files.length;
  };
  async function paste(item, items) {
    if (disposed) return;
    const [entry] = entriesOf(item, items, { isRead: true }), held = await execute(CLIPBOARD, { action: 'read' });
    const rows = (held?.files || []).map(file => vscode.Uri.from(file)).filter(localUri);
    if (!entry || !folderOf(entry.file) || !rows.length) return;
    const to = entry.directory ? entry.file : path.dirname(entry.file), found = [];
    for (const uri of rows) { const stat = await fs.stat(uri.fsPath).catch(() => undefined); if (stat) found.push({ resourceUri: uri, contextValue: stat.isDirectory() ? DIRECTORY : FILE }); }
    if (!found.length) return;
    if (found.some(row => !readableIn(row.resourceUri.fsPath))) { await refuse('Cannot Paste', 'Only files of the open project can be pasted.'); return; }
    if (!held.cut) return copy(undefined, found, to);
    const result = await move(undefined, found, to);
    if (result) await execute(CLIPBOARD, { action: 'clear' });
    return result;
  }
  async function repositoryOf(file) {
    try {
      const extension = vscode.extensions?.getExtension?.('vscode.git');
      const git = (extension?.isActive ? extension.exports : await extension?.activate?.())?.getAPI?.(1);
      return git?.getRepository?.(vscode.Uri.file(file))?.rootUri?.fsPath;
    } catch { return undefined; }
  }
  // The same window for the file of the editor, with the line of the caret. It stands in both modes.
  async function copyEditorPath(given) {
    const front = vscode.window.activeTextEditor, uri = localUri(given) ? given : front ? front.document.uri : vscode.window.tabGroups?.activeTabGroup?.activeTab?.input?.uri;
    const editor = front && String(front.document.uri) === String(uri) ? front : undefined;
    if (!localUri(uri)) return;
    const roots = await sourceRoots().catch(() => []), [target] = await targetsOf([{ file: path.normalize(uri.fsPath), directory: false }], roots);
    const rows = pathRows(target, { folder: nearest(projectFolders(), target.file), sourceRoot: rootOf(target.file, roots), line: (editor?.selection?.active?.line ?? 0) + 1, repository: await repositoryOf(target.file) });
    const answer = await ask({ kind: 'paths', title: 'Copy', paths: rows });
    if (!answer) return;
    const language = editor?.document.languageId, text = answer.action === 'reference' ? rows.find(row => row.id === 'line').detail : rows.find(row => row.id === answer.action)?.detail;
    if (answer.action === 'reference' && language === 'java') return execute('rocketbrain.java.copyReference');
    if (!text) return;
    await vscode.env.clipboard.writeText(text);
    return text;
  }
  async function copyPath(item, items) {
    if (disposed) return;
    const entries = entriesOf(item, items, { isRead: true }), roots = entries.length && getMode() !== 'database' ? await sourceRoots() : [], targets = await targetsOf(entries, roots);
    if (!targets.length) return;
    const repositories = await Promise.all(targets.map(target => repositoryOf(target.file)));
    const rows = targets.map((target, at) => pathRows(target, { folder: nearest(projectFolders(), target.file), repository: repositories[at], sourceRoot: rootOf(target.file, roots) })), answer = await ask({ kind: 'paths', title: 'Copy', paths: rows[0] });
    if (!answer) return;
    const text = rows.map(list => list.find(row => row.id === answer.action)?.detail).filter(Boolean).join('\n');
    await vscode.env.clipboard.writeText(text);
    return text;
  }

  /** The keys of these rows of that window, on rows of Files: each chosen one on a line. */
  const copyRows = kind => async (item, items) => {
    const targets = disposed ? [] : await targetsOf(entriesOf(item, items, { isRead: true }), []); if (!targets.length) return undefined;
    const text = targets.map(target => pathRows(target, { folder: nearest(projectFolders(), target.file) }).find(row => row.id === kind).detail).join('\n');
    await vscode.env.clipboard.writeText(text);
    return text;
  };

  const command = (id, action) => subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    // One dialog and one change at a time.
    if (busy) { if (isSearching) void vscode.window.showInformationMessage('Safe Delete is still looking for usages. Wait for it, or stop it in its notification.'); return; }
    busy = true;
    try { return await action(...args); } catch (error) { await refuse('Project', error?.message ?? String(error)); return undefined; } finally { busy = false; }
  }));
  // What neither asks nor changes a file goes on beside a dialog or a search.
  const freeCommand = (id, action) => subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    try { return await action(...args); } catch (error) { await refuse('Project', error?.message ?? String(error)); return undefined; }
  }));
  freeCommand('rocketbrain.project.sourceRoots', async () => ownRoots(await sourceRoots()));
  command('rocketbrain.project.rename', rename);
  command('rocketbrain.project.renameFile', renameFile);
  command('rocketbrain.project.delete', remove);
  command('rocketbrain.project.safeDelete', goOn);
  command('rocketbrain.project.safeDeleteSelected', removeSafely);
  command('rocketbrain.project.moveSelected', (item, items, to) => move(item, items, typeof to === 'string' ? to : undefined));
  command('rocketbrain.project.copySelected', (item, items, to) => copy(item, items, typeof to === 'string' ? to : undefined));
  command('rocketbrain.project.copyFromOutside', copyFromOutside);
  freeCommand('rocketbrain.project.cutFiles', take(true));
  freeCommand('rocketbrain.project.copyFiles', take(false));
  command('rocketbrain.project.pasteFiles', paste);
  command('rocketbrain.project.copyPathReference', copyPath);
  command('rocketbrain.project.copyEditorPath', copyEditorPath);
  freeCommand('rocketbrain.db.files.copyPath', copyRows('absolute'));
  freeCommand('rocketbrain.db.files.copyReference', copyRows('reference'));
  const first = run => async (item, items) => { const [entry] = entriesOf(item, items, { isRead: true }); if (entry) return run(entry); };
  freeCommand('rocketbrain.project.openInExplorer', first(entry => execute('revealFileInOS', vscode.Uri.file(entry.file))));
  // The command of the editor menu: it opens files by any name, and none of a project that nobody trusts.
  freeCommand('rocketbrain.project.openInApplication', first(entry => execute('rocketbrain.editor.openInApplication', vscode.Uri.file(entry.file))));
  freeCommand('rocketbrain.project.openPathPopup', first(entry => execute('rocketbrain.desktop.showFilePath', vscode.Uri.file(entry.file))));
  freeCommand('rocketbrain.project.openInTerminal', first(entry => execute('workbench.action.terminal.newWithCwd', { cwd: entry.directory ? entry.file : path.dirname(entry.file) })));
  freeCommand('rocketbrain.project.reloadFromDisk', () => { project.refresh(); refreshFiles(); });
  const disposable = { dispose() { disposed = true; subscriptions.forEach(item => item.dispose()); } };
  context.subscriptions.push(disposable);
  return disposable;
}

module.exports = { createMoveGuard, createProjectDrag, registerProjectFiles };
