'use strict';

const { randomUUID } = require('node:crypto');
const { clipboardHistory } = require('./desktop-clipboard-history');
const { newInDirectory } = require('./desktop-new-resource');
const { sqlBlockDestination } = require('./db/sql-format-script');
const { registerDesktopSurround } = require('./desktop-surround-selection');
const { reindentEditorLines } = require('./desktop-reindent-lines');

const scratchLanguages = [
  { label: 'Java', suffix: 'java' },
  { label: 'SQL', suffix: 'sql' },
  { label: 'JSON', suffix: 'json' },
  { label: 'Plain Text', suffix: 'txt' }
];

function registerDesktopEditorShortcuts(vscode, context, { getSqlOptions = () => undefined, inspectJavaSurround } = {}) {
  const history = clipboardHistory(vscode.env.clipboard);
  const surroundSelection = registerDesktopSurround(vscode, context.subscriptions, getSqlOptions, inspectJavaSurround);
  const command = (id, action) => vscode.commands.registerCommand('rocketbrain.editor.' + id, action);
  const execute = (id, ...args) => vscode.commands.executeCommand(id, ...args);
  const usageDecoration = vscode.window.createTextEditorDecorationType({
    backgroundColor: new vscode.ThemeColor('editor.wordHighlightStrongBackground'),
    borderColor: new vscode.ThemeColor('editor.wordHighlightStrongBorder'), borderWidth: '1px', borderStyle: 'solid'
  });
  let highlightedEditor;
  let highlightRequest = 0;
  let pendingClipboardAction;

  async function selectBlock(end, extend) {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.selections.length !== 1) return;
    const original = editor.selection;
    const { document } = editor;
    if (document.languageId === 'sql') {
      const offset = sqlBlockDestination(document.getText(), document.offsetAt(original.active),
        end ? 'end' : 'start', getSqlOptions(document));
      if (offset !== undefined) {
        const destination = document.positionAt(offset);
        editor.selection = new vscode.Selection(extend ? original.anchor : destination, destination);
        editor.revealRange(editor.selection);
        return;
      }
    }
    await execute('editor.action.selectToBracket', { selectBrackets: true });
    if (vscode.window.activeTextEditor !== editor) return;
    const block = editor.selection;
    if (block.isEqual(original) || !block.contains(original.active)) {
      editor.selection = original;
      return;
    }
    const closing = block.end.character > 0 ? block.end.translate(0, -1) : block.end;
    const destination = end ? closing : block.start;
    editor.selection = new vscode.Selection(extend ? original.anchor : destination, destination);
    editor.revealRange(editor.selection);
  }

  function copyWithHistory(cut) {
    const native = Promise.resolve(execute('rocketbrain.desktop.copyEditorSelection', cut))
      .then(text => ({ text }), error => ({ error }));
    const action = Promise.all([pendingClipboardAction, native]).then(([, result]) => {
      if (Object.hasOwn(result, 'error')) throw result.error;
      if (typeof result.text === 'string') history.remember(result.text);
    });
    // The key resolver can start Ctrl+Shift+V while the workbench is finishing a cut.
    pendingClipboardAction = action.catch(() => {});
    const pending = pendingClipboardAction;
    void pending.then(() => { if (pendingClipboardAction === pending) pendingClipboardAction = undefined; });
    return action;
  }

  function toggleLineBreakpoint() {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !vscode.workspace.isTrusted || editor.document.uri.scheme !== 'file') return false;
    const uri = editor.document.uri;
    const line = editor.selection.active.line;
    const existing = vscode.debug.breakpoints.filter(point => point instanceof vscode.SourceBreakpoint &&
      point.location.uri.toString() === uri.toString() && point.location.range.start.line === line &&
      point.location.range.start.character === 0);
    if (existing.length) vscode.debug.removeBreakpoints(existing);
    else vscode.debug.addBreakpoints([new vscode.SourceBreakpoint(new vscode.Location(uri, new vscode.Position(line, 0)))]);
    return !existing.length;
  }

  async function pasteFromHistory() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    await pendingClipboardAction;
    if (vscode.window.activeTextEditor !== editor || editor.document.isClosed) return;
    const selections = editor.selections;
    const version = editor.document.version;
    const current = () => editor === vscode.window.activeTextEditor && editor.document.version === version &&
      editor.selections.length === selections.length && editor.selections.every((item, index) => item.isEqual(selections[index]));
    await history.captureCurrent();
    if (!current()) return;
    const entries = history.snapshot();
    if (!entries.length) {
      await vscode.window.showInformationMessage('Clipboard history is empty.');
      return;
    }
    const choice = await vscode.window.showQuickPick(entries.map(text => ({
      label: text.trim().replace(/\s+/gu, ' ').slice(0, 100) || 'Whitespace',
      description: text.length + ' characters', text
    })), { title: 'Paste from History' });
    if (!choice || !current()) return;
    await editor.edit(edit => {
      for (const selection of selections) edit.replace(selection, choice.text);
    });
  }

  async function toggleCase() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    const { document, selections } = editor;
    const ranges = Array.from(new Map(selections.flatMap(selection => {
      const range = selection.isEmpty ? document.getWordRangeAtPosition(selection.active) : selection;
      return range ? [[document.offsetAt(range.start) + '-' + document.offsetAt(range.end), range]] : [];
    })).values());
    if (!ranges.length) return;
    await editor.edit(edit => {
      for (const range of ranges) {
        const text = document.getText(range);
        const upper = text.toUpperCase();
        edit.replace(range, text === upper ? text.toLowerCase() : upper);
      }
    });
  }

  async function scratchFile() {
    const language = await vscode.window.showQuickPick(scratchLanguages, { title: 'New Scratch File' });
    if (!language) return;
    const directory = vscode.Uri.joinPath(context.globalStorageUri, 'scratches');
    await vscode.workspace.fs.createDirectory(directory);
    const filename = vscode.Uri.joinPath(directory, 'scratch-' + randomUUID().slice(0, 12) + '.' + language.suffix);
    await vscode.workspace.fs.writeFile(filename, new Uint8Array());
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(filename), { preview: false });
  }

  function newNearbyFile() {
    const editor = vscode.window.activeTextEditor;
    const source = editor?.document.uri;
    if (source?.scheme === 'file') {
      return newInDirectory(vscode, vscode.Uri.joinPath(source, '..'), () => vscode.window.activeTextEditor === editor);
    }
  }

  async function pushChanges() {
    if (!vscode.workspace.isTrusted) return;
    if (await vscode.window.showWarningMessage('Push commits to the configured remote?', { modal: true }, 'Push') === 'Push') {
      if (vscode.workspace.isTrusted) await execute('git.push');
    }
  }

  function clearUsages() {
    highlightRequest++;
    highlightedEditor?.setDecorations(usageDecoration, []);
    highlightedEditor = undefined;
  }

  async function highlightUsages() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    clearUsages();
    const ticket = highlightRequest;
    const { document } = editor;
    const { uri, version } = document;
    const position = editor.selection.active;
    const references = await execute('vscode.executeReferenceProvider', uri, position);
    if (ticket !== highlightRequest || vscode.window.activeTextEditor !== editor || document.version !== version ||
        !editor.selection.active.isEqual(position)) return;
    const ranges = (references || []).filter(location => location.uri.toString() === uri.toString()).map(location => location.range);
    if (ranges.length) {
      editor.setDecorations(usageDecoration, ranges);
      highlightedEditor = editor;
    }
  }

  const registrations = [
    command('blockStart', () => selectBlock(false, false)),
    command('blockEnd', () => selectBlock(true, false)),
    command('selectToBlockStart', () => selectBlock(false, true)),
    command('selectToBlockEnd', () => selectBlock(true, true)),
    command('deselectLastOccurrence', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor?.selections.length > 1) editor.selections = editor.selections.slice(0, -1);
    }),
    command('copyWithHistory', () => copyWithHistory(false)),
    command('cutWithHistory', () => copyWithHistory(true)),
    command('toggleLineBreakpoint', toggleLineBreakpoint),
    command('rememberClipboardText', text => history.remember(text)),
    command('pasteFromHistory', pasteFromHistory),
    command('toggleCase', toggleCase),
    command('reindentLines', () => reindentEditorLines(vscode, getSqlOptions)),
    command('scratchFile', scratchFile),
    command('newNearbyFile', newNearbyFile),
    command('surroundSelection', surroundSelection),
    command('highlightUsages', highlightUsages),
    command('showDiagnostic', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor && vscode.languages.getDiagnostics(editor.document.uri).some(issue => issue.range.contains(editor.selection.active))) {
        return execute('editor.action.showHover');
      }
    }),
    command('vcsActions', async () => {
      if (!vscode.workspace.isTrusted) return;
      const items = [
        { label: 'Commit…', id: 'git.commit' },
        { label: 'Update Project…', id: 'git.pull' },
        { label: 'Push…', id: 'rocketbrain.editor.pushChanges' },
        { label: 'Open Source Control', id: 'workbench.view.scm' }
      ];
      const selected = await vscode.window.showQuickPick(items, { title: 'Version Control' });
      if (selected && vscode.workspace.isTrusted) return execute(selected.id);
    }),
    command('pushChanges', pushChanges)
  ];
  context.subscriptions.push(...registrations, usageDecoration,
    vscode.window.onDidChangeActiveTextEditor(clearUsages),
    vscode.workspace.onDidChangeTextDocument(event => {
      if (event.document === highlightedEditor?.document) clearUsages();
    }));
}

module.exports = { registerDesktopEditorShortcuts };
