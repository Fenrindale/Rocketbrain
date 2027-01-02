'use strict';

const { clipboardHistory } = require('./desktop-clipboard-history');
const { localGlobalStorageUri } = require('./db/local-storage-uri');
const { makeScratch, pickScratchLanguage } = require('./scratch-files');
const { writeStep } = require('./one-step-edit');
const { sqlBlockDestination } = require('./db/sql-format-script');
const { registerDesktopSurround } = require('./desktop-surround-selection');
const { pasteLayout, reindentEditorLines } = require('./desktop-reindent-lines');
const { createSqlFormatter } = require('./db/sql-code-style');
const { unwrapChoices } = require('./java/unwrap');
const { askEditor, hearEngines, missingEngine } = require('./java/engine-client');
const { missingFormatter, missingImports } = require('./project-reformat-vscode');

function registerDesktopEditorShortcuts(vscode, context, { getSqlOptions = () => undefined, dialectOf = () => undefined, sqlFormatter = createSqlFormatter(vscode, { dialectOf }),
  onScratchCreated = () => {}, getMode = () => 'java' } = {}) {
  const history = clipboardHistory(vscode.env.clipboard);
  // A console has the dialect of its data source. The options above are those of the workspace.
  const surroundSelection = registerDesktopSurround(vscode, document => dialectOf(document) ?? getSqlOptions(document)?.dialect);
  const command = (id, action) => vscode.commands.registerCommand('rocketbrain.editor.' + id, action);
  const execute = (id, ...args) => vscode.commands.executeCommand(id, ...args);
  // Reads and writes of a name differ in color, in the text and beside the scrollbar.
  const usageDecorations = ['usageRead', 'usageWrite'].map(name => vscode.window.createTextEditorDecorationType({
    backgroundColor: new vscode.ThemeColor(`rocketbrain.${name}Background`),
    overviewRulerColor: new vscode.ThemeColor(`rocketbrain.${name}Mark`), overviewRulerLane: vscode.OverviewRulerLane?.Right
  }));
  let highlightedEditor;
  let highlightedRanges = [];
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
    // Settings > Debugger: the Debug window asks before one goes that has something written into it.
    if (existing.some(point => point.condition || point.logMessage || point.mode) && vscode.workspace.getConfiguration?.('rocketbrain.debug')?.get('confirmRemoval') === true) {
      return Promise.resolve(execute('rocketbrain.desktop.debug.mayRemove', uri.toString(), line + 1)).then(may => { if (may !== false) vscode.debug.removeBreakpoints(existing); return false; });
    }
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

  async function scratchFile(text) {
    const language = await pickScratchLanguage(vscode, getMode());
    if (!language) return;
    // The address the rows of the tree have. The storage has one of its own as well, and by that the same file would be another document.
    const directory = vscode.Uri.joinPath(localGlobalStorageUri(context, vscode), 'scratches');
    const filename = await makeScratch(vscode, directory, language.extension, typeof text === 'string' ? text : '');
    onScratchCreated();
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(filename), { preview: false });
  }

  // New… for the directory of the open file.
  const newNearbyFile = () => execute('rocketbrain.project.newItem');

  function clearUsages() {
    highlightRequest++;
    if (!highlightedEditor) return;
    for (const decoration of usageDecorations) highlightedEditor.setDecorations(decoration, []);
    highlightedEditor = undefined;
    highlightedRanges = [];
    void execute('setContext', 'rocketbrain.usagesHighlighted', false);
  }

  async function highlightUsages() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    clearUsages();
    const ticket = highlightRequest;
    const { document } = editor;
    const { uri, version } = document;
    const position = editor.selection.active;
    const isStale = () => ticket !== highlightRequest || vscode.window.activeTextEditor !== editor || document.version !== version ||
      !editor.selection.active.isEqual(position);
    const { answer: marks, failure, isAsked } = await hearEngines(uri, ['textDocument/documentHighlight'], () => execute('vscode.executeDocumentHighlights', uri, position));
    // Where no engine answers, the editor marks every equal word of the file, those in comments and texts too. These are no usages.
    const absent = !failure && !isAsked && document.languageId === 'java' ? await missingEngine(vscode, false, true) : undefined;
    if (isStale()) return;
    if (absent) return execute('rocketbrain.desktop.refactoring.hint', { message: absent });
    let usages = (!failure && marks || [])
      .map(({ range, kind }) => ({ range, isWrite: kind === (vscode.DocumentHighlightKind?.Write ?? 2) }));
    if (!usages.length) {
      const { answer: references, failure: unread } = await askEditor(uri, ['textDocument/references'], () => execute('vscode.executeReferenceProvider', uri, position));
      if (isStale()) return;
      const here = (references || []).filter(location => location.uri.toString() === uri.toString()), word = () => document.getText(document.getWordRangeAtPosition(position) ?? new vscode.Range(position, position));
      // For a name that it cannot resolve the Java engine answers with the usages of what stands around it, as Ctrl+B does (src/declaration-or-usages.js).
      const one = document.languageId === 'java' ? here.find(({ range }) => range.contains(position)) ?? here[0] : undefined, isOther = one && document.getText(one.range).split('.').at(-1).trim() !== word();
      usages = isOther ? [] : here.map(({ range }) => ({ range, isWrite: false }));
      // Nothing is marked where there is nothing. That the engine could not look, or is not there, is said at the caret.
      const reason = references?.length ? undefined : failure ?? unread ?? (document.languageId === 'java' ? await missingEngine(vscode) : undefined);
      if (isStale()) return;
      if (reason) return execute('rocketbrain.desktop.refactoring.hint', { message: reason });
    }
    if (!usages.length) return;
    usageDecorations.forEach((decoration, index) => editor.setDecorations(decoration,
      usages.filter(usage => usage.isWrite === (index === 1)).map(usage => usage.range)));
    highlightedEditor = editor;
    highlightedRanges = usages.map(usage => usage.range).sort((a, b) => a.start.compareTo(b.start));
    await execute('setContext', 'rocketbrain.usagesHighlighted', true);
  }

  /**
   * Reformat Code or Optimize Imports (what: 'imports') in an editor that knows nobody for it, as while the engine of its language is off or
   * still starting. The commands of Code OSS do nothing then (rocketbrainMenuCommands.ts). Whether there was a reason, which is said at the caret.
   */
  async function sayMissingEngine(what) {
    const editor = vscode.window.activeTextEditor; if (!editor || getMode() !== 'java') return false;
    const reason = what !== 'imports' || editor.document.languageId === 'java' ? await missingFormatter(vscode, editor.document) : missingImports(editor.document);
    if (!reason || vscode.window.activeTextEditor !== editor) return false;
    await execute('rocketbrain.desktop.refactoring.hint', { message: reason }); return true;
  }

  /** The next marked usage from the caret on, and from the end of the file the first one again. */
  function goToUsage(step) {
    const editor = highlightedEditor;
    if (!editor || vscode.window.activeTextEditor !== editor) return;
    const caret = editor.selection.active;
    const range = step > 0 ? highlightedRanges.find(item => item.start.isAfter(caret)) ?? highlightedRanges[0]
      : highlightedRanges.findLast(item => item.end.isBefore(caret)) ?? highlightedRanges.at(-1);
    editor.selection = new vscode.Selection(range.start, range.start);
    editor.revealRange(range, vscode.TextEditorRevealType?.InCenterIfOutsideViewport);
  }

  /** The statements and the values around the caret that can be taken away. The chosen one goes in one step. */
  async function unwrap() {
    const editor = vscode.window.activeTextEditor;
    if (editor?.document.languageId !== 'java' || editor.selections.length !== 1) return;
    const { document } = editor, { version } = document, place = editor.selection.active;
    const choices = unwrapChoices(document.getText(), document.offsetAt(place));
    if (!choices.length) return;
    const index = await execute('rocketbrain.desktop.chooseUnwrap', { choices: choices.map(({ label, keep, gone }) => ({ label, keep, gone })) });
    const choice = choices[index];
    if (!choice || document.version !== version || vscode.window.activeTextEditor?.document !== document) return;
    const { start, end, text, caret } = choice;
    if (await writeStep(vscode, editor, [{ start, end, text }], [caret, caret], { within: [document.offsetAt(place), document.offsetAt(place)] })) editor.revealRange(editor.selection);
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
    command('reindentLines', () => reindentEditorLines(vscode, sqlFormatter)),
    command('layPaste', request => pasteLayout(vscode, sqlFormatter, request).catch(() => [])),
    command('scratchFile', scratchFile),
    command('newNearbyFile', newNearbyFile),
    command('surroundSelection', surroundSelection),
    command('unwrap', unwrap),
    command('highlightUsages', highlightUsages),
    command('missingEngine', sayMissingEngine),
    command('nextUsage', () => goToUsage(1)),
    command('previousUsage', () => goToUsage(-1)),
    command('clearUsages', clearUsages),
    command('showDiagnostic', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor && vscode.languages.getDiagnostics(editor.document.uri).some(issue => issue.range.contains(editor.selection.active))) {
        return execute('editor.action.showHover');
      }
    })
  ];
  context.subscriptions.push(...registrations, ...usageDecorations,
    vscode.window.onDidChangeActiveTextEditor(clearUsages),
    vscode.workspace.onDidChangeTextDocument(event => {
      if (event.document === highlightedEditor?.document) clearUsages();
    }));
}

module.exports = { registerDesktopEditorShortcuts };
