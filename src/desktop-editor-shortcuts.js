'use strict';

const { randomUUID } = require('node:crypto');
const { clipboardHistory } = require('./desktop-clipboard-history');
const { newInDirectory } = require('./desktop-new-resource');
const { sqlBlockDestination } = require('./db/sql-format-script');

const scratchLanguages = [
  { label: 'Java', suffix: 'java' },
  { label: 'SQL', suffix: 'sql' },
  { label: 'JSON', suffix: 'json' },
  { label: 'Plain Text', suffix: 'txt' }
];

function registerDesktopEditorShortcuts(vscode, context, { getSqlOptions = () => undefined } = {}) {
  const history = clipboardHistory(vscode.env.clipboard);
  const command = (id, action) => vscode.commands.registerCommand('rocketbrain.editor.' + id, action);
  const execute = (id, ...args) => vscode.commands.executeCommand(id, ...args);
  const usageDecoration = vscode.window.createTextEditorDecorationType({
    backgroundColor: new vscode.ThemeColor('editor.wordHighlightStrongBackground'),
    borderColor: new vscode.ThemeColor('editor.wordHighlightStrongBorder'), borderWidth: '1px', borderStyle: 'solid'
  });
  let highlightedEditor;
  let highlightRequest = 0;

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

  async function copyWithHistory(cut) {
    const editor = vscode.window.activeTextEditor;
    const selected = editor?.selections.some(selection => !selection.isEmpty);
    const copyLine = editor && vscode.workspace.getConfiguration('editor', editor.document.uri).get('emptySelectionClipboard', true);
    await execute(cut ? 'editor.action.clipboardCutAction' : 'editor.action.clipboardCopyAction');
    if (selected || copyLine) await history.captureCurrent();
  }

  async function pasteFromHistory() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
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

  async function copyPathWithHistory() {
    await execute('copyFilePath');
    await history.captureCurrent();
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

  async function surroundSelection() {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.selection.isEmpty || editor.selections.length !== 1) return;
    const { document, selection } = editor;
    if (!['java', 'sql'].includes(document.languageId)) return;
    const version = document.version;
    const items = document.languageId === 'java'
      ? [{ label: 'if', prefix: 'if (', placeholder: 'condition', middle: ') {' },
        { label: 'while', prefix: 'while (', placeholder: 'condition', middle: ') {' },
        { label: 'Synchronized block', prefix: 'synchronized (', placeholder: 'lock', middle: ') {' }]
      : [{ label: 'Parentheses', prefix: '(', close: ')' }, { label: 'BEGIN … END', prefix: 'BEGIN', middle: '', close: 'END' }];
    const choice = await vscode.window.showQuickPick(items, { title: 'Surround With' });
    if (!choice || vscode.window.activeTextEditor !== editor || document.version !== version || !editor.selection.isEqual(selection)) return;
    const snippet = new vscode.SnippetString();
    snippet.appendText(choice.prefix);
    if (choice.placeholder) snippet.appendPlaceholder(choice.placeholder);
    const selected = document.getText(selection);
    if (choice.middle !== undefined) {
      const unit = editor.options.insertSpaces ? ' '.repeat(Number(editor.options.tabSize) || 4) : '\t';
      snippet.appendText(choice.middle + '\n' + selected.split(/\r?\n/u).map(line => unit + line).join('\n') + '\n' + (choice.close || '}'));
    } else {
      snippet.appendText(selected + choice.close);
    }
    await editor.insertSnippet(snippet, selection);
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
    command('copyPathWithHistory', copyPathWithHistory),
    command('pasteFromHistory', pasteFromHistory),
    command('toggleCase', toggleCase),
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
