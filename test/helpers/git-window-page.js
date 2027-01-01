'use strict';

// The Git window (desktop/workbench/rocketbrainGit*.ts) on a page of its own, answered by the real extension side over a
// repository on disk. The page shows the window in a tool window frame; the calls that leave it are kept in `calls`.

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { registerGitWindow, REQUEST, CHANGED } = require('../../src/vcs/git-window-vscode');

const workbench = path.join(__dirname, '..', '..', 'desktop', 'workbench');
const contents = ["export { createGitWindow, gitWindowStorageKey } from './rocketbrainGitWindow';", "export { createGitCommitWindow, gitCommitLimits, gitLimitText, gitMessageProblems, gitWrapAt, showGitBranches, showGitCompareBranch, showGitCurrentRevision, showGitFileRevisions } from './rocketbrainGitBranches';", "export * from './rocketbrainGitDialogs';", "export * from './rocketbrainGitChangelists';", "export { createGitChangesWindow } from './rocketbrainGitChanges';", "export { passTreeFocus, showRecordedMenu } from './rocketbrainToolWindowLayouts';", "export { showGitMerge, gitMergeCount, gitMergeMapLine, gitMergeKind } from './rocketbrainGitMerge';", "export { gitConflictNames } from './rocketbrainGitConflicts';"].join('\n');
// What the branches module takes from Code OSS; the page has no commands and no file dialogs.
const outside = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/\.\.\/(?:base|platform)\// }, () => ({ path: 'code-oss', namespace: 'stub' }));
  build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const URI = { file: fsPath => ({ scheme: "file", fsPath }) }, CommandsRegistry = {}, IFileDialogService = {};' }));
} };
let bundle;
async function windowBundle() {
  bundle ??= (await esbuild.build({ stdin: { contents, resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'gitw', platform: 'browser', plugins: [outside], logLevel: 'silent' })).outputFiles[0].text;
  return bundle;
}
const uri = value => ({ scheme: 'file', path: '/', ...value, toString() { return `${this.scheme}:${this.fsPath ?? this.path}${this.ref ? `@${this.ref}` : ''}`; } });

function fakeVscode(root, calls, settings = {}) {
  const commands = new Map(), changed = new Set();
  return { configurationChanged: name => { for (const listener of changed) listener({ affectsConfiguration: key => key === name }); },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, async executeCommand(id, ...args) { const run = commands.get(id); if (run) return run(...args); calls.push([id, ...args.map(arg => typeof arg?.fsPath === 'string' || arg?.scheme ? String(arg) : arg)]); } },
    workspace: { isTrusted: true, workspaceFolders: [{ name: path.basename(root), uri: uri({ fsPath: root }) }], getConfiguration: () => ({ get: (name, usual) => settings[name] ?? usual, update: async (name, value) => { settings[name] = value; } }), onDidChangeConfiguration: listener => { changed.add(listener); return { dispose: () => changed.delete(listener) }; } },
    window: { registerTreeDataProvider: () => ({ dispose() {} }), showTextDocument: async (document, options) => { calls.push(['showTextDocument', String(document), ...options?.selection ? [options.selection.start.line] : []]); } },
    Position: class { constructor(line, character) { this.line = line; this.character = character; } }, Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    env: { openExternal: async target => { calls.push(['openExternal', String(target)]); return true; } },
    Uri: { file: fsPath => uri({ fsPath }), from: uri, parse: text => ({ toString: () => text }) } };
}

// The page with the window in it. `css` adds what only a picture needs.
async function openGitWindow(page, { root, mode = 'java', css = '', state = null, width = 1303, height = 880, settings, commit } = {}) {
  const calls = [], vscode = fakeVscode(root, calls, settings), memory = new Map();
  const context = { workspaceState: { get: key => memory.get(key), update: async (key, value) => { memory.set(key, value); } } };
  const gitApi = async () => ({ repositories: [], onDidOpenRepository: () => ({ dispose() {} }), onDidCloseRepository: () => ({ dispose() {} }), toGitUri: (file, ref) => uri({ ...file, scheme: 'git', ref }) });
  vscode.commands.registerCommand(CHANGED, event => page.evaluate(event => { window.shown?.changed(event); window.committing?.changed(event); }, event).catch(() => {}));
  const extension = registerGitWindow(context, vscode, { getMode: () => mode === 'java' ? 'intellij' : 'datagrip', gitApi });
  await page.exposeFunction('gitRequest', request => vscode.commands.executeCommand(REQUEST, request));
  await page.exposeFunction('outside', (...args) => { calls.push(args); });
  const colors = `:root{--vscode-disabledForeground:#6b6e75;--vscode-textLink-foreground:#6c95eb;--vscode-list-inactiveSelectionBackground:#393b40;--vscode-list-activeSelectionBackground:#2e436e;--vscode-list-activeSelectionForeground:#fff;--vscode-button-background:#3574f0;--vscode-button-foreground:#fff;--vscode-button-secondaryBackground:#2b2d30;--vscode-button-secondaryForeground:#d4d4d4;--vscode-menu-background:#2b2d30;--vscode-menu-foreground:#d4d4d4;--vscode-menu-separatorBackground:#43454a;--vscode-menu-border:#43454a;--vscode-menu-selectionBackground:#2e436e;--vscode-badge-background:#4e5157;--vscode-badge-foreground:#fff;--vscode-editorWidget-background:#2b2d30;--vscode-editor-findMatchHighlightBackground:#8a6a1f}`;
  const styles = ['webview-palette.css', '../../desktop/workbench/rocketbrainWorkbench.css'].map(name => fs.readFileSync(path.join(__dirname, name), 'utf8')).join('\n');
  await page.setViewportSize({ width, height });
  await page.setContent(`<!doctype html><style>${styles}${colors}\nbody{margin:0}.monaco-workbench{position:relative;width:100vw;height:100vh;font-family:"Segoe UI",sans-serif;font-size:13px;color:var(--vscode-foreground);background:var(--vscode-editor-background)}
.codicon{display:inline-block;width:16px;height:16px}.part{position:absolute;inset:0;display:flex;flex-direction:column}.part>.composite.title{display:flex;align-items:center;height:41px}.title-label{padding:0 12px;font-weight:600}.title-actions{margin-left:auto}.pane{flex:1;min-height:0;display:flex;flex-direction:column}.pane-body{flex:1;min-height:0;overflow:hidden}${css}</style>
<div class="monaco-workbench rb-workbench vs-dark"><div class="part"><div class="composite title"><div class="title-label">Git</div><button class="rb-tool-header-options">⋮</button></div><div class="pane"><div class="pane-body"></div></div></div><button class="widget" style="position:absolute;left:720px;top:0;height:30px">main</button></div>`);
  await page.addScriptTag({ content: await windowBundle() });
  await page.evaluate(({ mode, state, project, commit }) => {
    const root = document.querySelector('.monaco-workbench'), host = { root, closeDialog: undefined, menu(point, label, entries) { window.closeMenu?.(); window.closeMenu = gitw.showRecordedMenu(root, point, label, entries); },
      async request(op, details = {}) { if (commit && op === 'log') await new Promise(resolve => setTimeout(resolve, 400)); const answer = await window.gitRequest({ ...details, op }); if (answer.error) throw Error(answer.error); return answer.value; },
      run: async (command, ...args) => { await window.outside(command, ...args); }, notify(kind, title, text, links = []) { window.notes.push({ kind, title, text, links: links.map(link => link.title) }); window.noteLinks = links; },
      copy: text => window.outside('copy', text), project: () => project, mode: () => mode, pickFile: async file => file, pickFolder: async folder => folder, openFolder: folder => window.outside('openFolder', folder),
      readState: () => window.stored ?? null, writeState: value => { window.stored = value; },
      affected: request => void window.outside('affected', request), reveal: () => window.outside('reveal') };
    window.notes = []; window.stored = state; window.host = host; window.shown = gitw.createGitWindow(host);
    window.shown.header(document.querySelector('.rb-tool-header-options'), true); window.shown.attach(document.querySelector('.pane-body')); if (commit) void window.shown.showCommit({ commit });
    window.branchesPopup = (anchor = document.querySelector('.widget')) => gitw.showGitBranches(host, window.shown, anchor, () => window.outside('commit'));
    window.compareBranch = file => gitw.showGitCompareBranch(host, window.shown, file); window.fileRevisions = file => gitw.showGitFileRevisions(host, window.shown, file);
    window.currentRevision = file => gitw.showGitCurrentRevision(host, window.shown, file);
  }, { mode, state, project: path.basename(root), commit });
  return { calls, extension, vscode };
}
module.exports = { openGitWindow, fakeVscode };
