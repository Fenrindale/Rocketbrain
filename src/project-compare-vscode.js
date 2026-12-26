'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { compareDirectories, compareModes, textPreview, alignTextLines } = require('./project-compare');

const localUri = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment &&
  typeof uri.fsPath === 'string' && path.isAbsolute(uri.fsPath);

function directoryCompareHtml(cspSource, nonce) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'">
<style>
  body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: var(--vscode-font-size) var(--vscode-font-family); }
  button, select, input { color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border); font: inherit; }
  button { cursor: pointer; padding: 3px 8px; } button:disabled { cursor: default; opacity: .55; }
  button:focus-visible, input:focus-visible, select:focus-visible { outline: 1px solid var(--vscode-focusBorder); }
  #top { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px; border-bottom: 1px solid var(--vscode-panel-border); }
  #roots { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 40vw; }
  #filters { display: flex; gap: 7px; align-items: center; padding: 6px 8px; border-bottom: 1px solid var(--vscode-panel-border); }
  #filters label { white-space: nowrap; } #search { min-width: 160px; flex: 1; }
  #split { display: grid; grid-template-rows: minmax(120px, 42vh) minmax(120px, 1fr); height: calc(100vh - 83px); }
  #file-list { overflow: auto; border-bottom: 1px solid var(--vscode-panel-border); }
  table { border-collapse: collapse; width: 100%; } th { position: sticky; top: 0; background: var(--vscode-editor-background); text-align: left; }
  th, td { padding: 3px 8px; border-bottom: 1px solid var(--vscode-panel-border); }
  tr[data-selected="true"] { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
  tr:hover { background: var(--vscode-list-hoverBackground); } td button { width: 100%; text-align: left; background: transparent; border: 0; color: inherit; }
  #detail-head { display: flex; gap: 8px; align-items: center; padding: 5px 8px; border-bottom: 1px solid var(--vscode-panel-border); }
  #detail-title { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #detail { display: grid; grid-template-columns: 1fr 1fr; height: calc(100% - 32px); overflow: auto; }
  .side { min-width: 0; overflow: auto; border-right: 1px solid var(--vscode-panel-border); }
  .side header { position: sticky; top: 0; background: var(--vscode-editor-background); padding: 5px 8px; border-bottom: 1px solid var(--vscode-panel-border); }
  pre { margin: 0; padding: 8px; white-space: pre; tab-size: 4; font: var(--vscode-editor-font-size) var(--vscode-editor-font-family); }
  pre span { display: block; min-height: 1em; }
  pre .removed { background: var(--vscode-diffEditor-removedTextBackground); }
  pre .inserted { background: var(--vscode-diffEditor-insertedTextBackground); }
  pre .missing { opacity: .4; }
</style></head><body>
<div id="top"><strong>Compare Directories</strong><span id="roots"></span>
<label>Compare by <select id="compare-by"><option value="content">Content</option><option value="size">Size</option><option value="timestamp">Timestamp</option></select></label>
<button id="swap" type="button">Swap Sides</button><button id="refresh" type="button">Refresh</button><button id="close" type="button">Close</button></div>
<div id="filters"><input id="search" type="search" aria-label="Filter compared files" placeholder="Filter paths, !exclude, &amp; and |">
<label><input type="checkbox" data-status="left-only" checked>Left only</label>
<label><input type="checkbox" data-status="right-only" checked>Right only</label>
<label><input type="checkbox" data-status="different" checked>Different</label>
<label><input type="checkbox" data-status="identical">Identical</label>
<label><input type="checkbox" data-status="unreviewed" checked>Unreviewed</label></div>
<div id="split"><div id="file-list"><table><thead><tr><th>File</th><th>Status</th><th>Left size</th><th>Right size</th></tr></thead><tbody id="rows"></tbody></table></div>
<div><div id="detail-head"><strong id="detail-title">Select a file</strong><button id="open-diff" type="button" disabled>Open File Diff</button></div>
<div id="detail"><section class="side"><header>Left</header><pre id="left"></pre></section><section class="side"><header>Right</header><pre id="right"></pre></section></div></div></div>
<script nonce="${nonce}">
const api = acquireVsCodeApi(); let snapshot, selected;
const element = id => document.getElementById(id);
function globMatch(value, token) {
  const escaped = [...token].map(char => char === '*' ? '.*' : char === '?' ? '.' :
    '.+^$()[]{}|'.includes(char) || char.charCodeAt(0) === 92 ? String.fromCharCode(92) + char : char).join('');
  if (token.includes('*') || token.includes('?')) return new RegExp('^' + escaped + '$', 'i').test(value);
  return value.toLowerCase().includes(token.toLowerCase());
}
function matchFilter(value, expression) {
  if (!expression.trim()) return true;
  return expression.split('|').some(orPart => orPart.split('&').every(raw => {
    const token = raw.trim(); if (!token) return true;
    return token[0] === '!' ? !globMatch(value, token.slice(1)) : globMatch(value, token);
  }));
}
function render() {
  if (!snapshot) return;
  element('roots').textContent = snapshot.leftRoot + ' ↔ ' + snapshot.rightRoot;
  element('compare-by').value = snapshot.compareBy;
  const statuses = new Set([...document.querySelectorAll('[data-status]')].filter(input => input.checked).map(input => input.dataset.status));
  const filter = element('search').value;
  const body = element('rows'); body.replaceChildren();
  for (const row of snapshot.rows.filter(row => statuses.has(row.status) && matchFilter(row.path, filter))) {
    const tr = document.createElement('tr'); tr.dataset.selected = String(row.path === selected);
    const name = document.createElement('td'), button = document.createElement('button');
    button.type = 'button'; button.textContent = row.path; button.addEventListener('click', () => {
      selected = row.path; render(); api.postMessage({ kind: 'preview', path: row.path });
    }); name.append(button);
    for (const value of [name, row.status, row.leftSize ?? '—', row.rightSize ?? '—']) {
      const td = value === name ? name : document.createElement('td');
      if (value !== name) td.textContent = String(value); tr.append(td);
    }
    body.append(tr);
  }
  element('open-diff').disabled = !snapshot.rows.some(row => row.path === selected && row.leftFile && row.rightFile);
}
element('search').addEventListener('input', render);
for (const input of document.querySelectorAll('[data-status]')) input.addEventListener('change', render);
element('compare-by').addEventListener('change', event => api.postMessage({ kind: 'compareBy', value: event.target.value }));
element('swap').addEventListener('click', () => api.postMessage({ kind: 'swap' }));
element('refresh').addEventListener('click', () => api.postMessage({ kind: 'refresh' }));
element('close').addEventListener('click', () => api.postMessage({ kind: 'close' }));
element('open-diff').addEventListener('click', () => selected && api.postMessage({ kind: 'openDiff', path: selected }));
document.addEventListener('keydown', event => { if (event.key === 'Escape') api.postMessage({ kind: 'close' }); });
window.addEventListener('message', event => {
  const message = event.data;
  if (message.kind === 'snapshot') {
    snapshot = message.value;
    if (!snapshot.rows.some(row => row.path === selected)) { selected = undefined; element('detail-title').textContent = 'Select a file'; element('left').textContent = ''; element('right').textContent = ''; }
    render();
  } else if (message.kind === 'preview' && message.path === selected) {
    element('detail-title').textContent = message.path + (message.alignment ?
      ' · ' + message.alignment.changedLines + ' changed lines' : ' · preview');
    if (message.alignment) {
      for (const side of ['left', 'right']) {
        const pre = element(side); pre.replaceChildren();
        for (const row of message.alignment.rows) {
          const line = document.createElement('span'), value = row[side];
          line.textContent = value === null ? ' ' : value || ' ';
          line.className = value === null ? 'missing' : row.changed ?
            side === 'left' ? 'removed' : 'inserted' : '';
          pre.append(line);
        }
      }
    } else {
      element('left').textContent = message.left.text; element('right').textContent = message.right.text;
    }
  } else if (message.kind === 'error') element('detail-title').textContent = message.message;
});
api.postMessage({ kind: 'ready' });
</script></body></html>`;
}

// rowOf, current and title stand in for the Project tree when another window compares its rows (createFilesCompare).
function createProjectCompare(vscode, { project, projectView, isDisposed, rowOf, pairOf = () => undefined, current: stillCurrent, title: chooserTitle }) {
  const panels = new Set();
  function projectItem(item) {
    if (rowOf) return rowOf(item);
    const current = item?.resourceUri ? item : projectView.activeItem;
    if (isDisposed() || !projectView.visible || current?.viewMode !== project.viewMode ||
        !localUri(current.resourceUri) || !project.containingFolder(current.resourceUri) ||
        !['rocketbrain.project.file', 'rocketbrain.project.directory'].includes(current.contextValue)) {
      throw Error('Select a current local file or directory in Project.');
    }
    return current;
  }
  async function kind(uri) {
    if (!localUri(uri)) throw Error('Choose a local file or directory.');
    const stat = await fs.lstat(uri.fsPath);
    if (stat.isSymbolicLink()) throw Error('Symbolic links are not compared as local files.');
    return stat.isDirectory() ? 'directory' : stat.isFile() ? 'file' : 'unsupported';
  }
  async function showFolders(left, right) {
    let pair = await compareDirectories(left.fsPath, right.fsPath);
    const panel = vscode.window.createWebviewPanel('rocketbrain.directoryCompare', 'Compare Directories',
      vscode.ViewColumn?.Active ?? 1, { enableScripts: true, retainContextWhenHidden: true });
    panels.add(panel);
    const nonce = randomBytes(16).toString('base64');
    panel.webview.html = directoryCompareHtml(panel.webview.cspSource, nonce);
    let closed = false, generation = 0;
    const snapshot = () => ({ leftRoot: pair.leftRoot, rightRoot: pair.rightRoot, compareBy: pair.compareBy,
      rows: pair.rows.map(row => ({ path: row.path, status: row.status,
        leftSize: row.left?.size, rightSize: row.right?.size,
        leftFile: row.left?.kind === 'file', rightFile: row.right?.kind === 'file' })) });
    const post = message => closed ? Promise.resolve(false) : panel.webview.postMessage(message);
    const refresh = async (compareBy = pair.compareBy, swap = false) => {
      const token = ++generation;
      try {
        const next = await compareDirectories(swap ? pair.rightRoot : pair.leftRoot,
          swap ? pair.leftRoot : pair.rightRoot, { compareBy });
        if (closed || token !== generation) return;
        pair = next; await post({ kind: 'snapshot', value: snapshot() });
      } catch (error) { if (!closed && token === generation) await post({ kind: 'error', message: error.message }); }
    };
    panel.webview.onDidReceiveMessage(async message => {
      try {
        if (closed || !message || typeof message !== 'object') return;
        if (message.kind === 'ready') return post({ kind: 'snapshot', value: snapshot() });
        if (message.kind === 'close') return panel.dispose();
        if (message.kind === 'refresh') return refresh();
        if (message.kind === 'swap') return refresh(pair.compareBy, true);
        if (message.kind === 'compareBy' && compareModes.includes(message.value)) return refresh(message.value);
        if (!['preview', 'openDiff'].includes(message.kind) || typeof message.path !== 'string') return;
        const row = pair.rows.find(candidate => candidate.path === message.path);
        if (!row) return;
        if (message.kind === 'preview') {
          const [leftText, rightText] = await Promise.all([textPreview(row.left), textPreview(row.right)]);
          const alignment = leftText.kind === 'text' && rightText.kind === 'text' ?
            alignTextLines(leftText.text, rightText.text) : null;
          return post({ kind: 'preview', path: row.path, left: leftText, right: rightText, alignment });
        }
        if (row.left?.kind !== 'file' || row.right?.kind !== 'file') return;
        const [leftStat, rightStat] = await Promise.all([fs.lstat(row.left.path), fs.lstat(row.right.path)]);
        if (!leftStat.isFile() || !rightStat.isFile() || leftStat.isSymbolicLink() || rightStat.isSymbolicLink() ||
            leftStat.size !== row.left.size || rightStat.size !== row.right.size ||
            leftStat.mtimeMs !== row.left.mtimeMs || rightStat.mtimeMs !== row.right.mtimeMs) {
          return post({ kind: 'error', message: 'A compared file changed. Refresh before opening its Diff.' });
        }
        return vscode.commands.executeCommand('vscode.diff', vscode.Uri.file(row.left.path),
          vscode.Uri.file(row.right.path), `${row.path} · Compare`, { preview: false });
      } catch (error) {
        if (!closed) return post({ kind: 'error', message: error.message });
      }
    });
    panel.onDidDispose(() => { closed = true; generation++; panels.delete(panel); });
    return panel;
  }
  async function compare(left, right) {
    const [leftKind, rightKind] = await Promise.all([kind(left), kind(right)]);
    if (leftKind !== rightKind || !['file', 'directory'].includes(leftKind)) {
      throw Error('Choose two files or two directories of the same kind.');
    }
    if (path.resolve(left.fsPath) === path.resolve(right.fsPath)) throw Error('Choose two different items.');
    if (leftKind === 'directory') return showFolders(left, right);
    return vscode.commands.executeCommand('vscode.diff', left, right,
      `${path.basename(left.fsPath)} ↔ ${path.basename(right.fsPath)}`, { preview: false });
  }
  async function compareSelected() {
    const selected = projectView.selection;
    if (!Array.isArray(selected) || selected.length !== 2) throw Error('Select exactly two Project files or directories.');
    const [left, right] = selected.map(projectItem);
    return compare(left.resourceUri, right.resourceUri);
  }
  async function compareWith(item) {
    // Two chosen rows are compared with each other.
    const pair = pairOf(item); if (pair) return compare(...pair.map(row => projectItem(row).resourceUri));
    const selected = projectItem(item), selectedKind = await kind(selected.resourceUri);
    if (!['file', 'directory'].includes(selectedKind)) throw Error('Select a file or directory.');
    const chosen = await vscode.window.showOpenDialog({ title: chooserTitle ?? (selectedKind === 'file' ? 'Compare With File' : 'Compare With Directory'),
      canSelectFiles: selectedKind === 'file', canSelectFolders: selectedKind === 'directory', canSelectMany: false,
      openLabel: 'Compare' });
    if (!chosen?.length || isDisposed() || !(stillCurrent ? stillCurrent(selected) : selected.viewMode === project.viewMode)) return;
    return compare(selected.resourceUri, chosen[0]);
  }
  // Compare File with Editor: the chosen file on the left and, on the right, what the editor in front holds, as DataGrip 2026.3
  // showed notes.sql against the console in front (docs/desktop-04060-compare-file-with-editor.md).
  async function compareFileWithEditor(item) {
    const selected = projectItem(item), editor = vscode.window.activeTextEditor?.document?.uri;
    if (await kind(selected.resourceUri) !== 'file') throw Error('Select a file.');
    if (!editor) throw Error('Open a file in the editor first.');
    const same = editor.scheme === 'file' && (process.platform === 'win32' ? path.resolve(editor.fsPath).toLowerCase() === path.resolve(selected.resourceUri.fsPath).toLowerCase()
      : path.resolve(editor.fsPath) === path.resolve(selected.resourceUri.fsPath));
    if (same) throw Error('The editor holds the chosen file. Choose another file.');
    return vscode.commands.executeCommand('vscode.diff', selected.resourceUri, editor,
      `${path.basename(selected.resourceUri.fsPath)} - ${path.basename(editor.fsPath || editor.path)}`, { preview: false });
  }
  async function compareWithClipboard() {
    const editor = vscode.window.activeTextEditor;
    // An editor that has no file yet is compared as well; Code OSS does nothing for the other kinds of text.
    if (isDisposed() || !editor?.document || !(localUri(editor.document.uri) || editor.document.uri?.scheme === 'untitled')) {
      throw Error('Open a local file in the editor before comparing the clipboard.');
    }
    if (!await vscode.env.clipboard.readText()) {
      return vscode.window.showInformationMessage('The clipboard has no text to compare.');
    }
    return vscode.commands.executeCommand('workbench.files.action.compareWithClipboard');
  }
  async function openBlankDiff() {
    if (isDisposed()) return;
    return vscode.commands.executeCommand('workbench.files.action.compareNewUntitledTextFiles');
  }
  return { compareSelected, compareWith, compareFileWithEditor, compareWithClipboard, openBlankDiff,
    dispose() { for (const panel of panels) panel.dispose(); panels.clear(); } };
}

// A file row of the Files window says ".typed" when its file type is overridden (docs/desktop-04030-files-override-file-type.md).
const FILES_ROWS = new Set(['rocketbrain.dbFiles.file', 'rocketbrain.dbFiles.file.typed', 'rocketbrain.dbFiles.directory']);
/** Compare With… (Ctrl+D) on a file or directory row of the Files window of the Database mode (docs/desktop-03610-files-compare-with.md). */
function createFilesCompare(vscode, { filesSelection, isDisposed }) {
  const rowOf = item => {
    const row = item?.resourceUri ? item : [filesSelection()].flat()[0];
    if (isDisposed() || !FILES_ROWS.has(row?.contextValue) || !localUri(row.resourceUri) || !vscode.workspace.getWorkspaceFolder?.(row.resourceUri)) {
      throw Error('Select a local file or directory of the project in Files.');
    }
    return row;
  };
  const pairOf = item => { const all = [filesSelection()].flat(); return all.length === 2 && (!item?.resourceUri || all.includes(item)) ? all : undefined; };
  // DataGrip names its chooser "Select File to Compare" for a file and for a directory alike.
  return createProjectCompare(vscode, { isDisposed, rowOf, pairOf, current: () => true, title: 'Select File to Compare' });
}

module.exports = { directoryCompareHtml, createProjectCompare, createFilesCompare };
