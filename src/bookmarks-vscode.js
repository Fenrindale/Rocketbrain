'use strict';

const { posix } = require('node:path');

const key = 'rocketbrain.lineBookmarks';
const maxBookmarks = 1000;
const mnemonics = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const sameLine = (left, right) => left.uri === right.uri && left.line === right.line;
const validMnemonic = mnemonic => typeof mnemonic === 'string' && /^[0-9A-Z]$/.test(mnemonic);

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
  const decoration = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    borderStyle: 'solid',
    borderWidth: '0 0 0 2px',
    borderColor: new vscode.ThemeColor('charts.blue'),
    overviewRulerColor: new vscode.ThemeColor('charts.blue'),
    overviewRulerLane: vscode.OverviewRulerLane.Left
  });

  const workspaceFile = uri => uri.scheme === 'file' && Boolean(vscode.workspace.getWorkspaceFolder(uri));
  const stored = context.workspaceState.get(key, []);
  const marks = [];
  for (const item of (Array.isArray(stored) ? stored : []).slice(0, maxBookmarks)) {
    if (!item || typeof item.uri !== 'string' || item.uri.length > 8192 || !Number.isSafeInteger(item.line) || item.line < 0 ||
        (item.mnemonic !== undefined && !validMnemonic(item.mnemonic))) continue;
    try {
      if (!workspaceFile(vscode.Uri.parse(item.uri, true)) || marks.some(mark => sameLine(mark, item) ||
          (item.mnemonic && mark.mnemonic === item.mnemonic))) continue;
      marks.push({ uri: item.uri, line: item.line, ...(item.mnemonic && { mnemonic: item.mnemonic }), persistent: true });
    } catch { /* Ignore malformed bookmark entries from a previously closed workspace. */ }
  }

  function decorate() {
    for (const editor of vscode.window.visibleTextEditors) {
      const uri = editor.document.uri.toString();
      editor.setDecorations(decoration, marks.filter(item => item.uri === uri && item.line < editor.document.lineCount)
        .map(item => ({ range: editor.document.lineAt(item.line).range,
          hoverMessage: item.mnemonic ? `Bookmark ${item.mnemonic}` : 'Bookmark' })));
    }
  }

  function save() {
    decorate();
    changes.fire();
    const snapshot = marks.filter(mark => mark.persistent).map(({ uri, line, mnemonic }) =>
      ({ uri, line, ...(mnemonic && { mnemonic }) }));
    pending = pending.catch(() => {}).then(() => context.workspaceState.update(key, snapshot));
    void pending.catch(() => {});
  }

  function target() {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.isClosed) return;
    const { uri, version } = editor.document;
    return { editor, version, value: { uri: uri.toString(), line: editor.selection.active.line, persistent: workspaceFile(uri) } };
  }

  function current(capture) {
    const editor = capture?.editor;
    return editor && editor === vscode.window.activeTextEditor && !editor.document.isClosed &&
      editor.document.version === capture.version && editor.selection.active.line === capture.value.line;
  }

  async function set(capture, mnemonic) {
    if (!current(capture)) return;
    const { value } = capture;
    const old = marks.find(item => sameLine(item, value));
    if (old && old.mnemonic === mnemonic) {
      marks.splice(marks.indexOf(old), 1);
      save();
      return;
    }
    const previous = mnemonic && marks.find(item => item.mnemonic === mnemonic);
    if (previous) {
      const answer = await vscode.window.showWarningMessage(`Move bookmark ${mnemonic} to this line?`, { modal: true }, 'Move Bookmark');
      if (answer !== 'Move Bookmark' || !current(capture) || !marks.includes(previous) ||
          marks.find(item => sameLine(item, value)) !== old) return;
      marks.splice(marks.indexOf(previous), 1);
    }
    if (old) marks.splice(marks.indexOf(old), 1);
    if (marks.length >= maxBookmarks) {
      void vscode.window.showWarningMessage('Remove a bookmark before adding another one.');
      return;
    }
    marks.push({ ...value, ...(mnemonic && { mnemonic }) });
    save();
  }

  async function assign() {
    const capture = target();
    if (!capture) return;
    const items = [...mnemonics].map(label => {
      const owner = marks.find(item => item.mnemonic === label);
      return { label, description: owner && location(owner) };
    });
    const picked = await vscode.window.showQuickPick(items, { title: 'Assign Bookmark Mnemonic', placeHolder: 'Type a digit or letter' });
    if (picked) await set(capture, picked.label);
  }

  function location(item) {
    const uri = vscode.Uri.parse(item.uri, true);
    const name = uri.scheme === 'file' ? vscode.workspace.asRelativePath(uri, true) : posix.basename(uri.path) || 'SQL Console';
    return `${name}:${item.line + 1}`;
  }

  async function open(item) {
    if (!marks.includes(item)) return;
    try {
      let document = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === item.uri && !doc.isClosed);
      const uri = vscode.Uri.parse(item.uri, true);
      if (!document && item.persistent && workspaceFile(uri)) document = await vscode.workspace.openTextDocument(uri);
      if (!marks.includes(item) || document?.isClosed) return;
      if (!document || document.uri.toString() !== item.uri || item.line >= document.lineCount) {
        throw Error('Bookmark is outside the current file.');
      }
      const line = document.lineAt(item.line);
      const at = new vscode.Position(item.line, line.firstNonWhitespaceCharacterIndex);
      await vscode.window.showTextDocument(document, { selection: new vscode.Range(at, at), preview: false });
    } catch {
      void vscode.window.showInformationMessage('The bookmarked line is no longer available.');
    }
  }

  async function show(mnemonicOnly) {
    const choices = marks.filter(item => !mnemonicOnly || item.mnemonic).map(item => {
      const document = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === item.uri && !doc.isClosed);
      const snippet = document && item.line < document.lineCount ? document.lineAt(item.line).text.trim().slice(0, 120) : '';
      return { label: item.mnemonic ? `${item.mnemonic} · ${location(item)}` : location(item), description: snippet, item };
    });
    const picked = await vscode.window.showQuickPick(choices, { title: mnemonicOnly ? 'Mnemonic Bookmarks' : 'Bookmarks',
      placeHolder: choices.length ? 'Select a bookmarked line' : 'No matching bookmarks', matchOnDescription: true });
    if (picked) await open(picked.item);
  }

  function adjust(event) {
    if (!event.contentChanges.length) return;
    const changed = marks.filter(item => item.uri === event.document.uri.toString());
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

  const register = (name, action) => vscode.commands.registerCommand('rocketbrain.bookmarks.' + name, action);
  const view = vscode.window.createTreeView('rocketbrain.bookmarks.view', { treeDataProvider: {
    onDidChangeTreeData: changes.event,
    getChildren: item => item ? [] : [...marks].sort((a, b) => a.uri.localeCompare(b.uri) || a.line - b.line),
    getTreeItem(mark) {
      const item = new vscode.TreeItem(mark.mnemonic ? `${mark.mnemonic} · ${location(mark)}` : location(mark));
      item.id = JSON.stringify([mark.uri, mark.line]);
      item.iconPath = new vscode.ThemeIcon('bookmark');
      item.command = { command: 'rocketbrain.bookmarks.openFromView', title: 'Go to Bookmark', arguments: [mark] };
      return item;
    }
  } });
  view.message = 'Press F11 in a source editor to add a bookmark.';
  void vscode.commands.executeCommand('setContext', 'rocketbrain.bookmarks.available', true);
  const subscriptions = [decoration, changes, view,
    vscode.window.onDidChangeVisibleTextEditors(decorate),
    vscode.workspace.onDidChangeTextDocument(adjust),
    vscode.workspace.onDidCloseTextDocument(doc => prune(mark => !mark.persistent && mark.uri === doc.uri.toString())),
    vscode.workspace.onDidRenameFiles(rename),
    vscode.workspace.onDidDeleteFiles(({ files }) => prune(mark => {
      const uri = vscode.Uri.parse(mark.uri, true);
      return files.some(file => file.scheme === uri.scheme && file.authority === uri.authority &&
        (file.path === uri.path || uri.path.startsWith(file.path + '/')));
    })),
    register('toggle', () => set(target())),
    register('assign', assign),
    register('show', () => show(false)),
    register('showMnemonics', () => show(true)),
    register('openFromView', mark => open(mark))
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
