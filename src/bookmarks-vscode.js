'use strict';

const { posix } = require('node:path');
const { bookmarkIcon, bookmarkPlace, bookmarkUri, validBookmark } = require('./db/row-bookmark');

const key = 'rocketbrain.lineBookmarks';
const listKey = 'rocketbrain.bookmarkLists.v1';
const optionKey = 'rocketbrain.bookmarkOptions.v1';
// Group Line Bookmarks by File, Ask Before Rewriting Mnemonic, Ask Before Deleting Multiple Bookmarks, Enable Preview Tab and Navigate with
// Single Click, as both products have them at first.
const usualOptions = { group: true, rewrite: true, delete: true, preview: false, single: false };
const MAX_TEXT = 200, MAX_BYTES = 4 * 1024 * 1024;
const maxBookmarks = 1000;
const mnemonics = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const sameMark = (left, right) => left.uri === right.uri && left.kind === right.kind &&
  (left.kind !== 'line' || left.line === right.line);
const validMnemonic = mnemonic => typeof mnemonic === 'string' && /^[0-9A-Z]$/.test(mnemonic);
const validNote = value => typeof value === 'string' && value.length > 0 && value.length <= 200;
const validListName = value => typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= 80;

function moveLineAfterEdit(line, change) {
  const { start, end } = change.range;
  if (line < start.line) return line;
  const inserted = change.text.split(/\r\n|\r|\n/u).length - 1;
  if (line > end.line) return line + inserted - (end.line - start.line);
  if (line === end.line && end.character === 0) return start.line + inserted;
  return start.line + Math.min(line - start.line, inserted);
}

function registerBookmarks(vscode, context) {
  let pending = Promise.resolve();
  const changes = new vscode.EventEmitter();
  const projectList = vscode.workspace.workspaceFolders?.[0]?.name || 'Project';
  const savedLists = context.workspaceState.get(listKey, {});
  // A new list stands before the others, also before the one of the project.
  const kept = (Array.isArray(savedLists.lists) ? savedLists.lists : []).filter(validListName), lists = [...new Set(kept.slice(0, 50).includes(projectList) ? kept : [projectList, ...kept])].slice(0, 50);
  let defaultList = lists.includes(savedLists.default) ? savedLists.default : projectList;
  const decoration = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    borderStyle: 'solid',
    borderWidth: '0 0 0 2px',
    borderColor: new vscode.ThemeColor('charts.blue'),
    overviewRulerColor: new vscode.ThemeColor('charts.blue'),
    overviewRulerLane: vscode.OverviewRulerLane.Left
  });

  const options = { ...usualOptions }, keptOptions = context.globalState?.get(optionKey);
  for (const name of Object.keys(options)) if (typeof keptOptions?.[name] === 'boolean') options[name] = keptOptions[name];
  const tellOption = name => void vscode.commands.executeCommand('setContext', 'rocketbrain.bookmarks.option.' + name, options[name]);
  function setOption(name, value) {
    if (options[name] === value) return;
    options[name] = value; tellOption(name); void context.globalState?.update(optionKey, { ...options });
    if (name === 'group') changes.fire();
  }
  // A question with the box that turns its option off. Outside the window of the app it has no box.
  async function ask(option, title, text, ok) {
    if (!options[option]) return true;
    let answer; try { answer = await vscode.commands.executeCommand('rocketbrain.desktop.confirm', { title, text, ok, cancel: 'Cancel', again: true }); } catch { /* No window of the app. */ }
    if (!answer) return await vscode.window.showWarningMessage(text, { modal: true }, ok) === ok;
    if (answer.again === false) setOption(option, false);
    return typeof answer.again === 'boolean';
  }
  const askRewrite = (mnemonic, previous) => ask('rewrite', 'Rewrite Mnemonic', `‘${mnemonic}’ is the key of ${location(previous)}. Take it from there?`, 'Rewrite');

  const workspaceFile = uri => uri.scheme === 'file' && Boolean(vscode.workspace.getWorkspaceFolder(uri));
  const stored = context.workspaceState.get(key, []);
  const marks = [];
  for (const item of (Array.isArray(stored) ? stored : []).slice(0, maxBookmarks)) {
    const kind = ['resource', 'row'].includes(item?.kind) ? item.kind : 'line';
    if (kind === 'row' && (!validBookmark(item.row) || item.uri !== bookmarkUri(item.row))) continue;
    if (!item || typeof item.uri !== 'string' || item.uri.length > 8192 ||
        (kind === 'line' && (!Number.isSafeInteger(item.line) || item.line < 0)) ||
        (item.mnemonic !== undefined && !validMnemonic(item.mnemonic))) continue;
    try {
      if (kind !== 'row' && !workspaceFile(vscode.Uri.parse(item.uri, true)) || marks.some(mark => sameMark(mark, { ...item, kind }) ||
          (item.mnemonic && mark.mnemonic === item.mnemonic))) continue;
      marks.push({ uri: item.uri, kind, ...(kind === 'line' ? { line: item.line } : kind === 'row' ? { row: item.row } : { directory: item.directory === true }),
        ...(item.mnemonic && { mnemonic: item.mnemonic }), ...(validNote(item.description) && { description: item.description }), ...(kind === 'line' && typeof item.text === 'string' && { text: item.text.slice(0, MAX_TEXT) }),
        list: lists.includes(item.list) ? item.list : projectList,
        persistent: true });
    } catch { /* Ignore malformed bookmark entries from a previously closed workspace. */ }
  }

  function decorate() {
    for (const editor of vscode.window.visibleTextEditors) {
      const uri = editor.document.uri.toString();
      editor.setDecorations(decoration, marks.filter(item => item.kind === 'line' && item.uri === uri && item.line < editor.document.lineCount)
        .map(item => ({ range: editor.document.lineAt(item.line).range,
          hoverMessage: item.mnemonic ? `Bookmark ${item.mnemonic}` : 'Bookmark' })));
    }
  }

  function save() {
    decorate();
    changes.fire();
    const snapshot = marks.filter(mark => mark.persistent).map(({ uri, kind, line, directory, row, mnemonic, description, text, list }) =>
      ({ uri, kind, ...(kind === 'line' ? { line } : kind === 'row' ? { row } : { directory }), ...(mnemonic && { mnemonic }), ...(description && { description }), ...(text && { text }), list }));
    pending = pending.catch(() => {}).then(async () => {
      await context.workspaceState.update(key, snapshot);
      await context.workspaceState.update(listKey, { lists: [...lists], default: defaultList });
    });
    void pending.catch(() => {});
  }

  // The line of the caret, or the one whose gutter was clicked: its menu tells { lineNumber, uri }, and the caret may stand elsewhere, even
  // in another editor.
  function target(at) {
    const isNamed = Number.isInteger(at?.lineNumber) && Boolean(at.uri), { activeTextEditor: active, visibleTextEditors: shown } = vscode.window;
    const editor = isNamed ? [active, ...shown].find(item => item?.document.uri.toString() === at.uri.toString()) : active;
    if (!editor || editor.document.isClosed) return;
    const { uri, version, lineCount } = editor.document, caret = editor.selection.active.line, line = isNamed ? at.lineNumber - 1 : caret;
    if (isNamed && (line < 0 || line >= lineCount)) return;
    return { editor, version, caret: isNamed ? undefined : caret, value: { uri: uri.toString(), kind: 'line', line,
      list: defaultList, persistent: workspaceFile(uri) } };
  }

  function current(capture) {
    const editor = capture?.editor;
    return editor && !editor.document.isClosed && editor.document.version === capture.version &&
      (capture.caret === undefined ? vscode.window.visibleTextEditors.includes(editor) : editor === vscode.window.activeTextEditor && editor.selection.active.line === capture.caret);
  }

  // The key for a mark and what is written about it, from the window of the app. Undefined when nothing was chosen.
  async function chooseKey(value, isRow, title) {
    const own = marks.find(item => sameMark(item, value));
    try {
      const answer = await vscode.commands.executeCommand('rocketbrain.desktop.bookmarkKeys', { isRow, used: marks.flatMap(item => item.mnemonic ?? []), current: own?.mnemonic, description: own?.description });
      if (answer) return validMnemonic(answer.key) ? { key: answer.key, note: validNote(answer.description) ? answer.description : undefined } : undefined;
    } catch { /* Outside the window of the app a list does it. */ }
    const picked = await vscode.window.showQuickPick([...mnemonics].map(label => {
      const owner = marks.find(item => item.mnemonic === label);
      return { label, description: owner && location(owner) };
    }), { title, placeHolder: 'Type a digit or letter' });
    return picked && { key: picked.label };
  }

  // chosen: the answer of the window, which never takes the bookmark away.
  async function set(capture, mnemonic, chosen) {
    if (!current(capture)) return;
    const { value } = capture;
    const old = marks.find(item => sameMark(item, value));
    if (old && !chosen && isRemoval(old, mnemonic)) {
      marks.splice(marks.indexOf(old), 1);
      save();
      return;
    }
    const previous = mnemonic && marks.find(item => item.mnemonic === mnemonic && item !== old);
    if (previous) {
      if (!await askRewrite(mnemonic, previous) || !current(capture) || !marks.includes(previous) ||
          marks.find(item => sameMark(item, value)) !== old) return;
      marks.splice(marks.indexOf(previous), 1);
    }
    if (old) marks.splice(marks.indexOf(old), 1);
    if (marks.length >= maxBookmarks) {
      void vscode.window.showWarningMessage('Remove a bookmark before adding another one.');
      return;
    }
    marks.push({ ...value, list: old?.list || value.list, ...(mnemonic && { mnemonic }), ...(noteOf(old, chosen) && { description: noteOf(old, chosen) }) });
    save();
  }
  // F11 names no key and takes any bookmark away; the key of the bookmark does it too, and another one replaces it.
  const isRemoval = (old, mnemonic) => !mnemonic || old.mnemonic === mnemonic;
  const noteOf = (old, chosen) => chosen && 'note' in chosen ? chosen.note : old?.description;

  async function assign(at) {
    const capture = target(at);
    if (!capture) return;
    const picked = await chooseKey(capture.value, false, 'Assign Bookmark Mnemonic');
    if (picked) await set(capture, picked.key, 'note' in picked ? picked : undefined);
  }

  function location(item) {
    if (item.kind === 'row') return item.row.name;
    const uri = vscode.Uri.parse(item.uri, true);
    const name = uri.scheme === 'file' ? vscode.workspace.asRelativePath(uri, true) : posix.basename(uri.path) || 'SQL Console';
    return item.kind === 'resource' ? name + (item.directory ? '/' : '') : `${name}:${item.line + 1}`;
  }

  // The file above the line bookmarks of it: the bookmark of the file itself where it has one, else a row of its own.
  const fileRows = new Map(), isGroup = item => !!item && (item.isFile || options.group && item.kind === 'resource' && !item.directory);
  const linesOf = row => marks.filter(mark => mark.kind === 'line' && mark.uri === row.uri && mark.list === row.list).sort((a, b) => a.line - b.line);
  function fileRow(mark) {
    const own = marks.find(item => item.kind === 'resource' && item.uri === mark.uri && item.list === mark.list && !item.directory); if (own) return own;
    const name = JSON.stringify([mark.list, mark.uri]); if (!fileRows.has(name)) fileRows.set(name, { isFile: true, uri: mark.uri, list: mark.list });
    return fileRows.get(name);
  }
  const marksOf = row => row.isList ? marks.filter(mark => mark.list === row.name) : isGroup(row) ? [...row.isFile ? [] : [row], ...linesOf(row)] : marks.includes(row) ? [row] : [];
  // The text of a marked line: of the open document, else as it was seen last, else of the file.
  function textOf(mark) {
    const document = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === mark.uri && !doc.isClosed);
    if (document) return mark.text = mark.line < document.lineCount ? document.lineAt(mark.line).text.trim().slice(0, MAX_TEXT) : '';
    if (mark.text === undefined) { mark.text = ''; if (mark.persistent) void readText(mark).catch(() => {}); }
    return mark.text;
  }
  async function readText(mark) {
    const uri = vscode.Uri.parse(mark.uri, true), { size } = await vscode.workspace.fs.stat(uri); if (!(size <= MAX_BYTES)) return;
    const line = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8').split(/\r\n|\r|\n/u)[mark.line]?.trim(); if (!line || mark.text) return;
    mark.text = line.slice(0, MAX_TEXT); changes.fire();
  }
  const nameOf = uri => posix.basename(vscode.Uri.parse(uri, true).path) || 'SQL Console';
  function folderOf(value) {
    const uri = vscode.Uri.parse(value, true); if (uri.scheme !== 'file') return '';
    const folder = posix.dirname(vscode.workspace.asRelativePath(uri)); return folder === '.' ? '' : folder;
  }

  // how: what is asked of the tab, for a row that was only chosen.
  async function open(item, how = { preview: false }) {
    if (!marks.includes(item) && !item?.isFile) return;
    if (item.kind === 'row') { await vscode.commands.executeCommand('rocketbrain.db.tree.key.openBookmark', item.row); return; }
    try {
      let document = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === item.uri && !doc.isClosed);
      const uri = vscode.Uri.parse(item.uri, true);
      if (item.kind === 'resource' && item.directory) {
        if (!workspaceFile(uri)) throw Error('The bookmarked directory is no longer in the workspace.');
        await vscode.commands.executeCommand('revealInExplorer', uri);
        return;
      }
      if (!document && (item.persistent || item.isFile) && workspaceFile(uri)) document = await vscode.workspace.openTextDocument(uri);
      if (!marks.includes(item) && !item.isFile || document?.isClosed) return;
      if (!document || document.uri.toString() !== item.uri || (item.kind === 'line' && item.line >= document.lineCount)) {
        throw Error('Bookmark is outside the current file.');
      }
      if (item.kind === 'resource' || item.isFile) {
        await vscode.window.showTextDocument(document, { ...how });
        return;
      }
      const line = document.lineAt(item.line);
      const at = new vscode.Position(item.line, line.firstNonWhitespaceCharacterIndex);
      await vscode.window.showTextDocument(document, { selection: new vscode.Range(at, at), ...how });
    } catch {
      void vscode.window.showInformationMessage('The bookmarked line is no longer available.');
    }
  }

  async function show(mnemonicOnly) {
    // Rows of Database Explorer are not in this list, as in DataGrip.
    const choices = marks.filter(item => item.kind !== 'row' && (!mnemonicOnly || item.mnemonic)).map(item => {
      const document = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === item.uri && !doc.isClosed);
      const snippet = item.kind === 'line' && document && item.line < document.lineCount
        ? document.lineAt(item.line).text.trim().slice(0, 120) : '';
      return { label: item.mnemonic ? `${item.mnemonic} · ${location(item)}` : location(item),
        description: snippet || item.list, item };
    });
    const picked = await vscode.window.showQuickPick(choices, { title: mnemonicOnly ? 'Mnemonic Bookmarks' : 'Bookmarks',
      placeHolder: choices.length ? 'Select a bookmarked line' : 'No matching bookmarks', matchOnDescription: true });
    if (picked) await open(picked.item);
  }

  function adjust(event) {
    if (!event.contentChanges.length) return;
    const changed = marks.filter(item => item.kind === 'line' && item.uri === event.document.uri.toString());
    if (!changed.length) return;
    const edits = [...event.contentChanges].sort((a, b) => b.rangeOffset - a.rangeOffset);
    for (const item of changed) {
      for (const edit of edits) item.line = moveLineAfterEdit(item.line, edit);
      item.line = Math.min(item.line, event.document.lineCount - 1);
    }
    const destinations = new Map();
    for (const item of changed) {
      const previous = destinations.get(item.line);
      if (previous && (!item.mnemonic || previous.mnemonic)) marks.splice(marks.indexOf(item), 1);
      else {
        if (previous) marks.splice(marks.indexOf(previous), 1);
        destinations.set(item.line, item);
      }
    }
    save();
  }

  function prune(shouldDrop) {
    const dropped = marks.filter(shouldDrop);
    if (!dropped.length) return;
    for (const item of dropped) marks.splice(marks.indexOf(item), 1);
    save();
  }

  function rename(event) {
    let changed = false;
    for (const item of marks) {
      const uri = vscode.Uri.parse(item.uri, true);
      const pair = event.files.find(({ oldUri }) => oldUri.scheme === uri.scheme && oldUri.authority === uri.authority &&
        (oldUri.path === uri.path || uri.path.startsWith(oldUri.path + '/')));
      if (!pair) continue;
      const suffix = uri.path.slice(pair.oldUri.path.length);
      const destination = suffix ? pair.newUri.with({ path: pair.newUri.path + suffix }) : pair.newUri;
      item.uri = destination.toString();
      item.persistent = workspaceFile(destination);
      changed = true;
    }
    if (changed) save();
  }

  async function resourceTarget(contextItem) {
    const row = contextItem?.databaseRow;
    if (row) return validBookmark(row) ? { uri: bookmarkUri(row), kind: 'row', row, list: defaultList, persistent: true } : undefined;
    const uri = contextItem?.resourceUri ?? contextItem;
    if (!uri || !workspaceFile(uri)) return;
    const status = await vscode.workspace.fs.stat(uri);
    return { uri: uri.toString(), kind: 'resource', directory: Boolean(status.type & vscode.FileType.Directory),
      list: defaultList, persistent: true };
  }

  async function setResource(contextItem, mnemonic, chosen) {
    let value;
    try { value = await resourceTarget(contextItem); }
    catch { return void vscode.window.showInformationMessage('The selected file or folder is no longer available.'); }
    if (!value) return;
    const old = marks.find(item => sameMark(item, value));
    if (old && !chosen && isRemoval(old, mnemonic)) {
      marks.splice(marks.indexOf(old), 1);
      save();
      return;
    }
    const previous = mnemonic && marks.find(item => item.mnemonic === mnemonic && item !== old);
    if (previous) {
      if (!await askRewrite(mnemonic, previous) || !marks.includes(previous) || marks.find(item => sameMark(item, value)) !== old) return;
      marks.splice(marks.indexOf(previous), 1);
    }
    if (old) marks.splice(marks.indexOf(old), 1);
    if (marks.length >= maxBookmarks) {
      void vscode.window.showWarningMessage('Remove a bookmark before adding another one.');
      return;
    }
    marks.push({ ...value, list: old?.list || value.list, ...(mnemonic && { mnemonic }), ...(noteOf(old, chosen) && { description: noteOf(old, chosen) }) });
    save();
  }

  async function assignResource(contextItem) {
    let value;
    try { value = await resourceTarget(contextItem); }
    catch { return void vscode.window.showInformationMessage('The selected file or folder is no longer available.'); }
    if (!value) return;
    const picked = await chooseKey(value, true, 'Assign Bookmark Mnemonic');
    if (picked) await setResource(contextItem, picked.key, 'note' in picked ? picked : undefined);
  }

  // The name of a new list, from the window of the app. False when no list was made.
  async function addList() {
    if (lists.length >= 50) { void vscode.window.showWarningMessage('Delete a bookmark list before creating another one.'); return false; }
    let answer; try { answer = await vscode.commands.executeCommand('rocketbrain.desktop.bookmarkList', { names: [...lists] }); } catch { /* Outside the window of the app a field does it. */ }
    answer ??= { name: await vscode.window.showInputBox({ title: 'Create Bookmark List', prompt: 'Name',
      validateInput: value => !validListName(value) ? 'Enter a name of 1–80 characters without outer spaces.' :
        lists.includes(value) ? 'A list with this name already exists.' : undefined }) };
    const { name } = answer; if (!validListName(name) || lists.includes(name) || lists.length >= 50) return false;
    lists.unshift(name); if (answer.isDefault === true) defaultList = name; return name;
  }
  async function createList() { if (await addList()) save(); }

  // Bookmark Open Tabs…: a new list with every open file. A bookmark stands in one list, so that of a file that has one moves there.
  async function bookmarkTabs() {
    const files = new Map(); for (const { tabs } of vscode.window.tabGroups.all) for (const { input } of tabs) if (input?.uri && !input.notebookType && (workspaceFile(input.uri) || vscode.workspace.textDocuments.some(item => !item.isClosed && item.uri.toString() === input.uri.toString()))) files.set(input.uri.toString(), input.uri);
    if (!files.size) return void vscode.window.showInformationMessage('There is no open file to bookmark.');
    const list = await addList(); if (!list) return; let isFull = false;
    for (const [uri, file] of files) {
      const old = marks.find(mark => mark.kind === 'resource' && mark.uri === uri); if (old) { old.list = list; continue; }
      if (marks.length >= maxBookmarks) { isFull = true; break; }
      marks.push({ uri, kind: 'resource', directory: false, list, persistent: workspaceFile(file) });
    }
    save(); if (isFull) void vscode.window.showWarningMessage('Remove a bookmark before adding another one.');
  }

  // The list's context menu sets that list; the command alone asks which one.
  async function chooseDefaultList(node) {
    if (node?.isList) {
      if (lists.includes(node.name)) { defaultList = node.name; save(); }
      return;
    }
    const picked = await vscode.window.showQuickPick(lists.map(label => ({ label })),
      { title: 'Default Bookmarks List' });
    if (!picked || !lists.includes(picked.label)) return;
    defaultList = picked.label;
    save();
  }

  // The list a selected row belongs to. The project's own list keeps the project name.
  const listOf = item => item?.isList ? item.name : item && (item.isFile || marks.includes(item)) ? item.list : undefined;
  const renamable = item => { const name = listOf(item); return !!name && name !== projectList && lists.includes(name); };
  async function renameList(node) {
    const target = listOf(node?.isList ? node : view.selection?.[0]);
    if (!renamable(target && { isList: true, name: target })) return;
    const name = await vscode.window.showInputBox({ title: 'Rename Bookmark List', prompt: 'Name', value: target,
      validateInput: value => !validListName(value) ? 'Enter a name of 1–80 characters without outer spaces.' :
        value !== target && lists.includes(value) ? 'A list with this name already exists.' : undefined });
    if (!validListName(name) || name === target || lists.includes(name) || !lists.includes(target)) return;
    lists[lists.indexOf(target)] = name;
    for (const mark of marks) if (mark.list === target) mark.list = name;
    if (defaultList === target) defaultList = name;
    save();
    updateRenamable();
  }

  async function expandAll() {
    for (const name of [...lists]) await view.reveal({ isList: true, name }, { expand: options.group ? 2 : true, select: false, focus: false });
  }

  // The next or the previous line bookmark of the file in the editor. After the last one comes the first one again.
  function step(direction) {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    const uri = editor.document.uri.toString(), at = editor.selection.active.line;
    const own = marks.filter(mark => mark.kind === 'line' && mark.uri === uri).sort((a, b) => (a.line - b.line) * direction);
    const found = own.find(mark => (mark.line - at) * direction > 0) ?? own[0];
    if (found) return open(found);
  }

  // The rows that a command is about: those its menu was opened on, else the chosen ones of the window.
  const chosenRows = (row, rows) => (Array.isArray(rows) && rows.length ? rows : row ? [row] : [...view.selection ?? []]).filter(Boolean);
  async function moveToList(row, rows) {
    const own = chosenRows(row, rows).flatMap(item => item.isList ? [] : marksOf(item));
    if (!own.length) return;
    const picked = await vscode.window.showQuickPick(lists.map(label => ({ label })),
      { title: 'Move Bookmark to List' });
    if (!picked || !lists.includes(picked.label)) return;
    for (const mark of own) if (marks.includes(mark)) mark.list = picked.label;
    save();
  }

  // One bookmark goes at once and one list after its question; more than one bookmark is asked about, unless that is off.
  async function deleteRows(rows) {
    const own = rows.filter(row => !row.isList || row.name !== projectList && lists.includes(row.name));
    if (own.length === 1 && own[0].isList) return deleteList(own[0]);
    const gone = new Set(own.flatMap(marksOf)), names = own.filter(row => row.isList).map(row => row.name), count = `${gone.size} bookmark${gone.size === 1 ? '' : 's'}`;
    if (!own.length || (names.length || gone.size > 1) && !await ask('delete', 'Delete Bookmarks', names.length ? `Delete ${names.length} list${names.length === 1 ? '' : 's'} and ${count}?` : `Delete ${count}?`, 'Delete')) return;
    for (const name of names) { if (lists.includes(name)) lists.splice(lists.indexOf(name), 1); if (defaultList === name) defaultList = projectList; }
    for (const mark of gone) if (marks.includes(mark)) marks.splice(marks.indexOf(mark), 1);
    save();
  }

  async function deleteList(node) {
    if (!node?.isList || node.name === projectList || !lists.includes(node.name)) return;
    const answer = await vscode.window.showWarningMessage(`Delete bookmark list “${node.name}” and its bookmarks?`,
      { modal: true }, 'Delete List');
    if (answer !== 'Delete List') return;
    for (const mark of [...marks]) if (mark.list === node.name) marks.splice(marks.indexOf(mark), 1);
    lists.splice(lists.indexOf(node.name), 1);
    if (defaultList === node.name) defaultList = projectList;
    save();
  }

  // Rename Bookmark…: the words beside the bookmark. An empty answer takes them away.
  async function renameMark(mark) {
    if (!marks.includes(mark)) return;
    const text = await vscode.window.showInputBox({ title: 'Rename Bookmark', prompt: 'Description', value: mark.description ?? '',
      validateInput: value => value.length > 200 ? 'Enter at most 200 characters.' : undefined });
    if (text === undefined || text.length > 200 || !marks.includes(mark)) return;
    if (text) mark.description = text; else delete mark.description;
    save();
  }

  // Ctrl+F11 on a bookmark of the window: its key, and what is written about it. The key of another bookmark moves here after a question.
  async function assignMark(mark) {
    if (!marks.includes(mark)) return;
    const picked = await chooseKey(mark, true, 'Assign Bookmark Mnemonic');
    if (!picked || !marks.includes(mark)) return;
    const previous = marks.find(item => item.mnemonic === picked.key && item !== mark);
    if (previous) {
      if (!await askRewrite(picked.key, previous) || !marks.includes(previous) || !marks.includes(mark)) return;
      marks.splice(marks.indexOf(previous), 1);
    }
    mark.mnemonic = picked.key;
    if (picked.note) mark.description = picked.note; else if (picked.note === '') delete mark.description;
    save();
  }

  // Open All Bookmarked Files of a list: each file once, at its first bookmark.
  async function openAll(name) {
    const seen = new Set();
    const own = marks.filter(mark => mark.list === name && mark.kind !== 'row' && !mark.directory).sort((a, b) => (a.line ?? -1) - (b.line ?? -1));
    for (const mark of own) if (!seen.has(mark.uri)) { seen.add(mark.uri); await open(mark); }
  }

  const register = (name, action) => vscode.commands.registerCommand('rocketbrain.bookmarks.' + name, action);
  // showCollapseAll adds Collapse All after Expand All, as the original header has it.
  const view = vscode.window.createTreeView('rocketbrain.bookmarks.view', { showCollapseAll: true, canSelectMany: true, treeDataProvider: {
    onDidChangeTreeData: changes.event,
    getParent: item => item.isList ? undefined : options.group && item.kind === 'line' ? fileRow(item) : { isList: true, name: item.list },
    getChildren(item) {
      if (!item) return lists.map(name => ({ isList: true, name }));
      if (!item.isList) return isGroup(item) ? linesOf(item) : [];
      const own = marks.filter(mark => mark.list === item.name).sort((a, b) => a.uri.localeCompare(b.uri) || (a.line ?? -1) - (b.line ?? -1));
      return options.group ? [...new Set(own.map(mark => mark.kind === 'line' ? fileRow(mark) : mark))] : own;
    },
    getTreeItem(mark) {
      if (mark.isList) {
        const item = new vscode.TreeItem(mark.name, vscode.TreeItemCollapsibleState.Expanded);
        item.id = 'list:' + mark.name;
        item.contextValue = 'rocketbrain.bookmarkList';
        return item;
      }
      // A line stands below its file with its number, or alone with its file beside it.
      const isLine = mark.kind === 'line', text = isLine && textOf(mark), isBelow = isLine && options.group, name = isLine ? isBelow ? `${mark.line + 1}${text && ': ' + text}` : text || location(mark) : mark.kind === 'row' ? mark.row.name : nameOf(mark.uri) + (mark.directory ? '/' : '');
      const folder = mark.kind === 'row' || isBelow ? '' : folderOf(mark.uri), place = mark.kind === 'row' ? bookmarkPlace(mark.row) : isLine ? !isBelow && text && `${nameOf(mark.uri)} :${mark.line + 1}${folder && `  (${folder})`}` : folder;
      const item = new vscode.TreeItem(mark.mnemonic ? `${mark.mnemonic} · ${name}` : name, isGroup(mark) && linesOf(mark).length ? vscode.TreeItemCollapsibleState.Expanded : undefined);
      item.id = mark.isFile ? JSON.stringify(['file', mark.list, mark.uri]) : JSON.stringify([mark.uri, mark.kind, mark.line]);
      const about = [mark.description, place].filter(Boolean).join('  ');
      if (about) item.description = about;
      if (mark.isFile) { item.iconPath = vscode.ThemeIcon.File; item.resourceUri = vscode.Uri.parse(mark.uri, true); }
      else item.iconPath = new vscode.ThemeIcon(mark.kind === 'row' ? bookmarkIcon(mark.row.kind) : 'bookmark');
      item.contextValue = 'rocketbrain.bookmark';
      item.command = { command: 'rocketbrain.bookmarks.openFromView', title: 'Go to Bookmark', arguments: [mark] };
      return item;
    }
  } });
  const tellEmpty = () => { view.message = marks.length ? undefined : 'Press F11 in a source editor to add a bookmark.'; }; tellEmpty();
  const updateRenamable = () => void vscode.commands.executeCommand('setContext', 'rocketbrain.bookmarks.renamable',
    renamable(view.selection?.[0]));
  // Enable Preview Tab and Navigate with Single Click show what was chosen; the focus stays here. A folder and a row of the database don't: they
  // would take it along.
  function selected() {
    updateRenamable(); const { selection: rows = [] } = view, [row] = rows;
    if ((options.preview || options.single) && rows.length === 1 && !row.isList && row.kind !== 'row' && !row.directory) return open(row, { preserveFocus: true, preview: options.preview });
  }
  void vscode.commands.executeCommand('setContext', 'rocketbrain.bookmarks.available', true);
  for (const name of Object.keys(options)) tellOption(name);
  const subscriptions = [decoration, changes, view, changes.event(tellEmpty), view.onDidChangeSelection(selected),
    ...Object.keys(options).map(name => register('option.' + name, () => setOption(name, !options[name]))),
    vscode.window.onDidChangeVisibleTextEditors(decorate),
    vscode.workspace.onDidChangeTextDocument(adjust),
    vscode.workspace.onDidCloseTextDocument(doc => prune(mark => mark.kind === 'line' && !mark.persistent && mark.uri === doc.uri.toString())),
    vscode.workspace.onDidRenameFiles(rename),
    vscode.workspace.onDidDeleteFiles(({ files }) => prune(mark => {
      const uri = vscode.Uri.parse(mark.uri, true);
      return files.some(file => file.scheme === uri.scheme && file.authority === uri.authority &&
        (file.path === uri.path || uri.path.startsWith(file.path + '/')));
    })),
    register('toggle', at => set(target(at))),
    register('assign', assign),
    register('show', () => show(false)),
    register('showMnemonics', () => show(true)),
    register('openFromView', mark => open(mark)),
    register('previousLine', () => step(-1)),
    register('nextLine', () => step(1)),
    register('toggleResource', contextItem => setResource(contextItem)),
    register('assignResource', assignResource),
    register('setResource', (contextItem, digit) => mnemonics.includes(digit) ? setResource(contextItem, digit) : undefined),
    register('removeFromView', (row, rows) => deleteRows(chosenRows(row, rows))),
    register('createList', createList),
    register('openTabs', bookmarkTabs),
    register('setDefaultList', chooseDefaultList),
    register('renameList', renameList),
    register('expandAll', expandAll),
    register('moveToList', moveToList),
    register('deleteList', deleteList),
    // The keys of the row that is chosen in the window, as the menus of the rows show them: Delete, F2, F4 and Ctrl+F11.
    register('assignSelected', () => assignMark(view.selection?.[0])),
    register('deleteSelected', () => deleteRows(chosenRows())),
    register('renameSelected', () => { const [row] = view.selection ?? []; return row?.isList ? renameList(row) : renameMark(row); }),
    register('openSelected', async () => { for (const row of chosenRows()) await (row.isList ? openAll(row.name) : open(row)); })
  ];
  for (const digit of mnemonics.slice(0, 10)) {
    subscriptions.push(register('toggle' + digit, () => set(target(), digit)),
      register('go' + digit, () => {
        const item = marks.find(mark => mark.mnemonic === digit);
        if (item) return open(item);
      }));
  }
  decorate();
  return vscode.Disposable.from(...subscriptions);
}

module.exports = { registerBookmarks, moveLineAfterEdit };
