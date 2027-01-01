'use strict';

// A project of a few real files with an editor that applies the edits and a stand-in for the Java engine, for the tests of the file
// operations of the Project tool window (test/project-files.test.js, test/safe-delete-flow.test.js).

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { createMoveGuard, registerProjectFiles } = require('../src/project-files-vscode');

const uri = fsPath => ({ scheme: 'file', authority: '', query: '', fragment: '', fsPath, path: fsPath.replaceAll('\\', '/'), toString: () => pathToFileURL(fsPath).href });
const exists = file => fs.stat(file).then(() => true, () => false);
const FILE = 'rocketbrain.project.file', DIRECTORY = 'rocketbrain.project.directory';
const CALC = 'package demo;\n\npublic class Calc {\n  static int add(int a, int b) { return a + b; }\n}\n';
const TEST = 'package demo;\n\nimport org.junit.jupiter.api.Test;\n\nclass CalcTest {\n  @Test void adds() { Calc.add(1, 2); }\n}\n';
const MAIN = 'package app;\n\nimport demo.Calc;\n\nclass Main { int x = Calc.add(1, 2); }\n';

const rangeAt = (text, word, from = 0) => {
  const start = text.indexOf(word, from), line = text.slice(0, start).split('\n').length - 1, character = start - (text.lastIndexOf('\n', start - 1) + 1);
  return { start: { line, character }, end: { line, character: character + word.length } };
};

async function host(t, { mode = 'java', trusted = true } = {}) {
  const parent = await fs.realpath(os.tmpdir()), root = await fs.mkdtemp(path.join(parent, 'rb-project-files-'));
  t.after(async () => { assert.equal(path.dirname(await fs.realpath(root)), parent); await fs.rm(root, { recursive: true, force: true }); });
  const at = (...names) => path.join(root, ...names);
  for (const [file, text] of [['src/demo/Calc.java', CALC], ['src/demo/notes.txt', 'notes\n'], ['src/app/Main.java', MAIN], ['test/demo/CalcTest.java', TEST], ['docs/readme.md', '# Read\n']]) {
    await fs.mkdir(path.dirname(at(file)), { recursive: true }); await fs.writeFile(at(file), text);
  }
  let isKeyboardTaken = false; const made = [], steps = [], asked = [], refusals = [], requests = [], commands = new Map(), opened = [], revealed = [], closed = [], answers = new Map(), ran = [], copied = [], guard = createMoveGuard();
  let clipboard = { files: [], cut: false }, refreshed = 0, covered, filesRefreshed = 0;
  const files = { selected: undefined }, roots = [uri(at('src')), uri(at('test'))], generated = new Set(), progress = [], token = { isCancellationRequested: false }, kept = new Map(), told = [], deleted = [];
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  class WorkspaceEdit { constructor() { this.texts = []; this.files = []; }
    set(file, edits) { this.texts.push([file, edits]); }
    renameFile(from, to) { this.files.push(['rename', from, to]); }
    deleteFile(file, options) { this.files.push(['delete', file, options]); } }
  const vscode = {
    Range, WorkspaceEdit, TextEdit: class { constructor(range, newText) { Object.assign(this, { range, newText }); } },
    Uri: { file: uri, from: value => uri(value.fsPath), parse: text => uri(fileURLToPath(text)) },
    ProgressLocation: { Notification: 15 },
    env: { clipboard: { writeText: async text => { copied.push(text); } }, openExternal: async file => { ran.push(['external', path.basename(file.fsPath)]); } },
    workspace: {
      workspaceFolders: [{ uri: uri(root), name: 'sample' }], isTrusted: trusted, textDocuments: [], saveAll: async () => true, // No editor shows the changed files.
      async openTextDocument(file) { return { uri: file }; },
      getWorkspaceFolder: file => path.relative(root, file.fsPath).startsWith('..') ? undefined : vscode.workspace.workspaceFolders[0],
      async applyEdit(edit, options) {
        assert.deepEqual(options, { isRefactoring: true });
        covered = edit.files.filter(([kind]) => kind === 'rename').length ? guard.covers(edit.files.map(([, oldUri, newUri]) => ({ oldUri, newUri }))) : undefined;
        for (const [file, edits] of edit.texts) {
          let text = await fs.readFile(file.fsPath, 'utf8');
          const offset = ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character;
          for (const { start, end, newText } of edits.map(item => ({ start: offset(item.range.start), end: offset(item.range.end), newText: item.newText })).sort((a, b) => b.start - a.start)) text = text.slice(0, start) + newText + text.slice(end);
          const document = { uri: file, isDirty: true, async save() { await fs.writeFile(this.uri.fsPath, text); this.isDirty = false; return true; } };
          vscode.workspace.textDocuments = [...vscode.workspace.textDocuments, document];
        }
        for (const [kind, from, to] of edit.files) {
          if (kind !== 'rename') { deleted.push([path.relative(root, from.fsPath).split(path.sep).join('/'), to]); await fs.rm(from.fsPath, { recursive: to.recursive }); continue; }
          await fs.rename(from.fsPath, to.fsPath);
          for (const document of vscode.workspace.textDocuments) { const inside = path.relative(from.fsPath, document.uri.fsPath); if (!inside.startsWith('..')) document.uri = uri(path.join(to.fsPath, inside)); }
        }
        return true;
      }
    },
    window: { async showInformationMessage(text) { told.push(text); }, async withProgress(options, work) { progress.push(options); return work({ report() {} }, token); },
      async showTextDocument(document) { opened.push(path.basename(document.uri.fsPath)); },
      tabGroups: { all: [{ tabs: [{ input: { uri: uri(at('src/demo/Calc.java')) } }, { input: { uri: uri(at('docs/readme.md')) } }] }], async close(tabs) { closed.push(...tabs.map(tab => path.basename(tab.input.uri.fsPath))); } } },
    commands: {
      registerCommand(id, action) { commands.set(id, action); return { dispose() { commands.delete(id); } }; },
      async executeCommand(id, ...args) {
        if (id === 'rocketbrain.desktop.projectItemDialog') { asked.push(args[0]); const step = steps.shift(); return typeof step === 'function' ? step(args[0]) : step; }
        if (id === 'rocketbrain.desktop.refusalDialog') { refusals.push(args); return undefined; }
        if (id === 'rocketbrain.desktop.fileClipboard') { const [request] = args; if (request.action === 'read') return clipboard; clipboard = { files: request.files ?? [], cut: request.cut === true }; return undefined; }
        if (id === 'rocketbrain.project.revealUri') { revealed.push(path.relative(root, args[0].fsPath).split(path.sep).join('/')); isKeyboardTaken ||= args[1]?.focus !== false; return true; }
        if (id === 'rocketbrain.localHistory.created') { made.push(args[0].map(({ fsPath }) => path.relative(root, fsPath).split(path.sep).join('/'))); return undefined; }
        ran.push([id, ...args.map(item => item?.fsPath ? path.relative(root, item.fsPath) : item?.cwd ? path.relative(root, item.cwd) : item)]);
        return undefined;
      }
    }
  };
  let java; const row = file => ({ resourceUri: uri(at(file)), contextValue: path.extname(file) ? FILE : DIRECTORY }), projectView = { selection: [], activeItem: undefined };
  const api = registerProjectFiles({ subscriptions: [], globalState: { get: name => kept.get(name), async update(name, value) { kept.set(name, value); } } }, vscode, { projectView, getMode: () => mode, filesSelection: () => files.selected, otherPlaces: () => files.places ?? {}, refreshFiles() { filesRefreshed++; }, project: { availableSourceRoots: async () => roots, folderRole: folder => ({ role: 'source', generated: generated.has(folder) }), refresh() { refreshed++; } },
    java: java = { async navigationLocations(kind, params, given) { assert.equal(given, token); requests.push([kind, params]); return answers.has(kind) ? answers.get(kind)(params) : []; }, projectFiles: { guard, async request(method, params) { requests.push([method, params]); return answers.get(method)?.(params); } } } });
  t.after(() => api.dispose());
  /** A source root that a build fills. */
  const addGenerated = async (name, files) => { for (const [file, text] of Object.entries(files)) { await fs.mkdir(path.dirname(at(name, file)), { recursive: true }); await fs.writeFile(at(name, file), text); } roots.push(uri(at(name))); generated.add(at(name)); };
  return { java, roots, addGenerated, progress, token, kept, told, deleted, made, files, filesRefreshed: () => filesRefreshed, vscode, root, at, row, steps, asked, refusals, requests, answers, opened, revealed, closed, ran, copied, projectView, refreshed: () => refreshed, isKeyboardTaken: () => isKeyboardTaken, covered: () => covered, clipboard: () => clipboard,
    command: (id, ...args) => commands.get(id)(...args), run: (name, ...args) => commands.get('rocketbrain.project.' + name)(...args), read: file => fs.readFile(at(file), 'utf8'), link: file => pathToFileURL(at(file)).href };
}
const ok = (more = {}) => request => ({ action: 'ok', checks: [], ...request.folder && { folder: request.folder.value }, ...request.package && { package: request.package.value }, ...request.name && { name: request.name.value }, ...more });

module.exports = { CALC, DIRECTORY, FILE, MAIN, TEST, exists, host, ok, rangeAt, uri };
